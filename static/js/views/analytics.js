import { api, diffLabel, escHtml, getBookmarkedSet, navigate, openQuestionInSolve, saveViewStates, state, trackLabel } from '../app.js';

const STEP_BOUNDARIES = {
  'STEP 2': [
    { year: 2025, S: 92, '1': 75, '2': 61, '3': 35 },
    { year: 2024, S: 93, '1': 69, '2': 51, '3': 26 },
    { year: 2023, S: 90, '1': 65, '2': 50, '3': 28 },
    { year: 2022, S: 81, '1': 62, '2': 52, '3': 30 },
  ],
  'STEP 3': [
    { year: 2025, S: 86, '1': 61, '2': 49, '3': 27 },
    { year: 2024, S: 93, '1': 70, '2': 57, '3': 34 },
    { year: 2023, S: 85, '1': 63, '2': 54, '3': 32 },
    { year: 2022, S: 82, '1': 63, '2': 51, '3': 29 },
  ],
};

function gradeForStepScore(score, paper = 'STEP 2', year = 2025) {
  const rows = STEP_BOUNDARIES[paper] || STEP_BOUNDARIES['STEP 2'];
  const row = rows.find((r) => r.year === Number(year)) || rows[0];
  const s = Number(score || 0);
  if (s >= row.S) return 'S';
  if (s >= row['1']) return '1';
  if (s >= row['2']) return '2';
  if (s >= row['3']) return '3';
  return 'U';
}

function buildActivityHeatmapHtml(dailyActivity = {}) {
  const weeks = 26;
  const totalDays = weeks * 7;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  // Align end column to current week's Sunday (ISO Mon=0..Sun=6)
  const isoDay = (today.getDay() + 6) % 7;
  const start = new Date(today);
  start.setDate(today.getDate() - (totalDays - 1 - (6 - isoDay)));

  const cells = [];
  let activeDays = 0;
  for (let i = 0; i < totalDays; i += 1) {
    const dt = new Date(start);
    dt.setDate(start.getDate() + i);
    const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    const isFuture = dt > today;
    const entry = dailyActivity[key];
    const cnt = entry?.count || 0;
    const solved = entry?.solved || 0;
    const mins = entry?.minutes || 0;
    if (cnt > 0) activeDays += 1;
    const lvl = cnt === 0 ? 0 : (cnt === 1 ? 1 : (cnt <= 3 ? 2 : (cnt <= 5 ? 3 : 4)));
    const tip = isFuture ? key : `${key}: ${cnt} logged${cnt ? ` (${solved} solved, ${mins} min)` : ''}`;
    cells.push(`<div class="ah-cell ah-${lvl}" title="${escHtml(tip)}" style="${isFuture ? 'opacity:0.28;' : ''}"></div>`);
  }

  return `
    <div class="card mb-3">
      <div class="flex items-center justify-between wrap gap-2 mb-2">
        <div>
          <div style="font-weight:600;font-size:14.5px;">Study Activity (Last 26 Weeks)</div>
          <div class="section-sub">${activeDays} active day${activeDays === 1 ? '' : 's'} logged in this window</div>
        </div>
        <div class="flex items-center gap-1 muted" style="font-size:11px;">
          <span>Less</span>
          <span class="ah-cell ah-0"></span>
          <span class="ah-cell ah-1"></span>
          <span class="ah-cell ah-2"></span>
          <span class="ah-cell ah-3"></span>
          <span class="ah-cell ah-4"></span>
          <span>More</span>
        </div>
      </div>
      <div class="activity-heatmap-wrap">
        <div class="activity-heatmap-grid" id="activity-heatmap-grid">${cells.join('')}</div>
      </div>
    </div>
  `;
}

function gradePillStyle(g) {
  if (g === 'S') return 'background:var(--accent-soft);color:var(--accent-ink);';
  if (g === '1') return 'background:var(--ok-soft);color:var(--ok);';
  if (g === '2' || g === '3') return 'background:var(--warn-soft);color:var(--warn);';
  return 'background:var(--surface-subtle);color:var(--muted);';
}

