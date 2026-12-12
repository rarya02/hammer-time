import type { GameController } from './controller';

const SPEEDS = [1, 2, 4, 8, 12, 20, 32, 60, 120, 240];

interface Props {
  controller: GameController;
}

export function Controls({ controller: c }: Props) {
  const speedIndex = Math.max(0, SPEEDS.findIndex((s) => s >= c.speed));
  return (
    <div className="controls" role="group" aria-label="Playback">
      <button
        type="button"
        className="btn primary"
        onClick={() => c.toggle()}
        disabled={!c.canRun && !c.running}
        aria-keyshortcuts="Space"
      >
        {c.running ? 'Pause' : c.sim.currentTick > 0 && !c.finished ? 'Resume' : 'Run'}
      </button>
      <button type="button" className="btn" onClick={() => c.stepOnce()} disabled={!c.canRun} aria-keyshortcuts="S">
        Step
      </button>
      <button type="button" className="btn" onClick={() => c.reset()} aria-keyshortcuts="R">
        Reset
      </button>
      <button type="button" className="btn" onClick={() => c.skipToEnd()} disabled={!c.canRun} aria-keyshortcuts="F">
        Skip to end
      </button>
      <label className="speed">
        <span>Speed</span>
        <input
          type="range"
          min={0}
          max={SPEEDS.length - 1}
          step={1}
          value={speedIndex}
          onChange={(e) => c.setSpeed(SPEEDS[Number(e.target.value)])}
          aria-valuetext={`${SPEEDS[speedIndex]} ticks per second`}
        />
        <output>{SPEEDS[speedIndex]}/s</output>
      </label>
    </div>
  );
}
