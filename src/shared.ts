// Ortak veri modeli ve kurallar. Bu dosya SDK'ya bağlı değil (sadece tipler),
// böylece Owlbear dışında da test edilebilir.
import { Health, defaultHealth, sanitizeHealth } from "./health";
import type { ShieldKind } from "./catalog";

export const ID = "com.cyn.ajan-yetenekleri";
export const DATA_KEY = `${ID}/data`;
export const EDIT_REQUEST_KEY = `${ID}/edit-request`;
/** Oda metadata'sı */
export const SIZE_KEY = `${ID}/size`;
export const SHOP_OPEN_KEY = `${ID}/shop-open`;
export const ROUND_KEY = `${ID}/round`;
/** Sahne metadata'sı */
export const LOG_KEY = `${ID}/log`;
/** Bu tarayıcıda saklananlar */
export const PREFS_KEY = `${ID}/prefs`;
export const TEMPLATES_KEY = `${ID}/templates`;

export const SIZE_MIN = 0.5;
export const SIZE_MAX = 2;
export const SHOWCASE_CHANNEL = `${ID}/showcase`;
export const SHOWCASE_MODAL = `${ID}/showcase-modal`;
/** Sinema: oda metadata'sında oynayan video, tam ekran modal ve sekmeler arası kanal */
export const CINEMA_KEY = `${ID}/cinema`;
export const CINEMA_MODAL = `${ID}/cinema-modal`;
export const CINEMA_BC = `${ID}/cinema-bc`;
/** HUD: kill feed, spike sayacı, skor (tıklamayı engellemeyen katman) */
export const HUD_MODAL = `${ID}/hud-modal`;
export const HUD_BC = `${ID}/hud-bc`;
export const KILLFEED_CHANNEL = `${ID}/killfeed`;
export const APPLY_HIT_CHANNEL = `${ID}/apply-hit`;
/** Oda metadata'sı: spike ve sıra */
export const SPIKE_KEY = `${ID}/spike`;
export const TURN_KEY = `${ID}/turn`;
/** Haritadaki yetenek alanlarının metadata anahtarı */
export const AREA_KEY = `${ID}/area`;

export interface KillEvent {
  killer?: string;
  killerAgent?: string;
  victim: string;
  victimAgent?: string;
  weapon?: string;
  headshot?: boolean;
  nonce: string;
}

export interface SpikeState {
  plantedAt: number;
  /** saniye */
  duration: number;
  /** Duraklatıldıysa o ana kadar geçen süre (ms) */
  pausedElapsed?: number;
  result?: "defused" | "exploded";
  resultAt?: number;
}

export function readSpike(meta: Record<string, unknown>): SpikeState | null {
  const s = meta[SPIKE_KEY] as Record<string, unknown> | null | undefined;
  if (!s || typeof s !== "object" || typeof s.plantedAt !== "number") return null;
  return {
    plantedAt: s.plantedAt,
    duration: typeof s.duration === "number" ? s.duration : 45,
    ...(typeof s.pausedElapsed === "number" ? { pausedElapsed: s.pausedElapsed } : {}),
    ...(s.result === "defused" || s.result === "exploded" ? { result: s.result } : {}),
    ...(typeof s.resultAt === "number" ? { resultAt: s.resultAt } : {}),
  };
}

export function spikeRemaining(s: SpikeState, now = Date.now()): number {
  const elapsed = s.pausedElapsed ?? now - s.plantedAt;
  return Math.max(0, s.duration - elapsed / 1000);
}

/** HUD ↔ arka plan mesajları */
export type HudMsg = { type: "alive" } | { type: "closed" } | { type: "kill"; ev: KillEvent };

export interface TurnEntry {
  id: string;
  init: number;
}
export interface TurnState {
  order: TurnEntry[];
  index: number;
  /** Kaçıncı tam tur (sıra başa dönünce artar) */
  cycle: number;
}

