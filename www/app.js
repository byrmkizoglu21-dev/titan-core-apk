const state = {
  theme: localStorage.getItem("titan_theme") || "cyan",
  apiBase: localStorage.getItem("titan_api_base") || "http://93.177.102.148:5000",
  apiKey: localStorage.getItem("titan_api_key") || "titan1234",
  persona: localStorage.getItem("titan_persona") || "nova",
  voiceName: localStorage.getItem("titan_voice_name") || "",
  rate: parseFloat(localStorage.getItem("titan_rate") || "1.02"),
  pitch: parseFloat(localStorage.getItem("titan_pitch") || "1.05"),
  demoMode: localStorage.getItem("titan_demo") === "true",
  queue: "all",
  summary: { total: 0, yola_cikan: 0, sorunlu: 0, koy: 0, iade_riski: 0, teslim: 0, iade: 0 },
  orders: [],
  lastSpeech: ""
};

function logMsg(msg) {
  const box = document.getElementById("logBox");
  if (!box) return;
  const time = new Date().toLocaleTimeString("tr-TR", { hour12: false });
  const line = document.createElement("div");
  line.textContent = `[${time}] ${msg}`;
  box.prepend(line);
}

function playTone(freq = 680, dur = 0.08) {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    gain.gain.setValueToTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueToTime(0.0001, ctx.currentTime + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + dur);
  } catch (e) {}
}

function setTheme(name) {
  state.theme = name;
  localStorage.setItem("titan_theme", name);
  if (name === "cyan") document.documentElement.removeAttribute("data-theme");
  else document.documentElement.setAttribute("data-theme", name);
  document.querySelectorAll(".theme-card").forEach(el => {
    el.classList.toggle("active", el.dataset.themeVal === name);
  });
  playTone(760, 0.07);
  logMsg(`Tema aktif edildi: ${name}`);
}

function switchTab(tab) {
  document.querySelectorAll(".view").forEach(v => v.classList.remove("active"));
  document.querySelectorAll(".nav-btn").forEach(b => b.classList.remove("active"));
  document.getElementById(`view-${tab}`).classList.add("active");
  document.querySelector(`.nav-btn[data-tab="${tab}"]`).classList.add("active");
}

function openQueue(q) {
  state.queue = q;
  const labels = {
    all: "Genel / Tümü",
    yola_cikan: "Yola Çıkanlar",
    sorunlu: "Sorunlu Siparişler",
    koy: "Köy Dağıtımı",
    iade_riski: "İade Riski",
    teslim: "Teslim Mesajı",
    iade: "İade"
  };
  document.getElementById("queueHeader").textContent = `Kuyruk: ${labels[q] || q}`;
  switchTab("queues");
  renderOrders();
}

function headers() {
  const key = (state.apiKey || "titan1234").trim();
  return {
    "Content-Type": "application/json",
    "X-API-Key": key,
    "X-API-Token": key,
    "X-Titan-Key": key
  };
}

async function apiGet(path) {
  if (state.demoMode) {
    if (path === "/api/summary") {
      return { total: 48, yola_cikan: 31, sorunlu: 3, koy: 4, iade_riski: 2, teslim: 16, iade: 1 };
    }
    return [
      { id: "SP-901", customer: "Ahmet Yılmaz", phone: "0532 000 00 01", status: "Sorunlu", queue: "sorunlu", kp: "KP270198201" },
      { id: "SP-902", customer: "Elif Demir", phone: "0533 000 00 02", status: "İade Riski", queue: "iade_riski", kp: "KP270198202" },
      { id: "SP-903", customer: "Mert Kaya", phone: "0534 000 00 03", status: "Yola Çıktı", queue: "yola_cikan", kp: "KP270198203" },
      { id: "SP-904", customer: "Zeynep Arslan", phone: "0535 000 00 04", status: "Köy", queue: "koy", kp: "KP270198204" }
    ];
  }
  const base = (state.apiBase || "http://93.177.102.148:5000").replace(/\/+$/, "");
  const res = await fetch(`${base}${path}`, {
    method: "GET",
    headers: headers(),
    cache: "no-store"
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => "");
    throw new Error(`HTTP ${res.status} ${txt.slice(0, 80)}`);
  }
  return await res.json();
}

