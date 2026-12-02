const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const os = require('node:os');
const QuizEngine = require('./public/quizzes.js');

const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const GRID_SIZE = 8;

const PLAYER_THEMES = [
  { color: '#FF5449', name: '코랄 레드', emoji: '🔴' },
  { color: '#2B7FFF', name: '코발트 블루', emoji: '🔵' },
  { color: '#14B87A', name: '민트 그린', emoji: '🟢' },
  { color: '#FFB020', name: '골드 옐로우', emoji: '🟡' },
];

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

// ---------------- Minimal RFC 6455 WebSocket Wrapper ----------------
class WSClient {
  constructor(socket) {
    this.socket = socket;
    this.id = crypto.randomBytes(6).toString('hex');
    this.buffer = Buffer.alloc(0);
    this.closed = false;
    this.roomCode = null;
    this.listeners = { message: [], close: [] };

    socket.on('data', (chunk) => this._onData(chunk));
    socket.on('close', () => this._handleClose());
    socket.on('error', () => this._handleClose());
  }

  on(event, fn) {
    if (this.listeners[event]) this.listeners[event].push(fn);
  }

  send(obj) {
    if (this.closed || this.socket.destroyed) return;
    const payload = Buffer.from(JSON.stringify(obj), 'utf8');
    this._sendFrame(0x81, payload);
  }

  _sendFrame(firstByte, payload) {
    if (this.closed || this.socket.destroyed) return;
    const len = payload.length;
    let header;
    if (len < 126) {
      header = Buffer.alloc(2);
      header[0] = firstByte;
      header[1] = len;
    } else if (len < 65536) {
      header = Buffer.alloc(4);
      header[0] = firstByte;
      header[1] = 126;
      header.writeUInt16BE(len, 2);
    } else {
      header = Buffer.alloc(10);
      header[0] = firstByte;
      header[1] = 127;
      header.writeBigUInt64BE(BigInt(len), 2);
    }
    try {
      this.socket.write(Buffer.concat([header, payload]));
    } catch (_) {
      this._handleClose();
    }
  }

  _onData(chunk) {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    while (this.buffer.length >= 2) {
      const b0 = this.buffer[0];
      const b1 = this.buffer[1];
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let payloadLen = b1 & 0x7f;
      let offset = 2;

      if (payloadLen === 126) {
        if (this.buffer.length < 4) return;
        payloadLen = this.buffer.readUInt16BE(2);
        offset = 4;
      } else if (payloadLen === 127) {
        if (this.buffer.length < 10) return;
        payloadLen = Number(this.buffer.readBigUInt64BE(2));
        offset = 10;
      }

      const maskLen = masked ? 4 : 0;
      const totalLen = offset + maskLen + payloadLen;
      if (this.buffer.length < totalLen) return;

      let maskKey = null;
      if (masked) {
        maskKey = this.buffer.subarray(offset, offset + 4);
        offset += 4;
      }

      const payload = Buffer.from(this.buffer.subarray(offset, offset + payloadLen));
      if (masked && maskKey) {
        for (let i = 0; i < payload.length; i++) {
          payload[i] ^= maskKey[i % 4];
        }
      }

      this.buffer = this.buffer.subarray(totalLen);

      if (opcode === 0x8) {
        this._handleClose();
        return;
      } else if (opcode === 0x9) {
        this._sendFrame(0x8a, payload);
      } else if (opcode === 0x1) {
        try {
          const msg = JSON.parse(payload.toString('utf8'));
          this.listeners.message.forEach((fn) => fn(msg));
        } catch (_) {}
      }
    }
  }

  _handleClose() {
    if (this.closed) return;
    this.closed = true;
    try { this.socket.destroy(); } catch (_) {}
    this.listeners.close.forEach((fn) => fn());
  }
}

// ---------------- Room & Multiplayer Game Engine ----------------
const rooms = new Map();

function makeRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  do {
    code = '';
    for (let i = 0; i < 4; i++) code += chars[Math.floor(Math.random() * chars.length)];
  } while (rooms.has(code));
  return code;
}

