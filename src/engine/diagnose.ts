import { CONFIG } from './config';
import type { Profile, TestRecord } from './profile';
import { testPoolOf } from './profile';
import { median } from './stats';

/**
 * Check-up report: where the minutes of a test went (design approved by Wei 2026-11-25).
 *
 * Each correct key has an interval since the previous correct key. The part up to "your pace" b
 * is normal typing; the rest is extra time, put in one of four areas by where it happened:
 * finding keys (long pauses inside a word), between words (the two keys around a space),
 * slow spots in words (other extra time inside words), and wrong keys (a position that had a wrong
 * press). Pace is whatever is left of the test time, so the five add up to 60 s a minute.
 */

export type Area = 'finding' | 'seams' | 'slow' | 'wrong';
export const AREAS: readonly Area[] = ['finding', 'slow', 'seams', 'wrong'];

export interface Diagnosis {
  v: number;
  testIds: string[];
  /** Test time in ms (all pooled tests). */
  durationMs: number;
  chars: number;
  wpm: number;
  accuracy: number;
  /** Median clean interval inside words, before the cap. */
  paceMs: number;
  /** Seconds per minute for each area, and for normal typing. They add up to 60. */
  perMin: Record<Area | 'pace', number>;
  /** How many wpm faster with that area's time gone and nothing else changed (an upper bound). */
  gain: Record<Area, number>;
  keys: number;
  seams: number;
  enough: boolean;
  details: {
    /** Letters with long pauses before them in this test. */
    hunt: string[];
    /** Slowest word joins, as [word before, word after]. */
    seams: [string, string][];
    /** Median time across a join, as a multiple of your pace. Null without joins. */
    seamRatio: number | null;
    /** Words with the most slow-spot time. */
    slowWords: string[];
    /** Wrong presses as expected key, pressed key, times. */
    mixups: { want: string; got: string; n: number }[];
  };
}

const r1 = (x: number) => Math.round(x * 10) / 10;

interface Acc {
  ms: Record<Area, number>;
  durationMs: number;
  chars: number;
  keystrokes: number;
  wrongKeys: number;
  keys: number;
  seams: number;
  cleanInWord: number[];
}

/** Pause inside words per letter, for the finding-keys list. */
function inWordWords(text: string): { start: number; end: number }[] {
  const words: { start: number; end: number }[] = [];
  let s = 0;
  for (let i = 0; i <= text.length; i++) {
    if (i === text.length || text[i] === ' ') {
      if (i > s) words.push({ start: s, end: i });
      s = i + 1;
    }
  }
  return words;
}

