import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Label, formatNumber } from '../../kit';
import { theme } from '../../theme';
import type { RunValue } from './pythonRunner';

/** Layout in world units (no Frame: the stage shows objects, not a graph). */
const COLUMNS = 6;
const SPACING = 0.95;
const MAX_COINS = 40;
/** 31 coins fill about 3 world units. */
const STEP = 3 / 31;
const COIN_HEIGHT = STEP * 0.78;
const COIN_RADIUS = 0.3;
const FLOOR_Y = -1.55;
/** Stagger: delay between two coins of a column, delay between columns, rise time of one coin. */
const COIN_DELAY = 0.035;
const COLUMN_DELAY = 0.12;
const RISE_TIME = 0.28;
const RISE_DROP = 0.6;

const columnX = (c: number) => (c - (COLUMNS - 1) / 2) * SPACING;

/** Number of coins drawn for one returned value (non-numbers draw nothing). */
export function coinCount(v: RunValue | undefined): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(MAX_COINS, Math.round(v)));
}

export function displayValue(v: RunValue): string {
  return typeof v === 'number' ? formatNumber(v) : v;
}

interface CoinColumnsProps {
  expected: readonly number[];
  /** Values returned by the learner's function, or null before the first run. */
  values: RunValue[] | null;
  /** Changes on every new result, so that the same values rise again after a new run. */
  runSerial: number;
}

/** Ghost outline of the expected height: a thin wire box. */
function Ghost({ x, count }: { x: number; count: number }) {
  const h = Math.max(count * STEP, 0.02);
  const geometry = useMemo(() => new THREE.EdgesGeometry(new THREE.BoxGeometry(COIN_RADIUS * 2.3, h, COIN_RADIUS * 2.3)), [h]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <lineSegments geometry={geometry} position={[x, FLOOR_Y + h / 2, 0]}>
      <lineBasicMaterial color={theme.line} />
    </lineSegments>
  );
}

/** All coins of the six columns, in ONE InstancedMesh, animated with useFrame. */
function Coins({ values, runSerial }: { values: RunValue[] | null; runSerial: number }) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const counts = useMemo(() => Array.from({ length: COLUMNS }, (_, c) => coinCount(values?.[c])), [values]);
  const startRef = useRef<number | null>(null);
  const restartRef = useRef(true);
  const doneRef = useRef(false);
  const tmp = useMemo(() => new THREE.Object3D(), []);

  // A new result restarts the animation (the start time is read from the clock in useFrame).
  useEffect(() => {
    restartRef.current = true;
    doneRef.current = false;
  }, [counts, runSerial]);

  useFrame(({ clock }) => {
    const mesh = meshRef.current;
    if (!mesh || doneRef.current) return;
    if (restartRef.current) {
      startRef.current = clock.elapsedTime;
      restartRef.current = false;
    }
    const t = clock.elapsedTime - (startRef.current ?? 0);
    let allDone = true;
    for (let c = 0; c < COLUMNS; c++) {
      for (let i = 0; i < MAX_COINS; i++) {
        const index = c * MAX_COINS + i;
        if (i >= counts[c]) {
          tmp.position.set(0, -100, 0);
          tmp.scale.set(0, 0, 0);
        } else {
          const local = (t - c * COLUMN_DELAY - i * COIN_DELAY) / RISE_TIME;
          const k = Math.min(1, Math.max(0, local));
          if (k < 1) allDone = false;
          const ease = 1 - Math.pow(1 - k, 3);
          const y = FLOOR_Y + COIN_HEIGHT / 2 + i * STEP - (1 - ease) * RISE_DROP;
          tmp.position.set(columnX(c), y, 0);
          const s = k <= 0 ? 0 : 1;
          tmp.scale.set(s, s, s);
        }
        tmp.updateMatrix();
        mesh.setMatrixAt(index, tmp.matrix);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (allDone) doneRef.current = true;
  });

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, COLUMNS * MAX_COINS]} frustumCulled={false}>
      <cylinderGeometry args={[COIN_RADIUS, COIN_RADIUS, COIN_HEIGHT, 28]} />
      <meshStandardMaterial color={theme.yellow} roughness={0.55} metalness={0.1} />
    </instancedMesh>
  );
}

/** Six columns n = 1..6 on a floor: expected heights as ghosts, returned values as coin stacks. */
export function CoinColumns({ expected, values, runSerial }: CoinColumnsProps) {
  return (
    <group>
      {/* Floor */}
      <mesh position={[0, FLOOR_Y - 0.03, 0]}>
        <boxGeometry args={[COLUMNS * SPACING + 0.4, 0.06, 1.4]} />
        <meshStandardMaterial color={theme.card} />
      </mesh>
      {expected.map((e, c) => (
        <Ghost key={c} x={columnX(c)} count={Math.min(e, MAX_COINS)} />
      ))}
      <Coins values={values} runSerial={runSerial} />
      {expected.map((_, c) => (
        <Label key={`n${c}`} position={[columnX(c), FLOOR_Y - 0.22, 0.75]} fontSize={0.15}>
          {`n = ${c + 1}`}
        </Label>
      ))}
      {values?.map((v, c) =>
        c < COLUMNS ? (
          <Label
            key={`v${c}`}
            position={[columnX(c), FLOOR_Y + Math.max(coinCount(v), 0) * STEP + 0.22, 0]}
            fontSize={0.17}
            fontWeight={600}
          >
            {displayValue(v).slice(0, 10)}
          </Label>
        ) : null,
      )}
    </group>
  );
}