function createInitialBoard(playerCount) {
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

  // Place special tiles away from corners
  const candidates = [];
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      if (board[r][c].owner !== -1) continue;
      candidates.push([r, c]);
    }
  }
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }

  const specials = ['gold', 'gold', 'gold', 'gold', 'gold', 'bomb', 'bomb', 'bomb', 'mystery', 'mystery', 'mystery'];
  specials.forEach((sp, i) => {
    if (candidates[i]) {
      const [r, c] = candidates[i];
      board[r][c].special = sp;
    }
  });

  return board;
}

function getAdjacentCells(r, c) {
  const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  return dirs
    .map(([dr, dc]) => [r + dr, c + dc])
    .filter(([nr, nc]) => nr >= 0 && nr < GRID_SIZE && nc >= 0 && nc < GRID_SIZE);
}

function isValidMove(board, playerIndex, r, c) {
  if (r < 0 || r >= GRID_SIZE || c < 0 || c >= GRID_SIZE) return false;
  const cell = board[r][c];
  if (cell.owner === playerIndex) return false;
  if (cell.base && cell.owner !== -1) return false;
  return getAdjacentCells(r, c).some(([nr, nc]) => board[nr][nc].owner === playerIndex);
}

function applyEncirclement(board, playerIndex) {
  const visited = Array.from({ length: GRID_SIZE }, () => Array(GRID_SIZE).fill(false));
  const flipped = [];

  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      if (visited[r][c] || board[r][c].owner === playerIndex) continue;
      const queue = [[r, c]];
      const component = [];
      let touchesBorderOrBase = false;
      visited[r][c] = true;

      while (queue.length > 0) {
        const [cr, cc] = queue.shift();
        component.push([cr, cc]);
        if (cr === 0 || cr === GRID_SIZE - 1 || cc === 0 || cc === GRID_SIZE - 1) {
          touchesBorderOrBase = true;
        }
        if (board[cr][cc].base && board[cr][cc].owner !== -1) {
          touchesBorderOrBase = true;
        }
        for (const [nr, nc] of getAdjacentCells(cr, cc)) {
          if (!visited[nr][nc] && board[nr][nc].owner !== playerIndex) {
            visited[nr][nc] = true;
            queue.push([nr, nc]);
          }
        }
      }

      if (!touchesBorderOrBase && component.length > 0) {
        for (const [fr, fc] of component) {
          board[fr][fc].owner = playerIndex;
          board[fr][fc].special = null;
          flipped.push([fr, fc]);
        }
      }
    }
  }
  return flipped;
}

function countTerritories(board, playerCount) {
  const counts = Array(playerCount).fill(0);
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      const o = board[r][c].owner;
      if (o >= 0 && o < playerCount) counts[o]++;
    }
  }
  return counts;
}

function claimRandomAdjacent(board, playerIndex, count) {
  const gained = [];
  for (let k = 0; k < count; k++) {
    const valid = [];
    for (let r = 0; r < GRID_SIZE; r++) {
      for (let c = 0; c < GRID_SIZE; c++) {
        if (isValidMove(board, playerIndex, r, c)) valid.push([r, c]);
      }
    }
    if (valid.length === 0) break;
    const empties = valid.filter(([r, c]) => board[r][c].owner === -1);
    const pool = empties.length > 0 ? empties : valid;
    const [rr, cc] = pool[Math.floor(Math.random() * pool.length)];
    board[rr][cc].owner = playerIndex;
    board[rr][cc].special = null;
    gained.push([rr, cc]);
  }
  return gained;
}

function broadcastRoom(room, msg) {
  room.players.forEach((p) => {
    if (p.client && !p.client.closed) p.client.send(msg);
  });
}

