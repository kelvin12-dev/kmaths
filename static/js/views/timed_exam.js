import { api, escHtml, formatMarkdownMath, navigate, notifyActiveBoardQuestion, openImageLightbox, refreshBootstrap, renderMathIn, toast, trackLabel } from '../app.js';

let examTimer = null;
let fsKeyHandler = null;

function fmtClock(s) {
  const secVal = Math.max(0, Math.floor(s));
  const h = Math.floor(secVal / 3600);
  const m = Math.floor((secVal % 3600) / 60);
  const sec = secVal % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

export async function renderTimedExamView(container, params = {}) {
  if (examTimer) clearInterval(examTimer);
  if (fsKeyHandler) {
    document.removeEventListener('keydown', fsKeyHandler);
    fsKeyHandler = null;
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
            <div class="section-sub mt-1">Sit any custom multi-topic kmaths paper, A-Level Maths/FM paper, worksheet, or past STEP mock right on the website — timed or untimed, with inline worked solutions &amp; auto-marking.</div>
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
  let remainingSec = Number(exam.duration_sec || (isStepBest6 ? 3 * 3600 : 5400));
  let elapsedSec = 0;
  let paused = false;
  let untimed = Boolean(exam.untimed);
  let currentIdx = 0;
  const doneSet = new Set();
  const flaggedSet = new Set();
  const chosenSet = new Set();
  const viewModes = {};
  const revealedHints = {};
  const notes = {};
  const scores = {};
  const solOpen = {};
  const solCropsCache = {};
  let markingOpen = false;
  let submittedResult = null;
  let fsActive = false;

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

  const renderExam = () => {
    const q = exam.questions[currentIdx];
    if (q) notifyActiveBoardQuestion(q.id);
    const clockDisplay = untimed ? fmtClock(elapsedSec) : fmtClock(remainingSec);
    const activeScan = q ? getScanImg(q) : '';
    const curMode = q ? getDefaultMode(q) : 'latex';
    const hasBothModes = Boolean(q && activeScan && q.latex_question);
    const qMarks = q ? (q.marks || (isStepBest6 ? 20 : 8)) : 8;
    const hCount = q ? (q.hints || []).length : 0;
    const shownH = q ? (revealedHints[q.id] || 0) : 0;

    const renderBody = () => {
      if (!q) return '<div class="muted">No questions loaded.</div>';
      if (curMode === 'image' && activeScan) {
        const scans = (q.full_scan_images && q.full_scan_images.length) ? q.full_scan_images : (q.crop_images || []);
        const toUrl = (r) => (r.startsWith('diagrams/') ? `/api/diagrams/${r.slice(9)}` : `/api/crops/${r.replace(/^crops\//, '')}`);
        return `
          <div class="question-canvas" style="display:flex;flex-direction:column;gap:10px;">
            ${scans.map((r, i) => `<img src="${toUrl(r)}" class="question-crop-img" ${i === 0 ? 'id="te-main-img"' : `data-lightbox="${toUrl(r)}"`} style="cursor:zoom-in;" title="Click to enlarge" />`).join('')}
          </div>
        `;
      }
      const hasInlineDiag = (q.latex_question || '').includes('/api/diagrams/') || (q.latex_question || '').includes('data/diagrams/');
      const diags = hasInlineDiag ? '' : (q.diagram_images || []).map((rel) => {
        const fname = rel.replace(/^diagrams\//, '');
        return `<img src="/api/diagrams/${fname}" data-lightbox="/api/diagrams/${fname}" style="max-width:100%;max-height:360px;background:#fff;padding:6px;border-radius:6px;cursor:zoom-in;" />`;
      }).join('');
      return `
        <div class="question-canvas latex-mode">
          <div class="math-prose">${formatMarkdownMath(q.latex_question || q.plain_text || '')}</div>
          ${diags ? `<div class="mt-2 flex wrap gap-2">${diags}</div>` : ''}
        </div>
      `;
    };

    const gradingTargetIds = isStepBest6
      ? (chosenSet.size > 0 ? Array.from(chosenSet) : exam.questions.slice(0, 6).map((x) => x.id))
      : exam.questions.map((x) => x.id);

    container.innerHTML = `
      <div id="te-fs-bar" style="display:none;">
        <div class="flex items-center gap-2 wrap">
          <strong>Q${currentIdx + 1} / ${exam.questions.length}</strong>
          <span class="badge blue">${escHtml(q?.title || '')}</span>
          <span class="badge">${qMarks} marks</span>
        </div>
        <div class="flex items-center gap-2">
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
          <span class="meta-chip" id="te-clock" style="font-weight:600;font-variant-numeric:tabular-nums;">${untimed ? `Elapsed ${clockDisplay}` : clockDisplay}${paused ? ' (Paused)' : ''}</span>
          <button class="btn btn-sm" id="te-pause-btn">${paused ? 'Resume' : 'Pause'}</button>
          <button class="btn btn-sm" id="te-untimed-btn">${untimed ? 'Untimed Mode' : 'Timed Mode'}</button>
          <button class="btn btn-sm" id="te-fs-btn">⛶ Full Screen</button>
          <button class="btn btn-sm" id="te-dl-pdf-btn">Download PDF</button>
          <button class="btn-primary btn-sm" id="te-finish-btn">${markingOpen ? 'Hide Marking Sheet' : 'Finish &amp; Mark'}</button>
        </div>
      </div>

      ${submittedResult ? `
        <div class="card mb-3" style="border-left:4px solid var(--ok);">
          <div style="font-weight:600;font-size:16px;">Paper Graded: ${submittedResult.total_score} / ${submittedResult.max_marks} (${submittedResult.percentage}%) — Grade ${escHtml(submittedResult.grade)}</div>
          <div class="muted mt-1">All marked questions and scratchpad notes have been saved to Done &amp; Notes and your Wrong Bank.</div>
        </div>
      ` : ''}

      <div class="grid-3" id="te-workspace-grid" style="grid-template-columns: 240px 1fr;">
        <div class="card" id="te-nav-sidebar" style="padding:12px;">
          <div style="font-weight:600;font-size:12.5px;margin-bottom:8px;">Questions (${doneSet.size}/${exam.questions.length} done)</div>
          <div style="display:flex;flex-direction:column;gap:4px;max-height:66vh;overflow-y:auto;">
            ${exam.questions.map((item, idx) => {
              const m = item.marks || (isStepBest6 ? 20 : 8);
              const isDone = doneSet.has(item.id);
              const isFlag = flaggedSet.has(item.id);
              const isPicked = chosenSet.has(item.id);
              return `
                <button class="nav-item ${idx === currentIdx ? 'active' : ''}" data-qidx="${idx}" style="padding:7px 9px;justify-content:space-between;">
                  <span>Q${idx + 1} · ${m}m ${isDone ? '✓' : ''} ${isFlag ? '⚑' : ''}</span>
                  ${isStepBest6 && isPicked ? '<span class="nav-pill">Picked</span>' : `<span class="muted" style="font-size:11px;">${escHtml((item.board || '').slice(0, 8))}</span>`}
                </button>
              `;
            }).join('')}
          </div>
        </div>

        <div class="card" id="te-question-stage">
          ${q ? `
            <div class="flex items-center justify-between wrap gap-2 mb-2">
              <div class="flex items-center gap-2 wrap">
                <span class="badge blue">Q${currentIdx + 1} of ${exam.questions.length}</span>
                <span class="badge">${escHtml(q.board || '')} · ${escHtml(q.module || '')}</span>
                <span class="badge">${escHtml(q.topic_info?.name || q.topic)}</span>
                <span class="badge ok">${qMarks} marks</span>
              </div>
              <div class="flex items-center gap-2 wrap">
                <button class="btn btn-sm" id="te-prev-q" ${currentIdx <= 0 ? 'disabled' : ''}>← Prev</button>
                <button class="btn btn-sm" id="te-next-q" ${currentIdx >= exam.questions.length - 1 ? 'disabled' : ''}>Next →</button>
                <button class="btn btn-sm ${doneSet.has(q.id) ? 'btn-primary' : ''}" id="te-done-btn">${doneSet.has(q.id) ? '✓ Done' : 'Mark Done'}</button>
                <button class="btn btn-sm" id="te-flag-btn">${flaggedSet.has(q.id) ? '⚑ Flagged' : 'Flag'}</button>
                <a class="btn btn-sm" href="/board?qid=${encodeURIComponent(q.id)}" target="_blank" style="text-decoration:none;">✏️ Board ↗</a>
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

            ${hCount > 0 ? `
              <div class="mt-3">
                <button class="btn btn-sm" id="te-hint-btn" ${shownH >= hCount ? 'disabled' : ''}>
                  ${shownH === 0 ? `Reveal Hint (1/${hCount})` : (shownH < hCount ? `Next Hint (${shownH}/${hCount})` : `All ${hCount} Hints Shown`)}
                </button>
                ${shownH > 0 ? `
                  <div class="mt-2 card" style="padding:10px 14px;background:var(--surface-subtle);">
                    ${q.hints.slice(0, shownH).map((ht, hi) => `<div style="font-size:13px;margin-bottom:4px;"><strong>Hint ${hi + 1}:</strong> ${formatMarkdownMath(ht)}</div>`).join('')}
                  </div>
                ` : ''}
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
              <div style="font-weight:600;font-size:15.5px;">Self-Marking &amp; Worked Solutions (${isStepBest6 ? 'Best 6 out of 120' : `Out of ${maxMarks} marks`})</div>
              <div class="section-sub">Open each worked solution below, award your marks, then save to your progress &amp; wrong bank.</div>
            </div>
            <button class="btn-primary" id="te-submit-scores-btn">Submit Paper &amp; Save Progress</button>
          </div>

          <div class="mt-3" style="display:flex;flex-direction:column;gap:12px;">
            ${gradingTargetIds.map((qid, rowNum) => {
              const item = exam.questions.find((x) => x.id === qid);
              if (!item) return '';
              const itemMax = item.marks || (isStepBest6 ? 20 : 8);
              const curScore = scores[qid] ?? Math.round(itemMax / 2);
              const isSolShown = Boolean(solOpen[qid]);
              const solCrops = solCropsCache[qid] || [];
              const solLinks = (item.solution_pdfs || []).map((sp) => `<a class="btn-ghost btn-sm" href="/api/source-pdf?rel=${encodeURIComponent(sp.pdf_rel)}" target="_blank">${escHtml(sp.label)} ↗</a>`).join('');
              return `
                <div class="card" style="padding:14px;">
                  <div class="flex items-center justify-between wrap gap-2">
                    <div>
                      <div style="font-weight:600;">${rowNum + 1}. ${escHtml(item.title)} <span class="badge">${itemMax} marks</span></div>
                      <div class="muted" style="font-size:12px;">${escHtml(item.topic_info?.name || item.topic)}</div>
                    </div>
                    <div class="flex items-center gap-2 wrap">
                      <label style="font-size:12.5px;font-weight:600;">Marks (/${itemMax}):</label>
                      <input type="number" min="0" max="${itemMax}" step="0.5" value="${curScore}" data-score-qid="${escHtml(qid)}" style="width:74px;" />
                      <button class="btn-ghost btn-sm" data-quick-score="${escHtml(qid)}:${itemMax}">Full</button>
                      <button class="btn-ghost btn-sm" data-quick-score="${escHtml(qid)}:${Math.round(itemMax / 2)}">Half</button>
                      <button class="btn-ghost btn-sm" data-quick-score="${escHtml(qid)}:0">0</button>
                      <button class="btn btn-sm" data-sol-qid="${escHtml(qid)}">${isSolShown ? 'Hide Solution' : 'Show Worked Solution'}</button>
                      ${solLinks}
                    </div>
                  </div>
                  ${isSolShown ? `
                    <div class="mt-2" style="padding:12px 14px;border-radius:8px;background:var(--surface-subtle);border:1px solid var(--border);">
                      ${item.latex_solution ? `<div class="math-prose">${formatMarkdownMath(item.latex_solution)}</div>` : '<div class="muted" style="font-size:13px;">No inline LaTeX solution for this item — check official mark scheme images/PDFs below.</div>'}
                      ${solCrops.map((src) => `
                        <div class="mt-2">
                          <div class="muted" style="font-size:12px;font-weight:600;">${escHtml(src.label)}</div>
                          ${(src.images || []).map((imgUrl) => `<img src="${imgUrl}" data-lightbox="${imgUrl}" style="max-width:100%;margin-top:6px;border-radius:6px;background:#fff;cursor:zoom-in;" />`).join('')}
                        </div>
                      `).join('')}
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

    container.querySelectorAll('[data-qidx]').forEach((b) => {
      b.addEventListener('click', () => { currentIdx = Number(b.dataset.qidx); renderExam(); });
    });
    const goPrev = () => { if (currentIdx > 0) { currentIdx -= 1; renderExam(); } };
    const goNext = () => { if (currentIdx < exam.questions.length - 1) { currentIdx += 1; renderExam(); } };
    container.querySelector('#te-prev-q')?.addEventListener('click', goPrev);
    container.querySelector('#te-next-q')?.addEventListener('click', goNext);
    container.querySelector('#te-fs-prev')?.addEventListener('click', goPrev);
    container.querySelector('#te-fs-next')?.addEventListener('click', goNext);

    container.querySelector('#te-pause-btn')?.addEventListener('click', () => { paused = !paused; renderExam(); });
    container.querySelector('#te-untimed-btn')?.addEventListener('click', () => { untimed = !untimed; renderExam(); });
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
    container.querySelector('#te-q-note')?.addEventListener('input', (e) => {
      if (q) notes[q.id] = e.target.value;
    });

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

    container.querySelector('#te-dl-pdf-btn')?.addEventListener('click', async () => {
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
      if (!res.ok) { toast('Failed to download paper PDF.'); return; }
      const ctype = res.headers.get('content-type') || '';
      if (ctype.includes('text/html')) {
        toast('Opened offline printable sheet — use Print → Save as PDF.');
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${(exam.title || 'kmaths_paper').toLowerCase().replace(/[^a-z0-9]+/g, '_')}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
      toast('Paper PDF downloaded.');
    });

    container.querySelector('#te-finish-btn')?.addEventListener('click', () => {
      markingOpen = !markingOpen;
      if (markingOpen) paused = true;
      renderExam();
      if (markingOpen) {
        container.querySelector('#te-grading-panel')?.scrollIntoView({ behavior: 'smooth' });
      }
    });

    container.querySelectorAll('[data-score-qid]').forEach((inp) => {
      inp.addEventListener('input', () => {
        scores[inp.dataset.scoreQid] = Number(inp.value || 0);
      });
    });

    container.querySelectorAll('[data-quick-score]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [qid, valStr] = btn.dataset.quickScore.split(':');
        scores[qid] = Number(valStr);
        renderExam();
      });
    });

    container.querySelectorAll('[data-sol-qid]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const qid = btn.dataset.solQid;
        solOpen[qid] = !solOpen[qid];
        if (solOpen[qid] && !solCropsCache[qid]) {
          try {
            const cropRes = await api(`/api/solution-crops/${encodeURIComponent(qid)}`);
            solCropsCache[qid] = cropRes.sources || [];
          } catch (_) {
            solCropsCache[qid] = [];
          }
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
          duration_sec: elapsedSec,
          paper_type: exam.paper_type,
          max_marks: maxMarks,
        }),
      });
      await refreshBootstrap();
      toast(`Saved! Score: ${submittedResult.total_score}/${submittedResult.max_marks} (${submittedResult.percentage}% · Grade ${submittedResult.grade})`);
      renderExam();
    });
  };

  renderExam();
  examTimer = setInterval(() => {
    if (!document.getElementById('te-clock')) {
      clearInterval(examTimer);
      setFullscreen(false);
      if (fsKeyHandler) {
        document.removeEventListener('keydown', fsKeyHandler);
        fsKeyHandler = null;
      }
      return;
    }
    if (paused) return;
    if (!untimed && remainingSec > 0) remainingSec -= 1;
    elapsedSec += 1;
    const disp = untimed ? fmtClock(elapsedSec) : fmtClock(remainingSec);
    const clk = document.getElementById('te-clock');
    if (clk) clk.textContent = untimed ? `Elapsed ${disp}` : disp;
    const fsClk = document.getElementById('te-fs-clock');
    if (fsClk) fsClk.textContent = disp;
  }, 1000);
}
