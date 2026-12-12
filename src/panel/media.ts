// Bilgisayardan dosya ekleme aracı:
//  - Resim (ikon / karakter / banner): seç → eklentide kırp → Owlbear'a yükle → ata
//  - Ses / müzik: seç → baştan/sondan kırp → Owlbear'a yükle (sesli küçük bir video olarak) → ata
//  - Video: seç → Owlbear'a yükle → sinemada oynat
// Owlbear sadece resim ve video saklar; sesler bu yüzden siyah ekranlı kısa bir videoya
// dönüştürülüp yüklenir, çalınırken sadece sesi kullanılır.
import OBR, { ImageAssetType, buildImageUpload } from "@owlbear-rodeo/sdk";
import { S, esc, notify } from "./state";

export type UploadKind = "icon" | "art" | "banner" | "sound" | "music" | "video";

export interface UploadResult {
  url: string;
  width: number;
  height: number;
  mime: string;
  name: string;
}

const modal = () => document.getElementById("modal")!;
let busy = false;
let cleanup: (() => void) | null = null;

export const mediaOpen = () => busy;

export function closeMedia() {
  cleanup?.();
  cleanup = null;
  busy = false;
  const m = modal();
  m.hidden = true;
  m.innerHTML = "";
}

const ACCEPT: Record<UploadKind, string> = {
  icon: "image/*",
  art: "image/*",
  banner: "image/*",
  sound: "audio/*,video/mp4,video/webm",
  music: "audio/*,video/mp4,video/webm",
  video: "video/mp4,video/webm,video/quicktime",
};

const TITLE: Record<UploadKind, string> = {
  icon: "Yeni ikon",
  art: "Yeni karakter görseli",
  banner: "Yeni banner",
  sound: "Yeni ses",
  music: "Yeni müzik",
  video: "Yeni video",
};

/** Dosya seçme penceresini aç (bir tıklamanın içinden çağrılmalı) */
function pickFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept;
    input.style.display = "none";
    document.body.appendChild(input);
    input.addEventListener("change", () => {
      resolve(input.files?.[0] ?? null);
      input.remove();
    });
    input.addEventListener("cancel", () => {
      resolve(null);
      input.remove();
    });
    input.click();
  });
}

const baseName = (f: File) => f.name.replace(/\.[^.]+$/, "").replace(/[_]+/g, " ").trim().slice(0, 60) || "Dosya";

/** Owlbear'a yükle, sonra Owlbear'ın seçicisinden az önce yüklenen dosyayı seçtir */
async function uploadAndPick(blob: Blob, name: string, type: ImageAssetType, status: (t: string) => void): Promise<UploadResult | null> {
  status("Owlbear'a yükleniyor…");
  const upload = buildImageUpload(blob).name(name).build();
  await OBR.assets.uploadImages([upload], type);
  status("Yüklendi. Açılan Owlbear penceresinde az önce yüklediğin dosyayı seç.");
  const picked = await OBR.assets.downloadImages(false, name, type);
  const img = picked[0]?.image;
  if (!img) return null;
  return { url: img.url, width: img.width, height: img.height, mime: img.mime, name };
}

/** Ana giriş: dosya seç, gerekirse düzenle, yükle, sonucu ver */
export async function startUpload(kind: UploadKind, onDone: (r: UploadResult) => Promise<void> | void) {
  const file = await pickFile(ACCEPT[kind]);
  if (!file) return;
  busy = true;
  try {
    if (kind === "icon" || kind === "art" || kind === "banner") await imageFlow(kind, file, onDone);
    else if (kind === "sound" || kind === "music") await audioFlow(kind, file, onDone);
    else await videoFlow(file, onDone);
  } catch (e) {
    console.error(e);
    notify("Dosya işlenemedi ya da yüklenemedi.", "ERROR");
    closeMedia();
  }
}

// ---------- Ortak pencere ----------