function serializeRoom(room) {
  return {
    code: room.code,
    status: room.status,
    maxPlayers: room.maxPlayers,
    turnsPerPlayer: room.turnsPerPlayer,
    hostId: room.hostId,
    turnIndex: room.turnIndex,
    totalTurns: room.totalTurns,
    maxTotalTurns: room.maxTotalTurns,
    board: room.board,
    players: room.players.map((p, idx) => ({
      index: idx,
      id: p.id,
      name: p.name,
      isBot: p.isBot,
      color: PLAYER_THEMES[idx].color,
      emoji: PLAYER_THEMES[idx].emoji,
      tiles: room.board ? countTerritories(room.board, room.players.length)[idx] : 0,
      streak: p.streak || 0,
    })),
    log: room.log.slice(-8),
  };
}

function pushLog(room, text) {
  room.log.push({ text, ts: Date.now() });
  if (room.log.length > 30) room.log.shift();
}

function checkGameEnd(room) {
  const counts = countTerritories(room.board, room.players.length);
  const totalOccupied = counts.reduce((a, b) => a + b, 0);
  if (room.totalTurns >= room.maxTotalTurns || totalOccupied >= GRID_SIZE * GRID_SIZE) {
    room.status = 'finished';
    if (room.pendingTimer) { clearTimeout(room.pendingTimer); room.pendingTimer = null; }
    broadcastRoom(room, { type: 'game_over', state: serializeRoom(room) });
    return true;
  }
  return false;
}

function advanceTurn(room, extraTurn = false) {
  if (room.status !== 'playing') return;
  if (!extraTurn) {
    room.totalTurns++;
    if (checkGameEnd(room)) return;
    room.turnIndex = (room.turnIndex + 1) % room.players.length;
  } else {
    if (checkGameEnd(room)) return;
  }

  // Trigger global sudden event every 6 turns
  if (!extraTurn && room.totalTurns > 0 && room.totalTurns % 6 === 0 && !room.activeChallenge) {
    const humans = room.players.filter((p) => !p.isBot);
    if (humans.length > 0) {
      startGlobalEvent(room);
      return;
    }
  }

  broadcastRoom(room, { type: 'state_update', state: serializeRoom(room) });
  scheduleBotIfNeeded(room);
}

function startGlobalEvent(room) {
  const challenge = QuizEngine.generateChallenge();
  room.activeChallenge = {
    mode: 'global',
    challenge,
    results: new Map(),
    startedAt: Date.now(),
  };
  pushLog(room, '⚡ 돌발 전체 미션 발동! 가장 먼저 성공하면 +2칸 보너스!');
  broadcastRoom(room, {
    type: 'challenge_start',
    mode: 'global',
    challenge,
    participants: room.players.filter((p) => !p.isBot).map((p) => p.index),
    state: serializeRoom(room),
  });

  room.pendingTimer = setTimeout(() => {
    resolveActiveChallenge(room);
  }, challenge.timeLimitMs + 1200);
}

function scheduleBotIfNeeded(room) {
  if (room.status !== 'playing' || room.activeChallenge) return;
  const active = room.players[room.turnIndex];
  if (!active || !active.isBot) return;

  room.pendingTimer = setTimeout(() => {
    if (room.status !== 'playing' || room.activeChallenge) return;
    const valid = [];
    for (let r = 0; r < GRID_SIZE; r++) {
      for (let c = 0; c < GRID_SIZE; c++) {
        if (isValidMove(room.board, active.index, r, c)) valid.push([r, c]);
      }
    }
    if (valid.length === 0) {
      advanceTurn(room, false);
      return;
    }
    // Bot prefers special > empty > enemy
    valid.sort((a, b) => {
      const ca = room.board[a[0]][a[1]];
      const cb = room.board[b[0]][b[1]];
      const sa = ca.special ? 3 : ca.owner === -1 ? 2 : 1;
      const sb = cb.special ? 3 : cb.owner === -1 ? 2 : 1;
      return sb - sa + (Math.random() - 0.5);
    });
    const [r, c] = valid[0];
    handleSelectTile(room, active.index, r, c);
  }, 850);
}