export function readTurn(meta: Record<string, unknown>): TurnState | null {
  const t = meta[TURN_KEY] as Record<string, unknown> | null | undefined;
  if (!t || typeof t !== "object" || !Array.isArray(t.order)) return null;
  const order = (t.order as unknown[])
    .filter((e): e is TurnEntry => !!e && typeof (e as TurnEntry).id === "string")
    .map((e) => ({ id: e.id, init: typeof e.init === "number" ? e.init : 0 }));
  if (!order.length) return null;
  return {
    order,
    index: typeof t.index === "number" ? Math.min(order.length - 1, Math.max(0, t.index)) : 0,
    cycle: typeof t.cycle === "number" ? t.cycle : 1,
  };
}

export interface AreaInfo {
  token: string;
  skill: string;
  /** Bu sıra turunda biter (sıra takibi açıksa) */
  untilCycle?: number;
  /** Bu tur sonunda biter */
  round: number;
}

export interface CinemaState {
  url: string;
  title: string;
  /** Videonun başlayacağı an (ms, Date.now) — herkes aynı anda başlasın diye */
  startAt: number;
  /** Oyuncular atlayamaz, kapatırsa yeniden açılır */
  force: boolean;
  nonce: string;
}

export function readCinema(meta: Record<string, unknown>): CinemaState | null {
  const c = meta[CINEMA_KEY] as Record<string, unknown> | null | undefined;
  if (!c || typeof c !== "object" || typeof c.url !== "string" || !c.url) return null;
  return {
    url: c.url,
    title: typeof c.title === "string" ? c.title : "",
    startAt: typeof c.startAt === "number" ? c.startAt : Date.now(),
    force: c.force !== false,
    nonce: typeof c.nonce === "string" ? c.nonce : "x",
  };
}

/** Sinema sayfası ↔ arka plan mesajları */
export type CinemaMsg =
  | { type: "alive"; nonce: string; duration?: number }
  | { type: "ended"; nonce: string }
  | { type: "skip"; nonce: string }
  | { type: "stop"; nonce: string };

export const START_CREDITS = 800;
export const DEFAULT_SKILL_PRICE = 100;

export function readSize(roomMeta: Record<string, unknown>): number {
  const v = roomMeta[SIZE_KEY];
  return typeof v === "number" && Number.isFinite(v) ? Math.min(SIZE_MAX, Math.max(SIZE_MIN, v)) : 1;
}

export type SkillState = "ready" | "active" | "used";

export interface SkillIcon {
  url: string;
  width: number;
  height: number;
  mime: string;
}

export type AreaShape = "circle" | "wall";

/** Yetenek kullanılınca haritaya yerleşen alan (smoke, duvar, molly...) */
export interface SkillArea {
  shape: AreaShape;
  /** Daire: yarıçap (hücre), duvar: uzunluk (hücre) */
  size: number;
  color: string;
  /** Kaç sıra turu sürer; 0 = tur sonuna kadar */
  turns: number;
}

export const AREA_PRESETS: { id: string; name: string; area: SkillArea }[] = [
  { id: "smoke", name: "Smoke", area: { shape: "circle", size: 2, color: "#9aa3ad", turns: 3 } },
  { id: "molly", name: "Molly / yangın", area: { shape: "circle", size: 1.5, color: "#ff7a1a", turns: 2 } },
  { id: "wall", name: "Duvar", area: { shape: "wall", size: 5, color: "#4ad7ff", turns: 3 } },
  { id: "slow", name: "Yavaşlatma", area: { shape: "circle", size: 2, color: "#8a5cff", turns: 2 } },
  { id: "heal", name: "İyileştirme alanı", area: { shape: "circle", size: 1.5, color: "#3ee08f", turns: 2 } },
];

