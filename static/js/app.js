// Main SPA router, global state, KaTeX renderer, and UI helpers

import { renderTodayView } from './views/today.js';
import { renderSolveView } from './views/solve.js';
import { renderSundayView } from './views/sunday.js';
import { renderCompletedView } from './views/completed.js';
import { renderFlashcardsView } from './views/flashcards.js';
import { renderExploreView } from './views/explore.js';
import { renderSiklosView } from './views/siklos.js';
import { renderTextbooksView } from './views/textbooks.js';
import { renderInterviewsView } from './views/interviews.js';
import { renderPapersView } from './views/papers.js';
import { renderTimedExamView } from './views/timed_exam.js';
import { renderAnalyticsView } from './views/analytics.js';
import { renderToolsView } from './views/tools.js';
import {
  broadcastLocalSync,
  cacheOfflineSchoolPack,
  connectPersonalGithubSync,
  disconnectCloudSync,
  exportOfflineSyncPayload,
  getOfflineStatus,
  getPersonalPairingLink,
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
  textbooksState: null,
  siklosState: null,
  completedState: null,
  sundayState: null,
  analyticsState: null,
};

const VIEW_STATE_KEY_PREFIX = 'kmaths_view_states_v2';
const PERSISTED_STATE_KEYS = [
  'exploreState',
  'interviewsState',
  'papersState',
  'textbooksState',
  'siklosState',
  'completedState',
  'sundayState',
  'analyticsState',
];

function getViewStateStorageKey() {
  const uid = state.bootstrap?.account?.id || 'guest';
  return `${VIEW_STATE_KEY_PREFIX}::${uid}`;
}

function resetInMemoryViewStates() {
  for (const k of PERSISTED_STATE_KEYS) state[k] = null;
  state.historyStack = [];
  state.timedExam = null;
}

export function saveViewStates() {
  try {
    const out = {};
    for (const k of PERSISTED_STATE_KEYS) {
      if (state[k] != null) out[k] = state[k];
    }
    const json = JSON.stringify(out, (_, val) => (
      val instanceof Set ? { __kmSet: Array.from(val) } : val
    ));
    sessionStorage.setItem(getViewStateStorageKey(), json);
  } catch (_) {}
}

export function loadViewStates() {
  try {
    const raw = sessionStorage.getItem(getViewStateStorageKey());
    if (!raw) return;
    const parsed = JSON.parse(raw, (_, val) => (
      val && typeof val === 'object' && Array.isArray(val.__kmSet)
        ? new Set(val.__kmSet)
        : val
    ));
    if (parsed && typeof parsed === 'object') {
      for (const k of PERSISTED_STATE_KEYS) {
        if (parsed[k] != null) state[k] = parsed[k];
      }
    }
  } catch (_) {}
}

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
  const raw = String(rel || '').trim();
  if (!raw) return '';
  if (/^(https?:|data:|blob:)/i.test(raw)) return raw;
  const r = raw.replace(/^\/+/, '');
  const staticBase = isStaticOrigin() ? new URL('../../', import.meta.url).toString() : '';
  if (r.startsWith('api/diagrams/')) {
    return staticBase ? `${staticBase}data/diagrams/${r.slice('api/diagrams/'.length)}` : `/${r}`;
  }
  if (r.startsWith('api/crops/')) {
    return staticBase ? `${staticBase}data/crops/${r.slice('api/crops/'.length)}` : `/${r}`;
  }
  if (r.startsWith('api/solution-crop-img/')) {
    return staticBase ? `${staticBase}data/solution_crops/${r.slice('api/solution-crop-img/'.length)}` : `/${r}`;
  }
  if (r.startsWith('api/topic-pdf/')) {
    return staticBase ? `${staticBase}data/topic_pdfs/${r.slice('api/topic-pdf/'.length)}` : `/${r}`;
  }
  if (r.startsWith('diagrams/')) {
    const rest = r.slice('diagrams/'.length);
    return staticBase ? `${staticBase}data/diagrams/${rest}` : `/api/diagrams/${rest}`;
  }
  if (r.startsWith('solution_crops/')) {
    const rest = r.slice('solution_crops/'.length);
    return staticBase ? `${staticBase}data/solution_crops/${rest}` : `/api/solution-crop-img/${rest}`;
  }
  if (r.startsWith('topic_pdfs/')) {
    const rest = r.slice('topic_pdfs/'.length);
    return staticBase ? `${staticBase}data/topic_pdfs/${rest}` : `/api/topic-pdf/${rest}`;
  }
  const cropRel = r.replace(/^crops\//, '');
  return staticBase ? `${staticBase}data/crops/${cropRel}` : `/api/crops/${cropRel}`;
}

function applyCrispScanSizing(img) {
  if (!img || !img.naturalWidth) return;
  const src = img.getAttribute('src') || '';
  if (src.startsWith('data:') || !img.classList.contains('question-crop-img')) return;
  const w = img.naturalWidth;
  // Normalize physical print scale so high-DPI 230-DPI crops render crisply (~2x supersampled)
  // and narrow single-line crops never stretch or blow up into oversized text.
  const isTb = src.includes('/textbooks/') || src.includes('/solution_crops/');
  const estDpi = isTb ? 230 : (w > 1240 ? 230 : 175);
  const printCssW = Math.max(140, Math.round(w * (118 / estDpi)));
  img.style.width = `${printCssW}px`;
  img.style.maxWidth = '100%';
  img.style.height = 'auto';
}

export function getQuestionScans(q) {
  if (!q) return [];
  const list = (q.full_scan_images && q.full_scan_images.length) ? q.full_scan_images : (q.crop_images || []);
  return Array.from(new Set(list.filter(Boolean)));
}

export const ICONS = {
  copy: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
  scan: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>',
  swap: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>',
  fullscreen: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>',
  pdf: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><path d="M12 18v-6"/><path d="M9 15l3 3 3-3"/></svg>',
  book: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>',
  play: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="5 3 19 12 5 21 5 3"/></svg>',
  flag: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/></svg>',
};

