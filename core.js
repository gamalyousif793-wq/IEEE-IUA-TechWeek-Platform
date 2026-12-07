"use strict";
// IEEE IUA TECH WEEK — platform API (port of the tested Python server). No npm dependency except the official @vercel/blob SDK (in store.js).
const crypto = require("crypto");
const storeLib = require("./store");

const SESSION_MAX = 8 * 3600e3;
const SESSION_IDLE = (Number(process.env.SESSION_IDLE_MIN) || 30) * 60e3;
const MAX_JSON = 200_000, MAX_UPLOAD = 4 * 1024 * 1024;   // Vercel functions accept at most ~4.5 MB per request
const CATEGORIES = ["Speakers", "Event Photos", "Backgrounds", "Logos", "Posters", "Other Assets"];

const SCHEMA = {
  site: { title: "s", headline: "s", subtitle: "s", welcome: "t", about_title: "s", about: "t", button_label: "s", button_url: "u", background: "m",
          show_countdown: "b", show_about: "b", show_speakers: "b", show_location: "b", show_links: "b", order: "order" },
  theme: Object.fromEntries(["primary", "secondary", "accent", "background", "surface", "text", "text2", "border", "button", "button_hover", "link", "glow", "grad_from", "grad_to", "overlay"].map(k => [k, "c"])),
  event: { name: "s", organizer: "s", logo: "m", cover: "m", date: "date", start: "time", end: "time", timezone: "tz", description: "t", email: "e",
           register_url: "u", facebook: "u", instagram: "u", whatsapp: "u", linkedin: "u", x: "u", website: "u", visible: "b", status: "o:auto,upcoming,live,completed" },
  countdown: { enabled: "b", visible: "b", date: "date", time: "time", timezone: "tz", title: "s", text: "t", style: "o:boxes,line,rings", after: "o:message,hide", started_message: "s" },
  location: { venue: "s", university: "s", building: "s", city: "s", address: "t", lat: "lat", lng: "lng", maps_url: "u", directions_url: "u", description: "t",
              image: "m", visible: "b", show_map: "b" },
};
const SECTION_ORDER = ["countdown", "about", "speakers", "location", "links"];
const DEFAULTS = {
  site: { title: "IEEE-IUA TECH WEEK", headline: "IEEE IUA TECH WEEK", subtitle: "THE DIGITAL DIMENSION", button_label: "", about_title: "About", show_countdown: true,
          show_about: true, show_speakers: true, show_location: true, show_links: true, order: SECTION_ORDER },
  theme: { primary: "#087BFF", secondary: "#7C5CFF", accent: "#00CFFF", background: "#030711", surface: "#071426", text: "#FFFFFF", text2: "#C9D8EA", border: "#24446F",
           button: "#087BFF", button_hover: "#00CFFF", link: "#00CFFF", glow: "#087BFF", grad_from: "#087BFF", grad_to: "#7C5CFF", overlay: "#030711" },
  event: { name: "IEEE IUA TECH WEEK", organizer: "IEEE IUA", timezone: "Africa/Khartoum", visible: true, status: "auto" },
  countdown: { enabled: true, visible: false, timezone: "Africa/Khartoum", title: "TECH WEEK STARTS IN", style: "boxes", after: "message", started_message: "Event Started" },
  location: { visible: true, show_map: true },
};
const SPEAKER = { name: "s", photo: "m", role: "s", specialty: "s", organization: "s", bio: "t", talk_title: "s", talk_description: "t", talk_date: "date", talk_time: "time",
                  facebook: "u", instagram: "u", linkedin: "u", x: "u", website: "u", position: "int", visible: "b", fit: "o:cover,contain", ratio: "o:1/1,4/5,3/4", focus_x: "pct", focus_y: "pct" };

class Fail extends Error { constructor(status, message) { super(message); this.status = status; } }
const clone = x => JSON.parse(JSON.stringify(x));
const stable = v => Array.isArray(v) ? "[" + v.map(stable).join(",") + "]" : v && typeof v === "object" ? "{" + Object.keys(v).sort().map(k => JSON.stringify(k) + ":" + stable(v[k])).join(",") + "}" : JSON.stringify(v);
const same = (a, b) => stable(a) === stable(b);
const now = () => Date.now() / 1000;

