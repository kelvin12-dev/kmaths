import {
  api,
  diffLabel,
  downloadBlobFile,
  escHtml,
  formatMarkdownMath,
  getQuestionScans,
  ICONS,
  navigate,
  openImageLightbox,
  openPdfExportModal,
  openQuestionInSolve,
  renderMathIn,
  renderQuestionPreviewHtml,
  resolveScanUrl,
  saveViewStates,
  state,
  toast,
} from '../app.js?v=20261229212718';
import { copyQuestionScreenshot } from '../screenshot_copy.js?v=20261229212718';

function moduleSortKey(m) {
  const f = /^fnd_a(\d+)$/.exec(m.id || '');
  if (f) return [0, Number(f[1]), m.title || ''];
  if (m.id === 'fnd_pure1') return [1, 0, m.title || ''];
  if (m.id === 'fnd_mech1') return [1, 1, m.title || ''];
  if (m.id === 'fnd_stats1') return [1, 2, m.title || ''];
  if (m.id === 'fnd_trig_reduction') return [2, 0, m.title || ''];
  if (m.id === 'fnd_misc') return [3, 0, m.title || ''];
  return [4, 0, m.title || ''];
}

function compareModules(a, b) {
  const ka = moduleSortKey(a);
  const kb = moduleSortKey(b);
  return ka[0] - kb[0] || ka[1] - kb[1] || String(ka[2]).localeCompare(String(kb[2]));
}

