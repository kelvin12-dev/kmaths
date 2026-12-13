import { api, bindPrivateResourceHubEvents, diffLabel, downloadBlobFile, escHtml, getCascadingOptions, mountMultiTopicCombobox, navigate, renderPrivateResourceHubHtml, state, toast, trackLabel } from '../app.js';

export async function renderPapersView(container) {
  const papersRes = await api('/api/papers');
  const papers = papersRes.items || [];
  const todayISO = new Date().toISOString().slice(0, 10);

  if (!state.papersState) {
    state.papersState = {
      tab: 'generator',
      previewPaper: null,
      paperTrackFilter: '',
      hubSearch: '',
      genOpts: {
        paper_type: 'alevel_maths',
        board: 'AQA',
        module: 'All',
        topics: [],
        mix_sources: ['alevel_maths', 'alevel_fm', 'step'],
        step_level: 'STEP 1',
        target_marks: 100,
        num_questions: 12,
        set_name: 'Set A',
        paper_date: todayISO,
        include_solutions: true,
        working_space: true,
        aqa_spec_cross: true,
        pdf_format: 'aqa',
        subject_heading: 'MATHEMATICS',
        pdf_filename: 'kmaths_alevel_maths_set_a',
      },
    };
  }
  const saved = state.papersState;
  let tab = saved.tab || 'generator';
  let previewPaper = saved.previewPaper || null;
  let paperTrackFilter = saved.paperTrackFilter || '';
  let paperSearch = saved.paperSearch || '';
  let hubData = null;
  if (tab === 'resources') {
    hubData = await api('/api/resources-hub').catch(() => ({ locked: true, sections: [] }));
  }
  const genOpts = saved.genOpts;
  if (!Array.isArray(genOpts.topics)) genOpts.topics = [];
  if (!Array.isArray(genOpts.mix_sources) || !genOpts.mix_sources.length) {
    genOpts.mix_sources = ['alevel_maths', 'alevel_fm', 'step'];
  }
  if (!genOpts.pdf_format) genOpts.pdf_format = (['step', 'aea', 'interview'].includes(genOpts.paper_type) ? 'step_modern' : 'aqa');
  if (genOpts.subject_heading === undefined) {
    genOpts.subject_heading = genOpts.paper_type === 'alevel_fm' ? 'FURTHER MATHEMATICS' : (genOpts.paper_type === 'mixed_all' ? 'MATHEMATICS & STEP' : 'MATHEMATICS');
  }
  if (genOpts.pdf_filename === undefined) genOpts.pdf_filename = `kmaths_${genOpts.paper_type}_${(genOpts.set_name || 'set').toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;

  const getPaperConfig = () => {
    const pt = genOpts.paper_type;
    if (pt === 'step') {
      const c = getCascadingOptions({ track: 'step', board: 'STEP', module: genOpts.module === 'All' ? '' : genOpts.module });
      const mods = ['All', ...c.modules];
      if (!mods.includes(genOpts.module)) genOpts.module = 'All';
      genOpts.board = 'STEP';
      const tc = getCascadingOptions({ track: 'step', board: 'STEP', module: genOpts.module === 'All' ? '' : genOpts.module });
      const validIds = new Set(tc.topics.map((t) => t.id));
      genOpts.topics = genOpts.topics.filter((id) => validIds.has(id));
      return { boardLocked: true, boards: [{ val: 'STEP', label: 'Cambridge STEP' }], moduleLocked: false, modules: mods, topicLocked: false, topics: tc.topics, useCount: true, maxCount: 14 };
    }
    if (pt === 'aea') {
      genOpts.board = 'Edexcel AEA';
      genOpts.module = 'Pure';
      const tc = getCascadingOptions({ track: 'aea', board: 'Edexcel AEA', module: 'Pure' });
      const validIds = new Set(tc.topics.map((t) => t.id));
      genOpts.topics = genOpts.topics.filter((id) => validIds.has(id));
      return { boardLocked: true, boards: [{ val: 'Edexcel AEA', label: 'Edexcel AEA' }], moduleLocked: true, modules: ['Pure'], topicLocked: false, topics: tc.topics, useCount: true, maxCount: 8 };
    }
    if (pt === 'mixed_all') {
      const srcs = genOpts.mix_sources;
      const bSet = new Set();
      const mSet = new Set(['All']);
      const seenTid = new Set();
      const unionTopics = [];
      const effBForCascade = (b) => (['AQA', 'Edexcel', 'OCR'].includes(b) ? b : '');
      srcs.forEach((tr) => {
        const cB = getCascadingOptions({ track: tr });
        cB.boards.forEach((b) => {
          if (['AQA', 'Edexcel', 'OCR'].includes(b)) bSet.add(b);
        });
        const eb = (tr === 'alevel_maths' || tr === 'alevel_fm') ? effBForCascade(genOpts.board) : '';
        const cM = getCascadingOptions({ track: tr, board: eb });
        cM.modules.forEach((m) => mSet.add(m));
        const em = genOpts.module === 'All' || !cM.modules.includes(genOpts.module) ? '' : genOpts.module;
        const cT = getCascadingOptions({ track: tr, board: eb, module: em });
        cT.topics.forEach((tp) => {
          if (!seenTid.has(tp.id)) {
            seenTid.add(tp.id);
            unionTopics.push(tp);
          }
        });
      });
      const boardsList = [
        ...['AQA', 'Edexcel', 'OCR'].filter((b) => bSet.has(b)).map((b) => ({ val: b, label: `${b} Focus` })),
        { val: 'Any', label: 'Mixed Boards' },
      ];
      if (!boardsList.some((x) => x.val === genOpts.board)) genOpts.board = 'AQA';
      const modsList = Array.from(mSet);
      if (!modsList.includes(genOpts.module)) genOpts.module = 'All';
      genOpts.topics = genOpts.topics.filter((id) => seenTid.has(id));
      return {
        boardLocked: false,
        boards: boardsList,
        moduleLocked: modsList.length <= 1,
        modules: modsList,
        topicLocked: false,
        topics: unionTopics,
        showTrackPrefix: true,
        useCount: false,
      };
    }
    // alevel_maths | alevel_fm | interview
    const c1 = getCascadingOptions({ track: pt });
    const validBoards = [...c1.boards, 'Any'];
    if (!validBoards.includes(genOpts.board)) {
      genOpts.board = validBoards.includes('AQA') ? 'AQA' : (pt === 'interview' ? 'Any' : validBoards[0]);
    }
    const effBoard = genOpts.board === 'Any' ? '' : genOpts.board;
    const c2 = getCascadingOptions({ track: pt, board: effBoard });
    const mods = c2.modules.length > 1 ? ['All', ...c2.modules] : c2.modules;
    if (!mods.includes(genOpts.module)) genOpts.module = mods[0] || 'All';
    const effMod = genOpts.module === 'All' ? '' : genOpts.module;
    const c3 = getCascadingOptions({ track: pt, board: effBoard, module: effMod });
    const validIds = new Set(c3.topics.map((t) => t.id));
    genOpts.topics = genOpts.topics.filter((id) => validIds.has(id));
    const boardOptions = [
      ...c1.boards.map((b) => ({ val: b, label: b })),
      { val: 'Any', label: pt === 'interview' ? 'All Oxbridge Sources' : 'Mixed Boards' },
    ];
    return {
      boardLocked: false,
      boards: boardOptions,
      moduleLocked: c2.modules.length <= 1,
      modules: mods,
      topicLocked: false,
      topics: c3.topics,
      useCount: pt === 'interview',
      maxCount: 12,
    };
  };

  const resetPreview = () => {
    previewPaper = null;
    saved.previewPaper = null;
  };

  const render = () => {
    const cfg = getPaperConfig();
    const filteredPapers = papers.filter((p) => !paperTrackFilter || p.track === paperTrackFilter);

    const styleBadge = genOpts.pdf_format === 'step_modern'
      ? 'PDF Template: 2010+ STEP 12pt Computer Modern Serif · kmaths Cover'
      : 'PDF Template: Exact AQA 7357/7367 Sans-Serif · Box Border + Working Lines';

    const idxTracksPresent = [
      ['step', 'STEP Papers'],
      ['aea', 'AEA Papers'],
      ['alevel_fm', 'Further Maths & IAL FM'],
      ['alevel_maths', 'A-Level & IAL Maths'],
      ['interview', 'Oxbridge Interviews'],
      ['cambridge_ia', 'Cambridge IA'],
    ].filter(([tid]) => papers.some((p) => p.track === tid));

    container.innerHTML = `
      <div class="flex items-center justify-between wrap gap-2 mb-3">
        <div class="tabs">
          <button class="tab-btn ${tab === 'generator' ? 'active' : ''}" data-ptab="generator">kmaths Paper Generator</button>
          <button class="tab-btn ${tab === 'index' ? 'active' : ''}" data-ptab="index">Past Papers Index (${papers.length})</button>
          <button class="tab-btn ${tab === 'resources' ? 'active' : ''}" data-ptab="resources">Resource Hub</button>
        </div>
      </div>

      ${tab === 'generator' ? `
        <div class="preset-grid mb-3">
          ${[
            ['alevel_fm', 'Further Maths', 'AQA 7367 box format · cross-board spec'],
            ['alevel_maths', 'A-Level Maths', 'AQA 7357 box format · working lines'],
            ['step', 'Cambridge STEP', 'Computer Modern Serif · authentic layout'],
            ['mixed_all', 'Custom Mixed', 'Combine STEP, FM, Maths & Interviews'],
          ].map(([pid, ptitle, psub]) => `
            <button type="button" class="preset-card ${genOpts.paper_type === pid ? 'active' : ''}" data-preset-ptype="${pid}">
              <span class="preset-card-title">${ptitle}</span>
              <span class="preset-card-sub">${psub}</span>
            </button>
          `).join('')}
        </div>
        <div class="card mb-3">
          <div class="flex items-center justify-between wrap gap-2">
            <div style="font-weight:600;font-size:15px;">Paper Builder</div>
            <span class="badge blue">${escHtml(styleBadge)}</span>
          </div>
          <div class="section-sub mb-2 mt-1">A-Level Maths &amp; Further Maths papers typeset in authentic AQA exam format; STEP &amp; Interview papers render in Computer Modern Serif.</div>

          <div class="grid-3 mt-2">
            <div>
              <label style="font-size:12px;font-weight:600;">Paper Type</label>
              <select id="gen-type" style="width:100%;margin-top:4px;">
                <option value="alevel_maths" ${genOpts.paper_type === 'alevel_maths' ? 'selected' : ''}>A-Level Maths Paper (Strict)</option>
                <option value="alevel_fm" ${genOpts.paper_type === 'alevel_fm' ? 'selected' : ''}>A-Level Further Maths Paper (Strict)</option>
                <option value="step" ${genOpts.paper_type === 'step' ? 'selected' : ''}>STEP Paper (2010+ Font)</option>
                <option value="aea" ${genOpts.paper_type === 'aea' ? 'selected' : ''}>AEA Paper</option>
                <option value="interview" ${genOpts.paper_type === 'interview' ? 'selected' : ''}>Oxbridge Interview Sheet (Computer Modern)</option>
                <option value="mixed_all" ${genOpts.paper_type === 'mixed_all' ? 'selected' : ''}>Custom Mixed Paper (Choose Sources &amp; Topics)</option>
              </select>
            </div>
            <div>
              <label style="font-size:12px;font-weight:600;">Set Name (Cover Header)</label>
              <input type="text" id="gen-set-name" value="${escHtml(genOpts.set_name)}" placeholder="e.g. Set A, December Mock" style="width:100%;margin-top:4px;" />
            </div>
            <div>
              <label style="font-size:12px;font-weight:600;">PDF Format Style</label>
              <select id="gen-pdf-format" style="width:100%;margin-top:4px;">
                <option value="aqa" ${genOpts.pdf_format === 'aqa' ? 'selected' : ''}>AQA Exam Paper Format (7357 / 7367)</option>
                <option value="step_modern" ${genOpts.pdf_format === 'step_modern' ? 'selected' : ''}>STEP Paper Format (Modern Font)</option>
              </select>
            </div>
            <div>
              <label style="font-size:12px;font-weight:600;">Subject Title on Cover</label>
              <input type="text" id="gen-subj-head" list="gen-subj-list" value="${escHtml(genOpts.subject_heading)}" placeholder="e.g. FURTHER MATHEMATICS" style="width:100%;margin-top:4px;" />
              <datalist id="gen-subj-list">
                <option value="MATHEMATICS"></option>
                <option value="FURTHER MATHEMATICS"></option>
                <option value="FURTHER MATHEMATICS (PURE)"></option>
                <option value="FURTHER MATHEMATICS (STATISTICS)"></option>
                <option value="FURTHER MATHEMATICS (DISCRETE)"></option>
                <option value="MATHEMATICS &amp; STEP"></option>
              </datalist>
            </div>
            <div>
              <label style="font-size:12px;font-weight:600;">PDF File Name (.pdf)</label>
              <input type="text" id="gen-pdf-fname" value="${escHtml(genOpts.pdf_filename)}" placeholder="e.g. aqa_fm_paper_1" style="width:100%;margin-top:4px;" />
            </div>
            <div>
              <label style="font-size:12px;font-weight:600;">Paper Date (Cover Page)</label>
              <input type="date" id="gen-date" value="${escHtml(genOpts.paper_date)}" style="width:100%;margin-top:4px;" />
            </div>
            <div>
              <label style="font-size:12px;font-weight:600;">Exam Board / Source</label>
              <select id="gen-board" style="width:100%;margin-top:4px;" ${cfg.boardLocked ? 'disabled' : ''}>
                ${cfg.boards.map((b) => `<option value="${escHtml(b.val)}" ${genOpts.board === b.val ? 'selected' : ''}>${escHtml(b.label)}</option>`).join('')}
              </select>
            </div>
            <div>
              <label style="font-size:12px;font-weight:600;">Module</label>
              <select id="gen-module" style="width:100%;margin-top:4px;" ${cfg.moduleLocked ? 'disabled' : ''}>
                ${cfg.modules.map((m) => `<option value="${escHtml(m)}" ${genOpts.module === m ? 'selected' : ''}>${m === 'All' ? 'All Modules' : escHtml(m)}</option>`).join('')}
              </select>
            </div>
            <div>
              <label style="font-size:12px;font-weight:600;">Topics (Optional — pick one or more)</label>
              <div id="gen-topic-wrap" style="margin-top:4px;"></div>
            </div>
            <div>
              <label style="font-size:12px;font-weight:600;">${cfg.useCount ? 'Number of Questions' : 'Target Marks'}</label>
              ${cfg.useCount ? `
                <input type="number" id="gen-numq" min="2" max="${cfg.maxCount || 14}" value="${Math.min(genOpts.num_questions, cfg.maxCount || 14)}" style="width:100%;margin-top:4px;" />
              ` : `
                <input type="number" id="gen-marks" min="20" max="160" value="${genOpts.target_marks}" style="width:100%;margin-top:4px;" />
              `}
            </div>
            ${(genOpts.paper_type === 'step' || (genOpts.paper_type === 'mixed_all' && genOpts.mix_sources.includes('step'))) ? `
              <div>
                <label style="font-size:12px;font-weight:600;">STEP Level</label>
                <select id="gen-step-lvl" style="width:100%;margin-top:4px;">
                  <option value="Any" ${genOpts.step_level === 'Any' ? 'selected' : ''}>Any STEP (1 / 2 / 3)</option>
                  <option value="Accessible" ${genOpts.step_level === 'Accessible' ? 'selected' : ''}>Accessible / Everyday STEP</option>
                  <option value="STEP 1" ${genOpts.step_level === 'STEP 1' ? 'selected' : ''}>STEP 1</option>
                  <option value="STEP 2" ${genOpts.step_level === 'STEP 2' ? 'selected' : ''}>STEP 2</option>
                  <option value="STEP 3" ${genOpts.step_level === 'STEP 3' ? 'selected' : ''}>STEP 3</option>
                </select>
              </div>
            ` : '<div></div>'}
            <div class="flex items-center gap-3 wrap" style="padding-top:20px;font-size:13px;">
              <label><input type="checkbox" id="gen-sols" ${genOpts.include_solutions ? 'checked' : ''} /> Include Solutions</label>
              <label><input type="checkbox" id="gen-space" ${genOpts.working_space ? 'checked' : ''} /> Working Space</label>
              ${genOpts.board === 'AQA' && (genOpts.paper_type === 'alevel_maths' || genOpts.paper_type === 'alevel_fm' || (genOpts.paper_type === 'mixed_all' && (genOpts.mix_sources.includes('alevel_maths') || genOpts.mix_sources.includes('alevel_fm')))) ? `
                <label title="Pull compatible Edexcel/OCR/IAL/AEA Pure questions following the AQA spec"><input type="checkbox" id="gen-aqa-spec" ${genOpts.aqa_spec_cross ? 'checked' : ''} /> Include AQA-spec cross-board</label>
              ` : ''}
            </div>
          </div>

          ${genOpts.paper_type === 'mixed_all' ? `
            <div class="mt-2" style="padding:10px 12px;border-radius:8px;background:var(--surface-subtle);border:1px solid var(--border);">
              <div style="font-size:12px;font-weight:600;margin-bottom:6px;">Choose Where Questions Come From:</div>
              <div class="flex items-center gap-3 wrap" style="font-size:13px;">
                ${[
                  ['alevel_maths', 'A-Level Maths'],
                  ['alevel_fm', 'A-Level Further Maths'],
                  ['step', 'STEP'],
                  ['aea', 'Edexcel AEA'],
                  ['interview', 'Oxbridge Interviews'],
                  ['cambridge_ia', 'Cambridge IA'],
                ].map(([sid, slbl]) => `
                  <label><input type="checkbox" data-mix-src="${sid}" ${genOpts.mix_sources.includes(sid) ? 'checked' : ''} /> ${slbl}</label>
                `).join('')}
              </div>
            </div>
          ` : ''}

          <div class="mt-3 flex gap-2 wrap">
            <button class="btn-primary" id="gen-preview-btn">Preview Paper Selection</button>
            <button class="btn" id="gen-sit-online-btn">Do Paper Online</button>
            <button class="btn" id="gen-direct-pdf-btn">Generate &amp; Download kmaths PDF</button>
          </div>
        </div>

        ${previewPaper ? `
          <div class="card">
            <div class="flex items-center justify-between wrap gap-2 mb-2">
              <div>
                <div style="font-weight:600;font-size:15.5px;">kmaths Papers: ${escHtml(previewPaper.title)} (${escHtml(previewPaper.set_name || genOpts.set_name)})</div>
                <div class="section-sub">${escHtml(previewPaper.subtitle)} · ${escHtml(previewPaper.paper_date || genOpts.paper_date)} · ${previewPaper.duration_label} · ${previewPaper.total_marks} marks (${previewPaper.questions.length} questions)</div>
                ${previewPaper.note ? `<div class="badge warn mt-1">${escHtml(previewPaper.note)}</div>` : ''}
              </div>
              <div class="flex gap-2">
                <button class="btn-primary" id="run-preview-timed-btn">Do This Paper Online</button>
                <button class="btn" id="dl-preview-pdf-btn">Download This PDF</button>
              </div>
            </div>
            <div class="grid-2 mt-2">
              ${previewPaper.questions.map((q, idx) => `
                <div class="card" style="padding:12px 14px;">
                  <div class="flex items-center justify-between gap-2">
                    <span class="badge blue">Q${idx + 1} · ${escHtml(trackLabel(q.track))} (${escHtml(q.board || '')})</span>
                    <span class="badge">${q.marks} marks · ${escHtml(diffLabel(q.difficulty))}</span>
                  </div>
                  <div class="mt-1" style="font-weight:600;font-size:13.5px;">${escHtml(q.title)}</div>
                  <div class="muted" style="font-size:12px;">${escHtml(q.topic_info?.name || q.topic)} · ${q.render_mode === 'modern_latex' ? 'LaTeX Typeset' : 'Scan Crop'}</div>
                  <div class="mt-2 flex gap-2">
                    <button class="btn-ghost btn-sm" data-open-qid="${escHtml(q.id)}">Open</button>
                    <button class="btn-ghost btn-sm" data-remove-idx="${idx}">Remove</button>
                  </div>
                </div>
              `).join('')}
            </div>
          </div>
        ` : ''}
      ` : ''}
      ${tab === 'index' ? `
        <div class="card">
          <div class="flex items-center justify-between wrap gap-2 mb-3">
            <div style="font-weight:600;">Past Papers Index (STEP 1987–2026, AEA, A-Level &amp; IAL FM)</div>
            <div class="flex items-center gap-2 wrap">
              <input type="search" id="idx-paper-search" placeholder="Search paper title or year..." value="${escHtml(paperSearch)}" style="min-width:210px;" />
              <select id="idx-track-filter">
                <option value="">All Papers</option>
                ${idxTracksPresent.map(([tid, label]) => `<option value="${escHtml(tid)}" ${paperTrackFilter === tid ? 'selected' : ''}>${escHtml(label)}</option>`).join('')}
              </select>
            </div>
          </div>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Paper</th>
                  <th>Year</th>
                  <th>Questions</th>
                  <th>PDFs &amp; Mark Schemes</th>
                  <th>Practice</th>
                </tr>
              </thead>
              <tbody id="idx-papers-tbody"></tbody>
            </table>
          </div>
        </div>
      ` : ''}
      ${tab === 'resources' ? `
        <div class="card">
          <div class="flex items-center justify-between wrap gap-2 mb-3">
            <div>
              <div style="font-weight:600;font-size:15px;">kmaths Resource Hub</div>
              <div class="section-sub">Private collection of Maths, Further Maths, STEP, TMUA, MAT &amp; Olympiad drives and papers.</div>
            </div>
            <input type="search" id="hub-search" disabled placeholder="Locked — contact kuche20@oakgrove.school" style="min-width:270px;opacity:0.65;cursor:not-allowed;" />
          </div>
          <div id="hub-results-wrap"></div>
        </div>
      ` : ''}
    `;

    container.querySelectorAll('[data-ptab]').forEach((b) => {
      b.addEventListener('click', async () => {
        tab = b.dataset.ptab;
        saved.tab = tab;
        if (tab === 'resources' && !hubData) {
          hubData = await api('/api/resources-hub').catch(() => ({ locked: true, sections: [] }));
        }
        render();
      });
    });

    if (tab === 'generator') {
      container.querySelectorAll('[data-preset-ptype]').forEach((b) => {
        b.addEventListener('click', () => {
          const sel = container.querySelector('#gen-type');
          if (sel) {
            sel.value = b.dataset.presetPtype;
            sel.dispatchEvent(new Event('change'));
          }
        });
      });
      container.querySelector('#gen-type').addEventListener('change', (e) => {
        genOpts.paper_type = e.target.value;
        genOpts.topics = [];
        genOpts.module = 'All';
        if (genOpts.paper_type === 'step') genOpts.num_questions = 12;
        else if (genOpts.paper_type === 'aea') genOpts.num_questions = 7;
        else if (genOpts.paper_type === 'interview') genOpts.num_questions = 5;
        genOpts.target_marks = genOpts.paper_type === 'step' ? 120 : 100;
        genOpts.working_space = (genOpts.paper_type === 'alevel_maths' || genOpts.paper_type === 'alevel_fm');
        genOpts.pdf_format = ['step', 'aea', 'interview'].includes(genOpts.paper_type) ? 'step_modern' : 'aqa';
        genOpts.subject_heading = genOpts.paper_type === 'alevel_fm'
          ? 'FURTHER MATHEMATICS'
          : (genOpts.paper_type === 'mixed_all' ? 'MATHEMATICS & STEP' : 'MATHEMATICS');
        genOpts.pdf_filename = `kmaths_${genOpts.paper_type}_${(genOpts.set_name || 'set').toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;
        resetPreview();
        render();
      });
      container.querySelector('#gen-set-name').addEventListener('input', (e) => {
        genOpts.set_name = e.target.value;
        resetPreview();
      });
      container.querySelector('#gen-pdf-format')?.addEventListener('change', (e) => {
        genOpts.pdf_format = e.target.value;
        render();
      });
      container.querySelector('#gen-subj-head')?.addEventListener('input', (e) => {
        genOpts.subject_heading = e.target.value;
      });
      container.querySelector('#gen-pdf-fname')?.addEventListener('input', (e) => {
        genOpts.pdf_filename = e.target.value;
      });
      container.querySelector('#gen-date').addEventListener('change', (e) => {
        genOpts.paper_date = e.target.value;
        resetPreview();
      });
      container.querySelector('#gen-board').addEventListener('change', (e) => {
        genOpts.board = e.target.value;
        resetPreview();
        render();
      });
      container.querySelector('#gen-module').addEventListener('change', (e) => {
        genOpts.module = e.target.value;
        resetPreview();
        render();
      });
      mountMultiTopicCombobox(container.querySelector('#gen-topic-wrap'), {
        topics: cfg.topics,
        values: cfg.topicLocked ? [] : genOpts.topics,
        placeholder: `All Topics (${cfg.topics.length}) — type to add...`,
        disabled: cfg.topicLocked,
        showTrackPrefix: Boolean(cfg.showTrackPrefix),
        onChange: (topicIds) => {
          genOpts.topics = topicIds;
          resetPreview();
          render();
        },
      });
      container.querySelectorAll('[data-mix-src]').forEach((cb) => {
        cb.addEventListener('change', () => {
          const checked = Array.from(container.querySelectorAll('[data-mix-src]:checked')).map((el) => el.dataset.mixSrc);
          if (!checked.length) {
            cb.checked = true;
            toast('Select at least one source for a mixed paper.');
            return;
          }
          genOpts.mix_sources = checked;
          resetPreview();
          render();
        });
      });
      container.querySelector('#gen-marks')?.addEventListener('change', (e) => {
        genOpts.target_marks = Number(e.target.value);
        resetPreview();
      });
      container.querySelector('#gen-numq')?.addEventListener('change', (e) => {
        genOpts.num_questions = Number(e.target.value);
        resetPreview();
      });
      container.querySelector('#gen-step-lvl')?.addEventListener('change', (e) => {
        genOpts.step_level = e.target.value;
        resetPreview();
      });
      container.querySelector('#gen-sols')?.addEventListener('change', (e) => { genOpts.include_solutions = e.target.checked; });
      container.querySelector('#gen-space')?.addEventListener('change', (e) => { genOpts.working_space = e.target.checked; });
      container.querySelector('#gen-aqa-spec')?.addEventListener('change', (e) => {
        genOpts.aqa_spec_cross = e.target.checked;
        resetPreview();
      });

      const fetchPreview = async () => {
        previewPaper = await api('/api/pdf/generate-paper', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...genOpts, preview_only: true }),
        });
        saved.previewPaper = previewPaper;
        return previewPaper;
      };

      const launchOnlinePaper = (paper) => {
        if (!paper?.questions?.length) {
          toast('No matching questions found for this configuration.');
          return;
        }
        navigate('timed_exam', {
          questionIds: paper.questions.map((q) => q.id),
          title: paper.title,
          subtitle: paper.subtitle,
          setName: paper.set_name || genOpts.set_name,
          paperType: paper.paper_type || genOpts.paper_type,
          durationLabel: paper.duration_label,
          paperDate: paper.paper_date || genOpts.paper_date,
          board: paper.board || genOpts.board,
        });
      };

      container.querySelector('#gen-preview-btn').addEventListener('click', async () => {
        await fetchPreview();
        render();
      });

      container.querySelector('#gen-sit-online-btn').addEventListener('click', async () => {
        const p = await fetchPreview();
        launchOnlinePaper(p);
      });

      const triggerDownload = async (customIds = null) => {
        const directBtn = container.querySelector('#gen-direct-pdf-btn');
        const prevBtn = container.querySelector('#dl-preview-pdf-btn');
        const origDirect = directBtn?.textContent;
        const origPrev = prevBtn?.textContent;
        if (directBtn) { directBtn.disabled = true; directBtn.textContent = 'Generating PDF...'; }
        if (prevBtn) { prevBtn.disabled = true; prevBtn.textContent = 'Generating PDF...'; }
        try {
          const body = customIds && previewPaper
            ? { ...genOpts, question_ids: customIds, title: previewPaper.title, subtitle: previewPaper.subtitle, duration_label: previewPaper.duration_label }
            : genOpts;
          const res = await fetch('/api/pdf/generate-paper', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          });
          if (!res.ok) throw new Error('Could not generate kmaths PDF.');
          const blob = await res.blob();
          if (!blob || blob.size < 100) throw new Error('Generated PDF was empty.');
          const safeFile = (genOpts.pdf_filename || `kmaths_${genOpts.paper_type}_${genOpts.set_name || 'set'}`)
            .trim()
            .replace(/\.pdf$/i, '')
            .replace(/[^a-z0-9_-]+/gi, '_') || 'kmaths_paper';
          downloadBlobFile(blob, `${safeFile}.pdf`);
          toast('kmaths PDF paper downloaded.');
        } catch (err) {
          toast(err?.message || 'Could not generate kmaths PDF.');
        } finally {
          if (directBtn) { directBtn.disabled = false; directBtn.textContent = origDirect || 'Download PDF Paper'; }
          if (prevBtn) { prevBtn.disabled = false; prevBtn.textContent = origPrev || 'Download Preview as PDF'; }
        }
      };

      container.querySelector('#gen-direct-pdf-btn').addEventListener('click', () => triggerDownload(null));
      container.querySelector('#dl-preview-pdf-btn')?.addEventListener('click', () => {
        triggerDownload(previewPaper.questions.map((q) => q.id));
      });
      container.querySelector('#run-preview-timed-btn')?.addEventListener('click', () => {
        launchOnlinePaper(previewPaper);
      });

      container.querySelectorAll('[data-open-qid]').forEach((b) => {
        b.addEventListener('click', () => navigate('solve', { qid: b.dataset.openQid, sourceMode: 'explore' }));
      });
      container.querySelectorAll('[data-remove-idx]').forEach((b) => {
        b.addEventListener('click', () => {
          previewPaper.questions.splice(Number(b.dataset.removeIdx), 1);
          previewPaper.total_marks = previewPaper.questions.reduce((acc, q) => acc + (q.marks || 20), 0);
          saved.previewPaper = previewPaper;
          render();
        });
      });
    } else if (tab === 'index') {
      const renderIndexRows = () => {
        const tbody = container.querySelector('#idx-papers-tbody');
        if (!tbody) return;
        const ql = paperSearch.trim().toLowerCase();
        const list = papers.filter((p) => (!paperTrackFilter || p.track === paperTrackFilter)
          && (!ql || `${p.title} ${p.year} ${p.board || ''} ${p.track}`.toLowerCase().includes(ql)));
        tbody.innerHTML = list.map((p) => `
          <tr>
            <td style="font-weight:600;">${escHtml(p.title)} ${p.scanned ? '<span class="badge">Scan</span>' : ''}</td>
            <td>${p.year}</td>
            <td>${p.question_ids?.length || 0}</td>
            <td>
              <div class="flex gap-2 wrap">
                <a class="btn btn-sm" href="/api/source-pdf?rel=${encodeURIComponent(p.pdf_rel)}" target="_blank">Paper PDF ↗</a>
                ${(p.aux_pdfs || []).map((a) => `<a class="btn-ghost btn-sm" href="/api/source-pdf?rel=${encodeURIComponent(a.pdf_rel)}" target="_blank">${escHtml(a.label)} ↗</a>`).join('')}
              </div>
            </td>
            <td>
              ${(p.question_ids?.length || 0) >= 1
                ? `<button class="btn-primary btn-sm" data-launch-paper="${escHtml(p.id)}" data-launch-track="${escHtml(p.track)}">${p.track === 'step' && p.question_ids.length >= 6 ? '3h Timed Mock' : 'Sit Online'}</button>`
                : `<span class="muted" style="font-size:12px;">PDF Ready</span>`}
            </td>
          </tr>
        `).join('') || '<tr><td colspan="5" class="muted" style="padding:18px 12px;">No matching papers found.</td></tr>';
        tbody.querySelectorAll('[data-launch-paper]').forEach((b) => {
          b.addEventListener('click', () => navigate('timed_exam', {
            paperId: b.dataset.launchPaper,
            paperType: b.dataset.launchTrack || '',
          }));
        });
      };
      renderIndexRows();
      container.querySelector('#idx-paper-search')?.addEventListener('input', (e) => {
        paperSearch = e.target.value;
        saved.paperSearch = paperSearch;
        renderIndexRows();
      });
      container.querySelector('#idx-track-filter').addEventListener('change', (e) => {
        paperTrackFilter = e.target.value;
        saved.paperTrackFilter = paperTrackFilter;
        renderIndexRows();
      });
    } else if (tab === 'resources') {
      const wrap = container.querySelector('#hub-results-wrap');
      if (wrap) {
        wrap.innerHTML = renderPrivateResourceHubHtml(hubData);
        bindPrivateResourceHubEvents(wrap);
      }
    }
  };

  render();
}
