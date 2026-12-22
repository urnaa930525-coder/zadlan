// Зарлан: дуу хоолойг Чимэгэ, зохиолыг Gemini бэлдэнэ.
// Netlify функц болон server.mjs хоёулаа энэ файлыг ашиглана.

import { createHash, timingSafeEqual } from "node:crypto";

export const MAX_CHARS = 600;
const CHUNK = 200; // Чимэгэгийн нэг дуудалт 200 тэмдэгт
const TEXT_MODEL = "gemini-3.8-flash";

const VOICES = new Set([
  "FEMALE1v2", "FEMALE2v2", "FEMALE3v2", "FEMALE4v2", "FEMALE5v2",
  "MALE1v2", "MALE2v2", "MALE3v2", "MALE4v2",
]);
const SPEEDS = new Set(["0.85", "1", "1.15"]);

export class AppError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function decode(v) {
  try { return decodeURIComponent(v || ""); } catch { return ""; }
}

function sameCode(a, b) {
  const h = (s) => createHash("sha256").update(String(s)).digest();
  return timingSafeEqual(h(a), h(b));
}

// Нийтийн сайт дээр хандах кодгүй бол ажиллахгүй: API зардлыг хамгаална.
export function checkAccess(code, env, isLocal) {
  if (!env.ACCESS_CODE) {
    if (isLocal) return;
    throw new AppError(503, "ACCESS_CODE тохируулаагүй байна. Render-ийн Environment хэсэгт нэмээд хадгална уу.");
  }
  if (!code || !sameCode(code, env.ACCESS_CODE)) {
    throw new AppError(401, "Хандах код буруу байна.");
  }
}

async function gemini(payload, env) {
  if (!env.GEMINI_API_KEY) {
    throw new AppError(503, "GEMINI_API_KEY тохируулаагүй байна. Render-ийн Environment хэсэгт нэмээд хадгална уу.");
  }
  const base = env.GEMINI_BASE_URL || "https://generativelanguage.googleapis.com";
  let res;
  try {
    res = await fetch(`${base}/v1beta/interactions`, {
      method: "POST",
      headers: { "x-goog-api-key": env.GEMINI_API_KEY, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(55_000),
    });
  } catch (e) {
    if (e.name === "TimeoutError") throw new AppError(504, "Gemini хэт удаан хариулж байна. Текстээ богиносгоод дахин оролдоно уу.");
    throw new AppError(502, "Gemini-тэй холбогдож чадсангүй. Интернэтээ шалгана уу.");
  }
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    console.error("Gemini", res.status, detail.slice(0, 800));
    if (res.status === 429) throw new AppError(429, "Gemini-гийн хязгаарт хүрлээ. Түр хүлээгээд дахин оролдоно уу.");
    if (res.status === 401 || res.status === 403 || /api key/i.test(detail)) {
      throw new AppError(502, "Gemini API түлхүүр буруу эсвэл эрхгүй байна.");
    }
    throw new AppError(502, `Gemini алдаа өглөө (${res.status}). Дахин оролдоно уу.`);
  }
  return res.json();
}

function outputs(json, type) {
  return (json.steps || [])
    .filter((s) => s.type === "model_output")
    .flatMap((s) => s.content || [])
    .filter((c) => c.type === type);
}

function str(v, max) {
  return String(v ?? "").trim().slice(0, max);
}

function voiceOf(v) {
  if (!VOICES.has(v)) throw new AppError(400, "Ийм хоолой алга. Хуудсаа шинэчилээд дахин сонгоно уу.");
  return v;
}

async function chimege(route, text, env, headers = {}) {
  if (!env.CHIMEGE_TOKEN) {
    throw new AppError(503, "CHIMEGE_TOKEN тохируулаагүй байна. Render-ийн Environment хэсэгт нэмээд хадгална уу.");
  }
  const base = env.CHIMEGE_BASE_URL || "https://api.chimege.com";
  let res;
  try {
    res = await fetch(`${base}/v1.2/${route}`, {
      method: "POST",
      headers: { "Content-Type": "text/plain; charset=utf-8", Token: env.CHIMEGE_TOKEN, ...headers },
      body: text,
      signal: AbortSignal.timeout(30_000),
    });
  } catch (e) {
    if (e.name === "TimeoutError") throw new AppError(504, "Чимэгэ хэт удаан хариулж байна. Дахин оролдоно уу.");
    throw new AppError(502, "Чимэгэтэй холбогдож чадсангүй. Дахин оролдоно уу.");
  }
  if (res.ok) return res;
  console.error("Chimege", route, res.status, (await res.text().catch(() => "")).slice(0, 500));
  if (res.status === 403) throw new AppError(502, "Чимэгэгийн токен буруу, эсвэл эрх нь дууссан байна.");
  if (res.status === 400) throw new AppError(400, "Чимэгэ энэ текстийг уншиж чадсангүй. Гадаад үг, тусгай тэмдэгтээ кириллээр бичээд дахин оролдоно уу.");
  if (res.status === 503 || res.status === 429) throw new AppError(503, "Чимэгэгийн сервер завгүй байна. Түр хүлээгээд дахин оролдоно уу.");
  throw new AppError(502, `Чимэгэ алдаа өглөө (${res.status}). Дахин оролдоно уу.`);
}

