/* ==========================================================
   Site Loader
   - Preloads every asset on the page before revealing it:
     fonts, all <img> (lazy ones are switched to eager so they
     are ready when you scroll), the background video's first
     frame, and the YouTube thumbnails in the video sliders.
   - Shows real progress (never faster than the intro animation,
     never stuck: it gives up waiting after MAX_WAIT).
   - On a repeat visit in the same tab session it plays shorter.
   - Hands off to the page's intro animations via
     window.SiteLoader.onReveal(fn) (used by gsapAnimation.js).
   ========================================================== */
(function () {
  "use strict";

  var root = document.getElementById("site-loader");
  if (!root) return;

  /* ---- Settings ---- */
  var MIN_FIRST = 2600;   // ms: shortest intro on a first visit
  var MIN_REPEAT = 1100;  // ms: shortest intro when already seen this session
  var MAX_WAIT = 9000;    // ms: never wait longer than this for slow assets
  var VIDEO_WAIT = 5000;  // ms: max wait for a background video's first frame

  var html = document.documentElement;
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var seen = false;
  try { seen = sessionStorage.getItem("sl-seen") === "1"; } catch (e) {}
  var MIN = reduce ? 500 : seen ? MIN_REPEAT : MIN_FIRST;

  root.classList.add("is-js");
  html.classList.add("sl-lock");

  /* ---- Block scrolling while the loader is up ---- */
  var keys = { 32: 1, 33: 1, 34: 1, 35: 1, 36: 1, 37: 1, 38: 1, 39: 1, 40: 1 };
  function block(e) {
    if (e.type === "keydown" && !keys[e.keyCode]) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  }
  var blockOpts = { passive: false, capture: true };
  ["wheel", "touchmove", "keydown"].forEach(function (t) {
    window.addEventListener(t, block, blockOpts);
  });
  function unblock() {
    ["wheel", "touchmove", "keydown"].forEach(function (t) {
      window.removeEventListener(t, block, blockOpts);
    });
    html.classList.remove("sl-lock");
  }

  /* ---- Elements ---- */
  var nameEl = root.querySelector(".sl-name");
  var countEl = root.querySelector("[data-sl-count]");
  var tcEl = root.querySelector("[data-sl-tc]");
  var yearEl = root.querySelector("[data-sl-year]");
  var digitEls = root.querySelectorAll(".sl-digit");
  if (yearEl) yearEl.textContent = new Date().getFullYear();

  // Split the name into masked letters
  if (nameEl) {
    var text = nameEl.getAttribute("data-text") || nameEl.textContent;
    var i = 0;
    nameEl.innerHTML = "";
    text.trim().split(/\s+/).forEach(function (word) {
      var w = document.createElement("span");
      w.className = "sl-word";
      for (var c = 0; c < word.length; c++) {
        var ch = document.createElement("span");
        ch.className = "sl-ch";
        ch.style.setProperty("--i", i++);
        ch.textContent = word[c];
        w.appendChild(ch);
      }
      nameEl.appendChild(w);
    });
    nameEl.setAttribute("aria-label", text);
  }

  // Rolling digit strips 0–9
  Array.prototype.forEach.call(digitEls, function (d) {
    var strip = document.createElement("span");
    strip.className = "sl-strip";
    for (var n = 0; n <= 9; n++) {
      var s = document.createElement("span");
      s.textContent = n;
      strip.appendChild(s);
    }
    d.textContent = "";
    d.appendChild(strip);
  });

  /* ---- Asset tracking ---- */
  var total = 0, done = 0, scanned = false;
  function track(start, cap) {
    total++;
    var finished = false;
    function ok() {
      if (finished) return;
      finished = true;
      done++;
    }
    try { start(ok); } catch (e) { ok(); }
    setTimeout(ok, cap || MAX_WAIT);
  }

  // Fonts
  if (document.fonts) {
    track(function (ok) {
      Promise.all([
        document.fonts.load('400 1em "Apfel Grotezk"'),
        document.fonts.load('400 1em "Inter"'),
        document.fonts.load('500 1em "Inter"')
      ]).then(ok, ok);
    });
    track(function (ok) { document.fonts.ready.then(ok, ok); });
  }

  // Start the name animation once its font is ready (or after 700ms)
  var started = false;
  function startIntro() {
    if (started) return;
    started = true;
    requestAnimationFrame(function () { root.classList.add("is-in"); });
  }
  if (document.fonts && document.fonts.load) {
    document.fonts.load('400 1em "Apfel Grotezk"').then(startIntro, startIntro);
  } else {
    startIntro();
  }
  setTimeout(startIntro, 700);

  function ytId(v) {
    if (!v) return null;
    var m = String(v).match(/(?:shorts\/|v=|youtu\.be\/|embed\/)([\w-]{11})/);
    if (m) return m[1];
    return /^[\w-]{11}$/.test(v) ? v : null;
  }

  function scan() {
    // Every image on the page
    var imgs = document.querySelectorAll("img");
    Array.prototype.forEach.call(imgs, function (img) {
      if (root.contains(img)) return;
      if (!img.getAttribute("src") && !img.getAttribute("srcset")) return;
      if (img.loading === "lazy") img.loading = "eager";
      track(function (ok) {
        if (img.complete) return ok();
        img.addEventListener("load", ok, { once: true });
        img.addEventListener("error", ok, { once: true });
      });
    });

    // Background videos: wait for the first frame
    var vids = document.querySelectorAll("video");
    Array.prototype.forEach.call(vids, function (v) {
      track(function (ok) {
        // 3 = NETWORK_NO_SOURCE: this browser can't play it, don't wait
        if (v.readyState >= 2 || v.networkState === 3 || v.error) return ok();
        v.addEventListener("loadeddata", ok, { once: true });
        v.addEventListener("error", ok, true); // capture: <source> errors don't bubble
      }, VIDEO_WAIT);
    });

    // YouTube thumbnails used by the video sliders
    var seenIds = {};
    var yts = document.querySelectorAll("[data-yt]");
    Array.prototype.forEach.call(yts, function (el) {
      var id = ytId(el.getAttribute("data-yt"));
      if (!id || seenIds[id]) return;
      seenIds[id] = 1;
      track(function (ok) {
        var im = new Image();
        im.onload = im.onerror = ok;
        im.src = "https://i.ytimg.com/vi/" + id + "/oar2.jpg";
      });
    });

    // Everything else the browser counts as "the page"
    track(function (ok) {
      if (document.readyState === "complete") return ok();
      window.addEventListener("load", ok, { once: true });
    });

    scanned = true;
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", scan, { once: true });
  } else {
    scan();
  }

  /* ---- Render loop ---- */
  var t0 = performance.now();
  var shown = 0, lastVal = -1, lastCount = "";
  var finished = false;

  function ease(t) { return 1 - Math.pow(1 - t, 2.2); }
  function pad(n) { return n < 10 ? "0" + n : "" + n; }

  function renderValue(v) {
    if (v === lastVal) return;
    lastVal = v;
    var s = ("00" + v).slice(-3);
    for (var k = 0; k < digitEls.length; k++) {
      var d = digitEls[k];
      var strip = d.firstChild;
      if (strip) strip.style.setProperty("--n", s.charAt(k));
      // dim the leading zeros
      var lead = (k === 0 && v < 100) || (k === 1 && v < 10);
      d.classList.toggle("is-dim", lead);
    }
    root.setAttribute("aria-valuenow", v);
  }

  function frame(now) {
    if (finished) return;
    var elapsed = now - t0;
    var real = total ? done / total : 0;
    if (!scanned) real = Math.min(real, 0.3);
    var paced = ease(Math.min(elapsed / MIN, 1));
    var target = Math.min(real, paced);
    if (elapsed > MAX_WAIT) target = 1;

    shown += (target * 100 - shown) * 0.12;
    if (target === 1 && shown > 99.4) shown = 100;

    var v = Math.floor(shown);
    renderValue(v);
    root.style.setProperty("--p", (shown / 100).toFixed(4));

    var c = done + " / " + total + " assets";
    if (countEl && c !== lastCount) { countEl.textContent = c; lastCount = c; }

    if (tcEl) {
      var f = Math.floor(elapsed / 40); // 25 fps timecode
      tcEl.textContent = "00:" + pad(Math.floor(f / 1500) % 60) + ":" + pad(Math.floor(f / 25) % 60) + ":" + pad(f % 25);
    }

    if (v >= 100) return finish();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  /* ---- Reveal ---- */
  var revealed = false, callbacks = [];
  function fireReveal() {
    if (revealed) return;
    revealed = true;
    unblock();
    callbacks.splice(0).forEach(function (fn) {
      try { fn(); } catch (e) { if (window.console) console.error(e); }
    });
  }

  function finish() {
    if (finished) return;
    finished = true;
    renderValue(100);
    root.style.setProperty("--p", 1);
    if (countEl) countEl.textContent = total + " / " + total + " assets";
    try { sessionStorage.setItem("sl-seen", "1"); } catch (e) {}

    root.classList.add("is-done");
    var hold = reduce ? 150 : 650;
    setTimeout(function () {
      root.classList.add("is-leaving");
      // start the page's own intro animations as the shutters lift
      setTimeout(fireReveal, reduce ? 0 : 120);
      setTimeout(function () {
        root.parentNode && root.parentNode.removeChild(root);
      }, reduce ? 500 : 1500);
    }, hold);
  }

  // Absolute safety net (e.g. a tab opened in the background)
  setTimeout(function () {
    if (!finished) { shown = 100; finish(); }
  }, MAX_WAIT + 1500);

  window.SiteLoader = {
    onReveal: function (fn) {
      if (typeof fn !== "function") return;
      if (revealed) fn(); else callbacks.push(fn);
    },
    get revealed() { return revealed; }
  };
})();