/** Diagnose one or more tests together (the newest last). Tests without a key log are skipped. */
export function diagnose(tests: readonly TestRecord[], extraHunt: readonly string[] = []): Diagnosis {
  const C = CONFIG.checkup;
  const logged = tests.filter((t) => t.log && t.log.text.length > 0);
  // Pace first, over all pooled tests: median clean interval inside words.
  const clean: number[] = [];
  for (const t of logged) {
    const { text, at, wrong } = t.log!;
    const missed = new Set(wrong.map((w) => w[0]));
    for (const w of inWordWords(text)) {
      let ok = true;
      for (let j = w.start; j < w.end; j++) if (missed.has(j)) ok = false;
      if (!ok) continue;
      for (let j = w.start + 1; j < w.end; j++) {
        const d = at[j] - at[j - 1];
        if (d >= 0 && d <= CONFIG.awayMs) clean.push(d);
      }
    }
  }
  const paceMs = median(clean) ?? 250;
  const b = Math.min(paceMs, C.paceCapMs);
  const isFind = (d: number) => d >= C.findAlwaysMs || (d >= C.findFactor * b && d >= C.findFloorMs);

  const acc: Acc = { ms: { finding: 0, seams: 0, slow: 0, wrong: 0 }, durationMs: 0, chars: 0, keystrokes: 0, wrongKeys: 0, keys: 0, seams: 0, cleanInWord: clean };
  const letterPauses = new Map<string, number[]>();
  const seamList: { a: string; b: string; excess: number; total: number }[] = [];
  const slowByWord = new Map<string, number>();
  const mix = new Map<string, number>();

  // Letters to treat as hunting at a word start: this test's own long-pause letters plus the profile's.
  for (const t of logged) {
    const { text, at, wrong } = t.log!;
    const missed = new Set(wrong.map((w) => w[0]));
    for (let i = 1; i < text.length; i++) {
      const inWord = text[i] !== ' ' && text[i - 1] !== ' ';
      if (!inWord || missed.has(i)) continue;
      const d = at[i] - at[i - 1];
      if (d < 0 || d > CONFIG.awayMs) continue;
      const arr = letterPauses.get(text[i]) ?? [];
      arr.push(d);
      letterPauses.set(text[i], arr);
    }
  }
  const huntHere = [...letterPauses.entries()].filter(([, arr]) => arr.length >= 2 && isFind(median(arr)!)).map(([l]) => l).sort();
  const huntSet = new Set([...huntHere, ...extraHunt]);

  for (const t of logged) {
    const { text, at, wrong } = t.log!;
    const missed = new Set(wrong.map((w) => w[0]));
    for (const [pos, key] of wrong) {
      const want = text[pos];
      if (want === undefined) continue;
      const k = `${want}\u0000${key}`;
      mix.set(k, (mix.get(k) ?? 0) + 1);
    }
    acc.durationMs += t.minutes * 60_000;
    acc.chars += t.correctChars;
    acc.keystrokes += t.keystrokes;
    acc.wrongKeys += t.wrongKeys;
    acc.keys += text.length;
    const words = inWordWords(text);
    const wordAt = new Map<number, string>();
    for (const w of words) for (let j = w.start; j < w.end; j++) wordAt.set(j, text.slice(w.start, w.end));
    const excessAt: number[] = [];
    for (let i = 1; i < text.length; i++) {
      const d = at[i] - at[i - 1];
      excessAt[i] = 0;
      if (d < 0 || d > CONFIG.awayMs) continue;
      const extra = Math.max(0, d - b);
      excessAt[i] = extra;
      if (extra === 0) continue;
      const seam = text[i] === ' ' || text[i - 1] === ' ';
      if (missed.has(i)) acc.ms.wrong += extra;
      else if (seam) {
        if (text[i - 1] === ' ' && huntSet.has(text[i]) && isFind(d)) acc.ms.finding += extra;
        else acc.ms.seams += extra;
      } else if (isFind(d)) acc.ms.finding += extra;
      else {
        acc.ms.slow += extra;
        const w = wordAt.get(i);
        if (w) slowByWord.set(w, (slowByWord.get(w) ?? 0) + extra);
      }
    }
    for (let s = 1; s + 1 < text.length; s++) {
      if (text[s] !== ' ') continue;
      acc.seams++;
      if (missed.has(s) || missed.has(s + 1)) continue;
      const d1 = at[s] - at[s - 1];
      const d2 = at[s + 1] - at[s];
      if (d1 < 0 || d2 < 0 || d1 > CONFIG.awayMs || d2 > CONFIG.awayMs) continue;
      const before = wordAt.get(s - 1);
      const after = wordAt.get(s + 1);
      if (before && after) seamList.push({ a: before, b: after, excess: (excessAt[s] ?? 0) + (excessAt[s + 1] ?? 0), total: d1 + d2 });
    }
  }

  const dur = Math.max(acc.durationMs, 1);
  const perSec = (ms: number) => (ms / dur) * 60;
  const perMin = {
    finding: r1(perSec(acc.ms.finding)),
    seams: r1(perSec(acc.ms.seams)),
    slow: r1(perSec(acc.ms.slow)),
    wrong: r1(perSec(acc.ms.wrong)),
    pace: 0,
  };
  perMin.pace = r1(60 - perMin.finding - perMin.seams - perMin.slow - perMin.wrong);
  const wpmAt = (ms: number) => (ms > 0 ? acc.chars / 5 / (ms / 60_000) : 0);
  const wpm = wpmAt(dur);
  const gain = {} as Record<Area, number>;
  for (const a of AREAS) gain[a] = r1(wpmAt(dur - acc.ms[a]) - wpm);

  const seamRatio = seamList.length ? r1(median(seamList.map((s) => s.total))! / (2 * b)) : null;
  const seams = seamList
    .filter((s) => s.excess > 0)
    .sort((x, y) => y.excess - x.excess)
    .filter((s, i, arr) => arr.findIndex((o) => o.a === s.a && o.b === s.b) === i)
    .slice(0, 3)
    .map((s): [string, string] => [s.a, s.b]);
  const slowWords = [...slowByWord.entries()].sort((x, y) => y[1] - x[1]).slice(0, 3).map(([w]) => w);
  const mixups = [...mix.entries()]
    .map(([k, n]) => {
      const [want, got] = k.split('\u0000');
      return { want, got, n };
    })
    .sort((x, y) => y.n - x.n || x.want.localeCompare(y.want))
    .slice(0, 3);

  return {
    v: CONFIG.checkup.version,
    testIds: logged.map((t) => t.id),
    durationMs: acc.durationMs,
    chars: acc.chars,
    wpm: r1(wpm),
    accuracy: acc.keystrokes ? r1((100 * (acc.keystrokes - acc.wrongKeys)) / acc.keystrokes) : 100,
    paceMs: Math.round(paceMs),
    perMin,
    gain,
    keys: acc.keys,
    seams: acc.seams,
    enough: acc.keys >= C.minKeys && acc.seams >= C.minSeams,
    details: { hunt: huntHere, seams, seamRatio, slowWords, mixups },
  };
}

