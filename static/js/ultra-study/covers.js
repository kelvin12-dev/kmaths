// Textbook Cover Loader (/public/covers/<slug>.jpg) + Studio-Grade Procedural UK-Maths Covers

import { escHtml } from '../app.js?v=20261228235937';
import { isStaticOrigin } from '../offline_engine.js?v=20261228235937';

let _coverSet = null;
let _coverPromise = null;

function getCoversBaseUrl() {
  if (isStaticOrigin()) {
    return new URL('../../../public/covers/', import.meta.url).toString();
  }
  return '/public/covers/';
}

export async function loadCoverManifest() {
  if (_coverSet !== null) return _coverSet;
  if (_coverPromise) return _coverPromise;
  _coverPromise = (async () => {
    const base = getCoversBaseUrl();
    try {
      const r = await fetch(`${base}index.json`, { cache: 'no-cache' });
      if (!r.ok) {
        _coverSet = new Map();
        return _coverSet;
      }
      const data = await r.json();
      const map = new Map();
      for (const fn of (data?.covers || [])) {
        const stem = String(fn).replace(/\.(jpg|jpeg|png|webp)$/i, '').toLowerCase();
        if (stem) map.set(stem, `${base}${fn}`);
      }
      _coverSet = map;
      return map;
    } catch (_) {
      _coverSet = new Map();
      return _coverSet;
    }
  })();
  return _coverPromise;
}

function getCoverUrlForSlug(slug) {
  if (!_coverSet) return null;
  return _coverSet.get(String(slug || '').toLowerCase()) || null;
}

