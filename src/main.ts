import './style.css';
import { Board, LEVELS, N, RUSH_TIME, type Special, type Step } from './engine';
import { getPrefs, setMusic, setPlaying, setSfx, sfx, unlock } from './audio';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const cv = $<HTMLCanvasElement>('scene');
const g = cv.getContext('2d')!;
const store = {
  get stars(): number[] { try { return JSON.parse(localStorage.getItem('match-three.stars') || '[]'); } catch { return []; } },
  set stars(v: number[]) { localStorage.setItem('match-three.stars', JSON.stringify(v)); },
  get rush() { return Number(localStorage.getItem('match-three.rush') || 0); },
  set rush(v: number) { localStorage.setItem('match-three.rush', String(v)); },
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
  const top = 60;
  C = Math.floor(Math.min((W - 20) / N, (H - top - 16) / N, 76));
  bx = Math.round((W - C * N) / 2);
  by = Math.round(top + (H - top - 8 - C * N) / 2);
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
  if (mid) texts.push({ x: mid.x, y: mid.y, text: `+${s.points}`, t: 0 });
  sfx('match', s.chain - 1);
  if (s.made.length) sfx('made');
  if (s.blasts.some(b => b.special === 'rainbow')) sfx('rainbow');
  else if (s.blasts.some(b => b.special === 'bomb')) sfx('bomb');
  else if (s.blasts.length) sfx('row');
  if (s.iceBroken.length) sfx('ice');
  if (s.kelpCut.length) { sfx('kelp'); for (const k of s.kelpCut) for (let i = 0; i < 5; i++) sparks.push({ x: bx + (k.x + 0.5) * C, y: by + (k.y + 0.5) * C, vx: (Math.random() - 0.5) * 220, vy: -Math.random() * 200, t: 0, color: '#5fd17a' }); }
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
    if (idleFor > 7 && !hint) hint = board.findMove();
  }
  draw();
  requestAnimationFrame(frame);
}
function trySwap(x1: number, y1: number, x2: number, y2: number) {
  if (state !== 'idle') return;
  if (x2 < 0 || y2 < 0 || x2 >= N || y2 >= N) return;
  sel = null; hint = null; idleFor = 0;
  if (board.swap(x1, y1, x2, y2)) { sfx('swap'); state = 'resolve'; resolveWait = 0.12; hud(); }
  else { sfx('nope'); nudge = { a: [x1, y1], b: [x2, y2], t: 0 }; }
}
function checkEnd() {
  if (mode === 'rush') return;
  if (board.won) {
    // leftover moves become bonus points
    const bonus = board.movesLeft * 60;
    board.score += bonus;
    endGame(bonus);
  } else if (board.movesLeft <= 0) endGame();
}
function endGame(bonus = 0) {
  state = 'over'; setPlaying(false); sel = null; hint = null;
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
    const st = board.stars(), stars = store.stars;
    stars[levelIdx] = Math.max(stars[levelIdx] || 0, st); store.stars = stars;
    sfx('win');
    $('end-title').textContent = `Level ${levelIdx + 1} clear!`;
    $('end-stars').innerHTML = '★'.repeat(st) + `<i>${'★'.repeat(3 - st)}</i>`;
    $('end-score').textContent = score.toLocaleString();
    $('end-text').textContent = bonus ? `Includes ${bonus.toLocaleString()} bonus for ${bonus / 60} move${bonus === 60 ? '' : 's'} left.` : 'Cleared on the last move!';
    $('end-primary').textContent = levelIdx < LEVELS.length - 1 ? 'Next level' : 'Play again';
  } else {
    sfx('lose');
    $('end-title').textContent = 'Out of moves';
    $('end-stars').textContent = '';
    $('end-score').textContent = score.toLocaleString();
    const lv = LEVELS[levelIdx];
    $('end-text').textContent = board.score >= lv.target && (board.iceLeft || board.kelpLeft) ? `So close! ${[board.iceLeft ? `${board.iceLeft} ice` : '', board.kelpLeft ? `${board.kelpLeft} kelp` : ''].filter(Boolean).join(' and ')} left.` : `The target was ${lv.target.toLocaleString()}${lv.ice || lv.kelp ? ` with all the ${[lv.ice ? 'ice broken' : '', lv.kelp ? 'kelp cut' : ''].filter(Boolean).join(' and ')}` : ''}. Try again!`;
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
  timeLeft = RUSH_TIME; sel = null; hint = null; idleFor = 0;
  state = 'idle'; hideAll(); $('hud').hidden = false;
  setPlaying(true);
  banner(m === 'rush' ? 'Rush: 90 seconds!' : LEVELS[li].kelp ? `Level ${li + 1}: cut the kelp free!` : LEVELS[li].ice ? `Level ${li + 1}: break the ice!` : `Level ${li + 1}: reach ${LEVELS[li].target.toLocaleString()}`);
  hud();
}
function hud() {
  const lv = mode === 'level' ? LEVELS[levelIdx] : null;
  $('h-level').textContent = lv ? `Lv ${levelIdx + 1}` : '⏱';
  $('h-score').textContent = board.score.toLocaleString();
  $('h-target').textContent = lv ? `/ ${lv.target.toLocaleString()}` : '';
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
  state = 'menu'; setPlaying(false); $('hud').hidden = true; sel = null; hint = null;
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
  const unlocked = Math.min(LEVELS.length - 1, st.findIndex(s => !s) < 0 ? st.length : st.findIndex(s => !s));
  $('level-grid').innerHTML = LEVELS.map((lv, i) => {
    const s = st[i] || 0, locked = i > unlocked;
    return `<button class="level" type="button" data-i="${i}" ${locked ? 'disabled' : ''}><b>${i + 1}</b><span>${lv.kelp ? '🌿 ' : ''}${lv.ice ? '❄ ' : ''}${lv.target.toLocaleString()}</span><em>★★★ ${Math.ceil(lv.target * 1.8).toLocaleString()}</em>${locked ? '<span class="lock">🔒</span>' : `<span class="st">${'★'.repeat(s)}<i>${'★'.repeat(3 - s)}</i></span>`}</button>`;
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
click('how-close', () => { localStorage.setItem('match-three.seenHow', '1'); openMenu(); });
click('pause', pause);
click('hint', () => { if (state === 'idle') { hint = board.findMove(); idleFor = 0; } });
click('resume', resume);
click('restart', () => start(mode, levelIdx));
click('quit', openMenu);
click('end-primary', () => {
  if (mode === 'level' && board.won && levelIdx < LEVELS.length - 1) start('level', levelIdx + 1);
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
  drag = { x: c.x, y: c.y, px: e.clientX, py: e.clientY, id: e.pointerId };
  cv.setPointerCapture(e.pointerId);
});
cv.addEventListener('pointermove', e => {
  if (!drag || drag.id !== e.pointerId) return;
  const dx = e.clientX - drag.px, dy = e.clientY - drag.py;
  if (Math.hypot(dx, dy) < C * 0.35) return;
  const d = drag; drag = null;
  if (Math.abs(dx) > Math.abs(dy)) trySwap(d.x, d.y, d.x + Math.sign(dx), d.y);
  else trySwap(d.x, d.y, d.x, d.y + Math.sign(dy));
});
cv.addEventListener('pointerup', e => {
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
    return;
  }
  if (playing && (k === ' ' || k === 'enter')) {
    e.preventDefault(); cursor.show = true;
    if (state !== 'idle') return;
    if (sel && sel.x === cursor.x && sel.y === cursor.y) sel = null;
    else { sel = { x: cursor.x, y: cursor.y }; sfx('select'); }
    return;
  }
  if (playing && k === 'h' && state === 'idle') { hint = board.findMove(); idleFor = 0; return; }
  if (k === 'escape' || k === 'p') {
    if (playing) { if (k === 'escape' && sel) { sel = null; return; } return pause(); }
    if (state === 'paused') return resume();
    if (k === 'escape' && !$('how').hidden) { localStorage.setItem('match-three.seenHow', '1'); return openMenu(); }
    if (k === 'escape' && (!$('end').hidden || !$('levels').hidden)) return openMenu();
  }
  if (!$('end').hidden && k === 'enter' && document.activeElement === document.body) { e.preventDefault(); $('end-primary').click(); }
});
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
addEventListener('blur', () => pause());

if (!localStorage.getItem('match-three.seenHow')) { openMenu(); show('how'); } else openMenu();
requestAnimationFrame(frame);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  addEventListener('load', () => navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {}));
}

(window as unknown as Record<string, unknown>).__match = {
  get board() { return board; },
  get state() { return state; },
  get layout() { return { bx, by, C }; },
  start, trySwap,
};
