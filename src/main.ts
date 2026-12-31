import './style.css';
import { Board, FIRST_DIVE, isOpen, LEVELS, N, RUSH_TIME, SPLASH_AT, SPLASH_MAX, type Special, type Step } from './engine';
import { getPrefs, setMusic, setPlaying, setSfx, sfx, unlock } from './audio';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const cv = $<HTMLCanvasElement>('scene');
let g = cv.getContext('2d')!;
const store = {
  get stars(): number[] { try { return JSON.parse(localStorage.getItem('match-three.stars') || '[]'); } catch { return []; } },
  set stars(v: number[]) { localStorage.setItem('match-three.stars', JSON.stringify(v)); },
  get rush() { return Number(localStorage.getItem('match-three.rush') || 0); },
  set rush(v: number) { localStorage.setItem('match-three.rush', String(v)); },
  get tips(): string[] { try { const v = JSON.parse(localStorage.getItem('match-three.tips') || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } },
  set tips(v: string[]) { localStorage.setItem('match-three.tips', JSON.stringify(v)); },
};

type Mode = 'level' | 'rush';
let mode: Mode = 'level', levelIdx = 0;
let board = new Board(LEVELS[0], 1);
type State = 'menu' | 'idle' | 'swap' | 'resolve' | 'paused' | 'over';
let state = 'menu' as State;
let resumeTo: State = 'idle';
let timeLeft = RUSH_TIME, idleFor = 0, resolveWait = 0, lastShuffles = 0, clock = 0;
let sel: { x: number; y: number } | null = null;
const cursor = { x: 3, y: 3, show: false };
let hint: [number, number, number, number] | null = null;
let aiming = false, aim: { x: number; y: number } | null = null, hadSplashes = 0;   // choosing where a splash goes
let nudge: { a: [number, number]; b: [number, number]; t: number } | null = null;
let last = performance.now();
const disp = new Map<number, { x: number; y: number; vy: number }>();
const pops: { x: number; y: number; kind: number; special: Special; t: number }[] = [];
const sparks: { x: number; y: number; vx: number; vy: number; t: number; color: string }[] = [];
const texts: { x: number; y: number; text: string; t: number }[] = [];
const beams: { x: number; y: number; special: Special; t: number }[] = [];
let W = 0, H = 0, C = 40, bx = 0, by = 0, dpr = 1;

function resize() {
  dpr = Math.min(2, devicePixelRatio || 1);
  W = innerWidth; H = innerHeight;
  cv.width = W * dpr; cv.height = H * dpr;
  cv.style.width = `${W}px`; cv.style.height = `${H}px`;
  const upright = W < H * 0.9;   // the splash button goes under the board on an upright screen, beside it otherwise
  const top = 60, under = H > 560 ? (upright ? 132 : 52) : 0;   // room for a tip under the board; on a sideways phone it sits beside it
  C = Math.floor(Math.min((W - 20) / N, (H - top - under - 16) / N, 76));
  bx = Math.round((W - C * N) / 2);
  by = Math.round(top + (H - top - under - 8 - C * N) / 2);
  const t = $('tip').style;
  if (under) { t.left = '50%'; t.top = `${by + C * N + (upright ? 92 : 16)}px`; t.maxWidth = `${Math.min(W - 24, 460)}px`; t.transform = 'translateX(-50%)'; }
  else { t.left = `${bx + C * N + 20}px`; t.top = `${by}px`; t.maxWidth = `${bx - 32}px`; t.transform = 'none'; }
  const s = $('splash').style;
  if (upright) { s.setProperty('--size', '68px'); s.left = `${W / 2 - 34}px`; s.top = `${by + C * N + 14}px`; } else { const size = H > 560 && bx > 130 ? 96 : 68; s.setProperty('--size', `${size}px`); s.left = `${Math.max(8, bx - size - Math.min(28, (bx - size) / 2))}px`; s.top = `${by + C * N / 2 - size / 2}px`; }
}
addEventListener('resize', resize); resize();

// ---------- tiles ----------
const COLORS = ['#ff6b6b', '#ffb347', '#ffe66d', '#5fdd9d', '#4fc3f7', '#b39ddb'];
const DARK = ['#a8323a', '#b86a14', '#b39a1a', '#1f8f5a', '#1a7ab0', '#6a4fa8'];
function shape(kind: number, cx: number, cy: number, r: number) {
  g.beginPath();
  switch (kind) {
    case 0: // heart
      g.moveTo(cx, cy + r * 0.75);
      g.bezierCurveTo(cx - r * 1.25, cy - r * 0.05, cx - r * 0.55, cy - r * 1.05, cx, cy - r * 0.38);
      g.bezierCurveTo(cx + r * 0.55, cy - r * 1.05, cx + r * 1.25, cy - r * 0.05, cx, cy + r * 0.75); break;
    case 1: g.arc(cx, cy, r * 0.78, 0, 7); break; // pearl
    case 2: for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.42 : r * 0.92; g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); } break; // star
    case 3: g.moveTo(cx, cy - r * 0.85); g.lineTo(cx + r * 0.85, cy + r * 0.65); g.lineTo(cx - r * 0.85, cy + r * 0.65); break; // triangle
    case 4: g.moveTo(cx, cy - r * 0.9); g.lineTo(cx + r * 0.72, cy); g.lineTo(cx, cy + r * 0.9); g.lineTo(cx - r * 0.72, cy); break; // diamond
    case 5: for (let i = 0; i < 6; i++) { const a = Math.PI / 6 + i * Math.PI / 3; g.lineTo(cx + Math.cos(a) * r * 0.82, cy + Math.sin(a) * r * 0.82); } break; // hexagon
  }
  g.closePath();
}
function drawTile(kind: number, special: Special, cx: number, cy: number, size: number, alpha = 1) {
  const r = size * 0.4;
  g.globalAlpha = alpha;
  if (special === 'chest') {
    const w = r * 1.9, h = r * 1.5, x = cx - w / 2, y = cy - h / 2, lid = h * 0.42;
    g.fillStyle = '#6b3d17'; g.beginPath(); g.roundRect(x, y + r * 0.06, w, h, r * 0.2); g.fill();
    g.fillStyle = '#b8732d'; g.beginPath(); g.roundRect(x, y, w, lid, [r * 0.45, r * 0.45, 0, 0]); g.fill();
    g.fillStyle = '#9a5b20'; g.beginPath(); g.roundRect(x, y + lid, w, h - lid, [0, 0, r * 0.2, r * 0.2]); g.fill();
    g.fillStyle = '#ffd45e'; g.fillRect(x, y + lid - r * 0.08, w, r * 0.16);
    for (const k of [0.14, 0.76]) g.fillRect(x + w * k, y, w * 0.1, h);
    g.beginPath(); g.roundRect(cx - r * 0.2, y + lid - r * 0.14, r * 0.4, r * 0.48, r * 0.08); g.fill();
    g.fillStyle = '#5a3210'; g.beginPath(); g.arc(cx, y + lid + r * 0.08, r * 0.08, 0, 7); g.fill();
    g.globalAlpha = 1; return;
  }
  if (special === 'rainbow') {
    const grad = g.createConicGradient(clock * 2, cx, cy);
    COLORS.forEach((c, i) => grad.addColorStop(i / COLORS.length, c)); grad.addColorStop(1, COLORS[0]);
    g.fillStyle = grad; g.beginPath(); g.arc(cx, cy, r * 0.95, 0, 7); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.85)'; g.beginPath(); g.arc(cx, cy, r * 0.38, 0, 7); g.fill();
    g.globalAlpha = 1; return;
  }
  // glassy body
  shape(kind, cx, cy + r * 0.08, r);
  g.fillStyle = DARK[kind]; g.fill();
  shape(kind, cx, cy, r);
  const grad = g.createLinearGradient(cx, cy - r, cx, cy + r);
  grad.addColorStop(0, '#ffffff'); grad.addColorStop(0.18, COLORS[kind]); grad.addColorStop(1, COLORS[kind]);
  g.fillStyle = grad; g.fill();
  if (special === 'row' || special === 'col') {
    g.save(); shape(kind, cx, cy, r); g.clip();
    g.fillStyle = 'rgba(255,255,255,0.75)';
    for (let i = -2; i <= 2; i++) {
      if (special === 'row') g.fillRect(cx - r, cy + i * r * 0.36 - r * 0.07, r * 2, r * 0.14);
      else g.fillRect(cx + i * r * 0.36 - r * 0.07, cy - r, r * 0.14, r * 2);
    }
    g.restore();
  }
  if (special === 'bomb') {
    g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = size * 0.06;
    g.beginPath(); g.arc(cx, cy, r * (0.95 + 0.06 * Math.sin(clock * 6)), 0, 7); g.stroke();
    g.fillStyle = 'rgba(20,20,30,0.55)'; g.beginPath(); g.arc(cx, cy, r * 0.28, 0, 7); g.fill();
  }
  g.globalAlpha = 1;
}

