import { Board, N } from '../src/engine';
/** How far down the chests are in all; a chest already up counts as the full depth. */
function depth(b: Board) { let d = 0, n = 0; b.grid.forEach((row, y) => row.forEach(t => { if (t?.special === 'chest') { d += y; n++; } })); const all = (b.level?.chests ?? []).join('').split('c').length - 1; return d + (all - n) * N; }
/** A greedy player: tries every swap on a copy and keeps the one that scores most, counting ice and kelp. */
export function greedyMove(b: Board): [number, number, number, number] | null {
  let pick: [number, number, number, number] | null = null, top = -1;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) for (const [dx, dy] of [[1, 0], [0, 1]]) {
    if (x + dx >= N || y + dy >= N) continue;
    const c = Object.assign(Object.create(Board.prototype), structuredClone({ ...b, r: undefined })) as Board;
    (c as unknown as { r: () => number }).r = () => 0.5;
    const ice = c.iceLeft, kelp = c.kelpLeft, want = c.collectLeft, deep = depth(c);
    if (!c.swap(x, y, x + dx, y + dy)) continue;
    const s0 = c.score; c.step();
    const v = c.score - s0 + (ice - c.iceLeft) * 60 + (kelp - c.kelpLeft) * 90 + (want - c.collectLeft) * 40 + (depth(c) - deep) * 80;
    if (v > top) { top = v; pick = [x, y, x + dx, y + dy]; }
  }
  return pick;
}
export function play(b: Board) { while (b.movesLeft > 0 && !b.won) { const m = greedyMove(b); if (!m) break; b.swap(...m); b.settle(); } return b; }
