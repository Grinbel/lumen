import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  Arrow,
  ExerciseCard,
  Frame,
  Handle,
  Label,
  SliderInput,
  Stage,
  Tex,
  formatNumber,
  useFrameApi,
  type SceneDefinition,
  type SceneStatus,
  type Vec3,
} from '../../kit';
import { theme } from '../../theme';

const TOOLS = ['Frame', 'Arrow', 'Handle', 'SliderInput', 'Tex'];

// ---------------------------------------------------------------------------
// Physics (arbitrary units, k = 1). Pure functions, easy to read and test.
// ---------------------------------------------------------------------------

type P2 = [number, number];
interface Charge {
  q: number;
  r: P2;
}

/** Field of one charge at p: q (p - r) / |p - r|^3. Infinite at the charge itself. */
function fieldOf(p: P2, c: Charge): P2 {
  const dx = p[0] - c.r[0];
  const dy = p[1] - c.r[1];
  const d2 = dx * dx + dy * dy;
  const inv = c.q / (d2 * Math.sqrt(d2));
  return [dx * inv, dy * inv];
}

/** Total field at p: the vector sum of every charge's field. */
function fieldAt(p: P2, charges: Charge[]): P2 {
  let ex = 0;
  let ey = 0;
  for (const c of charges) {
    const [x, y] = fieldOf(p, c);
    ex += x;
    ey += y;
  }
  return [ex, ey];
}

/**
 * The point between two charges of the same sign where their fields cancel:
 * at distance d·√q1 / (√q1 + √q2) from charge 1, along the line joining them.
 */
function nullPoint(charges: Charge[]): P2 {
  const [c1, c2] = charges;
  const s1 = Math.sqrt(c1.q);
  const t = s1 / (s1 + Math.sqrt(c2.q));
  return [c1.r[0] + (c2.r[0] - c1.r[0]) * t, c1.r[1] + (c2.r[1] - c1.r[1]) * t];
}

if (import.meta.env.DEV) {
  const cs: Charge[] = [
    { q: 1, r: [-3, 0] },
    { q: 4, r: [3, 0] },
  ];
  const n = nullPoint(cs);
  console.assert(Math.abs(n[0] + 1) < 1e-9 && Math.abs(n[1]) < 1e-9, 'electric-field: nullPoint should be (-1, 0)', n);
  const e = fieldAt(n, cs);
  console.assert(Math.hypot(e[0], e[1]) < 1e-9, 'electric-field: field at the null point should be ~0', e);
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const X_DOM: P2 = [-5, 5];
const Y_DOM: P2 = [-3.5, 3.5];
/** World size of the frame: 0.56 world unit per data unit on both axes (same scale, round charges). */
const FRAME_SIZE: [number, number] = [5.6, 3.92];

const Q1 = 1;
const START_C1: P2 = [-3, 0];
const START_C2: P2 = [3, 0];
const START_Q2 = 4;
const START_PROBE: P2 = [0, 2];

const MIN_SEPARATION = 1.5;
/** Push-out radius of the drag constraint: larger than MIN_SEPARATION so that snapping (0.1) cannot undo it. */
const PUSH_RADIUS = 1.58;
const CHARGE_BOUNDS = { x: [-4.5, 4.5] as P2, y: [-3, 3] as P2 };

const TOLERANCE = 0.15;
const SIDE_DISTANCE = 0.6;

/** Data length of the probe arrows per unit of |E|; clamped to PROBE_MAX. */
const PROBE_SCALE = 4;
const PROBE_MAX = 1.6;
const PROBE_MIN = 0.08;

// Grid of field arrows.
const NX = 15;
const NY = 11;
const COUNT = NX * NY;
const GRID_ARROW = 0.42; // data units, fixed: the arrow shows the direction only
const GRID_SKIP = 0.45; // no arrow this close to a charge
const LOG_MIN = -1.7; // log10 |E| mapped to the faintest arrow
const LOG_MAX = 1.0; // log10 |E| mapped to the strongest arrow
const ALPHA_MIN = 0.12;
const ALPHA_MAX = 0.9;

// ---------------------------------------------------------------------------
// Answer check (pure)
// ---------------------------------------------------------------------------

/** Distance from p to the segment [a, b]. */
function distToSegment(p: P2, a: P2, b: P2): number {
  const ux = b[0] - a[0];
  const uy = b[1] - a[1];
  const len2 = ux * ux + uy * uy;
  const t = len2 > 0 ? Math.min(1, Math.max(0, ((p[0] - a[0]) * ux + (p[1] - a[1]) * uy) / len2)) : 0;
  return Math.hypot(p[0] - (a[0] + t * ux), p[1] - (a[1] + t * uy));
}

function check(probe: P2, charges: Charge[]): { status: SceneStatus; hint: string } {
  const n = nullPoint(charges);
  if (Math.hypot(probe[0] - n[0], probe[1] - n[1]) <= TOLERANCE) {
    const equal = Math.abs(charges[0].q - charges[1].q) < 1e-9;
    return {
      status: 'correct',
      hint: equal
        ? 'Oui : les deux champs se compensent, exactement au milieu.'
        : 'Oui : les deux champs se compensent, plus près de la petite charge.',
    };
  }
  // The segment (not the infinite line): behind a charge, its own field dominates, which the next hints cover.
  if (distToSegment(probe, charges[0].r, charges[1].r) > SIDE_DISTANCE) {
    return { status: 'wrong', hint: 'Le champ pousse encore sur le côté : rapproche-toi de la ligne entre les charges.' };
  }
  const e1 = fieldOf(probe, charges[0]);
  const e2 = fieldOf(probe, charges[1]);
  return Math.hypot(e1[0], e1[1]) > Math.hypot(e2[0], e2[1])
    ? { status: 'wrong', hint: "Ici, q₁ l'emporte : éloigne-toi d'elle." }
    : { status: 'wrong', hint: "Ici, q₂ l'emporte : éloigne-toi d'elle." };
}

// ---------------------------------------------------------------------------
// 3D pieces
// ---------------------------------------------------------------------------

/** Grid sample points, at the centres of NX × NY cells covering the frame. */
const SAMPLES: P2[] = (() => {
  const out: P2[] = [];
  const dx = (X_DOM[1] - X_DOM[0]) / NX;
  const dy = (Y_DOM[1] - Y_DOM[0]) / NY;
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) out.push([X_DOM[0] + (i + 0.5) * dx, Y_DOM[0] + (j + 0.5) * dy]);
  return out;
})();

