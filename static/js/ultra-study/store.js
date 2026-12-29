// Shared Ultra Study Mode data store & persistence layer.
// Reads and writes ONLY the canonical kmaths APIs & localStorage keys so
// Classic UI and Ultra Study Mode remain 100% synchronized at all times.

import {
  api,
  getBookmarkedSet,
  getExamDates,
  refreshBootstrap,
  state,
  toggleBookmark,
} from '../app.js?v=20261229001828';

export const LS_ULTRA_MODE = 'kmaths_ultra_study_mode_v1';
export const LS_REVISIT_QIDS = 'kmaths_revisit_qids_v1';
export const LS_LAST_SESSION = 'kmaths_last_session_v1';
export const LS_DEADLINES = 'kmaths_ultra_deadlines_v1';
export const LS_PINNED_EXAM = 'kmaths_ultra_pinned_exam_v1';
export const LS_DAILY_TARGET = 'kmaths_ultra_daily_target_v1';

// Static 14-volume library metadata across TEXTBOOKS, TOPIC PRACTICE & EXAM PAPERS
export const BOOK_DEFS = [
  // TEXTBOOKS
  {
    slug: 'fm_book1',
    category: 'textbooks',
    title: 'AQA Further Maths Book 1 (AS)',
    shortTitle: 'FM Book 1 (AS)',
    subtitle: 'Complex numbers, matrices, roots, polar & vectors',
    board: 'AQA 7366 / 7367',
    publisher: 'BRIGHTER THINKING',
    yearBand: 'AS / YEAR 1',
    accentColor: '#38BDF8',
    accentRgb: '56, 189, 248',
    glowColor: 'rgba(56, 189, 248, 0.42)',
    iconGlyph: 'i',
    artVariant: 'complex',
    source: 'textbook',
    sourceBookId: 'fm_book1',
  },
  {
    slug: 'fm_book2',
    category: 'textbooks',
    title: 'AQA Further Maths Book 2 (Year 2)',
    shortTitle: 'FM Book 2 (Y2)',
    subtitle: 'De Moivre, further vectors, Maclaurin & ODEs',
    board: 'AQA 7367',
    publisher: 'BRIGHTER THINKING',
    yearBand: 'A LEVEL / YEAR 2',
    accentColor: '#A855F7',
    accentRgb: '168, 85, 247',
    glowColor: 'rgba(168, 85, 247, 0.42)',
    iconGlyph: '∞',
    artVariant: 'hyperbolic',
    source: 'textbook',
    sourceBookId: 'fm_book2',
  },
  {
    slug: 'further_stats',
    category: 'textbooks',
    title: 'AQA Further Statistics',
    shortTitle: 'Further Stats',
    subtitle: 'Poisson, chi-squared, continuous RVs & testing',
    board: 'AQA 7367/3S',
    publisher: 'BRIGHTER THINKING',
    yearBand: 'AS & A LEVEL',
    accentColor: '#14B8A6',
    accentRgb: '20, 184, 166',
    glowColor: 'rgba(20, 184, 166, 0.42)',
    iconGlyph: 'σ',
    artVariant: 'distribution',
    source: 'textbook',
    sourceBookId: 'further_stats',
  },
  {
    slug: 'y13_maths',
    category: 'textbooks',
    title: 'AQA A-Level Maths Year 2',
    shortTitle: 'Maths Year 2',
    subtitle: 'Calculus, vectors, projectiles, moments & normal',
    board: 'AQA 7357',
    publisher: 'BRIGHTER THINKING',
    yearBand: 'YEAR 2 / Y13',
    accentColor: '#3B82F6',
    accentRgb: '59, 130, 246',
    glowColor: 'rgba(59, 130, 246, 0.42)',
    iconGlyph: '∫',
    artVariant: 'calculus',
    source: 'textbook',
    sourceBookId: 'y13_maths',
  },
  {
    slug: 'siklos_core',
    category: 'textbooks',
    title: 'Siklos: Advanced Problems in Core Maths',
    shortTitle: 'Siklos Core',
    subtitle: '66 classic STEP problems with hints & post-mortems',
    board: 'STEP · CAMBRIDGE',
    publisher: 'STEPHEN SIKLOS',
    yearBand: 'CORE EDITION',
    accentColor: '#F59E0B',
    accentRgb: '245, 158, 11',
    glowColor: 'rgba(245, 158, 11, 0.42)',
    iconGlyph: 'Σ',
    artVariant: 'conics',
    source: 'siklos_core',
  },
  {
    slug: 'siklos_apm',
    category: 'textbooks',
    title: 'Siklos: Advanced Problems in Mathematics',
    shortTitle: 'Siklos APM',
    subtitle: '77 preparing-for-university problems across Pure, Mech & Stats',
    board: 'STEP · 2019 ED.',
    publisher: 'OPEN BOOK PUBLISHERS',
    yearBand: '2019 STEP EDITION',
    accentColor: '#F43F5E',
    accentRgb: '244, 63, 94',
    glowColor: 'rgba(244, 63, 94, 0.42)',
    iconGlyph: 'Δ',
    artVariant: 'olympiad',
    source: 'siklos_apm',
  },

  // TOPIC PRACTICE
  {
    slug: 'tp_step_modules',
    category: 'topic_practice',
    title: 'STEP Support Programme Modules',
    shortTitle: 'STEP Modules',
    subtitle: 'Foundation Assignments (1–25+), STEP 2 & STEP 3 modules',
    board: 'CAMBRIDGE SSP',
    publisher: 'STEP SUPPORT PROGRAMME',
    yearBand: 'FND · S2 · S3',
    accentColor: '#6366F1',
    accentRgb: '99, 102, 241',
    glowColor: 'rgba(99, 102, 241, 0.42)',
    iconGlyph: 'λ',
    artVariant: 'lattice',
    source: 'step_modules',
  },
  {
    slug: 'tp_fm_topics',
    category: 'topic_practice',
    title: 'Further Maths Topic Practice (7367)',
    shortTitle: 'FM Topics',
    subtitle: 'All AQA Further Maths Pure, Stats, Mechanics & Discrete topics',
    board: 'AQA 7367',
    publisher: 'TOPIC MASTERY BANK',
    yearBand: 'FULL SPEC',
    accentColor: '#EC4899',
    accentRgb: '236, 72, 153',
    glowColor: 'rgba(236, 72, 153, 0.42)',
    iconGlyph: '∏',
    artVariant: 'network',
    source: 'track_topics',
    track: 'alevel_fm',
  },
  {
    slug: 'tp_maths_topics',
    category: 'topic_practice',
    title: 'A-Level Maths Topic Practice (7357)',
    shortTitle: 'Maths Topics',
    subtitle: '20 Pure, Statistics & Mechanics specification topics',
    board: 'AQA 7357',
    publisher: 'TOPIC MASTERY BANK',
    yearBand: 'FULL SPEC',
    accentColor: '#10B981',
    accentRgb: '16, 185, 129',
    glowColor: 'rgba(16, 185, 129, 0.42)',
    iconGlyph: 'ƒ',
    artVariant: 'waves',
    source: 'track_topics',
    track: 'alevel_maths',
  },
  {
    slug: 'tp_step_topics',
    category: 'topic_practice',
    title: 'STEP Questions by Topic (1987–2025)',
    shortTitle: 'STEP Topics',
    subtitle: '24 curated STEP Pure, Mechanics & Probability topics',
    board: 'STEP 1 · 2 · 3',
    publisher: 'CAMBRIDGE ARCHIVE',
    yearBand: '1987–2025',
    accentColor: '#0EA5E9',
    accentRgb: '14, 165, 233',
    glowColor: 'rgba(14, 165, 233, 0.42)',
    iconGlyph: '∂',
    artVariant: 'tangent',
    source: 'track_topics',
    track: 'step',
  },

  // EXAM PAPERS
  {
    slug: 'ep_step_2_3',
    category: 'exam_papers',
    title: 'STEP 2 & STEP 3 Past Papers',
    shortTitle: 'STEP 2 & 3',
    subtitle: 'Official Cambridge STEP 2 & 3 examination papers',
    board: 'CAMBRIDGE ASSESSMENT',
    publisher: 'OFFICIAL ARCHIVE',
    yearBand: '1987–2025',
    accentColor: '#8B5CF6',
    accentRgb: '139, 92, 246',
    glowColor: 'rgba(139, 92, 246, 0.42)',
    iconGlyph: 'Ⅱ',
    artVariant: 'exam_grid',
    source: 'papers',
    paperMatcher: (p) => p.track === 'step' && /STEP\s*(2|3|II|III)\b/i.test(p.paper || p.title || ''),
  },
  {
    slug: 'ep_step_1',
    category: 'exam_papers',
    title: 'STEP 1 Past Papers Archive',
    shortTitle: 'STEP 1 Archive',
    subtitle: 'Historical STEP 1 papers (great bridge into STEP 2/3)',
    board: 'CAMBRIDGE ASSESSMENT',
    publisher: 'OFFICIAL ARCHIVE',
    yearBand: '1987–2020',
    accentColor: '#F97316',
    accentRgb: '249, 115, 22',
    glowColor: 'rgba(249, 115, 22, 0.42)',
    iconGlyph: 'Ⅰ',
    artVariant: 'exam_grid',
    source: 'papers',
    paperMatcher: (p) => p.track === 'step' && /STEP\s*(1|I)\b/i.test(p.paper || p.title || '') && !/STEP\s*(2|3|II|III)\b/i.test(p.paper || p.title || ''),
  },
  {
    slug: 'ep_aqa_fm',
    category: 'exam_papers',
    title: 'AQA Further Maths Past Papers',
    shortTitle: 'AQA FM Papers',
    subtitle: 'Complete AQA 7367 / 7366 Further Maths series',
    board: 'AQA 7367',
    publisher: 'PAST EXAM SERIES',
    yearBand: '2018–2025',
    accentColor: '#E11D48',
    accentRgb: '225, 29, 72',
    glowColor: 'rgba(225, 29, 72, 0.42)',
    iconGlyph: 'F',
    artVariant: 'exam_grid',
    source: 'papers',
    paperMatcher: (p) => p.track === 'alevel_fm' && p.board === 'AQA',
  },
  {
    slug: 'ep_aqa_maths',
    category: 'exam_papers',
    title: 'AQA A-Level Maths Past Papers',
    shortTitle: 'AQA Maths Papers',
    subtitle: 'Complete AQA 7357 / 7356 A-Level Maths papers',
    board: 'AQA 7357',
    publisher: 'PAST EXAM SERIES',
    yearBand: '2018–2025',
    accentColor: '#2563EB',
    accentRgb: '37, 99, 235',
    glowColor: 'rgba(37, 99, 235, 0.42)',
    iconGlyph: 'M',
    artVariant: 'exam_grid',
    source: 'papers',
    paperMatcher: (p) => p.track === 'alevel_maths' && p.board === 'AQA',
  },
];

