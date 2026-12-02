(function () {
  const GRID_SIZE = 8;
  const PLAYER_THEMES = [
    { color: '#FF5449', dark: '#C9332A', emoji: '🔴' },
    { color: '#2B7FFF', dark: '#1A5AC4', emoji: '🔵' },
    { color: '#14B87A', dark: '#0B8556', emoji: '🟢' },
    { color: '#FFB020', dark: '#CC8400', emoji: '🟡' },
  ];

  // App state
  let mode = null; // 'solo' | 'pass' | 'online'
  let localState = null;
  let onlineState = null;
  let myOnlineIndex = -1;
  let ws = null;
  let p2p = null;
  let prevBoardOwners = null;
  let botTimer = null;
  let lastConfig = null;

  // ---------------- DOM Helpers ----------------
  const $ = (id) => document.getElementById(id);
  const screens = {
    home: $('screen-home'),
    lobby: $('screen-lobby'),
    game: $('screen-game'),
  };

  function showScreen(name) {
    Object.values(screens).forEach((s) => s.classList.remove('active'));
    screens[name].classList.add('active');
  }

  function showToast(text) {
    const el = $('toast-bar');
    if (el) el.textContent = text;
  }

  function spawnReaction(name, emoji) {
    const layer = $('reaction-layer');
    if (!layer) return;
    const tag = document.createElement('div');
    tag.className = 'float-reaction';
    tag.textContent = `${emoji} ${name}`;
    tag.style.left = `${12 + Math.random() * 58}%`;
    layer.appendChild(tag);
    setTimeout(() => tag.remove(), 2200);
  }

  function shakeBoard() {
    const frame = $('board-frame');
    if (!frame) return;
    frame.classList.remove('shake');
    void frame.offsetWidth;
    frame.classList.add('shake');
    setTimeout(() => frame.classList.remove('shake'), 340);
  }

  function spawnTileBurst(r, c, color, count = 8) {
    const layer = $('fx-layer');
    if (!layer) return;
    const cx = ((c + 0.5) / GRID_SIZE) * 100;
    const cy = ((r + 0.5) / GRID_SIZE) * 100;
    for (let i = 0; i < count; i++) {
      const p = document.createElement('span');
      p.className = 'fx-particle';
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
      const dist = 24 + Math.random() * 34;
      p.style.left = `${cx}%`;
      p.style.top = `${cy}%`;
      p.style.background = i % 3 === 0 ? '#ffffff' : color;
      p.style.setProperty('--dx', `${Math.cos(angle) * dist}px`);
      p.style.setProperty('--dy', `${Math.sin(angle) * dist}px`);
      p.style.setProperty('--rot', `${Math.round(Math.random() * 360 - 180)}deg`);
      layer.appendChild(p);
      setTimeout(() => p.remove(), 650);
    }
  }

  function spawnCallout(r, c, text) {
    const layer = $('fx-layer');
    if (!layer) return;
    const el = document.createElement('div');
    el.className = 'fx-callout';
    el.textContent = text;
    el.style.left = `${((c + 0.5) / GRID_SIZE) * 100}%`;
    el.style.top = `${((r + 0.5) / GRID_SIZE) * 100}%`;
    layer.appendChild(el);
    setTimeout(() => el.remove(), 1100);
  }

  function launchConfetti() {
    const layer = $('confetti-layer');
    if (!layer) return;
    layer.innerHTML = '';
    const colors = ['#FF5449', '#2B7FFF', '#14B87A', '#FFB020', '#8B5CF6'];
    for (let i = 0; i < 42; i++) {
      const piece = document.createElement('span');
      piece.className = 'confetti-piece';
      piece.style.left = `${Math.random() * 100}%`;
      piece.style.background = colors[i % colors.length];
      piece.style.animationDelay = `${Math.random() * 0.8}s`;
      piece.style.animationDuration = `${1.8 + Math.random() * 1.1}s`;
      layer.appendChild(piece);
    }
  }

  // ---------------- Segmented Controls & Tabs ----------------
  function initSegGroup(id, onChange) {
    const grp = $(id);
    if (!grp) return;
    grp.querySelectorAll('.seg').forEach((btn) => {
      btn.addEventListener('click', () => {
        grp.querySelectorAll('.seg').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        if (onChange) onChange(btn.dataset.val);
      });
    });
  }

  function getSegVal(id) {
    const active = $(id)?.querySelector('.seg.active');
    return active ? active.dataset.val : null;
  }

  document.querySelectorAll('.mode-pill').forEach((tab) => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.mode-pill').forEach((t) => t.classList.remove('active'));
      document.querySelectorAll('.deck-panel').forEach((c) => c.classList.remove('active'));
      tab.classList.add('active');
      $(`panel-${tab.dataset.tab}`).classList.add('active');
    });
  });

  initSegGroup('solo-players');
  initSegGroup('solo-diff');
  initSegGroup('solo-turns');
  initSegGroup('pass-turns');
  initSegGroup('online-max');
  initSegGroup('pass-players', (val) => {
    const count = Number(val);
    const wrap = $('pass-nicks');
    wrap.innerHTML = '';
    for (let i = 0; i < count; i++) {
      const inp = document.createElement('input');
      inp.type = 'text';
      inp.value = `플레이어 ${i + 1}`;
      inp.maxLength = 10;
      inp.dataset.idx = String(i);
      wrap.appendChild(inp);
    }
  });

  // Topbar actions
  $('btn-theme').addEventListener('click', () => {
    const cur = document.body.getAttribute('data-theme');
    const next = cur === 'dark' ? 'light' : 'dark';
    document.body.setAttribute('data-theme', next);
    $('btn-theme').textContent = next === 'dark' ? '☀️' : '🌙';
  });

  $('btn-sound').addEventListener('click', () => {
    const muted = window.SoundFX.toggleMute();
    $('btn-sound').textContent = muted ? '🔇' : '🔊';
  });

  $('btn-help').addEventListener('click', () => $('help-overlay').classList.remove('hidden'));
  $('btn-close-help').addEventListener('click', () => $('help-overlay').classList.add('hidden'));
  $('btn-brand-home').addEventListener('click', () => quitToHome());

  // ---------------- Board Logic Helpers (Local) ----------------
  function getAdjacent(r, c) {
    return [[-1, 0], [1, 0], [0, -1], [0, 1]]
      .map(([dr, dc]) => [r + dr, c + dc])
      .filter(([nr, nc]) => nr >= 0 && nr < GRID_SIZE && nc >= 0 && nc < GRID_SIZE);
  }

  function isValidMove(board, playerIdx, r, c) {
    const cell = board[r][c];
    if (cell.owner === playerIdx) return false;
    if (cell.base && cell.owner !== -1) return false;
    return getAdjacent(r, c).some(([nr, nc]) => board[nr][nc].owner === playerIdx);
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

  function applyEncirclement(board, playerIdx) {
    const visited = Array.from({ length: GRID_SIZE }, () => Array(GRID_SIZE).fill(false));
    let flipped = 0;
    for (let r = 0; r < GRID_SIZE; r++) {
      for (let c = 0; c < GRID_SIZE; c++) {
        if (visited[r][c] || board[r][c].owner === playerIdx) continue;
        const q = [[r, c]];
        const comp = [];
        let touchesEdge = false;
        visited[r][c] = true;
        while (q.length) {
          const [cr, cc] = q.shift();
          comp.push([cr, cc]);
          if (cr === 0 || cr === GRID_SIZE - 1 || cc === 0 || cc === GRID_SIZE - 1) touchesEdge = true;
          if (board[cr][cc].base && board[cr][cc].owner !== -1) touchesEdge = true;
          for (const [nr, nc] of getAdjacent(cr, cc)) {
            if (!visited[nr][nc] && board[nr][nc].owner !== playerIdx) {
              visited[nr][nc] = true;
              q.push([nr, nc]);
            }
          }
        }
        if (!touchesEdge && comp.length > 0) {
          comp.forEach(([fr, fc]) => {
            board[fr][fc].owner = playerIdx;
            board[fr][fc].special = null;
            flipped++;
          });
        }
      }
    }
    return flipped;
  }

  function claimRandomAdjacent(board, playerIdx, count) {
    let gained = 0;
    for (let k = 0; k < count; k++) {
      const valid = [];
      for (let r = 0; r < GRID_SIZE; r++) {
        for (let c = 0; c < GRID_SIZE; c++) {
          if (isValidMove(board, playerIdx, r, c)) valid.push([r, c]);
        }
      }
      if (!valid.length) break;
      const empties = valid.filter(([r, c]) => board[r][c].owner === -1);
      const pool = empties.length ? empties : valid;
      const [rr, cc] = pool[Math.floor(Math.random() * pool.length)];
      board[rr][cc].owner = playerIdx;
      board[rr][cc].special = null;
      gained++;
    }
    return gained;
  }

  function recountLocalTiles(state) {
    state.players.forEach((p) => (p.tiles = 0));
    for (let r = 0; r < GRID_SIZE; r++) {
      for (let c = 0; c < GRID_SIZE; c++) {
        const o = state.board[r][c].owner;
        if (o >= 0 && state.players[o]) state.players[o].tiles++;
      }
    }
  }

  function pushLocalLog(state, text) {
    state.log.push({ text, ts: Date.now() });
    if (state.log.length > 25) state.log.shift();
    showToast(text);
  }

  // ---------------- Start Local Games (Solo / Pass & Play) ----------------
  function startLocalGame(config) {
    if (botTimer) { clearTimeout(botTimer); botTimer = null; }
    lastConfig = config;
    mode = config.mode;
    prevBoardOwners = null;

    const players = config.players.map((p, idx) => ({
      index: idx,
      name: p.name,
      isBot: p.isBot,
      color: PLAYER_THEMES[idx].color,
      emoji: PLAYER_THEMES[idx].emoji,
      tiles: 1,
    }));

    localState = {
      mode: config.mode,
      difficulty: config.difficulty || 'normal',
      board: createBoard(players.length),
      players,
      turnIndex: 0,
      totalTurns: 0,
      maxTotalTurns: players.length * config.turnsPerPlayer,
      busy: false,
      finished: false,
      log: [{ text: '🎮 게임 시작! 인접한 칸을 터치해 땅을 넓히세요.' }],
    };

    recountLocalTiles(localState);
    $('side-room-tag').classList.add('hidden');
    $('gameover-overlay').classList.add('hidden');
    showScreen('game');
    showToast(`${players[0].name}님의 턴입니다!`);
    renderGame(localState);
    maybeRunLocalBot();
  }

  $('btn-start-solo').addEventListener('click', () => {
    const count = Number(getSegVal('solo-players') || 2);
    const diff = getSegVal('solo-diff') || 'normal';
    const turns = Number(getSegVal('solo-turns') || 14);
    const myName = ($('solo-name').value || '나').trim().slice(0, 10) || '나';
    const players = [{ name: myName, isBot: false }];
    const botNames = ['AI 알파', 'AI 베타', 'AI 감마'];
    for (let i = 1; i < count; i++) players.push({ name: botNames[i - 1], isBot: true });
    startLocalGame({ mode: 'solo', players, difficulty: diff, turnsPerPlayer: turns });
  });

  $('btn-start-pass').addEventListener('click', () => {
    const count = Number(getSegVal('pass-players') || 2);
    const turns = Number(getSegVal('pass-turns') || 14);
    const inputs = Array.from($('pass-nicks').querySelectorAll('input'));
    const players = [];
    for (let i = 0; i < count; i++) {
      const name = (inputs[i]?.value || `플레이어 ${i + 1}`).trim().slice(0, 10) || `플레이어 ${i + 1}`;
      players.push({ name, isBot: false });
    }
    startLocalGame({ mode: 'pass', players, turnsPerPlayer: turns });
  });

  function getAiParams(diff) {
    if (diff === 'easy') return { acc: 0.52, minMs: 4200, maxMs: 7200 };
    if (diff === 'hard') return { acc: 0.85, minMs: 1800, maxMs: 3600 };
    return { acc: 0.70, minMs: 2800, maxMs: 5200 };
  }

  function applyLocalCapture(state, winnerIdx, r, c, special) {
    const actor = state.players[winnerIdx];
    let extraTurn = false;
    let note = '';

    state.board[r][c].owner = winnerIdx;
    state.board[r][c].special = null;

    if (special === 'bomb') {
      window.SoundFX.bomb();
      let blasted = 0;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const nr = r + dr, nc = c + dc;
          if (nr >= 0 && nr < GRID_SIZE && nc >= 0 && nc < GRID_SIZE) {
            if (!state.board[nr][nc].base || state.board[nr][nc].owner === winnerIdx) {
              if (state.board[nr][nc].owner !== winnerIdx) {
                state.board[nr][nc].owner = winnerIdx;
                state.board[nr][nc].special = null;
                blasted++;
              }
            }
          }
        }
      }
      note = ` 💣 3×3 폭탄 (+${blasted}칸)!`;
    } else if (special === 'gold') {
      const bonus = claimRandomAdjacent(state.board, winnerIdx, 1);
      note = bonus ? ' ★ 황금 보너스 (+1칸)!' : ' ★ 황금 땅 점령!';
    } else if (special === 'mystery') {
      if (Math.random() < 0.5) {
        extraTurn = true;
        note = ' ❓ 미스터리: 한 번 더 턴!';
      } else {
        const bonus = claimRandomAdjacent(state.board, winnerIdx, 2);
        note = ` ❓ 미스터리: +${bonus}칸 확장!`;
      }
    }

    const enc = applyEncirclement(state.board, winnerIdx);
    if (enc > 0) note += ` · 포위 +${enc}칸!`;
    recountLocalTiles(state);
    pushLocalLog(state, `${actor.emoji} ${actor.name} 점령 성공!${note}`);
    finishLocalTurn(state, extraTurn);
  }

  function finishLocalTurn(state, extraTurn) {
    state.busy = false;
    if (!extraTurn) {
      state.totalTurns++;
      state.turnIndex = (state.turnIndex + 1) % state.players.length;
    }
    recountLocalTiles(state);
    renderGame(state);

    const occupied = state.players.reduce((s, p) => s + p.tiles, 0);
    if (state.totalTurns >= state.maxTotalTurns || occupied >= GRID_SIZE * GRID_SIZE) {
      state.finished = true;
      showGameOver(state);
      return;
    }

    // Sudden global mission every 6 turns in solo mode (for the human player!)
    if (!extraTurn && state.mode === 'solo' && state.totalTurns > 0 && state.totalTurns % 6 === 0) {
      triggerLocalGlobalEvent(state);
      return;
    }

    maybeRunLocalBot();
  }

  function triggerLocalGlobalEvent(state) {
    state.busy = true;
    const challenge = window.QuizEngine.generateChallenge();
    const ai = getAiParams(state.difficulty);
    const aiTime = ai.minMs + Math.floor(Math.random() * (ai.maxMs - ai.minMs));

    window.MissionModal.open({
      challenge,
      badgeText: '⚡ 돌발 보너스 미션 (+2칸!)',
      duelText: `AI 예상 기록: ${(aiTime / 1000).toFixed(1)}초 이내에 클리어!`,
      onComplete: ({ success, timeMs }) => {
        setTimeout(() => {
          window.MissionModal.close();
          if (success && timeMs <= aiTime + 600) {
            const gained = claimRandomAdjacent(state.board, 0, 2);
            const enc = applyEncirclement(state.board, 0);
            recountLocalTiles(state);
            pushLocalLog(state, `⚡ 돌발 미션 성공! ${state.players[0].name}님 +${gained + enc}칸 보너스!`);
          } else {
            const randBot = 1 + Math.floor(Math.random() * (state.players.length - 1));
            const gained = claimRandomAdjacent(state.board, randBot, 1);
            recountLocalTiles(state);
            pushLocalLog(state, `⚡ 돌발 미션: ${state.players[randBot].name}가 +${gained}칸 획득!`);
          }
          state.busy = false;
          renderGame(state);
          maybeRunLocalBot();
        }, 950);
      },
    });
  }

  function handleLocalTileClick(r, c) {
    const state = localState;
    if (!state || state.busy || state.finished) return;
    const actor = state.players[state.turnIndex];
    if (actor.isBot) return;
    if (!isValidMove(state.board, actor.index, r, c)) return;

    const cell = state.board[r][c];
    // Normal empty tile -> instant capture
    if (cell.owner === -1 && !cell.special) {
      window.SoundFX.capture();
      cell.owner = actor.index;
      const enc = applyEncirclement(state.board, actor.index);
      recountLocalTiles(state);
      pushLocalLog(state, `${actor.emoji} ${actor.name}님이 (${r + 1},${c + 1}) 점령${enc ? ` + 포위 ${enc}칸!` : ''}`);
      finishLocalTurn(state, false);
      return;
    }

    // Special tile OR Enemy tile -> Mission/Quiz!
    state.busy = true;
    const isEnemy = cell.owner !== -1 && cell.owner !== actor.index;
    const defender = isEnemy ? state.players[cell.owner] : null;
    const challenge = window.QuizEngine.generateChallenge();

    let badgeText = '🎯 특수 타일 미션';
    if (cell.special === 'gold') badgeText = '★ 황금 타일 미션 (+1칸)';
    else if (cell.special === 'bomb') badgeText = '💣 폭탄 타일 미션 (3×3 폭발)';
    else if (cell.special === 'mystery') badgeText = '❓ 미스터리 미션';
    else if (isEnemy) badgeText = '⚔️ 땅 빼앗기 대결!';

    let duelText = '';
    let aiTargetMs = Infinity;
    let aiCorrect = false;
    if (isEnemy && defender && defender.isBot) {
      const ai = getAiParams(state.difficulty);
      aiCorrect = Math.random() < ai.acc;
      aiTargetMs = ai.minMs + Math.floor(Math.random() * (ai.maxMs - ai.minMs));
      duelText = `VS ${defender.name}`;
    } else if (isEnemy && defender) {
      duelText = `${actor.name} 공격 → ${defender.name} 영토`;
    }

    window.MissionModal.open({
      challenge,
      badgeText,
      duelText,
      onComplete: ({ success, timeMs }) => {
        setTimeout(() => {
          window.MissionModal.close();
          if (isEnemy && defender && defender.isBot) {
            const win = success && (!aiCorrect || timeMs <= aiTargetMs);
            if (win) {
              applyLocalCapture(state, actor.index, r, c, cell.special);
            } else {
              pushLocalLog(state, `🛡️ ${defender.name}가 ${(aiTargetMs / 1000).toFixed(2)}초로 방어했습니다!`);
              finishLocalTurn(state, false);
            }
          } else {
            if (success) {
              applyLocalCapture(state, actor.index, r, c, cell.special);
            } else {
              pushLocalLog(state, `❌ ${actor.name}님 미션 실패!`);
              finishLocalTurn(state, false);
            }
          }
        }, 900);
      },
    });
  }

  function maybeRunLocalBot() {
    const state = localState;
    if (!state || state.finished || state.busy) return;
    const actor = state.players[state.turnIndex];
    if (!actor || !actor.isBot) return;

    state.busy = true;
    botTimer = setTimeout(() => {
      if (!localState || localState.finished) return;
      const valid = [];
      for (let r = 0; r < GRID_SIZE; r++) {
        for (let c = 0; c < GRID_SIZE; c++) {
          if (isValidMove(state.board, actor.index, r, c)) valid.push([r, c]);
        }
      }
      if (!valid.length) {
        finishLocalTurn(state, false);
        return;
      }

      // Score moves: special > empty > enemy
      valid.sort((a, b) => {
        const ca = state.board[a[0]][a[1]];
        const cb = state.board[b[0]][b[1]];
        const sa = ca.special ? 3.2 : ca.owner === -1 ? 2.2 : 1.5;
        const sb = cb.special ? 3.2 : cb.owner === -1 ? 2.2 : 1.5;
        return sb - sa + (Math.random() - 0.5) * 1.4;
      });
      const [r, c] = valid[0];
      const cell = state.board[r][c];

      // If bot attacks human's tile -> human gets Defense Mission!
      if (cell.owner === 0 && !state.players[0].isBot) {
        const challenge = window.QuizEngine.generateChallenge();
        const ai = getAiParams(state.difficulty);
        const aiTime = ai.minMs + Math.floor(Math.random() * (ai.maxMs - ai.minMs));
        const aiOk = Math.random() < ai.acc;

        window.MissionModal.open({
          challenge,
          badgeText: '🛡️ 긴급 방어전!',
          duelText: `${actor.name}가 내 땅 (${r + 1},${c + 1}) 공격!`,
          onComplete: ({ success, timeMs }) => {
            setTimeout(() => {
              window.MissionModal.close();
              const defended = success && (!aiOk || timeMs <= aiTime + 350);
              if (defended) {
                pushLocalLog(state, `🛡️ ${state.players[0].name}님 방어 성공! (${(timeMs / 1000).toFixed(2)}초)`);
                finishLocalTurn(state, false);
              } else {
                applyLocalCapture(state, actor.index, r, c, cell.special);
              }
            }, 900);
          },
        });
        return;
      }

      // Bot vs empty or special or other bot
      if (cell.owner === -1 && !cell.special) {
        cell.owner = actor.index;
        const enc = applyEncirclement(state.board, actor.index);
        recountLocalTiles(state);
        pushLocalLog(state, `${actor.emoji} ${actor.name} (${r + 1},${c + 1}) 점령${enc ? ` + 포위 ${enc}칸!` : ''}`);
        finishLocalTurn(state, false);
      } else {
        const ai = getAiParams(state.difficulty);
        if (Math.random() < ai.acc) {
          applyLocalCapture(state, actor.index, r, c, cell.special);
        } else {
          pushLocalLog(state, `${actor.emoji} ${actor.name} 미션 실패!`);
          finishLocalTurn(state, false);
        }
      }
    }, 650);
  }

  // ---------------- Online WebSocket Client ----------------
  function setOnlineError(msg) {
    const el = $('online-error');
    if (!msg) {
      el.classList.add('hidden');
    } else {
      el.textContent = msg;
      el.classList.remove('hidden');
    }
  }

  function isLocalServer() {
    return location.hostname === 'localhost' || location.hostname === '127.0.0.1' || /^192\.168\.|^10\.|^172\.(1[6-9]|2\d|3[01])\./.test(location.hostname);
  }

  function ensureWS(onReady) {
    // On Vercel / HTTPS production hosting, use serverless WebRTC P2P transport!
    if (!isLocalServer() && window.P2PTransport) {
      if (p2p) { try { p2p.close(); } catch (_) {} }
      setOnlineError('');
      p2p = window.P2PTransport.create((msg) => handleOnlineMsg(msg));
      onReady();
      return;
    }

    if (ws && ws.readyState === WebSocket.OPEN) {
      onReady();
      return;
    }
    if (ws) { try { ws.close(); } catch (_) {} }
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    ws = new WebSocket(`${proto}//${location.host}/ws`);
    ws.onopen = () => {
      setOnlineError('');
      onReady();
    };
    ws.onerror = () => {
      // Fallback to P2P if local WS isn't available
      if (window.P2PTransport) {
        ws = null;
        p2p = window.P2PTransport.create((msg) => handleOnlineMsg(msg));
        onReady();
        return;
      }
      setOnlineError('서버에 연결할 수 없습니다.');
    };
    ws.onclose = () => {
      if (mode === 'online' && !p2p && screens.game.classList.contains('active')) {
        showToast('⚠️ 서버 연결이 끊어졌습니다.');
      }
    };
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      handleOnlineMsg(msg);
    };
  }

  function sendWS(obj) {
    if (p2p) {
      p2p.send(obj);
      return;
    }
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj));
  }

  $('btn-create-room').addEventListener('click', () => {
    const name = ($('online-name').value || '학생1').trim().slice(0, 10) || '학생1';
    const maxPlayers = Number(getSegVal('online-max') || 2);
    ensureWS(() => sendWS({ type: 'create_room', name, maxPlayers, turnsPerPlayer: 14 }));
  });

  $('btn-join-room').addEventListener('click', () => {
    const name = ($('online-name').value || '학생').trim().slice(0, 10) || '학생';
    const code = ($('online-code').value || '').trim().toUpperCase();
    if (code.length < 4) return setOnlineError('4자리 방 코드를 입력해주세요.');
    ensureWS(() => sendWS({ type: 'join_room', name, code }));
  });

  $('btn-copy-code').addEventListener('click', () => {
    const code = $('lobby-code').textContent;
    if (navigator.clipboard) {
      navigator.clipboard.writeText(code).catch(() => {});
    }
    $('btn-copy-code').textContent = '복사됨!';
    setTimeout(() => ($('btn-copy-code').textContent = '복사'), 1300);
  });

  $('btn-add-bot').addEventListener('click', () => sendWS({ type: 'add_bot' }));
  $('btn-lobby-start').addEventListener('click', () => sendWS({ type: 'start_game' }));
  $('btn-leave-lobby').addEventListener('click', () => quitToHome());

  function handleOnlineMsg(msg) {
    if (msg.type === 'error') {
      setOnlineError(msg.message);
      showToast(`⚠️ ${msg.message}`);
      return;
    }
    if (msg.type === 'room_joined') {
      mode = 'online';
      myOnlineIndex = msg.playerIndex;
      onlineState = msg.state;
      renderLobby(onlineState);
      showScreen('lobby');
      return;
    }
    if (msg.type === 'room_update') {
      onlineState = msg.state;
      if (onlineState.status === 'waiting') renderLobby(onlineState);
      else renderGame(onlineState);
      return;
    }
    if (msg.type === 'game_start') {
      onlineState = msg.state;
      prevBoardOwners = null;
      $('side-room-tag').textContent = `방 ${onlineState.code}`;
      $('side-room-tag').classList.remove('hidden');
      $('gameover-overlay').classList.add('hidden');
      showScreen('game');
      renderGame(onlineState);
      return;
    }
    if (msg.type === 'state_update') {
      onlineState = msg.state;
      window.SoundFX.capture();
      renderGame(onlineState);
      return;
    }
    if (msg.type === 'challenge_start') {
      if (msg.state) {
        onlineState = msg.state;
        renderGame(onlineState);
      }
      const isParticipant = msg.participants.includes(myOnlineIndex);
      let badgeText = '🎯 특수 타일 미션';
      let duelText = '';
      if (msg.mode === 'global') {
        badgeText = '⚡ 돌발 전체 미션 (+2칸!)';
        duelText = '가장 먼저 성공하는 1명이 우승!';
      } else if (msg.mode === 'duel') {
        const att = onlineState.players[msg.attackerIndex];
        const def = onlineState.players[msg.defenderIndex];
        badgeText = myOnlineIndex === msg.defenderIndex ? '🛡️ 긴급 방어전!' : '⚔️ 실시간 1:1 퀴즈 대결!';
        duelText = `${att.name} VS ${def.name}`;
      } else if (msg.special === 'gold') badgeText = '★ 황금 타일 미션 (+1칸)';
      else if (msg.special === 'bomb') badgeText = '💣 폭탄 타일 미션 (3×3 폭발)';
      else if (msg.special === 'mystery') badgeText = '❓ 미스터리 미션';

      window.MissionModal.open({
        challenge: msg.challenge,
        badgeText,
        duelText,
        spectator: !isParticipant,
        onComplete: ({ success, timeMs }) => {
          if (!isParticipant) return;
          sendWS({ type: 'challenge_submit', success, timeMs });
          if (msg.mode === 'duel' || msg.mode === 'global') {
            window.MissionModal.showWaitingText('상대 결과를 기다리는 중...');
          }
        },
      });
      return;
    }
    if (msg.type === 'challenge_resolved') {
      showToast(msg.summary);
      if (msg.state) {
        onlineState = msg.state;
        renderGame(onlineState);
      }
      setTimeout(() => window.MissionModal.close(), 950);
      return;
    }
    if (msg.type === 'reaction') {
      spawnReaction(msg.name, msg.emoji);
      return;
    }
    if (msg.type === 'game_over') {
      onlineState = msg.state;
      window.MissionModal.close();
      renderGame(onlineState);
      showGameOver(onlineState);
    }
  }

  function renderLobby(state) {
    $('lobby-code').textContent = state.code;
    const list = $('lobby-players');
    list.innerHTML = '';
    for (let i = 0; i < state.maxPlayers; i++) {
      const p = state.players[i];
      const div = document.createElement('div');
      div.className = `lobby-slot${p ? '' : ' empty'}`;
      if (p) {
        const isHost = p.id === state.hostId;
        const isMe = i === myOnlineIndex;
        div.innerHTML = `<span>${p.emoji} ${p.name}${isMe ? ' (나)' : ''}</span><span>${isHost ? '👑 방장' : p.isBot ? '🤖 AI' : '준비됨'}</span>`;
      } else {
        div.innerHTML = `<span>빈 자리</span><span>대기 중...</span>`;
      }
      list.appendChild(div);
    }

    const me = state.players[myOnlineIndex];
    const amHost = me && me.id === state.hostId;
    $('btn-add-bot').classList.toggle('hidden', !amHost || state.players.length >= state.maxPlayers);
    $('btn-lobby-start').classList.toggle('hidden', !amHost);
    $('lobby-wait-msg').classList.toggle('hidden', amHost);
  }

  // ---------------- Unified Game Renderer ----------------
  function renderGame(state) {
    const activePlayer = state.players[state.turnIndex];
    const isMyTurn =
      mode === 'online'
        ? state.turnIndex === myOnlineIndex
        : !activePlayer.isBot;

    // HUD
    $('hud-turn-dot').style.background = activePlayer.color;
    $('hud-turn-text').textContent =
      mode === 'online'
        ? state.turnIndex === myOnlineIndex
          ? `내 턴! (${activePlayer.name})`
          : `${activePlayer.name}의 턴`
        : `${activePlayer.name}의 턴`;
    $('hud-turn-counter').textContent = `턴 ${Math.min(state.totalTurns + 1, state.maxTotalTurns)} / ${state.maxTotalTurns}`;

    // Latest log to toast on online updates
    if (state.log && state.log.length) {
      showToast(state.log[state.log.length - 1].text);
    }

    // Live Territory Tug-of-War Bar
    const tugBar = $('tug-bar');
    if (tugBar) {
      tugBar.innerHTML = '';
      const totalCells = GRID_SIZE * GRID_SIZE;
      state.players.forEach((p) => {
        const seg = document.createElement('div');
        seg.className = 'tug-seg';
        seg.style.width = `${(p.tiles / totalCells) * 100}%`;
        seg.style.background = p.color;
        tugBar.appendChild(seg);
      });
    }

    // Mobile Score Strip
    const mScores = $('mobile-scores');
    mScores.innerHTML = '';
    state.players.forEach((p, idx) => {
      const chip = document.createElement('div');
      chip.className = `m-score-chip${idx === state.turnIndex ? ' active-turn' : ''}`;
      chip.style.borderColor = idx === state.turnIndex ? p.color : 'var(--border)';
      chip.innerHTML = `<span>${p.emoji} ${p.name.slice(0, 5)}</span><span style="color:${p.color}">${p.tiles}</span>`;
      mScores.appendChild(chip);
    });

    // Desktop Scoreboard
    const dScores = $('desktop-scores');
    dScores.innerHTML = '';
    const sorted = state.players.slice().sort((a, b) => b.tiles - a.tiles);
    sorted.forEach((p) => {
      const pct = Math.round((p.tiles / (GRID_SIZE * GRID_SIZE)) * 100);
      const row = document.createElement('div');
      row.className = `score-row${p.index === state.turnIndex ? ' active-turn' : ''}`;
      if (p.index === state.turnIndex) row.style.borderColor = p.color;
      row.innerHTML = `
        <div class="score-row-top">
          <span>${p.emoji} ${p.name}${p.index === state.turnIndex ? ' ◀' : ''}</span>
          <span style="color:${p.color}">${p.tiles}칸 (${pct}%)</span>
        </div>
        <div class="score-bar-bg">
          <div class="score-bar-fill" style="width:${pct}%; background:${p.color}"></div>
        </div>`;
      dScores.appendChild(row);
    });

    // Log
    const logEl = $('game-log');
    logEl.innerHTML = '';
    (state.log || []).slice().reverse().forEach((item) => {
      const div = document.createElement('div');
      div.className = 'log-item';
      div.textContent = item.text;
      logEl.appendChild(div);
    });

    // 8x8 Board
    const grid = $('board-grid');
    grid.innerHTML = '';
    const nextOwners = [];
    const newlyChanged = [];

    for (let r = 0; r < GRID_SIZE; r++) {
      nextOwners[r] = [];
      for (let c = 0; c < GRID_SIZE; c++) {
        const cell = state.board[r][c];
        nextOwners[r][c] = cell.owner;

        const tile = document.createElement('button');
        tile.className = 'tile';

        if (cell.owner >= 0) {
          const theme = PLAYER_THEMES[cell.owner];
          tile.style.backgroundColor = theme.color;
          tile.style.boxShadow = `0 3.5px 0 ${theme.dark}`;
        } else if (cell.special) {
          tile.classList.add(`special-${cell.special}`);
        }

        if (prevBoardOwners && prevBoardOwners[r][c] !== cell.owner && cell.owner >= 0) {
          const staggerIdx = newlyChanged.length;
          tile.classList.add('pop');
          tile.style.animationDelay = `${Math.min(staggerIdx * 38, 280)}ms`;
          newlyChanged.push({ r, c, owner: cell.owner });
        }

        // Icons
        if (cell.base) tile.textContent = '👑';
        else if (cell.special === 'gold') tile.textContent = '★';
        else if (cell.special === 'bomb') tile.textContent = '💣';
        else if (cell.special === 'mystery') tile.textContent = '❓';

        // Valid move highlight
        const canClick = isMyTurn && isValidMove(state.board, state.turnIndex, r, c);
        if (canClick) {
          tile.classList.add('valid', cell.owner === -1 ? 'empty-valid' : 'enemy-valid');
          tile.style.setProperty('--active-color', activePlayer.color);
          tile.addEventListener('click', () => {
            if (mode === 'online') {
              sendWS({ type: 'select_tile', r, c });
            } else {
              handleLocalTileClick(r, c);
            }
          });
        }

        grid.appendChild(tile);
      }
    }

    if (newlyChanged.length > 0) {
      const first = newlyChanged[0];
      const theme = PLAYER_THEMES[first.owner];
      if (newlyChanged.length >= 3) {
        shakeBoard();
        spawnCallout(first.r, first.c, `+${newlyChanged.length}칸 대폭발!`);
      } else if (newlyChanged.length === 2) {
        spawnCallout(first.r, first.c, `+2칸!`);
      } else {
        spawnCallout(first.r, first.c, '+1');
      }
      newlyChanged.slice(0, 5).forEach((ch, idx) => {
        setTimeout(() => spawnTileBurst(ch.r, ch.c, theme.color, newlyChanged.length >= 3 ? 10 : 7), idx * 45);
      });
    }
    prevBoardOwners = nextOwners;
  }

  // Reactions
  $('reaction-bar').querySelectorAll('button').forEach((btn) => {
    btn.addEventListener('click', () => {
      const emoji = btn.dataset.emoji;
      window.SoundFX.pop();
      if (mode === 'online') {
        sendWS({ type: 'reaction', emoji });
      } else if (localState) {
        const cur = localState.players[localState.turnIndex];
        spawnReaction(cur.name, emoji);
      }
    });
  });

  // Game Over
  function showGameOver(state) {
    window.SoundFX.win();
    const sorted = state.players.slice().sort((a, b) => b.tiles - a.tiles);
    const top = sorted[0];
    const isTie = sorted.length > 1 && sorted[0].tiles === sorted[1].tiles;

    $('gameover-title').textContent = isTie ? '무승부!' : `${top.emoji} ${top.name} 우승!`;
    $('gameover-sub').textContent = `총 ${state.totalTurns}턴 동안 치열한 영토 쟁탈전이 펼쳐졌습니다.`;

    const ranks = $('final-ranks');
    ranks.innerHTML = '';
    const medals = ['🥇', '🥈', '🥉', '4️⃣'];
    sorted.forEach((p, idx) => {
      const pct = Math.round((p.tiles / (GRID_SIZE * GRID_SIZE)) * 100);
      const row = document.createElement('div');
      row.className = 'rank-item';
      row.innerHTML = `<span>${medals[idx] || ''} ${p.emoji} ${p.name}</span><span style="color:${p.color}">${p.tiles}칸 (${pct}%)</span>`;
      ranks.appendChild(row);
    });

    $('btn-rematch').classList.toggle('hidden', mode === 'online');
    $('gameover-overlay').classList.remove('hidden');
    launchConfetti();
  }

  $('btn-rematch').addEventListener('click', () => {
    if (lastConfig) startLocalGame(lastConfig);
  });

  function quitToHome() {
    if (botTimer) { clearTimeout(botTimer); botTimer = null; }
    window.MissionModal.close();
    $('gameover-overlay').classList.add('hidden');
    if (ws) { try { ws.close(); } catch (_) {} ws = null; }
    if (p2p) { try { p2p.close(); } catch (_) {} p2p = null; }
    localState = null;
    onlineState = null;
    mode = null;
    showScreen('home');
  }

  $('btn-quit-game').addEventListener('click', quitToHome);
  $('btn-gameover-home').addEventListener('click', quitToHome);
})();
