import { ATTACK_LEVELS } from '../levels';
import { grapheneGuarantee, resolveConfig } from '../sim';

function wallBound() {
  const wall = ATTACK_LEVELS.find((l) => l.id === 'the-wall');
  if (!wall || wall.defense.id !== 'graphene') return null;
  const cfg = resolveConfig(wall.sim);
  const g = wall.defense;
  const bound = grapheneGuarantee({
    counters: g.counters,
    threshold: g.threshold,
    radius: g.radius,
    refreshInterval: cfg.refreshInterval,
    d1: cfg.disturbance.d1,
    d2: cfg.disturbance.d2,
    doubleSidedBoost: cfg.disturbance.doubleSidedBoost,
    refreshDisturbs: cfg.refreshDisturbs,
  });
  const weakest = Math.min(...cfg.overrides.map((o) => o.threshold ?? 1), cfg.thresholds.min);
  return { g, cfg, bound, weakest };
}

export function HowReal() {
  const w = wallBound();
  return (
    <article className="paper manual prose">
      <div className="sheet-frame">
      <p className="manual-head">Service manual / appendix A: honesty about the model</p>
      <h1 className="manual-title">How real is this?</h1>
      <p className="lede">
        Hammer Time is a teaching simulation, not an exploit. It runs no code against your memory. The mechanisms are
        real; the numbers and the defenses are simplified so a puzzle fits on one screen.
      </p>

      <h3>Is the bug real?</h3>
      <p>
        Yes. The intro says one flipped bit in the right place can turn &quot;guest&quot; into &quot;admin&quot;, that the flips were shown on
        ordinary computers in 2014, and that chip makers are still fighting them. Each part has a source:
      </p>
      <ul>
        <li>
          <strong>2014, measured.</strong> Kim and others flipped bits in 110 of the 129 ordinary memory modules they tested, and did it on
          Intel and AMD machines with a normal program that only reads memory (Kim et al., ISCA 2014, below).
        </li>
        <li>
          <strong>2015, exploited.</strong> Researchers at Google Project Zero flipped bits in the tables that say which memory a program
          may touch, and an unprivileged Linux program ended up with control of the whole machine (M. Seaborn and T. Dullien,{' '}
          <em>Exploiting the DRAM rowhammer bug to gain kernel privileges</em>, Project Zero, March 2015). That is the &quot;guest&quot; to
          &quot;admin&quot; step. The real bit sits in a page table, not next to a word.
        </li>
        <li>
          <strong>2020, the fix bypassed.</strong> Chip makers answered with TRR. TRRespass showed that many-sided patterns get past it on
          DDR4 (Frigo et al., below).
        </li>
        <li>
          <strong>2025, still flipping.</strong> Phoenix, from ETH Zurich and Google, flipped bits on all 15 DDR5 modules it tested from one
          major vendor (<em>Phoenix: Rowhammer Attacks on DDR5 with Self-Correcting Synchronization</em>, 2025).
        </li>
      </ul>

      <h3>What is scaled down</h3>
      <ul>
        <li>
          <strong>Activation counts.</strong> Here a weak cell flips after a few dozen activations. Real attacks need
          tens of thousands of activations or more within one refresh window, and the threshold varies by chip
          generation and vendor.
        </li>
        <li>
          <strong>Time.</strong> One tick is one row activation. Real DRAM refreshes every row within 64 ms (32 ms on
          some newer parts), and an activation takes tens of nanoseconds.
        </li>
        <li>
          <strong>Geometry.</strong> Rows here are numbered in physical order. Real chips remap rows internally, so
          finding true neighbors is part of the attack.
        </li>
      </ul>

      <h3>What is simplified</h3>
      <ul>
        <li>Every activation is a row activation (closed page). Real controllers may keep a row open, so attackers must force row buffer misses.</li>
        <li>Disturbance does not depend on the data stored in neighboring rows. In real chips it does.</li>
        <li>Every cell in a victim row loses the same charge per hit; only the per cell threshold varies.</li>
        <li>
          The double-sided boost is a fixed multiplier when both neighbors were activated within a short window. Real
          double-sided hammering is stronger for physical reasons this model does not try to capture.
        </li>
        <li>
          <strong>TRR</strong> in real DDR4 is vendor specific and undocumented. Here it is a small counter table with a
          documented eviction rule (lowest count, oldest first on ties).
        </li>
        <li>
          <strong>PARA</strong> refreshes both neighbors with probability p. The original proposal picks one neighbor.
        </li>
        <li>
          <strong>Graphene</strong> is reduced to its core: Misra-Gries counters that reset each refresh window, and a
          configurable blast radius.
        </li>
        <li>ECC, memory isolation and other system level defenses are not modeled.</li>
        <li>
          The intro says a full bucket is a 1. Real chips also have cells wired the other way round, where a charged cell stores a 0, so
          real flips go in both directions.
        </li>
      </ul>

      {w && (
        <>
          <h3>Why The Wall cannot be beaten</h3>
          <p>
            The Wall uses Graphene with {w.g.counters} counters, threshold T = {w.g.threshold}, radius {w.g.radius}, and a
            window of W = {w.cfg.refreshInterval} activations. The guarantee rests on four assumptions, all checked by
            the test suite:
          </p>
          <ol>
            <li>
              <strong>Enough counters:</strong> counters + 1 &gt; W / T ({w.g.counters} + 1 &gt; {w.cfg.refreshInterval} /{' '}
              {w.g.threshold}). The spillover count then stays below T, so no row can reach T activations untracked.
            </li>
            <li>
              <strong>Radius covers the blast:</strong> the distance-2 effect is on, so the radius must be at least 2.
              Every row that can disturb a victim also refreshes it when caught.
            </li>
            <li>
              <strong>Aligned reset:</strong> counters reset in the same tick as the regular refresh.
            </li>
            <li>
              <strong>Refresh side effects counted:</strong> Graphene's own refreshes are activations that disturb their
              neighbors (the Half-Double effect). The bound includes them and the distance-2 effect.
            </li>
          </ol>
          <p>
            Under these assumptions, no cell can lose more than{' '}
            <strong>{w.bound.maxLoss.toFixed(3)}</strong> charge between restorations, and the weakest cell needs{' '}
            <strong>{w.weakest.toFixed(2)}</strong>. Tests also run thousands of patterns and confirm no observed loss
            exceeds the bound. Break an assumption in the sandbox (fewer counters, radius 1 on a leaky chip) and the
            guarantee goes away.
          </p>
        </>
      )}

      <h3>Read the research</h3>
      <ul className="refs">
        <li>
          Y. Kim et al. <em>Flipping Bits in Memory Without Accessing Them: An Experimental Study of DRAM Disturbance
          Errors.</em> ISCA 2014. The paper that named Rowhammer and proposed PARA.
        </li>
        <li>
          P. Frigo et al. <em>TRRespass: Exploiting the Many Sides of Target Row Refresh.</em> IEEE S&amp;P 2020.
          Many-sided patterns that overflow TRR on DDR4.
        </li>
        <li>
          Y. Park et al. <em>Graphene: Strong yet Lightweight Row Hammer Protection.</em> MICRO 2020. Misra-Gries
          counters with a provable guarantee.
        </li>
        <li>
          Half-Double, disclosed by Google in 2021 (A. Kogler et al., <em>Half-Double: Hammering From the Next Row
          Over</em>, USENIX Security 2022). Mitigative refreshes become hammers.
        </li>
      </ul>
      </div>
    </article>
  );
}
