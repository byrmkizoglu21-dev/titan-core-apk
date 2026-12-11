const API_BASE_DEFAULT = "http://93.177.102.148:5000";
const API_KEY_DEFAULT = "titan1234";

const state = {
  apiBase: localStorage.getItem("titan_api_base") || API_BASE_DEFAULT,
  apiKey: localStorage.getItem("titan_api_key") || API_KEY_DEFAULT,
  orders: [],
  summary: {},
  category: "all",
  search: "",
  date: "",
  lastReply: "",
  selectedOrder: null,
  selectedCard: null
};

function getNo(o) { return String(o.siparis_no ?? o.id ?? "").trim(); }
function getAd(o) { return String(o.musteri ?? o.customer ?? o.alici_adi ?? "Müşterimiz").trim(); }
function getKp(o) { return String(o.kp ?? o.kargo_no ?? o.kargo_takip_no ?? "").trim(); }
function getTel10(o) {
  const d = String(o.telefon ?? o.phone ?? "").replace(/\D/g, "");
  if (d.startsWith("90") && d.length === 12) return d.slice(2);
  if (d.startsWith("0") && d.length === 11) return d.slice(1);
  return d;
}
function getDurum(o) { return String(o.durum ?? o.status ?? o.guncel_durum ?? "").trim(); }
function isSent(o) {
  const v = String(o.whatsapp_durumu ?? o.wa_durum ?? "").toLowerCase().trim();
  return v === "gönderildi" || v === "gonderildi" || v === "sent" || o.wa_sent === true;
}

function getCat(o) {
  const d = getDurum(o).toLowerCase();
  const koy = String(o.koy_dagitim ?? o.koy_dagitimi ?? "").toLowerCase();
  if (koy === "1" || koy === "true" || koy === "evet" || d.includes("köy") || d.includes("koy")) return "koy";
  if (d.includes("teslim edildi") || d.includes("tamamlandı") || d.includes("tamamlandi")) return "teslim_edildi";
  if (d.includes("teslim edilemedi") || d.includes("sorun") || d.includes("iade") || d.includes("şube") || d.includes("sube")) return "sorunlu";
  if (d.includes("hazırlan") || d.includes("hazirlan")) return "hazirlaniyor";
  if (d.includes("bekliyor") || d.includes("beklen")) return "bekleniyor";
  if (d.includes("kargo") || d.includes("yolda") || d.includes("çıkış") || d.includes("cikis")) return "kargoda";
  return "bekleniyor";
}

function getWaTemplate(order) {
  const no = getNo(order);
  const ad = getAd(order);
  const kp = getKp(order);
  const cat = getCat(order);
  if (cat === "teslim_edildi") {
    return `Merhaba ${ad}\n\nTitan Kilif Shop siparisiniz teslim edilmistir. Gule gule kullanin!\n\nInstagram: https://instagram.com/titankilifshop\nTitan Kilif Shop`;
  }
  if (cat === "sorunlu") {
    return `KARGO TESLIM UYARISI\nMerhaba ${ad},\n\n#${no} numarali siparisiniz PTT subesinde beklemektedir.\nTakip No: ${kp}\n3 is gunu icinde subeden teslim aliniz.\nTakip: https://www.ptt.gov.tr/\nTitan Kilif Shop`;
  }
  return `Merhaba ${ad}\n\n#${no} numarali siparisiniz kargoya verildi.\nTakip No: ${kp}\nTakip: https://www.ptt.gov.tr/\nTitan Kilif Shop`;
}

function speakWithPrefix(text) {
  const raw = String(text || "").trim();
  const msg = raw.toLowerCase().startsWith("tabii ki haşmetlim")
    ? raw
    : `Tabii ki haşmetlim. ${raw}`.trim();
  state.lastReply = msg;
  const statusEl = document.querySelector("#voiceStatus, #voiceBox, [data-voice-status]");
  if (statusEl) statusEl.textContent = msg;
  if ("speechSynthesis" in window) {
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(msg);
      u.lang = "tr-TR";
      const tr = (window.speechSynthesis.getVoices() || []).find((v) => /tr/i.test(v.lang));
      if (tr) u.voice = tr;
      window.speechSynthesis.speak(u);
    } catch (_) {}
  }
  return msg;
}

function copyToClipboard(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).catch(() => {});
  }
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

