import { api, diffLabel, escHtml, navigate, toast } from '../app.js';

function renderQuestionCard(slot, track, dateStr, isSide = false) {
  const q = slot.question;
  const isDone = slot.status === 'done';
  const topicName = slot.topic_info?.name || slot.topic;
  const modName = slot.slot_role || slot.topic_info?.module || q.module || '';

  return `
    <div class="card card-hover" data-open-qid="${escHtml(q.id)}" style="${isSide ? 'border-left:3px solid var(--accent);height:100%;display:flex;flex-direction:column;justify-content:space-between;' : ''}">
      <div>
        <div class="flex items-center justify-between gap-2">
          <div class="badge-row">
            <span class="badge blue">${escHtml(q.board || track.toUpperCase())}</span>
            <span class="badge">${escHtml(modName)}</span>
            <span class="badge">${escHtml(diffLabel(q.difficulty))}</span>
            <span class="badge">${q.marks} marks · ~${q.est_minutes}m</span>
            ${isDone ? '<span class="badge ok">Completed</span>' : ''}
          </div>
          <button class="btn-ghost btn-sm" data-swap-track="${track}" data-swap-slot="${slot.slot_index}" title="Swap for another question on this topic">Swap</button>
        </div>
        <div class="mt-2" style="font-weight:600;font-size:14.5px;">${escHtml(q.title)}</div>
        <div class="muted mt-1" style="font-size:12.5px;">Topic: ${escHtml(topicName)}</div>
        <div class="mt-2 muted" style="font-size:12.5px; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden;">
          ${escHtml((q.plain_text || '').slice(0, 170))}
        </div>
      </div>
      <div class="mt-3 flex items-center justify-between">
        <span class="muted" style="font-size:12px;">${q.render_mode === 'image' ? 'Original Paper Crop' : 'Modern STEP Typography'}</span>
        <span style="color:var(--accent);font-size:13px;font-weight:500;">${isDone ? 'Review / Redo →' : 'Start Question →'}</span>
      </div>
    </div>
  `;
}

export async function renderTodayView(container) {
  const data = await api('/api/today');
  const cov = data.step_14day_coverage;
  const covPct = cov.total_topics ? Math.round((cov.covered_count / cov.total_topics) * 100) : 0;
  const sunCount = (data.sunday_wrong_queue || []).length;
  const totalDaily = ['step', 'alevel_fm', 'alevel_maths'].reduce((acc, k) => acc + (data.tracks[k]?.length || 0), 0);
  const badgeEl = document.getElementById('nav-today-badge');
  if (badgeEl) badgeEl.textContent = totalDaily;

  let html = '';

  if (sunCount > 0) {
    html += `
      <div class="banner-warn">
        <div>
          <div style="font-weight:600;">${data.is_sunday ? 'Sunday STEP Wrong-Question Session Ready' : `STEP Wrong Queue: ${sunCount} question${sunCount > 1 ? 's' : ''} scheduled for Sunday (${data.upcoming_sunday})`}</div>
          <div class="section-sub">Any STEP question you miss goes here for Sunday sit-down retry; getting it wrong again rolls it to the following Sunday.</div>
        </div>
        <button class="btn-primary btn-sm" id="go-sunday-btn">Open Sunday Queue (${sunCount})</button>
      </div>
    `;
  }

  // 14-day STEP coverage card
  html += `
    <div class="card mb-2">
      <div class="flex items-center justify-between wrap gap-2">
        <div>
          <div style="font-weight:600;">14-Day STEP Topic Rotation</div>
          <div class="section-sub">2 distinct STEP topics every day — ensuring all ${cov.total_topics} STEP topics are covered every two weeks.</div>
        </div>
        <div class="badge-row">
          <span class="badge blue">${cov.covered_count} / ${cov.total_topics} topics covered (14d)</span>
          <button class="btn-ghost btn-sm" id="go-heatmap-btn">View Heatmap</button>
        </div>
      </div>
      <div class="progress-track mt-2">
        <div class="progress-fill" style="width:${covPct}%"></div>
      </div>
    </div>
  `;

  const stepSlots = data.tracks.step || [];
  const stepMain = stepSlots.slice(0, 2);
  const stepStatsSide = stepSlots.slice(2);

  html += `
    <div class="section-head">
      <div>
        <div class="section-title">STEP Daily (2 Main Questions + 1 Stats Question Side)</div>
        <div class="section-sub">2 STEP rotation questions alongside 1 daily Probability &amp; Statistics STEP question.</div>
      </div>
    </div>
    <div class="today-step-layout">
      <div class="grid-2">
        ${stepMain.map((s) => renderQuestionCard(s, 'step', data.date)).join('')}
      </div>
      <div>
        ${stepStatsSide.map((s) => renderQuestionCard(s, 'step', data.date, true)).join('')}
      </div>
    </div>
  `;

  const sections = [
    { key: 'alevel_fm', title: 'A-Level Further Maths Daily (4 Questions · 2 Pure · 1 Stats · 1 Mechanics)', sub: 'Balanced daily mix across Further Pure, Further Statistics, and Further Mechanics.' },
    { key: 'alevel_maths', title: 'A-Level Maths Daily (2 Questions)', sub: 'Focused on Statistics & Mechanics (configurable in Crops & Data → Settings).' },
  ];

  for (const sec of sections) {
    const slots = data.tracks[sec.key] || [];
    html += `
      <div class="section-head">
        <div>
          <div class="section-title">${sec.title}</div>
          <div class="section-sub">${sec.sub}</div>
        </div>
      </div>
      <div class="grid-2">
        ${slots.map((s) => renderQuestionCard(s, sec.key, data.date)).join('')}
      </div>
    `;
  }

  container.innerHTML = html;

  container.querySelector('#go-sunday-btn')?.addEventListener('click', () => navigate('sunday'));
  container.querySelector('#go-heatmap-btn')?.addEventListener('click', () => navigate('analytics'));

  container.querySelectorAll('[data-swap-track]').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const track = btn.dataset.swapTrack;
      const slot_index = Number(btn.dataset.swapSlot);
      btn.disabled = true;
      btn.textContent = 'Swapping...';
      try {
        await api('/api/today/swap', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ date: data.date, track, slot_index }),
        });
        toast('Swapped to another question on the same topic.');
        await renderTodayView(container);
      } catch (err) {
        toast(err.message);
        btn.disabled = false;
        btn.textContent = 'Swap';
      }
    });
  });

  container.querySelectorAll('[data-open-qid]').forEach((card) => {
    card.addEventListener('click', () => {
      navigate('solve', { qid: card.dataset.openQid, sourceMode: 'daily' });
    });
  });
}