/** A little picture of a tile, for the goals and the level list. */
const icons = new Map<string, string>();
function icon(kind: number, special: Special = 'none') {
  const key = `${kind}${special}`;
  if (!icons.has(key)) {
    const c = document.createElement('canvas'), keep = g; c.width = c.height = 64;
    g = c.getContext('2d')!; drawTile(kind, special, 32, 32, 72); g = keep;
    icons.set(key, `<img src="${c.toDataURL()}" alt="${special === 'chest' ? 'chests' : ['hearts', 'pearls', 'stars', 'triangles', 'diamonds', 'hexagons'][kind]}">`);
  }
  return icons.get(key)!;
}

/** seaweed strands tied round a wrapped tile, one or two */
function drawKelp(cx: number, cy: number, size: number, n: number) {
  g.save(); g.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const tilt = i ? -0.55 : 0.5, sway = Math.sin(clock * 2 + cx * 0.05 + i) * size * 0.03;
    g.save(); g.translate(cx, cy); g.rotate(tilt);
    g.strokeStyle = '#0f4d2c'; g.lineWidth = size * 0.17; g.beginPath(); g.moveTo(-size * 0.48, sway); g.quadraticCurveTo(0, -size * 0.12 - sway, size * 0.48, sway); g.stroke();
    g.strokeStyle = '#3fae5e'; g.lineWidth = size * 0.11; g.stroke();
    g.fillStyle = '#7be08f'; for (const k of [-0.28, 0, 0.28]) { g.beginPath(); g.ellipse(size * k, -size * 0.06, size * 0.07, size * 0.035, 0.6, 0, 7); g.fill(); }
    g.restore();
  }
  g.restore();
}