const WHITE = new THREE.Color(theme.card);
const MUTED = new THREE.Color(theme.muted);
const BLUE = new THREE.Color(theme.blue);

/**
 * The field as a grid of fixed-length arrows (direction only; magnitude -> colour/opacity).
 *
 * Why not 165 kit <Arrow>s: each kit Arrow is a group with two meshes and its own cylinder and
 * cone geometries, rebuilt by React on every drag frame (330 meshes and geometries per frame),
 * and it has no opacity prop. Instead: TWO InstancedMeshes (shafts = thin boxes, heads = cones),
 * whose instance matrices and colours are rewritten in a layout effect when the charges change.
 * Per-instance opacity is not available on an InstancedMesh, so "opacity" is simulated by blending
 * the colour towards the card's white background (the stage is transparent over a white card).
 * The Frame's data -> world mapping is replicated through useFrameApi().
 */
function FieldGrid({ charges }: { charges: Charge[] }) {
  const f = useFrameApi();
  const shafts = useRef<THREE.InstancedMesh>(null);
  const heads = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    const sm = shafts.current;
    const hm = heads.current;
    if (!sm || !hm) return;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    const base = new THREE.Color();
    // World lengths (the frame has the same scale on x and y).
    const L = Math.abs(f.sx(GRID_ARROW) - f.sx(0));
    const head = L * 0.38;
    const headRadius = L * 0.16;
    const shaft = L - head;
    const thick = L * 0.07;
    const z = 0.02; // just above the grid lines

    SAMPLES.forEach((p, i) => {
      const tooClose = charges.some((c) => Math.hypot(p[0] - c.r[0], p[1] - c.r[1]) < GRID_SKIP);
      const e = fieldAt(p, charges);
      const mag = Math.hypot(e[0], e[1]);
      if (tooClose || !(mag > 1e-12) || !Number.isFinite(mag)) {
        dummy.position.set(0, 0, 0);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(0, 0, 0);
        dummy.updateMatrix();
        sm.setMatrixAt(i, dummy.matrix);
        hm.setMatrixAt(i, dummy.matrix);
        sm.setColorAt(i, WHITE);
        hm.setColorAt(i, WHITE);
        return;
      }
      const ux = e[0] / mag;
      const uy = e[1] / mag;
      const c = f.toWorld([p[0], p[1], z]);
      // Tail so that the arrow is centred on the sample point.
      const tx = c.x - (ux * L) / 2;
      const ty = c.y - (uy * L) / 2;
      const angle = Math.atan2(uy, ux) - Math.PI / 2; // the geometries point along +y

      dummy.rotation.set(0, 0, angle);
      dummy.position.set(tx + (ux * shaft) / 2, ty + (uy * shaft) / 2, c.z);
      dummy.scale.set(thick, shaft, thick);
      dummy.updateMatrix();
      sm.setMatrixAt(i, dummy.matrix);

      dummy.position.set(tx + ux * (shaft + head / 2), ty + uy * (shaft + head / 2), c.z);
      dummy.scale.set(headRadius, head, headRadius);
      dummy.updateMatrix();
      hm.setMatrixAt(i, dummy.matrix);

      const t = Math.min(1, Math.max(0, (Math.log10(mag) - LOG_MIN) / (LOG_MAX - LOG_MIN)));
      const alpha = ALPHA_MIN + (ALPHA_MAX - ALPHA_MIN) * t;
      base.lerpColors(MUTED, BLUE, t);
      color.lerpColors(WHITE, base, alpha);
      sm.setColorAt(i, color);
      hm.setColorAt(i, color);
    });
    sm.instanceMatrix.needsUpdate = true;
    hm.instanceMatrix.needsUpdate = true;
    if (sm.instanceColor) sm.instanceColor.needsUpdate = true;
    if (hm.instanceColor) hm.instanceColor.needsUpdate = true;
  }, [charges, f]);

  return (
    <>
      <instancedMesh ref={shafts} args={[undefined, undefined, COUNT]} frustumCulled={false}>
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial color="#ffffff" />
      </instancedMesh>
      <instancedMesh ref={heads} args={[undefined, undefined, COUNT]} frustumCulled={false}>
        {/* Unit cone (radius 1, height 1), scaled per instance. */}
        <coneGeometry args={[1, 1, 12]} />
        <meshBasicMaterial color="#ffffff" />
      </instancedMesh>
    </>
  );
}

