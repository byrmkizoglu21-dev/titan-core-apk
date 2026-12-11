(function () {
  const DEFAULT_API = "http://93.177.102.148:5000";
  const DEFAULT_KEY = "titan1234";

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
    const msg = String(text || "").startsWith("Tabii ki haşmetlim")
      ? String(text)
      : `Tabii ki haşmetlim. ${String(text || "")}`;
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(msg);
      u.lang = "tr-TR";
      window.speechSynthesis.speak(u);
    }
    return msg;
  }

  window.speakWithPrefix = speakWithPrefix;
  window.getWaTemplate = getWaTemplate;

  if ("speechSynthesis" in window && !window._titanSpeechHooked) {
    window._titanSpeechHooked = true;
    const origSpeak = window.speechSynthesis.speak.bind(window.speechSynthesis);
    window.speechSynthesis.speak = function (utt) {
      if (utt && typeof utt.text === "string" && !utt.text.startsWith("Tabii ki haşmetlim")) {
        utt.text = `Tabii ki haşmetlim. ${utt.text}`;
      }
      return origSpeak(utt);
    };
  }

  async function markWaSent(order) {
    if (!order || !order.siparis_no) return;
    const baseUrl = localStorage.getItem("titan_api_url") || DEFAULT_API;
    const apiKey = localStorage.getItem("titan_api_key") || DEFAULT_KEY;
    await fetch(`${baseUrl}/api/orders/${encodeURIComponent(order.siparis_no)}/wa-sent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-API-Key": apiKey }
    });
  }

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

  function parseOrderFromButton(btn) {
    let cur = btn.parentElement;
    let card = null;
    for (let i = 0; i < 6 && cur; i++) {
      const t = (cur.innerText || "").trim();
      if (/\bKP\d{6,}\b/i.test(t) && t.length < 400) {
        card = cur;
        break;
      }
      cur = cur.parentElement;
    }
    const raw = card ? card.innerText : "";
    const lines = raw.split("\n").map((s) => s.trim()).filter(Boolean);
    const headerLine = lines.find((l) => /\d{3,6}/.test(l) && !/kargoda|teslim|bekliyor|hazır/i.test(l) && l.toLowerCase() !== "wa") || "";
    const noMatch = headerLine.match(/\b(\d{3,6})\b/) || raw.match(/\b(\d{3,6})\b/);
    const musteri = headerLine
      .replace(/^\d+\s*[•·-]\s*/, "")
      .replace(/\bWA\b/gi, "")
      .trim() || "Müşterimiz";
    const kpMatch = raw.match(/\b(KP\d+)\b/i);
    const telMatch = raw.replace(/\s+/g, "").match(/(?:90)?(5\d{9})/);
    return {
      siparis_no: noMatch ? noMatch[1] : "",
      musteri,
      kp: kpMatch ? kpMatch[1] : "",
      telefon: telMatch ? telMatch[1] : "",
      durum: raw,
      cardEl: card
    };
  }

  function ensureModal() {
    let m = document.getElementById("titanWaModal");
    if (m) return m;
    m = document.createElement("div");
    m.id = "titanWaModal";
    m.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,.8);z-index:99999;display:none;align-items:center;justify-content:center;padding:16px;";
    m.innerHTML = `<div style="width:100%;max-width:420px;background:#0b1619;color:#e6f7f5;border:1px solid #1e4247;border-radius:14px;padding:16px;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
        <strong id="titanWaTitle">WhatsApp</strong>
        <button id="titanWaClose" type="button" style="background:#16292e;color:#fff;border:none;border-radius:8px;padding:4px 10px;">✕</button>
      </div>
      <textarea id="titanWaText" rows="9" style="width:100%;background:#071013;color:#e6f7f5;border:1px solid #1e4247;border-radius:10px;padding:10px;font-size:12px;"></textarea>
      <div style="display:flex;gap:8px;margin-top:10px;">
        <button id="titanWaOpen" type="button" style="flex:1;background:#0284c7;color:#fff;border:none;border-radius:8px;padding:10px;font-weight:700;">WA Aç</button>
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
      e.preventDefault();
      e.stopImmediatePropagation();

      const order = parseOrderFromButton(btn);
      const modal = ensureModal();
      const ta = modal.querySelector("#titanWaText");
      const msg = getWaTemplate(order);

      modal.querySelector("#titanWaTitle").textContent = `#${order.siparis_no} • ${order.musteri}`;
      ta.value = msg;

      modal.querySelector("#titanWaOpen").onclick = () => {
        const finalMsg = ta.value;
        copyClipboard(finalMsg);
        const phone = order.telefon ? `90${order.telefon}` : "";
        const enc = encodeURIComponent(finalMsg);
        window.location.href = phone
          ? `https://api.whatsapp.com/send?phone=${phone}&text=${enc}`
          : `https://api.whatsapp.com/send?text=${enc}`;
      };

      const markBtn = modal.querySelector("#titanWaMark");
      markBtn.disabled = false;
      markBtn.textContent = "✓ Mesaj Gönderdim";
      markBtn.onclick = async () => {
        markBtn.disabled = true;
        markBtn.textContent = "Kaydediliyor...";
        try { await markWaSent(order); } catch (_) {}
        if (order.cardEl) order.cardEl.remove();
        modal.style.display = "none";
      };

      modal.style.display = "flex";
    }
  }, true);
})();
