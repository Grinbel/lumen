import {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentType,
  type CSSProperties,
  type HTMLAttributes,
  type ReactNode,
} from 'react';
import * as THREE from 'three';
import { OrbitControls, OrthographicCamera, PerspectiveCamera, View } from '@react-three/drei';
import { createStore, useStore, type StoreApi } from 'zustand';

/** What a <Handle> registers so that <Stage> can render a keyboard control for it. Kit-internal. */
export interface HandleEntry {
  id: string;
  ariaLabel: string;
  /** Current value, in French, e.g. "z = 2". */
  valueText: string;
  /** Handles an arrow key. Returns true when the key moved the handle. */
  onKey: (key: string) => boolean;
  onCommit: () => void;
}

interface HandleRegistry {
  entries: Record<string, HandleEntry>;
  put: (e: HandleEntry) => void;
  remove: (id: string) => void;
}

const StageContext = createContext<StoreApi<HandleRegistry> | null>(null);

/** Kit-internal: the handle registry of the enclosing Stage (null outside one). */
export function useHandleRegistry(): StoreApi<HandleRegistry> | null {
  return useContext(StageContext);
}

export interface StageProps {
  /** CSS pixels (default 320). */
  height?: number;
  /** 'front': orthographic, looking down -z at the xy plane, no camera control. 'orbit': perspective + rotation. */
  camera?: 'front' | 'orbit';
  view?: { position?: [number, number, number]; target?: [number, number, number]; zoom?: number };
  /** Describes the visual for screen readers (French). */
  ariaLabel: string;
  /** R3F content. */
  children: ReactNode;
}

// drei's View spreads extra props (role, aria-*) onto its tracked <div>, but its types omit them.
const TrackedView = View as unknown as ComponentType<
  { className?: string; style?: CSSProperties; children?: ReactNode } & HTMLAttributes<HTMLDivElement>
>;

/** World units visible vertically by the 'front' camera at zoom 1. */
const FRONT_VISIBLE_HEIGHT = 6;

function FrontCamera({ height, view }: { height: number; view?: StageProps['view'] }) {
  const ref = useRef<THREE.OrthographicCamera>(null);
  const target = view?.target ?? [0, 0, 0];
  const position = view?.position ?? [target[0], target[1], 10];
  // drei's View sets the orthographic frustum to the element's pixel size, so zoom = pixels per world unit.
  const zoom = (height / FRONT_VISIBLE_HEIGHT) * (view?.zoom ?? 1);
  useLayoutEffect(() => {
    const cam = ref.current;
    if (!cam) return;
    cam.lookAt(target[0], target[1], target[2]);
    cam.updateProjectionMatrix();
  }, [position[0], position[1], position[2], target[0], target[1], target[2], zoom]);
  return <OrthographicCamera ref={ref} makeDefault position={position} zoom={zoom} near={0.1} far={100} />;
}

function OrbitCamera({ view }: { view?: StageProps['view'] }) {
  const target = view?.target ?? [0, 0, 0];
  const position = view?.position ?? [5, 4, 7];
  return (
    <>
      <PerspectiveCamera makeDefault fov={35} position={position} zoom={view?.zoom ?? 1} near={0.1} far={200} />
      <OrbitControls
        makeDefault
        target={target}
        enablePan={false}
        enableZoom={false}
        enableDamping
        minPolarAngle={0.05}
        maxPolarAngle={Math.PI / 2 - 0.05}
      />
    </>
  );
}

const ARROWS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']);

function HandleKeys({ store }: { store: StoreApi<HandleRegistry> }) {
  const entries = useStore(store, (s) => s.entries);
  const list = Object.values(entries);
  if (list.length === 0) return null;
  return (
    <div className="kit-stage-keys">
      {list.map((e) => (
        <button
          key={e.id}
          type="button"
          className="kit-handle-key"
          aria-roledescription="poignée déplaçable"
          aria-label={`${e.ariaLabel}, ${e.valueText}. Flèches pour déplacer.`}
          onKeyDown={(ev) => {
            if (ARROWS.has(ev.key) && e.onKey(ev.key)) ev.preventDefault();
          }}
          onKeyUp={(ev) => {
            if (ARROWS.has(ev.key)) e.onCommit();
          }}
        >
          {e.ariaLabel} : {e.valueText} <span aria-hidden="true">(← → ↑ ↓)</span>
        </button>
      ))}
    </div>
  );
}

/**
 * The 3D viewport of an exercise: a DOM <div> tracked by a drei <View> inside the page's single Canvas.
 * Provides lights, a camera, and a keyboard control for every <Handle> inside it.
 */
export function Stage({ height = 320, camera = 'front', view, ariaLabel, children }: StageProps) {
  const [store] = useState(() =>
    createStore<HandleRegistry>()((set) => ({
      entries: {},
      put: (e) => set((s) => ({ entries: { ...s.entries, [e.id]: e } })),
      remove: (id) =>
        set((s) => {
          const next = { ...s.entries };
          delete next[id];
          return { entries: next };
        }),
    })),
  );
  return (
    <div className="kit-stage">
      {/* The tracked element: no children, no CSS transform (pointer events must target it directly). */}
      <TrackedView className="kit-stage-view" style={{ height }} role="img" aria-label={ariaLabel}>
        <StageContext.Provider value={store}>
          <ambientLight intensity={0.85} />
          <directionalLight position={[3, 6, 5]} intensity={0.55} />
          {camera === 'orbit' ? <OrbitCamera view={view} /> : <FrontCamera height={height} view={view} />}
          {children}
        </StageContext.Provider>
      </TrackedView>
      <HandleKeys store={store} />
    </div>
  );
}
