/* TECH WEEK Control Center. Every control here calls the server; permissions are enforced there. */
(() => {
"use strict";
const { h, countdown, speakerCard, photo, checks, rgb } = IUAShared;
const $ = s => document.querySelector(s);
let csrf = "", S = null, dirty = false, cleanup = [];

/* ---------------------------------------------------------------- server */
async function api(method, path, body, raw) {
  const opt = { method, headers: {}, credentials: "same-origin" };
  if (method !== "GET") opt.headers["X-CSRF-Token"] = csrf;
  if (raw) opt.body = raw;
  else if (body !== undefined) { opt.headers["Content-Type"] = "application/json"; opt.body = JSON.stringify(body); }
  let r;
  try { r = await fetch("/api/admin/" + path, opt); } catch (e) { throw new Error("تعذر الاتصال بالخادم"); }
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && path !== "login") { showLogin("انتهت الجلسة. سجّل الدخول من جديد."); throw new Error("انتهت الجلسة"); }
  if (!r.ok) throw Object.assign(new Error(j.error || "خطأ " + r.status), { status: r.status });
  return j;
}
function toast(msg, bad) { const d = h("div", { class: bad ? "bad" : "" }, msg); $("#toast").append(d); setTimeout(() => d.remove(), bad ? 7000 : 3200); }
/* wraps an action: disables the button while it runs and reports failures */
const act = (fn, done) => async ev => {
  const b = ev && ev.currentTarget && ev.currentTarget.tagName === "BUTTON" ? ev.currentTarget : ev && ev.submitter;
  if (b) b.disabled = true;
  try { await fn(ev); if (done) toast(done); } catch (e) { toast(e.message, true); }
  if (b) b.disabled = false;
};
const refresh = async () => { S = await api("GET", "state"); header(); };
const when = t => t ? new Date(t * 1000).toLocaleString("ar-u-nu-latn", { dateStyle: "medium", timeStyle: "short" }) : "—";
const button = (text, onclick, cls = "") => h("button", { type: "button", class: "btn " + cls, onclick }, text);
const card = (title, ...kids) => h("section", { class: "card" }, title && h("h2", {}, title), ...kids);

function dialog(title, body, actions) {
  const d = h("dialog", {}, h("h2", {}, title), body, h("div", { class: "row end" }, actions));
  document.body.append(d); d.addEventListener("close", () => d.remove()); d.showModal(); return d;
}
const confirmBox = (title, body, yes = "تأكيد", cls = "danger") => new Promise(res => {
  let ok = false;
  const d = dialog(title, h("div", {}, body), [button("إلغاء", () => d.close()), button(yes, () => { ok = true; d.close(); }, cls)]);
  d.addEventListener("close", () => res(ok));
});

/* ---------------------------------------------------------------- form builder */
const ZONES = (Intl.supportedValuesOf ? Intl.supportedValuesOf("timeZone") : ["Africa/Khartoum", "Africa/Cairo", "Asia/Riyadh", "UTC"]);
function field([key, label, type = "text", options], value, onchange) {
  let input;
  if (type === "area") input = h("textarea", { name: key, dir: "auto" });
  else if (type === "select") input = h("select", { name: key }, options.map(([v, t]) => h("option", { value: v }, t)));
  else if (type === "zone") input = h("select", { name: key, dir: "ltr" }, [...new Set([value || "Africa/Khartoum", ...ZONES, "UTC"])].map(z => h("option", { value: z }, z)));
  else if (type === "media") input = h("select", { name: key }, h("option", { value: "" }, "— بدون صورة —"), S.media.map(m => h("option", { value: m.id }, `${m.name} (${m.category})`)));
  else if (type === "check") input = h("input", { name: key, type: "checkbox" });
  else input = h("input", { name: key, type: { url: "url", date: "date", time: "time", email: "email", number: "number" }[type] || "text", dir: type === "text" ? "auto" : "ltr", step: type === "number" ? "any" : null });
  if (type === "check") input.checked = !!value; else input.value = value ?? "";
  input.addEventListener("input", () => { dirty = true; onchange && onchange(); });
  if (type === "check") return h("label", { class: "field check" }, input, h("span", {}, label));
  const extra = type === "media" ? h("label", { class: "btn" }, "رفع صورة جديدة", h("input", { type: "file", accept: "image/jpeg,image/png,image/webp", hidden: true, onchange: act(async e => {
    const f = e.target.files[0]; if (!f) return; const a = await upload(f, f.name, key === "logo" ? "Logos" : key === "background" ? "Backgrounds" : "Event Photos");
    S.media.unshift(a); input.append(h("option", { value: a.id }, a.name)); input.value = a.id; dirty = true; onchange && onchange();
  }, "رُفعت الصورة. احفظ لربطها.") })) : null;
  return h("label", { class: "field" + (type === "area" ? " wide" : "") }, h("span", {}, label), input, extra);
}
function readForm(form, defs) {
  const out = {};
  for (const [key, , type] of defs) { const e = form.elements[key]; out[key] = type === "check" ? e.checked : e.value; }
  return out;
}
/* one settings section: Save Draft writes to the server; nothing reaches visitors until Publish */
function settingsForm(section, title, defs, onchange, extraButtons) {
  const form = h("form", { novalidate: true });
  const change = () => onchange && onchange(readForm(form, defs));
  form.append(h("div", { class: "fields" }, defs.map(d => field(d, S.draft[section][d[0]], change))),
    h("div", { class: "row end" }, extraButtons, h("button", { type: "submit", class: "btn primary" }, "Save Draft")));
  form.addEventListener("submit", e => { e.preventDefault(); act(async () => { await api("PUT", "settings/" + section, readForm(form, defs)); dirty = false; await refresh(); }, "حُفظت المسودة")(e); });
  form.values = () => readForm(form, defs);
  return card(title, form);
}

/* ---------------------------------------------------------------- images */
async function upload(blob, name, category, replaceId) {
  if (blob.size > 4 * 1024 * 1024) throw new Error("الحد الأقصى 4 ميجابايت للصورة");
  const j = replaceId ? await api("PUT", "media/" + replaceId, undefined, blob)
    : await api("POST", `media?name=${encodeURIComponent(name)}&category=${encodeURIComponent(category)}`, undefined, blob);
  return j.asset;
}
/* crop and face positioning: drag to move, slider to zoom; exported at the source resolution up to 1600 px */
function cropper(file) {
  return new Promise((resolve, reject) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onerror = () => reject(new Error("تعذرت قراءة الصورة"));
    img.onload = () => {
      const cv = h("canvas", { class: "cropper" }), zoom = h("input", { type: "range", min: 1, max: 4, step: .01, value: 1, "aria-label": "تكبير" });
      const ratio = h("select", {}, [["0.8", "4:5"], ["1", "1:1"], ["0.75", "3:4"]].map(([v, t]) => h("option", { value: v }, t)));
      let cx = .5, cy = .42, drag = null, result = null;
      const box = () => { const r = +ratio.value; let w = Math.min(img.width, img.height * r) / zoom.value, hh = w / r;
        cx = Math.min(1 - w / 2 / img.width, Math.max(w / 2 / img.width, cx)); cy = Math.min(1 - hh / 2 / img.height, Math.max(hh / 2 / img.height, cy));
        return [cx * img.width - w / 2, cy * img.height - hh / 2, w, hh]; };
      const draw = () => { const r = +ratio.value; cv.width = 320; cv.height = Math.round(320 / r); const g = cv.getContext("2d"); g.imageSmoothingQuality = "high";
        g.drawImage(img, ...box(), 0, 0, cv.width, cv.height); g.strokeStyle = "rgba(255,255,255,.55)"; g.setLineDash([5, 5]); g.beginPath(); g.ellipse(160, cv.height * .42, 72, 96, 0, 0, 7); g.stroke(); };
      cv.onpointerdown = e => { drag = [e.clientX, e.clientY]; cv.setPointerCapture(e.pointerId); };
      cv.onpointermove = e => { if (!drag) return; const [, , w, hh] = box(), s = cv.getBoundingClientRect();
        cx -= (e.clientX - drag[0]) / s.width * w / img.width; cy -= (e.clientY - drag[1]) / s.height * hh / img.height; drag = [e.clientX, e.clientY]; draw(); };
      cv.onpointerup = cv.onpointercancel = () => drag = null;
      zoom.oninput = ratio.onchange = draw;
      const use = () => { const [x, y, w, hh] = box(), k = Math.min(1, 1600 / Math.max(w, hh)), out = h("canvas", { width: Math.round(w * k), height: Math.round(hh * k) });
        const g = out.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(img, x, y, w, hh, 0, 0, out.width, out.height);
        out.toBlob(b => { result = { blob: b, ratio: { "0.8": "4/5", "1": "1/1", "0.75": "3/4" }[ratio.value] }; d.close(); }, "image/webp", .92); };
      const d = dialog("قص الصورة وضبط موضع الوجه", h("div", {}, cv, h("div", { class: "fields" }, h("label", { class: "field" }, h("span", {}, "التكبير"), zoom), h("label", { class: "field" }, h("span", {}, "الأبعاد"), ratio))),
        [button("إلغاء", () => d.close()), button("استخدام الصورة كاملة", () => { result = { blob: file }; d.close(); }), button("استخدام القص", use, "primary")]);
      d.addEventListener("close", () => { URL.revokeObjectURL(url); resolve(result); });
      draw();
    };
    img.src = url;
  });
}

