// Shared Plumi-inspired shell widgets:
// 1) Style Switcher (Notebook | Plain) × Theme (Light | Dark)
// 2) Topbar Daily Study Timer + Pomodoro / Lock-In Focus Mode + Streak Freeze (❄)
// 3) Docked Casio-style Scientific & Programmer (Base-N) Calculator (zero eval!)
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
  if (style === 'plumi') return theme === 'dark' ? '#131F33' : '#DCE7F5';
  if (style === 'notebook') return theme === 'dark' ? '#1F1A18' : '#F6EFE1';
  return theme === 'dark' ? '#0B0E14' : '#F7F6F2';
}

export function getStoredUiStyle(appKey) {
  try {
    const s = localStorage.getItem(`${appKey}_ui_style_v2`);
    if (s === 'plumi' || s === 'notebook' || s === 'plain') return s;
  } catch (_) {}
  return 'plumi';
}

export function applyUiStyle(appKey, style, { emit = true } = {}) {
  const valid = (style === 'plumi' || style === 'notebook' || style === 'plain') ? style : 'plumi';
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
  const style = document.body.dataset.style || 'plumi';
  const theme = document.body.dataset.theme || 'light';
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', getMetaThemeColor(style, theme));
  ['topbar-style-select', 'sidebar-style-select'].forEach((id) => {
    const sel = document.getElementById(id);
    if (sel && sel.value !== style) sel.value = style;
  });
}

// ── Safe Shunting-Yard Scientific Math Evaluator (zero eval / Function) ──
function fact(n) {
  if (!Number.isFinite(n) || n < 0 || Math.floor(n) !== n || n > 170) return NaN;
  let r = 1;
  for (let i = 2; i <= n; i += 1) r *= i;
  return r;
}

function nCr(n, r) {
  if (n < 0 || r < 0 || r > n || Math.floor(n) !== n || Math.floor(r) !== r) return NaN;
  r = Math.min(r, n - r);
  let res = 1;
  for (let i = 1; i <= r; i += 1) res = (res * (n - r + i)) / i;
  return Math.round(res);
}

function nPr(n, r) {
  if (n < 0 || r < 0 || r > n || Math.floor(n) !== n || Math.floor(r) !== r) return NaN;
  let res = 1;
  for (let i = 0; i < r; i += 1) res *= (n - i);
  return res;
}

