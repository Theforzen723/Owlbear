// Panelin ortak durumu ve yardımcıları.
import OBR, { Image, Player } from "@owlbear-rodeo/sdk";
import { AgentData, DATA_KEY, PlayerPrefs, PREFS_KEY, cleanTokenName, readPrefs } from "../shared";
import { RoundState, readRound } from "../round";
import { getAgent } from "../tokens";

export type GMTab = "agents" | "shop" | "table" | "round" | "log" | "templates" | "cinema";
export type PlayerTab = "me" | "shop" | "team";

export const S = {
  mode: (new URLSearchParams(location.search).get("mode") === "token" ? "token" : "panel") as "panel" | "token",
  tokens: [] as Image[],
  selection: [] as string[],
  role: "PLAYER" as "GM" | "PLAYER",
  myId: "",
  myName: "",
  party: [] as Player[],
  roomMeta: {} as Record<string, unknown>,
  round: readRound({}),
  sizeMul: 1,
  prefs: loadPrefs(),
  gmTab: "agents" as GMTab,
  playerTab: "me" as PlayerTab,
  editing: new Set<string>(),
  /** Ajanım ekranında seçili ajan ve bölge */
  focus: null as string | null,
  focusPart: null as string | null,
  /** Mağazada alıcı */
  buyer: null as string | null,
  /** "Herkese ver" miktarı */
  give: 1000,
};

export const isGM = () => S.role === "GM";

export const esc = (s: string) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export const fileName = (url: string) => {
  try {
    // Bilgisayardan yüklenen dosyalarda ad, adresin sonundaki #ad= kısmında saklanır
    const tag = url.match(/#ad=([^&]+)/);
    if (tag) return decodeURIComponent(tag[1]);
    return decodeURIComponent((url.split("#")[0].split("/").pop() ?? url)).replace(/\.[^.]+$/, "").replace(/_/g, " ").trim();
  } catch {
    return url;
  }
};

export interface AgentRef {
  t: Image;
  d: AgentData;
}

/** Görünür bütün ajanlar (oyuncular gizli tokenları görmez) */
export function agents(): AgentRef[] {
  return S.tokens
    .map((t) => ({ t, d: getAgent(t) }))
    .filter((x): x is AgentRef => !!x.d && (x.t.visible || isGM()))
    .sort((a, b) => (a.t.name || "").localeCompare(b.t.name || "", "tr"));
}

export const findAgent = (id: string | null | undefined): AgentRef | undefined =>
  id ? agents().find((a) => a.t.id === id) : undefined;

export const ownerOf = (a: AgentRef) => a.d.owner ?? a.t.createdUserId;

/** Bu oyuncu bu ajanı yönetebilir mi? (GM her şeyi, oyuncu sadece kendi ajanını) */
export const canControl = (a: AgentRef) => isGM() || ownerOf(a) === S.myId;

export const myAgents = () => agents().filter((a) => ownerOf(a) === S.myId);

/** Can barını görebilir mi? */
export const canSeeHealth = (a: AgentRef) => isGM() || ownerOf(a) === S.myId || !a.d.hideHealth;

export function playerName(id: string | undefined): string {
  if (!id) return "";
  if (id === S.myId) return S.myName;
  return S.party.find((p) => p.id === id)?.name ?? "";
}

/** Tek satırlık ad: "Ayşe (Jett)" — token adı dosya adıysa sadece ajan adı */
export const label = (a: AgentRef) => {
  const tn = cleanTokenName(a.t.name);
  const ag = a.d.agent?.trim();
  if (tn && ag && tn !== ag) return `${tn} (${ag})`;
  return ag || tn || "Ajan";
};

/** Kartlarda kalın yazılan ad ve yanındaki küçük ajan etiketi */
export function names(a: AgentRef): { main: string; sub: string } {
  const tn = cleanTokenName(a.t.name);
  const ag = a.d.agent?.trim() ?? "";
  if (tn && ag && tn !== ag) return { main: tn, sub: ag };
  return { main: ag || tn || "Ajan", sub: "" };
}

/** Ajan olmayan token için güvenli ad */
export const tokenLabel = (t: Image | undefined) => {
  if (!t) return "?";
  const d = getAgent(t);
  return d ? label({ t, d }) : cleanTokenName(t.name) || "Token";
};

function loadPrefs(): PlayerPrefs {
  try {
    return readPrefs(localStorage.getItem(PREFS_KEY));
  } catch {
    return readPrefs(null);
  }
}

export function savePrefs() {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(S.prefs));
  } catch {
    /* depolama yok */
  }
}

export const notify = (msg: string, kind: "DEFAULT" | "ERROR" | "INFO" | "SUCCESS" | "WARNING" = "DEFAULT") =>
  OBR.notification.show(msg, kind).catch(() => {});

/** Ajan verisinin ham kopyası (geri alma için) */
export function snapshot(ids: string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const id of ids) {
    const t = S.tokens.find((x) => x.id === id);
    out[id] = t?.metadata[DATA_KEY] ? JSON.parse(JSON.stringify(t.metadata[DATA_KEY])) : null;
  }
  return out;
}

export async function updateAgents(ids: string[], fn: (cur: AgentData | null, t: Image) => AgentData | null): Promise<boolean> {
  if (ids.length === 0) return false;
  try {
    await OBR.scene.items.updateItems(ids, (items) => {
      for (const it of items) {
        const next = fn(getAgent(it), it as Image);
        if (next === null) delete it.metadata[DATA_KEY];
        else it.metadata[DATA_KEY] = JSON.parse(JSON.stringify(next));
      }
    });
    return true;
  } catch (e) {
    console.error(e);
    notify("Bu token'ı düzenleme iznin yok gibi görünüyor.", "WARNING");
    return false;
  }
}

export function setRoomMeta(patch: Record<string, unknown>) {
  return OBR.room.setMetadata(patch).catch((e) => {
    console.error(e);
    notify("Oda ayarı kaydedilemedi.", "ERROR");
  });
}

export const applyRoomMeta = (meta: Record<string, unknown>) => {
  S.roomMeta = meta;
  S.round = readRound(meta);
};

export type Redraw = () => void;
let redrawFn: Redraw = () => {};
export const setRedraw = (fn: Redraw) => (redrawFn = fn);
export const redraw = () => redrawFn();

export type { RoundState };
