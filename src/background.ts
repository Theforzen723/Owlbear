// Arka plan betiği: sağ tık menüsünü kurar ve her oyuncunun ekranında
// baloncukları "local item" olarak çizer. Local item'lar senkronize edilmez,
// her istemci token metadata'sından kendi baloncuklarını üretir — çakışma olmaz.
import OBR, { Item, KeyFilter } from "@owlbear-rodeo/sdk";
import {
  CINEMA_BC, CINEMA_MODAL, CinemaMsg, CinemaState, ID, PREFS_KEY, SHOWCASE_CHANNEL, SHOWCASE_MODAL, ShowcaseData,
  readCinema, readPrefs, readSize,
} from "./shared";
import { buildBubbles } from "./bubbles";
import { getAgent, isToken } from "./tokens";
import { closeHud, onRoomMeta, refreshRing, setExtrasRole, setupChannels, watchDeaths } from "./bg-extras";

type Role = "GM" | "PLAYER";

const rendered = new Map<string, { sig: string; ids: string[] }>();
let role: Role = "PLAYER";
let myId = "";
let sizeMul = 1;
let queue: Promise<void> = Promise.resolve();

function schedule(task: () => Promise<void>) {
  queue = queue.then(task).catch((e) => console.error("[Ajan Yetenekleri]", e));
}

async function sync(items: Item[], force = false) {
  const dpi = await OBR.scene.grid.getDpi();
  const toDelete: string[] = [];
  const toAdd: Item[] = [];
  const seen = new Set<string>();

  for (const item of items) {
    if (!isToken(item)) continue;
    const data = getAgent(item);
    if (!data) continue;
    // Gizli tokenların baloncuklarını oyuncular görmez, GM soluk görür
    if (!item.visible && role !== "GM") continue;

    seen.add(item.id);
    const owner = data.owner ?? item.createdUserId;
    const showHealth = role === "GM" || owner === myId || !data.hideHealth;
    const sig = JSON.stringify([
      data, item.image.width, item.image.height, item.grid, item.scale,
      item.rotation, item.visible, dpi, sizeMul, showHealth,
    ]);
    const prev = rendered.get(item.id);
    if (!force && prev && prev.sig === sig) continue;

    if (prev) toDelete.push(...prev.ids);
    const bubbles = buildBubbles(item, data, dpi, sizeMul, showHealth);
    toAdd.push(...bubbles);
    rendered.set(item.id, { sig, ids: bubbles.map((b) => b.id) });
  }

  for (const [id, r] of rendered) {
    if (!seen.has(id)) {
      toDelete.push(...r.ids);
      rendered.delete(id);
    }
  }

  if (toDelete.length) {
    try {
      await OBR.scene.local.deleteItems(toDelete);
    } catch (e) {
      console.warn("[Ajan Yetenekleri] silme hatası", e);
    }
  }
  if (toAdd.length) await OBR.scene.local.addItems(toAdd);
}

const fullSync = () => schedule(async () => sync(await OBR.scene.items.getItems(), true));

function createContextMenus() {
  const every: KeyFilter[] = [
    { key: "layer", value: "CHARACTER", coordinator: "||" },
    { key: "layer", value: "MOUNT" },
    { key: "type", value: "IMAGE" },
  ];
  const embed = { url: "/index.html?mode=token", height: 200 };

  OBR.contextMenu.create({
    id: `${ID}/menu-gm`,
    icons: [{ icon: "/icon.svg", label: "Ajan Yetenekleri", filter: { every, roles: ["GM"], max: 1 } }],
    embed,
  });
  OBR.contextMenu.create({
    id: `${ID}/menu-player`,
    icons: [{
      icon: "/icon.svg",
      label: "Ajan Yetenekleri",
      filter: { every, roles: ["PLAYER"], permissions: ["UPDATE"], max: 1 },
    }],
    embed,
  });
}

// ---------- Ulti gösterisi ----------

let showcaseTimer: ReturnType<typeof setTimeout> | undefined;

