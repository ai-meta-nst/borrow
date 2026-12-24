'use strict';
// Decoration only: stars fly out from behind the badge, and speed up when the borrow page is ready.
// Nothing waits for this file; the page works the same without it.
(() => {
  const loading = document.getElementById('loading');
  const scene = document.querySelector('.scene');
  const mark = document.querySelector('.mark');
  const canvas = document.getElementById('stars');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const colours = ['#ffffff', '#a5f3fc', '#38bdf8', '#a78bfa', '#f0abfc'];
  let width = 0, height = 0, cx = 0, cy = 0, reach = 0, stars = [], textTop = 0, last = 0, frame = 0, leaving = 0;

  const newStar = spread => ({
    angle: Math.random() * Math.PI * 2, depth: spread ? Math.random() : Math.random() * .12,
    speed: .16 + Math.random() * .42, size: .7 + Math.random() * 1.9, colour: colours[Math.random() * colours.length | 0]
  });

  function place() {
    const box = mark.getBoundingClientRect();
    if (loading.hidden || !box.width) return;
    cx = box.left + box.width / 2;
    cy = box.top + box.height / 2;
    textTop = document.querySelector('#loading h1').getBoundingClientRect().top;
    scene.style.setProperty('--y', cy + 'px');
  }

  function resize() {
    const ratio = Math.min(devicePixelRatio || 1, 1.5);
    width = innerWidth; height = innerHeight; reach = Math.hypot(width, height) * .62;
    canvas.width = width * ratio; canvas.height = height * ratio;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.lineCap = 'round';
    stars = Array.from({length: Math.min(260, 90 + width * height / 6000 | 0)}, () => newStar(true));
    place();
  }

  function draw(seconds) {
    const boost = leaving ? 7 : 1;
    ctx.clearRect(0, 0, width, height);
    for (let i = 0; i < stars.length; i++) {
      const star = stars[i];
      star.depth += star.speed * boost * seconds * (.25 + star.depth);
      if (star.depth > 1) stars[i] = newStar(false);
      const far = star.depth * star.depth * reach + 30, near = far - (6 + star.depth * 46) * (leaving ? 4 : 1);
      const x = Math.cos(star.angle), y = Math.sin(star.angle);
      // Keep stars faint where they pass behind the text.
      const onText = cy + y * far > textTop && Math.abs(x * far) < 190;
      ctx.globalAlpha = Math.min(1, star.depth * 2.4) * (onText ? .22 : 1);
      ctx.strokeStyle = star.colour;
      ctx.lineWidth = star.size * (.5 + star.depth * 1.5);
      ctx.beginPath();
      ctx.moveTo(cx + x * Math.max(near, 0), cy + y * Math.max(near, 0));
      ctx.lineTo(cx + x * far, cy + y * far);
      ctx.stroke();
    }
  }

  function tick(now) {
    if (loading.hidden && !leaving) leaving = now;
    if (leaving && now - leaving > 650) { loading.classList.add('gone'); return; }
    if (frame++ % 20 === 0) place();
    draw(Math.min((now - last) / 1000, .05));
    last = now;
    requestAnimationFrame(tick);
  }

  resize();
  addEventListener('resize', () => { if (!leaving) { resize(); if (still) draw(0); } });
  if (still) draw(0);
  else requestAnimationFrame(now => { last = now; tick(now); });
})();
