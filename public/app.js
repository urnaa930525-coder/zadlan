const MAX = 600;
let VOICES = [];
const FACES = { female: ["e1", "e2", "e3"], male: ["r1", "r2", "r3"] };
// Хоолой бүр нэр, тайлбар, зурагтайгаа үргэлж хамт байна. Нүүр хуудастай ижил.
const KNOWN = {
  "tuya": ["Сарнай", "тайван", "e1"],
  "ariunaa": ["Номин", "итгэл төрүүлэм", "e2"],
  "namuundelger": ["Мишээл", "чөлөөтэй, залуу", "e3"],
  "sokoo": ["Тэмүүлэн", "илэрхийлэлтэй", "r1"],
  "bilguun": ["Анар", "тайван", "r2"],
  "tsering penpa": ["Баатар", "", "r3"],
};
const TONES = [["natural", "Байгалийн"], ["warm", "Дулаан"], ["excited", "Эрч хүчтэй"], ["calm", "Тайван"], ["playful", "Хөгжилтэй"], ["whisper", "Шивнэсэн"]];
const SAMPLE_DIALOGUE = "1: Чи энэ буйданг хаанаас авсан юм бэ?\n2: Нууц шүү. Хагас үнээр нь авчихсан.\n1: Юу? Надад яагаад хэлээгүй юм бэ!";

const $ = (s) => document.querySelector(s);
const picked = (n) => document.querySelector(`input[name="${n}"]:checked`)?.value;
const store = {
  get() { try { return localStorage.getItem("zarlan-code") || ""; } catch { return this.v || ""; } },
  set(v) { this.v = v; try { localStorage.setItem("zarlan-code", v); } catch { /* хувийн горим */ } },
};

function options(box, name, items, selected) {
  for (const [value, label, note, face] of items) {
    const el = document.createElement("label");
    const input = Object.assign(document.createElement("input"), { type: "radio", name, value, checked: value === selected });
    const span = document.createElement("span");
    span.textContent = label;
    if (face) span.prepend(Object.assign(document.createElement("img"), { src: `/zurag/${face}.jpg`, alt: "", loading: "lazy" }));
    if (note) span.append(Object.assign(document.createElement("small"), { textContent: note }));
    el.append(input, span);
    box.append(el);
  }
}
options($("#styles"), "tone", TONES, "natural");

const text = $("#text");
function refresh() {
  const n = text.value.trim().length;
  $("#count").textContent = n > MAX ? `${n} / ${MAX} тэмдэгт. ${n - MAX} тэмдэгт хасна уу` : `${n} / ${MAX} тэмдэгт, ойролцоогоор ${Math.round(n / 11)} сек`;
  $("#clearBtn").hidden = $("#normBtn").hidden = !n;
  $("#count").classList.toggle("over", n > MAX);
  text.style.height = "auto";
  text.style.height = `${text.scrollHeight}px`;
}
text.addEventListener("input", refresh);
addEventListener("resize", refresh);
document.fonts?.ready.then(refresh);
refresh();

const drafts = { single: text.value, dialogue: SAMPLE_DIALOGUE };
let mode = "single";
function setMode(next) {
  if (next === mode) return;
  drafts[mode] = text.value;
  mode = next;
  text.value = drafts[mode];
  document.querySelector(`input[name="mode"][value="${mode}"]`).checked = true;
  $("#second").hidden = $("#modeHint").hidden = mode !== "dialogue";
  $("#v1title").textContent = mode === "dialogue" ? "1-р хүний хоолой" : "Хоолой";
  refresh();
}
$("#pasteBtn").addEventListener("click", async () => {
  try {
    const clip = (await navigator.clipboard.readText()).trim();
    if (!clip) return say("Хуулсан текст алга. Эхлээд текстээ хуулна уу.", true);
    text.value = clip;
    refresh();
    say("Текст орлоо. Хоолойгоо сонгоод «Уншуулах» товчийг дарна уу.");
  } catch {
    text.focus();
    say("Хөтөч зөвшөөрсөнгүй. Талбар дээр Ctrl+V дарж, утсан дээр удаан дараад «Paste» сонгоно уу.");
  }
});
$("#clearBtn").addEventListener("click", () => { text.value = ""; refresh(); say(""); text.focus(); });
document.querySelectorAll('input[name="mode"]').forEach((r) => r.addEventListener("change", () => setMode(r.value)));

