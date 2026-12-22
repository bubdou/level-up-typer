import { expect, test } from '@playwright/test';
import { freezeClock, open, practiceState, typeChunk } from './helpers';

const CARDS = ['the dog', 'in the', 'red ball', 'it is'];

/** A profile with four two-word cards waiting and a pace of 150 ms per key, loaded as a backup. */
function backup() {
  const joins = Object.fromEntries(CARDS.map((k, i) => [k, { stops: 1, smooth: 0, lastMs: 1300, at: i + 1, smoothRounds: [], joined: false }]));
  const profile = {
    version: 1,
    createdAt: '2026-12-01T10:00:00.000Z',
    baseline: { start: Array(20).fill(300), perKey: Array(20).fill(150) },
    seenBasics: true,
    joins,
  };
  return Buffer.from(JSON.stringify({ app: 'level-up-typer', kind: 'backup', v: 1, exportedAt: '2026-12-01T10:00:00.000Z', profile }));
}

test('join words: two-word cards between Chunks and Flow, ⚡ for a smooth join, listed for grown-ups', async ({ page }) => {
  await open(page, '?minutes=2');
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByTestId('backup-file').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: backup() });
  await page.getByTestId('backup-replace').click();
  await expect(page.getByTestId('backup-msg')).toHaveText('Backup loaded.');
  await page.getByRole('button', { name: 'Home' }).click();
  await expect(page.getByTestId('plan-text')).toContainText('Join words');

  await page.getByRole('button', { name: 'Grown-ups' }).click();
  await expect(page.getByTestId('gu-joins')).toContainText('the dog');
  await page.getByRole('button', { name: 'Home' }).click();

  await freezeClock(page);
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('practice')).toBeVisible();
  // Through Chunks quickly: long gaps (under the 10 s "away" limit) use up its typing time.
  for (let i = 0; i < 80; i++) {
    const st = (await practiceState(page))!;
    if (st.mode === 'joins' && !st.interstitial) break;
    if (st.interstitial) {
      await page.clock.runFor(1100);
      continue;
    }
    await page.keyboard.press(st.expected === ' ' ? 'Space' : st.expected);
    await page.clock.runFor(9000);
  }
  await expect(page.getByTestId('practice')).toHaveAttribute('data-mode', 'joins');
  await expect(page.getByText('Two words, one go. Keep going through the space.')).toBeVisible();
  const text = await typeChunk(page, { gap: 120 });
  expect(CARDS).toContain(text);
  await expect(page.getByTestId('zap')).toHaveCount(1);
  expect(CARDS).toContain(await page.getByTestId('current').getAttribute('data-text'));
});
