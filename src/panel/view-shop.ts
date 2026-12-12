// Mağaza: silah, kalkan, yetenek, tıbbi malzeme; bu turun alımlarını geri satma
import { visibleSkills, AgentData, DEFAULT_SKILL_PRICE, SHOP_OPEN_KEY, START_CREDITS, fmt } from "../shared";
import { CATEGORIES, findItem, getCatalog, shieldKind } from "../catalog";
import { MEDS, medDef } from "../health";
import { buyMed, buyShield, buySkill, buySkillResult, buyWeapon, refund, refundable, shieldName, weaponName, EconResult } from "../econ";
import { canRefund, shopIsOpen } from "../round";
import { AgentRef, S, agents, canControl, esc, findAgent, isGM, label, myAgents, notify, setRoomMeta, snapshot, updateAgents } from "./state";
import { cr } from "./ui";
import { logged, pushLog } from "./log";

export const shopOpen = () => shopIsOpen(S.roomMeta, S.round);

/** Alışveriş yapılacak ajan: GM herkes için, oyuncu sadece kendi ajanları için */
export function buyerOf(): AgentRef | undefined {
  const list = isGM() ? agents() : myAgents();
  return list.find((a) => a.t.id === S.buyer) ?? list.find((a) => a.t.id === S.focus) ?? list.find((a) => S.selection.includes(a.t.id)) ?? list[0];
}

function purchasesHtml(a: AgentRef, compact = false) {
  const d = a.d;
  if (!d.buys.length) return compact ? "" : `<div class="hint">Bu tur henüz bir şey almadın.</div>`;
  const allow = canRefund(S.round) && canControl(a);
  const rows = d.buys
    .map((p) => {
      const ok = allow && refundable(d, p);
      return `<div class="buyrow"><span>${esc(p.name)}</span><span class="meta">${cr(p.price)}</span>
        <button class="icon" data-act="shop-refund" data-token="${a.t.id}" data-id="${p.id}" ${ok ? "" : "disabled"}
          title="${!canRefund(S.round) ? "Savaş başladı, artık geri satılamaz" : ok ? `Geri sat (+${fmt(p.price)})` : "Kullanıldı / değişti, geri satılamaz"}">↩ Sat</button></div>`;
    })
    .join("");
  return `<div class="buys"><div class="vhead sm">Bu tur aldıkların ${canRefund(S.round) ? "· geri satılabilir" : "· kesinleşti"}</div>${rows}</div>`;
}

export { purchasesHtml };

function weaponsHtml(d: AgentData, canBuy: boolean, tokenId: string) {
  const catalog = getCatalog();
  return CATEGORIES.map(([cat, lbl]) => {
    const items = catalog.filter((w) => w.cat === cat);
    if (!items.length) return "";
    const tiles = items
      .map((w) => {
        const owned = w.shield ? d.shield === shieldKind(w) && d.health.armor > 0 : (d.weapon || "classic") === w.id;
        const lower = w.shield && d.shield === "heavy" && shieldKind(w) === "light" && d.health.armor > 25;
        const poor = !owned && d.credits < w.price;
        const off = owned || lower || !canBuy || poor;
        const tag = owned ? "KUŞANILDI" : lower ? "AĞIR VAR" : !canBuy ? "KAPALI" : poor ? "YETERSİZ" : "";
        const act = w.shield ? "shop-buy-shield" : "shop-buy-weapon";
        const price = w.price > 0 ? cr(w.price) : "ÜCRETSİZ";
        const glyph = w.shield ? `<span class="tglyph">${shieldKind(w) === "heavy" ? "🛡🛡" : "🛡"}</span>` : "";
        return `<button class="tile ${owned ? "owned" : ""} ${off && !owned ? "off" : ""} ${poor ? "poor" : ""}" data-act="${act}" data-token="${tokenId}" data-id="${esc(w.id)}" ${off ? "disabled" : ""} title="${esc(w.name)} — ${w.price > 0 ? fmt(w.price) : "ücretsiz"}${w.shield ? ` · ${shieldKind(w) === "heavy" ? 50 : 25} zırh` : ""}">
          <span class="tprice">${tag || price}</span>
          <img class="timg" data-opt="1" src="/magaza/${encodeURIComponent(w.id)}.png" alt="" draggable="false">${glyph}
          <span class="tname" lang="en">${esc(w.name)}</span>
        </button>`;
      })
      .join("");
    return `<section class="vsec"><div class="vhead">${lbl}</div><div class="tgrid">${tiles}</div></section>`;
  }).join("");
}

