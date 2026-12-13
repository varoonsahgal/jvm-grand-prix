// Test helpers: build the site into a temp folder and serve it the way GitHub Pages does.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const SITE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json',
  '.xml': 'application/xml', '.txt': 'text/plain', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json',
};

/** Runs `node build.mjs [...args]` into a fresh temp folder. Returns { out, stdout }. Throws (with output) on failure. */
export function buildSite({ basePath = '', args = ['--check'], siteDir = SITE_DIR } = {}) {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'site-test-'));
  const stdout = execFileSync(process.execPath, ['build.mjs', ...args], {
    cwd: siteDir,
    env: { ...process.env, OUT_DIR: out, BASE_PATH: basePath, SITE_URL: 'https://example.test' + basePath },
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return { out, stdout };
}

/** Every built HTML file, as paths relative to `out` (e.g. "lessons/foo/index.html"). */
export function htmlFiles(out) {
  const found = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else if (e.name.endsWith('.html')) found.push(path.relative(out, full));
    }
  };
  walk(out);
  return found.sort();
}

/** Serves `dir` under `basePath` like GitHub Pages: folders serve index.html, unknown paths get 404.html with status 404. */
export function serve(dir, basePath = '') {
  const server = http.createServer((req, res) => {
    let url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const notFound = () => {
      res.writeHead(404, { 'Content-Type': TYPES['.html'] });
      res.end(fs.readFileSync(path.join(dir, '404.html')));
    };
    if (basePath && !url.startsWith(basePath + '/') && url !== basePath) return notFound();
    url = url.slice(basePath.length) || '/';
    let file = path.join(dir, url);
    if (!file.startsWith(dir)) return notFound();
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) {
      if (!url.endsWith('/')) { res.writeHead(301, { Location: basePath + url + '/' }); return res.end(); }
      file = path.join(file, 'index.html');
    }
    if (!fs.existsSync(file)) return notFound();
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => {
    const { port } = server.address();
    resolve({ origin: `http://127.0.0.1:${port}`, url: (p = '/') => `http://127.0.0.1:${port}${basePath}${p}`, close: () => new Promise((r) => server.close(r)) });
  }));
}

/** Path to a Chrome/Chromium binary: $CHROME_PATH, or the usual install locations. */
export function chromePath() {
  const candidates = [
    process.env.CHROME_PATH,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  ].filter(Boolean);
  const found = candidates.find((c) => fs.existsSync(c));
  if (!found) throw new Error('No Chrome found. Set CHROME_PATH to a Chrome or Chromium binary.');
  return found;
}
