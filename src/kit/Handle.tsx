import { useEffect, useId, useRef, useState } from 'react';
import * as THREE from 'three';
import { useThree, type ThreeEvent } from '@react-three/fiber';
import { Billboard } from '@react-three/drei';
import { useSpace, type FrameApi, type Vec, type Vec3 } from './Frame';
import { useHandleRegistry } from './Stage';
import { formatNumber } from './scale';
import { theme } from '../theme';

export type HandleConstraint = 'xy' | 'xz' | 'x' | 'y' | 'z' | ((p: Vec3) => Vec3);

export interface HandleProps {
  /** Controlled position: data coordinates inside a <Frame>, world otherwise. */
  position: Vec;
  /** Called on every move (drag or arrow key). Update your state here. */
  onChange: (p: Vec3) => void;
  /** Called once when the learner releases the handle (or the arrow key). Check answers here. */
  onCommit?: (p: Vec3) => void;
  /**
   * Free axes, named by DATA axis: 'xy' (default), 'xz', 'x', 'y', 'z',
   * or a function applied to the point dragged in the data xy plane.
   */
  constrain?: HandleConstraint;
  /** Per-axis clamps. Inside a Frame, an omitted axis is clamped to the frame's domain. */
  bounds?: { x?: [number, number]; y?: [number, number]; z?: [number, number] };
  /** Rounds the moving coordinates to multiples of `snap`. Also the arrow-key step. */
  snap?: number;
  color?: string;
  /** World radius of the visible dot (default 0.1). */
  radius?: number;
  /** French name of the handle for keyboard and screen-reader users, e.g. « Sommet de la surface ». */
  ariaLabel: string;
}

const AXIS_NAMES = ['x', 'y', 'z'] as const;

function freeAxes(c: HandleConstraint): number[] {
  switch (c) {
    case 'x':
      return [0];
    case 'y':
      return [1];
    case 'z':
      return [2];
    case 'xz':
      return [0, 2];
    default:
      return [0, 1]; // 'xy' and function constraints
  }
}

/** [horizontal-key axis, vertical-key axis] for arrow keys. */
function keyAxes(c: HandleConstraint): [number, number] {
  switch (c) {
    case 'x':
      return [0, 0];
    case 'y':
      return [1, 1];
    case 'z':
      return [2, 2];
    case 'xz':
      return [0, 2];
    default:
      return [0, 1];
  }
}

function axisDir(space: FrameApi, p: Vec3, k: number): THREE.Vector3 {
  const q: Vec3 = [p[0], p[1], p[2]];
  q[k] += 1;
  return space.toWorld(q).sub(space.toWorld(p)).normalize();
}

/** World point where `ray` meets the constraint plane or line through `p`, or null if (nearly) parallel. */
function projectRay(space: FrameApi, p: Vec3, axes: number[], ray: THREE.Ray): THREE.Vector3 | null {
  const origin = space.toWorld(p);
  if (axes.length === 2) {
    const n = new THREE.Vector3().crossVectors(axisDir(space, p, axes[0]), axisDir(space, p, axes[1])).normalize();
    if (Math.abs(n.dot(ray.direction)) < 1e-4) return null;
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(n, origin);
    return ray.intersectPlane(plane, new THREE.Vector3());
  }
  // Closest point on the line origin + s·d to the ray.
  const d = axisDir(space, p, axes[0]);
  const r = ray.direction;
  const w0 = origin.clone().sub(ray.origin);
  const b = d.dot(r);
  const denom = 1 - b * b;
  if (denom < 1e-4) return null;
  const s = (b * r.dot(w0) - d.dot(w0)) / denom;
  return origin.addScaledVector(d, s);
}

const clean = (v: number) => Number(v.toPrecision(12));

/**
 * A draggable point: THE manipulation primitive. Controlled (`position` + `onChange`).
 * Also gets a focusable keyboard control under its Stage (arrow keys), for accessibility.
 */
