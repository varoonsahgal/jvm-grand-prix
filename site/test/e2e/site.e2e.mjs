// End-to-end tests in a real (headless) Chrome: every page on desktop and phone widths, then every
// interactive feature. Run with `npm run test:e2e` (set CHROME_PATH if Chrome isn't in a usual place).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import site from '../../course.config.mjs';
import { buildSite, htmlFiles, serve, chromePath } from '../helpers/site.mjs';

const BASE = '/jvm-grand-prix';
const LESSON_COUNT = 19;
const WIDTHS = [1280, 390];
let out, server, browser;

before(async () => {
  ({ out } = buildSite({ basePath: BASE }));
  server = await serve(out, BASE);
  browser = await puppeteer.launch({
    executablePath: chromePath(),
    headless: true,
    args: ['--no-sandbox', '--disable-gpu', '--font-render-hinting=none'],
  });
});

after(async () => {
  await browser?.close();
  await server?.close();
});

/** Opens a page and records console errors, page errors and failed same-origin requests. */
async function open(urlPath, { width = 1280, height = 900, reducedMotion = true } = {}) {
  const page = await browser.newPage();
  await page.setViewport({ width, height, deviceScaleFactor: 1 });
  if (reducedMotion) await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  const problems = [];
  page.on('console', (msg) => { if (msg.type() === 'error') problems.push(`console: ${msg.text()}`); });
  page.on('pageerror', (err) => problems.push(`page error: ${err.message}`));
  page.on('response', (res) => {
    if (res.url().startsWith(server.origin) && res.status() >= 400 && !urlPath.includes('no-such-page')) problems.push(`HTTP ${res.status()}: ${res.url()}`);
  });
  page.on('requestfailed', (req) => { if (req.url().startsWith(server.origin)) problems.push(`failed: ${req.url()}`); });
  await page.goto(server.url(urlPath), { waitUntil: 'networkidle0' });
  return { page, problems };
}

const pagePaths = () => htmlFiles(out)
  .filter((f) => f !== '404.html')
  .map((f) => '/' + f.replace(/index\.html$/, ''));

/** Lesson paths of one day, in menu order, read from the built home page. */
const dayLessons = (n) => {
  const home = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
  const section = home.split(`id="day-${n}"`)[1].split('</section>')[0];
  return [...section.matchAll(/class="menu-entry" href="([^"]+)" data-slug="([^"]+)"/g)].map((m) => ({ path: m[1].slice(BASE.length), slug: m[2] }));
};

// The first lesson (in file order) whose page contains every needle.
const lessonWith = (...needles) => {
  const f = htmlFiles(out).find((f) => f.startsWith('lessons/') && needles.every((n) => fs.readFileSync(path.join(out, f), 'utf8').includes(n)));
  assert.ok(f, `no lesson contains ${needles.join(' and ')}`);
  return '/' + f.replace(/index\.html$/, '');
};

test('every page loads cleanly on desktop and phone: no errors, no broken images, no sideways scrolling', async () => {
  const failures = [];
  for (const p of pagePaths()) {
    for (const width of WIDTHS) {
      const { page, problems } = await open(p, { width });
      const result = await page.evaluate(async () => {
        const imgs = [...document.images].filter((i) => i.getAttribute('src'));
        imgs.forEach((i) => { i.loading = 'eager'; });
        await Promise.all(imgs.map((i) => (i.complete ? null : new Promise((r) => { i.onload = i.onerror = r; }))));
        // Name what sticks out past the screen (outside any scroll box): elements and long unbreakable text.
        const inScrollBox = (el) => {
          for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
            if (/auto|scroll|hidden|clip/.test(getComputedStyle(a).overflowX)) return true;
          }
          return false;
        };
        const culprits = [];
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          const range = document.createRange();
          range.selectNodeContents(n);
          if ([...range.getClientRects()].some((r) => r.right > window.innerWidth + 1) && !inScrollBox(n)) {
            culprits.push(`text in <${n.parentElement.tagName.toLowerCase()} class="${n.parentElement.className}"> "${n.textContent.trim().slice(0, 50)}"`);
          }
        }
        for (const el of document.querySelectorAll('main *, header *, footer *')) {
          const r = el.getBoundingClientRect();
          if (r.width && r.right > window.innerWidth + 1 && !inScrollBox(el) && el.className !== 'sr') {
            culprits.push(`<${el.tagName.toLowerCase()} class="${el.className}">`);
          }
        }
        return {
          broken: imgs.filter((i) => !i.naturalWidth).map((i) => i.getAttribute('src')),
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          culprits: culprits.slice(0, 3),
          h1: document.querySelectorAll('h1').length,
          title: document.title,
        };
      });
      if (problems.length) failures.push(`${p} @${width}: ${problems.join('; ')}`);
      if (result.broken.length) failures.push(`${p} @${width}: broken images ${result.broken.join(', ')}`);
      if (result.overflow > 1) failures.push(`${p} @${width}: page is ${result.overflow}px wider than the screen, because of ${result.culprits.join(', ')}`);
      if (result.h1 !== 1) failures.push(`${p} @${width}: ${result.h1} <h1> elements`);
      if (!result.title) failures.push(`${p}: no <title>`);
      await page.close();
    }
  }
  assert.deepEqual(failures, []);
});

