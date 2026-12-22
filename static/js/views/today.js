import {
  api,
  diffLabel,
  escHtml,
  getExamDates,
  getLastActivities,
  getQuestionScans,
  ICONS,
  isBookmarked,
  navigate,
  openExamDatesModal,
  openQuestionInSolve,
  renderMathIn,
  renderQuestionPreviewHtml,
  showAccountModal,
  state,
  toast,
  toggleBookmark,
} from '../app.js';
import { copyQuestionScreenshot } from '../screenshot_copy.js';

function renderSvgRing(pct, size = 48, stroke = 4.5, color = 'var(--ok)', labelText = null) {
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
      <span class="ring-svg-text" style="font-size:${size >= 54 ? 12 : 10.5}px;">${escHtml(txt)}</span>
    </div>
  `;
}

function greetingForHour() {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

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
        <span class="muted" style="font-size:11.5px;">${q.render_mode === 'image' ? 'Original Scan' : 'Typeset Math'}</span>
        <span style="color:var(--accent);font-size:13px;font-weight:600;">${isDone ? 'Review →' : 'Solve →'}</span>
      </div>
    </div>
  `;
}

function buildCountdownData() {
  const dates = getExamDates();
  const todayMid = new Date();
  todayMid.setHours(0, 0, 0, 0);
  const upcoming = [];
  for (const d of dates) {
    const dt = new Date(`${d.date}T00:00:00`);
    const days = Math.ceil((dt - todayMid) / 86400000);
    if (Number.isNaN(days) || days < -1) continue;
    upcoming.push({ ...d, days });
  }
  upcoming.sort((a, b) => a.days - b.days);
  return upcoming;
}

function buildCountdownHtml() {
  const upcoming = buildCountdownData();
  const pills = upcoming.map((d) => {
    const txt = d.days === 0 ? 'Today' : (d.days < 0 ? 'Done' : `${d.days}d`);
    return `<span class="countdown-pill" title="${escHtml(d.date)}"><strong>${escHtml(txt)}</strong><span>to ${escHtml(d.label)}</span></span>`;
  }).join('');
  return `
    <div class="countdown-strip" style="margin-top:0;">
      ${pills}
      <button type="button" class="btn-ghost btn-sm" id="today-edit-dates-btn" style="font-size:11.5px;padding:2px 8px;">Edit Dates</button>
    </div>
  `;
}

async function ensureCoverFlowCounts() {
  if (state._coverflowMeta && (Date.now() - state._coverflowMeta.ts) < 30000) {
    return state._coverflowMeta;
  }
  const qStatus = state.bootstrap?.question_status || {};
  const counts = {};
  const done = {};
  try {
    const [tb, sik, disc] = await Promise.all([
      api('/api/textbooks').catch(() => ({ books: [], items: [] })),
      api('/api/siklos-modules').catch(() => ({ modules: [], items_by_id: {} })),
      api('/api/questions?track=alevel_fm&module=Discrete&board=AQA&limit=500').catch(() => ({ total: 0, items: [] })),
    ]);
    for (const b of (tb.books || [])) {
      counts[b.id] = b.count || 0;
      done[b.id] = 0;
    }
    for (const it of (tb.items || [])) {
      if (it.badge_color === 'black') continue;
      if (it.book_id && qStatus[it.id]?.outcome === 'solved') {
        done[it.book_id] = (done[it.book_id] || 0) + 1;
      }
    }
    const sikIds = new Set();
    for (const m of (sik.modules || [])) {
      for (const qid of (m.question_ids || [])) sikIds.add(qid);
    }
    counts.siklos_modules = sikIds.size;
    done.siklos_modules = Array.from(sikIds).filter((id) => qStatus[id]?.outcome === 'solved').length;

    counts.aqa_discrete_studio = disc.total || (disc.items || []).length;
    done.aqa_discrete_studio = (disc.items || []).filter((q) => qStatus[q.id]?.outcome === 'solved').length;
  } catch (_) {}

  const stepTotal = Number(state.bootstrap?.counts_by_track?.step || 0);
  const stepDone = Object.entries(qStatus).filter(([id, s]) => id.startsWith('step_') && s?.outcome === 'solved').length;
  counts.step_archive = stepTotal;
  done.step_archive = stepDone;

  state._coverflowMeta = { ts: Date.now(), counts, done };
  return state._coverflowMeta;
}