async function refreshAll() {
  try {
    const s = await apiGet("/api/summary");
    state.summary = { ...state.summary, ...s };
    const o = await apiGet("/api/orders").catch(() => []);
    state.orders = Array.isArray(o) ? o : (o.orders || []);
    document.getElementById("connDot").style.background = "var(--ok)";
    document.getElementById("connStatus").textContent = state.demoMode
      ? "DEMO VERİ AKTİF"
      : `${state.apiBase.replace(/^https?:\/\//, "")} • BAĞLI`;
    logMsg(`Senkron tamam: Toplam ${state.summary.total}, Sorunlu ${state.summary.sorunlu}`);
  } catch (e) {
    document.getElementById("connDot").style.background = "var(--bad)";
    document.getElementById("connStatus").textContent = "BAĞLANTI BEKLENİYOR";
    logMsg(`API uyarısı (${e.name || "Error"}): ${e.message || e} -> ${state.apiBase}`);
  }
  renderSummary();
  renderOrders();
  renderCharts();
}

function renderSummary() {
  const s = state.summary;
  document.getElementById("cnt-total").textContent = s.total ?? 0;
  document.getElementById("cnt-yola").textContent = s.yola_cikan ?? 0;
  document.getElementById("cnt-sorunlu").textContent = s.sorunlu ?? 0;
  document.getElementById("q-yola").textContent = s.yola_cikan ?? 0;
  document.getElementById("q-sorunlu").textContent = s.sorunlu ?? 0;
  document.getElementById("q-koy").textContent = s.koy ?? 0;
  document.getElementById("q-risk").textContent = s.iade_riski ?? 0;
  document.getElementById("q-teslim").textContent = s.teslim ?? 0;
  document.getElementById("q-iade").textContent = s.iade ?? 0;
}

function renderOrders() {
  const qTerm = (document.getElementById("searchInput").value || "").toLowerCase().trim();
  const dateFilter = (document.getElementById("dateFilterInput")?.value || "").trim();
  const list = document.getElementById("ordersList");
  const filtered = state.orders.filter(item => {
    const blob = JSON.stringify(item).toLowerCase();
    const matchQueue = state.queue === "all" || blob.includes(state.queue.replace("_", " ")) || blob.includes(state.queue);
    const matchSearch = !qTerm || blob.includes(qTerm);
    const matchDate = !dateFilter || blob.includes(dateFilter);
    return matchQueue && matchSearch && matchDate;
  });

  if (!filtered.length) {
    list.innerHTML = `<div class="order-item"><span>Bu filtrede kayıt bulunamadı.</span></div>`;
    return;
  }

  list.innerHTML = filtered.slice(0, 50).map(o => {
    const phone = (o.phone || o.telefon || "").replace(/\D/g, "");
    const waPhone = phone.startsWith("0") ? "9" + phone : phone;
    const waLink = waPhone ? `<a class="chip" style="text-decoration:none" href="https://wa.me/${waPhone}" target="_blank">WA</a>` : "";
    return `
      <div class="order-item">
        <div>
          <b>${o.id || o.siparis_no || "Sipariş"}</b> • ${o.customer || o.musteri || ""}<br/>
          <span style="color:var(--muted)">${o.kp || o.kargo_no || ""} • ${o.phone || o.telefon || ""}</span>
        </div>
        <div style="display:flex;align-items:center;gap:6px;">
          ${waLink}
          <span class="badge">${o.status || o.durum || "Kayıt"}</span>
        </div>
      </div>
    `;
  }).join("");
}

