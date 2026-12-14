/* =========================================================
   DOKSANBES ATLAS — uygulama katmanı (masaüstü)
   9 görünüm: Panel · Maçlar · Takvim · Bahisler · Cüzdan ·
              Etkinlik · İstatistik · Veri · Ayarlar
   ========================================================= */
"use strict";

/* ---------------- yardımcılar ---------------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = v => String(v ?? "").replace(/[&<>"']/g, c =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const money = n => "₺" + Number(n || 0).toLocaleString("tr-TR", { maximumFractionDigits: 2 });
const sMoney = n => (n > 0 ? "+" : n < 0 ? "−" : "") + money(Math.abs(n));
const num = n => Number(n || 0).toLocaleString("tr-TR");
const CREDS = { user: "doksanbes", pass: "414005" };

const AYLAR = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
const AYK = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];
const GUNLER = ["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"];

const PILL = {
  won: ["KAZANDI", "won"], lost: ["KAYBETTİ", "lost"], pending: ["BEKLİYOR", "pending"],
  cancelled: ["İPTAL", "cancelled"], mixed: ["KISMİ", "mixed"], nomatch: ["MAÇ YOK", "pending"]
};
const pill = k => { const p = PILL[k] || PILL.pending; return `<span class="restag restag--${p[1]}">${p[0]}</span>`; };
const EST = { open: ["AÇIK", "open"], live: ["CANLI", "live"], failed: ["BAŞARISIZ", "failed"], completed: ["TAMAMLANDI", "completed"], closed: ["KAPALI", "closed"] };
const ePill = k => { const p = EST[k] || EST.open; return `<span class="estatus estatus--${p[1]}">${p[0]}</span>`; };
const SRES = { won: "✓ Kazandı", lost: "✗ Kaybetti", cancelled: "− İptal", pending: "○ Bekliyor" };

const PALETTE = ["#123c8c", "#a90432", "#c8102e", "#16a34a", "#f58220", "#7c3aed", "#0ea5e9", "#dc2626", "#111827", "#15803d"];
function colorOf(s) {
  let h = 0;
  for (const c of String(s || "")) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}
function dParse(ymd) { const [y, m, d] = String(ymd).split("-").map(Number); return new Date(y, m - 1, d); }
function fmtDay(ymd) { const d = dParse(ymd); return d.getDate() + " " + AYK[d.getMonth()]; }
function relDay(ymd) {
  const t = DB.todayStr();
  if (ymd === t) return "Bugün";
  if (ymd === DB.tomorrowStr()) return "Yarın";
  const d = dParse(ymd), n = dParse(t);
  const diff = Math.round((d - n) / 86400000);
  if (diff === -1) return "Dün";
  return fmtDay(ymd);
}
function fmtAt(at) {
  return new Date(at).toLocaleString("tr-TR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}
function greet() {
  const h = new Date().getHours();
  return h < 6 ? "İyi geceler" : h < 12 ? "Günaydın" : h < 18 ? "İyi günler" : "İyi akşamlar";
}
function group(arr, key) {
  const o = {};
  arr.forEach(x => { const k = typeof key === "function" ? key(x) : x[key]; (o[k] = o[k] || []).push(x); });
  return o;
}
function kpi(k, v, s, color) {
  return `<div class="kpi" style="--k:${color || "var(--em)"}">
    <div class="kpi__k">${k}</div><div class="kpi__v">${v}</div><div class="kpi__s">${s || ""}</div></div>`;
}
function emptySlate(ic, t, p) {
  return `<div class="emptyslate"><div class="emptyslate__ic">${ic}</div><b>${t}</b><p>${p}</p></div>`;
}
function toast(msg, type = "") {
  const el = document.createElement("div");
  el.className = "toast " + type;
  el.textContent = msg;
  $("#toasts").appendChild(el);
  setTimeout(() => { el.classList.add("is-off"); setTimeout(() => el.remove(), 320); }, 2900);
}
function downloadFile(name, content, mime) {
  const blob = new Blob([content], { type: mime || "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
}
function animateNum(el, from, to, fmt = money, ms = 750) {
  const t0 = performance.now();
  const step = t => {
    const k = Math.min(1, (t - t0) / ms);
    const e = 1 - Math.pow(1 - k, 3);
    el.textContent = fmt(from + (to - from) * e);
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/* ---------------- durum ---------------- */
const VIEWS = ["dashboard", "matches", "calendar", "bets", "wallet", "events", "stats", "data", "settings"];
const S = {
  view: "dashboard",
  selMatch: null,
  mFilter: "all", mSearch: "", mLeague: "",
  calY: null, calM: null, calSel: null,
  betFilter: "all", betTag: "",
  stTab: "genel",
  balRange: 30, balHidden: false, lastBal: 0,
  betMode: "single", legs: [], editBetId: null,
  evSteps: [], evEditId: null, sheetEventId: null
};

/* =========================================================
   GRAFİKLER (saf SVG)
   ========================================================= */
function lineChart(pts, opt = {}) {
  const W = 600, H = opt.h || 210, pad = { l: 48, r: 14, t: 16, b: 26 };
  if (!pts || pts.length < 2) return emptySlate("📈", "Veri yok", "Cüzdan hareketleri oluştuça eğri çizilir.");
  const xs = pts.map(p => p.t), vs = pts.map(p => p.v);
  let min = Math.min(...vs), max = Math.max(...vs);
  if (min === max) { min -= Math.abs(min) * 0.05 + 1; max += Math.abs(max) * 0.05 + 1; }
  const t0 = xs[0], t1 = xs[xs.length - 1] || t0 + 1;
  const X = t => pad.l + ((t - t0) / ((t1 - t0) || 1)) * (W - pad.l - pad.r);
  const Y = v => pad.t + (1 - (v - min) / ((max - min) || 1)) * (H - pad.t - pad.b);
  const d = pts.map((p, i) => (i ? "L" : "M") + X(p.t).toFixed(1) + " " + Y(p.v).toFixed(1)).join(" ");
  const area = d + ` L ${X(t1).toFixed(1)} ${H - pad.b} L ${X(t0).toFixed(1)} ${H - pad.b} Z`;
  let grid = "";
  for (let i = 0; i <= 3; i++) {
    const v = min + (max - min) * (i / 3), y = Y(v);
    grid += `<line class="gl" x1="${pad.l}" y1="${y.toFixed(1)}" x2="${W - pad.r}" y2="${y.toFixed(1)}"/>
      <text class="lbl" x="${pad.l - 7}" y="${(y + 3.5).toFixed(1)}" text-anchor="end">${Math.round(v).toLocaleString("tr-TR")}</text>`;
  }
  const lx1 = new Date(t0).toLocaleDateString("tr-TR", { day: "2-digit", month: "short" });
  const lx2 = new Date(t1).toLocaleDateString("tr-TR", { day: "2-digit", month: "short" });
  const last = pts[pts.length - 1];
  return `<svg viewBox="0 0 ${W} ${H}">
    <defs><linearGradient id="gradEm" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="rgba(139,92,246,.38)"/><stop offset="100%" stop-color="rgba(139,92,246,0)"/>
    </linearGradient></defs>
    ${grid}
    <path class="area" d="${area}"/>
    <path class="ln" d="${d}"/>
    <circle class="pt" cx="${X(last.t).toFixed(1)}" cy="${Y(last.v).toFixed(1)}" r="4.5"/>
    <text class="lbl" x="${pad.l}" y="${H - 6}">${lx1}</text>
    <text class="lbl" x="${W - pad.r}" y="${H - 6}" text-anchor="end">${lx2}</text>
  </svg>`;
}

function barChart(items, opt = {}) {
  const W = 600, H = opt.h || 210, pad = { l: 48, r: 14, t: 18, b: 28 };
  if (!items || !items.length) return emptySlate("📊", "Veri yok", "Sonuçlanan kayıt oldukça grafik oluşur.");
  const vals = items.map(i => i.v || 0);
  const max = Math.max(1, ...vals.map(Math.abs));
  const iw = (W - pad.l - pad.r) / items.length;
  const bw = Math.min(46, iw * 0.58);
  const zero = pad.t + (H - pad.t - pad.b) / 2;
  const scale = (H - pad.t - pad.b) / 2 / max;
  let bars = "", labels = "";
  items.forEach((it, i) => {
    const x = pad.l + iw * i + (iw - bw) / 2;
    const v = it.v || 0;
    const h = Math.abs(v) * scale;
    const y = v >= 0 ? zero - h : zero;
    const col = v >= 0 ? "var(--win)" : "var(--red)";
    bars += `<rect class="bar" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(2, h).toFixed(1)}" rx="5" fill="${col}" opacity=".85">
      <title>${esc(it.label)}: ${sMoney(v)}</title></rect>`;
    if (v !== 0) labels += `<text class="lbl" x="${(x + bw / 2).toFixed(1)}" y="${(v >= 0 ? y - 6 : y + h + 13).toFixed(1)}" text-anchor="middle">${sMoney(v).replace("₺", "")}</text>`;
    labels += `<text class="lbl" x="${(x + bw / 2).toFixed(1)}" y="${H - 8}" text-anchor="middle">${esc(it.label)}</text>`;
  });
  return `<svg viewBox="0 0 ${W} ${H}">
    <line class="gl" x1="${pad.l}" y1="${zero}" x2="${W - pad.r}" y2="${zero}"/>
    <text class="lbl" x="${pad.l - 7}" y="${pad.t + 6}" text-anchor="end">${max.toLocaleString("tr-TR")}</text>
    <text class="lbl" x="${pad.l - 7}" y="${H - pad.b}" text-anchor="end">0</text>
    ${bars}${labels}</svg>`;
}

function donutChart(parts) {
  const total = parts.reduce((a, p) => a + p.v, 0);
  if (!total) return emptySlate("🍩", "Kayıt yok", "İlk tahmin sonuçlandığında dağılım görünür.");
  const R = 55, C = 2 * Math.PI * R;
  let acc = 0;
  const segs = parts.filter(p => p.v > 0).map(p => {
    const len = (p.v / total) * C;
    const s = `<circle class="donut__c" cx="75" cy="75" r="${R}" stroke="${p.color}"
      stroke-dasharray="${len.toFixed(2)} ${(C - len).toFixed(2)}" stroke-dashoffset="${(-acc).toFixed(2)}"/>`;
    acc += len;
    return s;
  }).join("");
  const rate = parts[0] && parts[1] ? Math.round((parts[0].v / Math.max(1, parts[0].v + parts[1].v)) * 100) : 0;
  const legend = parts.map(p => `<div><i style="background:${p.color}"></i>${p.label}<b>${p.v}</b></div>`).join("");
  return `<svg viewBox="0 0 150 150">${segs}
    <text x="75" y="71" text-anchor="middle" fill="var(--em2)" font-family="Bahnschrift,Segoe UI" font-size="27">%${rate}</text>
    <text x="75" y="92" text-anchor="middle" fill="var(--muted)" font-size="10.5" letter-spacing="1.4">BAŞARI</text>
  </svg><div class="donut__legend">${legend}</div>`;
}

function stbar(items) {
  if (!items.length) return emptySlate("📉", "Kayıt yok", "Sonuçlanan tahmin oldukça dağılım oluşur.");
  return `<div class="stbar">${items.map(i => `
    <div class="stbar__i">
      <div class="stbar__t"><span>${esc(i.label)}</span><b>%${i.rate} <span style="color:var(--muted);font-weight:400">(${i.won}/${i.won + i.lost})</span></b></div>
      <div class="stbar__track ${i.rate < 50 ? "red" : ""}"><i style="width:${i.rate}%"></i></div>
    </div>`).join("")}</div>`;
}

