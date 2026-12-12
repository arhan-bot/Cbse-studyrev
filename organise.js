// Suggests where uploaded text belongs in Class -> Subject -> Chapter, by comparing its words with the
// syllabus (chapter titles and topics). A suggestion only: the student always confirms it.
import { tokens } from './similarity.js';

const GOOD = 0.25, UNSURE = 0.15; // calibrated: real chapter text scored 0.26+, unrelated text 0.13 or less

function counts(text, weight = 1, into = new Map()) {
  for (const w of tokens(text)) into.set(w, (into.get(w) || 0) + weight);
  return into;
}

// chapters: [{ id, subjectId, classLevel, subjectName, label, title, topics: [string] }]
export function buildIndex(chapters) {
  const docs = chapters.map((c) => {
    const tf = counts(c.title, 3);
    for (const t of c.topics || []) counts(t, 1, tf);
    return { chapter: c, tf };
  });
  const df = new Map();
  for (const d of docs) for (const w of d.tf.keys()) df.set(w, (df.get(w) || 0) + 1);
  const idf = (w) => Math.log(1 + docs.length / (df.get(w) || docs.length));
  const vectors = docs.map((d) => {
    const v = new Map();
    let norm = 0;
    for (const [w, n] of d.tf) { const x = (1 + Math.log(n)) * idf(w); v.set(w, x); norm += x * x; }
    return { chapter: d.chapter, v, norm: Math.sqrt(norm) };
  });
  return { vectors, idf };
}

export function suggest(index, title, text, top = 3) {
  const tf = counts(text);
  counts(title, 2, tf);
  const q = new Map();
  let qn = 0;
  for (const [w, n] of tf) { const x = (1 + Math.log(n)) * index.idf(w); q.set(w, x); qn += x * x; }
  qn = Math.sqrt(qn);
  if (!qn) return { matches: [], status: 'outside' };
  const scored = index.vectors.map(({ chapter, v, norm }) => {
    let dot = 0;
    for (const [w, x] of q) { const y = v.get(w); if (y) dot += x * y; }
    return { chapter, score: norm ? dot / (qn * norm) : 0 };
  }).sort((a, b) => b.score - a.score).slice(0, top);
  const best = scored[0]?.score ?? 0;
  return { matches: scored, status: best >= GOOD ? 'good' : best >= UNSURE ? 'uncertain' : 'outside' };
}
