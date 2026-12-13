#!/usr/bin/env node
// JVM Grand Prix: static site builder.
//
//   npm run build            → site/dist/
//   npm run dev              → build, serve on http://localhost:4000 and rebuild on changes
//   BASE_PATH=/repo-name npm run build   → for a GitHub Pages project site (set automatically in CI)
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import matter from 'gray-matter';
import site from './course.config.mjs';
import { createMarkdown, escapeHtml } from './lib/markdown.mjs';
import { lessonPage, simplePage, homePage, notFoundPage, certificate, rankLadder, deckPage, deckCards } from './lib/templates.mjs';
import { loadDecks, renderSlides } from './lib/slides.mjs';
import { renderSolution, countTests } from './lib/diffs.mjs';

const SITE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(SITE, '..');
const OUT = path.resolve(process.env.OUT_DIR || path.join(SITE, 'dist'));
const BASE = (process.env.BASE_PATH || '').replace(/\/$/, '');
const args = new Set(process.argv.slice(2));

const CHECKPOINT_LABELS = {
  starter: 'Slow car',
  '02-telemetry': 'Fast parser',
  '05-slow-puncture': 'Leak fixed',
  '06-tyre-wear': 'No boxing',
  '08-pit-crew': 'Crew fixed',
  '99-grand-prix': 'Grand Prix',
};

function readMarkdownDir(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const full = path.join(dir, d.name);
    if (d.isDirectory()) return readMarkdownDir(full);
    return d.name.endsWith('.md') ? [full] : [];
  });
}

function loadLessons(errors) {
  const files = readMarkdownDir(path.join(SITE, 'content', 'lessons'));
  const lessons = files.map((file) => {
    const { data, content } = matter(fs.readFileSync(file, 'utf8'));
    const slug = data.slug || path.basename(file, '.md').replace(/^\d+-/, '');
    const where = path.relative(SITE, file);
    for (const field of ['title', 'number', 'day', 'kind']) {
      if (data[field] === undefined) errors.push(`${where}: missing front matter "${field}"`);
    }
    if (data.kind && !site.kinds[data.kind]) errors.push(`${where}: unknown kind "${data.kind}"`);
    for (const field of ['start', 'solution']) {
      if (data[field] && !fs.existsSync(path.join(ROOT, data[field]))) errors.push(`${where}: ${field} folder "${data[field]}" does not exist`);
    }
    const [, minor] = String(data.number || '0.0').split('.');
    return { ...data, slug, file, where, content, module: Number(data.day), position: Number(minor), number: String(data.number) };
  });
  lessons.sort((a, b) => a.module - b.module || a.position - b.position);
  const seen = new Set();
  for (const l of lessons) {
    if (seen.has(l.slug)) errors.push(`duplicate lesson slug "${l.slug}"`);
    seen.add(l.slug);
  }
  return lessons;
}

function loadPages() {
  return readMarkdownDir(path.join(SITE, 'content', 'pages')).map((file) => {
    const { data, content } = matter(fs.readFileSync(file, 'utf8'));
    return { ...data, slug: data.slug || path.basename(file, '.md'), file, where: path.relative(SITE, file), content };
  });
}

function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dst, entry.name);
    if (entry.isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}

