import type { Area } from '../engine';
import { useState } from 'react';
import { AREAS, CONFIG, huntLetters, joinSummary, latestDiagnosis, reviewList, slowChunks } from '../engine';
import { lastBackupAt } from '../storage/backup';
import type { ScreenProps } from './App';
import { MinuteBars } from './Checkup';
import { COPY, fmtDay } from './copy';
import { onControl, useKeydown } from './keys';

const r1 = (x: number) => Math.round(x * 10) / 10;

/** Parent panel: the full check-up ledger, the goal, history, letters and chunks, backup. */
export function GrownUpsPage({ profile, go }: ScreenProps) {
  useKeydown((e) => {
    if (onControl(e)) return;
    if (e.key === 'Escape') go({ name: 'home' });
  });
  const G = COPY.grownups;
  const st = profile.checkup;
  const reports = st?.reports ?? [];
  const d = latestDiagnosis(profile, huntLetters(profile));
  const last = reports.at(-1);
  const prev = reports.at(-2);
  const first = reports[0];
  const best = (a: Area) => Math.min(...reports.map((r) => r.perMin[a]));
  const goal = st?.goal ?? null;
  const hunt = huntLetters(profile);
  const slow = slowChunks(profile);
  const backup = lastBackupAt();
  const [now] = useState(() => Date.now());
  const review = reviewList(profile);
  const dueNow = review.filter((x) => x.due <= now).length;
  const joins = joinSummary(profile);

  const where = (a: Area): string => {
    if (!d) return '';
    const x = d.details;
    if (a === 'finding') return x.hunt.length ? G.hunting(x.hunt.join(' ')) : '';
    if (a === 'seams') {
      const parts = [x.seamRatio !== null ? G.seamRatio(x.seamRatio) : '', x.seams.length ? G.slowest(x.seams.map(([p, n]) => `${p} → ${n}`).join(', ')) : ''];
      return parts.filter(Boolean).join(' ');
    }
    if (a === 'slow') return x.slowWords.length ? G.slowWords(x.slowWords.join(', ')) : '';
    return x.mixups.length ? G.mixups(x.mixups.map((m) => `${m.want === ' ' ? 'space' : m.want} → ${m.got === ' ' ? 'space' : m.got} ×${m.n}`).join(', ')) : '';
  };

  let bestOf: number | null = null;
  if (d && last && reports.length > 1) {
    const savedSec = AREAS.reduce((sum, a) => sum + Math.max(0, last.perMin[a] - best(a)), 0);
    const ms = (savedSec / 60) * d.durationMs;
    bestOf = r1(d.chars / 5 / ((d.durationMs - ms) / 60_000));
  }

  return (
    <section className="panel sum gu" data-testid="grownups">
      <div>
        <h1>{G.title}</h1>
        <p className="muted" style={{ marginBottom: 0 }}>{G.lead}</p>
      </div>

      <div>
        <div className="label">{G.checkupTitle}</div>
        {!d || !last ? (
          <p className="note" data-testid="gu-none">{G.none}</p>
        ) : (
          <>
            <p style={{ margin: '6px 0' }} className="tnum">
              {fmtDay(last.at)} · {G.summary(Math.round(d.wpm), Math.round(d.accuracy), d.paceMs)}
            </p>
            <MinuteBars perMin={d.perMin} goal={goal?.area ?? null} />
            <div className="tablewrap" style={{ marginTop: 12 }}>
              <table data-testid="gu-ledger">
                <thead>
                  <tr>{G.cols.map((c) => <th key={c}>{c}</th>)}</tr>
                </thead>
                <tbody>
                  {AREAS.map((a) => (
                    <tr key={a} data-area={a}>
                      <td>
                        {COPY.checkup.areas[a]}
                        {goal?.area === a && <span className="mode" style={{ marginLeft: 8 }}>{G.goalMark}</span>}
                      </td>
                      <td>{last.perMin[a].toFixed(1)}</td>
                      <td>{prev ? prev.perMin[a].toFixed(1) : G.nothing}</td>
                      <td>{best(a).toFixed(1)}</td>
                      <td>{first.perMin[a].toFixed(1)}</td>
                      <td>{G.ifGone(d.gain[a])}</td>
                      <td className="where">{where(a) || G.nothing}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="note">{G.data(d.keys, d.seams, d.testIds.length)}</p>
            {bestOf !== null && <p className="note" data-testid="gu-bestof">{G.bestOf(bestOf)}</p>}
          </>
        )}
      </div>

      {goal && (
        <div>
          <div className="label">{G.goalTitle}</div>
          <p style={{ margin: '6px 0 0' }} data-testid="gu-goal">{G.goalLine(COPY.checkup.goals[goal.area], goal.start, goal.target, goal.reports)}</p>
          <p className="note" style={{ margin: 0 }}>{st?.follow ? G.following : G.notFollowing}</p>
        </div>
      )}

      {reports.length > 0 && (
        <div>
          <div className="label">{G.historyTitle}</div>
          <div className="tablewrap">
            <table data-testid="gu-history">
              <thead>
                <tr>{G.historyCols.map((c) => <th key={c}>{c}</th>)}</tr>
              </thead>
              <tbody>
                {[...reports].reverse().map((r) => (
                  <tr key={r.at}>
                    <td>{fmtDay(r.at)}</td>
                    <td>{Math.round(r.wpm)}</td>
                    <td>{Math.round(r.accuracy)}%</td>
                    <td>{r.perMin.finding.toFixed(1)}</td>
                    <td>{r.perMin.seams.toFixed(1)}</td>
                    <td>{r.perMin.slow.toFixed(1)}</td>
                    <td>{r.perMin.wrong.toFixed(1)}</td>
                    <td>{COPY.checkup.areas[r.goal]}</td>
                    <td>{r.checked ? G.outcome[r.checked.outcome] : G.outcome.first}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="two">
        <div className="card">
          <span className="label">{COPY.progress.keysToFind}</span>
          <p className="note">{COPY.progress.keysToFindNote}</p>
          <div className="chips" data-testid="gu-hunt">
            {hunt.length ? hunt.map((c) => <span key={c} className="chip hunt">{c}</span>) : <span className="muted">{COPY.progress.none}</span>}
          </div>
        </div>
        <div className="card">
          <span className="label">{COPY.progress.slowChunks}</span>
          <p className="note">{COPY.progress.slowChunksNote}</p>
          <div className="chips" data-testid="gu-slow">
            {slow.length ? slow.map((c) => <span key={c} className="chip">{c}</span>) : <span className="muted">{COPY.progress.none}</span>}
          </div>
        </div>
      </div>

      <div>
        <div className="label">{G.joinsTitle}</div>
        <p className="note" style={{ margin: '6px 0' }}>{G.joinsNote}</p>
        {joins.cards.length ? (
          <div className="chips" data-testid="gu-joins">
            {joins.cards.map((c) => (
              <span key={c.text} className="chip">
                {c.text} <small>{G.joinsCard(c.stops, c.rounds, CONFIG.joins.roundsToJoin)}</small>
              </span>
            ))}
          </div>
        ) : (
          <p style={{ margin: 0 }} className="muted" data-testid="gu-joins-none">{G.joinsNone}</p>
        )}
        {joins.joined > 0 && <p className="note" style={{ margin: '6px 0 0' }}>{G.joinsJoined(joins.joined)}</p>}
      </div>

      <div>
        <div className="label">{G.reviewTitle}</div>
        <p className="note" style={{ margin: '6px 0' }}>{G.reviewNote}</p>
        <p style={{ margin: '0 0 6px' }} data-testid="gu-review-due">{review.length ? G.reviewDue(dueNow) : G.reviewNone}</p>
        {review.length > 0 && (
          <div className="chips" data-testid="gu-review">
            {review.slice(0, 24).map((x) => (
              <span key={x.text} className="chip again">
                {x.text} <small>{x.due <= now ? G.reviewToday : fmtDay(new Date(x.due).toISOString())}</small>
              </span>
            ))}
          </div>
        )}
      </div>

      <div>
        <div className="label">{G.backupTitle}</div>
        <p className="note" style={{ margin: '6px 0 0' }} data-testid="gu-backup">{backup ? G.backupOld(fmtDay(backup)) : G.backupNever}</p>
      </div>
    </section>
  );
}
