import type { ComponentType } from 'react';

export type SceneStatus = 'idle' | 'correct' | 'wrong';

export interface SceneDefinition {
  /** Folder name, e.g. 'half-shape'. */
  id: string;
  /** Short French title, e.g. 'Surface'. */
  title: string;
  /** Kit tools this scene demonstrates, e.g. ['Frame', 'Surface', 'SliderInput']. Shown as small tags. */
  tools: string[];
  /** A DOM component that renders one <ExerciseCard> and owns all its state. No props. */
  Component: ComponentType;
}
