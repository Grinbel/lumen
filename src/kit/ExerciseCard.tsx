import type { ReactNode } from 'react';
import type { SceneStatus } from '../scenes/contract';

export interface ExerciseCardProps {
  title: string;
  /** Kit tools the scene demonstrates, shown as small tags. */
  tools: string[];
  /** The instruction shown to the learner (French). May contain <Tex>. */
  prompt: ReactNode;
  status: SceneStatus;
  /** French feedback sentence, shown in the feedback line (green when correct, red when wrong). */
  hint?: string;
  /** The 3D view: one <Stage>. */
  stage: ReactNode;
  /** DOM controls shown under the stage (sliders, buttons). */
  children?: ReactNode;
  /** Optional DOM panel beside the stage on wide cards, under it on narrow ones (code, formulas). */
  aside?: ReactNode;
}

/** The plain, flat frame of one exercise: tags, title, prompt, stage, controls and feedback. */
export function ExerciseCard({ title, tools, prompt, status, hint, stage, children, aside }: ExerciseCardProps) {
  return (
    <article className={`kit-card kit-card-${status}`} aria-label={title}>
      <header className="kit-card-head">
        <h2 className="kit-card-title">{title}</h2>
        <ul className="kit-card-tags" aria-label="Outils">
          {tools.map((tool) => (
            <li key={tool} className="kit-tag">
              {tool}
            </li>
          ))}
        </ul>
      </header>
      <div className="kit-card-prompt">{prompt}</div>
      <div className={aside ? 'kit-card-body kit-card-body-aside' : 'kit-card-body'}>
        <div className="kit-card-main">
          {stage}
          {children && <div className="kit-card-controls">{children}</div>}
        </div>
        {aside && <aside className="kit-card-aside">{aside}</aside>}
      </div>
      <p className={`kit-feedback kit-feedback-${status}`} role="status" aria-live="polite">
        {status === 'idle' ? '' : (hint ?? '')}
      </p>
    </article>
  );
}