export const CATEGORY_LABELS = {
  textbooks: 'Textbooks',
  topic_practice: 'Topic practice',
  exam_papers: 'Exam papers',
};

const _cache = {
  hydrated: false,
  hydrating: null,
  textbooks: null,
  siklos: null,
  papers: null,
  analytics: null,
  today: null,
  wrongQueue: null,
  topicQuestions: new Map(),
  chapterBuilt: new Map(),
  questionLookup: new Map(),
  listeners: new Set(),
};

export function onStoreUpdate(fn) {
  _cache.listeners.add(fn);
  return () => _cache.listeners.delete(fn);
}

export function emitStoreUpdate(reason = 'update') {
  for (const fn of _cache.listeners) {
    try { fn(reason); } catch (err) { console.error('[UltraStudy listener error]', reason, err); }
  }
}

export function isUltraHydrated() {
  return _cache.hydrated;
}

export function getTodayData() {
  return _cache.today;
}

export function getWrongQueueData() {
  return _cache.wrongQueue;
}

export function getAnalyticsData() {
  return _cache.analytics;
}

export function getBookBySlug(slug) {
  return BOOK_DEFS.find((b) => b.slug === slug) || BOOK_DEFS[0];
}

// Revisit flag helpers (synced with Classic bookmark system + localStorage mirror)
export function getRevisitSet() {
  const merged = getBookmarkedSet();
  try {
    const raw = localStorage.getItem(LS_REVISIT_QIDS);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) {
        for (const id of arr) {
          if (id) merged.add(String(id));
        }
      }
    }
  } catch (_) {}
  return merged;
}

