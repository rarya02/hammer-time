import { Modal } from '../Modal';

interface Props {
  /** "Act 1 / Contract 03 / CV16 FLUORITE", or the sandbox. */
  where: string;
  /** "Restart contract", or the sandbox's word for it. */
  restartLabel: string;
  /** The run was going when the menu opened, so Resume sets it going again. */
  wasRunning: boolean;
  onResume: () => void;
  onRestart: () => void;
  onSettings: () => void;
  onManual: () => void;
  onLeave: (hash: string) => void;
}

/** The pause menu: the same six ways on from every contract and from the sandbox. The run waits while it is open. */
export function PauseMenu({ where, restartLabel, wasRunning, onResume, onRestart, onSettings, onManual, onLeave }: Props) {
  return (
    <Modal className="pause" labelledBy="pause-title" onClose={onResume}>
      <div className="pause-panel">
        <span className="screw tl" aria-hidden="true" />
        <span className="screw tr" aria-hidden="true" />
        <h2 id="pause-title" className="dymo">
          Paused
        </h2>
        <p className="pause-where">{where}</p>
        <nav className="pause-keys" aria-label="Pause menu">
          <button type="button" className="runbtn" data-modal-focus onClick={onResume}>
            Resume <small>{wasRunning ? 'the run continues' : 'back to the bench'}</small>
          </button>
          <button type="button" className="keybtn" onClick={onRestart}>
            {restartLabel}
          </button>
          <button type="button" className="keybtn" onClick={onSettings}>
            Settings
          </button>
          <button type="button" className="keybtn" onClick={onManual}>
            Field Manual
          </button>
          <button type="button" className="keybtn" onClick={() => onLeave('#/bench')}>
            Campaign map
          </button>
          <button type="button" className="keybtn wide" onClick={() => onLeave('#/')}>
            Quit to title
          </button>
        </nav>
      </div>
    </Modal>
  );
}
