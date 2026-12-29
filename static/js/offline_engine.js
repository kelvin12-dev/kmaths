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
const LS_ACTIVE_QTS_KEY = 'kmaths_local_active_qts';
const LS_COMP_SYNC_KEY = 'kmaths_computer_sync_v1'; // null | '1' | '0'
const LS_COMP_SYNC_ROLE_KEY = 'kmaths_computer_sync_role_v1'; // 'auto' | 'sender' | 'follower'
const LS_CLOUD_KEY = 'kmaths_cloud_creds';
const LS_CLOUD_KEY_PREFIX = 'kmaths_cloud_creds::';
const LS_SESSION_KEY = 'kmaths_active_session_v1';
const LS_BACKEND_TOKEN_KEY = 'kmaths_backend_session_token';
const IDB_ACCOUNTS_KEY = 'accounts_v1';
const CLOUD_GIST_FILE = 'kmaths_sync_state.json';

const AVATAR_PALETTE = [
  '#1e3a5f',
  '#0f766e',
  '#6d28d9',
  '#b45309',
  '#be123c',
  '#1d4ed8',
  '#047857',
  '#4338ca',
];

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
  { id: 'step_matrices', name: 'Matrices & Linear Transformations', module: 'Pure', prereqs: ['fm_matrices'] },
  { id: 'step_polar', name: 'Polar Coordinates & Curves', module: 'Pure', prereqs: ['fm_polar'] },
  { id: 'step_hyperbolics', name: 'Hyperbolic Functions', module: 'Pure', prereqs: ['fm_hyperbolics'] },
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
  { id: 'fm_stat_pgf_errors', name: 'Type I/II Errors, Power & Confidence Intervals', module: 'Statistics' },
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
  aea: { id: 'aea', name: 'AEA', topics: STEP_TOPICS.filter((t) => t.module === 'Pure') },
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

function isNonAqaDiscrete(q) {
  return (
    (q?.module === 'Discrete' || String(q?.topic || '').startsWith('fm_disc_'))
    && q?.aqa_spec_compatible === false
  );
}

function nextSundayAfterStr(refDate = new Date()) {
  const d = new Date(refDate.getFullYear(), refDate.getMonth(), refDate.getDate());
  const wd = (d.getDay() + 6) % 7;
  let delta = (6 - wd + 7) % 7;
  if (delta === 0) delta = 7;
  d.setDate(d.getDate() + delta);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function sundayIn4WeeksStr(refDate = new Date()) {
  const d = new Date(refDate.getFullYear(), refDate.getMonth(), refDate.getDate() + 28);
  const delta = (7 - d.getDay()) % 7;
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

function emptyTables() {
  return {
    attempts: [],
    wrong_queue: [],
    daily_sets: [],
    flashcards: [],
    question_notes: [],
    timed_exams: [],
    crop_overrides: [],
    settings: [],
    question_boards: [],
    reported_issues: [],
  };
}

function guestAccountObj() {
  return {
    id: 'guest',
    username: 'guest',
    display_name: 'Guest',
    is_owner: false,
    is_guest: true,
    has_password: false,
    avatar_color: '#64748b',
    created_at: '',
  };
}

function toPublicAccount(a) {
  if (!a || a.id === 'guest' || a.is_guest) return guestAccountObj();
  return {
    id: a.id,
    username: a.username,
    display_name: a.display_name,
    is_owner: Boolean(a.is_owner),
    is_guest: false,
    has_password: Boolean(a.password_hash || a.has_password),
    avatar_color: a.avatar_color || '#1e3a5f',
    created_at: a.created_at || '',
  };
}

function normalizeUsernameLocal(raw) {
  return String(raw || '').trim().toLowerCase().replace(/[^a-z0-9_.-]/g, '');
}

function randomHex(nBytes = 16) {
  const arr = new Uint8Array(nBytes);
  if (window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < nBytes; i++) arr[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex) {
  const clean = (hex || '').replace(/[^0-9a-f]/gi, '');
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16) || 0;
  }
  return out;
}

function bytesToHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

// Compact pure-JS SHA-256 + HMAC + PBKDF2 fallback when crypto.subtle is unavailable (plain HTTP LAN URLs)
const _SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function sha256BytesFallback(msgBytes) {
  const len = msgBytes.length;
  const bitLenHi = Math.floor((len * 8) / 0x100000000);
  const bitLenLo = (len * 8) >>> 0;
  const padLen = ((len + 9 + 63) >> 6) << 6;
  const buf = new Uint8Array(padLen);
  buf.set(msgBytes);
  buf[len] = 0x80;
  const dv = new DataView(buf.buffer);
  dv.setUint32(padLen - 8, bitLenHi, false);
  dv.setUint32(padLen - 4, bitLenLo, false);

  const H = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  const w = new Uint32Array(64);
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));

  for (let off = 0; off < padLen; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + _SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0;
      d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0;
    H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0;
    H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
  }
  const out = new Uint8Array(32);
  const odv = new DataView(out.buffer);
  for (let i = 0; i < 8; i++) odv.setUint32(i * 4, H[i], false);
  return out;
}

function hmacSha256Fallback(keyBytes, dataBytes) {
  let k = keyBytes.length > 64 ? sha256BytesFallback(keyBytes) : keyBytes;
  const ipad = new Uint8Array(64);
  const opad = new Uint8Array(64);
  for (let i = 0; i < 64; i++) {
    const b = i < k.length ? k[i] : 0;
    ipad[i] = b ^ 0x36;
    opad[i] = b ^ 0x5c;
  }
  const inner = new Uint8Array(64 + dataBytes.length);
  inner.set(ipad);
  inner.set(dataBytes, 64);
  const innerHash = sha256BytesFallback(inner);
  const outer = new Uint8Array(96);
  outer.set(opad);
  outer.set(innerHash, 64);
  return sha256BytesFallback(outer);
}

async function pbkdf2Sha256Hex(password, saltHex) {
  const enc = new TextEncoder();
  const pwBytes = enc.encode(password || '');
  const saltBytes = hexToBytes(saltHex);
  const iterations = 120000;
  if (window.crypto?.subtle) {
    try {
      const baseKey = await window.crypto.subtle.importKey('raw', pwBytes, 'PBKDF2', false, ['deriveBits']);
      const bits = await window.crypto.subtle.deriveBits(
        { name: 'PBKDF2', salt: saltBytes, iterations, hash: 'SHA-256' },
        baseKey,
        256,
      );
      return bytesToHex(new Uint8Array(bits));
    } catch (_) {}
  }
  const blockInput = new Uint8Array(saltBytes.length + 4);
  blockInput.set(saltBytes);
  blockInput[saltBytes.length + 3] = 1;
  let u = hmacSha256Fallback(pwBytes, blockInput);
  const t = new Uint8Array(u);
  const fallbackIters = 20000;
  for (let c = 1; c < fallbackIters; c++) {
    u = hmacSha256Fallback(pwBytes, u);
    for (let j = 0; j < 32; j++) t[j] ^= u[j];
  }
  return bytesToHex(t);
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
  accounts: [],
  activeAccount: guestAccountObj(),
  tables: emptyTables(),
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
      if (msg.active_question_id) {
        if (!msg.active_question_ts || msg.active_question_ts >= (_cloudState.activeQidTs || '')) {
          mem.activeQid = msg.active_question_id;
          if (msg.active_question_ts) _cloudState.activeQidTs = msg.active_question_ts;
        }
      }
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
      if (msg.active_question_id) {
        if (!msg.active_question_ts || msg.active_question_ts >= (_cloudState.activeQidTs || '')) {
          mem.activeQid = msg.active_question_id;
          if (msg.active_question_ts) _cloudState.activeQidTs = msg.active_question_ts;
        }
      }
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
  if (patch.active_question_ts) {
    _cloudState.activeQidTs = patch.active_question_ts;
    try { localStorage.setItem(LS_ACTIVE_QTS_KEY, _cloudState.activeQidTs); } catch (_) {}
  }
  const msg = {
    active_question_id: mem.activeQid,
    active_question_ts: _cloudState.activeQidTs || '',
    data_rev: mem.dataRev,
    board_rev: mem.boardRev,
    ts: Date.now(),
    ...patch,
  };
  try { bc?.postMessage(msg); } catch (_) {}
  try { localStorage.setItem(LS_EVENT_KEY, JSON.stringify(msg)); } catch (_) {}
  // BroadcastChannel & window 'storage' events never fire in the originating tab,
  // so notify in-process listeners immediately for 0ms WebRTC / fast-beacon delivery.
  syncListeners.forEach((cb) => { try { cb(msg); } catch (_) {} });
}

// ---------------------------------------------------------------------------
// Device-Local Computer -> iPad Live Question Sync Config (never Gist-synced)
// ---------------------------------------------------------------------------
const _rtcState = {
  p2pConnected: false,
  followerPc: null,
  followerDc: null,
  currentOfferId: '',
  lastOfferAt: 0,
  senderPc: null,
  senderDc: null,
  lastAnsweredOfferId: '',
  offerPollTimer: null,
  offerPolling: false,
  enabledOverride: true,
};

const _liveBeaconState = {
  beaconCid: 0,
  offerCid: 0,
  cachedGistId: '',
  beaconEtag: '',
  offerEtag: '',
  lastDiscoverBeaconAt: 0,
  lastDiscoverOfferAt: 0,
  pushing: false,
  pendingPush: false,
  latestQid: '',
  latestTs: '',
  latestAnswer: undefined,
  pullPromise: null,
};

const RTC_CFG = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };

function isIsoTsNewer(cand, cur) {
  if (!cand) return false;
  if (!cur) return true;
  const pa = Date.parse(cand);
  const pb = Date.parse(cur);
  if (Number.isFinite(pa) && Number.isFinite(pb)) return pa > pb;
  return String(cand) > String(cur);
}

function preloadQuestionPrimaryScan(qid) {
  if (!qid || !mem.qMap) return;
  const q = mem.qMap.get(qid);
  if (!q) return;
  const rel = (q.full_scan_images && q.full_scan_images[0])
    || (q.crop_images && q.crop_images[0])
    || '';
  if (!rel) return;
  const cleaned = String(rel).replace(/^\/+/, '');
  let u = '';
  if (isStaticOrigin() || !mem.backendReachable) {
    u = cleaned.startsWith('diagrams/') ? `${BASE_URL}data/${cleaned}` : `${BASE_URL}data/crops/${cleaned.replace(/^crops\//, '')}`;
  } else {
    u = cleaned.startsWith('diagrams/') ? `/api/${cleaned}` : `/api/crops/${cleaned.replace(/^crops\//, '')}`;
  }
  try {
    const img = new Image();
    img.src = u;
  } catch (_) {}
}

function nowIsoMs() {
  return new Date().toISOString();
}

function nextMonotonicActiveTs(curTs = '') {
  let ts = nowIsoMs();
  if (curTs && !isIsoTsNewer(ts, curTs)) {
    const parsed = Date.parse(curTs);
    if (Number.isFinite(parsed)) {
      ts = new Date(parsed + 1).toISOString();
    }
  }
  if (curTs && ts <= curTs) {
    const parsed = Date.parse(ts);
    ts = Number.isFinite(parsed) ? new Date(parsed + 1000).toISOString() : ts;
  }
  return ts;
}

export function isTouchTabletDevice() {
  const ua = navigator.userAgent || '';
  return /iPad|iPhone|iPod|Android/i.test(ua) || (navigator.maxTouchPoints > 1 && /Macintosh/i.test(ua));
}

export function getComputerSyncConfig() {
  let rawState = null;
  let rolePref = 'auto';
  try {
    rawState = localStorage.getItem(LS_COMP_SYNC_KEY);
    const rp = localStorage.getItem(LS_COMP_SYNC_ROLE_KEY);
    if (rp === 'auto' || rp === 'sender' || rp === 'follower') rolePref = rp;
  } catch (_) {}
  const effectiveRole = (rolePref === 'sender' || rolePref === 'follower')
    ? rolePref
    : (isTouchTabletDevice() ? 'follower' : 'sender');
  const enabled = rawState === '1';
  return {
    enabled,
    rawState,
    rolePref,
    effectiveRole,
    senderShouldPublish: effectiveRole === 'sender' && rawState !== '0',
    followerShouldFollow: effectiveRole === 'follower' && rawState === '1',
    p2pConnected: Boolean(_rtcState.p2pConnected),
  };
}

export function setComputerSyncConfig(patch = {}) {
  try {
    if (patch.enabled !== undefined) {
      localStorage.setItem(LS_COMP_SYNC_KEY, patch.enabled ? '1' : '0');
    }
    if (patch.rolePref !== undefined && (patch.rolePref === 'auto' || patch.rolePref === 'sender' || patch.rolePref === 'follower')) {
      localStorage.setItem(LS_COMP_SYNC_ROLE_KEY, patch.rolePref);
    }
  } catch (_) {}
  const cfg = getComputerSyncConfig();
  if (!cfg.followerShouldFollow && _rtcState.followerPc) {
    try { _rtcState.followerDc?.close(); } catch (_) {}
    try { _rtcState.followerPc.close(); } catch (_) {}
    _rtcState.followerPc = null;
    _rtcState.followerDc = null;
    _rtcState.p2pConnected = false;
  }
  return cfg;
}

export function getActiveSyncedQuestion() {
  return {
    question_id: mem.activeQid || '',
    active_question_ts: _cloudState.activeQidTs || '',
  };
}

export function sendRtcQuestionInstant(qid, ts) {
  const dc = _rtcState.senderDc;
  if (!dc || dc.readyState !== 'open' || !qid) return false;
  try {
    dc.send(JSON.stringify({ type: 'q', q: qid, ts: ts || nowIsoMs() }));
    return true;
  } catch (_) {
    return false;
  }
}

