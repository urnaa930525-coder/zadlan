// Дуу оруулах: таних -> орчуулах -> мөр бүрийг уншуулах -> эх дуутай холиод видеонд буцааж хийх.
// Холилт, видео бүгд хэрэглэгчийн хөтөч дотор хийгдэнэ. Видеоны дүрсийг дахин шахахгүй, чанар хэвээр.
{
  const MIN = 5, HZ = 48000;
  let src = null, heard = null, to = "mn", lines = [], cast = {}, takes = new Map(), url = "", stop = false;
  const out = "#dubMsg";

  function pick(f) {
    if (!f || working) return;
    if (f.size > 200e6) return say("Файл 200 MB-аас том байна. Богиносгоод дахин оруулна уу.", true, "#dmsg");
    if (f.type.startsWith("audio/")) return say("Видео файл оруулна уу.", true, "#dmsg");
    src = f; heard = null; lines = []; cast = {}; takes = new Map(); clean();
    $("#dubName").textContent = f.name;
    $("#dubPick").textContent = "Өөр файл оруулах";
    $("#dubDrop").classList.add("has");
    if ($("#dubVideo").src) URL.revokeObjectURL($("#dubVideo").src);
    $("#dubVideo").src = URL.createObjectURL(f);
    $("#dubEdit").hidden = true; $("#dubListen").hidden = false; $("#dubListen").disabled = false;
    say("", false, "#dmsg"); say("", false, out);
  }
  function clean() {
    if (url) URL.revokeObjectURL(url);
    url = ""; $("#dubOut").removeAttribute("src"); $("#dubDone").hidden = true;
  }
  $("#dubFile").addEventListener("change", (e) => { pick(e.target.files[0]); e.target.value = ""; });
  for (const type of ["dragover", "dragleave", "drop"]) $("#dubDrop").addEventListener(type, (e) => {
    e.preventDefault();
    $("#dubDrop").classList.toggle("over", type === "dragover");
    if (type === "drop") pick(e.dataTransfer.files[0]);
  });

  // Нэг хүний нэг амьсгаагаар хэлсэн үгсийг нэг мөр болгоно.
  function group(words) {
    const list = [];
    let now = null;
    for (const w of words) {
      if (now && (w.who !== now.who || w.start - now.end > 0.8 || w.end - now.start > 9 || (/[.!?…。！？]$/.test(now.text) && now.end - now.start > 1.5))) now = null;
      if (now) { now.text += /[\u3040-\u30ff\u3400-\u9fff]$/.test(now.text) || /^[，。！？、]/.test(w.text) ? w.text : ` ${w.text}`; now.end = w.end; } else list.push(now = { ...w });
    }
    return list;
  }
  const lock = (on) => { working = on; $("#dubFile").disabled = $("#dubTo").disabled = on; };

  // Хэлээ солиход бичлэгийг дахин сонсохгүй, зөвхөн дахин орчуулна.
  $("#dubTo").addEventListener("change", () => {
    if (!heard) return;
    clean();
    $("#dubVideo").pause();
    $("#dubEdit").hidden = true; $("#dubListen").hidden = false;
    say("Хэлээ сольсон тул «Яриаг орчуулах» товчийг дахин дарна уу.", false, "#dmsg"); say("", false, out);
  });

  $("#dubListen").addEventListener("click", async () => {
    if (!src || working) return;
    lock(true);
    const btn = $("#dubListen");
    await busy(btn, "Дууг салгаж байна…", async () => {
      if (!heard) {
        const mp3 = await soundOf(src, (n) => { btn.textContent = `Дууг салгаж байна… ${n}%`; }, MIN);
        btn.textContent = "Яриаг таньж байна…";
        heard = group((await (await api("transcribe", mp3, { "x-dub": "1" })).json()).words);
      }
      const got = heard, lang = picked("dubto");
      btn.textContent = "Орчуулж байна…";
      const { lines: mn } = await (await api("translate", { to: lang, lines: got.map((l, i) => ({ who: l.who, text: l.text, seconds: room(got, i) })) })).json();
      to = lang;
      lines = got.map((l, i) => ({ ...l, mn: mn[i] || "" }));
      if (!VOICES.length) await loadVoices();
      if (!VOICES.length) throw new Error("Хоолойн жагсаалт ачаалагдсангүй. Дахин оролдоно уу.");
      [...new Set(lines.map((l) => l.who))].forEach((who, i) => { cast[who] ??= VOICES[i % VOICES.length][0]; });
      draw();
      $("#dubEdit").hidden = false; btn.hidden = true;
      sizes();
      const n = new Set(lines.map((l) => l.who)).size;
      say(`Орчуулга бэлэн. Видеонд ${n} хүн ярьсан. Хоолойгоо сонгож, орчуулгаа шалгаад «Дуу оруулах» товчийг дарна уу.`, false, "#dmsg");
    }, "#dmsg");
    lock(false);
  });
  // Дараагийн яриа эхлэх хүртэл хэдэн секунд зайтай вэ
  const room = (list, i) => Math.max(0.6, Math.min((list[i + 1]?.start ?? ($("#dubVideo").duration || list[i].end + 1.5)) - 0.08, list[i].end + 1.5) - list[i].start);

  function sizes() { for (const t of document.querySelectorAll("#dubLines textarea")) { t.style.height = "auto"; t.style.height = `${t.scrollHeight + 2}px`; } }
  function cost() {
    const n = lines.reduce((s, l) => s + (takes.has(key(l)) ? 0 : l.mn.trim().length), 0);
    $("#dubCost").textContent = `Уншуулах шинэ текст ${n} тэмдэгт, ойролцоогоор ${Math.round((n / 1000) * 0.08 * 3616).toLocaleString("en-US")}₮ зардал гарна.`;
  }
  const key = (l) => `${to}|${cast[l.who]}|${l.mn.trim()}`;
  function draw() {
    const people = Object.keys(cast);
    $("#cast").replaceChildren(...people.map((who, i) => {
      const label = document.createElement("label"), sel = document.createElement("select");
      for (const v of VOICES) sel.append(new Option(v[2] ? `${v[1]} (${v[2]})` : v[1], v[0], false, v[0] === cast[who]));
      sel.addEventListener("change", () => { cast[who] = sel.value; cost(); });
      label.append(`${i + 1}-р хоолой`, sel);
      return label;
    }));
    $("#castAdd").hidden = people.length >= 5;
    $("#dubLines").replaceChildren(...lines.map((l, i) => {
      const li = document.createElement("li"), side = document.createElement("div"), main = document.createElement("div");
      const who = document.createElement("select");
      people.forEach((p, n) => who.append(new Option(`${n + 1}-р хоолой`, p, false, p === l.who)));
      who.setAttribute("aria-label", `${i + 1}-р мөрийг унших хоолой`);
      who.disabled = people.length < 2;
      who.addEventListener("change", () => { l.who = heard[i].who = who.value; cost(); });
      const at = Object.assign(document.createElement("button"), { type: "button", className: "link", textContent: clock(l.start) });
      at.setAttribute("aria-label", `${clock(l.start)}-аас тоглуулах`);
      at.addEventListener("click", () => { $("#dubVideo").currentTime = l.start; $("#dubVideo").play().catch(() => {}); });
      const ear = Object.assign(document.createElement("button"), { type: "button", className: "link", textContent: "Сонсох" });
      ear.addEventListener("click", () => l.mn.trim() && !working && busy(ear, "…", async () => {
        const t = await take(l);
        playing?.pause();
        playing = Object.assign(new Audio(URL.createObjectURL(toMp3(t))), {});
        $("#dubVideo").pause();
        playing.play().catch(() => {});
        cost();
      }, out));
      const box = Object.assign(document.createElement("textarea"), { rows: 1, value: l.mn, maxLength: 600 });
      box.setAttribute("aria-label", `${i + 1}-р мөрийн орчуулга`);
      box.addEventListener("input", () => { l.mn = box.value; sizes(); cost(); });
      side.append(at, who, ear);
      main.append(Object.assign(document.createElement("p"), { className: "hint", textContent: l.text }), box, Object.assign(document.createElement("small"), { className: "bad", hidden: true, textContent: "Зурагнаасаа хоцорч уншина. Богиносговол илүү таарна." }));
      li.append(side, main);
      return li;
    }));
    cost();
  }

  // Нэг хүн ярьсан ч мөрүүдийг өөр өөр хоолойгоор уншуулж болно.
  $("#castAdd").addEventListener("click", () => {
    if (working) return;
    const used = Object.values(cast);
    cast[`extra_${used.length}`] = (VOICES.find((v) => !used.includes(v[0])) || VOICES[0])[0];
    draw(); sizes();
    say("Хоолой нэмлээ. Мөр бүрийг аль хоолой уншихыг хажуугаас нь сонгоно уу.", false, "#dmsg");
  });

  // Нэг текстийг нэг хоолойгоор нэг л удаа уншуулна: засаагүй мөр дахин зардал гаргахгүй.
  async function take(l) {
    const k = key(l);
    if (!takes.has(k)) {
      const { pcm, rate } = parseWav(await (await api("speak", { mode: "single", text: l.mn.trim(), voice: cast[l.who], tone: "natural", lang: to })).arrayBuffer());
      let a = 0, b = pcm.length;
      while (a < b && Math.abs(pcm[a]) < 250) a++;
      while (b > a && Math.abs(pcm[b - 1]) < 250) b--;
      takes.set(k, { pcm: pcm.slice(Math.max(0, a - 480), b + 1200), rate });
    }
    return takes.get(k);
  }

  // Өнгийг нь өөрчлөхгүйгээр яриаг хурдасгана (WSOLA).
  function faster(x, k) {
    if (k <= 1.01) return x;
    const win = 960, hop = win / 2, seek = 240, y = new Float32Array(Math.ceil(x.length / k) + win * 2);
    let from = 0;
    for (let o = 0; ; o += hop) {
      const want = Math.round(o * k);
      let best = want;
      if (o) {
        let top = -Infinity;
        for (let d = -seek; d <= seek; d += 4) {
          const p = want + d;
          if (p < 0) continue;
          let sum = 0;
          for (let i = 0; i < hop; i += 4) sum += (x[p + i] || 0) * (x[from + hop + i] || 0);
          if (sum > top) { top = sum; best = p; }
        }
      }
      if (best + hop >= x.length) return y.subarray(0, o + hop);
      for (let i = 0; i < win; i++) y[o + i] += (x[best + i] || 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / win));
      from = best;
    }
  }

  async function mix(ready, duck, top, open) {
    const base = await openSound(src, HZ, 2);
    // Эхлээд мөр бүрийг хаана, ямар хурдаар тавихаа тооцно. Сүүлийн үг тасрахгүй.
    let free = 0;
    const long = [], spans = [], put = ready.map(({ l, t, i }, n) => {
      const at = Math.max(l.start, free), full = t.pcm.length / t.rate;
      const until = ready[n + 1]?.l.start ?? base.duration - 0.1;
      const need = full / Math.max(0.3, until - at - 0.05);
      const y = faster(Float32Array.from(t.pcm, (v) => v / 32768), Math.min(top, need));
      if (need > top + 0.2) long.push(i);
      free = at + y.length / t.rate + 0.05;
      spans.push([l.start, Math.max(l.end, free)]);
      return { at, y, rate: t.rate };
    });
    const extra = Math.max(0, free + 0.25 - base.duration);
    const ctx = new OfflineAudioContext(2, base.length + Math.ceil(extra * HZ), HZ);
    const bed = ctx.createBufferSource(), gain = ctx.createGain();
    bed.buffer = base;
    bed.connect(gain).connect(ctx.destination);
    gain.gain.setValueAtTime(open ? 1 : 0, 0);
    bed.start();
    put.forEach(({ at, y, rate }) => {
      const buf = ctx.createBuffer(1, y.length, rate), node = ctx.createBufferSource();
      buf.copyToChannel(y, 0);
      node.buffer = buf;
      node.connect(ctx.destination);
      node.start(at);
    });
    // Ойрхон яриануудын хооронд эх дууг савлуулахгүй нэгтгэнэ.
    const flat = [];
    for (const s of spans) { const p = flat.at(-1); if (p && s[0] - p[1] < 0.6) p[1] = Math.max(p[1], s[1]); else flat.push(s); }
    if (open) for (const [a, b] of flat) {
      gain.gain.setValueAtTime(1, Math.max(0, a - 0.15)); gain.gain.linearRampToValueAtTime(duck, Math.max(0.01, a));
      gain.gain.setValueAtTime(duck, b); gain.gain.linearRampToValueAtTime(1, b + 0.3);
    }
    return { sound: await ctx.startRendering(), long, extra };
  }

  async function join(sound, extra) {
    const m = await import("/mediabunny.js");
    const input = new m.Input({ source: new m.BlobSource(src), formats: m.ALL_FORMATS });
    try {
      const track = await input.getPrimaryVideoTrack().catch(() => null);
      if (!track) throw new Error("Энэ файлд видео алга. MP4 эсвэл MOV оруулна уу.");
      const codec = await track.getCodec(), format = new m.Mp4OutputFormat({ fastStart: "in-memory" });
      if (!codec || !format.getSupportedVideoCodecs().includes(codec)) throw new Error("Энэ видеоны форматыг MP4 болгож чадахгүй байна. H.264 MP4 болгоод оруулна уу.");
      const voice = await m.getFirstEncodableAudioCodec(["aac", "opus"], { numberOfChannels: 2, sampleRate: HZ });
      if (!voice) throw new Error("Энэ хөтөч дуу шахаж чадахгүй байна. Chrome-оор нээнэ үү.");
      const target = new m.BufferTarget(), output = new m.Output({ format, target });
      const pic = new m.EncodedVideoPacketSource(codec), aud = new m.AudioBufferSource({ codec: voice, quality: m.QUALITY_HIGH });
      output.addVideoTrack(pic, { rotation: await track.getRotation() });
      output.addAudioTrack(aud);
      await output.start();
      const meta = { decoderConfig: await track.getDecoderConfig() };
      await Promise.all([
        (async () => { let first = true; let held = null;
          const push = async (p) => { await pic.add(p, first ? meta : undefined); first = false; };
          for await (const p of new m.EncodedPacketSink(track).packets()) { if (held) await push(held); held = p; }
          // Яриа видеоноос урт бол сүүлийн зургийг барьж байлгана.
          if (held) await push(extra ? held.clone({ duration: held.duration + extra }) : held);
          pic.close(); })(),
        (async () => { await aud.add(sound); aud.close(); })(),
      ]);
      await output.finalize();
      return new Blob([target.buffer], { type: "video/mp4" });
    } finally { input.dispose(); }
  }

  $("#origSound").addEventListener("change", () => { $("#duckBox").hidden = picked("orig") === "0"; });

  $("#dubStop").addEventListener("click", () => { stop = true; });
  $("#dubMake").addEventListener("click", async () => {
    if (!src || working) return;
    const list = lines.map((l, i) => ({ l, i })).filter(({ l }) => l.mn.trim());
    if (!list.length) return say("Орчуулга хоосон байна.", true, out);
    lock(true); stop = false; clean();
    $("#dubVideo").pause(); playing?.pause();
    $("#dubStop").hidden = false;
    const btn = $("#dubMake");
    await busy(btn, "Уншиж байна…", async () => {
      say("Дуустал хуудсаа нээлттэй байлгаарай.", false, out);
      let next = 0, done = 0;
      const worker = async () => {
        while (next < list.length && !stop) {
          const item = list[next++];
          try { item.t = await take(item.l); } catch (e) { stop = true; throw e; }
          btn.textContent = `Уншиж байна… ${++done}/${list.length}`;
        }
      };
      const ran = await Promise.allSettled([worker(), worker()]);
      cost();
      const bad = ran.find((r) => r.status === "rejected");
      if (bad) throw bad.reason;
      if (stop) return say("Зогсоолоо. Уншсан мөрүүд хадгалагдсан.", false, out);
      $("#dubStop").hidden = true;
      btn.textContent = "Нэгтгэж байна…";
      try {
        const { sound, long, extra } = await mix(list, Number(picked("duck")), Number(picked("pace")), picked("orig") === "1");
        [...$("#dubLines").children].forEach((li, i) => { li.querySelector(".bad").hidden = !long.includes(i); });
        const blob = await join(sound, extra);
        url = URL.createObjectURL(blob);
        $("#dubOut").src = url;
        Object.assign($("#dubLink"), { href: url, download: `${src.name.replace(/\.[^.]+$/, "")}-${to}.mp4`, textContent: `Видео татах, ${(blob.size / 1e6).toFixed(1)} MB` });
        $("#dubDone").hidden = false;
        say(`Бэлэн боллоо.${extra > 0.05 ? ` Яриа урт тул видеоны төгсгөлийг ${extra.toFixed(1)} секунд сунгалаа.` : ""}${long.length ? ` ${long.length} мөр урт байна, улаанаар тэмдэглэсэн.` : " Доор үзээрэй."}`, false, out);
        $("#dubDone").scrollIntoView({ block: "start", behavior: "smooth" });
      } catch (e) {
        if (/[А-Яа-я]/.test(e.message)) throw e;
        console.error(e);
        throw new Error("Видеог нэгтгэж чадсангүй. Богино видеогоор, эсвэл Chrome дээр дахин оролдоно уу.");
      }
    }, out);
    $("#dubStop").hidden = true;
    lock(false);
  });
  addEventListener("hashchange", sizes);
}
