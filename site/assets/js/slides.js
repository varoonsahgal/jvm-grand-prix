/* JVM Grand Prix · slide engine.
   One deck per page: every slide is a .frame; this shows one at a time, scaled to fit, and handles keys, swipes,
   steps (lists that build up, quiz answers), the overview, speaker notes, a presenter window, black-out,
   full screen and pit-stop break countdowns. No dependencies. */
(function () {
  'use strict';
  var deck = document.querySelector('[data-deck]');
  if (!deck) return;
  var stage = deck.querySelector('[data-stage]');
  var frames = Array.prototype.slice.call(deck.querySelectorAll('[data-frame]'));
  var total = frames.length;
  var $ = function (sel) { return deck.querySelector(sel); };
  var current = -1;
  var presenter = /[?&]presenter\b/.test(location.search);
  var channel = null;
  try { channel = new BroadcastChannel('jgp-slides-' + location.pathname); } catch (_) { /* old browser: no sync */ }

  // ---- steps: what one press of → reveals before moving on ------------------------------
  frames.forEach(function (frame, i) {
    frame.setAttribute('data-n', String(i + 1));
    var slide = frame.querySelector('.slide');
    var steps = [];
    if (slide.classList.contains('is-steps')) {
      steps = Array.prototype.slice.call(slide.querySelectorAll('.slide-body > ul > li, .slide-body > ol > li, .col > ul > li, .col > ol > li, .slide-body > .fragment, .col > .fragment'));
      steps.forEach(function (el) { el.setAttribute('data-step', ''); });
    }
    if (slide.classList.contains('is-quiz')) steps.push({ quiz: slide });
    frame._steps = steps;
    frame._shown = steps.length;
  });

  function setStep(frame, shown) {
    frame._shown = Math.max(0, Math.min(shown, frame._steps.length));
    frame._steps.forEach(function (el, k) {
      var on = k < frame._shown;
      if (el.quiz) el.quiz.classList.toggle('is-revealed', on);
      else el.classList.toggle('is-hidden', !on);
    });
  }

  // ---- scaling: fit 1280 × 720 into whatever space the stage has ------------------------------
  function fit() {
    var r = stage.getBoundingClientRect();
    var pad = deck.classList.contains('is-idle') || deck.classList.contains('is-full') ? 1 : 0.97;
    var s = Math.min(r.width / 1280, r.height / 720) * pad;
    deck.style.setProperty('--scale', String(Math.max(s, 0.1)));
    if (deck.classList.contains('is-overview')) {
      var f = frames[0].getBoundingClientRect();
      deck.style.setProperty('--thumb', String(f.width / 1280));
    }
    fitPresenter();
  }

  // ---- going to a slide -----------------------------------------------------------------------
  function go(i, opts) {
    opts = opts || {};
    i = Math.max(0, Math.min(total - 1, i));
    var dir = i > current ? 'from-right' : i < current ? 'from-left' : '';
    if (current >= 0 && frames[current]) frames[current].classList.remove('is-current', 'from-right', 'from-left');
    var frame = frames[i];
    // arriving forwards starts with nothing revealed; arriving backwards shows everything
    if (opts.step != null) setStep(frame, opts.step);
    else setStep(frame, dir === 'from-left' ? frame._steps.length : 0);
    frame.classList.add('is-current');
    if (dir && !opts.quiet) frame.classList.add(dir);
    current = i;
    $('[data-current]').textContent = String(i + 1);
    $('[data-progress]').style.width = (total > 1 ? (i / (total - 1)) * 100 : 100) + '%';
    if (history.replaceState) history.replaceState(null, '', location.pathname + location.search + '#' + (i + 1));
    showNotes();
    breakTimer(frame);
    if (deck.classList.contains('is-overview') && !opts.keepOverview) frame.scrollIntoView({ block: 'nearest' });
    if (!opts.remote) broadcast();
    updatePresenter();
  }

  function next() {
    var f = frames[current];
    if (f._shown < f._steps.length) { setStep(f, f._shown + 1); broadcast(); updatePresenter(); }
    else if (current < total - 1) go(current + 1);
  }
  function prev() {
    var f = frames[current];
    if (f._shown > 0 && f._steps.length) { setStep(f, f._shown - 1); broadcast(); updatePresenter(); }
    else if (current > 0) go(current - 1);
  }

  // ---- notes ----------------------------------------------------------------------------------
  var notesPanel = $('[data-notes-panel]');
  function notesHtml(i) {
    var n = frames[i] && frames[i].querySelector('[data-notes]');
    return n ? n.innerHTML : '<p><em>No notes for this slide.</em></p>';
  }
  function showNotes() {
    if (notesPanel.hidden) return;
    $('[data-notes-n]').textContent = String(current + 1);
    $('[data-notes-body]').innerHTML = notesHtml(current);
  }
  function toggleNotes() {
    notesPanel.hidden = !notesPanel.hidden;
    press('notes', !notesPanel.hidden);
    showNotes();
  }

  // ---- overview -------------------------------------------------------------------------------
  function toggleOverview(force) {
    var on = force != null ? force : !deck.classList.contains('is-overview');
    deck.classList.toggle('is-overview', on);
    press('overview', on);
    fit();
    if (on) frames[current].scrollIntoView({ block: 'center' });
  }
  stage.addEventListener('click', function (ev) {
    if (!deck.classList.contains('is-overview')) return;
    var f = ev.target.closest('[data-frame]');
    if (!f) return;
    ev.preventDefault();
    toggleOverview(false);
    go(frames.indexOf(f), { quiet: true });
  });

  // ---- help, black-out, full screen -----------------------------------------------------------
  var help = $('[data-help]');
  var blackout = $('[data-blackout]');
  function toggleHelp(force) { help.hidden = force != null ? !force : !help.hidden; press('help', !help.hidden); }
  function toggleBlackout() { blackout.hidden = !blackout.hidden; }
  function toggleFullscreen() {
    var d = document;
    if (d.fullscreenElement) { if (d.exitFullscreen) d.exitFullscreen(); }
    else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(function () {});
  }
  document.addEventListener('fullscreenchange', function () {
    deck.classList.toggle('is-full', Boolean(document.fullscreenElement));
    press('fullscreen', Boolean(document.fullscreenElement));
    setTimeout(fit, 50);
  });
  blackout.addEventListener('click', toggleBlackout);
  function press(act, on) {
    var b = deck.querySelector('[data-act="' + act + '"]');
    if (b) b.setAttribute('aria-pressed', on ? 'true' : 'false');
  }

  // in full screen, the bar and buttons step aside until the mouse moves
  var idleTimer = null;
  function wake() {
    deck.classList.remove('is-idle');
    clearTimeout(idleTimer);
    if (document.fullscreenElement && !presenter) idleTimer = setTimeout(function () { deck.classList.add('is-idle'); fit(); }, 2500);
  }
  document.addEventListener('mousemove', function () { var was = deck.classList.contains('is-idle'); wake(); if (was) fit(); });

  // ---- pit-stop countdown: "## 🛞 Pit stop · 15 minutes" counts down 15:00 -------------------
  function breakTimer(frame) {
    var el = frame.querySelector('[data-break-timer]');
    if (!el || el._running) return;
    var h = frame.querySelector('h2, h1');
    var m = h && h.textContent.match(/(\d+)\s*min/);
    if (!m) return;
    var end = Date.now() + Number(m[1]) * 60000;
    el._running = true;
    (function tick() {
      var left = Math.max(0, Math.round((end - Date.now()) / 1000));
      el.textContent = left ? Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0') : 'Back on track!';
      el.classList.toggle('is-done', !left);
      if (left) setTimeout(tick, 500);
    })();
  }

  // ---- presenter view: a second window with notes, the next slide and a clock ----------------
  var side = null;
  var started = Date.now();
  function openPresenter() {
    var url = location.pathname + '?presenter#' + (current + 1);
    window.open(url, 'jgp-presenter', 'width=1200,height=760');
  }
  if (presenter) {
    deck.classList.add('is-presenter');
    side = document.createElement('aside');
    side.className = 'presenter-side';
    side.innerHTML = '<div class="presenter-clock"><span data-elapsed>0:00</span><small data-now></small></div>' +
      '<p class="presenter-next-label">Next</p><div class="presenter-next" data-next></div>' +
      '<div class="presenter-notes" data-pnotes></div>';
    deck.appendChild(side);
    setInterval(function () {
      var s = Math.floor((Date.now() - started) / 1000);
      side.querySelector('[data-elapsed]').textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
      side.querySelector('[data-now]').textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }, 1000);
  }
  function updatePresenter() {
    if (!side) return;
    var box = side.querySelector('[data-next]');
    box.innerHTML = '';
    var f = frames[current];
    var label = side.querySelector('.presenter-next-label');
    if (f._shown < f._steps.length) { label.textContent = 'Next: one more step on this slide'; }
    else if (frames[current + 1]) {
      label.textContent = 'Next: slide ' + (current + 2);
      var clone = frames[current + 1].querySelector('.slide').cloneNode(true);
      Array.prototype.forEach.call(clone.querySelectorAll('.is-hidden'), function (el) { el.classList.remove('is-hidden'); });
      box.appendChild(clone);
    } else { label.textContent = 'Last slide'; }
    side.querySelector('[data-pnotes]').innerHTML = notesHtml(current);
    fitPresenter();
  }
  function fitPresenter() {
    if (!side) return;
    var box = side.querySelector('[data-next]');
    var s = box.querySelector('.slide');
    if (s) s.style.transform = 'scale(' + box.clientWidth / 1280 + ')';
  }

  function broadcast() {
    if (channel) channel.postMessage({ i: current, step: frames[current]._shown });
  }
  if (channel) channel.onmessage = function (ev) {
    var d = ev.data || {};
    if (typeof d.i !== 'number') return;
    if (d.i !== current) go(d.i, { step: d.step, remote: true, quiet: true });
    else { setStep(frames[current], d.step); updatePresenter(); }
  };

  // ---- input ----------------------------------------------------------------------------------
  var actions = {
    next: next, prev: prev, overview: function () { toggleOverview(); }, notes: toggleNotes,
    presenter: openPresenter, fullscreen: toggleFullscreen, help: function () { toggleHelp(); },
  };
  deck.addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-act]');
    if (b && actions[b.getAttribute('data-act')]) { ev.preventDefault(); actions[b.getAttribute('data-act')](); b.blur(); }
  });
  document.addEventListener('keydown', function (ev) {
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(ev.target.tagName)) return;
    var k = ev.key;
    var handled = true;
    if (k === 'ArrowRight' || k === 'ArrowDown' || k === 'PageDown' || k === ' ' || k === 'Spacebar') { if (deck.classList.contains('is-overview')) go(current + 1, { keepOverview: true }); else next(); }
    else if (k === 'ArrowLeft' || k === 'ArrowUp' || k === 'PageUp' || k === 'Backspace') { if (deck.classList.contains('is-overview')) go(current - 1, { keepOverview: true }); else prev(); }
    else if (k === 'Home') go(0);
    else if (k === 'End') go(total - 1);
    else if (k === 'Enter' && deck.classList.contains('is-overview')) toggleOverview(false);
    else if (k === 'Escape') { if (!help.hidden) toggleHelp(false); else if (!blackout.hidden) toggleBlackout(); else toggleOverview(); }
    else if (k === 'o' || k === 'O') toggleOverview();
    else if (k === 'n' || k === 'N') toggleNotes();
    else if (k === 'p' || k === 'P') openPresenter();
    else if (k === 'f' || k === 'F') toggleFullscreen();
    else if (k === 'b' || k === 'B' || k === '.') toggleBlackout();
    else if (k === '?' || k === 'h' || k === 'H') toggleHelp();
    else handled = false;
    if (handled) { ev.preventDefault(); wake(); }
  });
  var touch = null;
  stage.addEventListener('touchstart', function (ev) { if (ev.touches.length === 1) touch = { x: ev.touches[0].clientX, y: ev.touches[0].clientY }; }, { passive: true });
  stage.addEventListener('touchend', function (ev) {
    if (!touch || deck.classList.contains('is-overview')) return;
    var dx = ev.changedTouches[0].clientX - touch.x;
    var dy = ev.changedTouches[0].clientY - touch.y;
    touch = null;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) { if (dx < 0) next(); else prev(); }
  });
  window.addEventListener('resize', fit);
  window.addEventListener('hashchange', function () {
    var n = parseInt(location.hash.replace(/^#(slide-)?/, ''), 10);
    if (n && n - 1 !== current) go(n - 1, { quiet: true });
  });

  var start = parseInt(location.hash.replace(/^#(slide-)?/, ''), 10);
  fit();
  go(start ? start - 1 : 0, { quiet: true });
  deck.classList.add('is-ready');
})();
