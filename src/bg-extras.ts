// Arka plan ekleri: HUD yönetimi, ölüm algılama + kill feed, GM'e yönlendirilen isabetler,
// spike patlaması, sıra halkası ve süresi dolan yetenek alanları.
import OBR, { Image, Item, buildShape } from "@owlbear-rodeo/sdk";
import {
  APPLY_HIT_CHANNEL, AREA_KEY, AreaInfo, DATA_KEY, HUD_BC, HUD_MODAL, HudMsg, ID, KILLFEED_CHANNEL, KillEvent, LOG_KEY,
  SPIKE_KEY, cleanTokenName, displayName, readSpike, readTurn, spikeRemaining, uid,
} from "./shared";
import { Hit, applyHits } from "./combat";
import { readRound } from "./round";
import { getAgent, isToken } from "./tokens";
import { partDef, PartId } from "./health";
import { tokenGeometry } from "./layout";

type Role = "GM" | "PLAYER";
let role: Role = "PLAYER";
export const setExtrasRole = (r: Role) => (role = r);

// ---------- HUD ----------

const bc = new BroadcastChannel(HUD_BC);
let hudAlive = 0;
let hudOpening = 0;
const queue: KillEvent[] = [];

bc.onmessage = (e: MessageEvent<HudMsg>) => {
  const m = e.data;
  if (m?.type === "alive") {
    hudAlive = Date.now();
    while (queue.length) bc.postMessage({ type: "kill", ev: queue.shift()! } satisfies HudMsg);
  } else if (m?.type === "closed") hudAlive = 0;
};

export async function ensureHud() {
  if (Date.now() - hudAlive < 2000 || Date.now() - hudOpening < 3000) return;
  hudOpening = Date.now();
  await OBR.modal.open({
    id: HUD_MODAL,
    url: "/hud.html",
    fullScreen: true,
    hideBackdrop: true,
    hidePaper: true,
    disablePointerEvents: true,
  }).catch(() => {});
}

export const closeHud = () => OBR.modal.close(HUD_MODAL).catch(() => {});

function showKill(ev: KillEvent) {
  if (Date.now() - hudAlive < 2000) bc.postMessage({ type: "kill", ev } satisfies HudMsg);
  else queue.push(ev);
  ensureHud();
}

// ---------- Günlük (arka plandan) ----------

async function bgLog(text: string) {
  try {
    const meta = await OBR.scene.getMetadata();
    const cur = Array.isArray(meta[LOG_KEY]) ? (meta[LOG_KEY] as unknown[]) : [];
    await OBR.scene.setMetadata({ [LOG_KEY]: [{ id: uid(), t: Date.now(), who: "Sistem", text }, ...cur].slice(0, 60) });
  } catch {
    /* yok */
  }
}

// ---------- Ölüm algılama (sadece GM) ----------

const deadMap = new Map<string, boolean>();
let deathInit = false;

async function handleDeath(item: Image) {
  const d = getAgent(item);
  if (!d) return;
  const lh = d.lastHit && Date.now() - d.lastHit.t < 20000 ? d.lastHit : undefined;
  const killerToken = lh?.byToken && lh.byToken !== item.id ? lh.byToken : undefined;
  const ev: KillEvent = {
    victim: displayName(item.name, d),
    victimAgent: cleanTokenName(item.name) && d.agent && cleanTokenName(item.name) !== d.agent ? d.agent : undefined,
    killer: lh?.by,
    killerAgent: lh?.byAgent,
    weapon: lh?.weapon,
    headshot: lh?.part === "head",
    nonce: uid(),
  };
  await OBR.broadcast.sendMessage(KILLFEED_CHANNEL, ev, { destination: "REMOTE" }).catch(() => {});
  showKill(ev);
  // İstatistik: kurban +1 ölüm, öldüren +1 leş
  const ids = [item.id, ...(killerToken ? [killerToken] : [])];
  await OBR.scene.items.updateItems(ids, (items) => {
    for (const it of items) {
      const cur = getAgent(it);
      if (!cur) continue;
      const stats = { ...cur.stats };
      if (it.id === item.id) stats.d += 1;
      else stats.k += 1;
      it.metadata[DATA_KEY] = JSON.parse(JSON.stringify({ ...cur, stats }));
    }
  }).catch(() => {});
  const where = lh?.part ? ` (${partDef(lh.part as PartId)?.name ?? lh.part})` : "";
  bgLog(`☠ ${lh ? `${lh.by} → ` : ""}${displayName(item.name, d)} öldü${lh?.weapon ? ` · ${lh.weapon}` : ""}${where}`);
}

export function watchDeaths(items: Item[]) {
  for (const it of items) {
    if (!isToken(it)) continue;
    const d = getAgent(it);
    if (!d) continue;
    const dead = !!d.health.dead;
    const was = deadMap.get(it.id);
    deadMap.set(it.id, dead);
    if (deathInit && role === "GM" && dead && was === false) handleDeath(it).catch(console.error);
  }
  deathInit = true;
}

