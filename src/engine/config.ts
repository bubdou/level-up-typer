// Every tunable number in the training engine lives here, so play testing can change
// thresholds without touching engine logic. Values are the M0 spec's starting values.

export const CONFIG = {
  // --- fast / slow, always compared with the learner's own numbers ---
  /** A chunk is slow when start time or ms per key is above this many times the personal median. */
  slowFactor: 1.5,
  /** The personal baseline is the median of this many recent clean chunks. */
  baselineWindow: 200,
  /** Until the baseline has this many clean chunks, nothing is judged slow. */
  baselineMinChunks: 20,
  /** A single pause longer than this is "away" and never enters any statistic. */
  awayMs: 10_000,

  // --- repair bay ---
  repairCleanNeeded: 3,
  repairMaxTries: 6,

  // --- revisits inside a round (counted in chunks between) ---
  /** A fixed chunk comes back after this many other chunks, then again after this many. */
  revisitAfterFix: [4, 12] as const,
  /** A chunk that was not fixed in 6 tries comes back after this many other chunks. */
  revisitAfterGiveUp: 2,
  /**
   * A slow chunk (right keys, long pause) skips the repair bay and comes back after this many.
   * Never sooner than aheadChunks: the chunks already shown ahead do not change.
   */
  revisitAfterSlow: [20, 26] as const,

  // --- mastery ---
  /** Smooth in this many different rounds, with no miss in between. */
  masteryRounds: 2,
  /**
   * A smooth result this many chunks (or fewer) after a fix does not count toward mastery.
   * With revisitAfterFix[0] = 4 this skips the first revisit, which is the "right after
   * fixing it" attempt the spec excludes.
   */
  masteryIgnoreAfterFix: 4,

  // --- letters and key hints ---
  /** Each letter keeps its most recent pauses. */
  letterWindow: 10,
  /** A letter needs this many pauses before it can be judged hunting or known. */
  letterMinSamples: 5,
  /** The per-key baseline needs this many samples before letters are judged. */
  perKeyBaselineMinSamples: 5,
  /** Hunting: median pause above huntFactor x personal ms per key, and above huntFloorMs. */
  huntFactor: 2,
  huntFloorMs: 600,
  /** Known: median pause below knownFactor x personal ms per key, for knownRoundsNeeded rounds. */
  knownFactor: 1.2,
  knownRoundsNeeded: 2,
  /**
   * Absolute limits, so a learner who is slow on every key is not judged against a slow
   * median of their own (2026-11 review). A letter whose median pause is at or above
   * huntAlwaysMs is hunting whatever the median; a letter is known only below knownMaxMs.
   * Pauses are inside a chunk, so word-start planning is not in them. 800 ms is about
   * 15 wpm on keys inside a word; 400 ms is about 30 wpm. Starting values, tune after play.
   */
  huntAlwaysMs: 800,
  knownMaxMs: 400,
  /** How long before the next key lights up on the on-screen keyboard. */
  hintDelayMs: { hunt: 0, learning: 1000, known: 3000 },
  /** The keyboard fades and shrinks when at least this share of letters is known. */
  keyboardQuietKnownShare: 0.75,
  /** At this share of known letters the on-screen keys lose their letters (finger colours stay). */
  keyboardBlankKnownShare: 0.5,
  /** Tucked away: the keyboard pops up after this long on one key, or at once after a wrong key. */
  keyboardPopUpMs: 2000,
  /** How long the wrong key keeps its red frame. */
  wrongKeyFlashMs: 700,

  // --- today's round ---
  roundMinutesOptions: [5, 7, 10] as const,
  defaultRoundMinutes: 7,
  keysMsPerLetter: 20_000,
  keysMaxMs: 120_000,
  /** Share of the non-Keys time that goes to Chunks; Flow gets the rest. */
  chunksShare: 2 / 3,
  /** In the Chunks segment, the chance that the next chunk comes from the words track. */
  wordTrackShare: 0.5,
  /** Pause between segments while the next segment's name shows. */
  segmentBreakMs: 1000,

  // --- picking chunks ---
  batchSize: 10,
  /** The next batch of a track unlocks when this share of the current batch is mastered. */
  unlockMasteredShare: 0.8,
  weightWeak: 2,
  weightHunt: 2,
  weightMastered: 0.5,
  /** In the first chunks of each round, this share comes from the weak-chunk list. */
  crossRoundWeakShare: 0.3,
  crossRoundOpeningChunks: 30,
  /**
   * Review across days (M3): a chunk or word that had a wrong key or was slow comes back after
   * these many days; each clean, quick encounter on or after its day moves it to the next step,
   * and after the last step it leaves the list. A miss starts it over. Mastered items are included,
   * so they are checked again later.
   */
  reviewDays: [1, 3, 7, 14] as const,
  /** A review is due a few hours early, so "tomorrow" means the next day's practice, not 24 h later. */
  reviewSlackMs: 6 * 3_600_000,
  /** At most this many due items per round, mixed into the first chunks (every other chunk). */
  reviewMaxPerRound: 8,
  /** Per-chunk history kept in storage. */
  itemHistory: 10,

  // --- flow ---
  /** With fewer eligible phrases or sentences than this, Flow builds short runs of known words. */
  flowMinItems: 3,
  /** With fewer practiced words than this, the Flow time goes to Chunks instead. */
  flowMinPracticedWords: 4,

  // --- feedback timing (ms) ---
  fixedToastMs: 800,
  giveUpToastMs: 1200,

  // --- read ahead ---
  /**
   * Chunks after the current one that the strip can show. A line holds 7 to 11 chunks, so 20 fills
   * the rest of the current line and the line below it (three-line strip, 2026-11-25; was 8).
   */
  aheadChunks: 20,
  /** In the Keys warm-up only a few, since its letter groups change with time in the segment. */
  aheadChunksKeys: 3,
  /** No-stop start (⚡): the next chunk's first key comes within this many times the personal ms per key. */
  handoffFactor: 1.5,
  /** Recent ⚡ judgments kept per kind (chunks and words, flow). */
  handoffWindow: 100,
  /** Fewer judgments than this and the next-chunk cue stays strong. */
  handoffMinJudged: 30,
  /** ⚡ rate at which the next-chunk cue turns soft, and at which it turns off. */
  cueSoftAt: 0.5,
  cueOffAt: 0.7,

  // --- catch the star (Keys warm-up only, a one-week trial) ---
  /** The first star comes this long into the Keys warm-up (typing time). */
  starFirstMs: 8000,
  /** Then one every 15 to 30 s of typing time. */
  starEveryMs: [15_000, 30_000] as const,
  /** Each star shows this long. */
  starShowMs: 1600,
  /** Stars turn off after starOffRounds rounds in a row with at least starMinShown stars, all caught at starOffRate or more. */
  starOffRounds: 3,
  starOffRate: 0.9,
  starMinShown: 3,
  /** "Two stars flew away" shows this long (typing time). */
  starWarnMs: 3000,

  // --- two-word cards: practise the stop between words (2026-12, check-up design step 2) ---
  // Starting values, tune with real data. A "join" is the time from the last letter of one word to
  // the first letter of the next (two key intervals: into the space and out of it).
  joins: {
    /** A join is a stop when it is at least this many times two keys at your pace, and at least joinFloorMs. */
    slowFactor: 2,
    floorMs: 900,
    /** A join is smooth (⚡ on a card) when it is at most this many times two keys at your pace. */
    smoothFactor: 1.5,
    /** A pair is joined (leaves the cards) after smooth joins in this many different rounds, the last one smooth. */
    roundsToJoin: 2,
    /** At most this many pairs wait as cards; the oldest stop drops off first. */
    maxCards: 12,
    /** The Join words segment runs only with at least this many cards. */
    minCards: 3,
    /** Its share of the round after the Keys warm-up, and its longest length. */
    share: 0.15,
    maxMs: 60_000,
    /** Practice this (stops between words): this share of the goal's time goes to cards, the rest to Flow. */
    focusShare: 0.5,
  },

  // --- set challenge (M2b) ---
  /** A set challenge mixes one set's 10 items for this long. */
  challengeMs: 45_000,
  /** Practice one set from the Collection page: a short normal round with only that set's items. */
  oneSetMs: 120_000,

  // --- test ---
  testDurations: [1, 3] as const,
  testNudgeDays: 3,
  testTopMissedKeys: 3,
  /**
   * Which test word list is in use. 1 was the practice words (Common + More). 2 is TEST_WORDS,
   * words that are never practiced. The chart only compares tests from the same list.
   */
  testPool: 2,
  /** The accuracy reference line on the progress chart. Our starting goal, not an industry standard. */
  testAccuracyTarget: 95,
  /** Rolling average window on the progress chart. */
  chartAverageWindow: 3,

  // --- check-up report (M3, design 2026-11-25). Starting values, tune with real data. ---
  checkup: {
    /** Bump when the rules change, so old reports can be told apart. */
    version: 1,
    /** A report needs this many correct keys and word joins (pooled over recent tests if needed). */
    minKeys: 120,
    minSeams: 25,
    /** Tests pool into one report only within this many days of the newest. */
    poolDays: 7,
    /** "Your pace" is capped here, so a learner slow on every key still shows where the time goes. */
    paceCapMs: 400,
    /** A pause inside a word counts as finding the key at or above findAlwaysMs, or at 2x pace and findFloorMs. */
    findAlwaysMs: 800,
    findFactor: 2,
    findFloorMs: 600,
    /** The next goal is this share of the current value (cut 30%). */
    goalShare: 0.7,
    /** Two areas closer than this (s per minute) count as a tie; the more basic one wins. */
    tieSec: 1,
    /** Below this accuracy the goal is always wrong keys. */
    accuracyFloor: 90,
    /** A goal is not reached if accuracy fell more than this many points since it was set. */
    accuracyDropMax: 2,
    /** Changes smaller than this (s per minute) or this share are "About the same". */
    sameSec: 1.5,
    sameShare: 0.2,
    /** Raw pace above this per key: the goal is finding keys. */
    slowPaceMs: 400,
    /** Practice this: the focus segment gets up to this share of the round. */
    focusShare: 0.5,
    /** Practice this for slow spots or wrong keys: weak chunks weigh this much more. */
    focusWeakBoost: 1.5,
    /** Reports kept in the profile. */
    keepReports: 60,
  },
} as const;

export type Config = typeof CONFIG;
