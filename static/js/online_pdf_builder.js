// Client-side A4 binary PDF generator for GitHub Pages / offline PWA parity.
// Matches authentic official AQA 7357 / 7367 and Cambridge STEP Computer Modern exam layouts 1:1.

import { formatMarkdownMath, getQuestionScans, renderMathIn, resolveScanUrl } from './app.js?v=20261229001625';
import { isStaticOrigin } from './offline_engine.js?v=20261229001625';
import { getEmbeddedKatexCss, rasterizeHtmlToPngBlob, renderMarkdownToPngBytes, warmUpSvgFonts } from './screenshot_copy.js?v=20261229001625';

const STEP_MDB_CLEAN_FILES = new Set([
  'STEP-1987-1-2_d1.png',
  'STEP-1987-1-12_d1.png',
  'STEP-1988-1-11_d1.png',
  'STEP-1990-1-1_d1.png',
  'STEP-1991-1-10_d1.png',
  'STEP-1991-1-12_d1.png',
  'STEP-1993-1-6_d1.png',
  'STEP-1992-2-14_d1.png',
  'STEP-1995-2-7_d1.png',
  'STEP-1987-3-4_d1.png',
  'STEP-1988-3-11_d1.png',
  'STEP-1992-3-14_d1.png',
]);

function rewriteStepAssetUrl(u, baseUrl = BASE_URL) {
  const clean = String(u || '').trim();
  if (!clean) return clean;
  // Swap full-question MathsDB STEP screenshots for their clean isolated figure-only crops
  const mMdb = /(?:\/api\/diagrams\/|data\/diagrams\/)mdb\/(STEP-[^/?#"')\s]+)$/i.exec(clean);
  if (mMdb && STEP_MDB_CLEAN_FILES.has(mMdb[1])) {
    return isStaticOrigin()
      ? `${baseUrl}data/diagrams/step_fig/mdb_clean/${mMdb[1]}`
      : `/api/diagrams/step_fig/mdb_clean/${mMdb[1]}`;
  }
  if (isStaticOrigin()) {
    if (clean.startsWith('/api/diagrams/')) return `${baseUrl}data/diagrams/${clean.slice('/api/diagrams/'.length)}`;
    if (clean.startsWith('/api/crops/')) return `${baseUrl}data/crops/${clean.slice('/api/crops/'.length)}`;
    if (clean.startsWith('/api/solution-crop-img/')) return `${baseUrl}data/solution_crops/${clean.slice('/api/solution-crop-img/'.length)}`;
    if (clean.startsWith('diagrams/')) return `${baseUrl}data/${clean}`;
    if (clean.startsWith('crops/')) return `${baseUrl}data/${clean}`;
  } else {
    if (clean.startsWith('diagrams/')) return `/api/${clean}`;
    if (clean.startsWith('crops/')) return `/api/${clean}`;
  }
  return clean;
}

function rewriteStepDiagramLinksInMarkdown(md, baseUrl = BASE_URL) {
  if (!md) return '';
  return String(md).replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_, alt, url) => (
    `![${alt}](${rewriteStepAssetUrl(url, baseUrl)})`
  ));
}

let _stepFontsPromise = null;
function ensureStepFontsLoaded() {
  if (_stepFontsPromise) return _stepFontsPromise;
  _stepFontsPromise = (async () => {
    if (document.fonts?.load) {
      await Promise.allSettled([
        document.fonts.load('400 10.95pt KaTeX_Main'),
        document.fonts.load('700 10.95pt KaTeX_Main'),
        document.fonts.load('italic 400 10.95pt KaTeX_Main'),
        document.fonts.load('italic 700 10.95pt KaTeX_Main'),
        document.fonts.load('italic 400 10.95pt KaTeX_Math'),
        document.fonts.load('italic 700 10.95pt KaTeX_Math'),
        document.fonts.load('400 10.95pt KaTeX_AMS'),
        document.fonts.load('400 10.95pt KaTeX_Size1'),
        document.fonts.load('400 10.95pt KaTeX_Size2'),
        document.fonts.load('400 10.95pt KaTeX_Size3'),
        document.fonts.load('400 10.95pt KaTeX_Size4'),
      ]);
    }
    await document.fonts?.ready;
  })();
  return _stepFontsPromise;
}

const BASE_URL = new URL('../../', import.meta.url).toString();
const MM = 72 / 25.4; // 2.83464567 pt per mm
const A4_W = 595.28;
const A4_H = 841.89;

const AQA_DIAG_RE = /\b(figure\s*\d*|diagram\s+(?:below|above|shown)|graph\s+(?:below|above|shown)|sketch\s+(?:below|shown)|shown\s+(?:below|in)|axes\s+below|grid\s+below|curve\s+shown|shaded\s+region|table\s+below|network\s+below|printed\s+answer\s+booklet|argand\s+diagram\s+below|in\s+the\s+diagram)\b/i;

function staticAwareUrl(u) {
  if (!u) return u;
  if (!isStaticOrigin()) return u;
  if (u.startsWith('/api/diagrams/')) return `${BASE_URL}data/diagrams/${u.slice('/api/diagrams/'.length)}`;
  if (u.startsWith('/api/crops/')) return `${BASE_URL}data/crops/${u.slice('/api/crops/'.length)}`;
  if (u.startsWith('/api/solution-crop-img/')) return `${BASE_URL}data/solution_crops/${u.slice('/api/solution-crop-img/'.length)}`;
  return u;
}

async function ensurePdfLib() {
  if (window.PDFLib) return window.PDFLib;
  await new Promise((resolve, reject) => {
    const sc = document.createElement('script');
    sc.src = `${BASE_URL}static/vendor/pdf-lib.min.js`;
    sc.onload = resolve;
    sc.onerror = () => reject(new Error('Failed to load pdf-lib.min.js'));
    document.head.appendChild(sc);
  });
  if (!window.PDFLib) throw new Error('PDFLib unavailable');
  return window.PDFLib;
}

function safeAscii(str) {
  return String(str || '')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2022/g, '*')
    .replace(/[^\x20-\x7E\n]/g, ' ');
}

function formatDisplayDate(dateStr) {
  const s = String(dateStr || '').trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  const dt = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date();
  if (Number.isNaN(dt.getTime())) return safeAscii(s) || 'Wednesday 9 December 2026';
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const months = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];
  return `${days[dt.getDay()]} ${dt.getDate()} ${months[dt.getMonth()]} ${dt.getFullYear()}`;
}

function wrapText(text, maxChars) {
  const words = safeAscii(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = '';
  for (const w of words) {
    if (!cur) cur = w;
    else if (cur.length + 1 + w.length <= maxChars) cur += ` ${w}`;
    else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  return lines;
}

async function loadImageCanvas(url) {
  const res = await fetch(staticAwareUrl(url));
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  const blob = await res.blob();
  const dataUrl = await new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(fr.result);
    fr.onerror = () => reject(fr.error);
    fr.readAsDataURL(blob);
  });
  const img = await new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = () => reject(new Error('Decode failed'));
    im.src = dataUrl;
  });
  const c = document.createElement('canvas');
  c.width = img.naturalWidth || img.width;
  c.height = img.naturalHeight || img.height;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(img, 0, 0);
  return c;
}

function computeNonWhiteBbox(data, w, h, thresh = 238) {
  let l = w, t = h, r = -1, b = -1;
  for (let y = 0; y < h; y++) {
    const rowOff = y * w * 4;
    for (let x = 0; x < w; x++) {
      const i = rowOff + x * 4;
      if (data[i] < thresh || data[i + 1] < thresh || data[i + 2] < thresh) {
        if (x < l) l = x;
        if (x > r) r = x;
        if (y < t) t = y;
        if (y > b) b = y;
      }
    }
  }
  return r >= l && b >= t ? { l, t, r, b } : null;
}

function canvasToCleanScan(canvas, { stripBorders = true, stripGutterNum = false } = {}) {
  let w = canvas.width;
  let h = canvas.height;
  const rawW = w;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  let idata = ctx.getImageData(0, 0, w, h);
  let d = idata.data;

  // Clear outer vertical border lines if present
  if (stripBorders && w > 40 && h > 40) {
    let leftCut = 0;
    const scanLeftMax = Math.min(Math.floor(w * 0.06), 60);
    for (let x = 0; x < scanLeftMax; x++) {
      let colDark = 0;
      for (let y = 0; y < h; y++) {
        const idx = (y * w + x) * 4;
        if (d[idx] + d[idx + 1] + d[idx + 2] < 540) colDark++;
      }
      if (colDark > h * 0.38) leftCut = Math.max(leftCut, x + 3);
    }
    if (leftCut > 0) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, leftCut, h);
    }

    let rightCut = w;
    const scanRightMin = Math.max(w - 90, Math.floor(w * 0.90));
    for (let x = w - 1; x >= scanRightMin; x--) {
      let colDark = 0;
      for (let y = 0; y < h; y++) {
        const idx = (y * w + x) * 4;
        if (d[idx] + d[idx + 1] + d[idx + 2] < 540) colDark++;
      }
      if (colDark > h * 0.38) rightCut = Math.min(rightCut, x - 3);
    }
    if (rightCut < w) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(rightCut, 0, w - rightCut, h);
    }
    idata = ctx.getImageData(0, 0, w, h);
    d = idata.data;
  }

  const cropRect = (l, t, r, b) => {
    const nl = Math.max(0, l - 4);
    const nt = Math.max(0, t - 4);
    const nr = Math.min(w, r + 5);
    const nb = Math.min(h, b + 5);
    const nw = Math.max(1, nr - nl);
    const nh = Math.max(1, nb - nt);
    const nc = document.createElement('canvas');
    nc.width = nw;
    nc.height = nh;
    nc.getContext('2d').drawImage(canvas, nl, nt, nw, nh, 0, 0, nw, nh);
    canvas = nc;
    w = nw;
    h = nh;
  };

  const bb = computeNonWhiteBbox(d, w, h, 240);
  if (bb) cropRect(bb.l, bb.t, bb.r, bb.b);

  const computeRowDark = (cnv) => {
    const cw = cnv.width;
    const ch = cnv.height;
    const gd = cnv.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, cw, ch).data;
    const rd = new Float32Array(ch);
    const stepX = 3;
    const sampleCnt = Math.max(1, Math.ceil(cw / stepX));
    for (let y = 0; y < ch; y++) {
      let dc = 0;
      const ro = y * cw * 4;
      for (let x = 0; x < cw; x += stepX) {
        const idx = ro + x * 4;
        if ((gd[idx] + gd[idx + 1] + gd[idx + 2]) < 585) dc++;
      }
      rd[y] = dc / sampleCnt;
    }
    return rd;
  };

  // Strip top page-number + top box rule AND bottom page-break rule ("Turn over for the next question")
  if (stripBorders && w > 160 && h > 140) {
    let rowDark = computeRowDark(canvas);
    const topLimit = Math.floor(h * 0.16);
    let topCut = 0;
    for (let y = 4; y < topLimit; y++) {
      if (rowDark[y] >= 0.80) {
        let ryEnd = y;
        while (ryEnd + 1 < topLimit && rowDark[ryEnd + 1] >= 0.72) ryEnd++;
        if (ryEnd - y + 1 <= 8) {
          let aboveSum = 0;
          const cnt = Math.max(1, y - 2);
          for (let ay = 0; ay < cnt; ay++) aboveSum += rowDark[ay];
          if (aboveSum / cnt < 0.055) {
            topCut = ryEnd + 5;
            break;
          }
        }
        y = ryEnd;
      }
    }
    if (topCut > 6 && topCut < h - 60) {
      cropRect(0, topCut, w - 1, h - 1);
      const bbTop = computeNonWhiteBbox(canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data, w, h, 240);
      if (bbTop) cropRect(bbTop.l, bbTop.t, bbTop.r, bbTop.b);
      rowDark = computeRowDark(canvas);
    }

    const botStart = Math.floor(h * 0.30);
    for (let y = botStart; y < h - 12; y++) {
      if (rowDark[y] >= 0.80) {
        let ryEnd = y;
        while (ryEnd + 1 < h && rowDark[ryEnd + 1] >= 0.72) ryEnd++;
        if (ryEnd - y + 1 <= 8) {
          let belowSum = 0;
          const bStart = Math.min(h - 1, ryEnd + 5);
          const cnt = Math.max(1, h - bStart);
          for (let ay = bStart; ay < h; ay++) belowSum += rowDark[ay];
          if (belowSum / cnt < 0.048) {
            cropRect(0, 0, w - 1, Math.max(24, y - 6));
            const bbBot = computeNonWhiteBbox(canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data, w, h, 240);
            if (bbBot) cropRect(bbBot.l, bbBot.t, bbBot.r, bbBot.b);
            break;
          }
        }
        y = ryEnd;
      }
    }
  }

  // Strip trailing empty horizontal ruled lines on AQA scans
  if (stripBorders && w > 120 && h > 90) {
    const rowDark = computeRowDark(canvas);
    let y = h - 1;
    let cutY = h;
    let stripped = false;
    while (y > Math.floor(h * 0.2)) {
      if (rowDark[y] <= 0.008) { y--; continue; }
      if (rowDark[y] >= 0.42) {
        let ry = y;
        while (ry >= 0 && rowDark[ry] >= 0.3) ry--;
        const thickness = y - ry;
        let aboveWhite = true;
        for (let ay = Math.max(0, ry - 14); ay <= ry; ay++) {
          if (rowDark[ay] > 0.012) { aboveWhite = false; break; }
        }
        if (thickness <= 8 && aboveWhite) {
          stripped = true;
          cutY = Math.max(10, ry - 6);
          y = ry - 1;
          continue;
        }
      }
      break;
    }
    if (stripped && cutY < h - 12) {
      cropRect(0, 0, w - 1, cutY);
      const bb2 = computeNonWhiteBbox(canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data, w, h, 240);
      if (bb2) cropRect(bb2.l, bb2.t, bb2.r, bb2.b);
    }
  }

  // Strip isolated gutter question number on AQA scans
  if (stripGutterNum && w >= 800 && h >= 60) {
    const sctx = canvas.getContext('2d', { willReadFrequently: true });
    const bandH = Math.min(180, h);
    const sd = sctx.getImageData(0, 0, w, bandH).data;
    let cleanRun = 0;
    let corridorStart = -1;
    for (let x = Math.floor(w * 0.012); x < Math.floor(w * 0.14); x++) {
      let colWhite = true;
      for (let y = 0; y < bandH; y++) {
        const idx = (y * w + x) * 4;
        if (sd[idx] + sd[idx + 1] + sd[idx + 2] < 710) { colWhite = false; break; }
      }
      if (colWhite) {
        cleanRun++;
        if (cleanRun >= 14) { corridorStart = x - cleanRun + 1; break; }
      } else {
        cleanRun = 0;
      }
    }
    if (corridorStart > 4 && corridorStart <= Math.floor(w * 0.085)) {
      let hasGlyph = false;
      for (let y = 0; y < bandH && !hasGlyph; y++) {
        for (let x = 0; x < corridorStart; x++) {
          const idx = (y * w + x) * 4;
          if (sd[idx] + sd[idx + 1] + sd[idx + 2] < 650) { hasGlyph = true; break; }
        }
      }
      if (hasGlyph) {
        sctx.fillStyle = '#ffffff';
        sctx.fillRect(0, 0, corridorStart, bandH);
        const bb3 = computeNonWhiteBbox(sctx.getImageData(0, 0, w, h).data, w, h, 240);
        if (bb3) cropRect(bb3.l, bb3.t, bb3.r, bb3.b);
      }
    }
  }

  const widthRatio = Math.min(0.98, Math.max(0.24, w / Math.max(rawW * 0.82, w)));
  return { canvas, width: w, height: h, widthRatio };
}

