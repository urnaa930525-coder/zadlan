// Ярианаас текст болон хадмал. Нэг бичлэгийг нэг л удаа таниулна.
const MAX_MIN = 15, MAX_FILE = 300e6;
const PAGES = {
  "#text-bolgoh": { title: "Яриаг текст болгох", lead: "Бичлэгээ оруулна уу. Ярьсан үгийг бичмэл текст болгоно.", go: "Текст болгох" },
  "#hadmal": { title: "Хадмал оруулах", lead: "Видеогоо оруулна уу. Яриаг таньж, монгол хадмалыг дүрсэн дээр нь бичнэ.", go: "Хадмал гаргах" },
};
let page = null, file = null, sound = null, heard = null, results = {}, engine = "eleven", cues = [], edited = false, working = false;

function route() {
  page = PAGES[location.hash] || null;
  const dub = location.hash === "#duu-oruulah", ava = location.hash === "#avatar";
  $("#avatarPage").hidden = !ava;
  if (ava) window.openAvatar?.(); else $("#avOut").pause();
  $("#dubPage").hidden = !dub;
  if (!dub) $("#dubPage").querySelectorAll("video").forEach((v) => v.pause());
  $("#speakPage").hidden = Boolean(page) || dub || ava;
  $("#filePage").hidden = !page;
  for (const a of document.querySelectorAll(".tabs a")) {
    if (a.hash === (page || dub || ava ? location.hash : "#yaria")) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  }
  if (!page) { $("#video").pause(); if (dub || ava) playing?.pause(); else refresh(); return; }
  playing?.pause();
  $("#fileTitle").textContent = page.title;
  $("#fileLead").textContent = page.lead;
  show();
}
function show() {
  const sub = location.hash === "#hadmal";
  if (!working) $("#listenBtn").textContent = page?.go || "";
  $("#listenBtn").hidden = Boolean(heard);
  $("#listenBtn").disabled = !file || working;
  $("#file").disabled = $("#engines").disabled = working;
  $("#textOut").hidden = !heard || sub;
  $("#subOut").hidden = !heard || !sub;
  if (!sub) $("#video").pause();
  if (sub && heard) { sizeCues(); caption(); }
}

function choose(f) {
  if (!f || working) return;
  if (f.size > MAX_FILE) return say("Файл 300 MB-аас том байна. Богиносгоод дахин оруулна уу.", true, "#fmsg");
  file = f; sound = null; results = {}; heard = null; cues = []; edited = false;
  $("#fileName").textContent = f.name;
  $("#pick").textContent = "Өөр файл оруулах";
  $("#drop").classList.add("has");
  if ($("#video").src) URL.revokeObjectURL($("#video").src);
  $("#video").src = URL.createObjectURL(f);
  $("#video").classList.toggle("sound", f.type.startsWith("audio/"));
  resetBurn();
  say("", false, "#fmsg");
  show();
}
$("#file").addEventListener("change", (e) => { choose(e.target.files[0]); e.target.value = ""; });
for (const type of ["dragover", "dragleave", "drop"]) {
  $("#drop").addEventListener(type, (e) => {
    e.preventDefault();
    $("#drop").classList.toggle("over", type === "dragover");
    if (type === "drop") choose(e.dataTransfer.files[0]);
  });
}

// Видеог бүтнээр нь илгээхгүй: дууг нь салгаж, жижиг MP3 болгоно.
const NO_SOUND = "Энэ видеонд дуу алга. Яриатай видео оруулна уу.";
// Файлын дууг задлана. Хөтөч өөрөө задалж чадахгүй бол Mediabunny-гоор үзнэ.
async function openSound(f, rate, channels) {
  const make = (len) => new OfflineAudioContext(channels, Math.max(1, len), rate);
  try { return await make(1).decodeAudioData(await f.arrayBuffer()); } catch { /* доорх замаар */ }
  const m = await import("/mediabunny.js");
  const input = new m.Input({ source: new m.BlobSource(f), formats: m.ALL_FORMATS });
  try {
    let track = null, length = 0;
    try { track = await input.getPrimaryAudioTrack(); length = await input.computeDuration(); } catch {
      throw new Error("Энэ файлыг уншиж чадсангүй. Гэмтээгүй MP4 эсвэл MOV оруулна уу.");
    }
    if (!track) throw new Error(NO_SOUND);
    if (!(await track.canDecode())) throw new Error(`Энэ видеоны дууны форматыг (${await track.getCodec() || "танигдаагүй"}) хөтөч уншиж чадахгүй байна. CapCut-аас MP4 болгож гаргаад оруулна уу.`);
    const ctx = make(Math.ceil(length * rate));
    for await (const { buffer, timestamp } of new m.AudioBufferSink(track).buffers()) {
      const node = ctx.createBufferSource();
      node.buffer = buffer;
      node.connect(ctx.destination);
      node.start(Math.max(0, timestamp), Math.max(0, -timestamp));
    }
    return await ctx.startRendering();
  } finally { input.dispose(); }
}

