import type { ReactNode } from 'react';
import { BenchBackdrop } from './BenchFrame';

interface Props {
  /** The way back: to wherever this page was opened from. */
  back: { href: string; label: string };
  children: ReactNode;
}

/** A sheet of paper on the bench: the Field Manual, the sources and the mixer as pages of their own. */
export function PaperPage({ back, children }: Props) {
  return (
    <div className="bench paper-page">
      <BenchBackdrop />
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="bench-top">
        <nav className="page-nav" aria-label="Back">
          <a className="dymo back" href={back.href}>
            <span aria-hidden="true">{'◂'}</span> {back.label}
          </a>
        </nav>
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