export function safeMathSnippet(src, maxLen = 185) {
  let s = String(src || '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\\\[([\s\S]*?)\\\]/g, (_, inner) => ` $${inner.trim()}$ `)
    .replace(/\\\(([\s\S]*?)\\\)/g, (_, inner) => ` $${inner.trim()}$ `)
    .replace(/\$\$([\s\S]*?)\$\$/g, (_, inner) => {
      const flat = inner
        .replace(/\\begin\{(?:align|aligned|gather|gathered|cases)\*?\}|\\end\{(?:align|aligned|gather|gathered|cases)\*?\}/g, ' ')
        .replace(/\\\\/g, ', ')
        .replace(/&/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      return flat ? ` $${flat}$ ` : ' ';
    })
    .replace(/\s+/g, ' ')
    .trim();
  if (!s) return '';
  if (s.length <= maxLen) return s;

  // Tokenize keeping $...$ spans atomic so we never split mid-equation
  const tokens = s.match(/(?<!\\)\$[^$\n]+?\$|\S+/g) || [s];
  let out = '';
  for (const tok of tokens) {
    const next = out ? `${out} ${tok}` : tok;
    if (next.length > maxLen && out.length > 40) break;
    out = next;
    if (out.length >= maxLen) break;
  }
  return out.length < s.length ? `${out.trim()}…` : out;
}

export function renderQuestionPreviewHtml(q) {
  if (!q) return '';
  if (q.render_mode !== 'image' && (q.latex_question || '').trim()) {
    const snip = safeMathSnippet(q.latex_question, 195);
    if (snip) {
      return `<div class="q-card-math math-prose">${formatMarkdownMath(snip)}</div>`;
    }
  }
  const scans = getQuestionScans(q);
  if (scans.length > 0) {
    return `<div class="q-card-scan-thumb"><img src="${escHtml(resolveScanUrl(scans[0]))}" alt="${escHtml(q.title || 'Question preview')}" loading="lazy" /></div>`;
  }
  const plain = safeMathSnippet(q.plain_text || '', 170);
  return plain ? `<div class="muted mt-2" style="font-size:12.5px;line-height:1.5;">${escHtml(plain)}</div>` : '';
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

export function openReportQuestionModal(q, { viewMode = '', extraNote = '' } = {}) {
  if (!q) return;
  const scans = getQuestionScans(q);
  const scanPath = scans[0] || '';
  const modeLbl = viewMode === 'image' ? 'Original Scan' : 'Typeset Font';
  openModal('Report Bad Scan or Question Error', `
    <div style="font-size:13px;line-height:1.5;">
      <div style="font-weight:700;">${escHtml(q.title || q.id)}</div>
      <div class="muted" style="font-size:12px;">ID: <code>${escHtml(q.id)}</code> · Track: ${escHtml(trackLabel(q.track))} · Mode: ${escHtml(modeLbl)}</div>
    </div>
    <div class="mt-3">
      <label style="font-size:12.5px;font-weight:600;">Issue Type</label>
      <select id="rep-issue-type" style="width:100%;margin-top:4px;">
        <option value="Bad / Cutoff Scan">Bad / Cutoff Scan (clipped, extra lines, blurry, or 2 questions)</option>
        <option value="Scan Missing Question Stem">Scan Missing Question Stem (diagram only)</option>
        <option value="Missing / Broken Diagram">Missing / Broken Diagram</option>
        <option value="Wrong Question / Typo / Truncated">Wrong Question / Typo / Truncated Text</option>
        <option value="Wrong or Missing Solution">Wrong or Missing Solution / Mark Scheme</option>
      </select>
    </div>
    <div class="mt-2">
      <label style="font-size:12.5px;font-weight:600;">What is wrong? (Optional details)</label>
      <textarea id="rep-issue-details" rows="3" placeholder="e.g. Scan stops before part (b), or question text is cut off..." style="width:100%;margin-top:4px;">${escHtml(extraNote)}</textarea>
    </div>
    <div class="mt-3 flex items-center justify-between wrap gap-2">
      <button type="button" class="btn btn-sm" id="rep-save-only-btn">Log Issue Only</button>
      <div class="flex gap-2 wrap">
        <button type="button" class="btn btn-sm" id="rep-copy-btn">Save &amp; Copy Message</button>
        <button type="button" class="btn-primary btn-sm" id="rep-email-btn">Save &amp; Email Message</button>
      </div>
    </div>
    <div class="muted mt-2" style="font-size:11.5px;">Logged issues also appear in Tools → Reported Issues for fixing.</div>
  `);

  const readPayload = () => {
    const issue_type = document.getElementById('rep-issue-type')?.value || 'Bad / Cutoff Scan';
    const details = document.getElementById('rep-issue-details')?.value.trim() || '';
    return {
      question_id: q.id,
      question_title: q.title || q.id,
      track: q.track || '',
      issue_type,
      view_mode: modeLbl,
      scan_path: scanPath,
      details,
    };
  };

  const formatReportText = (p) => [
    `kmaths Issue Report: ${p.issue_type}`,
    `Question: ${p.question_title} (${p.question_id})`,
    `Track / Paper: ${trackLabel(p.track)} | ${q.board || ''} | ${q.paper || ''}`,
    `View Mode: ${p.view_mode}`,
    p.scan_path ? `Scan File: ${p.scan_path}` : '',
    `Details: ${p.details || '(none added)'}`,
  ].filter(Boolean).join('\n');

  const submitReport = async () => {
    const p = readPayload();
    const res = await api('/api/report-issue', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(p),
    });
    return { payload: p, mailTo: res.mail_to || 'kuche20@oakgrove.school' };
  };

  document.getElementById('rep-save-only-btn')?.addEventListener('click', async () => {
    try {
      await submitReport();
      closeModal();
      toast('Issue logged to Tools → Reported Issues.');
    } catch (err) {
      toast(err.message);
    }
  });

  document.getElementById('rep-copy-btn')?.addEventListener('click', async () => {
    try {
      const { payload } = await submitReport();
      const msg = formatReportText(payload);
      try { await navigator.clipboard.writeText(msg); } catch (_) {}
      closeModal();
      toast('Issue saved & report message copied — paste it into any message.');
    } catch (err) {
      toast(err.message);
    }
  });

  document.getElementById('rep-email-btn')?.addEventListener('click', async () => {
    try {
      const { payload, mailTo } = await submitReport();
      const msg = formatReportText(payload);
      try { await navigator.clipboard.writeText(msg); } catch (_) {}
      const subj = encodeURIComponent(`[kmaths Bug] ${payload.issue_type}: ${payload.question_title}`);
      const body = encodeURIComponent(msg);
      closeModal();
      toast('Issue saved! Opening email report & copied to clipboard.');
      window.location.href = `mailto:${mailTo}?subject=${subj}&body=${body}`;
    } catch (err) {
      toast(err.message);
    }
  });
}

export function openPdfExportModal({
  title = 'Custom Practice Worksheet',
  subtitle = 'Selected Practice Questions',
  defaultFileName = 'kmaths_worksheet',
  defaultFormat = 'auto',
  defaultSubject = 'MATHEMATICS',
  defaultWorkingSpace = false,
  maxQuestions = 0,
  onDownload,
  onSitOnline = null,
}) {
  const safeName = String(defaultFileName || 'kmaths_worksheet').replace(/\.pdf$/i, '');
  openModal('Generate PDF Paper / Worksheet', `
    <div class="grid-2" style="gap:10px;">
      <div>
        <label style="font-size:12.5px;font-weight:600;">PDF Title / Heading</label>
        <input type="text" id="km-pdf-title" value="${escHtml(title)}" style="width:100%;margin-top:4px;" />
      </div>
      <div>
        <label style="font-size:12.5px;font-weight:600;">PDF File Name (.pdf)</label>
        <input type="text" id="km-pdf-fname" value="${escHtml(safeName)}" placeholder="e.g. further_maths_matrices" style="width:100%;margin-top:4px;" />
      </div>
      <div>
        <label style="font-size:12.5px;font-weight:600;">PDF Paper Format</label>
        <select id="km-pdf-format" style="width:100%;margin-top:4px;">
          <option value="aqa" ${defaultFormat === 'aqa' ? 'selected' : ''}>AQA Exam Paper Format (7357 / 7367)</option>
          <option value="step_modern" ${defaultFormat === 'step_modern' ? 'selected' : ''}>STEP Paper Format (Modern Computer Modern Serif)</option>
        </select>
      </div>
      <div>
        <label style="font-size:12.5px;font-weight:600;">Cover Subject Heading</label>
        <input type="text" id="km-pdf-subject" list="km-pdf-subj-list" value="${escHtml(defaultSubject)}" placeholder="MATHEMATICS or FURTHER MATHEMATICS" style="width:100%;margin-top:4px;" />
        <datalist id="km-pdf-subj-list">
          <option value="MATHEMATICS"></option>
          <option value="FURTHER MATHEMATICS"></option>
          <option value="FURTHER MATHEMATICS (PURE)"></option>
          <option value="FURTHER MATHEMATICS (STATISTICS)"></option>
          <option value="FURTHER MATHEMATICS (DISCRETE)"></option>
          <option value="STEP MATHEMATICS"></option>
        </datalist>
      </div>
    </div>
    ${maxQuestions > 0 ? `
      <div class="mt-2">
        <label style="font-size:12.5px;font-weight:600;">How many matching questions? (max ${maxQuestions})</label>
        <input type="number" id="km-pdf-count" min="1" max="${maxQuestions}" value="${Math.min(8, maxQuestions)}" style="width:100%;margin-top:4px;" />
      </div>
    ` : ''}
    <div class="flex gap-3 wrap mt-3" style="font-size:13px;">
      <label><input type="checkbox" id="km-pdf-sols" checked /> Include Worked Solutions / References</label>
      <label><input type="checkbox" id="km-pdf-space" ${defaultWorkingSpace ? 'checked' : ''} /> Add Blank Working Space</label>
    </div>
    <div class="mt-3 flex justify-between items-center wrap gap-2">
      <span class="muted" style="font-size:12px;">Switch freely between AQA Box Format &amp; STEP Modern Font</span>
      <div class="flex gap-2">
        ${onSitOnline ? '<button type="button" class="btn" id="km-pdf-online-btn">Do Online Instead</button>' : ''}
        <button type="button" class="btn-primary" id="km-pdf-dl-btn">Download PDF</button>
      </div>
    </div>
  `);

  const readOpts = () => {
    const countEl = document.getElementById('km-pdf-count');
    const cleanFile = (document.getElementById('km-pdf-fname')?.value || 'kmaths_worksheet')
      .trim()
      .replace(/\.pdf$/i, '')
      .replace(/[^a-z0-9_-]+/gi, '_') || 'kmaths_worksheet';
    return {
      title: document.getElementById('km-pdf-title')?.value.trim() || title,
      subtitle,
      pdf_filename: cleanFile,
      pdf_format: document.getElementById('km-pdf-format')?.value || 'aqa',
      subject_heading: document.getElementById('km-pdf-subject')?.value.trim() || defaultSubject,
      include_solutions: Boolean(document.getElementById('km-pdf-sols')?.checked),
      working_space: Boolean(document.getElementById('km-pdf-space')?.checked),
      count: countEl ? Math.max(1, Number(countEl.value || 8)) : null,
    };
  };

  if (onSitOnline) {
    document.getElementById('km-pdf-online-btn')?.addEventListener('click', () => {
      const o = readOpts();
      closeModal();
      onSitOnline(o);
    });
  }
  document.getElementById('km-pdf-dl-btn')?.addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    btn.textContent = 'Generating PDF...';
    try {
      await onDownload(readOpts());
      closeModal();
    } catch (err) {
      toast(err?.message || 'Could not generate PDF.');
      btn.disabled = false;
      btn.textContent = 'Download PDF';
    }
  });
}

