// Zero-lag local inline Write Scratchpad for kmaths Solve Studio.
// Pure HTML5 PointerEvents + desynchronized 2D canvas, zero network round-trips.
// Includes Apple Pencil palm rejection (auto-enabled on first pen event).

import { state } from './app.js';

const STORAGE_INDEX_KEY = 'kmaths_sp_index_v1';
const STORAGE_PREFIX = 'kmaths_sp_v1::';
const MAX_SAVED_BOARDS = 40;

const COLORS = [
  { id: 'ink', label: 'Ink (Auto)', hexDark: '#F1F5F9', hexLight: '#0F172A' },
  { id: '#38BDF8', label: 'Cyan', hexDark: '#38BDF8', hexLight: '#0284C7' },
  { id: '#A78BFA', label: 'Violet', hexDark: '#A78BFA', hexLight: '#7C3AED' },
  { id: '#34D399', label: 'Emerald', hexDark: '#34D399', hexLight: '#059669' },
  { id: '#FBBF24', label: 'Amber', hexDark: '#FBBF24', hexLight: '#D97706' },
  { id: '#FB7185', label: 'Rose', hexDark: '#FB7185', hexLight: '#E11D48' },
];

const WIDTHS = [
  { id: 1.8, label: 'Fine' },
  { id: 3.1, label: 'Med' },
  { id: 5.4, label: 'Bold' },
];

function storageKey(qid) {
  const uid = state.bootstrap?.account?.id || 'guest';
  return `${STORAGE_PREFIX}${uid}::${qid}`;
}

function loadBoard(qid, defaultBg) {
  try {
    const raw = localStorage.getItem(storageKey(qid));
    if (raw) {
      const data = JSON.parse(raw);
      if (data && Array.isArray(data.strokes)) {
        return {
          strokes: data.strokes,
          height: Math.max(260, Math.min(2600, Number(data.height) || 440)),
          bg: data.bg || defaultBg,
        };
      }
    }
  } catch (_) {}
  return { strokes: [], height: 440, bg: defaultBg };
}

function saveBoard(qid, payload) {
  const key = storageKey(qid);
  try {
    localStorage.setItem(key, JSON.stringify({
      strokes: payload.strokes,
      height: payload.height,
      bg: payload.bg,
      ts: Date.now(),
    }));
    let idx = [];
    try { idx = JSON.parse(localStorage.getItem(STORAGE_INDEX_KEY) || '[]'); } catch (_) { idx = []; }
    idx = idx.filter((k) => k !== key);
    idx.push(key);
    while (idx.length > MAX_SAVED_BOARDS) {
      const oldest = idx.shift();
      try { localStorage.removeItem(oldest); } catch (_) {}
    }
    localStorage.setItem(STORAGE_INDEX_KEY, JSON.stringify(idx));
  } catch (_) {}
}

function resolveColor(colorId, isLightBg) {
  const match = COLORS.find((c) => c.id === colorId);
  if (match) return isLightBg ? match.hexLight : match.hexDark;
  return colorId || (isLightBg ? '#0F172A' : '#F1F5F9');
}

function isLightPaper(bgMode) {
  return bgMode === 'white_grid' || bgMode === 'white_ruled' || bgMode === 'white_blank';
}

