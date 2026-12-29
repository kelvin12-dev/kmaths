// Raycast-style Frosted-Glass Command Palette (⌘K / Ctrl+K)

import { api, escHtml, trackLabel } from '../app.js?v=20261229001828';
import {
  CATEGORY_LABELS,
  fetchRandomChallengeQuestion,
  getCheckIndexCount,
  getLastSession,
  getTodayProgress,
  searchAllBooksAndChapters,
} from './store.js?v=20261229001828';

let _isOpen = false;
let _backdropEl = null;
let _activeIndex = 0;
let _entries = [];
let _searchSeq = 0;
let _searchTimer = null;

export function isCommandPaletteOpen() {
  return _isOpen;
}

export function closeCommandPalette() {
  _isOpen = false;
  if (_backdropEl) _backdropEl.classList.add('hidden');
}

function ensurePaletteDom(root) {
  let el = root.querySelector('#us-cmd-backdrop');
  if (el) return el;
  el = document.createElement('div');
  el.id = 'us-cmd-backdrop';
  el.className = 'us-cmd-backdrop hidden';
  el.innerHTML = `
    <div class="us-cmd-modal" role="dialog" aria-modal="true" aria-label="Command Palette">
      <div class="us-cmd-input-row">
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="rgba(154,154,166,0.9)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.35-4.35"/></svg>
        <input type="text" class="us-cmd-input" id="us-cmd-input" placeholder="Search topic, chapter, past paper, or command..." autocomplete="off" />
        <span class="us-kbd">Esc</span>
      </div>
      <div class="us-cmd-list" id="us-cmd-list"></div>
      <div class="us-cmd-footer">
        <div class="us-cmd-hints">
          <span class="us-cmd-hint"><span class="us-kbd">↑↓</span> Navigate</span>
          <span class="us-cmd-hint"><span class="us-kbd">↵</span> Open</span>
          <span class="us-cmd-hint"><span class="us-kbd">Esc</span> Close</span>
        </div>
        <span class="us-mono" style="font-size:10px;opacity:0.7;">kmaths Ultra</span>
      </div>
    </div>
  `;
  root.appendChild(el);
  el.addEventListener('click', (e) => {
    if (e.target === el) closeCommandPalette();
  });
  return el;
}

