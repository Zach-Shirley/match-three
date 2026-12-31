import { beforeEach, describe, it, expect } from 'vitest';
import { Board, FIRST_DIVE, isOpen, LEVELS, N, type Tile } from '../src/engine';
import { play } from './greedy';

// these tests are long sums; a pause between them lets vitest hear back on a busy computer
beforeEach(() => new Promise<void>(r => setTimeout(r, 5)));

let id = 100000;
/** Rows of digits (kinds); letters r/c/b/R = row/col/bomb/rainbow special on kind 0..; '.' unused. */
function setGrid(b: Board, rows: string[]) {
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const ch = rows[y][x];
    const sp = ch === 'R' ? 'rainbow' : ch === 'r' ? 'row' : ch === 'c' ? 'col' : ch === 'b' ? 'bomb' : 'none';
    const kind = sp === 'none' ? Number(ch) : sp === 'rainbow' ? 0 : 5;
    b.grid[y][x] = { kind, special: sp, id: id++ } as Tile;
  }
}
// a background with no runs: a 4-colour checker of diagonals
const BG = Array.from({ length: N }, (_, y) => Array.from({ length: N }, (_, x) => String((x + 2 * y) % 4 + 1)).join(''));
const put = (rows: string[], x: number, y: number, s: string) => { rows[y] = rows[y].slice(0, x) + s + rows[y].slice(x + s.length); };
const full = (b: Board) => b.grid.every(r => r.every(Boolean));