function rebase(html) {
  return html.replace(/(\s(?:href|src|content)=")\/(?!\/)/g, `$1${BASE}/`);
}

function write(rel, html) {
  const file = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, rebase(html));
}

/**
 * The house rules for practice (see CONTENT_GUIDE.md): every lesson has 4 to 6 takeaways; every lab ends with at least
 * two Purple Sector challenges; every challenge has at least one hint and exactly one answer.
 */
function checkChallenges(lesson, html, takeawayHtml, warnings) {
  const bullets = (takeawayHtml.match(/<li>/g) || []).length;
  if (takeawayHtml && (bullets < 4 || bullets > 6)) warnings.push(`${lesson.where}: ${bullets} takeaways (want 4 to 6)`);
  const cards = html.split('<section class="callout callout-challenge"').slice(1).map((c) => c.slice(0, c.indexOf('</div></section>')));
  if (lesson.kind === 'lab' && cards.length < 2) warnings.push(`${lesson.where}: ${cards.length} Purple Sector challenge(s) (a lab needs at least 2)`);
  cards.forEach((card, i) => {
    const hints = (card.match(/class="callout callout-hint"/g) || []).length;
    const answers = (card.match(/class="callout callout-answer"/g) || []).length;
    if (!hints) warnings.push(`${lesson.where}: Purple Sector ${i + 1} has no [!HINT]`);
    if (answers !== 1) warnings.push(`${lesson.where}: Purple Sector ${i + 1} has ${answers} [!ANSWER] blocks (want exactly 1)`);
  });
}

function takeawayCounter(takeaways) {
  return site.days.map((d) => {
    const cups = takeaways.filter((t) => t.lesson.module === d.n).map(({ lesson, html }) =>
      `<article class="togo-card roast-${d.roast}"><h3><a href="/lessons/${lesson.slug}/"><span class="cup-badge roast-${d.roast}" aria-hidden="true">${escapeHtml(lesson.number)}</span>` +
      `<span>${escapeHtml(lesson.short || lesson.title)}</span></a></h3>${html}</article>`).join('');
    return `<section class="togo-day roast-${d.roast}"><h2 id="day-${d.n}"><span class="bean-dot roast-${d.roast}" aria-hidden="true"></span> Day ${d.n} · ${escapeHtml(d.title)}</h2><div class="togo-grid">${cups}</div></section>`;
  }).join('');
}

export function build() {
  const t0 = Date.now();
  const errors = [];
  const warnings = [];
  const lessons = loadLessons(errors);
  const pages = loadPages();
  const lessonSlugs = new Set(lessons.map((l) => l.slug));
  const pageSlugs = new Set(pages.map((p) => p.slug));

  const resolveHref = (href, env) => {
    const where = env.where || '?';
    let m;
    if ((m = href.match(/^lesson:([\w-]+)(#.*)?$/))) {
      if (!lessonSlugs.has(m[1])) errors.push(`${where}: link to unknown lesson "${m[1]}"`);
      return { href: `/lessons/${m[1]}/${m[2] || ''}` };
    }
    if ((m = href.match(/^page:([\w-]+)(#.*)?$/))) {
      if (!pageSlugs.has(m[1])) errors.push(`${where}: link to unknown page "${m[1]}"`);
      return { href: `/${m[1]}/${m[2] || ''}` };
    }
    if ((m = href.match(/^repo:(.*)$/))) {
      const rel = m[1].replace(/^\//, '');
      const full = path.join(ROOT, rel);
      if (!fs.existsSync(full)) errors.push(`${where}: repo link to missing path "${rel}"`);
      const isDir = rel.endsWith('/') || (fs.existsSync(full) && fs.statSync(full).isDirectory());
      return { href: `${site.repoUrl}/${isDir ? 'tree' : 'blob'}/${site.branch}/${rel.replace(/\/$/, '')}`, external: true, repo: true };
    }
    if (/^https?:\/\//.test(href)) return { href, external: true };
    return { href };
  };
  const md = createMarkdown({ resolveHref });
  // {{repo-url}} and {{repo-name}} follow the repository the site is built from (see course.config.mjs)
  const fillRepo = (src) => src
    .replace(/\{\{repo-url\}\}/g, site.repoUrl)
    .replace(/\{\{repo-name\}\}/g, site.repoUrl.split('/').pop());

  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  copyDir(path.join(SITE, 'assets'), path.join(OUT, 'assets'));
  fs.writeFileSync(path.join(OUT, '.nojekyll'), '');

  const checkImages = (html, where) => {
    for (const m of html.matchAll(/\ssrc="(\/assets\/[^"]+)"/g)) {
      if (!fs.existsSync(path.join(SITE, m[1]))) errors.push(`${where}: missing image ${m[1]}`);
    }
  };

  // lessons
  const takeaways = [];
  lessons.forEach((lesson, i) => {
    const env = { where: lesson.where };
    let html;
    try {
      html = md.render(fillRepo(lesson.content), env);
    } catch (err) {
      errors.push(`${lesson.where}: ${err.message}`);
      return;
    }
    checkImages(html, lesson.where);
    const takeaway = html.match(/<aside class="callout callout-takeaways">[\s\S]*?<div class="callout-body">([\s\S]*?)<\/div><\/aside>/);
    if (takeaway) takeaways.push({ lesson, html: takeaway[1] });
    else if (args.has('--check')) warnings.push(`${lesson.where}: no "> [!TAKEAWAYS]" block`);
    if (args.has('--check')) checkChallenges(lesson, html, takeaway ? takeaway[1] : '', warnings);
    const objectives = (lesson.objectives || []).map((o) => md.renderInline(String(o)));
    let solutionHtml = '';
    let testCount = 0;
    if (lesson.start && lesson.solution) {
      solutionHtml = renderSolution(ROOT, lesson.start, lesson.solution, site.repoUrl, site.branch);
      testCount = countTests(path.join(ROOT, lesson.solution));
    }
    const page = lessonPage({
      site, lesson: { ...lesson, objectives }, lessons, html, toc: env.toc,
      prev: lessons[i - 1], next: lessons[i + 1], solutionHtml, testCount,
    });
    write(`lessons/${lesson.slug}/index.html`, page);
  });

  // slide decks: content/slides/day-N.md → /slides/day-N/
  const decks = loadDecks(path.join(SITE, 'content', 'slides'));
  const deckDays = new Set();
  for (const deck of decks) {
    const where = path.relative(SITE, deck.file);
    const day = site.days.find((d) => d.n === deck.day);
    if (!day) { errors.push(`${where}: front matter "day" must be one of the course's days`); continue; }
    if (deckDays.has(deck.day)) errors.push(`${where}: a second deck for day ${deck.day}`);
    deckDays.add(deck.day);
    const slides = renderSlides(deck, { render: (src, env) => md.render(fillRepo(src), env) }, where, errors);
    for (const sl of slides) checkImages(sl.html, where);
    write(`slides/${deck.slug}/index.html`, deckPage({ site, deck, day, slides, decks }));
  }

  // pages
  for (const page of pages) {
    const env = { where: page.where };
    let html;
    try {
      html = md.render(fillRepo(page.content), env);
    } catch (err) {
      errors.push(`${page.where}: ${err.message}`);
      continue;
    }
    checkImages(html, page.where);
    let toc = env.toc;
    if (html.includes('<!-- takeaway-counter -->')) {
      html = html.replace(/(<p>)?<!-- takeaway-counter -->(<\/p>)?/, takeawayCounter(takeaways));
      toc = [...toc, ...site.days.map((d) => ({ level: 2, slug: `day-${d.n}`, title: `Day ${d.n} · ${d.title}` }))];
    }
    html = html.replace(/(<p>)?<!-- certificate -->(<\/p>)?/, () => certificate({ site, lessons }))
      .replace(/(<p>)?<!-- rank-ladder -->(<\/p>)?/, () => rankLadder({ site, lessons }))
      .replace(/(<p>)?<!-- slide-decks -->(<\/p>)?/, () => deckCards({ site, decks }));
    write(`${page.slug}/index.html`, simplePage({ site, page, lessons, html, toc }));
  }

  // home + 404
  const checkpoints = [{ dir: 'starter' }, ...fs.readdirSync(path.join(ROOT, 'checkpoints')).filter((d) => /^\d\d-/.test(d)).sort().map((d) => ({ dir: `checkpoints/${d}` }))]
    .map((c) => ({ ...c, label: CHECKPOINT_LABELS[c.dir.split('/').pop()] || c.dir, tests: countTests(path.join(ROOT, c.dir)) }));
  const totals = { lessons: lessons.length, labs: lessons.filter((l) => l.kind === 'lab').length };
  write('index.html', homePage({ site, lessons, checkpoints, totals, decks }));
  write('404.html', notFoundPage({ site, lessons }));

  // internal link check (root-relative links must land on a built page or asset)
  if (args.has('--check') || args.has('--strict')) {
    const htmlFiles = readHtml(OUT);
    const idCache = new Map();
    const idsOf = (file) => {
      if (!idCache.has(file)) idCache.set(file, new Set([...fs.readFileSync(file, 'utf8').matchAll(/\sid="([^"]+)"/g)].map((x) => x[1])));
      return idCache.get(file);
    };
    const checkAnchor = (file, target, hash, label) => {
      const id = decodeURIComponent(hash.slice(1));
      if (id && target.endsWith('.html') && !idsOf(target).has(id)) warnings.push(`${path.relative(OUT, file)}: no anchor ${label}`);
    };
    for (const file of htmlFiles) {
      const html = fs.readFileSync(file, 'utf8');
      for (const m of html.matchAll(/\s(?:href|src)="([^"#?]+)(#[^"]*)?"/g)) {
        let url = m[1];
        if (!url.startsWith(BASE + '/') || url.startsWith('//')) continue;
        url = url.slice(BASE.length);
        const target = path.join(OUT, url.endsWith('/') ? url + 'index.html' : url);
        if (!fs.existsSync(target)) warnings.push(`${path.relative(OUT, file)}: broken link ${m[1]}`);
        else if (m[2]) checkAnchor(file, target, m[2], m[1] + m[2]);
      }
      for (const m of html.matchAll(/\shref="(#[^"]+)"/g)) checkAnchor(file, file, m[1], m[1]);
    }
  }

  for (const w of warnings) console.warn('  ⚠️ ', w);
  if (errors.length) {
    for (const e of errors) console.error('  ❌', e);
    throw new Error(`${errors.length} error(s)`);
  }
  console.log(`  🏁 built ${lessons.length} lessons + ${pages.length} pages + ${decks.reduce((n, d) => n + d.slides.length, 0)} slides → ${path.relative(process.cwd(), OUT) || OUT} in ${Date.now() - t0} ms${BASE ? ` (base ${BASE})` : ''}`);
  return { warnings };
}

function readHtml(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const full = path.join(dir, d.name);
    return d.isDirectory() ? readHtml(full) : d.name.endsWith('.html') ? [full] : [];
  });
}

function serve(port = Number(process.env.PORT) || 4000) {
  const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.ico': 'image/x-icon' };
  http.createServer((req, res) => {
    let url = decodeURIComponent(req.url.split('?')[0]);
    if (BASE && url.startsWith(BASE)) url = url.slice(BASE.length) || '/';
    let file = path.join(OUT, url);
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    if (!fs.existsSync(file)) { res.writeHead(404, { 'Content-Type': types['.html'] }); return res.end(fs.readFileSync(path.join(OUT, '404.html'))); }
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  }).listen(port, () => console.log(`  🏁 serving http://localhost:${port}${BASE}/  (Ctrl+C to stop)`));

  let timer;
  for (const dir of ['content', 'assets', 'lib']) {
    fs.watch(path.join(SITE, dir), { recursive: true }, () => {
      clearTimeout(timer);
      timer = setTimeout(() => { try { build(); } catch (err) { console.error('  ❌', err.message); } }, 150);
    });
  }
}

try {
  const { warnings } = build();
  if (args.has('--check') && warnings.length) throw new Error(`${warnings.length} problem(s) found by --check`);
  if (args.has('--serve')) serve();
} catch (err) {
  console.error(err.message);
  if (!args.has('--serve')) process.exit(1);
}
