// Escape From Tarkov tarzı can sistemi (saf mantık, SDK yok).
//
// 7 bölge: Kafa 35, Göğüs 85, Mide 70, Kollar 60, Bacaklar 65 (toplam 440).
// - Kafa ya da Göğüs 0'a inerse karakter ölür.
// - Diğer bölgeler 0'a inince "kararır" (siyah). Kararmış bölgeye gelen hasar,
//   bölgenin çarpanıyla (kol 0.7, bacak 1.0, mide 1.5) sağlam bölgelere eşit dağılır.
// - Kalkan (zırh) göğüs ve mideye gelen hasarı önce kendi üstüne alır.
// - Kanama (hafif / ağır) ve kırık bölge bazında tutulur. Kanama her tur sonunda hasar verir.

export type PartId = "head" | "thorax" | "stomach" | "larm" | "rarm" | "lleg" | "rleg";
export type Bleed = "light" | "heavy";

export interface PartDef {
  id: PartId;
  name: string;
  short: string;
  max: number;
  /** Kararmışken gelen hasarın yayılma çarpanı; 0 = hayati bölge */
  spread: number;
}

export const PARTS: PartDef[] = [
  { id: "head", name: "Kafa", short: "KF", max: 35, spread: 0 },
  { id: "thorax", name: "Göğüs", short: "GÖ", max: 85, spread: 0 },
  { id: "stomach", name: "Mide", short: "Mİ", max: 70, spread: 1.5 },
  { id: "larm", name: "Sol kol", short: "SK", max: 60, spread: 0.7 },
  { id: "rarm", name: "Sağ kol", short: "SğK", max: 60, spread: 0.7 },
  { id: "lleg", name: "Sol bacak", short: "SB", max: 65, spread: 1 },
  { id: "rleg", name: "Sağ bacak", short: "SğB", max: 65, spread: 1 },
];
export const PART_IDS = PARTS.map((p) => p.id);
export const partDef = (id: PartId) => PARTS.find((p) => p.id === id)!;
export const isVital = (id: PartId) => partDef(id).spread === 0;
/** Zırhın koruduğu bölgeler */
export const ARMORED: PartId[] = ["thorax", "stomach"];

export interface PartState {
  hp: number;
  max: number;
  bleed?: Bleed;
  fracture?: boolean;
}

export interface Health {
  parts: Record<PartId, PartState>;
  armor: number;
  armorMax: number;
  dead?: boolean;
  /** Ağrı kesici etkisi (tur sonunda biter) */
  painkiller?: boolean;
}

export function defaultHealth(): Health {
  const parts = {} as Record<PartId, PartState>;
  for (const p of PARTS) parts[p.id] = { hp: p.max, max: p.max };
  return { parts, armor: 0, armorMax: 0 };
}

const num = (v: unknown, min: number, max: number, fb: number) => {
  const n = typeof v === "number" && Number.isFinite(v) ? v : fb;
  return Math.min(max, Math.max(min, Math.round(n)));
};

export function sanitizeHealth(raw: unknown): Health {
  const h = defaultHealth();
  if (!raw || typeof raw !== "object") return h;
  const r = raw as Record<string, unknown>;
  const parts = (r.parts ?? {}) as Record<string, Record<string, unknown>>;
  for (const p of PARTS) {
    const s = parts[p.id];
    if (!s || typeof s !== "object") continue;
    const max = num(s.max, 1, 999, p.max);
    const st: PartState = { hp: num(s.hp, 0, max, max), max };
    if (s.bleed === "light" || s.bleed === "heavy") st.bleed = s.bleed;
    if (s.fracture === true) st.fracture = true;
    h.parts[p.id] = st;
  }
  h.armorMax = num(r.armorMax, 0, 999, 0);
  h.armor = num(r.armor, 0, h.armorMax, 0);
  if (r.dead === true) h.dead = true;
  if (r.painkiller === true) h.painkiller = true;
  // Hayati bölge 0 ise ölü say
  if (h.parts.head.hp === 0 || h.parts.thorax.hp === 0) h.dead = true;
  return h;
}

const clone = (h: Health): Health => JSON.parse(JSON.stringify(h));

export function totals(h: Health) {
  let hp = 0;
  let max = 0;
  for (const p of PARTS) {
    hp += h.parts[p.id].hp;
    max += h.parts[p.id].max;
  }
  return { hp, max };
}

export const isBlacked = (h: Health, id: PartId) => h.parts[id].hp <= 0;

