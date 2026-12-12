// Diagram and mind-map editor (SVG). Boxes can be dragged; arrows join boxes. Stored as plain data, drawn as SVG.
import { esc } from '../shell/util.js';

export const NODE_FILLS = ['#ffffff', '#fde7e7', '#e3f0ff', '#e5f6e5', '#fff1d6', '#f0e6fb'];
const FILL_NAMES = ['White', 'Pink', 'Blue', 'Green', 'Yellow', 'Purple'];
const DIAGRAM_MAX_HEIGHT = 3000;
let diagramUidCounter = 0;
const newNodeId = () => 'n' + Math.random().toString(36).slice(2, 9);

export function wrapText(text, max = 16) {
  const out = [];
  for (const para of String(text || '').split('\n')) {
    let line = '';
    for (const w of para.split(/\s+/).filter(Boolean)) {
      if (line && (line + ' ' + w).length > max) { out.push(line); line = w; } else line = (line + ' ' + w).trim();
    }
    out.push(line);
  }
  return out.length ? out : [''];
}
export function sizeNode(n) {
  const lines = wrapText(n.text);
  const longest = Math.max(4, ...lines.map((l) => l.length));
  n.w = Math.max(110, longest * 9 + 28); n.h = Math.max(44, lines.length * 20 + 22);
  return lines;
}
function edgePoints(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  if (!dx && !dy) return null;
  const ta = Math.min((a.w / 2) / Math.abs(dx || 1e-9), (a.h / 2) / Math.abs(dy || 1e-9));
  const tb = Math.min((b.w / 2) / Math.abs(dx || 1e-9), (b.h / 2) / Math.abs(dy || 1e-9));
  return [a.x + dx * Math.min(ta, 1), a.y + dy * Math.min(ta, 1), b.x - dx * Math.min(tb, 1), b.y - dy * Math.min(tb, 1)];
}

// Radial tidy-up for mind maps. Returns { nodeId: {x, y} }.
export function layoutMind(nodes, edges, cx, cy, ring = 230) {
  const out = {};
  if (!nodes.length) return out;
  const root = nodes.find((n) => n.root) || nodes[0];
  const kids = new Map(nodes.map((n) => [n.id, []]));
  for (const e of edges) if (kids.has(e.from) && kids.has(e.to)) kids.get(e.from).push(e.to);
  const seen = new Set([root.id]);
  const tree = (id) => {
    const ch = [];
    for (const k of kids.get(id)) if (!seen.has(k)) { seen.add(k); ch.push(tree(k)); }
    return { id, ch, leaves: ch.length ? ch.reduce((s, c) => s + c.leaves, 0) : 1 };
  };
  const t = tree(root.id);
  const place = (node, depth, a0, a1) => {
    const mid = (a0 + a1) / 2;
    out[node.id] = depth === 0 ? { x: cx, y: cy } : { x: cx + Math.cos(mid) * ring * depth, y: cy + Math.sin(mid) * ring * depth };
    let a = a0;
    for (const c of node.ch) { const span = ((a1 - a0) * c.leaves) / node.leaves; place(c, depth + 1, a, a + span); a += span; }
  };
  place(t, 0, -Math.PI / 2, (3 * Math.PI) / 2);
  let i = 0;
  for (const n of nodes) if (!out[n.id]) out[n.id] = { x: 100 + (i++ % 6) * 160, y: cy * 2 - 60 }; // not connected to the main idea
  return out;
}