async function showShowcase(data: ShowcaseData) {
  let prefs;
  try {
    prefs = readPrefs(localStorage.getItem(PREFS_KEY));
  } catch {
    prefs = readPrefs(null);
  }
  if (!prefs.enabled) return;
  if (cinema && !doneNonces.has(cinema.nonce)) return; // video oynarken gösteri yok

  try {
    await OBR.modal.close(SHOWCASE_MODAL); // önceki gösteri hâlâ açıksa kapat
  } catch {
    /* yok */
  }
  await OBR.modal.open({
    id: SHOWCASE_MODAL,
    url: `/showcase.html#${encodeURIComponent(JSON.stringify(data))}`,
    fullScreen: true,
    hideBackdrop: true,
    hidePaper: true,
    disablePointerEvents: true,
  });
  // Güvenlik: sayfa kendini kapatamazsa 7 sn sonra biz kapatalım
  clearTimeout(showcaseTimer);
  showcaseTimer = setTimeout(() => OBR.modal.close(SHOWCASE_MODAL).catch(() => {}), 7000);
}

// ---------- Sinema (bölüm sonu videosu) ----------

let cinema: CinemaState | null = null;
/** Bu istemcide bitmiş / atlanmış videolar: yeniden açılmaz */
const doneNonces = new Set<string>();
let lastAlive = 0;
let openedAt = 0;
let knownDuration: number | undefined;
const bc = new BroadcastChannel(CINEMA_BC);

bc.onmessage = (e: MessageEvent<CinemaMsg>) => {
  const m = e.data;
  if (!m || !cinema || m.nonce !== cinema.nonce) return;
  if (m.type === "alive") {
    lastAlive = Date.now();
    if (m.duration) knownDuration = m.duration;
  } else {
    doneNonces.add(m.nonce);
  }
};

async function openCinema(c: CinemaState) {
  // Showcase/HUD açıksa kapat, video her şeyin üstünde olsun
  await OBR.modal.close(SHOWCASE_MODAL).catch(() => {});
  await closeHud();
  await OBR.modal.open({
    id: CINEMA_MODAL,
    url: `/cinema.html#${encodeURIComponent(JSON.stringify(c))}`,
    fullScreen: true,
    hideBackdrop: false,
    hidePaper: true,
  });
  openedAt = Date.now();
  lastAlive = Date.now();
}

async function applyCinema(next: CinemaState | null) {
  const prev = cinema;
  cinema = next;
  if (!next) {
    if (prev) await OBR.modal.close(CINEMA_MODAL).catch(() => {});
    return;
  }
  if (prev?.nonce === next.nonce || doneNonces.has(next.nonce)) return;
  knownDuration = undefined;
  await openCinema(next);
}

// Zorunlu modda biri pencereyi kapatırsa (Esc vb.) kaldığı yerden yeniden aç
setInterval(() => {
  const c = cinema;
  if (!c || !c.force || doneNonces.has(c.nonce)) return;
  if (knownDuration && Date.now() > c.startAt + knownDuration * 1000 + 2000) return;
  if (Date.now() - openedAt > 6000 && Date.now() - lastAlive > 4000) openCinema(c).catch(console.error);
}, 2000);

OBR.onReady(async () => {
  createContextMenus();
  setupChannels();
  const room0 = await OBR.room.getMetadata();
  applyCinema(readCinema(room0)).catch(console.error);
  onRoomMeta(room0);
  OBR.room.onMetadataChange((meta) => {
    applyCinema(readCinema(meta)).catch(console.error);
    onRoomMeta(meta);
  });
  OBR.broadcast.onMessage(SHOWCASE_CHANNEL, (event) => {
    const d = event.data as ShowcaseData;
    if (d && typeof d === "object" && typeof d.skill === "string") showShowcase(d).catch(console.error);
  });
  role = await OBR.player.getRole();
  setExtrasRole(role);
  myId = await OBR.player.getId();
  sizeMul = readSize(await OBR.room.getMetadata());
  OBR.room.onMetadataChange((meta) => {
    const next = readSize(meta);
    if (next !== sizeMul) {
      sizeMul = next;
      fullSync();
    }
  });

  OBR.player.onChange((player) => {
    if (player.role !== role) {
      role = player.role;
      setExtrasRole(role);
      fullSync();
    }
  });

  let unsubs: (() => void)[] = [];
  const start = () => {
    stop(); // iki kez abone olmayı önle
    rendered.clear();
    fullSync();
    OBR.scene.items.getItems().then(watchDeaths).catch(() => {});
    unsubs.push(OBR.scene.items.onChange((items) => {
      watchDeaths(items);
      schedule(() => sync(items));
    }));
    refreshRing();
    unsubs.push(OBR.scene.grid.onChange(() => fullSync()));
  };
  const stop = () => {
    unsubs.forEach((u) => u());
    unsubs = [];
    rendered.clear();
  };

  OBR.scene.onReadyChange((ready) => (ready ? start() : stop()));
  if (await OBR.scene.isReady()) start();
});
