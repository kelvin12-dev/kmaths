// Near-instant (<0.4s) 1:1 Official 2022 STEP 3 Vector Print-to-PDF Engine
// Zero SVG <foreignObject> font bugs, zero bitmap rasterization, zero 404s under /kmaths/.

import { escHtml, formatMarkdownMath } from './app.js?v=20261226232528';
import { isStaticOrigin } from './offline_engine.js?v=20261226232528';

const BASE_URL = new URL('../../', import.meta.url).toString();
const MM_TO_PT = 72 / 25.4;

export const KATEX_WOFF2_FACES = [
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

const STEP_CODE39 = {
  0: 'nnnwwnwnn', 1: 'wnnwnnnnw', 2: 'nnwwnnnnw', 3: 'wnwwnnnnn',
  4: 'nnnwwnnnw', 5: 'wnnwwnnnn', 6: 'nnwwwnnnn', 7: 'nnnwnnwnw',
  8: 'wnnwnnwnn', 9: 'nnwwnnwnn', '*': 'nwnnwnwnn',
};

export function rewriteStepAssetUrl(u, baseUrl = BASE_URL) {
  let clean = String(u || '').trim();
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

export function rewriteStepDiagramLinksInMarkdown(md, baseUrl = BASE_URL) {
  if (!md) return '';
  return String(md).replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_, alt, url) => {
    return `![${alt}](${rewriteStepAssetUrl(url, baseUrl)})`;
  });
}

let _stepFontsPromise = null;
export function ensureStepFontsLoaded() {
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

export function buildKatexWoff2FontFaceCss(baseUrl = BASE_URL) {
  return KATEX_WOFF2_FACES.map(([fam, style, weight, file]) => (
    `@font-face{font-family:'${fam}';src:url('${baseUrl}static/vendor/katex/fonts/${file}') format('woff2');font-weight:${weight};font-style:${style};font-display:block;}`
  )).join('\n');
}

function formatDisplayDate(dateStr) {
  const s = String(dateStr || '').trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  const dt = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date();
  if (Number.isNaN(dt.getTime())) return 'Wednesday 9 December 2026';
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const months = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];
  return `${days[dt.getDay()]} ${dt.getDate()} ${months[dt.getMonth()]} ${dt.getFullYear()}`;
}

export function stripStepCitationTag(tex) {
  let s = String(tex || '').trim();
  s = s.replace(/^\*\*Question\s+\d+:?\*\*\s*/i, '');
  s = s.replace(/(?:\s|\n)*(?:\*\*|__)?\[STEP\s+[I123]+[^\]]*\](?:\*\*|__)?\s*$/i, '');
  return s.trim();
}

