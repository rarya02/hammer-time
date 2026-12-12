# Hammer Time

Hammer Time is a browser puzzle game about Rowhammer, the DRAM bug where reading one row of memory over and over makes the bits in the rows next to it leak and flip. You play a red team operator on contract to break the chips of a fictional memory vendor, Corvane Memory Systems. Each contract is one chip generation with one more defense: faster refresh, PARA, TRR, and the Half-Double trick that turns TRR against itself. The last chip, with Graphene inside, cannot be broken, and Corvane hires you to design the next one. It takes about a minute to learn and runs entirely in your browser.

![Contract 1: the chip drops into the socket, row 05 is hammered, the lock bit flips and the contract is stamped BREACHED](docs/gameplay.gif)

**Live demo coming soon.** In the meantime, run it locally (see below).

## How to play

Every contract is played on a test bench. The chip sits in a socket with its lid off, so you can see the cells: each one is a well, and its charge is how full the well is.

1. Pick a row marked **+** to add it to your pattern. Your pattern loops, one strike per tick.
2. Press **Run**. Every strike leaks charge out of the rows next to it.
3. Flip the **lock bit** before the refresh tops it back up. It is the pale well in brackets, and it gives way when its level reaches the red line. The oscilloscope draws its charge against that line for the whole run.

The first contract is a guided tutorial that takes under a minute. The handler, PARITY, briefs you on a paper tape and will give up to three hints per contract if you ask.

Keyboard: `Tab` to a row, `Enter` to add it, `Up`/`Down` to move between rows, `Space` to run or pause, `S` to step, `R` to reset, `F` to skip to the end, `H` for a hint, `M` for the Field Manual, `Backspace` to remove the last step.

| Mode | Levels |
| --- | --- |
| Act 1, attack | First Hammer, Sandwich, Faster Refresh, Lucky Streak (PARA), Table Flood (TRR), Half-Double, The Wall (Graphene) |
| Act 2, defend | Hold the Line, Flood Warning, Blast Radius. Pick and tune a defense; zero flips at the lowest overhead wins. |
| Sandbox | Every parameter exposed, plus presets for single-sided, double-sided, many-sided and Half-Double. Opens after contract 3. |

Chips on the campaign map are sealed until the one before is closed. A switch on the map unlocks everything. New mechanics are announced once, in one sentence, and filed in the Field Manual.

### Attack scoring

- One star for flipping the lock bit, one for doing it within par ticks, one for a pattern no longer than par.
- Par comes from the level's known solution. Par ticks carry 15 percent slack, rounded up, so the same attack written in a different order earns the same stars.
- On Lucky Streak the tick count is decided by PARA's coin flips, so the second star is not about ticks. It asks whether the pattern was good or lucky: it must flip the bit on all 20 of a fixed set of coin sequences.
- A failed run says why in plain words and shows the moment it was decided: the lock bit's low point on a plot, and the defense's table as it stood just before it acted.

### Defender scoring

- A defense must let no bit flip for the whole run. PARA is random, so it is run on 20 seeds and only counts as held if it holds on all of them. Its overhead is the average.
- Stars compare overhead to par, which is the cheapest correctly sized defense rounded up: 3 stars at or under par, 2 stars up to twice par, 1 star above that.
- A defense that holds against the scripted attacker but is undersized for the level's attack class is capped at 2 stars. TRR needs at least as many entries as an attacker in the class can use (2 for double-sided, 5 for many-sided). Graphene needs `counters + 1 > W / T`, and radius 2 when rows two away also leak.

## Run locally

Requires Node 20.19+ or 22.12+.

```sh
npm install
npm run dev      # start the dev server
npm test         # run the unit tests
npm run build    # type check and build to dist/
npm run preview  # serve the production build
```

The build uses a relative base (`./`), so `dist/` works from any path. `.github/workflows/deploy.yml` builds, tests and deploys to GitHub Pages. While the repository is private it only runs when triggered manually. When the repository goes public, restore the push trigger (see the comment in the workflow) and set Pages to use GitHub Actions as its source.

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
- Every defender level has a correctly sized reference defense that holds and earns 3 stars, plus defenses that must fail. Par equals the cheapest correctly sized defense, rounded up. Undersized defenses that happen to hold are capped at 2 stars, and a PARA setting that survives only the level's own seed counts as a breach.
- Each sandbox preset shows its effect: single-sided and double-sided flips, a flooded TRR table for many-sided, and TRR induced flips for Half-Double. Each preset also has a contrast case that must not flip.
- Leaving a level and coming back from the menu starts a clean run. Saved progress (cleared levels, best scores, failed runs) persists on purpose.
- Every known solution earns three stars, and so does every rotation, reversal and mirror image of it. On Lucky Streak the rating never looks at the tick count.
- Every wrong pattern and every failing defense the levels list gets a plain words explanation built from what the simulation did.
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
  sim/        simulation core: memory, RNG, simulation loop, defenses, Graphene bound
  levels/     levels as data, plus solvability and Graphene proof tests
  game/       the fiction and the rules around the sim: story, stars, mechanics, explanations
  ui/         app shell, controller, saved progress and settings, synthesized sound
  ui/bench/   the bench: die renderer, instruments, deck, result sheets, map, Field Manual
  styles/     design tokens and the bench world
```

Sound is synthesized with the Web Audio API; there are no audio files. Fonts are self-hosted from npm packages. Animation, shake and ambient motion are switched off under `prefers-reduced-motion`.

## License

MIT. See [LICENSE](LICENSE).
