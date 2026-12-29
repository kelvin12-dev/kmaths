// Renders any question (Original Scan PNGs OR Modern Font KaTeX + Diagrams)
// into a crisp Retina PNG Blob and copies it straight to the system clipboard.

import { escHtml, formatMarkdownMath, getQuestionScans, openImageLightbox, renderMathIn, resolveScanUrl, toast } from './app.js?v=20261229212344';
import { isStaticOrigin } from './offline_engine.js?v=20261229212344';

const BASE_URL = new URL('../../', import.meta.url).toString();

function assetUrl(u) {
  if (!u) return u;
  if (!isStaticOrigin()) return u;
  if (u.startsWith('/api/diagrams/')) return `${BASE_URL}data/diagrams/${u.slice('/api/diagrams/'.length)}`;
  if (u.startsWith('/api/crops/')) return `${BASE_URL}data/crops/${u.slice('/api/crops/'.length)}`;
  if (u.startsWith('/api/solution-crop-img/')) return `${BASE_URL}data/solution_crops/${u.slice('/api/solution-crop-img/'.length)}`;
  return u;
}

const KATEX_FONTS = [
  ['KaTeX_Main', 'normal', '400', 'KaTeX_Main-Regular.woff2'],
  ['KaTeX_Main', 'normal', '700', 'KaTeX_Main-Bold.woff2'],
  ['KaTeX_Main', 'italic', '400', 'KaTeX_Main-Italic.woff2'],
  ['KaTeX_Main', 'italic', '700', 'KaTeX_Main-BoldItalic.woff2'],
  ['KaTeX_Math', 'italic', '400', 'KaTeX_Math-Italic.woff2'],
  ['KaTeX_Math', 'italic', '700', 'KaTeX_Math-BoldItalic.woff2'],
  ['KaTeX_AMS', 'normal', '400', 'KaTeX_AMS-Regular.woff2'],
  ['KaTeX_Caligraphic', 'normal', '400', 'KaTeX_Caligraphic-Regular.woff2'],
  ['KaTeX_Caligraphic', 'normal', '700', 'KaTeX_Caligraphic-Bold.woff2'],
  ['KaTeX_Fraktur', 'normal', '400', 'KaTeX_Fraktur-Regular.woff2'],
  ['KaTeX_Fraktur', 'normal', '700', 'KaTeX_Fraktur-Bold.woff2'],
  ['KaTeX_Script', 'normal', '400', 'KaTeX_Script-Regular.woff2'],
  ['KaTeX_Typewriter', 'normal', '400', 'KaTeX_Typewriter-Regular.woff2'],
  ['KaTeX_Size1', 'normal', '400', 'KaTeX_Size1-Regular.woff2'],
  ['KaTeX_Size2', 'normal', '400', 'KaTeX_Size2-Regular.woff2'],
  ['KaTeX_Size3', 'normal', '400', 'KaTeX_Size3-Regular.woff2'],
  ['KaTeX_Size4', 'normal', '400', 'KaTeX_Size4-Regular.woff2'],
  ['KaTeX_SansSerif', 'normal', '400', 'KaTeX_SansSerif-Regular.woff2'],
  ['KaTeX_SansSerif', 'normal', '700', 'KaTeX_SansSerif-Bold.woff2'],
  ['KaTeX_SansSerif', 'italic', '400', 'KaTeX_SansSerif-Italic.woff2'],
];

let _fontCssPromise = null;
export async function getEmbeddedKatexCss() {
  if (_fontCssPromise) return _fontCssPromise;
  _fontCssPromise = (async () => {
    const cssRes = await fetch(`${BASE_URL}static/vendor/katex/katex.min.css`).then((r) => (r.ok ? r.text() : '')).catch(() => '');
    const faceBlocks = await Promise.all(KATEX_FONTS.map(async ([fam, style, weight, file]) => {
      try {
        const res = await fetch(`${BASE_URL}static/vendor/katex/fonts/${file}`);
        if (!res.ok) return '';
        const buf = await res.arrayBuffer();
        const bytes = new Uint8Array(buf);
        let bin = '';
        for (let i = 0; i < bytes.length; i += 0x8000) {
          bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        }
        const b64 = btoa(bin);
        return `@font-face{font-family:'${fam}';src:url('data:font/woff2;base64,${b64}') format('woff2');font-weight:${weight};font-style:${style};}`;
      } catch (_) {
        return '';
      }
    }));
    const strippedCss = cssRes.replace(/@font-face\s*\{[^}]*\}/g, '');
    return faceBlocks.join('\n') + '\n' + strippedCss;
  })();
  return _fontCssPromise;
}

