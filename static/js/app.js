// Main SPA router, global state, KaTeX renderer, and UI helpers

import { renderTodayView } from './views/today.js';
import { renderSolveView } from './views/solve.js';
import { renderSundayView } from './views/sunday.js';
import { renderCompletedView } from './views/completed.js';
import { renderFlashcardsView } from './views/flashcards.js';
import { renderExploreView } from './views/explore.js';
import { renderInterviewsView } from './views/interviews.js';
import { renderPapersView } from './views/papers.js';
import { renderTimedExamView } from './views/timed_exam.js';
import { renderAnalyticsView } from './views/analytics.js';
import { renderToolsView } from './views/tools.js';
import {
  broadcastLocalSync,
  cacheOfflineSchoolPack,
  exportOfflineSyncPayload,
  getOfflineStatus,
  importOfflineSyncPayload,
  initOfflineEngine,
  isStandaloneHost,
  isStaticOrigin,
  onLocalSync,
  pairWithLink,
  pullCloudGist,
  pushCloudGist,
  syncWithPcNow,
} from './offline_engine.js';

export const state = {
  bootstrap: null,
  currentView: 'today',
  viewParams: {},
  historyStack: [],
  timedExam: null,
  exploreState: null,
  interviewsState: null,
  papersState: null,
};

export async function api(url, options = {}) {
  const res = await fetch(url, options);
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const data = await res.json();
      msg = data.error || msg;
    } catch (_) {}
    throw new Error(msg);
  }
  const ctype = res.headers.get('content-type') || '';
  if (ctype.includes('application/json')) return res.json();
  return res;
}

export function toast(msg) {
  const box = document.getElementById('toast-container');
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  box.appendChild(el);
  setTimeout(() => el.remove(), 3400);
}

export function openModal(title, htmlContent) {
  document.getElementById('modal-title').textContent = title;
  const body = document.getElementById('modal-body');
  body.innerHTML = htmlContent;
  renderMathIn(body);
  document.getElementById('modal-backdrop').classList.remove('hidden');
}

export function closeModal() {
  document.getElementById('modal-backdrop').classList.add('hidden');
}

export function resolveScanUrl(rel = '') {
  const r = String(rel || '').replace(/^\/+/, '');
  if (r.startsWith('diagrams/')) return `/api/diagrams/${r.slice('diagrams/'.length)}`;
  return `/api/crops/${r.replace(/^crops\//, '')}`;
}

export function getQuestionScans(q) {
  if (!q) return [];
  const list = (q.full_scan_images && q.full_scan_images.length) ? q.full_scan_images : (q.crop_images || []);
  return Array.from(new Set(list.filter(Boolean)));
}

export async function copyQuestionText(q) {
  const txt = `${q.title || ''}\n\n${(q.latex_question || q.plain_text || '').replace(/!\[[^\]]*\]\([^)]*\)/g, '[diagram]')}`.trim();
  try {
    await navigator.clipboard.writeText(txt);
  } catch (_) {
    const ta = document.createElement('textarea');
    ta.value = txt;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (_) {}
    ta.remove();
  }
  toast('Question copied — paste it into your notes app.');
}

export function openImageLightbox(src, title = 'Question Image') {
  openModal(title, `<div style="text-align:center"><img src="${src}" style="max-width:100%;height:auto;border-radius:6px;background:#fff;padding:8px;" /></div>`);
}

export function renderMathIn(el) {
  if (!el) return;
  if (window.renderMathInElement) {
    try {
      window.renderMathInElement(el, {
        delimiters: [
          { left: '$$', right: '$$', display: true },
          { left: '\\[', right: '\\]', display: true },
          { left: '$', right: '$', display: false },
          { left: '\\(', right: '\\)', display: false },
        ],
        throwOnError: false,
      });
    } catch (_) {}
  }
}

