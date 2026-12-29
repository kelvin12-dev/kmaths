// Isolated "Ultra Study Mode" (Raycast × 3D Textbook Shelf UI) — Shell & Controller

import { escHtml, renderCurrentView, state, toast, trackLabel } from '../app.js?v=20261229001914';
import { getMetaThemeColor, getStoredUiStyle } from '../plumi_widgets.js?v=20261229001914';
import {
  getBooksForFilter,
  renderBookShelfSectionHtml,
  wireBookShelfEvents,
} from './bookshelf3d.js?v=20261229001914';
import {
  closeCommandPalette,
  isCommandPaletteOpen,
  openCommandPalette,
} from './command_palette.js?v=20261229001914';
import { loadCoverManifest } from './covers.js?v=20261229001914';
import {
  BOOK_DEFS,
  getBookBySlug,
  getBookProgress,
  getCheckIndexCount,
  getDeadlines,
  getLastSession,
  getPinnedExamId,
  getTodayProgress,
  hydrateUltraStore,
  LS_ULTRA_MODE,
  onStoreUpdate,
  saveDeadlines,
  setDailyTarget,
  setPinnedExamId,
} from './store.js?v=20261229001914';
import {
  renderCheckIndexView,
  renderWorkspaceView,
  stopWorkspaceTimer,
} from './workspace.js?v=20261229001914';

const LS_SIDEBAR_COLLAPSED = 'kmaths_ultra_sidebar_collapsed_v1';
const LS_TABLET_VIEW = 'kmaths_ultra_tablet_view_v1';

const ui = {
  active: false,
  mounted: false,
  route: { view: 'home', filterId: 'all', activeBookSlug: 'fm_book1' },
  history: [],
  historyIdx: -1,
  addingDeadline: false,
  sidebarCollapsed: false,
  tabletMode: false,
};

let _rootEl = null;

function getRoot() {
  if (!_rootEl) _rootEl = document.getElementById('ultra-study-root');
  return _rootEl;
}

function greetingText() {
  const h = new Date().getHours();
  const base = h < 12 ? 'Good morning' : (h < 18 ? 'Good afternoon' : 'Good evening');
  const acct = state.bootstrap?.account;
  if (acct && !acct.is_guest && acct.display_name) {
    const first = String(acct.display_name).trim().split(/\s+/)[0];
    if (first) return `${base}, ${first}`;
  }
  return base;
}

function computeDaysUntil(dateStr) {
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const dt = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(dt.getTime())) return 0;
  return Math.ceil((dt - now) / 86400000);
}

