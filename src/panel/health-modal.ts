// GM için can / hasar penceresi
import { AgentData } from "../shared";
import {
  Bleed, PARTS, PartId, applyDamage, bleedTick, fullHeal, healPart, isVital, partDef, setBleed, setFracture, surgery, totals,
} from "../health";
import { S, esc, findAgent, isGM, label, notify, snapshot, updateAgents } from "./state";
import { bodySvg } from "./ui";
import { pushLog } from "./log";

const modal = () => document.getElementById("modal")!;
let target: string | null = null;
let part: PartId = "thorax";
let amount = 20;

export const healthOpen = () => !!target;

export function openHealth(tokenId: string) {
  if (!isGM()) return;
  target = tokenId;
  renderHealth();
}

export function closeHealth() {
  target = null;
  const m = modal();
  m.hidden = true;
  m.innerHTML = "";
}

export function renderHealth() {
  if (!target) return;
  const a = findAgent(target);
  const m = modal();
  if (!a) return closeHealth();
  const h = a.d.health;
  const t = totals(h);
  const st = h.parts[part];
  const partOpts = PARTS.map((p) => `<option value="${p.id}" ${p.id === part ? "selected" : ""}>${p.name}</option>`).join("");
  const rows = PARTS.map((p) => {
    const s = h.parts[p.id];
    const blk = s.hp <= 0;
    return `<div class="hrow ${p.id === part ? "on" : ""} ${blk ? "blk" : ""}">
      <button class="pname" data-hm="part" data-part="${p.id}">${p.name}</button>
      <input type="number" min="0" max="${s.max}" value="${s.hp}" data-hm="hp" data-part="${p.id}" title="Can">
      <span class="pmax">/${s.max}</span>
      <select data-hm="bleed" data-part="${p.id}" title="Kanama">
        <option value="" ${!s.bleed ? "selected" : ""}>—</option>
        <option value="light" ${s.bleed === "light" ? "selected" : ""}>🩸 Hafif</option>
        <option value="heavy" ${s.bleed === "heavy" ? "selected" : ""}>🩸🩸 Ağır</option>
      </select>
      <label class="chk" title="Kırık"><input type="checkbox" data-hm="fracture" data-part="${p.id}" ${s.fracture ? "checked" : ""}>🦴</label>
      ${blk && !isVital(p.id) ? `<button class="icon" data-hm="surgery" data-part="${p.id}" title="Cerrahi: 1 cana getir (maks −%15)">✚</button>` : ""}
    </div>`;
  }).join("");

  m.innerHTML = `<div class="modal-box hm">
    <div class="modal-head"><b>❤ ${esc(label(a))}</b><span class="spacer"></span>
      <button class="icon" data-hm="close" title="Kapat">✕</button></div>
    <div class="hm-top">
      <span class="${h.dead ? "dead-txt" : ""}">${h.dead ? "☠ ÖLDÜ" : `Toplam ${t.hp}/${t.max}`}</span>
      <label class="num" title="Kalkan (göğüs ve mideye gelen hasarı emer)">🛡 <input type="number" min="0" max="${Math.max(h.armorMax, 999)}" value="${h.armor}" data-hm="armor">/<input type="number" min="0" max="999" value="${h.armorMax}" data-hm="armorMax"></label>
    </div>
    <div class="dmgbar">
      <select data-hm="sel-part">${partOpts}</select>
      <input type="number" min="1" max="999" value="${amount}" data-hm="amount" title="Miktar">
      <button class="danger" data-hm="damage" title="Kalkan ve yayılma kurallarıyla hasar ver">💥 Hasar</button>
      <button data-hm="heal" title="Seçili bölgeyi iyileştir">✚ İyileştir</button>
    </div>
    <div class="quick">${[5, 10, 25, 50].map((n) => `<button data-hm="quick" data-n="${n}">−${n} ${partDef(part).short}</button>`).join("")}</div>
    <div class="hm-main">
      ${bodySvg(h, part, "hm-part")}
      <div class="hrows">${rows}</div>
    </div>
    <div class="eactions">
      <button data-hm="bleed-tick" title="Kanamaları bir kez işlet">🩸 Kanamayı işlet</button>
      <button data-hm="full" title="Tüm bölgeler dolu, kanama/kırık yok, kalkan dolu">Tam iyileştir</button>
      <span class="spacer"></span>
      ${h.dead ? `<button data-hm="revive">Dirilt</button>` : `<button class="danger" data-hm="kill">☠ Öldür</button>`}
    </div>
    <p class="hint">Seçili bölge: <b>${partDef(part).name}</b> ${st.hp}/${st.max}. Kafa ya da göğüs 0'a inerse karakter ölür.
      Kararmış kol/bacak/mideye gelen hasar diğer bölgelere yayılır (kol ×0.7, bacak ×1, mide ×1.5). Kalkan göğüs ve mideyi korur.</p>
  </div>`;
  m.hidden = false;
}