/* =========================================================
   VERİ YARDIMCILARI
   ========================================================= */
async function betRows() {
  const [bets, preds] = await Promise.all([DB.getBets(), DB.getAllPredictions()]);
  const byMatch = group(preds, "matchId");
  return bets.map(b => {
    let oc, at = b.createdAt;
    if (b.type === "combo") {
      const map = {};
      (b.legs || []).forEach(l => {
        const all = byMatch[l.matchId] || [];
        const sp = l.predId ? all.filter(p => p.id === l.predId) : [];
        map[l.matchId] = (map[l.matchId] || []).concat(sp.length ? sp : all);
      });
      oc = DB.comboOutcome(b, map);
      const ts = (b.legs || []).map(l =>
        Math.max(0, ...(byMatch[l.matchId] || []).filter(p => p.settledAt).map(p => p.settledAt)));
      at = Math.max(0, ...ts) || b.createdAt;
    } else {
      const all = byMatch[b.matchId] || [];
      const sp = b.predId ? all.filter(p => p.id === b.predId) : [];
      const use = sp.length ? sp : all;
      oc = DB.betOutcome(b, use);
      at = Math.max(0, ...use.filter(p => p.settledAt).map(p => p.settledAt)) || b.createdAt;
    }
    return { b, oc, at };
  }).sort((x, y) => (y.b.createdAt || 0) - (x.b.createdAt || 0));
}

/* bakiye serisi — cüzdan hareket kayıtlarından GERİYE doğru yeniden kurulur */
async function balanceMarks() {
  const bal = await DB.getBalance();
  const logs = (await DB.getLogs()).filter(l => l.action === "wallet");
  const entries = [];
  logs.forEach(l => {
    const m = /Bakiye\s*([+\u2212-])₺?([\d.,]+)/.exec(l.detail || "");
    if (!m) return;
    const d = parseFloat(m[2].replace(/\./g, "").replace(",", ".")) * (m[1] === "+" ? 1 : -1);
    if (isFinite(d)) entries.push({ at: l.at || 0, d });
  });
  entries.sort((a, b) => b.at - a.at);
  const marks = [{ at: Date.now(), bal }];
  let cur = bal;
  entries.forEach(e => { cur -= e.d; marks.push({ at: e.at, bal: cur }); });
  return marks.reverse(); /* eskiden yeniye */
}
async function balanceSeries(days) {
  const marks = await balanceMarks();
  const now = Date.now(), from = now - days * 86400000;
  if (!marks.length) return [{ t: from, v: 0 }, { t: now, v: 0 }];
  const before = [...marks].reverse().find(m => m.at <= from);
  const start = before ? before.bal : marks[0].bal;
  const mid = marks.filter(m => m.at > from && m.at < now).map(m => ({ t: m.at, v: m.bal }));
  return [{ t: from, v: start }, ...mid, { t: now, v: marks[marks.length - 1].bal }];
}

function monthlyPnl(rows) {
  const out = [];
  const now = new Date();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    out.push({ y: d.getFullYear(), m: d.getMonth(), label: AYK[d.getMonth()], v: 0 });
  }
  rows.forEach(r => {
    if (r.oc.key !== "won" && r.oc.key !== "lost" && r.oc.key !== "mixed") return;
    const d = new Date(r.at);
    const slot = out.find(o => o.y === d.getFullYear() && o.m === d.getMonth());
    if (slot) slot.v = Math.round((slot.v + (r.oc.pnl || 0)) * 100) / 100;
  });
  return out;
}

async function updateBalances() {
  const bal = await DB.getBalance();
  $("#sideBal").textContent = money(bal);
  $("#topBal").textContent = money(bal);
  return bal;
}

/* =========================================================
   KABUK: oturum, gezinme, saat, kısayol, bildirim
   ========================================================= */
async function enterApp() {
  $("#login").hidden = true;
  $("#app").hidden = false;
  /* test adresi uyarısı — verilerin nereye yazıldığı karışmasın */
  if (location.hostname === "localhost" || location.hostname === "127.0.0.1")
    $("#devBadge").hidden = false;
  $("#userName").textContent = CREDS.user;
  await updateBalances();
  await renderNotifications();
  await go("dashboard");
}
function logout() {
  sessionStorage.removeItem("atlas_session");
  location.reload();
}

async function go(view) {
  if (!VIEWS.includes(view)) view = "dashboard";
  S.view = view;
  $$(".v").forEach(v => { v.hidden = v.id !== "view-" + view; });
  $$(".nav__i").forEach(b => b.classList.toggle("is-active", b.dataset.view === view));
  $("#sidebar").classList.remove("is-open");
  await render(view);
  $("#content").scrollTop = 0;
}
async function render(view) {
  try {
    switch (view) {
      case "dashboard": return await renderDash();
      case "matches": return await renderMatches();
      case "calendar": return await renderCal();
      case "bets": return await renderBets();
      case "wallet": return await renderWallet();
      case "events": return await renderEvents();
      case "stats": return await renderStats();
      case "data": return await renderData();
      case "settings": return await renderSettings();
    }
  } catch (e) {
    console.error(e);
    toast("Görüntüleme hatası: " + e.message, "err");
  }
}
async function refresh() {
  await updateBalances();
  await render(S.view);
}

function closeDrops() { $("#notifDrop").hidden = true; $("#userDrop").hidden = true; }
function closeModals() {
  $$(".modal").forEach(m => { m.hidden = true; });
  $("#sidebar").classList.remove("is-open");
}

async function renderNotifications() {
  const list = await DB.getNotifications();
  const unread = list.filter(n => !n.read).length;
  $("#notifDot").hidden = !unread;
  $("#notifList").innerHTML = list.length
    ? list.slice(0, 30).map(n => `
      <div class="dd__n ${n.read ? "" : "is-unread"}" data-notif="${n.id}" data-mid="${n.matchId || ""}">
        <b>${esc(n.title)}</b><span>${esc(n.body)}</span>
      </div>`).join("")
    : `<div class="dd__empty">Bildirim yok</div>`;
}

function bindShell() {
  /* giriş */
  $("#loginForm").addEventListener("submit", async e => {
    e.preventDefault();
    const u = $("#loginUser").value.trim(), p = $("#loginPass").value;
    if (u === CREDS.user && p === CREDS.pass) {
      sessionStorage.setItem("atlas_session", "1");
      $("#loginErr").hidden = true;
      await enterApp();
      toast("Hoş geldin, " + CREDS.user + " 👋");
    } else {
      $("#loginErr").hidden = false;
      $("#loginErr").classList.remove("shake"); void $("#loginErr").offsetWidth;
      $("#loginErr").classList.add("shake");
    }
  });

  /* çıkış */
  ["#logoutBtn", "#logoutBtn2", "#profLogout"].forEach(sel =>
    $(sel).addEventListener("click", logout));

  /* navigasyon */
  $("#nav").addEventListener("click", e => {
    const b = e.target.closest(".nav__i");
    if (b) go(b.dataset.view);
  });
  document.addEventListener("click", e => {
    const g = e.target.closest("[data-go]");
    if (g) { closeDrops(); go(g.dataset.go); }
  });
  $("#navToggle").addEventListener("click", () => $("#sidebar").classList.toggle("is-open"));

  /* açılır menüler */
  $("#notifBtn").addEventListener("click", e => {
    e.stopPropagation();
    $("#userDrop").hidden = true;
    $("#notifDrop").hidden = !$("#notifDrop").hidden;
  });
  $("#userBtn").addEventListener("click", e => {
    e.stopPropagation();
    $("#notifDrop").hidden = true;
    $("#userDrop").hidden = !$("#userDrop").hidden;
  });
  document.addEventListener("click", e => {
    if (!e.target.closest(".dd")) closeDrops();
    if (e.target.classList.contains("modal")) e.target.hidden = true;
  });
  $("#notifReadAll").addEventListener("click", async e => {
    e.stopPropagation();
    await DB.markAllRead();
    await renderNotifications();
    toast("Bildirimler okundu");
  });
  $("#notifList").addEventListener("click", async e => {
    const n = e.target.closest("[data-notif]");
    if (!n) return;
    await DB.markRead(n.dataset.notif);
    await renderNotifications();
    closeDrops();
    if (n.dataset.mid) { await go("matches"); selectMatch(n.dataset.mid); }
  });

  /* modal kapat */
  document.addEventListener("click", e => {
    const c = e.target.closest("[data-close]");
    if (c) { const m = c.closest(".modal"); if (m) m.hidden = true; }
  });

  /* klavye */
  document.addEventListener("keydown", e => {
    if (e.key === "Escape") { closeModals(); closeDrops(); }
    if ((e.ctrlKey || e.metaKey) && /^[1-9]$/.test(e.key)) {
      e.preventDefault();
      go(VIEWS[Number(e.key) - 1]);
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
      e.preventDefault(); $("#globalSearch").focus(); $("#globalSearch").select();
    }
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      if (!$("#betForm").hidden && S.view === "bets") { e.preventDefault(); saveBet(); }
      else if (!$("#matchModal").hidden) { e.preventDefault(); $("#matchForm").requestSubmit(); }
      else if (!$("#eventModal").hidden) { e.preventDefault(); $("#eventForm").requestSubmit(); }
    }
  });

  /* saat */
  const tick = () => { $("#clock").textContent = new Date().toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" }); };
  tick(); setInterval(tick, 15000);

  /* global arama */
  const gs = $("#globalSearch");
  let gsBox = null;
  const closeGs = () => { if (gsBox) { gsBox.remove(); gsBox = null; } };
  gs.addEventListener("input", async () => {
    const q = gs.value.trim().toLowerCase();
    closeGs();
    if (q.length < 2) return;
    const matches = await DB.getMatches();
    const hits = matches.filter(m => (m.home + " " + m.away + " " + m.league).toLowerCase().includes(q)).slice(0, 7);
    gsBox = document.createElement("div");
    gsBox.className = "dd__menu gsearch__res";
    gsBox.innerHTML = hits.length
      ? hits.map(m => `<button class="dd__i" data-goto="${m.id}">${esc(m.home)} – ${esc(m.away)} <span style="color:var(--muted);font-size:11.5px">· ${esc(m.league)} · ${fmtDay(m.date)}</span></button>`).join("")
      : `<div class="dd__empty">Sonuç yok</div>`;
    gs.parentNode.appendChild(gsBox);
  });
  gs.addEventListener("keydown", e => {
    if (e.key === "Enter") {
      const first = gsBox && gsBox.querySelector("[data-goto]");
      if (first) { e.preventDefault(); first.click(); }
    }
    if (e.key === "Escape") { gs.value = ""; closeGs(); gs.blur(); }
  });
  document.addEventListener("click", e => {
    if (!e.target.closest(".gsearch")) closeGs();
  });
  document.addEventListener("click", async e => {
    const g = e.target.closest("[data-goto]");
    if (!g) return;
    closeGs(); gs.value = "";
    await go("matches");
    selectMatch(g.dataset.goto);
  });

  /* sekmeler arası güncelleme */
  Bus.on(async m => {
    if (!m || m.t !== "change") return;
    await updateBalances();
    await renderNotifications();
    await render(S.view);
  });
}

/* =========================================================
   PANEL
   ========================================================= */
