// DM ekranları: Tablo, Tur, Günlük, Şablonlar
import OBR from "@owlbear-rodeo/sdk";
import { AgentData, DATA_KEY, ROUND_KEY, SHOP_OPEN_KEY, addUltPoints, defaultAgent, fmt } from "../shared";
import { fullHeal } from "../health";
import { PHASE_LABEL, RoundSettings, endRoundFor, lockPurchases, lossReward } from "../round";
import { AREA_KEY, SPIKE_KEY, TURN_KEY, TurnState, readSpike, readTurn, spikeRemaining } from "../shared";
import { weaponName } from "../econ";
import { AgentRef, S, agents, esc, findAgent, isGM, label, names, notify, ownerOf, playerName, setRoomMeta, snapshot, tokenLabel, updateAgents } from "./state";
import { cr, miniHealth } from "./ui";
import { clearLog, logEntries, logged, pushLog, undoEntry } from "./log";
import { applyTemplate, deleteTemplate, exportTemplates, findKit, getKits, importTemplates, loadTemplates, saveTemplate } from "./templates";
import { redraw } from "./state";
import { openHealth } from "./health-modal";
import { confirmInline } from "./view-agents";

// ---------- Tablo ----------

function ownerSelect(a: AgentRef) {
  const cur = ownerOf(a);
  const people = [{ id: S.myId, name: `${S.myName || "Ben"} (GM)` }, ...S.party.map((p) => ({ id: p.id, name: p.name }))];
  if (cur && !people.some((p) => p.id === cur)) people.push({ id: cur, name: a.d.ownerName || "Çevrimdışı oyuncu" });
  return `<select data-tbl="owner" data-token="${a.t.id}" title="Bu ajanı kim yönetiyor">${people
    .map((p) => `<option value="${esc(p.id)}" ${p.id === cur ? "selected" : ""}>👤 ${esc(p.name)}</option>`)
    .join("")}</select>`;
}

export function renderTable(): string {
  const list = agents();
  if (!list.length) return `<div class="empty">Henüz ajan yok. Ajanlar sekmesinden ekleyebilirsin.</div>`;
  const rows = list.map((a) => {
    const u = a.d.skills.find((s) => s.ult);
    return `<div class="tblrow ${a.d.health.dead ? "dead" : ""}">
      <div class="tl1">
        <button class="name" data-act="select" data-token="${a.t.id}">${esc(names(a).main)}</button>
        ${names(a).sub ? `<span class="agent">${esc(names(a).sub)}</span>` : ""}
        <span class="spacer"></span>
        ${ownerSelect(a)}
        <button class="icon ${a.d.hideHealth ? "on" : ""}" data-act="tbl-hide" data-token="${a.t.id}" title="${a.d.hideHealth ? "Can barı oyunculardan gizli" : "Can barı herkese görünür"}">${a.d.hideHealth ? "🙈" : "👁"}</button>
      </div>
      <div class="tl2">
        <label class="num" title="Kredi"><i class="cr"></i><input type="number" min="0" max="999999" step="50" data-tbl="credits" data-token="${a.t.id}" value="${a.d.credits}"></label>
        <button class="icon" data-act="tbl-kill" data-token="${a.t.id}" title="Leş ödülü +200">+200</button>
        ${u ? `<span class="ultc" title="Ulti puanı"><button class="icon" data-act="ult-" data-token="${a.t.id}" data-skill="${u.id}">−</button>
          <b>${u.state === "ready" ? "⚡" : `${u.points ?? 0}/${u.maxPoints ?? 7}`}</b>
          <button class="icon" data-act="ult+" data-token="${a.t.id}" data-skill="${u.id}">+</button></span>` : ""}
        <span class="spacer"></span>
        <span class="meta" title="Silah">🔫 ${esc(weaponName(a.d))}</span>
      </div>
      <div class="tl2"><span class="kda" title="Leş / Ölüm / Asist">K ${a.d.stats.k} · Ö ${a.d.stats.d} · A
        <button class="icon xs" data-act="tbl-assist" data-token="${a.t.id}" title="+1 asist">${a.d.stats.a}+</button></span></div>
      <div class="tl3">${miniHealth(a)}<button class="icon" data-act="health" data-token="${a.t.id}" title="Can / hasar">❤</button></div>
    </div>`;
  }).join("");
  return `<div class="toolbar">
      <button data-act="tbl-heal-all" title="Herkesi tam iyileştir (kalkanlar da dolar)">✚ Herkesi iyileştir</button>
      <button data-act="tbl-reset-all" title="Kredi, silah, kalkan, envanter ve can başlangıca döner; yetenekler kalır">⟲ Ekonomiyi sıfırla</button>
    </div>
    <div class="tbl">${rows}</div>
    <p class="hint">Sahip seçilen oyuncu o ajanı "Ajanım" ekranında görür ve sadece onu kontrol edebilir. 🙈 ile düşmanların canını oyunculardan gizleyebilirsin.</p>`;
}

