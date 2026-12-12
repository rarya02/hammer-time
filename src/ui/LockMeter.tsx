import type { GameController } from './controller';

/** Share of the lock bit's charge margin that is left: 1 untouched, 0 at the flip. */
export function lockCharge(c: GameController): { fraction: number; open: boolean } | null {
  const target = c.target;
  if (!target) return null;
  const cell = c.sim.cell(target.row, target.col);
  if (cell.flipped) return { fraction: 0, open: true };
  const fraction = Math.max(0, Math.min(1, 1 - (1 - cell.charge) / cell.threshold));
  return { fraction, open: false };
}

export function lockChargeText(charge: { fraction: number; open: boolean }): string {
  return charge.open ? 'flipped' : `${Math.round(charge.fraction * 100)}%`;
}

/**
 * The lock bit's own gauge, on the die beside the rows. It drains as the
 * neighbors are hammered and snaps back on every refresh.
 */
export function LockMeter({ controller: c }: { controller: GameController }) {
  const charge = lockCharge(c);
  if (!charge) return null;
  const text = lockChargeText(charge);
  return (
    <div
      className={`lock-meter ${charge.open ? 'open' : charge.fraction < 0.34 ? 'low' : ''}`}
      role="meter"
      aria-label="Lock bit charge"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(charge.fraction * 100)}
      aria-valuetext={charge.open ? 'Flipped' : `${text} left before it flips`}
      data-tut="meter"
      style={{ '--f': charge.fraction } as React.CSSProperties}
    >
      <div className="lock-meter-fill" />
    </div>
  );
}