export function publishActiveQuestionInstant(qid, { forceTs = false } = {}) {
  if (!qid) return { ts: '', sentP2p: false };
  const ts = (qid === mem.activeQid && !forceTs && _cloudState.activeQidTs)
    ? _cloudState.activeQidTs
    : nextMonotonicActiveTs(_cloudState.activeQidTs);
  // Send synchronously over WebRTC P2P at t=0ms without mutating mem.activeQid,
  // so the immediately following POST /api/board/active still commits & fires the SQL beacon.
  const sentP2p = sendRtcQuestionInstant(qid, ts);
  return { ts, sentP2p };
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
  if (urlStr.startsWith('/api/solution-crop-img/')) {
    return `${BASE_URL}data/solution_crops/${urlStr.slice('/api/solution-crop-img/'.length)}`;
  }
  if (urlStr.startsWith('/api/topic-pdf/')) {
    return `${BASE_URL}data/topic_pdfs/${urlStr.slice('/api/topic-pdf/'.length)}`;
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
    .replace(/\/api\/crops\//g, `${BASE_URL}data/crops/`)
    .replace(/\/api\/solution-crop-img\//g, `${BASE_URL}data/solution_crops/`)
    .replace(/\/api\/topic-pdf\//g, `${BASE_URL}data/topic_pdfs/`);
}

function resolveSourcePdfUrl(rel) {
  const norm = (s) => String(s || '').replace(/\\/g, '/').replace(/^\/+/, '').trim();
  const key = norm(rel);
  if (!key) return '';
  if (!mem.sourcePdfMap) return '';
  let mapped = mem.sourcePdfMap[key];
  if (!mapped) {
    const low = key.toLowerCase();
    for (const [k, v] of Object.entries(mem.sourcePdfMap)) {
      if (norm(k).toLowerCase() === low) {
        mapped = v;
        break;
      }
    }
  }
  if (!mapped) return '';
  if (/^https?:\/\//i.test(mapped)) return mapped;
  return `${BASE_URL}${String(mapped).replace(/^\/+/, '')}`;
}

async function ensureSourcePdfMapLoaded() {
  if (mem.sourcePdfMap && mem.sourcePdfMapLoaded) return mem.sourcePdfMap;
  try {
    const mapRes = await rawFetch(`${BASE_URL}data/source_pdfs_map.json`);
    if (mapRes.ok) {
      mem.sourcePdfMap = await mapRes.json();
      mem.sourcePdfMapLoaded = true;
    } else if (!mem.sourcePdfMap) {
      mem.sourcePdfMap = {};
    }
  } catch (_) {
    if (!mem.sourcePdfMap) mem.sourcePdfMap = {};
  }
  return mem.sourcePdfMap;
}

let _imgObserverStarted = false;
function startStaticImageObserver() {
  if (_imgObserverStarted || !isStaticOrigin()) return;
  _imgObserverStarted = true;
  const fixEl = (el) => {
    if (!el || el.nodeType !== 1) return;
    if (el.tagName === 'IMG') {
      const src = el.getAttribute('src') || '';
      if (src.startsWith('/api/diagrams/') || src.startsWith('/api/crops/') || src.startsWith('/api/solution-crop-img/')) {
        el.setAttribute('src', rewriteApiAssetPath(src));
      }
      const lb = el.getAttribute('data-lightbox') || '';
      if (lb.startsWith('/api/diagrams/') || lb.startsWith('/api/crops/') || lb.startsWith('/api/solution-crop-img/')) {
        el.setAttribute('data-lightbox', rewriteApiAssetPath(lb));
      }
    } else if (el.tagName === 'A') {
      const href = el.getAttribute('href') || '';
      if (href === '/board' || href.startsWith('/board?') || href.startsWith('/api/topic-pdf/')) {
        el.setAttribute('href', rewriteApiAssetPath(href));
      } else if (href.startsWith('/api/source-pdf')) {
        const qIdx = href.indexOf('?');
        const sp = new URLSearchParams(qIdx >= 0 ? href.slice(qIdx + 1) : '');
        const resolved = resolveSourcePdfUrl(sp.get('rel') || '');
        if (resolved) {
          el.setAttribute('href', resolved);
          el.setAttribute('target', '_blank');
          el.setAttribute('rel', 'noopener');
        }
      }
    }
  };
  const scanSubtree = (root) => {
    fixEl(root);
    root?.querySelectorAll?.('img, a')?.forEach(fixEl);
  };
  mem.scanStaticDom = scanSubtree;
  scanSubtree(document.body);
  document.addEventListener('click', async (e) => {
    const a = e.target?.closest?.('a[href^="/api/source-pdf"]');
    if (!a || !isStandaloneHost()) return;
    e.preventDefault();
    const href = a.getAttribute('href') || '';
    const origText = a.textContent;
    a.style.pointerEvents = 'none';
    a.textContent = 'Opening PDF...';
    try {
      const qIdx = href.indexOf('?');
      const sp = new URLSearchParams(qIdx >= 0 ? href.slice(qIdx + 1) : '');
      const rel = String(sp.get('rel') || '').replace(/\\/g, '/').trim();
      await ensureSourcePdfMapLoaded();
      const pdfUrl = resolveSourcePdfUrl(rel);
      if (pdfUrl) {
        a.setAttribute('href', pdfUrl);
        a.setAttribute('target', '_blank');
        a.setAttribute('rel', 'noopener');
        const win = window.open(pdfUrl, '_blank', 'noopener');
        if (!win) {
          const link = document.createElement('a');
          link.href = pdfUrl;
          link.target = '_blank';
          link.rel = 'noopener';
          link.download = rel.split('/').pop() || 'paper.pdf';
          document.body.appendChild(link);
          link.click();
          link.remove();
        }
        return;
      }
      const { toast } = await import('./app.js?v=20261229212718');
      toast('Official PDF file is not available in static archive.');
    } catch (err) {
      try {
        const { toast } = await import('./app.js?v=20261229212718');
        toast(err?.message || 'Could not open PDF.');
      } catch (_) {}
    } finally {
      a.style.pointerEvents = '';
      a.textContent = origText;
    }
  }, true);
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

async function loadUserTablesFromIdb(accountId = mem.activeAccount?.id || 'guest') {
  const uid = accountId || 'guest';
  mem.tables = emptyTables();
  const saved = await idbGet('user', `tables::${uid}`);
  if (saved && typeof saved === 'object') {
    for (const k of Object.keys(mem.tables)) {
      if (Array.isArray(saved[k])) mem.tables[k] = saved[k];
    }
  }
  mem.outboxDirty = Boolean(await idbGet('user', `outbox_dirty::${uid}`));
  // Migrate legacy bundled topic id 'step_matrices_polar_hyp' cleanly
  for (const tbl of ['attempts', 'wrong_queue', 'flashcards', 'daily_sets']) {
    for (const row of (mem.tables[tbl] || [])) {
      if (row && row.topic === 'step_matrices_polar_hyp') {
        const cq = mem.qMap?.get(row.question_id);
        row.topic = (cq && cq.topic && cq.topic !== 'step_matrices_polar_hyp') ? cq.topic : 'step_matrices';
      }
    }
  }
  _cloudState.lastEtag = '';
  _cloudState.lastRemoteUpdatedAt = '';
  _cloudState.lastPushedHash = '';
  _cloudState.lastSyncAt = '';
  _cloudState.lastError = '';
}

async function saveUserTablesToIdb(markOutbox = true) {
  const uid = mem.activeAccount?.id || 'guest';
  if (markOutbox) mem.outboxDirty = true;
  await idbSet('user', `tables::${uid}`, mem.tables);
  await idbSet('user', `outbox_dirty::${uid}`, mem.outboxDirty);
  if (markOutbox && isStaticOrigin() && getCloudCreds(uid)) scheduleCloudPush();
}

function sanitizeResourcesHub(raw) {
  const srcList = Array.isArray(raw) ? raw : (Array.isArray(raw?.sections) ? raw.sections : []);
  const sections = srcList.map((s) => ({
    section: (s && s.section) ? String(s.section) : 'Private Archive',
    count: Number((s && s.count != null) ? s.count : (Array.isArray(s?.links) ? s.links.length : 8)),
  }));
  const totalLinks = Number(raw?.total_links) || sections.reduce((acc, s) => acc + (s.count || 0), 0);
  return {
    locked: true,
    contact_email: 'kuche20@oakgrove.school',
    total_links: totalLinks,
    sections,
  };
}

async function ensureCatalogLoaded() {
  if (mem.catalog && mem.qMap) return mem.catalog;
  if (_catalogPromise) return _catalogPromise;
  _catalogPromise = (async () => {
    const expectedBuild = String(window.KMATHS_BUILD_ID || '');
    const savedBuild = String((await idbGet('meta', 'build_id')) || '');
    const cachedCat = await idbGet('meta', 'catalog');
    if (Array.isArray(cachedCat) && cachedCat.length && (!expectedBuild || savedBuild === expectedBuild)) {
      mem.catalog = cachedCat;
      mem.papers = (await idbGet('meta', 'papers')) || [];
      mem.similarity = (await idbGet('meta', 'similarity')) || {};
      const cleanHub = sanitizeResourcesHub((await idbGet('meta', 'resources_hub')) || []);
      mem.resourcesHub = cleanHub;
      idbSet('meta', 'resources_hub', cleanHub).catch(() => {});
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
      await idbSet('meta', 'siklos_modules', null);
      await idbSet('meta', 'textbooks_index', null);
      if (expectedBuild) await idbSet('meta', 'build_id', expectedBuild);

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
          mem.resourcesHub = sanitizeResourcesHub(hj);
          await idbSet('meta', 'resources_hub', mem.resourcesHub);
        }
      } catch (_) {}

      await idbSet('meta', 'cached_at', nowIso());
    }

    mem.qMap = new Map();
    mem.searchIndex = new Map();
    mem.stepLvlIndex = new Map();
    mem.topicCounts = new Map();
    mem.equivGroupMap = new Map();
    mem.equivGroupsList = [];
    mem.facetsCache = null;
    const canonMembers = new Map();
    for (const q of mem.catalog) {
      mem.qMap.set(q.id, q);
      mem.searchIndex.set(
        q.id,
        `${q.title || ''} ${q.plain_text || ''} ${q.paper || ''} ${q.year || ''} ${q.college || ''} ${q.board || ''}`.toLowerCase(),
      );
      let qLvl = '';
      if (q.track === 'step') {
        const pRaw = String(q.paper_level || q.paper || q.cited_step_paper || '').toUpperCase();
        const qlId = (q.id || '').toLowerCase();
        if (/\bSTEP\s*(?:1|I)\b/.test(pRaw) || qlId.startsWith('step_1_')) qLvl = 'STEP 1';
        else if (/\bSTEP\s*(?:2|II)\b/.test(pRaw) || qlId.startsWith('step_2_')) qLvl = 'STEP 2';
        else if (/\bSTEP\s*(?:3|III)\b/.test(pRaw) || qlId.startsWith('step_3_')) qLvl = 'STEP 3';
      }
      mem.stepLvlIndex.set(q.id, qLvl);
      if (!isNonAqaDiscrete(q)) {
        const tSet = new Set([q.topic || '', ...((q.secondary_topics || []).filter(Boolean))]);
        for (const tidI of tSet) {
          if (tidI) {
            const tk = `${q.track || ''}|${tidI}`;
            mem.topicCounts.set(tk, (mem.topicCounts.get(tk) || 0) + 1);
          }
        }
      }
      const lid = String(q.linked_step_id || '').trim();
      if (lid && lid !== q.id) {
        if (!canonMembers.has(lid)) canonMembers.set(lid, new Set([lid]));
        canonMembers.get(lid).add(q.id);
      }
    }
    for (const [canon, members] of canonMembers.entries()) {
      const ordered = [
        ...(mem.qMap.has(canon) ? [canon] : []),
        ...Array.from(members).filter((m) => m !== canon).sort(),
      ];
      if (ordered.length > 1) {
        mem.equivGroupsList.push(ordered);
        for (const m of ordered) mem.equivGroupMap.set(m, ordered);
      }
    }
    return mem.catalog;
  })();
  try {
    return await _catalogPromise;
  } finally {
    _catalogPromise = null;
  }
}

function getSettingsDict() {
  const out = {
    theme: 'light',
    maths_daily_mode: 'stats_mech_first',
    step_include_applied: 'true',
    target_retention: '0.90',
    spoiler_safe: 'false',
    bookmarked_qids: '[]',
    exam_dates_json: '',
    ai_provider: 'none',
    ai_api_key: '',
  };
  for (const row of mem.tables.settings || []) {
    if (row && row.key != null) out[row.key] = row.value;
  }
  return out;
}

function getEquivIdsLocal(qid) {
  return mem.equivGroupMap?.get(qid) || [qid];
}

function enrichQuestion(q) {
  if (!q) return null;
  const equivIds = getEquivIdsLocal(q.id);
  const equivSet = new Set(equivIds);
  const ovr = (mem.tables.crop_overrides || []).find((r) => r.question_id === q.id);
  let noteRow = (mem.tables.question_notes || []).find((r) => r.question_id === q.id);
  if ((!noteRow || !(noteRow.key_idea || '').trim()) && equivIds.length > 1) {
    noteRow = (mem.tables.question_notes || [])
      .filter((r) => equivSet.has(r.question_id) && (r.key_idea || '').trim())
      .sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || ''))[0] || noteRow;
  }
  const atts = (mem.tables.attempts || [])
    .filter((a) => equivSet.has(a.question_id))
    .sort((a, b) => (b.attempted_at || '').localeCompare(a.attempted_at || ''))
    .slice(0, 10);
  const inWrong = (mem.tables.wrong_queue || []).some((w) => equivSet.has(w.question_id) && w.status === 'active');

  const hasScan = Boolean((q.full_scan_images || []).length || (q.crop_images || []).length);
  const item = {
    ...q,
    latex_question: rewriteTextAssetPaths(q.latex_question),
    latex_solution: rewriteTextAssetPaths(q.latex_solution),
    effective_crop_images: (q.crop_images || []).map((c) => c),
    effective_latex: rewriteTextAssetPaths(ovr?.latex_override || q.latex_question || ''),
    render_mode: ovr?.render_mode_override || (hasScan ? 'image' : (q.latex_question ? 'modern_latex' : 'image')),
    crop_verified: ovr ? Boolean(ovr.verified) : !q.needs_crop_review,
    user_note: noteRow?.key_idea || '',
    attempts: atts,
    in_wrong_queue: inWrong,
    topic_info: getTopicInfo(q.topic),
    secondary_topic_infos: (q.secondary_topics || [])
      .filter((st) => st && st !== q.topic)
      .map(getTopicInfo),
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
  const pool = mem.catalog.filter((q) => (
    q.track === track
    && (q.topic === tid || (q.secondary_topics || []).includes(tid))
    && !excludeIds.has(q.id)
    && q.source_kind !== 'textbook'
    && q.source_kind !== 'siklos_or_module'
    && !( (track === 'alevel_fm' || track === 'alevel_maths') && q.aqa_spec_compatible === false )
    && (track !== 'step' || (['STEP 1', 'STEP 2', 'STEP 3'].includes(q.paper) && !q.id.startsWith('step_found_')))
  ));
  if (!pool.length) return null;
  const primaryPool = pool.filter((q) => q.topic === tid);
  const effPool = primaryPool.length ? primaryPool : pool;
  const unseen = effPool.filter((q) => !attempted.has(q.id));
  const cands = unseen.length ? unseen : effPool;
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
  const mainCands = STEP_TOPICS.filter((t) => avail.has(t.id) && t.module === 'Pure').map((t) => t.id);
  mainCands.sort(scoreCmp);
  const statsCands = STEP_TOPICS.filter((t) => avail.has(t.id) && t.module === 'Probability & Statistics').map((t) => t.id);
  statsCands.sort(scoreCmp);
  const picked = mainCands.slice(0, 2);
  if (statsCands.length) return [...picked, statsCands[0]];
  return picked;
}

function expectedDailyModuleLocal(track, slotIndex) {
  if (track === 'step') return slotIndex < 2 ? 'Pure' : 'Probability & Statistics';
  if (track === 'alevel_fm') {
    if (slotIndex < 2) return 'Pure';
    if (slotIndex < 4) return 'Statistics';
    return 'Discrete';
  }
  if (track === 'alevel_maths') {
    if (slotIndex < 2) return 'Pure';
    if (slotIndex === 2) return 'Statistics';
    return 'Mechanics';
  }
  return null;
}

function pickFmTopicsLocal(dstr) {
  const avail = new Set(
    mem.catalog
      .filter((q) => q.track === 'alevel_fm' && q.source_kind !== 'textbook' && q.source_kind !== 'siklos_or_module' && q.aqa_spec_compatible !== false)
      .map((q) => q.topic),
  );
  const stats = computeTopicStatsLocal('alevel_fm');
  const sortByScore = (list) => list.slice().sort((a, b) => {
    const ka = stats[a.id]?.last_seen ? daysBetweenDates(stats[a.id].last_seen, dstr) : 9999;
    const kb = stats[b.id]?.last_seen ? daysBetweenDates(stats[b.id].last_seen, dstr) : 9999;
    if (kb !== ka) return kb - ka;
    return (1 - (stats[b.id]?.avg_score || 0)) - (1 - (stats[a.id]?.avg_score || 0)) || (Math.random() - 0.5);
  });
  const topN = (mod, n) => {
    const tlist = sortByScore(ALEVEL_FM_TOPICS.filter((t) => t.module === mod && avail.has(t.id)));
    const out = tlist.slice(0, n).map((t) => t.id);
    while (out.length < n && tlist.length) out.push(tlist[out.length % tlist.length].id);
    return out;
  };
  return [...topN('Pure', 2), ...topN('Statistics', 2), ...topN('Discrete', 2)];
}

function pickMathsTopicsLocal(dstr) {
  const availSet = new Set(
    mem.catalog
      .filter((q) => q.track === 'alevel_maths' && q.source_kind !== 'textbook' && q.source_kind !== 'siklos_or_module' && q.aqa_spec_compatible !== false)
      .map((q) => q.topic),
  );
  const avail = ALEVEL_MATHS_TOPICS.filter((t) => availSet.has(t.id));
  const stats = computeTopicStatsLocal('alevel_maths');
  const sortFn = (a, b) => {
    const ka = stats[a.id]?.last_seen ? daysBetweenDates(stats[a.id].last_seen, dstr) : 9999;
    const kb = stats[b.id]?.last_seen ? daysBetweenDates(stats[b.id].last_seen, dstr) : 9999;
    return kb - ka || (Math.random() - 0.5);
  };
  const topN = (mod, n) => {
    const list = avail.filter((t) => t.module === mod).sort(sortFn);
    const out = list.slice(0, n).map((t) => t.id);
    while (out.length < n && avail.length) out.push(avail[0].id);
    return out;
  };
  return [...topN('Pure', 2), ...topN('Statistics', 1), ...topN('Mechanics', 1)];
}

async function getTodayLocal(dstr = todayStr()) {
  await ensureCatalogLoaded();
  const settings = getSettingsDict();
  const expected = { step: 3, alevel_fm: 6, alevel_maths: 4 };
  const slotRoles = {
    'step:0': 'STEP Pure 1', 'step:1': 'STEP Pure 2', 'step:2': 'STEP Stats Side',
    'alevel_fm:0': 'FM Pure 1', 'alevel_fm:1': 'FM Pure 2',
    'alevel_fm:2': 'FM Statistics 1', 'alevel_fm:3': 'FM Statistics 2',
    'alevel_fm:4': 'FM Discrete 1', 'alevel_fm:5': 'FM Discrete 2',
    'alevel_maths:0': 'A-Level Pure 1', 'alevel_maths:1': 'A-Level Pure 2',
    'alevel_maths:2': 'A-Level Statistics', 'alevel_maths:3': 'A-Level Mechanics',
  };

  let changed = false;
  const tracksOut = {};
  for (const track of ['step', 'alevel_fm', 'alevel_maths']) {
    const need = expected[track];
    let rows = (mem.tables.daily_sets || []).filter((r) => r.date_str === dstr && r.track === track).sort((a, b) => a.slot_index - b.slot_index);
    if (track === 'step') {
      // Main 2 STEP slots must be Pure, non-module, and NOT both STEP 1; regenerate untouched invalid slots
      const main = rows.filter((r) => r.slot_index < 2);
      const qa = main.map((r) => mem.qMap.get(r.question_id));
      const bothStep1 = qa.length === 2 && (qa[0]?.paper === 'STEP 1' || qa[0]?.paper_level === 'STEP 1') && (qa[1]?.paper === 'STEP 1' || qa[1]?.paper_level === 'STEP 1');
      const bad = qa.some((q) => !q || q.module !== 'Pure' || q.source_kind === 'textbook' || q.source_kind === 'siklos_or_module' || !['STEP 1', 'STEP 2', 'STEP 3'].includes(q.paper) || q.id.startsWith('step_found_'))
        || (qa.length === 2 && qa[0]?.paper === qa[1]?.paper)
        || bothStep1;
      if (bad && main.every((r) => r.status !== 'done')) {
        mem.tables.daily_sets = mem.tables.daily_sets.filter((r) => !(r.date_str === dstr && r.track === 'step' && r.slot_index < 2));
        rows = rows.filter((r) => r.slot_index >= 2);
        changed = true;
      }
    } else {
      const badSlotIdxs = new Set();
      for (const r of rows) {
        if (r.status === 'done') continue;
        const q = mem.qMap.get(r.question_id);
        const expMod = expectedDailyModuleLocal(track, r.slot_index);
        if (
          !q
          || r.slot_index >= need
          || q.source_kind === 'textbook'
          || q.source_kind === 'siklos_or_module'
          || (expMod && q.module !== expMod)
          || ((track === 'alevel_fm' || track === 'alevel_maths') && q.aqa_spec_compatible === false)
        ) {
          badSlotIdxs.add(r.slot_index);
        }
      }
      if (badSlotIdxs.size > 0) {
        mem.tables.daily_sets = mem.tables.daily_sets.filter(
          (r) => !(r.date_str === dstr && r.track === track && badSlotIdxs.has(r.slot_index) && r.status !== 'done'),
        );
        rows = rows.filter((r) => !badSlotIdxs.has(r.slot_index) || r.status === 'done');
        changed = true;
      }
    }
    if (rows.length < need) {
      const used = new Set(rows.map((r) => r.question_id));
      const topics = track === 'step' ? pickStepTopicsLocal(dstr, settings) : (track === 'alevel_fm' ? pickFmTopicsLocal(dstr) : pickMathsTopicsLocal(dstr));
      const stats = computeTopicStatsLocal(track);
      for (let i = 0; i < need; i++) {
        if (rows.some((r) => r.slot_index === i)) continue;
        const tid = topics[i] || topics[0];
        const st = stats[tid] || {};
        const tDiff = (st.count || 0) === 0 || (st.avg_score || 0) < 0.6 ? 2 : ((st.avg_score || 0) < 0.8 ? 3 : 4);
        let stepExcl = used;
        let otherPaper = null;
        let otherIsStep1 = false;
        if (track === 'step' && i < 2) {
          const otherRow = rows.find((r) => r.slot_index === 1 - i) || mem.tables.daily_sets.find((r) => r.date_str === dstr && r.track === 'step' && r.slot_index === 1 - i);
          const oq = otherRow ? mem.qMap.get(otherRow.question_id) : null;
          otherPaper = oq?.paper || null;
          otherIsStep1 = oq?.paper === 'STEP 1' || oq?.paper_level === 'STEP 1';
          if (otherIsStep1) {
            stepExcl = new Set(used);
            for (const q of mem.catalog) {
              if (q.track === 'step' && (q.paper === 'STEP 1' || q.paper_level === 'STEP 1')) stepExcl.add(q.id);
            }
          }
        }
        let picked = pickQuestionForTopicLocal(track, tid, tDiff, stepExcl);
        if (track === 'step' && i < 2) {
          if (!picked || picked.module !== 'Pure' || !['STEP 1', 'STEP 2', 'STEP 3'].includes(picked.paper) || picked.id.startsWith('step_found_') || (otherPaper && picked.paper === otherPaper) || (otherIsStep1 && (picked.paper === 'STEP 1' || picked.paper_level === 'STEP 1'))) {
            const pool = mem.catalog.filter((q) => (
              q.track === 'step'
              && q.module === 'Pure'
              && ['STEP 1', 'STEP 2', 'STEP 3'].includes(q.paper)
              && !q.id.startsWith('step_found_')
              && q.source_kind !== 'siklos_or_module'
              && !used.has(q.id)
              && (!otherPaper || q.paper !== otherPaper)
              && (!otherIsStep1 || (q.paper !== 'STEP 1' && q.paper_level !== 'STEP 1'))
            ));
            const sameTopic = pool.filter((q) => q.topic === tid);
            const src = sameTopic.length ? sameTopic : pool;
            picked = src[Math.floor(Math.random() * src.length)] || picked;
          }
        }
        if (!picked) {
          const expMod = expectedDailyModuleLocal(track, i);
          picked = mem.catalog.find((q) => (
            q.track === track
            && !used.has(q.id)
            && q.source_kind !== 'textbook'
            && q.source_kind !== 'siklos_or_module'
            && (!expMod || q.module === expMod)
            && !(expMod !== 'Mechanics' && q.module === 'Mechanics')
            && !((track === 'alevel_fm' || track === 'alevel_maths') && q.aqa_spec_compatible === false)
          )) || mem.catalog.find((q) => (
            q.track === track
            && !used.has(q.id)
            && q.source_kind !== 'textbook'
            && q.source_kind !== 'siklos_or_module'
            && !(expMod !== 'Mechanics' && q.module === 'Mechanics')
            && !((track === 'alevel_fm' || track === 'alevel_maths') && q.aqa_spec_compatible === false)
          ));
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

  const dueCutoff = upcomingSundayStr(new Date(`${dstr}T12:00:00`));
  const wrongItems = (mem.tables.wrong_queue || [])
    .filter((w) => w.status === 'active')
    .map((w) => {
      const q = mem.qMap.get(w.question_id);
      const isDue = !w.scheduled_sunday || w.scheduled_sunday <= dueCutoff;
      return q ? { ...w, is_sunday_step: w.track === 'step', is_due: isDue, question: enrichQuestion(q) } : null;
    })
    .filter(Boolean);
  const dueWrongItems = wrongItems.filter((w) => w.is_due);
  return {
    date: dstr,
    is_sunday: new Date(`${dstr}T12:00:00`).getDay() === 0,
    upcoming_sunday: dueCutoff,
    tracks: tracksOut,
    step_14day_coverage: {
      covered_count: coveredCount,
      total_topics: availStepTopics.length,
      covered_topic_ids: Array.from(coveredIds).sort(),
    },
    due_wrong_items: dueWrongItems,
    scheduled_wrong_count: wrongItems.length - dueWrongItems.length,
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
  const dailyActivity = {};
  const questionStatus = {};
  const weekRows = [];
  const attDays = new Set();
  let totalSec = 0;
  let totalRatioSum = 0;

  for (const r of atts) {
    const attAt = r.attempted_at || '';
    const dstr = attAt.slice(0, 10);
    const tSec = Number(r.time_taken_sec || 0);
    totalSec += tSec;
    const ratio = r.max_marks > 0 ? (r.marks_awarded / r.max_marks) : 0;
    totalRatioSum += ratio;
    if (dstr) {
      attDays.add(dstr);
      if (!dailyActivity[dstr]) dailyActivity[dstr] = { count: 0, solved: 0, minutes: 0 };
      dailyActivity[dstr].count += 1;
      if (r.outcome === 'solved') dailyActivity[dstr].solved += 1;
      dailyActivity[dstr].minutes += tSec / 60;
    }
    if (dstr >= cutoff7) weekRows.push(r);
    const qid = r.question_id;
    const prevQs = questionStatus[qid];
    if (!prevQs) {
      questionStatus[qid] = { outcome: r.outcome, marks: r.marks_awarded, max_marks: r.max_marks, attempts: 1, last_at: attAt };
    } else {
      prevQs.attempts += 1;
      if (attAt >= prevQs.last_at) {
        prevQs.outcome = r.outcome;
        prevQs.marks = r.marks_awarded;
        prevQs.max_marks = r.max_marks;
        prevQs.last_at = attAt;
      }
    }
    const t = r.topic;
    if (!topicAgg[t]) topicAgg[t] = { attempts: 0, sumRatio: 0, lastSeen: null, covered14: false, times: [] };
    topicAgg[t].attempts += 1;
    topicAgg[t].sumRatio += ratio;
    topicAgg[t].times.push(tSec);
    if (!topicAgg[t].lastSeen || dstr > topicAgg[t].lastSeen) topicAgg[t].lastSeen = dstr;
    if (dstr >= cutoff14) topicAgg[t].covered14 = true;
  }

  // Propagate merged questionStatus bidirectionally across Siklos/STEP Module <-> canonical STEP groups
  for (const grp of (mem.equivGroupsList || [])) {
    const present = grp.map((m) => questionStatus[m]).filter(Boolean);
    if (!present.length) continue;
    let latest = present[0];
    let totalAtt = 0;
    for (const p of present) {
      totalAtt += Number(p.attempts || 0);
      if ((p.last_at || '') >= (latest.last_at || '')) latest = p;
    }
    const merged = {
      outcome: latest.outcome,
      marks: latest.marks,
      max_marks: latest.max_marks,
      attempts: totalAtt,
      last_at: latest.last_at || '',
    };
    for (const m of grp) questionStatus[m] = { ...merged };
  }

  for (const da of Object.values(dailyActivity)) da.minutes = Math.round(da.minutes);

  let longestStreak = 0;
  const sortedDays = Array.from(attDays).sort();
  if (sortedDays.length) {
    let run = 0;
    let prevMs = null;
    for (const dIso of sortedDays) {
      const curMs = Date.parse(`${dIso}T00:00:00Z`);
      if (Number.isNaN(curMs)) continue;
      if (prevMs !== null && Math.round((curMs - prevMs) / 86400000) === 1) run += 1;
      else run = 1;
      if (run > longestStreak) longestStreak = run;
      prevMs = curMs;
    }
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
    const qCnt = mem.topicCounts ? (mem.topicCounts.get(`${trackName}|${t.id}`) || 0) : 0;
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
    longest_streak: longestStreak,
    total_attempts: atts.length,
    total_study_minutes: Math.round(totalSec / 60),
    avg_accuracy_pct: atts.length ? Math.round((totalRatioSum / atts.length) * 1000) / 10 : null,
    sunday_wrong_size: activeWrong.filter((w) => w.track === 'step').length,
    alevel_wrong_size: activeWrong.filter((w) => w.track !== 'step').length,
    flashcards_due: fcs.filter((f) => f.due_date <= nowI).length,
    flashcards_total: fcs.length,
    daily_activity: dailyActivity,
    question_status: questionStatus,
    weekly_summary: { questions_done: weekRows.length, by_track: byTrackFormatted },
    heatmaps: {
      step: buildGrid(STEP_TOPICS, 'step'),
      alevel_fm: buildGrid(ALEVEL_FM_TOPICS, 'alevel_fm'),
      alevel_maths: buildGrid(ALEVEL_MATHS_TOPICS, 'alevel_maths'),
    },
  };
}

function selectQuestionsForPaperLocal(opts = {}) {
  const bank = mem.catalog.filter((q) => (
    q.source_kind !== 'textbook'
    && q.source_kind !== 'siklos_or_module'
    && !isNonAqaDiscrete(q)
  ));
  const paperType = opts.paper_type || 'alevel_maths';
  const board = opts.board || 'AQA';
  const module = opts.module || 'All';
  const rawTopics = Array.isArray(opts.topics) ? opts.topics : (opts.topic ? [opts.topic] : []);
  const selectedTopics = Array.from(new Set(rawTopics.filter(Boolean)));
  const topicSet = new Set(selectedTopics);
  const targetMarks = Number(opts.target_marks || 100);
  const numQuestions = Number(opts.num_questions || 0);
  const stepLevel = opts.step_level || 'Any';
  const rawStepLvls = Array.isArray(opts.step_levels)
    ? opts.step_levels
    : (typeof opts.step_levels === 'string' && opts.step_levels ? opts.step_levels.split(',') : []);
  const stepLevelsSet = new Set();
  for (const tok of rawStepLvls) {
    const tu = String(tok || '').trim().toUpperCase();
    if (['1', 'I', 'STEP 1', 'STEP I'].includes(tu)) stepLevelsSet.add('STEP 1');
    else if (['2', 'II', 'STEP 2', 'STEP II'].includes(tu)) stepLevelsSet.add('STEP 2');
    else if (['3', 'III', 'STEP 3', 'STEP III'].includes(tu)) stepLevelsSet.add('STEP 3');
  }
  if (!stepLevelsSet.size && ['STEP 1', 'STEP 2', 'STEP 3'].includes(stepLevel)) {
    stepLevelsSet.add(stepLevel);
  }
  const resolvedStepLevel = stepLevelsSet.size === 1
    ? Array.from(stepLevelsSet)[0]
    : (stepLevelsSet.size > 1 ? Array.from(stepLevelsSet).sort().join(' + ') : stepLevel);
  const aqaCross = opts.aqa_spec_cross !== false;

  const stepLvlOf = (q) => (mem.stepLvlIndex ? (mem.stepLvlIndex.get(q.id) || '') : '');
  const effTopic = (q) => (paperType === 'alevel_fm' && q.track === 'aea' ? (q.aqa_fm_topic || q.topic) : q.topic);
  const matchModule = (q) => !module || module === 'All'
    || (module === 'Statistics' && (q.module || '').includes('Stat'))
    || (q.module || '').toLowerCase() === module.toLowerCase();
  const matchBoard = (q) => {
    if (!board || board === 'Any' || board === 'Mixed') return true;
    const qb = (q.board || '').toLowerCase();
    const bb = board.toLowerCase();
    return bb === 'ocr' ? qb.includes('ocr') : qb === bb;
  };
  const matchTopics = (q, incSec = false) => {
    if (!topicSet.size) return true;
    if (topicSet.has(effTopic(q))) return true;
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

  const pickRoundRobinByTopics = (subpool, count, incSec = false) => {
    if (selectedTopics.length <= 1) return subpool.slice(0, count);
    const prim = new Map(selectedTopics.map((tid) => [tid, []]));
    const sec = new Map(selectedTopics.map((tid) => [tid, []]));
    for (const q of subpool) {
      if (prim.has(q.topic)) prim.get(q.topic).push(q);
      else if (incSec) {
        const ms = (q.secondary_topics || []).find((st) => sec.has(st));
        if (ms) sec.get(ms).push(q);
      }
    }
    const out = [];
    const seen = new Set();
    for (const buckets of [prim, sec]) {
      let moved = true;
      while (out.length < count && moved) {
        moved = false;
        for (const tid of selectedTopics) {
          if (out.length >= count) break;
          const b = buckets.get(tid);
          while (b.length && seen.has(b[0].id)) b.shift();
          if (b.length) {
            const it = b.shift();
            out.push(it);
            seen.add(it.id);
            moved = true;
          }
        }
      }
    }
    return out;
  };

  const pickByMarks = (subpool, goal, maxQ = 14) => {
    let s = shuffle(subpool);
    if (selectedTopics.length > 1) {
      const buckets = new Map(selectedTopics.map((tid) => [tid, []]));
      for (const q of s) {
        const et = effTopic(q);
        if (buckets.has(et)) buckets.get(et).push(q);
      }
      const rr = [];
      let moved = true;
      while (moved) {
        moved = false;
        for (const tid of selectedTopics) {
          const b = buckets.get(tid);
          if (b.length) { rr.push(b.shift()); moved = true; }
        }
      }
      s = rr;
    }
    const minQ = Math.min(4, s.length);
    const chosen = [];
    let tot = 0;
    for (const q of s) {
      if (chosen.length >= maxQ || tot >= goal - 3) break;
      const m = Number(q.marks || 8);
      if (tot + m <= goal + 6 || chosen.length < minQ) {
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
    const base = bank.filter((q) => q.track === paperType);
    if (board.toLowerCase() === 'aqa' && aqaCross) {
      pool = base.filter((q) => q.aqa_spec_compatible !== false && matchModule(q) && matchTopics(q));
      note = paperType === 'alevel_fm'
        ? 'AQA + AQA-spec compatible Further Maths questions across boards.'
        : 'AQA + AQA-spec compatible questions across boards.';
    } else {
      pool = base.filter((q) => matchBoard(q) && matchModule(q) && matchTopics(q));
    }
    chosen = pickByMarks(pool, targetMarks, numQuestions || 14);
    title = `${paperType === 'alevel_fm' ? 'A-Level Further Mathematics' : 'A-Level Mathematics'} (${board})`;
  } else if (paperType === 'step') {
    const stepTier = (q) => {
      const hasTex = Boolean((q.latex_question || '').trim());
      const txt = q.latex_question || q.plain_text || '';
      const needsDiag = /\b(diagram|figure|sketch)\b/i.test(txt) && !(q.diagram_images?.length);
      return (hasTex && !needsDiag && !q.needs_crop_review) ? 0 : (hasTex ? 1 : 2);
    };
    const pickDistinctStep = (subpool, wantN, progressive = false) => {
      const subL = shuffle(subpool).sort((a, b) => stepTier(a) - stepTier(b));
      const picked = [];
      const usedIds = new Set();
      const seenT = new Set();
      for (const q of subL) {
        if (picked.length >= wantN) break;
        if (!seenT.has(q.topic)) { picked.push(q); usedIds.add(q.id); seenT.add(q.topic); }
      }
      for (const q of subL) {
        if (picked.length >= wantN) break;
        if (!usedIds.has(q.id)) { picked.push(q); usedIds.add(q.id); }
      }
      if (progressive) picked.sort((a, b) => (a.difficulty || 3) - (b.difficulty || 3) || (a.question_number || 4) - (b.question_number || 4));
      return picked;
    };

    const count = numQuestions || 12;
    pool = bank.filter((q) => q.track === 'step' && !q.id.startsWith('step_found_') && matchModule(q));
    if (stepLevelsSet.size > 0) {
      pool = pool.filter((q) => stepLevelsSet.has(stepLvlOf(q)));
    } else if (stepLevel === 'Accessible') {
      const acc = pool.filter((q) => q.alevel_paper_suitable || (q.difficulty || 3) <= 2);
      if (acc.length) pool = acc;
    }
    if (topicSet.size > 0) {
      const prim = pool.filter((q) => topicSet.has(q.topic));
      const sec = pool.filter((q) => !topicSet.has(q.topic) && matchTopics(q, true));
      pool = prim.length < count ? [...prim, ...sec] : prim;
    }
    if (!topicSet.size && (!module || module === 'All')) {
      const pure = pool.filter((q) => q.module === 'Pure');
      const mech = pool.filter((q) => q.module === 'Mechanics');
      const stat = pool.filter((q) => (q.module || '').includes('Stat') || (q.module || '').includes('Prob'));
      if (count === 12 && pure.length >= 8 && mech.length >= 2 && stat.length >= 2) {
        chosen = [...pickDistinctStep(pure, 8, true), ...pickDistinctStep(mech, 2), ...pickDistinctStep(stat, 2)];
      } else if (count >= 6 && pure.length >= 4 && mech.length >= 1 && stat.length >= 1) {
        const np = Math.max(1, Math.round((count * 2) / 3));
        const rem = count - np;
        const nm = Math.floor(rem / 2);
        const ns = rem - nm;
        chosen = [...pickDistinctStep(pure, np, true), ...pickDistinctStep(mech, nm), ...pickDistinctStep(stat, ns)];
      } else {
        chosen = pickDistinctStep(pool, count, true);
      }
    } else {
      const ord = shuffle(pool).sort((a, b) => stepTier(a) - stepTier(b));
      chosen = pickRoundRobinByTopics(ord, count, true);
    }
    if (chosen.length >= 2) {
      const stepSecRank = (q) => {
        const m = String(q.module || 'Pure').toLowerCase();
        if (m.includes('mech')) return 1;
        if (m.includes('stat') || m.includes('prob')) return 2;
        return 0;
      };
      const modsInChosen = new Set(chosen.map(stepSecRank));
      if (chosen.length >= 6 || modsInChosen.size > 1) {
        chosen = chosen
          .map((q, idx) => ({ q, idx }))
          .sort((a, b) => stepSecRank(a.q) - stepSecRank(b.q) || a.idx - b.idx)
          .map((x) => x.q);
      }
    }
    title = `${resolvedStepLevel && resolvedStepLevel !== 'Any' ? resolvedStepLevel : 'STEP'} Custom Paper`;
    dur = chosen.length >= 8 ? '3 hours' : `${Math.max(45, chosen.length * 25)} mins`;
  } else if (paperType === 'aea') {
    pool = bank.filter((q) => q.track === 'aea' && matchTopics(q));
    chosen = pickRoundRobinByTopics(shuffle(pool), numQuestions || 7, false);
    title = 'Advanced Extension Award (AEA)';
    dur = '3 hours';
  } else if (paperType === 'interview') {
    const itype = opts.interview_type || '';
    const count = numQuestions || 5;
    pool = bank.filter((q) => q.track === 'interview' && matchBoard(q) && matchModule(q) && (!itype || q.interview_type === itype));
    if (topicSet.size > 0) {
      const prim = pool.filter((q) => topicSet.has(q.topic));
      const sec = pool.filter((q) => !topicSet.has(q.topic) && matchTopics(q, true));
      pool = prim.length < count ? [...prim, ...sec] : prim;
    }
    const ord = shuffle(pool).sort((a, b) => ((a.latex_solution || a.solution_crops?.length) ? 0 : 1) - ((b.latex_solution || b.solution_crops?.length) ? 0 : 1));
    chosen = pickRoundRobinByTopics(ord, count, true);
    title = 'Oxbridge Interview Sheet';
    dur = `${Math.max(25, chosen.length * 10)} mins`;
  } else {
    const validSrcs = ['alevel_maths', 'alevel_fm', 'step', 'aea', 'interview', 'cambridge_ia'];
    const rawSrcs = Array.isArray(opts.mix_sources) ? opts.mix_sources : (typeof opts.mix_sources === 'string' && opts.mix_sources ? [opts.mix_sources] : []);
    const mixSrcs = rawSrcs.filter((s) => validSrcs.includes(s));
    const srcs = mixSrcs.length ? mixSrcs : ['alevel_maths', 'alevel_fm', 'step'];
    const poolsBySrc = new Map();
    for (const src of srcs) {
      let p = [];
      if (src === 'alevel_maths' || src === 'alevel_fm') {
        const base = bank.filter((q) => q.track === src);
        p = (board.toLowerCase() === 'aqa' && aqaCross)
          ? base.filter((q) => q.aqa_spec_compatible !== false && matchModule(q) && matchTopics(q))
          : base.filter((q) => matchBoard(q) && matchModule(q) && matchTopics(q));
      } else if (src === 'step') {
        let baseS = bank.filter((q) => q.track === 'step' && !q.id.startsWith('step_found_') && matchModule(q));
        if (stepLevelsSet.size > 0) baseS = baseS.filter((q) => stepLevelsSet.has(stepLvlOf(q)));
        else if (stepLevel === 'Accessible') baseS = baseS.filter((q) => q.alevel_paper_suitable || (q.difficulty || 3) <= 2);
        if (topicSet.size > 0) {
          const prim = baseS.filter((q) => topicSet.has(q.topic));
          const sec = baseS.filter((q) => !topicSet.has(q.topic) && matchTopics(q, true));
          p = prim.length ? prim : sec;
        } else p = baseS;
      } else if (src === 'aea') {
        p = bank.filter((q) => q.track === 'aea' && matchModule(q) && matchTopics(q));
        if (board.toLowerCase() === 'aqa' && aqaCross) p = p.filter((q) => q.aqa_spec_compatible);
      } else {
        const baseO = bank.filter((q) => q.track === src && matchModule(q));
        if (topicSet.size > 0) {
          const prim = baseO.filter((q) => topicSet.has(q.topic));
          const sec = baseO.filter((q) => !topicSet.has(q.topic) && matchTopics(q, true));
          p = prim.length ? prim : sec;
        } else p = baseO;
      }
      if (p.length) poolsBySrc.set(src, p);
    }
    const activeSrcs = Array.from(poolsBySrc.keys());
    const seenIds = new Set();
    if (activeSrcs.length) {
      const perGoal = Math.max(12, Math.floor(targetMarks / activeSrcs.length));
      for (const src of activeSrcs) {
        const sp = poolsBySrc.get(src).filter((q) => !seenIds.has(q.id));
        const maxForSrc = (src === 'alevel_maths' || src === 'alevel_fm') ? 4 : 3;
        for (const it of pickByMarks(sp, perGoal, maxForSrc)) {
          if (!seenIds.has(it.id)) { chosen.push(it); seenIds.add(it.id); }
        }
      }
      const curM = chosen.reduce((a, q) => a + Number(q.marks || 12), 0);
      const rem = activeSrcs.flatMap((src) => poolsBySrc.get(src)).filter((q) => !seenIds.has(q.id));
      if (curM < targetMarks - 6 && rem.length) {
        for (const it of pickByMarks(rem, targetMarks - curM, Math.max(1, 14 - chosen.length))) {
          if (!seenIds.has(it.id)) { chosen.push(it); seenIds.add(it.id); }
        }
      }
    }
    title = `Custom Mixed Paper (${srcs.join(' + ')})`;
    dur = targetMarks >= 80 ? '2 hours' : '1 hour 15 mins';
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
    step_level: resolvedStepLevel,
    note,
  };
}

function _escH(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function _printMdToHtml(text, aqaMarks = false) {
  if (!text) return '';
  const stash = [];
  let s = String(text).replace(/\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|(?<!\\)\$(?!\$)(?:\\.|[^$\\])+\$/g, (m) => {
    stash.push(m);
    return `@@M${stash.length - 1}@@`;
  });
  const imgs = [];
  s = s.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_, alt, url) => {
    imgs.push(`<div class="diag"><img src="${_escH(rewriteApiAssetPath(url.trim()))}" alt="${_escH(alt)}"/></div>`);
    return `\n\n@@IMG${imgs.length - 1}@@\n\n`;
  });
  s = _escH(s)
    .replace(/\*\((\d+)\s*marks?\)\*|\*\*\[(\d+)\s*marks?\]\*\*|\[(\d+)\s*marks?\]/gi, (_, a, b, c) => {
      const n = a || b || c;
      return `<span class="mk">[${n} mark${n === '1' ? '' : 's'}]</span>`;
    })
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>');
  let out = s.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean)
    .map((p) => (p.startsWith('@@IMG') ? p : `<p>${p.replace(/\n/g, '<br>')}</p>`)).join('');
  imgs.forEach((h, i) => { out = out.replace(`@@IMG${i}@@`, () => h); });
  stash.forEach((m, i) => { out = out.replace(`@@M${i}@@`, () => _escH(m)); });
  return out;
}

function _displayDate(dstr) {
  try {
    const d = new Date(`${(dstr || todayStr()).slice(0, 10)}T12:00:00`);
    return d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  } catch (_) { return dstr || ''; }
}

function _scanUrl(rel) {
  const r = String(rel || '').replace(/^\/+/, '');
  if (r.startsWith('diagrams/')) return rewriteApiAssetPath(`/api/diagrams/${r.slice(9)}`);
  return rewriteApiAssetPath(`/api/crops/${r.replace(/^crops\//, '')}`);
}

function _inferPaperType(questions, given) {
  if (given) return given;
  const tr = new Set(questions.map((q) => q.track));
  if (tr.size === 1 && tr.has('interview')) return 'interview';
  if ([...tr].every((t) => ['step', 'aea', 'cambridge_ia', 'interview'].includes(t))) return 'step';
  if (tr.size === 1 && tr.has('alevel_fm')) return 'alevel_fm';
  if (tr.size === 1 && tr.has('alevel_maths')) return 'alevel_maths';
  return 'mixed_all';
}

function buildPrintablePaperHtml(questions, meta = {}) {
  const ptype = _inferPaperType(questions, meta.paper_type);
  const isAqa = ['alevel_maths', 'alevel_fm', 'mixed_all'].includes(ptype);
  const setName = (meta.set_name || 'Set A').trim() || 'Set A';
  const dateTxt = _displayDate(meta.paper_date);
  const title = meta.title || 'kmaths Practice Paper';
  const dur = meta.duration_label || (isAqa ? '2 hours' : '3 hours');
  const working = meta.working_space !== undefined ? Boolean(meta.working_space) : isAqa;
  const totalMarks = questions.reduce((a, q) => a + Number(q.marks || (isAqa ? 8 : 20)), 0);
  const solHtml = meta.include_solutions ? `
    <div class="pb"></div>
    <h2 class="solh">Worked Solutions — ${_escH(setName)}</h2>
    ${questions.map((q, i) => `<div class="sol"><div class="solq"><strong>${i + 1}.</strong> ${_escH(q.title || '')}</div>${_printMdToHtml(q.latex_solution || 'See official mark scheme.')}</div>`).join('')}
  ` : '';

  let css;
  let cover;
  let body;

  if (isAqa) {
    const lv = ptype === 'mixed_all' ? 'kmaths' : 'A-level';
    const subj = ptype === 'alevel_fm' ? 'FURTHER MATHEMATICS' : (ptype === 'mixed_all' ? 'MATHEMATICS &amp; STEP' : 'MATHEMATICS');
    const code = ptype === 'alevel_fm' ? '7367' : (ptype === 'mixed_all' ? 'KM-MIX' : '7357');
    const examRows = questions.map((_, i) => `<tr><td>${i + 1}</td><td class="sh"></td></tr>`).join('');
    cover = `
      <section class="cover">
        <div class="brand"><span class="logo">kmaths</span><span class="bp">kmaths PAPERS</span></div>
        <div class="cand">
          <div>Please write clearly in block capitals.</div>
          <div class="row">Centre number ${'<span class="bx"></span>'.repeat(5)} &nbsp;&nbsp; Candidate number ${'<span class="bx"></span>'.repeat(4)}</div>
          <div class="row">Surname <span class="ln"></span></div>
          <div class="row">Forename(s) <span class="ln"></span></div>
          <div class="row">Candidate signature <span class="ln"></span></div>
        </div>
        <div class="lvl">${lv}</div>
        <div class="subj">${subj}</div>
        <div class="ttl">${_escH(title)} • ${_escH(setName)}</div>
        <div class="thick"></div>
        <div class="dline"><span>${_escH(dateTxt)}</span><strong>${_escH(setName)}</strong><span>Time allowed: ${_escH(dur)}</span></div>
        <div class="cgrid">
          <div class="instr">
            <b>Materials</b><br>For this paper you must have:
            <ul><li>The AQA/kmaths formulae and statistical tables booklet.</li><li>You should have a scientific or graphical calculator that meets the requirements of the specification.</li></ul>
            <b>Instructions</b>
            <ul><li>Use black ink or black ball-point pen. Pencil should only be used for drawing.</li><li>Fill in the boxes at the top of this page.</li><li>Answer <b>all</b> questions.</li><li>You must answer each question in the space provided for that question.</li><li>Do <b>not</b> write outside the box around each page.</li><li>Show all necessary working; otherwise marks for method may be lost.</li><li>Do all rough work in this book. Cross through any work that you do not want to be marked.</li></ul>
            <b>Information</b>
            <ul><li>The marks for questions are shown in brackets.</li><li>The maximum mark for this paper is <b>${totalMarks}</b>.</li></ul>
            <b>Advice</b>
            <ul><li>Unless stated otherwise, you may quote formulae, without proof, from the booklet.</li><li>You do not necessarily need to use all the space provided.</li></ul>
          </div>
          <table class="ex"><tr><th colspan="2">For Examiner's Use</th></tr><tr><th>Question</th><th>Mark</th></tr>${examRows}<tr><td><b>TOTAL</b></td><td class="sh"></td></tr></table>
        </div>
        <div class="cfoot"><span class="bar"></span><span>kmaths/${code}</span><span class="code">${code}</span></div>
      </section>`;
    body = `<div class="allq">Answer <b>all</b> questions in the spaces provided.</div><hr class="thin">` + questions.map((q, i) => {
      const n = Number(q.marks || 8);
      const scans = (q.full_scan_images && q.full_scan_images.length) ? q.full_scan_images : [];
      const useCrop = !scans.length && q.crop_images?.length && (Boolean(q.pdf_scan_only) || !q.latex_question);
      const list = scans.length ? scans : (useCrop ? q.crop_images : []);
      let content;
      if (list.length) {
        content = list.map((r) => `<img class="qimg" src="${_escH(_scanUrl(r))}"/>`).join('');
        const hasMk = ['mathsdb_real_paper', 'oxfordaqa_ial', 'oxfordaqa_ial_maths', 'aqa_specimen_paper'].includes(q.source) || /\bmarks?\b/i.test((q.plain_text || '').slice(-60));
        if (!hasMk) content += `<div class="mkr">[${n} mark${n === 1 ? '' : 's'}]</div>`;
      } else {
        let src = q.latex_question || q.plain_text || '';
        if (q.diagram_images?.length && !src.includes('data/diagrams/') && !src.includes('/api/diagrams/')) {
          src += '\n\n' + q.diagram_images.map((d) => `![Diagram](/api/diagrams/${String(d).replace(/^diagrams\//, '')})`).join('\n\n');
        }
        content = _printMdToHtml(src, true);
        if (!/marks?\]<\/span>\s*(<\/p>)?\s*$/.test(content)) content += `<div class="mkr">[${n} mark${n === 1 ? '' : 's'}]</div>`;
      }
      const lines = working ? `<div class="wk">${'<div class="wl"></div>'.repeat(Math.min(90, Number(q.answer_lines) || Math.max(12, Math.round(n * 4.5) + 4)))}</div>` : '<div style="height:10mm"></div>';
      return `<div class="q"><div class="qn">${i + 1}</div><div class="qb">${content}</div></div>${lines}`;
    }).join('') + '<div class="endq">END OF QUESTIONS</div>';
    css = `
      @page{size:A4;margin:22mm 30mm 26mm 18mm}
      body{font-family:Helvetica,Arial,sans-serif;font-size:11pt;color:#000;margin:0}
      .katex{font-size:1.05em}
      .cover{background:#fff;position:relative;z-index:5;min-height:250mm;page-break-after:always;display:flex;flex-direction:column}
      .brand{display:flex;justify-content:space-between;align-items:center}.logo{font-size:25pt;font-weight:700}.bp{font-size:8pt;font-weight:700}
      .cand{border:0.6pt solid #000;border-radius:3mm;padding:3mm 5mm;margin-top:3mm;font-size:9.5pt}
      .cand .row{margin-top:3mm;display:flex;align-items:center;gap:1mm}.bx{display:inline-block;width:6mm;height:6mm;border:0.5pt solid #000}
      .ln{flex:1;border-bottom:0.45pt solid #000;margin-left:3mm;height:4mm}
      .lvl{font-size:17pt;margin-top:4mm}.subj{font-size:20pt;font-weight:700}.ttl{font-size:11.5pt;margin-top:1mm}
      .thick{border-top:2pt solid #000;margin:3mm 0 1mm}.dline{display:flex;justify-content:space-between;font-size:10.5pt}
      .cgrid{display:flex;gap:6mm;margin-top:4mm;font-size:9pt}.instr{flex:1}.instr ul{margin:1mm 0 2mm;padding-left:4.5mm}
      table.ex{border-collapse:collapse;font-size:8pt;align-self:flex-start}table.ex td,table.ex th{border:0.5pt solid #000;padding:1.2mm 2.5mm;text-align:center}
      table.ex th{background:#e6e6e6}td.sh{background:#f0f0f0;width:16mm}
      .cfoot{margin-top:auto;border-top:0.6pt solid #000;padding-top:2mm;display:flex;justify-content:space-between;align-items:center;font-size:8pt}
      .cfoot .bar{width:34mm;height:7mm;background:repeating-linear-gradient(90deg,#000 0 1.2mm,#fff 1.2mm 2mm,#000 2mm 2.5mm,#fff 2.5mm 3.6mm)}.cfoot .code{font-size:20pt;font-weight:700}
      .allq{text-align:center;margin:2mm 0}.thin{border:0;border-top:0.45pt solid #000;margin:1mm 0 5mm}
      .q{display:flex;gap:2mm;break-inside:avoid;page-break-inside:avoid;margin-top:4mm}.qn{width:7mm;font-weight:700;flex:none}.qb{flex:1;min-width:0}
      .qb p{margin:0 0 4pt;line-height:1.45}.qimg{display:block;max-width:98%;max-height:170mm;margin:0 0 2mm}
      .mk,.mkr{font-weight:700;float:right;clear:both}.mkr{display:block;text-align:right;float:none}
      .diag{text-align:center;margin:3mm 0}.diag img{max-width:85%;max-height:90mm}
      .wk{margin:2mm 0 8mm}.wl{height:8mm;border-bottom:0.38pt solid #8c8c8c}
      .endq{text-align:center;font-weight:700;margin-top:8mm}
      .frame,.dnw,.turn{display:none}
      @media print{
        .frame{display:block;position:fixed;top:0;bottom:0;left:-3mm;right:-3mm;border:0.5pt solid #222;z-index:1}
        .dnw{display:block;position:fixed;top:-4mm;right:-28mm;width:20mm;font-size:7pt;font-style:italic;z-index:1}
        .turn{display:block;position:fixed;bottom:-12mm;right:-3mm;font-size:9pt;font-weight:700;z-index:1}
      }
      .pb{page-break-before:always}.solh{font-size:14pt}.sol{margin-bottom:6mm;break-inside:avoid}.solq{margin-bottom:2mm}
      @media screen{body{max-width:180mm;margin:12px auto;padding:0 12px}.cover{border-bottom:1px dashed #bbb;margin-bottom:10mm;padding-bottom:6mm}}
    `;
    body = `<div class="frame"></div><div class="dnw">Do not write<br>outside the<br>box</div><div class="turn">Turn over ▶</div>` + body;
  } else {
    let code;
    let h1;
    let h2;
    let extra;
    const lvl = meta.step_level || '';
    if (ptype === 'aea') { code = 'KM-9801'; h1 = 'ADVANCED EXTENSION AWARD'; h2 = 'MATHEMATICS'; extra = 'Mathematical Formulae and Statistical Tables'; }
    else if (ptype === 'interview') { code = 'OXB-INT'; h1 = 'OXBRIDGE MATHEMATICS INTERVIEW'; h2 = 'PAST INTERVIEW &amp; PRACTICE PROBLEMS'; extra = 'Plain Working Paper (No Calculator)'; }
    else {
      const cm = { 'STEP 1': '9465', 'STEP 2': '9470', 'STEP 3': '9475' };
      code = cm[lvl] || '9465/9470/9475'; h1 = 'SIXTH TERM EXAMINATION PAPERS';
      h2 = cm[lvl] ? lvl.toUpperCase().replace('STEP ', 'MATHEMATICS ') : 'MATHEMATICS'; extra = 'Answer Booklet';
    }
    const rank = (q) => { const m = (q.module || 'Pure').toLowerCase(); return m.includes('mech') ? 1 : ((m.includes('stat') || m.includes('prob')) ? 2 : 0); };
    const secNames = ['Section A:&nbsp;&nbsp; Pure Mathematics', 'Section B:&nbsp;&nbsp; Mechanics', 'Section C:&nbsp;&nbsp; Probability and Statistics'];
    const mods = new Set(questions.map(rank));
    const showSec = mods.size > 1 || (ptype === 'step' && questions.length >= 6);
    const ordered = showSec ? questions.slice().sort((a, b) => rank(a) - rank(b) || (a.year || 0) - (b.year || 0) || (a.question_number || 0) - (b.question_number || 0)) : questions;
    const note = ptype === 'step' && ordered.length >= 8 ? 'All questions carry equal weight (20 marks). Your best six answers will be counted.' : `This custom selection contains ${ordered.length} question(s).`;
    cover = `
      <section class="cover">
        <div class="top"><div><div class="h1">${h1}</div><div class="h2">${h2}</div><div class="h3">${_escH(dateTxt)}</div></div>
        <div class="r"><div class="h1">${code}</div><div class="h3">${_escH(setName)}</div><div>Time: ${_escH(dur)}</div></div></div>
        <div class="sf" style="margin-top:10mm">Additional Materials: ${extra}</div>
        <hr><div class="sf"><b>INSTRUCTIONS TO CANDIDATES</b><br>Please read this page carefully, but do not open this question paper until you are ready to begin.
        <ul><li>Write your solutions clearly on working paper or inside an Answer Booklet.</li><li>Calculators are <b>not</b> permitted in STEP examinations.</li><li>Formulae booklets are <b>not</b> permitted.</li><li>All working must be shown clearly.</li></ul>
        <b>INFORMATION FOR CANDIDATES</b><ul><li>${_escH(note)}</li>${meta.subtitle ? `<li>${_escH(meta.subtitle)}</li>` : ''}<li>Candidates are reminded that extra credit is given for complete answers and that little credit is given for isolated fragments.</li></ul></div><hr>
        <div class="sf cft">© kmaths Papers • ${_escH(title)}</div>
      </section>`;
    let last = null;
    body = ordered.map((q, i) => {
      let sec = '';
      if (showSec && rank(q) !== last) { sec = `<div class="sec">${secNames[rank(q)]}</div>`; last = rank(q); }
      const useImg = (q.render_mode === 'image' || !q.latex_question) && q.crop_images?.length;
      let content;
      if (useImg) content = `<img class="qimg" src="${_escH(_scanUrl(q.crop_images[0]))}"/>`;
      else {
        let src = q.latex_question || q.plain_text || '';
        if (q.diagram_images?.length && !src.includes('data/diagrams/') && !src.includes('/api/diagrams/')) {
          src += '\n\n' + q.diagram_images.map((d) => `![Diagram](/api/diagrams/${String(d).replace(/^diagrams\//, '')})`).join('\n\n');
        }
        content = _printMdToHtml(src, false);
      }
      return `${sec}<div class="q"><div class="qn">${i + 1}</div><div class="qb">${content}</div></div><div style="height:${working ? '45mm' : '11.5mm'}"></div>`;
    }).join('');
    css = `
      @font-face{font-family:'KaTeX_Main';font-style:normal;font-weight:400;src:url('${BASE_URL}static/vendor/katex/fonts/KaTeX_Main-Regular.woff2') format('woff2');font-display:block;}
      @font-face{font-family:'KaTeX_Main';font-style:normal;font-weight:700;src:url('${BASE_URL}static/vendor/katex/fonts/KaTeX_Main-Bold.woff2') format('woff2');font-display:block;}
      @font-face{font-family:'KaTeX_Main';font-style:italic;font-weight:400;src:url('${BASE_URL}static/vendor/katex/fonts/KaTeX_Main-Italic.woff2') format('woff2');font-display:block;}
      @font-face{font-family:'KaTeX_Main';font-style:italic;font-weight:700;src:url('${BASE_URL}static/vendor/katex/fonts/KaTeX_Main-BoldItalic.woff2') format('woff2');font-display:block;}
      @page{size:A4;margin:24mm 25mm 23mm 20mm}
      body{font-family:'KaTeX_Main',serif;font-size:10.95pt;line-height:1.242;color:#000;margin:0}
      .sf,.top{font-family:Helvetica,Arial,sans-serif}
      .cover{page-break-after:always;min-height:240mm;display:flex;flex-direction:column}
      .top{display:flex;justify-content:space-between}.top .r{text-align:right}.h1{font-size:13pt;font-weight:700;margin-bottom:5pt}.h2{font-size:16pt;font-weight:700;margin-bottom:5pt}.h3{font-weight:700;margin-bottom:5pt}
      hr{border:0;border-top:0.6pt solid #000;margin:8mm 0 4mm}.sf ul{padding-left:6mm}.sf li{margin:3pt 0}.cft{margin-top:auto;font-size:9pt}
      .sec{font-weight:700;font-size:13pt;margin:4mm 0 5mm 10.5mm;break-after:avoid}
      .q{display:flex;gap:2mm;break-inside:avoid;page-break-inside:avoid}.qn{width:8.5mm;font-weight:700;flex:none}.qb{flex:1;min-width:0}
      .qb p{margin:0 0 5pt;line-height:1.5;text-align:justify}.qimg{display:block;max-width:98%;max-height:190mm}
      .diag{text-align:center;margin:3mm 0}.diag img{max-width:85%;max-height:90mm}.mk{float:right}
      .pb{page-break-before:always}.solh{font-size:14pt}.sol{margin-bottom:6mm;break-inside:avoid}.solq{margin-bottom:2mm}
      @media screen{body{max-width:180mm;margin:12px auto;padding:0 12px}.cover{border-bottom:1px dashed #bbb;margin-bottom:10mm;padding-bottom:6mm}}
    `;
  }

  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>kmaths Papers — ${_escH(title)} (${_escH(setName)})</title>
    <link rel="stylesheet" href="${BASE_URL}static/vendor/katex/katex.min.css"/>
    <script src="${BASE_URL}static/vendor/katex/katex.min.js"></script>
    <script src="${BASE_URL}static/vendor/katex/contrib/auto-render.min.js"></script>
    <style>${css}</style></head><body>${cover}${body}${solHtml}
    <script>window.addEventListener('load',function(){try{renderMathInElement(document.body,{delimiters:[{left:'$$',right:'$$',display:true},{left:'\\\\[',right:'\\\\]',display:true},{left:'$',right:'$',display:false},{left:'\\\\(',right:'\\\\)',display:false}],throwOnError:false});}catch(e){}});</script>
    </body></html>`;
}

function openOfflinePrintablePaper(questions, meta = {}) {
  const docHtml = buildPrintablePaperHtml(questions, meta);
  document.getElementById('kmaths-print-overlay')?.remove();
  const ov = document.createElement('div');
  ov.id = 'kmaths-print-overlay';
  ov.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(15,23,42,0.6);display:flex;flex-direction:column;';
  ov.innerHTML = `
    <div style="display:flex;gap:10px;align-items:center;padding:10px 14px;background:#111827;color:#fff;font:600 14px -apple-system,sans-serif;">
      <span style="flex:1;">kmaths Papers — ${_escH(meta.title || 'Printable Paper')}</span>
      <button id="kp-print" style="padding:8px 14px;background:#2563eb;color:#fff;border:0;border-radius:7px;font-weight:600;cursor:pointer;">🖨️ Print / Save as PDF</button>
      <button id="kp-close" style="padding:8px 14px;background:#374151;color:#fff;border:0;border-radius:7px;cursor:pointer;">✕ Close</button>
    </div>
    <iframe id="kp-frame" style="flex:1;border:0;background:#fff;width:100%;"></iframe>`;
  document.body.appendChild(ov);
  const fr = ov.querySelector('#kp-frame');
  fr.srcdoc = docHtml;
  ov.querySelector('#kp-close').addEventListener('click', () => ov.remove());
  ov.querySelector('#kp-print').addEventListener('click', () => {
    try { fr.contentWindow.focus(); fr.contentWindow.print(); } catch (_) {
      const w = window.open('', '_blank');
      if (w) { w.document.open(); w.document.write(docHtml); w.document.close(); }
    }
  });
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

function getBackendSessionToken() {
  try { return localStorage.getItem(LS_BACKEND_TOKEN_KEY) || ''; } catch (_) { return ''; }
}

function setBackendSessionToken(tok) {
  try {
    if (tok) localStorage.setItem(LS_BACKEND_TOKEN_KEY, tok);
    else localStorage.removeItem(LS_BACKEND_TOKEN_KEY);
  } catch (_) {}
}

function findLocalAccountByUsername(username) {
  const uname = normalizeUsernameLocal(username);
  if (!uname) return null;
  let found = mem.accounts.find((a) => a.username === uname);
  if (!found && uname === 'owner') found = mem.accounts.find((a) => a.is_owner || a.id === 'owner');
  return found || null;
}

async function saveAccountsListToIdb() {
  await idbSet('meta', IDB_ACCOUNTS_KEY, mem.accounts);
}

async function switchActiveLocalAccount(accountObj) {
  const next = accountObj ? toPublicAccount(accountObj) : guestAccountObj();
  mem.activeAccount = next;
  try { localStorage.setItem(LS_SESSION_KEY, next.id); } catch (_) {}
  await idbSet('meta', 'active_session_v1', next.id).catch(() => {});
  await loadUserTablesFromIdb(next.id);
  await restoreCloudCredsFromIdb(next.id);
  mem.dataRev += 1;
  mem.boardRev += 1;
}

async function initAccountsAndMigrate() {
  let pendingOwnerPair = null;
  let pendingAcctPair = null;
  try {
    const h = window.location.hash || '';
    if (h.includes('kmaths_pair=')) {
      pendingOwnerPair = decodePairPayload(h);
      history.replaceState(null, '', window.location.pathname + window.location.search);
    } else if (h.includes('kmaths_acct_sync=')) {
      pendingAcctPair = decodePairPayload(h, 'kmaths_acct_sync=');
      history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  } catch (_) {}

  let storedAccounts = await idbGet('meta', IDB_ACCOUNTS_KEY).catch(() => null);
  if (!Array.isArray(storedAccounts)) {
    // First upgrade check: migrate pre-existing logs/creds into isolated Owner vault and remove legacy keys
    const legacyTables = await idbGet('user', 'tables').catch(() => null);
    let legacyCreds = null;
    try {
      const raw = localStorage.getItem(LS_CLOUD_KEY);
      if (raw) legacyCreds = JSON.parse(raw);
    } catch (_) {}
    if (!legacyCreds) {
      legacyCreds = await idbGet('meta', 'cloud_creds').catch(() => null);
    }
    const legacyDirty = Boolean(await idbGet('user', 'outbox_dirty').catch(() => false));
    const hasLegacyProgress = Boolean(
      pendingOwnerPair
      || legacyCreds?.gist_id
      || (legacyTables && (
        (legacyTables.attempts || []).length
        || (legacyTables.question_notes || []).length
        || (legacyTables.flashcards || []).length
        || (legacyTables.timed_exams || []).length
        || (legacyTables.wrong_queue || []).length
      )),
    );

    if (hasLegacyProgress) {
      const ownerName = legacyCreds?.owner || pendingOwnerPair?.owner || 'Kelvin';
      const ownerUname = normalizeUsernameLocal(ownerName) || 'kelvin';
      const ownerAcct = {
        id: 'owner',
        username: ownerUname,
        display_name: ownerName,
        password_hash: '',
        password_salt: '',
        is_owner: true,
        avatar_color: '#1e3a5f',
        created_at: nowIso(),
      };
      storedAccounts = [ownerAcct];
      await idbSet('user', 'tables::owner', legacyTables || emptyTables());
      await idbSet('user', 'outbox_dirty::owner', legacyDirty);
      if (legacyCreds?.gist_id && legacyCreds?.token) {
        saveCloudCreds(legacyCreds, 'owner');
      }
      try { localStorage.setItem(LS_SESSION_KEY, 'owner'); } catch (_) {}
    } else {
      storedAccounts = [];
      try { localStorage.setItem(LS_SESSION_KEY, 'guest'); } catch (_) {}
    }
    // Always wipe un-namespaced legacy keys so Guests/other users can never inherit them
    await idbSet('user', 'tables', null).catch(() => {});
    await idbSet('user', 'outbox_dirty', false).catch(() => {});
    await idbSet('meta', 'cloud_creds', null).catch(() => {});
    try { localStorage.removeItem(LS_CLOUD_KEY); } catch (_) {}
    await idbSet('meta', IDB_ACCOUNTS_KEY, storedAccounts);
  }

  mem.accounts = storedAccounts;

  if (pendingOwnerPair) {
    let owner = mem.accounts.find((a) => a.id === 'owner' || a.is_owner);
    if (!owner) {
      const ownerName = pendingOwnerPair.owner || 'Kelvin';
      owner = {
        id: 'owner',
        username: normalizeUsernameLocal(ownerName) || 'kelvin',
        display_name: ownerName,
        password_hash: '',
        password_salt: '',
        is_owner: true,
        avatar_color: '#1e3a5f',
        created_at: nowIso(),
      };
      mem.accounts.unshift(owner);
      await saveAccountsListToIdb();
    }
    saveCloudCreds({ ...pendingOwnerPair, gist_file: CLOUD_GIST_FILE }, owner.id);
    try { localStorage.setItem(LS_SESSION_KEY, owner.id); } catch (_) {}
  } else if (pendingAcctPair) {
    const uname = normalizeUsernameLocal(pendingAcctPair.username || pendingAcctPair.owner || 'user') || 'user';
    let target = findLocalAccountByUsername(uname);
    if (!target) {
      target = {
        id: `usr_${randomHex(6)}`,
        username: uname,
        display_name: pendingAcctPair.display_name || (uname.charAt(0).toUpperCase() + uname.slice(1)),
        password_hash: '',
        password_salt: '',
        is_owner: false,
        avatar_color: AVATAR_PALETTE[mem.accounts.length % AVATAR_PALETTE.length],
        created_at: nowIso(),
      };
      mem.accounts.push(target);
      await saveAccountsListToIdb();
    }
    saveCloudCreds(
      {
        gist_id: pendingAcctPair.gist_id,
        token: pendingAcctPair.token,
        owner: pendingAcctPair.owner || uname,
        gist_file: pendingAcctPair.gist_file || `kmaths_sync_state_${uname}.json`,
      },
      target.id,
    );
    try { localStorage.setItem(LS_SESSION_KEY, target.id); } catch (_) {}
  }

  const savedUid = (localStorage.getItem(LS_SESSION_KEY) || (await idbGet('meta', 'active_session_v1').catch(() => '')) || 'guest').trim();
  const active = savedUid && savedUid !== 'guest' ? mem.accounts.find((a) => a.id === savedUid) : null;
  mem.activeAccount = active ? toPublicAccount(active) : guestAccountObj();
  await loadUserTablesFromIdb(mem.activeAccount.id);
  await restoreCloudCredsFromIdb(mem.activeAccount.id);
}

function recordAttemptLocal(body) {
  const qid = body.question_id;
  const q = mem.qMap?.get(qid);
  if (!q) return { error: `Unknown question_id: ${qid}` };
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
    id: Date.now() + Math.floor(Math.random() * 1000),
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
  const equivIds = getEquivIdsLocal(qid);
  const equivSet = new Set(equivIds);
  const tstr = todayStr();
  for (const d of mem.tables.daily_sets) {
    if (d.date_str === tstr && equivSet.has(d.question_id)) d.status = 'done';
  }
  let wqAction = 'none';
  let targetSun = null;
  if (outcome === 'wrong' || (outcome === 'partial' && (maxMarks ? marksAwarded / maxMarks : 0) < 0.5)) {
    targetSun = sundayIn4WeeksStr();
    const ex = mem.tables.wrong_queue.find((w) => equivSet.has(w.question_id) && w.status === 'active')
      || mem.tables.wrong_queue.find((w) => equivSet.has(w.question_id));
    if (ex) {
      const wasActive = ex.status === 'active';
      ex.status = 'active';
      ex.scheduled_sunday = targetSun;
      if (wasActive || sourceMode === 'sunday' || sourceMode === 'wrong_bank') ex.retry_count = Number(ex.retry_count || 0) + 1;
      ex.last_attempt_id = rec.id;
      wqAction = wasActive ? 'pushed_4w_sunday' : 'added';
    } else {
      const wqTargetId = q.linked_step_id ? equivIds[0] : qid;
      mem.tables.wrong_queue.push({
        question_id: wqTargetId, track: q.track, topic: q.topic, added_at: ts,
        scheduled_sunday: targetSun, retry_count: 0, status: 'active', last_attempt_id: rec.id,
      });
      wqAction = 'added';
    }
  } else if (outcome === 'solved' && confidence !== 'blind_guess') {
    for (const w of mem.tables.wrong_queue) {
      if (equivSet.has(w.question_id) && w.status === 'active') {
        w.status = 'graduated';
        wqAction = 'graduated';
      }
    }
  }
  return {
    ok: true,
    attempt_id: rec.id,
    outcome,
    wrong_queue_action: wqAction,
    scheduled_sunday: (wqAction === 'added' || wqAction === 'pushed_4w_sunday') ? targetSun : null,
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
  };
}

async function handleApiLocally(urlStr, opts = {}) {
  const url = new URL(urlStr, window.location.origin);
  const path = url.pathname;
  const method = (opts.method || 'GET').toUpperCase();

  await initOfflineEngine();

  if (path === '/api/auth/status') {
    return jsonResp({
      ok: true,
      account: toPublicAccount(mem.activeAccount),
      accounts: mem.accounts.map(toPublicAccount),
    });
  }

  if (path === '/api/auth/register' && method === 'POST') {
    const body = await parseBody(opts);
    const uname = normalizeUsernameLocal(body.username);
    if (uname.length < 2 || uname.length > 28 || uname === 'guest' || uname === 'owner' || uname === 'all') {
      return jsonResp({ ok: false, error: "Username must be 2–28 letters/numbers (cannot be 'guest' or 'owner')." }, 400);
    }
    const pw = String(body.password || '');
    if (pw.length < 4) {
      return jsonResp({ ok: false, error: 'Password must be at least 4 characters.' }, 400);
    }
    if (findLocalAccountByUsername(uname)) {
      return jsonResp({ ok: false, error: `Username '@${uname}' already exists on this browser.` }, 400);
    }
    const dname = String(body.display_name || '').trim().slice(0, 40) || (uname.charAt(0).toUpperCase() + uname.slice(1));
    const salt = randomHex(16);
    const hash = await pbkdf2Sha256Hex(pw, salt);
    const acct = {
      id: `usr_${randomHex(6)}`,
      username: uname,
      display_name: dname,
      password_hash: hash,
      password_salt: salt,
      is_owner: false,
      avatar_color: AVATAR_PALETTE[mem.accounts.length % AVATAR_PALETTE.length],
      created_at: nowIso(),
    };
    const guestTablesSnapshot = body.copy_from_guest ? JSON.parse(JSON.stringify(await idbGet('user', 'tables::guest') || mem.tables || emptyTables())) : null;
    mem.accounts.push(acct);
    await saveAccountsListToIdb();
    await idbSet('user', `tables::${acct.id}`, guestTablesSnapshot || emptyTables());
    await idbSet('user', `outbox_dirty::${acct.id}`, false);
    if (body.copy_from_guest) {
      await idbSet('user', 'tables::guest', emptyTables());
      await idbSet('user', 'outbox_dirty::guest', false);
    }
    await switchActiveLocalAccount(acct);
    broadcastLocalSync({ data_rev: mem.dataRev, account_id: acct.id });
    return jsonResp({ ok: true, account: toPublicAccount(acct) });
  }

  if (path === '/api/auth/login' && method === 'POST') {
    const body = await parseBody(opts);
    const acct = findLocalAccountByUsername(body.username);
    if (!acct) {
      return jsonResp({ ok: false, error: 'Account not found on this browser.' }, 401);
    }
    if (acct.password_hash) {
      const cand = await pbkdf2Sha256Hex(String(body.password || ''), acct.password_salt || '');
      if (cand !== acct.password_hash) {
        return jsonResp({ ok: false, error: 'Incorrect password.' }, 401);
      }
    }
    await switchActiveLocalAccount(acct);
    if (isStaticOrigin() && getCloudCreds(acct.id)) {
      await pullCloudGist(true).catch(() => {});
    }
    broadcastLocalSync({ data_rev: mem.dataRev, account_id: acct.id });
    return jsonResp({ ok: true, account: toPublicAccount(acct) });
  }

  if (path === '/api/auth/logout' && method === 'POST') {
    await switchActiveLocalAccount(guestAccountObj());
    broadcastLocalSync({ data_rev: mem.dataRev, account_id: 'guest' });
    return jsonResp({ ok: true, account: guestAccountObj() });
  }

  if (path === '/api/auth/password' && method === 'POST') {
    const cur = mem.accounts.find((a) => a.id === mem.activeAccount?.id);
    if (!cur) return jsonResp({ ok: false, error: 'Sign in first to change password.' }, 401);
    const body = await parseBody(opts);
    if (cur.password_hash) {
      const check = await pbkdf2Sha256Hex(String(body.current_password || ''), cur.password_salt || '');
      if (check !== cur.password_hash) {
        return jsonResp({ ok: false, error: 'Current password is incorrect.' }, 400);
      }
    }
    const newPw = String(body.new_password || '');
    if (newPw.length < 4 && !(cur.is_owner && newPw === '')) {
      return jsonResp({ ok: false, error: 'New password must be at least 4 characters.' }, 400);
    }
    if (newPw === '' && cur.is_owner) {
      cur.password_hash = '';
      cur.password_salt = '';
    } else {
      cur.password_salt = randomHex(16);
      cur.password_hash = await pbkdf2Sha256Hex(newPw, cur.password_salt);
    }
    await saveAccountsListToIdb();
    mem.activeAccount = toPublicAccount(cur);
    return jsonResp({ ok: true, account: mem.activeAccount });
  }

  if (path === '/api/auth/delete' && method === 'POST') {
    const idx = mem.accounts.findIndex((a) => a.id === mem.activeAccount?.id);
    if (idx < 0 || mem.accounts[idx].is_owner) {
      return jsonResp({ ok: false, error: 'Only non-owner personal accounts can be deleted.' }, 400);
    }
    const acct = mem.accounts[idx];
    const body = await parseBody(opts);
    if (acct.password_hash) {
      const check = await pbkdf2Sha256Hex(String(body.password || ''), acct.password_salt || '');
      if (check !== acct.password_hash) {
        return jsonResp({ ok: false, error: 'Password is incorrect.' }, 400);
      }
    }
    mem.accounts.splice(idx, 1);
    await saveAccountsListToIdb();
    await idbSet('user', `tables::${acct.id}`, null).catch(() => {});
    await idbSet('user', `outbox_dirty::${acct.id}`, false).catch(() => {});
    clearCloudCreds(acct.id);
    await switchActiveLocalAccount(guestAccountObj());
    broadcastLocalSync({ data_rev: mem.dataRev, account_id: 'guest' });
    return jsonResp({ ok: true, account: guestAccountObj() });
  }

  await ensureCatalogLoaded();

  if (path === '/api/sync-state') {
    return jsonResp({
      asset_hash: 'standalone',
      data_rev: mem.dataRev,
      board_rev: mem.boardRev,
      active_question_id: mem.activeQid,
      active_question_ts: _cloudState.activeQidTs || '',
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
    if (!mem.facetsCache) {
      const countsByTrack = {};
      const comboMap = new Map();
      const colMap = new Map();
      const byTrack = {};
      for (const q of mem.catalog) {
        if (q.source_kind === 'textbook' || q.source_kind === 'siklos_or_module' || isNonAqaDiscrete(q)) continue;
        const t = q.track;
        const b = q.board || '';
        const m = q.module || '';
        const tp = q.topic || '';
        const it = q.interview_type || '';
        const col = q.college || '';
        countsByTrack[t] = (countsByTrack[t] || 0) + 1;
        const tSet = new Set([tp]);
        for (const st of (q.secondary_topics || [])) {
          if (st && (TOPIC_MAP[st]?.module || m) === m) tSet.add(st);
        }
        for (const tidI of tSet) {
          const ck = `${t}|${b}|${m}|${tidI}|${it}`;
          comboMap.set(ck, (comboMap.get(ck) || 0) + 1);
        }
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
      mem.facetsCache = {
        counts_by_track: countsByTrack,
        facets: { combinations, colleges, by_track: byTrack },
        total_questions: mem.catalog.length,
      };
    }
    const an = computeAnalyticsLocal();
    return jsonResp({
      tracks: mem.tracks,
      counts_by_track: mem.facetsCache.counts_by_track,
      facets: mem.facetsCache.facets,
      total_questions: mem.facetsCache.total_questions,
      account: toPublicAccount(mem.activeAccount),
      accounts_count: mem.accounts.length,
      question_status: an.question_status || {},
      analytics_summary: {
        streak_days: an.streak_days,
        longest_streak: an.longest_streak || 0,
        total_attempts: an.total_attempts,
        total_study_minutes: an.total_study_minutes || 0,
        avg_accuracy_pct: an.avg_accuracy_pct,
        sunday_wrong_size: an.sunday_wrong_size,
        alevel_wrong_size: an.alevel_wrong_size,
        flashcards_due: an.flashcards_due,
        flashcards_total: an.flashcards_total,
      },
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
    let otherIsStep1 = false;
    for (const o of mem.tables.daily_sets) {
      if (o.date_str === dstr && o.track === track && Number(o.slot_index) !== sidx) {
        excl.add(o.question_id);
        if (track === 'step' && sidx < 2 && Number(o.slot_index) < 2) {
          const oq = mem.qMap.get(o.question_id);
          if (oq?.paper_level === 'STEP 1') otherIsStep1 = true;
        }
      }
    }
    const pickExcl = new Set(excl);
    if (otherIsStep1) {
      for (const q of mem.catalog) {
        if (q.track === 'step' && q.paper_level === 'STEP 1') pickExcl.add(q.id);
      }
    }
    let picked = pickQuestionForTopicLocal(track, row.topic, 2, pickExcl);
    if (!picked && otherIsStep1) picked = pickQuestionForTopicLocal(track, row.topic, 2, excl);
    if (!picked) {
      const expMod = expectedDailyModuleLocal(track, sidx);
      const alt = mem.catalog.filter((q) => (
        q.track === track
        && !pickExcl.has(q.id)
        && q.source_kind !== 'textbook'
        && q.source_kind !== 'siklos_or_module'
        && (!expMod || q.module === expMod)
        && !(expMod !== 'Mechanics' && q.module === 'Mechanics')
        && !((track === 'alevel_fm' || track === 'alevel_maths') && q.aqa_spec_compatible === false)
      ));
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
    const stepLevelsRaw = (p.get('step_levels') || '').trim();
    const stepLevels = new Set();
    if (stepLevelsRaw) {
      for (const tok of stepLevelsRaw.split(',')) {
        const t = tok.trim().toUpperCase();
        if (['1', 'I', 'STEP 1', 'STEP I'].includes(t)) stepLevels.add('STEP 1');
        else if (['2', 'II', 'STEP 2', 'STEP II'].includes(t)) stepLevels.add('STEP 2');
        else if (['3', 'III', 'STEP 3', 'STEP III'].includes(t)) stepLevels.add('STEP 3');
      }
    }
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
    const sortBy = (p.get('sort') || 'default').trim().toLowerCase();
    const seedStr = (p.get('seed') || '').trim();
    const page = Math.max(1, Number(p.get('page') || 1));
    const limit = Math.min(200, Math.max(1, Number(p.get('limit') || 36)));

    if (track === 'actual_past_interviews') {
      track = 'interview';
      itype = 'actual_past';
    }
    const useAqaCross = Boolean(aqaCross && (track === 'alevel_fm' || track === 'alevel_maths') && board.toLowerCase() === 'aqa');
    const attIds = new Set();
    const latestOutcome = new Map();
    const latestAt = new Map();
    for (const a of (mem.tables.attempts || [])) {
      const t = a.attempted_at || '';
      for (const eqid of getEquivIdsLocal(a.question_id)) {
        attIds.add(eqid);
        if (!latestAt.has(eqid) || t >= latestAt.get(eqid)) {
          latestAt.set(eqid, t);
          latestOutcome.set(eqid, a.outcome);
        }
      }
    }
    const solvedIds = new Set();
    for (const [qid, out] of latestOutcome.entries()) {
      if (out === 'solved') solvedIds.add(qid);
    }
    const wrongIds = new Set();
    for (const w of (mem.tables.wrong_queue || [])) {
      if (w.status === 'active') {
        for (const eqid of getEquivIdsLocal(w.question_id)) wrongIds.add(eqid);
      }
    }
    let bookmarkedIds = new Set();
    if (statusFilter === 'bookmarked') {
      try {
        const parsed = JSON.parse(getSettingsDict().bookmarked_qids || '[]');
        if (Array.isArray(parsed)) bookmarkedIds = new Set(parsed.map(String).filter(Boolean));
      } catch (_) {}
    }

    const filtered = mem.catalog.filter((q) => {
      if (statusFilter !== 'bookmarked' && (q.source_kind === 'textbook' || q.source_kind === 'siklos_or_module' || isNonAqaDiscrete(q))) return false;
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
      if (stepLevels.size > 0) {
        if (qt !== 'step') return false;
        const qLvl = mem.stepLvlIndex ? (mem.stepLvlIndex.get(q.id) || '') : '';
        if (!stepLevels.has(qLvl)) return false;
      }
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
      if (statusFilter === 'solved' && !solvedIds.has(q.id)) return false;
      if (statusFilter === 'wrong' && !wrongIds.has(q.id)) return false;
      if (statusFilter === 'bookmarked' && !bookmarkedIds.has(q.id)) return false;
      if (itype && (q.interview_type || '') !== itype) return false;
      if (college && (q.college || '') !== college) return false;
      if (qText) {
        const hay = mem.searchIndex ? (mem.searchIndex.get(q.id) || '') : `${q.title || ''} ${q.plain_text || ''} ${q.paper || ''} ${q.year || ''} ${q.college || ''} ${q.board || ''}`.toLowerCase();
        if (!hay.includes(qText)) return false;
      }
      return true;
    });

    if (sortBy === 'newest') {
      filtered.sort((a, b) => (Number(b.year || 0) - Number(a.year || 0)) || String(a.title || '').localeCompare(String(b.title || '')));
    } else if (sortBy === 'oldest') {
      filtered.sort((a, b) => (Number(a.year || 9999) - Number(b.year || 9999)) || String(a.title || '').localeCompare(String(b.title || '')));
    } else if (sortBy === 'easiest') {
      filtered.sort((a, b) => (Number(a.difficulty || 2) - Number(b.difficulty || 2)) || (Number(a.est_minutes || 20) - Number(b.est_minutes || 20)));
    } else if (sortBy === 'hardest') {
      filtered.sort((a, b) => (Number(b.difficulty || 2) - Number(a.difficulty || 2)) || (Number(b.est_minutes || 20) - Number(a.est_minutes || 20)));
    } else if (sortBy === 'shortest') {
      filtered.sort((a, b) => (Number(a.est_minutes || 20) - Number(b.est_minutes || 20)) || (Number(a.difficulty || 2) - Number(b.difficulty || 2)));
    } else if (sortBy === 'marks_desc') {
      filtered.sort((a, b) => (Number(b.marks || 0) - Number(a.marks || 0)) || (Number(b.year || 0) - Number(a.year || 0)));
    } else if (sortBy === 'random') {
      const seedKey = seedStr || todayStr();
      let h = 2166136261;
      for (let i = 0; i < seedKey.length; i += 1) {
        h ^= seedKey.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
      const nextRand = () => {
        h += 0x6D2B79F5;
        let t = h;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
      for (let i = filtered.length - 1; i > 0; i -= 1) {
        const j = Math.floor(nextRand() * (i + 1));
        const tmp = filtered[i];
        filtered[i] = filtered[j];
        filtered[j] = tmp;
      }
    }

    const start = (page - 1) * limit;
    return jsonResp({
      total: filtered.length,
      page,
      limit,
      items: filtered.slice(start, start + limit).map(enrichQuestion),
      all_matching_ids: filtered.slice(0, 500).map((q) => q.id),
    });
  }

  if (path.startsWith('/api/solution-crops/')) {
    const qid = decodeURIComponent(path.slice('/api/solution-crops/'.length));
    if (!mem.solCropsIndex) {
      try {
        const res = await rawFetch(`${BASE_URL}data/solution_crops_index.json`);
        mem.solCropsIndex = res.ok ? await res.json() : {};
      } catch (_) {
        mem.solCropsIndex = {};
      }
    }
    const qObj = mem.qMap?.get(qid);
    const linkedId = qObj?.linked_step_id || '';
    const rawSources = (mem.solCropsIndex?.[qid]?.length ? mem.solCropsIndex[qid] : (linkedId ? (mem.solCropsIndex?.[linkedId] || []) : []));
    const sources = rawSources.map((src) => ({
      ...src,
      images: (src.images || []).map((im) => `${BASE_URL}data/solution_crops/${String(im).replace(/^\/+/, '')}`),
    }));
    return jsonResp({ question_id: qid, sources });
  }

  if (path.startsWith('/api/questions/') && path.endsWith('/note')) {
    const qid = decodeURIComponent(path.slice('/api/questions/'.length, -'/note'.length));
    const body = await parseBody(opts);
    const rawNote = body.key_idea !== undefined ? body.key_idea : (body.note_text !== undefined ? body.note_text : (body.notes || ''));
    const keyIdea = String(rawNote || '').trim();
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
    const noteMap = new Map();
    for (const n of (mem.tables.question_notes || [])) {
      const txt = (n.key_idea || n.note_text || '').trim();
      if (txt) noteMap.set(n.question_id, n);
    }
    const allQids = new Set([...byQid.keys(), ...noteMap.keys()]);
    const items = [];
    for (const qid of allQids) {
      const q = mem.qMap.get(qid);
      if (!q) continue;
      if (track && track !== 'all' && q.track !== track) continue;
      const list = (byQid.get(qid) || []).slice().sort((a, b) => (b.attempted_at || '').localeCompare(a.attempted_at || ''));
      const latest = list[0];
      const nRow = noteMap.get(qid);
      const en = enrichQuestion(q);
      if (qLow) {
        const hay = `${en.title || ''} ${en.plain_text || ''} ${en.paper || ''} ${en.user_note || ''}`.toLowerCase();
        if (!hay.includes(qLow)) continue;
      }
      items.push({
        question_id: qid,
        attempt_count: list.length,
        latest_marks: latest ? latest.marks_awarded : null,
        latest_max_marks: latest ? latest.max_marks : (q.marks || 20),
        latest_outcome: latest ? latest.outcome : 'noted',
        latest_confidence: latest ? latest.confidence : '',
        latest_time_sec: latest ? latest.time_taken_sec : 0,
        latest_at: (latest && latest.attempted_at) || (nRow && nRow.updated_at) || '',
        user_note: en.user_note || '',
        question: en,
      });
    }
    items.sort((a, b) => (b.latest_at || '').localeCompare(a.latest_at || ''));
    return jsonResp({ total: items.length, items });
  }

  if (path === '/api/attempts' && method === 'POST') {
    const body = await parseBody(opts);
    const res = recordAttemptLocal(body);
    if (res.error) return jsonResp({ ok: false, error: res.error }, 400);
    mem.dataRev += 1;
    await saveUserTablesToIdb(true);
    broadcastLocalSync({ data_rev: mem.dataRev });
    return jsonResp(res);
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
    const dueCutoff = upcomingSundayStr();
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
      .sort((a, b) => (a.scheduled_sunday || '9999-99-99').localeCompare(b.scheduled_sunday || '9999-99-99') || (b.added_at || '').localeCompare(a.added_at || ''))
      .map((w) => {
        const q = mem.qMap.get(w.question_id);
        const isDue = !w.scheduled_sunday || w.scheduled_sunday <= dueCutoff;
        return q ? { ...w, is_sunday_step: w.track === 'step', is_due: isDue, question: enrichQuestion(q) } : null;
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
    const matches = mem.catalog
      .filter((q) => !isNonAqaDiscrete(q) && (q.topic === tid || (q.secondary_topics || []).includes(tid)))
      .sort((a, b) => (Number(a.difficulty || 2) - Number(b.difficulty || 2)) || (Number(a.est_minutes || 20) - Number(b.est_minutes || 20)) || (Number(a.year || 2020) - Number(b.year || 2020)));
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

  if (path === '/api/papers') {
    const enrichedPapers = (mem.papers || []).map((p) => {
      if (p.track !== 'step') return p;
      const briefs = (p.question_ids || []).map((qid, idx) => {
        const q = mem.qMap.get(qid);
        if (!q) return null;
        const tid = q.topic || '';
        return {
          id: qid,
          qnum: q.question_number || (idx + 1),
          module: q.module || 'Pure',
          topic: tid,
          topic_name: getTopicInfo(tid).name || tid,
          marks: Number(q.marks || 20),
        };
      }).filter(Boolean);
      return { ...p, question_briefs: briefs };
    });
    return jsonResp({ items: enrichedPapers });
  }
  if (path === '/api/resources-hub') return jsonResp(sanitizeResourcesHub(mem.resourcesHub));

  if (path === '/api/siklos-modules') {
    const expectedBuild = String(window.KMATHS_BUILD_ID || '');
    let sm = (await idbGet('meta', 'siklos_modules')) || null;
    if (!sm || (expectedBuild && sm._build_id !== expectedBuild)) {
      const res = await rawFetch(`${BASE_URL}data/siklos_modules.json`).catch(() => null);
      if (res && res.ok) {
        sm = await res.json();
        sm._build_id = expectedBuild;
        await idbSet('meta', 'siklos_modules', sm);
      } else {
        sm = { modules: [], counts: {} };
      }
    }
    const itemsById = {};
    for (const m of (sm.modules || [])) {
      for (const qid of (m.question_ids || [])) {
        const q = mem.qMap.get(qid);
        if (q) itemsById[qid] = enrichQuestion(q);
      }
    }
    return jsonResp({ ...sm, items_by_id: itemsById });
  }

  if (path === '/api/textbooks') {
    const expectedBuild = String(window.KMATHS_BUILD_ID || '');
    let tb = (await idbGet('meta', 'textbooks_index')) || null;
    if (!tb || (expectedBuild && tb._build_id !== expectedBuild)) {
      const res = await rawFetch(`${BASE_URL}data/textbooks_index.json`).catch(() => null);
      if (res && res.ok) {
        tb = await res.json();
        tb._build_id = expectedBuild;
        await idbSet('meta', 'textbooks_index', tb);
      } else {
        tb = { books: [], exercises: [], colors: {}, total: 0 };
      }
    }
    const tbItems = mem.catalog
      .filter((q) => q.source_kind === 'textbook' && q.badge_color !== 'black')
      .map(enrichQuestion);
    return jsonResp({ ...tb, items: tbItems });
  }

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
    if (!spec.questions?.length) {
      return jsonResp({ error: 'No matching questions found for this paper.' }, 404);
    }
    const slRaw = body.step_levels;
    const singleLvl = Array.isArray(slRaw) && slRaw.length === 1 ? slRaw[0] : '';
    const qPapers = Array.from(new Set(spec.questions.map((q) => q.paper).filter((p) => ['STEP 1', 'STEP 2', 'STEP 3'].includes(p))));
    const effStepLvl = singleLvl || (qPapers.length === 1 ? qPapers[0] : (body.step_level || spec.step_level));
    const exportMeta = {
      ...spec,
      working_space: body.working_space,
      include_solutions: body.include_solutions,
      step_level: effStepLvl,
      paper_type: body.paper_type || spec.paper_type,
      pdf_format: body.pdf_format || 'auto',
      pdf_filename: body.pdf_filename || '',
      subject_heading: body.subject_heading || '',
      level_heading: body.level_heading || '',
      preserve_order: Boolean(body.question_ids?.length),
    };
    const { generateOnlinePdfBytes } = await import('./online_pdf_builder.js?v=20261229212718');
    const pdfBytes = await generateOnlinePdfBytes(spec.questions, exportMeta);
    return new Response(new Blob([pdfBytes], { type: 'application/pdf' }), {
      status: 200,
      headers: { 'Content-Type': 'application/pdf' },
    });
  }

  if (path === '/api/pdf/worksheet' && method === 'POST') {
    const body = await parseBody(opts);
    const qs = (body.question_ids || []).map((id) => enrichQuestion(mem.qMap.get(id))).filter(Boolean);
    if (!qs.length) {
      return jsonResp({ error: 'No questions found for worksheet PDF.' }, 404);
    }
    const exportMeta = { title: body.title || 'kmaths Worksheet', ...body, preserve_order: true };
    const { generateOnlinePdfBytes } = await import('./online_pdf_builder.js?v=20261229212718');
    const pdfBytes = await generateOnlinePdfBytes(qs, exportMeta);
    return new Response(new Blob([pdfBytes], { type: 'application/pdf' }), {
      status: 200,
      headers: { 'Content-Type': 'application/pdf' },
    });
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
    const notes = body.notes || {};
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
    const durSec = Number(body.duration_sec || 0);
    if (exam) {
      exam.submitted_at = nowIso();
      exam.duration_sec = durSec;
      exam.selected_q_ids = JSON.stringify(body.selected_q_ids || Object.keys(scores));
      exam.scores_json = JSON.stringify(scores);
      exam.total_score = totalScore;
      exam.grade = grade;
    }

    // Log individual per-question attempts & notes (matching Flask backend behavior)
    const scoredEntries = Object.entries(scores);
    const perQTime = Math.floor(durSec / Math.max(1, scoredEntries.length));
    for (const [qid, rawMarks] of scoredEntries) {
      const qObj = mem.qMap?.get(qid);
      const qMax = Math.max(1, Number(qObj?.marks || (isStepBest6 ? 20 : 8)));
      const mVal = Math.max(0, Math.min(qMax, Number(rawMarks || 0)));
      const ratio = qMax > 0 ? mVal / qMax : 0;
      recordAttemptLocal({
        question_id: qid,
        time_taken_sec: perQTime,
        marks_awarded: mVal,
        max_marks: qMax,
        confidence: ratio >= 0.70 ? 'solid' : (ratio >= 0.35 ? 'shaky' : 'blind_guess'),
        outcome: ratio >= 0.70 ? 'solved' : (ratio >= 0.35 ? 'partial' : 'wrong'),
        key_idea: String(notes[qid] || '').trim(),
        source_mode: 'timed_exam',
      });
    }
    mem.dataRev += 1;
    await saveUserTablesToIdb(true);
    broadcastLocalSync({ data_rev: mem.dataRev });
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
    const forceTs = Boolean(body.force_ts);
    const givenTs = (body.active_question_ts || '').trim();
    if (qid && (qid !== mem.activeQid || forceTs || (givenTs && isIsoTsNewer(givenTs, _cloudState.activeQidTs)))) {
      const ts = (givenTs && isIsoTsNewer(givenTs, _cloudState.activeQidTs))
        ? givenTs
        : nextMonotonicActiveTs(_cloudState.activeQidTs);
      mem.activeQid = qid;
      _cloudState.activeQidTs = ts;
      try {
        localStorage.setItem(LS_ACTIVE_QID_KEY, qid);
        localStorage.setItem(LS_ACTIVE_QTS_KEY, ts);
      } catch (_) {}
      mem.boardRev += 1;
      broadcastLocalSync({ active_question_id: qid, active_question_ts: ts, board_rev: mem.boardRev });
      if (isStaticOrigin()) {
        // 0ms instant P2P send (if not already sent) + 0ms SQL Gist comment beacon (no 332KB pre-pull or commit!)
        if (!body.rtc_already_sent) sendRtcQuestionInstant(qid, ts);
        pushLiveBeaconDirect(qid, ts).catch(() => {});
        // Keep full 332KB kmaths_sync_state.json lazily consistent
        scheduleCloudPush(8000);
        if (mem.activeAccount?.is_owner) {
          const ctrl = new AbortController();
          const tid = setTimeout(() => ctrl.abort(), 1000);
          rawFetch('http://127.0.0.1:5050/api/board/active', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ question_id: qid, active_question_ts: ts, skip_cloud_beacon: true }),
            signal: ctrl.signal,
          }).then(() => clearTimeout(tid)).catch(() => clearTimeout(tid));
        }
      }
    }
    return jsonResp({
      ok: true,
      active_question_id: mem.activeQid,
      active_question_ts: _cloudState.activeQidTs || '',
      board_rev: mem.boardRev,
    });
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

  if (path === '/api/reported-issues') {
    const all = url.searchParams.get('all') === '1';
    mem.tables.reported_issues = mem.tables.reported_issues || [];
    const items = all ? mem.tables.reported_issues : mem.tables.reported_issues.filter((r) => (r.status || 'open') === 'open');
    return jsonResp({ items: items.slice().sort((a, b) => (b.created_at || '').localeCompare(a.created_at || '')) });
  }

  if (path === '/api/report-issue' && method === 'POST') {
    const body = await parseBody(opts);
    const qid = String(body.question_id || '').trim();
    if (!qid) return jsonResp({ ok: false, error: 'Missing question_id' }, 400);
    mem.tables.reported_issues = mem.tables.reported_issues || [];
    const rec = {
      id: body.id || makeUid('rep'),
      question_id: qid,
      question_title: String(body.question_title || '').slice(0, 200),
      track: String(body.track || '').slice(0, 40),
      issue_type: String(body.issue_type || 'Bad / Cutoff Scan').slice(0, 80),
      view_mode: String(body.view_mode || '').slice(0, 40),
      scan_path: String(body.scan_path || '').slice(0, 240),
      details: String(body.details || '').slice(0, 2000),
      status: String(body.status || 'open').slice(0, 24),
      reporter: mem.activeAccount?.username || 'guest',
      created_at: body.created_at || nowIso(),
    };
    const idx = mem.tables.reported_issues.findIndex((r) => r.id === rec.id);
    if (idx >= 0) mem.tables.reported_issues[idx] = rec;
    else mem.tables.reported_issues.unshift(rec);
    mem.dataRev += 1;
    await saveUserTablesToIdb(true);
    broadcastLocalSync({ data_rev: mem.dataRev });
    return jsonResp({ ok: true, issue: rec, mail_to: 'kuche20@oakgrove.school' });
  }

  if (path.startsWith('/api/reported-issues/') && method === 'DELETE') {
    const iid = decodeURIComponent(path.slice('/api/reported-issues/'.length));
    mem.tables.reported_issues = (mem.tables.reported_issues || []).filter((r) => r.id !== iid);
    mem.dataRev += 1;
    await saveUserTablesToIdb(true);
    broadcastLocalSync({ data_rev: mem.dataRev });
    return jsonResp({ ok: true });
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
      const nextInit = { ...init };
      const hdrs = new Headers(init.headers || {});
      const tok = getBackendSessionToken();
      if (tok && !hdrs.has('X-Kmaths-Session')) {
        hdrs.set('X-Kmaths-Session', tok);
      }
      nextInit.headers = hdrs;

      const res = await rawFetch(input, nextInit);
      mem.backendReachable = true;

      // Sync session token + local account cache when talking to PC backend auth routes
      if (urlStr.includes('/api/auth/') && res.ok) {
        try {
          const cloneData = await res.clone().json();
          if (cloneData && 'session_token' in cloneData) {
            setBackendSessionToken(cloneData.session_token || '');
          }
          if (cloneData?.account && (
            urlStr.includes('/api/auth/login')
            || urlStr.includes('/api/auth/register')
            || urlStr.includes('/api/auth/logout')
            || urlStr.includes('/api/auth/delete')
          )) {
            mem.activeAccount = toPublicAccount(cloneData.account);
            await loadUserTablesFromIdb(mem.activeAccount.id);
            const br = await rawFetch('/api/offline-bundle', {
              headers: getBackendSessionToken() ? { 'X-Kmaths-Session': getBackendSessionToken() } : {},
            }).catch(() => null);
            if (br && br.ok) {
              const b = await br.json();
              if (b.backup?.tables) {
                for (const [k, v] of Object.entries(b.backup.tables)) {
                  if (Array.isArray(v)) mem.tables[k] = v;
                }
                await saveUserTablesToIdb(false);
              }
            }
            mem.dataRev += 1;
            broadcastLocalSync({ data_rev: mem.dataRev, account_id: mem.activeAccount.id });
          }
        } catch (_) {}
      }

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

  tick('Downloading 8,041-question archive...');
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
        mem.resourcesHub = sanitizeResourcesHub(b.resources_hub || []);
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
  activeQidTs: (() => { try { return localStorage.getItem(LS_ACTIVE_QTS_KEY) || ''; } catch (_) { return ''; } })(),
  pushTimer: null,
  syncing: false,
  pendingFollowupPush: false,
};

function getCloudCreds(accountId = mem.activeAccount?.id || 'guest') {
  const uid = accountId || 'guest';
  if (uid === 'guest') return null;
  try {
    const raw = localStorage.getItem(`${LS_CLOUD_KEY_PREFIX}${uid}`);
    if (!raw) return null;
    const obj = JSON.parse(raw);
    if (obj && obj.gist_id && obj.token) return obj;
  } catch (_) {}
  return null;
}

function saveCloudCreds(creds, accountId = mem.activeAccount?.id || 'guest') {
  const uid = accountId || 'guest';
  if (uid === 'guest' || !creds || !creds.gist_id || !creds.token) return;
  try { localStorage.setItem(`${LS_CLOUD_KEY_PREFIX}${uid}`, JSON.stringify(creds)); } catch (_) {}
  idbSet('meta', `cloud_creds::${uid}`, creds).catch(() => {});
}

function clearCloudCreds(accountId = mem.activeAccount?.id || 'guest') {
  const uid = accountId || 'guest';
  try { localStorage.removeItem(`${LS_CLOUD_KEY_PREFIX}${uid}`); } catch (_) {}
  idbSet('meta', `cloud_creds::${uid}`, null).catch(() => {});
}

async function restoreCloudCredsFromIdb(accountId = mem.activeAccount?.id || 'guest') {
  const uid = accountId || 'guest';
  if (uid === 'guest') return null;
  let creds = getCloudCreds(uid);
  if (!creds) {
    const stored = await idbGet('meta', `cloud_creds::${uid}`).catch(() => null);
    if (stored?.gist_id && stored?.token) {
      saveCloudCreds(stored, uid);
      creds = stored;
    }
  }
  return creds;
}

function decodePairPayload(rawStr = '', marker = 'kmaths_pair=') {
  const s = (rawStr || '').trim();
  const idx = s.indexOf(marker);
  let b64 = (idx >= 0 ? s.slice(idx + marker.length) : s).split('&')[0].trim();
  b64 = b64.replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4) b64 += '=';
  const decoded = JSON.parse(atob(b64));
  if (!decoded?.gist_id || !decoded?.token) {
    throw new Error('Invalid pairing link or code.');
  }
  return {
    gist_id: decoded.gist_id,
    token: decoded.token,
    owner: decoded.owner || '',
    username: decoded.username || '',
    display_name: decoded.display_name || '',
    gist_file: decoded.gist_file || '',
  };
}

export async function pairWithLink(rawStr) {
  if (!mem.activeAccount || mem.activeAccount.is_guest) {
    throw new Error('Sign in or create an account before pairing a cloud sync link.');
  }
  const s = String(rawStr || '');
  const marker = s.includes('kmaths_acct_sync=') ? 'kmaths_acct_sync=' : 'kmaths_pair=';
  const creds = decodePairPayload(s, marker);
  if (!creds.gist_file) {
    creds.gist_file = mem.activeAccount.is_owner
      ? CLOUD_GIST_FILE
      : `kmaths_sync_state_${mem.activeAccount.username}.json`;
  }
  saveCloudCreds(creds, mem.activeAccount.id);
  await pullCloudGist(true).catch(() => {});
  startCloudSyncLoop();
  return getOfflineStatus();
}

export async function connectPersonalGithubSync(patToken) {
  if (!mem.activeAccount || mem.activeAccount.is_guest) {
    throw new Error('Sign in or create an account first to connect personal cloud sync.');
  }
  const token = String(patToken || '').trim();
  if (!token) throw new Error('Paste your GitHub Personal Access Token (with gist scope).');
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
  };
  const uRes = await rawFetch('https://api.github.com/user', { headers });
  if (!uRes.ok) throw new Error('GitHub rejected that token. Make sure it is valid with gist scope.');
  const ghUser = await uRes.json();
  const gistFile = mem.activeAccount.is_owner
    ? CLOUD_GIST_FILE
    : `kmaths_sync_state_${mem.activeAccount.username}.json`;

  const gListRes = await rawFetch('https://api.github.com/gists?per_page=100', { headers });
  let gistId = '';
  if (gListRes.ok) {
    const gists = await gListRes.json();
    const matched = (gists || []).find((g) => g.files && (g.files[gistFile] || (mem.activeAccount.is_owner && g.description === 'kmaths Study Studio Auto-Sync State')));
    if (matched) gistId = matched.id;
  }
  if (!gistId) {
    const initPayload = {
      version: 2,
      source: 'web',
      updated_at: nowIso(),
      tables: { ...mem.tables, settings: (mem.tables.settings || []).filter((s) => s.key !== 'ai_api_key' && s.key !== 'theme') },
    };
    const cRes = await rawFetch('https://api.github.com/gists', {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        description: `kmaths Personal Sync (${mem.activeAccount.username})`,
        public: false,
        files: { [gistFile]: { content: JSON.stringify(initPayload) } },
      }),
    });
    if (!cRes.ok) throw new Error('Could not create private Gist — ensure the token has gist permission.');
    const created = await cRes.json();
    gistId = created.id;
  }

  saveCloudCreds(
    { gist_id: gistId, token, owner: ghUser.login || mem.activeAccount.username, gist_file: gistFile },
    mem.activeAccount.id,
  );
  await pullCloudGist(true).catch(() => {});
  await pushCloudGist().catch(() => {});
  startCloudSyncLoop();
  return getOfflineStatus();
}

export function getPersonalPairingLink() {
  const creds = getCloudCreds();
  if (!creds || !mem.activeAccount || mem.activeAccount.is_guest) return '';
  const payload = {
    gist_id: creds.gist_id,
    token: creds.token,
    owner: creds.owner || mem.activeAccount.username,
    username: mem.activeAccount.username,
    display_name: mem.activeAccount.display_name,
    gist_file: creds.gist_file || (mem.activeAccount.is_owner ? CLOUD_GIST_FILE : `kmaths_sync_state_${mem.activeAccount.username}.json`),
  };
  const b64 = btoa(JSON.stringify(payload)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  const marker = mem.activeAccount.is_owner ? 'kmaths_pair' : 'kmaths_acct_sync';
  return `https://kelvin12-dev.github.io/kmaths/#${marker}=${b64}`;
}

export async function disconnectCloudSync() {
  if (!mem.activeAccount || mem.activeAccount.is_guest) return;
  clearCloudCreds(mem.activeAccount.id);
  _cloudState.lastEtag = '';
  _cloudState.lastRemoteUpdatedAt = '';
  _cloudState.lastPushedHash = '';
  _cloudState.lastSyncAt = '';
  _cloudState.lastError = '';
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
    if (!r || !r.key || r.key === 'ai_api_key' || r.key === 'theme') continue;
    if (sMap.get(r.key) !== r.value) {
      sMap.set(r.key, r.value);
      changed = true;
    }
  }
  mem.tables.settings = Array.from(sMap.entries()).map(([key, value]) => ({ key, value }));

  const riMap = new Map((mem.tables.reported_issues || []).map((r) => [r.id, r]));
  for (const r of (remoteTables.reported_issues || [])) {
    if (!r || !r.id || !r.question_id) continue;
    if (!riMap.has(r.id)) {
      riMap.set(r.id, { ...r });
      changed = true;
    }
  }
  mem.tables.reported_issues = Array.from(riMap.values());

  if (remActiveQid && ((remActiveTs && remActiveTs > (_cloudState.activeQidTs || '')) || (!_cloudState.activeQidTs && remActiveQid !== mem.activeQid))) {
    mem.activeQid = remActiveQid;
    _cloudState.activeQidTs = remActiveTs || nowIso();
    try {
      localStorage.setItem(LS_ACTIVE_QID_KEY, mem.activeQid);
      localStorage.setItem(LS_ACTIVE_QTS_KEY, _cloudState.activeQidTs);
    } catch (_) {}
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
  const gistFile = creds.gist_file || CLOUD_GIST_FILE;
  const fentry = gist.files?.[gistFile];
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
    broadcastLocalSync({
      data_rev: mem.dataRev,
      board_rev: mem.boardRev,
      active_question_id: mem.activeQid,
      active_question_ts: _cloudState.activeQidTs || '',
    });
  }
  return changed || boardChanged;
}

export async function pushCloudGist() {
  const creds = getCloudCreds();
  if (!creds || navigator.onLine === false) return false;
  if (_cloudState.syncing) {
    _cloudState.pendingFollowupPush = true;
    return false;
  }
  _cloudState.syncing = true;
  try {
    // Pull & merge remote updates first so we never clobber PC edits
    await pullCloudGist(false).catch(() => {});
    const safeSettings = (mem.tables.settings || []).filter((s) => s.key !== 'ai_api_key' && s.key !== 'theme');
    const tables = { ...mem.tables, settings: safeSettings };
    const activeTs = _cloudState.activeQidTs || '';
    const sigStr = JSON.stringify({ tables, active_question_id: mem.activeQid, active_question_ts: activeTs });
    if (sigStr === _cloudState.lastPushedHash && !mem.outboxDirty) {
      return false;
    }

    const payload = {
      version: 2,
      source: 'web',
      updated_at: nowIso(),
      active_question_id: mem.activeQid || '',
      active_question_ts: activeTs || nowIso(),
      tables,
    };

    const gistFile = creds.gist_file || CLOUD_GIST_FILE;
    const res = await rawFetch(`https://api.github.com/gists/${creds.gist_id}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${creds.token}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ files: { [gistFile]: { content: JSON.stringify(payload) } } }),
    });
    if (!res.ok) throw new Error(`Cloud push HTTP ${res.status}`);
    const newEt = res.headers.get('ETag');
    if (newEt) _cloudState.lastEtag = newEt;
    _cloudState.lastPushedHash = sigStr;
    _cloudState.lastRemoteUpdatedAt = payload.updated_at;
    _cloudState.lastSyncAt = payload.updated_at;
    _cloudState.lastError = '';
    mem.outboxDirty = false;
    await idbSet('user', `outbox_dirty::${mem.activeAccount?.id || 'guest'}`, false);
    return true;
  } catch (err) {
    _cloudState.lastError = err.message;
    return false;
  } finally {
    _cloudState.syncing = false;
    if (_cloudState.pendingFollowupPush) {
      _cloudState.pendingFollowupPush = false;
      scheduleCloudPush(220);
    }
  }
}

function scheduleCloudPush(delayMs = 1100) {
  if (!getCloudCreds()) return;
  if (_cloudState.pushTimer) clearTimeout(_cloudState.pushTimer);
  _cloudState.pushTimer = setTimeout(() => {
    _cloudState.pushTimer = null;
    pushCloudGist();
  }, Math.max(80, delayMs));
}

// ---------------------------------------------------------------------------
// Fast SQL Gist Comment Beacon (1.4KB, 0ms debounce, 304 = 0 quota)
// + Native Browser WebRTC P2P RTCDataChannel (~5-35ms direct push)
// ---------------------------------------------------------------------------
function loadBeaconCidCache(gistId) {
  if (!gistId) return;
  if (_liveBeaconState.cachedGistId === gistId) return;
  _liveBeaconState.cachedGistId = gistId;
  _liveBeaconState.beaconCid = 0;
  _liveBeaconState.offerCid = 0;
  _liveBeaconState.beaconEtag = '';
  _liveBeaconState.offerEtag = '';
  try {
    const raw = localStorage.getItem(`kmaths_beacon_cids::${gistId}`);
    if (raw) {
      const obj = JSON.parse(raw);
      if (obj?.beaconCid) _liveBeaconState.beaconCid = Number(obj.beaconCid) || 0;
      if (obj?.offerCid) _liveBeaconState.offerCid = Number(obj.offerCid) || 0;
    }
  } catch (_) {}
}

function saveBeaconCidCache(gistId) {
  if (!gistId) return;
  try {
    localStorage.setItem(`kmaths_beacon_cids::${gistId}`, JSON.stringify({
      beaconCid: _liveBeaconState.beaconCid || 0,
      offerCid: _liveBeaconState.offerCid || 0,
    }));
  } catch (_) {}
}

async function ensureGistBeaconCid(markerKey, createIfMissing = true) {
  const creds = getCloudCreds();
  if (!creds || navigator.onLine === false) return 0;
  loadBeaconCidCache(creds.gist_id);
  const isBeacon = markerKey === 'kmaths_live_beacon_v1';
  const curCid = isBeacon ? _liveBeaconState.beaconCid : _liveBeaconState.offerCid;
  if (curCid) return curCid;

  const now = Date.now();
  const lastAt = isBeacon ? _liveBeaconState.lastDiscoverBeaconAt : _liveBeaconState.lastDiscoverOfferAt;
  if (!createIfMissing && (now - lastAt) < 4000) return 0;
  if (isBeacon) _liveBeaconState.lastDiscoverBeaconAt = now;
  else _liveBeaconState.lastDiscoverOfferAt = now;

  const headers = {
    Authorization: `Bearer ${creds.token}`,
    Accept: 'application/vnd.github+json',
  };
  try {
    const listRes = await rawFetch(`https://api.github.com/gists/${creds.gist_id}/comments?per_page=60`, { headers, cache: 'no-store' });
    if (listRes.ok) {
      const comments = await listRes.json();
      if (Array.isArray(comments)) {
        const matches = [];
        for (const c of comments) {
          const bs = (c?.body || '').trim();
          if (!bs.startsWith('{')) continue;
          try {
            const obj = JSON.parse(bs);
            if (obj && obj[markerKey] === 1 && c.id) matches.push(Number(c.id));
          } catch (_) {}
        }
        if (matches.length) {
          const chosen = Math.min(...matches);
          if (isBeacon) _liveBeaconState.beaconCid = chosen;
          else _liveBeaconState.offerCid = chosen;
          saveBeaconCidCache(creds.gist_id);
          return chosen;
        }
      }
    }
    if (!createIfMissing) return 0;
    const cRes = await rawFetch(`https://api.github.com/gists/${creds.gist_id}/comments`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ body: JSON.stringify({ [markerKey]: 1 }) }),
    });
    if (cRes.ok) {
      const created = await cRes.json();
      const cid = Number(created?.id || 0);
      if (cid) {
        if (isBeacon) _liveBeaconState.beaconCid = cid;
        else _liveBeaconState.offerCid = cid;
        saveBeaconCidCache(creds.gist_id);
        return cid;
      }
    }
  } catch (_) {}
  return 0;
}

function applyFastIncomingQuestion(qid, ts, via = 'beacon') {
  const cleanQid = (qid || '').trim();
  if (!cleanQid) return false;
  const cleanTs = (ts || '').trim();
  if (!isIsoTsNewer(cleanTs, _cloudState.activeQidTs) && !(!_cloudState.activeQidTs && cleanQid !== mem.activeQid)) {
    return false;
  }
  mem.activeQid = cleanQid;
  _cloudState.activeQidTs = cleanTs || nowIsoMs();
  try {
    localStorage.setItem(LS_ACTIVE_QID_KEY, mem.activeQid);
    localStorage.setItem(LS_ACTIVE_QTS_KEY, _cloudState.activeQidTs);
  } catch (_) {}
  mem.boardRev += 1;
  preloadQuestionPrimaryScan(mem.activeQid);
  broadcastLocalSync({
    active_question_id: mem.activeQid,
    active_question_ts: _cloudState.activeQidTs,
    board_rev: mem.boardRev,
    via,
  });
  return true;
}

export async function pushLiveBeaconDirect(qid, ts, rtcAnswer = undefined) {
  const creds = getCloudCreds();
  if (!creds || navigator.onLine === false) return false;
  if (qid !== undefined) _liveBeaconState.latestQid = qid || '';
  if (ts !== undefined) _liveBeaconState.latestTs = ts || '';
  if (rtcAnswer !== undefined) _liveBeaconState.latestAnswer = rtcAnswer;

  if (_liveBeaconState.pushing) {
    _liveBeaconState.pendingPush = true;
    return true;
  }
  _liveBeaconState.pushing = true;
  try {
    do {
      _liveBeaconState.pendingPush = false;
      const bodyObj = {
        kmaths_live_beacon_v1: 1,
        q: _liveBeaconState.latestQid || mem.activeQid || '',
        ts: _liveBeaconState.latestTs || _cloudState.activeQidTs || '',
      };
      if (_liveBeaconState.latestAnswer !== undefined) {
        bodyObj.rtc_answer = _liveBeaconState.latestAnswer;
      }
      let cid = await ensureGistBeaconCid('kmaths_live_beacon_v1', true);
      if (!cid) return false;
      const doPatch = (targetCid) => rawFetch(`https://api.github.com/gists/${creds.gist_id}/comments/${targetCid}`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${creds.token}`,
          Accept: 'application/vnd.github+json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ body: JSON.stringify(bodyObj) }),
      });
      let res = await doPatch(cid);
      if (res.status === 404) {
        _liveBeaconState.beaconCid = 0;
        saveBeaconCidCache(creds.gist_id);
        cid = await ensureGistBeaconCid('kmaths_live_beacon_v1', true);
        if (cid) res = await doPatch(cid);
      }
      if (res && res.ok) {
        const et = res.headers.get('ETag');
        if (et) _liveBeaconState.beaconEtag = et;
      }
    } while (_liveBeaconState.pendingPush);
    return true;
  } catch (_) {
    return false;
  } finally {
    _liveBeaconState.pushing = false;
  }
}

export async function pullLiveBeaconDirect(force = false) {
  const creds = getCloudCreds();
  if (!creds || navigator.onLine === false) return null;
  if (_liveBeaconState.pullPromise) return _liveBeaconState.pullPromise;
  _liveBeaconState.pullPromise = (async () => {
    try {
      const cid = await ensureGistBeaconCid('kmaths_live_beacon_v1', false);
      if (!cid) return null;
      const headers = {
        Authorization: `Bearer ${creds.token}`,
        Accept: 'application/vnd.github+json',
      };
      if (!force && _liveBeaconState.beaconEtag) headers['If-None-Match'] = _liveBeaconState.beaconEtag;
      const res = await rawFetch(`https://api.github.com/gists/${creds.gist_id}/comments/${cid}`, { headers, cache: 'no-store' });
      if (res.status === 304) return null;
      if (res.status === 404) {
        _liveBeaconState.beaconCid = 0;
        _liveBeaconState.beaconEtag = '';
        saveBeaconCidCache(creds.gist_id);
        return null;
      }
      if (!res.ok) return null;
      const et = res.headers.get('ETag');
      if (et) _liveBeaconState.beaconEtag = et;
      const comment = await res.json();
      const bs = (comment?.body || '').trim();
      if (!bs.startsWith('{')) return null;
      const obj = JSON.parse(bs);
      if (obj?.rtc_answer) {
        onIncomingRtcAnswer(obj.rtc_answer).catch(() => {});
      }
      if (obj?.q) {
        applyFastIncomingQuestion(obj.q, obj.ts || '', 'beacon');
      }
      return obj;
    } catch (_) {
      return null;
    } finally {
      _liveBeaconState.pullPromise = null;
    }
  })();
  return _liveBeaconState.pullPromise;
}

function gatherCompleteOrTimeout(pc, timeoutMs = 750) {
  if (!pc || pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      try { pc.removeEventListener('icegatheringstatechange', onState); } catch (_) {}
      clearTimeout(tid);
      resolve();
    };
    const onState = () => {
      if (pc.iceGatheringState === 'complete') finish();
    };
    pc.addEventListener('icegatheringstatechange', onState);
    const tid = setTimeout(finish, timeoutMs);
  });
}

async function onIncomingRtcAnswer(ans) {
  if (!ans || !ans.sdp || ans.offer_id !== _rtcState.currentOfferId) return;
  const pc = _rtcState.followerPc;
  if (!pc || pc.signalingState !== 'have-local-offer') return;
  try {
    await pc.setRemoteDescription({ type: 'answer', sdp: ans.sdp });
  } catch (_) {}
}

async function ensureFollowerRtcOffer() {
  if (typeof RTCPeerConnection === 'undefined') return;
  const cfg = getComputerSyncConfig();
  if (!cfg.followerShouldFollow || document.visibilityState !== 'visible') return;
  if (!isStaticOrigin() || !getCloudCreds()) return;
  if (_rtcState.p2pConnected) return;
  const existing = _rtcState.followerPc;
  if (existing && (existing.connectionState === 'connected' || existing.connectionState === 'connecting')) {
    if (Date.now() - _rtcState.lastOfferAt < 18000) return;
  }
  if (Date.now() - _rtcState.lastOfferAt < 18000) return;
  _rtcState.lastOfferAt = Date.now();

  try {
    if (_rtcState.followerDc) { try { _rtcState.followerDc.close(); } catch (_) {} }
    if (_rtcState.followerPc) { try { _rtcState.followerPc.close(); } catch (_) {} }
    const pc = new RTCPeerConnection(RTC_CFG);
    const dc = pc.createDataChannel('kmaths_qsync', { ordered: true });
    _rtcState.followerPc = pc;
    _rtcState.followerDc = dc;
    const offerId = makeUid('rtc');
    _rtcState.currentOfferId = offerId;

    const markClosed = () => {
      if (_rtcState.followerPc !== pc) return;
      if (_rtcState.p2pConnected) {
        _rtcState.p2pConnected = false;
        broadcastLocalSync({ rtc_connected: false });
      }
    };
    dc.onopen = () => {
      if (_rtcState.followerPc !== pc) return;
      _rtcState.p2pConnected = true;
      broadcastLocalSync({ rtc_connected: true });
    };
    dc.onclose = markClosed;
    dc.onerror = markClosed;
    dc.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg?.type === 'q' && msg.q) {
          applyFastIncomingQuestion(msg.q, msg.ts || nowIsoMs(), 'webrtc');
        }
      } catch (_) {}
    };
    pc.onconnectionstatechange = () => {
      if (['failed', 'disconnected', 'closed'].includes(pc.connectionState)) markClosed();
    };

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await gatherCompleteOrTimeout(pc, 750);
    if (_rtcState.followerPc !== pc) return;
    const creds = getCloudCreds();
    if (!creds) return;
    let cid = await ensureGistBeaconCid('kmaths_rtc_offer_v1', true);
    if (!cid) return;
    const offerPayload = {
      kmaths_rtc_offer_v1: 1,
      offer: { offer_id: offerId, ts: Date.now(), sdp: pc.localDescription.sdp },
    };
    const doPatch = (targetCid) => rawFetch(`https://api.github.com/gists/${creds.gist_id}/comments/${targetCid}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${creds.token}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ body: JSON.stringify(offerPayload) }),
    });
    let res = await doPatch(cid);
    if (res.status === 404) {
      _liveBeaconState.offerCid = 0;
      saveBeaconCidCache(creds.gist_id);
      cid = await ensureGistBeaconCid('kmaths_rtc_offer_v1', true);
      if (cid) await doPatch(cid);
    }
  } catch (_) {}
}

async function pollAndAnswerRtcOffer() {
  if (typeof RTCPeerConnection === 'undefined') return;
  if (_rtcState.offerPolling || _rtcState.p2pConnected) return;
  const cfg = getComputerSyncConfig();
  if (!cfg.senderShouldPublish || document.visibilityState !== 'visible') return;
  _rtcState.offerPolling = true;
  try {
    let offer = null;
    if (isStaticOrigin()) {
      const creds = getCloudCreds();
      if (!creds || navigator.onLine === false) return;
      const cid = await ensureGistBeaconCid('kmaths_rtc_offer_v1', false);
      if (!cid) return;
      const headers = {
        Authorization: `Bearer ${creds.token}`,
        Accept: 'application/vnd.github+json',
      };
      if (_liveBeaconState.offerEtag) headers['If-None-Match'] = _liveBeaconState.offerEtag;
      const res = await rawFetch(`https://api.github.com/gists/${creds.gist_id}/comments/${cid}`, { headers, cache: 'no-store' });
      if (res.status === 304) return;
      if (res.status === 404) {
        _liveBeaconState.offerCid = 0;
        _liveBeaconState.offerEtag = '';
        saveBeaconCidCache(creds.gist_id);
        return;
      }
      if (!res.ok) return;
      const et = res.headers.get('ETag');
      if (et) _liveBeaconState.offerEtag = et;
      const comment = await res.json();
      const bs = (comment?.body || '').trim();
      const parsed = bs.startsWith('{') ? JSON.parse(bs) : null;
      offer = parsed?.offer || null;
    } else if (mem.activeAccount?.is_owner) {
      const res = await rawFetch('/api/live-rtc/offer', { cache: 'no-store' }).catch(() => null);
      if (res && res.ok) {
        const d = await res.json();
        offer = d?.offer || null;
      }
    }
    if (!offer || !offer.offer_id || !offer.sdp) return;
    if (offer.offer_id === _rtcState.lastAnsweredOfferId) return;
    if (offer.ts && (Date.now() - Number(offer.ts)) > 300000) return;
    _rtcState.lastAnsweredOfferId = offer.offer_id;

    if (_rtcState.senderDc) { try { _rtcState.senderDc.close(); } catch (_) {} }
    if (_rtcState.senderPc) { try { _rtcState.senderPc.close(); } catch (_) {} }
    const pc = new RTCPeerConnection(RTC_CFG);
    _rtcState.senderPc = pc;
    const markClosed = () => {
      if (_rtcState.senderPc !== pc) return;
      if (_rtcState.p2pConnected) {
        _rtcState.p2pConnected = false;
        broadcastLocalSync({ rtc_connected: false });
      }
    };
    pc.ondatachannel = (ev) => {
      const ch = ev.channel;
      _rtcState.senderDc = ch;
      ch.onopen = () => {
        if (_rtcState.senderPc !== pc) return;
        _rtcState.p2pConnected = true;
        if (mem.activeQid) {
          try { ch.send(JSON.stringify({ type: 'q', q: mem.activeQid, ts: _cloudState.activeQidTs || nowIso() })); } catch (_) {}
        }
        broadcastLocalSync({ rtc_connected: true });
      };
      ch.onclose = markClosed;
      ch.onerror = markClosed;
    };
    pc.onconnectionstatechange = () => {
      if (['failed', 'disconnected', 'closed'].includes(pc.connectionState)) markClosed();
    };
    await pc.setRemoteDescription({ type: 'offer', sdp: offer.sdp });
    const ans = await pc.createAnswer();
    await pc.setLocalDescription(ans);
    await gatherCompleteOrTimeout(pc, 750);
    const ansObj = { offer_id: offer.offer_id, ts: Date.now(), sdp: pc.localDescription.sdp };
    if (isStaticOrigin()) {
      await pushLiveBeaconDirect(mem.activeQid || '', _cloudState.activeQidTs || '', ansObj);
    } else {
      await rawFetch('/api/live-rtc/answer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rtc_answer: ansObj }),
      }).catch(() => {});
    }
  } catch (_) {
  } finally {
    _rtcState.offerPolling = false;
  }
}

