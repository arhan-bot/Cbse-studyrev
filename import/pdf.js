// Our own PDF reader (no library). Runs fully on the device.
// Reads: objects (also inside object streams), page tree, text (with fonts and ToUnicode maps),
// bookmarks (outline), and the main image of scanned pages (JPEG or raw pixels).
// Does NOT handle: password-protected files, LZW streams, JBIG2/CCITT/JPEG2000 scans, rotated text,
// real table layout, or multi-column reading order. Those are reported to the student, never guessed.

const isWs = (c) => c === 32 || c === 10 || c === 13 || c === 9 || c === 12 || c === 0;
const isDelim = (c) => c === 40 || c === 41 || c === 60 || c === 62 || c === 91 || c === 93 || c === 123 || c === 125 || c === 47 || c === 37;
const isDigit = (c) => c >= 48 && c <= 57;
const PDF_EOF = { eof: true };

const newDict = () => Object.create(null);
export const pdfIsDict = (v) => !!v && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === null;

function u8ToStr(b) {
  let s = '';
  for (let i = 0; i < b.length; i += 0x4000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x4000));
  return s;
}
function arrToStr(a) {
  let s = '';
  for (let i = 0; i < a.length; i += 0x4000) s += String.fromCharCode.apply(null, a.slice(i, i + 0x4000));
  return s;
}
function concatBytes(chunks, total) {
  const out = new Uint8Array(total);
  let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}

// ------------------------------------------------------------------ lexer
class PdfLex {
  constructor(b, p = 0) { this.b = b; this.p = p; }
  skip() {
    const b = this.b;
    while (this.p < b.length) {
      const c = b[this.p];
      if (isWs(c)) this.p++;
      else if (c === 37) { while (this.p < b.length && b[this.p] !== 10 && b[this.p] !== 13) this.p++; }
      else break;
    }
  }
  value(refs) {
    this.skip();
    const b = this.b;
    if (this.p >= b.length) return PDF_EOF;
    const c = b[this.p];
    if (c === 47) {
      this.p++;
      let s = '';
      while (this.p < b.length && !isWs(b[this.p]) && !isDelim(b[this.p])) {
        let ch = b[this.p++];
        if (ch === 35 && this.p + 1 < b.length) {
          const h = String.fromCharCode(b[this.p], b[this.p + 1]);
          if (/^[0-9a-fA-F]{2}$/.test(h)) { ch = parseInt(h, 16); this.p += 2; }
        }
        s += String.fromCharCode(ch);
      }
      return { name: s };
    }
    if (c === 40) return this.litString();
    if (c === 60) { if (b[this.p + 1] === 60) { this.p += 2; return this.dict(refs); } return this.hexString(); }
    if (c === 91) {
      this.p++;
      const arr = [];
      for (;;) {
        this.skip();
        if (this.p >= b.length) break;
        if (b[this.p] === 93) { this.p++; break; }
        const v = this.value(refs);
        if (v === PDF_EOF) break;
        if (v && v.op !== undefined) { if (v.op === 'endobj' || v.op === 'endstream') break; continue; }
        arr.push(v);
      }
      return arr;
    }
    if (c === 62 && b[this.p + 1] === 62) { this.p += 2; return { op: '>>' }; }
    if (c === 93 || c === 41 || c === 123 || c === 125) { this.p++; return { op: String.fromCharCode(c) }; }
    if (isDigit(c) || c === 43 || c === 45 || c === 46) return this.number(refs);
    let s = '';
    while (this.p < b.length && !isWs(b[this.p]) && !isDelim(b[this.p])) s += String.fromCharCode(b[this.p++]);
    if (s === 'true') return true;
    if (s === 'false') return false;
    if (s === 'null') return null;
    return { op: s };
  }
  number(refs) {
    const b = this.b;
    let s = '';
    while (this.p < b.length) {
      const c = b[this.p];
      if (isDigit(c) || c === 46 || c === 45 || c === 43) { s += String.fromCharCode(c); this.p++; } else break;
    }
    let n = parseFloat(s);
    if (Number.isNaN(n)) n = 0;
    if (refs && /^\d+$/.test(s)) {
      const save = this.p;
      this.skip();
      let g = '';
      while (this.p < b.length && isDigit(b[this.p])) g += String.fromCharCode(b[this.p++]);
      if (g) {
        this.skip();
        if (b[this.p] === 82 && (this.p + 1 >= b.length || isWs(b[this.p + 1]) || isDelim(b[this.p + 1]))) { this.p++; return { ref: n, gen: +g }; }
      }
      this.p = save;
    }
    return n;
  }
  litString() {
    const b = this.b;
    this.p++;
    let depth = 1;
    const out = [];
    while (this.p < b.length) {
      let c = b[this.p++];
      if (c === 92) {
        c = b[this.p++];
        if (c === 110) out.push(10);
        else if (c === 114) out.push(13);
        else if (c === 116) out.push(9);
        else if (c === 98) out.push(8);
        else if (c === 102) out.push(12);
        else if (c === 13) { if (b[this.p] === 10) this.p++; }
        else if (c === 10) { /* line continuation */ }
        else if (c >= 48 && c <= 55) {
          let o = c - 48;
          for (let i = 0; i < 2 && b[this.p] >= 48 && b[this.p] <= 55; i++) o = o * 8 + (b[this.p++] - 48);
          out.push(o & 255);
        } else if (c !== undefined) out.push(c);
      } else if (c === 40) { depth++; out.push(c); }
      else if (c === 41) { depth--; if (!depth) break; out.push(c); }
      else out.push(c);
    }
    return { s: arrToStr(out) };
  }
  hexString() {
    const b = this.b;
    this.p++;
    let h = '';
    while (this.p < b.length && b[this.p] !== 62) {
      const ch = String.fromCharCode(b[this.p++]);
      if (/[0-9a-fA-F]/.test(ch)) h += ch;
    }
    this.p++;
    if (h.length % 2) h += '0';
    let s = '';
    for (let i = 0; i < h.length; i += 2) s += String.fromCharCode(parseInt(h.slice(i, i + 2), 16));
    return { s };
  }
  dict(refs) {
    const d = newDict();
    for (;;) {
      this.skip();
      if (this.p >= this.b.length) break;
      if (this.b[this.p] === 62 && this.b[this.p + 1] === 62) { this.p += 2; break; }
      const k = this.value(refs);
      if (k === PDF_EOF) break;
      if (!k || k.name === undefined) { if (k && (k.op === 'endobj' || k.op === 'stream')) break; continue; }
      const v = this.value(refs);
      if (v === PDF_EOF) break;
      if (v && v.op !== undefined) { if (v.op === '>>') break; continue; }
      d[k.name] = v;
    }
    return d;
  }
}