// ---------- drawing ----------
function draw() {
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#12404c'); bg.addColorStop(1, '#0a2229');
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  // gentle light ripples
  for (let i = 0; i < 6; i++) {
    g.fillStyle = 'rgba(160,255,240,0.025)';
    g.beginPath(); g.ellipse(W * (0.15 + i * 0.15), H * (0.2 + 0.12 * Math.sin(clock * 0.4 + i)), W * 0.2, H * 0.06, 0.3, 0, 7); g.fill();
  }
  // board
  g.fillStyle = 'rgba(0,20,26,0.45)'; g.beginPath(); g.roundRect(bx - 8, by - 8, C * N + 16, C * N + 16, 18); g.fill();
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    g.fillStyle = (x + y) % 2 ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.09)';
    g.beginPath(); g.roundRect(bx + x * C + 2, by + y * C + 2, C - 4, C - 4, C * 0.18); g.fill();
    if (board.ice[y][x]) {
      g.fillStyle = 'rgba(200,240,255,0.42)'; g.beginPath(); g.roundRect(bx + x * C + 3, by + y * C + 3, C - 6, C - 6, C * 0.16); g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.6)'; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(bx + x * C + C * 0.2, by + y * C + C * 0.3); g.lineTo(bx + x * C + C * 0.45, by + y * C + C * 0.55); g.lineTo(bx + x * C + C * 0.35, by + y * C + C * 0.8); g.stroke();
    }
  }
  // where the chests are heading: a sandy strip along the bottom row, with an arrow under each one's column
  if (state !== 'menu' && board.chestsLeft) {
    g.fillStyle = `rgba(255, 212, 94, ${0.16 + 0.06 * Math.sin(clock * 3)})`; g.beginPath(); g.roundRect(bx, by + C * (N - 1), C * N, C, C * 0.18); g.fill();
    for (let x = 0; x < N; x++) if (board.grid.some(row => row[x]?.special === 'chest')) {
      const ax = bx + (x + 0.5) * C, ay = by + C * N + 1 + Math.sin(clock * 4) * 1.5;
      g.fillStyle = '#ffd45e'; g.beginPath(); g.moveTo(ax - C * 0.16, ay - 2); g.lineTo(ax + C * 0.16, ay - 2); g.lineTo(ax, ay + 6); g.closePath(); g.fill();
    }
  }
  // tiles (clipped to the board so new tiles drop in from the top edge)
  g.save(); g.beginPath(); g.rect(bx - 4, by - 4, C * N + 8, C * N + 8); g.clip();
  const wig = (x: number, y: number) => hint && ((hint[0] === x && hint[1] === y) || (hint[2] === x && hint[3] === y)) ? Math.sin(clock * 14) * C * 0.06 : 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const t = board.grid[y][x]; if (!t) continue;
    const d = disp.get(t.id); if (!d) continue;
    let ox = 0, oy = 0;
    if (nudge) {
      const k = Math.sin(Math.min(1, nudge.t / 0.3) * Math.PI) * 0.3;
      if (nudge.a[0] === x && nudge.a[1] === y) { ox = (nudge.b[0] - x) * k; oy = (nudge.b[1] - y) * k; }
      if (nudge.b[0] === x && nudge.b[1] === y) { ox = (nudge.a[0] - x) * k; oy = (nudge.a[1] - y) * k; }
    }
    const isSel = sel && sel.x === x && sel.y === y;
    const scale = isSel ? 1.08 + 0.04 * Math.sin(clock * 8) : 1;
    drawTile(t.kind, t.special, bx + (d.x + ox + 0.5) * C + wig(x, y), by + (d.y + oy + 0.5) * C, C * scale);
    if (t.kelp) drawKelp(bx + (d.x + ox + 0.5) * C, by + (d.y + oy + 0.5) * C, C, t.kelp);
  }
  // hint: glowing rings around the two tiles and an arrow showing the swap
  if (hint) {
    const pulse = 0.55 + 0.45 * Math.sin(clock * 6);
    const cx1 = bx + (hint[0] + 0.5) * C, cy1 = by + (hint[1] + 0.5) * C, cx2 = bx + (hint[2] + 0.5) * C, cy2 = by + (hint[3] + 0.5) * C;
    g.save();
    g.shadowColor = '#fff6a8'; g.shadowBlur = 16 * pulse;
    g.strokeStyle = `rgba(255, 246, 168, ${0.5 + 0.5 * pulse})`; g.lineWidth = 3.5;
    for (const [cx, cy] of [[cx1, cy1], [cx2, cy2]]) { g.beginPath(); g.roundRect(cx - C * 0.47, cy - C * 0.47, C * 0.94, C * 0.94, C * 0.2); g.stroke(); }
    // double-headed arrow on the shared edge
    const mx = (cx1 + cx2) / 2, my = (cy1 + cy2) / 2, horiz = hint[1] === hint[3];
    g.translate(mx, my); if (!horiz) g.rotate(Math.PI / 2);
    g.fillStyle = `rgba(255, 246, 168, ${0.7 + 0.3 * pulse})`;
    const a = C * 0.16;
    g.beginPath(); g.moveTo(-a * 1.6, 0); g.lineTo(-a * 0.5, -a); g.lineTo(-a * 0.5, a); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(a * 1.6, 0); g.lineTo(a * 0.5, -a); g.lineTo(a * 0.5, a); g.closePath(); g.fill();
    g.restore();
  }
  for (const p of pops) {
    const k = p.t / 0.25;
    drawTile(p.kind, p.special, bx + (p.x + 0.5) * C, by + (p.y + 0.5) * C, C * (1 + k * 0.5), Math.max(0, 1 - k));
  }
  g.restore();
  for (const b of beams) {
    const a = Math.max(0, 1 - b.t / 0.35);
    g.fillStyle = `rgba(255,255,255,${0.55 * a})`;
    if (b.special === 'row') g.fillRect(bx, by + b.y * C + C * 0.3, C * N, C * 0.4);
    else if (b.special === 'col') g.fillRect(bx + b.x * C + C * 0.3, by, C * 0.4, C * N);
    else if (b.special === 'bomb') { g.beginPath(); g.arc(bx + (b.x + 0.5) * C, by + (b.y + 0.5) * C, C * (0.8 + b.t * 5), 0, 7); g.fill(); }
    else { g.fillStyle = `rgba(255,255,255,${0.25 * a})`; g.fillRect(bx, by, C * N, C * N); }
  }
  for (const s of sparks) { g.globalAlpha = Math.max(0, 1 - s.t / 0.6); g.fillStyle = s.color; g.beginPath(); g.arc(s.x, s.y, C * 0.06, 0, 7); g.fill(); }
  g.globalAlpha = 1;
  // selection / cursor
  if (sel) { g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.roundRect(bx + sel.x * C + 2, by + sel.y * C + 2, C - 4, C - 4, C * 0.2); g.stroke(); }
  if (cursor.show && state !== 'menu') { g.strokeStyle = '#ffe66d'; g.lineWidth = 3; g.setLineDash([6, 4]); g.beginPath(); g.roundRect(bx + cursor.x * C + 1, by + cursor.y * C + 1, C - 2, C - 2, C * 0.2); g.stroke(); g.setLineDash([]); }
  if (aiming && aim && state === 'idle') {
    const cells = board.splashCells(aim.x, aim.y), xs = cells.map(c => c[0]), ys = cells.map(c => c[1]);
    const x = bx + Math.min(...xs) * C, y = by + Math.min(...ys) * C, w = (Math.max(...xs) - Math.min(...xs) + 1) * C, h = (Math.max(...ys) - Math.min(...ys) + 1) * C;
    g.fillStyle = `rgba(120, 225, 255, ${0.3 + 0.08 * Math.sin(clock * 7)})`; g.strokeStyle = '#d8f8ff'; g.lineWidth = 4;
    g.beginPath(); g.roundRect(x + 2, y + 2, w - 4, h - 4, C * 0.25); g.fill(); g.stroke();
  }
  g.font = `900 ${Math.max(16, C * 0.42)}px ui-rounded, system-ui, sans-serif`; g.textAlign = 'center';
  for (const t of texts) { g.globalAlpha = Math.max(0, 1 - t.t / 0.9); g.fillStyle = '#fff'; g.strokeStyle = 'rgba(0,30,40,0.6)'; g.lineWidth = 4; const yy = by + (t.y + 0.5) * C - t.t * 40; g.strokeText(t.text, bx + (t.x + 0.5) * C, yy); g.fillText(t.text, bx + (t.x + 0.5) * C, yy); }
  g.globalAlpha = 1;
}

