import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { ExerciseCard, Stage, type SceneDefinition, type SceneStatus } from '../../kit';
import { theme } from '../../theme';
import { Board } from './Board';
import { remaining, runProgram, startWorld, type BlockId, type Cond, type Ev, type Outcome, type World } from './interpreter';

const TOOLS = ['Stage', 'Label'];

const MESSAGES: Record<Exclude<Outcome, 'correct'>, string> = {
  none: 'Choisis une condition pour la boucle.',
  wall: "Le robot fonce dans le mur : la boucle ne s'arrête pas à temps.",
  budget: 'Le robot tourne en rond sans avancer.',
};
const CORRECT = 'Oui : avancer tant que le chemin est libre, puis changer de rangée.';

function check(outcome: Outcome): { status: SceneStatus; hint: string } {
  return outcome === 'correct' ? { status: 'correct', hint: CORRECT } : { status: 'wrong', hint: MESSAGES[outcome] };
}

/** Step durations (ms): actions animate the robot; condition checks are quicker. */
const timing = (fast: boolean) => ({ action: fast ? 70 : 220, cond: fast ? 40 : 130, bump: 460 });

function describe(w: World): string {
  const n = remaining(w);
  return `Robot en rangée ${w.row}, colonne ${w.col}. ${n} ${n > 1 ? 'gemmes restantes' : 'gemme restante'}.`;
}

// ---------- Program blocks (DOM) ----------

const blockBase: CSSProperties = {
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
  fontSize: '0.9rem',
  padding: '6px 10px',
  borderRadius: 8,
  color: theme.ink,
  border: '2px solid transparent',
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  flexWrap: 'wrap',
  transition: 'background-color 120ms, border-color 120ms',
};

function Block({ indent, kind, active, value, children }: { indent: number; kind: 'loop' | 'action'; active: boolean; value?: boolean; children: ReactNode }) {
  const tint = kind === 'loop' ? theme.yellow : theme.blue;
  return (
    <div
      style={{
        ...blockBase,
        marginLeft: indent * 22,
        backgroundColor: active ? `${tint}88` : `${tint}2e`,
        borderColor: active ? theme.ink : 'transparent',
      }}
    >
      {children}
      {active && value !== undefined && (
        <span style={{ color: theme.muted, fontSize: '0.8rem' }}>{value ? '→ vrai' : '→ faux'}</span>
      )}
    </div>
  );
}

const buttonStyle = (primary: boolean, disabled: boolean): CSSProperties => ({
  font: 'inherit',
  fontWeight: 600,
  padding: '8px 16px',
  borderRadius: 999,
  border: `2px solid ${primary ? theme.blue : theme.line}`,
  background: primary ? theme.blue : theme.card,
  color: primary ? theme.card : theme.ink,
  cursor: disabled ? 'not-allowed' : 'pointer',
  opacity: disabled ? 0.5 : 1,
});

// ---------- Scene ----------

