import { ATTACK_LEVELS, DEFEND_LEVELS } from '../levels';
import { describeDefense, pct } from './format';
import type { Progress } from './progress';

interface Props {
  progress: Progress;
  onOpen: (hash: string) => void;
}

export function LevelSelect({ progress, onOpen }: Props) {
  return (
    <div className="screen menu">
      <section className="hero">
        <p className="eyebrow">A puzzle game about DRAM disturbance errors</p>
        <h1 className="logo">
          HAMMER<span>TIME</span>
        </h1>
        <p className="lede">
          Memory cells leak when their neighbors are activated over and over. Flip a bit you are not allowed to touch,
          then build the defenses that stop it.
        </p>
        <div className="row-actions">
          <button type="button" className="btn primary big" onClick={() => onOpen(`#/attack/${ATTACK_LEVELS[0].id}`)}>
            Start hammering
          </button>
          <button type="button" className="btn big" onClick={() => onOpen('#/how-real')}>
            How real is this?
          </button>
        </div>
        <ol className="how">
          <li>
            <strong>Click</strong> attacker rows (A) to build a looped access pattern.
          </li>
          <li>
            <strong>Run</strong> it. Each activation drains charge from neighboring rows.
          </li>
          <li>
            <strong>Flip</strong> the bracketed target before the refresh restores it.
          </li>
        </ol>
      </section>

      <section aria-labelledby="attack-h">
        <h2 id="attack-h" className="section-title">
          Attack
        </h2>
        <ul className="cards">
          {ATTACK_LEVELS.map((l, i) => {
            const p = progress[l.id];
            return (
              <li key={l.id}>
                <a className={`card ${p?.completed ? 'done' : ''}`} href={`#/attack/${l.id}`}>
                  <span className="card-num">{String(i + 1).padStart(2, '0')}</span>
                  <span className="card-title">{l.title}</span>
                  <span className="card-sub">{describeDefense(l.defense)}</span>
                  <span className="card-status">
                    {p?.completed ? (p.conceded ? 'Conceded' : 'Cleared') : 'Not cleared'}
                  </span>
                </a>
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-labelledby="defend-h">
        <h2 id="defend-h" className="section-title">
          Defend
        </h2>
        <ul className="cards">
          {DEFEND_LEVELS.map((l, i) => {
            const p = progress[l.id];
            return (
              <li key={l.id}>
                <a className={`card defend ${p?.completed ? 'done' : ''}`} href={`#/defend/${l.id}`}>
                  <span className="card-num">D{i + 1}</span>
                  <span className="card-title">{l.title}</span>
                  <span className="card-sub">Par {l.par}% overhead</span>
                  <span className="card-status">
                    {p?.completed ? (
                      <>
                        <span aria-label={`${p.stars ?? 1} of 3 stars`}>
                          {'★'.repeat(p.stars ?? 1)}
                          {'☆'.repeat(3 - (p.stars ?? 1))}
                        </span>
                        {p.bestOverhead !== undefined && <> best {pct(p.bestOverhead)}</>}
                      </>
                    ) : (
                      'Not cleared'
                    )}
                  </span>
                </a>
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-labelledby="sandbox-h">
        <h2 id="sandbox-h" className="section-title">
          Sandbox
        </h2>
        <ul className="cards">
          <li>
            <a className="card sandbox" href="#/sandbox">
              <span className="card-num">SB</span>
              <span className="card-title">Free play</span>
              <span className="card-sub">Every parameter exposed</span>
            </a>
          </li>
        </ul>
      </section>
    </div>
  );
}