// ------------------------------------------------------------------ stream filters
async function inflateBytes(bytes) {
  const ds = new DecompressionStream('deflate');
  const w = ds.writable.getWriter();
  w.write(bytes).catch(() => {});
  w.close().catch(() => {});
  const r = ds.readable.getReader();
  const chunks = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await r.read();
      if (done) break;
      chunks.push(value); total += value.length;
    }
  } catch (e) { if (!total) throw e; } // keep what could be read from a damaged stream
  return concatBytes(chunks, total);
}

function applyPredictor(data, p) {
  if (!p || !pdfIsDict(p)) return data;
  const pred = p.Predictor || 1;
  if (pred < 10) return data;
  const colors = p.Colors || 1, bpc = p.BitsPerComponent || 8, cols = p.Columns || 1;
  const bpp = Math.max(1, (colors * bpc + 7) >> 3);
  const rowBytes = (cols * colors * bpc + 7) >> 3;
  const rows = Math.floor(data.length / (rowBytes + 1));
  const out = new Uint8Array(rows * rowBytes);
  let prev = new Uint8Array(rowBytes);
  for (let r = 0; r < rows; r++) {
    const ft = data[r * (rowBytes + 1)];
    const line = data.subarray(r * (rowBytes + 1) + 1, r * (rowBytes + 1) + 1 + rowBytes);
    const cur = out.subarray(r * rowBytes, (r + 1) * rowBytes);
    for (let i = 0; i < rowBytes; i++) {
      const left = i >= bpp ? cur[i - bpp] : 0, up = prev[i], ul = i >= bpp ? prev[i - bpp] : 0;
      let v = line[i];
      if (ft === 1) v += left;
      else if (ft === 2) v += up;
      else if (ft === 3) v += (left + up) >> 1;
      else if (ft === 4) {
        const pp = left + up - ul, pa = Math.abs(pp - left), pb = Math.abs(pp - up), pc = Math.abs(pp - ul);
        v += pa <= pb && pa <= pc ? left : pb <= pc ? up : ul;
      }
      cur[i] = v & 255;
    }
    prev = cur;
  }
  return out;
}

function asciiHex(bytes) {
  const out = [];
  let hi = -1;
  for (const c of bytes) {
    if (c === 62) break;
    const ch = String.fromCharCode(c);
    if (!/[0-9a-fA-F]/.test(ch)) continue;
    const v = parseInt(ch, 16);
    if (hi < 0) hi = v; else { out.push(hi * 16 + v); hi = -1; }
  }
  if (hi >= 0) out.push(hi * 16);
  return Uint8Array.from(out);
}
function ascii85(bytes) {
  const out = [];
  let group = [];
  for (let i = 0; i < bytes.length; i++) {
    const c = bytes[i];
    if (isWs(c)) continue;
    if (c === 126) break;
    if (c === 122 && !group.length) { out.push(0, 0, 0, 0); continue; }
    if (c < 33 || c > 117) continue;
    group.push(c - 33);
    if (group.length === 5) {
      let v = 0;
      for (const g of group) v = v * 85 + g;
      out.push((v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255);
      group = [];
    }
  }
  if (group.length > 1) {
    const n = group.length;
    while (group.length < 5) group.push(84);
    let v = 0;
    for (const g of group) v = v * 85 + g;
    const four = [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];
    out.push(...four.slice(0, n - 1));
  }
  return Uint8Array.from(out);
}
function runLength(bytes) {
  const out = [];
  for (let i = 0; i < bytes.length;) {
    const l = bytes[i++];
    if (l === 128) break;
    if (l < 128) { for (let k = 0; k <= l && i < bytes.length; k++) out.push(bytes[i++]); }
    else { const v = bytes[i++]; for (let k = 0; k < 257 - l; k++) out.push(v); }
  }
  return Uint8Array.from(out);
}

// ------------------------------------------------------------------ text helpers
const matMul = (m, n) => [
  m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3],
  m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3],
  m[4] * n[0] + m[5] * n[2] + n[4], m[4] * n[1] + m[5] * n[3] + n[5],
];
const IDENT = [1, 0, 0, 1, 0, 0];

const GLYPHS = {
  space: ' ', exclam: '!', quotedbl: '"', numbersign: '#', dollar: '$', percent: '%', ampersand: '&', quotesingle: "'",
  parenleft: '(', parenright: ')', asterisk: '*', plus: '+', comma: ',', hyphen: '-', period: '.', slash: '/',
  zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9',
  colon: ':', semicolon: ';', less: '<', equal: '=', greater: '>', question: '?', at: '@', bracketleft: '[',
  backslash: '\\', bracketright: ']', asciicircum: '^', underscore: '_', grave: '`', braceleft: '{', bar: '|',
  braceright: '}', asciitilde: '~', bullet: '•', endash: '–', emdash: '—', quoteleft: '‘', quoteright: '’',
  quotedblleft: '“', quotedblright: '”', quotesinglbase: '‚', quotedblbase: '„', fi: 'fi', fl: 'fl', ff: 'ff', ffi: 'ffi', ffl: 'ffl',
  ellipsis: '…', degree: '°', multiply: '×', divide: '÷', minus: '−', plusminus: '±', copyright: '©', registered: '®',
  trademark: '™', section: '§', paragraph: '¶', dagger: '†', daggerdbl: '‡', cent: '¢', sterling: '£', yen: '¥',
  Euro: '€', rupee: '₹', onehalf: '½', onequarter: '¼', threequarters: '¾', nbspace: ' ', hyphenminus: '-',
  periodcentered: '·', guillemotleft: '«', guillemotright: '»', germandbls: 'ß', eacute: 'é', egrave: 'è', aacute: 'á',
};
function glyphToUnicode(name) {
  if (GLYPHS[name] !== undefined) return GLYPHS[name];
  if (/^[A-Za-z]$/.test(name)) return name;
  let m = name.match(/^uni([0-9A-Fa-f]{4})$/);
  if (m) return String.fromCharCode(parseInt(m[1], 16));
  m = name.match(/^u([0-9A-Fa-f]{4,6})$/);
  if (m) return String.fromCodePoint(parseInt(m[1], 16));
  return '';
}