// ---------- animation ----------
function animate(dt: number) {
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const t = board.grid[y][x]; if (!t) continue;
    let d = disp.get(t.id);
    if (!d) { d = { x, y, vy: 0 }; disp.set(t.id, d); }
    if (d.y < y - 0.001 && Math.abs(d.x - x) < 0.01) { d.vy += 38 * dt; d.y = Math.min(y, d.y + d.vy * dt); if (d.y >= y) { d.y = y; d.vy = 0; } }
    else { d.y += (y - d.y) * Math.min(1, dt * 16); if (Math.abs(d.y - y) < 0.01) { d.y = y; d.vy = 0; } }
    d.x += (x - d.x) * Math.min(1, dt * 16); if (Math.abs(d.x - x) < 0.01) d.x = x;
  }
  for (const p of pops) p.t += dt;
  while (pops.length && pops[0].t > 0.25) pops.shift();
  for (const s of sparks) { s.t += dt; s.x += s.vx * dt; s.y += s.vy * dt; s.vy += 500 * dt; }
  while (sparks.length && sparks[0].t > 0.6) sparks.shift();
  for (const t of texts) t.t += dt;
  while (texts.length && texts[0].t > 0.9) texts.shift();
  for (const b of beams) b.t += dt;
  while (beams.length && beams[0].t > 0.35) beams.shift();
  if (nudge) { nudge.t += dt; if (nudge.t > 0.3) nudge = null; }
}
function settled() {
  if (pops.length && pops[pops.length - 1].t < 0.15) return false;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const t = board.grid[y][x]; const d = t && disp.get(t.id);
    if (d && (d.x !== x || d.y !== y)) return false;
  }
  return true;
}
function applyStep(s: Step) {
  for (const c of s.cleared) {
    pops.push({ x: c.x, y: c.y, kind: c.tile.kind, special: c.tile.special, t: 0 });
    disp.delete(c.tile.id);
    for (let i = 0; i < 3; i++) sparks.push({ x: bx + (c.x + 0.5) * C, y: by + (c.y + 0.5) * C, vx: (Math.random() - 0.5) * 260, vy: -Math.random() * 240, t: 0, color: COLORS[c.tile.kind] });
  }
  for (const m of s.made) disp.set(m.tile.id, { x: m.x, y: m.y, vy: 0 });
  for (const sp of s.spawns) disp.set(sp.id, { x: sp.x, y: sp.fromY, vy: 0 });
  for (const b of s.blasts) beams.push({ x: b.x, y: b.y, special: b.special, t: 0 });
  const mid = s.cleared[Math.floor(s.cleared.length / 2)];
  if (mid && s.points) texts.push({ x: mid.x, y: mid.y, text: `+${s.points}`, t: 0 });
  sfx('match', s.chain - 1);
  if (s.made.length) sfx('made');
  if (s.blasts.some(b => b.special === 'rainbow')) sfx('rainbow');
  else if (s.blasts.some(b => b.special === 'bomb')) sfx('bomb');
  else if (s.blasts.length) sfx('row');
  if (s.iceBroken.length) sfx('ice');
  if (s.kelpCut.length) { sfx('kelp'); for (const k of s.kelpCut) for (let i = 0; i < 5; i++) sparks.push({ x: bx + (k.x + 0.5) * C, y: by + (k.y + 0.5) * C, vx: (Math.random() - 0.5) * 220, vy: -Math.random() * 200, t: 0, color: '#5fd17a' }); }
  for (const c of s.sunk) { texts.push({ x: c.x, y: c.y - 0.6, text: 'Treasure!', t: 0 }); for (let i = 0; i < 16; i++) sparks.push({ x: bx + (c.x + 0.5) * C, y: by + (c.y + 0.5) * C, vx: (Math.random() - 0.5) * 340, vy: -Math.random() * 380, t: 0, color: '#ffd45e' }); }
  if (s.sunk.length) sfx('made');
  const made = s.made[0]?.tile.special;
  if (made) showTip(made === 'col' ? 'row' : made);
  if (s.chain === 3) banner('Nice chain!'); else if (s.chain === 5) banner('Amazing!');
  hud();
}