/* ---------------------------------------------------------------- pages */
const PAGES = {};
const page = (id, icon, title, render) => PAGES[id] = { icon, title, render };

function bars(rows) {
  const max = Math.max(1, ...rows.map(r => r[1]));
  return h("div", {}, h("div", { class: "bars", role: "img", "aria-label": rows.map(r => `${r[0]}: ${r[1]}`).join(", ") },
    rows.map(([l, v]) => { const d = h("div", { title: `${l}: ${v}` }); d.style.height = (v ? Math.max(2, v / max * 100) : 0) + "%"; return d; })),
    h("div", { class: "axis" }, h("span", {}, rows[0]?.[0] || ""), h("span", {}, "max " + (rows.some(r => r[1]) ? max : 0)), h("span", {}, rows.at(-1)?.[0] || "")));
}
function hbars(rows) {
  if (!rows.length) return h("p", { class: "muted" }, "لا توجد بيانات في هذه الفترة.");
  const max = Math.max(...rows.map(r => r[1]));
  return h("div", {}, rows.map(([l, v]) => { const u = h("u"); u.style.width = v / max * 100 + "%"; return h("div", { class: "hbar" }, h("span", { dir: "auto" }, l), h("div", {}, u), h("b", {}, v)); }));
}
function grouped(daily, by, key) {
  const m = new Map();
  for (const d of daily) {
    let k = d.date;
    if (by === "week") { const x = new Date(d.date + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() - (x.getUTCDay() + 6) % 7); k = x.toISOString().slice(0, 10); }
    if (by === "month") k = d.date.slice(0, 7);
    m.set(k, (m.get(k) || 0) + d[key]);
  }
  return [...m];
}
function analyticsPage(full) {
  return async root => {
    const period = h("select", {}, [["1", "اليوم"], ["7", "آخر 7 أيام"], ["30", "آخر 30 يوماً"], ["90", "آخر 90 يوماً"], ["custom", "تخصيص الفترة"]].map(([v, t]) => h("option", { value: v }, t)));
    period.value = "30";
    const from = h("input", { type: "date" }), to = h("input", { type: "date" }), custom = h("div", { class: "row", hidden: true }, from, to, button("عرض", () => load()));
    const by = h("select", {}, [["day", "حسب الأيام"], ["week", "حسب الأسابيع (مجموع الزوار اليوميين)"], ["month", "حسب الأشهر (مجموع الزوار اليوميين)"]].map(([v, t]) => h("option", { value: v }, t)));
    const metric = h("select", {}, [["visitors", "الزوار"], ["sessions", "الزيارات"], ["views", "مشاهدات الصفحات"]].map(([v, t]) => h("option", { value: v }, t)));
    const out = h("div", { style: "display:flex;flex-direction:column;gap:18px" });
    let data = null;
    const draw = () => {
      const T = data.totals, P = data.period, stat = (n, v) => h("div", { class: "stat" }, h("b", {}, v), h("small", {}, n));
      out.textContent = "";
      out.append(h("div", { class: "stats" }, stat("إجمالي الزوار", T.visitors), stat("زوار اليوم", T.today), stat("زوار آخر 7 أيام", T.last7), stat("زوار آخر 30 يوماً", T.last30),
        stat("زيارات مباشرة (الفترة)", P.direct), stat("زوار جدد (الفترة)", P.new), stat("زيارات متكررة (الفترة)", P.returning), stat("مشاهدات الصفحات (الفترة)", P.views),
        stat("متحدثون منشورون", T.speakers), stat("حالة الموقع", T.published ? "منشور" : "غير منشور"), stat("متوسط مدة الجلسة (تقريبي)", `${Math.floor(P.avg_seconds / 60)}:${String(P.avg_seconds % 60).padStart(2, "0")}`)),
        card("حركة الزوار", h("div", { class: "row" }, by, metric), bars(grouped(data.daily, by.value, metric.value)), h("p", { class: "muted" }, `من ${data.from} إلى ${data.to} · ${data.timezone}`)),
        h("div", { class: "grid" }, card("الأجهزة", hbars(data.devices)), card("مصدر الوصول", hbars(data.sources)),
          full && card("نظام التشغيل", hbars(data.os)), full && card("المتصفح", hbars(data.browsers)), full && card("أكثر أقسام الموقع مشاهدة", hbars(data.sections))),
        h("p", { class: "muted" }, "الأرقام من نظام التتبع الفعلي فقط، بمعرّفات عشوائية مجهولة، دون تخزين عناوين IP أو بصمة جهاز. لا توجد أي بيانات تجريبية."));
    };
    const load = async () => {
      const q = new URLSearchParams();
      if (period.value === "custom") { if (!from.value || !to.value) return; q.set("from", from.value); q.set("to", to.value); }
      else { const d = new Date(), iso = x => new Intl.DateTimeFormat("en-CA", { timeZone: S.draft.event.timezone || "UTC" }).format(x);
        q.set("to", iso(d)); q.set("from", iso(new Date(d - (period.value - 1) * 864e5))); }
      try { data = await api("GET", "analytics?" + q); draw(); } catch (e) { out.textContent = ""; out.append(card("الإحصاءات غير متاحة", h("p", { class: "warn" }, e.message))); }
    };
    period.onchange = () => { custom.hidden = period.value !== "custom"; load(); };
    by.onchange = metric.onchange = draw;
    root.append(h("div", { class: "row" }, period, custom, button("تحديث", () => load())), out);
    await load();
  };
}
page("dashboard", "▦", "Dashboard", analyticsPage(false));
page("analytics", "∿", "Visitor Analytics", analyticsPage(true));

