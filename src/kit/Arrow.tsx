import * as THREE from 'three';
import { useSpace, type Vec } from './Frame';
import { theme } from '../theme';

export interface ArrowProps {
  from: Vec;
  to: Vec;
  color?: string;
  /** World radius of the shaft (default 0.02). */
  width?: number;
  /** World length of the head (default: 6 × width, at least 0.12, at most 40 % of the arrow). */
  headSize?: number;
}

const UP = new THREE.Vector3(0, 1, 0);

/** A vector arrow (cylinder + cone). Correct in every direction; renders nothing at zero length. */
export function Arrow({ from, to, color = theme.ink, width = 0.02, headSize }: ArrowProps) {
  const space = useSpace();
  const a = space.toWorld(from);
  const b = space.toWorld(to);
  const dir = b.clone().sub(a);
  const len = dir.length();
  if (!(len > 1e-6) || !Number.isFinite(len)) return null;
  dir.divideScalar(len);
  // setFromUnitVectors handles the antiparallel case (straight down) without NaN.
  const quat = new THREE.Quaternion().setFromUnitVectors(UP, dir);
  const head = Math.min(headSize ?? Math.max(0.12, width * 6), len * 0.4);
  const headRadius = Math.max(width * 2.5, head * 0.42);
  const shaft = len - head;
  return (
    <group position={a} quaternion={quat}>
      {shaft > 1e-6 && (
        <mesh position={[0, shaft / 2, 0]}>
          <cylinderGeometry args={[width, width, shaft, 12]} />
          <meshLambertMaterial color={color} />
        </mesh>
      )}
      <mesh position={[0, shaft + head / 2, 0]}>
        <coneGeometry args={[headRadius, head, 20]} />
        <meshLambertMaterial color={color} />
      </mesh>
    </group>
  );
}
