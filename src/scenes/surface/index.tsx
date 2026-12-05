import { useCallback, useState } from 'react';
import { ExerciseCard, Frame, Handle, SliderInput, Stage, Surface, Tex, formatNumber, type SceneDefinition, type SceneStatus } from '../../kit';

const TOOLS = ['Frame', 'Surface', 'Handle', 'SliderInput', 'Tex'];
const TARGET = 2;
const TOLERANCE = 0.05;

/** Pure answer check: kept outside the component so it is easy to read and to change. */
function check(a: number): { status: SceneStatus; hint: string } {
  if (Math.abs(a - TARGET) <= TOLERANCE) return { status: 'correct', hint: 'Oui : le sommet est à z = 2.' };
  return { status: 'wrong', hint: a < TARGET ? 'Trop bas : monte encore.' : 'Trop haut : redescends.' };
}

function SurfaceExercise() {
  // ONE state, shared by the 3D handle and the DOM sliders.
  const [a, setA] = useState(1);
  const [w, setW] = useState(1.5);
  const [feedback, setFeedback] = useState<{ status: SceneStatus; hint?: string }>({ status: 'idle' });

  // Any change sends the exercise back to idle; a commit (release) checks the answer.
  const changeA = (v: number) => {
    setA(v);
    setFeedback({ status: 'idle' });
  };
  const changeW = (v: number) => {
    setW(v);
    setFeedback({ status: 'idle' });
  };
  const commitA = (v: number) => setFeedback(check(v));

  // A new function identity whenever a or w changes: <Surface> updates its geometry in place.
  const height = useCallback((x: number, y: number) => a * Math.exp(-(x * x + y * y) / (w * w)), [a, w]);

  return (
    <ExerciseCard
      title="Surface"
      tools={TOOLS}
      status={feedback.status}
      hint={feedback.hint}
      prompt={
        <>
          <p>Déforme la surface pour que son sommet atteigne la hauteur 2.</p>
          <Tex block>{String.raw`z = a\,e^{-(x^2+y^2)/w^2}`}</Tex>
        </>
      }
      stage={
        <Stage camera="orbit" height={360} ariaLabel="Une surface en forme de cloche dans un repère en trois dimensions.">
          <Frame x={[-3, 3]} y={[-3, 3]} z={[0, 3]} labels={{ x: 'x', y: 'y', z: 'z' }}>
            <Surface fn={height} colorByHeight />
            <Handle
              position={[0, 0, a]}
              constrain="z"
              bounds={{ z: [0, 3] }}
              snap={0.1}
              onChange={(p) => changeA(p[2])}
              onCommit={(p) => commitA(p[2])}
              ariaLabel="Sommet de la surface"
            />
          </Frame>
        </Stage>
      }
    >
      <SliderInput label={<Tex>{'a'}</Tex>} min={0} max={3} step={0.1} value={a} onChange={changeA} onCommit={commitA} format={formatNumber} />
      <SliderInput label={<Tex>{'w'}</Tex>} min={0.5} max={2.5} step={0.1} value={w} onChange={changeW} />
    </ExerciseCard>
  );
}

const scene: SceneDefinition = {
  id: 'surface',
  title: 'Surface',
  tools: TOOLS,
  Component: SurfaceExercise,
};

export default scene;
