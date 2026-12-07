
(() => {
"use strict";
/* ============================================================
   2. APPLICATION SETTINGS
   ============================================================ */
const $ = s => document.querySelector(s);
const mobile = matchMedia("(pointer:coarse)").matches || Math.min(innerWidth, innerHeight) < 600;
const lowEnd = mobile && ((navigator.deviceMemory || 4) <= 3 || (navigator.hardwareConcurrency || 8) <= 4);
const SET = {
  particles: lowEnd ? 7000 : mobile ? 12000 : 26000,
  dust: mobile ? 700 : 1600,
  dpr: Math.min(devicePixelRatio || 1, mobile ? 1.5 : 1.75),
  intro: 7.6,
  hold: 10.0,             // QR scan window (never below 10 s)
  all: 1.8,               // "ALL" finale: the three panels together, codes still fully visible
  explode: 5.5,
  chain: 10.0,
  portal: 10.0,
  rebuild: 4.2,
  fov: 45 * Math.PI / 180,
  dist: 12
};
SET.hold = Math.max(10, SET.hold);
SET.display = SET.hold + SET.all;
const T_EXP = SET.display, T_CHN = T_EXP + SET.explode, T_POR = T_CHN + SET.chain,
      T_REB = T_POR + SET.portal, LOOP = T_REB + SET.rebuild;

const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/* ============================================================
   6. QR GENERATION  (validation first, no placeholders, ever)
   ============================================================ */
function validate(c) {
  const u = (c && typeof c.url === "string") ? c.url.trim() : "";
  if (!u || /PASTE_.*_HERE/i.test(u)) return { error: "URL is missing" };
  try {
    const p = new URL(u);
    if (!/^https?:$/.test(p.protocol) || !p.hostname.includes(".")) return { error: "URL must be a full http(s) address" };
    return { url: /^[\x21-\x7e]+$/.test(u) ? u : p.href };
  } catch (e) { return { error: "URL is not valid" }; }
}
const codes = [0, 1, 2].map(i => {
  const c = QR_CONFIG[i] || { id: "QR_0" + (i + 1), title: "LINK " + (i + 1) };
  const v = validate(c);
  const o = { id: c.id, title: c.title, url: v.url, error: v.error };
  if (!o.error) try {
    const q = new QRLib(-1, QRLib.ECL.M); q.addData(o.url); q.make();
    const n = q.getModuleCount(), total = n + 8;       // 4-module quiet zone
    o.n = n; o.total = total; o.dark = []; o.delay = [];
    for (let r = 0; r < total; r++) for (let k = 0; k < total; k++) {
      const d = r >= 4 && r < n + 4 && k >= 4 && k < n + 4 && q.isDark(r - 4, k - 4);
      o.dark.push(d);
      // dissolve order: one soft diagonal gradient, with a trace of grain
      o.delay.push(clamp((k + r) / (2 * total) * .9 + rnd() * .1));
    }
  } catch (err) { o.error = "QR generation failed: " + err.message; }
  return o;
});
const allValid = codes.every(c => !c.error);

/* paint a QR. p = 0 intact, 1 fully disintegrated */
function paintQR(cv, c, k, p) {
  const T = c.total, size = T * k;
  if (cv.width !== size) { cv.width = cv.height = size; }
  const g = cv.getContext("2d");
  g.clearRect(0, 0, size, size);
  if (p <= 0) {
    g.fillStyle = "#FFFFFF"; g.fillRect(0, 0, size, size);
    g.fillStyle = "#000000";
    for (let i = 0; i < T * T; i++) if (c.dark[i]) g.fillRect((i % T) * k, (i / T | 0) * k, k, k);
    return;
  }
  for (let i = 0; i < T * T; i++) {
    const a = smooth(0, 1, (c.delay[i] - (p * 1.45 - .45)) / .45);   // wide, gradual fade front
    if (a <= .004) continue;
    const t = clamp((1 - a) * 1.5), tint = c.dark[i] ? [mix(0, 8, t), mix(0, 123, t), mix(0, 255, t)] : [mix(255, 0, t), mix(255, 207, t), 255];
    g.fillStyle = `rgba(${tint[0] | 0},${tint[1] | 0},${tint[2] | 0},${a})`;
    g.fillRect((i % T) * k, (i / T | 0) * k, k, k);
  }
}

/* ============================================================
   7. QR CARDS (DOM layer)
   ============================================================ */
const cards = codes.map((c, i) => {
  const el = document.createElement("section"); el.className = "card" + (c.error ? " error" : "");
  const face = document.createElement("button"); face.className = "face"; face.type = "button";
  const cv = document.createElement("canvas");
  if (c.error) {
    face.textContent = "CONFIGURATION ERROR\n" + c.id + ": " + c.error;
    face.style.whiteSpace = "pre-line";
  } else {
    face.appendChild(cv); face.setAttribute("aria-label", "QR code for " + c.title + ". Press to enlarge or open: " + c.url);
    cv.dataset.url = c.url;
  }
  const meta = document.createElement("div"); meta.className = "meta";
  const a = document.createElement("div"); a.className = "name"; a.textContent = c.title;
  const b = document.createElement("div"); b.className = "hint"; b.textContent = c.error ? "NOT FUNCTIONAL" : "SCAN TO EXPLORE";
  meta.append(a, b); el.append(face, meta); $("#cards").appendChild(el);
  face.addEventListener("click", () => { if (!c.error) openFocus(c); });
  const o = { el, face, cv, c, hot: 0, over: false, alpha: 1, k: 0, css: 0, p: -1, rect: { x: 0, y: 0, s: 0 }, z: [0.7, -0.25, -0.25][i] };
  const hov = v => { if (o.over === v) return; o.over = v; el.classList.toggle("hot", v); if (v) { interact(o); } };
  face.addEventListener("pointerenter", () => hov(true)); face.addEventListener("pointerleave", () => hov(false));
  face.addEventListener("focus", () => hov(true)); face.addEventListener("blur", () => hov(false));
  face.addEventListener("pointerdown", () => hov(true)); face.addEventListener("pointercancel", () => hov(false));
  face.addEventListener("pointerup", e => { if (e.pointerType !== "mouse") setTimeout(() => hov(false), 350); });
  return o;
});

let layout = [];
/* the free space beside the top code: poster on one side, replay of the opening on the other */
function layoutTeasers() {
  const a = $("#tPoster"), b = $("#tReplay"); if (!a) return;
  const t = layout[0], W = innerWidth, H = innerHeight, inner = t.x - t.s * .66 - 10, outer = W > 520 ? 46 : 6, room = inner - outer;
  const show = room >= 70 && H > 520;
  a.hidden = b.hidden = !show; if (!show) return;
  const wide = W / H > 1.25 && W >= 820;
  const maxH = wide ? Math.min(layout[1].y - layout[1].s * .66 - 44, 330) : t.s * 1.2;
  const w = Math.min(room - 4, wide ? maxH * .8 : maxH * .74), h = w * 1.25;
  const y = wide ? 22 + (maxH - h) / 2 : t.y - h / 2;
  const cx = wide ? Math.min(room / 2, 190) : room / 2;
  for (const [el, x] of [[a, W - outer - cx - w / 2], [b, outer + cx - w / 2]]) Object.assign(el.style, { left: x + "px", top: y + "px", width: w + "px", height: h + "px" });
}
function placeTeasers(v) {
  for (const id of ["#tPoster", "#tReplay"]) { const el = $(id); if (el) { el.style.opacity = v; el.style.pointerEvents = v > .9 ? "auto" : "none"; el.style.visibility = v > .01 ? "visible" : "hidden"; } }
}
const hero = { slot: { x: 0, y: 0, w: 300 }, away: { x: 0, y: 0, w: 300 }, rect: { x: 0, y: 0, w: 300 }, a: 0, el: $("#hero") };
/* position the identity: big in the centre during the intro, then settles; moves up while the scene transforms */
function placeHero(f) {
  const W = innerWidth, H = innerHeight;
  let { x, y, w } = hero.slot, a = 1;
  if (f.intro) {
    const s = BACKDROP ? 1 : smooth(5.9, 7.1, state.intro), bw = Math.min(W * .9, 880);
    a = smooth(4.7, 5.6, state.intro);
    x = mix(W / 2, x, s); y = mix(H * .46, y, s); w = mix(bw * (.86 + .14 * a), w, s);
  } else if (f.ph > 0) {
    const s = f.ph === 1 ? smooth(.4, 3, f.e) : f.ph === 4 ? 1 - smooth(.8, 3.6, f.b) : 1;
    x = mix(x, hero.away.x, s); y = mix(y, hero.away.y, s); w = mix(w, hero.away.w, s);
  }
  if (f.ph === 3) a *= 1 - smooth(0, 1.2, f.p);               // the poster takes the whole stage
  if (f.ph === 4) a *= smooth(.3, 1.6, f.b);
  hero.rect.x = x; hero.rect.y = y; hero.rect.w = w; hero.a = a;
  const st = hero.el.style, fs = w / 4.72, sub = clamp(w * .036, 8, 19), th = w / 4.3;
  st.opacity = a; st.width = w + "px"; st.transform = `translate(${x - w / 2}px,${y - th / 2}px)`;
  const h1 = hero.el.children[0].style; h1.fontSize = fs + "px"; h1.height = th + "px"; h1.lineHeight = th + "px";
  const d = hero.el.children[1], x2 = hero.el.children[2];
  d.style.fontSize = sub + "px"; d.style.letterSpacing = w < 300 ? ".24em" : ".46em"; d.style.marginTop = (w < 300 ? 0 : 4) + "px";
  x2.style.fontSize = Math.max(8, sub * .68) + "px"; x2.style.letterSpacing = ".5em";
  x2.style.opacity = f.intro || f.ph === 0 ? .85 : 0;
}
function computeLayout() {
  const W = innerWidth, H = innerHeight, short = H <= 520;
  const wide = !short && W / H > 1.25 && W >= 820;       // identity sits inside the triangle
  const compact = !short && H < 700 && W < 520;          // small phones: give the codes the room
  const heroW = short ? Math.min(250, W * .4) : compact ? W * .7 : Math.min(W * .9, H * .3 * 4.3, 640);
  const heroH = short ? heroW / 4.6 + 14 : compact ? heroW / 4.6 + 15 : heroW / 4.6 + (W < 400 ? 32 : 46);
  document.body.classList.toggle("compact", compact);
  const top = wide ? 40 : heroH + (short ? 14 : 20), bottom = (short ? 64 : wide ? 98 : compact ? 90 : 104) + (short ? 0 : dockH), label = short ? 36 : compact ? 44 : 52, pad = compact ? 10 : 13;
  const availH = H - top - bottom, side = W > 520 ? 50 : 8, availW = W - side * 2;
  let s, pos;
  if (wide) {
    s = Math.min((availH - label * 2 - pad * 4) / 2, availW * .235, 330);
    const off = Math.min(availW / 2 - s / 2 - pad - 14, s / 2 + 350);
    const used = s * 2 + label * 2 + pad * 3, y0 = top + Math.max(0, (availH - used) / 2) + s / 2, y1 = y0 + s + label + pad * 3 - 8;
    pos = [[W / 2, y0], [W / 2 - off, y1], [W / 2 + off, y1]];
    const w = Math.min((off - s * .66) * 2 - 56, 660);
    hero.slot = { x: W / 2, y: y1 - 22, w };
    hero.away = { x: W / 2, y: 20 + Math.min(330, W * .26) / 8.6, w: Math.min(330, W * .26) };
  } else if (W / H > 1.9 || (short && W > H * 1.3)) {          // very wide and short: shallow triangle
    s = Math.min(availH - label - pad * 2 - 26, availW / 3 - 44);
    const cx = W / 2, mid = top + (availH - label) / 2;
    pos = [[cx, mid - 13], [cx - s - 56, mid + 13], [cx + s + 56, mid + 13]];
  } else {
    const gapX = W < 520 ? 30 : 70;
    s = Math.min((availH - label * 2 - pad * 4) / 2, (availW - gapX - pad * 2 - (W < 520 ? 14 : 0)) / 2, 340);
    let off = s / 2 + gapX / 2;
    if (W > H) off = Math.min(s * 1.12 + 20, availW / 2 - s / 2 - pad);
    const rowGap = label + pad * 2 + 6;
    let dy = s + rowGap;
    if (off * 2 - s > s + pad * 4) dy = Math.min(dy, availH - s - label - pad * 2);  // side by side clearance allows overlap
    const used = dy + s + label;
    const y0 = top + Math.max(pad, (availH - used) / 2) + s / 2;
    pos = [[W / 2, y0], [W / 2 - off, y0 + dy], [W / 2 + off, y0 + dy]];
  }
  if (!wide) {
    const y = (short ? 6 : 14) + heroW / 8.6;
    hero.slot = { x: W / 2, y, w: heroW }; hero.away = { x: W / 2, y: y - 2, w: heroW * .82 };
  }
  s = Math.max(s, dockH ? (compact ? 52 : 72) : 96);
  if (BACKDROP) {                  // mark at the top, codes and their frames not drawn: the middle belongs to the sign-in card
    const w = Math.min(W * .9, H * .75, 600);
    hero.slot = hero.away = { x: W / 2, y: Math.max(w / 8.6 + 18, H * .12), w };
  }
  layout = pos.map(p => ({ x: p[0], y: p[1], s }));
  layoutTeasers();
  const dpr = devicePixelRatio || 1;
  cards.forEach((cd, i) => {
    if (cd.c.error) { cd.css = s; cd.face.style.width = cd.face.style.height = s + "px"; return; }
    cd.k = Math.max(2, Math.floor(s * dpr / cd.c.total));      // whole device pixels per module
    cd.css = cd.k * cd.c.total / dpr;
    cd.cv.style.width = cd.cv.style.height = cd.css + "px"; cd.p = -1;
    cd.el.lastChild.style.marginTop = Math.round(cd.css * (short ? .075 : .085) + (short ? 8 : 12)) + "px";
  });
}
function placeCard(cd, x, y, scale, p, opacity) {
  const dpr = devicePixelRatio || 1, w = cd.css * scale;
  const px = Math.round((x - w / 2) * dpr) / dpr, py = Math.round((y - w / 2) * dpr) / dpr;
  const vis = opacity > .005;
  cd.el.style.visibility = vis ? "visible" : "hidden";
  cd.el.style.opacity = opacity;
  cd.el.style.width = cd.css + "px";
  cd.el.style.transformOrigin = "0 0";
  cd.el.style.transform = Math.abs(scale - 1) < .004 ? `translate(${px}px,${py}px)` : `translate(${px}px,${py}px) scale(${scale})`;
  cd.face.style.pointerEvents = vis && p < .05 ? "auto" : "none";
  cd.el.lastChild.style.opacity = 1 - clamp(p * 4);
  if (!cd.c.error) {
    const q = Math.round(clamp(p) * 90) / 90;
    if (q !== cd.p) { cd.p = q; if (q < 1) paintQR(cd.cv, cd.c, cd.k, q); }
    if (p >= 1) cd.el.style.visibility = "hidden";
    cd.face.style.boxShadow = p > 0 ? "none" : "";
  }
  cd.rect.x = px + w / 2; cd.rect.y = py + w / 2; cd.rect.s = w;
}

/* focus overlay */
const focusEl = $("#focus"); let lastFocus = null, focusOpen = false;
function openFocus(c) {
  lastFocus = document.activeElement; focusOpen = true;
  const target = Math.min(innerWidth - 56, innerHeight - (innerHeight < 520 ? 160 : 210), 480), dpr = devicePixelRatio || 1;
  const k = Math.max(3, Math.floor(target * dpr / c.total)), cv = focusEl.querySelector("canvas");
  paintQR(cv, c, k, 0); cv.style.width = cv.style.height = c.total * k / dpr + "px";
  focusEl.querySelector("h2").textContent = c.title;
  focusEl.querySelector(".url").textContent = c.url;
  focusEl.querySelector("a").href = c.url;
  focusEl.classList.add("open"); focusEl.querySelector("button").focus(); sound.ui(1);
}
function closeFocus() { sound.ui(0); focusOpen = false; focusEl.classList.remove("open"); if (lastFocus) lastFocus.focus(); }
focusEl.querySelector("button").addEventListener("click", closeFocus);

/* ============================================================
   MATH
   ============================================================ */
const V = {
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  norm: a => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
};
const M = {
  id: () => new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]),
  mul(a, b) { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c*4+r] = a[r]*b[c*4] + a[4+r]*b[c*4+1] + a[8+r]*b[c*4+2] + a[12+r]*b[c*4+3]; return o; },
  basis: (x, y, z, p, s = 1) => new Float32Array([x[0]*s,x[1]*s,x[2]*s,0, y[0]*s,y[1]*s,y[2]*s,0, z[0]*s,z[1]*s,z[2]*s,0, p[0],p[1],p[2],1]),
  tr: (x, y, z) => { const m = M.id(); m[12] = x; m[13] = y; m[14] = z; return m; },
  sc: (x, y = x, z = x) => { const m = M.id(); m[0] = x; m[5] = y; m[10] = z; return m; },
  rx: a => { const c = Math.cos(a), s = Math.sin(a), m = M.id(); m[5] = c; m[6] = s; m[9] = -s; m[10] = c; return m; },
  ry: a => { const c = Math.cos(a), s = Math.sin(a), m = M.id(); m[0] = c; m[2] = -s; m[8] = s; m[10] = c; return m; },
  rz: a => { const c = Math.cos(a), s = Math.sin(a), m = M.id(); m[0] = c; m[1] = s; m[4] = -s; m[5] = c; return m; },
  chain: (...m) => m.reduce(M.mul),
  persp: (f, a, n, fa) => { const t = 1 / Math.tan(f / 2); return new Float32Array([t/a,0,0,0, 0,t,0,0, 0,0,(fa+n)/(n-fa),-1, 0,0,2*fa*n/(n-fa),0]); }
};

