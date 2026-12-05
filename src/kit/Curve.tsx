import { useMemo } from 'react';
import { Line } from '@react-three/drei';
import type * as THREE from 'three';
import { useSpace, type Vec } from './Frame';
import { theme } from '../theme';

export interface CurveProps {
  /** Explicit points (data coordinates inside a Frame, world otherwise). */
  points?: Vec[];
  /** Or a parametric function t -> point, sampled over `domain`. */
  fn?: (t: number) => Vec;
  /** Parameter range for `fn` (default [0, 1]). */
  domain?: [number, number];
  /** Number of segments for `fn` (default 128). */
  samples?: number;
  color?: string;
  /** Line width in CSS pixels (default 3). */
  width?: number;
  dashed?: boolean;
}

/** A polyline or a sampled parametric curve. Non-finite samples are skipped. */
export function Curve({ points, fn, domain = [0, 1], samples = 128, color = theme.blue, width = 3, dashed = false }: CurveProps) {
  const space = useSpace();
  const world = useMemo(() => {
    const src: Vec[] = [];
    if (points) src.push(...points);
    else if (fn) {
      const [t0, t1] = domain;
      for (let i = 0; i <= samples; i++) src.push(fn(t0 + ((t1 - t0) * i) / samples));
    }
    const out: THREE.Vector3[] = [];
    for (const p of src) {
      const w = space.toWorld(p);
      if (Number.isFinite(w.x) && Number.isFinite(w.y) && Number.isFinite(w.z)) out.push(w);
    }
    return out;
  }, [points, fn, domain[0], domain[1], samples, space]);

  if (world.length < 2) return null;
  return <Line points={world} color={color} lineWidth={width} dashed={dashed} dashSize={0.12} gapSize={0.08} />;
}
