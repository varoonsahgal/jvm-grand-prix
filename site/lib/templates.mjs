// HTML templates for the JVM Grand Prix site. URLs are written root-relative ("/…");
// build.mjs rewrites them for the GitHub Pages base path.
import { escapeHtml as e } from './markdown.mjs';

const GITHUB_ICON = '<svg viewBox="0 0 16 16" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/></svg>';

// A racing tyre drawn in SVG: the lesson badge (the number sits in the middle), in the day's colour.
const TYRE = (cls = '') => `<svg class="tyre-svg ${cls}" viewBox="0 0 120 120" aria-hidden="true">` +
  '<circle class="tyre-rubber" cx="60" cy="60" r="57"/>' +
  '<g class="tyre-tread">' + Array.from({ length: 24 }, (_, i) => `<rect x="58" y="4" width="4" height="9" rx="1" transform="rotate(${i * 15} 60 60)"/>`).join('') + '</g>' +
  '<circle class="tyre-band" cx="60" cy="60" r="43"/>' +
  '<circle class="tyre-rim" cx="60" cy="60" r="35"/>' +
  '<g class="tyre-spokes">' + Array.from({ length: 5 }, (_, i) => `<path d="M60 60L60 30" transform="rotate(${i * 72} 60 60)"/>`).join('') + '</g>' +
  '<circle class="tyre-hub" cx="60" cy="60" r="21"/></svg>';

// A side-on racing car: the cover of every deck and the 404 page.
const CAR = (cls = '', num = '25') => `<svg class="car-svg ${cls}" viewBox="0 0 260 90" aria-hidden="true">` +
  '<g class="speed-lines"><path d="M2 30h34"/><path d="M12 44h30"/><path d="M0 58h26"/></g>' +
  '<g class="car">' +
  '<path class="car-floor" d="M40 66h178l6-6H48z"/>' +
  '<path class="car-body" d="M44 60c10-8 30-12 52-13l20-11c6-3 12-4 18-4h22c6 0 9 3 12 7l5 8h26l7-14h12l2 27H44z"/>' +
  '<path class="car-stripe" d="M60 54c14-4 28-5 40-5h96l-4 5H60z"/>' +
  '<path class="car-wing-front" d="M30 62h42v7H26z"/>' +
  '<path class="car-wing-rear" d="M218 16h30v9h-30z"/><path class="car-pylon" d="M226 25h6v20h-6z"/>' +
  '<circle class="car-helmet" cx="150" cy="31" r="9"/><path class="car-visor" d="M146 28h12v4h-12z"/>' +
  '<path class="car-halo" d="M136 37c4-12 22-14 30-2" fill="none"/>' +
  `<text class="car-num" x="186" y="54">${num}</text>` +
  '<g class="wheel"><circle cx="78" cy="66" r="17"/><circle class="hub" cx="78" cy="66" r="6"/><path class="spoke" d="M78 52v28M64 66h28"/></g>' +
  '<g class="wheel"><circle cx="212" cy="64" r="19"/><circle class="hub" cx="212" cy="64" r="7"/><path class="spoke" d="M212 48v32M196 64h32"/></g>' +
  '</g></svg>';

// The home page's circuit: the corners are named after the places the JVM spends its time.
const TRACK = 'M96 300 L360 300 C420 300 452 276 446 236 C441 204 410 190 380 196 C352 202 336 186 340 162 ' +
  'C344 138 370 128 396 120 C436 108 452 82 440 60 C428 38 396 36 372 52 L262 130 C244 142 222 140 210 126 ' +
  'C196 110 176 104 158 112 C132 124 136 150 116 166 C96 182 64 178 52 204 C40 232 52 300 96 300 Z';
