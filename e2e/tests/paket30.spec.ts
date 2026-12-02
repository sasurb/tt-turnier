import { expect, test, type Locator, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { reiterOeffnen } from './hilfen';

/**
 * 0.30: Vorlage „2er-Teams in Klassen“ im Konkurrenz-Formular und Zweier-System mit vertauschten Einzeln.
 */

async function bild(page: Page, name: string, bereich?: Locator) {
  const ordner = `bilder/${test.info().project.name}`;
  mkdirSync(ordner, { recursive: true });
  if (bereich) await bereich.screenshot({ path: `${ordner}/30-${name}.png` });
  else await page.screenshot({ path: `${ordner}/30-${name}.png`, fullPage: true });
}

test('0.30: Vorlage stellt 2er-Teams in Klassen ein (Best of 3, Platzierungsgruppen mit Best of 5, vertauschte Einzel)', async ({ page }) => {
  const fehler: string[] = [];
  page.on('pageerror', (e) => fehler.push(e.message));
  await page.route(/api\/index\.php/, (r) => r.abort());
  await page.goto('./');
  await page.getByTestId('neues-turnier').click();
  await page.getByLabel('Name des Turniers').fill('Teamcup');
  await page.getByLabel(/^Dein Name/).fill('Sascha');
  await page.getByRole('button', { name: 'Turnier anlegen' }).click();
  await reiterOeffnen(page, 'Konkurrenzen');

  await page.getByRole('radio', { name: 'Mannschaft', exact: true }).check();
  const vorlage = page.getByTestId('team-vorlage');
  await expect(vorlage).toBeVisible();
  await vorlage.getByTestId('team-vorlage-vertauscht').check();
  await vorlage.getByTestId('team-vorlage-anwenden').click();
  await expect(vorlage.getByTestId('team-vorlage-ok')).toBeVisible();

  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('2er-Teams');
  await expect(page.getByLabel('Spielsystem der Mannschaften')).toHaveValue('zweier_vertauscht');
  await expect(page.getByTestId('aufsteiger')).toHaveValue('2');
  await expect(page.getByTestId('endrunde-bestof')).toHaveValue('5');
  await expect(page.getByTestId('endrunde-system')).toHaveValue('');
  await expect(page.getByTestId('staerke-min')).toHaveValue('2');
  await expect(page.getByRole('radio', { name: /Gruppen \+ Platzierungsgruppen/ })).toBeChecked();
  await bild(page, 'vorlage', page.getByTestId('mannschaft-system'));

  // Waagerechter Scrollbalken
  const breit = await page.evaluate(() => document.scrollingElement!.scrollWidth - document.scrollingElement!.clientWidth);
  expect(breit).toBeLessThanOrEqual(1);

  await page.getByRole('button', { name: 'Konkurrenz anlegen' }).click();
  const konk = page.getByTestId('konkurrenz').filter({ hasText: '2er-Teams' });
  await expect(konk).toBeVisible();
  expect(fehler).toEqual([]);
});