async function stackUrlsToCanvas(urls, cleanOpts) {
  const parts = [];
  for (const u of urls) {
    try {
      const c = await loadImageCanvas(u);
      parts.push(canvasToCleanScan(c, cleanOpts));
    } catch (_) {}
  }
  if (!parts.length) return null;
  if (parts.length === 1) return parts[0];
  const gap = 14;
  const maxW = Math.max(...parts.map((p) => p.width));
  const totH = parts.reduce((a, p) => a + p.height, 0) + gap * (parts.length - 1);
  const out = document.createElement('canvas');
  out.width = maxW;
  out.height = totH;
  const ctx = out.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, maxW, totH);
  let y = 0;
  for (const p of parts) {
    ctx.drawImage(p.canvas, 0, y);
    y += p.height + gap;
  }
  const avgRatio = Math.max(...parts.map((p) => p.widthRatio));
  return { canvas: out, width: maxW, height: totH, widthRatio: avgRatio };
}

async function pngBytesToCanvas(bytes) {
  const blob = new Blob([bytes], { type: 'image/png' });
  const dataUrl = await new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(fr.result);
    fr.onerror = () => reject(fr.error);
    fr.readAsDataURL(blob);
  });
  const img = await new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = () => reject(new Error('PNG decode failed'));
    im.src = dataUrl;
  });
  const c = document.createElement('canvas');
  c.width = img.naturalWidth || img.width;
  c.height = img.naturalHeight || img.height;
  c.getContext('2d').drawImage(img, 0, 0);
  return { canvas: c, width: c.width, height: c.height, widthRatio: 0.98 };
}

function findCleanSliceRow(canvas, approxY, minY) {
  const h = canvas.height;
  const w = canvas.width;
  const target = Math.max(minY + 10, Math.min(h, approxY));
  if (target >= h) return h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const r0 = Math.max(minY + 8, target - 42);
  const r1 = Math.min(h - 1, target + 8);
  const bandH = r1 - r0 + 1;
  if (bandH <= 2) return target;
  const data = ctx.getImageData(0, r0, w, bandH).data;
  const stepX = Math.max(1, Math.floor(w / 140));
  for (let y = r1; y >= r0; y--) {
    const off = (y - r0) * w * 4;
    let dirty = false;
    for (let x = 0; x < w; x += stepX) {
      const i = off + x * 4;
      if (data[i] < 244 || data[i + 1] < 244 || data[i + 2] < 244) {
        dirty = true;
        break;
      }
    }
    if (!dirty) return y;
  }
  return target;
}

async function sliceCanvasForPage(canvas, srcY0, srcY1) {
  const h = Math.max(1, srcY1 - srcY0);
  const nc = document.createElement('canvas');
  nc.width = canvas.width;
  nc.height = h;
  nc.getContext('2d').drawImage(canvas, 0, srcY0, canvas.width, h, 0, 0, canvas.width, h);
  const blob = await new Promise((resolve) => nc.toBlob(resolve, 'image/png'));
  return new Uint8Array(await blob.arrayBuffer());
}

async function buildAqaTypesetPngCanvas(q) {
  const qMarks = Number(q.marks || 8);
  const markLbl = qMarks === 1 ? '1 mark' : `${qMarks} marks`;
  let s = String(q.latex_question || q.plain_text || q.title || '').trim();
  // Strip any accidental leading question number
  s = s.replace(/^\s*(?:\*\*)?(?:Q?\d{1,2})[.:]?(?:\*\*)?\s+(?=[A-Z($\\(])/, '');
  if (q.diagram_images?.length && !s.includes('/api/diagrams/') && !s.includes('data/diagrams/')) {
    s = `${s}\n\n${q.diagram_images.map((d) => `![Diagram](/api/diagrams/${String(d).replace(/^diagrams\//, '')})`).join('\n\n')}`;
  }

  // Normalize marks badges
  let hasExplicitMarks = false;
  s = s.replace(/\*?\(\s*(\d+\s+marks?)\s*\)\*?/gi, (_, mLbl) => {
    hasExplicitMarks = true;
    return `<span style="float:right;font-weight:700;">[${mLbl}]</span>`;
  });
  s = s.replace(/\[\s*(\d+\s+marks?)\s*\]/gi, (_, mLbl) => {
    hasExplicitMarks = true;
    return `<span style="float:right;font-weight:700;">[${mLbl}]</span>`;
  });

  // Detect 1-mark AQA MCQ "Circle your answer."
  const mMcq = /^([\s\S]*?)(Circle your answer\.?)\s*([\s\S]*)$/i.exec(s);
  if (mMcq) {
    const stem = mMcq[1].trim();
    const tail = mMcq[3].trim();
    const mBlk = /^(?:\$\$|\\\[)([\s\S]+?)(?:\$\$|\\\])$/.exec(tail);
    const innerBlk = mBlk ? mBlk[1].trim() : tail;
    const opts = innerBlk.includes('\\qquad')
      ? innerBlk.split(/\\qquad|\\quad/).map((x) => x.trim()).filter(Boolean)
      : [];

    const stemHtml = stem ? formatMarkdownMath(stem) : '';
    let optsHtml = '';
    if (opts.length >= 2 && opts.length <= 5) {
      optsHtml = `
        <div style="display:grid;grid-template-columns:repeat(${opts.length},1fr);gap:10px;text-align:center;margin-top:16px;align-items:center;">
          ${opts.map((o) => `<div>${(o.includes('$') || o.includes('\\(')) ? o : `$\\displaystyle ${o}$`}</div>`).join('')}
        </div>
      `;
    } else if (tail) {
      optsHtml = `<div style="margin-top:12px;">${formatMarkdownMath(tail)}</div>`;
    }
    const html = `
      <div class="math-prose" style="color:#000000;">
        ${stemHtml}
        <p style="margin-top:10px;">Circle your answer.</p>
        <div style="text-align:right;font-weight:700;margin-top:2px;">[${markLbl}]</div>
        ${optsHtml}
      </div>
    `;
    const blob = await rasterizeHtmlToPngBlob(html, {
      widthPx: 660,
      pixelRatio: 2.5,
      padding: '2px 4px',
      fontFamily: 'Arial,"Helvetica Neue",Helvetica,sans-serif',
      fontSize: '15px',
      lineHeight: '1.55',
      extraCss: `
        .q-screenshot-stage .math-prose .katex { font-size: 1.08em; }
        .q-screenshot-stage .math-prose .katex .text,
        .q-screenshot-stage .math-prose .katex .textrm,
        .q-screenshot-stage .math-prose .katex .mord.text,
        .q-screenshot-stage .math-prose .katex .mord:not(.mathnormal):not(.mathit):not(.mathcal):not(.mathbb):not(.mathfrak):not(.amsrm) {
          font-family: "KaTeX_SansSerif", Arial, "Helvetica Neue", Helvetica, sans-serif;
        }
        .q-screenshot-stage .math-prose .katex .mathbf {
          font-family: "KaTeX_SansSerif", Arial, "Helvetica Neue", Helvetica, sans-serif;
          font-weight: 700;
        }
      `,
    });
    const block = await pngBytesToCanvas(new Uint8Array(await blob.arrayBuffer()));
    return { ...block, isScan: false, isMcq: true, hasBuiltInMarks: true };
  }

  let bodyHtml = formatMarkdownMath(s);
  if (!hasExplicitMarks) {
    bodyHtml += `<div style="text-align:right;font-weight:700;margin-top:4px;">[${markLbl}]</div>`;
  }
  const html = `<div class="math-prose" style="color:#000000;">${bodyHtml}<div style="clear:both;"></div></div>`;
  const blob = await rasterizeHtmlToPngBlob(html, {
    widthPx: 660,
    pixelRatio: 2.5,
    padding: '2px 4px',
    fontFamily: 'Arial,"Helvetica Neue",Helvetica,sans-serif',
    fontSize: '15px',
    lineHeight: '1.58',
    extraCss: `
      .q-screenshot-stage .math-prose .katex { font-size: 1.08em; }
      .q-screenshot-stage .math-prose .katex .text,
      .q-screenshot-stage .math-prose .katex .textrm,
      .q-screenshot-stage .math-prose .katex .mord.text,
      .q-screenshot-stage .math-prose .katex .mord:not(.mathnormal):not(.mathit):not(.mathcal):not(.mathbb):not(.mathfrak):not(.amsrm) {
        font-family: "KaTeX_SansSerif", Arial, "Helvetica Neue", Helvetica, sans-serif;
      }
      .q-screenshot-stage .math-prose .katex .mathbf {
        font-family: "KaTeX_SansSerif", Arial, "Helvetica Neue", Helvetica, sans-serif;
        font-weight: 700;
      }
    `,
  });
  const block = await pngBytesToCanvas(new Uint8Array(await blob.arrayBuffer()));
  return { ...block, isScan: false, isMcq: false, hasBuiltInMarks: true };
}

function stripStepCitationTag(tex) {
  let s = String(tex || '').trim();
  s = s.replace(/^\*\*Question\s+\d+:?\*\*\s*/i, '');
  s = s.replace(/(?:\s|\n)*(?:\*\*|__)?\[STEP\s+[I123]+[^\]]*\](?:\*\*|__)?\s*$/i, '');
  return s.trim();
}

function applyStepSlantedIneq(tex) {
  if (!tex) return '';
  let s = String(tex)
    .replace(/⩽/g, '$\\leqslant$')
    .replace(/⩾/g, '$\\geqslant$')
    .replace(/≤/g, '$\\leqslant$')
    .replace(/≥/g, '$\\geqslant$')
    .replace(/\\le(?![a-zA-Z])/g, '\\leqslant')
    .replace(/\\leq(?![a-zA-Z])/g, '\\leqslant')
    .replace(/\\ge(?![a-zA-Z])/g, '\\geqslant')
    .replace(/\\geq(?![a-zA-Z])/g, '\\geqslant');
  // Use wide official STEP \implies in display equations
  s = s.replace(/(\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\])/g, (m) => m.replace(/\\Rightarrow(?![a-zA-Z])/g, '\\implies'));
  return s;
}

function splitStepSubpartsJs(mdText, pat) {
  const stash = [];
  const protectedTxt = String(mdText || '').replace(
    /\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]|\\begin\{(align\*?|gather\*?|equation\*?|cases)\}[\s\S]*?\\end\{\1\}/g,
    (m) => { stash.push(m); return `@@STDM${stash.length - 1}@@`; },
  );
  const lines = protectedTxt.split(/\r?\n/);
  const stemLines = [];
  const parts = [];
  for (const ln of lines) {
    const m = pat.exec(ln);
    if (m) parts.push({ lbl: m[1], lines: [ln.slice(m[0].length).trimStart()] });
    else if (parts.length) parts[parts.length - 1].lines.push(ln);
    else stemLines.push(ln);
  }
  const restore = (ls) => {
    let out = ls.join('\n').trim();
    stash.forEach((dm, i) => { out = out.replace(`@@STDM${i}@@`, () => dm); });
    return out;
  };
  return { stem: restore(stemLines), parts: parts.map((p) => ({ lbl: p.lbl, body: restore(p.lines) })) };
}

function replaceTopLevelStepFracJs(expr) {
  let s = String(expr || '').replace(/\\frac\s*\{\s*(\d{1,2})\s*\}\s*\{\s*(\d{1,2})\s*\}/g, '\\tfrac{$1}{$2}');
  let out = '';
  let i = 0;
  let depth = 0;
  const trigPrefixRe = /(?:\\sin|\\cos|\\tan|\\cot|\\sec|\\csc|\\arcsin|\\arccos|\\arctan)(?:\^\{?-1\}?)?\s*(?:\\left)?\(\s*$/;
  const n = s.length;
  while (i < n) {
    const ch = s[i];
    if (ch === '\\' && i + 1 < n) {
      if (s.startsWith('\\frac', i) && (i + 5 >= n || !/[a-zA-Z]/.test(s[i + 5]))) {
        if (depth === 0 && !trigPrefixRe.test(out)) {
          out += '\\dfrac';
        } else {
          out += '\\frac';
        }
        i += 5;
        continue;
      }
      out += s.slice(i, i + 2);
      i += 2;
      continue;
    }
    if (ch === '{') depth += 1;
    else if (ch === '}') depth = Math.max(0, depth - 1);
    out += ch;
    i += 1;
  }
  return out;
}

function uprightIntDifferentialJs(inner) {
  if (!inner.includes('\\int')) return inner;
  return inner.replace(
    /([\s}\])])d([xytuvwzrs]|\\theta|\\phi|\\varphi|\\alpha)(?![a-zA-Z])/g,
    '$1\\,\\mathrm{d}$2',
  );
}

