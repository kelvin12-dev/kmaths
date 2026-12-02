import { api, escHtml, refreshBootstrap, state, toast } from '../app.js';

export async function renderToolsView(container, params = {}) {
  let tab = params.fixQid ? 'crop' : 'crop';
  let selectedQid = params.fixQid || '';
  let currentQ = selectedQid ? await api(`/api/questions/${encodeURIComponent(selectedQid)}`) : null;
  let flaggedRes = await api('/api/questions?needs_crop_review=true&limit=30');
  let flagged = flaggedRes.items || [];
  let pageNum = currentQ?.crop_meta?.pages?.[0] ?? 0;
  let topPct = 10;
  let botPct = 65;

  const render = async () => {
    const settings = state.bootstrap.settings || {};
    container.innerHTML = `
      <div class="tabs mb-3">
        <button class="tab-btn ${tab === 'crop' ? 'active' : ''}" data-ttab="crop">Fix Crop &amp; Modern Font Editor</button>
        <button class="tab-btn ${tab === 'import' ? 'active' : ''}" data-ttab="import">Import Past Paper PDF</button>
        <button class="tab-btn ${tab === 'backup' ? 'active' : ''}" data-ttab="backup">Backup &amp; Settings</button>
      </div>

      ${tab === 'crop' ? `
        <div class="grid-3" style="grid-template-columns: 300px 1fr;">
          <div class="card">
            <div style="font-weight:600;font-size:13.5px;">Select Question to Fix</div>
            <input type="search" id="crop-search-inp" placeholder="e.g. STEP 2 2018 Q3" style="width:100%;margin-top:8px;" />
            <div id="crop-search-results" class="mt-2" style="display:flex;flex-direction:column;gap:4px;max-height:240px;overflow-y:auto;"></div>
            <div class="mt-3" style="font-weight:600;font-size:12.5px;">Flagged Crops (${flagged.length})</div>
            <div class="mt-1" style="display:flex;flex-direction:column;gap:4px;max-height:260px;overflow-y:auto;">
              ${flagged.map((fq) => `
                <button class="nav-item ${fq.id === selectedQid ? 'active' : ''}" data-pick-fqid="${escHtml(fq.id)}" style="font-size:12px;padding:5px 8px;">${escHtml(fq.title)}</button>
              `).join('') || '<span class="muted" style="font-size:12px;">No flagged crops.</span>'}
            </div>
          </div>

          <div class="card">
            ${!currentQ ? '<div class="muted">Choose a question on the left (or click "Fix Crop" inside any question) to adjust its PDF crop bounds or enter modern LaTeX text.</div>' : `
              <div class="flex items-center justify-between wrap gap-2 mb-2">
                <div style="font-weight:600;">${escHtml(currentQ.title)}</div>
                ${currentQ.crop_images?.length ? `<img src="/api/crops/${currentQ.crop_images[0].replace(/^crops\//, '')}?v=${Date.now()}" style="max-height:90px;border:1px solid var(--border);border-radius:4px;background:#fff;" />` : ''}
              </div>
              ${currentQ.crop_meta?.pdf_rel ? `
                <div class="flex items-center gap-3 wrap mb-2">
                  <button class="btn btn-sm" id="cp-prev-pg">← Prev Page</button>
                  <span style="font-size:13px;">PDF Page ${pageNum + 1}</span>
                  <button class="btn btn-sm" id="cp-next-pg">Next Page →</button>
                  <label style="font-size:12.5px;">Top %: <input type="number" id="cp-top" min="0" max="95" value="${topPct}" style="width:65px;" /></label>
                  <label style="font-size:12.5px;">Bottom %: <input type="number" id="cp-bot" min="5" max="100" value="${botPct}" style="width:65px;" /></label>
                  <button class="btn-primary btn-sm" id="cp-save-crop">Re-Crop &amp; Save</button>
                </div>
                <div class="crop-page-wrap" id="cp-preview-wrap">
                  <img src="/api/crop-editor/page?rel=${encodeURIComponent(currentQ.crop_meta.pdf_rel)}&page=${pageNum}" id="cp-page-img" />
                  <div class="crop-overlay-box" id="cp-overlay" style="left:5%;width:90%;top:${topPct}%;height:${Math.max(2, botPct - topPct)}%;"></div>
                </div>
              ` : '<div class="muted">No source PDF attached to this question.</div>'}

              <div class="mt-3">
                <label style="font-size:12.5px;font-weight:600;">Optional Modern-Font LaTeX Override (for older/scanned papers)</label>
                <textarea id="cp-latex-ovr" rows="4" placeholder="Paste or type $LaTeX$ statement to display in crisp Computer Modern font...">${escHtml(currentQ.latex_question || '')}</textarea>
                <div class="mt-2 flex gap-2">
                  <button class="btn btn-sm" id="cp-save-latex">Save Modern LaTeX Override</button>
                </div>
              </div>
            `}
          </div>
        </div>
      ` : tab === 'import' ? `
        <div class="card" style="max-width:640px;">
          <div style="font-weight:600;font-size:15.5px;">Import Past Paper PDF (AEA, AQA, Edexcel, STEP)</div>
          <div class="section-sub mt-1">Upload any PDF exam paper; the studio automatically detects numbered questions, crops each into a PNG, and adds them to your bank.</div>
          <form id="import-pdf-form" class="mt-3" style="display:flex;flex-direction:column;gap:10px;">
            <div>
              <label style="font-size:12.5px;font-weight:600;">PDF File</label>
              <input type="file" name="file" accept="application/pdf" required style="width:100%;margin-top:4px;" />
            </div>
            <div class="grid-2">
              <div>
                <label style="font-size:12.5px;font-weight:600;">Track</label>
                <select name="track" style="width:100%;margin-top:4px;">
                  <option value="alevel_maths">A-Level Maths</option>
                  <option value="alevel_fm">A-Level Further Maths</option>
                  <option value="aea">AEA</option>
                  <option value="step">STEP</option>
                </select>
              </div>
              <div>
                <label style="font-size:12.5px;font-weight:600;">Board</label>
                <select name="board" style="width:100%;margin-top:4px;">
                  <option value="AQA">AQA</option>
                  <option value="Edexcel">Edexcel</option>
                  <option value="STEP">STEP</option>
                </select>
              </div>
              <div>
                <label style="font-size:12.5px;font-weight:600;">Module</label>
                <select name="module" style="width:100%;margin-top:4px;">
                  <option value="Pure">Pure</option>
                  <option value="Statistics">Statistics</option>
                  <option value="Mechanics">Mechanics</option>
                  <option value="Discrete">Discrete</option>
                </select>
              </div>
              <div>
                <label style="font-size:12.5px;font-weight:600;">Paper Name &amp; Year</label>
                <input type="text" name="paper" placeholder="e.g. AQA Paper 2 2024" required style="width:100%;margin-top:4px;" />
              </div>
            </div>
            <button type="submit" class="btn-primary mt-2">Upload &amp; Auto-Crop Questions</button>
          </form>
        </div>
      ` : `
        <div class="grid-2">
          <div class="card">
            <div style="font-weight:600;font-size:15px;">Export &amp; Backup (Offline-First)</div>
            <div class="section-sub mt-1">Download your complete progress, attempts, Sunday wrong-queue, flashcards, and notes anytime.</div>
            <div class="flex gap-2 wrap mt-3">
              <a class="btn-primary" href="/api/backup/export">Download JSON Backup</a>
              <a class="btn" href="/api/backup/sqlite">Download SQLite DB (.db)</a>
            </div>
            <div class="mt-3">
              <label style="font-size:12.5px;font-weight:600;">Restore from JSON Backup</label>
              <input type="file" id="restore-json-inp" accept="application/json" style="width:100%;margin-top:4px;" />
            </div>
          </div>

          <div class="card">
            <div style="font-weight:600;font-size:15px;">Study Preferences &amp; Future Extensions</div>
            <div class="mt-2" style="display:flex;flex-direction:column;gap:10px;">
              <div>
                <label style="font-size:12.5px;font-weight:600;">A-Level Maths Daily Focus</label>
                <select id="set-maths-mode" style="width:100%;margin-top:4px;">
                  <option value="stats_mech_first" ${settings.maths_daily_mode === 'stats_mech_first' ? 'selected' : ''}>Prioritise Statistics &amp; Mechanics (1 Stats + 1 Mech daily)</option>
                  <option value="balanced" ${settings.maths_daily_mode === 'balanced' ? 'selected' : ''}>Balanced across Pure, Stats &amp; Mechanics</option>
                </select>
              </div>
              <div>
                <label style="font-size:12.5px;font-weight:600;">Include STEP Applied (Mechanics &amp; Stats) in Daily Rotation</label>
                <select id="set-step-app" style="width:100%;margin-top:4px;">
                  <option value="true" ${settings.step_include_applied === 'true' ? 'selected' : ''}>Yes — All 24 STEP Topics (Pure + Applied)</option>
                  <option value="false" ${settings.step_include_applied === 'false' ? 'selected' : ''}>Pure Topics Only</option>
                </select>
              </div>
              <div class="card" style="background:var(--surface-subtle);padding:10px 12px;">
                <div style="font-weight:600;font-size:12.5px;">Phase 2 Roadmap Slots</div>
                <div class="muted" style="font-size:12px;">AI Handwritten Solution Grader (photo upload) and A-Level Computing module hooks are scheduled for December.</div>
              </div>
              <button class="btn-primary" id="save-settings-btn">Save Preferences</button>
            </div>
          </div>
        </div>
      `}
    `;

    container.querySelectorAll('[data-ttab]').forEach((b) => {
      b.addEventListener('click', () => { tab = b.dataset.ttab; render(); });
    });

    if (tab === 'crop') {
      const sInp = container.querySelector('#crop-search-inp');
      let deb;
      sInp?.addEventListener('input', () => {
        clearTimeout(deb);
        deb = setTimeout(async () => {
          if (!sInp.value.trim()) return;
          const r = await api(`/api/questions?q=${encodeURIComponent(sInp.value)}&limit=12`);
          const box = container.querySelector('#crop-search-results');
          box.innerHTML = r.items.map((it) => `<button class="nav-item" data-pick-fqid="${escHtml(it.id)}" style="font-size:12px;padding:5px 8px;">${escHtml(it.title)}</button>`).join('');
          box.querySelectorAll('[data-pick-fqid]').forEach((btn) => {
            btn.addEventListener('click', async () => {
              selectedQid = btn.dataset.pickFqid;
              currentQ = await api(`/api/questions/${encodeURIComponent(selectedQid)}`);
              pageNum = currentQ.crop_meta?.pages?.[0] ?? 0;
              render();
            });
          });
        }, 250);
      });

      container.querySelectorAll('[data-pick-fqid]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          selectedQid = btn.dataset.pickFqid;
          currentQ = await api(`/api/questions/${encodeURIComponent(selectedQid)}`);
          pageNum = currentQ.crop_meta?.pages?.[0] ?? 0;
          render();
        });
      });

      const updateOverlay = () => {
        const ov = container.querySelector('#cp-overlay');
        if (ov) {
          ov.style.top = `${topPct}%`;
          ov.style.height = `${Math.max(2, botPct - topPct)}%`;
        }
      };
      container.querySelector('#cp-top')?.addEventListener('input', (e) => { topPct = Number(e.target.value); updateOverlay(); });
      container.querySelector('#cp-bot')?.addEventListener('input', (e) => { botPct = Number(e.target.value); updateOverlay(); });
      container.querySelector('#cp-prev-pg')?.addEventListener('click', () => { if (pageNum > 0) { pageNum -= 1; render(); } });
      container.querySelector('#cp-next-pg')?.addEventListener('click', () => { pageNum += 1; render(); });

      container.querySelector('#cp-save-crop')?.addEventListener('click', async () => {
        const res = await api('/api/crop-editor/save', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            question_id: currentQ.id,
            pdf_rel: currentQ.crop_meta.pdf_rel,
            segments: [{ page: pageNum, left: 0.04, right: 0.96, top: topPct / 100, bottom: botPct / 100 }],
          }),
        });
        currentQ = res.question;
        toast('Crop updated cleanly.');
        render();
      });

      container.querySelector('#cp-save-latex')?.addEventListener('click', async () => {
        const txt = container.querySelector('#cp-latex-ovr').value;
        const res = await api('/api/crop-editor/save', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            question_id: currentQ.id,
            latex_override: txt,
            render_mode_override: 'modern_latex',
          }),
        });
        currentQ = res.question;
        toast('Modern LaTeX override saved.');
        render();
      });
    }

    if (tab === 'import') {
      const IMPORT_RULES = {
        alevel_maths: { boards: ['AQA', 'Edexcel', 'OCR', 'OxfordAQA IAL'], modules: ['Pure', 'Statistics', 'Mechanics'] },
        alevel_fm: { boards: ['AQA', 'Edexcel', 'OCR', 'OxfordAQA IAL'], modules: ['Pure', 'Statistics', 'Mechanics', 'Discrete'] },
        aea: { boards: ['Edexcel AEA'], modules: ['Pure'] },
        step: { boards: ['STEP'], modules: ['Pure', 'Mechanics', 'Probability & Statistics'] },
        interview: { boards: ['Oxbridge Past Interviews', 'Oxford Past Interviews', 'Cambridge Past Interviews', 'Interview Prep'], modules: ['Pure', 'Statistics', 'Mechanics', 'Discrete'] },
      };
      const form = container.querySelector('#import-pdf-form');
      const trSel = form?.querySelector('select[name="track"]');
      const bSel = form?.querySelector('select[name="board"]');
      const mSel = form?.querySelector('select[name="module"]');
      const syncImportSelects = () => {
        if (!trSel || !bSel || !mSel) return;
        const rule = IMPORT_RULES[trSel.value] || IMPORT_RULES.alevel_maths;
        const curB = bSel.value;
        const curM = mSel.value;
        bSel.innerHTML = rule.boards.map((b) => `<option value="${escHtml(b)}">${escHtml(b)}</option>`).join('');
        bSel.value = rule.boards.includes(curB) ? curB : rule.boards[0];
        mSel.innerHTML = rule.modules.map((m) => `<option value="${escHtml(m)}">${escHtml(m)}</option>`).join('');
        mSel.value = rule.modules.includes(curM) ? curM : rule.modules[0];
      };
      if (trSel && !trSel.querySelector('option[value="interview"]')) {
        const opt = document.createElement('option');
        opt.value = 'interview';
        opt.textContent = 'Oxbridge Interviews';
        trSel.appendChild(opt);
      }
      trSel?.addEventListener('change', syncImportSelects);
      syncImportSelects();

      form?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const btn = e.target.querySelector('button[type="submit"]');
        btn.disabled = true;
        btn.textContent = 'Cropping PDF...';
        try {
          const res = await fetch('/api/import-pdf', { method: 'POST', body: fd });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || 'Import failed');
          await refreshBootstrap();
          toast(`Imported ${data.imported_count} questions into your bank!`);
          e.target.reset();
        } catch (err) {
          toast(err.message);
        } finally {
          btn.disabled = false;
          btn.textContent = 'Upload & Auto-Crop Questions';
        }
      });
    }

    if (tab === 'backup') {
      container.querySelector('#restore-json-inp')?.addEventListener('change', async (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        const fd = new FormData();
        fd.append('file', f);
        const res = await fetch('/api/backup/import', { method: 'POST', body: fd });
        const data = await res.json();
        if (res.ok) {
          await refreshBootstrap();
          toast('Backup restored successfully.');
        } else {
          toast(data.error || 'Restore failed.');
        }
      });

      container.querySelector('#save-settings-btn')?.addEventListener('click', async () => {
        await api('/api/settings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            maths_daily_mode: container.querySelector('#set-maths-mode').value,
            step_include_applied: container.querySelector('#set-step-app').value,
          }),
        });
        await refreshBootstrap();
        toast('Preferences saved.');
      });
    }
  };

  await render();
}