/** Field vector scaled for display at the probe, or null when too small to draw. */
function displayVector(e: P2): P2 | null {
  const mag = Math.hypot(e[0], e[1]);
  if (!Number.isFinite(mag)) return null;
  const len = Math.min(mag * PROBE_SCALE, PROBE_MAX);
  if (len < PROBE_MIN) return null;
  return [(e[0] / mag) * len, (e[1] / mag) * len];
}

/** The kit Arrow has no opacity: a "low opacity" pink is simulated by blending towards the white card. */
const PALE_PINK = `#${new THREE.Color(theme.card).lerp(new THREE.Color(theme.pink), 0.5).getHexString()}`;

function ProbeArrows({ probe, charges }: { probe: P2; charges: Charge[] }) {
  const total = displayVector(fieldAt(probe, charges));
  const parts = charges.map((c) => displayVector(fieldOf(probe, c)));
  return (
    <>
      {parts.map((v, i) =>
        v ? (
          <Arrow key={i} from={[probe[0], probe[1], 0.04]} to={[probe[0] + v[0], probe[1] + v[1], 0.04]} color={PALE_PINK} width={0.012} headSize={0.1} />
        ) : null,
      )}
      {total && <Arrow from={[probe[0], probe[1], 0.08]} to={[probe[0] + total[0], probe[1] + total[1], 0.08]} color={theme.yellow} width={0.032} />}
    </>
  );
}

// ---------------------------------------------------------------------------
// The exercise
// ---------------------------------------------------------------------------

/** Pushes p out of the disc of radius PUSH_RADIUS around `other` (drag constraint for a charge). */
function keepAway(other: P2) {
  return (p: Vec3): Vec3 => {
    const dx = p[0] - other[0];
    const dy = p[1] - other[1];
    const d = Math.hypot(dx, dy);
    if (d >= PUSH_RADIUS) return p;
    if (d < 1e-9) return [other[0] + PUSH_RADIUS, other[1], p[2]];
    return [other[0] + (dx / d) * PUSH_RADIUS, other[1] + (dy / d) * PUSH_RADIUS, p[2]];
  };
}

/** World radius of a charge's handle, growing slightly with its value. */
const chargeRadius = (q: number) => 0.08 + 0.025 * q;
/** Data offset of the « q₁ » / « q₂ » labels under a charge. */
const NAME_OFFSET = 0.85;

/**
 * « q₁ » / « q₂ » under a charge. Drawn as "q" plus a smaller, lower digit: the bundled Inter
 * latin subset probably has no subscript-digit glyphs (U+2081, U+2082).
 */
function ChargeName({ at, index }: { at: P2; index: '1' | '2' }) {
  const x = at[0];
  const y = at[1] - NAME_OFFSET;
  return (
    <>
      <Label position={[x - 0.06, y, 0.3]} color={theme.pink} fontWeight={600} fontSize={0.16} anchorX="right">
        q
      </Label>
      <Label position={[x - 0.04, y - 0.1, 0.3]} color={theme.pink} fontWeight={600} fontSize={0.11} anchorX="left">
        {index}
      </Label>
    </>
  );
}

