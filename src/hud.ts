// HUD: kill feed, spike sayacı ve skor. Tıklamayı engellemez; gösterecek bir şey kalmayınca kendini kapatır.
import OBR from "@owlbear-rodeo/sdk";
import "./hud.css";
import { HUD_BC, HUD_MODAL, HudMsg, KillEvent, PREFS_KEY, SpikeState, readPrefs, readSpike, spikeRemaining } from "./shared";
import { readRound } from "./round";

const root = document.getElementById("hud")!;
const bc = new BroadcastChannel(HUD_BC);
const send = (m: HudMsg) => bc.postMessage(m);

interface FeedItem { ev: KillEvent; at: number }
let feed: FeedItem[] = [];
let spike: SpikeState | null = null;
let score = { n: 0, us: 0, them: 0, on: false };
let idleSince = 0;
let closing = false;
let lastBeep = 0;
let ctx: AudioContext | null = null;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function volume() {
  try {
    return readPrefs(localStorage.getItem(PREFS_KEY)).volume;
  } catch {
    return 0.8;
  }
}

function beep(freq: number, len = 0.07) {
  try {
    ctx ??= new AudioContext();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = freq;
    o.type = "square";
    g.gain.setValueAtTime(0.06 * volume(), ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + len);
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + len);
  } catch {
    /* ses yok */
  }
}

function render() {
  const now = Date.now();
  feed = feed.filter((f) => now - f.at < 7000);
  let html = "";
  const rem = spike ? spikeRemaining(spike, now) : 0;
  const spikeActive = !!spike && !spike.result;
  const showResult = !!spike?.result && now - (spike.resultAt ?? now) < 5000;

  if (spikeActive || showResult || feed.length) {
    if (score.on) {
      html += `<div class="score"><div class="side us">${score.us}</div><div class="mid">TUR<br>${score.n}</div><div class="side them">${score.them}</div></div>`;
    }
  }
  if (spikeActive && spike) {
    const low = rem <= 10;
    const t = rem >= 60 ? `${Math.floor(rem / 60)}:${String(Math.floor(rem % 60)).padStart(2, "0")}` : rem.toFixed(rem < 10 ? 1 : 0);
    html += `<div class="spike ${low ? "low" : ""} ${spike.pausedElapsed !== undefined ? "paused" : ""}">
      <div class="ico">💣</div><div class="time">${t}</div><div class="lbl">${spike.pausedElapsed !== undefined ? "SPIKE · DURAKLATILDI" : "SPIKE KURULDU"}</div></div>`;
    // Bip: son 10 saniyede hızlanır
    const gap = rem > 20 ? 1000 : rem > 10 ? 500 : 250;
    if (spike.pausedElapsed === undefined && now - lastBeep > gap) {
      lastBeep = now;
      beep(rem > 10 ? 880 : 1320);
    }
  }
  if (showResult && spike) {
    html += spike.result === "exploded"
      ? `<div class="flash"></div><div class="banner exploded">💥 SPIKE PATLADI</div>`
      : `<div class="banner defused">✅ SPIKE ETKİSİZLEŞTİRİLDİ</div>`;
  }
  if (feed.length) {
    html += `<div class="feed">${feed.map((f) => {
      const e = f.ev;
      const old = now - f.at > 6500;
      return `<div class="kill ${old ? "out" : ""}">${e.killer ? `<span class="k">${esc(e.killer)}</span>` : ""}
        <span class="w">${esc(e.weapon || (e.killer ? "?" : "☠"))}</span>${e.headshot ? `<span class="hs" title="Kafadan">🎯</span>` : ""}
        <span class="v">${esc(e.victim)}</span>${e.victimAgent ? `<small>${esc(e.victimAgent)}</small>` : ""}</div>`;
    }).join("")}</div>`;
  }
  if (root.innerHTML !== html) root.innerHTML = html;

  const busy = spikeActive || showResult || feed.length > 0;
  if (busy) idleSince = 0;
  else if (!idleSince) idleSince = now;
  else if (now - idleSince > 1200 && !closing) {
    closing = true;
    send({ type: "closed" });
    OBR.modal.close(HUD_MODAL).catch(() => {});
  }
}

bc.onmessage = (e: MessageEvent<HudMsg>) => {
  const m = e.data;
  if (m?.type === "kill") {
    if (feed.some((f) => f.ev.nonce === m.ev.nonce)) return;
    feed.push({ ev: m.ev, at: Date.now() });
    beep(520, 0.12);
    idleSince = 0;
    closing = false;
  }
};

function applyMeta(meta: Record<string, unknown>) {
  spike = readSpike(meta);
  const r = readRound(meta);
  score = { n: r.n, us: r.us, them: r.them, on: r.phase !== "idle" };
}

setInterval(render, 100);
setInterval(() => send({ type: "alive" }), 700);
send({ type: "alive" });

OBR.onReady(async () => {
  applyMeta(await OBR.room.getMetadata());
  OBR.room.onMetadataChange(applyMeta);
});