function renderArtworkSvg(variant, accent, rgb) {
  const c = accent || '#38BDF8';
  const a1 = `rgba(${rgb}, 0.85)`;
  const a2 = `rgba(${rgb}, 0.35)`;
  const a3 = `rgba(${rgb}, 0.16)`;

  switch (variant) {
    case 'complex':
      return `<svg viewBox="0 0 220 180" fill="none" xmlns="http://www.w3.org/2000/svg">
        <defs><radialGradient id="g_c" cx="50%" cy="50%" r="52%"><stop offset="0%" stop-color="${c}" stop-opacity="0.34"/><stop offset="100%" stop-color="${c}" stop-opacity="0"/></radialGradient></defs>
        <rect width="220" height="180" fill="url(#g_c)"/>
        <line x1="20" y1="90" x2="200" y2="90" stroke="rgba(255,255,255,0.18)" stroke-width="1"/>
        <line x1="110" y1="14" x2="110" y2="166" stroke="rgba(255,255,255,0.18)" stroke-width="1"/>
        <circle cx="110" cy="90" r="60" stroke="${a2}" stroke-width="1.2" stroke-dasharray="3 4"/>
        <circle cx="110" cy="90" r="42" stroke="rgba(255,255,255,0.1)" stroke-width="1"/>
        <polygon points="170,90 140,38 80,38 50,90 80,142 140,142" stroke="${a1}" stroke-width="1.6" fill="${a3}"/>
        <line x1="110" y1="90" x2="140" y2="38" stroke="${c}" stroke-width="1.8"/>
        <circle cx="170" cy="90" r="3.5" fill="#fff"/>
        <circle cx="140" cy="38" r="4" fill="${c}"/>
        <circle cx="80" cy="38" r="3.5" fill="#fff"/>
        <circle cx="50" cy="90" r="3.5" fill="#fff"/>
        <circle cx="80" cy="142" r="3.5" fill="#fff"/>
        <circle cx="140" cy="142" r="3.5" fill="#fff"/>
        <text x="148" y="34" fill="rgba(255,255,255,0.78)" font-family="Georgia,serif" font-style="italic" font-size="11">re^{iθ}</text>
      </svg>`;
    case 'hyperbolic':
      return `<svg viewBox="0 0 220 180" fill="none" xmlns="http://www.w3.org/2000/svg">
        <defs><radialGradient id="g_h" cx="50%" cy="46%" r="55%"><stop offset="0%" stop-color="${c}" stop-opacity="0.34"/><stop offset="100%" stop-color="${c}" stop-opacity="0"/></radialGradient></defs>
        <rect width="220" height="180" fill="url(#g_h)"/>
        <path d="M22 150 Q110 12 198 150" stroke="rgba(255,255,255,0.16)" stroke-width="1"/>
        <path d="M26 24 C 82 96, 138 96, 194 24" stroke="${a1}" stroke-width="2"/>
        <path d="M26 156 C 82 84, 138 84, 194 156" stroke="${a2}" stroke-width="1.5"/>
        <path d="M36 90 Q110 18 184 90 Q110 162 36 90Z" fill="${a3}" stroke="${c}" stroke-width="1.2"/>
        <line x1="18" y1="90" x2="202" y2="90" stroke="rgba(255,255,255,0.16)" stroke-dasharray="3 3"/>
        <line x1="110" y1="16" x2="110" y2="164" stroke="rgba(255,255,255,0.16)" stroke-dasharray="3 3"/>
        <circle cx="110" cy="78" r="4" fill="${c}"/>
        <circle cx="110" cy="102" r="3" fill="#fff"/>
        <text x="136" y="42" fill="rgba(255,255,255,0.72)" font-family="Georgia,serif" font-style="italic" font-size="11">cosh x</text>
      </svg>`;
    case 'distribution':
      return `<svg viewBox="0 0 220 180" fill="none" xmlns="http://www.w3.org/2000/svg">
        <defs><linearGradient id="g_d" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${c}" stop-opacity="0.48"/><stop offset="100%" stop-color="${c}" stop-opacity="0.02"/></linearGradient></defs>
        <rect x="46" y="108" width="14" height="44" rx="2" fill="rgba(255,255,255,0.08)"/>
        <rect x="64" y="78" width="14" height="74" rx="2" fill="rgba(255,255,255,0.12)"/>
        <rect x="82" y="48" width="14" height="104" rx="2" fill="${a2}"/>
        <rect x="100" y="34" width="14" height="118" rx="2" fill="${a1}"/>
        <rect x="118" y="54" width="14" height="98" rx="2" fill="${a2}"/>
        <rect x="136" y="88" width="14" height="64" rx="2" fill="rgba(255,255,255,0.12)"/>
        <rect x="154" y="118" width="14" height="34" rx="2" fill="rgba(255,255,255,0.08)"/>
        <path d="M16 150 C 58 148, 78 30, 108 30 C 138 30, 158 148, 204 150 L204 152 L16 152 Z" fill="url(#g_d)"/>
        <path d="M16 150 C 58 148, 78 30, 108 30 C 138 30, 158 148, 204 150" stroke="${c}" stroke-width="2.2"/>
        <line x1="16" y1="152" x2="204" y2="152" stroke="rgba(255,255,255,0.22)"/>
      </svg>`;
    case 'calculus':
      return `<svg viewBox="0 0 220 180" fill="none" xmlns="http://www.w3.org/2000/svg">
        <defs><linearGradient id="g_cal" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${c}" stop-opacity="0.46"/><stop offset="100%" stop-color="${c}" stop-opacity="0.03"/></linearGradient></defs>
        <path d="M40 144 L40 98 C68 62, 106 38, 152 68 L152 144 Z" fill="url(#g_cal)"/>
        <path d="M18 128 C 60 50, 108 24, 158 76 C 176 96, 190 92, 204 54" stroke="${c}" stroke-width="2.2"/>
        <line x1="40" y1="30" x2="40" y2="148" stroke="rgba(255,255,255,0.24)" stroke-dasharray="3 3"/>
        <line x1="152" y1="30" x2="152" y2="148" stroke="rgba(255,255,255,0.24)" stroke-dasharray="3 3"/>
        <line x1="18" y1="144" x2="204" y2="144" stroke="rgba(255,255,255,0.2)"/>
        <line x1="30" y1="110" x2="160" y2="28" stroke="#fff" stroke-opacity="0.48" stroke-width="1.2"/>
        <circle cx="94" cy="70" r="4" fill="#fff"/>
        <text x="164" y="42" fill="rgba(255,255,255,0.72)" font-family="Georgia,serif" font-size="16">∫f dx</text>
      </svg>`;
    case 'conics':
      return `<svg viewBox="0 0 220 180" fill="none" xmlns="http://www.w3.org/2000/svg">
        <defs><radialGradient id="g_con" cx="50%" cy="50%" r="54%"><stop offset="0%" stop-color="${c}" stop-opacity="0.32"/><stop offset="100%" stop-color="${c}" stop-opacity="0"/></radialGradient></defs>
        <rect width="220" height="180" fill="url(#g_con)"/>
        <ellipse cx="110" cy="90" rx="74" ry="42" stroke="${c}" stroke-width="2" transform="rotate(-18 110 90)"/>
        <ellipse cx="110" cy="90" rx="74" ry="42" stroke="${a2}" stroke-width="1.2" transform="rotate(24 110 90)"/>
        <circle cx="110" cy="90" r="34" stroke="rgba(255,255,255,0.25)" stroke-dasharray="3 4"/>
        <circle cx="72" cy="102" r="3.5" fill="#fff"/>
        <circle cx="148" cy="78" r="3.5" fill="${c}"/>
        <line x1="28" y1="116" x2="192" y2="64" stroke="rgba(255,255,255,0.18)"/>
      </svg>`;
    case 'olympiad':
      return `<svg viewBox="0 0 220 180" fill="none" xmlns="http://www.w3.org/2000/svg">
        <defs><radialGradient id="g_ol" cx="50%" cy="50%" r="52%"><stop offset="0%" stop-color="${c}" stop-opacity="0.36"/><stop offset="100%" stop-color="${c}" stop-opacity="0"/></radialGradient></defs>
        <rect width="220" height="180" fill="url(#g_ol)"/>
        <polygon points="110,20 184,142 36,142" stroke="${c}" stroke-width="1.9" fill="${a3}"/>
        <circle cx="110" cy="101" r="41" stroke="rgba(255,255,255,0.65)" stroke-width="1.3"/>
        <circle cx="110" cy="98" r="74" stroke="${a2}" stroke-width="1.1" stroke-dasharray="4 4"/>
        <line x1="110" y1="20" x2="110" y2="142" stroke="rgba(255,255,255,0.22)"/>
        <line x1="36" y1="142" x2="147" y2="81" stroke="${a1}" stroke-width="1.1"/>
        <circle cx="110" cy="101" r="3.5" fill="${c}"/>
      </svg>`;
    case 'network':
      return `<svg viewBox="0 0 220 180" fill="none" xmlns="http://www.w3.org/2000/svg">
        <defs><radialGradient id="g_net" cx="50%" cy="50%" r="55%"><stop offset="0%" stop-color="${c}" stop-opacity="0.28"/><stop offset="100%" stop-color="${c}" stop-opacity="0"/></radialGradient></defs>
        <rect width="220" height="180" fill="url(#g_net)"/>
        <g stroke="${a2}" stroke-width="1.4">
          <line x1="48" y1="54" x2="110" y2="30"/><line x1="110" y1="30" x2="172" y2="58"/>
          <line x1="48" y1="54" x2="62" y2="128"/><line x1="172" y1="58" x2="158" y2="132"/>
          <line x1="62" y1="128" x2="158" y2="132"/><line x1="48" y1="54" x2="172" y2="58"/>
          <line x1="110" y1="30" x2="108" y2="92"/><line x1="108" y1="92" x2="62" y2="128"/>
          <line x1="108" y1="92" x2="158" y2="132"/><line x1="48" y1="54" x2="108" y2="92"/>
        </g>
        <path d="M48 54 L108 92 L172 58 L158 132" stroke="${c}" stroke-width="2.4"/>
        <circle cx="48" cy="54" r="5" fill="#fff"/>
        <circle cx="110" cy="30" r="4" fill="${c}"/>
        <circle cx="172" cy="58" r="5" fill="${c}"/>
        <circle cx="108" cy="92" r="5.5" fill="#fff"/>
        <circle cx="62" cy="128" r="4" fill="${c}"/>
        <circle cx="158" cy="132" r="5" fill="#fff"/>
      </svg>`;
    case 'lattice':
      return `<svg viewBox="0 0 220 180" fill="none" xmlns="http://www.w3.org/2000/svg">
        <defs><radialGradient id="g_lat" cx="50%" cy="50%" r="54%"><stop offset="0%" stop-color="${c}" stop-opacity="0.32"/><stop offset="100%" stop-color="${c}" stop-opacity="0"/></radialGradient></defs>
        <rect width="220" height="180" fill="url(#g_lat)"/>
        ${Array.from({ length: 6 }, (_, i) => `<line x1="${30 + i * 32}" y1="22" x2="${30 + i * 32}" y2="158" stroke="rgba(255,255,255,0.09)"/>`).join('')}
        ${Array.from({ length: 5 }, (_, i) => `<line x1="22" y1="${30 + i * 30}" x2="198" y2="${30 + i * 30}" stroke="rgba(255,255,255,0.09)"/>`).join('')}
        <path d="M30 150 L62 120 L94 120 L126 90 L126 60 L158 60 L190 30" stroke="${c}" stroke-width="2.4"/>
        <circle cx="30" cy="150" r="4" fill="#fff"/><circle cx="126" cy="90" r="4" fill="${c}"/><circle cx="190" cy="30" r="5" fill="#fff"/>
      </svg>`;
    case 'waves':
      return `<svg viewBox="0 0 220 180" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M16 90 Q46 28 76 90 T136 90 T196 90" stroke="${c}" stroke-width="2.2"/>
        <path d="M16 90 Q46 140 76 90 T136 90 T196 90" stroke="${a2}" stroke-width="1.5"/>
        <path d="M16 90 Q61 48 106 90 T196 90" stroke="rgba(255,255,255,0.32)" stroke-width="1.1" stroke-dasharray="3 3"/>
        <line x1="16" y1="90" x2="204" y2="90" stroke="rgba(255,255,255,0.16)"/>
      </svg>`;
    case 'tangent':
      return `<svg viewBox="0 0 220 180" fill="none" xmlns="http://www.w3.org/2000/svg">
        <defs><radialGradient id="g_tan" cx="50%" cy="50%" r="55%"><stop offset="0%" stop-color="${c}" stop-opacity="0.3"/><stop offset="100%" stop-color="${c}" stop-opacity="0"/></radialGradient></defs>
        <rect width="220" height="180" fill="url(#g_tan)"/>
        ${Array.from({ length: 5 }, (_, r) => Array.from({ length: 6 }, (_, col) => {
          const x = 34 + col * 30;
          const y = 30 + r * 30;
          const ang = Math.atan2(y - 90, x - 110) + 0.9;
          const dx = Math.cos(ang) * 9;
          const dy = Math.sin(ang) * 9;
          return `<line x1="${(x - dx).toFixed(1)}" y1="${(y - dy).toFixed(1)}" x2="${(x + dx).toFixed(1)}" y2="${(y + dy).toFixed(1)}" stroke="${(r + col) % 2 === 0 ? a1 : 'rgba(255,255,255,0.22)'}" stroke-width="1.4" stroke-linecap="round"/>`;
        }).join('')).join('')}
        <circle cx="110" cy="90" r="36" stroke="${c}" stroke-width="1.8"/>
      </svg>`;
    default: // exam_grid
      return `<svg viewBox="0 0 220 180" fill="none" xmlns="http://www.w3.org/2000/svg">
        <defs><radialGradient id="g_ex" cx="50%" cy="46%" r="56%"><stop offset="0%" stop-color="${c}" stop-opacity="0.32"/><stop offset="100%" stop-color="${c}" stop-opacity="0"/></radialGradient></defs>
        <rect width="220" height="180" fill="url(#g_ex)"/>
        <rect x="44" y="24" width="132" height="132" rx="10" stroke="${a2}" stroke-width="1.4" fill="rgba(255,255,255,0.03)"/>
        <line x1="66" y1="54" x2="154" y2="54" stroke="${c}" stroke-width="2.2" stroke-linecap="round"/>
        <line x1="66" y1="74" x2="138" y2="74" stroke="rgba(255,255,255,0.32)" stroke-width="1.4" stroke-linecap="round"/>
        <line x1="66" y1="92" x2="148" y2="92" stroke="rgba(255,255,255,0.22)" stroke-width="1.4" stroke-linecap="round"/>
        <line x1="66" y1="110" x2="124" y2="110" stroke="rgba(255,255,255,0.22)" stroke-width="1.4" stroke-linecap="round"/>
        <rect x="66" y="126" width="52" height="14" rx="4" fill="${a3}" stroke="${c}" stroke-width="1"/>
      </svg>`;
  }
}