function inner(block, uid, sel = {}) {
  const byId = new Map(block.nodes.map((n) => [n.id, n]));
  const lines = new Map();
  for (const n of block.nodes) lines.set(n.id, sizeNode(n));
  let s = `<defs><marker id="arrow-${uid}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="#445"/></marker></defs>`;
  for (const e of block.edges) {
    const a = byId.get(e.from), b = byId.get(e.to);
    const pts = a && b && edgePoints(a, b);
    if (!pts) continue;
    const [x1, y1, x2, y2] = pts, on = sel.edge === e.id;
    s += `<g data-edge="${esc(e.id)}"><line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="transparent" stroke-width="16"/><line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${on ? '#1f6feb' : '#445'}" stroke-width="${on ? 3.5 : 2}" ${block.kind === 'flow' ? `marker-end="url(#arrow-${uid})"` : ''}/></g>`;
  }
  for (const n of block.nodes) {
    const on = sel.node === n.id, pend = sel.pending === n.id, ls = lines.get(n.id), y0 = (n.h - ls.length * 20) / 2 + 15;
    s += `<g data-node="${esc(n.id)}" transform="translate(${n.x - n.w / 2} ${n.y - n.h / 2})" tabindex="-1">
      <rect width="${n.w}" height="${n.h}" rx="${block.kind === 'mind' ? n.h / 2 : 8}" fill="${NODE_FILLS[n.c || 0] || '#fff'}" stroke="${on ? '#1f6feb' : pend ? '#ef6c00' : '#445'}" stroke-width="${on || pend ? 3 : 1.5}" ${pend ? 'stroke-dasharray="6 4"' : ''}/>
      <text text-anchor="middle" font-size="15" font-family="-apple-system, Segoe UI, Roboto, Arial, sans-serif" font-weight="${n.root ? 700 : 400}" fill="#1b2230">${ls.map((l, i) => `<tspan x="${n.w / 2}" y="${y0 + i * 20}">${esc(l)}</tspan>`).join('')}</text></g>`;
  }
  return s;
}

// Static picture of a diagram (used for PDF export).
export function diagramToSvg(block) {
  const uid = 'x' + (++diagramUidCounter);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${block.width} ${block.height}" width="100%" role="img" aria-label="Diagram"><rect width="${block.width}" height="${block.height}" fill="#ffffff"/>${inner(block, uid)}</svg>`;
}

