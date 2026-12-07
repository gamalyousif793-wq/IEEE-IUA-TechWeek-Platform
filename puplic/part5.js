
/* Rendering shared by the visitor page (inlined at build time) and the admin dashboard, so previews match what is published. */
const IUAShared = (() => {
  "use strict";
  /* element builder: user text only ever goes in as text nodes */
  function h(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else if (k === "class") e.className = v;
      else if (k in e && typeof v !== "string") e[k] = v;
      else e.setAttribute(k, v === true ? "" : v);
    }
    for (const c of kids.flat(Infinity)) if (c !== null && c !== undefined && c !== false) e.append(c);
    return e;
  }
  const safeUrl = u => /^https?:\/\//i.test(u || "") ? u : null;
  const link = (url, text, cls) => safeUrl(url) ? h("a", { href: url, class: cls, target: "_blank", rel: "noopener noreferrer" }, text) : null;

  function countdown(box, cd, skew = 0) {
    box.textContent = "";
    if (!cd || cd.enabled === false || !cd.target) return () => {};
    const title = h("h3", {}, cd.title || ""), text = h("p", {}, cd.text || "");
    const row = h("div", { class: "cd cd-" + (cd.style || "boxes"), role: "timer" });
    const cells = ["Days", "Hours", "Minutes", "Seconds"].map(n => { const b = h("b", {}, "--"); row.append(h("div", {}, b, h("small", {}, n))); return b; });
    box.append(title, row, text);
    let timer = 0;
    const tick = () => {
      const left = Math.max(0, Math.ceil((cd.target - (Date.now() + skew)) / 1000));
      if (!left) {
        clearInterval(timer);
        box.textContent = "";
        if (cd.after !== "hide") box.append(h("div", { class: "cd-done", role: "status" }, cd.started_message || "Event Started"));
        return;
      }
      [Math.floor(left / 86400), Math.floor(left / 3600) % 24, Math.floor(left / 60) % 60, left % 60]
        .forEach((v, i) => { const s = String(v).padStart(2, "0"); if (cells[i].textContent !== s) cells[i].textContent = s; });
    };
    timer = setInterval(tick, 1000); tick();
    return () => clearInterval(timer);
  }

  function photo(s, media, cls) {
    const m = media && media[s.photo];
    if (!m) return h("div", { class: cls + " empty", style: `aspect-ratio:${s.ratio || "4/5"}` }, (s.name || "?").slice(0, 1));
    const img = h("img", { src: m.url, alt: s.name || "", loading: "lazy", class: cls });
    img.style.cssText = `aspect-ratio:${s.ratio || "4/5"};object-fit:${s.fit || "cover"};object-position:${s.focus_x ?? 50}% ${s.focus_y ?? 50}%`;
    return img;
  }
  const speakerCard = (s, media, open) => h("button", { type: "button", class: "spk", onclick: () => open && open(s) },
    photo(s, media, "spk-img"), h("strong", {}, s.name || ""), s.role && h("span", {}, s.role), s.specialty && h("em", {}, s.specialty),
    s.bio && h("p", {}, s.bio.length > 140 ? s.bio.slice(0, 137) + "…" : s.bio), s.talk_title && h("span", { class: "talk" }, s.talk_title));

  const THEME_VARS = { primary: "--primary-color", secondary: "--secondary-color", accent: "--accent-color", background: "--background-color",
    surface: "--surface-color", text: "--text-color", text2: "--text2-color", border: "--border-color", button: "--button-color",
    button_hover: "--button-hover-color", link: "--link-color", glow: "--glow-color", grad_from: "--grad-from", grad_to: "--grad-to", overlay: "--overlay-color" };
  const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  const lum = hex => rgb(hex).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }).reduce((a, v, i) => a + v * [.2126, .7152, .0722][i], 0);
  const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
  const hue = hex => { const [r, g, b] = rgb(hex).map(v => v / 255), M = Math.max(r, g, b), d = M - Math.min(r, g, b);
    if (!d) return 0; return ((M === r ? (g - b) / d + 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60) % 360; };
  /* pairs that must stay readable; the visitor page falls back to safe text colours when they do not */
  const checks = t => [["النص الأساسي على السطح", t.text, t.surface, 4.5], ["النص الثانوي على السطح", t.text2, t.surface, 3],
    ["النص على الزر", t.text, t.button, 3], ["الروابط على السطح", t.link, t.surface, 3]].map(([n, a, b, min]) => ({ name: n, ratio: contrast(a, b), min, ok: contrast(a, b) >= min }));
  function applyTheme(t, root = document.documentElement) {
    for (const [k, v] of Object.entries(THEME_VARS)) if (/^#[0-9a-f]{6}$/i.test(t[k] || "")) root.style.setProperty(v, t[k]);
    const best = bg => contrast("#FFFFFF", bg) >= contrast("#000000", bg) ? "#FFFFFF" : "#000000";
    if (contrast(t.text, t.surface) < 4.5) root.style.setProperty("--text-color", best(t.surface));
    if (contrast(t.text2, t.surface) < 3) root.style.setProperty("--text2-color", best(t.surface));
    root.style.setProperty("--button-text", contrast(t.text, t.button) >= 3 ? t.text : best(t.button));
    if (contrast(t.link, t.surface) < 3) root.style.setProperty("--link-color", best(t.surface));
  }
  return { h, link, safeUrl, countdown, photo, speakerCard, applyTheme, checks, rgb, hue, contrast, THEME_VARS };
})();

