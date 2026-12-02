// Interactive UI renderer for all 13 quiz & mini-mission types
window.MissionModal = (function () {
  let timerRaf = null;
  let timingRaf = null;
  let activeTimeout = null;

  function getEls() {
    return {
      overlay: document.getElementById('mission-overlay'),
      badge: document.getElementById('mission-badge'),
      duelBanner: document.getElementById('mission-duel-banner'),
      title: document.getElementById('mission-title'),
      prompt: document.getElementById('mission-prompt'),
      timerBar: document.getElementById('mission-timer-bar'),
      body: document.getElementById('mission-body'),
      footer: document.getElementById('mission-footer'),
    };
  }

  function clearTimers() {
    if (timerRaf) { cancelAnimationFrame(timerRaf); timerRaf = null; }
    if (timingRaf) { cancelAnimationFrame(timingRaf); timingRaf = null; }
    if (activeTimeout) { clearTimeout(activeTimeout); activeTimeout = null; }
  }

  function close() {
    clearTimers();
    getEls().overlay.classList.add('hidden');
  }

  function renderFourOptions(container, options, answerIndex, finish) {
    const grid = document.createElement('div');
    grid.className = 'quiz-options-grid';
    options.forEach((opt, idx) => {
      const btn = document.createElement('button');
      btn.className = 'quiz-opt-btn';
      btn.textContent = opt;
      btn.addEventListener('click', () => {
        const ok = idx === answerIndex;
        btn.classList.add(ok ? 'opt-correct' : 'opt-wrong');
        if (!ok && grid.children[answerIndex]) grid.children[answerIndex].classList.add('opt-correct');
        finish(ok);
      });
      grid.appendChild(btn);
    });
    container.appendChild(grid);
  }

  function open(opts) {
    clearTimers();
    const els = getEls();
    const { challenge, badgeText, duelText, spectator, onComplete } = opts;

    els.badge.textContent = badgeText || '🎯 미션 도전';
    if (duelText) {
      els.duelBanner.textContent = duelText;
      els.duelBanner.classList.remove('hidden');
    } else {
      els.duelBanner.classList.add('hidden');
    }

    els.title.textContent = challenge.title;
    els.prompt.textContent = challenge.prompt;
    els.body.innerHTML = '';
    els.footer.textContent = spectator ? '다른 플레이어들이 대결 중입니다...' : '';
    els.timerBar.style.width = '100%';
    els.timerBar.classList.remove('urgent');
    els.overlay.classList.remove('hidden');

    const startedAt = performance.now();
    const limit = challenge.timeLimitMs || 8500;
    let finished = false;

    function finish(success, detail) {
      if (finished) return;
      finished = true;
      clearTimers();
      const elapsed = Math.round(performance.now() - startedAt);
      if (!spectator) {
        if (success) window.SoundFX.success();
        else window.SoundFX.fail();
      }
      els.footer.innerHTML = success
        ? `<span class="res-ok">✅ 성공! (${(elapsed / 1000).toFixed(2)}초)${detail ? ' · ' + detail : ''}</span>`
        : `<span class="res-fail">❌ 실패!${detail ? ' · ' + detail : ''}</span>`;
      els.body.querySelectorAll('button').forEach((b) => (b.disabled = true));
      if (onComplete) onComplete({ success, timeMs: elapsed, detail });
    }

    function tickTimer() {
      if (finished) return;
      const elapsed = performance.now() - startedAt;
      const remainRatio = Math.max(0, 1 - elapsed / limit);
      els.timerBar.style.width = `${remainRatio * 100}%`;
      if (remainRatio < 0.3) els.timerBar.classList.add('urgent');
      if (elapsed >= limit) return finish(false, '시간 초과');
      timerRaf = requestAnimationFrame(tickTimer);
    }
    timerRaf = requestAnimationFrame(tickTimer);

    if (spectator) {
      const box = document.createElement('div');
      box.className = 'spectator-box';
      box.innerHTML = `<div class="spectator-spinner"></div><p>실시간 퀴즈 대결 진행 중...</p>`;
      els.body.appendChild(box);
      return;
    }

    const type = challenge.type;

    if (type === 'trivia' || type === 'math' || type === 'proverb') {
      renderFourOptions(els.body, challenge.options, challenge.answerIndex, finish);
    } else if (type === 'capital') {
      const banner = document.createElement('div');
      banner.className = 'flag-banner';
      banner.textContent = challenge.flag;
      els.body.appendChild(banner);
      renderFourOptions(els.body, challenge.options, challenge.answerIndex, finish);
    } else if (type === 'ox') {
      const grid = document.createElement('div');
      grid.className = 'ox-grid';
      [
        { label: 'O', sub: '맞다', val: true, cls: 'ox-o' },
        { label: 'X', sub: '아니다', val: false, cls: 'ox-x' },
      ].forEach((item) => {
        const btn = document.createElement('button');
        btn.className = `ox-btn ${item.cls}`;
        btn.innerHTML = `<strong>${item.label}</strong><span>${item.sub}</span>`;
        btn.addEventListener('click', () => {
          const ok = item.val === challenge.answer;
          btn.classList.add(ok ? 'opt-correct' : 'opt-wrong');
          finish(ok);
        });
        grid.appendChild(btn);
      });
      els.body.appendChild(grid);
    } else if (type === 'compare') {
      const grid = document.createElement('div');
      grid.className = 'compare-grid';
      [
        { text: challenge.left, side: 'left' },
        { text: challenge.right, side: 'right' },
      ].forEach((item) => {
        const btn = document.createElement('button');
        btn.className = 'compare-btn';
        btn.textContent = item.text;
        btn.addEventListener('click', () => {
          const ok = item.side === challenge.answerSide;
          btn.classList.add(ok ? 'opt-correct' : 'opt-wrong');
          finish(ok);
        });
        grid.appendChild(btn);
      });
      els.body.appendChild(grid);
    } else if (type === 'chosung') {
      const banner = document.createElement('div');
      banner.className = 'chosung-banner';
      banner.textContent = challenge.chosung;
      els.body.appendChild(banner);
      renderFourOptions(els.body, challenge.options, challenge.answerIndex, finish);
    } else if (type === 'stroop') {
      const wordEl = document.createElement('div');
      wordEl.className = 'stroop-word';
      wordEl.textContent = challenge.word;
      wordEl.style.color = challenge.wordHex;
      els.body.appendChild(wordEl);

      const grid = document.createElement('div');
      grid.className = 'quiz-options-grid';
      challenge.options.forEach((opt, idx) => {
        const btn = document.createElement('button');
        btn.className = 'quiz-opt-btn stroop-btn';
        btn.innerHTML = `<span class="color-dot" style="background:${opt.hex}"></span>${opt.label}`;
        btn.addEventListener('click', () => {
          const ok = idx === challenge.answerIndex;
          btn.classList.add(ok ? 'opt-correct' : 'opt-wrong');
          finish(ok);
        });
        grid.appendChild(btn);
      });
      els.body.appendChild(grid);
    } else if (type === 'sequence') {
      let nextNum = challenge.reverse ? challenge.numbers.length : 1;
      const step = challenge.reverse ? -1 : 1;
      const grid = document.createElement('div');
      grid.className = 'seq-grid';
      challenge.numbers.forEach((num) => {
        const btn = document.createElement('button');
        btn.className = 'seq-btn';
        btn.textContent = String(num);
        btn.addEventListener('click', () => {
          if (num === nextNum) {
            window.SoundFX.pop();
            btn.classList.add('seq-done');
            btn.disabled = true;
            nextNum += step;
            if ((step > 0 && nextNum > challenge.numbers.length) || (step < 0 && nextNum < 1)) {
              finish(true, '올클리어!');
            }
          } else {
            btn.classList.add('opt-wrong');
            finish(false, `${nextNum}번 차례!`);
          }
        });
        grid.appendChild(btn);
      });
      els.body.appendChild(grid);
    } else if (type === 'emoji') {
      const grid = document.createElement('div');
      grid.className = 'emoji-grid';
      challenge.grid.forEach((em, idx) => {
        const btn = document.createElement('button');
        btn.className = 'emoji-cell-btn';
        btn.textContent = em;
        btn.addEventListener('click', () => {
          const ok = idx === challenge.answerIndex;
          btn.classList.add(ok ? 'opt-correct' : 'opt-wrong');
          if (!ok && grid.children[challenge.answerIndex]) grid.children[challenge.answerIndex].classList.add('opt-correct');
          finish(ok);
        });
        grid.appendChild(btn);
      });
      els.body.appendChild(grid);
    } else if (type === 'timing') {
      const wrap = document.createElement('div');
      wrap.className = 'timing-wrap';
      const display = document.createElement('div');
      display.className = 'timing-display';
      display.textContent = '0.00초';
      const stopBtn = document.createElement('button');
      stopBtn.className = 'timing-stop-btn';
      stopBtn.textContent = 'STOP!';
      wrap.appendChild(display);
      wrap.appendChild(stopBtn);
      els.body.appendChild(wrap);

      const tStart = performance.now();
      function tickWatch() {
        if (finished) return;
        const ms = performance.now() - tStart;
        if (ms < challenge.hideAfterMs) {
          display.textContent = `${(ms / 1000).toFixed(2)}초`;
        } else {
          display.textContent = '?.??초';
          display.classList.add('hidden-watch');
        }
        timingRaf = requestAnimationFrame(tickWatch);
      }
      timingRaf = requestAnimationFrame(tickWatch);

      stopBtn.addEventListener('click', () => {
        const ms = performance.now() - tStart;
        const diff = Math.abs(ms - challenge.targetMs);
        display.classList.remove('hidden-watch');
        display.textContent = `${(ms / 1000).toFixed(2)}초`;
        finish(diff <= challenge.toleranceMs, `기록 ${(ms / 1000).toFixed(2)}초 (오차 ${(diff / 1000).toFixed(2)}초)`);
      });
    } else if (type === 'memory') {
      let locked = true;
      const picked = new Set();
      const targetSet = new Set(challenge.targets);
      els.footer.innerHTML = `<span class="res-wait">👀 위치를 기억하세요...</span>`;

      const grid = document.createElement('div');
      grid.className = 'mem-grid';
      for (let i = 0; i < 9; i++) {
        const btn = document.createElement('button');
        btn.className = `mem-btn${targetSet.has(i) ? ' mem-lit' : ''}`;
        btn.textContent = targetSet.has(i) ? '★' : '';
        btn.addEventListener('click', () => {
          if (locked || picked.has(i)) return;
          if (targetSet.has(i)) {
            window.SoundFX.pop();
            picked.add(i);
            btn.classList.add('opt-correct');
            btn.textContent = '★';
            if (picked.size === targetSet.size) finish(true, '완벽 기억!');
          } else {
            btn.classList.add('opt-wrong');
            finish(false, '다른 칸이었어요!');
          }
        });
        grid.appendChild(btn);
      }
      els.body.appendChild(grid);

      activeTimeout = setTimeout(() => {
        if (finished) return;
        locked = false;
        els.footer.innerHTML = `<span class="res-wait">👆 지금 3칸을 누르세요!</span>`;
        grid.querySelectorAll('.mem-btn').forEach((b) => {
          b.classList.remove('mem-lit');
          b.textContent = '';
        });
      }, challenge.revealMs || 1350);
    } else if (type === 'whack') {
      const targetSet = new Set(challenge.targets);
      const bombSet = new Set(challenge.bombs);
      let hits = 0;

      const grid = document.createElement('div');
      grid.className = 'mem-grid';
      for (let i = 0; i < 9; i++) {
        const btn = document.createElement('button');
        btn.className = 'mem-btn whack-btn';
        if (targetSet.has(i)) {
          btn.textContent = '🎯';
          btn.classList.add('whack-target');
        } else if (bombSet.has(i)) {
          btn.textContent = '💣';
          btn.classList.add('whack-bomb');
        }
        btn.addEventListener('click', () => {
          if (targetSet.has(i)) {
            window.SoundFX.pop();
            btn.classList.add('seq-done');
            btn.disabled = true;
            hits++;
            if (hits === targetSet.size) finish(true, '명중!');
          } else if (bombSet.has(i)) {
            window.SoundFX.bomb();
            btn.classList.add('opt-wrong');
            finish(false, '폭탄을 눌렀어요!');
          }
        });
        grid.appendChild(btn);
      }
      els.body.appendChild(grid);
    }
  }

  function showWaitingText(text) {
    const { footer } = getEls();
    if (footer) footer.innerHTML = `<span class="res-wait">⏳ ${text}</span>`;
  }

  return { open, close, showWaitingText };
})();