page("countdown", "◷", "Countdown Manager", root => {
  const box = h("div", { class: "cdbox" }), note = h("p", { class: "muted" });
  let stop = () => {};
  const preview = v => {
    stop();
    const e = S.draft.event, date = v.date || e.date, clock = (v.date ? v.time : e.start) || "00:00", zone = v.date ? v.timezone : e.timezone;
    let target = null;
    if (date) { const guess = Date.parse(`${date}T${clock}:00Z`);          // wall time in the chosen zone -> instant
      const off = t => { const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(t).map(x => [x.type, x.value]));
        return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - t; };
      target = guess - off(guess - off(guess)); }
    stop = countdown(box, { ...v, target });
    note.textContent = !v.enabled ? "العداد متوقف عن العرض (Enabled غير مفعّل)." : !target ? "حدد تاريخاً هنا أو في Event Settings." : !v.visible ? "العداد مخفي عن الزوار (Visible غير مفعّل)." : "هكذا سيظهر بعد النشر.";
  };
  const defs = [["enabled", "تشغيل العداد (Enabled)", "check"], ["visible", "ظاهر للزوار (Visible)", "check"], ["date", "تاريخ العداد (فارغ = تاريخ الفعالية)", "date"], ["time", "الساعة والدقيقة", "time"],
    ["timezone", "المنطقة الزمنية", "zone"], ["title", "عنوان العداد"], ["text", "النص المصاحب", "area"],
    ["style", "أسلوب العرض", "select", [["boxes", "صناديق"], ["line", "سطر بسيط"], ["rings", "دوائر"]]],
    ["after", "بعد بدء الفعالية", "select", [["message", "إظهار رسالة"], ["hide", "إخفاء العداد"]]], ["started_message", "رسالة بدء الفعالية"]];
  const form = settingsForm("countdown", "الإعدادات", defs, preview, button("Publish Countdown", act(async () => {
    if (!await confirmBox("نشر العداد", "سيُنشر العداد المحفوظ في المسودة فقط، دون بقية التعديلات.", "Publish", "primary")) return;
    await api("PUT", "settings/countdown", form.querySelector("form").values()); await api("POST", "publish", { only: "countdown", note: "countdown" }); dirty = false; await refresh(); toast("نُشر العداد");
  })));
  root.append(h("div", { class: "grid" }, form, card("معاينة مباشرة", box, note)));
  preview(S.draft.countdown); cleanup.push(() => stop());
});

