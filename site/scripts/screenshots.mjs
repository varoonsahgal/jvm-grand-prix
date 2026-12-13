#!/usr/bin/env node
// Regenerates the course screenshots from REAL runs. Every terminal shot runs its command for real in
// the given project folder and renders the captured output (ANSI colours included) in a terminal window.
//
//   cd site && node scripts/screenshots.mjs                 # every shot
//   cd site && node scripts/screenshots.mjs starter-receipt # only shots whose name starts with these words
//
// Add a shot by adding an entry to SHOTS. Needs Chrome (set CHROME_PATH if it's not in a usual place).
import { execSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { chromePath } from '../test/helpers/site.mjs';

const SITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = path.resolve(SITE, '..');
const OUT = path.join(SITE, 'assets', 'img', 'screenshots');

/**
 * name:    output file name (without .png)
 * cwd:     project folder, relative to the repo root
 * cmd:     the command to run (shown after the prompt, and executed with bash)
 * show:    the command text to display, if it should differ from cmd (e.g. hide a -D flag added for colour)
 * title:   window title
 * keep:    optional (lines) => lines, to trim the output to the interesting part
 * cols:    terminal width in characters (default 80)
 * app:     optional { args: '--some.property=x' }: package the project, start the jar on a free port and wait
 *          for /actuator/health (checkpoint 08 on) before running cmd, which sees the port as $PORT; the
 *          app is stopped afterwards. Use `show` to display the command with the usual port 8080.
 * allowFail: true to capture the output of a command that is expected to fail
 */
const SHOTS = [
  {
    name: 'starter-receipt', cwd: 'starter', title: 'starter: plain Java',
    cmd: './mvnw -q compile exec:java',
    keep: (lines) => lines.slice(0, lines.findIndex((l, i) => i > 3 && l.startsWith('====') && lines[i + 1] === '') + 1),
    cols: 56,
  },
  {
    name: 'dark-roast-profile', cwd: 'checkpoints/03-properties-profiles', title: 'checkpoint 03: the dark-roast profile',
    cmd: './mvnw -q compile exec:java -Dspring.profiles.active=dark-roast',
    keep: (lines) => lines.slice(0, lines.findIndex((l, i) => i > 4 && l.startsWith('====') && lines[i + 1] === '') + 1),
    cols: 88,
  },
  {
    name: 'lifecycle-callbacks', cwd: 'checkpoints/04-scopes-lifecycle', title: 'checkpoint 04: opening and closing time',
    cmd: './mvnw -q compile exec:java',
    keep: (lines) => [...lines.slice(0, 3), '   ⋮   (two receipts)', ...lines.slice(-2)],
    cols: 80,
  },
  {
    // Lab 1.3: the first "all green" students see once the container wires the roastery.
    name: 'java-config-tests', cwd: 'checkpoints/01-java-config', title: 'checkpoint 01: 25 green tests',
    cmd: './mvnw test -Dstyle.color=always', show: './mvnw test',
    keep: (lines) => {
      const from = lines.findIndex((l) => l.includes('Results:'));
      const to = lines.findIndex((l) => l.includes('BUILD SUCCESS'));
      return ['   ⋮   (compiling, then running every test class)', ...lines.slice(from, to + 2)];
    },
    cols: 80,
  },
];

const PALETTE = ['#2b2420', '#e0685a', '#8fbf6a', '#e6b450', '#6fa8dc', '#c792ea', '#5ccfe6', '#e8ddd0'];
const BRIGHT = ['#7d6b5d', '#ff8a7a', '#b5e08a', '#ffd479', '#9cc8ff', '#e0b3ff', '#8ff0ff', '#fffaf2'];
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** ANSI SGR colours → HTML spans (enough for Maven and Spring Boot logs). */
function ansiToHtml(text) {
  let out = '', fg = null, bold = false, faint = false, open = false;
  const parts = text.split(/\x1b\[([\d;]*)m/);
  parts.forEach((part, i) => {
    if (i % 2 === 1) {
      const codes = part === '' ? [0] : part.split(';').map(Number);
      for (let j = 0; j < codes.length; j++) {
        const c = codes[j];
        if (c === 0) { fg = null; bold = false; faint = false; }
        else if (c === 1) bold = true;
        else if (c === 2) faint = true;
        else if (c === 22) { bold = false; faint = false; }
        else if (c >= 30 && c <= 37) fg = PALETTE[c - 30];
        else if (c >= 90 && c <= 97) fg = BRIGHT[c - 90];
        else if (c === 39) fg = null;
        else if (c === 38 && codes[j + 1] === 5) { const n = codes[j + 2]; fg = n < 8 ? PALETTE[n] : n < 16 ? BRIGHT[n - 8] : null; j += 2; }
      }
      return;
    }
    if (!part) return;
    const style = `${fg ? `color:${fg};` : ''}${bold ? 'font-weight:700;' : ''}${faint ? 'opacity:.65;' : ''}`;
    out += style ? `<span style="${style}">${esc(part)}</span>` : esc(part);
    open = open || Boolean(style);
  });
  return out;
}

function terminalPage({ title, prompt, command, body, cols }) {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
  @font-face { font-family: Mono; src: local('JetBrains Mono'), local('Menlo'), local('DejaVu Sans Mono'); }
  html, body { margin: 0; background: transparent; }
  .win { display: inline-block; margin: 18px; border-radius: 12px; overflow: hidden; background: #1e1713;
         box-shadow: 0 18px 50px rgba(43,26,18,.45), 0 0 0 1px rgba(255,255,255,.06) inset; }
  .bar { display: flex; align-items: center; gap: 8px; padding: 11px 14px; background: linear-gradient(#3a2b23, #2e221c); }
  .dot { width: 12px; height: 12px; border-radius: 50%; } .r { background: #ff6159; } .y { background: #ffbd2e; } .g { background: #28c941; }
  .title { flex: 1; text-align: center; margin-right: 52px; font: 600 12.5px -apple-system, 'Segoe UI', sans-serif; color: #cdb9a5; letter-spacing: .02em; }
  pre { margin: 0; padding: 14px 18px 18px; font: 14px/1.5 'JetBrains Mono', Menlo, 'DejaVu Sans Mono', monospace; color: #efe6da;
        width: ${cols}ch; white-space: pre; }
  .p { color: #8fbf6a; font-weight: 700; } .d { color: #e6b450; font-weight: 700; } .c { color: #fffaf2; }
  </style></head><body><div class="win"><div class="bar"><span class="dot r"></span><span class="dot y"></span><span class="dot g"></span><span class="title">${esc(title)}</span></div>
  <pre><span class="p">➜</span> <span class="d">${esc(prompt)}</span> <span class="c">${esc(command)}</span>
${body}</pre></div></body></html>`;
}

/** Packages the project, starts its jar on a free port and waits until it reports healthy. */
async function startApp(cwd, { args = '' } = {}) {
  execSync('./mvnw -q -B -DskipTests package', { cwd, stdio: ['ignore', 'ignore', 'inherit'] });
  const jar = fs.readdirSync(path.join(cwd, 'target')).find((f) => f.endsWith('.jar') && !f.endsWith('-plain.jar'));
  const port = await new Promise((resolve) => {
    const srv = net.createServer().listen(0, () => { const p = srv.address().port; srv.close(() => resolve(p)); });
  });
  const child = spawn('java', ['-jar', path.join('target', jar), `--server.port=${port}`, ...args.split(' ').filter(Boolean)], { cwd, stdio: 'ignore' });
  const stop = () => { if (child.exitCode === null) child.kill(); };
  for (let i = 0; i < 120; i++) {
    try {
      const res = await fetch(`http://localhost:${port}/actuator/health`);
      if (res.ok) return { port, stop };
    } catch { /* not up yet */ }
    if (child.exitCode !== null) break;
    await new Promise((r) => setTimeout(r, 500));
  }
  stop();
  throw new Error(`the app in ${cwd} did not become healthy on port ${port}`);
}

async function main() {
  const wanted = process.argv.slice(2);
  // More shots live in scripts/shots/*.mjs (one module per day, each `export default [ ...shots ]`).
  const shotDir = path.join(SITE, 'scripts', 'shots');
  const extra = fs.existsSync(shotDir) ? fs.readdirSync(shotDir).filter((f) => f.endsWith('.mjs')).sort() : [];
  const all = [...SHOTS];
  for (const f of extra) all.push(...(await import(path.join(shotDir, f))).default);
  const shots = all.filter((s) => !wanted.length || wanted.some((w) => s.name.startsWith(w)));
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await puppeteer.launch({ executablePath: chromePath(), headless: true, args: ['--no-sandbox'] });
  try {
    for (const shot of shots) {
      const cwd = path.join(ROOT, shot.cwd);
      process.stdout.write(`  ☕ ${shot.name}: ${shot.cmd} (in ${shot.cwd}) … `);
      const app = shot.app ? await startApp(cwd, shot.app) : null;
      let raw;
      try {
        raw = execSync(shot.cmd, { cwd, shell: '/bin/bash', encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, TERM: 'xterm-256color', PORT: app ? String(app.port) : '' } });
      } catch (err) {
        if (!shot.allowFail) throw err;
        raw = String(err.stdout || '') + String(err.stderr || ''); // e.g. a startup failure the lesson wants to show
      } finally {
        app?.stop();
      }
      let lines = raw.replace(/\r/g, '').replace(/\n+$/, '').split('\n');
      if (shot.keep) lines = shot.keep(lines);
      const html = terminalPage({ title: shot.title, prompt: shot.cwd.split('/').pop(), command: shot.show || shot.cmd, body: ansiToHtml(lines.join('\n')),
        // wide enough for the command line itself ("➜ folder command")
        cols: Math.max(shot.cols || 80, shot.cwd.split('/').pop().length + (shot.show || shot.cmd).length + 4) });
      const page = await browser.newPage();
      await page.setViewport({ width: 1400, height: 900, deviceScaleFactor: 2 });
      await page.setContent(html, { waitUntil: 'load' });
      const win = await page.$('.win');
      const box = await win.boundingBox();
      await page.screenshot({ path: path.join(OUT, `${shot.name}.png`), omitBackground: true,
        clip: { x: box.x - 18, y: box.y - 10, width: box.width + 36, height: box.height + 34 } });
      await page.close();
      console.log('done');
    }
  } finally {
    await browser.close();
  }
}

main().catch((err) => { console.error(err.stdout || '', err.stderr || '', err.message); process.exit(1); });
