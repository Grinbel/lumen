// Tangram data for the « Fractions » scene: pure geometry, no React.
// The square is [0, 4] x [0, 4] on an integer grid; it is centred on the world origin when drawn.

export type P2 = [number, number];

export interface Piece {
  id: string;
  /** Short letter drawn on the piece in the 3D view, repeated in the DOM checkbox. */
  letter: string;
  /** Neutral French name (does not reveal the fraction). Provisional. */
  name: string;
  /** Vertices on the 4x4 grid, counter-clockwise. */
  grid: P2[];
}

export const SIDE = 4;
export const TOTAL_AREA = SIDE * SIDE; // 16: areas are counted in sixteenths of the square

export const PIECES: Piece[] = [
  { id: 'big-top', letter: 'A', name: 'Grand triangle 1', grid: [[0, 4], [2, 2], [4, 4]] },
  { id: 'big-left', letter: 'B', name: 'Grand triangle 2', grid: [[0, 0], [2, 2], [0, 4]] },
  { id: 'medium', letter: 'C', name: 'Triangle moyen', grid: [[2, 0], [4, 0], [4, 2]] },
  { id: 'square', letter: 'D', name: 'Carré', grid: [[2, 2], [3, 1], [4, 2], [3, 3]] },
  { id: 'para', letter: 'E', name: 'Parallélogramme', grid: [[0, 0], [2, 0], [3, 1], [1, 1]] },
  { id: 'small-1', letter: 'F', name: 'Petit triangle 1', grid: [[1, 1], [3, 1], [2, 2]] },
  { id: 'small-2', letter: 'G', name: 'Petit triangle 2', grid: [[3, 3], [4, 2], [4, 4]] },
];

/** Signed shoelace area (positive when counter-clockwise). */
export function signedArea(poly: P2[]): number {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i];
    const [x2, y2] = poly[(i + 1) % poly.length];
    s += x1 * y2 - x2 * y1;
  }
  return s / 2;
}

/** Area of a piece in sixteenths of the square (an integer for every piece). */
export const AREA: Record<string, number> = Object.fromEntries(PIECES.map((p) => [p.id, Math.abs(signedArea(p.grid))]));

export function centroid(poly: P2[]): P2 {
  const n = poly.length;
  return [poly.reduce((s, p) => s + p[0], 0) / n, poly.reduce((s, p) => s + p[1], 0) / n];
}

/** Strictly inside a convex counter-clockwise polygon. */
function insideConvex(poly: P2[], q: P2): boolean {
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    if ((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]) <= 0) return false;
  }
  return true;
}

/**
 * Moves every edge of a convex counter-clockwise polygon inward by d, so that neighbouring
 * pieces show a thin gap of 2d between them.
 */
export function inset(poly: P2[], d: number): P2[] {
  const n = poly.length;
  const lines = poly.map((a, i) => {
    const b = poly[(i + 1) % n];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const dir: P2 = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    const normal: P2 = [-dir[1], dir[0]]; // inward for a CCW polygon
    return { p: [a[0] + normal[0] * d, a[1] + normal[1] * d] as P2, dir };
  });
  return lines.map((l2, i) => {
    const l1 = lines[(i - 1 + n) % n];
    const cross = l1.dir[0] * l2.dir[1] - l1.dir[1] * l2.dir[0];
    const dx = l2.p[0] - l1.p[0];
    const dy = l2.p[1] - l1.p[1];
    const t = (dx * l2.dir[1] - dy * l2.dir[0]) / cross;
    return [l1.p[0] + l1.dir[0] * t, l1.p[1] + l1.dir[1] * t];
  });
}

/** Dev-time check: CCW pieces, areas sum to 16, and the pieces tile the square without overlap. */
export function checkTangram(): string[] {
  const errors: string[] = [];
  for (const p of PIECES) {
    if (signedArea(p.grid) <= 0) errors.push(`${p.id} is not counter-clockwise`);
  }
  const sum = PIECES.reduce((s, p) => s + AREA[p.id], 0);
  if (sum !== TOTAL_AREA) errors.push(`areas sum to ${sum}, expected ${TOTAL_AREA}`);
  // Sample points (offset so that none falls on an edge): each must lie in exactly one piece.
  const N = 40;
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      const q: P2 = [((i + 0.5) / N) * SIDE + 0.0013, ((j + 0.5) / N) * SIDE + 0.0029];
      const hits = PIECES.filter((p) => insideConvex(p.grid, q)).length;
      if (hits !== 1) {
        errors.push(`point (${q[0].toFixed(3)}, ${q[1].toFixed(3)}) is in ${hits} pieces`);
        return errors;
      }
    }
  }
  return errors;
}

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}

/** LaTeX of n/16 reduced, e.g. 6 -> \tfrac{3}{8}, 0 -> 0, 16 -> 1. */
export function fractionTex(n: number): string {
  if (n === 0) return '0';
  if (n === TOTAL_AREA) return '1';
  const g = gcd(n, TOTAL_AREA);
  return String.raw`\tfrac{${n / g}}{${TOTAL_AREA / g}}`;
}
