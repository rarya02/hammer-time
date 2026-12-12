export function ShortcutLegend({ hint = true, edit = true }: { hint?: boolean; edit?: boolean }) {
  return (
    <details className="legend">
      <summary>Keyboard</summary>
      <ul>
        <li>
          <kbd>Tab</kbd> to an attacker row, <kbd>Enter</kbd> adds it, <kbd>Up</kbd>/<kbd>Down</kbd> move between rows
        </li>
        <li>
          <kbd>Space</kbd> run or pause, <kbd>S</kbd> step, <kbd>R</kbd> reset, <kbd>F</kbd> skip to end
        </li>
        {edit && (
          <li>
            <kbd>Backspace</kbd> removes the last pattern step
          </li>
        )}
        {hint && (
          <li>
            <kbd>H</kbd> shows the hint
          </li>
        )}
      </ul>
    </details>
  );
}
