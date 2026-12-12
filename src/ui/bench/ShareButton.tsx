import { useEffect, useRef, useState } from 'react';

/**
 * Copies a short result to the clipboard. Where the clipboard is refused,
 * the text appears in a box, selected, ready to copy by hand.
 */
export function ShareButton({ text, className = 'key' }: { text: string; className?: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'manual'>('idle');
  const boxRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (state !== 'copied') return;
    const t = window.setTimeout(() => setState('idle'), 2200);
    return () => window.clearTimeout(t);
  }, [state]);
  useEffect(() => {
    if (state === 'manual') boxRef.current?.select();
  }, [state]);

  const copy = () => {
    try {
      const p = navigator.clipboard?.writeText(text);
      if (!p) throw new Error('no clipboard');
      p.then(
        () => setState('copied'),
        () => setState('manual'),
      );
    } catch {
      setState('manual');
    }
  };

  return (
    <span className="share">
      <button type="button" className={`${className} share-btn ${state === 'copied' ? 'copied' : ''}`} onClick={copy}>
        {state === 'copied' ? 'Copied' : 'Share result'}
      </button>
      <span className="visually-hidden" role="status">
        {state === 'copied' ? 'Result copied to the clipboard.' : ''}
      </span>
      {state === 'manual' && (
        <label className="share-manual">
          <span>The clipboard is not available here. Copy this:</span>
          <textarea ref={boxRef} readOnly rows={5} value={text} />
        </label>
      )}
    </span>
  );
}