export interface Skill {
  id: string;
  /** Kullanılınca haritaya alan bırakır */
  area?: SkillArea;
  /** İsteğe bağlı ikon resmi; varsa baloncukta harf yerine bu görünür */
  icon?: SkillIcon;
  /** Baloncuğun içinde yazan kısa etiket: C, Q, E, X ya da 1-3 karakter */
  key: string;
  /** Yeteneğin tam adı (panelde ve ipucunda görünür) */
  name: string;
  state: SkillState;
  /** Ulti mi? Ultiler puanla dolar. */
  ult?: boolean;
  points?: number;
  maxPoints?: number;
  /** Yetenek aktif olunca çalacak ses dosyasının adresi */
  sound?: string;
  /** Ulti gösterisinde arkada çalacak müzik ("synth:<tarz>" ya da dosya adresi) */
  music?: string;
  /** Aktif olunca herkesin ekranında gösteri çıksın mı? (boşsa: ultilerde evet, diğerlerinde hayır) */
  showcase?: boolean;
  /** Mağaza fiyatı */
  price?: number;
  /** Birden fazla şarjı olan yetenekler (ör. 2 smoke) */
  charges?: number;
  maxCharges?: number;
  /** Yetenek setleri (ör. Kuklacı'nın Set 1 / Set 2): boşsa her sette görünür */
  set?: number;
  /** Kullanılınca ajanın aktif setini bir sonrakine geçirir */
  swap?: boolean;
}

export type PurchaseKind = "weapon" | "shield" | "skill" | "med";

/** Bu turda yapılmış, satın alma fazında geri satılabilecek alım */
export interface Purchase {
  id: string;
  kind: PurchaseKind;
  /** Silah/kalkan/malzeme kimliği ya da yetenek kimliği */
  item: string;
  name: string;
  price: number;
  round: number;
  /** Geri almak için önceki durum */
  prevWeapon?: string;
  prevShield?: ShieldKind;
  prevArmor?: number;
  prevArmorMax?: number;
  prevSkill?: Skill;
}

export interface AgentData {
  agent: string;
  /** Gösteride ekranda beliren karakter görseli */
  art?: SkillIcon;
  /** Ulti gösterisinde ekranı boydan boya kaplayan geniş banner */
  banner?: SkillIcon;
  /** Birden çok yetenek seti olan ajanlarda aktif set (varsayılan 1) */
  set?: number;
  skills: Skill[];
  credits: number;
  weapon?: string;
  shield?: ShieldKind;
  health: Health;
  /** Tıbbi malzeme envanteri: malzeme kimliği → adet */
  meds: Record<string, number>;
  /** Bu turun geri satılabilir alımları */
  buys: Purchase[];
  /** Bu ajanı yöneten oyuncunun kimliği ve adı (DM atar) */
  owner?: string;
  ownerName?: string;
  /** Can barını diğer oyunculardan gizle (düşmanlar için) */
  hideHealth?: boolean;
  /** Leş / ölüm / asist */
  stats: { k: number; d: number; a: number };
  /** Son isabet (kill feed için) */
  lastHit?: { by: string; byAgent?: string; byToken?: string; weapon?: string; part?: string; t: number };
}

export interface ShowcaseData {
  agent: string;
  token: string;
  skill: string;
  key: string;
  ult: boolean;
  art?: string;
  banner?: string;
  icon?: string;
  sound?: string;
  music?: string;
  nonce: string;
}

export interface PlayerPrefs {
  /** Gösteriyi bu oyuncunun ekranında göster */
  enabled: boolean;
  /** 0..1 */
  volume: number;
}

export function readPrefs(raw: string | null | undefined): PlayerPrefs {
  try {
    const p = raw ? JSON.parse(raw) : {};
    return {
      enabled: p.enabled !== false,
      volume: typeof p.volume === "number" ? Math.min(1, Math.max(0, p.volume)) : 0.8,
    };
  } catch {
    return { enabled: true, volume: 0.8 };
  }
}

export const showcaseEnabled = (s: Skill) => s.showcase ?? !!s.ult;

