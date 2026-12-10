import { api, diffLabel, escHtml, ICONS, navigate, saveViewStates, state, toast, trackLabel } from '../app.js';
import { copyQuestionScreenshot } from '../screenshot_copy.js';

export async function renderCompletedView(container, params = {}) {
  if (!state.completedState) {
    state.completedState = { trackFilter: 'all', searchQ: '' };
  }
  const st = state.completedState;
  if (params.track) st.trackFilter = params.track;
  let trackFilter = st.trackFilter || 'all';
  let searchQ = st.searchQ || '';
  let reqSeq = 0;

  container.innerHTML = `
    <div class="flex items-center justify-between wrap gap-2 mb-3">
      <div class="tabs" id="comp-tabs">
        <button class="tab-btn ${trackFilter === 'all' ? 'active' : ''}" data-ctrack="all">All Done &amp; Notes</button>
        <button class="tab-btn ${trackFilter === 'step' ? 'active' : ''}" data-ctrack="step">STEP</button>
        <button class="tab-btn ${trackFilter === 'alevel_maths' ? 'active' : ''}" data-ctrack="alevel_maths">A-Level Maths</button>
        <button class="tab-btn ${trackFilter === 'alevel_fm' ? 'active' : ''}" data-ctrack="alevel_fm">Further Maths</button>
        <button class="tab-btn ${trackFilter === 'interview' ? 'active' : ''}" data-ctrack="interview">Oxbridge Interviews</button>
        <button class="tab-btn ${trackFilter === 'aea' ? 'active' : ''}" data-ctrack="aea">AEA</button>
      </div>
      <div class="flex gap-2 items-center">
        <input type="search" id="comp-search" value="${escHtml(searchQ)}" placeholder="Search completed questions & notes..." style="min-width:240px;" />
      </div>
    </div>
    <div id="comp-results-wrap"><div class="card"><div class="muted">Loading completed questions &amp; notes...</div></div></div>
  `;

  const resultsWrap = container.querySelector('#comp-results-wrap');
  const searchInp = container.querySelector('#comp-search');

  const outcomeBadge = (out) => {
    if (out === 'solved') return '<span class="badge ok">Solved</span>';
    if (out === 'wrong') return '<span class="badge danger">Wrong</span>';
    if (out === 'noted') return '<span class="badge blue">Noted</span>';
    return '<span class="badge warn">Partial</span>';
  };

  const loadAndRenderResults = async () => {
    const myReq = ++reqSeq;
    const qs = new URLSearchParams();
    if (trackFilter && trackFilter !== 'all') qs.set('track', trackFilter);
    if (searchQ.trim()) qs.set('q', searchQ.trim());
    const res = await api(`/api/completed?${qs.toString()}`);
    if (myReq !== reqSeq) return;
    const items = res.items || [];

    if (!items.length) {
      resultsWrap.innerHTML = `
        <div class="card">
          <div style="font-weight:600;">No completed questions or saved notes yet</div>
          <div class="muted mt-1">Any question you attempt or add a note to appears here and stays synced across PC &amp; GitHub Pages.</div>
        </div>`;
      return;
    }

    const qById = new Map(items.map((r) => [r.question.id, r.question]));
    resultsWrap.innerHTML = `
      <div class="grid-2">
        ${items.map((row) => {
          const q = row.question;
          return `
            <div class="card">
              <div class="flex items-center justify-between wrap gap-2">
                <div class="badge-row">
                  <span class="badge blue">${escHtml(trackLabel(q.track))}</span>
                  ${outcomeBadge(row.latest_outcome)}
                  ${row.attempt_count > 0 ? `<span class="badge">${row.latest_marks}/${row.latest_max_marks} marks</span>` : ''}
                  <span class="badge">${row.attempt_count}x · ${escHtml(diffLabel(q.difficulty))}</span>
                </div>
                <div class="flex gap-1">
                  <button class="btn-ghost btn-sm" data-copy-qid="${escHtml(q.id)}" title="Copy question PNG screenshot">${ICONS.copy} Copy</button>
                  <button class="btn-ghost btn-sm" data-open-qid="${escHtml(q.id)}">Open →</button>
                </div>
              </div>
              <div class="mt-2" style="font-weight:600;font-size:14px;">${escHtml(q.title)}</div>
              <div class="muted" style="font-size:12px;">${escHtml(q.topic_info?.name || q.topic)} · Updated ${escHtml((row.latest_at || '').slice(0, 10))}</div>

              <div class="mt-2">
                <label style="font-size:12px;font-weight:600;">My Notes / Key Idea</label>
                <textarea rows="2" class="mt-1" data-note-input="${escHtml(q.id)}" placeholder="Add method summary, mistake to avoid, or formula note...">${escHtml(row.user_note || '')}</textarea>
                <div class="mt-1 flex justify-between items-center">
                  <span class="muted" data-note-status="${escHtml(q.id)}" style="font-size:11.5px;">Auto-saves as you type</span>
                  <button class="btn btn-sm" data-save-note="${escHtml(q.id)}">Save Note</button>
                </div>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;

    resultsWrap.querySelectorAll('[data-copy-qid]').forEach((b) => {
      b.addEventListener('click', () => copyQuestionScreenshot(qById.get(b.dataset.copyQid), { mode: 'auto' }));
    });
    resultsWrap.querySelectorAll('[data-open-qid]').forEach((b) => {
      b.addEventListener('click', () => navigate('solve', { qid: b.dataset.openQid, sourceMode: 'completed' }));
    });

    const saveNote = async (qid, key_idea, showToast = false) => {
      const stEl = resultsWrap.querySelector(`[data-note-status="${CSS.escape(qid)}"]`);
      if (stEl) stEl.textContent = 'Saving...';
      await api(`/api/questions/${encodeURIComponent(qid)}/note`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key_idea }),
      });
      if (stEl) stEl.textContent = 'Saved & Synced ✓';
      if (showToast) toast('Question note saved.');
    };

    resultsWrap.querySelectorAll('[data-note-input]').forEach((ta) => {
      let deb = null;
      ta.addEventListener('input', () => {
        clearTimeout(deb);
        const qid = ta.dataset.noteInput;
        deb = setTimeout(() => {
          saveNote(qid, ta.value, false).catch(() => {});
        }, 700);
      });
    });

    resultsWrap.querySelectorAll('[data-save-note]').forEach((b) => {
      b.addEventListener('click', async () => {
        const qid = b.dataset.saveNote;
        const inp = resultsWrap.querySelector(`[data-note-input="${CSS.escape(qid)}"]`);
        await saveNote(qid, inp ? inp.value : '', true);
      });
    });
  };

  container.querySelectorAll('[data-ctrack]').forEach((b) => {
    b.addEventListener('click', () => {
      trackFilter = b.dataset.ctrack;
      st.trackFilter = trackFilter;
      saveViewStates();
      container.querySelectorAll('[data-ctrack]').forEach((x) => x.classList.toggle('active', x === b));
      loadAndRenderResults();
    });
  });

  let searchTimer = null;
  searchInp.addEventListener('input', () => {
    searchQ = searchInp.value;
    st.searchQ = searchQ;
    saveViewStates();
    clearTimeout(searchTimer);
    searchTimer = setTimeout(loadAndRenderResults, 180);
  });

  await loadAndRenderResults();
}