async function callApi(path, method = "GET", body = null) {
  const url = `${state.apiBase.replace(/\/+$/, "")}${path}`;
  const opts = {
    method,
    headers: {
      "Content-Type": "application/json",
      "X-API-Key": state.apiKey
    }
  };
  if (body) opts.body = JSON.stringify(body);
  const res = await fetch(url, opts);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function markWaSent(order) {
  const no = getNo(order);
  if (!no) return;
  await callApi(`/api/orders/${encodeURIComponent(no)}/wa-sent`, "POST");
}

function ensureWaModal() {
  let m = document.getElementById("waCustomModal");
  if (m) return m;
  m = document.createElement("div");
  m.id = "waCustomModal";
  m.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,.82);z-index:99999;display:none;align-items:center;justify-content:center;padding:14px;";
  m.innerHTML = `<div style="width:100%;max-width:420px;background:#08161a;color:#e6f7f5;border:1px solid #1b3f47;border-radius:14px;padding:14px;box-sizing:border-box;">
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
      <strong id="waModalTitle" style="font-size:13px;">WhatsApp</strong>
      <button id="waModalClose" type="button" style="background:#132b31;color:#fff;border:none;border-radius:8px;padding:4px 10px;">X</button>
    </div>
    <textarea id="waModalText" rows="8" style="width:100%;box-sizing:border-box;background:#050f12;color:#e6f7f5;border:1px solid #1b3f47;border-radius:10px;padding:9px;font-size:12px;"></textarea>
    <div style="display:flex;gap:8px;margin-top:10px;">
      <button id="waModalOpen" type="button" style="flex:1;background:#0284c7;color:#fff;border:none;border-radius:8px;padding:10px;font-weight:700;">WA Ac</button>
      <button id="waModalSent" type="button" style="flex:1;background:#16a34a;color:#fff;border:none;border-radius:8px;padding:10px;font-weight:700;">Mesaj Gonderdim</button>
    </div>
  </div>`;
  document.body.appendChild(m);

  m.querySelector("#waModalClose").addEventListener("click", () => { m.style.display = "none"; });
  m.querySelector("#waModalOpen").addEventListener("click", () => {
    const msg = m.querySelector("#waModalText").value || "";
    copyToClipboard(msg);
    const tel10 = state.selectedOrder ? getTel10(state.selectedOrder) : "";
    const phone = tel10 ? `90${tel10}` : "";
    const enc = encodeURIComponent(msg);
    window.location.href = phone
      ? `https://api.whatsapp.com/send?phone=${phone}&text=${enc}`
      : `https://api.whatsapp.com/send?text=${enc}`;
  });
  m.querySelector("#waModalSent").addEventListener("click", async () => {
    const btn = m.querySelector("#waModalSent");
    const ord = state.selectedOrder;
    if (!ord) return;
    btn.disabled = true;
    btn.textContent = "Kaydediliyor...";
    try { await markWaSent(ord); } catch (_) {}
    const no = getNo(ord);
    ord.whatsapp_durumu = "Gönderildi";
    state.orders = state.orders.filter((x) => getNo(x) !== no);
    if (state.selectedCard && state.selectedCard.remove) state.selectedCard.remove();
    renderAll();
    btn.disabled = false;
    btn.textContent = "Mesaj Gonderdim";
    m.style.display = "none";
  });
  return m;
}

function openWaModal(order, cardEl) {
  const m = ensureWaModal();
  state.selectedOrder = order;
  state.selectedCard = cardEl || null;
  m.querySelector("#waModalTitle").textContent = `#${getNo(order)} - ${getAd(order)}`;
  m.querySelector("#waModalText").value = getWaTemplate(order);
  m.style.display = "flex";
}

function getFilteredOrders() {
  const q = state.search.toLowerCase().trim();
  const d = state.date.trim();
  return state.orders.filter((o) => {
    if (isSent(o)) return false;
    if (state.category !== "all" && getCat(o) !== state.category) return false;
    if (d && !String(o.tarih || "").includes(d)) return false;
    if (!q) return true;
    return `${getNo(o)} ${getAd(o)} ${getKp(o)} ${getTel10(o)} ${getDurum(o)}`.toLowerCase().includes(q);
  });
}