export function splitStepSubpartsJs(mdText, pat) {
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
        if (depth === 0 && !trigPrefixRe.test(out)) out += '\\dfrac';
        else out += '\\frac';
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

export function promoteStepInlineMathJs(inner) {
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

export function normalizeStepDisplayMathJs(inner) {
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

export function normalizeStepProseAndMathJs(mdText, isStem = false) {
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

// 4-column hanging indent grid matching official 2022 STEP 3 PDF in exact pt units:
// Margin L = 56.69pt (20mm), R = 71.01pt (25.05mm), body width = 467.58pt (164.95mm)
// Col 0 (Q num): +0pt  |  Col 1 (stem / (i) lbl): +30.53pt  |  Col 2 ((i) body / (a) lbl): +59.32pt  |  Col 3 ((a) body): +88.11pt
export function normalizeStepQuestionHtml(q, qNum, baseUrl = BASE_URL, { units = 'pt' } = {}) {
  const rawBase = String(q.latex_question || q.plain_text || q.title || '').trim();
  const isPx = units === 'px';
  const k = isPx ? (1 / 0.75035) : 1; // 1pt = 1.3327px at STEP scale
  const u = (ptVal) => `${(ptVal * k).toFixed(2)}${units}`;

  // Fallback to scan crop ONLY if question truly has no latex_question text
  if (!String(q.latex_question || '').trim() && !String(q.plain_text || '').trim() && q.crop_images?.length) {
    const imgUrl = escHtml(rewriteStepAssetUrl(q.crop_images[0], baseUrl));
    return `
      <div class="step-2022-q" style="display:grid;grid-template-columns:${u(30.53)} 1fr;align-items:start;">
        <div class="step-qnum">${qNum}</div>
        <div style="min-width:0;"><img src="${imgUrl}" class="step-diag-img" alt="Question ${qNum}" style="max-width:100%;height:auto;display:block;" /></div>
      </div>
    `;
  }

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
    // Strip UI borders/padding from diagram images so they blend cleanly on pure white paper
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

export function buildStepCode39Svg(codeDigits = '8924095334') {
  const full = `*${codeDigits}*`;
  const narrowU = 0.78;
  const wideU = narrowU * 2.45;
  let yCur = 0;
  const rects = [];
  for (let ci = 0; ci < full.length; ci++) {
    const pat = STEP_CODE39[full[ci]] || STEP_CODE39['0'];
    for (let si = 0; si < pat.length; si++) {
      const hU = pat[si] === 'w' ? wideU : narrowU;
      if (si % 2 === 0) {
        rects.push(`<rect x="0" y="${yCur.toFixed(2)}" width="18.6" height="${hU.toFixed(2)}" fill="#000"/>`);
      }
      yCur += hU;
    }
    if (ci < full.length - 1) yCur += narrowU;
  }
  const bcText = full.split('').join(' ');
  const midY = (yCur / 2).toFixed(2);
  return `
    <svg xmlns="http://www.w3.org/2000/svg" width="32pt" height="${(yCur + 2).toFixed(2)}pt" viewBox="0 0 32 ${(yCur + 2).toFixed(2)}" style="display:block;">
      ${rects.join('')}
      <text x="25.5" y="${midY}" font-family="Arial,Helvetica,sans-serif" font-size="8.2" fill="#000" text-anchor="middle" dominant-baseline="central" transform="rotate(-90 25.5 ${midY})">${escHtml(bcText)}</text>
    </svg>
  `;
}

function estimateLinesQuick(q) {
  const stored = Number(q.answer_lines || 0);
  if (stored >= 6) return Math.min(72, stored);
  const marks = Number(q.marks || 20);
  return Math.min(60, Math.max(18, Math.round(marks * 1.4)));
}

function resolveStepHeaderMeta(questions, meta = {}) {
  const paperType = meta.paper_type || 'step';
  const stepLvl = String(meta.step_level || '');
  const codeMap = { 'STEP 1': '9465', 'STEP 2': '9470', 'STEP 3': '9475' };
  let effLvl = codeMap[stepLvl] ? stepLvl : '';
  if (!effLvl && paperType === 'step') {
    const qPapers = Array.from(new Set(questions.map((q) => q.paper).filter((p) => codeMap[p])));
    effLvl = qPapers.length === 1 ? qPapers[0] : 'STEP 3';
  }
  let paperCode = codeMap[effLvl] || '9475';
  let headMain = 'Sixth Term Examination Papers';
  let headSub = codeMap[effLvl] ? effLvl.toUpperCase().replace('STEP ', 'MATHEMATICS ') : 'MATHEMATICS 3';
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
  if (String(meta.level_heading || '').trim()) headMain = String(meta.level_heading).trim();
  const shUp = String(meta.subject_heading || '').trim().toUpperCase();
  if (shUp && !(paperType === 'step' && shUp === 'MATHEMATICS' && codeMap[effLvl])) headSub = shUp;
  return { paperCode, headMain, headSub };
}

function stepSecInfo(q) {
  const m = String(q.module || 'Pure').toLowerCase();
  if (m.includes('mech')) return [1, 'Section B:', 'Mechanics'];
  if (m.includes('stat') || m.includes('prob')) return [2, 'Section C:', 'Probability and Statistics'];
  return [0, 'Section A:', 'Pure Mathematics'];
}

export function buildStepVectorPaperHtml(questions, meta = {}, baseUrl = BASE_URL) {
  const paperType = meta.paper_type || 'step';
  const setClean = String(meta.set_name || 'Set A').trim() || 'Set A';
  const displayDate = formatDisplayDate(meta.paper_date);
  const dur = String(meta.duration_label || '3 hours').trim();
  const workingSpace = Boolean(meta.working_space);
  const includeSolutions = Boolean(meta.include_solutions);
  const preserveOrder = Boolean(meta.preserve_order);
  const fileTitle = String(meta.pdf_filename || meta.title || 'kmaths_step_paper').replace(/\.pdf$/i, '');

  const modulesPresent = new Set(questions.map((q) => stepSecInfo(q)[0]));
  const showStepSections = preserveOrder
    ? (paperType === 'step' && questions.length >= 6 && modulesPresent.size > 1)
    : (modulesPresent.size > 1 || (paperType === 'step' && questions.length >= 6));
  const orderedQuestions = preserveOrder
    ? questions.slice()
    : (showStepSections
      ? questions.map((q, i) => ({ q, i })).sort((a, b) => stepSecInfo(a.q)[0] - stepSecInfo(b.q)[0] || a.i - b.i).map((x) => x.q)
      : questions.slice());

  const { paperCode, headMain, headSub } = resolveStepHeaderMeta(orderedQuestions, meta);
  const count = orderedQuestions.length;
  const numWords = { 1: 'one', 2: 'two', 3: 'three', 4: 'four', 5: 'five', 6: 'six' };
  const bestWord = count >= 6 ? 'six' : (numWords[count] || String(count));
  const sessionLbl = paperType === 'step' ? 'Morning' : setClean;
  const logoUrl = `${baseUrl}static/icons/cambridge_admissions_logo.png`;
  const fontFaceCss = buildKatexWoff2FontFaceCss(baseUrl);
  const barcodeSvg = buildStepCode39Svg('8924095334');

  // Build flow items (section headers + questions + optional working lines) for post-KaTeX A4 pagination
  let lastSecKey = '';
  const flowItems = [];
  for (let i = 0; i < orderedQuestions.length; i++) {
    const q = orderedQuestions[i];
    const qNum = i + 1;
    let secHeaderHtml = '';
    let forceNewSheet = false;
    if (showStepSections) {
      const [, sPfx, sRest] = stepSecInfo(q);
      const key = `${sPfx} ${sRest}`;
      if (key !== lastSecKey) {
        if (lastSecKey && orderedQuestions.length >= 6) forceNewSheet = true;
        secHeaderHtml = `<div class="step-sec-header"><span class="step-sec-pfx">${escHtml(sPfx)}</span><span>${escHtml(sRest)}</span></div>`;
        lastSecKey = key;
      }
    }
    const qHtml = normalizeStepQuestionHtml(q, qNum, baseUrl, { units: 'pt' });
    const linesCount = workingSpace ? estimateLinesQuick(q) : 0;
    const linesHtml = linesCount > 0
      ? `<div class="step-work-lines">${'<div class="step-wl"></div>'.repeat(linesCount)}</div>`
      : '';
    flowItems.push(`
      <div class="step-flow-item" data-new-sheet="${forceNewSheet ? '1' : '0'}" data-qnum="${qNum}" data-is-sec="${secHeaderHtml ? '1' : '0'}">
        ${secHeaderHtml}
        <div class="step-q-wrap">${qHtml}</div>
        ${linesHtml}
      </div>
    `);
  }

  const solBlocks = includeSolutions ? orderedQuestions.map((q, i) => {
    const solRaw = rewriteStepDiagramLinksInMarkdown(q.latex_solution || '', baseUrl);
    let inner = solRaw
      ? formatMarkdownMath(solRaw)
      : (q.solution_pdfs?.length
        ? `<p style="font-style:italic;color:#444;">Refer to official document(s): ${escHtml(q.solution_pdfs.slice(0, 3).map((s) => s.label).join(', '))}</p>`
        : '<p style="font-style:italic;color:#444;">No written solution attached yet.</p>');
    inner = inner
      .replace(/class="solution-diagram-img"[^>]*>/g, 'class="step-diag-img">')
      .replace(/class="solution-diagram-wrap"[^>]*>/g, 'class="step-diag-wrap">');
    return `
      <div class="step-sol-item">
        <div class="step-sol-title">Solution ${i + 1}: ${escHtml(q.title || q.id)}</div>
        <div class="step-sol-body math-prose">${inner}</div>
      </div>
    `;
  }).join('') : '';

  const fontLoadList = [
    '400 10.95pt KaTeX_Main',
    '700 10.95pt KaTeX_Main',
    'italic 400 10.95pt KaTeX_Main',
    'italic 700 10.95pt KaTeX_Main',
    'italic 400 10.95pt KaTeX_Math',
    'italic 700 10.95pt KaTeX_Math',
    '400 10.95pt KaTeX_AMS',
    '400 10.95pt KaTeX_Size1',
    '400 10.95pt KaTeX_Size2',
    '400 10.95pt KaTeX_Size3',
    '400 10.95pt KaTeX_Size4',
  ];

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${escHtml(fileTitle)}</title>
<link rel="stylesheet" href="${baseUrl}static/vendor/katex/katex.min.css" />
<style>
${fontFaceCss}
@page { size: A4 portrait; margin: 0; }
* { box-sizing: border-box; }
html, body {
  margin: 0;
  padding: 0;
  background: #e5e7eb;
  color: #000000;
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
}
#step-pages-root {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16px;
  padding: 16px 0 36px;
}
.step-sheet {
  position: relative;
  width: 210mm;
  height: 297mm;
  background: #ffffff;
  color: #000000;
  overflow: hidden;
  page-break-after: always;
  break-after: page;
  box-shadow: 0 8px 28px rgba(15, 23, 42, 0.16);
}
.step-sheet:last-child {
  page-break-after: auto;
  break-after: auto;
}

/* Sheet 1: Official Arial Cover Page */
.step-cover {
  font-family: Arial, Helvetica, sans-serif;
  color: #000000;
}
.step-cover-logo {
  position: absolute;
  left: 340.45pt;
  top: 70.96pt;
  width: 226.04pt;
  height: 38.63pt;
  object-fit: contain;
}
.step-cover-barcode {
  position: absolute;
  left: 18.2pt;
  top: 224.2pt;
}
.step-cover-head {
  position: absolute;
  left: 85pt;
  right: 31.28pt;
  top: 138pt;
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  line-height: 19.85pt;
}
.step-cover-head-l {
  font-size: 14pt;
  font-weight: 700;
}
.step-cover-head-r {
  text-align: right;
  font-size: 12pt;
}
.step-cover-head-r .code {
  font-size: 14pt;
  font-weight: 700;
}
.step-cover-body {
  position: absolute;
  left: 85pt;
  width: 463.4pt;
  top: 228pt;
  font-size: 12pt;
  line-height: 13.8pt;
}
.step-cover-body p {
  margin: 0 0 13.8pt;
}
.step-cover-body p.hdr {
  font-weight: 700;
  margin-bottom: 6.9pt;
}
.step-cover-body p.tight {
  margin-bottom: 0;
}
.step-cover-rule {
  position: absolute;
  left: 85pt;
  width: 463.4pt;
  top: 747.5pt;
  border-top: 0.9pt solid #000;
}
.step-cover-foot {
  position: absolute;
  left: 85pt;
  width: 467pt;
  top: 766.5pt;
  display: flex;
  justify-content: space-between;
  font-size: 10pt;
}

/* BLANK PAGE sheet */
.step-blank-label {
  position: absolute;
  left: 0;
  right: 0;
  top: 226pt;
  text-align: center;
  font-family: Arial, Helvetica, sans-serif;
  font-size: 15.07pt;
  font-weight: 700;
  color: #000;
}

/* Question sheets (numbered 2, 3, ... top-right) */
.step-page-num {
  position: absolute;
  top: 53.5pt;
  right: 25.05mm;
  font-family: 'KaTeX_Main', serif;
  font-size: 10.95pt;
  line-height: 1;
  color: #000;
}
.step-sheet-body {
  position: absolute;
  left: 20.0mm;
  right: 25.05mm;
  top: 35.85mm;
  bottom: 22.5mm;
}
.step-sec-header {
  font-family: 'KaTeX_Main', serif;
  font-size: 14.34pt;
  font-weight: 700;
  line-height: 1.2;
  margin: 0 0 37.4pt;
  display: flex;
  align-items: baseline;
  color: #000;
}
.step-sec-pfx {
  display: inline-block;
  width: 33.44mm;
  flex-shrink: 0;
}

/* 1:1 2022 STEP 3 Body Typography */
.step-2022-q, .step-2022-q p, .step-2022-q div {
  font-family: 'KaTeX_Main', serif;
  font-size: 10.95pt;
  line-height: 13.6pt;
  color: #000000;
  text-rendering: geometricPrecision;
  font-kerning: normal;
}
.step-qnum, .step-plbl {
  font-family: 'KaTeX_Main', serif;
  font-size: 10.95pt;
  font-weight: 700;
  line-height: 13.6pt;
}
.step-2022-q p {
  margin: 0 0 8.0pt;
  text-align: justify;
  text-align-last: left;
  hyphens: none;
}
.step-2022-q p:last-child { margin-bottom: 0; }
.step-2022-q .katex {
  font-size: 1.0em;
  line-height: 1.0;
}
.step-2022-q .katex-display {
  display: block;
  width: calc(100% + var(--step-indent, 0pt));
  margin: 10.1pt 0 10.9pt calc(-1 * var(--step-indent, 0pt));
  text-align: center;
  text-align-last: center;
}
.step-2022-q .katex-display > .katex {
  display: block;
  width: 100%;
  text-align: center;
  text-align-last: center;
  font-size: 1.0em;
}
.step-2022-q .katex-display > .katex > .katex-html {
  display: block;
  position: relative;
  width: 100%;
  text-align: center;
  text-align-last: center;
}
.step-2022-q .katex-display > .katex > .katex-html > .tag {
  position: absolute;
  right: 0;
}
.step-diag-wrap {
  margin: 10pt 0;
  text-align: center;
}
.step-diag-img {
  max-width: 72%;
  max-height: 215pt;
  width: auto;
  height: auto;
  display: inline-block;
  border: none;
  padding: 0;
  background: #fff;
}
.step-q-spacer {
  height: 53.6pt;
}
.step-work-lines {
  margin: 6pt 0 18pt 30.53pt;
}
.step-wl {
  height: 9.15mm;
  border-bottom: 0.35pt solid #888;
}

/* Worked Solutions (vector) */
.step-sol-heading {
  font-family: Arial, Helvetica, sans-serif;
  font-size: 14pt;
  font-weight: 700;
  margin: 0 0 12pt;
  color: #000;
}
.step-sol-item {
  margin-bottom: 14pt;
  padding-bottom: 10pt;
  border-bottom: 0.4pt solid #ccc;
}
.step-sol-title {
  font-family: Arial, Helvetica, sans-serif;
  font-size: 10.5pt;
  font-weight: 700;
  color: #14408c;
  margin-bottom: 6pt;
}
.step-sol-body, .step-sol-body p {
  font-family: 'KaTeX_Main', serif;
  font-size: 10.5pt;
  line-height: 1.42;
  color: #000;
  margin: 0 0 5pt;
}

#step-staging {
  position: fixed;
  left: -99999px;
  top: 0;
  width: 164.95mm;
  visibility: hidden;
  pointer-events: none;
}

@media print {
  html, body { background: #ffffff; }
  #step-pages-root { padding: 0; gap: 0; display: block; }
  .step-sheet { box-shadow: none; margin: 0; }
}
</style>
</head>
<body>
<div id="step-pages-root">
  <!-- Sheet 1: Cover -->
  <section class="step-sheet step-cover">
    <img class="step-cover-logo" src="${logoUrl}" alt="Cambridge Assessment Admissions Testing" />
    <div class="step-cover-barcode">${barcodeSvg}</div>
    <div class="step-cover-head">
      <div class="step-cover-head-l">
        <div>${escHtml(headMain)}</div>
        <div>${escHtml(headSub)}</div>
        <div>${escHtml(displayDate)}</div>
      </div>
      <div class="step-cover-head-r">
        <div class="code">${escHtml(paperCode)}</div>
        <div>${escHtml(sessionLbl)}</div>
        <div>Time: ${escHtml(dur)}</div>
      </div>
    </div>
    <div class="step-cover-body">
      <p>Additional Material: Answer Booklet</p>
      <p class="hdr">INSTRUCTIONS TO CANDIDATES</p>
      <p>Read this page carefully, but do not open this question paper until you are told that you may do so.</p>
      <p>Read the additional instructions on the front of the answer booklet.</p>
      <p>Write your name, centre number, candidate number, date of birth, and indicate the paper number in the spaces provided on the answer booklet.</p>
      <p style="height:13.8pt;margin:0;"></p>
      <p class="hdr">INFORMATION FOR CANDIDATES</p>
      <p>There ${count === 1 ? 'is 1 question' : `are ${count} questions`} in this paper.</p>
      <p>Each question is marked out of 20. There is no restriction of choice.</p>
      <p>All questions attempted will be marked.</p>
      <p>Your final mark will be based on the <strong>${escHtml(bestWord)}</strong> questions for which you gain the highest marks.</p>
      <p>You are advised to concentrate on no more than <strong>${escHtml(bestWord)}</strong> questions. Little credit will be given for fragmentary answers.</p>
      <p>You must shade the appropriate Question Answered circle on every page of the answer booklet that you write on. Failure to do so might mean that some of your answers are not marked.</p>
      <p><strong>There is NO Mathematical Formulae Booklet.</strong></p>
      <p><strong>Calculators are not permitted.</strong></p>
      <p style="height:13.8pt;margin:0;"></p>
      <p><strong>Wait to be told you may begin before turning this page.</strong></p>
    </div>
    <div class="step-cover-rule"></div>
    <div class="step-cover-foot">
      <span>\u00A9 Cambridge University Press &amp; Assessment</span>
      <span>PV1</span>
    </div>
  </section>

  <!-- Sheet 2: Official Blank Page -->
  <section class="step-sheet">
    <div class="step-blank-label">BLANK PAGE</div>
  </section>
</div>

<div id="step-staging">
  <div id="step-q-flow">${flowItems.join('')}</div>
  ${includeSolutions ? `<div id="step-sol-flow">${solBlocks}</div>` : ''}
</div>

<script src="${baseUrl}static/vendor/katex/katex.min.js"></script>
<script src="${baseUrl}static/vendor/katex/contrib/auto-render.min.js"></script>
<script>
(async function() {
  const KATEX_OPTS = {
    delimiters: [
      { left: '$$', right: '$$', display: true },
      { left: '\\\\[', right: '\\\\]', display: true },
      { left: '$', right: '$', display: false },
      { left: '\\\\(', right: '\\\\)', display: false },
    ],
    throwOnError: false,
  };
  const root = document.getElementById('step-pages-root');
  const staging = document.getElementById('step-staging');
  const qFlow = document.getElementById('step-q-flow');
  const solFlow = document.getElementById('step-sol-flow');

  try {
    if (window.renderMathInElement) {
      window.renderMathInElement(staging, KATEX_OPTS);
    }
  } catch (_) {}

  // Force load all KaTeX woff2 faces before measuring or printing
  try {
    if (document.fonts && document.fonts.load) {
      await Promise.allSettled(${JSON.stringify(fontLoadList)}.map(function(f) { return document.fonts.load(f); }));
    }
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
  } catch (_) {}

  // Decode all embedded diagrams & crest logo before measuring height
  const imgs = Array.from(document.querySelectorAll('img'));
  await Promise.allSettled(imgs.map(function(im) {
    if (im.complete && im.naturalWidth > 0) return im.decode ? im.decode().catch(function(){}) : Promise.resolve();
    return new Promise(function(res) {
      im.addEventListener('load', function() {
        if (im.decode) im.decode().then(res).catch(res); else res();
      }, { once: true });
      im.addEventListener('error', res, { once: true });
    });
  }));

  function makeSheet(pageNum) {
    const sec = document.createElement('section');
    sec.className = 'step-sheet';
    if (pageNum !== null) {
      const pn = document.createElement('div');
      pn.className = 'step-page-num';
      pn.textContent = String(pageNum);
      sec.appendChild(pn);
    }
    const body = document.createElement('div');
    body.className = 'step-sheet-body';
    sec.appendChild(body);
    root.appendChild(sec);
    return { sec, body };
  }

  let pageNum = 2;
  let cur = makeSheet(pageNum);
  const maxBodyH = cur.body.getBoundingClientRect().height || 901;

  const items = Array.from(qFlow.children);
  const Q_GAP_PX = ${workingSpace ? 0 : (53.6 * 96 / 72).toFixed(1)};

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const forceNew = item.getAttribute('data-new-sheet') === '1';
    if (forceNew && cur.body.children.length > 0) {
      pageNum++;
      cur = makeSheet(pageNum);
    }
    const prevGap = (cur.body.children.length > 0 && !${workingSpace ? 'true' : 'false'}) ? Q_GAP_PX : 0;
    const estH = item.getBoundingClientRect().height;
    const usedH = cur.body.scrollHeight;

    if (cur.body.children.length > 0 && (usedH + prevGap + estH > maxBodyH)) {
      pageNum++;
      cur = makeSheet(pageNum);
    }

    if (cur.body.children.length > 0 && Q_GAP_PX > 0) {
      const sp = document.createElement('div');
      sp.className = 'step-q-spacer';
      cur.body.appendChild(sp);
    }

    // If a single question + working lines exceeds an empty page, split working lines across pages cleanly
    if (estH > maxBodyH) {
      const secHdr = item.querySelector('.step-sec-header');
      const qWrap = item.querySelector('.step-q-wrap');
      const wlBox = item.querySelector('.step-work-lines');
      if (secHdr) cur.body.appendChild(secHdr);
      if (qWrap) cur.body.appendChild(qWrap);
      if (wlBox) {
        const lines = Array.from(wlBox.children);
        let boxNow = document.createElement('div');
        boxNow.className = 'step-work-lines';
        cur.body.appendChild(boxNow);
        for (let li = 0; li < lines.length; li++) {
          boxNow.appendChild(lines[li]);
          if (cur.body.scrollHeight > maxBodyH && boxNow.children.length > 1) {
            boxNow.removeChild(lines[li]);
            pageNum++;
            cur = makeSheet(pageNum);
            boxNow = document.createElement('div');
            boxNow.className = 'step-work-lines';
            cur.body.appendChild(boxNow);
            boxNow.appendChild(lines[li]);
          }
        }
      }
    } else {
      cur.body.appendChild(item);
    }
  }

  // Trailing Official BLANK PAGE
  const blankEnd = document.createElement('section');
  blankEnd.className = 'step-sheet';
  blankEnd.innerHTML = '<div class="step-blank-label">BLANK PAGE</div>';
  root.appendChild(blankEnd);

  // Optional Worked Solutions (vector)
  if (solFlow && solFlow.children.length > 0) {
    let scur = makeSheet(null);
    const sh = document.createElement('div');
    sh.className = 'step-sol-heading';
    sh.textContent = 'kmaths Papers — Worked Solutions & Examiner Notes';
    scur.body.appendChild(sh);
    const sMaxH = scur.body.getBoundingClientRect().height || 901;
    const sols = Array.from(solFlow.children);
    for (let si = 0; si < sols.length; si++) {
      const sb = sols[si];
      scur.body.appendChild(sb);
      if (scur.body.scrollHeight > sMaxH && scur.body.children.length > 1) {
        scur.body.removeChild(sb);
        scur = makeSheet(null);
        scur.body.appendChild(sb);
      }
    }
  }

  staging.remove();
  window.__kmathsStepReady = true;
  window.__kmathsStepPageCount = root.children.length;
  try {
    window.parent && window.parent.postMessage({ type: 'kmaths-step-print-ready', pages: root.children.length }, '*');
  } catch (_) {}
})();
</script>
</body>
</html>`;
}

export async function openStepVectorPdfExporter(questions, meta = {}, { autoPrint = true, onDirectPdf = null } = {}) {
  if (!questions?.length) return;
  await ensureStepFontsLoaded();

  const t0 = performance.now();
  const safeFile = String(meta.pdf_filename || meta.title || 'kmaths_step_paper')
    .trim()
    .replace(/\.pdf$/i, '')
    .replace(/[^a-z0-9_-]+/gi, '_') || 'kmaths_step_paper';

  const html = buildStepVectorPaperHtml(questions, { ...meta, pdf_filename: safeFile }, BASE_URL);
  document.getElementById('kmaths-step-vector-overlay')?.remove();

  const ov = document.createElement('div');
  ov.id = 'kmaths-step-vector-overlay';
  ov.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(15,23,42,0.72);display:flex;flex-direction:column;';
  ov.innerHTML = `
    <div style="display:flex;gap:10px;align-items:center;padding:10px 16px;background:#111827;color:#fff;font:600 13.5px -apple-system,BlinkMacSystemFont,sans-serif;flex-wrap:wrap;">
      <div style="flex:1;min-width:200px;">
        <span>Vector STEP Paper — ${escHtml(safeFile)}.pdf</span>
        <span id="ksv-status" style="margin-left:10px;font-weight:400;font-size:12px;color:#93c5fd;">Loading Computer Modern fonts...</span>
      </div>
      <button id="ksv-print" disabled style="padding:8px 14px;background:#2563eb;color:#fff;border:0;border-radius:7px;font-weight:600;cursor:pointer;opacity:0.6;">Save Vector PDF (Instant)</button>
      <button id="ksv-direct" style="padding:8px 14px;background:#1f2937;color:#fff;border:1px solid #374151;border-radius:7px;font-weight:600;cursor:pointer;">Download Direct .pdf File</button>
      <button id="ksv-close" style="padding:8px 12px;background:#374151;color:#fff;border:0;border-radius:7px;cursor:pointer;">Close</button>
    </div>
    <iframe id="ksv-frame" style="flex:1;border:0;background:#e5e7eb;width:100%;"></iframe>
  `;
  document.body.appendChild(ov);

  const fr = ov.querySelector('#ksv-frame');
  const statusEl = ov.querySelector('#ksv-status');
  const printBtn = ov.querySelector('#ksv-print');
  const directBtn = ov.querySelector('#ksv-direct');
  const closeBtn = ov.querySelector('#ksv-close');

  const triggerPrint = () => {
    const prevTitle = document.title;
    document.title = safeFile;
    try {
      fr.contentWindow.focus();
      fr.contentWindow.print();
    } catch (_) {}
    setTimeout(() => { document.title = prevTitle; }, 1200);
  };

  let onMsg = null;
  const cleanup = () => {
    if (onMsg) window.removeEventListener('message', onMsg);
    ov.remove();
  };

  onMsg = (ev) => {
    if (ev.source !== fr.contentWindow) return;
    if (ev.data?.type === 'kmaths-step-print-ready') {
      const ms = Math.round(performance.now() - t0);
      statusEl.textContent = `Ready · ${ev.data.pages} A4 pages · ${ms}ms · True Vector Computer Modern`;
      printBtn.disabled = false;
      printBtn.style.opacity = '1';
      if (autoPrint) setTimeout(triggerPrint, 60);
    }
  };
  window.addEventListener('message', onMsg);

  closeBtn.addEventListener('click', cleanup);
  printBtn.addEventListener('click', triggerPrint);
  directBtn.addEventListener('click', async () => {
    directBtn.disabled = true;
    directBtn.textContent = 'Building .pdf...';
    try {
      if (typeof onDirectPdf === 'function') {
        await onDirectPdf();
      } else {
        const { generateOnlinePdfBytes } = await import('./online_pdf_builder.js?v=20261226232528');
        const bytes = await generateOnlinePdfBytes(questions, { ...meta, pdf_format: 'step_modern', pdf_filename: safeFile });
        const blob = new Blob([bytes], { type: 'application/pdf' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${safeFile}.pdf`;
        document.body.appendChild(a);
        a.click();
        setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 60000);
      }
      directBtn.textContent = 'Downloaded!';
      setTimeout(() => { directBtn.textContent = 'Download Direct .pdf File'; directBtn.disabled = false; }, 1800);
    } catch (err) {
      statusEl.textContent = `Direct PDF error: ${err?.message || err}`;
      directBtn.textContent = 'Download Direct .pdf File';
      directBtn.disabled = false;
    }
  });

  fr.srcdoc = html;
  return true;
}
