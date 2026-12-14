// Unit tests for the Markdown engine (lib/markdown.mjs): every extension the lessons rely on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMarkdown, expandChips, slugify, CALLOUTS } from '../lib/markdown.mjs';

const md = createMarkdown({
  resolveHref: (href) => {
    if (href.startsWith('lesson:')) return { href: `/lessons/${href.slice(7)}/` };
    return { href, external: /^https?:/.test(href) };
  },
});
const render = (src) => { const env = {}; return { html: md.render(src, env), env }; };

test('every callout type renders with its themed label and class', () => {
  for (const [type, { label, cls, fold }] of Object.entries(CALLOUTS)) {
    const { html } = render(`> [!${type}] A title\n> Some **text**.`);
    const tag = fold ? 'details' : type === 'CHALLENGE' ? 'section' : 'aside';
    assert.match(html, new RegExp(`<${tag} class="callout callout-${cls}"`), type);
    assert.ok(html.includes(label.replace(/'/g, '&#39;')) || html.includes(label), `${type} label`);
    assert.match(html, /<strong>text<\/strong>/);
  }
});

test('hints and answers fold away, with the rest of the marker line as their title', () => {
  const { html } = render('> [!HINT] Where does the `Grinder` come from?\n> Look at **RoasteryConfig**.');
  assert.match(html, /^<details class="callout callout-hint"><summary class="callout-title">/);
  assert.match(html, /<span class="callout-label">Team radio<\/span><span class="callout-sub">Where does the <code>Grinder<\/code> come from\?<\/span><\/summary>/);
  assert.match(html, /<div class="callout-body"><p>Look at <strong>RoasteryConfig<\/strong>.<\/p>\n<\/div><\/details>/);
  const answer = render('> [!ANSWER]\n> ```java\n> class A {}\n> ```').html;
  assert.match(answer, /^<details class="callout callout-answer"><summary class="callout-title">.*Reference lap<\/span><\/summary>/);
  assert.match(answer, /<div class="code" data-lang="java">/);
});

test('challenges are numbered cards with a "Sector done" switch, and can hold hints', () => {
  const src = '> [!CHALLENGE] Two blends\n> Do it.\n>\n> > [!HINT] First\n> > Look.\n\n> [!CHALLENGE] Three blends\n> Again.';
  const { html, env } = render(src);
  assert.equal(env.challenges, 2);
  assert.match(html, /<section class="callout callout-challenge" id="double-shot-1">.*Purple Sector 1<\/span><span class="callout-sub">Two blends<\/span><label class="dbl-done"><input type="checkbox" data-challenge="1">/);
  assert.match(html, /<p>Do it.<\/p>\n<details class="callout callout-hint">[\s\S]*<\/details><\/div><\/section>/);
  assert.match(html, /id="double-shot-2">.*Purple Sector 2<\/span><span class="callout-sub">Three blends<\/span>/);
  assert.throws(() => render('> [!CHALLENGE]\n> No title.'), /needs a title/);
});

test('"Step N:" headings get a numbered badge but keep their anchor and TOC title', () => {
  const { html, env } = render('## Step 3: Inject the `Grinder`\n\n## Not a step');
  assert.match(html, /<h2 id="step-3-inject-the-grinder" tabindex="-1" class="step-h"><span class="step-no" aria-hidden="true"><small>Step<\/small>3<\/span><span class="sr">Step 3: <\/span>Inject the <code>Grinder<\/code>/);
  assert.match(html, /<h2 id="not-a-step" tabindex="-1">Not a step/);
  assert.deepEqual(env.toc.map((t) => t.title), ['Step 3: Inject the Grinder', 'Not a step']);
});

test('a plain blockquote stays a blockquote', () => {
  assert.match(render('> Just a quote').html, /^<blockquote>/);
});

test('takeaways render as a list inside the To Go callout', () => {
  const { html } = render('> [!TAKEAWAYS]\n> - **Lead** point\n> - Second');
  assert.match(html, /callout-takeaways[\s\S]*<li><strong>Lead<\/strong> point<\/li>[\s\S]*<li>Second<\/li>/);
});

test('task lists get numbered checkboxes and a single task-list class', () => {
  const { html, env } = render('- [ ] first\n- [x] second');
  assert.equal((html.match(/class="task-box"/g) || []).length, 2);
  assert.match(html, /data-task="1"/);
  assert.match(html, /data-task="2" checked/);
  assert.match(html, /<ul class="task-list">/);
  assert.equal(env.tasks, 2);
});

test('images with a title become zoomable figures with captions', () => {
  const { html } = render('![Alt text](/assets/img/screenshots/x.png "A *caption*")');
  assert.match(html, /<figure class="fig fig-shot"><a class="zoom" href="\/assets\/img\/screenshots\/x.png"/);
  assert.match(html, /<figcaption>A <em>caption<\/em><\/figcaption>/);
  assert.match(html, /loading="lazy"/);
});

test('code blocks get a title, a copy button and the raw text for copying', () => {
  const { html } = render('```java title="Grinder.java"\nint a = 1 < 2 ? 1 : 0;\n```');
  assert.match(html, /<span class="code-title is-file">.*Grinder\.java<\/span>/);
  assert.match(html, /<button class="copy"/);
  assert.match(html, /<textarea class="code-raw" hidden>int a = 1 &lt; 2 \? 1 : 0;\n<\/textarea>/);
  assert.match(html, /class="hljs-type">int<\/span>/);
});

test('diff blocks mark added and removed lines and copy only the new code', () => {
  const { html } = render('```diff\n-old();\n+fresh();\n same();\n```');
  assert.match(html, /<span class="dl del"><span class="dm">-<\/span>/);
  assert.match(html, /<span class="dl add"><span class="dm">\+<\/span>/);
  const raw = html.match(/<textarea class="code-raw" hidden>([\s\S]*?)<\/textarea>/)[1];
  assert.equal(raw, 'fresh();\nsame();\n');
});

test('console blocks highlight commands, keep output plain and copy only the commands', () => {
  const { html } = render("```console\n$ ./mvnw -q \\\n    compile exec:java\nToday's beans: Ethiopia\n$ ls\n```");
  assert.match(html, /<span class="cl cmd"><span class="prompt">\$ <\/span>\.\/mvnw -q \\<\/span>/);
  assert.match(html, /<span class="cl cmd">    compile /, 'a trailing backslash continues the command');
  assert.match(html, /<span class="cl out">Today's beans: Ethiopia<\/span>/);
  const raw = html.match(/<textarea class="code-raw" hidden>([\s\S]*?)<\/textarea>/)[1];
  assert.equal(raw, './mvnw -q \\\n    compile exec:java\nls\n');
});

test('a console block with no prompt copies as written', () => {
  const { html } = render('```console\nTotal: 10.10\n```');
  assert.match(html, /<textarea class="code-raw" hidden>Total: 10\.10\n<\/textarea>/);
});

test('callouts and quizzes wear the race-weekend labels', () => {
  assert.match(render('> [!TIP]\n> x').html, /Pit Wall Secret/);
  assert.match(render('> [!IMPORTANT]\n> x').html, /Pit Board/);
  assert.match(render('> [!TAKEAWAYS]\n> - x').html, /Debrief · Key Takeaways/);
  assert.match(render('```quiz\n? Q\n+ A\n- B\n```').html, /Quick check/);
  assert.match(render('```quiz\n? Q\n+ A\n- B\n? R\n+ A\n- B\n? S\n+ A\n- B\n```').html, /Pit Quiz[\s\S]*Another lap/);
});

test('quizzes render questions, options and hidden explanations', () => {
  const { html, env } = render('```quiz\n? Which?\n- Wrong\n+ Right\n> Because **reasons**.\n? Again?\n+ Yes\n- No\n```');
  assert.equal(env.quizzes, 1);
  assert.equal((html.match(/class="quiz-q"/g) || []).length, 2);
  assert.match(html, /data-correct="true"><span class="quiz-letter">B<\/span><span>Right<\/span>/);
  assert.match(html, /<div class="quiz-explain" hidden><span class="quiz-verdict"><\/span> Because <strong>reasons<\/strong>\.<\/div>/);
  assert.match(html, /2 questions/);
});

test('a quiz question must have exactly one correct answer', () => {
  assert.throws(() => render('```quiz\n? Which?\n- A\n- B\n```'), /exactly one correct/);
  assert.throws(() => render('```quiz\n? Which?\n+ A\n+ B\n```'), /exactly one correct/);
  assert.throws(() => render('```quiz\n? Which?\n+ A\n```'), /at least two answers/);
  assert.throws(() => render('```quiz\n- A\n```'), /before the first "\?"/);
});

test('headings get stable anchors and feed the table of contents', () => {
  const { html, env } = render('## Step 1: Check the safety net\n\n### Why `final`?');
  assert.match(html, /<h2 id="step-1-check-the-safety-net"/);
  assert.deepEqual(env.toc.map((t) => [t.level, t.slug]), [[2, 'step-1-check-the-safety-net'], [3, 'why-final']]);
});

test('slugify keeps letters and numbers and drops punctuation and accents', () => {
  assert.equal(slugify('Beans & Brews: Part B!'), 'beans-brews-part-b');
  assert.equal(slugify('Café   au lait'), 'cafe-au-lait');
});

test('lesson links resolve and external links open in a new tab', () => {
  const { html } = render('[next](lesson:foo) and [web](https://example.com)');
  assert.match(html, /<a href="\/lessons\/foo\/">next<\/a>/);
  assert.match(html, /<a href="https:\/\/example.com" target="_blank" rel="noopener" class="ext">web<\/a>/);
});

test('shortcut chips show both Mac and Windows keys', () => {
  const html = expandChips('Press {{key:run}}');
  assert.match(html, /<kbd class="os-mac">[^<]+<\/kbd><kbd class="os-win">[^<]+<\/kbd>/);
});

test('an unknown shortcut fails loudly', () => {
  assert.throws(() => expandChips('{{key:no-such-key}}'), /Unknown shortcut \{\{key:no-such-key\}\}/);
});

test('menu paths become breadcrumbs, with Settings adapted per OS', () => {
  const html = expandChips('{{menu:Settings > Editor > Inspections}}');
  assert.match(html, /class="menu os-mac"><span class="menu-item">IntelliJ IDEA<\/span>/);
  assert.match(html, /class="menu os-win"><span class="menu-item">File<\/span>/);
  assert.match(html, /<span class="menu-item">Inspections<\/span>/);
});

test('a plain callout can carry a title on its marker line', () => {
  const { html } = render('> [!NOTE] Noisy numbers\n> Run it twice.');
  assert.match(html, /<span class="callout-label">[^<]+<\/span><span class="callout-sub">Noisy numbers<\/span>/);
  assert.match(html, /<div class="callout-body"><p>Run it twice\.<\/p>/);
  const plain = render('> [!NOTE]\n> Run it twice.').html;
  assert.doesNotMatch(plain, /callout-sub/);
  assert.match(plain, /<div class="callout-body"><p>Run it twice\.<\/p>/);
});
