import {
  api,
  bindPrivateResourceHubEvents,
  closeModal,
  diffLabel,
  downloadBlobFile,
  escHtml,
  getCascadingOptions,
  mountTopicCombobox,
  navigate,
  openModal,
  renderMathIn,
  renderPrivateResourceHubHtml,
  renderQuestionPreviewHtml,
  sanitizeCascadeState,
  saveViewStates,
  state,
  toast,
  trackLabel,
} from '../app.js?v=20270101133311';

let mockSimTimer = null;

export async function renderInterviewsView(container, params = {}) {
  if (mockSimTimer) clearInterval(mockSimTimer);

  if (!state.interviewsState) {
    state.interviewsState = {
      tab: params.tab || 'past', // past | mock | bridge | resources
      filters: {
        track: 'interview',
        interview_type: 'actual_past',
        board: '',
        college: '',
        module: '',
        topic: '',
        status: '',
        q: '',
        page: 1,
      },
      bridgeSource: 'interview', // interview (topic_bridge) | cambridge_ia
      selectedIds: new Set(),
      simSession: null,
    };
  }
  const saved = state.interviewsState;
  if (!(saved.selectedIds instanceof Set)) {
    saved.selectedIds = new Set(Array.isArray(saved.selectedIds) ? saved.selectedIds : []);
  }
  let tab = params.tab || saved.tab || 'past';
  const filters = saved.filters;
  let bridgeSource = saved.bridgeSource || 'interview';
  let spoilerSafe = state.bootstrap?.settings?.spoiler_safe === 'true';
  const selectedIds = saved.selectedIds;
  let simSession = saved.simSession;
  let hubInterviewLinks = null;
  let interviewPapers = null;
  let hubSearch = '';

  if (params.tab && params.tab !== saved.tab) {
    saved.tab = params.tab;
    filters.board = '';
    filters.college = '';
    filters.module = '';
    filters.topic = '';
    filters.status = '';
    filters.page = 1;
  }
  const syncSaved = () => {
    saved.tab = tab;
    saved.bridgeSource = bridgeSource;
    saved.simSession = simSession;
    saveViewStates();
  };

  const applyTabDefaults = () => {
    syncSaved();
    filters.board = '';
    filters.college = '';
    filters.module = '';
    filters.topic = '';
    filters.status = '';
    filters.page = 1;
    if (tab === 'past') {
      filters.track = 'interview';
      filters.interview_type = 'actual_past';
    } else if (tab === 'mock') {
      filters.track = 'interview';
      filters.interview_type = 'mock_interview';
    } else if (tab === 'bridge') {
      filters.track = bridgeSource;
      filters.interview_type = bridgeSource === 'interview' ? 'topic_bridge' : '';
    }
  };

  const countFor = (opts) => {
    const combos = state.bootstrap?.facets?.combinations || [];
    return combos
      .filter((c) => (!opts.track || c.track === opts.track) && (!opts.interview_type || (c.interview_type || '') === opts.interview_type))
      .reduce((acc, c) => acc + c.count, 0);
  };

  const downloadPdf = async (qids, title, includeSol, workSpace) => {
    const res = await fetch('/api/pdf/worksheet', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        question_ids: qids,
        title,
        subtitle: 'Oxbridge Mathematics Interview Practice',
        paper_type: 'interview',
        include_solutions: includeSol,
        working_space: workSpace,
      }),
    });
    if (!res.ok) throw new Error('Failed to generate Interview PDF');
    if ((res.headers.get('content-type') || '').includes('text/html')) throw new Error('Invalid PDF response');
    const blob = await res.blob();
    if (!blob || blob.size < 100) throw new Error('Generated PDF was empty');
    downloadBlobFile(blob, `${title.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.pdf`);
  };

  const formatRemaining = (endAtMs) => {
    const sec = Math.max(0, Math.floor((endAtMs - Date.now()) / 1000));
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const renderPage = async () => {
    const pastCount = countFor({ track: 'interview', interview_type: 'actual_past' });
    const mockCount = countFor({ track: 'interview', interview_type: 'mock_interview' });
    const bridgeCount = countFor({ track: 'interview', interview_type: 'topic_bridge' }) + countFor({ track: 'cambridge_ia' });

    let qRes = { total: 0, items: [], all_matching_ids: [] };
    let cascadeOpts = { boards: [], modules: [], topics: [], colleges: [], singleBoard: false, singleModule: false };

    if (tab !== 'resources') {
      cascadeOpts = sanitizeCascadeState(filters);
      const qs = new URLSearchParams({
        track: filters.track,
        interview_type: filters.interview_type,
        board: filters.board,
        college: filters.college,
        module: filters.module,
        topic: filters.topic,
        status: filters.status,
        q: filters.q,
        page: String(filters.page),
        limit: '24',
      });
      qRes = await api(`/api/questions?${qs.toString()}`);
    } else {
      if (!hubInterviewLinks || !interviewPapers) {
        const [hubRes, papersRes] = await Promise.all([api('/api/resources-hub'), api('/api/papers')]);
        hubInterviewLinks = hubRes || { locked: true, sections: [] };
        interviewPapers = (papersRes.items || []).filter((p) => p.track === 'interview' || p.track === 'cambridge_ia');
      }
    }

    const simBannerHtml = simSession ? `
      <div class="card mb-3" style="border-left:4px solid var(--accent);">
        <div class="flex items-center justify-between wrap gap-2">
          <div>
            <div style="font-weight:600;font-size:15px;">Live 30-Minute Mock Interview Simulation</div>
            <div class="section-sub">Talk through your approach aloud before checking progressive hints. Click any prompt below to open it.</div>
          </div>
          <div class="flex items-center gap-2">
            <span class="meta-chip" id="int-sim-clock" style="font-weight:600;font-variant-numeric:tabular-nums;">${formatRemaining(simSession.endAtMs)}</span>
            <button class="btn-ghost btn-sm" id="int-sim-end">End Session</button>
          </div>
        </div>
        <div class="flex gap-2 wrap mt-2">
          ${simSession.questions.map((sq, idx) => `
            <button class="btn btn-sm" data-open-qid="${escHtml(sq.id)}">Q${idx + 1}: ${escHtml(sq.title)}</button>
          `).join('')}
        </div>
      </div>
    ` : '';

    const boardLabel = tab === 'past' ? 'All Past Archives' : (tab === 'mock' ? 'Mock Interviews' : 'All Bridge Sources');

    container.innerHTML = `
      <div class="card mb-3">
        <div class="flex items-center justify-between wrap gap-2">
          <div>
            <div style="font-weight:600;font-size:16px;">Oxbridge Mathematics Interview Studio</div>
            <div class="section-sub mt-1">Actual past Oxford &amp; Cambridge college interviews, structured mock sheets, progressive hints, worked solutions, and original archive scans.</div>
          </div>
          <div class="flex gap-2 wrap">
            <button class="btn-primary btn-sm" id="int-sim-btn">Simulate 30m Interview (3 Past Qs)</button>
            <button class="btn btn-sm" id="int-rand-btn">Random Interview Q</button>
          </div>
        </div>
        <div class="tabs mt-3">
          <button class="tab-btn ${tab === 'past' ? 'active' : ''}" data-itab="past">Actual Past Interviews (${pastCount})</button>
          <button class="tab-btn ${tab === 'mock' ? 'active' : ''}" data-itab="mock">Mock Interview Sheets (${mockCount})</button>
          <button class="tab-btn ${tab === 'bridge' ? 'active' : ''}" data-itab="bridge">Topic Bridge &amp; Cambridge IA (${bridgeCount})</button>
          <button class="tab-btn ${tab === 'resources' ? 'active' : ''}" data-itab="resources">Archive PDFs &amp; Resources</button>
        </div>
      </div>

      ${simBannerHtml}

      ${tab === 'resources' ? `
        <div class="card mb-3">
          <div style="font-weight:600;font-size:15px;margin-bottom:8px;">Local Workspace Interview PDFs &amp; Worked Solution Guides</div>
          <div class="grid-2">
            ${(interviewPapers || []).map((p) => `
              <div class="card" style="padding:12px 14px;">
                <div class="flex items-center justify-between gap-2">
                  <span class="badge blue">${escHtml(trackLabel(p.track))}</span>
                  <span class="muted" style="font-size:12px;">${p.question_ids?.length || 0} Qs</span>
                </div>
                <div class="mt-1" style="font-weight:600;font-size:13.5px;">${escHtml(p.title)}</div>
                <div class="flex gap-2 wrap mt-2">
                  <a class="btn btn-sm" href="/api/source-pdf?rel=${encodeURIComponent(p.pdf_rel)}" target="_blank">Open Paper PDF ↗</a>
                  ${(p.aux_pdfs || []).map((a) => `<a class="btn-ghost btn-sm" href="/api/source-pdf?rel=${encodeURIComponent(a.pdf_rel)}" target="_blank">${escHtml(a.label)} ↗</a>`).join('')}
                </div>
              </div>
            `).join('')}
          </div>
        </div>

        <div class="card">
          <div class="flex items-center justify-between wrap gap-2 mb-3">
            <div>
              <div style="font-weight:600;font-size:15px;">Curated Oxbridge Interview Prep Links</div>
              <div class="section-sub">Oxford sample questions, Trinity/Cambridge notes, MAT/TMUA interview guides, and scoring sheets.</div>
            </div>
            <input type="search" id="int-hub-search" disabled placeholder="Locked — contact kuche20@oakgrove.school" style="min-width:250px;opacity:0.65;cursor:not-allowed;" />
          </div>
          <div id="int-hub-results-wrap"></div>
        </div>
      ` : `
        <div class="card mb-2">
          ${tab === 'bridge' ? `
            <div class="flex items-center gap-2 wrap mb-2">
              <span class="muted" style="font-size:12.5px;font-weight:600;">Bridge Bank:</span>
              <button class="btn btn-sm ${bridgeSource === 'interview' ? 'btn-primary' : ''}" data-bridge-src="interview">A-Level &amp; FM Interview Topics (${countFor({ track: 'interview', interview_type: 'topic_bridge' })})</button>
              <button class="btn btn-sm ${bridgeSource === 'cambridge_ia' ? 'btn-primary' : ''}" data-bridge-src="cambridge_ia">Cambridge Part IA Sheet Problems (${countFor({ track: 'cambridge_ia' })})</button>
            </div>
          ` : ''}

          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:8px;">
            <input type="search" id="int-q" placeholder="Search college, theorem, topic..." value="${escHtml(filters.q)}" />
            <select id="int-board" ${cascadeOpts.singleBoard ? 'disabled' : ''}>
              ${cascadeOpts.singleBoard ? '' : `<option value="">${escHtml(boardLabel)}</option>`}
              ${cascadeOpts.boards.map((b) => `<option value="${escHtml(b)}" ${filters.board === b ? 'selected' : ''}>${escHtml(b)}</option>`).join('')}
            </select>
            <select id="int-college" ${cascadeOpts.colleges.length <= 1 ? 'disabled' : ''}>
              ${cascadeOpts.colleges.length === 1 ? '' : '<option value="">All Colleges &amp; Sets</option>'}
              ${cascadeOpts.colleges.map((col) => `<option value="${escHtml(col)}" ${(filters.college === col || cascadeOpts.colleges.length === 1) ? 'selected' : ''}>${escHtml(col)}</option>`).join('')}
            </select>
            <select id="int-module" ${cascadeOpts.singleModule ? 'disabled' : ''}>
              ${cascadeOpts.singleModule ? '' : '<option value="">All Modules</option>'}
              ${cascadeOpts.modules.map((m) => `<option value="${escHtml(m)}" ${filters.module === m ? 'selected' : ''}>${escHtml(m)}</option>`).join('')}
            </select>
            <div id="int-topic-wrap"></div>
          </div>

          <div class="flex items-center justify-between wrap gap-2 mt-2">
            <div class="flex items-center gap-3 wrap" style="font-size:13px;">
              <select id="int-status" style="padding:4px 8px;">
                <option value="">Any Status</option>
                <option value="unseen" ${filters.status === 'unseen' ? 'selected' : ''}>Unseen</option>
                <option value="attempted" ${filters.status === 'attempted' ? 'selected' : ''}>Attempted</option>
                <option value="wrong" ${filters.status === 'wrong' ? 'selected' : ''}>In Wrong Bank</option>
              </select>
              <label title="Hide topic &amp; difficulty tags"><input type="checkbox" id="int-spoiler" ${spoilerSafe ? 'checked' : ''} /> Spoiler-safe</label>
            </div>
            <div class="flex items-center gap-2 wrap">
              <span class="muted" id="int-match-count" style="font-size:12.5px;">${qRes.total} matching</span>
              <button type="button" class="btn btn-sm" id="int-sel-page-btn">Select Page</button>
              <button type="button" class="btn btn-sm" id="int-sel-all-btn">Select All</button>
              <button type="button" class="btn-ghost btn-sm" id="int-clear-sel-btn">Clear</button>
              <button class="btn btn-sm" id="int-pick-n-btn">Quick Sheet PDF (First N)</button>
              <button class="btn-primary btn-sm" id="int-gen-sel-btn" ${selectedIds.size === 0 ? 'disabled' : ''}>Download PDF (${selectedIds.size} selected)</button>
            </div>
          </div>
        </div>

        <div id="int-q-results-wrap">
          <div class="grid-2">
            ${qRes.items.map((q) => {
              const checked = selectedIds.has(q.id);
              const hCount = (q.hints || []).length;
              return `
                <div class="card">
                  <div class="flex items-center justify-between gap-2">
                    <label class="flex items-center gap-2" style="cursor:pointer;font-size:12.5px;font-weight:600;">
                      <input type="checkbox" data-sel-qid="${escHtml(q.id)}" ${checked ? 'checked' : ''} />
                      <span>Select for PDF</span>
                    </label>
                    <div class="badge-row">
                      ${q.college ? `<span class="badge blue">${escHtml(q.college)}</span>` : `<span class="badge blue">${escHtml(q.board || '')}</span>`}
                      ${hCount > 0 ? `<span class="badge ok">${hCount} Hint${hCount === 1 ? '' : 's'}</span>` : ''}
                      ${spoilerSafe ? '' : `<span class="badge">${escHtml(diffLabel(q.difficulty))}</span>`}
                    </div>
                  </div>
                  <div class="mt-2" style="font-weight:600;cursor:pointer;" data-open-qid="${escHtml(q.id)}">${escHtml(q.title)}</div>
                  <div class="muted mt-1" style="font-size:12.5px;">${spoilerSafe ? escHtml(q.board || '') : `${escHtml(q.topic_info?.name || q.topic)} · ${escHtml(q.board || '')}`}</div>
                  ${renderQuestionPreviewHtml(q)}
                  <div class="mt-2 flex justify-between items-center">
                    <span class="muted" style="font-size:11.5px;">${q.render_mode === 'image' ? 'Original Crop' : 'Modern LaTeX'} · ~${q.est_minutes}m</span>
                    <button class="btn-ghost btn-sm" data-open-qid="${escHtml(q.id)}">Attempt Question →</button>
                  </div>
                </div>
              `;
            }).join('')}
          </div>

          <div class="flex items-center justify-between mt-3">
            <button class="btn btn-sm" id="int-prev" ${filters.page <= 1 ? 'disabled' : ''}>← Previous</button>
            <span class="muted" style="font-size:13px;">Page ${filters.page} of ${Math.max(1, Math.ceil(qRes.total / 24))}</span>
            <button class="btn btn-sm" id="int-next" ${filters.page * 24 >= qRes.total ? 'disabled' : ''}>Next →</button>
          </div>
        </div>
      `}
    `;

    if (simSession) {
      mockSimTimer = setInterval(() => {
        const el = container.querySelector('#int-sim-clock');
        if (el) el.textContent = formatRemaining(simSession.endAtMs);
      }, 1000);
    }

    container.querySelectorAll('[data-itab]').forEach((b) => {
      b.addEventListener('click', () => {
        tab = b.dataset.itab;
        applyTabDefaults();
        renderPage();
      });
    });

    container.querySelectorAll('[data-bridge-src]').forEach((b) => {
      b.addEventListener('click', () => {
        bridgeSource = b.dataset.bridgeSrc;
        applyTabDefaults();
        renderPage();
      });
    });

    container.querySelector('#int-sim-btn')?.addEventListener('click', async () => {
      const simRes = await api(`/api/questions?track=interview&interview_type=actual_past&board=${encodeURIComponent(filters.board)}&limit=150`);
      const pool = simRes.items || [];
      if (!pool.length) { toast('No past interview questions matched.'); return; }
      const picked = [...pool].sort(() => Math.random() - 0.5).slice(0, 3);
      simSession = { questions: picked, endAtMs: Date.now() + 30 * 60 * 1000 };
      syncSaved();
      renderPage();
    });

    container.querySelector('#int-sim-end')?.addEventListener('click', () => {
      if (mockSimTimer) clearInterval(mockSimTimer);
      simSession = null;
      syncSaved();
      renderPage();
    });

    container.querySelector('#int-rand-btn')?.addEventListener('click', async () => {
      const poolIds = qRes.all_matching_ids || [];
      let pickedId = poolIds.length ? poolIds[Math.floor(Math.random() * poolIds.length)] : null;
      if (!pickedId) {
        const r = await api('/api/questions?track=interview&interview_type=actual_past&limit=100');
        const items = r.items || [];
        if (items.length) pickedId = items[Math.floor(Math.random() * items.length)].id;
      }
      if (pickedId) navigate('solve', { qid: pickedId, sourceMode: 'interview' });
      else toast('No interview questions available.');
    });

    container.querySelectorAll('[data-open-qid]').forEach((el) => {
      el.addEventListener('click', () => navigate('solve', { qid: el.dataset.openQid, sourceMode: 'interview' }));
    });

    if (tab === 'resources') {
      const wrap = container.querySelector('#int-hub-results-wrap');
      if (wrap) {
        wrap.innerHTML = renderPrivateResourceHubHtml(hubInterviewLinks, { sectionFilter: (s) => /interview/i.test(s.section || '') });
        bindPrivateResourceHubEvents(wrap);
      }
      return;
    }

    container.querySelector('#int-board')?.addEventListener('change', (e) => {
      filters.board = e.target.value;
      sanitizeCascadeState(filters);
      filters.page = 1;
      renderPage();
    });
    container.querySelector('#int-college')?.addEventListener('change', (e) => {
      filters.college = e.target.value;
      filters.page = 1;
      renderPage();
    });
    container.querySelector('#int-module')?.addEventListener('change', (e) => {
      filters.module = e.target.value;
      sanitizeCascadeState(filters);
      filters.page = 1;
      renderPage();
    });
    mountTopicCombobox(container.querySelector('#int-topic-wrap'), {
      topics: cascadeOpts.topics,
      value: filters.topic,
      placeholder: `All Topics (${cascadeOpts.topics.length}) — type to filter...`,
      onChange: (topicId) => {
        filters.topic = topicId;
        filters.page = 1;
        renderPage();
      },
    });
    container.querySelector('#int-status')?.addEventListener('change', (e) => {
      filters.status = e.target.value;
      filters.page = 1;
      renderPage();
    });
    container.querySelector('#int-spoiler')?.addEventListener('change', async (e) => {
      spoilerSafe = e.target.checked;
      if (state.bootstrap?.settings) state.bootstrap.settings.spoiler_safe = String(spoilerSafe);
      await api('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ spoiler_safe: String(spoilerSafe) }),
      });
      renderPage();
    });

    const updateQuestionsOnly = async () => {
      const qs = new URLSearchParams({
        track: filters.track,
        interview_type: filters.interview_type,
        board: filters.board,
        college: filters.college,
        module: filters.module,
        topic: filters.topic,
        status: filters.status,
        q: filters.q,
        page: String(filters.page),
        limit: '24',
      });
      const r = await api(`/api/questions?${qs.toString()}`);
      qRes = r;
      const mc = container.querySelector('#int-match-count');
      if (mc) mc.textContent = `${r.total} matching`;
      const wrap = container.querySelector('#int-q-results-wrap');
      if (!wrap) return;
      wrap.innerHTML = `
        <div class="grid-2">
          ${r.items.map((q) => {
            const checked = selectedIds.has(q.id);
            const hCount = (q.hints || []).length;
            return `
              <div class="card">
                <div class="flex items-center justify-between gap-2">
                  <label class="flex items-center gap-2" style="cursor:pointer;font-size:12.5px;font-weight:600;">
                    <input type="checkbox" data-sel-qid="${escHtml(q.id)}" ${checked ? 'checked' : ''} />
                    <span>Select for PDF</span>
                  </label>
                  <div class="badge-row">
                    ${q.college ? `<span class="badge blue">${escHtml(q.college)}</span>` : `<span class="badge blue">${escHtml(q.board || '')}</span>`}
                    ${hCount > 0 ? `<span class="badge ok">${hCount} Hint${hCount === 1 ? '' : 's'}</span>` : ''}
                    ${spoilerSafe ? '' : `<span class="badge">${escHtml(diffLabel(q.difficulty))}</span>`}
                  </div>
                </div>
                <div class="mt-2" style="font-weight:600;cursor:pointer;" data-open-qid="${escHtml(q.id)}">${escHtml(q.title)}</div>
                <div class="muted mt-1" style="font-size:12.5px;">${spoilerSafe ? escHtml(q.board || '') : `${escHtml(q.topic_info?.name || q.topic)} · ${escHtml(q.board || '')}`}</div>
                ${renderQuestionPreviewHtml(q)}
                <div class="mt-2 flex justify-between items-center">
                  <span class="muted" style="font-size:11.5px;">${q.render_mode === 'image' ? 'Original Crop' : 'Modern LaTeX'} · ~${q.est_minutes}m</span>
                  <button class="btn-ghost btn-sm" data-open-qid="${escHtml(q.id)}">Attempt Question →</button>
                </div>
              </div>
            `;
          }).join('')}
        </div>
        <div class="flex items-center justify-between mt-3">
          <button class="btn btn-sm" id="int-prev" ${filters.page <= 1 ? 'disabled' : ''}>← Previous</button>
          <span class="muted" style="font-size:13px;">Page ${filters.page} of ${Math.max(1, Math.ceil(r.total / 24))}</span>
          <button class="btn btn-sm" id="int-next" ${filters.page * 24 >= r.total ? 'disabled' : ''}>Next →</button>
        </div>
      `;
      bindResultEvents();
    };

    const syncIntSelectionUi = () => {
      const btn = container.querySelector('#int-gen-sel-btn');
      if (btn) {
        btn.disabled = selectedIds.size === 0;
        btn.textContent = `Download PDF (${selectedIds.size} selected)`;
      }
      let floatBar = container.querySelector('#int-float-bar');
      if (selectedIds.size > 0) {
        if (!floatBar) {
          floatBar = document.createElement('div');
          floatBar.id = 'int-float-bar';
          floatBar.className = 'floating-selection-bar';
          container.appendChild(floatBar);
        }
        floatBar.innerHTML = `
          <span style="font-weight:600;">${selectedIds.size} selected</span>
          <button type="button" class="btn-ghost btn-sm" id="int-float-clear">Clear</button>
          <button type="button" class="btn btn-sm" id="int-float-online">Practice Online</button>
          <button type="button" class="btn-primary btn-sm" id="int-float-pdf">Download PDF</button>
        `;
        floatBar.querySelector('#int-float-clear')?.addEventListener('click', () => {
          selectedIds.clear();
          saveViewStates();
          container.querySelectorAll('[data-sel-qid]').forEach((cb) => { cb.checked = false; });
          syncIntSelectionUi();
        });
        floatBar.querySelector('#int-float-online')?.addEventListener('click', () => {
          navigate('timed_exam', {
            questionIds: Array.from(selectedIds),
            title: 'Oxbridge Interview Selection',
            subtitle: 'Selected Interview Practice Sheet',
            paperType: 'interview',
            untimed: true,
          });
        });
        floatBar.querySelector('#int-float-pdf')?.addEventListener('click', () => {
          openPdfModal(Array.from(selectedIds), false);
        });
      } else if (floatBar) {
        floatBar.remove();
      }
    };

    const bindResultEvents = () => {
      renderMathIn(container.querySelector('#int-q-results-wrap'));
      syncIntSelectionUi();
      container.querySelectorAll('[data-sel-qid]').forEach((cb) => {
        cb.addEventListener('change', () => {
          if (cb.checked) selectedIds.add(cb.dataset.selQid);
          else selectedIds.delete(cb.dataset.selQid);
          saveViewStates();
          syncIntSelectionUi();
        });
      });
      container.querySelector('#int-prev')?.addEventListener('click', () => {
        if (filters.page > 1) { filters.page -= 1; updateQuestionsOnly(); }
      });
      container.querySelector('#int-next')?.addEventListener('click', () => {
        if (filters.page * 24 < qRes.total) { filters.page += 1; updateQuestionsOnly(); }
      });
      container.querySelectorAll('[data-open-qid]').forEach((el) => {
        el.addEventListener('click', () => navigate('solve', { qid: el.dataset.openQid, sourceMode: 'interviews' }));
      });
    };

    let debounce;
    container.querySelector('#int-q')?.addEventListener('input', (e) => {
      clearTimeout(debounce);
      const val = e.target.value;
      debounce = setTimeout(() => {
        filters.q = val;
        filters.page = 1;
        updateQuestionsOnly();
      }, 260);
    });

    bindResultEvents();

    const openPdfModal = (ids, defaultCount) => {
      openModal('Generate Oxbridge Interview Practice PDF', `
        <label style="font-size:12.5px;font-weight:600;">Sheet Title</label>
        <input type="text" id="ws-title" value="Oxbridge Interview Practice Sheet" style="width:100%;margin:4px 0 10px;" />
        ${defaultCount ? `
          <label style="font-size:12.5px;font-weight:600;">How many matching questions? (max ${ids.length})</label>
          <input type="number" id="ws-count" min="1" max="${ids.length}" value="${Math.min(5, ids.length)}" style="width:100%;margin:4px 0 10px;" />
        ` : ''}
        <div class="flex gap-3 mt-2" style="font-size:13px;">
          <label><input type="checkbox" id="ws-sols" checked /> Include Worked Solutions</label>
          <label><input type="checkbox" id="ws-space" /> Add Blank Working Space</label>
        </div>
        <div class="mt-3 flex justify-between items-center wrap gap-2">
          <span class="muted" style="font-size:12px;">Typeset in Computer Modern LaTeX</span>
          <div class="flex gap-2">
            <button class="btn" id="ws-sit-online-btn">Do Online Instead</button>
            <button class="btn-primary" id="ws-dl-btn">Download PDF</button>
          </div>
        </div>
      `);
      document.getElementById('ws-sit-online-btn').addEventListener('click', () => {
        const title = document.getElementById('ws-title').value || 'Oxbridge Interview Practice Sheet';
        const countEl = document.getElementById('ws-count');
        const finalIds = countEl ? ids.slice(0, Number(countEl.value)) : ids;
        closeModal();
        navigate('timed_exam', {
          questionIds: finalIds,
          title,
          subtitle: 'Oxbridge Mathematics Interview Practice',
          paperType: 'interview',
          untimed: true,
        });
      });
      document.getElementById('ws-dl-btn').addEventListener('click', async (e) => {
        e.target.disabled = true;
        e.target.textContent = 'Generating PDF...';
        try {
          const title = document.getElementById('ws-title').value || 'Interview Sheet';
          const includeSol = document.getElementById('ws-sols').checked;
          const workSpace = document.getElementById('ws-space').checked;
          const countEl = document.getElementById('ws-count');
          const finalIds = countEl ? ids.slice(0, Number(countEl.value)) : ids;
          await downloadPdf(finalIds, title, includeSol, workSpace);
          closeModal();
          toast('Interview PDF downloaded.');
        } catch (err) {
          toast(err.message);
          e.target.disabled = false;
          e.target.textContent = 'Download PDF';
        }
      });
    };

    container.querySelector('#int-sel-page-btn')?.addEventListener('click', () => {
      const items = qRes.items || [];
      if (!items.length) { toast('No questions on this page.'); return; }
      items.forEach((q) => selectedIds.add(q.id));
      saveViewStates();
      container.querySelectorAll('[data-sel-qid]').forEach((cb) => { cb.checked = selectedIds.has(cb.dataset.selQid); });
      syncIntSelectionUi();
      toast(`Selected all ${items.length} questions on this page.`);
    });
    container.querySelector('#int-sel-all-btn')?.addEventListener('click', () => {
      const ids = qRes.all_matching_ids || [];
      if (!ids.length) { toast('No matching questions.'); return; }
      ids.forEach((id) => selectedIds.add(id));
      saveViewStates();
      container.querySelectorAll('[data-sel-qid]').forEach((cb) => { cb.checked = selectedIds.has(cb.dataset.selQid); });
      syncIntSelectionUi();
      toast(qRes.total > ids.length ? `Selected first ${ids.length} of ${qRes.total} matching questions.` : `Selected all ${ids.length} matching questions.`);
    });
    container.querySelector('#int-clear-sel-btn')?.addEventListener('click', () => {
      selectedIds.clear();
      saveViewStates();
      container.querySelectorAll('[data-sel-qid]').forEach((cb) => { cb.checked = false; });
      syncIntSelectionUi();
    });
    container.querySelector('#int-gen-sel-btn')?.addEventListener('click', () => openPdfModal(Array.from(selectedIds), false));
    container.querySelector('#int-pick-n-btn')?.addEventListener('click', () => {
      if (!qRes.all_matching_ids.length) { toast('No matching questions.'); return; }
      openPdfModal(qRes.all_matching_ids, true);
    });
  };

  await renderPage();
}
