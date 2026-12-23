import { test, expect } from '@playwright/test';
test.use({hasTouch:true});

test('flexible completion on all detail pages and daily caps persist on mobile and reload',async({page,request})=>{
 test.skip(!process.env.REVIEW_BROWSER_TEST,'Requires isolated synthetic review runner');
 for(const kind of ['vocabulary','kanji','grammar']){
  await page.goto(`/${kind}`);await page.locator('[data-item-link]').first().click();
  const button=page.getByRole('button',{name:'Mark as studied',exact:true});await button.focus();await page.keyboard.press('Enter');
  await expect(page.locator('.study-completion [role=status]')).toContainText('Studied · first recorded');
  const before=await page.locator('.study-completion [role=status]').innerText();
  await page.reload();await expect(page.locator('.study-completion [role=status]')).toHaveText(before);
  await page.setViewportSize({width:375,height:812});await button.tap();await expect(page.locator('.study-completion [role=status]')).toHaveText(before);
 }
 const denied=await request.post('/api/review',{headers:{Origin:'https://example.org'},data:{action:'studied',itemId:'00000000-0000-4000-8000-000000000001'}});expect(denied.status()).toBe(403);
 await page.goto('/');await page.getByText('Study pool & review settings',{exact:true}).click();await expect(page.getByText(/Studied today:/)).toBeVisible();
 await page.getByText('Daily review caps',{exact:true}).click();
 await page.getByLabel('Vocabulary per day',{exact:true}).fill('60');
 await page.getByRole('button',{name:'Save daily caps'}).click();await expect(page.getByText('Daily review caps saved.')).toBeVisible();
 await page.reload();await page.getByText('Study pool & review settings',{exact:true}).click();await page.getByText('Daily review caps',{exact:true}).click();
 await expect(page.getByLabel('Vocabulary per day',{exact:true})).toHaveValue('60');await expect(page.getByText(/Reviewed today:/)).toContainText('/60');
 await page.waitForLoadState('networkidle');await expect(page.getByRole('heading',{name:'Your studies, taking shape'})).toBeVisible();
 expect(await page.locator('body').evaluate(el=>el.scrollWidth<=window.innerWidth)).toBe(true);
 await page.screenshot({path:'.local/flexible-study-mobile.png',fullPage:true});
});

// The review browser runner uses an isolated, synthetic database. Never write learner events in the real library.
test('every question is on one page: ticks are instant, answers save in the background and misses return', async({page,request})=>{
 test.skip(!process.env.REVIEW_BROWSER_TEST, 'Requires isolated review browser runner');
 const denied=await request.post('/api/review',{headers:{Origin:'https://example.org'},data:{action:'start'}});
 expect(denied.status()).toBe(403);
 await page.goto('/review');
 await page.route('https://**/*',route=>route.abort());
 const started=page.waitForResponse(r=>r.url().endsWith('/api/review')&&r.request().method()==='POST');
 await page.getByRole('button',{name:'Start daily review',exact:true}).click();
 const sheet=await (await started).json();
 const questions=page.getByTestId('question');
 await expect(questions).toHaveCount(sheet.questions.length);expect(sheet.questions.length).toBeGreaterThan(3);
 await expect(page.locator('.sheet-mark')).toHaveCount(0);
 const pick=async(i:number,right:boolean)=>{
  const q=sheet.questions[i],id=right?q.correctChoiceId:q.recall.choices.find((c:{id:string})=>c.id!==q.correctChoiceId).id;
  await questions.nth(i).locator(`[data-choice-id="${id}"]`).click();await questions.nth(i).getByRole('button',{name:'Check'}).click();
 };
 // Hold every save: the result must appear without waiting for the server.
 let release=()=>{};const held=new Promise<void>(resolve=>{release=resolve;});
 await page.route('**/api/review',async route=>{if(route.request().method()==='POST')await held;await route.continue();});
 await questions.nth(0).locator('input').first().focus();await page.keyboard.press('1');
 await expect(questions.nth(0).locator('input').first()).toBeChecked();
 await pick(0,true);await expect(questions.nth(0).getByRole('img',{name:'Correct'})).toBeVisible();
 await pick(2,false);await expect(questions.nth(2).getByRole('img',{name:'Wrong'})).toBeVisible();
 await expect(questions.nth(2).locator('[data-result=correct]')).toHaveCount(1);
 await expect(page.getByText('Saving 2…')).toBeVisible();
 release();await expect(page.getByText('All saved')).toBeVisible();
 await page.screenshot({path:'.local/review-desktop.png'});
 await page.setViewportSize({width:375,height:812});
 expect(await page.locator('body').evaluate(el=>el.scrollWidth<=window.innerWidth)).toBe(true);
 await page.screenshot({path:'.local/review-mobile.png'});
 // Answered questions are gone after a reload and the missed one waits at the end.
 await page.reload();
 await expect(questions).toHaveCount(sheet.questions.length-1);
 await expect(questions.last().locator('.again-tag')).toHaveText('Again');
});

