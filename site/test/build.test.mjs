// Builds the real site into a temp folder and checks the output, then proves --check catches mistakes.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import matter from 'gray-matter';
import { buildSite, htmlFiles, SITE_DIR } from './helpers/site.mjs';
import site from '../course.config.mjs';

const BASE = '/jvm-grand-prix';
const REPO = path.resolve(SITE_DIR, '..');
const LESSON_COUNT = 19; // 7 + 6 + 6
const LAB_COUNT = 11; // Laps 1 to 11 (Lap 0 is a how-to)
const SOLUTION_COUNT = 5; // labs that end in a checkpoint folder
const DAYS = site.days.map((d) => d.n);
let out, files, lessons, sources;
const read = (rel) => fs.readFileSync(path.join(out, rel), 'utf8');
const count = (html, re) => (html.match(re) || []).length;

function lessonSources() {
  const dir = path.join(SITE_DIR, 'content', 'lessons');
  return fs.readdirSync(dir).flatMap((day) => fs.readdirSync(path.join(dir, day))
    .filter((f) => f.endsWith('.md'))
    .map((f) => ({ file: `${day}/${f}`, ...matter(fs.readFileSync(path.join(dir, day, f), 'utf8')).data })));
}
const byNumber = (a, b) => {
  const [ad, ap] = String(a.number).split('.').map(Number);
  const [bd, bp] = String(b.number).split('.').map(Number);
  return ad - bd || ap - bp;
};

before(() => {
  ({ out } = buildSite({ basePath: BASE }));
  files = htmlFiles(out);
  lessons = files.filter((f) => f.startsWith('lessons/'));
  sources = lessonSources().sort(byNumber);
});

test('builds every lesson, page, the home page and a 404 page', () => {
  assert.equal(lessons.length, LESSON_COUNT);
  for (const f of ['index.html', '404.html', 'setup/index.html', 'cheat-sheet/index.html', 'takeaways/index.html', 'instructor/index.html']) {
    assert.ok(files.includes(f), f);
  }
});

test('lesson numbers are unique and match their day folder and day field', () => {
  const numbers = sources.map((s) => String(s.number));
  assert.equal(new Set(numbers).size, numbers.length, 'duplicate lesson numbers');
  for (const s of sources) {
    const day = Number(String(s.number).split('.')[0]);
    assert.equal(s.day, day, `${s.file}: day ${s.day} but number ${s.number}`);
    assert.ok(s.file.startsWith(`day${day}/`), `${s.file} is not in day${day}/`);
  }
  for (const d of DAYS) {
    const positions = sources.filter((s) => s.day === d).map((s) => Number(String(s.number).split('.')[1]));
    assert.deepEqual(positions, positions.map((_, i) => i + 1), `day ${d} numbering has a gap`);
  }
});

test('every lab starts from a project that exists, and every checkpoint is some lab\'s solution', () => {
  const labs = sources.filter((s) => s.kind === 'lab');
  assert.equal(labs.length, LAB_COUNT, 'labs');
  for (const lab of labs) {
    assert.ok(lab.start && fs.existsSync(path.join(REPO, lab.start, 'pom.xml')), `${lab.file}: start ${lab.start}`);
    if (lab.solution) assert.ok(fs.existsSync(path.join(REPO, lab.solution, 'pom.xml')), `${lab.file}: solution ${lab.solution}`);
  }
  const solutions = labs.filter((l) => l.solution).map((l) => l.solution).sort();
  const checkpoints = fs.readdirSync(path.join(REPO, 'checkpoints')).filter((d) => /^\d\d-/.test(d)).sort().map((d) => `checkpoints/${d}`);
  assert.deepEqual(solutions, checkpoints);
  assert.equal(solutions.length, SOLUTION_COUNT);
  // a lab that ends in a checkpoint starts from the folder the previous checkpoint lab ended in, or from a project of its own
  for (const lab of labs.filter((l) => l.solution && l.start.startsWith('checkpoints/'))) {
    assert.ok(solutions.includes(lab.start), `${lab.file}: starts from ${lab.start}, which no lab ends in`);
  }
});

test('every lesson has exactly one takeaways block and one quiz', () => {
  for (const f of lessons) {
    const html = read(f);
    assert.equal(count(html, /class="callout callout-takeaways"/g), 1, `${f} takeaways`);
    assert.equal(count(html, /<section class="quiz"/g), 1, `${f} quiz`);
  }
});

