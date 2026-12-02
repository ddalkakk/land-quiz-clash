const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const os = require('node:os');
const QuizEngine = require('./public/quizzes.js');
const MapRegistry = require('./public/maps.js');
function getMap(room) { return MapRegistry.getMap(room && room.mapId); }

const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');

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
        for (let i = 0; i < payload.length; i++) payload[i] ^= maskKey[i % 4];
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

// ---------------- Room & Daegu Map Engine ----------------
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

function broadcastRoom(room, msg) {
  room.players.forEach((p) => {
    if (p.client && !p.client.closed) p.client.send(msg);
  });
}

function serializeRoom(room) {
  const M = getMap(room);
  const counts = room.regions ? M.countTerritories(room.regions, room.players.length) : [];
  const assets = room.regions && room.prices ? M.calcAssets(room.regions, room.prices, room.players.length) : [];
  return {
    code: room.code,
    mapId: M.id,
    status: room.status,
    maxPlayers: room.maxPlayers,
    turnsPerPlayer: room.turnsPerPlayer,
    hostId: room.hostId,
    turnIndex: room.turnIndex,
    totalTurns: room.totalTurns,
    maxTotalTurns: room.maxTotalTurns,
    turnDeadline: room.turnDeadline || null,
    regions: room.regions,
    prices: room.prices,
    players: room.players.map((p, idx) => ({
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
      synergies: room.regions ? M.getActiveSynergies(room.regions, idx).map((s) => ({ id: s.id, name: s.name, icon: s.icon, bonus: s.bonus })) : [],
    })),
    log: room.log.slice(-10),
  };
}

function clearTurnTimer(room) {
  if (room.turnTimer) { clearTimeout(room.turnTimer); room.turnTimer = null; }
  room.turnDeadline = null;
}

function startTurnTimer(room) {
  clearTurnTimer(room);
  if (room.status !== 'playing' || room.activeChallenge) return;
  const active = room.players[room.turnIndex];
  if (!active || active.isBot) return;
  room.turnDeadline = Date.now() + 15000;
  room.turnTimer = setTimeout(() => {
    if (room.status !== 'playing' || room.activeChallenge) return;
    pushLog(room, `⏱️ ${active.name}님 15초 초과로 턴이 넘어갑니다!`);
    advanceTurn(room, false);
  }, 15000);
}

function awardStreak(room, pIdx) {
  const p = room.players[pIdx];
  if (!p) return;
  if (!p.skills) p.skills = { shield: 0, pump: 0 };
  p.streak = (p.streak || 0) + 1;
  if (p.streak >= 3) {
    p.streak = 0;
    const grantShield = (p.skills.shield <= p.skills.pump);
    if (grantShield) {
      p.skills.shield++;
      pushLog(room, `⚡ ${p.name}님 3연속 콤보! [🛡️ 방어막] 스킬 획득!`);
    } else {
      p.skills.pump++;
      pushLog(room, `⚡ ${p.name}님 3연속 콤보! [📈 땅값 펌핑] 스킬 획득!`);
    }
  }
}

function handleUseSkill(room, pIdx, skill) {
  if (room.status !== 'playing' || room.activeChallenge) return;
  if (room.turnIndex !== pIdx) return;
  const p = room.players[pIdx];
  if (!p || !p.skills || (p.skills[skill] || 0) <= 0) return;

  const M = getMap(room);
  const owned = M.REGIONS.filter((r) => room.regions[r.id].owner === pIdx);
  if (!owned.length) return;

  if (skill === 'shield') {
    const candidates = owned.filter((r) => !room.regions[r.id].base && !room.regions[r.id].shield);
    if (!candidates.length) return;
    candidates.sort((a, b) => (room.prices[b.id]?.price || 0) - (room.prices[a.id]?.price || 0));
    const target = candidates[0];
    room.regions[target.id].shield = true;
    p.skills.shield--;
    pushLog(room, `🛡️ ${p.name}님이 [${target.name}]에 1턴 방어막 발동!`);
    broadcastRoom(room, { type: 'state_update', state: serializeRoom(room) });
  } else if (skill === 'pump') {
    owned.sort((a, b) => (room.prices[b.id]?.price || 0) - (room.prices[a.id]?.price || 0));
    const target = owned[0];
    const pr = room.prices[target.id];
    const next = Math.min(22.0, Number((pr.price + 3.0).toFixed(1)));
    pr.delta = Number((next - pr.price).toFixed(1));
    pr.price = next;
    p.skills.pump--;
    pushLog(room, `📈 ${p.name}님이 [${target.name}] 땅값 펌핑 (+${pr.delta.toFixed(1)}억)!`);
    broadcastRoom(room, { type: 'state_update', state: serializeRoom(room) });
  }
}

