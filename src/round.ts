// Tur yönetimi: oda metadata'sında tutulur.
import { AgentData, ROUND_KEY, SHOP_OPEN_KEY, addUltPoints, refreshSkill } from "./shared";
import { bleedTick, fullHeal } from "./health";

export type Phase = "idle" | "buy" | "combat";

export interface RoundSettings {
  /** Tur kazanılınca / kaybedilince herkese verilen kredi */
  win: number;
  loss: number;
  /** Kredi tavanı (Valorant: 9000) */
  cap: number;
  /** Tur sonu kanama hasarı */
  bleedLight: number;
  bleedHeavy: number;
  /** Tur sonunda normal yetenekleri yenile */
  refreshSkills: boolean;
  /** Tur sonunda herkese verilen ulti puanı */
  ultPerRound: number;
  /** Tur sonunda canları tamamen yenile (Valorant usulü). Kapalıysa Tarkov usulü kalıcı. */
  healOnRound: boolean;
  /** Ölüm kuralı: valorant = ölen silahını/kalkanını/envanterini kaybeder, yeni turda dirilir; tarkov = ölüm kalıcı */
  deathRule: "valorant" | "tarkov";
  /** Art arda kayıplarda ek kredi (Valorant: 1900 → 2400 → 2900) */
  lossStep: number;
  lossMaxSteps: number;
  /** Spike kurulduysa herkese ek kredi */
  spikeBonus: number;
  /** Spike süresi (saniye) */
  spikeTime: number;
}

export interface RoundState {
  n: number;
  phase: Phase;
  settings: RoundSettings;
  /** Skor: biz / onlar */
  us: number;
  them: number;
  /** Art arda kayıp sayısı */
  lossStreak: number;
}

export const DEFAULT_SETTINGS: RoundSettings = {
  win: 3000,
  loss: 1900,
  cap: 9000,
  bleedLight: 4,
  bleedHeavy: 12,
  refreshSkills: false,
  ultPerRound: 1,
  healOnRound: false,
  deathRule: "valorant",
  lossStep: 500,
  lossMaxSteps: 2,
  spikeBonus: 300,
  spikeTime: 45,
};

export const PHASE_LABEL: Record<Phase, string> = {
  idle: "Tur sistemi kapalı",
  buy: "Satın alma fazı",
  combat: "Savaş fazı",
};

const n = (v: unknown, min: number, max: number, fb: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : fb;

export function readRound(meta: Record<string, unknown>): RoundState {
  const raw = (meta[ROUND_KEY] ?? {}) as Record<string, unknown>;
  const s = (raw.settings ?? {}) as Record<string, unknown>;
  const D = DEFAULT_SETTINGS;
  return {
    n: n(raw.n, 0, 999, 0),
    phase: raw.phase === "buy" || raw.phase === "combat" ? raw.phase : "idle",
    settings: {
      win: n(s.win, 0, 99999, D.win),
      loss: n(s.loss, 0, 99999, D.loss),
      cap: n(s.cap, 0, 999999, D.cap),
      bleedLight: n(s.bleedLight, 0, 999, D.bleedLight),
      bleedHeavy: n(s.bleedHeavy, 0, 999, D.bleedHeavy),
      refreshSkills: typeof s.refreshSkills === "boolean" ? s.refreshSkills : D.refreshSkills,
      ultPerRound: n(s.ultPerRound, 0, 9, D.ultPerRound),
      healOnRound: typeof s.healOnRound === "boolean" ? s.healOnRound : D.healOnRound,
      deathRule: s.deathRule === "tarkov" ? "tarkov" : "valorant",
      lossStep: n(s.lossStep, 0, 9999, D.lossStep),
      lossMaxSteps: n(s.lossMaxSteps, 0, 10, D.lossMaxSteps),
      spikeBonus: n(s.spikeBonus, 0, 9999, D.spikeBonus),
      spikeTime: n(s.spikeTime, 5, 600, D.spikeTime),
    },
    us: n(raw.us, 0, 99, 0),
    them: n(raw.them, 0, 99, 0),
    lossStreak: n(raw.lossStreak, 0, 99, 0),
  };
}

/** Mağaza açık mı? Satın alma fazında açık, savaşta kapalı; tur sistemi kapalıyken GM'in elle ayarı geçerli. */
export function shopIsOpen(meta: Record<string, unknown>, round: RoundState): boolean {
  if (round.phase === "buy") return true;
  if (round.phase === "combat") return false;
  return meta[SHOP_OPEN_KEY] !== false;
}

/** Geri satış sadece satın alma fazında (tur sistemi kapalıyken her zaman) */
export const canRefund = (round: RoundState) => round.phase !== "combat";

/** Savaş başlarken: bu turun alımları kesinleşir, artık geri satılamaz */
export function lockPurchases(d: AgentData): AgentData {
  return { ...d, buys: [] };
}

/** Kaybeden takımın bu turki kredisi (art arda kayıp bonusuyla) */
export function lossReward(s: RoundSettings, streakAfter: number) {
  return s.loss + s.lossStep * Math.min(Math.max(0, streakAfter - 1), s.lossMaxSteps);
}

export interface EndRoundOpts {
  result: "win" | "loss";
  /** Bu turki kredi (kayıp bonusu dahil) */
  gain: number;
  spike: boolean;
}

/** Tur sonu: kredi ödülü, kanama, ölüm kuralı, yetenek/ulti, can yenileme */
export function endRoundFor(d: AgentData, s: RoundSettings, o: EndRoundOpts | "win" | "loss"): { data: AgentData; lines: string[] } {
  const opts: EndRoundOpts = typeof o === "string" ? { result: o, gain: o === "win" ? s.win : s.loss, spike: false } : o;
  const lines: string[] = [];
  let health = d.health;
  if (!health.dead && (s.bleedLight || s.bleedHeavy)) {
    const r = bleedTick(health, s.bleedLight, s.bleedHeavy);
    health = r.health;
    lines.push(...r.lines);
  }
  let next: AgentData = { ...d };
  // Valorant usulü ölüm: ölen dirilir ama silahını, kalkanını ve envanterini kaybeder
  if (health.dead && s.deathRule === "valorant") {
    health = fullHeal({ ...health, armor: 0, armorMax: 0 });
    health.armor = 0;
    health.armorMax = 0;
    const { weapon: _w, shield: _s, ...rest } = next;
    next = { ...rest, meds: {} };
    lines.push("öldüğü için silahını ve kalkanını kaybetti, yeni turda dirildi");
  } else if (s.healOnRound) {
    health = fullHeal(health);
  }
  if (health.painkiller) health = { ...health, painkiller: undefined };
  delete health.painkiller;

  const gain = opts.gain + (opts.spike ? s.spikeBonus : 0);
  const credits = Math.min(s.cap, d.credits + gain);
  let skills = d.skills;
  if (s.refreshSkills) skills = skills.map(refreshSkill);
  if (s.ultPerRound) skills = skills.map((x) => (x.ult ? addUltPoints(x, s.ultPerRound) : x));
  const { lastHit: _lh, ...clean } = next;
  return { data: { ...clean, credits, skills, health, buys: [] }, lines };
}