function handleSelectTile(room, playerIndex, r, c) {
  if (room.status !== 'playing' || room.activeChallenge) return;
  if (room.turnIndex !== playerIndex) return;
  if (!isValidMove(room.board, playerIndex, r, c)) return;

  const actor = room.players[playerIndex];
  const cell = room.board[r][c];

  // Empty normal tile -> instant capture
  if (cell.owner === -1 && !cell.special) {
    cell.owner = playerIndex;
    const enc = applyEncirclement(room.board, playerIndex);
    pushLog(room, `${actor.name}님이 (${r + 1},${c + 1}) 점령${enc.length ? ` + 포위 ${enc.length}칸!` : ''}`);
    advanceTurn(room, false);
    return;
  }

  // Bot on special or bot vs bot -> auto resolve quickly
  const isEnemy = cell.owner !== -1 && cell.owner !== playerIndex;
  const defender = isEnemy ? room.players[cell.owner] : null;

  if (actor.isBot && (!defender || defender.isBot)) {
    const botSuccess = Math.random() < 0.65;
    if (botSuccess) {
      applyCaptureSuccess(room, playerIndex, r, c, cell.special);
    } else {
      pushLog(room, `${actor.name}님이 미션 실패!`);
      advanceTurn(room, false);
    }
    return;
  }

  // Trigger challenge (solo special OR head-to-head duel)
  const challenge = QuizEngine.generateChallenge();
  const isDuel = isEnemy;
  const participants = isDuel ? [playerIndex, defender.index] : [playerIndex];

  room.activeChallenge = {
    mode: isDuel ? 'duel' : 'special',
    attackerIndex: playerIndex,
    defenderIndex: defender ? defender.index : -1,
    r,
    c,
    special: cell.special,
    challenge,
    participants,
    results: new Map(),
    startedAt: Date.now(),
  };

  // If one side is a bot in a duel, pre-schedule bot answer
  if (isDuel && (actor.isBot || defender.isBot)) {
    const botIdx = actor.isBot ? playerIndex : defender.index;
    const botTime = 2400 + Math.floor(Math.random() * 3200);
    const botOk = Math.random() < 0.68;
    room.activeChallenge.results.set(botIdx, { success: botOk, timeMs: botTime, simulated: true });
  }

  broadcastRoom(room, {
    type: 'challenge_start',
    mode: room.activeChallenge.mode,
    attackerIndex: playerIndex,
    defenderIndex: defender ? defender.index : -1,
    r,
    c,
    special: cell.special,
    challenge,
    participants,
  });

  room.pendingTimer = setTimeout(() => {
    resolveActiveChallenge(room);
  }, challenge.timeLimitMs + 1200);
}

function applyCaptureSuccess(room, winnerIndex, r, c, special) {
  const actor = room.players[winnerIndex];
  let extraTurn = false;
  let effectText = '';

  room.board[r][c].owner = winnerIndex;
  room.board[r][c].special = null;

  if (special === 'bomb') {
    let blasted = 0;
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr >= 0 && nr < GRID_SIZE && nc >= 0 && nc < GRID_SIZE) {
          if (!room.board[nr][nc].base || room.board[nr][nc].owner === winnerIndex) {
            if (room.board[nr][nc].owner !== winnerIndex) {
              room.board[nr][nc].owner = winnerIndex;
              room.board[nr][nc].special = null;
              blasted++;
            }
          }
        }
      }
    }
    effectText = ` 💣 폭탄 발동 (+${blasted}칸)!`;
  } else if (special === 'gold') {
    const bonus = claimRandomAdjacent(room.board, winnerIndex, 1);
    effectText = bonus.length ? ' ★ 황금 보너스 (+1칸 추가)!' : ' ★ 황금 땅 점령!';
  } else if (special === 'mystery') {
    const roll = Math.random();
    if (roll < 0.5) {
      extraTurn = true;
      effectText = ' ❓ 미스터리 효과: 한 번 더 턴!';
    } else {
      const bonus = claimRandomAdjacent(room.board, winnerIndex, 2);
      effectText = ` ❓ 미스터리 효과: +${bonus.length}칸 확장!`;
    }
  }

  const enc = applyEncirclement(room.board, winnerIndex);
  if (enc.length) effectText += ` · 포위 +${enc.length}칸!`;

  pushLog(room, `${actor.name}님 성공!${effectText}`);
  advanceTurn(room, extraTurn);
}