const CIRCUIT = `<svg class="circuit" viewBox="0 0 500 360" role="img" aria-label="Circuit map of the JVM Grand Prix, with corners named Eden Hairpin, Survivor Esses, Old Gen Straight, Metaspace Chicane, Safepoint Corner and C2 Curve">
<defs><path id="trk" d="${TRACK}"/><pattern id="chq" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="#fff"/><rect width="4" height="4" fill="#111"/><rect x="4" y="4" width="4" height="4" fill="#111"/></pattern></defs>
<use href="#trk" class="trk-run"/><use href="#trk" class="trk-kerb"/><use href="#trk" class="trk-road"/><use href="#trk" class="trk-line"/>
<rect x="196" y="288" width="10" height="24" fill="url(#chq)" class="trk-start"/>
<circle class="trk-car" r="7"><animateMotion dur="11s" repeatCount="indefinite" rotate="auto"><mpath href="#trk"/></animateMotion></circle>
<circle class="trk-car trk-car-2" r="6"><animateMotion dur="11s" begin="-1.4s" repeatCount="indefinite" rotate="auto"><mpath href="#trk"/></animateMotion></circle>
<g class="trk-labels">
<text x="232" y="332">Old Gen Straight</text>
<text x="456" y="282" text-anchor="end">C2 Curve</text>
<text x="320" y="176" text-anchor="end">Metaspace Chicane</text>
<text x="452" y="30" text-anchor="end">Safepoint Corner</text>
<text x="252" y="100" text-anchor="middle">Survivor Esses</text>
<text x="20" y="152">Eden Hairpin</text>
</g>
<g class="trk-turns"><circle cx="446" cy="236" r="11"/><text x="446" y="240">1</text><circle cx="340" cy="162" r="11"/><text x="340" y="166">2</text><circle cx="440" cy="60" r="11"/><text x="440" y="64">3</text><circle cx="210" cy="126" r="11"/><text x="210" y="130">4</text><circle cx="116" cy="166" r="11"/><text x="116" y="170">5</text></g>
</svg>`;

/** Inline `code` in short config strings (blurbs), after escaping. */
const inline = (s) => e(s).replace(/`([^`]+)`/g, '<code>$1</code>');

function head({ site, title, description, bodyClass, extraHead = '' }) {
  const full = title ? `${title} · ${site.title}` : `${site.title}: ${site.tagline}`;
  return `<!DOCTYPE html>
<html lang="en" data-os="mac">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${e(full)}</title>
<meta name="description" content="${e(description || site.description)}">
<meta property="og:title" content="${e(full)}">
<meta property="og:description" content="${e(description || site.description)}">
<meta property="og:image" content="${site.url}/assets/img/og-card.png">
<meta property="og:type" content="website">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#0e1014">
<link rel="icon" href="/assets/img/favicon.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Titillium+Web:ital,wght@0,400;0,600;0,700;0,900;1,700&family=Permanent+Marker&family=DM+Sans:opsz,wght@9..40,400;9..40,500;9..40,700&family=JetBrains+Mono:wght@400;600&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/assets/css/site.css">
${extraHead}<script>(function(){try{var o=localStorage.getItem('${site.storagePrefix}os');if(!o){o=/Mac|iPhone|iPad/.test(navigator.platform||navigator.userAgent)?'mac':'win'}document.documentElement.setAttribute('data-os',o)}catch(_){}})();</script>
</head>
<body class="${bodyClass || ''}">
<a class="skip" href="#main">Skip to content</a>`;
}

function topbar({ site, current, total, withSidebar }) {
  const links = [{ slug: '', label: 'Paddock' }, ...site.nav]
    .map((n) => `<a href="/${n.slug ? n.slug + '/' : ''}"${current === (n.slug || 'home') ? ' aria-current="page"' : ''}>${e(n.label)}</a>`)
    .join('');
  return `<header class="topbar"><div class="topbar-inner">
${withSidebar ? '<button class="nav-toggle" type="button" aria-controls="sidebar" aria-expanded="false"><span aria-hidden="true">☰</span><span class="sr">Course menu</span></button>' : ''}
<a class="brand" href="/"><img src="/assets/img/logo.svg" alt="" width="38" height="38"><span class="brand-text">JVM <em>Grand Prix</em></span></a>
<nav class="topnav" aria-label="Main">${links}</nav>
<div class="topbar-tools">
  <div class="os-toggle" role="group" aria-label="Show keyboard shortcuts for">
    <button type="button" data-set-os="mac">⌘ Mac</button><button type="button" data-set-os="win">Win / Linux</button>
  </div>
  <a class="stamp-count" href="/#loyalty" title="Laps you've completed (saved in this browser)"><span class="stamp-dot" aria-hidden="true"></span><span><b data-stamps>0</b>/${total}</span><span class="sr"> laps completed</span></a>
  <a class="gh" href="${site.repoUrl}" target="_blank" rel="noopener" aria-label="Course repository on GitHub">${GITHUB_ICON}</a>
</div>
</div><div class="awning" aria-hidden="true"></div></header>`;
}

function footer({ site }) {
  return `<footer class="site-foot">
