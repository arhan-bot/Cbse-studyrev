import { esc } from './util.js';

// Card text syntax:
//   $ ... $     inline math          $$ ... $$   display math      \$   a literal dollar sign
//   __word__    underlined keyword   new lines are kept
// Math uses a LaTeX subset (\frac, \sqrt, ^, _, Greek letters, \times, \text{...}, \\ for multi-line).
// It is converted to MathML, which every current browser draws natively, so no library or network is needed.

const GREEK = { alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', Delta: 'Δ', epsilon: 'ε', theta: 'θ', lambda: 'λ', mu: 'μ', pi: 'π', rho: 'ρ', sigma: 'σ', Sigma: 'Σ', omega: 'ω', Omega: 'Ω', phi: 'φ' };
const OPS = {
  times: '×', div: '÷', pm: '±', mp: '∓', cdot: '·', le: '≤', leq: '≤', ge: '≥', geq: '≥', ne: '≠', neq: '≠',
  approx: '≈', infty: '∞', rightarrow: '→', to: '→', leftarrow: '←', Rightarrow: '⇒', Leftrightarrow: '⇔',
  propto: '∝', sum: '∑', degree: '°', ldots: '…', cdots: '⋯', therefore: '∴', because: '∵', in: '∈',
};
const FUNCS = new Set(['log', 'ln', 'sin', 'cos', 'tan', 'exp', 'min', 'max', 'lim']);
const SPACES = { ',': '0.17em', ';': '0.28em', ':': '0.22em', ' ': '0.28em', '!': '0', quad: '1em', qquad: '2em' };
const LITERALS = new Set(['%', '$', '&', '#', '_', '{', '}']);

class Parser {
  constructor(src) { this.s = src; this.i = 0; }
  peek() { return this.s[this.i]; }
  ws() { while (this.i < this.s.length && /\s/.test(this.s[this.i])) this.i++; }

  seq(stop) {
    const out = [];
    for (;;) {
      this.ws();
      if (this.i >= this.s.length || this.peek() === stop) break;
      const atom = this.atom(false);
      if (atom !== null) out.push(this.scripts(atom));
    }
    return out.join('');
  }

  scripts(base) {
    let sub = null, sup = null;
    for (;;) {
      this.ws();
      const c = this.peek();
      if (c === '_' && sub === null) { this.i++; sub = this.arg(); }
      else if (c === '^' && sup === null) { this.i++; sup = this.arg(); }
      else break;
    }
    if (sub !== null && sup !== null) return `<msubsup>${base}${sub}${sup}</msubsup>`;
    if (sub !== null) return `<msub>${base}${sub}</msub>`;
    if (sup !== null) return `<msup>${base}${sup}</msup>`;
    return base;
  }

  group() {
    this.i++; // {
    const inner = this.seq('}');
    if (this.peek() === '}') this.i++;
    return `<mrow>${inner}</mrow>`;
  }

  arg() {
    this.ws();
    if (this.peek() === '{') return this.group();
    const a = this.atom(true);
    return a === null ? '<mrow></mrow>' : a;
  }

  rawGroup() { // text between matching braces, for \text{...}
    this.ws();
    if (this.peek() !== '{') return '';
    let depth = 0, j = this.i;
    for (; j < this.s.length; j++) {
      if (this.s[j] === '{') depth++;
      else if (this.s[j] === '}') { depth--; if (depth === 0) break; }
    }
    const raw = this.s.slice(this.i + 1, j);
    this.i = Math.min(j + 1, this.s.length);
    return raw;
  }

  atom(single) {
    const c = this.s[this.i];
    if (c === '{') return this.group();
    if (c === '\\') return this.command();
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(this.s[this.i + 1] || ''))) {
      if (single) { this.i++; return `<mn>${c}</mn>`; }
      const m = /\d*\.?\d+(?:,\d{3})*(?:\.\d+)?|\d+/y;
      m.lastIndex = this.i;
      const hit = m.exec(this.s);
      const text = hit ? hit[0] : c;
      this.i += text.length;
      return `<mn>${esc(text)}</mn>`;
    }
    this.i++;
    if (/[A-Za-z]/.test(c)) return `<mi>${c}</mi>`;
    if (c === '-') return '<mo>−</mo>';
    if (c === "'") return '<mo>′</mo>';
    return `<mo>${esc(c)}</mo>`;
  }

  command() {
    this.i++; // backslash
    let name = '';
    if (/[A-Za-z]/.test(this.s[this.i] || '')) { while (/[A-Za-z]/.test(this.s[this.i] || '')) name += this.s[this.i++]; }
    else if (this.i < this.s.length) name = this.s[this.i++];

    switch (name) {
      case 'frac': case 'dfrac': { const a = this.arg(); const b = this.arg(); return `<mfrac>${a}${b}</mfrac>`; }
      case 'sqrt': {
        this.ws();
        let index = null;
        if (this.peek() === '[') {
          const end = this.s.indexOf(']', this.i);
          const stop = end < 0 ? this.s.length : end;
          index = new Parser(this.s.slice(this.i + 1, stop)).seq();
          this.i = Math.min(stop + 1, this.s.length);
        }
        const a = this.arg();
        return index !== null ? `<mroot>${a}<mrow>${index}</mrow></mroot>` : `<msqrt>${a}</msqrt>`;
      }
      case 'text': case 'mathrm': case 'textbf': {
        const raw = this.rawGroup().replace(/^ /, '\u00a0').replace(/ $/, '\u00a0');
        return `<mtext>${esc(raw)}</mtext>`;
      }
      case 'bar': case 'overline': return `<mover accent="true">${this.arg()}<mo>¯</mo></mover>`;
      case 'hat': return `<mover accent="true">${this.arg()}<mo>^</mo></mover>`;
      case 'left': case 'right': {
        this.ws();
        if (this.peek() === '.') { this.i++; return null; }
        const a = this.atom(true);
        return a;
      }
      case 'quad': case 'qquad': return `<mspace width="${SPACES[name]}"></mspace>`;
      default: break;
    }
    if (name in SPACES) return `<mspace width="${SPACES[name]}"></mspace>`;
    if (LITERALS.has(name)) return `<mo>${esc(name)}</mo>`;
    if (GREEK[name]) return `<mi>${GREEK[name]}</mi>`;
    if (OPS[name]) return `<mo>${OPS[name]}</mo>`;
    if (FUNCS.has(name)) return `<mi mathvariant="normal">${name}</mi>`;
    return `<mtext>${esc('\\' + name)}</mtext>`; // unknown command: show it as text, never fail
  }
}

