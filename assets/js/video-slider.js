/* ============================================================
   Video slider — smooth, endless, auto-scrolling centre-mode carousel
   for .yt-native cards. Needs swiper-bundle.min.js. Load BEFORE yt-native.js.

   Markup:
     <div class="video-slider">
       <div class="yt-native" data-yt="VIDEO_ID_OR_URL"></div>
       ...
     </div>

   Options (on the .video-slider element):
     data-autoplay="false"  turn auto-scroll off
     data-delay="3000"      time each video stays in the centre (ms)

   Auto-scroll stops while a video is playing (or full screen is open),
   pauses while the mouse is over the slider, and resumes afterwards.
   ============================================================ */
(function () {
  "use strict";
  if (typeof Swiper === "undefined") return;

  var ICON_PREV = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>';
  var ICON_NEXT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>';

  var SIDE_SCALE = 0.84;   // size of side cards (1 = same as centre)
  var SIDE_OPACITY = 0.5;  // opacity of side cards
  var SPEED = 850;         // slide animation time (ms)
  var MIN_SLIDES = 10;     // short lists are repeated so the loop always has cards on both sides

  var sliders = [];

  function isModalOpen() {
    return document.documentElement.classList.contains("ytn-lock");
  }

  function setup(root) {
    var items = Array.prototype.filter.call(root.children, function (el) {
      return el.classList.contains("yt-native");
    });
    var n = items.length;
    if (!n) return;

    var loop = n > 1;
    var sets = loop ? Math.max(1, Math.ceil(MIN_SLIDES / n)) : 1;

    var sw = document.createElement("div");
    sw.className = "swiper video-slider_swiper";
    var wrapper = document.createElement("div");
    wrapper.className = "swiper-wrapper";
    for (var s = 0; s < sets; s++) {
      items.forEach(function (card) {
        var el = s === 0 ? card : card.cloneNode(true);
        el.setAttribute("data-yt-lazy", "");
        var slide = document.createElement("div");
        slide.className = "swiper-slide video-slider_slide";
        if (s > 0) slide.setAttribute("aria-hidden", "true");
        slide.appendChild(el);
        wrapper.appendChild(slide);
      });
    }
    sw.appendChild(wrapper);

    var nav = document.createElement("div");
    nav.className = "video-slider_nav";
    var dotsHtml = "";
    for (var d = 0; d < n; d++) {
      dotsHtml += '<button type="button" class="video-slider_dot" aria-label="Go to video ' + (d + 1) + '"></button>';
    }
    nav.innerHTML =
      '<button type="button" class="video-slider_btn video-slider_prev" aria-label="Previous video">' + ICON_PREV + "</button>" +
      '<div class="video-slider_dots">' + dotsHtml + "</div>" +
      '<button type="button" class="video-slider_btn video-slider_next" aria-label="Next video">' + ICON_NEXT + "</button>";

    root.appendChild(sw);
    if (n > 1) root.appendChild(nav);
    root.classList.add("is-ready");

    var dots = nav.querySelectorAll(".video-slider_dot");
    var autoOn = loop && root.getAttribute("data-autoplay") !== "false";
    var delay = parseInt(root.getAttribute("data-delay"), 10) || 3000;
    var visible = false, hovering = false, dragging = false, timer = null;
    var swiper = null;

    /* ---- helpers ---- */
    function cardOf(slide) { return slide && slide.firstElementChild; }
    function ytn(slide) { var c = cardOf(slide); return c && c._ytn; }

    function applyFx(sw) {
      for (var i = 0; i < sw.slides.length; i++) {
        var p = Math.min(Math.abs(sw.slides[i].progress || 0), 1);
        var card = cardOf(sw.slides[i]);
        if (!card) continue;
        card.style.transform = "scale(" + (1 - (1 - SIDE_SCALE) * p).toFixed(4) + ")";
        card.style.opacity = (1 - (1 - SIDE_OPACITY) * p).toFixed(3);
      }
    }
    function setDuration(sw, ms) {
      for (var i = 0; i < sw.slides.length; i++) {
        var card = cardOf(sw.slides[i]);
        if (card) card.style.transitionDuration = ms + "ms";
      }
    }
    function isBusy() {
      if (isModalOpen()) return true;
      if (!swiper) return false;
      for (var i = 0; i < swiper.slides.length; i++) {
        var y = ytn(swiper.slides[i]);
        if (y && y.wantPlay) return true;
      }
      return false;
    }
    function pauseHidden(sw) {
      for (var i = 0; i < sw.slides.length; i++) {
        if (i === sw.activeIndex) continue;
        var y = ytn(sw.slides[i]);
        if (y && y.wantPlay) y.pause();
      }
    }
    // Only the centre card keeps a YouTube player; the rest go back to their cover
    function unloadHidden(sw) {
      for (var i = 0; i < sw.slides.length; i++) {
        if (i === sw.activeIndex) continue;
        var y = ytn(sw.slides[i]);
        if (y && y.player && y.unload) y.unload();
      }
    }
    // Pre-load the centre player when the user is about to interact (mouse over the slider)
    function warmActive() {
      if (!swiper || !hovering) return;
      var y = ytn(swiper.slides[swiper.activeIndex]);
      if (y) y.init();
    }
    function updateDots(sw) {
      var real = sw.realIndex % n;
      for (var i = 0; i < dots.length; i++) dots[i].classList.toggle("is-active", i === real);
    }

    /* ---- auto-scroll ---- */
    function canRun() {
      return autoOn && swiper && visible && !hovering && !dragging &&
        !document.hidden && !swiper.animating && !isBusy();
    }
    function syncAuto() {
      clearTimeout(timer);
      timer = null;
      if (canRun()) timer = setTimeout(tick, delay);
    }
    function tick() {
      timer = null;
      if (canRun()) swiper.slideNext(); // transitionEnd schedules the next one
    }

    // Swiper is created the first time the slider is on screen
    // (a slider inside a closed accordion has no size yet).
    function create() {
    if (swiper) return;
    swiper = new Swiper(sw, {
      loop: loop,
      slidesPerView: "auto",
      centeredSlides: true,
      spaceBetween: 16,
      speed: SPEED,
      initialSlide: n > 2 ? Math.floor((n - 1) / 2) : 0,
      grabCursor: true,
      watchSlidesProgress: true,
      threshold: 6,
      resistanceRatio: 0.55,
      longSwipesRatio: 0.25,
      focusableElements: "input, select, option, textarea, video, label",
      noSwipingSelector: ".ytn-progress",
      keyboard: { enabled: true, onlyInViewport: true },
      breakpoints: {
        0: { spaceBetween: 12 },
        576: { spaceBetween: 16 }
      },
      on: {
        init: function (sw) { setDuration(sw, 0); applyFx(sw); updateDots(sw); },
        progress: applyFx,
        resize: applyFx,
        setTransition: setDuration,
        slideChange: function (sw) { pauseHidden(sw); updateDots(sw); },
        transitionEnd: function (sw) { unloadHidden(sw); warmActive(); syncAuto(); },
        touchStart: function () { dragging = true; clearTimeout(timer); },
        touchEnd: function (sw) {
          dragging = false;
          setTimeout(function () { if (!sw.animating) syncAuto(); }, 60);
        }
      }
    });
    }

    /* ---- controls ---- */
    nav.querySelector(".video-slider_prev").addEventListener("click", function () { if (swiper) swiper.slidePrev(); });
    nav.querySelector(".video-slider_next").addEventListener("click", function () { if (swiper) swiper.slideNext(); });
    Array.prototype.forEach.call(dots, function (dot, i) {
      dot.addEventListener("click", function () {
        if (!swiper) return;
        // go to the nearest copy of video i, in either direction
        var total = swiper.slides.length, cur = swiper.realIndex, best = null, bestDist = Infinity;
        for (var k = i; k < total; k += n) {
          var dist = Math.min(Math.abs(k - cur), total - Math.abs(k - cur));
          if (dist < bestDist) { bestDist = dist; best = k; }
        }
        if (best !== null && best !== cur) swiper.slideToLoop(best);
      });
    });

    // Clicking a side card brings it to the centre (instead of playing it)
    sw.addEventListener("click", function (e) {
      var slide = e.target.closest(".swiper-slide");
      if (!slide || !swiper) return;
      var idx = swiper.slides.indexOf(slide);
      if (idx > -1 && idx !== swiper.activeIndex) {
        e.preventDefault();
        e.stopPropagation();
        if (idx < swiper.activeIndex) swiper.slidePrev(); else swiper.slideNext();
      }
    }, true);

    // Pause auto-scroll while the mouse is over the slider (desktop only)
    if (window.matchMedia && window.matchMedia("(hover: hover)").matches) {
      root.addEventListener("mouseenter", function () { hovering = true; clearTimeout(timer); warmActive(); });
      root.addEventListener("mouseleave", function () { hovering = false; syncAuto(); });
    }

    // A video started / stopped inside this slider
    root.addEventListener("ytn:play", function () { syncAuto(); });
    root.addEventListener("ytn:pause", function () { setTimeout(syncAuto, 50); });

    // Only run while the slider is on screen (and its accordion panel is open)
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (entries) {
        visible = entries[0].isIntersecting;
        if (visible) {
          if (!swiper) create();
          else { swiper.update(); applyFx(swiper); }
        }
        syncAuto();
      }, { threshold: 0.25 }).observe(root);
    } else {
      visible = true;
      create();
      syncAuto();
    }

    var panel = root.closest(".collapse");
    if (panel) {
      panel.addEventListener("shown.bs.collapse", function () { if (swiper) { swiper.update(); applyFx(swiper); } });
    }

    sliders.push({ sync: syncAuto });
  }

  Array.prototype.forEach.call(document.querySelectorAll(".video-slider"), setup);

  function syncAll() { setTimeout(function () { sliders.forEach(function (s) { s.sync(); }); }, 50); }
  document.addEventListener("ytn:modalopen", syncAll);
  document.addEventListener("ytn:modalclose", syncAll);
  document.addEventListener("visibilitychange", syncAll);
})();
