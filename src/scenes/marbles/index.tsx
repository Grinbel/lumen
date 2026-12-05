import { useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import {
  Curve,
  ExerciseCard,
  Frame,
  Handle,
  Label,
  Points,
  SliderInput,
  Stage,
  Tex,
  formatNumber,
  type SceneDefinition,
  type SceneStatus,
  type Vec,
} from '../../kit';
import { theme } from '../../theme';

const TOOLS = ['Frame', 'Points', 'Curve', 'Handle', 'SliderInput', 'Stage'];

// Model: V = WATER + PER_MARBLE * n, n in 0..MAX_N.
const WATER = 10;
const PER_MARBLE = 5;
const MAX_N = 8;
const TARGET_V = 40;
const V_MAX = 60;
const volume = (n: number) => WATER + PER_MARBLE * n;

/*
 * SHARED VERTICAL SCALE. The graph's y axis and the beaker use the same world mapping:
 * volume V sits at world y = BASE_Y + V * Y_PER_UNIT, on both sides. So V = 0 is the frame's
 * x axis AND the beaker's floor, V = 60 is the top of the frame AND the "60" graduation,
 * and the current graph point is level with the water surface (the link line is horizontal).
 */
const BASE_Y = -1.3;
const GRAPH_HEIGHT = 2.6;
const Y_PER_UNIT = GRAPH_HEIGHT / V_MAX;
const worldY = (v: number) => BASE_Y + v * Y_PER_UNIT;

// Left half: the graph.
const GRAPH_CENTER_X = -1.9;
const GRAPH_WIDTH = 3;
const GRAPH_ORIGIN: [number, number, number] = [GRAPH_CENTER_X - GRAPH_WIDTH / 2, BASE_Y, 0];
const graphWorldX = (n: number) => GRAPH_ORIGIN[0] + (n / MAX_N) * GRAPH_WIDTH;

// Right half: the beaker. Its wall rises a little above the 60 mark (headroom under the rim).
const BEAKER_X = 1.9;
const BEAKER_R = 0.8;
const BEAKER_H = 2.8;
const WATER_R = BEAKER_R * 0.96;
const MARBLE_R = 0.2;
const RIM_Y = BASE_Y + BEAKER_H;
const DROP_Y = RIM_Y + 0.6;
const FALL_TIME = 0.45; // seconds

/*
 * Hand-written packing (offsets from the beaker axis, y above the floor).
 * Layer 1: 4 marbles on a square (distance between neighbours 0.6 > 2r).
 * Layer 2: 4 marbles rotated 45°, resting in the hollows (centre distance to the layer-1
 * neighbours ≈ 0.41 > 2r). Every marble stays within 0.62 of the axis, inside WATER_R.
 */
const L2_DY = 0.25;
const SLOTS: [number, number, number][] = [
  [0.3, MARBLE_R, 0.3],
  [-0.3, MARBLE_R, 0.3],
  [-0.3, MARBLE_R, -0.3],
  [0.3, MARBLE_R, -0.3],
  [0.42, MARBLE_R + L2_DY, 0],
  [0, MARBLE_R + L2_DY, 0.42],
  [-0.42, MARBLE_R + L2_DY, 0],
  [0, MARBLE_R + L2_DY, -0.42],
];

/** Pure answer check, outside the component. */
function check(n: number): { status: SceneStatus; hint?: string } {
  if (n === 0) return { status: 'idle' };
  const v = volume(n);
  if (v === TARGET_V) return { status: 'correct', hint: "Oui : 10 d'eau, puis 5 par bille. Six billes font 40." };
  if (v < TARGET_V) return { status: 'wrong', hint: 'Le volume est encore sous 40.' };
  return { status: 'wrong', hint: 'Le volume dépasse 40.' };
}

/** One marble: mounts above the rim and falls (ease-in, like gravity) to its slot. */
function Marble({ slot }: { slot: [number, number, number] }) {
  const ref = useRef<THREE.Mesh>(null);
  const t = useRef(0);
  const targetY = BASE_Y + slot[1];
  // Initial position captured once, so re-renders never reset the fall.
  const [start] = useState<[number, number, number]>(() => [BEAKER_X + slot[0], DROP_Y, slot[2]]);
  useFrame((_, dt) => {
    const mesh = ref.current;
    if (!mesh || t.current >= 1) return;
    t.current = Math.min(1, t.current + dt / FALL_TIME);
    const e = t.current * t.current;
    mesh.position.y = DROP_Y + (targetY - DROP_Y) * e;
  });
  return (
    <mesh ref={ref} position={start}>
      <sphereGeometry args={[MARBLE_R, 24, 16]} />
      <meshLambertMaterial color={theme.pink} />
    </mesh>
  );
}

/** Water column: a unit-height cylinder scaled to the eased height. */
function Water({ v }: { v: number }) {
  const ref = useRef<THREE.Mesh>(null);
  const current = useRef(v * Y_PER_UNIT);
  useFrame((_, dt) => {
    const mesh = ref.current;
    if (!mesh) return;
    const target = v * Y_PER_UNIT;
    current.current += (target - current.current) * (1 - Math.exp(-dt * 7));
    if (Math.abs(target - current.current) < 1e-4) current.current = target;
    const h = Math.max(current.current, 1e-4);
    mesh.scale.y = h;
    mesh.position.y = BASE_Y + h / 2;
  });
  const h0 = Math.max(current.current, 1e-4);
  return (
    <mesh ref={ref} position={[BEAKER_X, BASE_Y + h0 / 2, 0]} scale={[1, h0, 1]} renderOrder={1}>
      <cylinderGeometry args={[WATER_R, WATER_R, 1, 48]} />
      <meshStandardMaterial color={theme.blue} transparent opacity={0.45} depthWrite={false} />
    </mesh>
  );
}

function Ring({ y }: { y: number }) {
  return (
    <mesh position={[BEAKER_X, y, 0]} rotation={[Math.PI / 2, 0, 0]}>
      <torusGeometry args={[BEAKER_R, 0.015, 8, 64]} />
      <meshBasicMaterial color={theme.muted} />
    </mesh>
  );
}

function Beaker({ n }: { n: number }) {
  const tickX = BEAKER_X + BEAKER_R;
  return (
    <group>
      {/* Glass: open cylinder, both faces, no depth write so the water and marbles show through. */}
      <mesh position={[BEAKER_X, BASE_Y + BEAKER_H / 2, 0]} renderOrder={2}>
        <cylinderGeometry args={[BEAKER_R, BEAKER_R, BEAKER_H, 48, 1, true]} />
        <meshStandardMaterial color="#ffffff" transparent opacity={0.18} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[BEAKER_X, BASE_Y + 0.002, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={2}>
        <circleGeometry args={[BEAKER_R, 48]} />
        <meshStandardMaterial color="#ffffff" transparent opacity={0.18} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
      <Ring y={RIM_Y} />
      <Ring y={BASE_Y} />
      {/* Graduations on the right side, on the shared vertical scale. */}
      {[20, 40, 60].map((g) => (
        <group key={g}>
          <Curve points={[[tickX, worldY(g), 0], [tickX + 0.15, worldY(g), 0]]} color={theme.muted} width={1.5} />
          <Label position={[tickX + 0.22, worldY(g), 0]} anchorX="left" fontSize={0.13} color={theme.muted}>
            {String(g)}
          </Label>
        </group>
      ))}
      <Water v={volume(n)} />
      {SLOTS.slice(0, n).map((s, i) => (
        <Marble key={i} slot={s} />
      ))}
    </group>
  );
}

function MarblesExercise() {
  // ONE state, shared by the 3D handle and the DOM slider.
  const [n, setN] = useState(0);
  const [feedback, setFeedback] = useState<{ status: SceneStatus; hint?: string }>({ status: 'idle' });

  const toN = (v: number) => Math.min(MAX_N, Math.max(0, Math.round(v)));
  const changeN = (v: number) => {
    setN(toN(v));
    setFeedback({ status: 'idle' });
  };
  const commitN = (v: number) => setFeedback(check(toN(v)));

  const v = volume(n);
  const data: Vec[] = Array.from({ length: n + 1 }, (_, i) => [i, volume(i)]);

  return (
    <ExerciseCard
      title="Graphe et volume"
      tools={TOOLS}
      status={feedback.status}
      hint={feedback.hint}
      prompt={<p>Combien de billes pour un volume total de 40 ?</p>}
      aside={feedback.status === 'correct' ? <Tex block>{String.raw`V = 10 + 5\,n`}</Tex> : undefined}
      stage={
        <Stage
          camera="orbit"
          height={360}
          view={{ position: [-3, 1.8, 10], target: [-0.5, 0.1, 0] }}
          ariaLabel="À gauche, un graphique du volume en fonction du nombre de billes ; à droite, un bécher d'eau où tombent les billes."
        >
          <Frame x={[0, MAX_N]} y={[0, V_MAX]} size={[GRAPH_WIDTH, GRAPH_HEIGHT]} origin={GRAPH_ORIGIN} labels={{ x: 'billes', y: 'volume' }}>
            <Curve points={[[0, TARGET_V], [MAX_N, TARGET_V]]} dashed color={theme.pink} width={2} />
            {n > 0 && <Curve points={[[n, 0], [n, v]]} dashed color={theme.muted} width={1.5} />}
            <Curve points={[[0, v], [n, v]]} dashed color={theme.muted} width={1.5} />
            <Points data={data} radius={0.05} highlight={n} />
            <Handle
              position={[n, v]}
              constrain={(p) => {
                const k = toN(p[0]);
                return [k, volume(k), 0];
              }}
              bounds={{ x: [0, MAX_N], y: [0, V_MAX] }}
              snap={1}
              color={theme.pink}
              onChange={(p) => changeN(p[0])}
              onCommit={(p) => commitN(p[0])}
              ariaLabel="Nombre de billes"
            />
          </Frame>
          {/* World space: the graph point and the water surface share worldY(v), so this line is level. */}
          <Curve points={[[graphWorldX(n), worldY(v), 0], [BEAKER_X - BEAKER_R, worldY(v), 0]]} dashed color={theme.blue} width={1.2} />
          <Beaker n={n} />
        </Stage>
      }
    >
      <SliderInput label="Billes" min={0} max={MAX_N} step={1} value={n} onChange={changeN} onCommit={commitN} format={(x) => formatNumber(x)} />
      <p>Volume total : {formatNumber(v)}</p>
    </ExerciseCard>
  );
}

const scene: SceneDefinition = {
  id: 'marbles',
  title: 'Graphe et volume',
  tools: TOOLS,
  Component: MarblesExercise,
};

export default scene;
