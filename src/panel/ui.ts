// Ortak HTML parçaları
import { activeSet, skillSets, visibleSkills, AgentData, STATE_LABEL, Skill, bubbleLabel, fmt, showTextOverIcon, ultLocked } from "../shared";
import { Health, PARTS, PartId, partColor, statusSummary, totals } from "../health";
import { PHASE_LABEL } from "../round";
import { readTurn } from "../shared";
import { AgentRef, S, canControl, canSeeHealth, esc, isGM, tokenLabel } from "./state";

export const cr = (n: number) => `<i class="cr"></i>${fmt(n)}`;

function bubbleClass(s: Skill) {
  if (s.ult) return `ult ${s.state === "ready" ? "ult-ready" : s.state === "active" ? "active" : "ult-charging"}`;
  return s.state;
}

/** Yetenek baloncukları. interactive=false ise sadece gösterir. */
export function bubblesHtml(a: AgentRef, opts: { interactive?: boolean; big?: boolean; ultCtl?: boolean } = {}) {
  const interactive = opts.interactive ?? canControl(a);
  const tokenId = a.t.id;
  const sets = skillSets(a.d);
  const chip = sets.length > 1
    ? interactive
      ? `<div class="slot"><button class="setchip" data-act="set-swap" data-token="${tokenId}" title="Yetenek setini değiştir">SET ${activeSet(a.d)}<i>⇄</i></button></div>`
      : `<div class="slot"><div class="setchip ro">SET ${activeSet(a.d)}</div></div>`
    : "";
  return chip + visibleSkills(a.d)
    .map((s) => {
      const badge = (s.maxCharges ?? 1) > 1 ? `<span class="badge">${s.charges ?? s.maxCharges}</span>` : "";
      const label = bubbleLabel(s);
      const locked = ultLocked(s, isGM());
      const inner = s.icon
        ? `<img src="${esc(s.icon.url)}" alt="" draggable="false">${showTextOverIcon(s) ? `<span class="over">${esc(label)}</span>` : ""}`
        : esc(label);
      const tip = `${esc(s.name || s.key)} — ${STATE_LABEL[s.state]}${s.ult ? ` (${s.points}/${s.maxPoints})` : ""}${
        !interactive ? "" : locked ? "\n🔒 Ulti dolmadan kullanılamaz" : "\nTıkla: durumu değiştir"}`;
      const tag = interactive ? "button" : "div";
      const bubble = `<${tag} class="bubble ${bubbleClass(s)} ${s.icon ? "has-icon" : ""} ${locked && interactive ? "locked" : ""} ${opts.big ? "big" : ""} ${interactive ? "" : "ro"} len${Math.min(label.length, 3)}"
        ${interactive ? `data-act="cycle" data-token="${tokenId}" data-skill="${s.id}"` : ""} title="${tip}">${inner}${badge}</${tag}>`;
      if (!s.ult || !(opts.ultCtl ?? isGM())) return `<div class="slot">${bubble}</div>`;
      return `<div class="slot">${bubble}
        <div class="ultctl">
          <button data-act="ult-" data-token="${tokenId}" data-skill="${s.id}" title="Ulti puanı −1">−</button>
          <button data-act="ult+" data-token="${tokenId}" data-skill="${s.id}" title="Ulti puanı +1">+</button>
        </div></div>`;
    })
    .join("");
}

/** Ulti puan göstergesi (Valorant'taki noktalar gibi) */
export function ultPips(d: AgentData) {
  const u = d.skills.find((s) => s.ult);
  if (!u) return "";
  const max = u.maxPoints ?? 7;
  const pts = u.points ?? 0;
  const ready = u.state === "ready";
  const pips = Array.from({ length: max }, (_, i) => `<i class="${i < pts || ready ? "on" : ""}"></i>`).join("");
  return `<div class="pips ${ready ? "ready" : ""}" title="Ulti puanı">${pips}<span>${ready ? "ULTİ HAZIR" : `${pts}/${max}`}</span></div>`;
}

/** 7 bölmeli küçük can barı */
export function miniHealth(a: AgentRef) {
  if (!canSeeHealth(a)) return `<span class="hp-hidden" title="Can bilgisi gizli">❔ gizli</span>`;
  const h = a.d.health;
  const t = totals(h);
  const segs = PARTS.map((p) => {
    const st = h.parts[p.id];
    const w = st.hp <= 0 ? 100 : Math.max(8, (st.hp / st.max) * 100);
    return `<i title="${p.name}: ${st.hp}/${st.max}${st.bleed ? " 🩸" : ""}${st.fracture ? " 🦴" : ""}" class="${st.bleed ? "bleed" : ""}"><b style="width:${w}%;background:${h.dead ? "#111317" : partColor(st)}"></b></i>`;
  }).join("");
  const sum = statusSummary(h);
  const marks = h.dead ? "☠" : `${sum.bleeding.length ? "🩸" : ""}${sum.fractures.length ? "🦴" : ""}${sum.pain ? "⚡" : ""}`;
  const armor = h.armorMax > 0 ? `<span class="armor" title="Kalkan">🛡${h.armor}</span>` : "";
  return `<span class="minihp ${h.dead ? "dead" : ""}"><span class="segs">${segs}</span><span class="hpnum">${h.dead ? "ÖLDÜ" : `${t.hp}/${t.max}`}</span>${armor}${marks ? `<span class="marks">${marks}</span>` : ""}</span>`;
}