<div class="foot-flags" aria-hidden="true"><span></span><span></span><span></span><span></span><span></span></div>
<p><strong>${e(site.title)}</strong> · ${e(site.tagline)}</p>
<p class="small">Course code and materials on <a href="${site.repoUrl}" target="_blank" rel="noopener">GitHub</a> ·
Built for JDK ${e(site.jdk)} · No objects were harmed in the making of this course (several million were collected).</p>
</footer>
<div class="lightbox" hidden><button type="button" class="lightbox-close" aria-label="Close">✕</button><img alt=""></div>
<script src="/assets/js/site.js" defer></script>
</body></html>`;
}

const dayOf = (site, lesson) => site.days[lesson.module - 1];

function sidebar({ site, lessons, current }) {
  const groups = site.days.map((d) => {
    const items = lessons.filter((l) => l.module === d.n).map((l) => {
      const k = site.kinds[l.kind];
      return `<li><a href="/lessons/${l.slug}/" data-slug="${l.slug}" data-day="${d.n}"${current === l.slug ? ' aria-current="page"' : ''}>` +
        `<span class="cup-badge roast-${d.roast}" aria-hidden="true">${e(l.number)}</span>` +
        `<span class="nav-title">${e(l.short || l.title)}</span><span class="nav-kind" title="${k.label}">${k.icon}</span>` +
        `<span class="nav-done" aria-hidden="true">✓</span></a></li>`;
    }).join('');
    return `<section class="nav-group roast-${d.roast}"><h2><span class="bean-dot roast-${d.roast}" aria-hidden="true"></span><span>Day ${d.n} · ${e(d.title)}<small>${e(d.subtitle)}</small></span></h2><ol>${items}</ol></section>`;
  }).join('');
  return `<aside class="sidebar" id="sidebar" aria-label="Course lessons"><div class="sidebar-inner">
<a class="nav-setup${current === 'setup' ? ' is-current' : ''}" href="/setup/"><span aria-hidden="true">🔧</span>Garage setup: before lights out</a>
${groups}
<div class="nav-extra"><a href="/cheat-sheet/">📋 Pit Board</a><a href="/takeaways/">🏁 Debrief</a><a href="/certificate/" data-cert-link>🪪 Your Racing Licence</a><a href="/slides/">🎞️ Slide Decks</a><a href="/instructor/">🎧 Race Engineer Guide</a></div>
</div></aside>`;
}

function toc(items) {
  const h2 = items.filter((t) => t.level === 2);
  if (h2.length < 2) return '<aside class="toc" aria-hidden="true"></aside>';
  return `<aside class="toc" aria-label="On this page"><div class="toc-inner"><p class="toc-title">On this lap</p><ol>${h2
    .map((t) => `<li><a href="#${t.slug}">${e(t.title.replace(/^[^\p{L}\p{N}`"“(]+/u, ''))}</a></li>`)
    .join('')}</ol></div></aside>`;
}

function pager(prev, next, site) {
  const card = (l, dir) => {
    if (!l) return '<span></span>';
    const d = dayOf(site, l);
    return `<a class="pager-card ${dir}" href="/lessons/${l.slug}/"><span class="pager-dir">${dir === 'prev' ? '← Previous' : 'Next session →'}</span>` +
      `<span class="pager-title"><span class="cup-badge roast-${d.roast}" aria-hidden="true">${e(l.number)}</span>${e(l.short || l.title)}</span></a>`;
  };
  return `<nav class="pager" aria-label="Lesson navigation">${card(prev, 'prev')}${card(next, 'next')}</nav>`;
}

export function lessonPage({ site, lesson, lessons, html, toc: tocItems, prev, next, solutionHtml, testCount }) {
  const d = dayOf(site, lesson);
  const k = site.kinds[lesson.kind];
  const objectives = (lesson.objectives || []).length
    ? `<section class="objectives"><h2 class="objectives-title">Session goals: you'll be able to…</h2><ul>${lesson.objectives
        .map((o) => `<li>${o}</li>`).join('')}</ul></section>`
    : '';
  const setup = lesson.kind === 'lab' || lesson.start
    ? `<section class="order-ticket" aria-label="Lab setup"><div class="ot-item"><span class="ot-label">Start from</span>` +
      (lesson.start ? `<a href="${site.repoUrl}/tree/${site.branch}/${lesson.start}" target="_blank" rel="noopener"><code>${e(lesson.start)}/</code></a><span class="ot-hint">or your own code from the previous lap</span>` : '<span>your current code</span>') +
      `</div>` +
      (lesson.solution ? `<div class="ot-item"><span class="ot-label">Reference car</span><a href="${site.repoUrl}/tree/${site.branch}/${lesson.solution}" target="_blank" rel="noopener"><code>${e(lesson.solution)}/</code></a><a class="ot-hint" href="#solution">see the setup sheet ↓</a></div>` : '') +
      (testCount ? `<div class="ot-item"><span class="ot-label">Green tests at the flag</span><span class="ot-big">${testCount}</span></div>` : '') +
      `</section>`
    : '';
  const body = `
