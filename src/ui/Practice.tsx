import { useEffect, useRef, useState } from 'react';
import type { RoundView } from '../engine';
import { CONFIG, Round, keyboardLevel, keysLetters, letterState, planChallenge, planOneSet } from '../engine';
import type { Bubble, LookId } from '../game';
import { GAME_CONFIG, RoundScorer, finishChallenge, finishRound, hasPowerUp } from '../game';
import type { ChallengeSpec, ScreenProps } from './App';
import { roundMinutesOverride } from './params';
import { COPY, fmtClock, unlockName } from './copy';
import { GameIcon } from './GameParts';
import { Keyboard } from './Keyboard';
import { fingerLine, wrongLine } from './keyboardLayout';
import { playSound, primeSound } from './sounds';
import { Tape } from './Tape';
import { hasCommandModifier, isImeKey, useKeydown, useLeave } from './keys';

const bubbleText = (b: Bubble) =>
  b.kind === 'combo'
    ? COPY.game.comboOn
    : b.kind === 'shield'
      ? COPY.game.shieldKept
      : COPY.game.levelUp(b.level, b.unlocks.length ? b.unlocks.map(unlockName).join(', ') : null);

/**
 * Today's round, a set challenge when `challenge` is given, or a short normal round of one Collection
 * set when `oneSet` is given (same screen, same rules).
 */