/** Tıklanabilir vücut şeması (SVG) */
export function bodySvg(h: Health, selected: string | null, act = "part", tokenId = "") {
  const shapes: Record<PartId, string> = {
    head: `<circle cx="60" cy="22" r="17"/>`,
    thorax: `<rect x="38" y="43" width="44" height="40" rx="6"/>`,
    stomach: `<rect x="40" y="86" width="40" height="30" rx="5"/>`,
    rarm: `<rect x="14" y="45" width="21" height="66" rx="8"/>`,
    larm: `<rect x="85" y="45" width="21" height="66" rx="8"/>`,
    rleg: `<rect x="39" y="119" width="19" height="76" rx="7"/>`,
    lleg: `<rect x="62" y="119" width="19" height="76" rx="7"/>`,
  };
  // Ekranda soldaki karakterin sağ tarafı (karşıdan bakış)
  const lbl: Record<PartId, [number, number]> = {
    head: [60, 26], thorax: [60, 67], stomach: [60, 105], rarm: [24.5, 80], larm: [95.5, 80], rleg: [48.5, 160], lleg: [71.5, 160],
  };
  const parts = PARTS.map((p) => {
    const st = h.parts[p.id];
    const fill = h.dead ? "#111317" : partColor(st);
    const sel = selected === p.id;
    const [lx, ly] = lbl[p.id];
    const shape = shapes[p.id].replace(
      /^<(\w+)/,
      `<$1 fill="${fill}" stroke="${sel ? "#ffffff" : st.bleed ? "#ff2a2a" : "#0b0f14"}" stroke-width="${sel ? 3 : st.bleed ? 2.5 : 1.5}"`,
    );
    const icons = `${st.bleed ? (st.bleed === "heavy" ? "🩸🩸" : "🩸") : ""}${st.fracture ? "🦴" : ""}`;
    return `<g class="bpart" data-act="${act}" data-part="${p.id}" data-token="${tokenId}"><title>${p.name}: ${st.hp}/${st.max}</title>${shape}
      <text x="${lx}" y="${ly}" class="bhp">${st.hp}</text>${icons ? `<text x="${lx}" y="${ly + 11}" class="bico">${icons}</text>` : ""}</g>`;
  }).join("");
  return `<svg class="body" viewBox="0 0 120 200" xmlns="http://www.w3.org/2000/svg">${parts}</svg>`;
}

export function phaseBadge() {
  const r = S.round;
  if (r.phase === "idle") return "";
  const turn = readTurn(S.roomMeta);
  const cur = turn ? S.tokens.find((t) => t.id === turn.order[turn.index]?.id) : undefined;
  return `<span class="phase ${r.phase}" title="${PHASE_LABEL[r.phase]}">${r.phase === "buy" ? "🛒" : "⚔"} TUR ${r.n} · ${r.phase === "buy" ? "SATIN ALMA" : "SAVAŞ"}</span>
    <span class="scorechip" title="Skor (biz – onlar)"><b class="us">${r.us}</b>–<b class="them">${r.them}</b></span>
    ${cur ? `<span class="turnchip" title="Sıra">🎯 ${esc(tokenLabel(cur))}</span>` : ""}`;
}

export const legend = `<div class="legend">
  <span><i class="dot ready"></i>Hazır</span>
  <span><i class="dot active"></i>Aktif</span>
  <span><i class="dot used"></i>Kullanıldı</span>
  <span><i class="dot ult-ready"></i>Ulti hazır</span>
</div>`;

export function prefsHtml() {
  return `<div class="prefs" title="Bu ayarlar sadece senin ekranın için">
    <label class="chk"><input type="checkbox" data-pref="enabled" ${S.prefs.enabled ? "checked" : ""}>✨ Gösterileri bende göster</label>
    <span class="vol">🔊<input type="range" min="0" max="1" step="0.05" value="${S.prefs.volume}" data-pref="volume"></span>
  </div>`;
}

export function tabsHtml(tabs: [string, string][], current: string) {
  return `<nav class="tabs">${tabs.map(([id, lbl]) => `<button data-act="tab" data-tab="${id}" class="${id === current ? "on" : ""}">${lbl}</button>`).join("")}</nav>`;
}
