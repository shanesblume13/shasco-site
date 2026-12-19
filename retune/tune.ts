// Tunes the engine's weights on Shane's Angel Tuning songbook, then checks them on standard tuning.
import { parseChord, shapes, rank, fmt, tuning, prepare, rankOf, FEATURES, type Weights, type Shape } from './engine.ts';

const ANGEL = tuning('Angel', 'G C D G G D');
const STANDARD = tuning('Standard', 'E A D G B E');

// From Research/Angel Tuning Songbook.md (sparta-vault).
const BOOK: [string, string][] = [['G', '0-0-0-0-0-0'], ['C', '5-0-2-0-0-0'], ['D', 'x-2-0-2-0-0'], ['Em', '4-2-2-0-0-0'], ['Am', '2-0-2-2-0-0'], ['F', 'x-x-3-2-0-0'], ['G7', 'x-x-3-4-0-0'], ['Bb', 'x-x-3-3-3-0'], ['A7sus4', 'x-x-2-2-0-0'], ['Dm', 'x-x-0-2-2-3'], ['E', '1-x-2-4-4-x'], ['Bm', 'x-x-4-4-4-0'], ['F#m', 'x-x-4-2-2-4'], ['C/B', '4-0-2-0-0-0']];
// The open chords every beginner book teaches. Used as a guard, not as training targets.
const STD: [string, string[]][] = [['C', ['x-3-2-0-1-0']], ['G', ['3-2-0-0-0-3', '3-2-0-0-3-3']], ['D', ['x-x-0-2-3-2']], ['A', ['x-0-2-2-2-0']], ['E', ['0-2-2-1-0-0']], ['Am', ['x-0-2-2-1-0']], ['Em', ['0-2-2-0-0-0']], ['Dm', ['x-x-0-2-3-1']], ['A7', ['x-0-2-0-2-0']], ['D7', ['x-x-0-2-1-2']], ['E7', ['0-2-0-1-0-0', '0-2-2-1-3-0']], ['G7', ['3-2-0-0-0-1']], ['C7', ['x-3-2-3-1-0']], ['B7', ['x-2-1-2-0-2']], ['Asus4', ['x-0-2-2-3-0']], ['Dsus4', ['x-x-0-2-3-3']], ['Cmaj7', ['x-3-2-0-0-0']], ['Fmaj7', ['x-x-3-2-1-0']]];

const prep = (t: typeof ANGEL, set: [string, string[]][]) => set.map(([name, want]) => { const list = shapes(parseChord(name), t); const idx = want.map(x => list.findIndex(s => fmt(s.frets) === x)); return { name, want, list, mat: prepare(list), idx }; });
const angel = prep(ANGEL, BOOK.map(([n, s]) => [n, [s]]));
const std = prep(STANDARD, STD);

function score(set: ReturnType<typeof prep>, w: Weights) {
  let top3 = 0, top1 = 0; const ranks: (number | null)[] = []; const wv = FEATURES.map(k => w[k]);
  for (const { mat, idx } of set) {
    const found = idx.filter(i => i >= 0).map(i => rankOf(mat, i, wv));
    const r = found.length ? Math.min(...found) : null;
    ranks.push(r); if (r !== null && r <= 3) top3++; if (r === 1) top1++;
  }
  return { top3, top1, ranks, mean: ranks.reduce<number>((a, b) => a + Math.min(b ?? 200, 200), 0) / ranks.length };
}

// Standard tuning is a guard: weights that stop finding the beginner open chords are thrown out.
const GUARD = Number(process.argv[3] ?? 12);
// Seeded random search over small whole-number weights.
let seed = 42; const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const RANGE: Record<string, number[]> = { mutedHigh: [0, 1, 2, 4], thin: [0, 1, 2, 4], fingers: [0.5, 1, 2, 3], highFret: [0, 0.25, 0.5, 1], span: [0, 0.5, 1, 2], muted: [0.25, 0.5, 1, 2], bassFifth: [0, 0.5, 1, 2], bassOther: [0, 1, 2, 4], noThird: [0, 1, 2, 4], noFifth: [0, 0.5, 1, 2], openExtras: [0, 0.5, 1, 2], frettedExtras: [0, 1, 2, 4], innerMute: [0, 1, 2, 4] };
let best: { w: Weights; s: ReturnType<typeof score> } | null = null;
for (let it = 0; it < Number(process.argv[2] ?? 3000); it++) {
  const w = Object.fromEntries(FEATURES.map(k => [k, RANGE[k][Math.floor(rnd() * RANGE[k].length)]])) as Weights;
  const s = score(angel, w);
  if (score(std, w).top3 < GUARD) continue; // must still pick the standard open chords
  if (!best || s.top3 > best.s.top3 || (s.top3 === best.s.top3 && s.mean < best.s.mean)) best = { w, s };
}
// Refine: a ranking perceptron. For each book shape, push the weights so that shapes beating it cost more.
{
  const m = FEATURES.length; let w = FEATURES.map(k => best!.w[k]);
  const cost = (mat: Float64Array, i: number, w: number[]) => { let s = 0; for (let j = 0; j < m; j++) s += w[j] * mat[i * m + j]; return s; };
  for (let epoch = 0; epoch < 300; epoch++) {
    for (const { mat, idx } of angel) {
      const t = idx.find(i => i >= 0); if (t === undefined) continue;
      const n = mat.length / m, ct = cost(mat, t, w);
      const beat: number[] = []; for (let i = 0; i < n; i++) if (i !== t && cost(mat, i, w) <= ct) beat.push(i);
      if (beat.length < 3) continue; // already in the top three
      beat.sort((a, b) => cost(mat, a, w) - cost(mat, b, w));
      for (const o of beat.slice(0, 5)) for (let j = 0; j < m; j++) w[j] = Math.max(0, w[j] + 0.02 * (mat[o * m + j] - mat[t * m + j]));
    }
    const cand = Object.fromEntries(FEATURES.map((k, j) => [k, Math.round(w[j] * 100) / 100])) as Weights;
    const s = score(angel, cand);
    if (score(std, cand).top3 < GUARD) continue;
    if (s.top3 > best!.s.top3 || (s.top3 === best!.s.top3 && s.mean < best!.s.mean)) best = { w: cand, s };
  }
}
const held = score(std, best!.w);
console.log('weights', JSON.stringify(best!.w));
console.log(`Angel (tuned on): top3 ${best!.s.top3}/${angel.length}, top1 ${best!.s.top1}, ranks ${JSON.stringify(best!.s.ranks)}`);
console.log(`Standard (guard, needs ${GUARD}): top3 ${held.top3}/${std.length}, top1 ${held.top1}, ranks ${JSON.stringify(held.ranks)}`);
for (const [i, a] of angel.entries()) console.log(`  ${a.name.padEnd(7)} book ${a.want[0].padEnd(13)} rank ${best!.s.ranks[i]}  engine top: ${rank(a.list, best!.w).slice(0, 3).map(s => fmt(s.frets)).join('  ')}`);
for (const [i, a] of std.entries()) console.log(`  STD ${a.name.padEnd(6)} want ${a.want[0].padEnd(13)} rank ${held.ranks[i]}  engine top: ${rank(a.list, best!.w).slice(0, 3).map(s => fmt(s.frets)).join('  ')}`);
