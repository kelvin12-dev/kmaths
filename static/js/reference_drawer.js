// Slide-over Math Reference Drawer: AQA Maths/FM Formula Sheet, Official STEP Grade Boundaries & Best-6 Calculator, and Shortcuts

let _activeTab = 'formulas';
let _formulaCat = 'All';
let _formulaQuery = '';
let _calcPaper = 'STEP 2';
let _calcScores = [15, 14, 13, 12, 10, 8];
let _wired = false;

export const STEP_BOUNDARIES = {
  'STEP 2': [
    { year: 2025, S: 92, '1': 75, '2': 61, '3': 35 },
    { year: 2024, S: 93, '1': 69, '2': 51, '3': 26 },
    { year: 2023, S: 90, '1': 65, '2': 50, '3': 28 },
    { year: 2022, S: 81, '1': 62, '2': 52, '3': 30 },
  ],
  'STEP 3': [
    { year: 2025, S: 86, '1': 61, '2': 49, '3': 27 },
    { year: 2024, S: 93, '1': 70, '2': 57, '3': 34 },
    { year: 2023, S: 85, '1': 63, '2': 54, '3': 32 },
    { year: 2022, S: 82, '1': 63, '2': 51, '3': 29 },
  ],
};

export function gradeForStepScore(score, paper = 'STEP 2', year = 2025) {
  const rows = STEP_BOUNDARIES[paper] || STEP_BOUNDARIES['STEP 2'];
  const row = rows.find((r) => r.year === Number(year)) || rows[0];
  const s = Number(score || 0);
  if (s >= row.S) return 'S';
  if (s >= row['1']) return '1';
  if (s >= row['2']) return '2';
  if (s >= row['3']) return '3';
  return 'U';
}