export function syncRevisitMirror() {
  try {
    localStorage.setItem(LS_REVISIT_QIDS, JSON.stringify(Array.from(getBookmarkedSet())));
  } catch (_) {}
}

export async function toggleRevisitFlag(qid) {
  if (!qid) return false;
  const nextOn = await toggleBookmark(qid);
  syncRevisitMirror();
  emitStoreUpdate('revisit');
  return nextOn;
}

// Question completion check (respects linked_step_id canonical equivalence)
export function getQuestionStatusForItem(q) {
  const qsMap = state.bootstrap?.question_status || {};
  if (!q) return null;
  if (typeof q === 'string') return qsMap[q] || null;
  return qsMap[q.id] || (q.linked_step_id ? qsMap[q.linked_step_id] : null) || null;
}

export function isItemSolved(q) {
  return getQuestionStatusForItem(q)?.outcome === 'solved';
}

export function getDifficultyLabel(d) {
  const n = Number(d || 2);
  if (n <= 2) return { label: 'Standard', cls: 'standard' };
  if (n <= 3) return { label: 'Challenge', cls: 'challenge' };
  return { label: 'Extension', cls: 'extension' };
}

// Last Session persistence (shared between Classic Solve & Ultra Workspace)
export function getLastSession() {
  try {
    const raw = localStorage.getItem(LS_LAST_SESSION);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch (_) {
    return null;
  }
}

export function saveLastSession({ bookSlug, chapterId, qid, title }) {
  if (!qid) return;
  const cur = getLastSession() || { byBook: {} };
  const entry = {
    bookSlug: bookSlug || cur.bookSlug || '',
    chapterId: chapterId || '',
    qid: String(qid),
    title: String(title || qid),
    ts: Date.now(),
  };
  const next = {
    ...cur,
    ...entry,
    byBook: {
      ...(cur.byBook || {}),
      ...(entry.bookSlug ? { [entry.bookSlug]: entry } : {}),
    },
  };
  try {
    localStorage.setItem(LS_LAST_SESSION, JSON.stringify(next));
  } catch (_) {}
}

export function recordLastSessionFromClassic(q) {
  if (!q || !q.id) return;
  let bookSlug = '';
  if (q.book_id && BOOK_DEFS.some((b) => b.slug === q.book_id)) bookSlug = q.book_id;
  else if (q.source_kind === 'siklos_or_module') bookSlug = 'tp_step_modules';
  else if (q.track === 'step') bookSlug = 'tp_step_topics';
  else if (q.track === 'alevel_fm') bookSlug = 'tp_fm_topics';
  else if (q.track === 'alevel_maths') bookSlug = 'tp_maths_topics';
  saveLastSession({
    bookSlug,
    chapterId: q.chapter_title || q.topic || '',
    qid: q.id,
    title: q.title || q.id,
  });
}

// Deadlines persistence (shared with Classic exam_dates_json + localStorage mirror)
export function getDeadlines() {
  const fromSettings = getExamDates();
  if (Array.isArray(fromSettings) && fromSettings.length) {
    try {
      const localRaw = localStorage.getItem(LS_DEADLINES);
      if (localRaw && !state.bootstrap?.settings?.exam_dates_json) {
        const localArr = JSON.parse(localRaw);
        if (Array.isArray(localArr) && localArr.length) return localArr;
      }
    } catch (_) {}
    return fromSettings;
  }
  try {
    const raw = localStorage.getItem(LS_DEADLINES);
    const arr = raw ? JSON.parse(raw) : [];
    if (Array.isArray(arr) && arr.length) return arr;
  } catch (_) {}
  return [];
}

export async function saveDeadlines(list) {
  const clean = (Array.isArray(list) ? list : [])
    .map((x) => ({
      id: x.id || `ex_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      label: String(x.label || '').trim(),
      date: String(x.date || '').trim(),
    }))
    .filter((x) => x.label && x.date)
    .sort((a, b) => a.date.localeCompare(b.date));
  const json = JSON.stringify(clean);
  try { localStorage.setItem(LS_DEADLINES, json); } catch (_) {}
  if (state.bootstrap?.settings) state.bootstrap.settings.exam_dates_json = json;
  try {
    await api('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ exam_dates_json: json }),
    });
  } catch (_) {}
  emitStoreUpdate('deadlines');
  return clean;
}

export function getPinnedExamId() {
  try { return localStorage.getItem(LS_PINNED_EXAM) || ''; } catch (_) { return ''; }
}

export function setPinnedExamId(id) {
  try { localStorage.setItem(LS_PINNED_EXAM, String(id || '')); } catch (_) {}
  emitStoreUpdate('pinned_exam');
}

export function getDailyTarget(defaultVal = 6) {
  try {
    const n = Number(localStorage.getItem(LS_DAILY_TARGET));
    if (Number.isFinite(n) && n >= 1 && n <= 30) return Math.round(n);
  } catch (_) {}
  return defaultVal;
}

export function setDailyTarget(n) {
  const clamped = Math.max(1, Math.min(30, Math.round(Number(n || 6))));
  try { localStorage.setItem(LS_DAILY_TARGET, String(clamped)); } catch (_) {}
  emitStoreUpdate('target');
  return clamped;
}

// Compute today's questions done count across /api/today & /api/analytics
export function getTodayProgress() {
  const todayStr = state.bootstrap?.today || new Date().toISOString().slice(0, 10);
  const dailySlots = [
    ...(_cache.today?.tracks?.step || []),
    ...(_cache.today?.tracks?.alevel_fm || []),
    ...(_cache.today?.tracks?.alevel_maths || []),
  ];
  const dailyDone = dailySlots.filter((s) => s.status === 'done').length;
  let attemptsToday = 0;
  const act = _cache.analytics?.daily_activity;
  if (Array.isArray(act)) {
    for (const row of act) {
      if (row && (row.date === todayStr || row.day === todayStr)) {
        attemptsToday = Number(row.solved ?? row.count ?? row.attempts ?? 0);
        break;
      }
    }
  } else if (act && typeof act === 'object') {
    const entry = act[todayStr];
    if (typeof entry === 'number') attemptsToday = entry;
    else if (entry && typeof entry === 'object') attemptsToday = Number(entry.solved ?? entry.count ?? entry.attempts ?? 0);
  }
  let statusToday = 0;
  for (const st of Object.values(state.bootstrap?.question_status || {})) {
    if (st && String(st.last_at || '').startsWith(todayStr)) statusToday += 1;
  }
  const doneCount = Math.max(dailyDone, attemptsToday, statusToday);
  const target = getDailyTarget(Math.max(4, dailySlots.length || 6));
  const streakDays = Number(state.bootstrap?.analytics_summary?.streak_days ?? _cache.analytics?.streak_days ?? 0);
  let status = { cls: 'warn', label: 'Behind' };
  const hour = new Date().getHours();
  if (doneCount >= target) status = { cls: 'ok', label: 'Completed' };
  else if (doneCount >= Math.ceil(target * 0.4) || (hour < 14 && doneCount >= 1) || doneCount >= Math.ceil((hour / 22) * target)) {
    status = { cls: 'ok', label: 'On track' };
  } else if (hour >= 18 && doneCount === 0) {
    status = { cls: 'danger', label: 'Behind' };
  }
  return {
    done: doneCount,
    dailyDone,
    dailyTotal: dailySlots.length,
    target,
    streakDays,
    status,
    slots: dailySlots,
  };
}

// ---------------------------------------------------------------------------
// Hydration (two-phase: instant boot from bootstrap, then parallel API fetch)
// ---------------------------------------------------------------------------
function chapterSortKey(title) {
  const s = String(title || '');
  const mc = /^Ch\s+(\d+)/i.exec(s);
  if (mc) return [0, Number(mc[1]), s];
  const mr = /Cross-Topic Review(?:\s+Exercise)?\s+(\d+)/i.exec(s);
  if (mr) return [1, Number(mr[1]), s];
  const mf = /^Foundation Assignment\s+(\d+)/i.exec(s);
  if (mf) return [0, Number(mf[1]), s];
  if (/STEP\s*2/i.test(s)) return [1, 0, s];
  if (/STEP\s*3/i.test(s)) return [2, 0, s];
  return [3, 999, s];
}

function cmpChapterKey(a, b) {
  const ka = chapterSortKey(a);
  const kb = chapterSortKey(b);
  return ka[0] - kb[0] || ka[1] - kb[1] || String(ka[2]).localeCompare(String(kb[2]));
}

export async function hydrateUltraStore({ force = false } = {}) {
  if (_cache.hydrated && !force) return;
  if (_cache.hydrating && !force) return _cache.hydrating;

  _cache.hydrating = (async () => {
    try {
      const [todayRes, analyticsRes, papersRes, wrongRes, tbRes, sikRes] = await Promise.all([
        api('/api/today').catch(() => null),
        api('/api/analytics').catch(() => null),
        api('/api/papers').catch(() => null),
        api('/api/wrong-queue?track=all&active_only=true').catch(() => null),
        api('/api/textbooks').catch(() => null),
        api('/api/siklos-modules').catch(() => null),
      ]);
      if (todayRes) _cache.today = todayRes;
      if (analyticsRes) _cache.analytics = analyticsRes;
      if (papersRes) _cache.papers = papersRes.items || [];
      if (wrongRes) _cache.wrongQueue = wrongRes;
      if (tbRes) _cache.textbooks = tbRes;
      if (sikRes) _cache.siklos = sikRes;

      _cache.chapterBuilt.clear();
      // Index quick-lookup question summaries
      for (const q of (_cache.textbooks?.items || [])) {
        if (q?.id) _cache.questionLookup.set(q.id, q);
      }
      for (const [qid, q] of Object.entries(_cache.siklos?.items_by_id || {})) {
        if (q && qid) _cache.questionLookup.set(qid, q);
      }
      for (const w of (_cache.wrongQueue?.items || [])) {
        if (w?.question?.id) _cache.questionLookup.set(w.question.id, w.question);
      }
      for (const s of [
        ...(_cache.today?.tracks?.step || []),
        ...(_cache.today?.tracks?.alevel_fm || []),
        ...(_cache.today?.tracks?.alevel_maths || []),
      ]) {
        if (s?.question?.id) _cache.questionLookup.set(s.question.id, s.question);
      }
      // Keep localStorage revisit mirror reconciled with backend/IDB bookmarks on first load
      syncRevisitMirror();
      _cache.hydrated = true;
      emitStoreUpdate('hydrated');
    } finally {
      _cache.hydrating = null;
    }
  })();

  return _cache.hydrating;
}

export async function refreshDynamicProgress() {
  try {
    const [todayRes, analyticsRes, wrongRes] = await Promise.all([
      api('/api/today').catch(() => null),
      api('/api/analytics').catch(() => null),
      api('/api/wrong-queue?track=all&active_only=true').catch(() => null),
    ]);
    if (todayRes) _cache.today = todayRes;
    if (analyticsRes) _cache.analytics = analyticsRes;
    if (wrongRes) _cache.wrongQueue = wrongRes;
    emitStoreUpdate('progress');
  } catch (_) {}
}

// ---------------------------------------------------------------------------
// Chapters & Progress Computation for Each of the 14 Volumes
// ---------------------------------------------------------------------------
function buildChaptersForBook(book) {
  if (_cache.chapterBuilt.has(book.slug)) {
    return _cache.chapterBuilt.get(book.slug);
  }
  let chapters = [];

  if (book.source === 'textbook') {
    const raw = (_cache.textbooks?.items || []).filter(
      (q) => q.book_id === book.sourceBookId && q.badge_color && q.badge_color !== 'black',
    );
    const byCh = new Map();
    for (const q of raw) {
      const chName = q.chapter_title || 'General';
      if (!byCh.has(chName)) byCh.set(chName, []);
      byCh.get(chName).push(q);
    }
    const keys = Array.from(byCh.keys()).sort(cmpChapterKey);
    chapters = keys.map((k) => ({
      id: k,
      title: k.replace(/^Ch\s+\d+:\s*/i, ''),
      fullTitle: k,
      items: byCh.get(k).sort((a, b) => {
        const ea = String(a.exercise_name || '');
        const eb = String(b.exercise_name || '');
        return ea.localeCompare(eb, undefined, { numeric: true }) || (Number(a.question_number || 0) - Number(b.question_number || 0));
      }),
      totalCount: byCh.get(k).length,
      lazy: false,
    }));
  } else if (book.source === 'siklos_core') {
    const mod = (_cache.siklos?.modules || []).find((m) => m.id === 'siklos_core_book');
    const itemsMap = _cache.siklos?.items_by_id || {};
    const qids = mod?.question_ids || [];
    const qs = qids.map((id) => itemsMap[id]).filter(Boolean);
    const byMod = new Map();
    for (const q of qs) {
      const label = q.topic_info?.name || q.module || 'Core Problems';
      if (!byMod.has(label)) byMod.set(label, []);
      byMod.get(label).push(q);
    }
    chapters = Array.from(byMod.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([lbl, items]) => ({
        id: lbl,
        title: lbl,
        fullTitle: lbl,
        items,
        totalCount: items.length,
        lazy: false,
      }));
  } else if (book.source === 'siklos_apm') {
    const mod = (_cache.siklos?.modules || []).find((m) => m.id === 'siklos_apm_book');
    const itemsMap = _cache.siklos?.items_by_id || {};
    const secs = mod?.apm_sections || [];
    if (secs.length) {
      for (const sec of secs) {
        for (const tp of (sec.topics || [])) {
          const items = (tp.question_ids || []).map((id) => itemsMap[id]).filter(Boolean);
          if (!items.length) continue;
          chapters.push({
            id: `${sec.id || sec.title}::${tp.id || tp.title}`,
            title: tp.title || tp.name || 'Topic',
            fullTitle: `${sec.title} — ${tp.title || tp.name}`,
            items,
            totalCount: items.length,
            lazy: false,
          });
        }
      }
    } else {
      const qs = (mod?.question_ids || []).map((id) => itemsMap[id]).filter(Boolean);
      const chunkSize = 10;
      for (let i = 0; i < qs.length; i += chunkSize) {
        const part = qs.slice(i, i + chunkSize);
        const label = `Problems ${i + 1}–${i + part.length}`;
        chapters.push({ id: label, title: label, fullTitle: label, items: part, totalCount: part.length, lazy: false });
      }
    }
  } else if (book.source === 'step_modules') {
    const mods = (_cache.siklos?.modules || [])
      .filter((m) => m.group === 'foundation' || m.group === 'step2' || m.group === 'step3')
      .slice()
      .sort((a, b) => cmpChapterKey(a.title, b.title));
    const itemsMap = _cache.siklos?.items_by_id || {};
    chapters = mods.map((m) => {
      const items = (m.question_ids || []).map((id) => itemsMap[id]).filter(Boolean);
      const titleStr = String(m.title || m.id || 'Module');
      return {
        id: m.id,
        title: titleStr.replace(/^Foundation Assignment\s+/i, 'Fnd '),
        fullTitle: titleStr,
        items,
        totalCount: items.length || (m.question_ids?.length || 0),
        lazy: false,
      };
    });
  } else if (book.source === 'track_topics') {
    const hm = _cache.analytics?.heatmaps?.[book.track] || [];
    const fallbackTopics = state.bootstrap?.tracks?.[book.track]?.topics || [];
    const list = hm.length ? hm : fallbackTopics.map((t) => ({ ...t, question_count: 0, attempts: 0, avg_pct: null }));
    chapters = list.map((t) => ({
      id: t.id,
      title: t.name || t.id,
      fullTitle: `${t.module ? `${t.module} · ` : ''}${t.name || t.id}`,
      topicId: t.id,
      track: book.track,
      module: t.module || '',
      items: _cache.topicQuestions.get(`${book.track}::${t.id}`) || null,
      totalCount: Number(t.question_count || 0),
      attemptedCount: Number(t.attempts || 0),
      avgPct: t.avg_pct,
      lazy: true,
    }));
  } else if (book.source === 'papers') {
    const matched = (_cache.papers || [])
      .filter((p) => book.paperMatcher(p))
      .slice()
      .sort((a, b) => Number(b.year || 0) - Number(a.year || 0) || String(a.title || '').localeCompare(String(b.title || '')));
    chapters = matched.map((p) => {
      const briefs = Array.isArray(p.question_briefs) ? p.question_briefs : [];
      const qids = Array.isArray(p.question_ids) ? p.question_ids : [];
      const items = briefs.length
        ? briefs.map((b) => ({
            id: b.id,
            title: `${p.title} Q${b.qnum}`,
            marks: b.marks || (book.track === 'step' ? 20 : 10),
            module: b.module || '',
            topic: b.topic || '',
            topic_info: { id: b.topic || '', name: b.topic_name || b.topic || '' },
            difficulty: book.track === 'step' ? 4 : 3,
            est_minutes: book.track === 'step' ? 30 : 12,
          }))
        : qids.map((id, idx) => ({
            id,
            title: `${p.title} Q${idx + 1}`,
            marks: 10,
            difficulty: 3,
            est_minutes: 15,
          }));
      return {
        id: p.id,
        title: p.title,
        fullTitle: `${p.title}${p.year ? ` (${p.year})` : ''}`,
        year: p.year,
        items,
        totalCount: items.length,
        lazy: false,
      };
    });
  }

  _cache.chapterBuilt.set(book.slug, chapters);
  return chapters;
}

export function getBookChapters(slug) {
  const book = getBookBySlug(slug);
  return buildChaptersForBook(book);
}

export function getBookProgress(slug) {
  const chapters = getBookChapters(slug);
  const qsMap = state.bootstrap?.question_status || {};
  let total = 0;
  let solved = 0;
  let partial = 0;
  let attempted = 0;

  const chStats = chapters.map((ch) => {
    let chTotal = ch.totalCount || (ch.items?.length || 0);
    let chSolved = 0;
    let chPartial = 0;
    if (Array.isArray(ch.items) && ch.items.length) {
      for (const q of ch.items) {
        const st = qsMap[q.id] || (q.linked_step_id ? qsMap[q.linked_step_id] : null);
        if (!st) continue;
        attempted += 1;
        if (st.outcome === 'solved') chSolved += 1;
        else if (st.outcome === 'partial') chPartial += 1;
      }
      total += ch.items.length;
      solved += chSolved;
      partial += chPartial;
      chTotal = ch.items.length;
    } else if (ch.lazy) {
      total += chTotal;
      if (ch.attemptedCount > 0) {
        // Approximate solved from topic avgPct for lazy topic-practice shelves until chapter is opened
        const est = ch.avgPct >= 75 ? Math.min(chTotal, ch.attemptedCount) : Math.floor(ch.attemptedCount * 0.5);
        chSolved = Math.min(chTotal, est);
        chPartial = Math.max(0, Math.min(chTotal - chSolved, ch.attemptedCount - chSolved));
        solved += chSolved;
        partial += chPartial;
        attempted += ch.attemptedCount;
      }
    }
    const pct = chTotal > 0 ? Math.min(100, Math.round(((chSolved + chPartial * 0.5) / chTotal) * 100)) : 0;
    return {
      id: ch.id,
      title: ch.title,
      fullTitle: ch.fullTitle,
      total: chTotal,
      solved: chSolved,
      partial: chPartial,
      pct,
    };
  });

  const pct = total > 0 ? Math.round(((solved + partial * 0.4) / total) * 100) : 0;
  return {
    chaptersCount: chapters.length,
    total,
    solved,
    partial,
    attempted,
    pct,
    segments: chStats,
  };
}

export async function loadChapterItems(bookSlug, chapterId) {
  const book = getBookBySlug(bookSlug);
  const chapters = getBookChapters(bookSlug);
  const ch = chapters.find((c) => c.id === chapterId) || chapters[0];
  if (!ch) return [];
  if (Array.isArray(ch.items)) return ch.items;
  if (ch.lazy && ch.topicId && ch.track) {
    const key = `${ch.track}::${ch.topicId}`;
    if (_cache.topicQuestions.has(key)) {
      ch.items = _cache.topicQuestions.get(key);
      return ch.items;
    }
    const res = await api(`/api/questions?track=${encodeURIComponent(ch.track)}&topic=${encodeURIComponent(ch.topicId)}&limit=160`);
    const items = res.items || [];
    for (const q of items) {
      if (q?.id) _cache.questionLookup.set(q.id, q);
    }
    _cache.topicQuestions.set(key, items);
    ch.items = items;
    ch.totalCount = items.length || ch.totalCount;
    emitStoreUpdate('chapter_loaded');
    return items;
  }
  return [];
}

export function getCheckIndexItems() {
  const revisit = getRevisitSet();
  const wrongItems = _cache.wrongQueue?.items || [];
  const qsMap = state.bootstrap?.question_status || {};
  const byId = new Map();

  for (const w of wrongItems) {
    const q = w.question;
    if (!q?.id) continue;
    byId.set(q.id, {
      id: q.id,
      title: q.title || q.id,
      track: q.track || '',
      topicName: q.topic_info?.name || q.topic || '',
      marks: q.marks || 10,
      difficulty: q.difficulty || 3,
      reason: w.is_due !== false ? 'Due Wrong Retry' : `Scheduled ${w.scheduled_sunday || ''}`,
      kind: 'wrong',
      retryCount: w.retry_count || 0,
      isFlagged: revisit.has(q.id),
    });
  }

  for (const qid of revisit) {
    const existing = byId.get(qid);
    if (existing) {
      existing.isFlagged = true;
      continue;
    }
    const q = _cache.questionLookup.get(qid);
    byId.set(qid, {
      id: qid,
      title: q?.title || qid,
      track: q?.track || '',
      topicName: q?.topic_info?.name || q?.topic || '',
      marks: q?.marks || 10,
      difficulty: q?.difficulty || 2,
      reason: 'Flagged to Revisit',
      kind: 'revisit',
      isFlagged: true,
    });
  }

  for (const [qid, st] of Object.entries(qsMap)) {
    if (st?.outcome !== 'partial') continue;
    if (byId.has(qid)) continue;
    const q = _cache.questionLookup.get(qid);
    byId.set(qid, {
      id: qid,
      title: q?.title || qid,
      track: q?.track || '',
      topicName: q?.topic_info?.name || q?.topic || '',
      marks: st.max_marks || q?.marks || 10,
      difficulty: q?.difficulty || 2,
      reason: `Partial (${st.marks}/${st.max_marks})`,
      kind: 'partial',
      isFlagged: false,
    });
  }

  return Array.from(byId.values());
}

export function getCheckIndexCount() {
  const revisit = getRevisitSet();
  const wrongDue = (_cache.wrongQueue?.items || []).filter((w) => w.is_due !== false).length;
  const wrongCount = wrongDue || (_cache.wrongQueue?.counts?.all || 0);
  const partialCount = Object.values(state.bootstrap?.question_status || {}).filter((s) => s?.outcome === 'partial').length;
  // Compact amber badge count: unique flagged + due wrong (+ partial)
  const seen = new Set(revisit);
  for (const w of (_cache.wrongQueue?.items || [])) {
    if (w?.question?.id) seen.add(w.question.id);
  }
  if (seen.size > 0) return seen.size;
  return wrongCount + partialCount;
}

export async function markQuestionOutcome(q, {
  outcome = 'solved',
  marks = null,
  confidence = 'solid',
  keyIdea = '',
  elapsedSec = 60,
  sourceMode = 'ultra_study',
} = {}) {
  const maxMarks = Number(q.marks || 10);
  const effMarks = marks !== null ? Number(marks) : (outcome === 'solved' ? maxMarks : (outcome === 'wrong' ? 0 : Math.round(maxMarks * 0.5)));
  const res = await api('/api/attempts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      question_id: q.id,
      time_taken_sec: Math.max(0, Math.round(elapsedSec)),
      marks_awarded: effMarks,
      max_marks: maxMarks,
      confidence,
      outcome,
      key_idea: keyIdea,
      source_mode: sourceMode,
    }),
  });
  await refreshBootstrap();
  await refreshDynamicProgress();
  emitStoreUpdate('attempt');
  return res;
}

export async function fetchQuestionDetail(qid) {
  const q = await api(`/api/questions/${encodeURIComponent(qid)}`);
  if (q?.id) _cache.questionLookup.set(q.id, q);
  return q;
}

export async function fetchRandomChallengeQuestion() {
  const r = await api(`/api/questions?status=unseen&sort=random&limit=1&seed=${Date.now()}`);
  return r?.items?.[0] || null;
}

export async function searchAllBooksAndChapters(query) {
  const ql = String(query || '').trim().toLowerCase();
  const bookHits = [];
  const chapterHits = [];
  for (const b of BOOK_DEFS) {
    const bHay = `${b.title} ${b.shortTitle} ${b.subtitle} ${b.board} ${b.category}`.toLowerCase();
    if (!ql || bHay.includes(ql)) {
      bookHits.push({ book: b, score: b.title.toLowerCase().startsWith(ql) ? 3 : 1 });
    }
    const chs = getBookChapters(b.slug);
    for (const ch of chs) {
      if (!ql) break;
      const cHay = `${ch.title} ${ch.fullTitle} ${b.shortTitle}`.toLowerCase();
      if (cHay.includes(ql)) {
        chapterHits.push({ book: b, chapter: ch });
      }
    }
  }
  return {
    books: bookHits.sort((a, b) => b.score - a.score).map((x) => x.book),
    chapters: chapterHits.slice(0, 12),
  };
}