// ---------- Tur ----------

let spikeFlag: boolean | null = null;

function turnHtml(): string {
  const turn = readTurn(S.roomMeta);
  if (!turn) {
    return `<p class="hint">Savaşta kimin sırası olduğunu takip et. Sıradaki token haritada altın halkayla işaretlenir; yetenek alanlarının süresi sıra turlarıyla düşer.</p>
      <button data-act="turn-roll" ${agents().length ? "" : "disabled"}>🎲 İnisiyatif at (bütün ajanlar, d20)</button>`;
  }
  const rows = turn.order.map((e, i) => {
    const a = findAgent(e.id);
    const t = S.tokens.find((x) => x.id === e.id);
    const dead = a?.d.health.dead;
    return `<div class="turnrow ${i === turn.index ? "on" : ""} ${dead ? "dead" : ""}">
      <span class="ti">${i === turn.index ? "▶" : i + 1}</span>
      <span class="tn">${esc(tokenLabel(t))}${dead ? " ☠" : ""}</span>
      <input type="number" min="-20" max="60" value="${e.init}" data-turn="init" data-id="${e.id}" title="İnisiyatif">
      <button class="icon" data-act="turn-set" data-i="${i}" title="Sırayı buna ver">🎯</button>
      <button class="icon" data-act="turn-del" data-id="${e.id}" title="Sıradan çıkar">✕</button>
    </div>`;
  }).join("");
  const missing = agents().filter((a) => !turn.order.some((e) => e.id === a.t.id));
  return `<div class="turnhead">Sıra turu <b>${turn.cycle}</b><span class="spacer"></span>
      <button data-act="turn-prev" title="Önceki">◀</button>
      <button class="primary" data-act="turn-next" title="Sonraki (ölüleri atlar)">Sonraki ▶</button></div>
    <div class="turns">${rows}</div>
    <div class="toolbar">
      <button data-act="turn-sort" title="İnisiyatife göre yeniden sırala">⇅ Sırala</button>
      ${missing.length ? `<button data-act="turn-add" title="Listede olmayan ajanları ekle">+ Eksikleri ekle (${missing.length})</button>` : ""}
      <span class="spacer"></span>
      <button class="danger" data-act="turn-end">Sırayı bitir</button>
    </div>`;
}

function spikeHtml(): string {
  const sp = readSpike(S.roomMeta);
  const st = S.round.settings;
  if (!sp) {
    return `<button data-act="spike-plant" ${S.round.phase === "combat" ? "" : "disabled"} title="${S.round.phase === "combat" ? "" : "Sadece savaş fazında"}">💣 Spike kur (${st.spikeTime} sn)</button>
      <span class="hint">Herkesin ekranında geri sayım çıkar.</span>`;
  }
  if (sp.result) return `<div class="hint">${sp.result === "exploded" ? "💥 Spike patladı" : "✅ Spike etkisizleştirildi"}</div>`;
  const rem = Math.ceil(spikeRemaining(sp));
  return `<div class="spikebox">💣 <b>${rem} sn</b> ${sp.pausedElapsed !== undefined ? "(duraklatıldı)" : "kaldı"}<span class="spacer"></span>
      <button data-act="spike-pause">${sp.pausedElapsed !== undefined ? "▶ Devam" : "⏸ Duraklat"}</button>
      <button class="win" data-act="spike-defuse">✅ Etkisizleştirildi</button>
      <button class="loss" data-act="spike-explode">💥 Patlat</button></div>`;
}