export function Practice({
  profile,
  go,
  changed,
  update,
  game,
  updateGame,
  look,
  challenge,
  oneSet,
}: ScreenProps & { look: LookId; challenge?: ChallengeSpec; oneSet?: ChallengeSpec }) {
  const s = profile.settings;
  // The scorer only listens to the engine's events; it never changes the round.
  const [scorer] = useState(() => new RoundScorer(game.xp, game.everMastered));
  const [round] = useState(
    () =>
      new Round(profile, {
        minutes: roundMinutesOverride() ?? s.roundMinutes,
        choose: s.choose,
        now: performance.now(),
        segments: challenge ? planChallenge(challenge.items) : oneSet ? planOneSet(oneSet.items) : undefined,
        onEvent: (e) => scorer.onEvent(e),
      }),
  );
  const [pop, setPop] = useState<{ text: string; until: number; id: number; chunkId: number } | null>(null);
  const [bubbles, setBubbles] = useState<{ text: string; level: boolean; from: number; until: number }[]>([]);
  const [keysToFind] = useState(() => keysLetters(profile));
  // An object, not the bare number: a key in the same millisecond as the last tick must still redraw.
  const [{ now }, setNow] = useState(() => ({ now: performance.now() }));
  const [ime, setIme] = useState(false);
  const [caps, setCaps] = useState(false);
  const [errAt, setErrAt] = useState<{ tick: number; pos: number; seq: number; key: string; at: number } | null>(null);
  const [starPop, setStarPop] = useState<{ x: number; until: number } | null>(null);
  const endedRef = useRef(false);
  const rerender = () => setNow({ now: performance.now() });

  /** `toHome`: the Home button. The round is saved as usual, then Home instead of the summary. */
  const end = (toHome = false) => {
    if (endedRef.current) return;
    endedRef.current = true;
    const timeUp = round.view(performance.now()).activeMs >= round.limitMs;
    const summary = round.finish();
    changed({ now: true });
    if (challenge) {
      if (!summary) return go({ name: 'collection' });
      if (game.settings.sounds && !toHome) playSound('done');
      const result = finishChallenge(game, challenge.set, summary, scorer, timeUp);
      updateGame(() => {});
      return go(toHome ? { name: 'home' } : { name: 'challengeResult', challenge, summary, result });
    }
    if (summary && game.settings.sounds && !toHome) playSound('done');
    const points = summary ? finishRound(game, profile, summary, scorer, Date.now()) : null;
    if (points) updateGame(() => {});
    go(summary && !toHome ? { name: 'summary', summary, points } : { name: 'home' });
  };

  useEffect(() => {
    const id = setInterval(() => {
      round.tick(performance.now());
      if (round.isFinished) end();
      else rerender();
    }, 200);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useLeave(() => {
    if (!round.isFinished && !round.isPaused) {
      round.pause(performance.now());
      rerender();
    }
  });

  function showFeedback(t: number) {
    const f = scorer.take();
    const sounds = game.settings.sounds;
    if (f.xp > 0 && !f.fixed) {
      const chunkId = round.results.at(-1)?.id ?? -1;
      setPop({ text: f.mastered ? COPY.game.popMastered(f.xp) : COPY.game.pop(f.xp), until: t + GAME_CONFIG.popMs, id: t, chunkId });
    }
    if (sounds && f.fixed) playSound('fixed');
    if (sounds && f.mastered) playSound('mastered');
    if (sounds && f.bubbles.some((b) => b.kind === 'level')) playSound('level');
    if (f.bubbles.length) {
      // One bubble at a time, each shown for a fixed time after the one before it.
      const queue = bubbles.filter((b) => b.until > t);
      let from = Math.max(t, queue.at(-1)?.until ?? 0);
      for (const b of f.bubbles) {
        queue.push({ text: bubbleText(b), level: b.kind === 'level', from, until: from + GAME_CONFIG.bubbleMs });
        from += GAME_CONFIG.bubbleMs;
      }
      setBubbles(queue);
    }
  }

  useKeydown((e) => {
    if (isImeKey(e)) {
      setIme(true);
      return;
    }
    if (hasCommandModifier(e)) return;
    setCaps(e.getModifierState?.('CapsLock') ?? false);
    const now = performance.now();
    if (e.key === 'Escape') {
      e.preventDefault();
      if (round.isPaused) end();
      else {
        round.pause(now);
        rerender();
      }
      return;
    }
    if (e.key === 'Enter') {
      // Enter only catches a star. It is never a typing key, so it never counts as wrong.
      e.preventDefault();
      const star = round.view(now).star;
      if (round.catchStar(now)) {
        scorer.take();
        if (game.settings.sounds) playSound('fixed');
        setStarPop({ x: star?.x ?? 0.5, until: now + GAME_CONFIG.popMs });
        changed();
      }
      rerender();
      return;
    }
    if (e.key === ' ' || e.key === 'Backspace' || e.key === 'Tab' || e.key.length === 1) e.preventDefault();
    if (e.key.length !== 1) return;
    setIme(false);
    if (round.isPaused) {
      if (e.key === ' ') {
        round.resume(now);
        rerender();
      }
      return;
    }
    const before = round.view(now);
    if (game.settings.sounds || game.settings.keyClicks) primeSound();
    const res = round.key(e.key, now);
    if ((res === 'correct' || res === 'done' || res === 'echo') && game.settings.keyClicks) playSound('click');
    if (res === 'wrong') setErrAt({ tick: before.errorTick + 1, pos: before.pos, seq: before.seq, key: e.key.toLowerCase(), at: now });
    if (res === 'done') {
      changed();
      showFeedback(now);
    }
    if (round.isFinished) end();
    else rerender();
  });

  const v: RoundView = round.view(now);
  const hintDelay =
    s.hints === 'off'
      ? null
      : s.hints === 'always' || v.mode === 'keys'
        ? 0
        : v.expected === ' '
          ? CONFIG.hintDelayMs.learning
          : CONFIG.hintDelayMs[letterState(profile, v.expected)];

  const err = errAt && errAt.pos === v.pos && errAt.seq === v.seq ? errAt : null;
  const hidden = !!v.interstitial || v.paused;
  // The keyboard steps away as letters become known; the Keys warm-up and "Always" keep it whole.
  const kbLevel = v.mode === 'keys' || s.hints === 'always' ? 'labels' : keyboardLevel(profile);
  const popped =
    kbLevel === 'tucked' && s.hints !== 'off' && !hidden && (!!err || now - v.charSince >= CONFIG.keyboardPopUpMs);
  // After a wrong key, or when the tucked keyboard pops up, the right key lights at once, whatever
  // the delay: a popped keyboard with nothing lit would not help. Delayed hints follow the 200 ms redraw.
  const lit =
    hidden || hintDelay === null ? null : now - v.charSince >= hintDelay || err || popped ? v.expected : null;
  const wrongKey = err && now - err.at < CONFIG.wrongKeyFlashMs ? err.key : null;
  const kbLine = hidden ? '' : err ? wrongLine(err.key, v.expected) : lit ? fingerLine(lit) : '';
  const segLabel = (i: number) => {
    const seg = v.segments[i];
    return seg.kind === 'chosen' ? COPY.stages[seg.stage!] : seg.kind === 'set'
        ? COPY.game.challengeTitle(challenge?.label ?? '')
        : seg.kind === 'oneSet'
          ? (oneSet?.label ?? COPY.segments.oneSet)
          : COPY.segments[seg.kind];
  };

  const chars = [...v.text].map((ch, i) => {
    const isErr = err && i === v.pos;
    return (
      <span
        key={isErr ? `${i}-${err.tick}` : i}
        className={`ch${ch === ' ' ? ' isp' : ''}${i < v.pos ? ' done' : ''}${i === v.pos ? ' at' : ''}${isErr ? ' err' : ''}`}
      >
        {ch === ' ' ? ' ' : ch}
      </span>
    );
  });
  const spaceAt = v.pos >= v.text.length;
  // A space is blank; when it is the key to press, a small space-bar shape shows in the gap.
  const spaceClass = `sp${spaceAt ? ' at' : ''}${err && spaceAt ? ' err' : ''}`;

  const prompt = v.backFromRepair
    ? COPY.practice.backFromRepair
    : v.chunkInSegment === 0 && !v.repair
      ? v.mode === 'keys'
        ? COPY.practice.keysTip
        : v.mode === 'joins'
          ? COPY.practice.joinsTip
          : COPY.practice.readIt
      : '';
  const toast = v.toast ? (v.toast.kind === 'fixed' ? COPY.game.fixedPoints(scorer.lastFixedXp) : COPY.practice.giveUp) : null;
  const level = scorer.level;
  const showPop = pop && now < pop.until ? pop : null;
  const bubble = bubbles.find((b) => b.from <= now && now < b.until) ?? null;
  const firstChunk = v.segIndex === 0 && v.chunkInSegment === 0 && v.pos === 0;

  return (
    <section className={`panel practice look-${look}`} data-testid="practice" data-expected={v.expected} data-mode={v.mode} data-paused={v.paused} data-interstitial={v.interstitial ?? ''}>
      <div className="topbar">
        <span className="mode">
          {v.segments.map((_, i) => (
            <span key={i}>
              {i > 0 && ' · '}
              {i === v.segIndex ? <b>{segLabel(i)}</b> : segLabel(i)}
            </span>
          ))}
        </span>
        <div className="bar"><i style={{ width: `${Math.min(100, (v.activeMs / v.limitMs) * 100)}%` }} /></div>
        <span>{fmtClock(Math.max(0, v.limitMs - v.activeMs))}</span>
        <span className="eschint">{COPY.practice.escHint}</span>
        <button className="linkbtn quit" data-testid="quit" title={COPY.practice.quitTitle} onClick={() => end(true)}>
          {COPY.nav.home}
        </button>
      </div>

      <div className="gamebar" data-testid="gamebar">
        <span className="gxp" data-testid="round-xp">{COPY.game.roundXp(scorer.gained)}</span>
        {hasPowerUp(level, 'combo') ? (
          <span className={`combo${scorer.hot ? ' hot' : ''}`} data-testid="combo">
            {COPY.game.combo}
            <span className="pips" aria-label={`${Math.min(scorer.combo, GAME_CONFIG.combo.need)} of ${GAME_CONFIG.combo.need}`}>
              {Array.from({ length: GAME_CONFIG.combo.need }, (_, i) => <i key={i} className={i < scorer.combo ? 'on' : ''} />)}
            </span>
            {scorer.hot && <span className="x2">×2</span>}
          </span>
        ) : (
          <span>{COPY.game.comboLocked}</span>
        )}
        {hasPowerUp(level, 'shield') && (
          <span className={`shield${scorer.shieldUsed ? ' used' : ''}`}>
            <GameIcon id="shield" />
            {COPY.game.shield}
          </span>
        )}
        {hasPowerUp(level, 'spark') && <span>{COPY.game.sparkOn}</span>}
        {bubble && (
          <span key={`${bubble.text}-${bubble.from}`} className={`gbubble${bubble.level ? ' lv' : ''}`} role="status" data-testid="bubble">
            {bubble.text}
          </span>
        )}
      </div>

      {ime && <div className="banner big" role="alert">{COPY.warn.ime}</div>}
      {caps && !ime && <div className="banner" role="alert">{COPY.warn.caps}</div>}
      {v.paused && (
        <div className="banner big" role="status" data-testid="paused">
          {COPY.practice.paused}
          <span className="paused-sub">{COPY.practice.pausedStop}</span>
        </div>
      )}

      {v.mode === 'keys' && !v.interstitial && (
        <div className="keys-letters">
          <span>{COPY.practice.keysTitle}</span>
          <span className="chips">{keysToFind.map((k) => <span key={k} className="chip hunt">{k}</span>)}</span>
        </div>
      )}

      <div className="stripwrap">
        {v.interstitial ? (
          <div className="seg" data-testid="segment-name">{COPY.segments[v.interstitial] ?? ''}</div>
        ) : (
          <>
            {toast && <div className="toast" role="status">{toast}</div>}
            {v.star && (
              <div key={v.star.id} className="star" style={{ left: `${v.star.x * 100}%` }} data-testid="star">
                ★<small>{COPY.practice.starEnter}</small>
              </div>
            )}
            {starPop && now < starPop.until && (
              <div className="star caught" style={{ left: `${starPop.x * 100}%` }} data-testid="star-caught">
                {COPY.practice.starCaught}
              </div>
            )}
            {v.starWarn && <div className="starwarn" role="status" data-testid="star-warn">{COPY.practice.starsFlew}</div>}
            {v.repair ? (
              <div className="repair" data-testid="repair">
                <h2>{COPY.practice.repairTitle}</h2>
                <p className="repairwhy" data-testid="repair-why">{COPY.practice.repairWhy}</p>
                <div className="strip">
                  <div className="cur" data-testid="current" data-text={v.text} data-pos={v.pos}>
                    {chars}
                    <span className={spaceClass}>{'\u00a0'}</span>
                  </div>
                </div>
                <div className="dots">
                  {Array.from({ length: CONFIG.repairCleanNeeded }, (_, i) => <i key={i} className={i < v.repair!.clean ? 'on' : ''} />)}
                </div>
                <div className="tries">{COPY.practice.tryOf(v.repair.tries + 1, CONFIG.repairMaxTries)}</div>
              </div>
            ) : (
              <>
                <div className="prompt">{firstChunk ? `${prompt} ${COPY.practice.fingers}` : prompt}</div>
                <Tape
                  key={`${v.segIndex}`}
                  done={v.done}
                  current={{
                    id: v.id,
                    spaceClass,
                    node: (
                      <span className="w cur" data-testid="current" data-text={v.text} data-pos={v.pos}>
                        {chars}
                      </span>
                    ),
                  }}
                  next={v.next}
                  cue={v.cue}
                  keys={v.mode === 'keys'}
                  joins={v.mode === 'joins'}
                  pop={showPop}
                />
              </>
            )}
          </>
        )}
      </div>

      {s.keyboardHidden ? (
        <div className="hidden-kbd">
          <button className="linkbtn" onClick={(e) => { e.currentTarget.blur(); update((p) => (p.settings.keyboardHidden = false)); }}>{COPY.practice.showKeyboard}</button>
        </div>
      ) : (
        <Keyboard
          lit={lit}
          level={kbLevel}
          popped={popped}
          wrong={wrongKey}
          line={kbLine}
          hintLabel={COPY.practice.hints(COPY.settings.hintModes[s.hints])}
          onHide={() => { (document.activeElement as HTMLElement | null)?.blur(); update((p) => (p.settings.keyboardHidden = true)); }}
        />
      )}
    </section>
  );
}