function hexToUtf16(h) {
  let s = '';
  for (let i = 0; i + 3 < h.length + 1; i += 4) s += String.fromCharCode(parseInt(h.slice(i, i + 4).padEnd(4, '0'), 16));
  if (h.length <= 2) s = String.fromCharCode(parseInt(h, 16));
  return s;
}
function parseCMap(text) {
  const map = new Map();
  let codeBytes = 0;
  for (const m of text.matchAll(/begincodespacerange([\s\S]*?)endcodespacerange/g)) {
    const h = m[1].match(/<([0-9a-fA-F]+)>/);
    if (h) codeBytes = Math.max(codeBytes, h[1].length / 2);
  }
  for (const blk of text.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
    for (const m of blk[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]*)>/g)) map.set(parseInt(m[1], 16), hexToUtf16(m[2]));
  }
  for (const blk of text.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    for (const m of blk[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(?:<([0-9a-fA-F]*)>|\[([^\]]*)\])/g)) {
      const lo = parseInt(m[1], 16), hi = parseInt(m[2], 16);
      if (hi < lo || hi - lo > 65535) continue;
      if (m[4] !== undefined) {
        const items = [...m[4].matchAll(/<([0-9a-fA-F]*)>/g)].map((x) => hexToUtf16(x[1]));
        items.forEach((s, i) => { if (lo + i <= hi) map.set(lo + i, s); });
      } else {
        const base = hexToUtf16(m[3]);
        if (!base) continue;
        const head = base.slice(0, -1), last = base.charCodeAt(base.length - 1);
        for (let c = lo; c <= hi; c++) map.set(c, head + String.fromCharCode(last + (c - lo)));
      }
    }
  }
  return { map, codeBytes };
}

// PDF text string (bookmark titles): UTF-16BE with BOM, or PDFDocEncoding (close to Windows-1252).
function pdfTextString(s) {
  if (!s || s.s === undefined) return '';
  const t = s.s;
  if (t.charCodeAt(0) === 0xfe && t.charCodeAt(1) === 0xff) {
    let o = '';
    for (let i = 2; i + 1 < t.length; i += 2) o += String.fromCharCode((t.charCodeAt(i) << 8) | t.charCodeAt(i + 1));
    return o;
  }
  if (t.charCodeAt(0) === 0xef && t.charCodeAt(1) === 0xbb && t.charCodeAt(2) === 0xbf) {
    try { return new TextDecoder('utf-8').decode(Uint8Array.from(t.slice(3), (c) => c.charCodeAt(0))); } catch { /* fall through */ }
  }
  return new TextDecoder('windows-1252').decode(Uint8Array.from(t, (c) => c.charCodeAt(0)));
}

const BULLET_START = /^(?:[•●○▪■◦‣·–—-]\s|\(?\d{1,2}[.)]\s|\(?[a-z][.)]\s|\([ivx]+\)\s)/i;

// ------------------------------------------------------------------ the document
export class PdfDoc {
  constructor(buffer) {
    this.bytes = new Uint8Array(buffer);
    this.str = u8ToStr(this.bytes);
    this.objs = new Map();
    this.trailer = null;
    this.warnings = [];
    this.fontCache = new Map();
    this.pageCache = new Map();
    this.pages = [];
  }

  async load() {
    if (this.str.slice(0, 1024).indexOf('%PDF-') < 0) throw new Error('This does not look like a PDF file.');
    const re = /(\d{1,10})\s+(\d{1,5})\s+obj\b/g;
    let m;
    while ((m = re.exec(this.str))) {
      if (m.index > 0 && !isWs(this.bytes[m.index - 1]) && this.bytes[m.index - 1] !== 62) continue;
      const num = +m[1];
      const lex = new PdfLex(this.bytes, m.index + m[0].length);
      let val;
      try { val = lex.value(true); } catch { continue; }
      if (val === PDF_EOF || (val && val.op !== undefined)) continue;
      let stream = null;
      if (pdfIsDict(val)) {
        lex.skip();
        if (this.str.startsWith('stream', lex.p)) {
          let p = lex.p + 6;
          if (this.bytes[p] === 13 && this.bytes[p + 1] === 10) p += 2;
          else if (this.bytes[p] === 10 || this.bytes[p] === 13) p += 1;
          let end = -1;
          if (typeof val.Length === 'number' && val.Length >= 0) {
            let q = p + val.Length;
            while (q < this.bytes.length && isWs(this.bytes[q])) q++;
            if (this.str.startsWith('endstream', q)) end = p + val.Length;
          }
          if (end < 0) {
            end = this.str.indexOf('endstream', p);
            if (end < 0) end = this.bytes.length;
            else { if (this.bytes[end - 1] === 10) end--; if (this.bytes[end - 1] === 13) end--; }
          }
          stream = { start: p, end };
          re.lastIndex = Math.max(re.lastIndex, end);
        }
      }
      this.objs.set(num, { value: val, stream });
    }
    // trailer(s): keep the last one that has a Root
    const tre = /trailer\s*<</g;
    while ((m = tre.exec(this.str))) {
      const lex = new PdfLex(this.bytes, m.index + m[0].length - 2);
      try { const d = lex.value(true); if (pdfIsDict(d) && d.Root) this.trailer = d; } catch { /* ignore */ }
    }
    for (const o of this.objs.values()) {
      if (pdfIsDict(o.value) && o.value.Type && o.value.Type.name === 'XRef' && o.value.Root) this.trailer = o.value;
    }
    if (this.trailer && this.trailer.Encrypt) throw new Error('This PDF is password-protected. Remove the password (open it, then print or save a copy without a password) and try again.');
    // object streams
    for (const [num, o] of [...this.objs]) {
      if (o.stream && pdfIsDict(o.value) && o.value.Type && o.value.Type.name === 'ObjStm') {
        try { await this.loadObjStm(o); } catch { this.warnings.push('Part of this PDF could not be read.'); }
      }
    }
    if (this.trailer && this.trailer.Encrypt) throw new Error('This PDF is password-protected. Remove the password and try again.');
    if (!this.trailer || !this.trailer.Root) {
      const cat = [...this.objs.entries()].find(([, o]) => pdfIsDict(o.value) && o.value.Type && o.value.Type.name === 'Catalog');
      if (!cat) throw new Error('This PDF could not be read (its structure is damaged).');
      this.trailer = Object.assign(newDict(), { Root: { ref: cat[0], gen: 0 } });
    }
    if (this.trailer.Encrypt) throw new Error('This PDF is password-protected. Remove the password and try again.');
    this.collectPages();
    if (!this.pages.length) throw new Error('No pages were found in this PDF.');
    return this;
  }

  async loadObjStm(o) {
    const { data } = await this.streamData(o);
    const n = this.resolve(o.value.N), first = this.resolve(o.value.First);
    const lex = new PdfLex(data, 0);
    const pairs = [];
    for (let i = 0; i < n; i++) { const a = lex.value(false), b = lex.value(false); pairs.push([a, b]); }
    for (const [num, off] of pairs) {
      if (this.objs.has(num)) continue; // a directly stored (usually newer) object wins
      const l2 = new PdfLex(data, first + off);
      let v;
      try { v = l2.value(true); } catch { continue; }
      if (v !== PDF_EOF) this.objs.set(num, { value: v, stream: null });
    }
  }

