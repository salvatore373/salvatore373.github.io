/**
 * Fail & Forget interactive walkthrough widget.
 * Demonstrates Stage 1 step utility checking, animated pruning of useless steps,
 * and next-step prefill injection across all 2^4 = 16 sequences.
 */

function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value).replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[ch]));
}

function validateData(data) {
  if (!data || typeof data !== 'object') {
    throw new Error('Missing animation dataset.');
  }
  if (!data.userRequest || typeof data.userRequest.text !== 'string') {
    throw new Error('Dataset is missing userRequest.text.');
  }
  if (data.maxSteps !== 4 || !data.steps || typeof data.steps !== 'object') {
    throw new Error('Dataset must define maxSteps=4 and a steps map.');
  }
}

function createInitialState(data) {
  return Object.freeze({
    path: '',
    keptMessages: Object.freeze([]),
    keptTokens: Number(data.userRequest.tokens) || 26,
    prunedCount: 0,
    prunedTokens: 0,
    pendingPrefill: null,
    lastStage1: null
  });
}

function getTimings() {
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduced) {
    return {
      prefillLead: 40,
      genThought: 50,
      genTool: 50,
      scanTick: 25,
      scanTicks: 4,
      verdictHold: 80,
      uselessPause: 80,
      deleteCollapse: 90
    };
  }
  return {
    prefillLead: 220,
    genThought: 220,
    genTool: 240,
    scanTick: 145,
    scanTicks: 6,
    verdictHold: 240,
    uselessPause: 400,
    deleteCollapse: 460
  };
}

function buildShellHtml(caption) {
  const captionHtml = caption
    ? `<figcaption class="ff-caption">${escapeHtml(caption)}</figcaption>`
    : '';
  return `
    <figure class="ff-figure">
      <div class="ff-widget" data-ff-root>
        <div class="ff-header">
          <div class="ff-header-left">
            <span class="ff-title-badge"><span class="ff-live-dot" aria-hidden="true"></span>Interactive Demo · Fail &amp; Forget</span>
            <div class="ff-step-dots" data-ff-dots aria-label="Step progress"></div>
          </div>
          <div class="ff-header-right">
            <div class="ff-stats" data-ff-stats></div>
            <button type="button" class="ff-icon-btn" data-ff-back>Step Back</button>
            <button type="button" class="ff-icon-btn" data-ff-reset>Reset</button>
          </div>
        </div>
        <div class="ff-controls" data-ff-controls></div>
        <div class="ff-stage">
          <div class="ff-conversation-panel">
            <div class="ff-panel-head">
              <span class="ff-panel-title">Active Context Window</span>
              <span class="ff-panel-sub" data-ff-context-sub></span>
            </div>
            <div class="ff-messages" data-ff-messages aria-live="polite"></div>
            <div class="ff-next-slot" data-ff-next-slot></div>
          </div>
          <aside class="ff-sidebar">
            <div class="ff-box ff-stage1-box" data-ff-stage1>
              <div class="ff-box-head">
                <div>
                  <div class="ff-box-title">Stage 1</div>
                  <div class="ff-box-sub">Step Utility Check</div>
                </div>
                <span class="ff-status-dot" data-ff-stage1-status>Idle</span>
              </div>
              <div class="ff-scan-track" aria-hidden="true">
                <div class="ff-scan-bar"></div>
              </div>
              <div class="ff-verdict-grid">
                <div class="ff-verdict-tile ff-verdict-tile--useful" data-ff-tile="useful">Useful</div>
                <div class="ff-verdict-tile ff-verdict-tile--useless" data-ff-tile="useless">Useless</div>
              </div>
              <div class="ff-stage1-reason" data-ff-stage1-reason>
                Choose Useful or Useless above to run Stage 1 classification.
              </div>
            </div>
            <div class="ff-flow-connector" data-ff-flow aria-hidden="true">
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                <path d="M8 2v11"></path>
                <path d="M4 9l4 4 4-4"></path>
              </svg>
              <span>If useless → prune &amp; queue prefill</span>
            </div>
            <div class="ff-box ff-prefill-box" data-ff-prefill-box>
              <div class="ff-box-head">
                <span class="ff-box-title">Next-Step Prefill</span>
                <span class="ff-prefill-state" data-ff-prefill-state>Idle</span>
              </div>
              <div class="ff-prefill-body" data-ff-prefill-body>
                No prefill queued. A prefill is injected only after a useless step is pruned.
              </div>
            </div>
          </aside>
        </div>
      </div>
      ${captionHtml}
    </figure>
  `;
}

