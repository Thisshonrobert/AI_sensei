import { expect, test } from '@playwright/test';
import { comparisonRounds, libraryRounds } from '../../src/lib/contrast';

test('practice blanks only one literal occurrence and preserves approved feedback', () => {
  const examples = ['前あ後', '前ああ後', '前いあ後', '前後'].map(japanese => ({japanese, translation: ''}));
  const rounds = libraryRounds(['あ', 'い'], [
    {form:'あ', guidance:'first', examples}, {form:'い', guidance:'second', examples:[]}
  ]);
  expect(rounds.map(round => round.sentence)).toEqual(['前＿＿＿後']);
  expect(rounds[0].guidance?.['い']).toBe('second');
  const patterns = ['〜あ', '～い'].map((pattern, i) => ({
    pattern, itemId:String(i), example:{ ...examples[i], id:String(i), origin:'book', reading:'', sources:[] }
  }));
  const comparison = comparisonRounds([{id:'pair', origin:'book', difference:'contrast', sources:[], patterns}]);
  expect(comparison).toHaveLength(1);
  expect(comparison[0].difference).toBe('contrast');
});

test('recall hides each row independently and resets on navigation', async ({page}) => {
  await page.goto('/grammar');
  await page.getByRole('button',{name:'Active recall'}).click();
  const rows = page.locator('.recall-row');
  await expect(rows.first().locator('.entry-link > span:last-child')).toBeHidden();
  await rows.first().getByRole('button').click();
  await expect(rows.first().locator('.entry-link > span:last-child')).toBeVisible();
  await expect(rows.nth(1).locator('.entry-link > span:last-child')).toBeHidden();
  await rows.first().getByRole('link').click();
  await page.getByRole('button',{name:'Reveal answer',exact:true}).click();
  await expect(page.locator('.facts')).toBeVisible();
  await page.getByRole('link',{name:'Next entry'}).click();
  await expect(page.getByRole('button',{name:'Reveal answer',exact:true})).toBeVisible();
  await expect(page.locator('.facts')).toBeHidden();
  await page.getByRole('button',{name:'Active recall'}).click();
  await page.getByRole('button',{name:'Set as signature sentence'}).last().click();
  await expect(page.locator('.signature-example')).toHaveCount(1);
  await page.reload();
  await page.getByRole('button',{name:/Signature sentence · Remove/}).click();
  await expect(page.locator('.signature-example')).toHaveCount(0);
});

test('practice reveals feedback only after a choice and sends no review actions', async ({page}) => {
  let writes = 0;
  page.on('request', request => { if (request.url().includes('/api/review')) writes++; });
  await page.setViewportSize({width:375,height:740});
  await page.goto('/grammar/contrast');
  const dialog = page.getByRole('dialog');
  await page.getByRole('button',{name:/Practise similar patterns/}).first().click();
  await expect(dialog.getByRole('status')).toBeEmpty();
  await dialog.locator('.contrast-options button').first().click();
  await expect(dialog.getByText(/General guidance/)).toBeVisible();
  await dialog.getByRole('button',{name:'Close'}).click();
  await page.getByRole('button',{name:/Practise 限/}).click();
  for (let i=0; i<4; i++) {
    await expect(dialog.getByRole('status')).toBeEmpty();
    await dialog.locator('.contrast-options button').first().click();
    await expect(dialog.getByRole('status')).toContainText('Suggested form');
    await dialog.getByRole('button',{name:i===3?'Finish practice':'Next question'}).click();
  }
  await expect(dialog).toBeHidden();
  expect(writes).toBe(0);
});