function formatExamDate(dateStr) {
  const dt = new Date(`${dateStr}T12:00:00`);
  if (Number.isNaN(dt.getTime())) return dateStr;
  return dt.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function applyBookAccentCss(slug) {
  const root = getRoot();
  if (!root) return;
  const book = getBookBySlug(slug);
  root.style.setProperty('--us-accent', book.accentColor);
  root.style.setProperty('--us-accent-rgb', book.accentRgb);
  root.style.setProperty('--us-glow', book.glowColor);
}

function pushUltraRoute(nextRoute, { push = true } = {}) {
  const snap = { ...ui.route, ...nextRoute };
  if (push) {
    ui.history = ui.history.slice(0, ui.historyIdx + 1);
    ui.history.push(snap);
    ui.historyIdx = ui.history.length - 1;
  }
  ui.route = snap;
  const root = getRoot();
  if (root && snap.view !== 'workspace') {
    root.classList.remove('us-zen-mode');
  }
  root?.classList.remove('us-drawer-open');
  applyBookAccentCss(snap.bookSlug || snap.activeBookSlug || 'fm_book1');
  renderShell();
}

function goHistory(delta) {
  const nextIdx = ui.historyIdx + delta;
  if (nextIdx < 0 || nextIdx >= ui.history.length) return;
  ui.historyIdx = nextIdx;
  ui.route = { ...ui.history[nextIdx] };
  applyBookAccentCss(ui.route.bookSlug || ui.route.activeBookSlug || 'fm_book1');
  renderShell();
}

// ---------------------------------------------------------------------------
// Shell Chrome (Sidebar + Floating Raycast Topbar)
// ---------------------------------------------------------------------------
function ensureShellStructure() {
  const root = getRoot();
  if (!root || ui.mounted) return;
  root.innerHTML = `
    <div class="us-ambient-wash"></div>
    <div class="us-grain"></div>
    <div class="us-sidebar-backdrop" id="us-sidebar-backdrop"></div>
    <aside class="us-sidebar" id="us-sidebar" aria-label="Ultra Study Navigation">
      <div class="us-sidebar-inner" id="us-sidebar-inner"></div>
    </aside>
    <div class="us-main">
      <div class="us-topbar-wrap">
        <header class="us-topbar" id="us-topbar"></header>
      </div>
      <main class="us-canvas" id="us-canvas"></main>
    </div>
  `;
  root.querySelector('#us-sidebar-backdrop')?.addEventListener('click', () => {
    root.classList.remove('us-drawer-open');
  });
  ui.mounted = true;
}

function renderSidebar() {
  const root = getRoot();
  const box = root?.querySelector('#us-sidebar-inner');
  if (!box) return;

  const last = getLastSession();
  const chkCount = getCheckIndexCount();
  const curView = ui.route.view;
  const activeSlug = curView === 'workspace' && ui.route.wsMode === 'book'
    ? ui.route.bookSlug
    : (curView === 'home' ? ui.route.activeBookSlug : '');

  const renderGroup = (cat, heading) => {
    const list = BOOK_DEFS.filter((b) => b.category === cat);
    return `
      <div class="us-sec-label">${escHtml(heading)}</div>
      ${list.map((b) => {
        const p = getBookProgress(b.slug);
        const isAct = activeSlug === b.slug && curView === 'workspace';
        return `
          <button type="button" class="us-lib-item ${isAct ? 'active' : ''}" data-sb-book="${escHtml(b.slug)}" title="${escHtml(b.title)}">
            <span class="us-book-dot-icon" style="background:${b.accentColor};">${escHtml(b.iconGlyph)}</span>
            <span class="us-lib-name">${escHtml(b.shortTitle)}</span>
            <span class="us-lib-pct">${p.pct}%</span>
            <span class="us-lib-chev">›</span>
          </button>
        `;
      }).join('')}
    `;
  };

  box.innerHTML = `
    <div class="us-brand-row">
      <div class="us-sigma-mark">Σ</div>
      <div class="us-brand-copy">
        <div class="us-brand-title">kmaths</div>
        <div class="us-brand-sub">AQA FM · Maths · STEP</div>
      </div>
      <button type="button" class="us-collapse-btn" id="us-sb-collapse" title="Collapse sidebar ([)">&lt;&lt;</button>
    </div>

    <button type="button" class="us-exit-btn" id="us-sb-exit" title="Return to Classic UI (Ctrl+Shift+U)">
      <span>↩ Exit Ultra Mode</span>
      <span class="us-kbd">⌘⇧U</span>
    </button>

    <div class="us-sidebar-scroll">
      <nav class="us-nav-primary">
        <button type="button" class="us-nav-item ${curView === 'home' ? 'active' : ''}" data-sb-nav="home">
          <svg class="us-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 10.5 12 3l9 7.5V21a1 1 0 0 1-1 1h-5v-7h-6v7H4a1 1 0 0 1-1-1z"/></svg>
          <span class="us-nav-item-text"><span>Home</span></span>
        </button>
        <button type="button" class="us-nav-item" data-sb-nav="continue">
          <svg class="us-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="5 3 19 12 5 21 5 3"/></svg>
          <span class="us-nav-item-text">
            <span>Continue</span>
            <span class="us-nav-item-sub">${escHtml(last ? last.title : 'Start first set')}</span>
          </span>
        </button>
        <button type="button" class="us-nav-item ${curView === 'workspace' && ui.route.wsMode === 'revisit' ? 'active' : ''}" data-sb-nav="revisit">
          <svg class="us-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/></svg>
          <span class="us-nav-item-text"><span>Revisit</span></span>
        </button>
        <button type="button" class="us-nav-item ${curView === 'check_index' ? 'active' : ''}" data-sb-nav="check_index">
          <svg class="us-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
          <span class="us-nav-item-text"><span>Check index</span></span>
          <span class="us-amber-badge">${chkCount}</span>
        </button>
        <button type="button" class="us-nav-item ${ui.tabletMode ? 'active' : ''}" data-sb-nav="tablet">
          <svg class="us-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="2" width="16" height="20" rx="2"/><line x1="12" y1="18" x2="12.01" y2="18"/></svg>
          <span class="us-nav-item-text"><span>Tablet / iPad View</span></span>
        </button>
      </nav>

      ${renderGroup('textbooks', 'TEXTBOOKS')}
      ${renderGroup('topic_practice', 'TOPIC PRACTICE')}
      ${renderGroup('exam_papers', 'EXAM PAPERS')}
    </div>
  `;

  box.querySelector('#us-sb-collapse')?.addEventListener('click', () => toggleSidebarCollapsed());
  box.querySelector('#us-sb-exit')?.addEventListener('click', () => exitUltraStudyMode());

  box.querySelectorAll('[data-sb-nav]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const action = btn.dataset.sbNav;
      if (action === 'home') {
        pushUltraRoute({ view: 'home' });
      } else if (action === 'continue') {
        handleContinueLast();
      } else if (action === 'revisit') {
        pushUltraRoute({ view: 'workspace', wsMode: 'revisit', qid: '' });
      } else if (action === 'check_index') {
        pushUltraRoute({ view: 'check_index' });
      } else if (action === 'tablet') {
        ui.tabletMode = !ui.tabletMode;
        try { localStorage.setItem(LS_TABLET_VIEW, ui.tabletMode ? '1' : '0'); } catch (_) {}
        root.classList.toggle('us-tablet-mode', ui.tabletMode);
        root.classList.remove('us-drawer-open');
        renderSidebar();
        toast(ui.tabletMode ? 'Tablet / iPad slide-over layout enabled.' : 'Desktop sidebar layout restored.');
      }
    });
  });

  box.querySelectorAll('[data-sb-book]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const slug = btn.dataset.sbBook;
      pushUltraRoute({
        view: 'workspace',
        wsMode: 'book',
        bookSlug: slug,
        activeBookSlug: slug,
        chapterId: '',
        qid: '',
      });
    });
  });
}

