// DM "Sinema" sekmesi: bölüm sonu videosunu herkese tam ekran oynat
import { CINEMA_KEY, ID, readCinema, uid } from "../shared";
import { pickOwlbearVideo, startUpload } from "./media";
import { S, esc, fileName, isGM, notify, redraw, setRoomMeta } from "./state";
import { pushLog } from "./log";

let files: string[] | null = null;
let loading = false;
let url = "";
let title = "";
let force = true;
let previewFile = "";

// Bilgisayardan yüklenen videolar (Owlbear depolamasında) — bu tarayıcıda hatırlanır
interface Uploaded { name: string; url: string; }
const RECENT_KEY = `${ID}/videolar`;
function loadRecent(): Uploaded[] {
  try {
    const r = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(r) ? r.filter((x) => x && typeof x.url === "string" && typeof x.name === "string") : [];
  } catch {
    return [];
  }
}
function addRecent(v: Uploaded) {
  const list = [v, ...loadRecent().filter((x) => x.url !== v.url)].slice(0, 12);
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(list));
  } catch {
    /* depolama yok */
  }
}
function removeRecent(u: string) {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(loadRecent().filter((x) => x.url !== u)));
  } catch {
    /* depolama yok */
  }
}

async function loadFiles() {
  if (loading) return;
  loading = true;
  try {
    const res = await fetch(`/videolar/liste.json?t=${Date.now()}`);
    const list = res.ok ? await res.json() : [];
    files = Array.isArray(list) ? list.filter((x): x is string => typeof x === "string") : [];
  } catch {
    files = [];
  }
  loading = false;
}

const fileUrl = (f: string) => new URL(`/videolar/${encodeURIComponent(f)}`, location.origin).toString();

export function renderCinema(redraw: () => void): string {
  if (files === null) loadFiles().then(redraw);
  const now = readCinema(S.roomMeta);
  const playing = now
    ? `<div class="cine-now"><span class="dot-live"></span><b>Oynuyor:</b> ${esc(now.title || fileName(now.url))}
        <span class="tag">${now.force ? "zorunlu" : "atlanabilir"}</span><span class="spacer"></span>
        <button class="danger" data-act="cine-stop">⏹ Durdur</button></div>`
    : "";
  const list = files === null
    ? `<div class="empty">Yükleniyor…</div>`
    : files.length
      ? files.map((f) => `<div class="cine-row ${previewFile === f ? "on" : ""}">
          <span class="cine-name">🎬 ${esc(fileName(f))}</span>
          <button class="icon" data-act="cine-preview" data-file="${esc(f)}" title="Sadece burada önizle">👁</button>
          <button class="primary" data-act="cine-play" data-file="${esc(f)}" ${now ? "disabled" : ""}>▶ Herkese oynat</button>
        </div>${previewFile === f ? `<video class="cine-prev" src="${esc(fileUrl(f))}" controls preload="metadata"></video>` : ""}`).join("")
      : `<div class="hint">Eklentinin <b>videolar</b> klasörü boş. MP4 dosyalarını <code>public/videolar/</code> içine koyup yeniden build al, ya da aşağıya link yapıştır.</div>`;

  const recent = loadRecent();
  const recentRows = recent.map((v, i) => `<div class="cine-row ${previewFile === v.url ? "on" : ""}">
      <span class="cine-name">📼 ${esc(v.name)}</span>
      <button class="icon" data-act="cine-preview" data-file="${esc(v.url)}" title="Sadece burada önizle">👁</button>
      <button class="icon" data-act="cine-forget" data-i="${i}" title="Listeden kaldır (Owlbear'dan silmez)">✕</button>
      <button class="primary" data-act="cine-play-up" data-i="${i}" ${now ? "disabled" : ""}>▶ Herkese oynat</button>
    </div>${previewFile === v.url ? `<video class="cine-prev" src="${esc(v.url)}" controls preload="metadata"></video>` : ""}`).join("");

  return `${playing}
    <section class="vsec"><div class="vhead">Bilgisayarımdan</div>
      <div class="toolbar">
        <button class="primary" data-act="cine-upload">📁 Bilgisayardan MP4 seç</button>
        <button data-act="cine-owlbear" title="Daha önce Owlbear'a yüklediğin videolar">Owlbear'daki videolarım…</button>
      </div>
      ${recentRows || `<p class="hint">Seçtiğin video Owlbear depolamana yüklenir ve buraya eklenir. Herkes aynı adresten izler.</p>`}
    </section>
    <section class="vsec"><div class="vhead">Eklentideki videolar</div>${list}</section>
    <section class="vsec"><div class="vhead">Linkten oynat</div>
      <input class="cine-in" data-cine="url" placeholder="https://… .mp4 (herkese açık, doğrudan video linki)" value="${esc(url)}">
      <div class="cine-opts">
        <input class="cine-in" data-cine="title" placeholder="Ekranda yazacak başlık (isteğe bağlı) — ör. BÖLÜM 3 SONU" value="${esc(title)}">
        <button class="primary" data-act="cine-play-url" ${now || !url ? "disabled" : ""}>▶ Herkese oynat</button>
      </div>
    </section>
    <label class="chk cine-force"><input type="checkbox" data-cine="force" ${force ? "checked" : ""}>
      🔒 Zorunlu izleme — oyuncular atlayamaz, pencereyi kapatırsa kaldığı yerden yeniden açılır</label>
    <p class="hint">Video herkesin ekranında tam ekran açılır, harita tıklanamaz, bitince kendiliğinden kapanır. Sen ekranın köşesindeki
      <b>⏹ Herkes için durdur</b> ile istediğin an kesebilirsin. Geç katılan ya da sayfayı yenileyen oyuncu videoya kaldığı yerden katılır.
      Tarayıcı sesi engellerse oyuncunun ekranında "🔊 Sesi açmak için tıkla" düğmesi çıkar.<br>
      Büyük dosyalar Netlify'a zor yüklenir: videoyu 720p MP4 (H.264) olarak 50 MB'ın altına sıkıştırman en iyisi.
      Daha büyük videolar için herkese açık doğrudan bir .mp4 linki kullan.</p>`;
}