/**
 * Owlbear token adı çoğu zaman yüklenen dosyanın adıdır ("WhatsApp Image 2026-12-10 at 14.32.11" gibi).
 * Böyle adlar oyunda hiçbir yerde gösterilmez.
 */
export function isFileName(name: string): boolean {
  const n = name.trim();
  return (
    /whatsapp|screenshot|ekran g[öo]r[üu]nt[üu]s[üu]|^img[-_ ]?\d|^image\b|^dsc|^pxl_|^photo|^foto/i.test(n) ||
    /\d{4}[-_.]\d{2}[-_.]\d{2}/.test(n) ||
    /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(n) ||
    /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(n) ||
    /^\d{6,}$/.test(n)
  );
}

export const cleanTokenName = (name: string | undefined) => {
  const n = (name ?? "").trim();
  return !n || isFileName(n) ? "" : n;
};

/** Oyuncuların gördüğü ad: önce ajan adı, yoksa (dosya adı değilse) token adı */
export const displayName = (tokenName: string | undefined, d: Pick<AgentData, "agent">) =>
  d.agent?.trim() || cleanTokenName(tokenName) || "Ajan";

export function makeShowcase(tokenName: string, data: AgentData, s: Skill): ShowcaseData {
  const tn = cleanTokenName(tokenName);
  return {
    agent: data.agent,
    token: tn && tn !== data.agent?.trim() ? tn : "",
    skill: s.name || s.key,
    key: s.key,
    ult: !!s.ult,
    art: data.art?.url,
    banner: s.ult ? data.banner?.url : undefined,
    icon: s.icon?.url,
    sound: s.sound,
    music: s.ult ? s.music : undefined,
    nonce: uid(),
  };
}

export const STATE_LABEL: Record<SkillState, string> = {
  ready: "Hazır",
  active: "Aktif",
  used: "Kullanıldı",
};

/** Haritadaki baloncukların renkleri */
export const PALETTE = {
  ready: { fill: "#ECE8E1", text: "#0F1923", stroke: "#0F1923" },
  active: { fill: "#FF4655", text: "#FFFFFF", stroke: "#FFE3E6", glow: "#FF4655" },
  used: { fill: "#1B2530", text: "#6B7785", stroke: "#3A4654" },
  ultReady: { fill: "#F2C14E", text: "#0F1923", stroke: "#FFF3C4", glow: "#F2C14E" },
  ultCharging: { fill: "#1B2530", text: "#F2C14E", stroke: "#8A7232" },
} as const;

/** İkonlu baloncuklar koyu zeminli: beyaz/renkli ikonlar her durumda görünsün */
export const ICON_PALETTE = {
  ready: { fill: "#0F1923", text: "#FFFFFF", stroke: "#ECE8E1" },
  active: { fill: "#FF4655", text: "#FFFFFF", stroke: "#FFE3E6", glow: "#FF4655" },
  used: { fill: "#0F1923", text: "#6B7785", stroke: "#3A4654" },
  ultReady: { fill: "#0F1923", text: "#F2C14E", stroke: "#F2C14E", glow: "#F2C14E" },
  ultCharging: { fill: "#0F1923", text: "#F2C14E", stroke: "#8A7232" },
} as const;

export function uid(): string {
  return Math.random().toString(36).slice(2, 10);
}

export function defaultAgent(): AgentData {
  return {
    agent: "",
    skills: [
      { id: uid(), key: "C", name: "C yeteneği", state: "ready", price: 200 },
      { id: uid(), key: "Q", name: "Q yeteneği", state: "ready", price: 150 },
      { id: uid(), key: "E", name: "E yeteneği (imza)", state: "ready", price: 100 },
      { id: uid(), key: "X", name: "Ulti", state: "used", ult: true, points: 0, maxPoints: 7 },
    ],
    credits: START_CREDITS,
    health: defaultHealth(),
    meds: {},
    buys: [],
    stats: { k: 0, d: 0, a: 0 },
  };
}

