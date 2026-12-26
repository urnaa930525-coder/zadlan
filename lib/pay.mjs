// Багц худалдаа: QPay нэхэмжлэх, худалдан авагчийн үлдэгдэл.
// PAYMENTS=on, DATABASE_URL, QPAY_* бүгд байж байж ажиллана. Аль нэг нь дутуу бол худалдаа харагдахгүй.
import { createHash, randomBytes } from "node:crypto";
import { AppError } from "./core.mjs";

// Нэг эрх = 600 хүртэл тэмдэгт уншуулалт эсвэл нэг бичлэг (15 минут хүртэл).
export const PACKS = [
  { id: "s", uses: 10, price: 9900 },
  { id: "m", uses: 30, price: 24900 },
  { id: "l", uses: 100, price: 69900 },
];

export const paymentsOn = (env) => env.PAYMENTS === "on"
  && ["DATABASE_URL", "QPAY_CLIENT_ID", "QPAY_CLIENT_SECRET", "QPAY_INVOICE_CODE"].every((k) => env[k]);

const hash = (code) => createHash("sha256").update(code).digest("hex");
const SHAPE = /^ZR(-[0-9A-HJKMNP-TV-Z]{4}){5}$/;
const clean = (code) => String(code || "").trim().toUpperCase();
function newCode() {
  const abc = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
  const s = [...randomBytes(20)].map((b) => abc[b % 32]).join("");
  return "ZR-" + s.match(/.{4}/g).join("-");
}

let ready;
async function db(env) {
  ready ||= (async () => {
    const { Pool } = await import("./vendor/pg.mjs");
    const outside = new URL(env.DATABASE_URL).hostname.includes(".") && !/localhost|127\.0\.0\.1/.test(env.DATABASE_URL);
    const pool = new Pool({ connectionString: env.DATABASE_URL, max: 4, connectionTimeoutMillis: 10_000, ssl: outside ? true : undefined });
    pool.on("error", (e) => console.error("DB", e.message));
    await pool.query(`create table if not exists zarlan_accounts (
      id text primary key, uses_left int not null check (uses_left >= 0), created_at timestamptz not null default now())`);
    await pool.query(`create table if not exists zarlan_orders (
      no text primary key, account text not null, pack text not null, uses int not null, price int not null,
      invoice_id text, status text not null default 'pending', created_at timestamptz not null default now(), paid_at timestamptz)`);
    return pool;
  })();
  try { return await ready; } catch (e) {
    ready = undefined;
    console.error("DB", e.message);
    throw new AppError(503, "Багцын бүртгэл түр ажиллахгүй байна. Түр хүлээгээд дахин оролдоно уу.");
  }
}

export async function accountOf(code, env) {
  const c = clean(code);
  if (!paymentsOn(env) || !SHAPE.test(c)) return null;
  const { rows } = await (await db(env)).query("select id, uses_left from zarlan_accounts where id = $1", [hash(c)]);
  return rows[0] ? { id: rows[0].id, left: rows[0].uses_left } : null;
}

// Нэг эрх хасна. Амжилтгүй бол буцаах функцийг дуудна.
export async function spendOne(id, env) {
  const pool = await db(env);
  const { rows } = await pool.query("update zarlan_accounts set uses_left = uses_left - 1 where id = $1 and uses_left > 0 returning uses_left", [id]);
  if (!rows[0]) return null;
  return { left: rows[0].uses_left, refund: () => pool.query("update zarlan_accounts set uses_left = uses_left + 1 where id = $1", [id]) };
}