export function renderRound(): string {
  const r = S.round;
  const s = r.settings;
  const sp = readSpike(S.roomMeta);
  if (spikeFlag === null || r.phase !== "combat") spikeFlag = !!sp;
  const num = (k: keyof RoundSettings, lbl: string, step = 100, title = "") =>
    `<label class="num" title="${title}">${lbl}<input type="number" min="0" step="${step}" data-round="${k}" value="${s[k]}"></label>`;
  const chk = (k: keyof RoundSettings, lbl: string, title = "") =>
    `<label class="chk" title="${title}"><input type="checkbox" data-round="${k}" ${s[k] ? "checked" : ""}>${lbl}</label>`;
  const nextLoss = lossReward(s, r.lossStreak + 1);
  const controls =
    r.phase === "idle"
      ? `<button class="primary big" data-act="round-start">▶ Tur sistemini başlat (Tur 1 · Satın alma)</button>`
      : r.phase === "buy"
        ? `<button class="primary big" data-act="round-combat">⚔ Savaşı başlat</button>
           <p class="hint">Savaş başlayınca mağaza kapanır ve bu turun alımları kesinleşir (geri satılamaz).</p>`
        : `<label class="chk"><input type="checkbox" data-act-flag="spike" ${spikeFlag ? "checked" : ""}>💣 Spike kuruldu (herkese +${fmt(s.spikeBonus)})</label>
           <div class="endrow"><button class="win big" data-act="round-end" data-result="win">🏆 Kazandık <small>+${fmt(s.win)}</small></button>
           <button class="loss big" data-act="round-end" data-result="loss">✖ Kaybettik <small>+${fmt(nextLoss)}</small></button></div>
           <p class="hint">Tur bitince: ödül kredisi, kanama hasarı, ${s.deathRule === "valorant" ? "ölenler silahsız dirilir" : "ölüler ölü kalır"}${s.ultPerRound ? `, +${s.ultPerRound} ulti puanı` : ""}${s.refreshSkills ? ", yetenekler yenilenir" : ""}${s.healOnRound ? ", canlar dolar" : ""}; haritadaki yetenek alanları silinir, sonra yeni turun satın alma fazı başlar.${r.lossStreak ? ` Art arda ${r.lossStreak} kayıp.` : ""}</p>`;
  return `<div class="roundbox ${r.phase}">
      <div class="rscore"><span class="us">${r.us}</span><span class="dash">—</span><span class="them">${r.them}</span></div>
      <div class="rnum">${r.phase === "idle" ? "—" : `TUR ${r.n}`}</div>
      <div class="rphase">${PHASE_LABEL[r.phase]}</div>
    </div>
    <div class="rctl">${controls}</div>
    ${r.phase === "combat" ? `<section class="vsec"><div class="vhead">Spike</div>${spikeHtml()}</section>` : ""}
    ${r.phase !== "idle" ? `<section class="vsec"><div class="vhead">Sıra takibi</div>${turnHtml()}</section>` : ""}
    <div class="toolbar">
      ${r.phase !== "idle" ? `<button data-act="round-stop" title="Tur sistemini kapat (mağaza elle yönetilir)">⏹ Tur sistemini kapat</button>` : ""}
      <button data-act="score-reset" title="Skoru ve kayıp serisini sıfırla">Skoru sıfırla</button>
      <button data-act="areas-clear" title="Haritadaki bütün yetenek alanlarını sil">Alanları temizle</button>
    </div>
    <section class="vsec"><div class="vhead">Tur ayarları</div>
      <div class="rset">
        <label class="num" title="Tur sonunda ölenlere ne olur">Ölüm kuralı<select data-round="deathRule">
          <option value="valorant" ${s.deathRule === "valorant" ? "selected" : ""}>Valorant (silahsız dirilir)</option>
          <option value="tarkov" ${s.deathRule === "tarkov" ? "selected" : ""}>Tarkov (ölüm kalıcı)</option></select></label>
        ${num("spikeTime", "Spike süresi (sn)", 5)}
        ${num("win", "Kazanma ödülü", 100)}
        ${num("loss", "Kaybetme ödülü", 100)}
        ${num("lossStep", "Kayıp serisi artışı", 100, "Art arda her kayıpta eklenen")}
        ${num("lossMaxSteps", "Seri en fazla", 1, "Kaç kez artabilir (Valorant: 2 → 2900)")}
        ${num("spikeBonus", "Spike ödülü", 100)}
        ${num("cap", "Kredi tavanı", 500)}
        ${num("ultPerRound", "Tur başı ulti puanı", 1)}
        ${num("bleedLight", "Hafif kanama hasarı", 1, "Tur sonunda kanayan bölgeye")}
        ${num("bleedHeavy", "Ağır kanama hasarı", 1, "Tur sonunda kanayan bölgeye")}
        ${chk("refreshSkills", "Tur sonunda yetenekleri yenile")}
        ${chk("healOnRound", "Tur sonunda yaşayanların canını doldur", "Kapalıysa Tarkov usulü: hasar kalıcıdır")}
      </div>
    </section>`;
}