function abilitiesHtml(d: AgentData, canBuy: boolean, tokenId: string) {
  const tiles = visibleSkills(d)
    .map((s) => {
      const price = s.price ?? DEFAULT_SKILL_PRICE;
      const max = s.maxCharges ?? 1;
      const nm = esc(s.name || s.key);
      const ico = s.icon ? `<img class="aimg" src="${esc(s.icon.url)}" alt="" draggable="false">` : `<span class="akey">${esc(s.key)}</span>`;
      if (s.ult) return `<div class="atile ult"><span class="astate">${s.points ?? 0}/${s.maxPoints ?? 7} PUAN</span>${ico}<span class="tname">${nm}</span></div>`;
      const next = buySkillResult(s);
      const poor = !!next && d.credits < price;
      const off = !next || !canBuy || poor;
      const full = !next && s.state !== "active";
      const state = max > 1 ? `${s.charges ?? max}/${max} ŞARJ` : s.state === "active" ? "AKTİF" : s.state === "used" ? "YOK" : "DOLU";
      const tag = !next ? state : !canBuy ? "KAPALI" : poor ? "YETERSİZ" : price > 0 ? cr(price) : "ÜCRETSİZ";
      return `<button class="atile ${full ? "owned" : ""} ${off && !full ? "off" : ""} ${poor ? "poor" : ""}" data-act="shop-buy-skill" data-token="${tokenId}" data-skill="${s.id}" ${off ? "disabled" : ""} title="${nm} — ${state}">
        <span class="astate">${state}</span>${ico}<span class="tname">${nm}</span><span class="tprice b">${tag}</span></button>`;
    })
    .join("");
  return `<section class="vsec"><div class="vhead">Yetenekler</div><div class="agrid">${tiles || '<div class="empty">Bu ajanın yeteneği yok.</div>'}</div></section>`;
}

function medsHtml(d: AgentData, canBuy: boolean, tokenId: string) {
  const tiles = MEDS.map((m) => {
    const poor = d.credits < m.price;
    const off = !canBuy || poor;
    const have = d.meds[m.id] ?? 0;
    return `<button class="tile med ${off ? "off" : ""} ${poor ? "poor" : ""}" data-act="shop-buy-med" data-token="${tokenId}" data-id="${m.id}" ${off ? "disabled" : ""} title="${esc(m.desc)}">
      <span class="tprice">${!canBuy ? "KAPALI" : poor ? "YETERSİZ" : cr(m.price)}</span>
      <span class="tname">${esc(m.name)}${have ? ` <b class="have">×${have}</b>` : ""}</span>
      <span class="tdesc">${esc(m.desc)}</span>
    </button>`;
  }).join("");
  return `<section class="vsec"><div class="vhead">Medikal</div><div class="tgrid">${tiles}</div></section>`;
}

export function renderShop(): string {
  const buyer = buyerOf();
  if (!buyer) {
    return `<div class="empty">${isGM() ? "Mağaza için önce bir ajan eklemelisin." : "Sana atanmış bir ajan yok.<br>DM'in Tablo sekmesinden tokenını sana atamasını iste."}</div>`;
  }
  const d = buyer.d;
  const gm = isGM();
  const open = shopOpen();
  const canBuy = (open || gm) && !d.health.dead;
  const list = gm ? agents() : myAgents();
  const options = list.map((a) => `<option value="${a.t.id}" ${a.t.id === buyer.t.id ? "selected" : ""}>${esc(label(a))}</option>`).join("");

  const r = S.round;
  const banner = d.health.dead
    ? `<div class="closed">☠ Bu ajan öldü, alışveriş yapamaz.</div>`
    : !open
      ? `<div class="closed">🔒 ${r.phase === "combat" ? "Savaş sürüyor, mağaza kapalı" : "Mağaza kapalı"}${gm ? " (GM olarak yine de alabilirsin)" : ""}</div>`
      : r.phase === "buy" ? `<div class="openbar">🛒 Tur ${r.n} satın alma fazı · aldıklarını savaş başlayana kadar geri satabilirsin</div>` : "";

  const gmBar = gm
    ? `<div class="gmbar">
         <label class="num" title="Seçili ajanın kredisi">Kredi <input type="number" min="0" max="999999" step="50" data-shop="credits" data-token="${buyer.t.id}" value="${d.credits}"></label>
         <label class="num" title="Herkese verilecek miktar"><input type="number" min="0" max="99999" step="100" data-shop="give" value="${S.give}"></label>
         <button data-act="shop-give-all" title="Bütün ajanlara bu kadar kredi ver">Herkese ver</button>
         <span class="spacer"></span>
         ${r.phase === "idle"
           ? `<button class="${open ? "" : "danger"}" data-act="shop-toggle" title="Oyuncular için mağazayı aç/kapat">${open ? "🔓 Açık" : "🔒 Kapalı"}</button>`
           : `<span class="hint">Mağazayı tur fazı yönetiyor</span>`}
       </div>`
    : "";

  return `<div class="shop vlr">
    ${banner}
    <div class="buyer">
      <label>${gm ? "Alıcı" : "Ajan"} <select data-shop="buyer" ${list.length < 2 ? "disabled" : ""}>${options}</select></label>
      <div class="wallet" title="Kredi">${cr(d.credits)}</div>
    </div>
    <div class="loadout"><span>🔫 ${esc(weaponName(d))}</span><span>🛡 ${esc(shieldName(d))}${d.health.armorMax ? ` (${d.health.armor}/${d.health.armorMax})` : ""}</span>
      <span>💊 ${Object.entries(d.meds).map(([k, n]) => `${esc(medDef(k)?.name ?? k)}×${n}`).join(", ") || "yok"}</span></div>
    ${gmBar}
    ${purchasesHtml(buyer, true)}
    ${weaponsHtml(d, canBuy, buyer.t.id)}
    ${abilitiesHtml(d, canBuy, buyer.t.id)}
    ${medsHtml(d, canBuy, buyer.t.id)}
    <p class="hint">Yetenek fiyatları GM'in düzenleme ekranından ayarlanır. Ultiler satın alınmaz, puanla dolar. Kalkan göğüs ve mideye gelen hasarı emer (hafif 25, ağır 50).</p>
  </div>`;
}

