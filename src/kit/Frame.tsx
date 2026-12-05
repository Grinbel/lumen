import { createContext, useContext, useMemo, type ReactNode } from 'react';
import * as THREE from 'three';
import { Line } from '@react-three/drei';
import { linear, ticks, formatNumber, type LinearScale } from './scale';
import { Label } from './Label';
import { theme } from '../theme';

/** A point given with 2 or 3 coordinates. The third one defaults (see Frame docs). */
export type Vec = [number, number, number?];
/** A point with all 3 coordinates. */
export type Vec3 = [number, number, number];

/**
 * The coordinate frame's mapping between DATA coordinates and WORLD coordinates.
 *
 * 2D frame: data x -> world x, data y -> world y, data z -> world z (unscaled, default 0).
 * 3D frame: data x -> world x, data y -> world -z (depth, AWAY from the default viewer),
 *           data z -> world y (UP). So z = f(x, y) rises upward and the frame is right-handed.
 */
export interface FrameApi {
  /** Data point -> world position. A missing data z means 0 in 2D and the z-domain minimum in 3D. */
  toWorld(p: Vec): THREE.Vector3;
  /** World position -> data point. */
  toData(w: THREE.Vector3): Vec3;
  /** Data x -> world x. */
  sx: LinearScale;
  /** Data y -> world y (2D) or world z (3D, decreasing: larger y is farther away). */
  sy: LinearScale;
  /** Data z -> world y (3D). Identity in 2D. */
  sz: LinearScale;
  /** True when the frame was given a z domain. */
  is3D: boolean;
  /** The data domains. In 2D, `z` is [0, 0]. */
  domain: { x: [number, number]; y: [number, number]; z: [number, number] };
}

const FrameContext = createContext<FrameApi | null>(null);

/** The FrameApi of the enclosing <Frame>. Throws outside a Frame. */
export function useFrameApi(): FrameApi {
  const api = useContext(FrameContext);
  if (!api) throw new Error('useFrameApi() must be used inside a <Frame>.');
  return api;
}

/** The FrameApi of the enclosing <Frame>, or null outside one. */
export function useOptionalFrameApi(): FrameApi | null {
  return useContext(FrameContext);
}

/** Identity mapping used outside any Frame: data coordinates are world coordinates. */
const identity = linear([0, 1], [0, 1]);
const worldSpace: FrameApi = {
  toWorld: (p) => new THREE.Vector3(p[0], p[1], p[2] ?? 0),
  toData: (w) => [w.x, w.y, w.z],
  sx: identity,
  sy: identity,
  sz: identity,
  is3D: true,
  domain: { x: [-Infinity, Infinity], y: [-Infinity, Infinity], z: [-Infinity, Infinity] },
};

/** Kit-internal: the enclosing frame's mapping, or the world identity. */
export function useSpace(): FrameApi {
  return useContext(FrameContext) ?? worldSpace;
}

/** Renders its children in world coordinates even inside a Frame (used for Frame decorations). */
function WorldSpace({ children }: { children: ReactNode }) {
  return <FrameContext.Provider value={null}>{children}</FrameContext.Provider>;
}

export interface FrameProps {
  x: [number, number];
  y: [number, number];
  /** Give a z domain to make the frame 3D. */
  z?: [number, number];
  /** World extent of the data x, y (and z) axes. Default [4, 3, 3]. */
  size?: [number, number, number?];
  /** World position of the data-domain minimum corner. Default: the frame is centred on the world origin. */
  origin?: [number, number, number];
  grid?: boolean;
  tickCount?: number;
  labels?: { x?: string; y?: string; z?: string };
  children?: ReactNode | ((f: FrameApi) => ReactNode);
}

const clamp = (v: number, [a, b]: [number, number]) => Math.min(Math.max(v, Math.min(a, b)), Math.max(a, b));

