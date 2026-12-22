import { describe, expect, it } from 'vitest';
import { newProfile } from '../engine';
import { newGameState } from '../game';
import { backupFileName, makeBackup, parseBackup } from './backup';

describe('backup', () => {
  it('round-trips profile and game', () => {
    const p = newProfile(new Date('2026-12-01T00:00:00Z'));
    p.tests.push({ id: 't1', date: '2026-12-02T00:00:00Z', minutes: 3, wpm: 18, accuracy: 93, correctChars: 270, keystrokes: 290, wrongKeys: 20, errorsByKey: {} });
    const g = newGameState();
    g.xp = 420;
    const file = makeBackup(p, g, new Date('2026-12-20T10:00:00Z'));
    const res = parseBackup(JSON.stringify(file));
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.backup.tests).toBe(1);
    expect(res.backup.rounds).toBe(0);
    expect(res.backup.game.xp).toBe(420);
    expect(res.backup.profile.tests[0].wpm).toBe(18);
    expect(res.backup.exportedAt).toBe('2026-12-20T10:00:00.000Z');
  });

  it('fills in fields that older backups lack', () => {
    const p = newProfile() as unknown as Record<string, unknown>;
    delete p.stars;
    delete p.handoff;
    const res = parseBackup(JSON.stringify({ app: 'level-up-typer', kind: 'backup', v: 1, exportedAt: '', profile: p }));
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.backup.profile.stars).toEqual({ off: false, rounds: [] });
    expect(res.backup.game.xp).toBe(0);
  });

  it('refuses other files', () => {
    expect(parseBackup('not json')).toEqual({ ok: false, reason: 'notJson' });
    expect(parseBackup('{"a":1}')).toEqual({ ok: false, reason: 'notBackup' });
    expect(parseBackup(JSON.stringify({ app: 'level-up-typer', kind: 'backup', v: 2 }))).toEqual({ ok: false, reason: 'newer' });
  });

  it('names the file by local date', () => {
    expect(backupFileName(new Date(2026, 0, 5))).toBe('level-up-typer-backup-2026-01-05.json');
  });
});
