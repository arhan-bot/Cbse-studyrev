// Drawing helpers for handwriting blocks. A stroke is { t:'pen'|'hl', c:'#rrggbb', w:number, p:[x,y,pressure, x,y,pressure, ...] }.
// Coordinates are in the block's own units (width 1000), so a drawing looks the same on any screen.
export const INK_COLORS = ['#1b2230', '#d32f2f', '#1565c0', '#2e7d32', '#ef6c00', '#6a1b9a'];
export const INK_SIZES = { thin: 2, medium: 4, thick: 8 };
export const MAX_STROKES = 4000;
export const MAX_POINTS = 400000;

export function drawStroke(ctx, s) {
  const p = s.p, n = Math.floor(p.length / 3);
  if (!n) return;
  ctx.save();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = s.c; ctx.fillStyle = s.c;
  const hl = s.t === 'hl';
  if (hl) { ctx.globalAlpha = 0.35; ctx.globalCompositeOperation = 'multiply'; }
  const base = hl ? s.w * 4 : s.w;
  if (n === 1) {
    ctx.beginPath(); ctx.arc(p[0], p[1], (base * (hl ? 1 : 0.5 + p[2])) / 2, 0, Math.PI * 2); ctx.fill();
  } else if (hl) {
    ctx.lineWidth = base; ctx.beginPath(); ctx.moveTo(p[0], p[1]);
    for (let i = 1; i < n - 1; i++) ctx.quadraticCurveTo(p[i * 3], p[i * 3 + 1], (p[i * 3] + p[(i + 1) * 3]) / 2, (p[i * 3 + 1] + p[(i + 1) * 3 + 1]) / 2);
    ctx.lineTo(p[(n - 1) * 3], p[(n - 1) * 3 + 1]); ctx.stroke();
  } else {
    let lx = p[0], ly = p[1], sx = lx, sy = ly;
    for (let i = 1; i < n; i++) {
      const x = p[i * 3], y = p[i * 3 + 1], mx = (lx + x) / 2, my = (ly + y) / 2;
      ctx.lineWidth = base * (0.5 + p[i * 3 + 2]);
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.quadraticCurveTo(lx, ly, mx, my); ctx.stroke();
      sx = mx; sy = my; lx = x; ly = y;
    }
    ctx.lineWidth = base * (0.5 + p[(n - 1) * 3 + 2]);
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(lx, ly); ctx.stroke();
  }
  ctx.restore();
}

export function drawInk(ctx, strokes, background = null, width = 1000, height = 600) {
  if (background) { ctx.fillStyle = background; ctx.fillRect(0, 0, width, height); }
  for (const s of strokes) drawStroke(ctx, s);
}

// True when the eraser circle (x, y, r) touches the stroke.
export function strokeHit(s, x, y, r) {
  const p = s.p, n = Math.floor(p.length / 3), reach = r + (s.t === 'hl' ? s.w * 2 : s.w / 2);
  if (!n) return false;
  const d2 = (ax, ay, bx, by) => { const dx = bx - ax, dy = by - ay; const l2 = dx * dx + dy * dy; let t = l2 ? ((x - ax) * dx + (y - ay) * dy) / l2 : 0; t = Math.max(0, Math.min(1, t)); const cx = ax + t * dx, cy = ay + t * dy; return (x - cx) ** 2 + (y - cy) ** 2; };
  if (n === 1) return (x - p[0]) ** 2 + (y - p[1]) ** 2 <= reach * reach;
  for (let i = 1; i < n; i++) if (d2(p[(i - 1) * 3], p[(i - 1) * 3 + 1], p[i * 3], p[i * 3 + 1]) <= reach * reach) return true;
  return false;
}

export function inkToCanvas(block, scale = 1, background = '#ffffff') {
  const c = document.createElement('canvas');
  c.width = Math.round(block.width * scale); c.height = Math.round(block.height * scale);
  const ctx = c.getContext('2d');
  ctx.scale(scale, scale);
  drawInk(ctx, block.strokes, background, block.width, block.height);
  return c;
}
export const inkToDataUrl = (block, scale = 1) => inkToCanvas(block, scale).toDataURL('image/png');
