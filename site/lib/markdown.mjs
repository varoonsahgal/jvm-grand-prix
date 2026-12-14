// Markdown → HTML for the JVM Grand Prix site.
// Extensions: race-control callouts (GitHub alert syntax), captioned figures, interactive task lists,
// titled + highlighted code blocks, Java-aware diff blocks, quick checks and "Pit Quiz" quizzes,
// {{key:…}} / {{menu:…}} IntelliJ chips, and lesson:/page:/repo: links.
import MarkdownIt from 'markdown-it';
import anchor from 'markdown-it-anchor';
import hljs from 'highlight.js';
import shortcuts from '../shortcuts.mjs';

export const CALLOUTS = {
  NOTE: { label: "Race Engineer's Note", icon: '🎧', cls: 'note' },
  TIP: { label: 'Pit Wall Secret', icon: '🤫', cls: 'tip' },
  IMPORTANT: { label: 'Pit Board', icon: '📋', cls: 'important' },
  WARNING: { label: 'Yellow Flag', icon: '⚠️', cls: 'warning' },
  CAUTION: { label: 'Red Flag: wait for the instructor', icon: '🚩', cls: 'caution' },
  TAKEAWAYS: { label: 'Debrief · Key Takeaways', icon: '🏁', cls: 'takeaways' },
  // Titled callouts: the rest of the marker's line is the title ("> [!HINT] Where does the garbage come from?").
  KEY: { label: 'Key idea', icon: '🔑', cls: 'key' },
  HINT: { label: 'Team radio', icon: '📻', cls: 'hint', fold: true },
  ANSWER: { label: 'Reference lap', icon: '🏁', cls: 'answer', fold: true },
  CHALLENGE: { label: 'Purple Sector', icon: '🟣', cls: 'challenge' },
};
const TITLED = new Set(['KEY', 'HINT', 'ANSWER', 'CHALLENGE']);

const LANG_ALIASES = { yml: 'yaml', console: 'bash', shell: 'bash', sh: 'bash', zsh: 'bash', ps: 'powershell', pwsh: 'powershell', cmd: 'dos', text: 'plaintext', txt: 'plaintext' };
const LANG_LABELS = { java: 'Java', xml: 'XML', bash: 'Terminal', console: 'Terminal', powershell: 'PowerShell', dos: 'Command Prompt', diff: 'Diff', json: 'JSON', plaintext: 'Text', text: 'Output', yaml: 'YAML', yml: 'YAML', properties: 'Properties', http: 'HTTP', sql: 'SQL', html: 'HTML', javascript: 'JavaScript', js: 'JavaScript', css: 'CSS' };

export const escapeHtml = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function slugify(s) {
  return String(s)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/<[^>]+>/g, '')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

/** Highlight code and split the HTML into lines, closing/reopening spans that cross line breaks. */
export function highlightLines(code, lang) {
  const language = LANG_ALIASES[lang] || lang;
  let html;
  if (language && hljs.getLanguage(language)) {
    html = hljs.highlight(code, { language, ignoreIllegals: true }).value;
  } else {
    html = escapeHtml(code);
  }
  const lines = [];
  const open = [];
  let current = '';
  const re = /(<span[^>]*>)|(<\/span>)|([^<]+)/g;
  let m;
  while ((m = re.exec(html))) {
    if (m[1]) {
      open.push(m[1]);
      current += m[1];
    } else if (m[2]) {
      open.pop();
      current += m[2];
    } else {
      const parts = m[3].split('\n');
      parts.forEach((part, i) => {
        if (i > 0) {
          current += '</span>'.repeat(open.length);
          lines.push(current);
          current = open.join('');
        }
        current += part;
      });
    }
  }
  lines.push(current);
  return lines;
}

function parseInfo(info) {
  const lang = (info.match(/^\S*/) || [''])[0];
  const attrs = {};
  const re = /(\w+)="([^"]*)"/g;
  let m;
  while ((m = re.exec(info))) attrs[m[1]] = m[2];
  return { lang, attrs };
}

// What the Copy button puts on the clipboard: the new side of a diff, only the commands of a
// console session (without the `$ ` prompt), or the block as written.
export function copyText(content, lang) {
  if (lang === 'diff') return content.split('\n').filter((l) => !l.startsWith('-') && !l.startsWith('@@')).map((l) => l.slice(1)).join('\n');
  if (lang === 'console' && /^\$ /m.test(content)) {
    const out = [];
    let cont = false;
    for (const line of content.split('\n')) {
      if (cont || line.startsWith('$ ')) {
        out.push(cont ? line : line.slice(2));
        cont = /\\$/.test(line);
      }
    }
    return out.join('\n') + '\n';
  }
  return content;
}