export function statusSummary(h: Health) {
  const blacked = PARTS.filter((p) => p.spread > 0 && h.parts[p.id].hp <= 0).map((p) => p.id);
  const bleeding = PARTS.filter((p) => h.parts[p.id].bleed).map((p) => p.id);
  const heavy = PARTS.some((p) => h.parts[p.id].bleed === "heavy");
  const fractures = PARTS.filter((p) => h.parts[p.id].fracture).map((p) => p.id);
  const pain = !h.painkiller && (fractures.length > 0 || blacked.length > 0);
  return { blacked, bleeding, heavy, fractures, pain };
}

/** Bölgenin doluluk oranına göre Tarkov renkleri */
export function partColor(st: PartState): string {
  if (st.hp <= 0) return "#111317";
  const r = st.hp / st.max;
  if (r > 0.75) return "#5fbf4a";
  if (r > 0.5) return "#c8c33c";
  if (r > 0.25) return "#d9822b";
  return "#c4372f";
}

export interface DamageResult {
  health: Health;
  absorbed: number;
  lines: string[];
}

/** Hasar uygular. ignoreArmor: kanama gibi zırhı delen hasarlar. */
export function applyDamage(input: Health, part: PartId, amount: number, ignoreArmor = false): DamageResult {
  const h = clone(input);
  const lines: string[] = [];
  let dmg = Math.max(0, Math.round(amount));
  let absorbed = 0;
  if (h.dead || dmg <= 0) return { health: h, absorbed, lines };

  if (!ignoreArmor && ARMORED.includes(part) && h.armor > 0) {
    absorbed = Math.min(h.armor, dmg);
    h.armor -= absorbed;
    dmg -= absorbed;
    lines.push(`Kalkan ${absorbed} hasar emdi`);
  }
  if (dmg <= 0) return { health: h, absorbed, lines };

  const st = h.parts[part];
  const def = partDef(part);
  let toSpread = 0;

  if (st.hp > 0) {
    const take = Math.min(st.hp, dmg);
    st.hp -= take;
    const overflow = dmg - take;
    if (st.hp === 0) {
      if (isVital(part)) {
        h.dead = true;
        lines.push(`${def.name} 0'a indi — ÖLDÜ`);
        return { health: h, absorbed, lines };
      }
      lines.push(`${def.name} karardı`);
    }
    if (overflow > 0) toSpread = overflow * def.spread;
  } else {
    toSpread = dmg * def.spread;
  }

  if (toSpread > 0) {
    const targets = PARTS.filter((p) => p.id !== part && h.parts[p.id].hp > 0);
    if (!targets.length) {
      h.dead = true;
      lines.push("Sağlam bölge kalmadı — ÖLDÜ");
      return { health: h, absorbed, lines };
    }
    const each = toSpread / targets.length;
    lines.push(`${Math.round(toSpread)} hasar diğer bölgelere yayıldı`);
    for (const t of targets) {
      const ts = h.parts[t.id];
      ts.hp = Math.max(0, Math.round(ts.hp - each));
      if (ts.hp === 0) {
        if (isVital(t.id)) {
          h.dead = true;
          lines.push(`${t.name} 0'a indi — ÖLDÜ`);
        } else lines.push(`${t.name} karardı`);
      }
    }
  }
  return { health: h, absorbed, lines };
}

/** Tek bölgeyi iyileştirir (kararmış bölge iyileşmez, cerrahi gerekir) */
export function healPart(input: Health, part: PartId, amount: number): Health {
  const h = clone(input);
  const st = h.parts[part];
  if (h.dead || st.hp <= 0) return h;
  st.hp = Math.min(st.max, st.hp + Math.max(0, Math.round(amount)));
  return h;
}

/** Medkit gibi: önce seçilen bölge, artan miktar en çok hasarlı sağlam bölgelere */
export function healPool(input: Health, amount: number, first?: PartId): Health {
  let h = clone(input);
  let left = Math.max(0, Math.round(amount));
  if (h.dead) return h;
  const order = (): PartId[] => {
    const rest = PARTS.filter((p) => h.parts[p.id].hp > 0 && h.parts[p.id].hp < h.parts[p.id].max)
      .sort((a, b) => (h.parts[b.id].max - h.parts[b.id].hp) - (h.parts[a.id].max - h.parts[a.id].hp))
      .map((p) => p.id);
    return first && rest.includes(first) ? [first, ...rest.filter((x) => x !== first)] : rest;
  };
  for (const id of order()) {
    if (left <= 0) break;
    const st = h.parts[id];
    const need = st.max - st.hp;
    const give = Math.min(need, left);
    st.hp += give;
    left -= give;
  }
  return h;
}

/** Cerrahi: kararmış uzvu 1 cana getirir, maksimum canı %15 düşer */
export function surgery(input: Health, part: PartId): Health {
  const h = clone(input);
  const st = h.parts[part];
  if (h.dead || isVital(part) || st.hp > 0) return h;
  st.max = Math.max(1, Math.round(st.max * 0.85));
  st.hp = 1;
  return h;
}

