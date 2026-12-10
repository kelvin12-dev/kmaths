import {
  api,
  downloadBlobFile,
  escHtml,
  ICONS,
  mountTopicCombobox,
  navigate,
  renderMathIn,
  renderQuestionPreviewHtml,
  saveViewStates,
  state,
  toast,
  trackLabel,
} from '../app.js';
import { copyQuestionScreenshot } from '../screenshot_copy.js';

function cleanTbTitle(q) {
  const ex = q.exercise_name || '';
  const qn = q.question_number ? `Q${q.question_number}` : '';
  if (ex && qn) return `${ex} · ${qn}`;
  return String(q.title || '').replace(/^.*?—\s*/, '').replace(/\s*\((Green|Blue|Red|Purple)\)\s*$/i, '') || q.title;
}

function exSortKey(exName) {
  const s = String(exName || '').toUpperCase();
  const m = /^(EXERCISE|MIXED PRACTICE)\s+(\d+)([A-Z]?)/.exec(s);
  if (m) return [0, Number(m[2]), m[1] === 'MIXED PRACTICE' ? 1 : 0, m[3] || '', s];
  const mc = /^CROSS-TOPIC REVIEW EXERCISE\s+(\d+)/.exec(s);
  if (mc) return [1, Number(mc[1]), 0, '', s];
  return [2, 0, 0, '', s];
}

function compareExerciseNames(a, b) {
  const ka = exSortKey(a);
  const kb = exSortKey(b);
  for (let i = 0; i < 4; i++) {
    if (ka[i] < kb[i]) return -1;
    if (ka[i] > kb[i]) return 1;
  }
  return String(ka[4]).localeCompare(String(kb[4]));
}

