(function () {
  const DEFAULT_API = "http://93.177.102.148:5000";
  const DEFAULT_KEY = "titan1234";

  const state = {
    apiBase: localStorage.getItem("titan_api_url") || DEFAULT_API,
    apiKey: localStorage.getItem("titan_api_key") || DEFAULT_KEY,
    tab: "cekirdek",
    queueFilter: "yola_cikan",
    search: "",
    dateFilter: "",
    orders: [],
    summary: { total: 0, yola_cikan: 0, sorunlu: 0, teslim: 0, iade: 0, iade_riski: 0, koy: 0 },
    lastSpoken: ""
  };

  function getWaTemplate(order) {
    const no = order.siparis_no || "";
    const ad = order.musteri || "Müşterimiz";
    const kp = order.kp || "";
    const durum = (order.durum || "").toLowerCase();

    if (durum.includes("tamam") || durum.includes("teslim edildi")) {
      return `Merhaba ${ad} 😊\n\n📦 Titan Kılıf Shop siparişiniz teslim edilmiştir. Güle güle kullanın!\n\n❤️ Kılıfınızın fotoğrafını bizimle paylaşır ve Instagram sayfamıza yorum bırakırsanız çok mutlu oluruz.\n📷 Instagram: https://instagram.com/titankilifshop\n\n🙏 Bizi tercih ettiğiniz için teşekkür ederiz!\n*Titan Kılıf Shop*`;
    }
    if (durum.includes("teslim edilemedi") || durum.includes("şube") || durum.includes("sorun") || durum.includes("iade")) {
      return `⚠️ *KARGO TESLİM UYARISI*\nMerhaba ${ad},\n\n📦 *#${no}* numaralı siparişiniz adresinizde bulunamamanız nedeniyle teslim edilememiş ve PTT şubesinde beklemektedir.\n\n🔍 *Takip No:* ${kp}\n⏳ Kargonuzu *3 iş günü içinde* şubeden teslim almanız gerekmektedir. Aksi hâlde gönderi iade edilecektir.\n\n⚠️ *Önemli:* Kişiye özel ürünlerde yasal istisnalar saklı kalmak kaydıyla cayma hakkı bulunmamaktadır. Teslim almamak cayma hakkı oluşturmaz.\n\n🔗 Takip: https://www.ptt.gov.tr/\n*Titan Kılıf Shop*`;
    }
    return `Merhaba ${ad} 😊\n\n📦 *#${no}* numaralı siparişiniz kargoya verildi.\n\n🔍 *Takip No:* ${kp}\n🔗 Takip: https://www.ptt.gov.tr/\n\nBizi tercih ettiğiniz için teşekkür ederiz ❤️\n*Titan Kılıf Shop*`;
  }

  function speakWithPrefix(text) {
    const clean = String(text || "").trim();
    const msg = clean.toLowerCase().startsWith("tabii ki haşmetlim")
      ? clean
      : `Tabii ki haşmetlim. ${clean}`;
    state.lastSpoken = msg;
    if ("speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(msg);
        u.lang = "tr-TR";
        window.speechSynthesis.speak(u);
      } catch (_) {}
    }
    return msg;
  }

  window.speakWithPrefix = speakWithPrefix;
  window.getWaTemplate = getWaTemplate;

  function copyClipboard(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
    try {
      const el = document.createElement("textarea");
      el.value = text;
      el.style.position = "fixed";
      el.style.opacity = "0";
      document.body.appendChild(el);
      el.focus();
      el.select();
      document.execCommand("copy");
      document.body.removeChild(el);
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

  async function markWaSent(order) {
    if (!order || !order.siparis_no) return;
    await apiFetch(`/api/orders/${encodeURIComponent(order.siparis_no)}/wa-sent`, {
      method: "POST"
    });
  }

  function ensureShell() {
    if (document.getElementById("titanRoot")) return;
    document.body.style.cssText = "margin:0;background:#050d10;color:#e6f7f5;font-family:system-ui,-apple-system,sans-serif;";
    document.body.innerHTML = `
      <div id="titanRoot" style="max-width:520px;margin:0 auto;min-height:100vh;padding:12px 12px 84px 12px;box-sizing:border-box;">
        <div style="display:flex;justify-content:space-between;align-items:center;background:#09171b;border:1px solid #16333a;border-radius:14px;padding:12px 14px;margin-bottom:12px;">
          <div>
            <div style="font-weight:800;font-size:14px;letter-spacing:.4px;">TITAN CORE // BKCASE</div>
            <div id="titanConnText" style="font-size:11px;color:#67b7c4;">${state.apiBase.replace(/^https?:\/\//, "")} • BAĞLANIYOR</div>
          </div>
          <span id="titanBadge" style="background:#0d2b24;color:#2dd4bf;border:1px solid #145347;padding:5px 10px;border-radius:999px;font-size:11px;font-weight:700;">● CANLI</span>
        </div>

        <div id="viewCekirdek">
          <div style="background:#09171b;border:1px solid #16333a;border-radius:16px;padding:16px;text-align:center;margin-bottom:12px;">
            <button id="btnKonus" type="button" style="width:128px;height:128px;border-radius:50%;border:2px solid #22d3ee;background:radial-gradient(circle at 35% 30%,#38bdf8,#0284c7 65%,#083344);color:#fff;font-weight:800;font-size:15px;cursor:pointer;box-shadow:0 0 24px rgba(34,211,238,.25);">KONUŞ</button>
            <div id="voiceBox" style="margin-top:12px;background:#061114;border:1px solid #132d33;border-radius:10px;padding:10px;font-size:12px;color:#cbd5e1;">
              Çekirdeğe dokun ve konuş: "Bugün kaç sipariş var?" veya "Sorunlu var mı?" de.
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:8px;justify-content:center;margin-top:10px;">
              <button data-ask="Bugün toplam kaç sipariş var?" type="button" style="background:#0c2026;color:#e2e8f0;border:1px solid #1d3f47;border-radius:999px;padding:7px 12px;font-size:12px;cursor:pointer;">Kaç sipariş?</button>
              <button data-ask="Sorunlu kargo var mı?" type="button" style="background:#0c2026;color:#e2e8f0;border:1px solid #1d3f47;border-radius:999px;padding:7px 12px;font-size:12px;cursor:pointer;">Sorunlu var mı?</button>
              <button data-ask="İade riski olan kaç sipariş var?" type="button" style="background:#0c2026;color:#e2e8f0;border:1px solid #1d3f47;border-radius:999px;padding:7px 12px;font-size:12px;cursor:pointer;">İade riski</button>
              <button id="btnTekrarOku" type="button" style="background:#0c2026;color:#e2e8f0;border:1px solid #1d3f47;border-radius:999px;padding:7px 12px;font-size:12px;cursor:pointer;">🔊 Tekrar Oku</button>
            </div>
          </div>

          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:12px;">
            <div style="background:#09171b;border:1px solid #16333a;border-radius:12px;padding:12px;">
              <div style="font-size:11px;color:#94a3b8;">Toplam</div>
              <div id="statTotal" style="font-size:22px;font-weight:800;color:#2dd4bf;margin-top:4px;">0</div>
            </div>
            <div style="background:#09171b;border:1px solid #16333a;border-radius:12px;padding:12px;">
              <div style="font-size:11px;color:#94a3b8;">Yola Çıkan</div>
              <div id="statYola" style="font-size:22px;font-weight:800;color:#38bdf8;margin-top:4px;">0</div>
            </div>
            <div style="background:#09171b;border:1px solid #16333a;border-radius:12px;padding:12px;">
              <div style="font-size:11px;color:#94a3b8;">Sorunlu</div>
              <div id="statSorun" style="font-size:22px;font-weight:800;color:#f87171;margin-top:4px;">0</div>
            </div>
          </div>

          <div style="background:#09171b;border:1px solid #16333a;border-radius:14px;padding:12px;">
            <div style="font-size:11px;font-weight:700;color:#7dd3fc;letter-spacing:.5px;margin-bottom:10px;">TARAMA & KONTROL</div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
              <button id="btnHizliTara" type="button" style="background:#06b6d4;color:#041318;font-weight:800;border:none;border-radius:10px;padding:10px;cursor:pointer;">⚡ Hızlı Tarama</button>
              <button id="btnTumuTara" type="button" style="background:#0f262d;color:#e2e8f0;font-weight:700;border:1px solid #1e424c;border-radius:10px;padding:10px;cursor:pointer;">🔍 Tarama (Tümü)</button>
              <button id="btnDurdur" type="button" style="background:#1c1418;color:#fca5a5;font-weight:700;border:1px solid #4c242b;border-radius:10px;padding:10px;cursor:pointer;">■ Durdur</button>
              <button id="btnYenile" type="button" style="background:#0f262d;color:#e2e8f0;font-weight:700;border:1px solid #1e424c;border-radius:10px;padding:10px;cursor:pointer;">↻ Yenile</button>
            </div>
          </div>
        </div>

        <div id="viewKuyruklar" style="display:none;">
          <div style="background:#09171b;border:1px solid #16333a;border-radius:14px;padding:12px;margin-bottom:10px;">
            <div style="font-size:12px;font-weight:800;color:#7dd3fc;margin-bottom:8px;">KUYRUK: SİPARİŞLER</div>
            <input id="searchInput" type="text" placeholder="Sipariş no, müşteri adı, KP veya telefon..." style="width:100%;box-sizing:border-box;background:#051013;color:#fff;border:1px solid #1b3d46;border-radius:10px;padding:9px 11px;font-size:13px;margin-bottom:8px;" />
            <input id="dateInput" type="date" style="width:100%;box-sizing:border-box;background:#051013;color:#fff;border:1px solid #1b3d46;border-radius:10px;padding:8px 11px;font-size:12px;" />
          </div>
          <div id="ordersList"></div>
        </div>

        <div id="viewRaporlar" style="display:none;background:#09171b;border:1px solid #16333a;border-radius:14px;padding:14px;">
          <div style="font-weight:800;margin-bottom:8px;">ÖZET RAPOR</div>
          <div id="reportText" style="font-size:13px;line-height:1.6;color:#cbd5e1;">Yükleniyor...</div>
        </div>

        <div id="viewAyarlar" style="display:none;background:#09171b;border:1px solid #16333a;border-radius:14px;padding:14px;">
          <div style="font-weight:800;margin-bottom:10px;">BAĞLANTI AYARLARI</div>
          <label style="font-size:12px;color:#94a3b8;">API URL</label>
          <input id="cfgUrl" type="text" value="${state.apiBase}" style="width:100%;box-sizing:border-box;background:#051013;color:#fff;border:1px solid #1b3d46;border-radius:10px;padding:9px;margin:4px 0 10px 0;" />
          <label style="font-size:12px;color:#94a3b8;">API KEY</label>
          <input id="cfgKey" type="text" value="${state.apiKey}" style="width:100%;box-sizing:border-box;background:#051013;color:#fff;border:1px solid #1b3d46;border-radius:10px;padding:9px;margin:4px 0 12px 0;" />
          <button id="btnSaveCfg" type="button" style="width:100%;background:#16a34a;color:#fff;font-weight:800;border:none;border-radius:10px;padding:10px;cursor:pointer;">Kaydet ve Yenile</button>
        </div>

        <div id="titanWaModal" style="position:fixed;inset:0;background:rgba(0,0,0,.82);z-index:99999;display:none;align-items:center;justify-content:center;padding:14px;">
          <div style="width:100%;max-width:420px;background:#0b1619;color:#e6f7f5;border:1px solid #1e4247;border-radius:14px;padding:14px;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
              <strong id="titanWaTitle" style="font-size:13px;">WhatsApp</strong>
              <button id="titanWaClose" type="button" style="background:#16292e;color:#fff;border:none;border-radius:8px;padding:4px 10px;cursor:pointer;">✕</button>
            </div>
            <textarea id="titanWaText" rows="9" style="width:100%;box-sizing:border-box;background:#071013;color:#e6f7f5;border:1px solid #1e4247;border-radius:10px;padding:9px;font-size:12px;"></textarea>
            <div style="display:flex;gap:8px;margin-top:10px;">
              <button id="titanWaOpen" type="button" style="flex:1;background:#0284c7;color:#fff;border:none;border-radius:8px;padding:10px;font-weight:700;cursor:pointer;">WA Aç</button>
              <button id="titanWaMark" type="button" style="flex:1;background:#16a34a;color:#fff;border:none;border-radius:8px;padding:10px;font-weight:700;cursor:pointer;">✓ Mesaj Gönderdim</button>
            </div>
          </div>
        </div>

        <nav style="position:fixed;left:0;right:0;bottom:0;background:#071317;border-top:1px solid #16333a;display:grid;grid-template-columns:repeat(4,1fr);padding:8px 6px;z-index:999;">
          <button data-tab="cekirdek" type="button" style="background:#0e2930;color:#2dd4bf;border:none;border-radius:10px;padding:8px 4px;font-size:12px;font-weight:700;cursor:pointer;">Çekirdek</button>
          <button data-tab="kuyruklar" type="button" style="background:transparent;color:#94a3b8;border:none;border-radius:10px;padding:8px 4px;font-size:12px;font-weight:700;cursor:pointer;">Kuyruklar</button>
          <button data-tab="raporlar" type="button" style="background:transparent;color:#94a3b8;border:none;border-radius:10px;padding:8px 4px;font-size:12px;font-weight:700;cursor:pointer;">Raporlar</button>
          <button data-tab="ayarlar" type="button" style="background:transparent;color:#94a3b8;border:none;border-radius:10px;padding:8px 4px;font-size:12px;font-weight:700;cursor:pointer;">Ayarlar</button>
        </nav>
      </div>
    `;
  }

  function renderStats() {
    const s = state.summary || {};
    const elTotal = document.getElementById("statTotal");
    const elYola = document.getElementById("statYola");
    const elSorun = document.getElementById("statSorun");
    if (elTotal) elTotal.textContent = s.total ?? state.orders.length ?? 0;
    if (elYola) elYola.textContent = s.yola_cikan ?? 0;
    if (elSorun) elSorun.textContent = s.sorunlu ?? 0;

    const rep = document.getElementById("reportText");
    if (rep) {
      rep.innerHTML = `Toplam Sipariş: <b>${s.total ?? 0}</b><br>Yola Çıkan: <b>${s.yola_cikan ?? 0}</b><br>Sorunlu: <b>${s.sorunlu ?? 0}</b><br>Teslim: <b>${s.teslim ?? 0}</b><br>İade Riski: <b>${s.iade_riski ?? 0}</b>`;
    }
  }

  function renderOrders() {
    const list = document.getElementById("ordersList");
    if (!list) return;
    const q = (state.search || "").toLowerCase().trim();
    const d = (state.dateFilter || "").trim();

    const filtered = (state.orders || []).filter((o) => {
      const no = String(o.siparis_no || o.id || "");
      const ad = String(o.musteri || o.customer || o.alici_adi || "");
      const kp = String(o.kp || o.kargo_no || o.kargo_takip_no || "");
      const tel = String(o.telefon || o.phone || "");
      const tarih = String(o.tarih || "");
      const waDurum = String(o.whatsapp_durumu || "").toLowerCase();
      if (waDurum === "gönderildi") return false;
      if (d && !tarih.includes(d)) return false;
      if (!q) return true;
      return (
        no.toLowerCase().includes(q) ||
        ad.toLowerCase().includes(q) ||
        kp.toLowerCase().includes(q) ||
        tel.toLowerCase().includes(q)
      );
    });

    if (!filtered.length) {
      list.innerHTML = `<div style="background:#09171b;border:1px solid #16333a;border-radius:12px;padding:16px;text-align:center;color:#94a3b8;font-size:13px;">Kayıt bulunamadı.</div>`;
      return;
    }

    list.innerHTML = filtered.slice(0, 80).map((o) => {
      const no = o.siparis_no || o.id || "";
      const ad = o.musteri || o.customer || o.alici_adi || "Müşteri";
      const kp = o.kp || o.kargo_no || o.kargo_takip_no || "";
      const tel = o.telefon || o.phone || "";
      const durum = o.durum || o.status || o.guncel_durum || "Kargoda";
      return `
        <div class="titan-order-card" style="display:flex;justify-content:space-between;align-items:center;gap:8px;background:#09171b;border:1px solid #16333a;border-radius:12px;padding:11px 12px;margin-bottom:8px;">
          <div style="min-width:0;flex:1;">
            <div style="font-weight:700;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${no} • ${ad}</div>
            <div style="font-size:11px;color:#94a3b8;margin-top:3px;">${kp}${kp && tel ? " • " : ""}${tel}</div>
          </div>
          <div style="display:flex;align-items:center;gap:6px;">
            <button type="button" class="titan-wa-btn" data-no="${encodeURIComponent(no)}" style="background:#0f292e;color:#38bdf8;border:1px solid #1e4d57;border-radius:8px;padding:7px 10px;font-weight:800;font-size:12px;cursor:pointer;">WA</button>
            <span style="background:#0d2630;color:#7dd3fc;border:1px solid #194454;border-radius:999px;padding:5px 9px;font-size:11px;font-weight:700;">${durum}</span>
          </div>
        </div>
      `;
    }).join("");

    list.querySelectorAll(".titan-wa-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const no = decodeURIComponent(btn.getAttribute("data-no") || "");
        const order = (state.orders || []).find((x) => String(x.siparis_no || x.id || "") === no) || { siparis_no: no };
        const card = btn.closest(".titan-order-card");
        openWaModal(order, card);
      });
    });
  }

  function openWaModal(order, cardEl) {
    const modal = document.getElementById("titanWaModal");
    const ta = document.getElementById("titanWaText");
    const title = document.getElementById("titanWaTitle");
    const openBtn = document.getElementById("titanWaOpen");
    const markBtn = document.getElementById("titanWaMark");
    if (!modal || !ta || !title || !openBtn || !markBtn) return;

    const no = order.siparis_no || order.id || "";
    const ad = order.musteri || order.customer || order.alici_adi || "Müşterimiz";
    const kp = order.kp || order.kargo_no || order.kargo_takip_no || "";
    const telRaw = String(order.telefon || order.phone || "").replace(/\D/g, "");
    const tel10 = telRaw.startsWith("90") && telRaw.length === 12 ? telRaw.slice(2) : telRaw;
    const durum = order.durum || order.status || order.guncel_durum || "";

    const normOrder = { siparis_no: no, musteri: ad, kp, telefon: tel10, durum };
    title.textContent = `#${no} • ${ad}`;
    ta.value = getWaTemplate(normOrder);

    openBtn.onclick = () => {
      const finalMsg = ta.value;
      copyClipboard(finalMsg);
      const phone = tel10 ? `90${tel10}` : "";
      const enc = encodeURIComponent(finalMsg);
      window.location.href = phone
        ? `https://api.whatsapp.com/send?phone=${phone}&text=${enc}`
        : `https://api.whatsapp.com/send?text=${enc}`;
    };

    markBtn.disabled = false;
    markBtn.textContent = "✓ Mesaj Gönderdim";
    markBtn.onclick = async () => {
      markBtn.disabled = true;
      markBtn.textContent = "Kaydediliyor...";
      try { await markWaSent(normOrder); } catch (_) {}
      state.orders = (state.orders || []).filter((x) => String(x.siparis_no || x.id || "") !== String(no));
      if (cardEl) cardEl.remove();
      modal.style.display = "none";
    };

    modal.style.display = "flex";
  }

  async function refreshAll() {
    const connEl = document.getElementById("titanConnText");
    const badgeEl = document.getElementById("titanBadge");
    try {
      const [sumRes, ordRes] = await Promise.all([
        apiFetch("/api/summary"),
        apiFetch("/api/orders")
      ]);
      state.summary = sumRes || state.summary;
      state.orders = Array.isArray(ordRes) ? ordRes : (ordRes.orders || ordRes.data || []);
      if (connEl) connEl.textContent = `${state.apiBase.replace(/^https?:\/\//, "")} • BAĞLI`;
      if (badgeEl) {
        badgeEl.textContent = "● CANLI";
        badgeEl.style.color = "#2dd4bf";
      }
      renderStats();
      renderOrders();
    } catch (err) {
      if (connEl) connEl.textContent = `${state.apiBase.replace(/^https?:\/\//, "")} • BAĞLANTI YOK`;
      if (badgeEl) {
        badgeEl.textContent = "● ÇEVRİMDIŞI";
        badgeEl.style.color = "#f87171";
      }
    }
  }

  function setTab(tabName) {
    state.tab = tabName;
    document.getElementById("viewCekirdek").style.display = tabName === "cekirdek" ? "block" : "none";
    document.getElementById("viewKuyruklar").style.display = tabName === "kuyruklar" ? "block" : "none";
    document.getElementById("viewRaporlar").style.display = tabName === "raporlar" ? "block" : "none";
    document.getElementById("viewAyarlar").style.display = tabName === "ayarlar" ? "block" : "none";

    document.querySelectorAll("nav button[data-tab]").forEach((b) => {
      const active = b.getAttribute("data-tab") === tabName;
      b.style.background = active ? "#0e2930" : "transparent";
      b.style.color = active ? "#2dd4bf" : "#94a3b8";
    });
    if (tabName === "kuyruklar") renderOrders();
    if (tabName === "raporlar") renderStats();
  }

  function answerQuestion(q) {
    const ql = (q || "").toLowerCase();
    const s = state.summary || {};
    let reply = `Toplam ${s.total ?? 0} sipariş, ${s.yola_cikan ?? 0} yola çıkan ve ${s.sorunlu ?? 0} sorunlu sipariş var.`;
    if (ql.includes("sorun")) {
      reply = `Şu an ${s.sorunlu ?? 0} sorunlu kargo görünüyor.`;
    } else if (ql.includes("iade")) {
      reply = `İade riski taşıyan ${s.iade_riski ?? 0} sipariş bulunuyor.`;
    }
    const spoken = speakWithPrefix(reply);
    const box = document.getElementById("voiceBox");
    if (box) box.textContent = spoken;
  }

  function startVoiceListen() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    const box = document.getElementById("voiceBox");
    if (!SR) {
      answerQuestion("Bugün toplam kaç sipariş var?");
      return;
    }
    const rec = new SR();
    rec.lang = "tr-TR";
    if (box) box.textContent = "Dinleniyor...";
    rec.onresult = (ev) => {
      const txt = ev.results?.[0]?.[0]?.transcript || "";
      answerQuestion(txt);
    };
    rec.onerror = () => {
      answerQuestion("Bugün toplam kaç sipariş var?");
    };
    rec.start();
  }

  function bindEvents() {
    document.querySelectorAll("nav button[data-tab]").forEach((b) => {
      b.addEventListener("click", () => setTab(b.getAttribute("data-tab")));
    });

    document.getElementById("titanWaClose").addEventListener("click", () => {
      document.getElementById("titanWaModal").style.display = "none";
    });

    document.getElementById("btnKonus").addEventListener("click", startVoiceListen);
    document.getElementById("btnTekrarOku").addEventListener("click", () => {
      speakWithPrefix(state.lastSpoken || "Toplam sipariş durumu hazır.");
    });

    document.querySelectorAll("button[data-ask]").forEach((b) => {
      b.addEventListener("click", () => answerQuestion(b.getAttribute("data-ask")));
    });

    document.getElementById("btnYenile").addEventListener("click", refreshAll);

    document.getElementById("btnHizliTara").addEventListener("click", async () => {
      try { await apiFetch("/api/run-bot", { method: "POST" }); } catch (_) {}
      speakWithPrefix("Hızlı tarama başlatıldı.");
      setTimeout(refreshAll, 1200);
    });

    document.getElementById("btnTumuTara").addEventListener("click", async () => {
      try { await apiFetch("/api/run-bot", { method: "POST" }); } catch (_) {}
      speakWithPrefix("Tüm sipariş taraması başlatıldı.");
      setTimeout(refreshAll, 1200);
    });

    document.getElementById("btnDurdur").addEventListener("click", async () => {
      try { await apiFetch("/api/stop-bot", { method: "POST" }); } catch (_) {}
      speakWithPrefix("Tarama durduruldu.");
    });

    document.getElementById("searchInput").addEventListener("input", (e) => {
      state.search = e.target.value;
      renderOrders();
    });

    document.getElementById("dateInput").addEventListener("change", (e) => {
      const v = e.target.value;
      if (v && v.includes("-")) {
        const parts = v.split("-");
        state.dateFilter = `${parts[2]}.${parts[1]}.${parts[0]}`;
      } else {
        state.dateFilter = v;
      }
      renderOrders();
    });

    document.getElementById("btnSaveCfg").addEventListener("click", () => {
      const u = (document.getElementById("cfgUrl").value || DEFAULT_API).trim();
      const k = (document.getElementById("cfgKey").value || DEFAULT_KEY).trim();
      state.apiBase = u;
      state.apiKey = k;
      localStorage.setItem("titan_api_url", u);
      localStorage.setItem("titan_api_key", k);
      setTab("cekirdek");
      refreshAll();
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    ensureShell();
    bindEvents();
    refreshAll();
  });
})();
