import { useState, type CSSProperties } from 'react';
import * as THREE from 'three';
import { Curve, ExerciseCard, Handle, Label, SliderInput, Stage, Tex, formatNumber, type SceneDefinition, type SceneStatus, type Vec3 } from '../../kit';
import { theme } from '../../theme';

const TOOLS = ['Stage', 'Handle', 'SliderInput', 'Tex', 'Label'];

const Z_MIN = 1.2;
const Z_MAX = 2.6;
const Z_START = 2;
const K_MAX = 5;
const SLOTS = 3; // number of z slots inside the rectangle

/** Gap between tiles (world units): each tile is inset by GAP / 2 inside its cell. */
const GAP = 0.06;
const DEPTH = 0.05;
/** World z of the layers, front camera looks down -z: higher means in front. */
const Z_LINE = 0.04;
const Z_TEXT = 0.06;
const Z_HANDLE = 0.1;

// Derived tints, built from theme colours only.
const mix = (a: string, b: string, t: number) => `#${new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString()}`;
const YELLOW_LIGHT = mix(theme.yellow, theme.card, 0.55);
const YELLOW_EDGE = mix(theme.yellow, theme.ink, 0.3);
const RED_LIGHT = mix(theme.red, theme.card, 0.45);
const UNIT_EDGE = mix(theme.line, theme.ink, 0.35);

const round1 = (v: number) => Math.round(v * 10) / 10;
const clampZ = (v: number) => Math.min(Z_MAX, Math.max(Z_MIN, v));

/** Pure answer check. */
function check(k: number): { status: SceneStatus; hint: string } {
  if (k === SLOTS) return { status: 'correct', hint: 'Oui : trois tuiles z, donc 3z. Et c\u2019est vrai pour toute valeur de z.' };
  if (k < SLOTS) {
    const n = SLOTS - k;
    return { status: 'wrong', hint: `Il reste ${n} emplacement${n > 1 ? 's' : ''} vide${n > 1 ? 's' : ''} dans le rectangle.` };
  }
  return { status: 'wrong', hint: 'Des tuiles dépassent du rectangle.' };
}

/**
 * Geometry of the area model, world coordinates, rectangle (z+2) x (z+1) centred on the origin.
 * The corner of the z x z square is ((z-2)/2, (1-z)/2): it moves along the line
 * P(z) = (-1, 0.5) + z * (0.5, -0.5) as z changes.
 */
const corner = (z: number): Vec3 => [(z - 2) / 2, (1 - z) / 2, Z_HANDLE];

/** Projects a dragged point onto the diagonal and returns the matching z (snapped to 0.1, clamped). */
const zFromPoint = (p: Vec3) => clampZ(round1(p[0] - p[1] + 1.5));

