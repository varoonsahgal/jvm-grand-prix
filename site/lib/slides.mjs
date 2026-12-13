// Slide decks: one Markdown file per day in content/slides/, rendered with the same Markdown engine as the lessons.
//
// A deck is split into slides by a line that is exactly `---` (outside code fences). Inside a slide:
//   <!-- .layout .other -->   on the first line: classes for the slide (see CONTENT_GUIDE.md, "Slides")
//   |||                       starts the next column of a two- or three-column slide
//   ???                       everything after it is speaker notes (shown with N and in the presenter view)
import fs from 'node:fs';
import path from 'node:path';
import matter from 'gray-matter';

export const LAYOUTS = new Set([
  'cover', 'section', 'big', 'chalk', 'split', 'thirds', 'code', 'image', 'quiz', 'lab', 'takeaways', 'break', 'steps', 'center', 'end',
]);

/** Splits text into chunks on lines matching `sep`, ignoring lines inside ``` or ~~~ fences. */
export function splitOutsideFences(text, sep) {
  const chunks = [[]];
  let fence = null;
  for (const line of text.split('\n')) {
    const m = line.match(/^\s*(```+|~~~+)/);
    if (m) {
      if (!fence) fence = m[1];
      else if (line.trim().startsWith(fence)) fence = null;
    }
    if (!fence && sep.test(line)) chunks.push([]);
    else chunks.at(-1).push(line);
  }
  return chunks.map((c) => c.join('\n'));
}

/** Parses one deck file into its front matter and slides: { classes, columns: [markdown], notes }. */
export function parseDeck(source) {
  const { data, content } = matter(source);
  const slides = splitOutsideFences(content, /^---\s*$/).map((chunk) => {
    let body = chunk.replace(/^\s*\n/, '');
    let classes = [];
    const m = body.match(/^\s*<!--\s*((?:\.[\w-]+\s*)+)-->\s*\n?/);
    if (m) {
      classes = m[1].trim().split(/\s+/).map((c) => c.slice(1));
      body = body.slice(m[0].length);
    }
    const [main, ...notes] = splitOutsideFences(body, /^\?\?\?\s*$/);
    const columns = splitOutsideFences(main, /^\|\|\|\s*$/);
    return { classes, columns, notes: notes.join('\n').trim() };
  }).filter((s) => s.columns.some((c) => c.trim()) || s.classes.length);
  return { data, slides };
}

export function loadDecks(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => f.endsWith('.md')).sort().map((f) => {
    const file = path.join(dir, f);
    const { data, slides } = parseDeck(fs.readFileSync(file, 'utf8'));
    return { ...data, slug: data.slug || path.basename(f, '.md'), file, slides };
  });
}

/**
 * A quiz slide is a question, a list of options with exactly one ending in `{correct}`, and an optional explanation
 * after the list. The explanation and the right answer stay hidden until the presenter presses → once more.
 */
function quiz(html, at, errors) {
  const marks = html.split(' {correct}').length - 1;
  if (marks !== 1) {
    errors.push(`${at}: a quiz slide needs exactly one option ending in " {correct}" (found ${marks})`);
    return html;
  }
  const i = html.indexOf(' {correct}');
  const li = html.lastIndexOf('<li', i);
  html = html.slice(0, li) + '<li class="is-answer"' + html.slice(li + 3, i) + html.slice(i + ' {correct}'.length);
  const end = html.search(/<\/(ol|ul)>/);
  const close = html.slice(end).match(/^<\/(ol|ul)>/)[0];
  const after = html.slice(end + close.length).trim();
  return html.slice(0, end + close.length) + (after ? `<div class="quiz-why">${after}</div>` : '');
}

/**
 * Renders a deck's slides to HTML with the site's Markdown engine. Problems (unknown layouts, empty slides) go to
 * `errors` with the file and slide number, so `node build.mjs --check` points at them.
 */
export function renderSlides(deck, md, where, errors) {
  return deck.slides.map((slide, i) => {
    const at = `${where} slide ${i + 1}`;
    for (const c of slide.classes) if (!LAYOUTS.has(c)) errors.push(`${at}: unknown slide layout ".${c}"`);
    const env = { where: at };
    let cols = slide.columns.map((c) => md.render(c, env));
    if (slide.classes.includes('quiz')) cols = cols.map((c) => quiz(c, at, errors));
    // a heading at the top of the first column belongs to the whole slide
    let lead = '';
    if (cols.length > 1) {
      const h = cols[0].match(/^\s*<h2[\s\S]*?<\/h2>/);
      if (h) { lead = h[0]; cols[0] = cols[0].slice(h[0].length); }
    }
    const body = cols.length > 1
      ? `${lead}<div class="cols cols-${cols.length}">${cols.map((c) => `<div class="col">${c}</div>`).join('')}</div>`
      : cols[0];
    if (!body.replace(/<[^>]+>/g, '').trim() && !/<img|<svg/.test(body) && !slide.classes.includes('break')) errors.push(`${at}: empty slide`);
    for (const leak of ['|||', '???', '<!-- .']) if (body.includes(leak)) errors.push(`${at}: "${leak}" leaked into the slide (it must be on a line of its own)`);
    const notes = slide.notes ? md.render(slide.notes, env) : '';
    return { classes: slide.classes, html: body, notes };
  });
}