test('an unknown address shows the themed 404 page with a way home', async () => {
  const { page } = await open('/no-such-page/');
  const home = await page.$eval(`a[href="${BASE}/"]`, (a) => a.textContent);
  assert.ok(home.length > 0);
  await page.close();
});

test('the Mac / Windows toggle switches the shortcuts and is remembered', async () => {
  const p = lessonWith('class="keys"');
  const { page } = await open(p);
  await page.click('[data-set-os="win"]');
  assert.equal(await page.$eval('html', (h) => h.dataset.os), 'win');
  assert.equal(await page.$eval('.keys .os-mac', (k) => getComputedStyle(k).display), 'none');
  await page.reload({ waitUntil: 'networkidle0' });
  assert.equal(await page.$eval('html', (h) => h.dataset.os), 'win');
  await page.click('[data-set-os="mac"]');
  assert.equal(await page.$eval('.keys .os-win', (k) => getComputedStyle(k).display), 'none');
  await page.close();
});

test('quizzes score answers, explain them and reset', async () => {
  const { page } = await open(lessonWith('class="quiz"'));
  // The stage quiz, not the one-question quick checks placed through the lesson.
  const Q = '.quiz:not(.quiz-quick)';
  const count = await page.$$eval(`${Q} .quiz-q`, (qs) => qs.length);
  await page.click(`${Q} .quiz-q:nth-child(1) .quiz-opt[data-correct="true"]`);
  await page.click(`${Q} .quiz-q:nth-child(2) .quiz-opt:not([data-correct="true"])`);
  const state = await page.evaluate((Q) => ({
    first: document.querySelector(`${Q} .quiz-q:nth-child(1)`).className,
    second: document.querySelector(`${Q} .quiz-q:nth-child(2)`).className,
    explained: !document.querySelector(`${Q} .quiz-q:nth-child(1) .quiz-explain`).hidden,
    score: document.querySelector(`${Q} .quiz-score`).textContent,
    locked: [...document.querySelectorAll(`${Q} .quiz-q:nth-child(1) .quiz-opt`)].every((b) => b.disabled),
  }), Q);
  assert.match(state.first, /is-right/);
  assert.match(state.second, /is-wrong/);
  assert.ok(state.explained);
  assert.ok(state.locked);
  assert.equal(state.score, `1 / ${count}`);
  await page.click(`${Q} .quiz-reset`);
  assert.equal(await page.$eval(`${Q} .quiz-score`, (s) => s.textContent), '');
  assert.equal(await page.$$eval(`${Q} .quiz-q.is-answered`, (qs) => qs.length), 0);
  await page.close();
});

test('a perfect score on a Pit Quiz shows a celebration', async () => {
  const { page } = await open(lessonWith('class="quiz"'), { reducedMotion: false });
  for (const btn of await page.$$('.quiz-opt[data-correct="true"]')) await btn.click();
  await page.waitForSelector('.toast.is-on');
  assert.match(await page.$eval('.toast', (t) => t.textContent), /Perfect lap!/);
  assert.match(await page.$eval('.quiz:not(.quiz-quick) .quiz-score', (s) => s.textContent), /Perfect lap!/);
  assert.ok(await page.$('.shower'), 'confetti shower');
  await page.close();
});

