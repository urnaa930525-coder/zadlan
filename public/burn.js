// Хадмалыг видеон дээр шингээнэ. Бүх ажил хэрэглэгчийн хөтөч дотор хийгдэнэ, видео серверт очихгүй.
const MAX_SIDE = 1920;
const LOOKS = { plain: null, dark: "#000000c7", wine: "#5c1226" };
const look = () => ({ box: LOOKS[picked("look")], scale: Number(picked("big")), place: picked("place") });
let conversion = null, resultUrl = "", resultFile = null;

// Урьдчилан харах болон бэлэн видео хоёр яг нэг функцээр зурагдана.
function drawCaption(c, w, h, text, { box, scale, place }) {
  if (!text) return;
  const size = Math.min(w, h * 0.9) * 0.066 * scale, line = size * 1.28, room = w * 0.86;
  c.save();
  c.font = `800 ${size}px "Golos Text Variable", sans-serif`;
  c.textAlign = "center"; c.textBaseline = "middle"; c.lineJoin = "round";
  const lines = [];
  for (const part of text.split("\n")) {
    let now = "";
    for (const word of part.split(/\s+/).filter(Boolean)) {
      const next = now ? `${now} ${word}` : word;
      if (now && c.measureText(next).width > room) { lines.push(now); now = word; } else now = next;
    }
    if (now) lines.push(now);
  }
  const tall = lines.length * line;
  // Босоо видеонд доод хэсэг нь Reels-ийн бичвэрт халхлагддаг тул дээшлүүлнэ.
  const top = place === "top" ? h * 0.12 : place === "middle" ? (h - tall) / 2 : h * (h > w ? 0.8 : 0.9) - tall;
  if (box) {
    c.fillStyle = box;
    const wide = Math.max(...lines.map((l) => Math.min(c.measureText(l).width, room))) + size * 0.9;
    c.beginPath(); c.roundRect((w - wide) / 2, top - size * 0.22, wide, tall + size * 0.44, size * 0.18); c.fill();
  }
  lines.forEach((l, i) => {
    const y = top + line * (i + 0.5);
    if (!box) { c.strokeStyle = "#000000e6"; c.lineWidth = size * 0.2; c.strokeText(l, w / 2, y, room); }
    c.fillStyle = "#fff";
    c.fillText(l, w / 2, y, room);
  });
  c.restore();
}

function paintCaption(text) {
  const v = $("#video"), el = $("#caption"), dpr = devicePixelRatio || 1;
  const vw = v.videoWidth || v.clientWidth, vh = v.videoHeight || v.clientHeight;
  if (!v.clientWidth || !vw) return;
  const k = Math.min(v.clientWidth / vw, v.clientHeight / vh), w = vw * k, h = vh * k;
  el.width = Math.round(w * dpr); el.height = Math.round(h * dpr);
  Object.assign(el.style, { width: `${w}px`, height: `${h}px`, left: `${v.offsetLeft + (v.clientWidth - w) / 2}px`, top: `${v.offsetTop + (v.clientHeight - h) / 2}px` });
  const c = el.getContext("2d");
  c.scale(dpr, dpr);
  drawCaption(c, w, h, text, look());
}

function resetBurn() {
  if (resultUrl) URL.revokeObjectURL(resultUrl);
  resultUrl = ""; resultFile = null;
  $("#done").hidden = true;
  $("#burnBox").hidden = Boolean(file?.type.startsWith("audio/"));
  say("", false, "#burnMsg");
  $("#caption").width = 0;
}

let ticking = false;
function tick() { caption(); ticking = !$("#video").paused; if (ticking) requestAnimationFrame(tick); }
$("#video").addEventListener("play", () => { if (!ticking) { ticking = true; tick(); } });
$("#video").addEventListener("loadedmetadata", caption);
addEventListener("resize", () => { if (heard) caption(); });
document.querySelectorAll('[name="look"], [name="big"], [name="place"]').forEach((r) => r.addEventListener("change", () => {
  // Хадмалгүй хэсэгт зогссон бол эхний хадмал дээр очиж загварыг харуулна.
  const v = $("#video"), first = cues.find((c) => c.text.trim());
  if (first && v.paused && !cues.some((c) => v.currentTime >= c.start && v.currentTime < c.end)) v.currentTime = first.start + 0.02;
  caption();
}));

