// Galeri: ikonlar / karakterler / sesler / müzikler
import OBR from "@owlbear-rodeo/sdk";
import { SkillIcon } from "../shared";
import { pickerHtml, startMusic } from "../music";
import { S, esc, notify, updateAgents } from "./state";
import { UploadKind, UploadResult, startUpload } from "./media";

type Folder = "ikonlar" | "karakterler" | "sesler" | "muzikler" | "bannerlar";
const KIND: Record<Folder, UploadKind> = { ikonlar: "icon", karakterler: "art", sesler: "sound", muzikler: "music", bannerlar: "banner" };
interface GalleryTarget {
  folder: Folder;
  tokenId: string;
  skillId?: string;
}

const modal = () => document.getElementById("modal")!;
let gallery: GalleryTarget | null = null;
let preview: HTMLAudioElement | null = null;
let synthPreview: { stop(): void } | null = null;

const MIME: Record<string, string> = {
  png: "image/png", webp: "image/webp", svg: "image/svg+xml",
  jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif",
};

const FOLDER_INFO: Record<Folder, { title: string; empty: string; owlbear: boolean }> = {
  ikonlar: { title: "İkon seç", empty: "Eklentinin <b>ikonlar</b> klasörü boş.", owlbear: true },
  karakterler: { title: "Karakter görseli seç", empty: "Eklentinin <b>karakterler</b> klasörü boş.", owlbear: true },
  sesler: { title: "Ses seç", empty: "Eklentinin <b>sesler</b> klasörü boş.<br>Klasöre MP3/OGG/WAV koyup eklentiyi yeniden yükle.", owlbear: false },
  muzikler: { title: "Müzik seç (ulti arka planı)", empty: "", owlbear: false },
  bannerlar: { title: "Banner seç (ulti gösterisi)", empty: "Eklentinin <b>bannerlar</b> klasörü boş.", owlbear: true },
};

