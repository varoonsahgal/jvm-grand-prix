#!/usr/bin/env node
// Renders the social preview card (assets/img/og-card.png, 1200×630) from the real home-page hero,
// so link previews always match the site. Run after changing the hero:
//
//   cd site && node scripts/og-card.mjs
//
// Needs Chrome (set CHROME_PATH if it's not in a usual place).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { buildSite, serve, chromePath, SITE_DIR } from '../test/helpers/site.mjs';

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'img', 'og-card.png');

const { out } = buildSite({ args: [] });
const server = await serve(out);
const browser = await puppeteer.launch({ executablePath: chromePath(), headless: true, args: ['--no-sandbox'] });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1200, height: 630, deviceScaleFactor: 1 });
  await page.goto(server.url('/'), { waitUntil: 'networkidle0' });
  await page.evaluateHandle('document.fonts.ready');
  await page.addStyleTag({
    content: `
      .topbar, .hero-kicker, .hero-cta, .resume, .hero-lede { display: none !important; }
      body { background-attachment: scroll; }
      .hero { height: 630px; padding: 26px 56px 0; gap: 48px; align-content: center; }
      .hero::before { content: ''; position: fixed; left: 0; right: 0; top: 0; height: 16px;
        background: repeating-conic-gradient(#f2f4f7 0 25%, #0b0d10 0 50%) 0 0 / 16px 16px; }
      .hero-title { font-size: 96px; }
      .hero-tagline { font-size: 40px; }
      .og-line { margin: 16px 0 0; font: 700 21px/1.4 var(--font-body); color: #d5dae0; }
      .og-line b { color: var(--crema-2); }
      .chalkboard { transform: rotate(1.5deg) scale(.98); }
    `,
  });
  await page.evaluate(() => {
    const p = document.createElement('p');
    p.className = 'og-line';
    p.innerHTML = 'A 3-day course · <b>JVM performance on JDK 25</b><br>19 sessions · 11 hands-on labs · every number from a real run';
    document.querySelector('.hero-tagline').after(p);
  });
  await page.screenshot({ path: OUT, clip: { x: 0, y: 0, width: 1200, height: 630 } });
  console.log(`🏁 og card → ${path.relative(SITE_DIR, OUT)}`);
} finally {
  await browser.close();
  await server.close();
  fs.rmSync(out, { recursive: true, force: true });
}
