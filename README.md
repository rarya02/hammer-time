# Hammer Time

**Flip one bit you are never allowed to touch.**

Hammer Time is a browser puzzle game about Rowhammer, the DRAM bug where opening one row of memory over and over makes the bits in the rows next to it leak and flip. You work at Streak Plate Labs, an independent test lab. Corvane Memory Systems says its chips cannot be hammered, and customers pay the lab to find out whether that is true. Each chip has one more defense than the last, until you meet one that holds, and Corvane becomes the customer: now the job is to defend its next chip. The lab and the vendor are both invented.

It takes under a minute to learn and runs entirely in your browser: [rarya02.github.io/hammer-time](https://rarya02.github.io/hammer-time/)

![Contract 1: the chip drops into the socket, row 05 is hammered, the lock bit flips and the contract is stamped BREACHED](docs/gameplay.gif)

## Features

- **Ten contracts in two acts.** Act 1 is seven attack contracts on chips from 2014 to 2023: single-sided and double-sided hammering, faster refresh, PARA, TRR and the TRRespass flood, Half-Double, and Graphene, which holds. Act 2 puts you in the other chair for three more, with Corvane as the customer, where you pick and tune the defense against a scripted attacker.
- **A test bench at night.** The chip sits in a socket with its lid off, so you can see every cell and how much charge it holds. A row lights along its length each time it is opened, the rows next to it jolt and leak, and the lock bit's charge is traced live on an oscilloscope against the line where it flips.
- **A handler.** PARITY briefs every contract on a paper tape, reacts to how it went, and gives up to three hints if you ask: a nudge, a plain hint, and after three failed runs, a working answer.
- **Failures that explain themselves.** A failed run says why in plain words, built from what the simulation did, and shows the moment it was decided: the lock bit's low point on a plot, and the defense's table as it stood just before it acted.
- **A one-minute intro in two chapters.** *The bug* is seven pictures drawn with the game's own cells, for someone who has never heard of any of this: cells, rows, leaking, the refresh, the flaw, hammering, and why it matters. The hammering one is yours to play: press fast enough and a cell flips before the refresh can save it, too slow and the refresh fills it back up. *The job* sets up the story in four more: the vendor, the lab, the contract, and your handler. The intro plays by itself exactly once, the first time a new player presses Play, and can be skipped at any point. After that it is only ever a replay, asked for from the menu, the settings panel or the Field Manual. Resetting progress makes you new again, so it plays once more.
- **A guided first contract**, one instruction at a time, then one-sentence callouts the first time anything new appears, all filed in a Field Manual you can open from any contract.
- **Stars, a campaign map and eight commendations.** Chips are sealed until the one before is closed, and the end of each act has a report with a spoiler-free result to share.
- **A sandbox** with every parameter exposed, presets for the four classic attacks, and a probe you can put on any cell.
- **Synthesized sound and music.** Every effect and all of the music is made with the Web Audio API. The title theme is a low drone, a sparse melody in D minor and a tick that counts out the chip's refresh window; it is composed as it plays and runs about four and a half minutes before its form repeats. It plays on the title, the map and the reports.
- **Music that follows the run.** Contracts have a bed of their own from the same soundtrack as the title theme: the same instruments, in A minor, the key a fifth above the title's D minor, at 83 beats a minute against the title's 56. There is very little in it. The core is the low drone and a soft pulse, one tick on the first beat of the bar and one on the third. There is no melody and there are no chords: about every half a minute one struck note, or two, and then drone and pulse alone again. So what you hear changing is the run. Starting one adds the other two beats and a single held note over the drone, and as the lock bit leaks toward its flip the pulse divides into eighths and then sixteenths, the tick climbs in pitch and the filters open. It gets tighter, not louder, and it all lets go each time a refresh fills the bit back up. A win resolves over the drone, a fail drops to silence, and a paused run is heard as if from the next room. Act 2 is a steadier variation, with its notes on the beat at even distances and a pulse that divides only once, and The Wall a colder one, with a rare high bell and half the strikes. The two hand over with an equal-power crossfade. A test holds the bed to being far sparser than the title: under a third of its melody notes a minute, never more than two in a figure, and no chord progression.
- **One button and one menu.** The title screen is the logo and a single key: Play for a new player, Continue with the next open contract for a returning one. Everything else is behind a three-line button that sits in the same top right corner on the title, the campaign map and every contract, where it opens the pause menu.
- **One settings panel**, opened from the menu, the map and the pause menu: master, music and effects volume, the bench hum, mute all, reduce motion (which can overrule the system setting either way), screen shake, the default run speed, unlock all contracts, replay the intro, and reset progress behind a confirmation. Every change applies at once and is remembered. A mixer at `#/mixer` tunes every sound and every layer of the music by ear, with the title theme and the contract theme side by side to compare.
- **A way back from everywhere.** `Esc` or the menu button pauses a contract and offers Resume, Restart, Settings, the Field Manual, the campaign map and the title. A strip at the top of every contract says which act, contract and chip this is, with arrows to the contracts on either side. Every result sheet ends with the same three choices: next contract, retry, campaign map. The browser's back button goes to the previous screen.
- **A bench that powers on.** Browsers only allow sound after a first press, so the title waits dark until you press a key or tap, then the lamp, the logo and the instruments come on. With sound switched off it skips straight to the title.
- **Accessible.** Everything works from the keyboard, readings are announced to screen readers, nothing is shown by color alone, motion and shake switch off under `prefers-reduced-motion` or from the settings panel, and phones get their own layout with the oscilloscope pinned to the top and the menu and back controls along the bottom, under the thumb.

## How to play

1. Pick a row marked **+** to add it to your pattern. The bench opens the rows of your pattern in a loop, one per tick.
2. Press **Run**. Each time a row is opened, the rows right next to it leak a little.
3. Flip the **lock bit** before the refresh fills it back up. It is the pale cell in brackets, and it flips when its charge reaches the red line.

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
| `Esc` | Close whatever is on top: a callout or a dialog. In the intro and the tutorial it asks before it skips: `Enter` skips, `Esc` again stays. With nothing open, pause and open the menu |

### Scoring

- **Attack:** one star for flipping the lock bit, one for doing it within par ticks, one for a pattern no longer than par. Par comes from each contract's known solution, with 15 percent slack on the ticks so the same attack written in a different order earns the same stars. On Lucky Streak the tick count depends on PARA's coin flips, so that star asks instead whether your pattern flips the bit on all 20 of a fixed set of coin sequences.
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

- **Memory.** A grid of 16 rows by 32 cells. Each cell holds a bit, a charge from 0 to 1, and a flip threshold drawn from a seeded random number generator, so every contract plays out the same way.
- **Ticks.** In one tick at most one row is opened. The research calls this a row activation. Opening a row restores its own charge and makes every cell in the rows above and below it leak. On some chips a weaker leak reaches two rows away.
- **Double-sided.** When the row on a cell's other side was opened recently, the leak is three times as strong.
- **Flips.** A cell flips when it has leaked as far as its threshold, and stays flipped.
- **Refresh.** Every 64 ticks all rows are restored, which caps what an attacker can do in one window.
- **A defense's refresh opens the row.** When a defense refreshes a row, the rows next to that one leak. Half-Double exploits this.
- **Defenses** share one interface. Faster refresh adds full refreshes inside each window. PARA refreshes both neighbors of an opened row with probability `p`. TRR counts its busiest rows in a small table and refreshes a row's neighbors at a threshold; cycling more rows than the table holds beats it. Graphene uses Misra-Gries counters with a spillover counter and a refresh radius, and is provably sound when `counters + 1 > W / T`.
- **Overhead** is the number of rows a defense refreshed divided by the number of rows the attacker opened.

The tests prove that every attack contract can be won and that its known wrong patterns fail, that every defense contract has a reference defense that earns three stars, that every rotation, reversal and mirror image of each known solution also earns three stars, that each sandbox preset shows its effect, and that The Wall cannot be beaten: a computed bound on how far any cell can leak stays below the weakest threshold, and 2,400 random patterns plus every one and two row pattern stay under that bound.

## How real is this?

This is a teaching simulation, not an exploit. The numbers are scaled down, since a real attack has to open a row tens of thousands of times or more per refresh window, and the defenses are simplified versions of the published designs. The in-game "How real is this?" page lists every simplification.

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
  levels/     the contracts as data, plus solvability and Graphene proof tests
  game/       the rules around the sim: intro script, story, stars, commendations, mechanics, explanations, sharing
  ui/         app shell, controller, saved progress and settings, the settings panel, the Escape stack, synthesized sound and music
  ui/intro/   the intro: two chapters of scenes drawn as functions of time, and the hammering race
  ui/bench/   the bench: die renderer, instruments, deck, pause menu, result sheets, map, reports, Field Manual, mixer
  styles/     design tokens and the bench world
```

Fonts are self-hosted from npm packages and there are no audio files, so the game makes no requests to other sites.

## License

MIT. See [LICENSE](LICENSE).
