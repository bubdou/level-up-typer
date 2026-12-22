import { CONFIG } from './config';
import type { StageId } from './content';
import type { Profile } from './profile';
import { followedGoal, keysLetters } from './profile';

export type SegmentKind = 'keys' | 'chunks' | 'flow' | 'chosen' | 'set';

export interface Segment {
  kind: SegmentKind;
  ms: number;
  /** Only for 'chosen'. */
  stage?: StageId;
  /** Only for 'set': the item keys of one batch, for a set challenge. */
  items?: string[];
}

/** A set challenge: one segment that only uses the given items. */
export function planChallenge(itemKeys: readonly string[]): Segment[] {
  return [{ kind: 'set', ms: CONFIG.challengeMs, items: [...itemKeys] }];
}

/**
 * Today's round: Keys (only when there are keys to find, ~20 s per letter, max 2 min),
 * then the remaining time split about 2:1 between Chunks and Flow.
 * A manual choice replaces all of it with one segment. Practice this (a check-up goal) moves time
 * toward the goal: finding keys gets a longer Keys segment, between words a longer Flow segment.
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
  const chunks = focus === 'seams' ? Math.max(0, rest - Math.min(half, rest)) : Math.round(rest * CONFIG.chunksShare);
  const segs: Segment[] = [];
  if (keys > 0) segs.push({ kind: 'keys', ms: keys });
  segs.push({ kind: 'chunks', ms: chunks });
  segs.push({ kind: 'flow', ms: rest - chunks });
  return segs.filter((s) => s.ms > 0);
}
