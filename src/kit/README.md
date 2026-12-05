# Lumen kit reference

For the scene agents. Your scene lives in `src/scenes/<id>/` and imports **only** from `react`,
`three`, `@react-three/fiber`, `zustand`, `../../kit`, `../../theme` and its own folder.
Start by copying `src/scenes/surface/index.tsx`: it uses every pattern below.

## The rules that matter

1. **Text and formulas go in the DOM**: the `prompt`, `hint`, `aside`, `<Tex>`, slider labels.
   `<Label>` is only for short labels inside the 3D view (an axis name, a point name, a value).
2. **DOM controls and 3D handles share ONE state.** A slider and a `<Handle>` that set the same
   value both call the same setter; the 3D view re-renders from that state. Never keep a
   separate copy inside the 3D view.
3. **`onChange` moves, `onCommit` checks.** Update state in `onChange` (and go back to `'idle'`);
   check the answer in `onCommit` (pointer released, key released).
4. **One Canvas for the whole page.** Never create a `<Canvas>`. Your 3D lives inside `<Stage>`.
5. **No CSS transform** on a `<Stage>` or any of its ancestors' tracked element.
6. Learner-facing text in French; code and comments in English. No images, icons, art or sound:
   geometric shapes and `theme` colours only.

## Coordinate conventions (READ THIS)

World: **+x right, +y up, +z towards the default viewer**.

Inside a `<Frame>`, every kit primitive (`Curve`, `Points`, `Surface`, `Arrow`, `Handle`,
`Label`) takes **DATA coordinates** and converts them. Outside a Frame they take world
coordinates.

| | data x | data y | data z |
|---|---|---|---|
| **2D frame** (no `z` prop) | world x (right) | world y (up) | world z, unscaled, default 0 |
| **3D frame** (`z` given) | world x (right) | **world −z (depth, away from the viewer)** | **world y (UP)** |

So in a 3D frame `z = f(x, y)` rises **upward**, and the frame is right-handed
(x × y = z). A point given with 2 coordinates gets z = 0 in 2D and z = the z-domain minimum (the
floor) in 3D.

Handle constraint names (`'xy'`, `'xz'`, `'z'`…) always name **data** axes: in a 3D frame,
`constrain="z"` moves the handle vertically, `constrain="xy"` slides it on the floor.

The default frame size is `[4, 3, 3]` world units, centred on the world origin. The `'front'`
camera sees about 6 world units vertically, so a default 2D frame fits with room for labels.

## Animation