type RoundPatch = Partial<{ n: number; phase: string; settings: RoundSettings; us: number; them: number; lossStreak: number }>;
async function setRound(patch: RoundPatch) {
  const c = S.round;
  await setRoomMeta({ [ROUND_KEY]: { n: c.n, phase: c.phase, settings: c.settings, us: c.us, them: c.them, lossStreak: c.lossStreak, ...patch } });
}

async function setTurn(t: TurnState | null) {
  await setRoomMeta({ [TURN_KEY]: t });
}

const roll20 = () => 1 + Math.floor(Math.random() * 20);

function nextIndex(t: TurnState, dir: 1 | -1): { index: number; cycle: number } {
  let { index, cycle } = t;
  for (let step = 0; step < t.order.length; step++) {
    index += dir;
    if (index >= t.order.length) {
      index = 0;
      cycle += 1;
    } else if (index < 0) {
      index = t.order.length - 1;
      cycle = Math.max(1, cycle - 1);
    }
    const a = findAgent(t.order[index].id);
    if (!a?.d.health.dead) break; // ölüleri atla
  }
  return { index, cycle };
}

// ---------- Günlük ----------

export function renderLog(): string {
  const time = (t: number) => new Date(t).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });
  const rows = logEntries
    .map((e) => `<div class="logrow ${e.undone ? "undone" : ""}">
      <span class="lt">${time(e.t)}</span>
      <span class="lx"><b>${esc(e.who)}</b> ${esc(e.text)}</span>
      ${e.undo && !e.undone ? `<button class="icon" data-act="log-undo" data-id="${e.id}" title="Bu değişikliği geri al">↩</button>` : ""}
    </div>`)
    .join("");
  return `<div class="toolbar"><span class="hint">Son 60 olay · son 12 olay geri alınabilir</span><span class="spacer"></span>
      <button class="danger" data-act="log-clear">Günlüğü temizle</button></div>
    <div class="log">${rows || `<div class="empty">Henüz olay yok.</div>`}</div>`;
}

// ---------- Şablonlar ----------

let tplPanel: "" | "export" | "import" | "backup" | "restore" = "";

function backupJson(): string {
  return JSON.stringify({
    kind: "ajan-yetenekleri-yedek",
    version: 1,
    saved: new Date().toISOString(),
    round: S.roomMeta[ROUND_KEY] ?? null,
    agents: S.tokens.filter((t) => t.metadata[DATA_KEY]).map((t) => ({ id: t.id, name: t.name, data: t.metadata[DATA_KEY] })),
  }, null, 1);
}

async function restoreBackup(text: string): Promise<string> {
  const b = JSON.parse(text);
  if (!b || b.kind !== "ajan-yetenekleri-yedek" || !Array.isArray(b.agents)) throw new Error("bad");
  // Önce kimlikle, bulunamazsa token adıyla eşleştir
  const map = new Map<string, unknown>();
  let miss = 0;
  for (const a of b.agents) {
    const t = S.tokens.find((x) => x.id === a.id) ?? S.tokens.find((x) => x.name === a.name && !map.has(x.id));
    if (t) map.set(t.id, a.data);
    else miss++;
  }
  if (map.size) {
    await OBR.scene.items.updateItems([...map.keys()], (items) => {
      for (const it of items) it.metadata[DATA_KEY] = map.get(it.id);
    });
  }
  if (b.round) await setRoomMeta({ [ROUND_KEY]: b.round });
  return `${map.size} ajan geri yüklendi${miss ? `, ${miss} token bulunamadı` : ""}`;
}