/* ===== EVENT PLATFORM: published content from the server, shown in a panel over the experience.
   On static hosting (no server) none of this appears and the experience is unchanged. ===== */
(() => {
"use strict";
if (!/^https?:$/.test(location.protocol)) return;
const { h, link, countdown, speakerCard, photo, applyTheme, contrast, hue } = IUAShared;
const params = new URLSearchParams(location.search), preview = params.has("preview");
if (params.has("backdrop")) return;
const LIVE = { background: "--black", surface: "--navy", primary: "--blue", accent: "--cyan", text2: "--silver" };
const DEF = { background: "#030711", surface: "#071426", primary: "#087BFF", accent: "#00CFFF", text2: "#C9D8EA" };
let site = null, stops = [], opener = null;

function theme(t) {
  applyTheme(t);
  const dark = contrast("#FFFFFF", t.background) >= 7;
  for (const [k, v] of Object.entries(LIVE)) {
    const keep = (k === "background" && !dark) || (k === "surface" && contrast("#FFFFFF", t.surface) < 4.5) || (k === "text2" && contrast(t.text2, dark ? t.background : DEF.background) < 3);
    document.documentElement.style.setProperty(v, keep ? DEF[k] : t[k]);
  }
  const turn = Math.round(hue(t.primary) - hue(DEF.primary));
  document.querySelector("#gl").style.filter = turn ? `hue-rotate(${turn}deg)` : "";   // the 3D scene only: never QR codes or images
}

/* ---------- anonymous statistics ---------- */
const store = (s, k, v) => { try { if (v !== undefined) s.setItem(k, v); return s.getItem(k); } catch (e) { return null; } };
const rid = () => [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, "0")).join("");
const refused = () => navigator.doNotTrack === "1" || navigator.globalPrivacyControl === true || store(window.localStorage || {}, "iua-nostats") === "1";
let ids = null;
function track(kind, page) {
  if (preview || refused()) return;
  if (!ids) { const v = store(localStorage, "iua-v") || rid(), s = store(sessionStorage, "iua-s") || rid(); store(localStorage, "iua-v", v); store(sessionStorage, "iua-s", s); ids = { visitor: v, session: s }; }
  fetch("/api/track", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...ids, kind, page, referrer: document.referrer }), keepalive: true }).catch(() => {});
}

/* ---------- panel ---------- */
const root = h("div", { id: "ev", hidden: true, role: "dialog", "aria-modal": "true", "aria-label": "Event information" });
const detail = h("div", { id: "spkd", hidden: true, role: "dialog", "aria-modal": "true", "aria-label": "Speaker details" });
const chip = h("button", { id: "chip", type: "button", hidden: true, onclick: () => open() });
const info = h("button", { id: "bInfo", type: "button", title: "Event information (I)", "aria-label": "Event information", onclick: () => open() });
info.innerHTML = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/></svg><span>التفاصيل</span>';