<div class="cafe-layout">
${sidebar({ site, lessons, current: lesson.slug })}
<main class="main" id="main">
<article class="paper lesson roast-${d.roast}" data-slug="${lesson.slug}">
<header class="lesson-head">
  <div class="lesson-cup roast-${d.roast}${lesson.kind === 'lab' ? ' is-lab' : ''}" aria-hidden="true">${TYRE()}<span class="lesson-cup-num">${e(lesson.number)}</span></div>
  <div class="lesson-meta">
    <p class="eyebrow"><span class="bean-dot roast-${d.roast}"></span> Day ${d.n} · ${e(d.title)} · ${e(d.subtitle)}</p>
    <h1>${e(lesson.title)}</h1>
    ${lesson.summary ? `<p class="lede">${e(lesson.summary)}</p>` : ''}
    <ul class="tags"><li class="tag tag-${lesson.kind}">${k.icon} ${k.label}</li>${lesson.minutes ? `<li class="tag">⏱ ${lesson.minutes} min</li>` : ''}</ul>
  </div>
</header>
${objectives}
${setup}
<div class="prose">
${html}
</div>
${solutionHtml || ''}
<div class="brewed"><button type="button" class="brewed-btn" data-stamp="${lesson.slug}" aria-pressed="false"><span class="stamp-dot" aria-hidden="true"></span><span class="brewed-label">Lap complete: wave the chequered flag</span></button></div>
</article>
${pager(prev, next, site)}
</main>
${toc(tocItems)}
</div>`;
  return head({ site, title: lesson.title, description: lesson.summary, bodyClass: 'is-lesson' }) +
    topbar({ site, current: lesson.slug, total: lessons.length, withSidebar: true }) + body + footer({ site });
}

export function simplePage({ site, page, lessons, html, toc: tocItems }) {
  const body = `
<div class="cafe-layout">
${sidebar({ site, lessons, current: page.slug })}
<main class="main" id="main">
<article class="paper page">
<header class="page-head">
  ${page.eyebrow ? `<p class="eyebrow">${e(page.eyebrow)}</p>` : ''}
  <h1>${e(page.title)}</h1>
  ${page.summary ? `<p class="lede">${e(page.summary)}</p>` : ''}
</header>
<div class="prose">
${html}
</div>
</article>
</main>
${toc(tocItems)}
</div>`;
  return head({ site, title: page.title, description: page.summary, bodyClass: 'is-page' }) +
    topbar({ site, current: page.slug, total: lessons.length, withSidebar: true }) + body + footer({ site });
}

export function homePage({ site, lessons, checkpoints, totals, decks = [] }) {
  const board = site.days.map((d) =>
    `<li><a href="#day-${d.n}"><span class="bean-dot roast-${d.roast}" aria-hidden="true"></span><span class="board-day">Day ${d.n}</span>` +
    `<span class="board-name">${e(d.title)}</span><span class="board-dots" aria-hidden="true"></span><span class="board-what">${e(d.subtitle)}</span></a></li>`).join('');

  const menu = site.days.map((d) => {
    const ls = lessons.filter((l) => l.module === d.n);
    const minutes = ls.reduce((s, l) => s + (Number(l.minutes) || 0), 0);
    const labs = ls.filter((l) => l.kind === 'lab').length;
    const items = ls.map((l) => {
      const k = site.kinds[l.kind];
      return `<li><a class="menu-entry" href="/lessons/${l.slug}/" data-slug="${l.slug}">` +
        `<span class="mi-num">${e(l.number)}</span><span class="mi-name" data-label="${e(l.number)} ${e(l.short || l.title)}">${e(l.short || l.title)}</span>` +
        `<span class="mi-kind" title="${k.label}">${k.icon}</span><span class="mi-dots" aria-hidden="true"></span>` +
        `<span class="mi-min">${l.minutes ? `${l.minutes} min` : ''}</span><span class="mi-stamp" aria-hidden="true">DONE</span></a></li>`;
    }).join('');
    const hours = Math.floor(minutes / 60);
    return `<section class="menu-day roast-${d.roast}" id="day-${d.n}">
  <header class="menu-day-head">
    <div class="roast-swatch roast-${d.roast}" aria-hidden="true"><span>${d.n}</span></div>
    <div><p class="eyebrow">Day ${d.n} · ${e(d.subtitle)}</p><h3>${e(d.title)}</h3><p>${inline(d.blurb)}</p>
    <p class="menu-stats">${ls.length} lesson${ls.length === 1 ? '' : 's'}${labs ? ` · ${labs} lab${labs === 1 ? '' : 's'}` : ''} · about ${hours ? `${hours} h` : ''}${minutes % 60 ? ` ${minutes % 60} min` : ''}${decks.some((k) => k.day === d.n) ? ` · <a class="menu-slides" href="/slides/${decks.find((k) => k.day === d.n).slug}/">🎞️ slides</a>` : ''}</p></div>
  </header>
  <ol class="menu-entries">${items}</ol>
