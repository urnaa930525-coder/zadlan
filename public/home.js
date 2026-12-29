// Нүүрний дэвсгэр: ярианы хэмнэлээр амьсгалах дууны тойргууд, эргэн тойронд нь хөвөх бөмбөлөг.
// Жишээ тоглож байвал тойрог илүү хүчтэй доргино.
const canvas = document.getElementById("wave");
const ctx = canvas.getContext("2d");
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
let energy = 1, playing = null, visible = true, raf = 0;
// [хэвтээ, босоо, хэмжээ, хурд, бүдэг эсэх]
const BALLS = [[.09, .3, 24, .7], [.2, .62, 15, 1], [.05, .82, 19, .6], [.3, .2, 13, 1.2, 1], [.34, .88, 26, .5], [.66, .16, 18, .9], [.8, .34, 30, .55], [.93, .58, 14, 1.1], [.74, .8, 21, .8], [.9, .88, 12, 1.3, 1], [.53, .93, 10, 1.4, 1], [.14, .1, 10, 1.2, 1]];

function speech(x) {
  const word = Math.max(0, Math.sin(x * 0.9) * 0.6 + Math.sin(x * 0.37 + 1) * 0.55 + 0.12);
  return word * (0.45 + 0.55 * Math.abs(Math.sin(x * 5.3) * Math.cos(x * 3.1)));
}
function ball(x, y, r, soft) {
  const g = soft ? ctx.createRadialGradient(x, y, 0, x, y, r * 1.7) : ctx.createRadialGradient(x - r * .3, y - r * .35, r * .05, x, y, r);
  if (soft) { g.addColorStop(0, "#a9e6e6"); g.addColorStop(.35, "#a9e6e6aa"); g.addColorStop(1, "#a9e6e600"); }
  else { g.addColorStop(0, "#ffffff"); g.addColorStop(.16, "#a9e6e6"); g.addColorStop(1, "#3a9da8"); }
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(x, y, soft ? r * 1.7 : r, 0, 7); ctx.fill();
}
// Доод талын торон гадаргуу: төв рүүгээ татагдсан юүлүүр, удаан эргэнэ
function floor(w, h, s) {
  const f = Math.max(w * .36, 330), top = h * .7, cx = w / 2;
  const at = (R, t) => { const z = 3.1 + R * Math.sin(t); return z < .5 ? null : [cx + f * R * Math.cos(t) / z, top + f * (1 + 1.5 / (1 + (R / .55) ** 2)) / z - f * .12]; };
  const run = (n, get) => { let pen = false; for (let i = 0; i <= n; i++) { const p = get(i); if (!p || p[1] > h + 80 || Math.abs(p[0] - cx) > w) { pen = false; continue; } pen ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); pen = true; } };
  ctx.beginPath();
  for (let R = .05; R < 9; R *= 1.2) run(90, (i) => at(R, i / 90 * Math.PI * 2));
  for (let k = 0; k < 60; k++) run(28, (i) => at(.05 * 1.2 ** i, k / 60 * Math.PI * 2 + s * .03));
  ctx.strokeStyle = "rgba(255,255,255,.34)"; ctx.lineWidth = 1; ctx.stroke();
}
function draw(time) {
  const w = canvas.clientWidth, h = canvas.clientHeight, dpr = Math.min(devicePixelRatio || 1, 2);
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  energy += ((playing ? 1.8 : 1) - energy) * 0.05;
  floor(w, h, time / 1000);
  const s = time / 1000, cx = w / 2, cy = h * .535, R = Math.min(w * (w < 700 ? .47 : .32), h * .385);
  // Гол тойрог: тойрсон дууны долгион
  const n = Math.round((R * 2 * Math.PI) / 9);
  ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 2.4; ctx.lineCap = "round";
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2, mirror = Math.min(i, n - i);
    const len = 1.5 + speech(mirror * .16 + s * 1.3) * energy * R * .1;
    ctx.moveTo(cx + Math.cos(a) * (R - len), cy + Math.sin(a) * (R - len));
    ctx.lineTo(cx + Math.cos(a) * (R + len), cy + Math.sin(a) * (R + len));
  }
  ctx.stroke();
  // Гадагш тэлэх дууны тойргууд
  for (let k = 0; k < 3; k++) {
    const p = ((s * .09 + k / 3) % 1), r = R * (1.16 + p * .75);
    ctx.strokeStyle = `rgba(200,244,242,${(1 - p) * Math.min(1, p * 8) * .5})`; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.stroke();
  }
  const scale = w < 700 ? .6 : 1;
  for (const [x, y, r, v, soft] of BALLS) ball(x * w + Math.sin(s * v * .5 + x * 20) * 16, y * h + Math.cos(s * v * .42 + y * 20) * 20, r * scale, soft);
}
function loop(t) { raf = 0; draw(t); if (visible && !still) raf = requestAnimationFrame(loop); }
new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible && !raf) raf = requestAnimationFrame(loop); }).observe(canvas);
addEventListener("resize", () => { if (still) draw(0) });

for (const li of document.querySelectorAll(".ads li")) {
  const btn = li.querySelector("button");
  const text = li.querySelector("p").textContent;
  const src = `/samples/${li.dataset.file}.mp3`;
  let audio = null;
  fetch(src, { method: "HEAD" }).then((r) => {
    if (!r.ok || !/audio/.test(r.headers.get("content-type") || "")) return;
    audio = new Audio(src);
    btn.textContent = "Сонсох";
    audio.addEventListener("play", () => { if (playing && playing !== audio) playing.pause(); playing = audio; li.classList.add("on"); btn.textContent = "Зогсоох"; });
    audio.addEventListener("pause", () => { if (playing === audio) playing = null; li.classList.remove("on"); btn.textContent = "Сонсох"; });
  }).catch(() => {});
  btn.addEventListener("click", () => {
    if (audio) return audio.paused ? audio.play().catch(() => {}) : audio.pause();
    try { sessionStorage.setItem("zarlan-draft", JSON.stringify({ mode: li.dataset.mode, text })); } catch { /* хадгалалт хаалттай */ }
    location.href = "/studio.html";
  });
}

// Худалдаа нээлттэй үед л багцын товч идэвхжинэ. Үнийг серверээс авна.
fetch("/api/packs").then((r) => r.json()).then((d) => {
  if (!d.on) return;
  for (const a of document.querySelectorAll(".packs .buy")) {
    if (!d.packs.some((p) => p.id === a.dataset.pack)) continue;
    a.href = `/studio.html?bagts=${a.dataset.pack}`;
    a.textContent = "Багц авах";
  }
}).catch(() => {});