function promoteStepInlineMathJs(inner) {
  let s = String(inner || '').trim();
  if (!s) return s;
  s = s
    .replace(/\\leq(?![a-zA-Z])|\\le(?![a-zA-Z])/g, '\\leqslant')
    .replace(/\\geq(?![a-zA-Z])|\\ge(?![a-zA-Z])/g, '\\geqslant')
    .replace(/[⩽≤]/g, '\\leqslant ')
    .replace(/[⩾≥]/g, '\\geqslant ');
  s = uprightIntDifferentialJs(s);
  s = replaceTopLevelStepFracJs(s);
  let hasBigOp = false;
  let depth = 0;
  const bigOps = ['\\sum', '\\prod', '\\lim', '\\bigcup', '\\bigcap', '\\int'];
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '\\' && i + 1 < s.length) {
      if (depth === 0) {
        for (const op of bigOps) {
          if (s.startsWith(op, i) && (i + op.length >= s.length || !/[a-zA-Z]/.test(s[i + op.length]))) {
            hasBigOp = true;
            break;
          }
        }
      }
      if (hasBigOp) break;
      i += 1;
      continue;
    }
    if (ch === '{') depth += 1;
    else if (ch === '}') depth = Math.max(0, depth - 1);
  }
  if (hasBigOp && !/^(?:\\displaystyle|\\textstyle)(?![a-zA-Z])/.test(s)) {
    s = `\\displaystyle ${s}`;
  }
  return s;
}

function normalizeStepDisplayMathJs(inner) {
  let s = String(inner || '').trim();
  if (!s) return s;
  s = s
    .replace(/\\leq(?![a-zA-Z])|\\le(?![a-zA-Z])/g, '\\leqslant')
    .replace(/\\geq(?![a-zA-Z])|\\ge(?![a-zA-Z])/g, '\\geqslant')
    .replace(/[⩽≤]/g, '\\leqslant ')
    .replace(/[⩾≥]/g, '\\geqslant ')
    .replace(/\\Rightarrow(?![a-zA-Z])/g, '\\implies');
  s = uprightIntDifferentialJs(s);
  s = s.replace(
    /(?:\\quad|\\qquad|\\hfill)[ \t]*\((\*+|\dagger|\ddagger|\d+)\)\s*([.,]?)\s*$/,
    (_, tag, punct) => `${punct} \\tag{${tag}}`,
  );
  s = s
    .replace(/\\tag\{\s*\\?\*\s*\}/g, '\\tag{$\\ast$}')
    .replace(/\\tag\{\s*\\?\*\\?\*\s*\}/g, '\\tag{$\\ast\\ast$}');
  if (!s.includes('\\begin{')) {
    s = s.replace(/(?<!\\,)(?<!\\ )(?<!\.)\s*,\s*(\\(?:quad|qquad))/g, '\\,, $1');
    s = s.replace(
      /(?<!\\,)(?<!\\ )(?<!\\cdots)(?<!\\ldots)(?<!\\dots)(?<!\.)\s*([.,])(\s*(?:\\tag\{[^}]*\})?\s*)$/,
      '\\,$1$2',
    );
  }
  return s;
}

function normalizeStepProseAndMathJs(mdText, isStem = false) {
  if (!mdText) return '';
  let s = String(mdText).trim();
  const dispStash = [];
  s = s.replace(/[ \t]*\n*[ \t]*(\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\])[ \t]*\n*[ \t]*/g, (_, rawBlk) => {
    const inner = rawBlk.slice(2, -2);
    dispStash.push(`$$${normalizeStepDisplayMathJs(inner)}$$`);
    return `\n@@STDISP${dispStash.length - 1}@@\n`;
  });
  const inlStash = [];
  s = s.replace(/(?<!\\)\$(?!\$)(?:\\.|[^$\\])+\$|\\\([\s\S]*?\\\)/g, (rawI) => {
    const inner = rawI.startsWith('\\(') ? rawI.slice(2, -2) : rawI.slice(1, -1);
    inlStash.push(`$${promoteStepInlineMathJs(inner)}$`);
    return `@@STINL${inlStash.length - 1}@@`;
  });
  s = s
    .replace(/\((\*+)\)/g, (_, stars) => `$(${stars})$`)
    .replace(/[⩽≤]/g, '$\\leqslant$')
    .replace(/[⩾≥]/g, '$\\geqslant$');

  const visLen = (lineStr) => lineStr
    .replace(/@@STINL(\d+)@@/g, (_, idx) => inlStash[Number(idx)])
    .replace(/\$/g, '')
    .replace(/\\[a-zA-Z]+\s*/g, 'x')
    .replace(/[{}*]/g, '')
    .trim().length;

  const rawParas = s.split(/\n{2,}/);
  const outParas = [];
  for (const rp of rawParas) {
    const lines = rp.split(/\r?\n/).map((ln) => ln.trim()).filter(Boolean);
    if (!lines.length) continue;
    let curBuf = [];
    for (let ln of lines) {
      if (/^@@STDISP\d+@@$/.test(ln)) {
        curBuf.push(ln);
        continue;
      }
      if (isStem && /^You may assume that\b.*\.$/.test(ln) && !ln.startsWith('*')) {
        ln = `*${ln}*`;
      }
      if (curBuf.length) {
        const prevLn = curBuf[curBuf.length - 1];
        if (!/^@@STDISP\d+@@$/.test(prevLn)) {
          const prevCheck = prevLn.replace(/@@STINL(\d+)@@/g, (_, idx) => inlStash[Number(idx)]).trim();
          const nxtCheck = ln.replace(/@@STINL(\d+)@@/g, (_, idx) => inlStash[Number(idx)]).trimStart();
          if (/[.?!]\$?$/.test(prevCheck) && visLen(prevLn) <= 70 && /^(?:[A-Z]|\$[A-Z])/.test(nxtCheck)) {
            outParas.push(curBuf.join(' '));
            curBuf = [ln];
            continue;
          }
        }
      }
      curBuf.push(ln);
    }
    if (curBuf.length) {
      let joined = '';
      for (const tok of curBuf) {
        if (/^@@STDISP\d+@@$/.test(tok)) {
          joined += `\n${tok}\n`;
        } else {
          if (joined && !joined.endsWith('\n')) joined += ' ';
          joined += tok;
        }
      }
      outParas.push(joined.trim());
    }
  }
  let res = outParas.join('\n\n');
  res = res.replace(/@@STINL(\d+)@@/g, (_, idx) => inlStash[Number(idx)]);
  res = res.replace(/@@STDISP(\d+)@@/g, (_, idx) => dispStash[Number(idx)]);
  return res;
}

const STEP_CM_CSS_FOR_SVG = `
  *, *::before, *::after { box-sizing: border-box; }
  .step-svg-root {
    margin: 0;
    padding: 1px 0;
    background: #ffffff;
    color: #000000;
    font-family: 'KaTeX_Main', serif;
    font-size: 14.532px;
    line-height: 1.242;
    width: 623.08px;
  }
  .step-2022-q, .step-2022-q p, .step-2022-q div {
    font-family: 'KaTeX_Main', serif !important;
    font-size: 14.532px !important;
    line-height: 1.242 !important;
    color: #000000 !important;
    word-spacing: normal;
    text-rendering: geometricPrecision;
    font-kerning: normal;
  }
  .step-qnum, .step-plbl {
    font-family: 'KaTeX_Main', serif !important;
    font-size: 14.532px !important;
    font-weight: 700 !important;
    line-height: 1.242 !important;
  }
  .step-2022-q p {
    margin: 0 0 10.6px !important;
    text-align: justify !important;
    text-align-last: left !important;
    hyphens: none !important;
  }
  .step-2022-q p:last-child { margin-bottom: 0 !important; }
  .step-2022-q .katex {
    font-size: 1.0em !important;
    line-height: 1.0 !important;
    word-spacing: normal;
  }
  .step-2022-q .katex-display {
    display: block !important;
    width: calc(100% + var(--step-indent, 0px)) !important;
    margin: 13.5px 0 14.5px calc(-1 * var(--step-indent, 0px)) !important;
    text-align: center !important;
    text-align-last: center !important;
  }
  .step-2022-q .katex-display > .katex {
    display: block !important;
    width: 100% !important;
    text-align: center !important;
    text-align-last: center !important;
    font-size: 1.0em !important;
  }
  .step-2022-q .katex-display > .katex > .katex-html {
    display: block !important;
    position: relative !important;
    width: 100% !important;
    text-align: center !important;
    text-align-last: center !important;
  }
  .step-2022-q .katex-display > .katex > .katex-html > .tag {
    position: absolute !important;
    right: 0 !important;
  }
  .step-diag-wrap {
    margin: 13px 0;
    text-align: center;
  }
  .step-diag-img {
    max-width: 72%;
    max-height: 286px;
    width: auto;
    height: auto;
    display: inline-block;
    border: none !important;
    padding: 0 !important;
    background: #fff;
  }
`;

// Direct HTML5 2D <canvas> renderer for Computer Modern labels (page numbers & Section headers).
// Runs in ~0.2ms directly against document.fonts with zero SVG <foreignObject> overhead!
async function renderStepCmCanvasLabel(pdfDoc, text, fontSizePx, bold = false, rightAlign = false, minWidthPx = 0) {
  await ensureStepFontsLoaded();
  const dpr = 3.0;
  const probe = document.createElement('canvas').getContext('2d');
  const fontSpec = `${bold ? '700' : '400'} ${fontSizePx}px "KaTeX_Main", serif`;
  probe.font = fontSpec;
  const metrics = probe.measureText(String(text));
  const wPx = Math.max(minWidthPx, Math.ceil(metrics.width + 4));
  const hPx = Math.ceil(fontSizePx * 1.28);
  const c = document.createElement('canvas');
  c.width = Math.ceil(wPx * dpr);
  c.height = Math.ceil(hPx * dpr);
  const ctx = c.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.fillStyle = '#000000';
  ctx.font = fontSpec;
  ctx.textBaseline = 'top';
  ctx.textAlign = rightAlign ? 'right' : 'left';
  ctx.fillText(String(text), rightAlign ? (wPx - 1) : 1, Math.round(fontSizePx * 0.08));
  const blob = await new Promise((res) => c.toBlob(res, 'image/png'));
  const img = await pdfDoc.embedPng(new Uint8Array(await blob.arrayBuffer()));
  return { img, widthPx: wPx, heightPx: hPx };
}

async function inlineImagesForSvg(container) {
  const imgs = Array.from(container.querySelectorAll('img'));
  await Promise.all(imgs.map(async (im) => {
    const src = im.getAttribute('src') || '';
    if (!src || src.startsWith('data:')) return;
    try {
      const res = await fetch(rewriteStepAssetUrl(staticAwareUrl(src), BASE_URL));
      if (!res.ok) return;
      const blob = await res.blob();
      const dataUrl = await new Promise((resolve, reject) => {
        const fr = new FileReader();
        fr.onload = () => resolve(fr.result);
        fr.onerror = () => reject(fr.error);
        fr.readAsDataURL(blob);
      });
      im.setAttribute('src', dataUrl);
      if (im.decode) await im.decode().catch(() => {});
    } catch (_) {}
  }));
}

function normalizeStepQuestionHtml(q, qNum, baseUrl = BASE_URL, { units = 'px' } = {}) {
  const rawBase = String(q.latex_question || q.plain_text || q.title || '').trim();
  const isPx = units === 'px';
  const k = isPx ? (1 / 0.75035) : 1;
  const u = (ptVal) => `${(ptVal * k).toFixed(2)}${units}`;

  let raw = rewriteStepDiagramLinksInMarkdown(stripStepCitationTag(rawBase), baseUrl);
  if (q.diagram_images?.length && !raw.includes('data/diagrams/') && !raw.includes('/api/diagrams/')) {
    raw = `${raw}\n\n${q.diagram_images.map((d) => {
      const cleanD = String(d).replace(/^diagrams\//, '');
      return `![Diagram](${rewriteStepAssetUrl(`/api/diagrams/${cleanD}`, baseUrl)})`;
    }).join('\n\n')}`;
  }
  raw = raw.replace(
    /(?<=[\.\?!\$\}\)])[ \t]+(?=(?:\*\*|\{\\bfseries\s*)?\((?:i|ii|iii|iv|v|vi|vii|viii)\)(?:\*\*|\})?[ \t]+[A-Za-z\$\\])/g,
    '\n\n',
  );
  const romanPat = /^\s*(?:\*\*|\{\\bfseries\s*)?\(((?:i|ii|iii|iv|v|vi|vii|viii))\)(?:\*\*|\})?\s+/;
  const alphaPat = /^\s*(?:\*\*|\{\\bfseries\s*)?\(([a-f])\)(?:\*\*|\})?\s+/;

  let { stem, parts: romanParts } = splitStepSubpartsJs(raw, romanPat);
  if (!romanParts.length) {
    const cand = splitStepSubpartsJs(raw, alphaPat);
    if (cand.parts.length && cand.parts[0].lbl === 'a') {
      stem = cand.stem;
      romanParts = cand.parts;
    }
  }

  const mdHtml = (md, isStem = false) => {
    const norm = normalizeStepProseAndMathJs(md, isStem)
      .replace(/[ \t]*\n[ \t]*(\$\$[\s\S]*?\$\$)/g, ' $1')
      .replace(/(\$\$[\s\S]*?\$\$)[ \t]*\n[ \t]*(?!\n)/g, '$1 ');
    let htmlStr = formatMarkdownMath(norm).replace(/<br\s*\/?>/gi, ' ');
    htmlStr = htmlStr
      .replace(/class="solution-diagram-img"[^>]*>/g, 'class="step-diag-img">')
      .replace(/class="solution-diagram-wrap"[^>]*>/g, 'class="step-diag-wrap">');
    return htmlStr.replace(/(?<!\$)\$(?!\$)((?:\\.|[^$\\])+?)\$([.,;:!?])/g, '<span style="white-space:nowrap;">$$$1$$$2</span>');
  };

  const partRowHtml = (lblHtml, contentHtml, leftPadPt, lblWidthPt, indentPt = 0) => `
    <div style="display:grid;grid-template-columns:${u(lblWidthPt)} 1fr;align-items:baseline;margin-left:${u(leftPadPt)};--step-indent:${u(indentPt)};">
      <div class="step-plbl">${lblHtml}</div>
      <div style="min-width:0;">${contentHtml}</div>
    </div>
  `;

  let bodyHtml = '';
  const hasStem = Boolean(stem.trim());
  const partGap = `margin-top:${u(22.13)};`;
  if (!hasStem && romanParts.length > 0) {
    romanParts.forEach((rp, idx) => {
      const sub = splitStepSubpartsJs(rp.body, alphaPat);
      const useSub = sub.parts.length && sub.parts[0].lbl === 'a' && !'abcdef'.includes(rp.lbl);
      let innerHtml = useSub ? (sub.stem.trim() ? mdHtml(sub.stem) : '') : mdHtml(rp.body);
      if (useSub) {
        innerHtml += sub.parts.map((sp, si) => `
          <div style="margin-top:${(si === 0 && !sub.stem.trim()) ? '0' : u(si === 0 ? 10.9 : 16.0)};">
            ${partRowHtml(`(${sp.lbl})`, mdHtml(sp.body), 0, 28.79, 88.11)}
          </div>
        `).join('');
      }
      if (idx === 0) {
        bodyHtml += `
          <div style="display:grid;grid-template-columns:${u(30.53)} ${u(28.79)} 1fr;align-items:baseline;--step-indent:${u(59.32)};">
            <div class="step-qnum">${qNum}</div>
            <div class="step-plbl">(${rp.lbl})</div>
            <div style="min-width:0;">${innerHtml}</div>
          </div>
        `;
      } else {
        bodyHtml += `<div style="${partGap}">${partRowHtml(`(${rp.lbl})`, innerHtml, 30.53, 28.79, 59.32)}</div>`;
      }
    });
  } else {
    let qColHtml = hasStem ? mdHtml(stem, true) : '';
    if (romanParts.length > 0) {
      qColHtml += romanParts.map((rp, idx) => {
        const sub = splitStepSubpartsJs(rp.body, alphaPat);
        const useSub = sub.parts.length && sub.parts[0].lbl === 'a' && !'abcdef'.includes(rp.lbl);
        let innerHtml = useSub ? (sub.stem.trim() ? mdHtml(sub.stem) : '') : mdHtml(rp.body);
        if (useSub) {
          innerHtml += sub.parts.map((sp, si) => `
            <div style="margin-top:${(si === 0 && !sub.stem.trim()) ? '0' : u(si === 0 ? 10.9 : 16.0)};">
              ${partRowHtml(`(${sp.lbl})`, mdHtml(sp.body), 0, 28.79, 88.11)}
            </div>
          `).join('');
        }
        return `<div style="margin-top:${u(idx === 0 ? 12.0 : 22.13)};">${partRowHtml(`(${rp.lbl})`, innerHtml, 0, 28.79, 59.32)}</div>`;
      }).join('');
    }
    bodyHtml = `
      <div style="display:grid;grid-template-columns:${u(30.53)} 1fr;align-items:baseline;--step-indent:${u(30.53)};">
        <div class="step-qnum">${qNum}</div>
        <div style="min-width:0;">${qColHtml}</div>
      </div>
    `;
  }
  return `<div class="step-2022-q math-prose">${bodyHtml}</div>`;
}

