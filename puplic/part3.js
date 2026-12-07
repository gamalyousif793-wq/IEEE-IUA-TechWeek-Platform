
const POSTER_SRC = "poster.jpg";
/* ===== OPENING: the poster assembles from depth, is presented in full, then bursts into the scene =====
   Everything is a pure function of the opening time p, so skip / pause / slow frames stay consistent.
   The poster pixels are never recoloured: light effects are separate layers that leave a clean viewing moment. */
const posterFX = (() => {
  const A = 1.9, B0 = 5.4, END = 7.4, SB = 7.7;            // assembled / opening burst / opening done / in-scene burst
  let B = B0, inScene = false;
  const q = s => document.querySelector(s);
  const box = q("#open"), bg = q("#obg"), fg = q("#ofg"), card = q("#ocard"), img = card.querySelector("img");
  const sheen = card.querySelector(".sheen i"), scan = card.querySelector(".scan");
  const deco = [".halo", ".edge", ".c1", ".c2", ".c3", ".c4"].map(s => card.querySelector(s));
  const g = bg.getContext("2d"), f = fg.getContext("2d");
  const cl = v => v < 0 ? 0 : v > 1 ? 1 : v, sm = (a, b, v) => { const t = cl((v - a) / (b - a)); return t * t * (3 - 2 * t); };
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const COLS = 20, ROWS = 25, tiles = [];
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    const nx = (x + .5) / COLS - .5, ny = (y + .5) / ROWS - .5;
    tiles.push({ x, y, nx, ny, d: cl(Math.hypot(nx, ny) * 1.2 * .75 + rnd() * .25), a: rnd() * 6.283, r: .5 + rnd(), z: rnd(), s: rnd() - .5 });
  }
  const dust = Array.from({ length: 190 }, () => ({ a: rnd() * 6.283, r: .35 + rnd() * .9, z: rnd(), v: .04 + rnd() * .12, c: rnd() }));
  let ready = false, failed = false, amb = null, R = null, W = 0, H = 0;
  img.onload = () => { ready = true; amb = document.createElement("canvas"); amb.width = 24; amb.height = 30; amb.getContext("2d").drawImage(img, 0, 0, 24, 30); };
  img.onerror = () => failed = true;
  img.src = POSTER_SRC; q("#tPoster img").src = POSTER_SRC; q("#pview img").src = POSTER_SRC;
  let sized = false;
  function fit(scene) {                                    // in the scene, room is left for the status line and controls
    const w = innerWidth, h = innerHeight, ratio = img.naturalWidth / img.naturalHeight || .8, low = h < 520;
    const ph = Math.min(h - (scene ? (low ? 112 : 170) : (low ? 52 : 90)), (w - 56) / ratio), pw = ph * ratio;
    return { x: (w - pw) / 2, y: (h - ph) / 2 - (scene ? (low ? 30 : 36) : 0), w: pw, h: ph };
  }
  function size() {
    const w = innerWidth, h = innerHeight, dpr = Math.min(devicePixelRatio || 1, 2.5);
    if (w === W && h === H && inScene === sized) return; W = w; H = h; sized = inScene;
    for (const [c, x] of [[bg, g], [fg, f]]) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); x.setTransform(dpr, 0, 0, dpr, 0, 0); x.imageSmoothingQuality = "high"; }
    R = fit(inScene);
    const ph = R.h, pw = R.w;
    Object.assign(card.style, { left: R.x + "px", top: R.y + "px", width: pw + "px", height: ph + "px" });
  }
  function backdrop(p, clock) {
    g.clearRect(0, 0, W, H);
    const out = 1 - sm(B + .15, B + 1.5, p);
    if (out <= 0) return;
    const veil = inScene ? .55 * sm(0, 1.4, p) : 1;
    g.globalAlpha = out * veil; g.fillStyle = "#05070D"; g.fillRect(0, 0, W, H);
    if (amb) {                                              // the empty sides glow with a soft enlargement of the poster
      const k = Math.max(W / 24, H / 30) * (1.15 + p * .025);
      g.globalAlpha = out * (inScene ? .16 : .34) * sm(.5, 2.2, p); g.drawImage(amb, (W - 24 * k) / 2, (H - 30 * k) / 2, 24 * k, 30 * k);
    }
    g.globalCompositeOperation = "lighter";
    const cx = W / 2, cy = R.y + R.h / 2, span = Math.max(W, H);
    g.globalAlpha = out * .16 * sm(.8, 2.2, p); g.lineWidth = 1;
    for (let i = 0; i < 18; i++) {                          // slow rotating light rays
      const a = i / 18 * 6.283 + clock * .07;
      const gr = g.createLinearGradient(cx, cy, cx + Math.cos(a) * span * .75, cy + Math.sin(a) * span * .75);
      gr.addColorStop(0, "#087BFF"); gr.addColorStop(1, "rgba(124,92,255,0)"); g.fillStyle = gr;
      g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, span * .8, a, a + .055 + (i % 3) * .025); g.fill();
    }
    const warp = 1 + sm(B - .2, B + 1.2, p) * 5;
    for (const d of dust) {
      const z = (d.z + clock * d.v) % 1, k = .15 + z * z * 1.35, rr = d.r * span * .55 * k * warp;
      const x = cx + Math.cos(d.a) * rr, y = cy + Math.sin(d.a) * rr;
      g.globalAlpha = out * Math.min(1, z * 2.2) * .8; g.fillStyle = d.c < .6 ? "#00CFFF" : d.c < .85 ? "#7C5CFF" : "#fff";
      const s = .6 + k * 1.5; g.fillRect(x, y, s, s);
      if (warp > 1.2) { g.globalAlpha *= .45; g.strokeStyle = g.fillStyle; g.beginPath(); g.moveTo(x, y); g.lineTo(x - Math.cos(d.a) * k * 22 * (warp - 1), y - Math.sin(d.a) * k * 22 * (warp - 1)); g.stroke(); }
    }
    for (const t0 of [A - .12, B]) {                        // shock rings on lock-in and on burst
      const k = (p - t0) / .9;
      if (k > 0 && k < 1) { g.globalAlpha = out * (1 - k) * .75; g.strokeStyle = "#7fe3ff"; g.lineWidth = 2 + (1 - k) * 5; g.beginPath(); g.ellipse(cx, cy, R.w * (.5 + k * 1.5), R.h * (.5 + k * .8), 0, 0, 6.283); g.stroke(); }
    }
    g.globalCompositeOperation = "source-over"; g.globalAlpha = 1;
  }
  function pieces(p) {
    f.clearRect(0, 0, W, H);
    if (p >= A && p < B) return;
    const burst = p >= B, sw = img.naturalWidth / COLS, sh = img.naturalHeight / ROWS, tw = R.w / COLS, th = R.h / ROWS, cx = W / 2, cy = R.y + R.h / 2;
    for (const t of tiles) {
      const k = burst ? cl((p - B - t.d * .45) / 1.35) : 1 - cl((p - .15 - t.d * .85) / .9);   // 0 = in place
      const e = burst ? k * k : k * k * k;
      const alpha = burst ? 1 - sm(.45, 1, k) : 1 - sm(.55, 1, k);
      if (alpha <= 0) continue;
      const persp = burst ? 1 + e * (1 + t.z * 4.5) : 1 / (1 + e * (1.5 + t.z * 4));
      const swirl = e * (burst ? .5 : 2.2) * (t.s + .6), c = Math.cos(swirl), s = Math.sin(swirl);
      const ox = t.nx * R.w + Math.cos(t.a) * e * R.w * .55 * t.r, oy = t.ny * R.h + Math.sin(t.a) * e * R.h * .4 * t.r;
      const x = cx + (ox * c - oy * s) * persp, y = cy + (ox * s + oy * c) * persp;
      f.save(); f.globalAlpha = alpha; f.translate(x, y); f.rotate(e * t.s * 5); f.scale(persp * Math.max(.08, Math.abs(Math.cos(e * t.s * 7))), persp);
      f.drawImage(img, t.x * sw, t.y * sh, sw, sh, -tw / 2 - .4, -th / 2 - .4, tw + .8, th + .8);
      if (e > .02) { f.globalAlpha = alpha * Math.min(.9, e * 3); f.strokeStyle = t.z > .5 ? "#00CFFF" : "#7C5CFF"; f.lineWidth = .8 / persp; f.strokeRect(-tw / 2, -th / 2, tw, th); }
      f.restore();
    }
  }
  function present(p) {
    const on = p >= A && p < B;
    card.style.visibility = on ? "visible" : "hidden";
    if (!on) return;
    const h = (p - A) / (B - A), env = Math.sin(Math.PI * h);     // zero at both ends, so tiles and image line up
    card.style.transform = `scale(${1 + env * .035}) rotateY(${Math.sin(h * 6.283) * 7 * env}deg) rotateX(${Math.sin(h * 3.1416 * 3) * 2.2 * env}deg)`;
    const s1 = cl((p - A - .15) / .95), s2 = cl((p - (B - .9)) / .75), s = s2 > 0 ? s2 : s1;
    sheen.style.transform = `translateX(${-160 + s * 560}%) skewX(-18deg)`; sheen.style.opacity = s > 0 && s < 1 ? 1 : 0;
    const sc = cl((p - A) / .8); scan.style.top = sc * 100 + "%"; scan.style.opacity = sc > 0 && sc < 1 ? 1 : 0;
    const d = sm(A, A + .35, p) * (1 - sm(B - .2, B, p)); for (const el of deco) el.style.opacity = d;
  }
  function frame(p, clock) { size(); backdrop(p, clock); pieces(p); present(p); }
  return {
    B: B0, END, get ready() { return ready; }, get failed() { return failed; },
    sceneRect: () => fit(true),
    draw(p, clock) {                                       // the opening
      if (!ready) return; inScene = false; B = B0; box.hidden = false; box.classList.remove("scene"); box.style.opacity = 1;
      frame(p, clock); q("#oskip").style.opacity = .75 * (1 - sm(B - .4, B, p)); box.style.pointerEvents = p < B + .6 ? "auto" : "none";
    },
    scene(p, clock, fade) {                                // the same presentation after the chain, over the live 3D scene
      if (!ready) return; inScene = true; B = SB; box.hidden = false; box.classList.add("scene"); box.style.opacity = fade; box.style.pointerEvents = "none";
      frame(Math.max(0, p - .5), clock); q("#oskip").style.opacity = 0;
    },
    hide() { if (!box.hidden) box.hidden = true; },
    resize() { W = 0; },
    setImage(url) { img.onload = () => { ready = true; failed = false; amb = document.createElement("canvas"); amb.width = 24; amb.height = 30; amb.getContext("2d").drawImage(img, 0, 0, 24, 30); W = 0; };
      img.src = url; q("#tPoster img").src = url; q("#pview img").src = url; }
  };
})();

