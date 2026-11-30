/* ============================================================
   Smooth (squircle) corners for the video cards
   Plain border-radius makes a circle-arc corner that meets the
   straight edge abruptly. This replaces it with an iOS / Figma
   style "corner smoothing" curve that flows into the edges.

   - Radius comes from the CSS border-radius of .ytn-frame
     (60px for cards, 18px in the full-screen popup).
   - Smoothness: set --corner-smoothing on .yt-native
     (0 = normal round corner, 0.6 = iOS style, 1 = max). Default 0.6.
   ============================================================ */
(function () {
  "use strict";
  if (!window.CSS || !CSS.supports || !CSS.supports("clip-path", 'path("M0 0")')) return;
  if (!("ResizeObserver" in window)) return;

  var rad = function (deg) { return (deg * Math.PI) / 180; };
  var n = function (v) { return Math.round(v * 100) / 100; };

  // Figma-style corner smoothing (same maths as the figma-squircle library)
  function cornerParams(R, s, budget) {
    var p = (1 + s) * R;
    var maxS = budget / R - 1;
    s = Math.max(0, Math.min(s, maxS));
    p = Math.min(p, budget);
    var arcMeasure = 90 * (1 - s);
    var arc = Math.sin(rad(arcMeasure / 2)) * R * Math.SQRT2;
    var alpha = (90 - arcMeasure) / 2;
    var p3p4 = R * Math.tan(rad(alpha / 2));
    var beta = 45 * s;
    var c = p3p4 * Math.cos(rad(beta));
    var d = c * Math.tan(rad(beta));
    var b = (p - arc - c - d) / 3;
    var a = 2 * b;
    return { a: n(a), b: n(b), c: n(c), d: n(d), p: n(p), arc: n(arc), R: n(R) };
  }

  function squirclePath(w, h, radius, smoothing) {
    var budget = Math.min(w, h) / 2;
    var R = Math.min(radius, budget);
    if (R <= 0) return null;
    var k = cornerParams(R, smoothing, budget);
    var a = k.a, b = k.b, c = k.c, d = k.d, p = k.p, A = k.arc, r = k.R;
    var ab = n(a + b), bc = n(b + c), abc = n(a + b + c);
    return [
      "M", n(w - p), 0,
      "c", a, 0, ab, 0, abc, d,
      "a", r, r, 0, 0, 1, A, A,
      "c", d, c, d, bc, d, abc,
      "L", w, n(h - p),
      "c", 0, a, 0, ab, -d, abc,
      "a", r, r, 0, 0, 1, -A, A,
      "c", -c, d, -bc, d, -abc, d,
      "L", p, h,
      "c", -a, 0, -ab, 0, -abc, -d,
      "a", r, r, 0, 0, 1, -A, -A,
      "c", -d, -c, -d, -bc, -d, -abc,
      "L", 0, p,
      "c", 0, -a, 0, -ab, d, -abc,
      "a", r, r, 0, 0, 1, A, -A,
      "c", c, -d, bc, -d, abc, -d,
      "Z"
    ].join(" ");
  }

  function apply(card) {
    var w = card.offsetWidth, h = card.offsetHeight;
    if (!w || !h) return;
    var cs = getComputedStyle(card);
    var frame = card.querySelector(".ytn-frame");
    var radius = parseFloat(getComputedStyle(frame || card).borderTopLeftRadius) || parseFloat(cs.borderTopLeftRadius) || 0;
    var sm = parseFloat(cs.getPropertyValue("--corner-smoothing"));
    if (isNaN(sm)) sm = 0.6;
    var key = w + "x" + h + "r" + radius + "s" + sm;
    if (card._scKey === key) return;
    card._scKey = key;
    var d = squirclePath(w, h, radius, sm);
    card.style.clipPath = d ? 'path("' + d + '")' : "";
    card.classList.add("has-smooth-corners");
  }

  var ro = new ResizeObserver(function (entries) {
    for (var i = 0; i < entries.length; i++) apply(entries[i].target);
  });

  function watch(el) {
    if (el._scWatched) return;
    el._scWatched = true;
    ro.observe(el);
    apply(el);
  }
  function scan(root) {
    if (root.nodeType !== 1) return;
    if (root.classList.contains("yt-native")) watch(root);
    var list = root.querySelectorAll(".yt-native");
    for (var i = 0; i < list.length; i++) watch(list[i]);
  }

  function init() {
    scan(document.body);
    // cards added later (e.g. the full-screen popup)
    new MutationObserver(function (muts) {
      for (var i = 0; i < muts.length; i++) {
        var added = muts[i].addedNodes;
        for (var j = 0; j < added.length; j++) scan(added[j]);
      }
    }).observe(document.body, { childList: true, subtree: true });
    // class changes (e.g. becoming .is-modal) change the radius
    window.addEventListener("resize", function () {
      var list = document.querySelectorAll(".yt-native");
      for (var i = 0; i < list.length; i++) { list[i]._scKey = ""; apply(list[i]); }
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