function codeBlock(md, content, lang, attrs) {
  const label = attrs.title || LANG_LABELS[lang] || (lang ? lang.toUpperCase() : 'Code');
  const isFile = Boolean(attrs.title);
  let body;
  if (lang === 'diff') {
    const codeLang = attrs.lang || 'java';
    body = content.replace(/\n$/, '').split('\n').map((line) => {
      const sign = line[0];
      const rest = line.slice(1);
      if (line.startsWith('@@')) return `<span class="dl hunk">${escapeHtml(line)}</span>`;
      const cls = sign === '+' ? 'add' : sign === '-' ? 'del' : 'ctx';
      const text = sign === '+' || sign === '-' || sign === ' ' ? rest : line;
      const hl = highlightLines(text, codeLang)[0];
      const mark = sign === '+' || sign === '-' ? sign : ' ';
      return `<span class="dl ${cls}"><span class="dm">${mark}</span>${hl || ' '}</span>`;
    }).join('');
  } else if (lang === 'console') {
    // `$ ` lines are commands (highlighted, prompt not selectable); a trailing `\` continues one.
    // Everything else is output, shown plain so an apostrophe in it isn't coloured as a string.
    let cont = false;
    body = content.replace(/\n$/, '').split('\n').map((line) => {
      if (cont || line.startsWith('$ ')) {
        const prompt = cont ? '' : '<span class="prompt">$ </span>';
        const cmd = cont ? line : line.slice(2);
        cont = /\\$/.test(line);
        return `<span class="cl cmd">${prompt}${highlightLines(cmd, 'bash')[0] || ' '}</span>`;
      }
      return `<span class="cl out">${escapeHtml(line) || ' '}</span>`;
    }).join('');
  } else {
    body = highlightLines(content.replace(/\n$/, ''), lang).map((l) => `<span class="cl">${l || ' '}</span>`).join('');
  }
  const icon = isFile ? '📄' : lang === 'console' || lang === 'bash' || lang === 'shell' ? '❯' : '';
  return `<div class="code${lang === 'diff' ? ' code-diff' : ''}" data-lang="${escapeHtml(lang)}">` +
    `<div class="code-head"><span class="code-title${isFile ? ' is-file' : ''}">${icon ? `<span class="code-icon" aria-hidden="true">${icon}</span>` : ''}${escapeHtml(label)}</span>` +
    `<button class="copy" type="button" aria-label="Copy code">Copy</button></div>` +
    `<pre><code class="hljs">${body}</code></pre>` +
    `<textarea class="code-raw" hidden>${escapeHtml(copyText(content, lang))}</textarea></div>`;
}

function renderQuiz(md, content, env) {
  const questions = [];
  let q = null;
  for (const raw of content.split('\n')) {
    const line = raw.trimEnd();
    if (!line.trim()) continue;
    const tag = line[0];
    const text = line.slice(1).trim();
    if (tag === '?') {
      q = { prompt: text, options: [], explain: [] };
      questions.push(q);
    } else if (!q) {
      throw new Error(`Quiz line before the first "?" question: ${line}`);
    } else if (tag === '+' || tag === '-') {
      q.options.push({ text, correct: tag === '+' });
    } else if (tag === '>') {
      q.explain.push(text);
    } else {
      // continuation of the prompt
      if (!q.options.length) q.prompt += ' ' + line.trim();
      else q.explain.push(line.trim());
    }
  }
  env.quizzes = (env.quizzes || 0) + 1;
  const qid = env.quizzes;
  const items = questions.map((qq, i) => {
    const correct = qq.options.filter((o) => o.correct).length;
    if (correct !== 1) throw new Error(`Quiz question needs exactly one correct (+) answer but has ${correct}: ${qq.prompt}`);
    if (qq.options.length < 2) throw new Error(`Quiz question needs at least two answers: ${qq.prompt}`);
    if (qq.options.length > 7) throw new Error(`Quiz question has more than seven answers: ${qq.prompt}`);
    const opts = qq.options.map((o, j) =>
      `<button type="button" class="quiz-opt" data-correct="${o.correct}"><span class="quiz-letter">${'ABCDEFG'[j]}</span><span>${md.renderInline(o.text)}</span></button>`).join('');
    return `<li class="quiz-q" data-q="${qid}-${i}"><div class="quiz-prompt">${md.renderInline(qq.prompt)}</div>` +
      `<div class="quiz-opts">${opts}</div>` +
      `<div class="quiz-explain" hidden><span class="quiz-verdict"></span> ${md.renderInline(qq.explain.join(' '))}</div></li>`;
  }).join('');
  // One question: an in-flow quick check right after the step that teaches it. Several: the end-of-lesson Pit Quiz.
  if (questions.length === 1) {
    return `<section class="quiz quiz-quick" aria-label="Quick check">` +
      `<header class="quiz-head"><span class="quiz-badge" aria-hidden="true">🟢</span><div><strong>Quick check</strong></div>` +
      `<span class="quiz-score" aria-live="polite"></span></header><ol class="quiz-list">${items}</ol></section>`;
  }
  return `<section class="quiz" aria-label="Pit Quiz">` +
    `<header class="quiz-head"><span class="quiz-badge" aria-hidden="true">🏁</span><div><strong>Pit Quiz</strong><small>${questions.length} questions</small></div>` +
    `<span class="quiz-score" aria-live="polite"></span></header><ol class="quiz-list">${items}</ol>` +
    `<footer class="quiz-foot"><button type="button" class="quiz-reset">↺ Another lap</button></footer></section>`;
}