test('every quiz question has exactly one correct answer', () => {
  for (const f of lessons) {
    const html = read(f);
    for (const q of html.split('<li class="quiz-q"').slice(1)) {
      const item = q.slice(0, q.indexOf('</li>'));
      assert.equal(count(item, /data-correct="true"/g), 1, f);
    }
  }
});

test('the Takeaway Counter collects a card from every lesson, grouped by day', () => {
  const html = read('takeaways/index.html');
  assert.equal(count(html, /<article class="togo-card/g), LESSON_COUNT);
  for (const n of DAYS) assert.match(html, new RegExp(`<h2 id="day-${n}"`));
});

test('the home page lists every lesson on the menu and the loyalty card', () => {
  const html = read('index.html');
  assert.equal(count(html, /class="menu-entry"/g), LESSON_COUNT);
  assert.equal(count(html, /class="loyalty-stamp"/g), LESSON_COUNT);
  assert.equal(count(html, /<section class="menu-day /g), DAYS.length);
  assert.doesNotMatch(html, /\b1 lessons\b/);
});

test('no template placeholders, unresolved link schemes or leftovers leak into the output', () => {
  for (const f of files) {
    const html = read(f);
    assert.doesNotMatch(html, /\{\{(key|menu|repo-url|repo-name)[:}]/, f);
    assert.doesNotMatch(html, /href="(lesson|page|repo):/, f);
    assert.doesNotMatch(html, /\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION|TAKEAWAYS)\]/, f);
    assert.doesNotMatch(html, /clean-code-casino|casino|\bTBD\b|coming soon|lorem ipsum/i, f);
  }
});

test('internal links and assets all carry the base path', () => {
  for (const f of files) {
    const html = read(f);
    for (const [, url] of html.matchAll(/(?:href|src)="(\/[^"]*)"/g)) {
      assert.ok(url.startsWith(BASE + '/') || url === BASE, `${f}: ${url}`);
    }
  }
});

test('internal links point at files that exist', () => {
  const missing = [];
  for (const f of files) {
    for (const [, url] of read(f).matchAll(/(?:href|src)="(\/[^"#?]*)[^"]*"/g)) {
      let rel = decodeURIComponent(url.slice(BASE.length)).replace(/^\//, '');
      if (rel === '' || rel.endsWith('/')) rel += 'index.html';
      if (!fs.existsSync(path.join(out, rel))) missing.push(`${f} → ${url}`);
    }
  }
  assert.deepEqual(missing, []);
});

test('links into the GitHub repo point at folders and files that exist', () => {
  const missing = new Set();
  for (const f of files) {
    for (const [, rel] of read(f).matchAll(/https:\/\/github\.com\/varoonsahgal\/jvm-grand-prix\/(?:tree|blob)\/main\/([^"#?]+)/g)) {
      if (!fs.existsSync(path.join(REPO, decodeURIComponent(rel)))) missing.add(`${f} → ${rel}`);
    }
  }
  assert.deepEqual([...missing], []);
});

test('pages carry social preview metadata with absolute URLs', () => {
  const html = read('index.html');
  assert.match(html, /<meta property="og:image" content="https:\/\/example\.test\/jvm-grand-prix\/assets\/img\/og-card\.png">/);
  assert.ok(fs.existsSync(path.join(out, 'assets/img/og-card.png')));
});

test('labs show the house recipe as a per-file diff and a green test count', () => {
  const labs = lessons.filter((f) => read(f).includes('id="solution"'));
  assert.equal(labs.length, SOLUTION_COUNT);
  for (const f of labs) {
    const html = read(f);
    assert.ok(html.includes('<details class="recipe" id="solution">'), `${f}: no house recipe`);
    assert.ok(/<details class="diff-file"/.test(html), `${f}: no file diffs`);
    assert.ok(/class="dl (add|del)"/.test(html), `${f}: no changed lines`);
    assert.match(html, /<span class="ot-big">\d+<\/span>/, `${f}: no test count`);
  }
});

// --check must fail the build on mistakes. Build a scratch copy of the site whose ROOT points at the real repo.
function scratchSite(mutate) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'site-check-'));
  for (const e of fs.readdirSync(REPO)) {
    if (e !== 'site' && !e.startsWith('.')) fs.symlinkSync(path.join(REPO, e), path.join(tmp, e));
  }
  const site = path.join(tmp, 'site');
  fs.cpSync(SITE_DIR, site, { recursive: true, filter: (src) => !/[/\\](node_modules|dist|test)([/\\]|$)/.test(src.slice(SITE_DIR.length)) });
  fs.symlinkSync(path.join(SITE_DIR, 'node_modules'), path.join(site, 'node_modules'));
  mutate(site);
  return site;
}
function checkFails(site, pattern) {
  try {
    execFileSync(process.execPath, ['build.mjs', '--check'], { cwd: site, env: { ...process.env, OUT_DIR: path.join(site, 'dist') }, stdio: 'pipe', encoding: 'utf8' });
  } catch (err) {
    assert.match(String(err.stdout) + String(err.stderr), pattern);
    return;
  }
  assert.fail('expected --check to fail');
}
const firstLesson = (site) => {
  const dir = path.join(site, 'content/lessons/day1');
  return path.join(dir, fs.readdirSync(dir).sort()[0]);
};

test('--check fails on a link to a lesson that does not exist', () => {
  const site = scratchSite((s) => fs.appendFileSync(firstLesson(s), '\n\nSee [this](lesson:no-such-lesson).\n'));
  checkFails(site, /unknown lesson "no-such-lesson"/);
});

test('--check fails on a link to a missing anchor', () => {
  const site = scratchSite((s) => fs.appendFileSync(firstLesson(s), '\n\nSee [this](#no-such-heading).\n'));
  checkFails(site, /no-such-heading/);
});

test('--check fails when a lesson has no takeaways', () => {
  const site = scratchSite((s) => {
    const f = firstLesson(s);
    fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace('> [!TAKEAWAYS]', '> [!NOTE]'));
  });
  checkFails(site, /no "> \[!TAKEAWAYS\]" block/);
});

const firstLab = (site) => path.join(site, 'content/lessons/day1/04-engine-bay.md');

test('--check fails when a lab has fewer than two Purple Sector challenges', () => {
  const site = scratchSite((s) => {
    const f = firstLab(s);
    // turn the second challenge into an ordinary note
    const src = fs.readFileSync(f, 'utf8');
    const second = src.indexOf('> [!CHALLENGE]', src.indexOf('> [!CHALLENGE]') + 1);
    fs.writeFileSync(f, src.slice(0, second) + '> [!NOTE]\n> ' + src.slice(second + '> [!CHALLENGE] '.length));
  });
  checkFails(site, /04-engine-bay\.md: 1 Purple Sector challenge\(s\) \(a lab needs at least 2\)/);
});

test('--check fails when a Purple Sector has no hint or no answer', () => {
  const site = scratchSite((s) => {
    const f = firstLab(s);
    fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replaceAll('> > [!HINT]', '> > [!NOTE]').replace('> > [!ANSWER]', '> > [!TIP]'));
  });
  checkFails(site, /Purple Sector 1 has no \[!HINT\][\s\S]*Purple Sector 1 has 0 \[!ANSWER\] blocks/);
});

test('--check fails when a lesson has too few takeaways', () => {
  const site = scratchSite((s) => {
    const f = firstLesson(s);
    const src = fs.readFileSync(f, 'utf8');
    // keep only the first three bullets of the takeaways block
    fs.writeFileSync(f, src.replace(/(> \[!TAKEAWAYS\]\n(?:> - .*\n){3})(?:> - .*\n)+/, '$1'));
  });
  checkFails(site, /01-lights-out\.md: 3 takeaways \(want 4 to 6\)/);
});

test('--check fails on a repo link to a path that does not exist', () => {
  const site = scratchSite((s) => fs.appendFileSync(firstLesson(s), '\n\nSee [this](repo:checkpoints/99-nope/).\n'));
  checkFails(site, /repo link to missing path "checkpoints\/99-nope\/"/);
});

test('every project README is generated from the current lessons', () => {
  const run = () => execFileSync(process.execPath, ['scripts/checkpoint-readmes.mjs', '--check'], { cwd: SITE_DIR, encoding: 'utf8', stdio: 'pipe' });
  assert.doesNotThrow(run, 'run: cd site && node scripts/checkpoint-readmes.mjs');
  assert.match(run(), /9 project READMEs and the repository README are up to date/);
});