function renderTopbar() {
  const root = getRoot();
  const bar = root?.querySelector('#us-topbar');
  if (!bar) return;

  const canBack = ui.historyIdx > 0;
  const canFwd = ui.historyIdx >= 0 && ui.historyIdx < ui.history.length - 1;
  let crumbHtml = '<strong>Library</strong> · 3D Shelf';
  if (ui.route.view === 'check_index') {
    crumbHtml = 'Library / <strong>Check index</strong>';
  } else if (ui.route.view === 'workspace') {
    if (ui.route.wsMode === 'book') {
      const bk = getBookBySlug(ui.route.bookSlug);
      crumbHtml = `Library / <strong>${escHtml(bk.shortTitle)}</strong>`;
    } else if (ui.route.wsMode === 'daily') {
      crumbHtml = "Library / <strong>Today's Daily Set</strong>";
    } else if (ui.route.wsMode === 'revisit') {
      crumbHtml = 'Library / <strong>Revisit Queue</strong>';
    } else {
      crumbHtml = 'Library / <strong>Problem Reader</strong>';
    }
  }

  bar.innerHTML = `
    <div class="us-topbar-left">
      <button type="button" class="us-nav-hist-btn us-sidebar-expand-btn" id="us-tb-menu" title="Toggle sidebar ([)" aria-label="Toggle sidebar">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="9" y1="3" x2="9" y2="21"/></svg>
      </button>
      <button type="button" class="us-nav-hist-btn" id="us-tb-back" ${canBack ? '' : 'disabled'} title="Back" aria-label="Back">←</button>
      <button type="button" class="us-nav-hist-btn" id="us-tb-fwd" ${canFwd ? '' : 'disabled'} title="Forward" aria-label="Forward">→</button>
      <span class="us-breadcrumb">${crumbHtml}</span>
    </div>
    <div class="us-topbar-right">
      <button type="button" class="us-cmd-trigger" id="us-tb-cmd">
        <span class="us-cmd-trigger-left">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.35-4.35"/></svg>
          <span class="us-cmd-trigger-text">Search topic, chapter, or question...</span>
        </span>
        <span class="us-kbd">⌘K</span>
      </button>
      <button type="button" class="us-topbar-classic-btn" id="us-tb-exit" title="Switch back to Classic UI (Ctrl+Shift+U)">
        ↩ <span>Classic UI</span>
      </button>
    </div>
  `;

  bar.querySelector('#us-tb-menu')?.addEventListener('click', () => {
    if (ui.tabletMode || window.innerWidth <= 1024) {
      root.classList.toggle('us-drawer-open');
    } else {
      toggleSidebarCollapsed(false);
    }
  });
  bar.querySelector('#us-tb-back')?.addEventListener('click', () => goHistory(-1));
  bar.querySelector('#us-tb-fwd')?.addEventListener('click', () => goHistory(1));
  bar.querySelector('#us-tb-cmd')?.addEventListener('click', () => launchCommandPalette());
  bar.querySelector('#us-tb-exit')?.addEventListener('click', () => exitUltraStudyMode());
}

