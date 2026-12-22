import type { Profile } from '../engine';
import type { GameState } from '../game';
import { migrateGame, newGameState } from '../game';
import { migrateProfile } from './store';

/**
 * A backup is one JSON file with both documents. It moves progress to another browser or
 * brings it back after the browser cleared its data.
 */
export interface BackupFile {
  app: 'level-up-typer';
  kind: 'backup';
  v: 1;
  exportedAt: string;
  profile: Profile;
  game: GameState;
}

export function makeBackup(profile: Profile, game: GameState, now = new Date()): BackupFile {
  return {
    app: 'level-up-typer',
    kind: 'backup',
    v: 1,
    exportedAt: now.toISOString(),
    profile: JSON.parse(JSON.stringify(profile)) as Profile,
    game: JSON.parse(JSON.stringify(game)) as GameState,
  };
}

export const backupFileName = (now = new Date()): string => {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `level-up-typer-backup-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.json`;
};

export interface ParsedBackup {
  profile: Profile;
  game: GameState;
  exportedAt: string;
  rounds: number;
  tests: number;
}

export type ParseResult = { ok: true; backup: ParsedBackup } | { ok: false; reason: 'notJson' | 'notBackup' | 'newer' };

/** Reads a backup file's text. Older files are brought up to date the same way stored data is. */
export function parseBackup(text: string): ParseResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, reason: 'notJson' };
  }
  if (!raw || typeof raw !== 'object') return { ok: false, reason: 'notBackup' };
  const b = raw as Partial<BackupFile>;
  if (b.app !== 'level-up-typer' || b.kind !== 'backup') return { ok: false, reason: 'notBackup' };
  if (typeof b.v !== 'number' || b.v > 1) return { ok: false, reason: 'newer' };
  const pr = b.profile as Partial<Profile> | undefined;
  if (!pr || typeof pr !== 'object' || pr.version !== 1) return { ok: false, reason: pr && typeof pr === 'object' && (pr.version ?? 0) > 1 ? 'newer' : 'notBackup' };
  const profile = migrateProfile(pr);
  // A backup from before the game layer still loads; the game then starts fresh.
  const game = migrateGame(b.game) ?? newGameState();
  return {
    ok: true,
    backup: {
      profile,
      game,
      exportedAt: typeof b.exportedAt === 'string' ? b.exportedAt : '',
      rounds: profile.rounds.length,
      tests: profile.tests.length,
    },
  };
}

/** Starts a download of the backup in the browser (Chrome and Safari both honour `download`). */
export function downloadBackup(file: BackupFile): void {
  const blob = new Blob([JSON.stringify(file)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = backupFileName(new Date(file.exportedAt));
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const LAST_KEY = 'level-up-typer:last-backup';

export function lastBackupAt(): string | null {
  try {
    return localStorage.getItem(LAST_KEY);
  } catch {
    return null;
  }
}

export function markBackedUp(at: string): void {
  try {
    localStorage.setItem(LAST_KEY, at);
  } catch {
    // ignore
  }
}
