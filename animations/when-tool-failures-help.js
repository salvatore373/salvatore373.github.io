/**
 * When Tool Failures Help interactive walkthrough widget.
 * Demonstrates:
 *  - Only sound calls -> agent stays on Wrong Path and fails silently.
 *  - 1 tool error (<= K=1) -> interrupts flawed plan, switches Wrong -> Right Path, solves task.
 *  - > K errors (2+ errors) -> derails recovery and fails.
 */

const STEP_X = [24, 76, 128, 180, 232];
const WRONG_Y = 44;
const RIGHT_Y = 122;
const DERAIL_Y = 158;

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
  if (data.maxSteps !== 4 || typeof data.errorThresholdK !== 'number') {
    throw new Error('Dataset must define maxSteps=4 and errorThresholdK.');
  }
  if (!Array.isArray(data.scenarios) || data.scenarios.length !== 3 || !data.steps) {
    throw new Error('Dataset must define 3 scenarios and a steps map.');
  }
}

function createInitialState(data) {
  return Object.freeze({
    path: '',
    messages: Object.freeze([]),
    currentTrack: 'wrong',
    errorCount: 0,
    switchStep: null,
    derailStep: null,
    terminal: false,
    outcome: null,
    lastTrackerNote: data.initialPlan.summary
  });
}

function getTimings() {
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduced) {
    return { genThought: 40, genTool: 40, pathShift: 60, finalReveal: 40 };
  }
  return { genThought: 210, genTool: 240, pathShift: 560, finalReveal: 240 };
}

function buildSvgMapHtml() {
  const wrongNodes = STEP_X.map((x, idx) => `
    <circle class="tf-node-circle tf-node-circle--wrong" data-tf-node="wrong-${idx}" cx="${x}" cy="${WRONG_Y}" r="7"></circle>
    <text class="tf-node-label" x="${x}" y="${WRONG_Y - 12}">${idx === 0 ? 'Start' : `S${idx}`}</text>
  `).join('');

  const rightNodes = STEP_X.slice(1).map((x, idx) => `
    <circle class="tf-node-circle tf-node-circle--right" data-tf-node="right-${idx + 1}" cx="${x}" cy="${RIGHT_Y}" r="7"></circle>
    <text class="tf-node-label" x="${x}" y="${RIGHT_Y + 18}">S${idx + 1}</text>
  `).join('');

  return `
    <div class="tf-map-wrap">
      <svg class="tf-map-svg" viewBox="0 0 280 176" role="img" aria-label="Agent trajectory map showing Wrong Path, Right Path, tool-error switch, and derailment">
        <text class="tf-rail-label tf-rail-label--wrong" x="20" y="18">WRONG PATH (revenue_2024)</text>
        <line class="tf-rail-line tf-rail-line--wrong is-active" data-tf-rail="wrong" x1="${STEP_X[0]}" y1="${WRONG_Y}" x2="${STEP_X[4]}" y2="${WRONG_Y}"></line>
        <text class="tf-rail-label tf-rail-label--wrong" x="243" y="${WRONG_Y + 3}">✗ Wrong</text>

        <text class="tf-rail-label tf-rail-label--right" x="20" y="96">RIGHT PATH (revenue_2025_usd)</text>
        <line class="tf-rail-line tf-rail-line--right" data-tf-rail="right" x1="${STEP_X[0]}" y1="${RIGHT_Y}" x2="${STEP_X[4]}" y2="${RIGHT_Y}"></line>
        <text class="tf-rail-label tf-rail-label--right" x="243" y="${RIGHT_Y + 3}">✓ Solved</text>

        <path class="tf-switch-bridge" data-tf-bridge d="M 24 44 C 42 83, 58 83, 76 122"></path>
        <text class="tf-rail-label tf-rail-label--switch" data-tf-bridge-label x="64" y="80">⚡ Tool Error Switch</text>

        <path class="tf-derail-branch" data-tf-derail-line d="M 76 122 L 128 158"></path>
        <circle class="tf-node-circle tf-node-circle--error" data-tf-derail-node cx="128" cy="${DERAIL_Y}" r="6" opacity="0"></circle>
        <text class="tf-derail-label" data-tf-derail-label x="138" y="${DERAIL_Y + 3}">✕ Derailed (&gt;K)</text>

        ${wrongNodes}
        ${rightNodes}

        <circle class="tf-pulse-ring" data-tf-pulse-ring cx="${STEP_X[0]}" cy="${WRONG_Y}" r="9"></circle>

        <g class="tf-agent-marker" data-tf-marker style="transform: translate(${STEP_X[0]}px, ${WRONG_Y}px);">
          <circle class="tf-agent-halo" cx="0" cy="0" r="13"></circle>
          <circle class="tf-agent-dot" cx="0" cy="0" r="7.5"></circle>
        </g>
      </svg>
    </div>
  `;
}