test('checklist ticks are remembered across visits', async () => {
  const p = lessonWith('class="task-box"');
  const { page } = await open(p);
  await page.click('.task-box');
  await page.reload({ waitUntil: 'networkidle0' });
  assert.equal(await page.$eval('.task-box', (b) => b.checked), true);
  assert.match(await page.$eval('.task-box', (b) => b.closest('li').className), /is-done/);
  await page.click('.task-box');
  await page.reload({ waitUntil: 'networkidle0' });
  assert.equal(await page.$eval('.task-box', (b) => b.checked), false);
  await page.close();
});

test('hints and answers stay folded until opened', async () => {
  const { page } = await open(lessonWith('class="dbl-done"', 'id="solution"'));
  const folds = await page.$$eval('details.callout-hint, details.callout-answer', (ds) => ds.map((d) => d.open));
  assert.ok(folds.length >= 3, 'a lab has hints and an answer');
  assert.ok(folds.every((o) => o === false), 'all folded on arrival');
  await page.click('details.callout-answer > summary');
  assert.equal(await page.$eval('details.callout-answer', (d) => d.open), true);
  await page.close();
});

test('a Purple Sector ticked off is remembered and counted on the lap chart', async () => {
  const p = lessonWith('class="dbl-done"', 'id="solution"');
  const { page } = await open(p, { reducedMotion: false });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle0' });
  const box = '.callout-challenge .dbl-done input';
  await page.click(box);
  assert.match(await page.$eval(box, (b) => b.closest('.callout-challenge').className), /is-done/);
  await page.waitForSelector('.toast.is-on');
  assert.match(await page.$eval('.toast', (t) => t.textContent), /Purple sector! 1 challenge conquered so far/);
  await page.reload({ waitUntil: 'networkidle0' });
  assert.equal(await page.$eval(box, (b) => b.checked), true);
  assert.match(await page.$eval(box, (b) => b.closest('.callout-challenge').className), /is-done/);

  await page.goto(server.url('/'), { waitUntil: 'networkidle0' });
  assert.equal(await page.$eval('[data-dbl]', (el) => el.textContent), '1');
  assert.equal(await page.$eval('[data-rank]', (el) => el.textContent), 'Spectator');

  await page.goto(server.url(p), { waitUntil: 'networkidle0' });
  await page.click(box);
  assert.equal(await page.$eval(box, (b) => b.checked), false);
  assert.doesNotMatch(await page.$eval(box, (b) => b.closest('.callout-challenge').className), /is-done/);
  await page.evaluate(() => localStorage.clear());
  await page.close();
});

test('completing a lap updates the button, sidebar, lap count, menu and lap chart', async () => {
  const day1 = dayLessons(1);
  const [first, second] = day1;
  const { page } = await open(first.path, { reducedMotion: false });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle0' });
  await page.click('[data-stamp]');
  const state = await page.evaluate((slug) => ({
    pressed: document.querySelector('[data-stamp]').getAttribute('aria-pressed'),
    label: document.querySelector('.brewed-label').textContent,
    sidebar: document.querySelector(`.nav-group a[data-slug="${slug}"]`).classList.contains('is-brewed'),
    stamps: document.querySelector('[data-stamps]').textContent,
    steam: document.querySelectorAll('.puff').length > 0,
  }), first.slug);
  assert.deepEqual(state, { pressed: 'true', label: 'Lap complete! Chequered flag taken', sidebar: true, stamps: '1', steam: true });
  const left = day1.length - 1;
  assert.match(await page.$eval('.toast', (t) => t.textContent), new RegExp(`Lap complete\\. ${left} sessions? left today`));
  assert.match(await page.$eval('.toast', (t) => t.textContent), /Promoted to Karting kid!/);

  await page.goto(server.url('/'), { waitUntil: 'networkidle0' });
  const home = await page.evaluate((slug) => ({
    stamps: [...document.querySelectorAll('[data-stamps]')].map((el) => el.textContent),
    menu: document.querySelector(`.menu-entry[data-slug="${slug}"]`).classList.contains('is-brewed'),
    card: document.querySelector(`.loyalty-stamp[data-slug="${slug}"]`).classList.contains('is-brewed'),
    resume: document.querySelector('[data-resume]').textContent,
    rank: document.querySelector('[data-rank]').textContent,
    next: document.querySelector('[data-rank-next]').textContent,
  }), first.slug);
  assert.equal(home.rank, 'Karting kid');
  assert.match(home.next, /^3 more laps to Rookie/);
  assert.deepEqual(home.stamps, ['1', '1']);
  assert.ok(home.menu, 'menu entry marked complete');
  assert.ok(home.card, 'lap chart marked');
  assert.match(home.resume, new RegExp(`1 of ${LESSON_COUNT} laps complete\\. Next session: 1\\.2 `));
  assert.ok(await page.$(`[data-resume] a[href="${BASE}${second.path}"]`), 'resume links to the next lesson');

  // Un-marking takes the lap back
  await page.goto(server.url(first.path), { waitUntil: 'networkidle0' });
  await page.click('[data-stamp]');
  assert.equal(await page.$eval('[data-stamps]', (c) => c.textContent), '0');
  assert.equal(await page.$eval('[data-stamp]', (b) => b.getAttribute('aria-pressed')), 'false');
  await page.close();
});

