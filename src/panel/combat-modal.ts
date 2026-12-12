// "Ateş et" penceresi: saldıran → hedef, zar, isabet, hasar
import OBR from "@owlbear-rodeo/sdk";
import { APPLY_HIT_CHANNEL, AgentData, DATA_KEY } from "../shared";
import { findItem } from "../catalog";
import { PARTS, PartId, partDef } from "../health";
import { AIM_PENALTY, AttackResult, COVERS, Hit, applyHits, attackerPenalty, fallbackWeapon, resolveAttack, shotText } from "../combat";
import { S, agents, canControl, esc, findAgent, isGM, label, notify } from "./state";
import { pushLog } from "./log";
import { miniHealth } from "./ui";
import { getAgent } from "../tokens";

const modal = () => document.getElementById("modal")!;
let attacker: string | null = null;
let target: string | null = null;
let shots = 1;
let aim: "random" | PartId = "random";
let cover = "open";
let mod = 0;
let last: { res: AttackResult; text: string; who: string } | null = null;

export const combatOpen = () => !!attacker;

export function openCombat(tokenId: string) {
  const a = findAgent(tokenId);
  if (!a || !canControl(a)) return;
  attacker = tokenId;
  last = null;
  const others = agents().filter((x) => x.t.id !== tokenId && !x.d.health.dead);
  const sel = others.find((x) => S.selection.includes(x.t.id));
  target = sel?.t.id ?? (others.find((x) => x.t.id === target)?.t.id ?? others[0]?.t.id ?? null);
  shots = 1;
  renderCombat();
}

export function closeCombat() {
  attacker = null;
  const m = modal();
  m.hidden = true;
  m.innerHTML = "";
}

const weaponOf = (d: AgentData) => findItem(d.weapon) ?? findItem("classic") ?? fallbackWeapon();

export function renderCombat() {
  if (!attacker) return;
  const a = findAgent(attacker);
  if (!a) return closeCombat();
  const w = weaponOf(a.d);
  const burst = Math.max(1, w.burst ?? 1);
  if (shots > burst) shots = burst;
  const others = agents().filter((x) => x.t.id !== attacker);
  const t = findAgent(target);
  const pen = attackerPenalty(a.d.health);
  const coverDc = COVERS.find((c) => c.id === cover)?.dc ?? 10;
  const aimPen = aim === "random" ? 0 : AIM_PENALTY[aim];
  const bonus = (w.acc ?? 0) + mod - aimPen - pen.value;
  const need = Math.max(2, Math.min(20, coverDc - bonus));
  const dmg = w.dmg;
  const m = modal();
  m.innerHTML = `<div class="modal-box cb">
    <div class="modal-head"><b>⚔ ${esc(label(a))}</b><span class="spacer"></span>
      <button class="icon" data-cb="close" title="Kapat">✕</button></div>
    <div class="cb-weapon">🔫 <b>${esc(w.name)}</b>
      ${dmg ? `<span class="dmgp" title="Hasar: kafa / gövde+kollar / bacak">K ${dmg.head} · G ${dmg.body} · B ${dmg.leg}${w.pellets ? ` ×saçma` : ""}</span>` : ""}
      <span class="meta">isabet ${w.acc && w.acc > 0 ? "+" : ""}${w.acc ?? 0}</span></div>
    ${a.d.health.dead ? `<div class="closed">☠ Bu ajan öldü, ateş edemez.</div>` : ""}
    <label class="cb-row">Hedef <select data-cb="target">${others
      .map((x) => `<option value="${x.t.id}" ${x.t.id === target ? "selected" : ""}>${esc(label(x))}${x.d.health.dead ? " ☠" : ""}</option>`)
      .join("")}</select></label>
    ${t ? `<div class="cb-target">${miniHealth(t)}</div>` : ""}
    <div class="cb-row">Mermi <span class="seg">${Array.from({ length: burst }, (_, i) => `<button class="${shots === i + 1 ? "on" : ""}" data-cb="shots" data-n="${i + 1}">${i + 1}</button>`).join("")}</span>
      <span class="hint">her ek mermi −1</span></div>
    <label class="cb-row">Nişan <select data-cb="aim">
      <option value="random" ${aim === "random" ? "selected" : ""}>Rastgele bölge (ceza yok)</option>
      ${PARTS.map((p) => `<option value="${p.id}" ${aim === p.id ? "selected" : ""}>${p.name} (−${AIM_PENALTY[p.id]})</option>`).join("")}
    </select></label>
    <div class="cb-row">Siper <span class="seg">${COVERS.map((c) => `<button class="${cover === c.id ? "on" : ""}" data-cb="cover" data-id="${c.id}" title="Zorluk ${c.dc}">${c.name} ${c.dc}</button>`).join("")}</span></div>
    <label class="cb-row">Ek değiştirici <input type="number" min="-10" max="10" value="${mod}" data-cb="mod"> ${pen.why.length ? `<span class="warn">${pen.why.join(", ")}</span>` : ""}</label>
    <div class="cb-need">İlk mermi için gereken zar: <b>${need}+</b> (d20) · 20 her zaman kafaya kritik, 1 her zaman ıska</div>
    <button class="primary big" data-cb="fire" ${!t || t.d.health.dead || a.d.health.dead ? "disabled" : ""}>🎲 ATEŞ ET</button>
    ${last ? `<div class="cb-res ${last.res.killed ? "kill" : ""}">
      <div class="vhead sm">${esc(last.who)}</div>
      ${last.res.shots.map((s) => `<div class="shot ${s.hit ? "hit" : "miss"}">${s.n}. ${esc(shotText(s))}</div>`).join("")}
      <div class="sum">${last.res.killed ? `☠ ÖLDÜRDÜ (${partDef(last.res.killPart!).name})` : `Toplam −${last.res.totalDmg}`}</div>
    </div>` : ""}
  </div>`;
  m.hidden = false;
}