  resolve(v) {
    let guard = 0;
    while (v && v.ref !== undefined && guard++ < 20) { const o = this.objs.get(v.ref); v = o ? o.value : null; }
    return v === undefined ? null : v;
  }
  streamObj(v) { return v && v.ref !== undefined ? this.objs.get(v.ref) : null; }

  // Decodes a stream. For image filters it stops and reports the filters left over.
  async streamData(o) {
    const dict = o.value;
    let filters = this.resolve(dict.Filter ?? dict.F);
    filters = filters == null ? [] : (Array.isArray(filters) ? filters.map((f) => this.resolve(f)) : [filters]);
    let parms = this.resolve(dict.DecodeParms ?? dict.DP);
    parms = Array.isArray(parms) ? parms.map((p) => this.resolve(p)) : [parms];
    let data = this.bytes.subarray(o.stream.start, o.stream.end);
    for (let i = 0; i < filters.length; i++) {
      const f = filters[i] && filters[i].name;
      if (f === 'FlateDecode' || f === 'Fl') data = applyPredictor(await inflateBytes(data), parms[i]);
      else if (f === 'ASCIIHexDecode' || f === 'AHx') data = asciiHex(data);
      else if (f === 'ASCII85Decode' || f === 'A85') data = ascii85(data);
      else if (f === 'RunLengthDecode' || f === 'RL') data = runLength(data);
      else if (f === 'LZWDecode' || f === 'LZW') throw new Error('unsupported LZW');
      else return { data, rest: filters.slice(i).map((x) => x || { name: '?' }) };
    }
    return { data, rest: [] };
  }

  collectPages() {
    const root = this.resolve(this.trailer.Root);
    const pages = [];
    const seen = new Set();
    const walk = (ref, inherited) => {
      const node = this.resolve(ref);
      if (!pdfIsDict(node)) return;
      if (ref && ref.ref !== undefined) { if (seen.has(ref.ref)) return; seen.add(ref.ref); }
      const inh = { Resources: node.Resources !== undefined ? node.Resources : inherited.Resources, MediaBox: node.MediaBox !== undefined ? node.MediaBox : inherited.MediaBox };
      const kids = this.resolve(node.Kids);
      if (Array.isArray(kids)) kids.forEach((k) => walk(k, inh));
      else pages.push({ ref: ref && ref.ref, dict: node, resources: inh.Resources, mediaBox: inh.MediaBox });
    };
    if (pdfIsDict(root) && root.Pages) walk(root.Pages, {});
    if (!pages.length) {
      [...this.objs.entries()].filter(([, o]) => pdfIsDict(o.value) && o.value.Type && o.value.Type.name === 'Page')
        .sort((a, b) => a[0] - b[0]).forEach(([n, o]) => pages.push({ ref: n, dict: o.value, resources: o.value.Resources, mediaBox: o.value.MediaBox }));
    }
    this.pages = pages;
  }
  get pageCount() { return this.pages.length; }

  // ---------------------------------------------------------------- fonts
  async fontFor(resources, name) {
    const res = this.resolve(resources);
    const fonts = pdfIsDict(res) ? this.resolve(res.Font) : null;
    const ref = fonts && fonts[name];
    if (!ref) return this.defaultFont();
    const key = ref.ref !== undefined ? `r${ref.ref}` : null;
    if (key && this.fontCache.has(key)) return this.fontCache.get(key);
    const dict = this.resolve(ref);
    const f = await this.buildFont(dict);
    if (key) this.fontCache.set(key, f);
    return f;
  }
  defaultFont() {
    if (!this._defFont) this._defFont = { two: false, map: null, enc: null, first: 0, widths: null, dw: 500, undecodable: false };
    return this._defFont;
  }
  async buildFont(dict) {
    const f = this.defaultFont() && { two: false, map: null, enc: null, first: 0, widths: null, dw: 500, cid: null, undecodable: false };
    if (!pdfIsDict(dict)) return f;
    const sub = this.resolve(dict.Subtype);
    f.two = !!sub && sub.name === 'Type0';
    const bf = this.resolve(dict.BaseFont);
    f.bold = !!(bf && /bold|black|heavy|demi/i.test(bf.name));
    const tu = this.streamObj(dict.ToUnicode);
    if (tu && tu.stream) {
      try {
        const { data } = await this.streamData(tu);
        const cm = parseCMap(u8ToStr(data));
        f.map = cm.map;
        if (f.two && cm.codeBytes === 1) f.two = false;
      } catch { /* no map */ }
    }
    if (f.two) {
      const desc = this.resolve(dict.DescendantFonts);
      const d0 = Array.isArray(desc) ? this.resolve(desc[0]) : null;
      if (pdfIsDict(d0)) {
        const bf2 = this.resolve(d0.BaseFont);
        if (bf2 && /bold|black|heavy|demi/i.test(bf2.name)) f.bold = true;
        const dw = this.resolve(d0.DW);
        f.dw = typeof dw === 'number' ? dw : 1000;
        const w = this.resolve(d0.W);
        f.cid = new Map();
        if (Array.isArray(w)) {
          for (let i = 0; i < w.length;) {
            const c = this.resolve(w[i]);
            const nx = this.resolve(w[i + 1]);
            if (Array.isArray(nx)) { nx.forEach((x, k) => f.cid.set(c + k, this.resolve(x))); i += 2; }
            else { const wv = this.resolve(w[i + 2]); for (let k = c; k <= nx && k - c < 70000; k++) f.cid.set(k, wv); i += 3; }
          }
        }
      }
      if (!f.map) f.undecodable = true;
    } else {
      const fc = this.resolve(dict.FirstChar);
      f.first = typeof fc === 'number' ? fc : 0;
      const w = this.resolve(dict.Widths);
      if (Array.isArray(w)) f.widths = w.map((x) => this.resolve(x));
      if (!f.map) f.enc = this.buildEncoding(this.resolve(dict.Encoding));
    }
    return f;
  }
  buildEncoding(enc) {
    const base = new Array(256);
    const baseName = pdfIsDict(enc) ? (this.resolve(enc.BaseEncoding) || {}).name : (enc && enc.name);
    const label = baseName === 'MacRomanEncoding' ? 'macintosh' : 'windows-1252';
    let dec;
    try { dec = new TextDecoder(label); } catch { dec = new TextDecoder('windows-1252'); }
    for (let i = 0; i < 256; i++) base[i] = i < 32 ? '' : dec.decode(Uint8Array.of(i));
    // In WinAnsiEncoding the unused codes are drawn as a bullet.
    if (label === 'windows-1252') [127, 129, 141, 143, 144, 157].forEach((c) => { base[c] = '•'; });
    if (pdfIsDict(enc)) {
      const diff = this.resolve(enc.Differences);
      if (Array.isArray(diff)) {
        let code = 0;
        for (const item of diff) {
          const it = this.resolve(item);
          if (typeof it === 'number') code = it;
          else if (it && it.name !== undefined) { base[code & 255] = glyphToUnicode(it.name); code++; }
        }
      }
    }
    return base;
  }
  // Splits one shown string into parts: { t: text, w: width in 1/1 em units, sp: is a plain space code }
  decodeShow(font, s) {
    const parts = [];
    if (font.two) {
      for (let i = 0; i + 1 < s.length; i += 2) {
        const code = (s.charCodeAt(i) << 8) | s.charCodeAt(i + 1);
        const t = font.map ? font.map.get(code) : undefined;
        const w = font.cid && font.cid.get(code);
        parts.push({ t: t !== undefined ? t : (font.undecodable ? '\uFFFD' : ''), w: (w !== undefined && w !== null ? w : font.dw) / 1000, sp: false });
      }
    } else {
      for (let i = 0; i < s.length; i++) {
        const code = s.charCodeAt(i);
        let t;
        if (font.map && font.map.has(code)) t = font.map.get(code);
        else if (font.enc) t = font.enc[code];
        else t = code >= 32 ? String.fromCharCode(code) : '';
        const w = font.widths ? font.widths[code - font.first] : undefined;
        parts.push({ t: t === undefined ? '' : t, w: (typeof w === 'number' ? w : font.dw) / 1000, sp: code === 32 });
      }
    }
    return { parts };
  }