function GemsExercise() {
  const selectId = useId();
  const [cond, setCond] = useState<Cond>('');
  const [world, setWorld] = useState<World>(startWorld);
  const [running, setRunning] = useState(false);
  const [active, setActive] = useState<{ block: BlockId; value?: boolean } | null>(null);
  const [fast, setFast] = useState(false);
  const [feedback, setFeedback] = useState<{ status: SceneStatus; hint?: string }>({ status: 'idle' });
  const [live, setLive] = useState('');
  const [bumpKey, setBumpKey] = useState(0);
  const [resetKey, setResetKey] = useState(0);

  const fastRef = useRef(fast);
  fastRef.current = fast;
  const timer = useRef<number | undefined>(undefined);
  const gen = useRef<Generator<Ev, Outcome, void> | null>(null);
  const lastWorld = useRef<World>(world);

  const stop = () => {
    if (timer.current !== undefined) window.clearTimeout(timer.current);
    timer.current = undefined;
    gen.current = null;
  };
  useEffect(() => stop, []);

  /** Back to the start position, idle. */
  const restore = () => {
    stop();
    const w = startWorld();
    lastWorld.current = w;
    setWorld(w);
    setResetKey((k) => k + 1);
    setRunning(false);
    setActive(null);
    setFeedback({ status: 'idle' });
  };

  const finish = (outcome: Outcome) => {
    stop();
    setRunning(false);
    setActive(null);
    setFeedback(check(outcome));
    setLive(describe(lastWorld.current));
  };

  const tick = () => {
    const g = gen.current;
    if (!g) return;
    const r = g.next();
    if (r.done) {
      finish(r.value);
      return;
    }
    const ev = r.value;
    lastWorld.current = ev.world;
    setWorld(ev.world);
    setActive({ block: ev.block, value: ev.value });
    if (ev.bump) setBumpKey((k) => k + 1);
    const t = timing(fastRef.current);
    const delay = ev.bump ? t.bump : ev.block === 'outer' || ev.block === 'inner' ? t.cond : t.action;
    timer.current = window.setTimeout(tick, delay);
  };

  const execute = () => {
    restore();
    if (cond === '') {
      setFeedback(check('none'));
      return;
    }
    setLive('');
    setRunning(true);
    gen.current = runProgram(cond, startWorld());
    timer.current = window.setTimeout(tick, 150);
  };

  const changeCond = (v: Cond) => {
    setCond(v);
    restore();
    setLive('');
  };

  const reset = () => {
    restore();
    setLive(describe(startWorld()));
  };

  const is = (b: BlockId) => active?.block === b;

  const program = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <label htmlFor={selectId} style={{ fontWeight: 600 }}>
        Condition de la boucle
      </label>
      <div
        role="group"
        aria-label="Programme du robot"
        style={{ display: 'flex', flexDirection: 'column', gap: 4, padding: 10, borderRadius: 12, background: theme.bg }}
      >
        <Block indent={0} kind="loop" active={is('outer')} value={active?.value}>
          tant que gemmes_restantes() :
        </Block>
        <Block indent={1} kind="loop" active={is('inner')} value={active?.value}>
          <span>tant que</span>
          <select
            id={selectId}
            value={cond}
            disabled={running}
            onChange={(e) => changeCond(e.target.value as Cond)}
            style={{ font: 'inherit', padding: '2px 4px', borderRadius: 6, border: `1px solid ${theme.muted}`, background: theme.card, color: theme.ink }}
          >
            <option value="">— choisir —</option>
            <option value="gemme_ici">gemme_ici()</option>
            <option value="chemin_libre">chemin_libre()</option>
            <option value="vrai">vrai</option>
          </select>
          <span>:</span>
        </Block>
        <Block indent={2} kind="action" active={is('move')}>
          avancer()
        </Block>
        <Block indent={2} kind="action" active={is('collect')}>
          ramasser()
        </Block>
        <Block indent={1} kind="action" active={is('next')}>
          rangée_suivante()
        </Block>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
        <button type="button" onClick={execute} disabled={running} style={buttonStyle(true, running)}>
          Exécuter
        </button>
        <button type="button" onClick={reset} style={buttonStyle(false, false)}>
          Réinitialiser
        </button>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <input type="checkbox" checked={fast} onChange={(e) => setFast(e.target.checked)} />
          Rapide
        </label>
      </div>
    </div>
  );

  return (
    <ExerciseCard
      title="Boucles"
      tools={TOOLS}
      status={feedback.status}
      hint={feedback.hint}
      prompt={
        <>
          <p>Ramasse toutes les gemmes.</p>
          <p style={{ color: theme.muted, fontSize: '0.95rem' }}>
            Le robot part de la rangée 1 (la plus éloignée), colonne 1, tourné vers la droite. Choisis la condition de la boucle
            intérieure, puis exécute le programme.
          </p>
        </>
      }
      stage={
        <Stage
          camera="orbit"
          height={340}
          view={{ position: [0, 6.8, 6.4], target: [0, 0, 0.15] }}
          ariaLabel="Un plateau sombre de 5 colonnes sur 3 rangées, vu de dessus et de face, avec un robot bleu et des gemmes roses."
        >
          <Board world={world} stepMs={timing(fast).action} bumpKey={bumpKey} resetKey={resetKey} />
        </Stage>
      }
      aside={program}
    >
      <p aria-live="polite" style={{ margin: 0, color: theme.muted }}>
        {live}
      </p>
    </ExerciseCard>
  );
}

const scene: SceneDefinition = { id: 'gems', title: 'Boucles', tools: TOOLS, Component: GemsExercise };
export default scene;