export function openCommandPalette(root, handlers) {
  _backdropEl = ensurePaletteDom(root);
  _isOpen = true;
  _backdropEl.classList.remove('hidden');

  const input = _backdropEl.querySelector('#us-cmd-input');
  const listEl = _backdropEl.querySelector('#us-cmd-list');
  input.value = '';

  const buildQuickActions = () => {
    const last = getLastSession();
    const td = getTodayProgress();
    const chkCount = getCheckIndexCount();
    return [
      {
        group: 'Quick Actions',
        title: last ? `Continue: ${last.title}` : 'Continue last session',
        sub: last ? 'Pick up right where you left off' : 'Open your active book & chapter',
        badge: 'Resume',
        glyph: '→',
        color: '#38BDF8',
        run: () => handlers.onContinueLast(),
      },
      {
        group: 'Quick Actions',
        title: "Start Today's Daily Challenge",
        sub: `${td.done} of ${td.target} done today · ${td.streakDays}d streak`,
        badge: 'Today',
        glyph: '◉',
        color: '#10B981',
        run: () => handlers.onOpenDaily(),
      },
      {
        group: 'Quick Actions',
        title: 'Random Challenge Question',
        sub: 'Jump into a fresh unseen problem',
        badge: 'Random',
        glyph: '⚡',
        color: '#A855F7',
        run: async () => {
          const q = await fetchRandomChallengeQuestion();
          if (q) handlers.onOpenQuestion(q.id, '');
        },
      },
      {
        group: 'Quick Actions',
        title: 'Revisit Queue',
        sub: 'Questions flagged for a second look',
        badge: 'Flag',
        glyph: '⚑',
        color: '#F59E0B',
        run: () => handlers.onOpenRevisit(),
      },
      {
        group: 'Quick Actions',
        title: `Check Index (${chkCount})`,
        sub: 'Flagged, Wrong Bank & partial items',
        badge: String(chkCount),
        glyph: '!',
        color: '#F43F5E',
        run: () => handlers.onOpenCheckIndex(),
      },
      {
        group: 'Quick Actions',
        title: 'Switch to Classic UI',
        sub: 'Exit Ultra Study Mode (Ctrl+Shift+U)',
        badge: 'Exit',
        glyph: '↩',
        color: '#9A9AA6',
        run: () => handlers.onExitUltra(),
      },
    ];
  };

  const syncSelection = () => {
    listEl.querySelectorAll('.us-cmd-item').forEach((btn, idx) => {
      const on = idx === _activeIndex;
      btn.classList.toggle('is-selected', on);
      if (on) btn.scrollIntoView({ block: 'nearest' });
    });
  };

  const renderResults = async (query) => {
    const mySeq = ++_searchSeq;
    const ql = String(query || '').trim().toLowerCase();
    const actions = buildQuickActions().filter(
      (a) => !ql || a.title.toLowerCase().includes(ql) || a.sub.toLowerCase().includes(ql),
    );
    const { books, chapters } = await searchAllBooksAndChapters(query);

    let qHits = [];
    if (ql.length >= 2) {
      try {
        const res = await api(`/api/questions?q=${encodeURIComponent(query.trim())}&limit=8`);
        if (mySeq !== _searchSeq) return;
        qHits = res.items || [];
      } catch (_) {}
    }

    _entries = [];
    let html = '';

    const pushGroup = (label, items, renderItem) => {
      if (!items.length) return;
      html += `<div class="us-cmd-group">${escHtml(label)}</div>`;
      for (const it of items) {
        const idx = _entries.length;
        const meta = renderItem(it);
        _entries.push(meta.run);
        html += `
          <button type="button" class="us-cmd-item" data-cmd-idx="${idx}">
            <div class="us-cmd-item-left">
              <span class="us-book-dot-icon" style="background:${escHtml(meta.color || '#38BDF8')};">${escHtml(meta.glyph || '·')}</span>
              <div style="min-width:0;flex:1;">
                <div class="us-cmd-item-title">${escHtml(meta.title)}</div>
                <div class="us-cmd-item-sub">${escHtml(meta.sub || '')}</div>
              </div>
            </div>
            ${meta.badge ? `<span class="us-kbd">${escHtml(meta.badge)}</span>` : ''}
          </button>
        `;
      }
    };

    pushGroup('Quick Actions', ql ? actions.slice(0, 4) : actions, (a) => a);
    pushGroup('Books & Archives', books.slice(0, ql ? 6 : 5), (b) => ({
      title: b.title,
      sub: `${CATEGORY_LABELS[b.category] || ''} · ${b.subtitle}`,
      badge: 'Book',
      glyph: b.iconGlyph,
      color: b.accentColor,
      run: () => handlers.onOpenBook(b.slug, ''),
    }));
    pushGroup('Chapters, Topics & Past Papers', chapters.slice(0, 8), ({ book, chapter }) => ({
      title: chapter.title,
      sub: `${book.shortTitle} · ${chapter.totalCount || 0} Qs`,
      badge: 'Open',
      glyph: book.iconGlyph,
      color: book.accentColor,
      run: () => handlers.onOpenBook(book.slug, chapter.id),
    }));
    pushGroup('Questions', qHits, (q) => ({
      title: q.title || q.id,
      sub: `${trackLabel(q.track)} · ${q.topic_info?.name || q.topic || ''}`,
      badge: `${q.marks || 10}m`,
      glyph: 'Q',
      color: '#6366F1',
      run: () => handlers.onOpenQuestion(q.id, ''),
    }));

    if (!_entries.length) {
      html = '<div style="padding:26px 16px;text-align:center;color:var(--us-text-3);font-size:13px;">No matching books, chapters, papers, or questions.</div>';
    }

    listEl.innerHTML = html;
    _activeIndex = 0;
    syncSelection();

    listEl.querySelectorAll('[data-cmd-idx]').forEach((btn) => {
      const idx = Number(btn.dataset.cmdIdx);
      btn.addEventListener('mouseenter', () => {
        _activeIndex = idx;
        syncSelection();
      });
      btn.addEventListener('click', () => {
        closeCommandPalette();
        const fn = _entries[idx];
        if (fn) fn();
      });
    });
  };

  // Replace handlers cleanly via on* properties so repeated opens never stack listeners
  input.oninput = () => {
    clearTimeout(_searchTimer);
    _searchTimer = setTimeout(() => renderResults(input.value), 120);
  };
  input.onkeydown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (_entries.length) {
        _activeIndex = (_activeIndex + 1) % _entries.length;
        syncSelection();
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (_entries.length) {
        _activeIndex = (_activeIndex - 1 + _entries.length) % _entries.length;
        syncSelection();
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const fn = _entries[_activeIndex];
      if (fn) {
        closeCommandPalette();
        fn();
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeCommandPalette();
    }
  };

  renderResults('');
  setTimeout(() => input.focus(), 20);
}