function buildShelfCollections(meta) {
  const c = meta?.counts || {};
  const d = meta?.done || {};
  const last = getLastActivities();
  return [
    {
      id: 'fm_book1',
      badge: 'AQA AS',
      title: 'Further Maths Book 1',
      sub: 'Year 1 · Core Pure',
      grad: 'linear-gradient(145deg, #1E40AF 0%, #3B82F6 100%)',
      glow: '#3B82F6',
      total: c.fm_book1 || 478,
      done: d.fm_book1 || 0,
      last: last.fm_book1 || null,
      open: () => navigate('textbooks', { bookId: 'fm_book1', exerciseName: '' }),
    },
    {
      id: 'fm_book2',
      badge: 'AQA Y2',
      title: 'Further Maths Book 2',
      sub: 'Year 2 · Core Pure',
      grad: 'linear-gradient(145deg, #3730A3 0%, #6366F1 100%)',
      glow: '#6366F1',
      total: c.fm_book2 || 715,
      done: d.fm_book2 || 0,
      last: last.fm_book2 || null,
      open: () => navigate('textbooks', { bookId: 'fm_book2', exerciseName: '' }),
    },
    {
      id: 'further_stats',
      badge: '7367/3S',
      title: 'Further Statistics',
      sub: 'AQA Distributions & Tests',
      grad: 'linear-gradient(145deg, #065F46 0%, #10B981 100%)',
      glow: '#10B981',
      total: c.further_stats || 292,
      done: d.further_stats || 0,
      last: last.further_stats || null,
      open: () => navigate('textbooks', { bookId: 'further_stats', exerciseName: '' }),
    },
    {
      id: 'step_archive',
      badge: '1987–2026',
      title: 'STEP Past Papers',
      sub: 'STEP I, II & III Official Archive',
      grad: 'linear-gradient(145deg, #5B21B6 0%, #8B5CF6 100%)',
      glow: '#8B5CF6',
      total: c.step_archive || 0,
      done: d.step_archive || 0,
      last: last.step_archive || null,
      open: () => navigate('papers', { tab: 'archive', track: 'step' }),
    },
    {
      id: 'siklos_modules',
      badge: 'SIKLOS',
      title: 'Siklos & STEP Modules',
      sub: 'Advanced Problems & Hints',
      grad: 'linear-gradient(145deg, #9F1239 0%, #F43F5E 100%)',
      glow: '#F43F5E',
      total: c.siklos_modules || 0,
      done: d.siklos_modules || 0,
      last: last.siklos_modules || null,
      open: () => navigate('siklos', {}),
    },
    {
      id: 'y13_maths',
      badge: 'AQA 7357',
      title: 'A-Level Maths Y13',
      sub: 'Pure, Stats & Mechanics',
      grad: 'linear-gradient(145deg, #155E75 0%, #06B6D4 100%)',
      glow: '#06B6D4',
      total: c.y13_maths || 1055,
      done: d.y13_maths || 0,
      last: last.y13_maths || null,
      open: () => navigate('textbooks', { bookId: 'y13_maths', exerciseName: '' }),
    },
    {
      id: 'aqa_discrete_studio',
      badge: '7367/3D',
      title: 'AQA Discrete & Papers',
      sub: 'Graphs, Networks & Custom PDFs',
      grad: 'linear-gradient(145deg, #92400E 0%, #F59E0B 100%)',
      glow: '#F59E0B',
      total: c.aqa_discrete_studio || 0,
      done: d.aqa_discrete_studio || 0,
      last: last.aqa_discrete_studio || null,
      open: () => navigate('explore', { track: 'alevel_fm', board: 'AQA', module: 'Discrete' }),
    },
  ];
}