export function renderProceduralCoverHtml(book) {
  const accent = book.accentColor || '#38BDF8';
  const rgb = book.accentRgb || '56, 189, 248';
  return `
    <div class="us-proc-cover" style="background:linear-gradient(155deg, rgba(${rgb}, 0.24) 0%, #0D1018 46%, #07080C 100%);">
      <div class="us-proc-topband" style="border-bottom-color:rgba(${rgb}, 0.34);background:linear-gradient(90deg, rgba(${rgb}, 0.22), rgba(10,10,14,0.35));">
        <span>${escHtml(book.publisher || 'CAMBRIDGE')}</span>
        <span style="color:${accent};">${escHtml(book.iconGlyph || 'Σ')}</span>
      </div>
      <div class="us-proc-art">
        ${renderArtworkSvg(book.artVariant, accent, rgb)}
      </div>
      <div class="us-proc-body">
        <div class="us-proc-kicker" style="color:${accent};">${escHtml(book.board || '')}</div>
        <div class="us-proc-title">${escHtml(book.shortTitle || book.title)}</div>
        <div class="us-proc-sub">${escHtml(book.subtitle || '')}</div>
      </div>
      <div class="us-proc-footer" style="border-top-color:rgba(${rgb}, 0.3);">
        <span>${escHtml(book.yearBand || 'EDITION')}</span>
        <span>kmaths</span>
      </div>
    </div>
  `;
}

export function renderBookCoverHtml(book, { size = 'shelf' } = {}) {
  const coverUrl = getCoverUrlForSlug(book.slug);
  const proc = renderProceduralCoverHtml(book);
  if (!coverUrl) {
    return size === 'mini' ? `<div class="us-cover-mini">${proc}</div>` : proc;
  }
  const imgTag = `<img class="us-cover-img" src="${escHtml(coverUrl)}" alt="${escHtml(book.title)}" loading="lazy" onerror="this.style.display='none';if(this.nextElementSibling)this.nextElementSibling.style.display='flex';" />`;
  const hiddenProc = proc.replace('class="us-proc-cover"', 'class="us-proc-cover" style="display:none;"');
  const inner = `${imgTag}${hiddenProc}`;
  return size === 'mini' ? `<div class="us-cover-mini">${inner}</div>` : inner;
}
