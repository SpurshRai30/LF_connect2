import { useEffect, useRef, useState } from 'react';
import { HunterPreyEngine } from './game/engine';
import type { Direction, GamePhase } from './game/types';

interface AccessibleState {
  keysCollected: number;
  totalKeys: number;
  score: number;
  phase: GamePhase;
  showRoute: boolean;
  muted: boolean;
  announcement: string;
}

const KEY_TO_DIR: Record<string, Direction> = {
  arrowup: 'up',
  w: 'up',
  arrowdown: 'down',
  s: 'down',
  arrowleft: 'left',
  a: 'left',
  arrowright: 'right',
  d: 'right',
};

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<HunterPreyEngine | null>(null);
  const [a11y, setA11y] = useState<AccessibleState>({
    keysCollected: 0,
    totalKeys: 3,
    score: 0,
    phase: 'PLAYING',
    showRoute: true,
    muted: false,
    announcement: 'Hunter and Prey ready. Collect 3 keys and reach the exit.',
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const engine = new HunterPreyEngine(canvas, (info) => setA11y(info));
    engineRef.current = engine;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const key = e.key.toLowerCase();

      const dir = KEY_TO_DIR[key];
      if (dir) {
        e.preventDefault();
        if (!e.repeat) {
          engine.onKeyDownDirection(dir);
        }
        return;
      }

      if (e.repeat) return;

      if (key === 't') {
        e.preventDefault();
        engine.toggleRoute();
      } else if (key === 'm') {
        e.preventDefault();
        engine.toggleMute();
      } else if (key === 'r') {
        e.preventDefault();
        engine.restart();
      } else if (key === 'enter' || key === ' ') {
        if (engine.handleConfirmKey()) {
          e.preventDefault();
        }
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      const dir = KEY_TO_DIR[e.key.toLowerCase()];
      if (dir) {
        engine.onKeyUpDirection(dir);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      engine.destroy();
      engineRef.current = null;
    };
  }, []);

  return (
    <main className="relative w-full h-full overflow-hidden bg-[#f3efe6]">
      <canvas
        ref={canvasRef}
        className="block w-full h-full touch-none select-none outline-none"
        aria-label="Hunter and Prey maze game board"
      />

      {/* Visually hidden accessible live announcements and controls */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {a11y.announcement}
      </div>
      <div className="sr-only">
        <p>
          Keys: {a11y.keysCollected} of {a11y.totalKeys}. Score: {a11y.score}.
        </p>
        <button type="button" onClick={() => engineRef.current?.toggleRoute()}>
          {a11y.showRoute ? 'Hide predicted route' : 'Show predicted route'}
        </button>
        <button type="button" onClick={() => engineRef.current?.restart()}>
          Restart
        </button>
        <button type="button" onClick={() => engineRef.current?.toggleMute()}>
          {a11y.muted ? 'Unmute sound' : 'Mute sound'}
        </button>
      </div>
    </main>
  );
}
