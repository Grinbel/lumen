// Step interpreter for exactly one program:
//
//   tant que gemmes_restantes() :
//       tant que <cond> :
//           avancer()
//           ramasser()
//       rangée_suivante()
//
// Board: COLS columns x ROWS rows. Row 1 is the row FARTHEST from the viewer (world z = -1),
// row 3 the nearest (world z = +1), so rows read top to bottom like text. Column 1 is on the left.

export const COLS = 5;
export const ROWS = 3;
export const BUDGET = 120;

export type Cond = '' | 'gemme_ici' | 'chemin_libre' | 'vrai';
export type BlockId = 'outer' | 'inner' | 'move' | 'collect' | 'next';
export type Outcome = 'correct' | 'wall' | 'budget' | 'none';

export interface World {
  /** 1-based. */
  row: number;
  /** 1-based. The robot always faces +x (towards column 5). */
  col: number;
  /** Flat, index (row - 1) * COLS + (col - 1). true = a gem is there. */
  gems: boolean[];
}

/** One primitive action, with the world after it. */
export interface Ev {
  block: BlockId;
  world: World;
  /** Result of a condition evaluation (blocks 'outer' and 'inner'). */
  value?: boolean;
  /** avancer() hit the wall. */
  bump?: boolean;
}

export const cellIndex = (row: number, col: number) => (row - 1) * COLS + (col - 1);

export function startWorld(): World {
  const gems: boolean[] = [];
  for (let r = 1; r <= ROWS; r++) for (let c = 1; c <= COLS; c++) gems.push(c >= 2);
  return { row: 1, col: 1, gems };
}

export const remaining = (w: World) => w.gems.filter(Boolean).length;

const clone = (w: World): World => ({ row: w.row, col: w.col, gems: w.gems.slice() });

function evalCond(cond: Exclude<Cond, ''>, w: World): boolean {
  switch (cond) {
    case 'gemme_ici':
      return w.gems[cellIndex(w.row, w.col)];
    case 'chemin_libre':
      return w.col < COLS;
    case 'vrai':
      return true;
  }
}

/** Yields one primitive action per step; returns the outcome. Never mutates `start`. */
export function* runProgram(cond: Exclude<Cond, ''>, start: World): Generator<Ev, Outcome, void> {
  const w = clone(start);
  let steps = 0;
  const ev = (block: BlockId, extra?: Partial<Ev>): Ev => ({ block, world: clone(w), ...extra });
  for (;;) {
    if (steps++ >= BUDGET) return 'budget';
    const more = remaining(w) > 0;
    yield ev('outer', { value: more });
    if (!more) return 'correct';
    for (;;) {
      if (steps++ >= BUDGET) return 'budget';
      const go = evalCond(cond, w);
      yield ev('inner', { value: go });
      if (!go) break;
      if (steps++ >= BUDGET) return 'budget';
      if (w.col >= COLS) {
        yield ev('move', { bump: true });
        return 'wall';
      }
      w.col += 1;
      yield ev('move');
      if (steps++ >= BUDGET) return 'budget';
      w.gems[cellIndex(w.row, w.col)] = false;
      yield ev('collect');
    }
    if (steps++ >= BUDGET) return 'budget';
    if (w.row < ROWS) {
      w.row += 1;
      w.col = 1;
    }
    yield ev('next');
  }
}

/** Runs the whole program without animation. */
export function runHeadless(cond: Cond): { outcome: Outcome; world: World } {
  let world = startWorld();
  if (cond === '') return { outcome: 'none', world };
  const gen = runProgram(cond, world);
  for (;;) {
    const r = gen.next();
    if (r.done) return { outcome: r.value, world };
    world = r.value.world;
  }
}

// Dev-time self-check of the three expected outcomes (plus the empty choice).
if (import.meta.env.DEV) {
  const expected: Record<Cond, Outcome> = { '': 'none', gemme_ici: 'budget', chemin_libre: 'correct', vrai: 'wall' };
  for (const cond of Object.keys(expected) as Cond[]) {
    const got = runHeadless(cond);
    console.assert(got.outcome === expected[cond], `[gems] ${cond || '(none)'}: expected ${expected[cond]}, got ${got.outcome}`);
  }
  console.assert(remaining(runHeadless('chemin_libre').world) === 0, '[gems] chemin_libre should collect all 12 gems');
}