function ElectricFieldExercise() {
  // ONE state, shared by the 3D handles and the DOM controls.
  const [c1, setC1] = useState<P2>(START_C1);
  const [c2, setC2] = useState<P2>(START_C2);
  const [q2, setQ2] = useState(START_Q2);
  const [probe, setProbe] = useState<P2>(START_PROBE);
  const [feedback, setFeedback] = useState<{ status: SceneStatus; hint?: string }>({ status: 'idle' });

  const charges = useMemo<Charge[]>(
    () => [
      { q: Q1, r: c1 },
      { q: q2, r: c2 },
    ],
    [c1, c2, q2],
  );

  const idle = () => setFeedback({ status: 'idle' });

  // Any change sends the exercise back to idle; a commit (release) checks the answer.
  const changeCharge = (which: 0 | 1, p: Vec3) => {
    const other = which === 0 ? c2 : c1;
    // Final guard: bounds and snap are applied after the constraint and could bring the charges too close.
    if (Math.hypot(p[0] - other[0], p[1] - other[1]) < MIN_SEPARATION) return;
    (which === 0 ? setC1 : setC2)([p[0], p[1]]);
    idle();
  };
  const changeQ2 = (v: number) => {
    setQ2(v);
    idle();
  };
  const changeProbe = (p: Vec3) => {
    setProbe([p[0], p[1]]);
    idle();
  };

  const commitProbe = (p: Vec3) => setFeedback(check([p[0], p[1]], charges));
  const commitCharges = () => setFeedback(check(probe, charges));
  const commitQ2 = (v: number) =>
    setFeedback(
      check(probe, [
        { q: Q1, r: c1 },
        { q: v, r: c2 },
      ]),
    );

  const reset = () => {
    setC1(START_C1);
    setC2(START_C2);
    setQ2(START_Q2);
    setProbe(START_PROBE);
    idle();
  };

  const e = fieldAt(probe, charges);
  const mag = Math.hypot(e[0], e[1]);
  const magText = Number.isFinite(mag) ? mag.toFixed(2).replace('.', '{,}') : String.raw`\infty`;

  const r1 = chargeRadius(Q1);
  const r2 = chargeRadius(q2);

  return (
    <ExerciseCard
      title="Champ électrique"
      tools={TOOLS}
      status={feedback.status}
      hint={feedback.hint}
      prompt={
        <>
          <p>Où le champ s'annule-t-il ? Place la sonde.</p>
          <Tex block>{String.raw`\vec{E} = \sum_i q_i\,\frac{\vec{r}-\vec{r}_i}{|\vec{r}-\vec{r}_i|^3}`}</Tex>
        </>
      }
      stage={
        <Stage
          camera="front"
          height={360}
          ariaLabel="Deux charges positives dans un plan, le champ électrique dessiné par une grille de flèches, et une sonde qui montre le champ en son point."
        >
          <Frame x={X_DOM} y={Y_DOM} size={FRAME_SIZE} tickCount={5}>
            <FieldGrid charges={charges} />

            <Handle
              position={c1}
              onChange={(p) => changeCharge(0, p)}
              onCommit={commitCharges}
              constrain={keepAway(c2)}
              bounds={CHARGE_BOUNDS}
              snap={0.1}
              color={theme.pink}
              radius={r1}
              ariaLabel="Charge q₁"
            />
            <Label position={[c1[0], c1[1], 0.3]} color={theme.card} fontWeight={600} fontSize={0.16}>
              +
            </Label>
            <ChargeName at={c1} index="1" />

            <Handle
              position={c2}
              onChange={(p) => changeCharge(1, p)}
              onCommit={commitCharges}
              constrain={keepAway(c1)}
              bounds={CHARGE_BOUNDS}
              snap={0.1}
              color={theme.pink}
              radius={r2}
              ariaLabel="Charge q₂"
            />
            <Label position={[c2[0], c2[1], 0.3]} color={theme.card} fontWeight={600} fontSize={0.16 + 0.02 * q2}>
              +
            </Label>
            <ChargeName at={c2} index="2" />

            <ProbeArrows probe={probe} charges={charges} />
            <Handle
              position={probe}
              onChange={changeProbe}
              onCommit={commitProbe}
              snap={0.05}
              color={theme.dark}
              ariaLabel="Sonde"
            />
          </Frame>
        </Stage>
      }
    >
      <SliderInput
        label={<Tex>{'q_2'}</Tex>}
        min={1}
        max={4}
        step={0.5}
        value={q2}
        onChange={changeQ2}
        onCommit={commitQ2}
        format={formatNumber}
      />
      <p>
        Champ à la sonde : <Tex>{String.raw`|\vec{E}| = ${magText}`}</Tex>
      </p>
      <div>
        <button type="button" onClick={reset}>
          Réinitialiser
        </button>
      </div>
    </ExerciseCard>
  );
}

const scene: SceneDefinition = {
  id: 'electric-field',
  title: 'Champ électrique',
  tools: TOOLS,
  Component: ElectricFieldExercise,
};

export default scene;