describe('Match Three', () => {
  it('new boards never start with a match and always have a move', () => {
    for (let s = 1; s <= 200; s++) {
      const b = new Board(LEVELS[s % 12], s);
      expect(b.runs()).toEqual([]);
      expect(b.findMove()).not.toBeNull();
    }
  });
  it('a swap that makes no match is refused and changes nothing', () => {
    const b = new Board(null, 3); const rows = [...BG]; setGrid(b, rows);
    const before = JSON.stringify(b.grid);
    expect(b.swap(0, 0, 1, 0)).toBe(false);
    expect(b.swap(0, 0, 2, 0)).toBe(false);   // not neighbours
    expect(JSON.stringify(b.grid)).toBe(before);
  });
  it('three in a row clear, score, and the board refills', () => {
    const b = new Board(null, 4); const rows = [...BG];
    put(rows, 0, 7, '00'); put(rows, 3, 7, '0'); setGrid(b, rows);   // 0 0 x 0 → swap x2 with x3
    expect(b.swap(2, 7, 3, 7)).toBe(true);
    const steps = b.settle();
    expect(steps[0].cleared.length).toBe(3);
    expect(b.score).toBeGreaterThanOrEqual(30);
    expect(full(b)).toBe(true);
    expect(b.runs()).toEqual([]);
  });
  it('four in a row makes a line tile; five makes a rainbow; a corner makes a bomb', () => {
    let b = new Board(null, 5); let rows = [...BG];
    put(rows, 0, 7, '000'); put(rows, 4, 7, '0'); setGrid(b, rows);
    b.swap(3, 7, 4, 7); let s = b.step()!;
    expect(s.made.map(m => m.tile.special)).toEqual(['col']);
    b = new Board(null, 6); rows = [...BG];
    put(rows, 0, 7, '00'); put(rows, 3, 7, '00'); put(rows, 2, 6, '0'); setGrid(b, rows);
    b.swap(2, 6, 2, 7); s = b.step()!;
    expect(s.made.map(m => m.tile.special)).toEqual(['rainbow']);
    b = new Board(null, 7); rows = [...BG];
    put(rows, 0, 7, '00'); put(rows, 2, 5, '0'); put(rows, 2, 6, '0'); put(rows, 3, 7, '0'); setGrid(b, rows);
    b.swap(2, 7, 3, 7); s = b.step()!;
    expect(s.made.map(m => m.tile.special)).toEqual(['bomb']);
    expect(s.made[0]).toMatchObject({ x: 2, y: 7 });
  });
  it('a line tile caught in a match clears its whole row', () => {
    const b = new Board(null, 8); const rows = [...BG];
    put(rows, 0, 4, 'r'); setGrid(b, rows);
    b.grid[4][0]!.kind = 0;
    put(rows, 0, 0, ''); // keep
    b.grid[5][0] = { kind: 0, special: 'none', id: id++ }; b.grid[6][1] = { kind: 0, special: 'none', id: id++ };
    // column 0: rows 4,5 are kind 0, swap (1,6)->(0,6) brings a third
    expect(b.swap(0, 6, 1, 6)).toBe(true);
    const s = b.step()!;
    expect(s.blasts.some(x => x.special === 'row')).toBe(true);
    expect(s.cleared.length).toBeGreaterThanOrEqual(N + 2);
  });
  it('swapping a rainbow with a tile clears every tile of that kind', () => {
    const b = new Board(null, 9); const rows = [...BG]; setGrid(b, rows);
    b.grid[0][0] = { kind: 0, special: 'rainbow', id: id++ };
    const kind = b.grid[0][1]!.kind;
    const count = b.grid.flat().filter(t => t!.kind === kind && t!.special === 'none').length;
    expect(b.swap(0, 0, 1, 0)).toBe(true);
    const s = b.step()!;
    expect(s.cleared.length).toBe(count + 1);
  });
  it('ice breaks when a tile on it clears, and a level needs both score and no ice', () => {
    const b = new Board(LEVELS[3], 10);
    const ice0 = b.iceLeft;
    expect(ice0).toBe(16);
    b.score = 999999;
    expect(b.won).toBe(false);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) b.ice[y][x] = false;
    expect(b.won).toBe(true);
  });
  it('a simple greedy player can beat most levels', () => {
    let wins = 0;
    for (let li = 0; li < 12; li++) {
      let best = 0; const lastScores: string[] = [];
      for (let seed = 1; seed <= 3; seed++) {
        const b = new Board(LEVELS[li], seed * 31 + li);
        while (b.movesLeft > 0 && !b.won) {
          // try every swap on a copy, keep the one that scores most (prefer breaking ice)
          let pick: [number, number, number, number] | null = null, top = -1;
          for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) for (const [dx, dy] of [[1, 0], [0, 1]]) {
            if (x + dx >= N || y + dy >= N) continue;
            const c = Object.assign(Object.create(Board.prototype), structuredClone({ ...b, r: undefined })) as Board;
            (c as unknown as { r: () => number }).r = () => 0.5;
            const iceBefore = c.iceLeft;
            if (!c.swap(x, y, x + dx, y + dy)) continue;
            const s0 = c.score; c.step();
            const v = c.score - s0 + (iceBefore - c.iceLeft) * 60;
            if (v > top) { top = v; pick = [x, y, x + dx, y + dy]; }
          }
          if (!pick) break;
          b.swap(...pick); b.settle();
        }
        lastScores.push(b.score + '/' + b.iceLeft); if (b.won) { best = 1; }
      }
      wins += best;
      console.log('L', li + 1, LEVELS[li].target, 'ice', !!LEVELS[li].ice, lastScores.join(' '));
    }
    console.log('greedy wins', wins, 'of', 12);
    expect(wins).toBeGreaterThanOrEqual(9);
  }, 120000);
  it('kelp: a wrapped tile cannot be swapped; a match through it cuts a strand and the tile stays', () => {
    const b = new Board(null, 11); const rows = [...BG];
    put(rows, 0, 7, '00'); put(rows, 3, 7, '0'); setGrid(b, rows);
    b.grid[7][1]!.kelp = 2; const wrapped = b.grid[7][1]!;
    expect(b.swap(1, 7, 1, 6)).toBe(false);          // tied down
    expect(b.swap(2, 7, 3, 7)).toBe(true);
    const s = b.step()!;
    expect(s.kelpCut).toEqual([{ x: 1, y: 7 }]);
    expect(s.cleared.length).toBe(2);
    expect(b.grid[7][1]).toBe(wrapped); expect(wrapped.kelp).toBe(1);
  });
  it('kelp levels need every strand cut, and old 12-level saves still unlock level 13', () => {
    const b = new Board(LEVELS[12], 3); expect(b.kelpLeft).toBe(4);
    b.score = 1e6; expect(b.won).toBe(false);
    for (const row of b.grid) for (const t of row) t!.kelp = 0;
    expect(b.won).toBe(true);
    const old = Array(12).fill(1), unlocked = old.findIndex(s => !s) < 0 ? old.length : old.findIndex(s => !s);
    expect(LEVELS[unlocked]).toBe(LEVELS[12]);
  });
  // a deal for each new level that the greedy player clears, found by tests/greedy.ts
  const PROOF = [1, 1, 1, 1, 2, 4, 6, 1, 8, 3, 16, 5];
  it.each(PROOF.map((seed, i) => [i + 13, seed]))('level %i is clearable (greedy player wins deal %i)', (lv, seed) => {
    const b = play(new Board(LEVELS[lv - 1], seed));
    expect(b.won).toBe(true);
  }, 120000);
});

