import {
  api,
  downloadBlobFile,
  escHtml,
  ICONS,
  mountTopicCombobox,
  navigate,
  openImageLightbox,
  openPdfExportModal,
  renderMathIn,
  renderQuestionPreviewHtml,
  resolveScanUrl,
  saveViewStates,
  state,
  toast,
  trackLabel,
} from '../app.js?v=20270101133342';
import { copyImageUrlScreenshot, copyQuestionScreenshot } from '../screenshot_copy.js?v=20270101133342';

function cleanTbTitle(q) {
  const ex = q.exercise_name || '';
  const qn = q.question_number ? `Q${q.question_number}` : '';
  if (ex && qn) return `${ex} · ${qn}`;
  return String(q.title || '').replace(/^.*?—\s*/, '').replace(/\s*\((Green|Blue|Red|Purple)\)\s*$/i, '') || q.title;
}

function exSortKey(exName) {
  const s = String(exName || '').toUpperCase().replace(/\s+/g, ' ').trim();
  const m = /^(EXERCISE|MIXED PRACTICE)\s+(\d+)([A-Z]?)$/.exec(s);
  if (m) return [0, Number(m[2]), m[1] === 'MIXED PRACTICE' ? 1 : 0, m[3] || '', s];
  const mc = /^CROSS-TOPIC REVIEW(?: EXERCISE)?\s+(\d+)$/.exec(s);
  if (mc) return [1, Number(mc[1]), 0, '', s];
  return [2, 999, 0, '', s];
}

function compareSortTuples(ka, kb) {
  for (let i = 0; i < 4; i++) {
    if (ka[i] < kb[i]) return -1;
    if (ka[i] > kb[i]) return 1;
  }
  return String(ka[4]).localeCompare(String(kb[4]));
}

function compareExerciseNames(a, b) {
  return compareSortTuples(exSortKey(a), exSortKey(b));
}

const TB_BOOK_RANK = {
  fm_book1: 0,
  fm_book2: 1,
  further_stats: 2,
  y13_maths: 3,
  y12_maths: 4,
};

