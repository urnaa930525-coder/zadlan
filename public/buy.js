// Багц авах: сонгоно, QPay-ээр төлнө, код авна. Серверт худалдаа унтраалттай бол юу ч харагдахгүй.
{
  const dlg = $("#buyDlg"), WAIT = "zarlan-order";
  const money = (n) => n.toLocaleString("en-US") + "₮";
  const step = (id) => { for (const s of ["buyPick", "buyPay", "buyDone"]) $("#" + s).hidden = s !== id; };
  const why = $("#buyWhy").textContent;
  let on = false, timer = 0;
  const keep = {
    get() { try { return JSON.parse(localStorage.getItem(WAIT)); } catch { return this.v || null; } },
    set(v) { this.v = v; try { v ? localStorage.setItem(WAIT, JSON.stringify(v)) : localStorage.removeItem(WAIT); } catch { /* хувийн горим */ } },
  };
  const ask = async (url, opt = {}) => {
    const res = await fetch(url, { ...opt, headers: { "x-access-code": encodeURIComponent(store.get()), ...opt.headers } });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(data.error || "Алдаа гарлаа. Дахин оролдоно уу."), { status: res.status });
    return data;
  };

  window.showLeft = (n) => { $("#left").hidden = false; $("#left").textContent = `Үлдсэн эрх: ${n}`; };
  window.openBuy = (message) => {
    if (!on) return;
    step("buyPick");
    $("#buyWhy").textContent = message ? `${message} ${why}` : why;
    $("#buyMsg").textContent = "";
    if (!dlg.open) dlg.showModal();
  };
  window.loadPacks = async () => {
    try {
      const d = await ask("/api/packs");
      on = d.on;
      $("#buyBtn").hidden = !on;
      if (!on) return;
      $("#packs").replaceChildren();
      options($("#packs"), "pack", d.packs.map((p) => [p.id, `${p.uses} эрх`, `${money(p.price)}, нэг нь ${money(Math.round(p.price / p.uses))}`]), "m");
      const want = new URLSearchParams(location.search).get("bagts");
      if (want) {
        history.replaceState(null, "", location.pathname + location.hash);
        const pick = document.querySelector(`input[name="pack"][value="${CSS.escape(want)}"]`);
        if (pick) { pick.checked = true; window.openBuy(); }
      }
      if (d.left === null) $("#left").hidden = true; else window.showLeft(d.left);
    } catch { $("#buyBtn").hidden = true; }
  };

  // Төлсний дараа хуудсаа хаасан ч дахин ороход захиалгыг үргэлжлүүлж шалгана.
  function watch(o, quiet) {
    clearTimeout(timer);
    const tick = async () => {
      try {
        const d = await ask(`/api/order?no=${o.no}`);
        if (d.paid) {
          keep.set(null);
          store.set(o.code); codeState();
          window.showLeft(d.left);
          loadVoices();
          $("#doneMsg").textContent = `Танд ${d.left} эрх байна. Таны код:`;
          $("#doneCode").textContent = o.code;
          step("buyDone");
          if (!dlg.open) dlg.showModal();
          return;
        }
        $("#payState").textContent = "Төлбөр хүлээж байна…";
      } catch (e) {
        if (e.status === 404) return keep.set(null);
        $("#payState").textContent = "Холболт тасарлаа. Дахин шалгаж байна…";
      }
      if (Date.now() - o.at > 24 * 3600e3) return keep.set(null);
      if (!quiet || Date.now() - o.at < 3600e3) timer = setTimeout(tick, 5000);
    };
    tick();
  }

  $("#payBtn").addEventListener("click", async () => {
    const btn = $("#payBtn");
    btn.disabled = true;
    $("#buyMsg").textContent = "";
    try {
      const o = await ask("/api/order", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pack: picked("pack") }) });
      o.at = Date.now();
      keep.set({ no: o.no, code: o.code, at: o.at });
      $("#payH").textContent = `${o.uses} эрх, ${money(o.price)}`;
      $("#qr").src = `data:image/png;base64,${o.qr}`;
      $("#banks").replaceChildren(...o.links.map((l) => Object.assign(document.createElement("a"), { href: l.link, textContent: l.name })));
      step("buyPay");
      watch(o);
    } catch (e) { $("#buyMsg").textContent = e.message; } finally { btn.disabled = false; }
  });
  $("#copyCode").addEventListener("click", async () => {
    try { await navigator.clipboard.writeText($("#doneCode").textContent); $("#copyCode").textContent = "Хууллаа"; } catch { getSelection().selectAllChildren($("#doneCode")); }
  });
  $("#buyBtn").addEventListener("click", () => window.openBuy());
  dlg.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", () => dlg.close()));

  window.loadPacks().then(() => { const o = keep.get(); if (on && o) watch(o, true); });
}