// Fast single-mount + parallel SVG <foreignObject> batch rasterizer.
// Bypasses html-to-image's slow getComputedStyle loop & font-size Math.floor() bug!
async function rasterizeHtmlBatchToCanvases(entries, {
  widthPx = 623.08,
  pixelRatio = 3.2,
  chunkSize = 3,
  extraCss = STEP_CM_CSS_FOR_SVG,
  rootClass = 'step-svg-root',
  encodePng = true,
  itemGapPx = 24,
  metaFlags = { isScan: false, isMcq: false, hasBuiltInMarks: true, hasEmbeddedQNum: true },
} = {}) {
  if (!entries.length) return [];
  await ensureStepFontsLoaded();
  const fontCss = await getEmbeddedKatexCss();
  await warmUpSvgFonts(fontCss);

  // 1. Single DOM mount for all entries (1 renderMathIn + inlineImages pass!)
  const host = document.createElement('div');
  host.style.cssText = `position:fixed;left:-14000px;top:0;width:${widthPx}px;background:#ffffff;pointer-events:none;`;
  const styleProbe = document.createElement('style');
  styleProbe.textContent = extraCss;
  host.appendChild(styleProbe);

  const boxes = entries.map((ent) => {
    const box = document.createElement('div');
    box.className = 'step-batch-item';
    box.style.cssText = `width:${widthPx}px;padding:1px 0;background:#ffffff;`;
    box.innerHTML = ent.html;
    host.appendChild(box);
    return box;
  });
  document.body.appendChild(host);

  const serializer = new XMLSerializer();
  const chunkJobs = [];
  const svgW = Math.ceil(widthPx);

  try {
    renderMathIn(host);
    await inlineImagesForSvg(host);

    for (let start = 0; start < entries.length; start += chunkSize) {
      const end = Math.min(entries.length, start + chunkSize);
      const wrap = document.createElement('div');
      wrap.className = rootClass;
      wrap.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml');
      wrap.style.width = `${widthPx}px`;
      wrap.style.padding = '1px 0';
      const stClone = document.createElement('style');
      stClone.textContent = fontCss + '\n' + extraCss;
      wrap.appendChild(stClone);

      const sliceBoxes = [];
      let yCursor = 1;
      for (let i = start; i < end; i++) {
        const h = Math.max(16, Math.ceil(boxes[i].getBoundingClientRect().height));
        const bClone = boxes[i].cloneNode(true);
        if (i > start) {
          bClone.style.marginTop = `${itemGapPx}px`;
          yCursor += itemGapPx;
        }
        wrap.appendChild(bClone);
        sliceBoxes.push({
          idx: i,
          yPx: Math.max(0, Math.floor(yCursor * pixelRatio)),
          hPx: Math.max(20, Math.ceil((h + 2) * pixelRatio)),
        });
        yCursor += h;
      }
      const totalH = Math.max(40, Math.ceil(yCursor + 4));
      const serialized = serializer.serializeToString(wrap);
      const svgStr = `<svg xmlns="http://www.w3.org/2000/svg" width="${svgW}" height="${totalH}" viewBox="0 0 ${svgW} ${totalH}"><foreignObject x="0" y="0" width="100%" height="100%">${serialized}</foreignObject></svg>`;
      chunkJobs.push({ svgStr, svgH: totalH, sliceBoxes });
    }
  } finally {
    host.remove();
  }

  // 2. Decode all SVG chunks in parallel (Blob URL first, data URL fallback on Safari/taint)
  const results = new Array(entries.length);
  await Promise.all(chunkJobs.map(async ({ svgStr, svgH, sliceBoxes }) => {
    let blobUrl = '';
    try {
      const svgBlob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
      blobUrl = URL.createObjectURL(svgBlob);
      const img = new Image();
      img.src = blobUrl;
      if (img.decode) await img.decode();
      else await new Promise((res, rej) => { img.onload = res; img.onerror = rej; });

      const sheetCanvas = document.createElement('canvas');
      sheetCanvas.width = Math.ceil(svgW * pixelRatio);
      sheetCanvas.height = Math.ceil(svgH * pixelRatio);
      const sctx = sheetCanvas.getContext('2d');
      sctx.fillStyle = '#ffffff';
      sctx.fillRect(0, 0, sheetCanvas.width, sheetCanvas.height);
      sctx.scale(pixelRatio, pixelRatio);
      sctx.drawImage(img, 0, 0, svgW, svgH);

      // Verify canvas is untainted when using Blob URL; if tainted, fallback to data URI below
      if (encodePng) {
        await new Promise((res, rej) => {
          try {
            sheetCanvas.toBlob((b) => (b ? res(b) : rej(new Error('empty blob'))), 'image/png');
          } catch (err) { rej(err); }
        });
      }

      await Promise.all(sliceBoxes.map(async ({ idx, yPx, hPx }) => {
        const ch = Math.max(1, Math.min(hPx, sheetCanvas.height - yPx));
        const itemC = document.createElement('canvas');
        itemC.width = sheetCanvas.width;
        itemC.height = ch;
        itemC.getContext('2d').drawImage(sheetCanvas, 0, yPx, sheetCanvas.width, ch, 0, 0, sheetCanvas.width, ch);
        let pngBytes = null;
        if (encodePng) {
          const b = await new Promise((res) => itemC.toBlob(res, 'image/png'));
          if (b) pngBytes = new Uint8Array(await b.arrayBuffer());
        }
        results[idx] = { canvas: itemC, width: itemC.width, height: itemC.height, widthRatio: 0.98, pngBytes, ...metaFlags };
      }));
    } catch (_) {
      // Fallback via encoded data:image/svg+xml URI (never taints canvas)
      const img = new Image();
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgStr);
      if (img.decode) await img.decode();
      else await new Promise((res, rej) => { img.onload = res; img.onerror = rej; });

      const sheetCanvas = document.createElement('canvas');
      sheetCanvas.width = Math.ceil(svgW * pixelRatio);
      sheetCanvas.height = Math.ceil(svgH * pixelRatio);
      const sctx = sheetCanvas.getContext('2d');
      sctx.fillStyle = '#ffffff';
      sctx.fillRect(0, 0, sheetCanvas.width, sheetCanvas.height);
      sctx.scale(pixelRatio, pixelRatio);
      sctx.drawImage(img, 0, 0, svgW, svgH);

      await Promise.all(sliceBoxes.map(async ({ idx, yPx, hPx }) => {
        const ch = Math.max(1, Math.min(hPx, sheetCanvas.height - yPx));
        const itemC = document.createElement('canvas');
        itemC.width = sheetCanvas.width;
        itemC.height = ch;
        itemC.getContext('2d').drawImage(sheetCanvas, 0, yPx, sheetCanvas.width, ch, 0, 0, sheetCanvas.width, ch);
        let pngBytes = null;
        if (encodePng) {
          const b = await new Promise((res) => itemC.toBlob(res, 'image/png'));
          if (b) pngBytes = new Uint8Array(await b.arrayBuffer());
        }
        results[idx] = { canvas: itemC, width: itemC.width, height: itemC.height, widthRatio: 0.98, pngBytes, ...metaFlags };
      }));
    } finally {
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    }
  }));
  return results;
}

async function rasterizeStepBatchToCanvases(entries, { widthPx = 623.08, pixelRatio = 3.2 } = {}) {
  return rasterizeHtmlBatchToCanvases(entries, {
    widthPx,
    pixelRatio,
    chunkSize: 3,
    extraCss: STEP_CM_CSS_FOR_SVG,
    rootClass: 'step-svg-root',
    encodePng: true,
    itemGapPx: 24,
  });
}

const SOL_CM_CSS_FOR_SVG = `
  *, *::before, *::after { box-sizing: border-box; }
  .sol-svg-root {
    margin: 0;
    padding: 2px 4px;
    background: #ffffff;
    color: #111827;
    font-family: 'KaTeX_Main', serif;
    font-size: 14.5px;
    line-height: 1.56;
    width: 740px;
  }
  .sol-svg-root .math-prose, .sol-svg-root .math-prose p {
    font-family: 'KaTeX_Main', serif;
    font-size: 14.5px;
    line-height: 1.56;
    color: #111827;
    margin: 0 0 8px;
  }
  .sol-svg-root .math-prose p:last-child { margin-bottom: 0; }
  .sol-svg-root img, .sol-svg-root .solution-diagram-img {
    max-width: 100%;
    height: auto;
    border: none !important;
    padding: 0 !important;
    display: inline-block;
  }
  .sol-svg-root .solution-diagram-wrap { margin: 10px 0; text-align: center; }
`;

async function rasterizeMarkdownBatchToCanvases(entries, { widthPx = 740, pixelRatio = 2.3 } = {}) {
  return rasterizeHtmlBatchToCanvases(entries, {
    widthPx,
    pixelRatio,
    chunkSize: 3,
    extraCss: SOL_CM_CSS_FOR_SVG,
    rootClass: 'sol-svg-root',
    encodePng: false,
    itemGapPx: 20,
    metaFlags: { isScan: false, isMcq: false, hasBuiltInMarks: false, hasEmbeddedQNum: false },
  });
}

async function buildStepTypesetPngCanvas(q, qNum) {
  const html = normalizeStepQuestionHtml(q, qNum, BASE_URL, { units: 'px' });
  const [res] = await rasterizeStepBatchToCanvases([{ html }], { widthPx: 623.08, pixelRatio: 3.2 });
  return res;
}

async function buildStepCmLabelImage(pdfDoc, html, widthPx, fontSizePx, bold = false) {
  const cleanTxt = String(html || '').replace(/<[^>]+>/g, '').trim();
  const isRight = /text-align\s*:\s*right/i.test(String(html || ''));
  return renderStepCmCanvasLabel(pdfDoc, cleanTxt, fontSizePx, bold, isRight, isRight ? widthPx : 0);
}

function drawCoverBarcode(page, x0, y0, label, helv, rgb) {
  const black = rgb(0, 0, 0);
  const bars = [
    [0, 1.2], [2.0, 0.6], [3.2, 1.6], [5.4, 0.5], [6.6, 1.1], [8.4, 0.5],
    [9.6, 1.7], [12.0, 0.6], [13.4, 0.9], [15.0, 1.5], [17.2, 0.5], [18.6, 1.2],
    [20.6, 0.6], [22.0, 1.8], [24.4, 0.5], [25.8, 1.0], [27.6, 0.6], [29.0, 1.4],
    [31.2, 0.5], [32.4, 1.7], [34.8, 0.6], [36.2, 1.1], [38.0, 0.5], [39.2, 1.6],
    [41.6, 0.6], [43.0, 1.0], [44.8, 1.5], [47.0, 0.5], [48.2, 1.3], [50.2, 0.6],
    [51.6, 1.7], [54.0, 0.5], [55.4, 1.0], [57.2, 0.6], [58.6, 1.5], [60.8, 0.6], [62.2, 1.2],
  ];
  for (const [bx, bw] of bars) {
    page.drawRectangle({ x: x0 + bx * MM, y: y0, width: bw * MM, height: 9.5 * MM, color: black });
  }
  const spaced = label.split('').join('  ');
  page.drawText(spaced, { x: x0 + 3 * MM, y: y0 - 3.6 * MM, size: 7.5, font: helv, color: black });
}

function drawRichBulletLine(page, x, y, segments, fonts, size, black) {
  // Dot bullet
  page.drawCircle({ x: x + 1.2 * MM, y: y + 1.1 * MM, size: 0.7 * MM, color: black });
  let cx = x + 3.8 * MM;
  for (const [txt, isBold] of segments) {
    const f = isBold ? fonts.helvBold : fonts.helv;
    page.drawText(txt, { x: cx, y, size, font: f, color: black });
    cx += f.widthOfTextAtSize(txt, size);
  }
}