</section>`;
  }).join('');

  const track = checkpoints.map((c, i) =>
    `<li><a href="${site.repoUrl}/tree/${site.branch}/${c.dir}" target="_blank" rel="noopener" class="cp-bean${i === 0 ? ' cp-start' : ''}" title="${e(c.dir)}">` +
    `<span class="cp-num">${i === 0 ? '▶' : String(i).padStart(2, '0')}</span></a><span class="cp-label">${e(c.label)}</span><span class="cp-tests">${c.tests} tests</span></li>`).join('');

  const stamps = lessons.map((l) => `<a class="loyalty-stamp" href="/lessons/${l.slug}/" data-slug="${l.slug}" title="${e(l.number)} ${e(l.short || l.title)}"><span>${e(l.number)}</span></a>`).join('');

  const repoName = site.repoUrl.split('/').pop();
  const body = `
<main id="main" class="home">
<section class="hero">
  <div class="hero-copy">
    <p class="hero-kicker">JVM performance tuning · ${site.days.length} days · ${totals.lessons} sessions · ${totals.labs} hands-on laps</p>
    <h1 class="hero-title"><span class="ht-the">The</span> JVM <span class="ht-roastery">Grand Prix</span></h1>
    <p class="hero-tagline">${e(site.tagline)}</p>
    <p class="hero-lede">Tune one app all week: <b>PitWall</b>, Team HotSpot's race-telemetry system. It starts slow, leaky and allocation-happy on JDK ${e(site.jdk)}. You measure it with JFR, flame graphs and JMH, then make it fast: <b>3.5× quicker telemetry</b>, <b>a leak found in a heap dump</b>, <b>22× less garbage</b>, and a capstone race that drops from 11 s to under half a second.</p>
    <div class="hero-cta"><a class="btn btn-crema" href="/setup/">Lights out: set up <span aria-hidden="true">→</span></a><a class="btn btn-ghost" href="#menu">See the race calendar</a></div>
    <p class="resume" data-resume aria-live="polite"></p>
  </div>
  <div class="hero-art">
    <div class="circuit-card">${CIRCUIT}<p class="circuit-name">Circuit de la JVM · 5 turns · 1 garbage collector at a time</p></div>
    <div class="chalkboard">
      <p class="chalk-title">Race weekend</p>
      <ol class="board-list">${board}</ol>
    </div>
  </div>
</section>

<section class="how" aria-labelledby="how">
  <h2 id="how" class="section-title"><span>How the weekend works</span></h2>
  <div class="how-grid">
    <div class="how-tile"><span class="ht-icon" aria-hidden="true">📋</span><h3>Briefings</h3><p>Short reads on one idea each: how the JVM really behaves, with real numbers from real runs and a quick Pit Quiz at the end.</p></div>
    <div class="how-tile"><span class="ht-icon" aria-hidden="true">🏎️</span><h3>Laps</h3><p>Hands-on labs in VS Code or IntelliJ and the terminal: measure, form a hypothesis, change one thing, measure again. Then 🟣 Purple Sector challenges for the quick.</p></div>
    <div class="how-tile"><span class="ht-icon" aria-hidden="true">🏁</span><h3>Reference cars</h3><p>Every fix lab has a verified solution checkpoint: same race result, same checksum, faster. Start from any of them and read the setup sheet diff.</p></div>
    <div class="how-tile"><span class="ht-icon" aria-hidden="true">🎧</span><h3>Debrief</h3><p>Every lesson ends with key takeaways, all collected in the Debrief room for review before you go back to your own code.</p></div>
  </div>
</section>

<section class="cafe-menu" id="menu" aria-labelledby="menu-title">
  <h2 id="menu-title" class="section-title"><span>The race calendar</span></h2>
  <p class="section-lede">${inline(site.menuIntro)} Start with <a href="/setup/">garage setup</a>, then drive the sessions in order: each lap builds on the one before.</p>
  ${menu}
</section>