export function newSkill(ult = false): Skill {
  return ult
    ? { id: uid(), key: "X", name: "Ulti", state: "used", ult: true, points: 0, maxPoints: 7 }
    : { id: uid(), key: "?", name: "Yeni yetenek", state: "ready", price: DEFAULT_SKILL_PRICE };
}

const clampInt = (v: unknown, min: number, max: number, fallback: number) => {
  const n = typeof v === "number" && Number.isFinite(v) ? Math.round(v) : fallback;
  return Math.min(max, Math.max(min, n));
};

const clampNum = (v: unknown, min: number, max: number, fallback: number) => {
  const n = typeof v === "number" && Number.isFinite(v) ? v : fallback;
  return Math.min(max, Math.max(min, n));
};

function sanitizeIcon(ic: unknown): SkillIcon | undefined {
  if (!ic || typeof ic !== "object") return undefined;
  const o = ic as Record<string, unknown>;
  if (typeof o.url !== "string" || !o.url || typeof o.width !== "number" || typeof o.height !== "number") return undefined;
  if (o.width <= 0 || o.height <= 0) return undefined;
  return { url: o.url, width: o.width, height: o.height, mime: typeof o.mime === "string" ? o.mime : "image/png" };
}

export function sanitizeSkill(raw: Record<string, unknown>): Skill {
  const state: SkillState = raw.state === "active" || raw.state === "used" ? raw.state : "ready";
  const skill: Skill = {
    id: typeof raw.id === "string" && raw.id ? raw.id : uid(),
    key: typeof raw.key === "string" ? raw.key.slice(0, 3) : "?",
    name: typeof raw.name === "string" ? raw.name : "",
    state,
  };
  const icon = sanitizeIcon(raw.icon);
  if (icon) skill.icon = icon;
  if (typeof raw.sound === "string" && raw.sound) skill.sound = raw.sound;
  if (typeof raw.music === "string" && raw.music) skill.music = raw.music;
  if (typeof raw.showcase === "boolean") skill.showcase = raw.showcase;
  const ar = raw.area as Record<string, unknown> | undefined;
  if (ar && typeof ar === "object" && (ar.shape === "circle" || ar.shape === "wall")) {
    skill.area = {
      shape: ar.shape,
      size: clampNum(ar.size, 0.5, 20, 2),
      color: typeof ar.color === "string" ? ar.color : "#9aa3ad",
      turns: clampInt(ar.turns, 0, 20, 3),
    };
  }
  if (typeof raw.set === "number" && raw.set >= 1 && raw.set <= 4) skill.set = Math.round(raw.set);
  if (raw.swap === true) skill.swap = true;
  if (typeof raw.price === "number" && Number.isFinite(raw.price)) skill.price = clampInt(raw.price, 0, 9999, DEFAULT_SKILL_PRICE);
  if (raw.ult === true) {
    skill.ult = true;
    skill.maxPoints = clampInt(raw.maxPoints, 1, 99, 7);
    skill.points = clampInt(raw.points, 0, skill.maxPoints, 0);
  }
  if (typeof raw.maxCharges === "number" && raw.maxCharges > 1) {
    skill.maxCharges = clampInt(raw.maxCharges, 1, 9, 1);
    skill.charges = clampInt(raw.charges, 0, skill.maxCharges, skill.maxCharges);
  }
  return skill;
}

function sanitizePurchase(raw: unknown): Purchase | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const kinds: PurchaseKind[] = ["weapon", "shield", "skill", "med"];
  if (!kinds.includes(r.kind as PurchaseKind) || typeof r.item !== "string") return null;
  const p: Purchase = {
    id: typeof r.id === "string" ? r.id : uid(),
    kind: r.kind as PurchaseKind,
    item: r.item,
    name: typeof r.name === "string" ? r.name : r.item,
    price: clampInt(r.price, 0, 99999, 0),
    round: clampInt(r.round, 0, 99999, 0),
  };
  if (typeof r.prevWeapon === "string") p.prevWeapon = r.prevWeapon;
  if (r.prevShield === "light" || r.prevShield === "heavy") p.prevShield = r.prevShield;
  if (typeof r.prevArmor === "number") p.prevArmor = r.prevArmor;
  if (typeof r.prevArmorMax === "number") p.prevArmorMax = r.prevArmorMax;
  if (r.prevSkill && typeof r.prevSkill === "object") p.prevSkill = sanitizeSkill(r.prevSkill as Record<string, unknown>);
  return p;
}