export function mountDiagram(host, block, { onChange = () => {} } = {}) {
  const uid = 'd' + (++diagramUidCounter);
  const mind = block.kind === 'mind';
  if (mind && !block.nodes.length) block.nodes.push({ id: newNodeId(), x: block.width / 2, y: block.height / 2, text: 'Main idea', c: 1, root: true });
  let selNode = null, selEdge = null, connect = false, pending = null, drag = null;
  const snap = () => JSON.stringify({ nodes: block.nodes, edges: block.edges, height: block.height });
  let history = [snap()], hi = 0;

  host.innerHTML = `<div class="diagram">
    <div class="ink-bar" role="toolbar" aria-label="${mind ? 'Mind map' : 'Diagram'} tools">
      ${mind ? '<button type="button" class="btn-small" data-act="branch">Add branch</button>' : '<button type="button" class="btn-small" data-act="addbox">Add box</button><button type="button" class="btn-small" data-act="connect" aria-pressed="false">Connect boxes</button>'}
      <button type="button" class="btn-small" data-act="delete">Delete selected</button>
      ${mind ? '<button type="button" class="btn-small" data-act="tidy">Tidy up</button>' : ''}
      <button type="button" class="btn-small" data-act="undo">Undo</button><button type="button" class="btn-small" data-act="redo">Redo</button>
      <button type="button" class="btn-small" data-act="space">More space</button>
    </div>
    <p class="sub" data-hint>${mind ? 'Tap a box, then Add branch. Drag boxes to move them.' : 'Add boxes, drag them, then use Connect boxes: tap one box, then another, to draw an arrow.'}</p>
    <div class="diagram-edit" hidden>
      <div class="field"><label>Text of the selected box<textarea rows="2" maxlength="300" data-text></textarea></label></div>
      <div class="ink-colours" role="radiogroup" aria-label="Box colour">${NODE_FILLS.map((c, i) => `<label class="dot"><input type="radio" name="fill-${uid}" value="${i}"><span style="background:${c}" title="${FILL_NAMES[i]}"></span><span class="sr-only">${FILL_NAMES[i]}</span></label>`).join('')}</div>
    </div>
    <div class="diagram-wrap"><svg class="diagram-svg" role="img" aria-label="${mind ? 'Mind map' : 'Diagram'}. Boxes can be selected and dragged." tabindex="0"></svg></div>
  </div>`;
  const svg = host.querySelector('svg'), edit = host.querySelector('.diagram-edit'), ta = host.querySelector('[data-text]');
  const btn = (a) => host.querySelector(`[data-act=${a}]`);
  const node = (id) => block.nodes.find((n) => n.id === id);

  function render() {
    svg.setAttribute('viewBox', `0 0 ${block.width} ${block.height}`);
    svg.style.aspectRatio = `${block.width} / ${block.height}`;
    svg.innerHTML = `<rect width="${block.width}" height="${block.height}" fill="#ffffff"/>` + inner(block, uid, { node: selNode, edge: selEdge, pending });
    const n = selNode && node(selNode);
    edit.hidden = !n;
    if (n) { if (document.activeElement !== ta) ta.value = n.text; host.querySelectorAll(`input[name="fill-${uid}"]`).forEach((r) => { r.checked = Number(r.value) === (n.c || 0); }); }
    btn('undo').disabled = hi === 0; btn('redo').disabled = hi >= history.length - 1;
    btn('delete').disabled = !(selNode || selEdge) || (mind && node(selNode)?.root);
    btn('space').disabled = block.height >= DIAGRAM_MAX_HEIGHT;
    const c = btn('connect'); if (c) c.setAttribute('aria-pressed', String(connect));
  }
  function commit() {
    const s = snap();
    if (s === history[hi]) { render(); return; }
    history = history.slice(0, hi + 1); history.push(s); hi = history.length - 1;
    if (history.length > 80) { history.shift(); hi--; }
    render(); onChange(block);
  }
  function restore(i) {
    const d = JSON.parse(history[i]); hi = i;
    block.nodes = d.nodes; block.edges = d.edges; block.height = d.height;
    selNode = selEdge = pending = null; render(); onChange(block);
  }
  const clampN = (n) => { n.x = Math.max(n.w / 2, Math.min(block.width - n.w / 2, n.x)); n.y = Math.max(n.h / 2, Math.min(block.height - n.h / 2, n.y)); };
  const pt = (e) => { const r = svg.getBoundingClientRect(); return [((e.clientX - r.left) * block.width) / (r.width || 1), ((e.clientY - r.top) * block.height) / (r.height || 1)]; };

  function addNode(text, x, y, extra = {}) {
    const n = { id: newNodeId(), x, y, text, c: 0, ...extra }; sizeNode(n); clampN(n); block.nodes.push(n); return n;
  }
  function addBox() {
    const k = block.nodes.length;
    const n = addNode('New box', 160 + (k % 5) * 190, 90 + Math.floor(k / 5) * 120);
    selNode = n.id; selEdge = null; commit(); ta.focus(); ta.select();
  }
  function addBranch() {
    const parent = (selNode && node(selNode)) || block.nodes.find((n) => n.root) || block.nodes[0];
    if (!parent) return;
    const k = block.edges.filter((e) => e.from === parent.id).length;
    let a;
    const inEdge = block.edges.find((e) => e.to === parent.id), gp = inEdge && node(inEdge.from);
    if (!gp) a = -Math.PI / 2 + k * ((2 * Math.PI) / 6);
    else a = Math.atan2(parent.y - gp.y, parent.x - gp.x) + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.6;
    const n = addNode('New idea', parent.x + Math.cos(a) * 230, parent.y + Math.sin(a) * 150, { c: 2 });
    block.edges.push({ id: newNodeId(), from: parent.id, to: n.id });
    selNode = n.id; selEdge = null; commit(); ta.focus(); ta.select();
  }
  function deleteSelected() {
    if (selNode) {
      const n = node(selNode); if (!n || (mind && n.root)) return;
      block.nodes = block.nodes.filter((x) => x.id !== selNode);
      block.edges = block.edges.filter((e) => e.from !== selNode && e.to !== selNode);
      selNode = null;
    } else if (selEdge) { block.edges = block.edges.filter((e) => e.id !== selEdge); selEdge = null; }
    commit();
  }

  svg.addEventListener('pointerdown', (e) => {
    const g = e.target.closest('[data-node]'), eg = e.target.closest('[data-edge]');
    if (g) {
      const n = node(g.dataset.node); if (!n) return;
      e.preventDefault();
      if (connect && !mind) {
        if (!pending) pending = n.id;
        else if (pending !== n.id) {
          if (!block.edges.some((x) => (x.from === pending && x.to === n.id) || (x.from === n.id && x.to === pending))) block.edges.push({ id: newNodeId(), from: pending, to: n.id });
          pending = null; commit(); return;
        } else pending = null;
        selNode = n.id; selEdge = null; render(); return;
      }
      selNode = n.id; selEdge = null;
      const [x, y] = pt(e);
      drag = { id: e.pointerId, nid: n.id, dx: n.x - x, dy: n.y - y, moved: false };
      try { svg.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      render();
    } else if (eg) { e.preventDefault(); selEdge = eg.dataset.edge; selNode = null; pending = null; render(); }
    else { selNode = selEdge = null; pending = null; render(); }
  });
  svg.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const n = node(drag.nid); if (!n) return;
    const [x, y] = pt(e);
    n.x = x + drag.dx; n.y = y + drag.dy; clampN(n); drag.moved = true;
    svg.innerHTML = `<rect width="${block.width}" height="${block.height}" fill="#ffffff"/>` + inner(block, uid, { node: selNode, edge: selEdge, pending });
  });
  const endDrag = (e) => { if (drag && e.pointerId === drag.id) { const moved = drag.moved; drag = null; if (moved) commit(); else render(); } };
  svg.addEventListener('pointerup', endDrag); svg.addEventListener('pointercancel', endDrag);
  svg.addEventListener('keydown', (e) => {
    if ((e.key === 'Delete' || e.key === 'Backspace') && (selNode || selEdge)) { e.preventDefault(); deleteSelected(); return; }
    const n = selNode && node(selNode);
    const step = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] }[e.key];
    if (n && step) { e.preventDefault(); n.x += step[0]; n.y += step[1]; clampN(n); commit(); }
  });

  ta.addEventListener('input', () => { const n = selNode && node(selNode); if (!n) return; n.text = ta.value; render(); onChange(block); });
  ta.addEventListener('change', () => commit());
  host.querySelectorAll(`input[name="fill-${uid}"]`).forEach((r) => r.addEventListener('change', () => { const n = selNode && node(selNode); if (n) { n.c = Number(r.value); commit(); } }));
  btn('addbox')?.addEventListener('click', addBox);
  btn('branch')?.addEventListener('click', addBranch);
  btn('connect')?.addEventListener('click', () => { connect = !connect; pending = null; host.querySelector('[data-hint]').textContent = connect ? 'Connect is on: tap the first box, then the second box.' : 'Connect is off.'; render(); });
  btn('delete').addEventListener('click', deleteSelected);
  btn('tidy')?.addEventListener('click', () => {
    const pos = layoutMind(block.nodes, block.edges, block.width / 2, block.height / 2);
    block.nodes.forEach((n) => { Object.assign(n, pos[n.id]); clampN(n); });
    commit();
  });
  btn('undo').addEventListener('click', () => { if (hi > 0) restore(hi - 1); });
  btn('redo').addEventListener('click', () => { if (hi < history.length - 1) restore(hi + 1); });
  btn('space').addEventListener('click', () => { block.height = Math.min(DIAGRAM_MAX_HEIGHT, block.height + 400); commit(); });
  render();
  return { destroy() {}, block };
}
