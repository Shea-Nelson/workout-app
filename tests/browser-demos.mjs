/* Browser checks for character-loop fallback and old-app redirects.
   Run: node tests/browser-demos.mjs */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const week = JSON.parse(fs.readFileSync(path.join(root, 'workout.json'), 'utf8'));
const previewDay = week.days[0];

function contentType(file) {
  if (file.endsWith('.html')) return 'text/html; charset=utf-8';
  if (file.endsWith('.js')) return 'text/javascript; charset=utf-8';
  if (file.endsWith('.json')) return 'application/json';
  if (file.endsWith('.webmanifest')) return 'application/manifest+json';
  if (file.endsWith('.png')) return 'image/png';
  if (file.endsWith('.mp4')) return 'video/mp4';
  return 'application/octet-stream';
}

function startStatic({ prefix = '', spa404 = false } = {}) {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    let rel = decodeURIComponent(url.pathname);
    if (prefix && rel.startsWith(prefix)) rel = rel.slice(prefix.length) || '/';
    if (rel.endsWith('/')) rel += 'index.html';
    const file = path.join(root, rel);
    const missing = !file.startsWith(root + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory();
    if (missing) {
      if (spa404) {
        res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
        fs.createReadStream(path.join(root, '404.html')).pipe(res);
        return;
      }
      res.writeHead(404); res.end('missing'); return;
    }
    res.writeHead(200, { 'Content-Type': contentType(file), 'Cache-Control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}

const failures = [];
function check(name, cond, detail) {
  if (cond) console.log('ok  ' + name);
  else { console.error('FAIL ' + name + (detail ? ' — ' + detail : '')); failures.push(name); }
}

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const appServer = await startStatic();
const app = 'http://127.0.0.1:' + appServer.address().port;
const redirectServer = await startStatic({ prefix: '/workout-app', spa404: true });
const redirectApp = 'http://127.0.0.1:' + redirectServer.address().port;

try {
  {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    await page.goto(app + '/?asof=' + previewDay.date, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.demo-clip video');
    await page.locator('.demo-clip').first().scrollIntoViewIfNeeded();
    await page.waitForFunction(() => {
      const video = document.querySelector('.demo-clip video');
      return video && video.getAttribute('src');
    });
    const clip = await page.locator('.demo-clip').count();
    const video = await page.locator('.demo-clip video[src]').count();
    check('online cards keep the character loop', clip >= 1 && video >= 1, 'clips ' + clip + ' videos ' + video);
    check('no page errors with working clips', errors.length === 0, errors.join(' | '));
    await context.close();
  }

  {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await context.route('**/*.mp4', route => route.fulfill({ status: 404, body: 'missing' }));
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    await page.goto(app + '/?asof=' + previewDay.date, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.demo-clip video');
    await page.locator('.demo-clip').first().scrollIntoViewIfNeeded();
    await page.waitForSelector('.demo[data-fallback="drawn"] svg', { timeout: 10000 });
    const cards = page.locator('.card');
    const cardCount = await cards.count();
    for (let i = 0; i < cardCount; i++) {
      await cards.nth(i).scrollIntoViewIfNeeded();
      await cards.nth(i).locator('.demo[data-fallback="drawn"] svg').first().waitFor({ timeout: 10000 });
    }
    const drawn = await page.locator('.demo[data-fallback="drawn"] svg').count();
    const leftoverVideo = await page.locator('.demo-clip video').count();
    check('failed clips fall back to drawn figures', drawn >= cardCount * 2 && leftoverVideo === 0, 'svg ' + drawn + ' leftover video ' + leftoverVideo + ' cards ' + cardCount);
    const label = await page.locator('.demo[data-fallback="drawn"] .dlab').first().innerText();
    check('fallback demo still shows a cue or pause label', label.trim().length > 0, label);
    check('no page errors on fallback', errors.length === 0, errors.join(' | '));
    await context.close();
  }

  {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    await page.goto(app + '/?asof=' + previewDay.date, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.demo-clip video');
    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.demo-clip video, .demo[data-fallback="drawn"] svg', { timeout: 12000 });
    const cards = page.locator('.card');
    const cardCount = await cards.count();
    for (let i = 0; i < cardCount; i++) {
      await cards.nth(i).scrollIntoViewIfNeeded();
      await cards.nth(i).locator('.demo[data-fallback="drawn"] svg, .demo-clip video').first().waitFor({ timeout: 12000 });
    }
    await page.waitForFunction(() => document.querySelectorAll('.demo-clip video').length === 0, null, { timeout: 12000 });
    const drawn = await page.locator('.demo[data-fallback="drawn"] svg').count();
    check('offline reload falls back to drawn figures', drawn >= cardCount * 2, 'svg ' + drawn + ' cards ' + cardCount);
    await context.close();
  }

  {
    const context = await browser.newContext();
    const page = await context.newPage();
    const dest = [];
    page.on('framenavigated', frame => {
      if (frame === page.mainFrame()) dest.push(frame.url());
    });
    await page.goto(redirectApp + '/workout-app/recipes/', { waitUntil: 'domcontentloaded' });
    await page.waitForURL(/shea-nelson\.github\.io\/kitchen\/recipes/, { timeout: 8000 }).catch(() => {});
    const last = dest[dest.length - 1] || page.url();
    check('404.html forwards old recipes links', /shea-nelson\.github\.io\/kitchen\/recipes/.test(last), last);
    await page.goto(redirectApp + '/workout-app/bible/matthew-1/', { waitUntil: 'domcontentloaded' });
    await page.waitForURL(/shea-nelson\.github\.io\/bible-study\/bible\/matthew-1/, { timeout: 8000 }).catch(() => {});
    const bible = page.url();
    check('404.html forwards old bible links', /shea-nelson\.github\.io\/bible-study\/bible\/matthew-1/.test(bible), bible);
    await context.close();
  }
} finally {
  await new Promise(resolve => appServer.close(resolve));
  await new Promise(resolve => redirectServer.close(resolve));
  await browser.close();
}

if (failures.length) {
  console.error(failures.length + ' failed');
  process.exit(1);
}
console.log('browser demo checks passed');
