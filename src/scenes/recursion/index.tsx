import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { CodeEditor, ExerciseCard, Stage, Tex, type SceneDefinition, type SceneStatus } from '../../kit';
import { theme } from '../../theme';
import { CoinColumns, displayValue } from './CoinColumns';
import { PythonRunner, type RunOutcome, type RunValue } from './pythonRunner';

const TOOLS = ['CodeEditor', 'Stage', 'Label', 'Tex'];

const EXPECTED = [1, 3, 9, 27, 29, 31] as const;

const STARTER = `def heap_coins(n):
    if n == 1:
        return ___
    if n <= 4:
        return ___
    return ___
`;

/** Evaluated after the learner's code, in the same namespace. Non-numbers come back as their repr. */
const RUNNER = `
import json as __json, math as __math
def __lumen_collect():
    out = []
    for n in range(1, 7):
        v = heap_coins(n)
        if isinstance(v, bool) or not isinstance(v, (int, float)) or (isinstance(v, float) and not __math.isfinite(v)):
            out.append(repr(v))
        else:
            out.append(v)
    return __json.dumps(out)
__lumen_collect()
`;

const RECURSION = `H(n) = \\begin{cases} 1 & \\text{si } n = 1 \\\\ 3 \\cdot H(n-1) & \\text{si } 1 < n \\le 4 \\\\ H(n-1) + 2 & \\text{si } n > 4 \\end{cases}`;

const MSG_NEVER_STOPS = "La fonction ne s'arrête jamais : vérifie le cas de base.";
const MSG_BLANKS = 'Il reste des blancs à compléter.';

type Feedback = { status: SceneStatus; hint?: string };

/** Pure answer check on the six returned values. */
function check(values: RunValue[]): Feedback {
  for (let i = 0; i < EXPECTED.length; i++) {
    const v = values[i];
    if (v !== EXPECTED[i]) {
      const got = v === undefined ? 'rien' : displayValue(v);
      return { status: 'wrong', hint: `Pour n = ${i + 1}, on attend ${EXPECTED[i]} et ta fonction renvoie ${got}.` };
    }
  }
  return { status: 'correct', hint: 'Oui : un cas de base, puis la fonction s\'appelle elle-même.' };
}

/** Feedback for a run that did not produce values. */
function feedbackFor(outcome: Exclude<RunOutcome, { kind: 'values' }>): { fb: Feedback; runStatus: string } {
  switch (outcome.kind) {
    case 'timeout':
      return { fb: { status: 'wrong', hint: MSG_NEVER_STOPS }, runStatus: 'Arrêté après 5 secondes.' };
    case 'pythonError':
      if (outcome.recursion) return { fb: { status: 'wrong', hint: MSG_NEVER_STOPS }, runStatus: "Arrêté : trop d'appels." };
      return { fb: { status: 'wrong', hint: `Erreur Python : ${outcome.lastLine}` }, runStatus: 'Erreur.' };
    case 'loadError':
      return { fb: { status: 'idle' }, runStatus: 'Impossible de charger Python : vérifie la connexion, puis réessaie.' };
  }
}

const buttonStyle = (primary: boolean, disabled: boolean): CSSProperties => ({
  font: 'inherit',
  padding: '6px 14px',
  borderRadius: 8,
  border: `1px solid ${primary ? theme.blue : theme.line}`,
  background: primary ? theme.blue : theme.card,
  color: primary ? theme.card : theme.ink,
  cursor: disabled ? 'default' : 'pointer',
  opacity: disabled ? 0.6 : 1,
});

const cellStyle: CSSProperties = { padding: '2px 10px', borderBottom: `1px solid ${theme.line}`, textAlign: 'center' };