function drawExaminerTable(page, xRight, yTop, questionCount, fonts, rgb) {
  const { helv, helvBold } = fonts;
  const black = rgb(0, 0, 0);
  const bg = rgb(0.86, 0.86, 0.86);
  const borderW = 0.55;

  if (questionCount <= 16) {
    const col1W = 19 * MM;
    const col2W = 18 * MM;
    const totW = col1W + col2W;
    const xL = xRight - totW;
    const rowH = Math.min(6.0 * MM, (96 * MM) / Math.max(6, questionCount + 3));
    const headH = 6.2 * MM;

    // Header 1: For Examiner's Use
    page.drawRectangle({ x: xL, y: yTop - headH, width: totW, height: headH, color: bg, borderColor: black, borderWidth: borderW });
    page.drawText("For Examiner's Use", { x: xL + 4.5 * MM, y: yTop - headH + 2.1 * MM, size: 8, font: helv, color: black });

    // Header 2: Question | Mark
    const yH2 = yTop - headH * 2;
    page.drawRectangle({ x: xL, y: yH2, width: col1W, height: headH, color: bg, borderColor: black, borderWidth: borderW });
    page.drawRectangle({ x: xL + col1W, y: yH2, width: col2W, height: headH, color: bg, borderColor: black, borderWidth: borderW });
    page.drawText('Question', { x: xL + 3.2 * MM, y: yH2 + 2.1 * MM, size: 8, font: helv, color: black });
    page.drawText('Mark', { x: xL + col1W + 5.2 * MM, y: yH2 + 2.1 * MM, size: 8, font: helv, color: black });

    let ry = yH2;
    for (let i = 1; i <= questionCount; i++) {
      ry -= rowH;
      page.drawRectangle({ x: xL, y: ry, width: col1W, height: rowH, color: bg, borderColor: black, borderWidth: borderW });
      page.drawRectangle({ x: xL + col1W, y: ry, width: col2W, height: rowH, color: bg, borderColor: black, borderWidth: borderW });
      const lbl = String(i);
      const tw = helv.widthOfTextAtSize(lbl, 8.5);
      page.drawText(lbl, { x: xL + (col1W - tw) / 2, y: ry + (rowH - 6) / 2 + 0.5, size: 8.5, font: helv, color: black });
    }
    // TOTAL row
    ry -= headH;
    page.drawRectangle({ x: xL, y: ry, width: col1W, height: headH, color: rgb(0.82, 0.82, 0.82), borderColor: black, borderWidth: 0.8 });
    page.drawRectangle({ x: xL + col1W, y: ry, width: col2W, height: headH, color: rgb(0.82, 0.82, 0.82), borderColor: black, borderWidth: 0.8 });
    page.drawText('TOTAL', { x: xL + 3.5 * MM, y: ry + 2.0 * MM, size: 8.5, font: helvBold, color: black });
    return;
  }

  // Compact 4-column table for > 16 questions
  const cW = 9.5 * MM;
  const totW = cW * 4;
  const xL = xRight - totW;
  const half = Math.ceil(questionCount / 2);
  const rowH = Math.min(5.2 * MM, (96 * MM) / Math.max(6, half + 3));
  const headH = 5.8 * MM;

  page.drawRectangle({ x: xL, y: yTop - headH, width: totW, height: headH, color: bg, borderColor: black, borderWidth: borderW });
  page.drawText("For Examiner's Use", { x: xL + 5 * MM, y: yTop - headH + 1.8 * MM, size: 8, font: helv, color: black });

  const yH2 = yTop - headH * 2;
  for (let c = 0; c < 4; c++) {
    page.drawRectangle({ x: xL + c * cW, y: yH2, width: cW, height: headH, color: bg, borderColor: black, borderWidth: borderW });
    page.drawText(c % 2 === 0 ? 'Q' : 'Mark', { x: xL + c * cW + (c % 2 === 0 ? 3.5 : 1.8) * MM, y: yH2 + 1.8 * MM, size: 7.5, font: helv, color: black });
  }
  let ry = yH2;
  for (let i = 1; i <= half; i++) {
    ry -= rowH;
    const j = i + half;
    for (let c = 0; c < 4; c++) {
      page.drawRectangle({ x: xL + c * cW, y: ry, width: cW, height: rowH, color: bg, borderColor: black, borderWidth: borderW });
    }
    page.drawText(String(i), { x: xL + 3.2 * MM, y: ry + 1.3 * MM, size: 7.8, font: helv, color: black });
    if (j <= questionCount) {
      page.drawText(String(j), { x: xL + 2 * cW + 2.8 * MM, y: ry + 1.3 * MM, size: 7.8, font: helv, color: black });
    }
  }
  ry -= headH;
  page.drawRectangle({ x: xL, y: ry, width: cW * 3, height: headH, color: rgb(0.82, 0.82, 0.82), borderColor: black, borderWidth: 0.8 });
  page.drawRectangle({ x: xL + cW * 3, y: ry, width: cW, height: headH, color: rgb(0.82, 0.82, 0.82), borderColor: black, borderWidth: 0.8 });
  page.drawText('TOTAL', { x: xL + 11 * MM, y: ry + 1.8 * MM, size: 8, font: helvBold, color: black });
}

function drawAqaCoverPage(page, fonts, meta, totalMarks, questionCount) {
  const { helv, helvBold } = fonts;
  const { rgb } = window.PDFLib;
  const black = rgb(0, 0, 0);

  const paperType = meta.paper_type || 'alevel_maths';
  const setClean = safeAscii(meta.set_name || 'Set A');
  const displayDate = formatDisplayDate(meta.paper_date);
  const dur = safeAscii(meta.duration_label || '2 hours');
  const titleText = safeAscii(meta.title || 'Paper 1');
  const mPnum = /Paper\s*(\d)/i.exec(`${titleText} ${setClean}`);
  const paperNum = mPnum ? mPnum[1] : '1';
  const coverSub = /paper\s*\d/i.test(setClean)
    ? setClean
    : (setClean && !['set a', 'default'].includes(setClean.toLowerCase()) ? `Paper ${paperNum} - ${setClean}` : `Paper ${paperNum}`);

  const subjOverride = safeAscii(meta.subject_heading || '').trim().toUpperCase();
  const levelOverride = safeAscii(meta.level_heading || '').trim();
  const isFm = subjOverride ? subjOverride.includes('FURTHER') : (paperType === 'alevel_fm');
  const isMix = !subjOverride && paperType === 'mixed_all';
  const code = isFm ? `7367/${paperNum}` : (isMix ? `KM-MIX/${paperNum}` : `7357/${paperNum}`);
  const baseBarcode = isFm ? `JUN267367${paperNum}01` : `JUN267357${paperNum}01`;
  const shortCode = `Jun26/${isFm ? '7367' : '7357'}/${paperNum}`;
  const levelLbl = levelOverride || (isMix ? 'kmaths' : 'A-level');
  const subjLbl = subjOverride || (isFm ? 'FURTHER MATHEMATICS' : (isMix ? 'MATHEMATICS & STEP' : 'MATHEMATICS'));

  // Clean bold AQA wordmark top-left (no black signal box)
  page.drawText('AQA', { x: 16 * MM, y: A4_H - 27 * MM, size: 30, font: helvBold, color: black });

  // Candidate box (16mm..194mm, rounded chamfered look)
  const boxX = 16 * MM;
  const boxW = 178 * MM;
  const boxY = A4_H - 78 * MM;
  const boxH = 44 * MM;
  page.drawRectangle({ x: boxX, y: boxY, width: boxW, height: boxH, borderColor: rgb(0.25, 0.25, 0.25), borderWidth: 0.55 });
  page.drawText('Please write clearly in block capitals.', { x: boxX + 5 * MM, y: boxY + 37.5 * MM, size: 9.5, font: helv, color: black });

  // Centre number: 5 contiguous tall boxes
  page.drawText('Centre number', { x: boxX + 5 * MM, y: boxY + 29 * MM, size: 9.2, font: helv, color: black });
  page.drawRectangle({ x: boxX + 34 * MM, y: boxY + 26 * MM, width: 41 * MM, height: 8.6 * MM, borderColor: black, borderWidth: 0.55 });
  for (let i = 1; i < 5; i++) {
    page.drawLine({ start: { x: boxX + (34 + i * 8.2) * MM, y: boxY + 26 * MM }, end: { x: boxX + (34 + i * 8.2) * MM, y: boxY + 34.6 * MM }, thickness: 0.5, color: black });
  }
  // Candidate number: 4 contiguous tall boxes
  page.drawText('Candidate number', { x: boxX + 91 * MM, y: boxY + 29 * MM, size: 9.2, font: helv, color: black });
  page.drawRectangle({ x: boxX + 127 * MM, y: boxY + 26 * MM, width: 32.8 * MM, height: 8.6 * MM, borderColor: black, borderWidth: 0.55 });
  for (let i = 1; i < 4; i++) {
    page.drawLine({ start: { x: boxX + (127 + i * 8.2) * MM, y: boxY + 26 * MM }, end: { x: boxX + (127 + i * 8.2) * MM, y: boxY + 34.6 * MM }, thickness: 0.5, color: black });
  }

  page.drawText('Surname', { x: boxX + 5 * MM, y: boxY + 19.5 * MM, size: 9.2, font: helv, color: black });
  page.drawLine({ start: { x: boxX + 43 * MM, y: boxY + 18.5 * MM }, end: { x: boxX + 171 * MM, y: boxY + 18.5 * MM }, thickness: 0.45, color: black });
  page.drawText('Forename(s)', { x: boxX + 5 * MM, y: boxY + 12.2 * MM, size: 9.2, font: helv, color: black });
  page.drawLine({ start: { x: boxX + 43 * MM, y: boxY + 11.2 * MM }, end: { x: boxX + 171 * MM, y: boxY + 11.2 * MM }, thickness: 0.45, color: black });
  page.drawText('Candidate signature', { x: boxX + 5 * MM, y: boxY + 5 * MM, size: 9.2, font: helv, color: black });
  page.drawLine({ start: { x: boxX + 43 * MM, y: boxY + 4 * MM }, end: { x: boxX + 171 * MM, y: boxY + 4 * MM }, thickness: 0.45, color: black });

  // Qualification, Subject, Paper 1
  let y = A4_H - 91 * MM;
  page.drawText(levelLbl, { x: 16 * MM, y, size: 21, font: helv, color: black });
  y -= 9.5 * MM;
  page.drawText(subjLbl, { x: 16 * MM, y, size: 24, font: helvBold, color: black });
  y -= 7.5 * MM;
  page.drawText(coverSub, { x: 16 * MM, y, size: 13.5, font: helv, color: black });
  y -= 5.5 * MM;
  page.drawLine({ start: { x: 16 * MM, y }, end: { x: 194 * MM, y }, thickness: 2.2, color: black });
  y -= 6.5 * MM;

  page.drawText(displayDate, { x: 16 * MM, y, size: 12, font: helv, color: black });
  page.drawText('Morning', { x: 96 * MM, y, size: 12, font: helv, color: black });
  const durTxt = `Time allowed: ${dur}`;
  const durW = helv.widthOfTextAtSize(durTxt, 12);
  page.drawText(durTxt, { x: 194 * MM - durW, y, size: 12, font: helv, color: black });

  // Right column: Shaded Gray "For Examiner's Use" Table
  const bodyTopY = y - 6 * MM;
  drawExaminerTable(page, 194 * MM, bodyTopY, questionCount, fonts, rgb);

  // Left column: Materials, Instructions, Information, Advice
  let ly = bodyTopY - 3 * MM;
  const fLine = isFm
    ? 'You must have the AQA formulae and statistical tables booklet for A-level Mathematics and A-level Further Mathematics.'
    : 'You must have the AQA formulae and statistical tables booklet for A-level Mathematics.';

  const drawBulletParagraph = (segments, maxChars = 62) => {
    if (segments.length === 1) {
      const lines = wrapText(segments[0][0], maxChars);
      for (let idx = 0; idx < lines.length; idx++) {
        if (idx === 0) drawRichBulletLine(page, 16 * MM, ly, [[lines[idx], segments[0][1]]], fonts, 9.4, black);
        else page.drawText(lines[idx], { x: 19.8 * MM, y: ly, size: 9.4, font: helv, color: black });
        ly -= 4.2 * MM;
      }
      return;
    }
    drawRichBulletLine(page, 16 * MM, ly, segments, fonts, 9.4, black);
    ly -= 4.2 * MM;
  };

  page.drawText('Materials', { x: 16 * MM, y: ly, size: 10, font: helvBold, color: black });
  ly -= 4.4 * MM;
  drawBulletParagraph([[fLine, false]], 64);
  drawBulletParagraph([['You should have a scientific calculator that meets the requirements of the specification. (You may use a graphical calculator.)', false]], 64);

  ly -= 2.8 * MM;
  page.drawText('Instructions', { x: 16 * MM, y: ly, size: 10, font: helvBold, color: black });
  ly -= 4.4 * MM;
  drawBulletParagraph([['Use black ink or black ball-point pen. Pencil should only be used for drawing.', false]], 66);
  drawBulletParagraph([['Fill in the boxes at the top of this page.', false]], 66);
  drawRichBulletLine(page, 16 * MM, ly, [['Answer ', false], ['all', true], [' questions.', false]], fonts, 9.4, black);
  ly -= 4.2 * MM;
  drawBulletParagraph([['You must answer each question in the space provided for that question. If you require extra space for your answer(s), use the lined pages at the end of this book. Write the question number against your answer(s).', false]], 64);
  drawRichBulletLine(page, 16 * MM, ly, [['Do ', false], ['not', true], [' write outside the box around each page.', false]], fonts, 9.4, black);
  ly -= 4.2 * MM;
  drawBulletParagraph([['Show all necessary working; otherwise marks for method may be lost.', false]], 66);
  drawBulletParagraph([['Do all rough work in this book. Cross through any work that you do not want to be marked.', false]], 66);

  ly -= 2.8 * MM;
  page.drawText('Information', { x: 16 * MM, y: ly, size: 10, font: helvBold, color: black });
  ly -= 4.4 * MM;
  drawBulletParagraph([['The marks for questions are shown in brackets.', false]], 66);
  drawBulletParagraph([[`The maximum mark for this paper is ${totalMarks}.`, false]], 66);

  ly -= 2.8 * MM;
  page.drawText('Advice', { x: 16 * MM, y: ly, size: 10, font: helvBold, color: black });
  ly -= 4.4 * MM;
  drawBulletParagraph([['Unless stated otherwise, you may quote formulae, without proof, from the booklet.', false]], 66);
  drawBulletParagraph([['You do not necessarily need to use all the space provided.', false]], 66);

  // Bottom rule, barcode, PB code, and bold paper code
  page.drawLine({ start: { x: 16 * MM, y: 27 * MM }, end: { x: 194 * MM, y: 27 * MM }, thickness: 0.5, color: black });
  drawCoverBarcode(page, 16 * MM, 13.5 * MM, baseBarcode, helv, rgb);
  page.drawText(`PB/${shortCode}`, { x: 100 * MM, y: 9.8 * MM, size: 6.5, font: helv, color: black });
  const codeW = helvBold.widthOfTextAtSize(code, 21);
  page.drawText(code, { x: 194 * MM - codeW, y: 10.5 * MM, size: 21, font: helvBold, color: black });
}