// Таниулах дуу: 16 кГц моно. Богино бол шахаагүй WAV, урт бол MP3.
async function soundOf(f, progress, maxMin = MAX_MIN) {
  const sound = await openSound(f, 16000, 1);
  if (sound.duration > maxMin * 60 + 1) throw new Error(`Бичлэг ${maxMin} минутаас урт байна. Хэсэгчилж оруулна уу.`);
  if (sound.duration < 0.3) throw new Error(NO_SOUND);
  const tracks = Array.from({ length: sound.numberOfChannels }, (_, i) => sound.getChannelData(i));
  const pcm = new Int16Array(sound.length);
  let top = 0;
  for (let i = 0; i < pcm.length; i++) {
    let v = 0;
    for (const t of tracks) v += t[i];
    v = Math.max(-1, Math.min(1, v / tracks.length));
    if (Math.abs(v) > top) top = Math.abs(v);
    pcm[i] = v * 32767;
  }
  if (top < 0.002) throw new Error("Энэ бичлэгийн дуу чимээгүй байна. Яриатай бичлэг оруулна уу.");
  if (pcm.byteLength < 2.9e6) {
    const head = new DataView(new ArrayBuffer(44)), put = (at, s) => [...s].forEach((c, i) => head.setUint8(at + i, c.charCodeAt(0)));
    put(0, "RIFF"); head.setUint32(4, 36 + pcm.byteLength, true); put(8, "WAVEfmt ");
    head.setUint32(16, 16, true); head.setUint16(20, 1, true); head.setUint16(22, 1, true);
    head.setUint32(24, 16000, true); head.setUint32(28, 32000, true); head.setUint16(32, 2, true); head.setUint16(34, 16, true);
    put(36, "data"); head.setUint32(40, pcm.byteLength, true);
    progress(100);
    return new Blob([head, pcm], { type: "audio/wav" });
  }
  const enc = new lamejs.Mp3Encoder(1, 16000, 48), parts = [];
  // lamejs нэг дуудлагад нэг фрэймээс ихийг авахдаа найдваргүй
  for (let i = 0; i < pcm.length; i += 576) {
    const out = enc.encodeBuffer(pcm.subarray(i, i + 576));
    if (out.length) parts.push(new Uint8Array(out));
    if (i % 80640 === 0) { progress(Math.round((i / pcm.length) * 100)); await new Promise((r) => setTimeout(r)); }
  }
  const end = enc.flush();
  if (end.length) parts.push(new Uint8Array(end));
  return new Blob(parts, { type: "audio/mpeg" });
}

$("#listenBtn").addEventListener("click", async () => {
  if (!file || working) return;
  const btn = $("#listenBtn");
  working = true;
  show();
  await busy(btn, "Дууг салгаж байна…", async () => {
    sound ||= await soundOf(file, (n) => { btn.textContent = `Дууг салгаж байна… ${n}%`; });
    btn.textContent = "Сонсож байна…";
    heard = results[engine] = await (await api("transcribe", sound, { "x-engine": engine })).json();
    if (typeof heard.left === "number") window.showLeft?.(heard.left);
    $("#heard").value = heard.text;
    cut();
    say("Бэлэн. Нэр, тоо, гадаад үгийг заавал шалгаарай.", false, "#fmsg");
  }, "#fmsg");
  working = false;
  show();
});