function buildPaperMatrixHtml(papers, qStatus, bmSet, boardFilter, recentOnly) {
  const isStep = boardFilter.startsWith('STEP ');
  const filtered = papers.filter((p) => {
    const qCount = (p.question_ids || []).length;
    if (!qCount) return false;
    if (recentOnly && Number(p.year || 0) < 2010) return false;
    if (isStep) {
      return p.track === 'step' && String(p.paper || '').toUpperCase().trim() === boardFilter;
    }
    if (boardFilter === 'AQA Further Maths') {
      return p.track === 'alevel_fm' && String(p.board || '').toUpperCase().includes('AQA');
    }
    if (boardFilter === 'AQA Maths') {
      return p.track === 'alevel_maths' && String(p.board || '').toUpperCase().includes('AQA');
    }
    return false;
  }).sort((a, b) => (Number(b.year || 0) - Number(a.year || 0)) || String(a.title || '').localeCompare(String(b.title || '')));

  if (!filtered.length) {
    return `<div class="card"><div class="muted">No papers found for ${escHtml(boardFilter)}${recentOnly ? ' in 2010–2026 (try switching to All Years)' : ''}.</div></div>`;
  }

  const maxCols = Math.min(20, Math.max(...filtered.map((p) => (p.question_ids || []).length)));
  const colHeaders = Array.from({ length: maxCols }, (_, i) => `<th>Q${i + 1}</th>`).join('');
  const stepPaperKey = boardFilter === 'STEP 3' ? 'STEP 3' : 'STEP 2';

  const rowsHtml = filtered.map((p) => {
    const qids = p.question_ids || [];
    let doneCount = 0;
    const scoredVals = [];
    const cells = [];
    for (let i = 0; i < maxCols; i += 1) {
      const qid = qids[i];
      if (!qid) {
        cells.push('<td></td>');
        continue;
      }
      const st = qStatus[qid];
      const starred = bmSet.has(qid);
      let cls = 'pm-cell';
      let label = '·';
      let tip = `${p.title} Q${i + 1} — Unseen`;
      if (st) {
        doneCount += 1;
        if (st.outcome === 'solved') cls += ' pm-solved';
        else if (st.outcome === 'wrong') cls += ' pm-wrong';
        else cls += ' pm-partial';
        label = st.marks != null ? String(st.marks) : (st.outcome === 'solved' ? '✓' : '~');
        tip = `${p.title} Q${i + 1} — ${st.outcome} (${st.marks}/${st.max_marks})`;
        if (isStep) scoredVals.push(Number(st.marks || 0));
      }
      if (starred) cls += ' pm-starred';
      cells.push(`<td><button type="button" class="${cls}" data-pm-qid="${escHtml(qid)}" data-pm-pid="${escHtml(p.id)}" title="${escHtml(tip)}">${escHtml(label)}</button></td>`);
    }

    let summaryHtml = `<span class="muted" style="font-weight:600;">${doneCount}/${qids.length}</span>`;
    if (isStep && scoredVals.length > 0 && (boardFilter === 'STEP 2' || boardFilter === 'STEP 3')) {
      const best6 = scoredVals.slice().sort((a, b) => b - a).slice(0, 6).reduce((a, b) => a + b, 0);
      if (scoredVals.length >= 6) {
        const yr = Number(p.year || 2025);
        const bYr = STEP_BOUNDARIES[stepPaperKey].some((r) => r.year === yr) ? yr : 2024;
        const g = gradeForStepScore(best6, stepPaperKey, bYr);
        summaryHtml = `<div class="flex items-center gap-1" style="justify-content:center;"><span style="font-weight:700;font-variant-numeric:tabular-nums;">${best6}</span><span class="pm-grade-pill" style="${gradePillStyle(g)}" title="Best-6 score /120 (${bYr} boundary)">${g}</span></div>`;
      } else {
        summaryHtml = `<div class="flex items-center gap-1" style="justify-content:center;" title="${scoredVals.length} of 6 questions attempted"><span style="font-weight:700;font-variant-numeric:tabular-nums;">${best6}</span><span class="muted" style="font-size:10.5px;">(${scoredVals.length}/6)</span></div>`;
      }
    }

    return `
      <tr>
        <td class="pm-sticky">
          <div class="flex items-center justify-between gap-2">
            <span style="font-weight:600;font-size:12.5px;">${escHtml(isStep ? `${p.year}` : p.title.replace(/^AQA\s+/i, '').slice(0, 26))}</span>
            <button type="button" class="btn-ghost btn-sm" data-pm-mock="${escHtml(p.id)}" data-pm-track="${escHtml(p.track)}" style="padding:1px 6px;font-size:11px;" title="Sit entire paper online">Sit</button>
          </div>
        </td>
        ${cells.join('')}
        <td style="border-left:1px solid var(--border);padding:6px 10px;">${summaryHtml}</td>
      </tr>
    `;
  }).join('');

  return `
    <div class="paper-matrix-wrap">
      <table class="paper-matrix-table">
        <thead>
          <tr>
            <th class="pm-sticky">${escHtml(boardFilter)}</th>
            ${colHeaders}
            <th style="border-left:1px solid var(--border);padding:6px 10px;">${isStep && boardFilter !== 'STEP 1' ? 'Best-6' : 'Done'}</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    </div>
    <div class="flex items-center gap-3 wrap mt-2 muted" style="font-size:11.5px;">
      <span>Click any cell to open that question directly.</span>
      <span class="flex items-center gap-1"><span class="pm-cell pm-solved" style="min-width:16px;height:16px;pointer-events:none;">✓</span> Solved</span>
      <span class="flex items-center gap-1"><span class="pm-cell pm-partial" style="min-width:16px;height:16px;pointer-events:none;">~</span> Partial</span>
      <span class="flex items-center gap-1"><span class="pm-cell pm-wrong" style="min-width:16px;height:16px;pointer-events:none;">×</span> Wrong</span>
      <span class="flex items-center gap-1"><span class="pm-cell pm-starred" style="min-width:16px;height:16px;pointer-events:none;">·</span> Bookmarked</span>
    </div>
  `;
}