// ------------------------------------------------------------------ time zones
const validZone = z => { try { new Intl.DateTimeFormat("en", { timeZone: z }); return typeof z === "string" && z.length > 0; } catch { return false; } };
const fmtCache = {};
function parts(zone, ms) {
  const f = fmtCache[zone] || (fmtCache[zone] = new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }));
  return Object.fromEntries(f.formatToParts(new Date(ms)).map(p => [p.type, p.value]));
}
function offsetMs(zone, ms) { const p = parts(zone, ms); return Date.UTC(+p.year, p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - Math.floor(ms / 1000) * 1000; }
function epoch(date, clock, zone) {
  if (!date) return null;
  const [y, m, d] = date.split("-").map(Number), [hh, mm] = (clock || "00:00").split(":").map(Number), zn = validZone(zone) ? zone : "UTC";
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  let t = guess - offsetMs(zn, guess);
  const o2 = offsetMs(zn, t); if (o2 !== guess - t) t = guess - o2;
  return t;
}
const dayKey = (ms, zone) => { const p = parts(zone, ms); return `${p.year}-${p.month}-${p.day}`; };
const validDate = s => { if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false; const d = new Date(s + "T00:00:00Z"); return !isNaN(d) && d.toISOString().slice(0, 10) === s; };
const addDays = (s, n) => new Date(Date.parse(s + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);

// ------------------------------------------------------------------ validation
function clean(kind, value, name, db) {
  const bad = new Fail(400, `Invalid value for “${name}”`);
  if (kind === "b") { if (typeof value !== "boolean") throw bad; return value; }
  if (kind === "order") { if (!Array.isArray(value) || stable([...value].sort()) !== stable([...SECTION_ORDER].sort())) throw bad; return value; }
  if (kind === "int" || kind === "pct") {
    if (value === "" || value == null) return kind === "pct" ? 50 : 0;
    let n;
    if (typeof value === "number" && Number.isFinite(value)) n = Math.trunc(value);
    else if (typeof value === "string" && /^\s*[+-]?\d+\s*$/.test(value)) n = parseInt(value, 10);
    else throw bad;
    return Math.max(0, Math.min(kind === "pct" ? 100 : 9999, n));
  }
  if (value == null) value = "";
  if (kind === "lat" || kind === "lng") {
    if (value === "") return "";
    const n = typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : NaN;
    if (!Number.isFinite(n) || Math.abs(n) > (kind === "lat" ? 90 : 180)) throw bad;
    return n;
  }
  if (typeof value !== "string") throw bad;
  value = value.trim();
  if (value.length > (kind === "t" ? 4000 : 600)) throw new Fail(400, `“${name}” is too long`);
  if (value === "") return "";
  if (kind === "u") {
    let ok = false;
    try { const u = new URL(value); ok = (u.protocol === "http:" || u.protocol === "https:") && !!u.host && !/[\s<>"']/.test(value); } catch { /* invalid */ }
    if (!ok) throw new Fail(400, `“${name}” must be a full http(s) link`);
  } else if (kind === "c") { if (!/^#[0-9a-fA-F]{6}$/.test(value)) throw bad; return value.toUpperCase(); }
  else if (kind === "e") { if (!/^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$/.test(value)) throw bad; }
  else if (kind === "date") { if (!validDate(value)) throw bad; }
  else if (kind === "time") { if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) throw bad; }
  else if (kind === "tz") { if (!validZone(value)) throw new Fail(400, "Unknown time zone"); }
  else if (kind === "m") { if (!db.media.some(m => m.id === value)) throw new Fail(400, `“${name}”: image not found in the media library`); }
  else if (kind.startsWith("o:")) { if (!kind.slice(2).split(",").includes(value)) throw bad; }
  return value;
}
function cleanMap(schema, data, db) {
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Fail(400, "Expected an object");
  const unknown = Object.keys(data).filter(k => !(k in schema));
  if (unknown.length) throw new Fail(400, "Unknown field: " + unknown.sort().join(", "));
  return Object.fromEntries(Object.entries(data).map(([k, v]) => [k, clean(schema[k], v, k, db)]));
}

// ------------------------------------------------------------------ passwords
const scrypt = (pw, salt) => crypto.scryptSync(pw, salt, 32, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
function checkStrength(pw) {
  if (typeof pw !== "string" || pw.length < 10 || pw.length > 200) throw new Fail(400, "Password must be 10–200 characters");
  if ([/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter(r => r.test(pw)).length < 3) throw new Fail(400, "Use at least three of: lower case, upper case, digits, symbols");
}
function makeAdmin(pw) { checkStrength(pw); const salt = crypto.randomBytes(16); return { salt: salt.toString("hex"), hash: scrypt(pw, salt).toString("hex"), changed_at: now() }; }
function checkPassword(admin, pw) {
  if (!admin) throw new Fail(503, "Administrator account not set up");
  if (typeof pw !== "string" || pw.length > 200) return false;
  const a = scrypt(pw, Buffer.from(admin.salt, "hex")), b = Buffer.from(admin.hash, "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// ------------------------------------------------------------------ rate limiting (memory only; addresses are never stored)
const HITS = new Map();
const limit = {
  ok(key, max, win) { const t = Date.now(), q = (HITS.get(key) || []).filter(x => t - x < win * 1000); HITS.set(key, q); if (HITS.size > 20000) HITS.clear(); return q.length < max; },
  add(key) { (HITS.get(key) || HITS.set(key, []).get(key)).push(Date.now()); },
  drop(key) { HITS.delete(key); },
};

// ------------------------------------------------------------------ persistence
let store = null;
const queue = { p: Promise.resolve() };
const locked = fn => { const run = queue.p.then(fn, fn); queue.p = run.catch(() => {}); return run; };   // one read-modify-write at a time per instance
const emptyDb = () => ({ settings: clone(DEFAULTS), speakers: [], nextSpeaker: 1, media: [], versions: [], nextVersion: 1, log: [] });
async function readJson(p, fallback) { const b = await store.read(p); return b ? JSON.parse(b.toString("utf8")) : fallback(); }
const writeJson = (p, v) => store.write(p, Buffer.from(JSON.stringify(v)), "application/json");
const loadDb = async () => { const d = await readJson("db.json", emptyDb); for (const s of Object.keys(DEFAULTS)) d.settings[s] = { ...DEFAULTS[s], ...(d.settings[s] || {}) }; return d; };
const saveDb = d => { d.log = d.log.slice(-500); d.versions = d.versions.slice(-100); return writeJson("db.json", d); };
const loadAuth = () => readJson("auth.json", () => ({ admin: null, sessions: {}, fails: [] }));
const saveAuth = a => writeJson("auth.json", a);
function addLog(db, user, action, detail = "") { db.log.push({ at: now(), user, action, detail: String(detail).slice(0, 500) }); }

// ------------------------------------------------------------------ content snapshots
function draftSnapshot(db) {
  const snap = {}; for (const s of Object.keys(SCHEMA)) snap[s] = clone(db.settings[s]);
  snap.speakers = db.speakers.map(r => ({ ...clone(r.data), id: r.id, created_at: r.created_at })).sort((a, b) => (a.position || 0) - (b.position || 0) || a.id - b.id);
  return snap;
}
const lastVersion = db => db.versions[db.versions.length - 1] || null;
const emptyBase = () => ({ ...clone(DEFAULTS), speakers: [] });
function changes(a, b) {
  const out = [];
  for (const section of Object.keys(SCHEMA)) {
    const keys = Object.keys(SCHEMA[section]).filter(k => !same((a[section] || {})[k] ?? "", (b[section] || {})[k] ?? ""));
    if (keys.length) out.push({ section, fields: keys });
  }
  const old = new Map((a.speakers || []).map(s => [s.id, s])), neu = new Map((b.speakers || []).map(s => [s.id, s]));
  const names = [...neu.keys()].filter(i => !old.has(i)).map(i => `added: ${neu.get(i).name}`)
    .concat([...old.keys()].filter(i => !neu.has(i)).map(i => `removed: ${old.get(i).name}`))
    .concat([...neu.keys()].filter(i => old.has(i) && !same(neu.get(i), old.get(i))).map(i => `edited: ${neu.get(i).name}`));
  if (names.length) out.push({ section: "speakers", fields: names });
  return out;
}
const mediaPublic = r => ({ id: r.id, url: "/media/" + r.file, name: r.name, category: r.category, mime: r.mime, width: r.width, height: r.height, size: r.size, created_at: r.created_at });
function mediaRefs(snap) {
  const use = {}, add = (k, v) => (use[k] = use[k] || []).push(v);
  for (const s of Object.keys(SCHEMA)) for (const [k, kind] of Object.entries(SCHEMA[s])) { const v = (snap[s] || {})[k]; if (kind === "m" && v) add(v, `${s}.${k}`); }
  for (const sp of snap.speakers || []) if (sp.photo) add(sp.photo, `speaker: ${sp.name}`);
  return use;
}
function mediaUsage(db) {
  const use = {};
  for (const [k, v] of Object.entries(mediaRefs(draftSnapshot(db)))) use[k] = v.map(x => `draft · ${x}`);
  const p = lastVersion(db);
  if (p) for (const [k, v] of Object.entries(mediaRefs(p.snapshot))) (use[k] = use[k] || []).push(...v.map(x => `published · ${x}`));
  return use;
}
function present(db, snapshot, pub = true) {
  const snap = clone(snapshot), e = snap.event, cd = snap.countdown, loc = snap.location;
  cd.target = epoch(cd.date || e.date, cd.date ? cd.time : e.start, cd.date ? cd.timezone : e.timezone);
  e.startsAt = epoch(e.date, e.start, e.timezone); e.endsAt = epoch(e.date, e.end || "23:59", e.timezone);
  if (pub) {
    if (!cd.visible || !cd.target) snap.countdown = null;
    if (!loc.visible || !["venue", "address", "city", "university", "maps_url"].some(k => loc[k])) snap.location = null;
    if (!e.visible) snap.event = null;
    snap.speakers = snap.site.show_speakers ? snap.speakers.filter(s => s.visible) : [];
  }
  const ids = mediaRefs(snap);
  snap.media = Object.fromEntries(db.media.filter(r => ids[r.id]).map(r => [r.id, { url: "/media/" + r.file, width: r.width, height: r.height }]));
  snap.now = Date.now();
  return snap;
}

// ------------------------------------------------------------------ images
function sniff(b) {
  try {
    if (b.length > 24 && b.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex")) && b.toString("latin1", 12, 16) === "IHDR") return ["image/png", "png", b.readUInt32BE(16), b.readUInt32BE(20)];
    if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) {
      let i = 2;
      while (i < b.length - 9) {
        if (b[i] !== 0xff) { i++; continue; }
        const m = b[i + 1];
        if (m === 0x01 || m === 0xff || (m >= 0xd0 && m <= 0xd9)) { i += m === 0xff ? 1 : 2; continue; }
        if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return ["image/jpeg", "jpg", b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
        i += 2 + b.readUInt16BE(i + 2);
      }
    }
    if (b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP") {
      const t = b.toString("latin1", 12, 16);
      if (t === "VP8 ") return ["image/webp", "webp", b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
      if (t === "VP8L") { const v = b.readUIntLE(21, 4); return ["image/webp", "webp", (v & 0x3fff) + 1, ((v >>> 14) & 0x3fff) + 1]; }
      if (t === "VP8X") return ["image/webp", "webp", b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1];
    }
  } catch { /* truncated file */ }
  return null;
}
async function storeImage(data) {
  const info = sniff(data);
  if (!info || !(info[2] > 0 && info[2] <= 12000 && info[3] > 0 && info[3] <= 12000)) throw new Fail(415, "Only valid JPG, PNG or WEBP images are accepted");
  const [mime, ext, w, h] = info, file = crypto.randomBytes(16).toString("hex") + "." + ext;
  await store.write("media/" + file, data, mime);
  return { file, mime, w, h };
}

// ------------------------------------------------------------------ analytics (anonymous, best effort: a lost event is possible under heavy parallel traffic)
function uaParts(ua) {
  const device = /iPad|Tablet|Android(?!.*Mobile)/.test(ua) ? "Tablet" : /Mobi|iPhone|Android/.test(ua) ? "Mobile" : "Desktop";
  const pick = (list, d) => (list.find(([p]) => new RegExp(p).test(ua)) || [0, d])[1];
  return [device,
    pick([["Android", "Android"], ["iPhone|iPad|iPod", "iOS"], ["Windows", "Windows"], ["Mac OS X", "macOS"], ["Linux", "Linux"]], "Unknown"),
    pick([["Edg", "Edge"], ["OPR|Opera", "Opera"], ["SamsungBrowser", "Samsung Internet"], ["Firefox|FxiOS", "Firefox"], ["Chrome|CriOS", "Chrome"], ["Safari", "Safari"]], "Unknown")];
}
const monthOf = ms => new Date(ms).toISOString().slice(0, 7);
const statsPath = m => `stats/${m}.json`;
const emptyStats = () => ({ sessions: {}, views: [] });
async function track(body, ua, host) {
  const { visitor: vid, session: sid } = body;
  if (![vid, sid].every(x => typeof x === "string" && /^[a-f0-9]{32}$/.test(x))) throw new Fail(400, "Bad identifiers");
  if (/bot|crawl|spider|preview/i.test(ua)) return;
  const { kind, page = "" } = body;
  if (!["view", "section", "ping"].includes(kind)) throw new Fail(400, "Bad event");
  if (!["home", "event", "countdown", "about", "speakers", "location", "links"].includes(page)) throw new Fail(400, "Bad page");
  if (kind === "ping") return;                     // pings would cost one storage write each; durations come from view/section events
  const t = now(), month = monthOf(t * 1000);
  await locked(async () => {
    const st = await readJson(statsPath(month), emptyStats);
    let s = st.sessions[sid];
    if (!s) {
      let ref = ""; try { ref = new URL(String(body.referrer || "").slice(0, 300)).host.toLowerCase(); } catch { /* none */ }
      const source = !ref || ref === String(host).toLowerCase() ? "Direct" : ref.replace(/^www\./, "").slice(0, 80);
      let seen = Object.values(st.sessions).some(x => x.visitor === vid);
      if (!seen) { const prev = new Date(Date.UTC(+month.slice(0, 4), +month.slice(5) - 2, 1)).toISOString().slice(0, 7); seen = Object.values((await readJson(statsPath(prev), emptyStats)).sessions).some(x => x.visitor === vid); }
      const [device, os, browser] = uaParts(ua);
      s = st.sessions[sid] = { visitor: vid, started: t, last: t, device, os, browser, source, is_new: seen ? 0 : 1, direct: source === "Direct" ? 1 : 0 };
    } else s.last = t;
    if (!st.views.some(v => v[0] === sid && v[2] === page && v[3] === kind && v[4] > t - 30)) st.views.push([sid, vid, page, kind, t]);
    if (st.views.length > 30000) return;           // hard cap on file size
    await writeJson(statsPath(month), st);
  });
}
async function analytics(db, q) {
  const zone = validZone(db.settings.event.timezone) ? db.settings.event.timezone : "UTC";
  const today = dayKey(Date.now(), zone);
  const end = q.to || today, start = q.from || addDays(end, -29);
  if (!validDate(end) || !validDate(start)) throw new Fail(400, "Bad date");
  if (start > end || (Date.parse(end) - Date.parse(start)) / 864e5 > 800) throw new Fail(400, "Bad period");
  const at = d => epoch(d, "00:00", zone) / 1000, a = at(start), b = at(addDays(end, 1));
  const sessions = [], views = [];
  for (const p of await store.list("stats/")) { const st = await readJson(p, emptyStats); sessions.push(...Object.values(st.sessions)); views.push(...st.views); }
  const inP = x => x >= a && x < b, ps = sessions.filter(s => inP(s.started));
  const distinct = arr => new Set(arr.map(s => s.visitor)).size;
  const since = days => { const from = at(addDays(today, -(days - 1))); return distinct(sessions.filter(s => s.started >= from)); };
  const group = col => { const m = {}; for (const s of ps) m[s[col]] = (m[s[col]] || 0) + 1; return Object.entries(m).sort((x, y) => y[1] - x[1]).slice(0, 12); };
  const days = {}; for (let d = start; d <= end; d = addDays(d, 1)) days[d] = [new Set(), 0, 0];
  for (const s of ps) { const d = days[dayKey(s.started * 1000, zone)]; if (d) { d[0].add(s.visitor); d[1]++; } }
  const pv = views.filter(v => inP(v[4]));
  for (const v of pv) if (v[3] === "view") { const d = days[dayKey(v[4] * 1000, zone)]; if (d) d[2]++; }
  const secs = {}; for (const v of pv) if (v[3] === "section") secs[v[2]] = (secs[v[2]] || 0) + 1;
  const pub = lastVersion(db);
  return {
    from: start, to: end, timezone: zone,
    totals: { visitors: distinct(sessions), today: since(1), last7: since(7), last30: since(30), speakers: pub ? pub.snapshot.speakers.filter(s => s.visible).length : 0, published: !!pub },
    period: { visitors: distinct(ps), sessions: ps.length, direct: ps.filter(s => s.direct).length, new: ps.filter(s => s.is_new).length, returning: ps.filter(s => !s.is_new).length,
              views: pv.filter(v => v[3] === "view").length, avg_seconds: ps.length ? Math.round(ps.reduce((n, s) => n + (s.last - s.started), 0) / ps.length) : 0 },
    daily: Object.entries(days).map(([date, v]) => ({ date, visitors: v[0].size, sessions: v[1], views: v[2] })),
    devices: group("device"), os: group("os"), browsers: group("browser"), sources: group("source"),
    sections: Object.entries(secs).sort((x, y) => y[1] - x[1]),
  };
}

// ------------------------------------------------------------------ routes
const ROUTES = [];
const route = (method, pattern, auth, fn) => ROUTES.push([method, new RegExp("^" + pattern + "$"), auth, fn]);
const PUBLIC_CACHE = { at: 0, db: null };

route("GET", "/api/public/site", false, async c => {
  const t = Date.now();
  if (!PUBLIC_CACHE.db || t - PUBLIC_CACHE.at > 5000) PUBLIC_CACHE.db = await loadDb(), PUBLIC_CACHE.at = t;
  const db = PUBLIC_CACHE.db, p = lastVersion(db);
  c.cache = "public, max-age=0, s-maxage=10, stale-while-revalidate=30";
  return p ? { published: true, version: p.id, ...present(db, p.snapshot) } : { published: false };
});
route("POST", "/api/track", false, async c => {
  if (!limit.ok("t" + c.ip, 120, 60)) throw new Fail(429, "Too many requests");
  limit.add("t" + c.ip);
  await track(c.json(), c.header("user-agent"), c.header("host"));
  return { ok: true };
});
route("POST", "/api/admin/login", false, async c => {
  c.sameOrigin();
  const body = c.json(), auth = c.auth;
  const t = Date.now(); auth.fails = (auth.fails || []).filter(x => t - x < 900e3);
  if (!limit.ok("l" + c.ip, 5, 900) || auth.fails.length >= 30) throw new Fail(429, "Too many failed attempts. Try again in 15 minutes.");
  if (!checkPassword(auth.admin, body.password)) {
    limit.add("l" + c.ip); auth.fails.push(t); await saveAuth(auth);
    await new Promise(r => setTimeout(r, 400));
    await locked(async () => { const db = await loadDb(); addLog(db, "-", "login failed"); await saveDb(db); });
    throw new Fail(401, "Wrong password");
  }
  limit.drop("l" + c.ip);
  const token = crypto.randomBytes(32).toString("base64url"), csrf = crypto.randomBytes(24).toString("base64url"), ts = now();
  for (const [k, s] of Object.entries(auth.sessions)) if (ts - s.created > SESSION_MAX / 1000 || ts - s.seen > SESSION_IDLE / 1000) delete auth.sessions[k];
  auth.sessions[crypto.createHash("sha256").update(token).digest("hex")] = { csrf, created: ts, seen: ts };
  auth.fails = []; await saveAuth(auth);
  c.setCookie(token, SESSION_MAX / 1000);
  await locked(async () => { const db = await loadDb(); addLog(db, "admin", "login"); await saveDb(db); });
  return { ok: true, csrf };
});
route("GET", "/api/admin/session", true, c => ({ ok: true, csrf: c.session.csrf, user: "admin" }));
route("POST", "/api/admin/logout", true, async c => {
  delete c.auth.sessions[c.sessionKey]; await saveAuth(c.auth); c.setCookie("", 0);
  await mutate(db => addLog(db, "admin", "logout")); return { ok: true };
});
route("POST", "/api/admin/password", true, async c => {
  const body = c.json();
  if (!limit.ok("p" + c.ip, 5, 900)) throw new Fail(429, "Too many attempts. Try again later.");
  if (!checkPassword(c.auth.admin, body.current)) { limit.add("p" + c.ip); throw new Fail(403, "Current password is wrong"); }
  c.auth.admin = makeAdmin(body.new); c.auth.sessions = {}; await saveAuth(c.auth); c.setCookie("", 0);
  await mutate(db => addLog(db, "admin", "password changed")); return { ok: true };
});
async function mutate(fn) { return locked(async () => { const db = await loadDb(); const r = await fn(db); await saveDb(db); return r; }); }

route("GET", "/api/admin/state", true, async () => {
  const db = await loadDb(), d = draftSnapshot(db), p = lastVersion(db), base = p ? p.snapshot : emptyBase();
  const last = [...db.log].reverse().find(l => !l.action.startsWith("log"));
  return { draft: d, changes: changes(base, d), categories: CATEGORIES, defaults: DEFAULTS,
    published: p ? { id: p.id, at: p.created_at, by: p.by } : null, last_edit: last ? { at: last.at, by: last.user, action: last.action } : null,
    media: [...db.media].sort((a, b) => b.created_at - a.created_at).map(mediaPublic), usage: mediaUsage(db) };
});
route("GET", "/api/admin/preview", true, async () => ({ published: true, preview: true, ...present(await loadDb(), draftSnapshot(await loadDb())) }));
route("PUT", "/api/admin/settings/(site|theme|event|countdown|location)", true, (c, section) => mutate(db => {
  const patch = cleanMap(SCHEMA[section], c.json(), db);
  Object.assign(db.settings[section], patch);
  addLog(db, "admin", "draft saved", `${section}: ${Object.keys(patch).join(", ")}`);
  return { ok: true, data: db.settings[section] };
}));
route("POST", "/api/admin/speakers", true, c => mutate(db => {
  let data = cleanMap(SPEAKER, c.json(), db);
  if (!data.name) throw new Fail(400, "The speaker needs a name");
  data = { visible: true, fit: "cover", ratio: "4/5", focus_x: 50, focus_y: 50, position: db.speakers.length + 1, ...data };
  const id = db.nextSpeaker++, t = now();
  db.speakers.push({ id, data, created_at: t, updated_at: t });
  addLog(db, "admin", "speaker added", data.name);
  return { ok: true, id };
}));
const speakerRow = (db, sid) => db.speakers.find(r => r.id === Number(sid)) || (() => { throw new Fail(404, "Speaker not found"); })();
route("PUT", "/api/admin/speakers/(\\d+)", true, (c, sid) => mutate(db => {
  const patch = cleanMap(SPEAKER, c.json(), db), row = speakerRow(db, sid), data = { ...row.data, ...patch };
  if (!data.name) throw new Fail(400, "The speaker needs a name");
  row.data = data; row.updated_at = now(); addLog(db, "admin", "speaker edited", data.name); return { ok: true };
}));
route("DELETE", "/api/admin/speakers/(\\d+)", true, (c, sid) => mutate(db => {
  const row = speakerRow(db, sid); db.speakers = db.speakers.filter(r => r !== row); addLog(db, "admin", "speaker deleted", row.data.name || ""); return { ok: true };
}));
const asset = (db, id) => db.media.find(m => m.id === id) || (() => { throw new Fail(404, "Image not found"); })();
route("POST", "/api/admin/media", true, async c => {
  const category = c.query.category || "Other Assets";
  if (!CATEGORIES.includes(category)) throw new Fail(400, "Unknown category");
  const data = await c.body(MAX_UPLOAD), img = await storeImage(data);
  return mutate(db => {
    const id = crypto.randomBytes(8).toString("hex"), name = (c.query.name || img.file).slice(0, 120);
    const row = { id, file: img.file, name, category, mime: img.mime, width: img.w, height: img.h, size: data.length, created_at: now() };
    db.media.push(row); addLog(db, "admin", "image uploaded", name); return { ok: true, asset: mediaPublic(row) };
  });
});
route("PUT", "/api/admin/media/([a-f0-9]{16})", true, async (c, id) => {
  const data = await c.body(MAX_UPLOAD), img = await storeImage(data);
  return mutate(db => {
    const r = asset(db, id); Object.assign(r, { file: img.file, mime: img.mime, width: img.w, height: img.h, size: data.length });
    addLog(db, "admin", "image replaced", r.name); return { ok: true, asset: mediaPublic(r) };   // the old file stays so earlier versions can be restored
  });
});
route("PATCH", "/api/admin/media/([a-f0-9]{16})", true, (c, id) => mutate(db => {
  const r = asset(db, id), b = c.json();
  const name = "name" in b ? clean("s", b.name, "name", db) : null, category = "category" in b ? clean("o:" + CATEGORIES.join(","), b.category, "category", db) : null;
  if (name) r.name = name; if (category) r.category = category;
  addLog(db, "admin", "image renamed", name || category || ""); return { ok: true };
}));
route("DELETE", "/api/admin/media/([a-f0-9]{16})", true, async (c, id) => {
  const file = await mutate(db => {
    const r = asset(db, id), used = mediaUsage(db)[id] || [];
    if (used.length && c.query.force !== "1") throw new Fail(409, "This image is in use: " + used.join("; "));
    for (const s of Object.keys(SCHEMA)) for (const [k, v] of Object.entries(db.settings[s])) if (v === id) db.settings[s][k] = "";
    for (const sp of db.speakers) if (sp.data.photo === id) sp.data.photo = "";
    db.media = db.media.filter(m => m !== r); addLog(db, "admin", "image deleted", r.name); return r.file;
  });
  await store.remove("media/" + file).catch(() => {});
  return { ok: true };
});
route("POST", "/api/admin/publish", true, c => mutate(db => {
  const body = c.json(), note = clean("s", body.note ?? "", "note", db), only = body.only ?? null;
  if (![null, "theme", "countdown"].includes(only)) throw new Fail(400, "Unknown section");
  let snap = draftSnapshot(db); const p = lastVersion(db);
  if (only) snap = { ...(p ? clone(p.snapshot) : emptyBase()), [only]: snap[only] };
  if (p && !changes(p.snapshot, snap).length) throw new Fail(409, "There is nothing new to publish");
  const id = db.nextVersion++;
  db.versions.push({ id, snapshot: snap, note, created_at: now(), by: "admin" });
  addLog(db, "admin", "published", `version ${id} ${note}`); PUBLIC_CACHE.db = null; return { ok: true, version: id };
}));
function loadDraft(db, snap) {
  const exists = new Set(db.media.map(m => m.id));
  for (const s of Object.keys(SCHEMA)) db.settings[s] = Object.fromEntries(Object.entries(snap[s] || DEFAULTS[s]).map(([k, v]) => [k, SCHEMA[s][k] === "m" && v && !exists.has(v) ? "" : v]));
  db.speakers = (snap.speakers || []).map(sp => {
    const data = Object.fromEntries(Object.entries(sp).filter(([k]) => k in SPEAKER)); if (data.photo && !exists.has(data.photo)) data.photo = "";
    return { id: sp.id, data, created_at: sp.created_at, updated_at: now() };
  });
  db.nextSpeaker = Math.max(db.nextSpeaker, ...db.speakers.map(r => r.id + 1));
}
route("POST", "/api/admin/discard", true, () => mutate(db => { const p = lastVersion(db); loadDraft(db, p ? p.snapshot : emptyBase()); addLog(db, "admin", "changes discarded"); return { ok: true }; }));
route("GET", "/api/admin/versions", true, async () => ({ versions: (await loadDb()).versions.slice(-100).reverse().map(v => ({ id: v.id, note: v.note, created_at: v.created_at, by_user: v.by })) }));
route("POST", "/api/admin/versions/(\\d+)/restore", true, (c, vid) => mutate(db => {
  const v = db.versions.find(x => x.id === Number(vid)); if (!v) throw new Fail(404, "Version not found");
  loadDraft(db, v.snapshot); addLog(db, "admin", "version restored to draft", `version ${vid}`); return { ok: true };
}));
route("GET", "/api/admin/log", true, async () => ({ log: (await loadDb()).log.slice(-200).reverse() }));
route("GET", "/api/admin/analytics", true, async c => analytics(await loadDb(), c.query));
route("GET", "/api/media/([a-f0-9]{32}\\.(?:jpg|png|webp))", false, async (c, file) => {
  const b = await store.read("media/" + file); if (!b) throw new Fail(404, "Not found");
  c.raw = { data: b, type: { jpg: "image/jpeg", png: "image/png", webp: "image/webp" }[file.split(".")[1]], headers: { "Cache-Control": "public, max-age=31536000, immutable", "Content-Security-Policy": "default-src 'none'" } };
});

// ------------------------------------------------------------------ HTTP glue
async function handle(req, res) {
  const url = new URL(req.url, "http://x"), h = req.headers, method = req.method === "HEAD" ? "GET" : req.method;
  const proto = h["x-forwarded-proto"], secure = process.env.COOKIE_SECURE === "1" || proto === "https";
  const c = { query: Object.fromEntries(url.searchParams), cookie: null, cache: "no-store", raw: null, consumed: false,
    header: n => h[n] || "", ip: (h["x-forwarded-for"] || "").split(",")[0].trim() || (req.socket && req.socket.remoteAddress) || "?",
    setCookie(v, age) { this.cookie = `iua_admin=${v}; Path=/api/admin; HttpOnly; SameSite=Strict; Max-Age=${age}` + (secure ? "; Secure" : ""); },
    sameOrigin() { const o = h.origin; if (o) { let host = ""; try { host = new URL(o).host; } catch { /* bad */ } if (host !== h.host) throw new Fail(403, "Cross-origin request refused"); } },
    async body(max) {
      const n = Number(h["content-length"] || 0);
      if (!Number.isFinite(n) || n < 0) throw new Fail(400, "Bad length");
      if (n > max) throw new Fail(413, `Too large (limit ${Math.floor(max / 1024)} KB)`);
      const chunks = []; let got = 0;
      for await (const ch of req) { got += ch.length; if (got > max) throw new Fail(413, `Too large (limit ${Math.floor(max / 1024)} KB)`); chunks.push(ch); }
      c.consumed = true; return Buffer.concat(chunks);
    },
  };
  let result, status = 200;
  try {
    if (!store) store = storeLib.create();
    if (!store) throw new Fail(503, "Storage is not connected (BLOB_READ_WRITE_TOKEN is missing)");
    c.auth = await loadAuth();
    if (!c.auth.admin && process.env.ADMIN_PASSWORD) { c.auth.admin = makeAdmin(process.env.ADMIN_PASSWORD); await saveAuth(c.auth); await mutate(db => addLog(db, "setup", "password set from environment")); }
    if (!url.pathname.startsWith("/api/")) throw new Fail(404, "Not found");
    // body must be read before json() is used: wrap into a sync accessor on demand
    let bodyBuf = null;
    const needsBody = method !== "GET" && !/^\/api\/admin\/media(\/|$)/.test(url.pathname) || false;
    if (needsBody) bodyBuf = await c.body(MAX_JSON);
    c.json = () => {
      if (!(h["content-type"] || "").startsWith("application/json")) throw new Fail(415, "JSON expected");
      try { const d = JSON.parse((bodyBuf || Buffer.alloc(0)).toString("utf8") || "{}"); if (!d || typeof d !== "object" || Array.isArray(d)) throw 0; return d; } catch { throw new Fail(400, "Bad JSON"); }
    };
    const authenticate = mutating => {
      const m = /(?:^|;\s*)iua_admin=([\w-]+)/.exec(h.cookie || ""), key = m && crypto.createHash("sha256").update(m[1]).digest("hex"), s = key && c.auth.sessions[key], t = now();
      if (!s || t - s.created > SESSION_MAX / 1000 || t - s.seen > SESSION_IDLE / 1000) throw new Fail(401, "Please sign in");
      if (mutating) {
        c.sameOrigin();
        const a = Buffer.from(h["x-csrf-token"] || ""), b = Buffer.from(s.csrf);
        if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) throw new Fail(403, "Security token missing or wrong. Reload the page.");
      }
      c.session = s; c.sessionKey = key;
      return t - s.seen > 60 ? (s.seen = t, saveAuth(c.auth)) : null;       // idle clock moves at most once a minute (one storage write)
    };
    let hit = false;
    for (const [m, pattern, auth, fn] of ROUTES) {
      const f = m === method && pattern.exec(url.pathname);
      if (!f) continue;
      hit = true;
      if (auth) await authenticate(method !== "GET");
      result = await fn(c, ...f.slice(1)); break;
    }
    if (!hit) { if (url.pathname.startsWith("/api/admin/")) await authenticate(method !== "GET"); throw new Fail(404, "Not found"); }
  } catch (e) {
    if (e instanceof Fail) status = e.status, result = { error: e.message };
    else { console.error(`error on ${url.pathname}: ${e && e.name}: ${e && e.message}`); status = 500; result = { error: "Server error" }; }
  }
  const out = c.raw ? c.raw.data : Buffer.from(JSON.stringify(result));
  const headers = { "Content-Type": c.raw ? c.raw.type : "application/json; charset=utf-8", "Content-Length": out.length, "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin", "X-Frame-Options": "SAMEORIGIN", "Cache-Control": status === 200 ? c.cache : "no-store", ...(c.raw ? c.raw.headers : {}) };
  if (secure) headers["Strict-Transport-Security"] = "max-age=31536000";
  if (c.cookie) headers["Set-Cookie"] = c.cookie;
  res.writeHead(status, headers);
  res.end(req.method === "HEAD" ? undefined : out);
}
module.exports = { handle, _reset() { store = null; } };
