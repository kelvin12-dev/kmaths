// Standalone Offline iPad Host Engine + IndexedDB Store + PC Two-Way Sync + Split-View BroadcastChannel
// Allows kmaths Study Studio & Drawing Board to run 100% locally on an iPad outside home/at school,
// and cleanly syncs with the home PC server when connected.

const DB_NAME = 'kmaths_standalone_v1';
const DB_VERSION = 1;
const BUS_NAME = 'kmaths_local_bus_v1';
const LS_EVENT_KEY = 'kmaths_local_sync_evt';
const LS_FORCE_KEY = 'kmaths_force_standalone';
const LS_PC_URL_KEY = 'kmaths_remote_pc_url';
const LS_ACTIVE_QID_KEY = 'kmaths_local_active_qid';
const LS_CLOUD_KEY = 'kmaths_cloud_creds';
const CLOUD_GIST_FILE = 'kmaths_sync_state.json';

const BASE_URL = new URL('../../', import.meta.url).toString();
const rawFetch = window.fetch.bind(window);

// Canonical taxonomy metadata (synced with taxonomy.py)
const STEP_TOPICS = [
  { id: 'step_proof', name: 'Proof, Logic & Irrationality', module: 'Pure', prereqs: ['al_proof', 'fm_induction'] },
  { id: 'step_algebra', name: 'Algebra, Quadratics & Inequalities', module: 'Pure', prereqs: ['al_algebra', 'fm_graphs_ineq'] },
  { id: 'step_polynomials', name: 'Polynomials & Roots of Equations', module: 'Pure', prereqs: ['al_algebra', 'fm_roots'] },
  { id: 'step_graphs', name: 'Functions, Graphs & Curve Sketching', module: 'Pure', prereqs: ['al_algebra', 'fm_graphs_ineq'] },
  { id: 'step_coord_geom', name: 'Coordinate Geometry & Conics', module: 'Pure', prereqs: ['al_coord_geom', 'fm_graphs_ineq'] },
  { id: 'step_series', name: 'Sequences, Series & Induction', module: 'Pure', prereqs: ['al_series', 'fm_induction', 'fm_series'] },
  { id: 'step_maclaurin', name: 'Binomial, Maclaurin & Limits', module: 'Pure', prereqs: ['al_series', 'fm_maclaurin'] },
  { id: 'step_trig', name: 'Trigonometry & Identities', module: 'Pure', prereqs: ['al_trig'] },
  { id: 'step_explog', name: 'Exponentials & Logarithms', module: 'Pure', prereqs: ['al_explog'] },
  { id: 'step_diff', name: 'Differentiation & Curve Analysis', module: 'Pure', prereqs: ['al_diff'] },
  { id: 'step_integ', name: 'Integration Techniques & Applications', module: 'Pure', prereqs: ['al_integ', 'fm_calculus'] },
  { id: 'step_odes', name: 'Differential Equations', module: 'Pure', prereqs: ['al_integ', 'fm_odes'] },
  { id: 'step_complex', name: 'Complex Numbers', module: 'Pure', prereqs: ['fm_complex'] },
  { id: 'step_vectors', name: 'Vectors & 3D Geometry', module: 'Pure', prereqs: ['al_vectors', 'fm_vectors'] },
  { id: 'step_matrices_polar_hyp', name: 'Matrices, Polar & Hyperbolics', module: 'Pure', prereqs: ['fm_matrices', 'fm_polar', 'fm_hyperbolics'] },
  { id: 'step_number_comb', name: 'Number Theory, Combinatorics & Functional Eqns', module: 'Pure', prereqs: ['al_proof', 'fm_disc_graphs'] },
  { id: 'step_kinematics', name: 'Kinematics & Projectiles', module: 'Mechanics', prereqs: ['al_mech_kinematics', 'al_mech_projectiles'] },
  { id: 'step_forces', name: 'Forces, Friction & Equilibrium', module: 'Mechanics', prereqs: ['al_mech_forces', 'al_mech_moments'] },
  { id: 'step_collisions', name: 'Collisions, Momentum & Energy', module: 'Mechanics', prereqs: ['al_mech_forces', 'al_mech_variable_acc'] },
  { id: 'step_circular_shm', name: 'Circular Motion, SHM & Rigid Bodies', module: 'Mechanics', prereqs: ['al_mech_moments', 'fm_odes'] },
  { id: 'step_prob', name: 'Counting & Conditional Probability', module: 'Probability & Statistics', prereqs: ['al_stat_prob'] },
  { id: 'step_discrete_rv', name: 'Discrete Distributions & Expectation', module: 'Probability & Statistics', prereqs: ['al_stat_binom', 'fm_stat_discrete'] },
  { id: 'step_cont_rv', name: 'Continuous Random Variables', module: 'Probability & Statistics', prereqs: ['al_stat_normal', 'fm_stat_cont'] },
  { id: 'step_hyp_pgf', name: 'Hypothesis Testing, PGFs & Bivariate Stats', module: 'Probability & Statistics', prereqs: ['al_stat_hyp', 'fm_stat_pgf_errors'] },
];

const ALEVEL_MATHS_TOPICS = [
  { id: 'al_proof', name: 'Proof & Logic', module: 'Pure' },
  { id: 'al_algebra', name: 'Algebra & Functions', module: 'Pure' },
  { id: 'al_coord_geom', name: 'Coordinate Geometry', module: 'Pure' },
  { id: 'al_series', name: 'Sequences & Series', module: 'Pure' },
  { id: 'al_trig', name: 'Trigonometry', module: 'Pure' },
  { id: 'al_explog', name: 'Exponentials & Logarithms', module: 'Pure' },
  { id: 'al_diff', name: 'Differentiation', module: 'Pure' },
  { id: 'al_integ', name: 'Integration & Differential Equations', module: 'Pure' },
  { id: 'al_numerical', name: 'Numerical Methods', module: 'Pure' },
  { id: 'al_vectors', name: 'Vectors', module: 'Pure' },
  { id: 'al_stat_data', name: 'Sampling & Data Presentation', module: 'Statistics' },
  { id: 'al_stat_prob', name: 'Probability & Conditional Events', module: 'Statistics' },
  { id: 'al_stat_binom', name: 'Binomial Distribution', module: 'Statistics' },
  { id: 'al_stat_normal', name: 'Normal Distribution', module: 'Statistics' },
  { id: 'al_stat_hyp', name: 'Hypothesis Testing & Correlation', module: 'Statistics' },
  { id: 'al_mech_kinematics', name: 'Kinematics & Motion Graphs', module: 'Mechanics' },
  { id: 'al_mech_forces', name: 'Forces, Friction & Pulleys', module: 'Mechanics' },
  { id: 'al_mech_projectiles', name: 'Projectiles', module: 'Mechanics' },
  { id: 'al_mech_moments', name: 'Moments & Rigid Equilibrium', module: 'Mechanics' },
  { id: 'al_mech_variable_acc', name: 'Variable Acceleration & Vectors', module: 'Mechanics' },
];

const ALEVEL_FM_TOPICS = [
  { id: 'fm_induction', name: 'Proof by Induction', module: 'Pure' },
  { id: 'fm_complex', name: 'Complex Numbers', module: 'Pure' },
  { id: 'fm_matrices', name: 'Matrices & Transformations', module: 'Pure' },
  { id: 'fm_roots', name: 'Roots of Polynomials', module: 'Pure' },
  { id: 'fm_series', name: 'Series & Method of Differences', module: 'Pure' },
  { id: 'fm_maclaurin', name: 'Maclaurin Series & Limits', module: 'Pure' },
  { id: 'fm_graphs_ineq', name: 'Rational Graphs, Conics & Inequalities', module: 'Pure' },
  { id: 'fm_calculus', name: 'Further Calculus & Volumes', module: 'Pure' },
  { id: 'fm_vectors', name: 'Further Vectors & 3D Planes', module: 'Pure' },
  { id: 'fm_polar', name: 'Polar Coordinates', module: 'Pure' },
  { id: 'fm_hyperbolics', name: 'Hyperbolic Functions', module: 'Pure' },
  { id: 'fm_odes', name: 'Further Differential Equations', module: 'Pure' },
  { id: 'fm_numerical', name: 'Further Numerical Methods', module: 'Pure' },
  { id: 'fm_stat_discrete', name: 'Discrete Random Variables', module: 'Statistics' },
  { id: 'fm_stat_poisson', name: 'Poisson & Exponential Distributions', module: 'Statistics' },
  { id: 'fm_stat_cont', name: 'Continuous Random Variables', module: 'Statistics' },
  { id: 'fm_stat_chi_hyp', name: 'Chi-Squared & Goodness of Fit', module: 'Statistics' },
  { id: 'fm_stat_pgf_errors', name: 'Type I/II Errors & PGFs', module: 'Statistics' },
  { id: 'fm_disc_graphs', name: 'Graph Theory & Planarity', module: 'Discrete' },
  { id: 'fm_disc_networks', name: 'Networks, Shortest Path & TSP', module: 'Discrete' },
  { id: 'fm_disc_cpa', name: 'Critical Path Analysis & Scheduling', module: 'Discrete' },
  { id: 'fm_disc_lp', name: 'Linear Programming & Simplex', module: 'Discrete' },
  { id: 'fm_disc_games_groups', name: 'Game Theory & Group Theory', module: 'Discrete' },
  { id: 'fm_mech_momentum', name: 'Momentum, Impulse & Collisions', module: 'Mechanics' },
  { id: 'fm_mech_work_energy', name: 'Work, Energy & Power', module: 'Mechanics' },
  { id: 'fm_mech_elastic_circular', name: 'Elastic Strings, Circular Motion & SHM', module: 'Mechanics' },
  { id: 'fm_mech_com_rigid', name: 'Centres of Mass & Rigid Bodies', module: 'Mechanics' },
];

const DEFAULT_TRACKS = {
  step: { id: 'step', name: 'STEP', topics: STEP_TOPICS },
  alevel_fm: { id: 'alevel_fm', name: 'A-Level Further Maths', topics: ALEVEL_FM_TOPICS },
  alevel_maths: { id: 'alevel_maths', name: 'A-Level Maths', topics: ALEVEL_MATHS_TOPICS },
  aea: { id: 'aea', name: 'AEA', topics: STEP_TOPICS.slice(0, 16) },
  interview: { id: 'interview', name: 'Oxbridge & Interview Prep', topics: [...ALEVEL_MATHS_TOPICS, ...ALEVEL_FM_TOPICS] },
  cambridge_ia: { id: 'cambridge_ia', name: 'Cambridge IA', topics: STEP_TOPICS },
};

const TOPIC_MAP = {};
for (const t of STEP_TOPICS) TOPIC_MAP[t.id] = { ...t, track: 'step' };
for (const t of ALEVEL_MATHS_TOPICS) TOPIC_MAP[t.id] = { ...t, track: 'alevel_maths', prereqs: [] };
for (const t of ALEVEL_FM_TOPICS) TOPIC_MAP[t.id] = { ...t, track: 'alevel_fm', prereqs: [] };

function getTopicInfo(tid) {
  return TOPIC_MAP[tid] || { id: tid, name: tid, module: 'General', track: 'step', prereqs: [] };
}

function nowIso() {
  return new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
}

function todayStr() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function upcomingSundayStr(refDate = new Date()) {
  const d = new Date(refDate.getFullYear(), refDate.getMonth(), refDate.getDate());
  const wd = (d.getDay() + 6) % 7; // Mon=0 .. Sun=6
  const delta = (6 - wd + 7) % 7;
  d.setDate(d.getDate() + delta);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function nextSundayAfterStr(refDate = new Date()) {
  const d = new Date(refDate.getFullYear(), refDate.getMonth(), refDate.getDate());
  const wd = (d.getDay() + 6) % 7;
  let delta = (6 - wd + 7) % 7;
  if (delta === 0) delta = 7;
  d.setDate(d.getDate() + delta);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function makeUid(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

// ---------------------------------------------------------------------------
// IndexedDB Storage Layer
// ---------------------------------------------------------------------------
let _dbPromise = null;
function openDb() {
  if (_dbPromise) return _dbPromise;
  _dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
      if (!db.objectStoreNames.contains('user')) db.createObjectStore('user');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return _dbPromise;
}

async function idbGet(store, key) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readonly');
    const req = tx.objectStore(store).get(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbSet(store, key, val) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).put(val, key);
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
  });
}

// In-memory hot cache
const mem = {
  initialized: false,
  catalog: null,
  qMap: null,
  papers: null,
  similarity: null,
  resourcesHub: null,
  tracks: DEFAULT_TRACKS,
  tables: {
    attempts: [],
    wrong_queue: [],
    daily_sets: [],
    flashcards: [],
    question_notes: [],
    timed_exams: [],
    crop_overrides: [],
    settings: [],
    question_boards: [],
  },
  outboxDirty: false,
  dataRev: 1,
  boardRev: 1,
  activeQid: localStorage.getItem(LS_ACTIVE_QID_KEY) || '',
  backendReachable: !isStaticOrigin(),
};

