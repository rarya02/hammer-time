# Hammer Time

Hammer Time is a browser puzzle game about Rowhammer, the DRAM bug where reading one row of memory over and over makes the bits in the rows next to it leak and flip. You build access patterns that flip a bit you are not allowed to touch, then fight past real defenses: faster refresh, PARA, TRR and Half-Double. Finally you meet Graphene, which cannot be beaten, and switch sides to defend memory at the lowest cost. It takes about a minute to learn and runs entirely in your browser.

> **Gameplay GIF:** coming soon. Save the recording as `docs/gameplay.gif` and replace this line with `![Hammer Time gameplay](docs/gameplay.gif)`.

**Play it:** https://rarya02.github.io/hammer-time/

## How to play

1. Click attacker rows (marked **A**) to build a looped access pattern.
2. Press **Run**. Every activation drains charge from the rows next to it.
3. Flip the bracketed target bit before the regular refresh restores it.

Keyboard: `Tab` to a row, `Enter` to add it, `Up`/`Down` to move between rows, `Space` to run or pause, `S` to step, `R` to reset, `F` to skip to the end, `H` for the hint, `Backspace` to remove the last step.

| Mode | Levels |
| --- | --- |
| Attack | First Hammer, Sandwich, Faster Refresh, Lucky Streak (PARA), Table Flood (TRR), Half-Double, The Wall (Graphene) |
| Defend | Hold the Line, Flood Warning, Blast Radius. Pick and tune a defense; zero flips at the lowest overhead wins. |
| Sandbox | Every parameter exposed. |

## Run locally

Requires Node 20.19+ or 22.12+.

```sh
npm install
npm run dev      # start the dev server
npm test         # run the unit tests
npm run build    # type check and build to dist/
npm run preview  # serve the production build
```

The build uses a relative base (`./`), so `dist/` works from any path. Pushing to `main` deploys to GitHub Pages through `.github/workflows/deploy.yml`. In the repository settings, set Pages to use GitHub Actions as its source.

## The simulation model

The simulation core in `src/sim` is plain TypeScript with no React. It is deterministic and fully unit tested.

- **Memory.** A grid of rows and cells (16 x 32 by default). Each cell stores a bit, a charge from 0 to 1, and a flip threshold drawn from a seeded RNG, so every level plays out the same way.
- **Ticks.** One tick is at most one row activation. Activating a row restores its own charge and drains `d1` from every cell in the rows above and below it. An optional weaker `d2` reaches two rows away.
- **Double-sided.** If the victim's other neighbor was activated within the last `pairWindow` ticks, the hit is multiplied by `doubleSidedBoost`. The pair window is longer than any winning pattern, so decoys do not cancel the boost.
- **Flips.** A cell flips when its charge loss reaches its threshold. Flips are permanent: refresh restores charge, but it rewrites the wrong value.
- **Refresh.** Every `refreshInterval` ticks, all rows are restored. That caps the attacker's budget per window.
- **Defensive refreshes are activations.** When a defense refreshes a row, that row disturbs its own neighbors. This is the effect Half-Double exploits.
- **Defenses** are plugins with one interface (`onActivate`, `onTick`, `onWindowRefresh`, `getOverhead`, `inspect`):
  - **Faster refresh:** extra full refreshes inside each window.
  - **PARA:** on each activation, refresh both neighbors with probability `p`.
  - **TRR:** a small table of counters. At the threshold it refreshes the row's neighbors. When the table is full, a new row evicts the lowest count, and ties go to the oldest entry. Cycling through more rows than the table holds (TRRespass) beats it.
  - **Graphene:** Misra-Gries counters with a spillover counter and a configurable refresh radius, reset every window.
- **Overhead** is the number of rows the defense refreshed divided by workload activations.

### What the tests prove

- Every attack level is solvable: a test runs a known winning pattern and checks that the target flips within the budget. The obvious wrong patterns are checked to fail.
- Every defender level has a reference defense with zero flips at or under par, plus defenses that must fail.
- The Wall cannot be beaten. `grapheneGuarantee` computes an upper bound on any cell's charge loss under four checked assumptions: enough counters (`counters + 1 > W / T`), a radius that covers distance-2 disturbance, counters reset in step with the refresh window, and refresh side effects plus `d2` included in the bound. The bound is below the weakest cell's threshold. On top of that, the tests run every 1- and 2-row pattern and 2,400 random patterns, and check that no observed loss exceeds the bound.

## How real is this?

This is a teaching simulation, not an exploit. The numbers are scaled down: real attacks need tens of thousands of activations or more per refresh window. The defenses are simplified versions of the published designs. The in-game "How real is this?" page lists every simplification.

Research the game is based on:

- Y. Kim et al. *Flipping Bits in Memory Without Accessing Them: An Experimental Study of DRAM Disturbance Errors.* ISCA 2014.
- P. Frigo et al. *TRRespass: Exploiting the Many Sides of Target Row Refresh.* IEEE S&P 2020.
- Y. Park et al. *Graphene: Strong yet Lightweight Row Hammer Protection.* MICRO 2020.
- Half-Double, disclosed by Google in 2021. Paper: A. Kogler et al. *Half-Double: Hammering From the Next Row Over.* USENIX Security 2022.

## Project structure

```
src/
  sim/      simulation core: memory, RNG, simulation loop, defenses, Graphene bound
  levels/   levels as data, plus solvability and Graphene proof tests
  ui/       React components, canvas renderer, controller, saved progress
```

## License

MIT. See [LICENSE](LICENSE).
