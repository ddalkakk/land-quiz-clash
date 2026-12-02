// Serverless WebRTC P2P Multiplayer Transport (PeerJS) for Vercel static hosting!
// Uses the exact same message protocol as server.js WebSocket server.
window.P2PTransport = (function () {
  const GRID_SIZE = 8;
  const PLAYER_THEMES = [
    { color: '#FF5A5F', emoji: '🔴' },
    { color: '#3B82F6', emoji: '🔵' },
    { color: '#10B981', emoji: '🟢' },
    { color: '#F59E0B', emoji: '🟡' },
  ];

  function makeCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 4; i++) code += chars[Math.floor(Math.random() * chars.length)];
    return code;
  }

  function getAdjacent(r, c) {
    return [[-1, 0], [1, 0], [0, -1], [0, 1]]
      .map(([dr, dc]) => [r + dr, c + dc])
      .filter(([nr, nc]) => nr >= 0 && nr < GRID_SIZE && nc >= 0 && nc < GRID_SIZE);
  }

  function isValidMove(board, pIdx, r, c) {
    if (r < 0 || r >= GRID_SIZE || c < 0 || c >= GRID_SIZE) return false;
    const cell = board[r][c];
    if (cell.owner === pIdx) return false;
    if (cell.base && cell.owner !== -1) return false;
    return getAdjacent(r, c).some(([nr, nc]) => board[nr][nc].owner === pIdx);
  }

  function createBoard(playerCount) {
    const board = Array.from({ length: GRID_SIZE }, () =>
      Array.from({ length: GRID_SIZE }, () => ({ owner: -1, special: null, base: false }))
    );
    const starts =
      playerCount === 2
        ? [[0, 0], [7, 7]]
        : playerCount === 3
        ? [[0, 0], [0, 7], [7, 3]]
        : [[0, 0], [0, 7], [7, 0], [7, 7]];
    starts.forEach(([r, c], idx) => {
      board[r][c].owner = idx;
      board[r][c].base = true;
    });
    const cells = [];
    for (let r = 0; r < GRID_SIZE; r++) {
      for (let c = 0; c < GRID_SIZE; c++) {
        if (board[r][c].owner === -1) cells.push([r, c]);
      }
    }
    for (let i = cells.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [cells[i], cells[j]] = [cells[j], cells[i]];
    }
    const specials = ['gold', 'gold', 'gold', 'gold', 'gold', 'bomb', 'bomb', 'bomb', 'mystery', 'mystery', 'mystery'];
    specials.forEach((sp, i) => {
      if (cells[i]) board[cells[i][0]][cells[i][1]].special = sp;
    });
    return board;
  }

  function applyEncirclement(board, pIdx) {
    const visited = Array.from({ length: GRID_SIZE }, () => Array(GRID_SIZE).fill(false));
    let flipped = 0;
    for (let r = 0; r < GRID_SIZE; r++) {
      for (let c = 0; c < GRID_SIZE; c++) {
        if (visited[r][c] || board[r][c].owner === pIdx) continue;
        const q = [[r, c]];
        const comp = [];
        let edge = false;
        visited[r][c] = true;
        while (q.length) {
          const [cr, cc] = q.shift();
          comp.push([cr, cc]);
          if (cr === 0 || cr === GRID_SIZE - 1 || cc === 0 || cc === GRID_SIZE - 1) edge = true;
          if (board[cr][cc].base && board[cr][cc].owner !== -1) edge = true;
          for (const [nr, nc] of getAdjacent(cr, cc)) {
            if (!visited[nr][nc] && board[nr][nc].owner !== pIdx) {
              visited[nr][nc] = true;
              q.push([nr, nc]);
            }
          }
        }
        if (!edge && comp.length) {
          comp.forEach(([fr, fc]) => {
            board[fr][fc].owner = pIdx;
            board[fr][fc].special = null;
            flipped++;
          });
        }
      }
    }
    return flipped;
  }

  function claimRandomAdjacent(board, pIdx, count) {
    let gained = 0;
    for (let k = 0; k < count; k++) {
      const valid = [];
      for (let r = 0; r < GRID_SIZE; r++) {
        for (let c = 0; c < GRID_SIZE; c++) {
          if (isValidMove(board, pIdx, r, c)) valid.push([r, c]);
        }
      }
      if (!valid.length) break;
      const empties = valid.filter(([r, c]) => board[r][c].owner === -1);
      const pool = empties.length ? empties : valid;
      const [rr, cc] = pool[Math.floor(Math.random() * pool.length)];
      board[rr][cc].owner = pIdx;
      board[rr][cc].special = null;
      gained++;
    }
    return gained;
  }

  function countTerritories(board, count) {
    const res = Array(count).fill(0);
    for (let r = 0; r < GRID_SIZE; r++) {
      for (let c = 0; c < GRID_SIZE; c++) {
        const o = board[r][c].owner;
        if (o >= 0 && o < count) res[o]++;
      }
    }
    return res;
  }

  class P2PClient {
    constructor(onMessage) {
      this.onMessage = onMessage;
      this.peer = null;
      this.hostConn = null;
      this.room = null;
      this.isHost = false;
      this.myId = 'p-' + Math.random().toString(36).slice(2, 9);
    }

    close() {
      if (this.room && this.room.pendingTimer) clearTimeout(this.room.pendingTimer);
      if (this.hostConn) { try { this.hostConn.close(); } catch (_) {} }
      if (this.peer) { try { this.peer.destroy(); } catch (_) {} }
      this.peer = null;
      this.hostConn = null;
      this.room = null;
    }

    send(msg) {
      if (msg.type === 'create_room') {
        this._createHostRoom(msg);
        return;
      }
      if (msg.type === 'join_room') {
        this._joinGuestRoom(msg);
        return;
      }
      if (this.isHost && this.room) {
        this._handleHostAction(this.myId, msg);
      } else if (this.hostConn && this.hostConn.open) {
        this.hostConn.send(msg);
      }
    }

    _createHostRoom(msg) {
      if (typeof window.Peer === 'undefined') {
        this.onMessage({ type: 'error', message: 'P2P 모듈 로딩에 실패했습니다. 새로고침 후 다시 시도해주세요.' });
        return;
      }
      const code = makeCode();
      const maxPlayers = Math.min(4, Math.max(2, Number(msg.maxPlayers) || 2));
      const turnsPerPlayer = Math.min(25, Math.max(8, Number(msg.turnsPerPlayer) || 14));

      this.isHost = true;
      this.peer = new window.Peer(`lqc-room-${code}`);

      this.peer.on('open', () => {
        const hostPlayer = {
          index: 0,
          id: this.myId,
          name: (String(msg.name || '플레이어 1').trim() || '플레이어 1').slice(0, 12),
          isBot: false,
          conn: null,
        };
        this.room = {
          code,
          status: 'waiting',
          maxPlayers,
          turnsPerPlayer,
          hostId: this.myId,
          players: [hostPlayer],
          board: null,
          turnIndex: 0,
          totalTurns: 0,
          maxTotalTurns: maxPlayers * turnsPerPlayer,
          activeChallenge: null,
          pendingTimer: null,
          log: [],
        };
        this.onMessage({ type: 'room_joined', playerIndex: 0, state: this._serialize() });
      });

      this.peer.on('connection', (conn) => {
        const guestId = 'g-' + Math.random().toString(36).slice(2, 9);
        conn.on('data', (data) => {
          if (data && data.type === 'join_room') {
            if (!this.room || this.room.status !== 'waiting') {
              conn.send({ type: 'error', message: '이미 게임이 시작된 방입니다.' });
              return;
            }
            if (this.room.players.length >= this.room.maxPlayers) {
              conn.send({ type: 'error', message: '방 인원이 가득 찼습니다.' });
              return;
            }
            const idx = this.room.players.length;
            this.room.players.push({
              index: idx,
              id: guestId,
              name: (String(data.name || `플레이어 ${idx + 1}`).trim() || `플레이어 ${idx + 1}`).slice(0, 12),
              isBot: false,
              conn,
            });
            conn.send({ type: 'room_joined', playerIndex: idx, state: this._serialize() });
            this._broadcast({ type: 'room_update', state: this._serialize() });
          } else if (data) {
            this._handleHostAction(guestId, data);
          }
        });

        conn.on('close', () => {
          if (!this.room) return;
          const p = this.room.players.find((pl) => pl.id === guestId);
          if (!p) return;
          if (this.room.status === 'waiting') {
            this.room.players = this.room.players.filter((pl) => pl.id !== guestId);
            this.room.players.forEach((pl, i) => (pl.index = i));
          } else {
            p.isBot = true;
            p.conn = null;
            p.name = `${p.name} (AI)`;
            this._pushLog(`${p.name}로 전환되었습니다.`);
            this._scheduleBotIfNeeded();
          }
          this._broadcast({ type: 'room_update', state: this._serialize() });
        });
      });

      this.peer.on('error', (err) => {
        if (err && err.type === 'unavailable-id') {
          this.close();
          this._createHostRoom(msg); // retry with a new random code
        } else {
          this.onMessage({ type: 'error', message: '온라인 방 생성 중 오류가 발생했습니다. 다시 시도해주세요.' });
        }
      });
    }

    _joinGuestRoom(msg) {
      if (typeof window.Peer === 'undefined') {
        this.onMessage({ type: 'error', message: 'P2P 모듈 로딩에 실패했습니다. 새로고침 후 다시 시도해주세요.' });
        return;
      }
      const code = String(msg.code || '').trim().toUpperCase();
      this.isHost = false;
      this.peer = new window.Peer();

      const timeout = setTimeout(() => {
        if (!this.hostConn || !this.hostConn.open) {
          this.onMessage({ type: 'error', message: '방을 찾을 수 없거나 응답이 없습니다. 방 코드를 확인하세요.' });
          this.close();
        }
      }, 8000);

      this.peer.on('open', () => {
        const conn = this.peer.connect(`lqc-room-${code}`, { reliable: true });
        this.hostConn = conn;
        conn.on('open', () => {
          clearTimeout(timeout);
          conn.send({ type: 'join_room', name: msg.name, code });
        });
        conn.on('data', (data) => {
          if (data) this.onMessage(data);
        });
        conn.on('close', () => {
          this.onMessage({ type: 'error', message: '방장과의 연결이 끊어졌습니다.' });
        });
        conn.on('error', () => {
          clearTimeout(timeout);
          this.onMessage({ type: 'error', message: '방 연결에 실패했습니다.' });
        });
      });

      this.peer.on('error', () => {
        clearTimeout(timeout);
        this.onMessage({ type: 'error', message: '존재하지 않는 방 코드이거나 연결할 수 없습니다.' });
      });
    }

    _serialize() {
      const r = this.room;
      const counts = r.board ? countTerritories(r.board, r.players.length) : [];
      return {
        code: r.code,
        status: r.status,
        maxPlayers: r.maxPlayers,
        turnsPerPlayer: r.turnsPerPlayer,
        hostId: r.hostId,
        turnIndex: r.turnIndex,
        totalTurns: r.totalTurns,
        maxTotalTurns: r.maxTotalTurns,
        board: r.board,
        players: r.players.map((p, idx) => ({
          index: idx,
          id: p.id,
          name: p.name,
          isBot: p.isBot,
          color: PLAYER_THEMES[idx].color,
          emoji: PLAYER_THEMES[idx].emoji,
          tiles: counts[idx] || 0,
        })),
        log: r.log.slice(-8),
      };
    }

    _broadcast(msg) {
      if (!this.room) return;
      this.onMessage(msg);
      this.room.players.forEach((p) => {
        if (p.conn && p.conn.open) p.conn.send(msg);
      });
    }

    _pushLog(text) {
      this.room.log.push({ text, ts: Date.now() });
      if (this.room.log.length > 30) this.room.log.shift();
    }

    _checkEnd() {
      const r = this.room;
      const counts = countTerritories(r.board, r.players.length);
      const total = counts.reduce((a, b) => a + b, 0);
      if (r.totalTurns >= r.maxTotalTurns || total >= GRID_SIZE * GRID_SIZE) {
        r.status = 'finished';
        if (r.pendingTimer) { clearTimeout(r.pendingTimer); r.pendingTimer = null; }
        this._broadcast({ type: 'game_over', state: this._serialize() });
        return true;
      }
      return false;
    }

    _advanceTurn(extraTurn = false) {
      const r = this.room;
      if (!r || r.status !== 'playing') return;
      if (!extraTurn) {
        r.totalTurns++;
        if (this._checkEnd()) return;
        r.turnIndex = (r.turnIndex + 1) % r.players.length;
      } else {
        if (this._checkEnd()) return;
      }

      if (!extraTurn && r.totalTurns > 0 && r.totalTurns % 6 === 0 && !r.activeChallenge) {
        const humans = r.players.filter((p) => !p.isBot);
        if (humans.length > 0) {
          const challenge = window.QuizEngine.generateChallenge();
          r.activeChallenge = { mode: 'global', challenge, results: new Map(), startedAt: Date.now() };
          this._pushLog('⚡ 돌발 전체 미션 발동! 1등에게 +2칸 보너스!');
          this._broadcast({
            type: 'challenge_start',
            mode: 'global',
            challenge,
            participants: humans.map((p) => p.index),
            state: this._serialize(),
          });
          r.pendingTimer = setTimeout(() => this._resolveChallenge(), challenge.timeLimitMs + 1200);
          return;
        }
      }

      this._broadcast({ type: 'state_update', state: this._serialize() });
      this._scheduleBotIfNeeded();
    }

    _scheduleBotIfNeeded() {
      const r = this.room;
      if (!r || r.status !== 'playing' || r.activeChallenge) return;
      const active = r.players[r.turnIndex];
      if (!active || !active.isBot) return;

      r.pendingTimer = setTimeout(() => {
        if (!this.room || this.room.status !== 'playing' || this.room.activeChallenge) return;
        const valid = [];
        for (let row = 0; row < GRID_SIZE; row++) {
          for (let col = 0; col < GRID_SIZE; col++) {
            if (isValidMove(r.board, active.index, row, col)) valid.push([row, col]);
          }
        }
        if (!valid.length) return this._advanceTurn(false);
        valid.sort((a, b) => {
          const ca = r.board[a[0]][a[1]];
          const cb = r.board[b[0]][b[1]];
          const sa = ca.special ? 3 : ca.owner === -1 ? 2 : 1;
          const sb = cb.special ? 3 : cb.owner === -1 ? 2 : 1;
          return sb - sa + (Math.random() - 0.5);
        });
        this._selectTile(active.index, valid[0][0], valid[0][1]);
      }, 800);
    }

    _applyCapture(winnerIdx, row, col, special) {
      const r = this.room;
      const actor = r.players[winnerIdx];
      let extraTurn = false;
      let note = '';

      r.board[row][col].owner = winnerIdx;
      r.board[row][col].special = null;

      if (special === 'bomb') {
        let blasted = 0;
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            const nr = row + dr, nc = col + dc;
            if (nr >= 0 && nr < GRID_SIZE && nc >= 0 && nc < GRID_SIZE) {
              if (!r.board[nr][nc].base || r.board[nr][nc].owner === winnerIdx) {
                if (r.board[nr][nc].owner !== winnerIdx) {
                  r.board[nr][nc].owner = winnerIdx;
                  r.board[nr][nc].special = null;
                  blasted++;
                }
              }
            }
          }
        }
        note = ` 💣 폭탄 (+${blasted}칸)!`;
      } else if (special === 'gold') {
        const g = claimRandomAdjacent(r.board, winnerIdx, 1);
        note = g ? ' ★ 황금 (+1칸)!' : ' ★ 황금 땅 점령!';
      } else if (special === 'mystery') {
        if (Math.random() < 0.5) {
          extraTurn = true;
          note = ' ❓ 미스터리: 추가 턴!';
        } else {
          const g = claimRandomAdjacent(r.board, winnerIdx, 2);
          note = ` ❓ 미스터리: +${g}칸!`;
        }
      }

      const enc = applyEncirclement(r.board, winnerIdx);
      if (enc) note += ` · 포위 +${enc}칸!`;
      this._pushLog(`${actor.name}님 성공!${note}`);
      this._advanceTurn(extraTurn);
    }

    _selectTile(pIdx, row, col) {
      const r = this.room;
      if (!r || r.status !== 'playing' || r.activeChallenge) return;
      if (r.turnIndex !== pIdx || !isValidMove(r.board, pIdx, row, col)) return;

      const actor = r.players[pIdx];
      const cell = r.board[row][col];

      if (cell.owner === -1 && !cell.special) {
        cell.owner = pIdx;
        const enc = applyEncirclement(r.board, pIdx);
        this._pushLog(`${actor.name}님이 (${row + 1},${col + 1}) 점령${enc ? ` + 포위 ${enc}칸!` : ''}`);
        this._advanceTurn(false);
        return;
      }

      const isEnemy = cell.owner !== -1 && cell.owner !== pIdx;
      const defender = isEnemy ? r.players[cell.owner] : null;

      if (actor.isBot && (!defender || defender.isBot)) {
        if (Math.random() < 0.65) this._applyCapture(pIdx, row, col, cell.special);
        else {
          this._pushLog(`${actor.name}님 미션 실패!`);
          this._advanceTurn(false);
        }
        return;
      }

      const challenge = window.QuizEngine.generateChallenge();
      const isDuel = isEnemy;
      const participants = isDuel ? [pIdx, defender.index] : [pIdx];

      r.activeChallenge = {
        mode: isDuel ? 'duel' : 'special',
        attackerIndex: pIdx,
        defenderIndex: defender ? defender.index : -1,
        row,
        col,
        special: cell.special,
        challenge,
        participants,
        results: new Map(),
        startedAt: Date.now(),
      };

      if (isDuel && (actor.isBot || defender.isBot)) {
        const botIdx = actor.isBot ? pIdx : defender.index;
        r.activeChallenge.results.set(botIdx, {
          success: Math.random() < 0.68,
          timeMs: 2400 + Math.floor(Math.random() * 3200),
        });
      }

      this._broadcast({
        type: 'challenge_start',
        mode: r.activeChallenge.mode,
        attackerIndex: pIdx,
        defenderIndex: defender ? defender.index : -1,
        r: row,
        c: col,
        special: cell.special,
        challenge,
        participants,
      });

      r.pendingTimer = setTimeout(() => this._resolveChallenge(), challenge.timeLimitMs + 1200);
    }

    _resolveChallenge() {
      const r = this.room;
      if (!r || !r.activeChallenge) return;
      const ac = r.activeChallenge;
      if (r.pendingTimer) { clearTimeout(r.pendingTimer); r.pendingTimer = null; }
      r.activeChallenge = null;

      if (ac.mode === 'global') {
        let winnerIdx = -1;
        let bestTime = Infinity;
        for (const [idx, res] of ac.results.entries()) {
          if (res.success && res.timeMs < bestTime) {
            bestTime = res.timeMs;
            winnerIdx = idx;
          }
        }
        if (winnerIdx !== -1) {
          const g = claimRandomAdjacent(r.board, winnerIdx, 2);
          const enc = applyEncirclement(r.board, winnerIdx);
          const w = r.players[winnerIdx];
          this._pushLog(`⚡ 돌발 미션 1등: ${w.name}님 (+${g + enc}칸)!`);
          this._broadcast({
            type: 'challenge_resolved',
            mode: 'global',
            winnerIndex: winnerIdx,
            summary: `${w.name}님이 ${(bestTime / 1000).toFixed(2)}초로 돌발 미션 우승! (+${g + enc}칸)`,
            state: this._serialize(),
          });
        } else {
          this._pushLog('⚡ 돌발 미션 성공자가 없습니다.');
          this._broadcast({
            type: 'challenge_resolved',
            mode: 'global',
            winnerIndex: -1,
            summary: '돌발 미션 성공자가 없습니다!',
            state: this._serialize(),
          });
        }
        if (!this._checkEnd()) this._scheduleBotIfNeeded();
        return;
      }

      if (ac.mode === 'special') {
        const res = ac.results.get(ac.attackerIndex);
        const actor = r.players[ac.attackerIndex];
        if (res && res.success) {
          this._broadcast({
            type: 'challenge_resolved',
            mode: 'special',
            winnerIndex: ac.attackerIndex,
            summary: `${actor.name}님 특수 타일 정복!`,
          });
          this._applyCapture(ac.attackerIndex, ac.row, ac.col, ac.special);
        } else {
          this._pushLog(`${actor.name}님 특수 타일 미션 실패!`);
          this._broadcast({
            type: 'challenge_resolved',
            mode: 'special',
            winnerIndex: -1,
            summary: `${actor.name}님 미션 실패!`,
          });
          this._advanceTurn(false);
        }
        return;
      }

      const attRes = ac.results.get(ac.attackerIndex) || { success: false, timeMs: 99999 };
      const defRes = ac.results.get(ac.defenderIndex) || { success: false, timeMs: 99999 };
      const att = r.players[ac.attackerIndex];
      const def = r.players[ac.defenderIndex];
      const attWins = (attRes.success && !defRes.success) || (attRes.success && defRes.success && attRes.timeMs < defRes.timeMs);

      if (attWins) {
        this._broadcast({
          type: 'challenge_resolved',
          mode: 'duel',
          winnerIndex: ac.attackerIndex,
          summary: `${att.name}님 공격 성공! (${(attRes.timeMs / 1000).toFixed(2)}초)`,
        });
        this._applyCapture(ac.attackerIndex, ac.row, ac.col, ac.special);
      } else {
        this._pushLog(`🛡️ ${def.name}님이 ${att.name}님의 공격을 막았습니다!`);
        this._broadcast({
          type: 'challenge_resolved',
          mode: 'duel',
          winnerIndex: ac.defenderIndex,
          summary: `${def.name}님 방어 성공!`,
        });
        this._advanceTurn(false);
      }
    }

    _handleHostAction(senderId, msg) {
      const r = this.room;
      if (!r) return;
      const me = r.players.find((p) => p.id === senderId);
      if (!me) return;

      if (msg.type === 'add_bot' && senderId === r.hostId && r.status === 'waiting') {
        if (r.players.length >= r.maxPlayers) return;
        const idx = r.players.length;
        r.players.push({ index: idx, id: `bot-${idx}-${Date.now()}`, name: `AI 봇 ${idx}`, isBot: true, conn: null });
        this._broadcast({ type: 'room_update', state: this._serialize() });
        return;
      }
      if (msg.type === 'start_game' && senderId === r.hostId && r.status === 'waiting') {
        if (r.players.length < 2) {
          this.onMessage({ type: 'error', message: '최소 2명 이상 필요합니다. (AI 봇 추가 가능)' });
          return;
        }
        r.status = 'playing';
        r.board = createBoard(r.players.length);
        r.turnIndex = 0;
        r.totalTurns = 0;
        r.maxTotalTurns = r.players.length * r.turnsPerPlayer;
        r.log = [];
        this._pushLog('🎮 온라인 게임 시작! 인접한 칸을 터치해 땅을 넓히세요.');
        this._broadcast({ type: 'game_start', state: this._serialize() });
        this._scheduleBotIfNeeded();
        return;
      }
      if (msg.type === 'select_tile') {
        this._selectTile(me.index, Number(msg.r), Number(msg.c));
        return;
      }
      if (msg.type === 'challenge_submit') {
        const ac = r.activeChallenge;
        if (!ac || ac.results.has(me.index)) return;
        const timeMs = Math.max(150, Math.min(ac.challenge.timeLimitMs, Number(msg.timeMs) || (Date.now() - ac.startedAt)));
        ac.results.set(me.index, { success: Boolean(msg.success), timeMs });
        if (ac.mode === 'special') {
          this._resolveChallenge();
        } else if (ac.mode === 'duel') {
          const humans = ac.participants.filter((i) => !r.players[i].isBot);
          if (humans.every((i) => ac.results.has(i))) this._resolveChallenge();
        } else if (ac.mode === 'global') {
          const humans = r.players.filter((p) => !p.isBot);
          if (msg.success || humans.every((p) => ac.results.has(p.index))) this._resolveChallenge();
        }
        return;
      }
      if (msg.type === 'reaction') {
        this._broadcast({ type: 'reaction', playerIndex: me.index, name: me.name, emoji: msg.emoji });
      }
    }
  }

  return {
    create: (onMessage) => new P2PClient(onMessage),
  };
})();