function makeApi(
  x: [number, number],
  y: [number, number],
  z: [number, number] | undefined,
  size: [number, number, number?],
  origin: [number, number, number] | undefined,
): FrameApi {
  const [s0, s1, s2 = 3] = size;
  if (z) {
    // 3D: origin = world position of (xmin, ymin, zmin). ymin is in FRONT (largest world z).
    const o = origin ?? [-s0 / 2, -s2 / 2, s1 / 2];
    const sx = linear(x, [o[0], o[0] + s0]);
    const sy = linear(y, [o[2], o[2] - s1]);
    const sz = linear(z, [o[1], o[1] + s2]);
    return {
      toWorld: (p) => new THREE.Vector3(sx(p[0]), sz(p[2] ?? z[0]), sy(p[1])),
      toData: (w) => [sx.invert(w.x), sy.invert(w.z), sz.invert(w.y)],
      sx,
      sy,
      sz,
      is3D: true,
      domain: { x, y, z },
    };
  }
  const o = origin ?? [-s0 / 2, -s1 / 2, 0];
  const sx = linear(x, [o[0], o[0] + s0]);
  const sy = linear(y, [o[1], o[1] + s1]);
  return {
    toWorld: (p) => new THREE.Vector3(sx(p[0]), sy(p[1]), o[2] + (p[2] ?? 0)),
    toData: (w) => [sx.invert(w.x), sy.invert(w.y), w.z - o[2]],
    sx,
    sy,
    sz: linear([0, 1], [0, 1]),
    is3D: false,
    domain: { x, y, z: [0, 0] },
  };
}

type Seg = [THREE.Vector3, THREE.Vector3];
const AXIS_OVERSHOOT = 0.3;
const TICK = 0.06;
const LABEL_GAP = 0.2;

function AxisArrow({ from, to, name, nameOffset }: { from: THREE.Vector3; to: THREE.Vector3; name?: string; nameOffset: THREE.Vector3 }) {
  const dir = to.clone().sub(from).normalize();
  const tip = to.clone().add(dir.clone().multiplyScalar(AXIS_OVERSHOOT));
  const headLen = 0.14;
  const base = tip.clone().sub(dir.clone().multiplyScalar(headLen));
  const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  const mid = base.clone().add(tip).multiplyScalar(0.5);
  return (
    <>
      <Line points={[from, base]} color={theme.ink} lineWidth={1.6} />
      <mesh position={mid} quaternion={quat}>
        <coneGeometry args={[0.045, headLen, 16]} />
        <meshBasicMaterial color={theme.ink} />
      </mesh>
      {name && (
        <Label position={[tip.x + nameOffset.x, tip.y + nameOffset.y, tip.z + nameOffset.z]} fontSize={0.17} fontWeight={600}>
          {name}
        </Label>
      )}
    </>
  );
}

/**
 * A coordinate frame: axes with arrowheads, grid, ticks, tick labels and axis names.
 * Children are in DATA coordinates: every kit primitive inside converts through the frame.
 * Axes cross at data 0 when 0 is inside the domain, otherwise at the domain minimum.
 */