function frame(kind: UploadKind, body: string, name: string) {
  const m = modal();
  m.innerHTML = `<div class="modal-box media">
    <div class="modal-head"><b>📁 ${TITLE[kind]}</b><span class="spacer"></span><button class="icon" data-md="close" title="Kapat">✕</button></div>
    <label class="md-name">Ad <input data-md="name" value="${esc(name)}" maxlength="60"></label>
    ${body}
    <div class="md-status" data-md="status"></div>
  </div>`;
  m.hidden = false;
  const status = (t: string) => {
    const el = m.querySelector<HTMLElement>('[data-md="status"]');
    if (el) el.textContent = t;
  };
  const getName = () => (m.querySelector<HTMLInputElement>('[data-md="name"]')?.value.trim() || name).slice(0, 60);
  const on = (sel: string, ev: string, fn: (e: Event) => void) => m.querySelector(sel)?.addEventListener(ev, fn);
  m.querySelector('[data-md="close"]')?.addEventListener("click", closeMedia);
  return { m, status, getName, on };
}

// ---------- Resim kırpma ----------

interface CropPreset {
  vw: number;
  vh: number;
  outW: number;
  outH: number;
  circle: boolean;
  type: ImageAssetType;
  format: "image/png" | "image/jpeg" | "image/webp";
  hint: string;
}

const PRESETS: Record<"icon" | "art" | "banner", CropPreset> = {
  icon: { vw: 260, vh: 260, outW: 256, outH: 256, circle: true, type: "ATTACHMENT", format: "image/png", hint: "Kareye kırpılır. Daire maskesi baloncuk içinde güzel durur." },
  art: { vw: 220, vh: 330, outW: 600, outH: 900, circle: false, type: "CHARACTER", format: "image/png", hint: "Dikey kırp. Arka planı şeffaf (PNG) bir karakter en iyi sonucu verir." },
  banner: { vw: 360, vh: 160, outW: 1400, outH: 620, circle: false, type: "PROP", format: "image/jpeg", hint: "Geniş kırp. Sol taraf boş kalırsa ulti adı oraya yazılır." },
};

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((ok, bad) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = bad;
    img.src = url;
  });
}