async function renderDash() {
  const [matches, preds, bal, st, events] = await Promise.all([
    DB.getMatches(), DB.getAllPredictions(), DB.getBalance(), DB.stats(), DB.getEvents()
  ]);
  const rows = await betRows();
  const net = Math.round(rows.reduce((a, r) => a + (r.oc.pnl || 0), 0) * 100) / 100;
  const decidedBets = rows.filter(r => ["won", "lost"].includes(r.oc.key));
  const openEv = events.filter(e => ["open", "live"].includes(DB.computeEventStatus(e))).length;
  const today = DB.todayStr();

  $("#dashGreet").textContent = `${greet()}, ${CREDS.user} · ${new Date().toLocaleDateString("tr-TR", { day: "numeric", month: "long", weekday: "long" })}`;

  $("#kpis").innerHTML = [
    kpi("Bakiye", money(bal), `Cüzdan →`, "var(--gold)"),
    kpi("Başarı Oranı", `%${st.rate}`, `${st.won} kazandı · ${st.lost} kaybetti`, "var(--win)"),
    kpi("Bahis Net Kâr", sMoney(net), `${decidedBets.length} sonuçlandı`, net >= 0 ? "var(--win)" : "var(--red)"),
    kpi("Bu Hafta", `%${st.week.rate}`, `${st.week.total} sonuçlandı`, "var(--blue)"),
    kpi("Etkinlik", openEv, `${events.length} toplam kayıt`, "var(--violet)")
  ].join("");

  $("#chartBalance").innerHTML = lineChart(await balanceSeries(S.balRange));
  $("#chartMonthly").innerHTML = barChart(monthlyPnl(rows));
  $("#chartDonut").innerHTML = donutChart([
    { label: "Kazandı", v: st.won, color: "var(--win)" },
    { label: "Kaybetti", v: st.lost, color: "var(--red)" },
    { label: "İptal", v: st.cancelled, color: "var(--gold)" },
    { label: "Bekliyor", v: st.pending, color: "#3d4560" }
  ]);

  const todays = matches.filter(m => m.date === today && m.publish === "published").slice(0, 6);
  $("#dashToday").innerHTML = todays.length ? todays.map(m => `
    <div class="mrow" data-goto="${m.id}">
      <div class="mrow__t"><b>${esc(m.home)} – ${esc(m.away)}</b><span>${esc(m.league)}</span></div>
      <div class="mrow__r"><span class="mute">${m.time || ""}</span></div>
    </div>`).join("") : `<div class="muted">Bugün için yayınlanmış maç yok.</div>`;

  $("#dashBets").innerHTML = rows.length ? rows.slice(0, 5).map(r => `
    <div class="mrow" data-go="bets">
      <div class="mrow__t"><b>${esc(r.b.type === "combo" ? (r.b.legs.length + " maçlı kombine") : (r.b.match || "Bahis"))}</b>
        <span>${money(r.b.stake)} · @${r.b.odds}</span></div>
      <div class="mrow__r"><span class="${r.oc.pnl > 0 ? "up" : r.oc.pnl < 0 ? "dn" : "mute"}">${sMoney(r.oc.pnl)}</span></div>
    </div>`).join("") : `<div class="muted">Henüz bahis yok.</div>`;
}

/* =========================================================
   MAÇLAR
   ========================================================= */
function matchFiltered(all) {
  const today = DB.todayStr(), tom = DB.tomorrowStr();
  const q = S.mSearch.trim().toLowerCase();
  return all.filter(m => {
    if (S.mLeague && m.league !== S.mLeague) return false;
    if (q && !(m.home + " " + m.away + " " + m.league).toLowerCase().includes(q)) return false;
    switch (S.mFilter) {
      case "today": return m.date === today;
      case "tomorrow": return m.date === tom;
      case "future": return m.date > today;
      case "finished": return m.status === "finished";
      case "draft": return m.publish === "draft";
      default: return true;
    }
  });
}

async function renderMatches() {
  const [all, preds] = await Promise.all([DB.getMatches(), DB.getAllPredictions()]);
  const byMatch = group(preds, "matchId");

  const leagues = [...new Set(all.map(m => m.league))].sort((a, b) => a.localeCompare(b, "tr"));
  $("#mLeague").innerHTML = `<option value="">Tüm ligler</option>` +
    leagues.map(l => `<option value="${esc(l)}" ${l === S.mLeague ? "selected" : ""}>${esc(l)}</option>`).join("");

  const list = matchFiltered(all);
  $("#matchCount").textContent = `${list.length} maç gösteriliyor · ${all.length} toplam`;

  $("#matchList").innerHTML = list.length ? list.map(m => {
    const ps = byMatch[m.id] || [];
    const oc = DB.matchOutcome(ps);
    const timeCls = m.status === "finished" ? "mute" : "";
    return `<div class="mcard ${S.selMatch === m.id ? "is-on" : ""}" data-mid="${m.id}">
      <div class="mcard__lg"><i style="background:${m.publish === "published" ? "var(--em)" : "#3d4d68"}"></i>
        ${esc(m.league)}
        <span style="margin-left:auto">${m.publish === "draft" ? `<span class="restag restag--cancelled">TASLAK</span>` : ""}</span></div>
      <div class="mcard__t"><b>${esc(m.home)}</b><span class="vs">vs</span><b>${esc(m.away)}</b></div>
      <div class="mcard__m"><span class="mcard__time ${timeCls}">${relDay(m.date)} · ${m.time || "--:--"}</span>
        ${oc ? pill(oc) : m.status === "finished" ? `<span class="restag restag--pending">BİTTİ</span>` : ""}</div>
      <div class="mcard__preds">${ps.slice(0, 4).map(p =>
        `<span class="predpill ${p.result === "won" ? "is-won" : p.result === "lost" ? "is-lost" : ""}">${esc(p.label)} <b>@${p.odds}</b></span>`).join("")}</div>
    </div>`;
  }).join("") : emptySlate("🔍", "Maç bulunamadı", "Filtreleri değiştir ya da yeni bir maç ekle.");

  if (S.selMatch && all.some(m => m.id === S.selMatch)) await renderDetail(S.selMatch, byMatch);
  else { S.selMatch = null; $("#matchDetail").innerHTML = emptySlate("⚽", "Maç seç", "Listeden bir maç seç; analiz, tahmin ve sonuçlandırma burada."); }
}

async function renderDetail(id, byMatch) {
  const m = (await DB.getMatches()).find(x => x.id === id);
  if (!m) { S.selMatch = null; return renderMatches(); }
  const ps = byMatch ? (byMatch[id] || []) : await DB.getPredictions(id);
  const fav = await DB.isFavorite(id);
  const oc = DB.matchOutcome(ps);

  $("#matchDetail").innerHTML = `
    <div class="md__top">
      <div class="md__lg">${esc(m.league)}</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn btn--ghost btn--sm" data-act="fav">${fav ? "★ Favoride" : "☆ Favoriye ekle"}</button>
        <button class="btn btn--ghost btn--sm" data-act="edit">✎ Düzenle</button>
        <button class="btn btn--ghost btn--sm" data-act="publish">${m.publish === "published" ? "⏸ Yayından kaldır" : "▶ Yayınla"}</button>
        <button class="btn btn--danger btn--sm" data-act="del">🗑 Sil</button>
      </div>
    </div>

    <div class="md__teams">
      <div class="md__team">
        <div class="crest" style="background:${m.hc || colorOf(m.home)}">${esc(m.ha || m.home.slice(0, 3).toUpperCase())}</div>
        <b>${esc(m.home)}</b>
      </div>
      <div class="md__vs">${m.status === "finished" ? "MS" : "VS"}<span>${relDay(m.date)} · ${m.time || "--:--"}</span></div>
      <div class="md__team">
        <div class="crest" style="background:${m.ac || colorOf(m.away)}">${esc(m.aa || m.away.slice(0, 3).toUpperCase())}</div>
        <b>${esc(m.away)}</b>
      </div>
    </div>

    <div class="md__meta">
      ${oc ? pill(oc) : `<span class="restag restag--pending">${m.status === "finished" ? "SONUÇ BEKLİYOR" : "PLANLI"}</span>`}
      <span class="restag restag--pending">${m.publish === "published" ? "YAYINDA" : m.publish === "draft" ? "TASLAK" : "ARŞİV"}</span>
      <label class="restag restag--pending" style="cursor:pointer">Durum:
        <select data-status style="background:transparent;border:0;color:inherit;font:inherit;outline:none;cursor:pointer">
          <option value="scheduled" ${m.status === "scheduled" ? "selected" : ""}>Planlı</option>
          <option value="finished" ${m.status === "finished" ? "selected" : ""}>Oynandı</option>
          <option value="postponed" ${m.status === "postponed" ? "selected" : ""}>Ertelendi</option>
        </select></label>
    </div>

    <div class="md__analysis"><b>Analiz</b>${m.analysis ? esc(m.analysis) : "<span class='muted'>Analiz notu eklenmemiş.</span>"}</div>

    <div class="md__preds">
      ${ps.length ? ps.map(p => `
        <div class="prow">
          <div class="prow__l">
            <b>${esc(p.label)}</b>
            <div class="prow__bar"><i style="width:${p.confidence || 50}%"></i></div>
            <span class="muted" style="font-size:11px">güven %${p.confidence || 50}</span>
          </div>
          <div class="prow__o">@${p.odds}</div>
          <div class="prow__set">
            <button data-settle="won" data-pred="${p.id}" class="${p.result === "won" ? "is-on-w" : ""}" title="Kazandı">✓</button>
            <button data-settle="lost" data-pred="${p.id}" class="${p.result === "lost" ? "is-on-l" : ""}" title="Kaybetti">✗</button>
            <button data-settle="cancelled" data-pred="${p.id}" class="${p.result === "cancelled" ? "is-on-c" : ""}" title="İptal">−</button>
            <button data-settle="pending" data-pred="${p.id}" class="${p.result === "pending" ? "" : ""}" title="Bekliyor">○</button>
          </div>
        </div>`).join("")
      : `<div class="muted">Bu maç için tahmin eklenmemiş — ✎ Düzenle ile ekle.</div>`}
    </div>

    <div class="md__acts">
      <span class="muted" style="font-size:12px">✓/✗ sonuçlarını gir; bahisler ve istatistik otomatik güncellenir. ○ bekleme alır.</span>
    </div>`;

  const box = $("#matchDetail");
  box.onclick = async e => {
    const st = e.target.closest("[data-settle]");
    if (st) {
      await DB.setResult(st.dataset.pred, st.dataset.settle);
      Bus.post({ t: "change" });
      await renderMatches();
      await renderNotifications();
      toast("Sonuç kaydedildi");
      return;
    }
    const act = e.target.closest("[data-act]");
    if (act) {
      const a = act.dataset.act;
      if (a === "fav") { const on = await DB.toggleFavorite(id); toast(on ? "Favorilere eklendi ★" : "Favorilerden çıkarıldı"); Bus.post({ t: "change" }); return renderMatches(); }
      if (a === "edit") return openMatchModal(m);
      if (a === "publish") { await DB.setPublish(id, m.publish === "published" ? "draft" : "published"); Bus.post({ t: "change" }); await renderMatches(); await renderNotifications(); toast("Yayın durumu güncellendi"); return; }
      if (a === "del") {
        if (!confirm("Maç ve tüm tahminleri silinsin mi?")) return;
        await DB.deleteMatch(id);
        S.selMatch = null;
        Bus.post({ t: "change" });
        await renderMatches(); await renderNotifications();
        toast("Maç silindi");
      }
      return;
    }
    const sel = e.target.closest("[data-status]");
    if (sel && sel.tagName === "SELECT") return;
  };
  box.onchange = async e => {
    const sel = e.target.closest("[data-status]");
    if (!sel) return;
    await DB.saveMatch({ ...m, status: sel.value, _editing: true });
    Bus.post({ t: "change" });
    await renderMatches();
    toast("Durum güncellendi");
  };
}