export function renderTemplates(): string {
  const list = loadTemplates();
  const sel = agents().filter((a) => S.selection.includes(a.t.id));
  const selTokens = S.selection.filter((id) => S.tokens.some((t) => t.id === id));
  const kits = getKits(redraw);
  const tplRow = (t: (typeof list)[number]) => `<div class="tplrow">
      ${t.art ? `<img class="tplart" src="${esc(t.art.url)}" alt="">` : `<span class="tplart ph">?</span>`}
      <div class="tplinfo"><b>${esc(t.name)}</b><span class="tplsk">${t.skills
        .map((s) => (s.icon ? `<img src="${esc(s.icon.url)}" alt="" title="${esc(s.name)}">` : `<i title="${esc(s.name)}">${esc(s.key)}</i>`))
        .join("")}</span></div>
      <button data-act="tpl-apply" data-id="${t.id}" ${selTokens.length ? "" : "disabled"} title="Seçili token(lar)a uygula">Uygula${selTokens.length > 1 ? ` (${selTokens.length})` : ""}</button>
      ${t.kit ? "" : `<button class="icon danger" data-act="tpl-del" data-id="${t.id}" title="Sil">✕</button>`}
    </div>`;
  const rows = list.map(tplRow).join("");
  const kitRows = kits === null ? `<div class="empty">Yükleniyor…</div>` : kits.map(tplRow).join("");
  return `<div class="toolbar">
      <button class="primary" data-act="tpl-save" ${sel.length === 1 ? "" : "disabled"} title="Haritada seçili ajanı şablon olarak kaydet">💾 Seçili ajanı kaydet</button>
      <span class="spacer"></span>
      <button data-act="tpl-panel" data-p="export">Dışa aktar</button>
      <button data-act="tpl-panel" data-p="import">İçe aktar</button>
    </div>
    ${tplPanel === "export" ? `<textarea class="tpltxt" readonly>${esc(exportTemplates())}</textarea><p class="hint">Bu metni kopyalayıp sakla ya da başka bir bilgisayarda İçe aktar'a yapıştır.</p>` : ""}
    ${tplPanel === "import" ? `<textarea class="tpltxt" data-tpl="import" placeholder="Dışa aktarılmış şablon metnini buraya yapıştır"></textarea>
      <button data-act="tpl-import">İçe aktar</button>` : ""}
    ${kitRows ? `<section class="vsec"><div class="vhead">Eklentideki hazır ajanlar</div><div class="tpls">${kitRows}</div>
      <p class="hint">Haritada token(lar)ı seç, sonra Uygula. Görseller, ikonlar ve banner eklentiyle birlikte gelir.</p></section>` : ""}
    <div class="vhead">Kayıtlı şablonların</div>
    <div class="tpls">${rows || `<div class="empty">Henüz şablon yok.<br>Bir ajanı düzenleme ekranındaki <b>💾 Şablon</b> düğmesiyle ya da burada kaydedebilirsin.</div>`}</div>
    <p class="hint">Şablon; ajan adı, karakter görseli ve yetenekleri (ikon, ses, müzik, fiyat, alan) saklar. Uygulayınca kredi, can, sahip ve envanter değişmez. Şablonlar bu tarayıcıda saklanır.</p>
    <section class="vsec"><div class="vhead">Oyun yedeği</div>
      <div class="toolbar">
        <button data-act="tpl-panel" data-p="backup" title="Bütün ajanlar, krediler, canlar, envanter ve tur durumu">💾 Yedek al</button>
        <button data-act="tpl-panel" data-p="restore">⟲ Yedekten yükle</button>
      </div>
      ${tplPanel === "backup" ? `<textarea class="tpltxt" readonly>${esc(backupJson())}</textarea><p class="hint">Bu metni kopyalayıp bir dosyaya kaydet. Yeni bir odaya ya da sahneye taşırken aynı adlı tokenlara geri yüklenir.</p>` : ""}
      ${tplPanel === "restore" ? `<textarea class="tpltxt" data-tpl="restore" placeholder="Yedek metnini buraya yapıştır"></textarea>
        <button class="danger" data-act="tpl-restore">Geri yükle (mevcut verinin üstüne yazar)</button>` : ""}
    </section>`;
}

// ---------- Etkileşim ----------

export async function clickGM(act: string, ds: DOMStringMap, btn: HTMLElement): Promise<boolean> {
  if (!isGM()) return false;
  const id = ds.token ?? "";
  switch (act) {
    case "health":
      openHealth(id);
      return true;
    case "tbl-hide": {
      const a = findAgent(id);
      if (a) await updateAgents([id], (d) => d && { ...d, hideHealth: !d.hideHealth });
      return true;
    }
    case "tbl-kill": {
      const a = findAgent(id);
      if (a) await logged([id], `${label(a)}: leş ödülü +200`, () => updateAgents([id], (d) => d && { ...d, credits: Math.min(S.round.settings.cap || 999999, d.credits + 200) }));
      return true;
    }
    case "tbl-heal-all": {
      const ids = agents().map((a) => a.t.id);
      await logged(ids, "Herkes tamamen iyileştirildi", () => updateAgents(ids, (d) => d && { ...d, health: fullHeal(d.health) }));
      return true;
    }
    case "tbl-reset-all": {
      if (!confirmInline(btn as HTMLButtonElement, "Emin misin? Tekrar bas")) return true;
      const ids = agents().map((a) => a.t.id);
      const fresh = defaultAgent();
      await logged(ids, "Ekonomi ve canlar sıfırlandı", () =>
        updateAgents(ids, (d) => {
          if (!d) return d;
          const { weapon: _w, shield: _s, ...rest } = d;
          return { ...rest, credits: fresh.credits, health: fresh.health, meds: {}, buys: [] };
        }),
      );
      return true;
    }
    case "round-start":
      await setRound({ n: 1, phase: "buy" });
      pushLog("Tur 1 başladı · satın alma fazı");
      return true;
    case "round-combat": {
      const ids = agents().map((a) => a.t.id);
      await updateAgents(ids, (d) => d && lockPurchases(d));
      await setRound({ phase: "combat" });
      pushLog(`Tur ${S.round.n}: savaş başladı`);
      return true;
    }
    case "round-end": {
      const result = ds.result === "win" ? "win" : "loss";
      const st = S.round.settings;
      const streak = result === "loss" ? S.round.lossStreak + 1 : 0;
      const gain = result === "win" ? st.win : lossReward(st, streak);
      const spike = !!spikeFlag;
      const list = agents();
      const ids = list.map((a) => a.t.id);
      const snap = snapshot(ids);
      const notes: string[] = [];
      await updateAgents(ids, (d, t) => {
        if (!d) return d;
        const r = endRoundFor(d, st, { result, gain, spike });
        if (r.lines.length) notes.push(`${tokenLabel(t)}: ${r.lines.join(", ")}`);
        return r.data;
      });
      const n = S.round.n;
      await setRound({
        n: n + 1, phase: "buy", lossStreak: streak,
        us: S.round.us + (result === "win" ? 1 : 0), them: S.round.them + (result === "loss" ? 1 : 0),
      });
      await setRoomMeta({ [SPIKE_KEY]: null, [TURN_KEY]: null });
      spikeFlag = null;
      await pushLog(`Tur ${n} ${result === "win" ? "KAZANILDI" : "KAYBEDİLDİ"} · herkese +${fmt(gain + (spike ? st.spikeBonus : 0))} kredi${spike ? " (spike ödülü dahil)" : ""}${notes.length ? ` · ${notes.join(" | ")}` : ""}`, snap);
      notify(`Tur ${n + 1} satın alma fazı başladı`, "SUCCESS");
      return true;
    }
    case "score-reset":
      if (confirmInline(btn as HTMLButtonElement, "Sıfırla?")) {
        await setRound({ us: 0, them: 0, lossStreak: 0 });
        pushLog("Skor sıfırlandı");
      }
      return true;
    case "areas-clear": {
      const items = await OBR.scene.items.getItems((it) => !!it.metadata[AREA_KEY]);
      if (items.length) await OBR.scene.items.deleteItems(items.map((i) => i.id));
      notify(`${items.length} alan silindi`, "SUCCESS");
      return true;
    }
    case "spike-plant": {
      await setRoomMeta({ [SPIKE_KEY]: { plantedAt: Date.now(), duration: S.round.settings.spikeTime } });
      spikeFlag = true;
      pushLog("💣 Spike kuruldu");
      return true;
    }
    case "spike-pause": {
      const sp = readSpike(S.roomMeta);
      if (!sp) return true;
      if (sp.pausedElapsed !== undefined) {
        await setRoomMeta({ [SPIKE_KEY]: { plantedAt: Date.now() - sp.pausedElapsed, duration: sp.duration } });
      } else {
        await setRoomMeta({ [SPIKE_KEY]: { ...sp, pausedElapsed: Date.now() - sp.plantedAt } });
      }
      return true;
    }
    case "spike-defuse":
    case "spike-explode": {
      const sp = readSpike(S.roomMeta);
      if (!sp) return true;
      const res = act === "spike-defuse" ? "defused" : "exploded";
      await setRoomMeta({ [SPIKE_KEY]: { ...sp, result: res, resultAt: Date.now() } });
      pushLog(res === "defused" ? "✅ Spike etkisizleştirildi" : "💥 Spike patlatıldı");
      return true;
    }
    case "turn-roll": {
      const order = agents().filter((a) => !a.d.health.dead).map((a) => ({ id: a.t.id, init: roll20() })).sort((x, y) => y.init - x.init);
      await setTurn({ order, index: 0, cycle: 1 });
      pushLog(`🎲 İnisiyatif: ${order.map((e) => `${tokenLabel(S.tokens.find((t) => t.id === e.id))} ${e.init}`).join(", ")}`);
      return true;
    }
    case "turn-next":
    case "turn-prev": {
      const t = readTurn(S.roomMeta);
      if (t) await setTurn({ ...t, ...nextIndex(t, act === "turn-next" ? 1 : -1) });
      return true;
    }
    case "turn-set": {
      const t = readTurn(S.roomMeta);
      if (t) await setTurn({ ...t, index: Math.min(t.order.length - 1, parseInt(ds.i || "0")) });
      return true;
    }
    case "turn-sort": {
      const t = readTurn(S.roomMeta);
      if (t) {
        const curId = t.order[t.index]?.id;
        const order = [...t.order].sort((x, y) => y.init - x.init);
        await setTurn({ ...t, order, index: Math.max(0, order.findIndex((e) => e.id === curId)) });
      }
      return true;
    }
    case "turn-add": {
      const t = readTurn(S.roomMeta);
      if (t) {
        const add = agents().filter((a) => !t.order.some((e) => e.id === a.t.id)).map((a) => ({ id: a.t.id, init: roll20() }));
        await setTurn({ ...t, order: [...t.order, ...add] });
      }
      return true;
    }
    case "turn-del": {
      const t = readTurn(S.roomMeta);
      if (t) {
        const curId = t.order[t.index]?.id;
        const order = t.order.filter((e) => e.id !== ds.id);
        await setTurn(order.length ? { ...t, order, index: Math.max(0, Math.min(order.length - 1, order.findIndex((e) => e.id === curId))) } : null);
      }
      return true;
    }
    case "turn-end":
      await setTurn(null);
      return true;
    case "tbl-assist": {
      const a = findAgent(id);
      if (a) await updateAgents([id], (d) => d && { ...d, stats: { ...d.stats, a: d.stats.a + 1 } });
      return true;
    }
    case "round-stop":
      await setRound({ phase: "idle" });
      pushLog("Tur sistemi kapatıldı");
      return true;
    case "log-undo":
      await undoEntry(ds.id ?? "");
      return true;
    case "log-clear":
      if (confirmInline(btn as HTMLButtonElement)) await clearLog();
      return true;
    case "tpl-save": {
      const a = agents().find((x) => S.selection.includes(x.t.id));
      if (a) {
        const t = saveTemplate(label(a), a.d);
        notify(`"${t.name}" kaydedildi`, "SUCCESS");
      }
      return false;
    }
    case "tpl-del":
      if (confirmInline(btn as HTMLButtonElement, "Sil?")) {
        deleteTemplate(ds.id ?? "");
        return false;
      }
      return true;
    case "tpl-apply": {
      const t = loadTemplates().find((x) => x.id === ds.id) ?? findKit(ds.id ?? "");
      const ids = S.selection.filter((x) => S.tokens.some((tk) => tk.id === x));
      if (!t || !ids.length) return true;
      await logged(ids, `"${t.name}" şablonu uygulandı (${ids.length} token)`, () =>
        updateAgents(ids, (d) => applyTemplate(t, d ?? defaultAgent())),
      );
      return true;
    }
    case "tpl-panel":
      tplPanel = tplPanel === ds.p ? "" : ((ds.p as typeof tplPanel) ?? "");
      return false;
    case "tpl-restore": {
      if (!confirmInline(btn as HTMLButtonElement, "Emin misin? Tekrar bas")) return true;
      const ta = document.querySelector<HTMLTextAreaElement>('[data-tpl="restore"]');
      const ids = S.tokens.map((t) => t.id);
      const snap = snapshot(ids);
      try {
        const msg = await restoreBackup(ta?.value ?? "");
        notify(msg, "SUCCESS");
        pushLog(`Yedekten geri yüklendi: ${msg}`, snap);
        tplPanel = "";
      } catch {
        notify("Yedek okunamadı (geçerli bir yedek metni değil).", "ERROR");
      }
      return false;
    }
    case "tpl-import": {
      const ta = document.querySelector<HTMLTextAreaElement>('[data-tpl="import"]');
      try {
        const n = importTemplates(ta?.value ?? "");
        notify(n ? `${n} şablon içe aktarıldı` : "Geçerli şablon bulunamadı", n ? "SUCCESS" : "WARNING");
        if (n) tplPanel = "";
      } catch {
        notify("Metin okunamadı (geçerli JSON değil).", "ERROR");
      }
      return false;
    }
  }
  return false;
}

export function changeGM(el: HTMLInputElement | HTMLSelectElement): boolean {
  if (!isGM()) return false;
  if (el.dataset.actFlag === "spike") {
    spikeFlag = (el as HTMLInputElement).checked;
    return true;
  }
  if (el.dataset.turn === "init") {
    const t = readTurn(S.roomMeta);
    const v = parseInt(el.value) || 0;
    if (t) setTurn({ ...t, order: t.order.map((e) => (e.id === el.dataset.id ? { ...e, init: v } : e)) });
    el.blur();
    return true;
  }
  if (el.dataset.round) {
    const k = el.dataset.round as keyof RoundSettings;
    const v = el.type === "checkbox" ? (el as HTMLInputElement).checked : k === "deathRule" ? el.value : Math.max(0, parseInt(el.value) || 0);
    setRound({ settings: { ...S.round.settings, [k]: v } as RoundSettings });
    return true;
  }
  const kind = el.dataset.tbl;
  if (!kind) return false;
  const id = el.dataset.token ?? "";
  const a = findAgent(id);
  if (!a) return true;
  if (kind === "credits") {
    const v = Math.max(0, Math.min(999999, parseInt(el.value) || 0));
    logged([id], `${label(a)}: kredi ${fmt(a.d.credits)} → ${fmt(v)}`, () => updateAgents([id], (d) => d && { ...d, credits: v }));
  } else if (kind === "owner") {
    const owner = el.value;
    const name = playerName(owner) || (owner === S.myId ? S.myName : "");
    logged([id], `${label(a)} → ${name || "oyuncu"} oyuncusuna atandı`, () =>
      updateAgents([id], (d) => d && { ...d, owner, ownerName: name }),
    );
  }
  el.blur();
  return true;
}

export { addUltPoints, OBR, SHOP_OPEN_KEY, cr };
export type { AgentData };