function renderCharts() {
  const s = state.summary;
  const items = [
    ["Yola Çıkan", s.yola_cikan || 0],
    ["Sorunlu", s.sorunlu || 0],
    ["Köy", s.koy || 0],
    ["İade Riski", s.iade_riski || 0],
    ["Teslim Mesajı", s.teslim || 0],
    ["İade", s.iade || 0]
  ];
  const maxVal = Math.max(1, ...items.map(x => x[1]));
  document.getElementById("barsBox").innerHTML = items.map(([label, val]) => {
    const pct = Math.min(100, Math.round((val / maxVal) * 100));
    return `
      <div>
        <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:4px;">
          <span>${label}</span><b>${val}</b>
        </div>
        <div style="height:8px;border-radius:999px;background:rgba(255,255,255,0.08);overflow:hidden;">
          <div style="width:${pct}%;height:100%;background:linear-gradient(90deg,var(--accent),var(--accent-2));"></div>
        </div>
      </div>
    `;
  }).join("");

  const total = Math.max(1, s.total || 1);
  const okPct = Math.round(((s.yola_cikan || 0) / total) * 100);
  const badPct = Math.round((((s.sorunlu || 0) + (s.iade_riski || 0)) / total) * 100);
  document.getElementById("healthStats").innerHTML = `
    <div style="font-size:12px;line-height:1.6;">
      <div>• Aktif Yola Çıkan Oranı: <b>%${okPct}</b></div>
      <div>• Risk & Sorunlu Oranı: <b style="color:var(--bad)">%${badPct}</b></div>
      <div>• Zamanlayıcı: <b>Sabah 09:00 | Excel Paz 20:00</b></div>
    </div>
  `;
}

async function triggerScan(mod) {
  playTone(880, 0.1);
  logMsg(`Tarama komutu gönderildi (${mod})`);
  if (!state.demoMode) {
    try {
      const base = (state.apiBase || "http://93.177.102.148:5000").replace(/\/+$/, "");
      await fetch(`${base}/api/run-bot`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ mod })
      });
    } catch (e) {
      logMsg(`Tarama uyarısı: ${e.message}`);
    }
  }
  speak(`${mod === "hizli" ? "Hızlı tarama" : "Tüm siparişler için tam tarama"} başlatıldı.`);
}

async function stopBot() {
  playTone(320, 0.14);
  logMsg("Bot durdurma komutu gönderildi");
  if (!state.demoMode) {
    try {
      const base = (state.apiBase || "http://93.177.102.148:5000").replace(/\/+$/, "");
      await fetch(`${base}/api/stop-bot`, { method: "POST", headers: headers() });
    } catch (e) {
      logMsg(`Durdurma uyarısı: ${e.message}`);
    }
  }
  speak("Aktif tarama işlemi durduruldu.");
}

function readMorningBrief() {
  const s = state.summary;
  const msg = `Günaydın kral. Sabah özetin hazır: Toplam ${s.total || 0} kayıt var. ${s.yola_cikan || 0} sipariş yola çıktı, ${s.sorunlu || 0} sorunlu, ${s.iade_riski || 0} iade riski ve ${s.koy || 0} köy dağıtımı bekliyor.`;
  speak(msg);
}

function checkHealth() {
  const s = state.summary;
  speak(`Sistem sağlığı aktif. Sunucu bağlantısı ${document.getElementById("connStatus").textContent}. Veritabanında ${s.total || 0} kayıt yüklü.`);
  switchTab("reports");
}

function exportCsv() {
  if (!state.orders.length) {
    speak("Dışa aktarılacak sipariş listesi henüz boş.");
    return;
  }
  const keys = Object.keys(state.orders[0]);
  const csv = [keys.join(","), ...state.orders.map(r => keys.map(k => `"${String(r[k] ?? "").replace(/"/g, '""')}"`).join(","))].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `titan_siparisler_${new Date().toISOString().slice(0,10)}.csv`;
  a.click();
  logMsg("Excel/CSV dosyası oluşturuldu");
  speak("Sipariş raporu Excel uyumlu dosya olarak indirildi.");
}

