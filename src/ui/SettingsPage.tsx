import { useEffect, useRef, useState } from 'react';
import type { HintMode } from '../engine';
import { CONFIG, newProfile } from '../engine';
import type { LookId } from '../game';
import { GAME_CONFIG, levelOf, lookUnlocked, newGameState } from '../game';
import type { ParsedBackup } from '../storage/backup';
import { downloadBackup, lastBackupAt, makeBackup, markBackedUp, parseBackup } from '../storage/backup';
import { isPersisted, stash } from '../storage/store';
import type { ScreenProps } from './App';
import { COPY, fmtDay } from './copy';
import { onControl, useKeydown } from './keys';

export function SettingsPage({ profile, go, changed, update, game, updateGame }: ScreenProps) {
  const [armed, setArmed] = useState(false);
  const [cleared, setCleared] = useState(false);
  useKeydown((e) => {
    if (onControl(e)) return;
    if (e.key === 'Escape') go({ name: 'home' });
  });
  const fileRef = useRef<HTMLInputElement>(null);
  const [lastBackup, setLastBackup] = useState(lastBackupAt);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);
  const [found, setFound] = useState<ParsedBackup | null>(null);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  useEffect(() => {
    void isPersisted().then(setPersisted);
  }, []);

  const saveBackup = () => {
    const file = makeBackup(profile, game);
    downloadBackup(file);
    markBackedUp(file.exportedAt);
    setLastBackup(file.exportedAt);
    setFound(null);
    setBackupMsg(COPY.settings.backupSaved);
  };

  const pickFile = async (f: File | undefined) => {
    setFound(null);
    if (!f) return;
    const res = parseBackup(await f.text());
    if (res.ok) {
      setFound(res.backup);
      setBackupMsg(null);
    } else setBackupMsg(COPY.settings.backupErrors[res.reason]);
    if (fileRef.current) fileRef.current.value = '';
  };

  const loadFound = async () => {
    if (!found) return;
    // The data being replaced is kept aside first, so a wrong file never loses the only copy.
    await stash('before-backup-load', { at: new Date().toISOString(), profile, game });
    const replace = <T extends object>(target: T, src: T) => {
      for (const k of Object.keys(target)) delete (target as Record<string, unknown>)[k];
      Object.assign(target, src);
    };
    update((p) => replace(p, found.profile));
    updateGame((g) => replace(g, found.game));
    changed({ now: true });
    setFound(null);
    setBackupMsg(COPY.settings.backupLoaded);
  };

  const s = profile.settings;
  const gs = game.settings;
  const level = levelOf(game.xp);

  const reset = () => {
    if (!armed) {
      setArmed(true);
      return;
    }
    update((p) => Object.assign(p, { ...newProfile(), settings: p.settings }));
    // The game starts over too, without a head start: there are no rounds left to count.
    updateGame((g) => Object.assign(g, { ...newGameState(), headStart: { rounds: 0, xp: 0, at: new Date().toISOString() }, settings: g.settings }));
    setArmed(false);
    setCleared(true);
    changed({ now: true });
  };

  return (
    <section className="panel set" data-testid="settings">
      <h1>{COPY.settings.title}</h1>
      <label htmlFor="len">
        {COPY.settings.roundLength}
        <select id="len" value={s.roundMinutes} onChange={(e) => update((p) => (p.settings.roundMinutes = Number(e.target.value)))}>
          {CONFIG.roundMinutesOptions.map((m) => <option key={m} value={m}>{COPY.minutes(m)}</option>)}
        </select>
      </label>
      <label htmlFor="hints">
        {COPY.settings.keyHints}
        <select id="hints" value={s.hints} onChange={(e) => update((p) => (p.settings.hints = e.target.value as HintMode))}>
          {(['auto', 'always', 'off'] as const).map((m) => <option key={m} value={m}>{COPY.settings.hintModes[m]}</option>)}
        </select>
      </label>
      <label htmlFor="look">
        {COPY.settings.look}
        <select id="look" value={lookUnlocked(level, gs.look) ? gs.look : 'classic'} onChange={(e) => updateGame((g) => (g.settings.look = e.target.value as LookId))}>
          {GAME_CONFIG.looks.map((l) => (
            <option key={l.id} value={l.id} disabled={level < l.level}>
              {level < l.level ? COPY.settings.lookLocked(COPY.game.looks[l.id], l.level) : COPY.game.looks[l.id]}
            </option>
          ))}
        </select>
      </label>
      <label htmlFor="sounds">
        {COPY.settings.sounds}
        <input id="sounds" type="checkbox" checked={gs.sounds} onChange={(e) => updateGame((g) => (g.settings.sounds = e.target.checked))} />
      </label>
      <label htmlFor="clicks">
        {COPY.settings.keyClicks}
        <input id="clicks" type="checkbox" checked={gs.keyClicks} onChange={(e) => updateGame((g) => (g.settings.keyClicks = e.target.checked))} />
      </label>
      <label htmlFor="anim">
        {COPY.settings.animations}
        <input id="anim" type="checkbox" checked={gs.animations} onChange={(e) => updateGame((g) => (g.settings.animations = e.target.checked))} />
      </label>
      <label htmlFor="pace">
        {COPY.settings.paceLine}
        <input id="pace" type="checkbox" checked={gs.paceLine} onChange={(e) => updateGame((g) => (g.settings.paceLine = e.target.checked))} />
      </label>
      <label htmlFor="week">
        {COPY.settings.weekGoal}
        <select id="week" value={gs.weekGoalDays} onChange={(e) => updateGame((g) => (g.settings.weekGoalDays = Number(e.target.value)))}>
          {GAME_CONFIG.weekGoalDaysOptions.map((n) => <option key={n} value={n}>{COPY.settings.weekGoalDays(n)}</option>)}
        </select>
      </label>
      <p className="note" style={{ margin: 0 }}>{COPY.settings.motionNote}</p>
      <div className="row">
        <button className="btn ghost" onClick={reset}>{armed ? COPY.settings.resetConfirm : COPY.settings.reset}</button>
        {cleared && <span className="note">{COPY.settings.resetDone}</span>}
      </div>
      <div data-testid="backup">
        <div className="label">{COPY.settings.backupTitle}</div>
        <p className="note">{COPY.settings.backupNote}</p>
        <p className="note" data-testid="backup-last">
          {lastBackup ? COPY.settings.backupLast(fmtDay(lastBackup)) : COPY.settings.backupNever}{' '}
          {persisted === true && COPY.settings.backupSafe}
          {persisted === false && COPY.settings.backupMayClear}
        </p>
        <div className="row">
          <button className="btn ghost" onClick={saveBackup} data-testid="backup-save">{COPY.settings.backupSave}</button>
          <button className="btn ghost" onClick={() => fileRef.current?.click()} data-testid="backup-load">{COPY.settings.backupLoad}</button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            hidden
            data-testid="backup-file"
            onChange={(e) => void pickFile(e.target.files?.[0])}
          />
        </div>
        {found && (
          <div className="card" data-testid="backup-found" style={{ marginTop: 8 }}>
            <p style={{ marginTop: 0 }}>{COPY.settings.backupFound(found.exportedAt ? fmtDay(found.exportedAt) : '?', found.rounds, found.tests)}</p>
            <div className="row">
              <button className="btn" onClick={() => void loadFound()} data-testid="backup-replace">{COPY.settings.backupReplace}</button>
              <button className="btn ghost" onClick={() => setFound(null)}>{COPY.settings.backupCancel}</button>
            </div>
          </div>
        )}
        {backupMsg && <p className="note" data-testid="backup-msg">{backupMsg}</p>}
      </div>
      <div>
        <div className="label">{COPY.settings.aboutTitle}</div>
        <ul className="about">{COPY.settings.about.map((a) => <li key={a}>{a}</li>)}</ul>
      </div>
    </section>
  );
}