function drawAqaBoxFrame(page, pageNum, fonts) {
  const { helv, helvBold, helvObl } = fonts;
  const { rgb } = window.PDFLib;
  const black = rgb(0, 0, 0);
  const borderGray = rgb(0.45, 0.45, 0.45);

  const pTxt = String(pageNum);
  const pw = helv.widthOfTextAtSize(pTxt, 10);
  page.drawText(pTxt, { x: 102.5 * MM - pw / 2, y: 283 * MM, size: 10, font: helv, color: black });

  page.drawRectangle({
    x: 16 * MM,
    y: 22.5 * MM,
    width: 173 * MM,
    height: 251.5 * MM,
    borderColor: borderGray,
    borderWidth: 0.5,
  });

  // Page 2 ONLY wall-to-wall top compartment ("Answer all questions in the spaces provided.")
  if (pageNum === 2) {
    page.drawLine({
      start: { x: 16 * MM, y: 258 * MM },
      end: { x: 189 * MM, y: 258 * MM },
      thickness: 0.5,
      color: borderGray,
    });
    const p1 = 'Answer ';
    const p2 = 'all';
    const p3 = ' questions in the spaces provided.';
    const totalW = helv.widthOfTextAtSize(p1, 10.5) + helvBold.widthOfTextAtSize(p2, 10.5) + helv.widthOfTextAtSize(p3, 10.5);
    let sx = 102.5 * MM - totalW / 2;
    const sy = 264.5 * MM;
    page.drawText(p1, { x: sx, y: sy, size: 10.5, font: helv, color: black });
    sx += helv.widthOfTextAtSize(p1, 10.5);
    page.drawText(p2, { x: sx, y: sy, size: 10.5, font: helvBold, color: black });
    sx += helvBold.widthOfTextAtSize(p2, 10.5);
    page.drawText(p3, { x: sx, y: sy, size: 10.5, font: helv, color: black });
  }

  // Top-right outside-box label
  page.drawText('Do not write', { x: 192.5 * MM, y: 271.5 * MM, size: 7, font: helvObl, color: black });
  page.drawText('outside the', { x: 193 * MM, y: 268.6 * MM, size: 7, font: helvObl, color: black });
  page.drawText('box', { x: 196.2 * MM, y: 265.7 * MM, size: 7, font: helvObl, color: black });
}

function drawAqaBoxFooter(page, pageNum, fonts, shortCode, showTurnOver) {
  const { helv, helvBold } = fonts;
  const { rgb } = window.PDFLib;
  const black = rgb(0, 0, 0);

  const bars = [
    [16.5, 0.8], [17.9, 0.4], [18.8, 1.1], [20.4, 0.4], [21.3, 0.9], [22.8, 0.5],
    [23.8, 1.0], [25.4, 0.4], [26.4, 1.1], [28.0, 0.5], [29.1, 0.8], [30.5, 0.4],
    [31.4, 1.0], [33.0, 0.6],
  ];
  for (const [bx, bw] of bars) {
    page.drawRectangle({ x: bx * MM, y: 13.5 * MM, width: bw * MM, height: 7.2 * MM, color: black });
  }
  const pgDigits = pageNum < 10 ? `0  ${pageNum}` : String(pageNum).split('').join('  ');
  page.drawText(pgDigits, { x: 21 * MM, y: 9.8 * MM, size: 7.5, font: helv, color: black });

  if (showTurnOver) {
    page.drawText('Turn over', { x: 167 * MM, y: 17 * MM, size: 10, font: helvBold, color: black });
    page.drawSvgPath('M 0 0 L 5.4 3.2 L 0 6.4 Z', {
      x: 185.2 * MM,
      y: 21.3 * MM,
      color: black,
    });
  }
  const scTxt = safeAscii(shortCode);
  const scW = helv.widthOfTextAtSize(scTxt, 7);
  page.drawText(scTxt, { x: 189 * MM - scW, y: 9.2 * MM, size: 7, font: helv, color: black });
}

const STEP_CODE39 = {
  0: 'nnnwwnwnn', 1: 'wnnwnnnnw', 2: 'nnwwnnnnw', 3: 'wnwwnnnnn',
  4: 'nnnwwnnnw', 5: 'wnnwwnnnn', 6: 'nnwwwnnnn', 7: 'nnnwnnwnw',
  8: 'wnnwnnwnn', 9: 'nnwwnnwnn', '*': 'nwnnwnwnn',
};

function drawStepBlankPage(pdfDoc, fonts) {
  const { rgb } = window.PDFLib;
  const page = pdfDoc.addPage([A4_W, A4_H]);
  page.drawText('BLANK PAGE', {
    x: 247.8,
    y: A4_H - 239.2,
    size: 15.07,
    font: fonts.helvBold,
    color: rgb(0, 0, 0),
  });
  return page;
}

async function drawStepPageHeaderNum(pdfDoc, page, pageNum, fonts) {
  try {
    const lbl = await buildStepCmLabelImage(pdfDoc, `<div style="text-align:right;">${pageNum}</div>`, 56, 14.545, false);
    const scale = 0.75035;
    const drawW = lbl.widthPx * scale;
    const drawH = lbl.heightPx * scale;
    page.drawImage(lbl.img, {
      x: 524.41 - drawW,
      y: A4_H - 65.7 - 3.2,
      width: drawW,
      height: drawH,
    });
    return;
  } catch (_) {}
  const { rgb } = window.PDFLib;
  const s = String(pageNum);
  const w = fonts.times.widthOfTextAtSize(s, 10.91);
  page.drawText(s, {
    x: 524.2 - w,
    y: A4_H - 65.7,
    size: 10.91,
    font: fonts.times,
    color: rgb(0, 0, 0),
  });
}

async function drawStepCoverPage(pdfDoc, page, fonts, meta, count) {
  const { helv, helvBold } = fonts;
  const { rgb, degrees } = window.PDFLib;
  const black = rgb(0, 0, 0);
  const setClean = String(meta.set_name || 'Set A').trim() || 'Set A';
  const displayDate = formatDisplayDate(meta.paper_date);
  const dur = String(meta.duration_label || '3 hours').trim();
  const paperType = meta.paper_type || 'step';
  const stepLvl = String(meta.step_level || '');
  const codeMap = { 'STEP 1': '9465', 'STEP 2': '9470', 'STEP 3': '9475' };

  let paperCode = codeMap[stepLvl] || '9475';
  let headMain = 'Sixth Term Examination Papers';
  let headSub = codeMap[stepLvl] ? stepLvl.toUpperCase().replace('STEP ', 'MATHEMATICS ') : 'MATHEMATICS 3';

  if (paperType === 'aea') {
    paperCode = '9801';
    headMain = 'Advanced Extension Award';
    headSub = 'MATHEMATICS';
  } else if (paperType === 'interview') {
    paperCode = 'OXB-INT';
    headMain = 'Oxbridge Mathematics Interview';
    headSub = 'PAST INTERVIEW & PRACTICE PROBLEMS';
  } else if (paperType === 'alevel_fm') {
    paperCode = '7367';
    headMain = 'A-Level Further Mathematics';
    headSub = 'FURTHER MATHEMATICS';
  } else if (paperType === 'alevel_maths') {
    paperCode = '7357';
    headMain = 'A-Level Mathematics';
    headSub = 'MATHEMATICS';
  }

  if (String(meta.level_heading || '').trim()) {
    headMain = safeAscii(meta.level_heading).trim();
  }
  const shUp = safeAscii(meta.subject_heading || '').trim().toUpperCase();
  if (shUp && !(paperType === 'step' && shUp === 'MATHEMATICS' && codeMap[stepLvl])) {
    headSub = shUp;
  }

  // 1. Official Cambridge Assessment Admissions Testing crest + wordmark top-right
  try {
    const logoRes = await fetch(`${BASE_URL}static/icons/cambridge_admissions_logo.png`);
    if (logoRes.ok) {
      const logoBytes = new Uint8Array(await logoRes.arrayBuffer());
      const logoImg = await pdfDoc.embedPng(logoBytes);
      page.drawImage(logoImg, { x: 340.45, y: A4_H - 70.96 - 38.63, width: 226.04, height: 38.63 });
    }
  } catch (_) {}

  // 2. Left-margin vertical Code-39 barcode (*8924095334*)
  const bcFull = '*8924095334*';
  const narrowU = 0.78;
  const wideU = narrowU * 2.45;
  let yCurTop = 224.2;
  for (let ci = 0; ci < bcFull.length; ci++) {
    const pat = STEP_CODE39[bcFull[ci]] || STEP_CODE39['0'];
    for (let si = 0; si < pat.length; si++) {
      const hU = pat[si] === 'w' ? wideU : narrowU;
      if (si % 2 === 0) {
        page.drawRectangle({ x: 18.2, y: A4_H - (yCurTop + hU), width: 18.6, height: hU, color: black });
      }
      yCurTop += hU;
    }
    if (ci < bcFull.length - 1) yCurTop += narrowU;
  }
  const bcText = bcFull.split('').join(' ');
  const bcTw = helv.widthOfTextAtSize(bcText, 8.2);
  page.drawText(bcText, {
    x: 42.5,
    y: A4_H - (224.2 + (yCurTop - 224.2 - bcTw) / 2),
    size: 8.2,
    font: helv,
    color: black,
    rotate: degrees(-90),
  });

  // 3. Cover header left & right
  page.drawText(safeAscii(headMain), { x: 85.0, y: A4_H - 151.5, size: 14, font: helvBold, color: black });
  page.drawText(safeAscii(headSub), { x: 85.0, y: A4_H - 171.4, size: 14, font: helvBold, color: black });
  page.drawText(safeAscii(displayDate), { x: 85.0, y: A4_H - 191.2, size: 14, font: helvBold, color: black });

  const sessionLbl = paperType === 'step' ? 'Morning' : safeAscii(setClean);
  const timeLbl = `Time: ${safeAscii(dur)}`;
  const drawR = (txt, yTop, sz, f) => {
    const t = safeAscii(txt);
    const tw = f.widthOfTextAtSize(t, sz);
    page.drawText(t, { x: 564.0 - tw, y: A4_H - yTop, size: sz, font: f, color: black });
  };
  drawR(paperCode, 151.5, 14, helvBold);
  drawR(sessionLbl, 171.3, 12, helv);
  drawR(timeLbl, 191.2, 12, helv);

  // 4. Body copy at exact STEP 3 2022 baseline positions (12pt sans, 13.8pt leading, no bullets)
  let yt = 238.6;
  const drawLine = (t, bold = false) => {
    const f = bold ? helvBold : helv;
    page.drawText(t, { x: 85.0, y: A4_H - yt, size: 12, font: f, color: black });
    yt += 13.8;
  };
  const spaceW = helv.widthOfTextAtSize('i i', 12) - 2 * helv.widthOfTextAtSize('i', 12);
  const drawMixed = (segs) => {
    let cx = 85.0;
    for (const [t, b] of segs) {
      const f = b ? helvBold : helv;
      const leadSp = t.startsWith(' ');
      const trailSp = t.endsWith(' ');
      const core = t.trim();
      if (leadSp) cx += spaceW;
      if (core) {
        page.drawText(core, { x: cx, y: A4_H - yt, size: 12, font: f, color: black });
        cx += f.widthOfTextAtSize(core, 12);
      }
      if (trailSp) cx += spaceW;
    }
    yt += 13.8;
  };

  drawLine('Additional Material: Answer Booklet');
  yt += 13.8;
  drawLine('INSTRUCTIONS TO CANDIDATES', true);
  yt += 6.9;
  drawLine('Read this page carefully, but do not open this question paper until you are told that you');
  drawLine('may do so.');
  yt += 13.8;
  drawLine('Read the additional instructions on the front of the answer booklet.');
  yt += 13.8;
  drawLine('Write your name, centre number, candidate number, date of birth, and indicate the paper');
  drawLine('number in the spaces provided on the answer booklet.');
  yt += 27.6;

  const numWords = { 1: 'one', 2: 'two', 3: 'three', 4: 'four', 5: 'five', 6: 'six' };
  const bestWord = count >= 6 ? 'six' : (numWords[count] || String(count));
  drawLine('INFORMATION FOR CANDIDATES', true);
  yt += 6.9;
  drawLine(`There ${count === 1 ? 'is 1 question' : `are ${count} questions`} in this paper.`);
  yt += 13.8;
  drawLine('Each question is marked out of 20. There is no restriction of choice.');
  yt += 13.8;
  drawLine('All questions attempted will be marked.');
  yt += 13.8;
  drawMixed([
    ['Your final mark will be based on the ', false],
    [bestWord, true],
    [' questions for which you gain the highest marks.', false],
  ]);
  yt += 13.8;
  drawMixed([
    ['You are advised to concentrate on no more than ', false],
    [bestWord, true],
    [' questions. Little credit will be given', false],
  ]);
  drawLine('for fragmentary answers.');
  yt += 13.8;
  drawLine('You must shade the appropriate Question Answered circle on every page of the answer');
  drawLine('booklet that you write on. Failure to do so might mean that some of your answers are not');
  drawLine('marked.');
  yt += 13.8;
  drawLine('There is NO Mathematical Formulae Booklet.', true);
  yt += 13.8;
  drawLine('Calculators are not permitted.', true);
  yt += 27.6;
  drawLine('Wait to be told you may begin before turning this page.', true);

  // 5. Bottom horizontal rule & Cambridge copyright footer
  page.drawLine({ start: { x: 85.0, y: A4_H - 747.5 }, end: { x: 548.4, y: A4_H - 747.5 }, thickness: 0.9, color: black });
  page.drawText('\u00A9 Cambridge University Press & Assessment', { x: 85.0, y: A4_H - 776.4, size: 10, font: helv, color: black });
  const pvW = helv.widthOfTextAtSize('PV1', 10);
  page.drawText('PV1', { x: 552.0 - pvW, y: A4_H - 776.4, size: 10, font: helv, color: black });
}

