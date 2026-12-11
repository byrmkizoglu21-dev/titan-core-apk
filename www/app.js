/* Titan Core APK - www/app.js (tam surum) */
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

  const state = {
    apiBase: lsGet("titan_api_base", API_BASE_DEFAULT),
    apiKey: lsGet("titan_api_key", API_KEY_DEFAULT),
    orders: [],
    summary: {},
    category: "all",
    search: "",
    dateIso: "",
    lastReply: "",
    selectedOrder: null,
    view: "core",
    loading: false,
    connected: null,
    lastUpdate: null,
    confirmAll: false
  };

  const refs = { stats: {}, queue: {}, tabs: {}, voiceEl: null, baseColor: "", bound: false };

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
  function isSent(o) {
    const v = String(o.whatsapp_durumu ?? o.wa_durum ?? "").toLowerCase().trim();
    return v === "gönderildi" || v === "gonderildi" || v === "sent" || o.wa_sent === true || o.wa_sent === 1;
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
  function getFilteredOrders() {
    const q = state.search.toLowerCase().trim();
    const d = state.dateIso;
    return state.orders.filter(function (o) {
      if (isSent(o)) return false;
      if (!matchesView(o, state.category)) return false;
      if (d && toIso(getTarih(o)) !== d) return false;
      if (!q) return true;
      const hay = (getNo(o) + " " + getAd(o) + " " + getKp(o) + " " + getTel10(o) + " " + getDurum(o)).toLowerCase();
      return hay.indexOf(q) >= 0;
    });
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

  /* ---------- Pano / Toast ---------- */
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

  let toastTimer = null;
  function toast(msg, ms) {
    let el = document.getElementById("titanToast");
    if (!el) {
      el = document.createElement("div");
      el.id = "titanToast";
      el.setAttribute("data-titan-ui", "1");
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.style.display = "block";
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.style.display = "none"; }, ms || 2800);
  }

  /* ---------- API ---------- */
  function safeParse(s) { try { return JSON.parse(s); } catch (_) { return {}; } }

  async function callApi(path, method, body) {
    method = method || "GET";
    const url = String(state.apiBase).replace(/\/+$/, "") + path;
    const headers = { "Content-Type": "application/json", "X-API-Key": state.apiKey };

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
        /* ag hatasi: normal fetch ile dene */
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
    await callApi("/api/orders/" + encodeURIComponent(no) + "/wa-sent", "POST");
  }

  function setConnText(ok) {
    const el = document.querySelector("#connStatus, #titanConnText");
    if (el) el.textContent = ok ? "BAĞLI" : "BAĞLANTI YOK";
  }

  async function loadData(manual) {
    if (state.loading) return;
    state.loading = true;
    if (manual) toast("Yenileniyor...", 1500);
    try {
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
      setConnText(okAny);
      if (manual) toast(okAny ? "Veriler yenilendi" : "Bağlantı yok: " + state.apiBase, 3000);
    } catch (err) {
      state.connected = false;
      setConnText(false);
    } finally {
      state.loading = false;
      refreshAll();
    }
  }

  /* ---------- Sesli asistan ---------- */
  function findVoiceEl() {
    const byId = document.querySelector("#voiceStatus, #voiceBox, [data-voice-status]");
    if (byId) return byId;
    let best = null;
    let bestLen = 1e9;
    document.querySelectorAll("div, p, span, section").forEach(function (e) {
      if (e.closest("[data-titan-ui]")) return;
      const t = norm(e.textContent);
      if (t.indexOf("çekirdeğe dokun") === 0 && t.length < bestLen) { best = e; bestLen = t.length; }
    });
    return best;
  }
  function showVoiceText(msg) {
    if (!refs.voiceEl || !document.body.contains(refs.voiceEl)) refs.voiceEl = findVoiceEl();
    if (refs.voiceEl) refs.voiceEl.textContent = msg;
    else toast(msg, 4000);
  }

  function speak(text) {
    const raw = String(text || "").trim();
    const msg = norm(raw).indexOf("tabii ki haşmetlim") === 0 ? raw : (PREFIX + " " + raw).trim();
    state.lastReply = msg;
    showVoiceText(msg);
    if ("speechSynthesis" in window && typeof SpeechSynthesisUtterance !== "undefined") {
      try {
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(msg);
        u.lang = "tr-TR";
        const tr = (window.speechSynthesis.getVoices() || []).find(function (v) { return /tr/i.test(v.lang); });
        if (tr) u.voice = tr;
        window.speechSynthesis.speak(u);
      } catch (_) {}
    }
    return msg;
  }

  function sumNum(key, fallback) {
    const v = (state.summary || {})[key];
    return (v === undefined || v === null || v === "") ? fallback : v;
  }

  function answerVoice(q) {
    const t = norm(q);
    const c = counts();
    if (t.indexOf("tekrar") >= 0) {
      return speak(state.lastReply || "Hazırım.");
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
    if (t.indexOf("kargo") >= 0 || t.indexOf("yola") >= 0) {
      return speak(sumNum("yola_cikan", c.kargoda) + " sipariş yolda.");
    }
    if (t.indexOf("teslim") >= 0) return speak(c.teslim_edildi + " teslim edilmiş sipariş için mesaj bekliyor.");
    if (t.indexOf("iade") >= 0) return speak(c.iade + " iade siparişi bulunuyor.");
    if (t.indexOf("bekle") >= 0 || t.indexOf("mesaj") >= 0) return speak(c.all + " siparişte mesaj bekliyor.");
    return speak("Toplam " + sumNum("total", state.orders.length) + " sipariş bulunuyor.");
  }

  let listening = false;
  function listen() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { openAskModal(); return; }
    if (listening) return;
    try {
      const rec = new SR();
      rec.lang = "tr-TR";
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      listening = true;
      showVoiceText("Dinliyorum...");
      rec.onresult = function (ev) {
        const txt = ev && ev.results && ev.results[0] && ev.results[0][0] ? ev.results[0][0].transcript : "";
        answerVoice(txt);
      };
      rec.onerror = function () { listening = false; speak("Sizi duyamadım, tekrar deneyin."); };
      rec.onend = function () { listening = false; };
      rec.start();
    } catch (_) {
      listening = false;
      openAskModal();
    }
  }

  function openAskModal() {
    let m = document.getElementById("titanAskModal");
    if (!m) {
      m = document.createElement("div");
      m.id = "titanAskModal";
      m.className = "tt-modal";
      m.setAttribute("data-titan-ui", "1");
      m.innerHTML = '<div class="tt-modal-box">' +
        '<div class="tt-row" style="justify-content:space-between"><strong>Asistana sor</strong>' +
        '<button type="button" class="tt-x" id="ttAskClose">X</button></div>' +
        '<p class="tt-muted">Bu cihazda ses tanıma yok. Sorunu yaz: kaç sipariş, sorunlu var mı, iade riski...</p>' +
        '<input id="ttAskInput" class="tt-in" type="text" placeholder="Sorunu yaz">' +
        '<button type="button" class="tt-btn green" id="ttAskGo" style="margin-top:10px;width:100%">Sor</button></div>';
      document.body.appendChild(m);
      const go = function () {
        const v = m.querySelector("#ttAskInput").value;
        m.style.display = "none";
        answerVoice(v || "sipariş");
      };
      m.querySelector("#ttAskClose").addEventListener("click", function () { m.style.display = "none"; });
      m.querySelector("#ttAskGo").addEventListener("click", go);
      m.querySelector("#ttAskInput").addEventListener("keydown", function (e) { if (e.key === "Enter") go(); });
    }
    m.style.display = "flex";
    setTimeout(function () { const i = m.querySelector("#ttAskInput"); if (i) i.focus(); }, 80);
  }

  /* ---------- Tarama / Rapor / Excel ---------- */
  function runBot(mode) {
    callApi("/api/run-bot", "POST", { mode: mode }).then(function () {
      speak("Tarama başlatıldı.");
      setTimeout(function () { loadData(false); }, 8000);
    }).catch(function () {
      speak("Taramayı başlatamadım, bağlantıyı kontrol edin.");
    });
  }
  function stopBot() {
    callApi("/api/stop-bot", "POST").then(function () {
      speak("Tarama durduruldu.");
    }).catch(function () {
      speak("Durdurma isteği gönderilemedi.");
    });
  }
  function morningReport() {
    const c = counts();
    speak("Günaydın. Toplam " + sumNum("total", state.orders.length) + " sipariş var. " +
      sumNum("yola_cikan", c.kargoda) + " tanesi yolda, " +
      sumNum("sorunlu", c.sorunlu) + " sorunlu, " +
      sumNum("iade_riski", c.iade_risk) + " iade riskli. " +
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
  }
  function openDateFilter() {
    showOverlay("queue");
    setTimeout(function () {
      const d = document.getElementById("ttDate");
      if (!d) return;
      try { d.focus(); if (d.showPicker) d.showPicker(); } catch (_) {}
    }, 150);
  }

  /* ---------- WhatsApp penceresi ---------- */
  function ensureWaModal() {
    let m = document.getElementById("titanWaModal");
    if (m) return m;
    m = document.createElement("div");
    m.id = "titanWaModal";
    m.className = "tt-modal";
    m.setAttribute("data-titan-ui", "1");
    m.innerHTML = '<div class="tt-modal-box">' +
      '<div class="tt-row" style="justify-content:space-between;margin-bottom:8px">' +
      '<strong id="ttWaTitle" style="font-size:13px">WhatsApp</strong>' +
      '<button type="button" class="tt-x" id="ttWaClose">X</button></div>' +
      '<input id="ttWaPhone" class="tt-in" type="tel" placeholder="Telefon (5xx xxx xx xx)" style="margin-bottom:8px">' +
      '<textarea id="ttWaText" rows="9" class="tt-in" style="resize:vertical"></textarea>' +
      '<div class="tt-row" style="margin-top:10px">' +
      '<button type="button" class="tt-btn blue" id="ttWaOpen" style="flex:1">WA Aç</button>' +
      '<button type="button" class="tt-btn green" id="ttWaSent" style="flex:1">Mesaj Gönderdim</button>' +
      '</div></div>';
    document.body.appendChild(m);

    m.querySelector("#ttWaClose").addEventListener("click", function () { m.style.display = "none"; });
    m.querySelector("#ttWaOpen").addEventListener("click", function () {
      const msg = m.querySelector("#ttWaText").value || "";
      copyToClipboard(msg);
      let ph = String(m.querySelector("#ttWaPhone").value || "").replace(/\D/g, "");
      if (ph.length === 11 && ph.charAt(0) === "0") ph = "90" + ph.slice(1);
      else if (ph.length === 10) ph = "90" + ph;
      const enc = encodeURIComponent(msg);
      toast("Mesaj panoya kopyalandı", 2000);
      window.location.href = ph
        ? "https://api.whatsapp.com/send?phone=" + ph + "&text=" + enc
        : "https://api.whatsapp.com/send?text=" + enc;
    });
    m.querySelector("#ttWaSent").addEventListener("click", async function () {
      const btn = m.querySelector("#ttWaSent");
      const ord = state.selectedOrder;
      if (!ord) return;
      btn.disabled = true;
      btn.textContent = "Kaydediliyor...";
      try {
        await markWaSent(ord);
        const no = getNo(ord);
        ord.whatsapp_durumu = "Gönderildi";
        state.orders = state.orders.filter(function (x) { return getNo(x) !== no; });
        m.style.display = "none";
        refreshAll();
        toast("Gönderildi olarak işaretlendi", 2000);
      } catch (err) {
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
    m.querySelector("#ttWaTitle").textContent = "#" + getNo(order) + " - " + getAd(order);
    m.querySelector("#ttWaPhone").value = getTel10(order);
    m.querySelector("#ttWaText").value = getWaTemplate(order);
    m.style.display = "flex";
  }

  /* ---------- Ekrandaki mevcut kartlari baglama ---------- */
  function allLeaves() {
    return Array.prototype.slice.call(document.body.querySelectorAll("*")).filter(function (e) {
      return e.children.length === 0 && e.tagName !== "SCRIPT" && e.tagName !== "STYLE" && !e.closest("[data-titan-ui]");
    });
  }

  const CHIPS = [
    ["yola çıkanlar", "kargoda", "digit"],
    ["sorunlu", "sorunlu", "digit"],
    ["köy", "koy", "digit"],
    ["iade riski", "iade_risk", "digit"],
    ["teslim mesajı", "teslim_edildi", "digit"],
    ["iade", "iade", "digit"],
    ["genel", "all", "tumu"],
    ["sağlık", "health", "ok"]
  ];
  const CHIP_LABELS = CHIPS.map(function (c) { return c[0]; });

  function valueTest(kind) {
    if (kind === "digit") return function (t) { return /^\d+$/.test(String(t).trim()); };
    if (kind === "tumu") return function (t) { return norm(t) === "tümü"; };
    return function (t) { const n = norm(t); return n === "ok" || n === "yok" || n === "hata"; };
  }

  function findValue(label, test, guardChips) {
    let a = label.parentElement;
    for (let i = 0; i < 3 && a && a !== document.body; i++) {
      const leaves = Array.prototype.slice.call(a.querySelectorAll("*")).filter(function (e) {
        return e !== label && e.children.length === 0;
      });
      if (guardChips) {
        const others = leaves.filter(function (e) {
          const n = norm(e.textContent);
          return n !== norm(label.textContent) && CHIP_LABELS.indexOf(n) >= 0;
        });
        if (others.length) break;
      }
      const hit = leaves.filter(function (e) { return test(e.textContent); });
      if (hit.length) return { box: a, leaf: hit[0] };
      a = a.parentElement;
    }
    return { box: label.parentElement, leaf: null };
  }

  function bindCoreRefs() {
    const leaves = allLeaves();
    refs.stats = {};
    refs.queue = {};
    refs.tabs = {};

    const header = leaves.filter(function (l) { return norm(l.textContent) === "telegram komuta kuyrukları"; })[0];
    let section = null;
    if (header) {
      const probe = leaves.filter(function (l) { return norm(l.textContent) === "yola çıkanlar"; })[0];
      section = header.parentElement;
      while (section && section !== document.body && probe && !section.contains(probe)) section = section.parentElement;
      if (section === document.body) section = null;
    }

    function pick(label, inSection) {
      const m = leaves.filter(function (l) { return norm(l.textContent) === label; });
      if (!m.length) return null;
      if (section) {
        const a = m.filter(function (l) { return section.contains(l); });
        const b = m.filter(function (l) { return !section.contains(l); });
        return inSection ? (a[0] || null) : (b[0] || null);
      }
      return inSection ? m[m.length - 1] : m[0];
    }

    [["toplam", "total"], ["yola çıkan", "yola"], ["sorunlu", "sorun"]].forEach(function (p) {
      const lab = pick(p[0], false);
      if (!lab) return;
      const v = findValue(lab, valueTest("digit"), false);
      if (v.leaf) refs.stats[p[1]] = v.leaf;
    });

    CHIPS.forEach(function (c) {
      const lab = pick(c[0], true);
      if (!lab) return;
      const v = findValue(lab, valueTest(c[2]), true);
      let el = v.box || lab.parentElement || lab;
      const clickable = el.closest("button, a, [role=button]");
      if (clickable) el = clickable;
      el.setAttribute("data-titan-queue", c[1]);
      el.style.cursor = "pointer";
      refs.queue[c[1]] = { el: el, leaf: v.leaf };
    });

    [["çekirdek", "core"], ["kuyruklar", "queue"], ["raporlar", "reports"], ["ayarlar", "settings"]].forEach(function (p) {
      const m = leaves.filter(function (l) { return norm(l.textContent) === p[0]; });
      if (!m.length) return;
      let el = m[m.length - 1];
      while (el.parentElement && el.parentElement !== document.body && norm(el.parentElement.textContent) === p[0]) {
        el = el.parentElement;
      }
      el.setAttribute("data-titan-tab", p[1]);
      refs.tabs[p[1]] = el;
    });
    if (refs.tabs.queue) {
      try { refs.baseColor = window.getComputedStyle(refs.tabs.queue).color; } catch (_) {}
    }
    refs.bound = true;
  }

  function setLeaf(leaf, val) { if (leaf) leaf.textContent = String(val); }

  function updateCoreCards() {
    if (!refs.bound || (!refs.stats.total && !Object.keys(refs.queue).length)) bindCoreRefs();
    const s = state.summary || {};
    const c = counts();
    setLeaf(refs.stats.total, s.total ?? state.orders.length);
    setLeaf(refs.stats.yola, s.yola_cikan ?? c.kargoda);
    setLeaf(refs.stats.sorun, s.sorunlu ?? c.sorunlu);
    const map = { kargoda: c.kargoda, sorunlu: c.sorunlu, koy: c.koy, iade_risk: c.iade_risk, teslim_edildi: c.teslim_edildi, iade: c.iade };
    Object.keys(map).forEach(function (k) {
      if (refs.queue[k]) setLeaf(refs.queue[k].leaf, map[k]);
    });
    if (refs.queue.health) setLeaf(refs.queue.health.leaf, state.connected === false ? "YOK" : "OK");
  }

  /* ---------- Alt sekmeler ve katman ---------- */
  function setActiveTab(key) {
    Object.keys(refs.tabs).forEach(function (k) {
      const el = refs.tabs[k];
      if (key === "core") {
        if (el.__ttStyled) {
          el.style.removeProperty("background");
          el.style.removeProperty("color");
          el.__ttStyled = false;
        }
      } else {
        el.__ttStyled = true;
        if (k === key) {
          el.style.setProperty("background", "rgba(0,230,200,0.14)");
          el.style.setProperty("color", "#22d3ee");
        } else {
          el.style.setProperty("background", "transparent");
          el.style.setProperty("color", refs.baseColor || "#94a3b8");
        }
      }
    });
  }

  function lca(a, b) {
    let x = a;
    while (x && !x.contains(b)) x = x.parentElement;
    return x;
  }

  function positionOverlay() {
    const ov = document.getElementById("titanOverlay");
    if (!ov) return;
    let top = window.innerHeight - 80;
    const t = refs.tabs;
    if (t.core && t.settings) {
      const box = lca(t.core, t.settings);
      const r = (box && box !== document.body && box !== document.documentElement)
        ? box.getBoundingClientRect() : t.core.getBoundingClientRect();
      if (r && r.top > 100) top = r.top - 6;
    }
    ov.style.bottom = Math.max(0, window.innerHeight - top) + "px";
  }

  function ensureOverlay() {
    let ov = document.getElementById("titanOverlay");
    if (ov) return ov;
    ov = document.createElement("div");
    ov.id = "titanOverlay";
    ov.setAttribute("data-titan-ui", "1");
    document.body.appendChild(ov);

    ov.addEventListener("click", function (e) {
      const t = e.target.closest("button, [data-c]");
      if (!t) return;
      if (t.getAttribute("data-c")) {
        state.category = t.getAttribute("data-c");
        updateQueue();
        return;
      }
      if (t.classList.contains("tt-wa")) {
        const no = decodeURIComponent(t.getAttribute("data-no") || "");
        const ord = state.orders.filter(function (x) { return getNo(x) === no; })[0] || { siparis_no: no };
        openWaModal(ord);
        return;
      }
      switch (t.id) {
        case "ttAll": markAllClick(t); break;
        case "ttRefresh": loadData(true); break;
        case "ttMorning": morningReport(); break;
        case "ttExcel": exportCsv(); break;
        case "ttSave": saveSettings(); break;
        case "ttReset": resetSettings(); break;
        case "ttTest": testSettings(); break;
        default: break;
      }
    });
    ov.addEventListener("input", function (e) {
      const t = e.target;
      if (t.id === "ttSearch") { state.search = t.value || ""; updateQueue(); }
      else if (t.id === "ttDate") { state.dateIso = t.value || ""; updateQueue(); }
    });
    ov.addEventListener("change", function (e) {
      if (e.target.id === "ttDate") { state.dateIso = e.target.value || ""; updateQueue(); }
    });
    return ov;
  }

  function showOverlay(view) {
    const ov = ensureOverlay();
    if (!refs.bound) bindCoreRefs();
    state.view = view;
    positionOverlay();
    ov.style.display = "block";
    if (view === "queue") buildQueue();
    else if (view === "reports") buildReports();
    else if (view === "settings") buildSettings();
    setActiveTab(view);
    ov.scrollTop = 0;
  }
  function hideOverlay() {
    const ov = document.getElementById("titanOverlay");
    if (ov) ov.style.display = "none";
    state.view = "core";
    setActiveTab("core");
  }
  function goTab(key) {
    if (key === "core") hideOverlay();
    else showOverlay(key);
  }
  function openQueueKey(key) {
    if (key === "health") { showOverlay("reports"); return; }
    state.category = key;
    showOverlay("queue");
  }

  function buildQueue() {
    const ov = ensureOverlay();
    ov.innerHTML = '<div class="tt-h">Kuyruklar</div>' +
      '<div class="tt-chips" id="ttCats"></div>' +
      '<div class="tt-row" style="margin-top:10px">' +
      '<input id="ttSearch" class="tt-in" type="search" placeholder="Sipariş no, müşteri, KP, telefon" value="' + esc(state.search) + '">' +
      '<input id="ttDate" class="tt-in" type="date" value="' + esc(state.dateIso) + '" style="max-width:150px">' +
      '</div>' +
      '<div class="tt-row" style="justify-content:space-between;margin:10px 0">' +
      '<span id="ttWait" class="tt-muted" style="font-weight:700">Bekleyen: 0</span>' +
      '<button type="button" id="ttAll" class="tt-btn green">Tümüne Mesaj Attım</button></div>' +
      '<div id="ttList"></div>';
    updateQueue();
  }

  function updateQueue() {
    const ov = document.getElementById("titanOverlay");
    if (!ov || state.view !== "queue") return;
    const c = counts();
    const catsEl = ov.querySelector("#ttCats");
    if (catsEl) {
      catsEl.innerHTML = CATS.map(function (k) {
        return '<button type="button" data-c="' + k[0] + '" class="tt-chip' + (state.category === k[0] ? " on" : "") + '">' +
          esc(k[1]) + " " + (c[k[0]] ?? 0) + "</button>";
      }).join("");
    }
    const list = getFilteredOrders();
    const wait = ov.querySelector("#ttWait");
    if (wait) wait.textContent = "Bekleyen: " + list.length;
    const listEl = ov.querySelector("#ttList");
    if (!listEl) return;
    if (!list.length) {
      listEl.innerHTML = '<div class="tt-empty">Mesaj bekleyen sipariş yok.</div>';
      return;
    }
    let html = list.slice(0, 150).map(function (o) {
      const no = getNo(o);
      const kp = getKp(o);
      const tel = getTel10(o);
      const tarih = getTarih(o);
      const durum = getDurum(o) || "Kargoda";
      const sub = [kp, tel, tarih].filter(Boolean).join(" - ");
      return '<div class="tt-ord"><div style="min-width:0;flex:1">' +
        '<div class="tt-ord-t">' + esc(no) + " - " + esc(getAd(o)) + "</div>" +
        '<div class="tt-muted" style="font-size:11px;margin-top:2px">' + esc(sub) + "</div></div>" +
        '<div style="display:flex;align-items:center;gap:6px">' +
        '<button type="button" class="tt-wa" data-no="' + encodeURIComponent(no) + '">WA</button>' +
        '<span class="tt-pill">' + esc(durum) + "</span></div></div>";
    }).join("");
    if (list.length > 150) html += '<div class="tt-muted" style="text-align:center;padding:6px">İlk 150 sipariş gösteriliyor</div>';
    listEl.innerHTML = html;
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
      const res = await Promise.allSettled(chunk.map(function (o) { return markWaSent(o); }));
      res.forEach(function (r, j) {
        if (r.status === "fulfilled") {
          ok++;
          done.add(getNo(chunk[j]));
          chunk[j].whatsapp_durumu = "Gönderildi";
        } else {
          fail++;
        }
      });
    }
    state.orders = state.orders.filter(function (o) { return !done.has(getNo(o)); });
    btn.disabled = false;
    btn.textContent = "Tümüne Mesaj Attım";
    refreshAll();
    if (fail) speak(ok + " sipariş gönderildi olarak işaretlendi, " + fail + " tanesi bildirilemedi ve listede kaldı.");
    else speak(ok + " sipariş gönderildi olarak işaretlendi. Mesaj bekleyen diğer siparişler listede kaldı.");
  }

  function buildReports() {
    const ov = ensureOverlay();
    const c = counts();
    const s = state.summary || {};
    const boxes = [
      ["Toplam", s.total ?? state.orders.length],
      ["Mesaj Bekleyen", c.all],
      ["Kargoda", s.yola_cikan ?? c.kargoda],
      ["Sorunlu", s.sorunlu ?? c.sorunlu],
      ["Köy Dağıtımı", c.koy],
      ["Teslim Edildi", c.teslim_edildi],
      ["Bekleniyor", c.bekleniyor],
      ["Hazırlanıyor", c.hazirlaniyor],
      ["İade", c.iade],
      ["İade Riski", s.iade_riski ?? c.iade_risk]
    ];
    const upd = state.lastUpdate
      ? pad2(state.lastUpdate.getHours()) + ":" + pad2(state.lastUpdate.getMinutes()) + ":" + pad2(state.lastUpdate.getSeconds())
      : "-";
    ov.innerHTML = '<div class="tt-h">Raporlar</div>' +
      '<div class="tt-grid">' + boxes.map(function (b) {
        return '<div class="tt-box"><div class="tt-muted">' + esc(b[0]) + '</div><div class="tt-num">' + esc(b[1]) + "</div></div>";
      }).join("") + "</div>" +
      '<div class="tt-h" style="margin-top:16px">Sağlık</div>' +
      '<div class="tt-box" style="text-align:left">' +
      "<div>Bağlantı: <b>" + (state.connected === false ? "YOK" : (state.connected ? "OK" : "-")) + "</b></div>" +
      "<div>Son güncelleme: <b>" + esc(upd) + "</b></div>" +
      '<div style="word-break:break-all">API: <b>' + esc(state.apiBase) + "</b></div></div>" +
      '<div class="tt-row" style="margin-top:12px;flex-wrap:wrap">' +
      '<button type="button" id="ttRefresh" class="tt-btn blue" style="flex:1">Yenile</button>' +
      '<button type="button" id="ttMorning" class="tt-btn" style="flex:1">Sabah Raporu</button>' +
      '<button type="button" id="ttExcel" class="tt-btn" style="flex:1">Excel</button></div>';
  }

  function buildSettings() {
    const ov = ensureOverlay();
    ov.innerHTML = '<div class="tt-h">Ayarlar</div>' +
      '<label class="tt-muted">API adresi</label>' +
      '<input id="ttApiBase" class="tt-in" type="text" value="' + esc(state.apiBase) + '" style="margin:4px 0 10px">' +
      '<label class="tt-muted">API anahtarı</label>' +
      '<input id="ttApiKey" class="tt-in" type="text" value="' + esc(state.apiKey) + '" style="margin:4px 0 12px">' +
      '<div class="tt-row" style="flex-wrap:wrap">' +
      '<button type="button" id="ttSave" class="tt-btn green" style="flex:1">Kaydet</button>' +
      '<button type="button" id="ttTest" class="tt-btn blue" style="flex:1">Bağlantıyı Test Et</button>' +
      '<button type="button" id="ttReset" class="tt-btn" style="flex:1">Varsayılan</button></div>';
  }
  function saveSettings() {
    const b = (document.getElementById("ttApiBase").value || "").trim();
    const k = (document.getElementById("ttApiKey").value || "").trim();
    state.apiBase = b || API_BASE_DEFAULT;
    state.apiKey = k || API_KEY_DEFAULT;
    lsSet("titan_api_base", state.apiBase);
    lsSet("titan_api_key", state.apiKey);
    toast("Ayarlar kaydedildi", 2000);
    loadData(true);
  }
  function resetSettings() {
    state.apiBase = API_BASE_DEFAULT;
    state.apiKey = API_KEY_DEFAULT;
    lsSet("titan_api_base", state.apiBase);
    lsSet("titan_api_key", state.apiKey);
    buildSettings();
    toast("Varsayılan ayarlar yüklendi", 2000);
  }
  async function testSettings() {
    const prevBase = state.apiBase;
    const prevKey = state.apiKey;
    state.apiBase = (document.getElementById("ttApiBase").value || "").trim() || API_BASE_DEFAULT;
    state.apiKey = (document.getElementById("ttApiKey").value || "").trim() || API_KEY_DEFAULT;
    toast("Test ediliyor...", 1500);
    try {
      await callApi("/api/summary");
      toast("Bağlantı başarılı", 3000);
    } catch (err) {
      toast("Bağlantı başarısız: " + (err && err.message ? err.message : "ağ hatası"), 4000);
    }
    state.apiBase = prevBase;
    state.apiKey = prevKey;
  }

  function refreshAll() {
    updateCoreCards();
    if (state.view === "queue") updateQueue();
    else if (state.view === "reports") buildReports();
  }

  /* ---------- Tiklama yonetimi ---------- */
  const ACTIONS = {
    "kaç sipariş": function () { answerVoice("kaç sipariş"); },
    "sorunlu var mı": function () { answerVoice("sorunlu var mı"); },
    "iade riski": function () { answerVoice("iade riski"); },
    "tekrar oku": function () { speak(state.lastReply || "Hazırım."); },
    "hızlı tarama": function () { runBot("quick"); },
    "tarama tümü": function () { runBot("all"); },
    "durdur": stopBot,
    "yenile": function () { loadData(true); },
    "tarih filtre": openDateFilter,
    "sabah": morningReport,
    "excel": exportCsv
  };
  const TAB_TEXT = { "çekirdek": "core", "kuyruklar": "queue", "raporlar": "reports", "ayarlar": "settings" };

  function stopEvt(e) { e.preventDefault(); e.stopPropagation(); }

  function isOrb(t) {
    let cur = t;
    for (let i = 0; i < 5 && cur && cur !== document.body; i++) {
      if (cur.closest && cur.closest("[data-titan-tab]")) return false;
      const sig = (cur.id || "") + " " + (typeof cur.className === "string" ? cur.className : "");
      if (/orb|core|cekirdek|mic|konus|voice|pulse|ring/i.test(sig)) {
        const r = cur.getBoundingClientRect();
        if (r.width >= 80 && r.width <= 460 && Math.abs(r.width - r.height) <= 60) return true;
      }
      cur = cur.parentElement;
    }
    return false;
  }

  function handleClick(e) {
    const t = e.target;
    if (!t || !t.closest) return;
    if (t.closest("[data-titan-ui]")) return;

    const qEl = t.closest("[data-titan-queue]");
    if (qEl) { stopEvt(e); openQueueKey(qEl.getAttribute("data-titan-queue")); return; }

    const tabEl = t.closest("[data-titan-tab]");
    if (tabEl) { stopEvt(e); goTab(tabEl.getAttribute("data-titan-tab")); return; }

    const b = t.closest("button, a");
    if (b && norm(b.textContent) === "wa") {
      stopEvt(e);
      let cur = b.parentElement;
      let raw = "";
      for (let i = 0; i < 6 && cur; i++) {
        if (/\bKP\d{5,}\b/i.test(cur.innerText || "")) { raw = cur.innerText; break; }
        cur = cur.parentElement;
      }
      const noM = raw.match(/\b(\d{3,6})\b/);
      const kpM = raw.match(/\b(KP\d+)\b/i);
      const telM = raw.replace(/\s+/g, "").match(/(?:90)?(5\d{9})/);
      const found = state.orders.filter(function (x) { return getNo(x) === (noM ? noM[1] : ""); })[0];
      openWaModal(found || {
        siparis_no: noM ? noM[1] : "",
        musteri: "Müşterimiz",
        kp: kpM ? kpM[1] : "",
        telefon: telM ? telM[1] : "",
        durum: raw
      });
      return;
    }

    let cur2 = t;
    for (let i = 0; i < 5 && cur2 && cur2 !== document.body; i++) {
      const n = norm(cur2.textContent);
      if (n && n.length <= 30) {
        if (TAB_TEXT[n]) { stopEvt(e); goTab(TAB_TEXT[n]); return; }
        if (ACTIONS[n]) { stopEvt(e); ACTIONS[n](); return; }
      }
      cur2 = cur2.parentElement;
    }

    if (isOrb(t)) { stopEvt(e); listen(); }
  }

  function onClick(e) {
    try { handleClick(e); } catch (err) { try { console.error(err); } catch (_) {} }
  }
  document.addEventListener("click", onClick, true);

  /* ---------- Stil ---------- */
  function injectStyles() {
    if (document.getElementById("titanStyles")) return;
    const st = document.createElement("style");
    st.id = "titanStyles";
    st.textContent = [
      "#titanOverlay{position:fixed;left:0;right:0;top:0;bottom:80px;z-index:40;display:none;overflow-y:auto;-webkit-overflow-scrolling:touch;background:#061218;color:#e6f7f5;padding:calc(env(safe-area-inset-top,0px) + 14px) 14px 14px;box-sizing:border-box;font-family:inherit;}",
      ".tt-h{font-size:15px;font-weight:800;letter-spacing:.5px;color:#9fb3bd;margin:4px 0 10px;text-transform:uppercase;}",
      ".tt-muted{color:#94a3b8;font-size:12px;}",
      ".tt-row{display:flex;gap:8px;align-items:center;}",
      ".tt-in{width:100%;box-sizing:border-box;background:#050f12;color:#e6f7f5;border:1px solid #1b3f47;border-radius:10px;padding:10px;font-size:13px;font-family:inherit;}",
      ".tt-chips{display:flex;flex-wrap:wrap;gap:6px;}",
      ".tt-chip{padding:7px 11px;border-radius:999px;font-size:12px;font-weight:700;border:1px solid #1e3f47;background:#071317;color:#cbd5e1;}",
      ".tt-chip.on{border-color:#22d3ee;color:#22d3ee;}",
      ".tt-btn{background:#0f292e;color:#e6f7f5;border:1px solid #1e4d57;border-radius:10px;padding:10px 12px;font-size:13px;font-weight:800;}",
      ".tt-btn.green{background:#16a34a;border-color:#16a34a;color:#fff;}",
      ".tt-btn.blue{background:#0284c7;border-color:#0284c7;color:#fff;}",
      ".tt-btn:disabled{opacity:.6;}",
      ".tt-ord{display:flex;justify-content:space-between;align-items:center;gap:8px;background:#09171b;border:1px solid #16333a;border-radius:12px;padding:10px 12px;margin-bottom:8px;}",
      ".tt-ord-t{font-weight:700;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}",
      ".tt-wa{background:#0f292e;color:#38bdf8;border:1px solid #1e4d57;border-radius:8px;padding:7px 12px;font-weight:800;font-size:12px;}",
      ".tt-pill{background:#0d2630;color:#7dd3fc;border:1px solid #194454;border-radius:999px;padding:4px 9px;font-size:11px;font-weight:700;max-width:110px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}",
      ".tt-empty{padding:18px;text-align:center;color:#94a3b8;font-size:13px;}",
      ".tt-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px;}",
      ".tt-box{background:#09171b;border:1px solid #16333a;border-radius:12px;padding:12px;text-align:center;}",
      ".tt-num{font-size:24px;font-weight:800;color:#22d3ee;margin-top:4px;}",
      ".tt-modal{position:fixed;left:0;right:0;top:0;bottom:0;background:rgba(0,0,0,.82);z-index:99999;display:none;align-items:center;justify-content:center;padding:14px;box-sizing:border-box;}",
      ".tt-modal-box{width:100%;max-width:420px;background:#08161a;color:#e6f7f5;border:1px solid #1b3f47;border-radius:14px;padding:14px;box-sizing:border-box;max-height:92vh;overflow-y:auto;}",
      ".tt-x{background:#132b31;color:#fff;border:none;border-radius:8px;padding:5px 12px;}",
      "#titanToast{position:fixed;left:14px;right:14px;bottom:100px;z-index:100000;display:none;background:#0b2a31;color:#e6f7f5;border:1px solid #22d3ee;border-radius:12px;padding:10px 14px;font-size:13px;text-align:center;}"
    ].join("\n");
    document.head.appendChild(st);
  }

  /* ---------- Baslangic ---------- */
  function init() {
    injectStyles();
    bindCoreRefs();
    ensureWaModal();
    ensureOverlay();
    window.addEventListener("resize", positionOverlay);
    if ("speechSynthesis" in window) {
      try { window.speechSynthesis.getVoices(); } catch (_) {}
    }
    loadData(false);
    setInterval(function () {
      if (!document.hidden) loadData(false);
    }, 60000);
  }

  window.titanRefresh = function () { loadData(true); };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