for(const correct of [true,false]){
 test(`kanji card flips to its answer after a ${correct?'correct':'wrong'} choice`,async({page})=>{
  const choices=[{id:'correct-choice',reading:'じゅつ',meaning:'mention'},{id:'wrong-choice',reading:'げき',meaning:'attack'}];
  const question={card:{id:'kanji-card',itemId:'kanji-item',objective:'kanji_meaning',stateVersion:0,role:'review',prompt:{text:'述',cue:'Choose the reading and meaning.'}},
   recall:{format:'kanji_meaning',fingerprint:'test',choices},correctChoiceId:'correct-choice',repairSuggested:false,meaning:'mention; state',
   study:{readings:{on:['ジュツ'],kun:['の.べる']},wordExamples:[{word:'述べる',reading:'のべる',meaning:'state'},{word:'記述',reading:'きじゅつ',meaning:'description'}]}};
  const sheet={sessionId:'kanji-review',status:'active',total:1,completed:0,deferred:0,optionGaps:0,elapsedActiveMs:0,timeBudgetMinutes:30,used:{},limits:{},questions:[question]};
  const saves:{answer:{choiceId:string}}[]=[];let failures=1;
  await page.route('**/api/review',async route=>{
   const data=route.request().postDataJSON();
   if(data?.action!=='answer')return route.fulfill({json:sheet});
   saves.push(data);
   if(failures-->0)return route.fulfill({status:500,json:{error:'down'}});
   return route.fulfill({json:{elapsedActiveMs:0}});
  });
  await page.goto('/review');
  const flashcard=page.getByTestId('kanji-flashcard');
  await expect(flashcard).toHaveCount(0);
  await page.getByText(correct?'mention':'attack',{exact:true}).click();
  await page.getByRole('button',{name:'Check'}).click();
  await expect(flashcard.getByRole('img',{name:correct?'Correct':'Wrong'})).toBeVisible();
  for(const text of ['mention; state','じゅつ','ジュツ','の.べる','述べる','のべる','記述','きじゅつ','description'])await expect(flashcard).toContainText(text);
  // A failed save keeps the answer and retries with the same event.
  await page.getByRole('button',{name:'Retry saving'}).click();
  await expect(page.getByText('All saved')).toBeVisible();
  expect(saves).toHaveLength(2);expect(saves[1]).toEqual(saves[0]);
  expect(saves[0].answer.choiceId).toBe(correct?'correct-choice':'wrong-choice');
  await expect(correct?page.getByText('This session is finished.',{exact:false}):page.getByRole('button',{name:'Practise 1 missed card'})).toBeVisible();
 });
}

test('daily dashboard, stored grammar comparisons and explicit selected-text lookup',async({page})=>{
 test.skip(!process.env.REVIEW_BROWSER_TEST,'Requires synthetic database');
 await page.route('https://**/*',route=>route.abort());
 await page.goto('/');
 await expect(page.getByRole('heading',{name:'Your studies, taking shape'})).toBeVisible();
 await page.getByText('Study pool & review settings',{exact:true}).click();
 await page.getByLabel('Default study block budget').fill('25');await page.getByRole('button',{name:'Save budget'}).click();
 await expect(page.getByText('Block budget saved. Activation allowances stay the same.')).toBeVisible();
 await page.reload();await page.getByText('Study pool & review settings',{exact:true}).click();await expect(page.getByLabel('Default study block budget')).toHaveValue('25');
 await expect(page.getByRole('heading',{name:/Your saved block is ready|Ready for today/})).toBeVisible();await page.waitForLoadState('networkidle');await page.screenshot({path:'.local/phase3-dashboard-desktop.png',fullPage:true});
 await page.setViewportSize({width:375,height:812});await page.screenshot({path:'.local/phase3-dashboard-mobile.png',fullPage:true});
 await page.locator('footer').scrollIntoViewIfNeeded();
 const clear=await page.evaluate(()=>document.querySelector('main')!.getBoundingClientRect().bottom<=document.querySelector('.dictionary-trigger')!.getBoundingClientRect().top);expect(clear).toBe(true);
 expect(await page.locator('body').evaluate(el=>el.scrollWidth<=window.innerWidth)).toBe(true);
 await page.goto('/grammar');await page.locator('[data-item-link]').first().click();
 await expect(page.getByRole('heading',{name:'Compare with…'})).toBeVisible();
 await expect(page.getByText('synthetic checked distinction')).toBeVisible();
 const links=page.locator('.comparison h3 a');const second=await links.nth(1).getAttribute('href');
 await page.goto(second!);await expect(page.getByText('synthetic checked distinction')).toBeVisible();
 await page.evaluate(()=>{const node=document.querySelector('h1')!;const range=document.createRange();range.selectNodeContents(node);const selection=window.getSelection()!;selection.removeAllRanges();selection.addRange(range);});
 await page.context().route('https://takoboto.jp/**',route=>route.fulfill({status:200,body:'Synthetic dictionary destination'}));
 const popupPromise=page.waitForEvent('popup');
 await page.getByRole('button',{name:'Dictionary',exact:true}).click();
 const popup=await popupPromise;await popup.waitForLoadState();
 expect(popup.url()).toBe('https://takoboto.jp/?q=%E3%80%9C%E3%82%82%E3%81%AE');
 expect(await popup.evaluate(()=>window.opener===null)).toBe(true);
 await popup.close();
 await expect(page.getByRole('dialog')).toHaveCount(0);
 await page.getByRole('button',{name:'Mark this item unfamiliar'}).click();await expect(page.getByText('Flagged for attention. Scheduling is unchanged.')).toBeVisible();
 await page.evaluate(()=>{window.getSelection()?.removeAllRanges();Object.defineProperty(navigator,'clipboard',{configurable:true,value:{readText:async()=>{throw new DOMException('Denied','NotAllowedError');}}});});
 await page.getByRole('button',{name:'Dictionary',exact:true}).click();
 await expect(page.getByLabel('Word or phrase')).toBeFocused();
 await page.getByLabel('Word or phrase').fill('辞書 & 試験');
 const fallbackPopup=page.waitForEvent('popup');await page.getByRole('button',{name:'Open Takoboto'}).click();
 const destination=await fallbackPopup;await destination.waitForLoadState();
 expect(destination.url()).toBe('https://takoboto.jp/?q=%E8%BE%9E%E6%9B%B8%20%26%20%E8%A9%A6%E9%A8%93');await destination.close();
 await page.setViewportSize({width:1280,height:800});
 await page.getByRole('button',{name:'Dictionary',exact:true}).click();
 await expect(page.getByLabel('Word or phrase')).toBeVisible();
 await page.keyboard.press('Escape');await expect(page.getByRole('button',{name:'Dictionary',exact:true})).toBeFocused();
});

