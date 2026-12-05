import { useEffect, useMemo, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import * as THREE from 'three';
import { Curve, ExerciseCard, Handle, Label, Stage, Tex, type SceneDefinition, type SceneStatus, type Vec3 } from '../../kit';
import { theme } from '../../theme';

const TOOLS = ['Stage', 'Handle', 'Curve', 'Label', 'Tex'];

type P2 = [number, number];

/** Visible box (world units, no Frame: the stage works in world coordinates). */
const BOX_X: [number, number] = [-2.2, 2.2];
const BOX_Y: [number, number] = [-1.8, 1.8];
const MIN_ANGLE = 40;
const MAX_ANGLE = 165;
const MIN_EDGE = 0.3;
const NAMES = ['A', 'B', 'C', 'D', 'E'];
const SECTOR_COLORS = [theme.blue, theme.yellow, theme.green, theme.red, theme.pink];
const SECTOR_RADIUS = 0.42;
const LABEL_DIST = 0.75;
const MISSING = 4; // vertex E

/** Three valid starting pentagons, counter-clockwise (angles checked: all between 87° and 126°). */
const STARTS: P2[][] = [
  [[-1.9, -1.4], [1.6, -1.6], [2.0, 0.6], [0.2, 1.7], [-1.7, 0.9]],
  [[-1.5, -1.6], [1.9, -0.9], [1.3, 1.5], [-0.6, 1.6], [-2.0, -0.2]],
  [[-0.8, -1.7], [2.0, -1.2], [1.6, 1.0], [-0.9, 1.7], [-2.1, 0.1]],
];

const TAU = Math.PI * 2;
const deg = (r: number) => (r * 180) / Math.PI;

/** Per vertex: direction of the outgoing edge (thetaStart) and interior angle (thetaLength), radians. CCW polygon. */
function vertexAngles(pts: P2[]): { start: number; length: number }[] {
  const n = pts.length;
  return pts.map((v, i) => {
    const next = pts[(i + 1) % n];
    const prev = pts[(i - 1 + n) % n];
    const a1 = Math.atan2(next[1] - v[1], next[0] - v[0]);
    const a2 = Math.atan2(prev[1] - v[1], prev[0] - v[0]);
    // Interior lies to the left of each edge: sweep CCW from the outgoing edge to the incoming one.
    const length = (((a2 - a1) % TAU) + TAU) % TAU;
    return { start: a1, length };
  });
}

/**
 * Pure check: strictly convex (every cross product positive, i.e. counter-clockwise left turns),
 * simple (interior angles sum to 540°, which rules out a star pentagon), no tiny edge,
 * every interior angle in [40°, 165°].
 */
function isValidPentagon(pts: P2[]): boolean {
  if (pts.length !== 5) return false;
  for (let i = 0; i < 5; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % 5];
    const c = pts[(i + 2) % 5];
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) < MIN_EDGE) return false;
    const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (!(cross > 0)) return false;
  }
  const angles = vertexAngles(pts).map((a) => deg(a.length));
  if (angles.some((a) => a < MIN_ANGLE || a > MAX_ANGLE)) return false;
  const sum = angles.reduce((s, a) => s + a, 0);
  return Math.abs(sum - 540) < 1e-6;
}

if (import.meta.env.DEV) {
  for (const s of STARTS) console.assert(isValidPentagon(s), '[missing-angle] start shape should be valid', s);
  console.assert(!isValidPentagon([...STARTS[0]].reverse()), '[missing-angle] clockwise must be rejected');
  // Concave: D pushed inside towards the centre.
  console.assert(
    !isValidPentagon([[-1.9, -1.4], [1.6, -1.6], [2.0, 0.6], [0.2, 0.0], [-1.7, 0.9]]),
    '[missing-angle] concave must be rejected',
  );
  // Pentagram (vertices of a regular pentagon taken two by two): all left turns but self-intersecting.
  const star: P2[] = [0, 2, 4, 1, 3].map((k) => [1.5 * Math.cos(Math.PI / 2 + (k * TAU) / 5), 1.5 * Math.sin(Math.PI / 2 + (k * TAU) / 5)]);
  console.assert(!isValidPentagon(star), '[missing-angle] star must be rejected');
  // Nearly flat vertex (about 175° at C).
  console.assert(
    !isValidPentagon([[-2, -1.5], [0, -1.6], [2, -1.5], [1, 1.5], [-1, 1.5]]),
    '[missing-angle] flat angle must be rejected',
  );
  console.assert(!isValidPentagon([[0, 0], [1, 0]]), '[missing-angle] wrong vertex count must be rejected');
}

