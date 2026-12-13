interface Props {
  onClick: () => void;
  /** What the menu is, when "Menu" alone would not say: "Pause menu". */
  hint?: string;
  inert?: boolean;
}

/**
 * The three-line button. It sits in the top right corner of the title, the
 * campaign map and every contract, so the menu is always in the same place.
 */
export function MenuButton({ onClick, hint, inert }: Props) {
  return (
    <button type="button" className="dymo menu-btn" onClick={onClick} aria-haspopup="dialog" title={hint} inert={inert}>
      <span className="menu-bars" aria-hidden="true" />
      <span className="menu-word">Menu</span>
    </button>
  );
}
