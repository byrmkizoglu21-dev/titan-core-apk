(function () {
  const DEFAULT_API = "http://93.177.102.148:5000";
  const DEFAULT_KEY = "titan1234";
  const PREFIX = "Tabii ki haşmetlim.";

  const CATEGORIES = [
    { key: "teslim_edildi", label: "Teslim Edildi" },
    { key: "kargoda", label: "Kargoda" },
    { key: "sorunlu", label: "Sorunlu" },
    { key: "koy_dagitimi", label: "Köy Dağıtımına Tabi" },
    { key: "bekleniyor", label: "Bekleniyor" },
    { key: "hazirlaniyor", label: "Hazırlanıyor" }
  ];

  const state = {
    apiBase: localStorage.getItem("titan_api_url") || DEFAULT_API,
    apiKey: localStorage.getItem("titan_api_key") || DEFAULT_KEY,
    activeCategory: "all",
    search: "",
    dateFilter: "",
    orders: [],
    summary: {},
    lastSpoken: "",
    activeOrder: null,
    activeCardEl: null
  };

  function getOrderNo(o) {
    return String(o.siparis_no ?? o.id ?? "").trim();
  }
  function getCustomer(o) {
    return String(o.musteri ?? o.customer ?? o.alici_adi ?? "Müşterimiz").trim();
  }
  function getKp(o) {
    return String(o.kp ?? o.kargo_no ?? o.kargo_takip_no ?? "").trim();
  }
  function getPhone10(o) {
    const raw = String(o.telefon ?? o.phone ?? "").replace(/\D/g, "");
    if (raw.startsWith("90") && raw.length === 12) return raw.slice(2);
    if (raw.startsWith("0") && raw.length === 11) return raw.slice(1);
    return raw;
  }
  function getStatus(o) {
    return String(o.durum ?? o.status ?? o.guncel_durum ?? "").trim();
  }
  function isWaSent(o) {
    const v = String(o.whatsapp_durumu ?? o.wa_durum ?? "").toLowerCase().trim();
    return v === "gönderildi" || v === "gonderildi" || v === "sent" || o.wa_sent === true;
  }

  function classifyOrder(o) {
    const d = getStatus(o).toLowerCase();
    const koyFlag = String(o.koy_dagitim ?? o.koy_dagitimi ?? "").toLowerCase();
    if (koyFlag === "1" || koyFlag === "true" || koyFlag === "evet" || d.includes("köy") || d.includes("koy")) {
      return "koy_dagitimi";
    }
    if (d.includes("teslim edildi") || d.includes("tamamlandı") || d.includes("tamamlandi")) {
      return "teslim_edildi";
    }
    if (
      d.includes("teslim edilemedi") ||
      d.includes("sorun") ||
      d.includes("iade") ||
      d.includes("şube") ||
      d.includes("sube") ||
      d.includes("hatalı") ||
      d.includes("hatali")
    ) {
      return "sorunlu";
    }
    if (d.includes("hazırlan") || d.includes("hazirlan") || d.includes("paketlen")) {
      return "hazirlaniyor";
    }
    if (d.includes("bekliyor") || d.includes("beklen")) {
      return "bekleniyor";
    }
    if (d.includes("kargo") || d.includes("yolda") || d.includes("çıkış") || d.includes("cikis") || d.includes("dağıtım") || d.includes("dagitim")) {
      return "kargoda";
    }
    return "bekleniyor";
  }

  function getWaTemplate(order) {
    const no = getOrderNo(order);
    const ad = getCustomer(order);
    const kp = getKp(order);
    const cat = classifyOrder(order);

    if (cat === "teslim_edildi") {
      return `Merhaba ${ad} 😊\n\n📦 Titan Kılıf Shop siparişiniz teslim edilmiştir. Güle güle kullanın!\n\n❤️ Kılıfınızın fotoğrafını bizimle paylaşır ve Instagram sayfamıza yorum bırakırsanız çok mutlu oluruz.\n📷 Instagram: https://instagram.com/titankilifshop\n\n🙏 Bizi tercih ettiğiniz için teşekkür ederiz!\n*Titan Kılıf Shop*`;
    }
    if (cat === "sorunlu") {
      return `⚠️ *KARGO TESLİM UYARISI*\nMerhaba ${ad},\n\n📦 *#${no}* numaralı siparişiniz adresinizde bulunamamanız nedeniyle teslim edilememiş ve PTT şubesinde beklemektedir.\n\n🔍 *Takip No:* ${kp}\n⏳ Kargonuzu *3 iş günü içinde* şubeden teslim almanız gerekmektedir. Aksi hâlde gönderi iade edilecektir.\n\n⚠️ *Önemli:* Kişiye özel ürünlerde yasal istisnalar saklı kalmak kaydıyla cayma hakkı bulunmamaktadır. Teslim almamak cayma hakkı oluşturmaz.\n\n🔗 Takip: https://www.ptt.gov.tr/\n*Titan Kılıf Shop*`;
    }
    return `Merhaba ${ad} 😊\n\n📦 *#${no}* numaralı siparişiniz kargoya verildi.\n\n🔍 *Takip No:* ${kp}\n🔗 Takip: https://www.ptt.gov.tr/\n\nBizi tercih ettiğiniz için teşekkür ederiz ❤️\n*Titan Kılıf Shop*`;
  }

  function pickTurkishVoice() {
    if (!("speechSynthesis" in window)) return null;
    const voices = window.speechSynthesis.getVoices() || [];
    return voices.find((v) => /tr(-|_)?TR/i.test(v.lang)) || voices.find((v) => /^tr/i.test(v.lang)) || null;
  }

  function speakWithPrefix(text) {
    const raw = String(text || "").trim();
    const msg = raw.toLowerCase().startsWith("tabii ki haşmetlim")
      ? raw
      : `${PREFIX} ${raw}`.trim();
    state.lastSpoken = msg;

    const voiceBox = document.querySelector("#voiceStatus, #voiceBox, [data-voice-status], .voice-status");
    if (voiceBox) voiceBox.textContent = msg;

    if ("speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(msg);
        utter.lang = "tr-TR";
        const trVoice = pickTurkishVoice();
        if (trVoice) utter.voice = trVoice;
        window.speechSynthesis.speak(utter);
      } catch (_) {}
    }
    return msg;
  }

  window.speakWithPrefix = speakWithPrefix;
  window.getWaTemplate = getWaTemplate;

  if ("speechSynthesis" in window && !window._titanVoiceHooked) {
    window._titanVoiceHooked = true;
    window.speechSynthesis.onvoiceschanged = () => pickTurkishVoice();
    const origSpeak = window.speechSynthesis.speak.bind(window.speechSynthesis);
    window.speechSynthesis.speak = function (utt) {
      if (utt && typeof utt.text === "string" && !utt.text.toLowerCase().startsWith("tabii ki haşmetlim")) {
        utt.text = `${PREFIX} ${utt.text}`;
      }
      if (utt && !utt.lang) utt.lang = "tr-TR";
      const v = pickTurkishVoice();
      if (utt && v && !utt.voice) utt.voice = v;
      return origSpeak(utt);
    };
  }

  function copyClipboard(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    } catch (_) {}
  }

  async function apiFetch(path, options = {}) {
    const base = (state.apiBase || DEFAULT_API).replace(/\/+$/, "");
    const headers = Object.assign(
      { "Content-Type": "application/json", "X-API-Key": state.apiKey || DEFAULT_KEY },
      options.headers || {}
    );
    const res = await fetch(`${base}${path}`, Object.assign({}, options, { headers }));
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }

  async function markWaSentOnServer(order) {
    const no = getOrderNo(order);
    if (!no) return;
    await apiFetch(`/api/orders/${encodeURIComponent(no)}/wa-sent`, { method: "POST" });
  }

  function ensureWaModal() {
    let modal = document.getElementById("titanWaModal");
    if (modal) return modal;
    modal = document.createElement("div");
    modal.id = "titanWaModal";
    modal.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,.82);z-index:99999;display:none;align-items:center;justify-content:center;padding:14px;";
    modal.innerHTML = `
      <div style="width:100%;max-width:430px;background:#08161a;color:#e6f7f5;border:1px solid #1b3f47;border-radius:14px;padding:14px;box-sizing:border-box;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
          <strong id="titanWaTitle" style="font-size:13px;">WhatsApp Mesajı</strong>
          <button id="titanWaClose" type="button" style="background:#132b31;color:#fff;border:none;border-radius:8px;padding:4px 10px;cursor:pointer;">✕</button>
        </div>
        <textarea id="titanWaText" rows="9" style="width:100%;box-sizing:border-box;background:#050f12;color:#e6f7f5;border:1px solid #1b3f47;border-radius:10px;padding:9px;font-size:12px;"></textarea>
        <div style="display:flex;gap:8px;margin-top:10px;">
          <button id="titanWaOpen" type="button" style="flex:1;background:#0284c7;color:#fff;border:none;border-radius:8px;padding:10px;font-weight:700;cursor:pointer;">WA Aç</button>
          <button id="titanWaMark" type="button" style="flex:1;background:#16a34a;color:#fff;border:none;border-radius:8px;padding:10px;font-weight:700;cursor:pointer;">✓ Mesaj Gönderdim</button>
        </div>
      </div>`;
    document.body.appendChild(modal);

    modal.querySelector("#titanWaClose").addEventListener("click", () => {
      modal.style.display = "none";
    });

    modal.querySelector("#titanWaOpen").addEventListener("click", () => {
      const ta = modal.querySelector("#titanWaText");
      const finalMsg = ta ? ta.value : "";
      copyClipboard(finalMsg);
      const tel10 = state.activeOrder ? getPhone10(state.activeOrder) : "";
      const phone = tel10 ? `90${tel10}` : "";
      const enc = encodeURIComponent(finalMsg);
      window.location.href = phone
        ? `https://api.whatsapp.com/send?phone=${phone}&text=${enc}`
        : `https://api.whatsapp.com/send?text=${enc}`;
    });

    modal.querySelector("#titanWaMark").addEventListener("click", async () => {
      const markBtn = modal.querySelector("#titanWaMark");
      const ord = state.activeOrder;
      const cardEl = state.activeCardEl;
      if (!ord) return;
      markBtn.disabled = true;
      markBtn.textContent = "Kaydediliyor...";
      try { await markWaSentOnServer(ord); } catch (_) {}
      const targetNo = getOrderNo(ord);
      ord.whatsapp_durumu = "Gönderildi";
      state.orders = (state.orders || []).filter((x) => getOrderNo(x) !== targetNo);
      if (cardEl && cardEl.remove) cardEl.remove();
      renderOrdersUI();
      markBtn.disabled = false;
      markBtn.textContent = "✓ Mesaj Gönderdim";
      modal.style.display = "none";
    });

    return modal;
  }

  function openWaForOrder(order, cardEl) {
    const modal = ensureWaModal();
    state.activeOrder = order;
    state.activeCardEl = cardEl || null;
    modal.querySelector("#titanWaTitle").textContent = `#${getOrderNo(order)} • ${getCustomer(order)}`;
    modal.querySelector("#titanWaText").value = getWaTemplate(order);
    modal.style.display = "flex";
  }

  function getFilteredPendingOrders() {
    const q = (state.search || "").toLowerCase().trim();
    const d = (state.dateFilter || "").trim();
    return (state.orders || []).filter((o) => {
      if (isWaSent(o)) return false;
      const cat = classifyOrder(o);
      if (state.activeCategory !== "all" && cat !== state.activeCategory) return false;
      const tarih = String(o.tarih || "");
      if (d && !tarih.includes(d)) return false;
      if (!q) return true;
      const blob = `${getOrderNo(o)} ${getCustomer(o)} ${getKp(o)} ${getPhone10(o)} ${getStatus(o)}`.toLowerCase();
      return blob.includes(q);
    });
  }

  function ensureQueueControls() {
    const listContainer =
      document.querySelector("#ordersList, #queueList, [data-orders-list], .orders-list") ||
      document.querySelector("main, .app, #app, body");
    if (!listContainer) return null;

    let bar = document.getElementById("titanQueueBar");
    if (!bar) {
      bar = document.createElement("div");
      bar.id = "titanQueueBar";
      bar.style.cssText = "margin:10px 0;padding:10px;border-radius:12px;background:rgba(9,23,27,.92);border:1px solid rgba(34,211,238,.22);";
      bar.innerHTML = `
        <div id="titanCatTabs" style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px;"></div>
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <span id="titanPendingCount" style="font-size:12px;color:#94a3b8;font-weight:700;">Mesaj Bekleyen: 0</span>
          <button id="btnAllWaSent" type="button" style="background:#16a34a;color:#fff;border:none;border-radius:8px;padding:8px 12px;font-size:12px;font-weight:800;cursor:pointer;">✓ Tümüne Mesaj Attım</button>
        </div>
      `;
      listContainer.parentNode.insertBefore(bar, listContainer);

      bar.querySelector("#btnAllWaSent").addEventListener("click", async () => {
        const pending = getFilteredPendingOrders();
        if (!pending.length) {
          speakWithPrefix("Mesaj bekleyen sipariş bulunmuyor.");
          return;
        }
        const btn = bar.querySelector("#btnAllWaSent");
        btn.disabled = true;
        btn.textContent = "İşleniyor...";
        const markedNos = new Set();
        for (const ord of pending) {
          const no = getOrderNo(ord);
          markedNos.add(no);
          ord.whatsapp_durumu = "Gönderildi";
          try { await markWaSentOnServer(ord); } catch (_) {}
        }
        state.orders = (state.orders || []).filter((x) => !markedNos.has(getOrderNo(x)));
        renderOrdersUI();
        speakWithPrefix(`${markedNos.size} sipariş gönderildi işaretlendi, mesaj bekleyenler listede kaldı.`);
        btn.disabled = false;
        btn.textContent = "✓ Tümüne Mesaj Attım";
      });
    }

    const tabsEl = bar.querySelector("#titanCatTabs");
    const allBtnDefs = [{ key: "all", label: "Tümü" }].concat(CATEGORIES);
    tabsEl.innerHTML = allBtnDefs.map((c) => {
      const active = state.activeCategory === c.key;
      return `<button type="button" data-cat="${c.key}" style="padding:6px 10px;border-radius:999px;font-size:11px;font-weight:700;cursor:pointer;border:1px solid ${active ? "#22d3ee" : "#1e3a42"};background:${active ? "#0e2d35" : "#071317"};color:${active ? "#22d3ee" : "#cbd5e1"};">${c.label}</button>`;
    }).join("");

    tabsEl.querySelectorAll("button[data-cat]").forEach((b) => {
      b.addEventListener("click", () => {
        state.activeCategory = b.getAttribute("data-cat") || "all";
        renderOrdersUI();
      });
    });

    return listContainer;
  }

  function renderOrdersUI() {
    const container = ensureQueueControls();
    const pending = getFilteredPendingOrders();
    const countEl = document.getElementById("titanPendingCount");
    if (countEl) countEl.textContent = `Mesaj Bekleyen: ${pending.length}`;

    if (!container) return;
    if (container.id === "ordersList" || container.id === "queueList" || container.hasAttribute("data-orders-list")) {
      if (!pending.length) {
        container.innerHTML = `<div style="padding:14px;text-align:center;color:#94a3b8;font-size:12px;">Mesaj bekleyen sipariş kalmadı.</div>`;
        return;
      }
      container.innerHTML = pending.slice(0, 100).map((o) => {
        const no = getOrderNo(o);
        const ad = getCustomer(o);
        const kp = getKp(o);
        const tel = getPhone10(o);
        const durum = getStatus(o) || "Kargoda";
        return `
          <div class="titan-order-row" data-no="${encodeURIComponent(no)}" style="display:flex;justify-content:space-between;align-items:center;gap:8px;background:#09171b;border:1px solid #16333a;border-radius:12px;padding:10px 12px;margin-bottom:8px;">
            <div style="min-width:0;flex:1;">
              <div style="font-weight:700;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${no} • ${ad}</div>
              <div style="font-size:11px;color:#94a3b8;margin-top:2px;">${kp}${kp && tel ? " • " : ""}${tel}</div>
            </div>
            <div style="display:flex;align-items:center;gap:6px;">
              <button type="button" class="titan-wa-trigger" data-no="${encodeURIComponent(no)}" style="background:#0f292e;color:#38bdf8;border:1px solid #1e4d57;border-radius:8px;padding:6px 10px;font-weight:800;font-size:12px;cursor:pointer;">WA</button>
              <span style="background:#0d2630;color:#7dd3fc;border:1px solid #194454;border-radius:999px;padding:4px 9px;font-size:11px;font-weight:700;">${durum}</span>
            </div>
          </div>
        `;
      }).join("");

      container.querySelectorAll(".titan-wa-trigger").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          const no = decodeURIComponent(btn.getAttribute("data-no") || "");
          const ord = (state.orders || []).find((x) => getOrderNo(x) === no) || { siparis_no: no };
          openWaForOrder(ord, btn.closest(".titan-order-row"));
        });
      });
    }
  }

  function handleVoiceQuery(text) {
    const q = String(text || "").toLowerCase();
    const s = state.summary || {};
    const pendingCount = (state.orders || []).filter((o) => !isWaSent(o)).length;
    let reply = `Toplam ${s.total ?? state.orders.length ?? 0} sipariş ve ${pendingCount} mesaj bekleyen kayıt var.`;
    if (q.includes("sorun")) {
      reply = `${s.sorunlu ?? 0} sorunlu kargo bulunuyor.`;
    } else if (q.includes("teslim")) {
      reply = `${s.teslim ?? 0} teslim edilmiş sipariş bulunuyor.`;
    } else if (q.includes("iade")) {
      reply = `${s.iade_riski ?? 0} iade riskli sipariş bulunuyor.`;
    }
    return speakWithPrefix(reply);
  }

  function startMic() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      handleVoiceQuery("toplam sipariş");
      return;
    }
    const rec = new SR();
    rec.lang = "tr-TR";
    rec.interimResults = false;
    rec.onresult = (ev) => {
      const spoken = ev.results?.[0]?.[0]?.transcript || "";
      handleVoiceQuery(spoken);
    };
    rec.onerror = () => handleVoiceQuery("toplam sipariş");
    rec.start();
  }

  async function syncFromVds() {
    try {
      const [sumData, ordData] = await Promise.all([
        apiFetch("/api/summary"),
        apiFetch("/api/orders")
      ]);
      state.summary = sumData || {};
      const list = Array.isArray(ordData) ? ordData : (ordData.orders || ordData.data || []);
      state.orders = list.filter((o) => !isWaSent(o));
      renderOrdersUI();
    } catch (_) {}
  }

  document.addEventListener("click", (e) => {
    const btn = e.target.closest("button, a");
    if (!btn || btn.closest("#titanWaModal") || btn.closest("#titanQueueBar")) return;

    const txt = (btn.textContent || "").trim().toLowerCase();
    const id = (btn.id || "").toLowerCase();

    if (txt === "wa" || txt.includes("whatsapp")) {
      e.preventDefault();
      e.stopImmediatePropagation();
      let cur = btn.parentElement;
      let card = null;
      for (let i = 0; i < 6 && cur; i++) {
        const t = (cur.innerText || "").trim();
        if (/\bKP\d{6,}\b/i.test(t) || /\b5\d{9}\b/.test(t.replace(/\s+/g, ""))) {
          card = cur;
          break;
        }
        cur = cur.parentElement;
      }
      const raw = card ? card.innerText : "";
      const noMatch = raw.match(/\b(\d{3,6})\b/);
      const kpMatch = raw.match(/\b(KP\d+)\b/i);
      const telMatch = raw.replace(/\s+/g, "").match(/(?:90)?(5\d{9})/);
      const lines = raw.split("\n").map((s) => s.trim()).filter(Boolean);
      const nameLine = lines.find((l) => !/^\d+$/.test(l) && !/^KP\d+/i.test(l) && !/kargoda|teslim|bekliyor|hazır|wa/i.test(l)) || "Müşterimiz";
      const foundNo = noMatch ? noMatch[1] : "";
      const matched = (state.orders || []).find((o) => getOrderNo(o) === foundNo);
      const orderObj = matched || {
        siparis_no: foundNo,
        musteri: nameLine,
        kp: kpMatch ? kpMatch[1] : "",
        telefon: telMatch ? telMatch[1] : "",
        durum: raw
      };
      openWaForOrder(orderObj, card);
      return;
    }

    if (id.includes("konus") || id.includes("talk") || id.includes("mic") || txt === "konuş") {
      e.preventDefault();
      e.stopImmediatePropagation();
      startMic();
      return;
    }

    if (id.includes("tekrar") || txt.includes("tekrar oku")) {
      e.preventDefault();
      e.stopImmediatePropagation();
      speakWithPrefix(state.lastSpoken || "Hazırım haşmetlim.");
      return;
    }

    if (txt.includes("kaç sipariş") || txt.includes("sorunlu var mı") || txt.includes("iade riski")) {
      e.preventDefault();
      e.stopImmediatePropagation();
      handleVoiceQuery(txt);
    }
  }, true);

  document.addEventListener("input", (e) => {
    const el = e.target;
    if (!el) return;
    if (el.type === "search" || (el.placeholder || "").toLowerCase().includes("sipariş") || el.id.toLowerCase().includes("search")) {
      state.search = el.value || "";
      renderOrdersUI();
    } else if (el.type === "date" || el.id.toLowerCase().includes("date")) {
      const v = el.value || "";
      state.dateFilter = v.includes("-") ? v.split("-").reverse().join(".") : v;
      renderOrdersUI();
    }
  });

  document.addEventListener("DOMContentLoaded", () => {
    ensureWaModal();
    ensureQueueControls();
    syncFromVds();
  });
})();