// ---------------------------------------------------------------------------
// Host / Network Mode Detection & Cross-Tab iPad Bus
// ---------------------------------------------------------------------------
export function isStaticOrigin() {
  if (window.KMATHS_STATIC_HOST === true) return true;
  const h = window.location.hostname || '';
  return (
    h.endsWith('.github.io')
    || h.endsWith('.pages.dev')
    || h.endsWith('.netlify.app')
    || h.endsWith('.vercel.app')
    || window.location.protocol === 'file:'
  );
}

export function isStandaloneHost() {
  try {
    if (localStorage.getItem(LS_FORCE_KEY) === '1') return true;
  } catch (_) {}
  if (isStaticOrigin()) return true;
  if (navigator.onLine === false) return true;
  return !mem.backendReachable;
}

const syncListeners = new Set();
let bc = null;
try {
  if (window.BroadcastChannel) {
    bc = new BroadcastChannel(BUS_NAME);
    bc.onmessage = (ev) => {
      const msg = ev.data || {};
      if (msg.active_question_id) mem.activeQid = msg.active_question_id;
      if (msg.data_rev) mem.dataRev = Math.max(mem.dataRev, msg.data_rev);
      if (msg.board_rev) mem.boardRev = Math.max(mem.boardRev, msg.board_rev);
      syncListeners.forEach((cb) => { try { cb(msg); } catch (_) {} });
    };
  }
} catch (_) {}

window.addEventListener('storage', (ev) => {
  if (ev.key === LS_EVENT_KEY && ev.newValue) {
    try {
      const msg = JSON.parse(ev.newValue);
      if (msg.active_question_id) mem.activeQid = msg.active_question_id;
      syncListeners.forEach((cb) => { try { cb(msg); } catch (_) {} });
    } catch (_) {}
  }
});

export function onLocalSync(cb) {
  syncListeners.add(cb);
  return () => syncListeners.delete(cb);
}

export function broadcastLocalSync(patch = {}) {
  if (patch.active_question_id) {
    mem.activeQid = patch.active_question_id;
    try { localStorage.setItem(LS_ACTIVE_QID_KEY, mem.activeQid); } catch (_) {}
  }
  const msg = {
    active_question_id: mem.activeQid,
    data_rev: mem.dataRev,
    board_rev: mem.boardRev,
    ts: Date.now(),
    ...patch,
  };
  try { bc?.postMessage(msg); } catch (_) {}
  try { localStorage.setItem(LS_EVENT_KEY, JSON.stringify(msg)); } catch (_) {}
}

// ---------------------------------------------------------------------------
// Static Asset URL Rewriter (works on Flask root AND GitHub Pages subpath)
// ---------------------------------------------------------------------------
function rewriteApiAssetPath(urlStr) {
  if (!urlStr || typeof urlStr !== 'string') return urlStr;
  if (!isStaticOrigin() && mem.backendReachable) return urlStr;
  if (urlStr.startsWith('/api/diagrams/')) {
    return `${BASE_URL}data/diagrams/${urlStr.slice('/api/diagrams/'.length)}`;
  }
  if (urlStr.startsWith('/api/crops/')) {
    return `${BASE_URL}data/crops/${urlStr.slice('/api/crops/'.length)}`;
  }
  if (urlStr.startsWith('/board')) {
    return `${BASE_URL}board.html${urlStr.slice('/board'.length)}`;
  }
  return urlStr;
}

function rewriteTextAssetPaths(text) {
  if (!text || (!isStaticOrigin() && mem.backendReachable)) return text;
  return text
    .replace(/\/api\/diagrams\//g, `${BASE_URL}data/diagrams/`)
    .replace(/\/api\/crops\//g, `${BASE_URL}data/crops/`);
}

let _imgObserverStarted = false;
function startStaticImageObserver() {
  if (_imgObserverStarted || !isStaticOrigin()) return;
  _imgObserverStarted = true;
  const fixEl = (el) => {
    if (!el || el.nodeType !== 1) return;
    if (el.tagName === 'IMG') {
      const src = el.getAttribute('src') || '';
      if (src.startsWith('/api/diagrams/') || src.startsWith('/api/crops/')) {
        el.setAttribute('src', rewriteApiAssetPath(src));
      }
      const lb = el.getAttribute('data-lightbox') || '';
      if (lb.startsWith('/api/diagrams/') || lb.startsWith('/api/crops/')) {
        el.setAttribute('data-lightbox', rewriteApiAssetPath(lb));
      }
    } else if (el.tagName === 'A') {
      const href = el.getAttribute('href') || '';
      if (href === '/board' || href.startsWith('/board?')) {
        el.setAttribute('href', rewriteApiAssetPath(href));
      }
    }
  };
  const scanSubtree = (root) => {
    fixEl(root);
    root?.querySelectorAll?.('img, a')?.forEach(fixEl);
  };
  scanSubtree(document.body);
  document.addEventListener('click', (e) => {
    const a = e.target?.closest?.('a[href^="/api/source-pdf"]');
    if (a && isStandaloneHost()) {
      e.preventDefault();
      alert('Full source PDF booklets stay on your home PC server — all questions, crops & worked solutions are already offline on this site.');
    }
  });
  const mo = new MutationObserver((muts) => {
    for (const m of muts) {
      if (m.type === 'attributes') {
        fixEl(m.target);
      } else if (m.addedNodes) {
        m.addedNodes.forEach(scanSubtree);
      }
    }
  });
  if (document.body) {
    mo.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['src', 'data-lightbox', 'href'],
    });
  }
}

// ---------------------------------------------------------------------------
// Local Store Loading & Persisting
// ---------------------------------------------------------------------------
let _initPromise = null;
let _catalogPromise = null;

async function loadUserTablesFromIdb() {
  const saved = await idbGet('user', 'tables');
  if (saved && typeof saved === 'object') {
    for (const k of Object.keys(mem.tables)) {
      if (Array.isArray(saved[k])) mem.tables[k] = saved[k];
    }
  }
  mem.outboxDirty = Boolean(await idbGet('user', 'outbox_dirty'));
}

async function saveUserTablesToIdb(markOutbox = true) {
  if (markOutbox) mem.outboxDirty = true;
  await idbSet('user', 'tables', mem.tables);
  await idbSet('user', 'outbox_dirty', mem.outboxDirty);
  if (markOutbox && isStaticOrigin()) scheduleCloudPush();
}

async function ensureCatalogLoaded() {
  if (mem.catalog && mem.qMap) return mem.catalog;
  if (_catalogPromise) return _catalogPromise;
  _catalogPromise = (async () => {
    const cachedCat = await idbGet('meta', 'catalog');
    if (Array.isArray(cachedCat) && cachedCat.length) {
      mem.catalog = cachedCat;
      mem.papers = (await idbGet('meta', 'papers')) || [];
      mem.similarity = (await idbGet('meta', 'similarity')) || {};
      mem.resourcesHub = (await idbGet('meta', 'resources_hub')) || [];
      mem.tracks = (await idbGet('meta', 'tracks')) || DEFAULT_TRACKS;
    } else {
      const catUrl = isStaticOrigin() ? `${BASE_URL}data/catalog.json` : '/api/offline-catalog';
      const papUrl = isStaticOrigin() ? `${BASE_URL}data/papers_index.json` : '/api/papers';
      const simUrl = isStaticOrigin() ? `${BASE_URL}data/similarity.json` : '/api/offline-similarity';
      const hubUrl = isStaticOrigin() ? `${BASE_URL}data/resources_hub.json` : '/api/resources-hub';

      const catRes = await rawFetch(catUrl);
      if (!catRes.ok) throw new Error('Offline question bank not yet cached. Connect to host once and click "Download Offline School Pack".');
      mem.catalog = await catRes.json();
      await idbSet('meta', 'catalog', mem.catalog);

      try {
        const pRes = await rawFetch(papUrl);
        if (pRes.ok) {
          const pj = await pRes.json();
          mem.papers = Array.isArray(pj) ? pj : (pj.items || []);
          await idbSet('meta', 'papers', mem.papers);
        }
      } catch (_) {}

      try {
        const sRes = await rawFetch(simUrl);
        if (sRes.ok) {
          mem.similarity = await sRes.json();
          await idbSet('meta', 'similarity', mem.similarity);
        }
      } catch (_) {}

      try {
        const hRes = await rawFetch(hubUrl);
        if (hRes.ok) {
          const hj = await hRes.json();
          mem.resourcesHub = Array.isArray(hj) ? hj : (hj.sections || []);
          await idbSet('meta', 'resources_hub', mem.resourcesHub);
        }
      } catch (_) {}

      await idbSet('meta', 'cached_at', nowIso());
    }

    mem.qMap = new Map();
    for (const q of mem.catalog) mem.qMap.set(q.id, q);
    return mem.catalog;
  })();
  try {
    return await _catalogPromise;
  } finally {
    _catalogPromise = null;
  }
}
      if (hRes.ok) {
        const hj = await hRes.json();
        mem.resourcesHub = Array.isArray(hj) ? hj : (hj.sections || []);
        await idbSet('meta', 'resources_hub', mem.resourcesHub);
      }
    } catch (_) {}

    await idbSet('meta', 'cached_at', nowIso());
  }

  mem.qMap = new Map();
  for (const q of mem.catalog) mem.qMap.set(q.id, q);
  return mem.catalog;
}

function getSettingsDict() {
  const out = {
    theme: 'light',
    maths_daily_mode: 'stats_mech_first',
    step_include_applied: 'true',
    target_retention: '0.90',
    spoiler_safe: 'false',
    ai_provider: 'none',
    ai_api_key: '',
  };
  for (const row of mem.tables.settings || []) {
    if (row && row.key != null) out[row.key] = row.value;
  }
  return out;
}

function enrichQuestion(q) {
  if (!q) return null;
  const ovr = (mem.tables.crop_overrides || []).find((r) => r.question_id === q.id);
  const noteRow = (mem.tables.question_notes || []).find((r) => r.question_id === q.id);
  const atts = (mem.tables.attempts || [])
    .filter((a) => a.question_id === q.id)
    .sort((a, b) => (b.attempted_at || '').localeCompare(a.attempted_at || ''))
    .slice(0, 5);
  const inWrong = (mem.tables.wrong_queue || []).some((w) => w.question_id === q.id && w.status === 'active');

  const item = {
    ...q,
    latex_question: rewriteTextAssetPaths(q.latex_question),
    latex_solution: rewriteTextAssetPaths(q.latex_solution),
    effective_crop_images: (q.crop_images || []).map((c) => c),
    effective_latex: rewriteTextAssetPaths(ovr?.latex_override || q.latex_question || ''),
    render_mode: ovr?.render_mode_override || q.render_mode || (q.latex_question ? 'modern_latex' : 'image'),
    crop_verified: ovr ? Boolean(ovr.verified) : !q.needs_crop_review,
    user_note: noteRow?.key_idea || '',
    attempts: atts,
    in_wrong_queue: inWrong,
    topic_info: getTopicInfo(q.topic),
    prereq_infos: (getTopicInfo(q.topic).prereqs || []).map(getTopicInfo),
  };
  return item;
}

function getSimilarQuestionsLocal(qid, limit = 6) {
  const list = (mem.similarity && mem.similarity[qid]) || [];
  const out = [];
  for (const e of list) {
    const cand = mem.qMap?.get(e.id);
    if (!cand) continue;
    const en = enrichQuestion(cand);
    en.similarity_score = e.score;
    out.push(en);
    if (out.length >= limit) break;
  }
  return out;
}

// ---------------------------------------------------------------------------
// FSRS-4.5 Algorithm (JS parity with scheduler.py)
// ---------------------------------------------------------------------------
const FSRS_W = [
  0.4072, 1.1829, 3.1262, 15.4722, 7.2102, 0.5316, 1.0651, 0.0234,
  1.616, 0.1544, 1.0824, 1.9813, 0.0953, 0.2975, 2.2042, 0.2407,
  2.9466, 0.5034, 0.6567,
];
const FSRS_FACTOR = 19.0 / 81.0;
const FSRS_DECAY = -0.5;
const clampD = (d) => Math.max(1.0, Math.min(10.0, d));
const initStability = (g) => Math.max(0.1, FSRS_W[g - 1]);
const initDifficulty = (g) => clampD(FSRS_W[4] - Math.exp(FSRS_W[5] * (g - 1)) + 1.0);
const retrievability = (el, s) => (s <= 0 ? 0.0 : Math.pow(1.0 + FSRS_FACTOR * Math.max(0.0, el) / s, FSRS_DECAY));
const nextInterval = (s, ret = 0.9) => Math.max(1.0, Math.round(((s / FSRS_FACTOR) * (Math.pow(ret, 1.0 / FSRS_DECAY) - 1.0)) * 10) / 10);