// Нүүр хуудаснаас сонгосон жишээ текст
try {
  const draft = JSON.parse(sessionStorage.getItem("zarlan-draft") || "null");
  sessionStorage.removeItem("zarlan-draft");
  if (draft) { setMode(draft.mode); text.value = draft.text; refresh(); }
} catch { /* хадгалалт хаалттай */ }

function say(message, bad = false, out = "#msg") {
  $(out).textContent = message;
  $(out).classList.toggle("bad", bad);
}

async function api(route, body, extra = {}) {
  let res;
  try {
    res = await fetch(`/api/${route}`, {
      method: "POST",
      headers: { "Content-Type": body instanceof Blob ? body.type : "application/json", "x-access-code": encodeURIComponent(store.get()), ...extra },
      body: body instanceof Blob ? body : JSON.stringify(body),
    });
  } catch {
    throw new Error("Сервертэй холбогдож чадсангүй. Интернэтээ шалгаад дахин оролдоно уу.");
  }
  if (res.ok) {
    if (res.headers.has("x-left")) window.showLeft?.(Number(res.headers.get("x-left")));
    return res;
  }
  const err = await res.json().catch(() => ({}));
  if (res.status === 401) $("#codeDlg").showModal();
  if (err.buy) window.openBuy?.(err.error);
  throw new Error(err.error || `Алдаа гарлаа (${res.status}). Дахин оролдоно уу.`);
}

async function busy(btn, label, job, out) {
  const old = btn.textContent;
  btn.disabled = true;
  btn.textContent = label;
  say("", false, out);
  try { await job(); } catch (e) { say(e.message, true, out); } finally { btn.disabled = false; btn.textContent = old; }
}

$("#briefForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(e.target));
  busy($("#writeBtn"), "Бичиж байна…", async () => {
    const { text: script } = await (await api("write", { task: "ad", ...data })).json();
    setMode("single");
    text.value = script;
    refresh();
    say("Текст бэлэн боллоо. Шалгаж засаад уншуулна уу.");
    text.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  });
});

$("#normBtn").addEventListener("click", () => busy($("#normBtn"), "Хөрвүүлж байна…", async () => {
  const before = mode;
  const { text: out } = await (await api("write", { task: "normalize", mode, text: text.value })).json();
  if (mode !== before) { drafts[before] = out; return; }
  text.value = out;
  refresh();
}));

$("#speakBtn").addEventListener("click", () => {
  const value = text.value.trim();
  if (!value) { text.focus(); return say("Эхлээд уншуулах текстээ оруулна уу.", true); }
  if (value.length > MAX) return say(`Текст ${MAX} тэмдэгтээс хэтэрлээ. Богиносгоно уу.`, true);
  if (!picked("voice")) return say("Эхлээд хоолойгоо сонгоно уу.", true);
  const req = { mode, text: value, voice: picked("voice"), voice2: picked("voice2"), tone: picked("tone") };
  busy($("#speakBtn"), "Уншиж байна…", async () => {
    addTake(await (await api("speak", req)).arrayBuffer(), req);
  });
});