export function mountScratchpad(hostEl, qid, { onClose = null } = {}) {
  if (!hostEl || !qid) return null;
  const appIsDark = document.body.dataset.theme !== 'light';
  const defaultBg = appIsDark ? 'dark_grid' : 'white_grid';
  const data = loadBoard(qid, defaultBg);

  let strokes = data.strokes;
  let redoStack = [];
  let boardHeight = data.height;
  let bgMode = data.bg;
  let activeColor = 'ink';
  let activeWidth = 3.1;
  let eraser = false;
  let stylusOnly = false;
  let drawing = false;
  let activeStroke = null;
  let activePointerId = null;

  hostEl.innerHTML = `
    <div class="scratchpad-shell ${isLightPaper(bgMode) ? 'sp-light' : ''}" id="sp-shell">
      <div class="scratchpad-toolbar">
        <div class="scratchpad-tool-group">
          <span style="font-size:11.5px;font-weight:700;color:var(--muted);margin-right:4px;">SCRATCHPAD</span>
          ${COLORS.map((c) => `
            <button type="button" class="scratchpad-color-dot ${c.id === activeColor ? 'active' : ''}" data-sp-color="${c.id}" title="${c.label}" style="background:${c.id === 'ink' ? (isLightPaper(bgMode) ? c.hexLight : c.hexDark) : c.hexDark};"></button>
          `).join('')}
          <span style="width:1px;height:18px;background:var(--border);margin:0 4px;"></span>
          ${WIDTHS.map((w) => `
            <button type="button" class="btn-ghost btn-sm ${w.id === activeWidth ? 'btn-write-active' : ''}" data-sp-width="${w.id}" style="padding:3px 7px;font-size:11px;">${w.label}</button>
          `).join('')}
          <button type="button" class="btn btn-sm" id="sp-eraser-btn" style="padding:3px 8px;font-size:11px;">Eraser</button>
        </div>
        <div class="scratchpad-tool-group">
          <select id="sp-bg-select" style="padding:3px 7px;font-size:11.5px;border-radius:7px;" title="Paper background">
            <option value="dark_grid" ${bgMode === 'dark_grid' ? 'selected' : ''}>Dark Grid</option>
            <option value="white_grid" ${bgMode === 'white_grid' ? 'selected' : ''}>White Grid</option>
            <option value="dark_ruled" ${bgMode === 'dark_ruled' ? 'selected' : ''}>Dark Ruled</option>
            <option value="white_ruled" ${bgMode === 'white_ruled' ? 'selected' : ''}>White Ruled</option>
            <option value="dark_blank" ${bgMode === 'dark_blank' ? 'selected' : ''}>Dark Blank</option>
            <option value="white_blank" ${bgMode === 'white_blank' ? 'selected' : ''}>White Blank</option>
          </select>
          <button type="button" class="btn btn-sm" id="sp-stylus-btn" style="padding:3px 8px;font-size:11px;" title="Ignore finger/palm touches when writing with Apple Pencil">Stylus Only: Off</button>
          <button type="button" class="btn-ghost btn-sm" id="sp-undo-btn" style="padding:3px 7px;font-size:11px;" title="Undo">Undo</button>
          <button type="button" class="btn-ghost btn-sm" id="sp-redo-btn" style="padding:3px 7px;font-size:11px;" title="Redo">Redo</button>
          <button type="button" class="btn-ghost btn-sm" id="sp-grow-btn" style="padding:3px 7px;font-size:11px;" title="Add vertical space">+ Space</button>
          <button type="button" class="btn-ghost btn-sm" id="sp-clear-btn" style="padding:3px 7px;font-size:11px;color:var(--danger);" title="Clear board">Clear</button>
          ${onClose ? '<button type="button" class="btn-ghost btn-sm" id="sp-close-btn" style="padding:3px 7px;font-size:11px;" title="Hide Scratchpad (W)">Hide</button>' : ''}
        </div>
      </div>
      <div class="scratchpad-canvas-wrap" id="sp-wrap" style="height:${boardHeight}px;">
        <canvas id="sp-canvas"></canvas>
      </div>
      <div class="scratchpad-resize-grip" id="sp-resize-grip" title="Drag to resize scratchpad height">═══ drag to resize ═══</div>
    </div>
  `;

  const shell = hostEl.querySelector('#sp-shell');
  const wrap = hostEl.querySelector('#sp-wrap');
  const canvas = hostEl.querySelector('#sp-canvas');
  const ctx = canvas.getContext('2d', { desynchronized: true }) || canvas.getContext('2d');
  const stylusBtn = hostEl.querySelector('#sp-stylus-btn');
  const eraserBtn = hostEl.querySelector('#sp-eraser-btn');

  let saveTimer = null;
  const scheduleSave = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveBoard(qid, { strokes, height: boardHeight, bg: bgMode });
    }, 180);
  };

  const paintBackground = (w, h) => {
    const light = isLightPaper(bgMode);
    ctx.fillStyle = light ? '#FFFFFF' : '#0D111A';
    ctx.fillRect(0, 0, w, h);
    if (bgMode.endsWith('_grid')) {
      const step = 24;
      ctx.strokeStyle = light ? 'rgba(15, 23, 42, 0.085)' : 'rgba(148, 163, 184, 0.11)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = 0; x <= w; x += step) {
        ctx.moveTo(x + 0.5, 0);
        ctx.lineTo(x + 0.5, h);
      }
      for (let y = 0; y <= h; y += step) {
        ctx.moveTo(0, y + 0.5);
        ctx.lineTo(w, y + 0.5);
      }
      ctx.stroke();
    } else if (bgMode.endsWith('_ruled')) {
      const step = 30;
      ctx.strokeStyle = light ? 'rgba(37, 99, 235, 0.13)' : 'rgba(96, 165, 250, 0.14)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let y = step; y < h; y += step) {
        ctx.moveTo(0, y + 0.5);
        ctx.lineTo(w, y + 0.5);
      }
      ctx.stroke();
    }
  };

  const drawStroke = (st, light) => {
    const pts = st.p;
    if (!pts || pts.length === 0) return;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = st.e ? (light ? '#FFFFFF' : '#0D111A') : resolveColor(st.c, light);
    ctx.lineWidth = st.w || 3;
    ctx.beginPath();
    if (pts.length === 1) {
      ctx.moveTo(pts[0][0], pts[0][1]);
      ctx.lineTo(pts[0][0] + 0.2, pts[0][1] + 0.2);
    } else {
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length - 1; i++) {
        const mx = (pts[i][0] + pts[i + 1][0]) * 0.5;
        const my = (pts[i][1] + pts[i + 1][1]) * 0.5;
        ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
      }
      const last = pts[pts.length - 1];
      ctx.lineTo(last[0], last[1]);
    }
    ctx.stroke();
    ctx.restore();
  };

  const redrawAll = () => {
    const rect = wrap.getBoundingClientRect();
    const w = Math.max(200, Math.round(rect.width || wrap.clientWidth || 720));
    const h = boardHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const light = isLightPaper(bgMode);
    shell.classList.toggle('sp-light', light);
    paintBackground(w, h);
    for (const st of strokes) drawStroke(st, light);
  };

  const syncStylusUi = () => {
    stylusBtn.textContent = stylusOnly ? 'Stylus Only: On' : 'Stylus Only: Off';
    stylusBtn.classList.toggle('btn-write-active', stylusOnly);
    wrap.style.touchAction = stylusOnly ? 'pan-y' : 'none';
    canvas.style.touchAction = stylusOnly ? 'pan-y' : 'none';
  };

  const pointFromEvent = (ev) => {
    const r = canvas.getBoundingClientRect();
    return [Math.round((ev.clientX - r.left) * 10) / 10, Math.round((ev.clientY - r.top) * 10) / 10];
  };

  canvas.addEventListener('pointerdown', (ev) => {
    if (ev.pointerType === 'pen' && !stylusOnly) {
      stylusOnly = true;
      syncStylusUi();
    }
    if (stylusOnly && ev.pointerType === 'touch') return;
    if (ev.button !== 0 && ev.pointerType === 'mouse') return;
    ev.preventDefault();
    try { canvas.setPointerCapture(ev.pointerId); } catch (_) {}
    drawing = true;
    activePointerId = ev.pointerId;
    redoStack = [];
    const pt = pointFromEvent(ev);
    activeStroke = {
      c: activeColor,
      w: eraser ? 18 : activeWidth,
      e: eraser ? 1 : 0,
      p: [pt],
    };
    strokes.push(activeStroke);
    const light = isLightPaper(bgMode);
    drawStroke(activeStroke, light);
  });

  canvas.addEventListener('pointermove', (ev) => {
    if (!drawing || ev.pointerId !== activePointerId || !activeStroke) return;
    ev.preventDefault();
    const coalesced = typeof ev.getCoalescedEvents === 'function' ? ev.getCoalescedEvents() : null;
    const events = (coalesced && coalesced.length > 0) ? coalesced : [ev];
    const light = isLightPaper(bgMode);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = activeStroke.e ? (light ? '#FFFFFF' : '#0D111A') : resolveColor(activeStroke.c, light);
    ctx.lineWidth = activeStroke.w;
    for (const ce of events) {
      const prev = activeStroke.p[activeStroke.p.length - 1];
      const next = pointFromEvent(ce);
      if (Math.hypot(next[0] - prev[0], next[1] - prev[1]) < 0.7) continue;
      ctx.beginPath();
      ctx.moveTo(prev[0], prev[1]);
      ctx.lineTo(next[0], next[1]);
      ctx.stroke();
      activeStroke.p.push(next);
    }
    ctx.restore();
  });

  const endStroke = (ev) => {
    if (!drawing || (ev && activePointerId !== null && ev.pointerId !== activePointerId)) return;
    drawing = false;
    activeStroke = null;
    activePointerId = null;
    scheduleSave();
  };
  canvas.addEventListener('pointerup', endStroke);
  canvas.addEventListener('pointercancel', endStroke);

  hostEl.querySelectorAll('[data-sp-color]').forEach((btn) => {
    btn.addEventListener('click', () => {
      eraser = false;
      eraserBtn.classList.remove('btn-write-active');
      activeColor = btn.dataset.spColor;
      hostEl.querySelectorAll('[data-sp-color]').forEach((b) => b.classList.toggle('active', b === btn));
    });
  });
  hostEl.querySelectorAll('[data-sp-width]').forEach((btn) => {
    btn.addEventListener('click', () => {
      eraser = false;
      eraserBtn.classList.remove('btn-write-active');
      activeWidth = Number(btn.dataset.spWidth) || 3.1;
      hostEl.querySelectorAll('[data-sp-width]').forEach((b) => b.classList.toggle('btn-write-active', b === btn));
    });
  });
  eraserBtn?.addEventListener('click', () => {
    eraser = !eraser;
    eraserBtn.classList.toggle('btn-write-active', eraser);
  });
  stylusBtn?.addEventListener('click', () => {
    stylusOnly = !stylusOnly;
    syncStylusUi();
  });
  hostEl.querySelector('#sp-bg-select')?.addEventListener('change', (ev) => {
    bgMode = ev.target.value;
    const inkDot = hostEl.querySelector('[data-sp-color="ink"]');
    if (inkDot) inkDot.style.background = isLightPaper(bgMode) ? '#0F172A' : '#F1F5F9';
    redrawAll();
    scheduleSave();
  });
  hostEl.querySelector('#sp-undo-btn')?.addEventListener('click', () => {
    if (!strokes.length) return;
    redoStack.push(strokes.pop());
    redrawAll();
    scheduleSave();
  });
  hostEl.querySelector('#sp-redo-btn')?.addEventListener('click', () => {
    if (!redoStack.length) return;
    strokes.push(redoStack.pop());
    redrawAll();
    scheduleSave();
  });
  hostEl.querySelector('#sp-grow-btn')?.addEventListener('click', () => {
    boardHeight = Math.min(2600, boardHeight + 240);
    wrap.style.height = `${boardHeight}px`;
    redrawAll();
    scheduleSave();
  });
  hostEl.querySelector('#sp-clear-btn')?.addEventListener('click', () => {
    if (!strokes.length) return;
    redoStack = strokes.slice().reverse();
    strokes = [];
    redrawAll();
    scheduleSave();
  });
  hostEl.querySelector('#sp-close-btn')?.addEventListener('click', () => {
    if (onClose) onClose();
  });

  // Drag resize grip
  const grip = hostEl.querySelector('#sp-resize-grip');
  let resizing = false;
  let startY = 0;
  let startH = 0;
  grip?.addEventListener('pointerdown', (ev) => {
    resizing = true;
    startY = ev.clientY;
    startH = boardHeight;
    try { grip.setPointerCapture(ev.pointerId); } catch (_) {}
  });
  grip?.addEventListener('pointermove', (ev) => {
    if (!resizing) return;
    boardHeight = Math.max(260, Math.min(2600, Math.round(startH + (ev.clientY - startY))));
    wrap.style.height = `${boardHeight}px`;
    redrawAll();
  });
  grip?.addEventListener('pointerup', () => {
    if (!resizing) return;
    resizing = false;
    scheduleSave();
  });

  // Re-render smoothly on container resize
  let ro = null;
  if (window.ResizeObserver) {
    ro = new ResizeObserver(() => redrawAll());
    ro.observe(wrap);
  }
  requestAnimationFrame(redrawAll);
  syncStylusUi();

  return {
    redraw: redrawAll,
    getStrokeCount: () => strokes.length,
    destroy: () => {
      clearTimeout(saveTimer);
      ro?.disconnect();
    },
  };
}
