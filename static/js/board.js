// Standalone squared-paper drawing board:
// 0ms desynchronized wet-ink layer, Apple Pencil + capacitive stylus palm rejection,
// kinetic 1F/2F touch scroll & pinch-zoom, and PC/iPad offline + Split-View sync.

import { broadcastLocalSync, initOfflineEngine, isStandaloneHost, onLocalSync } from './offline_engine.js';

const LOGICAL_WIDTH = 1040;
const BASE_Q_WIDTH = 640;
const DEFAULT_Q_SCALE = 0.78;
const MIN_Q_SCALE = 0.30;
const MAX_Q_SCALE = 1.60;
const HOLD_SELECT_MS = 280;
const MIN_ZOOM = 0.5;
const MAX_ZOOM = 2.5;
const PEN_PALM_COOLDOWN_MS = 400;
const STYLUS_MAX_WIDTH = 28;
const STYLUS_MAX_RADIUS = 15;
const TWO_FINGER_CHORD_MS = 75;
const TWO_FINGER_CANCEL_MOVE_PX = 8;

function escHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function trackLabel(track) {
  return {
    step: 'STEP',
    alevel_fm: 'Further Maths',
    alevel_maths: 'A-Level Maths',
    aea: 'AEA',
    interview: 'Oxbridge Interviews',
    cambridge_ia: 'Cambridge IA',
  }[track] || track || '';
}

function formatMarkdownMath(text) {
  if (!text) return '';
  const stash = [];
  let s = text.replace(/\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|(?<!\\)\$(?!\$)(?:\\.|[^$\\])+\$/g, (m) => {
    stash.push(m);
    return `@@M${stash.length - 1}@@`;
  });
  const imgs = [];
  s = s.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_, alt, url) => {
    imgs.push(`<div style="margin:10px 0;text-align:center;"><img src="${escHtml(url.trim())}" alt="${escHtml(alt || 'Diagram')}" style="max-width:100%;height:auto;border-radius:6px;border:1px solid #e2e8f0;background:#fff;padding:4px;" /></div>`);
    return `\n\n@@IMG${imgs.length - 1}@@\n\n`;
  });
  s = s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>');
  const paras = s
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => (p.startsWith('@@IMG') ? p : `<p>${p.replace(/\n/g, '<br>')}</p>`));
  let out = paras.join('');
  imgs.forEach((h, i) => { out = out.replace(`@@IMG${i}@@`, () => h); });
  stash.forEach((m, i) => { out = out.replace(`@@M${i}@@`, () => m); });
  return out;
}

