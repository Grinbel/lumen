import type { SceneDefinition } from './contract';
import surface from './surface';
import halfShape from './half-shape';
import recursion from './recursion';
import areaModel from './area-model';
import marbles from './marbles';
import gems from './gems';
import sine from './sine';
import missingAngle from './missing-angle';
import electricField from './electric-field';

/** Every scene, in page order. */
export const scenes: SceneDefinition[] = [surface, halfShape, recursion, areaModel, marbles, gems, sine, missingAngle, electricField];