function resolveActiveChallenge(room) {
  const ac = room.activeChallenge;
  if (!ac) return;
  if (room.pendingTimer) { clearTimeout(room.pendingTimer); room.pendingTimer = null; }
  room.activeChallenge = null;

  if (ac.mode === 'global') {
    let winnerIdx = -1;
    let bestTime = Infinity;
    for (const [pIdx, res] of ac.results.entries()) {
      if (res.success && res.timeMs < bestTime) {
        bestTime = res.timeMs;
        winnerIdx = pIdx;
      }
    }
    if (winnerIdx !== -1) {
      const gained = claimRandomAdjacent(room.board, winnerIdx, 2);
      const enc = applyEncirclement(room.board, winnerIdx);
      const winner = room.players[winnerIdx];
      pushLog(room, `⚡ 돌발 미션 1등: ${winner.name}님 (${(bestTime / 1000).toFixed(2)}초) +${gained.length + enc.length}칸!`);
      broadcastRoom(room, {
        type: 'challenge_resolved',
        mode: 'global',
        winnerIndex: winnerIdx,
        summary: `${winner.name}님이 ${(bestTime / 1000).toFixed(2)}초로 돌발 미션 우승! (+${gained.length + enc.length}칸)`,
        state: serializeRoom(room),
      });
    } else {
      pushLog(room, '⚡ 돌발 미션: 성공한 플레이어가 없습니다.');
      broadcastRoom(room, {
        type: 'challenge_resolved',
        mode: 'global',
        winnerIndex: -1,
        summary: '아무도 돌발 미션을 성공하지 못했습니다!',
        state: serializeRoom(room),
      });
    }
    if (!checkGameEnd(room)) scheduleBotIfNeeded(room);
    return;
  }

  if (ac.mode === 'special') {
    const res = ac.results.get(ac.attackerIndex);
    const actor = room.players[ac.attackerIndex];
    if (res && res.success) {
      broadcastRoom(room, {
        type: 'challenge_resolved',
        mode: 'special',
        winnerIndex: ac.attackerIndex,
        summary: `${actor.name}님이 ${(res.timeMs / 1000).toFixed(2)}초 만에 특수 타일 정복!`,
      });
      applyCaptureSuccess(room, ac.attackerIndex, ac.r, ac.c, ac.special);
    } else {
      pushLog(room, `${actor.name}님이 특수 타일 미션에 실패했습니다.`);
      broadcastRoom(room, {
        type: 'challenge_resolved',
        mode: 'special',
        winnerIndex: -1,
        summary: `${actor.name}님 미션 실패!`,
      });
      advanceTurn(room, false);
    }
    return;
  }

  // Head-to-head Duel
  const attRes = ac.results.get(ac.attackerIndex) || { success: false, timeMs: 99999 };
  const defRes = ac.results.get(ac.defenderIndex) || { success: false, timeMs: 99999 };
  const attacker = room.players[ac.attackerIndex];
  const defender = room.players[ac.defenderIndex];

  let attackerWins = false;
  if (attRes.success && !defRes.success) attackerWins = true;
  else if (attRes.success && defRes.success && attRes.timeMs < defRes.timeMs) attackerWins = true;

  if (attackerWins) {
    const summary = `${attacker.name}님 공격 성공! (${(attRes.timeMs / 1000).toFixed(2)}초 vs ${defRes.success ? (defRes.timeMs / 1000).toFixed(2) + '초' : '실패'})`;
    broadcastRoom(room, {
      type: 'challenge_resolved',
      mode: 'duel',
      winnerIndex: ac.attackerIndex,
      summary,
    });
    applyCaptureSuccess(room, ac.attackerIndex, ac.r, ac.c, ac.special);
  } else {
    const summary = `${defender.name}님 방어 성공! (${defRes.success ? (defRes.timeMs / 1000).toFixed(2) + '초' : '시간 초과'})`;
    pushLog(room, `🛡️ ${defender.name}님이 ${attacker.name}님의 공격을 막아냈습니다!`);
    broadcastRoom(room, {
      type: 'challenge_resolved',
      mode: 'duel',
      winnerIndex: ac.defenderIndex,
      summary,
    });
    advanceTurn(room, false);
  }
}