function parseWav(buf) {
  const v = new DataView(buf);
  const tag = (o) => String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));
  if (buf.byteLength < 44 || tag(0) !== "RIFF") throw new Error("Дууны файл танигдсангүй. Дахин оролдоно уу.");
  let rate = 24000, channels = 1;
  for (let o = 12; o + 8 <= buf.byteLength;) {
    const id = tag(o), size = v.getUint32(o + 4, true);
    if (id === "fmt ") { channels = v.getUint16(o + 10, true); rate = v.getUint32(o + 12, true); }
    if (id === "data") {
      const n = Math.min(size, buf.byteLength - o - 8) >> 1;
      const pcm = new Int16Array(Math.floor(n / channels));
      for (let i = 0; i < pcm.length; i++) pcm[i] = v.getInt16(o + 8 + i * 2 * channels, true);
      return { pcm, rate };
    }
    o += 8 + size + (size & 1);
  }
  throw new Error("Дууны файл хоосон байна. Дахин оролдоно уу.");
}

function toMp3({ pcm, rate }) {
  const enc = new lamejs.Mp3Encoder(1, rate, 96);
  const parts = [];
  for (let i = 0; i < pcm.length; i += 1152) {
    const out = enc.encodeBuffer(pcm.subarray(i, i + 1152));
    if (out.length) parts.push(new Uint8Array(out));
  }
  const end = enc.flush();
  if (end.length) parts.push(new Uint8Array(end));
  return new Blob(parts, { type: "audio/mpeg" });
}

const ICON = { play: '<svg viewBox="0 0 18 18" aria-hidden="true"><path d="M4 2l12 7-12 7z"/></svg>', pause: '<svg viewBox="0 0 18 18" aria-hidden="true"><path d="M3 2h4v14H3zM11 2h4v14h-4z"/></svg>' };
let playing = null;
let takeNo = 0;

function addTake(buf, req) {
  const wav = parseWav(buf);
  const seconds = wav.pcm.length / wav.rate;
  const url = URL.createObjectURL(toMp3(wav));
  const audio = new Audio(url);
  const no = ++takeNo;
  const name = (id) => VOICES.find((v) => v[0] === id)?.[1] || "Хоолой";
  const who = req.mode === "dialogue" ? `${name(req.voice)}, ${name(req.voice2)}` : name(req.voice);

  const li = document.createElement("li");
  li.className = "take";
  const play = Object.assign(document.createElement("button"), { className: "play", type: "button", innerHTML: ICON.play });
  play.setAttribute("aria-label", `${no}-р бичлэгийг тоглуулах`);
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  const dl = Object.assign(document.createElement("a"), { className: "btn ghost", href: url, download: `nextvoice-${no}.mp3`, textContent: "MP3 татах" });
  dl.style.cssText = "text-decoration:none;text-align:center";
  const info = Object.assign(document.createElement("p"), { className: "info", textContent: `${seconds.toFixed(1)} сек, ${who}: ${req.text.replace(/\s+/g, " ")}` });
  li.append(play, canvas, dl, info);
  $("#takesWrap").hidden = false;
  $("#takes").prepend(li);

  const draw = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight, dpr = devicePixelRatio || 1;
    if (!w) return;
    canvas.width = w * dpr; canvas.height = h * dpr;
    const c = canvas.getContext("2d");
    c.scale(dpr, dpr);
    const bars = Math.floor(w / 5), step = wav.pcm.length / bars, at = audio.currentTime / seconds;
    for (let i = 0; i < bars; i++) {
      let peak = 0;
      for (let j = Math.floor(i * step); j < (i + 1) * step; j += 16) peak = Math.max(peak, Math.abs(wav.pcm[j] || 0));
      const bh = Math.max(2, (peak / 32768) * h);
      c.fillStyle = i / bars < at ? "#0e3a47" : "#93cdd1";
      c.fillRect(i * 5, (h - bh) / 2, 2, bh);
    }
  };
  draw();
  addEventListener("resize", draw);
  const loop = () => { draw(); if (!audio.paused) requestAnimationFrame(loop); };
  audio.addEventListener("play", () => {
    if (playing && playing !== audio) playing.pause();
    playing = audio; play.innerHTML = ICON.pause;
    play.setAttribute("aria-label", `${no}-р бичлэгийг зогсоох`); loop();
  });
  audio.addEventListener("pause", () => { play.innerHTML = ICON.play; play.setAttribute("aria-label", `${no}-р бичлэгийг тоглуулах`); });
  audio.addEventListener("ended", () => { audio.currentTime = 0; draw(); });
  play.addEventListener("click", () => (audio.paused ? audio.play().catch(() => {}) : audio.pause()));
  canvas.addEventListener("click", (e) => { audio.currentTime = (e.offsetX / canvas.clientWidth) * seconds; draw(); });
  say("Бэлэн боллоо. Доор сонсоорой.");
  audio.play().catch(() => {});
}