export function formatMarkdownMath(text) {
  if (!text) return '';
  // Protect math blocks ($$...$$, \[...\], \(...\), and multi-line inline $...$) before escaping HTML or inserting <br>
  const stash = [];
  let s = text.replace(/\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|(?<!\\)\$(?!\$)(?:\\.|[^$\\])+\$/g, (m) => {
    stash.push(m);
    return `@@M${stash.length - 1}@@`;
  });
  // Protect markdown images ![alt](url)
  const imgs = [];
  s = s.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_, alt, url) => {
    const safeAlt = escHtml(alt || 'Diagram');
    const safeUrl = escHtml(url.trim());
    imgs.push(`<div class="solution-diagram-wrap" style="margin:12px 0;text-align:center;"><img src="${safeUrl}" alt="${safeAlt}" class="solution-diagram-img" style="max-width:100%;height:auto;border-radius:8px;border:1px solid var(--border);background:#fff;padding:6px;cursor:zoom-in;" /></div>`);
    return `\n\n@@IMG${imgs.length - 1}@@\n\n`;
  });
  s = s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\*\*([MABE]\d+[a-z]*)\*\*/g, '<span class="ms-code-badge">$1</span>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
    .replace(/^---$/gm, '<hr style="border:none;border-top:1px solid var(--border);margin:14px 0;">');
  const paras = s
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => (p.startsWith('@@IMG') ? p : `<p>${p.replace(/\n/g, '<br>')}</p>`));
  let out = paras.join('');
  imgs.forEach((html, idx) => {
    out = out.replace(`@@IMG${idx}@@`, () => html);
  });
  stash.forEach((m, idx) => {
    out = out.replace(`@@M${idx}@@`, () => m);
  });
  return out;
}

export function escHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function trackLabel(track) {
  return {
    step: 'STEP',
    alevel_fm: 'Further Maths',
    alevel_maths: 'A-Level Maths',
    aea: 'AEA',
    interview: 'Oxbridge Interviews',
    cambridge_ia: 'Cambridge IA',
  }[track] || track;
}

const BOARD_ORDER = [
  'Oxford Past Interviews',
  'Cambridge Past Interviews',
  'Oxbridge Past Interviews',
  'Oxbridge Mock Interviews',
  'Interview Prep',
  'STEP',
  'AQA',
  'Edexcel',
  'OCR',
  'OxfordAQA IAL',
  'Edexcel AEA',
  'Cambridge IA',
];

const MODULE_ORDER = [
  'Pure',
  'Statistics',
  'Probability & Statistics',
  'Mechanics',
  'Discrete',
];

export function getCascadingOptions({ track = '', board = '', module = '', interview_type = '' } = {}) {
  const combos = state.bootstrap?.facets?.combinations || [];
  const collegesRaw = state.bootstrap?.facets?.colleges || [];
  const tracksMeta = state.bootstrap?.tracks || {};

  const topicLookup = {};
  Object.values(tracksMeta).forEach((tr) => {
    (tr.topics || []).forEach((tp) => {
      if (!topicLookup[tp.id]) {
        topicLookup[tp.id] = { ...tp, trackName: tr.name };
      }
    });
  });

  const effTrack = track === 'actual_past_interviews' ? 'interview' : track;
  const effIntType = track === 'actual_past_interviews' ? 'actual_past' : interview_type;
  const matchTrack = (r) => !effTrack || r.track === effTrack;
  const matchInt = (r) => !effIntType || (r.interview_type || '') === effIntType;

  const boardSet = new Set();
  combos.filter((r) => matchTrack(r) && matchInt(r)).forEach((r) => {
    if (r.board) boardSet.add(r.board);
  });
  const boards = Array.from(boardSet).sort((a, b) => {
    const ia = BOARD_ORDER.indexOf(a);
    const ib = BOARD_ORDER.indexOf(b);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib) || a.localeCompare(b);
  });

  const effBoard = (board && boards.includes(board)) ? board : (track && boards.length === 1 ? boards[0] : '');

  const modSet = new Set();
  combos
    .filter((r) => matchTrack(r) && matchInt(r) && (!effBoard || r.board === effBoard))
    .forEach((r) => {
      if (r.module) modSet.add(r.module);
    });
  const modules = Array.from(modSet).sort((a, b) => {
    const ia = MODULE_ORDER.indexOf(a);
    const ib = MODULE_ORDER.indexOf(b);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib) || a.localeCompare(b);
  });

  const effMod = (module && modules.includes(module)) ? module : (track && modules.length === 1 ? modules[0] : '');

  const topicIds = new Set();
  combos
    .filter(
      (r) =>
        matchTrack(r) &&
        matchInt(r) &&
        (!effBoard || r.board === effBoard) &&
        (!effMod || r.module === effMod),
    )
    .forEach((r) => {
      if (r.topic) topicIds.add(r.topic);
    });

  const orderedTopics = [];
  const seenTid = new Set();
  const trackOrder = effTrack ? [tracksMeta[effTrack]].filter(Boolean) : Object.values(tracksMeta);
  const strictTrackTopics = effTrack && tracksMeta[effTrack]
    ? new Set((tracksMeta[effTrack].topics || []).map((t) => t.id))
    : null;
  trackOrder.forEach((tr) => {
    (tr.topics || []).forEach((tp) => {
      if (topicIds.has(tp.id) && !seenTid.has(tp.id)) {
        seenTid.add(tp.id);
        orderedTopics.push({ ...tp, trackName: tr.name });
      }
    });
  });
  topicIds.forEach((tid) => {
    if (!seenTid.has(tid) && topicLookup[tid] && (!strictTrackTopics || strictTrackTopics.has(tid))) {
      seenTid.add(tid);
      orderedTopics.push(topicLookup[tid]);
    }
  });

  const colSet = new Set();
  collegesRaw
    .filter((r) => matchTrack(r) && matchInt(r) && (!effBoard || r.board === effBoard))
    .forEach((r) => {
      if (r.college) colSet.add(r.college);
    });
  const colleges = Array.from(colSet).sort((a, b) => a.localeCompare(b));

  return {
    boards,
    modules,
    topics: orderedTopics,
    colleges,
    singleBoard: Boolean(track && boards.length === 1),
    singleModule: Boolean(track && modules.length === 1),
    byTrack: state.bootstrap?.facets?.by_track?.[track] || null,
  };
}