// ---------- game flow ----------
function frame(now: number) {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now;
  clock += dt;
  if (state !== 'paused') animate(dt);
  if (state === 'idle' || state === 'swap' || state === 'resolve') {
    if (mode === 'rush' && timeLeft > 0) {
      const before = Math.ceil(timeLeft);
      timeLeft = Math.max(0, timeLeft - dt);
      if (Math.ceil(timeLeft) !== before && timeLeft <= 10 && timeLeft > 0) sfx('tick');
      hud();
    }
  }
  if (state === 'resolve' && settled()) {
    resolveWait -= dt;
    if (resolveWait <= 0) {
      const s = board.step();
      if (s) { applyStep(s); resolveWait = 0.06; }
      else {
        state = 'idle'; idleFor = 0;
        if (board.shuffles !== lastShuffles) { lastShuffles = board.shuffles; sfx('shuffle'); banner('No moves: shuffle!'); }
        checkEnd();
      }
    }
  }
  if (state === 'idle') {
    if (mode === 'rush' && timeLeft <= 0) endGame();
    idleFor += dt;
    if (aiming) idleFor = 0;
    if (idleFor > (tip === 'swap' ? 1.2 : 7) && !hint) hint = bestMove();
  }
  draw();
  requestAnimationFrame(frame);
}
/** Pick up a splash, or put it back. With no moves left it stays in hand: it's the last chance. */
function aimSplash(on = !aiming) {
  if (on && (!['idle', 'swap', 'resolve'].includes(state) || !board.splashes)) { sfx('nope'); return; }
  if (!on && board.movesLeft <= 0) return;
  aiming = on; sel = null; hint = null; idleFor = 0;
  aim = on && cursor.show ? { x: cursor.x, y: cursor.y } : null;
  if (on) { sfx('select'); if (tip !== 'last') say('Now tap where it should burst.'); } else hideSaid();
  hud();
}
function doSplash(x: number, y: number) {
  if (state !== 'idle' || !board.splash(x, y)) return;
  aiming = false; aim = null; hint = null; idleFor = 0; hadSplashes = board.splashes;
  hideSaid(); if (tip === 'splash' || tip === 'last') { tip = null; $('tip').hidden = true; }
  beams.push({ x, y, special: 'bomb', t: 0 });
  for (let i = 0; i < 26; i++) { const a = Math.random() * 6.3, v = 120 + Math.random() * 330; sparks.push({ x: bx + (x + 0.5) * C, y: by + (y + 0.5) * C, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 80, t: 0, color: '#9fe8ff' }); }
  sfx('bomb'); state = 'resolve'; resolveWait = 0.1; hud();
}
/** A line under the board that isn't one of the once-only tips. */
let said = false;
function say(text: string) { said = true; $('tip').textContent = text; $('tip').hidden = false; }
function hideSaid() { if (!said) return; said = false; if (tip) $('tip').textContent = TIPS[tip]; else $('tip').hidden = true; }
function trySwap(x1: number, y1: number, x2: number, y2: number) {
  if (state !== 'idle') return;
  if (x2 < 0 || y2 < 0 || x2 >= N || y2 >= N) return;
  sel = null; hint = null; idleFor = 0;
  if (board.swap(x1, y1, x2, y2)) { if (tip && board.moves - tipAt >= (tip === 'swap' ? 1 : 2)) hideTip(); sfx('swap'); state = 'resolve'; resolveWait = 0.12; hud(); }
  else { sfx('nope'); nudge = { a: [x1, y1], b: [x2, y2], t: 0 }; }
}
/** The hint: of all the swaps there are, the one that does most for the level's goals right away. */
function bestMove() {
  let pick: [number, number, number, number] | null = null, top = -Infinity;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) for (const [dx, dy] of [[1, 0], [0, 1]]) {
    const v = board.worth(x, y, x + dx, y + dy);
    if (v !== null && v > top) { top = v; pick = [x, y, x + dx, y + dy]; }
  }
  return pick;
}