async function burn(source, list, style, progress) {
  if (!("VideoEncoder" in window)) throw new Error("Энэ хөтөч видео боловсруулж чадахгүй байна. Chrome эсвэл Safari-гийн сүүлийн хувилбараар нээнэ үү.");
  const m = await import("/mediabunny.js");
  await document.fonts.load('800 40px "Golos Text Variable"', list.map((c) => c.text).join(" ") || "Өү");
  const input = new m.Input({ source: new m.BlobSource(source), formats: m.ALL_FORMATS });
  try {
    const track = await input.getPrimaryVideoTrack().catch(() => null);
    if (!track) throw new Error("Энэ файлд видео алга. MP4 эсвэл MOV оруулна уу.");
    if (!(await track.canDecode())) throw new Error("Энэ хөтөч уг видеоны форматыг нээж чадахгүй байна. iPhone-ы видео бол утсаараа Safari дээр хийх, эсвэл H.264 MP4 болгоод оруулна уу.");
    const [tw, th] = [await track.getDisplayWidth(), await track.getDisplayHeight()];
    const k = Math.min(1, MAX_SIDE / Math.max(tw, th)), even = (n) => Math.max(2, Math.round((n * k) / 2) * 2);
    const width = even(tw), height = even(th);
    const canvas = Object.assign(document.createElement("canvas"), { width, height });
    const c = canvas.getContext("2d", { alpha: false });
    const codec = await m.getFirstEncodableVideoCodec(["avc", "hevc", "vp9"], { width, height });
    if (!codec) throw new Error("Энэ төхөөрөмж ийм хэмжээтэй видео гаргаж чадахгүй байна.");
    const target = new m.BufferTarget();
    const output = new m.Output({ format: new m.Mp4OutputFormat({ fastStart: "in-memory" }), target });
    conversion = await m.Conversion.init({
      input, output, tracks: "primary",
      // AAC бол хэвээр нь хуулна, өөр формат бол утас, Instagram-д тоглох AAC болгоно.
      audio: (await m.canEncodeAudio("aac")) ? { codec: "aac" } : {},
      video: {
        width, height, fit: "fill", codec, quality: m.QUALITY_HIGH, forceTranscode: true, allowTransformationMetadata: false,
        process(sample) {
          const t = sample.timestamp;
          sample.draw(c, 0, 0, width, height);
          drawCaption(c, width, height, list.find((q) => t >= q.start && t < q.end)?.text.trim() || "", style);
          style.mark?.(c, width, height);
          return canvas;
        },
      },
    });
    if (!conversion.isValid) throw new Error("Энэ видеог хөрвүүлж чадсангүй. H.264 MP4 болгоод дахин оруулна уу.");
    const mute = conversion.discardedTracks.some((d) => d.track.type === "audio");
    if (mute) throw new Error("Видеоны дууг хадгалж чадсангүй. H.264 MP4 болгоод дахин оруулна уу.");
    conversion.onProgress = progress;
    await conversion.execute();
    return new Blob([target.buffer], { type: "video/mp4" });
  } finally {
    input.dispose();
  }
}

$("#burnBtn").addEventListener("click", async () => {
  if (!file || working) return;
  const list = cues.filter((c) => c.text.trim()).map((c) => ({ ...c }));
  if (!list.length) return say("Хадмал хоосон байна.", true, "#burnMsg");
  const btn = $("#burnBtn"), source = file;
  resetBurn();
  $("#video").pause();
  working = true;
  let stopped = false, lock = null;
  $("#stopBtn").onclick = () => { stopped = true; conversion?.cancel(); };
  $("#stopBtn").hidden = false;
  show();
  try { lock = await navigator.wakeLock?.request("screen"); } catch { /* дэлгэц унтарч магадгүй */ }
  await busy(btn, "Хадмал оруулж байна… 0%", async () => {
    say("Дуустал хуудсаа нээлттэй байлгаарай.", false, "#burnMsg");
    try {
      const blob = await burn(source, list, look(), (p) => { btn.textContent = `Хадмал оруулж байна… ${Math.floor(p * 100)}%`; });
      if (stopped) return say("Зогсоолоо.", false, "#burnMsg");
      const name = `${source.name.replace(/\.[^.]+$/, "")}-hadmal.mp4`;
      resultFile = new File([blob], name, { type: "video/mp4" });
      resultUrl = URL.createObjectURL(resultFile);
      Object.assign($("#mp4Link"), { href: resultUrl, download: name });
      $("#mp4Link").textContent = `Видео татах, ${(blob.size / 1e6).toFixed(1)} MB`;
      $("#shareBtn").hidden = !(matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [resultFile] }));
      $("#done").hidden = false;
      say("Видео бэлэн боллоо.", false, "#burnMsg");
      $("#done").scrollIntoView({ block: "nearest" });
    } catch (e) {
      if (stopped) return say("Зогсоолоо.", false, "#burnMsg");
      if (/[А-Яа-я]/.test(e.message)) throw e;
      console.error(e);
      throw new Error("Видеог боловсруулж чадсангүй. Богино видеогоор, эсвэл Chrome дээр дахин оролдоно уу.");
    }
  }, "#burnMsg");
  conversion = null;
  lock?.release().catch(() => {});
  $("#stopBtn").hidden = true;
  working = false;
  show();
});
$("#shareBtn").addEventListener("click", () => navigator.share({ files: [resultFile] }).catch(() => {}));
addEventListener("beforeunload", (e) => { if (working) e.preventDefault(); });

addEventListener("hashchange", route);
route();