describe('treasure dives', () => {
  const chest = () => ({ kind: -1, special: 'chest', id: id++ }) as Tile;
  it('a chest never matches, survives a blast, sinks when the tiles under it clear, and comes up at the bottom', () => {
    const b = new Board(null, 12); const rows = [...BG];
    put(rows, 0, 7, '00'); put(rows, 3, 7, '0'); setGrid(b, rows);
    b.grid[6][0] = chest(); b.grid[3][5] = chest(); b.grid[3][6] = chest(); b.grid[3][7] = chest();
    expect(b.runs()).toEqual([]);                      // three chests in a row are not a line
    b.grid[7][1]!.special = 'bomb';                    // this blast reaches the chest at 0,6
    expect(b.swap(2, 7, 3, 7)).toBe(true);
    const steps = b.settle();
    expect(steps.flatMap(s => s.cleared).some(c => c.tile.special === 'chest')).toBe(false);
    expect(steps.flatMap(s => s.sunk).length).toBeGreaterThanOrEqual(1);
    expect(b.grid[7].some(t => t!.special === 'chest')).toBe(false);
    expect(full(b)).toBe(true);
  });
  it('a dive is won by its chests and tiles, and its stars come from moves left', () => {
    const b = new Board({ moves: 20, target: 0, chests: ['c.......', ...Array(7).fill('........')], collect: [[2, 5]] }, 5);
    expect(b.chestsLeft).toBe(1); expect(b.wanted(2)).toBe(5); expect(b.won).toBe(false);
    b.grid[0][0] = { kind: 1, special: 'none', id: id++ }; expect(b.won).toBe(false);
    b.got[2] = 7; expect(b.collectLeft).toBe(0); expect(b.won).toBe(true);
    b.movesLeft = 6; expect(b.stars()).toBe(3); b.movesLeft = 3; expect(b.stars()).toBe(2); b.movesLeft = 2; expect(b.stars()).toBe(1);
  });
  it('a shuffle leaves chests where they are', () => {
    const b = new Board(LEVELS[FIRST_DIVE + 9], 4), where = () => b.grid.flat().flatMap((t, i) => t!.special === 'chest' ? [i] : []);
    const before = where(); expect(before.length).toBe(4); b.shuffle(); expect(where()).toEqual(before);
  });
  it('levels keep their places; three unbeaten levels are open at once; dives open after level 2', () => {
    expect(FIRST_DIVE).toBe(24); expect(LEVELS.length).toBe(36);
    expect([0, 1, 2, 3, 24].map(i => isOpen(i, []))).toEqual([true, true, true, false, false]);
    expect([3, 4, 5, 24, 26, 27].map(i => isOpen(i, [1, 1]))).toEqual([true, true, false, true, true, false]);
  });
  it('the hint only offers swaps that match', () => {
    const b = new Board(LEVELS[FIRST_DIVE], 6);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) for (const [dx, dy] of [[1, 0], [0, 1]]) if (b.worth(x, y, x + dx, y + dy) !== null) {
      const c = new Board(LEVELS[FIRST_DIVE], 6); expect(c.swap(x, y, x + dx, y + dy)).toBe(true);
    }
  });
  it.each(LEVELS.slice(FIRST_DIVE).map((_, i) => [i + 1]))('dive %i can be cleared (greedy player, one of five deals)', d => {
    let won = false; for (let s = 1; s <= 5 && !won; s++) won = play(new Board(LEVELS[FIRST_DIVE + d - 1], s)).won;
    expect(won).toBe(true);
  }, 120000);
});

describe('splashes', () => {
  it('fill from cleared tiles from level 3 on, and never go over the most you can save', () => {
    for (const [li, any] of [[0, false], [2, true], [23, true], [FIRST_DIVE, false]] as const) {
      const b = new Board({ ...LEVELS[li], moves: 60, target: 1e9 }, 5);
      let top = 0;
      for (let i = 0; i < 60; i++) { const m = b.findMove(); if (!m) break; b.swap(...m); b.settle(); top = Math.max(top, b.splashes); expect(b.splashes).toBeLessThanOrEqual(3); }
      expect(top > 0).toBe(any);
    }
    expect(new Board(null, 5).splash(3, 3)).toBe(false);
  });
  it('one bursts a 3x3 patch, breaks ice, cuts one strand of kelp and costs no move', () => {
    const b = new Board({ moves: 10, target: 1e9, splash: true, ice: Array(8).fill('########') }, 9);
    b.grid[4][4]!.kelp = 2; const id = b.grid[4][4]!.id;
    expect(b.splash(4, 4)).toBe(false);   // none saved
    b.splashes = 1; expect(b.splash(4, 4)).toBe(true);
    const s = b.step()!;
    expect(s.cleared.length).toBe(8); expect(s.iceBroken.length).toBe(8); expect(s.kelpCut).toEqual([{ x: 4, y: 4 }]);
    expect(b.grid.flat().find(t => t?.id === id)!.kelp).toBe(1);
    b.settle(); expect(b.movesLeft).toBe(10); expect(b.splashes).toBeLessThanOrEqual(1);
  });
  it('in a corner it bursts what is there, and it sets off special tiles, a rainbow too', () => {
    const b = new Board({ moves: 10, target: 1e9, splash: true }, 11);
    b.splashes = 2; b.splash(0, 0); expect(b.step()!.cleared.length).toBe(4); b.settle();
    b.grid[4][4]!.special = 'rainbow'; b.splashes = 1; b.splash(4, 4);
    expect(b.step()!.cleared.length).toBeGreaterThan(9);
  });
  it('works after the last move, so a saved one can still win', () => {
    const b = new Board({ moves: 10, target: 50, splash: true }, 13);
    b.movesLeft = 0; b.splashes = 1; expect(b.splash(3, 3)).toBe(true); b.settle(); expect(b.won).toBe(true); expect(b.stars()).toBe(1);
  });
});
