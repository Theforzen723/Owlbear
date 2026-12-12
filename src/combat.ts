// Atış çözümleme: d20 isabet zarı, isabet bölgesi, Valorant hasar profili, Tarkov can sistemi.
import { CatalogItem, DEFAULT_CATALOG } from "./catalog";
import { Health, PartId, applyDamage, partDef } from "./health";

export type Aim = "random" | PartId;

export interface Cover {
  id: string;
  name: string;
  dc: number;
}
export const COVERS: Cover[] = [
  { id: "open", name: "Açıkta", dc: 10 },
  { id: "half", name: "Yarım siper", dc: 13 },
  { id: "full", name: "Tam siper", dc: 16 },
  { id: "smoke", name: "Smoke / görüş yok", dc: 18 },
];

/** Nişan alınan bölgeye isabet cezası */
export const AIM_PENALTY: Record<PartId, number> = { head: 5, thorax: 2, stomach: 2, larm: 3, rarm: 3, lleg: 3, rleg: 3 };

export type Rng = () => number;
const d = (n: number, rng: Rng) => 1 + Math.floor(rng() * n);

/** Rastgele isabet bölgesi (d100): kafa %10, göğüs %30, mide %15, kollar %12, bacaklar %10-11 */
export function randomPart(rng: Rng): PartId {
  const r = d(100, rng);
  if (r <= 10) return "head";
  if (r <= 40) return "thorax";
  if (r <= 55) return "stomach";
  if (r <= 67) return "larm";
  if (r <= 79) return "rarm";
  if (r <= 90) return "lleg";
  return "rleg";
}

export const zoneOf = (p: PartId): "head" | "body" | "leg" => (p === "head" ? "head" : p === "lleg" || p === "rleg" ? "leg" : "body");

export const fallbackWeapon = (): CatalogItem => DEFAULT_CATALOG[0];

export interface ShotResult {
  n: number;
  roll: number;
  bonus: number;
  total: number;
  dc: number;
  hit: boolean;
  crit: boolean;
  part?: PartId;
  pellets?: number;
  dmg: number;
  lines: string[];
}

export interface AttackResult {
  shots: ShotResult[];
  health: Health;
  killed: boolean;
  killPart?: PartId;
  totalDmg: number;
}

export interface AttackOpts {
  shots: number;
  aim: Aim;
  dc: number;
  /** Ek değiştirici (DM'in verdiği bonus/ceza) */
  mod: number;
  /** Saldıranın bacakları/kolları sakatsa ceza */
  attackerPenalty?: number;
}

export function resolveAttack(w: CatalogItem, target: Health, o: AttackOpts, rng: Rng = Math.random): AttackResult {
  const dmg = w.dmg ?? fallbackWeapon().dmg!;
  let health = target;
  const shots: ShotResult[] = [];
  let killed = false;
  let killPart: PartId | undefined;
  let totalDmg = 0;
  const count = Math.max(1, Math.min(w.burst ?? 1, o.shots));
  for (let i = 0; i < count; i++) {
    if (health.dead) break;
    const roll = d(20, rng);
    const aimPen = o.aim === "random" ? 0 : AIM_PENALTY[o.aim];
    // Seri atışta geri tepme: her ek mermi −1
    const bonus = (w.acc ?? 0) + o.mod - aimPen - i - (o.attackerPenalty ?? 0);
    const total = roll + bonus;
    const crit = roll === 20;
    const hit = roll !== 1 && (crit || total >= o.dc);
    const shot: ShotResult = { n: i + 1, roll, bonus, total, dc: o.dc, hit, crit, dmg: 0, lines: [] };
    if (hit) {
      // Kritik vuruş kafaya gider; nişan alındıysa o bölge, yoksa rastgele
      const part: PartId = crit ? "head" : o.aim === "random" ? randomPart(rng) : o.aim;
      const per = dmg[zoneOf(part)];
      let amount = per;
      if (w.pellets) {
        const landed = Math.max(1, Math.min(w.pellets, 2 + d(Math.ceil(w.pellets / 2), rng)));
        shot.pellets = landed;
        amount = per * landed;
      }
      const r = applyDamage(health, part, amount);
      health = r.health;
      shot.part = part;
      shot.dmg = amount;
      shot.lines = r.lines;
      totalDmg += amount;
      if (health.dead && !killed) {
        killed = true;
        killPart = part;
      }
    }
    shots.push(shot);
  }
  return { shots, health, killed, killPart, totalDmg };
}

export function shotText(s: ShotResult): string {
  const sign = s.bonus >= 0 ? "+" : "−";
  const head = `🎲${s.roll}${s.bonus ? ` ${sign}${Math.abs(s.bonus)}` : ""} = ${s.total} / ${s.dc}`;
  if (!s.hit) return `${head} · ıska${s.roll === 1 ? " (1: kesin ıska)" : ""}`;
  return `${head} · ${s.crit ? "KRİTİK! " : ""}${partDef(s.part!).name} −${s.dmg}${s.pellets ? ` (${s.pellets} saçma)` : ""}${s.lines.length ? ` · ${s.lines.join(", ")}` : ""}`;
}

import type { AgentData } from "./shared";
import { statusSummary } from "./health";

export interface Hit {
  part: PartId;
  dmg: number;
}

/** İsabetleri güncel veriye uygula (zarlar atıldıktan sonra başka değişiklik olduysa üstüne yazmamak için) */
export function applyHits(d: AgentData, hits: Hit[], lastHit: AgentData["lastHit"]): AgentData {
  let health = d.health;
  for (const h of hits) health = applyDamage(health, h.part, h.dmg).health;
  return { ...d, health, ...(hits.length && lastHit ? { lastHit } : {}) };
}

/** Saldıranın sakatlıklarından gelen isabet cezası */
export function attackerPenalty(h: Health): { value: number; why: string[] } {
  const s = statusSummary(h);
  const why: string[] = [];
  let value = 0;
  const arms = (["larm", "rarm"] as PartId[]).filter((p) => s.blacked.includes(p) || s.fractures.includes(p)).length;
  if (arms) {
    value += 2 * arms;
    why.push(`kol sakat −${2 * arms}`);
  }
  if (s.pain) {
    value += 1;
    why.push("ağrı −1");
  }
  return { value, why };
}