// Өгүүлбэрээр, шаардвал үгээр нь 200 тэмдэгтээс хэтрэхгүй хэсгүүдэд хуваана.
export function split(text, max = CHUNK) {
  const out = [];
  let cur = "";
  const add = (piece) => {
    if (cur && cur.length + 1 + piece.length > max) { out.push(cur); cur = ""; }
    cur = cur ? `${cur} ${piece}` : piece;
  };
  for (const sentence of text.replace(/\s+/g, " ").trim().match(/[^.!?…]+[.!?…]*/g) || []) {
    const t = sentence.trim();
    if (!t) continue;
    if (t.length <= max) add(t);
    else for (const word of t.split(" ")) for (let i = 0; i < word.length; i += max) add(word.slice(i, i + max));
  }
  if (cur) out.push(cur);
  return out;
}

// Тоо, латин үсэг, тусгай тэмдэгттэй бол Чимэгэгийн засварлагчаар үгээр задлуулна.
async function clean(text, env) {
  if (!/[^А-Яа-яЁёӨөҮү\s.,!?:;"'()…-]/.test(text)) return text;
  const parts = [];
  for (const piece of split(text)) parts.push((await (await chimege("normalize-text", piece, env)).text()).trim());
  return parts.join(" ");
}

function readWav(buf) {
  if (buf.length < 44 || buf.toString("latin1", 0, 4) !== "RIFF") throw new AppError(502, "Чимэгэ дуу буцаасангүй. Дахин оролдоно уу.");
  let fmt = null;
  for (let o = 12; o + 8 <= buf.length;) {
    const id = buf.toString("latin1", o, o + 4), size = buf.readUInt32LE(o + 4);
    if (id === "fmt ") fmt = { channels: buf.readUInt16LE(o + 10), rate: buf.readUInt32LE(o + 12), bits: buf.readUInt16LE(o + 22) };
    if (id === "data" && fmt) {
      if (fmt.bits !== 16) throw new AppError(502, "Дууны формат танигдсангүй.");
      const end = Math.min(o + 8 + size, buf.length);
      return { ...fmt, data: buf.subarray(o + 8, end - ((end - o - 8) % 2)) };
    }
    o += 8 + size + (size & 1);
  }
  throw new AppError(502, "Чимэгэ хоосон дуу буцаалаа. Дахин оролдоно уу.");
}

function joinWav(parts) {
  const { rate, channels } = parts[0];
  const pause = Buffer.alloc(Math.round(rate * 0.22) * 2 * channels);
  const data = Buffer.concat(parts.flatMap((p, i) => (i ? [pause, p.data] : [p.data])));
  const h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + data.length, 4); h.write("WAVEfmt ", 8);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(channels, 22);
  h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * channels * 2, 28);
  h.writeUInt16LE(channels * 2, 32); h.writeUInt16LE(16, 34);
  h.write("data", 36); h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

// "1:" ба "2:" мөрүүдийг хүн тус бүрээр ялгана. Тэмдэггүй мөр өмнөх хүнийх.
function turnsOf(text) {
  const turns = [];
  let who = "1";
  for (const line of text.split(/\n+/)) {
    const m = line.trim().match(/^([12])\s*[:.)]\s*(.*)$/);
    if (m) who = m[1];
    const said = (m ? m[2] : line).trim();
    if (said) turns.push({ who, said });
  }
  return turns;
}

