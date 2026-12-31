// Match Three rules: swap neighbouring tiles to line up 3 or more of a kind.
// Longer lines and corners make special tiles; cleared tiles fall and new ones drop in.

export const N = 8;
export const KINDS = 6;
/** chest: heavy treasure. It never matches or blows up; clear what's under it and it sinks, and it's yours at the bottom row. */
export type Special = 'none' | 'row' | 'col' | 'bomb' | 'rainbow' | 'chest';
/** kelp: strands of seaweed tied round a tile (0-2). A wrapped tile can't be swapped; matching it cuts one strand and the tile stays. */
export interface Tile { kind: number; special: Special; id: number; kelp?: number }
export type Cell = Tile | null;
export interface Level { moves: number; target: number; ice?: string[]; kinds?: number; kelp?: string[]; chests?: string[]; collect?: [number, number][]; splash?: boolean }
/** Splashes: every SPLASH_AT tiles cleared fill one, and up to SPLASH_MAX can be saved. A splash bursts a 3x3 patch anywhere, and costs no move. */
export const SPLASH_AT = 45, SPLASH_MAX = 3;

// ice maps: '#' = ice under the tile. Rows top to bottom.
const ICE_A = ['........', '........', '..####..', '..####..', '..####..', '..####..', '........', '........'];
const ICE_B = ['##....##', '##....##', '........', '...##...', '...##...', '........', '##....##', '##....##'];
const ICE_C = ['........', '.######.', '.#....#.', '.#....#.', '.#....#.', '.#....#.', '.######.', '........'];
const ICE_D = ['########', '........', '########', '........', '........', '########', '........', '########'];
const ICE_E = ['#......#', '.#....#.', '..#..#..', '...##...', '...##...', '..#..#..', '.#....#.', '#......#'];
export const LEVELS: Level[] = [
  { moves: 20, target: 1200, kinds: 5 },
  { moves: 20, target: 2000, kinds: 5 },
  { moves: 28, target: 2600 },
  { moves: 22, target: 1800, ice: ICE_A },
  { moves: 29, target: 2600 },
  { moves: 31, target: 2400, ice: ICE_B },
  { moves: 32, target: 3000 },
  { moves: 28, target: 2800, ice: ICE_C },
  { moves: 28, target: 3400 },
  { moves: 30, target: 3200, ice: ICE_E },
  { moves: 30, target: 3800 },
  { moves: 32, target: 4200, ice: ICE_D },
];
// kelp maps: '1' or '2' strands on the tile dealt there
const KELP_A = ['........', '........', '........', '...11...', '...11...', '........', '........', '........'];
const KELP_B = ['........', '........', '.1....1.', '........', '........', '.1....1.', '........', '........'];
const KELP_C = ['........', '........', '..1111..', '........', '........', '..1111..', '........', '........'];
const KELP_D = ['........', '1......1', '........', '...22...', '...22...', '........', '1......1', '........'];
const KELP_E = ['........', '..1..1..', '........', '.1.22.1.', '........', '..1..1..', '........', '........'];
const KELP_F = ['........', '.2....2.', '........', '........', '........', '........', '.2....2.', '........'];
const ICE_F = ['........', '........', '........', '########', '########', '........', '........', '........'];
const ICE_G = ['#......#', '##....##', '.#....#.', '........', '........', '.#....#.', '##....##', '#......#'];
const ICE_H = ['...##...', '...##...', '...##...', '########', '########', '...##...', '...##...', '...##...'];
/** The second set, from level 13: kelp, then kelp with ice. */
LEVELS.push(
  { moves: 24, target: 1800, kelp: KELP_A },
  { moves: 26, target: 2000, kelp: KELP_B },
  { moves: 26, target: 2700, ice: ICE_F },
  { moves: 28, target: 2600, kelp: KELP_C },
  { moves: 30, target: 2900, kelp: KELP_A, ice: ICE_A },
  { moves: 34, target: 3800, ice: ICE_H },
  { moves: 28, target: 3700 },
  { moves: 32, target: 3000, kelp: KELP_E },
  { moves: 34, target: 3400, kelp: KELP_F },
  { moves: 34, target: 2600, kelp: KELP_D },
  { moves: 32, target: 3000, ice: ICE_G, kelp: KELP_B },
  { moves: 36, target: 3800, kelp: KELP_C, ice: ICE_B },
);
for (let i = 2; i < LEVELS.length; i++) LEVELS[i].splash = true;   // from level 3 to 24
// chest maps: 'c' = a chest dealt there
const CH = (...rows: string[]) => [...rows, ...Array(8 - rows.length).fill('........')];
/** Treasure dives (from index 24): no score target. Sink every chest and collect the tiles asked for: [kind, how many]. */
export const FIRST_DIVE = LEVELS.length;
LEVELS.push(
  { moves: 16, target: 0, kinds: 5, chests: CH('........', '........', '........', '...c....') },
  { moves: 18, target: 0, kinds: 5, collect: [[0, 15], [4, 15]] },
  { moves: 22, target: 0, kinds: 5, chests: CH('..c..c..') },
  { moves: 22, target: 0, kinds: 5, chests: CH('...c....'), collect: [[2, 18]] },
  { moves: 26, target: 0, kinds: 5, chests: CH('........', '...cc...') },
  { moves: 26, target: 0, collect: [[1, 18], [3, 18], [5, 18]] },
  { moves: 30, target: 0, kinds: 5, chests: CH('........', '..c..c..'), ice: ICE_F },
  { moves: 28, target: 0, kinds: 5, chests: CH('........', '.c....c.'), collect: [[0, 18]] },
  { moves: 30, target: 0, kinds: 5, chests: CH('..c..c..'), kelp: KELP_A },
  { moves: 34, target: 0, kinds: 5, chests: CH('........', '..cccc..') },
  { moves: 30, target: 0, collect: [[2, 20], [4, 20]], ice: ICE_A },
  { moves: 36, target: 0, kinds: 5, chests: CH('.c.cc.c.'), collect: [[3, 24]] },
);
const AHEAD = 3;   // how many unbeaten levels you can play ahead, so one hard level never stops you
/** May this level be played, given the stars so far? Dives open after level 2. */
export function isOpen(i: number, stars: ArrayLike<number>) {
  if (stars[i]) return true;
  const from = i < FIRST_DIVE ? 0 : FIRST_DIVE;
  if (from && !(stars[0] && stars[1])) return false;
  let unbeaten = 0; for (let k = from; k < i; k++) if (!stars[k]) unbeaten++;
  return unbeaten < AHEAD;
}
export const RUSH_TIME = 90;

