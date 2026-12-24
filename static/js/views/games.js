// kmaths Revision Mini-Games Arena (Plumi-inspired)
// 1. Identity & Integral Rush — STEP, Further Maths, Hyperbolics, Maclaurin & Discrete
// 2. Roots, Bounds & Vieta Blitz — Procedural quadratic/cubic roots, determinants & nCr
// 3. Calculus & Exact Trig Sprint — Derivatives, definite integrals & exact radian values

import { escHtml, formatMarkdownMath, navigate, renderMathIn } from '../app.js';

let gameTimer = null;
let keyHandler = null;

function stopActiveGame() {
  if (gameTimer) { clearInterval(gameTimer); gameTimer = null; }
  if (keyHandler) { document.removeEventListener('keydown', keyHandler); keyHandler = null; }
}

function getBest(key) {
  try { return Number(localStorage.getItem(`kmaths_game_best_${key}`) || 0); } catch (_) { return 0; }
}
function saveBest(key, score) {
  const prev = getBest(key);
  if (score > prev) {
    try { localStorage.setItem(`kmaths_game_best_${key}`, String(score)); } catch (_) {}
    return score;
  }
  return prev;
}

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function randInt(lo, hi) { return lo + Math.floor(Math.random() * (hi - lo + 1)); }

const IDENTITY_BANK = [
  { tag: 'FM Integrals', p: 'Standard integral: $\\int \\frac{1}{a^2 + x^2}\\,dx$', a: '$\\frac{1}{a}\\arctan\\left(\\frac{x}{a}\\right) + c$', d: ['$\\arctan\\left(\\frac{x}{a}\\right) + c$', '$\\frac{1}{a}\\operatorname{artanh}\\left(\\frac{x}{a}\\right) + c$', '$\\frac{1}{2a}\\ln\\left|\\frac{a+x}{a-x}\\right| + c$'], e: 'Substitute x = a tan θ.' },
  { tag: 'FM Integrals', p: 'Standard integral: $\\int \\frac{1}{\\sqrt{a^2 - x^2}}\\,dx$', a: '$\\arcsin\\left(\\frac{x}{a}\\right) + c$', d: ['$\\frac{1}{a}\\arcsin\\left(\\frac{x}{a}\\right) + c$', '$\\operatorname{arsinh}\\left(\\frac{x}{a}\\right) + c$', '$\\arccos\\left(\\frac{x}{a}\\right) + c$'], e: 'Notice there is NO 1/a factor outside arcsin(x/a).' },
  { tag: 'FM Integrals', p: 'Standard integral: $\\int \\frac{1}{\\sqrt{x^2 + a^2}}\\,dx$', a: '$\\operatorname{arsinh}\\left(\\frac{x}{a}\\right) + c$', d: ['$\\operatorname{arcosh}\\left(\\frac{x}{a}\\right) + c$', '$\\frac{1}{a}\\operatorname{arsinh}\\left(\\frac{x}{a}\\right) + c$', '$\\arctan\\left(\\frac{x}{a}\\right) + c$'], e: 'Equivalent to ln(x + √(x² + a²)) + c.' },
  { tag: 'FM Integrals', p: 'Standard integral: $\\int \\frac{1}{\\sqrt{x^2 - a^2}}\\,dx$ (for $x > a$)', a: '$\\operatorname{arcosh}\\left(\\frac{x}{a}\\right) + c$', d: ['$\\operatorname{arsinh}\\left(\\frac{x}{a}\\right) + c$', '$\\arcsin\\left(\\frac{x}{a}\\right) + c$', '$\\frac{1}{a}\\operatorname{arcosh}\\left(\\frac{x}{a}\\right) + c$'], e: 'Equivalent to ln(x + √(x² − a²)) + c.' },
  { tag: 'Hyperbolics', p: 'Logarithmic form of $\\operatorname{arsinh} x$:', a: '$\\ln\\left(x + \\sqrt{x^2 + 1}\\right)$', d: ['$\\ln\\left(x + \\sqrt{x^2 - 1}\\right)$', '$\\frac{1}{2}\\ln\\left(\\frac{1+x}{1-x}\\right)$', '$\\ln\\left(x - \\sqrt{x^2 + 1}\\right)$'], e: 'Solve x = (e^y − e^{-y})/2 as a quadratic in e^y.' },
  { tag: 'Hyperbolics', p: 'Osborne\'s Rule transforms $\\cos^2 x + \\sin^2 x = 1$ into:', a: '$\\cosh^2 x - \\sinh^2 x = 1$', d: ['$\\cosh^2 x + \\sinh^2 x = 1$', '$\\sinh^2 x - \\cosh^2 x = 1$', '$\\operatorname{sech}^2 x + \\tanh^2 x = 1$'], e: 'Replace product of two sines (sin·sin) with −sinh·sinh.' },
  { tag: 'Maclaurin', p: 'Maclaurin series for $\\ln(1+x)$ (valid $-1 < x \\le 1$):', a: '$x - \\frac{x^2}{2} + \\frac{x^3}{3} - \\frac{x^4}{4} + \\cdots$', d: ['$x - \\frac{x^2}{2!} + \\frac{x^3}{3!} - \\cdots$', '$x + \\frac{x^2}{2} + \\frac{x^3}{3} + \\cdots$', '$1 - x + x^2 - x^3 + \\cdots$'], e: 'Integrate 1/(1+x) = 1 − x + x² − ... term by term (no factorials!).' },
  { tag: 'Maclaurin', p: 'Maclaurin series for $\\arctan x$ ($|x| \\le 1$):', a: '$x - \\frac{x^3}{3} + \\frac{x^5}{5} - \\cdots$', d: ['$x - \\frac{x^3}{3!} + \\frac{x^5}{5!} - \\cdots$', '$x + \\frac{x^3}{3} + \\frac{x^5}{5} + \\cdots$', '$1 - \\frac{x^2}{2!} + \\frac{x^4}{4!} - \\cdots$'], e: 'Integrate 1/(1+x²) = 1 − x² + x⁴ − ...' },
  { tag: 'STEP / Pure', p: 'Derivative of $\\operatorname{artanh} x$ ($|x|<1$):', a: '$\\frac{1}{1 - x^2}$', d: ['$\\frac{1}{1 + x^2}$', '$\\frac{1}{\\sqrt{1 - x^2}}$', '$\\frac{-1}{1 - x^2}$'], e: 'Differentiate ½ ln((1+x)/(1−x)).' },
  { tag: 'STEP / Pure', p: 'For $z = e^{i\\theta}$, express $2\\cos(n\\theta)$:', a: '$z^n + z^{-n}$', d: ['$z^n - z^{-n}$', '$i(z^n - z^{-n})$', '$\\frac{1}{2}(z^n + z^{-n})$'], e: 'By De Moivre: z^n = cos nθ + i sin nθ.' },
  { tag: 'STEP / Pure', p: 'Standard sum $\\sum_{r=1}^n r^2$:', a: '$\\frac{1}{6}n(n+1)(2n+1)$', d: ['$\\frac{1}{4}n^2(n+1)^2$', '$\\frac{1}{2}n(n+1)$', '$\\frac{1}{6}n(n-1)(2n-1)$'], e: 'Remember cubes = [½n(n+1)]².' },
  { tag: 'Pure / Calculus', p: 'Derivative of $\\sec x$:', a: '$\\sec x \\tan x$', d: ['$-\\sec x \\tan x$', '$\\sec^2 x$', '$-\\csc x \\cot x$'], e: 'Chain rule on (cos x)^{-1}.' },
  { tag: 'Pure / Calculus', p: 'Integral $\\int \\tan x\\,dx$:', a: '$\\ln|\\sec x| + c$', d: ['$\\sec^2 x + c$', '$\\ln|\\cos x| + c$', '$\\ln|\\sin x| + c$'], e: 'Since tan x = −(−sin x)/cos x = −ln|cos x| = ln|sec x|.' },
  { tag: 'AQA Discrete', p: 'Euler\'s formula for a connected planar graph ($V$ vertices, $E$ edges, $F$ faces):', a: '$V - E + F = 2$', d: ['$V + E - F = 2$', '$V - E + F = 1$', '$V + F - E = 0$'], e: 'Includes the infinite exterior region as a face!' },
  { tag: 'AQA Discrete', p: 'Handshaking Lemma: sum of vertex degrees $\\sum \\deg(v)$ equals:', a: '$2E$', d: ['$E$', '$E + V$', '$2V - 2$'], e: 'Every edge contributes 2 to the total degree sum.' },
  { tag: 'AQA Discrete', p: 'Kuratowski\'s Theorem: a graph is non-planar iff it contains a subdivision of:', a: '$K_5$ or $K_{3,3}$', d: ['$K_4$ or $K_{2,3}$', '$K_6$ or $K_{3,4}$', '$C_5$ or $K_4$'], e: 'The two classic non-planar graphs.' },
  { tag: 'AQA Discrete', p: 'How many edges does a tree on $n$ vertices always have?', a: '$n - 1$', d: ['$n$', '$\\frac{1}{2}n(n-1)$', '$n - 2$'], e: 'Connected and acyclic ⇒ E = V − 1.' },
  { tag: 'FM Matrices', p: 'Inverse of a product $(AB)^{-1}$:', a: '$B^{-1}A^{-1}$', d: ['$A^{-1}B^{-1}$', '$(A^{-1}B)^{-1}$', '$\\det(AB)BA$'], e: 'Shoes-and-socks rule: reverse the order.' },
  { tag: 'FM Matrices', p: 'Geometric effect of matrix $\\begin{pmatrix} 0 & -1 \\\\ 1 & 0 \\end{pmatrix}$:', a: 'Rotation $+90^\\circ$ anticlockwise about $O$', d: ['Rotation $90^\\circ$ clockwise about $O$', 'Reflection in $y = x$', 'Reflection in $y = -x$'], e: '(1,0) → (0,1) and (0,1) → (−1,0).' },
];