function computeFsrsNextLocal(card, grade, ret = 0.9) {
  const now = new Date();
  const reps = Number(card.reps || 0);
  const lapses = Number(card.lapses || 0);
  const state = card.state || 'new';
  let newS, newD, newReps, newLapses, newState, schedDays;

  if (reps === 0 || state === 'new') {
    newS = initStability(grade);
    newD = initDifficulty(grade);
    newReps = 1;
    newLapses = lapses + (grade === 1 ? 1 : 0);
    newState = grade === 1 ? 'learning' : 'review';
    schedDays = grade === 1 ? 0.01 : (grade === 2 ? 0.5 : nextInterval(newS, ret));
  } else {
    const elapsed = card.last_review
      ? Math.max(0.0, (now.getTime() - new Date(card.last_review).getTime()) / 86400000.0)
      : Number(card.elapsed_days || 1.0);
    const s = Math.max(0.1, Number(card.stability || 1.0));
    const d = Number(card.difficulty || 5.0);
    const r = retrievability(elapsed, s);
    const dNext = d - FSRS_W[6] * (grade - 3.0);
    newD = clampD(FSRS_W[7] * initDifficulty(4) + (1.0 - FSRS_W[7]) * dNext);

    if (grade === 1) {
      newS = Math.max(
        0.1,
        FSRS_W[11] * Math.pow(newD, -FSRS_W[12]) * (Math.pow(s + 1.0, FSRS_W[13]) - 1.0) * Math.exp(FSRS_W[14] * (1.0 - r)),
      );
      newLapses = lapses + 1;
      newState = 'relearning';
      schedDays = 0.02;
    } else {
      const hardPen = grade === 2 ? FSRS_W[15] : 1.0;
      const easyBon = grade === 4 ? FSRS_W[16] : 1.0;
      newS = Math.max(
        0.1,
        s * (1.0 + Math.exp(FSRS_W[8]) * (11.0 - newD) * Math.pow(s, -FSRS_W[9]) * (Math.exp(FSRS_W[10] * (1.0 - r)) - 1.0) * hardPen * easyBon),
      );
      newLapses = lapses;
      newState = 'review';
      schedDays = nextInterval(newS, ret);
    }
    newReps = reps + 1;
  }

  const dueDt = new Date(now.getTime() + schedDays * 86400000.0);
  return {
    stability: Math.round(newS * 10000) / 10000,
    difficulty: Math.round(newD * 10000) / 10000,
    elapsed_days: 0.0,
    scheduled_days: Math.round(schedDays * 100) / 100,
    reps: newReps,
    lapses: newLapses,
    state: newState,
    due_date: dueDt.toISOString().replace(/\.\d{3}Z$/, 'Z'),
    last_review: now.toISOString().replace(/\.\d{3}Z$/, 'Z'),
  };
}

function formatIntervalLabel(days) {
  if (days < 1 / 24) return `${Math.max(1, Math.round(days * 1440))}m`;
  if (days < 1) return `${Math.max(1, Math.round(days * 24))}h`;
  if (days < 30) return `${Math.round(days)}d`;
  if (days < 365) return `${Math.round((days / 30) * 10) / 10}mo`;
  return `${Math.round((days / 365) * 10) / 10}y`;
}

function previewFsrsIntervals(card, ret = 0.9) {
  return {
    1: formatIntervalLabel(computeFsrsNextLocal(card, 1, ret).scheduled_days),
    2: formatIntervalLabel(computeFsrsNextLocal(card, 2, ret).scheduled_days),
    3: formatIntervalLabel(computeFsrsNextLocal(card, 3, ret).scheduled_days),
    4: formatIntervalLabel(computeFsrsNextLocal(card, 4, ret).scheduled_days),
  };
}

// ---------------------------------------------------------------------------
// Daily Scheduler & Analytics (Local Parity)
// ---------------------------------------------------------------------------
function computeTopicStatsLocal(track) {
  const stats = {};
  for (const r of (mem.tables.attempts || [])) {
    if (r.track !== track) continue;
    const t = r.topic;
    if (!stats[t]) stats[t] = { last_seen: null, scores: [], count: 0, avg_score: 0 };
    stats[t].last_seen = (r.attempted_at || '').slice(0, 10);
    stats[t].count += 1;
    let ratio = r.max_marks > 0 ? (r.marks_awarded / r.max_marks) : 0;
    if (r.time_taken_sec > 3300 && ratio >= 0.7) ratio *= 0.75;
    if (r.confidence === 'blind_guess') ratio *= 0.65;
    else if (r.confidence === 'shaky') ratio *= 0.85;
    stats[t].scores.push(ratio);
  }
  const recentDaily = (mem.tables.daily_sets || []).filter((d) => d.track === track).slice(-20);
  for (const r of recentDaily) {
    const t = r.topic;
    if (!stats[t]) stats[t] = { last_seen: null, scores: [], count: 0, avg_score: 0 };
    if (!stats[t].last_seen || r.date_str > stats[t].last_seen) stats[t].last_seen = r.date_str;
  }
  for (const st of Object.values(stats)) {
    st.avg_score = st.scores.length ? st.scores.reduce((a, b) => a + b, 0) / st.scores.length : 0;
  }
  return stats;
}

function pickQuestionForTopicLocal(track, tid, targetDiff, excludeIds) {
  const attempted = new Set((mem.tables.attempts || []).map((a) => a.question_id));
  const pool = mem.catalog.filter((q) => q.track === track && q.topic === tid && !excludeIds.has(q.id));
  if (!pool.length) return null;
  const unseen = pool.filter((q) => !attempted.has(q.id));
  const cands = unseen.length ? unseen : pool;
  cands.sort((a, b) => {
    const fa = a.needs_crop_review ? 1 : 0;
    const fb = b.needs_crop_review ? 1 : 0;
    if (fa !== fb) return fa - fb;
    const da = Math.abs((a.difficulty || 2) - targetDiff);
    const db = Math.abs((b.difficulty || 2) - targetDiff);
    if (da !== db) return da - db;
    const sa = (a.latex_solution || a.solution_pdfs?.length) ? 0 : 1;
    const sb = (b.latex_solution || b.solution_pdfs?.length) ? 0 : 1;
    return sa - sb || (Math.random() - 0.5);
  });
  return cands[0];
}

function daysBetweenDates(aStr, bStr) {
  const da = new Date(`${aStr}T00:00:00`);
  const db = new Date(`${bStr}T00:00:00`);
  return Math.round((db.getTime() - da.getTime()) / 86400000);
}

function pickStepTopicsLocal(dstr, settings) {
  const includeApplied = (settings.step_include_applied || 'true').toLowerCase() === 'true';
  const avail = new Set(mem.catalog.filter((q) => q.track === 'step').map((q) => q.topic));
  const stats = computeTopicStatsLocal('step');
  const scoreCmp = (aTid, bTid) => {
    const key = (tid) => {
      const st = stats[tid];
      if (!st || !st.last_seen) return [1, 9999, 1.0, Math.random()];
      const days = daysBetweenDates(st.last_seen, dstr);
      return [days >= 14 ? 1 : 0, days, 1.0 - st.avg_score, Math.random()];
    };
    const ka = key(aTid);
    const kb = key(bTid);
    for (let i = 0; i < 4; i++) if (kb[i] !== ka[i]) return kb[i] - ka[i];
    return 0;
  };
  const mainCands = STEP_TOPICS.filter((t) => avail.has(t.id) && t.module !== 'Probability & Statistics' && (includeApplied || t.module === 'Pure')).map((t) => t.id);
  mainCands.sort(scoreCmp);
  const statsCands = STEP_TOPICS.filter((t) => avail.has(t.id) && t.module === 'Probability & Statistics').map((t) => t.id);
  statsCands.sort(scoreCmp);
  const picked = mainCands.slice(0, 2);
  if (statsCands.length) return [...picked, statsCands[0]];
  return picked;
}

function pickFmTopicsLocal(dstr) {
  const avail = new Set(mem.catalog.filter((q) => q.track === 'alevel_fm').map((q) => q.topic));
  const stats = computeTopicStatsLocal('alevel_fm');
  const sortByScore = (list) => list.slice().sort((a, b) => {
    const ka = stats[a.id]?.last_seen ? daysBetweenDates(stats[a.id].last_seen, dstr) : 9999;
    const kb = stats[b.id]?.last_seen ? daysBetweenDates(stats[b.id].last_seen, dstr) : 9999;
    if (kb !== ka) return kb - ka;
    return (1 - (stats[b.id]?.avg_score || 0)) - (1 - (stats[a.id]?.avg_score || 0));
  });
  const topN = (mod, n) => sortByScore(ALEVEL_FM_TOPICS.filter((t) => t.module === mod && avail.has(t.id))).slice(0, n).map((t) => t.id);
  return [...topN('Pure', 2), ...topN('Statistics', 1), ...topN('Mechanics', 1)];
}

function pickMathsTopicsLocal(dstr, settings) {
  const mode = settings.maths_daily_mode || 'stats_mech_first';
  const availSet = new Set(mem.catalog.filter((q) => q.track === 'alevel_maths').map((q) => q.topic));
  const avail = ALEVEL_MATHS_TOPICS.filter((t) => availSet.has(t.id));
  const stats = computeTopicStatsLocal('alevel_maths');
  const sortFn = (a, b) => {
    const ka = stats[a.id]?.last_seen ? daysBetweenDates(stats[a.id].last_seen, dstr) : 9999;
    const kb = stats[b.id]?.last_seen ? daysBetweenDates(stats[b.id].last_seen, dstr) : 9999;
    return kb - ka || (Math.random() - 0.5);
  };
  const statList = avail.filter((t) => t.module === 'Statistics').sort(sortFn);
  const mechList = avail.filter((t) => t.module === 'Mechanics').sort(sortFn);
  if (mode === 'stats_mech_first' && statList.length && mechList.length) {
    return [statList[0].id, mechList[0].id];
  }
  const all = avail.sort(sortFn);
  return all.slice(0, 2).map((t) => t.id);
}

async function getTodayLocal(dstr = todayStr()) {
  await ensureCatalogLoaded();
  const settings = getSettingsDict();
  const expected = { step: 3, alevel_fm: 4, alevel_maths: 2 };
  const slotRoles = {
    'step:0': 'STEP Rotation', 'step:1': 'STEP Rotation', 'step:2': 'STEP Stats Side',
    'alevel_fm:0': 'FM Pure 1', 'alevel_fm:1': 'FM Pure 2', 'alevel_fm:2': 'FM Statistics', 'alevel_fm:3': 'FM Mechanics',
    'alevel_maths:0': 'A-Level Maths', 'alevel_maths:1': 'A-Level Maths',
  };

  let changed = false;
  const tracksOut = {};
  for (const track of ['step', 'alevel_fm', 'alevel_maths']) {
    const need = expected[track];
    let rows = (mem.tables.daily_sets || []).filter((r) => r.date_str === dstr && r.track === track).sort((a, b) => a.slot_index - b.slot_index);
    if (rows.length < need) {
      const used = new Set(rows.map((r) => r.question_id));
      const topics = track === 'step' ? pickStepTopicsLocal(dstr, settings) : (track === 'alevel_fm' ? pickFmTopicsLocal(dstr) : pickMathsTopicsLocal(dstr, settings));
      const stats = computeTopicStatsLocal(track);
      for (let i = 0; i < need; i++) {
        if (rows.some((r) => r.slot_index === i)) continue;
        const tid = topics[i] || topics[0];
        const st = stats[tid] || {};
        const tDiff = (st.count || 0) === 0 || (st.avg_score || 0) < 0.6 ? 2 : ((st.avg_score || 0) < 0.8 ? 3 : 4);
        let picked = pickQuestionForTopicLocal(track, tid, tDiff, used);
        if (!picked) {
          picked = mem.catalog.find((q) => q.track === track && !used.has(q.id));
        }
        if (picked) {
          used.add(picked.id);
          mem.tables.daily_sets.push({
            date_str: dstr,
            track,
            slot_index: i,
            question_id: picked.id,
            topic: picked.topic,
            status: 'pending',
            swapped_from_ids: '[]',
          });
          changed = true;
        }
      }
      rows = (mem.tables.daily_sets || []).filter((r) => r.date_str === dstr && r.track === track).sort((a, b) => a.slot_index - b.slot_index);
    }
    tracksOut[track] = rows.map((r) => {
      const q = mem.qMap.get(r.question_id);
      return q ? {
        slot_index: r.slot_index,
        slot_role: slotRoles[`${track}:${r.slot_index}`] || track.toUpperCase(),
        status: r.status,
        topic: r.topic,
        topic_info: getTopicInfo(r.topic),
        question: enrichQuestion(q),
      } : null;
    }).filter(Boolean);
  }
  if (changed) await saveUserTablesToIdb(true);

  const cutoff14 = new Date(Date.now() - 13 * 86400000).toISOString().slice(0, 10);
  const coveredIds = new Set((mem.tables.attempts || []).filter((a) => a.track === 'step' && (a.attempted_at || '').slice(0, 10) >= cutoff14).map((a) => a.topic));
  const availStepTopics = STEP_TOPICS.filter((t) => mem.catalog.some((q) => q.track === 'step' && q.topic === t.id));
  const coveredCount = availStepTopics.filter((t) => coveredIds.has(t.id)).length;

  const wrongItems = (mem.tables.wrong_queue || []).filter((w) => w.status === 'active');
  return {
    date: dstr,
    is_sunday: new Date(`${dstr}T12:00:00`).getDay() === 0,
    upcoming_sunday: upcomingSundayStr(new Date(`${dstr}T12:00:00`)),
    tracks: tracksOut,
    step_14day_coverage: {
      covered_count: coveredCount,
      total_topics: availStepTopics.length,
      covered_topic_ids: Array.from(coveredIds).sort(),
    },
    sunday_wrong_queue: wrongItems.filter((w) => w.track === 'step'),
    alevel_wrong_count: wrongItems.filter((w) => w.track !== 'step').length,
  };
}

