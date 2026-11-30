/* ============================================================
   Native-feel YouTube players + full-screen popup
   Markup: <div class="yt-native" data-yt="VIDEO_ID or full YouTube/Shorts URL"></div>
   Optional: data-poster="assets/images/my-cover.jpg"  (custom cover image)
             data-yt-lazy   (don't pre-load the player; used by the video slider)
   Events (bubble): "ytn:play" / "ytn:pause" on the card, "ytn:modalopen" / "ytn:modalclose" on document
             data-ratio="4/5"   (video shape; normally detected automatically)
   All cards share one frame size (set with --card-ratio on .video-reel).
   ============================================================ */
(function () {
  "use strict";

  var cards = Array.prototype.slice.call(document.querySelectorAll(".yt-native"));
  if (!cards.length) return;

  var ICON_PLAY = '<svg class="ic-play" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15a1 1 0 0 0 1.5.86l12.5-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5z"/></svg>';
  var ICON_PAUSE = '<svg class="ic-pause" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4.5" width="4" height="15" rx="1.2"/><rect x="14" y="4.5" width="4" height="15" rx="1.2"/></svg>';
  var ICON_SOUND = '<svg class="ic-on" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4V5z" fill="currentColor"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/></svg>';
  var ICON_MUTED = '<svg class="ic-off" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4V5z" fill="currentColor"/><path d="m16 9 6 6"/><path d="m22 9-6 6"/></svg>';
  var ICON_EXPAND = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6"/><path d="M9 21H3v-6"/><path d="M21 3l-7 7"/><path d="M3 21l7-7"/></svg>';
  var ICON_CLOSE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12"/><path d="M18 6 6 18"/></svg>';

  function parseId(value) {
    value = (value || "").trim();
    if (/^[\w-]{11}$/.test(value)) return value;
    var m = value.match(/(?:shorts\/|youtu\.be\/|[?&]v=|embed\/|live\/)([\w-]{11})/);
    return m ? m[1] : null;
  }

  function parseRatio(v) {
    if (!v) return 0;
    var p = String(v).split(/\s*[:\/x]\s*/).map(parseFloat);
    if (p.length === 2 && p[0] > 0 && p[1] > 0) return p[0] / p[1];
    return parseFloat(v) || 0;
  }

  // Tell other scripts (e.g. the video slider) when a video starts / stops
  function emit(target, name) {
    var ev;
    try { ev = new CustomEvent(name, { bubbles: true }); }
    catch (e) { ev = document.createEvent("Event"); ev.initEvent(name, true, false); }
    target.dispatchEvent(ev);
  }

  var apiPromise = null;
  function loadAPI() {
    if (apiPromise) return apiPromise;
    apiPromise = new Promise(function (resolve) {
      if (window.YT && window.YT.Player) return resolve(window.YT);
      var prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = function () {
        if (typeof prev === "function") prev();
        resolve(window.YT);
      };
      var s = document.createElement("script");
      s.src = "https://www.youtube.com/iframe_api";
      s.async = true;
      document.head.appendChild(s);
    });
    return apiPromise;
  }

  // The player is rendered at desktop size (min 480px wide) and scaled down,
  // so YouTube's own UI becomes tiny. Extra hidden space above/below the video
  // holds YouTube's title, channel name, Like/Share buttons and logo, which are clipped away.
  var BASE_WIDTH = 480, CROP = 200;
  var current = null;

  /* ---------------- Card ---------------- */
  function Card(el, opts) {
    this.el = el;
    this.opts = opts || {};
    this.id = parseId(el.getAttribute("data-yt"));
    if (!this.id) return;
    this.player = null;
    this.ready = false;
    this.wantPlay = false;
    this.userMuted = false;
    this.raf = null;
    this.vr = parseRatio(el.getAttribute("data-ratio")) || this.opts.ratio || 9 / 16;
    this.build();
  }

  Card.prototype.build = function () {
    var el = this.el, id = this.id, self = this;

    el.innerHTML =
      '<div class="ytn-frame">' +
        '<img class="ytn-backdrop" alt="" aria-hidden="true">' +
        '<div class="ytn-clip">' +
          '<div class="ytn-stage"><div></div></div>' +
          '<img class="ytn-poster" alt="">' +
        '</div>' +
        '<div class="ytn-shade"></div>' +
        '<button type="button" class="ytn-hit" aria-label="Play video"></button>' +
        '<span class="ytn-play">' + ICON_PLAY + ICON_PAUSE + '<span class="ytn-spinner"></span></span>' +
        (this.opts.modal ? '' : '<button type="button" class="ytn-expand" aria-label="Watch full screen">' + ICON_EXPAND + '</button>') +
        '<button type="button" class="ytn-mute" aria-label="Mute">' + ICON_SOUND + ICON_MUTED + '</button>' +
        '<div class="ytn-progress"><div class="ytn-progress-track"><div class="ytn-progress-fill"></div></div></div>' +
      '</div>';

    this.frame = el.querySelector(".ytn-frame");
    this.clip = el.querySelector(".ytn-clip");
    this.stage = el.querySelector(".ytn-stage");
    this.mount = el.querySelector(".ytn-stage > div");
    this.hit = el.querySelector(".ytn-hit");
    this.fill = el.querySelector(".ytn-progress-fill");

    // Cover image: custom > original-shape thumbnail > HD > standard
    var custom = el.getAttribute("data-poster");
    var sources = (custom ? [custom] : []).concat([
      "https://i.ytimg.com/vi/" + id + "/oar2.jpg",
      "https://i.ytimg.com/vi/" + id + "/maxresdefault.jpg",
      "https://i.ytimg.com/vi/" + id + "/hqdefault.jpg"
    ]);
    var bg = el.querySelector(".ytn-backdrop"), img = el.querySelector(".ytn-poster");
    var i = 0;
    img.onerror = function () { if (++i < sources.length) { img.src = sources[i]; bg.src = sources[i]; } };
    img.src = bg.src = sources[0];

    // Detect the video's shape from YouTube's original-aspect thumbnail
    if (!el.getAttribute("data-ratio") && !this.opts.ratio) {
      var probe = new Image();
      probe.onload = function () {
        if (probe.naturalWidth > 200) { self.vr = probe.naturalWidth / probe.naturalHeight; self.layout(); }
      };
      probe.src = "https://i.ytimg.com/vi/" + id + "/oar2.jpg";
    }

    this.hit.addEventListener("click", function () { self.toggle(); });
    el.querySelector(".ytn-mute").addEventListener("click", function (e) {
      e.stopPropagation();
      self.setMuted(!self.userMuted);
    });
    el.querySelector(".ytn-progress").addEventListener("click", function (e) {
      e.stopPropagation();
      if (!self.ready) return;
      var r = this.getBoundingClientRect();
      var pct = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
      self.player.seekTo((self.player.getDuration() || 0) * pct, true);
      self.fill.style.width = pct * 100 + "%";
    });
    var ex = el.querySelector(".ytn-expand");
    if (ex) ex.addEventListener("click", function (e) { e.stopPropagation(); openModal(self); });

    this.layout();
    if ("ResizeObserver" in window) {
      this.ro = new ResizeObserver(function () { self.layout(); });
      this.ro.observe(this.frame);
    } else {
      window.addEventListener("resize", function () { self.layout(); });
    }
  };

  // Fit the whole video inside the frame (no cropping); the blurred cover fills any space around it.
  Card.prototype.layout = function () {
    var w = this.frame.clientWidth, h = this.frame.clientHeight;
    if (w < 10 || h < 10) return;
    var vr = this.vr, vw, vh;
    if (w / h > vr) { vh = h; vw = h * vr; } else { vw = w; vh = w / vr; }
    var c = this.clip.style;
    c.width = vw + "px";
    c.height = vh + "px";
    c.left = (w - vw) / 2 + "px";
    c.top = (h - vh) / 2 + "px";

    var k = Math.max(1, BASE_WIDTH / vw);
    var st = this.stage.style;
    st.width = vw * k + "px";
    st.height = vh * k + CROP * 2 + "px";
    st.top = -CROP / k + "px";
    st.transform = "scale(" + 1 / k + ")";
  };

  Card.prototype.init = function () {
    if (this.player) return;
    var self = this, id = this.id;
    var vars = {
      autoplay: 0, controls: 0, rel: 0, playsinline: 1, modestbranding: 1,
      iv_load_policy: 3, disablekb: 1, fs: 0, cc_load_policy: 0, enablejsapi: 1
    };
    if (this.opts.start > 1) vars.start = Math.floor(this.opts.start);
    if (/^https?:/.test(location.protocol)) vars.origin = location.origin;

    this.player = { _pending: true };
    var gen = this.gen = (this.gen || 0) + 1;
    loadAPI().then(function (YT) {
      if (self.destroyed || gen !== self.gen) return;
      self.player = new YT.Player(self.mount, {
        videoId: id,
        host: "https://www.youtube.com",
        playerVars: vars,
        events: {
          onReady: function () {
            self.ready = true;
            var f = self.player.getIframe();
            f.setAttribute("tabindex", "-1");
            f.setAttribute("title", "Video");
            if (self.userMuted) self.player.mute();
            if (self.wantPlay) self.play();
          },
          onStateChange: function (e) { self.onState(e.data); },
          onError: function () { self.el.classList.remove("is-loading"); }
        }
      });
    });
  };

  Card.prototype.onState = function (s) {
    var el = this.el, self = this;
    if (s === 1) { // playing
      el.classList.add("is-playing", "is-started");
      el.classList.remove("is-loading", "is-paused");
      this.hit.setAttribute("aria-label", "Pause video");
      clearTimeout(this.revealTimer);
      this.revealTimer = setTimeout(function () { el.classList.add("is-revealed"); }, 300);
      // show our pause icon for a moment (covers YouTube's own start indicator)
      el.classList.add("is-hint");
      clearTimeout(this.hintTimer);
      this.hintTimer = setTimeout(function () { el.classList.remove("is-hint"); }, 3200);
      this.loop();
    } else if (s === 2) { // paused
      if (this.wantPlay) { this.wantPlay = false; emit(el, "ytn:pause"); }
      clearTimeout(this.revealTimer);
      clearTimeout(this.hintTimer);
      el.classList.remove("is-playing", "is-loading", "is-hint");
      el.classList.add("is-paused");
      this.hit.setAttribute("aria-label", "Play video");
      this.stopLoop();
    } else if (s === 3) { // buffering
      if (this.wantPlay) el.classList.add("is-loading");
    } else if (s === 0) { // ended -> loop
      this.player.seekTo(0, true);
      this.player.playVideo();
    }
  };

  Card.prototype.loop = function () {
    var self = this;
    this.stopLoop();
    (function tick() {
      if (!self.ready || self.destroyed) return;
      var d = self.player.getDuration(), t = self.player.getCurrentTime();
      if (d) {
        self.fill.style.width = (t / d) * 100 + "%";
        // restart just before the end so YouTube's end screen never appears
        if (d - t < 0.35) self.player.seekTo(0, true);
      }
      self.raf = requestAnimationFrame(tick);
    })();
  };
  Card.prototype.stopLoop = function () { if (this.raf) cancelAnimationFrame(this.raf); this.raf = null; };

  Card.prototype.setMuted = function (m) {
    this.userMuted = m;
    this.el.classList.toggle("is-muted", m);
    this.el.querySelector(".ytn-mute").setAttribute("aria-label", m ? "Unmute" : "Mute");
    if (this.ready) { m ? this.player.mute() : this.player.unMute(); }
  };

  Card.prototype.play = function () {
    var self = this;
    if (current && current !== this) current.pause();
    current = this;
    this.wantPlay = true;
    emit(this.el, "ytn:play");
    this.el.classList.add("is-loading");
    if (!this.ready) { this.init(); return; }
    if (!this.userMuted) this.player.unMute();
    this.player.playVideo();
    // If the browser blocks sound, fall back to muted playback
    setTimeout(function () {
      if (!self.wantPlay || !self.ready || self.destroyed) return;
      var st = self.player.getPlayerState();
      if (st !== 1 && st !== 3) { self.setMuted(true); self.player.playVideo(); }
    }, 1500);
  };

  Card.prototype.pause = function () {
    var was = this.wantPlay;
    this.wantPlay = false;
    if (was) emit(this.el, "ytn:pause");
    this.el.classList.remove("is-loading");
    if (this.ready) this.player.pauseVideo();
  };

  Card.prototype.toggle = function () {
    if (this.wantPlay) this.pause(); else this.play();
  };

  Card.prototype.time = function () {
    return this.ready && this.player.getCurrentTime ? this.player.getCurrentTime() : 0;
  };

  // Remove the YouTube player but keep the card (it can load again later).
  // Used by the video slider so only the centre video holds a player.
  Card.prototype.unload = function () {
    if (!this.player) return;
    var was = this.wantPlay;
    this.wantPlay = false;
    this.gen = (this.gen || 0) + 1;
    this.stopLoop();
    clearTimeout(this.revealTimer);
    clearTimeout(this.hintTimer);
    if (this.player.destroy) { try { this.player.destroy(); } catch (e) {} }
    this.player = null;
    this.ready = false;
    this.stage.innerHTML = "<div></div>";
    this.mount = this.stage.firstChild;
    this.fill.style.width = "0";
    this.el.classList.remove("is-playing", "is-started", "is-revealed", "is-loading", "is-paused", "is-hint");
    this.hit.setAttribute("aria-label", "Play video");
    if (current === this) current = null;
    if (was) emit(this.el, "ytn:pause");
  };

  Card.prototype.destroy = function () {
    this.destroyed = true;
    this.wantPlay = false;
    this.stopLoop();
    clearTimeout(this.revealTimer);
    clearTimeout(this.hintTimer);
    if (this.ro) this.ro.disconnect();
    if (this.player && this.player.destroy) this.player.destroy();
    if (current === this) current = null;
  };

  /* ---------------- Full-screen popup ---------------- */
  var modal = null, modalHolder = null, modalCard = null, sourceCard = null, lastFocus = null;

  function buildModal() {
    modal = document.createElement("div");
    modal.className = "ytn-modal";
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    modal.setAttribute("aria-label", "Video player");
    modal.innerHTML =
      '<div class="ytn-modal-backdrop"></div>' +
      '<div class="ytn-modal-body"><div class="ytn-modal-player"></div></div>' +
      '<button type="button" class="ytn-modal-close" aria-label="Close">' + ICON_CLOSE + '</button>';
    document.body.appendChild(modal);
    modalHolder = modal.querySelector(".ytn-modal-player");
    modal.querySelector(".ytn-modal-backdrop").addEventListener("click", closeModal);
    modal.querySelector(".ytn-modal-close").addEventListener("click", closeModal);
    // keep the page behind from scrolling
    ["wheel", "touchmove"].forEach(function (t) {
      modal.addEventListener(t, function (e) { e.preventDefault(); e.stopPropagation(); }, { passive: false });
    });
    window.addEventListener("resize", sizeModal);
    document.addEventListener("keydown", function (e) {
      if (!modalCard) return;
      if (e.key === "Escape") { e.preventDefault(); closeModal(); }
      else if (e.key === " " || e.key === "k") { e.preventDefault(); e.stopPropagation(); modalCard.toggle(); }
    }, true);
  }

  function sizeModal() {
    if (!modalCard) return;
    var vr = modalCard.vr;
    var maxW = window.innerWidth * 0.92, maxH = window.innerHeight * 0.88;
    var h = maxH, w = h * vr;
    if (w > maxW) { w = maxW; h = w / vr; }
    modalHolder.style.width = Math.round(w) + "px";
    modalHolder.style.height = Math.round(h) + "px";
  }

  function openModal(card) {
    if (!modal) buildModal();
    sourceCard = card;
    var t = card.time();
    card.pause();

    modalHolder.innerHTML = '<div class="yt-native is-modal"></div>';
    var el = modalHolder.firstChild;
    el.setAttribute("data-yt", card.id);
    var poster = card.el.getAttribute("data-poster");
    if (poster) el.setAttribute("data-poster", poster);

    modalCard = new Card(el, { modal: true, ratio: card.vr, start: t });
    sizeModal();
    modalCard.layout();

    lastFocus = document.activeElement;
    document.documentElement.classList.add("ytn-lock");
    modal.classList.add("is-open");
    modal.querySelector(".ytn-modal-close").focus({ preventScroll: true });
    modalCard.play();
    emit(document, "ytn:modalopen");
  }

  function closeModal() {
    if (!modalCard) return;
    var mc = modalCard;
    modalCard = null;
    mc.destroy();
    modal.classList.remove("is-open");
    document.documentElement.classList.remove("ytn-lock");
    setTimeout(function () { if (!modalCard) modalHolder.innerHTML = ""; }, 350);
    if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
    sourceCard = null;
    emit(document, "ytn:modalclose");
  }

  /* ---------------- Grid setup ---------------- */
  var list = cards.map(function (el) { return new Card(el); }).filter(function (c) { return c.id; });

  // Warm up players when they come near the screen; pause when they leave
  if ("IntersectionObserver" in window) {
    var near = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target._ytn.init(); near.unobserve(en.target); }
      });
    }, { rootMargin: "300px 0px" });
    var vis = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting && en.target._ytn.wantPlay) en.target._ytn.pause();
      });
    }, { threshold: 0.2 });
    list.forEach(function (c) {
      c.el._ytn = c;
      // cards with data-yt-lazy (slider cards) load only when needed
      if (!c.el.hasAttribute("data-yt-lazy")) near.observe(c.el);
      vis.observe(c.el);
    });
  }

  document.addEventListener("visibilitychange", function () {
    if (document.hidden && current) current.pause();
  });
})();
