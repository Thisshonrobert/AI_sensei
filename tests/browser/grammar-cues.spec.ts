import { test, expect } from '@playwright/test';

test('Tamil grammar cues distinguish patterns, respect recall and wrap on mobile', async ({page}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({width:375, height:812});
  await page.goto('/grammar?query=' + encodeURIComponent('限り'));
  const cues = page.locator('[data-item-link] [lang="ta"]');
  await expect(cues.first()).toBeVisible();
  const labels = await cues.allTextContents();
  expect(labels.length).toBeGreaterThanOrEqual(3);
  expect(new Set(labels).size).toBe(labels.length);
  await page.getByRole('button',{name:'Active recall'}).click();
  await expect(cues.first()).toBeHidden();
  await page.locator('[data-item-link]').first().click();
  await expect(page.locator('[data-tamil-cue]')).toHaveCount(0);
  await page.getByRole('button',{name:'Reveal answer', exact:true}).click();
  const cue = page.locator('[data-tamil-cue]');
  await expect(cue).toHaveCount(1);
  await expect(cue).toHaveText(labels[0]);
  await expect(page.locator('[data-tamil-explanation] .grammar-example')).toBeVisible();
  const examples = page.locator('[data-content-id] .grammar-example');
  await expect(examples.first()).toBeVisible();
  await expect(page.locator('.tamil-example mark')).toBeVisible();
  await expect(page.locator('[data-content-id] .grammar-example mark').first()).toBeVisible();
  await expect(page.locator('.reading mark')).toHaveCount(0);
  expect(await examples.evaluateAll(nodes => nodes.length >= 2 && nodes.every(n=>n.textContent?.includes(' ')))).toBe(true);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