async function play(videoUrl: string, name: string) {
  if (!isGM()) return;
  const t = title.trim() || "";
  await setRoomMeta({ [CINEMA_KEY]: { url: videoUrl, title: t, startAt: Date.now() + 2500, force, nonce: uid() } });
  pushLog(`🎬 Video oynatıldı: ${t || name}${force ? " (zorunlu)" : ""}`);
  notify("Video herkese gönderildi", "SUCCESS");
}

export async function clickCinema(act: string, ds: DOMStringMap): Promise<boolean> {
  if (!act.startsWith("cine-") || !isGM()) return false;
  switch (act) {
    case "cine-play":
      await play(fileUrl(ds.file ?? ""), fileName(ds.file ?? ""));
      return true;
    case "cine-play-url": {
      const u = url.trim();
      if (!/^https?:\/\//i.test(u)) {
        notify("Geçerli bir http(s) linki gir.", "WARNING");
        return true;
      }
      await play(u, fileName(u));
      return true;
    }
    case "cine-stop":
      await setRoomMeta({ [CINEMA_KEY]: null });
      pushLog("🎬 Video durduruldu");
      return true;
    case "cine-preview":
      previewFile = previewFile === ds.file ? "" : (ds.file ?? "");
      return false;
    case "cine-upload":
      await startUpload("video", (r) => {
        addRecent({ name: r.name, url: r.url });
        notify("Video yüklendi. Hazır olunca ▶ Herkese oynat.", "SUCCESS");
        redraw();
      });
      return true;
    case "cine-owlbear": {
      try {
        const r = await pickOwlbearVideo();
        if (r) addRecent({ name: r.name, url: r.url });
      } catch (e) {
        console.error(e);
        notify("Owlbear seçicisi açılamadı.", "ERROR");
      }
      return false;
    }
    case "cine-play-up": {
      const v = loadRecent()[Number(ds.i)];
      if (v) await play(v.url, v.name);
      return true;
    }
    case "cine-forget": {
      const v = loadRecent()[Number(ds.i)];
      if (v) removeRecent(v.url);
      return false;
    }
  }
  return false;
}

export function changeCinema(el: HTMLInputElement): boolean {
  const k = el.dataset.cine;
  if (!k) return false;
  if (k === "url") url = el.value;
  if (k === "title") title = el.value;
  if (k === "force") force = el.checked;
  return true;
}

export const cinemaInput = (el: HTMLInputElement) => {
  if (el.dataset.cine === "url") {
    url = el.value;
    const btn = document.querySelector<HTMLButtonElement>('[data-act="cine-play-url"]');
    if (btn) btn.disabled = !url.trim() || !!readCinema(S.roomMeta);
  }
  if (el.dataset.cine === "title") title = el.value;
};
