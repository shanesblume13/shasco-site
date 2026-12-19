// Retune chord engine (prototype). Finds playable shapes for a chord in any tuning and ranks them.
// Runs with: node engine.ts  (Node 22.18+ strips the types)

export const NOTE: Record<string, number> = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };

// Intervals above the root. 3rd and 5th are tagged so the engine knows what may be dropped.
const QUALITY: Record<string, number[]> = {
  '': [0, 4, 7], m: [0, 3, 7], '7': [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11],
  sus2: [0, 2, 7], sus4: [0, 5, 7], sus: [0, 5, 7], '7sus4': [0, 5, 7, 10], add9: [0, 4, 7, 2],
  '6': [0, 4, 7, 9], m6: [0, 3, 7, 9], '9': [0, 4, 7, 10, 2], dim: [0, 3, 6], aug: [0, 4, 8],
};

export type Chord = { name: string; root: number; tones: Set<number>; third: number | null; fifth: number | null; sevenths: number[]; bass: number; isSus: boolean };

export function parseChord(name: string): Chord {
  let main = name.trim(), bass: number | null = null;
  const slash = main.indexOf('/');
  if (slash > 0) { bass = NOTE[main.slice(slash + 1)]; main = main.slice(0, slash); }
  const r = main.length > 1 && (main[1] === '#' || main[1] === 'b') ? main.slice(0, 2) : main.slice(0, 1);
  const q = main.slice(r.length);
  const root = NOTE[r];
  const iv = QUALITY[q];
  if (root === undefined || !iv || (bass === null && slash > 0)) throw new Error(`Unknown chord: ${name}`);
  const tones = new Set(iv.map(i => (root + i) % 12));
  const third = iv.includes(4) ? (root + 4) % 12 : iv.includes(3) ? (root + 3) % 12 : null;
  const fifth = iv.find(i => i === 6 || i === 7 || i === 8);
  const sevenths = iv.filter(i => i === 9 || i === 10 || i === 11).map(i => (root + i) % 12);
  if (bass !== null) tones.add(bass);
  return { name, root, tones, third, fifth: fifth === undefined ? null : (root + fifth) % 12, sevenths, bass: bass ?? root, isSus: q.includes('sus') };
}

export type Tuning = { name: string; strings: number[] }; // pitch classes, low string first
export const tuning = (name: string, notes: string) => ({ name, strings: notes.split(/\s+/).map(n => NOTE[n]) });

// What a shape looks like to the scorer. Every feature is a cost; lower total is better.
export const FEATURES = ['fingers', 'highFret', 'span', 'muted', 'bassFifth', 'bassOther', 'noThird', 'noFifth', 'openExtras', 'frettedExtras', 'innerMute', 'thin', 'mutedHigh'] as const;
export type Weights = Record<(typeof FEATURES)[number], number>;
export type Shape = { frets: (number | null)[]; f: number[] };

export function shapes(chord: Chord, t: Tuning, maxFret = 7): Shape[] {
  const out: Shape[] = [];
  const opts = [null, ...Array.from({ length: maxFret + 1 }, (_, i) => i)];
  const n = t.strings.length;
  const frets: (number | null)[] = new Array(n).fill(null);
  const walk = (s: number) => {
    if (s === n) { const sh = judge(chord, t, frets); if (sh) out.push(sh); return; }
    for (const o of opts) { frets[s] = o; walk(s + 1); }
  };
  walk(0);
  return out;
}

function judge(c: Chord, t: Tuning, frets: (number | null)[]): Shape | null {
  let low = 0; while (low < frets.length && frets[low] === null) low++;
  const sounding = frets.map((f, i) => (f === null ? null : (t.strings[i] + f) % 12));
  const ringing = sounding.filter(p => p !== null) as number[];
  if (ringing.length < 4) return null;
  let high = frets.length - 1; while (high > low && frets[high] === null) high--;
  const innerMutes = frets.slice(low, high + 1).filter(f => f === null).length;
  if (innerMutes > 1) return null;
  const fretted = frets.filter(f => f !== null && f > 0) as number[];
  if (fretted.length > 4) return null;
  const span = fretted.length ? Math.max(...fretted) - Math.min(...fretted) : 0;
  if (span > 3) return null;
  const pcs = new Set(ringing);
  const thin = pcs.size < 3 ? 1 : 0; // two notes: allowed, but it costs
  // Must hold: the root, every seventh or sixth the name asks for, and the third unless a sus4/sus2 stands in.
  if (!pcs.has(c.root)) return null;
  if (c.sevenths.some(p => !pcs.has(p))) return null;
  const noThird = c.third !== null && !pcs.has(c.third);
  if (noThird && !pcs.has((c.root + 5) % 12) && !pcs.has((c.root + 2) % 12)) return null;
  if (noThird && c.third === (c.root + 3) % 12) return null; // a minor chord keeps its third
  const bass = sounding[low] as number;
  if (!c.tones.has(bass)) return null;
  if (c.bass !== c.root && bass !== c.bass) return null; // a slash chord means that note in the bass
  let openExtras = 0, frettedExtras = 0;
  const seen = new Set<number>();
  frets.forEach((f, i) => {
    const p = sounding[i];
    if (p === null || c.tones.has(p) || seen.has(p)) return;
    seen.add(p);
    if (f === 0) openExtras++; else frettedExtras++;
  });
  if (seen.size > 2) return null;
  const f = [fretted.length, fretted.length ? Math.max(...fretted) : 0, span, frets.filter(x => x === null).length,
    bass === c.bass ? 0 : bass === c.fifth ? 1 : 0, bass === c.bass || bass === c.fifth ? 0 : 1, noThird ? 1 : 0, c.fifth !== null && !pcs.has(c.fifth) ? 1 : 0, openExtras, frettedExtras, innerMutes, thin, frets.length - 1 - high];
  return { frets: [...frets], f };
}

export const cost = (s: Shape, w: Weights) => FEATURES.reduce((sum, k, i) => sum + w[k] * s.f[i], 0);
export const fmt = (fr: (number | null)[]) => fr.map(f => (f === null ? 'x' : String(f))).join('-');
export function rank(list: Shape[], w: Weights) { return [...list].sort((a, b) => cost(a, w) - cost(b, w)); }

export function prepare(list: Shape[]) { const n = list.length, m = FEATURES.length, a = new Float64Array(n * m); list.forEach((s, i) => s.f.forEach((v, j) => (a[i * m + j] = v))); return a; }
export function rankOf(mat: Float64Array, idx: number, w: number[]) {
  const m = w.length, n = mat.length / m; const c = (i: number) => { let s = 0; for (let j = 0; j < m; j++) s += w[j] * mat[i * m + j]; return s; };
  const t = c(idx); let below = 0; for (let i = 0; i < n; i++) if (i !== idx && c(i) <= t) below++; return below + 1; // ties count against the target
}