export function downloadBlobFile(blob, filename) {
  if (!blob || blob.size < 64) throw new Error('Generated file was empty.');
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.style.display = 'none';
  a.href = url;
  a.download = filename || 'kmaths_download.pdf';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(url);
  }, 60000);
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
  const staticBase = isStaticOrigin() ? new URL('../../', import.meta.url).toString() : '';
  const fixUrl = (u) => {
    const clean = (u || '').trim();
    if (!staticBase) return clean;
    if (clean.startsWith('/api/diagrams/')) return `${staticBase}data/diagrams/${clean.slice('/api/diagrams/'.length)}`;
    if (clean.startsWith('/api/crops/')) return `${staticBase}data/crops/${clean.slice('/api/crops/'.length)}`;
    if (clean.startsWith('/api/solution-crop-img/')) return `${staticBase}data/solution_crops/${clean.slice('/api/solution-crop-img/'.length)}`;
    return clean;
  };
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
    const safeUrl = escHtml(fixUrl(url));
    imgs.push(`<div class="solution-diagram-wrap" style="margin:12px 0;text-align:center;"><img src="${safeUrl}" alt="${safeAlt}" class="solution-diagram-img" style="max-width:100%;height:auto;border-radius:8px;border:1px solid var(--border);background:#fff;padding:6px;cursor:zoom-in;" /></div>`);
    return `\n\n@@IMG${imgs.length - 1}@@\n\n`;
  });
  s = s
    .replace(/\\%/g, '%')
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

const HUB_PLACEHOLDER_LABELS = [
  'Private Drive Archive',
  'Locked Paper Collection',
  'Curated Exam Pack',
  'Topic Solution Folder',
  'Private Revision Notes',
  'Protected Archive Link',
];

