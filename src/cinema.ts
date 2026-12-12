// Tam ekran video ("bölüm sonu" sineması). Herkes aynı anda izler; zorunlu modda atlanamaz.
import OBR from "@owlbear-rodeo/sdk";
import "./cinema.css";
import { CINEMA_BC, CINEMA_KEY, CINEMA_MODAL, CinemaMsg, CinemaState, PREFS_KEY, readPrefs } from "./shared";

const root = document.getElementById("cinema")!;
const bc = new BroadcastChannel(CINEMA_BC);
const send = (m: CinemaMsg) => bc.postMessage(m);

function readState(): CinemaState | null {
  try {
    const d = JSON.parse(decodeURIComponent(location.hash.slice(1)));
    return d && typeof d.url === "string" ? (d as CinemaState) : null;
  } catch {
    return null;
  }
}

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const state = readState();
let isGM = false;
let finished = false;

function volume() {
  try {
    return readPrefs(localStorage.getItem(PREFS_KEY)).volume;
  } catch {
    return 0.8;
  }
}

async function close(kind: "ended" | "skip" | "stop") {
  if (finished || !state) return;
  finished = true;
  send({ type: kind, nonce: state.nonce });
  root.classList.add("out");
  // Video bitti ya da GM durdurdu: oda kaydını GM temizler
  if (isGM && kind !== "skip") {
    try {
      const meta = await OBR.room.getMetadata();
      const cur = meta[CINEMA_KEY] as { nonce?: string } | undefined;
      if (cur?.nonce === state.nonce) await OBR.room.setMetadata({ [CINEMA_KEY]: null });
    } catch {
      /* yok */
    }
  }
  setTimeout(() => OBR.modal.close(CINEMA_MODAL).catch(() => {}), 800);
}

function build(s: CinemaState) {
  root.innerHTML = `
    <video playsinline preload="auto"></video>
    ${s.title ? `<div class="title">${esc(s.title)}</div>` : ""}
    <div class="center" data-el="wait"><div class="spinner"></div><div class="msg">Video yükleniyor…</div></div>
    <div class="center" data-el="unmute" hidden><button class="big" data-el="unmuteBtn">🔊 Sesi açmak için tıkla</button></div>
    <div class="center" data-el="tap" hidden><button class="big" data-el="tapBtn">▶ İzlemek için tıkla</button></div>
    <div class="center" data-el="error" hidden><div class="msg" data-el="errmsg">Video açılamadı.</div></div>
    <div class="btns" data-el="btns" hidden></div>
    <div class="bar" data-el="bar"></div>`;
}

const $ = <T extends HTMLElement>(name: string) => root.querySelector<T>(`[data-el="${name}"]`)!;

function showOnly(name: string | null) {
  for (const n of ["wait", "unmute", "tap", "error"]) $(n).hidden = n !== name;
}

async function start(s: CinemaState) {
  const video = root.querySelector("video")!;
  video.src = s.url;
  video.volume = volume();

  const sync = () => {
    const elapsed = (Date.now() - s.startAt) / 1000;
    if (elapsed > 0.5 && Number.isFinite(video.duration)) {
      if (elapsed >= video.duration - 0.3) return close("ended");
      video.currentTime = elapsed; // geç katılan / sayfayı yenileyen yetişsin
    }
  };

  const tryPlay = async () => {
    try {
      video.muted = false;
      await video.play();
      showOnly(null);
    } catch {
      // Tarayıcı sesli otomatik oynatmayı engelledi: sessiz başlat, tıklayınca sesi aç
      try {
        video.muted = true;
        await video.play();
        showOnly("unmute");
      } catch {
        showOnly("tap");
      }
    }
  };

  video.addEventListener("loadedmetadata", async () => {
    const wait = s.startAt - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    sync();
    if (!finished) tryPlay();
  });
  video.addEventListener("waiting", () => !finished && video.currentTime > 0 && showOnly("wait"));
  video.addEventListener("playing", () => $("wait").hidden = true);
  video.addEventListener("timeupdate", () => {
    if (video.duration) $("bar").style.width = `${(video.currentTime / video.duration) * 100}%`;
  });
  video.addEventListener("ended", () => close("ended"));
  video.addEventListener("error", () => {
    $("errmsg").textContent = "Video açılamadı. Link herkese açık bir MP4/WebM dosyası olmalı.";
    showOnly("error");
    setTimeout(() => close(isGM ? "stop" : "ended"), 4000);
  });

  $("unmuteBtn").addEventListener("click", () => {
    video.muted = false;
    video.volume = volume() || 0.8;
    showOnly(null);
  });
  $("tapBtn").addEventListener("click", () => {
    sync();
    video.muted = false;
    video.play().then(() => showOnly(null)).catch(() => {});
  });

  // Arka plana "buradayım" sinyali: zorunlu modda pencere kapanırsa yeniden açılır
  setInterval(() => !finished && send({ type: "alive", nonce: s.nonce, duration: Number.isFinite(video.duration) ? video.duration : undefined }), 1000);
  send({ type: "alive", nonce: s.nonce });

  // Zorunlu modda Esc ile kapatmayı engelle
  window.addEventListener("keydown", (e) => {
    if (s.force && !isGM) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);
  window.focus();
}

function controls(s: CinemaState) {
  const btns = $("btns");
  if (isGM) {
    btns.innerHTML = `<button data-c="stop" title="Videoyu herkes için durdur">⏹ Herkes için durdur</button>`;
    root.insertAdjacentHTML("beforeend", `<div class="gmtag">GM · ${s.force ? "ZORUNLU İZLEME" : "ATLANABİLİR"}</div>`);
  } else if (!s.force) {
    btns.innerHTML = `<button data-c="skip" title="Sadece senin ekranında kapat">Atla ✕</button>`;
  } else return;
  btns.hidden = false;
  btns.addEventListener("click", (e) => {
    const c = (e.target as HTMLElement).closest<HTMLElement>("[data-c]")?.dataset.c;
    if (c === "stop") close("stop");
    if (c === "skip") close("skip");
  });
}

if (state) {
  build(state);
  start(state);
} else {
  root.innerHTML = `<div class="center"><div class="msg">Video bilgisi yok.</div></div>`;
}

OBR.onReady(async () => {
  if (!state) return void OBR.modal.close(CINEMA_MODAL).catch(() => {});
  isGM = (await OBR.player.getRole()) === "GM";
  controls(state);
  // GM durdurursa (oda kaydı silinirse) kapan
  OBR.room.onMetadataChange((meta) => {
    const cur = meta[CINEMA_KEY] as { nonce?: string } | null | undefined;
    if (!cur || cur.nonce !== state.nonce) close("stop");
  });
});