export function Frame({ x, y, z, size = [4, 3, 3], origin, grid = true, tickCount = 5, labels = {}, children }: FrameProps) {
  // Props are compared by value so that inline array literals do not rebuild the frame each render.
  const key = JSON.stringify([x, y, z, size, origin, grid, tickCount, labels]);
  const api = useMemo(() => makeApi(x, y, z, size, origin), [key]);

  const deco = useMemo(() => {
    const W = (px: number, py: number, pz?: number) => api.toWorld([px, py, pz]);
    const xt = ticks(x, tickCount);
    const yt = ticks(y, tickCount);
    const cx = clamp(0, x);
    const cy = clamp(0, y);
    const gridSegs: Seg[] = [];
    const tickSegs: Seg[] = [];
    const tickLabels: { text: string; pos: THREE.Vector3; anchorX: 'center' | 'right'; anchorY: 'top' | 'middle' }[] = [];
    const down = new THREE.Vector3(0, -1, 0);
    const left = new THREE.Vector3(-1, 0, 0);

    if (!z) {
      if (grid) {
        for (const v of xt) gridSegs.push([W(v, y[0]), W(v, y[1])]);
        for (const v of yt) gridSegs.push([W(x[0], v), W(x[1], v)]);
      }
      const interior = cx > Math.min(...x) && cy > Math.min(...y);
      for (const v of xt) {
        const p = W(v, cy);
        tickSegs.push([p.clone().addScaledVector(down, TICK), p.clone().addScaledVector(down, -TICK)]);
        if (interior && v === cx) continue;
        tickLabels.push({ text: formatNumber(v), pos: p.clone().addScaledVector(down, LABEL_GAP * 0.6), anchorX: 'center', anchorY: 'top' });
      }
      for (const v of yt) {
        const p = W(cx, v);
        tickSegs.push([p.clone().addScaledVector(left, TICK), p.clone().addScaledVector(left, -TICK)]);
        if (interior && v === cy) continue;
        tickLabels.push({ text: formatNumber(v), pos: p.clone().addScaledVector(left, LABEL_GAP * 0.6), anchorX: 'right', anchorY: 'middle' });
      }
      if (interior) {
        const p = W(cx, cy).add(new THREE.Vector3(-0.1, -0.1, 0));
        tickLabels.push({ text: formatNumber(0), pos: p, anchorX: 'right', anchorY: 'top' });
      }
      const axes = [
        { from: W(x[0], cy), to: W(x[1], cy), name: labels.x, off: new THREE.Vector3(0.12, -0.18, 0) },
        { from: W(cx, y[0]), to: W(cx, y[1]), name: labels.y, off: new THREE.Vector3(-0.2, 0.08, 0) },
      ];
      return { gridSegs, tickSegs, tickLabels, axes };
    }

    const zt = ticks(z, tickCount);
    const cz = clamp(0, z);
    const z0 = z[0];
    if (grid) {
      for (const v of xt) gridSegs.push([W(v, y[0], z0), W(v, y[1], z0)]);
      for (const v of yt) gridSegs.push([W(x[0], v, z0), W(x[1], v, z0)]);
    }
    for (const v of xt) {
      const p = W(v, cy, cz);
      tickSegs.push([p.clone().addScaledVector(down, TICK), p.clone().addScaledVector(down, -TICK)]);
      if (v === cx && cx > Math.min(...x)) continue;
      tickLabels.push({ text: formatNumber(v), pos: p.clone().addScaledVector(down, LABEL_GAP), anchorX: 'center', anchorY: 'middle' });
    }
    for (const v of yt) {
      const p = W(cx, v, cz);
      tickSegs.push([p.clone().addScaledVector(down, TICK), p.clone().addScaledVector(down, -TICK)]);
      if (v === cy && cy > Math.min(...y)) continue;
      tickLabels.push({ text: formatNumber(v), pos: p.clone().addScaledVector(down, LABEL_GAP), anchorX: 'center', anchorY: 'middle' });
    }
    for (const v of zt) {
      const p = W(cx, cy, v);
      tickSegs.push([p.clone().addScaledVector(left, TICK), p.clone().addScaledVector(left, -TICK)]);
      tickLabels.push({ text: formatNumber(v), pos: p.clone().addScaledVector(left, LABEL_GAP), anchorX: 'right', anchorY: 'middle' });
    }
    const axes = [
      { from: W(x[0], cy, cz), to: W(x[1], cy, cz), name: labels.x, off: new THREE.Vector3(0.15, 0, 0) },
      { from: W(cx, y[0], cz), to: W(cx, y[1], cz), name: labels.y, off: new THREE.Vector3(0, 0, -0.15) },
      { from: W(cx, cy, z0), to: W(cx, cy, z[1]), name: labels.z, off: new THREE.Vector3(0, 0.18, 0) },
    ];
    return { gridSegs, tickSegs, tickLabels, axes };
  }, [key]);

  return (
    <group>
      <WorldSpace>
        {deco.gridSegs.length > 0 && <Line segments points={deco.gridSegs.flat()} color={theme.line} lineWidth={1} />}
        {deco.tickSegs.length > 0 && <Line segments points={deco.tickSegs.flat()} color={theme.ink} lineWidth={1.4} />}
        {deco.axes.map((a, i) => (
          <AxisArrow key={i} from={a.from} to={a.to} name={a.name} nameOffset={a.off} />
        ))}
        {deco.tickLabels.map((t, i) => (
          <Label key={i} position={[t.pos.x, t.pos.y, t.pos.z]} anchorX={t.anchorX} anchorY={t.anchorY} color={theme.muted} fontSize={0.12}>
            {t.text}
          </Label>
        ))}
      </WorldSpace>
      <FrameContext.Provider value={api}>{typeof children === 'function' ? children(api) : children}</FrameContext.Provider>
    </group>
  );
}
