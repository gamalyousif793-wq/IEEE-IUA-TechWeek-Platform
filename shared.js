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