// ---------- tips: one line, once each, when the thing first matters ----------
const TIPS = {
  swap: 'Swap two neighbours to line up 3 the same. Try the glowing pair!',
  goal: 'Reach the score before your moves run out.',
  row: 'You made a striped tile! Match it to clear a whole line.',
  bomb: 'You made a bomb! Match it to blast the tiles around it.',
  rainbow: 'A rainbow! Swap it with any tile to clear every one of that kind.',
  ice: 'Match on top of the ice to break it.',
  kelp: 'Tied tiles can\'t be swapped. Match them to cut them loose.',
  chest: 'Clear the tiles under a chest to sink it to the bottom row.',
  collect: 'Collect the tiles shown at the top. Others don\'t count here.',
  splash: 'You filled a splash! Tap it, then burst any patch. It costs no move.',
  last: 'No moves left, but you still have a splash. Tap where it should burst!',
} as const;
type Tip = keyof typeof TIPS;
let tip: Tip | null = null, tipAt = 0;
function showTip(...wanted: string[]) {
  const seen = store.tips, t = wanted.find(k => k in TIPS && !seen.includes(k)) as Tip | undefined;
  if (!t) return;
  tip = t; tipAt = board.moves; store.tips = [...seen, t];
  $('tip').textContent = TIPS[t]; $('tip').hidden = false;
}
function hideTip() { tip = null; $('tip').hidden = true; if (mode === 'level' && levelIdx === 0 && board.moves === 1) showTip('goal'); }
/** What a level is called: 1-24, then the treasure dives counted from 1. */
const levelName = (i: number) => i < FIRST_DIVE ? `Level ${i + 1}` : `Dive ${i - FIRST_DIVE + 1}`;
/** The level after this one in its set; at the end of a set, the first unbeaten level that's open (or -1). */
function afterThis() {
  const st = store.stars, i = levelIdx + 1;
  if (i < LEVELS.length && i !== FIRST_DIVE && isOpen(i, st)) return i;
  return LEVELS.findIndex((_, k) => !st[k] && isOpen(k, st));
}
function checkEnd() {
  if (mode === 'rush') return;
  if (board.won) {
    // leftover moves become bonus points
    const bonus = board.movesLeft * 60;
    board.score += bonus;
    endGame(bonus);
  } else if (board.movesLeft <= 0) {
    if (!board.splashes) return endGame();
    tip = 'last'; tipAt = board.moves; said = false; $('tip').textContent = TIPS.last; $('tip').hidden = false;   // every time, not once
    aimSplash(true);
  }
}
function endGame(bonus = 0) {
  state = 'over'; setPlaying(false); sel = null; hint = null; tip = null; aiming = said = false; $('splash').hidden = true; $('tip').hidden = true;
  $('end-dives').hidden = true;
  const score = board.score;
  if (mode === 'rush') {
    const prev = store.rush, isBest = score > prev;
    if (isBest) store.rush = score;
    sfx(isBest && prev ? 'best' : 'win');
    $('end-title').textContent = "Time's up!";
    $('end-stars').textContent = '';
    $('end-score').textContent = score.toLocaleString();
    $('end-text').textContent = isBest ? (prev ? `New best! (was ${prev.toLocaleString()})` : 'Your first Rush score!') : `Your best is ${prev.toLocaleString()}.`;
    $('end-primary').textContent = 'Play again';
  } else if (board.won) {
    const st = board.stars(), stars = store.stars, hadDives = isOpen(FIRST_DIVE, stars);
    stars[levelIdx] = Math.max(stars[levelIdx] || 0, st); store.stars = stars;
    sfx('win');
    $('end-title').textContent = `${levelName(levelIdx)} clear!`;
    $('end-stars').innerHTML = '★'.repeat(st) + `<i>${'★'.repeat(3 - st)}</i>`;
    $('end-score').textContent = score.toLocaleString();
    $('end-text').textContent = bonus ? `Includes ${bonus.toLocaleString()} bonus for ${bonus / 60} move${bonus === 60 ? '' : 's'} left.` : 'Cleared on the last move!';
    if (st < 3) $('end-text').textContent += ` Finish with ${Math.ceil(LEVELS[levelIdx].moves * (st === 2 ? 0.3 : 0.12))} moves left for ${st === 2 ? '★★★' : '★★'}.`;
    const next = afterThis();
    $('end-primary').textContent = next < 0 ? 'Play again' : next === levelIdx + 1 ? (next < FIRST_DIVE ? 'Next level' : 'Next dive') : `Play ${levelName(next).toLowerCase()}`;
    if (!hadDives && isOpen(FIRST_DIVE, stars)) { $('end-text').textContent = 'Treasure dives are open! Sink the chests and collect tiles.'; $('end-dives').hidden = false; }
  } else {
    sfx('lose');
    $('end-title').textContent = 'Out of moves';
    $('end-stars').textContent = '';
    $('end-score').textContent = score.toLocaleString();
    const lv = LEVELS[levelIdx];
    $('end-text').textContent = !lv.target ? `Still to go: ${[board.chestsLeft ? `${board.chestsLeft} chest${board.chestsLeft > 1 ? 's' : ''}` : '', board.collectLeft ? `${board.collectLeft} tile${board.collectLeft > 1 ? 's' : ''}` : '', board.iceLeft ? `${board.iceLeft} ice` : '', board.kelpLeft ? `${board.kelpLeft} kelp` : ''].filter(Boolean).join(', ')}.` : board.score >= lv.target && (board.iceLeft || board.kelpLeft) ? `So close! ${[board.iceLeft ? `${board.iceLeft} ice` : '', board.kelpLeft ? `${board.kelpLeft} kelp` : ''].filter(Boolean).join(' and ')} left.` : `The target was ${lv.target.toLocaleString()}${lv.ice || lv.kelp ? ` with all the ${[lv.ice ? 'ice broken' : '', lv.kelp ? 'kelp cut' : ''].filter(Boolean).join(' and ')}` : ''}. Try again!`;
    $('end-primary').textContent = 'Try again';
  }
  setTimeout(() => { if (state === 'over') show('end'); }, 700);
}
function start(m: Mode, li = levelIdx) {
  mode = m; levelIdx = li;
  board = new Board(m === 'level' ? LEVELS[li] : null, (Math.random() * 1e9) | 0);
  lastShuffles = 0; disp.clear(); pops.length = 0; texts.length = 0; beams.length = 0; sparks.length = 0;
  // tiles drop in at the start
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) disp.set(board.grid[y][x]!.id, { x, y: y - N - 1 - x * 0.15, vy: 0 });
  timeLeft = RUSH_TIME; sel = null; hint = null; idleFor = 0; aiming = said = false; aim = null; hadSplashes = 0;
  state = 'idle'; hideAll(); $('hud').hidden = false;
  setPlaying(true);
  const L = LEVELS[li];
  tip = null; $('tip').hidden = true;
  if (m === 'level') showTip(...(store.stars[0] || li ? [] : ['swap']), ...(L.chests ? ['chest'] : []), ...(L.collect ? ['collect'] : []), ...(L.kelp ? ['kelp'] : []), ...(L.ice ? ['ice'] : [])); else if (!store.stars[0]) showTip('swap');
  banner(m === 'rush' ? 'Rush: 90 seconds!' : L.chests ? `${levelName(li)}: sink the ${L.chests.join('').split('c').length > 2 ? 'chests' : 'chest'}!` : L.collect ? `${levelName(li)}: collect!` : LEVELS[li].kelp ? `Level ${li + 1}: cut the kelp free!` : LEVELS[li].ice ? `Level ${li + 1}: break the ice!` : `Level ${li + 1}: reach ${LEVELS[li].target.toLocaleString()}`);
  hud();
}
function hud() {
  const lv = mode === 'level' ? LEVELS[levelIdx] : null;
  $('h-level').textContent = lv ? (levelIdx < FIRST_DIVE ? `Lv ${levelIdx + 1}` : levelName(levelIdx)) : '⏱';
  $('p-score').hidden = !!lv && !lv.target;   // dives have no score to reach
  const goals = lv && !lv.target ? [...(lv.chests ? [[icon(-1, 'chest'), board.chestsLeft] as const] : []), ...(lv.collect ?? []).map(([k]) => [icon(k), board.wanted(k)] as const)] : [];
  $('p-goals').hidden = !goals.length;
  const html = goals.map(([i, n]) => `<span class="goal">${i}<b class="${n ? '' : 'done'}">${n || '✓'}</b></span>`).join('');
  if ($('p-goals').dataset.html !== html) { $('p-goals').dataset.html = html; $('p-goals').innerHTML = html; }
  const sp = $('splash');
  sp.hidden = !lv?.splash;
  if (lv?.splash) {
    const n = board.splashes;
    sp.style.setProperty('--fill', String(n >= SPLASH_MAX ? 1 : board.charge / SPLASH_AT));
    sp.classList.toggle('ready', n > 0); sp.classList.toggle('on', aiming);
    $('splash-n').textContent = n ? String(n) : '';
    sp.setAttribute('aria-label', n ? `Splash: ${n} ready` : `Splash: ${Math.round(board.charge / SPLASH_AT * 100)}% full`);
    if (n > hadSplashes) { sfx('made'); showTip('splash'); sp.classList.remove('pop'); void sp.offsetWidth; sp.classList.add('pop'); }
    hadSplashes = n;
  }
  $('h-score').textContent = board.score.toLocaleString();
  $('h-target').textContent = lv?.target ? `/ ${lv.target.toLocaleString()}` : '';
  $('p-score').classList.toggle('goal-ok', !!lv && board.score >= lv.target);
  $('h-moves').textContent = lv ? String(board.movesLeft) : `${Math.ceil(timeLeft)}`;
  $('h-moves-lbl').textContent = lv ? 'moves' : 's';
  $('p-ice').hidden = !lv?.ice;
  $('h-ice').textContent = String(board.iceLeft);
  $('p-ice').classList.toggle('goal-ok', board.iceLeft === 0);
  $('p-kelp').hidden = !lv?.kelp;
  $('h-kelp').textContent = String(board.kelpLeft);
  $('p-kelp').classList.toggle('goal-ok', board.kelpLeft === 0);
}
function banner(text: string) { const b = $('banner'); b.textContent = text; b.classList.remove('show'); void b.offsetWidth; b.classList.add('show'); }
function pause() { if (state !== 'idle' && state !== 'swap' && state !== 'resolve') return; resumeTo = state; state = 'paused'; setPlaying(false); show('paused'); }
function resume() { if (state !== 'paused') return; state = resumeTo; hideAll(); setPlaying(true); last = performance.now(); }