export async function renderAnalyticsView(container, params = {}) {
  if (!state.analyticsState) {
    state.analyticsState = {
      activeSubTab: 'overview',
      activeTrack: 'step',
      drillTopic: '',
      matrixBoard: 'STEP 2',
      matrixRecentOnly: true,
    };
  }
  const st = state.analyticsState;
  if (params.subTab) st.activeSubTab = params.subTab;
  if (params.track) st.activeTrack = params.track;
  if (params.drillTopic) {
    st.activeSubTab = 'overview';
    st.drillTopic = params.drillTopic;
  }

  const [data, papersRes] = await Promise.all([
    api('/api/analytics'),
    api('/api/papers').catch(() => ({ items: [] })),
  ]);
  const papers = papersRes.items || [];
  const paperMap = new Map(papers.map((p) => [p.id, p]));
  const bmSet = getBookmarkedSet();
  let drillResult = null;

  if (st.drillTopic) {
    try {
      drillResult = await api(`/api/drill/${encodeURIComponent(st.drillTopic)}`);
    } catch (_) {
      st.drillTopic = '';
    }
  }

  const render = () => {
    const subTab = st.activeSubTab || 'overview';
    const activeTrack = st.activeTrack || 'step';
    const grid = data.heatmaps[activeTrack] || [];
    const week = data.weekly_summary;
    const hrs = ((data.total_study_minutes || 0) / 60).toFixed(1);
    const accTxt = data.avg_accuracy_pct != null ? `${data.avg_accuracy_pct}%` : '—';

    // Top 3 recommended / weakest topics
    const attemptedWeak = grid.filter((t) => t.attempts > 0 && t.avg_pct !== null).sort((a, b) => a.avg_pct - b.avg_pct);
    const neverSeen = grid.filter((t) => t.attempts === 0).sort((a, b) => b.question_count - a.question_count);
    const spotlight = [...attemptedWeak.slice(0, 2), ...neverSeen].slice(0, 3);

    container.innerHTML = `
      <div class="grid-4 mb-3">
        <div class="card">
          <div class="muted" style="font-size:12px;">Current Streak</div>
          <div style="font-size:22px;font-weight:700;margin-top:4px;font-variant-numeric:tabular-nums;">${data.streak_days}d</div>
          <div class="muted" style="font-size:11.5px;margin-top:2px;">Longest: ${data.longest_streak || 0} days</div>
        </div>
        <div class="card">
          <div class="muted" style="font-size:12px;">Logged (7d)</div>
          <div style="font-size:22px;font-weight:700;margin-top:4px;font-variant-numeric:tabular-nums;">${week.questions_done}</div>
          <div class="muted" style="font-size:11.5px;margin-top:2px;">Total: ${data.total_attempts} · ${hrs}h studied</div>
        </div>
        <div class="card">
          <div class="muted" style="font-size:12px;">Avg Accuracy</div>
          <div style="font-size:22px;font-weight:700;margin-top:4px;color:var(--ok);font-variant-numeric:tabular-nums;">${accTxt}</div>
          <div class="muted" style="font-size:11.5px;margin-top:2px;">Across all logged attempts</div>
        </div>
        <div class="card">
          <div class="muted" style="font-size:12px;">Review Queue</div>
          <div style="font-size:22px;font-weight:700;margin-top:4px;color:var(--warn);font-variant-numeric:tabular-nums;">${data.sunday_wrong_size + data.flashcards_due}</div>
          <div class="muted" style="font-size:11.5px;margin-top:2px;">${data.sunday_wrong_size} wrong · ${data.flashcards_due} cards due</div>
        </div>
      </div>

      <div class="flex items-center justify-between wrap gap-2 mb-3">
        <div class="tabs">
          <button class="tab-btn ${subTab === 'overview' ? 'active' : ''}" data-asub="overview">Activity &amp; Topic Mastery</button>
          <button class="tab-btn ${subTab === 'matrix' ? 'active' : ''}" data-asub="matrix">Past Paper Matrix</button>
        </div>
      </div>

      ${subTab === 'matrix' ? `
        <div class="flex items-center justify-between wrap gap-2 mb-2">
          <div class="tabs" style="flex-wrap:wrap;">
            ${['STEP 2', 'STEP 3', 'STEP 1', 'AQA Further Maths', 'AQA Maths'].map((b) => `
              <button type="button" class="tab-btn ${st.matrixBoard === b ? 'active' : ''}" data-mboard="${escHtml(b)}">${escHtml(b)}</button>
            `).join('')}
          </div>
          <label class="muted" style="font-size:12.5px;display:flex;align-items:center;gap:6px;cursor:pointer;">
            <input type="checkbox" id="pm-recent-chk" ${st.matrixRecentOnly ? 'checked' : ''} /> 2010–2026 only
          </label>
        </div>
        ${buildPaperMatrixHtml(papers, data.question_status || {}, bmSet, st.matrixBoard, st.matrixRecentOnly)}
      ` : `
        ${buildActivityHeatmapHtml(data.daily_activity || {})}

        ${drillResult ? `
          <div class="card mb-3" style="border-left:4px solid var(--accent);">
            <div class="flex items-center justify-between wrap gap-2 mb-2">
              <div>
                <div style="font-weight:600;font-size:15.5px;">Topic Drill (Easiest → Hardest): ${escHtml(drillResult.topic.name)}</div>
                <div class="section-sub">${drillResult.items.length} questions ordered progressively from foundation to extension.</div>
              </div>
              <button class="btn btn-sm" id="close-drill-btn">Close Drill</button>
            </div>
            <div class="grid-2 mt-2">
              ${drillResult.items.slice(0, 12).map((q) => `
                <div class="card card-hover" data-open-qid="${escHtml(q.id)}" style="padding:12px 14px;">
                  <div class="badge-row">
                    <span class="badge blue">${escHtml(diffLabel(q.difficulty))}</span>
                    <span class="badge">${escHtml(trackLabel(q.track))}</span>
                    <span class="badge">~${q.est_minutes}m · ${q.marks}m</span>
                  </div>
                  <div class="mt-1" style="font-weight:600;font-size:13.5px;">${escHtml(q.title)}</div>
                </div>
              `).join('')}
            </div>
          </div>
        ` : ''}

        <div class="flex items-center justify-between wrap gap-2 mb-2">
          <div class="tabs">
            <button class="tab-btn ${activeTrack === 'step' ? 'active' : ''}" data-htrack="step">STEP Topics (${data.heatmaps.step.length})</button>
            <button class="tab-btn ${activeTrack === 'alevel_fm' ? 'active' : ''}" data-htrack="alevel_fm">Further Maths (${data.heatmaps.alevel_fm.length})</button>
            <button class="tab-btn ${activeTrack === 'alevel_maths' ? 'active' : ''}" data-htrack="alevel_maths">A-Level Maths (${data.heatmaps.alevel_maths.length})</button>
          </div>
          <span class="muted" style="font-size:12.5px;">Click any topic tile for a progressive Topic Drill (easiest → hardest).</span>
        </div>

        ${spotlight.length ? `
          <div class="grid-3 mb-3">
            ${spotlight.map((t) => `
              <div class="card card-hover" data-drill-tid="${escHtml(t.id)}" style="border-left:3px solid ${t.attempts ? 'var(--warn)' : 'var(--accent)'};padding:12px 14px;">
                <div class="muted" style="font-size:11px;font-weight:600;text-transform:uppercase;">${t.attempts ? `Needs Work (${t.avg_pct}%)` : 'Untested Focus Topic'}</div>
                <div style="font-weight:600;font-size:13.5px;margin-top:3px;">${escHtml(t.name)}</div>
                <div class="muted mt-1" style="font-size:12px;">${t.question_count} questions · Launch Drill →</div>
              </div>
            `).join('')}
          </div>
        ` : ''}

        <div class="heatmap-grid">
          ${grid.map((t) => {
            const cls = t.covered_14d ? ((t.avg_pct ?? 0) >= 65 ? 'cov-good' : 'cov-mid') : 'cov-miss';
            const barW = t.avg_pct !== null ? Math.max(4, Math.min(100, t.avg_pct)) : 0;
            const barCol = (t.avg_pct ?? 0) >= 65 ? 'var(--ok)' : 'var(--warn)';
            return `
              <div class="heat-tile ${cls}" data-drill-tid="${escHtml(t.id)}">
                <div class="flex items-center justify-between gap-2">
                  <span class="badge">${escHtml(t.module)}</span>
                  <span class="muted" style="font-size:11.5px;">${t.question_count} Qs</span>
                </div>
                <div class="mt-2" style="font-weight:600;font-size:13.5px;">${escHtml(t.name)}</div>
                <div class="progress-track mt-2" style="height:5px;">
                  <div class="progress-fill" style="width:${barW}%;background:${barCol};"></div>
                </div>
                <div class="mt-1 flex items-center justify-between" style="font-size:12px;">
                  <span>${t.avg_pct !== null ? `Avg: <strong>${t.avg_pct}%</strong>` : '<span class="muted">Not yet attempted</span>'}</span>
                  <span class="muted">${t.last_seen ? `Seen ${t.last_seen}` : 'Never'}</span>
                </div>
                ${t.prereqs?.length ? `
                  <div class="mt-1 muted" style="font-size:11px;">Prereqs: ${t.prereqs.map((p) => escHtml(p.name)).join(', ')}</div>
                ` : ''}
              </div>
            `;
          }).join('')}
        </div>
      `}
    `;

    container.querySelectorAll('[data-asub]').forEach((b) => {
      b.addEventListener('click', () => {
        st.activeSubTab = b.dataset.asub;
        saveViewStates();
        render();
      });
    });

    container.querySelectorAll('[data-mboard]').forEach((b) => {
      b.addEventListener('click', () => {
        st.matrixBoard = b.dataset.mboard;
        saveViewStates();
        render();
      });
    });

    container.querySelector('#pm-recent-chk')?.addEventListener('change', (e) => {
      st.matrixRecentOnly = e.target.checked;
      saveViewStates();
      render();
    });

    container.querySelectorAll('[data-pm-qid]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const paper = paperMap.get(btn.dataset.pmPid);
        openQuestionInSolve(btn.dataset.pmQid, { sourceMode: 'explore', queueIds: paper?.question_ids || null });
      });
    });

    container.querySelectorAll('[data-pm-mock]').forEach((btn) => {
      btn.addEventListener('click', () => {
        navigate('timed_exam', { paperId: btn.dataset.pmMock, paperType: btn.dataset.pmTrack || '' });
      });
    });

    container.querySelectorAll('[data-htrack]').forEach((b) => {
      b.addEventListener('click', () => {
        st.activeTrack = b.dataset.htrack;
        saveViewStates();
        render();
      });
    });

    container.querySelectorAll('[data-drill-tid]').forEach((tile) => {
      tile.addEventListener('click', async () => {
        st.drillTopic = tile.dataset.drillTid;
        saveViewStates();
        drillResult = await api(`/api/drill/${encodeURIComponent(tile.dataset.drillTid)}`);
        render();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });

    container.querySelector('#close-drill-btn')?.addEventListener('click', () => {
      st.drillTopic = '';
      saveViewStates();
      drillResult = null;
      render();
    });

    const drillIds = drillResult ? drillResult.items.slice(0, 12).map((x) => x.id) : null;
    container.querySelectorAll('[data-open-qid]').forEach((el) => {
      el.addEventListener('click', () => openQuestionInSolve(el.dataset.openQid, { sourceMode: 'drill', queueIds: drillIds }));
    });
  };

  render();
}