/* ============================================================
   4. CAMERA SYSTEM
   ============================================================ */
const cam = { eye: [0, 0, 12], r: [1,0,0], u: [0,1,0], f: [0,0,-1], view: M.id(), proj: M.id(), vp: M.id() };
const user = { yaw: 0, pitch: 0, tyaw: 0, tpitch: 0, px: 0, py: 0, tpx: 0, tpy: 0, drag: null, idle: 9 };
function lookAt(eye, tgt) {
  const f = V.norm(V.sub(tgt, eye)), r = V.norm(V.cross(f, [0, 1, 0])), u = V.cross(r, f);
  cam.eye = eye; cam.f = f; cam.r = r; cam.u = u;
  cam.view = new Float32Array([r[0],u[0],-f[0],0, r[1],u[1],-f[1],0, r[2],u[2],-f[2],0, -V.dot(r,eye),-V.dot(u,eye),V.dot(f,eye),1]);
  cam.vp = M.mul(cam.proj, cam.view);
}
// keyframes over the loop: [time, yaw, pitch, distance]
const KEYS = [[0,0,0,12],[T_EXP,0,0,12],[T_EXP+3.5,-.10,.08,14.2],[T_CHN+2,-.32,.14,13.2],[T_CHN+6,.14,.06,12],[T_POR,.34,.10,12.8],
              [T_POR+3,.12,.02,13.4],[T_POR+7,-.04,0,11.2],[T_REB,0,0,10.4],[LOOP,0,0,12]];
function camPath(t) {
  let i = 0; while (i < KEYS.length - 2 && t >= KEYS[i + 1][0]) i++;
  const a = KEYS[i], b = KEYS[i + 1], s = smooth(a[0], b[0], t);
  return [mix(a[1], b[1], s), mix(a[2], b[2], s), mix(a[3], b[3], s)];
}
function updateCamera(t, introT, calm) {
  let [yaw, pitch, dist] = camPath(t);
  if (introT < SET.intro) { const s = smooth(0, 6.4, introT); yaw = mix(-.2, 0, s); pitch = mix(.1, 0, s); dist = mix(15.5, 12, s); }
  const k = calm ? .45 : 1;
  yaw += (user.yaw + user.px * .07) * k + Math.sin(clockT * .21) * .018;
  pitch += (user.pitch + user.py * .05) * k + Math.sin(clockT * .17) * .01;
  lookAt([Math.sin(yaw) * Math.cos(pitch) * dist, Math.sin(pitch) * dist, Math.cos(yaw) * Math.cos(pitch) * dist], [0, 0, 0]);
}
/* screen px -> world point on plane z, using the neutral (front) camera */
function baseWorld(x, y, z) {
  const half = Math.tan(SET.fov / 2) * (SET.dist - z);
  return [(x / innerWidth * 2 - 1) * half * innerWidth / innerHeight, (1 - y / innerHeight * 2) * half, z];
}
function project(p) {
  const m = cam.vp, w = m[3]*p[0] + m[7]*p[1] + m[11]*p[2] + m[15];
  return [((m[0]*p[0] + m[4]*p[1] + m[8]*p[2] + m[12]) / w * .5 + .5) * innerWidth,
          (.5 - (m[1]*p[0] + m[5]*p[1] + m[9]*p[2] + m[13]) / w * .5) * innerHeight, w];
}
const pxToWorld = depth => 2 * Math.tan(SET.fov / 2) * depth / innerHeight;

/* ============================================================
   3. WEBGL INITIALIZATION
   ============================================================ */
const canvas = $("#gl");
let gl = null, R = null, glOK = false;

const NOISE = `
float h13(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float vn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(mix(h13(i),h13(i+vec3(1,0,0)),f.x),mix(h13(i+vec3(0,1,0)),h13(i+vec3(1,1,0)),f.x),f.y),
            mix(mix(h13(i+vec3(0,0,1)),h13(i+vec3(1,0,1)),f.x),mix(h13(i+vec3(0,1,1)),h13(i+vec3(1,1,1)),f.x),f.y),f.z);}`;
const HEAD = "#version 300 es\nprecision highp float;\n";
const FSQ = `out vec2 vUv;void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);vUv=p;gl_Position=vec4(p*2.-1.,0,1);}`;

const BG_FS = `in vec2 vUv;out vec4 o;uniform vec2 uAsp;uniform float uT,uEnergy,uPortal,uIn;uniform vec3 uR,uU,uF,uEye;uniform float uTan;
${NOISE}
void main(){
 vec2 n=vUv*2.-1.; vec3 d=normalize(uF+uR*n.x*uTan*uAsp.x+uU*n.y*uTan);
 vec3 c=mix(vec3(.0118,.0275,.0667),vec3(.0275,.078,.149),exp(-abs(d.y+.08)*5.)*.75);
 float neb=vn(d*3.+vec3(0,0,uT*.03))*.6+vn(d*7.-uT*.02)*.4;
 c+=vec3(.004,.032,.085)*pow(neb,2.4)*1.6;
 float r=length(n*uAsp);
 c+=vec3(.02,.2,.55)*uEnergy*exp(-r*r*3.2)*.55;
 float a=atan(d.x,d.y+.9);
 float shaft=pow(vn(vec3(a*9.,uT*.12,1.)),3.)*smoothstep(-.3,.9,d.y);
 c+=vec3(.03,.14,.34)*shaft*.5;
 if(d.y<-.02){ float s=(-4.6-uEye.y)/d.y; vec2 w=uEye.xz+d.xz*s;
  vec2 g=abs(fract(w*.5)-.5)/fwidth(w*.5); float line=1.-min(min(g.x,g.y),1.);
  float fade=exp(-length(w)*.11);
  c+=vec3(.02,.2,.5)*line*fade*.5;
  c+=vec3(.01,.12,.35)*exp(-dot(w,w)*.05)*(.25+uPortal*.9+uEnergy*.4);
  float rr=length(w);c+=vec3(0,.35,.75)*exp(-pow((rr-mod(uT*2.2,18.))*2.6,2.))*exp(-rr*.16)*.5;
  c=mix(c,vec3(.012,.04,.092),smoothstep(12.,60.,s)*.8);
 }
 c*=1.-.35*dot(n,n)*.5;
 o=vec4(c*uIn,1);
}`;

/* metallic PBR-style surface with a procedural studio environment */
const MESH_VS = `layout(location=0) in vec3 aP;layout(location=1) in vec3 aN;layout(location=2) in float aAO;
uniform mat4 uVP,uM;out vec3 vN,vW,vL;out float vAO;
void main(){vec4 w=uM*vec4(aP,1);vW=w.xyz;vL=aP;vN=mat3(uM)*aN;vAO=aAO;gl_Position=uVP*w;}`;
const MESH_FS = `in vec3 vN,vW,vL;in float vAO;out vec4 o;uniform vec3 uEye,uCol;uniform float uAppear,uGlow,uRough,uT,uAlpha,uShadow,uScan,uFog,uGrain;
${NOISE}
vec3 env(vec3 d,float rough){
 float k=mix(60.,7.,rough);
 vec3 c=mix(vec3(.025,.04,.075),vec3(.24,.31,.43),smoothstep(-.6,.8,d.y));
 c+=vec3(.85,.95,1.1)*smoothstep(.25,.95,sin(d.x*5.+d.y*7.+d.z*3.))*smoothstep(-.35,.35,d.y)*(1.-rough);
 c+=vec3(.55,.66,.82)*pow(max(dot(d,normalize(vec3(.1,.15,1.))),0.),5.);
 c+=vec3(1.5,1.65,1.85)*pow(max(dot(d,normalize(vec3(-.5,.75,.45))),0.),k*.45);
 c+=vec3(.9,1.,1.15)*pow(max(dot(d,normalize(vec3(.65,.2,.72))),0.),k);
 c+=vec3(.0,.42,1.25)*pow(max(dot(d,normalize(vec3(.95,-.15,-.25))),0.),k*.14);
 c+=vec3(.0,.7,1.0)*pow(max(dot(d,normalize(vec3(-.9,-.35,.1))),0.),k*.2);
 c+=vec3(.5,.62,.8)*smoothstep(.12+rough*.2,0.,abs(d.y-.18))*(.35+.65*smoothstep(-.2,.7,sin(atan(d.x,d.z)*3.+.6)));
 c+=vec3(.02,.16,.5)*smoothstep(.2,0.,abs(d.y+.55));
 return c;
}
void main(){
 if(uShadow>0.){o=vec4(0,0,0,uShadow*uAppear);return;}
 float edge=0.;
 if(uAppear<.999){float n=vn(vL*5.5)*.72+vn(vL*17.)*.28;if(n>uAppear*1.12-.06)discard;edge=smoothstep(.1,0.,uAppear*1.12-.06-n);}
 vec3 N=normalize(vN);
 if(uGrain>0.)N=normalize(N+(vec3(vn(vL*38.),vn(vL*38.+7.),vn(vL*38.+13.))-.5)*.07*uGrain);
 vec3 V=normalize(uEye-vW),Rf=reflect(-V,N);
 float nv=clamp(dot(N,V),0.,1.);
 vec3 F=uCol+(1.-uCol)*pow(1.-nv,5.);
 vec3 c=env(Rf,uRough)*F;
 c+=uCol*.09*(.5+.5*N.y);
 c*=mix(.35,1.,vAO);
 c+=vec3(0,.5,1)*pow(1.-nv,3.)*.45;
 c+=vec3(0,.65,1)*uGlow;
 c+=vec3(.2,.9,1.)*edge*2.2;
 if(uScan>0.){float a=atan(vL.y,vL.x)/6.2832;float s=pow(fract(a-uT*.22),14.)+pow(fract(a-uT*.22+.5),14.);c+=vec3(.15,.85,1.)*s*uScan*1.5;}
 c=c/(1.+c*.35)*1.12;
 float fog=1.-exp(-max(distance(uEye,vW)-12.,0.)*.058*uFog);
 c=mix(c,vec3(.012,.04,.092),fog);
 o=vec4(c,uAlpha);
}`;