const FORMULAS = [
  // Pure
  { cat: 'Pure', title: 'Quadratic & Binomial Series', body: '$$x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}$$ $$(1+x)^n = 1 + nx + \\frac{n(n-1)}{2!}x^2 + \\cdots \\quad (|x|<1)$$' },
  { cat: 'Pure', title: 'Compound & Double Angle Trig', body: '$$\\sin(A\\pm B) = \\sin A\\cos B \\pm \\cos A\\sin B$$ $$\\cos(A\\pm B) = \\cos A\\cos B \\mp \\sin A\\sin B$$ $$\\cos 2A = 2\\cos^2 A - 1 = 1 - 2\\sin^2 A$$ $$\\tan(A\\pm B) = \\frac{\\tan A \\pm \\tan B}{1 \\mp \\tan A\\tan B}$$' },
  { cat: 'Pure', title: 'Harmonic Form & Small Angles', body: '$$a\\cos\\theta + b\\sin\\theta = R\\cos(\\theta - \\alpha), \\quad R=\\sqrt{a^2+b^2}$$ $$\\sin\\theta \\approx \\theta, \\quad \\cos\\theta \\approx 1 - \\tfrac{1}{2}\\theta^2, \\quad \\tan\\theta \\approx \\theta$$' },
  { cat: 'Pure', title: 'Standard Derivatives & Integrals', body: '$$\\frac{d}{dx}(\\tan kx) = k\\sec^2 kx, \\quad \\frac{d}{dx}(\\sec kx) = k\\sec kx\\tan kx$$ $$\\int \\tan x\\,dx = \\ln|\\sec x|+c, \\quad \\int \\sec x\\,dx = \\ln|\\sec x + \\tan x|+c$$ $$\\int \\frac{1}{a^2+x^2}\\,dx = \\frac{1}{a}\\arctan\\frac{x}{a}+c, \\quad \\int \\frac{1}{\\sqrt{a^2-x^2}}\\,dx = \\arcsin\\frac{x}{a}+c$$' },
  { cat: 'Pure', title: 'Integration by Parts & Arc/Sector', body: '$$\\int u\\frac{dv}{dx}\\,dx = uv - \\int v\\frac{du}{dx}\\,dx$$ $$\\text{Sector: } A = \\tfrac{1}{2}r^2\\theta, \\quad s = r\\theta \\text{ (radians)}$$' },
  { cat: 'Pure', title: 'Newton-Raphson & Trapezium Rule', body: '$$x_{n+1} = x_n - \\frac{f(x_n)}{f\'(x_n)}$$ $$\\int_a^b y\\,dx \\approx \\frac{h}{2}\\left[(y_0 + y_n) + 2(y_1 + \\cdots + y_{n-1})\\right]$$' },

  // Further Pure
  { cat: 'Further Pure', title: 'Maclaurin Series', body: '$$e^x = \\sum_{r=0}^{\\infty} \\frac{x^r}{r!}, \\quad \\ln(1+x) = x - \\frac{x^2}{2} + \\frac{x^3}{3} - \\cdots \\;(-1<x\\le 1)$$ $$\\sin x = x - \\frac{x^3}{3!} + \\frac{x^5}{5!} - \\cdots, \\quad \\cos x = 1 - \\frac{x^2}{2!} + \\frac{x^4}{4!} - \\cdots$$' },
  { cat: 'Further Pure', title: 'Complex Numbers & De Moivre', body: '$$z = re^{i\\theta} = r(\\cos\\theta + i\\sin\\theta), \\quad (e^{i\\theta})^n = e^{in\\theta}$$ $$\\cos\\theta = \\frac{z+z^{-1}}{2}, \\quad \\sin\\theta = \\frac{z-z^{-1}}{2i}$$' },
  { cat: 'Further Pure', title: 'Hyperbolic Identities & Inverses', body: '$$\\cosh x = \\frac{e^x+e^{-x}}{2}, \\quad \\sinh x = \\frac{e^x-e^{-x}}{2}, \\quad \\cosh^2 x - \\sinh^2 x = 1$$ $$\\operatorname{arsinh} x = \\ln(x+\\sqrt{x^2+1}), \\quad \\operatorname{arcosh} x = \\ln(x+\\sqrt{x^2-1})$$ $$\\operatorname{artanh} x = \\frac{1}{2}\\ln\\left(\\frac{1+x}{1-x}\\right) \\quad (|x|<1)$$' },
  { cat: 'Further Pure', title: 'Polar Coordinates & Mean Value', body: '$$A = \\frac{1}{2}\\int_{\\alpha}^{\\beta} r^2\\,d\\theta, \\quad s = \\int_{\\alpha}^{\\beta} \\sqrt{r^2 + \\left(\\frac{dr}{d\\theta}\\right)^2}\\,d\\theta$$ $$V_x = \\pi\\int_a^b y^2\\,dx, \\quad \\bar{f} = \\frac{1}{b-a}\\int_a^b f(x)\\,dx$$' },
  { cat: 'Further Pure', title: '3×3 Matrices & Determinants', body: '$$\\det(\\mathbf{AB}) = \\det(\\mathbf{A})\\det(\\mathbf{B}), \\quad (\\mathbf{AB})^{-1} = \\mathbf{B}^{-1}\\mathbf{A}^{-1}$$ $$\\text{Invariant line: } \\mathbf{M}\\begin{pmatrix}x\\\\mx+c\\end{pmatrix} = \\begin{pmatrix}x\'\\\\mx\'+c\\end{pmatrix}$$' },
  { cat: 'Further Pure', title: '1st & 2nd Order ODEs', body: '$$\\frac{dy}{dx} + P(x)y = Q(x) \\implies \\text{IF: } e^{\\int P(x)\\,dx}$$ $$a\\ddot{y} + b\\dot{y} + cy = f(x) \\implies am^2 + bm + c = 0$$' },
  { cat: 'Further Pure', title: 'Vectors, Planes & Shortest Distance', body: '$$\\mathbf{a}\\cdot\\mathbf{b} = |\\mathbf{a}||\\mathbf{b}|\\cos\\theta, \\quad |\\mathbf{a}\\times\\mathbf{b}| = |\\mathbf{a}||\\mathbf{b}|\\sin\\theta$$ $$\\text{Point to plane } \\mathbf{r}\\cdot\\mathbf{n}=d: \\quad \\frac{|\\mathbf{p}\\cdot\\mathbf{n}-d|}{|\\mathbf{n}|}$$ $$\\text{Skew lines: } \\frac{|(\\mathbf{a}_2-\\mathbf{a}_1)\\cdot(\\mathbf{d}_1\\times\\mathbf{d}_2)|}{|\\mathbf{d}_1\\times\\mathbf{d}_2|}$$' },

  // Statistics
  { cat: 'Statistics', title: 'Discrete Distributions', body: '$$\\text{Binomial } B(n,p): \\; E=np, \\; V=np(1-p)$$ $$\\text{Poisson } Po(\\lambda): \\; P(X=r)=\\frac{e^{-\\lambda}\\lambda^r}{r!}, \\; E=V=\\lambda$$ $$\\text{Geometric } G(p): \\; E=\\frac{1}{p}, \\; V=\\frac{1-p}{p^2}$$' },
  { cat: 'Statistics', title: 'Continuous PDF, E(X) & Var(X)', body: '$$E(X) = \\int x f(x)\\,dx, \\quad \\operatorname{Var}(X) = E(X^2) - [E(X)]^2$$ $$\\text{Exponential } Exp(\\lambda): \\; f(x)=\\lambda e^{-\\lambda x}, \\; E=\\tfrac{1}{\\lambda}, \\; V=\\tfrac{1}{\\lambda^2}$$' },
  { cat: 'Statistics', title: 'PGF & MGF', body: '$$G_X(t) = E(t^X), \\quad E(X) = G\'(1), \\quad \\operatorname{Var}(X) = G\'\'(1)+G\'(1)-[G\'(1)]^2$$ $$G_{X+Y}(t) = G_X(t)G_Y(t), \\quad M_X(t) = E(e^{tX})$$' },
  { cat: 'Statistics', title: 'Tests & Confidence Intervals', body: '$$\\chi^2 = \\sum \\frac{(O-E)^2}{E} \\;(\\text{merge if } E<5)$$ $$\\text{CI: } \\bar{x} \\pm t_{\\nu}\\frac{s}{\\sqrt{n}} \\quad (\\text{or } z\\frac{\\sigma}{\\sqrt{n}})$$' },

  // Mechanics
  { cat: 'Mechanics', title: 'SUVAT & Momentum', body: '$$v = u+at, \\quad s = ut+\\tfrac{1}{2}at^2, \\quad v^2 = u^2+2as$$ $$I = mv - mu = \\int F\\,dt, \\quad e = \\frac{v_2 - v_1}{u_1 - u_2}$$' },
  { cat: 'Mechanics', title: 'Energy, Power & Circular Motion', body: '$$KE = \\tfrac{1}{2}mv^2, \\quad GPE = mgh, \\quad P = Fv$$ $$a = r\\omega^2 = \\frac{v^2}{r}, \\quad F = \\frac{mv^2}{r}$$' },
  { cat: 'Mechanics', title: 'Hooke\'s Law & SHM', body: '$$T = \\frac{\\lambda x}{l}, \\quad EPE = \\frac{\\lambda x^2}{2l}$$ $$\\ddot{x} = -\\omega^2 x, \\quad v^2 = \\omega^2(A^2 - x^2), \\quad T = \\frac{2\\pi}{\\omega}$$' },

  // Discrete
  { cat: 'Discrete', title: 'Graph Theory & Planarity', body: '$$\\sum \\deg(v) = 2E, \\quad \\text{Euler: } V - E + F = 2$$ $$\\text{Kuratowski: non-planar iff contains subdivision of } K_5 \\text{ or } K_{3,3}$$' },
  { cat: 'Discrete', title: 'Algorithms & Critical Path', body: '$$\\text{Total Float} = \\text{LFT} - \\text{duration} - \\text{EST}$$ $$\\text{Simplex optimal: no negative entries in objective row}$$' },
  { cat: 'Discrete', title: 'Groups & Zero-Sum Games', body: '$$\\text{Lagrange: } |H| \\text{ divides } |G|, \\quad \\text{order}(g) \\mid |G|$$ $$\\text{Stable game iff } \\max_i\\min_j a_{ij} = \\min_j\\max_i a_{ij}$$' },
];

