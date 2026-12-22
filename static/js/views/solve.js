import {
  api,
  closeModal,
  diffLabel,
  escHtml,
  formatMarkdownMath,
  getQuestionScans,
  ICONS,
  isBookmarked,
  isDarkScansEnabled,
  navigate,
  navigateBack,
  openImageLightbox,
  openModal,
  openReportQuestionModal,
  recordLastActivity,
  refreshBootstrap,
  renderMathIn,
  resolveScanUrl,
  showShortcutsModal,
  state,
  toast,
  toggleBookmark,
  toggleDarkScansMode,
  trackLabel,
} from '../app.js';
import { isStaticOrigin } from '../offline_engine.js';
import { mountScratchpad } from '../scratchpad.js';
import { copyImageUrlScreenshot, copyQuestionScreenshot } from '../screenshot_copy.js';

let timerInterval = null;
let timerVisHandler = null;
let activeScratchpad = null;

function formatTimer(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function renderInspectorRing(pct, size = 56, stroke = 5, color = 'var(--ok)', labelText = null) {
  const r = (size - stroke * 2) / 2;
  const c = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(1, Number(pct) || 0));
  const off = c * (1 - clamped);
  const txt = labelText !== null ? labelText : `${Math.round(clamped * 100)}%`;
  return `
    <div class="ring-svg-wrap" style="width:${size}px;height:${size}px;">
      <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
        <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--border)" stroke-width="${stroke}" />
        <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round"
          stroke-dasharray="${c.toFixed(2)}" stroke-dashoffset="${off.toFixed(2)}" transform="rotate(-90 ${size / 2} ${size / 2})" />
      </svg>
      <span class="ring-svg-text" style="font-size:12px;">${escHtml(txt)}</span>
    </div>
  `;
}

