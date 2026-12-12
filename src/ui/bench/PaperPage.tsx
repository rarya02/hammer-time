import type { ReactNode } from 'react';
import { BenchBackdrop } from './BenchFrame';

/** A sheet of paper on the bench: the Field Manual and "How real is this?" as pages of their own. */
export function PaperPage({ children }: { children: ReactNode }) {
  return (
    <div className="bench paper-page">
      <BenchBackdrop />
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="bench-top">
        <a className="dymo back" href="#/bench">
          <span aria-hidden="true">{'◂'}</span> Bench
        </a>
        <div className="bench-top-right">
          <a className="plate" href="#/">
            Hammer Time
          </a>
        </div>
      </header>
      <main id="main" className="page-main" tabIndex={-1}>
        {children}
      </main>
    </div>
  );
}
