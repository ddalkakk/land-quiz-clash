// Interactive UI renderer for all 7 quiz & mini-mission types
window.MissionModal = (function () {
  let timerRaf = null;
  let timingRaf = null;
  let activeCleanup = null;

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
    if (activeCleanup) { activeCleanup(); activeCleanup = null; }
  }

  function close() {
    clearTimers();
    const { overlay } = getEls();
    overlay.classList.add('hidden');
  }

  /**
   * Open a challenge modal.
   * @param {Object} opts
   * @param {Object} opts.challenge - from QuizEngine.generateChallenge()
   * @param {string} opts.badgeText - e.g. "⚔️ 땅 빼앗기 대결" or "★ 황금 타일 미션"
   * @param {string} [opts.duelText] - optional VS subtitle
   * @param {boolean} [opts.spectator] - true if watching other players duel
   * @param {Function} opts.onComplete - ({ success, timeMs, detail }) => void
   */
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

      // Disable interactive buttons
      els.body.querySelectorAll('button').forEach((b) => (b.disabled = true));

      if (onComplete) onComplete({ success, timeMs: elapsed, detail });
    }

    function tickTimer() {
      if (finished) return;
      const elapsed = performance.now() - startedAt;
      const remainRatio = Math.max(0, 1 - elapsed / limit);
      els.timerBar.style.width = `${remainRatio * 100}%`;
      if (remainRatio < 0.3) els.timerBar.classList.add('urgent');
      if (elapsed >= limit) {
        finish(false, '시간 초과');
        return;
      }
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

    // Render specific mission type
    if (challenge.type === 'trivia' || challenge.type === 'math') {
      const grid = document.createElement('div');
      grid.className = 'quiz-options-grid';
      challenge.options.forEach((opt, idx) => {
        const btn = document.createElement('button');
        btn.className = 'quiz-opt-btn';
        btn.textContent = opt;
        btn.addEventListener('click', () => {
          const ok = idx === challenge.answerIndex;
          btn.classList.add(ok ? 'opt-correct' : 'opt-wrong');
          if (!ok) {
            const rightBtn = grid.children[challenge.answerIndex];
            if (rightBtn) rightBtn.classList.add('opt-correct');
          }
          finish(ok);
        });
        grid.appendChild(btn);
      });
      els.body.appendChild(grid);
    } else if (challenge.type === 'chosung') {
      const banner = document.createElement('div');
      banner.className = 'chosung-banner';
      banner.textContent = challenge.chosung;
      els.body.appendChild(banner);

      const grid = document.createElement('div');
      grid.className = 'quiz-options-grid';
      challenge.options.forEach((opt, idx) => {
        const btn = document.createElement('button');
        btn.className = 'quiz-opt-btn';
        btn.textContent = opt;
        btn.addEventListener('click', () => {
          const ok = idx === challenge.answerIndex;
          btn.classList.add(ok ? 'opt-correct' : 'opt-wrong');
          if (!ok) {
            const rightBtn = grid.children[challenge.answerIndex];
            if (rightBtn) rightBtn.classList.add('opt-correct');
          }
          finish(ok);
        });
        grid.appendChild(btn);
      });
      els.body.appendChild(grid);
    } else if (challenge.type === 'stroop') {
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
    } else if (challenge.type === 'sequence') {
      let nextNum = 1;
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
            nextNum++;
            if (nextNum > challenge.numbers.length) {
              finish(true, '올클리어!');
            }
          } else {
            btn.classList.add('opt-wrong');
            finish(false, `${nextNum}번을 눌러야 해요!`);
          }
        });
        grid.appendChild(btn);
      });
      els.body.appendChild(grid);
    } else if (challenge.type === 'emoji') {
      const grid = document.createElement('div');
      grid.className = 'emoji-grid';
      challenge.grid.forEach((em, idx) => {
        const btn = document.createElement('button');
        btn.className = 'emoji-cell-btn';
        btn.textContent = em;
        btn.addEventListener('click', () => {
          const ok = idx === challenge.answerIndex;
          btn.classList.add(ok ? 'opt-correct' : 'opt-wrong');
          if (!ok) {
            const rightBtn = grid.children[challenge.answerIndex];
            if (rightBtn) rightBtn.classList.add('opt-correct');
          }
          finish(ok);
        });
        grid.appendChild(btn);
      });
      els.body.appendChild(grid);
    } else if (challenge.type === 'timing') {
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
        const ok = diff <= challenge.toleranceMs;
        finish(ok, `기록 ${(ms / 1000).toFixed(2)}초 (오차 ${(diff / 1000).toFixed(2)}초)`);
      });
    }
  }

  function showWaitingText(text) {
    const { footer } = getEls();
    if (footer) footer.innerHTML = `<span class="res-wait">⏳ ${text}</span>`;
  }

  return { open, close, showWaitingText };
})();