function buildShellHtml(data, caption) {
  const captionHtml = caption
    ? `<figcaption class="tf-caption">${escapeHtml(caption)}</figcaption>`
    : '';
  return `
    <figure class="tf-figure">
      <div class="tf-widget" data-tf-root>
        <div class="tf-header">
          <div class="tf-header-left">
            <span class="tf-title-badge"><span class="tf-live-dot" aria-hidden="true"></span>Interactive Demo · When Tool Failures Help</span>
            <div class="tf-step-dots" data-tf-dots aria-label="Step progress"></div>
          </div>
          <div class="tf-header-right">
            <div class="tf-stats" data-tf-stats></div>
            <button type="button" class="tf-icon-btn" data-tf-back>Step Back</button>
            <button type="button" class="tf-icon-btn" data-tf-reset>Reset</button>
          </div>
        </div>
        <div class="tf-scenarios" data-tf-scenarios></div>
        <div class="tf-controls" data-tf-controls></div>
        <div class="tf-stage">
          <div class="tf-conversation-panel">
            <div class="tf-panel-head">
              <span class="tf-panel-title">Agent Execution Log</span>
              <span class="tf-panel-sub" data-tf-log-sub></span>
            </div>
            <div class="tf-messages" data-tf-messages aria-live="polite"></div>
            <div class="tf-next-slot" data-tf-next-slot></div>
          </div>
          <aside class="tf-tracker-box" data-tf-tracker>
            <div class="tf-box-head">
              <div>
                <div class="tf-box-title">Trajectory Map</div>
                <div class="tf-box-sub">Starts on Wrong Path</div>
              </div>
              <span class="tf-k-pill" data-tf-k-pill>K = ${escapeHtml(data.errorThresholdK)}</span>
            </div>
            ${buildSvgMapHtml()}
            <div class="tf-path-banner tf-path-banner--wrong" data-tf-banner>Following Wrong Path (revenue_2024)</div>
            <div class="tf-tracker-note" data-tf-note></div>
            <div class="tf-checkpoint-callout" data-tf-checkpoint></div>
          </aside>
        </div>
      </div>
      ${captionHtml}
    </figure>
  `;
}

function createUserMessageElement(userRequest) {
  const el = document.createElement('div');
  el.className = 'tf-msg tf-msg--user';
  el.innerHTML = `
    <div class="tf-msg-head">
      <span class="tf-msg-role">User Query</span>
      <span class="tf-badge">Task Start</span>
    </div>
    <div class="tf-msg-thought">${escapeHtml(userRequest.text)}</div>
  `;
  return el;
}