// ---------- goals and reports ----------

export interface CheckupGoal {
  area: Area;
  setAt: string;
  /** Seconds per minute when the goal was set. */
  start: number;
  target: number;
  startAccuracy: number;
  /** Reports since the goal was set. */
  reports: number;
  /** For finding keys: the letters to practise. */
  letters: string[];
}

export type GoalOutcome = 'first' | 'reached' | 'smaller' | 'same' | 'bigger';

export interface CheckupEntry {
  at: string;
  testIds: string[];
  perMin: Record<Area | 'pace', number>;
  wpm: number;
  accuracy: number;
  paceMs: number;
  /** The goal the report checked, and how it went. */
  checked: { area: Area; start: number; now: number; outcome: GoalOutcome } | null;
  /** The goal after the report. */
  goal: Area;
}

export interface CheckupState {
  goal: CheckupGoal | null;
  reports: CheckupEntry[];
  /** Today's round leans toward the goal (the kid pressed Practice this). */
  follow: boolean;
}

export const emptyCheckup = (): CheckupState => ({ goal: null, reports: [], follow: false });

/** The goal for a fresh report. */
export function pickGoal(d: Diagnosis): Area {
  const C = CONFIG.checkup;
  if (d.accuracy < C.accuracyFloor) return 'wrong';
  if (d.paceMs > C.slowPaceMs) return 'finding';
  const max = Math.max(...AREAS.map((a) => d.perMin[a]));
  // AREAS is ordered most basic first, so the first within a tie wins.
  return AREAS.find((a) => d.perMin[a] >= max - C.tieSec)!;
}

export function outcomeOf(goal: CheckupGoal, now: number, accuracy: number): GoalOutcome {
  const C = CONFIG.checkup;
  if (now <= goal.target && accuracy >= goal.startAccuracy - C.accuracyDropMax) return 'reached';
  const change = goal.start - now;
  if (Math.abs(change) < C.sameSec || Math.abs(change) < C.sameShare * goal.start) return 'same';
  return change > 0 ? 'smaller' : 'bigger';
}

function newGoal(d: Diagnosis, area: Area, at: string): CheckupGoal {
  const start = d.perMin[area];
  return {
    area,
    setAt: at,
    start,
    target: r1(start * CONFIG.checkup.goalShare),
    startAccuracy: d.accuracy,
    reports: 0,
    letters: area === 'finding' ? d.details.hunt : [],
  };
}