export function sanitizeCascadeState(filters, opts = {}) {
  const { resetBoardIfLocked = false, wasSingleBoard = false, wasSingleModule = false } = opts;
  if (resetBoardIfLocked && wasSingleBoard) filters.board = '';
  if (resetBoardIfLocked && wasSingleModule) filters.module = '';

  const o1 = getCascadingOptions(filters);
  if (o1.singleBoard) {
    filters.board = o1.boards[0];
  } else if (filters.board && !o1.boards.includes(filters.board)) {
    filters.board = '';
  }

  const o2 = getCascadingOptions(filters);
  if (o2.singleModule) {
    filters.module = o2.modules[0];
  } else if (filters.module && !o2.modules.includes(filters.module)) {
    filters.module = '';
  }

  const o3 = getCascadingOptions(filters);
  if (filters.topic && !o3.topics.some((t) => t.id === filters.topic)) {
    filters.topic = '';
  }
  if (filters.college && !o3.colleges.includes(filters.college)) {
    filters.college = '';
  }
  return o3;
}

export function diffLabel(d) {
  return ['', 'Intro', 'Standard', 'Challenging', 'Hard', 'Extension'][d] || `Lvl ${d}`;
}

export function setSidebarOpen(open) {
  const sb = document.getElementById('sidebar');
  const bd = document.getElementById('sidebar-backdrop');
  if (sb) sb.classList.toggle('open', Boolean(open));
  if (bd) bd.classList.toggle('open', Boolean(open));
}

export function navigate(view, params = {}, pushHistory = true) {
  if (pushHistory && state.currentView && state.currentView !== 'solve') {
    state.historyStack.push({ view: state.currentView, params: state.viewParams });
  }
  state.currentView = view;
  state.viewParams = params;
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === view);
  });
  setSidebarOpen(false);
  renderCurrentView();
}

export function navigateBack() {
  const prev = state.historyStack.pop();
  if (prev) navigate(prev.view, prev.params, false);
  else navigate('today', {}, false);
}

export async function refreshBootstrap() {
  state.bootstrap = await api('/api/bootstrap');
  const s = state.bootstrap.analytics_summary;
  document.getElementById('sidebar-streak').textContent = `${s.streak_days} day${s.streak_days === 1 ? '' : 's'}`;
  document.getElementById('nav-wrong-badge').textContent = s.sunday_wrong_size + s.alevel_wrong_size;
  document.getElementById('nav-fc-badge').textContent = s.flashcards_due;
  const intBadge = document.getElementById('nav-interview-badge');
  if (intBadge) intBadge.textContent = (state.bootstrap.counts_by_track?.interview || 0) + (state.bootstrap.counts_by_track?.cambridge_ia || 0);
  document.getElementById('topbar-bank-count').textContent = `${state.bootstrap.total_questions} questions indexed`;
  const theme = state.bootstrap.settings.theme || 'light';
  document.body.dataset.theme = theme;
}

const VIEW_TITLES = {
  today: 'Today',
  solve: 'Solve Question',
  sunday: 'Wrong Bank & Sunday Queue',
  completed: 'Done Questions & Notes',
  flashcards: 'Flashcards (FSRS-4.5)',
  explore: 'Explore & Worksheet PDFs',
  interviews: 'Oxbridge Interviews Studio',
  papers: 'kmaths Papers & Generator',
  timed_exam: 'Online Papers & Mocks',
  analytics: 'Topic Heatmap & Progress',
  tools: 'Fix Crops, Import & Backup',
};

