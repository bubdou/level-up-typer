import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { open, testStep } from './helpers';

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