function genVietaQuestion() {
  const kind = randInt(0, 3);
  if (kind === 0) {
    const a = randInt(1, 3);
    const b = randInt(-9, 9) || 2;
    const c = randInt(-8, 8) || 1;
    const sum = -b / a;
    const prod = c / a;
    const ansNum = sum * sum - 2 * prod;
    const fmt = (x) => (Number.isInteger(x) ? String(x) : x.toFixed(2).replace(/\.00$/, ''));
    const ans = fmt(ansNum);
    const opts = new Set([ans, fmt(sum * sum + 2 * prod), fmt(sum * sum - prod), fmt(-ansNum || ansNum + 4)]);
    while (opts.size < 4) opts.add(fmt(ansNum + randInt(-6, 6) * 1));
    return {
      tag: 'Vieta Symmetric Sum',
      prompt: `Roots of $${a === 1 ? '' : a}x^2 ${b >= 0 ? '+' : '-'} ${Math.abs(b)}x ${c >= 0 ? '+' : '-'} ${Math.abs(c)} = 0$ are $\\alpha, \\beta$. Find $\\alpha^2 + \\beta^2$:`,
      answer: ans,
      options: shuffle([...opts]),
      explain: `α+β = ${fmt(sum)}, αβ = ${fmt(prod)} ⇒ α²+β² = (α+β)² − 2αβ = ${ans}.`,
    };
  }
  if (kind === 1) {
    const a = randInt(2, 6);
    const b = randInt(-4, 5);
    const c = randInt(-4, 5);
    const d = randInt(1, 6);
    const det = a * d - b * c;
    const opts = new Set([String(det), String(a * d + b * c), String(-det), String(a * c - b * d)]);
    while (opts.size < 4) opts.add(String(det + randInt(-9, 9)));
    return {
      tag: '2×2 Determinant',
      prompt: `Compute $\\det\\begin{pmatrix} ${a} & ${b} \\\\ ${c} & ${d} \\end{pmatrix}$:`,
      answer: String(det),
      options: shuffle([...opts]),
      explain: `ad − bc = (${a})(${d}) − (${b})(${c}) = ${a * d} − (${b * c}) = ${det}.`,
    };
  }
  if (kind === 2) {
    const n = randInt(5, 9);
    const r = randInt(2, 3);
    const ncr = (N, R) => { let v = 1; for (let i = 1; i <= R; i += 1) v = (v * (N - R + i)) / i; return Math.round(v); };
    const ans = String(ncr(n, r));
    const opts = new Set([ans, String(ncr(n, r) + n), String(ncr(n - 1, r)), String(ncr(n + 1, r))]);
    while (opts.size < 4) opts.add(String(randInt(10, 120)));
    return {
      tag: 'Binomial Coefficient',
      prompt: `Exact value of $\\binom{${n}}{${r}}$:`,
      answer: ans,
      options: shuffle([...opts]),
      explain: `n! / (r!(n−r)!) = ${ans}.`,
    };
  }
  const s = randInt(2, 8);
  const p = randInt(1, 6);
  const q = randInt(1, 5);
  const ans = String(s * s - 2 * p);
  const opts = new Set([ans, String(s * s + 2 * p), String(s * s - q), String(s + p)]);
  while (opts.size < 4) opts.add(String(randInt(0, 65)));
  return {
    tag: 'Cubic Vieta Sum',
    prompt: `A cubic has $\\sum \\alpha = ${s}$, $\\sum \\alpha\\beta = ${p}$, $\\alpha\\beta\\gamma = ${q}$. Find $\\sum \\alpha^2$:`,
    answer: ans,
    options: shuffle([...opts]),
    explain: `Σα² = (Σα)² − 2Σαβ = ${s}² − 2(${p}) = ${ans}.`,
  };
}

