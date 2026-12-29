import {
  api,
  closeModal,
  diffLabel,
  escHtml,
  getExamDates,
  getQuestionScans,
  ICONS,
  isBookmarked,
  navigate,
  openExamDatesModal,
  openModal,
  openQuestionInSolve,
  renderMathIn,
  renderQuestionPreviewHtml,
  showAccountModal,
  state,
  toast,
  toggleBookmark,
} from '../app.js?v=20261229001828';
import { isStaticOrigin } from '../offline_engine.js?v=20261229001828';
import { renderPlumiWeeklyCalendarHtml, wirePlumiWeeklyCalendar } from '../plumi_widgets.js?v=20261229001828';

let _kmStyleHandler = null;

function greetingForHour() {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}
import { copyQuestionScreenshot } from '../screenshot_copy.js?v=20261229001828';

function renderQuestionCard(slot, track, isSide = false) {
  const q = slot.question;
  const isDone = slot.status === 'done';
  const starred = isBookmarked(q.id);
  const topicName = slot.topic_info?.name || slot.topic;
  const modName = slot.slot_role || slot.topic_info?.module || q.module || '';
  const hasScan = getQuestionScans(q).length > 0;
  const spoilerSafe = state.bootstrap?.settings?.spoiler_safe === 'true';

  return `
    <div class="card card-hover q-perf-card ${isDone ? 'card-done' : ''}" data-open-qid="${escHtml(q.id)}" style="${isSide ? 'border-left:3px solid var(--accent);height:100%;display:flex;flex-direction:column;justify-content:space-between;' : 'display:flex;flex-direction:column;justify-content:space-between;'}">
      <div>
        <div class="flex items-center justify-between gap-2">
          <div class="badge-row">
            <span class="badge blue">${escHtml(q.board || track.toUpperCase())}</span>
            <span class="badge">${escHtml(modName)}</span>
            <span class="badge">${q.marks}m · ~${q.est_minutes}m</span>
            ${isDone ? '<span class="badge ok">Done ✓</span>' : ''}
          </div>
          <div class="flex items-center gap-1" style="flex-shrink:0;" data-stop="1">
            <button class="star-btn ${starred ? 'starred' : ''}" data-star-qid="${escHtml(q.id)}" title="${starred ? 'Remove bookmark' : 'Bookmark question'}">${starred ? ICONS.starFilled : ICONS.star}</button>
            <button class="btn-ghost btn-sm" data-copy-qid="${escHtml(q.id)}" data-copy-mode="modern_latex" title="Copy PNG screenshot">${ICONS.copy}</button>
            ${hasScan ? `<button class="btn-ghost btn-sm" data-copy-qid="${escHtml(q.id)}" data-copy-mode="image" title="Copy Original Scan PNG">${ICONS.scan}</button>` : ''}
            <button class="btn-ghost btn-sm" data-swap-track="${track}" data-swap-slot="${slot.slot_index}" title="Swap question on same topic">${ICONS.swap}</button>
          </div>
        </div>
        <div class="mt-2" style="font-weight:600;font-size:14.5px;">${escHtml(q.title)}</div>
        <div class="muted mt-1" style="font-size:12px;">${spoilerSafe ? 'Topic &amp; difficulty hidden (Spoiler-Safe)' : `${escHtml(topicName)} · ${escHtml(diffLabel(q.difficulty))}`}</div>
        ${renderQuestionPreviewHtml(q)}
      </div>
      <div class="mt-3 flex items-center justify-between">
        <span class="muted" style="font-size:11.5px;">${getQuestionScans(q).length ? 'Original Scan' : 'Typeset Math'}</span>
        <span style="color:var(--accent);font-size:13px;font-weight:600;">${isDone ? 'Review →' : 'Solve →'}</span>
      </div>
    </div>
  `;
}

function buildCountdownHtml() {
  const dates = getExamDates();
  const todayMid = new Date();
  todayMid.setHours(0, 0, 0, 0);
  const pills = dates.map((d) => {
    const dt = new Date(`${d.date}T00:00:00`);
    const days = Math.ceil((dt - todayMid) / 86400000);
    if (Number.isNaN(days) || days < -1) return '';
    const txt = days === 0 ? 'Today' : (days < 0 ? 'Done' : `${days}d`);
    return `<span class="countdown-pill" title="${escHtml(d.date)}"><strong>${escHtml(txt)}</strong><span>to ${escHtml(d.label)}</span></span>`;
  }).filter(Boolean).join('');
  return `
    <div class="countdown-strip">
      ${pills}
      <button type="button" class="btn-ghost btn-sm" id="today-edit-dates-btn" style="font-size:11.5px;padding:2px 8px;">Edit Dates</button>
    </div>
  `;
}

