// Satın alma, geri satma ve tıbbi malzeme kullanımı (saf mantık).
import { AgentData, DEFAULT_SKILL_PRICE, Purchase, Skill, fmt, uid } from "./shared";
import { CatalogItem, SHIELD_ARMOR, findItem, shieldItemId, shieldKind } from "./catalog";
import { MedDef, PartId, applyMed, medDef, medUseful } from "./health";

export interface EconResult {
  data: AgentData;
  ok: boolean;
  msg: string;
}

const fail = (data: AgentData, msg: string): EconResult => ({ data, ok: false, msg });

/** Yetenek alınınca ne olur: tek şarjlılar dolar, çok şarjlılarda +1 şarj */
export function buySkillResult(s: Skill): Skill | null {
  if (s.ult || s.state === "active") return null;
  const max = s.maxCharges ?? 1;
  if (max > 1) {
    const ch = s.charges ?? max;
    if (s.state === "used" || ch === 0) return { ...s, state: "ready", charges: 1 };
    if (ch < max) return { ...s, charges: ch + 1 };
    return null;
  }
  return s.state === "used" ? { ...s, state: "ready" } : null;
}

export function buyWeapon(d: AgentData, w: CatalogItem, round: number): EconResult {
  if ((d.weapon || "classic") === w.id) return fail(d, "Bunu zaten kuşandın.");
  let credits = d.credits;
  let buys = d.buys;
  let prev = d.weapon;
  // Bu tur aldığın silahın üstüne yenisini alırsan eskisi otomatik satılır
  const last = buys.find((p) => p.kind === "weapon" && p.item === d.weapon);
  if (last) {
    credits += last.price;
    buys = buys.filter((p) => p !== last);
    prev = last.prevWeapon;
  }
  if (credits < w.price) return fail(d, "Yeterli kredin yok.");
  const p: Purchase = { id: uid(), kind: "weapon", item: w.id, name: w.name, price: w.price, round, ...(prev ? { prevWeapon: prev } : {}) };
  return {
    data: { ...d, credits: credits - w.price, weapon: w.id, buys: [...buys, p] },
    ok: true,
    msg: `${w.name} satın alındı${w.price ? ` (−${fmt(w.price)})` : ""}`,
  };
}

export function buyShield(d: AgentData, w: CatalogItem, round: number): EconResult {
  const kind = shieldKind(w);
  if (d.shield === kind && d.health.armor >= SHIELD_ARMOR[kind]) return fail(d, "Bu kalkan zaten dolu.");
  if (d.shield === "heavy" && kind === "light" && d.health.armor > SHIELD_ARMOR.light) return fail(d, "Zaten ağır kalkanın var.");
  let credits = d.credits;
  let buys = d.buys;
  let prevShield = d.shield;
  let prevArmor = d.health.armor;
  let prevArmorMax = d.health.armorMax;
  const last = buys.find((p) => p.kind === "shield");
  if (last) {
    credits += last.price;
    buys = buys.filter((p) => p !== last);
    prevShield = last.prevShield;
    prevArmor = last.prevArmor ?? 0;
    prevArmorMax = last.prevArmorMax ?? 0;
  }
  if (credits < w.price) return fail(d, "Yeterli kredin yok.");
  const armor = SHIELD_ARMOR[kind];
  const p: Purchase = {
    id: uid(), kind: "shield", item: w.id, name: w.name, price: w.price, round,
    ...(prevShield ? { prevShield } : {}), prevArmor, prevArmorMax,
  };
  return {
    data: { ...d, credits: credits - w.price, shield: kind, health: { ...d.health, armor, armorMax: armor }, buys: [...buys, p] },
    ok: true,
    msg: `${w.name} satın alındı (−${fmt(w.price)})`,
  };
}

export function buySkill(d: AgentData, skillId: string, round: number): EconResult {
  const s = d.skills.find((x) => x.id === skillId);
  if (!s || s.ult) return fail(d, "Ultiler satın alınmaz, puanla dolar.");
  const next = buySkillResult(s);
  if (!next) return fail(d, "Bu yetenek zaten dolu.");
  const price = s.price ?? DEFAULT_SKILL_PRICE;
  if (d.credits < price) return fail(d, "Yeterli kredin yok.");
  const p: Purchase = { id: uid(), kind: "skill", item: s.id, name: s.name || s.key, price, round, prevSkill: s };
  return {
    data: { ...d, credits: d.credits - price, skills: d.skills.map((x) => (x.id === s.id ? next : x)), buys: [...d.buys, p] },
    ok: true,
    msg: `${s.name || s.key} satın alındı${price ? ` (−${fmt(price)})` : ""}`,
  };
}

