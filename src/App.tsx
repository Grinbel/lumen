import { Component, useRef, type ReactNode } from 'react';
import { Canvas } from '@react-three/fiber';
import { View } from '@react-three/drei';
import { scenes } from './scenes/registry';

/** Keeps one broken scene from blanking the whole page. */
class SceneBoundary extends Component<{ title: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    console.error(`Scene "${this.props.title}" crashed:`, error);
  }
  render() {
    if (this.state.failed) {
      return (
        <article className="kit-card kit-card-wrong" aria-label={this.props.title}>
          <h2 className="kit-card-title">{this.props.title}</h2>
          <p className="kit-feedback kit-feedback-wrong">Cette scène a rencontré une erreur.</p>
        </article>
      );
    }
    return this.props.children;
  }
}

export function App() {
  const rootRef = useRef<HTMLDivElement>(null!);
  return (
    <div ref={rootRef} className="app-root">
      <header className="app-header">
        <p className="app-brand">Lumen</p>
        <h1 className="app-headline">Apprendre en manipulant</h1>
        <p className="app-lede">De courts exercices où l'on touche les sciences du doigt : on déplace, on déforme, on voit tout de suite le résultat.</p>
      </header>
      <main className="app-grid">
        {scenes.map(({ id, title, Component: Scene }) => (
          <SceneBoundary key={id} title={title}>
            <Scene />
          </SceneBoundary>
        ))}
      </main>
      <footer className="app-footer">
        <p>Prototype. Inspiré de la pédagogie de Brilliant ; projet indépendant, sans lien avec Brilliant. Aucune donnée n'est collectée.</p>
      </footer>
      {/*
        ONE WebGL context for the whole page. The canvas is fixed over the viewport and ignores the
        pointer; events are read on the app root and routed to each <View> by its tracked <div>.
      */}
      <Canvas
        className="app-canvas"
        eventSource={rootRef}
        eventPrefix="client"
        dpr={[1, 2]}
        flat
        frameloop="always"
        gl={{ alpha: true, antialias: true }}
        style={{ position: 'fixed', inset: 0, pointerEvents: 'none' }}
      >
        <View.Port />
      </Canvas>
    </div>
  );
}
