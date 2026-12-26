// Компьютер болон Render дээр ажиллах сервер. Нэмэлт сан суулгах шаардлагагүй.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { MAX_UPLOAD, access, decode, handle } from "./lib/core.mjs";
import { PUBLIC_UPLOAD } from "./lib/quota.mjs";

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
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".woff2": "font/woff2", ".svg": "image/svg+xml", ".mp3": "audio/mpeg", ".jpg": "image/jpeg",
};

const safeDecode = (p) => { try { return decodeURIComponent(p); } catch { return "404"; } };

createServer(async (req, res) => {
  const path = new URL(req.url, "http://localhost").pathname;
  const api = path.match(/^\/api\/(speak|write|voices|transcribe)$/);
  if (api) {
    const chunks = [];
    // Кодгүй хүний том файлыг санах ойд хадгалахгүй; handle 401 буцаана.
    const upload = api[1] === "transcribe";
    let keep = true, max = upload ? MAX_UPLOAD : 100_000;
    if (upload) { try { if (access(decode(req.headers["x-access-code"]), env, !online) === "guest") max = PUBLIC_UPLOAD; } catch { keep = false; } }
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
    const out = await handle(api[1], request, env, !online, String(req.headers["cf-connecting-ip"] || String(req.headers["x-forwarded-for"] || "").split(",")[0] || req.socket.remoteAddress).trim());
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
