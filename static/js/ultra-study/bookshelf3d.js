// Interactive 3D Perspective Textbook Cover-Flow Showcase (BookShelf3D)

import { escHtml } from '../app.js?v=20261229001914';
import { renderBookCoverHtml } from './covers.js?v=20261229001914';
import {
  BOOK_DEFS,
  CATEGORY_LABELS,
  getBookProgress,
  getLastSession,
} from './store.js?v=20261229001914';

const FILTERS = [
  { id: 'all', key: '1', label: 'Whole library', desc: '14 volumes across textbooks, topics & papers' },
  { id: 'textbooks', key: '2', label: 'Textbooks', desc: 'AQA FM, Maths Y2, Stats & Siklos Books' },
  { id: 'topic_practice', key: '3', label: 'Topic practice', desc: 'STEP Modules & spec topic drills' },
  { id: 'exam_papers', key: '4', label: 'Exam papers', desc: 'STEP 1–3, AQA FM & Maths past papers' },
];

export function getBooksForFilter(filterId) {
  if (filterId === 'all') return BOOK_DEFS;
  return BOOK_DEFS.filter((b) => b.category === filterId);
}

export function renderBookShelfSectionHtml({ filterId = 'all', activeBookSlug = 'fm_book1' } = {}) {
  const books = getBooksForFilter(filterId);
  let activeIdx = books.findIndex((b) => b.slug === activeBookSlug);
  if (activeIdx < 0) activeIdx = 0;
  const activeBook = books[activeIdx] || BOOK_DEFS[0];
  const prog = getBookProgress(activeBook.slug);
  const lastSess = getLastSession();
  const bookResume = lastSess?.byBook?.[activeBook.slug];

  const isNarrow = typeof window !== 'undefined' && window.innerWidth <= 760;
  const isTablet = typeof window !== 'undefined' && window.innerWidth <= 1024;
  const baseStep = isNarrow ? 76 : (isTablet ? 98 : 118);
  const firstGap = isNarrow ? 156 : (isTablet ? 196 : 238);

  const slotsHtml = books.map((book, idx) => {
    const rel = idx - activeIdx;
    const isActive = rel === 0;
    const coverHtml = renderBookCoverHtml(book, { size: 'shelf' });

    let transform = '';
    let opacity = 1;
    let brightness = 1;
    let zIndex = 10;
    let pointerEvents = 'auto';
    let cls = 'us-book-slot';

    if (isActive) {
      cls += ' is-active';
      zIndex = 20;
      transform = 'translate3d(0px, 0px, 40px) rotateY(0deg) scale(1.06)';
      brightness = 1.02;
    } else if (rel > 0) {
      cls += ' is-stack';
      const step = Math.min(rel, 6);
      const tx = firstGap + (step - 1) * baseStep;
      const tz = -step * 28;
      const ry = Math.max(-28, -22 - (step - 1) * 1.4);
      const sc = Math.max(0.82, 0.92 - (step - 1) * 0.022);
      transform = `translate3d(${tx}px, 0px, ${tz}px) rotateY(${ry}deg) scale(${sc.toFixed(3)})`;
      brightness = Math.max(0.5, 0.68 - (step - 1) * 0.035);
      opacity = rel > 6 ? 0 : Math.max(0.32, 1 - (step - 1) * 0.14);
      zIndex = 16 - rel;
      if (rel > 6) pointerEvents = 'none';
    } else {
      // Books before active tuck subtly behind-left so cycling feels continuous
      const absR = Math.abs(rel);
      const tx = -42 - (absR - 1) * 26;
      const tz = -60 - absR * 32;
      transform = `translate3d(${tx}px, 0px, ${tz}px) rotateY(22deg) scale(0.84)`;
      brightness = 0.45;
      opacity = absR > 2 ? 0 : 0.34;
      zIndex = 8 - absR;
      if (absR > 2) pointerEvents = 'none';
    }

    return `
      <button type="button"
        class="${cls}"
        data-shelf-slug="${escHtml(book.slug)}"
        data-shelf-rel="${rel}"
        data-base-transform="${escHtml(transform)}"
        data-base-brightness="${brightness.toFixed(2)}"
        style="transform:${transform};opacity:${opacity};filter:brightness(${brightness.toFixed(2)});z-index:${zIndex};pointer-events:${pointerEvents};"
        aria-label="${escHtml(book.title)}${isActive ? ' (Active)' : ' — bring to focus'}">
        <div class="us-book-3d">
          ${coverHtml}
          <div class="us-book-spine"></div>
        </div>
        <div class="us-book-reflection">${coverHtml}</div>
      </button>
    `;
  }).join('');

  // Segmented chapter progress bar (cap visible segments at 36 while staying clickable)
  const segs = prog.segments.slice(0, 36);
  const segBarHtml = segs.length
    ? segs.map((s) => `
      <button type="button" class="us-seg" data-seg-book="${escHtml(activeBook.slug)}" data-seg-ch="${escHtml(s.id)}" aria-label="${escHtml(s.title)} ${s.pct}%">
        <span class="us-seg-fill" style="width:${s.pct}%;"></span>
        <span class="us-seg-tooltip">${escHtml(s.title)} · <strong class="us-mono">${s.solved}/${s.total}</strong> (${s.pct}%)</span>
      </button>
    `).join('')
    : '<div style="flex:1;height:10px;border-radius:999px;background:rgba(255,255,255,0.06);"></div>';

  const resumeLabel = bookResume
    ? `Continue ${bookResume.title.length > 26 ? `${bookResume.title.slice(0, 26)}…` : bookResume.title}`
    : (prog.segments[0] ? `Continue ${prog.segments[0].title.slice(0, 22)}` : 'Continue');

  return `
    <section class="us-shelf-section" aria-label="Interactive Textbook Library">
      <div class="us-filter-rows" role="tablist" aria-label="Library category filters">
        ${FILTERS.map((f) => {
          const cnt = f.id === 'all' ? BOOK_DEFS.length : BOOK_DEFS.filter((b) => b.category === f.id).length;
          return `
            <button type="button" class="us-filter-row ${filterId === f.id ? 'active' : ''}" data-us-filter="${f.id}" role="tab" aria-selected="${filterId === f.id}">
              <span class="us-filter-dot"></span>
              <span>${escHtml(f.label)}</span>
              <span class="us-filter-desc">${cnt} · ${escHtml(f.desc)}</span>
              <span class="us-kbd">${f.key}</span>
            </button>
          `;
        }).join('')}
      </div>

      <div class="us-shelf-shell">
        <div class="us-shelf-backlight"></div>
        <div class="us-shelf-floor-glow"></div>

        <div class="us-shelf-stage-wrap">
          <button type="button" class="us-shelf-arrow prev" id="us-shelf-prev" title="Previous book (←)" aria-label="Previous book">‹</button>
          <div class="us-shelf-stage" id="us-shelf-stage">
            ${slotsHtml}
          </div>
          <button type="button" class="us-shelf-arrow next" id="us-shelf-next" title="Next book (→)" aria-label="Next book">›</button>
        </div>

        <div class="us-shelf-footer">
          <h2 class="us-active-title">${escHtml(activeBook.title)}</h2>
          <div class="us-active-sub">
            ${escHtml(CATEGORY_LABELS[activeBook.category] || '')} · ${prog.chaptersCount} chapter${prog.chaptersCount === 1 ? '' : 's'} · ${prog.solved}/${prog.total} done (${prog.pct}%)
          </div>
          <div class="us-seg-wrap">
            <div class="us-seg-bar">${segBarHtml}</div>
          </div>
          <div class="us-cta-row">
            <button type="button" class="us-btn-accent" id="us-open-book-btn" data-open-book="${escHtml(activeBook.slug)}">
              Open book →
            </button>
            <button type="button" class="us-btn-glass" id="us-continue-book-btn"
              data-cont-book="${escHtml(activeBook.slug)}"
              data-cont-ch="${escHtml(bookResume?.chapterId || prog.segments[0]?.id || '')}"
              data-cont-qid="${escHtml(bookResume?.qid || '')}">
              ${escHtml(resumeLabel)}
            </button>
          </div>
        </div>
      </div>
    </section>
  `;
}

