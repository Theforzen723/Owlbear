// Mağaza kataloğu: silahlar, kalkanlar. Tıbbi malzemeler health.ts içinde.
// /magaza/silahlar.json varsa silah/kalkan listesi oradan okunur.

export type Category = "sidearm" | "smg" | "shotgun" | "rifle" | "sniper" | "heavy" | "shield";

export interface Damage {
  head: number;
  body: number;
  leg: number;
}

export interface CatalogItem {
  id: string;
  name: string;
  cat: Category;
  price: number;
  shield?: boolean;
  /** Yakın mesafe hasarı (kafa / gövde+kollar / bacak) */
  dmg?: Damage;
  /** Pompalı: saçma başına hasar, isabet eden saçma sayısı zarla belirlenir */
  pellets?: number;
  /** Bir eylemde en fazla kaç mermi */
  burst?: number;
  /** İsabet zarına bonus */
  acc?: number;
}

export const CATEGORIES: [Category, string][] = [
  ["sidearm", "Yan silahlar"],
  ["smg", "SMG"],
  ["shotgun", "Pompalılar"],
  ["rifle", "Tüfekler"],
  ["sniper", "Keskin nişancı"],
  ["heavy", "Ağır silahlar"],
  ["shield", "Kalkan"],
];

// Hasarlar Valorant'ın yakın mesafe değerlerine yakındır; /magaza/silahlar.json ile değiştirilebilir.
const D = (head: number, body: number, leg: number): Damage => ({ head, body, leg });
export const DEFAULT_CATALOG: CatalogItem[] = [
  { id: "classic", name: "Classic", cat: "sidearm", price: 0, dmg: D(78, 26, 22), burst: 2, acc: 0 },
  { id: "shorty", name: "Shorty", cat: "sidearm", price: 150, dmg: D(36, 12, 10), pellets: 15, burst: 1, acc: 2 },
  { id: "frenzy", name: "Frenzy", cat: "sidearm", price: 450, dmg: D(78, 26, 22), burst: 3, acc: -1 },
  { id: "ghost", name: "Ghost", cat: "sidearm", price: 500, dmg: D(105, 30, 25), burst: 2, acc: 1 },
  { id: "bandit", name: "Bandit", cat: "sidearm", price: 600, dmg: D(130, 40, 34), burst: 2, acc: 1 },
  { id: "sheriff", name: "Sheriff", cat: "sidearm", price: 800, dmg: D(160, 55, 47), burst: 1, acc: 1 },
  { id: "stinger", name: "Stinger", cat: "smg", price: 950, dmg: D(67, 27, 23), burst: 4, acc: -1 },
  { id: "spectre", name: "Spectre", cat: "smg", price: 1600, dmg: D(78, 26, 22), burst: 3, acc: 0 },
  { id: "bucky", name: "Bucky", cat: "shotgun", price: 850, dmg: D(44, 22, 19), pellets: 15, burst: 1, acc: 2 },
  { id: "judge", name: "Judge", cat: "shotgun", price: 1850, dmg: D(34, 17, 14), pellets: 12, burst: 2, acc: 2 },
  { id: "bulldog", name: "Bulldog", cat: "rifle", price: 2050, dmg: D(116, 35, 30), burst: 3, acc: 1 },
  { id: "guardian", name: "Guardian", cat: "rifle", price: 2250, dmg: D(195, 65, 49), burst: 1, acc: 2 },
  { id: "phantom", name: "Phantom", cat: "rifle", price: 2900, dmg: D(156, 39, 33), burst: 3, acc: 1 },
  { id: "vandal", name: "Vandal", cat: "rifle", price: 2900, dmg: D(160, 40, 34), burst: 3, acc: 1 },
  { id: "marshal", name: "Marshal", cat: "sniper", price: 950, dmg: D(202, 101, 85), burst: 1, acc: 3 },
  { id: "outlaw", name: "Outlaw", cat: "sniper", price: 2400, dmg: D(238, 140, 119), burst: 2, acc: 3 },
  { id: "operator", name: "Operator", cat: "sniper", price: 4700, dmg: D(255, 150, 127), burst: 1, acc: 4 },
  { id: "ares", name: "Ares", cat: "heavy", price: 1600, dmg: D(72, 30, 25), burst: 5, acc: -2 },
  { id: "odin", name: "Odin", cat: "heavy", price: 3200, dmg: D(95, 38, 32), burst: 5, acc: -2 },
  { id: "light", name: "Hafif kalkan", cat: "shield", price: 400, shield: true },
  { id: "heavyshield", name: "Ağır kalkan", cat: "shield", price: 1000, shield: true },
];

export type ShieldKind = "light" | "heavy";
/** Kalkanların zırh puanı (göğüs + mideye gelen hasarı emer) */
export const SHIELD_ARMOR: Record<ShieldKind, number> = { light: 25, heavy: 50 };
export const shieldKind = (w: CatalogItem): ShieldKind => (w.id === "heavyshield" ? "heavy" : "light");
export const shieldItemId = (k: ShieldKind) => (k === "heavy" ? "heavyshield" : "light");

let catalog: CatalogItem[] = DEFAULT_CATALOG;
export const getCatalog = () => catalog;
export const findItem = (id: string | undefined) => (id ? catalog.find((w) => w.id === id) : undefined);

const KNOWN = new Set(CATEGORIES.map((c) => c[0]));

export async function loadCatalog(): Promise<boolean> {
  try {
    const res = await fetch(`/magaza/silahlar.json?t=${Date.now()}`);
    if (!res.ok) return false;
    const list = await res.json();
    if (!Array.isArray(list)) return false;
    const ok = list
      .filter((w) => w && typeof w.id === "string" && typeof w.name === "string" && typeof w.price === "number")
      .map((w): CatalogItem => {
        // silahlar.json'da hasar yoksa varsayılan katalogdan tamamla
        const base = DEFAULT_CATALOG.find((d) => d.id === w.id);
        const dmg = w.dmg && typeof w.dmg.head === "number" ? { head: w.dmg.head, body: w.dmg.body ?? 0, leg: w.dmg.leg ?? 0 } : base?.dmg;
        return {
          id: w.id,
          name: w.name,
          price: w.price,
          cat: (KNOWN.has(w.cat) ? w.cat : "rifle") as Category,
          ...(w.shield || w.cat === "shield" ? { shield: true } : {}),
          ...(dmg ? { dmg } : {}),
          ...(typeof w.pellets === "number" ? { pellets: w.pellets } : base?.pellets ? { pellets: base.pellets } : {}),
          burst: typeof w.burst === "number" ? w.burst : base?.burst ?? 1,
          acc: typeof w.acc === "number" ? w.acc : base?.acc ?? 0,
        };
      });
    if (!ok.length) return false;
    catalog = ok;
    return true;
  } catch {
    return false;
  }
}