export function mathToMathML(src, display = false) {
  try {
    const rows = String(src).split('\\\\').map((line) => line.split('&').map((cell) => new Parser(cell).seq()));
    let body;
    if (rows.length === 1 && rows[0].length === 1) body = `<mrow>${rows[0][0]}</mrow>`;
    else body = '<mtable columnalign="left">' + rows.map((r) => '<mtr>' + r.map((c) => `<mtd>${c}</mtd>`).join('') + '</mtr>').join('') + '</mtable>';
    return `<math display="${display ? 'block' : 'inline'}">${body}</math>`;
  } catch (e) {
    return `<code>${esc(src)}</code>`;
  }
}

const DOLLAR = '\uE000';

// Turns card text into safe HTML: escapes everything, then adds math, underlined keywords and line breaks.
export function renderRich(text) {
  if (text === null || text === undefined || text === '') return '';
  const source = String(text).replace(/\\\$/g, DOLLAR);
  const re = /\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g;
  let html = '', last = 0, m;
  const plain = (chunk) => esc(chunk).replace(/__(.+?)__/g, '<u>$1</u>').replace(/\n/g, '<br>');
  while ((m = re.exec(source)) !== null) {
    html += plain(source.slice(last, m.index));
    const display = m[1] !== undefined;
    html += mathToMathML((display ? m[1] : m[2]).replaceAll(DOLLAR, '\\$'), display);
    last = m.index + m[0].length;
  }
  html += plain(source.slice(last));
  return html.replaceAll(DOLLAR, '$');
}
