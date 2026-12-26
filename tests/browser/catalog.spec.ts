import { test, expect } from '@playwright/test';

test('reference navigation, item provenance, source return, keyboard and mobile wrapping', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'A little Japanese, every day.' })).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
  for (const kind of ['Vocabulary', 'Kanji', 'Grammar']) {
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: kind, exact: true }).click();
    await expect(page.getByRole('heading', { name: kind, exact: true })).toBeVisible();
    const item = page.locator('[data-item-link]').first();
    await expect(item).toBeVisible();
    await item.click();
    await expect(page).toHaveURL(new RegExp(`/${kind.toLowerCase()}/[0-9a-f-]+$`));
    const firstUrl=page.url();
    const navigation=page.getByRole('navigation',{name:'Entry navigation'});
    await expect(navigation.getByRole('button',{name:'Previous entry',exact:true})).toBeDisabled();
    const next=navigation.getByRole('link',{name:'Next entry',exact:true});
    const nextHref=await next.getAttribute('href');
    await next.focus();await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new URL(nextHref!,firstUrl).href);
    await page.reload();
    await page.getByRole('navigation',{name:'Entry navigation'}).getByRole('link',{name:'Previous entry',exact:true}).click();
    await expect(page).toHaveURL(firstUrl);
    await page.setViewportSize({width:375,height:812});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await page.screenshot({path:`.local/detail-${kind.toLowerCase()}-mobile.png`,fullPage:true});
    await page.setViewportSize({width:1280,height:800});
    await expect(page.locator('summary').filter({hasText:/evidence/i})).toHaveCount(0);
    await expect(page.locator('main a[href^="/sources"]')).toHaveCount(0);
  }
  // Provenance remains available on dedicated source pages.
  await page.goto('/sources');
  await page.locator('.source-list h2 a').first().click();
  await expect(page.getByRole('heading', {name:'Source records'})).toBeVisible();
  const record=page.locator('.source-record > .citations .inline-evidence').first();
  await record.locator('summary').click();
  const citation=record.locator('[data-source-link]');
  const citationUrl=await citation.getAttribute('href');
  await citation.click();
  await expect(page).toHaveURL(new URL(citationUrl!,page.url()).href);
  expect(new URL(page.url()).searchParams.get('record')).toBe(new URL(citationUrl!,page.url()).searchParams.get('record'));
  await expect(page.locator('.source-record')).toHaveCount(1);
  await page.reload();await expect(page.locator('.source-record')).toHaveCount(1);
  await page.setViewportSize({width:375,height:812});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.setViewportSize({width:1280,height:800});
  await page.goto('/grammar?query=__no_such_pattern__');
  await expect(page.getByText('No matching entries.')).toBeVisible();
  await page.goto('/grammar?query=one&query=two');
  await expect(page.getByRole('heading', { name: 'Grammar', exact: true })).toBeVisible();
  await page.goto('/vocabulary/not-a-uuid');
  await expect(page.getByRole('heading', { name: 'Entry not found' })).toBeVisible();
  const response = await page.request.get('/private-data/imports/review-20261005/grammar-dry-run.json');
  expect(response.status()).toBe(404);
});

test('accepted supplemental meanings and name readings visibly identify AI assistance', async ({page}) => {
  test.setTimeout(120_000);
  for (const kind of ['kanji','grammar']) {
    await page.goto(`/${kind}`);
    const links=await page.locator('[data-item-link]').evaluateAll(elements=>elements.map(element=>element.getAttribute('href')!));
    let found=false;
    for (const href of links) {
      await page.goto(href);
      if (await page.locator('[data-ai-addition]').count()) {
        await expect(page.locator('[data-ai-addition]').first()).toHaveText('Added by AI');
        await expect(page.locator('[data-content-id] [data-ai-limitations]')).toHaveCount(0);
        found=true;break;
      }
    }
    expect(found).toBeTruthy();
  }
});

test('first-page grammar explanations retain their stored origin labels', async ({page}) => {
  await page.goto('/grammar');
  expect(await page.locator('[data-item-link]').count()).toBeGreaterThan(0);
  const links = await page.locator('[data-item-link]').evaluateAll(elements => elements.map(element => element.getAttribute('href')!));
  for (const href of links) {
    await page.goto(href);
    const explanation = page.locator('.facts .fact').filter({has:page.locator('dt').getByText('English explanation',{exact:true})});
    await expect(explanation).toBeVisible();
    await expect(explanation.getByText('English explanation', {exact:true})).toBeVisible();
    await expect(explanation.locator('dd')).not.toBeEmpty();
    if (await explanation.locator('[data-explanation-text]').count()) {
      await expect(explanation.locator('.badge')).toHaveText(/^(Generated|User|Book)$/);
      await expect(explanation.locator('[data-explanation-text]')).toBeVisible();
      expect((await explanation.locator('[data-explanation-text]').textContent())!.trim().length).toBeGreaterThan(0);
    }
    await expect(page.getByText('Book English explanation', {exact:true})).toHaveCount(0);
  }
});

test('first-page kanji prefer WaniKani references and show unique approved words without evidence', async ({page}) => {
  test.setTimeout(300_000);
  await page.goto('/kanji');
  expect(await page.locator('[data-item-link]').count()).toBeGreaterThan(0);
  const links = await page.locator('[data-item-link]').evaluateAll(elements => elements.map(element => element.getAttribute('href')!));
  for (const href of links) {
    await page.goto(href);
    const official = page.getByRole('region', {name:'WaniKani mnemonics'});
    if (await official.count()) {
      await expect(official.getByRole('link', {name:'Read the original on WaniKani'})).toHaveAttribute('href', /^https:\/\/www\.wanikani\.com\/kanji\//);
      await expect(page.locator('[data-wanikani-reference] .mnemonic')).toHaveCount(0);
    }
    const primary = page.locator('[data-meaning-source="wanikani"]');
    if (await primary.count()) await expect(primary.getByText('Primary meaning', {exact:true})).toBeVisible();
    const words=page.locator('.content-block:not(.draft)').filter({has:page.locator(':scope > .sentence')});
    const written=await words.locator(':scope > .sentence').allTextContents();
    expect(new Set(written).size).toBe(written.length);
    for(const word of await words.all()) await expect(word.locator(':scope > .reading')).not.toBeEmpty();
    await expect(words.getByText('Meaning evidence',{exact:true})).toHaveCount(0);
    await expect(words.getByText('Sources & evidence',{exact:true})).toHaveCount(0);
  }
});

test('vocabulary separates context words and keeps their navigation scoped',async({page})=>{
  await page.goto('/vocabulary');
  await expect(page.locator('.catalog-actions strong')).toHaveText('Core vocabulary');
  await page.getByRole('link',{name:'Kanji context words'}).click();
  await expect(page.locator('.catalog-actions strong')).toHaveText('Kanji context words');
  await expect(page.getByRole('link',{name:'Browse flashcards'})).toHaveAttribute('href',/list=context/);
  await expect(page.locator('form.search input[name=list]')).toHaveValue('context');
});
