import { Billboard, Text } from '@react-three/drei';
// troika (behind drei <Text>) reads .woff but not .woff2. Bundled by Vite: no runtime CDN fetch.
import inter400 from '@fontsource/inter/files/inter-latin-400-normal.woff?url';
import inter600 from '@fontsource/inter/files/inter-latin-600-normal.woff?url';
import { useSpace, type Vec } from './Frame';
import { theme } from '../theme';

export interface LabelProps {
  children: string;
  /** Data coordinates inside a <Frame>, world coordinates otherwise. Default origin. */
  position?: Vec;
  /** World units (default 0.14). */
  fontSize?: number;
  color?: string;
  anchorX?: 'left' | 'center' | 'right';
  anchorY?: 'top' | 'top-baseline' | 'middle' | 'bottom-baseline' | 'bottom';
  /** Always face the camera (default true). */
  billboard?: boolean;
  fontWeight?: 400 | 600;
}

/** A short text label inside the 3D view. Sentences and formulas belong in the DOM instead. */
export function Label({
  children,
  position = [0, 0, 0],
  fontSize = 0.14,
  color = theme.ink,
  anchorX = 'center',
  anchorY = 'middle',
  billboard = true,
  fontWeight = 400,
}: LabelProps) {
  const space = useSpace();
  const p = space.toWorld(position);
  const text = (
    <Text font={fontWeight === 600 ? inter600 : inter400} fontSize={fontSize} color={color} anchorX={anchorX} anchorY={anchorY}>
      {children}
    </Text>
  );
  return billboard ? (
    <Billboard position={p}>{text}</Billboard>
  ) : (
    <group position={p}>{text}</group>
  );
}