function pushLog(room, text) {
  room.log.push({ text, ts: Date.now() });
  if (room.log.length > 30) room.log.shift();
}

function checkGameEnd(room) {
  const M = getMap(room);
  const counts = M.countTerritories(room.regions, room.players.length);
  const totalOccupied = counts.reduce((a, b) => a + b, 0);
  if (room.totalTurns >= room.maxTotalTurns || totalOccupied >= M.TOTAL) {
    room.status = 'finished';
    if (room.pendingTimer) { clearTimeout(room.pendingTimer); room.pendingTimer = null; }
    if (room.marketTimer) { clearInterval(room.marketTimer); room.marketTimer = null; }
    clearTurnTimer(room);
    broadcastRoom(room, { type: 'game_over', state: serializeRoom(room) });
    return true;
  }
  return false;
}

function advanceTurn(room, extraTurn = false) {
  if (room.status !== 'playing') return;
  clearTurnTimer(room);
  if (!extraTurn) {
    room.totalTurns++;
    if (checkGameEnd(room)) return;
    room.turnIndex = (room.turnIndex + 1) % room.players.length;
  } else {
    if (checkGameEnd(room)) return;
  }

  // Expire shields belonging to the player whose turn just started
  const M = getMap(room);
  for (const r of M.REGIONS) {
    if (room.regions[r.id].owner === room.turnIndex && room.regions[r.id].shield) {
      room.regions[r.id].shield = false;
    }
  }

  if (!extraTurn && room.totalTurns > 0 && room.totalTurns % 6 === 0 && !room.activeChallenge) {
    const humans = room.players.filter((p) => !p.isBot);
    if (humans.length > 0) {
      const challenge = QuizEngine.generateChallenge();
      room.activeChallenge = { mode: 'global', challenge, results: new Map(), startedAt: Date.now() };
      pushLog(room, '⚡ 대구 전역 돌발 미션! 1등에게 +2구역 보너스!');
      broadcastRoom(room, {
        type: 'challenge_start',
        mode: 'global',
        challenge,
        participants: humans.map((p) => p.index),
        state: serializeRoom(room),
      });
      room.pendingTimer = setTimeout(() => resolveActiveChallenge(room), challenge.timeLimitMs + 1200);
      return;
    }
  }

  startTurnTimer(room);
  broadcastRoom(room, { type: 'state_update', state: serializeRoom(room) });
  scheduleBotIfNeeded(room);
}

function scheduleBotIfNeeded(room) {
  if (room.status !== 'playing' || room.activeChallenge) return;
  const active = room.players[room.turnIndex];
  if (!active || !active.isBot) return;

  room.pendingTimer = setTimeout(() => {
    if (room.status !== 'playing' || room.activeChallenge) return;
    const M = getMap(room);
    const valid = M.getValidMoves(room.regions, active.index);
    if (!valid.length) return advanceTurn(room, false);
    valid.sort((a, b) => {
      const ca = room.regions[a];
      const cb = room.regions[b];
      const sa = ca.special ? 3 : ca.owner === -1 ? 2 : 1;
      const sb = cb.special ? 3 : cb.owner === -1 ? 2 : 1;
      return sb - sa + (Math.random() - 0.5);
    });
    handleSelectRegion(room, active.index, valid[0]);
  }, 850);
}