/* GPU particles: every position is a pure function of time, so the loop has no resets */
const P_VS = `layout(location=0) in vec4 aCard;   // u, v, card index, dissolve delay
layout(location=1) in vec4 aChain;  // chain-local position, link order
layout(location=2) in vec4 aPort;   // radius, angle, depth, spin
layout(location=3) in vec4 aR;      // random
uniform mat4 uVP,uChainM,uPortM;uniform vec3 uCC[3];uniform float uCH[3];uniform vec3 uCR,uCU;
uniform float uT,uE,uC,uP,uB,uPx,uLag,uTrail;uniform int uPhase;
out vec4 vCol;
vec3 cardPos(){int i=int(aCard.z);return uCC[i]+(uCR*(aCard.x-.5)+uCU*(.5-aCard.y))*uCH[i]*2.;}
vec3 vortex(float t){
 float rad=.5+pow(aR.x,.7)*4.6; float ang=aR.y*6.2832+t*(2.3/(.5+rad*.45));
 vec3 p=vec3(cos(ang)*rad,(aR.z-.5)*(2.8-rad*.35)+sin(ang*2.+aR.w*6.)*.28,sin(ang)*rad*.72);
 p.yz=mat2(.94,.34,-.34,.94)*p.yz;
 return p+.22*vec3(sin(t*1.7+aR.w*40.),cos(t*1.3+aR.z*37.),sin(t*1.9+aR.x*31.));
}
vec3 chainPos(){return (uChainM*vec4(aChain.xyz,1)).xyz;}
vec3 portPos(float t){                                       // rectangular light frame around the poster
 float u=fract(aPort.y/6.2832+t*aPort.w*.07)*4.;
 vec2 q=u<1.?vec2(u*2.-1.,1.):u<2.?vec2(1.,3.-u*2.):u<3.?vec2(5.-u*2.,-1.):vec2(-1.,u*2.-7.);
 q*=1.035+max(aPort.x-1.5,0.)*.075;
 return (uPortM*vec4(q,aPort.z*.35+.05*sin(t*3.+aR.w*30.),1)).xyz;
}
void main(){
 float lag=uLag*float(gl_VertexID);
 float t=uT-lag; vec3 p=vec3(0);float al=0.,sz=1.,heat=0.;
 vec3 swirlN=vec3(sin(aR.x*50.+t),cos(aR.y*47.+t*1.2),sin(aR.z*43.-t));
 if(uPhase==1){ // QR -> burst -> vortex
  float e=uE-lag; float start=.8+aCard.w*1.7; float k=clamp((e-start)/2.4,0.,1.);
  vec3 a=cardPos(); vec3 out_=a+vec3((a.x)*.25+swirlN.x*1.1,swirlN.y*1.1+a.y*.15,.5+aR.w*2.6);
  float s=k*k*(3.-2.*k);
  p=mix(mix(a,out_,min(1.,s*1.7)),vortex(t),smoothstep(.15,1.,s));
  al=smoothstep(start-.05,start+.12,e); heat=1.-s;
 }else if(uPhase==2){ // vortex -> chain -> shimmer -> release
  float c=uC-lag; float s=smoothstep(aChain.w*1.7+aR.w*.5,aChain.w*1.7+2.1+aR.w*.5,c);
  float rel=smoothstep(7.2+aChain.w*1.1,8.6+aChain.w*1.2,c);
  vec3 q=chainPos(); vec3 free_=q*1.25+swirlN*1.15;
  p=mix(vortex(t),q,s)+swirlN*.7*sin(s*3.1416);
  p=mix(p,free_,rel);
  float held=s*(1.-rel);
  al=mix(1.,.07+.55*step(.94,aR.z),smoothstep(.75,1.,held)); sz=1.-.35*held;
 }else if(uPhase==3){ // chain debris -> portal rings -> emission
  float c=uP-lag; float s=smoothstep(aR.w*1.2,2.2+aR.w*1.2,c);
  vec3 from_=chainPos()*1.25+swirlN*1.15;
  p=mix(from_,portPos(t),s)+swirlN*.9*sin(s*3.1416);
  al=mix(1.,.5,s*smoothstep(2.5,4.,c));
  if(aR.x<.62){ float st=6.4+aR.y*2.4; float k=clamp((c-st)/2.2,0.,1.);
   if(k>0.){ vec3 ctr=(uPortM*vec4((aR.z-.5)*.6,(aR.w-.5)*.6,0,1)).xyz;
    float an=aR.z*6.2832+k*2.5; vec3 far_=vec3(cos(an)*(1.+aR.w*4.),sin(an)*(.8+aR.w*2.8),1.+aR.y*4.5);
    p=mix(ctr,far_,1.-pow(1.-k,2.)); heat=1.-k; al=smoothstep(0.,.08,k); } }
 }else if(uPhase==4){ // emission -> reconstruct QR
  float b=uB-lag; float ret=aR.w*.5+(1.-aCard.w)*.9; float k=clamp((b-ret)/2.2,0.,1.);
  float an=aR.z*6.2832+2.5; vec3 far_=vec3(cos(an)*(1.+aR.w*4.),sin(an)*(.8+aR.w*2.8),1.+aR.y*4.5);
  vec3 from_=aR.x<.62?far_:portPos(t);
  float s=k*k*(3.-2.*k);
  p=mix(from_,cardPos(),s)+swirlN*.8*sin(s*3.1416);
  al=1.-smoothstep(.93,1.,k)*1.; al*=1.-smoothstep(3.5,4.1,b); heat=s;
 }
 vec4 clip=uVP*vec4(p,1);gl_Position=clip;
 float big=step(.985,aR.y);
 sz*=(.018+aR.z*.026+big*.07)*uPx/max(clip.w,.5);
 float dof=clamp(abs(clip.w-12.)*.09,0.,1.);
 gl_PointSize=clamp(sz*(1.+dof*.9),1.,40.);
 vec3 col=aR.x<.5?vec3(.031,.48,1.):aR.x<.84?vec3(0,.81,1.):vec3(.86,.95,1.);
 col=mix(col,vec3(.75,.95,1.),heat*.45);
 vCol=vec4(col,al*(1.-dof*.45)*(big>0.?.55:.8)*uTrail);
}`;
const P_FS = `in vec4 vCol;out vec4 o;uniform int uPoint;
void main(){float a=vCol.a;if(uPoint==1){vec2 d=gl_PointCoord-.5;float r=length(d)*2.;a*=smoothstep(1.,.15,r);}o=vec4(vCol.rgb*a,a);}`;

const DUST_VS = `layout(location=0) in vec4 aR;uniform mat4 uVP;uniform float uT,uPx,uA,uTravel;uniform vec4 uPing;out vec4 vCol;
void main(){vec3 p=(aR.xyz-.5)*vec3(30,18,22);p.y=mod(p.y+uT*(.08+aR.w*.18)+9.,18.)-9.;p.x+=sin(uT*.2+aR.w*30.)*.4;
 p.z=mod(p.z+uTravel+11.,22.)-11.;
 vec3 dp=p-uPing.xyz;float dl=length(dp.xy);float wave=exp(-pow((dl-uPing.w*5.)*1.4,2.))*exp(-uPing.w*2.);p.xy+=normalize(dp.xy+1e-4)*wave*.9;
 vec4 c=uVP*vec4(p,1);gl_Position=c;gl_PointSize=clamp((.012+aR.w*aR.w*.05)*uPx/max(c.w,1.),1.,14.);
 float tw=.6+.4*sin(uT*(1.+aR.x*2.)+aR.y*40.);
 vCol=vec4(aR.x>.75?vec3(.9,.97,1.):vec3(.03,.55,1.),(uA*tw*.65+wave*.8)*smoothstep(1.,4.,c.w));}`;

/* energy surfaces: portal core, arcs, light streams, central field */
/* distant light lines that become travel streaks during the intro */
const STREAK_VS = `layout(location=0) in vec4 aR;uniform mat4 uVP;uniform float uT,uTravel,uA,uLen;out vec4 vCol;
void main(){float side=aR.x<.5?-1.:1.;vec3 p=vec3(side*(2.2+aR.y*13.),(aR.z-.45)*14.,0);
 p.z=mod(aR.w*60.+uT*(1.5+aR.y*3.)+uTravel*1.6,60.)-50.;float v=float(gl_VertexID);p.z-=v*uLen*(.4+aR.z);
 gl_Position=uVP*vec4(p,1);vCol=vec4(aR.z>.7?vec3(.8,.95,1.):vec3(.03,.5,1.),uA*(1.-v)*smoothstep(-50.,-34.,p.z)*smoothstep(10.,3.,p.z));}`;

/* chrome wordmark: bevel normals from the blurred mip of the glyph mask, extruded in layers */
const WORD_VS = `uniform mat4 uVP,uM;out vec2 vUv;out vec3 vW;void main(){vec2 p=vec2(gl_VertexID&1,gl_VertexID>>1);vUv=vec2(p.x,1.-p.y);vec4 w=uM*vec4(p*2.-1.,0,1);vW=w.xyz;gl_Position=uVP*w;}`;
const WORD_FS = `in vec2 vUv;in vec3 vW;out vec4 o;uniform sampler2D uTex;uniform float uA,uLayer,uT;
void main(){float m=texture(uTex,vUv).a;
 if(uLayer<0.){vec2 w=smoothstep(vec2(0),vec2(.12,.3),vUv)*smoothstep(vec2(0),vec2(.12,.3),1.-vUv);float g=textureLod(uTex,vUv,4.5).a*w.x*w.y;o=vec4(vec3(.0,.26,.75)*g*uA*.8,g*uA*.34);return;}
 if(m<.04)discard;
 if(uLayer>0.){vec3 c=mix(vec3(.10,.42,.82),vec3(.012,.05,.14),uLayer);o=vec4(c,m*uA);return;}
 vec2 e=vec2(2./1024.,2./240.);
 float hx=textureLod(uTex,vUv+vec2(e.x,0),1.6).a-textureLod(uTex,vUv-vec2(e.x,0),1.6).a;
 float hy=textureLod(uTex,vUv+vec2(0,e.y),1.6).a-textureLod(uTex,vUv-vec2(0,e.y),1.6).a;
 vec3 n=normalize(vec3(-hx*2.2,hy*2.2,1));
 float y=(vUv.y-.18)/.64+n.y*.35;
 vec3 c=mix(vec3(1.,1.,1.),vec3(.70,.80,.93),smoothstep(.05,.47,y));
 c=mix(c,vec3(.16,.33,.62),smoothstep(.47,.52,y));
 c=mix(c,vec3(.80,.94,1.),smoothstep(.54,.98,y));
 c*=.86+.3*max(dot(n,normalize(vec3(-.5,.7,.6))),0.);
 float edge=clamp(length(vec2(hx,hy))*1.8,0.,1.);c=mix(c,vec3(.55,.9,1.),edge*.55);
 float sw=exp(-pow((vUv.x+(vUv.y-.5)*.12-fract(uT*.13)*2.2+.5)*17.,2.));c+=vec3(.5,.85,1.)*sw*.65;
 o=vec4(c*.97,m*uA);}`;

const FX_VS = `layout(location=0) in vec3 aP;uniform mat4 uVP,uM;out vec2 vP;void main(){vP=aP.xy;gl_Position=uVP*uM*vec4(aP,1);}`;
const FX_FS = `in vec2 vP;out vec4 o;uniform float uT,uA,uOpen;uniform int uKind;
${NOISE}
void main(){
 float r=length(vP),a=atan(vP.y,vP.x);vec3 c=vec3(0);
 if(uKind==0){ // core
  float R=mix(.05,1.,uOpen);
  float sw=vn(vec3(cos(a+r*5.-uT*1.6)*2.6,sin(a+r*5.-uT*1.6)*2.6,r*4.-uT*.9));
  float disc=smoothstep(R,R*.55,r);
  c=mix(vec3(.01,.1,.4),vec3(0,.62,.95),sw*sw*1.5)*disc*(.15+.75*sw);
  c+=vec3(.9,.98,1.)*exp(-r*r*mix(90.,24.,uOpen))*.95;
  c+=vec3(0,.8,1.)*exp(-pow((r-R*.93)*28.,2.))*1.2;
  c+=vec3(.02,.3,.85)*exp(-r*r*2.4)*.28;
  c*=smoothstep(1.35,.9,r);
 }else if(uKind==2){ // floating holographic panel
  vec2 q=vP;float bx=max(abs(q.x),abs(q.y));
  float frame=smoothstep(.025,.0,abs(bx-.97))*step(.62,max(abs(q.x),abs(q.y))*.5+min(abs(q.x),abs(q.y))*.5+.1);
  float row=floor((q.y+1.)*7.);float len=h13(vec3(row,uOpen*17.,floor(uT*.35+row*.37)));
  float bars=step(.35,fract((q.y+1.)*7.))*step(-.82,q.x)*step(q.x,-.82+len*1.5)*step(abs(q.y),.8)*step(.25,fract(q.x*9.));
  float scan=exp(-pow((q.y-(fract(uT*.18+uOpen)*2.4-1.2))*9.,2.));
  c=vec3(0,.62,1.)*(frame*.9+bars*.34+scan*.12+.025)*step(bx,1.);
 }else if(uKind==3){ // volumetric shaft
  float w=.16+(1.-vP.y)*.2;float s=exp(-pow(vP.x/w,2.)*2.2)*smoothstep(-1.,.2,vP.y)*smoothstep(1.,.65,vP.y);
  c=vec3(.03,.2,.55)*s*(.6+.4*vn(vec3(vP.x*7.,vP.y*2.-uT*.25,uOpen*9.)));
 }else if(uKind==4){ // energy link between panels
  float s=exp(-pow(vP.y*3.2,2.));float run=pow(fract(vP.x*1.5-uT*1.4),6.);
  c=vec3(0,.7,1.)*s*(.6+run*1.4)*smoothstep(1.,.55,abs(vP.x));
 }else{ // streams: radius in [0,1.9]
  float lanes=0.;
  for(int i=0;i<5;i++){float f=float(i);float rr=.74+f*.2;
   float ph=fract(a/6.2832*(1.+mod(f,3.))+uT*(.16+f*.035)*(mod(f,2.)*2.-1.)+f*.37);
   lanes+=exp(-pow((r-rr-.012*sin(a*7.+uT*3.+f))*90.,2.))*pow(ph,5.)*1.5;}
  float spoke=pow(vn(vec3(a*22.,r*2.5-uT*3.,3.)),8.)*smoothstep(1.7,.4,r)*smoothstep(.25,.7,r);
  c=vec3(0,.78,1.)*lanes+vec3(.15,.6,1.)*spoke*2.5;
 }
 o=vec4(c*uA,0);
}`;