function calloutsPlugin(md) {
  md.core.ruler.after('block', 'cafe_callouts', (state) => {
    const tokens = state.tokens;
    for (let i = 0; i < tokens.length; i++) {
      if (tokens[i].type !== 'blockquote_open') continue;
      const inline = tokens[i + 2];
      if (!inline || inline.type !== 'inline') continue;
      // The marker and the rest of its own line (spaces only, not the line break)
      const m = inline.content.match(new RegExp(`^\\[!(${Object.keys(CALLOUTS).join('|')})\\][ \\t]*`, 'i'));
      if (!m) continue;
      const kind = m[1].toUpperCase();
      inline.content = inline.content.slice(m[0].length);
      tokens[i].meta = { callout: kind };
      // Any text after the marker on its own line is a title: required for a challenge, optional elsewhere
      // ("> [!NOTE] Noisy numbers"). GitHub's alert syntax keeps the marker alone, so this never eats body text.
      if (!TITLED.has(kind) && inline.content.startsWith('\n')) inline.content = inline.content.slice(1);
      else {
        // the rest of the first line is the title; the paragraph keeps any following lines
        const nl = inline.content.indexOf('\n');
        const title = (nl === -1 ? inline.content : inline.content.slice(0, nl)).trim();
        inline.content = nl === -1 ? '' : inline.content.slice(nl + 1);
        tokens[i].meta.title = title;
        if (kind === 'CHALLENGE') {
          if (!title) throw new Error('A [!CHALLENGE] needs a title on its first line.');
          state.env.challenges = (state.env.challenges || 0) + 1;
          tokens[i].meta.n = state.env.challenges;
        }
      }
      let depth = 0;
      for (let j = i; j < tokens.length; j++) {
        if (tokens[j].type === 'blockquote_open') depth++;
        if (tokens[j].type === 'blockquote_close' && --depth === 0) {
          tokens[j].meta = { callout: kind };
          break;
        }
      }
      if (!inline.content.trim()) {
        // the marker sat alone on its line: hide the now-empty paragraph
        tokens[i + 1].hidden = true;
        tokens[i + 3].hidden = true;
        inline.content = '';
      }
    }
  });
  const openDefault = md.renderer.rules.blockquote_open || ((t, i, o, e, s) => s.renderToken(t, i, o));
  const closeDefault = md.renderer.rules.blockquote_close || ((t, i, o, e, s) => s.renderToken(t, i, o));
  md.renderer.rules.blockquote_open = (tokens, idx, opts, env, self) => {
    const c = tokens[idx].meta && tokens[idx].meta.callout;
    if (!c) return openDefault(tokens, idx, opts, env, self);
    const info = CALLOUTS[c];
    const { title, n } = tokens[idx].meta;
    const sub = title ? `<span class="callout-sub">${md.renderInline(title)}</span>` : '';
    const icon = `<span class="callout-icon" aria-hidden="true">${info.icon}</span>`;
    if (info.fold) {
      return `<details class="callout callout-${info.cls}"><summary class="callout-title">${icon}<span class="callout-label">${info.label}</span>${sub}</summary><div class="callout-body">`;
    }
    if (c === 'CHALLENGE') {
      return `<section class="callout callout-challenge" id="double-shot-${n}"><div class="callout-title">${icon}<span class="callout-label">${info.label} ${n}</span>${sub}` +
        `<label class="dbl-done"><input type="checkbox" data-challenge="${n}"><span>Sector done</span></label></div><div class="callout-body">`;
    }
    if (c === 'KEY') {
      return `<aside class="callout callout-key"><div class="callout-title">${icon}<span class="callout-label">${info.label}</span>${sub}</div><div class="callout-body">`;
    }
    const label = sub ? `<span class="callout-label">${info.label}</span>${sub}` : info.label;
    return `<aside class="callout callout-${info.cls}"><div class="callout-title">${icon}${label}</div><div class="callout-body">`;
  };
  md.renderer.rules.blockquote_close = (tokens, idx, opts, env, self) => {
    const c = tokens[idx].meta && tokens[idx].meta.callout;
    if (!c) return closeDefault(tokens, idx, opts, env, self);
    const info = CALLOUTS[c];
    return info.fold ? `</div></details>` : c === 'CHALLENGE' ? `</div></section>` : `</div></aside>`;
  };
}