function createUserMessageElement(userRequest) {
  const el = document.createElement('div');
  el.className = 'ff-msg ff-msg--user';
  el.innerHTML = `
    <div class="ff-msg-head">
      <span class="ff-msg-role">User Request</span>
      <span class="ff-msg-tokens">${escapeHtml(userRequest.tokens)} tok</span>
    </div>
    <div class="ff-msg-thought">${escapeHtml(userRequest.text)}</div>
  `;
  return el;
}

function createAgentMessageElement(msg, isLive) {
  const el = document.createElement('div');
  const stateClass = isLive ? 'is-generating' : 'is-kept';
  el.className = `ff-msg ff-msg--agent ${stateClass}`;

  const prefillHtml = msg.prefill
    ? `<div class="ff-prefill-chip"><span class="ff-prefill-tag">Prefill</span>${escapeHtml(msg.prefill)}</div>`
    : '';

  const toolHtml = msg.toolCall
    ? `
      <div class="ff-tool-block ${isLive ? 'ff-hidden-part' : 'ff-revealed-part'}" data-ff-tool>
        <div class="ff-tool-call">&gt; ${escapeHtml(msg.toolCall)}</div>
        ${msg.observation ? `<div class="ff-tool-obs">${escapeHtml(msg.observation)}</div>` : ''}
      </div>
    `
    : '';

  const finalHtml = msg.finalAnswer
    ? `
      <div class="ff-final-answer ${isLive ? 'ff-hidden-part' : 'ff-revealed-part'}" data-ff-final>
        <div class="ff-final-label">Final Answer</div>
        <div>${escapeHtml(msg.finalAnswer)}</div>
      </div>
    `
    : '';

  const badgeHtml = isLive
    ? '<span class="ff-badge ff-badge--gen" data-ff-badge>Generating…</span>'
    : '<span class="ff-badge ff-badge--useful" data-ff-badge>✓ Useful</span>';

  el.innerHTML = `
    <div class="ff-msg-head">
      <span class="ff-msg-role">Agent · Step ${escapeHtml(msg.stepNumber)}</span>
      <span class="ff-msg-meta">
        <span class="ff-msg-tokens">${escapeHtml(msg.tokens)} tok</span>
        ${badgeHtml}
      </span>
    </div>
    ${prefillHtml}
    <div class="ff-msg-thought ${isLive ? 'ff-hidden-part' : 'ff-revealed-part'}" data-ff-thought>${escapeHtml(msg.thought)}</div>
    ${toolHtml}
    ${finalHtml}
  `;
  return el;
}

function revealPart(el) {
  if (!el) return;
  el.classList.remove('ff-hidden-part');
  el.classList.add('ff-revealed-part');
}