function RecursionExercise() {
  const [code, setCode] = useState(STARTER);
  const [values, setValues] = useState<RunValue[] | null>(null);
  const [runSerial, setRunSerial] = useState(0);
  const [running, setRunning] = useState(false);
  const [runStatus, setRunStatus] = useState('');
  const [feedback, setFeedback] = useState<Feedback>({ status: 'idle' });

  const runnerRef = useRef<PythonRunner | null>(null);
  const codeRef = useRef(code);
  codeRef.current = code;

  useEffect(() => () => runnerRef.current?.dispose(), []);

  const changeCode = (v: string) => {
    setCode(v);
    setFeedback({ status: 'idle' });
  };

  const run = async () => {
    if (running) return;
    const source = code;
    if (source.includes('___')) {
      setFeedback({ status: 'wrong', hint: MSG_BLANKS });
      setRunStatus('');
      return;
    }
    runnerRef.current ??= new PythonRunner();
    setRunning(true);
    setFeedback({ status: 'idle' });
    const outcome = await runnerRef.current.run(source, RUNNER, (phase) =>
      setRunStatus(phase === 'loading' ? 'Chargement de Python…' : 'Exécution…'),
    );
    setRunning(false);
    // If the learner edited the code during the run, show the result but do not judge stale code.
    const stale = codeRef.current !== source;
    if (outcome.kind === 'values') {
      setValues(outcome.values);
      setRunSerial((s) => s + 1);
      setRunStatus('Terminé.');
      if (!stale) setFeedback(check(outcome.values));
    } else {
      const { fb, runStatus: line } = feedbackFor(outcome);
      setRunStatus(line);
      if (!stale) setFeedback(fb);
    }
  };

  const reset = () => {
    setCode(STARTER);
    setValues(null);
    setRunStatus('');
    setFeedback({ status: 'idle' });
  };

  return (
    <ExerciseCard
      title="Récursivité"
      tools={TOOLS}
      status={feedback.status}
      hint={feedback.hint}
      prompt={<p>Complète la fonction récursive.</p>}
      stage={
        <Stage
          camera="orbit"
          height={320}
          view={{ position: [2.6, 2.4, 8.6], target: [0, 0, 0] }}
          ariaLabel="Six colonnes de pièces, pour n de 1 à 6. Un contour gris montre la hauteur attendue ; les pièces montrent la valeur renvoyée par ta fonction."
        >
          <CoinColumns expected={EXPECTED} values={values} runSerial={runSerial} />
        </Stage>
      }
      aside={
        <>
          <Tex block>{RECURSION}</Tex>
          <CodeEditor value={code} onChange={changeCode} language="python" ariaLabel="Code de la fonction heap_coins" />
          <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
            <button type="button" onClick={run} disabled={running} style={buttonStyle(true, running)}>
              Exécuter
            </button>
            <button type="button" onClick={reset} disabled={running} style={buttonStyle(false, running)}>
              Réinitialiser
            </button>
          </div>
          <p aria-live="polite" style={{ margin: '8px 0', minHeight: '1.4em', color: theme.muted }}>
            {runStatus}
          </p>
          <table style={{ borderCollapse: 'collapse', fontVariantNumeric: 'tabular-nums' }}>
            <caption style={{ textAlign: 'left', color: theme.muted, paddingBottom: 4 }}>Valeurs de heap_coins(n)</caption>
            <thead>
              <tr>
                <th scope="col" style={cellStyle}>n</th>
                <th scope="col" style={cellStyle}>valeur attendue</th>
                <th scope="col" style={cellStyle}>valeur obtenue</th>
              </tr>
            </thead>
            <tbody>
              {EXPECTED.map((e, i) => {
                const v = values?.[i];
                const ok = v === e;
                return (
                  <tr key={i}>
                    <th scope="row" style={cellStyle}>{i + 1}</th>
                    <td style={cellStyle}>{e}</td>
                    <td style={{ ...cellStyle, color: v === undefined ? theme.muted : ok ? theme.green : theme.red }}>
                      {v === undefined ? '—' : displayValue(v)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </>
      }
    />
  );
}

const scene: SceneDefinition = { id: 'recursion', title: 'Récursivité', tools: TOOLS, Component: RecursionExercise };
export default scene;
