// Yerleşim tanımlarını gerçek Owlbear item'larına çevirir.
import { AttachmentBehavior, Image, Item, buildImage, buildShape, buildText } from "@owlbear-rodeo/sdk";
import { AgentData, ID } from "./shared";
import { layoutBubbles, tokenGeometry } from "./layout";

// Baloncuklar token'la birlikte hareket eder ama dönmez, ölçeklenmez,
// kopyalanmaz (her istemci kendi baloncuklarını çizer).
const DISABLE: AttachmentBehavior[] = ["ROTATION", "VISIBLE", "COPY", "SCALE"];
const FONT = "Roboto, sans-serif";

export function buildBubbles(token: Image, data: AgentData, sceneDpi: number, sizeMul = 1, showHealth = false): Item[] {
  const geo = tokenGeometry(token, sceneDpi);
  const parts = layoutBubbles(token.id, geo, data, sceneDpi, ID, { dim: !token.visible, sizeMul, showHealth });
  const baseZ = Date.now();

  return parts.map((p) => {
    if (p.kind === "image") {
      const { url, width, height, mime } = p.icon;
      // dpi: resmin kaç pikseli bir grid hücresine denk gelir → istenen boyuta ölçekle
      const dpi = (Math.max(width, height) * sceneDpi) / p.size;
      return buildImage(
        { url, width, height, mime },
        { dpi, offset: { x: width / 2, y: height / 2 } },
      )
        .id(p.id)
        .position({ x: p.cx, y: p.cy })
        .attachedTo(token.id)
        .layer("ATTACHMENT")
        .zIndex(baseZ + p.z)
        .locked(true)
        .disableHit(true)
        .visible(true)
        .disableAttachmentBehavior(DISABLE)
        .build();
    }
    if (p.kind === "rect") {
      return buildShape()
        .id(p.id)
        .shapeType("RECTANGLE")
        .width(Math.max(0.01, p.w))
        .height(p.h)
        .position({ x: p.x, y: p.y })
        .fillColor(p.fill)
        .fillOpacity(p.fillOpacity)
        .strokeColor(p.stroke)
        .strokeWidth(p.strokeWidth)
        .strokeOpacity(p.strokeWidth ? 1 : 0)
        .attachedTo(token.id)
        .layer("ATTACHMENT")
        .zIndex(baseZ + p.z)
        .locked(true)
        .disableHit(true)
        .visible(true)
        .disableAttachmentBehavior(DISABLE)
        .build();
    }
    if (p.kind === "circle") {
      return buildShape()
        .id(p.id)
        .shapeType("CIRCLE")
        .width(p.d)
        .height(p.d)
        .position({ x: p.cx, y: p.cy })
        .fillColor(p.fill)
        .fillOpacity(p.fillOpacity)
        .strokeColor(p.stroke)
        .strokeWidth(p.strokeWidth)
        .strokeOpacity(p.strokeOpacity)
        .attachedTo(token.id)
        .layer("ATTACHMENT")
        .zIndex(baseZ + p.z)
        .locked(true)
        .disableHit(true)
        .visible(true)
        .disableAttachmentBehavior(DISABLE)
        .build();
    }
    return buildText()
      .id(p.id)
      .textType("PLAIN")
      .plainText(p.text)
      .position({ x: p.x, y: p.y })
      .width(p.w)
      .height(p.h)
      .textAlign(p.align ?? "CENTER")
      .textAlignVertical("MIDDLE")
      .fontSize(p.fontSize)
      .fontWeight(700)
      .fontFamily(FONT)
      .fillColor(p.color)
      .fillOpacity(p.opacity)
      .strokeWidth(0)
      .padding(0)
      .attachedTo(token.id)
      .layer("TEXT")
      .zIndex(baseZ + p.z)
      .locked(true)
      .disableHit(true)
      .visible(true)
      .disableAttachmentBehavior(DISABLE)
      .build();
  });
}
