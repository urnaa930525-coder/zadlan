// Зарлан: Gemini-тэй ярьдаг бүх логик энд байна.
// Netlify функц болон локал сервер хоёулаа энэ файлыг ашиглана.
// Өөр хөдөлгүүр (Chimege гэх мэт) нэмэх бол synthesize() функцийг солино.

import { createHash, timingSafeEqual } from "node:crypto";

export const MAX_CHARS = 600;
const TTS_MODEL = "gemini-3.8-flash-tts";
const TEXT_MODEL = "gemini-3.8-flash";

const VOICES = new Set([
  "Sulafat", "Laomedeia", "Leda", "Kore", "Achernar",
  "Puck", "Charon", "Fenrir", "Achird", "Algieba",
]);

const STYLES = {
  warm: "warm, friendly and natural, like talking to a neighbour",
  energetic: "energetic, upbeat radio commercial, clear and fast-moving",
  calm: "calm, slow and reassuring",
  premium: "low, confident and elegant, like a luxury brand film",
  whisper: "whispered, intimate, sharing a secret",
  news: "neutral, precise news presenter",
};

// Хүүхдийн дүр: насанд хүрсэн хоолойд хүүхдийн уншлага зааж өгнө. Бодит хүүхдийн хоолой хуулаагүй.
const CHILDREN = {
  "child-girl": { voice: "Leda", as: "the voice of a cheerful seven-year-old girl, high-pitched, light and playful" },
  "child-boy": { voice: "Puck", as: "the voice of a lively eight-year-old boy, high-pitched, bright and curious" },
};
const CHILD_STYLES = {
  warm: "friendly and sweet", energetic: "excited and laughing", calm: "calm, telling a story",
  whisper: "playfully whispering about a surprise party",
};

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

function directionFor(id, style) {
  const child = Object.hasOwn(CHILDREN, id) ? CHILDREN[id] : null;
  return child ? `${child.as}, ${CHILD_STYLES[style] || CHILD_STYLES.warm}` : (Object.hasOwn(STYLES, style) ? STYLES[style] : STYLES.warm);
}

function voiceOf(v) {
  if (Object.hasOwn(CHILDREN, v)) return CHILDREN[v].voice;
  if (!VOICES.has(v)) throw new AppError(400, "Ийм хоолой алга.");
  return v;
}

export async function synthesize(body, env) {
  const text = String(body.text ?? "").trim();
  if (!text) throw new AppError(400, "Уншуулах текстээ бичнэ үү.");
  if (text.length > MAX_CHARS) throw new AppError(400, `Текст ${MAX_CHARS} тэмдэгтээс хэтэрлээ.`);
  const item = (t, id, speaker) => ({
    type: "text",
    text: t,
    annotations: [{ type: "speech_metadata", ...(speaker ? { speaker } : {}), style: directionFor(id, body.style) }],
  });

  let content, speech_config;
  if (body.mode === "dialogue") {
    // Мөр бүр "1:" эсвэл "2:"-оор эхэлнэ. Тэмдэглэгээгүй мөр өмнөх хүнийх.
    const turns = [];
    let who = "1";
    for (const line of text.split(/\n+/)) {
      const m = line.trim().match(/^([12])\s*[:.)]\s*(.*)$/);
      if (m) who = m[1];
      const said = (m ? m[2] : line).trim();
      if (said) turns.push({ who, said });
    }
    if (new Set(turns.map((t) => t.who)).size < 2) {
      throw new AppError(400, "Хоёр хүний яриа бол мөр бүрийг 1: эсвэл 2: гэж эхлүүлнэ үү.");
    }
    content = turns.map((t) => item(t.said, t.who === "1" ? body.voice : body.voice2, `S${t.who}`));
    speech_config = {
      speakers: [
        { speaker: "S1", voice: voiceOf(body.voice) },
        { speaker: "S2", voice: voiceOf(body.voice2) },
      ],
    };
  } else {
    content = [item(text, body.voice)];
    speech_config = [{ voice: voiceOf(body.voice) }];
  }

  const json = await gemini({
    model: TTS_MODEL,
    input: [{ type: "user_input", content }],
    response_format: { type: "audio" },
    generation_config: { speech_config },
  }, env);

  const audio = outputs(json, "audio").at(-1);
  if (!audio?.data) throw new AppError(502, "Gemini дуу буцаасангүй. Текстээ бага зэрэг өөрчлөөд дахин оролдоно уу.");
  return Buffer.from(audio.data, "base64");
}

const WRITE_RULES = `Чи монгол хэлний радио, Reels-ийн рекламын зохиолч.
Зөвхөн чангаар унших текстийг буцаа: гарчиг, тайлбар, хашилт, эможи, тэмдэглэгээ бүү нэм.
Зөвхөн өгсөн мэдээллийг ашигла. Үнэ, хямдрал, хугацаа, чанарын баталгааг өөрөөсөө бүү зохио.
Эхний өгүүлбэр анхаарал татна, сүүлийн өгүүлбэр юу хийхийг хэлнэ.
Богино, ярианы өгүүлбэр хэрэглэ. "Хамгийн", "№1" зэрэг нотлогдоогүй үг бүү хэрэглэ.
Тоо, хувь, мөнгөн дүн, утасны дугаарыг үгээр бич: 20% -> хорин хувь. Утасны дугаарыг хоёр хоёр оронгоор унш.`;

const NORMALIZE_RULES = `Монгол текстийг чангаар уншихад бэлтгэ.
Тоо, хувь, огноо, цаг, мөнгөн дүн, утасны дугаар, товчлолыг дүрмийн зөв нөхцөлтэй үгээр задал.
Гадаад нэрийг монголоор дуудагдахаар нь кириллээр бич.
Бусад үг, мөрийн зааг, мөрийн эхний 1: ба 2: тэмдгийг огт бүү өөрчил. Зөвхөн бэлэн текстийг буцаа.`;

export async function write(body, env) {
  let system, input;
  if (body.task === "normalize") {
    input = str(body.text, MAX_CHARS);
    if (!input) throw new AppError(400, "Эхлээд текстээ бичнэ үү.");
    system = NORMALIZE_RULES;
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
