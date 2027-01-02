// The pages of the night, on a phone-sized screen, with made-up answers from the server.
// CHROME=/path/to/chrome node tests/night.mjs [screenshot folder]
import { createServer } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
const root = new URL('..', import.meta.url).pathname;
const shots = process.argv[2];
const types = { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', woff2: 'font/woff2' };
const server = createServer((req, res) => {
  let f = req.url.split('?')[0];
  if (f === '/js/api.js') f = '/tests/demo-api.js';
  if (!existsSync(root + f)) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': types[f.split('.').pop()] ?? 'text/plain' }).end(readFileSync(root + f));
}).listen(0);
const base = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
const context = await browser.newContext({ viewport: { width: 375, height: 740 }, deviceScaleFactor: 2 });
const page = await context.newPage();
page.setDefaultTimeout(8000);
const problems = [];
page.on('pageerror', (e) => problems.push(e.message));
page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
const h1 = (t) => page.getByRole('heading', { level: 1, name: t }).waitFor();
const press = (t) => page.getByRole('button', { name: t, exact: true }).click();
const shot = async (n, full) => {
  await page.evaluate(() => document.fonts.ready);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${n}: page scrolls sideways`);
  if (shots) await page.screenshot({ path: `${shots}/${n}.png`, fullPage: full });
};
await context.addInitScript(() => {
  const soon = (s) => new Date(Date.now() + s * 1000).toISOString();
  const list = [[47, 820], [12, 790], [81, 700], [3, 610], [99, 540], [26, 430], [70, 300]].map(([number, score]) => ({ number, score, tap: null, taken: false }));
  window.NIGHT = { state: 'ticket', ticket: '11111111-2222-3333-4444-555555555555' };
  window.SENT = [];
  const night = async () => ({ ...structuredClone(window.NIGHT), now: new Date().toISOString() });
  window.set = (v) => { window.NIGHT = { number: 112, ...v, ends_at: v.secs && soon(v.secs) }; };
  window.LIST = list;
  const board = { organiser: !location.search.includes('gate'), checked_in: 125, paid: 131, hunting: 125, short: 1, mutual: 17, bell_at: 18, totals: null, feedback: null,
    clocks: { hunt: { stage: 'hunt1', ends_at: soon(1100) } }, couples: [] };
  window.BOARD = board;
  window.DEMO_NIGHT = {
    myNight: night,
    async myTap(n, yes) { SENT.push([n, yes]); NIGHT.list.find((g) => g.number === n).tap = yes; return night(); },
    async myAnswer(yes) { SENT.push(yes); NIGHT.yes = yes; return night(); },
    async myLeave() { set({ state: 'left' }); return night(); },
    async myFeedback(s, w) { SENT.push([s, w]); NIGHT.feedback = true; return night(); },
    async gameBoard() { return structuredClone(BOARD); },
    async gameNext(t, s) { SENT.push([t, s]); BOARD.clocks.hunt = { stage: 'result', ends_at: soon(300) }; BOARD.clocks.couples1 = { stage: 'walk', ends_at: soon(300) };
      BOARD.mutual = BOARD.bell_at = null; BOARD.couples = [{ hunt: 1, a: 47, b: 112, round: 1, ended: false }, { hunt: 1, a: 5, b: 31, round: 1, ended: true }]; return structuredClone(BOARD); },
    async gameMore() { return structuredClone(BOARD); }, async gameReset() { return structuredClone(BOARD); },
    async crewGuest(n) { if (n > 125) throw new Error('no_such_number'); return { number: n, state: 'hunt', hunt: 1, list: list.map(({ number, score }) => ({ number, score, taken: number === 3 })) }; },
    async crewTap(n, o, y) { SENT.push([n, o, y]); return this.crewGuest(n); }, async crewAnswer(n) { return this.crewGuest(n); }, async crewLeave(n) { return { number: n, state: 'left' }; },
    async nightClock() { return window.CLOCK ?? null; },
  };
  const guest = (id, first_name) => ({ user_id: id, ticket_id: id, first_name, age: 31, email: null, paid: true, checked_in_at: null, photo_ok: null, photo_signup: false, number: null, for_organiser: false });
  window.DEMO_DOOR = [guest('11111111-2222-3333-4444-555555555555', 'Sam'), guest('b', 'Ana')];
});
const say = (v) => page.evaluate((x) => { const l = x.list; window.set({ ...x, list: l && window.LIST }); document.dispatchEvent(new Event('visibilitychange')); }, v);
const sent = () => page.evaluate(() => window.SENT.at(-1));

try {
  await page.goto(base + 'night.html'); await h1('Your ticket'); await shot('n1-ticket');
  // The code on the phone is the one the door reads, and the camera app opens the same guest.
  const code = await page.evaluate(async () => {
    await new Promise((ok) => { const s = document.createElement('script'); s.src = 'vendor/qr/jsQR.js'; s.onload = ok; document.head.append(s); });
    const c = document.querySelector('canvas'); return window.jsQR(c.getContext('2d').getImageData(0, 0, c.width, c.height).data, c.width, c.height).data;
  });
  assert.equal(code, base + 'checkin.html#t=11111111-2222-3333-4444-555555555555');
  await say({ state: 'wait' }); await h1('You’re in'); await say({ state: 'intro' }); await h1('Listen to Bobby');
  await say({ state: 'hunt', hunt: 1, secs: 1500, wider: true, list: true }); await h1('Find each other');
  await press('Yes to 47'); assert.deepEqual(await sent(), [47, 'yes']);
  await press('No to 81'); await press('Yes to 47'); assert.deepEqual(await sent(), [47, null], 'a second tap takes it back');
  await press('Maybe to 12'); assert.deepEqual(await sent(), [12, 'maybe']); await press('Maybe to 99'); await press('Yes to 26');
  assert.equal(await page.getByRole('button', { name: 'Maybe to 12' }).getAttribute('aria-pressed'), 'true'); await page.getByText('Your maybes: 12, 99').waitFor();
  await page.evaluate(() => { for (const g of NIGHT.list) if ([3, 99].includes(g.number)) g.taken = true; document.dispatchEvent(new Event('visibilitychange')); });
  await page.getByText('Found someone').nth(1).waitFor(); await page.getByText('Your maybes: 12', { exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Yes to 99' }).count(), 0, 'a crossed-out number has no buttons'); await shot('n2-hunt', true);
  await say({ state: 'paired', partner: 12, hunt: 1, secs: 620 }); await h1('It’s 12'); await shot('n2b-paired');
  await say({ state: 'matched', partner: 47, secs: 290 }); await h1('It’s 47'); await shot('n3-matched');
  await say({ state: 'second_chance', secs: 290 }); await h1('Second chance');
  await say({ state: 'date', partner: 47, round: 1, secs: 1100 }); await h1('The temple'); await shot('n4-temple');
  await say({ state: 'answer', partner: 47, round: 1, secs: 50, outside: true, yes: null }); await h1('Keep going with 47?'); await press('Yes'); assert.equal(await sent(), true); await shot('n5-answer');
  await say({ state: 'hold', partner: 47, round: 1, secs: 110 }); await h1('Hold on'); await shot('n6-hold');
  for (const s of ['said_no', 'no_answer', 'dead']) { await say({ state: s, partner: 47 }); await page.getByText(/You said no|didn’t answer|So did most/).waitFor(); }
  await say({ state: 'survived', partner: 47, over: true }); await h1('You survived'); await shot('n7-survived', true);
  await page.getByRole('radio', { name: '4 out of 5' }).check({ force: true }); await page.getByLabel(/What should we change/).fill('Blankets'); await press('Send');
  assert.deepEqual(await sent(), [4, 'Blankets']); await page.getByText('Thank you for telling us').waitFor();
  await say({ state: 'hunt', hunt: 2, secs: 900, list: true }); await press('Leave the game'); assert.equal(await page.evaluate(() => window.NIGHT.state), 'hunt', 'leaving needs a second tap');
  await press('Sure? Tap again to leave the game'); await h1('You’re out of the game');
  await say({ state: 'party' }); await h1('Straight to the party'); await say({ state: 'no_ticket' }); await h1('No ticket yet');

  await page.goto(base + 'crew.html'); await h1('The night'); await page.getByText('17 of 18').waitFor(); await shot('c1-board', true);
  await press('Ring the bell now'); assert.deepEqual(await sent(), ['hunt', 'hunt1']); await page.getByRole('rowheader', { name: '47 + 112' }).waitFor(); await shot('c2-couples', true);
  await page.getByLabel(/type their number/).fill('8'); await press('Open their page'); await page.getByRole('button', { name: 'Maybe', exact: true }).first().click(); await page.getByText('Saved: maybe to 47.').waitFor(); assert.deepEqual(await sent(), [8, 47, 'maybe']); await shot('c3-guest', true);
  await page.getByLabel(/type their number/).fill('999'); await press('Open their page'); await page.getByText('Nobody has that number.').waitFor();
  await page.goto(base + 'crew.html?gate'); await h1('The night');
  for (const t of ['Ring the bell now', '5 more minutes', 'Clear everything']) assert.equal(await page.getByRole('button', { name: t }).count(), 0, `gatekeeper has no "${t}"`);

  await page.goto('about:blank'); await page.goto(base + 'checkin.html#t=11111111-2222-3333-4444-555555555555'); await h1('Check-in');
  assert.equal(await page.locator('.guest').count(), 1); await press('Check in'); await page.getByText('Number 1', { exact: true }).waitFor(); await page.getByText('Put the coloured clip on the rope.').waitFor(); await shot('d1-checked-in');
  await press('Scan a ticket'); await page.locator('video').waitFor(); await press('Stop scanning');

  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(base + 'screen.html'); await page.getByText('The intro starts at 16:35').waitFor(); await shot('s1-screen');
  await page.evaluate(() => { window.CLOCK = { stage: 'hunt1', ends_at: new Date(Date.now() + 1500e3).toISOString(), now: new Date().toISOString() }; });
  await page.getByText('First hunt, the bell rings in').waitFor(); await shot('s2-screen');
  assert.deepEqual(problems, []);
  console.log('the night pages work');
} finally { await browser.close(); server.close(); }