// Нэг бичлэгийг хоёр системээр таниулж харьцуулна. Таниулсан үр дүн хадгалагдана.
document.querySelectorAll('[name="engine"]').forEach((r) => r.addEventListener("change", () => {
  if (edited && !confirm("Системээ солиход таны засвар арилна. Үргэлжлүүлэх үү?")) {
    document.querySelector(`[name="engine"][value="${engine}"]`).checked = true;
    return;
  }
  engine = r.value;
  heard = results[engine] || null;
  edited = false;
  resetBurn();
  say("", false, "#fmsg");
  if (heard) { $("#heard").value = heard.text; cut(); }
  show();
}));

// Үгсийг өгүүлбэр, завсарлага, уртаар нь хадмал болгож хуваана.
function split(words, max) {
  const list = [];
  let now = null;
  for (const w of words) {
    if (now && (now.text.length + 1 + w.text.length > max || w.start - now.end > 0.7 || w.end - now.start > 6 || /[.!?…]$/.test(now.text))) now = null;
    if (now) { now.text += ` ${w.text}`; now.end = w.end; } else list.push(now = { ...w });
  }
  list.forEach((c, i) => {
    const next = list[i + 1]?.start ?? Infinity;
    c.end = Math.min(Math.max(c.end + 0.15, c.start + 0.9), Math.max(next, c.start + 0.05));
  });
  return list;
}
const clock = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`;
function srtTime(s) {
  const ms = Math.round(s * 1000), p = (n, l = 2) => String(n).padStart(l, "0");
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`;
}
function sizeCues() {
  for (const t of document.querySelectorAll("#cues textarea")) { t.style.height = "auto"; t.style.height = `${t.scrollHeight + 2}px`; }
}
function cut() {
  cues = split(heard.words, Number(picked("cue")));
  edited = false;
  $("#cues").replaceChildren(...cues.map((c, i) => {
    const li = document.createElement("li");
    const at = Object.assign(document.createElement("button"), { type: "button", className: "link", textContent: clock(c.start) });
    at.setAttribute("aria-label", `${clock(c.start)}-аас тоглуулах`);
    at.addEventListener("click", () => { $("#video").currentTime = c.start + 0.01; $("#video").play().catch(() => {}); });
    const box = Object.assign(document.createElement("textarea"), { rows: 1, value: c.text });
    box.setAttribute("aria-label", `${i + 1}-р хадмал`);
    box.addEventListener("input", () => { c.text = box.value; edited = true; box.style.height = "auto"; box.style.height = `${box.scrollHeight + 2}px`; caption(); });
    li.append(at, box);
    return li;
  }));
}
let size = picked("cue");
document.querySelectorAll('input[name="cue"]').forEach((r) => r.addEventListener("change", () => {
  if (edited && !confirm("Уртыг нь солиход таны засвар арилна. Үргэлжлүүлэх үү?")) {
    document.querySelector(`input[name="cue"][value="${size}"]`).checked = true;
    return;
  }
  size = r.value;
  cut();
  sizeCues();
  caption();
}));

function caption() {
  const t = $("#video").currentTime, i = cues.findIndex((c) => t >= c.start && t < c.end);
  paintCaption(i < 0 ? "" : cues[i].text.trim());
  [...$("#cues").children].forEach((li, n) => li.classList.toggle("on", n === i));
}
$("#video").addEventListener("timeupdate", caption);
$("#video").addEventListener("seeked", caption);

function save(content, ext, type) {
  const url = URL.createObjectURL(new Blob([content], { type: `${type};charset=utf-8` }));
  const a = Object.assign(document.createElement("a"), { href: url, download: `${file.name.replace(/\.[^.]+$/, "")}.${ext}` });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
$("#srtBtn").addEventListener("click", () => {
  const list = cues.filter((c) => c.text.trim());
  if (!list.length) return say("Хадмал хоосон байна.", true, "#fmsg");
  save(list.map((c, i) => `${i + 1}\n${srtTime(c.start)} --> ${srtTime(c.end)}\n${c.text.trim().replace(/\n+/g, "\n")}\n`).join("\n"), "srt", "application/x-subrip");
});
$("#txtBtn").addEventListener("click", () => save($("#heard").value, "txt", "text/plain"));
$("#copyBtn").addEventListener("click", async () => {
  try { await navigator.clipboard.writeText($("#heard").value); say("Текстийг хууллаа.", false, "#fmsg"); }
  catch { $("#heard").select(); say("Текстийг сонголоо. Ctrl+C дарж хуулна уу.", false, "#fmsg"); }
});

