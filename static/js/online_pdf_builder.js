// Client-side A4 binary PDF generator for GitHub Pages / offline PWA parity.
// Matches authentic official AQA 7357 / 7367 and Cambridge STEP Computer Modern exam layouts 1:1.

import { formatMarkdownMath, getQuestionScans, resolveScanUrl } from './app.js';
import { isStaticOrigin } from './offline_engine.js';
import { rasterizeHtmlToPngBlob, renderMarkdownToPngBytes } from './screenshot_copy.js';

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
  });
  const block = await pngBytesToCanvas(new Uint8Array(await blob.arrayBuffer()));
  return { ...block, isScan: false, isMcq: false, hasBuiltInMarks: true };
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

async function drawStepCoverPage(pdfDoc, page, fonts, meta, count) {
  const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const setClean = String(meta.set_name || 'Set A').trim() || 'Set A';
  const displayDate = formatDisplayDate(meta.paper_date);
  const dur = String(meta.duration_label || '3 hours').trim();
  const paperType = meta.paper_type || 'step';
  const stepLvl = String(meta.step_level || '');
  const codeMap = { 'STEP 1': '9465', 'STEP 2': '9470', 'STEP 3': '9475' };

  let paperCode = codeMap[stepLvl] || '9465/9470/9475';
  let headMain = 'SIXTH TERM EXAMINATION PAPERS';
  let headSub = codeMap[stepLvl] ? stepLvl.toUpperCase().replace('STEP ', 'MATHEMATICS ') : 'MATHEMATICS';
  let extraMat = 'Answer Booklet';

  if (paperType === 'aea') {
    paperCode = '9801';
    headMain = 'ADVANCED EXTENSION AWARD';
    headSub = 'MATHEMATICS';
    extraMat = 'Mathematical Formulae and Statistical Tables';
  } else if (paperType === 'interview') {
    paperCode = 'OXB-INT';
    headMain = 'OXBRIDGE MATHEMATICS INTERVIEW';
    headSub = 'PAST INTERVIEW & PRACTICE PROBLEMS';
    extraMat = 'Plain Working Paper (No Calculator)';
  } else if (paperType === 'alevel_fm') {
    paperCode = '7367';
    headMain = 'A-LEVEL FURTHER MATHEMATICS';
    headSub = 'FURTHER MATHEMATICS';
  } else if (paperType === 'alevel_maths') {
    paperCode = '7357';
    headMain = 'A-LEVEL MATHEMATICS';
    headSub = 'MATHEMATICS';
  }

  if (String(meta.level_heading || '').trim()) {
    headMain = String(meta.level_heading).trim().toUpperCase();
  }
  if (String(meta.subject_heading || '').trim()) {
    headSub = String(meta.subject_heading).trim().toUpperCase();
  }

  const maxNote = (paperType === 'step' && count >= 8)
    ? 'All questions carry equal weight (20 marks). Your best six answers will be counted.'
    : `This custom paper contains ${count} selected question(s).`;
  const subNote = String(meta.subtitle || 'Custom Mathematics Practice Paper');

  const coverHtml = `
    <div style="font-family:'KaTeX_Main','Computer Modern Serif',Georgia,serif;color:#000000;line-height:1.52;">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:16px;">
        <div>
          <div style="font-size:17px;font-weight:700;letter-spacing:0.02em;">${esc(headMain)}</div>
          <div style="font-size:25px;font-weight:700;margin-top:6px;">${esc(headSub)}</div>
          <div style="font-size:15px;font-weight:700;margin-top:6px;">${esc(displayDate)}</div>
        </div>
        <div style="text-align:right;flex-shrink:0;">
          <div style="font-size:17px;font-weight:700;">${esc(paperCode)}</div>
          <div style="font-size:15px;font-weight:700;margin-top:6px;">${esc(setClean)}</div>
          <div style="font-size:15px;margin-top:6px;">Time: ${esc(dur)}</div>
        </div>
      </div>

      <div style="margin-top:26px;font-size:15px;"><strong>Additional Materials:</strong> ${esc(extraMat)}</div>

      <hr style="border:none;border-top:1.4px solid #000;margin:22px 0 14px;" />
      <div style="font-size:15.5px;font-weight:700;">INSTRUCTIONS TO CANDIDATES</div>
      <div style="font-size:15px;margin-top:6px;">Please read this page carefully, but do not open this question paper until you are ready to begin.</div>
      <ul style="font-size:15px;margin:8px 0 18px 22px;padding:0;line-height:1.65;">
        <li>Write your answers clearly on plain paper or in the answer booklet provided.</li>
        <li>Begin each answer on a new page.</li>
        <li>Calculators are <strong>not</strong> permitted unless otherwise stated.</li>
        <li>Formulae booklets are <strong>not</strong> permitted in STEP examinations.</li>
      </ul>

      <div style="font-size:15.5px;font-weight:700;">INFORMATION FOR CANDIDATES</div>
      <ul style="font-size:15px;margin:8px 0 18px 22px;padding:0;line-height:1.65;">
        <li>${esc(maxNote)}</li>
        <li>${esc(subNote)}</li>
        <li>Candidates are reminded that extra credit is given for complete answers and that little credit is given for isolated fragments.</li>
      </ul>
      <hr style="border:none;border-top:1.4px solid #000;margin:14px 0 0;" />
    </div>
  `;

  try {
    const blob = await rasterizeHtmlToPngBlob(coverHtml, {
      widthPx: 620,
      pixelRatio: 2.5,
      padding: '4px 4px',
      fontFamily: '"KaTeX_Main","Computer Modern Serif",Georgia,"Times New Roman",serif',
      fontSize: '15.5px',
      lineHeight: '1.55',
    });
    const pngBytes = new Uint8Array(await blob.arrayBuffer());
    const img = await pdfDoc.embedPng(pngBytes);
    const drawW = 170 * MM;
    const drawH = (img.height / img.width) * drawW;
    page.drawImage(img, { x: 20 * MM, y: A4_H - 22 * MM - drawH, width: drawW, height: drawH });
    const { times } = fonts;
    const { rgb } = window.PDFLib;
    page.drawText(safeAscii(`(c) kmaths Papers - ${meta.title || 'Practice Paper'}`), {
      x: 20 * MM, y: 18 * MM, size: 9, font: times, color: rgb(0.2, 0.2, 0.2),
    });
  } catch (_) {
    const { times, timesBold } = fonts;
    const { rgb } = window.PDFLib;
    const black = rgb(0, 0, 0);
    page.drawText(safeAscii(headMain), { x: 20 * MM, y: A4_H - 34 * MM, size: 14, font: timesBold, color: black });
    page.drawText(safeAscii(headSub), { x: 20 * MM, y: A4_H - 44 * MM, size: 20, font: timesBold, color: black });
    page.drawText(`${setClean} | ${displayDate} | Time: ${dur}`, { x: 20 * MM, y: A4_H - 54 * MM, size: 12, font: times, color: black });
  }
}

