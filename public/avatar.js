// Аватар видео: дүр + текст + хоолой -> 9:16 рийл.
// Ярьдаг хувилбарыг сервер fal.ai руу илгээнэ. Энгийн хувилбар бүхэлдээ хөтөч дотор хийгдэнэ.
{
  const W = 720, H = 1280, FPS = 25, MAX_TEXT = 500, MAX_SEC = 60, JOB = "zarlan-avatar-job";
  const out = "#avMsg", view = $("#avView"), ctx = view.getContext("2d");
  const FACE = [["e1", "Туяа"], ["e2", "Ариунаа"], ["e3", "Намуундэлгэр"], ["r1", "Сокоо"], ["r2", "Билгүүн"], ["r3", "Цэрин Пэнпа"]];
  const people = FACE.map(([id, name]) => ({ id, name, src: `/zurag/${id}.jpg`, bust: true, x: 0.5, y: 0.5 }));
  let now = null, talk = { on: false, full: false }, url = "", ready = null, stop = false;
  const spoken = new Map();

  const load = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error("Зургийг нээж чадсангүй. JPG эсвэл PNG оруулна уу.")); i.src = src; });

  // Дүрийг босоо 9:16 дэлгэцэд байрлуулна.
  function compose(c, p) {
    const { naturalWidth: iw, naturalHeight: ih } = p.img;
    if (p.bust) {
      // Дөрвөлжин хөрөг: доор нь том тавьж, дээд хоосон зайг ханын өнгөөр нь үргэлжлүүлнэ.
      const s = 1000, top = H - s;
      const wall = Object.assign(document.createElement("canvas"), { width: 5, height: 1 }), q = wall.getContext("2d");
      q.imageSmoothingQuality = "high";
      for (let i = 0; i < 5; i++) q.drawImage(p.img, iw * (0.14 + i * 0.144), 0, iw * 0.144, ih * 0.03, i, 0, 1, 1);
      c.imageSmoothingQuality = "high";
      c.drawImage(wall, 0.5, 0, 4, 1, 0, 0, W, top + 40);
      // Зааг нь мэдэгдэхгүйн тулд дээд ирмэгийг уусгана.
      const pic = Object.assign(document.createElement("canvas"), { width: W, height: s }), d = pic.getContext("2d");
      d.drawImage(p.img, (W - s) / 2, 0, s, s);
      d.globalCompositeOperation = "destination-in";
      const fade = d.createLinearGradient(0, 0, 0, 40);
      fade.addColorStop(0, "#0000"); fade.addColorStop(1, "#000");
      d.fillStyle = fade; d.fillRect(0, 0, W, s);
      c.drawImage(pic, 0, top);
      return;
    }
    const k = Math.max(W / iw, H / ih), w = iw * k, h = ih * k;
    c.drawImage(p.img, (W - w) * p.x, (H - h) * p.y, w, h);
  }
  async function show(p) {
    now = p;
    p.img ||= await load(p.src);
    if (now !== p) return;
    compose(ctx, p);
    view.classList.toggle("drag", !p.bust);
    $("#avOwn").hidden = !p.own;
    $("#avDragHint").hidden = p.bust;
  }
  function list(selected) {
    $("#avFaces").replaceChildren();
    for (const p of people) {
      const el = document.createElement("label"), span = document.createElement("span");
      const input = Object.assign(document.createElement("input"), { type: "radio", name: "avface", value: p.id, checked: p.id === selected });
      input.addEventListener("change", () => show(p).catch((e) => say(e.message, true, out)));
      span.textContent = p.name;
      span.prepend(Object.assign(document.createElement("img"), { src: p.src, alt: "" }));
      el.append(input, span);
      $("#avFaces").append(el);
    }
  }
  async function add(src, name, own) {
    const p = { id: `own${people.length}`, name, src, own, bust: false, x: 0.5, y: 0.35 };
    p.img = await load(src);
    if (Math.min(p.img.naturalWidth, p.img.naturalHeight) < 300) throw new Error("Зураг хэт жижиг байна. Арай том, тод зураг оруулна уу.");
    people.unshift(p);
    list(p.id);
    await show(p);
  }

  $("#avFile").addEventListener("change", async (e) => {
    const f = e.target.files[0];
    e.target.value = "";
    if (!f || working) return;
    if (f.size > 25e6) return say("Зураг 25 MB-аас том байна.", true, out);
    $("#avAgree").checked = false;
    try { await add(URL.createObjectURL(f), "Миний зураг", true); say("", false, out); } catch (err) { say(err.message, true, out); }
  });
  $("#avDraw").addEventListener("click", () => {
    const prompt = $("#avPrompt").value.trim();
    if (!prompt) { $("#avPrompt").focus(); return say("Аватараа тайлбарлаж бичнэ үү.", true, out); }
    if (working) return;
    busy($("#avDraw"), "Зурж байна…", async () => {
      const { image, type } = await (await api("face", { prompt })).json();
      await add(`data:${type};base64,${image}`, "Шинэ аватар", false);
      say("Шинэ аватар бэлэн боллоо.", false, out);
    }, out);
  });
  // Өөрийн зургийг чирж байрлуулна.
  view.addEventListener("pointerdown", (e) => {
    if (!now || now.bust || working) return;
    view.setPointerCapture(e.pointerId);
    let { clientX: px, clientY: py } = e;
    const k = Math.max(W / now.img.naturalWidth, H / now.img.naturalHeight), sx = W - now.img.naturalWidth * k, sy = H - now.img.naturalHeight * k, z = W / view.clientWidth;
    const move = (m) => {
      if (sx < -1) now.x = Math.min(1, Math.max(0, now.x + ((m.clientX - px) * z) / sx));
      if (sy < -1) now.y = Math.min(1, Math.max(0, now.y + ((m.clientY - py) * z) / sy));
      px = m.clientX; py = m.clientY;
      compose(ctx, now);
    };
    view.addEventListener("pointermove", move);
    const end = () => { view.removeEventListener("pointermove", move); view.removeEventListener("pointerup", end); view.removeEventListener("pointercancel", end); };
    view.addEventListener("pointerup", end); view.addEventListener("pointercancel", end);
  });

  const words = () => $("#avText").value.trim();
  function count() {
    const n = words().length, sec = Math.round(n / 11), over = n > MAX_TEXT;
    $("#avCount").textContent = over ? `${n} / ${MAX_TEXT} тэмдэгт. ${n - MAX_TEXT} тэмдэгт хасна уу` : `${n} / ${MAX_TEXT} тэмдэгт, ойролцоогоор ${sec} сек`;
    $("#avCount").classList.toggle("over", over);
    const speaks = picked("avmove") === "talk";
    $("#avCost").textContent = speaks ? (n && talk.full ? `Видеоны зардал ойролцоогоор ${(Math.round((sec * 0.0562 * 3616) / 100) * 100).toLocaleString("en-US")}₮. Хэдэн минут болно.` : "Ам, нүүр нь яриатай хамт хөдөлнө.") : "Зураг аажмаар ойртож, дууны долгион хөдөлнө. Ам хөдлөхгүй.";
  }
  $("#avText").addEventListener("input", count);
  document.querySelectorAll('[name="avmove"]').forEach((r) => r.addEventListener("change", count));

  // Хоолойг нэг л удаа уншуулна: текст, хоолой хэвээр бол дахин зардал гарахгүй.
  async function speech(text, voice) {
    const k = `${voice}|${text}`;
    if (!spoken.has(k)) {
      const { pcm, rate } = parseWav(await (await api("speak", { mode: "single", text, voice, tone: "natural" })).arrayBuffer());
      let a = 0, b = pcm.length;
      while (a < b && Math.abs(pcm[a]) < 250) a++;
      while (b > a && Math.abs(pcm[b - 1]) < 250) b--;
      spoken.set(k, { pcm: pcm.slice(Math.max(0, a - rate * 0.15), b + rate * 0.35), rate });
    }
    return spoken.get(k);
  }
  function levels({ pcm, rate }) {
    const step = Math.round(rate / FPS), list = [];
    for (let i = 0; i < pcm.length; i += step) { let s = 0; const e = Math.min(pcm.length, i + step); for (let j = i; j < e; j += 4) s += pcm[j] ** 2; list.push(Math.sqrt(s / Math.max(1, (e - i) / 4)) / 32768); }
    const top = Math.max(0.02, ...list);
    return list.map((v) => v / top);
  }
  // Текстийг богино мөр болгож, чимээгүй завсрыг алгасан ярианы цагт тараана.
  function captions(text, sound) {
    const parts = [];
    for (const sentence of text.replace(/\[[^\]]*\]/g, "").split(/(?<=[.!?…])\s+|\n+/)) {
      let line = "";
      for (const w of sentence.split(/\s+/).filter(Boolean)) {
        if (line && line.length + w.length + 1 > 24) { parts.push(line); line = w; } else line = line ? `${line} ${w}` : w;
      }
      if (line) parts.push(line);
    }
    const lv = levels(sound), voiced = [];
    lv.forEach((v, i) => { if (v > 0.06) voiced.push(i / FPS); });
    const total = parts.reduce((n, p) => n + p.length + 1, 0) || 1, end = sound.pcm.length / sound.rate;
    let n = 0;
    const at = (x) => voiced[Math.min(voiced.length - 1, Math.floor((x / total) * voiced.length))] ?? 0;
    const cues = parts.map((p) => { const c = { start: at(n), text: p }; n += p.length + 1; return c; });
    return cues.map((c, i) => ({ ...c, end: cues[i + 1]?.start ?? end }));
  }
  const style = { box: null, scale: 1, place: "bottom" };
  function mark(c, w, h) {
    c.save(); c.font = `600 ${w * 0.026}px Arimo, Arial, sans-serif`; c.textAlign = "right"; c.textBaseline = "top";
    const label = "AI-аар бүтээв", wide = c.measureText(label).width;
    c.fillStyle = "#00000066"; c.beginPath(); c.roundRect(w * 0.965 - wide - w * 0.018, w * 0.03, wide + w * 0.036, w * 0.046, w * 0.023); c.fill();
    c.fillStyle = "#fff"; c.fillText(label, w * 0.965, w * 0.04); c.restore();
  }

  // Энгийн хувилбар: зураг, долгион, хадмалыг зурж видео болгоно.
  async function simple(p, sound, cues, progress) {
    if (!("VideoEncoder" in window)) throw new Error("Энэ хөтөч видео хийж чадахгүй байна. Chrome эсвэл Safari-гийн сүүлийн хувилбараар нээнэ үү.");
    const m = await import("/mediabunny.js");
    await document.fonts.load('800 40px "Golos Text Variable"', cues.map((q) => q.text).join(" ") || "Өү");
    const codec = await m.getFirstEncodableVideoCodec(["avc", "hevc", "vp9"], { width: W, height: H });
    const voice = await m.getFirstEncodableAudioCodec(["aac", "opus"], { numberOfChannels: 1, sampleRate: 48000 });
    if (!codec || !voice) throw new Error("Энэ төхөөрөмж видео гаргаж чадахгүй байна. Chrome-оор нээнэ үү.");
    const still = Object.assign(document.createElement("canvas"), { width: W, height: H });
    compose(still.getContext("2d"), p);
    const frame = Object.assign(document.createElement("canvas"), { width: W, height: H }), c = frame.getContext("2d", { alpha: false });
    const seconds = sound.pcm.length / sound.rate, frames = Math.ceil(seconds * FPS), lv = levels(sound);
    const off = new OfflineAudioContext(1, Math.ceil(seconds * 48000), 48000), buf = off.createBuffer(1, sound.pcm.length, sound.rate), node = off.createBufferSource();
    buf.copyToChannel(Float32Array.from(sound.pcm, (v) => v / 32768), 0);
    node.buffer = buf; node.connect(off.destination); node.start();
    const audio = await off.startRendering();
    const target = new m.BufferTarget(), output = new m.Output({ format: new m.Mp4OutputFormat({ fastStart: "in-memory" }), target });
    const pic = new m.CanvasSource(frame, { codec, quality: m.QUALITY_HIGH }), aud = new m.AudioBufferSource({ codec: voice, quality: m.QUALITY_HIGH });
    output.addVideoTrack(pic, { frameRate: FPS });
    output.addAudioTrack(aud);
    await output.start();
    const sent = (async () => { await aud.add(audio); aud.close(); })();
    let soft = 0;
    for (let i = 0; i < frames; i++) {
      if (stop) { await output.cancel(); return null; }
      const t = i / FPS;
      soft += ((lv[i] || 0) - soft) * 0.35;
      const z = 1.01 + 0.07 * (i / frames) + soft * 0.008, dy = -soft * 4;
      c.drawImage(still, (W - W * z) / 2, (H - H * z) * 0.42 + dy, W * z, H * z);
      const g = c.createLinearGradient(0, H * 0.66, 0, H);
      g.addColorStop(0, "#0a3a4000"); g.addColorStop(1, "#0a3a40d0");
      c.fillStyle = g; c.fillRect(0, H * 0.66, W, H * 0.34);
      c.fillStyle = "#ffffff";
      for (let b = -20; b <= 20; b++) {
        const v = lv[i - Math.abs(b)] || 0, tall = 6 + v * 74 * (1 - Math.abs(b) / 26);
        c.beginPath(); c.roundRect(W / 2 + b * 13 - 3.5, H * 0.885 - tall / 2, 7, tall, 3.5); c.fill();
      }
      drawCaption(c, W, H, cues.find((q) => t >= q.start && t < q.end)?.text || "", style);
      mark(c, W, H);
      await pic.add(t, 1 / FPS);
      if (i % 10 === 0) { progress(i / frames); await new Promise((ok) => setTimeout(ok)); }
    }
    pic.close();
    await sent;
    await output.finalize();
    return new Blob([target.buffer], { type: "video/mp4" });
  }

  const b64 = (blob) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1]); r.onerror = no; r.readAsDataURL(blob); });
  const saved = { get() { try { return JSON.parse(localStorage.getItem(JOB)); } catch { return null; } }, set(v) { try { v ? localStorage.setItem(JOB, JSON.stringify(v)) : localStorage.removeItem(JOB); } catch { /* хувийн горим */ } } };
  async function ask(path) {
    const res = await fetch(`/api/${path}`, { headers: { "x-access-code": encodeURIComponent(store.get()) } });
    if (res.ok) return res;
    const err = await res.json().catch(() => ({}));
    throw Object.assign(new Error(err.error || `Алдаа гарлаа (${res.status}).`), { code: res.status });
  }
  // Ярьдаг хувилбар бэлэн болохыг хүлээнэ. Хуудас хаагдвал дараа нь үргэлжлүүлж болно.
  async function finish(job, btn) {
    const from = job.at || Date.now();
    for (let miss = 0; ;) {
      if (stop) return null;
      let s;
      try { s = await (await ask(`avatar?id=${job.id}`)).json(); miss = 0; } catch (e) {
        if (e.code && e.code < 500 && e.code !== 429) throw e;
        if (++miss > 5) throw new Error("Холболт тасарлаа. Видео үргэлжлэн хийгдэж байгаа, дахин нээхэд «Үргэлжлүүлэх» товч гарна.");
        s = {};
      }
      if (s.state === "failed") { saved.set(null); throw new Error(s.error); }
      if (s.state === "done") break;
      const sec = Math.round((Date.now() - from) / 1000);
      btn.textContent = `${s.state === "making" ? "Аватарыг ярьж сургаж байна" : "Дараалал хүлээж байна"}… ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
      await new Promise((ok) => setTimeout(ok, 4000));
    }
    btn.textContent = "Видеог татаж байна…";
    const raw = await (await ask(`avatar/video?id=${job.id}`)).blob();
    btn.textContent = "Хадмал оруулж байна…";
    try { return await burnMarked(raw, job.cues, (p) => { btn.textContent = `Хадмал оруулж байна… ${Math.floor(p * 100)}%`; }); } catch (e) { console.error(e); return raw; }
  }
  async function burnMarked(raw, cues, progress) {
    // Хоосон хадмалтай ч тэмдэглэгээг зурахын тулд бүх хугацааг хамарсан мөр өгнө.
    return burn(raw, cues.length ? cues : [{ start: 0, end: 1e6, text: "" }], { ...style, mark }, progress);
  }

  function result(blob) {
    clean();
    ready = new File([blob], "nextvoice-avatar.mp4", { type: "video/mp4" });
    url = URL.createObjectURL(ready);
    $("#avOut").src = url;
    Object.assign($("#avLink"), { href: url, download: ready.name, textContent: `Видео татах, ${(blob.size / 1e6).toFixed(1)} MB` });
    $("#avShare").hidden = !(matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [ready] }));
    $("#avDone").hidden = false;
    say("Видео бэлэн боллоо. Татаж аваарай.", false, out);
    $("#avDone").scrollIntoView({ block: "center", behavior: "smooth" });
  }
  function clean() { if (url) URL.revokeObjectURL(url); url = ""; ready = null; $("#avOut").removeAttribute("src"); $("#avDone").hidden = true; }
  $("#avShare").addEventListener("click", () => navigator.share({ files: [ready] }).catch(() => {}));
  $("#avStop").addEventListener("click", () => { stop = true; });

  async function run(btn, label, job) {
    if (working) return;
    working = true; stop = false; clean();
    $("#avStop").hidden = false;
    let lock = null;
    try { lock = await navigator.wakeLock?.request("screen"); } catch { /* дэлгэц унтарч магадгүй */ }
    await busy(btn, label, async () => {
      say("Дуустал хуудсаа нээлттэй байлгаарай.", false, out);
      const blob = await job();
      if (!blob) return say("Зогсоолоо.", false, out);
      result(blob);
    }, out);
    lock?.release?.().catch?.(() => {});
    $("#avStop").hidden = true;
    working = false;
    resume();
  }

  $("#avMake").addEventListener("click", () => {
    const text = words(), voice = $("#avVoice").value, speaks = picked("avmove") === "talk", p = now;
    if (!p?.img) return say("Аватараа сонгоно уу.", true, out);
    if (p.own && !$("#avAgree").checked) return say("Зургийг ашиглах зөвшөөрлөө баталгаажуулна уу.", true, out);
    if (!text) { $("#avText").focus(); return say("Аватарын хэлэх текстийг бичнэ үү.", true, out); }
    if (text.length > MAX_TEXT) return say(`Текст ${MAX_TEXT} тэмдэгтээс хэтэрлээ. Богиносгоно уу.`, true, out);
    if (!voice) return say("Хоолойгоо сонгоно уу.", true, out);
    if (speaks && !talk.full) { $("#codeDlg").showModal(); return say("Ярьдаг аватар туршилтад байна. Нэвтрэх кодоо оруулах, эсвэл «Энгийн» хувилбарыг сонгоно уу.", true, out); }
    if (speaks && !talk.on) return say("Ярьдаг аватарыг нээхэд Render дээр FAL_KEY нэмэх хэрэгтэй. Одоохондоо «Энгийн» хувилбараар хийж болно.", true, out);
    const btn = $("#avMake"), captioned = picked("avcap") === "1";
    run(btn, "Уншиж байна…", async () => {
      const sound = await speech(text, voice), seconds = sound.pcm.length / sound.rate;
      if (seconds > MAX_SEC) throw new Error(`Яриа ${Math.round(seconds)} секунд болсон байна. ${MAX_SEC} секундээс богино болгоно уу.`);
      const cues = captioned ? captions(text, sound) : [];
      if (stop) return null;
      if (!speaks) return simple(p, sound, cues, (n) => { btn.textContent = `Видео хийж байна… ${Math.floor(n * 100)}%`; });
      btn.textContent = "Илгээж байна…";
      const still = Object.assign(document.createElement("canvas"), { width: W, height: H });
      compose(still.getContext("2d"), p);
      const jpeg = await new Promise((ok) => still.toBlob(ok, "image/jpeg", 0.92));
      const { id } = await (await api("avatar", { image: await b64(jpeg), audio: await b64(toMp3(sound)) })).json();
      const job = { id, cues, at: Date.now() };
      saved.set(job); // төлбөр гарсан ажлыг алдахгүй
      const blob = await finish(job, btn);
      if (blob) saved.set(null);
      return blob;
    });
  });

  function resume() {
    const job = saved.get();
    $("#avResume").hidden = !job || working || !talk.full || !talk.on;
  }
  $("#avResumeBtn").addEventListener("click", () => {
    const job = saved.get();
    if (job) run($("#avResumeBtn"), "Шалгаж байна…", async () => { const b = await finish(job, $("#avResumeBtn")); if (b) saved.set(null); return b; });
  });

  function voices() {
    const sel = $("#avVoice"), keep = sel.value;
    sel.replaceChildren(...VOICES.map((v) => new Option(v[2] ? `${v[1]} (${v[2]})` : v[1], v[0], false, v[0] === keep)));
  }
  window.openAvatar = async () => {
    if (!now) { list("e1"); show(people[0]).catch((e) => say(e.message, true, out)); }
    count();
    if (!VOICES.length) await loadVoices();
    voices();
    try { talk = await (await ask("avatar")).json(); } catch { talk = { on: false, full: false }; }
    $("#avDrawBox").hidden = !talk.full;
    if (!(talk.on && talk.full) && !openAvatar.set) document.querySelector('[name="avmove"][value="simple"]').checked = true;
    openAvatar.set = true;
    count(); resume();
  };
  $("#codeDlg").addEventListener("close", () => { if (location.hash === "#avatar") setTimeout(window.openAvatar, 300); });
  if (location.hash === "#avatar") window.openAvatar();
}