function open() {
  if (!site) return;
  opener = document.activeElement; root.hidden = false; IUAApp.hold(true);
  root.querySelector("button").focus(); track("view", "event");
}
function close() { root.hidden = true; detail.hidden = true; IUAApp.hold(false); if (opener && opener.focus) opener.focus(); }
function fillDock() {
  const rail = document.querySelector("#rail"); if (!rail) return;
  const list = site.speakers || [], on = list.length && (!site.site || site.site.show_speakers !== false);
  rail.textContent = "";
  if (on) list.forEach(x => rail.append(h("button", { type: "button", class: "rc", onclick: () => showSpeaker(x), "aria-label": x.name || "Speaker" },
    photo(x, site.media, "spk-img"), h("div", { class: "tx" }, h("strong", {}, x.name || ""), x.role && h("span", {}, x.role), x.talk_title && h("em", {}, x.talk_title)))));
  rail.hidden = !on;
  const e = site.event || {}, extra = [];
  for (const k of ["linkedin", "x", "website"]) if (e[k]) extra.push({ k, label: k.toUpperCase(), url: e[k] });
  if (e.email) extra.push({ k: "email", label: "EMAIL", url: "mailto:" + e.email });
  IUAApp.social(extra);
}
function showSpeaker(s) {
  const back = document.activeElement, outside = root.hidden;
  if (outside) IUAApp.hold(true);
  const shut = () => { detail.hidden = true; if (outside) IUAApp.hold(false); if (back && back.focus) back.focus(); };
  detail.shut = shut; track("section", "speakers");
  const links = ["linkedin", "facebook", "instagram", "x", "website"].map(k => link(s[k], k.toUpperCase()));
  detail.textContent = ""; detail.onclick = e => { if (e.target === detail) shut(); };
  detail.append(h("div", {}, photo(s, site.media, "spk-img"), h("strong", {}, s.name), h("span", {}, [s.role, s.organization].filter(Boolean).join(" · ")), s.specialty && h("span", {}, s.specialty), s.bio && h("p", {}, s.bio),
    s.talk_title && h("strong", {}, s.talk_title), (s.talk_date || s.talk_time) && h("span", {}, [s.talk_date, s.talk_time].filter(Boolean).join(" · ")), s.talk_description && h("p", {}, s.talk_description),
    h("div", { style: "display:flex;gap:14px;justify-content:center;flex-wrap:wrap" }, links), h("div", {}, h("button", { type: "button", class: "btn", onclick: shut }, "CLOSE"))));
  detail.hidden = false; detail.querySelector("button").focus();
}

function build() {
  stops.forEach(f => f()); stops = [];
  const { site: s, event: e, countdown: cd, location: loc, speakers, media } = site, skew = site.now - Date.now();
  const img = (id, cls, alt) => media[id] && h("img", { src: media[id].url, class: cls, alt, loading: "lazy" });
  let status = null;
  if (e) { const now = site.now; status = e.status !== "auto" ? e.status : !e.startsAt ? null : now < e.startsAt ? "upcoming" : now <= e.endsAt ? "live" : "completed"; }
  const head = h("header", {}, e && img(e.logo, "logo", "logo"), h("h1", {}, s.headline || (e && e.name) || ""), status && h("span", { class: "tag" }, status),
    e && e.organizer && h("span", {}, e.organizer), e && e.date && h("span", {}, [e.date, [e.start, e.end].filter(Boolean).join(" – "), e.timezone].filter(Boolean).join("  ·  ")),
    s.welcome && h("p", {}, s.welcome), e && img(e.cover, "cover", e.name || "cover"), e && e.description && h("p", {}, e.description),
    s.button_label && link(s.button_url, s.button_label, "btn"), e && link(e.register_url, "REGISTER", "btn"));
  const parts = {
    countdown: () => { if (!cd || cd.enabled === false) return null; const box = h("div", { class: "cdbox" }); stops.push(countdown(box, cd, skew)); return box; },
    about: () => s.about && [h("h2", {}, s.about_title || "About"), h("p", { style: "text-align:center" }, s.about)],
    speakers: () => speakers.length && [h("h2", {}, "Speakers"), h("div", { class: "spks" }, speakers.map(x => speakerCard(x, media, showSpeaker)))],
    location: () => {
      if (!loc) return null;
      const has = loc.lat !== "" && loc.lng !== "" && loc.lat != null && loc.lng != null;
      return [h("h2", {}, "Location"), h("div", { style: "text-align:center" }, img(loc.image, "cover", loc.venue || "venue"),
        h("p", {}, [loc.venue, loc.building, loc.university, loc.city, loc.address].filter(Boolean).join("\n")), loc.description && h("p", {}, loc.description),
        h("div", { class: "links" }, link(loc.maps_url, "OPEN IN GOOGLE MAPS", "btn"), link(loc.directions_url, "GET DIRECTIONS", "btn")),
        loc.show_map && has && h("iframe", { title: "Map", loading: "lazy", referrerpolicy: "no-referrer-when-downgrade", src: `https://www.openstreetmap.org/export/embed.html?bbox=${loc.lng - .006},${loc.lat - .004},${+loc.lng + .006},${+loc.lat + .004}&layer=mapnik&marker=${loc.lat},${loc.lng}` }))];
    },
    links: () => { if (!e) return null; const l = ["facebook", "instagram", "whatsapp", "linkedin", "x", "website"].map(k => link(e[k], k.toUpperCase(), "btn"));
      if (e.email) l.push(h("a", { href: "mailto:" + e.email, class: "btn" }, "EMAIL")); return l.some(Boolean) && [h("h2", {}, "Connect"), h("div", { class: "links" }, l)]; }
  };
  const flag = { countdown: "show_countdown", about: "show_about", speakers: "show_speakers", location: "show_location", links: "show_links" };
  const sections = (s.order || Object.keys(parts)).map(k => { if (s[flag[k]] === false) return null; const body = parts[k](); return body ? h("section", { "data-page": k }, body) : null; });
  const stats = h("button", { type: "button", onclick: () => { const off = refused(); store(localStorage, "iua-nostats", off ? "0" : "1"); stats.textContent = label(); } });
  const label = () => refused() ? "Anonymous statistics are off — turn on" : "Don't count my visit";
  stats.textContent = label();
  const sheet = h("div", { class: "sheet" }, h("div", { class: "bar" }, h("button", { type: "button", class: "btn", onclick: close }, "CLOSE ✕")), head, sections,
    h("footer", {}, h("span", {}, "Privacy: this site counts visits with a random anonymous ID. No IP addresses are stored and no fingerprinting is used."), stats,
      !preview && h("a", { class: "adm", href: "/admin/" }, "ADMIN")));
  if (media[s.background]) sheet.style.backgroundImage = `linear-gradient(rgba(3,7,17,.86),rgba(3,7,17,.94)),url("${media[s.background].url}")`;
  root.textContent = ""; root.append(sheet);
  if ("IntersectionObserver" in window) { const seen = new IntersectionObserver(es => es.forEach(x => { if (x.isIntersecting && !root.hidden) { track("section", x.target.dataset.page); seen.unobserve(x.target); } }), { threshold: .4 });
    sheet.querySelectorAll("section").forEach(x => seen.observe(x)); }
  /* the countdown also gets a small chip over the experience on wide screens */
  chip.hidden = !(cd && cd.enabled !== false && cd.target && s.show_countdown !== false);
  if (!chip.hidden) { const tick = () => { const left = Math.ceil((cd.target - Date.now() - skew) / 1000);
      chip.textContent = left > 0 ? `${cd.title ? cd.title + "\n" : ""}${Math.floor(left / 86400)}D ${String(Math.floor(left / 3600) % 24).padStart(2, "0")}:${String(Math.floor(left / 60) % 60).padStart(2, "0")}:${String(left % 60).padStart(2, "0")}` : cd.after === "hide" ? "" : cd.started_message || "Event Started";
      chip.hidden = !chip.textContent; };
    tick(); const t = setInterval(tick, 1000); stops.push(() => clearInterval(t)); }
  fillDock();
}

