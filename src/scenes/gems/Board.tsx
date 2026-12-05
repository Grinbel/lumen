import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Label } from '../../kit';
import { theme } from '../../theme';
import { COLS, ROWS, cellIndex, remaining, type World } from './interpreter';

// World layout: cell size 1, board centred on the origin, lying on the xz plane.
// Column c (1..5) -> x = c - 3 (left to right). Row r (1..3) -> z = r - 2: row 1 is the FARTHEST
// from the viewer, row 3 the nearest.
const cellX = (col: number) => col - (COLS + 1) / 2;
const cellZ = (row: number) => row - (ROWS + 1) / 2;

const TILE_TOP = 0.05;
const GEM_Y = 0.72;
const ROBOT_H = 0.36;

function Tiles() {
  const cells = [];
  for (let r = 1; r <= ROWS; r++)
    for (let c = 1; c <= COLS; c++)
      cells.push(
        <mesh key={`${r}-${c}`} position={[cellX(c), TILE_TOP / 2 + 0.01, cellZ(r)]}>
          <boxGeometry args={[0.92, TILE_TOP, 0.92]} />
          <meshBasicMaterial color={theme.dark} />
        </mesh>,
      );
  return (
    <group>
      {/* Light base plate: the gaps between the dark tiles read as grid lines. */}
      <mesh position={[0, 0.005, 0]}>
        <boxGeometry args={[COLS + 0.12, 0.01, ROWS + 0.12]} />
        <meshBasicMaterial color={theme.line} />
      </mesh>
      {cells}
    </group>
  );
}

function Gem({ row, col, collected }: { row: number; col: number; collected: boolean }) {
  const ref = useRef<THREE.Group>(null);
  const scale = useRef(1);
  const phase = (row * 7 + col * 3) * 0.37;
  useFrame(({ clock }, dt) => {
    const g = ref.current;
    if (!g) return;
    const target = collected ? 0 : 1;
    scale.current += (target - scale.current) * Math.min(1, dt * 12);
    if (Math.abs(scale.current - target) < 0.005) scale.current = target;
    const s = scale.current;
    g.visible = s > 0.01;
    g.scale.setScalar(Math.max(s, 0.001));
    g.rotation.y += dt * 1.1;
    g.position.y = GEM_Y + Math.sin(clock.elapsedTime * 2 + phase) * 0.05 + (1 - s) * 0.25;
  });
  return (
    <group ref={ref} position={[cellX(col), GEM_Y, cellZ(row)]}>
      <mesh>
        <octahedronGeometry args={[0.17, 0]} />
        <meshStandardMaterial color={theme.pink} flatShading roughness={0.4} />
      </mesh>
    </group>
  );
}