export async function pollComputerQuestionNow() {
  if (isStaticOrigin()) {
    if (getCloudCreds()) {
      await pullLiveBeaconDirect(false).catch(() => null);
      ensureFollowerRtcOffer().catch(() => {});
    }
    const savedPc = (() => {
      try { return (localStorage.getItem(LS_PC_URL_KEY) || '').trim().replace(/\/+$/, ''); } catch (_) { return ''; }
    })();
    const pcBase = savedPc || (mem.activeAccount?.is_owner ? 'http://127.0.0.1:5050' : '');
    if (pcBase) {
      try {
        const ctrl = new AbortController();
        const tid = setTimeout(() => ctrl.abort(), 800);
        const r = await rawFetch(`${pcBase}/api/sync-state`, { signal: ctrl.signal, cache: 'no-store' });
        clearTimeout(tid);
        if (r && r.ok) {
          const ss = await r.json();
          const rQid = (ss.active_question_id || '').trim();
          const rTs = (ss.active_question_ts || '').trim();
          if (rQid) applyFastIncomingQuestion(rQid, rTs, 'lan');
        }
      } catch (_) {}
    }
  } else {
    try {
      const r = await rawFetch('/api/sync-state', { cache: 'no-store' });
      if (r && r.ok) {
        const ss = await r.json();
        const rQid = (ss.active_question_id || '').trim();
        const rTs = (ss.active_question_ts || '').trim();
        if (rQid) {
          mem.activeQid = rQid;
          if (rTs) _cloudState.activeQidTs = rTs;
          try {
            localStorage.setItem(LS_ACTIVE_QID_KEY, mem.activeQid);
            if (rTs) localStorage.setItem(LS_ACTIVE_QTS_KEY, rTs);
          } catch (_) {}
          broadcastLocalSync({
            active_question_id: mem.activeQid,
            active_question_ts: _cloudState.activeQidTs || '',
            board_rev: Number(ss.board_rev || mem.boardRev),
          });
        }
      }
    } catch (_) {}
  }
  return getActiveSyncedQuestion();
}