export async function renderSolveView(container, params = {}) {
  if (timerInterval) clearInterval(timerInterval);
  if (timerVisHandler) {
    document.removeEventListener('visibilitychange', timerVisHandler);
    timerVisHandler = null;
  }
  if (activeScratchpad) {
    activeScratchpad.destroy();
    activeScratchpad = null;
  }
  const qid = params.qid;
  if (!qid) {
    container.innerHTML = '<div class="card">No question selected.</div>';
    return;
  }

  const q = await api(`/api/questions/${encodeURIComponent(qid)}`);
  const sourceMode = params.sourceMode || 'daily';

  // Record last activity for Cover-Flow Shelf "Continue" button
  const actEntry = { qid: q.id, title: q.title || q.id, sourceMode };
  if (q.book_id) recordLastActivity(q.book_id, actEntry);
  else if (q.track === 'step') recordLastActivity('step_archive', actEntry);
  if (q.siklos_refs?.length) recordLastActivity('siklos_modules', actEntry);
  if (q.module === 'Discrete' && q.board === 'AQA') recordLastActivity('aqa_discrete_studio', actEntry);

  let accumulatedMs = 0;
  let runStartedAt = Date.now();
  let running = true;
  let timerMode = 'stopwatch'; // 'stopwatch' | 'countdown'
  let countdownDoneNotified = false;
  const targetSec = Math.max(60, Number(q.est_minutes || 20) * 60);
  const getElapsedSec = () => Math.max(0, Math.floor((accumulatedMs + (running ? (Date.now() - runStartedAt) : 0)) / 1000));
  const scanList = getQuestionScans(q);
  let viewMode = q.render_mode === 'image' && scanList.length ? 'image' : (q.latex_question ? 'modern_latex' : 'image');
  let revealedHints = 0;
  let spoilerSafe = state.bootstrap?.settings?.spoiler_safe === 'true';
  let spoilerRevealed = false;
  let writeOpen = false;
  let currentSimList = q.similar_questions || [];
  let starred = isBookmarked(q.id);
  const queueIds = Array.isArray(state.solveQueue) && state.solveQueue.includes(q.id) ? state.solveQueue : null;
  const queueIdx = queueIds ? queueIds.indexOf(q.id) : -1;
  const prevQid = queueIds && queueIdx > 0 ? queueIds[queueIdx - 1] : null;
  const nextQid = queueIds && queueIdx >= 0 && queueIdx < queueIds.length - 1 ? queueIds[queueIdx + 1] : null;

  const hasBothModes = Boolean(scanList.length && q.latex_question);
  const lastAttempt = q.attempts?.[0];
  const darkScansOn = isDarkScansEnabled();
  const showDarkScanBtn = scanList.length > 0 && document.body.dataset.theme === 'dark';

  const breadcrumbMod = q.module || q.topic_info?.module || '';
  const breadcrumbSub = q.exercise_name || q.paper || '';

  const buildQueueInspectorStats = () => {
    const qStatus = state.bootstrap?.question_status || {};
    const scope = queueIds && queueIds.length > 1 ? queueIds : [q.id];
    let solved = 0;
    let partial = 0;
    let wrong = 0;
    for (const id of scope) {
      const o = qStatus[id]?.outcome;
      if (o === 'solved') solved += 1;
      else if (o === 'partial') partial += 1;
      else if (o === 'wrong') wrong += 1;
    }
    return { total: scope.length, solved, partial, wrong, pct: scope.length ? solved / scope.length : 0 };
  };

  container.innerHTML = `
    <div class="flex items-center justify-between wrap gap-2 mb-2">
      <div class="flex items-center gap-2 wrap">
        <button class="btn btn-sm" id="solve-back-btn">← Back</button>
        ${queueIds ? `
          <div class="flex items-center gap-1" title="Step through queue (Alt+← / Alt+→)">
            <button type="button" class="btn btn-sm" id="solve-prev-btn" ${prevQid ? '' : 'disabled'} style="padding:5px 8px;">${ICONS.chevronLeft}</button>
            <span class="muted" style="font-size:12px;font-weight:700;padding:0 3px;font-variant-numeric:tabular-nums;">${queueIdx + 1}/${queueIds.length}</span>
            <button type="button" class="btn btn-sm" id="solve-next-btn" ${nextQid ? '' : 'disabled'} style="padding:5px 8px;">${ICONS.chevronRight}</button>
          </div>
        ` : ''}
        <div class="solve-breadcrumbs">
          <span class="badge blue">${escHtml(trackLabel(q.track))}</span>
          ${q.board ? `<span class="bc-sep">›</span><span>${escHtml(q.board)}</span>` : ''}
          ${breadcrumbMod ? `<span class="bc-sep">›</span><span>${escHtml(breadcrumbMod)}</span>` : ''}
          ${breadcrumbSub ? `<span class="bc-sep">›</span><span class="bc-cur">${escHtml(breadcrumbSub)}</span>` : ''}
        </div>
        <span id="solve-spoiler-slot" class="inline-flex items-center gap-2 wrap"></span>
      </div>
      <div class="flex items-center gap-2 wrap">
        <div class="solve-timer-pill">
          <strong id="stopwatch-display">00:00</strong>
          <button type="button" class="btn-ghost btn-sm" id="stopwatch-toggle" style="padding:2px 6px;font-size:11.5px;">Pause</button>
          <button type="button" class="btn-ghost btn-sm" id="stopwatch-mode-btn" style="padding:2px 5px;font-size:11px;" title="Switch between Stopwatch and Target Countdown (~${q.est_minutes || 20}m)">Up</button>
          <button type="button" class="btn-ghost btn-sm" id="stopwatch-reset" style="padding:2px 5px;font-size:11.5px;" title="Reset Timer">↺</button>
        </div>
        <button type="button" class="btn btn-sm" id="toggle-write-btn" title="Open inline stylus scratchpad (Shortcut: W)">✎ Write</button>
        ${showDarkScanBtn ? `<button type="button" class="btn btn-sm" id="toggle-dark-scan-btn" title="Blend exam scans for dark mode or show original white paper">${darkScansOn ? '◐ Dark Scan' : '☀ Paper Scan'}</button>` : ''}
        <button type="button" class="star-btn ${starred ? 'starred' : ''}" id="solve-star-btn" title="${starred ? 'Remove bookmark' : 'Bookmark question'}">${starred ? ICONS.starFilled : ICONS.star}</button>
        ${hasBothModes ? `<button class="btn btn-sm" id="toggle-render-btn">${viewMode === 'image' ? 'Typeset Font' : 'Original Scan'}</button>` : ''}
        <button class="btn btn-sm" id="copy-q-btn" title="Copy white-paper PNG screenshot to clipboard">${ICONS.copy} Copy PNG</button>
        ${hasBothModes ? `<button class="btn btn-sm" id="copy-alt-btn">${ICONS.scan} ${viewMode === 'image' ? 'Copy Modern' : 'Copy Scan'}</button>` : ''}
        <button class="btn-primary btn-sm" id="fullscreen-q-btn" title="Focus Mode (Shortcut: F)">${ICONS.fullscreen} Full Screen</button>
      </div>
    </div>

    <div id="fs-floating-bar" style="display:none;">
      <div class="flex items-center gap-2 wrap">
        <span class="badge blue">${escHtml(trackLabel(q.track))}</span>
        <strong style="font-size:14px;">${escHtml(q.title)}</strong>
      </div>
      <div class="flex items-center gap-2 wrap">
        <button type="button" class="btn btn-sm" id="fs-write-btn" title="Toggle scratchpad (W)">✎ Write</button>
        <button type="button" class="star-btn ${starred ? 'starred' : ''}" id="fs-star-btn" title="Bookmark question">${starred ? ICONS.starFilled : ICONS.star}</button>
        <div class="meta-chip" id="fs-stopwatch" style="font-variant-numeric:tabular-nums;font-weight:600;">00:00</div>
        <button class="btn btn-sm" id="fs-pause-btn">Pause</button>
        <button class="btn-ghost btn-sm" id="fs-reset-btn" title="Reset Timer">↺</button>
        <button class="btn btn-sm" id="fs-copy-q-btn">${ICONS.copy} Copy PNG</button>
        ${hasBothModes ? `<button class="btn btn-sm" id="fs-toggle-render-btn">${viewMode === 'image' ? 'Typeset Font' : 'Original Scan'}</button>` : ''}
        <button class="btn-primary btn-sm" id="fs-exit-btn">✕ Exit Focus (Esc)</button>
      </div>
    </div>

    <div class="solve-studio-grid">
      <div class="solve-main-col">
        ${q.user_note ? `
          <div class="card mb-2" style="background:var(--warn-soft);border-color:rgba(245,158,11,0.28);">
            <div style="font-weight:600;font-size:12.5px;">Your Previous Note</div>
            <div class="mt-1" style="font-size:13.5px;">${escHtml(q.user_note)}</div>
          </div>
        ` : ''}

        ${lastAttempt ? `
          <div class="muted mb-2" style="font-size:12.5px;">
            Previous attempt: ${lastAttempt.marks_awarded}/${lastAttempt.max_marks} marks (${lastAttempt.outcome}, ${lastAttempt.confidence.replace('_', ' ')}) in ${formatTimer(lastAttempt.time_taken_sec)}.
          </div>
        ` : ''}

        <div class="card mb-2" id="solve-question-card">
          <div class="pace-track" title="Target pace: ~${q.est_minutes || 20} min"><div class="pace-fill" id="solve-pace-bar"></div></div>
          <div class="flex items-center justify-between wrap gap-2 mb-2">
            <h2 style="margin:0;font-size:16.5px;letter-spacing:-0.015em;">${escHtml(q.title)}</h2>
            <div class="flex items-center gap-1 wrap">
              <button class="btn-ghost btn-sm" id="spoiler-toggle-btn">${spoilerSafe ? 'Spoiler-Safe: ON' : 'Spoiler-Safe: OFF'}</button>
              <button class="btn-ghost btn-sm" id="report-q-btn" title="Report bad scan or wrong question">${ICONS.flag} Report</button>
              ${(!isStaticOrigin() && q.crop_meta?.pdf_rel) ? `<button class="btn-ghost btn-sm" id="fix-crop-shortcut">Fix Crop</button>` : ''}
              ${q.chapter_pdf ? `<a class="btn-ghost btn-sm" href="${escHtml(resolveScanUrl(q.chapter_pdf))}" target="_blank">${ICONS.book} Topic Textbook PDF ↗</a>` : ''}
              ${q.crop_meta?.pdf_rel ? `<a class="btn-ghost btn-sm" href="/api/source-pdf?rel=${encodeURIComponent(q.crop_meta.pdf_rel)}" target="_blank">Source PDF ↗</a>` : ''}
            </div>
          </div>
          <div id="q-stage"><div id="question-display-wrap"></div></div>
          <div id="solve-scratchpad-host" class="hidden"></div>
        </div>

        ${(q.worked_examples && q.worked_examples.length) ? `
          <div class="card mb-2" style="border-left:4px solid var(--ok);">
            <div class="flex items-center justify-between wrap gap-2">
              <div>
                <div style="font-weight:600;">${ICONS.book} Textbook Worked Examples for ${escHtml(q.exercise_name || 'this section')} (${q.worked_examples.length})</div>
                <div class="muted" style="font-size:12px;">Read the worked example methods before tackling the exercise questions.</div>
              </div>
              <div class="flex gap-2 wrap">
                ${q.chapter_pdf ? `<a class="btn-ghost btn-sm" href="${escHtml(resolveScanUrl(q.chapter_pdf))}" target="_blank">Open Topic PDF ↗</a>` : ''}
                <button class="btn btn-sm" id="toggle-tb-examples-btn">Show Worked Examples</button>
              </div>
            </div>
            <div id="tb-examples-body" class="mt-2 hidden" style="display:none;">
              ${q.worked_examples.map((we) => `
                <div class="card mt-2" style="background:var(--surface-subtle);">
                  <div class="flex items-center justify-between wrap gap-2" style="margin-bottom:8px;">
                    <div style="font-weight:700;font-size:13.5px;">${escHtml(we.title || 'Worked Example')}</div>
                    <div class="flex gap-1 wrap">
                      <button type="button" class="btn btn-sm" data-copy-we-q="${escHtml(we.question_image || we.image)}" data-we-title="${escHtml(we.title || 'Worked Example')}">${ICONS.copy} Copy Question</button>
                      <button type="button" class="btn-ghost btn-sm" data-copy-we-full="${escHtml(we.image)}" data-we-title="${escHtml(we.title || 'Worked Example')}">Copy w/ Solution</button>
                    </div>
                  </div>
                  <div class="question-canvas" style="display:flex;flex-direction:column;gap:8px;">
                    <img src="${escHtml(resolveScanUrl(we.image))}" class="question-crop-img tb-ex-zoom" alt="${escHtml(we.title || 'Worked Example')}" />
                  </div>
                </div>
              `).join('')}
            </div>
          </div>
        ` : ''}

        <!-- Hint Ladder & Official Solution -->
        <div class="card mb-2">
          <div class="flex items-center justify-between wrap gap-2">
            <div style="font-weight:600;">Hints &amp; Official Solution <span class="muted" style="font-weight:400;font-size:12px;">(H hint · S solution · W write · F focus)</span></div>
            <div class="flex gap-2 wrap">
              ${(q.hints || []).length ? `<button class="btn btn-sm" id="next-hint-btn">Reveal Hint (0/${q.hints.length})</button>` : ''}
              <button class="btn btn-sm" id="toggle-sol-btn">Show Solution / Mark Scheme</button>
            </div>
          </div>
          <div id="hints-container" class="mt-2"></div>
          <div id="solution-container" class="mt-2 hidden" style="display:none;"></div>
        </div>

        ${(q.siklos_refs && q.siklos_refs.length) ? `
          <div class="card mb-2" style="border-left:4px solid var(--accent);">
            <div class="flex items-center justify-between wrap gap-2">
              <div>
                <div style="font-weight:600;">${ICONS.book} Stephen Siklos &amp; STEP Support Notes (${q.siklos_refs.length})</div>
                <div class="muted" style="font-size:12px;">First Thoughts, Comments, Worked Solutions &amp; Post-Mortems</div>
              </div>
              <button class="btn btn-sm" id="toggle-siklos-panel-btn">Show Siklos Insights</button>
            </div>
            <div id="siklos-panel-body" class="mt-2 hidden" style="display:none;">
              ${q.siklos_refs.map((ref) => `
                <div class="card mt-2" style="background:var(--surface-subtle);">
                  <div style="font-weight:700;font-size:13.5px;margin-bottom:6px;">${escHtml(ref.source_title || '')} — ${escHtml(ref.label || '')}</div>
                  ${ref.comment ? `<div class="mt-2"><span class="badge blue">First Thoughts / Comment</span><div class="math-prose mt-1" style="font-size:14.5px;">${formatMarkdownMath(ref.comment)}</div></div>` : ''}
                  ${ref.solution ? `<div class="mt-2"><span class="badge ok">Siklos / Module Solution</span><div class="math-prose mt-1" style="font-size:14.5px;">${formatMarkdownMath(ref.solution)}</div></div>` : ''}
                  ${ref.post_mortem ? `<div class="mt-2" style="padding:10px 12px;border-radius:8px;background:var(--warn-soft);border:1px solid rgba(245,158,11,0.28);"><span class="badge warn">Post-Mortem</span><div class="math-prose mt-1" style="font-size:14.5px;">${formatMarkdownMath(ref.post_mortem)}</div></div>` : ''}
                </div>
              `).join('')}
            </div>
          </div>
        ` : ''}

        <!-- Self-Marking & Logging -->
        <div class="card mb-2" id="marking-card">
          <div class="flex items-center justify-between wrap gap-2 mb-2">
            <div style="font-weight:600;">Self-Mark &amp; Log Progress</div>
            <div id="solve-prereq-slot">
              ${q.prereq_infos?.length ? `
                <div class="badge-row">
                  <span class="muted" style="font-size:12px;">Prerequisites:</span>
                  ${q.prereq_infos.map((p) => `<button class="btn-ghost btn-sm" data-drill-topic="${escHtml(p.id)}">${escHtml(p.name)} →</button>`).join('')}
                </div>
              ` : ''}
            </div>
          </div>

          <div class="quick-mark-bar" id="quick-mark-bar">
            <button type="button" class="qm-pill correct ${lastAttempt?.outcome === 'solved' ? 'active' : ''}" data-instant-mark="solved">✓ Correct (${q.marks}/${q.marks})</button>
            <button type="button" class="qm-pill partial ${lastAttempt?.outcome === 'partial' ? 'active' : ''}" data-instant-mark="partial">~ Partial</button>
            <button type="button" class="qm-pill wrong ${lastAttempt?.outcome === 'wrong' ? 'active' : ''}" data-instant-mark="wrong">✗ Wrong</button>
            <button type="button" class="qm-pill revisit ${starred ? 'active' : ''}" id="qm-revisit-btn">⚑ Revisit</button>
            <button type="button" class="qm-pill note" id="qm-note-btn">✎ Note</button>
          </div>

          <div class="grid-2">
            <div>
              <div class="flex items-center justify-between wrap gap-2">
                <label style="font-size:12.5px;font-weight:600;">Marks: <span id="marks-readout">${Math.round(q.marks * 0.7)}</span> / ${q.marks}</label>
                <div class="flex gap-1 wrap">
                  <button type="button" class="btn-ghost btn-sm" data-quick-mark="${q.marks}:solid:solved">Full (${q.marks})</button>
                  <button type="button" class="btn-ghost btn-sm" data-quick-mark="${Math.round(q.marks * 0.75)}:shaky:solved">75%</button>
                  <button type="button" class="btn-ghost btn-sm" data-quick-mark="${Math.round(q.marks * 0.5)}:shaky:partial">Half</button>
                  <button type="button" class="btn-ghost btn-sm" data-quick-mark="0:blind_guess:wrong">0</button>
                </div>
              </div>
              <input type="range" id="marks-slider" min="0" max="${q.marks}" step="1" value="${Math.round(q.marks * 0.7)}" style="width:100%;margin-top:6px;" />
              <div class="mt-3">
                <div style="font-size:12.5px;font-weight:600;margin-bottom:6px;">Confidence</div>
                <div class="tabs" id="conf-tabs">
                  <button class="tab-btn" data-conf="blind_guess">Blind Guess</button>
                  <button class="tab-btn active" data-conf="shaky">Shaky</button>
                  <button class="tab-btn" data-conf="solid">Solid</button>
                </div>
              </div>
            </div>
            <div>
              <div style="font-size:12.5px;font-weight:600;margin-bottom:6px;">Outcome</div>
              <div class="tabs" id="outcome-tabs">
                <button class="tab-btn" data-outcome="solved">Solved</button>
                <button class="tab-btn active" data-outcome="partial">Partial</button>
                <button class="tab-btn" data-outcome="wrong">Wrong (4-Wk Sun)</button>
              </div>
              <div class="mt-2">
                <label style="font-size:12.5px;font-weight:600;">Key Idea / What Tripped You Up</label>
                <textarea id="key-idea-input" rows="2" placeholder="e.g. Substitute u = x + 1/x; check boundary x = 0 separately...">${escHtml(q.user_note || '')}</textarea>
              </div>
            </div>
          </div>

          <div class="mt-3 flex items-center justify-between wrap gap-2">
            <button class="btn btn-sm" id="save-note-only-btn">Save Note Only</button>
            <button class="btn-primary" id="submit-attempt-btn">Log Attempt &amp; Get Next Steps</button>
          </div>
        </div>

        <div id="post-submit-area"></div>
        <div id="similar-area" class="mt-3"></div>
      </div>

      <aside class="solve-inspector-rail" id="solve-inspector-rail">
        <div class="inspector-card" id="ins-progress-card"></div>
        ${queueIds && queueIds.length > 1 ? `<div class="inspector-card" id="ins-queue-card"></div>` : ''}
        <div class="inspector-card" id="ins-crosslinks-card"></div>
        <button type="button" class="btn btn-sm full-width" id="ins-shortcuts-btn">Keyboard Shortcuts (?)</button>
      </aside>
    </div>
  `;

  const renderInspectorProgress = () => {
    const card = container.querySelector('#ins-progress-card');
    if (!card) return;
    const st = buildQueueInspectorStats();
    card.innerHTML = `
      <div class="inspector-label">${queueIds && queueIds.length > 1 ? 'Session Progress' : 'Question Status'}</div>
      <div class="flex items-center gap-3">
        ${renderInspectorRing(st.pct, 58, 5, st.solved === st.total ? 'var(--ok)' : 'var(--accent)', `${Math.round(st.pct * 100)}%`)}
        <div>
          <div style="font-size:15px;font-weight:800;">${st.solved} / ${st.total} Solved</div>
          <div class="muted" style="font-size:12px;">${q.marks}m · ~${q.est_minutes || 20}m target</div>
        </div>
      </div>
      <div class="inspector-stats-3">
        <div class="ins-stat-box">
          <div class="ins-stat-num" style="color:var(--ok);">${st.solved}</div>
          <div class="ins-stat-lbl">Solved</div>
        </div>
        <div class="ins-stat-box">
          <div class="ins-stat-num" style="color:var(--warn);">${st.partial}</div>
          <div class="ins-stat-lbl">Partial</div>
        </div>
        <div class="ins-stat-box">
          <div class="ins-stat-num" style="color:var(--danger);">${st.wrong}</div>
          <div class="ins-stat-lbl">Wrong</div>
        </div>
      </div>
    `;
  };

  const renderInspectorQueue = () => {
    const card = container.querySelector('#ins-queue-card');
    if (!card || !queueIds) return;
    const qStatus = state.bootstrap?.question_status || {};
    card.innerHTML = `
      <div class="inspector-label">In This Set (${queueIds.length})</div>
      <div class="ins-queue-list">
        ${queueIds.map((id, idx) => {
          const st = qStatus[id]?.outcome || '';
          const isCur = id === q.id;
          const shortLbl = id.replace(/^step_/, 'STEP ').replace(/^tb_/, 'TB ').replace(/_/g, ' ');
          return `
            <button type="button" class="ins-queue-row ${isCur ? 'active' : ''}" data-ins-jump="${escHtml(id)}" title="${escHtml(id)}">
              <span class="ins-dot ${escHtml(st)}"></span>
              <span style="font-weight:700;min-width:24px;">Q${idx + 1}</span>
              <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escHtml(shortLbl)}</span>
            </button>
          `;
        }).join('')}
      </div>
    `;
    card.querySelectorAll('[data-ins-jump]').forEach((b) => {
      b.addEventListener('click', () => {
        if (b.dataset.insJump !== q.id) cleanupAndGo(b.dataset.insJump);
      });
    });
  };

  const renderInspectorCrosslinks = () => {
    const card = container.querySelector('#ins-crosslinks-card');
    if (!card) return;
    const hideSpoil = spoilerSafe && !spoilerRevealed;
    if (hideSpoil) {
      card.innerHTML = `
        <div class="inspector-label">Same Topic Elsewhere</div>
        <div class="muted" style="font-size:12px;">Hidden in Spoiler-Safe mode. Reveal the topic to unlock cross-links.</div>
      `;
      return;
    }
    const topicName = q.topic_info?.name || q.topic || '';
    const tbTopic = (q.track === 'alevel_fm' || q.track === 'alevel_maths')
      ? q.topic
      : (q.prereq_infos?.[0]?.id || '');
    card.innerHTML = `
      <div class="inspector-label">Same Topic Elsewhere</div>
      <div style="display:flex;flex-direction:column;gap:6px;">
        <button type="button" class="crosslink-pill" id="cl-explore-btn">
          <span>Explore: ${escHtml(topicName)}</span><span>→</span>
        </button>
        ${tbTopic ? `
          <button type="button" class="crosslink-pill" id="cl-textbooks-btn">
            <span>AQA Textbooks</span><span>→</span>
          </button>
        ` : ''}
        ${q.track === 'step' || q.siklos_refs?.length ? `
          <button type="button" class="crosslink-pill" id="cl-siklos-btn">
            <span>Siklos &amp; STEP Modules</span><span>→</span>
          </button>
        ` : ''}
        <button type="button" class="crosslink-pill" id="cl-drill-btn">
          <span>Progressive Topic Drill</span><span>→</span>
        </button>
      </div>
    `;
    card.querySelector('#cl-explore-btn')?.addEventListener('click', () => {
      cleanupLeave();
      navigate('explore', { track: q.track, topic: q.topic });
    });
    card.querySelector('#cl-textbooks-btn')?.addEventListener('click', () => {
      cleanupLeave();
      navigate('textbooks', { bookId: '', topic: tbTopic, exerciseName: '' });
    });
    card.querySelector('#cl-siklos-btn')?.addEventListener('click', () => {
      cleanupLeave();
      navigate('siklos', { topic: q.topic });
    });
    card.querySelector('#cl-drill-btn')?.addEventListener('click', () => {
      cleanupLeave();
      navigate('analytics', { drillTopic: q.topic });
    });
  };

  const renderQuestionContent = () => {
    const wrap = container.querySelector('#question-display-wrap');
    const trackClass = (q.track === 'alevel_maths' || q.track === 'alevel_fm') ? 'q-canvas-alevel' : 'q-canvas-step';
    if (viewMode === 'image' && scanList.length) {
      wrap.innerHTML = `
        <div class="question-canvas ${trackClass}" style="display:flex;flex-direction:column;gap:10px;">
          ${scanList.map((p) => `<img src="${resolveScanUrl(p)}" class="question-crop-img q-scan-img" alt="${escHtml(q.title)}" />`).join('')}
        </div>
      `;
      wrap.querySelectorAll('.q-scan-img').forEach((im) => im.addEventListener('click', () => openImageLightbox(im.src, q.title)));
    } else {
      let qSrc = q.latex_question || q.plain_text || '';
      if (q.diagram_images?.length && !qSrc.includes('/api/diagrams/') && !qSrc.includes('data/diagrams/')) {
        qSrc = `${qSrc.trim()}\n\n${q.diagram_images.map((d) => `![Diagram](/api/diagrams/${String(d).replace(/^diagrams\//, '')})`).join('\n\n')}`;
      }
      wrap.innerHTML = `
        <div class="question-canvas latex-mode ${trackClass}">
          <div class="math-prose">${formatMarkdownMath(qSrc)}</div>
        </div>
      `;
      wrap.querySelectorAll('.solution-diagram-img').forEach((im) => {
        im.addEventListener('click', () => openImageLightbox(im.src, `${q.title} — Diagram`));
      });
      renderMathIn(wrap);
    }
  };

  const renderSimilarStrip = (simList) => {
    currentSimList = simList || [];
    const area = container.querySelector('#similar-area');
    if (!currentSimList.length) {
      area.innerHTML = '';
      return;
    }
    const hideSpoil = spoilerSafe && !spoilerRevealed;
    area.innerHTML = `
      <div class="section-head">
        <div>
          <div class="section-title">Similar Questions</div>
          <div class="section-sub">Click any similar question to load it immediately.</div>
        </div>
      </div>
      <div class="grid-3">
        ${currentSimList.map((sq) => `
          <div class="card card-hover" data-sim-qid="${escHtml(sq.id)}">
            <div class="badge-row">
              <span class="badge blue">${escHtml(trackLabel(sq.track))}</span>
              ${hideSpoil ? '' : `<span class="badge">${escHtml(diffLabel(sq.difficulty))}</span>`}
            </div>
            <div class="mt-2" style="font-weight:600;font-size:13.5px;">${escHtml(sq.title)}</div>
            <div class="muted mt-1" style="font-size:12px;">${hideSpoil ? 'Topic hidden (Spoiler-Safe)' : escHtml(sq.topic_info?.name || sq.topic)}</div>
          </div>
        `).join('')}
      </div>
    `;
    area.querySelectorAll('[data-sim-qid]').forEach((el) => {
      el.addEventListener('click', () => navigate('solve', { qid: el.dataset.simQid, sourceMode: 'similar' }));
    });
  };

  const syncSpoilersInPlace = () => {
    const hideSpoil = spoilerSafe && !spoilerRevealed;
    const slot = container.querySelector('#solve-spoiler-slot');
    if (slot) {
      if (hideSpoil) {
        slot.innerHTML = `<button class="btn-ghost btn-sm" id="reveal-spoilers-btn">Reveal Topic &amp; Difficulty</button>`;
        slot.querySelector('#reveal-spoilers-btn')?.addEventListener('click', () => {
          spoilerRevealed = true;
          syncSpoilersInPlace();
        });
      } else {
        slot.innerHTML = `
          <span class="badge">${escHtml(q.topic_info?.name || q.topic)}</span>
          <span class="badge">${escHtml(diffLabel(q.difficulty))} · ${q.marks}m</span>
        `;
      }
    }
    const prereqSlot = container.querySelector('#solve-prereq-slot');
    if (prereqSlot) prereqSlot.classList.toggle('hidden', hideSpoil);
    const toggleBtn = container.querySelector('#spoiler-toggle-btn');
    if (toggleBtn) toggleBtn.textContent = spoilerSafe ? 'Spoiler-Safe: ON' : 'Spoiler-Safe: OFF';
    renderSimilarStrip(currentSimList);
    renderInspectorCrosslinks();
  };

  renderQuestionContent();
  syncSpoilersInPlace();
  renderInspectorProgress();
  renderInspectorQueue();

  container.querySelector('#ins-shortcuts-btn')?.addEventListener('click', () => showShortcutsModal());

  // Inline Zero-Lag Write Scratchpad toggle
  const spHost = container.querySelector('#solve-scratchpad-host');
  const writeBtn = container.querySelector('#toggle-write-btn');
  const fsWriteBtn = container.querySelector('#fs-write-btn');
  const setWriteOpen = (on) => {
    writeOpen = Boolean(on);
    spHost?.classList.toggle('hidden', !writeOpen);
    writeBtn?.classList.toggle('btn-write-active', writeOpen);
    fsWriteBtn?.classList.toggle('btn-write-active', writeOpen);
    if (writeOpen) {
      if (!activeScratchpad) {
        activeScratchpad = mountScratchpad(spHost, q.id, { onClose: () => setWriteOpen(false) });
      } else {
        requestAnimationFrame(() => activeScratchpad?.redraw());
      }
    }
  };
  writeBtn?.addEventListener('click', () => setWriteOpen(!writeOpen));
  fsWriteBtn?.addEventListener('click', () => setWriteOpen(!writeOpen));

  // Smart Dark Scan / Paper Scan toggle
  container.querySelector('#toggle-dark-scan-btn')?.addEventListener('click', (ev) => {
    const on = toggleDarkScansMode();
    ev.currentTarget.textContent = on ? '◐ Dark Scan' : '☀ Paper Scan';
    toast(on ? 'Dark Scan blending enabled (Copy PNG always stays white paper).' : 'Showing original white-paper scans.');
  });

  // Wall-clock Stopwatch + Full-Screen Focus Mode
  const swDisplay = container.querySelector('#stopwatch-display');
  const fsSwDisplay = container.querySelector('#fs-stopwatch');
  const swBtn = container.querySelector('#stopwatch-toggle');
  const fsSwBtn = container.querySelector('#fs-pause-btn');
  const swModeBtn = container.querySelector('#stopwatch-mode-btn');
  const paceBar = container.querySelector('#solve-pace-bar');

  const syncTimerText = () => {
    const elSec = getElapsedSec();
    let displaySec = elSec;
    if (timerMode === 'countdown') {
      displaySec = Math.max(0, targetSec - elSec);
      if (displaySec === 0 && !countdownDoneNotified && running) {
        countdownDoneNotified = true;
        toast(`Target time (${q.est_minutes || 20}m) reached!`, 'warn');
      }
    }
    const formatted = formatTimer(displaySec);
    if (swDisplay) swDisplay.textContent = formatted;
    if (fsSwDisplay) fsSwDisplay.textContent = formatted;
    if (paceBar) {
      const ratio = targetSec > 0 ? (elSec / targetSec) : 0;
      paceBar.style.width = `${Math.min(100, Math.round(ratio * 1000) / 10)}%`;
      paceBar.classList.toggle('pace-warn', ratio >= 0.85 && ratio <= 1.0);
      paceBar.classList.toggle('pace-over', ratio > 1.0);
    }
  };
  const syncRunButtons = () => {
    const lbl = running ? 'Pause' : 'Resume';
    if (swBtn) swBtn.textContent = lbl;
    if (fsSwBtn) fsSwBtn.textContent = lbl;
  };
  const toggleRun = () => {
    if (running) {
      accumulatedMs += Math.max(0, Date.now() - runStartedAt);
      running = false;
    } else {
      runStartedAt = Date.now();
      running = true;
    }
    syncRunButtons();
    syncTimerText();
  };
  const resetTimer = () => {
    accumulatedMs = 0;
    runStartedAt = Date.now();
    running = true;
    countdownDoneNotified = false;
    syncRunButtons();
    syncTimerText();
  };

  syncTimerText();
  swModeBtn?.addEventListener('click', () => {
    timerMode = timerMode === 'stopwatch' ? 'countdown' : 'stopwatch';
    countdownDoneNotified = false;
    swModeBtn.textContent = timerMode === 'countdown' ? 'Dn' : 'Up';
    syncTimerText();
  });

  const setFullScreen = (on) => {
    document.body.classList.toggle('q-fullscreen-mode', on);
    if (writeOpen) requestAnimationFrame(() => activeScratchpad?.redraw());
  };

  const cleanupLeave = () => {
    setFullScreen(false);
    document.removeEventListener('keydown', onFsKeyDown);
    if (timerVisHandler) {
      document.removeEventListener('visibilitychange', timerVisHandler);
      timerVisHandler = null;
    }
    clearInterval(timerInterval);
    if (activeScratchpad) {
      activeScratchpad.destroy();
      activeScratchpad = null;
    }
  };

  const cleanupAndGo = (targetQid) => {
    if (!targetQid) return;
    cleanupLeave();
    navigate('solve', { qid: targetQid, sourceMode, keepQueue: true }, false);
  };

  container.querySelector('#solve-prev-btn')?.addEventListener('click', () => cleanupAndGo(prevQid));
  container.querySelector('#solve-next-btn')?.addEventListener('click', () => cleanupAndGo(nextQid));

  const syncStarButtons = () => {
    ['#solve-star-btn', '#fs-star-btn'].forEach((sel) => {
      const b = container.querySelector(sel);
      if (!b) return;
      b.classList.toggle('starred', starred);
      b.innerHTML = starred ? ICONS.starFilled : ICONS.star;
      b.title = starred ? 'Remove bookmark' : 'Bookmark question';
    });
    container.querySelector('#qm-revisit-btn')?.classList.toggle('active', starred);
  };
  const onStarClick = async () => {
    starred = await toggleBookmark(q.id);
    syncStarButtons();
  };
  container.querySelector('#solve-star-btn')?.addEventListener('click', onStarClick);
  container.querySelector('#fs-star-btn')?.addEventListener('click', onStarClick);
  container.querySelector('#qm-revisit-btn')?.addEventListener('click', onStarClick);
  container.querySelector('#qm-note-btn')?.addEventListener('click', () => {
    const ta = container.querySelector('#key-idea-input');
    if (ta) {
      ta.scrollIntoView({ behavior: 'smooth', block: 'center' });
      ta.focus();
    }
  });

  timerInterval = setInterval(() => {
    if (!document.body.contains(swDisplay)) {
      clearInterval(timerInterval);
      if (timerVisHandler) {
        document.removeEventListener('visibilitychange', timerVisHandler);
        timerVisHandler = null;
      }
      return;
    }
    if (running) syncTimerText();
  }, 500);
  timerVisHandler = () => {
    if (!document.body.contains(swDisplay)) {
      document.removeEventListener('visibilitychange', timerVisHandler);
      timerVisHandler = null;
      return;
    }
    if (running) syncTimerText();
  };
  document.addEventListener('visibilitychange', timerVisHandler);
  swBtn?.addEventListener('click', toggleRun);
  fsSwBtn?.addEventListener('click', toggleRun);
  container.querySelector('#stopwatch-reset')?.addEventListener('click', resetTimer);
  container.querySelector('#fs-reset-btn')?.addEventListener('click', resetTimer);

  const onFsKeyDown = (e) => {
    if (!document.body.contains(swDisplay)) {
      document.removeEventListener('keydown', onFsKeyDown);
      return;
    }
    if (e.key === 'Escape' && document.body.classList.contains('q-fullscreen-mode')) {
      setFullScreen(false);
      return;
    }
    const modalOpen = !document.getElementById('modal-backdrop')?.classList.contains('hidden');
    const ae = document.activeElement;
    const typing = ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.tagName === 'SELECT' || ae.isContentEditable);
    if (modalOpen || typing) return;
    if (e.altKey && e.key === 'ArrowLeft' && prevQid) {
      e.preventDefault();
      cleanupAndGo(prevQid);
      return;
    }
    if (e.altKey && e.key === 'ArrowRight' && nextQid) {
      e.preventDefault();
      cleanupAndGo(nextQid);
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === 'f') {
      e.preventDefault();
      setFullScreen(!document.body.classList.contains('q-fullscreen-mode'));
    } else if (k === 'w') {
      e.preventDefault();
      setWriteOpen(!writeOpen);
    } else if (k === 'h') {
      container.querySelector('#next-hint-btn')?.click();
    } else if (k === 's') {
      container.querySelector('#toggle-sol-btn')?.click();
    }
  };
  document.addEventListener('keydown', onFsKeyDown);
  container.querySelector('#fullscreen-q-btn')?.addEventListener('click', () => setFullScreen(true));
  const doCopyCurrent = () => copyQuestionScreenshot(q, { mode: viewMode, label: viewMode === 'image' ? 'Original Scan' : 'Question Screenshot' });
  const doCopyAlt = () => {
    const alt = viewMode === 'image' ? 'modern_latex' : 'image';
    copyQuestionScreenshot(q, { mode: alt, label: alt === 'image' ? 'Original Scan' : 'Modern Font' });
  };
  container.querySelector('#copy-q-btn')?.addEventListener('click', doCopyCurrent);
  container.querySelector('#fs-copy-q-btn')?.addEventListener('click', doCopyCurrent);
  container.querySelector('#copy-alt-btn')?.addEventListener('click', doCopyAlt);

  container.querySelector('#toggle-tb-examples-btn')?.addEventListener('click', (e) => {
    const body = container.querySelector('#tb-examples-body');
    if (!body) return;
    const showing = !body.classList.contains('hidden') && body.style.display !== 'none';
    body.classList.toggle('hidden', showing);
    body.style.display = showing ? 'none' : 'block';
    e.currentTarget.textContent = showing ? 'Show Worked Examples' : 'Hide Worked Examples';
    if (!showing) {
      body.querySelectorAll('.tb-ex-zoom').forEach((im) => {
        if (im.dataset.zoomWired) return;
        im.dataset.zoomWired = '1';
        im.addEventListener('click', () => openImageLightbox(im.src, im.alt || 'Worked Example'));
      });
      body.querySelectorAll('[data-copy-we-q]').forEach((btn) => {
        if (btn.dataset.copyWired) return;
        btn.dataset.copyWired = '1';
        btn.addEventListener('click', () => copyImageUrlScreenshot(btn.dataset.copyWeQ, `${btn.dataset.weTitle || 'Worked Example'} (Question)`));
      });
      body.querySelectorAll('[data-copy-we-full]').forEach((btn) => {
        if (btn.dataset.copyWired) return;
        btn.dataset.copyWired = '1';
        btn.addEventListener('click', () => copyImageUrlScreenshot(btn.dataset.copyWeFull, `${btn.dataset.weTitle || 'Worked Example'} (Full)`));
      });
    }
  });

  container.querySelector('#toggle-siklos-panel-btn')?.addEventListener('click', (e) => {
    const body = container.querySelector('#siklos-panel-body');
    if (!body) return;
    const showing = !body.classList.contains('hidden') && body.style.display !== 'none';
    body.classList.toggle('hidden', showing);
    body.style.display = showing ? 'none' : 'block';
    e.currentTarget.textContent = showing ? 'Show Siklos Insights' : 'Hide Siklos Insights';
    if (!showing) {
      renderMathIn(body);
      body.querySelectorAll('.solution-diagram-img').forEach((im) => {
        if (im.dataset.zoomWired) return;
        im.dataset.zoomWired = '1';
        im.addEventListener('click', () => openImageLightbox(im.src, im.alt || 'Siklos Notes'));
      });
    }
  });

  // Auto-save note as you type
  let noteTimer = null;
  container.querySelector('#key-idea-input')?.addEventListener('input', (e) => {
    clearTimeout(noteTimer);
    const val = e.target.value;
    noteTimer = setTimeout(() => {
      api(`/api/questions/${encodeURIComponent(q.id)}/note`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key_idea: val }),
      }).catch(() => {});
    }, 800);
  });
  container.querySelector('#fs-exit-btn')?.addEventListener('click', () => setFullScreen(false));

  container.querySelector('#solve-back-btn').addEventListener('click', () => {
    cleanupLeave();
    navigateBack();
  });

  const flipRenderMode = () => {
    viewMode = viewMode === 'image' ? 'modern_latex' : 'image';
    const nextLbl = viewMode === 'image' ? 'Typeset Font' : 'Original Scan';
    const altLbl = viewMode === 'image' ? `${ICONS.scan} Copy Modern` : `${ICONS.scan} Copy Scan`;
    const b1 = container.querySelector('#toggle-render-btn');
    const b2 = container.querySelector('#fs-toggle-render-btn');
    const b3 = container.querySelector('#copy-alt-btn');
    if (b1) b1.textContent = nextLbl;
    if (b2) b2.textContent = nextLbl;
    if (b3) b3.innerHTML = altLbl;
    renderQuestionContent();
  };
  container.querySelector('#toggle-render-btn')?.addEventListener('click', flipRenderMode);
  container.querySelector('#fs-toggle-render-btn')?.addEventListener('click', flipRenderMode);

  container.querySelector('#spoiler-toggle-btn')?.addEventListener('click', async () => {
    spoilerSafe = !spoilerSafe;
    spoilerRevealed = false;
    if (state.bootstrap?.settings) state.bootstrap.settings.spoiler_safe = String(spoilerSafe);
    syncSpoilersInPlace();
    try {
      await api('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ spoiler_safe: String(spoilerSafe) }),
      });
    } catch (_) {}
  });

  container.querySelector('#report-q-btn')?.addEventListener('click', () => {
    openReportQuestionModal(q, { viewMode });
  });

  container.querySelector('#fix-crop-shortcut')?.addEventListener('click', () => {
    cleanupLeave();
    navigate('tools', { fixQid: q.id });
  });

  container.querySelectorAll('[data-drill-topic]').forEach((b) => {
    b.addEventListener('click', () => {
      cleanupLeave();
      navigate('analytics', { drillTopic: b.dataset.drillTopic });
    });
  });

  // Hints
  container.querySelector('#next-hint-btn')?.addEventListener('click', (e) => {
    const hints = q.hints || [];
    if (revealedHints < hints.length) {
      revealedHints += 1;
      const box = container.querySelector('#hints-container');
      box.innerHTML = hints
        .slice(0, revealedHints)
        .map((h, i) => `<div class="card mt-1" style="padding:10px 14px;background:var(--accent-soft);border-color:transparent;"><strong>Hint ${i + 1}:</strong> <div class="math-prose" style="font-size:14.5px;">${formatMarkdownMath(h)}</div></div>`)
        .join('');
      renderMathIn(box);
      box.querySelectorAll('.solution-diagram-img').forEach((im) => {
        im.addEventListener('click', () => openImageLightbox(im.src, im.alt || 'Hint'));
      });
      e.target.textContent = revealedHints >= hints.length ? `All Hints Shown (${hints.length}/${hints.length})` : `Reveal Hint (${revealedHints}/${hints.length})`;
    }
  });

  // Solution toggle
  let cachedOfficialSols = null;
  let solActiveTab = (q.solution_crops?.length || q.solution_images?.length) ? 'official' : 'latex';
  let activeSourceIdx = 0;

  const renderSolutionPanel = async () => {
    const box = container.querySelector('#solution-container');
    if (q.solution_crops?.length && cachedOfficialSols === null) {
      box.innerHTML = '<div class="muted" style="padding:12px 0;">Loading official solution / mark scheme...</div>';
      try {
        const res = await api(`/api/solution-crops/${encodeURIComponent(q.id)}`);
        cachedOfficialSols = res.sources || [];
      } catch (_) {
        cachedOfficialSols = [];
      }
    }
    const officialSources = cachedOfficialSols || [];
    const hasOfficial = officialSources.length > 0 || (q.solution_images?.length > 0);
    const hasLatex = Boolean(q.latex_solution);
    if (!hasOfficial && hasLatex) solActiveTab = 'latex';
    const extraSolImages = (q.solution_images || []).map((rel) => resolveScanUrl(rel));
    if (!officialSources.length && extraSolImages.length) {
      officialSources.push({ label: 'Official Book / Module Worked Solution Scan', images: extraSolImages, pdf_rel: '' });
    }

    let html = '';
    if (hasOfficial && hasLatex) {
      html += `
        <div class="tabs mb-2">
          <button class="tab-btn ${solActiveTab === 'official' ? 'active' : ''}" data-sol-tab="official">Official Solution / Mark Scheme</button>
          <button class="tab-btn ${solActiveTab === 'latex' ? 'active' : ''}" data-sol-tab="latex">Typeset Worked Solution</button>
        </div>
      `;
    }

    if (solActiveTab === 'official' && hasOfficial) {
      const curSrc = officialSources[activeSourceIdx] || officialSources[0];
      html += `
        <div class="flex items-center justify-between wrap gap-2 mb-2">
          <div class="badge-row">
            <span class="badge ok">${escHtml(curSrc.label)}</span>
            ${officialSources.length > 1 ? officialSources.map((s, idx) => `
              <button class="btn-ghost btn-sm ${idx === activeSourceIdx ? 'active' : ''}" data-sol-src="${idx}" style="${idx === activeSourceIdx ? 'font-weight:600;color:var(--accent);' : ''}">${escHtml(s.label)}</button>
            `).join('') : ''}
          </div>
          ${curSrc.pdf_rel ? `<a class="btn-ghost btn-sm" href="/api/source-pdf?rel=${encodeURIComponent(curSrc.pdf_rel)}" target="_blank">Full Official PDF ↗</a>` : ''}
        </div>
        <div class="question-canvas" style="display:flex;flex-direction:column;gap:12px;">
          ${curSrc.images.map((imgUrl) => `<img src="${imgUrl}" class="question-crop-img sol-crop-zoom" alt="${escHtml(curSrc.label)}" />`).join('')}
        </div>
      `;
    } else if (hasLatex) {
      const trackClass = (q.track === 'alevel_maths' || q.track === 'alevel_fm') ? 'q-canvas-alevel' : 'q-canvas-step';
      html += `<div class="question-canvas latex-mode ${trackClass}"><div class="math-prose">${formatMarkdownMath(q.latex_solution)}</div></div>`;
    }

    if (q.solution_pdfs?.length) {
      html += `<div class="mt-2 flex gap-2 wrap">${q.solution_pdfs
        .filter((sp) => sp.pdf_rel || sp.url)
        .map((sp) => {
          const href = sp.pdf_rel ? `/api/source-pdf?rel=${encodeURIComponent(sp.pdf_rel)}` : escHtml(sp.url);
          return `<a class="btn btn-sm" href="${href}" target="_blank" rel="noopener">${escHtml(sp.label)} ↗</a>`;
        })
        .join('')}</div>`;
    }
    if (!html) html = '<div class="muted">No worked solution attached yet for this item.</div>';
    box.innerHTML = html;
    renderMathIn(box);

    box.querySelectorAll('[data-sol-tab]').forEach((b) => {
      b.addEventListener('click', () => { solActiveTab = b.dataset.solTab; renderSolutionPanel(); });
    });
    box.querySelectorAll('[data-sol-src]').forEach((b) => {
      b.addEventListener('click', () => { activeSourceIdx = Number(b.dataset.solSrc); renderSolutionPanel(); });
    });
    box.querySelectorAll('.sol-crop-zoom, .solution-diagram-img').forEach((img) => {
      img.addEventListener('click', () => openImageLightbox(img.src, `${q.title} — Solution`));
    });
  };

  container.querySelector('#toggle-sol-btn').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const box = container.querySelector('#solution-container');
    const showing = !box.classList.contains('hidden') && box.style.display !== 'none';
    if (showing) {
      box.classList.add('hidden');
      box.style.display = 'none';
      btn.textContent = 'Show Solution / Mark Scheme';
    } else {
      box.classList.remove('hidden');
      box.style.display = 'block';
      btn.textContent = 'Hide Solution';
      await renderSolutionPanel();
    }
  });

  // Marking controls
  let confidence = 'shaky';
  let outcome = 'partial';
  const slider = container.querySelector('#marks-slider');
  const readout = container.querySelector('#marks-readout');
  slider.addEventListener('input', () => {
    readout.textContent = slider.value;
    const ratio = Number(slider.value) / Number(q.marks || 20);
    const autoOut = ratio >= 0.75 ? 'solved' : (ratio >= 0.35 ? 'partial' : 'wrong');
    outcome = autoOut;
    container.querySelectorAll('#outcome-tabs .tab-btn').forEach((b) => b.classList.toggle('active', b.dataset.outcome === autoOut));
  });

  container.querySelectorAll('#conf-tabs .tab-btn').forEach((b) => {
    b.addEventListener('click', () => {
      confidence = b.dataset.conf;
      container.querySelectorAll('#conf-tabs .tab-btn').forEach((x) => x.classList.remove('active'));
      b.classList.add('active');
    });
  });

  container.querySelectorAll('#outcome-tabs .tab-btn').forEach((b) => {
    b.addEventListener('click', () => {
      outcome = b.dataset.outcome;
      container.querySelectorAll('#outcome-tabs .tab-btn').forEach((x) => x.classList.remove('active'));
      b.classList.add('active');
    });
  });

  container.querySelectorAll('[data-quick-mark]').forEach((b) => {
    b.addEventListener('click', () => {
      const [mStr, confVal, outVal] = b.dataset.quickMark.split(':');
      slider.value = mStr;
      readout.textContent = mStr;
      confidence = confVal;
      outcome = outVal;
      container.querySelectorAll('#conf-tabs .tab-btn').forEach((x) => x.classList.toggle('active', x.dataset.conf === confidence));
      container.querySelectorAll('#outcome-tabs .tab-btn').forEach((x) => x.classList.toggle('active', x.dataset.outcome === outcome));
    });
  });

  container.querySelector('#save-note-only-btn').addEventListener('click', async () => {
    const key_idea = container.querySelector('#key-idea-input').value;
    await api(`/api/questions/${encodeURIComponent(q.id)}/note`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key_idea }),
    });
    toast('Question note saved.');
  });

  const submitAttemptNow = async () => {
    if (running) {
      accumulatedMs += Math.max(0, Date.now() - runStartedAt);
      running = false;
      syncRunButtons();
    }
    const elapsedSec = getElapsedSec();
    const key_idea = container.querySelector('#key-idea-input').value;
    const res = await api('/api/attempts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        question_id: q.id,
        time_taken_sec: elapsedSec,
        marks_awarded: Number(slider.value),
        max_marks: q.marks,
        confidence,
        outcome,
        key_idea,
        source_mode: sourceMode,
      }),
    });
    await refreshBootstrap();
    renderInspectorProgress();
    renderInspectorQueue();
    container.querySelectorAll('[data-instant-mark]').forEach((p) => {
      p.classList.toggle('active', p.dataset.instantMark === outcome);
    });

    const schedTxt = res.scheduled_sunday ? ` — due Sunday ${res.scheduled_sunday} (4 weeks)` : '';
    const wqMsg = {
      added: `Added to Wrong Bank${schedTxt}.`,
      pushed_4w_sunday: `Rescheduled in Wrong Bank${schedTxt}.`,
      pushed_next_sunday: `Rescheduled in Wrong Bank${schedTxt}.`,
      graduated: 'Graduated out of the wrong queue!',
      none: 'Attempt logged.',
    }[res.wrong_queue_action] || 'Attempt logged.';
    toast(wqMsg, outcome === 'solved' ? 'ok' : (outcome === 'wrong' ? 'warn' : ''));

    renderSimilarStrip(res.similar_questions || []);

    const postArea = container.querySelector('#post-submit-area');
    const pre = res.flashcard_prefill;
    postArea.innerHTML = `
      <div class="card" style="border-left:4px solid var(--accent);">
        <div class="flex items-center justify-between wrap gap-2">
          <div>
            <div style="font-weight:600;">${escHtml(wqMsg)}</div>
            <div class="section-sub">${res.suggest_flashcard ? 'Recommended: Save this question & key idea as an FSRS flashcard.' : 'Want to lock this method into long-term memory?'}</div>
          </div>
          <div class="flex gap-2">
            ${nextQid ? `<button class="btn btn-sm" id="post-next-q-btn">Next Question →</button>` : ''}
            <button class="btn-primary btn-sm" id="create-fc-from-q">Add Flashcard</button>
          </div>
        </div>
      </div>
    `;
    postArea.querySelector('#post-next-q-btn')?.addEventListener('click', () => cleanupAndGo(nextQid));

    postArea.querySelector('#create-fc-from-q').addEventListener('click', () => {
      openModal('Create FSRS Flashcard', `
        <div class="muted mb-2" style="font-size:12.5px;">Front uses ${pre.front_type === 'crop' ? 'the cropped question image' : 'LaTeX question text'}; back stores the key idea / trick.</div>
        <label style="font-size:12.5px;font-weight:600;">Front Text / Prompt</label>
        <textarea id="fc-front-inp" rows="4">${escHtml(pre.front_content)}</textarea>
        <label class="mt-2" style="display:block;font-size:12.5px;font-weight:600;">Back (Key Idea / Method / Pitfall)</label>
        <textarea id="fc-back-inp" rows="4">${escHtml(pre.back_content)}</textarea>
        <label class="mt-2" style="display:block;font-size:12.5px;font-weight:600;">Personal Notes (Optional)</label>
        <textarea id="fc-notes-inp" rows="2" placeholder="Reminder, formula trap, or follow-up note...">${escHtml(container.querySelector('#key-idea-input')?.value || '')}</textarea>
        <div class="mt-3 flex justify-between">
          <span class="muted" style="font-size:12px;">Scheduled by FSRS-4.5</span>
          <button class="btn-primary" id="fc-save-modal-btn">Save Flashcard</button>
        </div>
      `);
      document.getElementById('fc-save-modal-btn').addEventListener('click', async () => {
        const fc = document.getElementById('fc-front-inp').value;
        const bc = document.getElementById('fc-back-inp').value;
        const notes = document.getElementById('fc-notes-inp').value;
        await api('/api/flashcards', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            question_id: pre.question_id,
            track: pre.track,
            topic: pre.topic,
            front_type: pre.front_type,
            front_image: pre.front_image,
            front_content: fc,
            back_content: bc,
            notes,
          }),
        });
        closeModal();
        await refreshBootstrap();
        toast('Flashcard added to your FSRS deck.');
      });
    });
  };

  container.querySelector('#submit-attempt-btn').addEventListener('click', submitAttemptNow);

  container.querySelectorAll('[data-instant-mark]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const m = btn.dataset.instantMark;
      if (m === 'solved') {
        slider.value = String(q.marks);
        confidence = 'solid';
        outcome = 'solved';
      } else if (m === 'partial') {
        slider.value = String(Math.round(q.marks * 0.5));
        confidence = 'shaky';
        outcome = 'partial';
      } else {
        slider.value = '0';
        confidence = 'blind_guess';
        outcome = 'wrong';
      }
      readout.textContent = slider.value;
      container.querySelectorAll('#conf-tabs .tab-btn').forEach((x) => x.classList.toggle('active', x.dataset.conf === confidence));
      container.querySelectorAll('#outcome-tabs .tab-btn').forEach((x) => x.classList.toggle('active', x.dataset.outcome === outcome));
      await submitAttemptNow();
    });
  });
}
