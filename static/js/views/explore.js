import {
  api,
  closeModal,
  diffLabel,
  downloadBlobFile,
  escHtml,
  getCascadingOptions,
  ICONS,
  mountTopicCombobox,
  navigate,
  openModal,
  renderMathIn,
  renderQuestionPreviewHtml,
  sanitizeCascadeState,
  state,
  toast,
  trackLabel,
} from '../app.js';
import { copyQuestionScreenshot } from '../screenshot_copy.js';

export async function renderExploreView(container) {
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
  let wasSingleBoard = exState.wasSingleBoard;
  let wasSingleModule = exState.wasSingleModule;
  let spoilerSafe = state.bootstrap?.settings?.spoiler_safe === 'true';
  const selectedIds = new Set(exState.selectedIds || []);
  const syncSelected = () => {
    exState.selectedIds = Array.from(selectedIds);
  };

  const downloadPdf = async (qids, title, includeSol, workSpace) => {
    const res = await fetch('/api/pdf/worksheet', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        question_ids: qids,
        title,
        include_solutions: includeSol,
        working_space: workSpace,
      }),
    });
    if (!res.ok) throw new Error('Failed to generate PDF');
    const blob = await res.blob();
    if (!blob || blob.size < 100) throw new Error('Generated PDF was empty');
    downloadBlobFile(blob, `${title.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.pdf`);
  };

  let lastRes = { total: 0, items: [], all_matching_ids: [] };

  const openPdfModal = (ids, defaultCount) => {
    openModal('Generate Topic Worksheet PDF', `
      <label style="font-size:12.5px;font-weight:600;">Worksheet Title</label>
      <input type="text" id="ws-title" value="Custom Practice Worksheet" style="width:100%;margin:4px 0 10px;" />
      ${defaultCount ? `
        <label style="font-size:12.5px;font-weight:600;">How many matching questions? (max ${ids.length})</label>
        <input type="number" id="ws-count" min="1" max="${ids.length}" value="${Math.min(8, ids.length)}" style="width:100%;margin:4px 0 10px;" />
      ` : ''}
      <div class="flex gap-3 mt-2" style="font-size:13px;">
        <label><input type="checkbox" id="ws-sols" checked /> Include Worked Solutions / References</label>
        <label><input type="checkbox" id="ws-space" /> Add Blank Working Space</label>
      </div>
      <div class="mt-3 flex justify-between items-center wrap gap-2">
        <span class="muted" style="font-size:12px;">Typeset in STEP Computer Modern LaTeX (with PNG crops)</span>
        <div class="flex gap-2">
          <button class="btn" id="ws-sit-online-btn">Do Online Instead</button>
          <button class="btn-primary" id="ws-dl-btn">Download PDF</button>
        </div>
      </div>
    `);
    document.getElementById('ws-sit-online-btn').addEventListener('click', () => {
      const title = document.getElementById('ws-title').value || 'Custom Practice Sheet';
      const countEl = document.getElementById('ws-count');
      const finalIds = countEl ? ids.slice(0, Number(countEl.value)) : ids;
      const rawTrack = filters.track === 'actual_past_interviews' ? 'interview' : (filters.track || 'worksheet');
      closeModal();
      navigate('timed_exam', {
        questionIds: finalIds,
        title,
        subtitle: 'Custom Online Practice Sheet',
        paperType: rawTrack,
        untimed: true,
      });
    });
    document.getElementById('ws-dl-btn').addEventListener('click', async (e) => {
      e.target.disabled = true;
      e.target.textContent = 'Generating PDF...';
      try {
        const title = document.getElementById('ws-title').value || 'Worksheet';
        const includeSol = document.getElementById('ws-sols').checked;
        const workSpace = document.getElementById('ws-space').checked;
        const countEl = document.getElementById('ws-count');
        const finalIds = countEl ? ids.slice(0, Number(countEl.value)) : ids;
        await downloadPdf(finalIds, title, includeSol, workSpace);
        closeModal();
        toast('Worksheet PDF downloaded.');
      } catch (err) {
        toast(err.message);
        e.target.disabled = false;
        e.target.textContent = 'Download PDF';
      }
    });
  };

  let reqSeq = 0;
  const renderResultsOnly = async () => {
    const seq = ++reqSeq;
    const showAqaSpecOpt = (filters.track === 'alevel_fm' || filters.track === 'alevel_maths') && filters.board === 'AQA';
    const qs = new URLSearchParams({
      track: filters.track,
      board: filters.board,
      module: filters.module,
      topic: filters.topic,
      short_only: String(filters.short_only),
      alevel_suitable: String(filters.alevel_suitable),
      aqa_spec_cross: String(Boolean(showAqaSpecOpt && filters.aqa_spec_cross)),
      status: filters.status,
      year_min: filters.year_min,
      year_max: filters.year_max,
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

    wrap.innerHTML = `
      <div class="grid-2">
        ${res.items.map((q) => {
          const checked = selectedIds.has(q.id);
          return `
            <div class="card card-hover" data-open-card="${escHtml(q.id)}">
              <div class="flex items-center justify-between gap-2">
                <label class="flex items-center gap-2" style="cursor:pointer;font-size:12px;font-weight:600;" data-stop="1">
                  <input type="checkbox" data-sel-qid="${escHtml(q.id)}" ${checked ? 'checked' : ''} />
                  <span>Select</span>
                </label>
                <div class="badge-row">
                  <span class="badge blue">${escHtml(trackLabel(q.track))}</span>
                  ${spoilerSafe ? '' : `<span class="badge">${escHtml(diffLabel(q.difficulty))}</span>`}
                  <span class="badge">${q.marks}m · ~${q.est_minutes}m</span>
                  ${q.short_10_15_min ? '<span class="badge ok">10–15m</span>' : ''}
                </div>
              </div>
              <div class="mt-2" style="font-weight:600;cursor:pointer;" data-open-qid="${escHtml(q.id)}">${escHtml(q.title)}</div>
              <div class="muted mt-1" style="font-size:12px;">${spoilerSafe ? escHtml(q.board || '') : `${escHtml(q.topic_info?.name || q.topic)} · ${escHtml(q.board || '')}`}</div>
              ${renderQuestionPreviewHtml(q)}
              <div class="mt-2 flex justify-between items-center gap-2">
                <span class="muted" style="font-size:11.5px;">${q.render_mode === 'image' ? 'Original Scan' : 'Typeset Font'}</span>
                <div class="flex gap-1" data-stop="1">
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

    wrap.querySelectorAll('[data-exp-copy]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const item = res.items.find((x) => x.id === btn.dataset.expCopy);
        if (item) copyQuestionScreenshot(item, { mode: item.render_mode || 'modern_latex' });
      });
    });

    wrap.querySelectorAll('[data-open-qid], [data-open-card]').forEach((el) => {
      el.addEventListener('click', () => {
        const qid = el.dataset.openQid || el.dataset.openCard;
        if (qid) navigate('solve', { qid, sourceMode: 'explore' });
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
            <input type="number" id="exp-ymin" placeholder="Year ≥" min="1987" max="2026" value="${escHtml(filters.year_min)}" style="width:86px;padding:4px 8px;" />
            <input type="number" id="exp-ymax" placeholder="Year ≤" min="1987" max="2026" value="${escHtml(filters.year_max)}" style="width:86px;padding:4px 8px;" />
            <select id="exp-status" style="padding:4px 8px;">
              <option value="">Any Status</option>
              <option value="unseen" ${filters.status === 'unseen' ? 'selected' : ''}>Unseen</option>
              <option value="attempted" ${filters.status === 'attempted' ? 'selected' : ''}>Attempted</option>
              <option value="wrong" ${filters.status === 'wrong' ? 'selected' : ''}>In Wrong Bank</option>
            </select>
            <button class="btn-ghost btn-sm" id="exp-reset-btn">Reset Filters</button>
          </div>
          <div class="flex items-center gap-2 wrap">
            <span class="muted" id="exp-match-count" style="font-size:12.5px;">Loading...</span>
            <button class="btn btn-sm" id="exp-pick-n-btn">Quick PDF (First N)</button>
            <button class="btn-primary btn-sm" id="exp-gen-sel-btn" ${selectedIds.size === 0 ? 'disabled' : ''}>Generate PDF (${selectedIds.size} selected)</button>
          </div>
        </div>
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
    bindFilter('#exp-ymin', 'year_min');
    bindFilter('#exp-ymax', 'year_max');
    bindFilter('#exp-short', 'short_only', true);
    bindFilter('#exp-al', 'alevel_suitable', true);
    bindFilter('#exp-aqa-spec', 'aqa_spec_cross', true);
    container.querySelector('#exp-reset-btn')?.addEventListener('click', () => {
      Object.assign(filters, { track: '', board: '', module: '', topic: '', short_only: false, alevel_suitable: false, aqa_spec_cross: true, status: '', year_min: '', year_max: '', q: '', page: 1 });
      exState.wasSingleBoard = false;
      exState.wasSingleModule = false;
      renderPage();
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

    container.querySelector('#exp-gen-sel-btn').addEventListener('click', () => {
      openPdfModal(Array.from(selectedIds), false);
    });
    container.querySelector('#exp-pick-n-btn').addEventListener('click', () => {
      if (!lastRes.all_matching_ids.length) { toast('No matching questions.'); return; }
      openPdfModal(lastRes.all_matching_ids, true);
    });

    await renderResultsOnly();
  };

  await renderPage();
}