<section class="meet" aria-labelledby="meet">
  <div class="meet-text">
    <h2 id="meet" class="section-title left"><span>Meet PitWall</span></h2>
    <p>PitWall reads car telemetry (speed, throttle, tyre temperatures) for a 20-car field, works out every lap time, keeps live timing, picks pit-stop strategies and talks to the crew. Every number it prints is checked: whatever you change, the <b>checksum must not move</b>. Correct first, then fast.</p>
    <p>It is also slow in all the ways real services are slow: regex on the hot path, a listener that leaks, boxed doubles by the million, a lock everyone queues for. You'll find each one with a tool before you fix it.</p>
    <div class="code"><div class="code-head"><span class="code-title"><span class="code-icon" aria-hidden="true">❯</span>Terminal</span><button class="copy" type="button">Copy</button></div><pre><code class="hljs"><span class="cl">git clone ${e(site.repoUrl)}.git</span><span class="cl">cd ${e(repoName)}/starter</span><span class="cl">./mvnw -q package</span><span class="cl">java -jar target/pitwall.jar race</span></code></pre><textarea class="code-raw" hidden>git clone ${e(site.repoUrl)}.git
cd ${e(repoName)}/starter
./mvnw -q package
java -jar target/pitwall.jar race</textarea></div>
  </div>
  <figure class="meet-shot"><a class="zoom" href="/assets/img/screenshots/vscode-lap2.png"><img src="/assets/img/screenshots/vscode-lap2.png" alt="VS Code running the Lap 2 launch configuration: five sessions of 600,000 telemetry lines, the race result, and checksum 3209155712bf0a69" loading="lazy"></a><figcaption>The starter in VS Code: five sessions, a race result, and the checksum you must keep.</figcaption></figure>
</section>

<section class="loyalty" id="loyalty" aria-labelledby="loyalty-title">
  <div class="loyalty-card">
    <header><h2 id="loyalty-title">Lap chart</h2><p>A chequered flag for every session you complete. Fill a day's row to take the podium. Saved in this browser only.</p></header>
    <div class="loyalty-grid">${stamps}</div>
    <p class="loyalty-count"><b data-stamps>0</b> of ${totals.lessons} laps</p>
    <div class="loyalty-rank"><span class="rank-badge"><span class="rank-icon" aria-hidden="true" data-rank-icon>🎟️</span><span><small>Your rank</small><span data-rank>Spectator</span></span></span><p class="rank-next" data-rank-next>Complete your first session to get your karting helmet.</p><span class="dbl-tally" title="Purple Sector challenges you've completed"><span aria-hidden="true">🟣</span> <b data-dbl>0</b> purple sectors</span><a class="cert-link" href="/certificate/" data-cert-link><span aria-hidden="true">🪪</span> Your racing licence <span aria-hidden="true">→</span></a></div>
  </div>
</section>

<section class="checkpoints" aria-labelledby="cps">
  <h2 id="cps" class="section-title"><span>Reference cars: pick up anywhere</span></h2>
  <p class="section-lede">The repo holds the slow <code>starter/</code> car plus a verified checkpoint after every fix lab, and the capstone's <code>grandprix/</code> car with its own reference solution. Each one builds, passes its tests and produces the same race result.</p>
  <ol class="cp-track">${track}</ol>
</section>
</main>`;
  return head({ site, title: '', description: site.description, bodyClass: 'is-home' }) +
    topbar({ site, current: 'home', total: lessons.length, withSidebar: false }) + body + footer({ site });
}

/**
 * The racing licence. site.js fills it in from the lap chart in localStorage (laps, Purple Sectors,
 * rank) plus a name the student types. It prints on one landscape page.
 */
export function certificate({ site, lessons }) {
  const labs = lessons.filter((l) => l.kind === 'lab').length;
  const days = site.days.map((d) =>
    `<li class="cert-day roast-${d.roast}" data-cert-day="${d.n}"><span class="cert-bean" aria-hidden="true"></span>` +
    `<span>Day ${d.n}<small>${e(d.title)}</small></span><span class="sr" data-cert-day-state>: not finished yet</span></li>`).join('');
  const seal = '<svg class="cert-seal" viewBox="0 0 120 120" aria-hidden="true">' +
    '<defs><path id="seal-ring" d="M16 60a44 44 0 1 1 88 0a44 44 0 1 1-88 0"/></defs>' +
    '<circle class="seal-edge" cx="60" cy="60" r="58"/><circle class="seal-face" cx="60" cy="60" r="53"/>' +
    '<text class="seal-text"><textPath href="#seal-ring" textLength="270" lengthAdjust="spacing">JVM GRAND PRIX · MEASURE · TUNE · GO FASTER ·</textPath></text>' +
    '<circle class="seal-inner" cx="60" cy="60" r="32"/>' +
    '<g class="seal-flag" transform="rotate(-12 60 60)"><path class="seal-pole" d="M45 42v38"/>' +
    [0, 1, 2, 3].map((r) => [0, 1, 2, 3, 4].map((c) => (r + c) % 2 ? '' : `<rect x="${47 + c * 6}" y="${42 + r * 5}" width="6" height="5"/>`).join('')).join('') +
    '<path class="seal-cloth" d="M47 42h30v20H47z"/></g></svg>';
  return `<div class="cert-tools">
  <p class="cert-status" data-cert-status aria-live="polite">In the pit lane</p>
  <label class="cert-field"><span>Name on the certificate</span><input type="text" data-cert-name maxlength="40" autocomplete="name" placeholder="Your name"></label>
  <button class="btn btn-crema" type="button" data-cert-print><span aria-hidden="true">🖨️</span> Print it</button>