function handleWSMessage(client, msg) {
  if (msg.type === 'create_room') {
    const code = makeRoomCode();
    const maxPlayers = Math.min(4, Math.max(2, Number(msg.maxPlayers) || 2));
    const turnsPerPlayer = Math.min(25, Math.max(8, Number(msg.turnsPerPlayer) || 14));
    const player = {
      index: 0,
      id: client.id,
      name: (String(msg.name || '플레이어 1').trim() || '플레이어 1').slice(0, 12),
      isBot: false,
      client,
      streak: 0,
    };
    const room = {
      code,
      status: 'waiting',
      maxPlayers,
      turnsPerPlayer,
      hostId: client.id,
      players: [player],
      board: null,
      turnIndex: 0,
      totalTurns: 0,
      maxTotalTurns: maxPlayers * turnsPerPlayer,
      activeChallenge: null,
      pendingTimer: null,
      log: [],
    };
    rooms.set(code, room);
    client.roomCode = code;
    client.send({ type: 'room_joined', playerIndex: 0, state: serializeRoom(room) });
    return;
  }

  if (msg.type === 'join_room') {
    const code = String(msg.code || '').trim().toUpperCase();
    const room = rooms.get(code);
    if (!room) return client.send({ type: 'error', message: '존재하지 않는 방 코드입니다.' });
    if (room.status !== 'waiting') return client.send({ type: 'error', message: '이미 게임이 시작된 방입니다.' });
    if (room.players.length >= room.maxPlayers) return client.send({ type: 'error', message: '방 인원이 가득 찼습니다.' });

    const idx = room.players.length;
    const player = {
      index: idx,
      id: client.id,
      name: (String(msg.name || `플레이어 ${idx + 1}`).trim() || `플레이어 ${idx + 1}`).slice(0, 12),
      isBot: false,
      client,
      streak: 0,
    };
    room.players.push(player);
    client.roomCode = code;
    client.send({ type: 'room_joined', playerIndex: idx, state: serializeRoom(room) });
    broadcastRoom(room, { type: 'room_update', state: serializeRoom(room) });
    return;
  }

  const room = client.roomCode ? rooms.get(client.roomCode) : null;
  if (!room) return;
  const me = room.players.find((p) => p.id === client.id);
  if (!me) return;

  if (msg.type === 'add_bot') {
    if (room.hostId !== client.id || room.status !== 'waiting') return;
    if (room.players.length >= room.maxPlayers) return;
    const idx = room.players.length;
    room.players.push({
      index: idx,
      id: `bot-${idx}-${Date.now()}`,
      name: `AI 봇 ${idx}`,
      isBot: true,
      client: null,
      streak: 0,
    });
    broadcastRoom(room, { type: 'room_update', state: serializeRoom(room) });
    return;
  }

  if (msg.type === 'start_game') {
    if (room.hostId !== client.id || room.status !== 'waiting') return;
    if (room.players.length < 2) {
      return client.send({ type: 'error', message: '최소 2명 이상 필요합니다. (AI 봇 추가 가능)' });
    }
    room.status = 'playing';
    room.board = createInitialBoard(room.players.length);
    room.turnIndex = 0;
    room.totalTurns = 0;
    room.maxTotalTurns = room.players.length * room.turnsPerPlayer;
    room.log = [];
    pushLog(room, '🎮 게임이 시작되었습니다! 인접한 칸을 터치해 땅을 넓히세요.');
    broadcastRoom(room, { type: 'game_start', state: serializeRoom(room) });
    scheduleBotIfNeeded(room);
    return;
  }

  if (msg.type === 'select_tile') {
    handleSelectTile(room, me.index, Number(msg.r), Number(msg.c));
    return;
  }

  if (msg.type === 'challenge_submit') {
    const ac = room.activeChallenge;
    if (!ac) return;
    if (ac.results.has(me.index)) return;
    const timeMs = Math.max(150, Math.min(ac.challenge.timeLimitMs, Number(msg.timeMs) || (Date.now() - ac.startedAt)));
    ac.results.set(me.index, { success: Boolean(msg.success), timeMs });

    if (ac.mode === 'special') {
      resolveActiveChallenge(room);
    } else if (ac.mode === 'duel') {
      const humanParticipants = ac.participants.filter((idx) => !room.players[idx].isBot);
      const allHumansDone = humanParticipants.every((idx) => ac.results.has(idx));
      if (allHumansDone) resolveActiveChallenge(room);
    } else if (ac.mode === 'global') {
      const humans = room.players.filter((p) => !p.isBot);
      if (msg.success) {
        // First correct wins immediately!
        resolveActiveChallenge(room);
      } else if (humans.every((p) => ac.results.has(p.index))) {
        resolveActiveChallenge(room);
      }
    }
    return;
  }

  if (msg.type === 'reaction') {
    const allowed = ['🔥', '😱', '😂', '👏', '💀', '🤫'];
    if (allowed.includes(msg.emoji)) {
      broadcastRoom(room, { type: 'reaction', playerIndex: me.index, name: me.name, emoji: msg.emoji });
    }
  }
}