function renderMathIn(el) {
  if (!el || !window.renderMathInElement) return;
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

async function api(url, opts = {}) {
  const res = await fetch(url, opts);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

const urlParams = new URLSearchParams(window.location.search);
const initialQidParam = (urlParams.get('qid') || '').trim();

let savedStylusMode = 'pencil';
let savedQScale = DEFAULT_Q_SCALE;
let savedQScaleMap = {};
try {
  const m = localStorage.getItem('kmaths_stylus_mode');
  if (m === 'pencil' || m === 'stylus') savedStylusMode = m;
  const qs = Number(localStorage.getItem('kmaths_board_qscale'));
  if (qs >= MIN_Q_SCALE && qs <= MAX_Q_SCALE) savedQScale = qs;
  const rawMap = localStorage.getItem('kmaths_board_qscale_map');
  if (rawMap) savedQScaleMap = JSON.parse(rawMap) || {};
} catch (_) {}

const boardState = {
  questionId: initialQidParam,
  question: null,
  strokes: [],
  redoStack: [],
  canvasHeight: 2400,
  gridSize: 24,
  zoom: 1.0,
  qScale: savedQScale,
  qPosX: 20,
  qSelected: false,
  qHoldTimer: null,
  qHoldMeta: null,
  qResizeDrag: null,
  qMoveDrag: null,
  tool: 'pen', // pen | highlighter | eraser | pan
  stylusMode: savedStylusMode, // pencil | stylus
  color: '#111827',
  lineWidth: 3.5,
  followPc: !initialQidParam,
  qMode: 'latex',
  boardRev: 0,
  assetHash: null,
  activeStroke: null,
  activePointerId: null,
  activePointerType: null, // 'pen' | 'touch' | 'mouse'
  activeStartScreen: null,
  activeStartTime: 0,
  activeMovedPx: 0,
  wetDirtyRect: null,
  lastPenTime: -1e9,
  lastStylusTouch: { time: -1e9, x: 0, y: 0, radius: 0 },
  touchRadiusSamples: [],
  touchPoints: new Map(),
  panGesture: null, // { mode: '1f'|'2f', lastX, lastY, lastMidX, lastMidY, lastDist, vx, vy, lastMoveTs }
  inertiaRaf: 0,
  mousePan: null,
  rafPending: false,
  saveTimer: null,
  dirty: false,
  detectedHardwarePen: false,
};

const viewport = document.getElementById('board-viewport');
const sheet = document.getElementById('board-sheet');
const gridCanvas = document.getElementById('board-grid-canvas');
const inkCanvas = document.getElementById('board-ink-canvas');
const wetCanvas = document.getElementById('board-wet-canvas');
const qWrap = document.getElementById('board-question-wrap');
const qBox = document.getElementById('board-question-box');
const qScaler = document.getElementById('board-question-scaler');
const bqScaleLabel = document.getElementById('bq-scale-label');
const bqScaleResetBtn = document.getElementById('bq-scale-reset');
const bqScaleDoneBtn = document.getElementById('bq-scale-done');
const bqMeta = document.getElementById('bq-meta');
const bqTitle = document.getElementById('bq-title');
const bqBody = document.getElementById('bq-body');
const syncStatus = document.getElementById('board-sync-status');
const inputBadge = document.getElementById('board-input-badge');

const gridCtx = gridCanvas.getContext('2d');
const inkCtx = inkCanvas.getContext('2d');
const wetCtx = wetCanvas.getContext('2d', { desynchronized: true }) || wetCanvas.getContext('2d');

function setStatus(txt) {
  if (syncStatus) syncStatus.textContent = txt;
}

function updateInputBadge(custom = '') {
  if (!inputBadge) return;
  if (custom) {
    inputBadge.textContent = custom;
    return;
  }
  if (boardState.tool === 'pan') {
    inputBadge.textContent = 'Hand Scroll';
    return;
  }
  if (boardState.stylusMode === 'stylus') {
    inputBadge.textContent = 'Stylus (2F Scroll)';
  } else {
    inputBadge.textContent = boardState.detectedHardwarePen ? 'Apple Pencil Active' : 'Pencil (1F Scroll)';
  }
}

function updateStylusModeUI() {
  document.getElementById('btn-mode-pencil')?.classList.toggle('active', boardState.stylusMode === 'pencil');
  document.getElementById('btn-mode-stylus')?.classList.toggle('active', boardState.stylusMode === 'stylus');
  wetCanvas.classList.toggle('pan-cursor', boardState.tool === 'pan');
  updateInputBadge();
}

function setStylusMode(mode, persist = true) {
  if (mode !== 'pencil' && mode !== 'stylus') return;
  boardState.stylusMode = mode;
  if (persist) {
    try { localStorage.setItem('kmaths_stylus_mode', mode); } catch (_) {}
  }
  updateStylusModeUI();
}

function getDpr() {
  return Math.min(window.devicePixelRatio || 1, 2.5);
}

function persistQuestionScale(qid = boardState.questionId) {
  try {
    localStorage.setItem('kmaths_board_qscale', String(Math.round(boardState.qScale * 1000) / 1000));
    if (qid) {
      savedQScaleMap[qid] = {
        scale: Math.round(boardState.qScale * 1000) / 1000,
        posX: Math.round(boardState.qPosX),
      };
      localStorage.setItem('kmaths_board_qscale_map', JSON.stringify(savedQScaleMap));
    }
  } catch (_) {}
}

function loadQuestionScalePrefs(qid) {
  const entry = qid && savedQScaleMap[qid];
  if (entry && typeof entry === 'object') {
    boardState.qScale = Math.max(MIN_Q_SCALE, Math.min(MAX_Q_SCALE, Number(entry.scale || savedQScale)));
    boardState.qPosX = Math.max(8, Number(entry.posX ?? 20));
  } else {
    let curDefault = DEFAULT_Q_SCALE;
    try {
      const ds = Number(localStorage.getItem('kmaths_board_qscale'));
      if (ds >= MIN_Q_SCALE && ds <= MAX_Q_SCALE) curDefault = ds;
    } catch (_) {}
    boardState.qScale = curDefault;
    boardState.qPosX = 20;
  }
}

function setQSelected(sel) {
  boardState.qSelected = Boolean(sel);
  qBox?.classList.toggle('q-selected', boardState.qSelected);
}

function setQuestionScale(nextScale, persist = true) {
  const clamped = Math.max(MIN_Q_SCALE, Math.min(MAX_Q_SCALE, nextScale));
  boardState.qScale = Math.round(clamped * 1000) / 1000;
  updateQuestionLayout();
  renderAllLayersSync();
  if (persist) persistQuestionScale();
}

function updateQuestionLayout() {
  const z = boardState.zoom;
  const qs = boardState.qScale || DEFAULT_Q_SCALE;
  const effScale = z * qs;
  const sheetW = Math.max(viewport.clientWidth, Math.round(LOGICAL_WIDTH * z));
  const sheetH = Math.round(boardState.canvasHeight * z);
  sheet.style.width = `${sheetW}px`;
  sheet.style.height = `${sheetH}px`;

  qScaler.classList.toggle('scan-mode', boardState.qMode === 'image');
  const naturalH = qScaler.offsetHeight || 160;
  const boxW = Math.round(BASE_Q_WIDTH * effScale);
  const boxH = Math.round(naturalH * effScale);
  const maxLeft = Math.max(8, sheetW - boxW - 8);
  const boxLeft = Math.max(8, Math.min(maxLeft, Math.round(boardState.qPosX * z)));

  if (qBox) {
    qBox.style.left = `${boxLeft}px`;
    qBox.style.top = `${Math.round(12 * z)}px`;
    qBox.style.width = `${boxW}px`;
    qBox.style.height = `${boxH}px`;
  }
  qScaler.style.transform = `scale(${effScale})`;
  qWrap.style.height = `${Math.ceil(boxH + 24 * z)}px`;
  document.getElementById('btn-zoom-reset').textContent = `${Math.round(z * 100)}%`;
  if (bqScaleLabel) bqScaleLabel.textContent = `${Math.round(qs * 100)}%`;
}

function sizeCanvases() {
  const dpr = getDpr();
  const w = viewport.clientWidth || window.innerWidth;
  const h = viewport.clientHeight || window.innerHeight;
  const pw = Math.round(w * dpr);
  const ph = Math.round(h * dpr);
  for (const c of [gridCanvas, inkCanvas, wetCanvas]) {
    if (c.width !== pw || c.height !== ph) {
      c.width = pw;
      c.height = ph;
      c.style.width = `${w}px`;
      c.style.height = `${h}px`;
    }
  }
}

function getSheetOffset(targetCanvas = gridCanvas) {
  const sheetRect = sheet.getBoundingClientRect();
  const canRect = targetCanvas.getBoundingClientRect();
  return {
    ox: sheetRect.left - canRect.left,
    oy: sheetRect.top - canRect.top,
  };
}

function renderGrid() {
  sizeCanvases();
  const dpr = getDpr();
  gridCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  gridCtx.clearRect(0, 0, gridCanvas.width, gridCanvas.height);

  const { ox, oy } = getSheetOffset(gridCanvas);
  const z = boardState.zoom;
  const stepPx = boardState.gridSize * z;
  if (stepPx < 4) return;

  const w = gridCanvas.width / dpr;
  const h = gridCanvas.height / dpr;

  const startCol = Math.floor(-ox / stepPx) - 1;
  const endCol = Math.ceil((w - ox) / stepPx) + 1;
  const startRow = Math.floor(-oy / stepPx) - 1;
  const endRow = Math.ceil((h - oy) / stepPx) + 1;

  gridCtx.beginPath();
  gridCtx.strokeStyle = '#eef2f7';
  gridCtx.lineWidth = 1;
  for (let c = startCol; c <= endCol; c++) {
    if (c % 5 === 0) continue;
    const x = Math.round(ox + c * stepPx) + 0.5;
    gridCtx.moveTo(x, 0);
    gridCtx.lineTo(x, h);
  }
  for (let r = startRow; r <= endRow; r++) {
    if (r % 5 === 0) continue;
    const y = Math.round(oy + r * stepPx) + 0.5;
    gridCtx.moveTo(0, y);
    gridCtx.lineTo(w, y);
  }
  gridCtx.stroke();

  gridCtx.beginPath();
  gridCtx.strokeStyle = '#dbe3ee';
  gridCtx.lineWidth = 1;
  for (let c = startCol; c <= endCol; c++) {
    if (c % 5 !== 0) continue;
    const x = Math.round(ox + c * stepPx) + 0.5;
    gridCtx.moveTo(x, 0);
    gridCtx.lineTo(x, h);
  }
  for (let r = startRow; r <= endRow; r++) {
    if (r % 5 !== 0) continue;
    const y = Math.round(oy + r * stepPx) + 0.5;
    gridCtx.moveTo(0, y);
    gridCtx.lineTo(w, y);
  }
  gridCtx.stroke();
}

function drawStrokePath(ctx, st, extraTip = null) {
  const basePts = st.points;
  if (!basePts || !basePts.length) return;
  const pts = extraTip ? [...basePts, extraTip] : basePts;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = st.color || '#111827';
  ctx.lineWidth = st.width || 3.5;
  ctx.globalAlpha = st.alpha ?? 1.0;

  ctx.beginPath();
  if (pts.length === 1) {
    ctx.fillStyle = ctx.strokeStyle;
    ctx.arc(pts[0].x, pts[0].y, (st.width || 3.5) / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i].x + pts[i + 1].x) * 0.5;
    const my = (pts[i].y + pts[i + 1].y) * 0.5;
    ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
  }
  const last = pts[pts.length - 1];
  ctx.lineTo(last.x, last.y);
  ctx.stroke();
  ctx.restore();
}

function renderInk() {
  sizeCanvases();
  const dpr = getDpr();
  inkCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  inkCtx.clearRect(0, 0, inkCanvas.width, inkCanvas.height);

  const { ox, oy } = getSheetOffset(inkCanvas);
  inkCtx.save();
  inkCtx.translate(ox, oy);
  inkCtx.scale(boardState.zoom, boardState.zoom);
  for (const st of boardState.strokes) {
    drawStrokePath(inkCtx, st);
  }
  inkCtx.restore();
}

function appendStrokeToDryInk(st) {
  if (!st || !st.points?.length) return;
  sizeCanvases();
  const dpr = getDpr();
  const { ox, oy } = getSheetOffset(inkCanvas);
  inkCtx.save();
  inkCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  inkCtx.translate(ox, oy);
  inkCtx.scale(boardState.zoom, boardState.zoom);
  drawStrokePath(inkCtx, st);
  inkCtx.restore();
}

function clearWetCanvas() {
  const dpr = getDpr();
  wetCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (boardState.wetDirtyRect) {
    const r = boardState.wetDirtyRect;
    wetCtx.clearRect(r.x, r.y, r.w, r.h);
    boardState.wetDirtyRect = null;
  } else {
    wetCtx.clearRect(0, 0, wetCanvas.width / dpr, wetCanvas.height / dpr);
  }
}

function renderWetStrokeSync(predictedTip = null) {
  sizeCanvases();
  const dpr = getDpr();
  const wCss = wetCanvas.width / dpr;
  const hCss = wetCanvas.height / dpr;

  wetCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (boardState.wetDirtyRect) {
    const prev = boardState.wetDirtyRect;
    wetCtx.clearRect(prev.x, prev.y, prev.w, prev.h);
    boardState.wetDirtyRect = null;
  } else {
    wetCtx.clearRect(0, 0, wCss, hCss);
  }

  const st = boardState.activeStroke;
  if (!st || !st.points?.length) return;

  const { ox, oy } = getSheetOffset(wetCanvas);
  const z = boardState.zoom;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const expandBounds = (pt) => {
    const sx = ox + pt.x * z;
    const sy = oy + pt.y * z;
    if (sx < minX) minX = sx;
    if (sy < minY) minY = sy;
    if (sx > maxX) maxX = sx;
    if (sy > maxY) maxY = sy;
  };
  for (const p of st.points) expandBounds(p);
  if (predictedTip) expandBounds(predictedTip);

  const pad = Math.ceil((st.width || 3.5) * z + 12);
  const rx = Math.max(0, Math.floor(minX - pad));
  const ry = Math.max(0, Math.floor(minY - pad));
  const rw = Math.min(wCss - rx, Math.ceil(maxX + pad) - rx);
  const rh = Math.min(hCss - ry, Math.ceil(maxY + pad) - ry);
  boardState.wetDirtyRect = rw > 0 && rh > 0 ? { x: rx, y: ry, w: rw, h: rh } : null;

  wetCtx.save();
  wetCtx.translate(ox, oy);
  wetCtx.scale(z, z);
  drawStrokePath(wetCtx, st, predictedTip);
  wetCtx.restore();
}

function renderAllLayersSync() {
  renderGrid();
  renderInk();
  if (boardState.activeStroke) renderWetStrokeSync();
  else clearWetCanvas();
}

function scheduleRender() {
  if (boardState.rafPending) return;
  boardState.rafPending = true;
  requestAnimationFrame(() => {
    boardState.rafPending = false;
    renderAllLayersSync();
  });
}

function renderQuestionCard() {
  const q = boardState.question;
  if (!q) {
    bqMeta.innerHTML = '';
    bqTitle.textContent = 'No question loaded';
    bqBody.innerHTML = '<p>Open any question on the kmaths Study Studio or pick one using Switch Question.</p>';
    updateQuestionLayout();
    scheduleRender();
    return;
  }

  const scanCandidates = (q.full_scan_images && q.full_scan_images.length) ? q.full_scan_images : (q.crop_images || []);
  const hasScan = scanCandidates.length > 0;
  const hasLatex = Boolean(q.latex_question);
  const modeBtn = document.getElementById('btn-q-mode');

  if (hasScan && hasLatex) {
    modeBtn.classList.remove('hidden');
    modeBtn.textContent = boardState.qMode === 'image' ? 'Modern Font' : 'Original Scan';
  } else {
    modeBtn.classList.add('hidden');
  }
  if (!hasLatex && hasScan) boardState.qMode = 'image';

  bqMeta.innerHTML = `
    <span class="bq-pill">${escHtml(trackLabel(q.track))}</span>
    ${q.board ? `<span class="bq-pill gray">${escHtml(q.board)}</span>` : ''}
    ${q.module ? `<span class="bq-pill gray">${escHtml(q.module)}</span>` : ''}
    ${q.marks ? `<span class="bq-pill gray">${q.marks} marks</span>` : ''}
  `;
  bqTitle.textContent = q.title || q.id;

  if (boardState.qMode === 'image' && hasScan) {
    const toUrl = (r) => (r.startsWith('diagrams/') ? `/api/diagrams/${r.slice(9)}` : `/api/crops/${r.replace(/^crops\//, '')}`);
    bqBody.innerHTML = scanCandidates.map((r) => `<img src="${escHtml(toUrl(r))}" alt="${escHtml(q.title)}" />`).join('');
    bqBody.querySelectorAll('img').forEach((im) => im.addEventListener('load', () => { updateQuestionLayout(); scheduleRender(); }));
  } else {
    bqBody.innerHTML = formatMarkdownMath(q.latex_question || q.plain_text || '');
    renderMathIn(bqBody);
    bqBody.querySelectorAll('img').forEach((im) => {
      im.addEventListener('load', () => { updateQuestionLayout(); scheduleRender(); });
    });
  }

  requestAnimationFrame(() => {
    updateQuestionLayout();
    scheduleRender();
  });
}

async function saveBoardNow() {
  if (!boardState.questionId) return;
  if (boardState.saveTimer) {
    clearTimeout(boardState.saveTimer);
    boardState.saveTimer = null;
  }
  boardState.dirty = false;
  setStatus('Saving...');
  try {
    const res = await api(`/api/board/${encodeURIComponent(boardState.questionId)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        strokes: boardState.strokes,
        canvas_height: boardState.canvasHeight,
        grid_size: boardState.gridSize,
      }),
    });
    boardState.boardRev = res.board_rev || boardState.boardRev;
    broadcastLocalSync({ board_rev: boardState.boardRev, saved_qid: boardState.questionId });
    setStatus(isStandaloneHost() ? 'Saved Local' : 'Synced');
  } catch (_) {
    setStatus('Retry needed');
  }
}

function scheduleSave() {
  boardState.dirty = true;
  setStatus('Editing...');
  if (boardState.saveTimer) clearTimeout(boardState.saveTimer);
  boardState.saveTimer = setTimeout(saveBoardNow, 300);
}

async function loadBoardSession(qid = '', scrollToTop = true) {
  if (boardState.dirty && boardState.questionId) {
    await saveBoardNow();
  }
  setStatus('Loading...');
  const qs = qid ? `?qid=${encodeURIComponent(qid)}` : '';
  const data = await api(`/api/board/session${qs}`);
  boardState.questionId = data.question_id || '';
  boardState.question = data.question || null;
  boardState.strokes = Array.isArray(data.board?.strokes) ? data.board.strokes : [];
  boardState.redoStack = [];
  boardState.canvasHeight = Number(data.board?.canvas_height || 2400);
  boardState.gridSize = Number(data.board?.grid_size || 24);
  boardState.boardRev = Number(data.board_rev || boardState.boardRev);
  boardState.qMode = (boardState.question?.render_mode === 'image' && !boardState.question?.latex_question) ? 'image' : 'latex';
  loadQuestionScalePrefs(boardState.questionId);
  setQSelected(false);
  document.getElementById('grid-size-sel').value = String(boardState.gridSize);

  const openAppEl = document.getElementById('btn-open-app');
  if (openAppEl && boardState.questionId) {
    const baseHref = (window.KMATHS_STATIC_HOST || window.location.pathname.endsWith('board.html')) ? './index.html' : '/';
    openAppEl.href = `${baseHref}#solve/${encodeURIComponent(boardState.questionId)}`;
  }

  renderQuestionCard();
  if (scrollToTop) viewport.scrollTo({ top: 0, left: 0 });
  setStatus(isStandaloneHost() ? 'Saved Local' : 'Synced');
}

function clientToLogical(clientX, clientY) {
  const sheetRect = sheet.getBoundingClientRect();
  return {
    x: (clientX - sheetRect.left) / boardState.zoom,
    y: (clientY - sheetRect.top) / boardState.zoom,
  };
}

function distToSegmentSq(p, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return (p.x - a.x) ** 2 + (p.y - a.y) ** 2;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  const px = a.x + t * dx;
  const py = a.y + t * dy;
  return (p.x - px) ** 2 + (p.y - py) ** 2;
}

function eraseNearPoint(pt) {
  const thresh = (14 / boardState.zoom) ** 2;
  const before = boardState.strokes.length;
  boardState.strokes = boardState.strokes.filter((st) => {
    const pts = st.points || [];
    if (!pts.length) return false;
    if (pts.length === 1) {
      return ((pt.x - pts[0].x) ** 2 + (pt.y - pts[0].y) ** 2) > thresh;
    }
    for (let i = 0; i < pts.length - 1; i++) {
      if (distToSegmentSq(pt, pts[i], pts[i + 1]) <= thresh) return false;
    }
    return true;
  });
  return boardState.strokes.length !== before;
}

function simplifyStrokePoints(pts) {
  if (!pts || pts.length <= 3) return pts;
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const prev = out[out.length - 1];
    if (Math.hypot(pts[i].x - prev.x, pts[i].y - prev.y) >= 0.55) {
      out.push(pts[i]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

function setZoom(nextZoom, focalClientX = null, focalClientY = null, syncRender = false) {
  const clamped = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, nextZoom));
  if (Math.abs(clamped - boardState.zoom) < 0.002) return;

  const vpRect = viewport.getBoundingClientRect();
  const fx = focalClientX ?? (vpRect.left + vpRect.width * 0.5);
  const fy = focalClientY ?? (vpRect.top + vpRect.height * 0.4);
  const logicalAnchor = clientToLogical(fx, fy);

  boardState.zoom = clamped;
  updateQuestionLayout();

  const newSheetRect = sheet.getBoundingClientRect();
  const desiredScreenX = newSheetRect.left + logicalAnchor.x * boardState.zoom;
  const desiredScreenY = newSheetRect.top + logicalAnchor.y * boardState.zoom;
  viewport.scrollLeft += desiredScreenX - fx;
  viewport.scrollTop += desiredScreenY - fy;
  if (syncRender) renderAllLayersSync();
  else scheduleRender();
}

// ---------------------------------------------------------------------------
// Stylus / Apple Pencil / Palm Rejection / Kinetic Scroll & Pinch-Zoom Engine
// ---------------------------------------------------------------------------
function stopKineticInertia() {
  if (boardState.inertiaRaf) {
    cancelAnimationFrame(boardState.inertiaRaf);
    boardState.inertiaRaf = 0;
  }
}

function startKineticInertia(vx, vy) {
  stopKineticInertia();
  let velX = Math.max(-3.2, Math.min(3.2, vx));
  let velY = Math.max(-3.2, Math.min(3.2, vy));
  if (Math.hypot(velX, velY) < 0.08) return;
  let lastT = performance.now();
  const step = (now) => {
    const dt = Math.min(40, Math.max(4, now - lastT));
    lastT = now;
    const prevSL = viewport.scrollLeft;
    const prevST = viewport.scrollTop;
    viewport.scrollLeft = prevSL - velX * dt;
    viewport.scrollTop = prevST - velY * dt;
    renderAllLayersSync();
    const decay = Math.pow(0.95, dt / 16.67);
    velX *= decay;
    velY *= decay;
    if (Math.hypot(velX, velY) > 0.03) {
      boardState.inertiaRaf = requestAnimationFrame(step);
    } else {
      boardState.inertiaRaf = 0;
    }
  };
  boardState.inertiaRaf = requestAnimationFrame(step);
}

// Track iOS Touch.touchType === 'stylus' and contact radii directly from TouchEvent
wetCanvas.addEventListener('touchstart', (ev) => {
  ev.preventDefault(); // Prevent iPadOS Safari Scribble & native pan hijack
  const now = performance.now();
  boardState.touchRadiusSamples = [];
  for (const t of ev.touches) {
    const rad = Math.max(t.radiusX || 0, t.radiusY || 0);
    boardState.touchRadiusSamples.push({ x: t.clientX, y: t.clientY, radius: rad, time: now });
    if (t.touchType === 'stylus') {
      boardState.lastStylusTouch = { time: now, x: t.clientX, y: t.clientY, radius: rad };
    }
  }
}, { passive: false });

wetCanvas.addEventListener('touchmove', (ev) => {
  ev.preventDefault(); // Always suppress Safari rubber-band / scroll hijack over canvas
  const now = performance.now();
  for (const t of ev.changedTouches) {
    if (t.touchType === 'stylus') {
      boardState.lastStylusTouch = {
        time: now,
        x: t.clientX,
        y: t.clientY,
        radius: Math.max(t.radiusX || 0, t.radiusY || 0),
      };
    }
  }
}, { passive: false });

function lookupTouchRadius(e) {
  const now = performance.now();
  let best = 0;
  for (const s of boardState.touchRadiusSamples) {
    if (now - s.time < 120 && Math.hypot(e.clientX - s.x, e.clientY - s.y) < 36) {
      best = Math.max(best, s.radius);
    }
  }
  return best;
}

function isHardwarePen(e) {
  if (e.pointerType === 'pen') return true;
  if (e.pointerType === 'touch') {
    const st = boardState.lastStylusTouch;
    if (performance.now() - st.time < 100 && Math.hypot(e.clientX - st.x, e.clientY - st.y) < 36) {
      return true;
    }
  }
  return false;
}

function isWidePalmContact(e) {
  const w = Number(e.width || 0);
  const h = Number(e.height || 0);
  const rad = lookupTouchRadius(e);
  return w > STYLUS_MAX_WIDTH || h > STYLUS_MAX_WIDTH || rad > STYLUS_MAX_RADIUS;
}

function beginStroke(pointerId, pointerType, e) {
  stopKineticInertia();
  boardState.activePointerId = pointerId;
  boardState.activePointerType = pointerType;
  boardState.activeStartScreen = { x: e.clientX, y: e.clientY };
  boardState.activeStartTime = performance.now();
  boardState.activeMovedPx = 0;
  try { wetCanvas.setPointerCapture?.(pointerId); } catch (_) {}

  const pt = clientToLogical(e.clientX, e.clientY);
  if (boardState.tool === 'eraser') {
    if (eraseNearPoint(pt)) {
      renderInk();
      scheduleSave();
    }
    return;
  }

  boardState.redoStack = [];
  boardState.activeStroke = {
    color: boardState.tool === 'highlighter' ? '#facc15' : boardState.color,
    width: boardState.tool === 'highlighter' ? Math.max(16, boardState.lineWidth * 4.5) : boardState.lineWidth,
    alpha: boardState.tool === 'highlighter' ? 0.34 : 1.0,
    points: [pt],
  };
  renderWetStrokeSync();
}

function cancelTentativeActiveStroke() {
  boardState.activeStroke = null;
  boardState.activePointerId = null;
  boardState.activePointerType = null;
  clearWetCanvas();
}

function initOneFingerPan() {
  stopKineticInertia();
  const pts = Array.from(boardState.touchPoints.values());
  if (pts.length !== 1) return;
  boardState.panGesture = {
    mode: '1f',
    lastX: pts[0].x,
    lastY: pts[0].y,
    vx: 0,
    vy: 0,
    lastMoveTs: performance.now(),
  };
}

function initTwoFingerGesture() {
  stopKineticInertia();
  const pts = Array.from(boardState.touchPoints.values());
  if (pts.length < 2) return;
  boardState.panGesture = {
    mode: '2f',
    lastMidX: (pts[0].x + pts[1].x) * 0.5,
    lastMidY: (pts[0].y + pts[1].y) * 0.5,
    lastDist: Math.max(8, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)),
    vx: 0,
    vy: 0,
    lastMoveTs: performance.now(),
  };
}

// Question box hold-and-drag-corner resize helpers
function hitTestRect(el, x, y, pad = 4) {
  if (!el) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad;
}

function getBoxCornerCoords(r, corner) {
  const isLeft = corner === 'nw' || corner === 'sw';
  const isTop = corner === 'nw' || corner === 'ne';
  return {
    cx: isLeft ? r.left : r.right,
    cy: isTop ? r.top : r.bottom,
    oppX: isLeft ? r.right : r.left,
    oppY: isTop ? r.bottom : r.top,
  };
}

function hitTestQuestionBox(clientX, clientY) {
  if (!qBox) return { inside: false };
  const r = qBox.getBoundingClientRect();
  if (!r.width || !r.height) return { inside: false };

  let handleCorner = null;
  if (boardState.qSelected) {
    let bestD = 30;
    for (const c of ['nw', 'ne', 'sw', 'se']) {
      const { cx, cy } = getBoxCornerCoords(r, c);
      const d = Math.hypot(clientX - cx, clientY - cy);
      if (d <= bestD) {
        bestD = d;
        handleCorner = c;
      }
    }
  }

  const inside = clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom;
  const rx = (clientX - r.left) / Math.max(1, r.width);
  const ry = (clientY - r.top) / Math.max(1, r.height);
  const nearestCorner = `${ry < 0.5 ? 'n' : 's'}${rx < 0.5 ? 'w' : 'e'}`;
  const { cx: ncx, cy: ncy } = getBoxCornerCoords(r, nearestCorner);
  const distNearest = Math.hypot(clientX - ncx, clientY - ncy);
  const inCornerZone = Boolean(
    handleCorner
    || distNearest <= 56
    || ((rx <= 0.34 || rx >= 0.66) && (ry <= 0.38 || ry >= 0.62)),
  );

  return { inside, r, handleCorner, nearestCorner, inCornerZone };
}

function startCornerResize(pointerId, corner, clientX, clientY) {
  if (!qBox) return;
  const r = qBox.getBoundingClientRect();
  const { oppX, oppY } = getBoxCornerCoords(r, corner);
  const startDist = Math.max(24, Math.hypot(clientX - oppX, clientY - oppY));
  const sheetRect = sheet.getBoundingClientRect();
  const anchorRightLogical = (r.right - sheetRect.left) / boardState.zoom;
  boardState.qResizeDrag = {
    pointerId,
    corner,
    oppX,
    oppY,
    startDist,
    startScale: boardState.qScale,
    anchorRightLogical,
  };
  try { wetCanvas.setPointerCapture?.(pointerId); } catch (_) {}
}

function clearQuestionHoldTimer() {
  if (boardState.qHoldTimer) {
    clearTimeout(boardState.qHoldTimer);
    boardState.qHoldTimer = null;
  }
  boardState.qHoldMeta = null;
}

function armQuestionHoldTimer(e, hit) {
  clearQuestionHoldTimer();
  const pointerId = e.pointerId;
  const startX = e.clientX;
  const startY = e.clientY;
  boardState.qHoldMeta = { pointerId, startX, startY };
  boardState.qHoldTimer = setTimeout(() => {
    boardState.qHoldTimer = null;
    const meta = boardState.qHoldMeta;
    boardState.qHoldMeta = null;
    if (!meta || meta.pointerId !== pointerId) return;

    // Cancel any tentative ink or scroll started before hold triggered
    if (boardState.activePointerId === pointerId) {
      cancelTentativeActiveStroke();
    }
    boardState.touchPoints.delete(pointerId);
    boardState.panGesture = null;
    if (boardState.mousePan?.id === pointerId) boardState.mousePan = null;

    const wasSelected = boardState.qSelected;
    setQSelected(true);
    if (hit.inCornerZone || wasSelected) {
      startCornerResize(pointerId, hit.handleCorner || hit.nearestCorner, meta.curX ?? startX, meta.curY ?? startY);
    } else {
      boardState.qMoveDrag = {
        pointerId,
        startX: meta.curX ?? startX,
        startPosX: boardState.qPosX,
      };
      try { wetCanvas.setPointerCapture?.(pointerId); } catch (_) {}
    }
  }, HOLD_SELECT_MS);
}

wetCanvas.addEventListener('pointerdown', (e) => {
  const penDetected = isHardwarePen(e);
  const now = performance.now();

  // 0. Priority: Question Resize HUD / Corner Handle Drag / Hold-to-Resize
  const qHit = hitTestQuestionBox(e.clientX, e.clientY);
  if (boardState.qSelected) {
    if (hitTestRect(bqScaleResetBtn, e.clientX, e.clientY, 6)) {
      e.preventDefault();
      boardState.qPosX = 20;
      setQuestionScale(DEFAULT_Q_SCALE, true);
      return;
    }
    if (hitTestRect(bqScaleDoneBtn, e.clientX, e.clientY, 6)) {
      e.preventDefault();
      setQSelected(false);
      return;
    }
    if (qHit.handleCorner) {
      e.preventDefault();
      stopKineticInertia();
      startCornerResize(e.pointerId, qHit.handleCorner, e.clientX, e.clientY);
      return;
    }
    if (!qHit.inside && Math.hypot(
      Math.max(qHit.r.left - e.clientX, 0, e.clientX - qHit.r.right),
      Math.max(qHit.r.top - e.clientY, 0, e.clientY - qHit.r.bottom),
    ) > 28) {
      setQSelected(false);
    }
  }
  if (qHit.inside) {
    armQuestionHoldTimer(e, qHit);
  }

  // 1. Hardware Apple Pencil / iOS Stylus: absolute priority & 0ms draw
  if (penDetected) {
    boardState.lastPenTime = now;
    if (!boardState.detectedHardwarePen) {
      boardState.detectedHardwarePen = true;
      if (boardState.stylusMode !== 'pencil') setStylusMode('pencil', false);
      else updateInputBadge();
    }
    boardState.touchPoints.clear();
    boardState.panGesture = null;

    if (boardState.tool === 'pan') {
      boardState.mousePan = { x: e.clientX, y: e.clientY, sl: viewport.scrollLeft, st: viewport.scrollTop, id: e.pointerId };
      return;
    }
    e.preventDefault();
    beginStroke(e.pointerId, 'pen', e);
    return;
  }

  // 2. Touch events: strict palm rejection + Pencil (1F scroll) vs Stylus (2F scroll)
  if (e.pointerType === 'touch') {
    // Reject all touches while pen is down OR during post-lift palm cooldown!
    if (boardState.activePointerType === 'pen' || (now - boardState.lastPenTime) < PEN_PALM_COOLDOWN_MS) {
      return;
    }

    // Check Hand tool first
    if (boardState.tool === 'pan') {
      boardState.touchPoints.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (boardState.touchPoints.size === 1) initOneFingerPan();
      else if (boardState.touchPoints.size === 2) initTwoFingerGesture();
      return;
    }

    if (boardState.stylusMode === 'pencil') {
      // Finger NEVER draws in Pencil mode — 1 finger scrolls smoothly, 2 fingers pan+zoom
      boardState.touchPoints.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (boardState.touchPoints.size === 1) {
        initOneFingerPan();
      } else if (boardState.touchPoints.size === 2) {
        initTwoFingerGesture();
      }
      return;
    }

    // Stylus (2F Scroll) mode for third-party capacitive styluses detected as 'touch':
    // If a stylus stroke is already well underway (moved > 8px or older than 75ms),
    // any additional touch is a resting palm/wrist -> reject completely!
    if (
      boardState.activePointerType === 'touch'
      && boardState.activePointerId !== null
      && boardState.activePointerId !== e.pointerId
    ) {
      const age = now - boardState.activeStartTime;
      if (boardState.activeMovedPx > TWO_FINGER_CANCEL_MOVE_PX || age > TWO_FINGER_CHORD_MS) {
        return; // Ignore secondary palm contact while drawing!
      }
      // Second finger arrived within 75ms chord window -> cancel tiny dot and switch to 2-finger scroll+zoom
      cancelTentativeActiveStroke();
      boardState.touchPoints.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (boardState.touchPoints.size >= 2) {
        initTwoFingerGesture();
      }
      return;
    }

    // No active stroke yet: if no other fingers down, reject obvious wide palm contacts
    if (boardState.touchPoints.size === 0 && isWidePalmContact(e)) {
      return;
    }

    boardState.touchPoints.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (boardState.touchPoints.size >= 2) {
      cancelTentativeActiveStroke();
      initTwoFingerGesture();
      return;
    }

    // 1st small contact in Stylus mode -> start 0ms wet ink immediately!
    e.preventDefault();
    beginStroke(e.pointerId, 'touch', e);
    return;
  }

  // 3. Mouse input
  if (e.pointerType === 'mouse') {
    if (boardState.tool === 'pan' || e.button === 1) {
      e.preventDefault();
      stopKineticInertia();
      boardState.mousePan = { x: e.clientX, y: e.clientY, sl: viewport.scrollLeft, st: viewport.scrollTop, id: e.pointerId };
      try { wetCanvas.setPointerCapture?.(e.pointerId); } catch (_) {}
      return;
    }
    if (e.button !== 0) return;
    e.preventDefault();
    beginStroke(e.pointerId, 'mouse', e);
  }
});

wetCanvas.addEventListener('pointermove', (e) => {
  const now = performance.now();

  // Update / cancel pending hold-to-resize if pointer moved quickly before hold threshold
  if (boardState.qHoldMeta && boardState.qHoldMeta.pointerId === e.pointerId) {
    boardState.qHoldMeta.curX = e.clientX;
    boardState.qHoldMeta.curY = e.clientY;
    if (Math.hypot(e.clientX - boardState.qHoldMeta.startX, e.clientY - boardState.qHoldMeta.startY) > 9) {
      clearQuestionHoldTimer();
    }
  }

  if (boardState.qResizeDrag && boardState.qResizeDrag.pointerId === e.pointerId) {
    e.preventDefault();
    const drag = boardState.qResizeDrag;
    const curDist = Math.max(24, Math.hypot(e.clientX - drag.oppX, e.clientY - drag.oppY));
    const nextScale = Math.max(MIN_Q_SCALE, Math.min(MAX_Q_SCALE, drag.startScale * (curDist / drag.startDist)));
    if (drag.corner === 'nw' || drag.corner === 'sw') {
      boardState.qPosX = Math.max(8, drag.anchorRightLogical - BASE_Q_WIDTH * nextScale);
    }
    setQuestionScale(nextScale, false);
    return;
  }

  if (boardState.qMoveDrag && boardState.qMoveDrag.pointerId === e.pointerId) {
    e.preventDefault();
    const md = boardState.qMoveDrag;
    const maxPos = Math.max(20, LOGICAL_WIDTH - BASE_Q_WIDTH * boardState.qScale - 8);
    boardState.qPosX = Math.max(8, Math.min(maxPos, md.startPosX + (e.clientX - md.startX) / boardState.zoom));
    updateQuestionLayout();
    renderAllLayersSync();
    return;
  }

  if (boardState.mousePan && boardState.mousePan.id === e.pointerId) {
    viewport.scrollLeft = boardState.mousePan.sl - (e.clientX - boardState.mousePan.x);
    viewport.scrollTop = boardState.mousePan.st - (e.clientY - boardState.mousePan.y);
    renderAllLayersSync();
    return;
  }

  // Touch pan / pinch-zoom handling
  if (e.pointerType === 'touch') {
    if (boardState.activePointerType === 'pen' || (now - boardState.lastPenTime) < PEN_PALM_COOLDOWN_MS) {
      return;
    }
    if (boardState.touchPoints.has(e.pointerId)) {
      boardState.touchPoints.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    if (boardState.panGesture && boardState.activePointerId !== e.pointerId) {
      const pg = boardState.panGesture;
      const dt = Math.max(1, now - pg.lastMoveTs);
      if (pg.mode === '2f' && boardState.touchPoints.size >= 2) {
        const pts = Array.from(boardState.touchPoints.values());
        const midX = (pts[0].x + pts[1].x) * 0.5;
        const midY = (pts[0].y + pts[1].y) * 0.5;
        const dist = Math.max(8, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
        const dx = midX - pg.lastMidX;
        const dy = midY - pg.lastMidY;
        viewport.scrollLeft -= dx;
        viewport.scrollTop -= dy;
        const scaleRatio = dist / pg.lastDist;
        setZoom(boardState.zoom * scaleRatio, midX, midY, true);
        pg.vx = 0.65 * pg.vx + 0.35 * (dx / dt);
        pg.vy = 0.65 * pg.vy + 0.35 * (dy / dt);
        pg.lastMidX = midX;
        pg.lastMidY = midY;
        pg.lastDist = dist;
        pg.lastMoveTs = now;
        renderAllLayersSync();
        return;
      }
      if (pg.mode === '1f' && boardState.touchPoints.size === 1) {
        const pt = Array.from(boardState.touchPoints.values())[0];
        const dx = pt.x - pg.lastX;
        const dy = pt.y - pg.lastY;
        viewport.scrollLeft -= dx;
        viewport.scrollTop -= dy;
        pg.vx = 0.6 * pg.vx + 0.4 * (dx / dt);
        pg.vy = 0.6 * pg.vy + 0.4 * (dy / dt);
        pg.lastX = pt.x;
        pg.lastY = pt.y;
        pg.lastMoveTs = now;
        renderAllLayersSync();
        return;
      }
    }
  }

  if (boardState.activePointerId !== e.pointerId) return;
  if (boardState.activePointerType === 'pen') boardState.lastPenTime = now;
  e.preventDefault();

  if (boardState.activeStartScreen) {
    const d = Math.hypot(e.clientX - boardState.activeStartScreen.x, e.clientY - boardState.activeStartScreen.y);
    if (d > boardState.activeMovedPx) boardState.activeMovedPx = d;
  }

  const rawEvs = e.getCoalescedEvents ? e.getCoalescedEvents() : null;
  const evs = (rawEvs && rawEvs.length) ? rawEvs : [e];
  if (boardState.tool === 'eraser') {
    let erased = false;
    for (const ce of evs) {
      if (eraseNearPoint(clientToLogical(ce.clientX, ce.clientY))) erased = true;
    }
    if (erased) {
      renderInk();
      scheduleSave();
    }
    return;
  }

  if (!boardState.activeStroke) return;
  const pts = boardState.activeStroke.points;
  let extendedSheet = false;
  for (const ce of evs) {
    const pt = clientToLogical(ce.clientX, ce.clientY);
    const prev = pts[pts.length - 1];
    if (!prev || Math.hypot(pt.x - prev.x, pt.y - prev.y) >= 0.2) {
      pts.push(pt);
    }
    if (pt.y > boardState.canvasHeight - 360) {
      boardState.canvasHeight += 1200;
      extendedSheet = true;
    }
  }
  if (extendedSheet) {
    updateQuestionLayout();
    renderGrid();
    renderInk();
  }

  // Optional browser predicted tip for even lower perceived latency
  let predictedTip = null;
  if (e.getPredictedEvents) {
    const pred = e.getPredictedEvents();
    if (pred && pred.length) {
      const lastP = pred[pred.length - 1];
      predictedTip = clientToLogical(lastP.clientX, lastP.clientY);
    }
  }
  renderWetStrokeSync(predictedTip);
});

function finishPointer(e, isCancel = false) {
  const now = performance.now();
  if (boardState.qHoldMeta?.pointerId === e.pointerId) {
    clearQuestionHoldTimer();
  }
  if (boardState.qResizeDrag?.pointerId === e.pointerId) {
    boardState.qResizeDrag = null;
    persistQuestionScale();
    return;
  }
  if (boardState.qMoveDrag?.pointerId === e.pointerId) {
    boardState.qMoveDrag = null;
    persistQuestionScale();
    return;
  }
  if (boardState.mousePan && boardState.mousePan.id === e.pointerId) {
    boardState.mousePan = null;
  }

  if (e.pointerType === 'touch') {
    const hadTouch = boardState.touchPoints.delete(e.pointerId);
    if (hadTouch && boardState.panGesture && boardState.activePointerId !== e.pointerId) {
      const pg = boardState.panGesture;
      if (boardState.touchPoints.size === 0) {
        if (!isCancel && (now - pg.lastMoveTs) < 60 && Math.hypot(pg.vx, pg.vy) > 0.12) {
          startKineticInertia(pg.vx, pg.vy);
        }
        boardState.panGesture = null;
      } else if (boardState.touchPoints.size === 1 && boardState.stylusMode === 'pencil') {
        initOneFingerPan();
      }
    }
  }

  if (isHardwarePen(e) || boardState.activePointerType === 'pen') {
    boardState.lastPenTime = now;
  }

  if (boardState.activePointerId !== e.pointerId) return;
  boardState.activePointerId = null;
  boardState.activePointerType = null;

  if (boardState.activeStroke) {
    const finished = boardState.activeStroke;
    boardState.activeStroke = null;
    clearWetCanvas();
    if (!isCancel && finished.points.length) {
      finished.points = simplifyStrokePoints(finished.points);
      boardState.strokes.push(finished);
      appendStrokeToDryInk(finished);
      scheduleSave();
    }
  }
}

wetCanvas.addEventListener('pointerup', (e) => finishPointer(e, false));
wetCanvas.addEventListener('pointercancel', (e) => finishPointer(e, true));

viewport.addEventListener('wheel', (e) => {
  if (e.ctrlKey || e.metaKey) {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    setZoom(boardState.zoom * factor, e.clientX, e.clientY);
  }
}, { passive: false });

viewport.addEventListener('scroll', scheduleRender, { passive: true });
window.addEventListener('resize', () => { updateQuestionLayout(); scheduleRender(); });

// Toolbar bindings
document.querySelectorAll('[data-tool]').forEach((btn) => {
  btn.addEventListener('click', () => {
    boardState.tool = btn.dataset.tool;
    document.querySelectorAll('[data-tool]').forEach((b) => b.classList.toggle('active', b === btn));
    updateStylusModeUI();
  });
});

document.querySelectorAll('[data-stylus-mode]').forEach((btn) => {
  btn.addEventListener('click', () => {
    setStylusMode(btn.dataset.stylusMode, true);
    if (boardState.tool === 'pan') {
      document.querySelector('[data-tool="pen"]')?.click();
    }
  });
});

document.querySelectorAll('.swatch').forEach((sw) => {
  sw.addEventListener('click', () => {
    boardState.color = sw.dataset.color;
    document.querySelectorAll('.swatch').forEach((s) => s.classList.toggle('active', s === sw));
    if (boardState.tool !== 'pen') {
      document.querySelector('[data-tool="pen"]')?.click();
    }
  });
});

document.getElementById('pen-size-sel').addEventListener('change', (e) => {
  boardState.lineWidth = Number(e.target.value);
});

document.getElementById('btn-undo').addEventListener('click', () => {
  if (!boardState.strokes.length) return;
  boardState.redoStack.push(boardState.strokes.pop());
  scheduleRender();
  scheduleSave();
});

document.getElementById('btn-redo').addEventListener('click', () => {
  if (!boardState.redoStack.length) return;
  boardState.strokes.push(boardState.redoStack.pop());
  scheduleRender();
  scheduleSave();
});

document.getElementById('btn-clear').addEventListener('click', async () => {
  boardState.strokes = [];
  boardState.redoStack = [];
  clearWetCanvas();
  scheduleRender();
  await saveBoardNow();
});

document.getElementById('grid-size-sel').addEventListener('change', (e) => {
  boardState.gridSize = Number(e.target.value);
  scheduleRender();
  scheduleSave();
});

document.getElementById('btn-zoom-out').addEventListener('click', () => setZoom(boardState.zoom - 0.15));
document.getElementById('btn-zoom-in').addEventListener('click', () => setZoom(boardState.zoom + 0.15));
document.getElementById('btn-zoom-reset').addEventListener('click', () => setZoom(1.0));
document.getElementById('btn-more-space').addEventListener('click', () => {
  boardState.canvasHeight += 1200;
  updateQuestionLayout();
  scheduleRender();
  scheduleSave();
});

document.getElementById('btn-q-smaller')?.addEventListener('click', () => setQuestionScale(boardState.qScale - 0.1, true));
document.getElementById('btn-q-larger')?.addEventListener('click', () => setQuestionScale(boardState.qScale + 0.1, true));

document.getElementById('btn-q-mode').addEventListener('click', () => {
  boardState.qMode = boardState.qMode === 'image' ? 'latex' : 'image';
  renderQuestionCard();
});

const followBtn = document.getElementById('btn-follow-pc');
const updateFollowBtn = () => {
  followBtn.classList.toggle('active', boardState.followPc);
  followBtn.textContent = boardState.followPc ? '● Follow Studio' : '○ Paused Sync';
};
updateFollowBtn();
followBtn.addEventListener('click', async () => {
  boardState.followPc = !boardState.followPc;
  updateFollowBtn();
  if (boardState.followPc) {
    const ss = await api('/api/sync-state');
    if (ss.active_question_id && ss.active_question_id !== boardState.questionId) {
      await loadBoardSession(ss.active_question_id, true);
    }
  }
});

// Question Picker Modal
const pickerModal = document.getElementById('bq-picker-modal');
const pickerList = document.getElementById('bq-picker-list');
const pickerSearch = document.getElementById('bq-search-input');
const pickerTrack = document.getElementById('bq-track-select');

async function loadPickerItems() {
  const qs = new URLSearchParams({
    q: pickerSearch.value.trim(),
    track: pickerTrack.value,
    limit: '30',
  });
  const res = await api(`/api/questions?${qs.toString()}`);
  const items = res.items || [];
  pickerList.innerHTML = items.length
    ? items.map((q) => `
        <button class="bq-pick-item" data-pick-qid="${escHtml(q.id)}">
          <div style="font-weight:600;font-size:13.5px;">${escHtml(q.title)}</div>
          <div style="font-size:12px;color:#64748b;margin-top:2px;">${escHtml(trackLabel(q.track))} · ${escHtml(q.board || '')} · ${escHtml(q.topic_info?.name || q.topic)}</div>
        </button>
      `).join('')
    : '<div style="padding:14px;color:#64748b;font-size:13px;">No matching questions found.</div>';
  pickerList.querySelectorAll('[data-pick-qid]').forEach((b) => {
    b.addEventListener('click', async () => {
      pickerModal.classList.add('hidden');
      await loadBoardSession(b.dataset.pickQid, true);
    });
  });
}

document.getElementById('btn-pick-q').addEventListener('click', () => {
  pickerModal.classList.remove('hidden');
  pickerSearch.focus();
  loadPickerItems();
});
document.getElementById('bq-picker-close').addEventListener('click', () => pickerModal.classList.add('hidden'));
pickerModal.addEventListener('click', (e) => { if (e.target === pickerModal) pickerModal.classList.add('hidden'); });
let pDeb;
pickerSearch.addEventListener('input', () => { clearTimeout(pDeb); pDeb = setTimeout(loadPickerItems, 220); });
pickerTrack.addEventListener('change', loadPickerItems);

// Keyboard shortcuts
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    if (e.shiftKey) document.getElementById('btn-redo').click();
    else document.getElementById('btn-undo').click();
  }
});

// Expose state/debug hook for testing & inspection
window.kmathsBoard = {
  getState: () => boardState,
  setStylusMode: (m) => setStylusMode(m, false),
  setQuestionScale: (s) => setQuestionScale(s, true),
  setQSelected: (b) => setQSelected(b),
  reloadSession: (qid) => loadBoardSession(qid, true),
};

// Live SSE + Local iPad Cross-Tab BroadcastChannel Auto-Update
function startLiveSync() {
  const handleSyncPayload = async (msg) => {
    if (!msg) return;
    if (boardState.assetHash && msg.asset_hash && msg.asset_hash !== boardState.assetHash) {
      window.location.reload();
      return;
    }
    if (msg.asset_hash) boardState.assetHash = msg.asset_hash;

    if (boardState.followPc && msg.active_question_id && msg.active_question_id !== boardState.questionId) {
      await loadBoardSession(msg.active_question_id, true);
      return;
    }
    if (msg.board_rev && msg.board_rev > boardState.boardRev && !boardState.activeStroke && !boardState.dirty) {
      const fresh = await api(`/api/board/session?qid=${encodeURIComponent(boardState.questionId)}`);
      boardState.boardRev = fresh.board_rev || boardState.boardRev;
      boardState.strokes = Array.isArray(fresh.board?.strokes) ? fresh.board.strokes : [];
      boardState.canvasHeight = Number(fresh.board?.canvas_height || boardState.canvasHeight);
      boardState.gridSize = Number(fresh.board?.grid_size || boardState.gridSize);
      updateQuestionLayout();
      scheduleRender();
    }
  };

  // Instant <1ms same-iPad Split-View / cross-tab sync via BroadcastChannel
  onLocalSync((msg) => { handleSyncPayload(msg); });

  if (!isStandaloneHost() && window.EventSource) {
    try {
      const es = new EventSource('/api/events');
      es.onmessage = (ev) => {
        try { handleSyncPayload(JSON.parse(ev.data)); } catch (_) {}
      };
      es.onerror = () => {
        if (isStandaloneHost()) es.close();
      };
    } catch (_) {}
  }

  setInterval(async () => {
    try {
      const ss = await api('/api/sync-state');
      await handleSyncPayload(ss);
    } catch (_) {}
  }, 5000);
}

// Initial boot
(async function boot() {
  await initOfflineEngine();
  updateStylusModeUI();
  await loadBoardSession(initialQidParam, true);
  startLiveSync();
})();
