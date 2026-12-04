import { runAi, AiError } from './providers.js';
import { newId } from '../data/db.js';

export const MODES = {
  essential: { label: 'Essential', maxCards: 8, help: 'Key definitions, distinctions, short and long answers, numericals.' },
  comprehensive: { label: 'Comprehensive', maxCards: 14, help: 'Deeper coverage: concepts, examples, formulas, application questions.' },
};
export const GENERATED_FORMATS = ['qa', 'definition', 'numerical', 'long'];
export const MAX_CHUNKS = 15;
export const CHUNK_CHARS = 4000;
export const CONCURRENCY = 3; // parts sent to the free AI at the same time

export function chunkText(text, max = CHUNK_CHARS) {
  const paras = String(text).split(/\n{2,}|\n(?=• |- |\d+[.)] )/).map((p) => p.trim()).filter(Boolean);
  const chunks = [];
  let cur = '';
  const push = () => { if (cur.trim()) chunks.push(cur.trim()); cur = ''; };
  for (let p of paras) {
    while (p.length > max) { // one very long paragraph: cut at a sentence end if possible
      let cut = p.lastIndexOf('. ', max);
      if (cut < max * 0.5) cut = max; else cut += 1;
      push(); chunks.push(p.slice(0, cut).trim()); p = p.slice(cut).trim();
    }
    if (cur.length + p.length + 2 > max) push();
    cur += (cur ? '\n\n' : '') + p;
  }
  push();
  return chunks;
}

// Finds the first complete JSON array (or {cards:[...]}) in an AI answer, ignoring any text around it.
export function extractJson(text) {
  const s = String(text).replace(/```(?:json)?/gi, '');
  for (let start = s.indexOf('['); start >= 0; start = s.indexOf('[', start + 1)) {
    let depth = 0, inStr = false, esc = false;
    for (let i = start; i < s.length; i++) {
      const c = s[i];
      if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
      if (c === '"') inStr = true;
      else if (c === '[') depth++;
      else if (c === ']') { depth--; if (depth === 0) { try { const v = JSON.parse(s.slice(start, i + 1)); if (Array.isArray(v)) return v; } catch { /* try the next '[' */ } break; } }
    }
  }
  const obj = s.indexOf('{');
  if (obj >= 0) { try { const v = JSON.parse(s.slice(obj, s.lastIndexOf('}') + 1)); if (Array.isArray(v.cards)) return v.cards; } catch { /* fall through */ } }
  throw new AiError('bad_response', 'The AI answer did not contain flashcards in the expected format.');
}

const cap = (v, n) => String(v ?? '').trim().slice(0, n);
export function sanitizeCard(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const question = cap(raw.question, 500), answer = cap(raw.answer, 3000);
  if (!question || !answer || question.toLowerCase() === answer.toLowerCase()) return null;
  const format = GENERATED_FORMATS.includes(raw.format) ? raw.format : 'qa';
  let hint = cap(raw.hint, 300);
  const a = answer.toLowerCase();
  if (hint && a.length <= 80 && hint.toLowerCase().includes(a)) hint = ''; // a hint must not give the answer away
  return { format, question, answer, explanation: cap(raw.explanation, 1500), hint };
}

export function buildPrompt({ mode, classLevel, subjectName, chapterTitle, sectionTitle, chunk }) {
  const m = MODES[mode] || MODES.essential;
  const system = [
    `You write revision flashcards for a CBSE Class ${classLevel} ${subjectName} student, using NCERT-style terminology and formal CBSE English.`,
    'Use ONLY facts stated in the text you are given. Do not add outside facts, and never say a question is from NCERT or an exam.',
    'Reply with ONLY a JSON array, no other text. Each item: {"format","question","answer","explanation","hint"}.',
    'format is one of: "qa", "definition", "numerical", "long". Never write fill-in-the-blank cards.',
    'Mark important keywords in answers like __this__ (double underscores). Write formulas as $...$ using simple LaTeX, e.g. $AC=\\frac{TC}{Q}$.',
    'hint: a short nudge that helps recall without giving the answer away.',
    mode === 'comprehensive'
      ? `Comprehensive mode: cover the text in depth with concepts, explanations, examples, formulas and application questions. Avoid duplicates. At most ${m.maxCards} cards.`
      : `Essential mode: only the most examinable content: key definitions, distinctions, short-answer and long-answer questions, numericals. At most ${m.maxCards} cards.`,
    'If the text has nothing worth a flashcard, reply [].',
  ].join('\n');
  const user = `Chapter: ${chapterTitle}\nSection: ${sectionTitle}\n\nText:\n${chunk}`;
  return { system, user };
}

// sections: [{ id, title, text, subjectId, chapterId, topicId, classLevel, subjectName, chapterTitle }]
export async function generateCards({ sections, mode = 'essential', preference = 'auto', filename = 'uploaded file', onProgress = () => {}, onCards = () => {}, signal, run = runAi }) {
  const jobs = [];
  for (const s of sections) for (const chunk of chunkText(s.text)) jobs.push({ s, chunk });
  const warnings = [];
  if (jobs.length > MAX_CHUNKS) { warnings.push(`Only the first ${MAX_CHUNKS} parts were processed to stay within free limits. Run again for the rest.`); jobs.length = MAX_CHUNKS; }
  const cards = [];
  let dropped = 0, error = null, providerUsed = null;

  let next = 0, finished = 0;
  const worker = async () => {
    while (!error) {
      if (signal?.aborted) { error = new AiError('cancelled', 'Stopped.'); return; }
      const i = next++;
      if (i >= jobs.length) return;
      const { s, chunk } = jobs[i];
      onProgress({ done: finished, total: jobs.length, section: s.title });
      const prompt = buildPrompt({ mode, classLevel: s.classLevel, subjectName: s.subjectName, chapterTitle: s.chapterTitle, sectionTitle: s.title, chunk });
      let parsed = null;
      for (let attempt = 0; attempt < 2 && !parsed; attempt++) {
        try {
          const reply = await run({ ...prompt, user: attempt ? prompt.user + '\n\nReply with ONLY the JSON array.' : prompt.user, signal }, { preference });
          providerUsed = reply.provider;
          parsed = extractJson(reply.text);
        } catch (e) {
          if (e instanceof AiError && e.code === 'bad_response') continue; // one retry; if still malformed this part is skipped
          if (!error) error = e;
          return;
        }
      }
      finished++;
      if (!parsed) { dropped++; continue; }
      const fresh = [];
      for (const raw of parsed.slice(0, MODES[mode].maxCards + 3)) {
        const c = sanitizeCard(raw);
        if (!c) { dropped++; continue; }
        fresh.push({ id: newId(), sectionId: s.id, subjectId: s.subjectId, chapterId: s.chapterId, topicId: s.topicId || '', ...c, source: 'Generated from uploaded material', sourceNote: `${filename} · ${s.title}`.slice(0, 160), approved: true });
      }
      cards.push(...fresh);
      onCards(fresh, cards);
      onProgress({ done: finished, total: jobs.length, section: s.title });
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, jobs.length) }, worker));
  onProgress({ done: jobs.length, total: jobs.length, section: '' });
  return { cards, dropped, warnings, error, provider: providerUsed, partial: !!error };
}