let _svgFontWarmupPromise = null;
export async function warmUpSvgFonts(fontCss) {
  if (_svgFontWarmupPromise) return _svgFontWarmupPromise;
  _svgFontWarmupPromise = (async () => {
    try {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="60" height="30"><foreignObject width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml"><style>${fontCss}</style><span style="font-family:'KaTeX_Main',serif;font-weight:400;">a</span><span style="font-family:'KaTeX_Main',serif;font-weight:700;">b</span><span style="font-family:'KaTeX_Main',serif;font-style:italic;">c</span><span style="font-family:'KaTeX_Math',serif;font-style:italic;">x</span><span style="font-family:'KaTeX_AMS',serif;">\u2a7d</span></div></foreignObject></svg>`;
      const im = new Image();
      im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
      if (im.decode) await im.decode().catch(() => {});
      else await new Promise((r) => { im.onload = r; im.onerror = r; });
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    } catch (_) {}
  })();
  return _svgFontWarmupPromise;
}

async function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

async function fetchAsImage(url) {
  const res = await fetch(assetUrl(url));
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  const blob = await res.blob();
  const dataUrl = await blobToDataUrl(blob);
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ img, dataUrl });
    img.onerror = () => reject(new Error(`Failed to decode image ${url}`));
    img.src = dataUrl;
  });
}

async function renderImageUrlsPngBlob(urlList, pad = 20) {
  if (!urlList?.length) throw new Error('No image available.');
  const loaded = await Promise.all(urlList.map((u) => fetchAsImage(u)));
  const imgs = loaded.map((x) => x.img);
  const gap = 16;
  const maxW = Math.max(...imgs.map((im) => im.naturalWidth || im.width));
  const totalH = imgs.reduce((a, im) => a + (im.naturalHeight || im.height), 0) + gap * (imgs.length - 1);

  const canvas = document.createElement('canvas');
  canvas.width = maxW + pad * 2;
  canvas.height = totalH + pad * 2;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  let y = pad;
  for (const im of imgs) {
    ctx.drawImage(im, pad, y);
    y += (im.naturalHeight || im.height) + gap;
  }
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Canvas PNG export failed'))), 'image/png');
  });
}

async function renderScanPngBlob(q) {
  const scans = getQuestionScans(q);
  if (!scans.length) throw new Error('No original scan images for this question.');
  return renderImageUrlsPngBlob(scans.map((rel) => resolveScanUrl(rel)), 24);
}

async function inlineImagesInside(el) {
  const imgs = Array.from(el.querySelectorAll('img'));
  await Promise.all(imgs.map(async (im) => {
    const src = im.getAttribute('src') || '';
    if (!src || src.startsWith('data:')) return;
    try {
      const { dataUrl } = await fetchAsImage(src);
      im.setAttribute('src', dataUrl);
    } catch (_) {}
  }));
}

async function ensureHtmlToImage() {
  if (window.htmlToImage?.toBlob) return;
  await new Promise((resolve, reject) => {
    const sc = document.createElement('script');
    sc.src = `${BASE_URL}static/vendor/html-to-image.min.js`;
    sc.onload = resolve;
    sc.onerror = () => reject(new Error('Failed to load html-to-image.min.js'));
    document.head.appendChild(sc);
  });
}

export async function rasterizeHtmlToPngBlob(
  innerHtml,
  {
    widthPx = 760,
    pixelRatio = 2.5,
    padding = '24px 28px',
    fontFamily = '"KaTeX_Main","Computer Modern Serif",Georgia,"Times New Roman",serif',
    fontSize = '16px',
    lineHeight = '1.72',
    extraCss = '',
  } = {},
) {
  await ensureHtmlToImage();
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:-12000px;top:0;z-index:-1;background:#ffffff;pointer-events:none;';

  const stage = document.createElement('div');
  stage.className = 'q-screenshot-stage';
  stage.style.width = `${widthPx}px`;
  stage.innerHTML = innerHtml;
  host.appendChild(stage);
  document.body.appendChild(host);

  try {
    renderMathIn(stage);
    const fontCss = await getEmbeddedKatexCss();
    const styleTag = document.createElement('style');
    styleTag.textContent = fontCss + `
      .q-screenshot-stage{background:#ffffff;color:#111827;padding:${padding};font-family:${fontFamily};box-sizing:border-box;}
      .q-screenshot-stage .math-prose{font-family:${fontFamily};font-size:${fontSize};line-height:${lineHeight};color:#111827;}
      .q-screenshot-stage .math-prose p{margin:0 0 10px;}
      .q-screenshot-stage .math-prose p:last-child{margin-bottom:0;}
      .solution-diagram-img{max-width:100%;height:auto;border:none !important;padding:0 !important;}
      ${extraCss}
    `;
    stage.prepend(styleTag);
    await inlineImagesInside(stage);
    if (document.fonts?.load) {
      await Promise.allSettled([
        document.fonts.load('400 15px KaTeX_Main'),
        document.fonts.load('700 15px KaTeX_Main'),
        document.fonts.load('italic 400 15px KaTeX_Main'),
        document.fonts.load('bold italic 700 15px KaTeX_Main'),
        document.fonts.load('italic 400 15px KaTeX_Math'),
        document.fonts.load('bold italic 700 15px KaTeX_Math'),
        document.fonts.load('400 15px KaTeX_AMS'),
        document.fonts.load('400 15px KaTeX_SansSerif'),
        document.fonts.load('700 15px KaTeX_SansSerif'),
      ]);
    }
    await document.fonts?.ready;
    await warmUpSvgFonts(fontCss);
    if (!window.htmlToImage?.toBlob) {
      throw new Error('Screenshot library not loaded');
    }
    const blob = await window.htmlToImage.toBlob(stage, {
      pixelRatio,
      backgroundColor: '#ffffff',
      width: widthPx,
      cacheBust: false,
      fontEmbedCSS: fontCss,
    });
    if (!blob) throw new Error('Failed to rasterize question screenshot');
    return blob;
  } finally {
    host.remove();
  }
}

