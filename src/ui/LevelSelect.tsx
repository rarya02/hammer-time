import { ATTACK_LEVELS, DEFEND_LEVELS } from '../levels';
import { describeDefense, pct } from './format';
import type { Progress } from './progress';

interface Props {
  progress: Progress;
}

export function LevelSelect({ progress }: Props) {
  return (
    <div className="screen menu">
      <header className="level-head">
        <p className="eyebrow">Corvane Memory Systems / audit</p>
        <h2>The bench</h2>
      </header>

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