test('completing every lesson of a day puts you on the podium', async () => {
  const day2 = dayLessons(2);
  const last = day2[day2.length - 1];
  const { page } = await open(last.path, { reducedMotion: false });
  await page.evaluate((slugs) => {
    localStorage.clear();
    slugs.forEach((s) => localStorage.setItem('jgp-done:' + s, '1'));
  }, day2.slice(0, -1).map((l) => l.slug));
  await page.reload({ waitUntil: 'networkidle0' });
  await page.click('[data-stamp]');
  await page.waitForSelector('.toast.is-on');
  assert.match(await page.$eval('.toast', (t) => t.textContent), /Podium! Day 2 is complete/);
  assert.ok(await page.$('.shower'), 'confetti shower');
  await page.evaluate(() => localStorage.clear());
  await page.close();
});

test('the racing licence fills in from the lap chart, keeps your name and licenses you at the last lap', async () => {
  const dayNumbers = site.days.map((d) => d.n);
  const all = dayNumbers.flatMap((n) => dayLessons(n)).map((l) => l.slug);
  const { page } = await open('/certificate/', { reducedMotion: false });
  const set = (slugs, dbl) => page.evaluate((slugs, dbl) => {
    localStorage.clear();
    slugs.forEach((s) => localStorage.setItem('jgp-done:' + s, '1'));
    for (let i = 0; i < dbl; i++) localStorage.setItem('jgp-dbl:test:' + i, '1');
  }, slugs, dbl);
  const read = () => page.evaluate(() => ({
    graduated: document.querySelector('.cert').classList.contains('is-graduated'),
    stamps: document.querySelector('.cert [data-stamps]').textContent,
    dbl: document.querySelector('.cert [data-dbl]').textContent,
    rank: document.querySelector('.cert [data-rank]').textContent,
    status: document.querySelector('[data-cert-status]').textContent,
    honours: !document.querySelector('[data-cert-honours]').hidden,
    fullDays: [...document.querySelectorAll('.cert-day.is-full')].map((d) => d.getAttribute('data-cert-day')),
    current: document.querySelector('.rung.is-current .rung-text b').textContent,
    earned: document.querySelectorAll('.rung.is-earned').length,
    name: document.querySelector('[data-cert-show-name]').textContent,
  }));

  // Day 1 complete, two Purple Sectors
  const day1 = dayLessons(1).map((l) => l.slug);
  await set(day1, 2);
  await page.reload({ waitUntil: 'networkidle0' });
  let c = await read();
  assert.deepEqual({ ...c, status: undefined }, {
    graduated: false, stamps: String(day1.length), dbl: '2', rank: 'Rookie', status: undefined, honours: false,
    fullDays: ['1'], current: 'Rookie', earned: 3, name: 'A Mystery Driver',
  });
  assert.equal(c.status, `🪪 In the pit lane: ${all.length - day1.length} laps to go.`);

  // The name is typed once and remembered
  await page.type('[data-cert-name]', 'Ada Lovelace');
  assert.equal((await read()).name, 'Ada Lovelace');
  await page.reload({ waitUntil: 'networkidle0' });
  assert.equal(await page.$eval('[data-cert-name]', (i) => i.value), 'Ada Lovelace');
  assert.equal((await read()).name, 'Ada Lovelace');

  // Every lap and a Purple Sector per lab: licence, honours and a one-time celebration
  const labs = Number(await page.$eval('.cert', (el) => el.getAttribute('data-labs')));
  await set(all, labs);
  await page.evaluate(() => localStorage.setItem('jgp-name', 'Ada Lovelace'));
  await page.reload({ waitUntil: 'networkidle0' });
  c = await read();
  assert.equal(c.graduated, true);
  assert.equal(c.rank, 'World Champion');
  assert.equal(c.honours, true);
  assert.deepEqual(c.fullDays, dayNumbers.map(String));
  assert.equal(c.earned, site.ranks.length);
  assert.match(await page.$eval('.toast', (t) => t.textContent), /World Champion! Every lap complete/);
  assert.ok(await page.$('.shower'), 'confetti shower');
  await page.reload({ waitUntil: 'networkidle0' });
  assert.equal(await page.$('.toast'), null, 'the celebration happens once');

  // Printing shows only the certificate
  await page.emulateMediaType('print');
  const printed = await page.evaluate(() => ({
    cert: getComputedStyle(document.querySelector('.cert')).display,
    tools: getComputedStyle(document.querySelector('.cert-tools')).display,
    ladder: getComputedStyle(document.querySelector('.rank-ladder')).display,
    head: getComputedStyle(document.querySelector('.page-head')).display,
  }));
  assert.deepEqual(printed, { cert: 'block', tools: 'none', ladder: 'none', head: 'none' });
  await page.evaluate(() => localStorage.clear());
  await page.close();
});

