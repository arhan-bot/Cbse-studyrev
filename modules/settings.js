import { getSetting, setSetting, currentTheme } from '../data/settings.js';
import { CURRICULUM_SESSION } from '../data/curriculum.js';
import { listProviders, runAi } from '../ai/providers.js';
import { esc } from '../shell/util.js';

// Settings foundation (Phase 1): appearance and text size. Changes save automatically.
export async function renderSettings(el) {
  const providers = await listProviders();
  const aiPref = getSetting('aiProvider');
  const theme = currentTheme();
  const scale = getSetting('textScale');
  const cls = getSetting('classLevel');
  const fs = getSetting('cardFontSize');
  const al = getSetting('cardAlign');

  el.innerHTML = `
    <header class="page-head">
      <h1>Settings</h1>
      <p>Changes are saved automatically on this device.</p>
    </header>
    <div class="settings-group">
      <fieldset class="field" style="border:0;padding:0;margin:0">
        <legend class="label">CBSE class</legend>
        <div class="seg" role="radiogroup" aria-label="CBSE class">
          <label><input type="radio" name="cls" value="11" ${cls === '11' ? 'checked' : ''}><span>Class 11</span></label>
          <label><input type="radio" name="cls" value="12" ${cls === '12' ? 'checked' : ''}><span>Class 12</span></label>
        </div>
      </fieldset>

      <div class="field">
        <label for="session">Academic session</label>
        <select id="session"><option value="${CURRICULUM_SESSION}" selected>${CURRICULUM_SESSION}</option></select>
        <p class="sub">Official curriculum data is loaded for ${CURRICULUM_SESSION} only.</p>
      </div>

      <div class="field">
        <span class="label">Subjects</span>
        <p class="sub"><a href="#/subjects" style="color:var(--accent)">Manage subjects, chapters and topics</a></p>
      </div>

      <fieldset class="field" style="border:0;padding:0;margin:0">
        <legend class="label">Appearance</legend>
        <div class="seg" role="radiogroup" aria-label="Appearance">
          <label><input type="radio" name="theme" value="light" ${theme === 'light' ? 'checked' : ''}><span>Light</span></label>
          <label><input type="radio" name="theme" value="dark" ${theme === 'dark' ? 'checked' : ''}><span>Dark</span></label>
        </div>
      </fieldset>

      <div class="field">
        <label for="ai-provider">AI provider (free services only)</label>
        <select id="ai-provider"><option value="auto" ${aiPref === 'auto' ? 'selected' : ''}>Automatic (try each free provider)</option>${providers.map((p) => `<option value="${esc(p.id)}" ${aiPref === p.id ? 'selected' : ''}>${esc(p.label)}${p.available ? '' : ' (not available here)'}</option>`).join('')}</select>
        <p class="sub">Free services have limits and can be unavailable. No paid service is ever used, and no account or key is needed.</p>
        <div><button type="button" class="btn-small" id="ai-test">Test connection</button></div>
        <p class="sub" id="ai-result" role="status"></p>
      </div>

      <fieldset class="field" style="border:0;padding:0;margin:0">
        <legend class="label">Flashcard text size</legend>
        <div class="seg" role="radiogroup" aria-label="Flashcard text size">
          ${[['small', 'Small'], ['medium', 'Medium'], ['large', 'Large'], ['xlarge', 'Extra large']].map(([v, l]) => `<label><input type="radio" name="cfs" value="${v}" ${fs === v ? 'checked' : ''}><span>${l}</span></label>`).join('')}
        </div>
      </fieldset>

      <fieldset class="field" style="border:0;padding:0;margin:0">
        <legend class="label">Flashcard text alignment</legend>
        <div class="seg" role="radiogroup" aria-label="Flashcard text alignment">
          <label><input type="radio" name="cal" value="left" ${al === 'left' ? 'checked' : ''}><span>Left</span></label>
          <label><input type="radio" name="cal" value="center" ${al === 'center' ? 'checked' : ''}><span>Centre</span></label>
        </div>
      </fieldset>

      <div class="field">
        <label for="text-scale">Text size</label>
        <div class="range-row">
          <input id="text-scale" type="range" min="0.9" max="1.5" step="0.1" value="${scale}" aria-describedby="scale-out">
          <output id="scale-out" for="text-scale">${Math.round(scale * 100)}%</output>
        </div>
      </div>
    </div>`;

  el.querySelectorAll('input[name="cls"]').forEach((r) =>
    r.addEventListener('change', () => setSetting('classLevel', r.value)));
  el.querySelector('#ai-provider').addEventListener('change', (e) => setSetting('aiProvider', e.target.value));
  el.querySelector('#ai-test').addEventListener('click', async () => {
    const out = el.querySelector('#ai-result'); out.textContent = 'Testing…';
    try {
      const r = await runAi({ system: 'Reply with the single word OK.', user: 'Test' }, { preference: el.querySelector('#ai-provider').value });
      out.textContent = `Working. Answered by ${r.provider}.`;
    } catch (e) { out.textContent = e.message; }
  });
  el.querySelectorAll('input[name="cfs"]').forEach((r) => r.addEventListener('change', () => setSetting('cardFontSize', r.value)));
  el.querySelectorAll('input[name="cal"]').forEach((r) => r.addEventListener('change', () => setSetting('cardAlign', r.value)));
  el.querySelectorAll('input[name="theme"]').forEach((r) =>
    r.addEventListener('change', () => setSetting('theme', r.value)));

  const range = el.querySelector('#text-scale');
  const out = el.querySelector('#scale-out');
  range.addEventListener('input', () => { out.textContent = `${Math.round(range.value * 100)}%`; });
  range.addEventListener('change', () => setSetting('textScale', parseFloat(range.value)));
}
