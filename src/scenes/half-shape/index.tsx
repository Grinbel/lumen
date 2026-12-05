import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { ExerciseCard, Label, Stage, Tex, type SceneDefinition, type SceneStatus } from '../../kit';
import { theme } from '../../theme';
import { AREA, PIECES, SIDE, TOTAL_AREA, centroid, checkTangram, fractionTex, inset, type Piece } from './pieces';

const TOOLS = ['Stage', 'Label', 'Tex'];
const DEPTH = 0.08; // slab thickness (world units)
const LIFT = 0.25; // height of a selected slab
const GAP = 0.025; // inset of each piece: neighbours show a 0.05 gap
const DRAG_PX = 4; // a pointer that moved more than this between down and up was an orbit, not a click
const HALF = TOTAL_AREA / 2;

if (import.meta.env.DEV) {
  const errors = checkTangram();
  if (errors.length > 0) console.error('[half-shape] tangram check failed:', errors);
}

/** Pure answer check, from the selected area (in sixteenths) and the number of selected pieces. */
function check(area: number, count: number): { status: SceneStatus; hint: string } {
  if (area === HALF) return { status: 'correct', hint: "Oui : la moitié de l'aire, quel que soit le nombre de pièces." };
  if (count === 3 || count === 4) return { status: 'wrong', hint: "Compte l'aire, pas le nombre de pièces." };
  return { status: 'wrong', hint: area < HALF ? 'Il manque de la surface.' : "C'est plus que la moitié." };
}

/** One tangram piece: a thin slab that rises when selected. Grid coordinates are centred on the origin. */
function Slab({ piece, selected, onToggle }: { piece: Piece; selected: boolean; onToggle: () => void }) {
  const group = useRef<THREE.Group>(null);
  const [hover, setHover] = useState(false);

  const { geometry, edges, center } = useMemo(() => {
    const pts = inset(piece.grid, GAP).map(([x, y]) => new THREE.Vector2(x - SIDE / 2, y - SIDE / 2));
    const geometry = new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: DEPTH, bevelEnabled: false });
    const edges = new THREE.EdgesGeometry(geometry);
    const [cx, cy] = centroid(piece.grid);
    return { geometry, edges, center: [cx - SIDE / 2, cy - SIDE / 2] as const };
  }, [piece]);

  useEffect(
    () => () => {
      geometry.dispose();
      edges.dispose();
    },
    [geometry, edges],
  );

  // Reset the cursor if the piece unmounts while hovered (a ref: the cleanup must run on unmount only).
  const hovered = useRef(false);
  hovered.current = hover;
  useEffect(
    () => () => {
      if (hovered.current) document.body.style.cursor = '';
    },
    [],
  );

  useFrame((_, dt) => {
    const g = group.current;
    if (!g) return;
    g.position.z = THREE.MathUtils.damp(g.position.z, selected ? LIFT : 0, 10, dt);
  });

  const fill = selected ? theme.blue : hover ? '#F4F6FD' : '#FFFFFF';
  const edge = selected ? theme.blue : theme.line;

  return (
    <group
      ref={group}
      onClick={(e: ThreeEvent<MouseEvent>) => {
        e.stopPropagation();
        if (e.delta > DRAG_PX) return; // R3F fires onClick after an orbit drag too: ignore drags
        onToggle();
      }}
      onPointerOver={(e: ThreeEvent<PointerEvent>) => {
        e.stopPropagation();
        setHover(true);
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        setHover(false);
        document.body.style.cursor = '';
      }}
    >
      <mesh geometry={geometry}>
        <meshStandardMaterial color={fill} emissive={fill} emissiveIntensity={0.45} roughness={0.9} metalness={0} />
      </mesh>
      {/* Not pickable: a line's default raycast threshold (1 world unit) would steal clicks from neighbours. */}
      <lineSegments geometry={edges} raycast={() => null}>
        <lineBasicMaterial color={edge} />
      </lineSegments>
      <Label position={[center[0], center[1], DEPTH + 0.006]} billboard={false} fontSize={0.26} fontWeight={600} color={selected ? '#FFFFFF' : theme.muted}>
        {piece.letter}
      </Label>
    </group>
  );
}

function HalfShapeExercise() {
  // ONE state, shared by the 3D slabs and the DOM checkboxes.
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [feedback, setFeedback] = useState<{ status: SceneStatus; hint?: string }>({ status: 'idle' });

  const ids = PIECES.filter((p) => selected[p.id]).map((p) => p.id);
  const area = ids.reduce((s, id) => s + AREA[id], 0);

  const setPiece = (id: string, on: boolean) => {
    setSelected((s) => ({ ...s, [id]: on }));
    setFeedback({ status: 'idle' });
  };
  const clear = () => {
    setSelected({});
    setFeedback({ status: 'idle' });
  };

  return (
    <ExerciseCard
      title="Fractions"
      tools={TOOLS}
      status={feedback.status}
      hint={feedback.hint}
      prompt={
        <>
          <p>Colorie la moitié de la figure.</p>
          <p>Touche une pièce pour la colorier, ou coche-la dans la liste.</p>
        </>
      }
      stage={
        <Stage
          camera="orbit"
          height={340}
          view={{ position: [0, 1.6, 10.5], target: [0, 0, 0] }}
          ariaLabel="Un carré découpé en sept pièces de tailles différentes, comme un tangram. Les pièces coloriées sont en bleu et légèrement soulevées."
        >
          {/* Backing plate: the gaps between the pieces show its grey. */}
          <mesh position={[0, 0, -0.01]}>
            <boxGeometry args={[SIDE + 0.06, SIDE + 0.06, 0.02]} />
            <meshStandardMaterial color={theme.line} roughness={1} metalness={0} />
          </mesh>
          {PIECES.map((p) => (
            <Slab key={p.id} piece={p} selected={!!selected[p.id]} onToggle={() => setPiece(p.id, !selected[p.id])} />
          ))}
        </Stage>
      }
    >
      <fieldset style={{ border: 'none', margin: 0, padding: 0, display: 'flex', flexWrap: 'wrap', gap: '6px 16px' }}>
        <legend style={{ padding: 0, marginBottom: 6 }}>Pièces coloriées</legend>
        {PIECES.map((p) => (
          <label key={p.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
            <input type="checkbox" checked={!!selected[p.id]} onChange={(e) => setPiece(p.id, e.target.checked)} />
            {p.letter} · {p.name}
          </label>
        ))}
      </fieldset>
      <p style={{ margin: 0 }} aria-live="polite">
        Aire coloriée : <Tex>{fractionTex(area)}</Tex> de la figure
      </p>
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" onClick={() => setFeedback(check(area, ids.length))}>
          Vérifier
        </button>
        <button type="button" onClick={clear}>
          Effacer
        </button>
      </div>
    </ExerciseCard>
  );
}

const scene: SceneDefinition = {
  id: 'half-shape',
  title: 'Fractions',
  tools: TOOLS,
  Component: HalfShapeExercise,
};

export default scene;