async function loadList(folder: Folder): Promise<string[]> {
  try {
    const res = await fetch(`/${folder}/liste.json?t=${Date.now()}`);
    if (!res.ok) return [];
    const list = await res.json();
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function imageSize(url: string): Promise<{ width: number; height: number }> {
  return new Promise((ok) => {
    const img = new window.Image();
    img.onload = () => ok({ width: img.naturalWidth || 256, height: img.naturalHeight || 256 });
    img.onerror = () => ok({ width: 256, height: 256 });
    img.src = url;
  });
}

const fileUrl = (folder: Folder, file: string) => new URL(`/${folder}/${encodeURIComponent(file)}`, location.origin).toString();

const head = (title: string) => `<div class="modal-head"><b>${title}</b><span class="spacer"></span>
  <button class="icon" data-gal="close" title="Kapat">✕</button></div>`;

export async function openGallery(folder: Folder, target: { tokenId: string; skillId?: string }) {
  gallery = { folder, ...target };
  const info = FOLDER_INFO[folder];
  const m = modal();
  m.innerHTML = `<div class="modal-box">${head(info.title)}<div class="empty">Yükleniyor…</div></div>`;
  m.hidden = false;

  const files = await loadList(folder);
  if (!gallery || gallery.folder !== folder) return;

  let body: string;
  if (folder === "muzikler") {
    body = pickerHtml(files);
  } else if (!files.length) {
    body = `<div class="empty">${info.empty}</div>`;
  } else if (folder === "sesler") {
    body = `<div class="sound-list">${files
      .map((f) => `<div class="sound-item">
          <button class="icon" data-gal="play" data-file="${esc(f)}" title="Dinle">▶</button>
          <span>${esc(f.replace(/\.[^.]+$/, "").replace(/_/g, " "))}</span>
          <button data-gal="pick" data-file="${esc(f)}">Seç</button>
        </div>`)
      .join("")}</div>`;
  } else {
    body = `<div class="gallery ${folder === "karakterler" ? "tall" : folder === "bannerlar" ? "wide" : ""}">${files
      .map((f) => `<button class="gal-item" data-gal="pick" data-file="${esc(f)}" title="${esc(f)}">
          <img src="/${folder}/${encodeURIComponent(f)}" alt="" loading="lazy">
          <span>${esc(f.replace(/\.[^.]+$/, ""))}</span></button>`)
      .join("")}</div>`;
  }
  m.innerHTML = `<div class="modal-box">${head(info.title)}
    <button class="primary upload-btn" data-gal="upload">📁 Bilgisayardan ${folder === "sesler" ? "ses" : folder === "muzikler" ? "müzik" : "resim"} yükle</button>
    ${body}
    ${info.owlbear ? `<div class="modal-foot">
      <button data-gal="owlbear" title="Owlbear'a yüklediğin resimlerden seç">Owlbear'daki resimlerimden seç…</button>
    </div>` : `<div class="modal-foot">
      <button data-gal="owlbear-media" title="Daha önce bilgisayardan yüklediğin sesler">Daha önce yüklediklerimden seç…</button>
    </div>`}
  </div>`;
}

function stopPreview() {
  preview?.pause();
  preview = null;
  synthPreview?.stop();
  synthPreview = null;
}

export function closeGallery() {
  gallery = null;
  stopPreview();
  const m = modal();
  m.hidden = true;
  m.innerHTML = "";
}

const setSkill = (tokenId: string, skillId: string, patch: Record<string, unknown>) =>
  updateAgents([tokenId], (cur) => (cur ? { ...cur, skills: cur.skills.map((s) => (s.id === skillId ? { ...s, ...patch } : s)) } : cur));

async function applyImage(icon: SkillIcon) {
  if (!gallery) return;
  const { folder, tokenId, skillId } = gallery;
  closeGallery();
  if (folder === "karakterler") await updateAgents([tokenId], (cur) => (cur ? { ...cur, art: icon } : cur));
  else if (folder === "bannerlar") await updateAgents([tokenId], (cur) => (cur ? { ...cur, banner: icon } : cur));
  else if (skillId) await setSkill(tokenId, skillId, { icon });
}

/** Galerideki tıklamalar. true: ele alındı */
export async function galleryClick(btn: HTMLElement): Promise<boolean> {
  const act = btn.dataset.gal;
  if (!act || !gallery) return false;
  const { folder, tokenId, skillId } = gallery;
  switch (act) {
    case "close":
      closeGallery();
      return true;
    case "play": {
      stopPreview();
      if (btn.dataset.synth) {
        synthPreview = startMusic(`synth:${btn.dataset.synth}`, S.prefs.volume || 0.8, 3500);
        return true;
      }
      preview = new Audio(fileUrl(folder, btn.dataset.file!));
      preview.volume = S.prefs.volume || 0.8;
      preview.play().catch(() => notify("Ses çalınamadı.", "WARNING"));
      return true;
    }
    case "pick": {
      if (folder === "muzikler") {
        const spec = btn.dataset.synth ? `synth:${btn.dataset.synth}` : fileUrl(folder, btn.dataset.file!);
        closeGallery();
        if (skillId) await setSkill(tokenId, skillId, { music: spec });
        return true;
      }
      const file = btn.dataset.file!;
      const url = fileUrl(folder, file);
      if (folder === "sesler") {
        closeGallery();
        if (skillId) await setSkill(tokenId, skillId, { sound: url });
        return true;
      }
      const ext = file.split(".").pop()!.toLowerCase();
      const size = await imageSize(url);
      await applyImage({ url, ...size, mime: MIME[ext] ?? "image/png" });
      return true;
    }
    case "upload": {
      const target = { ...gallery };
      closeGallery();
      await startUpload(KIND[folder], async (r: UploadResult) => {
        if (folder === "sesler" || folder === "muzikler") {
          if (target.skillId) await setSkill(target.tokenId, target.skillId, { [folder === "sesler" ? "sound" : "music"]: r.url });
          return;
        }
        gallery = target;
        await applyImage({ url: r.url, width: r.width, height: r.height, mime: r.mime });
      });
      return true;
    }
    case "owlbear-media": {
      try {
        const picked = await OBR.assets.downloadImages(false, undefined, "MAP");
        const img = picked[0]?.image;
        if (!img) return true;
        const url = `${img.url}#ad=${encodeURIComponent(picked[0].name)}`;
        closeGallery();
        if (skillId) await setSkill(tokenId, skillId, { [folder === "sesler" ? "sound" : "music"]: url });
      } catch (e) {
        console.error(e);
        notify("Owlbear seçicisi açılamadı.", "ERROR");
      }
      return true;
    }
    case "owlbear": {
      try {
        const picked = await OBR.assets.downloadImages(false);
        const img = picked[0]?.image;
        if (img) await applyImage({ url: img.url, width: img.width, height: img.height, mime: img.mime });
      } catch (e) {
        console.error(e);
        notify("Owlbear resim seçicisi açılamadı.", "ERROR");
      }
      return true;
    }
  }
  return false;
}

export const galleryOpen = () => !!gallery;