const BLUR_FS = `in vec2 vUv;out vec4 o;uniform sampler2D uTex;uniform vec2 uD;uniform float uTh;
vec3 s(vec2 u){vec3 c=texture(uTex,u).rgb;if(uTh>0.){float l=max(c.r,max(c.g,c.b));c*=max(l-uTh,0.)/max(l,1e-3);}return c;}
void main(){vec3 c=s(vUv)*.227;c+=(s(vUv+uD*1.385)+s(vUv-uD*1.385))*.316;c+=(s(vUv+uD*3.23)+s(vUv-uD*3.23))*.07;o=vec4(c,1);}`;
const COMP_FS = `in vec2 vUv;out vec4 o;uniform sampler2D uS,uB1,uB2;uniform vec2 uC,uAsp;uniform float uT,uDist,uRays,uBloom;
void main(){
 vec2 uv=vUv;vec2 d=(uv-uC)*uAsp;float r=length(d);
 uv+=normalize(d+1e-4)*sin(r*38.-uT*5.)*.0035*uDist*exp(-pow((r-.55)*3.5,2.))/uAsp;
 vec2 ca=(uv-.5)*.0022;
 vec3 c=vec3(texture(uS,uv+ca).r,texture(uS,uv).g,texture(uS,uv-ca).b);
 c+=(texture(uB1,uv).rgb*.75+texture(uB2,uv).rgb*.95)*uBloom;
 if(uRays>.01){vec3 acc=vec3(0);vec2 p=uv,st=(uv-uC)/22.;float w=1.;for(int i=0;i<18;i++){p-=st;acc+=texture(uB1,p).rgb*w;w*=.9;}c+=acc*.11*uRays;}
 c*=1.-.42*pow(length(vUv-.5)*1.25,3.);
 c+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233))+uT)*43758.5453)-.5)/255.;
 o=vec4(c,1);
}`;

function program(vs, fs) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type); gl.shaderSource(s, HEAD + src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s); gl.deleteShader(s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
  const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i), k = a.name.replace("[0]", ""); u[k] = gl.getUniformLocation(p, a.name); }
  return { p, u };
}
function vao(attrs, index, divisor = 0) {
  const v = gl.createVertexArray(); gl.bindVertexArray(v);
  attrs.forEach(([data, size], loc) => {
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
    if (divisor) gl.vertexAttribDivisor(loc, divisor);
  });
  if (index) { const b = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(index), gl.STATIC_DRAW); }
  gl.bindVertexArray(null);
  return { v, n: index ? index.length : attrs[0][0].length / attrs[0][1] };
}

/* ---------- geometry ---------- */
/* tube swept along a closed planar path: pts = [{p:[x,y],n:[nx,ny]}]; AO darkens the inner side */
function sweep(pts, tube, seg, squash = 1) {
  const P = [], N = [], A = [], I = [], m = pts.length;
  for (let i = 0; i <= m; i++) { const q = pts[i % m];
    for (let j = 0; j <= seg; j++) { const a = j / seg * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      P.push(q.p[0] + q.n[0]*c*tube, q.p[1] + q.n[1]*c*tube, s*tube*squash);
      const nn = V.norm([q.n[0]*c, q.n[1]*c, s/squash]); N.push(...nn); A.push(.62 + .38 * c); } }
  for (let i = 0; i < m; i++) for (let j = 0; j < seg; j++) { const a = i*(seg+1)+j, b = a+seg+1; I.push(a,b,a+1, b,b+1,a+1); }
  return { P, N, A, I };
}
const circlePath = (r, n) => Array.from({ length: n }, (_, i) => { const a = i / n * Math.PI * 2; return { p: [Math.cos(a)*r, Math.sin(a)*r], n: [Math.cos(a), Math.sin(a)] }; });
function stadiumPath(a, r, n) {
  const o = [];
  for (let i = 0; i <= n; i++) { const t = -Math.PI/2 + i/n*Math.PI; o.push({ p: [a + Math.cos(t)*r, Math.sin(t)*r], n: [Math.cos(t), Math.sin(t)] }); }
  for (let i = 1; i < 6; i++) o.push({ p: [a - i/6*2*a, r], n: [0, 1] });
  for (let i = 0; i <= n; i++) { const t = Math.PI/2 + i/n*Math.PI; o.push({ p: [-a + Math.cos(t)*r, Math.sin(t)*r], n: [Math.cos(t), Math.sin(t)] }); }
  for (let i = 1; i < 6; i++) o.push({ p: [-a + i/6*2*a, -r], n: [0, -1] });
  return o;
}
/* rounded-rectangle metal frame, half size 1 */
function framePath(rad, n) {
  const o = [], c = 1 - rad;
  [[c,c,0],[-c,c,1],[-c,-c,2],[c,-c,3]].forEach(([x,y,q]) => { for (let i = 0; i <= n; i++) { const t = (q + i/n)*Math.PI/2; o.push({ p: [x+Math.cos(t)*rad, y+Math.sin(t)*rad], n: [Math.cos(t), Math.sin(t)] }); } });
  return o;
}
function box() {
  const P = [], N = [], A = [], I = [];
  [[0,0,1],[0,0,-1],[1,0,0],[-1,0,0],[0,1,0],[0,-1,0]].forEach((n, f) => {
    const u = [n[1], n[2], n[0]], v = V.cross(n, u);
    [[-1,-1],[1,-1],[1,1],[-1,1]].forEach(([a,b]) => { P.push(n[0]+u[0]*a+v[0]*b, n[1]+u[1]*a+v[1]*b, n[2]+u[2]*a+v[2]*b); N.push(...n); A.push(1); });
    const k = f*4; I.push(k,k+1,k+2, k,k+2,k+3);
  });
  return { P, N, A, I };
}
const quad = s => ({ P: [-s,-s,0, s,-s,0, s,s,0, -s,s,0], I: [0,1,2, 0,2,3] });
const mesh = g => vao([[g.P, 3], [g.N, 3], [g.A, 1]], g.I);
/* bake many parts into one vertex buffer: one draw call per material group */
function merge(parts) {
  const o = { P: [], N: [], A: [], I: [] };
  for (const [g, m] of parts) {
    const base = o.P.length / 3;
    for (let i = 0; i < g.P.length; i += 3) {
      const x = g.P[i], y = g.P[i+1], z = g.P[i+2], a = g.N[i], b = g.N[i+1], c = g.N[i+2];
      o.P.push(m[0]*x + m[4]*y + m[8]*z + m[12], m[1]*x + m[5]*y + m[9]*z + m[13], m[2]*x + m[6]*y + m[10]*z + m[14]);
      // normals: divide by squared column length to undo non-uniform scale
      const l0 = m[0]**2 + m[1]**2 + m[2]**2 || 1, l1 = m[4]**2 + m[5]**2 + m[6]**2 || 1, l2 = m[8]**2 + m[9]**2 + m[10]**2 || 1;
      o.N.push(...V.norm([m[0]*a/l0 + m[4]*b/l1 + m[8]*c/l2, m[1]*a/l0 + m[5]*b/l1 + m[9]*c/l2, m[2]*a/l0 + m[6]*b/l1 + m[10]*c/l2]));
      o.A.push(g.A[i/3]);
    }
    for (const k of g.I) o.I.push(k + base);
  }
  return o;
}

/* ============================================================
   ENVIRONMENT  (architecture, gates, debris, floor platform)
   ============================================================ */
function environment() {
  const cube = box(), T = (x, y, z) => M.tr(x, y, z), S = M.sc, bx = (x, y, z, sx, sy, sz, rz = 0) => [cube, M.chain(T(x, y, z), M.rz(rz), S(sx, sy, sz))];
  const hull = [], lights = [], ribs = mobile ? 5 : 7;
  for (let k = 0; k < ribs; k++) {
    const z = -3.5 - k * 4.6;
    for (const s of [-1, 1]) {
      hull.push(bx(s*9.2, -1.1, z, .34, 3.6, .46), bx(s*9.0, -4.35, z, .85, .22, .9), bx(s*8.05, 3.15, z, 1.45, .2, .32, -s*.62),
                bx(s*6.35, 4.12, z, .85, .13, .24, -s*.2), bx(s*9.62, -.4, z, .1, 2.6, .2), bx(s*7.9, -4.5, z - 2.3, .06, .05, 2.3));
      for (let j = 0; j < 7; j++) hull.push(bx(s*(8.78 - (j%2)*.07), -3.7 + j*.86, z + .12, .13 + rnd()*.12, .05 + rnd()*.13, .42));
      lights.push(bx(s*8.84, -1.0, z + .49, .025, 2.5, .02), bx(s*7.98, 3.0, z + .35, 1.05, .018, .02, -s*.62), bx(s*7.9, -4.43, z - 2.3, .018, .012, 2.1));
    }
  }
  const flat = (r, tube) => [sweep(circlePath(r, 96), tube, 6), M.chain(T(0, -4.56, 0), M.rx(Math.PI/2))];
  hull.push(flat(5.2, .07), flat(7.4, .035)); lights.push(flat(3.6, .018), flat(6.3, .012));
  const gate = [[sweep(circlePath(10.5, 120), .34, 8, 1.6), M.id()], [sweep(circlePath(9.2, 110), .1, 6), M.id()]], gateL = [[sweep(circlePath(9.75, 120), .035, 5), M.id()]];
  for (let i = 0; i < 24; i++) {
    const m = M.rz(i / 24 * 6.2832);
    gate.push([cube, M.chain(m, T(11.15, 0, 0), S(.38, .55 + (i%3 === 0 ? .35 : 0), .45))]);
    if (i % 2 === 0) gateL.push([cube, M.chain(m, T(10.5, 0, .58), S(.05, .42, .03))]);
  }
  const debris = [0, 1].map(() => {
    const parts = [];
    for (let i = 0; i < (mobile ? 22 : 45); i++) {
      const s = rnd() < .5 ? -1 : 1, size = .04 + rnd()*rnd()*.34;
      parts.push([cube, M.chain(T(s*(4.8 + rnd()*13), -3 + rnd()*10, -5 - rnd()*24), M.ry(rnd()*6), M.rx(rnd()*6), S(size, size*(.15 + rnd()*.5), size*(.4 + rnd())))]);
    }
    return mesh(merge(parts));
  });
  return { hull: mesh(merge(hull)), lights: mesh(merge(lights)), gate: mesh(merge(gate)), gateL: mesh(merge(gateL)), debris };
}
/* holographic panel frame detail, in units of the frame half-size */
function panelRig() {
  const cube = box(), bx = (x, y, z, sx, sy, sz) => [cube, M.chain(M.tr(x, y, z), M.sc(sx, sy, sz))];
  const metal = [[sweep(framePath(.14, 8), .05, 12, 1.7), M.id()], [sweep(framePath(.12, 6), .012, 6), M.chain(M.tr(0, 0, -.2), M.sc(1.12, 1.12, 1))]], glow = [];
  for (const s of [-1, 1]) {
    metal.push(bx(s*1.085, 0, -.06, .018, .4, .05), bx(0, s*1.085, -.06, .34, .016, .05));
    for (let i = -4; i <= 4; i++) glow.push(bx(s*1.125, i*.07, -.06, i % 2 ? .008 : .016, .005, .01));
    glow.push(bx(0, s*1.11, -.04, .16, .005, .01));
    for (const t of [-1, 1]) glow.push(bx(s*1.06, t*1.13, 0, .09, .01, .02), bx(s*1.14, t*1.05, 0, .01, .09, .02)), metal.push(bx(s*1.035, t*1.035, .02, .045, .045, .07));
  }
  return { metal: mesh(merge(metal)), glow: mesh(merge(glow)) };
}
/* portal block groups, baked once */
function portalBlocks() {
  const cube = box(), g = (n, r, z, sx, sy, sz) => mesh(merge(Array.from({ length: n }, (_, i) => [cube, M.chain(M.rz(i/n*6.2832), M.tr(r, 0, z), M.sc(sx, sy, sz))])));
  return [g(12, 3.82, 0, .2, .25, .18), g(12, 4.04, .05, .035, .15, .08), g(48, 3.3, -.2, .1, .025, .06), g(24, 2.33, -.45, .14, .045, .1), g(8, 1.77, -.65, .12, .1, .13)];
}
function wordTexture() {
  const cv = document.createElement("canvas"); cv.width = 1024; cv.height = 240;
  const g = cv.getContext("2d"), s = 955 / 469.4;          // the original IEEE mark (vector) followed by IUA
  g.setTransform(s, 0, 0, s, 512 - 235.3 * s, 120 - 45.78 * s); g.fillStyle = "#fff";
  for (const p of document.querySelectorAll("#hero h1 path")) g.fill(new Path2D(p.getAttribute("d")), p.getAttribute("fill-rule"));
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv); gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return t;
}

/* ============================================================
   9. METALLIC CHAIN
   ============================================================ */
