// Clicks through the whole sign-up on a phone-sized screen, on the demo API.
// CHROME=/path/to/chrome node tests/browser.mjs [screenshot folder]   (needs playwright-core). The camera is a drawn face.
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
const root = new URL('..', import.meta.url).pathname;
const shots = process.argv[2];
const types = { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', woff2: 'font/woff2', mjs: 'text/javascript', wasm: 'application/wasm' };
const server = createServer((req, res) => {
  let f = req.url.split('?')[0]; if (f === '/') f = '/index.html';
  if (f === '/js/api.js') f = '/tests/demo-api.js';
  if (!existsSync(root + f)) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': types[f.split('.').pop()] ?? 'text/plain' }).end(readFileSync(root + f));
}).listen(0);
const base = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 375, height: 740 }, deviceScaleFactor: 2 });
page.setDefaultTimeout(5000);
const problems = [];
page.on('pageerror', (e) => problems.push(e.message));
page.on('console', (m) => m.type() === 'error' && !m.text().startsWith('INFO:') && problems.push(m.text()));
const h1 = (t) => page.getByRole('heading', { level: 1, name: t }).waitFor();
const next = (t) => page.getByRole('button', { name: t, exact: true }).click();
const shot = async (n) => {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${n}: page scrolls sideways`);
  if (shots) await page.screenshot({ path: `${shots}/${n}.png` });
};

try {
  // With the date filled in, the date and the button both fit on the first phone screen.
  await page.route('**/js/config.js', async (r) => {
    const body = readFileSync(root + '/js/config.js', 'utf8');
    await r.fulfill({ contentType: 'text/javascript', body: body + "\nDOD_CONFIG.nightDate = '14 February 2027'; DOD_CONFIG.nightHours = '17:00 to 21:00';" });
  });
  await page.goto(base); await page.evaluate(() => document.fonts.ready); await page.getByText('Starts 17:00').waitFor(); await shot('0-landing-date');
  for (const x of ['.when', '.hero .primary']) assert.ok(await page.locator(x).evaluate((e) => e.getBoundingClientRect().bottom <= innerHeight), `${x} is below the fold`);
  await page.unroute('**/js/config.js'); await page.goto('about:blank');
  await page.goto(base); await h1('Date or Die'); await page.evaluate(() => document.fonts.ready); await shot('1-landing');
  assert.equal(await page.locator('.landing details').count(), 5); assert.equal(await page.locator('.landing details[open]').count(), 0, 'sections start closed');
  await page.getByRole('heading', { name: 'Tickets' }).click(); await page.getByText('Signing up doesn’t hold the early price.').waitFor();
  await page.locator('summary').last().press('Enter');
  await page.getByRole('link', { name: 'participation guidelines' }).waitFor(); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'open sections fit the phone');
  await page.goto(base + '#me'); await h1('Log in'); // not logged in
  await next('Log in'); await page.getByText('Enter your email address.').waitFor();
  await page.goto(base); await page.getByRole('link', { name: 'Sign up' }).first().click(); await h1('Sign up');
  await next('Send me a code'); await page.getByText('Enter your email address.').waitFor();
  await page.getByLabel('Email').fill('a@example.com'); await next('Send me a code');
  await h1('Check your email'); await page.getByLabel('Code').fill('123456'); await next('Continue');
  await h1('Choose a password'); await page.getByLabel('Password', { exact: true }).fill('short'); await next('Save password');
  await page.getByText('Use at least 8 characters.').waitFor(); await shot('1b-password');
  await page.getByLabel('Password', { exact: true }).fill('a long enough one'); await next('Save password');

  await h1('Before we start');
  const boxes = page.getByRole('checkbox');
  for (let i = 0; i < 3; i++) assert.equal(await boxes.nth(i).isChecked(), false, 'consent starts unticked');
  await boxes.nth(0).check(); await next('Continue'); await page.getByText('The first two boxes are needed').waitFor();
  await shot('2-consent'); await boxes.nth(1).check(); await next('Continue');

  await h1('About you');
  await page.getByLabel('First name').fill('Sam'); await page.getByLabel('Your age').fill('17');
  await next('Continue'); await page.getByText('Date or Die is 18+.').waitFor();
  await page.getByLabel('Your age').fill('31'); await page.getByRole('radio', { name: 'Non-binary, assigned female at birth' }).check({ force: true });
  await page.getByRole('checkbox', { name: 'Trans woman' }).check({ force: true }); await page.getByRole('checkbox', { name: 'Non-binary, assigned female at birth' }).check({ force: true });
  await page.getByLabel('Min').fill('40'); await page.getByLabel('Max').fill('28');
  await next('Continue'); await page.getByText('lowest first').waitFor();
  await page.getByLabel('Min').fill('18'); await page.getByLabel('Max').fill('38');
  await page.evaluate(() => scrollTo(0, 0)); await shot('3-about'); await next('Continue');

  await h1('Take a selfie'); await next('Continue'); await page.getByText('Take a selfie to continue.').waitFor();
  await page.addScriptTag({ url: '/tests/drawn-face.js' }); // a cartoon in front of the camera, read by the real face check
  assert.equal(await page.locator('input[type=file]').count(), 0, 'no uploads');
  const camera = (look) => page.evaluate((l) => window.drawFace(l), look);
  const says = (t) => page.getByText(t).waitFor({ timeout: 12000 });
  const noSelfie = async (why) => { await page.waitForTimeout(1200); assert.equal(await page.getByAltText('Your selfie').isVisible(), false, why); };
  await camera({ blocked: true }); await next('Open camera'); await says('We can’t see a face.');
  await noSelfie('a blocked camera never gives a selfie'); await shot('3a-blocked');
  await next('Continue'); await page.getByText('No selfie yet.').waitFor();
  await camera({ size: 0.25 }); await says('Come a little closer'); await camera({ two: true }); await says('more than one face');
  for (const [look, words] of [[{ size: 0.6, side: 180 }, 'to the middle'], [{ blur: 9 }, 'is blurry'], [{ light: 0.2 }, 'Too dark'], [{ light: 2.2 }, 'Too bright']]) {
    await camera({}); await says('Now blink.');
    await camera(look); await says(words); if (words === 'is blurry') await shot('3e-blurry');
    await camera({ ...look, mouth: 2 }); await page.waitForTimeout(500); await camera(look); await noSelfie(`an unclear picture never becomes the selfie: ${words}`);
    await camera({ blocked: true }); await says('We can’t see a face.'); // start over
  }
  await camera({}); await says('Now blink.'); await noSelfie('a still face never gives a selfie'); await shot('3c-blink');
  await camera({ eyes: 0 }); await noSelfie('closed eyes are not the selfie');
  await camera({}); await page.getByAltText('Your selfie').waitFor({ timeout: 30000 });
  await next('Retake selfie'); await says('Now blink.'); await camera({ mouth: 2 }); await page.waitForTimeout(600); await camera({});
  await says('Happy with this one?');
  assert.equal(await page.locator('video').isVisible(), false); await shot('3b-selfie'); await next('Continue');

  await h1('Photos on the night'); assert.equal(await page.locator('input:checked').count(), 0, 'no answer is picked for you');
  await next('Continue'); await page.getByText('Pick yes or no.').waitFor(); await shot('3d-photos');
  await page.getByRole('radio', { name: /^No,/ }).check({ force: true }); await next('Continue');

  const questions = await page.evaluate(() => window.DOD_QUESTIONS);
  assert.equal(questions.length, 13);
  assert.deepEqual(questions.filter((q) => q.dealbreakers).map((q) => q.id), ['smoking', 'drugs', 'nightlife']);
  for (const [i, q] of questions.entries()) {
    await h1(q.text);
    const options = Object.values(q.options);
    if (i === 0) { await next('Next'); await page.getByText('Pick one answer.').waitFor(); }
    await page.getByRole('radio', { name: options[0], exact: true }).check({ force: true });
    const boxes = page.locator('.dealbreakers input');
    const picked = () => boxes.evaluateAll((all) => all.map((b) => b.checked));
    assert.equal(await boxes.count(), q.dealbreakers ? options.length : 0, q.id);
    if (q.dealbreakers) {
      assert.ok(!(await picked()).includes(true), 'nothing picked at first');
      await boxes.nth(1).check({ force: true }); await boxes.nth(0).check({ force: true }); // own answer allowed
      if (q.id === 'nightlife') { // picking everything frees the first pick, here option 2
        for (let n = 2; n < options.length; n++) await boxes.nth(n).click({ force: true });
        assert.deepEqual(await picked(), options.map((_, n) => n !== 1));
        for (let n = 2; n < options.length; n++) await boxes.nth(n).uncheck({ force: true });
        await page.getByRole('radio', { name: options[1], exact: true }).check({ force: true }); // changing the answer keeps dealbreakers
        assert.deepEqual(await picked(), options.map((_, n) => n === 0));
      }
      if (q.id === 'nightlife') await shot('4-question');
    }
    await next('Next');
  }
  await h1('Your answers'); await shot('5-review');
  await page.getByRole('link', { name: /^Kids/ }).click(); await page.getByRole('radio', { name: 'No', exact: true }).check({ force: true }); await next('Save');
  await h1('Your answers'); await next('Finish sign-up');
  await h1('Hello, Sam'); await page.getByText('€25', { exact: true }).waitFor(); await shot('6-account');
  await page.getByRole('link', { name: 'Photos of me: no. Change' }).click(); await page.getByRole('radio', { name: /^Yes,/ }).check({ force: true }); await next('Save');
  await page.getByRole('link', { name: 'Photos of me: yes. Change' }).waitFor();
  await next('Log out'); await page.getByRole('link', { name: 'Log in' }).click(); await h1('Log in');
  await page.getByLabel('Email').fill('a@example.com'); await page.getByLabel('Password', { exact: true }).fill('wrong'); await next('Log in');
  await page.getByText('Wrong email or password.').waitFor(); await shot('6b-login');
  await page.getByRole('link', { name: /^Forgot your password/ }).click(); await h1('Set a new password'); await next('Send me a code');
  await page.getByLabel('Code').fill('123456'); await next('Continue');
  await page.getByLabel('Password', { exact: true }).fill('another long one'); await next('Save password'); await h1('Hello, Sam');
  await next('Log out'); await page.getByRole('link', { name: 'Log in' }).click();
  await page.getByLabel('Password', { exact: true }).fill('another long one'); await next('Log in'); await h1('Hello, Sam');
  await page.getByRole('link', { name: 'Withdraw matching consent' }).click(); await next('Withdraw and erase');
  await h1('Hello, Sam'); assert.equal(await page.getByText('€25').count(), 0);
  await page.goto(base + '#consent'); // consent is asked afresh
  assert.equal(await page.getByRole('checkbox').nth(1).isChecked(), false, 'withdrawn consent starts unticked');
  await page.goto(base + '#me'); await h1('Hello, Sam');
  await page.getByRole('link', { name: 'Delete my account' }).click(); await next('Delete everything'); await h1('You’re gone');
  await page.goto(base + '#me'); await h1('Log in');

  await page.addInitScript(() => { window.DEMO_GUESTS = [
    { user_id: '1', ticket_id: 't1', email: 'a@example.com', first_name: '=Sam', age: 31, gender: 'trans_woman', open_to: ['cis_man', 'nb_afab'], age_min: 28, age_max: 38, price_cents: null, status: 'reserved' },
    { user_id: '3', ticket_id: 't3', email: 'banned@example.com', first_name: 'Max', age: 40, gender: 'cis_man', open_to: ['cis_woman'], age_min: 28, age_max: 48, price_cents: 2500, status: 'paid', news_opt_in_at: '2027-01-06T10:00:00Z', banned: true },
    { user_id: '4', ticket_id: 't4', email: 'd@example.com', first_name: '<b>Kim', age: 29, gender: 'cis_woman', open_to: ['cis_man'], age_min: 28, age_max: 48, price_cents: 2500, status: 'paid' },
    { user_id: '2', email: 'b@example.com', open_to: [], news_opt_in_at: '2027-01-06T10:00:00Z' }];
    window.DEMO_MATCHES = [{ user_id: '3', number: 12, checked_in: true, state: 'paired', partner: '4', matches: [{ user_id: '4', score: 800, wide: false, taken: true }, { user_id: '1', score: 300, wide: true, taken: false }] },
      { user_id: '4', number: 2, checked_in: true, state: 'paired', partner: '3', matches: [{ user_id: '3', score: 800, wide: false, taken: true }] },
      { user_id: '1', number: null, checked_in: false, state: 'not_in', partner: null, matches: [] }]; });
  await page.goto(base + 'organiser.html'); await page.getByText('3 signed up, 2 paid, 1 not finished.').waitFor();
  await next('Mark paid'); await page.getByText('3 signed up, 3 paid').waitFor(); assert.equal(await page.getByText('Paid €25').count(), 3);
  const csv = async (n) => { const [d] = await Promise.all([page.waitForEvent('download'), page.locator('.list button').nth(n).click()]); return readFileSync(await d.path(), 'utf8').replace('\ufeff', ''); };
  assert.equal(await csv(0), '"Email","First name","Said yes on"\r\n"b@example.com","","2027-01-06"', 'news list: only who ticked it, nobody banned');
  assert.equal(await csv(2), '"Email","First name"\r\n"a@example.com","\'=Sam"\r\n"d@example.com","<b>Kim"', 'ticket holders');
  assert.ok(await page.locator('.list button').nth(1).isDisabled(), 'an empty list has nothing to export'); await shot('7-organiser');
  await page.getByText('Number 12. Found each other, waiting for the bell: 2 <b>Kim').waitFor(); await page.getByText('Matches: 2 <b>Kim, =Sam (wider)').waitFor();
  await page.getByLabel('Find a name or number').fill('2'); assert.equal(await page.locator('.matches:visible').count(), 1, 'number 2 is not number 12');
  const [copy] = await Promise.all([page.waitForEvent('download'), next('Save a copy of all matches')]);
  const paper = readFileSync(await copy.path(), 'utf8');
  assert.ok(paper.includes('&lt;b&gt;Kim') && !paper.includes('<b>') && !paper.includes('@example.com') && !/<script|src=|href=/.test(paper), 'the copy is plain, safe and without emails');
  if (shots) writeFileSync(shots + '/matches-copy.html', paper);

  await page.goto(base + 'checkin.html'); await h1('Door staff only');
  await page.addInitScript(() => {
    const face = (hue) => URL.createObjectURL(new Blob([`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 90 112"><rect width="90" height="112" fill="hsl(${hue} 25% 30%)"/><circle cx="45" cy="45" r="20" fill="hsl(${hue} 30% 70%)"/><ellipse cx="45" cy="108" rx="36" ry="34" fill="hsl(${hue} 30% 70%)"/></svg>`], { type: 'image/svg+xml' }));
    const org = !location.search.includes('door');
    const guest = (id, first_name, age, paid = true) => ({ user_id: id, ticket_id: 't' + id, first_name, age, email: org ? first_name.toLowerCase() + '@example.com' : null, paid, checked_in_at: null, photo_ok: null, for_organiser: org });
    window.DEMO_DOOR = [guest('1', 'Ana', 27), guest('2', 'José', 34), guest('3', 'Sam', 31), guest('4', 'Sam', 24), guest('5', 'Tess', 29, false), { ...guest('6', 'Zoë', 33), photo_signup: false }];
    window.DEMO_SELFIES = { 1: face(20), 2: face(90), 3: face(200), 4: face(280), 5: face(330) };
  });
  await page.goto(base + 'checkin.html'); await h1('Check-in');
  const cards = page.locator('.guest');
  assert.equal(await cards.count(), 6); await page.getByText('0 of 5 paid guests are in.').waitFor();
  const search = page.getByRole('searchbox');
  await search.fill('jose'); assert.equal(await cards.count(), 1, 'search ignores accents');
  await next('Photos OK'); await page.getByText('Number 1', { exact: true }).waitFor(); await page.getByText('Photos OK.', { exact: true }).waitFor();
  await search.fill('sam'); assert.equal(await cards.count(), 2);
  await cards.nth(0).getByRole('button', { name: 'No photos' }).click(); await page.getByText('No photos. Put the coloured clip on the rope.').waitFor();
  await search.fill('tess'); await page.getByText('Not paid. Call Bobby.').waitFor();
  assert.equal(await cards.getByRole('button').count(), 0, 'unpaid guests have no check-in buttons');
  await search.fill('zoe'); await page.getByText('Photos: no, answered at sign-up.').waitFor(); await next('Check in'); await page.getByText('No photos. Put the coloured clip on the rope.').waitFor(); await next('Undo check-in');
  await search.fill('zzz'); await page.getByText('Nobody found.').waitFor(); await search.fill('');
  await page.getByText('2 of 5 paid guests are in.').waitFor(); await shot('8-checkin');
  await page.getByRole('radio', { name: 'No to photos (1)' }).check({ force: true });
  assert.equal(await cards.count(), 1); await page.getByText('Sam, 31').waitFor(); await shot('9-no-photos');
  await next('Undo check-in'); await page.getByText('Nobody found.').waitFor();
  await page.goto(base + 'checkin.html?door'); await h1('Check-in');
  assert.equal(await page.getByText('No to photos').count(), 0, 'the no-photos list is for organisers');
  assert.equal(await page.getByText('@example.com').count(), 0);
  for (const p of ['terms', 'privacy']) { await page.goto(`${base}${p}.html`); await shot(p); }
  assert.deepEqual(problems, []);
  console.log('all browser checks passed');
} finally { await browser.close(); server.close(); }
