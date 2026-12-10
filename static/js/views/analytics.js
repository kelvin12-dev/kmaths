import { api, diffLabel, escHtml, navigate, saveViewStates, state, trackLabel } from '../app.js';

export async function renderAnalyticsView(container, params = {}) {
  if (!state.analyticsState) {
    state.analyticsState = { activeTrack: 'step', drillTopic: '' };
  }
  const st = state.analyticsState;
  if (params.track) st.activeTrack = params.track;
  if (params.drillTopic) st.drillTopic = params.drillTopic;

  const data = await api('/api/analytics');
  let activeTrack = st.activeTrack || 'step';
  let drillResult = null;

  if (st.drillTopic) {
    try {
      drillResult = await api(`/api/drill/${encodeURIComponent(st.drillTopic)}`);
    } catch (_) {
      st.drillTopic = '';
    }
  }

  const render = () => {
    const grid = data.heatmaps[activeTrack] || [];
    const week = data.weekly_summary;

    container.innerHTML = `
      <div class="grid-4 mb-3">
        <div class="card">
          <div class="muted" style="font-size:12px;">Current Streak</div>
          <div style="font-size:22px;font-weight:700;margin-top:4px;">${data.streak_days} days</div>
        </div>
        <div class="card">
          <div class="muted" style="font-size:12px;">Questions Logged (7d)</div>
          <div style="font-size:22px;font-weight:700;margin-top:4px;">${week.questions_done}</div>
        </div>
        <div class="card">
          <div class="muted" style="font-size:12px;">STEP Sunday Queue</div>
          <div style="font-size:22px;font-weight:700;margin-top:4px;color:var(--warn);">${data.sunday_wrong_size}</div>
        </div>
        <div class="card">
          <div class="muted" style="font-size:12px;">Flashcards Due</div>
          <div style="font-size:22px;font-weight:700;margin-top:4px;color:var(--accent);">${data.flashcards_due} <span class="muted" style="font-size:13px;font-weight:400;">/ ${data.flashcards_total}</span></div>
        </div>
      </div>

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
        <span class="muted" style="font-size:12.5px;">Click any topic tile to launch a progressive Topic Drill (easiest → hardest).</span>
      </div>

      <div class="heatmap-grid">
        ${grid.map((t) => {
          const cls = t.covered_14d ? ((t.avg_pct ?? 0) >= 65 ? 'cov-good' : 'cov-mid') : 'cov-miss';
          return `
            <div class="heat-tile ${cls}" data-drill-tid="${escHtml(t.id)}">
              <div class="flex items-center justify-between gap-2">
                <span class="badge">${escHtml(t.module)}</span>
                <span class="muted" style="font-size:11.5px;">${t.question_count} Qs</span>
              </div>
              <div class="mt-2" style="font-weight:600;font-size:13.5px;">${escHtml(t.name)}</div>
              <div class="mt-2 flex items-center justify-between" style="font-size:12px;">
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
    `;

    container.querySelectorAll('[data-htrack]').forEach((b) => {
      b.addEventListener('click', () => {
        activeTrack = b.dataset.htrack;
        st.activeTrack = activeTrack;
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

    container.querySelectorAll('[data-open-qid]').forEach((el) => {
      el.addEventListener('click', () => navigate('solve', { qid: el.dataset.openQid, sourceMode: 'drill' }));
    });
  };

  render();
}