const LINK = { a: .3, r: .25, tube: .086 };
const CH = (() => {
  const curve = a => { const R = 2.65 + Math.cos(a*3)*.95; return [Math.cos(a*2)*R, Math.sin(a*3)*1.12, Math.sin(a*2)*R*.74]; };
  const S = 1200, L = [0]; let prev = curve(0);
  for (let i = 1; i <= S; i++) { const p = curve(i/S*Math.PI*2); L.push(L[i-1] + Math.hypot(...V.sub(p, prev))); prev = p; }
  const total = L[S], pitch = 2*(LINK.a + LINK.r - LINK.tube) * .93;
  let n = Math.round(total / pitch); n += n % 2;
  const fit = total / n / pitch;      // exact closure
  const links = []; let j = 0;
  for (let i = 0; i < n; i++) {
    const d = i / n * total; while (L[j+1] < d) j++;
    const a = (j + (d - L[j]) / (L[j+1] - L[j])) / S * Math.PI * 2, p = curve(a);
    const t = V.norm(V.sub(curve(a + .002), curve(a - .002)));
    let side = V.norm(V.cross([0,1,0], t)), up = V.cross(t, side);
    const roll = (i % 2 ? 1 : -1) * Math.PI / 4;
    const y = V.add(V.mul(side, Math.cos(roll)), V.mul(up, Math.sin(roll))), z = V.cross(t, y);
    links.push({ p, x: t, y, z, order: (i < n/2 ? i : n - i) / (n/2), s: fit });
  }
  return links;
})();
/* long chains hanging through the empty flanks of the scene: one baked mesh, drawn four times */
function hangingChain() {
  const g = sweep(stadiumPath(LINK.a, LINK.r, mobile ? 8 : 12), LINK.tube, mobile ? 8 : 10), parts = [], pitch = 2*(LINK.a + LINK.r - LINK.tube)*.93;
  for (let i = 0; i < 26; i++) parts.push([g, M.chain(M.tr(0, -i*pitch, 0), M.ry(i % 2 ? .78 : -.78), M.rz(Math.PI/2))]);
  return mesh(merge(parts));
}
function chainMatrix(t) {   // global chain transform, continuous in loop time
  const c = t - T_CHN;
  const aspect = innerWidth / innerHeight, s = clamp(aspect * 1.08, .68, 1.2);
  return M.chain(M.tr(0, Math.sin(t*.7)*.12, 0), M.rz(aspect < .8 ? 1.12 : .1), M.rx(.34 + Math.sin(c*.35)*.1), M.ry(c*.24 - .5), M.sc(s));
}
function linkMatrix(l, i, c, appear) {
  const fly = 1 - appear, f = fly*fly;
  const wob = Math.sin(c*1.25 - i*.52)*.07;
  const pos = V.add(l.p, V.add(V.mul(l.y, Math.sin(c*1.1 - i*.7)*.025), V.mul(V.norm(V.add(l.p, [0,.4,0])), f*1.3)));
  return M.chain(M.basis(l.x, l.y, l.z, pos, l.s), M.rx(wob + f*3.4), M.rz(f*.9));
}

/* ============================================================
   10. DIGITAL PORTAL
   ============================================================ */
/* world frame that matches the on-screen poster, for the particles that surround it */
function portalMatrix() {
  const d = SET.dist, k = pxToWorld(d), r = posterFX.sceneRect(), up = (innerHeight / 2 - (r.y + r.h / 2)) * k;
  const c = V.add(cam.eye, V.add(V.mul(cam.f, d), V.mul(cam.u, up)));
  return M.basis(V.mul(cam.r, r.w / 2 * k), V.mul(cam.u, r.h / 2 * k), V.mul(cam.f, -1), c);
}

/* ============================================================
   8. PARTICLE SYSTEM + resources
   ============================================================ */
function particleData(n) {
  const card = [], chain = [], port = [], r = [];
  const darks = codes.map(c => c.error ? [] : c.dark.map((d, i) => d ? i : -1).filter(i => i >= 0));
  const path = stadiumPath(LINK.a, LINK.r, 12);
  const radii = [3.55, 3.05, 2.6, 2.05, 1.5];
  for (let i = 0; i < n; i++) {
    const ci = i % 3, c = codes[ci], list = darks[ci];
    if (list.length) { const m = list[(rnd()*list.length)|0], T = c.total;
      card.push((m % T + rnd()) / T, ((m / T | 0) + rnd()) / T, ci, c.delay[m]); }
    else card.push(rnd(), rnd(), ci, rnd());
    const li = (rnd()*CH.length)|0, l = CH[li], q = path[(rnd()*path.length)|0], a = rnd()*6.2832;
    const lx = (q.p[0] + q.n[0]*Math.cos(a)*LINK.tube)*l.s, ly = (q.p[1] + q.n[1]*Math.cos(a)*LINK.tube)*l.s, lz = Math.sin(a)*LINK.tube*l.s;
    chain.push(l.p[0] + l.x[0]*lx + l.y[0]*ly + l.z[0]*lz, l.p[1] + l.x[1]*lx + l.y[1]*ly + l.z[1]*lz, l.p[2] + l.x[2]*lx + l.y[2]*ly + l.z[2]*lz, l.order);
    const k = (rnd()*radii.length)|0, loose = rnd() < .18;
    port.push(loose ? 1.4 + rnd()*2.6 : radii[k] + (rnd()-.5)*.16, rnd()*6.2832, (loose ? (rnd()-.5)*2.4 : (k-2)*-.2 + (rnd()-.5)*.14), (k % 2 ? -1 : 1)*(.16 + rnd()*.3));
    r.push(rnd(), rnd(), rnd(), rnd());
  }
  return [[card, 4], [chain, 4], [port, 4], [r, 4]];
}

function initGL() {
  gl = canvas.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "high-performance" });
  if (!gl) throw new Error("WebGL 2 unavailable");
  const data = particleData(SET.particles);
  const dust = []; for (let i = 0; i < SET.dust * 4; i++) dust.push(rnd());
  R = {
    bg: program(FSQ, BG_FS), mesh: program(MESH_VS, MESH_FS), part: program(P_VS, P_FS), dust: program(DUST_VS, P_FS),
    fx: program(FX_VS, FX_FS), blur: program(FSQ, BLUR_FS), comp: program(FSQ, COMP_FS),
    empty: gl.createVertexArray(),
    points: vao(data), trails: vao(data, null, 1), dustV: vao([[dust, 4]]),
    link: mesh(sweep(stadiumPath(LINK.a, LINK.r, mobile ? 14 : 22), LINK.tube, mobile ? 12 : 20)),
    rig: panelRig(), env: environment(), blocks: portalBlocks(), word: program(WORD_VS, WORD_FS), wordTex: wordTexture(), streak: program(STREAK_VS, P_FS),
    streaks: vao([[dust.slice(0, (mobile ? 90 : 190) * 4), 4]], null, 1), unit: vao([[quad(1).P, 3]], quad(1).I),
    corner: mesh(box()),
    hang: hangingChain(),
    ringA: mesh(sweep(circlePath(3.55, 110), .17, 14, 1.3)), ringB: mesh(sweep(circlePath(3.05, 100), .055, 10)),
    ringC: mesh(sweep(circlePath(2.6, 96), .12, 12, .7)), ringD: mesh(sweep(circlePath(2.05, 80), .045, 8)),
    ringE: mesh(sweep(circlePath(1.5, 72), .085, 12, 1.4)),
    core: vao([[quad(1.4).P, 3]], quad(1).I), stream: vao([[quad(1.9).P, 3]], quad(1).I),
    fbo: null
  };
  glOK = true; resizeGL();
}
function target(w, h, samples, depth) {
  const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  const o = { w, h, tex, fb, rbs: [], ms: null };
  if (depth) {
    o.ms = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, o.ms);
    for (const [fmt, at] of [[gl.RGBA8, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]]) {
      const rb = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, fmt, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, rb); o.rbs.push(rb);
    }
  }
  return o;
}
function drop(t) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fb); if (t.ms) gl.deleteFramebuffer(t.ms); t.rbs.forEach(r => gl.deleteRenderbuffer(r)); }

/* ============================================================
   14. RESPONSIVE SYSTEM
   ============================================================ */
let quality = 1, drawCount = SET.particles;
function resizeGL() {
  if (!glOK) return;
  const w = Math.max(2, Math.round(innerWidth * SET.dpr * quality)), h = Math.max(2, Math.round(innerHeight * SET.dpr * quality));
  canvas.width = w; canvas.height = h;
  if (R.fbo) Object.values(R.fbo).forEach(drop);
  const qw = Math.max(1, w >> 2), qh = Math.max(1, h >> 2), ew = Math.max(1, w >> 3), eh = Math.max(1, h >> 3);
  R.fbo = { scene: target(w, h, quality < .8 ? 0 : Math.min(mobile ? 2 : 4, gl.getParameter(gl.MAX_SAMPLES)), true),
            a: target(qw, qh), b: target(qw, qh), c: target(ew, eh), d: target(ew, eh) };
}
function resize() {
  dockMeasure();
  cam.proj = M.persp(SET.fov, innerWidth / innerHeight, .1, 100);
  computeLayout(); resizeGL(); needsFrame = true;
}

/* ============================================================
   11. ANIMATION STATE MACHINE
   ============================================================ */
let dockH = 0;
const BACKDROP = new URLSearchParams(location.search).has("backdrop");
if (BACKDROP) document.body.classList.add("backdrop");
const state = { poster: 0, intro: 0, t: 0, paused: false, static: false, cycle: 0, jump: -1 };
let clockT = 0, needsFrame = true;
const phaseOf = t => t < T_EXP ? 0 : t < T_CHN ? 1 : t < T_POR ? 2 : t < T_REB ? 3 : 4;
const NAMES = ["SCAN WINDOW", "DISSOLVE", "CHAIN", "TECH WEEK", "REBUILD"];
const isAll = f => !f.intro && f.ph === 0 && f.t >= SET.hold;
function advance(dt) {
  if (state.jump >= 0) {        // veiled, seamless return to the QR stage
    state.jump += dt * 2.4;
    if (state.jump >= 1 && !state.jumped) { state.jumped = true; state.intro = SET.intro; state.t = T_REB; sound.cue(4); }
    if (state.jump >= 2) { state.jump = -1; state.jumped = false; }
  }
  if (state.paused || focusOpen) return;
  clockT += dt;
  if (state.poster < posterFX.END) {                       // the poster opening runs first; the scene starts as it bursts
    if (posterFX.failed) state.poster = posterFX.END;
    else if (!posterFX.ready) return;
    else state.poster = Math.min(posterFX.END, state.poster + dt * (state.skip ? 4 : 1));
    if (state.poster < posterFX.B + .25) return;
    if (state.intro < 1.5) state.intro = 1.5;              // no dead black beat behind the burst
  }
  if (state.intro < SET.intro) {
    const prev = state.intro;
    state.intro = Math.min(SET.intro, state.intro + dt * (state.skip ? 4 : 1));
    for (const [at, id] of [[2.2, 6], [3.9, 7], [6.0, 0]]) if (prev < at && state.intro >= at) sound.cue(id);
    return;
  }
  if (BACKDROP) return;
  const before = phaseOf(state.t);
  state.t += dt;
  if (state.t >= LOOP) { state.t -= LOOP; state.cycle++; }
  const after = phaseOf(state.t);
  if (after !== before) sound.cue(after);
  else if (after === 0 && state.t >= SET.hold && state.t - dt < SET.hold) sound.cue(5);
}
function returnToQR() {
  if (state.static) return;
  state.paused = false; syncButtons();
  state.poster = posterFX.END;
  if (state.intro >= SET.intro && state.t < T_EXP) { state.t = 0; return; }
  if (state.jump < 0) state.jump = 0;
}

/* ---------- per-frame scene description ---------- */
function frameInfo() {
  const intro = state.intro < SET.intro, t = intro ? 0 : state.t, ph = phaseOf(t);
  const all = !intro && ph === 0 ? smooth(SET.hold - .15, SET.hold + .45, t) : 0;
  const e = t - T_EXP, c = t - T_CHN, p = t - T_POR, b = t - T_REB;
  let dissolve = 0, cardA = 1, frameA = 1, frameGlow = 0;
  if (intro) { frameA = 1; cardA = 0; }
  else if (ph === 1) { dissolve = clamp((e - .5) / 3.1); frameGlow = smooth(0, 1, e) * 1.2; frameA = 1 - smooth(2.2, 3.6, e); }
  else if (ph === 2 || ph === 3) { dissolve = 1; frameA = 0; cardA = 0; }
  else if (ph === 4) { dissolve = 1 - clamp((b - 1.2) / 2.7); frameA = smooth(1.6, 3.5, b); frameGlow = 1 - smooth(3.2, 4.2, b); cardA = b > 1.1 ? 1 : 0; }
  if (all) frameGlow = all * (.55 + .25 * Math.sin((t - SET.hold) * 7));
  if (ph === 1) frameGlow = Math.max(frameGlow, .55 * (1 - smooth(0, .8, e)));
  return { intro, t, ph, e, c, p, b, dissolve, cardA, frameA, frameGlow, all: ph === 1 ? 1 - smooth(0, 1.2, e) : all };
}