test('the secret DRS code works', async () => {
  const { page } = await open('/', { reducedMotion: false });
  for (const key of ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a']) await page.keyboard.press(key);
  await page.waitForSelector('.toast.is-on');
  assert.match(await page.$eval('.toast', (t) => t.textContent), /DRS enabled!/);
  await page.close();
});

test('the phone menu opens, and closes with Escape', async () => {
  const { page } = await open(dayLessons(1)[0].path, { width: 390 });
  assert.equal(await page.$eval('#sidebar', (s) => s.getBoundingClientRect().right <= 0 || getComputedStyle(s).visibility === 'hidden' || getComputedStyle(s).display === 'none'), true);
  await page.click('.nav-toggle');
  assert.match(await page.$eval('body', (b) => b.className), /nav-open/);
  assert.equal(await page.$eval('.nav-toggle', (b) => b.getAttribute('aria-expanded')), 'true');
  await new Promise((r) => setTimeout(r, 400));
  assert.ok(await page.$eval('#sidebar', (s) => s.getBoundingClientRect().left >= 0));
  await page.keyboard.press('Escape');
  assert.doesNotMatch(await page.$eval('body', (b) => b.className), /nav-open/);
  await page.close();
});

test('screenshots open full size in a lightbox and close with Escape', async () => {
  const { page } = await open(lessonWith('class="zoom"'));
  await page.$eval('a.zoom', (a) => a.scrollIntoView());
  await page.click('a.zoom');
  assert.equal(await page.$eval('.lightbox', (b) => b.hidden), false);
  await page.waitForFunction(() => document.querySelector('.lightbox img').naturalWidth > 0);
  await page.keyboard.press('Escape');
  assert.equal(await page.$eval('.lightbox', (b) => b.hidden), true);
  await page.close();
});

test('copy buttons copy the code, and only the commands from a terminal block', async () => {
  const context = browser.defaultBrowserContext();
  await context.overridePermissions(server.origin, ['clipboard-read', 'clipboard-write', 'clipboard-sanitized-write']);
  const { page } = await open(lessonWith('data-lang="java"'));
  const expected = await page.$eval('.code[data-lang="java"] .code-raw', (t) => t.value.replace(/\n$/, ''));
  await page.$eval('.code[data-lang="java"] .copy', (b) => b.scrollIntoView());
  await page.click('.code[data-lang="java"] .copy');
  await page.waitForFunction(() => document.querySelector('.code[data-lang="java"] .copy').textContent.includes('Copied'));
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), expected);
  await page.close();

  const term = await open(lessonWith('<span class="prompt">'));
  const sel = '.code[data-lang="console"]:has(.prompt)';
  await term.page.$eval(`${sel} .copy`, (b) => b.scrollIntoView());
  await term.page.click(`${sel} .copy`);
  await term.page.waitForFunction((s) => document.querySelector(`${s} .copy`).textContent.includes('Copied'), {}, sel);
  const copied = await term.page.evaluate(() => navigator.clipboard.readText());
  assert.ok(copied.length > 0);
  assert.doesNotMatch(copied, /^\$ /m, 'no prompts on the clipboard');
  await term.page.close();
});

