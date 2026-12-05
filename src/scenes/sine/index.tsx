import { memo, useEffect, useRef, useState } from 'react';
import {
  Arrow,
  Curve,
  ExerciseCard,
  Frame,
  Handle,
  Label,
  SliderInput,
  Stage,
  Tex,
  useFrameApi,
  type SceneDefinition,
  type SceneStatus,
  type Vec,
} from '../../kit';
import { theme } from '../../theme';

const TOOLS = ['Frame', 'Curve', 'Arrow', 'Handle', 'SliderInput', 'Tex'];

const STEP = Math.PI / 4; // x is snapped to multiples of pi/4
const MAX_K = 20; // 5pi = 20 steps
const X_MAX = MAX_K * STEP;
const FAR = 1.5; // data y of the back plane that carries the sine curve (the side view of the helix)
const ANIM_MS = 6000;
const CORRECT_K = 14; // 7pi/2
const FIRST_K = 6; // 3pi/2

// ---- Pure helpers -------------------------------------------------------------------------------

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));

/** k·pi/4 reduced to num·pi/den. */
function reduce(k: number): { num: number; den: number } {
  if (k === 0) return { num: 0, den: 1 };
  const g = gcd(k, 4);
  return { num: k / g, den: 4 / g };
}

/** k·pi/4 as plain text: « 0 », « π/4 », « 3π/2 », « 5π ». */
function piText(k: number): string {
  const { num, den } = reduce(k);
  if (num === 0) return '0';
  const top = num === 1 ? 'π' : `${num}π`;
  return den === 1 ? top : `${top}/${den}`;
}

/** k·pi/4 as LaTeX: 0, \pi, 3\pi, \tfrac{7\pi}{2}. */
function piTex(k: number): string {
  const { num, den } = reduce(k);
  if (num === 0) return '0';
  const top = num === 1 ? String.raw`\pi` : String.raw`${num}\pi`;
  return den === 1 ? top : String.raw`\tfrac{${top}}{${den}}`;
}

/** sin(k·pi/4) rounded to 2 decimals, without « -0 ». */
function sinValue(k: number): number {
  const v = Math.round(Math.sin(k * STEP) * 100) / 100;
  return v === 0 ? 0 : v;
}

/** French 2-decimal text with a true minus sign: « −0,71 ». */
const frText = (v: number) => v.toFixed(2).replace('.', ',').replace('-', '−');
/** French 2-decimal LaTeX: « -0{,}71 ». */
const frTex = (v: number) => v.toFixed(2).replace('.', '{,}');

/** Pure answer check on the integer step index. */
function check(k: number): { status: SceneStatus; hint: string } {
  if (k === CORRECT_K) return { status: 'correct', hint: 'Oui : un tour complet après la première fois, à 3π/2 + 2π.' };
  if (k === FIRST_K) return { status: 'wrong', hint: 'Ici, c’est la première fois. Continue.' };
  return { status: 'wrong', hint: `Ici sin(x) = ${frText(sinValue(k))}, pas −1.` };
}

// ---- Static geometry (module constants: stable identities, Curve memoises on them) --------------

const helix = (t: number): Vec => [t, Math.cos(t), Math.sin(t)];
const sideWave = (t: number): Vec => [t, FAR, Math.sin(t)];
const endCircle = (a: number): Vec => [0, Math.cos(a), Math.sin(a)];
const FULL: [number, number] = [0, X_MAX];
const TURN: [number, number] = [0, 2 * Math.PI];
const MINUS_ONE_LINE: Vec[] = [
  [0, FAR, -1],
  [X_MAX, FAR, -1],
];
const ZERO_LINE: Vec[] = [
  [0, FAR, 0],
  [X_MAX, FAR, 0],
];
const PI_TICKS: Vec[] = [1, 2, 3, 4, 5].flatMap((n) => [
  [n * Math.PI, FAR, -0.06] as Vec,
  [n * Math.PI, FAR, 0.06] as Vec,
]);
const PI_NAMES = ['π', '2π', '3π', '4π', '5π'];

/** A small sphere at a data point (inside the Frame). */
function Dot({ at, color, radius = 0.07 }: { at: Vec; color: string; radius?: number }) {
  const f = useFrameApi();
  return (
    <mesh position={f.toWorld(at)}>
      <sphereGeometry args={[radius, 20, 14]} />
      <meshLambertMaterial color={color} />
    </mesh>
  );
}

/** Static decorations: drawn once (stable props), never rebuilt when x changes. */
const StaticParts = memo(function StaticParts() {
  return (
    <>
      <Curve fn={helix} domain={FULL} samples={480} color={theme.muted} width={1.5} />
      <Curve fn={endCircle} domain={TURN} samples={96} color={theme.muted} width={1.5} />
      <Curve points={ZERO_LINE} color={theme.line} width={1.2} />
      <Curve points={MINUS_ONE_LINE} dashed color={theme.muted} width={1.2} />
      {/* Ticks and names at k·pi on the back plane (the side view of the helix). */}
      {PI_NAMES.map((name, i) => (
        <group key={name}>
          <Curve points={[PI_TICKS[2 * i], PI_TICKS[2 * i + 1]]} color={theme.ink} width={1.2} />
          <Label position={[(i + 1) * Math.PI, FAR, -1.32]} color={theme.muted} fontSize={0.13}>
            {name}
          </Label>
        </group>
      ))}
      <Label position={[-0.35, FAR, -1]} color={theme.muted} fontSize={0.12} anchorX="right">
        −1
      </Label>
    </>
  );
});