function applyCaptureSuccess(room, winnerIndex, regionId, special) {
  const M = getMap(room);
  const actor = room.players[winnerIndex];
  const meta = M.REGION_MAP[regionId];
  let extraTurn = false;
  let effectText = '';

  room.regions[regionId].owner = winnerIndex;
  room.regions[regionId].special = null;
  room.regions[regionId].shield = false;
  awardStreak(room, winnerIndex);

  if (special === 'bomb') {
    let blasted = 0;
    meta.neighbors.forEach((nId) => {
      const nb = room.regions[nId];
      if (nb && (!nb.base || nb.owner === winnerIndex) && nb.owner !== winnerIndex) {
        nb.owner = winnerIndex;
        nb.special = null;
        blasted++;
      }
    });
    effectText = ` 💣 인접 구역 동시 점령 (+${blasted}곳)!`;
  } else if (special === 'gold') {
    const bonus = M.claimRandomAdjacent(room.regions, winnerIndex, 1);
    effectText = bonus.length ? ` ★ 황금 랜드마크 (+${M.REGION_MAP[bonus[0]].name} 추가)!` : ' ★ 황금 랜드마크 점령!';
  } else if (special === 'mystery') {
    if (Math.random() < 0.5) {
      extraTurn = true;
      effectText = ' ❓ 미스터리 효과: 한 번 더 턴!';
    } else {
      const bonus = M.claimRandomAdjacent(room.regions, winnerIndex, 2);
      effectText = ` ❓ 미스터리 효과: +${bonus.length}구역 확장!`;
    }
  }

  const enc = M.applyEncirclement(room.regions, winnerIndex);
  if (enc.length) effectText += ` · 포위 점령 +${enc.length}곳!`;

  pushLog(room, `${actor.name}님 [${meta.name}] 점령!${effectText}`);
  advanceTurn(room, extraTurn);
}

function handleSelectRegion(room, playerIndex, regionId) {
  const M = getMap(room);
  if (room.status !== 'playing' || room.activeChallenge) return;
  if (room.turnIndex !== playerIndex) return;
  if (!M.isValidMove(room.regions, playerIndex, regionId)) return;

  const actor = room.players[playerIndex];
  const cell = room.regions[regionId];
  const meta = M.REGION_MAP[regionId];

  if (cell.owner === -1 && !cell.special) {
    clearTurnTimer(room);
    cell.owner = playerIndex;
    awardStreak(room, playerIndex);
    const enc = M.applyEncirclement(room.regions, playerIndex);
    pushLog(room, `${actor.name}님이 [${meta.name}] 점령${enc.length ? ` + 포위 ${enc.length}곳!` : ''}`);
    advanceTurn(room, false);
    return;
  }

  clearTurnTimer(room);

  const isEnemy = cell.owner !== -1 && cell.owner !== playerIndex;
  const defender = isEnemy ? room.players[cell.owner] : null;

  if (actor.isBot && (!defender || defender.isBot)) {
    if (Math.random() < 0.65) applyCaptureSuccess(room, playerIndex, regionId, cell.special);
    else {
      pushLog(room, `${actor.name}님이 [${meta.name}] 미션 실패!`);
      advanceTurn(room, false);
    }
    return;
  }

  const challenge = QuizEngine.generateChallenge();
  const isDuel = isEnemy;
  const participants = isDuel ? [playerIndex, defender.index] : [playerIndex];

  room.activeChallenge = {
    mode: isDuel ? 'duel' : 'special',
    attackerIndex: playerIndex,
    defenderIndex: defender ? defender.index : -1,
    regionId,
    special: cell.special,
    challenge,
    participants,
    results: new Map(),
    startedAt: Date.now(),
  };

  if (isDuel && (actor.isBot || defender.isBot)) {
    const botIdx = actor.isBot ? playerIndex : defender.index;
    room.activeChallenge.results.set(botIdx, {
      success: Math.random() < 0.68,
      timeMs: 2400 + Math.floor(Math.random() * 3200),
    });
  }

  broadcastRoom(room, {
    type: 'challenge_start',
    mode: room.activeChallenge.mode,
    attackerIndex: playerIndex,
    defenderIndex: defender ? defender.index : -1,
    regionId,
    regionName: meta.name,
    special: cell.special,
    challenge,
    participants,
  });

  room.pendingTimer = setTimeout(() => resolveActiveChallenge(room), challenge.timeLimitMs + 1200);
}