async function fire() {
  const a = findAgent(attacker);
  const t = findAgent(target);
  if (!a || !t || !canControl(a)) return;
  const w = weaponOf(a.d);
  const pen = attackerPenalty(a.d.health);
  const dc = COVERS.find((c) => c.id === cover)?.dc ?? 10;
  const res = resolveAttack(w, t.d.health, { shots, aim, dc, mod, attackerPenalty: pen.value });
  const hits: Hit[] = res.shots.filter((s) => s.hit && s.part).map((s) => ({ part: s.part!, dmg: s.dmg }));
  const lastHit = { by: label(a), byAgent: a.d.agent, byToken: a.t.id, weapon: w.name, part: res.killPart ?? hits[hits.length - 1]?.part, t: Date.now() };
  const who = `${label(a)} → ${label(t)} · ${w.name}`;
  last = { res, text: "", who };

  let applied = false;
  if (hits.length) {
    try {
      await OBR.scene.items.updateItems([t.t.id], (items) => {
        for (const it of items) {
          const cur = getAgent(it);
          if (cur) it.metadata[DATA_KEY] = JSON.parse(JSON.stringify(applyHits(cur, hits, lastHit)));
        }
      });
      applied = true;
    } catch {
      // Oyuncunun bu token'ı düzenleme izni yoksa isabeti GM'in eklentisi uygular
      await OBR.broadcast.sendMessage(APPLY_HIT_CHANNEL, { target: t.t.id, hits, lastHit }, { destination: "REMOTE" }).catch(() => {});
      notify("İsabet GM'e gönderildi (GM odadaysa uygulanır).", "INFO");
    }
  }
  const hitN = hits.length;
  const text = `${who} (${res.shots.length} mermi): ${hitN ? `${hitN} isabet, −${res.totalDmg}` : "hepsi ıska"}${res.killed ? ` · ☠ ÖLDÜRDÜ (${partDef(res.killPart!).name})` : ""} · zarlar ${res.shots.map((s) => s.roll).join(", ")}`;
  pushLog(text);
  notify(res.killed ? `☠ ${label(t)} öldü!` : hitN ? `${hitN} isabet, −${res.totalDmg}` : "Iska!", res.killed ? "SUCCESS" : hitN ? "INFO" : "WARNING");
  void applied;
  renderCombat();
}

export async function combatClick(el: HTMLElement): Promise<boolean> {
  const act = el.dataset.cb;
  if (!act || !attacker) return false;
  switch (act) {
    case "close":
      closeCombat();
      return true;
    case "shots":
      shots = parseInt(el.dataset.n || "1");
      break;
    case "cover":
      cover = el.dataset.id || "open";
      break;
    case "fire":
      (el as HTMLButtonElement).disabled = true;
      await fire();
      return true;
  }
  renderCombat();
  return true;
}

export function combatChange(el: HTMLInputElement | HTMLSelectElement): boolean {
  const act = el.dataset.cb;
  if (!act || !attacker) return false;
  if (act === "target") {
    target = el.value;
    last = null;
  }
  if (act === "aim") aim = el.value as typeof aim;
  if (act === "mod") mod = Math.max(-10, Math.min(10, parseInt(el.value) || 0));
  el.blur();
  renderCombat();
  return true;
}

export { isGM };