/** Token metadata'sından ajan verisini güvenli şekilde okur */
export function readAgent(metadata: Record<string, unknown>): AgentData | null {
  const raw = metadata[DATA_KEY];
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (!Array.isArray(r.skills)) return null;
  const art = sanitizeIcon(r.art);
  const banner = sanitizeIcon(r.banner);
  const meds: Record<string, number> = {};
  if (r.meds && typeof r.meds === "object") {
    for (const [k, v] of Object.entries(r.meds as Record<string, unknown>)) {
      const n = clampInt(v, 0, 99, 0);
      if (n > 0) meds[k] = n;
    }
  }
  const data: AgentData = {
    agent: typeof r.agent === "string" ? r.agent : "",
    ...(art ? { art } : {}),
    ...(banner ? { banner } : {}),
    ...(typeof r.set === "number" && r.set >= 1 && r.set <= 4 ? { set: Math.round(r.set) } : {}),
    skills: r.skills
      .filter((s): s is Record<string, unknown> => !!s && typeof s === "object")
      .map(sanitizeSkill),
    credits: clampInt(r.credits, 0, 999999, START_CREDITS),
    health: sanitizeHealth(r.health),
    meds,
    buys: Array.isArray(r.buys) ? r.buys.map(sanitizePurchase).filter((p): p is Purchase => !!p) : [],
    stats: (() => {
      const st = (r.stats ?? {}) as Record<string, unknown>;
      return { k: clampInt(st.k, 0, 9999, 0), d: clampInt(st.d, 0, 9999, 0), a: clampInt(st.a, 0, 9999, 0) };
    })(),
  };
  const lh = r.lastHit as Record<string, unknown> | undefined;
  if (lh && typeof lh === "object" && typeof lh.by === "string" && typeof lh.t === "number") {
    data.lastHit = {
      by: lh.by, t: lh.t,
      ...(typeof lh.byAgent === "string" ? { byAgent: lh.byAgent } : {}),
      ...(typeof lh.byToken === "string" ? { byToken: lh.byToken } : {}),
      ...(typeof lh.weapon === "string" ? { weapon: lh.weapon } : {}),
      ...(typeof lh.part === "string" ? { part: lh.part } : {}),
    };
  }
  if (typeof r.weapon === "string" && r.weapon) data.weapon = r.weapon;
  if (r.shield === "light" || r.shield === "heavy") {
    data.shield = r.shield;
    // v1.x'ten gelen kalkanların zırh puanı yoktu: tam zırhla başlat
    if (!r.health) {
      const armor = r.shield === "heavy" ? 50 : 25;
      data.health = { ...data.health, armor, armorMax: armor };
    }
  }
  if (typeof r.owner === "string" && r.owner) data.owner = r.owner;
  if (typeof r.ownerName === "string" && r.ownerName) data.ownerName = r.ownerName;
  if (r.hideHealth === true) data.hideHealth = true;
  return data;
}

const hasCharges = (s: Skill) => (s.maxCharges ?? 1) > 1;

/**
 * Baloncuğa tıklayınca durum döngüsü:
 *   Hazır → Aktif → Kullanıldı → Hazır
 * Şarjlı yeteneklerde her kullanım 1 şarj harcar; şarj kaldıysa Aktif'ten sonra
 * tekrar Hazır'a döner. Ultiyi kullanınca puanlar sıfırlanır.
 */