let version;
async function load() {
  const r = await fetch(preview ? "/api/admin/preview" : "/api/public/site", { cache: "no-store" });
  if (!r.ok || !(r.headers.get("content-type") || "").includes("json")) throw new Error(r.status);
  const data = await r.json();
  if (!data.published) { version = 0; site = { published: false, now: Date.now(), site: { headline: "IEEE IUA TECH WEEK", welcome: "Event details will appear here once published.", show_countdown: false }, speakers: [], media: {} }; build(); return; }
  if (!preview && version === data.version) return;
  version = data.version; site = data; theme(data.theme); build();
  document.title = data.site.title || document.title;
  const sub = document.querySelector("#hero .d"); if (sub && data.site.subtitle) sub.textContent = data.site.subtitle;
  const cover = data.event && data.media[data.event.cover]; if (cover) posterFX.setImage(cover.url);
}

(async () => {
  try { await load(); } catch (e) { return; }                    // no platform server: leave the experience as it is
  document.body.append(root, detail); document.querySelector("#dock").prepend(chip); document.querySelector("#panel").append(info); document.body.classList.add("hasinfo");
  document.addEventListener("keydown", e => {
    if (root.hidden) { if (!detail.hidden) { e.stopPropagation(); if (e.key === "Escape") detail.shut(); return; } if (e.key.toLowerCase() === "i" && !IUAApp.busy) open(); return; }
    e.stopPropagation(); if (e.key !== "Escape") return;
    if (!detail.hidden) detail.hidden = true; else close();
  });
  if (preview) { IUAApp.skipOpening(); if (params.has("panel")) open(); }
  addEventListener("message", e => { if (preview && e.origin === location.origin && e.data && e.data.type === "iua-theme") theme(e.data.theme); });
  track("view", "home");
  setInterval(() => { if (document.visibilityState === "visible") { track("ping", "home"); load().catch(() => {}); } }, 20000);   // publications appear without reloading
})();
})();

