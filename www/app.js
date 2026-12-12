/* Titan Core APK - www/app.js (index.html ile uyumlu tam surum) */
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
    lastReply: "",
    selectedOrder: null,
    loading: false,
    connected: null,
    lastUpdate: null,
    confirmAll: false,
    logs: []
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
  /* Gonderildi kaydi: sunucu alanlari + telefonda kalici yerel kayit */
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
    let m = s.match(/(\d{2})\.(\d{2})\.(\d{4})/);
    if (m) return m[3] + "-" + m[2] + "-" + m[1];
    m = s.match(/(\d{4})-(\d{2})-(\d{2})/);
    if (m) return m[1] + "-" + m[2] + "-" + m[3];
    return "";
  }

  function getCat(o) {
    const d = fold(getDurum(o));
    const koy = fold(String(o.koy_dagitim ?? o.koy_dagitimi ?? o.koy ?? ""));
    if (d.indexOf("teslim edildi") >= 0 || d.indexOf("tamamland") >= 0) return "teslim_edildi";
    if (koy === "1" || koy === "true" || koy === "evet" || d.indexOf("koy") >= 0) return "koy";
    if (d.indexOf("teslim edilemedi") >= 0 || d.indexOf("sorun") >= 0 || d.indexOf("iade") >= 0 || d.indexOf("sube") >= 0) return "sorunlu";
    if (d.indexOf("hazirlan") >= 0) return "hazirlaniyor";
    if (d.indexOf("bekliyor") >= 0 || d.indexOf("beklen") >= 0) return "bekleniyor";
    if (d.indexOf("kargo") >= 0 || d.indexOf("yolda") >= 0 || d.indexOf("cikis") >= 0 || d.indexOf("dagitim") >= 0 || d.indexOf("transfer") >= 0) return "kargoda";
    return "bekleniyor";
  }
  function isIade(o) { return fold(getDurum(o)).indexOf("iade") >= 0; }
  function isIadeRisk(o) {
    const f = o.iade_riski ?? o.iade_risk;
    if (f !== undefined && f !== null && f !== "") return truthy(f);
    return getCat(o) === "sorunlu" && !isIade(o);
  }
  function matchesView(o, v) {
    if (v === "all") return true;
    if (v === "iade") return isIade(o);
    if (v === "iade_risk") return isIadeRisk(o);
    return getCat(o) === v;
  }
  function counts() {
    const c = { all: 0, teslim_edildi: 0, kargoda: 0, sorunlu: 0, koy: 0, bekleniyor: 0, hazirlaniyor: 0, iade: 0, iade_risk: 0 };
    state.orders.forEach(function (o) {
      if (isSent(o)) return;
      c.all++;
      c[getCat(o)]++;
      if (isIade(o)) c.iade++;
      if (isIadeRisk(o)) c.iade_risk++;
    });
    return c;
  }
  function getFilteredOrders() {
    const sEl = $("searchInput");
    const dEl = $("dateFilterInput");
    const q = sEl ? String(sEl.value || "").toLowerCase().trim() : "";
    const d = dEl ? String(dEl.value || "").trim() : "";
    return state.orders.filter(function (o) {
      if (isSent(o)) return false;
      if (!matchesView(o, state.category)) return false;
      if (d && toIso(getTarih(o)) !== d) return false;
      if (!q) return true;
      const hay = (getNo(o) + " " + getAd(o) + " " + getKp(o) + " " + getTel10(o) + " " + getDurum(o)).toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function sumNum(key, fallback) {
    const v = (state.summary || {})[key];
    return (v === undefined || v === null || v === "") ? fallback : v;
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
    if (cat === "sorunlu") {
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
    if (state.demo) return;
    const r = await callApi("/api/orders/" + encodeURIComponent(no) + "/wa-sent", "POST");
    markLocalSent(order);
    let info = "";
    try { info = JSON.stringify(r).slice(0, 80); } catch (_) {}
    log("wa-sent #" + no + " -> OK " + info);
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
          state.orders = Array.isArray(arr) ? arr.filter(function (o) { return !isSent(o); }) : [];
          okAny = true;
        }
        state.connected = okAny;
        if (okAny) state.lastUpdate = new Date();
        setConn(okAny);
        if (okAny) {
          log("Veri güncellendi: " + state.orders.length + " sipariş");
          if (manual) toast("Veriler yenilendi", 2000);
        } else {
          log("Bağlantı hatası: " + state.apiBase);
          if (manual) toast("Bağlantı yok: " + state.apiBase, 3500);
        }
      }
    } catch (err) {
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

  /* Capacitor yerel eklentileri (APK icinde) */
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
    const tts = getPlugin("TextToS