$("#codeBtn").addEventListener("click", () => $("#codeDlg").showModal());
function codeState() { $("#codeBtn").textContent = store.get() ? "Код оруулсан" : "Нэвтрэх код"; }
codeState();
$("#codeSee").addEventListener("change", (e) => { $("#codeInput").type = e.target.checked ? "text" : "password"; });
$("#codeForm").addEventListener("submit", async (e) => {
  if (e.submitter?.value === "cancel") return;
  e.preventDefault();
  const code = $("#codeInput").value.trim(), btn = $("#codeSave");
  if (btn.disabled) return;
  if (code) {
    btn.disabled = true;
    say("Шалгаж байна…", false, "#codeMsg");
    let bad = "";
    try {
      const res = await fetch("/api/code", { method: "POST", headers: { "x-access-code": encodeURIComponent(code) } });
      if (!res.ok) bad = (await res.json().catch(() => ({}))).error || `Алдаа гарлаа (${res.status}). Дахин оролдоно уу.`;
    } catch { bad = "Сервертэй холбогдож чадсангүй. Интернэтээ шалгаад дахин оролдоно уу."; }
    btn.disabled = false;
    if (bad) { say(bad, true, "#codeMsg"); $("#codeInput").select(); return; }
  }
  store.set(code);
  codeState();
  $("#codeDlg").close("ok");
  loadVoices();
  window.loadPacks?.();
});
$("#codeDlg").addEventListener("close", () => { $("#codeInput").value = ""; $("#codeInput").type = "password"; $("#codeSee").checked = false; say("", false, "#codeMsg"); });

// ElevenLabs-д нэмсэн хоолойнуудыг татаж харуулна.
async function loadVoices() {
  const keep = [picked("voice"), picked("voice2")];
  const note = (t) => { $("#voiceNote").textContent = t; };
  note("Хоолойнуудыг ачаалж байна…");
  try {
    const { voices } = await (await api("voices", {})).json();
    const seen = { female: 0, male: 0 };
    const order = Object.keys(KNOWN), at = (v) => { const i = order.indexOf(v.name.toLowerCase()); return i < 0 ? 99 : i; };
    VOICES = [...voices].sort((a, b) => at(a) - at(b)).map((v) => {
      const list = FACES[v.gender], known = KNOWN[v.name.toLowerCase()];
      const sex = { female: "Эмэгтэй", male: "Эрэгтэй" }[v.gender] || "";
      if (known) return [v.id, known[0], [sex, known[1]].filter(Boolean).join(", "), known[2]];
      return [v.id, v.name, [sex, v.note].filter(Boolean).join(", "), list && list[seen[v.gender]++ % list.length]];
    });
    const has = (id) => VOICES.some((v) => v[0] === id);
    $("#voices").replaceChildren(); $("#voices2").replaceChildren();
    options($("#voices"), "voice", VOICES, has(keep[0]) ? keep[0] : VOICES[0]?.[0]);
    options($("#voices2"), "voice2", VOICES, has(keep[1]) ? keep[1] : (VOICES[1] || VOICES[0])?.[0]);
    note(VOICES.length ? "" : "Хоолой алга. ElevenLabs-ийн Voice Library дээр + дарж нэмээд шинэчилнэ үү.");
  } catch (e) { note(e.message); }
}
$("#reloadVoices").addEventListener("click", loadVoices);
loadVoices();
