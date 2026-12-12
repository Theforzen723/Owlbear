// Oyuncu ekranları: "Ajanım" ve "Takım"
import { fmt } from "../shared";
import { MEDS, PARTS, PartId, isVital, medDef, medUseful, partDef, statusSummary, totals } from "../health";
import { shieldName, useMed, weaponName } from "../econ";
import { AgentRef, S, agents, canControl, canSeeHealth, esc, findAgent, isGM, label, myAgents, names, notify, ownerOf, playerName, snapshot, updateAgents } from "./state";
import { bodySvg, bubblesHtml, cr, miniHealth, prefsHtml, ultPips } from "./ui";
import { purchasesHtml } from "./view-shop";
import { pushLog } from "./log";
import { openCombat } from "./combat-modal";
import { readTurn } from "../shared";

function currentMine(): AgentRef | undefined {
  const mine = myAgents();
  return mine.find((a) => a.t.id === S.focus) ?? mine[0];
}

function healthPanel(a: AgentRef) {
  const h = a.d.health;
  const t = totals(h);
  const sum = statusSummary(h);
  const sel = (S.focusPart as PartId | null) ?? null;
  const rows = PARTS.map((p) => {
    const st = h.parts[p.id];
    const pct = st.hp <= 0 ? 0 : (st.hp / st.max) * 100;
    return `<button class="prow ${sel === p.id ? "on" : ""} ${st.hp <= 0 ? "blk" : ""}" data-act="part" data-part="${p.id}">
      <span class="pn">${p.name}</span>
      <span class="pbar"><b style="width:${pct}%"></b></span>
      <span class="pv">${st.hp}/${st.max}</span>
      <span class="pi">${st.bleed ? (st.bleed === "heavy" ? "🩸🩸" : "🩸") : ""}${st.fracture ? "🦴" : ""}${st.hp <= 0 && !isVital(p.id) ? "⬛" : ""}</span>
    </button>`;
  }).join("");

  const effects: string[] = [];
  if (sum.blacked.includes("lleg") || sum.blacked.includes("rleg") || sum.fractures.some((x) => x === "lleg" || x === "rleg")) effects.push("Topallıyor (hareket yavaş)");
  if (sum.blacked.includes("larm") || sum.blacked.includes("rarm") || sum.fractures.some((x) => x === "larm" || x === "rarm")) effects.push("Nişan titrek");
  if (sum.pain) effects.push("⚡ Ağrı");
  if (h.painkiller) effects.push("💊 Ağrı kesici etkisinde");
  if (sum.bleeding.length) effects.push(`🩸 Kanama: ${sum.bleeding.map((x) => partDef(x).name).join(", ")}`);

  // Seçili bölgede kullanılabilecek malzemeler
  const owned = MEDS.filter((m) => (a.d.meds[m.id] ?? 0) > 0);
  const canUse = canControl(a) && !h.dead;
  const medBtns = owned.length
    ? owned.map((m) => {
        const useful = medUseful(h, m, m.noPart ? null : sel);
        return `<button class="medbtn" data-act="use-med" data-token="${a.t.id}" data-id="${m.id}" ${canUse && useful ? "" : "disabled"}
          title="${esc(m.desc)}${!useful ? (sel || m.noPart ? " — şu an işe yaramaz" : " — önce bir bölge seç") : ""}">${esc(m.name)} ×${a.d.meds[m.id]}</button>`;
      }).join("")
    : `<span class="hint">Medikal malzemen yok. Mağazanın <b>Medikal</b> bölümünden alabilirsin.</span>`;

  return `<section class="hp-sec">
    <div class="vhead">Sağlık ${h.dead ? "· ☠ ÖLDÜ" : `· ${t.hp}/${t.max}`}</div>
    ${h.armorMax > 0 ? `<div class="armorbar" title="Kalkan: göğüs ve mideye gelen hasarı emer"><b style="width:${(h.armor / h.armorMax) * 100}%"></b><span>🛡 ${h.armor}/${h.armorMax}</span></div>` : ""}
    <div class="hp-main">
      ${bodySvg(h, sel, "part", a.t.id)}
      <div class="prows">${rows}</div>
    </div>
    ${effects.length ? `<div class="effects">${effects.map((e) => `<span>${esc(e)}</span>`).join("")}</div>` : ""}
    <div class="meds"><div class="lbl">${sel ? `Seçili: <b>${partDef(sel).name}</b>` : "Bölge seç, sonra malzeme kullan"}</div>${medBtns}</div>
  </section>`;
}

