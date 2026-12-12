// Baloncukların haritadaki yerleşimini hesaplar (saf matematik, SDK yok).
import { visibleSkills, AgentData, SkillIcon, bubbleColors, bubbleLabel, showTextOverIcon } from "./shared";
import { PARTS, partColor, statusSummary } from "./health";

export interface TokenGeometry {
  center: { x: number; y: number };
  width: number;
  height: number;
}

/** Owlbear Image item'ından ihtiyacımız olan alanlar */
export interface TokenLike {
  position: { x: number; y: number };
  rotation: number;
  scale: { x: number; y: number };
  image: { width: number; height: number };
  grid: { dpi: number; offset: { x: number; y: number } };
}

export function tokenGeometry(t: TokenLike, sceneDpi: number): TokenGeometry {
  const k = sceneDpi / t.grid.dpi;
  // Görselin merkezi, token'ın pivot noktasına göre
  let x = (t.image.width / 2 - t.grid.offset.x) * k * t.scale.x;
  let y = (t.image.height / 2 - t.grid.offset.y) * k * t.scale.y;
  const r = (t.rotation * Math.PI) / 180;
  const rx = x * Math.cos(r) - y * Math.sin(r);
  const ry = x * Math.sin(r) + y * Math.cos(r);
  x = rx + t.position.x;
  y = ry + t.position.y;
  return {
    center: { x, y },
    width: Math.abs(t.image.width * k * t.scale.x),
    height: Math.abs(t.image.height * k * t.scale.y),
  };
}

export interface CircleDesc {
  kind: "circle";
  id: string;
  cx: number;
  cy: number;
  d: number;
  fill: string;
  fillOpacity: number;
  stroke: string;
  strokeWidth: number;
  strokeOpacity: number;
  z: number;
}

export interface TextDesc {
  kind: "text";
  align?: "LEFT" | "CENTER";
  id: string;
  /** Sol üst köşe */
  x: number;
  y: number;
  w: number;
  h: number;
  text: string;
  fontSize: number;
  color: string;
  opacity: number;
  z: number;
}

export interface ImageDesc {
  kind: "image";
  id: string;
  cx: number;
  cy: number;
  /** Resmin sahnedeki en büyük kenarı */
  size: number;
  icon: SkillIcon;
  z: number;
}

export interface RectDesc {
  kind: "rect";
  id: string;
  /** Sol üst köşe */
  x: number;
  y: number;
  w: number;
  h: number;
  fill: string;
  fillOpacity: number;
  stroke: string;
  strokeWidth: number;
  z: number;
}

export type PartDesc = CircleDesc | TextDesc | ImageDesc | RectDesc;

export interface LayoutOptions {
  /** Token gizliyse (GM görür) soluk çiz */
  dim?: boolean;
  sizeMul?: number;
  /** Can barı çizilsin mi */
  showHealth?: boolean;
}

export const bubblePrefix = (tokenId: string, ns: string) => `${ns}/bubble/${tokenId}/`;

/**
 * Token'ın tepesine, ortalanmış bir sıra halinde baloncukları dizer.
 * Boyutlar grid hücresine göre ölçeklenir, token büyüklüğüne değil —
 * böylece büyük/küçük tokenlarda okunabilirlik aynı kalır.
 */