// ---------- overlays ----------
const OVERLAYS = ['menu', 'levels', 'how', 'paused', 'end'];
function show(id: string) {
  for (const o of OVERLAYS) $(o).hidden = o !== id;
  if (id === 'end') (document.activeElement as HTMLElement | null)?.blur();
  else ($(id).querySelector('button') as HTMLElement | null)?.focus({ preventScroll: true });
}
function hideAll() { for (const o of OVERLAYS) $(o).hidden = true; }
function syncToggles() {
  const p = getPrefs();
  $('music-btn').setAttribute('aria-pressed', String(p.music)); $('music-btn').textContent = `♪ Music: ${p.music ? 'On' : 'Off'}`;
  $('sfx-btn').setAttribute('aria-pressed', String(p.sfx)); $('sfx-btn').textContent = `🔊 Sound: ${p.sfx ? 'On' : 'Off'}`;
}
function openMenu() {
  state = 'menu'; setPlaying(false); $('hud').hidden = $('splash').hidden = true; sel = null; hint = null; tip = null; aiming = said = false; $('tip').hidden = true;
  board = new Board(LEVELS[2], 77); disp.clear();
  const st = store.stars, total = st.reduce((a, b) => a + (b || 0), 0);
  const bits = [];
  if (total) bits.push(`★ ${total} of ${LEVELS.length * 3} stars`);
  if (store.rush) bits.push(`Rush best ${store.rush.toLocaleString()}`);
  $('records').textContent = bits.join(' · ');
  syncToggles(); show('menu');
}
function openLevels() {
  const st = store.stars;
  $('level-grid').innerHTML = LEVELS.map((lv, i) => {
    const s = st[i] || 0, locked = !isOpen(i, st), dive = i >= FIRST_DIVE;
    const goal = dive ? `<span class="icons">${lv.chests ? icon(-1, 'chest') : ''}${(lv.collect ?? []).map(([k]) => icon(k)).join('')}${lv.kelp ? '🌿' : ''}${lv.ice ? '❄' : ''}</span>` : '';
    return (i === FIRST_DIVE ? `<h3>Treasure dives${isOpen(i, st) ? '' : ' <em>open after level 2</em>'}</h3>` : '') + `<button class="level" type="button" data-i="${i}" ${locked ? 'disabled' : ''}><b>${dive ? i - FIRST_DIVE + 1 : i + 1}</b>${dive ? `${goal}<em>${lv.moves} moves</em>` : `<span>${lv.kelp ? '🌿 ' : ''}${lv.ice ? '❄ ' : ''}${lv.target.toLocaleString()}</span><em>★★★ ${Math.ceil(lv.target * 1.8).toLocaleString()}</em>`}${locked ? '<span class="lock">🔒</span>' : `<span class="st">${'★'.repeat(s)}<i>${'★'.repeat(3 - s)}</i></span>`}</button>`;
  }).join('');
  show('levels');
}
$('level-grid').addEventListener('click', e => {
  const b = (e.target as HTMLElement).closest('.level') as HTMLButtonElement | null;
  if (!b || b.disabled) return;
  unlock(); sfx('click'); start('level', Number(b.dataset.i));
});

