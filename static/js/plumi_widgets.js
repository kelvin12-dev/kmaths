// Shared UI shell widgets (kcompsci & kmaths):
// 1) Persisted 3-Way UI Switcher (Scenic | Notebook | Plain) × Theme (Light | Dark)
// 2) Topbar Daily Study Timer + Pomodoro / Lock-In Focus Mode + Streak Pill + Streak Freeze
// 3) Weekly Study Planner Calendar Card & Modal
// 4) 4-Tier Specification Mastery Tier Helper

function todayKey(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function computeMasteryTier(attempts, avgPct) {
  const n = Number(attempts || 0);
  const p = Number(avgPct ?? 0);
  if (n <= 0 || avgPct == null) return { cls: 'plumi-tier-unseen', label: 'Unseen', order: 2 };
  if (p < 50) return { cls: 'plumi-tier-needs', label: 'Needs work', order: 0 };
  if (p < 70) return { cls: 'plumi-tier-rusty', label: 'Rusty', order: 1 };
  if (p >= 85 && n >= 2) return { cls: 'plumi-tier-strong', label: 'Strong', order: 4 };
  if (p >= 80 && n >= 3) return { cls: 'plumi-tier-strong', label: 'Strong', order: 4 };
  return { cls: 'plumi-tier-dev', label: 'Developing', order: 3 };
}

export function getMetaThemeColor(style, theme) {
  if (style === 'scenic' || style === 'plumi') return theme === 'dark' ? '#131F33' : '#DCE7F5';
  if (style === 'notebook') return theme === 'dark' ? '#1F1A18' : '#F6EFE1';
  if (style === 'ultra') return theme === 'dark' ? '#050508' : '#EDF1F8';
  return theme === 'dark' ? '#0B0E14' : '#F7F6F2';
}

export function getStoredUiStyle(appKey) {
  try {
    if (localStorage.getItem('kmaths_ultra_study_mode_v1') === '1') {
      localStorage.setItem(`${appKey}_ui_style_v2`, 'ultra');
    }
    localStorage.removeItem('kmaths_ultra_study_mode_v1');
    let s = localStorage.getItem(`${appKey}_ui_style_v2`);
    if (s === 'plumi') s = 'scenic';
    if (s === 'scenic' || s === 'notebook' || s === 'plain' || s === 'ultra') return s;
  } catch (_) {}
  return 'scenic';
}

export function applyUiStyle(appKey, style, { emit = true } = {}) {
  const s = style === 'plumi' ? 'scenic' : style;
  const valid = (s === 'scenic' || s === 'notebook' || s === 'plain' || s === 'ultra') ? s : 'scenic';
  document.body.dataset.style = valid;
  try { localStorage.setItem(`${appKey}_ui_style_v2`, valid); } catch (_) {}
  syncThemeMetaAndButtons(appKey);
  if (emit) {
    window.dispatchEvent(new CustomEvent('kstudio:stylechange', { detail: { style: valid, appKey } }));
  }
}

export function getStoredStudyMinutesWeek(appKey) {
  let totalSec = 0;
  try {
    const raw = JSON.parse(localStorage.getItem(`${appKey}_study_time_v1`) || '{}');
    const days = raw.days || {};
    const now = new Date();
    const isoDay = (now.getDay() + 6) % 7;
    const mon = new Date(now);
    mon.setDate(now.getDate() - isoDay);
    for (let i = 0; i < 7; i += 1) {
      const d = new Date(mon);
      d.setDate(mon.getDate() + i);
      totalSec += Number(days[todayKey(d)] || 0);
    }
  } catch (_) {}
  return Math.floor(totalSec / 60);
}

export function renderPlumiWeeklyCalendarHtml(appKey) {
  const PLAN_KEY = `${appKey}_week_plan_v1`;
  let plan = {};
  try { plan = JSON.parse(localStorage.getItem(PLAN_KEY) || '{}') || {}; } catch (_) {}
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const isoToday = (now.getDay() + 6) % 7;
  const mon = new Date(now);
  mon.setDate(now.getDate() - isoToday);
  const names = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
  const days = names.map((nm, i) => {
    const dt = new Date(mon);
    dt.setDate(mon.getDate() + i);
    const key = todayKey(dt);
    return { nm, num: dt.getDate(), key, isToday: i === isoToday, items: Array.isArray(plan[key]) ? plan[key] : [] };
  });
  const hasAny = days.some((d) => d.items.length > 0);
  const minsWk = getStoredStudyMinutesWeek(appKey);

  return `
    <div class="plumi-week-card">
      <div class="flex items-center justify-between wrap gap-2 mb-2">
        <div style="display:flex;align-items:baseline;gap:8px;">
          <strong style="font-size:15px;">This week</strong>
          <span class="muted" style="font-size:12px;">${minsWk}m studied</span>
        </div>
        <button type="button" class="btn btn-sm" id="plumi-make-plan-top-btn" style="padding:3px 10px;font-size:11.5px;">${hasAny ? 'Edit plan' : 'Make a plan'}</button>
      </div>
      <div class="plumi-week-grid">
        ${days.map((d) => `
          <div class="plumi-week-col ${d.isToday ? 'today' : ''}">
            <span class="plumi-week-dayname">${d.nm}</span>
            <span class="plumi-week-daynum">${d.num}</span>
            ${d.items.map((it) => `<span class="plumi-week-pill" title="${String(it).replace(/"/g, '&quot;')}">${String(it)}</span>`).join('')}
          </div>
        `).join('')}
        ${!hasAny ? `
          <div style="grid-column:1 / -1;text-align:center;margin-top:4px;padding:12px 8px 6px;pointer-events:none;z-index:2;display:flex;flex-direction:column;align-items:center;gap:5px;">
            <div style="width:32px;height:32px;border-radius:9px;background:#DCEAF8;border:1.5px solid var(--border);display:inline-flex;align-items:center;justify-content:center;font-size:15px;">📅</div>
            <div style="font-weight:750;font-size:13.5px;color:var(--ink);">Nothing on your calendar yet</div>
            <div class="muted" style="font-size:12px;">Make a study plan and your week shows here.</div>
            <button type="button" class="btn-primary btn-sm" id="plumi-make-plan-btn" style="pointer-events:auto;margin-top:4px;">Make a plan</button>
          </div>
        ` : ''}
      </div>
    </div>
  `;
}

export function wirePlumiWeeklyCalendar(container, appKey, openModal, closeModal, onRefresh, presets = []) {
  const PLAN_KEY = `${appKey}_week_plan_v1`;
  const openPlanner = () => {
    let plan = {};
    try { plan = JSON.parse(localStorage.getItem(PLAN_KEY) || '{}') || {}; } catch (_) {}
    const now = new Date();
    const isoToday = (now.getDay() + 6) % 7;
    const mon = new Date(now);
    mon.setDate(now.getDate() - isoToday);
    const names = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const weekDays = names.map((nm, i) => {
      const dt = new Date(mon);
      dt.setDate(mon.getDate() + i);
      return { nm, label: `${nm} ${dt.getDate()}`, key: todayKey(dt) };
    });

    openModal('Weekly Study Plan', `
      <div class="muted" style="font-size:12.5px;margin-bottom:10px;">Pick a quick auto-schedule or type your own focus blocks for each day.</div>
      <div class="flex gap-2 wrap mb-3">
        <button type="button" class="btn-primary btn-sm" id="pp-auto-btn">Auto-fill Balanced Week</button>
        <button type="button" class="btn-ghost btn-sm" id="pp-clear-btn">Clear Week</button>
      </div>
      <div style="display:flex;flex-direction:column;gap:8px;max-height:46vh;overflow-y:auto;">
        ${weekDays.map((d) => `
          <div style="display:flex;align-items:center;gap:10px;">
            <strong style="width:62px;font-size:12.5px;">${d.label}</strong>
            <input type="text" data-plan-day="${d.key}" value="${(plan[d.key] || []).join(', ').replace(/"/g, '&quot;')}" placeholder="e.g. Daily Set, Past Paper Qs" style="flex:1;" />
          </div>
        `).join('')}
      </div>
      <div class="flex justify-end mt-3"><button type="button" class="btn-primary btn-sm" id="pp-save-btn">Save Plan</button></div>
    `);

    document.getElementById('pp-auto-btn')?.addEventListener('click', () => {
      const def = presets.length ? presets : ['Daily Questions', 'STEP Pure Drill', 'FM Stats & Discrete', 'Past Paper Qs', 'Weak Topic Drill', 'Mock Timed Set', 'Sunday Wrong Bank'];
      weekDays.forEach((d, idx) => {
        const inp = document.querySelector(`[data-plan-day="${d.key}"]`);
        if (inp) inp.value = def[idx % def.length];
      });
    });
    document.getElementById('pp-clear-btn')?.addEventListener('click', () => {
      document.querySelectorAll('[data-plan-day]').forEach((inp) => { inp.value = ''; });
    });
    document.getElementById('pp-save-btn')?.addEventListener('click', () => {
      const out = {};
      document.querySelectorAll('[data-plan-day]').forEach((inp) => {
        const parts = inp.value.split(',').map((s) => s.trim()).filter(Boolean);
        if (parts.length) out[inp.dataset.planDay] = parts;
      });
      try { localStorage.setItem(PLAN_KEY, JSON.stringify(out)); } catch (_) {}
      closeModal();
      if (onRefresh) onRefresh();
    });
  };
  container.querySelector('#plumi-make-plan-btn')?.addEventListener('click', openPlanner);
  container.querySelector('#plumi-make-plan-top-btn')?.addEventListener('click', openPlanner);
}