let token = { value: "", until: 0 };
async function qpay(path, env, body) {
  const base = env.QPAY_BASE_URL || "https://merchant.qpay.mn";
  const call = (url, headers, data) => fetch(url, {
    method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: data && JSON.stringify(data), signal: AbortSignal.timeout(20_000),
  });
  try {
    if (Date.now() > token.until) {
      const basic = Buffer.from(`${env.QPAY_CLIENT_ID}:${env.QPAY_CLIENT_SECRET}`).toString("base64");
      const res = await call(env.QPAY_AUTH_URL || `${base}/v2/auth/token`, { Authorization: `Basic ${basic}` });
      if (!res.ok) throw new Error(`auth ${res.status}`);
      const t = await res.json();
      // QPay expires_in-ийг заримдаа секунд, заримдаа эцсийн хугацаагаар өгдөг.
      const secs = t.expires_in > 1e9 ? t.expires_in - Date.now() / 1000 : t.expires_in || 3600;
      token = { value: t.access_token, until: Date.now() + Math.max(30, Math.min(secs, 3600) - 60) * 1000 };
    }
    const res = await call(`${base}/v2/${path}`, { Authorization: `Bearer ${token.value}` }, body);
    if (!res.ok) {
      if (res.status === 401) token.until = 0;
      throw new Error(`${path} ${res.status} ${(await res.text()).slice(0, 300)}`);
    }
    return await res.json();
  } catch (e) {
    console.error("QPay", e.message);
    throw new AppError(502, "QPay-тэй холбогдож чадсангүй. Түр хүлээгээд дахин оролдоно уу.");
  }
}

// Захиалга. Хүчинтэй кодтой хүний багц тэр код дээр нэмэгдэнэ, бусдад шинэ код өгнө.
export async function order(packId, code, env, site) {
  const pack = PACKS.find((p) => p.id === packId);
  if (!pack) throw new AppError(400, "Багцаа сонгоно уу.");
  const pool = await db(env);
  const mine = (await accountOf(code, env)) ? clean(code) : newCode();
  const no = "ZR" + randomBytes(12).toString("hex");
  await pool.query("insert into zarlan_orders (no, account, pack, uses, price) values ($1, $2, $3, $4, $5)", [no, hash(mine), pack.id, pack.uses, pack.price]);
  const inv = await qpay("invoice", env, {
    invoice_code: env.QPAY_INVOICE_CODE, sender_invoice_no: no, invoice_receiver_code: "terminal",
    invoice_description: `NextVoice: ${pack.uses} эрх`, amount: pack.price, callback_url: `${site}/api/qpay/callback?no=${no}`,
  });
  await pool.query("update zarlan_orders set invoice_id = $2 where no = $1", [no, inv.invoice_id]);
  return { no, code: mine, price: pack.price, uses: pack.uses, qr: inv.qr_image,
    links: (inv.urls || []).filter((u) => /^[a-z][a-z0-9+.-]*:/i.test(u.link) && !/^(javascript|data|vbscript):/i.test(u.link)).map((u) => ({ name: String(u.description || u.name || "Банк").slice(0, 40), link: u.link })) };
}

const checked = new Map(); // захиалга бүрийг QPay-ээс 4 секундэд нэгээс олон асуухгүй
export async function settle(no, env) {
  if (!/^ZR[0-9a-f]{24}$/.test(no || "")) throw new AppError(404, "Захиалга олдсонгүй.");
  const pool = await db(env);
  const { rows: [o] } = await pool.query("select * from zarlan_orders where no = $1", [no]);
  if (!o) throw new AppError(404, "Захиалга олдсонгүй.");
  if (o.status !== "paid" && o.invoice_id && Date.now() - (checked.get(no) || 0) > 4000) {
    if (checked.size > 5000) checked.clear();
    checked.set(no, Date.now());
    const r = await qpay("payment/check", env, { object_type: "INVOICE", object_id: o.invoice_id, offset: { page_number: 1, page_limit: 100 } });
    const sum = (r.rows || []).filter((p) => String(p.payment_status).toUpperCase() === "PAID").reduce((n, p) => n + Number(p.payment_amount || 0), 0);
    if (sum >= o.price) {
      // Нэг алхмаар: давхар дуудлага эрхийг хоёр удаа нэмэхгүй.
      await pool.query(`with done as (update zarlan_orders set status = 'paid', paid_at = now() where no = $1 and status <> 'paid' returning account, uses)
        insert into zarlan_accounts (id, uses_left) select account, uses from done
        on conflict (id) do update set uses_left = zarlan_accounts.uses_left + excluded.uses_left`, [no]);
      o.status = "paid";
    }
  }
  if (o.status !== "paid") return { paid: false };
  const { rows: [a] } = await pool.query("select uses_left from zarlan_accounts where id = $1", [o.account]);
  return { paid: true, left: a?.uses_left ?? o.uses };
}