function ensureQueueBar() {
  const target = document.querySelector("#ordersList, #queueList, [data-orders], .orders-list");
  if (!target || document.getElementById("titanFilterBar")) return;

  const bar = document.createElement("div");
  bar.id = "titanFilterBar";
  bar.style.cssText = "margin:10px 0;padding:10px;border-radius:12px;background:#09171b;border:1px solid #16333a;";

  const cats = [
    ["all", "Tumu"],
    ["teslim_edildi", "Teslim Edildi"],
    ["kargoda", "Kargoda"],
    ["sorunlu", "Sorunlu"],
    ["koy", "Koy Dagitimina Tabi"],
    ["bekleniyor", "Bekleniyor"],
    ["hazirlaniyor", "Hazirlaniyor"]
  ];

  bar.innerHTML = `
    <div id="titanCatRow" style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px;">
      ${cats.map(([k, lbl]) => `<button type="button" data-c="${k}" style="padding:5px 9px;border-radius:999px;font-size:11px;font-weight:700;border:1px solid #1e3f47;background:#071317;color:#cbd5e1;">${lbl}</button>`).join("")}
    </div>
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
      <span id="titanWaitingLbl" style="font-size:12px;color:#94a3b8;font-weight:700;">Bekleyen: 0</span>
      <button id="btnTumuneAttim" type="button" style="background:#16a34a;color:#fff;border:none;border-radius:8px;padding:8px 12px;font-size:12px;font-weight:800;">Tumune Mesaj Attim</button>
    </div>
  `;

  target.parentNode.insertBefore(bar, target);

  bar.querySelectorAll("button[data-c]").forEach((b) => {
    b.addEventListener("click", () => {
      state.category = b.getAttribute("data-c") || "all";
      renderAll();
    });
  });

  bar.querySelector("#btnTumuneAttim").addEventListener("click", async () => {
    const waiting = getFilteredOrders();
    if (!waiting.length) {
      speakWithPrefix("Mesaj bekleyen siparis bulunmuyor.");
      return;
    }
    const btn = bar.querySelector("#btnTumuneAttim");
    btn.disabled = true;
    btn.textContent = "Isleniyor...";
    const doneNos = new Set();
    for (const o of waiting) {
      const no = getNo(o);
      doneNos.add(no);
      o.whatsapp_durumu = "Gönderildi";
      try { await markWaSent(o); } catch (_) {}
    }
    state.orders = state.orders.filter((x) => !doneNos.has(getNo(x)));
    renderAll();
    speakWithPrefix("Secili mesajlar gonderildi isaretlendi, bekleyenler listede kaldi.");
    btn.disabled = false;
    btn.textContent = "Tumune Mesaj Attim";
  });
}

function renderAll() {
  ensureQueueBar();
  const s = state.summary || {};
  const setText = (sel, val) => {
    const el = document.querySelector(sel);
    if (el) el.textContent = String(val);
  };
  setText("#statTotal, #totalCount, [data-stat='total']", s.total ?? state.orders.length ?? 0);
  setText("#statYola, #yolaCount, [data-stat='yola']", s.yola_cikan ?? 0);
  setText("#statSorun, #sorunCount, [data-stat='sorun']", s.sorunlu ?? 0);

  const waiting = getFilteredOrders();
  setText("#titanWaitingLbl", `Bekleyen: ${waiting.length}`);

  document.querySelectorAll("#titanCatRow button[data-c]").forEach((b) => {
    const active = b.getAttribute("data-c") === state.category;
    b.style.borderColor = active ? "#22d3ee" : "#1e3f47";
    b.style.color = active ? "#22d3ee" : "#cbd5e1";
  });

  const listEl = document.querySelector("#ordersList, #queueList, [data-orders], .orders-list");
  if (listEl) {
    if (!waiting.length) {
      listEl.innerHTML = `<div style="padding:14px;text-align:center;color:#94a3b8;font-size:12px;">Mesaj bekleyen siparis yok.</div>`;
    } else {
      listEl.innerHTML = waiting.slice(0, 100).map((o) => {
        const no = getNo(o);
        const ad = getAd(o);
        const kp = getKp(o);
        const tel = getTel10(o);
        const durum = getDurum(o) || "Kargoda";
        return `<div class="ord-item" data-no="${encodeURIComponent(no)}" style="display:flex;justify-content:space-between;align-items:center;gap:8px;background:#09171b;border:1px solid #16333a;border-radius:12px;padding:10px 12px;margin-bottom:8px;">
          <div style="min-width:0;flex:1;">
            <div style="font-weight:700;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${no} - ${ad}</div>
            <div style="font-size:11px;color:#94a3b8;margin-top:2px;">${kp}${kp && tel ? " - " : ""}${tel}</div>
          </div>
          <div style="display:flex;align-items:center;gap:6px;">
            <button type="button" class="wa-row-btn" data-no="${encodeURIComponent(no)}" style="background:#0f292e;color:#38bdf8;border:1px solid #1e4d57;border-radius:8px;padding:6px 10px;font-weight:800;font-size:12px;">WA</button>
            <span style="background:#0d2630;color:#7dd3fc;border:1px solid #194454;border-radius:999px;padding:4px 9px;font-size:11px;font-weight:700;">${durum}</span>
          </div>
        </div>`;
      }).join("");

      listEl.querySelectorAll(".wa-row-btn").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          const no = decodeURIComponent(btn.getAttribute("data-no") || "");
          const ord = state.orders.find((x) => getNo(x) === no) || { siparis_no: no };
          openWaModal(ord, btn.closest(".ord-item"));
        });
      });
    }
  }
}