interface Rect {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

const inset = (r: Rect): Rect => ({ x0: r.x0 + GAP / 2, x1: r.x1 - GAP / 2, y0: r.y0 + GAP / 2, y1: r.y1 - GAP / 2 });
const centre = (r: Rect): [number, number] => [(r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2];
const outline = (r: Rect, z = Z_LINE): Vec3[] => [
  [r.x0, r.y0, z],
  [r.x1, r.y0, z],
  [r.x1, r.y1, z],
  [r.x0, r.y1, z],
  [r.x0, r.y0, z],
];

/** A thin slab filling a cell (minus the gap), with an outline. */
function Tile({ cell, fill, edge }: { cell: Rect; fill: string; edge: string }) {
  const r = inset(cell);
  const [cx, cy] = centre(r);
  return (
    <>
      <mesh position={[cx, cy, 0]}>
        <boxGeometry args={[r.x1 - r.x0, r.y1 - r.y0, DEPTH]} />
        <meshBasicMaterial color={fill} />
      </mesh>
      <Curve points={outline(r)} color={edge} width={1.5} />
    </>
  );
}

/** An empty slot: dashed outline only. */
function EmptySlot({ cell }: { cell: Rect }) {
  return <Curve points={outline(inset(cell))} color={theme.muted} width={1.5} dashed />;
}

function AreaModel({ z, k, onZ }: { z: number; k: number; onZ: (z: number) => void }) {
  const W = z + 2;
  const H = z + 1;
  const left = -W / 2;
  const top = H / 2;
  // Column edges and row edges.
  const cx = [left, left + z, left + z + 1, left + z + 2];
  const ry = [top, top - z, top - z - 1];
  const cell = (c: number, r: number): Rect => ({ x0: cx[c], x1: cx[c + 1], y0: ry[r + 1], y1: ry[r] });

  const square = cell(0, 0);
  const zSlots = [cell(1, 0), cell(2, 0), cell(0, 1)]; // right-1, right-2, bottom
  const units = [cell(1, 1), cell(2, 1)];
  const filled = Math.min(k, SLOTS);
  const extra = Math.max(0, k - SLOTS);
  // Extra tiles: 1 wide x z tall, outside the rectangle on the right, top-aligned.
  const extraCells: Rect[] = Array.from({ length: extra }, (_, i) => {
    const x0 = left + W + 0.35 + i * 1.15;
    return { x0, x1: x0 + 1, y0: top - z, y1: top };
  });

  const DIM = 0.26; // dimension label size
  const dimTop = top + 0.14;
  const dimLeft = left - 0.14;
  const topSegments: [number, number, string][] = [
    [cx[0], cx[1], 'z'],
    [cx[1], cx[3], '2'],
  ];
  const leftSegments: [number, number, string][] = [
    [ry[0], ry[1], 'z'],
    [ry[1], ry[2], '1'],
  ];

  return (
    <>
      <Tile cell={square} fill={theme.yellow} edge={YELLOW_EDGE} />
      <Label position={[...centre(square), Z_TEXT]} fontSize={0.36} fontWeight={600}>
        z²
      </Label>

      {zSlots.map((c, i) =>
        i < filled ? (
          <group key={i}>
            <Tile cell={c} fill={YELLOW_LIGHT} edge={YELLOW_EDGE} />
            <Label position={[...centre(c), Z_TEXT]} fontSize={0.26}>
              z
            </Label>
          </group>
        ) : (
          <EmptySlot key={i} cell={c} />
        ),
      )}

      {units.map((c, i) => (
        <Tile key={i} cell={c} fill={theme.line} edge={UNIT_EDGE} />
      ))}

      {extraCells.map((c, i) => (
        <group key={i}>
          <Tile cell={c} fill={RED_LIGHT} edge={theme.red} />
          <Label position={[...centre(c), Z_TEXT]} fontSize={0.26} color={theme.red}>
            z
          </Label>
        </group>
      ))}

      {/* Dimension marks: a short line per segment, the label beyond it. */}
      {topSegments.map(([a, b, text]) => (
        <group key={`t${text}`}>
          <Curve points={[[a + 0.05, dimTop, Z_LINE], [b - 0.05, dimTop, Z_LINE]]} color={theme.muted} width={1.5} />
          <Label position={[(a + b) / 2, dimTop + 0.2, Z_TEXT]} fontSize={DIM}>
            {text}
          </Label>
        </group>
      ))}
      {leftSegments.map(([a, b, text]) => (
        <group key={`l${text}`}>
          <Curve points={[[dimLeft, a - 0.05, Z_LINE], [dimLeft, b + 0.05, Z_LINE]]} color={theme.muted} width={1.5} />
          <Label position={[dimLeft - 0.2, (a + b) / 2, Z_TEXT]} fontSize={DIM}>
            {text}
          </Label>
        </group>
      ))}

      <Handle
        position={corner(z)}
        constrain={(p) => corner(zFromPoint(p))}
        onChange={(p) => onZ(zFromPoint(p))}
        ariaLabel="Changer la valeur de z"
      />
    </>
  );
}

/** Number with 2 decimals, French comma, for KaTeX ({,} avoids the punctuation space). */
const tex2 = (v: number) => v.toFixed(2).replace('.', '{,}');

const stepperStyle: CSSProperties = { display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' };
const buttonStyle: CSSProperties = {
  font: 'inherit',
  minWidth: 40,
  minHeight: 40,
  padding: '4px 12px',
  border: '2px solid var(--line)',
  borderRadius: 8,
  background: 'var(--card)',
  color: 'var(--ink)',
  cursor: 'pointer',
};

function AreaModelExercise() {
  // ONE state, shared by the 3D handle, the slider and the stepper.
  const [z, setZ] = useState(Z_START);
  const [k, setK] = useState(0);
  const [feedback, setFeedback] = useState<{ status: SceneStatus; hint?: string }>({ status: 'idle' });

  const changeZ = (v: number) => {
    setZ(clampZ(round1(v)));
    setFeedback({ status: 'idle' });
  };
  const changeK = (v: number) => {
    setK(Math.min(K_MAX, Math.max(0, v)));
    setFeedback({ status: 'idle' });
  };

  const lhs = (z + 2) * (z + 1);
  const rhs = z * z + k * z + 2;
  const equal = Math.abs(lhs - rhs) < 1e-9;
  const comparison = String.raw`\underbrace{(z+2)(z+1)}_{${tex2(lhs)}} \;${equal ? '=' : '\\neq'}\; \underbrace{z^2 + ${k}\,z + 2}_{${tex2(rhs)}}`;

  return (
    <ExerciseCard
      title="Aire et algèbre"
      tools={TOOLS}
      status={feedback.status}
      hint={feedback.hint}
      prompt={
        <p>
          Complète l&apos;expression. <Tex>{String.raw`(z+2)(z+1) = z^2 + \boxed{?}\,z + 2`}</Tex>
        </p>
      }
      stage={
        <Stage
          camera="front"
          height={340}
          view={{ zoom: 0.8 }}
          ariaLabel={`Un rectangle de largeur z + 2 et de hauteur z + 1, découpé en un carré z², ${SLOTS} emplacements pour des tuiles z et 2 carrés unité. ${Math.min(k, SLOTS)} emplacement(s) rempli(s)${k > SLOTS ? `, ${k - SLOTS} tuile(s) en trop à droite` : ''}.`}
        >
          <AreaModel z={z} k={k} onZ={changeZ} />
        </Stage>
      }
    >
      <SliderInput label={<Tex>{'z'}</Tex>} min={Z_MIN} max={Z_MAX} step={0.1} value={z} onChange={changeZ} format={formatNumber} />
      <div style={stepperStyle} role="group" aria-labelledby="area-model-k-label">
        <span id="area-model-k-label">Nombre de tuiles z</span>
        <button type="button" style={buttonStyle} onClick={() => changeK(k - 1)} disabled={k <= 0} aria-label="Retirer une tuile z">
          −
        </button>
        <output aria-live="polite" style={{ minWidth: 24, textAlign: 'center', fontWeight: 600 }}>
          {k}
        </output>
        <button type="button" style={buttonStyle} onClick={() => changeK(k + 1)} disabled={k >= K_MAX} aria-label="Ajouter une tuile z">
          +
        </button>
      </div>
      <p>
        Pour <Tex>{`z = ${formatNumber(z).replace(',', '{,}')}`}</Tex> : <Tex>{comparison}</Tex>
      </p>
      <div>
        <button type="button" style={buttonStyle} onClick={() => setFeedback(check(k))}>
          Vérifier
        </button>
      </div>
    </ExerciseCard>
  );
}

const scene: SceneDefinition = {
  id: 'area-model',
  title: 'Aire et algèbre',
  tools: TOOLS,
  Component: AreaModelExercise,
};

export default scene;
