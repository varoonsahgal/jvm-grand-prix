// JVM Grand Prix · small progressive enhancements. Every page works without JS;
// this adds the OS toggle, copy buttons, pit quizzes, checklists, the lap chart,
// the lightbox, and a little tyre smoke.
(function () {
  'use strict';

  var store = {
    get: function (k) { try { return localStorage.getItem(k); } catch (_) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, v); } catch (_) { /* private mode */ } },
    del: function (k) { try { localStorage.removeItem(k); } catch (_) { /* private mode */ } },
    keys: function (prefix) {
      var out = [];
      try { for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k && k.indexOf(prefix) === 0) out.push(k); } } catch (_) { /* ignore */ }
      return out;
    }
  };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  var calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var brewed = function (slug) { return store.get('jgp-done:' + slug) === '1'; };

  // ---- Toasts, confetti showers and tyre-smoke puffs ---------------------------
  var BEANS = ['#e10600', '#ffcc00', '#ffffff', '#1fb35a', '#8e44ec', '#ff8700'];
  var CUPS = ['🏁', '🏆', '🏎️', '🍾'];
  function toast(html, ms) {
    var t = document.querySelector('.toast');
    if (!t) { t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
    t.innerHTML = html;
    requestAnimationFrame(function () { t.classList.add('is-on'); });
    clearTimeout(t._timer);
    t._timer = setTimeout(function () { t.classList.remove('is-on'); }, ms || 3200);
  }
  function shower(count) {
    if (calm) return;
    var box = document.createElement('div');
    box.className = 'shower'; box.setAttribute('aria-hidden', 'true');
    for (var i = 0; i < (count || 46); i++) {
      var el = document.createElement('span');
      var cup = i % 5 === 0;
      if (cup) { el.className = 'cup'; el.textContent = CUPS[i % CUPS.length]; }
      el.style.cssText = 'left:' + (Math.random() * 100).toFixed(2) + '%;--c:' + BEANS[i % BEANS.length] +
        ';--d:' + (Math.random() * 0.9).toFixed(2) + 's;--t:' + (2.2 + Math.random() * 1.6).toFixed(2) + 's;--x:' + (Math.random() * 160 - 80).toFixed(0) +
        'px;--r:' + (Math.random() * 360).toFixed(0) + 'deg;--s:' + (cup ? 24 + Math.random() * 14 : 12 + Math.random() * 10).toFixed(0) + 'px';
      box.appendChild(el);
    }
    document.body.appendChild(box);
    setTimeout(function () { box.remove(); }, 4800);
  }
  function steam(from) {
    if (calm || !from) return;
    var r = from.getBoundingClientRect();
    for (var i = 0; i < 9; i++) {
      var p = document.createElement('span');
      p.className = 'puff'; p.setAttribute('aria-hidden', 'true');
      p.style.cssText = 'left:' + (r.left + 22 + Math.random() * 14) + 'px;top:' + (r.top + r.height / 2 - 7) + 'px;--dx:' +
        (Math.random() * 120 - 60).toFixed(0) + 'px;--dy:' + (-60 - Math.random() * 110).toFixed(0) + 'px;animation-delay:' + (i * 0.04).toFixed(2) + 's';
      document.body.appendChild(p);
      setTimeout(function (el) { el.remove(); }.bind(null, p), 1300);
    }
  }

  // ---- Mac / Windows shortcut toggle ----------------------------------------
  $$('[data-set-os]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var os = btn.getAttribute('data-set-os');
      document.documentElement.setAttribute('data-os', os);
      store.set('jgp-os', os);
    });
  });

  // ---- Copy buttons -----------------------------------------------------------
  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
    return new Promise(function (resolve, reject) {
      var ta = document.createElement('textarea');
      ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy') ? resolve() : reject(new Error('copy failed')); } catch (err) { reject(err); }
      document.body.removeChild(ta);
    });
  }
  $$('.code .copy').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var block = btn.closest('.code');
      var raw = block.querySelector('textarea.code-raw');
      var text = raw ? raw.value : block.querySelector('pre').innerText;
      copyText(text.replace(/\n$/, '')).then(function () {
        btn.textContent = 'Copied ✓'; btn.classList.add('is-copied');
        setTimeout(function () { btn.textContent = 'Copy'; btn.classList.remove('is-copied'); }, 1600);
      }, function () { btn.textContent = 'Press ⌘/Ctrl+C'; });
    });
  });

  // ---- Taste tests (quizzes) --------------------------------------------------
  var WIN = ['Purple sector!', 'Clean lap!', 'Pole position!', 'Spot on!', 'Textbook line!'];
  var LOSE = ['Track limits!', 'Locked up!', 'Not quite.', 'Into the gravel!'];
  $$('.quiz').forEach(function (quiz) {
    var score = quiz.querySelector('.quiz-score');
    var qs = $$('.quiz-q', quiz);
    function update() {
      var answered = qs.filter(function (q) { return q.classList.contains('is-answered'); });
      var right = answered.filter(function (q) { return q.classList.contains('is-right'); }).length;
      // A quick check has one question: its verdict says it all, so it keeps no score.
      if (!answered.length || qs.length === 1) { score.textContent = ''; return; }
      score.textContent = right + ' / ' + qs.length + (answered.length === qs.length ? (right === qs.length ? ' · 🏆 Perfect lap!' : ' · Round finished') : '');
    }
    qs.forEach(function (q, qi) {
      var opts = $$('.quiz-opt', q);
      var explain = q.querySelector('.quiz-explain');
      var verdict = q.querySelector('.quiz-verdict');
      opts.forEach(function (opt) {
        opt.addEventListener('click', function () {
          if (q.classList.contains('is-answered')) return;
          var ok = opt.getAttribute('data-correct') === 'true';
          q.classList.add('is-answered', ok ? 'is-right' : 'is-wrong');
          opts.forEach(function (o) {
            o.disabled = true;
            if (o.getAttribute('data-correct') === 'true') o.classList.add('is-correct');
            else if (o === opt) o.classList.add('is-wrong');
            else o.classList.add('is-dim');
          });
          verdict.textContent = ok ? WIN[qi % WIN.length] : LOSE[qi % LOSE.length];
          verdict.classList.toggle('bust', !ok);
          explain.hidden = false;
          update();
          if (qs.length > 1 && qs.every(function (x) { return x.classList.contains('is-right'); })) {
            shower(40);
            toast('<b>Perfect lap!</b> Every answer right.');
          }
        });
      });
    });
    var reset = quiz.querySelector('.quiz-reset');
    if (reset) reset.addEventListener('click', function () {
      qs.forEach(function (q) {
        q.classList.remove('is-answered', 'is-right', 'is-wrong');
        q.querySelector('.quiz-explain').hidden = true;
        $$('.quiz-opt', q).forEach(function (o) { o.disabled = false; o.classList.remove('is-correct', 'is-wrong', 'is-dim'); });
      });
      update();
    });
  });

  // ---- Checklists: remembered per lesson --------------------------------------
  var article = document.querySelector('[data-slug].lesson');
  var pageKey = article ? article.getAttribute('data-slug') : location.pathname;
  $$('.task-box').forEach(function (box, i) {
    var key = 'jgp-check:' + pageKey + ':' + i;
    var li = box.closest('li');
    if (store.get(key) === '1') box.checked = true;
    if (li) li.classList.toggle('is-done', box.checked);
    box.addEventListener('change', function () {
      if (box.checked) store.set(key, '1'); else store.del(key);
      if (li) li.classList.toggle('is-done', box.checked);
    });
  });

  // ---- Purple Sector challenges: "Sector done", remembered per lesson -------------
  $$('.dbl-done input[data-challenge]').forEach(function (box) {
    var key = 'jgp-dbl:' + pageKey + ':' + box.getAttribute('data-challenge');
    var card = box.closest('.callout-challenge');
    var sync = function () { if (card) card.classList.toggle('is-done', box.checked); };
    box.checked = store.get(key) === '1';
    sync();
    box.addEventListener('change', function () {
      if (box.checked) store.set(key, '1'); else store.del(key);
      sync();
      refreshStamps();
      if (!box.checked) return;
      var n = store.keys('jgp-dbl:').length;
      steam(box);
      if (n % 5 === 0) { shower(50); toast('🟣🟣 <b>' + n + ' purple sectors!</b> The timing screen is glowing.', 4000); }
      else toast('🟣 <b>Purple sector!</b> ' + n + ' challenge' + (n === 1 ? '' : 's') + ' conquered so far.');
    });
  });

  // ---- Driver ranks: earned with laps -------------------------------------------
  // The same list as `ranks` in course.config.mjs (test/ranks.test.mjs checks); 'all' means every lap.
  var RANKS = [
    { at: 0, icon: '🎟️', name: 'Spectator' },
    { at: 1, icon: '🛞', name: 'Karting kid' },
    { at: 4, icon: '🔰', name: 'Rookie' },
    { at: 8, icon: '🧪', name: 'Test driver' },
    { at: 12, icon: '🟣', name: 'Pole sitter' },
    { at: 16, icon: '🏆', name: 'Race winner' },
    { at: 'all', icon: '👑', name: 'World Champion' }
  ];
  function rankFor(count, total) {
    var r = RANKS[0];
    RANKS.forEach(function (x) { if (x.at !== 'all' && count >= x.at) r = x; });
    if (total && count >= total) r = RANKS[RANKS.length - 1];
    var i = RANKS.indexOf(r);
    var next = RANKS[i + 1];
    var to = next ? (next.at === 'all' ? total : next.at) - count : 0;
    return { rank: r, next: next, to: to };
  }
  window.jgpRank = rankFor;
  // Lesson count: the home page has the loyalty card, every other page the sidebar.
  var totalLessons = function () { return $$('.loyalty-stamp[data-slug]').length || $$('.nav-group a[data-slug]').length; };

  // ---- The racing licence -------------------------------------------------------
  var cert = document.querySelector('[data-cert]');
  function refreshCert(count, total, r) {
    var idx = RANKS.indexOf(r.rank);
    $$('[data-rank-ladder] .rung').forEach(function (li, i) {
      li.classList.toggle('is-earned', i <= idx);
      li.classList.toggle('is-current', i === idx);
      li.querySelector('[data-rung-state]').textContent = i === idx ? ' (your rank)' : i < idx ? ' (earned)' : '';
    });
    if (!cert) return;
    var done = total > 0 && count >= total;
    var left = total - count;
    cert.classList.toggle('is-graduated', done);
    document.querySelector('[data-cert-status]').textContent = done ? '👑 Licensed! Every lap complete.' :
      '🪪 In the pit lane: ' + left + ' lap' + (left === 1 ? '' : 's') + ' to go.';
    cert.querySelector('[data-cert-honours]').hidden = store.keys('jgp-dbl:').length < Number(cert.getAttribute('data-labs'));
    $$('[data-cert-day]', cert).forEach(function (li) {
      var group = $$('.nav-group a[data-day="' + li.getAttribute('data-cert-day') + '"]');
      var full = group.length > 0 && group.every(function (a) { return brewed(a.getAttribute('data-slug')); });
      li.classList.toggle('is-full', full);
      li.querySelector('[data-cert-day-state]').textContent = full ? ': finished' : ': not finished yet';
    });
  }
  if (cert) {
    var nameIn = document.querySelector('[data-cert-name]');
    var nameOut = cert.querySelector('[data-cert-show-name]');
    var showName = function () {
      var n = (store.get('jgp-name') || '').trim();
      nameOut.textContent = n || 'A Mystery Driver';
      nameOut.classList.toggle('is-blank', !n);
    };
    nameIn.value = store.get('jgp-name') || '';
    nameIn.addEventListener('input', function () {
      var v = nameIn.value.trim();
      if (v) store.set('jgp-name', v); else store.del('jgp-name');
      showName();
    });
    showName();
    cert.querySelector('[data-cert-date]').textContent =
      new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
    document.querySelector('[data-cert-print]').addEventListener('click', function () { window.print(); });
  }

  // ---- The lap chart: lessons marked as complete --------------------------------
  function refreshStamps() {
    var count = store.keys('jgp-done:').length;
    $$('[data-stamps]').forEach(function (el) { el.textContent = String(count); });
    var total = totalLessons();
    var r = rankFor(count, total);
    refreshCert(count, total, r);
    $$('[data-rank]').forEach(function (el) { el.textContent = r.rank.name; });
    $$('[data-rank-icon]').forEach(function (el) { el.textContent = r.rank.icon; });
    $$('[data-rank-next]').forEach(function (el) {
      el.textContent = !r.next ? 'Every lap complete. The JVM drives the way you tell it to.' :
        count === 0 ? 'Complete your first session to get your karting helmet.' :
        r.to + ' more lap' + (r.to === 1 ? '' : 's') + ' to ' + r.next.name + ' ' + r.next.icon;
    });
    $$('[data-dbl]').forEach(function (el) { el.textContent = String(store.keys('jgp-dbl:').length); });
    $$('.nav-group a[data-slug], .menu-entry[data-slug], .loyalty-stamp[data-slug]').forEach(function (a) {
      a.classList.toggle('is-brewed', brewed(a.getAttribute('data-slug')));
    });
    $$('[data-stamp]').forEach(function (btn) {
      var done = brewed(btn.getAttribute('data-stamp'));
      btn.classList.toggle('is-brewed', done);
      btn.setAttribute('aria-pressed', done ? 'true' : 'false');
      var label = btn.querySelector('.brewed-label');
      if (label) label.textContent = done ? 'Lap complete! Chequered flag taken' : 'Lap complete: wave the chequered flag';
    });
  }
  $$('[data-stamp]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var slug = btn.getAttribute('data-stamp');
      var key = 'jgp-done:' + slug;
      if (store.get(key) === '1') { store.del(key); refreshStamps(); return; }
      var before = rankFor(store.keys('jgp-done:').length, totalLessons()).rank;
      store.set(key, '1');
      refreshStamps();
      steam(btn);
      var after = rankFor(store.keys('jgp-done:').length, totalLessons()).rank;
      var promo = after !== before ? '<br>' + after.icon + ' <b>Promoted to ' + after.name + '!</b>' : '';
      var certLink = document.querySelector('a[data-cert-link]');
      if (promo && certLink) promo += ' <a href="' + certLink.getAttribute('href') + '">See your certificate →</a>';
      if (promo) shower(50);
      var link = document.querySelector('.nav-group a[data-slug="' + slug + '"]');
      var day = link && link.getAttribute('data-day');
      if (!day) return;
      var group = $$('.nav-group a[data-day="' + day + '"]');
      var left = group.filter(function (a) { return !brewed(a.getAttribute('data-slug')); }).length;
      if (!left) {
        shower(60);
        toast('<b>Podium!</b> Day ' + day + ' is complete. Every session done.' + promo, 4200);
      } else {
        toast('🏁 Lap complete. ' + left + ' session' + (left === 1 ? '' : 's') + ' left today.' + promo, promo ? 4200 : 3200);
      }
    });
  });
  window.addEventListener('storage', function (ev) { if (!ev.key || ev.key.indexOf('jgp-done:') === 0 || ev.key.indexOf('jgp-dbl:') === 0) refreshStamps(); });
  refreshStamps();
  // The first visit to the licence with every lap complete is a graduation.
  if (cert && cert.classList.contains('is-graduated') && store.get('jgp-graduated') !== '1') {
    store.set('jgp-graduated', '1');
    shower(90);
    toast('👑 <b>World Champion!</b> Every lap complete. Type your name and print your racing licence.', 5200);
  }

  // ---- Home: pick up where you left off ----------------------------------------
  var resume = document.querySelector('[data-resume]');
  if (resume) {
    var entries = $$('.menu-entry[data-slug]');
    var count = entries.filter(function (a) { return brewed(a.getAttribute('data-slug')); }).length;
    var next = entries.filter(function (a) { return !brewed(a.getAttribute('data-slug')); })[0];
    if (count && next) {
      var label = next.querySelector('.mi-name').getAttribute('data-label');
      resume.innerHTML = 'Welcome back! ' + count + ' of ' + entries.length + ' laps complete. Next session: <a href="' + next.getAttribute('href') + '">' + label + ' →</a>';
      resume.classList.add('is-on');
    } else if (count && !next) {
      resume.innerHTML = '🏆 Every lap complete. The team principal would like a word about next season.';
      resume.classList.add('is-on');
    }
  }

  // ---- Mobile course menu -----------------------------------------------------
  var toggle = document.querySelector('.nav-toggle');
  if (toggle) {
    var setOpen = function (open) {
      document.body.classList.toggle('nav-open', open);
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    };
    toggle.addEventListener('click', function () { setOpen(!document.body.classList.contains('nav-open')); });
    document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') setOpen(false); });
    $$('#sidebar a').forEach(function (a) { a.addEventListener('click', function () { setOpen(false); }); });
  }

  // ---- Lightbox for screenshots -----------------------------------------------
  var box = document.querySelector('.lightbox');
  if (box) {
    var img = box.querySelector('img');
    var lastFocus = null;
    var close = function () { box.hidden = true; img.removeAttribute('src'); if (lastFocus) lastFocus.focus(); };
    $$('a.zoom').forEach(function (a) {
      a.addEventListener('click', function (ev) {
        if (ev.metaKey || ev.ctrlKey || ev.shiftKey) return;
        ev.preventDefault();
        lastFocus = a;
        var inner = a.querySelector('img');
        img.src = a.getAttribute('href');
        img.alt = inner ? inner.alt : '';
        box.hidden = false;
        box.querySelector('.lightbox-close').focus();
      });
    });
    box.addEventListener('click', close);
    document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && !box.hidden) close(); });
  }

  // ---- Open the house recipe when a link targets it ----------------------------
  function openTarget() {
    if (location.hash !== '#solution') return;
    var d = document.getElementById('solution');
    if (d && d.tagName === 'DETAILS') d.open = true;
  }
  window.addEventListener('hashchange', openTarget);
  openTarget();

  // ---- Reading progress rail ----------------------------------------------------
  if (document.body.classList.contains('is-lesson') || document.body.classList.contains('is-page')) {
    var rail = document.createElement('div');
    rail.className = 'rail'; rail.setAttribute('aria-hidden', 'true');
    document.body.appendChild(rail);
    var paper = document.querySelector('.paper');
    var onScroll = function () {
      if (!paper) return;
      var rect = paper.getBoundingClientRect();
      var total = rect.height - window.innerHeight;
      var p = total > 0 ? Math.min(1, Math.max(0, -rect.top / total)) : 1;
      rail.style.setProperty('--p', p.toFixed(4));
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    onScroll();
  }

  // ---- Table-of-contents scrollspy ----------------------------------------------
  var tocLinks = $$('.toc a[href^="#"]');
  if (tocLinks.length && 'IntersectionObserver' in window) {
    var byId = {};
    tocLinks.forEach(function (a) { byId[decodeURIComponent(a.getAttribute('href').slice(1))] = a; });
    var heads = Object.keys(byId).map(function (id) { return document.getElementById(id); }).filter(Boolean);
    var visible = {};
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { visible[en.target.id] = en.isIntersecting; });
      var current = null;
      for (var i = 0; i < heads.length; i++) {
        if (visible[heads[i].id]) { current = heads[i].id; break; }
        if (heads[i].getBoundingClientRect().top < 120) current = heads[i].id;
      }
      if (!current) return;
      tocLinks.forEach(function (a) { a.classList.remove('is-active'); });
      byId[current].classList.add('is-active');
    }, { rootMargin: '-80px 0px -65% 0px' });
    heads.forEach(function (h) { io.observe(h); });
  }

  // ↑ ↑ ↓ ↓ ← → ← → B A: DRS enabled
  var code = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a'], pos = 0;
  document.addEventListener('keydown', function (ev) {
    var k = ev.key && ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
    pos = k === code[pos] ? pos + 1 : (k === code[0] ? 1 : 0);
    if (pos === code.length) { pos = 0; shower(80); toast('<b>DRS enabled!</b> -XX:+UseFastMode is not a real flag. Measure instead.', 4000); }
  });

  window.jgp = { toast: toast, shower: shower };
})();
