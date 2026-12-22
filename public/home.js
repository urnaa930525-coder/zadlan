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
// Өнгөт утаа: WebGL байхгүй бол CSS-ийн өнгөт дэвсгэр үлдэнэ.
const smoke = (() => {
  const el = document.getElementById("smoke");
  const gl = el.getContext("webgl", { antialias: false, powerPreference: "low-power" });
  if (!gl) { el.remove(); return () => {}; }
  const vs = "attribute vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }";
  const fs = `precision highp float; uniform vec2 r; uniform float t, k;
  float h(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
  float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
    return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
  float fbm(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 5; i++){ s += a*n(p); p = mat2(1.6,1.2,-1.2,1.6)*p + 3.7; a *= .5; } return s; }
  void main(){
    vec2 u = gl_FragCoord.xy / r, p = (gl_FragCoord.xy - .5*r) / min(r.x, r.y) * 1.7 + 8.;
    vec2 q = vec2(fbm(p + vec2(0., -t*.5)), fbm(p + vec2(5.2, 1.3 - t*.35)));
    vec2 w = vec2(fbm(p + 2.6*q + vec2(1.7, 9.2 - t*.4)), fbm(p + 2.6*q + vec2(8.3, 2.8 + t*.25)));
    float f = fbm(p + 2.4*w);
    vec3 c = mix(vec3(.13,.13,.30), vec3(.10,.36,.45), smoothstep(.35,.75, u.x*.55 + q.x*.7));
    c = mix(c, vec3(.66,.16,.36), smoothstep(.36,.68, w.x + (.35-u.x)*.28));
    c = mix(c, vec3(.95,.55,.34), smoothstep(.46,.78, w.y + (u.y-.55)*.30) * .9);
    c = mix(c, vec3(.99,.83,.66), smoothstep(.60,.86, f + (u.y-.5)*.18) * .7);
    c *= .52 + 1.02*f;
    c *= 1. - .30*exp(-5.*dot((u-vec2(.5,.48))*vec2(1.1,1.5), (u-vec2(.5,.48))*vec2(1.1,1.5)));
    c *= .92 + .10*k;
    c += (h(gl_FragCoord.xy + t) - .5) * .018;
    gl_FragColor = vec4(c, 1.);
  }`;
  const prog = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(prog, s);
  }
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { el.remove(); return () => {}; }
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const a = gl.getAttribLocation(prog, "p");
  gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
  const u = (name) => gl.getUniformLocation(prog, name), ur = u("r"), ut = u("t"), uk = u("k");
  let flow = 20, last = 0, drawn = -100;
  return (time) => {
    flow += Math.min(time - last, 60) * 0.00012 * energy * energy; last = time;
    if (time && time - drawn < 30) return; // 30 кадр хангалттай
    drawn = time;
    const s = Math.min(1, 900 / Math.max(el.clientWidth, el.clientHeight));
    const w = Math.round(el.clientWidth * s), h = Math.round(el.clientHeight * s);
    if (el.width !== w || el.height !== h) { el.width = w; el.height = h; gl.viewport(0, 0, w, h); }
    gl.uniform2f(ur, w, h); gl.uniform1f(ut, flow); gl.uniform1f(uk, energy);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
})();
function loop(t) { raf = 0; draw(t); smoke(t); if (visible && !still) raf = requestAnimationFrame(loop); }
new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible && !raf) raf = requestAnimationFrame(loop); }).observe(canvas);
addEventListener("resize", () => { if (still) { draw(0); smoke(0); } });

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