// ---- The exercise -------------------------------------------------------------------------------

function SineExercise() {
  // ONE state, in step units (x = t·pi/4). Integer except while the animation plays.
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [feedback, setFeedback] = useState<{ status: SceneStatus; hint?: string }>({ status: 'idle' });
  const raf = useRef<number | null>(null);

  const stopAnimation = () => {
    if (raf.current !== null) cancelAnimationFrame(raf.current);
    raf.current = null;
    setPlaying(false);
  };
  useEffect(() => () => {
    if (raf.current !== null) cancelAnimationFrame(raf.current);
  }, []);

  const changeK = (k: number) => {
    stopAnimation();
    setT(Math.min(MAX_K, Math.max(0, Math.round(k))));
    setFeedback({ status: 'idle' });
  };
  const commitK = (k: number) => setFeedback(check(Math.round(k)));

  const play = () => {
    if (playing) {
      stopAnimation();
      setT((v) => Math.round(v));
      return;
    }
    stopAnimation();
    setFeedback({ status: 'idle' });
    setPlaying(true);
    const start = performance.now();
    const tick = (now: number) => {
      const u = Math.min(1, (now - start) / ANIM_MS);
      setT(u * MAX_K);
      if (u < 1) raf.current = requestAnimationFrame(tick);
      else {
        raf.current = null;
        setPlaying(false);
      }
    };
    raf.current = requestAnimationFrame(tick);
  };

  const x = t * STEP;
  const k = Math.round(t);
  const c = Math.cos(x);
  const s = Math.sin(x);
  const P: Vec = [x, c, s];
  const S: Vec = [x, FAR, s];
  const traced: [number, number] = [0, x];
  const rest: [number, number] = [x, X_MAX];

  return (
    <ExerciseCard
      title="Ondes"
      tools={TOOLS}
      status={feedback.status}
      hint={feedback.hint}
      prompt={
        <>
          <p>
            Quand <Tex>{String.raw`\sin(x)`}</Tex> vaut-il <Tex>{'-1'}</Tex> pour la 2ᵉ fois ?
          </p>
          <p>
            Le point rose tourne sur le cercle unité pendant que <Tex>{'x'}</Tex> avance. Fais tourner la vue : de côté, c’est
            une onde ; de bout, c’est un cercle.
          </p>
        </>
      }
      stage={
        <Stage
          camera="orbit"
          height={360}
          view={{ position: [1.8, 2.2, 9.1], target: [0, 0, 0] }}
          ariaLabel="Une hélice qui s’enroule autour de l’axe des x. Vue de côté, son ombre sur le plan du fond est la courbe de sin(x) ; vue de bout, c’est le cercle unité. Un point rose parcourt l’hélice selon x."
        >
          <Frame x={[0, X_MAX]} y={[-1.5, 1.5]} z={[-1.5, 1.5]} size={[6, 3, 3]} grid={false} tickCount={1} labels={{ x: 'x', y: 'cos', z: 'sin' }}>
            <StaticParts />
            {/* The sine curve on the back plane: traced part in blue, the rest faint. */}
            {x > 1e-6 && <Curve fn={sideWave} domain={traced} samples={Math.max(4, Math.ceil(t * 12))} color={theme.blue} width={3} />}
            {x < X_MAX - 1e-6 && (
              <Curve fn={sideWave} domain={rest} samples={Math.max(4, Math.ceil((MAX_K - t) * 12))} color={theme.line} width={2} />
            )}
            {/* The rotating radius and the current point on the helix. */}
            <Arrow from={[x, 0, 0]} to={P} color={theme.pink} width={0.014} />
            <Dot at={P} color={theme.pink} radius={0.08} />
            <Curve points={[P, S]} dashed color={theme.pink} width={1.5} />
            {/* The same angle on the end circle. */}
            <Arrow from={[0, 0, 0]} to={[0, c, s]} color={theme.pink} width={0.012} />
            <Dot at={[0, c, s]} color={theme.pink} radius={0.06} />
            {/* The shadow S on the sine curve: drag it along x. */}
            <Handle
              position={S}
              constrain="x"
              bounds={{ x: [0, X_MAX] }}
              snap={STEP}
              onChange={(p) => changeK(p[0] / STEP)}
              onCommit={(p) => commitK(p[0] / STEP)}
              ariaLabel="Valeur de x"
            />
          </Frame>
        </Stage>
      }
    >
      <SliderInput label={<Tex>{'x'}</Tex>} min={0} max={MAX_K} step={1} value={t} onChange={changeK} onCommit={commitK} format={(v) => piText(Math.round(v))} />
      <Tex block>{String.raw`\sin\left(${piTex(k)}\right) = ${frTex(sinValue(k))}`}</Tex>
      <div>
        <button
          type="button"
          onClick={play}
          aria-pressed={playing}
          style={{
            font: 'inherit',
            padding: '6px 14px',
            borderRadius: 6,
            border: `1px solid ${theme.blue}`,
            background: playing ? theme.blue : theme.card,
            color: playing ? theme.card : theme.blue,
            cursor: 'pointer',
          }}
        >
          {playing ? 'Arrêter' : 'Animer'}
        </button>
      </div>
    </ExerciseCard>
  );
}

const scene: SceneDefinition = {
  id: 'sine',
  title: 'Ondes',
  tools: TOOLS,
  Component: SineExercise,
};

export default scene;