async function buildQuestionRenderData(q, isAqaBoxStyle, preferModernLatex = false, qNum = 1) {
  const scans = getQuestionScans(q);
  const qRawTxt = (q.latex_question || q.plain_text || '').trim();
  const hasMdbEmbed = /!\[[^\]]*\]\([^)]*diagrams\/mdb\//i.test(qRawTxt);
  const hasLatexQ = Boolean((q.latex_question || '').trim());
  // For STEP papers (!isAqaBoxStyle), NEVER replace typeset text with a full-question scan screenshot!
  // Only fall back to scan crop when a STEP question truly has no latex_question text.
  const needsDiagScan = isAqaBoxStyle && scans.length > 0 && (
    hasMdbEmbed || (AQA_DIAG_RE.test(qRawTxt) && !(q.diagram_images?.length))
  );
  const preferScan = isAqaBoxStyle
    ? (scans.length > 0 && (!hasLatexQ || needsDiagScan || (!preferModernLatex && Boolean(q.pdf_scan_only))))
    : (scans.length > 0 && !hasLatexQ);

  if (preferScan) {
    try {
      const urls = scans.map(resolveScanUrl);
      const stacked = await stackUrlsToCanvas(urls, {
        stripBorders: isAqaBoxStyle,
        stripGutterNum: true,
      });
      if (stacked) return { ...stacked, isScan: true, isMcq: false, hasBuiltInMarks: false, hasEmbeddedQNum: false };
    } catch (_) {}
  }

  if (isAqaBoxStyle && (q.latex_question || q.plain_text || '').trim()) {
    try {
      return await buildAqaTypesetPngCanvas(q);
    } catch (_) {}
  }

  if (!isAqaBoxStyle && (q.latex_question || q.plain_text || '').trim()) {
    try {
      return await buildStepTypesetPngCanvas(q, qNum);
    } catch (_) {}
  }

  let qSrc = q.latex_question || q.plain_text || q.title || '';
  if (q.diagram_images?.length && !qSrc.includes('/api/diagrams/') && !qSrc.includes('data/diagrams/')) {
    qSrc = `${qSrc.trim()}\n\n${q.diagram_images.map((d) => `![Diagram](/api/diagrams/${String(d).replace(/^diagrams\//, '')})`).join('\n\n')}`;
  }
  try {
    // At 615px drawn across 162mm (~459pt), 16.2px renders at true ~12.1pt Computer Modern Serif
    const pngBytes = await renderMarkdownToPngBytes(qSrc, {
      widthPx: isAqaBoxStyle ? 660 : 615,
      pixelRatio: isAqaBoxStyle ? 2.5 : 3.0,
      padding: '4px 6px',
      fontFamily: isAqaBoxStyle
        ? 'Arial,"Helvetica Neue",Helvetica,sans-serif'
        : '"KaTeX_Main","Computer Modern Serif",Georgia,"Times New Roman",serif',
      fontSize: isAqaBoxStyle ? '15px' : '16.2px',
      lineHeight: isAqaBoxStyle ? '1.58' : '1.68',
    });
    const block = await pngBytesToCanvas(pngBytes);
    return { ...block, isScan: false, isMcq: false, hasBuiltInMarks: false };
  } catch (_) {
    const fb = document.createElement('canvas');
    fb.width = 760;
    fb.height = 72;
    const fctx = fb.getContext('2d');
    fctx.fillStyle = '#ffffff';
    fctx.fillRect(0, 0, fb.width, fb.height);
    fctx.fillStyle = '#111111';
    fctx.font = '16px Georgia, serif';
    fctx.fillText(safeAscii(q.title || q.id || 'Question').slice(0, 80), 12, 38);
    return { canvas: fb, width: fb.width, height: fb.height, widthRatio: 0.95, isScan: false, isMcq: false, hasBuiltInMarks: false };
  }
}

function estimateFromLatexSol(lsol) {
  let s = String(lsol || '').trim();
  if (!s) return 0;
  const altRe = /(?:^|\n)\s*(?:#+\s*|\*\*)?(?:alternative\s+method|alt\s+method|method\s*2|way\s*2)\b/im;
  const mAlt = altRe.exec(s);
  if (mAlt && mAlt.index >= 140) {
    s = s.slice(0, mAlt.index).trim();
  }
  s = s.replace(/\((?:condone|accept|allow|awrt|can be implied|do not allow|oe\b|isw\b|ft\b|pi\b)[^)]{0,140}\)/gi, '');
  const linesOut = [];
  let partHdrs = 0;
  for (const ln of s.split(/\r?\n/)) {
    const st = ln.trim();
    if (!st || st === '---') continue;
    if (/^\*\*(?:Official Mark Scheme|Solution Steps)\b/i.test(st)) continue;
    if (/^\*\*Part\b/i.test(st)) {
      partHdrs += 1;
      continue;
    }
    linesOut.push(st);
  }
  if (!linesOut.length) return 0;
  const cleanBody = linesOut.join('\n');
  const matrices = (cleanBody.match(/\\begin\{(?:[pbvV]?matrix|array|cases)\}/g) || []).length;
  const rawBreaks = (cleanBody.match(/\\\\/g) || []).length;
  const alignBreaks = Math.max(0, rawBreaks - matrices * 2);
  const tallOps = (cleanBody.match(/\\(?:d?c?frac|int|sum|prod|sqrt|lim)\b/g) || []).length;
  const stripped = cleanBody
    .replace(/\*\*[MABEd]\d+[A-Za-z]*\*\*/g, '')
    .replace(/\\[a-zA-Z]+/g, 'xx');
  const charLines = stripped.length / 44.0;
  const stepLines = linesOut.length * 2.0 + alignBreaks * 1.45;
  return Math.max(stepLines, charLines) + tallOps * 0.65 + matrices * 2.8 + partHdrs * 1.5;
}

function estimateQuestionAnswerLines(q) {
  const qSrc = String(q.latex_question || q.plain_text || '').trim();
  const qFull = `${q.latex_question || ''} ${q.plain_text || ''}`;
  if (/Circle your answer\.?/i.test(qFull)) return 0;

  const stored = Number(q.answer_lines || 0);
  const lsolRaw = estimateFromLatexSol(q.latex_solution || '');
  const solWithExtra = lsolRaw > 0 ? Math.ceil(lsolRaw * 1.45 + 6) : 0;

  const nSub = (qSrc.match(/(?:^|\n)\s*(?:\*\*)?\((?:[a-h]|i{1,3}|iv|v|vi)\)(?:\*\*)?\s+/gi) || []).length;
  const qTallBonus = Math.min(
    8,
    (qSrc.match(/\\begin\{[pbvV]?matrix\}|\\int\b|\\sum\b|induction|differential equation/gi) || []).length * 2,
  );
  const subBase = nSub >= 2 ? (nSub * 8 + 4 + qTallBonus) : (8 + qTallBonus);

  const marks = Number(q.marks || 8);
  let dyn;
  if (q.source_kind === 'textbook' && (solWithExtra > 0 || stored > 0)) {
    dyn = Math.max(14, subBase, solWithExtra, Math.round(marks * 2.8));
  } else {
    const markBase = (marks <= 1 ? 8 : (marks === 2 ? 13 : Math.round(marks * 4.5) + 4)) + qTallBonus;
    dyn = Math.max(markBase, subBase, solWithExtra);
  }
  return Math.min(90, Math.max(stored, Math.round(dyn)));
}

export async function generateOnlinePdfBytes(questions, meta = {}) {
  const PDFLib = await ensurePdfLib();
  const { PDFDocument, StandardFonts, rgb } = PDFLib;

  const pdfDoc = await PDFDocument.create();
  const helv = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const helvBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const helvObl = await pdfDoc.embedFont(StandardFonts.HelveticaOblique);
  const times = await pdfDoc.embedFont(StandardFonts.TimesRoman);
  const timesBold = await pdfDoc.embedFont(StandardFonts.TimesRomanBold);
  const fonts = { helv, helvBold, helvObl, times, timesBold };

  const paperType = meta.paper_type || 'alevel_maths';
  const defaultWs = !['step', 'aea', 'interview', 'cambridge_ia'].includes(paperType);
  const workingSpace = meta.working_space !== undefined ? Boolean(meta.working_space) : defaultWs;
  const includeSolutions = Boolean(meta.include_solutions);
  const pdfFormat = String(meta.pdf_format || 'auto').toLowerCase();
  const isStepStyle = (pdfFormat === 'step_modern')
    || (pdfFormat !== 'aqa' && (
      ['step', 'aea', 'interview', 'cambridge_ia'].includes(paperType)
      || (paperType === 'worksheet' && !workingSpace && questions.every((q) => ['step', 'aea', 'interview', 'cambridge_ia'].includes(q.track)))
    ));
  const isAqaBoxStyle = !isStepStyle;

  const totalMarks = questions.reduce((acc, q) => acc + Number(q.marks || 8), 0);
  const mPnum = /Paper\s*(\d)/i.exec(`${meta.title || ''} ${meta.set_name || ''}`);
  const paperNum = mPnum ? mPnum[1] : '1';
  const subjUp = safeAscii(meta.subject_heading || '').toUpperCase();
  const codeNum = (subjUp.includes('FURTHER') || paperType === 'alevel_fm') ? '7367' : '7357';
  const shortCode = `Jun26/${codeNum}/${paperNum}`;

  // Page 1 Cover (+ Official Page 2 BLANK PAGE for STEP)
  const coverPage = pdfDoc.addPage([A4_W, A4_H]);
  if (isAqaBoxStyle) {
    drawAqaCoverPage(coverPage, fonts, meta, totalMarks, questions.length);
  } else {
    await drawStepCoverPage(pdfDoc, coverPage, fonts, meta, questions.length);
    drawStepBlankPage(pdfDoc, fonts);
  }

  let pageNum = 2;
  let page = pdfDoc.addPage([A4_W, A4_H]);
  const questionPages = [{ page, pageNum }];
  if (isAqaBoxStyle) drawAqaBoxFrame(page, pageNum, fonts);
  else await drawStepPageHeaderNum(pdfDoc, page, pageNum, fonts);

  const pageTopY = (pn) => (isAqaBoxStyle ? (pn === 2 ? 252 * MM : 268 * MM) : (A4_H - 101.65));
  const minBotY = isAqaBoxStyle ? 28 * MM : 22 * MM;
  let curY = pageTopY(pageNum);

  const newBodyPage = async (drawTurnMsg = false) => {
    if (isAqaBoxStyle && drawTurnMsg && curY - minBotY > 22 * MM) {
      const turnMsg = 'Turn over for the next question';
      const tw = helvBold.widthOfTextAtSize(turnMsg, 10.5);
      page.drawText(turnMsg, {
        x: 102.5 * MM - tw / 2,
        y: Math.max(minBotY + 14 * MM, curY - 18 * MM),
        size: 10.5,
        font: helvBold,
        color: rgb(0, 0, 0),
      });
    }
    pageNum++;
    page = pdfDoc.addPage([A4_W, A4_H]);
    questionPages.push({ page, pageNum });
    if (isAqaBoxStyle) drawAqaBoxFrame(page, pageNum, fonts);
    else await drawStepPageHeaderNum(pdfDoc, page, pageNum, fonts);
    curY = pageTopY(pageNum);
  };

  let lastSection = '';
  const stepSecInfo = (q) => {
    const m = String(q.module || 'Pure').toLowerCase();
    if (m.includes('mech')) return [1, 'Section B:', 'Mechanics'];
    if (m.includes('stat') || m.includes('prob')) return [2, 'Section C:', 'Probability and Statistics'];
    return [0, 'Section A:', 'Pure Mathematics'];
  };
  const stepModulesPresent = new Set(questions.map((q) => stepSecInfo(q)[0]));
  const preserveOrder = Boolean(meta.preserve_order);
  const ranksMonotonic = questions.every((q, i) => i === 0 || stepSecInfo(q)[0] >= stepSecInfo(questions[i - 1])[0]);
  const showStepSections = preserveOrder
    ? (isStepStyle && paperType === 'step' && questions.length >= 6 && stepModulesPresent.size > 1 && ranksMonotonic)
    : (isStepStyle && (stepModulesPresent.size > 1 || (paperType === 'step' && questions.length >= 6)));
  const orderedQuestions = preserveOrder
    ? questions.slice()
    : (showStepSections
      ? questions.map((q, i) => ({ q, i })).sort((a, b) => stepSecInfo(a.q)[0] - stepSecInfo(b.q)[0] || a.i - b.i).map((x) => x.q)
      : questions.slice());

  // Pre-batch render all STEP typeset questions in 1 DOM pass + parallel 3.2x SVG chunks!
  const preRenderedStep = new Map();
  if (isStepStyle) {
    const batchItems = [];
    for (let qi = 0; qi < orderedQuestions.length; qi++) {
      const q = orderedQuestions[qi];
      const hasLatexTxt = Boolean((q.latex_question || '').trim());
      if (hasLatexTxt) {
        batchItems.push({
          idx: qi,
          html: normalizeStepQuestionHtml(q, qi + 1, BASE_URL, { units: 'px' }),
        });
      }
    }
    if (batchItems.length) {
      try {
        const renderedArr = await rasterizeStepBatchToCanvases(batchItems, { widthPx: 623.08, pixelRatio: 3.2 });
        batchItems.forEach((it, bi) => {
          if (renderedArr[bi]) preRenderedStep.set(it.idx, renderedArr[bi]);
        });
      } catch (_) {}
    }
  }

  for (let qi = 0; qi < orderedQuestions.length; qi++) {
    const q = orderedQuestions[qi];
    const qNum = qi + 1;
    const qMarks = Number(q.marks || 8);

    const rdata = preRenderedStep.get(qi)
      || await buildQuestionRenderData(q, isAqaBoxStyle, isStepStyle || (isAqaBoxStyle && q.source_kind === 'textbook'), qNum);
    const colLeftX = isAqaBoxStyle ? 36.5 * MM : (rdata.hasEmbeddedQNum ? 56.67 : 87.20);
    const maxColW = isAqaBoxStyle ? 148 * MM : (rdata.hasEmbeddedQNum ? 467.53 : 437.00);
    const targetW = rdata.isScan
      ? Math.min(maxColW, maxColW * (rdata.widthRatio || 0.94))
      : maxColW;
    const drawW = Math.max(48 * MM, targetW);
    const scale = drawW / rdata.width;
    const totalDrawH = rdata.height * scale;

    const fullStepAvailH = (A4_H - 101.65) - minBotY;
    const minNeededH = isAqaBoxStyle
      ? (workingSpace && !rdata.isMcq
        ? Math.min(totalDrawH, 90 * MM) + 34 * MM
        : Math.min(totalDrawH, 74 * MM) + 12 * MM)
      : (!workingSpace && totalDrawH <= fullStepAvailH - 8
        ? totalDrawH
        : Math.min(totalDrawH, 74 * MM) + 12 * MM);

    if (showStepSections) {
      const [, sPfx, sRest] = stepSecInfo(q);
      const secFull = `${sPfx} ${sRest}`;
      if (secFull !== lastSection) {
        if (lastSection) {
          if (orderedQuestions.length >= 6) {
            await newBodyPage(false);
          } else {
            curY -= 10 * MM;
            if (curY - (44 + minNeededH) < minBotY) await newBodyPage(false);
          }
        }
        try {
          const pfxLbl = await renderStepCmCanvasLabel(pdfDoc, sPfx, 19.11, true, false, 126.34);
          const restLbl = await renderStepCmCanvasLabel(pdfDoc, sRest, 19.11, true, false, 0);
          const sc = 0.75035;
          page.drawImage(pfxLbl.img, { x: 56.67, y: (curY + 5.6) - pfxLbl.heightPx * sc, width: pfxLbl.widthPx * sc, height: pfxLbl.heightPx * sc });
          page.drawImage(restLbl.img, { x: 56.67 + 126.34 * sc, y: (curY + 5.6) - restLbl.heightPx * sc, width: restLbl.widthPx * sc, height: restLbl.heightPx * sc });
        } catch (_) {
          page.drawText(sPfx, { x: 56.67, y: curY - 8.4, size: 14.34, font: timesBold, color: rgb(0, 0, 0) });
          page.drawText(sRest, { x: 151.47, y: curY - 8.4, size: 14.34, font: timesBold, color: rgb(0, 0, 0) });
        }
        curY = A4_H - 155.78;
        lastSection = secFull;
      }
    }

    if (curY < pageTopY(pageNum) - 18 * MM && curY - minNeededH < minBotY) {
      await newBodyPage(true);
    }

    // Draw Question Number in clean left gutter (unless STEP canvas already embeds aligned qNum)
    if (!rdata.hasEmbeddedQNum) {
      if (isAqaBoxStyle) {
        page.drawText(String(qNum), {
          x: 20.5 * MM,
          y: curY - 4.8 * MM,
          size: 11,
          font: helvBold,
          color: rgb(0, 0, 0),
        });
      } else {
        try {
          const qnLbl = await buildStepCmLabelImage(pdfDoc, `${qNum}`, 36, 14.545, true);
          const sc = 0.75035;
          page.drawImage(qnLbl.img, { x: 56.69, y: curY - qnLbl.heightPx * sc, width: qnLbl.widthPx * sc, height: qnLbl.heightPx * sc });
        } catch (_) {
          page.drawText(String(qNum), { x: 56.69, y: curY - 10.5, size: 10.91, font: timesBold, color: rgb(0, 0, 0) });
        }
      }
    }

    // Slice rendered canvas across pages (nudge to clean white row on tall math blocks)
    let srcY = 0;
    while (srcY < rdata.height) {
      const availPts = curY - minBotY;
      if (availPts < 18 * MM) {
        await newBodyPage(false);
      }
      const rawNext = Math.min(rdata.height, srcY + Math.max(40, Math.floor((curY - minBotY) / scale)));
      const nextSrcY = rawNext < rdata.height ? findCleanSliceRow(rdata.canvas, rawNext, srcY) : rdata.height;
      const sliceBytes = (srcY === 0 && nextSrcY === rdata.height && rdata.pngBytes)
        ? rdata.pngBytes
        : await sliceCanvasForPage(rdata.canvas, srcY, nextSrcY);
      const pdfImg = await pdfDoc.embedPng(sliceBytes);
      const sliceH = (nextSrcY - srcY) * scale;
      page.drawImage(pdfImg, {
        x: colLeftX,
        y: curY - sliceH,
        width: drawW,
        height: sliceH,
      });
      curY -= sliceH;
      srcY = nextSrcY;
      if (srcY < rdata.height) {
        await newBodyPage(false);
      }
    }

    if (isAqaBoxStyle) {
      const builtInMarks = rdata.hasBuiltInMarks
        || ['mathsdb_real_paper', 'oxfordaqa_ial', 'oxfordaqa_ial_maths', 'aqa_specimen_paper'].includes(q.source)
        || /\bmarks?\b/i.test((q.plain_text || '').slice(-60));
      if (!builtInMarks) {
        const mLabel = `[${qMarks} mark${qMarks === 1 ? '' : 's'}]`;
        const mw = helvBold.widthOfTextAtSize(mLabel, 10);
        curY -= 4.5 * MM;
        page.drawText(mLabel, { x: 184.5 * MM - mw, y: curY, size: 10, font: helvBold, color: rgb(0, 0, 0) });
      }
      if (workingSpace && !rdata.isMcq) {
        const nLines = estimateQuestionAnswerLines(q);
        for (let li = 0; li < nLines; li++) {
          curY -= 9.15 * MM;
          if (curY < minBotY) {
            await newBodyPage(false);
            curY -= 9.15 * MM;
          }
          page.drawLine({
            start: { x: 36.5 * MM, y: curY },
            end: { x: 184.5 * MM, y: curY },
            thickness: 0.36,
            color: rgb(0.45, 0.45, 0.45),
          });
        }
        curY -= 9 * MM;
      } else {
        curY -= rdata.isMcq ? 10 * MM : 9 * MM;
      }
    } else if (workingSpace && !rdata.isMcq) {
      const nLines = estimateQuestionAnswerLines(q);
      for (let li = 0; li < nLines; li++) {
        curY -= 9.15 * MM;
        if (curY < minBotY) {
          await newBodyPage(false);
          curY -= 9.15 * MM;
        }
        page.drawLine({
          start: { x: 87.24, y: curY },
          end: { x: A4_W - 25 * MM, y: curY },
          thickness: 0.32,
          color: rgb(0.62, 0.62, 0.62),
        });
      }
      curY -= 8 * MM;
    } else {
      curY -= 53.8;
    }
  }

  if (isAqaBoxStyle) {
    if (curY < minBotY + 12 * MM) await newBodyPage(false);
    const endTxt = 'END OF QUESTIONS';
    const ew = helvBold.widthOfTextAtSize(endTxt, 10.5);
    page.drawText(endTxt, { x: 102.5 * MM - ew / 2, y: curY - 4 * MM, size: 10.5, font: helvBold, color: rgb(0, 0, 0) });

    if (workingSpace && orderedQuestions.length >= 3) {
      const nExtraPages = orderedQuestions.length <= 5 ? 1 : 2;
      for (let ep = 0; ep < nExtraPages; ep++) {
        await newBodyPage(false);
        page.drawText('Additional page, if required.', {
          x: 36.5 * MM, y: curY - 3 * MM, size: 9.5, font: helvBold, color: rgb(0, 0, 0),
        });
        page.drawText('Write the question numbers in the left-hand margin.', {
          x: 36.5 * MM, y: curY - 7.2 * MM, size: 9.5, font: helvBold, color: rgb(0, 0, 0),
        });
        curY -= 10 * MM;
        while (curY - 9.15 * MM >= minBotY + 3 * MM) {
          curY -= 9.15 * MM;
          page.drawLine({
            start: { x: 36.5 * MM, y: curY },
            end: { x: 184.5 * MM, y: curY },
            thickness: 0.36,
            color: rgb(0.45, 0.45, 0.45),
          });
        }
      }
    }

    // Draw page footers across all question pages, suppressing "Turn over" on the final question/additional page
    for (let pi = 0; pi < questionPages.length; pi++) {
      const qp = questionPages[pi];
      drawAqaBoxFooter(qp.page, qp.pageNum, fonts, shortCode, pi < questionPages.length - 1);
    }
  } else {
    drawStepBlankPage(pdfDoc, fonts);
  }

  // Optional Worked Solutions Pages
  if (includeSolutions) {
    pageNum++;
    let spage = pdfDoc.addPage([A4_W, A4_H]);
    let sy = A4_H - 22 * MM;
    spage.drawText('kmaths Papers - Worked Solutions & Examiner Notes', {
      x: 20 * MM, y: sy, size: 14, font: helvBold, color: rgb(0, 0, 0),
    });
    sy -= 10 * MM;

    const newSolPage = () => {
      pageNum++;
      spage = pdfDoc.addPage([A4_W, A4_H]);
      sy = A4_H - 20 * MM;
    };

    // Pre-batch render all latex_solution blocks in 1 DOM pass + parallel SVG chunks (cuts 45s -> ~2s!)
    const preRenderedSols = new Map();
    const solBatchItems = [];
    for (let qi = 0; qi < orderedQuestions.length; qi++) {
      const lsol = orderedQuestions[qi].latex_solution;
      if (lsol && String(lsol).trim()) {
        const cleanMd = rewriteStepDiagramLinksInMarkdown(lsol, BASE_URL);
        solBatchItems.push({ idx: qi, html: `<div class="math-prose">${formatMarkdownMath(cleanMd)}</div>` });
      }
    }
    if (solBatchItems.length) {
      try {
        const solArr = await rasterizeMarkdownBatchToCanvases(solBatchItems, { widthPx: 740, pixelRatio: 2.3 });
        solBatchItems.forEach((it, bi) => {
          if (solArr[bi]) preRenderedSols.set(it.idx, solArr[bi]);
        });
      } catch (_) {}
    }

    for (let qi = 0; qi < orderedQuestions.length; qi++) {
      const q = orderedQuestions[qi];
      if (sy < 38 * MM) newSolPage();
      spage.drawText(`Solution ${qi + 1}: ${safeAscii(q.title || q.id).slice(0, 72)}`, {
        x: 20 * MM, y: sy, size: 10.5, font: helvBold, color: rgb(0.08, 0.25, 0.55),
      });
      sy -= 6 * MM;

      let renderedSol = false;
      if (q.latex_solution) {
        try {
          let sb = preRenderedSols.get(qi);
          if (!sb) {
            const sBytes = await renderMarkdownToPngBytes(q.latex_solution, {
              widthPx: 740,
              pixelRatio: 2.2,
              padding: '4px 6px',
              fontFamily: '"KaTeX_Main","Computer Modern Serif",Georgia,"Times New Roman",serif',
              fontSize: '14.5px',
            });
            sb = await pngBytesToCanvas(sBytes);
          }
          const sW = 168 * MM;
          const sScale = sW / sb.width;
          let yPx = 0;
          while (yPx < sb.height) {
            if (sy - 20 * MM < 20 * MM) newSolPage();
            const maxPx = Math.max(40, Math.floor((sy - 18 * MM) / sScale));
            const nextY = Math.min(sb.height, yPx + maxPx);
            const partBytes = await sliceCanvasForPage(sb.canvas, yPx, nextY);
            const pImg = await pdfDoc.embedPng(partBytes);
            const pH = (nextY - yPx) * sScale;
            spage.drawImage(pImg, { x: 20 * MM, y: sy - pH, width: sW, height: pH });
            sy -= pH + 3 * MM;
            yPx = nextY;
            if (yPx < sb.height) newSolPage();
          }
          renderedSol = true;
        } catch (_) {}
      }

      if (q.solution_images?.length) {
        for (const relS of q.solution_images.slice(0, 2)) {
          const urlS = `/api/crops/${String(relS).replace(/^crops\//, '')}`;
          try {
            const sc = await stackUrlsToCanvas([urlS], { stripBorders: false, stripGutterNum: false });
            if (sc) {
              const sW = Math.min(168 * MM, 168 * MM * (sc.widthRatio || 0.95));
              const sScale = sW / sc.width;
              let yPx = 0;
              while (yPx < sc.height) {
                if (sy - 20 * MM < 20 * MM) newSolPage();
                const maxPx = Math.max(40, Math.floor((sy - 18 * MM) / sScale));
                const nextY = Math.min(sc.height, yPx + maxPx);
                const partBytes = await sliceCanvasForPage(sc.canvas, yPx, nextY);
                const pImg = await pdfDoc.embedPng(partBytes);
                const pH = (nextY - yPx) * sScale;
                spage.drawImage(pImg, { x: 20 * MM, y: sy - pH, width: sW, height: pH });
                sy -= pH + 3 * MM;
                yPx = nextY;
                if (yPx < sc.height) newSolPage();
              }
              renderedSol = true;
            }
          } catch (_) {}
        }
      }

      if (!renderedSol) {
        const refTxt = q.solution_pdfs?.length
          ? `Refer to official document(s): ${q.solution_pdfs.slice(0, 3).map((s) => s.label).join(', ')}`
          : 'No written solution attached yet.';
        for (const ln of wrapText(refTxt, 86)) {
          if (sy < 22 * MM) newSolPage();
          spage.drawText(ln, { x: 20 * MM, y: sy, size: 9.5, font: helvObl, color: rgb(0.35, 0.35, 0.35) });
          sy -= 4.5 * MM;
        }
      }
      sy -= 5 * MM;
      if (sy > 24 * MM && qi < questions.length - 1) {
        spage.drawLine({ start: { x: 20 * MM, y: sy }, end: { x: 188 * MM, y: sy }, thickness: 0.4, color: rgb(0.8, 0.8, 0.8) });
        sy -= 6 * MM;
      }
    }
  }

  return await pdfDoc.save();
}