  // ---------------------------------------------------------------- page content
  async pageContentBytes(page) {
    let c = this.resolve(page.dict.Contents);
    const list = Array.isArray(c) ? page.dict.Contents.map((x) => x) : [page.dict.Contents];
    const chunks = [];
    let total = 0;
    for (const ref of list) {
      const o = this.streamObj(ref);
      if (!o || !o.stream) continue;
      try {
        const { data } = await this.streamData(o);
        chunks.push(data, Uint8Array.of(10)); total += data.length + 1;
      } catch (e) { throw new Error('A page uses a compression type this reader does not support.'); }
    }
    return concatBytes(chunks, total);
  }

  // Reads one page: text runs and image references. Cached.
  async readPage(index) {
    if (this.pageCache.has(index)) return this.pageCache.get(index);
    const page = this.pages[index];
    const out = { runs: [], images: [], error: null };
    try {
      const bytes = await this.pageContentBytes(page);
      await this.interpret(bytes, page.resources, IDENT, out, 0);
    } catch (e) { out.error = e.message; }
    out.lines = this.buildLines(out.runs);
    delete out.runs; // keep memory small: only the lines are needed afterwards
    out.chars = out.lines.reduce((n, l) => n + l.text.replace(/\s/g, '').length, 0);
    out.garbled = out.lines.reduce((n, l) => n + (l.text.match(/\uFFFD/g) || []).length, 0);
    this.pageCache.set(index, out);
    return out;
  }

  async interpret(bytes, resources, baseCtm, out, depth) {
    const lex = new PdfLex(bytes, 0);
    const stack = [];
    const gsStack = [];
    let ctm = baseCtm;
    let tm = IDENT, tlm = IDENT, font = this.defaultFont(), size = 1, leading = 0, tc = 0, tw = 0, th = 1;
    const res = this.resolve(resources);
    let ops = 0;

    const show = (s) => {
      const { parts } = this.decodeShow(font, s);
      const trm = matMul(tm, ctm);
      const scale = Math.hypot(trm[0], trm[1]) || 1;
      let cum = 0;
      for (const p of parts) {
        const adv = (p.w * size + tc + (p.sp ? tw : 0)) * th;
        if (p.t !== '') out.runs.push({ x: trm[4] + cum * scale, y: trm[5], size: size * scale, t: p.t, w: adv * scale, b: !!font.bold });
        cum += adv;
      }
      tm = matMul([1, 0, 0, 1, cum, 0], tm);
    };
    const nextLine = (tx, ty) => { tlm = matMul([1, 0, 0, 1, tx, ty], tlm); tm = tlm; };

    for (;;) {
      const v = lex.value(false);
      if (v === PDF_EOF) break;
      if (!v || v.op === undefined) { stack.push(v); if (stack.length > 200) stack.shift(); continue; }
      const op = v.op;
      if (++ops % 4000 === 0) await Promise.resolve();
      const a = stack;
      switch (op) {
        case 'q': gsStack.push(ctm); break;
        case 'Q': if (gsStack.length) ctm = gsStack.pop(); break;
        case 'cm': if (a.length >= 6) ctm = matMul(a.slice(-6).map(Number), ctm); break;
        case 'BT': tm = tlm = IDENT; break;
        case 'Tf': {
          const nm = a[a.length - 2];
          size = Number(a[a.length - 1]) || 1;
          if (nm && nm.name !== undefined) font = await this.fontFor(resources, nm.name);
          break;
        }
        case 'TL': leading = Number(a[a.length - 1]) || 0; break;
        case 'Tc': tc = Number(a[a.length - 1]) || 0; break;
        case 'Tw': tw = Number(a[a.length - 1]) || 0; break;
        case 'Tz': th = (Number(a[a.length - 1]) || 100) / 100; break;
        case 'Td': nextLine(Number(a[a.length - 2]) || 0, Number(a[a.length - 1]) || 0); break;
        case 'TD': leading = -(Number(a[a.length - 1]) || 0); nextLine(Number(a[a.length - 2]) || 0, Number(a[a.length - 1]) || 0); break;
        case 'Tm': if (a.length >= 6) { tm = tlm = a.slice(-6).map(Number); } break;
        case 'T*': nextLine(0, -leading); break;
        case 'Tj': { const s = a[a.length - 1]; if (s && s.s !== undefined) show(s.s); break; }
        case "'": { nextLine(0, -leading); const s = a[a.length - 1]; if (s && s.s !== undefined) show(s.s); break; }
        case '"': { tw = Number(a[a.length - 3]) || 0; tc = Number(a[a.length - 2]) || 0; nextLine(0, -leading); const s = a[a.length - 1]; if (s && s.s !== undefined) show(s.s); break; }
        case 'TJ': {
          const arr = a[a.length - 1];
          if (Array.isArray(arr)) {
            for (const it of arr) {
              if (it && it.s !== undefined) show(it.s);
              else if (typeof it === 'number') {
                const tx = (-it / 1000) * size * th;
                if (it < -200) { const q = matMul(tm, ctm); out.runs.push({ x: q[4], y: q[5], size: size * (Math.hypot(q[0], q[1]) || 1), t: ' ', w: 0, b: false }); }
                tm = matMul([1, 0, 0, 1, tx, 0], tm);
              }
            }
          }
          break;
        }
        case 'BI': {
          out.images.push({ inline: true });
          // skip the inline image data: find "EI" between whitespace after "ID"
          const sb = lex.b;
          let i = lex.p;
          while (i < sb.length && !(sb[i] === 73 && sb[i + 1] === 68 && isWs(sb[i + 2]))) i++;
          i += 3;
          while (i < sb.length && !(sb[i] === 69 && sb[i + 1] === 73 && isWs(sb[i - 1]) && (i + 2 >= sb.length || isWs(sb[i + 2])))) i++;
          lex.p = i + 2;
          break;
        }
        case 'Do': {
          const nm = a[a.length - 1];
          const xo = pdfIsDict(res) ? this.resolve(res.XObject) : null;
          const ref = xo && nm && nm.name !== undefined ? xo[nm.name] : null;
          const o = this.streamObj(ref);
          if (o && pdfIsDict(o.value)) {
            const st = this.resolve(o.value.Subtype);
            if (st && st.name === 'Image') out.images.push({ ref: ref.ref, w: this.resolve(o.value.Width) || 0, h: this.resolve(o.value.Height) || 0 });
            else if (st && st.name === 'Form' && depth < 3 && o.stream) {
              try {
                const { data } = await this.streamData(o);
                const m = this.resolve(o.value.Matrix);
                const fm = Array.isArray(m) && m.length === 6 ? m.map((x) => Number(this.resolve(x))) : IDENT;
                await this.interpret(data, o.value.Resources || resources, matMul(fm, ctm), out, depth + 1);
              } catch { /* ignore a broken form */ }
            }
          }
          break;
        }
        default: break;
      }
      stack.length = 0;
    }
  }

