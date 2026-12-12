// Ulti / yetenek gösterisi: tam ekran, birkaç saniyelik efektli sahne + ses.
import OBR from "@owlbear-rodeo/sdk";
import "./showcase.css";
import { PREFS_KEY, SHOWCASE_MODAL, ShowcaseData, readPrefs } from "./shared";
import { startMusic } from "./music";

const TOTAL_MS = 4200;
const EXIT_AT_MS = 3300;

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function readData(): ShowcaseData | null {
  try {
    const raw = decodeURIComponent(location.hash.slice(1));
    const d = JSON.parse(raw);
    return d && typeof d === "object" ? (d as ShowcaseData) : null;
  } catch {
    return null;
  }
}

function prefs() {
  try {
    return readPrefs(localStorage.getItem(PREFS_KEY));
  } catch {
    return readPrefs(null);
  }
}

function build(d: ShowcaseData) {
  const stage = document.getElementById("stage")!;
  stage.className = d.ult ? "ult" : "ability";
  const label = d.ult ? "ULTİ" : "YETENEK";
  // Ultide karakter görseli öncelikli, normal yetenekte ikon
  const visual = d.ult ? d.art || d.icon : d.icon || d.art;
  const isArt = !!visual && visual === d.art;
  const who = [d.agent, d.token].filter(Boolean).join(" · ");

  // Hız çizgileri: rastgele konum ve gecikmeler
  const lines = Array.from({ length: 14 }, () => {
    const top = 15 + Math.random() * 70;
    const delay = Math.random() * 0.9;
    const dur = 0.35 + Math.random() * 0.4;
    const w = 15 + Math.random() * 35;
    return `<i style="top:${top}%;width:${w}vw;animation-delay:${delay}s;animation-duration:${dur}s"></i>`;
  }).join("");

  const useBanner = d.ult && !!d.banner;
  if (useBanner) stage.classList.add("has-banner");
  const visualHtml = useBanner
    ? `<div class="bannerwrap"><img class="bimg" src="${esc(d.banner!)}" alt=""><img class="bimg ghost" src="${esc(d.banner!)}" alt=""><i class="edge top"></i><i class="edge bottom"></i></div>`
    : visual
    ? `<div class="art ${isArt ? "is-art" : "is-icon"}">
         <img class="ghost g2" src="${esc(visual)}" alt="">
         <img class="ghost g1" src="${esc(visual)}" alt="">
         <img class="main" src="${esc(visual)}" alt="">
       </div>`
    : "";

  stage.innerHTML = `
    <div class="vignette"></div>
    <div class="bar top"></div><div class="bar bottom"></div>
    <div class="bigkey">${esc(d.key || "X")}</div>
    <div class="slash s1"></div><div class="slash s2"></div><div class="slash s3"></div>
    <div class="lines">${lines}</div>
    ${visualHtml}
    <div class="text">
      <div class="chip">${label}</div>
      <div class="title" data-text="${esc(d.skill)}">${esc(d.skill)}</div>
      ${who ? `<div class="who">${esc(who)}</div>` : ""}
    </div>
    <div class="flash"></div>
    <div class="muted" hidden>🔇 Ses tarayıcı tarafından engellendi</div>`;
}

type MusicCtl = { ready: Promise<boolean>; fadeOut(ms?: number): void; stop(): void } | null;
let music: MusicCtl = null;

function showMuted() {
  const m = document.querySelector<HTMLElement>(".muted");
  if (m) m.hidden = false;
}

function playSound(d: ShowcaseData, volume: number) {
  if (volume <= 0) return;
  if (d.sound) {
    const audio = new Audio(d.sound);
    audio.volume = volume;
    audio.play().catch(showMuted);
  }
  if (d.music) {
    // Ses efekti de varsa müzik biraz kısık çalsın
    music = startMusic(d.music, volume * (d.sound ? 0.55 : 0.8), TOTAL_MS) as MusicCtl;
    music?.ready.then((ok) => ok || showMuted());
  }
}

const data = readData();
const p = prefs();

async function close() {
  music?.stop();
  try {
    await OBR.modal.close(SHOWCASE_MODAL);
  } catch {
    /* modal zaten kapalı */
  }
}

/** Ajan adı "Phoenix" ise bannerlar/phoenix.jpg gibi bir dosya varsa ulti onunla açılır */
const norm = (x: string) =>
  x.toLocaleLowerCase("tr").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ı/g, "i").replace(/[^a-z0-9]+/g, "");

async function findBanner(agent: string): Promise<string | undefined> {
  const want = norm(agent);
  if (!want) return undefined;
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 400);
    const res = await fetch("/bannerlar/liste.json", { signal: ctl.signal });
    clearTimeout(t);
    const list: unknown = res.ok ? await res.json() : [];
    const hit = (Array.isArray(list) ? list : []).find((f) => typeof f === "string" && norm(f.replace(/\.[^.]+$/, "")) === want);
    return hit ? new URL(`/bannerlar/${encodeURIComponent(hit)}`, location.origin).toString() : undefined;
  } catch {
    return undefined;
  }
}

if (data) {
  playSound(data, p.volume);
  if (data.ult && !data.banner && data.agent) {
    const b = await findBanner(data.agent);
    if (b) data.banner = b;
  }
  build(data);
  setTimeout(() => {
    document.getElementById("stage")?.classList.add("exit");
    music?.fadeOut(TOTAL_MS - EXIT_AT_MS - 80);
  }, EXIT_AT_MS);
  setTimeout(() => music?.stop(), TOTAL_MS - 30);
  addEventListener("pagehide", () => music?.stop());
}

OBR.onReady(() => {
  setTimeout(close, data ? TOTAL_MS : 0);
});
