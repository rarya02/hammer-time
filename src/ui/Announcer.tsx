import type { GameController } from './controller';

/** Polite live region that reads out flips, outcomes and pattern edits. */
export function Announcer({ controller }: { controller: GameController }) {
  return (
    <div className="visually-hidden" role="status" aria-live="polite">
      {controller.announcement}
    </div>
  );
}