function computeAnalyticsLocal() {
  const nowDt = new Date();
  const cutoff14 = new Date(nowDt.getTime() - 13 * 86400000).toISOString().slice(0, 10);
  const cutoff7 = new Date(nowDt.getTime() - 6 * 86400000).toISOString().slice(0, 10);
  const atts = mem.tables.attempts || [];
  const topicAgg = {};
  const weekRows = [];
  const attDays = new Set();

  for (const r of atts) {
    const dstr = (r.attempted_at || '').slice(0, 10);
    if (dstr) attDays.add(dstr);
    if (dstr >= cutoff7) weekRows.push(r);
    const t = r.topic;
    if (!topicAgg[t]) topicAgg[t] = { attempts: 0, sumRatio: 0, lastSeen: null, covered14: false, times: [] };
    topicAgg[t].attempts += 1;
    topicAgg[t].sumRatio += r.max_marks > 0 ? (r.marks_awarded / r.max_marks) : 0;
    topicAgg[t].times.push(Number(r.time_taken_sec || 0));
    if (!topicAgg[t].lastSeen || dstr > topicAgg[t].lastSeen) topicAgg[t].lastSeen = dstr;
    if (dstr >= cutoff14) topicAgg[t].covered14 = true;
  }

  let streak = 0;
  let cursor = new Date();
  const fmtD = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  if (!attDays.has(fmtD(cursor))) cursor.setDate(cursor.getDate() - 1);
  while (attDays.has(fmtD(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }

  const buildGrid = (topicList, trackName) => topicList.map((t) => {
    const qCnt = mem.catalog ? mem.catalog.filter((q) => q.track === trackName && q.topic === t.id).length : 0;
    const agg = topicAgg[t.id];
    const cnt = agg ? agg.attempts : 0;
    return {
      id: t.id,
      name: t.name,
      module: t.module,
      prereqs: (t.prereqs || []).map(getTopicInfo),
      question_count: qCnt,
      attempts: cnt,
      avg_pct: cnt ? Math.round((agg.sumRatio / cnt) * 1000) / 10 : null,
      avg_minutes: cnt ? Math.round((agg.times.reduce((a, b) => a + b, 0) / cnt / 60) * 10) / 10 : null,
      last_seen: agg ? agg.lastSeen : null,
      covered_14d: agg ? agg.covered14 : false,
    };
  });

  const weekByTrack = {};
  for (const r of weekRows) {
    if (!weekByTrack[r.track]) weekByTrack[r.track] = { count: 0, solved: 0, sumRatio: 0 };
    weekByTrack[r.track].count += 1;
    if (r.outcome === 'solved') weekByTrack[r.track].solved += 1;
    weekByTrack[r.track].sumRatio += r.max_marks > 0 ? (r.marks_awarded / r.max_marks) : 0;
  }
  const byTrackFormatted = {};
  for (const [k, v] of Object.entries(weekByTrack)) {
    byTrackFormatted[k] = { count: v.count, solved: v.solved, avg_pct: v.count ? Math.round((v.sumRatio / v.count) * 1000) / 10 : 0 };
  }

  const activeWrong = (mem.tables.wrong_queue || []).filter((w) => w.status === 'active');
  const nowI = nowIso();
  const fcs = mem.tables.flashcards || [];

  return {
    streak_days: streak,
    total_attempts: atts.length,
    sunday_wrong_size: activeWrong.filter((w) => w.track === 'step').length,
    alevel_wrong_size: activeWrong.filter((w) => w.track !== 'step').length,
    flashcards_due: fcs.filter((f) => f.due_date <= nowI).length,
    flashcards_total: fcs.length,
    weekly_summary: { questions_done: weekRows.length, by_track: byTrackFormatted },
    heatmaps: {
      step: buildGrid(STEP_TOPICS, 'step'),
      alevel_fm: buildGrid(ALEVEL_FM_TOPICS, 'alevel_fm'),
      alevel_maths: buildGrid(ALEVEL_MATHS_TOPICS, 'alevel_maths'),
    },
  };
}

function selectQuestionsForPaperLocal(opts = {}) {
  const paperType = opts.paper_type || 'alevel_maths';
  const board = opts.board || 'AQA';
  const module = opts.module || 'All';
  const rawTopics = Array.isArray(opts.topics) ? opts.topics : (opts.topic ? [opts.topic] : []);
  const selectedTopics = rawTopics.filter(Boolean);
  const topicSet = new Set(selectedTopics);
  const targetMarks = Number(opts.target_marks || 100);
  const numQuestions = Number(opts.num_questions || 0);
  const stepLevel = opts.step_level || 'Any';
  const aqaCross = opts.aqa_spec_cross !== false;

  const matchModule = (q) => !module || module === 'All' || (q.module || '').toLowerCase() === module.toLowerCase();
  const matchBoard = (q) => {
    if (!board || board === 'Any' || board === 'Mixed') return true;
    const qb = (q.board || '').toLowerCase();
    const bb = board.toLowerCase();
    return bb === 'ocr' ? qb.includes('ocr') : qb === bb;
  };
  const matchTopics = (q, incSec = false) => {
    if (!topicSet.size) return true;
    if (topicSet.has(q.topic)) return true;
    return incSec && (q.secondary_topics || []).some((t) => topicSet.has(t));
  };

  const shuffle = (arr) => {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };

  const pickByMarks = (pool, goal, maxQ = 14) => {
    const s = shuffle(pool);
    const chosen = [];
    let tot = 0;
    for (const q of s) {
      if (chosen.length >= maxQ || tot >= goal - 3) break;
      const m = Number(q.marks || 8);
      if (tot + m <= goal + 6 || chosen.length < 4) {
        chosen.push(q);
        tot += m;
      }
    }
    chosen.sort((a, b) => (a.difficulty || 2) - (b.difficulty || 2) || (a.marks || 8) - (b.marks || 8));
    return chosen;
  };

  let pool = [];
  let chosen = [];
  let title = 'kmaths Paper';
  let sub = `Module: ${module}`;
  let dur = '2 hours';
  let note = '';

  if (paperType === 'alevel_maths' || paperType === 'alevel_fm') {
    const base = mem.catalog.filter((q) => q.track === paperType);
    if (board.toLowerCase() === 'aqa' && aqaCross) {
      pool = base.filter((q) => q.aqa_spec_compatible !== false && matchModule(q) && matchTopics(q));
      note = 'AQA + AQA-spec compatible questions across boards.';
    } else {
      pool = base.filter((q) => matchBoard(q) && matchModule(q) && matchTopics(q));
    }
    chosen = pickByMarks(pool, targetMarks, numQuestions || 14);
    title = `${paperType === 'alevel_fm' ? 'A-Level Further Mathematics' : 'A-Level Mathematics'} (${board})`;
  } else if (paperType === 'step') {
    pool = mem.catalog.filter((q) => q.track === 'step' && matchModule(q) && matchTopics(q, true));
    if (['STEP 1', 'STEP 2', 'STEP 3'].includes(stepLevel)) {
      pool = pool.filter((q) => q.paper === stepLevel);
    }
    chosen = shuffle(pool).slice(0, numQuestions || 12);
    title = `${stepLevel && stepLevel !== 'Any' ? stepLevel : 'STEP'} Custom Paper`;
    dur = chosen.length >= 8 ? '3 hours' : `${Math.max(45, chosen.length * 25)} mins`;
  } else if (paperType === 'aea' || paperType === 'interview') {
    pool = mem.catalog.filter((q) => q.track === paperType && matchBoard(q) && matchModule(q) && matchTopics(q, true));
    chosen = shuffle(pool).slice(0, numQuestions || (paperType === 'aea' ? 7 : 5));
    title = paperType === 'aea' ? 'Advanced Extension Award (AEA)' : 'Oxbridge Interview Sheet';
  } else {
    const srcs = Array.isArray(opts.mix_sources) && opts.mix_sources.length ? opts.mix_sources : ['alevel_maths', 'alevel_fm', 'step'];
    pool = mem.catalog.filter((q) => srcs.includes(q.track) && matchModule(q) && matchTopics(q, true));
    chosen = pickByMarks(pool, targetMarks, 14);
    title = `Custom Mixed Paper (${srcs.join(' + ')})`;
  }

  return {
    title,
    subtitle: sub,
    duration_label: dur,
    total_marks: chosen.reduce((acc, q) => acc + Number(q.marks || 20), 0),
    questions: chosen.map(enrichQuestion),
    paper_type: paperType,
    board,
    set_name: opts.set_name || 'Set A',
    paper_date: opts.paper_date || todayStr(),
    note,
  };
}

function openOfflinePrintablePaper(questions, meta = {}) {
  const win = window.open('', '_blank');
  const htmlQs = questions.map((q, idx) => `
    <div style="page-break-inside:avoid;margin-bottom:24px;padding:14px 16px;border:1px solid #cbd5e1;border-radius:8px;">
      <div style="font-size:12px;color:#475569;margin-bottom:6px;">
        <strong>Q${idx + 1}</strong> · ${q.board || q.track} · ${q.marks || 10} marks
      </div>
      <div style="font-family:Georgia,serif;font-size:15px;line-height:1.55;">
        ${(q.latex_question || q.plain_text || '').replace(/</g, '&lt;').replace(/\n/g, '<br>')}
      </div>
    </div>
  `).join('');
  const docHtml = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${meta.title || 'kmaths Paper'}</title>
    <link rel="stylesheet" href="${BASE_URL}static/vendor/katex/katex.min.css" />
    <script src="${BASE_URL}static/vendor/katex/katex.min.js"></script>
    <script src="${BASE_URL}static/vendor/katex/contrib/auto-render.min.js"></script>
    <style>body{font-family:-apple-system,sans-serif;max-width:820px;margin:24px auto;padding:0 16px;} @media print{.no-print{display:none;}}</style>
    </head><body>
    <div class="no-print" style="margin-bottom:16px;display:flex;gap:10px;align-items:center;">
      <button onclick="window.print()" style="padding:8px 14px;background:#2563eb;color:#fff;border:0;border-radius:7px;font-weight:600;cursor:pointer;">Save as PDF / Print</button>
      <span style="font-size:13px;color:#64748b;">Offline kmaths Printable Sheet</span>
    </div>
    <h1 style="margin:0 0 4px;font-size:20px;">kmaths Papers — ${meta.title || 'Custom Practice'}</h1>
    <div style="color:#475569;font-size:13px;margin-bottom:18px;">${meta.set_name || ''} · ${meta.paper_date || todayStr()} · ${meta.duration_label || ''}</div>
    ${htmlQs}
    <script>window.renderMathInElement && renderMathInElement(document.body,{delimiters:[{left:'$$',right:'$$',display:true},{left:'$',right:'$',display:false}],throwOnError:false});</script>
    </body></html>`;
  if (win) {
    win.document.open();
    win.document.write(docHtml);
    win.document.close();
  }
  return new Blob([docHtml], { type: 'text/html' });
}

// ---------------------------------------------------------------------------
// Local API Router (serves every /api/* endpoint in Standalone / Offline mode)
// ---------------------------------------------------------------------------
function jsonResp(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

async function parseBody(opts = {}) {
  if (!opts.body) return {};
  if (typeof opts.body === 'string') {
    try { return JSON.parse(opts.body); } catch (_) { return {}; }
  }
  return {};
}

async function handleApiLocally(urlStr, opts = {}) {
  const url = new URL(urlStr, window.location.origin);
  const path = url.pathname;
  const method = (opts.method || 'GET').toUpperCase();

  await initOfflineEngine();
  await ensureCatalogLoaded();

  if (path === '/api/sync-state') {
    return jsonResp({
      asset_hash: 'standalone',
      data_rev: mem.dataRev,
      board_rev: mem.boardRev,
      active_question_id: mem.activeQid,
    });
  }

  if (path === '/api/network-info') {
    const savedPc = localStorage.getItem(LS_PC_URL_KEY) || '';
    return jsonResp({
      ips: [],
      app_urls: [window.location.origin],
      board_urls: [`${BASE_URL}board.html`],
      standalone: true,
      remote_pc_url: savedPc,
    });
  }

  if (path === '/api/bootstrap') {
    const countsByTrack = {};
    const comboMap = new Map();
    const colMap = new Map();
    const byTrack = {};
    for (const q of mem.catalog) {
      const t = q.track;
      const b = q.board || '';
      const m = q.module || '';
      const tp = q.topic || '';
      const it = q.interview_type || '';
      const col = q.college || '';
      countsByTrack[t] = (countsByTrack[t] || 0) + 1;
      const ck = `${t}|${b}|${m}|${tp}|${it}`;
      comboMap.set(ck, (comboMap.get(ck) || 0) + 1);
      if (col) {
        const colk = `${t}|${b}|${it}|${col}`;
        colMap.set(colk, (colMap.get(colk) || 0) + 1);
      }
      if (!byTrack[t]) byTrack[t] = { count: 0, year_min: 9999, year_max: 0, has_short: false, has_alevel_suitable: false };
      byTrack[t].count += 1;
      const yr = Number(q.year || 0);
      if (yr) {
        byTrack[t].year_min = Math.min(byTrack[t].year_min, yr);
        byTrack[t].year_max = Math.max(byTrack[t].year_max, yr);
      }
      if (q.short_10_15_min) byTrack[t].has_short = true;
      if (q.alevel_paper_suitable) byTrack[t].has_alevel_suitable = true;
    }
    const combinations = Array.from(comboMap.entries()).map(([k, count]) => {
      const [track, board, module, topic, interview_type] = k.split('|');
      return { track, board, module, topic, interview_type, count };
    });
    const colleges = Array.from(colMap.entries()).map(([k, count]) => {
      const [track, board, interview_type, college] = k.split('|');
      return { track, board, interview_type, college, count };
    });
    return jsonResp({
      tracks: mem.tracks,
      counts_by_track: countsByTrack,
      facets: { combinations, colleges, by_track: byTrack },
      total_questions: mem.catalog.length,
      analytics_summary: computeAnalyticsLocal(),
      settings: getSettingsDict(),
      today: todayStr(),
    });
  }

  if (path === '/api/today') {
    return jsonResp(await getTodayLocal(url.searchParams.get('date') || todayStr()));
  }

  if (path === '/api/today/swap' && method === 'POST') {
    const body = await parseBody(opts);
    const dstr = body.date || todayStr();
    const track = body.track || 'step';
    const sidx = Number(body.slot_index || 0);
    const row = (mem.tables.daily_sets || []).find((r) => r.date_str === dstr && r.track === track && Number(r.slot_index) === sidx);
    if (!row) return jsonResp({ ok: false, error: 'Daily slot not found' }, 400);
    let swapped = [];
    try { swapped = JSON.parse(row.swapped_from_ids || '[]'); } catch (_) {}
    swapped.push(row.question_id);
    const excl = new Set(swapped);
    for (const o of mem.tables.daily_sets) {
      if (o.date_str === dstr && o.track === track && Number(o.slot_index) !== sidx) excl.add(o.question_id);
    }
    let picked = pickQuestionForTopicLocal(track, row.topic, 2, excl);
    if (!picked) {
      const alt = mem.catalog.filter((q) => q.track === track && !excl.has(q.id));
      picked = alt[Math.floor(Math.random() * Math.min(20, alt.length))];
    }
    if (!picked) return jsonResp({ ok: false, error: 'No alternative questions available to swap.' }, 400);
    row.question_id = picked.id;
    row.topic = picked.topic;
    row.status = 'pending';
    row.swapped_from_ids = JSON.stringify(swapped);
    mem.dataRev += 1;
    await saveUserTablesToIdb(true);
    return jsonResp({ ok: true, question: enrichQuestion(picked) });
  }

  if (path === '/api/questions') {
    const p = url.searchParams;
    let track = p.get('track') || '';
    const board = p.get('board') || '';
    const module = p.get('module') || '';
    const topic = p.get('topic') || '';
    const paper = p.get('paper') || '';
    const diffMin = Number(p.get('diff_min') || 1);
    const diffMax = Number(p.get('diff_max') || 5);
    const shortOnly = (p.get('short_only') || 'false').toLowerCase() === 'true';
    const alevelSuit = (p.get('alevel_suitable') || 'false').toLowerCase() === 'true';
    const needsRev = (p.get('needs_crop_review') || 'false').toLowerCase() === 'true';
    const statusFilter = p.get('status') || '';
    const yearMin = Number(p.get('year_min') || 0);
    const yearMax = Number(p.get('year_max') || 9999);
    const calcFilter = p.get('calculator') || '';
    let itype = p.get('interview_type') || '';
    const college = p.get('college') || '';
    const aqaCross = (p.get('aqa_spec_cross') || 'false').toLowerCase() === 'true';
    const qText = (p.get('q') || '').trim().toLowerCase();
    const page = Math.max(1, Number(p.get('page') || 1));
    const limit = Math.min(200, Math.max(1, Number(p.get('limit') || 36)));

    if (track === 'actual_past_interviews') {
      track = 'interview';
      itype = 'actual_past';
    }
    const useAqaCross = Boolean(aqaCross && (track === 'alevel_fm' || track === 'alevel_maths') && board.toLowerCase() === 'aqa');
    const attIds = new Set((mem.tables.attempts || []).map((a) => a.question_id));
    const wrongIds = new Set((mem.tables.wrong_queue || []).filter((w) => w.status === 'active').map((w) => w.question_id));

    const filtered = mem.catalog.filter((q) => {
      const qt = q.track;
      if (useAqaCross) {
        if (qt === track) {
          if (q.aqa_spec_compatible === false) return false;
        } else if (track === 'alevel_fm' && qt === 'aea' && (!module || module.toLowerCase() === 'pure') && q.aqa_spec_compatible) {
          if (topic && q.aqa_fm_topic !== topic) return false;
        } else {
          return false;
        }
      } else {
        if (track && qt !== track) return false;
        if (board) {
          const qb = (q.board || '').toLowerCase();
          const bb = board.toLowerCase();
          if (bb === 'ocr') { if (!qb.includes('ocr')) return false; }
          else if (qb !== bb) return false;
        }
      }
      if (module && (q.module || '').toLowerCase() !== module.toLowerCase()) return false;
      if (topic) {
        if (useAqaCross && qt === 'aea') {
          if (q.aqa_fm_topic !== topic) return false;
        } else if (q.topic !== topic && !(q.secondary_topics || []).includes(topic)) {
          return false;
        }
      }
      if (paper && (q.paper || '').toLowerCase() !== paper.toLowerCase()) return false;
      const yr = Number(q.year || 0);
      if (yr && (yr < yearMin || yr > yearMax)) return false;
      if (calcFilter === 'yes' && q.calculator_allowed === false) return false;
      if (calcFilter === 'no' && q.calculator_allowed !== false) return false;
      const d = Number(q.difficulty || 2);
      if (d < diffMin || d > diffMax) return false;
      if (shortOnly && !q.short_10_15_min) return false;
      if (alevelSuit && !q.alevel_paper_suitable) return false;
      if (needsRev && !q.needs_crop_review) return false;
      if (statusFilter === 'unseen' && attIds.has(q.id)) return false;
      if (statusFilter === 'attempted' && !attIds.has(q.id)) return false;
      if (statusFilter === 'wrong' && !wrongIds.has(q.id)) return false;
      if (itype && (q.interview_type || '') !== itype) return false;
      if (college && (q.college || '') !== college) return false;
      if (qText) {
        const hay = `${q.title || ''} ${q.plain_text || ''} ${q.paper || ''} ${q.year || ''} ${q.college || ''} ${q.board || ''}`.toLowerCase();
        if (!hay.includes(qText)) return false;
      }
      return true;
    });

    const start = (page - 1) * limit;
    return jsonResp({
      total: filtered.length,
      page,
      limit,
      items: filtered.slice(start, start + limit).map(enrichQuestion),
      all_matching_ids: filtered.slice(0, 200).map((q) => q.id),
    });
  }

  if (path.startsWith('/api/solution-crops/')) {
    const qid = decodeURIComponent(path.slice('/api/solution-crops/'.length));
    return jsonResp({ question_id: qid, sources: [] });
  }

  if (path.startsWith('/api/questions/') && path.endsWith('/note')) {
    const qid = decodeURIComponent(path.slice('/api/questions/'.length, -'/note'.length));
    const body = await parseBody(opts);
    const keyIdea = (body.key_idea !== undefined ? body.key_idea : (body.notes || '')).trim();
    const ts = nowIso();
    const idx = mem.tables.question_notes.findIndex((r) => r.question_id === qid);
    if (idx >= 0) mem.tables.question_notes[idx] = { question_id: qid, key_idea: keyIdea, updated_at: ts };
    else mem.tables.question_notes.push({ question_id: qid, key_idea: keyIdea, updated_at: ts });
    mem.dataRev += 1;
    await saveUserTablesToIdb(true);
    return jsonResp({ ok: true, key_idea: keyIdea });
  }

  if (path.startsWith('/api/questions/')) {
    const qid = decodeURIComponent(path.slice('/api/questions/'.length));
    const q = mem.qMap.get(qid);
    if (!q) return jsonResp({ error: 'Question not found' }, 404);
    const item = enrichQuestion(q);
    item.similar_questions = getSimilarQuestionsLocal(qid, 6);
    return jsonResp(item);
  }

  if (path === '/api/completed') {
    const track = url.searchParams.get('track') || 'all';
    const qLow = (url.searchParams.get('q') || '').trim().toLowerCase();
    const byQid = new Map();
    for (const a of (mem.tables.attempts || [])) {
      if (!byQid.has(a.question_id)) byQid.set(a.question_id, []);
      byQid.get(a.question_id).push(a);
    }
    const items = [];
    for (const [qid, list] of byQid.entries()) {
      const q = mem.qMap.get(qid);
      if (!q) continue;
      if (track && track !== 'all' && q.track !== track) continue;
      list.sort((a, b) => (b.attempted_at || '').localeCompare(a.attempted_at || ''));
      const latest = list[0];
      const en = enrichQuestion(q);
      if (qLow) {
        const hay = `${en.title || ''} ${en.plain_text || ''} ${en.paper || ''} ${en.user_note || ''}`.toLowerCase();
        if (!hay.includes(qLow)) continue;
      }
      items.push({
        question_id: qid,
        attempt_count: list.length,
        latest_marks: latest.marks_awarded,
        latest_max_marks: latest.max_marks,
        latest_outcome: latest.outcome,
        latest_confidence: latest.confidence,
        latest_time_sec: latest.time_taken_sec,
        latest_at: latest.attempted_at,
        user_note: en.user_note || '',
        question: en,
      });
    }
    items.sort((a, b) => (b.latest_at || '').localeCompare(a.latest_at || ''));
    return jsonResp({ total: items.length, items });
  }

  if (path === '/api/attempts' && method === 'POST') {
    const body = await parseBody(opts);
    const qid = body.question_id;
    const q = mem.qMap.get(qid);
    if (!q) return jsonResp({ ok: false, error: `Unknown question_id: ${qid}` }, 400);
    const maxMarks = Number(body.max_marks || q.marks || 20);
    const marksAwarded = Math.max(0, Math.min(maxMarks, Number(body.marks_awarded || 0)));
    const confidence = ['blind_guess', 'shaky', 'solid'].includes(body.confidence) ? body.confidence : 'shaky';
    let outcome = body.outcome;
    if (!['solved', 'partial', 'wrong'].includes(outcome)) {
      const ratio = maxMarks > 0 ? marksAwarded / maxMarks : 0;
      outcome = ratio >= 0.75 ? 'solved' : (ratio >= 0.35 ? 'partial' : 'wrong');
    }
    const keyIdea = (body.key_idea || '').trim();
    const sourceMode = body.source_mode || 'daily';
    const ts = nowIso();
    const rec = {
      id: Date.now(),
      client_uid: makeUid('att'),
      question_id: qid,
      track: q.track,
      topic: q.topic,
      attempted_at: ts,
      time_taken_sec: Math.max(0, Number(body.time_taken_sec || 0)),
      marks_awarded: marksAwarded,
      max_marks: maxMarks,
      confidence,
      outcome,
      key_idea: keyIdea,
      source_mode: sourceMode,
    };
    mem.tables.attempts.push(rec);
    if (keyIdea) {
      const ni = mem.tables.question_notes.findIndex((r) => r.question_id === qid);
      if (ni >= 0) mem.tables.question_notes[ni] = { question_id: qid, key_idea: keyIdea, updated_at: ts };
      else mem.tables.question_notes.push({ question_id: qid, key_idea: keyIdea, updated_at: ts });
    }
    const tstr = todayStr();
    for (const d of mem.tables.daily_sets) {
      if (d.date_str === tstr && d.question_id === qid) d.status = 'done';
    }
    let wqAction = 'none';
    if (outcome === 'wrong' || (outcome === 'partial' && (maxMarks ? marksAwarded / maxMarks : 0) < 0.5)) {
      const targetSun = q.track === 'step' ? (sourceMode === 'sunday' ? nextSundayAfterStr() : upcomingSundayStr()) : null;
      const ex = mem.tables.wrong_queue.find((w) => w.question_id === qid);
      if (ex) {
        ex.status = 'active';
        ex.scheduled_sunday = targetSun;
        if (sourceMode === 'sunday') ex.retry_count = Number(ex.retry_count || 0) + 1;
        wqAction = (q.track === 'step' && sourceMode === 'sunday') ? 'pushed_next_sunday' : 'added';
      } else {
        mem.tables.wrong_queue.push({
          question_id: qid, track: q.track, topic: q.topic, added_at: ts,
          scheduled_sunday: targetSun, retry_count: 0, status: 'active', last_attempt_id: rec.id,
        });
        wqAction = 'added';
      }
    } else if (outcome === 'solved' && confidence !== 'blind_guess') {
      const ex = mem.tables.wrong_queue.find((w) => w.question_id === qid && w.status === 'active');
      if (ex) { ex.status = 'graduated'; wqAction = 'graduated'; }
    }
    mem.dataRev += 1;
    await saveUserTablesToIdb(true);
    broadcastLocalSync({ data_rev: mem.dataRev });
    return jsonResp({
      ok: true,
      attempt_id: rec.id,
      outcome,
      wrong_queue_action: wqAction,
      suggest_flashcard: outcome !== 'solved' || confidence !== 'solid' || Boolean(keyIdea),
      flashcard_prefill: {
        question_id: qid,
        track: q.track,
        topic: q.topic,
        front_type: (q.render_mode === 'image' && q.crop_images?.length) ? 'crop' : 'latex',
        front_image: q.crop_images?.[0] || '',
        front_content: rewriteTextAssetPaths(q.latex_question) || q.title || qid,
        back_content: keyIdea || q.hints?.[0] || (q.latex_solution || '').slice(0, 400),
      },
      similar_questions: getSimilarQuestionsLocal(qid, 6),
    });
  }

  if (path === '/api/wrong-queue') {
    const track = url.searchParams.get('track');
    const activeOnly = (url.searchParams.get('active_only') || 'true').toLowerCase() === 'true';
    const statusFilter = url.searchParams.get('status');
    const allWq = mem.tables.wrong_queue || [];
    const counts = { all: 0, step: 0, alevel_maths: 0, alevel_fm: 0, aea: 0, cambridge_ia: 0, interview: 0, other: 0 };
    for (const w of allWq) {
      if (w.status !== 'active') continue;
      counts.all += 1;
      if (counts[w.track] !== undefined) counts[w.track] += 1;
      if (['aea', 'cambridge_ia', 'interview'].includes(w.track)) counts.other += 1;
    }
    const items = allWq
      .filter((w) => {
        if (statusFilter === 'graduated') return w.status === 'graduated';
        if (statusFilter === 'all') return true;
        return !activeOnly || w.status === 'active';
      })
      .filter((w) => {
        if (!track || track === 'all') return true;
        if (track === 'non_step') return w.track !== 'step';
        if (track === 'other') return ['aea', 'cambridge_ia', 'interview'].includes(w.track);
        return w.track === track;
      })
      .map((w) => {
        const q = mem.qMap.get(w.question_id);
        return q ? { ...w, is_sunday_step: w.track === 'step', question: enrichQuestion(q) } : null;
      })
      .filter(Boolean);
    return jsonResp({ items, counts });
  }

  if (path.startsWith('/api/wrong-queue/') && path.endsWith('/graduate') && method === 'POST') {
    const qid = decodeURIComponent(path.slice('/api/wrong-queue/'.length, -'/graduate'.length));
    const w = mem.tables.wrong_queue.find((x) => x.question_id === qid);
    if (w) w.status = 'graduated';
    mem.dataRev += 1;
    await saveUserTablesToIdb(true);
    return jsonResp({ ok: true });
  }

  if (path.startsWith('/api/drill/')) {
    const tid = decodeURIComponent(path.slice('/api/drill/'.length));
    const matches = mem.catalog.filter((q) => q.topic === tid || (q.secondary_topics || []).includes(tid));
    return jsonResp({ topic: getTopicInfo(tid), items: matches.slice(0, 40).map(enrichQuestion) });
  }

  if (path === '/api/flashcards' && method === 'GET') {
    const ret = Number(getSettingsDict().target_retention || 0.9);
    const nowI = nowIso();
    const items = (mem.tables.flashcards || []).map((c) => ({
      ...c,
      is_due: c.due_date <= nowI,
      topic_info: getTopicInfo(c.topic),
      interval_previews: previewFsrsIntervals(c, ret),
    }));
    items.sort((a, b) => (a.due_date || '').localeCompare(b.due_date || ''));
    return jsonResp({ items });
  }

  if (path === '/api/flashcards/due') {
    const ret = Number(getSettingsDict().target_retention || 0.9);
    const nowI = nowIso();
    const items = (mem.tables.flashcards || [])
      .filter((c) => c.due_date <= nowI)
      .map((c) => ({ ...c, topic_info: getTopicInfo(c.topic), interval_previews: previewFsrsIntervals(c, ret) }))
      .sort((a, b) => (a.due_date || '').localeCompare(b.due_date || ''));
    return jsonResp({ items });
  }

  if (path === '/api/flashcards' && method === 'POST') {
    const body = await parseBody(opts);
    const q = body.question_id ? mem.qMap.get(body.question_id) : null;
    const fc = {
      id: Date.now(),
      client_uid: makeUid('fc'),
      question_id: body.question_id || null,
      track: body.track || q?.track || 'step',
      topic: body.topic || q?.topic || 'step_algebra',
      front_type: body.front_type || 'latex',
      front_content: (body.front_content || '').trim(),
      front_image: (body.front_image || '').trim(),
      back_content: (body.back_content || '').trim(),
      notes: (body.notes || '').trim(),
      created_at: nowIso(),
      stability: 0,
      difficulty: 5.0,
      elapsed_days: 0,
      scheduled_days: 0,
      reps: 0,
      lapses: 0,
      state: 'new',
      due_date: nowIso(),
      last_review: null,
    };
    mem.tables.flashcards.push(fc);
    mem.dataRev += 1;
    await saveUserTablesToIdb(true);
    return jsonResp({ ok: true, id: fc.id });
  }

  if (path.startsWith('/api/flashcards/') && path.endsWith('/review') && method === 'POST') {
    const cid = path.slice('/api/flashcards/'.length, -'/review'.length);
    const body = await parseBody(opts);
    const grade = Number(body.grade || 3);
    const card = mem.tables.flashcards.find((c) => String(c.id) === String(cid));
    if (!card) return jsonResp({ ok: false, error: 'Flashcard not found' }, 404);
    const ret = Number(getSettingsDict().target_retention || 0.9);
    const upd = computeFsrsNextLocal(card, grade, ret);
    Object.assign(card, upd);
    mem.dataRev += 1;
    await saveUserTablesToIdb(true);
    return jsonResp({ ok: true, ...upd });
  }

  if (path.startsWith('/api/flashcards/')) {
    const cid = path.slice('/api/flashcards/'.length);
    const idx = mem.tables.flashcards.findIndex((c) => String(c.id) === String(cid));
    if (idx < 0) return jsonResp({ ok: false, error: 'Flashcard not found' }, 404);
    if (method === 'PUT') {
      const body = await parseBody(opts);
      const card = mem.tables.flashcards[idx];
      if ('notes' in body) card.notes = (body.notes || '').trim();
      if ('front_content' in body) card.front_content = (body.front_content || '').trim();
      if ('back_content' in body) card.back_content = (body.back_content || '').trim();
      mem.dataRev += 1;
      await saveUserTablesToIdb(true);
      return jsonResp({ ok: true, card: { ...card, topic_info: getTopicInfo(card.topic) } });
    }
    if (method === 'DELETE') {
      mem.tables.flashcards.splice(idx, 1);
      mem.dataRev += 1;
      await saveUserTablesToIdb(true);
      return jsonResp({ ok: true });
    }
  }

  if (path === '/api/papers') return jsonResp({ items: mem.papers || [] });
  if (path === '/api/resources-hub') return jsonResp({ sections: mem.resourcesHub || [] });

  if (path === '/api/pdf/generate-paper' && method === 'POST') {
    const body = await parseBody(opts);
    let spec;
    if (body.question_ids?.length) {
      const qs = body.question_ids.map((id) => enrichQuestion(mem.qMap.get(id))).filter(Boolean);
      spec = {
        title: body.title || 'kmaths Custom Practice Paper',
        subtitle: body.subtitle || 'kmaths Papers',
        duration_label: body.duration_label || '2 hours',
        total_marks: qs.reduce((a, q) => a + Number(q.marks || 20), 0),
        questions: qs,
        paper_type: body.paper_type || 'alevel_maths',
        board: body.board || 'AQA',
        set_name: body.set_name || 'Set A',
        paper_date: body.paper_date || todayStr(),
        note: '',
      };
    } else {
      spec = selectQuestionsForPaperLocal(body);
    }
    if (body.preview_only) return jsonResp(spec);
    const blob = openOfflinePrintablePaper(spec.questions, spec);
    return new Response(blob, { status: 200, headers: { 'Content-Type': 'text/html' } });
  }

  if (path === '/api/pdf/worksheet' && method === 'POST') {
    const body = await parseBody(opts);
    const qs = (body.question_ids || []).map((id) => enrichQuestion(mem.qMap.get(id))).filter(Boolean);
    const blob = openOfflinePrintablePaper(qs, { title: body.title || 'kmaths Worksheet', ...body });
    return new Response(blob, { status: 200, headers: { 'Content-Type': 'text/html' } });
  }

  if (path === '/api/timed-exam/start' && method === 'POST') {
    const body = await parseBody(opts);
    let qids = body.question_ids || [];
    let title = body.title || 'STEP 3-Hour Timed Mock';
    let paperType = body.paper_type || '';
    if (body.paper_id && !qids.length) {
      const found = (mem.papers || []).find((p) => p.id === body.paper_id);
      if (found) {
        qids = found.question_ids || [];
        title = body.title || `${found.title} — Online Paper`;
        if (!paperType) paperType = found.track || 'step';
      }
    }
    if (!qids.length) {
      const spec = selectQuestionsForPaperLocal({ paper_type: 'step', step_level: body.step_level || 'STEP 2', num_questions: 12 });
      qids = spec.questions.map((q) => q.id);
      title = spec.title;
      paperType = paperType || 'step';
    }
    const questions = qids.map((id) => enrichQuestion(mem.qMap.get(id))).filter(Boolean);
    paperType = paperType || questions[0]?.track || 'step';
    const bestN = (paperType === 'step' && questions.length >= 8) ? 6 : null;
    const rawMarks = questions.reduce((a, q) => a + Number(q.marks || (paperType === 'step' ? 20 : 8)), 0);
    const maxMarks = bestN === 6 ? 120 : Math.max(1, rawMarks);
    const durationSec = Number(body.duration_sec || (bestN === 6 ? 10800 : Math.max(1800, Math.min(10800, maxMarks * 72))));
    const exam = {
      id: Date.now(),
      client_uid: makeUid('exam'),
      title,
      paper_id: body.paper_id || null,
      question_ids: JSON.stringify(questions.map((q) => q.id)),
      started_at: nowIso(),
      submitted_at: null,
      duration_sec: 0,
      selected_q_ids: '[]',
      scores_json: '{}',
      total_score: 0,
      grade: '',
      paper_type: paperType,
      max_marks: maxMarks,
    };
    mem.tables.timed_exams.push(exam);
    await saveUserTablesToIdb(true);
    return jsonResp({
      exam_id: exam.id,
      title,
      subtitle: body.subtitle || '',
      set_name: body.set_name || 'Set A',
      paper_type: paperType,
      duration_label: body.duration_label || `${Math.round(durationSec / 60)} mins`,
      duration_sec: durationSec,
      untimed: Boolean(body.untimed),
      best_n: bestN,
      max_marks: maxMarks,
      questions,
    });
  }

  if (path === '/api/timed-exam/submit' && method === 'POST') {
    const body = await parseBody(opts);
    const exam = mem.tables.timed_exams.find((e) => String(e.id) === String(body.exam_id));
    const scores = body.scores || {};
    const paperType = body.paper_type || exam?.paper_type || 'step';
    const qCount = exam ? JSON.parse(exam.question_ids || '[]').length : Object.keys(scores).length;
    const isStepBest6 = (paperType === 'step' && qCount >= 8);
    const best6 = Object.values(scores).map(Number).sort((a, b) => b - a).slice(0, 6);
    const maxMarks = isStepBest6 ? 120 : Number(body.max_marks || exam?.max_marks || 100);
    const totalScore = Math.round((isStepBest6 ? best6.reduce((a, b) => a + b, 0) : Object.values(scores).map(Number).reduce((a, b) => a + b, 0)) * 10) / 10;
    const pct = Math.round((totalScore / Math.max(1, maxMarks)) * 1000) / 10;
    let grade = 'U';
    if (isStepBest6) grade = totalScore >= 88 ? 'S' : (totalScore >= 66 ? '1' : (totalScore >= 52 ? '2' : (totalScore >= 38 ? '3' : 'U')));
    else grade = pct >= 80 ? 'A*' : (pct >= 70 ? 'A' : (pct >= 60 ? 'B' : (pct >= 50 ? 'C' : (pct >= 40 ? 'D' : (pct >= 30 ? 'E' : 'U')))));
    if (exam) {
      exam.submitted_at = nowIso();
      exam.duration_sec = Number(body.duration_sec || 0);
      exam.selected_q_ids = JSON.stringify(body.selected_q_ids || Object.keys(scores));
      exam.scores_json = JSON.stringify(scores);
      exam.total_score = totalScore;
      exam.grade = grade;
    }
    await saveUserTablesToIdb(true);
    return jsonResp({ ok: true, total_score: totalScore, max_marks: maxMarks, percentage: pct, grade, best_6: best6, paper_type: paperType, is_step_best6: isStepBest6 });
  }

  if (path === '/api/timed-exam/history') {
    return jsonResp({ items: mem.tables.timed_exams.slice().reverse().slice(0, 20) });
  }

  if (path === '/api/analytics') {
    return jsonResp(computeAnalyticsLocal());
  }

  if (path === '/api/board/active' && method === 'POST') {
    const body = await parseBody(opts);
    const qid = (body.question_id || '').trim();
    if (qid && qid !== mem.activeQid) {
      mem.activeQid = qid;
      _cloudState.activeQidTs = nowIso();
      mem.boardRev += 1;
      broadcastLocalSync({ active_question_id: qid, board_rev: mem.boardRev });
      if (isStaticOrigin()) scheduleCloudPush();
    }
    return jsonResp({ ok: true, active_question_id: mem.activeQid, board_rev: mem.boardRev });
  }

  if (path === '/api/board/session') {
    const reqQid = (url.searchParams.get('qid') || '').trim();
    let targetQid = reqQid || mem.activeQid;
    if (!targetQid) {
      const feed = await getTodayLocal();
      targetQid = feed.tracks.step?.[0]?.question?.id || mem.catalog[0]?.id || '';
    }
    const q = mem.qMap.get(targetQid) || mem.catalog[0] || null;
    if (q) targetQid = q.id;
    const row = (mem.tables.question_boards || []).find((b) => b.question_id === targetQid);
    let board;
    if (row) {
      let strokes = [];
      try { strokes = typeof row.strokes_json === 'string' ? JSON.parse(row.strokes_json) : (row.strokes || []); } catch (_) {}
      board = {
        question_id: targetQid,
        strokes,
        canvas_height: Number(row.canvas_height || 2200),
        grid_size: Number(row.grid_size || 24),
        updated_at: row.updated_at || '',
      };
    } else {
      board = { question_id: targetQid, strokes: [], canvas_height: 2200, grid_size: 24, updated_at: '' };
    }
    return jsonResp({
      active_question_id: mem.activeQid,
      question_id: targetQid,
      question: enrichQuestion(q),
      board,
      board_rev: mem.boardRev,
    });
  }

  if (path.startsWith('/api/board/') && method === 'POST') {
    const qid = decodeURIComponent(path.slice('/api/board/'.length));
    const body = await parseBody(opts);
    const strokes = Array.isArray(body.strokes) ? body.strokes : [];
    const ch = Math.max(1200, Number(body.canvas_height || 2200));
    const gs = Math.max(12, Math.min(64, Number(body.grid_size || 24)));
    const ts = nowIso();
    const idx = mem.tables.question_boards.findIndex((b) => b.question_id === qid);
    if (strokes.length === 0 && body.clear_if_empty !== false) {
      if (idx >= 0) {
        mem.tables.question_boards[idx] = { question_id: qid, strokes_json: '[]', canvas_height: ch, grid_size: gs, updated_at: ts };
      }
    } else {
      const entry = { question_id: qid, strokes_json: JSON.stringify(strokes), canvas_height: ch, grid_size: gs, updated_at: ts };
      if (idx >= 0) mem.tables.question_boards[idx] = entry;
      else mem.tables.question_boards.push(entry);
    }
    mem.boardRev += 1;
    await saveUserTablesToIdb(true);
    broadcastLocalSync({ board_rev: mem.boardRev, saved_qid: qid });
    return jsonResp({ ok: true, question_id: qid, board_rev: mem.boardRev, updated_at: ts });
  }

  if (path === '/api/settings' && method === 'POST') {
    const body = await parseBody(opts);
    for (const [k, v] of Object.entries(body)) {
      const idx = mem.tables.settings.findIndex((s) => s.key === k);
      if (idx >= 0) mem.tables.settings[idx].value = String(v);
      else mem.tables.settings.push({ key: String(k), value: String(v) });
    }
    await saveUserTablesToIdb(true);
    return jsonResp({ ok: true, settings: getSettingsDict() });
  }

  if (path === '/api/backup/export') {
    return jsonResp({ exported_at: nowIso(), version: 1, tables: mem.tables });
  }

  if (path === '/api/backup/import' && method === 'POST') {
    const body = await parseBody(opts);
    await importOfflineSyncPayload(body);
    return jsonResp({ ok: true, restored: { attempts: mem.tables.attempts.length } });
  }

  return jsonResp({ error: `Unsupported offline endpoint: ${path}` }, 404);
}

// ---------------------------------------------------------------------------
// Fetch Interceptor + Background Hydration + Two-Way Sync With PC
// ---------------------------------------------------------------------------
function installFetchWrapper() {
  if (window.__kmathsFetchWrapped) return;
  window.__kmathsFetchWrapped = true;

  window.fetch = async function wrappedFetch(input, init = {}) {
    const urlStr = typeof input === 'string' ? input : (input?.url || '');
    const isApi = urlStr.startsWith('/api/') || urlStr.startsWith(`${window.location.origin}/api/`);
    if (!isApi) {
      return rawFetch(input, init);
    }

    if (isStandaloneHost()) {
      return handleApiLocally(urlStr, init);
    }

    try {
      const res = await rawFetch(input, init);
      mem.backendReachable = true;
      // Also mirror /api/board/active & board saves onto local BroadcastChannel
      if (urlStr.includes('/api/board/active') && init.body) {
        try {
          const parsed = JSON.parse(init.body);
          if (parsed.question_id) broadcastLocalSync({ active_question_id: parsed.question_id });
        } catch (_) {}
      }
      return res;
    } catch (err) {
      mem.backendReachable = false;
      return handleApiLocally(urlStr, init);
    }
  };
}

export async function cacheOfflineSchoolPack(onProgress = () => {}) {
  const origin = isStaticOrigin() ? '' : '';
  const totalSteps = 5;
  let step = 0;
  const tick = (msg) => {
    step += 1;
    onProgress({ step, total: totalSteps, message: msg });
  };

  tick('Downloading 5,096 question bank...');
  const catUrl = isStaticOrigin() ? `${BASE_URL}data/catalog.json` : '/api/offline-catalog';
  const catRes = await rawFetch(catUrl);
  if (!catRes.ok) throw new Error('Failed to fetch question catalog');
  mem.catalog = await catRes.json();
  mem.qMap = new Map(mem.catalog.map((q) => [q.id, q]));
  await idbSet('meta', 'catalog', mem.catalog);

  tick('Caching similarity index...');
  const simUrl = isStaticOrigin() ? `${BASE_URL}data/similarity.json` : '/api/offline-similarity';
  try {
    const sr = await rawFetch(simUrl);
    if (sr.ok) {
      mem.similarity = await sr.json();
      await idbSet('meta', 'similarity', mem.similarity);
    }
  } catch (_) {}

  tick('Caching papers index & your study DB...');
  if (!isStaticOrigin()) {
    try {
      const br = await rawFetch('/api/offline-bundle');
      if (br.ok) {
        const b = await br.json();
        mem.papers = b.papers || [];
        mem.tracks = b.tracks || DEFAULT_TRACKS;
        mem.resourcesHub = b.resources_hub || [];
        await idbSet('meta', 'papers', mem.papers);
        await idbSet('meta', 'tracks', mem.tracks);
        await idbSet('meta', 'resources_hub', mem.resourcesHub);
        if (b.backup?.tables) {
          for (const [k, v] of Object.entries(b.backup.tables)) {
            if (Array.isArray(v)) mem.tables[k] = v;
          }
          await saveUserTablesToIdb(false);
        }
      }
    } catch (_) {}
  } else {
    try {
      const pr = await rawFetch(`${BASE_URL}data/papers_index.json`);
      if (pr.ok) {
        mem.papers = await pr.json();
        await idbSet('meta', 'papers', mem.papers);
      }
    } catch (_) {}
  }

  tick('Warming STEP & Maths diagram cache...');
  const diagUrls = new Set();
  for (const q of mem.catalog) {
    const txt = `${q.latex_question || ''} ${q.latex_solution || ''}`;
    for (const m of txt.matchAll(/\/api\/diagrams\/([^\)\s"]+)/g)) {
      const rel = m[1];
      if (!rel.startsWith('mdb/')) {
        diagUrls.add(isStaticOrigin() ? `${BASE_URL}data/diagrams/${rel}` : `/api/diagrams/${rel}`);
      }
    }
  }
  const urlList = Array.from(diagUrls);
  for (let i = 0; i < urlList.length; i += 10) {
    await Promise.all(urlList.slice(i, i + 10).map((u) => rawFetch(u).catch(() => null)));
  }

  await idbSet('meta', 'cached_at', nowIso());
  tick(`Ready offline (${mem.catalog.length} questions + ${urlList.length} core diagrams cached)!`);
  return getOfflineStatus();
}

export async function syncWithPcNow(remoteUrlInput = '') {
  const base = (remoteUrlInput || localStorage.getItem(LS_PC_URL_KEY) || (!isStaticOrigin() ? window.location.origin : '')).replace(/\/+$/, '');
  if (!base) throw new Error('Enter your Home PC or Tailscale kmaths URL first.');
  try { localStorage.setItem(LS_PC_URL_KEY, base); } catch (_) {}

  const res = await rawFetch(`${base}/api/offline-sync`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tables: mem.tables }),
  });
  if (!res.ok) throw new Error(`Sync failed (HTTP ${res.status})`);
  const data = await res.json();
  if (data.backup?.tables) {
    for (const [k, v] of Object.entries(data.backup.tables)) {
      if (Array.isArray(v)) mem.tables[k] = v;
    }
    await saveUserTablesToIdb(false);
  }
  return data;
}

export async function exportOfflineSyncPayload() {
  return { exported_at: nowIso(), version: 1, tables: mem.tables };
}

export async function importOfflineSyncPayload(payload) {
  const tables = payload?.tables || payload || {};
  for (const k of Object.keys(mem.tables)) {
    if (Array.isArray(tables[k])) mem.tables[k] = tables[k];
  }
  mem.dataRev += 1;
  mem.boardRev += 1;
  await saveUserTablesToIdb(true);
  broadcastLocalSync({ data_rev: mem.dataRev, board_rev: mem.boardRev });
}

export async function getOfflineStatus() {
  const cachedCat = mem.catalog || (await idbGet('meta', 'catalog')) || [];
  const cachedAt = (await idbGet('meta', 'cached_at')) || null;
  const creds = getCloudCreds();
  return {
    cachedQuestions: cachedCat.length || 0,
    cachedAt,
    standaloneActive: isStandaloneHost(),
    staticOrigin: isStaticOrigin(),
    outboxDirty: mem.outboxDirty,
    remotePcUrl: localStorage.getItem(LS_PC_URL_KEY) || '',
    swControlled: Boolean(navigator.serviceWorker?.controller),
    cloudPaired: Boolean(creds?.gist_id && creds?.token),
    cloudGistId: creds?.gist_id || '',
    cloudLastSyncAt: _cloudState.lastSyncAt || '',
    cloudError: _cloudState.lastError || '',
  };
}

export function setForceStandalone(enabled) {
  try {
    if (enabled) localStorage.setItem(LS_FORCE_KEY, '1');
    else localStorage.removeItem(LS_FORCE_KEY);
  } catch (_) {}
}

// ---------------------------------------------------------------------------
// Two-Way Secret GitHub Gist Cloud Sync (PC <-> GitHub Website / iPad)
// ---------------------------------------------------------------------------
const _cloudState = {
  lastEtag: '',
  lastRemoteUpdatedAt: '',
  lastPushedHash: '',
  lastSyncAt: '',
  lastError: '',
  activeQidTs: '',
  pushTimer: null,
  syncing: false,
};

function getCloudCreds() {
  try {
    const raw = localStorage.getItem(LS_CLOUD_KEY);
    if (!raw) return null;
    const obj = JSON.parse(raw);
    if (obj && obj.gist_id && obj.token) return obj;
  } catch (_) {}
  return null;
}

function saveCloudCreds(creds) {
  if (!creds || !creds.gist_id || !creds.token) return;
  try { localStorage.setItem(LS_CLOUD_KEY, JSON.stringify(creds)); } catch (_) {}
  idbSet('meta', 'cloud_creds', creds).catch(() => {});
}

async function loadCloudCredsFromHashOrLocal() {
  try {
    const h = window.location.hash || '';
    const idx = h.indexOf('kmaths_pair=');
    if (idx >= 0) {
      let b64 = h.slice(idx + 'kmaths_pair='.length).split('&')[0].replace(/-/g, '+').replace(/_/g, '/');
      while (b64.length % 4) b64 += '=';
      const decoded = JSON.parse(atob(b64));
      if (decoded?.gist_id && decoded?.token) {
        saveCloudCreds({ gist_id: decoded.gist_id, token: decoded.token, owner: decoded.owner || '' });
      }
      history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  } catch (_) {}

  let creds = getCloudCreds();
  if (!creds) {
    const stored = await idbGet('meta', 'cloud_creds').catch(() => null);
    if (stored?.gist_id && stored?.token) {
      saveCloudCreds(stored);
      creds = stored;
    }
  }
  if (!creds && isStaticOrigin()) {
    // Zero-click auto-pair when opened on the user's own PC alongside Flask (:5050)
    try {
      const ctrl = new AbortController();
      const tm = setTimeout(() => ctrl.abort(), 1400);
      const r = await rawFetch('http://127.0.0.1:5050/api/cloud-sync-local-pair', { signal: ctrl.signal });
      clearTimeout(tm);
      if (r.ok) {
        const d = await r.json();
        if (d?.ok && d.gist_id && d.token) {
          creds = { gist_id: d.gist_id, token: d.token, owner: d.owner || '' };
          saveCloudCreds(creds);
        }
      }
    } catch (_) {}
  }
  return creds;
}

function mergeRemoteTablesIntoLocal(remoteTables = {}, remActiveQid = '', remActiveTs = '') {
  let changed = false;
  let boardChanged = false;

  // 1. attempts
  const attUids = new Set();
  const attFallback = new Set();
  for (const a of (mem.tables.attempts || [])) {
    if (a.client_uid) attUids.add(a.client_uid);
    attFallback.add(`${a.question_id}|${a.attempted_at}|${Number(a.marks_awarded || 0)}`);
  }
  for (const r of (remoteTables.attempts || [])) {
    if (!r || !r.question_id) continue;
    const fk = `${r.question_id}|${r.attempted_at}|${Number(r.marks_awarded || 0)}`;
    if ((r.client_uid && attUids.has(r.client_uid)) || attFallback.has(fk)) continue;
    mem.tables.attempts.push({ ...r, client_uid: r.client_uid || makeUid('att') });
    if (r.client_uid) attUids.add(r.client_uid);
    attFallback.add(fk);
    changed = true;
  }

  // 2. question_boards
  const bMap = new Map((mem.tables.question_boards || []).map((b) => [b.question_id, b]));
  for (const r of (remoteTables.question_boards || [])) {
    if (!r || !r.question_id) continue;
    const ex = bMap.get(r.question_id);
    if (!ex || (r.updated_at || '') > (ex.updated_at || '')) {
      bMap.set(r.question_id, { ...r });
      boardChanged = true;
      changed = true;
    }
  }
  mem.tables.question_boards = Array.from(bMap.values());

  // 3. question_notes
  const nMap = new Map((mem.tables.question_notes || []).map((n) => [n.question_id, n]));
  for (const r of (remoteTables.question_notes || [])) {
    if (!r || !r.question_id) continue;
    const ex = nMap.get(r.question_id);
    if (!ex || (r.updated_at || '') > (ex.updated_at || '')) {
      nMap.set(r.question_id, { ...r });
      changed = true;
    }
  }
  mem.tables.question_notes = Array.from(nMap.values());

  // 4. wrong_queue
  const wMap = new Map((mem.tables.wrong_queue || []).map((w) => [w.question_id, w]));
  for (const r of (remoteTables.wrong_queue || [])) {
    if (!r || !r.question_id) continue;
    const ex = wMap.get(r.question_id);
    if (!ex) {
      wMap.set(r.question_id, { ...r });
      changed = true;
    } else if ((r.added_at || '') > (ex.added_at || '') || (r.status === 'graduated' && ex.status !== 'graduated')) {
      wMap.set(r.question_id, { ...ex, ...r });
      changed = true;
    }
  }
  mem.tables.wrong_queue = Array.from(wMap.values());

  // 5. flashcards
  const fcUidMap = new Map();
  for (const c of (mem.tables.flashcards || [])) {
    const k = c.client_uid || `id_${c.id}`;
    fcUidMap.set(k, c);
  }
  for (const r of (remoteTables.flashcards || [])) {
    if (!r) continue;
    const k = r.client_uid || `id_${r.id}`;
    const ex = fcUidMap.get(k);
    if (!ex) {
      fcUidMap.set(k, { ...r, client_uid: r.client_uid || makeUid('fc') });
      changed = true;
    } else if ((r.last_review || '') > (ex.last_review || '') || (r.notes || '') !== (ex.notes || '') && (r.created_at || '') >= (ex.created_at || '')) {
      fcUidMap.set(k, { ...ex, ...r });
      changed = true;
    }
  }
  mem.tables.flashcards = Array.from(fcUidMap.values());

  // 6. timed_exams
  const exMap = new Map();
  for (const e of (mem.tables.timed_exams || [])) {
    const k = e.client_uid || `${e.title}|${e.started_at}`;
    exMap.set(k, e);
  }
  for (const r of (remoteTables.timed_exams || [])) {
    if (!r || !r.title) continue;
    const k = r.client_uid || `${r.title}|${r.started_at}`;
    const ex = exMap.get(k);
    if (!ex) {
      exMap.set(k, { ...r });
      changed = true;
    } else if (r.submitted_at && !ex.submitted_at) {
      exMap.set(k, { ...ex, ...r });
      changed = true;
    }
  }
  mem.tables.timed_exams = Array.from(exMap.values());

  // 7. daily_sets
  const dsMap = new Map((mem.tables.daily_sets || []).map((d) => [`${d.date_str}|${d.track}|${d.slot_index}`, d]));
  for (const r of (remoteTables.daily_sets || [])) {
    if (!r || !r.date_str || !r.track) continue;
    const k = `${r.date_str}|${r.track}|${r.slot_index}`;
    const ex = dsMap.get(k);
    if (!ex) {
      dsMap.set(k, { ...r });
      changed = true;
    } else if (r.status === 'done' && ex.status !== 'done') {
      ex.status = 'done';
      changed = true;
    }
  }
  mem.tables.daily_sets = Array.from(dsMap.values());

  // 8. crop_overrides & settings
  const coMap = new Map((mem.tables.crop_overrides || []).map((c) => [c.question_id, c]));
  for (const r of (remoteTables.crop_overrides || [])) {
    if (!r || !r.question_id) continue;
    const ex = coMap.get(r.question_id);
    if (!ex || (r.updated_at || '') > (ex.updated_at || '')) {
      coMap.set(r.question_id, { ...r });
      changed = true;
    }
  }
  mem.tables.crop_overrides = Array.from(coMap.values());

  const sMap = new Map((mem.tables.settings || []).map((s) => [s.key, s.value]));
  for (const r of (remoteTables.settings || [])) {
    if (!r || !r.key || r.key === 'ai_api_key') continue;
    if (sMap.get(r.key) !== r.value) {
      sMap.set(r.key, r.value);
      changed = true;
    }
  }
  mem.tables.settings = Array.from(sMap.entries()).map(([key, value]) => ({ key, value }));

  if (remActiveQid && remActiveTs > (_cloudState.activeQidTs || '') && remActiveQid !== mem.activeQid) {
    mem.activeQid = remActiveQid;
    _cloudState.activeQidTs = remActiveTs;
    try { localStorage.setItem(LS_ACTIVE_QID_KEY, mem.activeQid); } catch (_) {}
    boardChanged = true;
  }

  return { changed, boardChanged };
}

export async function pullCloudGist(force = false) {
  const creds = getCloudCreds();
  if (!creds || navigator.onLine === false) return false;
  const headers = {
    Authorization: `Bearer ${creds.token}`,
    Accept: 'application/vnd.github+json',
  };
  if (!force && _cloudState.lastEtag) headers['If-None-Match'] = _cloudState.lastEtag;

  const res = await rawFetch(`https://api.github.com/gists/${creds.gist_id}`, { headers, cache: 'no-store' });
  if (res.status === 304) return false;
  if (!res.ok) throw new Error(`Cloud sync HTTP ${res.status}`);
  const et = res.headers.get('ETag');
  if (et) _cloudState.lastEtag = et;

  const gist = await res.json();
  const fentry = gist.files?.[CLOUD_GIST_FILE];
  if (!fentry) return false;
  let content = fentry.content || '';
  if (fentry.truncated && fentry.raw_url) {
    const rr = await rawFetch(fentry.raw_url, { headers: { Authorization: `Bearer ${creds.token}` } });
    if (rr.ok) content = await rr.text();
  }
  if (!content.trim()) return false;
  const remote = JSON.parse(content);
  const rTs = remote.updated_at || '';
  if (!force && rTs && rTs <= (_cloudState.lastRemoteUpdatedAt || '')) {
    return false;
  }

  const { changed, boardChanged } = mergeRemoteTablesIntoLocal(
    remote.tables || {},
    remote.active_question_id || '',
    remote.active_question_ts || '',
  );
  _cloudState.lastRemoteUpdatedAt = rTs || nowIso();
  _cloudState.lastSyncAt = nowIso();
  _cloudState.lastError = '';

  if (changed || boardChanged) {
    await saveUserTablesToIdb(false);
    if (changed) mem.dataRev += 1;
    if (boardChanged) mem.boardRev += 1;
    broadcastLocalSync({ data_rev: mem.dataRev, board_rev: mem.boardRev, active_question_id: mem.activeQid });
  }
  return changed || boardChanged;
}

export async function pushCloudGist() {
  const creds = getCloudCreds();
  if (!creds || navigator.onLine === false || _cloudState.syncing) return false;
  _cloudState.syncing = true;
  try {
    // Pull & merge remote updates first so we never clobber PC edits
    await pullCloudGist(false).catch(() => {});
    const safeSettings = (mem.tables.settings || []).filter((s) => s.key !== 'ai_api_key');
    const tables = { ...mem.tables, settings: safeSettings };
    const sigStr = JSON.stringify({ tables, active_question_id: mem.activeQid });
    if (sigStr === _cloudState.lastPushedHash && !mem.outboxDirty) {
      return false;
    }

    const payload = {
      version: 2,
      source: 'web',
      updated_at: nowIso(),
      active_question_id: mem.activeQid || '',
      active_question_ts: _cloudState.activeQidTs || nowIso(),
      tables,
    };

    const res = await rawFetch(`https://api.github.com/gists/${creds.gist_id}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${creds.token}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ files: { [CLOUD_GIST_FILE]: { content: JSON.stringify(payload) } } }),
    });
    if (!res.ok) throw new Error(`Cloud push HTTP ${res.status}`);
    const newEt = res.headers.get('ETag');
    if (newEt) _cloudState.lastEtag = newEt;
    _cloudState.lastPushedHash = sigStr;
    _cloudState.lastRemoteUpdatedAt = payload.updated_at;
    _cloudState.lastSyncAt = payload.updated_at;
    _cloudState.lastError = '';
    mem.outboxDirty = false;
    await idbSet('user', 'outbox_dirty', false);
    return true;
  } catch (err) {
    _cloudState.lastError = err.message;
    return false;
  } finally {
    _cloudState.syncing = false;
  }
}

function scheduleCloudPush() {
  if (!getCloudCreds()) return;
  if (_cloudState.pushTimer) clearTimeout(_cloudState.pushTimer);
  _cloudState.pushTimer = setTimeout(() => {
    _cloudState.pushTimer = null;
    pushCloudGist();
  }, 1100);
}

let _cloudLoopStarted = false;
function startCloudSyncLoop() {
  if (_cloudLoopStarted || !isStaticOrigin()) return;
  _cloudLoopStarted = true;
  setInterval(() => {
    if (getCloudCreds() && document.visibilityState !== 'hidden') {
      pullCloudGist(false).catch(() => {});
    }
  }, 6000);
  const wakeSync = () => {
    if (getCloudCreds() && document.visibilityState === 'visible') {
      pullCloudGist(false).catch(() => {});
    }
  };
  window.addEventListener('focus', wakeSync);
  document.addEventListener('visibilitychange', wakeSync);
}

async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const isSecure = window.location.protocol === 'https:'
    || window.location.hostname === 'localhost'
    || window.location.hostname === '127.0.0.1';
  if (!isSecure) return;
  try {
    const swUrl = isStaticOrigin() ? `${BASE_URL}sw.js` : '/sw.js';
    const scopeUrl = isStaticOrigin() ? BASE_URL : '/';
    const reg = await navigator.serviceWorker.register(swUrl, { scope: scopeUrl });
    reg.update().catch(() => {});
  } catch (_) {}
}

// Install fetch wrapper synchronously at module load so NO initial API call can slip past!
installFetchWrapper();

export async function initOfflineEngine() {
  if (_initPromise) return _initPromise;
  _initPromise = (async () => {
    mem.initialized = true;
    await loadUserTablesFromIdb();
    startStaticImageObserver();
    registerServiceWorker();

    if (!isStaticOrigin()) {
      try {
        const probe = await rawFetch('/api/sync-state');
        mem.backendReachable = probe.ok;
        if (probe.ok) {
          if (mem.outboxDirty) {
            await syncWithPcNow(window.location.origin).catch(() => {});
          } else {
            const br = await rawFetch('/api/offline-bundle');
            if (br.ok) {
              const b = await br.json();
              if (b.backup?.tables) {
                for (const [k, v] of Object.entries(b.backup.tables)) {
                  if (Array.isArray(v)) mem.tables[k] = v;
                }
                await saveUserTablesToIdb(false);
              }
            }
          }
          const hasCat = await idbGet('meta', 'catalog');
          if (!hasCat) {
            setTimeout(() => { ensureCatalogLoaded().catch(() => {}); }, 2500);
          }
        }
      } catch (_) {
        mem.backendReachable = false;
      }
    } else {
      await loadCloudCredsFromHashOrLocal();
      const creds = getCloudCreds();
      const catPromise = ensureCatalogLoaded().catch(() => {});
      if (creds) {
        // Pull latest PC state with short 1.8s timeout so UI boots fast & synced
        await Promise.race([
          pullCloudGist(true).catch(() => false),
          new Promise((r) => setTimeout(r, 1800)),
        ]);
        if (mem.outboxDirty) scheduleCloudPush();
      }
      await catPromise;
      startCloudSyncLoop();
    }
  })();
  return _initPromise;
}

window.kmathsOffline = {
  isStandaloneHost,
  isStaticOrigin,
  setForceStandalone,
  getOfflineStatus,
  cacheOfflineSchoolPack,
  syncWithPcNow,
  pullCloudGist,
  pushCloudGist,
  exportOfflineSyncPayload,
  importOfflineSyncPayload,
};