async function buildQuestionRenderData(q, isAqaBoxStyle, preferModernLatex = false) {
  const scans = getQuestionScans(q);
  const qRawTxt = (q.latex_question || q.plain_text || '').trim();
  const hasMdbEmbed = /!\[[^\]]*\]\([^)]*diagrams\/mdb\//i.test(qRawTxt);
  const needsDiagScan = scans.length > 0 && (
    hasMdbEmbed || (AQA_DIAG_RE.test(qRawTxt) && !(q.diagram_images?.length))
  );
  const hasLatexQ = Boolean((q.latex_question || '').trim());
  const preferScan = scans.length > 0 && (
    !hasLatexQ
    || needsDiagScan
    || (!preferModernLatex && q.render_mode === 'image')
  );

  if (preferScan) {
    try {
      const urls = scans.map(resolveScanUrl);
      const stacked = await stackUrlsToCanvas(urls, {
        stripBorders: isAqaBoxStyle,
        stripGutterNum: true,
      });
      if (stacked) return { ...stacked, isScan: true, isMcq: false, hasBuiltInMarks: false };
    } catch (_) {}
  }

  if (isAqaBoxStyle && (q.latex_question || q.plain_text || '').trim()) {
    try {
      return await buildAqaTypesetPngCanvas(q);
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
  const workingSpace = Boolean(meta.working_space);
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

  // Page 1 Cover
  const coverPage = pdfDoc.addPage([A4_W, A4_H]);
  if (isAqaBoxStyle) {
    drawAqaCoverPage(coverPage, fonts, meta, totalMarks, questions.length);
  } else {
    await drawStepCoverPage(pdfDoc, coverPage, fonts, meta, questions.length);
  }

  let pageNum = 2;
  let page = pdfDoc.addPage([A4_W, A4_H]);
  const questionPages = [{ page, pageNum }];
  if (isAqaBoxStyle) drawAqaBoxFrame(page, pageNum, fonts);
  else page.drawText(String(pageNum), { x: A4_W / 2 - 4, y: A4_H - 14 * MM, size: 10, font: times, color: rgb(0, 0, 0) });

  const pageTopY = (pn) => (isAqaBoxStyle ? (pn === 2 ? 252 * MM : 268 * MM) : 275 * MM);
  const minBotY = isAqaBoxStyle ? 28 * MM : 22 * MM;
  let curY = pageTopY(pageNum);

  const newBodyPage = (drawTurnMsg = false) => {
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
    else page.drawText(String(pageNum), { x: A4_W / 2 - 4, y: A4_H - 14 * MM, size: 10, font: times, color: rgb(0, 0, 0) });
    curY = pageTopY(pageNum);
  };

  let lastSection = '';
  const stepSecLabel = (q) => {
    const m = String(q.module || 'Pure').toLowerCase();
    if (m.includes('mech')) return 'Section B: Mechanics';
    if (m.includes('stat') || m.includes('prob')) return 'Section C: Probability and Statistics';
    return 'Section A: Pure Mathematics';
  };

  for (let qi = 0; qi < questions.length; qi++) {
    const q = questions[qi];
    const qNum = qi + 1;
    const qMarks = Number(q.marks || 8);

    if (isStepStyle) {
      const sec = stepSecLabel(q);
      if (sec !== lastSection) {
        if (curY < minBotY + 55 * MM) newBodyPage(false);
        page.drawText(sec, { x: 29 * MM, y: curY - 4 * MM, size: 12.5, font: timesBold, color: rgb(0, 0, 0) });
        curY -= 11 * MM;
        lastSection = sec;
      }
    }

    const rdata = await buildQuestionRenderData(q, isAqaBoxStyle, isStepStyle);
    const colLeftX = isAqaBoxStyle ? 36.5 * MM : 28.5 * MM;
    const maxColW = isAqaBoxStyle ? 148 * MM : 162 * MM;
    const targetW = rdata.isScan
      ? Math.min(maxColW, maxColW * (rdata.widthRatio || 0.94))
      : maxColW;
    const drawW = Math.max(48 * MM, targetW);
    const scale = drawW / rdata.width;
    const totalDrawH = rdata.height * scale;

    const minNeededH = isAqaBoxStyle && workingSpace && !rdata.isMcq
      ? Math.min(totalDrawH, 90 * MM) + 34 * MM
      : Math.min(totalDrawH, 100 * MM) + 12 * MM;

    if (curY < pageTopY(pageNum) - 18 * MM && curY - minNeededH < minBotY) {
      newBodyPage(true);
    }

    // Draw Question Number in clean left gutter
    page.drawText(String(qNum), {
      x: isAqaBoxStyle ? 20.5 * MM : 18 * MM,
      y: curY - 4.8 * MM,
      size: isAqaBoxStyle ? 11 : 12,
      font: isAqaBoxStyle ? helvBold : timesBold,
      color: rgb(0, 0, 0),
    });

    // Slice rendered canvas across pages if tall
    let srcY = 0;
    while (srcY < rdata.height) {
      const availPts = curY - minBotY;
      if (availPts < 18 * MM) {
        newBodyPage(false);
      }
      const maxSlicePx = Math.max(40, Math.floor((curY - minBotY) / scale));
      const nextSrcY = Math.min(rdata.height, srcY + maxSlicePx);
      const sliceBytes = await sliceCanvasForPage(rdata.canvas, srcY, nextSrcY);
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
        newBodyPage(false);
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
        const nLines = Math.min(18, Math.max(5, Math.round(qMarks * 2.1)));
        for (let li = 0; li < nLines; li++) {
          curY -= 9.15 * MM;
          if (curY < minBotY) {
            newBodyPage(false);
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
    } else {
      curY -= workingSpace ? 38 * MM : 11 * MM;
    }
  }

  if (isAqaBoxStyle) {
    if (curY < minBotY + 12 * MM) newBodyPage(false);
    const endTxt = 'END OF QUESTIONS';
    const ew = helvBold.widthOfTextAtSize(endTxt, 10.5);
    page.drawText(endTxt, { x: 102.5 * MM - ew / 2, y: curY - 4 * MM, size: 10.5, font: helvBold, color: rgb(0, 0, 0) });

    // Draw page footers across all question pages, suppressing "Turn over" on the final question page
    for (let pi = 0; pi < questionPages.length; pi++) {
      const qp = questionPages[pi];
      drawAqaBoxFooter(qp.page, qp.pageNum, fonts, shortCode, pi < questionPages.length - 1);
    }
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

    for (let qi = 0; qi < questions.length; qi++) {
      const q = questions[qi];
      if (sy < 38 * MM) newSolPage();
      spage.drawText(`Solution ${qi + 1}: ${safeAscii(q.title || q.id).slice(0, 72)}`, {
        x: 20 * MM, y: sy, size: 10.5, font: helvBold, color: rgb(0.08, 0.25, 0.55),
      });
      sy -= 6 * MM;

      let renderedSol = false;
      if (q.latex_solution) {
        try {
          const sBytes = await renderMarkdownToPngBytes(q.latex_solution, {
            widthPx: 740,
            pixelRatio: 2.2,
            padding: '4px 6px',
            fontFamily: '"KaTeX_Main","Computer Modern Serif",Georgia,"Times New Roman",serif',
            fontSize: '14.5px',
          });
          const sb = await pngBytesToCanvas(sBytes);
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
