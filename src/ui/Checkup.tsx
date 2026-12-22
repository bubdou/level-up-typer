import type { Area, CheckupReport } from '../engine';
import { AREAS } from '../engine';
import { COPY } from './copy';

const ROWS: (Area | 'pace')[] = ['pace', ...AREAS];

/** "Where your minute goes": five bars that add up to 60 s, the goal framed. */
export function MinuteBars({ perMin, goal }: { perMin: Record<Area | 'pace', number>; goal: Area | null }) {
  const rows = [...ROWS].sort((a, b) => (a === 'pace' ? -1 : b === 'pace' ? 1 : perMin[b] - perMin[a]));
  return (
    <div className="minute" data-testid="minute-bars">
      {rows.map((a) => (
        <div key={a} className={`mrow${a === goal ? ' goal' : ''}${a === 'pace' ? ' pace' : ''}`} data-area={a}>
          <span className="mname">{COPY.checkup.areas[a]}</span>
          <span className="mbar"><i style={{ width: `${Math.min(100, (perMin[a] / 60) * 100)}%` }} /></span>
          <span className="mval tnum">{perMin[a].toFixed(1)} s</span>
        </div>
      ))}
    </div>
  );
}

interface Props {
  report: CheckupReport;
  following: boolean;
  onPractice: () => void;
  onMixed: () => void;
  onGrownUps: () => void;
}

/** The kid's check-up card under the test result: good news first, then one goal and one button. */
export function CheckupCard({ report, following, onPractice, onMixed, onGrownUps }: Props) {
  const d = report.diagnosis;
  const c = report.checked;
  const g = report.goal;
  const pct = c && c.start > 0 ? Math.round(((c.start - c.now) / c.start) * 100) : 0;
  const outcomeText = !c
    ? COPY.checkup.first
    : c.outcome === 'smaller'
      ? COPY.checkup.outcome.smaller(pct)
      : c.outcome === 'first'
        ? COPY.checkup.first
        : COPY.checkup.outcome[c.outcome];
  return (
    <div className="card checkup" data-testid="checkup">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h2>{COPY.checkup.title}</h2>
        <span className="note">{COPY.checkup.sub(Math.round(d.durationMs / 60_000), Math.round(d.wpm), Math.round(d.accuracy), d.testIds.length)}</span>
      </div>
      {c ? (
        <div className={`lastgoal ${c.outcome}`} data-testid="checkup-last">
          <div className="label">{COPY.checkup.lastGoal(COPY.checkup.goals[c.area])}</div>
          <div className="tnum">{COPY.checkup.change(c.start, c.now)}</div>
          <div data-testid="checkup-outcome">{outcomeText}</div>
        </div>
      ) : (
        <p className="note" style={{ margin: 0 }} data-testid="checkup-outcome">{outcomeText}</p>
      )}
      <div>
        <div className="label">{COPY.checkup.whereTitle}</div>
        <MinuteBars perMin={d.perMin} goal={g.area} />
      </div>
      <div className="nextgoal" data-testid="checkup-goal" data-area={g.area}>
        <div className="label">{report.newGoal ? COPY.checkup.nextGoal : COPY.checkup.sameGoal}</div>
        <b>{COPY.checkup.goals[g.area]}</b>
        <div className="note tnum">{COPY.checkup.nowGoal(d.perMin[g.area], g.target)}</div>
        <div className="note">{COPY.checkup.gain(report.goalGain)}</div>
      </div>
      <div className="row">
        {following ? (
          <span className="note" data-testid="checkup-following">{COPY.checkup.following}</span>
        ) : (
          <button className="btn" onClick={onPractice} data-testid="practice-this">{COPY.checkup.practiceThis}</button>
        )}
        <button className="btn ghost" onClick={onMixed} data-testid="mixed-round">{COPY.checkup.mixedRound}</button>
        <button className="linkbtn" onClick={onGrownUps} data-testid="grownups-link">{COPY.checkup.grownUps}</button>
      </div>
    </div>
  );
}