/** "## Step 3: Inject the parts" → a numbered badge. Runs after markdown-it-anchor, so the id still says step-3-…. */
function stepsPlugin(md) {
  md.core.ruler.after('anchor', 'cafe_steps', (state) => {
    const tokens = state.tokens;
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i];
      if (t.type !== 'heading_open' || t.tag !== 'h2') continue;
      const inline = tokens[i + 1];
      const first = inline.children && inline.children[0];
      const m = first && first.type === 'text' && first.content.match(/^Step (\d+):\s+/);
      if (!m) continue;
      t.attrJoin('class', 'step-h');
      first.content = first.content.slice(m[0].length);
      const badge = new state.Token('html_inline', '', 0);
      badge.content = `<span class="step-no" aria-hidden="true"><small>Step</small>${m[1]}</span><span class="sr">Step ${m[1]}: </span>`;
      inline.children.unshift(badge);
    }
  });
}

function figuresAndTasksPlugin(md) {
  md.core.ruler.after('inline', 'cafe_figures_tasks', (state) => {
    const tokens = state.tokens;
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i];
      if (t.type !== 'inline' || !t.children) continue;
      // Figures: a paragraph containing only an image
      const kids = t.children.filter((c) => !(c.type === 'text' && !c.content.trim()) && c.type !== 'softbreak');
      if (kids.length === 1 && kids[0].type === 'image' && tokens[i - 1] && tokens[i - 1].type === 'paragraph_open') {
        tokens[i - 1].hidden = true;
        tokens[i + 1].hidden = true;
        kids[0].meta = { figure: true };
        t.children = kids;
      }
      // Task lists: "[ ] " or "[x] " at the start of a list item
      if (tokens[i - 1] && tokens[i - 1].type === 'paragraph_open' && tokens[i - 2] && tokens[i - 2].type === 'list_item_open') {
        const first = t.children[0];
        const m = first && first.type === 'text' && first.content.match(/^\[([ xX])\]\s+/);
        if (m) {
          first.content = first.content.slice(m[0].length);
          state.env.tasks = (state.env.tasks || 0) + 1;
          const box = new state.Token('html_inline', '', 0);
          box.content = `<input type="checkbox" class="task-box" data-task="${state.env.tasks}"${m[1] !== ' ' ? ' checked' : ''} aria-label="Mark as done">`;
          t.children.unshift(box);
          tokens[i - 2].attrJoin('class', 'task-item');
          // mark the enclosing list
          for (let j = i - 3; j >= 0; j--) {
            if ((tokens[j].type === 'bullet_list_open' || tokens[j].type === 'ordered_list_open') && tokens[j].level === tokens[i - 2].level - 1) {
              if (!(tokens[j].attrGet('class') || '').split(' ').includes('task-list')) tokens[j].attrJoin('class', 'task-list');
              break;
            }
          }
        }
      }
    }
  });
  md.renderer.rules.image = (tokens, idx, opts, env, self) => {
    const t = tokens[idx];
    const src = t.attrGet('src');
    const alt = self.renderInlineAsText(t.children, opts, env);
    const title = t.attrGet('title');
    const kind = src.includes('/screenshots/') ? 'shot' : src.includes('/diagrams/') ? 'diagram' : 'image';
    const img = `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" loading="lazy" decoding="async">`;
    if (t.meta && t.meta.figure) {
      return `<figure class="fig fig-${kind}"><a class="zoom" href="${escapeHtml(src)}" aria-label="Open full size: ${escapeHtml(alt)}">${img}</a>` +
        (title ? `<figcaption>${md.renderInline(title)}</figcaption>` : '') + `</figure>`;
    }
    return img;
  };
}