async function loadData() {
  try {
    const [sum, ord] = await Promise.all([
      callApi("/api/summary"),
      callApi("/api/orders")
    ]);
    state.summary = sum || {};
    const arr = Array.isArray(ord) ? ord : (ord.orders || ord.data || []);
    state.orders = arr.filter((o) => !isSent(o));
    renderAll();
  } catch (err) {
    const statusEl = document.querySelector("#connStatus, #titanConnText");
    if (statusEl) statusEl.textContent = "BAGLANTI YOK";
  }
}

function answerVoice(q) {
  const ql = String(q || "").toLowerCase();
  const s = state.summary || {};
  if (ql.includes("sorun")) return speakWithPrefix(`${s.sorunlu ?? 0} sorunlu kargo bulunuyor.`);
  if (ql.includes("iade")) return speakWithPrefix(`${s.iade_riski ?? 0} iade riskli siparis bulunuyor.`);
  return speakWithPrefix(`Toplam ${s.total ?? state.orders.length ?? 0} siparis bulunuyor.`);
}

document.addEventListener("click", (e) => {
  const btn = e.target.closest("button, a");
  if (!btn || btn.closest("#waCustomModal") || btn.closest("#titanFilterBar")) return;
  const txt = (btn.textContent || "").trim().toLowerCase();
  const id = (btn.id || "").toLowerCase();

  if (txt === "wa" || txt.includes("whatsapp")) {
    e.preventDefault();
    e.stopImmediatePropagation();
    let cur = btn.parentElement;
    let card = null;
    for (let i = 0; i < 6 && cur; i++) {
      if (/\bKP\d{5,}\b/i.test(cur.innerText || "")) { card = cur; break; }
      cur = cur.parentElement;
    }
    const raw = card ? card.innerText : "";
    const noM = raw.match(/\b(\d{3,6})\b/);
    const kpM = raw.match(/\b(KP\d+)\b/i);
    const telM = raw.replace(/\s+/g, "").match(/(?:90)?(5\d{9})/);
    const found = state.orders.find((x) => getNo(x) === (noM ? noM[1] : ""));
    openWaModal(found || {
      siparis_no: noM ? noM[1] : "",
      musteri: "Müşterimiz",
      kp: kpM ? kpM[1] : "",
      telefon: telM ? telM[1] : "",
      durum: raw
    }, card);
    return;
  }

  if (id.includes("konus") || txt === "konuş") {
    e.preventDefault();
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { answerVoice("siparis"); return; }
    const rec = new SR();
    rec.lang = "tr-TR";
    rec.onresult = (ev) => answerVoice(ev.results?.[0]?.[0]?.transcript || "");
    rec.onerror = () => answerVoice("siparis");
    rec.start();
    return;
  }

  if (id.includes("tekrar") || txt.includes("tekrar oku")) {
    e.preventDefault();
    speakWithPrefix(state.lastReply || "Hazirim hasmetlim.");
    return;
  }

  if (txt.includes("kaç sipariş") || txt.includes("sorunlu var mı") || txt.includes("iade riski")) {
    e.preventDefault();
    answerVoice(txt);
    return;
  }

  if (txt.includes("yenile")) {
    e.preventDefault();
    loadData();
    return;
  }

  if (txt.includes("hızlı tarama") || txt.includes("tarama (tümü)")) {
    e.preventDefault();
    callApi("/api/run-bot", "POST").catch(() => {});
    speakWithPrefix("Tarama baslatildi.");
    return;
  }

  if (txt.includes("durdur")) {
    e.preventDefault();
    callApi("/api/stop-bot", "POST").catch(() => {});
    speakWithPrefix("Tarama durduruldu.");
  }
}, true);

document.addEventListener("input", (e) => {
  const el = e.target;
  if (!el) return;
  if (el.type === "search" || (el.placeholder || "").toLowerCase().includes("sipariş")) {
    state.search = el.value || "";
    renderAll();
  } else if (el.type === "date") {
    const v = el.value || "";
    state.date = v.includes("-") ? v.split("-").reverse().join(".") : v;
    renderAll();
  }
});

document.addEventListener("DOMContentLoaded", () => {
  ensureWaModal();
  ensureQueueBar();
  loadData();
});