export function mountTopicCombobox(mountEl, opts = {}) {
  if (!mountEl) return;
  const {
    topics = [],
    value = '',
    placeholder = 'All Topics — type to filter...',
    disabled = false,
    showTrackPrefix = false,
    onChange = () => {},
  } = opts;

  const selectedObj = topics.find((t) => t.id === value);
  const labelFor = (t) => (showTrackPrefix && t.trackName ? `[${t.trackName}] ${t.name}` : t.name);
  const currentLabel = selectedObj ? labelFor(selectedObj) : '';

  mountEl.innerHTML = `
    <div class="topic-combo">
      <input type="text" class="topic-combo-input" placeholder="${escHtml(placeholder)}" value="${escHtml(currentLabel)}" ${disabled ? 'disabled' : ''} autocomplete="off" />
      ${(!disabled && value) ? '<button type="button" class="topic-combo-clear" title="Clear topic">✕</button>' : ''}
      <div class="topic-combo-menu hidden"></div>
    </div>
  `;

  const inp = mountEl.querySelector('.topic-combo-input');
  const clearBtn = mountEl.querySelector('.topic-combo-clear');
  const menu = mountEl.querySelector('.topic-combo-menu');
  if (disabled) return;

  const renderMenu = (query = '') => {
    const qLow = query.trim().toLowerCase();
    const matched = qLow ? topics.filter((t) => labelFor(t).toLowerCase().includes(qLow)) : topics;
    const allRow = !qLow
      ? `<div class="topic-combo-opt ${!value ? 'selected' : ''}" data-tid="">All Topics (${topics.length})</div>`
      : '';
    const rows = matched.slice(0, 80).map((t) => `
      <div class="topic-combo-opt ${t.id === value ? 'selected' : ''}" data-tid="${escHtml(t.id)}">${escHtml(labelFor(t))}</div>
    `).join('');
    menu.innerHTML = allRow + (rows || '<div class="muted" style="padding:8px 10px;font-size:12.5px;">No matching topic</div>');
    menu.querySelectorAll('.topic-combo-opt').forEach((row) => {
      row.addEventListener('mousedown', (e) => {
        e.preventDefault();
        menu.classList.add('hidden');
        onChange(row.dataset.tid);
      });
    });
  };

  inp.addEventListener('focus', () => {
    inp.select();
    renderMenu('');
    menu.classList.remove('hidden');
  });
  inp.addEventListener('input', () => {
    renderMenu(inp.value);
    menu.classList.remove('hidden');
  });
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      const first = menu.querySelector('.topic-combo-opt');
      if (first) {
        e.preventDefault();
        menu.classList.add('hidden');
        onChange(first.dataset.tid);
      }
    } else if (e.key === 'Escape') {
      menu.classList.add('hidden');
      inp.value = currentLabel;
      inp.blur();
    }
  });
  inp.addEventListener('blur', () => {
    setTimeout(() => {
      menu.classList.add('hidden');
      inp.value = currentLabel;
    }, 150);
  });
  clearBtn?.addEventListener('mousedown', (e) => {
    e.preventDefault();
    onChange('');
  });
}