/* world placement of each card, then flat DOM placement over it */
function updateCards(f) {
  const W = innerWidth;
  return cards.map((cd, i) => {
    const l = layout[i];
    const fx = Math.sin(clockT*.62 + i*2.1)*2.4, fy = Math.cos(clockT*.8 + i*1.7)*3.2;
    const world = baseWorld(l.x + fx, l.y + fy, cd.z);
    const pr = project(world);
    const scale = clamp((SET.dist - cd.z) / pr[2], .9, 1.04);
    const s = cd.css * scale;
    let x = clamp(pr[0], s/2 + 10, W - s/2 - 10), y = clamp(pr[1], s/2 + 20, innerHeight - s/2 - 96);
    let sc = scale, a = f.cardA;
    if (f.intro) {                              // panels arrive one after another from depth
      const k = smooth(6.0 + i * .22, 7.0 + i * .22, state.intro);
      a = k; sc = scale * mix(.62, 1, k); x = mix(W / 2, x, .72 + .28 * k); y += (1 - k) * 34;
    }
    cd.hot += ((cd.over ? 1 : 0) - cd.hot) * .14;
    placeCard(cd, x, y, sc, f.dissolve, a);
    cd.alpha = BACKDROP ? 0 : f.intro ? a : f.frameA;
    const depth = pr[2], k = pxToWorld(depth);
    const dx = (cd.rect.x - W/2) * k, dy = (innerHeight/2 - cd.rect.y) * k;
    const center = V.add(cam.eye, V.add(V.mul(cam.f, depth), V.add(V.mul(cam.r, dx), V.mul(cam.u, dy))));
    return { center, half: cd.rect.s / 2 * k, px: k, i, a: cd.alpha, hot: cd.hot };
  });
}

function drawStatic() {
  cards.forEach((cd, i) => { const l = layout[i]; cd.p = -1; placeCard(cd, l.x, l.y, 1, 0, 1); });
  placeHero({ intro: false, ph: 0 });
  placeTeasers(1);
}

/* ============================================================
   5. LIGHTING + 16. RENDERING
   ============================================================ */
function useMesh(vp) {
  const P = R.mesh; gl.useProgram(P.p);
  gl.uniformMatrix4fv(P.u.uVP, false, vp); gl.uniform3fv(P.u.uEye, cam.eye); gl.uniform1f(P.u.uT, clockT);
  return P;
}
let calls = 0, envPass = false;
function draw(g, model, col, appear, glow, rough, alpha = 1, shadow = 0, scan = 0, fog = 1) {
  calls++; gl.uniform1f(R.mesh.u.uGrain, fog >= 1 && scan === 0 && !envPass && quality > .8 ? 1 : 0); gl.uniform1f(R.mesh.u.uScan, scan); gl.uniform1f(R.mesh.u.uFog, fog);
  const u = R.mesh.u; gl.uniformMatrix4fv(u.uM, false, model); gl.uniform3fv(u.uCol, col);
  gl.uniform1f(u.uAppear, appear); gl.uniform1f(u.uGlow, glow); gl.uniform1f(u.uRough, rough); gl.uniform1f(u.uAlpha, alpha); gl.uniform1f(u.uShadow, shadow);
  gl.bindVertexArray(g.v); gl.drawElements(gl.TRIANGLES, g.n, gl.UNSIGNED_INT, 0);
}
const SILVER = [.79, .85, .92], STEEL = [.42, .50, .62], BLUE = [.05, .30, .75];
function fx(model, kind, a, open) {
  const u = R.fx.u; gl.uniformMatrix4fv(u.uM, false, model); gl.uniform1i(u.uKind, kind); gl.uniform1f(u.uA, a); gl.uniform1f(u.uOpen, open);
  const g = kind === 1 ? R.stream : kind ? R.unit : R.core; calls++; gl.bindVertexArray(g.v); gl.drawElements(gl.TRIANGLES, g.n, gl.UNSIGNED_INT, 0);
}

function render(f, placed) {
  const w = canvas.width, h = canvas.height, aspect = w / h, tanH = Math.tan(SET.fov / 2), vp = cam.vp;
  const { t, ph, e, c, p, b } = f, F = R.fbo;
  calls = 0;
  const introIn = f.intro ? smooth(.35, 2.2, state.intro) : 1;
  const I = f.intro ? state.intro : SET.intro, travel = smooth(3.4, 6.0, I) * 26;   // forward flight during the intro
  const envA = smooth(1.0, 3.4, I);
  let energy = f.intro ? smooth(1.2, 3.6, I) * (1 - smooth(5, 7, I)*.75) + .0 : .25;
  if (!f.intro && f.all) energy = .25 + f.all * .2;
  if (ph === 1) energy = .25 + smooth(1.5, 4.5, e)*.45;
  if (ph === 2) energy = .7 - smooth(0, 3, c)*.45 + smooth(7, 10, c)*.3;
  if (ph === 4) energy = .6 - smooth(0, 4, b)*.35;
  if (ph === 3) energy = .3 + smooth(1, 3, p) * .2;
  // the big background ring steps aside while the poster is on stage
  const ringA = ph === 3 ? 1 - smooth(0, 1.4, p) : ph === 4 ? smooth(1.2, 3.4, b) : 1;

  gl.bindFramebuffer(gl.FRAMEBUFFER, F.scene.ms); gl.viewport(0, 0, w, h);
  gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT);
  gl.useProgram(R.bg.p); let u = R.bg.u;
  gl.uniform2f(u.uAsp, aspect, 1); gl.uniform1f(u.uT, clockT); gl.uniform1f(u.uEnergy, energy); gl.uniform1f(u.uPortal, 0);
  gl.uniform1f(u.uIn, smooth(.8, 3.2, I)); gl.uniform1f(u.uTan, tanH);
  gl.uniform3fv(u.uR, cam.r); gl.uniform3fv(u.uU, cam.u); gl.uniform3fv(u.uF, cam.f); gl.uniform3fv(u.uEye, cam.eye);
  gl.bindVertexArray(R.empty); gl.drawArrays(gl.TRIANGLES, 0, 3);

  gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  useMesh(vp);
  /* environment: fits itself to narrow screens */
  const kx = clamp(innerWidth / innerHeight / 1.65, .46, 1.18), E = R.env;
  const ride = M.chain(M.tr(0, 0, (travel % 4.6) - (f.intro ? 4.6 * smooth(5.6, 6.0, I) * 0 : 0)), M.sc(kx, 1, 1));
  const world = f.intro ? ride : M.chain(M.tr(0, 0, 26 % 4.6), M.sc(kx, 1, 1));
  envPass = true;
  if (envA > .001) {
    const pulse = .5 + .12 * Math.sin(clockT * .8) + (f.all || 0) * .4;
    draw(E.hull, world, [.14, .19, .29], envA, 0, .42);
    draw(E.lights, world, BLUE, envA, pulse * .85, .5);
    const G = M.chain(M.tr(0, .6, -27), M.sc(clamp(kx * 1.15, .6, 1.15)), M.ry(Math.sin(clockT * .07) * .14), M.rz(clockT * .025));
    if (ringA > .001) {
      draw(E.gate, G, STEEL, envA * ringA, 0, .35, 1, 0, 0, .55);
      draw(E.gateL, M.chain(G, M.rz(-clockT * .06)), BLUE, envA * ringA, .75, .4, 1, 0, 0, .35);
    }
    E.debris.forEach((g, i) => draw(g, M.chain(M.tr(0, Math.sin(clockT * .23 + i * 3) * .35, f.intro ? travel % 3 - 3 * smooth(5.4, 6, I) : 0), M.sc(clamp(kx, .55, 1.1), 1, 1), M.rz(Math.sin(clockT * .09 + i * 2) * .035)), STEEL, envA, .015, .3));
  }
  envPass = false;
  if (envA > .001) {
    const asp = innerWidth / innerHeight;
    [[-1, -2.5, .96, 0], [1, -3.5, .97, 1.7], [-1, -8, .76, 3.1], [1, -9, .74, 4.4]].forEach(([side, z, at, ph], i) => {
      if ((asp < .8 || quality < .8) && i > 1) return;
      const x = side * Math.tan(SET.fov / 2) * (SET.dist - z) * asp * at, sw = Math.sin(clockT*.55 + ph)*.035;
      draw(R.hang, M.chain(M.tr(x, 9.2 - (i % 2)*.5, z), M.rz(sw - side*.035), M.ry(Math.sin(clockT*.21 + ph)*.5), M.sc(asp < .8 ? .6 : .92)), i > 1 ? STEEL : SILVER, envA, 0, .2, 1, 0, 0, .8);
    });
  }
  /* intro: a vast gate lights up in the distance and the camera flies through it */
  const gateOn = f.intro && I > 1.9 && I < 6.2;
  let IP = null, ia = 0;
  if (gateOn) {
    const fly = clamp((I - 3.7) / 2.1), z = -15 + fly * fly * fly * 31;
    ia = smooth(1.9, 3.1, I); IP = M.chain(M.tr(0, 0, z), M.sc(clamp(innerWidth / innerHeight, .62, 1.05) * 1.18), M.rz((I - 2) * .12));
    const lit = smooth(2.5, 3.7, I);
    [[R.ringA, SILVER, 0, .06], [R.ringB, BLUE, -.18, .25 + lit * .6], [R.ringC, STEEL, -.38, lit * .06], [R.ringD, BLUE, -.58, .2 + lit * .6], [R.ringE, SILVER, -.8, lit * .05]]
      .forEach(([g, col, dz, glow], i) => draw(g, M.chain(IP, M.tr(0, 0, dz), M.rz((i % 2 ? -1 : 1) * I * (.1 + i * .08))), col, clamp(ia * 1.8 - i * .16), glow, .24, 1, 0, 0, .35));
    R.blocks.forEach((g, i) => draw(g, M.chain(IP, M.rz((i % 2 ? -1 : 1) * I * .22)), [STEEL, BLUE, SILVER, STEEL, SILVER][i], clamp(ia * 1.7 - i * .14), i === 1 ? .5 + lit * .5 : .02, .25, 1, 0, 0, .35));
  }
  /* QR holographic panels: baked metal rig, rear glass plane, running light */
  if (f.frameA > .002) placed.forEach(({ center, half, px, i, a, hot }) => {
    if (a <= .002) return;
    const sway = Math.sin(clockT*.5 + i*2)*.01, A = f.intro ? a : f.frameA;
    const base = M.chain(M.basis(cam.r, cam.u, V.mul(cam.f, -1), center), M.rz(sway));
    const m = half + 6*px, glow = f.frameGlow + hot * .55;
    draw(R.rig.metal, M.chain(base, M.sc(m, m, m)), SILVER, A, glow*.38, .24, 1, 0, .5 + hot * .7, 0);
    draw(R.rig.glow, M.chain(base, M.sc(m, m, m)), BLUE, A, .62 + glow*.6 + .12*Math.sin(clockT*2 + i*2.1), .5, 1, 0, 0, 0);
    draw(R.rig.metal, M.chain(base, M.tr(0, 0, -half*.42), M.rx(Math.sin(clockT*.33 + i)*.07), M.ry(Math.sin(clockT*.4 + i)*.09), M.sc(m*1.065, m*1.065, m*.4)), BLUE, A, .08 + glow*.7, .4, .85, 0, 0, 0);
  });
  /* chain */
  const chainOn = (ph === 2 && c > 1) || (ph === 3 && p < .01);
  if (chainOn) {
    const G = chainMatrix(t);
    const items = CH.map((l, i) => {
      const inA = smooth(1.5 + l.order*1.9, 3.1 + l.order*1.9, c), out = smooth(7.5 + l.order*1.1, 8.9 + l.order*1.1, c);
      return { a: inA * (1 - out), m: M.mul(G, linkMatrix(l, i, c, smooth(1.5 + l.order*1.9, 3.5 + l.order*1.9, c))), glow: (1 - smooth(3 + l.order*2, 4.6 + l.order*2, c))*.12 + out*.18 };
    }).filter(x => x.a > .001);
    // soft contact shadow on the floor
    gl.depthMask(false); gl.disable(gl.DEPTH_TEST);
    for (const x of items) for (const k of [1.18]) {
      const m = x.m, c0 = [m[12], m[13], m[14]];
      draw(R.link, M.chain(M.tr(c0[0], -4.55, c0[2]), M.sc(k, 0, k), M.tr(-c0[0], 0, -c0[2]), M.tr(0, -c0[1], 0), m), SILVER, x.a, 0, 1, 1, .16);
    }
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
    for (const x of items) draw(R.link, x.m, SILVER, x.a, x.glow, .16);
  }
  const PM = portalMatrix();

  gl.depthMask(false); gl.blendFunc(gl.ONE, gl.ONE);
  gl.useProgram(R.fx.p); gl.uniformMatrix4fv(R.fx.u.uVP, false, vp); gl.uniform1f(R.fx.u.uT, clockT);
  if (gateOn) { const near = 1 - smooth(5.0, 5.75, I);
    fx(M.chain(IP, M.tr(0, 0, -1), M.sc(1.5)), 0, smooth(2.7, 3.8, I) * (.35 + .65 * near), smooth(3.0, 4.2, I));
    fx(M.chain(IP, M.sc(2)), 1, ia * near, 1); }
  /* volumetric shafts and floating holograms */
  if (envA > .001) {
    for (const [x, z, tilt, sd] of [[-6.2, -9, -.3, .1], [6.4, -12, .34, .5], [-2.5, -20, .12, .8], [3.4, -19, -.16, .3]])
      if (quality > .75)          // the large soft layers are the first thing a slow GPU drops
      fx(M.chain(M.tr(x * kx, 1.6, z), M.rz(tilt + Math.sin(clockT * .11 + sd * 9) * .04), M.sc(2.6, 7.5, 1)), 3, envA * (.55 + .2 * Math.sin(clockT * .4 + sd * 7)), sd);
    const slim = innerWidth / innerHeight < .8;
    [[-7.4, 2.1, -5, .55, 1.15, .72], [7.5, 1.5, -6, -.55, 1.0, .66], [-6.3, -1.9, -9, .45, .8, .5], [6.1, -2.2, -3.5, -.5, .62, .42], [-4.4, 4.1, -13, .3, 1.25, .55], [4.8, 4.3, -11, -.3, .9, .45]]
      .forEach(([x, y, z, ry, w, h], i) => fx(M.chain(M.tr(x * kx, y + Math.sin(clockT * .5 + i * 1.9) * .18, z), M.ry(ry), M.sc(w * (slim ? .65 : 1), h * (slim ? .65 : 1), 1)), 2, envA * (.5 + (f.all || 0) * .3), i * .137));
  }
  /* ALL: the three panels are joined together by light, behind the flat QR layer */
  if (f.all > .002 && !f.intro) for (let i = 0; i < 3; i++) {
    const a = placed[i].center, b = placed[(i + 1) % 3].center, d = V.sub(b, a), n = V.norm(V.cross(cam.f, d)), mid = V.mul(V.add(a, b), .5);
    fx(M.basis(V.mul(d, .5), V.mul(n, .32), V.mul(cam.f, -1), V.add(mid, V.mul(cam.f, .6))), 4, f.all, 0);
  }
  if (f.intro && I > 1 && I < 3.6) fx(M.chain(M.tr(0, 0, -6), M.sc(.8 + Math.sin(clockT*3)*.03)), 0, smooth(1, 2, I) * (1 - smooth(2.6, 3.6, I)) * .4, .7);
  /* distant light lines */
  gl.useProgram(R.streak.p); { const q = R.streak.u, warp = f.intro ? smooth(3.5, 4.5, I) * (1 - smooth(5.4, 6.4, I)) : 0;
    gl.uniformMatrix4fv(q.uVP, false, vp); gl.uniform1f(q.uT, clockT); gl.uniform1f(q.uTravel, travel);
    gl.uniform1f(q.uA, smooth(.9, 2.4, I) * (.34 + warp * .6)); gl.uniform1f(q.uLen, 1.1 + warp * 6); gl.uniform1i(q.uPoint, 0);
    calls++; gl.bindVertexArray(R.streaks.v); gl.drawArraysInstanced(gl.LINES, 0, 2, mobile ? 90 : 190); }

  /* ambient dust */
  gl.useProgram(R.dust.p); u = R.dust.u;
  const pxScale = h / (2*tanH);
  gl.uniformMatrix4fv(u.uVP, false, vp); gl.uniform1f(u.uT, clockT); gl.uniform1f(u.uPx, pxScale); gl.uniform1f(u.uA, introIn); gl.uniform1i(u.uPoint, 1); gl.uniform1f(u.uTravel, travel);
  gl.uniform4f(u.uPing, ping.p[0], ping.p[1], ping.p[2], clockT - ping.t); calls++; gl.uniform1f(u.uTravel, travel);
  gl.uniform4f(u.uPing, ping.p[0], ping.p[1], ping.p[2], clockT - ping.t); calls++;
  gl.bindVertexArray(R.dustV.v); gl.drawArrays(gl.POINTS, 0, SET.dust);

  /* transformation particles + motion trails */
  if (ph > 0) {
    gl.useProgram(R.part.p); u = R.part.u;
    gl.uniformMatrix4fv(u.uVP, false, vp); gl.uniformMatrix4fv(u.uChainM, false, chainMatrix(t)); gl.uniformMatrix4fv(u.uPortM, false, PM);
    gl.uniform3fv(u.uCC, placed.flatMap(x => x.center)); gl.uniform1fv(u.uCH, placed.map(x => x.half));
    gl.uniform3fv(u.uCR, cam.r); gl.uniform3fv(u.uCU, cam.u);
    gl.uniform1f(u.uT, t); gl.uniform1f(u.uE, e); gl.uniform1f(u.uC, c); gl.uniform1f(u.uP, p); gl.uniform1f(u.uB, b);
    gl.uniform1i(u.uPhase, ph); gl.uniform1f(u.uPx, pxScale);
    const dense = Math.sqrt(26000 / drawCount) * (innerWidth < 600 ? .8 : 1);
    gl.uniform1f(u.uLag, .075); gl.uniform1f(u.uTrail, .3); gl.uniform1i(u.uPoint, 0);
    gl.bindVertexArray(R.trails.v); gl.drawArraysInstanced(gl.LINES, 0, 2, drawCount);
    gl.uniform1f(u.uLag, 0); gl.uniform1f(u.uTrail, Math.min(1.2, .72*dense)); gl.uniform1i(u.uPoint, 1);
    gl.bindVertexArray(R.points.v); gl.drawArrays(gl.POINTS, 0, drawCount);
  }

  /* IEEE-IUA: extruded chrome wordmark in 3D */
  if (hero.a > .002) {
    const depth = 10, k = pxToWorld(depth), r = hero.rect, dx = (r.x - innerWidth/2)*k, dy = (innerHeight/2 - r.y)*k;
    const pos = V.add(cam.eye, V.add(V.mul(cam.f, depth), V.add(V.mul(cam.r, dx), V.mul(cam.u, dy))));
    const hw = r.w / 2 * k * 1.06, hh = hw * 240 / 1024;
    const base = M.chain(M.basis(cam.r, cam.u, V.mul(cam.f, -1), pos), M.ry(Math.sin(clockT * .42) * .13 + user.yaw * .35), M.rx(Math.sin(clockT * .31) * .05 - .02));
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.disable(gl.DEPTH_TEST);
    gl.useProgram(R.word.p); const q = R.word.u; gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, R.wordTex); gl.bindVertexArray(R.empty);
    gl.uniformMatrix4fv(q.uVP, false, vp); gl.uniform1i(q.uTex, 0); gl.uniform1f(q.uT, clockT); gl.uniform1f(q.uA, hero.a);
    const layer = (z, l, sc = 1) => { gl.uniformMatrix4fv(q.uM, false, M.chain(base, M.tr(0, 0, z), M.sc(hw*sc, hh*sc, 1))); gl.uniform1f(q.uLayer, l); calls++; gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); };
    const deep = hw * .085, n = quality < .8 ? 5 : mobile ? 8 : 12;
    layer(-deep * 1.7, -1, 1.04);
    for (let i = n; i >= 1; i--) layer(-deep * i / n, i / n);
    layer(0, 0);
  }

  /* ---------- post processing ---------- */
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, F.scene.ms); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, F.scene.fb);
  gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
  gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(R.empty);
  gl.useProgram(R.blur.p); u = R.blur.u; gl.uniform1i(u.uTex, 0); gl.activeTexture(gl.TEXTURE0);
  const pass = (src, dst, dx, dy, th) => { gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fb); gl.viewport(0, 0, dst.w, dst.h); gl.bindTexture(gl.TEXTURE_2D, src.tex); gl.uniform2f(u.uD, dx, dy); gl.uniform1f(u.uTh, th); gl.drawArrays(gl.TRIANGLES, 0, 3); };
  pass(F.scene, F.b, 1/F.b.w, 0, .52); pass(F.b, F.a, 0, 1/F.a.h, 0);
  pass(F.a, F.d, 1.5/F.d.w, 0, 0); pass(F.d, F.c, 0, 1.5/F.c.h, 0);
  pass(F.c, F.d, 3/F.d.w, 0, 0); pass(F.d, F.c, 0, 3/F.c.h, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h);
  gl.useProgram(R.comp.p); u = R.comp.u;
  [F.scene, F.a, F.c].forEach((tg, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, tg.tex); });
  gl.uniform1i(u.uS, 0); gl.uniform1i(u.uB1, 1); gl.uniform1i(u.uB2, 2);
  const pc = project([0, 0, -1]);
  gl.uniform2f(u.uC, pc[0]/innerWidth, 1 - pc[1]/innerHeight); gl.uniform2f(u.uAsp, aspect, 1);
  gl.uniform1f(u.uT, clockT); gl.uniform1f(u.uDist, 0); gl.uniform1f(u.uRays, (gateOn ? smooth(2.8, 4, I) * (1 - smooth(5, 5.8, I)) * .7 : 0));
  gl.uniform1f(u.uBloom, ph === 0 ? .5 : .9);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.activeTexture(gl.TEXTURE0);
}