</div>
<div class="cert" data-cert data-labs="${labs}">
  <div class="cert-frame">
    <span class="cert-corner tl" aria-hidden="true"></span><span class="cert-corner tr" aria-hidden="true"></span><span class="cert-corner bl" aria-hidden="true"></span><span class="cert-corner br" aria-hidden="true"></span>
    <p class="cert-kicker"><img src="/assets/img/logo.svg" alt="" width="34" height="34"> ${e(site.title)}</p>
    <p class="cert-title">Racing <em>Licence</em></p>
    <p class="cert-lead">This is to certify that</p>
    <p class="cert-name" data-cert-show-name>A Mystery Driver</p>
    <p class="cert-body">has completed <b data-stamps>0</b> of ${lessons.length} sessions and <b data-dbl>0</b> Purple Sector challenges in JVM performance tuning on JDK 25, and holds the rank of</p>
    <p class="cert-rank"><span class="cert-rank-icon" data-rank-icon aria-hidden="true">🎟️</span> <span data-rank>Spectator</span></p>
    <p class="cert-honours" data-cert-honours hidden>🟣 with Purple Sector honours</p>
    <ol class="cert-days" aria-label="Days finished">${days}</ol>
    <div class="cert-foot">
      <div class="cert-sign"><span class="cert-ink">The Race Director</span><small>Race Director</small></div>
      ${seal}
      <div class="cert-sign"><span class="cert-ink" data-cert-date>today</span><small>Date</small></div>
    </div>
  </div>
  <p class="cert-ribbon" aria-hidden="true">Champion</p>
</div>`;
}

/** The ladder of driver ranks; site.js marks the ones earned and the current one. */
export function rankLadder({ site, lessons }) {
  const rungs = site.ranks.map((r, i) => {
    const at = r.at === 'all' ? lessons.length : r.at;
    const need = r.at === 'all' ? `all ${lessons.length} laps` : at === 0 ? 'no laps yet' : `${at} lap${at === 1 ? '' : 's'}`;
    return `<li class="rung" data-rung="${i}"><span class="rung-icon" aria-hidden="true">${r.icon}</span>` +
      `<span class="rung-text"><b>${e(r.name)}</b><span>${inline(r.blurb)}</span></span><span class="rung-at">${need}</span>` +
      `<span class="rung-you" aria-hidden="true">You are here</span><span class="sr" data-rung-state></span></li>`;
  }).join('');
  return `<ol class="rank-ladder" data-rank-ladder>${rungs}</ol>`;
}

export function notFoundPage({ site, lessons }) {
  return head({ site, title: 'Off the track', description: 'Page not found', bodyClass: 'is-404' }) +
    topbar({ site, current: '', total: lessons.length, withSidebar: false }) +
    `<main id="main" class="empty-cup"><div class="empty-cup-art">${CAR('spun', '404')}</div><p class="empty-code">404</p><h1>Into the gravel.</h1><p>That page isn't on the calendar. Maybe it was collected by the garbage collector.</p><p><a class="btn btn-crema" href="/">Back to the paddock</a></p></main>` +
    footer({ site });
}

// ---------------------------------------------------------------------------------------------------------------
// Slide decks (see lib/slides.mjs and assets/js/slides.js)

const KEYS_HELP = [
  ['→ Space PgDn', 'next'], ['← PgUp', 'back'], ['Home End', 'first / last'], ['O or Esc', 'overview of every slide'],
  ['N', 'speaker notes'], ['P', 'presenter view (a second window with notes, the next slide and a clock)'], ['F', 'full screen'],
  ['B or .', 'black out the screen'], ['?', 'this help'],
];