export async function renderTextbooksView(container, params = {}) {
  const res = await api('/api/textbooks');
  const books = res.books || [];
  const bookTitleById = new Map(books.map((b) => [b.id, b.title]));
  const allItems = (res.items || []).filter((q) => q.badge_color && q.badge_color !== 'black');
  const itemMap = new Map(allItems.map((q) => [q.id, q]));

  if (!state.textbooksState) {
    state.textbooksState = {
      bookId: '',
      topicFilter: '',
      exerciseName: '',
      colorFilter: '',
      searchQ: '',
      pageLimit: 80,
      selectedIds: new Set(),
    };
  }
  const st = state.textbooksState;
  if (!(st.selectedIds instanceof Set)) {
    st.selectedIds = new Set(Array.isArray(st.selectedIds) ? st.selectedIds : []);
  }
  if (params.bookId !== undefined) st.bookId = params.bookId;
  if (params.topic !== undefined) st.topicFilter = params.topic;

  let bookId = st.bookId || '';
  let topicFilter = st.topicFilter || '';
  let exerciseName = st.exerciseName || '';
  let colorFilter = st.colorFilter || '';
  let searchQ = st.searchQ || '';
  let pageLimit = st.pageLimit || 80;
  const selectedIds = st.selectedIds;

  const syncSaved = () => {
    st.bookId = bookId;
    st.topicFilter = topicFilter;
    st.exerciseName = exerciseName;
    st.colorFilter = colorFilter;
    st.searchQ = searchQ;
    st.pageLimit = pageLimit;
    saveViewStates();
  };

  const colorBadgeClass = (c) => ({ green: 'tb-green', blue: 'tb-blue', red: 'tb-red', purple: 'tb-purple' }[c] || 'blue');

  container.innerHTML = `
    <div class="card mb-2">
      <div class="flex items-center justify-between wrap gap-2">
        <div>
          <div style="font-weight:600;font-size:15.5px;">Further Maths &amp; A-Level Maths Textbooks</div>
          <div class="section-sub">Curated Green, Blue, Red &amp; Purple exercises across all 4 AQA textbooks — filter by textbook, topic, chapter, or exercise.</div>
        </div>
        <div class="flex gap-2 wrap">
          <button class="btn-primary btn-sm" id="tb-pdf-btn" disabled>Generate Worksheet PDF (0)</button>
        </div>
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:8px;margin-top:12px;">
        <input type="search" id="tb-q" value="${escHtml(searchQ)}" placeholder="Search topic (e.g. Matrices, Integration), chapter, exercise (3B) or question..." />
        <select id="tb-book">
          <option value="">All 4 Textbooks (${allItems.length})</option>
          ${books.map((b) => `<option value="${escHtml(b.id)}" ${bookId === b.id ? 'selected' : ''}>${escHtml(b.title)} (${b.count})</option>`).join('')}
        </select>
        <div id="tb-topic-wrap"></div>
        <select id="tb-ex">
          <option value="">All Exercises</option>
        </select>
      </div>

      <div class="flex items-center justify-between wrap gap-2 mt-2">
        <div class="tabs" id="tb-color-tabs">
          <button class="tab-btn ${colorFilter === '' ? 'active' : ''}" data-tb-col="">All Levels</button>
          <button class="tab-btn ${colorFilter === 'green' ? 'active' : ''}" data-tb-col="green"><span class="color-dot dot-green"></span> Green</button>
          <button class="tab-btn ${colorFilter === 'blue' ? 'active' : ''}" data-tb-col="blue"><span class="color-dot dot-blue"></span> Blue</button>
          <button class="tab-btn ${colorFilter === 'red' ? 'active' : ''}" data-tb-col="red"><span class="color-dot dot-red"></span> Red</button>
          <button class="tab-btn ${colorFilter === 'purple' ? 'active' : ''}" data-tb-col="purple"><span class="color-dot dot-purple"></span> Purple</button>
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
  const countLbl = container.querySelector('#tb-count-lbl');
  const resultsWrap = container.querySelector('#tb-results-wrap');

  const syncTopicCombo = () => {
    const base = allItems.filter((q) => !bookId || q.book_id === bookId);
    const counts = new Map();
    const meta = new Map();
    for (const q of base) {
      if (!q.topic) continue;
      counts.set(q.topic, (counts.get(q.topic) || 0) + 1);
      if (!meta.has(q.topic)) {
        meta.set(q.topic, {
          id: q.topic,
          rawName: q.topic_info?.name || q.topic,
          trackName: q.module || trackLabel(q.track),
        });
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
    const base = allItems.filter((q) => (!bookId || q.book_id === bookId) && (!topicFilter || q.topic === topicFilter));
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
      const na = /^Ch\s+(\d+)/i.exec(a);
      const nb = /^Ch\s+(\d+)/i.exec(b);
      if (na && nb) return Number(na[1]) - Number(nb[1]);
      if (na) return -1;
      if (nb) return 1;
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
      if (topicFilter && q.topic !== topicFilter) return false;
      if (exerciseName && q.exercise_name !== exerciseName) return false;
      if (colorFilter && q.badge_color !== colorFilter) return false;
      if (ql) {
        const bookLbl = bookTitleById.get(q.book_id) || '';
        const tName = q.topic_info?.name || '';
        const hay = `${q.title || ''} ${q.chapter_title || ''} ${q.exercise_name || ''} ${tName} ${q.module || ''} ${bookLbl} ${q.plain_text || ''} ${q.badge_color || ''}`.toLowerCase();
        if (!hay.includes(ql)) return false;
      }
      return true;
    });

    const shown = filtered.slice(0, pageLimit);
    countLbl.textContent = `${filtered.length} matching questions${filtered.length > shown.length ? ` (showing ${shown.length})` : ''}`;
    syncSelectionBar();

    if (!filtered.length) {
      resultsWrap.innerHTML = '<div class="card"><div style="font-weight:600;">No matching textbook questions</div></div>';
      return;
    }

    resultsWrap.innerHTML = `
      <div class="grid-2">
        ${shown.map((q) => {
          const checked = selectedIds.has(q.id);
          const bookLbl = bookTitleById.get(q.book_id) || '';
          const topicLbl = q.topic_info?.name || '';
          const subLine = [bookLbl, q.chapter_title].filter(Boolean).join(' · ');
          return `
            <div class="card card-hover" data-open-qid="${escHtml(q.id)}">
              <div class="flex items-center justify-between gap-2">
                <label class="flex items-center gap-2" style="font-size:12px;font-weight:600;cursor:pointer;" data-stop="1">
                  <input type="checkbox" data-tb-sel="${escHtml(q.id)}" ${checked ? 'checked' : ''} />
                  <span>Select</span>
                </label>
                <div class="badge-row">
                  <span class="badge ${colorBadgeClass(q.badge_color)}">${escHtml((q.badge_color || '').toUpperCase())}</span>
                  ${topicLbl ? `<span class="badge">${escHtml(topicLbl)}</span>` : `<span class="badge blue">${escHtml(trackLabel(q.track))}</span>`}
                  ${q.solution_images?.length ? '<span class="badge ok">Worked Sol</span>' : ''}
                </div>
              </div>
              <div class="mt-2 flex items-center justify-between gap-2">
                <div style="font-weight:600;font-size:14.5px;">${escHtml(cleanTbTitle(q))}</div>
                <div class="flex gap-1" style="flex-shrink:0;" data-stop="1">
                  <button class="btn-ghost btn-sm" data-copy-mode="image" data-copy-qid="${escHtml(q.id)}" title="Copy Original Textbook Scan PNG">${ICONS.copy} Copy</button>
                  ${q.latex_question ? `<button class="btn-ghost btn-sm" data-copy-mode="modern_latex" data-copy-qid="${escHtml(q.id)}" title="Copy Modern Font PNG">${ICONS.scan} Text</button>` : ''}
                </div>
              </div>
              ${subLine ? `<div class="muted mt-1" style="font-size:12px;">${escHtml(subLine)}</div>` : ''}
              ${renderQuestionPreviewHtml(q)}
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

  pdfBtn.addEventListener('click', async () => {
    const qids = Array.from(selectedIds);
    if (!qids.length) { toast('Select at least one question first.'); return; }
    pdfBtn.disabled = true;
    pdfBtn.textContent = 'Generating PDF...';
    try {
      const resPdf = await fetch('/api/pdf/worksheet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question_ids: qids,
          title: 'kmaths Textbook Practice Set',
          board: 'AQA',
          include_solutions: true,
          working_space: true,
        }),
      });
      if (!resPdf.ok) throw new Error(`HTTP ${resPdf.status}`);
      const blob = await resPdf.blob();
      downloadBlobFile(blob, 'kmaths_textbook_worksheet.pdf');
      toast('Textbook PDF downloaded.');
    } catch (err) {
      toast(`Could not build PDF: ${err.message}`);
    } finally {
      pdfBtn.disabled = selectedIds.size === 0;
      pdfBtn.textContent = `Generate Worksheet PDF (${selectedIds.size})`;
    }
  });

  syncTopicCombo();
  syncExerciseOptions();
  renderResults();
}