export function mountMultiTopicCombobox(mountEl, opts = {}) {
  if (!mountEl) return;
  const {
    topics = [],
    values = [],
    placeholder = 'All Topics — type to add...',
    disabled = false,
    showTrackPrefix = false,
    onChange = () => {},
  } = opts;

  const labelFor = (t) => (showTrackPrefix && t.trackName ? `[${t.trackName}] ${t.name}` : t.name);
  const selectedSet = new Set(values);
  const selectedObjs = values.map((id) => topics.find((t) => t.id === id)).filter(Boolean);

  mountEl.innerHTML = `
    <div class="multi-topic-wrap">
      <div class="topic-combo">
        <input type="text" class="topic-combo-input" placeholder="${escHtml(disabled ? placeholder : (values.length ? `Add another topic (${values.length} chosen)...` : placeholder))}" value="" ${disabled ? 'disabled' : ''} autocomplete="off" />
        <div class="topic-combo-menu hidden"></div>
      </div>
      ${selectedObjs.length ? `
        <div class="topic-chips">
          ${selectedObjs.map((t) => `
            <span class="topic-chip">
              <span>${escHtml(labelFor(t))}</span>
              <button type="button" class="topic-chip-x" data-rm-tid="${escHtml(t.id)}" title="Remove topic">✕</button>
            </span>
          `).join('')}
          <button type="button" class="topic-clear-all">Clear all</button>
        </div>
      ` : ''}
    </div>
  `;

  mountEl.querySelectorAll('[data-rm-tid]').forEach((btn) => {
    btn.addEventListener('click', () => {
      onChange(values.filter((id) => id !== btn.dataset.rmTid));
    });
  });
  mountEl.querySelector('.topic-clear-all')?.addEventListener('click', () => onChange([]));

  const inp = mountEl.querySelector('.topic-combo-input');
  const menu = mountEl.querySelector('.topic-combo-menu');
  if (disabled) return;

  const renderMenu = (query = '') => {
    const qLow = query.trim().toLowerCase();
    const available = topics.filter((t) => !selectedSet.has(t.id));
    const matched = qLow ? available.filter((t) => labelFor(t).toLowerCase().includes(qLow)) : available;
    const rows = matched.slice(0, 80).map((t) => `
      <div class="topic-combo-opt" data-tid="${escHtml(t.id)}">+ ${escHtml(labelFor(t))}</div>
    `).join('');
    menu.innerHTML = rows || `<div class="muted" style="padding:8px 10px;font-size:12.5px;">${available.length ? 'No matching topic' : 'All available topics selected'}</div>`;
    menu.querySelectorAll('.topic-combo-opt').forEach((row) => {
      row.addEventListener('mousedown', (e) => {
        e.preventDefault();
        menu.classList.add('hidden');
        onChange([...values, row.dataset.tid]);
      });
    });
  };

  inp.addEventListener('focus', () => {
    renderMenu('');
    menu.classList.remove('hidden');
  });
  inp.addEventListener('input', () => {
    renderMenu(inp.value);
    menu.classList.remove('hidden');
  });
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      const first = menu.querySelector('.topic-combo-opt');
      if (first) {
        e.preventDefault();
        menu.classList.add('hidden');
        onChange([...values, first.dataset.tid]);
      }
    } else if (e.key === 'Escape') {
      menu.classList.add('hidden');
      inp.value = '';
      inp.blur();
    }
  });
  inp.addEventListener('blur', () => {
    setTimeout(() => {
      menu.classList.add('hidden');
      inp.value = '';
    }, 150);
  });
}

export async function renderCurrentView() {
  document.body.classList.remove('q-fullscreen-mode');
  const container = document.getElementById('app-content');
  const titleEl = document.getElementById('topbar-title');
  titleEl.textContent = VIEW_TITLES[state.currentView] || 'kmaths';
  container.innerHTML = '<div class="muted" style="padding:24px 0;">Loading...</div>';

  try {
    switch (state.currentView) {
      case 'today':
        await renderTodayView(container);
        break;
      case 'solve':
        await renderSolveView(container, state.viewParams);
        break;
      case 'sunday':
        await renderSundayView(container, state.viewParams);
        break;
      case 'completed':
        await renderCompletedView(container, state.viewParams);
        break;
      case 'flashcards':
        await renderFlashcardsView(container);
        break;
      case 'explore':
        await renderExploreView(container);
        break;
      case 'interviews':
        await renderInterviewsView(container, state.viewParams);
        break;
      case 'papers':
        await renderPapersView(container);
        break;
      case 'timed_exam':
        await renderTimedExamView(container, state.viewParams);
        break;
      case 'analytics':
        await renderAnalyticsView(container);
        break;
      case 'tools':
        await renderToolsView(container, state.viewParams);
        break;
      default:
        await renderTodayView(container);
    }
    renderMathIn(container);
  } catch (err) {
    container.innerHTML = `<div class="card"><div class="badge danger">Error</div><p class="mt-2">${escHtml(err.message)}</p></div>`;
  }
}

export function notifyActiveBoardQuestion(questionId) {
  if (!questionId) return;
  broadcastLocalSync({ active_question_id: questionId });
  fetch('/api/board/active', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question_id: questionId }),
  }).catch(() => {});
}

let _syncAssetHash = null;
let _syncDataRev = null;

function startAutoSync() {
  const passiveViews = new Set(['today', 'sunday', 'completed', 'flashcards', 'analytics']);
  const handlePayload = async (msg) => {
    if (!msg) return;
    if (_syncAssetHash && msg.asset_hash && msg.asset_hash !== _syncAssetHash && msg.asset_hash !== 'standalone') {
      window.location.reload();
      return;
    }
    if (msg.asset_hash) _syncAssetHash = msg.asset_hash;

    if (_syncDataRev !== null && msg.data_rev && msg.data_rev > _syncDataRev) {
      _syncDataRev = msg.data_rev;
      await refreshBootstrap();
      if (passiveViews.has(state.currentView)) {
        await renderCurrentView();
      }
      return;
    }
    if (msg.data_rev) _syncDataRev = msg.data_rev;
  };

  onLocalSync((msg) => {
    if (msg && msg.data_rev && (_syncDataRev === null || msg.data_rev > _syncDataRev)) {
      _syncDataRev = msg.data_rev - 1;
    }
    handlePayload(msg);
  });

  if (!isStandaloneHost() && window.EventSource) {
    try {
      const es = new EventSource('/api/events');
      es.onmessage = (ev) => {
        try { handlePayload(JSON.parse(ev.data)); } catch (_) {}
      };
      es.onerror = () => {
        if (isStandaloneHost()) es.close();
      };
    } catch (_) {}
  }
  setInterval(async () => {
    try {
      const ss = await api('/api/sync-state');
      await handlePayload(ss);
    } catch (_) {}
  }, 8000);
}