// Runs last: it reviews a few synthetic words and must not disturb the session flows above.
// The review browser runner uses an isolated, synthetic database. Never write learner events in the real library.
test('match round: tap word then meaning, one deliberate miss adds a second, thin pools explain themselves', async({page})=>{
 test.skip(!process.env.REVIEW_BROWSER_TEST,'Requires isolated review browser runner');
 await page.route('https://**/*',route=>route.abort());
 await page.goto('/review');
 // Setup: give a few studied words a genuine Easy review so they are reviewed and not due today.
 const easy=await page.evaluate(async()=>{
  const call=async(body:unknown)=>(await fetch('/api/review',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})).json();
  const sheet=await call({action:'start'});let done=0;
  for(const q of sheet.questions.slice(0,8)){
   const saved=await call({action:'answer',sessionId:sheet.sessionId,cardId:q.card.id,stateVersion:q.card.stateVersion,clientEventId:crypto.randomUUID(),answer:{choiceId:q.correctChoiceId,choiceFingerprint:q.recall.fingerprint}});
   if(saved.rating===3)done++;
  }
  return done;
 });
 expect(easy).toBeGreaterThanOrEqual(3);
 await page.goto('/practice/match');
 const tiles=page.locator('.match-tile');
 await expect(tiles.first()).toBeVisible();
 const jp=page.locator('.match-tile[data-side="jp"]');
 const count=await jp.count();expect(count).toBeGreaterThanOrEqual(3);
 // Deliberate miss: a word with another word's meaning.
 const firstPair=await jp.nth(0).getAttribute('data-pair');
 await jp.nth(0).click();
 await page.locator(`.match-tile[data-side="en"]:not([data-pair="${firstPair}"])`).first().click();
 await expect(page.locator('.match-game .status')).toContainText('misses 1');
 for(let i=0;i<count;i++){
  const tile=page.locator('.match-tile[data-side="jp"]:not([disabled])').first();
  const pair=await tile.getAttribute('data-pair');
  await tile.click();await expect(tile).toHaveAttribute('aria-pressed','true');
  await page.locator(`.match-tile[data-side="en"][data-pair="${pair}"]`).click();
 }
 const result=page.locator('.match-game [role=status][aria-live=polite]');
 await expect(result).toContainText('Board cleared in');
 const time=Number((await result.innerText()).match(/in ([\d.]+) s/)![1]);
 expect(time).toBeGreaterThanOrEqual(1.0);
 await expect(page.getByRole('button',{name:'Play again'})).toBeVisible();
 await page.setViewportSize({width:375,height:812});
 expect(await page.locator('body').evaluate(el=>el.scrollWidth<=window.innerWidth)).toBe(true);
 await page.screenshot({path:'.local/match-mobile.png',fullPage:true});
 // Kanji draws from studied kanji: a board of at most 10 pairs, or an explanation when fewer than three exist.
 await page.getByRole('button',{name:'Kanji',exact:true}).click();
 const kanji=page.locator('.match-tile[data-side="jp"]');
 await expect(page.getByText('Mark at least three items studied first.',{exact:false}).or(kanji.first())).toBeVisible();
 expect(await kanji.count()).toBeLessThanOrEqual(10);
});