async function selectMatch(id) {
  S.selMatch = id;
  if (S.view !== "matches") return go("matches");
  await renderMatches();
  const card = $(`.mcard[data-mid="${id}"]`);
  if (card) card.scrollIntoView({ block: "nearest", behavior: "smooth" });
}

function bindMatches() {
  $("#mSearch").addEventListener("input", e => { S.mSearch = e.target.value; renderMatches(); });
  $("#mLeague").addEventListener("change", e => { S.mLeague = e.target.value; renderMatches(); });
  $("#mChips").addEventListener("click", e => {
    const b = e.target.closest(".chipb"); if (!b) return;
    S.mFilter = b.dataset.f;
    $$("#mChips .chipb").forEach(x => x.classList.toggle("is-on", x === b));
    renderMatches();
  });
  $("#matchList").addEventListener("click", e => {
    const c = e.target.closest("[data-mid]");
    if (c) selectMatch(c.dataset.mid);
  });
  $("#mNew").addEventListener("click", () => openMatchModal(null));
  $("#mSettleQuick").addEventListener("click", async () => {
    const [all, preds] = await Promise.all([DB.getMatches(), DB.getAllPredictions()]);
    const byMatch = group(preds, "matchId");
    const target = all.find(m => m.status === "finished" && (byMatch[m.id] || []).some(p => p.result === "pending"));
    if (!target) return toast("Sonuçlandırılacak maç yok ✓", "warn");
    S.mFilter = "finished";
    $$("#mChips .chipb").forEach(x => x.classList.toggle("is-on", x.dataset.f === "finished"));
    await selectMatch(target.id);
    toast("Sonuç bekleyen maç açıldı");
  });
}

/* ---------------- maç formu (modal) ---------------- */
function predRowHtml(p) {
  return `<div class="predrow">
    <input class="pr-label" placeholder="1.5 ÜST" value="${esc(p ? p.label : "")}" />
    <input class="pr-odds" type="number" step="0.01" min="1.01" placeholder="Oran" value="${p ? p.odds : ""}" />
    <input class="pr-conf" type="range" min="0" max="100" value="${p ? (p.confidence != null ? p.confidence : 70) : 70}" />
    <span class="pr-val">${p ? (p.confidence != null ? p.confidence : 70) : 70}</span>
    <button type="button" class="del" title="Sil">✕</button>
  </div>`;
}
async function openMatchModal(m) {
  S.mmEditId = m ? m.id : null;
  $("#mmTitle").textContent = m ? "Maçı Düzenle" : "Yeni Maç";
  $("#fHome").value = m ? m.home : "";
  $("#fAway").value = m ? m.away : "";
  $("#fHomeAb").value = m ? (m.ha || "") : "";
  $("#fAwayAb").value = m ? (m.aa || "") : "";
  $("#fLeague").value = m ? m.league : "";
  $("#fDate").value = m ? m.date : DB.todayStr();
  $("#fTime").value = m ? (m.time || "20:00") : "20:00";
  $("#fPublish").value = m ? (m.publish || "published") : "published";
  $("#fAnalysis").value = m ? (m.analysis || "") : "";

  const all = await DB.getMatches();
  $("#leagueList").innerHTML = [...new Set(all.map(x => x.league))].map(l => `<option value="${esc(l)}">`).join("");

  const ps = m ? await DB.getPredictions(m.id) : [];
  $("#predRows").innerHTML = ps.length ? ps.map(predRowHtml).join("") : predRowHtml(null);
  $("#matchModal").hidden = false;
  setTimeout(() => $("#fHome").focus(), 60);
}
function bindMatchModal() {
  $("#predAdd").addEventListener("click", () => {
    $("#predRows").insertAdjacentHTML("beforeend", predRowHtml(null));
  });
  $("#predRows").addEventListener("input", e => {
    if (e.target.classList.contains("pr-conf")) {
      e.target.nextElementSibling.textContent = e.target.value;
    }
  });
  $("#predRows").addEventListener("click", e => {
    const d = e.target.closest(".del");
    if (d) d.closest(".predrow").remove();
  });
  $("#matchForm").addEventListener("submit", async e => {
    e.preventDefault();
    const home = $("#fHome").value.trim(), away = $("#fAway").value.trim(), league = $("#fLeague").value.trim();
    if (!home || !away || !league) return toast("Ev sahibi, deplasman ve lig zorunlu", "err");
    const preds = $$("#predRows .predrow").map(r => ({
      label: r.querySelector(".pr-label").value.trim(),
      odds: Math.round((parseFloat(r.querySelector(".pr-odds").value) || 1.5) * 100) / 100,
      confidence: Number(r.querySelector(".pr-conf").value) || 50
    })).filter(p => p.label);

    const old = S.mmEditId ? (await DB.getMatches()).find(x => x.id === S.mmEditId) : null;
    const m = {
      id: old ? old.id : DB.uid("m"),
      home, away,
      ha: $("#fHomeAb").value.trim().toUpperCase() || home.slice(0, 3).toUpperCase(),
      aa: $("#fAwayAb").value.trim().toUpperCase() || away.slice(0, 3).toUpperCase(),
      hc: old ? old.hc : colorOf(home),
      ac: old ? old.ac : colorOf(away),
      league, date: $("#fDate").value, time: $("#fTime").value,
      status: old ? old.status : "scheduled",
      publish: $("#fPublish").value,
      analysis: $("#fAnalysis").value.trim(),
      createdAt: old ? old.createdAt : Date.now()
    };
    if (old) m._editing = true;
    await DB.saveMatch(m);
    await DB.savePredictionsFor(m.id, preds);
    $("#matchModal").hidden = true;
    S.selMatch = m.id;
    Bus.post({ t: "change" });
    await renderMatches();
    await renderNotifications();
    toast(old ? "Maç güncellendi ✓" : "Maç eklendi ✓");
  });
}

/* =========================================================
   TAKVİM
   ========================================================= */