page("location", "⌖", "Event Location", root => root.append(
  settingsForm("location", "موقع الفعالية", [["visible", "إظهار قسم الموقع", "check"], ["show_map", "إظهار الخريطة (عند إدخال الإحداثيات)", "check"], ["venue", "اسم المكان"], ["university", "اسم الجامعة"], ["building", "الكلية أو المبنى"], ["city", "المدينة"],
    ["address", "العنوان التفصيلي", "area"], ["lat", "خط العرض Latitude", "number"], ["lng", "خط الطول Longitude", "number"], ["maps_url", "رابط Google Maps", "url"], ["directions_url", "رابط الاتجاهات", "url"], ["description", "وصف قصير", "area"], ["image", "صورة المكان", "media"]]),
  h("p", { class: "muted" }, "لا توجد إحداثيات افتراضية. القسم لا يظهر للزوار حتى تضيف مكاناً أو عنواناً. الخريطة التفاعلية من OpenStreetMap.")));

const SPEAKER_DEFS = [["name", "اسم المتحدث"], ["role", "المسمى الوظيفي"], ["specialty", "التخصص"], ["organization", "جهة العمل"], ["bio", "نبذة تعريفية", "area"], ["talk_title", "عنوان الجلسة"], ["talk_description", "وصف الجلسة", "area"],
  ["talk_date", "تاريخ الجلسة", "date"], ["talk_time", "وقت الجلسة", "time"], ["linkedin", "LinkedIn", "url"], ["facebook", "Facebook", "url"], ["instagram", "Instagram", "url"], ["x", "X", "url"], ["website", "Website", "url"],
  ["position", "ترتيب الظهور", "number"], ["fit", "ملاءمة الصورة", "select", [["cover", "ملء الإطار"], ["contain", "الصورة كاملة"]]], ["ratio", "أبعاد العرض", "select", [["4/5", "4:5"], ["1/1", "1:1"], ["3/4", "3:4"]]],
  ["focus_x", "موضع الوجه أفقياً %", "number"], ["focus_y", "موضع الوجه رأسياً %", "number"], ["visible", "منشور (يظهر للزوار بعد Publish)", "check"]];
const mediaMap = () => Object.fromEntries(S.media.map(m => [m.id, m]));
function speakerEditor(sp) {
  const data = sp || { visible: true, fit: "cover", ratio: "4/5", focus_x: 50, focus_y: 50, position: S.draft.speakers.length + 1 };
  let photoId = data.photo || "", pending = null, pendingUrl = null;
  const prev = h("div", {}), form = h("form", { novalidate: true });
  const draw = () => {
    const v = readForm(form, SPEAKER_DEFS), media = { ...mediaMap(), pending: { url: pendingUrl } };
    prev.textContent = ""; prev.append(speakerCard({ ...v, photo: pending ? "pending" : photoId }, media));
  };
  const file = h("input", { type: "file", accept: "image/jpeg,image/png,image/webp", hidden: true, onchange: act(async e => {
    const f = e.target.files[0]; e.target.value = ""; if (!f) return; const r = await cropper(f); if (!r) return;
    pending = { blob: r.blob, name: f.name }; if (pendingUrl) URL.revokeObjectURL(pendingUrl); pendingUrl = URL.createObjectURL(r.blob);
    if (r.ratio) form.elements.ratio.value = r.ratio; dirty = true; draw();
  }) });
  form.append(h("div", { class: "row", style: "align-items:flex-start;margin-bottom:12px" }, prev, h("div", { class: "row" }, h("label", { class: "btn" }, "رفع / استبدال الصورة", file),
    button("حذف الصورة", () => { pending = null; photoId = ""; dirty = true; draw(); }, "danger"))), h("div", { class: "fields" }, SPEAKER_DEFS.map(d => field(d, data[d[0]], () => draw()))));
  const save = act(async () => {
    const v = readForm(form, SPEAKER_DEFS);
    if (!v.name.trim()) throw new Error("اسم المتحدث مطلوب");
    if (pending) { photoId = (await upload(pending.blob, pending.name, "Speakers")).id; pending = null; }
    v.photo = photoId;
    await api(sp ? "PUT" : "POST", "speakers" + (sp ? "/" + sp.id : ""), v); dirty = false; d.close(); await refresh(); go("speakers"); toast("حُفظ المتحدث في المسودة");
  });
  const d = dialog(sp ? "تعديل متحدث" : "متحدث جديد", form, [button("إلغاء", () => { dirty = false; d.close(); }), button("Save Draft", save, "primary")]);
  form.onsubmit = e => e.preventDefault(); draw();
}
page("speakers", "◉", "Speakers Manager", root => {
  const list = S.draft.speakers, media = mediaMap();
  const patch = (s, body, msg) => act(async () => { await api("PUT", "speakers/" + s.id, body); await refresh(); go("speakers"); }, msg);
  const move = (i, d) => act(async () => { const order = list.slice(); const [x] = order.splice(i, 1); order.splice(i + d, 0, x);
    for (let k = 0; k < order.length; k++) if (order[k].position !== k + 1) await api("PUT", "speakers/" + order[k].id, { position: k + 1 }); await refresh(); go("speakers"); });
  const td = (l, ...k) => h("td", { "data-l": l }, ...k);
  root.append(h("div", { class: "row" }, button("+ إضافة متحدث", () => speakerEditor(), "primary")),
    card("", !list.length ? h("p", { class: "muted" }, "لا يوجد متحدثون. لن تظهر أي بطاقات وهمية للزوار.") :
      h("table", { class: "cards" }, h("thead", {}, h("tr", {}, ["الصورة", "الاسم", "التخصص", "الحالة", "الترتيب", "تاريخ الإضافة", "إجراءات"].map(t => h("th", {}, t)))),
        h("tbody", {}, list.map((s, i) => h("tr", {}, td("الصورة", photo(s, media, "thumb")), td("الاسم", h("span", { dir: "auto" }, s.name)), td("التخصص", s.specialty || "—"),
          td("الحالة", h("span", { class: s.visible ? "good" : "warn" }, s.visible ? "ظاهر" : "مخفي")),
          td("الترتيب", h("div", { class: "row" }, h("button", { type: "button", disabled: !i, onclick: move(i, -1), "aria-label": "أعلى" }, "↑"), h("button", { type: "button", disabled: i === list.length - 1, onclick: move(i, 1), "aria-label": "أسفل" }, "↓"))),
          td("تاريخ الإضافة", when(s.created_at)),
          td("إجراءات", h("div", { class: "row" }, button("تعديل", () => speakerEditor(s)), button(s.visible ? "إخفاء" : "إظهار", patch(s, { visible: !s.visible })),
            button("حذف", act(async () => { if (!await confirmBox("حذف المتحدث", `حذف «${s.name}» من المسودة؟`, "حذف")) return; await api("DELETE", "speakers/" + s.id); await refresh(); go("speakers"); }), "danger")))))))));
});

