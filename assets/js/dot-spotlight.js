/* Dot Spotlight Background – moves the glow circle with the cursor.
   The glow is a small circle moved with transform (no repaint), and its
   dot pattern is shifted the other way so it lines up with the grid. */
(function () {
  var el = document.querySelector(".dot-spotlight");
  if (!el) return;
  var glow = el.querySelector(".dot-spotlight__glow");
  if (!glow) return;

  var dots = document.createElement("div");
  dots.className = "dot-spotlight__glow-dots";
  glow.appendChild(dots);

  var x = -9999, y = -9999, ticking = false, R = 200, GAP = 16;

  function readSizes() {
    var cs = getComputedStyle(el);
    R = parseFloat(cs.getPropertyValue("--spot-radius")) || 200;
    GAP = parseFloat(cs.getPropertyValue("--dot-gap")) || 16;
  }
  readSizes();
  window.addEventListener("resize", readSizes);

  function mod(a, b) { return ((a % b) + b) % b; }

  function update() {
    var ox = x - R, oy = y - R;
    glow.style.transform = "translate3d(" + ox + "px," + oy + "px,0)";
    dots.style.transform = "translate3d(" + -mod(ox, GAP) + "px," + -mod(oy, GAP) + "px,0)";
    ticking = false;
  }

  window.addEventListener(
    "mousemove",
    function (e) {
      // The layer covers the viewport, so viewport coordinates match it directly
      x = e.clientX;
      y = e.clientY;
      if (!el.classList.contains("is-active")) el.classList.add("is-active");
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(update);
      }
    },
    { passive: true }
  );

  // Fade the glow out when the cursor leaves the window
  document.addEventListener("mouseout", function (e) {
    if (!e.relatedTarget) el.classList.remove("is-active");
  });
})();