export function cycleSkill(skill: Skill): Skill {
  const s = { ...skill };
  switch (s.state) {
    case "ready":
      s.state = "active";
      if (s.ult) s.points = 0;
      if (hasCharges(s)) s.charges = Math.max(0, (s.charges ?? s.maxCharges!) - 1);
      break;
    case "active":
      s.state = hasCharges(s) && (s.charges ?? 0) > 0 ? "ready" : "used";
      break;
    case "used":
      s.state = "ready";
      if (s.ult) s.points = s.maxPoints;
      if (hasCharges(s)) s.charges = s.maxCharges;
      break;
  }
  return s;
}

/** Oyuncular dolmamış ultiye basamaz (sadece GM zorlayabilir) */
export const ultLocked = (skill: Skill, isGM: boolean) => !isGM && !!skill.ult && skill.state === "used";

export function setState(skill: Skill, state: SkillState): Skill {
  const s = { ...skill, state };
  if (s.ult && state === "ready") s.points = s.maxPoints;
  if (s.ult && state === "active") s.points = 0;
  if (hasCharges(s) && state === "ready" && (s.charges ?? 0) === 0) s.charges = s.maxCharges;
  return s;
}

/** Ulti puanını değiştirir; dolunca ulti otomatik Hazır olur. */
export function addUltPoints(skill: Skill, delta: number): Skill {
  if (!skill.ult) return skill;
  const max = skill.maxPoints ?? 7;
  const s = { ...skill, points: Math.min(max, Math.max(0, (skill.points ?? 0) + delta)) };
  if (s.points >= max && s.state === "used") s.state = "ready";
  if (s.points < max && s.state === "ready") s.state = "used";
  return s;
}

/** Tur sonu: normal yetenekler ve şarjlar yenilenir, ultiler puanına göre kalır. */
export function refreshSkill(skill: Skill): Skill {
  if (skill.ult) {
    if (skill.state === "active") return { ...skill, state: "used" };
    return skill;
  }
  const s: Skill = { ...skill, state: "ready" };
  if (hasCharges(s)) s.charges = s.maxCharges;
  return s;
}

/** Baloncuğun içinde yazacak metin */
export function bubbleLabel(s: Skill): string {
  if (s.ult && s.state === "used") return `${s.points ?? 0}/${s.maxPoints ?? 7}`;
  return s.key || "?";
}

export function bubbleColors(s: Skill) {
  const P = s.icon ? ICON_PALETTE : PALETTE;
  if (s.ult) {
    if (s.state === "ready") return P.ultReady;
    if (s.state === "active") return P.active;
    return P.ultCharging;
  }
  return P[s.state];
}

/** İkonlu baloncukta üstte yazı da gösterilsin mi? (sadece dolan ultinin puanı) */
export function showTextOverIcon(s: Skill): boolean {
  return !!s.ult && s.state === "used";
}

export const fmt = (n: number) => Number(n).toLocaleString("tr-TR");

// ---------- Yetenek setleri ----------

/** Ajanın kullandığı setlerin listesi (yoksa boş) */
export function skillSets(d: AgentData): number[] {
  return [...new Set(d.skills.map((s) => s.set).filter((x): x is number => typeof x === "number"))].sort((a, b) => a - b);
}

export function activeSet(d: AgentData): number {
  const sets = skillSets(d);
  if (!sets.length) return 1;
  return sets.includes(d.set ?? 0) ? d.set! : sets[0];
}

/** Aktif setteki (ve setsiz) yetenekler: baloncuklarda ve oyuncu ekranında bunlar görünür */
export function visibleSkills(d: AgentData): Skill[] {
  const sets = skillSets(d);
  if (!sets.length) return d.skills;
  const cur = activeSet(d);
  return d.skills.filter((s) => !s.set || s.set === cur);
}

export function nextSet(d: AgentData): number {
  const sets = skillSets(d);
  if (sets.length < 2) return activeSet(d);
  const i = sets.indexOf(activeSet(d));
  return sets[(i + 1) % sets.length];
}