/** Tests not yet in a report, from the current word list, within poolDays of the newest. */
export function pendingTests(p: Profile): TestRecord[] {
  const st = p.checkup;
  const used = new Set((st?.reports ?? []).flatMap((r) => r.testIds));
  const all = p.tests.filter((t) => t.log && testPoolOf(t) === CONFIG.testPool);
  const newest = all.at(-1);
  if (!newest) return [];
  const since = Date.parse(newest.date) - CONFIG.checkup.poolDays * 86_400_000;
  const out: TestRecord[] = [];
  for (let i = all.length - 1; i >= 0; i--) {
    const t = all[i];
    if (used.has(t.id) || Date.parse(t.date) < since) break;
    out.unshift(t);
  }
  return out;
}

export interface CheckupReport {
  diagnosis: Diagnosis;
  /** The goal this report checked, if there was one. */
  checked: CheckupEntry['checked'];
  goal: CheckupGoal;
  newGoal: boolean;
  /** Seconds per minute in the goal area now, and the wpm if the goal is met. */
  goalGain: number;
}

/**
 * After a test: when the unreported tests hold enough data, make a report, check the goal and
 * pick the next one. Returns null when there is not enough data yet.
 */
export function updateCheckup(p: Profile, extraHunt: readonly string[] = [], now = new Date()): CheckupReport | null {
  const tests = pendingTests(p);
  if (tests.length === 0) return null;
  const d = diagnose(tests, extraHunt);
  if (!d.enough) return null;
  const st = (p.checkup ??= emptyCheckup());
  const at = now.toISOString();
  let checked: CheckupEntry['checked'] = null;
  let goal = st.goal;
  let fresh = false;
  if (goal) {
    const value = d.perMin[goal.area];
    const outcome = outcomeOf(goal, value, d.accuracy);
    checked = { area: goal.area, start: goal.start, now: value, outcome };
    goal = { ...goal, reports: goal.reports + 1 };
    // A goal stays for at least two reports unless reached, so normal ups and downs do not flip it.
    // Accuracy below the floor always moves the goal to wrong keys.
    const mustFixErrors = d.accuracy < CONFIG.checkup.accuracyFloor && goal.area !== 'wrong';
    if (outcome === 'reached' || mustFixErrors || (goal.reports >= 2 && outcome !== 'smaller')) {
      const next = pickGoal(d);
      if (outcome === 'reached' || mustFixErrors || next !== goal.area) {
        goal = newGoal(d, next, at);
        fresh = true;
      }
    }
    if (!fresh && goal.area === 'finding' && d.details.hunt.length) goal.letters = d.details.hunt;
  } else {
    goal = newGoal(d, pickGoal(d), at);
    fresh = true;
  }
  st.goal = goal;
  if (fresh) st.follow = false;
  st.reports.push({ at, testIds: d.testIds, perMin: d.perMin, wpm: d.wpm, accuracy: d.accuracy, paceMs: d.paceMs, checked, goal: goal.area });
  if (st.reports.length > CONFIG.checkup.keepReports) st.reports.splice(0, st.reports.length - CONFIG.checkup.keepReports);
  const goalMs = Math.max(0, d.perMin[goal.area] - goal.target) / 60 * d.durationMs;
  const wpm = d.chars / 5 / (d.durationMs / 60_000);
  const goalGain = r1(d.chars / 5 / ((d.durationMs - goalMs) / 60_000) - wpm);
  return { diagnosis: d, checked, goal, newGoal: fresh, goalGain };
}

/** The latest report rebuilt from stored tests, for the grown-ups page. */
export function latestDiagnosis(p: Profile, extraHunt: readonly string[] = []): Diagnosis | null {
  const last = p.checkup?.reports.at(-1);
  if (!last) return null;
  const byId = new Map(p.tests.map((t) => [t.id, t]));
  const tests = last.testIds.map((id) => byId.get(id)).filter((t): t is TestRecord => !!t);
  return tests.length ? diagnose(tests, extraHunt) : null;
}
