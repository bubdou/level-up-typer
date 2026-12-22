import { PHRASES, SENTENCES } from '../data/wordlists';
import { CONFIG } from './config';
import { WORD_SET } from './content';
import { eligibleFlowItems, practicedWords } from './picker';
import type { Profile } from './profile';
import { followedGoal, perKeyBaseline } from './profile';
import type { Keystroke } from './stats';

/**
 * Two-word cards: practise the stop between words (check-up design step 2, music-practice research
 * "seam practice"). A join is the time from the last letter of one word to the first letter of the
 * next: the key into the space and the key out of it. When the learner stops at a join although
 * both words went fine, the two words become a card ("the dog") that is typed as one burst in a
 * short Join words segment, until the join is smooth in two different rounds.
 */

export interface JoinRecord {
  /** Stops seen at this join (in Flow or on its card). */
  stops: number;
  /** Smooth joins seen since it became a card. */
  smooth: number;
  /** The last measured join, in ms. */
  lastMs: number;
  /** When the last stop was seen (wall clock, ms). */
  at: number;
  /** Rounds with a smooth join since the last stop. */
  smoothRounds: string[];
  /** Smooth in enough rounds: no longer a card. A new stop makes it a card again. */
  joined: boolean;
}

export type JoinJudgment = 'stop' | 'smooth' | 'ok';

/** Words a join can be made of: practice words and the words of phrases and sentences. */
const JOIN_WORDS: ReadonlySet<string> = new Set([
  ...WORD_SET,
  ...[...PHRASES, ...SENTENCES].flatMap((t) => t.split(' ')),
]);

export const isJoinWord = (w: string): boolean => JOIN_WORDS.has(w);

export const pairKey = (a: string, b: string) => `${a} ${b}`;

/** Two keys at the learner's pace, capped like the check-up's pace so a slow typist is not judged against a slow self. */
function twoKeys(p: Profile): number | null {
  const base = perKeyBaseline(p);
  return base === null ? null : 2 * Math.min(base, CONFIG.checkup.paceCapMs);
}

/** Stop, smooth, or in between. Null until the learner has a pace to compare with. */
export function judgeJoin(p: Profile, ms: number): JoinJudgment | null {
  const two = twoKeys(p);
  if (two === null) return null;
  const J = CONFIG.joins;
  if (ms >= Math.max(J.floorMs, J.slowFactor * two)) return 'stop';
  if (ms <= J.smoothFactor * two) return 'smooth';
  return 'ok';
}

/**
 * The joins inside one chunk ("of the" has one). Only joins with no wrong key on either side of
 * the space, and no pause over CONFIG.awayMs.
 */
export function innerJoins(text: string, strokes: readonly Keystroke[]): { a: string; b: string; ms: number }[] {
  const hitAt: number[] = [];
  const missed = new Set<number>();
  for (const s of strokes) {
    if (s.correct) hitAt[s.index] ??= s.t;
    else missed.add(s.index);
  }
  const words = text.split(' ');
  const out: { a: string; b: string; ms: number }[] = [];
  let at = 0;
  for (let w = 0; w + 1 < words.length; w++) {
    at += words[w].length;
    const s = at; // index of the space
    at += 1;
    if (!words[w] || !words[w + 1]) continue;
    if (missed.has(s - 1) || missed.has(s) || missed.has(s + 1)) continue;
    const t0 = hitAt[s - 1];
    const t1 = hitAt[s + 1];
    if (t0 === undefined || t1 === undefined) continue;
    const ms = t1 - t0;
    if (ms < 0 || ms > CONFIG.awayMs) continue;
    out.push({ a: words[w], b: words[w + 1], ms });
  }
  return out;
}

const joinsOf = (p: Profile): Record<string, JoinRecord> => (p.joins ??= {});

/**
 * Save one measured join. A stop makes the pair a card (or a card again). A smooth join counts
 * toward "joined" only for pairs that are already cards; other smooth joins are not stored.
 * `roundId` null: a set challenge, which never counts as a round. `onCard`: typed as a card, so a
 * starter pair (no stop yet) is stored too and can be joined and leave the cards.
 */
export function recordJoin(p: Profile, a: string, b: string, ms: number, roundId: string | null, wall: number, onCard = false): JoinJudgment | null {
  if (!isJoinWord(a) || !isJoinWord(b)) return null;
  const j = judgeJoin(p, ms);
  if (j === null) return null;
  const key = pairKey(a, b);
  const all = joinsOf(p);
  let rec = all[key];
  if (j === 'stop') {
    rec ??= all[key] = { stops: 0, smooth: 0, lastMs: ms, at: wall, smoothRounds: [], joined: false };
    rec.stops++;
    rec.lastMs = ms;
    rec.at = wall;
    rec.smoothRounds = [];
    rec.joined = false;
    trimJoins(p);
    return j;
  }
  if (!rec && onCard) rec = all[key] = { stops: 0, smooth: 0, lastMs: ms, at: 0, smoothRounds: [], joined: false };
  if (!rec) return j;
  rec.lastMs = ms;
  if (j === 'smooth' && !rec.joined) {
    rec.smooth++;
    if (roundId && !rec.smoothRounds.includes(roundId)) rec.smoothRounds.push(roundId);
    if (rec.smoothRounds.length >= CONFIG.joins.roundsToJoin) rec.joined = true;
  }
  return j;
}

/** Keep the stored joins small: cards first, newest first. */
function trimJoins(p: Profile) {
  const all = joinsOf(p);
  const keys = Object.keys(all);
  const keep = CONFIG.joins.maxCards * 4;
  if (keys.length <= keep) return;
  keys
    .sort((x, y) => Number(all[x].joined) - Number(all[y].joined) || all[y].at - all[x].at)
    .slice(keep)
    .forEach((k) => delete all[k]);
}

/** The learner's own cards: pairs with a stop that are not joined yet, newest stop first. */
export function joinCards(p: Profile): string[] {
  const all = p.joins ?? {};
  return Object.keys(all)
    .filter((k) => !all[k].joined && all[k].stops > 0)
    .sort((x, y) => all[y].at - all[x].at)
    .slice(0, CONFIG.joins.maxCards);
}

/**
 * Cards for a Join words segment. With Practice this set to stops between words and too few of the
 * learner's own cards, two-word phrases whose words were practiced fill up to the minimum.
 */
export function joinPool(p: Profile): string[] {
  const own = joinCards(p);
  if (own.length >= CONFIG.joins.minCards || followedGoal(p)?.area !== 'seams') return own;
  const all = p.joins ?? {};
  const seeds = eligibleFlowItems(p, practicedWords(p))
    .map((i) => i.text)
    .filter((t) => t.split(' ').length === 2 && !own.includes(t) && !all[t]?.joined);
  return [...own, ...seeds].slice(0, Math.max(CONFIG.joins.minCards, own.length));
}

/** For the grown-ups page: cards waiting, and how many pairs were joined. */
export function joinSummary(p: Profile): { cards: { text: string; stops: number; rounds: number; lastMs: number }[]; joined: number } {
  const all = p.joins ?? {};
  return {
    cards: joinCards(p).map((k) => ({ text: k, stops: all[k].stops, rounds: all[k].smoothRounds.length, lastMs: all[k].lastMs })),
    joined: Object.values(all).filter((r) => r.joined).length,
  };
}