test('a link to #solution opens the reference solution', async () => {
  const p = lessonWith('id="solution"');
  const { page } = await open(p + '#solution');
  assert.equal(await page.$eval('#solution', (d) => d.open), true);
  await page.close();
});

test('the Takeaway Counter links every card back to its lesson', async () => {
  const { page } = await open('/takeaways/');
  const links = await page.$$eval('.togo-card h3 a', (as) => as.map((a) => a.getAttribute('href')));
  assert.equal(links.length, LESSON_COUNT);
  for (const href of links) assert.ok(fs.existsSync(path.join(out, href.slice(BASE.length), 'index.html')), href);
  await page.close();
});

// ---- slide decks ----------------------------------------------------------------------------------------------

const deckPaths = () => htmlFiles(out).filter((f) => /^slides\/[^/]+\/index\.html$/.test(f)).map((f) => '/' + f.replace(/index\.html$/, ''));

test('every slide of every deck fits on its sheet: nothing cut off, nothing scrolls', async () => {
  const decks = deckPaths();
  assert.ok(decks.length >= 1, 'at least one deck');
  const failures = [];
  for (const p of decks) {
    const { page, problems } = await open(p, { width: 1340, height: 820 });
    await page.evaluate(() => document.fonts.ready);
    const over = await page.evaluate(async () => {
      const found = [];
      const frames = [...document.querySelectorAll('[data-frame]')];
      for (const [i, frame] of frames.entries()) {
        location.hash = '#' + (i + 1);
        await new Promise((r) => setTimeout(r, 30));
        const slide = frame.querySelector('.slide');
        slide.querySelectorAll('.is-hidden').forEach((el) => el.classList.remove('is-hidden'));
        slide.classList.add('is-revealed');
        await Promise.all([...slide.querySelectorAll('img')].map((img) => (img.complete ? null : new Promise((r) => { img.onload = img.onerror = r; }))));
        const why = [];
        const body = slide.querySelector('.slide-body');
        if (body.scrollHeight > body.clientHeight + 2) why.push(`${body.scrollHeight - body.clientHeight}px too tall`);
        for (const el of slide.querySelectorAll('pre, .col, .table-wrap, .callout')) {
          if (el.scrollWidth > el.clientWidth + 2) why.push(`<${el.tagName.toLowerCase()} class="${el.className}"> ${el.scrollWidth - el.clientWidth}px too wide`);
        }
        if (why.length) found.push(`slide ${i + 1} ("${(slide.querySelector('h1, h2') || slide).textContent.trim().slice(0, 40)}"): ${why.join(', ')}`);
      }
      return found;
    });
    for (const o of over) failures.push(`${p} ${o}`);
    for (const pr of problems) failures.push(`${p}: ${pr}`);
    await page.close();
  }
  assert.deepEqual(failures, []);
});

