import { useState } from 'react';
import type { CheckupReport, TestComparison, TestRecord } from '../engine';
import { emptyCheckup, pendingTests } from '../engine';
import { CheckupCard } from './Checkup';
import type { ScreenProps } from './App';
import { ProgressChart } from './Chart';
import { COPY } from './copy';
import { onControl, useKeydown } from './keys';

interface Props {
  record: TestRecord;
  comparison: TestComparison;
  missed: string[];
  /** The usual pace the test ran against, if the line was shown. */
  pace?: number | null;
  /** The check-up made from this test (and any earlier unreported ones), if there was enough data. */
  checkup?: CheckupReport | null;
}

export function TestResult({ profile, go, update, record, comparison, missed, pace = null, checkup = null }: ScreenProps & Props) {
  const [minutes, setMinutes] = useState(record.minutes);
  useKeydown((e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || onControl(e)) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      go({ name: 'home' });
    } else if (e.key === 'p' || e.key === 'P') {
      e.preventDefault();
      go({ name: 'progress', minutes });
    }
  });
  const prev = comparison.previous;
  const following = !!profile.checkup?.follow;
  const setFollow = (on: boolean) => update((p) => ((p.checkup ??= emptyCheckup()).follow = on));
  const waiting = !checkup && pendingTests(profile).some((t) => t.id === record.id);
  return (
    <section className="panel sum" data-testid="test-result">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h1>{COPY.test.resultTitle(record.minutes)}</h1>
        {comparison.newBest && <span className="best" data-testid="new-best">{COPY.test.newBest}</span>}
      </div>
      <div className="big2">
        <div><b data-testid="wpm">{Math.round(record.wpm)}</b> <span>{COPY.test.wpm}</span></div>
        <div><b data-testid="accuracy">{Math.round(record.accuracy)}%</b> <span>{COPY.test.accuracy}</span></div>
      </div>
      {prev && <p className="muted" style={{ margin: 0 }}>{COPY.test.lastTime(Math.round(prev.wpm))}</p>}
      {pace !== null && Math.round(record.wpm) > Math.round(pace) && (
        <p className="ahead" style={{ margin: 0 }} data-testid="pace-ahead">{COPY.game.paceAhead}</p>
      )}
      <div>
        <div className="label">{COPY.test.missedMost}</div>
        <div className="chips" style={{ marginTop: 6 }} data-testid="missed">
          {missed.length ? missed.map((c) => <span key={c} className="chip hunt">{c === ' ' ? 'space' : c}</span>) : <span className="muted">{COPY.test.noMissed}</span>}
        </div>
        {missed.some((c) => c !== ' ') && <p className="note">{COPY.test.missedNote}</p>}
      </div>
      {checkup && (
        <CheckupCard
          report={checkup}
          following={following}
          onPractice={() => {
            setFollow(true);
            go({ name: 'practice' });
          }}
          onMixed={() => {
            setFollow(false);
            go({ name: 'practice' });
          }}
          onGrownUps={() => go({ name: 'grownups' })}
        />
      )}
      {waiting && <p className="note" style={{ margin: 0 }} data-testid="checkup-wait">{COPY.checkup.needMore}</p>}
      <ProgressChart tests={profile.tests} minutes={minutes} onMinutes={setMinutes} small />
      <div className="row">
        <button className="btn" onClick={() => go({ name: 'home' })}>{COPY.test.done}</button>
        <button className="btn ghost" onClick={() => go({ name: 'progress', minutes })}>{COPY.test.seeProgress}</button>
        <span className="help">{COPY.test.keysHelp}</span>
      </div>
    </section>
  );
}