  // Groups text pieces into lines (top to bottom, left to right).
  // Some PDFs draw every letter several times a hair apart (fake bold). Duplicates are removed here.
  buildLines(segs) {
    const sorted = segs.filter((r) => r.t !== '').sort((p, q) => (q.y - p.y) || (p.x - q.x));
    const groups = [];
    for (const r of sorted) {
      let g = groups.length ? groups[groups.length - 1] : null;
      if (!g || Math.abs(g.y - r.y) > Math.max(2, Math.max(g.size, r.size) * 0.45)) { g = { y: r.y, size: r.size, segs: [] }; groups.push(g); }
      g.segs.push(r);
    }
    const lines = [];
    for (const g of groups) {
      g.segs.sort((p, q) => p.x - q.x);
      const kept = [];
      for (const r of g.segs) {
        if (r.t !== ' ') {
          let dup = false;
          for (let k = kept.length - 1; k >= 0 && kept[k].x >= r.x - r.size * 0.12; k--) {
            if (kept[k].t === r.t && Math.abs(kept[k].y - r.y) < r.size * 0.3) { dup = true; break; }
          }
          if (dup) continue;
        }
        kept.push(r);
      }
      let text = '', prev = null, allBold = true, any = false, first = null, last = null;
      const sizes = new Map();
      for (const r of kept) {
        if (prev && r.t !== ' ' && prev.t !== ' ') {
          const gap = r.x - (prev.x + prev.w);
          if (gap > r.size * 0.2 && !/\s$/.test(text) && !/^\s/.test(r.t)) text += ' ';
        }
        text += r.t;
        if (r.t.trim()) {
          any = true; if (!r.b) allBold = false;
          if (!first) first = r; last = r;
          const k = Math.round(r.size * 2) / 2;
          sizes.set(k, (sizes.get(k) || 0) + r.t.length);
        }
        prev = r;
      }
      if (!any) continue;
      let size = 0, best = -1;
      for (const [k, n] of sizes) if (n > best) { best = n; size = k; }
      const t = text.replace(/[ \t]+/g, ' ').trim();
      if (t) lines.push({ text: t, y: g.y, x: first.x, x1: last.x + last.w, size, bold: allBold });
    }
    return lines;
  }

  // Most common font size (by characters) across a set of line lists.
  bodySize(lineLists) {
    const m = new Map();
    for (const ls of lineLists) for (const l of ls) m.set(l.size, (m.get(l.size) || 0) + l.text.length);
    let size = 0, best = -1;
    for (const [k, n] of m) if (n > best) { best = n; size = k; }
    return size || 10;
  }

