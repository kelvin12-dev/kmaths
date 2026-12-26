import { api, diffLabel, escHtml, exportProgressCsv, ICONS, isBookmarked, openQuestionInSolve, saveViewStates, state, toast, toggleBookmark, trackLabel } from '../app.js?v=20261226225125';
import { copyQuestionScreenshot } from '../screenshot_copy.js?v=20261226225125';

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
        <button class="tab-btn ${trackFilter === 'bookmarked' ? 'active' : ''}" data-ctrack="bookmarked">★ Bookmarked</button>
        <button class="tab-btn ${trackFilter === 'step' ? 'active' : ''}" data-ctrack="step">STEP</button>
        <button class="tab-btn ${trackFilter === 'alevel_maths' ? 'active' : ''}" data-ctrack="alevel_maths">A-Level Maths</button>
        <button class="tab-btn ${trackFilter === 'alevel_fm' ? 'active' : ''}" data-ctrack="alevel_fm">Further Maths</button>
        <button class="tab-btn ${trackFilter === 'interview' ? 'active' : ''}" data-ctrack="interview">Oxbridge Interviews</button>
        <button class="tab-btn ${trackFilter === 'aea' ? 'active' : ''}" data-ctrack="aea">AEA</button>
      </div>
      <div class="flex gap-2 items-center wrap">
        <input type="search" id="comp-search" value="${escHtml(searchQ)}" placeholder="Search completed questions & notes..." style="min-width:220px;" />
        <button type="button" class="btn btn-sm" id="comp-export-csv-btn" title="Download attempts &amp; notes as CSV">${ICONS.download} Export CSV</button>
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
    let items = [];
    if (trackFilter === 'bookmarked') {
      const qs = new URLSearchParams({ status: 'bookmarked', limit: '120' });
      if (searchQ.trim()) qs.set('q', searchQ.trim());
      const res = await api(`/api/questions?${qs.toString()}`);
      if (myReq !== reqSeq) return;
      const qStatus = state.bootstrap?.question_status || {};
      items = (res.items || []).map((q) => {
        const st = qStatus[q.id];
        return {
          question: q,
          latest_outcome: st?.outcome || 'noted',
          latest_marks: st?.marks ?? 0,
          latest_max_marks: st?.max_marks ?? q.marks,
          attempt_count: st?.attempts || 0,
          latest_at: st?.last_at || '',
          user_note: q.user_note || '',
        };
      });
    } else {
      const qs = new URLSearchParams();
      if (trackFilter && trackFilter !== 'all') qs.set('track', trackFilter);
      if (searchQ.trim()) qs.set('q', searchQ.trim());
      const res = await api(`/api/completed?${qs.toString()}`);
      if (myReq !== reqSeq) return;
      items = res.items || [];
    }

    if (!items.length) {
      resultsWrap.innerHTML = `
        <div class="card">
          <div style="font-weight:600;">${trackFilter === 'bookmarked' ? 'No bookmarked questions yet' : 'No completed questions or saved notes yet'}</div>
          <div class="muted mt-1">${trackFilter === 'bookmarked' ? 'Click the ★ star on any question in Today, Explore, or Solve to save it here for quick revision.' : 'Any question you attempt or add a note to appears here and stays synced across PC &amp; GitHub Pages.'}</div>
        </div>`;
      return;
    }

    const qById = new Map(items.map((r) => [r.question.id, r.question]));
    const queueIds = items.map((r) => r.question.id);
    resultsWrap.innerHTML = `
      <div class="grid-2">
        ${items.map((row) => {
          const q = row.question;
          const starred = isBookmarked(q.id);
          return `
            <div class="card q-perf-card">
              <div class="flex items-center justify-between wrap gap-2">
                <div class="badge-row">
                  <span class="badge blue">${escHtml(trackLabel(q.track))}</span>
                  ${row.attempt_count > 0 ? outcomeBadge(row.latest_outcome) : (trackFilter === 'bookmarked' ? '<span class="badge">Unseen</span>' : outcomeBadge(row.latest_outcome))}
                  ${row.attempt_count > 0 ? `<span class="badge">${row.latest_marks}/${row.latest_max_marks} marks</span>` : ''}
                  <span class="badge">${row.attempt_count}x · ${escHtml(diffLabel(q.difficulty))}</span>
                </div>
                <div class="flex items-center gap-1">
                  <button type="button" class="star-btn ${starred ? 'starred' : ''}" data-comp-star="${escHtml(q.id)}" title="${starred ? 'Remove bookmark' : 'Bookmark question'}">${starred ? ICONS.starFilled : ICONS.star}</button>
                  <button class="btn-ghost btn-sm" data-copy-qid="${escHtml(q.id)}" title="Copy question PNG screenshot">${ICONS.copy} Copy</button>
                  <button class="btn-ghost btn-sm" data-open-qid="${escHtml(q.id)}">Open →</button>
                </div>
              </div>
              <div class="mt-2" style="font-weight:600;font-size:14px;">${escHtml(q.title)}</div>
              <div class="muted" style="font-size:12px;">${escHtml(q.topic_info?.name || q.topic)}${row.latest_at ? ` · Updated ${escHtml(row.latest_at.slice(0, 10))}` : ''}</div>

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

    resultsWrap.querySelectorAll('[data-comp-star]').forEach((b) => {
      b.addEventListener('click', async () => {
        const on = await toggleBookmark(b.dataset.compStar);
        b.classList.toggle('starred', on);
        b.innerHTML = on ? ICONS.starFilled : ICONS.star;
        if (!on && trackFilter === 'bookmarked') loadAndRenderResults();
      });
    });
    resultsWrap.querySelectorAll('[data-copy-qid]').forEach((b) => {
      b.addEventListener('click', () => copyQuestionScreenshot(qById.get(b.dataset.copyQid), { mode: 'auto' }));
    });
    resultsWrap.querySelectorAll('[data-open-qid]').forEach((b) => {
      b.addEventListener('click', () => openQuestionInSolve(b.dataset.openQid, { sourceMode: 'completed', queueIds }));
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

  container.querySelector('#comp-export-csv-btn')?.addEventListener('click', () => exportProgressCsv());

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