export function Handle({
  position,
  onChange,
  onCommit,
  constrain = 'xy',
  bounds,
  snap,
  color = theme.blue,
  radius = 0.1,
  ariaLabel,
}: HandleProps) {
  const space = useSpace();
  const controls = useThree((s) => s.controls) as unknown as { enabled: boolean } | null;
  const registry = useHandleRegistry();
  const id = useId();
  const [hover, setHover] = useState(false);
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ offset: THREE.Vector3 } | null>(null);
  const lastEmitted = useRef<Vec3 | null>(null);

  const defaultZ = space.is3D && Number.isFinite(space.domain.z[0]) ? space.domain.z[0] : 0;
  const p: Vec3 = [position[0], position[1], position[2] ?? defaultZ];
  const axes = freeAxes(constrain);

  const boundOf = (k: number): [number, number] | undefined => {
    const b = bounds?.[AXIS_NAMES[k]];
    if (b) return b;
    const dom = space.domain[AXIS_NAMES[k]];
    if (Number.isFinite(dom[0]) && Number.isFinite(dom[1]) && dom[0] !== dom[1]) return dom;
    return undefined;
  };

  /** Applies function constraint, snap and bounds. Fixed axes keep the current value exactly. */
  const finalize = (q: Vec3): Vec3 => {
    let out: Vec3 = [p[0], p[1], p[2]];
    for (const k of axes) out[k] = q[k];
    if (typeof constrain === 'function') out = constrain(out);
    const moving = typeof constrain === 'function' ? [0, 1, 2] : axes;
    for (const k of moving) {
      let v = out[k];
      if (snap && snap > 0) v = Math.round(v / snap) * snap;
      const b = boundOf(k);
      if (b) v = Math.min(Math.max(v, Math.min(b[0], b[1])), Math.max(b[0], b[1]));
      out[k] = clean(v);
    }
    return out;
  };

  const emit = (q: Vec3) => {
    const prev = lastEmitted.current ?? p;
    if (q.every((v, i) => v === prev[i])) return;
    lastEmitted.current = q;
    onChange(q);
  };

  // Latest closure for callbacks registered with the Stage and for pointer handlers.
  const latest = useRef({ p, finalize, emit, onCommit, constrain, snap, boundOf });
  latest.current = { p, finalize, emit, onCommit, constrain, snap, boundOf };

  /** Commits the last value sent to onChange during this gesture (or the current position). */
  const commit = () => {
    const value = lastEmitted.current ?? latest.current.p;
    lastEmitted.current = null;
    latest.current.onCommit?.(value);
  };

  const valueText = axes
    .concat(typeof constrain === 'function' && space.is3D ? [2] : [])
    .map((k) => `${AXIS_NAMES[k]} = ${formatNumber(p[k])}`)
    .join(' ; ');

  useEffect(() => {
    if (!registry) return;
    registry.getState().put({
      id,
      ariaLabel,
      valueText,
      onKey: (key) => {
        const L = latest.current;
        const [h, v] = keyAxes(L.constrain);
        const k = key === 'ArrowLeft' || key === 'ArrowRight' ? h : v;
        const sign = key === 'ArrowRight' || key === 'ArrowUp' ? 1 : -1;
        const b = L.boundOf(k);
        const step = L.snap && L.snap > 0 ? L.snap : b ? Math.abs(b[1] - b[0]) / 20 : 0.1;
        const q: Vec3 = [L.p[0], L.p[1], L.p[2]];
        q[k] += sign * step;
        L.emit(L.finalize(q));
        return true;
      },
      onCommit: commit,
    });
  }, [registry, id, ariaLabel, valueText]);

  useEffect(() => () => registry?.getState().remove(id), [registry, id]);

  const setCursor = (c: string) => {
    document.body.style.cursor = c;
  };

  const endDrag = () => {
    if (!drag.current) return;
    drag.current = null;
    setDragging(false);
    if (controls) controls.enabled = true;
    setCursor(hover ? 'grab' : '');
    commit();
  };

  useEffect(
    () => () => {
      // Unmounted mid-drag: give the camera back and reset the cursor.
      if (drag.current && controls) controls.enabled = true;
      if (drag.current) setCursor('');
    },
    [controls],
  );

  const onPointerDown = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    (e.target as unknown as Element).setPointerCapture(e.pointerId);
    if (controls) controls.enabled = false;
    const hit = projectRay(space, p, axes, e.ray);
    drag.current = { offset: hit ? hit.sub(space.toWorld(p)) : new THREE.Vector3() };
    lastEmitted.current = null;
    setDragging(true);
    setCursor('grabbing');
  };

  const onPointerMove = (e: ThreeEvent<PointerEvent>) => {
    if (!drag.current) return;
    e.stopPropagation();
    const L = latest.current;
    const hit = projectRay(space, L.p, axes, e.ray);
    if (!hit) return;
    const data = space.toData(hit.sub(drag.current.offset));
    L.emit(L.finalize(data));
  };

  const onPointerUp = (e: ThreeEvent<PointerEvent>) => {
    if (!drag.current) return;
    e.stopPropagation();
    (e.target as unknown as Element).releasePointerCapture(e.pointerId);
    endDrag();
  };

  const world = space.toWorld(p);
  const active = hover || dragging;
  const hitRadius = Math.max(radius * 3, 0.3);
  return (
    <group position={world}>
      <group scale={active ? 1.15 : 1}>
        <mesh>
          <sphereGeometry args={[radius, 24, 16]} />
          <meshLambertMaterial color={color} />
        </mesh>
        <Billboard>
          <mesh>
            <ringGeometry args={[radius * 1.15, radius * 1.45, 40]} />
            <meshBasicMaterial color="#ffffff" />
          </mesh>
          <mesh position={[0, 0, -0.001]}>
            <ringGeometry args={[radius * 1.45, radius * 1.65, 40]} />
            <meshBasicMaterial color={color} transparent opacity={active ? 0.6 : 0.35} />
          </mesh>
        </Billboard>
      </group>
      {/* Larger invisible hit sphere: comfortable touch target. */}
      <mesh
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onLostPointerCapture={endDrag}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHover(true);
          if (!drag.current) setCursor('grab');
        }}
        onPointerOut={() => {
          setHover(false);
          if (!drag.current) setCursor('');
        }}
      >
        <sphereGeometry args={[hitRadius, 16, 12]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
      </mesh>
    </group>
  );
}