let _followerPollStarted = false;
function startFollowerFastPollLoop() {
  if (_followerPollStarted) return;
  _followerPollStarted = true;
  const tick = async () => {
    const cfg = getComputerSyncConfig();
    if (cfg.followerShouldFollow && document.visibilityState === 'visible') {
      await pollComputerQuestionNow().catch(() => {});
    }
    const nextMs = (cfg.followerShouldFollow && _rtcState.p2pConnected) ? 4500 : 650;
    setTimeout(tick, nextMs);
  };
  setTimeout(tick, 400);

  const wakeNow = () => {
    const cfg = getComputerSyncConfig();
    if (cfg.followerShouldFollow && document.visibilityState === 'visible') {
      pollComputerQuestionNow().catch(() => {});
    }
  };
  window.addEventListener('focus', wakeNow);
  window.addEventListener('pageshow', wakeNow);
  document.addEventListener('visibilitychange', wakeNow);

  // Sender polls for follower WebRTC offers while P2P isn't connected
  setInterval(() => {
    const cfg = getComputerSyncConfig();
    if (cfg.senderShouldPublish && !_rtcState.p2pConnected && document.visibilityState === 'visible') {
      pollAndAnswerRtcOffer().catch(() => {});
    }
  }, 3000);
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
  // Flush pending saves immediately when the tab is hidden / closed
  const flush = () => {
    if (getCloudCreds() && mem.outboxDirty) pushCloudGist().catch(() => {});
  };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
  window.addEventListener('pagehide', flush);
  setInterval(() => { if (mem.outboxDirty) flush(); }, 20000);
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
    const reg = await navigator.serviceWorker.register(swUrl, { scope: scopeUrl, updateViaCache: 'none' });
    reg.update().catch(() => {});
  } catch (_) {}
}

