/* Titan Core APK - www/app.js (index.html ile uyumlu tam surum) */
(function () {
  "use strict";
  function showFatal(msg) {
    try {
      let b = document.getElementById("ttFatal");
      if (!b) {
        b = document.createElement("div");
        b.id = "ttFatal";
        b.style.cssText = "position:fixed;left:8px;right:8px;top:8px;z-index:2147483647;background:#7f1d1d;color:#fff;border:1px solid #fecaca;border-radius:10px;padding:8px 10px;font:12px/1.4 monospace;word-break:break-word;";
        (document.body || document.documentElement).appendChild(b);
      }
      b.textContent = "HATA: " + msg;
    } catch (_) {}
  }
  window.addEventListener("error", function (e) {
    showFatal((e && e.message ? e.message : "bilinmeyen") + (e && e.lineno ? " (satır " + e.lineno + ")" : ""));
  });
  window.addEventListener("unhandledrejection", function (e) {
    try { console.error("Promise hatasi", e && e.reason); } catch (_) {}
  });
})();

(function () {
  "use strict";
  if (window.__titanCoreLoaded) { return; }
  window.__titanCoreLoaded = true;

  const API_BASE_DEFAULT = "http://93.177.102.148:5000";
  const API_KEY_DEFAULT = "titan1234";
  const PREFIX = "Tabii ki haşmetlim.";

  function lsGet(k, d) {
    try { const v = localStorage.getItem(k); return (v === null || v === "") ? d : v; } catch (_) { return d; }
  }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (_) {} }
  function $(id) { return document.getElementById(id); }

  const state = {
    apiBase: lsGet("titan_api_base", API_BASE_DEFAULT),
    apiKey: lsGet("titan_api_key", API_KEY_DEFAULT),
    demo: lsGet("titan_demo", "0") === "1",
    orders: [],
    summary: {},
    category: "all",
    qmode: "pending",
    loggedKeys: false,
    lastReply: "",
    selectedOrder: null,
    loading: false,
    connected: null,
    lastUpdate: null,
    confirmAll: false,
    logs: [],
    briefText: ""
  };

  const CATS = [
    ["all", "Tümü"],
    ["teslim_edildi", "Teslim Edildi"],
    ["kargoda", "Kargoda"],
    ["sorunlu", "Sorunlu"],
    ["koy", "Köy Dağıtımına Tabi"],
    ["bekleniyor", "Bekleniyor"],
    ["hazirlaniyor", "Hazırlanıyor"],
    ["iade", "İade"],
    ["iade_risk", "İade Riski"]
  ];
  const QUEUE_MAP = {
    all: "all",
    yola_cikan: "kargoda",
    sorunlu: "sorunlu",
    koy: "koy",
    iade_riski: "iade_risk",
    teslim: "teslim_edildi",
    iade: "iade"
  };
  const PERSONAS = {
    nova: { rate: 1.02, pitch: 1.05 },
    atlas: { rate: 0.9, pitch: 0.8 },
    aura: { rate: 1.15, pitch: 1.2 },
    jarvis: { rate: 0.95, pitch: 0.9 }
  };

  const DEMO_ORDERS = [
    { siparis_no: "1001", musteri: "Ahmet Yılmaz", telefon: "05321112233", kp: "KP10000001", durum: "Kargoya verildi", tarih: "2026-12-10" },
    { siparis_no: "1002", musteri: "Ayşe Demir", telefon: "05334445566", kp: "KP10000002", durum: "Teslim edildi", tarih: "2026-12-09" },
    { siparis_no: "1003", musteri: "Mehmet Kaya", telefon: "05357778899", kp: "KP10000003", durum: "Şubede bekliyor", tarih: "2026-12-08" },
    { siparis_no: "1004", musteri: "Fatma Çelik", telefon: "05361239876", kp: "KP10000004", durum: "Hazırlanıyor", tarih: "2026-12-11" },
    { siparis_no: "1005", musteri: "Ali Şahin", telefon: "05421234567", kp: "KP10000005", durum: "Köy dağıtımında", tarih: "2026-12-07" },
    { siparis_no: "1006", musteri: "Zeynep Arslan", telefon: "05439876543", kp: "KP10000006", durum: "Bekleniyor", tarih: "2026-12-11" }
  ];

  /* ---------- Yardimcilar ---------- */
  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function norm(s) {
    return String(s || "").replace(/İ/g, "i").replace(/I/g, "ı").toLowerCase()
      .replace(/[^a-zçğıöşüâîû\s]/g, " ").replace(/\s+/g, " ").trim();
  }
  function fold(s) {
    return String(s || "").replace(/İ/g, "i").replace(/I/g, "i").toLowerCase()
      .replace(/ı/g, "i").replace(/ö/g, "o").replace(/ü/g, "u")
      .replace(/ş/g, "s").replace(/ç/g, "c").replace(/ğ/g, "g");
  }
  function truthy(v) {
    if (v === true || v === 1) return true;
    return ["1", "true", "evet", "yes"].indexOf(String(v).toLowerCase()) >= 0;
  }
  function pad2(n) { return n < 10 ? "0" + n : String(n); }
  function nowStr() {
    const d = new Date();
    return pad2(d.getHours()) + ":" + pad2(d.getMinutes()) + ":" + pad2(d.getSeconds());
  }

  function getNo(o) { return String(o.siparis_no ?? o.id ?? o.no ?? o.order_no ?? "").trim(); }
  function getAd(o) { return String(o.musteri ?? o.customer ?? o.alici_adi ?? "Müşterimiz").trim(); }
  function getKp(o) { return String(o.kp ?? o.kargo_no ?? o.kargo_takip_no ?? "").trim(); }
  function getDurum(o) { return String(o.durum ?? o.status ?? o.guncel_durum ?? "").trim(); }
  function getTarih(o) { return String(o.tarih ?? o.date ?? o.created_at ?? "").trim(); }
  function getTel10(o) {
    const d = String(o.telefon ?? o.phone ?? "").replace(/\D/g, "");
    if (d.startsWith("90") && d.length === 12) return d.slice(2);
    if (d.startsWith("0") && d.length === 11) return d.slice(1);
    return d;
  }

  const SENT_KEY = "titan_sent_local";
  let sentMap = {};
  try { sentMap = JSON.parse(lsGet(SENT_KEY, "{}")) || {}; } catch (_) { sentMap = {}; }

  function sentKey(o) { return getNo(o) + "|" + getCat(o); }
  function isLocallySent(o) { return !!sentMap[sentKey(o)]; }
  function markLocalSent(o) {
    sentMap[sentKey(o)] = Date.now();
    const keys = Object.keys(sentMap);
    if (keys.length > 4000) {
      keys.sort(function (a, b) { return sentMap[a] - sentMap[b]; });
      keys.slice(0, keys.length - 3000).forEach(function (k) { delete sentMap[k]; });
    }
    lsSet(SENT_KEY, JSON.stringify(sentMap));
  }
  function clearLocalSent() {
    sentMap = {};
    lsSet(SENT_KEY, "{}");
  }
  function serverSaysSent(o) {
    const v = String(o.whatsapp_durumu ?? o.wa_durum ?? "").toLowerCase().trim();
    if (v === "gönderildi" || v === "gonderildi" || v === "sent") return true;
    if (o.wa_sent === true || o.wa_sent === 1) return true;
    const keys = Object.keys(o);
    for (let i = 0; i < keys.length; i++) {
      if (!/(^|_)(wa|whatsapp)(_|$)/i.test(keys[i])) continue;
      const x = String(o[keys[i]]).toLowerCase().trim();
      if (x === "true" || x === "1" || x === "evet" || x === "sent" || x === "gönderildi" || x === "gonderildi") return true;
    }
    return false;
  }
  function isSent(o) { return serverSaysSent(o) || isLocallySent(o); }

  function toIso(str) {
    const s = String(str || "");
    let m = s.match(/(\d{4})-(\d{2})-(\d{2})/);
    if (m) return m[1] + "-" + m[2] + "-" + m[3];
    m = s.match(/(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{4})/);
    if (m) return m[3] + "-" + pad2(parseInt(m[2], 10)) + "-" + pad2(parseInt(m[1], 10));
    return "";
  }
  const ORDER_DATE_KEYS = ["tarih", "siparis_tarihi", "siparis_tarih", "date", "created_at", "olusturma_tarihi", "order_date"];
  const DELIV_KEYS = ["teslim_tarihi", "teslim_tarih", "teslim_zamani", "delivered_at"];
  function firstIso(o, keys) {
    for (let i = 0; i < keys.length; i++) {
      const v = o[keys[i]];
      if (v !== undefined && v !== null && v !== "") {
        const iso = toIso(v);
        if (iso) return iso;
      }
    }
    return "";
  }
  function orderIso(o) { return firstIso(o, ORDER_DATE_KEYS); }
  function isoOf(d) { return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate()); }
  const MONTHS = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
  function dayLabel(iso) {
    const m = iso.split("-");
    return parseInt(m[2], 10) + " " + MONTHS[parseInt(m[1], 10) - 1];
  }

  const CAT_LABEL = {
    teslim_edildi: "Teslim Edildi",
    kargoda: "Kargoda",
    sorunlu: "Sorunlu",
    koy: "Köy Dağıtımı",
    bekleniyor: "Bekleniyor",
    hazirlaniyor: "Hazırlanıyor",
    iade: "İade"
  };

  function getCat(o) {
    const d = fold(getDurum(o));
    const koy = fold(String(o.koy_dagitim ?? o.koy_dagitimi ?? o.koy ?? ""));
    if (d.indexOf("iade") >= 0) return "iade";
    if (d.indexOf("teslim edildi") >= 0 || d.indexOf("tamamland") >= 0) return "teslim_edildi";
    if (koy === "1" || koy === "true" || koy === "evet" || d.indexOf("koy") >= 0) return "koy";
    if (d.indexOf("teslim edilemedi") >= 0 || d.indexOf("sorun") >= 0) return "sorunlu";
    if (d.indexOf("hazirlan") >= 0) return "hazirlaniyor";
    if (d.indexOf("bekliyor") >= 0 || d.indexOf("beklen") >= 0) return "bekleniyor";
    if (d.indexOf("kargo") >= 0 || d.indexOf("yolda") >= 0 || d.indexOf("yola ") >= 0 || d.indexOf("cikis") >= 0 ||
        d.indexOf("dagitim") >= 0 || d.indexOf("transfer") >= 0 || d.indexOf("kabul") >= 0 || d.indexOf("merkez") >= 0 ||
        d.indexOf("tasnif") >= 0 || d.indexOf("aktar") >= 0 || d.indexOf("varis") >= 0) return "kargoda";
    return "bekleniyor";
  }
  function isIadeRisk(o) {
    const f = o.iade_riski ?? o.iade_risk;
    if (f !== undefined && f !== null && f !== "") return truthy(f);
    return getCat(o) === "sorunlu";
  }
  function matchesView(o, v) {
    if (v === "all") return true;
    if (v === "iade_risk") return isIadeRisk(o);
    return getCat(o) === v;
  }
  function countBy(list) {
    const c = { all: 0, teslim_edildi: 0, kargoda: 0, sorunlu: 0, koy: 0, bekleniyor: 0, hazirlaniyor: 0, iade: 0, iade_risk: 0 };
    list.forEach(function (o) {
      c.all++;
      c[getCat(o)]++;
      if (isIadeRisk(o)) c.iade_risk++;
    });
    return c;
  }

  /* Güncel / mesaj bekleyen + genel sayimlar */
  function counts() {
    const allC = countBy(state.orders);
    const pendC = countBy(state.orders.filter(function (o) { return !isSent(o); }));
    const s = state.summary || {};
    const tot = Number(s.total);

    const c = Object.assign({}, allC, {
      all_total: allC.all,
      all_sorunlu: allC.sorunlu,
      all_kargoda: allC.kargoda,
      all_koy: allC.koy,
      all_teslim: allC.teslim_edildi,
      all_iade: allC.iade,
      pending: pendC.all,
      pending_sorunlu: pendC.sorunlu,
      pending_kargoda: pendC.kargoda,
      pending_koy: pendC.koy,
      pending_teslim: pendC.teslim_edildi,
      pending_iade: pendC.iade,
      pending_risk: pendC.iade_risk
    });

    c.partial = !!tot && state.orders.length < tot;
    c.total = c.partial ? tot : allC.all;

    // Güncel ekranlarda (Sorunlu, Yola Çıkan vb.) mesaj bekleyen güncel sayıyı göster
    if (s.sorunlu_bekleyen !== undefined && s.sorunlu_bekleyen !== null && s.sorunlu_bekleyen !== "") {
      c.sorunlu = Number(s.sorunlu_bekleyen);
    } else if (s.bugun_sorunlu !== undefined && s.bugun_sorunlu !== null && s.bugun_sorunlu !== "") {
      c.sorunlu = Number(s.bugun_sorunlu);
    } else {
      c.sorunlu = pendC.sorunlu;
    }

    if (s.yola_cikan_bekleyen !== undefined && s.yola_cikan_bekleyen !== null && s.yola_cikan_bekleyen !== "") {
      c.kargoda = Number(s.yola_cikan_bekleyen);
    } else {
      c.kargoda = pendC.kargoda;
    }

    c.koy = pendC.koy;
    c.teslim_edildi = pendC.teslim_edildi;
    c.iade = pendC.iade;
    c.iade_risk = pendC.iade_risk;
    return c;
  }

  function pendingCounts() {
    return countBy(state.orders.filter(function (o) { return !isSent(o); }));
  }

  function getFilteredOrders() {
    const sEl = $("searchInput");
    const dEl = $("dateFilterInput");
    const q = sEl ? String(sEl.value || "").toLowerCase().trim() : "";
    const d = dEl ? String(dEl.value || "").trim() : "";
    return state.orders.filter(function (o) {
      if (state.qmode === "pending" && isSent(o)) return false;
      if (!matchesView(o, state.category)) return false;
      if (d && orderIso(o) !== d) return false;
      if (!q) return true;
      const hay = (getNo(o) + " " + getAd(o) + " " + getKp(o) + " " + getTel10(o) + " " + getDurum(o)).toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }

  /* ---------- Log / Toast ---------- */
  function log(msg) {
    state.logs.unshift("[" + nowStr() + "] " + msg);
    if (state.logs.length > 60) state.logs.length = 60;
    const box = $("logBox");
    if (box) box.innerHTML = state.logs.map(function (l) { return "<div>" + esc(l) + "</div>"; }).join("");
  }

  let toastTimer = null;
  function toast(msg, ms) {
    let el = $("ttToast");
    if (!el) {
      el = document.createElement("div");
      el.id = "ttToast";
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.style.display = "block";
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.style.display = "none"; }, ms || 2800);
  }

  function copyToClipboard(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).catch(function () {});
      }
    } catch (_) {}
    try {
      const t = document.createElement("textarea");
      t.value = text;
      t.style.position = "fixed";
      t.style.opacity = "0";
      document.body.appendChild(t);
      t.select();
      document.execCommand("copy");
      document.body.removeChild(t);
    } catch (_) {}
  }

  /* ---------- Mesaj sablonlari ---------- */
  function getWaTemplate(order) {
    const no = getNo(order);
    const ad = getAd(order);
    const kp = getKp(order);
    const cat = getCat(order);
    const kpLine = kp ? "Takip No: " + kp + "\n" : "";
    if (cat === "teslim_edildi") {
      return "Merhaba " + ad + ",\n\n" +
        "Titan Kılıf Shop siparişiniz teslim edilmiştir. Güle güle kullanın!\n\n" +
        "Ürünümüzden memnun kaldıysanız bizi Instagram'da takip edip yorum bırakırsanız çok seviniriz.\n" +
        "Instagram: https://instagram.com/titankilifshop\n\n" +
        "Titan Kılıf Shop";
    }
    if (cat === "sorunlu" || cat === "iade") {
      return "KARGO TESLİM UYARISI\n" +
        "Merhaba " + ad + ",\n\n" +
        "#" + no + " numaralı siparişiniz PTT şubesinde teslim alınmayı beklemektedir.\n" +
        kpLine +
        "Lütfen 3 iş günü içinde şubeden teslim alınız. Süre sonunda teslim alınmayan kargo bize iade edilir.\n" +
        "Siparişi almak istemiyorsanız cayma hakkınızı kullanabilirsiniz; bu mesaja yanıt vermeniz yeterlidir.\n" +
        "Takip: https://www.ptt.gov.tr/\n\n" +
        "Titan Kılıf Shop";
    }
    return "Merhaba " + ad + ",\n\n" +
      "#" + no + " numaralı siparişiniz kargoya verildi.\n" +
      kpLine +
      "Takip: https://www.ptt.gov.tr/\n\n" +
      "Titan Kılıf Shop";
  }

  /* ---------- API ---------- */
  function safeParse(s) { try { return JSON.parse(s); } catch (_) { return {}; } }

  async function callApi(path, method, body) {
    method = method || "GET";
    const url = String(state.apiBase).replace(/\/+$/, "") + path;
    const headers = { "Content-Type": "application/json" };
    if (state.apiKey) headers["X-API-Key"] = state.apiKey;

    const cap = window.Capacitor;
    const http = cap && cap.Plugins && cap.Plugins.CapacitorHttp;
    if (http && typeof http.request === "function") {
      try {
        const opts = { url: url, method: method, headers: headers, connectTimeout: 10000, readTimeout: 15000 };
        if (body) opts.data = body;
        const r = await http.request(opts);
        if (r.status < 200 || r.status >= 300) throw new Error("HTTP " + r.status);
        return typeof r.data === "string" ? safeParse(r.data) : (r.data || {});
      } catch (err) {
        if (err && String(err.message || "").indexOf("HTTP ") === 0) throw err;
      }
    }

    const ctrl = (typeof AbortController !== "undefined") ? new AbortController() : null;
    const timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 15000) : null;
    try {
      const opts2 = { method: method, headers: headers };
      if (body) opts2.body = JSON.stringify(body);
      if (ctrl) opts2.signal = ctrl.signal;
      const res = await fetch(url, opts2);
      if (!res.ok) throw new Error("HTTP " + res.status);
      const txt = await res.text();
      return txt ? safeParse(txt) : {};
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async function markWaSent(order) {
    const no = getNo(order);
    if (!no) throw new Error("Sipariş no yok");
    if (!state.demo) {
      const r = await callApi("/api/orders/" + encodeURIComponent(no) + "/wa-sent", "POST");
      let info = "";
      try { info = JSON.stringify(r).slice(0, 80); } catch (_) {}
      log("wa-sent #" + no + " -> OK " + info);
    }
    markLocalSent(order);
    order.whatsapp_durumu = "Gönderildi";
  }

  function setConn(ok) {
    const st = $("connStatus");
    const dot = $("connDot");
    const badge = $("modeBadge");
    if (st) st.textContent = state.demo ? "DEMO MODU • örnek veri" : (ok ? "VDS BAĞLI • 5000 / 8787" : "VDS BAĞLANTI YOK");
    if (dot) {
      dot.style.background = ok ? "var(--ok)" : "var(--bad)";
      dot.style.boxShadow = "0 0 10px " + (ok ? "var(--ok)" : "var(--bad)");
    }
    if (badge) badge.textContent = state.demo ? "DEMO" : (ok ? "CANLI" : "ÇEVRİMDIŞI");
    const btn = $("demoToggleBtn");
    if (btn) btn.textContent = state.demo ? "Mod: Demo" : "Mod: Canlı";
  }

  async function loadData(manual) {
    if (state.loading) return;
    state.loading = true;
    if (manual) toast("Yenileniyor...", 1500);
    try {
      if (state.demo) {
        state.orders = DEMO_ORDERS.map(function (o) { return Object.assign({}, o); });
        state.summary = {};
        state.connected = true;
        state.lastUpdate = new Date();
        setConn(true);
        log("Demo veri yüklendi (" + state.orders.length + " sipariş)");
      } else {
        const res = await Promise.allSettled([callApi("/api/summary"), callApi("/api/orders")]);
        let okAny = false;
        if (res[0].status === "fulfilled") { state.summary = res[0].value || {}; okAny = true; }
        if (res[1].status === "fulfilled") {
          const v = res[1].value;
          const arr = Array.isArray(v) ? v : ((v && (v.orders || v.data || v.items)) || []);
          state.orders = Array.isArray(arr) ? arr : [];
          okAny = true;
        }
        state.connected = okAny;
        if (okAny) state.lastUpdate = new Date();
        if (okAny && !state.loggedKeys && state.orders[0]) {
          state.loggedKeys = true;
          log("Sipariş alanları: " + Object.keys(state.orders[0]).join(", "));
        }
        setConn(okAny);
        if (okAny) {
          log("Veri güncellendi: " + state.orders.length + " sipariş");
          if (manual) toast("Veriler yenilendi", 2000);
        } else {
          log("Bağlantı hatası: " + state.apiBase);
          if (manual) toast("Bağlantı yok: " + state.apiBase, 3500);
        }
      }
    } catch (_) {
      state.connected = false;
      setConn(false);
    } finally {
      state.loading = false;
      renderAll();
    }
  }

  /* ---------- Sesli asistan ---------- */
  function getSettingNum(id, def) {
    const el = $(id);
    const v = el ? parseFloat(el.value) : NaN;
    return isNaN(v) ? def : v;
  }

  function isNative() {
    const cap = window.Capacitor;
    if (!cap) return false;
    try {
      if (typeof cap.isNativePlatform === "function") return !!cap.isNativePlatform();
      if (typeof cap.getPlatform === "function") return cap.getPlatform() !== "web";
    } catch (_) {}
    return false;
  }
  function getPlugin(name) {
    const cap = window.Capacitor;
    if (!cap || !isNative()) return null;
    if (cap.Plugins && cap.Plugins[name]) return cap.Plugins[name];
    try { if (typeof cap.registerPlugin === "function") return cap.registerPlugin(name); } catch (_) {}
    return null;
  }

  async function populateVoices() {
    const sel = $("deviceVoiceSelect");
    if (!sel) return;
    const saved = lsGet("titan_voice", "");
    let html = '<option value="">Otomatik (Türkçe)</option>';
    const tts = getPlugin("TextToSpeech");
    if (tts && typeof tts.getSupportedVoices === "function") {
      try {
        const r = await tts.getSupportedVoices();
        (r.voices || []).forEach(function (v, i) {
          if (/^tr/i.test(String(v.lang || ""))) {
            html += '<option value="n:' + i + '">' + esc(String(v.name || "Ses") + " (" + v.lang + ")") + "</option>";
          }
        });
      } catch (_) {}
    } else if ("speechSynthesis" in window) {
      let voices = [];
      try { voices = window.speechSynthesis.getVoices() || []; } catch (_) {}
      voices.filter(function (v) { return /^tr/i.test(v.lang); }).forEach(function (v) {
        html += '<option value="' + esc(v.voiceURI) + '">' + esc(v.name + " (" + v.lang + ")") + "</option>";
      });
    }
    sel.innerHTML = html;
    sel.value = saved;
    if (sel.value !== saved) sel.value = "";
  }

  function pickVoice() {
    if (!("speechSynthesis" in window)) return null;
    let voices = [];
    try { voices = window.speechSynthesis.getVoices() || []; } catch (_) {}
    const sel = $("deviceVoiceSelect");
    const wanted = sel && sel.value ? sel.value : lsGet("titan_voice", "");
    if (wanted && wanted.indexOf("n:") !== 0) {
      const m = voices.filter(function (v) { return v.voiceURI === wanted; })[0];
      if (m) return m;
    }
    return voices.filter(function (v) { return /^tr/i.test(v.lang); })[0] || null;
  }

  function setCoreState(cls, on) {
    const b = $("coreBtn");
    if (b) b.classList[on ? "add" : "remove"](cls);
  }

  function showReply(msg) {
    const el = $("assistantReply");
    if (el) el.textContent = msg;
    else toast(msg, 4000);
  }

  let noVoiceWarned = false;
  function webSpeak(msg) {
    if ("speechSynthesis" in window && typeof SpeechSynthesisUtterance !== "undefined") {
      try {
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(msg);
        u.lang = "tr-TR";
        u.rate = getSettingNum("rateRange", 1.02);
        u.pitch = getSettingNum("pitchRange", 1.05);
        const v = pickVoice();
        if (v) u.voice = v;
        u.onstart = function () { setCoreState("speaking", true); };
        u.onend = function () { setCoreState("speaking", false); };
        u.onerror = function () { setCoreState("speaking", false); };
        window.speechSynthesis.speak(u);
        return true;
      } catch (_) {}
    }
    if (!noVoiceWarned) {
      noVoiceWarned = true;
      toast("Bu cihazda ses motoru bulunamadı, yanıtlar yazı olarak gösterilir.", 4000);
    }
    return false;
  }

  async function nativeSpeak(tts, msg) {
    const opts = {
      text: msg,
      lang: "tr-TR",
      rate: getSettingNum("rateRange", 1.02),
      pitch: getSettingNum("pitchRange", 1.05),
      volume: 1.0
    };
    const sel = $("deviceVoiceSelect");
    const wanted = sel && sel.value ? sel.value : lsGet("titan_voice", "");
    if (wanted && wanted.indexOf("n:") === 0) {
      const idx = parseInt(wanted.slice(2), 10);
      if (!isNaN(idx)) opts.voice = idx;
    }
    setCoreState("speaking", true);
    try {
      try { await tts.stop(); } catch (_) {}
      try {
        await tts.speak(opts);
      } catch (err1) {
        log("Türkçe ses hatası: " + (err1 && err1.message ? err1.message : "bilinmiyor") + " - varsayılan sesle deneniyor");
        delete opts.lang;
        delete opts.voice;
        await tts.speak(opts);
      }
    } catch (err2) {
      log("Ses hatası: " + (err2 && err2.message ? err2.message : "bilinmiyor"));
      if (!webSpeak(msg)) toast("Ses çalınamadı. Telefonda Metin okuma (TTS) motorunu kontrol edin.", 4500);
    }
    setCoreState("speaking", false);
  }

  function speak(text) {
    const raw = String(text || "").trim();
    const msg = norm(raw).indexOf("tabii ki haşmetlim") === 0 ? raw : (PREFIX + " " + raw).trim();
    state.lastReply = msg;
    showReply(msg);
    log("Asistan: " + msg);
    const tts = getPlugin("TextToSpeech");
    if (tts) nativeSpeak(tts, msg);
    else webSpeak(msg);
    return msg;
  }

  function answerVoice(q) {
    const t = norm(q);
    const c = counts();
    if (t.indexOf("tekrar") >= 0) return speak(state.lastReply || "Hazırım.");
    if (t.indexOf("özet") >= 0 || t.indexOf("sabah") >= 0 || t.indexOf("günaydın") >= 0 || t.indexOf("dün") >= 0) {
      return readMorningBrief();
    }
    if (t.indexOf("iade") >= 0 && t.indexOf("risk") >= 0) {
      return speak(c.iade_risk > 0 ? c.iade_risk + " iade riskli mesaj bekleyen sipariş bulunuyor." : "İade riskli sipariş bulunmuyor.");
    }
    if (t.indexOf("sorun") >= 0) {
      if (!c.sorunlu) return speak("Mesaj bekleyen sorunlu kargo bulunmuyor.");
      const nos = state.orders.filter(function (o) { return !isSent(o) && getCat(o) === "sorunlu"; })
        .slice(0, 3).map(getNo).filter(Boolean);
      return speak(c.sorunlu + " mesaj bekleyen sorunlu kargo bulunuyor." + (nos.length ? " İlk siparişler: " + nos.join(", ") + "." : ""));
    }
    if (t.indexOf("köy") >= 0) return speak(c.koy + " mesaj bekleyen köy dağıtımı siparişi var.");
    if (t.indexOf("kargo") >= 0 || t.indexOf("yola") >= 0 || t.indexOf("yolda") >= 0) return speak(c.kargoda + " mesaj bekleyen kargo bulunuyor.");
    if (t.indexOf("teslim") >= 0) {
      return speak(c.teslim_edildi + " sipariş için teslim teşekkür mesajı bekliyor.");
    }
    if (t.indexOf("iade") >= 0) return speak(c.iade + " mesaj bekleyen iade siparişi bulunuyor.");
    if (t.indexOf("hazırlan") >= 0) return speak(c.hazirlaniyor + " sipariş hazırlanıyor.");
    if (t.indexOf("mesaj") >= 0 || t.indexOf("bekleyen") >= 0) return speak(c.pending + " siparişte mesaj bekliyor.");
    if (t.indexOf("beklen") >= 0) return speak(c.bekleniyor + " sipariş bekleniyor durumunda.");
    const today = daySummary(isoOf(new Date()));
    return speak("Toplam " + c.total + " sipariş bulunuyor, " + c.pending + " tanesi mesaj bekliyor." + (today.all ? " Bugün " + today.all + " yeni sipariş geldi." : ""));
  }

  let recog = null;
  let listening = false;

  function setListeningUi(on) {
    listening = on;
    setCoreState("listening", on);
    const orb = $("coreOrb");
    if (orb) orb.textContent = on ? "DİNLİYOR" : "KONUŞ";
  }

  async function nativeListen(sr) {
    if (listening) {
      try { await sr.stop(); } catch (_) {}
      return;
    }
    try {
      const av = await sr.available();
      if (!av || !av.available) { log("Cihazda ses tanıma servisi yok"); openAskModal(); return; }
      let perm = await sr.checkPermissions();
      if (!perm || perm.speechRecognition !== "granted") {
        perm = await sr.requestPermissions();
        if (!perm || perm.speechRecognition !== "granted") {
          speak("Mikrofon izni verilmedi. Telefon ayarlarından izin verin.");
          return;
        }
      }
      setListeningUi(true);
      showReply("Dinliyorum...");
      const res = await sr.start({ language: "tr-TR", maxResults: 1, prompt: "Konuşun", partialResults: false, popup: false });
      setListeningUi(false);
      const txt = res && res.matches && res.matches.length ? String(res.matches[0]) : "";
      if (txt) {
        log("Duyulan: " + txt);
        answerVoice(txt);
      } else {
        speak("Sizi duyamadım, tekrar deneyin.");
      }
    } catch (err) {
      setListeningUi(false);
      log("Ses tanıma hatası: " + (err && err.message ? err.message : "bilinmiyor"));
      speak("Sizi duyamadım, tekrar deneyin.");
    }
  }

  function toggleVoice() {
    const sr = getPlugin("SpeechRecognition");
    if (sr) { nativeListen(sr); return; }
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { openAskModal(); return; }
    if (listening && recog) {
      try { recog.stop(); } catch (_) {}
      return;
    }
    try {
      recog = new SR();
      recog.lang = "tr-TR";
      recog.interimResults = false;
      recog.maxAlternatives = 1;
      setListeningUi(true);
      showReply("Dinliyorum...");
      recog.onresult = function (ev) {
        const txt = ev && ev.results && ev.results[0] && ev.results[0][0] ? ev.results[0][0].transcript : "";
        log("Duyulan: " + txt);
        answerVoice(txt);
      };
      recog.onerror = function () { speak("Sizi duyamadım, tekrar deneyin."); };
      recog.onend = function () { setListeningUi(false); };
      recog.start();
    } catch (_) {
      setListeningUi(false);
      openAskModal();
    }
  }

  function openAskModal() {
    let m = $("ttAskModal");
    if (!m) {
      m = document.createElement("div");
      m.id = "ttAskModal";
      m.className = "tt-modal";
      m.innerHTML = '<div class="tt-modal-box glass">' +
        '<div class="tt-mrow" style="justify-content:space-between"><strong>Asistana sor</strong>' +
        '<button type="button" class="btn" id="ttAskClose">X</button></div>' +
        '<p class="tt-hint">Bu cihazda ses tanıma yok. Sorunu yaz: kaç sipariş, sorunlu var mı, iade riski...</p>' +
        '<input id="ttAskInput" class="input" type="text" placeholder="Sorunu yaz">' +
        '<button type="button" class="btn primary" id="ttAskGo" style="width:100%">Sor</button></div>';
      document.body.appendChild(m);
      const go = function () {
        const v = $("ttAskInput").value;
        m.style.display = "none";
        answerVoice(v || "sipariş");
      };
      $("ttAskClose").addEventListener("click", function () { m.style.display = "none"; });
      $("ttAskGo").addEventListener("click", go);
      $("ttAskInput").addEventListener("keydown", function (e) { if (e.key === "Enter") go(); });
    }
    m.style.display = "flex";
    setTimeout(function () { const i = $("ttAskInput"); if (i) i.focus(); }, 80);
  }

  function handleVoiceQuery(q) { answerVoice(q); }
  function speakLast() { speak(state.lastReply || "Hazırım."); }
  function testSpeech() { speak("Ses testi başarılı. Titan Core emrinize hazır."); }

  function applyPersonaPreset() {
    const sel = $("voicePersona");
    const p = PERSONAS[sel ? sel.value : "nova"] || PERSONAS.nova;
    const r = $("rateRange");
    const pi = $("pitchRange");
    if (r) r.value = p.rate;
    if (pi) pi.value = p.pitch;
    saveSettings();
  }

  /* ---------- Tarama / Rapor ---------- */
  function triggerScan(mode) {
    const label = mode === "tam" ? "Tam tarama" : "Hızlı tarama";
    if (state.demo) { speak(label + " başlatıldı. Demo modunda gerçek tarama yapılmaz."); return; }
    callApi("/api/run-bot", "POST", { mode: mode }).then(function () {
      speak(label + " başlatıldı.");
      setTimeout(function () { loadData(false); }, 8000);
    }).catch(function (err) {
      log("Tarama hatası: " + (err && err.message ? err.message : "ağ"));
      speak("Taramayı başlatamadım, bağlantıyı kontrol edin.");
    });
  }
  function stopBot() {
    if (state.demo) { speak("Tarama durduruldu."); return; }
    callApi("/api/stop-bot", "POST").then(function () {
      speak("Tarama durduruldu.");
    }).catch(function () {
      speak("Durdurma isteği gönderilemedi.");
    });
  }
  function refreshAll() { return loadData(true); }

  function daySummary(iso) {
    const list = state.orders.filter(function (o) { return orderIso(o) === iso; });
    const c = countBy(list);
    c.pending = list.filter(function (o) { return !isSent(o); }).length;
    c.delivered_on = state.orders.filter(function (o) { return firstIso(o, DELIV_KEYS) === iso; }).length;
    return c;
  }

  function dayText(name, c, hasDeliv) {
    if (!c.all) return name + " yeni sipariş görünmüyor.";
    const parts = [];
    if (c.kargoda) parts.push(c.kargoda + " kargoda");
    if (c.teslim_edildi) parts.push(c.teslim_edildi + " teslim edilmiş");
    if (c.sorunlu) parts.push(c.sorunlu + " sorunlu");
    if (c.koy) parts.push(c.koy + " köy dağıtımında");
    if (c.iade) parts.push(c.iade + " iade");
    if (c.bekleniyor) parts.push(c.bekleniyor + " bekleniyor");
    if (c.hazirlaniyor) parts.push(c.hazirlaniyor + " hazırlanıyor");
    let t = name + " " + c.all + " sipariş geldi" + (parts.length ? ": " + parts.join(", ") : "") + ".";
    if (hasDeliv) t += " " + name + " teslim olan " + c.delivered_on + ".";
    return t;
  }

  function summaryRows(c, withDeliv) {
    const rows = [
      ["Sipariş", c.all],
      ["Kargoda", c.kargoda],
      ["Teslim Edildi", c.teslim_edildi],
      ["Sorunlu", c.sorunlu],
      ["Köy Dağıtımı", c.koy],
      ["İade", c.iade],
      ["Bekleniyor", c.bekleniyor],
      ["Hazırlanıyor", c.hazirlaniyor],
      ["Mesaj Bekleyen", c.pending]
    ];
    if (withDeliv) rows.push(["O gün teslim olan", c.delivered_on]);
    return rows.map(function (r) {
      return '<div class="tt-kv"><span>' + esc(r[0]) + "</span><b>" + esc(r[1]) + "</b></div>";
    }).join("");
  }

  function ensureBriefModal() {
    let m = $("ttBriefModal");
    if (m) return m;
    m = document.createElement("div");
    m.id = "ttBriefModal";
    m.className = "tt-modal";
    m.innerHTML = '<div class="tt-modal-box glass">' +
      '<div class="tt-mrow" style="justify-content:space-between"><strong>Dün + Bugün Özeti</strong>' +
      '<button type="button" class="btn" id="ttBriefClose">X</button></div>' +
      '<div id="ttBriefBody"></div>' +
      '<div class="tt-mrow"><button type="button" class="btn primary" id="ttBriefSpeak" style="flex:1">Sesli Oku</button>' +
      '<button type="button" class="btn" id="ttBriefOk" style="flex:1">Kapat</button></div></div>';
    document.body.appendChild(m);
    const close = function () { m.style.display = "none"; };
    $("ttBriefClose").addEventListener("click", close);
    $("ttBriefOk").addEventListener("click", close);
    $("ttBriefSpeak").addEventListener("click", function () { speak(state.briefText || "Özet hazır değil."); });
    return m;
  }

  function readMorningBrief() {
    const todayIso = isoOf(new Date());
    const yIso = isoOf(new Date(Date.now() - 86400000));
    const t = daySummary(todayIso);
    const y = daySummary(yIso);
    const g = counts();
    const anyDate = state.orders.some(function (o) { return !!orderIso(o); });
    const hasDeliv = state.orders.some(function (o) { return !!firstIso(o, DELIV_KEYS); });

    let text = "Günaydın. ";
    if (anyDate) {
      text += dayText("Bugün", t, hasDeliv) + " " + dayText("Dün", y, hasDeliv) + " ";
    } else {
      text += "Siparişlerde tarih bilgisi okunamadı, bu yüzden dün ve bugünü ayıramadım. ";
    }
    text += "Genel durumda toplam " + g.total + " sipariş var, " + g.pending + " tanesi mesaj bekliyor: " +
      g.kargoda + " kargoda, " + g.sorunlu + " sorunlu, " + g.koy + " köy dağıtımında, " + g.iade + " iade.";
    state.briefText = text;

    const m = ensureBriefModal();
    let html = "";
    if (anyDate) {
      html += '<div class="tt-sub">Bugün (' + esc(dayLabel(todayIso)) + ")</div>" + summaryRows(t, hasDeliv);
      html += '<div class="tt-sub">Dün (' + esc(dayLabel(yIso)) + ")</div>" + summaryRows(y, hasDeliv);
    } else {
      html += '<p class="tt-hint">Siparişlerde okunabilir tarih alanı yok. Raporlar sekmesindeki log kutusunda sipariş alanları listelenir.</p>';
    }
    html += '<div class="tt-sub">Genel (tüm siparişler)</div>' + summaryRows({
      all: g.all_total, kargoda: g.all_kargoda, teslim_edildi: g.all_teslim, sorunlu: g.all_sorunlu,
      koy: g.all_koy, iade: g.all_iade, bekleniyor: g.bekleniyor, hazirlaniyor: g.hazirlaniyor, pending: g.pending
    }, false);
    $("ttBriefBody").innerHTML = html;
    m.style.display = "flex";
    return speak(text);
  }

  function csvCell(v) { return '"' + String(v == null ? "" : v).replace(/"/g, '""') + '"'; }
  function exportCsv() {
    const rows = [["Sipariş No", "Müşteri", "Telefon", "KP", "Durum", "Kategori", "Tarih", "WhatsApp"]];
    state.orders.forEach(function (o) {
      rows.push([getNo(o), getAd(o), getTel10(o), getKp(o), getDurum(o), getCat(o), getTarih(o), isSent(o) ? "Gönderildi" : "Bekliyor"]);
    });
    const csv = rows.map(function (r) { return r.map(csvCell).join(";"); }).join("\r\n");
    try {
      const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "titan_siparisler.csv";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (_) {}
    copyToClipboard(csv);
    toast("Excel (CSV) hazırlandı, ayrıca panoya kopyalandı.", 3500);
    log("CSV dışa aktarıldı (" + state.orders.length + " satır)");
  }

  async function checkHealth() {
    const t0 = Date.now();
    let ok = false;
    if (state.demo) ok = true;
    else {
      try { await callApi("/api/summary"); ok = true; } catch (_) { ok = false; }
    }
    const ms = Date.now() - t0;
    state.connected = ok;
    setConn(ok);
    document.querySelectorAll(".queue-btn").forEach(function (b) {
      const oc = b.getAttribute("onclick") || "";
      if (oc.indexOf("checkHealth") >= 0) {
        const bd = b.querySelector(".badge");
        if (bd) bd.textContent = ok ? "OK" : "YOK";
      }
    });
    log("Sağlık kontrolü: " + (ok ? "OK" : "HATA") + " (" + ms + " ms)");
    speak(ok ? "Sistem sağlıklı, VDS bağlantısı çalışıyor." : "VDS bağlantısı kurulamadı.");
    switchTab("reports");
  }

  function toggleDemoMode() {
    state.demo = !state.demo;
    lsSet("titan_demo", state.demo ? "1" : "0");
    toast(state.demo ? "Demo moduna geçildi" : "Canlı moda geçildi", 2000);
    loadData(false);
  }

  /* ---------- Tema ---------- */
  function setTheme(name) {
    const root = document.documentElement;
    if (!name || name === "cyan") root.removeAttribute("data-theme");
    else root.setAttribute("data-theme", name);
    lsSet("titan_theme", name || "cyan");
    document.querySelectorAll(".theme-card").forEach(function (b) {
      b.classList[b.getAttribute("data-theme-val") === (name || "cyan") ? "add" : "remove"]("active");
    });
  }

  /* ---------- Ayarlar ---------- */
  function saveSettings(fromButton) {
    const bEl = $("apiBaseInput");
    const kEl = $("apiKeyInput");
    const base = bEl ? String(bEl.value || "").trim() : "";
    const key = kEl ? String(kEl.value || "").trim() : "";
    const newBase = base || API_BASE_DEFAULT;
    const newKey = key || API_KEY_DEFAULT;
    const changed = newBase !== state.apiBase || newKey !== state.apiKey;
    state.apiBase = newBase;
    state.apiKey = newKey;
    lsSet("titan_api_base", newBase);
    lsSet("titan_api_key", newKey);
    const vp = $("voicePersona");
    const dv = $("deviceVoiceSelect");
    const rr = $("rateRange");
    const pr = $("pitchRange");
    if (vp) lsSet("titan_persona", vp.value);
    if (dv) lsSet("titan_voice", dv.value);
    if (rr) lsSet("titan_rate", rr.value);
    if (pr) lsSet("titan_pitch", pr.value);
    toast("Ayarlar kaydedildi", 1800);
    if (changed || fromButton) loadData(true);
  }

  function loadSettingsToUi() {
    const bEl = $("apiBaseInput");
    const kEl = $("apiKeyInput");
    if (bEl) bEl.value = state.apiBase;
    if (kEl) kEl.value = state.apiKey;
    const vp = $("voicePersona");
    const rr = $("rateRange");
    const pr = $("pitchRange");
    if (vp) vp.value = lsGet("titan_persona", "nova");
    if (rr) rr.value = lsGet("titan_rate", rr.value);
    if (pr) pr.value = lsGet("titan_pitch", pr.value);
  }

  /* ---------- Sekmeler ---------- */
  function switchTab(tab) {
    document.querySelectorAll(".view").forEach(function (v) {
      v.classList[v.id === "view-" + tab ? "add" : "remove"]("active");
    });
    document.querySelectorAll(".nav-btn").forEach(function (b) {
      b.classList[b.getAttribute("data-tab") === tab ? "add" : "remove"]("active");
    });
    if (tab === "queues") renderOrders();
    if (tab === "reports") renderReports();
    try { window.scrollTo(0, 0); } catch (_) {}
  }

  function openQueue(key) {
    if (key === "mesaj") {
      state.qmode = "pending";
      state.category = "all";
    } else {
      state.qmode = "pending";
      state.category = QUEUE_MAP[key] || key || "all";
    }
    switchTab("queues");
  }

  /* ---------- Cizim ---------- */
  function setText(id, val) {
    const el = $(id);
    if (el) el.textContent = String(val);
  }

  function renderStats() {
    const c = counts();
    setText("cnt-total", c.total);
    setText("cnt-yola", c.kargoda);
    setText("cnt-sorunlu", c.sorunlu);
    setText("q-yola", c.kargoda);
    setText("q-sorunlu", c.sorunlu);
    setText("q-koy", c.koy);
    setText("q-risk", c.iade_risk);
    setText("q-teslim", c.teslim_edildi);
    setText("q-iade", c.iade);
    document.querySelectorAll("[data-live]").forEach(function (el) {
      const k = el.getAttribute("data-live");
      el.textContent = String(c[k] ?? 0);
    });
  }

  function ensureExtraPanels() {
    if ($("livePanel")) return;
    const grid = document.querySelector("#view-home .stats-grid");
    if (grid) {
      const tiles = [
        ["kargoda", "Kargoda", "yola_cikan"],
        ["sorunlu", "Sorunlu", "sorunlu"],
        ["iade", "İade", "iade"],
        ["teslim_edildi", "Teslim", "teslim"],
        ["koy", "Köy", "koy"],
        ["bekleniyor", "Bekleniyor", "bekleniyor"],
        ["hazirlaniyor", "Hazırlanıyor", "hazirlaniyor"],
        ["pending", "Mesaj Bekl.", "mesaj"]
      ];
      const html = '<div class="glass section" id="livePanel">' +
        '<div class="section-title">Canlı Dağılım (Mesaj Bekleyen)</div>' +
        '<div class="tt-tiles">' + tiles.map(function (t) {
          return '<button type="button" class="tt-tile" onclick="openQueue(\'' + t[2] + '\')">' +
            '<span class="tt-tl">' + t[1] + '</span><b data-live="' + t[0] + '">0</b></button>';
        }).join("") + "</div>" +
        '<div class="cmd-grid" style="margin-top:10px">' +
        '<button type="button" class="btn" onclick="readMorningBrief()">🌅 Dün + Bugün Özeti</button>' +
        '<button type="button" class="btn primary" onclick="openQueue(\'mesaj\')">✉️ Mesaj Bekleyenler</button>' +
        "</div></div>";
      grid.insertAdjacentHTML("afterend", html);
    }
    const hs = $("healthStats");
    if (hs && !$("rawStatusBox")) {
      const sec = hs.closest(".section") || hs.parentElement;
      sec.insertAdjacentHTML("afterend",
        '<div class="glass section"><div class="section-title">Durum Dağılımı (sunucudan gelen ham durumlar)</div>' +
        '<div id="rawStatusBox"></div></div>');
    }
  }

  function ensureQueueTools() {
    if ($("catBar")) return;
    const dateEl = $("dateFilterInput");
    if (!dateEl) return;
    const modeBar = document.createElement("div");
    modeBar.id = "modeBar";
    modeBar.className = "tt-cats";
    const bar = document.createElement("div");
    bar.id = "catBar";
    bar.className = "tt-cats";
    const row = document.createElement("div");
    row.className = "tt-waitrow";
    row.innerHTML = '<span id="waitLbl" class="tt-wait">Bekleyen: 0</span>' +
      '<button type="button" class="btn primary" id="markAllBtn">Tümüne Mesaj Attım</button>';
    dateEl.insertAdjacentElement("afterend", modeBar);
    modeBar.insertAdjacentElement("afterend", bar);
    bar.insertAdjacentElement("afterend", row);
    modeBar.addEventListener("click", function (e) {
      const b = e.target.closest("[data-m]");
      if (!b) return;
      state.qmode = b.getAttribute("data-m");
      renderOrders();
    });
    bar.addEventListener("click", function (e) {
      const b = e.target.closest("[data-c]");
      if (!b) return;
      state.category = b.getAttribute("data-c");
      renderOrders();
    });
    $("markAllBtn").addEventListener("click", function () { markAllClick($("markAllBtn")); });
  }

  function renderOrders() {
    ensureQueueTools();
    const live = counts();
    const pend = pendingCounts();
    const c = state.qmode === "pending" ? pend : live;

    const mb = $("modeBar");
    if (mb) {
      mb.innerHTML =
        '<button type="button" data-m="pending" class="chip' + (state.qmode === "pending" ? " on" : "") + '">✉️ Mesaj Bekleyen ' + pend.all + "</button>" +
        '<button type="button" data-m="all" class="chip' + (state.qmode === "all" ? " on" : "") + '">📋 Tüm Siparişler ' + live.all_total + "</button>";
    }
    const bar = $("catBar");
    if (bar) {
      bar.innerHTML = CATS.map(function (k) {
        return '<button type="button" data-c="' + k[0] + '" class="chip' + (state.category === k[0] ? " on" : "") + '">' +
          esc(k[1]) + " " + (c[k[0]] ?? 0) + "</button>";
      }).join("");
    }
    const hdr = $("queueHeader");
    if (hdr) {
      const lbl = CATS.filter(function (k) { return k[0] === state.category; })[0];
      hdr.textContent = "Kuyruk: " + (state.category === "all" ? "Genel / Tümü" : (lbl ? lbl[1] : state.category)) +
        (state.qmode === "pending" ? " • mesaj bekleyenler" : " • tüm siparişler");
    }
    const list = getFilteredOrders();
    setText("waitLbl", (state.qmode === "pending" ? "Bekleyen: " : "Listelenen: ") + list.length);
    const mk = $("markAllBtn");
    if (mk) mk.style.display = state.qmode === "pending" ? "" : "none";
    const listEl = $("ordersList");
    if (!listEl) return;
    if (!list.length) {
      listEl.innerHTML = '<div class="tt-empty">' + (state.qmode === "pending" ? "Mesaj bekleyen sipariş yok." : "Bu filtrede sipariş yok.") + "</div>";
      return;
    }
    let html = list.slice(0, 150).map(function (o) {
      const no = getNo(o);
      const sub = [getKp(o), getTel10(o), getTarih(o)].filter(Boolean).join(" - ");
      const sent = isSent(o);
      return '<div class="order-item"><div style="min-width:0;flex:1">' +
        '<div class="tt-ot">' + esc(no) + " - " + esc(getAd(o)) + "</div>" +
        '<div class="tt-os">' + esc(sub) + (sent ? ' <span class="tt-sent">✓ mesaj atıldı</span>' : "") + "</div></div>" +
        '<div style="display:flex;align-items:center;gap:6px">' +
        '<button type="button" class="btn tt-wa" data-no="' + encodeURIComponent(no) + '">WA</button>' +
        '<span class="badge tt-st">' + esc(getDurum(o) || "Kargoda") + "</span></div></div>";
    }).join("");
    if (list.length > 150) html += '<div class="tt-empty">İlk 150 sipariş gösteriliyor</div>';
    listEl.innerHTML = html;
  }

  function renderReports() {
    const c = counts();
    const bars = $("barsBox");
    if (bars) {
      const total = Math.max(1, c.all_total);
      const items = [
        ["Kargoda (Genel)", c.all_kargoda, "var(--accent)"],
        ["Teslim Edildi (Genel)", c.all_teslim, "var(--ok)"],
        ["Sorunlu (Genel)", c.all_sorunlu, "var(--bad)"],
        ["İade (Genel)", c.all_iade, "var(--bad)"],
        ["Köy Dağıtımı (Genel)", c.all_koy, "var(--warn)"],
        ["Bekleniyor", c.bekleniyor, "var(--accent-2)"],
        ["Hazırlanıyor", c.hazirlaniyor, "var(--muted)"]
      ];
      bars.innerHTML = items.map(function (it) {
        const pct = Math.round((it[1] / total) * 100);
        return '<div><div class="tt-barlbl"><span>' + esc(it[0]) + "</span><span>" + it[1] + " (" + pct + '%)</span></div>' +
          '<div class="tt-track"><div class="tt-fill" style="width:' + pct + "%;background:" + it[2] + '"></div></div></div>';
      }).join("");
    }
    const hs = $("healthStats");
    if (hs) {
      const upd = state.lastUpdate ? pad2(state.lastUpdate.getHours()) + ":" + pad2(state.lastUpdate.getMinutes()) + ":" + pad2(state.lastUpdate.getSeconds()) : "-";
      const conn = state.connected === false ? "YOK" : (state.connected ? "OK" : "-");
      const s = state.summary || {};
      hs.innerHTML = '<div class="tt-kv"><span>Bağlantı</span><b>' + conn + "</b></div>" +
        '<div class="tt-kv"><span>Mod</span><b>' + (state.demo ? "Demo" : "Canlı") + "</b></div>" +
        '<div class="tt-kv"><span>Son güncelleme</span><b>' + esc(upd) + "</b></div>" +
        '<div class="tt-kv"><span>Toplam sipariş</span><b>' + esc(c.total) + "</b></div>" +
        '<div class="tt-kv"><span>Yüklenen liste</span><b>' + state.orders.length + (c.partial ? " (kısmi)" : "") + "</b></div>" +
        '<div class="tt-kv"><span>Mesaj bekleyen</span><b>' + c.pending + "</b></div>" +
        '<div class="tt-kv"><span>Sorunlu (Bekleyen / Genel)</span><b>' + c.pending_sorunlu + " / " + c.all_sorunlu + "</b></div>" +
        '<div class="tt-kv"><span>İade riski</span><b>' + esc(c.iade_risk) + "</b></div>" +
        '<div class="tt-kv"><span>Sunucu özeti (yolda / sorunlu)</span><b>' + esc(s.yola_cikan ?? "-") + " / " + esc(s.sorunlu ?? "-") + "</b></div>" +
        '<div class="tt-kv"><span>API</span><b style="word-break:break-all">' + esc(state.apiBase) + "</b></div>";
    }
    const raw = $("rawStatusBox");
    if (raw) {
      const map = {};
      state.orders.forEach(function (o) {
        const k = getDurum(o) || "(boş)";
        map[k] = (map[k] || 0) + 1;
      });
      const keys = Object.keys(map).sort(function (a, b) { return map[b] - map[a]; }).slice(0, 25);
      raw.innerHTML = keys.length ? keys.map(function (k) {
        const cat = k === "(boş)" ? "bekleniyor" : getCat({ durum: k });
        return '<div class="tt-kv"><span style="min-width:0;overflow:hidden;text-overflow:ellipsis">' + esc(k) +
          ' <i style="opacity:.7">→ ' + esc(CAT_LABEL[cat] || cat) + "</i></span><b>" + map[k] + "</b></div>";
      }).join("") : '<div class="tt-empty">Veri yok</div>';
    }
    const box = $("logBox");
    if (box) box.innerHTML = state.logs.map(function (l) { return "<div>" + esc(l) + "</div>"; }).join("");
  }

  function renderAll() {
    renderStats();
    renderOrders();
    renderReports();
  }

  /* ---------- WhatsApp penceresi ---------- */
  function ensureWaModal() {
    let m = $("ttWaModal");
    if (m) return m;
    m = document.createElement("div");
    m.id = "ttWaModal";
    m.className = "tt-modal";
    m.innerHTML = '<div class="tt-modal-box glass">' +
      '<div class="tt-mrow" style="justify-content:space-between">' +
      '<strong id="ttWaTitle" style="font-size:13px">WhatsApp</strong>' +
      '<button type="button" class="btn" id="ttWaClose">X</button></div>' +
      '<input id="ttWaPhone" class="input" type="tel" placeholder="Telefon (5xx xxx xx xx)">' +
      '<textarea id="ttWaText" rows="9" class="input" style="resize:vertical"></textarea>' +
      '<div class="tt-mrow">' +
      '<button type="button" class="btn primary" id="ttWaOpen" style="flex:1">WA Aç</button>' +
      '<button type="button" class="btn" id="ttWaSent" style="flex:1;border-color:var(--ok);color:var(--ok)">Mesaj Gönderdim</button>' +
      '</div></div>';
    document.body.appendChild(m);

    $("ttWaClose").addEventListener("click", function () { m.style.display = "none"; });
    $("ttWaOpen").addEventListener("click", function () {
      const msg = $("ttWaText").value || "";
      copyToClipboard(msg);
      let ph = String($("ttWaPhone").value || "").replace(/\D/g, "");
      if (ph.length === 11 && ph.charAt(0) === "0") ph = "90" + ph.slice(1);
      else if (ph.length === 10) ph = "90" + ph;
      const enc = encodeURIComponent(msg);
      toast("Mesaj panoya kopyalandı", 2000);
      window.location.href = ph
        ? "https://api.whatsapp.com/send?phone=" + ph + "&text=" + enc
        : "https://api.whatsapp.com/send?text=" + enc;
    });
    $("ttWaSent").addEventListener("click", async function () {
      const btn = $("ttWaSent");
      const ord = state.selectedOrder;
      if (!ord) return;
      btn.disabled = true;
      btn.textContent = "Kaydediliyor...";
      try {
        await markWaSent(ord);
        const no = getNo(ord);
        m.style.display = "none";
        log("WA gönderildi işaretlendi: #" + no);
        renderAll();
        toast("Gönderildi olarak işaretlendi", 2000);
      } catch (_) {
        toast("VDS'e bildirilemedi, tekrar deneyin", 3500);
      }
      btn.disabled = false;
      btn.textContent = "Mesaj Gönderdim";
    });
    return m;
  }

  function openWaModal(order) {
    const m = ensureWaModal();
    state.selectedOrder = order;
    $("ttWaTitle").textContent = "#" + getNo(order) + " - " + getAd(order);
    $("ttWaPhone").value = getTel10(order);
    $("ttWaText").value = getWaTemplate(order);
    m.style.display = "flex";
  }

  let confirmTimer = null;
  async function markAllClick(btn) {
    const list = getFilteredOrders();
    if (!list.length) { speak("Mesaj bekleyen sipariş bulunmuyor."); return; }
    if (!state.confirmAll) {
      state.confirmAll = true;
      btn.textContent = "Emin misin? (" + list.length + ") Tekrar bas";
      clearTimeout(confirmTimer);
      confirmTimer = setTimeout(function () {
        state.confirmAll = false;
        btn.textContent = "Tümüne Mesaj Attım";
      }, 4000);
      return;
    }
    state.confirmAll = false;
    clearTimeout(confirmTimer);
    btn.disabled = true;
    let ok = 0;
    let fail = 0;
    for (let i = 0; i < list.length; i += 5) {
      const chunk = list.slice(i, i + 5);
      btn.textContent = "İşleniyor " + Math.min(i + 5, list.length) + "/" + list.length;
      const res = await Promise.allSettled(chunk.map(function (o) { return markWaSent(o); }));
      res.forEach(function (r) {
        if (r.status === "fulfilled") ok++;
        else fail++;
      });
    }
    btn.disabled = false;
    btn.textContent = "Tümüne Mesaj Attım";
    log("Toplu işaretleme: " + ok + " başarılı, " + fail + " hatalı");
    renderAll();
    if (fail) speak(ok + " sipariş gönderildi olarak işaretlendi, " + fail + " tanesi bildirilemedi ve listede kaldı.");
    else speak(ok + " sipariş gönderildi olarak işaretlendi. Mesaj bekleyen diğer siparişler listede kaldı.");
  }

  /* ---------- Stil ---------- */
  function injectStyles() {
    if ($("ttStyles")) return;
    const st = document.createElement("style");
    st.id = "ttStyles";
    st.textContent = [
      ".tt-cats{display:flex;flex-wrap:wrap;gap:6px;}",
      ".chip.on{border-color:var(--accent);color:var(--accent);box-shadow:0 0 12px var(--accent-glow);}",
      ".tt-waitrow{display:flex;justify-content:space-between;align-items:center;gap:8px;}",
      ".tt-wait{font-size:12px;font-weight:800;color:var(--muted);font-family:var(--font-mono);}",
      ".tt-ot{font-weight:700;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}",
      ".tt-os{font-size:11px;color:var(--muted);margin-top:2px;font-family:var(--font-mono);}",
      ".tt-wa{padding:7px 12px;color:var(--accent-2);}",
      ".tt-st{max-width:110px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}",
      ".tt-empty{padding:16px;text-align:center;color:var(--muted);font-size:12px;}",
      ".tt-barlbl{display:flex;justify-content:space-between;font-size:11px;color:var(--muted);margin-bottom:3px;}",
      ".tt-track{height:8px;border-radius:999px;background:rgba(255,255,255,0.07);overflow:hidden;}",
      ".tt-fill{height:100%;border-radius:999px;}",
      ".tt-kv{display:flex;justify-content:space-between;gap:10px;font-size:12px;padding:5px 0;border-bottom:1px solid rgba(255,255,255,0.06);}",
      ".tt-kv span{color:var(--muted);}",
      ".tt-modal{position:fixed;left:0;right:0;top:0;bottom:0;background:rgba(0,0,0,.82);z-index:99999;display:none;align-items:center;justify-content:center;padding:14px;}",
      ".tt-modal-box{width:100%;max-width:420px;padding:14px;display:flex;flex-direction:column;gap:10px;max-height:92vh;overflow-y:auto;background:var(--glass-strong);}",
      ".tt-mrow{display:flex;gap:8px;align-items:center;}",
      ".tt-hint{font-size:12px;color:var(--muted);}",
      ".tt-tiles{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;}",
      ".tt-tile{display:flex;flex-direction:column;align-items:center;gap:4px;padding:10px 4px;border-radius:14px;border:1px solid rgba(255,255,255,0.1);background:rgba(255,255,255,0.04);color:var(--text);font-family:inherit;}",
      ".tt-tl{font-size:10px;color:var(--muted);text-align:center;}",
      ".tt-tile b{font-size:19px;color:var(--accent);font-family:var(--font-mono);}",
      ".tt-sent{color:var(--ok);font-weight:700;}",
      ".tt-sub{font-size:12px;font-weight:800;color:var(--accent);margin:10px 0 4px;letter-spacing:.5px;}",
      "#ttToast{position:fixed;left:14px;right:14px;bottom:96px;z-index:100000;display:none;background:var(--glass-strong);color:var(--text);border:1px solid var(--accent);border-radius:12px;padding:10px 14px;font-size:13px;text-align:center;}"
    ].join("\n");
    document.head.appendChild(st);
  }

  /* ---------- Global fonksiyonlar (index.html onclick icin) ---------- */
  Object.assign(window, {
    toggleVoice: toggleVoice,
    handleVoiceQuery: handleVoiceQuery,
    speakLast: speakLast,
    openQueue: openQueue,
    triggerScan: triggerScan,
    stopBot: stopBot,
    refreshAll: refreshAll,
    readMorningBrief: readMorningBrief,
    exportCsv: exportCsv,
    checkHealth: checkHealth,
    switchTab: switchTab,
    setTheme: setTheme,
    applyPersonaPreset: applyPersonaPreset,
    saveSettings: saveSettings,
    testSpeech: testSpeech,
    toggleDemoMode: toggleDemoMode,
    renderOrders: renderOrders
  });

  /* ---------- Baslangic ---------- */
  function init() {
    try { initInner(); } catch (err) {
      const m = (err && err.message ? err.message : String(err));
      const b = document.getElementById("ttFatal") || document.createElement("div");
      b.id = "ttFatal";
      b.style.cssText = "position:fixed;left:8px;right:8px;top:8px;z-index:2147483647;background:#7f1d1d;color:#fff;border-radius:10px;padding:8px 10px;font:12px monospace;";
      b.textContent = "BAŞLATMA HATASI: " + m;
      document.body.appendChild(b);
      loadData(false);
    }
  }

  function initInner() {
    injectStyles();
    ensureExtraPanels();
    ensureQueueTools();
    ensureWaModal();
    setTheme(lsGet("titan_theme", "cyan"));
    loadSettingsToUi();
    populateVoices();
    setTimeout(populateVoices, 1500);
    if ("speechSynthesis" in window) {
      try { window.speechSynthesis.onvoiceschanged = populateVoices; } catch (_) {}
    }
    const demoBtn = $("demoToggleBtn");
    if (demoBtn && !$("clearSentBtn")) {
      const cb = document.createElement("button");
      cb.type = "button";
      cb.id = "clearSentBtn";
      cb.className = "btn";
      cb.textContent = "Gönderildi kayıtlarını sıfırla";
      cb.style.marginTop = "8px";
      cb.addEventListener("click", function () {
        clearLocalSent();
        toast("Yerel gönderildi kayıtları temizlendi", 2200);
        loadData(true);
      });
      demoBtn.insertAdjacentElement("afterend", cb);
    }
    const list = $("ordersList");
    if (list) {
      list.addEventListener("click", function (e) {
        const b = e.target.closest(".tt-wa");
        if (!b) return;
        const no = decodeURIComponent(b.getAttribute("data-no") || "");
        const ord = state.orders.filter(function (x) { return getNo(x) === no; })[0] || { siparis_no: no };
        openWaModal(ord);
      });
    }
    setConn(state.demo ? true : false);
    log("Titan Core başlatıldı");
    loadData(false);
    setInterval(function () {
      if (!document.hidden) loadData(false);
    }, 60000);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