/** Moves vertex i towards `target`; if the target is invalid, slides as far as possible along the way. */
function moveVertex(pts: P2[], i: number, target: P2): P2[] | null {
  const at = (t: number): P2[] => {
    const next = pts.slice();
    next[i] = [pts[i][0] + (target[0] - pts[i][0]) * t, pts[i][1] + (target[1] - pts[i][1]) * t];
    return next;
  };
  const full = at(1);
  if (isValidPentagon(full)) return full;
  let lo = 0;
  let hi = 1;
  for (let k = 0; k < 14; k++) {
    const mid = (lo + hi) / 2;
    if (isValidPentagon(at(mid))) lo = mid;
    else hi = mid;
  }
  return lo > 1e-3 ? at(lo) : null; // null: keep the previous position
}

/** Parses « 108 », « 108° », « 108,0 ». Returns null when it is not a number. */
function parseDegrees(s: string): number | null {
  const t = s.trim().replace(/°$/, '').trim().replace(',', '.');
  if (t === '') return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

function PolygonFill({ pts }: { pts: P2[] }) {
  const geometry = useMemo(() => {
    const shape = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
    return new THREE.ShapeGeometry(shape);
  }, [pts]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh geometry={geometry} renderOrder={0}>
      <meshBasicMaterial color={theme.blue} transparent opacity={0.08} depthWrite={false} side={THREE.DoubleSide} />
    </mesh>
  );
}

function Sector({ center, start, length, color }: { center: P2; start: number; length: number; color: string }) {
  return (
    <mesh position={[center[0], center[1], 0.01]} renderOrder={1}>
      <circleGeometry args={[SECTOR_RADIUS, 40, start, length]} />
      <meshBasicMaterial color={color} transparent opacity={0.35} depthWrite={false} side={THREE.DoubleSide} />
    </mesh>
  );
}

const inputStyle: CSSProperties = {
  font: 'inherit',
  width: '6.5em',
  padding: '6px 8px',
  border: `1px solid ${theme.line}`,
  borderRadius: 6,
  background: theme.card,
  color: theme.ink,
  minHeight: 36,
};
const buttonStyle: CSSProperties = {
  font: 'inherit',
  padding: '6px 14px',
  borderRadius: 6,
  border: `1px solid ${theme.ink}`,
  background: theme.ink,
  color: theme.card,
  cursor: 'pointer',
  minHeight: 36,
};
const secondaryButtonStyle: CSSProperties = { ...buttonStyle, background: theme.card, color: theme.ink, borderColor: theme.line };

function MissingAngleExercise() {
  // ONE state for the pentagon, shared by the 3D handles and their keyboard controls.
  const [startIndex, setStartIndex] = useState(0);
  const [pts, setPts] = useState<P2[]>(STARTS[0]);
  const [answer, setAnswer] = useState('');
  const [wrongCount, setWrongCount] = useState(0);
  const [solved, setSolved] = useState(false);
  const [feedback, setFeedback] = useState<{ status: SceneStatus; hint?: string }>({ status: 'idle' });

  const angles = useMemo(() => vertexAngles(pts), [pts]);
  // The four known angles, rounded; the expected answer is DEFINED from them so the screen always adds up.
  const shown = angles.map((a) => Math.round(deg(a.length)));
  const knownSum = shown.reduce((s, v, i) => (i === MISSING ? s : s + v), 0);
  const expected = 540 - knownSum;
  const values = shown.map((v, i) => (i === MISSING ? expected : v));

  const changeVertex = (i: number, p: Vec3) => {
    const next = moveVertex(pts, i, [p[0], p[1]]);
    if (!next) return;
    setPts(next);
    // Exception to the back-to-idle rule: after success the learner explores freely,
    // the five live angles keep summing to 540°, so the status stays 'correct'.
    if (!solved) setFeedback({ status: 'idle' });
  };

  const changeAnswer = (s: string) => {
    setAnswer(s);
    if (!solved) setFeedback({ status: 'idle' });
  };

  const check = (e?: FormEvent) => {
    e?.preventDefault();
    if (solved) return;
    const v = parseDegrees(answer);
    if (v === null) {
      setFeedback({ status: 'wrong', hint: 'Écris un nombre de degrés.' });
      return;
    }
    if (v === expected) {
      setSolved(true);
      setFeedback({ status: 'correct', hint: "Oui : les cinq angles d'un pentagone font toujours 540°." });
      return;
    }
    const count = wrongCount + 1;
    setWrongCount(count);
    setFeedback({
      status: 'wrong',
      hint: count === 1 ? 'Pas encore. Que remarques-tu si tu additionnes les angles ?' : 'Pas encore. La somme des cinq angles ne change jamais.',
    });
  };

  const newFigure = () => {
    const k = (startIndex + 1) % STARTS.length;
    setStartIndex(k);
    setPts(STARTS[k]);
    setAnswer('');
    setWrongCount(0);
    setSolved(false);
    setFeedback({ status: 'idle' });
  };

  const outline = useMemo(() => [...pts, pts[0]].map(([x, y]) => [x, y, 0.02] as Vec3), [pts]);

  let aside: ReactNode = undefined;
  if (solved) {
    aside = (
      <div>
        <p>Les cinq angles :</p>
        <Tex block>{`${values.join('^\\circ + ')}^\\circ = 540^\\circ`}</Tex>
        <Tex block>{String.raw`(5-2)\times 180^\circ = 540^\circ`}</Tex>
      </div>
    );
  } else if (wrongCount >= 1) {
    aside = (
      <div>
        <p>
          Somme des quatre angles connus : <strong>{knownSum}°</strong>
        </p>
        {wrongCount >= 2 && <Tex block>{String.raw`(5-2)\times 180^\circ = 540^\circ`}</Tex>}
      </div>
    );
  }

  return (
    <ExerciseCard
      title="Angles"
      tools={TOOLS}
      status={feedback.status}
      hint={feedback.hint}
      prompt={<p>Trouve l'angle manquant.</p>}
      aside={aside}
      stage={
        <Stage camera="front" height={340} ariaLabel="Un pentagone déformable de sommets A, B, C, D, E. Quatre angles sont marqués en degrés, l'angle en E est inconnu.">
          <PolygonFill pts={pts} />
          {angles.map((a, i) => (
            <Sector key={`s${i}`} center={pts[i]} start={a.start} length={a.length} color={SECTOR_COLORS[i]} />
          ))}
          <Curve points={outline} color={theme.ink} width={3} />
          {angles.map((a, i) => {
            const mid = a.start + a.length / 2; // bisector, pointing inside the polygon
            const v = pts[i];
            const inside: Vec3 = [v[0] + LABEL_DIST * Math.cos(mid), v[1] + LABEL_DIST * Math.sin(mid), 0.03];
            const outside: Vec3 = [v[0] - 0.32 * Math.cos(mid), v[1] - 0.32 * Math.sin(mid), 0.03];
            const isMissing = i === MISSING;
            const text = isMissing && !solved ? '?' : `${values[i]}°`;
            const color = isMissing ? (solved ? theme.green : theme.pink) : theme.ink;
            return (
              <group key={`l${i}`}>
                <Label position={inside} fontSize={0.22} color={color} fontWeight={isMissing ? 600 : 400}>
                  {text}
                </Label>
                <Label position={outside} fontSize={0.18} color={theme.muted}>
                  {NAMES[i]}
                </Label>
              </group>
            );
          })}
          {pts.map((v, i) => (
            <Handle
              key={`h${i}`}
              position={[v[0], v[1], 0]}
              constrain="xy"
              bounds={{ x: BOX_X, y: BOX_Y, z: [0, 0] }}
              onChange={(p) => changeVertex(i, p)}
              ariaLabel={`Sommet ${NAMES[i]}`}
            />
          ))}
        </Stage>
      }
    >
      <form onSubmit={check} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', gap: 10 }}>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.9375rem' }}>
          Angle manquant (en degrés)
          <input
            type="text"
            inputMode="decimal"
            value={answer}
            onChange={(e) => changeAnswer(e.target.value)}
            disabled={solved}
            style={inputStyle}
          />
        </label>
        <button type="submit" disabled={solved} style={{ ...buttonStyle, opacity: solved ? 0.5 : 1 }}>
          Vérifier
        </button>
        <button type="button" onClick={newFigure} style={secondaryButtonStyle}>
          Nouvelle figure
        </button>
      </form>
    </ExerciseCard>
  );
}

const scene: SceneDefinition = {
  id: 'missing-angle',
  title: 'Angles',
  tools: TOOLS,
  Component: MissingAngleExercise,
};

export default scene;
