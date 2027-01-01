import {
  api,
  closeModal,
  diffLabel,
  downloadBlobFile,
  escHtml,
  getCascadingOptions,
  getQuestionScans,
  ICONS,
  isBookmarked,
  mountTopicCombobox,
  navigate,
  openModal,
  openPdfExportModal,
  openQuestionInSolve,
  renderMathIn,
  renderQuestionPreviewHtml,
  renderStatusBadgeHtml,
  sanitizeCascadeState,
  state,
  toast,
  toggleBookmark,
  trackLabel,
} from '../app.js?v=20270101133621';
import { copyQuestionScreenshot } from '../screenshot_copy.js?v=20270101133621';

export async function renderExploreView(container, params = {}) {
  if (!state.exploreState) {
    state.exploreState = {
      filters: {
        track: '',
        board: '',
        module: '',
        topic: '',
        short_only: false,
        alevel_suitable: false,
        aqa_spec_cross: true,
        status: '',
        year_min: '',
        year_max: '',
        diff: '',
        sort: 'default',
        step_levels: [],
        q: '',
        page: 1,
      },
      wasSingleBoard: false,
      wasSingleModule: false,
      selectedIds: [],
    };
  }
  const exState = state.exploreState;
  const filters = exState.filters;
  if (params && (params.track !== undefined || params.board !== undefined || params.module !== undefined || params.topic !== undefined || params.diff !== undefined)) {
    if (params.track !== undefined) filters.track = params.track;
    if (params.board !== undefined) filters.board = params.board;
    if (params.module !== undefined) filters.module = params.module;
    if (params.topic !== undefined) filters.topic = params.topic;
    if (params.diff !== undefined) filters.diff = String(params.diff || '');
    filters.page = 1;
  }
  let wasSingleBoard = exState.wasSingleBoard;
  let wasSingleModule = exState.wasSingleModule;
  let spoilerSafe = state.bootstrap?.settings?.spoiler_safe === 'true';
  const selectedIds = new Set(exState.selectedIds || []);
  const syncSelected = () => {
    exState.selectedIds = Array.from(selectedIds);
  };

  const downloadPdf = async (qids, opts) => {
    const res = await fetch('/api/pdf/worksheet', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        question_ids: qids,
        title: opts.title,
        subtitle: opts.subtitle || 'Selected Practice Questions',
        pdf_format: opts.pdf_format || 'auto',
        subject_heading: opts.subject_heading || '',
        pdf_filename: opts.pdf_filename || '',
        include_solutions: Boolean(opts.include_solutions),
        working_space: Boolean(opts.working_space),
      }),
    });
    if (!res.ok) throw new Error('Failed to generate PDF');
    const blob = await res.blob();
    if (!blob || blob.size < 100) throw new Error('Generated PDF was empty');
    downloadBlobFile(blob, `${opts.pdf_filename || 'kmaths_worksheet'}.pdf`);
  };

  let lastRes = { total: 0, items: [], all_matching_ids: [] };

  const openPdfModal = (ids, defaultCount) => {
    const isFm = filters.track === 'alevel_fm';
    const isStep = ['step', 'aea', 'interview', 'actual_past_interviews', 'cambridge_ia'].includes(filters.track);
    openPdfExportModal({
      title: isFm ? 'Further Maths Worksheet' : (isStep ? 'STEP Practice Worksheet' : 'Custom Practice Worksheet'),
      subtitle: filters.topic ? `Topic Practice` : 'Selected Practice Questions',
      defaultFileName: isFm ? 'further_maths_worksheet' : (isStep ? 'step_worksheet' : 'kmaths_worksheet'),
      defaultFormat: isStep ? 'step_modern' : 'aqa',
      defaultSubject: isFm ? 'FURTHER MATHEMATICS' : 'MATHEMATICS',
      defaultWorkingSpace: !isStep,
      maxQuestions: defaultCount ? ids.length : 0,
      onSitOnline: (opts) => {
        const finalIds = opts.count ? ids.slice(0, opts.count) : ids;
        const rawTrack = filters.track === 'actual_past_interviews' ? 'interview' : (filters.track || 'worksheet');
        navigate('timed_exam', {
          questionIds: finalIds,
          title: opts.title,
          subtitle: 'Custom Online Practice Sheet',
          paperType: rawTrack,
          untimed: true,
        });
      },
      onDownload: async (opts) => {
        const finalIds = opts.count ? ids.slice(0, opts.count) : ids;
        await downloadPdf(finalIds, opts);
        toast('Worksheet PDF downloaded.');
      },
    });
  };

  let reqSeq = 0;
  const renderResultsOnly = async () => {
    const seq = ++reqSeq;
    lastRes = { total: 0, items: [], all_matching_ids: [] };
    const showAqaSpecOpt = (filters.track === 'alevel_fm' || filters.track === 'alevel_maths') && filters.board === 'AQA';
    const stepLvls = Array.isArray(filters.step_levels) ? filters.step_levels : [];
    const qs = new URLSearchParams({
      track: filters.track,
      board: filters.board,
      module: filters.module,
      topic: filters.topic,
      short_only: String(filters.short_only),
      alevel_suitable: String(filters.alevel_suitable),
      aqa_spec_cross: String(Boolean(showAqaSpecOpt && filters.aqa_spec_cross)),
      status: filters.status,
      diff_min: filters.diff ? String(filters.diff) : '1',
      diff_max: filters.diff ? String(filters.diff) : '5',
      sort: filters.sort || 'default',
      year_min: filters.year_min,
      year_max: filters.year_max,
      step_levels: (!filters.track || filters.track === 'step') ? stepLvls.join(',') : '',
      q: filters.q,
      page: String(filters.page),
      limit: '24',
    });
    const res = await api(`/api/questions?${qs.toString()}`);
    if (seq !== reqSeq) return;
    lastRes = res;

    const matchEl = container.querySelector('#exp-match-count');
    if (matchEl) matchEl.textContent = `${res.total} matching`;

    const wrap = container.querySelector('#explore-results-wrap');
    if (!wrap) return;

    const syncSelectionUi = () => {
      const topBtn = container.querySelector('#exp-gen-sel-btn');
      if (topBtn) {
        topBtn.disabled = selectedIds.size === 0;
        topBtn.textContent = `Generate PDF (${selectedIds.size})`;
      }
      let floatBar = container.querySelector('#exp-float-bar');
      if (selectedIds.size > 0) {
        if (!floatBar) {
          floatBar = document.createElement('div');
          floatBar.id = 'exp-float-bar';
          floatBar.className = 'floating-selection-bar';
          container.appendChild(floatBar);
        }
        floatBar.innerHTML = `
          <span style="font-weight:600;">${selectedIds.size} selected</span>
          <button type="button" class="btn-ghost btn-sm" id="exp-float-clear">Clear</button>
          <button type="button" class="btn btn-sm" id="exp-float-online">Sit Online</button>
          <button type="button" class="btn-primary btn-sm" id="exp-float-pdf">Generate PDF</button>
        `;
        floatBar.querySelector('#exp-float-clear')?.addEventListener('click', () => {
          selectedIds.clear();
          syncSelected();
          wrap.querySelectorAll('[data-sel-qid]').forEach((cb) => { cb.checked = false; });
          syncSelectionUi();
        });
        floatBar.querySelector('#exp-float-online')?.addEventListener('click', () => {
          const rawTrack = filters.track === 'actual_past_interviews' ? 'interview' : (filters.track || 'worksheet');
          navigate('timed_exam', {
            questionIds: Array.from(selectedIds),
            title: 'Selected Practice Questions',
            subtitle: 'Custom Online Practice Sheet',
            paperType: rawTrack,
            untimed: true,
          });
        });
        floatBar.querySelector('#exp-float-pdf')?.addEventListener('click', () => {
          openPdfModal(Array.from(selectedIds), false);
        });
      } else if (floatBar) {
        floatBar.remove();
      }
    };

    const pageQueueIds = (res.items || []).map((x) => x.id);
    wrap.innerHTML = `
      <div class="grid-2">
        ${res.items.map((q) => {
          const checked = selectedIds.has(q.id);
          const starred = isBookmarked(q.id);
          return `
            <div class="card card-hover q-perf-card" data-open-card="${escHtml(q.id)}">
              <div class="flex items-center justify-between gap-2">
                <label class="flex items-center gap-2" style="cursor:pointer;font-size:12px;font-weight:600;" data-stop="1">
                  <input type="checkbox" data-sel-qid="${escHtml(q.id)}" ${checked ? 'checked' : ''} />
                  <span>Select</span>
                </label>
                <div class="badge-row">
                  ${renderStatusBadgeHtml(q.id)}
                  <span class="badge blue">${escHtml(trackLabel(q.track))}</span>
                  ${spoilerSafe ? '' : `<span class="badge">${escHtml(diffLabel(q.difficulty))}</span>`}
                  <span class="badge">${q.marks}m · ~${q.est_minutes}m</span>
                  ${q.short_10_15_min ? '<span class="badge ok">10–15m</span>' : ''}
                </div>
              </div>
              <div class="mt-2" style="font-weight:600;cursor:pointer;" data-open-qid="${escHtml(q.id)}">${escHtml(q.title)}</div>
              <div class="muted mt-1" style="font-size:12px;">${spoilerSafe ? escHtml(q.board || '') : `${escHtml([q.topic_info?.name || q.topic, ...((q.secondary_topic_infos || []).map((x) => x.name))].filter(Boolean).join(' + '))} · ${escHtml(q.board || '')}`}</div>
              ${renderQuestionPreviewHtml(q)}
              <div class="mt-2 flex justify-between items-center gap-2">
                <span class="muted" style="font-size:11.5px;">${getQuestionScans(q).length ? 'Original Scan' : 'Typeset Font'}</span>
                <div class="flex items-center gap-1" data-stop="1">
                  <button type="button" class="star-btn ${starred ? 'starred' : ''}" data-exp-star="${escHtml(q.id)}" title="${starred ? 'Remove bookmark' : 'Bookmark question'}">${starred ? ICONS.starFilled : ICONS.star}</button>
                  <button class="btn-ghost btn-sm" data-exp-copy="${escHtml(q.id)}" title="Copy PNG screenshot">${ICONS.copy} Copy</button>
                  <button class="btn-ghost btn-sm" data-open-qid="${escHtml(q.id)}">Solve →</button>
                </div>
              </div>
            </div>
          `;
        }).join('')}
      </div>

      <div class="flex items-center justify-between mt-3">
        <button class="btn btn-sm" id="exp-prev" ${filters.page <= 1 ? 'disabled' : ''}>← Previous</button>
        <span class="muted" style="font-size:13px;">Page ${filters.page} of ${Math.max(1, Math.ceil(res.total / 24))}</span>
        <button class="btn btn-sm" id="exp-next" ${filters.page * 24 >= res.total ? 'disabled' : ''}>Next →</button>
      </div>
    `;

    renderMathIn(wrap);
    syncSelectionUi();

    wrap.querySelectorAll('[data-stop]').forEach((el) => el.addEventListener('click', (e) => e.stopPropagation()));
    wrap.querySelectorAll('[data-sel-qid]').forEach((cb) => {
      cb.addEventListener('change', () => {
        if (cb.checked) selectedIds.add(cb.dataset.selQid);
        else selectedIds.delete(cb.dataset.selQid);
        syncSelected();
        syncSelectionUi();
      });
    });

    wrap.querySelectorAll('[data-exp-star]').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const on = await toggleBookmark(btn.dataset.expStar);
        btn.classList.toggle('starred', on);
        btn.innerHTML = on ? ICONS.starFilled : ICONS.star;
      });
    });

    wrap.querySelectorAll('[data-exp-copy]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const item = res.items.find((x) => x.id === btn.dataset.expCopy);
        if (item) copyQuestionScreenshot(item, { mode: 'auto' });
      });
    });

    wrap.querySelectorAll('[data-open-qid], [data-open-card]').forEach((el) => {
      el.addEventListener('click', () => {
        const qid = el.dataset.openQid || el.dataset.openCard;
        if (qid) openQuestionInSolve(qid, { sourceMode: 'explore', queueIds: pageQueueIds });
      });
    });

    wrap.querySelector('#exp-prev')?.addEventListener('click', () => {
      if (filters.page > 1) { filters.page -= 1; renderResultsOnly(); }
    });
    wrap.querySelector('#exp-next')?.addEventListener('click', () => {
      if (filters.page * 24 < res.total) { filters.page += 1; renderResultsOnly(); }
    });
  };

  const renderPage = async () => {
    const cascade = sanitizeCascadeState(filters);
    wasSingleBoard = exState.wasSingleBoard = cascade.singleBoard;
    wasSingleModule = exState.wasSingleModule = cascade.singleModule;

    const showAqaSpecOpt = (filters.track === 'alevel_fm' || filters.track === 'alevel_maths') && filters.board === 'AQA';
    const showStepLevelBar = !filters.track || filters.track === 'step';
    const curStepLvls = Array.isArray(filters.step_levels) ? filters.step_levels : [];
    const yearsDesc = [];
    for (let y = 2026; y >= 1987; y -= 1) yearsDesc.push(String(y));
    const exactYearVal = (filters.year_min && filters.year_min === filters.year_max) ? String(filters.year_min) : '';

    const trackCounts = state.bootstrap?.counts_by_track || {};
    const trackOrder = [
      ['step', 'STEP (1987–2026)'],
      ['alevel_fm', 'A-Level Further Maths'],
      ['alevel_maths', 'A-Level Maths'],
      ['aea', 'AEA'],
      ['actual_past_interviews', 'Actual Past Interviews (Oxford & Cambridge)'],
      ['interview', 'Oxbridge & Interview Prep (All)'],
      ['cambridge_ia', 'Cambridge IA'],
    ].filter(([tid]) => tid === 'actual_past_interviews' ? (trackCounts.interview || 0) > 0 : (trackCounts[tid] || 0) > 0);

    container.innerHTML = `
      <div class="card mb-2">
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:8px;">
          <input type="search" id="exp-q" placeholder="Search keyword, code (7357), year..." value="${escHtml(filters.q)}" />
          <select id="exp-track">
            <option value="">All Tracks</option>
            ${trackOrder.map(([tid, tname]) => `<option value="${escHtml(tid)}" ${filters.track === tid ? 'selected' : ''}>${escHtml(tname)}</option>`).join('')}
          </select>
          <select id="exp-board" ${cascade.singleBoard ? 'disabled' : ''}>
            ${cascade.singleBoard ? '' : '<option value="">All Boards</option>'}
            ${cascade.boards.map((b) => `<option value="${escHtml(b)}" ${filters.board === b ? 'selected' : ''}>${escHtml(b)}</option>`).join('')}
          </select>
          <select id="exp-module" ${cascade.singleModule ? 'disabled' : ''}>
            ${cascade.singleModule ? '' : '<option value="">All Modules</option>'}
            ${cascade.modules.map((m) => `<option value="${escHtml(m)}" ${filters.module === m ? 'selected' : ''}>${escHtml(m)}</option>`).join('')}
          </select>
          <div id="exp-topic-wrap"></div>
        </div>
        <div class="flex items-center justify-between wrap gap-2 mt-2">
          <div class="flex items-center gap-3 wrap" style="font-size:13px;">
            <label><input type="checkbox" id="exp-short" ${filters.short_only ? 'checked' : ''} /> 10–15 min pace</label>
            <label><input type="checkbox" id="exp-al" ${filters.alevel_suitable ? 'checked' : ''} /> A-Level suitable</label>
            ${showAqaSpecOpt ? `<label title="Also pull questions from Edexcel, OCR, IAL &amp; suitable AEA that match the AQA specification"><input type="checkbox" id="exp-aqa-spec" ${filters.aqa_spec_cross ? 'checked' : ''} /> Include AQA-spec (other boards &amp; AEA)</label>` : ''}
            <label title="Hide topic tags to avoid giving away the method"><input type="checkbox" id="exp-spoiler" ${spoilerSafe ? 'checked' : ''} /> Spoiler-safe</label>
            <select id="exp-year" style="padding:4px 8px;" title="Filter to a specific year">
              <option value="">Any Year</option>
              ${yearsDesc.map((y) => `<option value="${y}" ${exactYearVal === y ? 'selected' : ''}>${y}</option>`).join('')}
            </select>
            <select id="exp-ymin" style="padding:4px 8px;" title="From year">
              <option value="">From Year</option>
              ${yearsDesc.slice().reverse().map((y) => `<option value="${y}" ${String(filters.year_min || '') === y ? 'selected' : ''}>From ${y}</option>`).join('')}
            </select>
            <select id="exp-ymax" style="padding:4px 8px;" title="To year">
              <option value="">To Year</option>
              ${yearsDesc.map((y) => `<option value="${y}" ${String(filters.year_max || '') === y ? 'selected' : ''}>To ${y}</option>`).join('')}
            </select>
            <select id="exp-status" style="padding:4px 8px;">
              <option value="">Any Status</option>
              <option value="unseen" ${filters.status === 'unseen' ? 'selected' : ''}>Unseen</option>
              <option value="attempted" ${filters.status === 'attempted' ? 'selected' : ''}>Attempted</option>
              <option value="solved" ${filters.status === 'solved' ? 'selected' : ''}>Solved ✓</option>
              <option value="wrong" ${filters.status === 'wrong' ? 'selected' : ''}>In Wrong Bank</option>
              <option value="bookmarked" ${filters.status === 'bookmarked' ? 'selected' : ''}>★ Bookmarked</option>
            </select>
            <select id="exp-diff" style="padding:4px 8px;" title="Filter by difficulty level">
              <option value="">Any Difficulty</option>
              <option value="1" ${String(filters.diff || '') === '1' ? 'selected' : ''}>Intro (1)</option>
              <option value="2" ${String(filters.diff || '') === '2' ? 'selected' : ''}>Standard (2)</option>
              <option value="3" ${String(filters.diff || '') === '3' ? 'selected' : ''}>Challenging (3)</option>
              <option value="4" ${String(filters.diff || '') === '4' ? 'selected' : ''}>Hard (4)</option>
              <option value="5" ${String(filters.diff || '') === '5' ? 'selected' : ''}>Extension (5)</option>
            </select>
            <select id="exp-sort" style="padding:4px 8px;" title="Sort matching questions">
              <option value="default" ${(filters.sort || 'default') === 'default' ? 'selected' : ''}>Sort: Default</option>
              <option value="newest" ${filters.sort === 'newest' ? 'selected' : ''}>Newest First</option>
              <option value="oldest" ${filters.sort === 'oldest' ? 'selected' : ''}>Oldest First</option>
              <option value="easiest" ${filters.sort === 'easiest' ? 'selected' : ''}>Easiest First</option>
              <option value="hardest" ${filters.sort === 'hardest' ? 'selected' : ''}>Hardest First</option>
              <option value="shortest" ${filters.sort === 'shortest' ? 'selected' : ''}>Shortest Time</option>
              <option value="marks_desc" ${filters.sort === 'marks_desc' ? 'selected' : ''}>Most Marks</option>
              <option value="random" ${filters.sort === 'random' ? 'selected' : ''}>Shuffle</option>
            </select>
            <button class="btn-ghost btn-sm" id="exp-reset-btn">Reset Filters</button>
          </div>
          <div class="flex items-center justify-between wrap gap-2 mt-2" style="width:100%;padding-top:8px;border-top:1px solid var(--border);">
            <span class="muted" id="exp-match-count" style="font-size:12.5px;font-weight:600;">Loading...</span>
            <div class="flex items-center gap-2 wrap">
              <button type="button" class="btn btn-sm" id="exp-random-btn" title="Open a random matching question">${ICONS.shuffle} Surprise Me</button>
              <button type="button" class="btn btn-sm" id="exp-sel-page-btn" title="Select all questions shown on this page">Select Page</button>
              <button type="button" class="btn btn-sm" id="exp-sel-all-btn" title="Select matching questions for Practice Paper / Worksheet">Select All</button>
              <button type="button" class="btn-ghost btn-sm" id="exp-clear-sel-btn">Clear</button>
              <button type="button" class="btn btn-sm" id="exp-quick-timed-btn" title="Sit a 25-minute timed set from the current filtered questions">⚡ Quick 25m Set</button>
              <button class="btn btn-sm" id="exp-pick-n-btn">Quick PDF (First N)</button>
              <button class="btn-primary btn-sm" id="exp-gen-sel-btn" ${selectedIds.size === 0 ? 'disabled' : ''}>Generate PDF (${selectedIds.size} selected)</button>
            </div>
          </div>
        </div>
        <div class="star-filter-strip" id="exp-star-strip">
          <span class="muted" style="font-size:11.5px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;">Difficulty:</span>
          <button type="button" class="star-pill ${!filters.diff ? 'active' : ''}" data-star-diff="">All</button>
          ${[1, 2, 3, 4, 5].map((lv) => `
            <button type="button" class="star-pill ${String(filters.diff) === String(lv) ? 'active' : ''}" data-star-diff="${lv}" title="${diffLabel(lv)}">
              <span class="st-g">${'★'.repeat(lv)}</span>
            </button>
          `).join('')}
          ${filters.topic && (filters.track === 'alevel_fm' || filters.track === 'alevel_maths' || filters.topic.startsWith('al_') || filters.topic.startsWith('fm_')) ? `
            <button type="button" class="btn-ghost btn-sm" id="exp-same-topic-tb-btn" style="margin-left:auto;color:var(--accent-ink);font-size:12px;">Same Topic in Textbooks →</button>
          ` : ''}
        </div>
        ${showStepLevelBar ? `
          <div class="flex items-center gap-2 wrap mt-2 pt-2" style="border-top:1px solid var(--border);font-size:12.5px;">
            <span class="muted" style="font-weight:600;">STEP Paper:</span>
            <button type="button" class="btn-ghost btn-sm ${curStepLvls.length === 0 || curStepLvls.length === 3 ? 'active' : ''}" data-step-lvl="ALL" style="${(curStepLvls.length === 0 || curStepLvls.length === 3) ? 'background:var(--accent-soft);color:var(--accent);font-weight:600;' : ''}">All STEP (1 / 2 / 3)</button>
            ${['STEP 1', 'STEP 2', 'STEP 3'].map((lvl) => {
              const on = curStepLvls.includes(lvl);
              return `<button type="button" class="btn-ghost btn-sm ${on ? 'active' : ''}" data-step-lvl="${lvl}" style="${on ? 'background:var(--accent);color:#fff;font-weight:600;' : ''}">${lvl}</button>`;
            }).join('')}
            <span class="muted" style="font-size:11.5px;">(Toggle any combination, e.g. STEP 1 + 2 or STEP 2 + 3)</span>
          </div>
        ` : ''}
      </div>
      <div id="explore-results-wrap"><div class="muted">Loading matching questions...</div></div>
    `;

    const bindFilter = (id, key, isCheck = false) => {
      container.querySelector(id)?.addEventListener('change', (e) => {
        filters[key] = isCheck ? e.target.checked : e.target.value;
        filters.page = 1;
        renderResultsOnly();
      });
    };
    container.querySelector('#exp-track')?.addEventListener('change', (e) => {
      filters.track = e.target.value;
      sanitizeCascadeState(filters, {
        resetBoardIfLocked: true,
        wasSingleBoard,
        wasSingleModule,
      });
      filters.page = 1;
      renderPage();
    });
    container.querySelector('#exp-board')?.addEventListener('change', (e) => {
      filters.board = e.target.value;
      sanitizeCascadeState(filters, {
        resetBoardIfLocked: true,
        wasSingleBoard: false,
        wasSingleModule,
      });
      filters.page = 1;
      renderPage();
    });
    container.querySelector('#exp-module')?.addEventListener('change', (e) => {
      filters.module = e.target.value;
      sanitizeCascadeState(filters);
      filters.page = 1;
      renderPage();
    });
    mountTopicCombobox(container.querySelector('#exp-topic-wrap'), {
      topics: cascade.topics,
      value: filters.topic,
      placeholder: `All Topics (${cascade.topics.length}) — type to search...`,
      showTrackPrefix: !filters.track,
      onChange: (tid) => {
        filters.topic = tid;
        filters.page = 1;
        renderResultsOnly();
      },
    });
    bindFilter('#exp-status', 'status');
    bindFilter('#exp-diff', 'diff');
    const syncStarPills = () => {
      const cur = String(filters.diff || '');
      container.querySelectorAll('[data-star-diff]').forEach((b) => {
        b.classList.toggle('active', b.dataset.starDiff === cur);
      });
    };
    container.querySelector('#exp-diff')?.addEventListener('change', syncStarPills);
    container.querySelectorAll('[data-star-diff]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const next = btn.dataset.starDiff;
        filters.diff = (filters.diff && String(filters.diff) === next) ? '' : next;
        const sel = container.querySelector('#exp-diff');
        if (sel) sel.value = filters.diff;
        syncStarPills();
        filters.page = 1;
        renderResultsOnly();
      });
    });
    container.querySelector('#exp-same-topic-tb-btn')?.addEventListener('click', () => {
      navigate('textbooks', { bookId: '', topic: filters.topic, exerciseName: '' });
    });
    bindFilter('#exp-sort', 'sort');
    const yearExactEl = container.querySelector('#exp-year');
    const yearMinEl = container.querySelector('#exp-ymin');
    const yearMaxEl = container.querySelector('#exp-ymax');
    yearExactEl?.addEventListener('change', (e) => {
      const y = e.target.value;
      filters.year_min = y;
      filters.year_max = y;
      if (yearMinEl) yearMinEl.value = y;
      if (yearMaxEl) yearMaxEl.value = y;
      filters.page = 1;
      renderResultsOnly();
    });
    const onYearRangeChange = () => {
      filters.year_min = yearMinEl?.value || '';
      filters.year_max = yearMaxEl?.value || '';
      if (yearExactEl) {
        yearExactEl.value = (filters.year_min && filters.year_min === filters.year_max) ? filters.year_min : '';
      }
      filters.page = 1;
      renderResultsOnly();
    };
    yearMinEl?.addEventListener('change', onYearRangeChange);
    yearMaxEl?.addEventListener('change', onYearRangeChange);
    const syncStepPillStyles = () => {
      const cur = Array.isArray(filters.step_levels) ? filters.step_levels : [];
      container.querySelectorAll('[data-step-lvl]').forEach((b) => {
        const v = b.dataset.stepLvl;
        if (v === 'ALL') {
          const allOn = cur.length === 0 || cur.length === 3;
          b.classList.toggle('active', allOn);
          b.style.cssText = allOn ? 'background:var(--accent-soft);color:var(--accent);font-weight:600;' : '';
        } else {
          const on = cur.includes(v);
          b.classList.toggle('active', on);
          b.style.cssText = on ? 'background:var(--accent);color:#fff;font-weight:600;' : '';
        }
      });
    };
    container.querySelectorAll('[data-step-lvl]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = btn.dataset.stepLvl;
        let cur = Array.isArray(filters.step_levels) ? [...filters.step_levels] : [];
        if (val === 'ALL') {
          cur = [];
        } else if (cur.includes(val)) {
          cur = cur.filter((x) => x !== val);
        } else {
          cur.push(val);
        }
        if (cur.length === 3) cur = [];
        filters.step_levels = cur;
        filters.page = 1;
        syncStepPillStyles();
        renderResultsOnly();
      });
    });
    bindFilter('#exp-short', 'short_only', true);
    bindFilter('#exp-al', 'alevel_suitable', true);
    bindFilter('#exp-aqa-spec', 'aqa_spec_cross', true);
    container.querySelector('#exp-reset-btn')?.addEventListener('click', () => {
      Object.assign(filters, { track: '', board: '', module: '', topic: '', short_only: false, alevel_suitable: false, aqa_spec_cross: true, status: '', diff: '', sort: 'default', year_min: '', year_max: '', step_levels: [], q: '', page: 1 });
      selectedIds.clear();
      syncSelected();
      exState.wasSingleBoard = false;
      exState.wasSingleModule = false;
      renderPage();
    });
    container.querySelector('#exp-random-btn')?.addEventListener('click', () => {
      const ids = lastRes.all_matching_ids || [];
      if (!ids.length) { toast('No matching questions.'); return; }
      const pick = ids[Math.floor(Math.random() * ids.length)];
      openQuestionInSolve(pick, { sourceMode: 'explore', queueIds: ids.slice(0, 40) });
    });
    container.querySelector('#exp-spoiler')?.addEventListener('change', async (e) => {
      spoilerSafe = e.target.checked;
      if (state.bootstrap?.settings) state.bootstrap.settings.spoiler_safe = String(spoilerSafe);
      await api('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ spoiler_safe: String(spoilerSafe) }),
      });
      renderResultsOnly();
    });

    const qInput = container.querySelector('#exp-q');
    let debounce;
    qInput.addEventListener('input', () => {
      clearTimeout(debounce);
      debounce = setTimeout(() => {
        filters.q = qInput.value;
        filters.page = 1;
        renderResultsOnly();
      }, 260);
    });

    container.querySelector('#exp-sel-page-btn')?.addEventListener('click', () => {
      const items = lastRes.items || [];
      if (!items.length) { toast('No questions on this page.'); return; }
      items.forEach((q) => selectedIds.add(q.id));
      syncSelected();
      renderResultsOnly();
      toast(`Selected all ${items.length} questions on this page.`);
    });
    container.querySelector('#exp-sel-all-btn')?.addEventListener('click', () => {
      const ids = lastRes.all_matching_ids || [];
      if (!ids.length) { toast('No matching questions.'); return; }
      selectedIds.clear();
      ids.forEach((id) => selectedIds.add(id));
      syncSelected();
      renderResultsOnly();
      toast(lastRes.total > ids.length ? `Selected first ${ids.length} of ${lastRes.total} matching questions.` : `Selected all ${ids.length} matching questions.`);
    });
    container.querySelector('#exp-clear-sel-btn')?.addEventListener('click', () => {
      selectedIds.clear();
      syncSelected();
      renderResultsOnly();
    });
    container.querySelector('#exp-gen-sel-btn').addEventListener('click', () => {
      openPdfModal(Array.from(selectedIds), false);
    });
    container.querySelector('#exp-quick-timed-btn')?.addEventListener('click', () => {
      const ids = (lastRes.items || []).slice(0, 4).map((q) => q.id);
      if (!ids.length) { toast('No matching questions for timed set.'); return; }
      const rawTrack = filters.track === 'actual_past_interviews' ? 'interview' : (filters.track || 'worksheet');
      navigate('timed_exam', {
        questionIds: ids,
        title: 'Quick 25-Min Targeted Set',
        subtitle: 'Custom Timed Practice Sprint',
        paperType: rawTrack,
        untimed: false,
      });
    });
    container.querySelector('#exp-pick-n-btn').addEventListener('click', () => {
      if (!lastRes.all_matching_ids.length) { toast('No matching questions.'); return; }
      openPdfModal(lastRes.all_matching_ids, true);
    });

    await renderResultsOnly();
  };

  await renderPage();
}