function handleWSClose(client) {
  if (!client.roomCode) return;
  const room = rooms.get(client.roomCode);
  if (!room) return;

  const p = room.players.find((pl) => pl.id === client.id);
  if (p) {
    if (room.status === 'waiting') {
      room.players = room.players.filter((pl) => pl.id !== client.id);
      room.players.forEach((pl, i) => (pl.index = i));
      if (room.hostId === client.id && room.players.length > 0) {
        const nextHuman = room.players.find((pl) => !pl.isBot);
        if (nextHuman) room.hostId = nextHuman.id;
      }
    } else {
      // Convert disconnected player to AI bot so game continues smoothly
      p.isBot = true;
      p.client = null;
      p.name = `${p.name} (AI)`;
      pushLog(room, `${p.name}로 전환되었습니다.`);
      if (room.status === 'playing') scheduleBotIfNeeded(room);
    }
  }

  const remainingHumans = room.players.filter((pl) => !pl.isBot && pl.client && !pl.client.closed);
  if (remainingHumans.length === 0) {
    if (room.pendingTimer) clearTimeout(room.pendingTimer);
    rooms.delete(room.code);
  } else {
    broadcastRoom(room, { type: 'room_update', state: serializeRoom(room) });
  }
}

// ---------------- HTTP + Upgrade Server ----------------
const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  let filePath = path.join(PUBLIC_DIR, urlPath === '/' ? 'index.html' : urlPath);
  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    return res.end('Forbidden');
  }
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Not Found');
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    res.end(data);
  });
});

server.on('upgrade', (req, socket) => {
  if ((req.url || '').split('?')[0] !== '/ws') {
    socket.destroy();
    return;
  }
  const key = req.headers['sec-websocket-key'];
  if (!key) {
    socket.destroy();
    return;
  }
  const accept = crypto
    .createHash('sha1')
    .update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
    .digest('base64');

  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\n' +
    'Upgrade: websocket\r\n' +
    'Connection: Upgrade\r\n' +
    `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
  );

  const client = new WSClient(socket);
  client.on('message', (msg) => handleWSMessage(client, msg));
  client.on('close', () => handleWSClose(client));
});

function getLocalIPs() {
  const nets = os.networkInterfaces();
  const ips = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) ips.push(net.address);
    }
  }
  return ips;
}

server.listen(PORT, '0.0.0.0', () => {
  console.log(`\n🎮 LAND QUIZ CLASH 서버가 실행 중입니다!`);
  console.log(`   - PC 접속:     http://localhost:${PORT}`);
  const ips = getLocalIPs();
  ips.forEach((ip) => console.log(`   - 모바일 접속: http://${ip}:${PORT}`));
  console.log('');
});