async function showIpadConnectModal() {
  try {
    const [info, offStatus, cloudStatus] = await Promise.all([
      api('/api/network-info').catch(() => ({ app_urls: [window.location.origin], board_urls: [`${window.location.origin}/board`] })),
      getOfflineStatus(),
      !isStaticOrigin() ? api('/api/cloud-sync-status').catch(() => null) : Promise.resolve(null),
    ]);
    const appUrls = info.app_urls?.length ? info.app_urls : [window.location.origin];
    const boardUrls = info.board_urls?.length ? info.board_urls : [`${window.location.origin}/board`];
    const tailscaleUrls = (info.ips || []).filter((ip) => ip.startsWith('100.'));
    const copyRow = (url, label) => `
      <div class="flex items-center justify-between gap-2 mt-2" style="padding:8px 10px;border-radius:8px;background:var(--surface-subtle);border:1px solid var(--border);">
        <div style="min-width:0;">
          <div style="font-size:11.5px;font-weight:600;color:var(--muted);">${escHtml(label)}</div>
          <code style="font-size:13px;word-break:break-all;">${escHtml(url)}</code>
        </div>
        <button class="btn btn-sm" data-copy-url="${escHtml(url)}">Copy</button>
      </div>
    `;
    const pairUrl = cloudStatus?.pair_url || '';
    const pairBoardUrl = cloudStatus?.pair_board_url || '';
    openModal('iPad Hosting, Two-Way Cloud Auto-Sync & Drawing Board', `
      <div style="padding:12px 14px;border-radius:10px;border:1px solid var(--border);background:var(--surface-subtle);margin-bottom:14px;">
        <div class="flex items-center justify-between wrap gap-2">
          <div>
            <div style="font-weight:700;font-size:14px;">Automatic Two-Way Cloud Sync (PC ↔ GitHub Website)</div>
            <div class="muted" id="cloud-sync-status-line" style="font-size:12.5px;margin-top:2px;">
              ${isStaticOrigin()
                ? (offStatus.cloudPaired ? `☁️ Paired & Auto-Syncing (${offStatus.cloudLastSyncAt ? `last ${offStatus.cloudLastSyncAt.slice(11, 19)} UTC` : 'active'}).` : 'Not paired yet — open the 1-Time Pairing Link from your PC to enable two-way sync.')
                : (cloudStatus?.ok ? `☁️ Active on PC (Gist ${cloudStatus.gist_id.slice(0, 8)}… · ${cloudStatus.last_sync_at ? `last ${cloudStatus.last_sync_at.slice(11, 19)} UTC` : 'ready'}).` : 'Sign into GitHub in Git Credential Manager on PC to activate.')}
            </div>
            <div class="muted" id="offline-pack-status" style="font-size:12px;margin-top:2px;">
              ${offStatus.cachedQuestions ? `Cached ${offStatus.cachedQuestions} questions offline.` : 'Offline pack not cached yet.'}
            </div>
          </div>
          <div class="flex gap-2 wrap">
            ${isStaticOrigin() ? '<button class="btn-primary btn-sm" id="btn-cloud-sync-now">☁️ Sync Cloud Now</button>' : ''}
            <button class="btn btn-sm" id="btn-cache-school-pack">Download Offline School Pack</button>
          </div>
        </div>
        ${pairUrl ? `
          <div class="flex items-center gap-2 wrap mt-2">
            <a class="btn-primary btn-sm" href="${escHtml(pairUrl)}" target="_blank" style="text-decoration:none;">Open Cloud-Synced GitHub Website ↗</a>
            <button class="btn btn-sm" data-copy-url="${escHtml(pairUrl)}">Copy 1-Time iPad Studio Link</button>
            <button class="btn btn-sm" data-copy-url="${escHtml(pairBoardUrl)}">Copy 1-Time iPad Board Link</button>
          </div>
          <div class="muted" style="font-size:11.5px;margin-top:4px;">
            Open the 1-Time iPad Link once on your iPad Safari (before Add to Home Screen) so changes made on your iPad or PC sync automatically in the background!
          </div>
        ` : (isStaticOrigin() && !offStatus.cloudPaired ? `
          <div class="flex items-center gap-2 wrap mt-2">
            <input type="text" id="cloud-pair-inp" placeholder="Paste 1-Time Auto-Sync Link from PC (📱 iPad & Board)..." style="flex:1;min-width:200px;font-size:12.5px;" />
            <button class="btn-primary btn-sm" id="btn-cloud-pair-link">Activate Cloud Auto-Sync</button>
          </div>
        ` : '')}
        <div class="flex items-center gap-2 wrap mt-2">
          <input type="url" id="pc-sync-url-inp" value="${escHtml(offStatus.remotePcUrl || (!isStaticOrigin() ? appUrls[0] : ''))}" placeholder="Home PC or Tailscale URL (e.g. http://192.168.1.35:5050)" style="flex:1;min-width:200px;font-size:12.5px;" />
          <button class="btn btn-sm" id="btn-sync-pc-now">Sync With PC Now</button>
          <button class="btn btn-sm" id="btn-export-school-json">Export Sync File</button>
          <label class="btn btn-sm" style="cursor:pointer;margin:0;">Import Sync File<input type="file" id="inp-import-school-json" accept=".json" class="hidden" /></label>
        </div>
      </div>

      <div style="padding:12px 14px;border-radius:10px;border:1px solid #bfdbfe;background:rgba(37,99,235,0.06);margin-bottom:14px;">
        <div class="flex items-center justify-between wrap gap-2">
          <div style="font-weight:700;font-size:13.5px;color:var(--accent);">Live HTTPS Website (GitHub Pages — Works Anywhere / At School)</div>
          ${!isStaticOrigin() ? '<button class="btn-primary btn-sm" id="btn-publish-github">Update GitHub Website Now</button>' : ''}
        </div>
        ${copyRow('https://kelvin12-dev.github.io/kmaths/', 'kmaths Study Studio Website (HTTPS)')}
        ${copyRow('https://kelvin12-dev.github.io/kmaths/board.html', 'kmaths Drawing Board Website (HTTPS)')}
      </div>

      ${tailscaleUrls.length ? `
        <div style="font-weight:600;font-size:13px;margin-top:10px;">Live From School via Tailscale</div>
        ${tailscaleUrls.map((ip) => copyRow(`http://${ip}:${info.app_port || 5050}`, 'Tailscale Studio URL (Works Outside Home)')).join('')}
        ${tailscaleUrls.map((ip) => copyRow(`http://${ip}:${info.board_port || 5051}`, 'Tailscale Board URL')).join('')}
      ` : ''}

      <div style="font-weight:600;font-size:13px;margin-top:10px;">1. Home Wi-Fi Study Studio URLs (iPad ↔ PC Live Sync)</div>
      ${appUrls.map((u, idx) => copyRow(u, idx === 0 ? 'Primary Wi-Fi / LAN URL' : 'Alternate Network URL')).join('')}
      <div style="font-weight:600;font-size:13px;margin-top:14px;">2. Standalone Squared-Paper Drawing Board</div>
      <div class="muted" style="font-size:12px;">Zero-latency wet ink, Apple Pencil + Stylus palm rejection, 1-finger/2-finger scroll &amp; zoom.</div>
      ${boardUrls.map((u, idx) => copyRow(u, idx === 0 ? 'Dedicated Drawing Board Website (Port 5051)' : 'Alternate Board URL')).join('')}
      ${copyRow(`${appUrls[0]}/board`, 'Board Path on Main Port (/board)')}
    `);

    document.getElementById('btn-cloud-pair-link')?.addEventListener('click', async () => {
      const val = document.getElementById('cloud-pair-inp')?.value.trim() || '';
      if (!val) { toast('Paste your 1-Time Auto-Sync Link from the PC app first.'); return; }
      try {
        await pairWithLink(val);
        toast('Cloud Auto-Sync activated! Pulling your PC progress...');
        await refreshBootstrap();
        await renderCurrentView();
        closeModal();
      } catch (err) {
        toast(err.message);
      }
    });

    document.getElementById('btn-cloud-sync-now')?.addEventListener('click', async (ev) => {
      const btn = ev.currentTarget;
      btn.disabled = true;
      try {
        await pushCloudGist();
        await pullCloudGist(true);
        toast('Cloud sync complete (PC ↔ GitHub)!');
        await refreshBootstrap();
        await renderCurrentView();
      } catch (err) {
        toast(`Cloud sync error: ${err.message}`);
      } finally {
        btn.disabled = false;
      }
    });

    document.getElementById('btn-publish-github')?.addEventListener('click', async (ev) => {
      const btn = ev.currentTarget;
      btn.disabled = true;
      btn.textContent = 'Publishing to GitHub Pages...';
      try {
        const res = await api('/api/publish-github', { method: 'POST' });
        toast(`Published live to ${res.url}`);
      } catch (err) {
        toast(`GitHub publish error: ${err.message}`);
      } finally {
        btn.disabled = false;
        btn.textContent = 'Update GitHub Website Now';
      }
    });

    const stEl = document.getElementById('offline-pack-status');
    document.getElementById('btn-cache-school-pack')?.addEventListener('click', async (ev) => {
      const btn = ev.currentTarget;
      btn.disabled = true;
      try {
        const res = await cacheOfflineSchoolPack(({ step, total, message }) => {
          if (stEl) stEl.textContent = `[${step}/${total}] ${message}`;
        });
        if (stEl) stEl.textContent = `Ready Offline! ${res.cachedQuestions} questions cached locally on this device.`;
        toast(`Cached ${res.cachedQuestions} questions for offline school use.`);
      } catch (err) {
        toast(err.message);
      } finally {
        btn.disabled = false;
      }
    });

    document.getElementById('btn-sync-pc-now')?.addEventListener('click', async () => {
      const urlVal = document.getElementById('pc-sync-url-inp')?.value.trim() || '';
      try {
        const r = await syncWithPcNow(urlVal);
        toast(`Synced with PC! (${Object.values(r.merged || {}).reduce((a, b) => a + b, 0)} updates merged)`);
        await refreshBootstrap();
        await renderCurrentView();
      } catch (err) {
        toast(`Sync note: ${err.message}. Use Export/Import Sync File if browser blocks cross-origin HTTP.`);
      }
    });

    document.getElementById('btn-export-school-json')?.addEventListener('click', async () => {
      const payload = await exportOfflineSyncPayload();
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const u = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = u;
      a.download = `kmaths_ipad_sync_${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(u);
    });

    document.getElementById('inp-import-school-json')?.addEventListener('change', async (ev) => {
      const f = ev.target.files?.[0];
      if (!f) return;
      try {
        const payload = JSON.parse(await f.text());
        if (!isStandaloneHost()) {
          await api('/api/offline-sync', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
        } else {
          await importOfflineSyncPayload(payload);
        }
        toast('Imported & merged sync file cleanly!');
        await refreshBootstrap();
        await renderCurrentView();
      } catch (err) {
        toast(err.message);
      }
    });

    document.querySelectorAll('[data-copy-url]').forEach((b) => {
      b.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(b.dataset.copyUrl);
          toast(`Copied ${b.dataset.copyUrl}`);
        } catch (_) {
          toast(b.dataset.copyUrl);
        }
      });
    });
  } catch (err) {
    toast(err.message);
  }
}

async function init() {
  if (window.__kmathsAppBooted) return;
  window.__kmathsAppBooted = true;
  await initOfflineEngine();
  const topBoardBtn = document.getElementById('open-board-top-btn');
  if (topBoardBtn && (isStaticOrigin() || window.location.pathname.endsWith('index.html'))) {
    topBoardBtn.href = './board.html';
  }
  document.getElementById('nav-list').addEventListener('click', (e) => {
    const btn = e.target.closest('.nav-item');
    if (btn) navigate(btn.dataset.view);
  });
  document.getElementById('mobile-menu-btn')?.addEventListener('click', () => {
    const isOpen = document.getElementById('sidebar')?.classList.contains('open');
    setSidebarOpen(!isOpen);
  });
  document.getElementById('sidebar-backdrop')?.addEventListener('click', () => setSidebarOpen(false));
  document.getElementById('sidebar-close-btn')?.addEventListener('click', () => setSidebarOpen(false));
  document.getElementById('modal-close').addEventListener('click', closeModal);
  document.getElementById('modal-backdrop').addEventListener('click', (e) => {
    if (e.target.id === 'modal-backdrop') closeModal();
  });
  document.getElementById('ipad-connect-btn')?.addEventListener('click', showIpadConnectModal);
  document.getElementById('theme-toggle-btn').addEventListener('click', async () => {
    const next = document.body.dataset.theme === 'dark' ? 'light' : 'dark';
    document.body.dataset.theme = next;
    await api('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ theme: next }),
    });
  });

  if (window.location.hash.startsWith('#solve/')) {
    const qid = decodeURIComponent(window.location.hash.slice(7));
    if (qid) {
      state.currentView = 'solve';
      state.viewParams = { qid, sourceMode: 'explore' };
    }
  }

  await refreshBootstrap();
  await renderCurrentView();
  startAutoSync();
}

init();