function resolveActiveChallenge(room) {
  const ac = room.activeChallenge;
  if (!ac) return;
  if (room.pendingTimer) { clearTimeout(room.pendingTimer); room.pendingTimer = null; }
  room.activeChallenge = null;

  const M = getMap(room);
  if (ac.mode === 'global') {
    let winnerIdx = -1;
    let bestTime = Infinity;
    for (const [pIdx, res] of ac.results.entries()) {
      if (res.success && res.timeMs < bestTime) { bestTime = res.timeMs; winnerIdx = pIdx; }
    }
    if (winnerIdx !== -1) {
      const gained = M.claimRandomAdjacent(room.regions, winnerIdx, 2);
      const enc = M.applyEncirclement(room.regions, winnerIdx);
      const w = room.players[winnerIdx];
      pushLog(room, `⚡ 돌발 미션 1등: ${w.name}님 (+${gained.length + enc.length}곳)!`);
      broadcastRoom(room, {
        type: 'challenge_resolved',
        mode: 'global',
        winnerIndex: winnerIdx,
        summary: `${w.name}님이 ${(bestTime / 1000).toFixed(2)}초로 돌발 미션 우승!`,
        state: serializeRoom(room),
      });
    } else {
      pushLog(room, '⚡ 돌발 미션 성공자가 없습니다.');
      broadcastRoom(room, {
        type: 'challenge_resolved',
        mode: 'global',
        winnerIndex: -1,
        summary: '돌발 미션 성공자가 없습니다!',
        state: serializeRoom(room),
      });
    }
    if (!checkGameEnd(room)) scheduleBotIfNeeded(room);
    return;
  }

  const meta = M.REGION_MAP[ac.regionId];
  if (ac.mode === 'special') {
    const res = ac.results.get(ac.attackerIndex);
    const actor = room.players[ac.attackerIndex];
    if (res && res.success) {
      broadcastRoom(room, {
        type: 'challenge_resolved',
        mode: 'special',
        winnerIndex: ac.attackerIndex,
        summary: `${actor.name}님 [${meta.name}] 정복!`,
      });
      applyCaptureSuccess(room, ac.attackerIndex, ac.regionId, ac.special);
    } else {
      pushLog(room, `${actor.name}님 [${meta.name}] 미션 실패!`);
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

  const attRes = ac.results.get(ac.attackerIndex) || { success: false, timeMs: 99999 };
  const defRes = ac.results.get(ac.defenderIndex) || { success: false, timeMs: 99999 };
  const att = room.players[ac.attackerIndex];
  const def = room.players[ac.defenderIndex];
  const attWins = (attRes.success && !defRes.success) || (attRes.success && defRes.success && attRes.timeMs < defRes.timeMs);

  if (attWins) {
    broadcastRoom(room, {
      type: 'challenge_resolved',
      mode: 'duel',
      winnerIndex: ac.attackerIndex,
      summary: `${att.name}님 [${meta.name}] 탈환 성공! (${(attRes.timeMs / 1000).toFixed(2)}초)`,
    });
    applyCaptureSuccess(room, ac.attackerIndex, ac.regionId, ac.special);
  } else {
    pushLog(room, `🛡️ ${def.name}님이 [${meta.name}]을(를) 지켜냈습니다!`);
    broadcastRoom(room, {
      type: 'challenge_resolved',
      mode: 'duel',
      winnerIndex: ac.defenderIndex,
      summary: `${def.name}님 [${meta.name}] 방어 성공!`,
    });
    advanceTurn(room, false);
  }
}

function handleWSMessage(client, msg) {
  if (msg.type === 'create_room') {
    const code = makeRoomCode();
    const maxPlayers = Math.min(4, Math.max(2, Number(msg.maxPlayers) || 2));
    const turnsPerPlayer = Math.min(20, Math.max(6, Number(msg.turnsPerPlayer) || 10));
    const player = {
      index: 0,
      id: client.id,
      name: (String(msg.name || '플레이어 1').trim() || '플레이어 1').slice(0, 12),
      isBot: false,
      client,
    };
    const room = {
      code,
      mapId: MapRegistry.getMap(msg.mapId).id,
      status: 'waiting',
      maxPlayers,
      turnsPerPlayer,
      hostId: client.id,
      players: [player],
      regions: null,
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
    room.players.push({
      index: idx,
      id: client.id,
      name: (String(msg.name || `플레이어 ${idx + 1}`).trim() || `플레이어 ${idx + 1}`).slice(0, 12),
      isBot: false,
      client,
    });
    client.roomCode = code;
    client.send({ type: 'room_joined', playerIndex: idx, state: serializeRoom(room) });
    broadcastRoom(room, { type: 'room_update', state: serializeRoom(room) });
    return;
  }

  const room = client.roomCode ? rooms.get(client.roomCode) : null;
  if (!room) return;
  const me = room.players.find((p) => p.id === client.id);
  if (!me) return;

  if (msg.type === 'add_bot' && room.hostId === client.id && room.status === 'waiting') {
    if (room.players.length >= room.maxPlayers) return;
    const idx = room.players.length;
    room.players.push({ index: idx, id: `bot-${idx}-${Date.now()}`, name: `AI 봇 ${idx}`, isBot: true, client: null });
    broadcastRoom(room, { type: 'room_update', state: serializeRoom(room) });
    return;
  }

  if (msg.type === 'start_game' && room.hostId === client.id && room.status === 'waiting') {
    if (room.players.length < 2) return client.send({ type: 'error', message: '최소 2명 이상 필요합니다.' });
    const M = getMap(room);
    room.status = 'playing';
    room.regions = M.createInitialState(room.players.length);
    room.prices = M.createInitialPrices();
    room.turnIndex = 0;
    room.totalTurns = 0;
    room.maxTotalTurns = room.players.length * room.turnsPerPlayer;
    room.log = [];
    if (room.marketTimer) clearInterval(room.marketTimer);
    room.marketTimer = setInterval(() => {
      if (room.status !== 'playing') return;
      const headline = M.tickMarketPrices(room.prices);
      if (headline) pushLog(room, headline);
      broadcastRoom(room, { type: 'market_update', headline, state: serializeRoom(room) });
    }, 5500);
    pushLog(room, `🗺️ ${M.label} 부동산 영토전 시작! 땅값이 5초마다 실시간 변동됩니다.`);
    room.players.forEach((p) => { p.streak = 0; p.skills = { shield: 0, pump: 0 }; });
    startTurnTimer(room);
    broadcastRoom(room, { type: 'game_start', state: serializeRoom(room) });
    scheduleBotIfNeeded(room);
    return;
  }

  if (msg.type === 'select_tile') {
    handleSelectRegion(room, me.index, String(msg.regionId || ''));
    return;
  }

  if (msg.type === 'use_skill') {
    handleUseSkill(room, me.index, String(msg.skill || ''));
    return;
  }

  if (msg.type === 'challenge_submit') {
    const ac = room.activeChallenge;
    if (!ac || ac.results.has(me.index)) return;
    if (msg.challengeId && ac.challenge && ac.challenge.id !== msg.challengeId) return;
    const timeMs = Math.max(150, Math.min(ac.challenge.timeLimitMs, Number(msg.timeMs) || (Date.now() - ac.startedAt)));
    ac.results.set(me.index, { success: Boolean(msg.success), timeMs });
    if (ac.mode === 'special') resolveActiveChallenge(room);
    else if (ac.mode === 'duel') {
      const humans = ac.participants.filter((i) => !room.players[i].isBot);
      if (humans.every((i) => ac.results.has(i))) resolveActiveChallenge(room);
    } else if (ac.mode === 'global') {
      const humans = room.players.filter((p) => !p.isBot);
      if (msg.success || humans.every((p) => ac.results.has(p.index))) resolveActiveChallenge(room);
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
      p.isBot = true;
      p.client = null;
      p.name = `${p.name} (AI)`;
      pushLog(room, `${p.name}로 전환되었습니다.`);
      if (room.activeChallenge && !room.activeChallenge.results.has(p.index)) {
        room.activeChallenge.results.set(p.index, { success: false, timeMs: 99999 });
        const ac = room.activeChallenge;
        const remHumans = (ac.participants || room.players.map((pl) => pl.index)).filter((i) => !room.players[i].isBot);
        if (remHumans.every((i) => ac.results.has(i))) resolveActiveChallenge(room);
      }
      if (room.status === 'playing') scheduleBotIfNeeded(room);
    }
  }

  const remainingHumans = room.players.filter((pl) => !pl.isBot && pl.client && !pl.client.closed);
  if (remainingHumans.length === 0) {
    if (room.pendingTimer) clearTimeout(room.pendingTimer);
    if (room.marketTimer) clearInterval(room.marketTimer);
    clearTurnTimer(room);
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
  if ((req.url || '').split('?')[0] !== '/ws') return socket.destroy();
  const key = req.headers['sec-websocket-key'];
  if (!key) return socket.destroy();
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
  console.log(`\n🗺️ 대구 땅따먹기 퀴즈배틀 서버 실행 중!`);
  console.log(`   - PC 접속:     http://localhost:${PORT}`);
  getLocalIPs().forEach((ip) => console.log(`   - 모바일 접속: http://${ip}:${PORT}`));
  console.log('');
});
