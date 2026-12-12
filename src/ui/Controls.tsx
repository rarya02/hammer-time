import type { GameController } from './controller';

const SPEEDS = [1, 2, 4, 8, 12, 20, 32, 60, 120, 240];

interface Props {
  controller: GameController;
  /** Run and Reset only. Step, Skip to end and the speed slider arrive after the tutorial. */
  minimal?: boolean;
}

export function Controls({ controller: c, minimal = false }: Props) {
  const speedIndex = Math.max(0, SPEEDS.findIndex((s) => s >= c.speed));
  return (
    <div className="controls" role="group" aria-label="Playback">
      <button
        type="button"
        className="btn primary"
        onClick={() => c.toggle()}
        disabled={!c.canRun && !c.running}
        aria-keyshortcuts="Space"
        data-tut="run"
      >
        {c.running ? 'Pause' : c.sim.currentTick > 0 && !c.finished ? 'Resume' : 'Run'}
      </button>
      {!minimal && (
        <button type="button" className="btn" onClick={() => c.stepOnce()} disabled={!c.canRun} aria-keyshortcuts="S">
          Step
        </button>
      )}
      <button type="button" className="btn" onClick={() => c.reset()} aria-keyshortcuts="R">
        Reset
      </button>
      {!minimal && (
        <button type="button" className="btn" onClick={() => c.skipToEnd()} disabled={!c.canRun} aria-keyshortcuts="F">
          Skip to end
        </button>
      )}
      {!minimal && (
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
      )}
    </div>
  );
}