export function renderPrivateResourceHubHtml(hubPayload, { sectionFilter = null } = {}) {
  const email = 'kuche20@oakgrove.school';
  let secs = Array.isArray(hubPayload) ? hubPayload : (hubPayload?.sections || []);
  if (typeof sectionFilter === 'function') {
    const filtered = secs.filter(sectionFilter);
    if (filtered.length) secs = filtered;
  }
  if (!secs.length) {
    secs = [
      { section: 'General Maths & Entrance Resources', count: 11 },
      { section: 'Maths & FM Overlap', count: 64 },
      { section: 'FM Specific', count: 42 },
      { section: 'STEP & Entrance', count: 28 },
    ];
  }
  const totalCount = secs.reduce((acc, s) => acc + Number(s.count ?? (s.links?.length || 6)), 0) || Number(hubPayload?.total_links || 947);
  const barWidths = [56, 72, 64, 80, 48, 68];

  return `
    <div class="resource-hub-paywall-wrap" data-hub-locked="1">
      <div class="resource-hub-blurred-grid" aria-hidden="true">
        <div class="grid-2">
          ${secs.slice(0, 6).map((sec, sIdx) => {
            const cnt = Number(sec.count ?? (sec.links?.length || 6));
            const rowCount = Math.min(6, Math.max(4, Math.min(cnt, 6)));
            return `
              <div class="card" style="padding:14px 16px;">
                <div style="font-weight:600;font-size:14px;margin-bottom:8px;">${escHtml(sec.section || 'Private Archive')} (${cnt})</div>
                <div>
                  ${Array.from({ length: rowCount }, (_, rIdx) => `
                    <div class="resource-hub-fake-row">
                      <span>🔒</span>
                      <span class="resource-hub-fake-bar" style="width:${barWidths[(sIdx + rIdx) % barWidths.length]}%;"></span>
                      <span style="font-size:11.5px;opacity:0.65;">${HUB_PLACEHOLDER_LABELS[(sIdx + rIdx) % HUB_PLACEHOLDER_LABELS.length]}</span>
                    </div>
                  `).join('')}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>

      <div class="resource-hub-paywall-overlay">
        <div class="resource-hub-paywall-card">
          <div class="badge-row" style="justify-content:center;">
            <span class="badge warn">🔒 Private Vault · ${totalCount.toLocaleString()} Resources</span>
          </div>
          <div style="font-weight:700;font-size:17px;margin-top:10px;">Private Resource Hub</div>
          <p class="section-sub" style="margin:8px 0 14px;font-size:13.5px;line-height:1.55;">
            This Resource Hub is private. Contact <strong>${email}</strong> to pay for access.
          </p>
          <div class="flex items-center justify-between wrap gap-2" style="justify-content:center;">
            <a class="btn-primary btn-sm" href="mailto:${email}?subject=kmaths%20Resource%20Hub%20Access" style="text-decoration:none;">Email ${email}</a>
            <button type="button" class="btn btn-sm" data-copy-hub-email="${email}">Copy Email</button>
          </div>
        </div>
      </div>
    </div>
  `;
}

export function bindPrivateResourceHubEvents(rootEl) {
  if (!rootEl) return;
  rootEl.querySelectorAll('[data-copy-hub-email]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const email = btn.dataset.copyHubEmail || 'kuche20@oakgrove.school';
      try {
        await navigator.clipboard.writeText(email);
        toast(`Copied ${email}`);
      } catch (_) {
        toast(email);
      }
    });
  });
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

export async function navigate(view, params = {}, pushHistory = true, opts = {}) {
  const { restoreScrollY = null, fromPopState = false } = opts;
  if (pushHistory && state.currentView && state.currentView !== 'solve') {
    state.historyStack.push({
      view: state.currentView,
      params: state.viewParams,
      scrollY: window.scrollY || window.pageYOffset || 0,
    });
  }
  saveViewStates();
  state.currentView = view;
  state.viewParams = params;
  if (pushHistory && !fromPopState && window.history && window.history.pushState) {
    try {
      window.history.pushState({ view, params, depth: state.historyStack.length }, '');
    } catch (_) {}
  }
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === view);
  });
  setSidebarOpen(false);
  await renderCurrentView();
  if (typeof restoreScrollY === 'number') {
    requestAnimationFrame(() => window.scrollTo(0, restoreScrollY));
  } else if (pushHistory) {
    window.scrollTo(0, 0);
  }
}

export function navigateBack(opts = {}) {
  const prev = state.historyStack.pop();
  if (prev) {
    return navigate(prev.view, prev.params, false, {
      restoreScrollY: prev.scrollY || 0,
      fromPopState: Boolean(opts.fromPopState),
    });
  }
  return navigate('today', {}, false, {
    restoreScrollY: 0,
    fromPopState: Boolean(opts.fromPopState),
  });
}

export async function refreshBootstrap() {
  state.bootstrap = await api('/api/bootstrap');
  const s = state.bootstrap.analytics_summary;
  document.getElementById('sidebar-streak').textContent = `${s.streak_days} day${s.streak_days === 1 ? '' : 's'}`;
  const setPill = (id, count) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.textContent = count;
    el.dataset.zero = Number(count) === 0 ? '1' : '0';
  };
  setPill('nav-wrong-badge', s.sunday_wrong_size + s.alevel_wrong_size);
  setPill('nav-fc-badge', s.flashcards_due);
  setPill('nav-interview-badge', (state.bootstrap.counts_by_track?.interview || 0) + (state.bootstrap.counts_by_track?.cambridge_ia || 0));
  document.getElementById('topbar-bank-count').textContent = `${Number(state.bootstrap.total_questions || 0).toLocaleString()} Qs`;
  const theme = state.bootstrap.settings.theme || 'light';
  document.body.dataset.theme = theme;
  const themeBtn = document.getElementById('theme-toggle-btn');
  if (themeBtn) themeBtn.textContent = theme === 'dark' ? 'Light Mode' : 'Dark Mode';

  const acct = state.bootstrap.account || { id: 'guest', username: 'guest', display_name: 'Guest', is_guest: true, avatar_color: '#64748b' };
  const acctBtn = document.getElementById('account-btn');
  const acctAv = document.getElementById('account-btn-avatar');
  const acctLbl = document.getElementById('account-btn-label');
  if (acctBtn && acctAv && acctLbl) {
    acctBtn.classList.toggle('is-guest', Boolean(acct.is_guest));
    acctAv.textContent = (acct.display_name || 'G')[0].toUpperCase();
    acctAv.style.background = acct.avatar_color || '#64748b';
    acctLbl.textContent = acct.is_guest ? 'Guest · Sign In' : acct.display_name;
  }
}

const VIEW_TITLES = {
  today: 'Today',
  solve: 'Solve Question',
  sunday: 'Wrong Bank & Sunday Queue',
  completed: 'Done & Notes',
  flashcards: 'Flashcards (FSRS-4.5)',
  explore: 'Explore & PDFs',
  siklos: 'Siklos & STEP Modules',
  textbooks: 'Textbooks (FM & Maths)',
  interviews: 'Oxbridge Interviews',
  papers: 'Paper Builder & Past Papers',
  timed_exam: 'Online Papers & Mocks',
  analytics: 'Topic Heatmap',
  tools: 'Studio & Backup',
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
    const actionBar = !qLow && (available.length > 0 || values.length > 0) ? `
      <div style="display:flex;justify-content:space-between;gap:6px;padding:6px 10px;border-bottom:1px solid var(--border);background:var(--surface-subtle);font-size:12px;">
        ${available.length ? `<button type="button" class="btn-ghost btn-sm" data-mt-select-all="1">Select All (${topics.length})</button>` : '<span></span>'}
        ${values.length ? `<button type="button" class="btn-ghost btn-sm" data-mt-clear-all="1">Clear All</button>` : ''}
      </div>
    ` : '';
    const rows = matched.slice(0, 80).map((t) => `
      <div class="topic-combo-opt" data-tid="${escHtml(t.id)}">+ ${escHtml(labelFor(t))}</div>
    `).join('');
    menu.innerHTML = actionBar + (rows || `<div class="muted" style="padding:8px 10px;font-size:12.5px;">${available.length ? 'No matching topic' : 'All available topics selected'}</div>`);
    menu.querySelector('[data-mt-select-all]')?.addEventListener('mousedown', (e) => {
      e.preventDefault();
      menu.classList.add('hidden');
      onChange(topics.map((t) => t.id));
    });
    menu.querySelector('[data-mt-clear-all]')?.addEventListener('mousedown', (e) => {
      e.preventDefault();
      menu.classList.add('hidden');
      onChange([]);
    });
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

let _viewRenderSeq = 0;

export async function renderCurrentView() {
  const mySeq = ++_viewRenderSeq;
  document.body.classList.remove('q-fullscreen-mode');
  const root = document.getElementById('app-content');
  const container = document.createElement('div');
  container.innerHTML = '<div class="muted" style="padding:24px 0;">Loading...</div>';
  if (root) root.replaceChildren(container);
  const titleEl = document.getElementById('topbar-title');
  titleEl.textContent = VIEW_TITLES[state.currentView] || 'kmaths';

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
      case 'siklos':
        await renderSiklosView(container, state.viewParams);
        break;
      case 'textbooks':
        await renderTextbooksView(container, state.viewParams);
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
    if (mySeq !== _viewRenderSeq) return;
    renderMathIn(container);
  } catch (err) {
    if (mySeq !== _viewRenderSeq) return;
    container.innerHTML = `<div class="card"><div class="badge danger">Error</div><p class="mt-2">${escHtml(err.message)}</p></div>`;
  }
}

export function notifyActiveBoardQuestion(questionId) {
  if (!questionId) return;
  broadcastLocalSync({ active_question_id: questionId });
}

export function openQuickFindModal() {
  const QUICK_VIEWS = [
    { view: 'today', title: 'Today — Daily Study Plan', hint: 'STEP, Further Maths & Maths daily queue' },
    { view: 'explore', title: 'Explore & Worksheet PDFs', hint: 'Filter 8,000+ questions & generate worksheets' },
    { view: 'siklos', title: 'Siklos Books & STEP Modules', hint: 'Core, APM, Foundation Assignments, STEP 2/3' },
    { view: 'textbooks', title: 'Textbooks (Further Maths & Maths)', hint: 'Green, Blue, Red & Purple exercises + solutions' },
    { view: 'papers', title: 'Paper Builder & Past Papers Index', hint: 'Generate custom AQA / STEP / Mixed papers' },
    { view: 'timed_exam', title: 'Online Papers & 3-Hour Mocks', hint: 'Sit timed mocks inline with grading' },
    { view: 'sunday', title: 'Wrong Bank & Sunday Queue', hint: 'Retry missed STEP & A-Level problems' },
    { view: 'completed', title: 'Done & Notes', hint: 'Review logged attempts & personal method notes' },
    { view: 'flashcards', title: 'Flashcards (FSRS-4.5)', hint: 'Spaced repetition key ideas' },
    { view: 'analytics', title: 'Topic Heatmap & Drill', hint: '14-day STEP coverage & progressive topic drills' },
    { view: 'interviews', title: 'Oxbridge Interviews', hint: 'Oxford & Cambridge college interviews' },
    { view: 'tools', title: 'Studio & Backup', hint: 'JSON backups, theme & spoiler settings' },
  ];

  openModal('Quick Find', `
    <input type="search" id="qf-input" placeholder="Search questions (e.g. STEP 2 2016 Q7, 7367, Exercise 7C) or jump to a section..." style="width:100%;" autocomplete="off" />
    <div id="qf-results" class="quick-find-list mt-3"></div>
  `);

  const inp = document.getElementById('qf-input');
  const resBox = document.getElementById('qf-results');
  if (!inp || !resBox) return;

  let seq = 0;
  const renderList = async (query = '') => {
    const mySeq = ++seq;
    const ql = query.trim().toLowerCase();
    const matchedViews = QUICK_VIEWS.filter(
      (v) => !ql || v.title.toLowerCase().includes(ql) || v.hint.toLowerCase().includes(ql),
    ).slice(0, ql ? 3 : 6);

    let qs = [];
    if (ql.length >= 2) {
      try {
        const r = await api(`/api/questions?q=${encodeURIComponent(query.trim())}&limit=8`);
        if (mySeq !== seq) return;
        qs = r.items || [];
      } catch (_) {}
    }

    const qRows = qs.map((q) => `
      <button type="button" class="quick-find-item" data-qf-qid="${escHtml(q.id)}">
        <div style="min-width:0;">
          <div style="font-weight:600;font-size:13.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escHtml(q.title)}</div>
          <div class="muted" style="font-size:12px;">${escHtml(q.topic_info?.name || q.topic || '')}</div>
        </div>
        <span class="badge blue" style="flex-shrink:0;">${escHtml(trackLabel(q.track))}</span>
      </button>
    `).join('');

    const vRows = matchedViews.map((v) => `
      <button type="button" class="quick-find-item" data-qf-view="${escHtml(v.view)}">
        <div>
          <div style="font-weight:600;font-size:13.5px;">${escHtml(v.title)}</div>
          <div class="muted" style="font-size:12px;">${escHtml(v.hint)}</div>
        </div>
        <span class="badge">Go →</span>
      </button>
    `).join('');

    resBox.innerHTML = (qRows + vRows) || '<div class="muted" style="padding:12px 4px;">No matching questions or sections.</div>';
    resBox.querySelectorAll('[data-qf-qid]').forEach((b) => {
      b.addEventListener('click', () => {
        closeModal();
        navigate('solve', { qid: b.dataset.qfQid, sourceMode: 'explore' });
      });
    });
    resBox.querySelectorAll('[data-qf-view]').forEach((b) => {
      b.addEventListener('click', () => {
        closeModal();
        navigate(b.dataset.qfView);
      });
    });
  };

  let qTimer = null;
  inp.addEventListener('input', () => {
    clearTimeout(qTimer);
    qTimer = setTimeout(() => renderList(inp.value), 160);
  });
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      const first = resBox.querySelector('.quick-find-item');
      if (first) {
        e.preventDefault();
        first.click();
      }
    } else if (e.key === 'Escape') {
      closeModal();
    }
  });
  renderList('');
  setTimeout(() => inp.focus(), 40);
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
      if (msg.account_id && state.bootstrap?.account?.id && msg.account_id !== state.bootstrap.account.id) {
        resetInMemoryViewStates();
      }
      await refreshBootstrap();
      const ae = document.activeElement;
      const isEditing = ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.isContentEditable);
      if (passiveViews.has(state.currentView) && !isEditing) {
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

const PUBLIC_SHARE_URL = 'https://kelvin12-dev.github.io/kmaths/';

async function onAccountChanged() {
  resetInMemoryViewStates();
  await refreshBootstrap();
  loadViewStates();
  await navigate('today', {}, false);
}

export async function showAccountModal(initialTab = 'auto') {
  try {
    const authRes = await api('/api/auth/status').catch(() => ({
      account: state.bootstrap?.account || { id: 'guest', username: 'guest', display_name: 'Guest', is_guest: true },
      accounts: [],
    }));
    const acct = authRes.account || { id: 'guest', username: 'guest', display_name: 'Guest', is_guest: true };
    const accounts = authRes.accounts || [];
    const summary = state.bootstrap?.analytics_summary || {};
    const guestHasActivity = acct.is_guest && ((summary.total_attempts || 0) > 0 || (summary.flashcards_total || 0) > 0 || (summary.sunday_wrong_size || 0) > 0);

    let mode = initialTab;
    if (mode === 'auto') {
      mode = acct.is_guest ? (accounts.length > 0 ? 'login' : 'register') : 'profile';
    }

    const renderAccountBody = () => {
      const shareCard = `
        <div class="share-safe-box mt-3">
          <div style="font-weight:700;font-size:13.5px;">Share kmaths Safely</div>
          <div class="muted" style="font-size:12px;margin-top:2px;">
            Friends who open this link start in their own isolated Guest / Personal Account and never see your logs, notes, wrong bank, or sync tokens.
          </div>
          <div class="flex items-center justify-between gap-2 mt-2 wrap">
            <code style="font-size:12.5px;word-break:break-all;">${PUBLIC_SHARE_URL}</code>
            <button type="button" class="btn-primary btn-sm" id="btn-copy-public-share" data-copy-url="${PUBLIC_SHARE_URL}">Copy Public Share Link</button>
          </div>
        </div>
      `;

      if (mode === 'profile' && !acct.is_guest) {
        const otherAccounts = accounts.filter((a) => a.id !== acct.id);
        return `
          <div class="flex items-center justify-between wrap gap-3" style="padding:14px 16px;border-radius:12px;border:1px solid var(--border);background:var(--surface-subtle);">
            <div class="flex items-center gap-3">
              <span class="acct-avatar acct-avatar-lg" style="background:${escHtml(acct.avatar_color || '#1e3a5f')};">${escHtml((acct.display_name || 'K')[0].toUpperCase())}</span>
              <div>
                <div style="font-weight:700;font-size:16px;">${escHtml(acct.display_name)} <span class="muted" style="font-weight:500;">@${escHtml(acct.username)}</span></div>
                <div class="badge-row mt-1">
                  <span class="badge blue">${acct.is_owner ? 'Owner Account' : 'Personal Account'}</span>
                  <span class="badge ${acct.has_password ? 'ok' : 'warn'}">${acct.has_password ? 'Password Protected' : 'No Password Set'}</span>
                </div>
              </div>
            </div>
            <div class="flex items-center gap-2 wrap">
              <button type="button" class="btn btn-sm" id="btn-acct-export-json">Export Account JSON</button>
              <button type="button" class="btn btn-sm" id="btn-acct-logout">Log Out</button>
            </div>
          </div>

          <div class="mt-3" style="padding:12px 14px;border-radius:10px;border:1px solid var(--border);">
            <div class="flex items-center justify-between wrap gap-2">
              <div style="font-weight:700;font-size:13.5px;">Switch or Add Account</div>
              <button type="button" class="btn btn-sm" id="btn-acct-show-create">+ Create Another Account</button>
            </div>
            ${otherAccounts.length ? `
              <div class="mt-2" style="display:flex;flex-direction:column;gap:6px;">
                ${otherAccounts.map((oa) => `
                  <div class="acct-switch-row">
                    <div class="flex items-center gap-2">
                      <span class="acct-avatar" style="background:${escHtml(oa.avatar_color || '#1e3a5f')};">${escHtml((oa.display_name || 'U')[0].toUpperCase())}</span>
                      <div>
                        <div style="font-weight:600;font-size:13px;">${escHtml(oa.display_name)} <span class="muted">@${escHtml(oa.username)}</span></div>
                      </div>
                    </div>
                    <button type="button" class="btn btn-sm" data-switch-username="${escHtml(oa.username)}" data-switch-has-pw="${oa.has_password ? '1' : '0'}">Switch</button>
                  </div>
                `).join('')}
              </div>
            ` : '<div class="muted mt-2" style="font-size:12.5px;">No other accounts created on this device yet.</div>'}
            <div id="acct-switch-pw-box" class="hidden mt-2 flex items-center gap-2 wrap">
              <input type="password" id="acct-switch-pw-inp" placeholder="Enter password..." style="flex:1;min-width:160px;" />
              <button type="button" class="btn-primary btn-sm" id="btn-acct-switch-confirm">Unlock &amp; Switch</button>
            </div>
          </div>

          <details class="mt-3">
            <summary style="cursor:pointer;font-weight:600;font-size:13px;">${acct.has_password ? 'Change Account Password' : 'Set Account Password (Recommended if shared)'}</summary>
            <form id="form-acct-password" class="mt-2" style="display:flex;flex-direction:column;gap:8px;padding:12px;border:1px solid var(--border);border-radius:10px;">
              ${acct.has_password ? '<input type="password" id="pw-current" placeholder="Current password" required />' : ''}
              <input type="password" id="pw-new" placeholder="New password (min 4 characters)" minlength="${acct.is_owner ? 0 : 4}" ${acct.is_owner ? '' : 'required'} />
              <div class="flex items-center justify-between wrap gap-2">
                <span class="muted" style="font-size:12px;">${acct.is_owner && acct.has_password ? 'Leave blank to unlock local loopback auto-login.' : 'Hashes with PBKDF2-SHA256.'}</span>
                <button type="submit" class="btn-primary btn-sm" id="btn-acct-save-pw">Save Password</button>
              </div>
            </form>
            ${!acct.is_owner ? `
              <div class="mt-3" style="padding:10px 12px;border:1px solid var(--danger);border-radius:10px;">
                <div style="font-weight:600;font-size:12.5px;color:var(--danger);">Delete Personal Account</div>
                <div class="flex items-center gap-2 wrap mt-2">
                  <input type="password" id="acct-del-pw" placeholder="Confirm your password" style="flex:1;min-width:160px;" />
                  <button type="button" class="btn btn-sm" id="btn-acct-delete" style="color:var(--danger);border-color:var(--danger);">Delete Account</button>
                </div>
              </div>
            ` : ''}
          </details>

          ${shareCard}
        `;
      }

      // Guest or Create/Login screen
      return `
        <div class="tabs mb-3">
          <button type="button" class="tab-btn ${mode === 'register' ? 'active' : ''}" id="tab-acct-register">Create Account</button>
          <button type="button" class="tab-btn ${mode === 'login' ? 'active' : ''}" id="tab-acct-login">Sign In${accounts.length ? ` (${accounts.length})` : ''}</button>
          ${!acct.is_guest ? '<button type="button" class="tab-btn" id="tab-acct-back-profile">← Back to Profile</button>' : ''}
        </div>

        ${mode === 'register' ? `
          <form id="form-acct-register" style="display:flex;flex-direction:column;gap:10px;">
            <div class="grid-2">
              <div>
                <label style="font-size:12.5px;font-weight:600;">Display Name</label>
                <input type="text" id="reg-display-name" placeholder="e.g. Alex" maxlength="40" required style="width:100%;margin-top:4px;" />
              </div>
              <div>
                <label style="font-size:12.5px;font-weight:600;">Username</label>
                <input type="text" id="reg-username" placeholder="e.g. alex" pattern="[a-zA-Z0-9_.-]{2,28}" required style="width:100%;margin-top:4px;" />
              </div>
            </div>
            <div class="grid-2">
              <div>
                <label style="font-size:12.5px;font-weight:600;">Password (min 4 chars)</label>
                <input type="password" id="reg-password" minlength="4" required style="width:100%;margin-top:4px;" />
              </div>
              <div>
                <label style="font-size:12.5px;font-weight:600;">Confirm Password</label>
                <input type="password" id="reg-password2" minlength="4" required style="width:100%;margin-top:4px;" />
              </div>
            </div>
            ${guestHasActivity ? `
              <label class="flex items-center gap-2" style="font-size:12.5px;cursor:pointer;">
                <input type="checkbox" id="reg-copy-guest" checked />
                Keep the ${summary.total_attempts || 0} attempt(s) and notes from this Guest session in my new account
              </label>
            ` : ''}
            <button type="submit" class="btn-primary" id="btn-acct-register-submit">Create My Account</button>
          </form>
        ` : `
          <form id="form-acct-login" style="display:flex;flex-direction:column;gap:10px;">
            ${accounts.length ? `
              <div>
                <div class="muted" style="font-size:12px;font-weight:600;margin-bottom:6px;">Accounts on this device:</div>
                <div class="flex gap-2 wrap">
                  ${accounts.map((a) => `
                    <button type="button" class="btn btn-sm" data-pick-acct-user="${escHtml(a.username)}" data-pick-has-pw="${a.has_password ? '1' : '0'}">
                      <span class="acct-avatar" style="width:18px;height:18px;font-size:10px;background:${escHtml(a.avatar_color || '#1e3a5f')};">${escHtml((a.display_name || 'U')[0].toUpperCase())}</span>
                      ${escHtml(a.display_name)} (@${escHtml(a.username)})
                    </button>
                  `).join('')}
                </div>
              </div>
            ` : ''}
            <div>
              <label style="font-size:12.5px;font-weight:600;">Username</label>
              <input type="text" id="login-username" placeholder="Enter your username" required style="width:100%;margin-top:4px;" />
            </div>
            <div>
              <label style="font-size:12.5px;font-weight:600;">Password</label>
              <input type="password" id="login-password" placeholder="Enter password (leave blank if unlocked)" style="width:100%;margin-top:4px;" />
            </div>
            <button type="submit" class="btn-primary" id="btn-acct-login-submit">Sign In</button>
          </form>
        `}

        ${shareCard}
      `;
    };

    const mountModal = () => {
      const title = acct.is_guest ? 'Account — Guest Mode' : `Account — ${acct.display_name}`;
      openModal(title, renderAccountBody());

      document.getElementById('tab-acct-register')?.addEventListener('click', () => { mode = 'register'; mountModal(); });
      document.getElementById('tab-acct-login')?.addEventListener('click', () => { mode = 'login'; mountModal(); });
      document.getElementById('tab-acct-back-profile')?.addEventListener('click', () => { mode = 'profile'; mountModal(); });
      document.getElementById('btn-acct-show-create')?.addEventListener('click', () => { mode = 'register'; mountModal(); });

      document.getElementById('btn-copy-public-share')?.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(PUBLIC_SHARE_URL);
          toast(`Copied public website link: ${PUBLIC_SHARE_URL}`);
        } catch (_) {
          toast(PUBLIC_SHARE_URL);
        }
      });

      document.getElementById('form-acct-register')?.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const display_name = document.getElementById('reg-display-name')?.value.trim() || '';
        const username = document.getElementById('reg-username')?.value.trim() || '';
        const password = document.getElementById('reg-password')?.value || '';
        const password2 = document.getElementById('reg-password2')?.value || '';
        if (password !== password2) {
          toast('Passwords do not match.');
          return;
        }
        const copy_from_guest = Boolean(document.getElementById('reg-copy-guest')?.checked);
        try {
          const res = await api('/api/auth/register', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username, display_name, password, copy_from_guest }),
          });
          toast(`Welcome, ${res.account.display_name}! Your private workspace is ready.`);
          closeModal();
          await onAccountChanged();
        } catch (err) {
          toast(err.message);
        }
      });

      document.querySelectorAll('[data-pick-acct-user]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const u = btn.dataset.pickAcctUser;
          const uInp = document.getElementById('login-username');
          const pInp = document.getElementById('login-password');
          if (uInp) uInp.value = u;
          if (btn.dataset.pickHasPw === '1') {
            pInp?.focus();
          } else {
            document.getElementById('form-acct-login')?.requestSubmit();
          }
        });
      });

      document.getElementById('form-acct-login')?.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const username = document.getElementById('login-username')?.value.trim() || '';
        const password = document.getElementById('login-password')?.value || '';
        try {
          const res = await api('/api/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username, password }),
          });
          toast(`Signed in as ${res.account.display_name}.`);
          closeModal();
          await onAccountChanged();
        } catch (err) {
          toast(err.message);
        }
      });

      document.getElementById('btn-acct-logout')?.addEventListener('click', async () => {
        try {
          await api('/api/auth/logout', { method: 'POST' });
          toast('Signed out — switched to Guest workspace.');
          closeModal();
          await onAccountChanged();
        } catch (err) {
          toast(err.message);
        }
      });

      let switchTarget = '';
      document.querySelectorAll('[data-switch-username]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          switchTarget = btn.dataset.switchUsername;
          if (btn.dataset.switchHasPw === '0') {
            try {
              const res = await api('/api/auth/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username: switchTarget, password: '' }),
              });
              toast(`Switched to ${res.account.display_name}.`);
              closeModal();
              await onAccountChanged();
              return;
            } catch (_) {}
          }
          const box = document.getElementById('acct-switch-pw-box');
          box?.classList.remove('hidden');
          const inp = document.getElementById('acct-switch-pw-inp');
          if (inp) {
            inp.placeholder = `Password for @${switchTarget}`;
            inp.value = '';
            inp.focus();
          }
        });
      });

      document.getElementById('btn-acct-switch-confirm')?.addEventListener('click', async () => {
        if (!switchTarget) return;
        const pw = document.getElementById('acct-switch-pw-inp')?.value || '';
        try {
          const res = await api('/api/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username: switchTarget, password: pw }),
          });
          toast(`Switched to ${res.account.display_name}.`);
          closeModal();
          await onAccountChanged();
        } catch (err) {
          toast(err.message);
        }
      });

      document.getElementById('form-acct-password')?.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const current_password = document.getElementById('pw-current')?.value || '';
        const new_password = document.getElementById('pw-new')?.value || '';
        try {
          const res = await api('/api/auth/password', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ current_password, new_password }),
          });
          toast(res.account.has_password ? 'Account password updated.' : 'Local password lock cleared.');
          await refreshBootstrap();
          closeModal();
        } catch (err) {
          toast(err.message);
        }
      });

      document.getElementById('btn-acct-export-json')?.addEventListener('click', async () => {
        try {
          const data = await api('/api/backup/export');
          const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
          downloadBlobFile(blob, `kmaths_${acct.username || 'study'}_backup_${new Date().toISOString().slice(0, 10)}.json`);
          toast('Account backup exported.');
        } catch (err) {
          toast(err.message);
        }
      });

      document.getElementById('btn-acct-delete')?.addEventListener('click', async () => {
        const pw = document.getElementById('acct-del-pw')?.value || '';
        try {
          await api('/api/auth/delete', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ password: pw }),
          });
          toast('Personal account deleted.');
          closeModal();
          await onAccountChanged();
        } catch (err) {
          toast(err.message);
        }
      });
    };

    mountModal();
  } catch (err) {
    toast(err.message);
  }
}

async function showIpadConnectModal() {
  try {
    const acct = state.bootstrap?.account || { id: 'guest', username: 'guest', display_name: 'Guest', is_guest: true, is_owner: false };
    const [info, offStatus, cloudStatus] = await Promise.all([
      api('/api/network-info').catch(() => ({ app_urls: [window.location.origin], board_urls: [`${window.location.origin}/board`] })),
      getOfflineStatus(),
      (!isStaticOrigin() && acct.is_owner) ? api('/api/cloud-sync-status').catch(() => null) : Promise.resolve(null),
    ]);
    const appUrls = info.app_urls?.length ? info.app_urls : [window.location.origin];
    const copyRow = (url, label) => `
      <div class="flex items-center justify-between gap-2 mt-2" style="padding:8px 10px;border-radius:8px;background:var(--surface-subtle);border:1px solid var(--border);">
        <div style="min-width:0;">
          <div style="font-size:11.5px;font-weight:600;color:var(--muted);">${escHtml(label)}</div>
          <code style="font-size:13px;word-break:break-all;">${escHtml(url)}</code>
        </div>
        <button class="btn btn-sm" data-copy-url="${escHtml(url)}">Copy</button>
      </div>
    `;
    const ownerPairUrl = acct.is_owner ? (cloudStatus?.pair_url || '') : '';
    const personalPairUrl = isStaticOrigin() && !acct.is_guest && offStatus.cloudPaired ? getPersonalPairingLink() : '';
    const statusText = acct.is_guest
      ? 'Sign in or create an account to enable cross-device cloud sync for your own logs.'
      : (isStaticOrigin()
        ? (offStatus.cloudPaired
          ? `Connected as @${acct.username} & Auto-Syncing${offStatus.cloudLastSyncAt ? ` (last ${offStatus.cloudLastSyncAt.slice(11, 19)} UTC)` : ''}.`
          : `Signed in as @${acct.username}. Connect your own private GitHub Gist or paste a device pairing link below.`)
        : (acct.is_owner
          ? (cloudStatus?.ok
            ? `Active on PC (Gist ${cloudStatus.gist_id.slice(0, 8)}…${cloudStatus.last_sync_at ? ` · last ${cloudStatus.last_sync_at.slice(11, 19)} UTC` : ''}).`
            : 'Sign into GitHub in Git Credential Manager on your PC to enable Owner cloud sync.')
          : `Signed in as personal account @${acct.username} on this PC (isolated from Owner logs).`));

    openModal('Sync & Offline Study', `
      <div style="padding:14px 16px;border-radius:12px;border:1px solid var(--border);background:var(--surface-subtle);">
        <div class="flex items-center justify-between wrap gap-2">
          <div>
            <div style="font-weight:700;font-size:14.5px;">${acct.is_owner ? 'Owner PC ↔ GitHub Auto-Sync' : `Account Cloud Sync (${escHtml(acct.display_name)})`}</div>
            <div class="muted" id="cloud-sync-status-line" style="font-size:12.5px;margin-top:3px;">${escHtml(statusText)}</div>
            <div class="muted" id="offline-pack-status" style="font-size:12px;margin-top:3px;">
              ${offStatus.cachedQuestions ? `Offline cache ready (${offStatus.cachedQuestions.toLocaleString()} questions saved on this device).` : 'Offline school pack not cached on this device yet.'}
            </div>
          </div>
          <div class="flex gap-2 wrap">
            ${(isStaticOrigin() && !acct.is_guest && offStatus.cloudPaired) ? '<button class="btn-primary btn-sm" id="btn-cloud-sync-now">Sync Now</button>' : ''}
            ${(!isStaticOrigin()) ? `<a class="btn-primary btn-sm" href="${PUBLIC_SHARE_URL}" target="_blank" style="text-decoration:none;">Open Public Website ↗</a>` : ''}
            <button class="btn btn-sm" id="btn-cache-school-pack">Cache Offline Pack</button>
          </div>
        </div>
        ${acct.is_guest ? `
          <div class="mt-3">
            <button type="button" class="btn-primary btn-sm" id="btn-sync-open-account">Sign In or Create Account</button>
          </div>
        ` : (ownerPairUrl ? `
          <div class="flex items-center gap-2 wrap mt-3">
            <button class="btn btn-sm" data-copy-url="${escHtml(ownerPairUrl)}">Copy Private Device Pairing Link (My Account Only)</button>
          </div>
          <div class="muted mt-1" style="font-size:11.5px;">Private link carries your personal sync key — only open it on your own iPad/phone. Share the public URL above with friends instead.</div>
        ` : (isStaticOrigin() ? (offStatus.cloudPaired ? `
          <div class="flex items-center gap-2 wrap mt-3">
            ${personalPairUrl ? `<button class="btn btn-sm" data-copy-url="${escHtml(personalPairUrl)}">Copy My 1-Time Device Pairing Link</button>` : ''}
            <button class="btn btn-sm" id="btn-cloud-disconnect">Disconnect Cloud Sync</button>
          </div>
        ` : `
          <div class="flex items-center gap-2 wrap mt-3">
            <input type="text" id="cloud-pair-inp" placeholder="Paste 1-Time Device Pairing Link..." style="flex:1;min-width:200px;font-size:12.5px;" />
            <button class="btn-primary btn-sm" id="btn-cloud-pair-link">Activate Cloud Sync</button>
          </div>
          <details class="mt-2">
            <summary style="cursor:pointer;font-size:12.5px;font-weight:600;color:var(--accent);">Or connect your own personal GitHub Gist sync (free across devices)</summary>
            <div class="flex items-center gap-2 wrap mt-2">
              <input type="password" id="personal-pat-inp" placeholder="Paste your GitHub Personal Access Token (gist scope)" style="flex:1;min-width:210px;font-size:12.5px;" />
              <button type="button" class="btn-primary btn-sm" id="btn-connect-personal-pat">Connect Personal Gist</button>
            </div>
          </details>
        `) : ''))}
      </div>

      <details class="mt-3">
        <summary style="cursor:pointer;font-weight:600;font-size:13px;color:var(--ink-secondary);">Share Website, Manual Sync File &amp; Hosting URLs</summary>
        <div class="mt-2" style="padding:12px 14px;border-radius:10px;border:1px solid var(--border);background:var(--surface);">
          <div class="flex items-center gap-2 wrap">
            <input type="url" id="pc-sync-url-inp" value="${escHtml(offStatus.remotePcUrl || (!isStaticOrigin() ? appUrls[0] : ''))}" placeholder="Home PC URL (e.g. http://127.0.0.1:5050)" style="flex:1;min-width:200px;font-size:12.5px;" />
            <button class="btn btn-sm" id="btn-sync-pc-now">Sync With PC Now</button>
            <button class="btn btn-sm" id="btn-export-school-json">Export Account JSON</button>
            <label class="btn btn-sm" style="cursor:pointer;margin:0;">Import JSON<input type="file" id="inp-import-school-json" accept=".json" class="hidden" /></label>
          </div>
          <div class="flex items-center justify-between wrap gap-2 mt-3">
            <span style="font-weight:600;font-size:12.5px;color:var(--accent);">Public Shareable Website (Safe for Friends)</span>
            ${(!isStaticOrigin() && acct.is_owner) ? '<button class="btn-primary btn-sm" id="btn-publish-github">Update GitHub Website Now</button>' : ''}
          </div>
          ${copyRow(PUBLIC_SHARE_URL, 'Public HTTPS Studio (No Tokens)')}
          <div style="font-weight:600;font-size:12.5px;margin-top:12px;">Local PC URLs (Port 5050)</div>
          ${appUrls.map((u, idx) => copyRow(u, idx === 0 ? 'Primary PC / LAN URL' : 'Alternate Network URL')).join('')}
        </div>
      </details>
    `);

    document.getElementById('btn-sync-open-account')?.addEventListener('click', () => {
      closeModal();
      showAccountModal('register');
    });

    document.getElementById('btn-connect-personal-pat')?.addEventListener('click', async (ev) => {
      const pat = document.getElementById('personal-pat-inp')?.value.trim() || '';
      const btn = ev.currentTarget;
      btn.disabled = true;
      try {
        await connectPersonalGithubSync(pat);
        toast('Personal GitHub Gist auto-sync connected!');
        await refreshBootstrap();
        await renderCurrentView();
        closeModal();
      } catch (err) {
        toast(err.message);
      } finally {
        btn.disabled = false;
      }
    });

    document.getElementById('btn-cloud-disconnect')?.addEventListener('click', async () => {
      await disconnectCloudSync();
      toast('Disconnected cloud sync for this account.');
      closeModal();
    });

    document.getElementById('btn-cloud-pair-link')?.addEventListener('click', async () => {
      const val = document.getElementById('cloud-pair-inp')?.value.trim() || '';
      if (!val) { toast('Paste your 1-Time Auto-Sync Link first.'); return; }
      try {
        await pairWithLink(val);
        toast('Cloud Auto-Sync activated! Pulling your progress...');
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
        toast('Cloud sync complete!');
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
      a.download = `kmaths_${acct.username || 'study'}_sync_${new Date().toISOString().slice(0, 10)}.json`;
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
  document.addEventListener('load', (ev) => {
    const t = ev.target;
    if (t && t.tagName === 'IMG' && t.classList?.contains('question-crop-img')) {
      applyCrispScanSizing(t);
    }
  }, true);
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
  document.getElementById('account-btn')?.addEventListener('click', () => showAccountModal());
  document.getElementById('ipad-connect-btn')?.addEventListener('click', showIpadConnectModal);
  document.getElementById('global-search-btn')?.addEventListener('click', openQuickFindModal);
  document.addEventListener('keydown', (e) => {
    const modalOpen = !document.getElementById('modal-backdrop')?.classList.contains('hidden');
    if (modalOpen) {
      if (e.key === 'Escape') closeModal();
      return;
    }
    const ae = document.activeElement;
    const isTyping = ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.tagName === 'SELECT' || ae.isContentEditable);
    if (isTyping || document.body.classList.contains('q-fullscreen-mode')) return;
    if (e.key === '/' || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k')) {
      e.preventDefault();
      openQuickFindModal();
    }
  });
  document.getElementById('theme-toggle-btn').addEventListener('click', async () => {
    const next = document.body.dataset.theme === 'dark' ? 'light' : 'dark';
    document.body.dataset.theme = next;
    const themeBtn = document.getElementById('theme-toggle-btn');
    if (themeBtn) themeBtn.textContent = next === 'dark' ? 'Light Mode' : 'Dark Mode';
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

  loadViewStates();
  if (window.history && window.history.replaceState) {
    try {
      window.history.replaceState({ view: state.currentView, params: state.viewParams, depth: 0 }, '');
    } catch (_) {}
  }
  window.addEventListener('popstate', () => {
    if (state.currentView === 'solve' || state.historyStack.length > 0) {
      navigateBack({ fromPopState: true });
    }
  });

  await refreshBootstrap();
  loadViewStates();
  await renderCurrentView();
  startAutoSync();
}

init();
