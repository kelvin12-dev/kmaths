// Inside-the-Book Workspace, KaTeX / Scan Problem Reader, Revisit Queue & Check Index

import {
  api,
  escHtml,
  formatMarkdownMath,
  getQuestionScans,
  openImageLightbox,
  renderMathIn,
  resolveScanUrl,
  state,
  toast,
  trackLabel,
} from '../app.js?v=20261229001828';
import { copyQuestionScreenshot } from '../screenshot_copy.js?v=20261229001828';
import { renderBookCoverHtml } from './covers.js?v=20261229001828';
import {
  fetchQuestionDetail,
  getBookBySlug,
  getBookChapters,
  getBookProgress,
  getCheckIndexItems,
  getDifficultyLabel,
  getQuestionStatusForItem,
  getRevisitSet,
  getTodayProgress,
  getWrongQueueData,
  loadChapterItems,
  markQuestionOutcome,
  saveLastSession,
  toggleRevisitFlag,
} from './store.js?v=20261229001828';

let _timerId = null;
let _elapsedBaseMs = 0;
let _timerStartedAt = 0;
let _timerRunning = false;
let _readerSeq = 0;

export function stopWorkspaceTimer() {
  if (_timerId) {
    clearInterval(_timerId);
    _timerId = null;
  }
  _timerRunning = false;
}