// Install fetch wrapper synchronously at module load so NO initial API call can slip past!
installFetchWrapper();

export async function initOfflineEngine() {
  if (_initPromise) return _initPromise;
  _initPromise = (async () => {
    mem.initialized = true;
    try { navigator.storage?.persist?.(); } catch (_) {}
    await initAccountsAndMigrate();
    startStaticImageObserver();
    registerServiceWorker();

    if (!isStaticOrigin()) {
      try {
        const hdrs = getBackendSessionToken() ? { 'X-Kmaths-Session': getBackendSessionToken() } : {};
        const probe = await rawFetch('/api/sync-state', { headers: hdrs });
        mem.backendReachable = probe.ok;
        if (probe.ok) {
          const stRes = await rawFetch('/api/auth/status', { headers: hdrs }).catch(() => null);
          if (stRes && stRes.ok) {
            const stData = await stRes.json();
            if (stData?.account) {
              mem.activeAccount = toPublicAccount(stData.account);
              await loadUserTablesFromIdb(mem.activeAccount.id);
            }
          }
          if (mem.outboxDirty) {
            await syncWithPcNow(window.location.origin).catch(() => {});
          } else {
            const br = await rawFetch('/api/offline-bundle', { headers: hdrs });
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
      // ONLY auto-probe localhost:5050 when signed into the Owner account (never for Guest / friends!)
      if (mem.activeAccount?.is_owner) {
        try {
          const ctrl = new AbortController();
          const tid = setTimeout(() => ctrl.abort(), 1500);
          const pcRes = await rawFetch('http://127.0.0.1:5050/api/cloud-sync-status', { signal: ctrl.signal });
          clearTimeout(tid);
          if (pcRes && pcRes.ok) {
            const st = await pcRes.json();
            if (st?.pair_url && !getCloudCreds()) {
              await pairWithLink(st.pair_url).catch(() => {});
            }
            if (st?.ok) {
              await syncWithPcNow('http://127.0.0.1:5050').catch(() => {});
            }
          }
        } catch (_) {}
      }

      const creds = getCloudCreds();
      const catPromise = ensureCatalogLoaded().catch(() => {});
      ensureSourcePdfMapLoaded().then(() => {
        if (typeof mem.scanStaticDom === 'function') mem.scanStaticDom(document.body);
      }).catch(() => {});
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
    startFollowerFastPollLoop();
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
  pairWithLink,
  connectPersonalGithubSync,
  getPersonalPairingLink,
  disconnectCloudSync,
  pullCloudGist,
  pushCloudGist,
  exportOfflineSyncPayload,
  importOfflineSyncPayload,
  isTouchTabletDevice,
  getComputerSyncConfig,
  setComputerSyncConfig,
  pollComputerQuestionNow,
  getActiveSyncedQuestion,
  publishActiveQuestionInstant,
  pushLiveBeaconDirect,
  pullLiveBeaconDirect,
};
