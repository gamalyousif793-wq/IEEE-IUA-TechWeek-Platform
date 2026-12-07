"use strict";
// Storage adapter. Production: private Vercel Blob store (official @vercel/blob SDK, token from env, never sent to the browser).
// Tests / local: plain files in DATA_DIR.  Interface: read(path) -> Buffer|null, write(path, buf, type), remove(path), list(prefix) -> [path]
const fs = require("fs");
const path = require("path");

function local(dir) {
  const full = p => {
    const f = path.resolve(dir, p);
    if (!f.startsWith(path.resolve(dir) + path.sep)) throw new Error("bad path");
    return f;
  };
  return {
    kind: "local",
    async read(p) { try { return fs.readFileSync(full(p)); } catch (e) { if (e.code === "ENOENT") return null; throw e; } },
    async write(p, buf) { const f = full(p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, buf); },
    async remove(p) { try { fs.unlinkSync(full(p)); } catch (e) { if (e.code !== "ENOENT") throw e; } },
    async list(prefix) {
      const out = [], root = path.resolve(dir);
      (function walk(d) {
        if (!fs.existsSync(d)) return;
        for (const n of fs.readdirSync(d, { withFileTypes: true })) {
          const f = path.join(d, n.name);
          n.isDirectory() ? walk(f) : out.push(path.relative(root, f).split(path.sep).join("/"));
        }
      })(root);
      return out.filter(p => p.startsWith(prefix));
    },
  };
}

function blob() {
  let sdk;
  const load = async () => sdk || (sdk = await import("@vercel/blob"));
  return {
    kind: "blob",
    async read(p) {
      const { get } = await load();
      const r = await get(p, { access: "private", useCache: false });
      if (!r || r.statusCode !== 200 || !r.stream) return null;
      return Buffer.from(await new Response(r.stream).arrayBuffer());
    },
    async write(p, buf, type) {
      const { put } = await load();
      await put(p, buf, { access: "private", allowOverwrite: true, addRandomSuffix: false, contentType: type || "application/octet-stream", cacheControlMaxAge: 60 });
    },
    async remove(p) { const { del } = await load(); await del(p); },
    async list(prefix) {
      const { list } = await load();
      const out = []; let cursor;
      do {
        const r = await list({ prefix, cursor, limit: 1000 });
        out.push(...r.blobs.map(b => b.pathname)); cursor = r.hasMore ? r.cursor : undefined;
      } while (cursor);
      return out;
    },
  };
}

function create() {
  if (process.env.DATA_DIR) return local(process.env.DATA_DIR);
  if (process.env.BLOB_READ_WRITE_TOKEN) return blob();
  return null;
}
module.exports = { create, local };