function formatClock(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function getElapsedSec() {
  const live = _timerRunning ? Math.max(0, Date.now() - _timerStartedAt) : 0;
  return Math.floor((_elapsedBaseMs + live) / 1000);
}

function cleanRowTitle(q, book) {
  if (q.exercise_name && q.question_number) {
    return `${q.exercise_name.replace(/^EXERCISE\s+/i, 'Ex ')} · Q${q.question_number}`;
  }
  const raw = String(q.title || q.id || '');
  if (book?.source === 'textbook') {
    return raw.replace(/^.*?—\s*/, '').replace(/\s*\((Green|Blue|Red|Purple)\)\s*$/i, '') || raw;
  }
  return raw;
}

function statusMetaForQuestion(q, revisitSet) {
  const st = getQuestionStatusForItem(q);
  const flagged = revisitSet.has(q.id);
  if (st?.outcome === 'solved') {
    return { cls: 'done', symbol: '✓', key: 'done', label: 'Done' };
  }
  if (flagged) {
    return { cls: 'revisit', symbol: '⚑', key: 'revisit', label: 'Revisit' };
  }
  if (st?.outcome === 'wrong') {
    return { cls: 'wrong', symbol: '!', key: 'unattempted', label: 'Wrong' };
  }
  if (st?.outcome === 'partial') {
    return { cls: 'partial', symbol: '◐', key: 'partial', label: 'Partial' };
  }
  return { cls: '', symbol: '', key: 'unattempted', label: 'Unattempted' };
}

// ---------------------------------------------------------------------------
// Check Index Grid View
// ---------------------------------------------------------------------------
export function renderCheckIndexView(canvasEl, { onOpenQuestion, onBackHome }) {
  stopWorkspaceTimer();
  let filterKind = 'all';
  let query = '';

  const draw = () => {
    const allItems = getCheckIndexItems();
    const counts = {
      all: allItems.length,
      wrong: allItems.filter((x) => x.kind === 'wrong').length,
      revisit: allItems.filter((x) => x.isFlagged || x.kind === 'revisit').length,
      partial: allItems.filter((x) => x.kind === 'partial').length,
    };
    const ql = query.trim().toLowerCase();
    const list = allItems.filter((it) => {
      if (filterKind === 'wrong' && it.kind !== 'wrong') return false;
      if (filterKind === 'revisit' && !it.isFlagged && it.kind !== 'revisit') return false;
      if (filterKind === 'partial' && it.kind !== 'partial') return false;
      if (ql && !`${it.title} ${it.topicName} ${it.reason}`.toLowerCase().includes(ql)) return false;
      return true;
    });

    canvasEl.innerHTML = `
      <div class="us-container">
        <div class="us-ws-banner">
          <div class="us-ws-banner-top">
            <div>
              <div class="us-bento-kicker" style="color:var(--us-amber);">ATTENTION QUEUE</div>
              <h1 class="us-ws-title" style="margin-top:3px;">Check Index (${counts.all})</h1>
              <div class="us-ws-sub">Flagged revisit items, due Wrong Bank retries &amp; partial-mark questions across your library.</div>
            </div>
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
              <input type="search" class="us-input" id="us-chk-q" value="${escHtml(query)}" placeholder="Filter index..." style="min-width:190px;" />
              <button type="button" class="us-btn-glass us-btn-sm" id="us-chk-back">← Library</button>
            </div>
          </div>
          <div class="us-chapter-pills">
            ${[
              ['all', `All (${counts.all})`],
              ['revisit', `Flagged to Revisit (${counts.revisit})`],
              ['wrong', `Wrong Bank (${counts.wrong})`],
              ['partial', `Partial Marks (${counts.partial})`],
            ].map(([k, lbl]) => `
              <button type="button" class="us-ch-pill ${filterKind === k ? 'active' : ''}" data-chk-filter="${k}">${escHtml(lbl)}</button>
            `).join('')}
          </div>
        </div>

        <div style="margin-top:16px;">
          ${list.length === 0 ? `
            <div class="us-glass" style="padding:28px;text-align:center;">
              <div style="font-size:15px;font-weight:600;">No items in this filter</div>
              <div style="font-size:12.5px;color:var(--us-text-3);margin-top:4px;">Flag any question with "Flag to Revisit" while studying to pin it here.</div>
            </div>
          ` : `
            <div class="us-index-grid">
              ${list.map((it) => {
                const diff = getDifficultyLabel(it.difficulty);
                const pillCls = it.kind === 'wrong' ? 'rose' : (it.isFlagged ? 'amber' : '');
                return `
                  <button type="button" class="us-glass us-index-card" data-chk-open="${escHtml(it.id)}">
                    <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;width:100%;">
                      <span class="us-tag ${pillCls}">${escHtml(it.reason)}</span>
                      <span class="us-diff-badge ${diff.cls}">${diff.label}</span>
                    </div>
                    <div style="font-size:14px;font-weight:600;color:var(--us-text);line-height:1.3;">${escHtml(it.title)}</div>
                    <div style="font-size:11.5px;color:var(--us-text-3);width:100%;display:flex;justify-content:space-between;">
                      <span>${escHtml(it.topicName || trackLabel(it.track))}</span>
                      <span class="us-mono">${it.marks}m →</span>
                    </div>
                  </button>
                `;
              }).join('')}
            </div>
          `}
        </div>
      </div>
    `;

    canvasEl.querySelector('#us-chk-back')?.addEventListener('click', onBackHome);
    const inp = canvasEl.querySelector('#us-chk-q');
    inp?.addEventListener('input', () => {
      query = inp.value;
      draw();
      const nextInp = canvasEl.querySelector('#us-chk-q');
      if (nextInp) {
        nextInp.focus();
        nextInp.setSelectionRange(query.length, query.length);
      }
    });
    canvasEl.querySelectorAll('[data-chk-filter]').forEach((b) => {
      b.addEventListener('click', () => {
        filterKind = b.dataset.chkFilter;
        draw();
      });
    });
    const queueIds = list.map((x) => x.id);
    canvasEl.querySelectorAll('[data-chk-open]').forEach((card) => {
      card.addEventListener('click', () => {
        onOpenQuestion(card.dataset.chkOpen, queueIds);
      });
    });
  };

  draw();
}

// ---------------------------------------------------------------------------
// Inside-the-Book / Queue Workspace (Book, Daily Set, Revisit Queue, Single Q)
// ---------------------------------------------------------------------------
export async function renderWorkspaceView(canvasEl, rootEl, wsState, callbacks) {
  const {
    mode = 'book', // 'book' | 'daily' | 'revisit' | 'custom'
    bookSlug = 'fm_book1',
    chapterId = '',
    qid = '',
    customIds = null,
    customTitle = '',
  } = wsState;

  let curBook = getBookBySlug(bookSlug);
  let chapters = mode === 'book' ? getBookChapters(curBook.slug) : [];
  let activeChapter = chapters.find((c) => c.id === chapterId) || chapters[0] || null;
  let statusFilter = 'all';
  let colorFilter = '';
  let listQuery = '';
  let includeWrongInRevisit = true;
  let currentItems = [];
  let activeQid = qid || '';

  const loadQueueItems = async () => {
    if (mode === 'book') {
      if (!activeChapter) return [];
      const raw = await loadChapterItems(curBook.slug, activeChapter.id);
      return raw;
    }
    if (mode === 'daily') {
      const td = getTodayProgress();
      return (td.slots || []).map((s) => s.question).filter(Boolean);
    }
    if (mode === 'revisit') {
      const revSet = getRevisitSet();
      const ids = new Set(revSet);
      if (includeWrongInRevisit) {
        for (const w of (getWrongQueueData()?.items || [])) {
          if (w?.question?.id) ids.add(w.question.id);
        }
      }
      if (!ids.size) return [];
      const fetched = await Promise.all(
        Array.from(ids).slice(0, 80).map((id) => fetchQuestionDetail(id).catch(() => null)),
      );
      return fetched.filter(Boolean);
    }
    if (Array.isArray(customIds) && customIds.length) {
      const fetched = await Promise.all(
        customIds.slice(0, 60).map((id) => fetchQuestionDetail(id).catch(() => null)),
      );
      return fetched.filter(Boolean);
    }
    if (activeQid) {
      const single = await fetchQuestionDetail(activeQid).catch(() => null);
      return single ? [single] : [];
    }
    return [];
  };

  canvasEl.innerHTML = `
    <div class="us-container us-ws-wrap">
      <div id="us-ws-banner-slot"></div>
      <div class="us-ws-grid">
        <aside class="us-glass us-qlist-panel" id="us-qlist-panel"></aside>
        <section class="us-glass us-reader" id="us-reader-panel">
          <div class="us-shimmer" style="height:28px;width:55%;"></div>
          <div class="us-shimmer" style="height:240px;width:100%;"></div>
        </section>
      </div>
    </div>
    <div class="us-zen-bar" id="us-zen-bar">
      <button type="button" class="us-btn-glass us-btn-sm" id="us-zen-prev">← Prev</button>
      <span class="us-timer-pill" id="us-zen-timer">00:00</span>
      <button type="button" class="us-btn-done us-btn-sm" id="us-zen-done">✓ Mark Done</button>
      <button type="button" class="us-btn-glass us-btn-sm" id="us-zen-next">Next →</button>
      <button type="button" class="us-btn-glass us-btn-sm" id="us-zen-exit">Exit Zen (Z)</button>
    </div>
  `;

  const bannerSlot = canvasEl.querySelector('#us-ws-banner-slot');
  const qlistPanel = canvasEl.querySelector('#us-qlist-panel');
  const readerPanel = canvasEl.querySelector('#us-reader-panel');

  const getFilteredItems = () => {
    const revSet = getRevisitSet();
    const ql = listQuery.trim().toLowerCase();
    return currentItems.filter((q) => {
      if (colorFilter && q.badge_color !== colorFilter) return false;
      const sm = statusMetaForQuestion(q, revSet);
      if (statusFilter === 'todo' && sm.key === 'done') return false;
      if (statusFilter === 'done' && sm.key !== 'done') return false;
      if (statusFilter === 'revisit' && !revSet.has(q.id)) return false;
      if (ql) {
        const hay = `${q.title || ''} ${q.exercise_name || ''} ${q.topic_info?.name || q.topic || ''}`.toLowerCase();
        if (!hay.includes(ql)) return false;
      }
      return true;
    });
  };

  const renderBanner = () => {
    if (mode === 'book') {
      const prog = getBookProgress(curBook.slug);
      bannerSlot.innerHTML = `
        <div class="us-ws-banner">
          <div class="us-ws-banner-top">
            <div class="us-ws-banner-meta">
              ${renderBookCoverHtml(curBook, { size: 'mini' })}
              <div style="min-width:0;flex:1;">
                <div class="us-bento-kicker" style="color:${curBook.accentColor};">${escHtml(curBook.board)}</div>
                <h1 class="us-ws-title">${escHtml(curBook.title)}</h1>
                <div class="us-ws-sub us-mono">${prog.solved}/${prog.total} completed (${prog.pct}%) · ${chapters.length} chapters</div>
              </div>
            </div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              ${curBook.source === 'textbook' ? `
                <div style="display:flex;gap:4px;">
                  ${[['', 'All'], ['green', 'Green'], ['blue', 'Blue'], ['red', 'Red'], ['purple', 'Purple']].map(([c, lbl]) => `
                    <button type="button" class="us-mini-chip ${colorFilter === c ? 'active' : ''}" data-ws-col="${c}">${lbl}</button>
                  `).join('')}
                </div>
              ` : ''}
              <button type="button" class="us-btn-glass us-btn-sm" id="us-ws-back-btn">← Shelf</button>
            </div>
          </div>
          ${chapters.length ? `
            <div class="us-chapter-pills" id="us-ch-pills">
              ${chapters.map((ch) => {
                const seg = prog.segments.find((s) => s.id === ch.id);
                return `
                  <button type="button" class="us-ch-pill ${activeChapter?.id === ch.id ? 'active' : ''}" data-ws-ch="${escHtml(ch.id)}">
                    <span>${escHtml(ch.title)}</span>
                    <span class="us-ch-pill-cnt">${seg ? `${seg.solved}/${seg.total}` : (ch.totalCount || 0)}</span>
                  </button>
                `;
              }).join('')}
            </div>
          ` : ''}
        </div>
      `;
      bannerSlot.querySelector('#us-ws-back-btn')?.addEventListener('click', callbacks.onBackHome);
      bannerSlot.querySelectorAll('[data-ws-col]').forEach((b) => {
        b.addEventListener('click', () => {
          colorFilter = b.dataset.wsCol;
          renderBanner();
          renderQuestionList();
        });
      });
      bannerSlot.querySelectorAll('[data-ws-ch]').forEach((b) => {
        b.addEventListener('click', async () => {
          const nextCh = chapters.find((c) => c.id === b.dataset.wsCh);
          if (!nextCh || nextCh.id === activeChapter?.id) return;
          activeChapter = nextCh;
          wsState.chapterId = activeChapter.id;
          currentItems = await loadQueueItems();
          activeQid = currentItems[0]?.id || '';
          wsState.qid = activeQid;
          renderBanner();
          renderQuestionList();
          await renderActiveQuestion();
        });
      });
      const activePill = bannerSlot.querySelector('.us-ch-pill.active');
      activePill?.scrollIntoView({ inline: 'center', block: 'nearest' });
    } else {
      const heading = mode === 'daily'
        ? "Today's Daily Challenge Set"
        : (mode === 'revisit' ? 'Revisit & Wrong Bank Queue' : (customTitle || 'Focused Problem Set'));
      const sub = mode === 'daily'
        ? 'Your curated daily STEP, Further Maths & A-Level Maths rotation'
        : (mode === 'revisit' ? 'Flagged questions & scheduled retries synced with your bookmarks' : `${currentItems.length} questions`);
      bannerSlot.innerHTML = `
        <div class="us-ws-banner">
          <div class="us-ws-banner-top">
            <div>
              <div class="us-bento-kicker" style="color:var(--us-accent);">${mode.toUpperCase()}</div>
              <h1 class="us-ws-title">${escHtml(heading)}</h1>
              <div class="us-ws-sub">${escHtml(sub)}</div>
            </div>
            <div style="display:flex;gap:8px;align-items:center;">
              ${mode === 'revisit' ? `
                <button type="button" class="us-mini-chip ${includeWrongInRevisit ? 'active' : ''}" id="us-rev-inc-wrong">
                  ${includeWrongInRevisit ? '✓ Including Wrong Bank' : '+ Include Wrong Bank'}
                </button>
              ` : ''}
              <button type="button" class="us-btn-glass us-btn-sm" id="us-ws-back-btn">← Library</button>
            </div>
          </div>
        </div>
      `;
      bannerSlot.querySelector('#us-ws-back-btn')?.addEventListener('click', callbacks.onBackHome);
      bannerSlot.querySelector('#us-rev-inc-wrong')?.addEventListener('click', async () => {
        includeWrongInRevisit = !includeWrongInRevisit;
        currentItems = await loadQueueItems();
        if (!currentItems.some((x) => x.id === activeQid)) activeQid = currentItems[0]?.id || '';
        renderBanner();
        renderQuestionList();
        await renderActiveQuestion();
      });
    }
  };

  const renderQuestionList = () => {
    const filtered = getFilteredItems();
    const revSet = getRevisitSet();

    qlistPanel.innerHTML = `
      <input type="search" class="us-input" id="us-ql-search" value="${escHtml(listQuery)}" placeholder="Filter questions..." style="width:100%;" />
      <div class="us-qlist-filters">
        ${[
          ['all', `All (${currentItems.length})`],
          ['todo', 'Todo'],
          ['done', 'Done'],
          ['revisit', 'Revisit'],
        ].map(([k, lbl]) => `
          <button type="button" class="us-mini-chip ${statusFilter === k ? 'active' : ''}" data-ql-st="${k}">${escHtml(lbl)}</button>
        `).join('')}
      </div>
      <div class="us-qlist-scroll" id="us-ql-scroll">
        ${filtered.length === 0 ? `
          <div style="padding:18px 8px;text-align:center;color:var(--us-text-3);font-size:12px;">
            ${currentItems.length === 0 ? 'No questions in this queue yet.' : 'No questions match filter.'}
          </div>
        ` : filtered.map((q) => {
          const sm = statusMetaForQuestion(q, revSet);
          const diff = getDifficultyLabel(q.difficulty);
          return `
            <button type="button" class="us-qrow ${q.id === activeQid ? 'active' : ''}" data-ql-qid="${escHtml(q.id)}">
              <span class="us-qstatus-icon ${sm.cls}" title="${sm.label}">${sm.symbol}</span>
              <div class="us-qrow-body">
                <div class="us-qrow-title">${escHtml(cleanRowTitle(q, curBook))}</div>
                <div class="us-qrow-meta">
                  <span class="us-diff-badge ${diff.cls}">${diff.label}</span>
                  ${q.marks ? `<span class="us-mono" style="font-size:10px;color:var(--us-text-3);">${q.marks}m</span>` : ''}
                  ${q.badge_color ? `<span class="us-mono" style="font-size:9.5px;color:var(--us-text-3);text-transform:capitalize;">· ${escHtml(q.badge_color)}</span>` : ''}
                </div>
              </div>
            </button>
          `;
        }).join('')}
      </div>
    `;

    const sInp = qlistPanel.querySelector('#us-ql-search');
    sInp?.addEventListener('input', () => {
      listQuery = sInp.value;
      renderQuestionList();
      const nextInp = qlistPanel.querySelector('#us-ql-search');
      if (nextInp) {
        nextInp.focus();
        nextInp.setSelectionRange(listQuery.length, listQuery.length);
      }
    });

    qlistPanel.querySelectorAll('[data-ql-st]').forEach((b) => {
      b.addEventListener('click', () => {
        statusFilter = b.dataset.qlSt;
        renderQuestionList();
      });
    });

    qlistPanel.querySelectorAll('[data-ql-qid]').forEach((row) => {
      row.addEventListener('click', async () => {
        const nextId = row.dataset.qlQid;
        if (nextId === activeQid) return;
        activeQid = nextId;
        wsState.qid = activeQid;
        renderQuestionList();
        await renderActiveQuestion();
      });
    });
  };

  const renderActiveQuestion = async () => {
    const seq = ++_readerSeq;
    stopWorkspaceTimer();

    if (!activeQid) {
      readerPanel.innerHTML = `
        <div style="padding:36px 18px;text-align:center;">
          <div style="font-size:16px;font-weight:600;">No question selected</div>
          <div style="font-size:12.5px;color:var(--us-text-3);margin-top:6px;">Choose a chapter or question from the sidebar to begin solving.</div>
        </div>
      `;
      return;
    }

    readerPanel.innerHTML = `
      <div class="us-shimmer" style="height:26px;width:48%;"></div>
      <div class="us-shimmer" style="height:230px;width:100%;"></div>
    `;

    let q = null;
    try {
      q = await fetchQuestionDetail(activeQid);
    } catch (err) {
      if (seq !== _readerSeq) return;
      readerPanel.innerHTML = `<div style="color:var(--us-rose);padding:16px;">Could not load question: ${escHtml(err.message)}</div>`;
      return;
    }
    if (seq !== _readerSeq || !q) return;

    saveLastSession({
      bookSlug: mode === 'book' ? curBook.slug : '',
      chapterId: activeChapter?.id || '',
      qid: q.id,
      title: cleanRowTitle(q, curBook),
    });
    callbacks.onSessionUpdated?.();

    const scans = getQuestionScans(q);
    const hasLatex = Boolean((q.latex_question || '').trim());
    // Respect AGENTS.md Rule 3: Load Original Scan first by default when scans exist
    let viewMode = scans.length > 0 ? 'image' : 'modern_latex';
    let revealedHints = 0;
    let solOpen = false;
    let examplesOpen = false;
    let solTab = (q.solution_crops?.length || q.solution_images?.length) ? 'official' : 'latex';
    let officialSourcesCache = null;
    let spoilerSafe = state.bootstrap?.settings?.spoiler_safe === 'true';
    let spoilerRevealed = false;

    // Timer state
    _elapsedBaseMs = 0;
    _timerStartedAt = Date.now();
    _timerRunning = true;

    const filteredQueue = getFilteredItems();
    const curIdx = filteredQueue.findIndex((x) => x.id === q.id);
    const prevQ = curIdx > 0 ? filteredQueue[curIdx - 1] : null;
    const nextQ = curIdx >= 0 && curIdx < filteredQueue.length - 1 ? filteredQueue[curIdx + 1] : null;

    const diff = getDifficultyLabel(q.difficulty);
    const revSet = getRevisitSet();
    let isFlagged = revSet.has(q.id);
    let qStatus = getQuestionStatusForItem(q);

    // Combine hints + Siklos first-thoughts comments
    const allHints = [...(q.hints || [])];
    for (const sr of (q.siklos_refs || [])) {
      if (sr?.comment) allHints.push(`**${sr.source_title || 'Siklos'} — First Thoughts:**\n\n${sr.comment}`);
    }

    readerPanel.innerHTML = `
      <div class="us-reader-head">
        <div>
          <h2 class="us-reader-title">${escHtml(q.title || q.id)}</h2>
          <div class="us-reader-badges" id="us-reader-badges"></div>
        </div>
        <div class="us-reader-tools">
          ${(scans.length > 0 && hasLatex) ? `
            <button type="button" class="us-btn-glass us-btn-sm" id="us-toggle-render">
              ${viewMode === 'image' ? 'KaTeX Typeset' : 'Original Scan'}
            </button>
          ` : ''}
          <button type="button" class="us-btn-glass us-btn-sm" id="us-copy-png" title="Copy question PNG screenshot">Copy PNG</button>
          <span class="us-timer-pill" id="us-timer-readout">00:00</span>
          <button type="button" class="us-btn-glass us-btn-sm" id="us-timer-toggle">Pause</button>
          <button type="button" class="us-btn-glass us-btn-sm" id="us-zen-toggle" title="Toggle distraction-free Zen / iPad Desk Mode (Z)">
            ${rootEl.classList.contains('us-zen-mode') ? 'Exit Zen' : 'Zen / iPad'}
          </button>
        </div>
      </div>

      <div id="us-problem-stage"></div>

      ${(q.worked_examples && q.worked_examples.length) ? `
        <div class="us-drawer">
          <button type="button" class="us-drawer-head" id="us-ex-head">
            <span>Textbook Worked Examples (${q.worked_examples.length})</span>
            <span class="us-mono" style="font-size:11px;color:var(--us-text-3);" id="us-ex-lbl">Show ▾</span>
          </button>
          <div class="us-drawer-body hidden" id="us-ex-body">
            ${q.worked_examples.map((we) => `
              <div style="margin-top:10px;">
                <div style="font-size:12px;font-weight:600;color:var(--us-text-2);margin-bottom:6px;">${escHtml(we.title || 'Worked Example')}</div>
                <div class="us-sol-scan-wrap">
                  <img src="${escHtml(resolveScanUrl(we.image))}" alt="${escHtml(we.title || 'Worked Example')}" class="us-zoom-img" />
                </div>
              </div>
            `).join('')}
          </div>
        </div>
      ` : ''}

      <!-- Progressive Collapsible Hint Drawer -->
      <div class="us-drawer">
        <button type="button" class="us-drawer-head" id="us-hint-head">
          <span>Progressive Hints ${allHints.length ? `(${allHints.length} available)` : '(None attached)'}</span>
          <span class="us-mono" style="font-size:11px;color:var(--us-accent);" id="us-hint-btn-lbl">
            ${allHints.length ? `Reveal Hint 1/${allHints.length} (H)` : '—'}
          </span>
        </button>
        <div class="us-drawer-body hidden" id="us-hint-body"></div>
      </div>

      <!-- Toggleable Worked Solution Reveal -->
      <div class="us-drawer">
        <button type="button" class="us-drawer-head" id="us-sol-head">
          <span>Worked Solution &amp; Mark Scheme</span>
          <span class="us-mono" style="font-size:11px;color:var(--us-accent);" id="us-sol-btn-lbl">Show Solution (S) ▾</span>
        </button>
        <div class="us-drawer-body hidden" id="us-sol-body"></div>
      </div>

      <!-- Primary Completion, Revisit & Queue Navigation -->
      <div class="us-action-bar">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <button type="button" class="us-btn-done ${qStatus?.outcome === 'solved' ? 'is-done' : ''}" id="us-mark-done-btn">
            ${qStatus?.outcome === 'solved' ? '✓ Marked Done' : '✓ Mark Done'}
          </button>
          <button type="button" class="us-btn-revisit ${isFlagged ? 'is-flagged' : ''}" id="us-flag-revisit-btn">
            ${isFlagged ? '⚑ Flagged to Revisit' : '⚑ Flag to Revisit'}
          </button>
          <button type="button" class="us-btn-glass us-btn-sm" id="us-more-mark-btn">Log Marks &amp; Note ▾</button>
        </div>
        <div style="display:flex;align-items:center;gap:6px;">
          <button type="button" class="us-btn-glass us-btn-sm" id="us-prev-q-btn" ${prevQ ? '' : 'disabled'}>← Prev</button>
          <button type="button" class="us-btn-glass us-btn-sm" id="us-next-q-btn" ${nextQ ? '' : 'disabled'}>Next →</button>
        </div>
      </div>

      <div class="us-mark-strip hidden" id="us-mark-strip">
        <div>
          <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:6px;">
            <span>Marks Awarded: <strong class="us-mono" id="us-marks-val">${qStatus?.marks ?? q.marks}</strong> / <span class="us-mono">${q.marks || 10}</span></span>
            <div style="display:flex;gap:4px;">
              <button type="button" class="us-mini-chip" data-us-qmark="solved:${q.marks || 10}">Full</button>
              <button type="button" class="us-mini-chip" data-us-qmark="partial:${Math.round((q.marks || 10) * 0.5)}">50%</button>
              <button type="button" class="us-mini-chip" data-us-qmark="wrong:0">0 (Wrong Bank)</button>
            </div>
          </div>
          <input type="range" id="us-marks-slider" min="0" max="${q.marks || 10}" step="1" value="${qStatus?.marks ?? q.marks}" style="width:100%;" />
        </div>
        <div style="display:flex;flex-direction:column;gap:6px;">
          <textarea class="us-input" id="us-note-inp" rows="2" placeholder="Key idea or mistake note (syncs automatically)...">${escHtml(q.user_note || '')}</textarea>
          <div style="display:flex;justify-content:flex-end;gap:6px;">
            <button type="button" class="us-btn-glass us-btn-sm" id="us-log-partial-btn">Log Partial</button>
            <button type="button" class="us-btn-glass us-btn-sm" id="us-log-wrong-btn" style="color:#FDA4AF;border-color:rgba(244,63,94,0.38);">Log Wrong → Queue</button>
          </div>
        </div>
      </div>
    `;

    const syncBadges = () => {
      const box = readerPanel.querySelector('#us-reader-badges');
      if (!box) return;
      const hideSpoil = spoilerSafe && !spoilerRevealed;
      let html = `
        <span class="us-tag">${escHtml(trackLabel(q.track))}</span>
        <span class="us-tag">${q.marks || 10} marks · ~${q.est_minutes || 15}m</span>
      `;
      if (hideSpoil) {
        html += `<button type="button" class="us-tag" id="us-reveal-spoil-btn" style="cursor:pointer;">Reveal Topic &amp; Level</button>`;
      } else {
        html += `<span class="us-tag">${escHtml(q.topic_info?.name || q.topic || '')}</span>`;
        html += `<span class="us-diff-badge ${diff.cls}">${diff.label}</span>`;
      }
      if (qStatus?.outcome === 'solved') html += `<span class="us-tag ok">Done ✓</span>`;
      else if (qStatus?.outcome === 'partial') html += `<span class="us-tag">Partial (${qStatus.marks}/${qStatus.max_marks})</span>`;
      else if (qStatus?.outcome === 'wrong') html += `<span class="us-tag rose">In Wrong Bank</span>`;
      if (isFlagged) html += `<span class="us-tag amber">⚑ Revisit</span>`;
      box.innerHTML = html;
      box.querySelector('#us-reveal-spoil-btn')?.addEventListener('click', () => {
        spoilerRevealed = true;
        syncBadges();
      });
    };

    const renderProblemBody = () => {
      const stage = readerPanel.querySelector('#us-problem-stage');
      if (!stage) return;
      if (viewMode === 'image' && scans.length > 0) {
        stage.innerHTML = `
          <div class="us-problem-canvas is-scan">
            ${scans.map((p) => `<img src="${escHtml(resolveScanUrl(p))}" class="question-crop-img us-scan-img" alt="${escHtml(q.title || 'Question')}" />`).join('')}
          </div>
        `;
        stage.querySelectorAll('.us-scan-img').forEach((im) => {
          im.addEventListener('click', () => openImageLightbox(im.src, q.title));
        });
      } else {
        let src = q.latex_question || q.plain_text || '';
        if (q.diagram_images?.length && !src.includes('/api/diagrams/') && !src.includes('data/diagrams/')) {
          src = `${src.trim()}\n\n${q.diagram_images.map((d) => `![Diagram](/api/diagrams/${String(d).replace(/^diagrams\//, '')})`).join('\n\n')}`;
        }
        stage.innerHTML = `
          <div class="us-problem-canvas">
            <div class="math-prose">${formatMarkdownMath(src || 'No typeset text available for this question.')}</div>
          </div>
        `;
        renderMathIn(stage);
        stage.querySelectorAll('.solution-diagram-img').forEach((im) => {
          im.addEventListener('click', () => openImageLightbox(im.src, `${q.title} — Diagram`));
        });
      }
    };

    syncBadges();
    renderProblemBody();

    // Timer tick
    const timerReadout = readerPanel.querySelector('#us-timer-readout');
    const zenTimer = canvasEl.querySelector('#us-zen-timer');
    const syncTimerUi = () => {
      const txt = formatClock(getElapsedSec());
      if (timerReadout) timerReadout.textContent = txt;
      if (zenTimer) zenTimer.textContent = txt;
    };
    _timerId = setInterval(() => {
      if (!document.body.contains(readerPanel)) {
        stopWorkspaceTimer();
        return;
      }
      if (_timerRunning) syncTimerUi();
    }, 500);

    readerPanel.querySelector('#us-timer-toggle')?.addEventListener('click', (e) => {
      if (_timerRunning) {
        _elapsedBaseMs += Math.max(0, Date.now() - _timerStartedAt);
        _timerRunning = false;
        e.currentTarget.textContent = 'Resume';
      } else {
        _timerStartedAt = Date.now();
        _timerRunning = true;
        e.currentTarget.textContent = 'Pause';
      }
      syncTimerUi();
    });

    readerPanel.querySelector('#us-toggle-render')?.addEventListener('click', (e) => {
      viewMode = viewMode === 'image' ? 'modern_latex' : 'image';
      e.currentTarget.textContent = viewMode === 'image' ? 'KaTeX Typeset' : 'Original Scan';
      renderProblemBody();
    });

    readerPanel.querySelector('#us-copy-png')?.addEventListener('click', () => {
      copyQuestionScreenshot(q, {
        mode: viewMode,
        label: viewMode === 'image' ? 'Original Scan' : 'Question Screenshot',
      });
    });

    const toggleZen = () => {
      const nextOn = !rootEl.classList.contains('us-zen-mode');
      rootEl.classList.toggle('us-zen-mode', nextOn);
      const zb = readerPanel.querySelector('#us-zen-toggle');
      if (zb) zb.textContent = nextOn ? 'Exit Zen' : 'Zen / iPad';
    };
    readerPanel.querySelector('#us-zen-toggle')?.addEventListener('click', toggleZen);

    // Worked Examples drawer
    readerPanel.querySelector('#us-ex-head')?.addEventListener('click', () => {
      examplesOpen = !examplesOpen;
      readerPanel.querySelector('#us-ex-body')?.classList.toggle('hidden', !examplesOpen);
      const lbl = readerPanel.querySelector('#us-ex-lbl');
      if (lbl) lbl.textContent = examplesOpen ? 'Hide ▴' : 'Show ▾';
      readerPanel.querySelectorAll('.us-zoom-img').forEach((im) => {
        if (im.dataset.zw) return;
        im.dataset.zw = '1';
        im.addEventListener('click', () => openImageLightbox(im.src, im.alt));
      });
    });

    // Progressive Hints drawer
    readerPanel.querySelector('#us-hint-head')?.addEventListener('click', () => {
      if (!allHints.length) return;
      const body = readerPanel.querySelector('#us-hint-body');
      const lbl = readerPanel.querySelector('#us-hint-btn-lbl');
      if (revealedHints < allHints.length) {
        revealedHints += 1;
        body.classList.remove('hidden');
      } else {
        const hiding = !body.classList.contains('hidden');
        body.classList.toggle('hidden', hiding);
        if (lbl) lbl.textContent = hiding ? `Show ${allHints.length} Hints ▾` : `Hide Hints ▴`;
        return;
      }
      body.innerHTML = allHints.slice(0, revealedHints).map((h, i) => `
        <div class="us-hint-card">
          <div class="us-mono" style="font-size:10.5px;color:var(--us-accent);margin-bottom:4px;">HINT ${i + 1} OF ${allHints.length}</div>
          <div class="math-prose">${formatMarkdownMath(h)}</div>
        </div>
      `).join('');
      renderMathIn(body);
      if (lbl) {
        lbl.textContent = revealedHints < allHints.length
          ? `Reveal Hint ${revealedHints + 1}/${allHints.length} (H)`
          : `All ${allHints.length} Hints Shown`;
      }
    });

    // Worked Solution drawer
    const renderSolutionBody = async () => {
      const body = readerPanel.querySelector('#us-sol-body');
      if (!body) return;
      if (q.solution_crops?.length && officialSourcesCache === null) {
        body.innerHTML = '<div style="padding:12px 0;color:var(--us-text-3);font-size:12.5px;">Loading official mark scheme...</div>';
        try {
          const r = await api(`/api/solution-crops/${encodeURIComponent(q.id)}`);
          officialSourcesCache = r.sources || [];
        } catch (_) {
          officialSourcesCache = [];
        }
      }
      const sources = [];
      if (q.solution_images?.length) {
        sources.push({
          label: 'Official Worked Solution',
          images: q.solution_images.map((rel) => resolveScanUrl(rel)),
        });
      }
      for (const s of (officialSourcesCache || [])) {
        if (s?.images?.length) sources.push(s);
      }
      const hasOfficial = sources.length > 0;
      const hasLatexSol = Boolean((q.latex_solution || '').trim());
      if (!hasOfficial && hasLatexSol) solTab = 'latex';

      let html = '';
      if (hasOfficial && hasLatexSol) {
        html += `
          <div style="display:flex;gap:6px;margin-top:10px;">
            <button type="button" class="us-mini-chip ${solTab === 'official' ? 'active' : ''}" data-us-soltab="official">Official Scan / Mark Scheme</button>
            <button type="button" class="us-mini-chip ${solTab === 'latex' ? 'active' : ''}" data-us-soltab="latex">KaTeX Worked Solution</button>
          </div>
        `;
      }
      if (solTab === 'official' && hasOfficial) {
        for (const src of sources) {
          html += `
            <div style="margin-top:10px;">
              <div class="us-mono" style="font-size:10.5px;color:var(--us-emerald);margin-bottom:6px;">${escHtml(src.label || 'Official Solution')}</div>
              <div class="us-sol-scan-wrap">
                ${src.images.map((u) => `<img src="${escHtml(u)}" alt="Worked Solution" class="us-sol-zoom" />`).join('')}
              </div>
            </div>
          `;
        }
      } else if (hasLatexSol) {
        html += `
          <div class="us-problem-canvas" style="margin-top:10px;">
            <div class="math-prose">${formatMarkdownMath(q.latex_solution)}</div>
          </div>
        `;
      }
      for (const sr of (q.siklos_refs || [])) {
        if (sr?.solution) {
          html += `
            <div class="us-problem-canvas" style="margin-top:10px;">
              <div class="us-mono" style="font-size:10.5px;color:var(--us-emerald);margin-bottom:6px;">${escHtml(sr.source_title || 'Siklos')} — WORKED SOLUTION</div>
              <div class="math-prose">${formatMarkdownMath(sr.solution)}</div>
            </div>
          `;
        }
        if (sr?.post_mortem) {
          html += `
            <div class="us-hint-card" style="border-color:rgba(245,158,11,0.35);background:rgba(245,158,11,0.08);">
              <div class="us-mono" style="font-size:10.5px;color:#FCD34D;margin-bottom:4px;">POST-MORTEM</div>
              <div class="math-prose">${formatMarkdownMath(sr.post_mortem)}</div>
            </div>
          `;
        }
      }
      if (!html) {
        html = '<div style="margin-top:10px;color:var(--us-text-3);font-size:12.5px;">No worked solution attached for this item.</div>';
      }
      body.innerHTML = html;
      renderMathIn(body);
      body.querySelectorAll('[data-us-soltab]').forEach((b) => {
        b.addEventListener('click', () => {
          solTab = b.dataset.usSoltab;
          renderSolutionBody();
        });
      });
      body.querySelectorAll('.us-sol-zoom, .solution-diagram-img').forEach((im) => {
        im.addEventListener('click', () => openImageLightbox(im.src, `${q.title} — Solution`));
      });
    };

    readerPanel.querySelector('#us-sol-head')?.addEventListener('click', async () => {
      solOpen = !solOpen;
      const body = readerPanel.querySelector('#us-sol-body');
      const lbl = readerPanel.querySelector('#us-sol-btn-lbl');
      body?.classList.toggle('hidden', !solOpen);
      if (lbl) lbl.textContent = solOpen ? 'Hide Solution (S) ▴' : 'Show Solution (S) ▾';
      if (solOpen) await renderSolutionBody();
    });

    // Mark Done, Revisit & Self-Mark Strip
    const doLogOutcome = async (outcomeVal, customMarks = null) => {
      const noteVal = readerPanel.querySelector('#us-note-inp')?.value || '';
      await markQuestionOutcome(q, {
        outcome: outcomeVal,
        marks: customMarks,
        confidence: outcomeVal === 'solved' ? 'solid' : (outcomeVal === 'partial' ? 'shaky' : 'blind_guess'),
        keyIdea: noteVal,
        elapsedSec: getElapsedSec(),
      });
      qStatus = getQuestionStatusForItem(q);
      const doneBtn = readerPanel.querySelector('#us-mark-done-btn');
      if (doneBtn) {
        doneBtn.classList.toggle('is-done', qStatus?.outcome === 'solved');
        doneBtn.textContent = qStatus?.outcome === 'solved' ? '✓ Marked Done' : '✓ Mark Done';
      }
      syncBadges();
      renderBanner();
      renderQuestionList();
      callbacks.onProgressChanged?.();
      toast(
        outcomeVal === 'solved'
          ? 'Marked Done — synced across Ultra & Classic UI.'
          : (outcomeVal === 'wrong' ? 'Logged to Wrong Bank (4-week Sunday review).' : 'Partial attempt logged.'),
        outcomeVal === 'solved' ? 'ok' : '',
      );
    };

    readerPanel.querySelector('#us-mark-done-btn')?.addEventListener('click', () => doLogOutcome('solved', q.marks || 10));

    readerPanel.querySelector('#us-flag-revisit-btn')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      isFlagged = await toggleRevisitFlag(q.id);
      btn.classList.toggle('is-flagged', isFlagged);
      btn.textContent = isFlagged ? '⚑ Flagged to Revisit' : '⚑ Flag to Revisit';
      syncBadges();
      renderQuestionList();
      callbacks.onProgressChanged?.();
    });

    readerPanel.querySelector('#us-more-mark-btn')?.addEventListener('click', () => {
      readerPanel.querySelector('#us-mark-strip')?.classList.toggle('hidden');
    });

    const slider = readerPanel.querySelector('#us-marks-slider');
    const marksVal = readerPanel.querySelector('#us-marks-val');
    slider?.addEventListener('input', () => {
      if (marksVal) marksVal.textContent = slider.value;
    });

    readerPanel.querySelectorAll('[data-us-qmark]').forEach((b) => {
      b.addEventListener('click', () => {
        const [out, mStr] = b.dataset.usQmark.split(':');
        if (slider) slider.value = mStr;
        if (marksVal) marksVal.textContent = mStr;
        doLogOutcome(out, Number(mStr));
      });
    });

    readerPanel.querySelector('#us-log-partial-btn')?.addEventListener('click', () => {
      doLogOutcome('partial', Number(slider?.value ?? Math.round((q.marks || 10) * 0.5)));
    });
    readerPanel.querySelector('#us-log-wrong-btn')?.addEventListener('click', () => {
      doLogOutcome('wrong', 0);
    });

    // Auto-save note
    let noteTimer = null;
    readerPanel.querySelector('#us-note-inp')?.addEventListener('input', (e) => {
      const val = e.target.value;
      clearTimeout(noteTimer);
      noteTimer = setTimeout(() => {
        api(`/api/questions/${encodeURIComponent(q.id)}/note`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ key_idea: val }),
        }).catch(() => {});
      }, 700);
    });

    const goToNeighbor = async (target) => {
      if (!target) return;
      activeQid = target.id;
      wsState.qid = activeQid;
      renderQuestionList();
      await renderActiveQuestion();
    };

    readerPanel.querySelector('#us-prev-q-btn')?.addEventListener('click', () => goToNeighbor(prevQ));
    readerPanel.querySelector('#us-next-q-btn')?.addEventListener('click', () => goToNeighbor(nextQ));

    // Wire Zen floating bar buttons
    const zPrev = canvasEl.querySelector('#us-zen-prev');
    const zNext = canvasEl.querySelector('#us-zen-next');
    const zDone = canvasEl.querySelector('#us-zen-done');
    const zExit = canvasEl.querySelector('#us-zen-exit');
    if (zPrev) { zPrev.disabled = !prevQ; zPrev.onclick = () => goToNeighbor(prevQ); }
    if (zNext) { zNext.disabled = !nextQ; zNext.onclick = () => goToNeighbor(nextQ); }
    if (zDone) { zDone.onclick = () => doLogOutcome('solved', q.marks || 10); }
    if (zExit) { zExit.onclick = toggleZen; }
  };

  currentItems = await loadQueueItems();
  if (!activeQid || !currentItems.some((x) => x.id === activeQid)) {
    const firstUnseen = currentItems.find((x) => getQuestionStatusForItem(x)?.outcome !== 'solved');
    activeQid = (firstUnseen || currentItems[0])?.id || activeQid || '';
    wsState.qid = activeQid;
  }

  renderBanner();
  renderQuestionList();
  await renderActiveQuestion();
}