async function apply(text: string | (() => string), fn: (d: AgentData) => AgentData) {
  if (!target) return;
  const a = findAgent(target);
  if (!a) return;
  const snap = snapshot([target]);
  const ok = await updateAgents([target], (cur) => (cur ? fn(cur) : cur));
  const msg = typeof text === "function" ? text() : text;
  if (ok && msg) pushLog(`${label(a)}: ${msg}`, snap);
}

export async function healthClick(btn: HTMLElement): Promise<boolean> {
  const act = btn.dataset.hm;
  if (!act || !target) return false;
  const p = (btn.dataset.part as PartId) || part;
  const name = partDef(p).name;
  switch (act) {
    case "close":
      closeHealth();
      return true;
    case "part":
    case "hm-part":
      part = p;
      renderHealth();
      return true;
    case "damage":
    case "quick": {
      const n = act === "quick" ? parseInt(btn.dataset.n || "0") : amount;
      let lines: string[] = [];
      const pname = partDef(part).name;
      await apply(
        () => `${pname} −${n}${lines.length ? ` (${lines.join(", ")})` : ""}`,
        (d) => {
          const r = applyDamage(d.health, part, n);
          lines = r.lines;
          return { ...d, health: r.health };
        },
      );
      if (lines.length) notify(lines.join(" · "), "INFO");
      return true;
    }
    case "heal":
      await apply(`${partDef(part).name} +${amount} iyileşti`, (d) => ({ ...d, health: healPart(d.health, part, amount) }));
      return true;
    case "surgery":
      await apply(`${name} cerrahi ile açıldı`, (d) => ({ ...d, health: surgery(d.health, p) }));
      return true;
    case "bleed-tick": {
      const r = S.round.settings;
      await apply("kanama işletildi", (d) => ({ ...d, health: bleedTick(d.health, r.bleedLight, r.bleedHeavy).health }));
      return true;
    }
    case "full":
      await apply("tamamen iyileştirildi", (d) => ({ ...d, health: fullHeal(d.health) }));
      return true;
    case "kill":
      await apply("öldürüldü", (d) => ({ ...d, health: { ...d.health, dead: true } }));
      return true;
    case "revive":
      await apply("diriltildi", (d) => {
        const h = { ...d.health, dead: undefined } as AgentData["health"];
        delete h.dead;
        // Hayati bölgeler en az 1 can
        for (const id of ["head", "thorax"] as PartId[]) if (h.parts[id].hp <= 0) h.parts[id] = { ...h.parts[id], hp: 1 };
        return { ...d, health: h };
      });
      return true;
  }
  return false;
}

export function healthChange(el: HTMLInputElement | HTMLSelectElement): boolean {
  const act = el.dataset.hm;
  if (!act || !target) return false;
  const p = el.dataset.part as PartId;
  switch (act) {
    case "sel-part":
      part = el.value as PartId;
      renderHealth();
      return true;
    case "amount":
      amount = Math.max(1, Math.min(999, parseInt(el.value) || 1));
      return true;
    case "hp": {
      const v = Math.max(0, parseInt(el.value) || 0);
      apply(`${partDef(p).name} canı ${v} yapıldı`, (d) => {
        const h = JSON.parse(JSON.stringify(d.health));
        h.parts[p].hp = Math.min(h.parts[p].max, v);
        if (isVital(p)) h.dead = v <= 0 ? true : h.dead;
        return { ...d, health: h };
      });
      return true;
    }
    case "bleed":
      apply(`${partDef(p).name} kanama: ${el.value === "heavy" ? "ağır" : el.value === "light" ? "hafif" : "yok"}`, (d) => ({
        ...d,
        health: setBleed(d.health, p, (el.value || undefined) as Bleed | undefined),
      }));
      return true;
    case "fracture":
      apply(`${partDef(p).name} kırık: ${(el as HTMLInputElement).checked ? "var" : "yok"}`, (d) => ({
        ...d,
        health: setFracture(d.health, p, (el as HTMLInputElement).checked),
      }));
      return true;
    case "armor":
    case "armorMax": {
      const v = Math.max(0, Math.min(999, parseInt(el.value) || 0));
      apply(act === "armor" ? `kalkan ${v}` : "", (d) => {
        const armorMax = act === "armorMax" ? v : Math.max(d.health.armorMax, v);
        const armor = act === "armor" ? v : Math.min(d.health.armor, v);
        return { ...d, health: { ...d.health, armor, armorMax } };
      });
      return true;
    }
  }
  return false;
}
