// Builds the "setup sheet" solution diff shown at the bottom of every lab,
// straight from the starter/ and checkpoints/ folders, so it can never drift from the real code.
import fs from 'node:fs';
import path from 'node:path';
import { structuredPatch } from 'diff';
import { escapeHtml, highlightLines } from './markdown.mjs';

const INCLUDE = (rel) => rel === 'pom.xml' || rel === 'race.jvmopts' || rel === 'Dockerfile' || rel.startsWith('src/') || rel.startsWith('config/');

function walk(dir, base = dir, out = {}) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const rel = path.relative(base, full).split(path.sep).join('/');
    if (entry.isDirectory()) {
      if (['target', '.git', '.idea', 'node_modules'].includes(entry.name)) continue;
      walk(full, base, out);
    } else if (INCLUDE(rel)) {
      out[rel] = fs.readFileSync(full, 'utf8');
    }
  }
  return out;
}

const LANGS = { java: 'java', xml: 'xml', html: 'xml', yml: 'yaml', yaml: 'yaml', properties: 'properties', sql: 'sql', css: 'css', js: 'javascript', json: 'json' };
const langOf = (file) => LANGS[file.split('.').pop()] || 'plaintext';
const short = (p) => p.replace(/^src\/(main|test)\/java\/dev\/(pitwall|grandprix)\//, (m, kind) => `${kind}/…/`);

/** Count @Test methods in a project (shown as "tests at the end of this lab"). */
export function countTests(projectDir) {
  const files = walk(projectDir);
  let n = 0;
  for (const [rel, content] of Object.entries(files)) {
    if (rel.startsWith('src/test/') && rel.endsWith('.java')) n += (content.match(/@Test\b/g) || []).length;
  }
  return n;
}

export function computeDiff(rootDir, startRel, solutionRel) {
  const a = walk(path.join(rootDir, startRel));
  const b = walk(path.join(rootDir, solutionRel));
  const changes = [];
  const removed = Object.keys(a).filter((p) => !(p in b));
  const added = Object.keys(b).filter((p) => !(p in a));
  // pair up moves (same file name, different folder)
  for (const r of [...removed]) {
    const name = r.split('/').pop();
    const match = added.find((x) => x.split('/').pop() === name);
    if (match) {
      changes.push({ status: 'moved', from: r, path: match, before: a[r], after: b[match] });
      removed.splice(removed.indexOf(r), 1);
      added.splice(added.indexOf(match), 1);
    }
  }
  for (const p of Object.keys(b)) {
    if (p in a && a[p] !== b[p]) changes.push({ status: 'modified', path: p, before: a[p], after: b[p] });
  }
  for (const p of added) changes.push({ status: 'added', path: p, before: '', after: b[p] });
  for (const p of removed) changes.push({ status: 'deleted', path: p, before: a[p], after: '' });

  const order = (c) => (c.path.startsWith('src/main') ? 0 : c.path.startsWith('src/test') ? 1 : 2);
  changes.sort((x, y) => order(x) - order(y) || x.path.localeCompare(y.path));

  for (const c of changes) {
    const patch = structuredPatch(c.from || c.path, c.path, c.before, c.after, '', '', { context: 3 });
    c.hunks = patch.hunks;
    c.plus = 0;
    c.minus = 0;
    for (const h of patch.hunks) for (const l of h.lines) {
      if (l[0] === '+') c.plus++;
      else if (l[0] === '-') c.minus++;
    }
  }
  return changes.filter((c) => c.status !== 'moved' || c.plus + c.minus >= 0);
}

function renderFile(c) {
  const lang = langOf(c.path);
  const oldLines = highlightLines(c.before.replace(/\n$/, ''), lang);
  const newLines = highlightLines(c.after.replace(/\n$/, ''), lang);
  const rows = [];
  for (const h of c.hunks) {
    rows.push(`<span class="dl hunk">@@ −${h.oldStart},${h.oldLines} +${h.newStart},${h.newLines} @@</span>`);
    let o = h.oldStart - 1;
    let n = h.newStart - 1;
    for (const l of h.lines) {
      const sign = l[0];
      if (sign === '\\') continue;
      if (sign === '+') rows.push(`<span class="dl add"><span class="dm">+</span>${newLines[n++] || ' '}</span>`);
      else if (sign === '-') rows.push(`<span class="dl del"><span class="dm">−</span>${oldLines[o++] || ' '}</span>`);
      else { rows.push(`<span class="dl ctx"><span class="dm"> </span>${newLines[n] || ' '}</span>`); o++; n++; }
    }
  }
  const badge = { added: 'A', modified: 'M', deleted: 'D', moved: 'R' }[c.status];
  const label = c.status === 'moved'
    ? `${escapeHtml(short(c.from))} <span class="arrow">→</span> ${escapeHtml(short(c.path))}`
    : escapeHtml(short(c.path));
  const body = rows.length ? `<pre><code class="hljs">${rows.join('')}</code></pre>` : `<p class="diff-empty">Moved without changes.</p>`;
  return `<details class="diff-file"${c.status === 'deleted' ? '' : ' open'}><summary><span class="badge badge-${c.status}" title="${c.status}">${badge}</span>` +
    `<span class="diff-path">${label}</span><span class="diff-stat"><span class="p">+${c.plus}</span> <span class="m">−${c.minus}</span></span></summary>${body}</details>`;
}

export function renderSolution(rootDir, startRel, solutionRel, repoUrl, branch) {
  const changes = computeDiff(rootDir, startRel, solutionRel);
  const plus = changes.reduce((s, c) => s + c.plus, 0);
  const minus = changes.reduce((s, c) => s + c.minus, 0);
  const tree = `${repoUrl}/tree/${branch}/${solutionRel}`;
  return `<details class="recipe" id="solution"><summary><span class="recipe-icon" aria-hidden="true"></span>` +
    `<span class="recipe-text"><strong>Read the setup sheet</strong><small>Reference car · ${changes.length} file${changes.length === 1 ? '' : 's'} changed · <span class="p">+${plus}</span> <span class="m">−${minus}</span></small></span>` +
    `<span class="recipe-chevron" aria-hidden="true">▾</span></summary>` +
    `<div class="recipe-body"><p class="recipe-note">Drive it yourself first! This is the exact change from <code>${escapeHtml(startRel)}/</code> to ` +
    `<a href="${tree}" class="ext" target="_blank" rel="noopener"><code>${escapeHtml(solutionRel)}/</code></a>. Yours can differ and still be right, as long as the tests are green and the checksum hasn't moved.</p>` +
    changes.map(renderFile).join('') + `</div></details>`;
}