function createStepMessageElement(msg, isLive) {
  const el = document.createElement('div');
  const isErr = msg.choice === 'error';
  const trackMod = isErr
    ? 'tf-msg--error'
    : (msg.pathAfter === 'right' ? 'tf-msg--right' : 'tf-msg--wrong');
  el.className = `tf-msg ${trackMod}${msg.switchedPath && !isLive ? ' is-switch-highlight' : ''}`;

  let badgeClass = 'tf-badge--wrong';
  let badgeLabel = '✓ Sound · Wrong Path';
  if (isErr) {
    badgeClass = 'tf-badge--error';
    badgeLabel = msg.switchedPath ? '⚡ Error → Switched!' : '✕ Error (> K)';
  } else if (msg.pathAfter === 'right') {
    badgeClass = 'tf-badge--right';
    badgeLabel = '✓ Sound · Right Path';
  }

  const switchHtml = msg.switchNote
    ? `
      <div class="tf-switch-callout ${isLive ? 'ff-hidden-part tf-hidden-part' : 'tf-revealed-part'}" data-tf-switch>
        <span class="tf-switch-tag">Path Switch · Wrong → Right</span>${escapeHtml(msg.switchNote)}
      </div>
    `
    : '';

  const finalHtml = msg.finalAnswer
    ? `
      <div class="tf-final-answer ${msg.outcome === 'wrong_path_fail' ? 'tf-final-answer--wrong' : ''} ${isLive ? 'tf-hidden-part' : 'tf-revealed-part'}" data-tf-final>
        <div class="tf-final-label">${msg.outcome === 'wrong_path_fail' ? 'Final Answer (Wrong Year)' : 'Final Answer (Verified 2025)'}</div>
        <div>${escapeHtml(msg.finalAnswer)}</div>
      </div>
    `
    : '';

  el.innerHTML = `
    <div class="tf-msg-head">
      <span class="tf-msg-role">Agent · Step ${escapeHtml(msg.stepNumber)}</span>
      <span class="tf-badge ${badgeClass}" data-tf-badge>${badgeLabel}</span>
    </div>
    <div class="tf-msg-thought ${isLive ? 'tf-hidden-part' : 'tf-revealed-part'}" data-tf-thought>${escapeHtml(msg.thought)}</div>
    <div class="tf-tool-block ${isErr ? 'tf-tool-block--error' : ''} ${isLive ? 'tf-hidden-part' : 'tf-revealed-part'}" data-tf-tool>
      <div class="tf-tool-call">&gt; ${escapeHtml(msg.toolCall)}</div>
      <div class="tf-tool-obs">${escapeHtml(msg.observation)}</div>
    </div>
    ${switchHtml}
    ${finalHtml}
  `;
  return el;
}

function revealPart(el) {
  if (!el) return;
  el.classList.remove('tf-hidden-part');
  el.classList.add('tf-revealed-part');
}

function computeNextScenario(scenarios, completedSet, currentId) {
  const pending = scenarios.find((s) => !completedSet.has(s.id) && s.id !== currentId)
    || scenarios.find((s) => !completedSet.has(s.id));
  return pending || null;
}

