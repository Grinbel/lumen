import { useEffect, useLayoutEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useFrameApi } from './Frame';
import { theme } from '../theme';

export interface SurfaceProps {
  /** Height function z = fn(x, y) in data coordinates. May change identity every frame. */
  fn: (x: number, y: number) => number;
  /** Grid cells per side (default 48). */
  resolution?: number;
  color?: string;
  /** Default 0.9. */
  opacity?: number;
  /** Thin darker grid lines over the surface (default true). */
  wireframe?: boolean;
  /** Blend from theme.blue (low) to theme.yellow (high) over the frame's z domain. */
  colorByHeight?: boolean;
}

const LOW = new THREE.Color(theme.blue);
const HIGH = new THREE.Color(theme.yellow);
const tmpColor = new THREE.Color();
const tmpVec = new THREE.Vector3();

/**
 * A height-field surface z = fn(x, y) over the x/y domains of the enclosing 3D <Frame>.
 * Values are clamped to the frame's z domain. Updates ONE geometry in place: cheap to animate.
 */
export function Surface({ fn, resolution = 48, color = theme.blue, opacity = 0.9, wireframe = true, colorByHeight = false }: SurfaceProps) {
  const api = useFrameApi();
  const n = Math.max(2, Math.floor(resolution));

  const { mesh, lines } = useMemo(() => {
    const count = (n + 1) * (n + 1);
    const position = new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage);
    const colorAttr = new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage);
    const tri: number[] = [];
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const a = j * (n + 1) + i;
        const b = a + 1;
        const c = a + (n + 1);
        const d = c + 1;
        tri.push(a, b, d, a, d, c);
      }
    }
    const mesh = new THREE.BufferGeometry();
    mesh.setAttribute('position', position);
    mesh.setAttribute('color', colorAttr);
    mesh.setIndex(tri);

    // Grid lines every `stride` cells, sharing the same position attribute.
    const stride = Math.max(1, Math.round(n / 12));
    const seg: number[] = [];
    for (let j = 0; j <= n; j += stride) for (let i = 0; i < n; i++) seg.push(j * (n + 1) + i, j * (n + 1) + i + 1);
    for (let i = 0; i <= n; i += stride) for (let j = 0; j < n; j++) seg.push(j * (n + 1) + i, (j + 1) * (n + 1) + i);
    const lines = new THREE.BufferGeometry();
    lines.setAttribute('position', position);
    lines.setIndex(seg);
    return { mesh, lines };
  }, [n]);

  useEffect(
    () => () => {
      mesh.dispose();
      lines.dispose();
    },
    [mesh, lines],
  );

  useLayoutEffect(() => {
    const { x, y, z } = api.domain;
    const position = mesh.getAttribute('position') as THREE.BufferAttribute;
    const colorAttr = mesh.getAttribute('color') as THREE.BufferAttribute;
    const zMin = Math.min(z[0], z[1]);
    const zMax = Math.max(z[0], z[1]);
    let k = 0;
    for (let j = 0; j <= n; j++) {
      const dy = y[0] + ((y[1] - y[0]) * j) / n;
      for (let i = 0; i <= n; i++) {
        const dx = x[0] + ((x[1] - x[0]) * i) / n;
        let dz = fn(dx, dy);
        if (!Number.isFinite(dz)) dz = zMin;
        dz = Math.min(Math.max(dz, zMin), zMax);
        tmpVec.copy(api.toWorld([dx, dy, dz]));
        position.setXYZ(k, tmpVec.x, tmpVec.y, tmpVec.z);
        if (colorByHeight) {
          tmpColor.copy(LOW).lerp(HIGH, zMax > zMin ? (dz - zMin) / (zMax - zMin) : 0);
          colorAttr.setXYZ(k, tmpColor.r, tmpColor.g, tmpColor.b);
        }
        k++;
      }
    }
    position.needsUpdate = true;
    if (colorByHeight) colorAttr.needsUpdate = true;
    mesh.computeVertexNormals();
    mesh.computeBoundingSphere();
    lines.computeBoundingSphere();
  }, [fn, api, mesh, lines, n, colorByHeight]);

  return (
    <group>
      <mesh geometry={mesh}>
        <meshLambertMaterial
          key={colorByHeight ? 'vc' : 'flat'}
          color={colorByHeight ? '#ffffff' : color}
          vertexColors={colorByHeight}
          side={THREE.DoubleSide}
          transparent={opacity < 1}
          opacity={opacity}
          polygonOffset
          polygonOffsetFactor={1}
          polygonOffsetUnits={1}
        />
      </mesh>
      {wireframe && (
        <lineSegments geometry={lines}>
          <lineBasicMaterial color={theme.ink} transparent opacity={0.25} />
        </lineSegments>
      )}
    </group>
  );
}