export async function renderMarkdownToPngBytes(markdownText, opts = {}) {
  const html = `<div class="math-prose">${formatMarkdownMath(markdownText || '')}</div>`;
  const blob = await rasterizeHtmlToPngBlob(html, opts);
  return new Uint8Array(await blob.arrayBuffer());
}

export async function renderModernLatexPngBlob(q, { widthPx = 760, pixelRatio = 2.5, showHeader = true } = {}) {
  let qSrc = q.latex_question || q.plain_text || q.title || '';
  if (q.diagram_images?.length && !qSrc.includes('/api/diagrams/') && !qSrc.includes('data/diagrams/')) {
    qSrc = `${qSrc.trim()}\n\n${q.diagram_images.map((d) => `![Diagram](/api/diagrams/${String(d).replace(/^diagrams\//, '')})`).join('\n\n')}`;
  }
  const innerHtml = `
    ${showHeader ? `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px;padding-bottom:8px;border-bottom:1px solid #e5e7eb;">
        <div style="font-weight:700;font-size:15px;color:#111827;">${escHtml(q.title || q.id)}</div>
        <div style="font-size:12px;font-weight:600;color:#4b5563;">${escHtml(q.board || '')}${q.marks ? ` · [${q.marks} marks]` : ''}</div>
      </div>
    ` : ''}
    <div class="math-prose">${formatMarkdownMath(qSrc)}</div>
  `;
  return rasterizeHtmlToPngBlob(innerHtml, { widthPx, pixelRatio });
}

export async function renderQuestionPngBlob(q, { mode = 'auto' } = {}) {
  const scans = getQuestionScans(q);
  const wantImage = mode === 'image' || (mode === 'auto' && scans.length > 0);
  if (wantImage && scans.length) {
    return renderScanPngBlob(q);
  }
  return renderModernLatexPngBlob(q);
}

function copyPngBlobWithFallback(blobPromise, previewTitle, toastLabel) {
  if (navigator.clipboard?.write && typeof ClipboardItem !== 'undefined') {
    const item = new ClipboardItem({ 'image/png': blobPromise });
    return navigator.clipboard.write([item]).then(() => {
      toast(`${toastLabel} copied to clipboard (PNG)! Paste straight into your notes.`);
      return true;
    }).catch(async () => {
      const blob = await blobPromise;
      const url = URL.createObjectURL(blob);
      openImageLightbox(url, `${previewTitle} — Screenshot (Right-Click / Long-Press to Copy)`);
      toast('Opened screenshot preview — copy or save image.');
      return false;
    });
  }
  return blobPromise.then((blob) => {
    const url = URL.createObjectURL(blob);
    openImageLightbox(url, `${previewTitle} — Screenshot`);
    toast('Opened screenshot preview — right-click or long-press to copy image.');
    return false;
  }).catch((err) => {
    toast(`Screenshot error: ${err.message}`);
    return false;
  });
}

export function copyQuestionScreenshot(q, { mode = 'auto', label = '' } = {}) {
  if (!q) return Promise.resolve(false);
  return copyPngBlobWithFallback(
    renderQuestionPngBlob(q, { mode }),
    q.title || q.id,
    label || 'Question screenshot',
  );
}

export function copyImageUrlScreenshot(relOrUrl, label = 'Worked Example Question') {
  if (!relOrUrl) return Promise.resolve(false);
  const url = resolveScanUrl(relOrUrl);
  return copyPngBlobWithFallback(
    renderImageUrlsPngBlob([url], 16),
    label,
    label,
  );
}