export async function renderTodayView(container) {
  const [data, cfMeta] = await Promise.all([
    api('/api/today'),
    ensureCoverFlowCounts(),
  ]);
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

  const upcomingExams = buildCountdownData();
  const nextExam = upcomingExams.find((x) => x.days >= 0) || null;
  const displayName = state.bootstrap?.account?.is_guest
    ? ''
    : `, ${state.bootstrap?.account?.display_name || ''}`;
  const dateFmt = new Date(`${data.date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
  const shelfItems = buildShelfCollections(cfMeta);
  let activeShelfIdx = typeof state._cfActiveIdx === 'number' ? state._cfActiveIdx : 3;
  activeShelfIdx = Math.max(0, Math.min(shelfItems.length - 1, activeShelfIdx));
  let shelfCollapsed = false;
  try { shelfCollapsed = localStorage.getItem('kmaths_shelf_collapsed') === '1'; } catch (_) {}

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

  if (dueCount > 0) {
    html += `
      <div class="banner-warn">
        <div>
          <div style="font-weight:600;">${data.is_sunday ? `Sunday Review Ready: ${dueCount} question${dueCount > 1 ? 's' : ''} due` : `Wrong Queue: ${dueCount} question${dueCount > 1 ? 's' : ''} due for Sunday (${data.upcoming_sunday})`}</div>
          <div class="section-sub">Wrong questions are scheduled 4 weeks out on a Sunday so you retry fresh.${scheduledUpcoming > 0 ? ` (${scheduledUpcoming} more scheduled for future Sundays.)` : ''}</div>
        </div>
        <button class="btn-primary btn-sm" id="go-sunday-btn">Open Due Wrong Bank (${dueCount})</button>
      </div>
    `;
  }

  html += `
    <div class="hero-strip mb-3">
      <div class="today-greeting-row">
        <div class="flex items-center gap-3">
          ${renderSvgRing(totalDaily ? doneDaily / totalDaily : 0, 60, 5, 'var(--ok)', `${doneDaily}/${totalDaily}`)}
          <div>
            <div class="muted" style="font-size:11.5px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;">${escHtml(dateFmt)}</div>
            <div style="font-size:21px;font-weight:800;letter-spacing:-0.02em;margin-top:2px;">${greetingForHour()}${escHtml(displayName)}</div>
            <div class="section-sub mt-1">14-day STEP rotation: <strong>${cov.covered_count} / ${cov.total_topics}</strong> topics covered (${covPct}%).</div>
          </div>
        </div>
        <div class="flex items-center gap-3 wrap">
          ${nextExam ? `
            <div class="countdown-hero-card" title="${escHtml(nextExam.date)}">
              <div class="countdown-hero-num">${nextExam.days === 0 ? 'TODAY' : nextExam.days}</div>
              <div>
                <div class="countdown-hero-label">${nextExam.days === 0 ? 'Exam Day' : 'days to go'}</div>
                <div style="font-size:13px;font-weight:700;">${escHtml(nextExam.label)}</div>
              </div>
            </div>
          ` : ''}
          <div class="flex items-center gap-2 wrap">
            <button class="btn btn-sm" id="go-matrix-btn">${ICONS.matrix} Paper Matrix</button>
            ${nextSlot?.question ? `<button class="btn-primary" id="continue-next-btn" data-qid="${escHtml(nextSlot.question.id)}">${ICONS.play} ${doneDaily === 0 ? 'Start Daily' : (doneDaily < totalDaily ? 'Continue Next' : 'Review First')}</button>` : ''}
          </div>
        </div>
      </div>
      <div class="progress-track">
        <div class="progress-fill" style="width:${covPct}%"></div>
      </div>
      ${buildCountdownHtml()}
    </div>
  `;

  // Interactive 3D Cover-Flow Library Carousel
  html += `
    <div class="coverflow-card" id="today-coverflow-card">
      <div class="cf-ambient-glow" id="cf-ambient-glow"></div>
      <div class="flex items-center justify-between gap-2" style="position:relative;z-index:2;">
        <div>
          <div style="font-size:13.5px;font-weight:700;letter-spacing:-0.01em;">Study Library Shelf</div>
          <div class="muted" style="font-size:11.5px;">Click any book to focus it, or click the center book to open.</div>
        </div>
        <button type="button" class="btn-ghost btn-sm" id="cf-toggle-btn" style="font-size:11.5px;">${shelfCollapsed ? 'Show Shelf' : 'Hide Shelf'}</button>
      </div>
      <div id="cf-body" class="${shelfCollapsed ? 'hidden' : ''}">
        <div class="coverflow-stage" id="cf-stage" tabindex="0" aria-label="Study Library 3D Carousel">
          <button type="button" class="cf-nav-btn prev" id="cf-prev-btn" aria-label="Previous book">${ICONS.chevronLeft}</button>
          ${shelfItems.map((it, idx) => `
            <button type="button" class="cf-book" data-cf-idx="${idx}" style="background:${it.grad};">
              <span class="cf-book-badge">${escHtml(it.badge)}</span>
              <div>
                <div class="cf-book-title">${escHtml(it.title)}</div>
                <div class="cf-book-sub">${escHtml(it.sub)}</div>
              </div>
              <div style="font-size:10.5px;opacity:0.86;font-weight:600;font-variant-numeric:tabular-nums;">${it.total.toLocaleString()} Qs</div>
            </button>
          `).join('')}
          <button type="button" class="cf-nav-btn next" id="cf-next-btn" aria-label="Next book">${ICONS.chevronRight}</button>
        </div>
        <div class="cf-meta-bar" id="cf-meta-bar"></div>
      </div>
    </div>
  `;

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

  // Wire 3D Cover-Flow Carousel
  const glowEl = container.querySelector('#cf-ambient-glow');
  const metaBar = container.querySelector('#cf-meta-bar');
  const books = Array.from(container.querySelectorAll('.cf-book'));
  const cfBody = container.querySelector('#cf-body');
  const cfToggle = container.querySelector('#cf-toggle-btn');

  const layoutCoverFlow = () => {
    const n = shelfItems.length;
    const active = shelfItems[activeShelfIdx];
    state._cfActiveIdx = activeShelfIdx;
    if (glowEl && active) {
      glowEl.style.background = `radial-gradient(circle, ${active.glow} 0%, transparent 68%)`;
    }
    books.forEach((el, idx) => {
      const diff = idx - activeShelfIdx;
      const absD = Math.abs(diff);
      const tx = diff * 116 + (diff === 0 ? 0 : Math.sign(diff) * 28);
      const tz = diff === 0 ? 90 : -absD * 55;
      const ry = diff === 0 ? 0 : (diff < 0 ? 34 : -34);
      const scale = diff === 0 ? 1.06 : Math.max(0.76, 1 - absD * 0.1);
      const opacity = absD > 3 ? 0 : (diff === 0 ? 1 : Math.max(0.42, 0.92 - absD * 0.18));
      el.style.transform = `translateX(${tx}px) translateZ(${tz}px) rotateY(${ry}deg) scale(${scale})`;
      el.style.zIndex = String(20 - absD);
      el.style.opacity = String(opacity);
      el.style.filter = diff === 0 ? 'none' : 'brightness(0.84)';
      el.setAttribute('aria-pressed', diff === 0 ? 'true' : 'false');
    });
    if (metaBar && active) {
      const pct = active.total > 0 ? active.done / active.total : 0;
      const resumeTitle = active.last?.title ? `Resume: ${active.last.title}` : 'Continue →';
      metaBar.innerHTML = `
        <div class="flex items-center gap-3">
          ${renderSvgRing(pct, 46, 4.2, active.glow)}
          <div>
            <div style="font-size:15.5px;font-weight:800;letter-spacing:-0.015em;">${escHtml(active.title)}</div>
            <div class="muted" style="font-size:12px;">${escHtml(active.sub)} · <strong>${active.done}</strong> / ${active.total.toLocaleString()} solved</div>
          </div>
        </div>
        <div class="flex items-center gap-2 wrap">
          <button type="button" class="btn btn-sm" id="cf-open-btn">Open Library</button>
          <button type="button" class="btn-primary btn-sm" id="cf-continue-btn" style="background:${active.glow};border-color:${active.glow};">${escHtml(resumeTitle.length > 34 ? `${resumeTitle.slice(0, 32)}…` : resumeTitle)}</button>
        </div>
      `;
      metaBar.querySelector('#cf-open-btn')?.addEventListener('click', () => active.open());
      metaBar.querySelector('#cf-continue-btn')?.addEventListener('click', () => {
        if (active.last?.qid) {
          openQuestionInSolve(active.last.qid, { sourceMode: active.last.sourceMode || 'explore' });
        } else {
          active.open();
        }
      });
    }
    void n;
  };
  layoutCoverFlow();

  books.forEach((el, idx) => {
    el.addEventListener('click', () => {
      if (idx === activeShelfIdx) {
        shelfItems[idx].open();
      } else {
        activeShelfIdx = idx;
        layoutCoverFlow();
      }
    });
  });
  container.querySelector('#cf-prev-btn')?.addEventListener('click', () => {
    activeShelfIdx = (activeShelfIdx - 1 + shelfItems.length) % shelfItems.length;
    layoutCoverFlow();
  });
  container.querySelector('#cf-next-btn')?.addEventListener('click', () => {
    activeShelfIdx = (activeShelfIdx + 1) % shelfItems.length;
    layoutCoverFlow();
  });
  container.querySelector('#cf-stage')?.addEventListener('keydown', (ev) => {
    if (ev.key === 'ArrowLeft') {
      ev.preventDefault();
      activeShelfIdx = (activeShelfIdx - 1 + shelfItems.length) % shelfItems.length;
      layoutCoverFlow();
    } else if (ev.key === 'ArrowRight') {
      ev.preventDefault();
      activeShelfIdx = (activeShelfIdx + 1) % shelfItems.length;
      layoutCoverFlow();
    } else if (ev.key === 'Enter') {
      shelfItems[activeShelfIdx].open();
    }
  });
  cfToggle?.addEventListener('click', () => {
    shelfCollapsed = !shelfCollapsed;
    cfBody?.classList.toggle('hidden', shelfCollapsed);
    cfToggle.textContent = shelfCollapsed ? 'Show Shelf' : 'Hide Shelf';
    try { localStorage.setItem('kmaths_shelf_collapsed', shelfCollapsed ? '1' : '0'); } catch (_) {}
    if (!shelfCollapsed) layoutCoverFlow();
  });

  container.querySelector('#today-create-acct-btn')?.addEventListener('click', () => showAccountModal('register'));
  container.querySelector('#today-signin-btn')?.addEventListener('click', () => showAccountModal('login'));
  container.querySelector('#go-sunday-btn')?.addEventListener('click', () => navigate('sunday', { dueFilter: 'due' }));
  container.querySelector('#go-matrix-btn')?.addEventListener('click', () => navigate('analytics', { subTab: 'matrix' }));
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