const click = (id: string, fn: () => void) => $(id).addEventListener('click', () => { unlock(); sfx('click'); fn(); });
click('go-levels', openLevels);
click('go-rush', () => start('rush'));
click('levels-back', openMenu);
click('how-btn', () => show('how'));
click('how-close', openMenu);
click('end-dives', () => start('level', FIRST_DIVE));
click('pause', pause);
$('splash').addEventListener('click', () => { unlock(); $('splash').blur(); aimSplash(); });
click('hint', () => { if (state === 'idle' && !aiming) { hint = bestMove(); idleFor = 0; } });
click('resume', resume);
click('restart', () => start(mode, levelIdx));
click('quit', openMenu);
click('end-primary', () => {
  const next = afterThis();
  if (mode === 'level' && board.won && next >= 0) start('level', next);
  else start(mode, levelIdx);
});
click('end-secondary', openMenu);
$('music-btn').addEventListener('click', () => { unlock(); setMusic(!getPrefs().music); syncToggles(); });
$('sfx-btn').addEventListener('click', () => { unlock(); setSfx(!getPrefs().sfx); syncToggles(); sfx('click'); });

// ---------- input ----------
function cellAt(px: number, py: number) {
  const x = Math.floor((px - bx) / C), y = Math.floor((py - by) / C);
  return x >= 0 && y >= 0 && x < N && y < N ? { x, y } : null;
}
let drag: { x: number; y: number; px: number; py: number; id: number } | null = null;
cv.addEventListener('pointerdown', e => {
  unlock();
  if (state !== 'idle') return;
  const c = cellAt(e.clientX, e.clientY); if (!c) { sel = null; return; }
  cursor.show = false;
  if (aiming) { aim = c; cv.setPointerCapture(e.pointerId); return; }
  drag = { x: c.x, y: c.y, px: e.clientX, py: e.clientY, id: e.pointerId };
  cv.setPointerCapture(e.pointerId);
});
cv.addEventListener('pointermove', e => {
  if (aiming) { aim = cellAt(e.clientX, e.clientY); return; }   // the patch follows the finger or mouse until you let go
  if (!drag || drag.id !== e.pointerId) return;
  const dx = e.clientX - drag.px, dy = e.clientY - drag.py;
  if (Math.hypot(dx, dy) < C * 0.35) return;
  const d = drag; drag = null;
  if (Math.abs(dx) > Math.abs(dy)) trySwap(d.x, d.y, d.x + Math.sign(dx), d.y);
  else trySwap(d.x, d.y, d.x, d.y + Math.sign(dy));
});
cv.addEventListener('pointerup', e => {
  if (aiming) { const c = cellAt(e.clientX, e.clientY); if (c && aim) doSplash(c.x, c.y); return; }
  if (!drag || drag.id !== e.pointerId) return;
  const d = drag; drag = null;
  if (state !== 'idle') return;
  if (sel && Math.abs(sel.x - d.x) + Math.abs(sel.y - d.y) === 1) { trySwap(sel.x, sel.y, d.x, d.y); return; }
  if (sel && sel.x === d.x && sel.y === d.y) { sel = null; return; }
  sel = { x: d.x, y: d.y }; sfx('select');
});
cv.addEventListener('pointercancel', () => { drag = null; });

addEventListener('keydown', e => {
  unlock();
  const k = e.key.toLowerCase();
  const playing = state === 'idle' || state === 'swap' || state === 'resolve';
  const mv: Record<string, [number, number]> = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] };
  if (playing && k in mv) {
    e.preventDefault();
    const [dx, dy] = mv[k];
    if (sel && state === 'idle') { trySwap(sel.x, sel.y, sel.x + dx, sel.y + dy); cursor.x = Math.max(0, Math.min(N - 1, sel?.x ?? cursor.x)); return; }
    cursor.x = Math.max(0, Math.min(N - 1, cursor.x + dx)); cursor.y = Math.max(0, Math.min(N - 1, cursor.y + dy)); cursor.show = true;
    if (aiming) aim = { x: cursor.x, y: cursor.y };
    return;
  }
  if (playing && (k === ' ' || k === 'enter')) {
    e.preventDefault(); cursor.show = true;
    if (state !== 'idle') return;
    if (aiming) { if (aim) doSplash(cursor.x, cursor.y); else aim = { x: cursor.x, y: cursor.y }; return; }
    if (sel && sel.x === cursor.x && sel.y === cursor.y) sel = null;
    else { sel = { x: cursor.x, y: cursor.y }; sfx('select'); }
    return;
  }
  if (playing && k === 's' && !$('splash').hidden && !e.repeat) { cursor.show = true; aimSplash(); return; }
  if (playing && k === 'h' && state === 'idle' && !aiming) { hint = bestMove(); idleFor = 0; return; }
  if (k === 'escape' || k === 'p') {
    if (playing) { if (k === 'escape' && aiming && board.movesLeft > 0) { aimSplash(false); return; } if (k === 'escape' && sel) { sel = null; return; } return pause(); }
    if (state === 'paused') return resume();
    if (k === 'escape' && !$('how').hidden) return openMenu();
    if (k === 'escape' && (!$('end').hidden || !$('levels').hidden)) return openMenu();
  }
  if (!$('end').hidden && k === 'enter' && document.activeElement === document.body) { e.preventDefault(); $('end-primary').click(); }
});
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
addEventListener('blur', () => pause());

openMenu();
requestAnimationFrame(frame);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  addEventListener('load', () => navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {}));
}

(window as unknown as Record<string, unknown>).__match = {
  get board() { return board; },
  get state() { return state; },
  get layout() { return { bx, by, C }; },
  start, trySwap, best: bestMove, splash: doSplash, aim: aimSplash,
};