export function buyMed(d: AgentData, med: MedDef, round: number): EconResult {
  if (d.credits < med.price) return fail(d, "Yeterli kredin yok.");
  const p: Purchase = { id: uid(), kind: "med", item: med.id, name: med.name, price: med.price, round };
  return {
    data: { ...d, credits: d.credits - med.price, meds: { ...d.meds, [med.id]: (d.meds[med.id] ?? 0) + 1 }, buys: [...d.buys, p] },
    ok: true,
    msg: `${med.name} satın alındı (−${fmt(med.price)})`,
  };
}

/** Bu alım şu an geri satılabilir mi? (silah/kalkan elde duruyor, yetenek değişmemiş, malzeme kullanılmamış) */
export function refundable(d: AgentData, p: Purchase): boolean {
  switch (p.kind) {
    case "weapon":
      return d.weapon === p.item;
    case "shield":
      return d.buys.filter((x) => x.kind === "shield").pop() === p;
    case "skill": {
      const later = d.buys.filter((x) => x.kind === "skill" && x.item === p.item).pop();
      const s = d.skills.find((x) => x.id === p.item);
      return later === p && !!s && s.state !== "active";
    }
    case "med":
      return (d.meds[p.item] ?? 0) > 0;
  }
}

export function refund(d: AgentData, purchaseId: string): EconResult {
  const p = d.buys.find((x) => x.id === purchaseId);
  if (!p) return fail(d, "Bu alım bulunamadı.");
  if (!refundable(d, p)) return fail(d, "Bu alım artık geri satılamaz.");
  const buys = d.buys.filter((x) => x !== p);
  const base = { ...d, credits: d.credits + p.price, buys };
  let data: AgentData = base;
  switch (p.kind) {
    case "weapon": {
      const { weapon: _w, ...rest } = base;
      data = p.prevWeapon ? { ...rest, weapon: p.prevWeapon } : rest;
      break;
    }
    case "shield": {
      const { shield: _s, ...rest } = base;
      data = {
        ...rest,
        ...(p.prevShield ? { shield: p.prevShield } : {}),
        health: { ...d.health, armor: p.prevArmor ?? 0, armorMax: p.prevArmorMax ?? 0 },
      };
      break;
    }
    case "skill":
      if (p.prevSkill) data = { ...base, skills: d.skills.map((x) => (x.id === p.item ? { ...x, state: p.prevSkill!.state, charges: p.prevSkill!.charges } : x)) };
      break;
    case "med": {
      const left = (d.meds[p.item] ?? 0) - 1;
      const meds = { ...d.meds };
      if (left > 0) meds[p.item] = left;
      else delete meds[p.item];
      data = { ...base, meds };
      break;
    }
  }
  return { data, ok: true, msg: `${p.name} geri satıldı (+${fmt(p.price)})` };
}

export function useMed(d: AgentData, medId: string, part: PartId | null): EconResult {
  const med = medDef(medId);
  if (!med) return fail(d, "Bilinmeyen malzeme.");
  if ((d.meds[medId] ?? 0) <= 0) return fail(d, `${med.name} kalmadı.`);
  if (!medUseful(d.health, med, part)) return fail(d, `${med.name} burada işe yaramaz.`);
  const left = (d.meds[medId] ?? 0) - 1;
  const meds = { ...d.meds };
  if (left > 0) meds[medId] = left;
  else delete meds[medId];
  // Kullanılan malzeme artık geri satılamaz: bu turun en son alım kaydını düş
  const idx = [...d.buys].reverse().findIndex((p) => p.kind === "med" && p.item === medId);
  const buys = idx < 0 || left >= d.buys.filter((p) => p.kind === "med" && p.item === medId).length
    ? d.buys
    : d.buys.filter((_, i) => i !== d.buys.length - 1 - idx);
  return { data: { ...d, meds, buys, health: applyMed(d.health, med, part) }, ok: true, msg: `${med.name} kullanıldı` };
}

export const weaponName = (d: AgentData) => findItem(d.weapon)?.name ?? (d.weapon || "Classic");
export const shieldName = (d: AgentData) => (d.shield ? findItem(shieldItemId(d.shield))?.name ?? "Kalkan" : "Yok");