const SHORTCUTS = [
  ['/', 'Open Command Palette / Quick Find'],
  ['Ctrl+K', 'Open Command Palette (anywhere)'],
  ['M', 'Toggle Formula Sheet & STEP Boundaries'],
  ['[', 'Collapse / Expand Desktop Sidebar'],
  ['?', 'Open Keyboard Shortcuts Reference'],
  ['F', 'Toggle Focus Full-Screen (in Solve)'],
  ['H', 'Reveal Next Hint (in Solve)'],
  ['S', 'Show / Hide Official Solution (in Solve)'],
  ['Alt+← / →', 'Previous / Next Question in Queue'],
  ['Esc', 'Close Modal, Drawer, or Focus Mode'],
];

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function renderMath(el) {
  if (!el || !window.renderMathInElement) return;
  try {
    window.renderMathInElement(el, {
      delimiters: [
        { left: '$$', right: '$$', display: true },
        { left: '\\[', right: '\\]', display: true },
        { left: '$', right: '$', display: false },
        { left: '\\(', right: '\\)', display: false },
      ],
      throwOnError: false,
    });
  } catch (_) {}
}

function gradeBadgeClass(g) {
  if (g === 'S') return 'badge blue';
  if (g === '1') return 'badge ok';
  if (g === '2' || g === '3') return 'badge warn';
  return 'badge danger';
}