export async function renderTodayView(container) {
  const data = await api('/api/today');
  const cov = data.step_14day_coverage;
  const covPct = cov.total_topics ? Math.round((cov.covered_count / cov.total_topics) * 100) : 0;
  const dueItems = Array.isArray(data.due_wrong_items)
    ? data.due_wrong_items
    : (data.sunday_wrong_queue || []).filter((w) => !w.scheduled_sunday || w.scheduled_sunday <= data.upcoming_sunday);
  const dueCount = dueItems.length;
  const scheduledUpcoming = Number(data.scheduled_wrong_count || 0);
  const allSlots = [...(data.tracks.step || []), ...(data.tracks.alevel_fm || []), ...(data.tracks.alevel_maths || [])];
  const allQueueIds = allSlots.map((s) => s.question?.id).filter(Boolean);
  const totalDaily = allSlots.length;
  const doneDaily = allSlots.filter((s) => s.status === 'done').length;
  const nextSlot = allSlots.find((s) => s.status !== 'done') || allSlots[0];
  const badgeEl = document.getElementById('nav-today-badge');
  if (badgeEl) badgeEl.textContent = totalDaily;

  const ringR = 23;
  const ringC = 2 * Math.PI * ringR;
  const ringPct = totalDaily ? doneDaily / totalDaily : 0;
  const ringOffset = ringC * (1 - ringPct);

  const dateFmt = new Date(`${data.date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
  let html = '';

  if (state.bootstrap?.account?.is_guest) {
    html += `
      <div class="guest-welcome-bar" id="guest-welcome-bar">
        <div>
          <div style="font-weight:700;font-size:14.5px;">Guest Workspace — Keep Your Own Logs</div>
          <div class="section-sub">Create a free personal account or sign in so your progress, streaks, wrong bank, and notes stay private to you.</div>
        </div>
        <div class="flex items-center gap-2 wrap">
          <button type="button" class="btn-primary btn-sm" id="today-create-acct-btn">Create Account</button>
          <button type="button" class="btn btn-sm" id="today-signin-btn">Sign In</button>
        </div>
      </div>
    `;
  }

  const isPlumi = document.body.dataset.style === 'scenic' || document.body.dataset.style === 'plumi';
  const userName = (state.bootstrap?.account?.display_name || 'Kelvin').split(' ')[0];
  const csUrl = (isStaticOrigin() || location.hostname.endsWith('github.io'))
    ? 'https://kelvin12-dev.github.io/kcompsci/'
    : `http://${location.hostname || '127.0.0.1'}:5051/`;

  const dueBannerHtml = dueCount > 0 ? `
      <div class="banner-warn">
        <div>
          <div style="font-weight:600;">${data.is_sunday ? `Sunday Review Ready: ${dueCount} question${dueCount > 1 ? 's' : ''} due` : `Wrong Queue: ${dueCount} question${dueCount > 1 ? 's' : ''} due for Sunday (${data.upcoming_sunday})`}</div>
          <div class="section-sub">Wrong questions are scheduled 4 weeks out on a Sunday so you retry fresh.${scheduledUpcoming > 0 ? ` (${scheduledUpcoming} more scheduled for future Sundays.)` : ''}</div>
        </div>
        <button class="btn-primary btn-sm" id="go-sunday-btn">Open Due Wrong Bank (${dueCount})</button>
      </div>
    ` : '';

  if (!isPlumi) {
    html += dueBannerHtml;
  }

  if (isPlumi) {
    html += `
      <div class="plumi-scenic-hub">
        <div class="plumi-scenic-greeting">
          <h1>${greetingForHour()}, ${escHtml(userName)}!</h1>
          <p>Pick a subject and keep going.</p>
        </div>
        <button type="button" class="plumi-daily-cta" id="plumi-daily-btn" data-qid="${escHtml(nextSlot?.question?.id || '')}">
          <span style="display:flex;align-items:center;gap:12px;">
            <span class="plumi-daily-icon">🎯</span>
            <span>
              <div style="font-weight:800;font-size:15.5px;">Daily ${totalDaily}${doneDaily ? ` (${doneDaily}/${totalDaily})` : ''}</div>
              <div style="font-size:12px;opacity:0.86;">Quick exam questions, just tap</div>
            </span>
          </span>
          <span style="font-size:18px;font-weight:800;">→</span>
        </button>
        <div class="plumi-subjects-section">
          <div class="plumi-subjects-head"><span>Your subjects</span></div>
          <div class="plumi-subjects-grid">
            <button type="button" class="plumi-subject-card" data-ps-track="step">
              <span class="plumi-subj-book navy">∫</span>
              <span><div style="font-weight:800;font-size:13.5px;">STEP Papers</div><div class="muted" style="font-size:11.5px;">Cambridge · STEP 1–3</div></span>
            </button>
            <button type="button" class="plumi-subject-card" data-ps-track="alevel_fm">
              <span class="plumi-subj-book purple">∞</span>
              <span><div style="font-weight:800;font-size:13.5px;">Further Maths</div><div class="muted" style="font-size:11.5px;">AQA · A-Level</div></span>
            </button>
            <button type="button" class="plumi-subject-card" data-ps-track="alevel_maths">
              <span class="plumi-subj-book blue">f</span>
              <span><div style="font-weight:800;font-size:13.5px;">Maths</div><div class="muted" style="font-size:11.5px;">AQA · A-Level</div></span>
            </button>
            <a class="plumi-subject-card dashed" href="${csUrl}">
              <span>+ Open kcompsci ↗</span>
            </a>
          </div>
        </div>
        ${renderPlumiWeeklyCalendarHtml('kmaths')}
      </div>
      ${dueBannerHtml}
    `;
  } else {
    html += `
    <div class="hero-strip plumi-spiral-card mb-3">
      <div class="flex items-center justify-between wrap gap-3">
        <div class="flex items-center gap-3">
          <div class="hero-ring-wrap" title="${doneDaily} of ${totalDaily} daily questions complete">
            <svg width="58" height="58" viewBox="0 0 58 58">
              <circle cx="29" cy="29" r="${ringR}" fill="none" stroke="var(--border)" stroke-width="5" />
              <circle cx="29" cy="29" r="${ringR}" fill="none" stroke="var(--ok)" stroke-width="5" stroke-linecap="round"
                stroke-dasharray="${ringC.toFixed(2)}" stroke-dashoffset="${ringOffset.toFixed(2)}" transform="rotate(-90 29 29)" />
            </svg>
            <span class="hero-ring-label">${doneDaily}/${totalDaily}</span>
          </div>
          <div>
            <div class="muted" style="font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:0.06em;">${escHtml(dateFmt)}</div>
            <h2 class="plumi-serif-title" style="font-size:22px;font-weight:700;margin:2px 0 0;">Today's notebook, <em>ready to solve.</em> (${doneDaily}/${totalDaily})</h2>
            <div class="section-sub mt-1">14-day STEP rotation: <strong>${cov.covered_count} / ${cov.total_topics}</strong> topics covered (${covPct}%).</div>
          </div>
        </div>
        <div class="flex items-center gap-2 wrap">
          <button class="btn btn-sm" id="go-matrix-btn">${ICONS.matrix} Paper Matrix</button>
          ${nextSlot?.question ? `<button class="btn-primary" id="continue-next-btn" data-qid="${escHtml(nextSlot.question.id)}">${ICONS.play} ${doneDaily === 0 ? 'Start First Question' : (doneDaily < totalDaily ? 'Continue Next' : 'Review First')}</button>` : ''}
        </div>
      </div>
      <div class="progress-track mt-3">
        <div class="progress-fill" style="width:${covPct}%"></div>
      </div>
      ${buildCountdownHtml()}
    </div>
    <div class="plumi-targeted-banner">
      <div>
        <div style="font-weight:800;font-size:14px;">⚡ Targeted Practice &amp; Topic Mastery</div>
        <div class="muted" style="font-size:12.5px;">Jump straight to your 4-tier topic mastery map or launch a custom timed set in Explore.</div>
      </div>
      <div class="flex gap-2 wrap">
        <button type="button" class="btn btn-sm" id="td-drill-explore-btn">Explore &amp; PDFs →</button>
        <button type="button" class="btn-primary btn-sm" id="td-drill-weak-btn">Topic Mastery Map →</button>
      </div>
    </div>
  `;
  }

  const stepSlots = data.tracks.step || [];
  const stepMain = stepSlots.slice(0, 2);
  const stepStatsSide = stepSlots.slice(2);

  html += `
    <div class="section-head">
      <div>
        <div class="section-title">STEP Papers</div>
        <div class="section-sub">2 Pure problems from different papers + 1 Probability &amp; Statistics problem.</div>
      </div>
    </div>
    <div class="today-step-layout">
      <div class="grid-2">
        ${stepMain.map((s) => renderQuestionCard(s, 'step')).join('')}
      </div>
      <div>
        ${stepStatsSide.map((s) => renderQuestionCard(s, 'step', true)).join('')}
      </div>
    </div>
  `;

  const sections = [
    { key: 'alevel_fm', title: 'Further Mathematics', sub: '2 Pure · 2 Statistics · 2 Discrete (AQA spec only).' },
    { key: 'alevel_maths', title: 'A-Level Mathematics', sub: '2 Pure · 1 Statistics · 1 Mechanics (AQA spec only).' },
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
        ${slots.map((s) => renderQuestionCard(s, sec.key)).join('')}
      </div>
    `;
  }

  container.innerHTML = html;
  renderMathIn(container);

  container.querySelector('#today-create-acct-btn')?.addEventListener('click', () => showAccountModal('register'));
  container.querySelector('#today-signin-btn')?.addEventListener('click', () => showAccountModal('login'));
  container.querySelector('#go-sunday-btn')?.addEventListener('click', () => navigate('sunday', { dueFilter: 'due' }));
  container.querySelector('#go-matrix-btn')?.addEventListener('click', () => navigate('analytics', { subTab: 'matrix' }));
  container.querySelector('#td-drill-explore-btn')?.addEventListener('click', () => navigate('explore'));
  container.querySelector('#td-drill-weak-btn')?.addEventListener('click', () => navigate('analytics', { subTab: 'overview' }));
  container.querySelector('#plumi-daily-btn')?.addEventListener('click', (e) => {
    const qid = e.currentTarget.dataset.qid;
    if (qid) openQuestionInSolve(qid, { sourceMode: 'daily', queueIds: allQueueIds });
    else navigate('explore');
  });
  container.querySelectorAll('[data-ps-track]').forEach((b) => b.addEventListener('click', () => navigate('explore', { track: b.dataset.psTrack })));
  if (isPlumi) {
    wirePlumiWeeklyCalendar(container, 'kmaths', openModal, closeModal, () => renderTodayView(container), [
      'STEP Pure Daily', 'FM Discrete & Stats', 'A-Level Pure Drill', 'Siklos Module Q', 'Weak Topic Drill', 'Timed Mock Paper', 'Sunday Wrong Bank',
    ]);
  }
  if (_kmStyleHandler) window.removeEventListener('kstudio:stylechange', _kmStyleHandler);
  _kmStyleHandler = () => { if (state.currentView === 'today') renderTodayView(container); };
  window.addEventListener('kstudio:stylechange', _kmStyleHandler);
  container.querySelector('#today-edit-dates-btn')?.addEventListener('click', () => openExamDatesModal(() => renderTodayView(container)));
  container.querySelector('#continue-next-btn')?.addEventListener('click', (e) => {
    const qid = e.currentTarget.dataset.qid;
    if (qid) openQuestionInSolve(qid, { sourceMode: 'daily', queueIds: allQueueIds });
  });

  const qById = new Map();
  for (const k of ['step', 'alevel_fm', 'alevel_maths']) {
    for (const sl of (data.tracks[k] || [])) {
      if (sl.question) qById.set(sl.question.id, sl.question);
    }
  }
  container.querySelectorAll('[data-star-qid]').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const on = await toggleBookmark(btn.dataset.starQid);
      btn.classList.toggle('starred', on);
      btn.innerHTML = on ? ICONS.starFilled : ICONS.star;
      btn.title = on ? 'Remove bookmark' : 'Bookmark question';
    });
  });
  container.querySelectorAll('[data-copy-qid]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const q = qById.get(btn.dataset.copyQid);
      copyQuestionScreenshot(q, { mode: btn.dataset.copyMode, label: btn.dataset.copyMode === 'image' ? 'Original Scan' : 'Question Screenshot' });
    });
  });

  container.querySelectorAll('[data-swap-track]').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const track = btn.dataset.swapTrack;
      const slot_index = Number(btn.dataset.swapSlot);
      btn.disabled = true;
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
      }
    });
  });

  container.querySelectorAll('[data-open-qid]').forEach((card) => {
    card.addEventListener('click', () => {
      openQuestionInSolve(card.dataset.openQid, { sourceMode: 'daily', queueIds: allQueueIds });
    });
  });
}