function genTrigCalcQuestion() {
  const bank = [
    { tag: 'Exact Trig', p: '$\\sin\\left(\\frac{\\pi}{3}\\right)$', a: '$\\frac{\\sqrt{3}}{2}$', d: ['$\\frac{1}{2}$', '$\\frac{\\sqrt{2}}{2}$', '$\\sqrt{3}$'], e: 'sin 60° = √3 / 2.' },
    { tag: 'Exact Trig', p: '$\\arctan(1)$ in radians', a: '$\\frac{\\pi}{4}$', d: ['$\\frac{\\pi}{2}$', '$\\frac{\\pi}{3}$', '$\\frac{\\pi}{6}$'], e: 'Principal range (−π/2, π/2): tan(π/4) = 1.' },
    { tag: 'Exact Trig', p: '$\\arccos\\left(-\\frac{1}{2}\\right)$ in radians', a: '$\\frac{2\\pi}{3}$', d: ['$-\\frac{\\pi}{3}$', '$\\frac{5\\pi}{6}$', '$\\frac{\\pi}{3}$'], e: 'Principal range of arccos is [0, π].' },
    { tag: 'Definite Integral', p: '$\\int_0^1 x^3\\,dx$', a: '$\\frac{1}{4}$', d: ['$\\frac{1}{3}$', '$\\frac{1}{2}$', '$3$'], e: '[x⁴/4]₀¹ = 1/4.' },
    { tag: 'Definite Integral', p: '$\\int_0^{\\pi/2} \\sin x\\,dx$', a: '$1$', d: ['$0$', '$2$', '$\\frac{\\pi}{2}$'], e: '[−cos x]₀^(π/2) = 0 − (−1) = 1.' },
    { tag: 'Definite Integral', p: '$\\int_1^e \\frac{1}{x}\\,dx$', a: '$1$', d: ['$e - 1$', '$0$', '$\\frac{1}{e}$'], e: '[ln x]₁^e = 1 − 0 = 1.' },
    { tag: 'Calculus', p: '$\\frac{d}{dx}\\left(e^{3x}\\right)$', a: '$3e^{3x}$', d: ['$\\frac{1}{3}e^{3x}$', '$e^{3x}$', '$3xe^{3x-1}$'], e: 'Chain rule multiplies by derivative of 3x.' },
    { tag: 'Calculus', p: '$\\frac{d}{dx}\\left(\\ln(5x)\\right)$', a: '$\\frac{1}{x}$', d: ['$\\frac{5}{x}$', '$\\frac{1}{5x}$', '$\\ln 5$'], e: 'ln(5x) = ln 5 + ln x ⇒ derivative is 1/x.' },
    { tag: 'Calculus', p: '$\\frac{d}{dx}\\left(\\sin(2x)\\right)$', a: '$2\\cos(2x)$', d: ['$-2\\cos(2x)$', '$\\cos(2x)$', '$\\frac{1}{2}\\cos(2x)$'], e: 'Chain rule brings out factor 2.' },
    { tag: 'STEP Trick', p: 'What is $\\int_0^a f(x)\\,dx$ by the King\'s property?', a: '$\\int_0^a f(a - x)\\,dx$', d: ['$\\int_0^a f(x + a)\\,dx$', '$-\\int_0^a f(a - x)\\,dx$', '$2\\int_0^{a/2} f(x)\\,dx$'], e: 'Substitute u = a − x (classic STEP integral shortcut!).' },
  ];
  const item = bank[randInt(0, bank.length - 1)];
  return { tag: item.tag, prompt: item.p, answer: item.a, options: shuffle([item.a, ...item.d]), explain: item.e };
}