export function mountWhenToolFailuresHelp(container, { data, caption } = {}) {
  validateData(data);
  container.innerHTML = buildShellHtml(data, caption);

  const refs = {
    dots: container.querySelector('[data-tf-dots]'),
    stats: container.querySelector('[data-tf-stats]'),
    backBtn: container.querySelector('[data-tf-back]'),
    resetBtn: container.querySelector('[data-tf-reset]'),
    scenarios: container.querySelector('[data-tf-scenarios]'),
    controls: container.querySelector('[data-tf-controls]'),
    logSub: container.querySelector('[data-tf-log-sub]'),
    messages: container.querySelector('[data-tf-messages]'),
    nextSlot: container.querySelector('[data-tf-next-slot]'),
    tracker: container.querySelector('[data-tf-tracker]'),
    kPill: container.querySelector('[data-tf-k-pill]'),
    banner: container.querySelector('[data-tf-banner]'),
    note: container.querySelector('[data-tf-note]'),
    checkpoint: container.querySelector('[data-tf-checkpoint]'),
    railWrong: container.querySelector('[data-tf-rail="wrong"]'),
    railRight: container.querySelector('[data-tf-rail="right"]'),
    bridge: container.querySelector('[data-tf-bridge]'),
    bridgeLabel: container.querySelector('[data-tf-bridge-label]'),
    derailLine: container.querySelector('[data-tf-derail-line]'),
    derailNode: container.querySelector('[data-tf-derail-node]'),
    derailLabel: container.querySelector('[data-tf-derail-label]'),
    pulseRing: container.querySelector('[data-tf-pulse-ring]'),
    marker: container.querySelector('[data-tf-marker]')
  };

  let state = createInitialState(data);
  let history = [];
  let busy = false;
  let runToken = 0;
  let activeScenarioId = data.scenarios[1].id; // Default highlight: Scenario 2 (the rescue story)
  const completedScenarios = new Set();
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
      let cls = 'tf-dot';
      let label = String(i + 1);
      if (ch === 'E') {
        cls += ' is-error';
        label = '⚡';
      } else if (ch === 'S') {
        const msg = state.messages[i];
        cls += msg && msg.pathAfter === 'right' ? ' is-sound' : ' is-sound-wrong';
        label = '✓';
      } else if (i === state.path.length && !state.terminal && !busy) {
        cls += ' is-current';
      }
      dotsHtml.push(`<span class="${cls}" title="Step ${i + 1}">${label}</span>`);
    }
    refs.dots.innerHTML = dotsHtml.join('');

    let pathClass = 'tf-stat-pill--wrong';
    let pathText = 'Path: Wrong';
    if (state.currentTrack === 'right') {
      pathClass = 'tf-stat-pill--right';
      pathText = 'Path: Right';
    } else if (state.currentTrack === 'derailed') {
      pathClass = 'tf-stat-pill--error';
      pathText = 'Path: Derailed';
    }

    const errClass = state.errorCount > data.errorThresholdK ? 'tf-stat-pill--error' : '';
    refs.stats.innerHTML = `
      <span class="tf-stat-pill ${pathClass}">${pathText}</span>
      <span class="tf-stat-pill ${errClass}">Errors: ${state.errorCount} / K=${data.errorThresholdK}</span>
    `;
    refs.logSub.textContent = `${state.messages.length} / ${data.maxSteps} steps`;
    refs.backBtn.disabled = history.length === 0;
  }

  function renderScenarios() {
    const cardsHtml = data.scenarios.map((sc) => {
      const isSelected = sc.id === activeScenarioId;
      const isDone = completedScenarios.has(sc.id);
      return `
        <button type="button" class="tf-scenario-card${isSelected ? ' is-selected' : ''}${isDone ? ' is-completed' : ''}" data-tf-scenario="${escapeHtml(sc.id)}">
          <div class="tf-scenario-top">
            <span class="tf-scenario-num">Scenario ${sc.number} · ${escapeHtml(sc.recipe)}</span>
            <span class="tf-scenario-status">${isDone ? '✓ Done' : 'Try'}</span>
          </div>
          <div class="tf-scenario-title">${escapeHtml(sc.title)}</div>
          <div class="tf-scenario-desc">${escapeHtml(sc.expectedOutcome)}</div>
        </button>
      `;
    }).join('');

    refs.scenarios.innerHTML = `
      <div class="tf-scenarios-head">
        <span class="tf-scenarios-label">3 Scenarios to Simulate (Error Threshold K = ${data.errorThresholdK})</span>
        <span class="tf-scenarios-progress">${completedScenarios.size} / ${data.scenarios.length} simulated</span>
      </div>
      <div class="tf-scenario-grid">${cardsHtml}</div>
    `;

    refs.scenarios.querySelectorAll('[data-tf-scenario]').forEach((btn) => {
      btn.addEventListener('click', () => {
        handleSelectScenario(btn.getAttribute('data-tf-scenario'));
      });
    });
  }

  function renderMessagesFromState() {
    refs.messages.innerHTML = '';
    refs.messages.appendChild(createUserMessageElement(data.userRequest));
    state.messages.forEach((msg) => {
      refs.messages.appendChild(createStepMessageElement(msg, false));
    });
    refs.messages.scrollTop = refs.messages.scrollHeight;
  }

  function renderNextSlot() {
    if (!refs.nextSlot) return;
    if (state.terminal && !busy) {
      refs.nextSlot.hidden = true;
      refs.nextSlot.className = 'tf-next-slot';
      refs.nextSlot.innerHTML = '';
      return;
    }

    refs.nextSlot.hidden = false;
    const nextStepNum = Math.min(state.path.length + 1, data.maxSteps);
    if (busy) {
      refs.nextSlot.className = 'tf-next-slot';
      refs.nextSlot.innerHTML = `<span class="tf-next-slot-dot"></span><span>Executing Step ${nextStepNum}…</span>`;
      return;
    }

    const isRight = state.currentTrack === 'right';
    refs.nextSlot.className = `tf-next-slot ${isRight ? 'tf-next-slot--right' : 'tf-next-slot--wrong'}`;
    refs.nextSlot.innerHTML = isRight
      ? `<span class="tf-next-slot-dot"></span><span>On <strong>Right Path</strong> (revenue_2025_usd) — Step ${nextStepNum} ready</span>`
      : `<span class="tf-next-slot-dot"></span><span>Currently on <strong>Wrong Path</strong> (revenue_2024) — choose Sound Call or Tool Error above</span>`;
  }

  function renderSvgAndBanner({ bannerMode, bannerText, noteText, isSwitchingFlash } = {}) {
    refs.tracker.classList.remove('is-switching', 'is-derailed');
    if (isSwitchingFlash) refs.tracker.classList.add('is-switching');
    if (state.currentTrack === 'derailed') refs.tracker.classList.add('is-derailed');

    refs.kPill.classList.toggle('is-exceeded', state.errorCount > data.errorThresholdK);
    refs.kPill.textContent = `Errors ${state.errorCount} / K=${data.errorThresholdK}`;

    container.querySelectorAll('.tf-node-circle').forEach((el) => el.classList.remove('is-visited'));
    const startNode = container.querySelector('[data-tf-node="wrong-0"]');
    if (startNode) startNode.classList.add('is-visited');

    state.messages.forEach((m, idx) => {
      const stepNum = idx + 1;
      if (m.pathAfter === 'wrong') {
        const n = container.querySelector(`[data-tf-node="wrong-${stepNum}"]`);
        if (n) n.classList.add('is-visited');
      } else if (m.pathAfter === 'right') {
        const n = container.querySelector(`[data-tf-node="right-${stepNum}"]`);
        if (n) n.classList.add('is-visited');
      }
    });

    refs.railWrong.classList.toggle('is-active', state.currentTrack === 'wrong' || state.switchStep !== null);
    refs.railRight.classList.toggle('is-active', state.currentTrack === 'right' || state.switchStep !== null);

    if (state.switchStep !== null) {
      const x1 = STEP_X[state.switchStep - 1];
      const x2 = STEP_X[state.switchStep];
      refs.bridge.setAttribute('d', `M ${x1} ${WRONG_Y} C ${x1 + 18} 83, ${x2 - 18} 83, ${x2} ${RIGHT_Y}`);
      refs.bridge.classList.add('is-drawn');
      refs.bridgeLabel.setAttribute('x', String(Math.min(Math.max((x1 + x2) / 2 - 22, 16), 156)));
      refs.bridgeLabel.classList.add('is-visible');
    } else {
      refs.bridge.classList.remove('is-drawn');
      refs.bridgeLabel.classList.remove('is-visible');
    }

    if (state.derailStep !== null) {
      const x1 = STEP_X[state.derailStep - 1];
      const x2 = STEP_X[state.derailStep];
      refs.derailLine.setAttribute('d', `M ${x1} ${RIGHT_Y} L ${x2} ${DERAIL_Y}`);
      refs.derailLine.classList.add('is-drawn');
      refs.derailNode.setAttribute('cx', String(x2));
      refs.derailNode.setAttribute('opacity', '1');
      refs.derailNode.classList.add('is-visited');
      refs.derailLabel.setAttribute('x', String(Math.min(x2 + 10, 198)));
      refs.derailLabel.classList.add('is-visible');
    } else {
      refs.derailLine.classList.remove('is-drawn');
      refs.derailNode.setAttribute('opacity', '0');
      refs.derailLabel.classList.remove('is-visible');
    }

    const stepLen = state.path.length;
    const mx = STEP_X[stepLen];
    let my = WRONG_Y;
    refs.marker.classList.remove('is-right', 'is-derailed');
    if (state.currentTrack === 'right') {
      my = RIGHT_Y;
      refs.marker.classList.add('is-right');
    } else if (state.currentTrack === 'derailed') {
      my = DERAIL_Y;
      refs.marker.classList.add('is-derailed');
    }
    refs.marker.style.transform = `translate(${mx}px, ${my}px)`;
    refs.marker.setAttribute('data-track', state.currentTrack);
    refs.marker.setAttribute('data-step', String(stepLen));

    let bMode = bannerMode || 'wrong';
    let bText = bannerText || 'Following Wrong Path (revenue_2024)';
    if (!bannerMode) {
      if (state.outcome === 'rescued_success') {
        bMode = 'right';
        bText = '✓ Solved on Right Path via Tool Error';
      } else if (state.outcome === 'wrong_path_fail') {
        bMode = 'wrong';
        bText = '✗ Finished on Wrong Path (No Error Triggered)';
      } else if (state.currentTrack === 'derailed') {
        bMode = 'derailed';
        bText = `✕ Derailed: Errors (${state.errorCount}) > K=${data.errorThresholdK}`;
      } else if (state.currentTrack === 'right') {
        bMode = 'right';
        bText = 'Following Right Path (revenue_2025_usd)';
      }
    }

    refs.banner.className = `tf-path-banner tf-path-banner--${bMode}`;
    refs.banner.textContent = bText;
    refs.note.textContent = noteText !== undefined ? noteText : state.lastTrackerNote;

    if (refs.checkpoint) {
      const cpText = data.checkpointExplanation
        || 'A tool failure acts like a checkpoint: it lets the agent look back, spot what went wrong, revise its plan, and switch to the right path.';
      refs.checkpoint.classList.toggle('is-active', state.switchStep !== null);
      refs.checkpoint.innerHTML = `<span class="tf-checkpoint-tag">Checkpoint · Wrong → Right</span><span>${escapeHtml(cpText)}</span>`;
    }
  }

  function renderControls() {
    if (state.terminal && !busy) {
      let pillClass = 'tf-outcome-pill--wrong';
      let pillText = 'Failed · Wrong Path';
      let detailText = '0 errors occurred, so the agent stayed on revenue_2024 and returned the wrong year.';
      if (state.outcome === 'rescued_success') {
        pillClass = 'tf-outcome-pill--right';
        pillText = 'Solved · Rescued by Error';
        detailText = `Error at Step ${state.switchStep} switched Wrong → Right Path within K=${data.errorThresholdK}.`;
      } else if (state.outcome === 'too_many_errors_fail') {
        pillClass = 'tf-outcome-pill--error';
        pillText = `Failed · Errors > K=${data.errorThresholdK}`;
        detailText = 'A second tool error exceeded K=1 and derailed the recovery.';
      }

      const nextScenario = computeNextScenario(data.scenarios, completedScenarios, activeScenarioId);
      const nextBtnHtml = nextScenario
        ? `<button type="button" class="tf-next-scenario-btn" data-tf-next-sc="${escapeHtml(nextScenario.id)}">Next: Try Scenario ${nextScenario.number} →</button>`
        : '';

      refs.controls.innerHTML = `
        <div class="tf-summary">
          <div class="tf-summary-details">
            <span class="tf-outcome-pill ${pillClass}">${pillText}</span>
            <span>${detailText}</span>
          </div>
          <div class="tf-summary-actions">
            ${nextBtnHtml}
            <button type="button" class="tf-replay-btn" data-tf-replay>↻ Replay</button>
          </div>
        </div>
      `;

      const nextBtn = refs.controls.querySelector('[data-tf-next-sc]');
      if (nextBtn) {
        nextBtn.addEventListener('click', () => handleSelectScenario(nextBtn.getAttribute('data-tf-next-sc')));
      }
      const replayBtn = refs.controls.querySelector('[data-tf-replay]');
      if (replayBtn) {
        replayBtn.addEventListener('click', handleReset);
      }
      return;
    }

    const activeScenario = data.scenarios.find((s) => s.id === activeScenarioId) || data.scenarios[0];
    const nextStepNum = Math.min(state.path.length + 1, data.maxSteps);
    const pulseClass = state.path.length === 0 && !busy ? ' is-cta-pulse' : '';
    const errSub = state.errorCount === 0
      ? 'Interrupts &amp; switches path'
      : `Exceeds K=${data.errorThresholdK} → derails`;

    refs.controls.innerHTML = `
      <div class="tf-controls-prompt">
        <span class="tf-guide-badge">Scenario ${activeScenario.number}</span>
        <span><strong>Step ${nextStepNum} of ${data.maxSteps}</strong> — ${escapeHtml(activeScenario.guideHint)}</span>
      </div>
      <div class="tf-choice-group${pulseClass}">
        <button type="button" class="tf-choice-btn tf-choice-btn--sound" data-tf-choose="S" ${busy ? 'disabled' : ''}>
          <span class="tf-choice-icon" aria-hidden="true">✓</span>
          <span class="tf-choice-text">
            <span class="tf-choice-title">Sound Tool Call</span>
            <span class="tf-choice-sub">Continues current path</span>
          </span>
        </button>
        <button type="button" class="tf-choice-btn tf-choice-btn--error" data-tf-choose="E" ${busy ? 'disabled' : ''}>
          <span class="tf-choice-icon" aria-hidden="true">⚡</span>
          <span class="tf-choice-text">
            <span class="tf-choice-title">Tool Error</span>
            <span class="tf-choice-sub">${errSub}</span>
          </span>
        </button>
      </div>
    `;

    refs.controls.querySelectorAll('[data-tf-choose]').forEach((btn) => {
      btn.addEventListener('click', () => handleChoice(btn.getAttribute('data-tf-choose')));
    });
  }

  function renderAllFromState() {
    renderHeader();
    renderScenarios();
    renderMessagesFromState();
    renderNextSlot();
    renderSvgAndBanner();
    renderControls();
  }

  async function animateStep(node, nextPath, timings, token) {
    const stepNum = nextPath.length;
    const msg = {
      stepNumber: stepNum,
      choice: node.choice,
      pathBefore: node.pathBefore,
      pathAfter: node.pathAfter,
      switchedPath: node.switchedPath,
      thought: node.thought,
      toolCall: node.toolCall,
      observation: node.observation,
      switchNote: node.switchNote,
      finalAnswer: node.finalAnswer,
      outcome: node.outcome
    };

    const card = createStepMessageElement(msg, true);
    refs.messages.appendChild(card);
    refs.messages.scrollTop = refs.messages.scrollHeight;

    revealPart(card.querySelector('[data-tf-thought]'));
    if (!(await wait(timings.genThought, token))) return null;

    revealPart(card.querySelector('[data-tf-tool]'));
    refs.messages.scrollTop = refs.messages.scrollHeight;
    if (!(await wait(timings.genTool, token))) return null;

    const newErrorCount = state.errorCount + (node.choice === 'error' ? 1 : 0);
    const nextSwitchStep = node.switchedPath ? stepNum : state.switchStep;
    const nextDerailStep = node.pathAfter === 'derailed' ? stepNum : state.derailStep;

    if (node.switchedPath) {
      refs.pulseRing.setAttribute('cx', String(STEP_X[stepNum - 1]));
      refs.pulseRing.setAttribute('cy', String(WRONG_Y));
      refs.pulseRing.classList.remove('is-pulsing');
      void refs.pulseRing.offsetWidth;
      refs.pulseRing.classList.add('is-pulsing');
    }

    state = Object.freeze({
      path: nextPath,
      messages: Object.freeze([...state.messages, Object.freeze(msg)]),
      currentTrack: node.pathAfter,
      errorCount: newErrorCount,
      switchStep: nextSwitchStep,
      derailStep: nextDerailStep,
      terminal: Boolean(node.terminal),
      outcome: node.outcome || null,
      lastTrackerNote: node.trackerNote
    });

    if (node.switchedPath) {
      card.classList.add('is-switch-highlight');
      revealPart(card.querySelector('[data-tf-switch]'));
      renderSvgAndBanner({
        bannerMode: 'switch',
        bannerText: '⚡ Tool Error Switched: Wrong Path → Right Path!',
        noteText: node.trackerNote,
        isSwitchingFlash: true
      });
    } else if (node.pathAfter === 'derailed') {
      refs.marker.classList.add('is-shaking');
      renderSvgAndBanner({
        bannerMode: 'derailed',
        bannerText: `✕ Derailed: Errors (${newErrorCount}) > K=${data.errorThresholdK}`,
        noteText: node.trackerNote
      });
    } else {
      renderSvgAndBanner();
    }

    if (!(await wait(timings.pathShift, token))) return null;

    const finalEl = card.querySelector('[data-tf-final]');
    if (finalEl) {
      revealPart(finalEl);
      refs.messages.scrollTop = refs.messages.scrollHeight;
      if (!(await wait(timings.finalReveal, token))) return null;
    }

    return msg;
  }

  async function handleChoice(choice) {
    if (busy || state.terminal) return;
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

    const committed = await animateStep(node, nextPath, timings, token);
    if (!committed) return;

    if (state.terminal && state.outcome) {
      completedScenarios.add(state.outcome);
    }

    busy = false;
    renderHeader();
    renderScenarios();
    renderNextSlot();
    renderSvgAndBanner();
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

  function handleSelectScenario(scenarioId) {
    if (!scenarioId) return;
    activeScenarioId = scenarioId;
    if (state.terminal || state.path.length > 0) {
      handleReset();
    } else {
      renderScenarios();
      renderControls();
    }
  }

  refs.backBtn.addEventListener('click', handleStepBack);
  refs.resetBtn.addEventListener('click', handleReset);

  renderAllFromState();
}
