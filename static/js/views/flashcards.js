import { api, closeModal, escHtml, formatMarkdownMath, getCascadingOptions, mountTopicCombobox, openModal, refreshBootstrap, renderMathIn, toast, trackLabel } from '../app.js';

function safeSnippet(txt, maxLen = 180) {
  const s = (txt || '').trim();
  if (s.length <= maxLen) return s;
  let cut = s.slice(0, maxLen);
  const dollars = (cut.match(/(?<!\\)\$/g) || []).length;
  if (dollars % 2 !== 0) {
    const lastDollar = cut.lastIndexOf('$');
    if (lastDollar > 20) cut = cut.slice(0, lastDollar);
  }
  return cut.trim() + '…';
}

export async function renderFlashcardsView(container) {
  let tab = 'study';
  const [dueRes, allRes] = await Promise.all([
    api('/api/flashcards/due'),
    api('/api/flashcards'),
  ]);
  let dueQueue = dueRes.items || [];
  let flipped = false;
  let showPreFlipNotes = false;

  const render = () => {
    const current = dueQueue[0];
    const trackClass = current && (current.track === 'alevel_maths' || current.track === 'alevel_fm')
      ? 'q-canvas-alevel'
      : 'q-canvas-step';

    container.innerHTML = `
      <div class="flex items-center justify-between wrap gap-2 mb-3">
        <div class="tabs">
          <button class="tab-btn ${tab === 'study' ? 'active' : ''}" data-tab="study">Study Due (${dueQueue.length})</button>
          <button class="tab-btn ${tab === 'browse' ? 'active' : ''}" data-tab="browse">All Cards (${(allRes.items || []).length})</button>
        </div>
        <button class="btn-primary btn-sm" id="new-fc-btn">+ New Custom Card</button>
      </div>

      ${tab === 'study' ? (
        !current ? `
          <div class="card flashcard-stage" style="text-align:center;padding:42px 24px;">
            <div style="font-size:17px;font-weight:600;">All caught up for now</div>
            <div class="muted mt-1">You have 0 flashcards due. Cards are scheduled via FSRS-4.5 (90% target retention).</div>
          </div>
        ` : `
          <div class="flashcard-stage">
            <div class="flex items-center justify-between wrap gap-2 mb-2">
              <div class="badge-row">
                <span class="badge blue">${escHtml(trackLabel(current.track))}</span>
                <span class="badge">${escHtml(current.topic_info?.name || current.topic)}</span>
                <span class="badge">State: ${escHtml(current.state)} · Reps: ${current.reps}</span>
              </div>
              <div class="flex items-center gap-2">
                ${!flipped ? `<button class="btn-ghost btn-sm" id="fc-toggle-notes-btn">${showPreFlipNotes ? 'Hide Notes' : 'Show/Edit Notes'}</button>` : ''}
                <span class="muted" style="font-size:12.5px;">${dueQueue.length} remaining</span>
              </div>
            </div>

            <div class="flashcard-face ${trackClass}" id="fc-face">
              <div class="muted mb-2" style="font-size:11.5px;text-transform:uppercase;letter-spacing:0.05em;">Front</div>
              ${current.front_image ? `<img src="${current.front_image.startsWith('diagrams/') ? `/api/diagrams/${current.front_image.slice(9)}` : `/api/crops/${current.front_image.replace(/^crops\//, '')}`}" style="max-width:100%;height:auto;background:#fff;padding:8px;border-radius:6px;margin-bottom:10px;" />` : ''}
              ${current.front_content ? `<div class="math-prose">${formatMarkdownMath(current.front_content)}</div>` : ''}

              ${flipped ? `
                <hr style="border:none;border-top:1px solid var(--border);margin:18px 0;" />
                <div class="muted mb-2" style="font-size:11.5px;text-transform:uppercase;letter-spacing:0.05em;">Back — Key Idea / Answer</div>
                <div class="math-prose">${formatMarkdownMath(current.back_content)}</div>
              ` : ''}

              ${(flipped || showPreFlipNotes) ? `
                <hr style="border:none;border-top:1px solid var(--border);margin:16px 0 12px;" />
                <div>
                  <label style="font-size:12px;font-weight:600;display:block;margin-bottom:4px;">Card Notes</label>
                  <textarea id="study-fc-notes" rows="2" placeholder="Add personal hints, mistakes to watch out for, or related ideas...">${escHtml(current.notes || '')}</textarea>
                  <div class="mt-2 flex justify-between items-center">
                    <span class="muted" style="font-size:11.5px;">Saved with this flashcard</span>
                    <button class="btn btn-sm" id="save-study-fc-notes-btn">Save Note</button>
                  </div>
                </div>
              ` : ''}
            </div>

            <div class="mt-3 flex justify-between items-center wrap gap-2">
              ${!flipped ? `
                <button class="btn-primary full-width" id="fc-flip-btn">Show Answer</button>
              ` : `
                <div class="grid-4 full-width">
                  <button class="btn" data-grade="1" style="border-color:var(--danger);color:var(--danger);">Again (${current.interval_previews[1]})</button>
                  <button class="btn" data-grade="2">Hard (${current.interval_previews[2]})</button>
                  <button class="btn-primary" data-grade="3">Good (${current.interval_previews[3]})</button>
                  <button class="btn" data-grade="4" style="border-color:var(--ok);color:var(--ok);">Easy (${current.interval_previews[4]})</button>
                </div>
              `}
            </div>
          </div>
        `
      ) : `
        <div class="grid-2">
          ${(allRes.items || []).map((c) => `
            <div class="card">
              <div class="flex items-center justify-between gap-2">
                <div class="badge-row">
                  <span class="badge blue">${escHtml(trackLabel(c.track))}</span>
                  <span class="badge">${escHtml(c.topic_info?.name || c.topic)}</span>
                  <span class="badge ${c.is_due ? 'warn' : 'ok'}">${c.is_due ? 'Due now' : `Due ${c.due_date.slice(0, 10)}`}</span>
                </div>
                <div class="flex gap-1">
                  <button class="btn-ghost btn-sm" data-edit-fc-note="${c.id}">Notes</button>
                  <button class="btn-ghost btn-sm" data-del-fc="${c.id}">Delete</button>
                </div>
              </div>
              <div class="mt-2 math-prose" style="font-size:14px;">${formatMarkdownMath(safeSnippet(c.front_content, 180))}</div>
              <div class="muted mt-2" style="font-size:12.5px;"><strong>Back:</strong> ${escHtml(safeSnippet(c.back_content, 140))}</div>
              ${c.notes ? `<div class="mt-2" style="font-size:12px;background:var(--warn-soft);padding:6px 10px;border-radius:6px;"><strong>Note:</strong> ${escHtml(c.notes)}</div>` : ''}
              <div class="mt-2 hidden" id="fc-note-editor-${c.id}" style="display:none;">
                <textarea rows="2" id="fc-note-inp-${c.id}" placeholder="Write personal flashcard note...">${escHtml(c.notes || '')}</textarea>
                <div class="mt-1 flex justify-between items-center">
                  <span class="muted" style="font-size:11.5px;">Press Save Note to persist</span>
                  <button class="btn btn-sm" data-save-fc-note="${c.id}">Save Note</button>
                </div>
              </div>
            </div>
          `).join('')}
        </div>
      `}
    `;

    renderMathIn(container);

    container.querySelectorAll('[data-tab]').forEach((b) => {
      b.addEventListener('click', () => {
        tab = b.dataset.tab;
        render();
      });
    });

    container.querySelector('#fc-toggle-notes-btn')?.addEventListener('click', () => {
      showPreFlipNotes = !showPreFlipNotes;
      render();
    });

    container.querySelector('#fc-flip-btn')?.addEventListener('click', () => {
      flipped = true;
      render();
    });

    let studyFcTimer = null;
    container.querySelector('#study-fc-notes')?.addEventListener('input', (e) => {
      clearTimeout(studyFcTimer);
      const val = e.target.value;
      studyFcTimer = setTimeout(() => {
        api(`/api/flashcards/${current.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ notes: val }),
        }).then((res) => {
          current.notes = res.card?.notes ?? val;
        }).catch(() => {});
      }, 700);
    });

    container.querySelector('#save-study-fc-notes-btn')?.addEventListener('click', async () => {
      const notes = container.querySelector('#study-fc-notes').value;
      const res = await api(`/api/flashcards/${current.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ notes }),
      });
      current.notes = res.card?.notes ?? notes;
      const match = (allRes.items || []).find((x) => x.id === current.id);
      if (match) match.notes = current.notes;
      toast('Flashcard note saved.');
    });

    container.querySelectorAll('[data-edit-fc-note]').forEach((b) => {
      b.addEventListener('click', () => {
        const ed = container.querySelector(`#fc-note-editor-${b.dataset.editFcNote}`);
        if (ed) ed.style.display = ed.style.display === 'none' ? 'block' : 'none';
      });
    });

    container.querySelectorAll('[data-save-fc-note]').forEach((b) => {
      b.addEventListener('click', async () => {
        const cid = Number(b.dataset.saveFcNote);
        const inp = container.querySelector(`#fc-note-inp-${cid}`);
        const notes = inp ? inp.value : '';
        await api(`/api/flashcards/${cid}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ notes }),
        });
        toast('Flashcard note saved.');
        await renderFlashcardsView(container);
      });
    });

    container.querySelectorAll('[data-grade]').forEach((b) => {
      b.addEventListener('click', async () => {
        const grade = Number(b.dataset.grade);
        await api(`/api/flashcards/${current.id}/review`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ grade }),
        });
        dueQueue.shift();
        flipped = false;
        showPreFlipNotes = false;
        await refreshBootstrap();
        render();
      });
    });

    container.querySelectorAll('[data-del-fc]').forEach((b) => {
      b.addEventListener('click', async () => {
        await api(`/api/flashcards/${b.dataset.delFc}`, { method: 'DELETE' });
        await refreshBootstrap();
        toast('Flashcard deleted.');
        await renderFlashcardsView(container);
      });
    });

    container.querySelector('#new-fc-btn').addEventListener('click', () => {
      openModal('New Custom Flashcard', `
        <div class="grid-2" style="gap:8px;margin-bottom:10px;">
          <div>
            <label style="font-size:12.5px;font-weight:600;">Track</label>
            <select id="new-fc-track" style="width:100%;margin-top:4px;">
              <option value="step">STEP</option>
              <option value="alevel_fm">A-Level Further Maths</option>
              <option value="alevel_maths">A-Level Maths</option>
              <option value="interview">Oxbridge Interviews</option>
              <option value="aea">AEA</option>
            </select>
          </div>
          <div>
            <label style="font-size:12.5px;font-weight:600;">Topic</label>
            <div id="new-fc-topic-wrap" style="margin-top:4px;"></div>
          </div>
        </div>
        <label style="font-size:12.5px;font-weight:600;">Front (supports $LaTeX$)</label>
        <textarea id="new-fc-front" rows="3" placeholder="e.g. State the reduction identity for $\\int_0^{\\pi/2} \\sin^n x\\,dx$."></textarea>
        <label class="mt-2" style="display:block;font-size:12.5px;font-weight:600;">Back (Key Idea / Formula)</label>
        <textarea id="new-fc-back" rows="3" placeholder="e.g. $I_n = \\frac{n-1}{n} I_{n-2}$ via integration by parts."></textarea>
        <label class="mt-2" style="display:block;font-size:12.5px;font-weight:600;">Notes (Optional)</label>
        <textarea id="new-fc-notes" rows="2" placeholder="Personal trap to avoid, related theorem, or source note..."></textarea>
        <div class="mt-3 flex justify-between">
          <span class="muted" style="font-size:12px;">Uses FSRS-4.5</span>
          <button class="btn-primary" id="save-new-fc-btn">Create Card</button>
        </div>
      `);
      const trEl = document.getElementById('new-fc-track');
      let selectedFcTopic = '';
      const syncFcTopics = () => {
        const opts = getCascadingOptions({ track: trEl.value });
        selectedFcTopic = opts.topics[0]?.id || '';
        mountTopicCombobox(document.getElementById('new-fc-topic-wrap'), {
          topics: opts.topics,
          value: selectedFcTopic,
          placeholder: 'Pick or type a topic...',
          onChange: (topicId) => {
            selectedFcTopic = topicId;
          },
        });
      };
      trEl.addEventListener('change', syncFcTopics);
      syncFcTopics();

      document.getElementById('save-new-fc-btn').addEventListener('click', async () => {
        const track = trEl.value;
        const topic = selectedFcTopic || undefined;
        const front_content = document.getElementById('new-fc-front').value;
        const back_content = document.getElementById('new-fc-back').value;
        const notes = document.getElementById('new-fc-notes').value;
        await api('/api/flashcards', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ track, topic, front_type: 'latex', front_content, back_content, notes }),
        });
        closeModal();
        await refreshBootstrap();
        toast('Custom flashcard created.');
        await renderFlashcardsView(container);
      });
    });
  };

  render();
}
