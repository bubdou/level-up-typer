import { describe, expect, it } from 'vitest';
import type { ChunkEvent, JoinRecord, Profile, Segment } from './index';
import { SENTENCES } from '../data/wordlists';
import { CONFIG, Round, innerJoins, joinCards, joinPool, judgeJoin, newProfile, planRound, recordJoin } from './index';

function seeded(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Baseline of 150 ms per key: two keys = 300 ms, a stop is >= 900 ms (the floor), smooth is <= 450 ms. */
function withBaseline(p: Profile, perKey = 150) {
  p.baseline.start = Array(CONFIG.baselineMinChunks).fill(300);
  p.baseline.perKey = Array(CONFIG.baselineMinChunks).fill(perKey);
  return p;
}

const card = (stops = 1, at = 1): JoinRecord => ({ stops, smooth: 0, lastMs: 1200, at, smoothRounds: [], joined: false });

function withCards(p: Profile, pairs: string[]) {
  p.joins = Object.fromEntries(pairs.map((k, i) => [k, card(1, i + 1)]));
  return p;
}

/**
 * Types the current chunk: `start` ms after it shows, then `gap` between keys, and `space` for the
 * keys into and out of a space inside it. Returns the time after the closing space.
 */
function typeCurrent(r: Round, t: number, opts: { start?: number; gap?: number; space?: number; wrong?: boolean } = {}): number {
  const { start = 150, gap = 150, wrong = false } = opts;
  const space = opts.space ?? gap;
  const v = r.view(t);
  let now = t + start;
  if (wrong) {
    r.key(v.expected === 'q' ? 'w' : 'q', now);
    now += 50;
  }
  const text = v.text.slice(v.pos);
  for (let i = 0; i < text.length; i++) {
    r.key(text[i], now);
    now += text[i] === ' ' || text[i + 1] === ' ' ? space : gap;
  }
  r.key(' ', now);
  return now;
}

function roundOf(p: Profile, segments: Segment[], { seed = 1, wall = Date.parse('2026-12-22T10:00:00Z'), events = [] as ChunkEvent[] } = {}) {
  return new Round(p, { minutes: 60, now: 0, rng: seeded(seed), wallClock: () => wall, segments, onEvent: (e) => events.push(e) });
}

describe('measuring joins', () => {
  it('finds the join inside a two-word chunk: last letter to first letter, across the space', () => {
    const strokes = [
      { index: 0, key: 'o', t: 0, correct: true },
      { index: 1, key: 'f', t: 150, correct: true },
      { index: 2, key: ' ', t: 700, correct: true },
      { index: 3, key: 't', t: 1300, correct: true },
      { index: 4, key: 'h', t: 1450, correct: true },
      { index: 5, key: 'e', t: 1600, correct: true },
    ];
    expect(innerJoins('of the', strokes)).toEqual([{ a: 'of', b: 'the', ms: 1150 }]);
    // a wrong key next to the space: not measured
    expect(innerJoins('of the', [...strokes.slice(0, 3), { index: 3, key: 'r', t: 1200, correct: false }, ...strokes.slice(3)])).toEqual([]);
  });

  it('judges a join against two keys at your pace, with a floor for a stop', () => {
    const p = newProfile();
    expect(judgeJoin(p, 5000)).toBeNull(); // no pace yet
    withBaseline(p);
    expect(judgeJoin(p, 899)).toBe('ok');
    expect(judgeJoin(p, 900)).toBe('stop');
    expect(judgeJoin(p, 450)).toBe('smooth');
    // a slow typist is judged against the capped pace (400 ms): stop at 1600, smooth up to 1200
    withBaseline(p, 700);
    expect(judgeJoin(p, 1500)).toBe('ok');
    expect(judgeJoin(p, 1600)).toBe('stop');
  });

  it('a stop makes a card; smooth joins in two rounds join it; a new stop brings it back', () => {
    const p = withBaseline(newProfile());
    expect(recordJoin(p, 'the', 'dog', 450, 'r1', 1)).toBe('smooth');
    expect(p.joins?.['the dog']).toBeUndefined(); // smooth joins alone are not stored
    recordJoin(p, 'the', 'dog', 1300, 'r1', 2);
    expect(joinCards(p)).toEqual(['the dog']);
    recordJoin(p, 'the', 'dog', 300, 'r2', 3);
    recordJoin(p, 'the', 'dog', 300, 'r2', 4);
    expect(joinCards(p)).toEqual(['the dog']); // one round so far
    recordJoin(p, 'the', 'dog', 300, 'r3', 5);
    expect(p.joins!['the dog'].joined).toBe(true);
    expect(joinCards(p)).toEqual([]);
    recordJoin(p, 'the', 'dog', 1300, 'r4', 6);
    expect(joinCards(p)).toEqual(['the dog']);
    expect(p.joins!['the dog'].stops).toBe(2);
  });

  it('only joins of real words count, and set challenges never count as a round', () => {
    const p = withBaseline(newProfile());
    expect(recordJoin(p, 'ing', 'the', 1300, 'r1', 1)).toBeNull();
    recordJoin(p, 'the', 'dog', 1300, 'r1', 1);
    recordJoin(p, 'the', 'dog', 300, null, 2);
    recordJoin(p, 'the', 'dog', 300, null, 3);
    expect(p.joins!['the dog'].smoothRounds).toEqual([]);
    expect(p.joins!['the dog'].joined).toBe(false);
  });

  it('keeps at most maxCards cards, newest stop first', () => {
    const p = withBaseline(newProfile());
    const words = ['dog', 'cat', 'ball', 'red', 'big', 'sun', 'tree', 'bird', 'cake', 'milk', 'egg', 'car', 'boat', 'fish'];
    words.forEach((w, i) => recordJoin(p, 'the', w, 1300, 'r1', i + 1));
    const cards = joinCards(p);
    expect(cards).toHaveLength(CONFIG.joins.maxCards);
    expect(cards[0]).toBe('the fish');
    expect(cards).not.toContain('the dog');
  });
});

describe('finding stops in Flow', () => {
  const sentences: Segment[] = [{ kind: 'chosen', stage: 'sentences', ms: 60 * 60_000 }];

  it('a stop before the next word of a sentence becomes a card', () => {
    const p = withBaseline(newProfile());
    const r = roundOf(p, sentences);
    let t = 0;
    const typed: string[] = [];
    for (let i = 0; i < 14; i++) {
      typed.push(r.view(t).text);
      // 150 ms into the space, then 1100 ms before the next word: a 1250 ms join
      t = typeCurrent(r, t, { start: i === 0 ? 300 : 1100 });
    }
    // Split what was typed back into sentences: only words of the same sentence make a pair.
    const want = new Set<string>();
    let i = 0;
    while (i < typed.length) {
      const s = SENTENCES.find((x) => x.split(' ').every((w, j) => i + j >= typed.length || typed[i + j] === w))!;
      const words = s.split(' ').slice(0, typed.length - i);
      words.slice(1).forEach((w, j) => want.add(`${words[j]} ${w}`));
      i += words.length;
    }
    expect(i).toBeGreaterThan(8); // at least one sentence ended, so a join across sentences was typed
    expect(joinCards(p).length).toBe(Math.min(want.size, CONFIG.joins.maxCards));
    for (const c of joinCards(p)) expect(want.has(c)).toBe(true);
  });

  it('smooth joins make no cards, and a word that starts with a key still being found is left out', () => {
    const p = withBaseline(newProfile());
    const r = roundOf(p, sentences);
    let t = 0;
    for (let i = 0; i < 6; i++) t = typeCurrent(r, t, { start: 150 });
    expect(joinCards(p)).toEqual([]);

    const q = withBaseline(newProfile());
    for (const l of 'abcdefghijklmnopqrstuvwxyz') q.letters[l] = { pauses: Array(10).fill(900), knownStreak: 0 };
    const r2 = roundOf(q, sentences);
    t = 0;
    for (let i = 0; i < 6; i++) t = typeCurrent(r2, t, { start: 1100 });
    expect(joinCards(q)).toEqual([]);
  });

  it('a stop inside a phrase counts too', () => {
    const p = withBaseline(newProfile());
    const r = roundOf(p, [{ kind: 'chosen', stage: 'phrases', ms: 60 * 60_000 }]);
    const text = r.view(0).text;
    typeCurrent(r, 0, { space: 600 });
    const words = text.split(' ');
    expect(joinCards(p)).toEqual(expect.arrayContaining([`${words[0]} ${words[1]}`]));
  });
});

describe('the Join words segment', () => {
  const pairs = ['the dog', 'in the', 'red ball', 'it is'];

  it('is planned only with enough cards, between Chunks and Flow', () => {
    const p = newProfile();
    expect(planRound(p, 7).map((s) => s.kind)).toEqual(['chunks', 'flow']);
    withCards(p, pairs.slice(0, 2));
    expect(planRound(p, 7).map((s) => s.kind)).toEqual(['chunks', 'flow']);
    withCards(p, pairs);
    const segs = planRound(p, 7);
    expect(segs.map((s) => s.kind)).toEqual(['chunks', 'joins', 'flow']);
    expect(segs.reduce((a, s) => a + s.ms, 0)).toBe(7 * 60_000);
    expect(segs[1].ms).toBe(CONFIG.joins.maxMs); // 15% of 7 min is 63 s, capped at 60 s
    expect(planRound(p, 5)[1].ms).toBe(45_000);
  });

  it('Practice this for stops between words shares half the round between cards and Flow, with starter pairs if needed', () => {
    const p = newProfile();
    p.checkup = { goal: { area: 'seams', setAt: '', start: 10, target: 7, startAccuracy: 95, reports: 0, letters: [] }, reports: [], follow: true };
    // no practiced words yet, so no starter pairs: Flow gets the half, as before
    expect(planRound(p, 6).map((s) => [s.kind, s.ms])).toEqual([
      ['chunks', 180_000],
      ['flow', 180_000],
    ]);
    // words practiced: two-word phrases made of them fill the cards up to the minimum
    for (const w of ['of', 'the', 'in', 'it', 'is', 'to']) p.items[`common:${w}`] = { history: [], seen: 1, smoothRounds: [], mastered: false, weak: false };
    const pool = joinPool(p);
    expect(pool).toHaveLength(CONFIG.joins.minCards);
    for (const t of pool) expect(t.split(' ')).toHaveLength(2);
    expect(planRound(p, 6).map((s) => [s.kind, s.ms])).toEqual([
      ['chunks', 180_000],
      ['joins', 90_000],
      ['flow', 90_000],
    ]);
  });

  it('shows only cards; a smooth join gets ⚡, and two rounds of smooth joins retire a card', () => {
    const p = withCards(withBaseline(newProfile()), pairs);
    const seg: Segment[] = [{ kind: 'joins', ms: 60 * 60_000 }];
    for (const [seed, day] of [
      [1, '2026-12-22'],
      [2, '2026-12-23'],
    ] as const) {
      const events: ChunkEvent[] = [];
      const r = roundOf(p, seg, { seed, wall: Date.parse(`${day}T10:00:00Z`), events });
      expect(r.view(0).mode).toBe('joins');
      let t = 0;
      for (let i = 0; i < 16; i++) {
        expect(pairs).toContain(r.view(t).text);
        t = typeCurrent(r, t, { gap: 150, space: 150 });
      }
      const s = r.finish()!;
      expect(s.joinsJudged).toBe(16);
      expect(s.joinsSmooth).toBe(16);
      expect(events.filter((e) => e.type === 'smooth').every((e) => e.type === 'smooth' && e.handoff === true)).toBe(true);
    }
    expect(joinCards(p)).toEqual([]);
    // the ⚡ on cards does not move the next-chunk cue's numbers
    expect(p.handoff.flow).toEqual([]);
    expect(planRound(p, 7).map((s) => s.kind)).toEqual(['chunks', 'flow']);
  });

  it('a stop on a card gets no ⚡ and keeps it a card; a wrong key goes to the repair bay as usual', () => {
    const p = withCards(withBaseline(newProfile()), pairs);
    const events: ChunkEvent[] = [];
    const r = roundOf(p, [{ kind: 'joins', ms: 60 * 60_000 }], { events });
    const text = r.view(0).text;
    let t = typeCurrent(r, 0, { space: 600 });
    expect(events.at(-1)).toMatchObject({ type: 'smooth', handoff: false });
    expect(p.joins![text].stops).toBe(2);
    t = typeCurrent(r, t, { wrong: true });
    expect(events.at(-1)).toMatchObject({ type: 'error', handoff: null });
    expect(r.view(t).repair).not.toBeNull();
    expect(r.finish()!.joinsJudged).toBe(1);
  });
});
