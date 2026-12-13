import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { VENDOR, type ChipInfo } from '../../game/story';
import type { GameController } from '../controller';
import { prefersReducedMotion } from '../motion';
import { sfx, startAmbient, stopAmbient } from '../sound';
import type { DieFx } from './die';
import { DieCanvas } from './DieCanvas';
import { Probe } from './Probe';
import { SevenSeg } from './SevenSeg';

/** Power-on order: chip seated, scope, counters and readouts, intercom, probe down. */
export const BOOT_DONE = 5;
const BOOT_AT = [520, 860, 1120, 1380, 1700];

/**
 * The load ceremony: the chip drops into the socket, then the instruments
 * come on one by one. Returns how far it has got. With reduced motion it is
 * done at once.
 */
export function useBoot(): number {
  const reduced = useMemo(() => prefersReducedMotion(), []);
  const [boot, setBoot] = useState(reduced ? BOOT_DONE : 0);
  useEffect(() => {
    startAmbient();
    if (reduced) return stopAmbient;
    const timers = BOOT_AT.map((ms, i) =>
      window.setTimeout(() => {
        setBoot(i + 1);
        if (i === 0) sfx.seat();
        else sfx.power(i);
      }, ms),
    );
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      stopAmbient();
    };
  }, [reduced]);
  return boot;
}

interface Props {
  controller: GameController;
  chip: ChipInfo;
  boot: number;
  /** Rows the player may add to the pattern. */
  rows?: readonly number[];
  onRowPick?: (row: number) => void;
  /** Rows a scripted attacker strikes (defender levels). */
  scripted?: readonly number[];
  /** Extra controls on the board's strip, such as sandbox presets. */
  strip?: ReactNode;
  /** A click on the die moves the probe to that cell (the sandbox). */
  onCellPick?: (row: number, col: number) => void;
  /** The watched cell is a probe, not a lock bit (the sandbox). */
  probe?: boolean;
}

/** The eval board: the chip in its socket with the bare die, the probe, and the big readout above it. */
export function Board({ controller: c, chip, boot, rows = [], onRowPick, scripted, strip, onCellPick, probe = false }: Props) {
  const boardRef = useRef<HTMLElement>(null);
  const fxRef = useRef<DieFx | null>(null);
  const on = (step: number) => boot >= step;
  const target = c.target;
  const frac = c.lockFraction();
  const flipped = !!target && c.sim.isFlipped(target.row, target.col);
  const pct = Math.round(frac * 100);
  const live = c.running || c.sim.currentTick > 0;
  const { rows: nRows, cols } = c.sim.config;

  // The thunk of the chip landing shakes the board.
  useEffect(() => {
    if (boot === 1 && fxRef.current) fxRef.current.shake = 5;
  }, [boot]);

  return (
    <section className="board" ref={boardRef} aria-label="Chip under test">
      <span className="screw tl" aria-hidden="true" />
      <span className="screw tr" aria-hidden="true" />
      <span className="screw bl" aria-hidden="true" />
      <span className="screw br" aria-hidden="true" />
      <div className="board-strip">
        <span className="silkscreen board-name">{VENDOR.mark} eval board / rev C</span>
        <span className="board-leds silkscreen" aria-hidden="true">
          <i className={`led ${on(1) ? 'green' : ''}`} /> Pwr
          <i className={`led ${c.running ? 'amber' : ''}`} /> Hammer
          <i className={`led ${c.sim.stats.flips > 0 ? 'red' : ''}`} /> Flip
        </span>
        {strip}
        {target ? (
          <div
            className={`lockled ${on(3) ? 'is-on' : ''} ${flipped ? 'open' : pct < 30 && c.running ? 'low' : ''}`}
            role="meter"
            aria-label={probe ? 'Probed cell charge' : 'Lock bit charge'}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
            aria-valuetext={flipped ? 'Flipped' : `${pct} percent left before it flips`}
            data-tut="meter"
          >
            <span className="silkscreen">{probe ? `Probe r${String(target.row).padStart(2, '0')} c${String(target.col).padStart(2, '0')}` : 'Lock charge'}</span>
            <span className="window">
              <SevenSeg value={flipped ? (probe ? 'FLIP' : 'OPEN') : String(pct).padStart(3, ' ')} on={on(3)} className="big" />
            </span>
            <span className="silkscreen unit-mark">{flipped ? '' : '%'}</span>
          </div>
        ) : (
          <div className={`lockled ${on(3) ? 'is-on' : ''}`}>
            <span className="silkscreen">Flips</span>
            <span className="window">
              <SevenSeg value={String(Math.min(999, c.sim.stats.flips)).padStart(3, ' ')} on={on(3)} className="big" />
            </span>
          </div>
        )}
      </div>

      <div className="socket">
        <span className="lever" aria-hidden="true" />
        <div className={`pkg2 ${on(1) ? 'seated' : ''}`} data-tut="pkg">
          <span className="pins top" aria-hidden="true" />
          <span className="pins bot" aria-hidden="true" />
          <p className="etch" aria-hidden="true">
            <b>{VENDOR.mark}</b>{' '}
            <b>
              {chip.code} {chip.name}
            </b>
            <span>
              {nRows * cols} bit / {chip.year}
            </span>
          </p>
          <div className="cavity">
            <DieCanvas
              controller={c}
              addableRows={rows}
              scriptedRows={scripted}
              onRowPick={
                onRowPick
                  ? (r) => {
                      sfx.click();
                      onRowPick(r);
                    }
                  : undefined
              }
              onCellPick={onCellPick}
              shakeRef={boardRef}
              fxRef={fxRef}
            />
            {target && <Probe controller={c} down={on(BOOT_DONE) && !live} tag={probe ? 'Probe' : 'Lock bit'} />}
          </div>
          <p className="etch foot" aria-hidden="true">
            <span>Vault grade / lid removed for testing</span>
          </p>
        </div>
      </div>
    </section>
  );
}