function speak(text) {
  state.lastSpeech = text;
  document.getElementById("assistantReply").innerHTML = text;
  if (!("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text.replace(/<[^>]+>/g, ""));
  utter.lang = "tr-TR";
  utter.rate = state.rate;
  utter.pitch = state.pitch;
  const voices = window.speechSynthesis.getVoices();
  const chosen = voices.find(v => v.name === state.voiceName) || voices.find(v => v.lang && v.lang.toLowerCase().startsWith("tr"));
  if (chosen) utter.voice = chosen;
  const btn = document.getElementById("coreBtn");
  btn.classList.add("speaking");
  utter.onend = () => btn.classList.remove("speaking");
  window.speechSynthesis.speak(utter);
}

function speakLast() { if (state.lastSpeech) speak(state.lastSpeech); }

function applyPersonaPreset() {
  const p = document.getElementById("voicePersona").value;
  const presets = {
    nova: { rate: 1.04, pitch: 1.08 },
    atlas: { rate: 0.94, pitch: 0.84 },
    aura: { rate: 1.12, pitch: 1.16 },
    jarvis: { rate: 1.0, pitch: 0.90 }
  };
  const cfg = presets[p] || presets.nova;
  state.persona = p;
  state.rate = cfg.rate;
  state.pitch = cfg.pitch;
  document.getElementById("rateRange").value = cfg.rate;
  document.getElementById("pitchRange").value = cfg.pitch;
  saveSettings();
}

function testSpeech() {
  speak(`Merhaba kral, ben ${state.persona.toUpperCase()}. Titan Core ses stüdyosu tam kapasite çalışıyor.`);
}

function handleVoiceQuery(q) {
  const text = (q || "").toLowerCase();
  const s = state.summary;
  if (text.includes("sorun")) {
    speak(`Şu an ${s.sorunlu || 0} sorunlu sipariş var. Sorunlu ekranına geçiyorum.`);
    openQueue("sorunlu");
  } else if (text.includes("iade risk")) {
    speak(`İade riskinde ${s.iade_riski || 0} sipariş bulunuyor. İade riski listesini açıyorum.`);
    openQueue("iade_riski");
  } else if (text.includes("köy") || text.includes("koy")) {
    speak(`Köy dağıtımı bekleyen ${s.koy || 0} sipariş var.`);
    openQueue("koy");
  } else if (text.includes("yola")) {
    speak(`Yola çıkan ${s.yola_cikan || 0} sipariş görünüyor.`);
    openQueue("yola_cikan");
  } else if (text.includes("hızlı tarama")) {
    triggerScan("hizli");
  } else if (text.includes("sabah")) {
    readMorningBrief();
  } else {
    speak(`Bugün toplam ${s.total || 0} sipariş, ${s.yola_cikan || 0} yola çıkan ve ${s.sorunlu || 0} sorunlu kayıt mevcut.`);
  }
}

function toggleVoice() {
  playTone(940, 0.08);
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    handleVoiceQuery("Bugün kaç sipariş var?");
    return;
  }
  const btn = document.getElementById("coreBtn");
  const rec = new SR();
  rec.lang = "tr-TR";
  rec.interimResults = false;
  btn.classList.add("listening");
  document.getElementById("coreOrb").textContent = "DİNLİYOR";
  rec.onresult = (ev) => {
    const transcript = ev.results[0][0].transcript;
    logMsg(`Sesli komut: "${transcript}"`);
    handleVoiceQuery(transcript);
  };
  rec.onerror = () => {
    btn.classList.remove("listening");
    document.getElementById("coreOrb").textContent = "KONUŞ";
  };
  rec.onend = () => {
    btn.classList.remove("listening");
    document.getElementById("coreOrb").textContent = "KONUŞ";
  };
  rec.start();
}

function populateVoices() {
  if (!("speechSynthesis" in window)) return;
  const sel = document.getElementById("deviceVoiceSelect");
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return;
  sel.innerHTML = voices.map(v => `<option value="${v.name}">${v.name} (${v.lang})</option>`).join("");
  if (state.voiceName) sel.value = state.voiceName;
}

function saveSettings() {
  state.apiBase = document.getElementById("apiBaseInput").value.trim() || "http://93.177.102.148:5000";
  state.apiKey = (document.getElementById("apiKeyInput").value || "").trim() || "titan1234";
  state.persona = document.getElementById("voicePersona").value;
  state.voiceName = document.getElementById("deviceVoiceSelect").value;
  state.rate = parseFloat(document.getElementById("rateRange").value || "1.02");
  state.pitch = parseFloat(document.getElementById("pitchRange").value || "1.05");
  localStorage.setItem("titan_api_base", state.apiBase);
  localStorage.setItem("titan_api_key", state.apiKey);
  localStorage.setItem("titan_persona", state.persona);
  localStorage.setItem("titan_voice_name", state.voiceName);
  localStorage.setItem("titan_rate", String(state.rate));
  localStorage.setItem("titan_pitch", String(state.pitch));
  logMsg("Ayarlar kaydedildi");
  refreshAll();
}

function toggleDemoMode() {
  state.demoMode = !state.demoMode;
  localStorage.setItem("titan_demo", String(state.demoMode));
  document.getElementById("demoToggleBtn").textContent = state.demoMode ? "Mod: Demo" : "Mod: Canlı";
  document.getElementById("modeBadge").textContent = state.demoMode ? "DEMO" : "CANLI";
  refreshAll();
}

if ("speechSynthesis" in window) {
  window.speechSynthesis.onvoiceschanged = populateVoices;
}

window.addEventListener("DOMContentLoaded", () => {
  document.getElementById("apiBaseInput").value = state.apiBase;
  document.getElementById("apiKeyInput").value = state.apiKey;
  document.getElementById("voicePersona").value = state.persona;
  document.getElementById("rateRange").value = state.rate;
  document.getElementById("pitchRange").value = state.pitch;
  document.getElementById("demoToggleBtn").textContent = state.demoMode ? "Mod: Demo" : "Mod: Canlı";
  document.getElementById("modeBadge").textContent = state.demoMode ? "DEMO" : "CANLI";
  setTheme(state.theme);
  populateVoices();
  refreshAll();
});
function getWaTemplate(order) {
  const no = order.siparis_no || order.id || "";
  const ad = order.musteri || order.customer || "Müşterimiz";
  const kp = order.kp || order.kargo_no || "";
  const durum = (order.durum || order.status || "").toLowerCase();

  if (durum.includes("tamam") || durum.includes("teslim edildi")) {
    return `Merhaba ${ad} 😊\n\n📦 Titan Kılıf Shop siparişiniz teslim edilmiştir. Güle güle kullanın!\n\n❤️ Kılıfınızın fotoğrafını bizimle paylaşır ve Instagram sayfamıza yorum bırakırsanız çok mutlu oluruz.\n📷 Instagram: https://instagram.com/titankilifshop\n\n🙏 Bizi tercih ettiğiniz için teşekkür ederiz!\n*Titan Kılıf Shop*`;
  }

  if (durum.includes("teslim edilemedi") || durum.includes("şube") || durum.includes("sorun") || durum.includes("iade")) {
    return `⚠️ *KARGO TESLİM UYARISI*\nMerhaba ${ad},\n\n📦 *#${no}* numaralı siparişiniz adresinizde bulunamamanız nedeniyle teslim edilememiş ve PTT şubesinde beklemektedir.\n\n🔍 *Takip No:* ${kp}\n⏳ Kargonuzu *3 iş günü içinde* şubeden teslim almanız gerekmektedir. Aksi hâlde gönderi iade edilecektir.\n\n⚠️ *Önemli:* Kişiye özel ürünlerde yasal istisnalar saklı kalmak kaydıyla cayma hakkı bulunmamaktadır. Teslim almamak cayma hakkı oluşturmaz.\n\n🔗 Takip: https://www.ptt.gov.tr/\n*Titan Kılıf Shop*`;
  }

  return `Merhaba ${ad} 😊\n\n📦 *#${no}* numaralı siparişiniz kargoya verildi.\n\n🔍 *Takip No:* ${kp}\n🔗 Takip: https://www.ptt.gov.tr/\n\nBizi tercih ettiğiniz için teşekkür ederiz ❤️\n*Titan Kılıf Shop*`;
}

function speakWithPrefix(text) {
  const msg = `Tabii ki haşmetlim. ${text}`;
  if ("speechSynthesis" in window) {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(msg);
    u.lang = "tr-TR";
    window.speechSynthesis.speak(u);
  }
  return msg;
}

async function markWaSent(order) {
  const no = order.siparis_no || order.id;
  const baseUrl = localStorage.getItem("titan_api_url") || "http://93.177.102.148:5000";
  const apiKey = localStorage.getItem("titan_api_key") || "titan1234";
  await fetch(`${baseUrl}/api/orders/${encodeURIComponent(no)}/wa-sent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-API-Key": apiKey }
  });
}
window.addEventListener("DOMContentLoaded", () => {
  document.addEventListener("click", (e) => {
    const btn = e.target.closest("button, a");
    if (!btn) return;
    const label = (btn.textContent || "").trim().toLowerCase();
    if (label === "wa" || label.includes("whatsapp")) {
      setTimeout(() => {
        const card = btn.closest("[data-order], .order-card, .card, tr, li, div");
        const txt = card ? card.innerText : "";
        const noMatch = txt.match(/\b(\d{4,6})\b/);
        const kpMatch = txt.match(/\b(KP\d+)\b/i);
        const telMatch = txt.match(/\b(5\d{9})\b/);
        const order = {
          siparis_no: noMatch ? noMatch[1] : "",
          musteri: (txt.split("\n")[0] || "").replace(/^\d+\s*[•·-]\s*/, "").trim() || "Müşterimiz",
          kp: kpMatch ? kpMatch[1] : "",
          telefon: telMatch ? telMatch[1] : "",
          durum: txt
        };
        const msg = getWaTemplate(order);
        const ta = document.querySelector("textarea, [data-wa-msg], .wa-message");
        if (ta) {
          ta.value = msg;
          ta.dispatchEvent(new Event("input", { bubbles: true }));
        }
        const box = document.querySelector("[data-wa-box], .wa-template-box, .modal-body");
        if (box && !box.querySelector("#titanWaSentBtn")) {
          const wrap = document.createElement("div");
          wrap.style.marginTop = "10px";
          wrap.innerHTML = `<pre id="titanWaPreview" style="white-space:pre-wrap;font-size:12px;background:#0d171a;padding:10px;border-radius:8px;border:1px solid #1f3a40;">${msg}</pre><button id="titanWaSentBtn" type="button" style="margin-top:8px;width:100%;padding:10px;border-radius:8px;background:#16a34a;color:#fff;font-weight:700;border:none;">✓ Mesaj Gönderdim</button>`;
          box.appendChild(wrap);
          wrap.querySelector("#titanWaSentBtn").addEventListener("click", async () => {
            await markWaSent(order);
            wrap.querySelector("#titanWaSentBtn").textContent = "✓ Gönderildi Olarak İşaretlendi";
          });
        }
      }, 120);
    }
  });
});

if (typeof window.say === "function") {
  const _origSay = window.say;
  window.say = function(t) { return _origSay(speakWithPrefix(t)); };
}
(function () {
  function ensureTitanModal() {
    let m = document.getElementById("titanWaModal");
    if (m) return m;
    m = document.createElement("div");
    m.id = "titanWaModal";
    m.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,.78);z-index:99999;display:none;align-items:center;justify-content:center;padding:16px;";
    m.innerHTML = `<div style="width:100%;max-width:420px;background:#0b1619;color:#e6f7f5;border:1px solid #1e4247;border-radius:14px;padding:16px;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
        <strong id="titanWaTitle">WhatsApp Mesajı</strong>
        <button id="titanWaClose" type="button" style="background:#16292e;color:#fff;border:none;border-radius:8px;padding:4px 10px;">✕</button>
      </div>
      <textarea id="titanWaText" rows="9" style="width:100%;background:#071013;color:#e6f7f5;border:1px solid #1e4247;border-radius:10px;padding:10px;font-size:12px;"></textarea>
      <div style="display:flex;gap:8px;margin-top:10px;">
        <a id="titanWaOpen" target="_blank" style="flex:1;text-align:center;text-decoration:none;background:#0284c7;color:#fff;padding:10px;border-radius:8px;font-weight:700;">WA Aç</a>
        <button id="titanWaMark" type="button" style="flex:1;background:#16a34a;color:#fff;border:none;border-radius:8px;padding:10px;font-weight:700;">✓ Mesaj Gönderdim</button>
      </div>
    </div>`;
    document.body.appendChild(m);
    m.querySelector("#titanWaClose").onclick = () => { m.style.display = "none"; };
    return m;
  }

  document.addEventListener("click", (e) => {
    const btn = e.target.closest("button, a");
    if (!btn || btn.closest("#titanWaModal")) return;
    if ((btn.textContent || "").trim().toLowerCase() === "wa") {
      const card = btn.closest(".order-card, .card, tr, li, div");
      const txt = card ? card.innerText : "";
      const noMatch = txt.match(/\b(\d{4,6})\b/);
      const kpMatch = txt.match(/\b(KP\d+)\b/i);
      const telMatch = txt.match(/\b(5\d{9})\b/);
      const order = {
        siparis_no: noMatch ? noMatch[1] : "",
        musteri: (txt.split("\n")[0] || "").replace(/^\d+\s*[•·-]\s*/, "").trim() || "Müşterimiz",
        kp: kpMatch ? kpMatch[1] : "",
        telefon: telMatch ? telMatch[1] : "",
        durum: txt
      };
      const modal = ensureTitanModal();
      modal.querySelector("#titanWaTitle").textContent = `#${order.siparis_no} • ${order.musteri}`;
      modal.querySelector("#titanWaText").value = getWaTemplate(order);
      const tel = order.telefon ? `90${order.telefon}` : "";
      const msgEnc = encodeURIComponent(modal.querySelector("#titanWaText").value);
      modal.querySelector("#titanWaOpen").href = tel ? `https://wa.me/${tel}?text=${msgEnc}` : `https://wa.me/?text=${msgEnc}`;
      const markBtn = modal.querySelector("#titanWaMark");
      markBtn.textContent = "✓ Mesaj Gönderdim";
      markBtn.onclick = async () => {
        await markWaSent(order);
        markBtn.textContent = "✓ Gönderildi İşaretlendi";
      };
      modal.style.display = "flex";
    }
  }, true);

  if ("speechSynthesis" in window && !window._titanPrefixWrapped) {
    window._titanPrefixWrapped = true;
    const origSpeak = window.speechSynthesis.speak.bind(window.speechSynthesis);
    window.speechSynthesis.speak = function (utt) {
      if (utt && typeof utt.text === "string" && !utt.text.startsWith("Tabii ki haşmetlim")) {
        utt.text = `Tabii ki haşmetlim. ${utt.text}`;
      }
      return origSpeak(utt);
    };
  }
})();
(function () {
  document.addEventListener("click", (e) => {
    const btn = e.target.closest("button, a");
    if (!btn || btn.closest("#titanWaModal")) return;
    if ((btn.textContent || "").trim().toLowerCase() === "wa") {
      setTimeout(() => {
        const modal = document.getElementById("titanWaModal");
        if (!modal) return;
        const allCards = Array.from(document.querySelectorAll("*")).filter((el) => {
          if (el.closest("#titanWaModal")) return false;
          const t = (el.innerText || "").trim();
          return t.includes("WA") && /\bKP\d{8,}\b/i.test(t) && t.length < 450;
        });
        const card = allCards.find((el) => el.contains(btn)) || allCards[0];
        const raw = card ? card.innerText : "";
        const lines = raw.split("\n").map((s) => s.trim()).filter(Boolean);
        const topLine = lines.find((l) => /\d{3,6}/.test(l) && l.toLowerCase() !== "wa") || "";
        const noMatch = topLine.match(/\b(\d{3,6})\b/) || raw.match(/\b(\d{3,6})\b/);
        const kpMatch = raw.match(/\b(KP\d+)\b/i);
        const telDigits = (raw.replace(/\s+/g, "").match(/(?:90)?(5\d{9})/) || [])[1] || "";
        const adPart = topLine.replace(/^\d+\s*[•·-]\s*/, "").replace(/\bWA\b/gi, "").trim() || "Müşterimiz";
        const order = {
          siparis_no: noMatch ? noMatch[1] : "",
          musteri: adPart,
          kp: kpMatch ? kpMatch[1] : "",
          telefon: telDigits,
          durum: raw
        };
        const msg = getWaTemplate(order);
        modal.querySelector("#titanWaTitle").textContent = `#${order.siparis_no} • ${order.musteri}`;
        const ta = modal.querySelector("#titanWaText");
        ta.value = msg;
        const openLink = modal.querySelector("#titanWaOpen");
        openLink.removeAttribute("target");
        openLink.onclick = async (ev) => {
          ev.preventDefault();
          const finalMsg = ta.value;
          try { await navigator.clipboard.writeText(finalMsg); } catch (_) {}
          const phone = order.telefon ? `90${order.telefon}` : "";
          const encoded = encodeURIComponent(finalMsg);
          if (phone) {
            window.location.href = `https://api.whatsapp.com/send?phone=${phone}&text=${encoded}`;
          } else {
            window.location.href = `https://api.whatsapp.com/send?text=${encoded}`;
          }
        };
      }, 60);
    }
  }, true);
})();