export async function renderGamesView(container) {
  stopActiveGame();

  let mode = 'menu';
  let lastMode = '';
  let score = 0;
  let streak = 0;
  let lives = 3;
  let timeLeft = 60;
  let currentQ = null;
  let locked = false;
  let answeredCount = 0;
  let correctCount = 0;
  let missed = [];

  const renderMenu = () => {
    stopActiveGame();
    mode = 'menu';
    container.innerHTML = `
      <div class="card plumi-spiral-card mb-3">
        <div class="flex items-center justify-between wrap gap-3">
          <div>
            <div class="muted" style="font-size:11.5px;text-transform:uppercase;letter-spacing:0.06em;">STEP · AQA Maths &amp; Further Maths</div>
            <h2 class="plumi-serif-title" style="margin:4px 0 6px;font-size:24px;">Maths <em>Mini-Games</em></h2>
            <div class="muted" style="font-size:13.5px;">Rapid 60-second recall sprints to lock in standard integrals, Maclaurin series, Vieta sums, Discrete theorems &amp; STEP tricks.</div>
          </div>
          <button type="button" class="btn btn-sm" id="gm-go-fc">Open Flashcards →</button>
        </div>
      </div>

      <div class="plumi-game-cards">
        <div class="card card-hover plumi-game-card plumi-stripe-blue" data-start-game="identity">
          <div class="flex items-center justify-between">
            <span class="badge blue">STEP &amp; FM Bank</span>
            <span class="badge">Best: ${getBest('identity')}</span>
          </div>
          <h3 class="plumi-serif-title" style="margin:4px 0 0;font-size:20px;">∫ Identity &amp; Integral Rush</h3>
          <div class="muted" style="font-size:13px;">Hyperbolics, inverse trig integrals, Maclaurin expansions, De Moivre, matrices &amp; AQA Discrete theorems.</div>
          <div style="margin-top:auto;"><button type="button" class="btn-primary btn-sm">Play →</button></div>
        </div>

        <div class="card card-hover plumi-game-card plumi-stripe-teal" data-start-game="vieta">
          <div class="flex items-center justify-between">
            <span class="badge blue">Procedural Algebra</span>
            <span class="badge">Best: ${getBest('vieta')}</span>
          </div>
          <h3 class="plumi-serif-title" style="margin:4px 0 0;font-size:20px;">∑ Roots, Vieta &amp; Matrices</h3>
          <div class="muted" style="font-size:13px;">Mental quadratic/cubic symmetric root sums, 2×2 determinants &amp; exact binomial coefficients.</div>
          <div style="margin-top:auto;"><button type="button" class="btn-primary btn-sm">Play →</button></div>
        </div>

        <div class="card card-hover plumi-game-card plumi-stripe-gold" data-start-game="calc">
          <div class="flex items-center justify-between">
            <span class="badge blue">Speed Spot-Check</span>
            <span class="badge">Best: ${getBest('calc')}</span>
          </div>
          <h3 class="plumi-serif-title" style="margin:4px 0 0;font-size:20px;">⚡ Calculus &amp; Trig Sprint</h3>
          <div class="muted" style="font-size:13px;">Chain rule derivatives, definite integrals, exact radian values &amp; King's symmetry property.</div>
          <div style="margin-top:auto;"><button type="button" class="btn-primary btn-sm">Play →</button></div>
        </div>
      </div>
    `;
    container.querySelector('#gm-go-fc')?.addEventListener('click', () => navigate('flashcards'));
    container.querySelectorAll('[data-start-game]').forEach((card) => {
      card.addEventListener('click', () => startGame(card.dataset.startGame));
    });
  };

  const nextQuestion = () => {
    locked = false;
    if (mode === 'identity') {
      const it = IDENTITY_BANK[randInt(0, IDENTITY_BANK.length - 1)];
      currentQ = { tag: it.tag, prompt: it.p, answer: it.a, options: shuffle([it.a, ...it.d]), explain: it.e };
    } else if (mode === 'vieta') {
      currentQ = genVietaQuestion();
    } else {
      currentQ = genTrigCalcQuestion();
    }
    renderRound();
  };

  const finishGame = () => {
    stopActiveGame();
    const best = saveBest(lastMode, score);
    const acc = answeredCount ? Math.round((correctCount / answeredCount) * 100) : 0;
    mode = 'summary';
    container.innerHTML = `
      <div class="plumi-game-arena">
        <div class="card plumi-spiral-card" style="text-align:center;padding:28px;">
          <div class="muted" style="font-size:12px;text-transform:uppercase;letter-spacing:0.06em;">Round Complete</div>
          <h2 class="plumi-serif-title" style="font-size:28px;margin:6px 0;">Score: <em>${score}</em></h2>
          <div class="flex justify-center gap-2 wrap mb-3">
            <span class="badge blue">Best: ${best}</span>
            <span class="badge ok">${correctCount} / ${answeredCount} correct (${acc}%)</span>
          </div>
          <div class="flex justify-center gap-2 wrap">
            <button type="button" class="btn-primary" id="gm-replay-btn">Play Again</button>
            <button type="button" class="btn" id="gm-menu-btn">← All Games</button>
          </div>
        </div>
        ${missed.length ? `
          <div class="card mt-3">
            <div style="font-weight:700;margin-bottom:10px;">Missed Items (${missed.length})</div>
            <div style="display:flex;flex-direction:column;gap:8px;">
              ${missed.map((m) => `
                <div style="padding:10px 12px;border-radius:10px;background:var(--surface-subtle);border:1.5px solid var(--border-soft,var(--border));">
                  <div class="math-prose" style="font-size:13.5px;font-weight:700;">${formatMarkdownMath(m.prompt)}</div>
                  <div class="math-prose" style="font-size:13px;color:var(--ok);margin-top:3px;"><strong>Answer:</strong> ${formatMarkdownMath(m.answer)}</div>
                  <div class="muted" style="font-size:12px;margin-top:2px;">${escHtml(m.explain)}</div>
                </div>
              `).join('')}
            </div>
          </div>
        ` : ''}
      </div>
    `;
    renderMathIn(container);
    container.querySelector('#gm-replay-btn')?.addEventListener('click', () => startGame(lastMode));
    container.querySelector('#gm-menu-btn')?.addEventListener('click', renderMenu);
  };

  const renderRound = () => {
    const mult = Math.min(5, 1 + Math.floor(streak / 3));
    container.innerHTML = `
      <div class="plumi-game-arena">
        <div class="plumi-game-hud">
          <button type="button" class="btn btn-sm" id="gm-quit-btn">← Quit</button>
          <span>⏱ <span id="gm-clock">${timeLeft}s</span></span>
          <span>⭐ ${score}</span>
          <span>🔥 ${streak} (×${mult})</span>
          <span>${'❤️'.repeat(Math.max(0, lives))}${'🖤'.repeat(Math.max(0, 3 - lives))}</span>
        </div>
        <div class="card plumi-index-card">
          <div class="badge-row mb-2">
            <span class="badge blue">${escHtml(currentQ.tag)}</span>
            <span class="badge">Keys 1–4</span>
          </div>
          <div class="math-prose" style="font-size:18px;font-weight:650;min-height:54px;">${formatMarkdownMath(currentQ.prompt)}</div>
          <div class="plumi-game-options">
            ${currentQ.options.map((opt, idx) => `
              <button type="button" class="plumi-game-opt" data-opt-idx="${idx}">
                <span class="plumi-game-key">${idx + 1}</span>
                <span class="math-prose">${formatMarkdownMath(opt)}</span>
              </button>
            `).join('')}
          </div>
          <div id="gm-feedback" class="mt-3" style="font-size:13px;"></div>
        </div>
      </div>
    `;
    renderMathIn(container);
    container.querySelector('#gm-quit-btn')?.addEventListener('click', renderMenu);
    container.querySelectorAll('[data-opt-idx]').forEach((btn) => {
      btn.addEventListener('click', () => pickOption(Number(btn.dataset.optIdx)));
    });
  };

  const pickOption = (idx) => {
    if (locked || !currentQ) return;
    locked = true;
    const chosen = currentQ.options[idx];
    const ok = chosen === currentQ.answer;
    answeredCount += 1;
    const btns = container.querySelectorAll('[data-opt-idx]');
    btns.forEach((b, i) => {
      b.disabled = true;
      if (currentQ.options[i] === currentQ.answer) b.classList.add('correct');
      else if (i === idx && !ok) b.classList.add('wrong');
    });
    const fb = container.querySelector('#gm-feedback');
    if (ok) {
      correctCount += 1;
      streak += 1;
      const mult = Math.min(5, 1 + Math.floor(streak / 3));
      score += 10 * mult;
      if (fb) fb.innerHTML = `<span style="color:var(--ok);font-weight:700;">✓ Exact! +${10 * mult} pts</span>`;
      setTimeout(() => { if (mode !== 'menu' && mode !== 'summary') nextQuestion(); }, 480);
    } else {
      streak = 0;
      lives -= 1;
      missed.push(currentQ);
      if (fb) fb.innerHTML = `<span style="color:var(--danger);font-weight:700;">✗ Not quite.</span> ${escHtml(currentQ.explain)}`;
      setTimeout(() => {
        if (lives <= 0) finishGame();
        else if (mode !== 'menu' && mode !== 'summary') nextQuestion();
      }, 1150);
    }
  };

  const startGame = (targetMode) => {
    stopActiveGame();
    mode = targetMode;
    lastMode = targetMode;
    score = 0;
    streak = 0;
    lives = 3;
    timeLeft = 60;
    answeredCount = 0;
    correctCount = 0;
    missed = [];
    gameTimer = setInterval(() => {
      timeLeft -= 1;
      const clk = container.querySelector('#gm-clock');
      if (clk) clk.textContent = `${timeLeft}s`;
      if (timeLeft <= 0) finishGame();
    }, 1000);
    keyHandler = (e) => {
      if (mode === 'menu' || mode === 'summary') return;
      if (['1', '2', '3', '4'].includes(e.key)) pickOption(Number(e.key) - 1);
    };
    document.addEventListener('keydown', keyHandler);
    nextQuestion();
  };

  renderMenu();
}
