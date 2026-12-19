import { api, downloadBlobFile, escHtml, formatMarkdownMath, ICONS, navigate, openImageLightbox, openReportQuestionModal, refreshBootstrap, renderMathIn, resolveScanUrl, state, toast, trackLabel } from '../app.js';
import { copyQuestionScreenshot } from '../screenshot_copy.js';
import { toggleReferenceDrawer } from '../reference_drawer.js';

let examTimer = null;
let fsKeyHandler = null;
let examVisHandler = null;

function fmtClock(s) {
  const secVal = Math.max(0, Math.floor(s));
  const h = Math.floor(secVal / 3600);
  const m = Math.floor((secVal % 3600) / 60);
  const sec = secVal % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

function estimatePaperGrade(pct, paperType, totalScore = null, isStepBest6 = false) {
  if (isStepBest6) {
    const score = Number(totalScore ?? 0);
    if (score >= 88) return 'S';
    if (score >= 66) return '1';
    if (score >= 52) return '2';
    if (score >= 38) return '3';
    return 'U';
  }
  if (paperType === 'step') {
    if (pct >= 73.3) return 'S';
    if (pct >= 55) return '1';
    if (pct >= 43.3) return '2';
    if (pct >= 31.7) return '3';
    return 'U';
  }
  if (pct >= 80) return 'A*';
  if (pct >= 70) return 'A';
  if (pct >= 60) return 'B';
  if (pct >= 50) return 'C';
  if (pct >= 40) return 'D';
  if (pct >= 30) return 'E';
  return 'U';
}

export async function renderTimedExamView(container, params = {}) {
  if (examTimer) clearInterval(examTimer);
  if (fsKeyHandler) {
    document.removeEventListener('keydown', fsKeyHandler);
    fsKeyHandler = null;
  }
  if (examVisHandler) {
    document.removeEventListener('visibilitychange', examVisHandler);
    examVisHandler = null;
  }

  // If no active exam passed, show launcher + recent exam history
  if (!params.paperId && !params.questionIds && !params.activeExam) {
    const [papersRes, histRes] = await Promise.all([
      api('/api/papers'),
      api('/api/timed-exam/history'),
    ]);
    const stepPapers = (papersRes.items || []).filter((p) => p.track === 'step' && (p.question_ids?.length || 0) >= 6);
    const history = histRes.items || [];

    container.innerHTML = `
      <div class="card mb-3">
        <div class="flex items-center justify-between wrap gap-2">
          <div>
            <div style="font-weight:600;font-size:15.5px;">Online Papers &amp; 3-Hour Timed Mocks</div>
            <div class="section-sub mt-1">Sit any custom multi-topic kmaths paper, A-Level Maths/FM paper, worksheet, or past STEP mock right on the website — mark per question or finish &amp; mark immediately.</div>
          </div>
          <button class="btn-primary" id="te-build-custom-btn">Build Custom Multi-Topic Paper →</button>
        </div>
        <div class="grid-3 mt-3">
          <div>
            <label style="font-size:12px;font-weight:600;">Choose Past STEP Paper</label>
            <select id="te-paper-sel" style="width:100%;margin-top:4px;">
              ${stepPapers.slice().reverse().map((p) => `<option value="${escHtml(p.id)}">${escHtml(p.title)} (${p.question_ids.length} Qs)</option>`).join('')}
            </select>
          </div>
          <div style="display:flex;align-items:flex-end;">
            <button class="btn-primary full-width" id="te-start-paper">Start Selected Paper (3h)</button>
          </div>
          <div style="display:flex;align-items:flex-end;">
            <button class="btn full-width" id="te-start-random">Generate Fresh 12-Q STEP 2 Mock</button>
          </div>
        </div>
      </div>

      <div class="card">
        <div style="font-weight:600;">Past Online Submissions</div>
        ${history.length === 0 ? '<div class="muted mt-2">No online papers or timed mocks submitted yet.</div>' : `
          <div class="table-wrap mt-2">
            <table>
              <thead><tr><th>Paper</th><th>Type</th><th>Score</th><th>Grade</th><th>Time Used</th><th>Date</th></tr></thead>
              <tbody>
                ${history.map((h) => `
                  <tr>
                    <td style="font-weight:600;">${escHtml(h.title)}</td>
                    <td><span class="badge">${escHtml(trackLabel(h.paper_type || 'step'))}</span></td>
                    <td>${h.submitted_at ? `${h.total_score ?? 0} / ${h.max_marks || 120}` : '—'}</td>
                    <td><span class="badge blue">${escHtml(h.grade || 'In progress')}</span></td>
                    <td>${Math.round((h.duration_sec || 0) / 60)} min</td>
                    <td class="muted">${escHtml((h.started_at || '').slice(0, 10))}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        `}
      </div>
    `;

    container.querySelector('#te-build-custom-btn')?.addEventListener('click', () => navigate('papers'));

    container.querySelector('#te-start-paper')?.addEventListener('click', async () => {
      const pid = container.querySelector('#te-paper-sel').value;
      const started = await api('/api/timed-exam/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paper_id: pid, paper_type: 'step' }),
      });
      renderTimedExamView(container, { activeExam: started });
    });

    container.querySelector('#te-start-random')?.addEventListener('click', async () => {
      const started = await api('/api/timed-exam/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ step_level: 'STEP 2', paper_type: 'step' }),
      });
      renderTimedExamView(container, { activeExam: started });
    });
    return;
  }

  let exam = params.activeExam;
  if (!exam) {
    exam = await api('/api/timed-exam/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        paper_id: params.paperId,
        question_ids: params.questionIds,
        title: params.title,
        subtitle: params.subtitle,
        set_name: params.setName,
        paper_type: params.paperType,
        duration_label: params.durationLabel,
        untimed: Boolean(params.untimed),
      }),
    });
  }

  const isStepBest6 = exam.best_n === 6;
  const maxMarks = Number(exam.max_marks || (isStepBest6 ? 120 : exam.questions.reduce((a, q) => a + (q.marks || 8), 0)));
  const initialDurationSec = Number(exam.duration_sec || (isStepBest6 ? 3 * 3600 : 5400));
  let accumulatedElapsedMs = 0;
  let runStartedAt = Date.now();
  let paused = false;
  let timeUpNotified = false;
  let untimed = Boolean(exam.untimed);
  const getElapsedSec = () => Math.max(0, Math.floor((accumulatedElapsedMs + (!paused ? (Date.now() - runStartedAt) : 0)) / 1000));
  const getRemainingSec = () => Math.max(0, initialDurationSec - getElapsedSec());
  let currentIdx = 0;
  const doneSet = new Set();
  const flaggedSet = new Set();
  const chosenSet = new Set();
  const scoredSet = new Set();
  const viewModes = {};
  const revealedHints = {};
  const notes = {};
  const scores = {};
  const inlineMarkOpen = {};
  const solOpen = {};
  const solCropsCache = {};
  let markingOpen = false;
  let submittedResult = null;
  let fsActive = false;
  let spoilerSafe = state.bootstrap?.settings?.spoiler_safe === 'true';

  const getScanImg = (q) => {
    const candidates = [...(q.full_scan_images || []), ...(q.crop_images || [])];
    return candidates[0] || '';
  };

  const getDefaultMode = (q) => {
    if (viewModes[q.id]) return viewModes[q.id];
    const hasScan = Boolean(getScanImg(q));
    if (q.render_mode === 'image' && hasScan) return 'image';
    return q.latex_question ? 'latex' : (hasScan ? 'image' : 'latex');
  };

  const setFullscreen = (on) => {
    fsActive = Boolean(on);
    document.body.classList.toggle('q-fullscreen-mode', fsActive);
  };

  fsKeyHandler = (e) => {
    if (e.key === 'Escape' && fsActive) {
      setFullscreen(false);
    }
  };
  document.addEventListener('keydown', fsKeyHandler);

  const fetchSolCropsIfNeeded = async (qid) => {
    if (!qid || solCropsCache[qid]) return;
    try {
      const cropRes = await api(`/api/solution-crops/${encodeURIComponent(qid)}`);
      solCropsCache[qid] = cropRes.sources || [];
    } catch (_) {
      solCropsCache[qid] = [];
    }
  };

  const renderSolutionMarkup = (item) => {
    const solCrops = solCropsCache[item.id] || [];
    const solLinks = (item.solution_pdfs || []).map((sp) => `<a class="btn-ghost btn-sm" href="/api/source-pdf?rel=${encodeURIComponent(sp.pdf_rel)}" target="_blank">${escHtml(sp.label)} ↗</a>`).join('');
    return `
      ${solLinks ? `<div class="flex gap-1 wrap mb-2">${solLinks}</div>` : ''}
      ${item.latex_solution ? `<div class="math-prose">${formatMarkdownMath(item.latex_solution)}</div>` : ''}
      ${(item.solution_images || []).map((rel) => {
        const imgUrl = resolveScanUrl(rel);
        return `<img src="${imgUrl}" data-lightbox="${imgUrl}" style="max-width:100%;margin-top:8px;border-radius:6px;background:#fff;padding:4px;border:1px solid var(--border);cursor:zoom-in;" />`;
      }).join('')}
      ${solCrops.map((src) => `
        <div class="mt-2">
          <div class="muted" style="font-size:12px;font-weight:600;">${escHtml(src.label)}</div>
          ${(src.images || []).map((imgUrl) => `<img src="${imgUrl}" data-lightbox="${imgUrl}" style="max-width:100%;margin-top:6px;border-radius:6px;background:#fff;cursor:zoom-in;" />`).join('')}
        </div>
      `).join('')}
      ${(!item.latex_solution && !(item.solution_images?.length) && !solCrops.length && !solLinks) ? '<div class="muted" style="font-size:13px;">No inline worked solution attached yet.</div>' : ''}
    `;
  };

  const getGradingTargetIds = () => (
    isStepBest6
      ? (chosenSet.size > 0 ? Array.from(chosenSet) : exam.questions.slice(0, 6).map((x) => x.id))
      : exam.questions.map((x) => x.id)
  );

  const computeLiveScoreSummary = () => {
    const targetIds = getGradingTargetIds();
    const vals = targetIds.map((qid) => Number(scores[qid] || 0));
    const total = isStepBest6
      ? vals.slice().sort((a, b) => b - a).slice(0, 6).reduce((a, b) => a + b, 0)
      : vals.reduce((a, b) => a + b, 0);
    const pct = maxMarks > 0 ? Math.round((total / maxMarks) * 1000) / 10 : 0;
    const roundedTotal = Math.round(total * 10) / 10;
    const grade = estimatePaperGrade(pct, exam.paper_type || 'alevel_maths', roundedTotal, isStepBest6);
    const markedCount = targetIds.filter((qid) => scoredSet.has(qid)).length;
    return {
      total: Math.round(total * 10) / 10,
      pct,
      grade,
      markedCount,
      targetCount: targetIds.length,
    };
  };

  const updateLiveBadgesInPlace = () => {
    const live = computeLiveScoreSummary();
    const chip = document.getElementById('te-live-chip');
    if (chip) chip.textContent = `Marked ${live.markedCount}/${live.targetCount} · ${live.total}/${maxMarks}`;
    const banner = document.getElementById('te-live-score-banner');
    if (banner) {
      banner.innerHTML = `<strong>Running Score: ${live.total} / ${maxMarks} marks (${live.pct}%)</strong> · Est. Grade: <span class="badge blue">${escHtml(live.grade)}</span> · ${live.markedCount} of ${live.targetCount} questions marked`;
    }
  };

  const pauseExamClock = () => {
    if (!paused) {
      accumulatedElapsedMs += Math.max(0, Date.now() - runStartedAt);
      paused = true;
    }
  };
  const resumeExamClock = () => {
    if (paused) {
      runStartedAt = Date.now();
      paused = false;
    }
  };
  const syncClockDisplay = () => {
    const elSec = getElapsedSec();
    const remSec = getRemainingSec();
    const disp = untimed ? fmtClock(elSec) : fmtClock(remSec);
    const clk = document.getElementById('te-clock');
    if (clk) clk.textContent = (untimed ? `Elapsed ${disp}` : disp) + (paused ? ' (Paused)' : '');
    const fsClk = document.getElementById('te-fs-clock');
    if (fsClk) fsClk.textContent = disp;
    const pBtn = document.getElementById('te-pause-btn');
    if (pBtn) pBtn.textContent = paused ? 'Resume' : 'Pause';
    const uBtn = document.getElementById('te-untimed-btn');
    if (uBtn) uBtn.textContent = untimed ? 'Untimed Mode' : 'Timed Mode';
  };

  const renderExam = () => {
    const q = exam.questions[currentIdx];
    const clockDisplay = untimed ? fmtClock(getElapsedSec()) : fmtClock(getRemainingSec());
    const activeScan = q ? getScanImg(q) : '';
    const curMode = q ? getDefaultMode(q) : 'latex';
    const hasBothModes = Boolean(q && activeScan && q.latex_question);
    const qMarks = q ? (q.marks || (isStepBest6 ? 20 : 8)) : 8;
    const hCount = q ? (q.hints || []).length : 0;
    const shownH = q ? (revealedHints[q.id] || 0) : 0;
    const gradingTargetIds = getGradingTargetIds();
    const live = computeLiveScoreSummary();
    const allSolsExpanded = gradingTargetIds.length > 0 && gradingTargetIds.every((id) => solOpen[id]);

    const renderBody = () => {
      if (!q) return '<div class="muted">No questions loaded.</div>';
      if (curMode === 'image' && activeScan) {
        const scans = (q.full_scan_images && q.full_scan_images.length) ? q.full_scan_images : (q.crop_images || []);
        const toUrl = (r) => resolveScanUrl(r);
        return `
          <div class="question-canvas" style="display:flex;flex-direction:column;gap:10px;">
            ${scans.map((r, i) => `<img src="${toUrl(r)}" class="question-crop-img" ${i === 0 ? 'id="te-main-img"' : `data-lightbox="${toUrl(r)}"`} style="cursor:zoom-in;" title="Click to enlarge" />`).join('')}
          </div>
        `;
      }
      const hasInlineDiag = (q.latex_question || '').includes('/api/diagrams/') || (q.latex_question || '').includes('data/diagrams/');
      const diags = hasInlineDiag ? '' : (q.diagram_images || []).map((rel) => {
        const dUrl = resolveScanUrl(rel.startsWith('diagrams/') ? rel : `diagrams/${rel}`);
        return `<img src="${dUrl}" data-lightbox="${dUrl}" style="max-width:100%;max-height:360px;background:#fff;padding:6px;border-radius:6px;cursor:zoom-in;" />`;
      }).join('');
      return `
        <div class="question-canvas latex-mode">
          <div class="math-prose">${formatMarkdownMath(q.latex_question || q.plain_text || '')}</div>
          ${diags ? `<div class="mt-2 flex wrap gap-2">${diags}</div>` : ''}
        </div>
      `;
    };

    const q75 = Math.round(qMarks * 0.75 * 2) / 2;
    const qHalf = Math.round(qMarks * 0.5 * 2) / 2;
    const qMarked = q ? scoredSet.has(q.id) : false;

    container.innerHTML = `
      <div id="te-fs-bar" style="display:none;">
        <div class="flex items-center gap-2 wrap">
          <strong>Q${currentIdx + 1} / ${exam.questions.length}</strong>
          <span class="badge blue">${escHtml(q?.title || '')}</span>
          <span class="badge">${qMarks} marks</span>
        </div>
        <div class="flex items-center gap-2">
          <button type="button" class="btn btn-sm" id="te-fs-formulas-btn" title="Formulas (M)">${ICONS.formula}</button>
          <button class="btn btn-sm" id="te-fs-prev" ${currentIdx <= 0 ? 'disabled' : ''}>← Prev</button>
          <button class="btn btn-sm" id="te-fs-next" ${currentIdx >= exam.questions.length - 1 ? 'disabled' : ''}>Next →</button>
          <span class="meta-chip" id="te-fs-clock" style="font-variant-numeric:tabular-nums;">${clockDisplay}</span>
          <button class="btn-primary btn-sm" id="te-fs-exit">Exit Full Screen (Esc)</button>
        </div>
      </div>

      <div class="card mb-2 flex items-center justify-between wrap gap-2" id="te-header-card">
        <div>
          <div style="font-weight:600;font-size:15.5px;">${escHtml(exam.title)}${exam.set_name ? ` (${escHtml(exam.set_name)})` : ''}</div>
          <div class="section-sub">
            ${exam.subtitle ? `${escHtml(exam.subtitle)} · ` : ''}${exam.questions.length} questions · ${maxMarks} marks${isStepBest6 ? ` · Picked ${chosenSet.size} / 6 (best 6 count)` : ''}
          </div>
        </div>
        <div class="flex items-center gap-2 wrap">
          <span class="badge ok" id="te-live-chip">Marked ${live.markedCount}/${live.targetCount} · ${live.total}/${maxMarks}</span>
          <span class="meta-chip" id="te-clock" style="font-weight:600;font-variant-numeric:tabular-nums;">${untimed ? `Elapsed ${clockDisplay}` : clockDisplay}${paused ? ' (Paused)' : ''}</span>
          <button class="btn btn-sm" id="te-pause-btn">${paused ? 'Resume' : 'Pause'}</button>
          <button class="btn btn-sm" id="te-untimed-btn">${untimed ? 'Untimed Mode' : 'Timed Mode'}</button>
          <button type="button" class="btn btn-sm" id="te-formulas-btn" title="Formula Sheet &amp; Grade Boundaries (M)">${ICONS.formula} Formulas</button>
          <button class="btn btn-sm" id="te-fs-btn">⛶ Full Screen</button>
          <button class="btn btn-sm" id="te-dl-pdf-btn">Download PDF</button>
          <button class="btn-primary btn-sm" id="te-finish-btn">${markingOpen ? 'Hide Marking Sheet' : 'Finish &amp; Mark'}</button>
        </div>
      </div>

      ${submittedResult ? `
        <div class="card mb-3" style="border-left:4px solid var(--ok);" id="te-graded-banner">
          <div class="flex items-center justify-between wrap gap-2">
            <div>
              <div style="font-weight:700;font-size:16px;">Paper Graded: ${submittedResult.total_score} / ${submittedResult.max_marks} (${submittedResult.percentage}%) — Grade ${escHtml(submittedResult.grade)}</div>
              <div class="muted mt-1">All marked questions and notes have been saved to Done &amp; Notes and your Wrong Bank.</div>
            </div>
            <div class="flex gap-2 wrap">
              <button type="button" class="btn btn-sm" id="te-goto-wrong-btn">Review Wrong Bank →</button>
              <button type="button" class="btn-primary btn-sm" id="te-goto-completed-btn">View Done &amp; Notes →</button>
            </div>
          </div>
        </div>
      ` : ''}

      <div class="grid-3" id="te-workspace-grid" style="grid-template-columns: 230px 1fr;">
        <div class="card" id="te-nav-sidebar" style="padding:14px;">
          <div class="flex items-center justify-between mb-2">
            <span style="font-weight:600;font-size:12.5px;">Questions</span>
            <span class="muted" style="font-size:12px;">${doneSet.size}/${exam.questions.length} done</span>
          </div>
          <div class="q-num-grid">
            ${exam.questions.map((item, idx) => {
              const isDone = doneSet.has(item.id);
              const isFlag = flaggedSet.has(item.id);
              const isPicked = chosenSet.has(item.id);
              const isScored = scoredSet.has(item.id);
              const qm = item.marks || (isStepBest6 ? 20 : 8);
              const cls = ['q-num-tile', idx === currentIdx ? 'active' : '', isDone ? 'done' : '', (isStepBest6 && isPicked) ? 'picked' : '', isFlag ? 'flagged' : ''].filter(Boolean).join(' ');
              const lbl = isScored ? `${idx + 1} (${scores[item.id]}/${qm})` : `${idx + 1}${isDone ? '✓' : ''}`;
              return `<button class="${cls}" data-qidx="${idx}" title="Q${idx + 1} (${qm}m)${isScored ? ` — Marked ${scores[item.id]}/${qm}` : ''}">${lbl}</button>`;
            }).join('')}
          </div>
          <div class="muted mt-3" style="font-size:11px;line-height:1.5;">
            Blue = Current · Green = Done/Marked${isStepBest6 ? ' · Bar = Picked' : ''} · Dot = Flagged
          </div>
        </div>

        <div class="card" id="te-question-stage">
          ${q ? `
            <div class="flex items-center justify-between wrap gap-2 mb-2">
              <div class="flex items-center gap-2 wrap">
                <span class="badge blue">Q${currentIdx + 1} of ${exam.questions.length}</span>
                <span class="badge">${escHtml(q.board || '')} · ${escHtml(q.module || '')}</span>
                ${spoilerSafe ? '' : `<span class="badge">${escHtml(q.topic_info?.name || q.topic)}</span>`}
                <span class="badge ok">${qMarks} marks</span>
              </div>
              <div class="flex items-center gap-2 wrap">
                <button class="btn btn-sm" id="te-prev-q" ${currentIdx <= 0 ? 'disabled' : ''}>← Prev</button>
                <button class="btn btn-sm" id="te-next-q" ${currentIdx >= exam.questions.length - 1 ? 'disabled' : ''}>Next →</button>
                <button class="btn btn-sm ${doneSet.has(q.id) ? 'btn-primary' : ''}" id="te-done-btn">${doneSet.has(q.id) ? '✓ Done' : 'Mark Done'}</button>
                <button class="btn btn-sm" id="te-flag-btn">${flaggedSet.has(q.id) ? '⚑ Flagged' : 'Flag'}</button>
                <button class="btn btn-sm" id="te-report-btn" title="Report bad scan or wrong question">${ICONS.flag} Report</button>
                <button class="btn btn-sm" id="te-copy-q-btn" title="Copy PNG screenshot of question">${ICONS.copy} Copy</button>
                ${hasBothModes ? `<button class="btn btn-sm" id="te-toggle-mode">${curMode === 'image' ? 'View Modern Font' : 'View Original Scan'}</button>` : ''}
              </div>
            </div>
            <div style="font-weight:600;font-size:14.5px;margin-bottom:8px;">${escHtml(q.title)}</div>
            ${isStepBest6 ? `
              <div class="mb-2">
                <label class="flex items-center gap-2" style="font-size:13px;font-weight:600;cursor:pointer;">
                  <input type="checkbox" id="te-pick-q" ${chosenSet.has(q.id) ? 'checked' : ''} />
                  Include in my 6 attempted STEP questions
                </label>
              </div>
            ` : ''}

            ${renderBody()}

            <div class="mt-3 flex items-center justify-between wrap gap-2" style="padding-top:10px;border-top:1px solid var(--border);">
              <div class="flex items-center gap-2 wrap">
                <button type="button" class="${inlineMarkOpen[q.id] ? 'btn btn-sm' : 'btn-primary btn-sm'}" id="te-inline-mark-btn">
                  ${inlineMarkOpen[q.id]
                    ? 'Hide Solution &amp; Marking'
                    : (qMarked ? `✓ Marked ${scores[q.id]}/${qMarks} — View / Edit` : `✓ Check Solution &amp; Mark Q${currentIdx + 1} Now`)}
                </button>
                ${qMarked ? `<span class="badge ok">Awarded: ${scores[q.id]} / ${qMarks}</span>` : ''}
              </div>
              ${hCount > 0 ? `
                <button class="btn btn-sm" id="te-hint-btn" ${shownH >= hCount ? 'disabled' : ''}>
                  ${shownH === 0 ? `Reveal Hint (1/${hCount})` : (shownH < hCount ? `Next Hint (${shownH}/${hCount})` : `All ${hCount} Hints Shown`)}
                </button>
              ` : ''}
            </div>

            ${(hCount > 0 && shownH > 0) ? `
              <div class="mt-2 card" style="padding:10px 14px;background:var(--surface-subtle);">
                ${q.hints.slice(0, shownH).map((ht, hi) => `<div style="font-size:13px;margin-bottom:4px;"><strong>Hint ${hi + 1}:</strong> ${formatMarkdownMath(ht)}</div>`).join('')}
              </div>
            ` : ''}

            ${inlineMarkOpen[q.id] ? `
              <div class="mt-3 card" id="te-inline-mark-panel" style="padding:14px 16px;background:var(--surface-subtle);border:1px solid var(--border);">
                <div class="flex items-center justify-between wrap gap-2 pb-2" style="border-bottom:1px solid var(--border);margin-bottom:10px;">
                  <div class="flex items-center gap-2 wrap">
                    <label style="font-size:12.5px;font-weight:700;">Mark Q${currentIdx + 1} (/${qMarks}):</label>
                    <input type="number" id="te-inline-score-inp" min="0" max="${qMarks}" step="0.5" value="${qMarked ? scores[q.id] : ''}" placeholder="0–${qMarks}" style="width:82px;" />
                    <button type="button" class="btn-ghost btn-sm" data-inline-quick="${qMarks}">Full (${qMarks})</button>
                    <button type="button" class="btn-ghost btn-sm" data-inline-quick="${q75}">75% (${q75})</button>
                    <button type="button" class="btn-ghost btn-sm" data-inline-quick="${qHalf}">Half (${qHalf})</button>
                    <button type="button" class="btn-ghost btn-sm" data-inline-quick="0">0</button>
                  </div>
                  <button type="button" class="btn-primary btn-sm" id="te-inline-save-next">
                    ${currentIdx < exam.questions.length - 1 ? 'Save &amp; Next Question →' : 'Finish &amp; Mark Whole Paper →'}
                  </button>
                </div>
                <div style="font-weight:600;font-size:13px;margin-bottom:6px;">Worked Solution / Mark Scheme</div>
                ${renderSolutionMarkup(q)}
              </div>
            ` : ''}

            <div class="mt-3">
              <label style="font-size:12.5px;font-weight:600;">Working Notes / Key Ideas (saved on submit)</label>
              <textarea id="te-q-note" rows="2" placeholder="Jot down key substitutions, answer values, or steps..." style="width:100%;margin-top:4px;">${escHtml(notes[q.id] || q.user_note || '')}</textarea>
            </div>
          ` : ''}
        </div>
      </div>

      ${markingOpen ? `
        <div class="card mt-3" id="te-grading-panel">
          <div class="flex items-center justify-between wrap gap-2">
            <div>
              <div style="font-weight:700;font-size:16px;">Immediate Self-Marking &amp; Worked Solutions (${isStepBest6 ? 'Best 6 out of 120' : `Out of ${maxMarks} marks`})</div>
              <div class="mt-1" id="te-live-score-banner" style="font-size:13.5px;">
                <strong>Running Score: ${live.total} / ${maxMarks} marks (${live.pct}%)</strong> · Est. Grade: <span class="badge blue">${escHtml(live.grade)}</span> · ${live.markedCount} of ${live.targetCount} questions marked
              </div>
            </div>
            <div class="flex items-center gap-2 wrap">
              <button type="button" class="btn btn-sm" id="te-toggle-all-sols">${allSolsExpanded ? 'Collapse All Solutions' : 'Expand All Solutions'}</button>
              <button type="button" class="btn btn-sm" id="te-fill-full-btn">Mark Unmarked Full</button>
              <button type="button" class="btn-primary" id="te-submit-scores-btn">Submit Paper &amp; Save Progress</button>
            </div>
          </div>

          <div class="mt-3" style="display:flex;flex-direction:column;gap:12px;">
            ${gradingTargetIds.map((qid, rowNum) => {
              const item = exam.questions.find((x) => x.id === qid);
              if (!item) return '';
              const itemMax = item.marks || (isStepBest6 ? 20 : 8);
              const item75 = Math.round(itemMax * 0.75 * 2) / 2;
              const itemHalf = Math.round(itemMax * 0.5 * 2) / 2;
              const isScored = scoredSet.has(qid);
              const curScore = isScored ? scores[qid] : '';
              const isSolShown = Boolean(solOpen[qid]);
              return `
                <div class="card" style="padding:14px;">
                  <div class="flex items-center justify-between wrap gap-2">
                    <div>
                      <div style="font-weight:600;">
                        ${rowNum + 1}. ${escHtml(item.title)}
                        <span class="badge">${itemMax} marks</span>
                        ${isScored ? `<span class="badge ok">${scores[qid]}/${itemMax}</span>` : '<span class="badge warn">Unmarked</span>'}
                      </div>
                      <div class="muted" style="font-size:12px;">${escHtml(item.topic_info?.name || item.topic)}</div>
                    </div>
                    <div class="flex items-center gap-2 wrap">
                      <label style="font-size:12.5px;font-weight:600;">Marks (/${itemMax}):</label>
                      <input type="number" min="0" max="${itemMax}" step="0.5" value="${curScore}" placeholder="0" data-score-qid="${escHtml(qid)}" style="width:74px;" />
                      <button type="button" class="btn-ghost btn-sm" data-quick-score="${escHtml(qid)}:${itemMax}">Full</button>
                      <button type="button" class="btn-ghost btn-sm" data-quick-score="${escHtml(qid)}:${item75}">75%</button>
                      <button type="button" class="btn-ghost btn-sm" data-quick-score="${escHtml(qid)}:${itemHalf}">Half</button>
                      <button type="button" class="btn-ghost btn-sm" data-quick-score="${escHtml(qid)}:0">0</button>
                      <button type="button" class="btn btn-sm" data-sol-qid="${escHtml(qid)}">${isSolShown ? 'Hide Solution' : 'Show Solution'}</button>
                    </div>
                  </div>
                  ${isSolShown ? `
                    <div class="mt-2" style="padding:12px 14px;border-radius:8px;background:var(--surface-subtle);border:1px solid var(--border);">
                      ${renderSolutionMarkup(item)}
                    </div>
                  ` : ''}
                </div>
              `;
            }).join('')}
          </div>
        </div>
      ` : ''}
    `;

    renderMathIn(container);

    container.querySelector('#te-main-img')?.addEventListener('click', (e) => openImageLightbox(e.target.src, q?.title || 'Question Scan'));
    container.querySelectorAll('[data-lightbox]').forEach((img) => {
      img.addEventListener('click', () => openImageLightbox(img.dataset.lightbox, 'Solution / Diagram'));
    });

    container.querySelector('#te-goto-wrong-btn')?.addEventListener('click', () => navigate('sunday'));
    container.querySelector('#te-goto-completed-btn')?.addEventListener('click', () => navigate('completed'));

    container.querySelectorAll('[data-qidx]').forEach((b) => {
      b.addEventListener('click', () => { currentIdx = Number(b.dataset.qidx); renderExam(); });
    });
    const goPrev = () => { if (currentIdx > 0) { currentIdx -= 1; renderExam(); } };
    const goNext = () => { if (currentIdx < exam.questions.length - 1) { currentIdx += 1; renderExam(); } };
    container.querySelector('#te-prev-q')?.addEventListener('click', goPrev);
    container.querySelector('#te-next-q')?.addEventListener('click', goNext);
    container.querySelector('#te-fs-prev')?.addEventListener('click', goPrev);
    container.querySelector('#te-fs-next')?.addEventListener('click', goNext);

    container.querySelector('#te-pause-btn')?.addEventListener('click', () => {
      if (paused) resumeExamClock();
      else pauseExamClock();
      syncClockDisplay();
    });
    container.querySelector('#te-untimed-btn')?.addEventListener('click', () => {
      untimed = !untimed;
      syncClockDisplay();
    });
    container.querySelector('#te-fs-btn')?.addEventListener('click', () => setFullscreen(true));
    container.querySelector('#te-fs-exit')?.addEventListener('click', () => setFullscreen(false));

    container.querySelector('#te-done-btn')?.addEventListener('click', () => {
      if (!q) return;
      if (doneSet.has(q.id)) doneSet.delete(q.id);
      else doneSet.add(q.id);
      renderExam();
    });
    container.querySelector('#te-flag-btn')?.addEventListener('click', () => {
      if (!q) return;
      if (flaggedSet.has(q.id)) flaggedSet.delete(q.id);
      else flaggedSet.add(q.id);
      renderExam();
    });
    container.querySelector('#te-toggle-mode')?.addEventListener('click', () => {
      if (!q) return;
      viewModes[q.id] = curMode === 'image' ? 'latex' : 'image';
      renderExam();
    });
    container.querySelector('#te-hint-btn')?.addEventListener('click', () => {
      if (!q) return;
      revealedHints[q.id] = Math.min(hCount, (revealedHints[q.id] || 0) + 1);
      renderExam();
    });
    container.querySelector('#te-copy-q-btn')?.addEventListener('click', () => {
      if (q) copyQuestionScreenshot(q, { mode: curMode });
    });
    container.querySelector('#te-report-btn')?.addEventListener('click', () => {
      if (q) openReportQuestionModal(q, { viewMode: curMode === 'image' ? 'image' : 'modern_latex' });
    });

    // Immediate Inline Per-Question Mark & Solution Check
    container.querySelector('#te-inline-mark-btn')?.addEventListener('click', async () => {
      if (!q) return;
      inlineMarkOpen[q.id] = !inlineMarkOpen[q.id];
      if (inlineMarkOpen[q.id] && !solCropsCache[q.id]) {
        await fetchSolCropsIfNeeded(q.id);
      }
      renderExam();
    });

    container.querySelector('#te-inline-score-inp')?.addEventListener('input', (e) => {
      if (!q) return;
      const raw = e.target.value;
      if (raw === '') {
        delete scores[q.id];
        scoredSet.delete(q.id);
      } else {
        const val = Math.max(0, Math.min(qMarks, Number(raw)));
        scores[q.id] = val;
        scoredSet.add(q.id);
        doneSet.add(q.id);
      }
      updateLiveBadgesInPlace();
    });

    container.querySelectorAll('[data-inline-quick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!q) return;
        scores[q.id] = Number(btn.dataset.inlineQuick);
        scoredSet.add(q.id);
        doneSet.add(q.id);
        renderExam();
      });
    });

    container.querySelector('#te-inline-save-next')?.addEventListener('click', async () => {
      if (q) {
        const inp = container.querySelector('#te-inline-score-inp');
        if (inp && inp.value !== '') {
          scores[q.id] = Math.max(0, Math.min(qMarks, Number(inp.value)));
          scoredSet.add(q.id);
        } else if (!scoredSet.has(q.id)) {
          scores[q.id] = qMarks;
          scoredSet.add(q.id);
        }
        doneSet.add(q.id);
      }
      if (currentIdx < exam.questions.length - 1) {
        currentIdx += 1;
        renderExam();
      } else {
        markingOpen = true;
        pauseExamClock();
        const targetIds = getGradingTargetIds();
        await Promise.all(targetIds.map(async (id) => {
          solOpen[id] = true;
          await fetchSolCropsIfNeeded(id);
        }));
        renderExam();
        container.querySelector('#te-grading-panel')?.scrollIntoView({ behavior: 'smooth' });
      }
    });

    let noteAutoSaveTimer = null;
    container.querySelector('#te-q-note')?.addEventListener('input', (e) => {
      if (!q) return;
      const val = e.target.value;
      notes[q.id] = val;
      clearTimeout(noteAutoSaveTimer);
      const qidNow = q.id;
      noteAutoSaveTimer = setTimeout(() => {
        api(`/api/questions/${encodeURIComponent(qidNow)}/note`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ key_idea: val }),
        }).catch(() => {});
      }, 700);
    });

    container.querySelector('#te-formulas-btn')?.addEventListener('click', () => toggleReferenceDrawer('formulas'));
    container.querySelector('#te-fs-formulas-btn')?.addEventListener('click', () => toggleReferenceDrawer('formulas'));
    container.querySelector('#te-pick-q')?.addEventListener('change', (e) => {
      if (!q) return;
      if (e.target.checked) {
        if (chosenSet.size >= 6) toast('You can pick up to 6 STEP questions (uncheck another first).');
        chosenSet.add(q.id);
      } else {
        chosenSet.delete(q.id);
      }
      renderExam();
    });

    container.querySelector('#te-dl-pdf-btn')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      const orig = btn.textContent;
      btn.disabled = true;
      btn.textContent = 'Generating PDF...';
      try {
        const res = await fetch('/api/pdf/generate-paper', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            paper_type: exam.paper_type || 'alevel_maths',
            question_ids: exam.questions.map((x) => x.id),
            title: exam.title,
            subtitle: exam.subtitle || 'kmaths Papers',
            set_name: exam.set_name || 'Set A',
            duration_label: exam.duration_label || '2 hours',
            include_solutions: true,
            working_space: exam.paper_type === 'alevel_maths' || exam.paper_type === 'alevel_fm',
          }),
        });
        if (!res.ok) throw new Error('Failed to download paper PDF.');
        const blob = await res.blob();
        if (!blob || blob.size < 100) throw new Error('Generated PDF was empty.');
        downloadBlobFile(blob, `${(exam.title || 'kmaths_paper').toLowerCase().replace(/[^a-z0-9]+/g, '_')}.pdf`);
        toast('Paper PDF downloaded.');
      } catch (err) {
        toast(err?.message || 'Failed to download paper PDF.');
      } finally {
        btn.disabled = false;
        btn.textContent = orig;
      }
    });

    container.querySelector('#te-finish-btn')?.addEventListener('click', async () => {
      markingOpen = !markingOpen;
      if (markingOpen) {
        pauseExamClock();
        const targetIds = getGradingTargetIds();
        await Promise.all(targetIds.map(async (qid) => {
          solOpen[qid] = true;
          await fetchSolCropsIfNeeded(qid);
        }));
      }
      renderExam();
      if (markingOpen) {
        container.querySelector('#te-grading-panel')?.scrollIntoView({ behavior: 'smooth' });
      }
    });

    container.querySelector('#te-toggle-all-sols')?.addEventListener('click', async () => {
      const targetIds = getGradingTargetIds();
      const nextVal = !allSolsExpanded;
      await Promise.all(targetIds.map(async (qid) => {
        solOpen[qid] = nextVal;
        if (nextVal) await fetchSolCropsIfNeeded(qid);
      }));
      renderExam();
    });

    container.querySelector('#te-fill-full-btn')?.addEventListener('click', () => {
      const targetIds = getGradingTargetIds();
      for (const qid of targetIds) {
        if (!scoredSet.has(qid)) {
          const item = exam.questions.find((x) => x.id === qid);
          scores[qid] = item ? (item.marks || (isStepBest6 ? 20 : 8)) : 8;
          scoredSet.add(qid);
          doneSet.add(qid);
        }
      }
      renderExam();
    });

    container.querySelectorAll('[data-score-qid]').forEach((inp) => {
      inp.addEventListener('input', () => {
        const qid = inp.dataset.scoreQid;
        if (inp.value === '') {
          delete scores[qid];
          scoredSet.delete(qid);
        } else {
          scores[qid] = Number(inp.value || 0);
          scoredSet.add(qid);
          doneSet.add(qid);
        }
        updateLiveBadgesInPlace();
      });
    });

    container.querySelectorAll('[data-quick-score]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [qid, valStr] = btn.dataset.quickScore.split(':');
        scores[qid] = Number(valStr);
        scoredSet.add(qid);
        doneSet.add(qid);
        renderExam();
      });
    });

    container.querySelectorAll('[data-sol-qid]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const qid = btn.dataset.solQid;
        solOpen[qid] = !solOpen[qid];
        if (solOpen[qid] && !solCropsCache[qid]) {
          await fetchSolCropsIfNeeded(qid);
        }
        renderExam();
      });
    });

    container.querySelector('#te-submit-scores-btn')?.addEventListener('click', async () => {
      const finalScores = {};
      container.querySelectorAll('[data-score-qid]').forEach((inp) => {
        finalScores[inp.dataset.scoreQid] = Number(inp.value || 0);
      });
      submittedResult = await api('/api/timed-exam/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          exam_id: exam.exam_id,
          selected_q_ids: Object.keys(finalScores),
          scores: finalScores,
          notes,
          duration_sec: getElapsedSec(),
          paper_type: exam.paper_type,
          max_marks: maxMarks,
        }),
      });
      await refreshBootstrap();
      toast(`Saved! Score: ${submittedResult.total_score}/${submittedResult.max_marks} (${submittedResult.percentage}% · Grade ${submittedResult.grade})`);
      renderExam();
      container.querySelector('#te-graded-banner')?.scrollIntoView({ behavior: 'smooth' });
    });
  };

  renderExam();
  const tickExamClock = () => {
    if (!document.getElementById('te-clock')) {
      clearInterval(examTimer);
      setFullscreen(false);
      if (fsKeyHandler) {
        document.removeEventListener('keydown', fsKeyHandler);
        fsKeyHandler = null;
      }
      if (examVisHandler) {
        document.removeEventListener('visibilitychange', examVisHandler);
        examVisHandler = null;
      }
      return;
    }
    if (!paused && !untimed && getRemainingSec() <= 0 && !timeUpNotified) {
      timeUpNotified = true;
      pauseExamClock();
      toast('Time is up! Click Finish & Mark whenever you are ready.');
    }
    syncClockDisplay();
  };
  examTimer = setInterval(tickExamClock, 500);
  examVisHandler = tickExamClock;
  document.addEventListener('visibilitychange', examVisHandler);
}
