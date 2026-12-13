# Hammer Time

**Flip one bit you are never allowed to touch.**

Hammer Time is a browser puzzle game about Rowhammer, the DRAM bug where reading one row of memory over and over makes the bits in the rows next to it leak and flip. You are a red team operator on contract to break the chips of a fictional memory vendor, Corvane Memory Systems. Each chip has one more defense than the last, until you meet one that cannot be broken, and Corvane hires you to design the next one.

It takes under a minute to learn and runs entirely in your browser: [rarya02.github.io/hammer-time](https://rarya02.github.io/hammer-time/)

![Contract 1: the chip drops into the socket, row 05 is hammered, the lock bit flips and the contract is stamped BREACHED](docs/gameplay.gif)

## Features

- **Ten levels in two acts.** Act 1 is seven attack contracts on chips from 2014 to 2023: single-sided and double-sided hammering, faster refresh, PARA, TRR and the TRRespass flood, Half-Double, and Graphene, which holds. Act 2 puts you in the other chair for three designs, where you pick and tune the defense against a scripted attacker.
- **A test bench at night.** The chip sits in a socket with its lid off, so you can see every cell as a well of charge. Strikes travel along the row, the neighbors jolt and leak, and the lock bit's charge is traced live on an oscilloscope against the line where it flips.
- **A handler.** PARITY briefs every contract on a paper tape, reacts to how it went, and gives up to three hints if you ask: a nudge, a plain hint, and after three failed runs, a working answer.
- **Failures that explain themselves.** A failed run says why in plain words, built from what the simulation did, and shows the moment it was decided: the lock bit's low point on a plot, and the defense's table as it stood just before it acted.
- **A 30-second intro to the bug.** Five pictures, drawn with the game's own cells, say what Rowhammer is before the first contract: buckets of charge, rows that disturb each other, the refresh, one flipped bit, and why it matters. It plays once and can be replayed from the title screen or the Field Manual.
- **A guided first contract**, one instruction at a time, then one-sentence callouts the first time anything new appears, all filed in a Field Manual you can open from any level.
- **Stars, a campaign map and eight commendations.** Chips are sealed until the one before is closed, and the end of each act has a report with a spoiler-free result to share.
- **A sandbox** with every parameter exposed, presets for the four classic attacks, and a probe you can put on any cell.
- **Synthesized sound and music.** Every effect and the title theme are made with the Web Audio API. The theme is a low drone, a sparse melody in D minor and a tick that counts out the chip's refresh window; it is composed as it plays, runs about four and a half minutes before its form repeats, and drops to a quiet bed during a level. There are separate controls for volume, music and the bench hum, and a mixer at `#/mixer` for tuning every level by ear.
- **A bench that powers on.** Browsers only allow sound after a first press, so the title waits dark until you press a key or tap, then the lamp, the logo and the instruments come on. With sound switched off it skips straight to the title.
- **Accessible.** Everything works from the keyboard, readings are announced to screen readers, nothing is shown by color alone, motion and shake switch off under `prefers-reduced-motion`, and phones get their own layout with the oscilloscope pinned to the top.

## How to play

1. Pick a row marked **+** to add it to your pattern. The pattern loops, one strike per tick.
2. Press **Run**. Every strike leaks charge out of the rows right next to it.
3. Flip the **lock bit** before the refresh tops it back up. It is the pale well in brackets, and it gives way when its level reaches the red line.

### Controls

| Key | Action |
| --- | --- |
| `Tab`, then `Enter` | Move to a row and add it to the pattern |
| `Up`, `Down` | Move between rows |
| `Space` | Run or pause |
| `S` | Step one tick |
| `R` | Reset the run |
| `F` | Skip to the end |
| `Backspace` | Remove the last step of the pattern |
| `H` | Ask PARITY for a hint |
| `M` | Open the Field Manual |
| `Esc` | Dismiss a callout, close a dialog, or skip the tutorial |

### Scoring

- **Attack:** one star for flipping the lock bit, one for doing it within par ticks, one for a pattern no longer than par. Par comes from each level's known solution, with 15 percent slack on the ticks so the same attack written in a different order earns the same stars. On Lucky Streak the tick count depends on PARA's coin flips, so that star asks instead whether your pattern flips the bit on all 20 of a fixed set of coin sequences.
- **Defend:** no bit may flip for the whole run. Stars compare the defense's overhead with par, the cheapest correctly sized defense: 3 at or under par, 2 up to twice par, 1 above. PARA is judged on 20 coin sequences, and a defense sized only for the scripted attacker, not for its whole class of attack, is capped at 2 stars.

## Run locally

Requires Node 20.19+ or 22.12+.

```sh
npm install
npm run dev      # start the dev server
npm test         # run the tests
npm run build    # type check and build to dist/
npm run preview  # serve the production build
```

The build uses a relative base (`./`), so `dist/` works from any path. `.github/workflows/deploy.yml` builds, tests and deploys to GitHub Pages.

## The simulation model

The simulation core in `src/sim` is plain TypeScript with no React. It is deterministic and unit tested, and the game is built around it without changing it.

- **Memory.** A grid of 16 rows by 32 cells. Each cell holds a bit, a charge from 0 to 1, and a flip threshold drawn from a seeded random number generator, so every level plays out the same way.
- **Ticks.** One tick is at most one row activation. Activating a row restores its own charge and drains every cell in the rows above and below it. On some chips a weaker drain reaches two rows away.
- **Double-sided.** When a victim's other neighbor was activated recently, the drain is three times as strong.
- **Flips.** A cell flips when its charge loss reaches its threshold, and stays flipped.
- **Refresh.** Every 64 ticks all rows are restored, which caps what an attacker can do in one window.
- **Defensive refreshes are activations.** When a defense refreshes a row, that row disturbs its own neighbors. Half-Double exploits this.
- **Defenses** share one interface. Faster refresh adds full refreshes inside each window. PARA refreshes both neighbors of an activated row with probability `p`. TRR counts its busiest rows in a small table and refreshes a row's neighbors at a threshold; cycling more rows than the table holds beats it. Graphene uses Misra-Gries counters with a spillover counter and a refresh radius, and is provably sound when `counters + 1 > W / T`.
- **Overhead** is the number of rows a defense refreshed divided by the attacker's activations.

The tests prove that every attack level can be won and that its known wrong patterns fail, that every defender level has a reference defense that earns three stars, that every rotation, reversal and mirror image of each known solution also earns three stars, that each sandbox preset shows its effect, and that The Wall cannot be beaten: a computed bound on any cell's charge loss stays below the weakest threshold, and 2,400 random patterns plus every one and two row pattern stay under that bound.

## How real is this?

This is a teaching simulation, not an exploit. The numbers are scaled down, since real attacks need tens of thousands of activations or more per refresh window, and the defenses are simplified versions of the published designs. The in-game "How real is this?" page lists every simplification.

### Sources

- Y. Kim et al. *Flipping Bits in Memory Without Accessing Them: An Experimental Study of DRAM Disturbance Errors.* ISCA 2014.
- P. Frigo et al. *TRRespass: Exploiting the Many Sides of Target Row Refresh.* IEEE S&P 2020.
- Y. Park et al. *Graphene: Strong yet Lightweight Row Hammer Protection.* MICRO 2020.
- M. Seaborn and T. Dullien. *Exploiting the DRAM rowhammer bug to gain kernel privileges.* Google Project Zero, 2015.
- *Phoenix: Rowhammer Attacks on DDR5 with Self-Correcting Synchronization.* ETH Zurich and Google, 2025.
- Half-Double, disclosed by Google in 2021. Paper: A. Kogler et al. *Half-Double: Hammering From the Next Row Over.* USENIX Security 2022.

## Project structure

```
src/
  sim/        simulation core: memory, RNG, simulation loop, defenses, Graphene bound
  levels/     levels as data, plus solvability and Graphene proof tests
  game/       the rules around the sim: intro script, story, stars, commendations, mechanics, explanations, sharing
  ui/         app shell, controller, saved progress and settings, synthesized sound and music
  ui/intro/   the "What is Rowhammer?" intro: five scenes drawn as functions of time
  ui/bench/   the bench: die renderer, instruments, deck, result sheets, map, reports, Field Manual, mixer
  styles/     design tokens and the bench world
```

Fonts are self-hosted from npm packages and there are no audio files, so the game makes no requests to other sites.

## License

MIT. See [LICENSE](LICENSE).
