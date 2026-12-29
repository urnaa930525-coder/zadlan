// Нээлттэй горим (PUBLIC_ACCESS=on): кодгүй хүн өдөрт цөөн удаа үнэгүй ашиглана.
// Тоолуур санах ойд байдаг тул сервер дахин асахад тэглэгдэнэ. Жинхэнэ зардлын
// хязгаарыг ElevenLabs болон Google-ийн түлхүүр дээр заавал тавина.
export const LIMITS = {
  speak: { each: 3, all: 60 },
  write: { each: 6, all: 200 },
  "write+": { each: 40, all: 1000 }, // багцтай хүний зохиол
  transcribe: { each: 2, all: 20 },
  avatar: { each: 30, all: 30 }, // кодтой хүмүүсийн нийт ярьдаг видео
  face: { each: 60, all: 60 },
  order: { each: 15, all: 500 },
};
export const PUBLIC_UPLOAD = 3_000_000;

let day = "", used = new Map();
const today = () => new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10); // Улаанбаатарын өдөр

export const isPublic = (env) => env.PUBLIC_ACCESS === "on";

// Боломжтой бол нэгийг тоолж, буцаах функц өгнө. Дууссан бол "each" эсвэл "all".
export function take(route, who) {
  const limit = LIMITS[route];
  if (!limit) return () => {};
  if (day !== today()) { day = today(); used = new Map(); }
  const mine = `${route}|${who}`, total = `${route}|*`, at = day;
  const get = (k) => used.get(k) || 0;
  if (get(total) >= limit.all) return "all";
  if (get(mine) >= limit.each) return "each";
  used.set(mine, get(mine) + 1);
  used.set(total, get(total) + 1);
  return () => {
    if (at !== day) return;
    used.set(mine, get(mine) - 1);
    used.set(total, get(total) - 1);
  };
}