async function imageFlow(kind: "icon" | "art" | "banner", file: File, onDone: (r: UploadResult) => Promise<void> | void) {
  const p = { ...PRESETS[kind] };
  const img = await loadImage(file);
  const fit = Math.max(p.vw / img.width, p.vh / img.height);
  const st = { scale: fit, min: fit * 0.4, ox: 0, oy: 0, rot: 0, circle: p.circle };

  const body = `
    <div class="crop-wrap" style="width:${p.vw}px;height:${p.vh}px">
      <canvas data-md="canvas" width="${p.vw}" height="${p.vh}"></canvas>
      <div class="crop-mask ${st.circle ? "circle" : ""}" data-md="mask"></div>
    </div>
    <div class="md-row">🔍 <input type="range" data-md="zoom" min="${st.min}" max="${fit * 5}" step="0.001" value="${st.scale}">
      <button class="icon" data-md="rot" title="90° döndür">⟳</button>
      ${kind === "icon" ? `<label class="chk"><input type="checkbox" data-md="circle" ${st.circle ? "checked" : ""}>Daire</label>` : ""}
      <button class="icon" data-md="reset" title="Sığdır">⤢</button></div>
    <p class="hint">${p.hint} Sürükleyerek kaydır, kaydırıcıyla yakınlaştır.</p>
    <button class="primary big" data-md="save">✓ Kırp ve yükle</button>`;
  const { m, status, getName, on } = frame(kind, body, baseName(file));
  const canvas = m.querySelector<HTMLCanvasElement>('[data-md="canvas"]')!;

  const draw = (ctx: CanvasRenderingContext2D, w: number, h: number, k: number, bg: boolean) => {
    ctx.clearRect(0, 0, w, h);
    if (bg) {
      // Önizlemede şeffaflığı göster
      const s = 12;
      for (let y = 0; y < h; y += s) for (let x = 0; x < w; x += s) {
        ctx.fillStyle = (x / s + y / s) % 2 ? "#3a4048" : "#2a2f36";
        ctx.fillRect(x, y, s, s);
      }
    }
    ctx.save();
    ctx.translate(w / 2 + st.ox * k, h / 2 + st.oy * k);
    ctx.rotate((st.rot * Math.PI) / 180);
    ctx.scale(st.scale * k, st.scale * k);
    ctx.drawImage(img, -img.width / 2, -img.height / 2);
    ctx.restore();
  };
  const redraw = () => draw(canvas.getContext("2d")!, p.vw, p.vh, 1, true);
  redraw();

  // Sürükleyerek kaydır
  let drag: { x: number; y: number; ox: number; oy: number } | null = null;
  canvas.addEventListener("pointerdown", (e) => {
    drag = { x: e.clientX, y: e.clientY, ox: st.ox, oy: st.oy };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!drag) return;
    st.ox = drag.ox + (e.clientX - drag.x);
    st.oy = drag.oy + (e.clientY - drag.y);
    redraw();
  });
  canvas.addEventListener("pointerup", () => (drag = null));
  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    st.scale = Math.max(st.min, st.scale * (e.deltaY < 0 ? 1.06 : 0.94));
    const z = m.querySelector<HTMLInputElement>('[data-md="zoom"]');
    if (z) z.value = String(st.scale);
    redraw();
  }, { passive: false });
  on('[data-md="zoom"]', "input", (e) => {
    st.scale = parseFloat((e.target as HTMLInputElement).value);
    redraw();
  });
  on('[data-md="rot"]', "click", () => {
    st.rot = (st.rot + 90) % 360;
    redraw();
  });
  on('[data-md="reset"]', "click", () => {
    st.scale = fit;
    st.ox = st.oy = 0;
    st.rot = 0;
    const z = m.querySelector<HTMLInputElement>('[data-md="zoom"]');
    if (z) z.value = String(fit);
    redraw();
  });
  on('[data-md="circle"]', "change", (e) => {
    st.circle = (e.target as HTMLInputElement).checked;
    m.querySelector('[data-md="mask"]')?.classList.toggle("circle", st.circle);
  });
  on('[data-md="save"]', "click", async (e) => {
    (e.target as HTMLButtonElement).disabled = true;
    const out = document.createElement("canvas");
    out.width = p.outW;
    out.height = p.outH;
    const ctx = out.getContext("2d")!;
    draw(ctx, p.outW, p.outH, p.outW / p.vw, false);
    if (st.circle) {
      ctx.globalCompositeOperation = "destination-in";
      ctx.beginPath();
      ctx.arc(p.outW / 2, p.outH / 2, p.outW / 2, 0, Math.PI * 2);
      ctx.fill();
    }
    const blob = await new Promise<Blob | null>((ok) => out.toBlob(ok, p.format, 0.9));
    if (!blob) return;
    try {
      const r = await uploadAndPick(blob, getName(), p.type, status);
      if (!r) {
        status("Seçim yapılmadı. Owlbear'daki resimlerinden daha sonra da seçebilirsin.");
        (e.target as HTMLButtonElement).disabled = false;
        return;
      }
      await onDone({ ...r, mime: r.mime || p.format });
      notify("Eklendi ✓", "SUCCESS");
      closeMedia();
    } catch (err) {
      console.error(err);
      status("Owlbear'a yüklenemedi. Depolama alanın dolmuş olabilir.");
      (e.target as HTMLButtonElement).disabled = false;
    }
  });
}

// ---------- Ses / müzik kırpma ----------

