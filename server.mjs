// Компьютер болон Render дээр ажиллах сервер. Нэмэлт сан суулгах шаардлагагүй.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { MAX_UPLOAD, access, decode, handle } from "./lib/core.mjs";
import { PUBLIC_UPLOAD, take } from "./lib/quota.mjs";
import { PACKS, accountOf, order, paymentsOn, settle, spendOne } from "./lib/pay.mjs";

const root = fileURLToPath(new URL(".", import.meta.url));
const pub = join(root, "public");
const env = { ...process.env };
if (existsSync(join(root, ".env"))) {
  for (const line of readFileSync(join(root, ".env"), "utf8").replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (m && m[2]) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
// Render өөрөө RENDER=true гэж өгдөг. Тэнд хандах код заавал шаардана.
const online = Boolean(env.RENDER);
const port = Number(env.PORT) || 8787;
const types = {
  ".mjs": "text/javascript; charset=utf-8", ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".woff2": "font/woff2", ".svg": "image/svg+xml", ".mp3": "audio/mpeg", ".jpg": "image/jpeg",
};

const safeDecode = (p) => { try { return decodeURIComponent(p); } catch { return "404"; } };

const site = (env.RENDER_EXTERNAL_URL || `http://localhost:${port}`).replace(/\/$/, "");
const ipOf = (req) => String(req.headers["cf-connecting-ip"] || String(req.headers["x-forwarded-for"] || "").split(",")[0] || req.socket.remoteAddress).trim();
const send = (res, status, data) => res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }).end(JSON.stringify(data));

// Багц худалдааны хүсэлтүүд
async function shop(req, res, url) {
  const on = paymentsOn(env), code = decode(req.headers["x-access-code"]);
  try {
    if (url.pathname === "/api/packs") {
      if (!on) return send(res, 200, { on: false });
      const mine = await accountOf(code, env);
      return send(res, 200, { on: true, packs: PACKS, left: mine ? mine.left : null });
    }
    if (!on) return send(res, 404, { error: "Багц худалдаа нээгдээгүй байна." });
    if (url.pathname === "/api/qpay/callback") {
      await settle(url.searchParams.get("no"), env).catch((e) => console.error("callback", e.message));
      return res.writeHead(200, { "Content-Type": "text/plain" }).end("SUCCESS");
    }
    if (url.pathname === "/api/order" && req.method === "GET") return send(res, 200, await settle(url.searchParams.get("no"), env));
    if (url.pathname === "/api/order" && req.method === "POST" && /^application\/json/i.test(req.headers["content-type"] || "")) {
      let raw = "";
      for await (const c of req) { raw += c; if (raw.length > 1000) return send(res, 413, { error: "Хүсэлт хэт том байна." }); }
      let body; try { body = JSON.parse(raw); } catch { body = {}; }
      if (typeof take("order", ipOf(req)) === "string") return send(res, 429, { error: "Хэт олон захиалга үүсгэлээ. Маргааш дахин оролдоно уу." });
      return send(res, 200, await order(body?.pack, code, env, site));
    }
    return send(res, 405, { error: "Хүсэлт буруу байна." });
  } catch (e) {
    if (!e.status) console.error(e);
    return send(res, e.status || 500, { error: e.status ? e.message : "Серверт алдаа гарлаа. Дахин оролдоно уу." });
  }
}

// Оруулсан кодыг хадгалахаас өмнө шалгана.
async function checkCode(req, res) {
  req.resume();
  if (req.method !== "POST") return send(res, 405, { error: "Хүсэлт буруу байна." });
  const back = take("code", ipOf(req)), code = decode(req.headers["x-access-code"]);
  if (typeof back === "string") return send(res, 429, { error: "Хэт олон удаа буруу оролдлоо. Маргааш дахин оролдоно уу." });
  try {
    if (access(code, env, !online) === "full") { back(); return send(res, 200, { ok: true }); }
    if (paymentsOn(env) && await accountOf(code, env)) { back(); return send(res, 200, { ok: true }); }
  } catch (e) {
    if (e.status !== 401) { back(); return send(res, e.status || 500, { error: e.status ? e.message : "Серверт алдаа гарлаа. Дахин оролдоно уу." }); }
  }
  return send(res, 401, { error: "Код буруу байна. Том, жижиг үсэг, гарын хэлээ (кирилл, латин) шалгана уу." });
}

createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost"), path = url.pathname;
  if (path === "/api/code") return checkCode(req, res);
  if (/^\/api\/(packs|order|qpay\/callback)$/.test(path)) return shop(req, res, url);
  const api = path.match(/^\/api\/(speak|write|voices|transcribe|translate)$/);
  if (api) {
    const chunks = [];
    let pay = null;
    if (paymentsOn(env)) {
      try { pay = { account: await accountOf(decode(req.headers["x-access-code"]), env), spend: (id) => spendOne(id, env) }; }
      catch (e) { req.resume(); return send(res, e.status || 500, { error: e.message }); }
    }
    // Кодгүй хүний том файлыг санах ойд хадгалахгүй; handle 401 буцаана.
    const upload = api[1] === "transcribe";
    let keep = true, max = upload ? MAX_UPLOAD : 100_000;
    if (upload && !pay?.account) { try { if (access(decode(req.headers["x-access-code"]), env, !online) === "guest") max = PUBLIC_UPLOAD; } catch { keep = false; } }
    let size = 0;
    for await (const c of req) {
      size += c.length;
      if (size > max) {
        res.writeHead(413, { "Content-Type": "application/json; charset=utf-8", Connection: "close" });
        return res.end(JSON.stringify({ error: `Бичлэг хэт том байна. ${Math.round(max / 1e6)} MB хүртэл оруулна уу.` }));
      }
      if (keep) chunks.push(c);
    }
    const request = new Request(`http://localhost${path}`, {
      method: req.method,
      headers: Object.entries(req.headers).filter(([, v]) => typeof v === "string"),
      body: req.method === "POST" ? Buffer.concat(chunks) : undefined,
    });
    const out = await handle(api[1], request, env, !online, ipOf(req), pay);
    res.writeHead(out.status, Object.fromEntries(out.headers));
    return res.end(Buffer.from(await out.arrayBuffer()));
  }
  const file = normalize(join(pub, path === "/" ? "index.html" : safeDecode(path)));
  if (!file.startsWith(pub + sep)) return res.writeHead(403).end();
  try {
    const data = await readFile(file);
    res.writeHead(200, { "Content-Type": types[extname(file)] || "application/octet-stream" }).end(data);
  } catch {
    res.writeHead(404).end("Not found");
  }
}).listen(port, online ? "0.0.0.0" : "127.0.0.1", () => {
  console.log(`Zarlan: http://localhost:${port}`);
  if (!env.ELEVENLABS_API_KEY) console.log("ELEVENLABS_API_KEY is empty.");
});