export function layoutBubbles(
  tokenId: string,
  geo: TokenGeometry,
  data: AgentData,
  sceneDpi: number,
  ns: string,
  opts: LayoutOptions = {},
): PartDesc[] {
  const { dim = false, sizeMul = 1, showHealth = false } = opts;
  const skills = visibleSkills(data);
  if (skills.length === 0 && !showHealth) return [];

  // Baloncuklar token'ın genişliğiyle orantılı: token büyüyünce baloncuklar da büyür.
  // (1 hücrelik, ölçeği 1 olan token'da eski boyutla aynı.)
  const base = geo.width > 0 ? geo.width : sceneDpi;
  const d = base * 0.3 * sizeMul;
  const du = d * 1.3;
  const gap = d * 0.18;
  const sizes = skills.map((s) => (s.ult ? du : d));
  const total = sizes.reduce((a, b) => a + b, 0) + gap * Math.max(0, skills.length - 1);
  const maxSize = skills.length ? Math.max(...sizes) : 0;

  const top = geo.center.y - geo.height / 2;
  const prefix = bubblePrefix(tokenId, ns);
  const dead = !!data.health.dead;
  const o = dim || dead ? 0.45 : 1;
  const parts: PartDesc[] = [];

  // ---- Can barı (Tarkov: 7 bölge) token'ın hemen üstünde ----
  let barTop = top;
  if (showHealth) {
    const bw = Math.max(base * 0.9, total * 0.85);
    const bh = d * 0.26;
    const sg = bh * 0.22;
    const segW = (bw - sg * (PARTS.length - 1)) / PARTS.length;
    const by = top - gap * 0.6 - bh;
    const bx = geo.center.x - bw / 2;
    // Arka plan
    parts.push({
      kind: "rect", id: `${prefix}hp/bg`, x: bx - sg, y: by - sg, w: bw + sg * 2, h: bh + sg * 2,
      fill: "#05080c", fillOpacity: 0.8 * (dim ? 0.5 : 1), stroke: "#05080c", strokeWidth: 0, z: 0,
    });
    PARTS.forEach((p, i) => {
      const st = data.health.parts[p.id];
      const fillW = st.hp <= 0 ? segW : segW * Math.max(0.12, st.hp / st.max);
      const sx = bx + i * (segW + sg);
      // Boş kısım
      parts.push({
        kind: "rect", id: `${prefix}hp/e${i}`, x: sx, y: by, w: segW, h: bh,
        fill: "#2a2f36", fillOpacity: dim ? 0.5 : 1, stroke: "#000000", strokeWidth: 0, z: 1,
      });
      parts.push({
        kind: "rect", id: `${prefix}hp/f${i}`, x: sx, y: by, w: fillW, h: bh,
        fill: dead ? "#111317" : partColor(st), fillOpacity: dim ? 0.5 : 1,
        stroke: st.bleed ? "#ff2a2a" : "#000000", strokeWidth: st.bleed ? bh * 0.18 : 0, z: 2,
      });
    });
    let headY = by - sg;
    // Zırh çizgisi
    if (data.health.armorMax > 0) {
      const ah = bh * 0.38;
      const ay = by - sg - ah - sg * 0.5;
      parts.push({
        kind: "rect", id: `${prefix}hp/abg`, x: bx, y: ay, w: bw, h: ah,
        fill: "#0b1a2a", fillOpacity: 0.85 * (dim ? 0.5 : 1), stroke: "#000000", strokeWidth: 0, z: 1,
      });
      if (data.health.armor > 0) {
        parts.push({
          kind: "rect", id: `${prefix}hp/a`, x: bx, y: ay, w: bw * (data.health.armor / data.health.armorMax), h: ah,
          fill: "#5ab4ff", fillOpacity: dim ? 0.5 : 1, stroke: "#000000", strokeWidth: 0, z: 2,
        });
      }
      headY = ay;
    }
    // Durum işaretleri: kanama / kırık / ölüm
    const sum = statusSummary(data.health);
    const marks = dead ? "☠ ÖLDÜ" : `${sum.bleeding.length ? (sum.heavy ? "🩸🩸" : "🩸") : ""}${sum.fractures.length ? "🦴" : ""}`;
    if (marks) {
      const fs = dead ? bh * 2 : bh * 1.6;
      parts.push({
        kind: "text", id: `${prefix}hp/st`,
        x: dead ? geo.center.x - bw : bx + bw + sg * 2, y: dead ? by - fs * 1.25 : by + bh / 2 - fs * 0.65,
        w: dead ? bw * 2 : fs * 4, h: fs * 1.3,
        text: marks, fontSize: fs, color: dead ? "#ff4655" : "#ffffff", opacity: 1, z: 3,
        align: dead ? "CENTER" : "LEFT",
      });
      if (dead) headY = by - fs * 1.3;
    }
    barTop = headY;
  }

  const rowY = barTop - gap - maxSize / 2;
  let x = geo.center.x - total / 2;

  skills.forEach((s, i) => {
    const size = sizes[i];
    const cx = x + size / 2;
    const cy = rowY;
    x += size + gap;

    const col = bubbleColors(s);
    const base = `${prefix}${i}`;

    if (s.state === "active" || (s.ult && s.state === "ready")) {
      const glow = "glow" in col ? col.glow : col.fill;
      parts.push({
        kind: "circle", id: `${base}/glow`, cx, cy, d: size * 1.38,
        fill: glow, fillOpacity: 0.35 * o, stroke: glow, strokeWidth: 0, strokeOpacity: 0, z: 0,
      });
    }

    parts.push({
      kind: "circle", id: `${base}/bg`, cx, cy, d: size,
      fill: col.fill, fillOpacity: 0.95 * o,
      stroke: col.stroke, strokeWidth: size * 0.08, strokeOpacity: 0.9 * o, z: 1,
    });

    if (s.icon) {
      parts.push({ kind: "image", id: `${base}/img`, cx, cy, size: size * 0.68, icon: s.icon, z: 2 });
      if (s.state === "used") {
        // Resimlerin opaklığı yok; kullanılmış ikonu koyu bir perdeyle soldur
        parts.push({
          kind: "circle", id: `${base}/dim`, cx, cy, d: size * 0.86,
          fill: "#0F1923", fillOpacity: 0.68 * o, stroke: "#0F1923", strokeWidth: 0, strokeOpacity: 0, z: 3,
        });
      }
    }

    if (!s.icon || showTextOverIcon(s)) {
      const label = bubbleLabel(s);
      const fs = label.length >= 3 ? size * 0.3 : label.length === 2 ? size * 0.4 : size * 0.52;
      parts.push({
        kind: "text", id: `${base}/txt`, x: cx - size / 2, y: cy - size / 2, w: size, h: size,
        text: label, fontSize: fs, color: col.text, opacity: o, z: 4,
      });
    }

    if ((s.maxCharges ?? 1) > 1) {
      const bd = size * 0.46;
      const bx = cx + size * 0.38;
      const by = cy - size * 0.38;
      parts.push({
        kind: "circle", id: `${base}/chg`, cx: bx, cy: by, d: bd,
        fill: "#0F1923", fillOpacity: 0.95 * o, stroke: col.stroke, strokeWidth: bd * 0.12, strokeOpacity: o, z: 5,
      });
      parts.push({
        kind: "text", id: `${base}/chgtxt`, x: bx - bd / 2, y: by - bd / 2, w: bd, h: bd,
        text: String(s.charges ?? s.maxCharges), fontSize: bd * 0.62, color: "#FFFFFF", opacity: o, z: 6,
      });
    }
  });

  return parts;
}