async function audioFlow(kind: "sound" | "music", file: File, onDone: (r: UploadResult) => Promise<void> | void) {
  const maxLen = kind === "sound" ? 8 : 25;
  const ctx = new AudioContext();
  const buf = await ctx.decodeAudioData(await file.arrayBuffer());
  const dur = buf.duration;
  const st = { start: 0, len: Math.min(maxLen, dur), fade: kind === "music" };
  let preview: AudioBufferSourceNode | null = null;
  cleanup = () => {
    try {
      preview?.stop();
    } catch {
      /* yok */
    }
    ctx.close().catch(() => {});
  };

  const body = `
    <canvas class="wave" data-md="wave" width="380" height="70"></canvas>
    <div class="md-row">Başlangıç <input type="range" data-md="start" min="0" max="${Math.max(0, dur - 0.2).toFixed(2)}" step="0.05" value="0"><b data-md="startv">0.0 sn</b></div>
    <div class="md-row">Uzunluk <input type="range" data-md="len" min="0.3" max="${Math.min(maxLen, dur).toFixed(2)}" step="0.05" value="${st.len.toFixed(2)}"><b data-md="lenv">${st.len.toFixed(1)} sn</b></div>
    <div class="md-row"><button data-md="play">▶ Dinle</button>
      <label class="chk"><input type="checkbox" data-md="fade" ${st.fade ? "checked" : ""}>Sonda yavaşça kısılsın</label>
      <span class="hint">Toplam ${dur.toFixed(1)} sn · en fazla ${maxLen} sn kullanılır</span></div>
    <div class="md-prog" data-md="prog" hidden><b></b></div>
    <button class="primary big" data-md="save">✓ Kırp ve yükle</button>`;
  const { m, status, getName, on } = frame(kind, body, baseName(file));

  // Dalga şekli
  const wave = m.querySelector<HTMLCanvasElement>('[data-md="wave"]')!;
  const drawWave = () => {
    const c = wave.getContext("2d")!;
    const w = wave.width;
    const h = wave.height;
    const data = buf.getChannelData(0);
    c.clearRect(0, 0, w, h);
    c.fillStyle = "#0f1923";
    c.fillRect(0, 0, w, h);
    const x0 = (st.start / dur) * w;
    const x1 = ((st.start + st.len) / dur) * w;
    c.fillStyle = "#ff465533";
    c.fillRect(x0, 0, x1 - x0, h);
    const step = Math.ceil(data.length / w);
    for (let x = 0; x < w; x++) {
      let peak = 0;
      for (let i = x * step; i < (x + 1) * step && i < data.length; i += 8) peak = Math.max(peak, Math.abs(data[i]));
      c.fillStyle = x >= x0 && x <= x1 ? "#ff4655" : "#5b6673";
      c.fillRect(x, h / 2 - peak * h * 0.48, 1, peak * h * 0.96 + 1);
    }
  };
  drawWave();

  const sync = () => {
    st.len = Math.min(st.len, dur - st.start, maxLen);
    const lenEl = m.querySelector<HTMLInputElement>('[data-md="len"]')!;
    lenEl.max = Math.min(maxLen, dur - st.start).toFixed(2);
    lenEl.value = st.len.toFixed(2);
    m.querySelector('[data-md="startv"]')!.textContent = `${st.start.toFixed(1)} sn`;
    m.querySelector('[data-md="lenv"]')!.textContent = `${st.len.toFixed(1)} sn`;
    drawWave();
  };
  on('[data-md="start"]', "input", (e) => {
    st.start = parseFloat((e.target as HTMLInputElement).value);
    sync();
  });
  on('[data-md="len"]', "input", (e) => {
    st.len = parseFloat((e.target as HTMLInputElement).value);
    sync();
  });
  on('[data-md="fade"]', "change", (e) => (st.fade = (e.target as HTMLInputElement).checked));

  const play = (dest: AudioNode) => {
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.value = S.prefs.volume || 0.8;
    if (st.fade) {
      const fadeLen = Math.min(1.5, st.len / 3);
      g.gain.setValueAtTime(g.gain.value, ctx.currentTime + st.len - fadeLen);
      g.gain.linearRampToValueAtTime(0.0001, ctx.currentTime + st.len);
    }
    src.connect(g).connect(dest);
    src.start(0, st.start, st.len);
    return src;
  };
  on('[data-md="play"]', "click", () => {
    try {
      preview?.stop();
    } catch {
      /* yok */
    }
    preview = play(ctx.destination);
  });

  on('[data-md="save"]', "click", async (e) => {
    const btn = e.target as HTMLButtonElement;
    btn.disabled = true;
    try {
      const name = getName();
      status("Ses hazırlanıyor (kırpılan süre kadar sürer)…");
      const blob = await audioToVideo(ctx, play, st.len, name, (t) => {
        const prog = m.querySelector<HTMLElement>('[data-md="prog"]')!;
        prog.hidden = false;
        (prog.firstElementChild as HTMLElement).style.width = `${Math.round(t * 100)}%`;
      });
      const r = await uploadAndPick(blob, name, "MAP", status);
      if (!r) {
        status("Seçim yapılmadı.");
        btn.disabled = false;
        return;
      }
      await onDone({ ...r, url: `${r.url}#ad=${encodeURIComponent(name)}` });
      notify("Eklendi ✓", "SUCCESS");
      closeMedia();
    } catch (err) {
      console.error(err);
      status("Hazırlanamadı ya da Owlbear yüklemeyi kabul etmedi. Dosyayı eklentinin sesler klasörüne koymayı dene.");
      btn.disabled = false;
    }
  });
}

