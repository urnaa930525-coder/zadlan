// Дэвсгэр долгион: хүний ярианы хэмнэлтэй. Жишээ тоглож байвал хүчтэй болно.
const canvas = document.getElementById("wave");
const ctx = canvas.getContext("2d");
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
let energy = 1, playing = null, visible = true, raf = 0;

function speech(x) {
  const word = Math.max(0, Math.sin(x * 0.9) * 0.6 + Math.sin(x * 0.37 + 1) * 0.55 + 0.12);
  return word * (0.45 + 0.55 * Math.abs(Math.sin(x * 5.3) * Math.cos(x * 3.1)));
}
function draw(time) {
  const w = canvas.clientWidth, h = canvas.clientHeight, dpr = Math.min(devicePixelRatio || 1, 2);
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  energy += ((playing ? 1.35 : 1) - energy) * 0.05;
  const gap = w < 700 ? 6 : 8, bar = 1.5, mid = h * 0.5, max = h * 0.8;
  ctx.fillStyle = "#ffffff";
  for (let x = gap / 2; x < w; x += gap) {
    const bh = Math.max(bar, Math.min(1, speech(x * 0.011 + time * 0.0009) * energy) * max);
    ctx.beginPath();
    ctx.roundRect(x - bar / 2, mid - bh / 2, bar, bh, bar / 2);
    ctx.fill();
  }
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