export function setBleed(input: Health, part: PartId, bleed: Bleed | undefined): Health {
  const h = clone(input);
  if (bleed) h.parts[part].bleed = bleed;
  else delete h.parts[part].bleed;
  return h;
}

export function setFracture(input: Health, part: PartId, on: boolean): Health {
  const h = clone(input);
  if (on) h.parts[part].fracture = true;
  else delete h.parts[part].fracture;
  return h;
}

/** Tur sonu kanama hasarı */
export function bleedTick(input: Health, light: number, heavy: number): DamageResult {
  let h = clone(input);
  const lines: string[] = [];
  for (const p of PARTS) {
    const b = h.parts[p.id].bleed;
    if (!b || h.dead) continue;
    const r = applyDamage(h, p.id, b === "heavy" ? heavy : light, true);
    h = r.health;
    lines.push(`${p.name} kanaması: −${b === "heavy" ? heavy : light}`, ...r.lines);
  }
  return { health: h, absorbed: 0, lines };
}

export function fullHeal(input: Health): Health {
  const h = clone(input);
  for (const p of PARTS) {
    const st = h.parts[p.id];
    st.max = p.max;
    st.hp = p.max;
    delete st.bleed;
    delete st.fracture;
  }
  delete h.dead;
  delete h.painkiller;
  h.armor = h.armorMax;
  return h;
}

// ---------- Tıbbi malzemeler ----------

export type MedEffect = "bandage" | "tourniquet" | "splint" | "heal" | "surgery" | "painkiller";

export interface MedDef {
  id: string;
  name: string;
  price: number;
  desc: string;
  /** Uygulanınca yapılacaklar */
  heal?: number;
  stopLight?: boolean;
  stopHeavy?: boolean;
  fixFracture?: boolean;
  surgery?: boolean;
  painkiller?: boolean;
  /** Bölge seçmeden kullanılabilir mi (ağrı kesici) */
  noPart?: boolean;
}

export const MEDS: MedDef[] = [
  { id: "bandage", name: "Bandaj", price: 100, stopLight: true, desc: "Hafif kanamayı durdurur" },
  { id: "esmarch", name: "Turnike", price: 200, stopHeavy: true, desc: "Ağır kanamayı durdurur" },
  { id: "splint", name: "Atel", price: 150, fixFracture: true, desc: "Kırığı düzeltir" },
  { id: "ai2", name: "AI-2", price: 150, heal: 50, desc: "+50 can (seçilen bölgeden başlar)" },
  { id: "ifak", name: "IFAK", price: 350, heal: 100, stopLight: true, desc: "+100 can, hafif kanamayı durdurur" },
  { id: "grizzly", name: "Grizzly", price: 800, heal: 175, stopLight: true, stopHeavy: true, fixFracture: true, desc: "+175 can, kanama ve kırığı tedavi eder" },
  { id: "cms", name: "CMS cerrahi kit", price: 600, surgery: true, desc: "Kararmış uzvu açar (maks. can −%15)" },
  { id: "painkiller", name: "Ağrı kesici", price: 100, painkiller: true, noPart: true, desc: "Ağrıyı tur sonuna kadar bastırır" },
];
export const medDef = (id: string) => MEDS.find((m) => m.id === id);

/** Malzemenin bu bölgede işe yarayıp yaramadığı */
export function medUseful(h: Health, med: MedDef, part: PartId | null): boolean {
  if (h.dead) return false;
  if (med.painkiller) return !h.painkiller;
  if (!part) return false;
  const st = h.parts[part];
  if (med.surgery) return st.hp <= 0 && !isVital(part);
  if (med.stopLight && st.bleed === "light") return true;
  if (med.stopHeavy && st.bleed === "heavy") return true;
  if (med.fixFracture && st.fracture) return true;
  if (med.heal) return PARTS.some((p) => h.parts[p.id].hp > 0 && h.parts[p.id].hp < h.parts[p.id].max);
  return false;
}

export function applyMed(input: Health, med: MedDef, part: PartId | null): Health {
  let h = clone(input);
  if (med.painkiller) {
    h.painkiller = true;
    return h;
  }
  if (!part) return h;
  if (med.surgery) return surgery(h, part);
  const st = h.parts[part];
  if (med.stopLight && st.bleed === "light") delete st.bleed;
  if (med.stopHeavy && st.bleed === "heavy") delete st.bleed;
  if (med.fixFracture) delete st.fracture;
  if (med.heal) h = healPool(h, med.heal, part);
  return h;
}