  // Turns lines of one or more pages into blocks: { heading:boolean, text }
  toBlocks(pageLines, body) {
    const blocks = [];
    let cur = null, prev = null;
    const NUMHEAD = /^\d+\.\d+(\.\d+)*\s+[A-Z]/;
    const isHead = (l) => l.text.length <= 120 && !/[.;,:]$/.test(l.text) &&
      (l.size >= body * 1.3 || (l.bold && l.text.length <= 100 && l.text.split(' ').length <= 14) || (NUMHEAD.test(l.text) && l.text.length <= 100));
    const flush = () => { if (cur) { blocks.push(cur); cur = null; } };
    for (const lines of pageLines) {
      prev = null;
      const minX = Math.min(...lines.map((l) => l.x)), maxX = Math.max(...lines.map((l) => l.x1 || 0));
      const short = (l) => maxX - minX > 100 && (l.x1 || 0) < minX + 0.72 * (maxX - minX);
      for (const l of lines) {
        const head = isHead(l);
        const gap = prev ? prev.y - l.y : 0;
        const afterShort = prev && !head && short(prev) && /^[A-Z0-9(]/.test(l.text) && !/[,-]$/.test(prev.text);
        if (head) {
          if (cur && cur.heading && prev && Math.abs(prev.size - l.size) < 0.6 && gap < l.size * 1.8) cur.text += ' ' + l.text;
          else { flush(); cur = { heading: true, text: l.text }; }
        } else if (!cur || cur.heading || gap > l.size * 1.5 || afterShort || BULLET_START.test(l.text)) {
          flush(); cur = { heading: false, text: l.text };
        } else if (/[A-Za-z]-$/.test(cur.text) && /^[a-z]/.test(l.text)) cur.text = cur.text.slice(0, -1) + l.text;
        else cur.text += ' ' + l.text;
        prev = l;
      }
      if (cur && !cur.heading) { /* a paragraph may continue on the next page; keep it open */ }
    }
    flush();
    return blocks;
  }

  // ---------------------------------------------------------------- bookmarks and chapters
  namedDest(key) {
    const root = this.resolve(this.trailer.Root);
    const dests = this.resolve(root.Dests);
    if (pdfIsDict(dests) && dests[key] !== undefined) return this.resolve(dests[key]);
    const names = this.resolve(root.Names);
    const tree = pdfIsDict(names) ? names.Dests : null;
    const walk = (node, depth) => {
      const n = this.resolve(node);
      if (!pdfIsDict(n) || depth > 12) return undefined;
      const arr = this.resolve(n.Names);
      if (Array.isArray(arr)) for (let i = 0; i + 1 < arr.length; i += 2) { const k = this.resolve(arr[i]); if (k && k.s === key) return this.resolve(arr[i + 1]); }
      const kids = this.resolve(n.Kids);
      if (Array.isArray(kids)) for (const k of kids) { const r = walk(k, depth + 1); if (r !== undefined) return r; }
      return undefined;
    };
    return tree ? walk(tree, 0) : undefined;
  }
  destPage(item) {
    let dest = this.resolve(item.Dest);
    if (dest == null) { const act = this.resolve(item.A); if (pdfIsDict(act)) dest = this.resolve(act.D); }
    if (dest && (dest.name !== undefined || dest.s !== undefined)) dest = this.namedDest(dest.name !== undefined ? dest.name : dest.s);
    if (pdfIsDict(dest)) dest = this.resolve(dest.D);
    if (Array.isArray(dest) && dest[0] && dest[0].ref !== undefined) {
      const i = this.pages.findIndex((p) => p.ref === dest[0].ref);
      return i;
    }
    return -1;
  }
  outline() {
    const root = this.resolve(this.trailer.Root);
    const ol = pdfIsDict(root) ? this.resolve(root.Outlines) : null;
    if (!pdfIsDict(ol) || !ol.First) return [];
    let count = 0;
    const walk = (first, depth) => {
      const out = [];
      let ref = first, guard = 0;
      while (ref && guard++ < 3000 && count++ < 6000) {
        const it = this.resolve(ref);
        if (!pdfIsDict(it)) break;
        out.push({ title: pdfTextString(this.resolve(it.Title)).trim(), page: this.destPage(it), kids: depth < 2 ? walk(it.First, depth + 1) : [] });
        ref = it.Next;
      }
      return out;
    };
    return walk(ol.First, 0);
  }

  // Suggests chapters: [{ title, from, to, source: 'bookmarks'|'headings' }] with 0-based pages.
  async suggestChapters(onProgress) {
    const ol = this.outline();
    const usable = (list) => list.filter((e) => e.title && e.page >= 0);
    let list = usable(ol);
    if (new Set(list.map((e) => e.page)).size < 2) list = usable(ol.flatMap((e) => e.kids));
    if (new Set(list.map((e) => e.page)).size >= 2) {
      return { source: 'bookmarks', chapters: this.rangesFrom(list.map((e) => ({ title: e.title, page: e.page }))) };
    }
    // fall back: chapter-like headings found in the page text
    const found = [];
    const counts = new Map();
    const cand = [];
    const bodyLists = [];
    for (let i = 0; i < this.pageCount; i++) {
      const pg = await this.readPage(i);
      bodyLists.push(pg.lines);
      if (onProgress) onProgress(i + 1, this.pageCount);
    }
    const body = this.bodySize(bodyLists);
    const CH = /^(chapter|unit|lesson|part)\s+([0-9]+|[ivxlc]+|one|two|three|four|five|six|seven|eight|nine|ten)\b/i;
    bodyLists.forEach((lines, i) => {
      lines.slice(0, 4).forEach((l) => {
        const t = l.text.trim();
        if (t.length > 120) return;
        const big = l.size >= body * 1.4 && !/[.;,]$/.test(t);
        if (CH.test(t) || (big && lines[0] === l)) { cand.push({ title: t, page: i, pattern: CH.test(t) }); counts.set(t, (counts.get(t) || 0) + 1); }
      });
    });
    for (const c of cand) {
      if ((counts.get(c.title) || 0) > 2) continue; // repeated on many pages = running header
      if (found.length && found[found.length - 1].page === c.page) continue;
      found.push(c);
    }
    const strong = found.filter((c) => c.pattern);
    const use = strong.length >= 2 ? strong : found;
    if (use.length < 2) return { source: 'none', chapters: [] };
    return { source: 'headings', chapters: this.rangesFrom(use) };
  }
  rangesFrom(starts) {
    const s = [...starts].sort((p, q) => p.page - q.page);
    const uniq = [];
    for (const e of s) if (!uniq.length || uniq[uniq.length - 1].page !== e.page) uniq.push(e);
    return uniq.map((e, i) => ({ title: e.title.slice(0, 160), from: e.page, to: i + 1 < uniq.length ? uniq[i + 1].page - 1 : this.pageCount - 1 }));
  }

  // ---------------------------------------------------------------- page status and scanned pages
  // Quick facts about every page: does it have text, does it have an image.
  async scanPages(onProgress, signal) {
    const info = [];
    for (let i = 0; i < this.pageCount; i++) {
      if (signal && signal.aborted) throw new Error('Cancelled');
      const pg = await this.readPage(i);
      const hasImage = pg.images.length > 0;
      info.push({ index: i, chars: pg.chars, hasImage, scanned: pg.chars < 20 && hasImage, garbled: pg.chars > 0 && pg.garbled / (pg.chars + pg.garbled) > 0.3, error: pg.error });
      if (onProgress && i % 5 === 4) onProgress(i + 1, this.pageCount);
    }
    if (onProgress) onProgress(this.pageCount, this.pageCount);
    return info;
  }

  pageHeight(i) {
    const mb = this.resolve(this.pages[i].mediaBox);
    if (Array.isArray(mb) && mb.length === 4) { const v = mb.map((x) => Number(this.resolve(x))); if (v.every(Number.isFinite) && v[3] !== v[1]) return Math.abs(v[3] - v[1]); }
    return 842;
  }
  // Lines in the top or bottom tenth of the page
  isEdgeLine(i, l) { const h = this.pageHeight(i); return l.y > h * 0.9 || l.y < h * 0.1; }

  // Lines that repeat at the top or bottom of many pages (running headers, "Reprint 2026-27", page numbers).
  async furniture() {
    if (this._furn) return this._furn;
    const key = (t) => t.toLowerCase().replace(/\d+/g, '#').replace(/\s+/g, ' ').trim();
    const counts = new Map();
    for (let i = 0; i < this.pageCount; i++) {
      const ls = (await this.readPage(i)).lines;
      const seen = new Set();
      ls.filter((l) => this.isEdgeLine(i, l)).forEach((l) => { const k = key(l.text); if (!seen.has(k)) { seen.add(k); counts.set(k, (counts.get(k) || 0) + 1); } });
    }
    const need = Math.max(3, Math.ceil(this.pageCount * 0.3));
    this._furn = { key, set: new Set([...counts].filter(([k, c]) => c >= need && k.length <= 80).map(([k]) => k)) };
    return this._furn;
  }
  async cleanLines(i) {
    const ls = (await this.readPage(i)).lines;
    const f = await this.furniture();
    return ls.filter((l) => !(this.isEdgeLine(i, l) && (f.set.has(f.key(l.text)) || /^(page\s*)?\d{1,4}$/i.test(l.text))));
  }

  // Text sections for pages [from..to] (0-based, inclusive) that have text.
  async textSections(from, to, title) {
    const lists = [];
    for (let i = from; i <= to; i++) lists.push(await this.cleanLines(i));
    const body = this.bodySize(lists);
    const blocks = this.toBlocks(lists, body);
    const sections = [];
    let cur = null;
    for (const b of blocks) {
      if (b.heading) { cur = { title: b.text, parts: [] }; sections.push(cur); }
      else { if (!cur) { cur = { title, parts: [] }; sections.push(cur); } cur.parts.push(b.text); }
    }
    const out = [];
    for (const sc of sections) {
      const text = sc.parts.join('\n\n');
      if (!text.trim()) continue;
      if (text.length <= 7000) { out.push({ title: sc.title.slice(0, 160), text }); continue; }
      // very long section: cut at paragraph ends so each part stays a sensible size
      let part = [], len = 0, n = 1;
      const flush = () => { if (part.length) { out.push({ title: `${sc.title.slice(0, 140)} (part ${n++})`, text: part.join('\n\n') }); part = []; len = 0; } };
      for (const para of sc.parts) { if (len + para.length > 6000) flush(); part.push(para); len += para.length + 2; }
      flush();
    }
    return out;
  }

  // The main image of a page: { kind:'jpeg', bytes } | { kind:'raw', ... } | { kind:'unsupported', filter } | null
  async pageImage(index) {
    const pg = await this.readPage(index);
    const imgs = pg.images.filter((i) => i.ref !== undefined).sort((p, q) => (q.w * q.h) - (p.w * p.h));
    if (!imgs.length) return null;
    const o = this.objs.get(imgs[0].ref);
    const d = o.value;
    const width = this.resolve(d.Width), height = this.resolve(d.Height);
    let res;
    try { res = await this.streamData(o); } catch (e) { return { kind: 'unsupported', filter: 'LZW' }; }
    if (res.rest.length) {
      const f = res.rest[res.rest.length - 1].name;
      if (f === 'DCTDecode' || f === 'DCT') return { kind: 'jpeg', bytes: res.data, width, height };
      return { kind: 'unsupported', filter: f === 'JBIG2Decode' ? 'JBIG2' : f === 'CCITTFaxDecode' ? 'CCITT fax' : f === 'JPXDecode' ? 'JPEG 2000' : f };
    }
    let comps = 1, palette = null;
    const cs = this.resolve(d.ColorSpace);
    const csName = (x) => { const r = this.resolve(x); return r && r.name; };
    if (d.ImageMask === true) comps = 1;
    else if (cs && cs.name) comps = cs.name === 'DeviceRGB' || cs.name === 'CalRGB' ? 3 : cs.name === 'DeviceCMYK' ? 4 : 1;
    else if (Array.isArray(cs)) {
      const kind = csName(cs[0]);
      if (kind === 'ICCBased') { const so = this.streamObj(cs[1]); const n = so ? this.resolve(so.value.N) : 3; comps = n || 3; }
      else if (kind === 'Indexed' || kind === 'I') {
        comps = 1;
        const lk = this.resolve(cs[3]);
        if (lk && lk.s !== undefined) palette = Uint8Array.from(lk.s, (c) => c.charCodeAt(0));
        else { const so = this.streamObj(cs[3]); if (so && so.stream) { try { palette = (await this.streamData(so)).data; } catch { /* none */ } } }
        const base = this.resolve(cs[1]);
        const bn = base && (base.name || (Array.isArray(base) && csName(base[0])));
        palette = palette ? { data: palette, comps: bn === 'DeviceGray' || bn === 'CalGray' ? 1 : bn === 'DeviceCMYK' ? 4 : 3 } : null;
      } else if (kind === 'CalRGB' || kind === 'Lab') comps = 3;
      else if (kind === 'CalGray') comps = 1;
    }
    const bpc = d.ImageMask === true ? 1 : (this.resolve(d.BitsPerComponent) || 8);
    const dec = this.resolve(d.Decode);
    const invert = Array.isArray(dec) && Number(this.resolve(dec[0])) === 1 && comps === 1 && !palette;
    return { kind: 'raw', width, height, bpc, comps, palette, invert, data: res.data };
  }
}

export async function openPdf(buffer) {
  const doc = new PdfDoc(buffer);
  await doc.load();
  return doc;
}

// Converts raw PDF pixel data into RGBA (for turning scanned pages into pictures).
export function pdfRawToRgba(img) {
  const { width: w, height: h, bpc, comps, palette, invert, data } = img;
  const out = new Uint8ClampedArray(w * h * 4);
  const rowBytes = Math.ceil((w * comps * bpc) / 8);
  const maxv = (1 << Math.min(bpc, 8)) - 1;
  const sample = (row, idx) => {
    if (bpc === 8) return data[row * rowBytes + idx] ?? 255;
    if (bpc === 16) return data[row * rowBytes + idx * 2] ?? 255;
    const bit = idx * bpc;
    const byte = data[row * rowBytes + (bit >> 3)] ?? 0;
    return (byte >> (8 - bpc - (bit & 7))) & maxv;
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let r, g, b;
      if (palette) {
        const i = sample(y, x), pc = palette.comps;
        const pd = palette.data;
        if (pc === 1) r = g = b = pd[i] ?? 0;
        else if (pc === 4) { const c = pd[i * 4] ?? 0, m = pd[i * 4 + 1] ?? 0, yy = pd[i * 4 + 2] ?? 0, k = pd[i * 4 + 3] ?? 0; r = (255 - c) * (255 - k) / 255; g = (255 - m) * (255 - k) / 255; b = (255 - yy) * (255 - k) / 255; }
        else { r = pd[i * 3] ?? 0; g = pd[i * 3 + 1] ?? 0; b = pd[i * 3 + 2] ?? 0; }
      } else if (comps === 1) {
        let v = Math.round((sample(y, x) * 255) / (bpc >= 8 ? 255 : maxv));
        if (invert) v = 255 - v;
        r = g = b = v;
      } else if (comps === 3) {
        const s = (k) => Math.round((sample(y, x * 3 + k) * 255) / (bpc >= 8 ? 255 : maxv));
        r = s(0); g = s(1); b = s(2);
      } else {
        const s = (k) => Math.round((sample(y, x * 4 + k) * 255) / (bpc >= 8 ? 255 : maxv));
        const c = s(0), m = s(1), yy = s(2), k = s(3);
        r = (255 - c) * (255 - k) / 255; g = (255 - m) * (255 - k) / 255; b = (255 - yy) * (255 - k) / 255;
      }
      const o = (y * w + x) * 4;
      out[o] = r; out[o + 1] = g; out[o + 2] = b; out[o + 3] = 255;
    }
  }
  return out;
}
