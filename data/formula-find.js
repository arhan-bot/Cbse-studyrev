// Finds formula-like lines in study text. Pure and local: no AI, no network. The student reviews every result.
const tidyName = (s) => s.replace(/[\s:\-–—=,;]+$/g, '').replace(/^[\s\-–—*•>.)\d]+(?=[A-Za-z])/, '').trim().slice(0, 120);
const TEXTRUN = /[A-Za-z]{4,}(?: [A-Za-z]+)*|[A-Za-z]{1,3}(?: [A-Za-z]+)+/g;

// Plain words become \text{...} so they are not drawn as spaced-out letters. Short variables such as MPC stay as maths.
export function plainToFormula(expr) {
  return String(expr).trim().replace(/%/g, '\\%').replace(TEXTRUN, (w) => `\\text{${w}}`);
}

export function normaliseFormula(f) { return String(f).replace(/\s+/g, ''); }

export function findFormulas(text) {
  const out = [], seen = new Set();
  const add = (name, formula, kind) => {
    const key = normaliseFormula(formula);
    if (!key || seen.has(key)) return;
    seen.add(key); out.push({ name: tidyName(name), formula: formula.trim(), kind });
  };
  for (const raw of String(text || '').replace(/\r/g, '').split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    // 1. Maths the student already wrote as $...$ or $$...$$ that has an equals sign.
    const re = /\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g;
    let m, found = false, rest = line;
    const hits = [];
    while ((m = re.exec(line)) !== null) { hits.push(m[0]); const f = (m[1] ?? m[2]).trim(); if (f.includes('=')) { found = true; add('', f, 'maths'); } }
    if (found) {
      for (const h of hits) rest = rest.replace(h, ' ');
      const name = tidyName(rest);
      for (let i = out.length - 1; i >= 0 && out[i].kind === 'maths' && out[i].name === '' && name; i--) out[i].name = name;
      continue;
    }
    // 2. A plain line such as "Name = expression" where the right side has an operator or a number.
    const body = line.replace(/^[\s\-–—*•>]+/, '').replace(/^\d{1,2}[.)]\s+/, '');
    const eq = body.indexOf('=');
    if (eq < 1 || body.length > 140) continue;
    const left = body.slice(0, eq).replace(/[:\-–—\s]+$/, '').trim(), right = body.slice(eq + 1).trim();
    if (!/^[A-Za-z(]/.test(left) || left.length > 50 || left.split(/\s+/).length > 7 || left.includes('.')) continue;
    if (!right || right.length > 100 || right.startsWith('=')) continue;
    if (!/[+\-−×÷*/^()%\d]/.test(right)) continue;       // plain sentences are not formulas
    if (/[.!?]$/.test(right) && right.split(/\s+/).length > 6) continue;
    add(left, plainToFormula(`${left} = ${right}`), 'plain');
  }
  return out;
}