/* ============================================================
   13. SOUND SYSTEM  (synthesised with Web Audio, off by default)
   ============================================================ */
const sound = (() => {
  let ac = null, master = null, noise = null, on = false;
  function build() {
    ac = new (window.AudioContext || window.webkitAudioContext)();
    master = ac.createGain(); master.gain.value = 0; master.connect(ac.destination);
    noise = ac.createBuffer(1, ac.sampleRate*2, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random()*2 - 1;
    const lp = ac.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 320; const g = ac.createGain(); g.gain.value = .09; lp.connect(g).connect(master);
    [36.7, 55, 82.5, 110.3, 164.6].forEach((f, i) => { const o = ac.createOscillator(); o.type = i < 2 ? "sine" : "triangle"; o.frequency.value = f; o.detune.value = i*3; o.connect(lp); o.start(); });
    const lfo = ac.createOscillator(), lg = ac.createGain(); lfo.frequency.value = .07; lg.gain.value = 130; lfo.connect(lg).connect(lp.frequency); lfo.start();
  }
  function tone(f, when, dur, vol, type = "sine", to) {
    const o = ac.createOscillator(), g = ac.createGain(), s = ac.currentTime + when;
    o.type = type; o.frequency.setValueAtTime(f, s); if (to) o.frequency.exponentialRampToValueAtTime(to, s + dur);
    g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(vol, s + Math.min(.04, dur/4)); g.gain.exponentialRampToValueAtTime(.0001, s + dur);
    o.connect(g).connect(master); o.start(s); o.stop(s + dur + .05);
  }
  function wash(when, dur, vol, from, to) {
    const n = ac.createBufferSource(), bp = ac.createBiquadFilter(), g = ac.createGain(), s = ac.currentTime + when;
    n.buffer = noise; n.loop = true; bp.type = "bandpass"; bp.Q.value = 1.4;
    bp.frequency.setValueAtTime(from, s); bp.frequency.exponentialRampToValueAtTime(to, s + dur);
    g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(vol, s + dur*.35); g.gain.exponentialRampToValueAtTime(.0001, s + dur);
    n.connect(bp).connect(g).connect(master); n.start(s); n.stop(s + dur + .05);
  }
  return {
    get on() { return on; },
    toggle() {
      try { if (!ac) build(); } catch (e) { return false; }
      on = !on; ac.resume();
      master.gain.setTargetAtTime(on ? .75 : 0, ac.currentTime, .15);
      if (on) { tone(660, 0, .5, .08); tone(990, .09, .6, .06); }
      return on;
    },
    hold(p) { if (ac && on) p ? ac.suspend() : ac.resume(); },
    ui(kind) {
      if (!on || !ac || ac.state !== "running") return;
      if (kind === 2) tone(1320, 0, .14, .022, "sine", 1760);                                  // hover / touch
      else if (kind === 1) { tone(440, 0, .25, .045, "sine", 880); wash(0, .35, .05, 900, 3800); }  // open
      else tone(780, 0, .22, .04, "sine", 390);                                                 // close
    },
    cue(ph) {
      if (!on || !ac) return;
      if (ph === 0) { tone(523, 0, .7, .06); tone(784, .12, .8, .05); }                       // activation
      if (ph === 5) [523, 659, 784].forEach(f => tone(f, 0, 1.5, .035));                        // ALL
      if (ph === 6) { tone(55, 0, 2.2, .14, "sine", 110); wash(.2, 1.6, .07, 160, 900); }       // gate awakening
      if (ph === 7) { wash(0, 2.1, .2, 180, 3600); tone(70, 0, 2, .12, "sine", 42); }           // flight through
      if (ph === 1) { wash(.6, 3.4, .2, 5200, 380); tone(180, 0, 1.2, .07, "sine", 720); }    // disintegration
      if (ph === 2) for (let i = 0; i < 11; i++) { const w = 1.8 + i*.31, f = 640 + (i*197 % 520);  // chain
        tone(f, w, .32, .045, "triangle"); tone(f*2.76, w, .18, .022); tone(f*5.4, w, .08, .012); }
      if (ph === 3) { tone(48, 0, 7, .16, "sine", 150); wash(4.8, 3.2, .13, 250, 2600); tone(220, 5.4, 2.8, .045, "sawtooth", 227); } // portal
      if (ph === 4) [392, 494, 587, 784, 988].forEach((f, i) => tone(f, .5 + i*.45, .9, .05));  // reconstruction
    }
  };
})();

/* ============================================================
   12. USER INTERACTIONS
   ============================================================ */
const ping = { p: [0, 0, -50], t: -99 };
function interact(cd) {
  const k = pxToWorld(SET.dist - cd.z);
  ping.p = [(cd.rect.x - innerWidth/2)*k, (innerHeight/2 - cd.rect.y)*k, cd.z]; ping.t = clockT; sound.ui(2);
}
const ICON = {
  pause: '<svg viewBox="0 0 24 24"><path d="M8 5v14M16 5v14"/></svg>', play: '<svg viewBox="0 0 24 24"><path d="M8 5l11 7-11 7z"/></svg>',
  mute: '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4zM17 9l5 6M22 9l-5 6"/></svg>', vol: '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4zM16 9a4 4 0 010 6M18.5 6.5a8 8 0 010 11"/></svg>'
};
function syncButtons() {
  const set = (id, html, pressed) => { const b = $(id); if (html) b.innerHTML = html; b.setAttribute("aria-pressed", pressed); };
  set("#bPause", state.paused ? ICON.play : ICON.pause, state.paused);
  set("#bSound", sound.on ? ICON.vol : ICON.mute, sound.on);
  set("#bStatic", null, state.static);
}
function togglePause() { if (state.static) return setStatic(false); state.paused = !state.paused; sound.hold(state.paused); syncButtons(); }
function toggleSound() { sound.toggle(); syncButtons(); }
function setStatic(v) {
  if (!v && (!glOK || !allValid)) return;
  state.static = v; document.body.classList.toggle("static", v);
  if (v) { state.poster = posterFX.END; posterFX.hide(); state.intro = SET.intro; state.t = 0; state.paused = false; state.jump = -1; document.body.classList.remove("intro"); $("#veil").style.opacity = .22; drawStatic(); }
  else { $("#veil").style.opacity = 0; cards.forEach(c => c.face.style.boxShadow = ""); }
  needsFrame = true; syncButtons(); status();
}
const root = document.documentElement;
const reqFS = root.requestFullscreen || root.webkitRequestFullscreen;
function toggleFull() {
  const cur = document.fullscreenElement || document.webkitFullscreenElement;
  if (cur) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
  else if (reqFS) { const r = reqFS.call(root); if (r && r.catch) r.catch(() => {}); }
}
if (!reqFS) $("#bFull").style.display = "none";
$("#bPause").onclick = togglePause; $("#bSound").onclick = toggleSound; $("#bFull").onclick = toggleFull;
$("#bQR").onclick = returnToQR; $("#bStatic").onclick = () => setStatic(!state.static);
addEventListener("keydown", e => {
  if (e.key === "Escape" && focusOpen) return closeFocus();
  if (viewOpen) { if (e.key === "Escape") closeView(); return; }
  if (focusOpen || e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.toLowerCase();
  if (k === " " && e.target.tagName !== "BUTTON") { e.preventDefault(); togglePause(); }
  else if (k === "m" || k === "s") toggleSound();
  else if (k === "f") toggleFull();
  else if (k === "r") returnToQR();
  else if (k === "q") setStatic(!state.static);
  else if (k.startsWith("arrow")) { e.preventDefault(); user.idle = 0;
    user.tyaw = clamp(user.tyaw + (k === "arrowleft" ? -.08 : k === "arrowright" ? .08 : 0), -.38, .38);
    user.tpitch = clamp(user.tpitch + (k === "arrowup" ? .05 : k === "arrowdown" ? -.05 : 0), -.22, .22); }
});
canvas.addEventListener("pointerdown", e => { if (state.intro < SET.intro && !state.static) state.skip = true;
  const k = pxToWorld(SET.dist); ping.p = [(e.clientX - innerWidth/2)*k, (innerHeight/2 - e.clientY)*k, 0]; ping.t = clockT;
  user.drag = [e.clientX, e.clientY, user.tyaw, user.tpitch]; canvas.setPointerCapture(e.pointerId); });
addEventListener("pointermove", e => {
  if (user.drag) { user.idle = 0;
    user.tyaw = clamp(user.drag[2] - (e.clientX - user.drag[0]) / innerWidth * 1.1, -.38, .38);
    user.tpitch = clamp(user.drag[3] + (e.clientY - user.drag[1]) / innerHeight * .6, -.22, .22);
  } else if (e.pointerType === "mouse") { user.tpx = e.clientX / innerWidth * 2 - 1; user.tpy = e.clientY / innerHeight * 2 - 1; }
});
for (const n of ["pointerup", "pointercancel"]) addEventListener(n, () => user.drag = null);

/* ============================================================
   15. PERFORMANCE MANAGEMENT
   ============================================================ */
const perf = { acc: 0, n: 0, level: 0 };
function adapt(raw) {
  if (perf.off || state.intro < SET.intro || raw > .5) return;
  perf.acc += raw; perf.n++;
  if (perf.acc < 2.5) return;
  const fps = perf.n / perf.acc; perf.acc = perf.n = 0;
  if (fps < 38 && perf.level < 3) { perf.level++; quality = [1, .85, .7, .56][perf.level]; drawCount = Math.round(SET.particles * [1, .75, .55, .4][perf.level]); perf.dirty = true; }
  else if (fps < 8 && perf.level === 3) { if (++perf.bad >= 3) setStatic(true); }
  else perf.bad = 0;
}
perf.bad = 0;
canvas.addEventListener("webglcontextlost", e => { e.preventDefault(); glOK = false; document.body.classList.add("nogl"); setStatic(true); });
canvas.addEventListener("webglcontextrestored", () => { try { initGL(); document.body.classList.remove("nogl"); setStatic(false); } catch (err) { console.warn(err); } });

/* ============================================================
   16. MAIN RENDER LOOP
   ============================================================ */
function status(f) {
  const bar = $("#bar span");
  if (state.static) { $("#phase").textContent = "STATIC"; bar.style.transform = "scaleX(1)"; $("#count").textContent = ""; return; }
  if (!f) return;
  const bounds = [[0, T_EXP], [T_EXP, T_CHN], [T_CHN, T_POR], [T_POR, T_REB], [T_REB, LOOP]][f.ph];
  const k = f.intro ? state.intro / SET.intro : (f.t - bounds[0]) / (bounds[1] - bounds[0]);
  $("#phase").textContent = state.paused ? "PAUSED" : f.intro ? "INITIATING" : isAll(f) ? "ALL  3 / 3" : NAMES[f.ph];
  bar.style.transform = `scaleX(${f.ph === 0 && !f.intro ? clamp(1 - f.t / SET.hold) || (isAll(f) ? 1 : 0) : k})`;
  $("#count").textContent = f.ph === 0 && !f.intro && !isAll(f) ? Math.ceil(SET.hold - f.t) + "s" : "";
}
let last = 0;
let viewOpen = false;
function loop(now) {
  requestAnimationFrame(loop);
  if (viewOpen) { last = now; return; }
  const raw = last ? (now - last) / 1000 : .016; last = now;
  if (state.static) {
    if (needsFrame && glOK) { needsFrame = false; drawStatic(); lookAt([0, 0, SET.dist], [0, 0, 0]); const f = frameInfo(); render(f, updateStaticPlaced()); }
    return;
  }
  const dt = Math.min(raw, .1);
  advance(dt);
  if (state.poster < posterFX.END) { posterFX.draw(state.poster, clockT); if (state.poster < posterFX.B) return; }
  user.idle += dt;
  if (!user.drag && user.idle > 3) { user.tyaw *= 1 - dt*.8; user.tpitch *= 1 - dt*.8; }
  const ease = 1 - Math.exp(-dt*5);
  user.yaw += (user.tyaw - user.yaw)*ease; user.pitch += (user.tpitch - user.pitch)*ease;
  user.px += (user.tpx - user.px)*ease*.5; user.py += (user.tpy - user.py)*ease*.5;
  const f = frameInfo();
  updateCamera(f.t, state.intro, f.ph === 0);
  const placed = updateCards(f);
  placeHero(f);
  placeTeasers(f.intro ? smooth(6.6, 7.5, state.intro) : f.ph === 0 ? 1 : f.ph === 1 ? 1 - smooth(0, 1.4, f.e) : f.ph === 4 ? smooth(2.8, 4.1, f.b) : 0);
  if (perf.dirty) { perf.dirty = false; resizeGL(); }       // resizing clears the canvas, so always redraw in the same frame
  render(f, placed);
  if (state.poster >= posterFX.END) {                       // after the chain, the poster returns in the middle of the scene
    if (!f.intro && f.ph === 3) posterFX.scene(f.p, clockT, state.jump >= 0 ? Math.min(1, Math.abs(1 - state.jump)) : 1);
    else posterFX.hide();
  }
  const intro = state.intro;
  $("#veil").style.opacity = state.jump >= 0 ? 1 - Math.abs(1 - state.jump) : 0;
  if (state.jump >= 0) cards.forEach(c => c.el.style.opacity = Math.min(+c.el.style.opacity, Math.abs(1 - state.jump)));
  document.body.classList.toggle("intro", intro < 6.4);
  if (!f.intro && state.poster >= posterFX.END) state.skip = false;
  status(f);
  adapt(raw);
}
function updateStaticPlaced() {
  return cards.map((cd, i) => { const depth = SET.dist - cd.z, k = pxToWorld(depth);
    return { center: baseWorld(cd.rect.x, cd.rect.y, cd.z), half: cd.rect.s/2*k, px: k, i, a: 1, hot: 0 }; });
}

/* ---------- boot ---------- */
if (!allValid) {
  const a = $("#alert"); a.style.display = "block";
  a.textContent = "Configuration error — " + codes.filter(c => c.error).map(c => `${c.id} (${c.title}): ${c.error}`).join("; ") + ". Fix QR_CONFIG; the cinematic experience will not start until all three links are valid.";
}
try { initGL(); } catch (err) { console.warn("3D disabled:", err.message); glOK = false; document.body.classList.add("nogl"); }
cam.proj = M.persp(SET.fov, innerWidth / innerHeight, .1, 100); lookAt([0, 0, SET.dist], [0, 0, 0]);
computeLayout(); syncButtons();
addEventListener("resize", () => { resize(); if (state.static) drawStatic(); });
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
if (!glOK || !allValid || reduced) setStatic(true);
if (!glOK) {   // without 3D every control stays present, and the ones that cannot work say so
  for (const id of ["#bPause", "#bQR", "#bStatic"]) { $(id).disabled = true; $(id).style.opacity = .35; $(id).title = "Requires WebGL 2"; }
}
requestAnimationFrame(loop);

/* inspection hook (used for testing) */
/* opening controls and the poster viewer */
$("#open").addEventListener("pointerdown", e => { e.preventDefault(); state.skip = true; });
function replayOpening() { if (state.static) return; Object.assign(state, { poster: 0, intro: 0, t: 0, jump: -1, paused: false, skip: false }); document.body.classList.add("intro"); syncButtons(); }
function closeView() { viewOpen = false; $("#pview").hidden = true; sound.hold(state.paused); $("#tPoster").focus(); }
$("#tReplay").onclick = replayOpening;
$("#tPoster").onclick = () => { viewOpen = true; $("#pview").hidden = false; sound.hold(true); $("#pview button").focus(); };
$("#pview button").onclick = closeView;
addEventListener("resize", () => posterFX.resize());
/* ---------- dock: social links with icons, and the speakers rail filled by platform.js ---------- */
const SOCIAL_ICON = {
  facebook: '<path fill="currentColor" stroke="none" d="M13.5 21v-7.5h2.6l.4-3h-3V8.6c0-.9.3-1.5 1.6-1.5h1.6V4.4c-.3 0-1.2-.2-2.3-.2-2.3 0-3.9 1.4-3.9 4v2.3H7.9v3h2.6V21z"/>',
  whatsapp: '<path d="M3.6 20.4l1.2-4.2A8.5 8.5 0 1 1 8 19.5z"/><path fill="currentColor" stroke="none" d="M9.2 8.2c-.4.6-.4 1.6.4 2.9 1 1.7 2.4 2.7 3.9 3.2.9.3 1.7-.2 2-1l-1.6-.9-.7.7c-.8-.3-1.7-1.2-2.1-2l.7-.7-.9-1.6c-.5-.2-1.3 0-1.7.4z"/>',
  instagram: '<rect x="3.5" y="3.5" width="17" height="17" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.2" cy="6.8" r="1" fill="currentColor" stroke="none"/>',
  linkedin: '<path fill="currentColor" stroke="none" d="M4 9.5h3.3V20H4zM5.65 4.2a1.9 1.9 0 1 1 0 3.8 1.9 1.9 0 0 1 0-3.8zM9.8 9.5H13v1.5c.5-.9 1.7-1.7 3.4-1.7 3.2 0 3.9 2.1 3.9 4.9V20H17v-5.2c0-1.3 0-2.9-1.8-2.9s-2 1.4-2 2.8V20H9.8z"/>',
  x: '<path d="M4.5 4.5l15 15M19.5 4.5l-15 15"/>',
  website: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.6 2.4 3.6 5.2 3.6 8.5s-1 6.1-3.6 8.5c-2.6-2.4-3.6-5.2-3.6-8.5s1-6.1 3.6-8.5z"/>',
  email: '<rect x="3.5" y="5.5" width="17" height="13" rx="2.5"/><path d="M4 7.5l8 6 8-6"/>'
};
const dock = document.createElement("div"); dock.id = "dock";
const rail = document.createElement("div"); rail.id = "rail"; rail.hidden = true;
const social = document.createElement("nav"); social.id = "social"; social.setAttribute("aria-label", "Social links");
dock.append(rail, social); document.body.append(dock);
const kindOf = u => /facebook\./i.test(u) ? "facebook" : /whatsapp\./i.test(u) ? "whatsapp" : /instagram\./i.test(u) ? "instagram" : /linkedin\./i.test(u) ? "linkedin" : /(^|\.)(x|twitter)\.com/i.test(u) ? "x" : "website";
function renderSocial(extra) {
  social.textContent = "";
  const list = codes.filter(c => !c.error).map(c => ({ k: kindOf(c.url), label: c.title, url: c.url })), have = new Set(list.map(l => l.k));
  for (const l of extra || []) if (l && /^(https?:\/\/|mailto:)/i.test(l.url) && (l.k === "email" || !have.has(l.k))) { list.push(l); have.add(l.k); }
  for (const l of list) {
    const a = document.createElement("a");
    a.className = "soc soc-" + l.k; a.href = l.url; a.title = a.ariaLabel = String(l.label || l.k).slice(0, 40);
    if (l.k !== "email") { a.target = "_blank"; a.rel = "noopener noreferrer"; }
    a.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + (SOCIAL_ICON[l.k] || SOCIAL_ICON.website) + "</svg><small></small>";
    a.querySelector("small").textContent = String(l.label || l.k).slice(0, 14);
    social.append(a);
  }
}
renderSocial([]);
function dockMeasure() {
  const short = innerHeight <= 520, on = !BACKDROP && !short && (!rail.hidden || social.childElementCount > 0);
  dockH = on ? Math.ceil(dock.offsetHeight) + 52 : 0;
}
/* bridge for the event platform panel (platform.js) */
window.IUAApp = {
  hold(on) { viewOpen = on; sound.hold(on || state.paused); },
  get busy() { return viewOpen || focusOpen; },
  social(extra) { renderSocial(extra); resize(); },
  dockChanged() { resize(); },
  skipOpening() { state.poster = posterFX.END; posterFX.hide(); state.intro = SET.intro; }
};
window.__IUA = { get busy() { return viewOpen; },  state, codes, hero, get calls() { return calls; }, T: { T_EXP, T_CHN, T_POR, T_REB, LOOP, intro: SET.intro }, seek(t) { state.poster = posterFX.END; posterFX.hide(); state.intro = SET.intro; state.t = t; clockT = t; }, get gl() { return glOK; }, perf };
})();

