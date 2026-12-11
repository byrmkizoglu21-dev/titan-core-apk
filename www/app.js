/* Titan Core APK - www/app.js (index.html ile uyumlu tam surum) */
(function () {
  "use strict";
  if (window.__titanCoreLoaded) { return; }
  window.__titanCoreLoaded = true;

  const API_BASE_DEFAULT = "http://93.177.102.148:5000";
  const API_KEY_DEFAULT = "titan1234";
  const PREFIX = "Tabii ki haşmetlim.";
  const SENT_STORAGE_KEY = "titan_wa_sent_ids_v1";
  
  function lsGet(k, d) {
    try { const v = localStorage.getItem(k); return (v === null || v === "") ? d : v; } catch (_) { return d; }
  }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (_) {} }
  function $(id) { return document.getElementById(id); }

  function loadLocalSentSet() {
    try {
      const arr = JSON.parse(lsGet(SENT_STORAGE_KEY, "[]"));
      return new Set(Array.isArray(arr) ? arr.map(String) : []);
    } catch (_) {
      return new Set();
    }
  }
  function saveLocalSentSet(setObj) {
    try {
      lsSet(SENT_STORAGE_KEY, JSON.stringify(Array.from(setObj).slice(-1000)));
    } catch (_) {}
  }

  const localSentSet = loadLocalSentSet();

  const state = {
    apiBase: lsGet("titan_api_base", API_BASE_DEFAULT),
    apiKey: lsGet("titan_api_key", API_KEY_DEFAULT),
    demo: lsGet("titan_demo", "0") === "1",
    orders: [],
    summary: {},
    category: "all",
    dateFrom: "",
    dateTo: "",
    datePreset: "",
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
    { siparis_no: "1001", musteri: "Ahmet Yılmaz", telefon: "05321112233", kp: "KP10000001", durum: "Kargoya verildi", tarih: "2026-12-12" },
    { siparis_no: "1002", musteri: "Ayşe Demir", telefon: "05334445566", kp: "KP10000002", durum: "Teslim edildi", tarih: "2026-12-11" },
    { siparis_no: "1003", musteri: "Mehmet Kaya", telefon: "05357778899", kp: "KP10000003", durum: "Şubede bekliyor", tarih: "2026-12-12" },
    { siparis_no: "1004", musteri: "Fatma Çelik", telefon: "05361239876", kp: "KP10000004", durum: "Hazırlanıyor", tarih: "2026-12-11" },
    { siparis_no: "1005", musteri: "Ali Şahin", telefon: "05421234567", kp: "KP10000005", durum: "Köy dağıtımında", tarih: "2026-12-10" },
    { siparis_no: "1006", musteri: "Zeynep Arslan", telefon: "05439876543", kp: "KP10000006", durum: "Bekleniyor", tarih: "2026-12-12" }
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
  function localDateOffsetIso(daysOffset) {
    const d = new Date();
    d.setDate(d.getDate() + (daysOffset || 0));
    return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
  }

  function getNo(o) { return String(o.siparis_no ?? o.id ?? o.no ?? o.order_no ?? "").trim(); }
  function getAd(o) { return String(o.musteri ?? o.customer ?? o.alici_adi ?? "Müşterimiz").trim(); }
  function getKp(o) {
    const direct = String(
      o.kp ?? o.kargo_no ?? o.kargo_takip_no ?? o.takip_no ?? o.barkod ?? ""
    ).trim();
    if (direct) return direct;
    const blob = String(o.durum ?? o.status ?? o.guncel_durum ?? o.aciklama ?? o.not ?? "");
    const m = blob.match(/\b(KP\d{5,})\b/i);
    return m ? m[1].toUpperCase() : "";
  }
  function getDurum(o) { return String(o.durum ?? o.status ?? o.guncel_durum ?? "").trim(); }
  function getTarih(o) { return String(o.tarih ?? o.date ?? o.created_at ?? o.siparis_tarihi ?? "").trim(); }
  function getTel10(o) {
    const d = String(o.telefon ?? o.phone ?? "").replace(/\D/g, "");
    if (d.startsWith("90") && d.length === 12) return d.slice(2);
    if (d.startsWith("0") && d.length === 11) return d.slice(1);
    return d;
  }
  function isSent(o) {
    const no = getNo(o);
    if (no && localSentSet.has(no)) return true;
    const v = String(o.whatsapp_durumu ?? o.wa_durum ?? "").toLowerCase().trim();
    return v === "gönderildi" || v === "gonderildi" || v === "sent" || o.wa_sent === true || o.wa_sent === 1;
  }
  function markLocalSent(o) {
    const no = getNo(o);
    if (no) {
      localSentSet.add(no);
      saveLocalSentSet(localSentSet);
    }
    if (o) o.whatsapp_durumu = "Gönderildi";
  }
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
  function countByDayIso(isoDay) {
    if (!isoDay) return 0;
    return state.orders.filter(function (o) {
      if (isSent(o)) return false;
      return toIso(getTarih(o)) === isoDay;
    }).length;
  }
  function getFilteredOrders() {
    const sEl = $("searchInput");
    const dEl = $("dateFilterInput");
    const q = sEl ? String(sEl.value || "").toLowerCase().trim() : "";
    const singleDay = dEl ? String(dEl.value || "").trim() : "";
    const fromDay = state.dateFrom || "";
    const toDay = state.dateTo || "";

    return state.orders.filter(function (o) {
      if (isSent(o)) return false;
      if (!matchesView(o, state.category)) return false;
      const oIso = toIso(getTarih(o));
      if (fromDay || toDay) {
        if (!oIso) return false;
        if (fromDay && oIso < fromDay) return false;
        if (toDay && oIso > toDay) return false;
      } else if (singleDay) {
        if (oIso !== singleDay) return false;
      }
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
    const kpLine = "Takip Kodu: " + (kp || "Henüz atanmadı") + "\n";

    if (cat === "teslim_edildi") {
      return "Merhaba " + ad + ",\n\n" +
        "Titan Kılıf Shop siparişiniz teslim edilmiştir. Güle güle kullanın!\n\n" +
        kpLine +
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
    const url = String(state.apiBase || API_BASE_DEFAULT).replace(/\/+$/, "") + path;
    const headers = { "Content-Type": "application/json" };
    if (state.apiKey) headers["X-API-Key"] = state.apiKey;

    const ctrl = (typeof AbortController !== "undefined") ? new AbortController() : null;
    const timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 15000) : null;
    try {
      const opts2 = { method: method, headers: headers };
      if (body && method !== "GET") opts2.body = JSON.stringify(body);
      if (ctrl) opts2.signal = ctrl.signal;
      const res = await fetch(url, opts2);
      if (!res.ok) throw new Error("HTTP " + res.status);
      const txt = await res.text();
      return txt ? safeParse(txt) : {};
    } catch (fetchErr) {
      const cap = window.Capacitor;
      const http = cap && cap.Plugins && cap.Plugins.CapacitorHttp;
      if (http && typeof http.request === "function") {
        const opts = { url: url, method: method, headers: headers, connectTimeout: 10000, readTimeout: 15000 };
        if (body && method !== "GET") opts.data = body;
        const r = await http.request(opts);
        if (r.status < 200 || r.status >= 300) throw new Error("HTTP " + r.status);
        return typeof r.data === "string" ? safeParse(r.data) : (r.data || {});
      }
      throw fetchErr;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async function markWaSent(order) {
    const no = getNo(order);
    if (!no) throw new Error("Sipariş no yok");
    markLocalSent(order);
    if (state.demo) return;
    await callApi("/api/orders/" + encodeURIComponent(no) + "/wa-sent", "POST");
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

  function populateVoices() {
    const sel = $("deviceVoiceSelect");
    if (!sel || !("speechSynthesis" in window)) return;
    let voices = [];
    try { voices = window.speechSynthesis.getVoices() || []; } catch (_) {}
    const tr = voices.filter(function (v) { return /^tr/i.test(v.lang); });
    const saved = lsGet("titan_voice", "");
    let html = '<option value="">Otomatik (Türkçe)</option>';
    tr.forEach(function (v) {
      html += '<option value="' + esc(v.voiceURI) + '">' + esc(v.name + " (" + v.lang + ")") + "</option>";
    });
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
    if (wanted) {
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

  function speakNativeFallback(msg) {
    try {
      const cap = window.Capacitor;
      const tts = cap && cap.Plugins && (cap.Plugins.TextToSpeech || cap.Plugins.TTS);
      if (tts && typeof tts.speak === "function") {
        tts.speak({ text: msg, lang: "tr-TR", rate: getSettingNum("rateRange", 1.02) }).catch(function () {});
      }
    } catch (_) {}
  }

  let ttsAudio = null;

let ttsAudio = null;

  function speakAudioFallback(msg) {
    try {
      if (ttsAudio) {
        try { ttsAudio.pause(); } catch (_) {}
      }
      const chunks = String(msg || "").match(/.{1,180}(\s|$)/g) || [String(msg || "")];
      let idx = 0;

      const playNext = () => {
        if (idx >= chunks.length) {
          setCoreState("speaking", false);
          return;
        }
        const part = chunks[idx++].trim();
        if (!part) return playNext();
        const url = "https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=tr&q=" + encodeURIComponent(part);
        ttsAudio = new Audio(url);
        ttsAudio.playbackRate = Math.max(0.7, Math.min(1.5, getSettingNum("rateRange", 1.02)));
        ttsAudio.onplay = function () { setCoreState("speaking", true); };
        ttsAudio.onended = playNext;
        ttsAudio.onerror = function () {
          log("Google TTS engellendi");
          setCoreState("speaking", false);
        };
        const p = ttsAudio.play();
        if (p && typeof p.catch === "function") {
          p.catch(function (err) {
            log("Audio oynatma hatası: " + (err && err.message ? err.message : "izin/ağ"));
            setCoreState("speaking", false);
          });
        }
      };

      playNext();
    } catch (err) {
      log("Fallback hatası: " + (err && err.message ? err.message : ""));
      setCoreState("speaking", false);
    }
  }

  async function speakFromVds(msg) {
    const base = String(state.apiBase || API_BASE_DEFAULT).replace(/\/+$/, "");
    const headers = { "Content-Type": "application/json" };
    if (state.apiKey) headers["X-API-Key"] = state.apiKey;
    const personaEl = $("voicePersona");
    const voice = (personaEl && personaEl.value === "aura") ? "tr-TR-EmelNeural" : "tr-TR-AhmetNeural";
    const rateNum = getSettingNum("rateRange", 1.02);
    const pct = Math.round((rateNum - 1) * 100);
    const rate = (pct >= 0 ? "+" : "") + pct + "%";

    const res = await fetch(base + "/api/tts", {
      method: "POST",
      headers: headers,
      body: JSON.stringify({ text: msg, voice: voice, rate: rate })
    });
    if (!res.ok) throw new Error("TTS HTTP " + res.status);
    const blob = await res.blob();
    if (!blob || blob.size < 200) throw new Error("Boş ses verisi");

    const objUrl = URL.createObjectURL(blob);
    if (ttsAudio) {
      try { ttsAudio.pause(); } catch (_) {}
    }
    ttsAudio = new Audio(objUrl);
    ttsAudio.volume = 1.0;
    ttsAudio.onplay = function () {
      setCoreState("speaking", true);
      log("VDS ses çalıyor (" + voice + ")");
    };
    ttsAudio.onended = function () {
      setCoreState("speaking", false);
      try { URL.revokeObjectURL(objUrl); } catch (_) {}
    };
    ttsAudio.onerror = function () {
      setCoreState("speaking", false);
      try { URL.revokeObjectURL(objUrl); } catch (_) {}
      log("MP3 çalınamadı, yedeğe geçiliyor");
      speakAudioFallback(msg);
    };
    await ttsAudio.play();
  }

  function speakNativeFallback(msg) {
    speakFromVds(msg).catch(function (err) {
      const m = err && err.message ? err.message : "bağlantı";
      log("VDS TTS hatası: " + m);
      try {
        const cap = window.Capacitor;
        const tts = cap && cap.Plugins && (cap.Plugins.TextToSpeech || cap.Plugins.TTS);
        if (tts && typeof tts.speak === "function") {
          tts.speak({ text: msg, lang: "tr-TR", rate: getSettingNum("rateRange", 1.02) })
            .catch(function () { speakAudioFallback(msg); });
          return;
        }
      } catch (_) {}
      speakAudioFallback(msg);
    });
  }

  function speak(text) {
    const raw = String(text || "").trim();
    const msg = norm(raw).indexOf("tabii ki haşmetlim") === 0 ? raw : (PREFIX + " " + raw).trim();
    state.lastReply = msg;
    showReply(msg);
    log("Asistan: " + msg);
    speakNativeFallback(msg);
    return msg;
  }

  function answerVoice(q) {
    const t = norm(q);
    const c = counts();
    const todayIso = localDateOffsetIso(0);
    const yestIso = localDateOffsetIso(-1);
    const todayCnt = countByDayIso(todayIso);
    const yestCnt = countByDayIso(yestIso);

    if (t.indexOf("tekrar") >= 0) return speak(state.lastReply || "Hazırım.");
    if (t.indexOf("bugün") >= 0 || t.indexOf("bugun") >= 0) {
      return speak("Bugün tarihli " + todayCnt + " sipariş bulunuyor.");
    }
    if (t.indexOf("dün") >= 0 || t.indexOf("dun") >= 0) {
      return speak("Dün tarihli " + yestCnt + " sipariş bulunuyor.");
    }
    if (t.indexOf("iade") >= 0 && t.indexOf("risk") >= 0) {
      const n = sumNum("iade_riski", c.iade_risk);
      return speak(n > 0 ? n + " iade riskli sipariş bulunuyor." : "İade riskli sipariş bulunmuyor.");
    }
    if (t.indexOf("sorun") >= 0) {
      const n = sumNum("sorunlu", c.sorunlu);
      if (!n) return speak("Sorunlu kargo bulunmuyor.");
      const nos = state.orders.filter(function (o) { return getCat(o) === "sorunlu"; })
        .slice(0, 3).map(getNo).filter(Boolean);
      return speak(n + " sorunlu kargo bulunuyor." + (nos.length ? " Sipariş numaraları: " + nos.join(", ") + "." : ""));
    }
    if (t.indexOf("köy") >= 0) return speak(c.koy + " köy dağıtımına tabi sipariş bulunuyor.");
    if (t.indexOf("kargo") >= 0 || t.indexOf("yola") >= 0) return speak(sumNum("yola_cikan", c.kargoda) + " sipariş yolda.");
    if (t.indexOf("teslim") >= 0) return speak(c.teslim_edildi + " teslim edilmiş sipariş için mesaj bekliyor.");
    if (t.indexOf("iade") >= 0) return speak(c.iade + " iade siparişi bulunuyor.");
    if (t.indexOf("bekle") >= 0 || t.indexOf("mesaj") >= 0) return speak(c.all + " siparişte mesaj bekliyor.");
    return speak("Toplam " + sumNum("total", state.orders.length) + " sipariş bulunuyor. Bugün " + todayCnt + ", dün " + yestCnt + " sipariş var.");
  }

  let recog = null;
  let listening = false;
  function toggleVoice() {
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
      listening = true;
      setCoreState("listening", true);
      const orb = $("coreOrb");
      if (orb) orb.textContent = "DİNLİYOR";
      showReply("Dinliyorum...");
      recog.onresult = function (ev) {
        const txt = ev && ev.results && ev.results[0] && ev.results[0][0] ? ev.results[0][0].transcript : "";
        log("Duyulan: " + txt);
        answerVoice(txt);
      };
      recog.onerror = function () { speak("Sizi duyamadım, tekrar deneyin."); };
      recog.onend = function () {
        listening = false;
        setCoreState("listening", false);
        const o2 = $("coreOrb");
        if (o2) o2.textContent = "KONUŞ";
      };
      recog.start();
    } catch (_) {
      listening = false;
      setCoreState("listening", false);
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
        '<p class="tt-hint">Bugün kaç sipariş, dün kaç sipariş, sorunlu var mı, iade riski...</p>' +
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
    const m = mode === "tam" ? "tam" : "hizli";
    const label = m === "tam" ? "Tam tarama" : "Hızlı tarama";
    if (state.demo) { speak(label + " başlatıldı. Demo modunda gerçek tarama yapılmaz."); return; }
    callApi("/api/run-bot", "POST", { mode: m, tip: m }).then(function (r) {
      const msg = (r && (r.mesaj || r.message)) || (label + " başlatıldı.");
      speak(msg);
      setTimeout(function () { loadData(false); }, 6000);
    }).catch(function (err) {
      const errMsg = err && err.message ? err.message : "ağ hatası";
      log("Tarama hatası (" + m + "): " + errMsg);
      toast("Tarama başlatılamadı: " + errMsg, 3200);
      speak("Taramayı başlatamadım, VDS bağlantısını kontrol edin.");
    });
  }
  function stopBot() {
    if (state.demo) { speak("Tarama durduruldu."); return; }
    callApi("/api/stop-bot", "POST", {}).then(function (r) {
      speak((r && (r.mesaj || r.message)) || "Tarama durduruldu.");
    }).catch(function (err) {
      log("Durdurma hatası: " + (err && err.message ? err.message : "ağ"));
      speak("Durdurma isteği gönderilemedi.");
    });
  }
  function refreshAll() { return loadData(true); }

  function readMorningBrief() {
    const c = counts();
    const todayCnt = countByDayIso(localDateOffsetIso(0));
    const yestCnt = countByDayIso(localDateOffsetIso(-1));
    speak("Günaydın. Toplam " + sumNum("total", state.orders.length) + " sipariş var. " +
      "Bugün " + todayCnt + ", dün " + yestCnt + " sipariş bulunuyor. " +
      sumNum("yola_cikan", c.kargoda) + " tanesi yolda, " +
      sumNum("sorunlu", c.sorunlu) + " sorunlu, " +
      c.all + " siparişte mesaj bekliyor.");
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
    const btns = document.querySelectorAll(".queue-btn");
    btns.forEach(function (b) {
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

  /* ---------- Tema & Gokyuzu ---------- */
  function setTheme(name) {
    const root = document.documentElement;
    if (!name || name === "cyan") root.removeAttribute("data-theme");
    else root.setAttribute("data-theme", name);
    lsSet("titan_theme", name || "cyan");
    document.querySelectorAll(".theme-card").forEach(function (b) {
      b.classList[b.getAttribute("data-theme-val") === (name || "cyan") ? "add" : "remove"]("active");
    });
  }

  function initStarrySky() {
    if ($("ttSkyCanvas")) return;
    const canvas = document.createElement("canvas");
    canvas.id = "ttSkyCanvas";
    canvas.setAttribute("aria-hidden", "true");
    document.body.insertBefore(canvas, document.body.firstChild);
    const ctx = canvas.getContext && canvas.getContext("2d");
    if (!ctx) return;

    let w = 0, h = 0;
    const stars = [];
    function resize() {
      w = canvas.width = window.innerWidth || 360;
      h = canvas.height = window.innerHeight || 640;
      if (!stars.length) {
        for (let i = 0; i < 85; i++) {
          stars.push({
            x: Math.random() * w,
            y: Math.random() * h,
            r: Math.random() * 1.5 + 0.4,
            a: Math.random(),
            da: (Math.random() * 0.015 + 0.004) * (Math.random() < 0.5 ? 1 : -1),
            vy: Math.random() * 0.14 + 0.03
          });
        }
      }
    }
    resize();
    window.addEventListener("resize", resize);

    function draw() {
      ctx.clearRect(0, 0, w, h);
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, "rgba(3, 8, 20, 0.92)");
      grad.addColorStop(0.55, "rgba(6, 15, 34, 0.88)");
      grad.addColorStop(1, "rgba(3, 9, 18, 0.95)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      for (let i = 0; i < stars.length; i++) {
        const s = stars[i];
        s.a += s.da;
        if (s.a > 1) { s.a = 1; s.da *= -1; }
        if (s.a < 0.15) { s.a = 0.15; s.da *= -1; }
        s.y += s.vy;
        if (s.y > h) { s.y = 0; s.x = Math.random() * w; }
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(226, 244, 255, " + s.a.toFixed(2) + ")";
        ctx.fill();
      }
      requestAnimationFrame(draw);
    }
    requestAnimationFrame(draw);
  }

  /* ---------- Ayarlar ---------- */
  function saveSettings() {
    const ev = window.event;
    const fromButton = !!(ev && ev.target && ev.target.tagName === "BUTTON" && String(ev.target.className).indexOf("primary") >= 0);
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
    state.category = QUEUE_MAP[key] || key || "all";
    switchTab("queues");
  }

  /* ---------- Cizim ---------- */
  function setText(id, val) {
    const el = $(id);
    if (el) el.textContent = String(val);
  }

  function setDatePreset(preset) {
    state.datePreset = preset;
    const dEl = $("dateFilterInput");
    const fEl = $("dateFromInput");
    const tEl = $("dateToInput");

    if (preset === "today") {
      const iso = localDateOffsetIso(0);
      state.dateFrom = iso;
      state.dateTo = iso;
      if (dEl) dEl.value = iso;
      if (fEl) fEl.value = iso;
      if (tEl) tEl.value = iso;
    } else if (preset === "yesterday") {
      const iso = localDateOffsetIso(-1);
      state.dateFrom = iso;
      state.dateTo = iso;
      if (dEl) dEl.value = iso;
      if (fEl) fEl.value = iso;
      if (tEl) tEl.value = iso;
    } else {
      state.datePreset = "";
      state.dateFrom = "";
      state.dateTo = "";
      if (dEl) dEl.value = "";
      if (fEl) fEl.value = "";
      if (tEl) tEl.value = "";
    }
    renderOrders();
  }

  function renderStats() {
    const s = state.summary || {};
    const c = counts();
    setText("cnt-total", s.total ?? state.orders.length);
    setText("cnt-yola", s.yola_cikan ?? c.kargoda);
    setText("cnt-sorunlu", s.sorunlu ?? c.sorunlu);
    setText("q-yola", c.kargoda);
    setText("q-sorunlu", c.sorunlu);
    setText("q-koy", c.koy);
    setText("q-risk", c.iade_risk);
    setText("q-teslim", c.teslim_edildi);
    setText("q-iade", c.iade);

    const todayCnt = countByDayIso(localDateOffsetIso(0));
    const yestCnt = countByDayIso(localDateOffsetIso(-1));
    setText("dayTodayBtn", "Bugün (" + todayCnt + ")");
    setText("dayYestBtn", "Dün (" + yestCnt + ")");
  }

  function ensureQuickVoiceDayButtons() {
    const rep = $("assistantReply");
    if (!rep || $("quickDayRow")) return;
    const row = document.createElement("div");
    row.id = "quickDayRow";
    row.className = "tt-quickdays";
    row.innerHTML =
      '<button type="button" class="chip" id="qTodayBtn">Bugün kaç sipariş?</button>' +
      '<button type="button" class="chip" id="qYestBtn">Dün kaç sipariş?</button>';
    rep.insertAdjacentElement("afterend", row);
    $("qTodayBtn").addEventListener("click", function () { answerVoice("bugün kaç sipariş"); });
    $("qYestBtn").addEventListener("click", function () { answerVoice("dün kaç sipariş"); });
  }

  function ensureQueueTools() {
    if ($("catBar")) return;
    const dateEl = $("dateFilterInput");
    if (!dateEl) return;

    const rangeBox = document.createElement("div");
    rangeBox.id = "ttDateRangeBox";
    rangeBox.className = "tt-daterange";
    rangeBox.innerHTML =
      '<div class="tt-daypresets">' +
      '<button type="button" class="chip" id="dayTodayBtn">Bugün</button>' +
      '<button type="button" class="chip" id="dayYestBtn">Dün</button>' +
      '<button type="button" class="chip" id="dayClearBtn">Tarihi Sıfırla</button>' +
      '</div>' +
      '<div class="tt-rangeinputs">' +
      '<label class="tt-rlbl">Başlangıç <input type="date" class="input" id="dateFromInput"></label>' +
      '<label class="tt-rlbl">Bitiş <input type="date" class="input" id="dateToInput"></label>' +
      '</div>';

    const bar = document.createElement("div");
    bar.id = "catBar";
    bar.className = "tt-cats";

    const row = document.createElement("div");
    row.className = "tt-waitrow";
    row.innerHTML = '<span id="waitLbl" class="tt-wait">Bekleyen: 0</span>' +
      '<button type="button" class="btn primary" id="markAllBtn">Tümüne Mesaj Attım</button>';

    dateEl.insertAdjacentElement("afterend", rangeBox);
    rangeBox.insertAdjacentElement("afterend", bar);
    bar.insertAdjacentElement("afterend", row);

    $("dayTodayBtn").addEventListener("click", function () { setDatePreset("today"); });
    $("dayYestBtn").addEventListener("click", function () { setDatePreset("yesterday"); });
    $("dayClearBtn").addEventListener("click", function () { setDatePreset(""); });

    $("dateFromInput").addEventListener("change", function () {
      state.datePreset = "";
      state.dateFrom = this.value || "";
      renderOrders();
    });
    $("dateToInput").addEventListener("change", function () {
      state.datePreset = "";
      state.dateTo = this.value || "";
      renderOrders();
    });
    dateEl.addEventListener("change", function () {
      state.datePreset = "";
      state.dateFrom = this.value || "";
      state.dateTo = this.value || "";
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
    const c = counts();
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
      hdr.textContent = "Kuyruk: " + (state.category === "all" ? "Genel / Tümü" : (lbl ? lbl[1] : state.category));
    }
    const list = getFilteredOrders();
    setText("waitLbl", "Bekleyen: " + list.length);
    setText("dayTodayBtn", "Bugün (" + countByDayIso(localDateOffsetIso(0)) + ")");
    setText("dayYestBtn", "Dün (" + countByDayIso(localDateOffsetIso(-1)) + ")");

    const listEl = $("ordersList");
    if (!listEl) return;
    if (!list.length) {
      listEl.innerHTML = '<div class="tt-empty">Mesaj bekleyen sipariş yok.</div>';
      return;
    }
    let html = list.slice(0, 150).map(function (o) {
      const no = getNo(o);
      const kp = getKp(o);
      const sub = [kp ? ("KP: " + kp) : "", getTel10(o), getTarih(o)].filter(Boolean).join(" • ");
      return '<div class="order-item"><div style="min-width:0;flex:1">' +
        '<div class="tt-ot">' + esc(no) + " - " + esc(getAd(o)) + "</div>" +
        '<div class="tt-os">' + esc(sub) + "</div></div>" +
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
      const total = Math.max(1, c.all);
      const items = [
        ["Kargoda", c.kargoda, "var(--accent)"],
        ["Sorunlu", c.sorunlu, "var(--bad)"],
        ["Köy", c.koy, "var(--warn)"],
        ["Teslim Edildi", c.teslim_edildi, "var(--ok)"],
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
      hs.innerHTML = '<div class="tt-kv"><span>Bağlantı</span><b>' + conn + "</b></div>" +
        '<div class="tt-kv"><span>Mod</span><b>' + (state.demo ? "Demo" : "Canlı") + "</b></div>" +
        '<div class="tt-kv"><span>Son güncelleme</span><b>' + esc(upd) + "</b></div>" +
        '<div class="tt-kv"><span>Bugün / Dün</span><b>' + countByDayIso(localDateOffsetIso(0)) + " / " + countByDayIso(localDateOffsetIso(-1)) + "</b></div>" +
        '<div class="tt-kv"><span>Toplam sipariş</span><b>' + esc(sumNum("total", state.orders.length)) + "</b></div>" +
        '<div class="tt-kv"><span>Mesaj bekleyen</span><b>' + c.all + "</b></div>" +
        '<div class="tt-kv"><span>İade riski</span><b>' + esc(sumNum("iade_riski", c.iade_risk)) + "</b></div>" +
        '<div class="tt-kv"><span>API</span><b style="word-break:break-all">' + esc(state.apiBase) + "</b></div>";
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
      const no = getNo(ord);
      markLocalSent(ord);
      state.orders = state.orders.filter(function (x) { return getNo(x) !== no; });
      try {
        if (!state.demo) await callApi("/api/orders/" + encodeURIComponent(no) + "/wa-sent", "POST");
      } catch (_) {}
      m.style.display = "none";
      log("WA gönderildi işaretlendi: #" + no);
      renderAll();
      toast("Gönderildi olarak işaretlendi", 2000);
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
    const done = new Set();
    for (let i = 0; i < list.length; i += 5) {
      const chunk = list.slice(i, i + 5);
      btn.textContent = "İşleniyor " + Math.min(i + 5, list.length) + "/" + list.length;
      for (let j = 0; j < chunk.length; j++) {
        const o = chunk[j];
        const no = getNo(o);
        done.add(no);
        markLocalSent(o);
        ok++;
        if (!state.demo) {
          try {
            await callApi("/api/orders/" + encodeURIComponent(no) + "/wa-sent", "POST");
          } catch (_) {
            fail++;
          }
        }
      }
    }
    state.orders = state.orders.filter(function (o) { return !done.has(getNo(o)); });
    btn.disabled = false;
    btn.textContent = "Tümüne Mesaj Attım";
    log("Toplu işaretleme: " + ok + " işaretlendi, " + fail + " sunucu hatası");
    renderAll();
    speak(ok + " sipariş gönderildi olarak işaretlendi. Mesaj bekleyen diğer siparişler listede kaldı.");
  }

  /* ---------- Stil & Cam Gokyuzu ---------- */
  function injectStyles() {
    if ($("ttStyles")) return;
    const st = document.createElement("style");
    st.id = "ttStyles";
    st.textContent = [
      "#ttSkyCanvas{position:fixed;inset:0;width:100%;height:100%;z-index:-1;pointer-events:none;}",
      ".glass,.card,.panel,.view,.modal-content,.tt-modal-box,.bottom-nav,.nav-bar{background:rgba(9,20,38,0.46) !important;backdrop-filter:blur(12px) saturate(135%) !important;-webkit-backdrop-filter:blur(12px) saturate(135%) !important;border-color:rgba(125,211,252,0.22) !important;}",
      ".tt-cats{display:flex;flex-wrap:wrap;gap:6px;}",
      ".chip.on{border-color:var(--accent);color:var(--accent);box-shadow:0 0 12px var(--accent-glow);}",
      ".tt-quickdays,.tt-daypresets{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0;}",
      ".tt-daterange{margin:8px 0;}",
      ".tt-rangeinputs{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:6px;}",
      ".tt-rlbl{display:flex;flex-direction:column;gap:4px;font-size:11px;color:var(--muted);}",
      ".tt-waitrow{display:flex;justify-content:space-between;align-items:center;gap:8px;}",
      ".tt-wait{font-size:12px;font-weight:800;color:var(--muted);font-family:var(--font-mono);}",
      ".tt-ot{font-weight:700;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}",
      ".tt-os{font-size:11px;color:var(--muted);margin-top:2px;font-family:var(--font-mono);}",
      ".tt-wa{padding:7px 12px;color:var(--accent-2);}",
      ".tt-st{max-width:110px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}",
      ".tt-empty{padding:16px;text-align:center;color:var(--muted);font-size:12px;}",
      ".tt-barlbl{display:flex;justify-content:space-between;font-size:11px;color:var(--muted);margin-bottom:3px;}",
      ".tt-track{height:8px;border-radius:999px;background:rgba(255,255,255,0.08);overflow:hidden;}",
      ".tt-fill{height:100%;border-radius:999px;}",
      ".tt-kv{display:flex;justify-content:space-between;gap:10px;font-size:12px;padding:5px 0;border-bottom:1px solid rgba(255,255,255,0.08);}",
      ".tt-kv span{color:var(--muted);}",
      ".tt-modal{position:fixed;left:0;right:0;top:0;bottom:0;background:rgba(2,8,20,.65);backdrop-filter:blur(6px);z-index:99999;display:none;align-items:center;justify-content:center;padding:14px;}",
      ".tt-modal-box{width:100%;max-width:420px;padding:14px;display:flex;flex-direction:column;gap:10px;max-height:92vh;overflow-y:auto;background:rgba(8,18,34,0.72) !important;}",
      ".tt-mrow{display:flex;gap:8px;align-items:center;}",
      ".tt-hint{font-size:12px;color:var(--muted);}",
      "#ttToast{position:fixed;left:14px;right:14px;bottom:96px;z-index:100000;display:none;background:rgba(8,18,34,0.82);backdrop-filter:blur(10px);color:var(--text);border:1px solid var(--accent);border-radius:12px;padding:10px 14px;font-size:13px;text-align:center;}"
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
    renderOrders: renderOrders,
    setDatePreset: setDatePreset
  });

  /* ---------- Baslangic ---------- */
  function init() {
    injectStyles();
    initStarrySky();
    ensureQuickVoiceDayButtons();
    ensureQueueTools();
    ensureWaModal();
    setTheme(lsGet("titan_theme", "cyan"));
    loadSettingsToUi();
    populateVoices();
    if ("speechSynthesis" in window) {
      try { window.speechSynthesis.onvoiceschanged = populateVoices; } catch (_) {}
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
