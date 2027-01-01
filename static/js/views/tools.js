import { api, applyThemeUi, downloadBlobFile, escHtml, exportProgressCsv, getQuestionScans, navigate, openExamDatesModal, refreshBootstrap, resolveScanUrl, showAccountModal, state, toast } from '../app.js?v=20270101133311';
import { isStaticOrigin } from '../offline_engine.js?v=20270101133311';

export async function renderToolsView(container, params = {}) {
  const staticHost = isStaticOrigin();
  const isOwner = Boolean(state.bootstrap?.account?.is_owner);
  const canServerCrop = !staticHost && isOwner;
  let tab = params.fixQid ? 'crop' : (canServerCrop ? 'crop' : 'backup');
  let selectedQid = params.fixQid || '';
  let currentQ = selectedQid ? await api(`/api/questions/${encodeURIComponent(selectedQid)}`) : null;
  const [flaggedRes, repRes] = await Promise.all([
    api('/api/questions?needs_crop_review=true&limit=30'),
    api('/api/reported-issues').catch(() => ({ items: [] })),
  ]);
  let flagged = flaggedRes.items || [];
  let reportedIssues = repRes.items || [];
  let pageNum = currentQ?.crop_meta?.pages?.[0] ?? 0;
  let topPct = 10;
  let botPct = 65;

  const render = async () => {
    const settings = state.bootstrap.settings || {};
    const curTheme = document.body.dataset.theme === 'dark'
      ? 'dark'
      : (localStorage.getItem('kmaths_theme_v1') === 'dark' ? 'dark' : 'light');
    const acct = state.bootstrap?.account || { display_name: 'Guest', username: 'guest', is_guest: true, avatar_color: '#64748b' };
    const cScans = currentQ ? getQuestionScans(currentQ) : [];
    container.innerHTML = `
      <div class="tabs mb-3">
        <button class="tab-btn ${tab === 'backup' ? 'active' : ''}" data-ttab="backup">Backup &amp; Settings</button>
        <button class="tab-btn ${tab === 'reports' ? 'active' : ''}" data-ttab="reports">Reported Issues (${reportedIssues.length})</button>
        <button class="tab-btn ${tab === 'crop' ? 'active' : ''}" data-ttab="crop">${canServerCrop ? 'Crop &amp; LaTeX Editor' : 'LaTeX Override'}</button>
        ${canServerCrop ? `<button class="tab-btn ${tab === 'import' ? 'active' : ''}" data-ttab="import">Import Past Paper PDF</button>` : ''}
      </div>

      ${tab === 'reports' ? `
        <div class="card">
          <div class="flex items-center justify-between wrap gap-2 mb-3">
            <div>
              <div style="font-weight:600;font-size:15.5px;">Reported Scans &amp; Question Errors (${reportedIssues.length})</div>
              <div class="section-sub">Any question flagged via "Report" appears here so bad scans or wrong text can be reviewed or emailed.</div>
            </div>
            <div class="flex gap-2 wrap">
              <button type="button" class="btn btn-sm" id="rep-copy-all-btn" ${reportedIssues.length ? '' : 'disabled'}>Copy All Reports</button>
              <button type="button" class="btn-primary btn-sm" id="rep-email-all-btn" ${reportedIssues.length ? '' : 'disabled'}>Email All Reports</button>
            </div>
          </div>
          ${!reportedIssues.length ? '<div class="muted">No open issue reports. Use "Report" inside any question to flag a bad scan or error.</div>' : `
            <div style="display:flex;flex-direction:column;gap:10px;">
              ${reportedIssues.map((it) => `
                <div class="card" style="padding:12px 14px;background:var(--surface-subtle);">
                  <div class="flex items-center justify-between wrap gap-2">
                    <div>
                      <span class="badge warn">${escHtml(it.issue_type)}</span>
                      <strong style="margin-left:6px;font-size:13.5px;">${escHtml(it.question_title || it.question_id)}</strong>
                      <div class="muted mt-1" style="font-size:12px;">
                        ID: <code>${escHtml(it.question_id)}</code>${it.view_mode ? ` · Mode: ${escHtml(it.view_mode)}` : ''}${it.scan_path ? ` · ${escHtml(it.scan_path)}` : ''} · ${(it.created_at || '').slice(0, 10)}
                      </div>
                    </div>
                    <div class="flex gap-1 wrap">
                      <button type="button" class="btn btn-sm" data-open-rep="${escHtml(it.question_id)}">Open Q</button>
                      ${canServerCrop ? `<button type="button" class="btn btn-sm" data-fix-rep="${escHtml(it.question_id)}">Fix Crop</button>` : ''}
                      <button type="button" class="btn-ghost btn-sm" data-del-rep="${escHtml(it.id)}">Resolve</button>
                    </div>
                  </div>
                  ${it.details ? `<div class="mt-2" style="font-size:13px;">${escHtml(it.details)}</div>` : ''}
                </div>
              `).join('')}
            </div>
          `}
        </div>
      ` : tab === 'crop' ? `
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
                ${cScans.length ? `<img src="${escHtml(resolveScanUrl(cScans[0]))}" style="max-height:90px;border:1px solid var(--border);border-radius:4px;background:#fff;" />` : ''}
              </div>
              ${(canServerCrop && currentQ.crop_meta?.pdf_rel) ? `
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
              ` : `<div class="muted" style="font-size:12.5px;">${canServerCrop ? 'No source PDF attached to this question.' : 'PDF image re-cropping is restricted to the host Owner on port 5050; you can still save Modern LaTeX overrides for your own account below.'}</div>`}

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
        <div class="card mb-3">
          <div class="flex items-center justify-between wrap gap-3">
            <div class="flex items-center gap-3">
              <span class="acct-avatar acct-avatar-lg" style="background:${escHtml(acct.avatar_color || '#64748b')};">${escHtml((acct.display_name || 'G')[0].toUpperCase())}</span>
              <div>
                <div style="font-weight:700;font-size:15px;">${escHtml(acct.display_name || 'Guest')} <span class="muted" style="font-weight:500;">@${escHtml(acct.username || 'guest')}</span></div>
                <div class="section-sub">${acct.is_guest ? 'Temporary Guest workspace — create an account to keep your own logs permanently.' : 'Isolated personal study database & preferences.'}</div>
              </div>
            </div>
            <div class="flex items-center gap-2 wrap">
              <button type="button" class="btn-primary btn-sm" id="tools-manage-acct-btn">${acct.is_guest ? 'Sign In / Create Account' : 'Manage Account &amp; Switch User'}</button>
              <button type="button" class="btn btn-sm" id="tools-share-link-btn">Copy Public Share Link</button>
            </div>
          </div>
        </div>
        <div class="grid-2">
          <div class="card">
            <div style="font-weight:600;font-size:15px;">Export &amp; Backup (Offline-First)</div>
            <div class="section-sub mt-1">Download your complete progress, attempts, wrong queue, flashcards, and notes anytime.</div>
            <div class="flex gap-2 wrap mt-3">
              <button class="btn-primary" id="btn-dl-json-backup">Download JSON Backup</button>
              <button type="button" class="btn" id="btn-dl-csv-progress">Export Progress (.csv)</button>
              ${staticHost ? '' : '<a class="btn" href="/api/backup/sqlite">Download SQLite DB (.db)</a>'}
            </div>
            <div class="mt-3">
              <button type="button" class="btn btn-sm" id="btn-edit-exam-dates">Edit Exam Countdown Dates</button>
            </div>
            <div class="mt-3">
              <label style="font-size:12.5px;font-weight:600;">Restore from JSON Backup</label>
              <input type="file" id="restore-json-inp" accept="application/json" style="width:100%;margin-top:4px;" />
            </div>
          </div>

          <div class="card">
            <div style="font-weight:600;font-size:15px;">Study Preferences</div>
            <div class="mt-2" style="display:flex;flex-direction:column;gap:12px;">
              <div>
                <label style="font-size:12.5px;font-weight:600;">Appearance Theme</label>
                <select id="set-theme-pref" style="width:100%;margin-top:4px;">
                  <option value="light" ${curTheme === 'light' ? 'selected' : ''}>Warm Paper (Light)</option>
                  <option value="dark" ${curTheme === 'dark' ? 'selected' : ''}>Night Studio (Dark)</option>
                </select>
              </div>
              <div>
                <label style="font-size:12.5px;font-weight:600;">Spoiler-Safe Topic Tags</label>
                <select id="set-spoiler-pref" style="width:100%;margin-top:4px;">
                  <option value="false" ${settings.spoiler_safe !== 'true' ? 'selected' : ''}>Off — Show topic &amp; difficulty badges</option>
                  <option value="true" ${settings.spoiler_safe === 'true' ? 'selected' : ''}>On — Hide topic &amp; method hints until revealed</option>
                </select>
              </div>
              <div>
                <label style="font-size:12.5px;font-weight:600;">STEP Daily Pool</label>
                <select id="set-step-app" style="width:100%;margin-top:4px;">
                  <option value="true" ${settings.step_include_applied === 'true' ? 'selected' : ''}>All STEP Topics (Pure &amp; Stats)</option>
                  <option value="false" ${settings.step_include_applied === 'false' ? 'selected' : ''}>Pure Topics Only</option>
                </select>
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

    if (tab === 'reports') {
      const fmtAll = () => reportedIssues.map((it, idx) => (
        `${idx + 1}. [${it.issue_type}] ${it.question_title || it.question_id} (${it.question_id})`
        + (it.view_mode ? ` | Mode: ${it.view_mode}` : '')
        + (it.scan_path ? ` | File: ${it.scan_path}` : '')
        + (it.details ? `\n   Details: ${it.details}` : '')
      )).join('\n\n');
      container.querySelector('#rep-copy-all-btn')?.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(fmtAll()); toast('Copied all issue reports.'); } catch (_) { toast('Copy failed.'); }
      });
      container.querySelector('#rep-email-all-btn')?.addEventListener('click', () => {
        const subj = encodeURIComponent(`[kmaths] ${reportedIssues.length} Reported Scan / Question Issues`);
        const body = encodeURIComponent(fmtAll().slice(0, 1800));
        window.location.href = `mailto:kuche20@oakgrove.school?subject=${subj}&body=${body}`;
      });
      container.querySelectorAll('[data-open-rep]').forEach((b) => {
        b.addEventListener('click', () => navigate('solve', { qid: b.dataset.openRep, sourceMode: 'explore' }));
      });
      container.querySelectorAll('[data-fix-rep]').forEach((b) => {
        b.addEventListener('click', async () => {
          selectedQid = b.dataset.fixRep;
          currentQ = await api(`/api/questions/${encodeURIComponent(selectedQid)}`);
          pageNum = currentQ.crop_meta?.pages?.[0] ?? 0;
          tab = 'crop';
          render();
        });
      });
      container.querySelectorAll('[data-del-rep]').forEach((b) => {
        b.addEventListener('click', async () => {
          const iid = b.dataset.delRep;
          await api(`/api/reported-issues/${encodeURIComponent(iid)}`, { method: 'DELETE' });
          reportedIssues = reportedIssues.filter((x) => x.id !== iid);
          toast('Issue marked resolved.');
          render();
        });
      });
    }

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
      container.querySelector('#tools-manage-acct-btn')?.addEventListener('click', () => showAccountModal());
      container.querySelector('#tools-share-link-btn')?.addEventListener('click', async () => {
        const pubUrl = 'https://kelvin12-dev.github.io/kmaths/';
        try {
          await navigator.clipboard.writeText(pubUrl);
          toast(`Copied public link: ${pubUrl}`);
        } catch (_) {
          toast(pubUrl);
        }
      });

      container.querySelector('#btn-dl-csv-progress')?.addEventListener('click', () => exportProgressCsv());
      container.querySelector('#btn-edit-exam-dates')?.addEventListener('click', () => openExamDatesModal());
      container.querySelector('#btn-dl-json-backup')?.addEventListener('click', async () => {
        try {
          const data = await api('/api/backup/export');
          const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
          downloadBlobFile(blob, `kmaths_${acct.username || 'study'}_backup_${new Date().toISOString().slice(0, 10)}.json`);
          toast('JSON backup downloaded.');
        } catch (err) {
          toast(`Backup failed: ${err.message}`);
        }
      });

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
        const theme = container.querySelector('#set-theme-pref')?.value || 'light';
        const spoiler_safe = container.querySelector('#set-spoiler-pref')?.value || 'false';
        const step_include_applied = container.querySelector('#set-step-app')?.value || 'true';
        applyThemeUi(theme);
        await api('/api/settings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ spoiler_safe, step_include_applied }),
        });
        await refreshBootstrap();
        toast('Preferences saved.');
      });
    }
  };

  await render();
}
