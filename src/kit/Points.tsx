import { useLayoutEffect, useRef } from 'react';
import * as THREE from 'three';
import { useSpace, type Vec } from './Frame';
import { theme } from '../theme';

export interface PointsProps {
  data: Vec[];
  color?: string;
  /** Sphere radius in world units (default 0.06). */
  radius?: number;
  /** Index of one point drawn larger, in theme.pink. */
  highlight?: number;
}

const tmp = new THREE.Object3D();

/** A set of dots (one instanced mesh, so hundreds are cheap). */
export function Points({ data, color = theme.blue, radius = 0.06, highlight }: PointsProps) {
  const space = useSpace();
  const ref = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    data.forEach((p, i) => {
      tmp.position.copy(space.toWorld(p));
      tmp.scale.setScalar(i === highlight ? 0 : 1);
      tmp.updateMatrix();
      mesh.setMatrixAt(i, tmp.matrix);
    });
    mesh.count = data.length;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [data, space, highlight]);

  const hp = highlight !== undefined && data[highlight] ? space.toWorld(data[highlight]) : null;
  // Capacity grows by powers of two so a changing data length does not remount on every change.
  const capacity = Math.max(16, 2 ** Math.ceil(Math.log2(Math.max(1, data.length))));
  return (
    <group>
      <instancedMesh key={capacity} ref={ref} args={[undefined, undefined, capacity]} frustumCulled={false}>
        <sphereGeometry args={[radius, 16, 12]} />
        <meshLambertMaterial color={color} />
      </instancedMesh>
      {hp && (
        <mesh position={hp}>
          <sphereGeometry args={[radius * 1.8, 20, 16]} />
          <meshLambertMaterial color={theme.pink} />
        </mesh>
      )}
    </group>
  );
}