export function createMarkdown({ resolveHref }) {
  const md = new MarkdownIt({ html: true, linkify: false, typographer: true });

  md.use(anchor, {
    level: [2, 3],
    slugify,
    permalink: anchor.permalink.linkInsideHeader({ symbol: '#', placement: 'after', class: 'anchor', ariaHidden: true }),
    callback: (token, { slug, title }) => {
      // collected into env by the renderer wrapper below
      token.meta = { ...(token.meta || {}), slug, title };
    },
  });
  calloutsPlugin(md);
  figuresAndTasksPlugin(md);
  stepsPlugin(md);

  md.renderer.rules.fence = (tokens, idx, opts, env) => {
    const t = tokens[idx];
    const { lang, attrs } = parseInfo(t.info.trim());
    if (lang === 'quiz') return renderQuiz(md, t.content, env);
    return codeBlock(md, t.content, lang, attrs);
  };
  md.renderer.rules.code_block = (tokens, idx) => codeBlock(md, tokens[idx].content, 'text', {});

  md.renderer.rules.table_open = () => '<div class="table-wrap"><table>';
  md.renderer.rules.table_close = () => '</table></div>';

  const linkOpen = md.renderer.rules.link_open || ((t, i, o, e, s) => s.renderToken(t, i, o));
  md.renderer.rules.link_open = (tokens, idx, opts, env, self) => {
    const t = tokens[idx];
    const href = t.attrGet('href') || '';
    const resolved = resolveHref(href, env);
    t.attrSet('href', resolved.href);
    if (resolved.external) {
      t.attrSet('target', '_blank');
      t.attrSet('rel', 'noopener');
      t.attrJoin('class', 'ext');
    }
    if (resolved.repo) t.attrJoin('class', 'repo-link');
    return linkOpen(tokens, idx, opts, env, self);
  };

  return {
    render(src, env = {}) {
      const tokens = md.parse(src, env);
      env.toc = tokens
        .filter((t) => t.type === 'heading_open' && t.meta && t.meta.slug)
        .map((t) => ({ level: Number(t.tag[1]), slug: t.meta.slug, title: t.meta.title }));
      let html = md.renderer.render(tokens, md.options, env);
      html = expandChips(html);
      return html;
    },
    renderInline: (s) => md.renderInline(s),
  };
}

/** {{key:name}} and {{menu:A > B > C}} → OS-aware chips (CSS shows the one matching html[data-os]). */
export function expandChips(html) {
  return html
    .replace(/\{\{key:([a-z-]+)\}\}/g, (all, name) => {
      const k = shortcuts[name];
      if (!k) throw new Error(`Unknown shortcut {{key:${name}}}. Add it to site/shortcuts.mjs.`);
      return `<span class="keys" title="${escapeHtml(k.name)}"><kbd class="os-mac">${escapeHtml(k.mac)}</kbd><kbd class="os-win">${escapeHtml(k.win)}</kbd></span>`;
    })
    .replace(/\{\{menu:([^}]+)\}\}/g, (all, path) => {
      const items = path.split(/\s*(?:>|&gt;|›)\s*/).map((s) => s.trim()).filter(Boolean);
      const crumbs = (list) => list.map((s) => `<span class="menu-item">${s}</span>`).join('<span class="menu-sep" aria-hidden="true">›</span>');
      if (items[0] && /^settings(…|\.\.\.)?$/i.test(items[0])) {
        const rest = items.slice(1);
        return `<span class="menu os-mac">${crumbs(['IntelliJ IDEA', 'Settings…', ...rest])}</span>` +
          `<span class="menu os-win">${crumbs(['File', 'Settings…', ...rest])}</span>`;
      }
      return `<span class="menu">${crumbs(items)}</span>`;
    });
}