export function evalScientificExpr(raw, { deg = false, ans = 0 } = {}) {
  const s = String(raw || '')
    .replace(/\s+/g, '')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .replace(/π/g, 'pi')
    .replace(/√/g, 'sqrt');
  if (!s) return { ok: true, value: 0 };

  const tokens = [];
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (/[0-9.]/.test(ch)) {
      let j = i;
      while (j < s.length && /[0-9.]/.test(s[j])) j += 1;
      const num = parseFloat(s.slice(i, j));
      if (!Number.isFinite(num)) return { ok: false, error: 'Bad number' };
      tokens.push({ t: 'num', v: num });
      i = j;
    } else if (/[a-zA-Z]/.test(ch)) {
      let j = i;
      while (j < s.length && /[a-zA-Z]/.test(s[j])) j += 1;
      const id = s.slice(i, j).toLowerCase();
      if (id === 'pi') tokens.push({ t: 'num', v: Math.PI });
      else if (id === 'e') tokens.push({ t: 'num', v: Math.E });
      else if (id === 'ans') tokens.push({ t: 'num', v: Number(ans) || 0 });
      else tokens.push({ t: 'fn', v: id });
      i = j;
    } else if ('+-*/^!(),'.includes(ch)) {
      tokens.push({ t: ch, v: ch });
      i += 1;
    } else {
      return { ok: false, error: `Unknown '${ch}'` };
    }
  }

  const norm = [];
  for (let k = 0; k < tokens.length; k += 1) {
    const tok = tokens[k];
    const prev = norm[norm.length - 1];
    if (prev && (prev.t === 'num' || prev.t === ')' || prev.t === '!') && (tok.t === 'num' || tok.t === 'fn' || tok.t === '(')) {
      norm.push({ t: '*', v: '*' });
    }
    norm.push(tok);
  }

  let pos = 0;
  const peek = () => norm[pos];
  const eat = () => norm[pos++];
  const toRad = (x) => (deg ? (x * Math.PI) / 180 : x);
  const fromRad = (x) => (deg ? (x * 180) / Math.PI : x);

  function parseExpr() {
    let left = parseTerm();
    while (peek() && (peek().t === '+' || peek().t === '-')) {
      const op = eat().t;
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseTerm() {
    let left = parseUnary();
    while (peek() && (peek().t === '*' || peek().t === '/')) {
      const op = eat().t;
      const right = parseUnary();
      left = op === '*' ? left * right : left / right;
    }
    return left;
  }

  function parseUnary() {
    if (peek() && peek().t === '-') { eat(); return -parseUnary(); }
    if (peek() && peek().t === '+') { eat(); return parseUnary(); }
    return parsePow();
  }

  function parsePow() {
    let base = parsePostfix();
    if (peek() && peek().t === '^') {
      eat();
      const exp = parseUnary();
      base = Math.pow(base, exp);
    }
    return base;
  }

  function parsePostfix() {
    let val = parsePrimary();
    while (peek() && peek().t === '!') {
      eat();
      val = fact(val);
    }
    return val;
  }

  function parsePrimary() {
    const tok = peek();
    if (!tok) throw new Error('Incomplete');
    if (tok.t === 'num') { eat(); return tok.v; }
    if (tok.t === '(') {
      eat();
      const v = parseExpr();
      if (!peek() || peek().t !== ')') throw new Error('Missing )');
      eat();
      return v;
    }
    if (tok.t === 'fn') {
      const fn = eat().v;
      if (!peek() || peek().t !== '(') throw new Error(`Use ${fn}(...)`);
      eat();
      const args = [parseExpr()];
      while (peek() && peek().t === ',') { eat(); args.push(parseExpr()); }
      if (!peek() || peek().t !== ')') throw new Error('Missing )');
      eat();
      const a = args[0];
      const b = args[1];
      switch (fn) {
        case 'sin': return Math.sin(toRad(a));
        case 'cos': return Math.cos(toRad(a));
        case 'tan': return Math.tan(toRad(a));
        case 'asin': return fromRad(Math.asin(a));
        case 'acos': return fromRad(Math.acos(a));
        case 'atan': return fromRad(Math.atan(a));
        case 'sinh': return Math.sinh(a);
        case 'cosh': return Math.cosh(a);
        case 'tanh': return Math.tanh(a);
        case 'ln': return Math.log(a);
        case 'log': return Math.log10(a);
        case 'sqrt': return Math.sqrt(a);
        case 'abs': return Math.abs(a);
        case 'exp': return Math.exp(a);
        case 'ncr': return nCr(a, b);
        case 'npr': return nPr(a, b);
        case 'mod': return a % b;
        default: throw new Error(`Unknown fn ${fn}`);
      }
    }
    throw new Error('Syntax error');
  }

  try {
    const value = parseExpr();
    if (pos < norm.length) return { ok: false, error: 'Syntax error' };
    if (!Number.isFinite(value)) return { ok: false, error: 'Math error' };
    const clean = Math.abs(value) < 1e-12 ? 0 : value;
    return { ok: true, value: clean };
  } catch (err) {
    return { ok: false, error: err.message || 'Syntax error' };
  }
}

function fmtCalcVal(v) {
  if (!Number.isFinite(v)) return 'Math Error';
  if (Math.abs(v) !== 0 && (Math.abs(v) >= 1e12 || Math.abs(v) < 1e-7)) {
    return v.toExponential(6).replace(/\.?0+e/, 'e');
  }
  return String(Number(v.toPrecision(12)));
}

function groupBin(binStr, bits) {
  const pad = binStr.padStart(bits, '0').slice(-bits);
  return pad.replace(/(.{4})(?=.)/g, '$1 ');
}

function toSigned(val, bits) {
  const mask = (1 << bits) - 1;
  const u = val & mask;
  const signBit = 1 << (bits - 1);
  return u & signBit ? u - (1 << bits) : u;
}

export function initPlumiShell({ appKey = 'kmaths', defaultCalcMode = 'sci' } = {}) {
  if (window.__plumiShellMounted === appKey) return;
  window.__plumiShellMounted = appKey;

  // 1. Apply saved visual style (persists across reloads; default = 'plumi' + 'light')
  const savedStyle = getStoredUiStyle(appKey);
  applyUiStyle(appKey, savedStyle, { emit: false });

  const onSelectStyle = (e) => applyUiStyle(appKey, e.target.value, { emit: true });
  document.getElementById('topbar-style-select')?.addEventListener('change', onSelectStyle);
  document.getElementById('sidebar-style-select')?.addEventListener('change', onSelectStyle);
  document.getElementById('theme-toggle-btn')?.addEventListener('click', () => setTimeout(() => syncThemeMetaAndButtons(appKey), 10));
  document.getElementById('topbar-theme-btn')?.addEventListener('click', () => setTimeout(() => syncThemeMetaAndButtons(appKey), 10));

  // Ambient Focus Audio (Web Audio cozy brown-noise rain, zero external files)
  const actionsBarPre = document.getElementById('topbar-actions');
  let audioCtx = null;
  let audioNode = null;
  let audioOn = false;
  if (actionsBarPre && !document.getElementById('plumi-top-streak')) {
    const streakPill = document.createElement('span');
    streakPill.id = 'plumi-top-streak';
    streakPill.className = 'plumi-top-streak';
    streakPill.title = 'Current Study Streak';
    streakPill.textContent = '🔥 0';
    const ref = document.getElementById('global-search-btn');
    if (ref && ref.parentNode === actionsBarPre) actionsBarPre.insertBefore(streakPill, ref);
    else actionsBarPre.prepend(streakPill);
    const syncStreak = () => {
      const txt = (document.getElementById('sidebar-streak')?.textContent || '0').trim();
      const num = (txt.match(/\d+/) || ['0'])[0];
      streakPill.textContent = `🔥 ${num}`;
    };
    syncStreak();
    setInterval(syncStreak, 3000);
  }
  if (actionsBarPre && !document.getElementById('plumi-top-audio')) {
    const audBtn = document.createElement('button');
    audBtn.type = 'button';
    audBtn.id = 'plumi-top-audio';
    audBtn.className = 'plumi-top-audio';
    audBtn.title = 'Toggle Cozy Ambient Rain Focus Sound';
    audBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3z"/><path d="M3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"/></svg>';
    const ref = document.getElementById('global-search-btn');
    if (ref && ref.parentNode === actionsBarPre) actionsBarPre.insertBefore(audBtn, ref);
    else actionsBarPre.prepend(audBtn);
    audBtn.addEventListener('click', () => {
      audioOn = !audioOn;
      audBtn.classList.toggle('playing', audioOn);
      try {
        if (audioOn) {
          audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
          const bufSize = 2 * audioCtx.sampleRate;
          const noiseBuf = audioCtx.createBuffer(1, bufSize, audioCtx.sampleRate);
          const data = noiseBuf.getChannelData(0);
          let lastOut = 0;
          for (let i = 0; i < bufSize; i += 1) {
            const white = Math.random() * 2 - 1;
            data[i] = (lastOut + 0.02 * white) / 1.02;
            lastOut = data[i];
            data[i] *= 0.22;
          }
          const src = audioCtx.createBufferSource();
          src.buffer = noiseBuf;
          src.loop = true;
          const filt = audioCtx.createBiquadFilter();
          filt.type = 'lowpass';
          filt.frequency.value = 520;
          src.connect(filt);
          filt.connect(audioCtx.destination);
          src.start();
          audioNode = src;
        } else if (audioNode) {
          audioNode.stop();
          audioNode = null;
        }
      } catch (_) {}
    });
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

  const actionsBar = document.getElementById('topbar-actions');
  if (actionsBar && !document.getElementById('plumi-timer-btn')) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'plumi-timer-btn';
    btn.className = 'plumi-timer-btn';
    btn.title = 'Daily Study Timer, Pomodoro & Lock-In Focus Mode';
    const searchBtn = document.getElementById('global-search-btn');
    if (searchBtn && searchBtn.parentNode === actionsBar) {
      actionsBar.insertBefore(btn, searchBtn);
    } else {
      actionsBar.prepend(btn);
    }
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
    const m = Math.floor(s / 60);
    return `${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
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
    const open = popEl.classList.toggle('hidden');
    if (!open) renderPopover();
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
      if (prev === 1799) {
        timeStore.freezes = Math.min(5, timeStore.freezes + 1);
      }
      if (timeStore.days[k] % 15 === 0) saveStore();
    }
    if (pomoRunning && pomoRemaining > 0) {
      pomoRemaining -= 1;
      if (pomoRemaining === 0) {
        pomoRunning = false;
        saveStore();
      }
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

  // 3. Docked Right-Edge Casio Scientific + Base-N Calculator
  let calcTab = document.getElementById('plumi-calc-tab');
  if (!calcTab) {
    calcTab = document.createElement('button');
    calcTab.type = 'button';
    calcTab.id = 'plumi-calc-tab';
    calcTab.className = 'plumi-calc-tab';
    calcTab.title = 'Open Scientific & Programmer Calculator (Alt+C)';
    calcTab.innerHTML = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="2" width="16" height="20" rx="2"/><line x1="8" y1="6" x2="16" y2="6"/><line x1="8" y1="11" x2="8.01" y2="11"/><line x1="12" y1="11" x2="12.01" y2="11"/><line x1="16" y1="11" x2="16.01" y2="11"/><line x1="8" y1="15" x2="8.01" y2="15"/><line x1="12" y1="15" x2="12.01" y2="15"/><line x1="16" y1="15" x2="16.01" y2="18"/><line x1="8" y1="19" x2="12" y2="19"/></svg><span>Calc</span>';
    document.body.appendChild(calcTab);
  }
  let calcPanel = document.getElementById('plumi-calc-panel');
  if (!calcPanel) {
    calcPanel = document.createElement('div');
    calcPanel.id = 'plumi-calc-panel';
    calcPanel.className = 'plumi-calc-panel hidden';
    document.body.appendChild(calcPanel);
  }

  let calcMode = defaultCalcMode;
  let degMode = false;
  let sciExpr = '';
  let sciRes = '0';
  let sciAns = 0;
  let baseBits = 8;
  let baseInput = 'dec';
  let baseVal = 0;
  let basePendingOp = null;
  let baseOperandA = null;
  let baseRaw = '0';
  const maskVal = (v) => v & ((1 << baseBits) - 1);

  const renderCalc = () => {
    calcPanel.innerHTML = `
      <div class="plumi-calc-head" id="pc-drag-handle">
        <div class="plumi-calc-mode-tabs">
          <button type="button" class="plumi-calc-mode-btn ${calcMode === 'sci' ? 'active' : ''}" data-cmode="sci">Scientific</button>
          <button type="button" class="plumi-calc-mode-btn ${calcMode === 'basen' ? 'active' : ''}" data-cmode="basen">Base-N (CS)</button>
        </div>
        <div style="display:flex;align-items:center;gap:4px;">
          ${calcMode === 'sci' ? `<button type="button" class="btn-ghost btn-sm" id="pc-deg-btn" style="padding:2px 6px;font-size:10.5px;font-weight:800;">${degMode ? 'DEG' : 'RAD'}</button>` : `<button type="button" class="btn-ghost btn-sm" id="pc-bits-btn" style="padding:2px 6px;font-size:10.5px;font-weight:800;">${baseBits}-bit</button>`}
          <button type="button" class="btn-ghost btn-sm" id="pc-close-btn" style="padding:2px 6px;">✕</button>
        </div>
      </div>
      <div class="plumi-calc-body">
        ${calcMode === 'sci' ? `
          <div class="plumi-calc-screen">
            <input type="text" id="pc-sci-expr" class="plumi-calc-expr" value="${String(sciExpr).replace(/"/g, '&quot;')}" placeholder="e.g. nCr(10,3) + sin(pi/6)" />
            <div class="plumi-calc-res" id="pc-sci-res">${String(sciRes)}</div>
          </div>
          <div class="plumi-calc-grid">
            <button type="button" class="plumi-ck fn" data-sk="sin(">sin</button>
            <button type="button" class="plumi-ck fn" data-sk="cos(">cos</button>
            <button type="button" class="plumi-ck fn" data-sk="tan(">tan</button>
            <button type="button" class="plumi-ck fn" data-sk="ln(">ln</button>
            <button type="button" class="plumi-ck fn" data-sk="log(">log</button>

            <button type="button" class="plumi-ck fn" data-sk="asin(">asin</button>
            <button type="button" class="plumi-ck fn" data-sk="acos(">acos</button>
            <button type="button" class="plumi-ck fn" data-sk="atan(">atan</button>
            <button type="button" class="plumi-ck fn" data-sk="sqrt(">√</button>
            <button type="button" class="plumi-ck fn" data-sk="^">xʸ</button>

            <button type="button" class="plumi-ck fn" data-sk="nCr(">nCr</button>
            <button type="button" class="plumi-ck fn" data-sk="nPr(">nPr</button>
            <button type="button" class="plumi-ck fn" data-sk="!">n!</button>
            <button type="button" class="plumi-ck op" data-sk="(">(</button>
            <button type="button" class="plumi-ck op" data-sk=")">)</button>

            <button type="button" class="plumi-ck" data-sk="7">7</button>
            <button type="button" class="plumi-ck" data-sk="8">8</button>
            <button type="button" class="plumi-ck" data-sk="9">9</button>
            <button type="button" class="plumi-ck ac" data-sact="del">DEL</button>
            <button type="button" class="plumi-ck ac" data-sact="ac">AC</button>

            <button type="button" class="plumi-ck" data-sk="4">4</button>
            <button type="button" class="plumi-ck" data-sk="5">5</button>
            <button type="button" class="plumi-ck" data-sk="6">6</button>
            <button type="button" class="plumi-ck op" data-sk="×">×</button>
            <button type="button" class="plumi-ck op" data-sk="÷">÷</button>

            <button type="button" class="plumi-ck" data-sk="1">1</button>
            <button type="button" class="plumi-ck" data-sk="2">2</button>
            <button type="button" class="plumi-ck" data-sk="3">3</button>
            <button type="button" class="plumi-ck op" data-sk="+">+</button>
            <button type="button" class="plumi-ck op" data-sk="−">−</button>

            <button type="button" class="plumi-ck" data-sk="0">0</button>
            <button type="button" class="plumi-ck" data-sk=".">.</button>
            <button type="button" class="plumi-ck fn" data-sk="π">π</button>
            <button type="button" class="plumi-ck fn" data-sk="Ans">Ans</button>
            <button type="button" class="plumi-ck eq" data-sact="eq">=</button>
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;margin-top:7px;font-size:11px;color:var(--muted);">
            <span>Use <code>,</code> for nCr(n,r) · Alt+C toggles</span>
            <button type="button" class="btn-ghost btn-sm" id="pc-copy-res" style="padding:1px 7px;font-size:11px;">Copy</button>
          </div>
        ` : `
          <div class="plumi-calc-screen" style="padding:7px 9px;">
            <div class="plumi-basen-row ${baseInput === 'dec' ? 'active' : ''}" data-bmode="dec">
              <span>DEC (u)</span><span>${maskVal(baseVal)}</span>
            </div>
            <div class="plumi-basen-row" data-bmode="dec">
              <span>2's Comp</span><span>${toSigned(baseVal, baseBits)}</span>
            </div>
            <div class="plumi-basen-row ${baseInput === 'hex' ? 'active' : ''}" data-bmode="hex">
              <span>HEX</span><span>0x${maskVal(baseVal).toString(16).toUpperCase().padStart(baseBits / 4, '0')}</span>
            </div>
            <div class="plumi-basen-row ${baseInput === 'bin' ? 'active' : ''}" data-bmode="bin">
              <span>BIN</span><span>${groupBin(maskVal(baseVal).toString(2), baseBits)}</span>
            </div>
          </div>
          <input type="text" id="pc-basen-inp" value="${baseRaw}" placeholder="Enter ${baseInput.toUpperCase()} value (e.g. -45)" style="width:100%;font-family:var(--plumi-font-mono);font-size:13px;padding:6px 9px;margin-bottom:4px;" />
          <div style="font-size:10.5px;color:var(--muted);margin-bottom:2px;">Click bits to toggle (${baseBits}-bit ${basePendingOp ? `· Pending: ${baseOperandA} ${basePendingOp}` : ''}):</div>
          <div class="plumi-bits-strip" style="grid-template-columns:repeat(8,1fr);">
            ${Array.from({ length: baseBits }, (_, idx) => {
              const bitPos = baseBits - 1 - idx;
              const on = (maskVal(baseVal) >> bitPos) & 1;
              return `<button type="button" class="plumi-bit ${on ? 'on' : ''}" data-bit="${bitPos}" title="2^${bitPos}">${on}</button>`;
            }).join('')}
          </div>
          <div class="plumi-calc-grid" style="grid-template-columns:repeat(4,1fr);margin-top:6px;">
            <button type="button" class="plumi-ck fn" data-bop="AND">AND</button>
            <button type="button" class="plumi-ck fn" data-bop="OR">OR</button>
            <button type="button" class="plumi-ck fn" data-bop="XOR">XOR</button>
            <button type="button" class="plumi-ck fn" data-bact="not">NOT</button>

            <button type="button" class="plumi-ck op" data-bact="shl">&lt;&lt; 1</button>
            <button type="button" class="plumi-ck op" data-bact="shr">&gt;&gt; 1</button>
            <button type="button" class="plumi-ck op" data-bact="neg">± 2's</button>
            <button type="button" class="plumi-ck ac" data-bact="clr">AC</button>

            <button type="button" class="plumi-ck op" data-bop="ADD">+</button>
            <button type="button" class="plumi-ck op" data-bop="SUB">−</button>
            <button type="button" class="plumi-ck fn" data-bact="copy">Copy</button>
            <button type="button" class="plumi-ck eq" data-bact="eq">=</button>
          </div>
        `}
      </div>
    `;

    calcPanel.querySelector('#pc-close-btn')?.addEventListener('click', () => {
      calcPanel.classList.add('hidden');
      calcTab.style.display = '';
    });
    calcPanel.querySelectorAll('[data-cmode]').forEach((b) => b.addEventListener('click', () => {
      calcMode = b.dataset.cmode;
      renderCalc();
    }));
    calcPanel.querySelector('#pc-deg-btn')?.addEventListener('click', () => { degMode = !degMode; renderCalc(); });
    calcPanel.querySelector('#pc-bits-btn')?.addEventListener('click', () => {
      baseBits = baseBits === 8 ? 16 : 8;
      baseVal = maskVal(baseVal);
      renderCalc();
    });

    if (calcMode === 'sci') {
      const exprInp = calcPanel.querySelector('#pc-sci-expr');
      const resEl = calcPanel.querySelector('#pc-sci-res');
      const compute = (commit = false) => {
        sciExpr = exprInp.value;
        const r = evalScientificExpr(sciExpr, { deg: degMode, ans: sciAns });
        if (r.ok) {
          sciRes = fmtCalcVal(r.value);
          if (commit) sciAns = r.value;
        } else {
          sciRes = commit ? r.error : '…';
        }
        resEl.textContent = sciRes;
      };
      exprInp?.addEventListener('input', () => compute(false));
      exprInp?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); compute(true); }
      });
      calcPanel.querySelectorAll('[data-sk]').forEach((b) => b.addEventListener('click', () => {
        exprInp.value += b.dataset.sk;
        compute(false);
        exprInp.focus();
      }));
      calcPanel.querySelectorAll('[data-sact]').forEach((b) => b.addEventListener('click', () => {
        const a = b.dataset.sact;
        if (a === 'ac') { exprInp.value = ''; sciExpr = ''; sciRes = '0'; resEl.textContent = '0'; }
        else if (a === 'del') { exprInp.value = exprInp.value.slice(0, -1); compute(false); }
        else if (a === 'eq') compute(true);
        exprInp.focus();
      }));
      calcPanel.querySelector('#pc-copy-res')?.addEventListener('click', () => {
        navigator.clipboard?.writeText(sciRes).catch(() => {});
      });
    } else {
      const inp = calcPanel.querySelector('#pc-basen-inp');
      const syncRawFromVal = () => {
        const u = maskVal(baseVal);
        if (baseInput === 'dec') baseRaw = String(toSigned(u, baseBits));
        else if (baseInput === 'hex') baseRaw = u.toString(16).toUpperCase();
        else baseRaw = u.toString(2);
      };
      calcPanel.querySelectorAll('[data-bmode]').forEach((row) => row.addEventListener('click', () => {
        baseInput = row.dataset.bmode;
        syncRawFromVal();
        renderCalc();
      }));
      inp?.addEventListener('input', () => {
        baseRaw = inp.value.trim();
        let parsed = NaN;
        if (baseInput === 'dec') parsed = parseInt(baseRaw, 10);
        else if (baseInput === 'hex') parsed = parseInt(baseRaw.replace(/^0x/i, ''), 16);
        else parsed = parseInt(baseRaw.replace(/\s+/g, ''), 2);
        if (Number.isFinite(parsed)) {
          baseVal = maskVal(parsed);
          const rows = calcPanel.querySelectorAll('.plumi-basen-row span:last-child');
          if (rows.length >= 4) {
            rows[0].textContent = String(maskVal(baseVal));
            rows[1].textContent = String(toSigned(baseVal, baseBits));
            rows[2].textContent = `0x${maskVal(baseVal).toString(16).toUpperCase().padStart(baseBits / 4, '0')}`;
            rows[3].textContent = groupBin(maskVal(baseVal).toString(2), baseBits);
          }
          calcPanel.querySelectorAll('.plumi-bit').forEach((bt) => {
            const bp = Number(bt.dataset.bit);
            const on = (maskVal(baseVal) >> bp) & 1;
            bt.classList.toggle('on', Boolean(on));
            bt.textContent = String(on);
          });
        }
      });
      calcPanel.querySelectorAll('[data-bit]').forEach((bt) => bt.addEventListener('click', () => {
        const bp = Number(bt.dataset.bit);
        baseVal = maskVal(baseVal ^ (1 << bp));
        syncRawFromVal();
        renderCalc();
      }));
      calcPanel.querySelectorAll('[data-bop]').forEach((b) => b.addEventListener('click', () => {
        baseOperandA = maskVal(baseVal);
        basePendingOp = b.dataset.bop;
        baseVal = 0;
        baseRaw = '0';
        renderCalc();
      }));
      calcPanel.querySelectorAll('[data-bact]').forEach((b) => b.addEventListener('click', () => {
        const act = b.dataset.bact;
        if (act === 'clr') { baseVal = 0; baseOperandA = null; basePendingOp = null; baseRaw = '0'; }
        else if (act === 'not') { baseVal = maskVal(~baseVal); syncRawFromVal(); }
        else if (act === 'neg') { baseVal = maskVal(-baseVal); syncRawFromVal(); }
        else if (act === 'shl') { baseVal = maskVal(baseVal << 1); syncRawFromVal(); }
        else if (act === 'shr') { baseVal = maskVal(baseVal >>> 1); syncRawFromVal(); }
        else if (act === 'copy') {
          const out = `DEC=${maskVal(baseVal)} (2s=${toSigned(baseVal, baseBits)}) HEX=0x${maskVal(baseVal).toString(16).toUpperCase()} BIN=${groupBin(maskVal(baseVal).toString(2), baseBits)}`;
          navigator.clipboard?.writeText(out).catch(() => {});
          return;
        } else if (act === 'eq' && basePendingOp && baseOperandA != null) {
          const a = baseOperandA;
          const x = maskVal(baseVal);
          if (basePendingOp === 'AND') baseVal = maskVal(a & x);
          else if (basePendingOp === 'OR') baseVal = maskVal(a | x);
          else if (basePendingOp === 'XOR') baseVal = maskVal(a ^ x);
          else if (basePendingOp === 'ADD') baseVal = maskVal(a + x);
          else if (basePendingOp === 'SUB') baseVal = maskVal(a - x);
          basePendingOp = null;
          baseOperandA = null;
          syncRawFromVal();
        }
        renderCalc();
      }));
    }

    const handle = calcPanel.querySelector('#pc-drag-handle');
    let drag = null;
    handle?.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      const r = calcPanel.getBoundingClientRect();
      drag = { dx: e.clientX - r.left, dy: e.clientY - r.top };
      calcPanel.style.right = 'auto';
      calcPanel.style.bottom = 'auto';
      calcPanel.style.left = `${r.left}px`;
      calcPanel.style.top = `${r.top}px`;
      handle.setPointerCapture?.(e.pointerId);
    });
    handle?.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const nx = Math.max(8, Math.min(window.innerWidth - 120, e.clientX - drag.dx));
      const ny = Math.max(8, Math.min(window.innerHeight - 80, e.clientY - drag.dy));
      calcPanel.style.left = `${nx}px`;
      calcPanel.style.top = `${ny}px`;
    });
    handle?.addEventListener('pointerup', () => { drag = null; });
  };

  const toggleCalc = () => {
    const hidden = calcPanel.classList.toggle('hidden');
    calcTab.style.display = hidden ? '' : 'none';
    if (!hidden) renderCalc();
  };
  calcTab.addEventListener('click', toggleCalc);
  document.addEventListener('keydown', (e) => {
    if (e.altKey && e.key.toLowerCase() === 'c') {
      e.preventDefault();
      toggleCalc();
    }
  });
}
