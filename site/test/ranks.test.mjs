// The barista ranks live in course.config.mjs (for the ladder on the certificate page) and in
// assets/js/site.js (for the promotion toasts). These tests keep the two lists the same.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import site from '../course.config.mjs';

const SITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function ranksInSiteJs() {
  const js = fs.readFileSync(path.join(SITE, 'assets', 'js', 'site.js'), 'utf8');
  const m = js.match(/var RANKS = (\[[\s\S]*?\]);/);
  assert.ok(m, 'site.js declares var RANKS = [...]');
  return JSON.parse(JSON.stringify(vm.runInNewContext(m[1]))); // plain objects from this realm
}

test('site.js has the same ranks as course.config.mjs, in the same order', () => {
  const fromJs = ranksInSiteJs().map(({ at, icon, name }) => ({ at, icon, name }));
  const fromConfig = site.ranks.map(({ at, icon, name }) => ({ at, icon, name }));
  assert.deepEqual(fromJs, fromConfig);
});

test('ranks climb: thresholds rise, start at zero stamps and end with every stamp', () => {
  const ats = site.ranks.map((r) => r.at);
  assert.equal(ats[0], 0);
  assert.equal(ats.at(-1), 'all');
  const numbers = ats.slice(0, -1);
  numbers.forEach((n, i) => { if (i) assert.ok(n > numbers[i - 1], `${n} comes after ${numbers[i - 1]}`); });
  site.ranks.forEach((r) => assert.ok(r.blurb && r.icon && r.name, `rank ${r.name} has an icon, a name and a blurb`));
});