// ---------- Kill feed alıcı + GM'e yönlendirilen isabetler ----------

export function setupChannels() {
  OBR.broadcast.onMessage(KILLFEED_CHANNEL, (e) => {
    const ev = e.data as KillEvent;
    if (ev && typeof ev.victim === "string") showKill(ev);
  });
  OBR.broadcast.onMessage(APPLY_HIT_CHANNEL, async (e) => {
    if (role !== "GM") return;
    const m = e.data as { target: string; hits: Hit[]; lastHit: Parameters<typeof applyHits>[2] };
    if (!m || typeof m.target !== "string" || !Array.isArray(m.hits)) return;
    await OBR.scene.items.updateItems([m.target], (items) => {
      for (const it of items) {
        const cur = getAgent(it);
        if (cur) it.metadata[DATA_KEY] = JSON.parse(JSON.stringify(applyHits(cur, m.hits, m.lastHit)));
      }
    }).catch(console.error);
  });
}

// ---------- Oda durumu: spike, sıra halkası, alan süreleri ----------

let roomMeta: Record<string, unknown> = {};
let lastRoundN = -1;
let lastCycle = -1;
const RING_ID = `${ID}/turn-ring`;
let ringFor = "";

export function onRoomMeta(meta: Record<string, unknown>) {
  roomMeta = meta;
  const spike = readSpike(meta);
  if (spike && (!spike.result || Date.now() - (spike.resultAt ?? 0) < 5000)) ensureHud();
  updateRing().catch(console.error);
  if (role === "GM") expireAreas().catch(console.error);
}

/** GM: süre dolunca patlat, sonuç gösterildikten sonra temizle */
setInterval(async () => {
  if (role !== "GM") return;
  const s = readSpike(roomMeta);
  if (!s) return;
  if (!s.result && s.pausedElapsed === undefined && spikeRemaining(s) <= 0) {
    await OBR.room.setMetadata({ [SPIKE_KEY]: { ...s, result: "exploded", resultAt: Date.now() } }).catch(() => {});
    bgLog("💥 Spike patladı");
  } else if (s.result && Date.now() - (s.resultAt ?? 0) > 6000) {
    await OBR.room.setMetadata({ [SPIKE_KEY]: null }).catch(() => {});
  }
}, 500);

async function updateRing() {
  const turn = readTurn(roomMeta);
  const cur = turn?.order[turn.index]?.id ?? "";
  if (cur === ringFor) return;
  ringFor = cur;
  await OBR.scene.local.deleteItems([RING_ID]).catch(() => {});
  if (!cur) return;
  const [token] = await OBR.scene.items.getItems([cur]).catch(() => [] as Item[]);
  if (!token || !isToken(token)) return;
  const dpi = await OBR.scene.grid.getDpi();
  const geo = tokenGeometry(token, dpi);
  const size = Math.max(geo.width, geo.height) * 1.18;
  const ring = buildShape()
    .id(RING_ID)
    .shapeType("CIRCLE")
    .width(size)
    .height(size)
    .position(geo.center)
    .fillOpacity(0)
    .strokeColor("#f2c14e")
    .strokeWidth(dpi * 0.07)
    .strokeOpacity(0.95)
    .strokeDash([dpi * 0.18, dpi * 0.1])
    .attachedTo(token.id)
    .layer("ATTACHMENT")
    .locked(true)
    .disableHit(true)
    .disableAttachmentBehavior(["ROTATION", "SCALE", "COPY", "VISIBLE"])
    .build();
  await OBR.scene.local.addItems([ring]).catch(console.error);
}

/** Sıra halkası token boyutu değişince yeniden çizilsin */
export function refreshRing() {
  ringFor = "";
  updateRing().catch(console.error);
}

/** GM: tur bittiyse ya da süresi dolduysa haritadaki yetenek alanlarını sil */
async function expireAreas() {
  const r = readRound(roomMeta);
  const turn = readTurn(roomMeta);
  const cycle = turn?.cycle ?? -1;
  if (r.n === lastRoundN && cycle === lastCycle) return;
  lastRoundN = r.n;
  lastCycle = cycle;
  const items = await OBR.scene.items.getItems((it) => !!it.metadata[AREA_KEY]).catch(() => [] as Item[]);
  const expired = items.filter((it) => {
    const a = it.metadata[AREA_KEY] as AreaInfo;
    if (typeof a?.round === "number" && a.round !== r.n) return true;
    return typeof a?.untilCycle === "number" && cycle >= a.untilCycle;
  });
  if (expired.length) await OBR.scene.items.deleteItems(expired.map((i) => i.id)).catch(console.error);
}
