// Builds one self-contained HTML file with the demo API: node tests/build-preview.mjs out.html
import { readFileSync as read, writeFileSync } from 'node:fs';
const root = new URL('..', import.meta.url).pathname;
const text = (f) => read(root + f, 'utf8');
const css = text('style.css').replace(/url\((fonts\/[^)]+)\)/g, (_, f) => `url(data:font/woff2;base64,${read(root + f).toString('base64')})`);
const legal = (f) => text(f).match(/<main class="legal">([\s\S]*?)<\/main>/)[1];
const js = ['js/config.js', 'js/questions.js', 'js/dom.js', 'tests/demo-api.js', 'js/app.js'].map(text).join('\n');
writeFileSync(process.argv[2], `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Date or Die: Phase 1 preview</title>
<meta name="claude:search" content="Clickable preview of the Date or Die sign-up site: landing page, login, consent, profile, 13 questions, ticket and account pages. Dark, mobile first. A demo; nothing entered is saved."><style>${css}
.demo{background:var(--accent);color:var(--black);font-size:14px;padding:8px 24px;text-align:center}</style></head><body>
<p class="demo">Preview. Nothing you enter is saved or sent. Any email and any 6-digit code work.</p>
<div class="bar"><a class="mark" href="#">Date or Die</a><a class="account" href="#me">My account</a></div>
<main></main>
<details class="legal" id="terms"><summary>Event terms (draft)</summary>${legal('terms.html')}</details>
<details class="legal" id="privacy"><summary>Privacy text (draft)</summary>${legal('privacy.html')}</details>
<script>${js}
document.addEventListener('click', (e) => {
  const page = e.target.closest?.('a[href$=".html"]')?.getAttribute('href').replace('.html', '');
  if (!page) return;
  e.preventDefault();
  const text = document.getElementById(page);
  text.open = true; text.scrollIntoView();
});</script></body></html>`);
