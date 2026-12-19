# Retune chord engine (prototype, 2026-12-19)

Scratch work, not a repo. Nothing here is committed, pushed or published.

- `engine.ts`: parses a chord name, lists every playable shape in a tuning (frets 0-7, up to 4 fingers, span 3), and scores each shape with 13 weighted costs (fingers, high fret, span, muted strings, high strings muted, bass not the root, missing third or fifth, non-chord notes on open or fretted strings, two-note shapes).
- `tune.ts`: tunes the weights on Shane's Angel Tuning songbook (14 shapes, G C D G G D) and checks them on 18 standard-tuning beginner chords it never saw. `node tune.ts 8000`
- `run.txt`: the last run. `weights.json`: the weights it chose.

Result (last run, `node tune.ts 8000 12`): 7 of 14 book shapes in the top three, 5 of them first (G, Bb, Dm, Bm, F#m; A7sus4 and C/B in the top three). Standard tuning is used as a guard: weights must still put 12 of 18 beginner open chords in the top three. The chosen weights put 14 of 18 there. Without the guard, the Angel score reached 7 of 14 but standard fell to 4 of 18, which is overfitting on 14 examples.

Misses: C, D, Em, Am, F, G7, E. Some are taste (the book lets open strings add color and reaches for a root in the bass). Some are engine faults: its C (x-0-0-0-0-0) and D (x-x-0-0-0-0) drop the third, which the weights should punish harder. E (1-x-2-4-4-x) needs a muted middle string and four fingers, which the engine nearly never ranks well.

Next: Shane plays the engine's pick against his shape for each miss; each verdict becomes a training pair.