/** A box with rounded vertical edges and bevelled top/bottom, built with three only (no drei). */
function useRoundedBox(w: number, h: number, d: number, r: number, bevel: number) {
  const geometry = useMemo(() => {
    const iw = w - 2 * bevel;
    const id = d - 2 * bevel;
    const rr = Math.min(r, iw / 2, id / 2);
    const s = new THREE.Shape();
    s.moveTo(-iw / 2 + rr, -id / 2);
    s.lineTo(iw / 2 - rr, -id / 2);
    s.quadraticCurveTo(iw / 2, -id / 2, iw / 2, -id / 2 + rr);
    s.lineTo(iw / 2, id / 2 - rr);
    s.quadraticCurveTo(iw / 2, id / 2, iw / 2 - rr, id / 2);
    s.lineTo(-iw / 2 + rr, id / 2);
    s.quadraticCurveTo(-iw / 2, id / 2, -iw / 2, id / 2 - rr);
    s.lineTo(-iw / 2, -id / 2 + rr);
    s.quadraticCurveTo(-iw / 2, -id / 2, -iw / 2 + rr, -id / 2);
    const g = new THREE.ExtrudeGeometry(s, {
      depth: h - 2 * bevel,
      bevelEnabled: true,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: 3,
      curveSegments: 6,
    });
    g.center();
    g.rotateX(-Math.PI / 2); // extrusion axis (z) becomes the vertical (y)
    return g;
  }, [w, h, d, r, bevel]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return geometry;
}

interface Anim {
  fromX: number;
  fromZ: number;
  toX: number;
  toZ: number;
  start: number;
  dur: number;
  hop: number;
}

function Robot({ row, col, stepMs, bumpKey, resetKey }: { row: number; col: number; stepMs: number; bumpKey: number; resetKey: number }) {
  const ref = useRef<THREE.Group>(null);
  const body = useRoundedBox(0.5, ROBOT_H, 0.5, 0.1, 0.04);
  const pos = useRef({ x: cellX(col), z: cellZ(row) });
  const anim = useRef<Anim | null>(null);
  const bump = useRef<number | null>(null);

  // A new target cell: ease from the current displayed position.
  useLayoutEffect(() => {
    const toX = cellX(col);
    const toZ = cellZ(row);
    const p = pos.current;
    if (p.x === toX && p.z === toZ) return;
    const rowChange = Math.abs(toZ - p.z) > 0.01;
    anim.current = { fromX: p.x, fromZ: p.z, toX, toZ, start: performance.now(), dur: stepMs, hop: rowChange ? 0.35 : 0.06 };
  }, [row, col]);

  // Reset: snap (declared after the move effect so it wins in the same commit).
  useLayoutEffect(() => {
    anim.current = null;
    bump.current = null;
    pos.current = { x: cellX(col), z: cellZ(row) };
  }, [resetKey]);

  useEffect(() => {
    if (bumpKey > 0) bump.current = performance.now();
  }, [bumpKey]);

  useFrame(() => {
    const g = ref.current;
    if (!g) return;
    const now = performance.now();
    let y = 0;
    const a = anim.current;
    if (a) {
      const t = Math.min(1, (now - a.start) / a.dur);
      const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; // ease in-out
      pos.current = { x: a.fromX + (a.toX - a.fromX) * e, z: a.fromZ + (a.toZ - a.fromZ) * e };
      y = Math.sin(Math.PI * t) * a.hop;
      if (t >= 1) anim.current = null;
    }
    let shake = 0;
    if (bump.current !== null) {
      const t = (now - bump.current) / 420;
      if (t >= 1) bump.current = null;
      else shake = Math.sin(t * Math.PI * 5) * 0.09 * (1 - t);
    }
    g.position.set(pos.current.x + shake, TILE_TOP + 0.01 + ROBOT_H / 2 + y, pos.current.z);
  });

  return (
    <group ref={ref} position={[cellX(col), TILE_TOP + 0.01 + ROBOT_H / 2, cellZ(row)]}>
      <mesh geometry={body}>
        <meshStandardMaterial color={theme.blue} roughness={0.5} />
      </mesh>
      {/* Heading marker: a white wedge on the +x face, tip pointing +x. */}
      <mesh position={[0.3, 0.04, 0]} rotation={[0, 0, -Math.PI / 2]}>
        <coneGeometry args={[0.11, 0.18, 4]} />
        <meshStandardMaterial color={theme.card} roughness={0.6} />
      </mesh>
    </group>
  );
}

export interface BoardProps {
  world: World;
  stepMs: number;
  bumpKey: number;
  resetKey: number;
}

export function Board({ world, stepMs, bumpKey, resetKey }: BoardProps) {
  const left = remaining(world);
  const gems = [];
  for (let r = 1; r <= ROWS; r++)
    for (let c = 2; c <= COLS; c++) gems.push(<Gem key={`${r}-${c}`} row={r} col={c} collected={!world.gems[cellIndex(r, c)]} />);
  return (
    <group>
      <Tiles />
      {gems}
      <Robot row={world.row} col={world.col} stepMs={stepMs} bumpKey={bumpKey} resetKey={resetKey} />
      <Label position={[0, 1.15, cellZ(1) - 0.6]} fontSize={0.3} fontWeight={600}>
        {`${left} ${left > 1 ? 'restantes' : 'restante'}`}
      </Label>
    </group>
  );
}