/** Ekonomi işlemini uygula, bildir, günlüğe yaz */
async function econ(tokenId: string, fn: (d: AgentData) => EconResult) {
  const a = findAgent(tokenId);
  if (!a) return;
  if (!canControl(a)) {
    notify("Sadece kendi ajanın için alışveriş yapabilirsin.", "WARNING");
    return;
  }
  if (!shopOpen() && !isGM()) {
    notify("Mağaza kapalı.", "WARNING");
    return;
  }
  let res: EconResult | null = null;
  const snap = snapshot([tokenId]);
  const ok = await updateAgents([tokenId], (cur) => {
    if (!cur) return cur;
    res = fn(cur);
    return res.data;
  });
  const r = res as EconResult | null;
  if (!ok || !r) return;
  notify(r.msg, r.ok ? "SUCCESS" : "WARNING");
  if (r.ok) pushLog(`${label(a)}: ${r.msg}`, snap);
}

export async function clickShop(act: string, ds: DOMStringMap): Promise<boolean> {
  const tokenId = ds.token ?? "";
  const round = S.round.n;
  switch (act) {
    case "shop-buy-weapon": {
      const w = findItem(ds.id);
      if (w) await econ(tokenId, (d) => buyWeapon(d, w, round));
      return true;
    }
    case "shop-buy-shield": {
      const w = findItem(ds.id);
      if (w) await econ(tokenId, (d) => buyShield(d, w, round));
      return true;
    }
    case "shop-buy-skill":
      await econ(tokenId, (d) => buySkill(d, ds.skill ?? "", round));
      return true;
    case "shop-buy-med": {
      const m = medDef(ds.id ?? "");
      if (m) await econ(tokenId, (d) => buyMed(d, m, round));
      return true;
    }
    case "shop-refund":
      if (!canRefund(S.round)) {
        notify("Savaş başladı, artık geri satılamaz.", "WARNING");
        return true;
      }
      await econ(tokenId, (d) => refund(d, ds.id ?? ""));
      return true;
    case "shop-toggle":
      if (isGM()) await setRoomMeta({ [SHOP_OPEN_KEY]: !shopOpen() });
      return true;
    case "shop-give-all": {
      if (!isGM()) return true;
      const amt = Math.max(0, Math.min(99999, Math.round(S.give) || 0));
      if (!amt) return true;
      const ids = agents().map((a) => a.t.id);
      await logged(ids, `Herkese +${fmt(amt)} kredi`, () =>
        updateAgents(ids, (d) => d && { ...d, credits: Math.min(999999, (d.credits ?? START_CREDITS) + amt) }),
      );
      notify(`Herkese +${fmt(amt)} kredi verildi`, "SUCCESS");
      return true;
    }
  }
  return false;
}

export function changeShop(el: HTMLInputElement | HTMLSelectElement): boolean {
  const kind = el.dataset.shop;
  if (!kind) return false;
  if (kind === "buyer") {
    S.buyer = el.value;
    S.focus = el.value;
    return false; // yeniden çiz
  }
  if (kind === "give") {
    S.give = Math.max(0, Math.min(99999, parseInt(el.value) || 0));
    return true;
  }
  if (kind === "credits" && isGM()) {
    const id = el.dataset.token ?? "";
    const a = findAgent(id);
    const v = Math.max(0, Math.min(999999, parseInt(el.value) || 0));
    if (a) logged([id], `${label(a)}: kredi ${fmt(a.d.credits)} → ${fmt(v)}`, () => updateAgents([id], (d) => d && { ...d, credits: v }));
    return true;
  }
  return true;
}