/** Kırpılan sesi, siyah ekranlı küçük bir video dosyasına kaydeder (Owlbear video saklayabiliyor) */
async function audioToVideo(
  ctx: AudioContext,
  play: (dest: AudioNode) => AudioBufferSourceNode,
  len: number,
  label: string,
  progress: (t: number) => void,
): Promise<Blob> {
  const dest = ctx.createMediaStreamDestination();
  const canvas = document.createElement("canvas");
  canvas.width = 320;
  canvas.height = 180;
  const c = canvas.getContext("2d")!;
  const paint = () => {
    c.fillStyle = "#0f1923";
    c.fillRect(0, 0, 320, 180);
    c.fillStyle = "#ff4655";
    c.font = "bold 18px sans-serif";
    c.textAlign = "center";
    c.fillText(`🔊 ${label}`.slice(0, 30), 160, 96);
  };
  paint();
  const video = canvas.captureStream(5);
  const stream = new MediaStream([...video.getVideoTracks(), ...dest.stream.getAudioTracks()]);
  const mime = ["video/mp4;codecs=avc1,mp4a.40.2", "video/mp4", "video/webm;codecs=vp8,opus", "video/webm"].find((t) => MediaRecorder.isTypeSupported(t));
  if (!mime) throw new Error("MediaRecorder yok");
  const rec = new MediaRecorder(stream, { mimeType: mime, audioBitsPerSecond: 128000, videoBitsPerSecond: 60000 });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const done = new Promise<void>((ok) => (rec.onstop = () => ok()));
  rec.start(200);
  const t0 = performance.now();
  play(dest);
  await new Promise<void>((ok) => {
    const tick = setInterval(() => {
      paint(); // captureStream yeni kare istiyor
      const t = (performance.now() - t0) / 1000;
      progress(Math.min(1, t / len));
      if (t >= len + 0.25) {
        clearInterval(tick);
        ok();
      }
    }, 100);
  });
  rec.stop();
  await done;
  stream.getTracks().forEach((t) => t.stop());
  return new Blob(chunks, { type: mime.split(";")[0] });
}

// ---------- Video ----------

async function videoFlow(file: File, onDone: (r: UploadResult) => Promise<void> | void) {
  const mb = file.size / 1024 / 1024;
  const body = `
    <video class="md-video" src="${URL.createObjectURL(file)}" controls preload="metadata"></video>
    <p class="hint">${mb.toFixed(1)} MB. Video Owlbear depolamana yüklenir (ücretsiz planda toplam 200 MB). 720p MP4 önerilir.</p>
    <button class="primary big" data-md="save">✓ Owlbear'a yükle</button>`;
  const { status, getName, on } = frame("video", body, baseName(file));
  on('[data-md="save"]', "click", async (e) => {
    const btn = e.target as HTMLButtonElement;
    btn.disabled = true;
    try {
      const r = await uploadAndPick(file, getName(), "MAP", status);
      if (!r) {
        status("Seçim yapılmadı.");
        btn.disabled = false;
        return;
      }
      await onDone(r);
      closeMedia();
    } catch (err) {
      console.error(err);
      status("Owlbear yüklemeyi kabul etmedi. Video H.264 MP4 olmalı ve depolama alanın yetmeli.");
      btn.disabled = false;
    }
  });
}

/** Owlbear'a daha önce yüklenmiş bir videoyu seç */
export async function pickOwlbearVideo(): Promise<UploadResult | null> {
  const picked = await OBR.assets.downloadImages(false, undefined, "MAP");
  const img = picked[0]?.image;
  if (!img) return null;
  return { url: img.url, width: img.width, height: img.height, mime: img.mime, name: picked[0].name };
}