export function wireBookShelfEvents(root, {
  filterId,
  activeBookSlug,
  onFilterChange,
  onSelectBook,
  onOpenBook,
  onContinueBook,
}) {
  const books = getBooksForFilter(filterId);
  let activeIdx = books.findIndex((b) => b.slug === activeBookSlug);
  if (activeIdx < 0) activeIdx = 0;

  root.querySelectorAll('[data-us-filter]').forEach((btn) => {
    btn.addEventListener('click', () => onFilterChange(btn.dataset.usFilter));
  });

  root.querySelector('#us-shelf-prev')?.addEventListener('click', () => {
    const prevIdx = (activeIdx - 1 + books.length) % books.length;
    onSelectBook(books[prevIdx].slug);
  });
  root.querySelector('#us-shelf-next')?.addEventListener('click', () => {
    const nextIdx = (activeIdx + 1) % books.length;
    onSelectBook(books[nextIdx].slug);
  });

  root.querySelectorAll('[data-shelf-slug]').forEach((slot) => {
    const rel = Number(slot.dataset.shelfRel);
    const baseTf = slot.dataset.baseTransform || '';
    const baseBr = slot.dataset.baseBrightness || '0.68';

    if (rel > 0) {
      slot.addEventListener('mouseenter', () => {
        const hoverTf = baseTf.replace(/translate3d\(([^,]+),\s*[^,]+,\s*([^)]+)\)/, 'translate3d($1, -8px, $2)').replace(/rotateY\([^)]+\)/, 'rotateY(-12deg)');
        slot.style.transform = hoverTf;
        slot.style.filter = 'brightness(0.92)';
      });
      slot.addEventListener('mouseleave', () => {
        slot.style.transform = baseTf;
        slot.style.filter = `brightness(${baseBr})`;
      });
    }

    slot.addEventListener('click', () => {
      const slug = slot.dataset.shelfSlug;
      if (slug === books[activeIdx]?.slug) {
        onOpenBook(slug, '');
      } else {
        onSelectBook(slug);
      }
    });
  });

  root.querySelectorAll('[data-seg-ch]').forEach((seg) => {
    seg.addEventListener('click', () => {
      onOpenBook(seg.dataset.segBook, seg.dataset.segCh);
    });
  });

  root.querySelector('#us-open-book-btn')?.addEventListener('click', (e) => {
    onOpenBook(e.currentTarget.dataset.openBook, '');
  });

  root.querySelector('#us-continue-book-btn')?.addEventListener('click', (e) => {
    const el = e.currentTarget;
    onContinueBook(el.dataset.contBook, el.dataset.contCh, el.dataset.contQid);
  });
}