const PRESETS = {
  "Original": null,
  "Cyber Blue": ["#0A84FF", "#3355FF", "#22D3EE", "#020817", "#08183A", "#1E4D8F"],
  "Electric Purple": ["#8B5CF6", "#D946EF", "#A78BFA", "#0B0416", "#1B0B33", "#4C2A85"],
  "Neon Cyan": ["#00C2D1", "#00FFA3", "#5CF2FF", "#01100F", "#062423", "#0F5E5A"],
  "Deep Space": ["#4F6BED", "#7C3AED", "#93C5FD", "#02030A", "#0B0F22", "#273157"],
  "Dark Titanium": ["#7A8CA3", "#A9B4C2", "#D6DEE8", "#08090B", "#171A1F", "#3A424E"]
};
const THEME_LABELS = { primary: "Primary", secondary: "Secondary", accent: "Accent", background: "Background", surface: "Surface", text: "Main Text", text2: "Secondary Text", border: "Border", button: "Button", button_hover: "Button Hover", link: "Link", glow: "Glow", grad_from: "Gradient From", grad_to: "Gradient To", overlay: "Overlay" };
page("theme", "◐", "Theme & Colors", root => {
  const values = { ...S.draft.theme }, inputs = {}, report = h("div", {});
  const frame = h("iframe", { class: "preview phone", src: "/?preview=1&panel=1", title: "معاينة" });
  const push = () => frame.contentWindow && frame.contentWindow.postMessage({ type: "iua-theme", theme: values }, location.origin);
  const show = () => {
    report.textContent = "";
    report.append(...checks(values).map(c => h("p", { class: c.ok ? "good" : "warn" }, `${c.ok ? "✓" : "⚠"} ${c.name}: ${c.ratio.toFixed(2)}:1 ${c.ok ? "" : `(المطلوب ${c.min}:1، سيُستخدم لون نص آمن)`}`)));
    push();
  };
  const set = (k, v, from) => {
    values[k] = v.toUpperCase(); const [pick, hex, rg] = inputs[k];
    if (from !== pick) pick.value = values[k].toLowerCase(); if (from !== hex) hex.value = values[k]; if (from !== rg) rg.value = rgb(values[k]).join(", ");
    show();
  };
  const rows = Object.keys(THEME_LABELS).map(k => {
    const pick = h("input", { type: "color", "aria-label": THEME_LABELS[k] }), hex = h("input", { dir: "ltr", maxlength: "7", "aria-label": k + " HEX" }), rg = h("input", { dir: "ltr", "aria-label": k + " RGB" });
    inputs[k] = [pick, hex, rg]; pick.value = values[k].toLowerCase(); hex.value = values[k]; rg.value = rgb(values[k]).join(", ");
    pick.oninput = () => { dirty = true; set(k, pick.value, pick); };
    hex.oninput = () => { if (/^#[0-9a-f]{6}$/i.test(hex.value)) { dirty = true; set(k, hex.value, hex); } };
    rg.oninput = () => { const p = rg.value.split(/[ ,]+/).filter(Boolean).map(Number); if (p.length === 3 && p.every(n => Number.isInteger(n) && n >= 0 && n <= 255)) { dirty = true; set(k, "#" + p.map(n => n.toString(16).padStart(2, "0")).join(""), rg); } };
    return h("div", { class: "field" }, h("span", { dir: "ltr" }, THEME_LABELS[k]), h("div", { class: "swatch" }, pick, hex, rg));
  });
  const preset = name => { const p = PRESETS[name], base = { ...S.defaults.theme };
    if (p) { const [primary, secondary, accent, background, surface, border] = p; Object.assign(base, { primary, secondary, accent, background, surface, border, overlay: background, button: primary, button_hover: accent, link: accent, glow: primary, grad_from: primary, grad_to: secondary });
      if (name === "Dark Titanium" || name === "Neon Cyan") { base.button = border; base.button_hover = surface; } }
    dirty = true; for (const k in inputs) set(k, base[k]); };
  const save = async () => { await api("PUT", "settings/theme", values); dirty = false; await refresh(); };
  root.append(h("div", { class: "grid" },
    card("محرر الألوان", h("div", { class: "row chips", style: "margin-bottom:14px" }, Object.keys(PRESETS).map(n => { const i = h("i"); i.style.background = (PRESETS[n] || ["#087BFF"])[0]; return h("button", { type: "button", class: "btn", onclick: () => preset(n) }, i, n); })),
      h("div", { class: "fields" }, rows), report,
      h("div", { class: "row end" }, button("Save Draft", act(save, "حُفظت المسودة")), button("Publish Theme", act(async () => {
        if (!await confirmBox("Publish Theme", "ستُنشر الألوان فقط. بقية التعديلات تبقى في المسودة.", "Publish", "primary")) return;
        await save(); await api("POST", "publish", { only: "theme", note: "theme" }); await refresh(); toast("نُشرت الألوان");
      }), "primary"))),
    card("معاينة حية", frame, h("p", { class: "muted" }, "الألوان تُطبق على الواجهة والنوافذ، ويتحول مشهد 3D بتدوير درجة اللون. الصور ورموز QR لا تتغير."))));
  frame.onload = () => setTimeout(push, 600); show();
});

page("content", "¶", "Content Manager", root => {
  const order = [...S.draft.site.order], names = { countdown: "Countdown", about: "About", speakers: "Speakers", location: "Location", links: "Links" }, list = h("div", {});
  const draw = () => { list.textContent = ""; list.append(...order.map((k, i) => h("div", { class: "row", style: "justify-content:space-between;margin:6px 0" }, h("span", {}, `${i + 1}. ${names[k]}`),
    h("div", { class: "row" }, [-1, 1].map(d => h("button", { type: "button", disabled: i + d < 0 || i + d >= order.length, onclick: act(async () => { [order[i], order[i + d]] = [order[i + d], order[i]]; await api("PUT", "settings/site", { order }); await refresh(); draw(); }) }, d < 0 ? "↑" : "↓")))))); };
  draw();
  root.append(settingsForm("site", "نصوص وأقسام الموقع", [["title", "عنوان الموقع (تبويب المتصفح)"], ["headline", "العنوان الرئيسي للفعالية"], ["subtitle", "العنوان الفرعي تحت IEEE-IUA"], ["welcome", "النص الترحيبي", "area"], ["about_title", "عنوان قسم التعريف"], ["about", "النص التعريفي", "area"],
    ["button_label", "نص الزر"], ["button_url", "رابط الزر", "url"], ["background", "صورة خلفية نافذة الفعالية", "media"], ["show_countdown", "إظهار العداد", "check"], ["show_about", "إظهار التعريف", "check"], ["show_speakers", "إظهار المتحدثين", "check"], ["show_location", "إظهار الموقع", "check"], ["show_links", "إظهار الروابط", "check"]]),
    card("ترتيب الأقسام", list), h("p", { class: "muted" }, "النص يُعرض كنص عادي (تُحفظ الأسطر)، فلا يمكن أن يكسر التصميم. روابط رموز QR الثلاثة ثابتة في ملف الموقع ولا تُعدّل من هنا."));
});

page("event", "★", "Event Settings", root => root.append(settingsForm("event", "إعدادات الفعالية", [["visible", "إظهار معلومات الفعالية", "check"], ["name", "اسم الفعالية"], ["organizer", "الجهة المنظمة"], ["logo", "شعار IEEE IUA", "media"], ["cover", "صورة الغلاف", "media"],
  ["date", "تاريخ الفعالية", "date"], ["start", "وقت البداية", "time"], ["end", "وقت النهاية", "time"], ["timezone", "المنطقة الزمنية", "zone"], ["status", "حالة الفعالية", "select", [["auto", "تلقائية حسب التاريخ"], ["upcoming", "Upcoming"], ["live", "Live"], ["completed", "Completed"]]],
  ["description", "وصف الفعالية", "area"], ["email", "البريد الرسمي", "email"], ["register_url", "رابط التسجيل", "url"], ["facebook", "Facebook", "url"], ["instagram", "Instagram", "url"], ["whatsapp", "WhatsApp", "url"], ["linkedin", "LinkedIn", "url"], ["x", "X", "url"], ["website", "Website", "url"]]),
  h("p", { class: "muted" }, "موقع الفعالية يُدار من صفحة Event Location.")));

page("media", "▣", "Media Library", root => {
  const search = h("input", { type: "search", placeholder: "بحث بالاسم" }), cat = h("select", {}, h("option", { value: "" }, "كل التصنيفات"), S.categories.map(c => h("option", { value: c }, c)));
  const into = h("select", {}, S.categories.map(c => h("option", { value: c }, c))), grid = h("div", { class: "media" });
  const done = async msg => { await refresh(); draw(); if (msg) toast(msg); };
  const picker = (fn, multiple) => h("input", { type: "file", accept: "image/jpeg,image/png,image/webp", hidden: true, multiple, onchange: act(async e => { const files = [...e.target.files]; e.target.value = ""; await fn(files); }) });
  const draw = () => {
    grid.textContent = "";
    const items = S.media.filter(m => (!cat.value || m.category === cat.value) && m.name.toLowerCase().includes(search.value.toLowerCase()));
    if (!items.length) grid.append(h("p", { class: "muted" }, "لا توجد صور."));
    for (const m of items) {
      const used = S.usage[m.id] || [];
      grid.append(h("figure", {}, h("img", { src: m.url, alt: m.name, loading: "lazy" }),
        h("figcaption", {}, h("b", { dir: "auto" }, m.name), h("div", { class: "muted", dir: "ltr" }, `${m.width}×${m.height} · ${(m.size / 1024).toFixed(0)} KB · ${m.category}`),
          h("div", { class: used.length ? "good" : "muted", dir: "auto" }, used.length ? "مستخدمة في: " + used.join("، ") : "غير مستخدمة")),
        h("div", { class: "row" }, button("تعديل", () => {
          const name = h("input", { value: m.name, dir: "auto" }), c = h("select", {}, S.categories.map(x => h("option", { value: x }, x))); name.value = m.name; c.value = m.category;
          const d = dialog("تعديل بيانات الصورة", h("div", { class: "fields" }, name, c), [button("إلغاء", () => d.close()), button("حفظ", act(async () => { await api("PATCH", "media/" + m.id, { name: name.value, category: c.value }); d.close(); await done("حُفظ"); }), "primary")]);
        }),
          h("label", { class: "btn" }, "استبدال", picker(async f => { if (!f[0]) return; if (used.length && !await confirmBox("استبدال صورة مستخدمة", "الصورة مستخدمة. تتغير للزوار بعد النشر إن كانت في المسودة؛ النسخ المنشورة تقرأ الملف الجديد فوراً.", "استبدال")) return; await upload(f[0], m.name, m.category, m.id); await done("استُبدلت"); })),
          h("a", { class: "btn", href: m.url, download: m.name }, "تنزيل"),
          button("حذف", act(async () => {
            if (!await confirmBox(used.length ? "⚠ الصورة مستخدمة" : "حذف الصورة", used.length ? "الحذف سيزيلها من: " + used.join("، ") : `حذف «${m.name}» نهائياً؟`, "حذف نهائي")) return;
            await api("DELETE", `media/${m.id}${used.length ? "?force=1" : ""}`); await done("حُذفت");
          }), "danger"))));
    }
  };
  search.oninput = cat.onchange = draw;
  root.append(h("div", { class: "fields" }, search, cat), card("رفع صور", h("div", { class: "row" }, into, h("label", { class: "btn primary" }, "اختر صوراً (المعرض أو الكاميرا)", picker(async files => { for (const f of files) await upload(f, f.name, into.value); await done(`رُفعت ${files.length}`); }, true)),
    h("a", { class: "btn", href: "/admin/lab.html" }, "مختبر تحليل الصور وإعادة بنائها")), h("p", { class: "muted" }, "JPG أو PNG أو WebP حتى 4 ميجابايت. تُحفظ ملفاتك كما هي دون إعادة ضغط.")), grid);
  draw();
});

const SECTION_NAMES = { site: "المحتوى", theme: "الألوان", event: "الفعالية", countdown: "العداد", location: "الموقع", speakers: "المتحدثون" };
const summary = () => S.changes.length ? h("ul", { style: "padding-inline-start:20px" }, S.changes.map(c => h("li", {}, h("b", {}, SECTION_NAMES[c.section]), ": ", h("span", { dir: "auto" }, c.fields.join("، "))))) : h("p", { class: "muted" }, "لا توجد تعديلات غير منشورة.");
page("publish", "⇪", "Publish & Preview", async root => {
  const note = h("input", { placeholder: "ملاحظة الإصدار (اختياري)", dir: "auto", maxlength: "200" });
  const frame = h("iframe", { class: "preview", src: "/?preview=1&panel=1", title: "معاينة المسودة" });
  const versions = (await api("GET", "versions")).versions;
  root.append(card("تعديلات المسودة", summary(), h("p", { class: "muted" }, `آخر تعديل: ${S.last_edit ? `${when(S.last_edit.at)} · ${S.last_edit.by}` : "—"} · آخر نشر: ${S.published ? `${when(S.published.at)} · ${S.published.by}` : "لم يُنشر بعد"}`),
    h("div", { class: "row" }, note, h("div", { class: "row end" },
      h("button", { type: "button", class: "btn danger", disabled: !S.changes.length, onclick: act(async () => { if (!await confirmBox("Discard Changes", "ستُلغى كل تعديلات المسودة غير المنشورة.")) return; await api("POST", "discard", {}); await refresh(); go("publish"); toast("أُلغيت التعديلات"); }) }, "Discard Changes"),
      h("button", { type: "button", class: "btn primary", disabled: !!S.published && !S.changes.length, onclick: act(async () => { if (!await confirmBox("Publish", summary(), "Publish", "primary")) return; await api("POST", "publish", { note: note.value }); await refresh(); go("publish"); toast("نُشر الموقع"); }) }, "Publish")))),
    card("Preview — معاينة المسودة", h("div", { class: "row", style: "margin-bottom:10px" }, button("هاتف", () => frame.classList.add("phone")), button("حاسوب", () => frame.classList.remove("phone")), button("تحديث", () => frame.src = frame.src)), frame),
    card("الإصدارات السابقة", versions.length ? h("table", { class: "cards" }, h("tbody", {}, versions.map(v => h("tr", {}, h("td", { "data-l": "الإصدار" }, "#" + v.id), h("td", { "data-l": "الوقت" }, when(v.created_at)), h("td", { "data-l": "بواسطة" }, v.by_user), h("td", { "data-l": "ملاحظة" }, h("span", { dir: "auto" }, v.note || "—")),
      h("td", {}, button("استعادة إلى المسودة", act(async () => { if (!await confirmBox("استعادة إصدار", `ستحل نسخة #${v.id} محل المسودة. بعدها اضغط Publish.`, "استعادة", "primary")) return; await api("POST", `versions/${v.id}/restore`, {}); await refresh(); go("publish"); toast("استُعيد إلى المسودة"); })))))))
      : h("p", { class: "muted" }, "لا توجد إصدارات منشورة.")));
});

page("log", "≡", "Activity Log", async root => {
  const rows = (await api("GET", "log")).log;
  root.append(card("آخر 200 عملية", h("table", { class: "cards" }, h("tbody", {}, rows.map(r => h("tr", {}, h("td", { "data-l": "الوقت" }, when(r.at)), h("td", { "data-l": "المستخدم" }, r.user), h("td", { "data-l": "العملية" }, r.action), h("td", { "data-l": "تفاصيل" }, h("span", { dir: "auto" }, r.detail))))))));
});

page("security", "⚿", "Security Settings", root => {
  const mk = (n, label, auto) => h("label", { class: "field" }, h("span", {}, label), h("input", { name: n, type: "password", autocomplete: auto, dir: "ltr" }));
  const form = h("form", {}, h("div", { class: "fields" }, mk("current", "كلمة المرور الحالية", "current-password"), mk("new", "الجديدة (10 أحرف على الأقل)", "new-password"), mk("again", "تأكيد الجديدة", "new-password")), h("div", { class: "row end" }, h("button", { class: "btn primary" }, "تغيير كلمة المرور")));
  form.onsubmit = e => { e.preventDefault(); act(async () => { const v = Object.fromEntries(new FormData(form)); if (v.new !== v.again) throw new Error("الكلمتان غير متطابقتين"); await api("POST", "password", { current: v.current, new: v.new }); showLogin("تغيرت كلمة المرور. سجّل الدخول من جديد."); })(e); };
  root.append(card("تغيير كلمة المرور", form, h("p", { class: "muted" }, "تُخزن كـ scrypt hash في الخادم. تغييرها ينهي كل الجلسات. الجلسة تنتهي بعد 30 دقيقة خمول أو 8 ساعات.")));
});
page("lab", "◈", "Image Lab", root => root.append(card("Forensic Visual Intelligence", h("p", {}, "تحليل الصور وإعادة بنائها ومقارنتها. المعالجة داخل متصفحك."), h("div", { class: "row end" }, h("a", { class: "btn primary", href: "/admin/lab.html" }, "فتح المختبر")))));

/* ---------------------------------------------------------------- shell */
let current = "";
function header() {
  const p = S.published, n = S.changes.length;
  $("#pubState").textContent = (p ? `منشور · الإصدار #${p.id}` : "غير منشور") + (n ? ` · تعديلات غير منشورة في ${n} قسم` : "");
  $("#pubState").className = n || !p ? "warn" : "good";
}
async function go(id) {
  if (!PAGES[id]) id = "dashboard";
  if (id !== current && dirty && !await confirmBox("تعديلات غير محفوظة", "مغادرة الصفحة دون Save Draft؟", "مغادرة")) { location.hash = current; return; }
  dirty = false; current = id; cleanup.forEach(f => f()); cleanup = [];
  if (location.hash.slice(1) !== id) location.hash = id;
  $("#app").classList.remove("open");
  document.querySelectorAll("#nav a").forEach(a => { const on = a.dataset.id === id; a.classList.toggle("on", on); on ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"); });
  $("#title").textContent = PAGES[id].title;
  const root = h("div", { style: "display:contents" }), loading = h("p", { class: "loading" }, "جارٍ التحميل…");
  $("#page").textContent = ""; $("#page").append(loading, root);
  try { await PAGES[id].render(root); } catch (e) { root.append(card("تعذر عرض الصفحة", h("p", { class: "warn" }, e.message))); }
  loading.remove();
}
function showLogin(message) {
  csrf = ""; dirty = false; cleanup.forEach(f => f()); cleanup = [];
  document.querySelectorAll("dialog").forEach(d => d.close());
  $("#app").hidden = true; $("#login").hidden = false; $("#loginErr").textContent = message || ""; $("#pw").value = ""; $("#pw").focus();
}
async function enter() {
  await refresh();
  $("#login").hidden = true; $("#app").hidden = false;
  current = ""; go(location.hash.slice(1) || "dashboard");
}
$("#nav").append(...["dashboard", "analytics", "countdown", "location", "speakers", "theme", "content", "event", "media", "publish", "log", "security", "lab"]
  .map(id => h("a", { href: "#" + id, "data-id": id, title: PAGES[id].title }, h("i", {}, PAGES[id].icon), h("span", { dir: "ltr" }, PAGES[id].title))),
  h("a", { href: "#", title: "Logout", onclick: act(async e => { e.preventDefault(); await api("POST", "logout", {}); showLogin("تم تسجيل الخروج."); }) }, h("i", {}, "⏻"), h("span", {}, "Logout")));
addEventListener("hashchange", () => { const id = location.hash.slice(1); if (!$("#app").hidden && id && id !== current) go(id); });
addEventListener("beforeunload", e => { if (dirty) e.preventDefault(); });
$("#nav").addEventListener("click", () => $("#app").classList.remove("open"));      // also when the current section is tapped
$("#burger").onclick = () => $("#app").classList.toggle("open");
$("#shade").onclick = () => $("#app").classList.remove("open");
$("#collapse").onclick = () => $("#app").classList.toggle("mini");
document.querySelector("[data-go]").onclick = () => go("publish");
$("#pwShow").onclick = e => { const p = $("#pw"), show = p.type === "password"; p.type = show ? "text" : "password"; e.target.textContent = show ? "إخفاء" : "إظهار"; e.target.setAttribute("aria-pressed", show); };
$("#loginForm").onsubmit = async e => {
  e.preventDefault(); const b = $("#loginBtn"), err = $("#loginErr");
  if (!$("#pw").value) { err.textContent = "أدخل كلمة المرور"; return; }
  b.disabled = true; b.textContent = "جارٍ التحقق…"; err.textContent = "";
  try { csrf = (await api("POST", "login", { password: $("#pw").value })).csrf; await enter(); }
  catch (x) { err.textContent = x.status === 401 ? "كلمة المرور غير صحيحة" : x.status === 429 ? "محاولات كثيرة. انتظر 15 دقيقة." : x.message; }
  b.disabled = false; b.textContent = "تسجيل الدخول";
};
(async () => {
  try { const r = await fetch("/api/admin/session"); if (!r.ok) throw 0; csrf = (await r.json()).csrf; await enter(); }
  catch (e) { showLogin(); }
})();
})();
