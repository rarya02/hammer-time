import type { FocusEvent } from 'react';
import { INTRO_CHAPTERS } from '../game/intro';
import { useGame } from './game';
import { Modal } from './Modal';
import { sfx } from './sound';

/** Menu items tick when the pointer or the keyboard arrives on them. */
const itemSound = {
  onPointerEnter: () => sfx.hover(),
  onFocus: (e: FocusEvent<HTMLElement>) => {
    // A click focuses what the pointer is already on: that one has been heard.
    if (!e.currentTarget.matches(':hover')) sfx.hover();
  },
};

interface Props {
  /** The screen it was opened on. Each one leaves out the way to itself. */
  where: 'title' | 'map';
  onClose: () => void;
}

/**
 * Everything that is not the next contract: the map, how to play, the two
 * chapters of the story, settings, the sources and the sound switch. It
 * opens from the three-line button on the title and on the campaign map.
 */
export function GameMenu({ where, onClose }: Props) {
  const game = useGame();
  const muted = game.settings.muted;
  const leave = (hash: string) => {
    sfx.select();
    onClose();
    game.go(hash);
  };
  const over = (open: () => void) => () => {
    sfx.select();
    open();
  };

  return (
    <Modal className="pause game-menu" labelledBy="game-menu-title" onClose={onClose}>
      <div className="pause-panel">
        <span className="screw tl" aria-hidden="true" />
        <span className="screw tr" aria-hidden="true" />
        <h2 id="game-menu-title" className="dymo">
          Menu
        </h2>
        <nav className="pause-keys menu-keys" aria-label="Menu">
          {/* Two to a row: the game, the story, the settings, the sources. */}
          {where === 'title' ? (
            <button type="button" className="keybtn" data-modal-focus {...itemSound} onClick={() => leave('#/bench')}>
              Campaign map <small>every contract</small>
            </button>
          ) : (
            <button type="button" className="keybtn" data-modal-focus {...itemSound} onClick={() => leave('#/')}>
              Title <small>the front of the bench</small>
            </button>
          )}
          <button type="button" className="keybtn" aria-haspopup="dialog" {...itemSound} onClick={over(game.openHowTo)}>
            How to play <small>30 seconds</small>
          </button>
          {INTRO_CHAPTERS.map((c) => (
            <button key={c.id} type="button" className="keybtn" {...itemSound} onClick={() => leave(`#/intro/${c.id}`)}>
              {c.menu} <small>{c.title.toLowerCase()}</small>
            </button>
          ))}
          {where === 'map' && (
            <button type="button" className="keybtn" {...itemSound} onClick={() => leave('#/manual')}>
              Field Manual <small>what you have met</small>
            </button>
          )}
          <button type="button" className={`keybtn ${where === 'title' ? 'span' : ''}`} aria-haspopup="dialog" {...itemSound} onClick={over(game.openSettings)}>
            Settings <small>sound, display, game</small>
          </button>
          <a className="keybtn" href="#/how-real" {...itemSound} onClick={() => sfx.select()}>
            How real is this? <small>the sources</small>
          </a>
          <a className="keybtn" href="https://github.com/rarya02/hammer-time" {...itemSound}>
            Source <small>the code</small>
          </a>
        </nav>
        <div className="menu-foot">
          <button type="button" className="toggle" role="switch" aria-checked={!muted} {...itemSound} onClick={game.toggleSound}>
            <span className="engrave">Sound</span>
            <span className="toggle-track" aria-hidden="true">
              <i />
            </span>
            <span className="state">{muted ? 'off' : 'on'}</span>
          </button>
          <button type="button" className="key small" onClick={onClose}>
            Close <kbd className="keycap">Esc</kbd>
          </button>
        </div>
      </div>
    </Modal>
  );
}