async function renderCal() {
  const now = new Date();
  const y = S.calY == null ? now.getFullYear() : S.calY;
  const mth = S.calM == null ? now.getMonth() : S.calM;
  const matches = await DB.getMatches();
  const byDate = group(matches, "date");
  const today = DB.todayStr();

  $("#calSub").textContent = `${AYLAR[mth]} ${y} · ${matches.length} maç`;

  const first = new Date(y, mth, 1);
  const startOffset = (first.getDay() + 6) % 7; /* pazartesi = 0 */
  const daysInMonth = new Date(y, mth + 1, 0).getDate();
  const prevDays = new Date(y, mth, 0).getDate();

  let cells = "";
  for (let i = startOffset - 1; i >= 0; i--) {
    cells += `<div class="cal__d is-out"><span class="cal__n">${prevDays - i}</span></div>`;
  }
  for (let d = 1; d <= daysInMonth; d++) {
    const key = `${y}-${String(mth + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const list = byDate[key] || [];
    const dots = list.slice(0, 4).map(x => {
      const cls = x.publish !== "published" ? "d"
        : x.status === "finished" ? "l"
          : x.date < today ? "p" : "";
      return `<i class="${cls}"></i>`;
    }).join("");
    cells += `<div class="cal__d ${key === today ? "is-today" : ""} ${key === S.calSel ? "is-sel" : ""}" data-day="${key}">
      <span class="cal__n">${d}</span><div class="cal__ev">${dots}</div></div>`;
  }
  const total = startOffset + daysInMonth;
  for (let i = 1; i <= (7 - (total % 7)) % 7; i++) {
    cells += `<div class="cal__d is-out"><span class="cal__n">${i}</span></div>`;
  }

  $("#calGrid").innerHTML = `
    <div class="cal__head">${["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"].map(g => `<span>${g}</span>`).join("")}</div>
    <div class="cal__grid">${cells}</div>`;

  const sel = S.calSel || today;
  const dayList = (byDate[sel] || []);
  const dd = dParse(sel);
  $("#calDayTitle").textContent = `${dd.getDate()} ${AYLAR[dd.getMonth()]} · ${GUNLER[dd.getDay()]}`;
  $("#calDayList").innerHTML = dayList.length ? dayList.map(x => `
    <div class="mrow" data-goto="${x.id}">
      <div class="mrow__t"><b>${esc(x.home)} – ${esc(x.away)}</b><span>${esc(x.league)}</span></div>
      <div class="mrow__r"><span class="mute">${x.time || ""}</span></div>
    </div>`).join("") : `<div class="muted">Bu gün için maç yok.</div>`;
}
function bindCal() {
  $("#calPrev").addEventListener("click", () => {
    const now = new Date();
    let y = S.calY == null ? now.getFullYear() : S.calY, m = S.calM == null ? now.getMonth() : S.calM;
    m--; if (m < 0) { m = 11; y--; }
    S.calY = y; S.calM = m; renderCal();
  });
  $("#calNext").addEventListener("click", () => {
    const now = new Date();
    let y = S.calY == null ? now.getFullYear() : S.calY, m = S.calM == null ? now.getMonth() : S.calM;
    m++; if (m > 11) { m = 0; y++; }
    S.calY = y; S.calM = m; renderCal();
  });
  $("#calToday").addEventListener("click", () => { S.calY = null; S.calM = null; S.calSel = null; renderCal(); });
  $("#calGrid").addEventListener("click", e => {
    const c = e.target.closest("[data-day]");
    if (!c) return;
    S.calSel = c.dataset.day;
    renderCal();
  });
}

/* =========================================================
   BAHİSLER
   ========================================================= */
function fillMatchSel(el, matches, val) {
  el.innerHTML = `<option value="">— maç seç —</option>` + matches.map(m =>
    `<option value="${m.id}" ${m.id === val ? "selected" : ""}>${esc(m.home)} – ${esc(m.away)} (${fmtDay(m.date)})</option>`).join("");
}
function fillPredSel(el, preds, val) {
  el.innerHTML = `<option value="">— tahmin seç —</option>` + preds.map(p =>
    `<option value="${p.id}" ${p.id === val ? "selected" : ""}>${esc(p.label)} · @${p.odds} · ${SRES[p.result] || p.result}</option>`).join("");
}

async function renderBets() {
  const [matches, preds, rows, tags] = await Promise.all([
    DB.getMatches(), DB.getAllPredictions(), betRows(), betTags()
  ]);
  const staked = Math.round(rows.reduce((a, r) => a + (r.b.stake || 0), 0) * 100) / 100;
  const wonSum = Math.round(rows.reduce((a, r) => a + Math.max(0, r.oc.pnl || 0), 0) * 100) / 100;
  const lostSum = Math.round(rows.reduce((a, r) => a + Math.max(0, -(r.oc.pnl || 0)), 0) * 100) / 100;
  const net = Math.round((wonSum - lostSum) * 100) / 100;
  const decided = rows.filter(r => ["won", "lost"].includes(r.oc.key));
  const winRate = decided.length ? Math.round(decided.filter(r => r.oc.key === "won").length / decided.length * 100) : 0;

  $("#betSub").textContent = `${rows.length} bahis · ${decided.length} sonuçlandı · net ${sMoney(net)}`;
  $("#betStats").innerHTML = [
    kpi("Yatırılan", money(staked), `${rows.length} bahis`, "var(--blue)"),
    kpi("Kazanılan", money(wonSum), `${rows.filter(r => r.oc.key === "won").length} kazanan`, "var(--em)"),
    kpi("Kayıp", money(lostSum), `${rows.filter(r => r.oc.key === "lost").length} kaybeden`, "var(--red)"),
    kpi("Net Kâr", sMoney(net), `başarı %${winRate}`, net >= 0 ? "var(--em)" : "var(--red)")
  ].join("");

  /* etiket seçici */
  const curTag = S.betTag;
  $("#betTagFilter").innerHTML = `<option value="">Tüm etiketler</option>` +
    tags.map(t => `<option value="${esc(t)}" ${t === curTag ? "selected" : ""}>${esc(t)}</option>`).join("");

  /* filtrele */
  let list = rows;
  if (S.betFilter !== "all") list = list.filter(r => r.oc.key === S.betFilter ||
    (S.betFilter === "pending" && ["pending", "nomatch"].includes(r.oc.key)));
  if (S.betTag) list = list.filter(r => (r.b.tag || "") === S.betTag);

  $("#betTbody").innerHTML = list.map(r => {
    const b = r.b;
    const main = b.type === "combo"
      ? `<b>${b.legs.length} maçlı kombine</b><span>${b.legs.map(l => esc(l.label)).join(" · ")}</span>`
      : `<b>${esc(b.match || "—")}</b><span>${esc(b.label || "tek maç")}</span>`;
    const legs = b.type === "combo" ? `<div class="legline">${b.legs.map(l =>
      `<span>${esc(l.match)} <b>@${l.odds}</b></span>`).join("<span>›</span>")}</div>` : "";
    return `<tr data-bet="${b.id}">
      <td class="num mute">${fmtAt(b.createdAt)}</td>
      <td class="tdmain">${main}${legs}</td>
      <td class="num">${b.odds}</td>
      <td class="num">${money(b.stake)}</td>
      <td>${pill(r.oc.key)}</td>
      <td class="num ${r.oc.pnl > 0 ? "up" : r.oc.pnl < 0 ? "dn" : "mute"}">${sMoney(r.oc.pnl)}</td>
      <td class="notecell">${b.tag ? `<span class="tag">${esc(b.tag)}</span>` : ""}${b.note ? esc(b.note) : ""}</td>
      <td><button class="rowdel" data-bedit="${b.id}" title="Düzenle">✎</button>
          <button class="rowdel" data-bdel="${b.id}" title="Sil">🗑</button></td>
    </tr>`;
  }).join("");

  $("#betEmpty").hidden = list.length > 0;
  $("#betTable").parentElement.hidden = list.length === 0;

  /* form seçenekleri (açıksa tazele) */
  if (!$("#betForm").hidden && !S.editBetId) {
    fillMatchSel($("#bfMatch"), matches, $("#bfMatch").value);
    fillPredSel($("#bfPred"), preds.filter(p => p.matchId === $("#bfMatch").value), $("#bfPred").value);
    fillMatchSel($("#bfLegMatch"), matches, $("#bfLegMatch").value);
    fillPredSel($("#bfLegPred"), preds.filter(p => p.matchId === $("#bfLegMatch").value), $("#bfLegPred").value);
  }
}

async function betTags() {
  const bets = await DB.getBets();
  return [...new Set(bets.map(b => b.tag).filter(Boolean))].sort((a, b) => a.localeCompare(b, "tr"));
}

function setBetMode(mode) {
  S.betMode = mode;
  $$("#betMode button").forEach(b => b.classList.toggle("is-on", b.dataset.m === mode));
  $("#bfSingle").hidden = mode !== "single";
  $("#bfCombo").hidden = mode !== "combo";
}
function renderLegs() {
  $("#bfLegs").innerHTML = S.legs.length ? S.legs.map((l, i) => `
    <div class="leg">
      <span class="leg__n">${i + 1}</span>
      <div class="leg__t"><b>${esc(l.match)}</b><span>${esc(l.label)}</span></div>
      <span class="leg__o">@${l.odds}</span>
      <button type="button" class="rowdel" data-leg="${i}">🗑</button>
    </div>`).join("")
    : `<div class="legs__empty">Henüz ayak eklenmedi — en az 2 maç seç.</div>`;
  $("#bfComboOdds").value = S.legs.length ? DB.comboOdds(S.legs) : "—";
}

async function openBetForm(bet) {
  S.editBetId = bet ? bet.id : null;
  $("#betFormTitle").textContent = bet ? "Bahsi Düzenle" : "Yeni Bahis";
  $("#betForm").hidden = false;
  const [matches, preds] = await Promise.all([DB.getMatches(), DB.getAllPredictions()]);

  if (bet && bet.type === "combo") {
    setBetMode("combo");
    S.legs = (bet.legs || []).map(l => ({ ...l }));
    renderLegs();
    fillMatchSel($("#bfLegMatch"), matches, "");
    fillPredSel($("#bfLegPred"), [], "");
    $("#bfComboStake").value = bet.stake;
    $("#bfComboTag").value = bet.tag || "";
    $("#bfComboNote").value = bet.note || "";
  } else {
    setBetMode("single");
    S.legs = []; renderLegs();
    const mid = bet ? bet.matchId : "";
    fillMatchSel($("#bfMatch"), matches, mid);
    fillPredSel($("#bfPred"), preds.filter(p => p.matchId === mid), bet ? bet.predId : "");
    $("#bfStake").value = bet ? bet.stake : "";
    $("#bfTag").value = bet ? (bet.tag || "") : "";
    $("#bfNote").value = bet ? (bet.note || "") : "";
  }
  $("#betForm").scrollIntoView({ block: "nearest", behavior: "smooth" });
}

async function saveBet() {
  const editing = S.editBetId ? (await DB.getBets()).find(b => b.id === S.editBetId) : null;
  try {
    let bet;
    if (S.betMode === "single") {
      const mid = $("#bfMatch").value, pid = $("#bfPred").value;
      const stake = parseFloat($("#bfStake").value);
      if (!mid) return toast("Maç seç", "err");
      if (!pid) return toast("Tahmin seç", "err");
      if (!stake || stake <= 0) return toast("Geçerli bir miktar gir", "err");
      const [m, preds] = await Promise.all([(await DB.getMatches()).find(x => x.id === mid), DB.getPredictions(mid)]);
      const p = preds.find(x => x.id === pid);
      bet = {
        id: editing ? editing.id : DB.uid("bet"), type: "single",
        matchId: mid, match: `${m.home} – ${m.away}`, predId: p.id, label: p.label,
        stake, odds: p.odds, tag: $("#bfTag").value, note: $("#bfNote").value.trim(),
        createdAt: editing ? editing.createdAt : Date.now()
      };
    } else {
      const stake = parseFloat($("#bfComboStake").value);
      if (S.legs.length < 2) return toast("En az 2 ayak ekle", "err");
      if (!stake || stake <= 0) return toast("Geçerli bir miktar gir", "err");
      bet = {
        id: editing ? editing.id : DB.uid("bet"), type: "combo",
        legs: S.legs.map(l => ({ ...l })), stake, odds: DB.comboOdds(S.legs),
        tag: $("#bfComboTag").value, note: $("#bfComboNote").value.trim(),
        createdAt: editing ? editing.createdAt : Date.now()
      };
    }
    if (editing) bet._editing = true;
    await DB.saveBet(bet);
    $("#betForm").hidden = true;
    S.editBetId = null; S.legs = []; renderLegs();
    Bus.post({ t: "change" });
    await renderBets();
    await updateBalances();
    toast(editing ? "Bahis güncellendi ✓" : "Bahis eklendi ✓");
  } catch (e) {
    console.error(e);
    toast("Kayıt hatası: " + e.message, "err");
  }
}

function bindBets() {
  $("#betNew").addEventListener("click", () => openBetForm(null));
  $("#betCancel").addEventListener("click", () => { $("#betForm").hidden = true; S.editBetId = null; });
  $("#betSave").addEventListener("click", saveBet);
  $("#betMode").addEventListener("click", e => {
    const b = e.target.closest("[data-m]"); if (b) setBetMode(b.dataset.m);
  });
  $("#bfMatch").addEventListener("change", async e => {
    const preds = await DB.getPredictions(e.target.value);
    fillPredSel($("#bfPred"), preds, "");
  });
  $("#bfLegMatch").addEventListener("change", async e => {
    const preds = await DB.getPredictions(e.target.value);
    fillPredSel($("#bfLegPred"), preds, "");
  });
  $("#bfLegAdd").addEventListener("click", async e => {
    e.preventDefault();
    const mid = $("#bfLegMatch").value, pid = $("#bfLegPred").value;
    if (!mid || !pid) return toast("Maç ve tahmin seç", "err");
    const m = (await DB.getMatches()).find(x => x.id === mid);
    const p = (await DB.getPredictions(mid)).find(x => x.id === pid);
    if (S.legs.some(l => l.predId === p.id)) return toast("Bu tahmin zaten ayakta", "warn");
    S.legs.push({ matchId: mid, match: `${m.home} – ${m.away}`, predId: p.id, label: p.label, odds: p.odds });
    renderLegs();
    $("#bfLegMatch").value = ""; fillPredSel($("#bfLegPred"), [], "");
  });
  $("#bfLegs").addEventListener("click", e => {
    const d = e.target.closest("[data-leg]");
    if (d) { S.legs.splice(Number(d.dataset.leg), 1); renderLegs(); }
  });
  $("#betChips").addEventListener("click", e => {
    const b = e.target.closest(".chipb"); if (!b) return;
    S.betFilter = b.dataset.f;
    $$("#betChips .chipb").forEach(x => x.classList.toggle("is-on", x === b));
    renderBets();
  });
  $("#betTagFilter").addEventListener("change", e => { S.betTag = e.target.value; renderBets(); });
  $("#betTbody").addEventListener("click", async e => {
    const del = e.target.closest("[data-bdel]");
    if (del) {
      if (!confirm("Bu bahis silinsin mi?")) return;
      await DB.deleteBet(del.dataset.bdel);
      Bus.post({ t: "change" });
      await renderBets();
      toast("Bahis silindi");
      return;
    }
    const ed = e.target.closest("[data-bedit]");
    if (ed) {
      const b = (await DB.getBets()).find(x => x.id === ed.dataset.bedit);
      if (b) openBetForm(b);
    }
  });
  $("#betCsv").addEventListener("click", async () => {
    const rows = await betRows();
    const csv = toCsv(rows.map(r => ({
      tarih: new Date(r.b.createdAt).toLocaleString("tr-TR"),
      tip: r.b.type === "combo" ? "kombine" : "tek maç",
      mac: r.b.type === "combo" ? r.b.legs.map(l => l.match).join(" + ") : r.b.match,
      tahmin: r.b.type === "combo" ? r.b.legs.map(l => l.label).join(" + ") : (r.b.label || ""),
      oran: r.b.odds, miktar: r.b.stake,
      sonuc: PILL[r.oc.key] ? PILL[r.oc.key][0] : r.oc.key,
      pnl: r.oc.pnl, etiket: r.b.tag || "", not: r.b.note || ""
    })), [
      { h: "Tarih", v: r => r.tarih }, { h: "Tip", v: r => r.tip }, { h: "Maç", v: r => r.mac },
      { h: "Tahmin", v: r => r.tahmin }, { h: "Oran", v: r => r.oran }, { h: "Miktar", v: r => r.miktar },
      { h: "Sonuç", v: r => r.sonuc }, { h: "Kâr/Zarar", v: r => r.pnl },
      { h: "Etiket", v: r => r.etiket }, { h: "Not", v: r => r.not }
    ]);
    downloadFile("atlas-bahisler.csv", csv, "text/csv;charset=utf-8");
    toast("CSV indirildi");
  });
}

function toCsv(rows, cols) {
  const q = v => { v = v == null ? "" : String(v); return /[";\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  return "\uFEFF" + cols.map(c => q(c.h)).join(";") + "\r\n" +
    rows.map(r => cols.map(c => q(c.v(r))).join(";")).join("\r\n");
}

/* =========================================================
   CÜZDAN
   ========================================================= */
async function renderWallet() {
  const [bal, rows, logs] = await Promise.all([DB.getBalance(), betRows(), DB.getLogs()]);
  const staked = Math.round(rows.reduce((a, r) => a + (r.b.stake || 0), 0) * 100) / 100;
  const wonSum = Math.round(rows.reduce((a, r) => a + Math.max(0, r.oc.pnl || 0), 0) * 100) / 100;
  const lostSum = Math.round(rows.reduce((a, r) => a + Math.max(0, -(r.oc.pnl || 0)), 0) * 100) / 100;
  const net = Math.round((wonSum - lostSum) * 100) / 100;

  const el = $("#wBal");
  const from = S.lastBal || 0;
  S.lastBal = bal;
  if (S.balHidden) { el.textContent = "₺••••••"; el.classList.add("is-hidden"); }
  else { el.classList.remove("is-hidden"); animateNum(el, from, bal); }

  $("#wStats").innerHTML = [
    kpi("Yatırılan", money(staked), "tüm bahisler", "var(--blue)"),
    kpi("Kazanılan", money(wonSum), "pozitif sonuçlar", "var(--em)"),
    kpi("Kayıp", money(lostSum), "negatif sonuçlar", "var(--red)"),
    kpi("Net", sMoney(net), "bahis performansı", net >= 0 ? "var(--em)" : "var(--red)")
  ].join("");

  $("#walletChart").innerHTML = lineChart(await balanceSeries(30), { h: 170 });

  /* hareketler: cüzdan kayıtları + sonuçlanan bahisler */
  const moves = [];
  logs.filter(l => l.action === "wallet").forEach(l => {
    const d = l.detail || "";
    const m = /Bakiye\s*([+\u2212-])₺?([\d.,]+)/.exec(d);
    if (!m) return; /* bakiye değiştirmeyen kayıtlar (eski yanlış etiketler) listelenmez */
    const isAdd = m[1] === "+";
    const amt = m[2];
    const note = d.includes("·") ? d.split("·").slice(1).join("·").trim() : "";
    moves.push({
      at: l.at, kind: "log",
      html: `<b>${isAdd ? "Para Ekleme" : "Para Çekme"}${amt ? " · ₺" + amt : ""}</b>
             <span>${esc(note || "Cüzdan hareketi")}</span>`,
      right: `<span class="${isAdd ? "up" : "dn"}">${isAdd ? "+" : "−"}₺${amt || "0"}</span><br>
              <span class="mute" style="font-size:11px">${fmtAt(l.at)}</span>`
    });
  });
  rows.filter(r => ["won", "lost"].includes(r.oc.key)).slice(0, 10).forEach(r =>
    moves.push({
      at: r.at, kind: "bet",
      html: `<b>${esc(r.b.type === "combo" ? r.b.legs.length + " maçlı kombine" : (r.b.match || "Bahis"))}</b>
             <span>Bahis · ${money(r.b.stake)} @${r.b.odds}</span>`,
      right: `<span class="${r.oc.pnl > 0 ? "up" : "dn"}">${sMoney(r.oc.pnl)}</span><br>${pill(r.oc.key)}`
    }));
  moves.sort((a, b) => b.at - a.at);
  $("#wMoves").innerHTML = moves.length ? moves.slice(0, 15).map(m => `
    <div class="mrow" style="cursor:default">
      <div class="mrow__t">${m.html}</div>
      <div class="mrow__r">${m.right}</div>
    </div>`).join("") : `<div class="muted">Henüz hareket yok.</div>`;
}

function bindWallet() {
  let balMode = 1;

  async function syncHint() {
    const b = await DB.getBalance();
    const v = parseFloat($("#wAmt").value) || 0;
    $("#wHint").classList.remove("is-err");
    $("#wAmt").classList.remove("is-err");
    $("#wHint").textContent = balMode === 1
      ? `Mevcut bakiye: ${money(b)} · işlemden sonra: ${money(b + v)}`
      : `Mevcut bakiye: ${money(b)} · çekebileceğin en yüksek tutar: ${money(b)}`;
  }
  function flashErr(msg) {
    $("#wAmt").classList.add("is-err");
    $("#wHint").classList.add("is-err");
    $("#wHint").textContent = msg;
    toast(msg, "err");
    setTimeout(() => $("#wAmt").classList.remove("is-err"), 950);
  }
  function openBalForm(m) {
    balMode = m;
    $("#wFormTitle").textContent = m === 1 ? "Para Ekleme" : "Para Çekme";
    const ok = $("#wOk");
    ok.textContent = m === 1 ? "Ekle" : "Çek";
    ok.className = "btn btn--sm " + (m === 1 ? "btn--primary" : "btn--danger");
    $("#wAdd").classList.toggle("is-on", m === 1);
    $("#wSub").classList.toggle("is-on", m === -1);
    $("#wForm").hidden = false;
    $("#wAmt").value = ""; $("#wNote").value = "";
    syncHint();
    $("#wAmt").focus();
  }
  function closeBalForm() {
    $("#wForm").hidden = true;
    $("#wAdd").classList.remove("is-on");
    $("#wSub").classList.remove("is-on");
  }

  $("#wAdd").addEventListener("click", () => openBalForm(1));
  $("#wSub").addEventListener("click", () => openBalForm(-1));
  $("#wFormCancel").addEventListener("click", closeBalForm);
  $("#wAmt").addEventListener("input", syncHint);
  $("#wEye").addEventListener("click", () => {
    S.balHidden = !S.balHidden;
    $("#wEye").textContent = S.balHidden ? "🙈" : "👁";
    renderWallet();
  });
  $("#wOk").addEventListener("click", async () => {
    const v = parseFloat($("#wAmt").value);
    if (!v || v <= 0) return flashErr("Geçerli bir tutar gir");
    const bal = await DB.getBalance();
    if (balMode === -1 && v > bal) return flashErr(`Yetersiz bakiye — en fazla ${money(bal)} çekebilirsin`);
    const note = $("#wNote").value.trim();
    const next = await DB.adjustBalance(balMode * v, note);
    closeBalForm();
    Bus.post({ t: "change" });
    await updateBalances();
    await renderWallet();
    toast(balMode === 1
      ? `Para eklendi · yeni bakiye ${money(next)}`
      : `Para çekildi · yeni bakiye ${money(next)}`);
  });
  const enterOk = e => { if (e.key === "Enter") { e.preventDefault(); $("#wOk").click(); } };
  $("#wAmt").addEventListener("keydown", enterOk);
  $("#wNote").addEventListener("keydown", enterOk);
}

/* =========================================================
   ETKİNLİKLER
   ========================================================= */
async function renderEvents() {
  const [events, joins] = await Promise.all([DB.getEvents(), DB.getJoins()]);
  const joinCount = group(joins, "eventId");
  $("#eventEmpty").hidden = events.length > 0;
  $("#eventList").innerHTML = events.map(ev => {
    const st = DB.computeEventStatus(ev);
    const pr = DB.eventProgress(ev);
    const pct = pr.total ? Math.round(pr.done / pr.total * 100) : 0;
    return `<div class="ecard" data-ev="${ev.id}">
      <div class="ecard__top"><b>${esc(ev.title)}</b>${ePill(st)}</div>
      <div class="ecard__meta">${esc(ev.desc || "—")}</div>
      <div class="ecard__money">
        <span class="chipmoney">🎟 Giriş ${ev.entryFee ? money(ev.entryFee) : "—"}</span>
        <span class="chipmoney chipmoney--win">💰 Kazanç ${ev.totalWinnings ? money(ev.totalWinnings) : "—"}</span>
        <span class="chipmoney">👥 ${(joinCount[ev.id] || []).length} katılımcı</span>
      </div>
      <div class="ecard__bar"><i style="width:${pct}%"></i></div>
      <div class="ecard__foot"><span>Adım ${pr.done}/${pr.total}</span><span>${pr.won} ✓ · %${pct}</span></div>
    </div>`;
  }).join("");
}

function stepRowHtml(s, i, matches) {
  return `<div class="evrow" data-i="${i}">
    <span class="evrow__n">${i + 1}</span>
    <select data-k="matchId"><option value="">— maç —</option>${matches.map(m =>
      `<option value="${m.id}" ${s.matchId === m.id ? "selected" : ""}>${esc(m.home)} – ${esc(m.away)}</option>`).join("")}</select>
    <input data-k="pred" placeholder="1.5 ÜST" value="${esc(s.pred || "")}" />
    <input data-k="odds" type="number" step="0.01" min="1.01" placeholder="1.20" value="${s.odds != null ? s.odds : ""}" />
    <select data-k="result">
      ${["pending", "won", "lost", "cancelled"].map(r =>
        `<option value="${r}" ${s.result === r ? "selected" : ""}>${SRES[r]}</option>`).join("")}
    </select>
    <button type="button" class="del">✕</button>
  </div>`;
}

async function openEventModal(ev) {
  S.evEditId = ev ? ev.id : null;
  const matches = await DB.getMatches();
  $("#emTitle").textContent = ev ? "Etkinliği Düzenle" : "Yeni Etkinlik";
  $("#eTitle").value = ev ? ev.title : "";
  $("#eDesc").value = ev ? (ev.desc || "") : "";
  $("#eOdds").value = ev ? (ev.startOdds || 1.2) : 1.2;
  $("#eCount").value = ev ? (ev.steps || []).length || 10 : 10;
  $("#eFee").value = ev ? (ev.entryFee || "") : "";
  $("#eWinn").value = ev ? (ev.totalWinnings || "") : "";
  S.evSteps = ev ? (ev.steps || []).map(s => ({ ...s })) : [];
  $("#evSteps").innerHTML = S.evSteps.length
    ? S.evSteps.map((s, i) => stepRowHtml(s, i, matches)).join("")
    : `<div class="legs__empty">“Adımları Oluştur” ile başla.</div>`;
  $("#eventModal").hidden = false;
  setTimeout(() => $("#eTitle").focus(), 60);
}
function readEvSteps() {
  return $$("#evSteps .evrow").map((r, i) => ({
    n: i + 1,
    matchId: r.querySelector('[data-k="matchId"]').value || "",
    pred: r.querySelector('[data-k="pred"]').value.trim(),
    odds: Math.round((parseFloat(r.querySelector('[data-k="odds"]').value) || 1.2) * 100) / 100,
    result: r.querySelector('[data-k="result"]').value
  }));
}
async function genEvSteps() {
  const matches = await DB.getMatches();
  const count = Math.max(1, Math.min(30, Number($("#eCount").value) || 10));
  const base = Math.round((parseFloat($("#eOdds").value) || 1.2) * 100) / 100;
  const pool = matches.filter(m => m.publish === "published");
  S.evSteps = Array.from({ length: count }, (_, i) => ({
    n: i + 1,
    matchId: pool[i] ? pool[i].id : "",
    pred: "", odds: Math.round((base + i * 0.05) * 100) / 100, result: "pending"
  }));
  $("#evSteps").innerHTML = S.evSteps.map((s, i) => stepRowHtml(s, i, matches)).join("");
  toast(count + " adım oluşturuldu");
}

function bindEvents() {
  $("#evNew").addEventListener("click", () => openEventModal(null));
  $("#eGen").addEventListener("click", genEvSteps);
  $("#evSteps").addEventListener("click", e => {
    const d = e.target.closest(".del");
    if (d) { d.closest(".evrow").remove(); }
  });
  $("#eventForm").addEventListener("submit", async e => {
    e.preventDefault();
    const title = $("#eTitle").value.trim();
    if (!title) return toast("Başlık zorunlu", "err");
    const matches = await DB.getMatches();
    const steps = readEvSteps().map(s => ({
      ...s,
      match: s.matchId ? (() => { const m = matches.find(x => x.id === s.matchId); return m ? `${m.home} – ${m.away}` : ""; })() : ""
    }));
    const old = S.evEditId ? (await DB.getEvents()).find(x => x.id === S.evEditId) : null;
    const ev = {
      id: old ? old.id : DB.uid("ev"),
      title, desc: $("#eDesc").value.trim(),
      startOdds: Math.round((parseFloat($("#eOdds").value) || 1.2) * 100) / 100,
      entryFee: parseFloat($("#eFee").value) || 0,
      totalWinnings: parseFloat($("#eWinn").value) || 0,
      stepCount: steps.length, steps,
      createdAt: old ? old.createdAt : Date.now()
    };
    if (old) ev._editing = true;
    await DB.saveEvent(ev);
    $("#eventModal").hidden = true;
    Bus.post({ t: "change" });
    await renderEvents();
    toast(old ? "Etkinlik güncellendi ✓" : "Etkinlik oluşturuldu ✓");
  });

  $("#eventList").addEventListener("click", e => {
    const c = e.target.closest("[data-ev]");
    if (c) openEventSheet(c.dataset.ev);
  });
}

async function openEventSheet(id) {
  const ev = (await DB.getEvents()).find(x => x.id === id);
  if (!ev) return;
  S.sheetEventId = id;
  const st = DB.computeEventStatus(ev);
  const pr = DB.eventProgress(ev);
  const pct = pr.total ? Math.round(pr.done / pr.total * 100) : 0;
  const curIdx = (ev.steps || []).findIndex(s => s.result === "pending");

  $("#esTitle").textContent = "Etkinlik Detayı";
  $("#eventInner").innerHTML = `
    <div class="evhead">
      <div class="evhead__cup">🏆</div>
      <h2>${esc(ev.title)}</h2>
      <p>${esc(ev.desc || "")}</p>
      <div style="margin-top:9px">${ePill(st)}</div>
    </div>

    <div class="evmoney">
      <div class="evmoney__i"><b>${ev.entryFee ? money(ev.entryFee) : "—"}</b><span>🎟 Giriş Ücreti</span></div>
      <div class="evmoney__i evmoney__i--win"><b>${ev.totalWinnings ? money(ev.totalWinnings) : "—"}</b><span>💰 Toplam Kazanç</span></div>
      <div class="evmoney__i"><b>${pr.done}/${pr.total}</b><span>Adım</span></div>
      <div class="evmoney__i"><b>%${pct}</b><span>İlerleme</span></div>
      <div class="evmoney__note">Giriş ücreti yalnızca 1. adımda gösterilir, tahsil edilmez.</div>
    </div>

    <div class="balform" style="margin-bottom:16px">
      <input id="esWinn" type="number" min="0" step="1" placeholder="Toplam kazanç (₺)" value="${ev.totalWinnings || ""}" />
      <button class="btn btn--primary btn--sm" data-act="winn">💰 Kazancı Kaydet</button>
    </div>

    <div class="esteps">
      ${(ev.steps || []).map((s, i) => `
        <div class="sstep ${s.result === "won" ? "is-won" : s.result === "lost" ? "is-lost" : s.result === "cancelled" ? "is-cancelled" : i === curIdx ? "is-current" : "is-future"}">
          <div class="sstep__dot">${s.result === "won" ? "✓" : s.result === "lost" ? "✗" : i + 1}</div>
          <div class="sstep__card">
            <div class="sstep__r1"><b>ADIM ${i + 1}</b>
              ${i === 0 && ev.entryFee ? `<span class="stepfee">🎟 ${money(ev.entryFee)}</span>` : ""}
              <span class="sstep__odd">@${s.odds}</span></div>
            <div class="sstep__match">${esc(s.match || "Maç seçilmedi")}</div>
            <div class="sstep__pred"><span>${esc(s.pred || "—")}</span><i class="sres sres--${s.result}">${SRES[s.result]}</i></div>
            <div class="prow__set" style="margin-top:9px">
              <button data-step="${i}" data-res="won" class="${s.result === "won" ? "is-on-w" : ""}">✓ Kazandı</button>
              <button data-step="${i}" data-res="lost" class="${s.result === "lost" ? "is-on-l" : ""}">✗ Kaybetti</button>
              <button data-step="${i}" data-res="cancelled" class="${s.result === "cancelled" ? "is-on-c" : ""}">− İptal</button>
              <button data-step="${i}" data-res="pending">○ Bekliyor</button>
            </div>
          </div>
        </div>`).join("")}
    </div>

    <p class="disclaimer">Bu etkinlik bilgilendirme amaçlıdır; sonuçlar tahmine dayalıdır, kesinlik garantisi yoktur.</p>

    <div class="formactions">
      <button class="btn btn--ghost" data-act="edit">✎ Düzenle</button>
      <button class="btn btn--ghost" data-act="toggle">${st === "closed" ? "▶ Yeniden Aç" : "⏸ Kapat"}</button>
      <button class="btn btn--danger" data-act="del">🗑 Sil</button>
      <button class="btn btn--ghost" data-close>Kapat</button>
    </div>`;

  $("#eventInner").onclick = async e => {
    const sBtn = e.target.closest("[data-step]");
    if (sBtn) {
      await DB.settleEventStep(id, Number(sBtn.dataset.step), sBtn.dataset.res);
      Bus.post({ t: "change" });
      await openEventSheet(id);
      await renderEvents();
      toast("Adım güncellendi");
      return;
    }
    const act = e.target.closest("[data-act]");
    if (!act) return;
    const a = act.dataset.act;
    if (a === "winn") {
      const v = parseFloat($("#esWinn").value) || 0;
      await DB.setEventWinnings(id, v);
      Bus.post({ t: "change" });
      await openEventSheet(id); await renderEvents();
      toast("Toplam kazanç kaydedildi 💰");
    } else if (a === "edit") {
      $("#eventSheet").hidden = true;
      openEventModal(ev);
    } else if (a === "toggle") {
      await DB.setEventOpen(id, st === "closed");
      Bus.post({ t: "change" });
      await openEventSheet(id); await renderEvents();
      toast("Etkinlik durumu değişti");
    } else if (a === "del") {
      if (!confirm("Etkinlik silinsin mi?")) return;
      await DB.deleteEvent(id);
      $("#eventSheet").hidden = true;
      Bus.post({ t: "change" });
      await renderEvents();
      toast("Etkinlik silindi");
    }
  };
  $("#eventSheet").hidden = false;
}

/* =========================================================
   İSTATİSTİK
   ========================================================= */
async function renderStats() {
  const [preds, matches] = await Promise.all([DB.getAllPredictions(), DB.getMatches()]);
  const st = await DB.stats();
  const byId = group(matches, "id");
  const body = $("#statsBody");

  if (S.stTab === "genel") {
    const daily = st.daily.map(d => ({ label: d.date.slice(8) + "." + d.date.slice(5, 7), v: d.won - d.lost }));
    body.innerHTML = `
      <div class="grid-2">
        <div class="card" style="display:grid;place-items:center;text-align:center">
          <div><div class="bigpct">%${st.rate}<small>/${st.decided}</small></div>
          <div class="muted" style="margin-top:6px">başarı oranı (kazanan ÷ sonuçlanan)</div></div>
          <div class="stmeta">
            <div><span>Kazandı</span><b style="color:var(--em2)">${st.won}</b></div>
            <div><span>Kaybetti</span><b style="color:#fda4af">${st.lost}</b></div>
            <div><span>İptal</span><b style="color:var(--gold)">${st.cancelled}</b></div>
            <div><span>Bekliyor</span><b>${st.pending}</b></div>
            <div><span>Toplam</span><b>${st.totalPreds}</b></div>
          </div>
        </div>
        <div class="card">
          <div class="card__h"><h3>Son 14 Gün (kazanılan − kaybedilen)</h3></div>
          <div class="chart">${barChart(daily, { h: 190 })}</div>
        </div>
      </div>
      <div class="grid-2">
        <div class="card">
          <div class="card__h"><h3>Maç Durumu</h3></div>
          ${stbar([
            { label: "Yayında", won: st.published, lost: 0, rate: st.totalMatches ? Math.round(st.published / st.totalMatches * 100) : 0 },
            { label: "Sonuçlanan tahminler", won: st.won, lost: st.lost, rate: st.rate }
          ])}
          <p class="muted" style="margin-top:10px">${st.totalMatches} maç · ${st.totalPreds} tahmin kayıtlı.</p>
        </div>
        <div class="card">
          <div class="card__h"><h3>Bugün / Bu Ay</h3></div>
          ${stbar([
            { label: `Bugün (${st.day.total})`, won: st.day.won, lost: st.day.lost, rate: st.day.rate },
            { label: `Son 7 gün (${st.week.total})`, won: st.week.won, lost: st.week.lost, rate: st.week.rate },
            { label: `Son 30 gün (${st.month.total})`, won: st.month.won, lost: st.month.lost, rate: st.month.rate }
          ])}
        </div>
      </div>`;
    return;
  }

  if (S.stTab === "oran") {
    const bands = [
      { label: "1.01 – 1.49 (düşük)", t: p => p.odds < 1.5 },
      { label: "1.50 – 1.99", t: p => p.odds >= 1.5 && p.odds < 2 },
      { label: "2.00 – 2.99", t: p => p.odds >= 2 && p.odds < 3 },
      { label: "3.00 + (yüksek)", t: p => p.odds >= 3 }
    ];
    const items = bands.map(b => {
      const list = preds.filter(b.t).filter(p => p.result === "won" || p.result === "lost");
      const won = list.filter(p => p.result === "won").length;
      return { label: `${b.label} · ${list.length} sonuç`, won, lost: list.length - won, rate: list.length ? Math.round(won / list.length * 100) : 0 };
    });
    body.innerHTML = `<div class="card"><div class="card__h"><h3>Oran Bandına Göre Başarı</h3></div>
      ${stbar(items)}
      <p class="muted" style="margin-top:12px">Düşük oranlı tahminler daha sık tutar; yüksek oran daha çok kazandırır ama daha çok kaybettirir.</p></div>`;
    return;
  }

  if (S.stTab === "lig") {
    const byLeague = group(preds.filter(p => byId[p.matchId]), p => (byId[p.matchId][0] || {}).league || "Diğer");
    const items = Object.entries(byLeague).map(([lg, list]) => {
      const dec = list.filter(p => p.result === "won" || p.result === "lost");
      const won = dec.filter(p => p.result === "won").length;
      return { label: `${lg} · ${dec.length} sonuç`, won, lost: dec.length - won, rate: dec.length ? Math.round(won / dec.length * 100) : 0 };
    }).sort((a, b) => (b.won + b.lost) - (a.won + a.lost));
    body.innerHTML = `<div class="card"><div class="card__h"><h3>Lig Bazında Başarı</h3></div>${stbar(items)}</div>`;
    return;
  }

  if (S.stTab === "tip") {
    const byLabel = group(preds, p => p.label);
    const items = Object.entries(byLabel).map(([lb, list]) => {
      const dec = list.filter(p => p.result === "won" || p.result === "lost");
      const won = dec.filter(p => p.result === "won").length;
      return { label: `${lb} · ${dec.length} sonuç`, won, lost: dec.length - won, rate: dec.length ? Math.round(won / dec.length * 100) : 0 };
    }).sort((a, b) => (b.won + b.lost) - (a.won + a.lost)).slice(0, 12);
    body.innerHTML = `<div class="card"><div class="card__h"><h3>Tahmin Tipine Göre Başarı</h3></div>${stbar(items)}</div>`;
    return;
  }

  /* aylık */
  const byMonth = {};
  preds.filter(p => p.settledAt && (p.result === "won" || p.result === "lost")).forEach(p => {
    const d = new Date(p.settledAt);
    const k = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
    (byMonth[k] = byMonth[k] || []).push(p);
  });
  const items = Object.entries(byMonth).sort((a, b) => b[0].localeCompare(a[0])).slice(0, 12).map(([k, list]) => {
    const won = list.filter(p => p.result === "won").length;
    const [y, m] = k.split("-");
    return { label: `${AYK[Number(m) - 1]} ${y} · ${list.length}`, won, lost: list.length - won, rate: Math.round(won / list.length * 100) };
  });
  body.innerHTML = `<div class="card"><div class="card__h"><h3>Aylık Performans</h3></div>${stbar(items)}</div>`;
}
function bindStats() {
  $("#stChips").addEventListener("click", e => {
    const b = e.target.closest(".chipb"); if (!b) return;
    S.stTab = b.dataset.t;
    $$("#stChips .chipb").forEach(x => x.classList.toggle("is-on", x === b));
    renderStats();
  });
}

/* =========================================================
   VERİ & YEDEKLEME
   ========================================================= */
function previewOf(data) {
  const rows = Object.entries(data || {}).map(([k, v]) =>
    `<div><b>${esc(k)}</b> — ${Array.isArray(v) ? v.length + " kayıt" : typeof v}</div>`).join("");
  return rows || "<div>Boş yedek</div>";
}

async function renderData() {
  const logs = await DB.getLogs();
  $("#logList").innerHTML = logs.length ? logs.slice(0, 40).map(l => `
    <div class="logrow"><time>${fmtAt(l.at)}</time><span class="lg">${esc(l.action)}</span><span>${esc(l.detail)}</span></div>`).join("")
    : `<div class="muted">Kayıt yok.</div>`;

  /* yerel otomatik yedek (ayna) durumu */
  const mi = DB.mirrorInfo ? DB.mirrorInfo() : null;
  const el = $("#mirrorInfo");
  if (el) {
    if (mi && mi.rows) {
      el.hidden = false;
      el.innerHTML = `<div>🔒 <b>Otomatik yerel yedek güncel</b> · ${mi.rows} kayıt · ${esc(fmtAt(new Date(mi.at).getTime()))}</div>
        <div class="muted">Veriler bu cihazda saklanır; veritabanı beklenmedik şekilde silinirse açılışta bu aynadan otomatik kurtarılır.</div>`;
    } else {
      el.hidden = false;
      el.innerHTML = `<div class="muted">Otomatik yerel yedek henüz oluşmadı — bir kayıt eklediğinde otomatik başlar.</div>`;
    }
  }
}

function bindData() {
  $("#btnExport").addEventListener("click", async () => {
    const data = await DB.exportData();
    downloadFile(`atlas-yedek-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data, null, 2));
    toast("Yedek indirildi ⬇");
  });

  let pending = null;
  $("#fileRestore").addEventListener("change", e => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    const rd = new FileReader();
    rd.onload = () => {
      try {
        const obj = JSON.parse(rd.result);
        if (!obj || typeof obj !== "object" || !obj.data) throw new Error("Geçersiz yedek dosyası");
        pending = obj;
        $("#restoreInfo").hidden = false;
        $("#restoreInfo").innerHTML = `
          <div><b>${esc(f.name)}</b> · ${new Date(obj.exportedAt || Date.now()).toLocaleString("tr-TR")}</div>
          ${previewOf(obj.data)}
          <div class="muted">Geri yükleme <b>mevcut tüm verileri siler</b> ve yedektekiyle değiştirir.</div>
          <div class="btngroup">
            <button class="btn btn--danger btn--sm" id="doRestore">⚠ Onayla ve Geri Yükle</button>
            <button class="btn btn--ghost btn--sm" id="cancelRestore">Vazgeç</button>
          </div>`;
        $("#doRestore").onclick = async () => {
          if (!confirm("Tüm mevcut veriler silinip yedek geri yüklenecek. Emin misin?")) return;
          try {
            const counts = await DB.importData(pending, "replace");
            pending = null;
            $("#restoreInfo").hidden = true;
            $("#fileRestore").value = "";
            Bus.post({ t: "change" });
            await refresh();
            await renderData();
            toast("Geri yükleme tamamlandı ✓ (" + Object.values(counts).reduce((a, b) => a + b, 0) + " kayıt)");
          } catch (err) {
            toast("Geri yükleme hatası: " + err.message, "err");
          }
        };
        $("#cancelRestore").onclick = () => { pending = null; $("#restoreInfo").hidden = true; $("#fileRestore").value = ""; };
      } catch (err) {
        pending = null;
        $("#restoreInfo").hidden = false;
        $("#restoreInfo").innerHTML = `<div style="color:#fda4af">⚠ ${esc(err.message)}</div>`;
        toast("Dosya okunamadı", "err");
      }
    };
    rd.readAsText(f);
  });

  $("#btnCsvBets").addEventListener("click", async () => {
    const rows = await betRows();
    const csv = toCsv(rows.map(r => ({
      tarih: new Date(r.b.createdAt).toLocaleString("tr-TR"),
      mac: r.b.type === "combo" ? r.b.legs.map(l => l.match).join(" + ") : r.b.match,
      tahmin: r.b.type === "combo" ? r.b.legs.map(l => l.label).join(" + ") : (r.b.label || ""),
      oran: r.b.odds, miktar: r.b.stake, pnl: r.oc.pnl
    })), [
      { h: "Tarih", v: r => r.tarih }, { h: "Maç", v: r => r.mac }, { h: "Tahmin", v: r => r.tahmin },
      { h: "Oran", v: r => r.oran }, { h: "Miktar", v: r => r.miktar }, { h: "Kâr/Zarar", v: r => r.pnl }
    ]);
    downloadFile("atlas-bahisler.csv", csv, "text/csv;charset=utf-8");
    toast("Bahisler CSV indirildi");
  });

  $("#btnCsvMatches").addEventListener("click", async () => {
    const [matches, preds] = await Promise.all([DB.getMatches(), DB.getAllPredictions()]);
    const byMatch = group(preds, "matchId");
    const csv = toCsv(matches.map(m => ({
      lig: m.league, ev: m.home, dep: m.away, tarih: m.date, saat: m.time,
      durum: m.status, yayin: m.publish,
      tahmin: (byMatch[m.id] || []).map(p => `${p.label}@${p.odds}(${p.result})`).join(" | ")
    })), [
      { h: "Lig", v: r => r.lig }, { h: "Ev Sahibi", v: r => r.ev }, { h: "Deplasman", v: r => r.dep },
      { h: "Tarih", v: r => r.tarih }, { h: "Saat", v: r => r.saat }, { h: "Durum", v: r => r.durum },
      { h: "Yayın", v: r => r.yayin }, { h: "Tahminler", v: r => r.tahmin }
    ]);
    downloadFile("atlas-macllar.csv", csv, "text/csv;charset=utf-8");
    toast("Maçlar CSV indirildi");
  });

  $("#btnReseed").addEventListener("click", async () => {
    if (!confirm("Demo veriler yeniden yüklensin mi? Mevcut kayıtların silinmez (sabit ID'ler güncellenir).")) return;
    await DB.reseed();
    Bus.post({ t: "change" });
    await refresh();
    await renderData();
    toast("Demo veriler yüklendi ↺");
  });

  $("#btnWipe").addEventListener("click", async () => {
    if (!confirm("⚠ TÜM veriler silinecek (maçlar, tahminler, bahisler, cüzdan, etkinlikler). Bu işlem geri alınamaz — yedek almayı unutma!")) return;
    const p = prompt('Silmek için "SIL" yaz:');
    if (p !== "SIL") return toast("İptal edildi", "warn");
    await DB.wipeAll();
    S.selMatch = null; S.lastBal = 0;
    Bus.post({ t: "change" });
    await refresh();
    await renderData();
    await renderNotifications();
    toast("Tüm veriler silindi");
  });
}

