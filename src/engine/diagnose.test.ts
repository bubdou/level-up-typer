import { describe, expect, it } from 'vitest';
import { CONFIG } from './config';
import { diagnose, outcomeOf, pendingTests, pickGoal, updateCheckup } from './diagnose';
import type { TestRecord } from './profile';
import { newProfile } from './profile';

/** A test of `words` where `gap(i, text)` gives the ms before text[i] is typed correctly. */
function fakeTest(
  words: string[],
  gap: (i: number, text: string) => number,
  opts: { id?: string; date?: string; minutes?: number; wrongAt?: number[] } = {},
): TestRecord {
  const text = words.join(' ');
  const at: number[] = [];
  let t = 0;
  for (let i = 0; i < text.length; i++) {
    if (i > 0) t += gap(i, text);
    at.push(t);
  }
  const wrong = (opts.wrongAt ?? []).map((pos): [number, string, number] => [pos, 'q', at[pos] - 50]);
  const minutes = opts.minutes ?? 3;
  return {
    id: opts.id ?? 't1',
    date: opts.date ?? '2026-12-20T10:00:00.000Z',
    minutes,
    wpm: text.length / 5 / minutes,
    accuracy: (100 * text.length) / (text.length + wrong.length),
    correctChars: text.length,
    keystrokes: text.length + wrong.length,
    wrongKeys: wrong.length,
    errorsByKey: {},
    pool: CONFIG.testPool,
    log: { v: 1, text, at, wrong },
  };
}

const WORDS = Array.from({ length: 60 }, (_, i) => ['make', 'the', 'water', 'blue', 'over', 'night'][i % 6]);

describe('diagnose', () => {
  it('splits extra time into areas that add up with pace to 60 s a minute', () => {
    // 300 ms inside words; 900 ms after a space (a stop between words).
    const t = fakeTest(WORDS, (i, s) => (s[i - 1] === ' ' ? 900 : 300), { minutes: 1 });
    const d = diagnose([t]);
    expect(d.paceMs).toBe(300);
    expect(d.perMin.finding).toBe(0);
    expect(d.perMin.slow).toBe(0);
    // 59 joins x 600 ms extra = 35.4 s in a 1 minute test
    expect(d.perMin.seams).toBeCloseTo(35.4, 1);
    const sum = d.perMin.pace + d.perMin.finding + d.perMin.seams + d.perMin.slow + d.perMin.wrong;
    expect(sum).toBeCloseTo(60, 5);
    expect(d.enough).toBe(true);
    expect(pickGoal(d)).toBe('seams');
    expect(d.details.seamRatio).toBeCloseTo(2, 1);
    expect(d.gain.seams).toBeGreaterThan(0);
  });

  it('finds hunting letters and their time, also for a learner slow on every key', () => {
    // "k" always takes 1200 ms; other keys 500 ms (pace above the cap)
    const t = fakeTest(WORDS, (i, s) => (s[i] === 'k' ? 1200 : 500));
    const d = diagnose([t]);
    expect(d.paceMs).toBe(500);
    expect(d.details.hunt).toEqual(['k']);
    expect(d.perMin.finding).toBeGreaterThan(0);
    // pace is capped at 400 ms, so the extra 100 ms per key shows up as slow spots and stops
    expect(d.perMin.slow).toBeGreaterThan(0);
    expect(pickGoal(d)).toBe('finding');
  });

  it('puts the time at a missed position under wrong keys, and lists mix-ups', () => {
    const wrongAt = [5, 20, 40, 60];
    const t = fakeTest(WORDS, (i) => (wrongAt.includes(i) ? 1500 : 300), { wrongAt });
    const d = diagnose([t]);
    expect(d.perMin.wrong).toBeGreaterThan(0);
    expect(d.perMin.finding).toBe(0);
    expect(d.details.mixups[0].got).toBe('q');
  });

  it('is not enough with too few keys', () => {
    const t = fakeTest(['the', 'cat', 'sat'], () => 300);
    expect(diagnose([t]).enough).toBe(false);
  });
});

describe('goals', () => {
  const goal = { area: 'seams' as const, setAt: '', start: 10, target: 7, startAccuracy: 95, reports: 0, letters: [] };
  it('judges a goal: reached, about the same, smaller, bigger', () => {
    expect(outcomeOf(goal, 6.9, 95)).toBe('reached');
    expect(outcomeOf(goal, 6.9, 92)).toBe('smaller'); // accuracy fell more than 2 points
    expect(outcomeOf(goal, 9, 95)).toBe('same');
    expect(outcomeOf(goal, 7.5, 95)).toBe('smaller');
    expect(outcomeOf(goal, 13, 95)).toBe('bigger');
  });

  it('accuracy under 90% makes the goal wrong keys', () => {
    const wrongAt = Array.from({ length: 40 }, (_, i) => i * 8 + 1);
    const d = diagnose([fakeTest(WORDS, () => 300, { wrongAt })]);
    expect(d.accuracy).toBeLessThan(90);
    expect(pickGoal(d)).toBe('wrong');
  });

  it('first report sets a goal; later reports check it; the goal stays at least two reports', () => {
    const p = newProfile();
    p.tests.push(fakeTest(WORDS, (i, s) => (s[i - 1] === ' ' ? 900 : 300), { id: 'a', date: '2026-12-01T10:00:00Z' }));
    const r1 = updateCheckup(p)!;
    expect(r1.checked).toBeNull();
    expect(r1.goal.area).toBe('seams');
    expect(r1.newGoal).toBe(true);
    expect(r1.goal.target).toBeCloseTo(r1.goal.start * 0.7, 1);
    expect(updateCheckup(p)).toBeNull(); // nothing new to report

    p.tests.push(fakeTest(WORDS, (i, s) => (s[i - 1] === ' ' ? 880 : 300), { id: 'b', date: '2026-12-04T10:00:00Z' }));
    const r2 = updateCheckup(p)!;
    expect(r2.checked?.outcome).toBe('same');
    expect(r2.newGoal).toBe(false);

    p.tests.push(fakeTest(WORDS, (i, s) => (s[i - 1] === ' ' ? 400 : 300), { id: 'c', date: '2026-12-07T10:00:00Z' }));
    const r3 = updateCheckup(p)!;
    expect(r3.checked?.outcome).toBe('reached');
    expect(r3.newGoal).toBe(true);
    expect(p.checkup!.reports).toHaveLength(3);
  });

  it('pools short tests until there is enough data, and only within 7 days', () => {
    const p = newProfile();
    const few = WORDS.slice(0, 14);
    p.tests.push(fakeTest(few, () => 300, { id: 'old', date: '2026-11-01T10:00:00Z', minutes: 1 }));
    p.tests.push(fakeTest(few, () => 300, { id: 'x', date: '2026-12-01T10:00:00Z', minutes: 1 }));
    expect(updateCheckup(p)).toBeNull();
    p.tests.push(fakeTest(few, () => 300, { id: 'y', date: '2026-12-02T10:00:00Z', minutes: 1 }));
    expect(pendingTests(p).map((t) => t.id)).toEqual(['x', 'y']);
    const r = updateCheckup(p)!;
    expect(r.diagnosis.testIds).toEqual(['x', 'y']);
  });
});