export async function renderTextbooksView(container, params = {}) {
  const res = await api('/api/textbooks');
  const books = res.books || [];
  const exercisesMeta = res.exercises || [];
  const topicPdfsByTopic = res.topic_pdfs_by_topic || {};
  const bookTitleById = new Map(books.map((b) => [b.id, b.title]));
  const allItems = (res.items || []).filter((q) => q.badge_color && q.badge_color !== 'black');
  const itemMap = new Map(allItems.map((q) => [q.id, q]));
  const spoilerSafe = state.bootstrap?.settings?.spoiler_safe === 'true';

  if (!state.textbooksState) {
    state.textbooksState = {
      bookId: '',
      topicFilter: '',
      exerciseName: '',
      colorFilter: '',
      searchQ: '',
      pageLimit: 80,
      showExamples: false,
      viewMode: 'image',
      originalScanDefaultV3: true,
      selectedIds: new Set(),
    };
  }
  const st = state.textbooksState;
  if (!st.originalScanDefaultV3) {
    st.viewMode = 'image';
    st.originalScanDefaultV3 = true;
  }
  if (!(st.selectedIds instanceof Set)) {
    st.selectedIds = new Set(Array.isArray(st.selectedIds) ? st.selectedIds : []);
  }
  if (params.bookId !== undefined) st.bookId = params.bookId;
  if (params.topic !== undefined) st.topicFilter = params.topic;
  if (params.exerciseName !== undefined) st.exerciseName = params.exerciseName;

  let bookId = st.bookId || '';
  let topicFilter = st.topicFilter || '';
  let exerciseName = st.exerciseName || '';
  let colorFilter = st.colorFilter || '';
  let searchQ = st.searchQ || '';
  let pageLimit = st.pageLimit || 80;
  let showExamples = Boolean(st.showExamples);
  let viewMode = st.viewMode === 'image' ? 'image' : 'modern_latex';
  const selectedIds = st.selectedIds;

  const syncSaved = () => {
    st.bookId = bookId;
    st.topicFilter = topicFilter;
    st.exerciseName = exerciseName;
    st.colorFilter = colorFilter;
    st.searchQ = searchQ;
    st.pageLimit = pageLimit;
    st.showExamples = showExamples;
    st.viewMode = viewMode;
    saveViewStates();
  };

  const colorBadgeClass = (c) => ({ green: 'tb-green', blue: 'tb-blue', red: 'tb-red', purple: 'tb-purple' }[c] || 'blue');

  container.innerHTML = `
    <div class="card mb-2">
      <div class="flex items-center justify-between wrap gap-2">
        <div>
          <div style="font-weight:600;font-size:15.5px;">Further Maths &amp; A-Level Maths Textbooks</div>
          <div class="section-sub">Curated Green, Blue, Red &amp; Purple exercises across all ${books.length} AQA textbooks — filter by textbook, topic, chapter, or exercise.</div>
        </div>
        <div class="flex gap-2 wrap">
          <button type="button" class="btn btn-sm" id="tb-select-all-btn">Select All</button>
          <button type="button" class="btn-ghost btn-sm" id="tb-clear-sel-btn">Clear</button>
          <button class="btn-primary btn-sm" id="tb-pdf-btn" disabled>Generate Worksheet PDF (0)</button>
        </div>
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:8px;margin-top:12px;">
        <input type="search" id="tb-q" value="${escHtml(searchQ)}" placeholder="Search topic (e.g. Matrices, Integration), chapter, exercise (3B) or question..." />
        <select id="tb-book">
          <option value="">All ${books.length} Textbooks (${allItems.length})</option>
          ${books.map((b) => `<option value="${escHtml(b.id)}" ${bookId === b.id ? 'selected' : ''}>${escHtml(b.title)} (${b.count})</option>`).join('')}
        </select>
        <div id="tb-topic-wrap"></div>
        <select id="tb-ex">
          <option value="">All Exercises</option>
        </select>
      </div>

      <div class="flex items-center justify-between wrap gap-2 mt-2">
        <div class="flex items-center gap-2 wrap">
          <div class="tabs" id="tb-color-tabs">
            <button class="tab-btn ${colorFilter === '' ? 'active' : ''}" data-tb-col="">All Levels</button>
            <button class="tab-btn ${colorFilter === 'green' ? 'active' : ''}" data-tb-col="green"><span class="color-dot dot-green"></span> Green</button>
            <button class="tab-btn ${colorFilter === 'blue' ? 'active' : ''}" data-tb-col="blue"><span class="color-dot dot-blue"></span> Blue</button>
            <button class="tab-btn ${colorFilter === 'red' ? 'active' : ''}" data-tb-col="red"><span class="color-dot dot-red"></span> Red</button>
            <button class="tab-btn ${colorFilter === 'purple' ? 'active' : ''}" data-tb-col="purple"><span class="color-dot dot-purple"></span> Purple</button>
          </div>
          <div class="tabs" id="tb-view-tabs" title="Switch textbook card previews between Original Scans and Typeset Font">
            <button class="tab-btn ${viewMode === 'image' ? 'active' : ''}" data-tb-view="image">Original Scans</button>
            <button class="tab-btn ${viewMode === 'modern_latex' ? 'active' : ''}" data-tb-view="modern_latex">Typeset Font</button>
          </div>
        </div>
        <span class="muted" id="tb-count-lbl" style="font-size:12.5px;"></span>
      </div>
    </div>
    <div id="tb-results-wrap"></div>
  `;

  const qInp = container.querySelector('#tb-q');
  const bookSel = container.querySelector('#tb-book');
  const topicWrap = container.querySelector('#tb-topic-wrap');
  const exSel = container.querySelector('#tb-ex');
  const pdfBtn = container.querySelector('#tb-pdf-btn');
  const selectAllBtn = container.querySelector('#tb-select-all-btn');
  const clearSelBtn = container.querySelector('#tb-clear-sel-btn');
  const countLbl = container.querySelector('#tb-count-lbl');
  const resultsWrap = container.querySelector('#tb-results-wrap');
  let lastFiltered = [];

  const syncTopicCombo = () => {
    const base = allItems.filter((q) => !bookId || q.book_id === bookId);
    const counts = new Map();
    const meta = new Map();
    const topicNameById = new Map();
    for (const trk of Object.values(state.bootstrap?.tracks || {})) {
      for (const tp of (trk.topics || [])) {
        if (tp?.id) topicNameById.set(tp.id, tp);
      }
    }
    for (const q of base) {
      if (!q.topic) continue;
      const seenT = new Set([q.topic]);
      for (const stId of (q.secondary_topics || [])) {
        if (!stId) continue;
        const stMeta = topicNameById.get(stId);
        if (!stMeta || !q.module || stMeta.module === q.module) seenT.add(stId);
      }
      for (const tid of seenT) {
        counts.set(tid, (counts.get(tid) || 0) + 1);
        if (!meta.has(tid)) {
          const tInfo = tid === q.topic ? q.topic_info : topicNameById.get(tid);
          meta.set(tid, {
            id: tid,
            rawName: tInfo?.name || tid,
            trackName: tInfo?.module || q.module || trackLabel(q.track),
          });
        }
      }
    }
    if (topicFilter && !counts.has(topicFilter)) topicFilter = '';
    const topics = Array.from(meta.values())
      .sort((a, b) => a.trackName.localeCompare(b.trackName) || a.rawName.localeCompare(b.rawName))
      .map((t) => ({ id: t.id, name: `${t.rawName} (${counts.get(t.id)})`, trackName: t.trackName }));

    mountTopicCombobox(topicWrap, {
      topics,
      value: topicFilter,
      placeholder: 'All Topics — type to search topic...',
      showTrackPrefix: !bookId || topics.some((t) => t.trackName !== topics[0]?.trackName),
      onChange: (tid) => {
        topicFilter = tid;
        pageLimit = 80;
        syncSaved();
        syncTopicCombo();
        syncExerciseOptions();
        renderResults();
      },
    });
  };

  const syncExerciseOptions = () => {
    const base = allItems.filter((q) => (
      (!bookId || q.book_id === bookId)
      && (!topicFilter || q.topic === topicFilter || (q.secondary_topics || []).includes(topicFilter))
    ));
    const byChapter = new Map();
    const exSet = new Set();
    for (const q of base) {
      if (!q.exercise_name) continue;
      exSet.add(q.exercise_name);
      const chLbl = q.chapter_title || bookTitleById.get(q.book_id) || 'Other';
      if (!byChapter.has(chLbl)) byChapter.set(chLbl, new Set());
      byChapter.get(chLbl).add(q.exercise_name);
    }
    if (!exSet.has(exerciseName)) exerciseName = '';

    const chKeys = Array.from(byChapter.keys()).sort((a, b) => {
      const minA = Array.from(byChapter.get(a)).map(exSortKey).sort(compareSortTuples)[0] || [2, 999, 0, '', a];
      const minB = Array.from(byChapter.get(b)).map(exSortKey).sort(compareSortTuples)[0] || [2, 999, 0, '', b];
      const cmp = compareSortTuples(minA, minB);
      if (cmp !== 0) return cmp;
      const na = /^Ch\s+(\d+)/i.exec(a);
      const nb = /^Ch\s+(\d+)/i.exec(b);
      if (na && nb) return Number(na[1]) - Number(nb[1]);
      return a.localeCompare(b);
    });

    exSel.innerHTML = `<option value="">All Exercises (${exSet.size})</option>`
      + chKeys.map((chLbl) => {
        const exList = Array.from(byChapter.get(chLbl)).sort(compareExerciseNames);
        return `<optgroup label="${escHtml(chLbl)}">${exList.map((ex) => `<option value="${escHtml(ex)}" ${exerciseName === ex ? 'selected' : ''}>${escHtml(ex)}</option>`).join('')}</optgroup>`;
      }).join('');
    syncSaved();
  };

  const syncSelectionBar = () => {
    pdfBtn.textContent = `Generate Worksheet PDF (${selectedIds.size})`;
    pdfBtn.disabled = selectedIds.size === 0;
    let bar = container.querySelector('#tb-float-bar');
    if (selectedIds.size > 0) {
      if (!bar) {
        bar = document.createElement('div');
        bar.id = 'tb-float-bar';
        bar.className = 'floating-selection-bar';
        container.appendChild(bar);
      }
      bar.innerHTML = `
        <span style="font-weight:600;">${selectedIds.size} selected</span>
        <button type="button" class="btn-ghost btn-sm" id="tb-float-clear">Clear</button>
        <button type="button" class="btn btn-sm" id="tb-float-online">Practice Online</button>
        <button type="button" class="btn-primary btn-sm" id="tb-float-pdf">Download PDF</button>
      `;
      bar.querySelector('#tb-float-clear')?.addEventListener('click', () => {
        selectedIds.clear();
        syncSaved();
        resultsWrap.querySelectorAll('[data-tb-sel]').forEach((cb) => { cb.checked = false; });
        syncSelectionBar();
      });
      bar.querySelector('#tb-float-online')?.addEventListener('click', () => {
        syncSaved();
        navigate('timed_exam', {
          questionIds: Array.from(selectedIds),
          title: 'Textbook Practice Set',
          subtitle: 'Further Maths & A-Level Textbook Selection',
          paperType: 'alevel_fm',
          untimed: true,
        });
      });
      bar.querySelector('#tb-float-pdf')?.addEventListener('click', () => pdfBtn.click());
    } else if (bar) {
      bar.remove();
    }
  };

  const renderResults = () => {
    const ql = searchQ.trim().toLowerCase();
    const filtered = allItems.filter((q) => {
      if (bookId && q.book_id !== bookId) return false;
      if (topicFilter && q.topic !== topicFilter && !(q.secondary_topics || []).includes(topicFilter)) return false;
      if (exerciseName && q.exercise_name !== exerciseName) return false;
      if (colorFilter && q.badge_color !== colorFilter) return false;
      if (ql) {
        const bookLbl = bookTitleById.get(q.book_id) || '';
        const tName = q.topic_info?.name || '';
        const hay = `${q.title || ''} ${q.chapter_title || ''} ${q.exercise_name || ''} ${tName} ${q.module || ''} ${bookLbl} ${q.plain_text || ''} ${q.badge_color || ''}`.toLowerCase();
        if (!hay.includes(ql)) return false;
      }
      return true;
    }).sort((a, b) => {
      const brA = TB_BOOK_RANK[a.book_id] ?? 9;
      const brB = TB_BOOK_RANK[b.book_id] ?? 9;
      if (brA !== brB) return brA - brB;
      const ec = compareExerciseNames(a.exercise_name, b.exercise_name);
      if (ec !== 0) return ec;
      return Number(a.question_number || 0) - Number(b.question_number || 0);
    });

    const shown = filtered.slice(0, pageLimit);
    lastFiltered = filtered;
    countLbl.textContent = `${filtered.length} matching questions${filtered.length > shown.length ? ` (showing ${shown.length})` : ''}`;
    syncSelectionBar();

    if (!filtered.length) {
      resultsWrap.innerHTML = '<div class="card"><div style="font-weight:600;">No matching textbook questions</div></div>';
      return;
    }

    // Matching Topic Textbook PDFs + Active Exercise Worked Examples
    const seenPdf = new Set();
    const relevantPdfs = [];
    const addPdfRef = (label, pdfRel, sub = '') => {
      if (!pdfRel || seenPdf.has(pdfRel)) return;
      seenPdf.add(pdfRel);
      relevantPdfs.push({ label, pdfRel, sub });
    };
    if (topicFilter && topicPdfsByTopic[topicFilter]) {
      for (const p of topicPdfsByTopic[topicFilter]) {
        addPdfRef(p.chapter_title, p.pdf_rel, p.book_title);
      }
    }
    for (const q of filtered) {
      if (q.chapter_pdf) addPdfRef(q.chapter_title || q.exercise_name, q.chapter_pdf, bookTitleById.get(q.book_id) || '');
      if (relevantPdfs.length >= (topicFilter || exerciseName ? 10 : 18)) break;
    }

    const activeExamples = [];
    const seenWeImg = new Set();
    if (exerciseName || topicFilter || filtered.length <= 36) {
      for (const exMeta of exercisesMeta) {
        if (bookId && exMeta.book_id !== bookId) continue;
        if (topicFilter && exMeta.topic !== topicFilter) continue;
        if (exerciseName && exMeta.exercise_name !== exerciseName) continue;
        for (const we of (exMeta.worked_examples || [])) {
          if (we.image && !seenWeImg.has(we.image)) {
            seenWeImg.add(we.image);
            activeExamples.push({ ...we, exName: exMeta.exercise_name });
          }
        }
        if (activeExamples.length >= 16) break;
      }
    }

    const topicPdfsHtml = relevantPdfs.length ? `
      <div class="card mb-2" style="padding:12px 16px;">
        <div class="flex items-center justify-between wrap gap-2">
          <div style="font-weight:600;font-size:13.5px;">${ICONS.book} Topic Textbook Section PDFs (${relevantPdfs.length}${relevantPdfs.length >= 18 ? '+' : ''})</div>
          ${(!topicFilter && !exerciseName && !bookId) ? '<span class="muted" style="font-size:12px;">Pick a Book, Topic or Exercise to narrow exact textbook chapters</span>' : ''}
        </div>
        <div class="flex gap-2 wrap mt-2">
          ${relevantPdfs.map((tp) => `
            <a class="btn btn-sm" href="${escHtml(resolveScanUrl(tp.pdfRel))}" target="_blank" title="${escHtml(tp.sub)}">${ICONS.pdf} ${escHtml(tp.label)} ↗</a>
          `).join('')}
        </div>
      </div>
    ` : '';

    const examplesPanelHtml = ((exerciseName || activeExamples.length) && activeExamples.length) ? `
      <div class="card mb-2" style="padding:14px 16px;border-left:4px solid var(--ok);">
        <div class="flex items-center justify-between wrap gap-2">
          <div>
            <div style="font-weight:600;font-size:14px;">${ICONS.book} Worked Examples${exerciseName ? ` for ${escHtml(exerciseName)}` : ''} (${activeExamples.length})</div>
            <div class="muted" style="font-size:12px;">Click <strong>Copy Question</strong> to copy just the example prompt without the solution attached.</div>
          </div>
          <button type="button" class="btn btn-sm" id="tb-toggle-examples-btn">${showExamples ? 'Hide Worked Examples' : `Show Worked Examples (${activeExamples.length})`}</button>
        </div>
        <div id="tb-examples-panel" class="mt-2 ${showExamples ? '' : 'hidden'}">
          <div style="display:flex;flex-direction:column;gap:12px;">
            ${activeExamples.map((we) => `
              <div class="card" style="padding:12px;background:var(--surface-subtle);">
                <div class="flex items-center justify-between wrap gap-2" style="margin-bottom:6px;">
                  <div style="font-weight:600;font-size:13px;">${escHtml(we.title || 'Worked Example')}${!exerciseName && we.exName ? ` <span class="muted" style="font-weight:400;">(${escHtml(we.exName)})</span>` : ''}</div>
                  <div class="flex gap-1 wrap">
                    <button type="button" class="btn btn-sm" data-copy-we-q="${escHtml(we.question_image || we.image)}" data-we-title="${escHtml(we.title || 'Worked Example')}">${ICONS.copy} Copy Question</button>
                    <button type="button" class="btn-ghost btn-sm" data-copy-we-full="${escHtml(we.image)}" data-we-title="${escHtml(we.title || 'Worked Example')}">Copy w/ Solution</button>
                  </div>
                </div>
                <div class="question-canvas" style="display:flex;flex-direction:column;gap:8px;">
                  <img src="${escHtml(resolveScanUrl(we.image))}" class="question-crop-img tb-ex-img" alt="${escHtml(we.title || 'Worked Example')}" />
                </div>
              </div>
            `).join('')}
          </div>
        </div>
      </div>
    ` : '';

    resultsWrap.innerHTML = `
      ${topicPdfsHtml}
      ${examplesPanelHtml}
      <div class="grid-2">
        ${shown.map((q) => {
          const checked = selectedIds.has(q.id);
          const bookLbl = bookTitleById.get(q.book_id) || '';
          const topicLbl = q.topic_info?.name || '';
          const subLine = [bookLbl, q.chapter_title].filter(Boolean).join(' · ');
          const weCount = (q.worked_examples || []).length;
          return `
            <div class="card card-hover" data-open-qid="${escHtml(q.id)}">
              <div class="flex items-center justify-between gap-2">
                <label class="flex items-center gap-2" style="font-size:12px;font-weight:600;cursor:pointer;" data-stop="1">
                  <input type="checkbox" data-tb-sel="${escHtml(q.id)}" ${checked ? 'checked' : ''} />
                  <span>Select</span>
                </label>
                <div class="badge-row">
                  <span class="badge ${colorBadgeClass(q.badge_color)}">${escHtml((q.badge_color || '').toUpperCase())}</span>
                  ${spoilerSafe ? '' : (topicLbl ? `<span class="badge">${escHtml(topicLbl)}</span>` : `<span class="badge blue">${escHtml(trackLabel(q.track))}</span>`)}
                  ${weCount > 0 ? `<span class="badge">${weCount} Ex</span>` : ''}
                  ${q.solution_images?.length ? '<span class="badge ok">Worked Sol</span>' : ''}
                </div>
              </div>
              <div class="mt-2 flex items-center justify-between gap-2">
                <div style="font-weight:600;font-size:14.5px;">${escHtml(cleanTbTitle(q))}</div>
                <div class="flex gap-1" style="flex-shrink:0;" data-stop="1">
                  ${q.chapter_pdf ? `<a class="btn-ghost btn-sm" href="${escHtml(resolveScanUrl(q.chapter_pdf))}" target="_blank" title="Open Topic Textbook PDF">${ICONS.book}</a>` : ''}
                  <button class="btn-ghost btn-sm" data-copy-mode="image" data-copy-qid="${escHtml(q.id)}" title="Copy Original Textbook Scan PNG">${ICONS.copy} Copy</button>
                  ${q.latex_question ? `<button class="btn-ghost btn-sm" data-copy-mode="modern_latex" data-copy-qid="${escHtml(q.id)}" title="Copy Typeset Font PNG">${ICONS.scan} Modern</button>` : ''}
                </div>
              </div>
              ${subLine ? `<div class="muted mt-1" style="font-size:12px;">${escHtml(spoilerSafe ? bookLbl : subLine)}</div>` : ''}
              ${renderQuestionPreviewHtml(q, viewMode)}
            </div>
          `;
        }).join('')}
      </div>
      ${filtered.length > shown.length ? `
        <div class="mt-3" style="text-align:center;">
          <button type="button" class="btn" id="tb-load-more-btn">Show More Questions (${filtered.length - shown.length} remaining)</button>
        </div>
      ` : ''}
    `;

    renderMathIn(resultsWrap);
    resultsWrap.querySelector('#tb-toggle-examples-btn')?.addEventListener('click', (e) => {
      showExamples = !showExamples;
      syncSaved();
      const panel = resultsWrap.querySelector('#tb-examples-panel');
      if (panel) panel.classList.toggle('hidden', !showExamples);
      e.currentTarget.textContent = showExamples ? 'Hide Worked Examples' : `Show Worked Examples (${activeExamples.length})`;
    });
    resultsWrap.querySelectorAll('.tb-ex-img').forEach((im) => {
      im.addEventListener('click', (e) => {
        e.stopPropagation();
        openImageLightbox(im.src, im.alt || 'Worked Example');
      });
    });
    resultsWrap.querySelectorAll('[data-copy-we-q]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        copyImageUrlScreenshot(btn.dataset.copyWeQ, `${btn.dataset.weTitle || 'Worked Example'} (Question)`);
      });
    });
    resultsWrap.querySelectorAll('[data-copy-we-full]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        copyImageUrlScreenshot(btn.dataset.copyWeFull, `${btn.dataset.weTitle || 'Worked Example'} (Full)`);
      });
    });
    resultsWrap.querySelectorAll('[data-stop], [data-tb-sel]').forEach((el) => {
      el.addEventListener('click', (e) => e.stopPropagation());
    });
    resultsWrap.querySelectorAll('[data-tb-sel]').forEach((cb) => {
      cb.addEventListener('change', (e) => {
        if (e.target.checked) selectedIds.add(cb.dataset.tbSel);
        else selectedIds.delete(cb.dataset.tbSel);
        syncSaved();
        syncSelectionBar();
      });
    });
    resultsWrap.querySelectorAll('[data-copy-qid]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const q = itemMap.get(btn.dataset.copyQid);
        copyQuestionScreenshot(q, { mode: btn.dataset.copyMode, label: btn.dataset.copyMode === 'image' ? 'Textbook Scan' : 'Modern Font' });
      });
    });
    resultsWrap.querySelectorAll('[data-open-qid]').forEach((card) => {
      card.addEventListener('click', () => {
        syncSaved();
        navigate('solve', { qid: card.dataset.openQid, sourceMode: 'textbook' });
      });
    });
    resultsWrap.querySelector('#tb-load-more-btn')?.addEventListener('click', () => {
      pageLimit += 80;
      syncSaved();
      renderResults();
    });
  };

  bookSel.addEventListener('change', () => {
    bookId = bookSel.value;
    pageLimit = 80;
    syncSaved();
    syncTopicCombo();
    syncExerciseOptions();
    renderResults();
  });
  exSel.addEventListener('change', () => {
    exerciseName = exSel.value;
    pageLimit = 80;
    syncSaved();
    renderResults();
  });
  container.querySelectorAll('[data-tb-col]').forEach((btn) => {
    btn.addEventListener('click', () => {
      colorFilter = btn.dataset.tbCol;
      pageLimit = 80;
      syncSaved();
      container.querySelectorAll('[data-tb-col]').forEach((b) => b.classList.toggle('active', b === btn));
      renderResults();
    });
  });
  container.querySelectorAll('[data-tb-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      viewMode = btn.dataset.tbView === 'modern_latex' ? 'modern_latex' : 'image';
      syncSaved();
      container.querySelectorAll('[data-tb-view]').forEach((b) => b.classList.toggle('active', b === btn));
      renderResults();
    });
  });

  let deb;
  qInp.addEventListener('input', () => {
    clearTimeout(deb);
    deb = setTimeout(() => {
      searchQ = qInp.value;
      pageLimit = 80;
      syncSaved();
      renderResults();
    }, 180);
  });

  selectAllBtn?.addEventListener('click', () => {
    const cap = 250;
    const toAdd = lastFiltered.slice(0, cap);
    for (const q of toAdd) selectedIds.add(q.id);
    syncSaved();
    resultsWrap.querySelectorAll('[data-tb-sel]').forEach((cb) => {
      cb.checked = selectedIds.has(cb.dataset.tbSel);
    });
    syncSelectionBar();
    toast(lastFiltered.length > cap ? `Selected first ${cap} matching questions (narrow filter for fewer).` : `Selected all ${toAdd.length} matching questions.`);
  });
  clearSelBtn?.addEventListener('click', () => {
    selectedIds.clear();
    syncSaved();
    resultsWrap.querySelectorAll('[data-tb-sel]').forEach((cb) => { cb.checked = false; });
    syncSelectionBar();
  });

  pdfBtn.addEventListener('click', () => {
    const qids = Array.from(selectedIds);
    if (!qids.length) { toast('Select at least one question first.'); return; }
    const isY13 = bookId === 'y13_maths' || qids.every((id) => itemMap.get(id)?.track === 'alevel_maths');
    openPdfExportModal({
      title: exerciseName ? `AQA ${exerciseName} Practice` : 'kmaths Textbook Practice Set',
      subtitle: bookId ? (bookTitleById.get(bookId) || 'Textbook Selection') : 'AQA Textbook Practice',
      defaultFileName: exerciseName ? `textbook_${exerciseName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}` : 'kmaths_textbook_worksheet',
      defaultFormat: 'aqa',
      defaultSubject: isY13 ? 'MATHEMATICS' : 'FURTHER MATHEMATICS',
      defaultWorkingSpace: true,
      onDownload: async (opts) => {
        const resPdf = await fetch('/api/pdf/worksheet', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            question_ids: qids,
            title: opts.title,
            subtitle: opts.subtitle,
            board: 'AQA',
            paper_type: isY13 ? 'alevel_maths' : 'alevel_fm',
            pdf_format: opts.pdf_format,
            subject_heading: opts.subject_heading,
            pdf_filename: opts.pdf_filename,
            include_solutions: opts.include_solutions,
            working_space: opts.working_space,
          }),
        });
        if (!resPdf.ok) throw new Error(`HTTP ${resPdf.status}`);
        const blob = await resPdf.blob();
        downloadBlobFile(blob, `${opts.pdf_filename || 'kmaths_textbook_worksheet'}.pdf`);
        toast('Textbook PDF downloaded.');
      },
    });
  });

  syncTopicCombo();
  syncExerciseOptions();
  renderResults();
}
