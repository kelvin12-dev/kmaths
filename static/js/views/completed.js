import { api, diffLabel, escHtml, navigate, toast, trackLabel } from '../app.js';

export async function renderCompletedView(container, params = {}) {
  let trackFilter = params.track || 'all';
  let searchQ = '';

  const loadAndRender = async () => {
    const qs = new URLSearchParams();
    if (trackFilter && trackFilter !== 'all') qs.set('track', trackFilter);
    if (searchQ.trim()) qs.set('q', searchQ.trim());
    const res = await api(`/api/completed?${qs.toString()}`);
    const items = res.items || [];

    const outcomeBadge = (out) => {
      if (out === 'solved') return '<span class="badge ok">Solved</span>';
      if (out === 'wrong') return '<span class="badge danger">Wrong</span>';
      return '<span class="badge warn">Partial</span>';
    };

    container.innerHTML = `
      <div class="flex items-center justify-between wrap gap-2 mb-3">
        <div class="tabs">
          <button class="tab-btn ${trackFilter === 'all' ? 'active' : ''}" data-ctrack="all">All Done</button>
          <button class="tab-btn ${trackFilter === 'step' ? 'active' : ''}" data-ctrack="step">STEP</button>
          <button class="tab-btn ${trackFilter === 'alevel_maths' ? 'active' : ''}" data-ctrack="alevel_maths">A-Level Maths</button>
          <button class="tab-btn ${trackFilter === 'alevel_fm' ? 'active' : ''}" data-ctrack="alevel_fm">Further Maths</button>
          <button class="tab-btn ${trackFilter === 'interview' ? 'active' : ''}" data-ctrack="interview">Oxbridge Interviews</button>
          <button class="tab-btn ${trackFilter === 'aea' ? 'active' : ''}" data-ctrack="aea">AEA</button>
        </div>
        <div class="flex gap-2 items-center">
          <input type="search" id="comp-search" placeholder="Search completed questions & notes..." value="${escHtml(searchQ)}" style="min-width:240px;" />
        </div>
      </div>

      ${items.length === 0 ? `
        <div class="card">
          <div style="font-weight:600;">No completed questions yet</div>
          <div class="muted mt-1">Once you attempt questions from Today, Explore, or Mock Exams, every question appears here with its notes editor.</div>
        </div>
      ` : `
        <div class="grid-2">
          ${items.map((row) => {
            const q = row.question;
            return `
              <div class="card">
                <div class="flex items-center justify-between wrap gap-2">
                  <div class="badge-row">
                    <span class="badge blue">${escHtml(trackLabel(q.track))}</span>
                    ${outcomeBadge(row.latest_outcome)}
                    <span class="badge">${row.latest_marks}/${row.latest_max_marks} marks</span>
                    <span class="badge">${row.attempt_count}x · ${escHtml(diffLabel(q.difficulty))}</span>
                  </div>
                  <button class="btn-ghost btn-sm" data-open-qid="${escHtml(q.id)}">Open →</button>
                </div>
                <div class="mt-2" style="font-weight:600;font-size:14px;">${escHtml(q.title)}</div>
                <div class="muted" style="font-size:12px;">${escHtml(q.topic_info?.name || q.topic)} · Last done ${escHtml((row.latest_at || '').slice(0, 10))}</div>

                <div class="mt-2">
                  <label style="font-size:12px;font-weight:600;">My Notes / Key Idea</label>
                  <textarea rows="2" class="mt-1" data-note-input="${escHtml(q.id)}" placeholder="Add method summary, mistake to avoid, or formula note...">${escHtml(row.user_note || '')}</textarea>
                  <div class="mt-1 flex justify-between items-center">
                    <span class="muted" style="font-size:11.5px;">Saved to study database</span>
                    <button class="btn btn-sm" data-save-note="${escHtml(q.id)}">Save Note</button>
                  </div>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `}
    `;

    container.querySelectorAll('[data-ctrack]').forEach((b) => {
      b.addEventListener('click', () => {
        trackFilter = b.dataset.ctrack;
        loadAndRender();
      });
    });

    let searchTimer = null;
    container.querySelector('#comp-search')?.addEventListener('input', (e) => {
      searchQ = e.target.value;
      clearTimeout(searchTimer);
      searchTimer = setTimeout(loadAndRender, 220);
    });

    container.querySelectorAll('[data-open-qid]').forEach((b) => {
      b.addEventListener('click', () => navigate('solve', { qid: b.dataset.openQid, sourceMode: 'completed' }));
    });

    container.querySelectorAll('[data-save-note]').forEach((b) => {
      b.addEventListener('click', async () => {
        const qid = b.dataset.saveNote;
        const inp = container.querySelector(`[data-note-input="${CSS.escape(qid)}"]`);
        const key_idea = inp ? inp.value : '';
        await api(`/api/questions/${encodeURIComponent(qid)}/note`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ key_idea }),
        });
        toast('Question note saved.');
      });
    });
  };

  await loadAndRender();
}