/* =========================================================
   AYARLAR
   ========================================================= */
const NOTIF_LABELS = {
  newMatch: ["Yeni maç yayınlandığında", "Maç eklenip yayınlandığında haber ver"],
  kickoff: ["Maç saati yaklaşınca", "Başlama vuruşundan önce hatırlat"],
  result: ["Favori tahmin sonuçlandığında", "Kazanma/kaybetme bildirimi"],
  announce: ["Duyurular", "Panelden gönderilen mesajlar"]
};
async function renderSettings() {
  const prefs = await DB.getSetting("notifPrefs", { newMatch: true, kickoff: true, result: true, announce: true });
  $("#notifPrefs").innerHTML = Object.entries(NOTIF_LABELS).map(([k, v]) => `
    <div class="tg ${prefs[k] === false ? "" : "is-on"}" data-pref="${k}">
      <span>${v[0]}<em>${v[1]}</em></span><i></i>
    </div>`).join("");
}
function bindSettings() {
  $("#notifPrefs").addEventListener("click", async e => {
    const t = e.target.closest("[data-pref]");
    if (!t) return;
    const prefs = await DB.getSetting("notifPrefs", { newMatch: true, kickoff: true, result: true, announce: true });
    const k = t.dataset.pref;
    prefs[k] = prefs[k] === false;
    await DB.setSetting("notifPrefs", prefs);
    await renderSettings();
    toast("Tercih güncellendi");
  });
  $("#anSend").addEventListener("click", async () => {
    const title = $("#anTitle").value.trim(), body = $("#anBody").value.trim();
    if (!title || !body) return toast("Başlık ve mesaj yaz", "err");
    await DB.notify("announce", title, body);
    $("#anTitle").value = ""; $("#anBody").value = "";
    Bus.post({ t: "change" });
    await renderNotifications();
    toast("Duyuru gönderildi 🔔");
  });
}