export function syncThemeMetaAndButtons(appKey) {
  const style = document.body.dataset.style || 'scenic';
  const theme = document.body.dataset.theme || 'light';
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', getMetaThemeColor(style, theme));
  ['topbar-style-select', 'sidebar-style-select'].forEach((id) => {
    const sel = document.getElementById(id);
    if (sel && sel.value !== style) sel.value = style;
  });
}

export function initPlumiShell({ appKey = 'kmaths' } = {}) {
  if (window.__plumiShellMounted === appKey) return;
  window.__plumiShellMounted = appKey;

  // 1. Apply saved visual style (persists across reloads; default = 'scenic' + 'light')
  const savedStyle = getStoredUiStyle(appKey);
  applyUiStyle(appKey, savedStyle, { emit: false });

  const onSelectStyle = (e) => applyUiStyle(appKey, e.target.value, { emit: true });
  document.getElementById('topbar-style-select')?.addEventListener('change', onSelectStyle);
  document.getElementById('sidebar-style-select')?.addEventListener('change', onSelectStyle);
  document.getElementById('theme-toggle-btn')?.addEventListener('click', () => setTimeout(() => syncThemeMetaAndButtons(appKey), 10));
  document.getElementById('topbar-theme-btn')?.addEventListener('click', () => setTimeout(() => syncThemeMetaAndButtons(appKey), 10));

  // Topbar streak pill (shown in Scenic UI)
  const actionsBar = document.getElementById('topbar-actions');
  if (actionsBar && !document.getElementById('plumi-top-streak')) {
    const streakPill = document.createElement('span');
    streakPill.id = 'plumi-top-streak';
    streakPill.className = 'plumi-top-streak';
    streakPill.title = 'Current Study Streak';
    streakPill.textContent = '🔥 0';
    const ref = document.getElementById('global-search-btn');
    if (ref && ref.parentNode === actionsBar) actionsBar.insertBefore(streakPill, ref);
    else actionsBar.prepend(streakPill);
    const syncStreak = () => {
      const txt = (document.getElementById('sidebar-streak')?.textContent || '0').trim();
      const num = (txt.match(/\d+/) || ['0'])[0];
      streakPill.textContent = `🔥 ${num}`;
    };
    syncStreak();
    setInterval(syncStreak, 3000);
  }

  // 2. Topbar Study Timer + Pomodoro + Lock-In + Streak Freeze
  const STORE_KEY = `${appKey}_study_time_v1`;
  let timeStore = { days: {}, goalMin: 60, freezes: 2 };
  try {
    const parsed = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
    if (parsed && typeof parsed === 'object') {
      timeStore = {
        days: parsed.days && typeof parsed.days === 'object' ? parsed.days : {},
        goalMin: Number(parsed.goalMin || 60),
        freezes: Number.isFinite(parsed.freezes) ? parsed.freezes : 2,
      };
    }
  } catch (_) {}
  const saveStore = () => {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(timeStore)); } catch (_) {}
  };

  let lastActiveTs = Date.now();
  const markActive = () => { lastActiveTs = Date.now(); };
  ['mousemove', 'keydown', 'click', 'scroll', 'touchstart'].forEach((ev) => {
    document.addEventListener(ev, markActive, { passive: true });
  });

  let pomoRemaining = 0;
  let pomoRunning = false;
  let pomoTotal = 1500;
  let lockInOn = false;

  if (actionsBar && !document.getElementById('plumi-timer-btn')) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'plumi-timer-btn';
    btn.className = 'plumi-timer-btn';
    btn.title = 'Daily Study Timer, Pomodoro & Lock-In Focus Mode';
    const searchBtn = document.getElementById('global-search-btn');
    if (searchBtn && searchBtn.parentNode === actionsBar) actionsBar.insertBefore(btn, searchBtn);
    else actionsBar.prepend(btn);
  }

  const streakBox = document.querySelector('.streak-box');
  if (streakBox && !document.getElementById('plumi-freeze-pill')) {
    const pill = document.createElement('span');
    pill.id = 'plumi-freeze-pill';
    pill.className = 'plumi-freeze-badge';
    pill.title = 'Streak Freeze Shields — earn +1 each day you study 30+ min';
    pill.textContent = `❄ ${timeStore.freezes}`;
    streakBox.appendChild(pill);
  }

  let popEl = document.getElementById('plumi-timer-popover');
  if (!popEl) {
    popEl = document.createElement('div');
    popEl.id = 'plumi-timer-popover';
    popEl.className = 'plumi-timer-popover hidden';
    document.body.appendChild(popEl);
  }

  const fmtMMSS = (sec) => {
    const s = Math.max(0, Math.floor(sec));
    return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  };
  const getTodaySec = () => Number(timeStore.days[todayKey()] || 0);

  const renderTimerBtn = () => {
    const btn = document.getElementById('plumi-timer-btn');
    if (!btn) return;
    const mins = Math.floor(getTodaySec() / 60);
    btn.classList.toggle('running', pomoRunning);
    btn.classList.toggle('lock-on', lockInOn);
    if (pomoRunning || pomoRemaining > 0) {
      btn.innerHTML = `<span>${lockInOn ? '🔒' : '⏱'}</span><span>${fmtMMSS(pomoRemaining)}</span>`;
    } else {
      btn.innerHTML = `<span>${lockInOn ? '🔒' : '⏱'}</span><span>${mins}m</span><span class="ptl-text" style="font-weight:500;opacity:0.78;">today</span>`;
    }
    const freezePill = document.getElementById('plumi-freeze-pill');
    if (freezePill) freezePill.textContent = `❄ ${timeStore.freezes}`;
  };

  const renderPopover = () => {
    const todaySec = getTodaySec();
    const todayMin = Math.floor(todaySec / 60);
    const goalPct = Math.min(100, Math.round((todayMin / Math.max(1, timeStore.goalMin)) * 100));
    const dayLabels = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
    const week = [];
    for (let i = 6; i >= 0; i -= 1) {
      const dt = new Date();
      dt.setDate(dt.getDate() - i);
      const key = todayKey(dt);
      week.push({ lbl: dayLabels[dt.getDay()], mins: Math.floor((timeStore.days[key] || 0) / 60), isToday: i === 0 });
    }
    const maxMin = Math.max(15, ...week.map((w) => w.mins));

    popEl.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
        <strong style="font-size:13.5px;">Study Timer &amp; Focus</strong>
        <button type="button" class="btn-ghost btn-sm" id="pt-close-btn" style="padding:2px 7px;">✕</button>
      </div>
      <div class="plumi-pop-clock">${pomoRemaining > 0 || pomoRunning ? fmtMMSS(pomoRemaining) : `${todayMin}m ${(todaySec % 60)}s`}</div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;">
        <button type="button" class="btn btn-sm" data-pomo="900">15m</button>
        <button type="button" class="btn btn-sm" data-pomo="1500">25m</button>
        <button type="button" class="btn btn-sm" data-pomo="3000">50m</button>
        ${pomoRunning ? `<button type="button" class="btn-primary btn-sm" id="pt-pause-btn">Pause</button>` : (pomoRemaining > 0 ? `<button type="button" class="btn-primary btn-sm" id="pt-resume-btn">Resume</button>` : '')}
        ${pomoRemaining > 0 ? `<button type="button" class="btn-ghost btn-sm" id="pt-reset-btn">Reset</button>` : ''}
      </div>
      <button type="button" class="${lockInOn ? 'btn-primary' : 'btn'} btn-sm full-width" id="pt-lockin-btn" style="margin-bottom:10px;">
        ${lockInOn ? '🔓 Exit Lock-In Focus Mode' : '🔒 Lock In (Minimal Focus Mode)'}
      </button>
      <div style="border-top:1.5px dashed var(--border-soft, var(--border));padding-top:10px;">
        <div style="display:flex;justify-content:space-between;font-size:11.5px;margin-bottom:4px;">
          <span><strong>Today:</strong> ${todayMin} / ${timeStore.goalMin} min (${goalPct}%)</span>
          <span class="plumi-freeze-badge">❄ ${timeStore.freezes} shields</span>
        </div>
        <div class="progress-track" style="height:7px;margin-bottom:6px;"><div class="progress-fill" style="width:${goalPct}%;"></div></div>
        <div style="display:flex;align-items:center;gap:6px;font-size:11px;color:var(--muted);margin-bottom:4px;">
          <span>Goal:</span>
          ${[30, 45, 60, 90].map((g) => `<button type="button" class="btn-ghost btn-sm" data-goal="${g}" style="padding:1px 6px;font-size:11px;${timeStore.goalMin === g ? 'font-weight:800;color:var(--accent);' : ''}">${g}m</button>`).join('')}
        </div>
        <div class="plumi-week-bars">
          ${week.map((w) => `
            <div class="plumi-week-bar-col" title="${w.mins}m">
              <div class="plumi-week-bar ${w.isToday ? 'today' : ''}" style="height:${Math.max(8, Math.round((w.mins / maxMin) * 100))}%;"></div>
              <span class="plumi-week-lbl">${w.lbl}</span>
            </div>
          `).join('')}
        </div>
      </div>
    `;

    popEl.querySelector('#pt-close-btn')?.addEventListener('click', () => popEl.classList.add('hidden'));
    popEl.querySelectorAll('[data-pomo]').forEach((b) => b.addEventListener('click', () => {
      pomoTotal = Number(b.dataset.pomo);
      pomoRemaining = pomoTotal;
      pomoRunning = true;
      renderTimerBtn();
      renderPopover();
    }));
    popEl.querySelector('#pt-pause-btn')?.addEventListener('click', () => { pomoRunning = false; renderTimerBtn(); renderPopover(); });
    popEl.querySelector('#pt-resume-btn')?.addEventListener('click', () => { pomoRunning = true; renderTimerBtn(); renderPopover(); });
    popEl.querySelector('#pt-reset-btn')?.addEventListener('click', () => { pomoRunning = false; pomoRemaining = 0; renderTimerBtn(); renderPopover(); });
    popEl.querySelector('#pt-lockin-btn')?.addEventListener('click', () => {
      lockInOn = !lockInOn;
      document.body.classList.toggle('plumi-lock-in', lockInOn);
      renderTimerBtn();
      renderPopover();
    });
    popEl.querySelectorAll('[data-goal]').forEach((b) => b.addEventListener('click', () => {
      timeStore.goalMin = Number(b.dataset.goal);
      saveStore();
      renderPopover();
    }));
  };

  document.getElementById('plumi-timer-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    const closed = popEl.classList.toggle('hidden');
    if (!closed) renderPopover();
  });
  document.addEventListener('click', (e) => {
    if (!popEl.classList.contains('hidden') && !e.target.closest('#plumi-timer-popover') && !e.target.closest('#plumi-timer-btn')) {
      popEl.classList.add('hidden');
    }
  });

  setInterval(() => {
    const active = document.visibilityState === 'visible' && ((Date.now() - lastActiveTs < 180000) || pomoRunning);
    if (active) {
      const k = todayKey();
      const prev = Number(timeStore.days[k] || 0);
      timeStore.days[k] = prev + 1;
      if (prev === 1799) timeStore.freezes = Math.min(5, timeStore.freezes + 1);
      if (timeStore.days[k] % 15 === 0) saveStore();
    }
    if (pomoRunning && pomoRemaining > 0) {
      pomoRemaining -= 1;
      if (pomoRemaining === 0) { pomoRunning = false; saveStore(); }
    }
    renderTimerBtn();
    if (!popEl.classList.contains('hidden')) {
      const clk = popEl.querySelector('.plumi-pop-clock');
      if (clk) {
        const s = getTodaySec();
        clk.textContent = (pomoRemaining > 0 || pomoRunning) ? fmtMMSS(pomoRemaining) : `${Math.floor(s / 60)}m ${s % 60}s`;
      }
    }
  }, 1000);
  renderTimerBtn();
}