export async function renderSiklosView(container, params = {}) {
  const res = await api('/api/siklos-modules');
  const rawModules = res.modules || [];
  const itemsById = res.items_by_id || {};

  if (!state.siklosState) {
    state.siklosState = {
      activeTab: 'siklos_core',
      activeModuleId: '',
      topicFilter: '',
      selectedApmTopics: [],
      searchQ: '',
      showNotes: false,
      selectedIds: [],
    };
  }
  const st = state.siklosState;
  const selectedIds = new Set(Array.isArray(st.selectedIds) ? st.selectedIds : []);
  const selectedApmTopics = new Set(Array.isArray(st.selectedApmTopics) ? st.selectedApmTopics : []);
  if (params.tab) {
    if (params.tab !== st.activeTab) {
      st.activeTab = params.tab;
      st.activeModuleId = params.moduleId || '';
      st.topicFilter = '';
      st.selectedApmTopics = [];
      selectedApmTopics.clear();
      st.showNotes = false;
    }
  }
  if (params.moduleId) {
    st.activeModuleId = params.moduleId;
  }
  if (params.topic !== undefined) {
    st.topicFilter = params.topic;
    st.activeModuleId = '';
  }

  let activeTab = st.activeTab || 'siklos_core';
  let activeModuleId = st.activeModuleId || '';
  let topicFilter = st.topicFilter || '';
  let searchQ = st.searchQ || '';
  let showNotes = Boolean(st.showNotes);

  const getApmModule = () => rawModules.find((m) => m.id === 'siklos_apm_book') || null;
  const getApmSections = () => getApmModule()?.apm_sections || [];
  const getAllApmTopicsFlat = () => getApmSections().flatMap((sec) => (sec.topics || []).map((t) => ({ ...t, sectionTitle: sec.title, sectionSubtitle: sec.subtitle })));

  const formatLinkedStep = (lid) => {
    const m = /^step_(\d)_(\d{4})_q(\d+)$/i.exec(lid || '');
    return m ? `${m[2]} STEP ${m[1]} Q${Number(m[3])}` : lid;
  };
  const getQStatus = (q) => {
    const qsMap = state.bootstrap?.question_status || {};
    return qsMap[q.id] || (q.linked_step_id ? qsMap[q.linked_step_id] : null) || null;
  };

  const syncSaved = () => {
    st.activeTab = activeTab;
    st.activeModuleId = activeModuleId;
    st.topicFilter = topicFilter;
    st.selectedApmTopics = Array.from(selectedApmTopics);
    st.searchQ = searchQ;
    st.showNotes = showNotes;
    st.selectedIds = Array.from(selectedIds);
    saveViewStates();
  };

  const syncSelectionBar = () => {
    const selPdfBtn = container.querySelector('#sik-sel-pdf-btn');
    if (selPdfBtn) {
      selPdfBtn.textContent = `Selected PDF (${selectedIds.size})`;
      selPdfBtn.disabled = selectedIds.size === 0;
    }
    let bar = container.querySelector('#sik-float-bar');
    if (selectedIds.size > 0) {
      if (!bar) {
        bar = document.createElement('div');
        bar.id = 'sik-float-bar';
        bar.className = 'floating-selection-bar';
        container.appendChild(bar);
      }
      bar.innerHTML = `
        <span style="font-weight:600;">${selectedIds.size} selected</span>
        <button type="button" class="btn-ghost btn-sm" id="sik-float-clear">Clear</button>
        <button type="button" class="btn btn-sm" id="sik-float-online">Sit Online</button>
        <button type="button" class="btn-primary btn-sm" id="sik-float-pdf">Download PDF</button>
      `;
      bar.querySelector('#sik-float-clear')?.addEventListener('click', () => {
        selectedIds.clear();
        syncSaved();
        resultsWrap.querySelectorAll('[data-sik-sel]').forEach((cb) => { cb.checked = false; });
        syncSelectionBar();
      });
      bar.querySelector('#sik-float-online')?.addEventListener('click', () => {
        syncSaved();
        navigate('timed_exam', {
          questionIds: Array.from(selectedIds),
          title: 'Selected Siklos & STEP Problems',
          subtitle: 'Custom Practice Selection',
          paperType: 'step',
          untimed: true,
        });
      });
      bar.querySelector('#sik-float-pdf')?.addEventListener('click', () => {
        downloadModulePdf(Array.from(selectedIds), 'Selected Siklos & STEP Practice', 'kmaths_siklos_selected');
      });
    } else if (bar) {
      bar.remove();
    }
  };

  const tabs = [
    { id: 'siklos_core', label: 'Siklos Book 1: Core' },
    { id: 'siklos_apm', label: 'Siklos Book 2: APM' },
    { id: 'foundation', label: 'STEP Foundation Modules' },
    { id: 'step2', label: 'STEP 2 Modules' },
    { id: 'step3', label: 'STEP 3 Modules' },
  ];

  const getGroupMods = () => rawModules.filter((m) => m.group === activeTab).slice().sort(compareModules);

  container.innerHTML = `
    <div class="card mb-2">
      <div class="flex items-center justify-between wrap gap-2">
        <div>
          <div style="font-weight:600;font-size:15.5px;">Stephen Siklos Books &amp; STEP Support Modules</div>
          <div class="section-sub">Both Siklos books, Foundation Assignments (1–25 + Trig Reduction), STEP 2 &amp; STEP 3 Modules — arranged by module with Original Scans, Modern Font, Hints, Solutions &amp; Post-Mortems.</div>
        </div>
      </div>
      <div class="tabs mt-3 wrap" id="sik-tabs">
        ${tabs.map((t) => `<button class="tab-btn ${activeTab === t.id ? 'active' : ''}" data-sik-tab="${t.id}">${escHtml(t.label)}</button>`).join('')}
      </div>
      <div class="flex items-center gap-2 wrap mt-2">
        <input type="search" id="sik-q" value="${escHtml(searchQ)}" placeholder="Search module, problem, topic, year, hint or post-mortem..." style="flex:1;min-width:230px;" />
        <select id="sik-mod-sel" style="min-width:220px;"></select>
        <select id="sik-topic-sel" style="min-width:190px;display:none;"></select>
        <button class="btn btn-sm" id="sik-notes-btn">${ICONS.book} Topic Notes</button>
        <button type="button" class="btn btn-sm" id="sik-sel-all-btn">Select All</button>
        <button type="button" class="btn-ghost btn-sm" id="sik-clear-sel-btn">Clear</button>
        <button type="button" class="btn btn-sm" id="sik-sel-pdf-btn" disabled>Selected PDF (0)</button>
        <button class="btn-primary btn-sm" id="sik-pdf-btn">Download Module PDF</button>
      </div>
    </div>
    <div id="sik-notes-box" class="card mb-2 hidden"></div>
    <div id="sik-results-wrap"></div>
  `;

  const modSel = container.querySelector('#sik-mod-sel');
  const topicSel = container.querySelector('#sik-topic-sel');
  const qInp = container.querySelector('#sik-q');
  const notesBox = container.querySelector('#sik-notes-box');
  const resultsWrap = container.querySelector('#sik-results-wrap');
  const notesBtn = container.querySelector('#sik-notes-btn');

  const downloadModulePdf = (qids, titleText, fileSlug, _triggerBtn) => {
    if (!qids.length) { toast('No questions to export.'); return; }
    openPdfExportModal({
      title: titleText || 'Siklos & STEP Module Practice',
      subtitle: 'STEP Support Programme & Siklos Modules',
      defaultFileName: fileSlug || 'kmaths_module',
      defaultFormat: 'step_modern',
      defaultSubject: 'MATHEMATICS',
      defaultWorkingSpace: false,
      onDownload: async (opts) => {
        const resp = await fetch('/api/pdf/worksheet', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            question_ids: qids,
            title: opts.title,
            subtitle: opts.subtitle,
            paper_type: 'step',
            pdf_format: opts.pdf_format,
            subject_heading: opts.subject_heading,
            pdf_filename: opts.pdf_filename,
            include_solutions: opts.include_solutions,
            working_space: opts.working_space,
          }),
        });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const blob = await resp.blob();
        downloadBlobFile(blob, `${opts.pdf_filename || fileSlug || 'kmaths_module'}.pdf`);
        toast('Module PDF downloaded.');
      },
    });
  };

  const syncModuleAndTopicControls = () => {
    const groupMods = getGroupMods();
    if (!groupMods.some((m) => m.id === activeModuleId)) {
      activeModuleId = groupMods.length === 1 ? groupMods[0].id : '';
    }
    modSel.innerHTML = (groupMods.length > 1 ? `<option value="">All Modules — Browse by Module (${groupMods.length})</option>` : '')
      + groupMods.map((m) => `<option value="${escHtml(m.id)}" ${activeModuleId === m.id ? 'selected' : ''}>${escHtml(m.title)} (${m.question_ids?.length || 0})</option>`).join('');

    // Show topic filter when inside a single book or single module with >= 2 distinct topics
    const pickedMods = activeModuleId ? groupMods.filter((m) => m.id === activeModuleId) : groupMods;
    const topicMap = new Map();
    for (const m of pickedMods) {
      for (const qid of (m.question_ids || [])) {
        const q = itemsById[qid];
        if (!q || !q.topic) continue;
        const name = q.topic_info?.name || q.topic;
        const cur = topicMap.get(q.topic) || { id: q.topic, name, count: 0 };
        cur.count += 1;
        topicMap.set(q.topic, cur);
      }
    }
    const isApmWithTopics = activeTab === 'siklos_apm' && getApmSections().length > 0;
    const topicList = Array.from(topicMap.values()).sort((a, b) => a.name.localeCompare(b.name));
    if (!isApmWithTopics && topicFilter && !topicMap.has(topicFilter)) topicFilter = '';

    if (isApmWithTopics) {
      const sections = getApmSections();
      const validIds = new Set(getAllApmTopicsFlat().map((t) => t.id));
      validIds.add('__ALL_PROBLEMS__');
      if (topicFilter && !validIds.has(topicFilter)) topicFilter = '';
      for (const tid of Array.from(selectedApmTopics)) {
        if (!validIds.has(tid) || tid === '__ALL_PROBLEMS__') selectedApmTopics.delete(tid);
      }
      topicSel.style.display = '';
      topicSel.innerHTML = `
        <option value="" ${topicFilter === '' ? 'selected' : ''}>All Topics — Topic Directory (${getAllApmTopicsFlat().length})</option>
        <option value="__ALL_PROBLEMS__" ${topicFilter === '__ALL_PROBLEMS__' ? 'selected' : ''}>All 77 Problems (WP1–P75 in Book Order)</option>
        ${sections.map((sec) => `
          <optgroup label="${escHtml(sec.title)}">
            ${(sec.topics || []).map((t) => `<option value="${escHtml(t.id)}" ${topicFilter === t.id ? 'selected' : ''}>${escHtml(t.title)} (${(t.question_ids || []).length})</option>`).join('')}
          </optgroup>
        `).join('')}
      `;
    } else if (groupMods.length === 1 || activeModuleId) {
      topicSel.style.display = topicList.length > 1 ? '' : 'none';
      topicSel.innerHTML = `<option value="">All Topics (${topicList.length})</option>`
        + topicList.map((t) => `<option value="${escHtml(t.id)}" ${topicFilter === t.id ? 'selected' : ''}>${escHtml(t.name)} (${t.count})</option>`).join('');
    } else {
      topicSel.style.display = 'none';
      topicFilter = '';
    }
    syncSaved();
  };

  const renderNotes = () => {
    const groupMods = getGroupMods();
    const chosen = activeModuleId
      ? groupMods.find((m) => m.id === activeModuleId)
      : (groupMods.length === 1 ? groupMods[0] : null);
    const hasNotes = Boolean(chosen && ((chosen.notes_images && chosen.notes_images.length) || (chosen.notes_text || '').trim()));
    if (notesBtn) {
      notesBtn.disabled = !hasNotes;
      notesBtn.style.opacity = hasNotes ? '1' : '0.45';
      notesBtn.title = hasNotes
        ? 'Show module teaching notes & overview'
        : (activeModuleId ? 'No separate notes sheet for this assignment — open any question for hints & discussion' : 'Open a module to view its Topic Notes');
    }
    if (!showNotes || !chosen || !hasNotes) {
      notesBox.classList.add('hidden');
      return;
    }
    notesBox.classList.remove('hidden');
    const noteImgs = (chosen.notes_images || []).map((rel) => resolveScanUrl(rel));
    notesBox.innerHTML = `
      <div class="flex items-center justify-between gap-2 mb-2">
        <div style="font-weight:700;font-size:15px;">${escHtml(chosen.level_label)}: ${escHtml(chosen.title)} — Notes &amp; Overview</div>
        <button class="btn-ghost btn-sm" id="sik-notes-close">✕ Hide Notes</button>
      </div>
      ${noteImgs.length ? `
        <div style="display:flex;flex-direction:column;gap:12px;">
          ${noteImgs.map((u, idx) => `<img src="${escHtml(u)}" alt="Notes Page ${idx + 1}" class="question-crop-img" data-lightbox="${escHtml(u)}" />`).join('')}
        </div>
      ` : `
        <div class="question-canvas latex-mode"><div class="math-prose">${formatMarkdownMath(chosen.notes_text || '')}</div></div>
      `}
    `;
    renderMathIn(notesBox);
    notesBox.querySelectorAll('[data-lightbox]').forEach((im) => {
      im.addEventListener('click', () => openImageLightbox(im.dataset.lightbox, `${chosen.title} — Notes`));
    });
    notesBox.querySelector('#sik-notes-close')?.addEventListener('click', () => {
      showNotes = false;
      syncSaved();
      renderNotes();
    });
  };

  const renderQuestionCard = (q, orderNum = null) => {
    const hasScan = getQuestionScans(q).length > 0;
    const ref = (q.siklos_refs || [])[0];
    const hasPM = Boolean(ref?.post_mortem);
    const hasHint = Boolean(q.hints?.length || ref?.comment);
    const hasSol = Boolean(q.solution_images?.length || q.latex_solution || q.solution_crops?.length);
    const qStat = getQStatus(q);
    const statusBadge = qStat
      ? (qStat.outcome === 'solved'
        ? `<span class="badge ok">✓ Solved (${qStat.marks}/${qStat.max_marks})</span>`
        : (qStat.outcome === 'partial'
          ? `<span class="badge warn">Partial (${qStat.marks}/${qStat.max_marks})</span>`
          : `<span class="badge warn">Retry (${qStat.marks}/${qStat.max_marks})</span>`))
      : '';
    const ordPrefix = q.apm_code ? `${q.apm_code} · ` : (orderNum != null ? `Q${orderNum} · ` : '');
    const spoilerSafe = state.bootstrap?.settings?.spoiler_safe === 'true';
    const checked = selectedIds.has(q.id);
    const apmTags = (activeTab === 'siklos_apm' && !spoilerSafe && Array.isArray(q.apm_topics) && q.apm_topics.length)
      ? `<div class="flex gap-1 wrap mt-1">${q.apm_topics.slice(0, 4).map((t) => `<span class="badge" style="font-size:10.5px;">${escHtml(t.title)}${t.note ? ` · ${escHtml(t.note)}` : ''}</span>`).join('')}${q.apm_topics.length > 4 ? `<span class="muted" style="font-size:10.5px;">+${q.apm_topics.length - 4}</span>` : ''}</div>`
      : '';
    return `
      <div class="card card-hover" data-open-qid="${escHtml(q.id)}">
        <div class="flex items-center justify-between gap-2">
          <div class="badge-row">
            <label class="flex items-center gap-1" style="cursor:pointer;font-size:12px;font-weight:600;margin-right:4px;" data-stop="1">
              <input type="checkbox" data-sik-sel="${escHtml(q.id)}" ${checked ? 'checked' : ''} />
            </label>
            <span class="badge blue">${escHtml(ordPrefix)}${escHtml(q.paper || 'STEP')}</span>
            ${statusBadge}
            ${spoilerSafe ? '' : `<span class="badge">${escHtml(diffLabel(q.difficulty || 3))}</span>`}
            ${hasSol ? '<span class="badge ok">Solution ✓</span>' : ''}
            ${hasHint ? '<span class="badge">Hints</span>' : ''}
            ${hasPM ? '<span class="badge warn">Post-Mortem</span>' : ''}
          </div>
          <div class="flex gap-1" data-stop="1">
            ${q.latex_question ? `<button class="btn-ghost btn-sm" data-copy-mode="modern_latex" data-copy-qid="${escHtml(q.id)}" title="Copy Modern Font PNG">${ICONS.copy} Modern</button>` : ''}
            ${hasScan ? `<button class="btn-ghost btn-sm" data-copy-mode="image" data-copy-qid="${escHtml(q.id)}" title="Copy Original Scan PNG">${ICONS.scan} Copy</button>` : ''}
          </div>
        </div>
        <div class="mt-2" style="font-weight:600;font-size:14.5px;">${escHtml(q.title)}</div>
        ${q.linked_step_id ? `<div class="muted mt-1" style="font-size:11.5px;color:var(--ok);font-weight:600;">Counts in Matrix: ${escHtml(formatLinkedStep(q.linked_step_id))}</div>` : ''}
        ${(!spoilerSafe && q.topic_info?.name && activeTab !== 'siklos_apm') ? `<div class="muted" style="font-size:12px;">${escHtml(q.topic_info.name)}</div>` : ''}
        ${apmTags}
        ${renderQuestionPreviewHtml(q)}
        <div class="mt-2 flex items-center justify-between">
          <span class="muted" style="font-size:11.5px;">${q.latex_question ? 'Original Scan &amp; Modern Font' : 'Typeset LaTeX Scan'}</span>
          <span style="color:var(--accent);font-size:13px;font-weight:600;">Solve →</span>
        </div>
      </div>
    `;
  };

  let visibleQuestions = [];
  const bindResultEvents = (groupMods) => {
    renderMathIn(resultsWrap);

    resultsWrap.querySelectorAll('[data-stop], [data-sik-sel]').forEach((el) => {
      el.addEventListener('click', (e) => e.stopPropagation());
    });
    resultsWrap.querySelectorAll('[data-sik-sel]').forEach((cb) => {
      cb.addEventListener('change', (e) => {
        if (e.target.checked) selectedIds.add(cb.dataset.sikSel);
        else selectedIds.delete(cb.dataset.sikSel);
        syncSaved();
        syncSelectionBar();
      });
    });
    syncSelectionBar();

    resultsWrap.querySelectorAll('[data-open-mod]').forEach((el) => {
      el.addEventListener('click', () => {
        activeModuleId = el.dataset.openMod;
        topicFilter = '';
        showNotes = false;
        syncModuleAndTopicControls();
        renderNotes();
        renderResults();
        window.scrollTo(0, 0);
      });
    });

    resultsWrap.querySelectorAll('[data-sit-mod]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const m = groupMods.find((x) => x.id === btn.dataset.sitMod);
        if (!m || !(m.question_ids || []).length) return;
        navigate('timed_exam', {
          questionIds: m.question_ids,
          title: `${m.level_label}: ${m.title}`,
          subtitle: 'STEP Support Programme Module',
          paperType: 'step',
          untimed: true,
        });
      });
    });

    resultsWrap.querySelectorAll('[data-pdf-mod]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const m = groupMods.find((x) => x.id === btn.dataset.pdfMod);
        if (!m || !(m.question_ids || []).length) return;
        downloadModulePdf(m.question_ids, `${m.level_label}: ${m.title}`, `kmaths_${m.id}`, btn);
      });
    });

    resultsWrap.querySelector('#sik-back-modules-btn')?.addEventListener('click', () => {
      activeModuleId = '';
      topicFilter = '';
      showNotes = false;
      syncModuleAndTopicControls();
      renderNotes();
      renderResults();
      window.scrollTo(0, 0);
    });

    resultsWrap.querySelector('#sik-inline-notes-btn')?.addEventListener('click', () => {
      showNotes = !showNotes;
      syncSaved();
      renderNotes();
    });

    resultsWrap.querySelectorAll('[data-copy-qid]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const q = itemsById[btn.dataset.copyQid];
        copyQuestionScreenshot(q, { mode: btn.dataset.copyMode, label: btn.dataset.copyMode === 'image' ? 'Original Scan' : 'Modern Font' });
      });
    });

    resultsWrap.querySelectorAll('[data-open-qid]').forEach((card) => {
      card.addEventListener('click', () => {
        syncSaved();
        const qQueue = visibleQuestions.map((x) => x.id);
        openQuestionInSolve(card.dataset.openQid, { sourceMode: 'siklos', queueIds: qQueue.length > 1 ? qQueue : null });
      });
    });
  };

  const renderResults = () => {
    const groupMods = getGroupMods();
    const ql = searchQ.trim().toLowerCase();

    const matchesQ = (q, mod) => {
      if (activeTab === 'siklos_apm' && getApmSections().length > 0) {
        if (topicFilter && topicFilter !== '__ALL_PROBLEMS__') {
          if (topicFilter === '__MULTI_APM__') {
            if (!(q.apm_topic_ids || []).some((tid) => selectedApmTopics.has(tid))) return false;
          } else if (!(q.apm_topic_ids || []).includes(topicFilter)) {
            return false;
          }
        }
      } else if (topicFilter && q.topic !== topicFilter && !(q.secondary_topics || []).includes(topicFilter)) {
        return false;
      }
      if (!ql) return true;
      const refTxt = (q.siklos_refs || []).map((r) => r._search_text || '').join(' ');
      const apmTxt = (q.apm_topics || []).map((t) => `${t.title} ${t.section} ${t.note || ''}`).join(' ');
      const hay = `${mod?.title || ''} ${q.apm_code || ''} ${q.title || ''} ${q.plain_text || ''} ${q.topic_info?.name || ''} ${apmTxt} ${refTxt}`.toLowerCase();
      return hay.includes(ql);
    };

    // Siklos Booklet 2 (APM) Topic Directory View (6 sections / 35 selectable topics!)
    const apmSections = activeTab === 'siklos_apm' ? getApmSections() : [];
    if (apmSections.length > 0 && !topicFilter && !ql) {
      const apmMod = getApmModule();
      const allFlat = getAllApmTopicsFlat();
      const getSelectedQids = () => {
        const s = new Set();
        for (const t of allFlat) {
          if (selectedApmTopics.has(t.id)) {
            for (const id of (t.question_ids || [])) s.add(id);
          }
        }
        return (apmMod?.question_ids || []).filter((id) => s.has(id));
      };
      const multiQids = getSelectedQids();
      visibleQuestions = (apmMod?.question_ids || []).map((id) => itemsById[id]).filter(Boolean);
      const totalDone = visibleQuestions.filter((q) => Boolean(getQStatus(q))).length;

      resultsWrap.innerHTML = `
        <div class="card mb-2" style="padding:14px 16px;border-left:4px solid var(--accent);">
          <div class="flex items-center justify-between wrap gap-2">
            <div>
              <div style="font-weight:700;font-size:15.5px;">Stephen Siklos — Advanced Problems in Mathematics (2019 Edition)</div>
              <div class="muted mt-1" style="font-size:12.5px;">
                35 selectable topics across 6 sections · ${totalDone}/${visibleQuestions.length} problems attempted (linked problems count directly in the STEP Progress Matrix).
                A few older Paper I problems (<strong>P25, P51</strong> volumes of revolution; <strong>P64</strong> elastic strings; <strong>P68</strong> Poisson) are grouped under Further Maths for post-2017 specs.
              </div>
            </div>
            <div class="flex gap-2 wrap">
              <button type="button" class="btn btn-sm" id="apm-open-all-btn">Browse All 77 Problems (WP1–P75) →</button>
              <button type="button" class="btn-primary btn-sm" id="apm-open-multi-btn" ${multiQids.length ? '' : 'disabled'}>Open Selected Topics (${selectedApmTopics.size} · ${multiQids.length} Qs)</button>
            </div>
          </div>
          ${selectedApmTopics.size > 0 ? `
            <div class="flex items-center gap-2 wrap mt-2">
              <button type="button" class="btn-ghost btn-sm" id="apm-clear-topics-btn">Clear Topic Selection</button>
              <button type="button" class="btn btn-sm" id="apm-sit-multi-btn">Sit Selected Online (${multiQids.length} Qs)</button>
              <button type="button" class="btn btn-sm" id="apm-pdf-multi-btn">Download Selected PDF</button>
            </div>
          ` : ''}
        </div>
        <div style="display:flex;flex-direction:column;gap:18px;">
          ${apmSections.map((sec) => `
            <div>
              <div class="flex items-center justify-between wrap gap-2 mb-2">
                <div>
                  <div style="font-weight:700;font-size:15px;">${escHtml(sec.title)}</div>
                  <div class="muted" style="font-size:12px;">${escHtml(sec.subtitle || '')}</div>
                </div>
                <span class="badge blue">${(sec.topics || []).length} topics</span>
              </div>
              <div class="grid-2">
                ${(sec.topics || []).map((t) => {
                  const tQs = (t.question_ids || []).map((id) => itemsById[id]).filter(Boolean);
                  const tDone = tQs.filter((q) => Boolean(getQStatus(q))).length;
                  const tChecked = selectedApmTopics.has(t.id);
                  return `
                    <div class="card card-hover" data-apm-open-topic="${escHtml(t.id)}">
                      <div class="flex items-center justify-between gap-2">
                        <label class="flex items-center gap-2" style="font-size:12px;font-weight:600;cursor:pointer;" data-stop="1">
                          <input type="checkbox" data-apm-chk="${escHtml(t.id)}" ${tChecked ? 'checked' : ''} />
                          <span>Combine</span>
                        </label>
                        <div class="badge-row">
                          <span class="badge blue">${tQs.length} ${tQs.length === 1 ? 'problem' : 'problems'}</span>
                          <span class="badge ${tDone === tQs.length && tQs.length > 0 ? 'ok' : ''}">${tDone}/${tQs.length} done</span>
                        </div>
                      </div>
                      <div class="mt-2" style="font-weight:700;font-size:14.5px;">${escHtml(t.title)}</div>
                      ${t.note ? `<div class="muted" style="font-size:11.5px;font-style:italic;">${escHtml(t.note)}</div>` : ''}
                      <div class="muted mt-1" style="font-size:12px;">${escHtml((t.codes || []).join(', '))}</div>
                      <div class="mt-3 flex items-center justify-between gap-2 wrap" data-stop="1">
                        <button type="button" class="btn-primary btn-sm" data-apm-open-topic="${escHtml(t.id)}">Open Topic →</button>
                        <div class="flex gap-1">
                          <button type="button" class="btn btn-sm" data-apm-sit-topic="${escHtml(t.id)}">Sit Online</button>
                          <button type="button" class="btn-ghost btn-sm" data-apm-pdf-topic="${escHtml(t.id)}">PDF</button>
                        </div>
                      </div>
                    </div>
                  `;
                }).join('')}
              </div>
            </div>
          `).join('')}
        </div>
      `;

      bindResultEvents(groupMods);
      resultsWrap.querySelector('#apm-open-all-btn')?.addEventListener('click', () => {
        topicFilter = '__ALL_PROBLEMS__';
        syncModuleAndTopicControls();
        renderResults();
        window.scrollTo(0, 0);
      });
      resultsWrap.querySelector('#apm-clear-topics-btn')?.addEventListener('click', () => {
        selectedApmTopics.clear();
        syncSaved();
        renderResults();
      });
      resultsWrap.querySelector('#apm-open-multi-btn')?.addEventListener('click', () => {
        if (!selectedApmTopics.size) return;
        topicFilter = '__MULTI_APM__';
        syncSaved();
        renderResults();
        window.scrollTo(0, 0);
      });
      resultsWrap.querySelector('#apm-sit-multi-btn')?.addEventListener('click', () => {
        if (!multiQids.length) return;
        navigate('timed_exam', {
          questionIds: multiQids,
          title: `Siklos APM — ${selectedApmTopics.size} Selected Topics`,
          subtitle: 'Stephen Siklos Advanced Problems in Mathematics',
          paperType: 'step',
          untimed: true,
        });
      });
      resultsWrap.querySelector('#apm-pdf-multi-btn')?.addEventListener('click', () => {
        if (!multiQids.length) return;
        downloadModulePdf(multiQids, `Siklos APM — ${selectedApmTopics.size} Topics`, 'kmaths_siklos_apm_selected');
      });
      resultsWrap.querySelectorAll('[data-apm-chk]').forEach((cb) => {
        cb.addEventListener('change', (e) => {
          if (e.target.checked) selectedApmTopics.add(cb.dataset.apmChk);
          else selectedApmTopics.delete(cb.dataset.apmChk);
          syncSaved();
          renderResults();
        });
      });
      resultsWrap.querySelectorAll('[data-apm-open-topic]').forEach((el) => {
        el.addEventListener('click', (e) => {
          e.stopPropagation();
          topicFilter = el.dataset.apmOpenTopic;
          syncModuleAndTopicControls();
          renderResults();
          window.scrollTo(0, 0);
        });
      });
      resultsWrap.querySelectorAll('[data-apm-sit-topic]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const t = allFlat.find((x) => x.id === btn.dataset.apmSitTopic);
          if (!t?.question_ids?.length) return;
          navigate('timed_exam', {
            questionIds: t.question_ids,
            title: `Siklos APM — ${t.title}`,
            subtitle: t.sectionTitle || 'Stephen Siklos Book 2',
            paperType: 'step',
            untimed: true,
          });
        });
      });
      resultsWrap.querySelectorAll('[data-apm-pdf-topic]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const t = allFlat.find((x) => x.id === btn.dataset.apmPdfTopic);
          if (!t?.question_ids?.length) return;
          downloadModulePdf(t.question_ids, `Siklos APM — ${t.title}`, `kmaths_${t.id}`, btn);
        });
      });
      return;
    }

    // Multi-module tab Directory View (arranged strictly BY MODULE, not a flat question dump!)
    if (groupMods.length > 1 && !activeModuleId && !ql) {
      visibleQuestions = groupMods.flatMap((m) => (m.question_ids || []).map((id) => itemsById[id]).filter(Boolean));
      resultsWrap.innerHTML = `
        <div class="muted mb-2" style="font-size:12.5px;">
          ${groupMods.length} Modules arranged in sequence · Click any module to view its ordered problems, Topic Notes, or sit it online.
        </div>
        <div class="grid-2" id="sik-module-grid">
          ${groupMods.map((m, idx) => {
            const qs = (m.question_ids || []).map((id) => itemsById[id]).filter(Boolean);
            const hasModNotes = Boolean((m.notes_images && m.notes_images.length) || (m.notes_text || '').trim());
            const topicNames = Array.from(new Set(qs.map((q) => q.topic_info?.name).filter(Boolean))).slice(0, 3);
            const hasRefs = qs.some((q) => q.hints?.length || (q.siklos_refs || []).some((r) => r.post_mortem));
            const allHaveSols = qs.length > 0 && qs.every((q) => q.solution_images?.length || q.latex_solution || q.solution_crops?.length);
            return `
              <div class="card card-hover" data-open-mod="${escHtml(m.id)}">
                <div class="flex items-center justify-between gap-2">
                  <div class="badge-row">
                    <span class="badge blue">${escHtml(m.level_label || activeTab.toUpperCase())} · #${idx + 1}</span>
                    <span class="badge">${qs.length} Qs</span>
                    ${allHaveSols ? '<span class="badge ok">Solutions ✓</span>' : ''}
                    ${hasModNotes ? '<span class="badge">Topic Notes</span>' : ''}
                    ${hasRefs ? '<span class="badge warn">Hints</span>' : ''}
                  </div>
                </div>
                <div class="mt-2" style="font-weight:700;font-size:15.5px;">${escHtml(m.title)}</div>
                <div class="muted mt-1" style="font-size:12.5px;min-height:18px;">
                  ${topicNames.length ? escHtml(topicNames.join(' · ')) : escHtml(m.level_label || '')}
                </div>
                <div class="mt-3 flex items-center justify-between gap-2 wrap" data-stop="1">
                  <button type="button" class="btn-primary btn-sm" data-open-mod="${escHtml(m.id)}">Open Module →</button>
                  <div class="flex gap-1">
                    <button type="button" class="btn btn-sm" data-sit-mod="${escHtml(m.id)}">Sit Online</button>
                    <button type="button" class="btn-ghost btn-sm" data-pdf-mod="${escHtml(m.id)}">PDF</button>
                  </div>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `;
      bindResultEvents(groupMods);
      return;
    }

    // Search results across multiple modules: group cleanly under each matching Module header
    if (groupMods.length > 1 && !activeModuleId && ql) {
      const grouped = [];
      visibleQuestions = [];
      for (const m of groupMods) {
        const modMatch = (m.title || '').toLowerCase().includes(ql);
        const qs = (m.question_ids || []).map((id) => itemsById[id]).filter(Boolean);
        const matchingQs = modMatch ? qs : qs.filter((q) => matchesQ(q, m));
        if (matchingQs.length) {
          grouped.push({ mod: m, questions: matchingQs });
          visibleQuestions.push(...matchingQs);
        }
      }
      if (!grouped.length) {
        resultsWrap.innerHTML = '<div class="card"><div style="font-weight:600;">No matching modules or questions</div></div>';
        return;
      }
      resultsWrap.innerHTML = `
        <div class="muted mb-2" style="font-size:12.5px;">Found ${visibleQuestions.length} problems across ${grouped.length} modules</div>
        <div style="display:flex;flex-direction:column;gap:16px;" id="sik-q-list">
          ${grouped.slice(0, 20).map(({ mod: m, questions: qs }) => `
            <div class="card" style="padding:16px;">
              <div class="flex items-center justify-between wrap gap-2 mb-3">
                <div>
                  <div style="font-weight:700;font-size:15px;">${escHtml(m.title)} <span class="badge blue">${qs.length} matching Qs</span></div>
                  <div class="muted" style="font-size:12px;">${escHtml(m.level_label || '')}</div>
                </div>
                <div class="flex gap-2">
                  <button type="button" class="btn btn-sm" data-sit-mod="${escHtml(m.id)}">Sit Module Online</button>
                  <button type="button" class="btn-primary btn-sm" data-open-mod="${escHtml(m.id)}">Open Full Module →</button>
                </div>
              </div>
              <div class="grid-2">
                ${qs.slice(0, 12).map((q, qi) => renderQuestionCard(q, qi + 1)).join('')}
              </div>
            </div>
          `).join('')}
        </div>
      `;
      bindResultEvents(groupMods);
      return;
    }

    // Single-Module Workspace (or single-book tab: Siklos Core / APM)
    const modIdx = groupMods.findIndex((m) => m.id === activeModuleId);
    const chosen = modIdx >= 0 ? groupMods[modIdx] : groupMods[0];
    const list = [];
    if (chosen) {
      for (const qid of (chosen.question_ids || [])) {
        const q = itemsById[qid];
        if (q && matchesQ(q, chosen)) list.push(q);
      }
    }
    visibleQuestions = list;

    const prevMod = modIdx > 0 ? groupMods[modIdx - 1] : null;
    const nextMod = (modIdx >= 0 && modIdx < groupMods.length - 1) ? groupMods[modIdx + 1] : null;
    const hasModNotes = Boolean(chosen && ((chosen.notes_images && chosen.notes_images.length) || (chosen.notes_text || '').trim()));

    const apmSingleTopic = (apmSections.length > 0 && topicFilter && topicFilter !== '__ALL_PROBLEMS__' && topicFilter !== '__MULTI_APM__')
      ? getAllApmTopicsFlat().find((t) => t.id === topicFilter)
      : null;
    const apmTopicHeaderBar = (apmSections.length > 0 && topicFilter) ? `
      <div class="card mb-2" style="padding:14px 16px;">
        <div class="flex items-center justify-between wrap gap-2">
          <div class="flex items-center gap-2 wrap">
            <button type="button" class="btn btn-sm" id="apm-back-topics-btn">← All 35 Topics</button>
            <div>
              <div style="font-weight:700;font-size:15.5px;">${escHtml(
                topicFilter === '__ALL_PROBLEMS__'
                  ? 'All 77 Problems (WP1–P75 in Book Order)'
                  : (topicFilter === '__MULTI_APM__'
                    ? `Combined Selection (${selectedApmTopics.size} Topics)`
                    : `${apmSingleTopic?.title || 'Topic'}`)
              )}</div>
              <div class="muted" style="font-size:12px;">${escHtml(
                apmSingleTopic
                  ? `${apmSingleTopic.sectionTitle} · ${(apmSingleTopic.codes || []).join(', ')} · ${list.length} problems`
                  : `${list.length} problems`
              )}</div>
            </div>
          </div>
          <div class="flex items-center gap-2 wrap">
            <button type="button" class="btn btn-sm" id="apm-sit-current-btn">Sit Online</button>
            <button type="button" class="btn-primary btn-sm" id="apm-pdf-current-btn">Download Topic PDF</button>
          </div>
        </div>
      </div>
    ` : '';

    const modHeaderBar = apmTopicHeaderBar || ((groupMods.length > 1 && chosen) ? `
      <div class="card mb-2" style="padding:14px 16px;">
        <div class="flex items-center justify-between wrap gap-2">
          <div class="flex items-center gap-2 wrap">
            <button type="button" class="btn btn-sm" id="sik-back-modules-btn">← All Modules (${groupMods.length})</button>
            <div>
              <div style="font-weight:700;font-size:15.5px;">${escHtml(chosen.title)}</div>
              <div class="muted" style="font-size:12px;">${escHtml(chosen.level_label || '')} · Module ${modIdx + 1} of ${groupMods.length} · ${list.length} problems</div>
            </div>
          </div>
          <div class="flex items-center gap-2 wrap">
            ${prevMod ? `<button type="button" class="btn-ghost btn-sm" data-open-mod="${escHtml(prevMod.id)}">← ${escHtml(prevMod.title)}</button>` : ''}
            ${nextMod ? `<button type="button" class="btn-ghost btn-sm" data-open-mod="${escHtml(nextMod.id)}">${escHtml(nextMod.title)} →</button>` : ''}
            ${hasModNotes ? `<button type="button" class="btn btn-sm" id="sik-inline-notes-btn">${showNotes ? 'Hide Topic Notes' : 'Topic Notes'}</button>` : ''}
            <button type="button" class="btn btn-sm" data-sit-mod="${escHtml(chosen.id)}">Sit Online</button>
            <button type="button" class="btn-primary btn-sm" data-pdf-mod="${escHtml(chosen.id)}">Download Module PDF</button>
          </div>
        </div>
      </div>
    ` : '');

    if (!list.length) {
      resultsWrap.innerHTML = `${modHeaderBar}<div class="card"><div style="font-weight:600;">No matching Siklos / module questions</div></div>`;
      bindResultEvents(groupMods);
      resultsWrap.querySelector('#apm-back-topics-btn')?.addEventListener('click', () => {
        topicFilter = '';
        syncModuleAndTopicControls();
        renderResults();
        window.scrollTo(0, 0);
      });
      return;
    }

    resultsWrap.innerHTML = `
      ${modHeaderBar}
      <div class="muted mb-2" style="font-size:12.5px;">Showing ${Math.min(100, list.length)} of ${list.length} problems</div>
      <div class="grid-2" id="sik-q-list">
        ${list.slice(0, 100).map((q, qi) => renderQuestionCard(q, qi + 1)).join('')}
      </div>
    `;
    bindResultEvents(groupMods);
    resultsWrap.querySelector('#apm-back-topics-btn')?.addEventListener('click', () => {
      topicFilter = '';
      syncModuleAndTopicControls();
      renderResults();
      window.scrollTo(0, 0);
    });
    resultsWrap.querySelector('#apm-sit-current-btn')?.addEventListener('click', () => {
      if (!list.length) return;
      navigate('timed_exam', {
        questionIds: list.map((x) => x.id),
        title: `Siklos APM — ${apmSingleTopic?.title || 'Selected Problems'}`,
        subtitle: apmSingleTopic?.sectionTitle || 'Stephen Siklos Book 2',
        paperType: 'step',
        untimed: true,
      });
    });
    resultsWrap.querySelector('#apm-pdf-current-btn')?.addEventListener('click', (e) => {
      downloadModulePdf(list.map((x) => x.id), `Siklos APM — ${apmSingleTopic?.title || 'Selected Problems'}`, `kmaths_${apmSingleTopic?.id || 'siklos_apm_topic'}`, e.currentTarget);
    });
  };

  container.querySelectorAll('[data-sik-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeTab = btn.dataset.sikTab;
      activeModuleId = '';
      topicFilter = '';
      showNotes = false;
      container.querySelectorAll('[data-sik-tab]').forEach((b) => b.classList.toggle('active', b === btn));
      syncModuleAndTopicControls();
      renderNotes();
      renderResults();
    });
  });

  modSel.addEventListener('change', () => {
    activeModuleId = modSel.value;
    topicFilter = '';
    showNotes = false;
    syncModuleAndTopicControls();
    renderNotes();
    renderResults();
  });

  topicSel.addEventListener('change', () => {
    topicFilter = topicSel.value;
    syncSaved();
    renderResults();
  });

  notesBtn.addEventListener('click', () => {
    showNotes = !showNotes;
    syncSaved();
    renderNotes();
  });

  container.querySelector('#sik-sel-all-btn')?.addEventListener('click', () => {
    if (!visibleQuestions.length) { toast('No questions to select.'); return; }
    const cap = visibleQuestions.slice(0, 200);
    cap.forEach((q) => selectedIds.add(q.id));
    syncSaved();
    resultsWrap.querySelectorAll('[data-sik-sel]').forEach((cb) => { cb.checked = selectedIds.has(cb.dataset.sikSel); });
    syncSelectionBar();
    toast(visibleQuestions.length > 200 ? 'Selected first 200 visible problems.' : `Selected all ${cap.length} problems.`);
  });
  container.querySelector('#sik-clear-sel-btn')?.addEventListener('click', () => {
    selectedIds.clear();
    syncSaved();
    resultsWrap.querySelectorAll('[data-sik-sel]').forEach((cb) => { cb.checked = false; });
    syncSelectionBar();
  });
  container.querySelector('#sik-sel-pdf-btn')?.addEventListener('click', () => {
    downloadModulePdf(Array.from(selectedIds), 'Selected Siklos & STEP Practice', 'kmaths_siklos_selected');
  });

  container.querySelector('#sik-pdf-btn').addEventListener('click', (e) => {
    const groupMods = getGroupMods();
    const chosen = groupMods.find((m) => m.id === activeModuleId);
    const titleText = chosen ? `${chosen.level_label}: ${chosen.title}` : 'Siklos & STEP Module Practice';
    const qids = (chosen ? (chosen.question_ids || []).filter((id) => visibleQuestions.some((v) => v.id === id) || !topicFilter) : visibleQuestions.map((q) => q.id)).slice(0, 25);
    downloadModulePdf(qids, titleText, `kmaths_siklos_${activeModuleId || activeTab}`, e.currentTarget);
  });

  let deb;
  qInp.addEventListener('input', () => {
    clearTimeout(deb);
    deb = setTimeout(() => {
      searchQ = qInp.value;
      syncSaved();
      renderResults();
    }, 180);
  });

  syncModuleAndTopicControls();
  renderNotes();
  renderResults();
}
