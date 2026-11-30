/* Services Glass Background
   Fades a sheet of frosted glass over the page background while
   #service is on screen.
   - Fades in as the section's top rises into view
   - Holds while you're inside the section
   - Fades out as the section's bottom leaves the screen
   Follows the scroll position (works both ways) and is eased
   every frame, so it never jumps. */
(function () {
  var section = document.getElementById("service");
  var bg = document.querySelector(".body-background");
  if (!section || !bg) return;

  // Glass sheet: on top of the background, still behind the page content
  var glass = document.createElement("div");
  glass.className = "service-glass";
  glass.setAttribute("aria-hidden", "true");
  bg.appendChild(glass);

  // Black sides: above the content, with a window cut out where the glass is
  var frame = document.createElement("div");
  frame.className = "service-frame";
  frame.setAttribute("aria-hidden", "true");
  document.body.appendChild(frame);

  var root = document.documentElement;

  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  var target = 0, current = 0;
  var raf = 0, last = 0;

  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function smoothstep(t) { return t * t * (3 - 2 * t); }

  function measure() {
    var r = section.getBoundingClientRect();
    var vh = window.innerHeight || document.documentElement.clientHeight;
    var ramp = vh * 0.45; // scroll distance each fade takes

    // 0 when the top is at 90% of the screen, 1 when it reaches 45%
    var enter = clamp01((vh * 0.9 - r.top) / ramp);
    // 1 while the bottom is below 55% of the screen, 0 once it's at 10%
    var exit = clamp01((r.bottom - vh * 0.1) / ramp);

    target = smoothstep(Math.min(enter, exit));
  }

  function apply() {
    root.style.setProperty("--service-blur-p", current.toFixed(4));
    root.classList.toggle("is-service-blur", current > 0.001);
  }

  // Ease current → target, frame-rate independent
  function tick(now) {
    var dt = last ? Math.min(now - last, 64) : 16.7;
    last = now;

    if (reduceMotion.matches) {
      current = target;
    } else {
      var k = 1 - Math.pow(1 - 0.1, dt / 16.7);
      current += (target - current) * k;
      if (Math.abs(target - current) < 0.001) current = target;
    }
    apply();

    if (current !== target) {
      raf = requestAnimationFrame(tick);
    } else {
      raf = 0;
      last = 0;
    }
  }

  function update() {
    measure();
    if (!raf) raf = requestAnimationFrame(tick);
  }

  window.addEventListener("scroll", update, { passive: true });
  window.addEventListener("resize", update);

  // Opening / closing an accordion item changes the section height
  if ("ResizeObserver" in window) {
    new ResizeObserver(update).observe(section);
  }

  measure();
  current = target; // no animation on first load (e.g. reload mid-page)
  apply();
})();
