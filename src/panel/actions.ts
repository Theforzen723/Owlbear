// Yetenek ve ulti etkileşimleri (birden çok görünüm kullanır)
import OBR, { buildShape } from "@owlbear-rodeo/sdk";
import { AREA_KEY, AreaInfo, readTurn } from "../shared";
import { tokenGeometry } from "../layout";
import { activeSet, nextSet, skillSets } from "../shared";
import { SHOWCASE_CHANNEL, ShowcaseData, Skill, addUltPoints, cycleSkill, makeShowcase, refreshSkill, showcaseEnabled, ultLocked } from "../shared";
import { S, canControl, findAgent, isGM, label, notify, snapshot, updateAgents } from "./state";
import { pushLog } from "./log";

export function fireShowcase(data: ShowcaseData, destination: "ALL" | "LOCAL") {
  OBR.broadcast.sendMessage(SHOWCASE_CHANNEL, data, { destination }).catch((e) => {
    console.error(e);
    notify("Gösteri gönderilemedi.", "ERROR");
  });
}

/** Yeteneği değiştirir; Aktif olduysa gösteri yollar ve günlüğe yazar. */
export async function changeSkill(tokenId: string, skillId: string, fn: (s: Skill) => Skill, viaCycle = false) {
  const a = findAgent(tokenId);
  if (!a) return;
  if (!canControl(a)) {
    notify("Sadece kendi ajanını kontrol edebilirsin.", "WARNING");
    return;
  }
  const before = a.d.skills.find((s) => s.id === skillId);
  if (!before) return;
  const after = fn(before);
  if (viaCycle && ultLocked(before, isGM()) && after.state !== before.state) {
    notify(`Ulti henüz dolu değil (${before.points ?? 0}/${before.maxPoints ?? 7}) — sadece GM zorlayabilir.`, "WARNING");
    return;
  }
  const snap = snapshot([tokenId]);
  const swaps = !!after.swap && before.state === "ready" && after.state !== "ready" && skillSets(a.d).length > 1;
  const ok = await updateAgents([tokenId], (cur) =>
    cur ? { ...cur, skills: cur.skills.map((s) => (s.id === skillId ? fn(s) : s)), ...(swaps ? { set: nextSet(cur) } : {}) } : cur,
  );
  if (!ok) return;
  if (swaps) pushLog(`${label(a)} SET ${nextSet(a.d)}'e geçti (${after.name || after.key})`, snap);
  if (after.state === "active" && before.state !== "active") {
    if (showcaseEnabled(after)) fireShowcase(makeShowcase(a.t.name, a.d, after), "ALL");
    if (after.area) spawnArea(a.t, after).catch((e) => console.error("[Ajan Yetenekleri] alan", e));
    pushLog(`${label(a)} ${after.ult ? "ULTİSİNİ attı" : "yetenek kullandı"}: ${after.name || after.key}`, snap);
  }
}

/** Yetenek alanını token'ın üstüne yerleştir; sürüklenip döndürülebilir, süresi dolunca GM'in eklentisi siler */
export async function spawnArea(token: import("@owlbear-rodeo/sdk").Image, s: Skill) {
  const area = s.area!;
  const dpi = await OBR.scene.grid.getDpi();
  const geo = tokenGeometry(token, dpi);
  const turn = readTurn(S.roomMeta);
  const info: AreaInfo = {
    token: token.id,
    skill: s.id,
    round: S.round.n,
    ...(turn && area.turns > 0 ? { untilCycle: turn.cycle + area.turns } : {}),
  };
  const w = area.shape === "circle" ? area.size * 2 * dpi : area.size * dpi;
  const h = area.shape === "circle" ? w : dpi * 0.35;
  const shape = buildShape()
    .shapeType(area.shape === "circle" ? "CIRCLE" : "RECTANGLE")
    .width(w)
    .height(h)
    // Daire merkezden, dikdörtgen sol üst köşeden konumlanır
    .position(area.shape === "circle" ? geo.center : { x: geo.center.x - w / 2, y: geo.center.y - geo.height / 2 - h - dpi * 0.2 })
    .fillColor(area.color)
    .fillOpacity(area.shape === "circle" ? 0.5 : 0.65)
    .strokeColor(area.color)
    .strokeWidth(dpi * 0.04)
    .strokeOpacity(0.9)
    .layer("DRAWING")
    .name(`${s.name || s.key}`)
    .metadata({ [AREA_KEY]: info })
    .build();
  await OBR.scene.items.addItems([shape]);
}

export const cycle = (tokenId: string, skillId: string) => changeSkill(tokenId, skillId, cycleSkill, true);

export async function ultDelta(tokenId: string, skillId: string, delta: number) {
  if (!isGM()) return;
  await updateAgents([tokenId], (cur) =>
    cur ? { ...cur, skills: cur.skills.map((s) => (s.id === skillId ? addUltPoints(s, delta) : s)) } : cur,
  );
}

export async function refreshAgent(tokenId: string) {
  if (!isGM()) return;
  const a = findAgent(tokenId);
  const snap = snapshot([tokenId]);
  const ok = await updateAgents([tokenId], (cur) => (cur ? { ...cur, skills: cur.skills.map(refreshSkill) } : cur));
  if (ok && a) pushLog(`${label(a)}: yetenekler yenilendi`, snap);
}

export { S };

/** Ajanın aktif yetenek setini elle değiştir (baloncuk sırasındaki SET düğmesi) */
export async function swapSet(tokenId: string) {
  const a = findAgent(tokenId);
  if (!a) return;
  if (!canControl(a)) {
    notify("Sadece kendi ajanını kontrol edebilirsin.", "WARNING");
    return;
  }
  const to = nextSet(a.d);
  if (to === activeSet(a.d)) return;
  const snap = snapshot([tokenId]);
  if (await updateAgents([tokenId], (cur) => (cur ? { ...cur, set: to } : cur))) pushLog(`${label(a)} SET ${to}'e geçti`, snap);
}