export function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

export interface Step {
  cleared: { x: number; y: number; tile: Tile }[];
  made: { x: number; y: number; tile: Tile }[];       // specials created this step
  blasts: { x: number; y: number; special: Special }[]; // specials that went off
  falls: { id: number; fromY: number; x: number; y: number }[];
  spawns: { id: number; x: number; y: number; fromY: number }[];
  iceBroken: { x: number; y: number }[];
  kelpCut: { x: number; y: number }[];
  sunk: { x: number; y: number }[];                    // chests brought up from the bottom row
  points: number;
  chain: number;
}

export class Board {
  grid: Cell[][] = [];
  ice: boolean[][] = [];
  kinds: number;
  score = 0;
  movesLeft: number;
  moves = 0;
  chain = 0;
  shuffles = 0;
  got: number[] = Array(KINDS).fill(0);   // tiles of each kind cleared so far
  splashes = 0; charge = 0;   // splashes saved up, and tiles towards the next one
  private nextId = 1;
  private r: () => number;
  constructor(public level: Level | null, seed = Date.now()) {
    this.r = rng(seed);
    this.kinds = level?.kinds ?? KINDS;
    this.movesLeft = level?.moves ?? Infinity;
    for (let y = 0; y < N; y++) {
      this.grid.push([]); this.ice.push([]);
      for (let x = 0; x < N; x++) { this.grid[y].push(null); this.ice[y].push(level?.ice?.[y][x] === '#'); }
    }
    this.fillNoMatches();
    if (level?.kelp) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const n = Number(level.kelp[y][x]); if (n) this.grid[y][x]!.kelp = n; }
    if (level?.chests) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (level.chests[y][x] === 'c') this.grid[y][x] = { kind: -1, special: 'chest', id: this.nextId++ };
    if ((level?.kelp || level?.chests) && !this.findMove()) this.shuffle();
  }
  get kelpLeft() { let n = 0; for (const row of this.grid) for (const t of row) n += t?.kelp ?? 0; return n; }
  get chestsLeft() { let n = 0; for (const row of this.grid) for (const t of row) if (t?.special === 'chest') n++; return n; }
  /** How many of a kind are still wanted. */
  wanted(kind: number) { const c = this.level?.collect?.find(([k]) => k === kind); return c ? Math.max(0, c[1] - this.got[kind]) : 0; }
  get collectLeft() { let n = 0; for (const [k] of this.level?.collect ?? []) n += this.wanted(k); return n; }
  get hasKelp() { return !!this.level?.kelp; }
  get iceLeft() { let n = 0; for (const row of this.ice) for (const c of row) if (c) n++; return n; }
  get hasIce() { return !!this.level?.ice; }
  /** A level is won when the score target is met, all ice and kelp is gone, every chest is up and every tile is collected. */
  get won() { return !!this.level && this.score >= this.level.target && this.iceLeft === 0 && this.kelpLeft === 0 && this.chestsLeft === 0 && this.collectLeft === 0; }
  stars() {
    if (!this.level || !this.won) return 0;
    const left = this.movesLeft / this.level.moves; return left >= 0.3 ? 3 : left >= 0.12 ? 2 : 1;   // finish with moves to spare
  }
  private newTile(kind?: number): Tile { return { kind: kind ?? Math.floor(this.r() * this.kinds), special: 'none', id: this.nextId++ }; }
  private fillNoMatches() {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      if (this.grid[y][x]) continue;   // a chest that stays put when the board is dealt again
      let k: number;
      do { k = Math.floor(this.r() * this.kinds); }
      while ((x >= 2 && this.grid[y][x - 1]!.kind === k && this.grid[y][x - 2]!.kind === k) || (y >= 2 && this.grid[y - 1][x]!.kind === k && this.grid[y - 2][x]!.kind === k));
      this.grid[y][x] = this.newTile(k);
    }
    if (!this.findMove()) this.shuffle();
  }
  at(x: number, y: number) { return x >= 0 && y >= 0 && x < N && y < N ? this.grid[y][x] : null; }

  /** All runs of 3+ of the same kind (rainbow tiles never match by kind). */
  runs() {
    const out: { cells: [number, number][]; dir: 'h' | 'v' }[] = [];
    for (let y = 0; y < N; y++) {
      let x = 0;
      while (x < N) {
        const t = this.grid[y][x]; let e = x + 1;
        if (t && t.kind >= 0 && t.special !== 'rainbow') while (e < N && this.grid[y][e] && this.grid[y][e]!.special !== 'rainbow' && this.grid[y][e]!.kind === t.kind) e++;
        if (t && t.special !== 'rainbow' && e - x >= 3) out.push({ cells: Array.from({ length: e - x }, (_, i) => [x + i, y] as [number, number]), dir: 'h' });
        x = e;
      }
    }
    for (let x = 0; x < N; x++) {
      let y = 0;
      while (y < N) {
        const t = this.grid[y][x]; let e = y + 1;
        if (t && t.kind >= 0 && t.special !== 'rainbow') while (e < N && this.grid[e][x] && this.grid[e][x]!.special !== 'rainbow' && this.grid[e][x]!.kind === t.kind) e++;
        if (t && t.special !== 'rainbow' && e - y >= 3) out.push({ cells: Array.from({ length: e - y }, (_, i) => [x, y + i] as [number, number]), dir: 'v' });
        y = e;
      }
    }
    return out;
  }
  private wouldMatch(x1: number, y1: number, x2: number, y2: number) {
    const a = this.grid[y1][x1], b = this.grid[y2][x2];
    if (!a || !b || a.kelp || b.kelp) return false;
    const chest = a.special === 'chest' || b.special === 'chest';
    if (!chest && (a.special === 'rainbow' || b.special === 'rainbow')) return true;
    if (!chest && a.special !== 'none' && b.special !== 'none') return true;
    this.grid[y1][x1] = b; this.grid[y2][x2] = a;
    const ok = this.runs().length > 0;
    this.grid[y1][x1] = a; this.grid[y2][x2] = b;
    return ok;
  }
  /** What a swap does for the goals straight away, for the hint; null if it wouldn't match. */
  worth(x1: number, y1: number, x2: number, y2: number): number | null {
    if (x2 >= N || y2 >= N || !this.wouldMatch(x1, y1, x2, y2)) return null;
    const a = this.grid[y1][x1]!, b = this.grid[y2][x2]!;
    if (a.special === 'rainbow' || b.special === 'rainbow') return 60;
    if (a.special !== 'none' && b.special !== 'none' && a.kind >= 0 && b.kind >= 0) return 60;
    this.grid[y1][x1] = b; this.grid[y2][x2] = a;
    let v = 0; const seen = new Set<string>();
    for (const r of this.runs()) {
      v += r.cells.length >= 5 ? 50 : r.cells.length === 4 ? 20 : 0;
      for (const [x, y] of r.cells) {
        if (seen.has(`${x},${y}`)) { v += 25; continue; }   // a corner: that makes a bomb
        seen.add(`${x},${y}`);
        const t = this.grid[y][x]!;
        v += 1 + (this.ice[y][x] ? 12 : 0) + (t.kelp ? 15 : 0) + (this.wanted(t.kind) ? 10 : 0) + (t.special !== 'none' ? 25 : 0);
        for (let k = 0; k < y; k++) if (this.grid[k][x]?.special === 'chest') v += 15;   // makes room under a chest
      }
    }
    this.grid[y1][x1] = a; this.grid[y2][x2] = b;
    return v;
  }
  /** A swap that would make a match, or null. */
  findMove(): [number, number, number, number] | null {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      if (x + 1 < N && this.wouldMatch(x, y, x + 1, y)) return [x, y, x + 1, y];
      if (y + 1 < N && this.wouldMatch(x, y, x, y + 1)) return [x, y, x, y + 1];
    }
    return null;
  }
  shuffle() {
    this.shuffles++;
    const tiles = this.grid.flat().filter(t => t && t.special !== 'chest') as Tile[];
    for (let tries = 0; tries < 200; tries++) {
      for (let i = tiles.length - 1; i > 0; i--) { const j = Math.floor(this.r() * (i + 1)); [tiles[i], tiles[j]] = [tiles[j], tiles[i]]; }
      let k = 0;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (this.grid[y][x]?.special !== 'chest') this.grid[y][x] = tiles[k++];
      if (this.runs().length === 0 && this.findMove()) return;
    }
    // give up on keeping these tiles: deal a fresh board
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (this.grid[y][x]?.special !== 'chest') this.grid[y][x] = null;
    this.fillNoMatches();
  }

  // ---- a move ----
  private pending: { swap?: [number, number, number, number]; forced?: Set<string>; rainbowKind?: number; rainbowAt?: [number, number]; splash?: boolean } | null = null;
  /** Try to swap two neighbours. Returns false (and changes nothing) if it wouldn't match. */
  swap(x1: number, y1: number, x2: number, y2: number) {
    if (Math.abs(x1 - x2) + Math.abs(y1 - y2) !== 1 || this.movesLeft <= 0) return false;
    if (!this.wouldMatch(x1, y1, x2, y2)) return false;
    const a = this.grid[y1][x1]!, b = this.grid[y2][x2]!;
    this.grid[y1][x1] = b; this.grid[y2][x2] = a;
    this.moves++; this.movesLeft--; this.chain = 0;
    this.pending = { swap: [x1, y1, x2, y2] };
    // rainbow swaps: clear every tile of the other tile's kind (two rainbows clear the board)
    const forced = new Set<string>();
    const chest = a.special === 'chest' || b.special === 'chest';
    if (!chest && (a.special === 'rainbow' || b.special === 'rainbow')) {
      const rb = a.special === 'rainbow' ? [x2, y2] : [x1, y1];
      const other = a.special === 'rainbow' ? b : a;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const t = this.grid[y][x]!;
        if (other.special === 'rainbow' || t.kind === other.kind) forced.add(`${x},${y}`);
      }
      forced.add(`${rb[0]},${rb[1]}`);
      // a rainbow swapped with a special turns that kind into the special as they go off
      if (other.special === 'row' || other.special === 'col' || other.special === 'bomb')
        for (const key of forced) { const [x, y] = key.split(',').map(Number); const t = this.grid[y][x]!; if (t.kind === other.kind && t.special === 'none') t.special = this.r() < 0.5 ? 'row' : 'col'; }
      this.pending.forced = forced;
    } else if (!chest && a.special !== 'none' && b.special !== 'none') {
      forced.add(`${x1},${y1}`); forced.add(`${x2},${y2}`);
      this.pending.forced = forced;
    }
    return true;
  }
  /** The cells a splash at x, y would burst. */
  splashCells(x: number, y: number) { const out: [number, number][] = []; for (let yy = y - 1; yy <= y + 1; yy++) for (let xx = x - 1; xx <= x + 1; xx++) if (this.at(xx, yy)) out.push([xx, yy]); return out; }
  /** Burst a 3x3 patch: breaks ice, cuts a strand of kelp and sets off special tiles, but costs no move. */
  splash(x: number, y: number) {
    if (!this.splashes || !this.at(x, y)) return false;
    this.splashes--; this.chain = 0;
    this.pending = { forced: new Set(this.splashCells(x, y).map(c => c.join())), splash: true };
    return true;
  }
  /** Resolve one round of clearing + falling. Returns null once the board is settled. */
  step(): Step | null {
    const runs = this.runs();
    const forced = this.pending?.forced;
    const sunk = this.grid[N - 1].flatMap((t, x) => t?.special === 'chest' ? [x] : []);
    if (!runs.length && !forced?.size && !sunk.length) { this.pending = null; if (!this.findMove()) this.shuffle(); return null; }
    this.chain++;
    const st: Step = { cleared: [], made: [], blasts: [], falls: [], spawns: [], iceBroken: [], kelpCut: [], sunk: [], points: 0, chain: this.chain };
    const clear = new Set<string>(forced ?? []);
    const key = (x: number, y: number) => `${x},${y}`;
    // specials made by long runs and corners
    const make: { x: number; y: number; special: Special; kind: number }[] = [];
    const counted = new Set<number>();
    const swapCells = this.pending?.swap ? [[this.pending.swap[0], this.pending.swap[1]], [this.pending.swap[2], this.pending.swap[3]]] : [];
    runs.forEach((r, i) => {
      for (const [x, y] of r.cells) clear.add(key(x, y));
      if (counted.has(i)) return;
      // corner: a horizontal and a vertical run sharing a cell
      const crossIdx = runs.findIndex((o, j) => j !== i && !counted.has(j) && o.dir !== r.dir && o.cells.some(([ox, oy]) => r.cells.some(([x, y]) => x === ox && y === oy)));
      const kind = this.grid[r.cells[0][1]][r.cells[0][0]]!.kind;
      const pick = (cells: [number, number][]) => {
        const s = swapCells.find(([sx, sy]) => cells.some(([x, y]) => x === sx && y === sy));
        if (s) return [s[0], s[1]];
        const free = cells.filter(([x, y]) => !this.grid[y][x]?.kelp);   // never put a new special on a wrapped tile
        return free.length ? free[Math.floor(free.length / 2)] : cells[Math.floor(cells.length / 2)];
      };
      if (r.cells.length >= 5) { const [x, y] = pick(r.cells); make.push({ x, y, special: 'rainbow', kind }); counted.add(i); }
      else if (crossIdx >= 0) {
        const o = runs[crossIdx];
        const shared = r.cells.find(([x, y]) => o.cells.some(([ox, oy]) => ox === x && oy === y))!;
        const wrapped = !!this.grid[shared[1]][shared[0]]?.kelp;
        if (o.cells.length >= 5) { const [x, y] = pick(o.cells); make.push({ x, y, special: 'rainbow', kind }); }
        else if (!wrapped) make.push({ x: shared[0], y: shared[1], special: 'bomb', kind });
        counted.add(i); counted.add(crossIdx);
      } else if (r.cells.length === 4) { const [x, y] = pick(r.cells); make.push({ x, y, special: r.dir === 'h' ? 'col' : 'row', kind }); counted.add(i); }
    });
    // set off specials caught in the clear (and any they catch in turn)
    const queue = [...clear];
    const blasted = new Set<string>();
    while (queue.length) {
      const k = queue.pop()!;
      const [x, y] = k.split(',').map(Number);
      const t = this.grid[y][x];
      if (!t || t.special === 'none' || t.special === 'chest' || blasted.has(k)) continue;
      if (t.special === 'rainbow' && (!forced?.has(k) || this.pending?.splash)) {
        // a rainbow caught in a blast clears the most common kind
        const counts = Array(this.kinds).fill(0); for (const row of this.grid) for (const c of row) if (c && c.kind >= 0 && c.special !== 'rainbow') counts[c.kind]++;
        const kind = counts.indexOf(Math.max(...counts));
        blasted.add(k); st.blasts.push({ x, y, special: t.special });
        for (let yy = 0; yy < N; yy++) for (let xx = 0; xx < N; xx++) if (this.grid[yy][xx]?.kind === kind) { const kk = key(xx, yy); if (!clear.has(kk)) { clear.add(kk); queue.push(kk); } }
        continue;
      }
      if (t.special === 'rainbow') { blasted.add(k); st.blasts.push({ x, y, special: t.special }); continue; }
      blasted.add(k); st.blasts.push({ x, y, special: t.special });
      const hit: [number, number][] = [];
      if (t.special === 'row') for (let i = 0; i < N; i++) hit.push([i, y]);
      if (t.special === 'col') for (let i = 0; i < N; i++) hit.push([x, i]);
      if (t.special === 'bomb') for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) hit.push([x + dx, y + dy]);
      for (const [hx, hy] of hit) {
        if (hx < 0 || hy < 0 || hx >= N || hy >= N) continue;
        const kk = key(hx, hy); if (!clear.has(kk)) { clear.add(kk); queue.push(kk); }
      }
    }
    // clear
    for (const k of clear) {
      const [x, y] = k.split(',').map(Number);
      const t = this.grid[y][x]; if (!t || t.special === 'chest') continue;   // blasts don't hurt chests
      if (t.kelp) { t.kelp--; st.kelpCut.push({ x, y }); continue; }   // the strand is cut; the tile stays
      st.cleared.push({ x, y, tile: t });
      if (t.special !== 'rainbow') this.got[t.kind]++;
      this.grid[y][x] = null;
      if (this.ice[y][x]) { this.ice[y][x] = false; st.iceBroken.push({ x, y }); }
    }
    for (const x of sunk) { this.grid[N - 1][x] = null; st.sunk.push({ x, y: N - 1 }); if (this.ice[N - 1][x]) { this.ice[N - 1][x] = false; st.iceBroken.push({ x, y: N - 1 }); } }
    for (const m of make) {
      const t = this.newTile(m.kind); t.special = m.special;
      this.grid[m.y][m.x] = t; st.made.push({ x: m.x, y: m.y, tile: t });
    }
    st.points = (st.cleared.length * 10 + st.made.length * 50 + st.iceBroken.length * 20 + st.kelpCut.length * 30 + st.sunk.length * 200) * Math.min(this.chain, 6);
    this.score += st.points;
    if (this.level?.splash) {
      this.charge += st.cleared.length;
      while (this.charge >= SPLASH_AT && this.splashes < SPLASH_MAX) { this.charge -= SPLASH_AT; this.splashes++; }
      if (this.splashes >= SPLASH_MAX) this.charge = 0;
    }
    // gravity and refill
    for (let x = 0; x < N; x++) {
      let w = N - 1;
      for (let y = N - 1; y >= 0; y--) {
        const t = this.grid[y][x];
        if (t) { if (w !== y) { this.grid[w][x] = t; this.grid[y][x] = null; st.falls.push({ id: t.id, fromY: y, x, y: w }); } w--; }
      }
      const missing = w + 1;
      for (let y = w; y >= 0; y--) { const t = this.newTile(); this.grid[y][x] = t; st.spawns.push({ id: t.id, x, y, fromY: y - missing }); }
    }
    this.pending = null;
    return st;
  }
  /** Resolve everything at once (tests and bots). */
  settle() { const steps: Step[] = []; let s; while ((s = this.step())) steps.push(s); return steps; }
}