function renderDrawerBody() {
  const body = document.getElementById('ref-drawer-body');
  if (!body) return;
  document.querySelectorAll('#ref-drawer-tabs [data-reftab]').forEach((b) => {
    b.classList.toggle('active', b.dataset.reftab === _activeTab);
  });

  if (_activeTab === 'formulas') {
    const cats = ['All', 'Pure', 'Further Pure', 'Statistics', 'Mechanics', 'Discrete'];
    body.innerHTML = `
      <input type="search" id="ref-formula-search" value="${esc(_formulaQuery)}" placeholder="Search formulas (e.g. Maclaurin, Poisson, SHM, Euler)..." style="width:100%;" />
      <div class="ref-cat-row mt-2">
        ${cats.map((c) => `<button type="button" class="ref-cat-chip ${_formulaCat === c ? 'active' : ''}" data-refcat="${esc(c)}">${esc(c)}</button>`).join('')}
      </div>
      <div id="ref-formula-list" class="mt-2"></div>
    `;
    const renderList = () => {
      const listEl = document.getElementById('ref-formula-list');
      if (!listEl) return;
      const ql = _formulaQuery.trim().toLowerCase();
      const filtered = FORMULAS.filter((f) => (_formulaCat === 'All' || f.cat === _formulaCat) && (!ql || `${f.cat} ${f.title} ${f.body}`.toLowerCase().includes(ql)));
      if (!filtered.length) {
        listEl.innerHTML = '<div class="muted" style="padding:18px 4px;font-size:13px;">No matching formulas.</div>';
        return;
      }
      listEl.innerHTML = filtered.map((f) => `
        <div class="ref-formula-card">
          <div class="flex items-center justify-between gap-2 mb-1">
            <strong style="font-size:12.5px;">${esc(f.title)}</strong>
            <span class="badge" style="font-size:10px;padding:1px 6px;">${esc(f.cat)}</span>
          </div>
          <div class="ref-formula-body">${esc(f.body)}</div>
        </div>
      `).join('');
      renderMath(listEl);
    };
    renderList();
    document.getElementById('ref-formula-search')?.addEventListener('input', (e) => {
      _formulaQuery = e.target.value;
      renderList();
    });
    body.querySelectorAll('[data-refcat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        _formulaCat = btn.dataset.refcat;
        body.querySelectorAll('[data-refcat]').forEach((x) => x.classList.toggle('active', x === btn));
        renderList();
      });
    });
    return;
  }

  if (_activeTab === 'boundaries') {
    const updateCalc = () => {
      const sorted = _calcScores.map((n) => Math.max(0, Math.min(20, Number(n) || 0))).sort((a, b) => b - a);
      const best6 = sorted.slice(0, 6).reduce((a, b) => a + b, 0);
      const totalEl = document.getElementById('ref-calc-total');
      if (totalEl) totalEl.textContent = `${best6} / 120`;
      const resEl = document.getElementById('ref-calc-grades');
      if (resEl) {
        const rows = STEP_BOUNDARIES[_calcPaper] || STEP_BOUNDARIES['STEP 2'];
        resEl.innerHTML = rows.map((r) => {
          const g = gradeForStepScore(best6, _calcPaper, r.year);
          return `<div class="ref-grade-chip"><span>${r.year}</span><span class="${gradeBadgeClass(g)}">${g}</span></div>`;
        }).join('');
      }
    };

    body.innerHTML = `
      <div class="ref-formula-card">
        <div class="flex items-center justify-between gap-2 mb-2">
          <strong style="font-size:13px;">Best-6 Score Calculator</strong>
          <div class="tabs" style="padding:2px;">
            <button type="button" class="tab-btn ${_calcPaper === 'STEP 2' ? 'active' : ''}" data-calcp="STEP 2" style="padding:3px 8px;font-size:11.5px;">STEP 2</button>
            <button type="button" class="tab-btn ${_calcPaper === 'STEP 3' ? 'active' : ''}" data-calcp="STEP 3" style="padding:3px 8px;font-size:11.5px;">STEP 3</button>
          </div>
        </div>
        <div class="ref-calc-grid">
          ${_calcScores.map((val, i) => `
            <label style="font-size:11px;color:var(--muted);display:flex;flex-direction:column;gap:2px;">
              Q${i + 1}
              <input type="number" min="0" max="20" value="${val}" data-calc-idx="${i}" style="padding:5px 7px;font-size:13px;font-variant-numeric:tabular-nums;" />
            </label>
          `).join('')}
        </div>
        <div class="flex items-center justify-between mt-2 pt-2" style="border-top:1px solid var(--border);">
          <span class="muted" style="font-size:12px;">Best-6 Total</span>
          <strong id="ref-calc-total" style="font-size:16px;font-variant-numeric:tabular-nums;"></strong>
        </div>
        <div id="ref-calc-grades" class="ref-grade-row mt-2"></div>
      </div>

      ${['STEP 2', 'STEP 3'].map((paper) => `
        <div class="ref-formula-card mt-2">
          <div style="font-weight:700;font-size:13px;margin-bottom:8px;">Official ${paper} Grade Boundaries (/120)</div>
          <div class="table-wrap">
            <table class="ref-btable">
              <thead><tr><th>Year</th><th>S</th><th>1</th><th>2</th><th>3</th></tr></thead>
              <tbody>
                ${STEP_BOUNDARIES[paper].map((r) => `
                  <tr>
                    <td style="font-weight:600;">${r.year}</td>
                    <td><span class="badge blue">${r.S}</span></td>
                    <td><span class="badge ok">${r['1']}</span></td>
                    <td><span class="badge warn">${r['2']}</span></td>
                    <td><span class="badge">${r['3']}</span></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `).join('')}
      <div class="muted mt-2" style="font-size:11.5px;">Source: Official Cambridge STEP raw mark boundaries (best 6 of 12 questions, 20 marks each).</div>
    `;

    updateCalc();
    body.querySelectorAll('[data-calc-idx]').forEach((inp) => {
      inp.addEventListener('input', () => {
        _calcScores[Number(inp.dataset.calcIdx)] = Number(inp.value || 0);
        updateCalc();
      });
    });
    body.querySelectorAll('[data-calcp]').forEach((btn) => {
      btn.addEventListener('click', () => {
        _calcPaper = btn.dataset.calcp;
        renderDrawerBody();
      });
    });
    return;
  }

  body.innerHTML = `
    <div class="ref-formula-card">
      <div style="font-weight:700;font-size:13px;margin-bottom:8px;">Keyboard Shortcuts</div>
      <div class="ref-shortcut-list">
        ${SHORTCUTS.map(([k, desc]) => `
          <div class="ref-shortcut-row">
            <span style="font-size:12.5px;">${esc(desc)}</span>
            <kbd>${esc(k)}</kbd>
          </div>
        `).join('')}
      </div>
    </div>
  `;
}

export function openReferenceDrawer(tabName = null) {
  if (tabName) _activeTab = tabName;
  const dr = document.getElementById('ref-drawer');
  const bd = document.getElementById('ref-drawer-backdrop');
  if (!dr || !bd) return;
  bd.classList.remove('hidden');
  dr.classList.remove('hidden');
  requestAnimationFrame(() => dr.classList.add('open'));
  renderDrawerBody();
}

export function closeReferenceDrawer() {
  const dr = document.getElementById('ref-drawer');
  const bd = document.getElementById('ref-drawer-backdrop');
  if (!dr || !bd) return;
  dr.classList.remove('open');
  bd.classList.add('hidden');
  setTimeout(() => {
    if (!dr.classList.contains('open')) dr.classList.add('hidden');
  }, 210);
}

export function toggleReferenceDrawer(tabName = 'formulas') {
  const dr = document.getElementById('ref-drawer');
  if (!dr) return;
  const isOpen = dr.classList.contains('open') && !dr.classList.contains('hidden');
  if (isOpen && (!tabName || _activeTab === tabName)) closeReferenceDrawer();
  else openReferenceDrawer(tabName || _activeTab);
}

export function initReferenceDrawer() {
  if (_wired) return;
  _wired = true;
  document.getElementById('ref-drawer-close')?.addEventListener('click', closeReferenceDrawer);
  document.getElementById('ref-drawer-backdrop')?.addEventListener('click', closeReferenceDrawer);
  document.querySelectorAll('#ref-drawer-tabs [data-reftab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      _activeTab = btn.dataset.reftab;
      renderDrawerBody();
    });
  });
}
