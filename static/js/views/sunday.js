import { api, diffLabel, downloadBlobFile, escHtml, ICONS, navigate, openPdfExportModal, refreshBootstrap, renderMathIn, renderQuestionPreviewHtml, saveViewStates, state, toast, trackLabel } from '../app.js?v=20261229001914';
import { copyQuestionScreenshot } from '../screenshot_copy.js?v=20261229001914';

export async function renderSundayView(container, params = {}) {
  if (!state.sundayState) {
    state.sundayState = { activeTab: 'all', dueFilter: 'all' };
  }
  const st = state.sundayState;
  if (params.tab) st.activeTab = params.tab;
  if (params.dueFilter) st.dueFilter = params.dueFilter;
  let activeTab = st.activeTab || 'all';
  let dueFilter = st.dueFilter || 'all';

  const loadData = async () => {
    const res = await api(`/api/wrong-queue?track=${encodeURIComponent(activeTab)}&active_only=true`);
    return {
      items: res.items || [],
      counts: res.counts || { all: 0, step: 0, alevel_maths: 0, alevel_fm: 0, other: 0 },
    };
  };

  let data = await loadData();

  const render = () => {
    const allList = data.items;
    const dueCount = allList.filter((it) => it.is_due !== false).length;
    const upcomingCount = allList.length - dueCount;
    const list = dueFilter === 'due'
      ? allList.filter((it) => it.is_due !== false)
      : (dueFilter === 'upcoming' ? allList.filter((it) => it.is_due === false) : allList);
    const c = data.counts;
    const spoilerSafe = state.bootstrap?.settings?.spoiler_safe === 'true';
    const tabSubtitle = {
      all: 'Missed questions across all tracks are automatically scheduled 4 weeks later on a Sunday so you retry fresh, not from short-term memory.',
      step: 'Missed STEP problems are scheduled 4 weeks later on a Sunday. Missed retries roll forward another 4 weeks to a Sunday.',
      alevel_maths: 'Wrong A-Level Maths questions scheduled 4 weeks later on a Sunday.',
      alevel_fm: 'Wrong A-Level Further Maths questions scheduled 4 weeks later on a Sunday.',
      interview: 'Wrong Oxbridge interview questions scheduled 4 weeks later on a Sunday.',
      other: 'Wrong AEA & Cambridge IA questions scheduled 4 weeks later on a Sunday.',
    }[activeTab] || '';

    container.innerHTML = `
      <div class="flex items-center justify-between wrap gap-2 mb-2">
        <div class="tabs">
          <button class="tab-btn ${activeTab === 'all' ? 'active' : ''}" data-tab="all">All Wrong (${c.all || 0})</button>
          <button class="tab-btn ${activeTab === 'step' ? 'active' : ''}" data-tab="step">STEP (${c.step || 0})</button>
          <button class="tab-btn ${activeTab === 'alevel_maths' ? 'active' : ''}" data-tab="alevel_maths">A-Level Maths (${c.alevel_maths || 0})</button>
          <button class="tab-btn ${activeTab === 'alevel_fm' ? 'active' : ''}" data-tab="alevel_fm">Further Maths (${c.alevel_fm || 0})</button>
          ${(c.interview || 0) > 0 ? `<button class="tab-btn ${activeTab === 'interview' ? 'active' : ''}" data-tab="interview">Oxbridge Interviews (${c.interview})</button>` : ''}
          ${((c.aea || 0) + (c.cambridge_ia || 0)) > 0 ? `<button class="tab-btn ${activeTab === 'other' ? 'active' : ''}" data-tab="other">AEA / Other (${(c.aea || 0) + (c.cambridge_ia || 0)})</button>` : ''}
        </div>
        ${list.length > 0 ? `<button class="btn btn-sm" id="wb-export-pdf-btn">Generate Wrong Bank PDF</button>` : ''}
      </div>
      <div class="flex items-center justify-between wrap gap-2 mb-2">
        <div class="muted" style="font-size:12.5px;flex:1;min-width:220px;">${escHtml(tabSubtitle)}</div>
        <div class="flex items-center gap-1" style="font-size:12px;">
          <button type="button" class="btn-ghost btn-sm ${dueFilter === 'all' ? 'active' : ''}" data-due-filter="all" style="${dueFilter === 'all' ? 'background:var(--accent-soft);color:var(--accent-ink);font-weight:600;' : ''}">All Active (${allList.length})</button>
          <button type="button" class="btn-ghost btn-sm ${dueFilter === 'due' ? 'active' : ''}" data-due-filter="due" style="${dueFilter === 'due' ? 'background:var(--warn-soft);color:var(--warn);font-weight:600;' : ''}">Due Now (${dueCount})</button>
          <button type="button" class="btn-ghost btn-sm ${dueFilter === 'upcoming' ? 'active' : ''}" data-due-filter="upcoming" style="${dueFilter === 'upcoming' ? 'background:var(--accent-soft);color:var(--accent-ink);font-weight:600;' : ''}">Scheduled Upcoming (${upcomingCount})</button>
        </div>
      </div>

      ${list.length === 0 ? `
        <div class="card">
          <div style="font-weight:600;">${dueFilter === 'due' ? 'Nothing due right now' : (dueFilter === 'upcoming' ? 'No future scheduled retries' : 'Wrong Bank is clear')}</div>
          <div class="muted mt-1">${dueFilter === 'due' && upcomingCount > 0 ? `${upcomingCount} question${upcomingCount === 1 ? ' is' : 's are'} scheduled for upcoming Sundays.` : 'No active wrong questions in this filter right now.'}</div>
        </div>
      ` : `
        <div class="grid-2 mt-2">
          ${list.map((item) => {
            const q = item.question;
            const dueBadge = item.is_due !== false
              ? `<span class="badge warn">Due Now${item.scheduled_sunday ? ` · Sun ${escHtml(item.scheduled_sunday)}` : ''}</span>`
              : `<span class="badge">Due Sun: ${escHtml(item.scheduled_sunday)}</span>`;
            return `
              <div class="card">
                <div class="flex items-center justify-between gap-2">
                  <div class="badge-row">
                    <span class="badge blue">${escHtml(trackLabel(q.track))}</span>
                    ${spoilerSafe ? '' : `<span class="badge">${escHtml(diffLabel(q.difficulty))}</span>`}
                    ${dueBadge}
                    ${item.retry_count > 0 ? `<span class="badge danger">Retries: ${item.retry_count}</span>` : ''}
                  </div>
                  <button class="btn-ghost btn-sm" data-grad-qid="${escHtml(q.id)}">Mark Cleared</button>
                </div>
                <div class="mt-2" style="font-weight:600;">${escHtml(q.title)}</div>
                <div class="muted mt-1" style="font-size:12.5px;">${spoilerSafe ? 'Topic hidden (Spoiler-Safe)' : `Topic: ${escHtml(q.topic_info?.name || q.topic)}`}</div>
                ${renderQuestionPreviewHtml(q)}
                ${(() => {
                  const pdfLinks = [];
                  if (q.crop_meta?.pdf_rel) {
                    pdfLinks.push(`<a class="btn-ghost btn-sm" href="/api/source-pdf?rel=${encodeURIComponent(q.crop_meta.pdf_rel)}" target="_blank" rel="noopener">Source PDF ↗</a>`);
                  }
                  const seenPdfs = new Set(q.crop_meta?.pdf_rel ? [String(q.crop_meta.pdf_rel)] : []);
                  for (const sp of (q.solution_pdfs || [])) {
                    const rel = sp?.pdf_rel ? String(sp.pdf_rel) : '';
                    if (rel && !seenPdfs.has(rel)) {
                      seenPdfs.add(rel);
                      pdfLinks.push(`<a class="btn-ghost btn-sm" href="/api/source-pdf?rel=${encodeURIComponent(rel)}" target="_blank" rel="noopener">${escHtml(sp.label || 'Worked Solutions')} ↗</a>`);
                    }
                  }
                  return pdfLinks.length ? `<div class="mt-2 flex gap-1 wrap">${pdfLinks.join('')}</div>` : '';
                })()}
                <div class="mt-2">
                  <label style="font-size:11.5px;font-weight:600;">Notes / What Tripped You Up</label>
                  <textarea rows="2" class="mt-1" data-wb-note="${escHtml(q.id)}" placeholder="Add reminder or mistake note...">${escHtml(q.user_note || '')}</textarea>
                </div>
                <div class="mt-2 flex items-center justify-between gap-2 wrap">
                  <div class="flex gap-1">
                    <button class="btn btn-sm" data-wb-save-note="${escHtml(q.id)}">Save Note</button>
                    <button class="btn-ghost btn-sm" data-wb-copy="${escHtml(q.id)}">${ICONS.copy} Copy</button>
                  </div>
                  <button class="btn-primary btn-sm" data-retry-qid="${escHtml(q.id)}">${q.track === 'step' ? 'Retry for Sunday Review →' : 'Retry Question →'}</button>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `}
    `;
    renderMathIn(container);

    container.querySelectorAll('[data-tab]').forEach((b) => {
      b.addEventListener('click', async () => {
        activeTab = b.dataset.tab;
        st.activeTab = activeTab;
        saveViewStates();
        data = await loadData();
        render();
      });
    });

    container.querySelectorAll('[data-due-filter]').forEach((b) => {
      b.addEventListener('click', () => {
        dueFilter = b.dataset.dueFilter;
        st.dueFilter = dueFilter;
        saveViewStates();
        render();
      });
    });

    container.querySelector('#wb-export-pdf-btn')?.addEventListener('click', () => {
      const qids = list.map((x) => x.question.id);
      const tracks = new Set(list.map((x) => x.question?.track).filter(Boolean));
      const inferredType = activeTab === 'step' || (tracks.size === 1 && tracks.has('step'))
        ? 'step'
        : (activeTab === 'alevel_fm' || (tracks.size === 1 && tracks.has('alevel_fm'))
          ? 'alevel_fm'
          : (activeTab === 'alevel_maths' || (tracks.size === 1 && tracks.has('alevel_maths'))
            ? 'alevel_maths'
            : 'mixed_all'));
      const isStep = inferredType === 'step';
      const defaultSubject = inferredType === 'alevel_fm'
        ? 'FURTHER MATHEMATICS'
        : (isStep ? 'STEP MATHEMATICS' : 'MATHEMATICS');
      openPdfExportModal({
        title: 'Wrong Bank Review Paper',
        subtitle: `kmaths Wrong Bank (${activeTab.toUpperCase()})`,
        defaultFileName: `kmaths_wrong_bank_${activeTab}`,
        defaultFormat: isStep ? 'step_modern' : 'aqa',
        defaultSubject,
        defaultWorkingSpace: !isStep,
        onDownload: async (opts) => {
          const today = new Date().toISOString().slice(0, 10);
          const res = await fetch('/api/pdf/worksheet', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              question_ids: qids,
              paper_type: inferredType,
              title: opts.title,
              subtitle: opts.subtitle,
              pdf_format: opts.pdf_format,
              subject_heading: opts.subject_heading,
              set_name: 'Wrong Bank Review',
              paper_date: today,
              include_solutions: opts.include_solutions,
              working_space: opts.working_space,
            }),
          });
          if (!res.ok) throw new Error('Could not generate Wrong Bank PDF.');
          const blob = await res.blob();
          if (!blob || blob.size < 100) throw new Error('Generated PDF was empty.');
          downloadBlobFile(blob, `${opts.pdf_filename || `kmaths_wrong_bank_${activeTab}`}.pdf`);
          toast('Wrong Bank PDF downloaded.');
        },
      });
    });

    container.querySelectorAll('[data-wb-copy]').forEach((b) => {
      b.addEventListener('click', () => {
        const item = list.find((x) => x.question.id === b.dataset.wbCopy);
        if (item?.question) copyQuestionScreenshot(item.question, { mode: 'auto' });
      });
    });

    container.querySelectorAll('[data-wb-note]').forEach((ta) => {
      let deb = null;
      ta.addEventListener('input', () => {
        clearTimeout(deb);
        deb = setTimeout(() => {
          api(`/api/questions/${encodeURIComponent(ta.dataset.wbNote)}/note`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ key_idea: ta.value }),
          }).catch(() => {});
        }, 700);
      });
    });

    container.querySelectorAll('[data-wb-save-note]').forEach((b) => {
      b.addEventListener('click', async () => {
        const qid = b.dataset.wbSaveNote;
        const inp = container.querySelector(`[data-wb-note="${CSS.escape(qid)}"]`);
        await api(`/api/questions/${encodeURIComponent(qid)}/note`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ key_idea: inp ? inp.value : '' }),
        });
        toast('Note saved.');
      });
    });

    container.querySelectorAll('[data-retry-qid]').forEach((b) => {
      b.addEventListener('click', () => {
        const qid = b.dataset.retryQid;
        const item = list.find((x) => x.question.id === qid);
        navigate('solve', { qid, sourceMode: item?.question?.track === 'step' ? 'sunday' : 'wrong_bank' });
      });
    });

    container.querySelectorAll('[data-grad-qid]').forEach((b) => {
      b.addEventListener('click', async () => {
        await api(`/api/wrong-queue/${encodeURIComponent(b.dataset.gradQid)}/graduate`, { method: 'POST' });
        await refreshBootstrap();
        toast('Question graduated from Wrong Bank.');
        data = await loadData();
        render();
      });
    });
  };

  render();
}