Use **`useFrame` from `@react-three/fiber`** (runs every frame inside the 3D view). Do not
confuse it with **`useFrameApi`** from the kit (the coordinate frame's mapping).

```tsx
import { useFrame } from '@react-three/fiber';
function Pulse({ set }: { set: (t: number) => void }) {
  useFrame(({ clock }) => set(Math.sin(clock.elapsedTime)));
  return null;
}
```

Prefer mutating a ref in `useFrame` over `setState` every frame when only the 3D view changes.
`<Surface>` is built to accept a new `fn` every frame.

## Components

### ExerciseCard (DOM)
`title`, `tools: string[]`, `prompt: ReactNode`, `status: 'idle' | 'correct' | 'wrong'`,
`hint?: string`, `stage: ReactNode` (one `<Stage>`), `children?` (controls under the stage),
`aside?` (panel beside the stage on wide cards, under it on narrow ones: code, formulas).
The feedback line shows `hint` only when status is not `'idle'`.
```tsx
<ExerciseCard title="Ondes" tools={TOOLS} status={status} hint={hint}
  prompt={<p>Déplace le point.</p>}
  stage={<Stage ariaLabel="Une sinusoïde.">{/* 3D */}</Stage>}
  aside={<Tex block>{String.raw`y = \sin x`}</Tex>}>
  <SliderInput label="a" min={0} max={2} value={a} onChange={setA} />
</ExerciseCard>
```

### Stage (DOM + 3D)
`height?` (CSS px, 320), `camera?: 'front' | 'orbit'`, `view?: { position?, target?, zoom? }`,
`ariaLabel: string` (French description of the visual), `children` (R3F content).
`'front'`: orthographic, looks down −z at the xy plane, no camera control. `'orbit'`:
perspective, default position `[5, 4, 7]`, rotation only. Lights are included.
```tsx
<Stage camera="orbit" height={360} ariaLabel="Une surface dans un repère.">
  <Frame x={[-3, 3]} y={[-3, 3]} z={[0, 3]}>
    <Surface fn={f} colorByHeight />
  </Frame>
</Stage>
```

### Frame (3D)
`x`, `y`, `z?` (data domains; `z` makes it 3D), `size?` (`[4, 3, 3]`), `origin?` (world position
of the data minimum corner; default centres the frame), `grid?` (true), `tickCount?` (5),
`labels?: { x?, y?, z? }`, `children` or `(f: FrameApi) => ReactNode`.
Axes cross at data 0 when 0 is inside the domain, else at the domain minimum.
`useFrameApi()` (inside a Frame) returns `{ toWorld, toData, sx, sy, sz, is3D, domain }`.
```tsx
<Frame x={[0, 10]} y={[-1, 1]} size={[5, 3]} labels={{ x: 'x', y: 'y' }}>
  {(f) => <Label position={[5, 1.2]}>{`échelle ${f.sx(1).toFixed(2)}`}</Label>}
</Frame>
```

### Curve (3D)
`points?: Vec[]` or `fn?: (t) => Vec` with `domain?` ([0, 1]) and `samples?` (128); `color?`,
`width?` (px, 3), `dashed?`. Non-finite samples are skipped.
```tsx
<Frame x={[0, 7]} y={[-1.5, 1.5]}>
  <Curve fn={(t) => [t, Math.sin(t)]} domain={[0, 7]} color={theme.blue} />
  <Curve points={[[0, -1], [7, -1]]} dashed color={theme.muted} width={1.5} />
</Frame>
```

### Points (3D)
`data: Vec[]`, `color?`, `radius?` (world, 0.06), `highlight?: number` (index drawn larger, pink).
```tsx
<Frame x={[0, 10]} y={[0, 50]}>
  <Points data={rows.map((r) => [r.n, r.v])} highlight={selected} />
</Frame>
```

### Surface (3D, inside a 3D Frame only)
`fn: (x, y) => number`, `resolution?` (48), `color?`, `opacity?` (0.9), `wireframe?` (true),
`colorByHeight?` (blue low → yellow high). Clamped to the z domain. Wrap `fn` in `useCallback`
(or let it change every frame: the geometry is updated in place, never rebuilt).
```tsx
const f = useCallback((x: number, y: number) => a * Math.exp(-(x * x + y * y)), [a]);
<Frame x={[-3, 3]} y={[-3, 3]} z={[0, 3]}>
  <Surface fn={f} colorByHeight />
</Frame>
```

### Arrow (3D)
`from: Vec`, `to: Vec`, `color?`, `width?` (shaft radius, 0.02), `headSize?`. Any direction;
zero length renders nothing.
```tsx
<Frame x={[-2, 2]} y={[-2, 2]}>
  {field.map(([p, e], i) => <Arrow key={i} from={p} to={[p[0] + e[0], p[1] + e[1]]} color={theme.pink} />)}
</Frame>
```

### Handle (3D): the manipulation primitive
`position: Vec` (controlled), `onChange(p)`, `onCommit?(p)`,
`constrain?: 'xy' | 'xz' | 'x' | 'y' | 'z' | (p) => p` (default `'xy'`; a function is applied to
the point dragged in the data xy plane, e.g. to stick to a curve), `bounds?: { x?, y?, z? }`
(inside a Frame an omitted axis is clamped to the frame domain), `snap?`, `color?` (blue),
`radius?` (0.1), `ariaLabel: string` (French).
Dragging disables orbiting. Every Handle also gets a keyboard control under its Stage (hidden
until focused; arrow keys move by `snap`, or 1/20 of the bounds) that calls the same callbacks.
```tsx
<Handle position={[x, Math.sin(x)]}
  constrain={(p) => [p[0], Math.sin(p[0]), 0]}
  bounds={{ x: [0, 7] }} snap={0.05}
  onChange={(p) => setX(p[0])} onCommit={(p) => check(p[0])}
  ariaLabel="Point sur la courbe" />
```

### Label (3D)
`children: string`, `position?: Vec`, `fontSize?` (world, 0.14), `color?` (ink),
`anchorX?`, `anchorY?`, `billboard?` (true: faces the camera), `fontWeight?: 400 | 600`.
```tsx
<Label position={[2, 1]} fontWeight={600} color={theme.pink}>A</Label>
```

### Tex (DOM)
`children: string` (LaTeX), `block?`. Use `String.raw` to keep backslashes.
```tsx
<p>On cherche <Tex>{String.raw`\sin x = -1`}</Tex>.</p>
<Tex block>{String.raw`E = k\frac{q}{r^2}`}</Tex>
```

### SliderInput (DOM)
`label: ReactNode`, `min`, `max`, `step?` (0.01), `value`, `onChange(v)`, `onCommit?(v)`,
`format?(v)` (default French number format).
```tsx
<SliderInput label={<Tex>{'w'}</Tex>} min={0.5} max={2.5} step={0.1}
  value={w} onChange={changeW} onCommit={check} />
```

### CodeEditor (DOM)
`value`, `onChange(v)`, `language?: 'python'`, `minHeight?` (160), `ariaLabel`. CodeMirror 6,
dark theme, Python highlighting. It does not run code: the scene does that.
```tsx
const [code, setCode] = useState('def f(n):\n    return n\n');
<ExerciseCard /* … */ aside={<CodeEditor value={code} onChange={setCode} ariaLabel="Code de la fonction" />} />
```

### scale.ts
`linear(domain, range)` returns a function with `.invert`; `ticks(domain, count)` returns nice
round values; `formatNumber(v)` formats the French way (comma, true minus sign).

## Scene skeleton

```tsx
import { useState } from 'react';
import { ExerciseCard, Stage, Frame, Handle, type SceneDefinition, type SceneStatus } from '../../kit';

const TOOLS = ['Frame', 'Handle'];
function MyExercise() {
  const [x, setX] = useState(1);
  const [fb, setFb] = useState<{ status: SceneStatus; hint?: string }>({ status: 'idle' });
  return (
    <ExerciseCard title="…" tools={TOOLS} status={fb.status} hint={fb.hint} prompt={<p>…</p>}
      stage={<Stage ariaLabel="…"><Frame x={[0, 4]} y={[0, 3]}>
        <Handle position={[x, 1]} constrain="x" ariaLabel="…"
          onChange={(p) => { setX(p[0]); setFb({ status: 'idle' }); }}
          onCommit={(p) => setFb(p[0] === 2 ? { status: 'correct', hint: 'Oui.' } : { status: 'wrong', hint: 'Non.' })} />
      </Frame></Stage>} />
  );
}
const scene: SceneDefinition = { id: 'my-id', title: '…', tools: TOOLS, Component: MyExercise };
export default scene;
```

## Known limits

- `frameloop="always"`: the page renders every frame (Views must follow scrolling). Costs battery.
- An `'orbit'` stage captures touch (`touch-action: none`): on a phone, scroll the page from outside it.
- A 2D frame seen by the `'front'` camera cannot drag on `'xz'` (the plane is edge-on).
