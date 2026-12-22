import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { freezeClock, open, testStep } from './helpers';

async function oneTest(page: import('@playwright/test').Page, keys = 40) {
  await page.keyboard.press('t');
  for (let i = 0; i < keys; i++) await testStep(page, i);
  await page.clock.runFor(61_000);
  await expect(page.getByTestId('test-result')).toBeVisible();
  await page.keyboard.press('Enter');
}

test('backup: save a file, reset, load it back', async ({ page }) => {
  await open(page);
  await oneTest(page);
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByTestId('backup-last')).toContainText('No backup yet.');

  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('backup-save').click()]);
  expect(download.suggestedFilename()).toMatch(/^level-up-typer-backup-\d{4}-\d{2}-\d{2}\.json$/);
  const path = await download.path();
  const text = await readFile(path, 'utf8');
  expect(JSON.parse(text).profile.tests).toHaveLength(1);
  await expect(page.getByTestId('backup-last')).toContainText('Last backup:');

  // reset, then the test is gone
  await page.getByRole('button', { name: 'Reset progress' }).click();
  await page.getByRole('button', { name: 'Press again to reset' }).click();
  await page.getByRole('button', { name: 'Home' }).click();
  await expect(page.getByText(/Last test: \d+ wpm/)).toHaveCount(0);

  // a wrong file is refused
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByTestId('backup-file').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"a":1}') });
  await expect(page.getByTestId('backup-msg')).toHaveText('That file is not a Level Up Typer backup.');

  await page.getByTestId('backup-file').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(text) });
  await expect(page.getByTestId('backup-found')).toContainText('0 rounds and 1 test');
  await page.getByTestId('backup-replace').click();
  await expect(page.getByTestId('backup-msg')).toHaveText('Backup loaded.');
  await page.getByRole('button', { name: 'Home' }).click();
  await expect(page.getByText(/Last test: \d+ wpm/)).toBeVisible();

  // and it is stored, not only on screen
  await page.reload();
  await expect(page.getByText(/Last test: \d+ wpm/)).toBeVisible();
});

test('check-up: a test with stops between words gives that goal; Practice this, home, grown-ups', async ({ page }) => {
  await open(page);
  // Typing time must not depend on how fast the browser runs: on a slow one, real time leaking into
  // the clock ended the test before it had the 25 word joins a check-up needs.
  await freezeClock(page);
  await page.keyboard.press('t');
  for (let i = 0; i < 180; i++) {
    const expected = (await page.getByTestId('test').getAttribute('data-expected'))!;
    await page.keyboard.press(expected === ' ' ? 'Space' : expected);
    // a stop after each space, before the next word
    await page.clock.runFor(expected === ' ' ? 900 : 150);
  }
  await page.clock.runFor(61_000);
  const card = page.getByTestId('checkup');
  await expect(card).toBeVisible();
  await expect(page.getByTestId('checkup-outcome')).toHaveText('This is your starting point.');
  await expect(page.getByTestId('checkup-goal')).toHaveAttribute('data-area', 'seams');
  await expect(page.getByTestId('checkup-goal')).toContainText('Go into the next word without a stop');
  await expect(page.getByTestId('minute-bars').locator('.mrow')).toHaveCount(5);

  await page.getByTestId('practice-this').click();
  await expect(page.getByTestId('practice')).toBeVisible();
  await page.getByRole('button', { name: 'Home' }).click();
  await expect(page.getByTestId('home-goal')).toContainText('Practicing your goal: Go into the next word without a stop.');
  // Flow gets half the round when the goal is between words
  await expect(page.getByTestId('plan-text')).toContainText("Flow 4 min");

  await page.getByRole('button', { name: 'Grown-ups' }).click();
  await expect(page.getByTestId('grownups')).toBeVisible();
  await expect(page.getByTestId('gu-ledger').locator('tbody tr')).toHaveCount(4);
  await expect(page.getByTestId('gu-ledger').locator('tr[data-area="seams"]')).toContainText('goal');
  await expect(page.getByTestId('gu-goal')).toContainText('Go into the next word without a stop');
  await expect(page.getByTestId('gu-history').locator('tbody tr')).toHaveCount(1);
  await expect(page.getByTestId('gu-backup')).toContainText('No backup yet');
});
