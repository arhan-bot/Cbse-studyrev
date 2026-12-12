// Common AI layer: separate adapters behind one interface, automatic fallback between FREE providers,
// manual provider choice. No paid provider is ever added or activated, and no API key is ever used.
export class AiError extends Error {
  constructor(code, message, provider = null) { super(message); this.code = code; this.provider = provider; }
}

const online = () => (typeof navigator === 'undefined' || navigator.onLine !== false);
const TIMEOUT_MS = 60000;

function withTimeout(signal) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(new AiError('unavailable', 'The AI service took too long to answer.')), TIMEOUT_MS);
  const onAbort = () => ctl.abort(signal.reason);
  if (signal) { if (signal.aborted) onAbort(); else signal.addEventListener('abort', onAbort, { once: true }); }
  return { signal: ctl.signal, done: () => { clearTimeout(timer); signal?.removeEventListener('abort', onAbort); } };
}

function httpError(status, provider) {
  if (status === 429) return new AiError('rate_limited', 'The free limit was reached. Try again later or choose another provider.', provider);
  if (status === 401 || status === 402 || status === 403) return new AiError('needs_key', 'This service now needs an account, key or payment. It will not be used.', provider);
  if (status >= 500) return new AiError('unavailable', 'The service is having problems right now.', provider);
  return new AiError('bad_response', `The service refused the request (status ${status}).`, provider);
}

async function guard(provider, signal, fn) {
  if (!online()) throw new AiError('offline', 'You are offline. AI features need an internet connection.', provider);
  const t = withTimeout(signal);
  try { return await fn(t.signal); }
  catch (e) {
    if (e instanceof AiError) throw e;
    if (signal?.aborted) throw new AiError('cancelled', 'Cancelled.', provider);
    if (t.signal.aborted && t.signal.reason instanceof AiError) throw t.signal.reason;
    throw new AiError('unavailable', 'Could not reach the service.', provider);
  } finally { t.done(); }
}

export const PROVIDERS = {
  pollinations: {
    id: 'pollinations',
    label: 'Pollinations (free, no key)',
    note: 'Free, best-effort service with limits. Needs internet.',
    isAvailable: async () => online(),
    async complete({ system, user, signal }, fetchImpl = (...a) => fetch(...a)) {
      return guard('pollinations', signal, async (s) => {
        const res = await fetchImpl('https://text.pollinations.ai/openai', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: s,
          body: JSON.stringify({ model: 'openai', temperature: 0.3, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }),
        });
        if (!res.ok) throw httpError(res.status, 'pollinations');
        let data;
        try { data = await res.json(); } catch { throw new AiError('bad_response', 'The service sent an unreadable answer.', 'pollinations'); }
        const text = data?.choices?.[0]?.message?.content;
        if (typeof text !== 'string' || !text.trim()) throw new AiError('bad_response', 'The service sent an empty answer.', 'pollinations');
        return text;
      });
    },
  },
  claude: {
    id: 'claude',
    label: 'Claude (inside this Claude page)',
    note: 'Only in the claude.ai published page. Uses your Claude usage, with a permission prompt.',
    isAvailable: async () => {
      try { return !!(globalThis.claude && await globalThis.claude.use('sample')); } catch { return false; }
    },
    async complete({ system, user, signal }) {
      return guard('claude', signal, async () => {
        const sample = await globalThis.claude.use('sample');
        if (!sample) throw new AiError('unavailable', 'Claude is not available in this page.', 'claude');
        try {
          const r = await sample([{ role: 'user', content: `${system}\n\n${user}` }], { modelTier: 'default', signal });
          return r.text;
        } catch (e) {
          if (e?.code === 'rate_limited') throw new AiError('rate_limited', 'Claude usage limit reached for now.', 'claude');
          if (e?.code === 'not_granted') throw new AiError('needs_key', 'Permission to use Claude was not given.', 'claude');
          throw new AiError('unavailable', 'Claude could not answer.', 'claude');
        }
      });
    },
  },
};
export const DEFAULT_ORDER = ['pollinations', 'claude'];

export async function listProviders(adapters = PROVIDERS) {
  const out = [];
  for (const id of Object.keys(adapters)) out.push({ id, label: adapters[id].label, note: adapters[id].note, available: await adapters[id].isAvailable() });
  return out;
}

// preference: 'auto' tries every available free provider in turn; a specific id uses only that provider.
export async function runAi(request, { preference = 'auto', adapters = PROVIDERS, order = DEFAULT_ORDER, onStatus = () => {} } = {}) {
  const ids = preference === 'auto' ? order.filter((id) => adapters[id]) : [preference].filter((id) => adapters[id]);
  if (!ids.length) throw new AiError('none', 'That AI provider does not exist.');
  const failures = [];
  for (const id of ids) {
    if (request.signal?.aborted) throw new AiError('cancelled', 'Cancelled.', id);
    if (!(await adapters[id].isAvailable())) { failures.push({ id, code: 'unavailable', message: 'Not available here.' }); continue; }
    try {
      onStatus({ provider: id, state: 'trying' });
      const text = await adapters[id].complete(request);
      return { text, provider: id, failures };
    } catch (e) {
      if (!(e instanceof AiError)) throw e;
      if (e.code === 'cancelled') throw e;
      failures.push({ id, code: e.code, message: e.message });
      onStatus({ provider: id, state: 'failed', code: e.code });
    }
  }
  const detail = failures.map((f) => `${adapters[f.id]?.label || f.id}: ${f.message}`).join(' ');
  const err = new AiError(failures.every((f) => f.code === 'offline') ? 'offline' : 'none', `No free AI provider could answer. ${detail}`);
  err.failures = failures;
  throw err;
}
