/* =========================================================
   DOKSANBES ATLAS — Veri Katmanı (IndexedDB) · PC sürümü
   Tablolar: matches · predictions · favorites ·
             notifications · result_history · admin_logs · settings ·
             events · event_joins · bets
   Mobil sürümle ŞEMA UYUMLU (yedekler karşılıklı taşınabilir);
   veri tabanı adı ayrı: doksanbes-atlas
   ========================================================= */
"use strict";

const DB = (() => {
  const NAME = "doksanbes-atlas";
  const VER = 3;
  let _db = null;

  /* ---------- yardımcılar ---------- */
  const uid = (p = "id") => p + "_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  function ymd(d = new Date()) {
    const z = n => String(n).padStart(2, "0");
    return d.getFullYear() + "-" + z(d.getMonth() + 1) + "-" + z(d.getDate());
  }
  function addDays(n, base = new Date()) {
    const d = new Date(base);
    d.setDate(d.getDate() + n);
    return d;
  }
  const todayStr = () => ymd();
  const tomorrowStr = () => ymd(addDays(1));

  /* ---------- açılış ---------- */
  function open() {
    if (_db) return Promise.resolve(_db);
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(NAME, VER);
      req.onupgradeneeded = (e) => {
        const db = req.result;
        if (!db.objectStoreNames.contains("matches"))
          db.createObjectStore("matches", { keyPath: "id" });
        if (!db.objectStoreNames.contains("predictions")) {
          const s = db.createObjectStore("predictions", { keyPath: "id" });
          s.createIndex("matchId", "matchId", { unique: false });
        }
        if (!db.objectStoreNames.contains("favorites"))
          db.createObjectStore("favorites", { keyPath: "matchId" });
        if (!db.objectStoreNames.contains("notifications"))
          db.createObjectStore("notifications", { keyPath: "id" });
        if (!db.objectStoreNames.contains("result_history"))
          db.createObjectStore("result_history", { keyPath: "id" });
        if (!db.objectStoreNames.contains("admin_logs"))
          db.createObjectStore("admin_logs", { keyPath: "id" });
        if (!db.objectStoreNames.contains("settings"))
          db.createObjectStore("settings", { keyPath: "key" });
        if (!db.objectStoreNames.contains("events"))
          db.createObjectStore("events", { keyPath: "id" });
        if (!db.objectStoreNames.contains("event_joins"))
          db.createObjectStore("event_joins", { keyPath: "eventId" });
        if (!db.objectStoreNames.contains("bets"))
          db.createObjectStore("bets", { keyPath: "id" });
      };
      req.onsuccess = () => { _db = req.result; resolve(_db); };
      req.onerror = () => reject(req.error);
    });
  }

  function tx(store, mode, fn) {
    return open().then(db => new Promise((resolve, reject) => {
      const t = db.transaction(store, mode);
      const s = t.objectStore(store);
      let out;
      try { out = fn(s); } catch (e) { reject(e); return; }
      t.oncomplete = () => resolve(out && out.result !== undefined ? out.result : out);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error || new Error("transaction aborted"));
    }));
  }

  /* ---------- YEREL YEDAK AYNASI (localStorage) ----------
     IndexedDB tarayıcı tarafından silinir/bozulursa veri kaybolmasın diye
     her yazışma sonrası tüm tablolar aynalanır; bakir açılışta aynadan
     geri yüklenir. (Aynı cihaz + aynı adres için ekstra güvence.) */
  const MIRROR_KEY = "doksanbes-atlas-mirror";
  let mirrorTimer = null;
  function scheduleMirror() {
    if (mirrorTimer) return;
    mirrorTimer = setTimeout(() => { mirrorTimer = null; writeMirror().catch(() => {}); }, 800);
  }
  async function writeMirror() {
    try { localStorage.setItem(MIRROR_KEY, JSON.stringify(await exportData())); }
    catch (e) { /* kota dolu olabilir — sessizce geç */ }
  }
  function clearMirror() {
    if (mirrorTimer) { clearTimeout(mirrorTimer); mirrorTimer = null; }
    try { localStorage.removeItem(MIRROR_KEY); } catch (e) {}
  }
  function mirrorInfo() {
    try {
      const raw = localStorage.getItem(MIRROR_KEY);
      if (!raw) return null;
      const p = JSON.parse(raw);
      const rows = p.data ? Object.values(p.data).reduce((a, v) => a + (Array.isArray(v) ? v.length : 0), 0) : 0;
      return { at: p.exportedAt || null, rows };
    } catch (e) { return null; }
  }
  async function restoreFromMirror() {
    try {
      const raw = localStorage.getItem(MIRROR_KEY);
      if (!raw) return false;
      const pack = JSON.parse(raw);
      if (!pack || pack.app !== "doksanbes" || !pack.data) return false;
      const rows = Object.values(pack.data).reduce((a, v) => a + (Array.isArray(v) ? v.length : 0), 0);
      if (!rows) return false; /* boş ayna geri yüklenmez */
      await importData(pack, "replace");
      return true;
    } catch (e) { return false; }
  }

  const getAll = store => tx(store, "readonly", s => s.getAll());
  const put = (store, val) => tx(store, "readwrite", s => s.put(val))
    .then(r => { scheduleMirror(); return r; });
  const del = (store, key) => tx(store, "readwrite", s => s.delete(key))
    .then(r => { scheduleMirror(); return r; });
  const clear = store => tx(store, "readwrite", s => s.clear())
    .then(r => { scheduleMirror(); return r; });

  /* ---------- ayarlar ---------- */
  async function getSetting(key, fallback = null) {
    const row = await tx("settings", "readonly", s => s.get(key));
    return row ? row.value : fallback;
  }
  async function setSetting(key, value) {
    return put("settings", { key, value });
  }

  /* =========================================================
     SEED — başlangıç demosu (gerçek kayıtlar)
     ========================================================= */
  function seedData() {
    const T = todayStr();
    const date = off => ymd(addDays(off));

    const matches = [
      { id: "m_fb_bas", home: "Fenerbahçe", away: "Başakşehir", ha: "FB", aa: "İŞ", hc: "#123c8c", ac: "#f58220",
        league: "Trendyol Süper Lig", date: T, time: "20:00", status: "scheduled", publish: "published",
        analysis: "Fenerbahçe evinde yüksek tempolu başlıyor; son 6 iç saha maçının 5'inde 1.5 gol barajı aşıldı. Başakşehir deplasmanda savunma ağırlıklı oynuyor ancak geçişlerde zorlanıyor. Kanat bindirmeleri ve duran toplar ev sahibi lehine baskı kurabilir. KG VAR opsiyonu da değerli görünüyor; ana tahminim 1.5 ÜST.",
        createdAt: Date.now() - 86400000 * 2, updatedAt: Date.now() - 3600000 },
      { id: "m_gs_kon", home: "Galatasaray", away: "Konyaspor", ha: "GS", aa: "KON", hc: "#a90432", ac: "#16a34a",
        league: "Trendyol Süper Lig", date: T, time: "17:00", status: "scheduled", publish: "published",
        analysis: "Galatasaray son 5 maçta sahasında yenilgi görmedi; Konyaspor deplasmanda ortalama 1.4 gol yiyor. Ev sahibinin baskılı başlaması bekleniyor, ilk yarı 0.5 üst güçlü bir seçenek.",
        createdAt: Date.now() - 86400000, updatedAt: Date.now() - 7200000 },
      { id: "m_bjk_ant", home: "Beşiktaş", away: "Antalyaspor", ha: "BJK", aa: "ANT", hc: "#111111", ac: "#dc2626",
        league: "Trendyol Süper Lig", date: date(1), time: "20:00", status: "scheduled", publish: "published",
        analysis: "Beşiktaş iç sahada tempolu; Antalyaspor son deplasmanlarında gol yollarında sessiz. 2.5 üst riskli ama oran değeri yüksek.",
        createdAt: Date.now() - 3600000, updatedAt: Date.now() - 3600000 },
      { id: "m_trab_siv", home: "Trabzonspor", away: "Sivasspor", ha: "TS", aa: "SİV", hc: "#7f1d1d", ac: "#1d4ed8",
        league: "Trendyol Süper Lig", date: date(2), time: "19:30", status: "scheduled", publish: "published",
        analysis: "İki takım da son haftalarda düşük skorlu maçlar çıkarıyor; 2.5 alt tarafı ağır basıyor, ana tahminim KG VAR yok.",
        createdAt: Date.now() - 3600000, updatedAt: Date.now() - 3600000 },
      { id: "m_mci_ar", home: "Manchester City", away: "Arsenal", ha: "MCI", aa: "ARS", hc: "#6cabdd", ac: "#ef0107",
        league: "Premier League", date: date(1), time: "22:00", status: "scheduled", publish: "published",
        analysis: "Sezonun kritik maçlarından biri. İki takım da yüksek presle oynuyor; geçişlerde boşluklar oluşuyor. KG VAR ve 2.5 üst değeri yüksek.",
        createdAt: Date.now() - 7200000, updatedAt: Date.now() - 7200000 },
      { id: "m_rma_atm", home: "Real Madrid", away: "Atlético Madrid", ha: "RMA", aa: "ATM", ac: "#e5e7eb", hc: "#dc2626",
        league: "La Liga", date: date(3), time: "23:00", status: "scheduled", publish: "published",
        analysis: "Madrid derbisi; genelde düşük tempolu ve taktiksel geçiyor. 1.5 üst tarafı güvenli, 2.5 üst riskli.",
        createdAt: Date.now() - 7200000, updatedAt: Date.now() - 7200000 },
      { id: "m_int_juv", home: "Inter", away: "Juventus", ha: "İNT", aa: "JUV", hc: "#1d4ed8", ac: "#111827",
        league: "Serie A", date: date(4), time: "21:45", status: "scheduled", publish: "published",
        analysis: "Inter iç sahada savunma disiplini yüksek; Juventus deplasmanda gol bulmakta zorlanıyor. Düşük skor bekleniyor.",
        createdAt: Date.now() - 7200000, updatedAt: Date.now() - 7200000 },
      { id: "m_bay_bvb", home: "Bayern Münih", away: "Borussia Dortmund", ha: "BAY", aa: "BVB", hc: "#dc2626", ac: "#facc15",
        league: "Bundesliga", date: date(5), time: "20:30", status: "scheduled", publish: "published",
        analysis: "Klasik yüksek skorlu eşleşme. Son 8 karşılaşmanın 7'sinde 2.5 üst tamamlandı.",
        createdAt: Date.now() - 7200000, updatedAt: Date.now() - 7200000 },

      /* --- geçmiş / sonuçlandırılmış maçlar (arşiv + gerçek istatistik) --- */
      { id: "m_done1", home: "Fenerbahçe", away: "Rizespor", ha: "FB", aa: "RİZ", hc: "#123c8c", ac: "#166534",
        league: "Trendyol Süper Lig", date: date(-3), time: "20:00", status: "finished", publish: "published",
        analysis: "Ev sahibi baskılı başladı, maç boyunca topa hakim oldu.",
        createdAt: Date.now() - 86400000 * 5, updatedAt: Date.now() - 86400000 * 3 },
      { id: "m_done2", home: "Galatasaray", away: "Samsunspor", ha: "GS", aa: "SAM", hc: "#a90432", ac: "#dc2626",
        league: "Trendyol Süper Lig", date: date(-4), time: "19:00", status: "finished", publish: "published",
        analysis: "Dengeli bir maç oldu; ikinci yarıda tempo arttı.",
        createdAt: Date.now() - 86400000 * 6, updatedAt: Date.now() - 86400000 * 4 },
      { id: "m_done3", home: "Liverpool", away: "Chelsea", ha: "LIV", aa: "CHE", hc: "#c8102e", ac: "#034694",
        league: "Premier League", date: date(-6), time: "18:30", status: "finished", publish: "published",
        analysis: "İki takım da açık futbol oynadı; bol gollü bir maç bekleniyordu, gerçekleşti.",
        createdAt: Date.now() - 86400000 * 8, updatedAt: Date.now() - 86400000 * 6 },
      { id: "m_done4", home: "Barcelona", away: "Sevilla", ha: "BAR", aa: "SEV", hc: "#a50044", ac: "#d00027",
        league: "La Liga", date: date(-9), time: "22:00", status: "finished", publish: "published",
        analysis: "Barcelona evinde dominant; Sevilla kontratak aradı.",
        createdAt: Date.now() - 86400000 * 11, updatedAt: Date.now() - 86400000 * 9 },
      { id: "m_done5", home: "Beşiktaş", away: "Kasımpaşa", ha: "BJK", aa: "KAS", hc: "#111111", ac: "#1e40af",
        league: "Trendyol Süper Lig", date: date(-12), time: "20:00", status: "finished", publish: "published",
        analysis: "Beşiktaş rahat kazandı; orta saha üstünlüğü barizdi.",
        createdAt: Date.now() - 86400000 * 14, updatedAt: Date.now() - 86400000 * 12 },

      /* --- kazanılan bahisler için tam kazanan maçlar --- */
      { id: "m_w1", home: "Fenerbahçe", away: "Sivasspor", ha: "FB", aa: "SİV", hc: "#123c8c", ac: "#7f1d1d",
        league: "Trendyol Süper Lig", date: date(-15), time: "20:00", status: "finished", publish: "published",
        analysis: "Ev sahibi ilk yarıdan baskıyı kurdu; kanat bindirmeleri sonuç verdi.",
        createdAt: Date.now() - 86400000 * 17, updatedAt: Date.now() - 86400000 * 15 },
      { id: "m_w2", home: "Galatasaray", away: "Başakşehir", ha: "GS", aa: "İŞ", hc: "#a90432", ac: "#f58220",
        league: "Trendyol Süper Lig", date: date(-18), time: "19:00", status: "finished", publish: "published",
        analysis: "Rakip savunma çizgisi düşük oynadı; geçişlerde ilk gol erken geldi.",
        createdAt: Date.now() - 86400000 * 20, updatedAt: Date.now() - 86400000 * 18 },
      { id: "m_w3", home: "Inter", away: "Napoli", ha: "İNT", aa: "NAP", hc: "#1d4ed8", ac: "#12a5e9",
        league: "Serie A", date: date(-22), time: "21:45", status: "finished", publish: "published",
        analysis: "İki savunma takımı; maç düşük skorlu kapandı, 2.5 ALT tuttu.",
        createdAt: Date.now() - 86400000 * 24, updatedAt: Date.now() - 86400000 * 22 },
      { id: "m_w4", home: "Liverpool", away: "Brighton", ha: "LIV", aa: "BHA", hc: "#c8102e", ac: "#0057b8",
        league: "Premier League", date: date(-26), time: "18:30", status: "finished", publish: "published",
        analysis: "Yüksek tempolu maç; iki taraf da gol buldu, üst barajı aşıldı.",
        createdAt: Date.now() - 86400000 * 28, updatedAt: Date.now() - 86400000 * 26 },
      { id: "m_w5", home: "Bayern Münih", away: "RB Leipzig", ha: "BAY", aa: "RBL", hc: "#dc2626", ac: "#dd0741",
        league: "Bundesliga", date: date(-30), time: "20:30", status: "finished", publish: "published",
        analysis: "Bayern evinde erken baskı kurdu; 1.5 üst rahat aşıldı.",
        createdAt: Date.now() - 86400000 * 32, updatedAt: Date.now() - 86400000 * 30 },
      { id: "m_w6", home: "Barcelona", away: "Valencia", ha: "BAR", aa: "VAL", hc: "#a50044", ac: "#f58220",
        league: "La Liga", date: date(-34), time: "22:00", status: "finished", publish: "published",
        analysis: "İlk yarıdan üstünlük kuruldu; tempo hiç düşmedi.",
        createdAt: Date.now() - 86400000 * 36, updatedAt: Date.now() - 86400000 * 34 },

      /* --- kaybedilen bahisler için tam kaybeden maçlar --- */
      { id: "m_l1", home: "Beşiktaş", away: "Trabzonspor", ha: "BJK", aa: "TS", hc: "#111111", ac: "#7f1d1d",
        league: "Trendyol Süper Lig", date: date(-16), time: "20:00", status: "finished", publish: "published",
        analysis: "Beklenen gollü maç gerçekleşmedi; savunmalar öne çıktı.",
        createdAt: Date.now() - 86400000 * 18, updatedAt: Date.now() - 86400000 * 16 },
      { id: "m_l2", home: "Arsenal", away: "Tottenham", ha: "ARS", aa: "TOT", hc: "#ef0107", ac: "#132257",
        league: "Premier League", date: date(-24), time: "17:00", status: "finished", publish: "published",
        analysis: "Ev sahibi favori idi ama deplasman beraberliği kopardı.",
        createdAt: Date.now() - 86400000 * 26, updatedAt: Date.now() - 86400000 * 24 },
      { id: "m_l3", home: "Juventus", away: "Milan", ha: "JUV", aa: "MIL", hc: "#111827", ac: "#fb090b",
        league: "Serie A", date: date(-28), time: "21:45", status: "finished", publish: "published",
        analysis: "Düşük skor beklentisi tutmadı; maç3 golle kapandı.",
        createdAt: Date.now() - 86400000 * 30, updatedAt: Date.now() - 86400000 * 28 },
      { id: "m_l4", home: "Real Madrid", away: "Sevilla", ha: "RMA", aa: "SEV", hc: "#dc2626", ac: "#d00027",
        league: "La Liga", date: date(-38), time: "23:00", status: "finished", publish: "published",
        analysis: "İlk yarı golü gelmedi; beklenen tempo ikinci yarıya kaldı.",
        createdAt: Date.now() - 86400000 * 40, updatedAt: Date.now() - 86400000 * 38 },

      /* --- taslak ve arşiv örnekleri --- */
      { id: "m_draft1", home: "Başakşehir", away: "Kayserispor", ha: "İŞ", aa: "KAY", hc: "#f58220", ac: "#b91c1c",
        league: "Trendyol Süper Lig", date: date(6), time: "16:00", status: "scheduled", publish: "draft",
        analysis: "Taslak: kadro bilgileri bekleniyor.",
        createdAt: Date.now() - 3600000, updatedAt: Date.now() - 3600000 },
      { id: "m_arch1", home: "Ankaragücü", away: "Göztepe", ha: "ANK", aa: "GÖZ", hc: "#1d4ed8", ac: "#f59e0b",
        league: "Trendyol 1. Lig", date: date(-20), time: "18:00", status: "finished", publish: "archived",
        analysis: "Arşiv örneği.",
        createdAt: Date.now() - 86400000 * 22, updatedAt: Date.now() - 86400000 * 20 }
    ];

    /* tahminler: [etiket, oran, güven, sonuç] */
    const P = {
      m_fb_bas: [["1.5 ÜST", 1.28, 79, "pending"], ["KG VAR", 1.65, 71, "pending"], ["2.5 ÜST", 1.90, 64, "pending"], ["İLK YARI 0.5 ÜST", 1.35, 76, "pending"], ["MAÇ SONUCU 1", 1.75, 68, "pending"]],
      m_gs_kon: [["1.5 ÜST", 1.22, 84, "pending"], ["İLK YARI 0.5 ÜST", 1.35, 78, "pending"], ["MAÇ SONUCU 1", 1.55, 74, "pending"]],
      m_bjk_ant: [["2.5 ÜST", 1.85, 62, "pending"], ["KG VAR", 1.60, 70, "pending"]],
      m_trab_siv: [["KG VAR", 1.72, 66, "pending"], ["2.5 ALT", 1.50, 72, "pending"]],
      m_mci_ar: [["KG VAR", 1.55, 77, "pending"], ["2.5 ÜST", 1.72, 73, "pending"], ["MAÇ SONUCU 1", 1.90, 61, "pending"]],
      m_rma_atm: [["1.5 ÜST", 1.30, 80, "pending"], ["KG VAR", 1.70, 65, "pending"]],
      m_int_juv: [["2.5 ALT", 1.48, 74, "pending"], ["1.5 ÜST", 1.36, 71, "pending"]],
      m_bay_bvb: [["2.5 ÜST", 1.42, 82, "pending"], ["KG VAR", 1.40, 79, "pending"], ["MAÇ SONUCU 1", 1.50, 76, "pending"]],

      m_done1: [["1.5 ÜST", 1.25, 81, "won"], ["MAÇ SONUCU 1", 1.45, 77, "won"], ["2.5 ÜST", 1.85, 63, "lost"]],
      m_done2: [["1.5 ÜST", 1.30, 76, "won"], ["KG VAR", 1.70, 66, "lost"], ["İLK YARI 0.5 ÜST", 1.40, 72, "won"]],
      m_done3: [["2.5 ÜST", 1.55, 78, "won"], ["KG VAR", 1.45, 80, "won"], ["3.5 ÜST", 2.30, 55, "lost"]],
      m_done4: [["1.5 ÜST", 1.20, 86, "won"], ["MAÇ SONUCU 1", 1.40, 75, "won"]],
      m_done5: [["1.5 ÜST", 1.28, 79, "won"], ["2.5 ÜST", 1.95, 58, "cancelled"]],
      m_arch1: [["1.5 ÜST", 1.35, 70, "won"]],

      /* tam kazanan maçlar (bahis kazanır) */
      m_w1: [["1.5 ÜST", 1.30, 80, "won"], ["KG VAR", 1.60, 72, "won"]],
      m_w2: [["MAÇ SONUCU 1", 1.40, 77, "won"], ["1.5 ÜST", 1.25, 84, "won"]],
      m_w3: [["2.5 ALT", 1.55, 74, "won"]],
      m_w4: [["2.5 ÜST", 1.50, 76, "won"], ["KG VAR", 1.45, 79, "won"]],
      m_w5: [["1.5 ÜST", 1.22, 85, "won"]],
      m_w6: [["MAÇ SONUCU 1", 1.35, 78, "won"], ["İLK YARI 0.5 ÜST", 1.40, 75, "won"]],
      /* tam kaybeden maçlar (bahis kaybeder) */
      m_l1: [["2.5 ÜST", 1.80, 62, "lost"], ["KG VAR", 1.65, 68, "lost"]],
      m_l2: [["MAÇ SONUCU 1", 1.70, 65, "lost"]],
      m_l3: [["2.5 ALT", 1.50, 70, "lost"]],
      m_l4: [["İLK YARI 0.5 ÜST", 1.35, 74, "lost"], ["KG VAR", 1.75, 63, "lost"]]
    };

    /* sonuçlanma zamanı = maçın oynandığı gün (grafikler gün gün dağılsın) */
    const mdate = {};
    matches.forEach(m => (mdate[m.id] = m.date));
    const settleOf = mid => (mdate[mid] ? new Date(mdate[mid] + "T22:30:00").getTime() : Date.now() - 86400000 * 2);

    const preds = [];
    for (const mid in P) {
      P[mid].forEach((p, i) => {
        preds.push({
          id: mid + "_p" + i,
          matchId: mid,
          label: p[0],
          odds: p[1],
          confidence: p[2],
          result: p[3],
          settledAt: p[3] !== "pending" ? settleOf(mid) : null
        });
      });
    }

    const favorites = [
      { matchId: "m_fb_bas", addedAt: Date.now() - 3600000 },
      { matchId: "m_mci_ar", addedAt: Date.now() - 7200000 }
    ];

    const notifications = [
      { id: "n1", type: "newMatch", title: "Yeni maç yayınlandı", body: "Fenerbahçe – Başakşehir tahminleri yayında.", matchId: "m_fb_bas", at: Date.now() - 86400000, read: false },
      { id: "n2", type: "result", title: "Tahmin sonucu güncellendi", body: "Galatasaray – Samsunspor: 1.5 ÜST kazandı ✓", matchId: "m_done2", at: Date.now() - 86400000 * 3, read: true }
    ];

    const settings = [
      { key: "seeded", value: true },
      { key: "balance", value: 5000 },
      { key: "notifPrefs", value: { newMatch: true, kickoff: true, result: true, announce: true } },
      { key: "lastTab", value: "dashboard" }
    ];

    const D = d => Date.now() - d * 86400000;
    const bets = [
      { id: "b_w1", type: "single", matchId: "m_w1", match: "Fenerbahçe – Sivasspor", stake: 200, odds: 1.30, note: "Ev sahibi formda, net değer bahsi", tag: "değer", createdAt: D(15) },
      { id: "b_l1", type: "single", matchId: "m_l1", match: "Beşiktaş – Trabzonspor", stake: 150, odds: 1.80, note: "Yüksek oran denemesi tutmadı", tag: "riskli", createdAt: D(16) },
      { id: "b_w2", type: "single", matchId: "m_w2", match: "Galatasaray – Başakşehir", stake: 300, odds: 1.40, tag: "değer", createdAt: D(18) },
      { id: "b_c1", type: "combo", legs: [
          { matchId: "m_w1", match: "Fenerbahçe – Sivasspor", label: "1.5 ÜST", odds: 1.30 },
          { matchId: "m_w2", match: "Galatasaray – Başakşehir", label: "MAÇ SONUCU 1", odds: 1.40 },
          { matchId: "m_w4", match: "Liverpool – Brighton", label: "2.5 ÜST", odds: 1.50 } ],
        stake: 100, odds: 2.73, note: "Hafta sonu3'lü kombine", tag: "kombine", createdAt: D(14) },
      { id: "b_m1", type: "single", matchId: "m_done1", match: "Fenerbahçe – Rizespor", stake: 250, odds: 1.85, note: "Maç karışık kapandı", tag: "riskli", createdAt: D(4) },
      { id: "b_w3", type: "single", matchId: "m_w3", match: "Inter – Napoli", stake: 200, odds: 1.55, tag: "değer", createdAt: D(22) },
      { id: "b_l2", type: "single", matchId: "m_l2", match: "Arsenal – Tottenham", stake: 100, odds: 1.70, createdAt: D(24) },
      { id: "b_w4", type: "single", matchId: "m_w4", match: "Liverpool – Brighton", stake: 350, odds: 1.50, note: "Seri devam ettiren bahis", tag: "kupon", createdAt: D(26) },
      { id: "b_l3", type: "single", matchId: "m_l3", match: "Juventus – Milan", stake: 200, odds: 1.50, note: "Düşük skor yanılgısı", tag: "riskli", createdAt: D(28) },
      { id: "b_w5", type: "single", matchId: "m_w5", match: "Bayern Münih – RB Leipzig", stake: 250, odds: 1.22, tag: "değer", createdAt: D(30) },
      { id: "b_l4", type: "single", matchId: "m_l4", match: "Real Madrid – Sevilla", stake: 150, odds: 1.35, createdAt: D(38) },
      { id: "b_w6", type: "single", matchId: "m_w6", match: "Barcelona – Valencia", stake: 400, odds: 1.35, note: "Dönemin en yüksek kazancı", tag: "kupon", createdAt: D(34) },
      { id: "b_m2", type: "single", matchId: "m_done3", match: "Liverpool – Chelsea", stake: 180, odds: 1.55, createdAt: D(7) },
      { id: "b_m3", type: "single", matchId: "m_done2", match: "Galatasaray – Samsunspor", stake: 120, odds: 1.30, createdAt: D(5) },
      { id: "b_cl", type: "combo", legs: [
          { matchId: "m_l1", match: "Beşiktaş – Trabzonspor", label: "2.5 ÜST", odds: 1.80 },
          { matchId: "m_w1", match: "Fenerbahçe – Sivasspor", label: "1.5 ÜST", odds: 1.30 } ],
        stake: 80, odds: 2.34, note: "İlk ayak tutmadı", tag: "kombine", createdAt: D(15) },
      { id: "b_p1", type: "single", matchId: "m_fb_bas", match: "Fenerbahçe – Başakşehir", stake: 200, odds: 1.28, note: "Bugün oynanacak", tag: "değer", createdAt: D(1) },
      { id: "b_p2", type: "single", matchId: "m_mci_ar", match: "Manchester City – Arsenal", stake: 150, odds: 1.72, createdAt: Date.now() - 6 * 3600000 },
      { id: "b_p3", type: "combo", legs: [
          { matchId: "m_fb_bas", match: "Fenerbahçe – Başakşehir", label: "1.5 ÜST", odds: 1.28 },
          { matchId: "m_bay_bvb", match: "Bayern Münih – Borussia Dortmund", label: "2.5 ÜST", odds: 1.42 } ],
        stake: 100, odds: 1.82, tag: "kombine", createdAt: D(2) }
    ];

    const history = [
      { id: "rh1", matchId: "m_w1", predictionId: "m_w1_p0", label: "1.5 ÜST", prev: "pending", next: "won", at: D(15), by: "admin" },
      { id: "rh2", matchId: "m_l1", predictionId: "m_l1_p0", label: "2.5 ÜST", prev: "pending", next: "lost", at: D(16), by: "admin" },
      { id: "rh3", matchId: "m_done1", predictionId: "m_done1_p2", label: "2.5 ÜST", prev: "pending", next: "lost", at: D(3), by: "admin" },
      { id: "rh4", matchId: "m_w4", predictionId: "m_w4_p0", label: "2.5 ÜST", prev: "pending", next: "won", at: D(26), by: "admin" },
      { id: "rh5", matchId: "m_done3", predictionId: "m_done3_p2", label: "3.5 ÜST", prev: "pending", next: "lost", at: D(6), by: "admin" }
    ];

    const evSteps = [
      ["m_w1", "Fenerbahçe – Sivasspor", "1.5 ÜST", 1.30, "won"],
      ["m_w2", "Galatasaray – Başakşehir", "MAÇ SONUCU 1", 1.40, "won"],
      ["m_done1", "Fenerbahçe – Rizespor", "1.5 ÜST", 1.25, "won"],
      ["m_bjk_ant", "Beşiktaş – Antalyaspor", "2.5 ÜST", 1.85, "pending"],
      ["m_trab_siv", "Trabzonspor – Sivasspor", "KG VAR", 1.72, "pending"],
      ["m_mci_ar", "Manchester City – Arsenal", "KG VAR", 1.55, "pending"],
      ["m_rma_atm", "Real Madrid – Atlético Madrid", "1.5 ÜST", 1.30, "pending"],
      ["m_int_juv", "Inter – Juventus", "2.5 ALT", 1.48, "pending"],
      ["m_bay_bvb", "Bayern Münih – Borussia Dortmund", "2.5 ÜST", 1.42, "pending"],
      ["m_gs_kon", "Galatasaray – Konyaspor", "1.5 ÜST", 1.22, "pending"]
    ];
    const events = [{
      id: "ev_atlas1", title: "Atlas Kupası", desc: "10 adımlık seri —1.20'den başla, zinciri kırma!",
      startOdds: 1.20, entryFee: 100, totalWinnings: 2500, stepCount: 10,
      status: "live", createdAt: D(6), updatedAt: Date.now() - 3600000,
      steps: evSteps.map((s, i) => ({ n: i + 1, matchId: s[0], match: s[1], pred: s[2], odds: s[3], result: s[4] }))
    }];

    return { matches, preds, favorites, notifications, settings, bets, history, events };
  }

  async function ensureSeed() {
    const seeded = await getSetting("seeded", false);
    if (!seeded) {
      /* Bakir veritabanı: önce yerel aynadan kurtar, yoksa demo yükle */
      if (await restoreFromMirror()) return;
      await insertSeed(seedData());
      return;
    }
    /* Kayıtlı veri var ama ayna yoksa (ilk açılış) temel ayna oluştur */
    if (!mirrorInfo()) scheduleMirror();
  }

  async function insertSeed(data) {
    await open();
    const db = _db;
    const tables = ["matches", "predictions", "favorites", "notifications", "settings",
      "bets", "result_history", "events"];
    await new Promise((res, rej) => {
      const t = db.transaction(tables, "readwrite");
      const st = n => t.objectStore(n);
      data.matches.forEach(m => st("matches").put(m));
      data.preds.forEach(p => st("predictions").put(p));
      data.favorites.forEach(f => st("favorites").put(f));
      data.notifications.forEach(n => st("notifications").put(n));
      data.settings.forEach(s => st("settings").put(s));
      (data.bets || []).forEach(b => st("bets").put(b));
      (data.history || []).forEach(h => st("result_history").put(h));
      (data.events || []).forEach(e => st("events").put(e));
      t.oncomplete = res; t.onerror = () => rej(t.error);
    });
    scheduleMirror();
  }

  /* Demo verilerini yeniden yükle — sabit ID'lerle put ettiği için
     tekrar çalıştırılabilir; kullanıcının kendi maçları silinmez. */
  async function reseed() {
    await insertSeed(seedData());
    await log("match", "Örnek (demo) veriler yeniden yüklendi");
  }

  /* =========================================================
     OKUMA
     ========================================================= */
  async function getMatches() { return (await getAll("matches")).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)); }
  async function getPredictions(matchId) {
    const all = await getAll("predictions");
    return all.filter(p => p.matchId === matchId).sort((a, b) => b.odds - a.odds);
  }
  async function getAllPredictions() { return getAll("predictions"); }
  async function getFavorites() { return getAll("favorites"); }
  async function getNotifications() { return (await getAll("notifications")).sort((a, b) => b.at - a.at); }
  async function getHistory() { return (await getAll("result_history")).sort((a, b) => b.at - a.at); }

  /* =========================================================
     YAZMA — admin işlemleri
     ========================================================= */
  async function saveMatch(m) {
    const editing = !!m._editing;
    delete m._editing;
    m.updatedAt = Date.now();
    if (!m.createdAt) m.createdAt = Date.now();
    await put("matches", m);
    await log("match", (editing ? "Maç düzenlendi: " : "Maç kaydedildi: ") + m.home + " – " + m.away);
    return m;
  }

  async function deleteMatch(id) {
    const preds = (await getAllPredictions()).filter(p => p.matchId === id);
    const hist = (await getAll("result_history")).filter(h => h.matchId === id);
    await open();
    const db = _db;
    await new Promise((res, rej) => {
      const t = db.transaction(["matches", "predictions", "favorites", "result_history"], "readwrite");
      const st = n => t.objectStore(n); // bağımsız çağrılırsa this kopar → Illegal invocation
      st("matches").delete(id);
      preds.forEach(p => st("predictions").delete(p.id));
      st("favorites").delete(id); // favorites keyPath = matchId
      hist.forEach(h => st("result_history").delete(h.id));
      t.oncomplete = res; t.onerror = () => rej(t.error);
    });
    await log("match", "Maç silindi: " + id);
  }

  async function setPublish(id, publish) {
    const m = (await getMatches()).find(x => x.id === id);
    if (!m) return;
    const wasPublished = m.publish === "published";
    m.publish = publish;
    m.updatedAt = Date.now();
    await put("matches", m);
    await log("publish", "Yayın durumu: " + id + " → " + publish);
    if (publish === "published" && !wasPublished) {
      await notify("newMatch", "Yeni maç yayınlandı", m.home + " – " + m.away + " tahminleri yayında.", m.id);
    }
    return m;
  }

  /* Tahminleri eşitle: aynı etiket korunur (sonuç ve geçmiş saklanır),
     yeni etiketler eklenir, kaldırılanlar silinir. */
  async function savePredictionsFor(matchId, list, oldPreds) {
    const olds = oldPreds || (await getAllPredictions()).filter(p => p.matchId === matchId);
    const keep = new Set();
    const out = [];
    for (const np of list) {
      const same = olds.find(o => o.label === np.label);
      if (same) {
        keep.add(same.id);
        out.push({ ...same, odds: np.odds, confidence: np.confidence });
      } else {
        const id = uid("p");
        keep.add(id);
        out.push({ id, matchId, label: np.label, odds: np.odds, confidence: np.confidence, result: "pending", settledAt: null });
      }
    }
    const remove = olds.filter(o => !keep.has(o.id));
    await open();
    const db = _db;
    await new Promise((res, rej) => {
      const t = db.transaction("predictions", "readwrite");
      const s = t.objectStore("predictions");
      out.forEach(p => s.put({ ...p, matchId }));
      remove.forEach(o => s.delete(o.id));
      t.oncomplete = res; t.onerror = () => rej(t.error);
    });
    return out;
  }

  async function setResult(predId, result) {
    const p = (await getAllPredictions()).find(x => x.id === predId);
    if (!p || p.result === result) return p;
    const prev = p.result;
    p.result = result;
    p.settledAt = result === "pending" ? null : Date.now();
    await put("predictions", p);

    /* sonuç geçmişi (önceki değer korunur) */
    await put("result_history", {
      id: uid("rh"),
      matchId: p.matchId,
      predictionId: p.id,
      label: p.label,
      prev, next: result,
      at: Date.now(), by: "admin"
    });
    await log("settle", p.label + ": " + prev + " → " + result);

    /* favori maç ise kullanıcıya bildir */
    const fav = (await getFavorites()).find(f => f.matchId === p.matchId);
    if (fav && result !== "pending") {
      const m = (await getMatches()).find(x => x.id === p.matchId);
      const txt = result === "won" ? "kazandı ✓" : result === "lost" ? "kaybetti ✗" : "iptal edildi";
      await notify("result", "Favori tahminin sonuçlandı",
        (m ? m.home + " – " + m.away + ": " : "") + p.label + " " + txt, p.matchId);
    }
    return p;
  }

  async function log(action, detail) {
    return put("admin_logs", { id: uid("log"), action, detail, at: Date.now() });
  }

  async function notify(type, title, body, matchId = null) {
    const prefs = await getSetting("notifPrefs", { newMatch: true, kickoff: true, result: true, announce: true });
    const allowed = { newMatch: "newMatch", result: "result", announce: "announce", kickoff: "kickoff" }[type];
    if (allowed && prefs[allowed] === false) return;
    const n = { id: uid("n"), type, title, body, matchId, at: Date.now(), read: false };
    await put("notifications", n);
    /* tarayıcı bildirim izni varsa (PWA) kısa bir bildirim göster */
    try {
      if ("Notification" in window && Notification.permission === "granted") {
        new Notification(title, { body, icon: "logo.png", tag: type + (matchId || "") });
      }
    } catch (e) { /* yoksay */ }
    return n;
  }

  /* ---------- favoriler ---------- */
  async function toggleFavorite(matchId) {
    const f = (await getFavorites()).find(x => x.matchId === matchId);
    if (f) { await del("favorites", matchId); return false; }
    await put("favorites", { matchId, addedAt: Date.now() });
    return true;
  }
  async function isFavorite(matchId) {
    return !!(await tx("favorites", "readonly", s => s.get(matchId)));
  }
  async function removeFavorite(matchId) { await del("favorites", matchId); }

  /* ---------- bildirim ---------- */
  async function markAllRead() {
    const all = await getNotifications();
    await open();
    const db = _db;
    await new Promise((res, rej) => {
      const t = db.transaction("notifications", "readwrite");
      const s = t.objectStore("notifications");
      all.forEach(n => { n.read = true; s.put(n); });
      t.oncomplete = res; t.onerror = () => rej(t.error);
    });
  }
  async function markRead(id) {
    const n = await tx("notifications", "readonly", s => s.get(id));
    if (!n || n.read) return;
    n.read = true;
    await put("notifications", n);
  }
  async function clearNotifications() { await clear("notifications"); }
  async function deleteNotification(id) { await del("notifications", id); }

  /* =========================================================
     İSTATİSTİK — yalnızca gerçek kayıtlardan
     Başarı = kazanan / (kazanan + kaybeden)  [iptal ve bekleme hariç]
     ========================================================= */
  async function stats() {
    const preds = await getAllPredictions();
    const matches = await getMatches();

    let won = 0, lost = 0, cancelled = 0, pending = 0;
    preds.forEach(p => {
      if (p.result === "won") won++;
      else if (p.result === "lost") lost++;
      else if (p.result === "cancelled") cancelled++;
      else pending++;
    });
    const decided = won + lost;
    const rate = decided ? Math.round((won / decided) * 100) : 0;

    const settledIn = (from, to) => {
      const list = preds.filter(p => p.settledAt && p.result !== "pending" && p.result !== "cancelled"
        && p.settledAt >= from && p.settledAt <= to);
      const w = list.filter(p => p.result === "won").length;
      const l = list.filter(p => p.result === "lost").length;
      const d = w + l;
      return { won: w, lost: l, total: list.length, rate: d ? Math.round((w / d) * 100) : 0 };
    };

    const startOfToday = new Date(); startOfToday.setHours(0, 0, 0, 0);
    const now = Date.now();
    const day = settledIn(startOfToday.getTime(), now);
    const week = settledIn(now - 7 * 86400000, now);
    const month = settledIn(now - 30 * 86400000, now);

    /* son 14 günün gün gün dökümü */
    const daily = [];
    for (let i = 13; i >= 0; i--) {
      const d0 = new Date(); d0.setHours(0, 0, 0, 0); d0.setDate(d0.getDate() - i);
      const d1 = new Date(d0); d1.setDate(d1.getDate() + 1);
      const s = settledIn(d0.getTime(), d1.getTime() - 1);
      daily.push({ date: ymd(d0), ...s });
    }

    return {
      totalMatches: matches.length,
      published: matches.filter(m => m.publish === "published").length,
      totalPreds: preds.length,
      won, lost, cancelled, pending, decided, rate,
      day, week, month, daily
    };
  }

  /* ---------- maçın genel sonucu (kart rozeti) ---------- */
  function matchOutcome(preds) {
    const settled = preds.filter(p => p.result === "won" || p.result === "lost");
    if (!settled.length) return null;
    const w = settled.filter(p => p.result === "won").length;
    if (w === settled.length) return "won";
    if (w === 0) return "lost";
    return "mixed";
  }

  /* =========================================================
     ETKİNLİKLER — adım adım tahmin yarışmaları
     durum: open (katılım açık) · live (devam ediyor) ·
            failed (yanlış tahmin → bitti) · completed (tamamlandı) ·
            closed (admin kapattı)
     ========================================================= */
  function computeEventStatus(ev) {
    if (ev.status === "closed") return "closed";
    const steps = ev.steps || [];
    if (steps.some(s => s.result === "lost")) return "failed";
    if (steps.length && steps.every(s => s.result === "won")) return "completed";
    if (steps.some(s => s.result === "won")) return "live";
    return "open";
  }

  function eventProgress(ev) {
    const steps = ev.steps || [];
    const won = steps.filter(s => s.result === "won").length;
    const done = steps.filter(s => s.result === "won" || s.result === "lost").length;
    const firstOpen = steps.findIndex(s => s.result === "pending");
    return {
      total: steps.length,
      won, done,
      current: firstOpen === -1 ? steps.length : firstOpen + 1
    };
  }

  async function getEvents() {
    const list = await getAll("events");
    return list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }
  async function getJoins() { return getAll("event_joins"); }

  async function saveEvent(ev) {
    const editing = !!ev._editing;
    delete ev._editing;
    ev.updatedAt = Date.now();
    if (!ev.createdAt) ev.createdAt = Date.now();
    ev.steps = ev.steps || [];
    ev.steps.forEach((s, i) => {
      s.n = i + 1;
      if (!s.result) s.result = "pending";
      if (s.odds == null) s.odds = ev.startOdds || 1.2;
    });
    /* giriş ücreti + toplam kazanç (yalnızca gösterim; para tahsil edilmez) */
    ev.entryFee = Math.max(0, Math.round((parseFloat(ev.entryFee) || 0) * 100) / 100);
    ev.totalWinnings = Math.max(0, Math.round((parseFloat(ev.totalWinnings) || 0) * 100) / 100);
    ev.status = computeEventStatus(ev);
    await put("events", ev);
    await log("event", (editing ? "Etkinlik güncellendi: " : "Etkinlik oluşturuldu: ") + ev.title);
    return ev;
  }

  async function deleteEvent(id) {
    await open();
    const db = _db;
    await new Promise((res, rej) => {
      const t = db.transaction(["events", "event_joins"], "readwrite");
      t.objectStore("events").delete(id);
      t.objectStore("event_joins").delete(id);
      t.oncomplete = res; t.onerror = () => rej(t.error);
    });
    await log("event", "Etkinlik silindi: " + id);
  }

  async function setEventOpen(id, isOpen) {
    const ev = (await getEvents()).find(e => e.id === id);
    if (!ev) return null;
    if (isOpen) { delete ev.status; ev.status = computeEventStatus(ev); }
    else ev.status = "closed";
    ev.updatedAt = Date.now();
    await put("events", ev);
    await log("event", "Etkinlik " + (isOpen ? "yeniden açıldı: " : "kapatıldı: ") + ev.title);
    return ev;
  }

  async function settleEventStep(id, idx, result) {
    const ev = (await getEvents()).find(e => e.id === id);
    if (!ev || !ev.steps[idx]) return null;
    const st = ev.steps[idx];
    const old = st.result;
    st.result = result;
    ev.status = computeEventStatus(ev);
    ev.updatedAt = Date.now();
    await put("events", ev);
    await log("event", "Etkinlik · " + ev.title + " · adım " + (idx + 1) + ": " + old + " → " + result);
    return ev;
  }

  /* admin adım adım ilerledikçe güncel toplam kazancı yazar (hızlı alan) */
  async function setEventWinnings(id, value) {
    const ev = (await getEvents()).find(e => e.id === id);
    if (!ev) return null;
    ev.totalWinnings = Math.max(0, Math.round((parseFloat(value) || 0) * 100) / 100);
    ev.updatedAt = Date.now();
    await put("events", ev);
    await log("event", "Toplam kazanç güncellendi · " + ev.title + ": ₺" + ev.totalWinnings.toLocaleString("tr-TR"));
    return ev;
  }

  async function joinEvent(id) { await put("event_joins", { eventId: id, at: Date.now() }); }
  async function leaveEvent(id) { await del("event_joins", id); }

  /* =========================================================
     CÜZDAN — bakiye (elle ayarlanır) + maç bazlı bahisler
     ========================================================= */
  async function getBalance() {
    const v = await getSetting("balance", 0);
    return typeof v === "number" ? v : 0;
  }

  /* delta > 0 artırır, < 0 azaltır — bakiye asla sıfırın altına inmez */
  async function adjustBalance(delta, note = "") {
    const cur = await getBalance();
    const next = Math.max(0, Math.round((cur + delta) * 100) / 100);
    await setSetting("balance", next);
    const sign = delta >= 0 ? "+" : "−";
    await log("wallet", "Bakiye " + sign + "₺" + Math.abs(delta).toLocaleString("tr-TR") +
      " → ₺" + next.toLocaleString("tr-TR") + (note ? " · " + note : ""));
    return next;
  }

  async function getBets() { return getAll("bets"); }

  async function saveBet(bet) {
    const editing = !!bet._editing;
    delete bet._editing;
    bet.updatedAt = Date.now();
    if (!bet.createdAt) bet.createdAt = Date.now();
    bet.stake = Math.round((parseFloat(bet.stake) || 0) * 100) / 100;
    bet.odds = Math.round((parseFloat(bet.odds) || 1) * 100) / 100;
    await put("bets", bet);
    await log("bet", (editing ? "Bahis güncellendi: " : "Bahis eklendi: ") +
      (bet.match || bet.matchId || ((bet.legs || []).length + " maçlı kombine")) +
      " · ₺" + bet.stake + " @" + bet.odds);
    return bet;
  }

  async function deleteBet(id) {
    const b = (await getBets()).find(x => x.id === id);
    await del("bets", id);
    const label = b
      ? (b.match || b.matchId || ((b.legs || []).length + " maçlı kombine"))
      : id;
    await log("bet", "Bahis silindi: " + label);
  }

  /* bahis sonucu — maç tahminlerinden TÜRETTİRİLİR (kod uydurmaz):
     won → +stake*(odds-1) · lost → -stake · mixed/iptal/bekliyor → 0 */
  function betOutcome(bet, preds) {
    if (!preds || !preds.length) return { key: "nomatch", label: "MAÇ YOK", pnl: 0 };
    const oc = matchOutcome(preds);
    if (oc === "won") return { key: "won", label: "KAZANDI", pnl: Math.round(bet.stake * (bet.odds - 1) * 100) / 100 };
    if (oc === "lost") return { key: "lost", label: "KAYBETTİ", pnl: -bet.stake };
    if (oc === "mixed") return { key: "mixed", label: "KISMİ", pnl: 0 };
    const settled = preds.some(p => p.result === "won" || p.result === "lost");
    if (!settled && preds.length && preds.every(p => p.result === "cancelled"))
      return { key: "cancelled", label: "İPTAL", pnl: 0 };
    return { key: "pending", label: "BEKLİYOR", pnl: 0 };
  }

  /* ---------- kombine (çoklu maç) bahisleri ---------- */
  function comboOdds(legs) {
    return Math.round((legs || []).reduce((a, l) => a * (l.odds || 1), 1) * 100) / 100;
  }
  /* map: matchId → preds[] ; her ayak maçının tüm tahminlerine bakılır */
  function comboOutcome(bet, map) {
    const legs = bet.legs || [];
    if (!legs.length) return { key: "pending", label: "BEKLİYOR", pnl: 0 };
    const lists = legs.map(l => (map && map[l.matchId]) || []);
    if (lists.some(l => !l.length)) return { key: "pending", label: "BEKLİYOR", pnl: 0 };
    if (lists.every(l => l.every(p => p.result === "cancelled")))
      return { key: "cancelled", label: "İPTAL", pnl: 0 };
    const outs = lists.map(l => matchOutcome(l));
    if (outs.includes("lost")) return { key: "lost", label: "KAYBETTİ", pnl: -bet.stake };
    if (outs.includes("mixed")) return { key: "mixed", label: "KISMİ", pnl: 0 };
    if (outs.some(o => !o)) return { key: "pending", label: "BEKLİYOR", pnl: 0 };
    if (outs.every(o => o === "won"))
      return { key: "won", label: "KAZANDI", pnl: Math.round(bet.stake * ((bet.odds || comboOdds(legs)) - 1) * 100) / 100 };
    return { key: "pending", label: "BEKLİYOR", pnl: 0 };
  }

  /* =========================================================
     YEDEKLEME — tüm tabloların JSON dışa/içe aktarımı
     ========================================================= */
  const TABLES = ["matches", "predictions", "favorites", "notifications",
    "result_history", "admin_logs", "settings", "events", "event_joins", "bets"];

  async function exportData() {
    const data = {};
    for (const t of TABLES) data[t] = await getAll(t);
    return { app: "doksanbes", edition: "atlas", schema: 3, exportedAt: new Date().toISOString(), data };
  }

  /* mode: "replace" → önce her şeyi siler, yedeği yazar (klasik geri yükleme) */
  async function importData(pack, mode = "replace") {
    if (!pack || pack.app !== "doksanbes" || !pack.data || typeof pack.data !== "object")
      throw new Error("Bu dosya bir DOKSANBES yedeği değil");
    if (mode === "replace") for (const t of TABLES) await clear(t);
    const counts = {};
    for (const t of TABLES) {
      const rows = Array.isArray(pack.data[t]) ? pack.data[t] : [];
      let n = 0;
      for (const row of rows) {
        if (!row || typeof row !== "object") continue;
        /* keyPath'e uygun anahtar zorunlu */
        if (row.id == null && row.key == null && row.matchId == null && row.eventId == null) continue;
        await put(t, row); n++;
      }
      counts[t] = n;
    }
    /* yedekte "seeded" yoksa demo verisi yanlışlıkla eklenmesin */
    if ((await getSetting("seeded", null)) == null) await setSetting("seeded", true);
    await log("backup", "Yedek geri yüklendi · " + Object.values(counts).reduce((a, b) => a + b, 0) + " kayıt");
    return counts;
  }

  /* ---------- işlem kayıtları (en yeni üstte) ---------- */
  async function getLogs() {
    const list = await getAll("admin_logs");
    return list.sort((a, b) => (b.at || 0) - (a.at || 0));
  }

  /* ---------- tüm verileri sil (yedekleme önlemiyle) ---------- */
  async function wipeAll() {
    await open();
    const db = _db;
    await new Promise((res, rej) => {
      const t = db.transaction(TABLES, "readwrite");
      TABLES.forEach(n => t.objectStore(n).clear());
      t.oncomplete = res; t.onerror = () => rej(t.error);
    });
    await setSetting("seeded", true);
    await log("backup", "Tüm veriler silindi");
    clearMirror(); /* silme işlemi aynada yaşamasın */
  }

  return {
    open, ensureSeed, reseed,
    exportData, importData, getLogs, wipeAll, mirrorInfo,
    getMatches, getPredictions, getAllPredictions, getFavorites, getNotifications, getHistory,
    saveMatch, deleteMatch, setPublish, setResult, savePredictionsFor,
    getEvents, getJoins, saveEvent, deleteEvent, setEventOpen, settleEventStep,
    joinEvent, leaveEvent, computeEventStatus, eventProgress,
    getBalance, adjustBalance, getBets, saveBet, deleteBet, betOutcome,
    comboOutcome, comboOdds,
    setEventWinnings,
    toggleFavorite, isFavorite, removeFavorite,
    markAllRead, markRead, clearNotifications, deleteNotification,
    notify, log, getSetting, setSetting,
    stats, matchOutcome,
    ymd, todayStr, tomorrowStr, addDays, uid
  };
})();

/* Uygulama diğer sekmelerde değiştiğinde haber almak için BroadcastChannel */
const Bus = (() => {
  try {
    const ch = new BroadcastChannel("doksanbes");
    return {
      post: m => ch.postMessage(m),
      on: fn => { ch.onmessage = e => fn(e.data); }
    };
  } catch (e) {
    return { post: () => {}, on: () => {} };
  }
})();