// ---------------------------------------------------------------------------
// Home Dashboard (Hero + Countdown + BookShelf3D + Bento Grid)
// ---------------------------------------------------------------------------
function renderHomeDashboard(canvasEl) {
  stopWorkspaceTimer();
  const td = getTodayProgress();
  const deadlines = getDeadlines()
    .map((d) => ({ ...d, days: computeDaysUntil(d.date) }))
    .filter((d) => d.days >= -1)
    .sort((a, b) => a.days - b.days);

  const pinnedId = getPinnedExamId();
  const pinnedExam = deadlines.find((d) => d.id === pinnedId) || deadlines[0] || {
    id: 'step2',
    label: 'STEP 2',
    date: `${new Date().getFullYear() + 1}-06-11`,
    days: 165,
  };

  const pctBar = td.target > 0 ? Math.min(100, Math.round((td.done / td.target) * 100)) : 0;
  const previewSlots = (td.slots || []).slice(0, 3);

  canvasEl.innerHTML = `
    <div class="us-container">
      <!-- Hero Header & Countdown -->
      <section class="us-hero">
        <div>
          <h1 class="us-greeting">${escHtml(greetingText())}</h1>
          <div class="us-hero-sub">
            <span>Today: <strong>${td.done}</strong> of <strong>${td.target}</strong> questions done</span>
            <span style="color:var(--us-text-3);">·</span>
            <span>Streak: <strong>${td.streakDays}d</strong></span>
          </div>
        </div>
        <button type="button" class="us-countdown-btn" id="us-hero-countdown" title="Click to switch pinned exam countdown">
          <div class="us-countdown-meta">
            <span class="us-countdown-paper">${escHtml(pinnedExam.label)}</span>
            <span class="us-countdown-date">${escHtml(formatExamDate(pinnedExam.date))}</span>
          </div>
          <div>
            <div class="us-countdown-days">${Math.max(0, pinnedExam.days)}</div>
            <div class="us-countdown-unit">${pinnedExam.days === 1 ? 'day left' : 'days left'}</div>
          </div>
        </button>
      </section>

      <!-- 3D Interactive Textbook Cover-Flow Showcase -->
      ${renderBookShelfSectionHtml({
        filterId: ui.route.filterId,
        activeBookSlug: ui.route.activeBookSlug,
      })}

      <!-- Lower Dashboard Bento Cards -->
      <section class="us-bento-grid">
        <!-- TODAY Card -->
        <div class="us-glass us-bento-card">
          <div class="us-bento-head">
            <span class="us-bento-kicker">TODAY</span>
            <span class="us-status-pill ${td.status.cls}">● ${escHtml(td.status.label)}</span>
          </div>
          <div class="us-today-metrics">
            <div>
              <div class="us-metric-big">${td.done} <span style="font-size:16px;color:var(--us-text-3);">/ ${td.target}</span></div>
              <div class="us-metric-lbl">Daily question target</div>
            </div>
            <div style="display:flex;align-items:center;gap:14px;">
              <div style="text-align:right;">
                <div class="us-metric-big" style="font-size:21px;">${td.streakDays}d</div>
                <div class="us-metric-lbl">Active streak</div>
              </div>
              <div style="display:flex;flex-direction:column;gap:3px;">
                <button type="button" class="us-mini-chip" id="us-target-inc" title="Increase daily target">+</button>
                <button type="button" class="us-mini-chip" id="us-target-dec" title="Decrease daily target">−</button>
              </div>
            </div>
          </div>
          <div class="us-target-bar-track">
            <div class="us-target-bar-fill" style="width:${pctBar}%;"></div>
          </div>
          ${previewSlots.length ? `
            <div class="us-daily-preview-list">
              ${previewSlots.map((s) => {
                const q = s.question;
                const done = s.status === 'done';
                return `
                  <button type="button" class="us-daily-item" data-us-daily-qid="${escHtml(q?.id || '')}">
                    <span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
                      ${done ? '<span style="color:#6EE7B7;margin-right:6px;">✓</span>' : '<span style="color:var(--us-accent);margin-right:6px;">○</span>'}
                      ${escHtml(q?.title || 'Daily Problem')}
                    </span>
                    <span class="us-mono" style="font-size:10.5px;color:var(--us-text-3);flex-shrink:0;">${escHtml(trackLabel(q?.track || ''))} →</span>
                  </button>
                `;
              }).join('')}
            </div>
          ` : ''}
          <div style="margin-top:auto;padding-top:4px;display:flex;justify-content:space-between;align-items:center;gap:8px;">
            <span style="font-size:11.5px;color:var(--us-text-3);">${td.dailyTotal ? `${td.dailyDone}/${td.dailyTotal} daily rotation complete` : 'STEP + FM + Maths queue'}</span>
            <button type="button" class="us-btn-glass us-btn-sm" id="us-launch-daily-btn">Launch Daily Set →</button>
          </div>
        </div>

        <!-- Deadlines Card -->
        <div class="us-glass us-bento-card">
          <div class="us-bento-head">
            <span class="us-bento-kicker">DEADLINES</span>
            <button type="button" class="us-mini-chip" id="us-add-deadline-toggle">${ui.addingDeadline ? 'Cancel' : '+ Add'}</button>
          </div>
          <div class="us-deadlines-list">
            ${deadlines.length === 0 ? `
              <div style="padding:18px 0;color:var(--us-text-3);font-size:12.5px;">No upcoming deadlines configured. Click + Add to pin exams or mocks.</div>
            ` : deadlines.map((d) => {
              const tier = d.days <= 21 ? 'soon' : (d.days <= 60 ? 'mid' : 'far');
              const isPin = d.id === pinnedExam.id;
              return `
                <div class="us-deadline-row ${isPin ? 'is-pinned' : ''}" data-dl-pin="${escHtml(d.id)}" style="cursor:pointer;" title="Click to pin to hero countdown">
                  <div>
                    <div class="us-deadline-name">${isPin ? '★ ' : ''}${escHtml(d.label)}</div>
                    <div class="us-deadline-date">${escHtml(formatExamDate(d.date))}</div>
                  </div>
                  <div style="display:flex;align-items:center;gap:7px;">
                    <span class="us-days-badge ${tier}">${d.days <= 0 ? 'Today' : `${d.days}d`}</span>
                    <button type="button" class="us-icon-x" data-dl-rm="${escHtml(d.id)}" title="Remove deadline">✕</button>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
          ${ui.addingDeadline ? `
            <form class="us-deadline-form" id="us-deadline-form">
              <input type="text" class="us-input" id="us-dl-label" placeholder="Exam or mock title (e.g. STEP 2 Mock)" required style="flex:1;min-width:150px;" />
              <input type="date" class="us-input" id="us-dl-date" required value="${new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10)}" />
              <button type="submit" class="us-btn-accent us-btn-sm" style="padding:6px 14px;">Save</button>
            </form>
          ` : ''}
        </div>
      </section>
    </div>
  `;

  // Wire Hero countdown cycle
  canvasEl.querySelector('#us-hero-countdown')?.addEventListener('click', () => {
    if (deadlines.length < 2) return;
    const idx = deadlines.findIndex((d) => d.id === pinnedExam.id);
    const next = deadlines[(idx + 1) % deadlines.length];
    setPinnedExamId(next.id);
  });

  // Wire BookShelf3D
  wireBookShelfEvents(canvasEl, {
    filterId: ui.route.filterId,
    activeBookSlug: ui.route.activeBookSlug,
    onFilterChange: (nextFilter) => {
      const filtered = getBooksForFilter(nextFilter);
      const keep = filtered.some((b) => b.slug === ui.route.activeBookSlug)
        ? ui.route.activeBookSlug
        : (filtered[0]?.slug || 'fm_book1');
      ui.route.filterId = nextFilter;
      ui.route.activeBookSlug = keep;
      applyBookAccentCss(keep);
      renderHomeDashboard(canvasEl);
    },
    onSelectBook: (slug) => {
      ui.route.activeBookSlug = slug;
      applyBookAccentCss(slug);
      renderHomeDashboard(canvasEl);
    },
    onOpenBook: (slug, chId) => {
      pushUltraRoute({
        view: 'workspace',
        wsMode: 'book',
        bookSlug: slug,
        activeBookSlug: slug,
        chapterId: chId || '',
        qid: '',
      });
    },
    onContinueBook: (slug, chId, qid) => {
      pushUltraRoute({
        view: 'workspace',
        wsMode: 'book',
        bookSlug: slug,
        activeBookSlug: slug,
        chapterId: chId || '',
        qid: qid || '',
      });
    },
  });

  // Wire TODAY card
  canvasEl.querySelector('#us-target-inc')?.addEventListener('click', () => setDailyTarget(td.target + 1));
  canvasEl.querySelector('#us-target-dec')?.addEventListener('click', () => setDailyTarget(td.target - 1));
  canvasEl.querySelector('#us-launch-daily-btn')?.addEventListener('click', () => {
    pushUltraRoute({ view: 'workspace', wsMode: 'daily', qid: '' });
  });
  canvasEl.querySelectorAll('[data-us-daily-qid]').forEach((btn) => {
    btn.addEventListener('click', () => {
      pushUltraRoute({ view: 'workspace', wsMode: 'daily', qid: btn.dataset.usDailyQid });
    });
  });

  // Wire Deadlines card
  canvasEl.querySelector('#us-add-deadline-toggle')?.addEventListener('click', () => {
    ui.addingDeadline = !ui.addingDeadline;
    renderHomeDashboard(canvasEl);
    canvasEl.querySelector('#us-dl-label')?.focus();
  });

  canvasEl.querySelectorAll('[data-dl-pin]').forEach((row) => {
    row.addEventListener('click', (e) => {
      if (e.target.closest('[data-dl-rm]')) return;
      setPinnedExamId(row.dataset.dlPin);
    });
  });

  canvasEl.querySelectorAll('[data-dl-rm]').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const rmId = btn.dataset.dlRm;
      const next = getDeadlines().filter((d) => d.id !== rmId);
      await saveDeadlines(next);
    });
  });

  canvasEl.querySelector('#us-deadline-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const lbl = canvasEl.querySelector('#us-dl-label')?.value.trim();
    const dt = canvasEl.querySelector('#us-dl-date')?.value.trim();
    if (!lbl || !dt) return;
    const next = [...getDeadlines(), { id: `ex_${Date.now().toString(36)}`, label: lbl, date: dt }];
    ui.addingDeadline = false;
    await saveDeadlines(next);
  });
}

// ---------------------------------------------------------------------------
// Top-level Shell Render & Navigation Helpers
// ---------------------------------------------------------------------------
function handleContinueLast() {
  const last = getLastSession();
  if (last?.bookSlug) {
    pushUltraRoute({
      view: 'workspace',
      wsMode: 'book',
      bookSlug: last.bookSlug,
      activeBookSlug: last.bookSlug,
      chapterId: last.chapterId || '',
      qid: last.qid || '',
    });
  } else if (last?.qid) {
    pushUltraRoute({
      view: 'workspace',
      wsMode: 'custom',
      customIds: [last.qid],
      customTitle: last.title || 'Continue Session',
      qid: last.qid,
    });
  } else {
    pushUltraRoute({
      view: 'workspace',
      wsMode: 'book',
      bookSlug: ui.route.activeBookSlug || 'fm_book1',
      chapterId: '',
      qid: '',
    });
  }
}

function launchCommandPalette() {
  const root = getRoot();
  if (!root) return;
  openCommandPalette(root, {
    onContinueLast: () => handleContinueLast(),
    onOpenDaily: () => pushUltraRoute({ view: 'workspace', wsMode: 'daily', qid: '' }),
    onOpenRevisit: () => pushUltraRoute({ view: 'workspace', wsMode: 'revisit', qid: '' }),
    onOpenCheckIndex: () => pushUltraRoute({ view: 'check_index' }),
    onOpenBook: (slug, chId) => pushUltraRoute({
      view: 'workspace',
      wsMode: 'book',
      bookSlug: slug,
      activeBookSlug: slug,
      chapterId: chId || '',
      qid: '',
    }),
    onOpenQuestion: (qid, title) => pushUltraRoute({
      view: 'workspace',
      wsMode: 'custom',
      customIds: [qid],
      customTitle: title || 'Selected Question',
      qid,
    }),
    onExitUltra: () => exitUltraStudyMode(),
  });
}

function renderShell() {
  if (!ui.active) return;
  ensureShellStructure();
  renderSidebar();
  renderTopbar();

  const root = getRoot();
  const canvas = root?.querySelector('#us-canvas');
  if (!canvas) return;

  if (ui.route.view === 'check_index') {
    renderCheckIndexView(canvas, {
      onBackHome: () => pushUltraRoute({ view: 'home' }),
      onOpenQuestion: (qid, queueIds) => pushUltraRoute({
        view: 'workspace',
        wsMode: 'custom',
        customIds: queueIds,
        customTitle: 'Check Index Queue',
        qid,
      }),
    });
  } else if (ui.route.view === 'workspace') {
    renderWorkspaceView(canvas, root, {
      mode: ui.route.wsMode || 'book',
      bookSlug: ui.route.bookSlug || ui.route.activeBookSlug || 'fm_book1',
      chapterId: ui.route.chapterId || '',
      qid: ui.route.qid || '',
      customIds: ui.route.customIds || null,
      customTitle: ui.route.customTitle || '',
    }, {
      onBackHome: () => pushUltraRoute({ view: 'home' }),
      onSessionUpdated: () => renderSidebar(),
      onProgressChanged: () => {
        renderSidebar();
        renderTopbar();
      },
    });
  } else {
    renderHomeDashboard(canvas);
  }
}

function toggleSidebarCollapsed(forceVal = null) {
  const root = getRoot();
  if (!root) return;
  if (ui.tabletMode || window.innerWidth <= 1024) {
    root.classList.remove('us-drawer-open');
    return;
  }
  ui.sidebarCollapsed = forceVal !== null ? Boolean(forceVal) : !ui.sidebarCollapsed;
  root.classList.toggle('us-sidebar-collapsed', ui.sidebarCollapsed);
  try { localStorage.setItem(LS_SIDEBAR_COLLAPSED, ui.sidebarCollapsed ? '1' : '0'); } catch (_) {}
}

function onUltraKeyDown(e) {
  if (!ui.active) return;

  // Global Command Palette toggle (⌘K / Ctrl+K)
  if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    if (isCommandPaletteOpen()) closeCommandPalette();
    else launchCommandPalette();
    return;
  }

  if (isCommandPaletteOpen()) {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeCommandPalette();
    }
    return;
  }

  // Respect Classic modal if open (e.g. image zoom lightbox)
  const classicModalOpen = !document.getElementById('modal-backdrop')?.classList.contains('hidden');
  if (classicModalOpen) return;

  const ae = document.activeElement;
  const isTyping = ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.tagName === 'SELECT' || ae.isContentEditable);
  if (isTyping) return;

  const root = getRoot();
  if (e.key === 'Escape') {
    if (root?.classList.contains('us-zen-mode')) {
      e.preventDefault();
      root.querySelector('#us-zen-toggle')?.click();
      return;
    }
    if (root?.classList.contains('us-drawer-open')) {
      e.preventDefault();
      root.classList.remove('us-drawer-open');
      return;
    }
  }

  if (e.altKey && !e.ctrlKey && !e.metaKey) {
    if (e.key === 'ArrowLeft' && ui.route.view === 'workspace') {
      e.preventDefault();
      root?.querySelector('#us-prev-q-btn')?.click();
      return;
    }
    if (e.key === 'ArrowRight' && ui.route.view === 'workspace') {
      e.preventDefault();
      root?.querySelector('#us-next-q-btn')?.click();
      return;
    }
  }

  if (e.ctrlKey || e.metaKey || e.altKey) return;

  if (e.key === '[') {
    e.preventDefault();
    toggleSidebarCollapsed();
    return;
  }

  if (ui.route.view === 'home') {
    const filterMap = { '1': 'all', '2': 'textbooks', '3': 'topic_practice', '4': 'exam_papers' };
    if (filterMap[e.key]) {
      e.preventDefault();
      const targetFilter = filterMap[e.key];
      const books = getBooksForFilter(targetFilter);
      const keep = books.some((b) => b.slug === ui.route.activeBookSlug)
        ? ui.route.activeBookSlug
        : (books[0]?.slug || 'fm_book1');
      ui.route.filterId = targetFilter;
      ui.route.activeBookSlug = keep;
      applyBookAccentCss(keep);
      const canvas = root?.querySelector('#us-canvas');
      if (canvas) renderHomeDashboard(canvas);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      root?.querySelector('#us-shelf-next')?.click();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      root?.querySelector('#us-shelf-prev')?.click();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      root?.querySelector('#us-open-book-btn')?.click();
    }
  } else if (ui.route.view === 'workspace') {
    const k = e.key.toLowerCase();
    if (k === 'h') {
      e.preventDefault();
      root?.querySelector('#us-hint-head')?.click();
    } else if (k === 's') {
      e.preventDefault();
      root?.querySelector('#us-sol-head')?.click();
    } else if (k === 'z') {
      e.preventDefault();
      root?.querySelector('#us-zen-toggle')?.click();
    }
  }
}

// ---------------------------------------------------------------------------
// Public Lifecycle API
// ---------------------------------------------------------------------------
export async function enterUltraStudyMode({ silent = false } = {}) {
  const root = getRoot();
  if (!root) return;
  ui.active = true;
  document.body.dataset.ultraStudy = 'true';
  root.classList.remove('hidden');
  root.setAttribute('aria-hidden', 'false');
  try { localStorage.setItem(LS_ULTRA_MODE, '1'); } catch (_) {}

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute('content', '#050507');

  if (ui.history.length === 0) {
    ui.history = [{ ...ui.route }];
    ui.historyIdx = 0;
  }

  applyBookAccentCss(ui.route.activeBookSlug || 'fm_book1');
  await loadCoverManifest();
  renderShell();
  await hydrateUltraStore();
  if (!silent) toast('Ultra Study Mode active (Ctrl+Shift+U to switch back)');
}

export async function exitUltraStudyMode({ silent = false } = {}) {
  const root = getRoot();
  ui.active = false;
  stopWorkspaceTimer();
  closeCommandPalette();
  delete document.body.dataset.ultraStudy;
  if (root) {
    root.classList.remove('us-zen-mode', 'us-drawer-open');
    root.classList.add('hidden');
    root.setAttribute('aria-hidden', 'true');
  }
  try { localStorage.setItem(LS_ULTRA_MODE, '0'); } catch (_) {}

  // Restore Classic UI meta theme-color & re-render Classic view so all synced progress shows immediately
  const style = getStoredUiStyle('kmaths');
  const theme = document.body.dataset.theme === 'dark' ? 'dark' : 'light';
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute('content', getMetaThemeColor(style, theme));

  await renderCurrentView();
  if (!silent) toast('Returned to Classic UI');
}

export function toggleUltraStudyMode() {
  if (ui.active) return exitUltraStudyMode();
  return enterUltraStudyMode();
}

export function notifyUltraDataChanged() {
  if (!ui.active) return;
  renderSidebar();
  if (ui.route.view === 'home') {
    const canvas = getRoot()?.querySelector('#us-canvas');
    if (canvas && !ui.addingDeadline) renderHomeDashboard(canvas);
  }
}

export async function initUltraStudyMode() {
  const root = getRoot();
  if (!root) return;

  try {
    ui.sidebarCollapsed = localStorage.getItem(LS_SIDEBAR_COLLAPSED) === '1';
    ui.tabletMode = localStorage.getItem(LS_TABLET_VIEW) === '1';
  } catch (_) {}

  root.classList.toggle('us-sidebar-collapsed', ui.sidebarCollapsed);
  root.classList.toggle('us-tablet-mode', ui.tabletMode);

  document.addEventListener('keydown', onUltraKeyDown);

  onStoreUpdate((reason) => {
    if (!ui.active) return;
    renderSidebar();
    if (ui.route.view === 'home' && reason !== 'chapter_loaded') {
      const canvas = root.querySelector('#us-canvas');
      if (canvas && !ui.addingDeadline) renderHomeDashboard(canvas);
    }
  });

  let startInUltra = false;
  try {
    startInUltra = localStorage.getItem(LS_ULTRA_MODE) === '1';
  } catch (_) {}

  if (startInUltra) {
    await enterUltraStudyMode({ silent: true });
  }
}
