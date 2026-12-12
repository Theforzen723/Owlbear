// Olay günlüğü: sahne metadata'sında, son 60 olay. Son 12 olayın geri alma bilgisi tutulur.
import OBR from "@owlbear-rodeo/sdk";
import { DATA_KEY, LOG_KEY, uid } from "../shared";
import { S, notify, snapshot } from "./state";

export interface LogEntry {
  id: string;
  t: number;
  who: string;
  text: string;
  /** tokenId → değişiklikten önceki ham ajan verisi */
  undo?: Record<string, unknown>;
  undone?: boolean;
}

const MAX = 60;
const MAX_UNDO = 12;

export let logEntries: LogEntry[] = [];

export function readLog(meta: Record<string, unknown>) {
  const raw = meta[LOG_KEY];
  logEntries = Array.isArray(raw)
    ? raw.filter((e): e is LogEntry => !!e && typeof e === "object" && typeof (e as LogEntry).text === "string")
    : [];
}

async function write(next: LogEntry[]) {
  const trimmed = next.slice(0, MAX).map((e, i) => (i < MAX_UNDO ? e : { ...e, undo: undefined }));
  try {
    await OBR.scene.setMetadata({ [LOG_KEY]: trimmed });
  } catch (e) {
    console.warn("[Ajan Yetenekleri] günlük yazılamadı", e);
  }
}

/** Olay ekler. before: değişiklikten ÖNCE alınmış snapshot (geri alma için). */
export async function pushLog(text: string, before?: Record<string, unknown>) {
  let current: LogEntry[] = [];
  try {
    const meta = await OBR.scene.getMetadata();
    readLog(meta);
    current = logEntries;
  } catch {
    current = logEntries;
  }
  const entry: LogEntry = { id: uid(), t: Date.now(), who: S.myName || (S.role === "GM" ? "GM" : "Oyuncu"), text, ...(before ? { undo: before } : {}) };
  await write([entry, ...current]);
}

/** Bir işlemi snapshot alarak çalıştırıp günlüğe yazar */
export async function logged(ids: string[], text: string, run: () => Promise<boolean | void>) {
  const before = snapshot(ids);
  const ok = await run();
  if (ok !== false) await pushLog(text, before);
}

export async function undoEntry(id: string) {
  const e = logEntries.find((x) => x.id === id);
  if (!e || !e.undo || e.undone) return;
  const ids = Object.keys(e.undo).filter((tid) => S.tokens.some((t) => t.id === tid));
  if (!ids.length) {
    notify("Bu olaydaki tokenlar artık sahnede yok.", "WARNING");
    return;
  }
  const back = e.undo;
  try {
    await OBR.scene.items.updateItems(ids, (items) => {
      for (const it of items) {
        const raw = back[it.id];
        if (raw) it.metadata[DATA_KEY] = raw;
        else delete it.metadata[DATA_KEY];
      }
    });
  } catch {
    notify("Geri alınamadı.", "ERROR");
    return;
  }
  const meta = await OBR.scene.getMetadata().catch(() => ({}));
  readLog(meta as Record<string, unknown>);
  const next = logEntries.map((x) => (x.id === id ? { ...x, undone: true, undo: undefined } : x));
  const entry: LogEntry = { id: uid(), t: Date.now(), who: S.myName || "GM", text: `↩ Geri alındı: ${e.text}` };
  await write([entry, ...next]);
}

export async function clearLog() {
  await write([]);
}