/** A whole deck: every slide on one page, one shown at a time by slides.js. */
export function deckPage({ site, deck, day, slides, decks }) {
  const total = slides.length;
  const i0 = decks.indexOf(deck);
  const next = decks[i0 + 1];
  const frames = slides.map((sl, i) => {
    const n = i + 1;
    const classes = ['slide', ...sl.classes.map((c) => 'is-' + c)].join(' ');
    const cover = sl.classes.includes('cover')
      ? `<div class="cover-art" aria-hidden="true">${CAR('cover-cup')}</div><p class="cover-day"><span class="roast-pill">Day ${day.n} · ${e(day.title)}</span></p>`
      : '';
    const brk = sl.classes.includes('break') ? `<div class="break-art" aria-hidden="true">${TYRE('break-cup')}</div><p class="break-timer" data-break-timer></p>` : '';
    return `<div class="frame" data-frame id="slide-${n}">
<section class="${classes}" aria-roledescription="slide" aria-label="${n} of ${total}">
${cover}<div class="slide-body">${sl.html}</div>${brk}
<footer class="slide-foot" aria-hidden="true"><span class="sf-brand"><span class="bean-dot roast-${day.roast}"></span>JVM Grand Prix · Day ${day.n}</span><span class="sf-num">${n}</span></footer>
</section>
${sl.notes ? `<aside class="slide-notes" data-notes>${sl.notes}</aside>` : ''}
</div>`;
  }).join('\n');
  const help = KEYS_HELP.map(([k, what]) => `<dt>${k.split(' ').map((x) => `<kbd>${e(x)}</kbd>`).join(' ')}</dt><dd>${e(what)}</dd>`).join('');
  const body = `
<div class="deck roast-${day.roast}" data-deck data-total="${total}" data-day="${day.n}">
<header class="deck-bar">
  <a class="deck-home" href="/slides/" title="All slide decks"><img src="/assets/img/logo.svg" alt="" width="28" height="28"><span>Slides</span></a>
  <p class="deck-title"><span class="roast-pill">Day ${day.n}</span> ${e(deck.title || day.title)}</p>
  <div class="deck-tools">
    <button type="button" data-act="overview" title="Overview (O)">▦<span class="sr"> Overview</span></button>
    <button type="button" data-act="notes" title="Speaker notes (N)">✎<span class="sr"> Speaker notes</span></button>
    <button type="button" data-act="presenter" title="Presenter view (P)">⧉<span class="sr"> Presenter view</span></button>
    <button type="button" data-act="fullscreen" title="Full screen (F)">⛶<span class="sr"> Full screen</span></button>
    <button type="button" data-act="help" title="Keyboard shortcuts (?)">?<span class="sr"> Keyboard shortcuts</span></button>
  </div>
</header>
<main class="stage" id="main" data-stage>
${frames}
</main>
<div class="deck-progress" aria-hidden="true"><span data-progress></span></div>
<nav class="deck-nav" aria-label="Slides">
  <button type="button" data-act="prev" aria-label="Previous slide">‹</button>
  <span class="deck-count" aria-live="polite"><b data-current>1</b> / ${total}</span>
  <button type="button" data-act="next" aria-label="Next slide">›</button>
</nav>
<section class="notes-panel" data-notes-panel hidden aria-label="Speaker notes"><h2>Speaker notes · slide <span data-notes-n>1</span></h2><div data-notes-body></div></section>
<div class="deck-help" data-help hidden role="dialog" aria-label="Keyboard shortcuts"><h2>Driving the slides</h2><dl>${help}</dl>
<p>Print or save as PDF from the browser: one slide per page, every step shown.${next ? ` Next deck: <a href="/slides/${next.slug}/">Day ${next.day}</a>.` : ''}</p></div>
<div class="blackout" data-blackout hidden></div>
</div>
<script src="/assets/js/slides.js"></script>`;
  return head({
    site, title: `Slides · Day ${day.n}: ${deck.title || day.title}`, description: deck.summary || day.blurb, bodyClass: 'deck-body',
    extraHead: '<link rel="stylesheet" href="/assets/css/slides.css">\n',
  }).replace('<a class="skip" href="#main">Skip to content</a>', '') + body + '\n</body>\n</html>\n';
}

/** The cards on the slides page, one per deck. */
export function deckCards({ site, decks }) {
  const cards = decks.map((deck) => {
    const day = site.days.find((d) => d.n === deck.day);
    return `<li class="deck-card roast-${day.roast}"><a href="/slides/${deck.slug}/">
<span class="roast-swatch roast-${day.roast}" aria-hidden="true"><span>${day.n}</span></span>
<span class="deck-card-text"><small>Day ${day.n} · ${e(day.subtitle)}</small><b>${e(deck.title || day.title)}</b><span>${deck.slides.length} slides</span></span></a></li>`;
  }).join('');
  const total = decks.reduce((n, d) => n + d.slides.length, 0);
  return `<p class="deck-total">${decks.length} deck${decks.length === 1 ? "" : "s"} · ${total} slides</p><ul class="deck-cards">${cards}</ul>`;
}
