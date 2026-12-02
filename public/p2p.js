// Serverless WebRTC P2P Multiplayer Transport (PeerJS) for Daegu Map on Vercel!
window.P2PTransport = (function () {
  const PLAYER_THEMES = [
    { color: '#FF5449', emoji: '🔴' },
    { color: '#2B7FFF', emoji: '🔵' },
    { color: '#14B87A', emoji: '🟢' },
    { color: '#FFB020', emoji: '🟡' },
  ];

  function makeCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 4; i++) code += chars[Math.floor(Math.random() * chars.length)];
    return code;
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
      if (this.room && this.room.marketTimer) clearInterval(this.room.marketTimer);
      if (this.room && this.room.turnTimer) clearTimeout(this.room.turnTimer);
      if (this.hostConn) { try { this.hostConn.close(); } catch (_) {} }
      if (this.peer) { try { this.peer.destroy(); } catch (_) {} }
      this.peer = null;
      this.hostConn = null;
      this.room = null;
    }

    send(msg) {
      if (msg.type === 'create_room') return this._createHostRoom(msg);
      if (msg.type === 'join_room') return this._joinGuestRoom(msg);
      if (this.isHost && this.room) this._handleHostAction(this.myId, msg);
      else if (this.hostConn && this.hostConn.open) this.hostConn.send(msg);
    }

    _createHostRoom(msg) {
      if (typeof window.Peer === 'undefined') {
        return this.onMessage({ type: 'error', message: 'P2P 모듈 로딩 실패. 새로고침 후 시도하세요.' });
      }
      const code = makeCode();
      const maxPlayers = Math.min(4, Math.max(2, Number(msg.maxPlayers) || 2));
      const turnsPerPlayer = Math.min(20, Math.max(6, Number(msg.turnsPerPlayer) || 10));

      this.isHost = true;
      this.peer = new window.Peer(`lqc-room-${code}`);

      this.peer.on('open', () => {
        this.room = {
          code,
          mapId: window.MapRegistry.getMap(msg.mapId).id,
          status: 'waiting',
          maxPlayers,
          turnsPerPlayer,
          hostId: this.myId,
          players: [{
            index: 0,
            id: this.myId,
            name: (String(msg.name || '플레이어 1').trim() || '플레이어 1').slice(0, 12),
            isBot: false,
            conn: null,
          }],
          regions: null,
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
              return conn.send({ type: 'error', message: '이미 시작된 방입니다.' });
            }
            if (this.room.players.length >= this.room.maxPlayers) {
              return conn.send({ type: 'error', message: '방 인원이 가득 찼습니다.' });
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
            if (this.room.activeChallenge && !this.room.activeChallenge.results.has(p.index)) {
              this.room.activeChallenge.results.set(p.index, { success: false, timeMs: 99999 });
              const ac = this.room.activeChallenge;
              const remHumans = (ac.participants || this.room.players.map((pl) => pl.index)).filter((i) => !this.room.players[i].isBot);
              if (remHumans.every((i) => ac.results.has(i))) this._resolveChallenge();
            }
            this._scheduleBotIfNeeded();
          }
          this._broadcast({ type: 'room_update', state: this._serialize() });
        });
      });

      this.peer.on('error', (err) => {
        if (err && err.type === 'unavailable-id') {
          this.close();
          this._createHostRoom(msg);
        } else {
          this.onMessage({ type: 'error', message: '방 생성 중 오류가 발생했습니다.' });
        }
      });
    }

    _joinGuestRoom(msg) {
      if (typeof window.Peer === 'undefined') {
        return this.onMessage({ type: 'error', message: 'P2P 모듈 로딩 실패. 새로고침 후 시도하세요.' });
      }
      const code = String(msg.code || '').trim().toUpperCase();
      this.isHost = false;
      this.peer = new window.Peer();

      const timeout = setTimeout(() => {
        if (!this.hostConn || !this.hostConn.open) {
          this.onMessage({ type: 'error', message: '방을 찾을 수 없습니다. 코드를 확인하세요.' });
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
        conn.on('data', (data) => { if (data) this.onMessage(data); });
        conn.on('close', () => this.onMessage({ type: 'error', message: '방장과의 연결이 끊어졌습니다.' }));
        conn.on('error', () => {
          clearTimeout(timeout);
          this.onMessage({ type: 'error', message: '방 연결에 실패했습니다.' });
        });
      });

      this.peer.on('error', () => {
        clearTimeout(timeout);
        this.onMessage({ type: 'error', message: '존재하지 않는 방 코드입니다.' });
      });
    }

    _map() {
      return window.MapRegistry.getMap(this.room && this.room.mapId);
    }

    _serialize() {
      const r = this.room;
      const M = this._map();
      const counts = r.regions ? M.countTerritories(r.regions, r.players.length) : [];
      const assets = r.regions && r.prices ? M.calcAssets(r.regions, r.prices, r.players.length) : [];
      return {
        code: r.code,
        mapId: M.id,
        status: r.status,
        maxPlayers: r.maxPlayers,
        turnsPerPlayer: r.turnsPerPlayer,
        hostId: r.hostId,
        turnIndex: r.turnIndex,
        totalTurns: r.totalTurns,
        maxTotalTurns: r.maxTotalTurns,
        turnDeadline: r.turnDeadline || null,
        regions: r.regions,
        prices: r.prices,
        players: r.players.map((p, idx) => ({
          index: idx,
          id: p.id,
          name: p.name,
          isBot: p.isBot,
          color: PLAYER_THEMES[idx].color,
          emoji: PLAYER_THEMES[idx].emoji,
          tiles: counts[idx] || 0,
          assets: assets[idx] || 0,
          streak: p.streak || 0,
          skills: p.skills || { shield: 0, pump: 0 },
          synergies: r.regions ? M.getActiveSynergies(r.regions, idx).map((s) => ({ id: s.id, name: s.name, icon: s.icon, bonus: s.bonus })) : [],
        })),
        log: r.log.slice(-10),
      };
    }

    _clearTurnTimer() {
      if (this.room && this.room.turnTimer) { clearTimeout(this.room.turnTimer); this.room.turnTimer = null; }
      if (this.room) this.room.turnDeadline = null;
    }

    _startTurnTimer() {
      this._clearTurnTimer();
      const r = this.room;
      if (!r || r.status !== 'playing' || r.activeChallenge) return;
      const active = r.players[r.turnIndex];
      if (!active || active.isBot) return;
      r.turnDeadline = Date.now() + 15000;
      r.turnTimer = setTimeout(() => {
        if (!this.room || this.room.status !== 'playing' || this.room.activeChallenge) return;
        this._pushLog(`⏱️ ${active.name}님 15초 초과로 턴이 넘어갑니다!`);
        this._advanceTurn(false);
      }, 15000);
    }

    _awardStreak(pIdx) {
      const p = this.room.players[pIdx];
      if (!p) return;
      if (!p.skills) p.skills = { shield: 0, pump: 0 };
      p.streak = (p.streak || 0) + 1;
      if (p.streak >= 3) {
        p.streak = 0;
        if (p.skills.shield <= p.skills.pump) {
          p.skills.shield++;
          this._pushLog(`⚡ ${p.name}님 3연속 콤보! [🛡️ 방어막] 획득!`);
        } else {
          p.skills.pump++;
          this._pushLog(`⚡ ${p.name}님 3연속 콤보! [📈 땅값 펌핑] 획득!`);
        }
      }
    }

    _useSkill(pIdx, skill) {
      const r = this.room;
      if (!r || r.status !== 'playing' || r.activeChallenge || r.turnIndex !== pIdx) return;
      const p = r.players[pIdx];
      if (!p || !p.skills || (p.skills[skill] || 0) <= 0) return;
      const M = this._map();
      const owned = M.REGIONS.filter((reg) => r.regions[reg.id].owner === pIdx);
      if (!owned.length) return;

      if (skill === 'shield') {
        const candidates = owned.filter((reg) => !r.regions[reg.id].base && !r.regions[reg.id].shield);
        if (!candidates.length) return;
        candidates.sort((a, b) => (r.prices[b.id]?.price || 0) - (r.prices[a.id]?.price || 0));
        const target = candidates[0];
        r.regions[target.id].shield = true;
        p.skills.shield--;
        this._pushLog(`🛡️ ${p.name}님이 [${target.name}]에 1턴 방어막 발동!`);
        this._broadcast({ type: 'state_update', state: this._serialize() });
      } else if (skill === 'pump') {
        owned.sort((a, b) => (r.prices[b.id]?.price || 0) - (r.prices[a.id]?.price || 0));
        const target = owned[0];
        const pr = r.prices[target.id];
        const next = Math.min(22.0, Number((pr.price + 3.0).toFixed(1)));
        pr.delta = Number((next - pr.price).toFixed(1));
        pr.price = next;
        p.skills.pump--;
        this._pushLog(`📈 ${p.name}님이 [${target.name}] 땅값 펌핑 (+${pr.delta.toFixed(1)}억)!`);
        this._broadcast({ type: 'state_update', state: this._serialize() });
      }
    }

    _broadcast(msg) {
      if (!this.room) return;
      this.onMessage(msg);
      this.room.players.forEach((p) => { if (p.conn && p.conn.open) p.conn.send(msg); });
    }

    _pushLog(text) {
      this.room.log.push({ text, ts: Date.now() });
      if (this.room.log.length > 30) this.room.log.shift();
    }

    _checkEnd() {
      const r = this.room;
      const M = this._map();
      const counts = M.countTerritories(r.regions, r.players.length);
      const total = counts.reduce((a, b) => a + b, 0);
      if (r.totalTurns >= r.maxTotalTurns || total >= M.TOTAL) {
        r.status = 'finished';
        if (r.pendingTimer) { clearTimeout(r.pendingTimer); r.pendingTimer = null; }
        if (r.marketTimer) { clearInterval(r.marketTimer); r.marketTimer = null; }
        this._clearTurnTimer();
        this._broadcast({ type: 'game_over', state: this._serialize() });
        return true;
      }
      return false;
    }

    _advanceTurn(extraTurn = false) {
      const r = this.room;
      if (!r || r.status !== 'playing') return;
      this._clearTurnTimer();
      if (!extraTurn) {
        r.totalTurns++;
        if (this._checkEnd()) return;
        r.turnIndex = (r.turnIndex + 1) % r.players.length;
      } else {
        if (this._checkEnd()) return;
      }

      const M = this._map();
      for (const reg of M.REGIONS) {
        if (r.regions[reg.id].owner === r.turnIndex && r.regions[reg.id].shield) {
          r.regions[reg.id].shield = false;
        }
      }

      if (!extraTurn && r.totalTurns > 0 && r.totalTurns % 6 === 0 && !r.activeChallenge) {
        const humans = r.players.filter((p) => !p.isBot);
        if (humans.length > 0) {
          const challenge = window.QuizEngine.generateChallenge();
          r.activeChallenge = { mode: 'global', challenge, results: new Map(), startedAt: Date.now() };
          this._pushLog('⚡ 대구 전역 돌발 미션! 1등에게 +2구역 보너스!');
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

      this._startTurnTimer();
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
        const valid = this._map().getValidMoves(r.regions, active.index);
        if (!valid.length) return this._advanceTurn(false);
        valid.sort((a, b) => {
          const ca = r.regions[a], cb = r.regions[b];
          const sa = ca.special ? 3 : ca.owner === -1 ? 2 : 1;
          const sb = cb.special ? 3 : cb.owner === -1 ? 2 : 1;
          return sb - sa + (Math.random() - 0.5);
        });
        this._selectRegion(active.index, valid[0]);
      }, 800);
    }

    _applyCapture(winnerIdx, regionId, special) {
      const r = this.room;
      const M = this._map();
      const actor = r.players[winnerIdx];
      const meta = M.REGION_MAP[regionId];
      let extraTurn = false;
      let note = '';

      r.regions[regionId].owner = winnerIdx;
      r.regions[regionId].special = null;
      r.regions[regionId].shield = false;
      this._awardStreak(winnerIdx);

      if (special === 'bomb') {
        let blasted = 0;
        meta.neighbors.forEach((nId) => {
          const nb = r.regions[nId];
          if (nb && (!nb.base || nb.owner === winnerIdx) && nb.owner !== winnerIdx) {
            nb.owner = winnerIdx;
            nb.special = null;
            blasted++;
          }
        });
        note = ` 💣 인접 폭격 (+${blasted}곳)!`;
      } else if (special === 'gold') {
        const bonus = M.claimRandomAdjacent(r.regions, winnerIdx, 1);
        note = bonus.length ? ` ★ 황금 (+${M.REGION_MAP[bonus[0]].name})!` : ' ★ 황금 점령!';
      } else if (special === 'mystery') {
        if (Math.random() < 0.5) {
          extraTurn = true;
          note = ' ❓ 미스터리: 추가 턴!';
        } else {
          const bonus = M.claimRandomAdjacent(r.regions, winnerIdx, 2);
          note = ` ❓ 미스터리: +${bonus.length}구역!`;
        }
      }

      const enc = M.applyEncirclement(r.regions, winnerIdx);
      if (enc.length) note += ` · 포위 +${enc.length}곳!`;
      this._pushLog(`${actor.name}님 [${meta.name}] 점령!${note}`);
      this._advanceTurn(extraTurn);
    }

    _selectRegion(pIdx, regionId) {
      const r = this.room;
      const M = this._map();
      if (!r || r.status !== 'playing' || r.activeChallenge) return;
      if (r.turnIndex !== pIdx || !M.isValidMove(r.regions, pIdx, regionId)) return;

      const actor = r.players[pIdx];
      const cell = r.regions[regionId];
      const meta = M.REGION_MAP[regionId];

      if (cell.owner === -1 && !cell.special) {
        this._clearTurnTimer();
        cell.owner = pIdx;
        this._awardStreak(pIdx);
        const enc = M.applyEncirclement(r.regions, pIdx);
        this._pushLog(`${actor.name}님이 [${meta.name}] 점령${enc.length ? ` + 포위 ${enc.length}곳!` : ''}`);
        this._advanceTurn(false);
        return;
      }

      this._clearTurnTimer();

      const isEnemy = cell.owner !== -1 && cell.owner !== pIdx;
      const defender = isEnemy ? r.players[cell.owner] : null;

      if (actor.isBot && (!defender || defender.isBot)) {
        if (Math.random() < 0.65) this._applyCapture(pIdx, regionId, cell.special);
        else {
          this._pushLog(`${actor.name}님 [${meta.name}] 미션 실패!`);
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
        regionId,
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
        regionId,
        regionName: meta.name,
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

      const M = this._map();
      if (ac.mode === 'global') {
        let winnerIdx = -1, bestTime = Infinity;
        for (const [idx, res] of ac.results.entries()) {
          if (res.success && res.timeMs < bestTime) { bestTime = res.timeMs; winnerIdx = idx; }
        }
        if (winnerIdx !== -1) {
          const g = M.claimRandomAdjacent(r.regions, winnerIdx, 2);
          const enc = M.applyEncirclement(r.regions, winnerIdx);
          const w = r.players[winnerIdx];
          this._pushLog(`⚡ 돌발 미션 1등: ${w.name}님 (+${g.length + enc.length}곳)!`);
          this._broadcast({
            type: 'challenge_resolved',
            mode: 'global',
            winnerIndex: winnerIdx,
            summary: `${w.name}님이 ${(bestTime / 1000).toFixed(2)}초로 돌발 미션 우승!`,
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

      const meta = M.REGION_MAP[ac.regionId];
      if (ac.mode === 'special') {
        const res = ac.results.get(ac.attackerIndex);
        const actor = r.players[ac.attackerIndex];
        if (res && res.success) {
          this._broadcast({
            type: 'challenge_resolved',
            mode: 'special',
            winnerIndex: ac.attackerIndex,
            summary: `${actor.name}님 [${meta.name}] 정복!`,
          });
          this._applyCapture(ac.attackerIndex, ac.regionId, ac.special);
        } else {
          this._pushLog(`${actor.name}님 [${meta.name}] 미션 실패!`);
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
          summary: `${att.name}님 [${meta.name}] 탈환 성공!`,
        });
        this._applyCapture(ac.attackerIndex, ac.regionId, ac.special);
      } else {
        this._pushLog(`🛡️ ${def.name}님이 [${meta.name}] 방어 성공!`);
        this._broadcast({
          type: 'challenge_resolved',
          mode: 'duel',
          winnerIndex: ac.defenderIndex,
          summary: `${def.name}님 [${meta.name}] 방어 성공!`,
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
        if (r.players.length < 2) return this.onMessage({ type: 'error', message: '최소 2명 이상 필요합니다.' });
        const M = this._map();
        r.status = 'playing';
        r.regions = M.createInitialState(r.players.length);
        r.prices = M.createInitialPrices();
        r.turnIndex = 0;
        r.totalTurns = 0;
        r.maxTotalTurns = r.players.length * r.turnsPerPlayer;
        r.log = [];
        if (r.marketTimer) clearInterval(r.marketTimer);
        r.marketTimer = setInterval(() => {
          if (!this.room || this.room.status !== 'playing') return;
          const headline = M.tickMarketPrices(r.prices);
          if (headline) this._pushLog(headline);
          this._broadcast({ type: 'market_update', headline, state: this._serialize() });
        }, 5500);
        this._pushLog(`🗺️ ${M.label} 부동산 영토전 시작! 땅값이 5초마다 실시간 변동됩니다.`);
        r.players.forEach((p) => { p.streak = 0; p.skills = { shield: 0, pump: 0 }; });
        this._startTurnTimer();
        this._broadcast({ type: 'game_start', state: this._serialize() });
        this._scheduleBotIfNeeded();
        return;
      }
      if (msg.type === 'select_tile') {
        this._selectRegion(me.index, String(msg.regionId || ''));
        return;
      }
      if (msg.type === 'use_skill') {
        this._useSkill(me.index, String(msg.skill || ''));
        return;
      }
      if (msg.type === 'challenge_submit') {
        const ac = r.activeChallenge;
        if (!ac || ac.results.has(me.index)) return;
        if (msg.challengeId && ac.challenge && ac.challenge.id !== msg.challengeId) return;
        const timeMs = Math.max(150, Math.min(ac.challenge.timeLimitMs, Number(msg.timeMs) || (Date.now() - ac.startedAt)));
        ac.results.set(me.index, { success: Boolean(msg.success), timeMs });
        if (ac.mode === 'special') this._resolveChallenge();
        else if (ac.mode === 'duel') {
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

  return { create: (onMessage) => new P2PClient(onMessage) };
})();
