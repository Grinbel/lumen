/** A linear map from a data domain to a range, with its inverse. */
export type LinearScale = ((v: number) => number) & { invert: (w: number) => number };

/**
 * Linear scale: maps `domain` onto `range` (no clamping).
 * A degenerate domain maps every value to the middle of the range.
 */
export function linear(domain: [number, number], range: [number, number]): LinearScale {
  const [d0, d1] = domain;
  const [r0, r1] = range;
  const dd = d1 - d0;
  const dr = r1 - r0;
  const f = ((v: number) => (dd === 0 ? (r0 + r1) / 2 : r0 + ((v - d0) / dd) * dr)) as LinearScale;
  f.invert = (w: number) => (dr === 0 ? (d0 + d1) / 2 : d0 + ((w - r0) / dr) * dd);
  return f;
}

/** Step of about `span / count`, rounded to 1, 2 or 5 times a power of ten. */
function niceStep(span: number, count: number): number {
  const raw = span / Math.max(1, count);
  const power = Math.pow(10, Math.floor(Math.log10(raw)));
  const err = raw / power;
  const mult = err >= 7.5 ? 10 : err >= 3.5 ? 5 : err >= 1.5 ? 2 : 1;
  return mult * power;
}

/**
 * About `count` nice round tick values inside `domain` (bounds included when they fall on a step).
 * Values are cleaned of floating-point noise (0.30000000000000004 becomes 0.3).
 */
export function ticks(domain: [number, number], count: number): number[] {
  let [a, b] = domain;
  if (a > b) [a, b] = [b, a];
  if (!isFinite(a) || !isFinite(b)) return [];
  if (a === b) return [a];
  const step = niceStep(b - a, count);
  const start = Math.ceil(a / step - 1e-9);
  const end = Math.floor(b / step + 1e-9);
  const out: number[] = [];
  for (let i = start; i <= end; i++) out.push(Number((i * step).toPrecision(12)));
  return out;
}

const numberFormat = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 3 });

/** Formats a number the French way for labels shown to the learner: comma decimal, true minus sign. */
export function formatNumber(v: number): string {
  const s = numberFormat.format(Math.abs(v) < 1e-12 ? 0 : v);
  return s.replace(/^[-−]/, '−');
}
