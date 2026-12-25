import { CONFIG } from './config';
import type { StageId } from './content';
import type { Profile } from './profile';
import { followedGoal, keysLetters } from './profile';
import { joinPool } from './joins';

export type SegmentKind = 'keys' | 'chunks' | 'joins' | 'flow' | 'chosen' | 'set' | 'oneSet';

export interface Segment {
  kind: SegmentKind;
  ms: number;
  /** Only for 'chosen'. */
  stage?: StageId;
  /** Only for 'set' and 'oneSet': the item keys of one Collection set. */
  items?: string[];
}

/** A set challenge: one segment that only uses the given items. */
export function planChallenge(itemKeys: readonly string[]): Segment[] {
  return [{ kind: 'set', ms: CONFIG.challengeMs, items: [...itemKeys] }];
}

/**
 * Practice one Collection set (picked on the Collection page): one segment with only that set's
 * items. Unlike a challenge it is a normal round: stored, counts for mastery, the week and XP.
 */
export function planOneSet(itemKeys: readonly string[]): Segment[] {
  return [{ kind: 'oneSet', ms: CONFIG.oneSetMs, items: [...itemKeys] }];
}

/**
 * Today's round: Keys (only when there are keys to find, ~20 s per letter, max 2 min), then Chunks,
 * Join words (two-word cards, only with enough cards: ~15% of the rest, max 1 min), then Flow, the
 * remaining time split about 2:1 between Chunks and Flow.
 * A manual choice replaces all of it with one segment. Practice this (a check-up goal) moves time
 * toward the goal: finding keys gets a longer Keys segment; stops between words gets up to half the
 * round, shared by Join words and Flow.
 */
export function planRound(p: Profile, minutes: number, choose: StageId | null = null): Segment[] {
  const total = Math.round(minutes * 60_000);
  if (choose) return [{ kind: 'chosen', ms: total, stage: choose }];
  const n = keysLetters(p).length;
  // Practice this (check-up goal): the goal's segment gets up to half the round. Flow stays last.
  const focus = followedGoal(p)?.area ?? null;
  const half = Math.round(total * CONFIG.checkup.focusShare);
  const keysMax = focus === 'finding' ? Math.max(CONFIG.keysMaxMs, half) : CONFIG.keysMaxMs;
  const keys = n > 0 ? Math.min(n * CONFIG.keysMsPerLetter * (focus === 'finding' ? 2 : 1), keysMax, total) : 0;
  const rest = total - keys;
  const J = CONFIG.joins;
  const cards = joinPool(p).length >= J.minCards;
  let chunks: number;
  let joins: number;
  if (focus === 'seams') {
    const goal = Math.min(half, rest);
    joins = cards ? Math.round(goal * J.focusShare) : 0;
    chunks = Math.max(0, rest - goal);
  } else {
    joins = cards ? Math.min(J.maxMs, Math.round(rest * J.share)) : 0;
    chunks = Math.round((rest - joins) * CONFIG.chunksShare);
  }
  const segs: Segment[] = [];
  if (keys > 0) segs.push({ kind: 'keys', ms: keys });
  segs.push({ kind: 'chunks', ms: chunks });
  if (joins > 0) segs.push({ kind: 'joins', ms: joins });
  segs.push({ kind: 'flow', ms: rest - chunks - joins });
  return segs.filter((s) => s.ms > 0);
}