export async function synthesize(body, env) {
  const text = String(body.text ?? "").trim();
  if (!text) throw new AppError(400, "Уншуулах текстээ бичнэ үү.");
  if (text.length > MAX_CHARS) throw new AppError(400, `Текст ${MAX_CHARS} тэмдэгтээс хэтэрлээ.`);
  const speed = SPEEDS.has(String(body.speed)) ? String(body.speed) : "1";
  let turns = [{ voice: voiceOf(body.voice), said: text }];
  if (body.mode === "dialogue") {
    const second = voiceOf(body.voice2);
    const lines = turnsOf(text);
    if (new Set(lines.map((t) => t.who)).size < 2) {
      throw new AppError(400, "Хоёр хүний яриа бол мөр бүрийг 1: эсвэл 2: гэж эхлүүлнэ үү.");
    }
    if (lines.length > 12) throw new AppError(400, "Яриа 12 мөрөөс хэтэрлээ. Богиносгоно уу.");
    turns = lines.map((t) => ({ voice: t.who === "1" ? body.voice : second, said: t.said }));
  }
  const parts = [];
  for (const turn of turns) {
    for (const piece of split(await clean(turn.said, env))) {
      const res = await chimege("synthesize", piece, env, { "voice-id": turn.voice, speed, "sample-rate": "22050" });
      parts.push(readWav(Buffer.from(await res.arrayBuffer())));
    }
  }
  if (!parts.length) throw new AppError(400, "Уншуулах үг олдсонгүй.");
  return joinWav(parts);
}

const WRITE_RULES = `Чи монгол хэлний радио, Reels-ийн рекламын зохиолч.
Зөвхөн чангаар унших текстийг буцаа: гарчиг, тайлбар, хашилт, эможи, тэмдэглэгээ бүү нэм.
Зөвхөн өгсөн мэдээллийг ашигла. Үнэ, хямдрал, хугацаа, чанарын баталгааг өөрөөсөө бүү зохио.
Эхний өгүүлбэр анхаарал татна, сүүлийн өгүүлбэр юу хийхийг хэлнэ.
Богино, ярианы өгүүлбэр хэрэглэ. "Хамгийн", "№1" зэрэг нотлогдоогүй үг бүү хэрэглэ.
Тоо, хувь, мөнгөн дүн, утасны дугаарыг үгээр бич: 20% -> хорин хувь. Утасны дугаарыг хоёр хоёр оронгоор унш.`;

export async function write(body, env) {
  let system, input;
  if (body.task === "normalize") {
    const source = str(body.text, MAX_CHARS);
    if (!source) throw new AppError(400, "Эхлээд текстээ бичнэ үү.");
    const lines = [];
    for (const line of source.split("\n").slice(0, 20)) {
      const m = line.match(/^(\s*[12]\s*[:.)]\s*)?(.*)$/);
      const mark = body.mode === "dialogue" ? m[1] || "" : "";
      const said = mark ? m[2] : line;
      lines.push(mark + (said.trim() ? await clean(said, env) : ""));
    }
    return lines.join("\n");
  } else {
    const product = str(body.product, 120);
    if (!product) throw new AppError(400, "Бүтээгдэхүүн, үйлчилгээнийхээ нэрийг бичнэ үү.");
    const secs = [10, 20, 30].includes(Number(body.seconds)) ? Number(body.seconds) : 20;
    system = WRITE_RULES;
    input = [
      `Бүтээгдэхүүн: ${product}`,
      `Санал, давуу тал: ${str(body.offer, 300) || "өгөөгүй"}`,
      `Уриалга, холбоо барих: ${str(body.contact, 120) || "өгөөгүй"}`,
      `Урт: ойролцоогоор ${secs * 11} тэмдэгт, ${secs} секунд. ${MAX_CHARS} тэмдэгтээс хэтрэхгүй.`,
    ].join("\n");
  }
  const json = await gemini({ model: TEXT_MODEL, system_instruction: system, input }, env);
  const text = outputs(json, "text").map((c) => c.text).join("").trim();
  if (!text) throw new AppError(502, "Gemini текст буцаасангүй. Дахин оролдоно уу.");
  return text;
}

// Request -> Response. Хоёр орчинд хоёуланд нь ажиллана.
export async function handle(route, request, env, isLocal = false) {
  const json = (status, data) =>
    new Response(JSON.stringify(data), {
      status,
      headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
    });
  try {
    if (request.method !== "POST") throw new AppError(405, "Зөвхөн POST хүсэлт авна.");
    if (!/^application\/json/i.test(request.headers.get("content-type") || "")) throw new AppError(415, "JSON хүсэлт шаардлагатай.");
    checkAccess(decode(request.headers.get("x-access-code")), env, isLocal);
    const raw = await request.text();
    if (raw.length > 20_000) throw new AppError(413, "Хүсэлт хэт том байна.");
    let body;
    try { body = JSON.parse(raw); } catch { throw new AppError(400, "Хүсэлт буруу байна."); }
    if (!body || typeof body !== "object") throw new AppError(400, "Хүсэлт буруу байна.");
    if (route === "write") return json(200, { text: await write(body, env) });
    const wav = await synthesize(body, env);
    return new Response(wav, { headers: { "Content-Type": "audio/wav", "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof AppError) return json(e.status, { error: e.message });
    console.error(e);
    return json(500, { error: "Серверт алдаа гарлаа. Дахин оролдоно уу." });
  }
}