test('a deck steps through slides, builds lists, reveals quiz answers and remembers the slide in the address', async () => {
  const p = deckPaths()[0];
  const { page } = await open(p, { width: 1280, height: 800 });
  const state = () => page.evaluate(() => ({
    n: Number(document.querySelector('[data-current]').textContent),
    hash: location.hash,
    current: [...document.querySelectorAll('[data-frame]')].findIndex((f) => f.classList.contains('is-current')) + 1,
  }));
  assert.deepEqual(await state(), { n: 1, hash: '#1', current: 1 });
  await page.keyboard.press('ArrowRight');
  assert.deepEqual(await state(), { n: 2, hash: '#2', current: 2 });
  await page.keyboard.press('ArrowLeft');
  assert.equal((await state()).n, 1);

  // a .steps slide: each press reveals one more item, then moves on
  const steps = await page.$$eval('[data-frame]', (fs) => fs.findIndex((f) => f.querySelector('.slide.is-steps')) + 1);
  if (steps) {
    await page.goto(server.url(`${p}#${steps}`), { waitUntil: 'networkidle0' });
    await page.goto(server.url(`${p}#${steps - 1}`), { waitUntil: 'networkidle0' });
    await page.keyboard.press('ArrowRight');
    const hidden = () => page.$$eval('.frame.is-current [data-step].is-hidden', (els) => els.length);
    const items = await page.$$eval('.frame.is-current [data-step]', (els) => els.length);
    assert.ok(items >= 2, 'a steps slide has items');
    assert.equal(await hidden(), items, 'arriving forwards, nothing is revealed yet');
    await page.keyboard.press('ArrowRight');
    assert.equal(await hidden(), items - 1);
    for (let k = 1; k < items; k++) await page.keyboard.press('ArrowRight');
    assert.equal(await hidden(), 0);
    assert.equal((await state()).n, steps, 'still on the steps slide until every item is shown');
    await page.keyboard.press('ArrowRight');
    assert.equal((await state()).n, steps + 1);
  }

  // a quiz: the answer stays hidden until the next press
  const quiz = await page.$$eval('[data-frame]', (fs) => fs.findIndex((f) => f.querySelector('.slide.is-quiz')) + 1);
  assert.ok(quiz, 'the deck has a pop quiz');
  await page.goto(server.url(`${p}#${quiz - 1}`), { waitUntil: 'networkidle0' });
  await page.keyboard.press('ArrowRight');
  const revealed = () => page.$eval('.frame.is-current .slide', (s) => s.classList.contains('is-revealed'));
  assert.equal(await revealed(), false);
  assert.equal(await page.$$eval('.frame.is-current li.is-answer', (els) => els.length), 1, 'exactly one right answer');
  await page.keyboard.press('ArrowRight');
  assert.equal(await revealed(), true);
  assert.equal((await state()).n, quiz);

  // overview, notes, help and the last slide
  await page.keyboard.press('o');
  assert.equal(await page.$eval('[data-deck]', (d) => d.classList.contains('is-overview')), true);
  const third = await page.$('[data-frame]:nth-of-type(3)');
  await third.click();
  assert.equal(await page.$eval('[data-deck]', (d) => d.classList.contains('is-overview')), false);
  assert.equal((await state()).n, 3);
  await page.keyboard.press('n');
  assert.equal(await page.$eval('[data-notes-panel]', (el) => el.hidden), false);
  assert.match(await page.$eval('[data-notes-body]', (el) => el.textContent), /\S/);
  await page.keyboard.press('n');
  await page.keyboard.press('?');
  assert.equal(await page.$eval('[data-help]', (el) => el.hidden), false);
  await page.keyboard.press('Escape');
  assert.equal(await page.$eval('[data-help]', (el) => el.hidden), true);
  await page.keyboard.press('End');
  const total = await page.$$eval('[data-frame]', (fs) => fs.length);
  assert.equal((await state()).n, total);
  assert.equal(await page.$eval('[data-progress]', (el) => el.style.width), '100%');
  await page.close();
});

test('a deck prints one slide per page with every step and answer shown', async () => {
  const p = deckPaths()[0];
  const { page } = await open(p, { width: 1280, height: 800 });
  await page.emulateMediaType('print');
  const r = await page.evaluate(() => {
    const frames = [...document.querySelectorAll('[data-frame]')];
    return {
      shown: frames.filter((f) => getComputedStyle(f).display === 'block').length,
      total: frames.length,
      breaks: frames.slice(0, -1).every((f) => getComputedStyle(f).breakAfter === 'page'),
      hiddenSteps: [...document.querySelectorAll('[data-step]')].filter((el) => getComputedStyle(el).opacity !== '1').length,
      chrome: ['.deck-bar', '.deck-nav'].map((s) => getComputedStyle(document.querySelector(s)).display),
    };
  });
  assert.equal(r.shown, r.total);
  assert.ok(r.breaks, 'a page break after every slide');
  assert.equal(r.hiddenSteps, 0);
  assert.deepEqual(r.chrome, ['none', 'none']);
  await page.close();
});

test('the slides page lists a deck for every day, and each day on the menu links to its deck', async () => {
  const { page } = await open('/slides/');
  const decks = await page.$$eval('.deck-card a', (as) => as.map((a) => a.getAttribute('href')));
  assert.deepEqual(decks, site.days.map((d) => `${BASE}/slides/day-${d.n}/`).filter((href) => fs.existsSync(path.join(out, href.slice(BASE.length), 'index.html'))));
  await page.goto(server.url('/'), { waitUntil: 'networkidle0' });
  const links = await page.$$eval('.menu-slides', (as) => as.map((a) => a.getAttribute('href')));
  assert.deepEqual(links, decks);
  await page.close();
});