export function renderMe(): string {
  const mine = myAgents();
  const a = currentMine();
  if (!a) {
    return `<div class="empty">Sana atanmış bir ajan yok.<br>DM'in <b>Tablo</b> sekmesinden tokenını sana atamasını iste.
      <br><br><span class="hint">Kendi oluşturduğun tokenlar otomatik olarak senin sayılır.</span></div>${prefsHtml()}`;
  }
  const d = a.d;
  const chips = mine.length > 1
    ? `<div class="chips">${mine.map((x) => `<button class="${x.t.id === a.t.id ? "on" : ""}" data-act="focus" data-token="${x.t.id}">${esc(label(x))}</button>`).join("")}</div>`
    : "";
  const turn = readTurn(S.roomMeta);
  const myTurn = turn?.order[turn.index]?.id === a.t.id;
  return `${chips}
  ${myTurn ? `<div class="myturn">🎯 SIRA SENDE!</div>` : ""}
  <div class="me ${d.health.dead ? "dead" : ""}">
    <div class="me-head">
      ${d.art ? `<img class="me-art" src="${esc(d.art.url)}" alt="">` : ""}
      <div class="me-title"><b>${esc(names(a).main)}</b>${names(a).sub ? `<span class="agent">${esc(names(a).sub)}</span>` : ""}</div>
      <span class="spacer"></span>
      <div class="wallet" title="Kredi">${cr(d.credits)}</div>
    </div>
    <div class="me-actions">
      <button class="primary" data-act="combat" data-token="${a.t.id}" ${d.health.dead ? "disabled" : ""}>⚔ Ateş et</button>
      <span class="kda" title="Leş / Ölüm / Asist">K ${d.stats.k} · Ö ${d.stats.d} · A ${d.stats.a}</span>
    </div>
    <div class="bubbles big">${bubblesHtml(a, { big: true, ultCtl: false })}</div>
    ${ultPips(d)}
    ${healthPanel(a)}
    <div class="loadout"><span>🔫 ${esc(weaponName(d))}</span><span>🛡 ${esc(shieldName(d))}</span></div>
    ${purchasesHtml(a)}
  </div>
  ${prefsHtml()}`;
}

function teamRow(a: AgentRef) {
  const owner = playerName(ownerOf(a));
  return `<div class="trow ${a.d.health.dead ? "dead" : ""}">
    <div class="thead"><b>${esc(names(a).main)}</b>${names(a).sub ? `<span class="agent">${esc(names(a).sub)}</span>` : ""}
      ${owner ? `<span class="owner">👤 ${esc(owner)}</span>` : ""}<span class="spacer"></span>
      <span class="meta" title="Silah">🔫 ${esc(weaponName(a.d))}</span></div>
    <div class="tbody"><div class="bubbles sm">${bubblesHtml(a, { interactive: false, ultCtl: false })}</div>${miniHealth(a)}</div>
  </div>`;
}

/** GM'e ait ya da canı gizlenmiş ajanlar "diğerleri" (düşman/NPC) sayılır */
const isNpc = (a: AgentRef) => a.d.hideHealth || S.party.some((p) => p.id === ownerOf(a) && p.role === "GM");

export function renderTeam(): string {
  const others = agents().filter((a) => ownerOf(a) !== S.myId);
  if (!others.length) return `<div class="empty">Sahnede başka ajan yok.</div>`;
  const team = others.filter((a) => !isNpc(a));
  const npcs = others.filter(isNpc);
  return `<div class="team">
    <div class="vhead">Takım arkadaşları</div>
    ${team.length ? team.map(teamRow).join("") : `<div class="hint">Başka oyuncu ajanı yok.</div>`}
    ${npcs.length ? `<div class="vhead">Diğerleri</div>${npcs.map(teamRow).join("")}` : ""}
  </div>`;
}

export async function clickPlayer(act: string, ds: DOMStringMap): Promise<boolean> {
  switch (act) {
    case "focus":
      S.focus = ds.token ?? null;
      S.buyer = S.focus;
      S.focusPart = null;
      return false;
    case "combat":
      openCombat(ds.token ?? "");
      return true;
    case "part":
      S.focusPart = S.focusPart === ds.part ? null : (ds.part ?? null);
      return false;
    case "use-med": {
      const a = findAgent(ds.token);
      const m = medDef(ds.id ?? "");
      if (!a || !m) return true;
      if (!canControl(a)) {
        notify("Sadece kendi ajanında kullanabilirsin.", "WARNING");
        return true;
      }
      const part = m.noPart ? null : (S.focusPart as PartId | null);
      const snap = snapshot([a.t.id]);
      let msg = "";
      let ok = false;
      await updateAgents([a.t.id], (cur) => {
        if (!cur) return cur;
        const r = useMed(cur, m.id, part);
        msg = r.msg;
        ok = r.ok;
        return r.data;
      });
      notify(msg, ok ? "SUCCESS" : "WARNING");
      if (ok) pushLog(`${label(a)}: ${m.name} kullandı${part ? ` (${partDef(part).name})` : ""}`, snap);
      return true;
    }
  }
  return false;
}

export { fmt, isGM, canSeeHealth };
