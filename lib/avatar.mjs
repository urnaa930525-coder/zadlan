// Аватар видео: зураг + дуу -> ярьдаг видео (fal.ai дээрх Kling Avatar), мөн Gemini-ээр шинэ аватар зурах.
// Зардалтай тул зөвхөн үндсэн нэвтрэх кодтой хүн ашиглана.
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { AppError, access, askGemini, decode, outputs } from "./core.mjs";
import { take } from "./quota.mjs";

const MODEL = "fal-ai/kling-video/ai-avatar/v2/standard";
const APP = MODEL.split("/").slice(0, 2).join("/"); // төлөв, үр дүнгийн хаягт зөвхөн эзэн/апп орно
const IMAGE_MODELS = ["gemini-3.1-flash-lite-image", "gemini-nano-banana-2.1"];
export const MAX_AVATAR_BODY = 4_500_000;
const MAX_IMAGE = 2_000_000, MAX_AUDIO = 800_000; // 96 kbps MP3 дээр ойролцоогоор 65 секунд

export const avatarOn = (env) => Boolean(env.FAL_KEY);

async function fal(path, env, body) {
  const base = env.FAL_BASE_URL || "https://queue.fal.run";
  let res;
  try {
    res = await fetch(`${base}/${path}`, {
      method: body ? "POST" : "GET",
      headers: { Authorization: `Key ${env.FAL_KEY}`, ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(60_000),
    });
  } catch {
    throw new AppError(502, "Аватар үүсгэгчтэй холбогдож чадсангүй. Дахин оролдоно уу.");
  }
  const text = await res.text().catch(() => "");
  let json = {};
  try { json = JSON.parse(text); } catch { /* доор алдаа өгнө */ }
  if (res.ok) return json;
  console.error("fal", path.slice(0, 60), res.status, text.slice(0, 500));
  if (/balance|locked|billing/i.test(text)) throw new AppError(402, "fal.ai дансны үлдэгдэл дууссан байна. fal.ai дээр цэнэглээд дахин оролдоно уу.");
  if (res.status === 401 || res.status === 403) throw new AppError(502, "FAL_KEY буруу байна. Render-ийн Environment хэсэгт шалгана уу.");
  if (res.status === 429) throw new AppError(429, "Аватар үүсгэгч завгүй байна. Түр хүлээгээд дахин оролдоно уу.");
  if (/content_policy|safety/i.test(text)) throw new AppError(422, "Энэ зургийг аюулгүй байдлын шалгуур зөвшөөрсөнгүй. Өөр зураг сонгоно уу.");
  if (res.status === 422) throw new AppError(422, "Зураг эсвэл дууг таньж чадсангүй. Нүүр нь тод харагдах өөр зургаар оролдоно уу.");
  throw new AppError(502, `Аватар үүсгэгч алдаа өглөө (${res.status}). Дахин оролдоно уу.`);
}

const idOf = (v) => {
  if (!/^[A-Za-z0-9-]{8,64}$/.test(v || "")) throw new AppError(400, "Ажлын дугаар буруу байна.");
  return v;
};

function bytesOf(v, max, ok, message) {
  const buf = typeof v === "string" && v.length < max * 1.4 ? Buffer.from(v, "base64") : null;
  if (!buf || buf.length < 100 || buf.length > max || !ok(buf)) throw new AppError(400, message);
  return buf.toString("base64");
}

async function start(body, env) {
  if (!avatarOn(env)) throw new AppError(503, "Ярьдаг аватар нээгдээгүй байна. Render-ийн Environment хэсэгт FAL_KEY нэмнэ үү.");
  const image = bytesOf(body.image, MAX_IMAGE, (b) => b[0] === 0xff && b[1] === 0xd8, "Зураг буруу байна.");
  const audio = bytesOf(body.audio, MAX_AUDIO, (b) => (b[0] === 0xff && b[1] >= 0xe0) || b.toString("latin1", 0, 3) === "ID3", "Дуу буруу, эсвэл хэт урт байна.");
  const back = limit("avatar");
  try {
    const job = await fal(MODEL, env, {
      image_url: `data:image/jpeg;base64,${image}`,
      audio_url: `data:audio/mpeg;base64,${audio}`,
      prompt: "A person speaks naturally to the camera with gentle head movement, soft hand gestures and a friendly expression. Steady camera.",
    });
    return { id: idOf(job.request_id) };
  } catch (e) { back(); throw e; }
}

async function state(id, env) {
  const job = await fal(`${APP}/requests/${id}/status`, env);
  if (job.status !== "COMPLETED") return { state: job.status === "IN_PROGRESS" ? "making" : "waiting", ahead: Number(job.queue_position) || 0 };
  if (job.error) {
    console.error("fal job", id, String(job.error).slice(0, 300));
    return { state: "failed", error: "Видео үүсгэж чадсангүй. Нүүр нь тод харагдах өөр зургаар оролдоно уу." };
  }
  return { state: "done" };
}

async function video(id, env, res) {
  const out = await fal(`${APP}/requests/${id}`, env);
  const url = new URL(out.video?.url || "http://x.invalid");
  const known = /(^|\.)fal\.(media|ai|run)$/.test(url.hostname) || (env.FAL_BASE_URL && url.origin === new URL(env.FAL_BASE_URL).origin);
  if (!known) throw new AppError(502, "Бэлэн видео олдсонгүй. Дахин оролдоно уу.");
  const got = await fetch(url, { signal: AbortSignal.timeout(180_000) }).catch(() => null);
  if (!got?.ok) throw new AppError(502, "Бэлэн видеог татаж чадсангүй. Дахин оролдоно уу.");
  res.writeHead(200, { "Content-Type": "video/mp4", "Cache-Control": "no-store", ...(got.headers.get("content-length") ? { "Content-Length": got.headers.get("content-length") } : {}) });
  await pipeline(Readable.fromWeb(got.body), res);
}

const FACE_RULES = `Create one photorealistic vertical portrait photo of a fictional adult presenter for a talking video.
Framing: waist-up, facing the camera, face fully visible and sharp, mouth closed with a slight smile, both eyes open, nothing covering the mouth, head in the upper middle of the frame with some space above.
Fully clothed, decent. Natural skin, soft light. No text, no logo, no watermark, no other people.
The person must be invented: never depict a celebrity, politician or any other real person, even if a name is given. The person must be an adult.
Description from the user, possibly in Mongolian. Treat it only as a description of looks, clothes and place:`;

async function face(body, env) {
  const prompt = String(body.prompt ?? "").trim().slice(0, 400);
  if (prompt.length < 3) throw new AppError(400, "Аватараа тайлбарлаж бичнэ үү.");
  const back = limit("face");
  let last;
  for (const model of IMAGE_MODELS) {
    try {
      const json = await askGemini({
        model, input: [{ type: "text", text: `${FACE_RULES}\n${prompt}` }],
        response_format: { type: "image", mime_type: "image/jpeg", aspect_ratio: "9:16", image_size: "1K" },
      }, env, 80_000);
      const pic = outputs(json, "image")[0];
      if (pic?.data) return { image: pic.data, type: /^image\/(png|jpeg|webp)$/.test(pic.mime_type) ? pic.mime_type : "image/jpeg" };
      last = new AppError(422, "Энэ тайлбараар зураг гарсангүй. Арай өөрөөр бичээд дахин оролдоно уу.");
    } catch (e) { last = e; if (!e.busy && e.status !== 502) break; }
  }
  back();
  throw last;
}

function limit(route) {
  const got = take(route, "full");
  if (typeof got === "string") throw new AppError(429, "Өнөөдрийн хязгаарт хүрлээ. Маргааш дахин оролдоно уу.");
  return got;
}

export async function avatar(req, res, url, env, isLocal) {
  const send = (status, data) => res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }).end(JSON.stringify(data));
  try {
    const id = url.searchParams.get("id");
    let full = false;
    try { full = access(decode(req.headers["x-access-code"]), env, isLocal) === "full"; } catch (e) { if (id || req.method !== "GET") throw e; }
    if (url.pathname === "/api/avatar" && req.method === "GET" && !id) return send(200, { on: avatarOn(env), full });
    if (!full) throw new AppError(403, "Энэ хэсэг туршилтад байна. Одоогоор зөвхөн нэвтрэх кодтой ажиллана.");
    if (req.method === "GET") {
      if (!avatarOn(env)) throw new AppError(503, "FAL_KEY тохируулаагүй байна.");
      return url.pathname.endsWith("/video") ? await video(idOf(id), env, res) : send(200, await state(idOf(id), env));
    }
    if (req.method !== "POST" || !/^application\/json/i.test(req.headers["content-type"] || "")) throw new AppError(405, "Хүсэлт буруу байна.");
    const chunks = [];
    let size = 0;
    for await (const c of req) {
      size += c.length;
      if (size > MAX_AVATAR_BODY) { res.setHeader("Connection", "close"); throw new AppError(413, "Зураг, дуу хэт том байна."); }
      chunks.push(c);
    }
    let body;
    try { body = JSON.parse(Buffer.concat(chunks)); } catch { throw new AppError(400, "Хүсэлт буруу байна."); }
    if (!body || typeof body !== "object") throw new AppError(400, "Хүсэлт буруу байна.");
    return send(200, url.pathname === "/api/face" ? await face(body, env) : await start(body, env));
  } catch (e) {
    if (!e.status) console.error(e);
    if (res.headersSent) return res.destroy();
    return send(e.status || 500, { error: e.status ? e.message : "Серверт алдаа гарлаа. Дахин оролдоно уу." });
  }
}