/* =========================================================
   PANEL BAĞLAMA (range, yenile)
   ========================================================= */
function bindDash() {
  $("#balRange").addEventListener("click", e => {
    const b = e.target.closest("[data-r]"); if (!b) return;
    S.balRange = Number(b.dataset.r);
    $$("#balRange button").forEach(x => x.classList.toggle("is-on", x === b));
    renderDash();
  });
  $("#dashRefresh").addEventListener("click", async () => {
    await refresh();
    await renderNotifications();
    toast("Yenilendi ↻");
  });
}

/* =========================================================
   AÇILIŞ
   ========================================================= */
window.addEventListener("load", async () => {
  /* açılış sahnesi: ilerleme çubuğu en az 950ms tamamlanır */
  const pctEl = $("#splashPct"), barEl = $("#splashBar");
  const t0 = performance.now();
  let settled = false;
  const timer = setInterval(() => {
    if (settled) return;
    const p = Math.min(94, 8 + (performance.now() - t0) / 9);
    pctEl.textContent = Math.round(p) + "%";
    barEl.style.width = p + "%";
  }, 90);

  try {
    bindShell();
    bindDash();
    bindMatches();
    bindMatchModal();
    bindCal();
    bindBets();
    bindWallet();
    bindEvents();
    bindStats();
    bindData();
    bindSettings();

    await DB.ensureSeed();
    await updateBalances();

    if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
      navigator.serviceWorker.register("sw.js").catch(() => {});
    }

    if (sessionStorage.getItem("atlas_session") === "1") await enterApp();
    else $("#login").hidden = false;
  } catch (e) {
    console.error(e);
    toast("Açılış hatası: " + e.message, "err");
  } finally {
    const remain = Math.max(0, 950 - (performance.now() - t0));
    setTimeout(() => {
      settled = true;
      clearInterval(timer);
      pctEl.textContent = "100%";
      barEl.style.width = "100%";
      setTimeout(() => $("#splash").classList.add("is-off"), 340);
    }, remain);
  }
});
