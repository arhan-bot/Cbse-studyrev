// Handwriting editor: draw with Apple Pencil, a finger or a mouse (Pointer Events). Strokes are stored as vectors.
import { INK_COLORS, INK_SIZES, MAX_STROKES, MAX_POINTS, drawInk, drawStroke, strokeHit, inkToDataUrl } from '../shell/ink-draw.js';
import { getSetting, setSetting } from '../data/settings.js';

const TOOLS = [['pen', 'Pen'], ['hl', 'Highlighter'], ['erase', 'Eraser'], ['scroll', 'Scroll']];
const COLOUR_NAMES = ['Black', 'Red', 'Blue', 'Green', 'Orange', 'Purple'];
const INK_MAX_HEIGHT = 4000;
const r1 = (n) => Math.round(n * 10) / 10;
const r2 = (n) => Math.round(n * 100) / 100;
let inkUidCounter = 0;

export function mountInk(host, block, { onChange = () => {}, onError = () => {} } = {}) {
  const uid = ++inkUidCounter;
  let tool = 'pen', colour = INK_COLORS[0], size = 'medium';
  let history = [block.strokes.slice()], hi = 0;
  let cur = null;

  host.innerHTML = `<div class="ink">
    <div class="ink-bar" role="toolbar" aria-label="Drawing tools">
      <div class="seg" role="radiogroup" aria-label="Tool">${TOOLS.map(([k, l]) => `<label><input type="radio" name="tool-${uid}" value="${k}" ${k === 'pen' ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>
      <div class="ink-colours" role="radiogroup" aria-label="Colour">${INK_COLORS.map((c, i) => `<label class="dot"><input type="radio" name="col-${uid}" value="${c}" ${i === 0 ? 'checked' : ''}><span style="background:${c}" title="${COLOUR_NAMES[i]}"></span><span class="sr-only">${COLOUR_NAMES[i]}</span></label>`).join('')}</div>
      <select class="ink-size" aria-label="Line thickness"><option value="thin">Thin</option><option value="medium" selected>Medium</option><option value="thick">Thick</option></select>
      <button type="button" class="btn-small" data-act="undo">Undo</button>
      <button type="button" class="btn-small" data-act="redo">Redo</button>
      <button type="button" class="btn-small" data-act="clear">Clear</button>
      <button type="button" class="btn-small" data-act="space">More space</button>
      <label class="check"><input type="checkbox" class="ink-pen-only"> Pencil only</label>
    </div>
    <div class="ink-wrap"><canvas class="ink-canvas" role="img" aria-label="Handwriting area. Draw here."></canvas></div>
  </div>`;
  const canvas = host.querySelector('canvas'), ctx = canvas.getContext('2d');
  const penOnlyBox = host.querySelector('.ink-pen-only');
  penOnlyBox.checked = !!getSetting('inkPenOnly');
  const btn = (a) => host.querySelector(`[data-act=${a}]`);

  function redraw() {
    ctx.setTransform(canvas.width / block.width, 0, 0, canvas.width / block.width, 0, 0);
    const hidden = cur && cur.erased ? cur.erased : null;
    drawInk(ctx, hidden ? block.strokes.filter((s) => !hidden.has(s)) : block.strokes, '#ffffff', block.width, block.height);
    if (cur && cur.stroke) drawStroke(ctx, cur.stroke);
  }
  function resize() {
    canvas.style.aspectRatio = `${block.width} / ${block.height}`;
    const cssW = canvas.clientWidth || block.width, dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(cssW * dpr));
    canvas.height = Math.max(1, Math.round((cssW * dpr * block.height) / block.width));
    redraw();
  }
  function buttons() {
    btn('undo').disabled = hi === 0; btn('redo').disabled = hi >= history.length - 1;
    btn('clear').disabled = !block.strokes.length; btn('space').disabled = block.height >= INK_MAX_HEIGHT;
  }
  function commit() {
    history = history.slice(0, hi + 1); history.push(block.strokes.slice()); hi = history.length - 1;
    if (history.length > 120) { history.shift(); hi--; }
    buttons(); onChange(block);
  }
  const pt = (e) => { const r = canvas.getBoundingClientRect(); return [((e.clientX - r.left) * block.width) / (r.width || 1), ((e.clientY - r.top) * block.height) / (r.height || 1)]; };
  const pressure = (e) => (e.pointerType === 'pen' ? Math.min(1, Math.max(0, e.pressure || 0.5)) : 0.5);
  const totalPoints = () => block.strokes.reduce((n, s) => n + s.p.length / 3, 0);

  function erase(x, y) { for (const s of block.strokes) if (!cur.erased.has(s) && strokeHit(s, x, y, 12)) cur.erased.add(s); }
  function setTouchAction() { canvas.style.touchAction = tool === 'scroll' ? 'auto' : 'none'; canvas.style.cursor = tool === 'scroll' ? 'grab' : tool === 'erase' ? 'cell' : 'crosshair'; }
  setTouchAction();

  canvas.addEventListener('pointerdown', (e) => {
    if (tool === 'scroll') return;
    if (e.pointerType === 'touch' && penOnlyBox.checked) return; // palm and finger are ignored in Pencil-only mode
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (cur) return;
    e.preventDefault();
    try { canvas.setPointerCapture(e.pointerId); } catch { /* not supported for this pointer */ }
    const [x, y] = pt(e);
    if (tool === 'erase') { cur = { id: e.pointerId, erased: new Set() }; erase(x, y); }
    else cur = { id: e.pointerId, stroke: { t: tool === 'hl' ? 'hl' : 'pen', c: colour, w: INK_SIZES[size], p: [r1(x), r1(y), r2(pressure(e))] } };
    redraw();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!cur || e.pointerId !== cur.id) return;
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
    for (const ev of (evs.length ? evs : [e])) {
      const [x, y] = pt(ev);
      if (cur.erased) { erase(x, y); continue; }
      const p = cur.stroke.p;
      if (Math.hypot(x - p[p.length - 3], y - p[p.length - 2]) >= 0.8) p.push(r1(x), r1(y), r2(pressure(ev)));
    }
    redraw();
  });
  function finish(e) {
    if (!cur || e.pointerId !== cur.id) return;
    const c = cur; cur = null;
    if (c.erased) {
      if (c.erased.size) { block.strokes = block.strokes.filter((s) => !c.erased.has(s)); commit(); }
    } else if (block.strokes.length >= MAX_STROKES || totalPoints() > MAX_POINTS) {
      onError('This drawing is very full. Add a new drawing block to keep writing.');
    } else { block.strokes = [...block.strokes, c.stroke]; commit(); }
    redraw();
  }
  canvas.addEventListener('pointerup', finish);
  canvas.addEventListener('pointercancel', finish);

  host.querySelectorAll(`input[name="tool-${uid}"]`).forEach((r) => r.addEventListener('change', () => { tool = r.value; setTouchAction(); }));
  host.querySelectorAll(`input[name="col-${uid}"]`).forEach((r) => r.addEventListener('change', () => { colour = r.value; }));
  host.querySelector('.ink-size').addEventListener('change', (e) => { size = e.target.value; });
  penOnlyBox.addEventListener('change', () => setSetting('inkPenOnly', penOnlyBox.checked));
  btn('undo').addEventListener('click', () => { if (hi > 0) { hi--; block.strokes = history[hi].slice(); redraw(); buttons(); onChange(block); } });
  btn('redo').addEventListener('click', () => { if (hi < history.length - 1) { hi++; block.strokes = history[hi].slice(); redraw(); buttons(); onChange(block); } });
  btn('clear').addEventListener('click', () => { if (block.strokes.length && confirm('Clear this drawing? You can press Undo to bring it back.')) { block.strokes = []; commit(); redraw(); } });
  btn('space').addEventListener('click', () => { block.height = Math.min(INK_MAX_HEIGHT, block.height + 400); resize(); buttons(); onChange(block); });

  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => resize()) : null;
  if (ro) ro.observe(canvas);
  resize(); buttons();
  return { destroy() { if (ro) ro.disconnect(); }, resize, toDataUrl: (scale = 1) => inkToDataUrl(block, scale), block };
}

// A pop-up drawing pad. Resolves with a PNG data URL, or null if cancelled. Used to draw a picture for a flashcard.
export function openDrawDialog() {
  return new Promise((resolve) => {
    const dlg = document.createElement('dialog');
    dlg.className = 'draw-dialog'; dlg.setAttribute('aria-label', 'Draw a picture');
    dlg.innerHTML = '<div class="draw-host"></div><p class="form-error" data-err role="alert"></p><div class="session-tools"><button type="button" class="btn" data-use>Use this drawing</button><button type="button" class="btn-quiet" data-cancel>Cancel</button></div>';
    document.body.appendChild(dlg);
    const err = dlg.querySelector('[data-err]');
    const block = { id: 'draw', type: 'ink', width: 1000, height: 600, strokes: [] };
    const m = mountInk(dlg.querySelector('.draw-host'), block, { onError: (msg) => { err.textContent = msg; }, onChange: () => { err.textContent = ''; } });
    const close = (v) => { m.destroy(); if (dlg.open) dlg.close(); dlg.remove(); resolve(v); };
    dlg.querySelector('[data-use]').onclick = () => { if (!block.strokes.length) { err.textContent = 'Draw something first.'; return; } close(m.toDataUrl(1)); };
    dlg.querySelector('[data-cancel]').onclick = () => close(null);
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); close(null); });
    dlg.showModal();
    requestAnimationFrame(() => m.resize());
  });
}
