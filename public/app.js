(function () {
  const SVG_NS = 'http://www.w3.org/2000/svg';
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
  let prevRegionOwners = null;
  let botTimer = null;
  let localMarketTimer = null;
  let turnHudTimer = null;
  let lastConfig = null;
  let comboCount = 0;

  const VIEW_FULL = { x: 0, y: 0, w: 600, h: 600 };
  let activeMapId = 'daegu';
  function getActiveMap() { return window.MapRegistry.getMap(activeMapId); }
  function getDowntownView() { return getActiveMap().DOWNTOWN_VIEW || { x: 180, y: 130, w: 280, h: 280 }; }
  let mapView = { ...VIEW_FULL };
  let justDragged = false;
  let modalCloseTimer = null;
  let onlineClickLock = false;
  let onlineClickLockTimer = null;
  let activeChallengeId = null;

  function clampView(v) {
    const w = Math.max(180, Math.min(600, v.w));
    const h = w; // keep 1:1 square aspect ratio
    const x = Math.max(0, Math.min(600 - w, v.x));
    const y = Math.max(0, Math.min(600 - h, v.y));
    return { x, y, w, h };
  }

  function applyMapView(v) {
    mapView = clampView(v);
    const svg = $('daegu-svg');
    if (svg) {
      svg.setAttribute('viewBox', `${mapView.x.toFixed(1)} ${mapView.y.toFixed(1)} ${mapView.w.toFixed(1)} ${mapView.h.toFixed(1)}`);
      svg.classList.toggle('pannable', mapView.w < 595);
    }
    const zoomBtn = $('btn-map-zoom');
    if (zoomBtn) {
      zoomBtn.textContent = mapView.w < 460 ? '🗺️ 전체' : '🔍 도심';
    }
  }

  function zoomMapBy(factor, anchorX = mapView.x + mapView.w / 2, anchorY = mapView.y + mapView.h / 2) {
    const newW = Math.max(180, Math.min(600, mapView.w * factor));
    const ratio = newW / mapView.w;
    const newX = anchorX - (anchorX - mapView.x) * ratio;
    const newY = anchorY - (anchorY - mapView.y) * ratio;
    applyMapView({ x: newX, y: newY, w: newW, h: newW });
  }

  function initMapPanZoom() {
    const svg = $('daegu-svg');
    if (!svg) return;

    let dragging = false;
    let startClientX = 0, startClientY = 0;
    let startViewX = 0, startViewY = 0;
    let movedDist = 0;
    let pinchStartDist = 0;
    let pinchStartW = 600;

    function clientToSvg(clientX, clientY) {
      const rect = svg.getBoundingClientRect();
      return {
        x: mapView.x + ((clientX - rect.left) / rect.width) * mapView.w,
        y: mapView.y + ((clientY - rect.top) / rect.height) * mapView.h,
      };
    }

    // Mouse drag pan
    svg.addEventListener('mousedown', (e) => {
      if (e.button !== 0 || mapView.w >= 595) return;
      dragging = true;
      movedDist = 0;
      startClientX = e.clientX;
      startClientY = e.clientY;
      startViewX = mapView.x;
      startViewY = mapView.y;
      svg.classList.add('panning');
    });

    window.addEventListener('mousemove', (e) => {
      if (!dragging) return;
      const dx = e.clientX - startClientX;
      const dy = e.clientY - startClientY;
      movedDist = Math.hypot(dx, dy);
      if (movedDist >= 10) {
        const rect = svg.getBoundingClientRect();
        const scaleX = mapView.w / rect.width;
        const scaleY = mapView.h / rect.height;
        applyMapView({ x: startViewX - dx * scaleX, y: startViewY - dy * scaleY, w: mapView.w, h: mapView.h });
      }
    });

    function resetDragState() {
      dragging = false;
      pinchStartDist = 0;
      svg.classList.remove('panning');
    }

    window.addEventListener('mouseup', () => {
      if (!dragging) return;
      resetDragState();
      if (movedDist >= 10) {
        justDragged = true;
        setTimeout(() => (justDragged = false), 70);
      }
    });

    window.addEventListener('blur', () => {
      resetDragState();
      justDragged = false;
    });

    // Mouse wheel zoom
    svg.addEventListener('wheel', (e) => {
      e.preventDefault();
      const pt = clientToSvg(e.clientX, e.clientY);
      const factor = e.deltaY > 0 ? 1.18 : 0.84;
      zoomMapBy(factor, pt.x, pt.y);
    }, { passive: false });

    // Touch pan & pinch zoom
    svg.addEventListener('touchstart', (e) => {
      if (e.touches.length === 2) {
        dragging = false;
        const t0 = e.touches[0], t1 = e.touches[1];
        pinchStartDist = Math.hypot(t0.clientX - t1.clientX, t0.clientY - t1.clientY);
        pinchStartW = mapView.w;
      } else if (e.touches.length === 1 && mapView.w < 595) {
        dragging = true;
        movedDist = 0;
        startClientX = e.touches[0].clientX;
        startClientY = e.touches[0].clientY;
        startViewX = mapView.x;
        startViewY = mapView.y;
      }
    }, { passive: true });

    svg.addEventListener('touchmove', (e) => {
      if (e.touches.length === 2 && pinchStartDist > 0) {
        e.preventDefault();
        const t0 = e.touches[0], t1 = e.touches[1];
        const dist = Math.hypot(t0.clientX - t1.clientX, t0.clientY - t1.clientY);
        const mid = clientToSvg((t0.clientX + t1.clientX) / 2, (t0.clientY + t1.clientY) / 2);
        const targetW = Math.max(180, Math.min(600, pinchStartW * (pinchStartDist / dist)));
        zoomMapBy(targetW / mapView.w, mid.x, mid.y);
      } else if (dragging && e.touches.length === 1) {
        const dx = e.touches[0].clientX - startClientX;
        const dy = e.touches[0].clientY - startClientY;
        movedDist = Math.hypot(dx, dy);
        if (movedDist >= 10) {
          e.preventDefault();
          const rect = svg.getBoundingClientRect();
          applyMapView({
            x: startViewX - dx * (mapView.w / rect.width),
            y: startViewY - dy * (mapView.h / rect.height),
            w: mapView.w,
            h: mapView.h,
          });
        }
      }
    }, { passive: false });

    svg.addEventListener('touchend', () => {
      if (dragging && movedDist >= 10) {
        justDragged = true;
        setTimeout(() => (justDragged = false), 80);
      }
      resetDragState();
    });

    svg.addEventListener('touchcancel', () => {
      resetDragState();
      justDragged = false;
    });
  }

  function svgToPct(cx, cy, layerId) {
    const v = layerId === 'fx-layer' ? mapView : VIEW_FULL;
    return {
      left: `${((cx - v.x) / v.w) * 100}%`,
      top: `${((cy - v.y) / v.h) * 100}%`,
    };
  }

  // ---------------- Local Stats (Home Bottom Card) ----------------
  function loadStats() {
    try {
      return JSON.parse(localStorage.getItem('daegu_clash_stats') || '{"wins":0,"bestTiles":0,"bestCombo":0}');
    } catch (_) {
      return { wins: 0, bestTiles: 0, bestCombo: 0 };
    }
  }

  function saveStats(patch) {
    const cur = loadStats();
    const next = {
      wins: patch.addWin ? cur.wins + 1 : cur.wins,
      bestTiles: Math.max(cur.bestTiles, patch.tiles || 0),
      bestCombo: Math.max(cur.bestCombo, patch.combo || 0),
    };
    try { localStorage.setItem('daegu_clash_stats', JSON.stringify(next)); } catch (_) {}
    renderHomeStats(next);
  }

  function renderHomeStats(stats = loadStats()) {
    if ($('stat-wins')) $('stat-wins').textContent = String(stats.wins);
    if ($('stat-best-tiles')) $('stat-best-tiles').textContent = String(stats.bestTiles);
    if ($('stat-best-combo')) $('stat-best-combo').textContent = String(stats.bestCombo);
  }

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

  function haptic(pattern) {
    try {
      if (navigator && typeof navigator.vibrate === 'function') navigator.vibrate(pattern);
    } catch (_) {}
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

  function spawnShockwave(cx, cy, color, layerId = 'fx-layer') {
    const layer = $(layerId);
    if (!layer) return;
    const pos = svgToPct(cx, cy, layerId);
    const ring = document.createElement('span');
    ring.className = 'fx-shockwave';
    ring.style.left = pos.left;
    ring.style.top = pos.top;
    ring.style.borderColor = color || '#ffffff';
    layer.appendChild(ring);
    setTimeout(() => ring.remove(), 580);
  }

  function spawnRegionBurst(cx, cy, color, count = 9, layerId = 'fx-layer') {
    const layer = $(layerId);
    if (!layer) return;
    const pos = svgToPct(cx, cy, layerId);
    for (let i = 0; i < count; i++) {
      const p = document.createElement('span');
      p.className = 'fx-particle';
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
      const dist = 24 + Math.random() * 40;
      p.style.left = pos.left;
      p.style.top = pos.top;
      p.style.background = i % 3 === 0 ? '#ffffff' : color;
      p.style.setProperty('--dx', `${Math.cos(angle) * dist}px`);
      p.style.setProperty('--dy', `${Math.sin(angle) * dist}px`);
      p.style.setProperty('--rot', `${Math.round(Math.random() * 360 - 180)}deg`);
      layer.appendChild(p);
      setTimeout(() => p.remove(), 650);
    }
  }

  function spawnCallout(cx, cy, text, layerId = 'fx-layer') {
    const layer = $(layerId);
    if (!layer) return;
    const pos = svgToPct(cx, cy, layerId);
    const el = document.createElement('div');
    el.className = 'fx-callout';
    el.textContent = text;
    el.style.left = pos.left;
    el.style.top = pos.top;
    layer.appendChild(el);
    setTimeout(() => el.remove(), 1150);
  }

  function updateCombo(val) {
    comboCount = val;
    if (comboCount > 0) saveStats({ combo: comboCount });
    const pill = $('combo-pill');
    if (!pill) return;
    if (comboCount >= 2) {
      pill.textContent = comboCount >= 3 ? `⚡ ${comboCount}연속 콤보!` : `🔥 ${comboCount}연속!`;
      pill.classList.remove('hidden');
      pill.style.animation = 'none';
      void pill.offsetWidth;
      pill.style.animation = '';
    } else {
      pill.classList.add('hidden');
    }
  }

  function launchConfetti() {
    const layer = $('confetti-layer');
    if (!layer) return;
    layer.innerHTML = '';
    const colors = ['#FF5449', '#2B7FFF', '#14B87A', '#FFB020', '#8B5CF6'];
    for (let i = 0; i < 45; i++) {
      const piece = document.createElement('span');
      piece.className = 'confetti-piece';
      piece.style.left = `${Math.random() * 100}%`;
      piece.style.background = colors[i % colors.length];
      piece.style.animationDelay = `${Math.random() * 0.8}s`;
      piece.style.animationDuration = `${1.8 + Math.random() * 1.1}s`;
      layer.appendChild(piece);
    }
  }

  // ---------------- Home Emblem & 4-Map Preview Tab ----------------
  function renderPreviewMap(mapId) {
    const M = window.MapRegistry.getMap(mapId);
    const previewSvg = $('preview-svg');
    if (!previewSvg || !M) return;
    previewSvg.innerHTML = '';
    const routesLayer = document.createElementNS(SVG_NS, 'g');
    const shapesLayer = document.createElementNS(SVG_NS, 'g');
    const labelsLayer = document.createElementNS(SVG_NS, 'g');
    const demoColors = ['#FF5449', '#2B7FFF', '#14B87A', '#FFB020'];
    let colorStep = 0;

    (M.SEA_ROUTES || []).forEach(([idA, idB]) => {
      const a = M.REGION_MAP[idA], b = M.REGION_MAP[idB];
      if (!a || !b) return;
      const ln = document.createElementNS(SVG_NS, 'line');
      ln.setAttribute('x1', String(a.cx)); ln.setAttribute('y1', String(a.cy));
      ln.setAttribute('x2', String(b.cx)); ln.setAttribute('y2', String(b.cy));
      ln.setAttribute('class', 'sea-route-line');
      routesLayer.appendChild(ln);
    });

    M.REGIONS.forEach((r) => {
      const g = document.createElementNS(SVG_NS, 'g');
      g.setAttribute('class', `region-group valid${r.defaultSpecial ? ' special-' + r.defaultSpecial : ''}`);
      g.style.cursor = 'pointer';

      const pathEl = document.createElementNS(SVG_NS, 'path');
      pathEl.setAttribute('d', r.d);
      pathEl.setAttribute('class', 'region-poly');
      g.appendChild(pathEl);

      const label = document.createElementNS(SVG_NS, 'text');
      label.setAttribute('x', String(r.cx));
      label.setAttribute('y', String(r.defaultSpecial ? r.cy + 7 : r.cy));
      const isDarkBg = r.defaultSpecial === 'bomb' || r.defaultSpecial === 'mystery';
      label.setAttribute('class', `region-label${isDarkBg ? ' label-light' : ''}`);
      label.textContent = r.name.split('·')[0];
      labelsLayer.appendChild(label);

      if (r.defaultSpecial) {
        const ic = document.createElementNS(SVG_NS, 'text');
        ic.setAttribute('x', String(r.cx));
        ic.setAttribute('y', String(r.cy - 7));
        ic.setAttribute('class', 'region-icon');
        ic.textContent = r.defaultSpecial === 'gold' ? '★' : r.defaultSpecial === 'bomb' ? '💣' : '❓';
        labelsLayer.appendChild(ic);
      }

      g.addEventListener('click', () => {
        const col = demoColors[colorStep % demoColors.length];
        colorStep++;
        pathEl.style.fill = col;
        label.classList.add('label-light');
        g.classList.add('owned');
        g.classList.remove('region-pop');
        void g.getBoundingClientRect();
        g.classList.add('region-pop');
        window.SoundFX.capture();
        haptic(18);
        spawnShockwave(r.cx, r.cy, col, 'preview-fx-layer');
        spawnRegionBurst(r.cx, r.cy, col, 10, 'preview-fx-layer');
        spawnCallout(r.cx, r.cy, `${r.name}!`, 'preview-fx-layer');
        const spLabel =
          r.defaultSpecial === 'gold'
            ? ' · ★ 황금 (+1 확장)'
            : r.defaultSpecial === 'bomb'
            ? ' · 💣 인접 동시폭격'
            : r.defaultSpecial === 'mystery'
            ? ' · ❓ 랜덤 효과'
            : '';
        $('preview-info-bar').textContent = `[${M.shortName}] ${r.name} — ${r.desc}${spLabel}`;
      });

      shapesLayer.appendChild(g);
    });
    previewSvg.appendChild(routesLayer);
    previewSvg.appendChild(shapesLayer);
    previewSvg.appendChild(labelsLayer);
    $('preview-info-bar').textContent = `${M.label} (${M.TOTAL}개 구역) · 구역을 눌러 손맛과 랜드마크를 체험해 보세요!`;
  }

  function renderLandmarkListForMap(mapId) {
    const M = window.MapRegistry.getMap(mapId);
    const lmList = $('landmark-list');
    if (!lmList || !M) return;
    lmList.innerHTML = '';
    M.REGIONS.filter((r) => r.defaultSpecial).forEach((r) => {
      const icon = r.defaultSpecial === 'gold' ? '★' : r.defaultSpecial === 'bomb' ? '💣' : '❓';
      const effect =
        r.defaultSpecial === 'gold'
          ? '인접 +1곳'
          : r.defaultSpecial === 'bomb'
          ? '인접 폭격'
          : '추가턴/+2';
      const item = document.createElement('div');
      item.className = 'lm-item';
      item.innerHTML = `<div><strong>${icon} ${r.name}</strong><small>${r.desc}</small></div><span>${effect}</span>`;
      lmList.appendChild(item);
    });
  }

  function initHomeDaeguMaps() {
    const M = window.MapRegistry.getMap('korea');
    const emblemSvg = $('emblem-svg');
    if (emblemSvg && M) {
      emblemSvg.innerHTML = '';
      const palette = ['#FF5449', '#2B7FFF', '#14B87A', '#FFB020', '#efe9dc'];
      M.REGIONS.forEach((r, idx) => {
        const pathEl = document.createElementNS(SVG_NS, 'path');
        pathEl.setAttribute('d', r.d);
        pathEl.setAttribute('class', 'emblem-poly');
        pathEl.setAttribute('fill', palette[idx % palette.length]);
        emblemSvg.appendChild(pathEl);
      });
    }
    renderPreviewMap('daegu');
    renderLandmarkListForMap('daegu');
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
      window.SoundFX.pop();
    });
  });

  // In-game Side Tabs
  document.querySelectorAll('.side-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.side-tab').forEach((t) => t.classList.remove('active'));
      document.querySelectorAll('.side-tab-panel').forEach((p) => p.classList.remove('active'));
      tab.classList.add('active');
      $(`sidetab-${tab.dataset.sidetab}`).classList.add('active');
    });
  });

  initSegGroup('solo-map');
  initSegGroup('pass-map');
  initSegGroup('online-map');
  initSegGroup('preview-map-sel', (val) => renderPreviewMap(val));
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

  $('btn-zoom-in').addEventListener('click', () => {
    zoomMapBy(0.75);
    window.SoundFX.pop();
  });

  $('btn-zoom-out').addEventListener('click', () => {
    zoomMapBy(1.33);
    window.SoundFX.pop();
  });

  $('btn-map-zoom').addEventListener('click', () => {
    if (mapView.w < 460) applyMapView(VIEW_FULL);
    else applyMapView(getDowntownView());
    window.SoundFX.pop();
  });

  $('btn-try-mission').addEventListener('click', () => {
    const challenge = window.QuizEngine.generateChallenge();
    window.MissionModal.open({
      challenge,
      badgeText: '🎯 미션 맛보기 체험',
      onComplete: () => {
        setTimeout(() => window.MissionModal.close(), 1100);
      },
    });
  });

  function useLocalSkill(skill) {
    const state = localState;
    if (!state || state.busy || state.finished) return;
    const p = state.players[state.turnIndex];
    if (!p || p.isBot || !p.skills || (p.skills[skill] || 0) <= 0) return;

    const M = getActiveMap();
    const owned = M.REGIONS.filter((r) => state.regions[r.id].owner === p.index);
    if (!owned.length) return;

    if (skill === 'shield') {
      const candidates = owned.filter((r) => !state.regions[r.id].base && !state.regions[r.id].shield);
      if (!candidates.length) return showToast('🛡️ 방어막을 걸 수 있는 일반 영토가 없습니다!');
      candidates.sort((a, b) => (state.prices[b.id]?.price || 0) - (state.prices[a.id]?.price || 0));
      const target = candidates[0];
      state.regions[target.id].shield = true;
      p.skills.shield--;
      window.SoundFX.success();
      haptic([15, 25, 20]);
      spawnShockwave(target.cx, target.cy, '#2B7FFF');
      spawnCallout(target.cx, target.cy, `🛡️ ${target.name} 보호!`);
      pushLocalLog(state, `🛡️ ${p.name}님이 [${target.name}]에 1턴 방어막 발동!`);
      renderGame(state);
    } else if (skill === 'pump') {
      owned.sort((a, b) => (state.prices[b.id]?.price || 0) - (state.prices[a.id]?.price || 0));
      const target = owned[0];
      const pr = state.prices[target.id];
      const next = Math.min(22.0, Number((pr.price + 3.0).toFixed(1)));
      pr.delta = Number((next - pr.price).toFixed(1));
      pr.price = next;
      p.skills.pump--;
      recountLocalTiles(state);
      window.SoundFX.success();
      haptic([20, 25, 35]);
      spawnShockwave(target.cx, target.cy, '#FF5449');
      spawnRegionBurst(target.cx, target.cy, '#FFB020', 12);
      spawnCallout(target.cx, target.cy, `📈 ${target.name} +${pr.delta.toFixed(1)}억!`);
      pushLocalLog(state, `📈 ${p.name}님이 [${target.name}] 땅값 펌핑 (+${pr.delta.toFixed(1)}억)!`);
      renderGame(state);
    }
  }

  $('btn-skill-shield').addEventListener('click', () => {
    if (mode === 'online') sendWS({ type: 'use_skill', skill: 'shield' });
    else useLocalSkill('shield');
  });

  $('btn-skill-pump').addEventListener('click', () => {
    if (mode === 'online') sendWS({ type: 'use_skill', skill: 'pump' });
    else useLocalSkill('pump');
  });

  // ---------------- Local Game Engine (Daegu Map) ----------------
  function recountLocalTiles(state) {
    const M = getActiveMap();
    const counts = M.countTerritories(state.regions, state.players.length);
    const assets = M.calcAssets(state.regions, state.prices, state.players.length);
    state.players.forEach((p, idx) => {
      p.tiles = counts[idx] || 0;
      p.assets = assets[idx] || 0;
      p.synergies = M.getActiveSynergies(state.regions, idx);
    });
  }

  function awardLocalStreak(state, pIdx) {
    const p = state.players[pIdx];
    if (!p || p.isBot) return;
    if (!p.skills) p.skills = { shield: 0, pump: 0 };
    p.streak = (p.streak || 0) + 1;
    updateCombo(p.streak);
    if (p.streak >= 3) {
      p.streak = 0;
      if (p.skills.shield <= p.skills.pump) {
        p.skills.shield++;
        pushLocalLog(state, `⚡ ${p.name}님 3연속 콤보! [🛡️ 방어막] 스킬 획득!`);
      } else {
        p.skills.pump++;
        pushLocalLog(state, `⚡ ${p.name}님 3연속 콤보! [📈 +3억 펌핑] 스킬 획득!`);
      }
    }
  }

  function pushLocalLog(state, text) {
    state.log.push({ text, ts: Date.now() });
    if (state.log.length > 25) state.log.shift();
    showToast(text);
  }

  function startLocalGame(config) {
    if (botTimer) { clearTimeout(botTimer); botTimer = null; }
    if (localMarketTimer) { clearInterval(localMarketTimer); localMarketTimer = null; }
    lastConfig = config;
    mode = config.mode;
    activeMapId = config.mapId || 'daegu';
    const M = getActiveMap();
    renderLandmarkListForMap(activeMapId);
    prevRegionOwners = null;
    updateCombo(0);
    applyMapView(VIEW_FULL);

    const players = config.players.map((p, idx) => ({
      index: idx,
      name: p.name,
      isBot: p.isBot,
      color: PLAYER_THEMES[idx].color,
      emoji: PLAYER_THEMES[idx].emoji,
      tiles: 1,
      assets: 0,
      streak: 0,
      skills: { shield: 0, pump: 0 },
      synergies: [],
    }));

    localState = {
      mode: config.mode,
      mapId: activeMapId,
      difficulty: config.difficulty || 'normal',
      regions: M.createInitialState(players.length),
      prices: M.createInitialPrices(),
      players,
      turnIndex: 0,
      totalTurns: 0,
      maxTotalTurns: players.length * config.turnsPerPlayer,
      busy: false,
      finished: false,
      log: [{ text: `🗺️ ${M.label} 부동산 영토전 시작! 땅값이 5초마다 실시간 변동됩니다.` }],
    };

    recountLocalTiles(localState);
    $('side-room-tag').classList.add('hidden');
    $('gameover-overlay').classList.add('hidden');
    showScreen('game');
    showToast(`${players[0].name}님의 턴! 비싼 ${M.shortName} 땅을 노려 확장하세요.`);
    renderGame(localState);

    localMarketTimer = setInterval(() => {
      if (!localState || localState.finished) return;
      const headline = getActiveMap().tickMarketPrices(localState.prices);
      recountLocalTiles(localState);
      if (headline) pushLocalLog(localState, headline);
      renderGame(localState, true);
    }, 5500);

    maybeRunLocalBot();
  }

  $('btn-start-solo').addEventListener('click', () => {
    const mapId = getSegVal('solo-map') || 'daegu';
    const count = Number(getSegVal('solo-players') || 2);
    const diff = getSegVal('solo-diff') || 'normal';
    const turns = Number(getSegVal('solo-turns') || 12);
    const myName = ($('solo-name').value || '나').trim().slice(0, 10) || '나';
    const players = [{ name: myName, isBot: false }];
    const botNames = ['AI 알파', 'AI 베타', 'AI 감마'];
    for (let i = 1; i < count; i++) players.push({ name: botNames[i - 1], isBot: true });
    startLocalGame({ mode: 'solo', mapId, players, difficulty: diff, turnsPerPlayer: turns });
  });

  $('btn-start-pass').addEventListener('click', () => {
    const mapId = getSegVal('pass-map') || 'daegu';
    const count = Number(getSegVal('pass-players') || 2);
    const turns = Number(getSegVal('pass-turns') || 12);
    const inputs = Array.from($('pass-nicks').querySelectorAll('input'));
    const players = [];
    for (let i = 0; i < count; i++) {
      const name = (inputs[i]?.value || `플레이어 ${i + 1}`).trim().slice(0, 10) || `플레이어 ${i + 1}`;
      players.push({ name, isBot: false });
    }
    startLocalGame({ mode: 'pass', mapId, players, turnsPerPlayer: turns });
  });

  function getAiParams(diff) {
    if (diff === 'easy') return { acc: 0.52, minMs: 4200, maxMs: 7200 };
    if (diff === 'hard') return { acc: 0.85, minMs: 1800, maxMs: 3600 };
    return { acc: 0.70, minMs: 2800, maxMs: 5200 };
  }

  // Replace any remaining window.DaeguMap references inside local gameplay helpers
  function applyLocalCapture(state, winnerIdx, regionId, special) {
    const M = getActiveMap();
    const actor = state.players[winnerIdx];
    const meta = M.REGION_MAP[regionId];
    let extraTurn = false;
    let note = '';

    state.regions[regionId].owner = winnerIdx;
    state.regions[regionId].special = null;
    state.regions[regionId].shield = false;

    if (!actor.isBot) awardLocalStreak(state, winnerIdx);

    if (special === 'bomb') {
      window.SoundFX.bomb();
      haptic([25, 30, 50]);
      let blasted = 0;
      meta.neighbors.forEach((nId) => {
        const nb = state.regions[nId];
        if (nb && (!nb.base || nb.owner === winnerIdx) && nb.owner !== winnerIdx) {
          nb.owner = winnerIdx;
          nb.special = null;
          blasted++;
        }
      });
      note = ` 💣 인접 동시 폭격 (+${blasted}곳)!`;
    } else if (special === 'gold') {
      haptic([15, 25, 30]);
      const bonus = M.claimRandomAdjacent(state.regions, winnerIdx, 1);
      note = bonus.length ? ` ★ 황금 (+${M.REGION_MAP[bonus[0]].name} 추가)!` : ' ★ 황금 점령!';
    } else if (special === 'mystery') {
      haptic([15, 25, 30]);
      if (Math.random() < 0.5) {
        extraTurn = true;
        note = ' ❓ 미스터리: 한 번 더 턴!';
      } else {
        const bonus = M.claimRandomAdjacent(state.regions, winnerIdx, 2);
        note = ` ❓ 미스터리: +${bonus.length}구역 확장!`;
      }
    } else {
      haptic(18);
    }

    const enc = M.applyEncirclement(state.regions, winnerIdx);
    if (enc.length) note += ` · 포위 +${enc.length}곳!`;

    recountLocalTiles(state);
    pushLocalLog(state, `${actor.emoji} ${actor.name} [${meta.name}] 점령!${note}`);
    finishLocalTurn(state, extraTurn);
  }

  function finishLocalTurn(state, extraTurn) {
    state.busy = false;
    if (!extraTurn) {
      state.totalTurns++;
      state.turnIndex = (state.turnIndex + 1) % state.players.length;
    }
    // Expire shields owned by the player whose turn just began
    const M = getActiveMap();
    for (const r of M.REGIONS) {
      if (state.regions[r.id].owner === state.turnIndex && state.regions[r.id].shield) {
        state.regions[r.id].shield = false;
      }
    }
    recountLocalTiles(state);
    renderGame(state);

    const occupied = state.players.reduce((s, p) => s + p.tiles, 0);
    if (state.totalTurns >= state.maxTotalTurns || occupied >= M.TOTAL) {
      state.finished = true;
      if (localMarketTimer) { clearInterval(localMarketTimer); localMarketTimer = null; }
      showGameOver(state);
      return;
    }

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
      badgeText: '⚡ 대구 전역 돌발 미션 (+2곳!)',
      duelText: `AI 예상 기록: ${(aiTime / 1000).toFixed(1)}초 이내에 클리어!`,
      onComplete: ({ success, timeMs }) => {
        setTimeout(() => {
          window.MissionModal.close();
          if (success && timeMs <= aiTime + 600) {
            const M = getActiveMap();
            const gained = M.claimRandomAdjacent(state.regions, 0, 2);
            const enc = M.applyEncirclement(state.regions, 0);
            recountLocalTiles(state);
            updateCombo(comboCount + 1);
            pushLocalLog(state, `⚡ 돌발 미션 우승! ${state.players[0].name}님 +${gained.length + enc.length}곳!`);
          } else {
            updateCombo(0);
            const randBot = 1 + Math.floor(Math.random() * (state.players.length - 1));
            const gained = getActiveMap().claimRandomAdjacent(state.regions, randBot, 1);
            recountLocalTiles(state);
            pushLocalLog(state, `⚡ 돌발 미션: ${state.players[randBot].name}가 +${gained.length}곳 획득!`);
          }
          state.busy = false;
          renderGame(state);
          maybeRunLocalBot();
        }, 900);
      },
    });
  }

  function handleLocalRegionClick(regionId) {
    const state = localState;
    const M = getActiveMap();
    if (!state || state.busy || state.finished) return;
    const actor = state.players[state.turnIndex];
    if (actor.isBot) return;
    if (!M.isValidMove(state.regions, actor.index, regionId)) return;

    const cell = state.regions[regionId];
    const meta = M.REGION_MAP[regionId];

    // Normal empty district -> instant capture
    if (cell.owner === -1 && !cell.special) {
      window.SoundFX.capture();
      haptic(16);
      cell.owner = actor.index;
      awardLocalStreak(state, actor.index);
      const enc = M.applyEncirclement(state.regions, actor.index);
      recountLocalTiles(state);
      pushLocalLog(state, `${actor.emoji} ${actor.name}님이 [${meta.name}] 점령${enc.length ? ` + 포위 ${enc.length}곳!` : ''}`);
      finishLocalTurn(state, false);
      return;
    }

    // Special landmark OR Enemy district -> Mission/Quiz!
    state.busy = true;
    const isEnemy = cell.owner !== -1 && cell.owner !== actor.index;
    const defender = isEnemy ? state.players[cell.owner] : null;
    const challenge = window.QuizEngine.generateChallenge();

    let badgeText = `🎯 ${meta.name} 미션`;
    if (cell.special === 'gold') badgeText = `★ ${meta.name} 황금 랜드마크`;
    else if (cell.special === 'bomb') badgeText = `💣 ${meta.name} 인접 폭격`;
    else if (cell.special === 'mystery') badgeText = `❓ ${meta.name} 미스터리`;
    else if (isEnemy) badgeText = `⚔️ ${meta.name} 탈환전!`;

    let duelText = '';
    let aiTargetMs = Infinity;
    let aiCorrect = false;
    if (isEnemy && defender && defender.isBot) {
      const ai = getAiParams(state.difficulty);
      aiCorrect = Math.random() < ai.acc;
      aiTargetMs = ai.minMs + Math.floor(Math.random() * (ai.maxMs - ai.minMs));
      duelText = `VS ${defender.name}`;
    } else if (isEnemy && defender) {
      duelText = `${actor.name} 공격 → ${defender.name}`;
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
            if (win) applyLocalCapture(state, actor.index, regionId, cell.special);
            else {
              updateCombo(0);
              pushLocalLog(state, `🛡️ ${defender.name}가 [${meta.name}] 방어 성공!`);
              finishLocalTurn(state, false);
            }
          } else {
            if (success) applyLocalCapture(state, actor.index, regionId, cell.special);
            else {
              updateCombo(0);
              pushLocalLog(state, `❌ ${actor.name}님 [${meta.name}] 미션 실패!`);
              finishLocalTurn(state, false);
            }
          }
        }, 880);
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
      const M = getActiveMap();
      const valid = M.getValidMoves(state.regions, actor.index);
      if (!valid.length) return finishLocalTurn(state, false);

      valid.sort((a, b) => {
        const ca = state.regions[a], cb = state.regions[b];
        const sa = ca.special ? 3.2 : ca.owner === -1 ? 2.2 : 1.5;
        const sb = cb.special ? 3.2 : cb.owner === -1 ? 2.2 : 1.5;
        return sb - sa + (Math.random() - 0.5) * 1.4;
      });
      const regionId = valid[0];
      const cell = state.regions[regionId];
      const meta = M.REGION_MAP[regionId];

      // Bot attacks human -> Defense Mission!
      if (cell.owner === 0 && !state.players[0].isBot) {
        const challenge = window.QuizEngine.generateChallenge();
        const ai = getAiParams(state.difficulty);
        const aiTime = ai.minMs + Math.floor(Math.random() * (ai.maxMs - ai.minMs));
        const aiOk = Math.random() < ai.acc;

        window.MissionModal.open({
          challenge,
          badgeText: `🛡️ ${meta.name} 긴급 방어전!`,
          duelText: `${actor.name}의 기습 공격!`,
          onComplete: ({ success, timeMs }) => {
            setTimeout(() => {
              window.MissionModal.close();
              const defended = success && (!aiOk || timeMs <= aiTime + 350);
              if (defended) {
                haptic(18);
                pushLocalLog(state, `🛡️ ${state.players[0].name}님 [${meta.name}] 방어 성공!`);
                finishLocalTurn(state, false);
              } else {
                updateCombo(0);
                applyLocalCapture(state, actor.index, regionId, cell.special);
              }
            }, 880);
          },
        });
        return;
      }

      if (cell.owner === -1 && !cell.special) {
        cell.owner = actor.index;
        const enc = M.applyEncirclement(state.regions, actor.index);
        recountLocalTiles(state);
        pushLocalLog(state, `${actor.emoji} ${actor.name} [${meta.name}] 점령${enc.length ? ` + 포위 ${enc.length}곳!` : ''}`);
        finishLocalTurn(state, false);
      } else {
        const ai = getAiParams(state.difficulty);
        if (Math.random() < ai.acc) applyLocalCapture(state, actor.index, regionId, cell.special);
        else {
          pushLocalLog(state, `${actor.emoji} ${actor.name} [${meta.name}] 미션 실패!`);
          finishLocalTurn(state, false);
        }
      }
    }, 680);
  }

  // ---------------- Online WebSocket / P2P Client ----------------
  function setOnlineError(msg) {
    const el = $('online-error');
    if (!msg) el.classList.add('hidden');
    else { el.textContent = msg; el.classList.remove('hidden'); }
  }

  function isLocalServer() {
    return location.hostname === 'localhost' || location.hostname === '127.0.0.1' || /^192\.168\.|^10\.|^172\.(1[6-9]|2\d|3[01])\./.test(location.hostname);
  }

  function ensureWS(onReady) {
    if (!isLocalServer() && window.P2PTransport) {
      if (p2p) { try { p2p.close(); } catch (_) {} }
      setOnlineError('');
      p2p = window.P2PTransport.create((msg) => handleOnlineMsg(msg));
      onReady();
      return;
    }

    if (ws && ws.readyState === WebSocket.OPEN) return onReady();
    if (ws) { try { ws.close(); } catch (_) {} }
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    ws = new WebSocket(`${proto}//${location.host}/ws`);
    ws.onopen = () => { setOnlineError(''); onReady(); };
    ws.onerror = () => {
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
    ws.onmessage = (ev) => handleOnlineMsg(JSON.parse(ev.data));
  }

  function sendWS(obj) {
    if (p2p) return p2p.send(obj);
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj));
  }

  $('btn-create-room').addEventListener('click', () => {
    const name = ($('online-name').value || '학생1').trim().slice(0, 10) || '학생1';
    const maxPlayers = Number(getSegVal('online-max') || 2);
    const mapId = getSegVal('online-map') || 'daegu';
    ensureWS(() => sendWS({ type: 'create_room', name, maxPlayers, mapId, turnsPerPlayer: 10 }));
  });

  $('btn-join-room').addEventListener('click', () => {
    const name = ($('online-name').value || '학생').trim().slice(0, 10) || '학생';
    const code = ($('online-code').value || '').trim().toUpperCase();
    if (code.length < 4) return setOnlineError('4자리 방 코드를 입력해주세요.');
    ensureWS(() => sendWS({ type: 'join_room', name, code }));
  });

  $('btn-copy-code').addEventListener('click', () => {
    const code = $('lobby-code').textContent;
    if (navigator.clipboard) navigator.clipboard.writeText(code).catch(() => {});
    $('btn-copy-code').textContent = '복사됨!';
    setTimeout(() => ($('btn-copy-code').textContent = '복사'), 1300);
  });

  $('btn-add-bot').addEventListener('click', () => sendWS({ type: 'add_bot' }));
  $('btn-lobby-start').addEventListener('click', () => sendWS({ type: 'start_game' }));
  $('btn-leave-lobby').addEventListener('click', () => quitToHome());

  function clearOnlineClickLock() {
    onlineClickLock = false;
    if (onlineClickLockTimer) { clearTimeout(onlineClickLockTimer); onlineClickLockTimer = null; }
  }

  function handleOnlineMsg(msg) {
    if (msg.type === 'error') {
      clearOnlineClickLock();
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
      clearOnlineClickLock();
      if (modalCloseTimer) { clearTimeout(modalCloseTimer); modalCloseTimer = null; }
      onlineState = msg.state;
      activeMapId = onlineState.mapId || 'daegu';
      renderLandmarkListForMap(activeMapId);
      prevRegionOwners = null;
      updateCombo(0);
      applyMapView(VIEW_FULL);
      $('side-room-tag').textContent = `${getActiveMap().shortName} · ${onlineState.code}`;
      $('side-room-tag').classList.remove('hidden');
      $('gameover-overlay').classList.add('hidden');
      showScreen('game');
      renderGame(onlineState);
      return;
    }
    if (msg.type === 'state_update') {
      clearOnlineClickLock();
      onlineState = msg.state;
      window.SoundFX.capture();
      renderGame(onlineState);
      return;
    }
    if (msg.type === 'market_update') {
      onlineState = msg.state;
      if (msg.headline) showToast(msg.headline);
      renderGame(onlineState, true);
      return;
    }
    if (msg.type === 'challenge_start') {
      clearOnlineClickLock();
      // CRITICAL: cancel any pending close timer from the previous challenge so it never kills this new modal!
      if (modalCloseTimer) { clearTimeout(modalCloseTimer); modalCloseTimer = null; }
      activeChallengeId = msg.challenge ? msg.challenge.id : null;
      if (msg.state) { onlineState = msg.state; renderGame(onlineState); }
      const isParticipant = msg.participants.includes(myOnlineIndex);
      const rName = msg.regionName || '대구';
      let badgeText = `🎯 ${rName} 미션`;
      let duelText = '';
      if (msg.mode === 'global') {
        badgeText = '⚡ 대구 전역 돌발 미션 (+2곳!)';
        duelText = '가장 먼저 성공하는 1명이 우승!';
      } else if (msg.mode === 'duel') {
        const att = onlineState.players[msg.attackerIndex];
        const def = onlineState.players[msg.defenderIndex];
        badgeText = myOnlineIndex === msg.defenderIndex ? `🛡️ ${rName} 긴급 방어전!` : `⚔️ ${rName} 실시간 대결!`;
        duelText = `${att.name} VS ${def.name}`;
      } else if (msg.special === 'gold') badgeText = `★ ${rName} 황금 랜드마크`;
      else if (msg.special === 'bomb') badgeText = `💣 ${rName} 인접 폭격`;
      else if (msg.special === 'mystery') badgeText = `❓ ${rName} 미스터리`;

      const thisChallengeId = activeChallengeId;
      window.MissionModal.open({
        challenge: msg.challenge,
        badgeText,
        duelText,
        spectator: !isParticipant,
        onComplete: ({ success, timeMs }) => {
          if (!isParticipant) return;
          sendWS({ type: 'challenge_submit', challengeId: thisChallengeId, success, timeMs });
          if (msg.mode === 'duel' || msg.mode === 'global') {
            window.MissionModal.showWaitingText('상대 결과를 기다리는 중...');
          }
        },
      });
      return;
    }
    if (msg.type === 'challenge_resolved') {
      clearOnlineClickLock();
      showToast(msg.summary);
      if (msg.state) { onlineState = msg.state; renderGame(onlineState); }
      if (modalCloseTimer) clearTimeout(modalCloseTimer);
      const resolvedId = activeChallengeId;
      modalCloseTimer = setTimeout(() => {
        if (activeChallengeId === resolvedId) {
          window.MissionModal.close();
          activeChallengeId = null;
        }
        modalCloseTimer = null;
      }, 850);
      return;
    }
    if (msg.type === 'reaction') {
      spawnReaction(msg.name, msg.emoji);
      return;
    }
    if (msg.type === 'game_over') {
      clearOnlineClickLock();
      if (modalCloseTimer) { clearTimeout(modalCloseTimer); modalCloseTimer = null; }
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

  // ---------------- Unified Multi-Map SVG Renderer ----------------
  function renderGame(state, isMarketTick = false) {
    if (state.mapId && state.mapId !== activeMapId) {
      activeMapId = state.mapId;
      renderLandmarkListForMap(activeMapId);
    }
    const Daegu = getActiveMap();
    const activePlayer = state.players[state.turnIndex];
    const isMyTurn = mode === 'online' ? state.turnIndex === myOnlineIndex : !activePlayer.isBot;

    $('hud-turn-dot').style.background = activePlayer.color;
    $('hud-turn-text').textContent =
      mode === 'online'
        ? state.turnIndex === myOnlineIndex
          ? `내 턴! (${activePlayer.name})`
          : `${activePlayer.name}의 턴`
        : `${activePlayer.name}의 턴`;
    $('hud-turn-counter').textContent = `${Math.min(state.totalTurns + 1, state.maxTotalTurns)} / ${state.maxTotalTurns}`;

    if (!isMarketTick && state.log && state.log.length) showToast(state.log[state.log.length - 1].text);

    // 15s Online Turn Timer HUD
    const timerPill = $('turn-timer-pill');
    if (turnHudTimer) { clearInterval(turnHudTimer); turnHudTimer = null; }
    if (mode === 'online' && state.turnDeadline) {
      const updateTimerPill = () => {
        const sec = Math.max(0, Math.ceil((state.turnDeadline - Date.now()) / 1000));
        timerPill.textContent = `⏱️ ${sec}s`;
        timerPill.classList.toggle('urgent', sec <= 5);
        timerPill.classList.remove('hidden');
      };
      updateTimerPill();
      turnHudTimer = setInterval(updateTimerPill, 250);
    } else if (timerPill) {
      timerPill.classList.add('hidden');
    }

    // 3-Combo Skill Bar Update
    const myPlayer = mode === 'online' ? state.players[myOnlineIndex] : state.players[state.turnIndex];
    const mySkills = (myPlayer && myPlayer.skills) || { shield: 0, pump: 0 };
    const canUseSkill = isMyTurn && myPlayer && !myPlayer.isBot;
    $('cnt-shield').textContent = String(mySkills.shield || 0);
    $('cnt-pump').textContent = String(mySkills.pump || 0);
    $('btn-skill-shield').disabled = !(canUseSkill && (mySkills.shield || 0) > 0);
    $('btn-skill-pump').disabled = !(canUseSkill && (mySkills.pump || 0) > 0);
    $('skill-hint').textContent =
      (mySkills.shield || 0) + (mySkills.pump || 0) > 0
        ? '⚡ 필살기 준비 완료! (턴 소모 없음)'
        : `⚡ 3연속 점령 시 필살기 (${myPlayer?.streak || 0}/3)`;

    // Tug-of-War Bar (based on live total land assets!)
    const tugBar = $('tug-bar');
    if (tugBar) {
      tugBar.innerHTML = '';
      const totalAssets = state.players.reduce((s, p) => s + (p.assets || p.tiles), 0) || 1;
      state.players.forEach((p) => {
        const seg = document.createElement('div');
        seg.className = 'tug-seg';
        seg.style.width = `${((p.assets || p.tiles) / totalAssets) * 100}%`;
        seg.style.background = p.color;
        tugBar.appendChild(seg);
      });
    }

    // Mobile Score Strip (show live assets in 억!)
    const mScores = $('mobile-scores');
    mScores.innerHTML = '';
    state.players.forEach((p, idx) => {
      const chip = document.createElement('div');
      chip.className = `m-score-chip${idx === state.turnIndex ? ' active-turn' : ''}`;
      chip.style.borderColor = idx === state.turnIndex ? 'var(--border)' : 'var(--border-light)';
      chip.innerHTML = `<span>${p.emoji} ${p.name.slice(0, 4)}</span><span style="color:${p.color}">${(p.assets || 0).toFixed(1)}억</span>`;
      mScores.appendChild(chip);
    });

    // Side Panel Scores (ranked by total live assets!)
    const dScores = $('desktop-scores');
    dScores.innerHTML = '';
    const maxAsset = Math.max(10, ...state.players.map((p) => p.assets || 0));
    state.players.slice().sort((a, b) => (b.assets || 0) - (a.assets || 0)).forEach((p) => {
      const pct = Math.min(100, Math.round(((p.assets || 0) / maxAsset) * 100));
      const synHtml = (p.synergies || [])
        .map((s) => `<span class="syn-badge-inline">${s.icon} ${s.name} +${Math.round(s.bonus * 100)}%</span>`)
        .join('');
      const row = document.createElement('div');
      row.className = `score-row${p.index === state.turnIndex ? ' active-turn' : ''}`;
      row.innerHTML = `
        <div class="score-row-top">
          <span>${p.emoji} ${p.name}${p.index === state.turnIndex ? ' ◀' : ''}</span>
          <span style="color:${p.color}">${(p.assets || 0).toFixed(1)}억 <small style="color:var(--ink-soft)">(${p.tiles}곳)</small></span>
        </div>
        <div class="score-bar-bg">
          <div class="score-bar-fill" style="width:${pct}%; background:${p.color}"></div>
        </div>
        ${synHtml ? `<div>${synHtml}</div>` : ''}`;
      dScores.appendChild(row);
    });

    // Synergy Tracker List in "시너지" Tab
    const synList = $('synergy-list');
    if (synList) {
      synList.innerHTML = '';
      const viewerIdx = mode === 'online' ? myOnlineIndex : 0;
      Daegu.SYNERGY_SETS.forEach((set) => {
        const ownedCnt = set.ids.filter((id) => state.regions[id] && state.regions[id].owner === viewerIdx).length;
        const done = ownedCnt === set.ids.length;
        const names = set.ids.map((id) => Daegu.REGION_MAP[id].name.split('·')[0]).join('·');
        const card = document.createElement('div');
        card.className = `syn-card${done ? ' syn-done' : ''}`;
        card.innerHTML = `<div><strong>${set.icon} ${set.name} (+${Math.round(set.bonus * 100)}%)</strong><small>${names}</small></div><span>${done ? '✅ 발동!' : `${ownedCnt}/${set.ids.length}`}</span>`;
        synList.appendChild(card);
      });
    }

    // Live Market Price List Tab
    const mkList = $('market-list');
    if (mkList && state.prices) {
      mkList.innerHTML = '';
      const sortedRegions = Daegu.REGIONS.slice().sort((a, b) => (state.prices[b.id]?.price || 0) - (state.prices[a.id]?.price || 0));
      sortedRegions.forEach((meta) => {
        const pr = state.prices[meta.id] || { price: 0, delta: 0 };
        const owner = state.regions[meta.id].owner;
        const dotColor = owner >= 0 ? PLAYER_THEMES[owner].color : 'var(--tile-empty)';
        const deltaCls = pr.delta > 0 ? 'up' : pr.delta < 0 ? 'down' : 'flat';
        const deltaText = pr.delta > 0 ? `▲ +${pr.delta.toFixed(1)}` : pr.delta < 0 ? `▼ ${pr.delta.toFixed(1)}` : '−';
        const row = document.createElement('div');
        row.className = 'mk-row';
        row.innerHTML = `
          <div class="mk-left">
            <span class="mk-dot" style="background:${dotColor}"></span>
            <span>${meta.name}</span>
          </div>
          <div class="mk-right">
            <span>${pr.price.toFixed(1)}억</span>
            <span class="mk-delta ${deltaCls}">${deltaText}</span>
          </div>`;
        mkList.appendChild(row);
      });
    }

    // Log
    const logEl = $('game-log');
    logEl.innerHTML = '';
    (state.log || []).slice().reverse().forEach((item) => {
      const div = document.createElement('div');
      div.className = 'log-item';
      div.textContent = item.text;
      logEl.appendChild(div);
    });

    // Fast in-place price update during market tick! Never wipe/rebuild SVG DOM mid-click!
    const svg = $('daegu-svg');
    if (isMarketTick && svg.children.length > 0) {
      if (state.prices) {
        Daegu.REGIONS.forEach((meta) => {
          const pr = state.prices[meta.id];
          const priceEl = svg.querySelector(`[data-price-id="${meta.id}"]`);
          if (!pr || !priceEl) return;
          const cell = state.regions[meta.id];
          const isLightText = cell.owner >= 0 || cell.special === 'bomb' || cell.special === 'mystery';
          const pCls = pr.delta > 0 ? ' price-up' : pr.delta < 0 ? ' price-down' : isLightText ? ' label-light' : '';
          const arrow = pr.delta > 0 ? '▲' : pr.delta < 0 ? '▼' : '';
          priceEl.setAttribute('class', `region-price${pCls}`);
          priceEl.textContent = `${pr.price.toFixed(1)}억${arrow}`;
        });
      }
      return;
    }

    // Render SVG Regions (Layer 0: sea routes, Layer 1: shapes, Layer 2: always-on-top labels!)
    svg.innerHTML = '';
    const routesLayer = document.createElementNS(SVG_NS, 'g');
    const shapesLayer = document.createElementNS(SVG_NS, 'g');
    const labelsLayer = document.createElementNS(SVG_NS, 'g');
    (Daegu.SEA_ROUTES || []).forEach(([idA, idB]) => {
      const a = Daegu.REGION_MAP[idA], b = Daegu.REGION_MAP[idB];
      if (!a || !b) return;
      const ln = document.createElementNS(SVG_NS, 'line');
      ln.setAttribute('x1', String(a.cx)); ln.setAttribute('y1', String(a.cy));
      ln.setAttribute('x2', String(b.cx)); ln.setAttribute('y2', String(b.cy));
      ln.setAttribute('class', 'sea-route-line');
      routesLayer.appendChild(ln);
    });
    svg.appendChild(routesLayer);
    const nextOwners = {};
    const newlyChanged = [];

    Daegu.REGIONS.forEach((meta) => {
      const cell = state.regions[meta.id];
      nextOwners[meta.id] = cell.owner;

      const g = document.createElementNS(SVG_NS, 'g');
      const classes = ['region-group'];
      if (cell.owner >= 0) classes.push('owned');
      else if (cell.special) classes.push(`special-${cell.special}`);

      const canClick = isMyTurn && Daegu.isValidMove(state.regions, state.turnIndex, meta.id);
      if (canClick) {
        classes.push('valid', cell.owner === -1 ? 'empty-valid' : 'enemy-valid');
        g.style.setProperty('--active-color', activePlayer.color);
      }

      if (prevRegionOwners && prevRegionOwners[meta.id] !== cell.owner && cell.owner >= 0) {
        classes.push('region-pop');
        g.style.animationDelay = `${Math.min(newlyChanged.length * 55, 300)}ms`;
        newlyChanged.push({ meta, owner: cell.owner });
      }

      g.setAttribute('class', classes.join(' '));

      const pathEl = document.createElementNS(SVG_NS, 'path');
      pathEl.setAttribute('d', meta.d);
      pathEl.setAttribute('class', 'region-poly');
      if (cell.owner >= 0) pathEl.style.fill = PLAYER_THEMES[cell.owner].color;
      g.appendChild(pathEl);

      const iconChar = cell.base
        ? '👑'
        : cell.shield
        ? '🛡️'
        : cell.special === 'gold'
        ? '★'
        : cell.special === 'bomb'
        ? '💣'
        : cell.special === 'mystery'
        ? '❓'
        : '';

      if (iconChar) {
        const ic = document.createElementNS(SVG_NS, 'text');
        ic.setAttribute('x', String(meta.cx));
        ic.setAttribute('y', String(meta.cy - 10));
        ic.setAttribute('class', 'region-icon');
        ic.textContent = iconChar;
        labelsLayer.appendChild(ic);
      }

      const isLightText = cell.owner >= 0 || cell.special === 'bomb' || cell.special === 'mystery';
      const label = document.createElementNS(SVG_NS, 'text');
      label.setAttribute('x', String(meta.cx));
      label.setAttribute('y', String(meta.cy + 1));
      label.setAttribute('class', `region-label${isLightText ? ' label-light' : ''}`);
      label.textContent = meta.name.split('·')[0];
      labelsLayer.appendChild(label);

      if (state.prices && state.prices[meta.id]) {
        const pr = state.prices[meta.id];
        const priceEl = document.createElementNS(SVG_NS, 'text');
        priceEl.setAttribute('data-price-id', meta.id);
        priceEl.setAttribute('x', String(meta.cx));
        priceEl.setAttribute('y', String(meta.cy + 12));
        const pCls = pr.delta > 0 ? ' price-up' : pr.delta < 0 ? ' price-down' : isLightText ? ' label-light' : '';
        const arrow = pr.delta > 0 ? '▲' : pr.delta < 0 ? '▼' : '';
        priceEl.setAttribute('class', `region-price${pCls}`);
        priceEl.textContent = `${pr.price.toFixed(1)}억${arrow}`;
        labelsLayer.appendChild(priceEl);
      }

      g.addEventListener('mouseenter', () => {
        const ownerName = cell.owner >= 0 ? state.players[cell.owner].name : '빈 땅';
        const priceStr = state.prices && state.prices[meta.id] ? ` · ${state.prices[meta.id].price.toFixed(1)}억` : '';
        $('map-region-tip').textContent = `[${meta.gu}] ${meta.name} (${ownerName}${priceStr}) · ${meta.desc}`;
      });

      if (canClick) {
        g.addEventListener('click', () => {
          if (justDragged) return;
          $('map-region-tip').textContent = `[${meta.gu}] ${meta.name} · ${meta.desc}`;
          if (mode === 'online') {
            if (onlineClickLock) return;
            onlineClickLock = true;
            onlineClickLockTimer = setTimeout(() => { onlineClickLock = false; }, 650);
            sendWS({ type: 'select_tile', regionId: meta.id });
          } else {
            handleLocalRegionClick(meta.id);
          }
        });
      }

      shapesLayer.appendChild(g);
    });

    svg.appendChild(shapesLayer);
    svg.appendChild(labelsLayer);

    if (newlyChanged.length > 0) {
      const first = newlyChanged[0];
      const theme = PLAYER_THEMES[first.owner];
      if (newlyChanged.length >= 2) {
        shakeBoard();
        spawnCallout(first.meta.cx, first.meta.cy, `${first.meta.name} +${newlyChanged.length}곳!`);
      } else {
        spawnCallout(first.meta.cx, first.meta.cy, `${first.meta.name} 점령!`);
      }
      newlyChanged.slice(0, 5).forEach((ch, idx) => {
        setTimeout(() => {
          spawnShockwave(ch.meta.cx, ch.meta.cy, theme.color);
          spawnRegionBurst(ch.meta.cx, ch.meta.cy, theme.color, newlyChanged.length >= 2 ? 11 : 8);
        }, idx * 55);
      });
    }

    prevRegionOwners = nextOwners;
  }

  // Reactions
  $('reaction-bar').querySelectorAll('button').forEach((btn) => {
    btn.addEventListener('click', () => {
      const emoji = btn.dataset.emoji;
      window.SoundFX.pop();
      haptic(12);
      if (mode === 'online') sendWS({ type: 'reaction', emoji });
      else if (localState) spawnReaction(localState.players[localState.turnIndex].name, emoji);
    });
  });

  // Game Over (Ranked by Total Land Assets!)
  function showGameOver(state) {
    window.SoundFX.win();
    haptic([30, 40, 60]);
    const sorted = state.players.slice().sort((a, b) => (b.assets || 0) - (a.assets || 0));
    const top = sorted[0];
    const isTie = sorted.length > 1 && sorted[0].assets === sorted[1].assets;

    // Save local player stats
    const myIdx = mode === 'online' ? myOnlineIndex : 0;
    const myPlayer = state.players[myIdx];
    if (myPlayer && !myPlayer.isBot) {
      const iWon = !isTie && top.index === myIdx;
      saveStats({ addWin: iWon, tiles: myPlayer.tiles });
    }

    const mapLabel = getActiveMap().shortName;
    $('gameover-title').textContent = isTie ? `${mapLabel} 공동 1위!` : `${top.emoji} ${top.name} ${mapLabel} 부동산 왕!`;
    $('gameover-sub').textContent = `총 ${state.totalTurns}턴 종료 · 최종 보유 자산 기준 순위입니다.`;

    const ranks = $('final-ranks');
    ranks.innerHTML = '';
    const medals = ['🥇', '🥈', '🥉', '4️⃣'];
    sorted.forEach((p, idx) => {
      const row = document.createElement('div');
      row.className = 'rank-item';
      row.innerHTML = `<span>${medals[idx] || ''} ${p.emoji} ${p.name}</span><span style="color:${p.color}">${(p.assets || 0).toFixed(1)}억 (${p.tiles}구역)</span>`;
      ranks.appendChild(row);
    });

    $('btn-rematch').classList.toggle('hidden', mode === 'online');
    $('gameover-overlay').classList.remove('hidden');
    launchConfetti();
  }

  $('btn-rematch').addEventListener('click', () => { if (lastConfig) startLocalGame(lastConfig); });

  function quitToHome() {
    if (botTimer) { clearTimeout(botTimer); botTimer = null; }
    if (localMarketTimer) { clearInterval(localMarketTimer); localMarketTimer = null; }
    if (turnHudTimer) { clearInterval(turnHudTimer); turnHudTimer = null; }
    window.MissionModal.close();
    $('gameover-overlay').classList.add('hidden');
    if (ws) { try { ws.close(); } catch (_) {} ws = null; }
    if (p2p) { try { p2p.close(); } catch (_) {} p2p = null; }
    localState = null;
    onlineState = null;
    mode = null;
    updateCombo(0);
    showScreen('home');
  }

  $('btn-quit-game').addEventListener('click', quitToHome);
  $('btn-gameover-home').addEventListener('click', quitToHome);

  // Boot home Daegu maps, pan/zoom & stats
  initHomeDaeguMaps();
  initMapPanZoom();
  renderHomeStats();
})();
