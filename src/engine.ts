// Match Three rules: swap neighbouring tiles to line up 3 or more of a kind.
// Longer lines and corners make special tiles; cleared tiles fall and new ones drop in.

export const N = 8;
export const KINDS = 6;
export type Special = 'none' | 'row' | 'col' | 'bomb' | 'rainbow';
/** kelp: strands of seaweed tied round a tile (0-2). A wrapped tile can't be swapped; matching it cuts one strand and the tile stays. */
export interface Tile { kind: number; special: Special; id: number; kelp?: number }
export type Cell = Tile | null;
export interface Level { moves: number; target: number; ice?: string[]; kinds?: number; kelp?: string[] }

// ice maps: '#' = ice under the tile. Rows top to bottom.
const ICE_A = ['........', '........', '..####..', '..####..', '..####..', '..####..', '........', '........'];
const ICE_B = ['##....##', '##....##', '........', '...##...', '...##...', '........', '##....##', '##....##'];
const ICE_C = ['........', '.######.', '.#....#.', '.#....#.', '.#....#.', '.#....#.', '.######.', '........'];
const ICE_D = ['########', '........', '########', '........', '........', '########', '........', '########'];
const ICE_E = ['#......#', '.#....#.', '..#..#..', '...##...', '...##...', '..#..#..', '.#....#.', '#......#'];
export const LEVELS: Level[] = [
  { moves: 20, target: 1200, kinds: 5 },
  { moves: 20, target: 2000, kinds: 5 },
  { moves: 22, target: 2600 },
  { moves: 22, target: 1800, ice: ICE_A },
  { moves: 24, target: 2600 },
  { moves: 26, target: 2400, ice: ICE_B },
  { moves: 26, target: 3000 },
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
    if (level?.kelp && !this.findMove()) this.shuffle();
  }
  get kelpLeft() { let n = 0; for (const row of this.grid) for (const t of row) n += t?.kelp ?? 0; return n; }
  get hasKelp() { return !!this.level?.kelp; }
  get iceLeft() { let n = 0; for (const row of this.ice) for (const c of row) if (c) n++; return n; }
  get hasIce() { return !!this.level?.ice; }
  /** A level is won when the score target is met and all ice is broken. */
  get won() { return !!this.level && this.score >= this.level.target && this.iceLeft === 0 && this.kelpLeft === 0; }
  stars() {
    if (!this.level || !this.won) return 0;
    const extra = this.score / this.level.target;
    return extra >= 1.8 ? 3 : extra >= 1.35 ? 2 : 1;
  }
  private newTile(kind?: number): Tile { return { kind: kind ?? Math.floor(this.r() * this.kinds), special: 'none', id: this.nextId++ }; }
  private fillNoMatches() {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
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
        if (t && t.special !== 'rainbow') while (e < N && this.grid[y][e] && this.grid[y][e]!.special !== 'rainbow' && this.grid[y][e]!.kind === t.kind) e++;
        if (t && t.special !== 'rainbow' && e - x >= 3) out.push({ cells: Array.from({ length: e - x }, (_, i) => [x + i, y] as [number, number]), dir: 'h' });
        x = e;
      }
    }
    for (let x = 0; x < N; x++) {
      let y = 0;
      while (y < N) {
        const t = this.grid[y][x]; let e = y + 1;
        if (t && t.special !== 'rainbow') while (e < N && this.grid[e][x] && this.grid[e][x]!.special !== 'rainbow' && this.grid[e][x]!.kind === t.kind) e++;
        if (t && t.special !== 'rainbow' && e - y >= 3) out.push({ cells: Array.from({ length: e - y }, (_, i) => [x, y + i] as [number, number]), dir: 'v' });
        y = e;
      }
    }
    return out;
  }
  private wouldMatch(x1: number, y1: number, x2: number, y2: number) {
    const a = this.grid[y1][x1], b = this.grid[y2][x2];
    if (!a || !b || a.kelp || b.kelp) return false;
    if (a.special === 'rainbow' || b.special === 'rainbow') return true;
    if (a.special !== 'none' && b.special !== 'none') return true;
    this.grid[y1][x1] = b; this.grid[y2][x2] = a;
    const ok = this.runs().length > 0;
    this.grid[y1][x1] = a; this.grid[y2][x2] = b;
    return ok;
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
    const tiles = this.grid.flat().filter(Boolean) as Tile[];
    for (let tries = 0; tries < 200; tries++) {
      for (let i = tiles.length - 1; i > 0; i--) { const j = Math.floor(this.r() * (i + 1)); [tiles[i], tiles[j]] = [tiles[j], tiles[i]]; }
      let k = 0;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) this.grid[y][x] = tiles[k++];
      if (this.runs().length === 0 && this.findMove()) return;
    }
    // give up on keeping these tiles: deal a fresh board
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) this.grid[y][x] = null;
    this.fillNoMatches();
  }

  // ---- a move ----
  private pending: { swap?: [number, number, number, number]; forced?: Set<string>; rainbowKind?: number; rainbowAt?: [number, number]; bothSpecial?: boolean } | null = null;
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
    if (a.special === 'rainbow' || b.special === 'rainbow') {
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
    } else if (a.special !== 'none' && b.special !== 'none') {
      forced.add(`${x1},${y1}`); forced.add(`${x2},${y2}`);
      this.pending.forced = forced;
    }
    return true;
  }
  /** Resolve one round of clearing + falling. Returns null once the board is settled. */
  step(): Step | null {
    const runs = this.runs();
    const forced = this.pending?.forced;
    if (!runs.length && !forced?.size) { this.pending = null; if (!this.findMove()) this.shuffle(); return null; }
    this.chain++;
    const st: Step = { cleared: [], made: [], blasts: [], falls: [], spawns: [], iceBroken: [], kelpCut: [], points: 0, chain: this.chain };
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
      if (!t || t.special === 'none' || blasted.has(k)) continue;
      if (t.special === 'rainbow' && !forced?.has(k)) {
        // a rainbow caught in a blast clears the most common kind
        const counts = Array(this.kinds).fill(0); for (const row of this.grid) for (const c of row) if (c && c.special !== 'rainbow') counts[c.kind]++;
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
      const t = this.grid[y][x]; if (!t) continue;
      if (t.kelp) { t.kelp--; st.kelpCut.push({ x, y }); continue; }   // the strand is cut; the tile stays
      st.cleared.push({ x, y, tile: t });
      this.grid[y][x] = null;
      if (this.ice[y][x]) { this.ice[y][x] = false; st.iceBroken.push({ x, y }); }
    }
    for (const m of make) {
      const t = this.newTile(m.kind); t.special = m.special;
      this.grid[m.y][m.x] = t; st.made.push({ x: m.x, y: m.y, tile: t });
    }
    st.points = (st.cleared.length * 10 + st.made.length * 50 + st.iceBroken.length * 20 + st.kelpCut.length * 30) * Math.min(this.chain, 6);
    this.score += st.points;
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