export function mountFailAndForget(container, { data, caption } = {}) {
  validateData(data);
  container.innerHTML = buildShellHtml(caption);

  const refs = {
    dots: container.querySelector('[data-ff-dots]'),
    stats: container.querySelector('[data-ff-stats]'),
    backBtn: container.querySelector('[data-ff-back]'),
    resetBtn: container.querySelector('[data-ff-reset]'),
    contextSub: container.querySelector('[data-ff-context-sub]'),
    messages: container.querySelector('[data-ff-messages]'),
    nextSlot: container.querySelector('[data-ff-next-slot]'),
    stage1Box: container.querySelector('[data-ff-stage1]'),
    stage1Status: container.querySelector('[data-ff-stage1-status]'),
    tileUseful: container.querySelector('[data-ff-tile="useful"]'),
    tileUseless: container.querySelector('[data-ff-tile="useless"]'),
    stage1Reason: container.querySelector('[data-ff-stage1-reason]'),
    flowConnector: container.querySelector('[data-ff-flow]'),
    prefillBox: container.querySelector('[data-ff-prefill-box]'),
    prefillState: container.querySelector('[data-ff-prefill-state]'),
    prefillBody: container.querySelector('[data-ff-prefill-body]'),
    controls: container.querySelector('[data-ff-controls]')
  };

  let state = createInitialState(data);
  let history = [];
  let busy = false;
  let runToken = 0;
  const activeTimers = new Set();

  function cancelPendingAnimations() {
    runToken += 1;
    activeTimers.forEach((id) => clearTimeout(id));
    activeTimers.clear();
  }

  function wait(ms, token) {
    return new Promise((resolve) => {
      const id = setTimeout(() => {
        activeTimers.delete(id);
        resolve(token === runToken);
      }, ms);
      activeTimers.add(id);
    });
  }

  function renderHeader() {
    const dotsHtml = [];
    for (let i = 0; i < data.maxSteps; i += 1) {
      const ch = state.path[i];
      let cls = 'ff-dot';
      let label = String(i + 1);
      if (ch === 'U') {
        cls += ' is-useful';
        label = '✓';
      } else if (ch === 'X') {
        cls += ' is-useless';
        label = '✕';
      } else if (i === state.path.length && !busy) {
        cls += ' is-current';
      }
      dotsHtml.push(`<span class="${cls}" title="Step ${i + 1}">${label}</span>`);
    }
    refs.dots.innerHTML = dotsHtml.join('');

    const msgCount = 1 + state.keptMessages.length;
    const prunedBadge = state.prunedCount > 0
      ? `<span class="ff-stat-pill ff-stat-pill--pruned">Pruned: ${state.prunedCount} · -${state.prunedTokens} tok</span>`
      : '<span class="ff-stat-pill">Pruned: 0</span>';
    refs.stats.innerHTML = `
      <span class="ff-stat-pill">Context: ${msgCount} msgs · ${state.keptTokens} tok</span>
      ${prunedBadge}
    `;
    refs.contextSub.textContent = `${state.keptMessages.length} kept / ${state.path.length} generated`;
    refs.backBtn.disabled = history.length === 0;
  }

  function renderMessagesFromState() {
    refs.messages.innerHTML = '';
    refs.messages.appendChild(createUserMessageElement(data.userRequest));
    state.keptMessages.forEach((msg) => {
      refs.messages.appendChild(createAgentMessageElement(msg, false));
    });
    refs.messages.scrollTop = refs.messages.scrollHeight;
  }

  function renderStage1Box({ mode, activeScanTile, verdict, reason }) {
    refs.stage1Box.classList.remove('is-scanning', 'is-verdict-useful', 'is-verdict-useless');
    refs.tileUseful.classList.remove('is-scanning', 'is-winner', 'is-dimmed');
    refs.tileUseless.classList.remove('is-scanning', 'is-winner', 'is-dimmed');

    if (mode === 'scanning') {
      refs.stage1Box.classList.add('is-scanning');
      refs.stage1Status.textContent = 'Checking…';
      if (activeScanTile === 'useful') {
        refs.tileUseful.classList.add('is-scanning');
      } else if (activeScanTile === 'useless') {
        refs.tileUseless.classList.add('is-scanning');
      }
      refs.stage1Reason.textContent = reason || 'Evaluating whether the latest agent step advances the task…';
      return;
    }

    if (mode === 'settled' && verdict) {
      refs.stage1Box.classList.add(verdict === 'useful' ? 'is-verdict-useful' : 'is-verdict-useless');
      refs.stage1Status.textContent = verdict === 'useful' ? 'Useful' : 'Useless';
      if (verdict === 'useful') {
        refs.tileUseful.classList.add('is-winner');
        refs.tileUseless.classList.add('is-dimmed');
      } else {
        refs.tileUseless.classList.add('is-winner');
        refs.tileUseful.classList.add('is-dimmed');
      }
      refs.stage1Reason.textContent = reason || '';
      return;
    }

    refs.stage1Status.textContent = 'Idle';
    refs.stage1Reason.textContent = 'Choose Useful or Useless above to run Stage 1 classification.';
  }

  function renderNextSlot() {
    if (!refs.nextSlot) return;
    if (state.path.length >= data.maxSteps && !busy) {
      refs.nextSlot.hidden = true;
      refs.nextSlot.className = 'ff-next-slot';
      refs.nextSlot.innerHTML = '';
      return;
    }

    refs.nextSlot.hidden = false;
    const nextStepNum = Math.min(state.path.length + 1, data.maxSteps);
    if (busy) {
      refs.nextSlot.className = 'ff-next-slot is-busy';
      refs.nextSlot.innerHTML = `<span class="ff-next-slot-dot" aria-hidden="true"></span><span>Simulating Step ${nextStepNum}…</span>`;
      return;
    }

    if (state.pendingPrefill) {
      refs.nextSlot.className = 'ff-next-slot is-prefill-ready';
      refs.nextSlot.innerHTML = `<span class="ff-next-slot-tag">Prefill Ready</span><span>Step ${nextStepNum} will start with the queued prefill — choose Useful or Useless above</span>`;
      return;
    }

    refs.nextSlot.className = 'ff-next-slot';
    refs.nextSlot.innerHTML = `<span class="ff-next-slot-dot" aria-hidden="true"></span><span>Step ${nextStepNum} will appear here — choose Useful or Useless above</span>`;
  }

  function renderPrefillBox(overrideMode, overrideText) {
    refs.prefillBox.classList.remove('is-queued', 'is-injecting');
    const text = overrideText !== undefined ? overrideText : state.pendingPrefill;
    const mode = overrideMode || (text ? 'queued' : 'idle');

    if (refs.flowConnector) {
      refs.flowConnector.classList.toggle('is-active', Boolean(text && (mode === 'queued' || mode === 'injecting')));
    }

    if (mode === 'injecting' && text) {
      refs.prefillBox.classList.add('is-injecting');
      refs.prefillState.textContent = 'Injecting';
      refs.prefillBody.textContent = text;
      return;
    }

    if (mode === 'queued' && text) {
      refs.prefillBox.classList.add('is-queued');
      refs.prefillState.textContent = state.path.length >= data.maxSteps
        ? 'Prepared'
        : `Queued · Step ${state.path.length + 1}`;
      refs.prefillBody.textContent = text;
      return;
    }

    refs.prefillState.textContent = 'Idle';
    refs.prefillBody.textContent = 'No prefill queued. A prefill is injected only after a useless step is pruned.';
  }

  function renderControls() {
    if (state.path.length >= data.maxSteps && !busy) {
      const totalGeneratedAgentTokens = state.keptTokens - data.userRequest.tokens + state.prunedTokens;
      const savedPct = totalGeneratedAgentTokens > 0
        ? Math.round((state.prunedTokens / totalGeneratedAgentTokens) * 100)
        : 0;
      const seqPills = state.path.split('').map((ch, idx) => {
        const cls = ch === 'U' ? 'is-useful' : 'is-useless';
        return `<span class="ff-seq-pill ${cls}" title="Step ${idx + 1}: ${ch === 'U' ? 'Useful' : 'Useless'}">${ch === 'U' ? '✓' : '✕'}</span>`;
      }).join('');

      refs.controls.innerHTML = `
        <div class="ff-summary">
          <div class="ff-summary-details">
            <span class="ff-seq-pills">${seqPills}</span>
            <span><strong>4/4 steps complete</strong> · Kept ${state.keptMessages.length}, pruned ${state.prunedCount} (${savedPct}% agent tokens pruned)</span>
          </div>
          <button type="button" class="ff-replay-btn" data-ff-replay>↻ Try Another Path</button>
        </div>
      `;
      const replayBtn = refs.controls.querySelector('[data-ff-replay]');
      if (replayBtn) {
        replayBtn.addEventListener('click', handleReset);
      }
      return;
    }

    const nextStepNum = Math.min(state.path.length + 1, data.maxSteps);
    const pulseClass = state.path.length === 0 && !busy ? ' is-cta-pulse' : '';
    refs.controls.innerHTML = `
      <div class="ff-controls-prompt">
        <span class="ff-try-badge">Try it</span>
        <span><strong>Step ${nextStepNum} of ${data.maxSteps}</strong> — Click a button to simulate the agent's next step:</span>
      </div>
      <div class="ff-choice-group${pulseClass}">
        <button type="button" class="ff-choice-btn ff-choice-btn--useful" data-ff-choose="U" ${busy ? 'disabled' : ''}>
          <span class="ff-choice-icon" aria-hidden="true">✓</span>
          <span class="ff-choice-text">
            <span class="ff-choice-title">Generate Useful Step</span>
            <span class="ff-choice-sub">Kept in active context</span>
          </span>
        </button>
        <button type="button" class="ff-choice-btn ff-choice-btn--useless" data-ff-choose="X" ${busy ? 'disabled' : ''}>
          <span class="ff-choice-icon" aria-hidden="true">✕</span>
          <span class="ff-choice-text">
            <span class="ff-choice-title">Generate Useless Step</span>
            <span class="ff-choice-sub">Deleted + injects prefill</span>
          </span>
        </button>
      </div>
    `;

    refs.controls.querySelectorAll('[data-ff-choose]').forEach((btn) => {
      btn.addEventListener('click', () => {
        handleChoice(btn.getAttribute('data-ff-choose'));
      });
    });
  }

  function renderAllFromState() {
    renderHeader();
    renderMessagesFromState();
    if (state.lastStage1) {
      renderStage1Box({
        mode: 'settled',
        verdict: state.lastStage1.verdict,
        reason: state.lastStage1.reason
      });
    } else {
      renderStage1Box({ mode: 'idle' });
    }
    renderPrefillBox();
    renderNextSlot();
    renderControls();
  }

  async function animateGenerationPhase(node, stepNumber, timings, token) {
    if (node.prefill) {
      renderPrefillBox('injecting', node.prefill);
    }

    const liveMsg = {
      stepNumber,
      prefill: node.prefill,
      thought: node.thought,
      toolCall: node.toolCall,
      observation: node.observation,
      finalAnswer: node.finalAnswer,
      tokens: node.tokens
    };
    const card = createAgentMessageElement(liveMsg, true);
    refs.messages.appendChild(card);
    refs.messages.scrollTop = refs.messages.scrollHeight;

    if (node.prefill) {
      const okPrefill = await wait(timings.prefillLead, token);
      if (!okPrefill) return null;
    }

    const thoughtEl = card.querySelector('[data-ff-thought]');
    if (thoughtEl) {
      thoughtEl.classList.add('is-typing');
      revealPart(thoughtEl);
    }
    const okThought = await wait(timings.genThought, token);
    if (!okThought) return null;
    if (thoughtEl) {
      thoughtEl.classList.remove('is-typing');
    }

    const toolEl = card.querySelector('[data-ff-tool]');
    const finalEl = card.querySelector('[data-ff-final]');
    if (toolEl || finalEl) {
      revealPart(toolEl);
      revealPart(finalEl);
      refs.messages.scrollTop = refs.messages.scrollHeight;
      const okTool = await wait(timings.genTool, token);
      if (!okTool) return null;
    }

    return { card, liveMsg };
  }

  async function animateStage1Check(card, node, timings, token) {
    renderPrefillBox('idle', null);
    card.classList.remove('is-generating');
    card.classList.add('is-evaluating');
    const badge = card.querySelector('[data-ff-badge]');
    if (badge) {
      badge.textContent = 'Stage 1 checking…';
    }

    for (let i = 0; i < timings.scanTicks; i += 1) {
      const activeTile = i % 2 === 0 ? 'useful' : 'useless';
      renderStage1Box({
        mode: 'scanning',
        activeScanTile: activeTile,
        reason: 'Stage 1 scanning reasoning, tool usage, and task alignment…'
      });
      const okTick = await wait(timings.scanTick, token);
      if (!okTick) return false;
    }

    card.classList.remove('is-evaluating');
    renderStage1Box({
      mode: 'settled',
      verdict: node.verdict,
      reason: node.stage1Reason
    });

    const okHold = await wait(timings.verdictHold, token);
    return okHold;
  }

  async function animateUselessDeletion(card, timings, token) {
    card.classList.add('is-useless');
    const badge = card.querySelector('[data-ff-badge]');
    if (badge) {
      badge.className = 'ff-badge ff-badge--useless';
      badge.textContent = '✕ Useless · Pruning…';
    }

    const okPause = await wait(timings.uselessPause, token);
    if (!okPause) return false;

    card.style.maxHeight = `${Math.max(card.offsetHeight, card.scrollHeight)}px`;
    void card.offsetHeight;
    card.classList.add('is-deleting');

    const okCollapse = await wait(timings.deleteCollapse, token);
    if (!okCollapse) return false;

    card.remove();
    return true;
  }

  async function handleChoice(choice) {
    if (busy || state.path.length >= data.maxSteps) return;
    const nextPath = state.path + choice;
    const node = data.steps[nextPath];
    if (!node) return;

    const timings = getTimings();
    history = [...history, state];
    busy = true;
    const token = runToken;

    renderHeader();
    renderNextSlot();
    renderControls();

    const genResult = await animateGenerationPhase(node, nextPath.length, timings, token);
    if (!genResult) return;

    const { card, liveMsg } = genResult;
    const stage1Ok = await animateStage1Check(card, node, timings, token);
    if (!stage1Ok) return;

    const stage1Summary = Object.freeze({
      verdict: node.verdict,
      reason: node.stage1Reason
    });

    if (node.verdict === 'useful') {
      card.classList.add('is-kept');
      const badge = card.querySelector('[data-ff-badge]');
      if (badge) {
        badge.className = 'ff-badge ff-badge--useful';
        badge.textContent = '✓ Useful';
      }
      state = Object.freeze({
        path: nextPath,
        keptMessages: Object.freeze([...state.keptMessages, Object.freeze(liveMsg)]),
        keptTokens: state.keptTokens + Number(node.tokens || 0),
        prunedCount: state.prunedCount,
        prunedTokens: state.prunedTokens,
        pendingPrefill: null,
        lastStage1: stage1Summary
      });
    } else {
      const deleted = await animateUselessDeletion(card, timings, token);
      if (!deleted) return;
      state = Object.freeze({
        path: nextPath,
        keptMessages: state.keptMessages,
        keptTokens: state.keptTokens,
        prunedCount: state.prunedCount + 1,
        prunedTokens: state.prunedTokens + Number(node.tokens || 0),
        pendingPrefill: node.nextPrefill || null,
        lastStage1: stage1Summary
      });
    }

    busy = false;
    renderHeader();
    renderPrefillBox();
    renderNextSlot();
    renderControls();
  }

  function handleStepBack() {
    if (history.length === 0) return;
    cancelPendingAnimations();
    busy = false;
    state = history[history.length - 1];
    history = history.slice(0, -1);
    renderAllFromState();
  }

  function handleReset() {
    cancelPendingAnimations();
    busy = false;
    history = [];
    state = createInitialState(data);
    renderAllFromState();
  }

  refs.backBtn.addEventListener('click', handleStepBack);
  refs.resetBtn.addEventListener('click', handleReset);

  renderAllFromState();
}
