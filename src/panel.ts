// Panel girişi: üst menüdeki eklenti düğmesinin açtığı panel ("panel" modu)
// ve token'a sağ tıklayınca açılan küçük kutu ("token" modu).
import OBR from "@owlbear-rodeo/sdk";
import "./panel.css";
import { EDIT_REQUEST_KEY, readSize } from "./shared";
import { loadCatalog } from "./catalog";
import { isToken } from "./tokens";
import { GMTab, PlayerTab, S, applyRoomMeta, isGM, savePrefs, setRedraw } from "./panel/state";
import { phaseBadge, tabsHtml } from "./panel/ui";
import { swapSet, cycle, ultDelta } from "./panel/actions";
import { changeAgents, clickAgents, renderAgents, renderTokenBox } from "./panel/view-agents";
import { changeShop, clickShop, renderShop } from "./panel/view-shop";
import { clickPlayer, renderMe, renderTeam } from "./panel/view-player";
import { changeGM, clickGM, renderLog, renderRound, renderTable, renderTemplates } from "./panel/view-gm";
import { galleryClick, galleryOpen, closeGallery } from "./panel/gallery";
import { closeHealth, healthChange, healthClick, healthOpen, renderHealth } from "./panel/health-modal";
import { readLog } from "./panel/log";
import { closeCombat, combatChange, combatClick, combatOpen, renderCombat } from "./panel/combat-modal";
import { readSpike } from "./shared";
import { changeCinema, cinemaInput, clickCinema, renderCinema } from "./panel/view-cinema";

const app = document.getElementById("app")!;
const modal = document.getElementById("modal")!;
let pendingRender = false;

const GM_TABS: [GMTab, string][] = [
  ["agents", "Ajanlar"],
  ["shop", "Mağaza"],
  ["table", "Tablo"],
  ["round", "Tur"],
  ["log", "Günlük"],
  ["templates", "Şablon"],
  ["cinema", "🎬 Sinema"],
];
const PLAYER_TABS: [PlayerTab, string][] = [
  ["me", "Ajanım"],
  ["shop", "Mağaza"],
  ["team", "Takım"],
];

function body(): string {
  if (isGM()) {
    switch (S.gmTab) {
      case "shop": return renderShop();
      case "table": return renderTable();
      case "round": return renderRound();
      case "log": return renderLog();
      case "templates": return renderTemplates();
      case "cinema": return renderCinema(render);
      default: return renderAgents();
    }
  }
  switch (S.playerTab) {
    case "shop": return renderShop();
    case "team": return renderTeam();
    default: return renderMe();
  }
}

function render() {
  const ae = document.activeElement;
  if (ae && (app.contains(ae) || modal.contains(ae)) && (ae.tagName === "INPUT" || ae.tagName === "SELECT" || ae.tagName === "TEXTAREA")) {
    pendingRender = true; // yazarken yeniden çizme
    return;
  }
  pendingRender = false;
  if (healthOpen()) renderHealth();
  if (combatOpen()) renderCombat();
  if (S.mode === "token") {
    app.innerHTML = renderTokenBox();
    return;
  }
  const y = document.scrollingElement?.scrollTop ?? 0;
  const tabs = isGM() ? tabsHtml(GM_TABS, S.gmTab) : tabsHtml(PLAYER_TABS, S.playerTab);
  app.innerHTML = `<header><div class="titlebar"><h1>Ajan Yetenekleri</h1>${phaseBadge()}</div>${tabs}</header>${body()}`;
  if (document.scrollingElement) document.scrollingElement.scrollTop = y;
}
setRedraw(render);

// ---------- Olaylar ----------

async function onClick(ev: MouseEvent) {
  const el = (ev.target as Element).closest<HTMLElement>("[data-act],[data-gal],[data-hm],[data-cb]");
  if (!el || (el as HTMLButtonElement).disabled) return;
  if (el.dataset.cb) {
    await combatClick(el);
    return;
  }
  if (el.dataset.gal) {
    await galleryClick(el);
    return;
  }
  if (el.dataset.hm) {
    await healthClick(el);
    return;
  }
  const act = el.dataset.act!;
  const ds = el.dataset;
  switch (act) {
    case "tab":
      if (isGM()) S.gmTab = ds.tab as GMTab;
      else S.playerTab = ds.tab as PlayerTab;
      render();
      return;
    case "select":
      OBR.player.select([ds.token ?? ""]);
      return;
    case "cycle":
      await cycle(ds.token ?? "", ds.skill ?? "");
      return;
    case "set-swap":
      await swapSet(ds.token ?? "");
      return;
    case "ult+":
    case "ult-":
      await ultDelta(ds.token ?? "", ds.skill ?? "", act === "ult+" ? 1 : -1);
      return;
  }
  const handlers = [
    () => clickCinema(act, ds),
    () => clickShop(act, ds),
    () => clickPlayer(act, ds),
    () => clickGM(act, ds, el),
    () => clickAgents(act, ds, el as HTMLButtonElement),
  ];
  for (const h of handlers) {
    const handled = await h();
    if (handled) return;
  }
  render();
}

document.addEventListener("click", (ev) => {
  if (ev.target === modal) {
    if (galleryOpen()) closeGallery();
    if (healthOpen()) closeHealth();
    if (combatOpen()) closeCombat();
    return;
  }
  onClick(ev).catch((e) => console.error("[Ajan Yetenekleri]", e));
});

document.addEventListener("input", (ev) => {
  const el = ev.target as HTMLInputElement;
  if (el.dataset.cine) {
    cinemaInput(el);
    return;
  }
  if (el.dataset.pref === "volume") {
    S.prefs = { ...S.prefs, volume: parseFloat(el.value) };
    savePrefs();
  } else if (el.dataset.global === "size") {
    const label = el.parentElement?.querySelector(".sizeval");
    if (label) label.textContent = `${Math.round(parseFloat(el.value) * 100)}%`;
  }
});

document.addEventListener("change", (ev) => {
  const el = ev.target as HTMLInputElement | HTMLSelectElement;
  if (el.dataset.pref === "enabled") {
    S.prefs = { ...S.prefs, enabled: (el as HTMLInputElement).checked };
    savePrefs();
    el.blur();
    return;
  }
  if (el.dataset.pref) {
    el.blur();
    return;
  }
  if (el.dataset.hm) {
    healthChange(el);
    return;
  }
  if (el.dataset.cb) {
    combatChange(el);
    return;
  }
  if (el.dataset.cine) {
    changeCinema(el as HTMLInputElement);
    return;
  }
  if (el.dataset.shop) {
    if (!changeShop(el)) {
      el.blur();
      render();
    }
    return;
  }
  if (changeGM(el)) return;
  changeAgents(el);
});

document.addEventListener("focusout", () => {
  setTimeout(() => {
    if (pendingRender) render();
  }, 0);
});

document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  if (galleryOpen()) closeGallery();
  if (healthOpen()) closeHealth();
  if (combatOpen()) closeCombat();
});

// Spike geri sayımı panelde de canlı aksın
setInterval(() => {
  if (S.mode === "panel" && isGM() && S.gmTab === "round" && readSpike(S.roomMeta) && !modal.innerHTML) render();
}, 1000);

// Mağaza görselleri isteğe bağlı: yoksa kutuyu gizle
document.addEventListener(
  "error",
  (e) => {
    const t = e.target as HTMLElement;
    if (t?.dataset?.opt) t.remove();
  },
  true,
);

function handleEditRequest(raw: string | null) {
  if (S.mode !== "panel" || !raw || !isGM()) return;
  const [id] = raw.split("|");
  S.gmTab = "agents";
  S.editing.add(id);
  render();
  document.querySelector(`[data-card="${id}"]`)?.scrollIntoView({ block: "nearest" });
}

function readEditRequest() {
  try {
    const v = localStorage.getItem(EDIT_REQUEST_KEY);
    localStorage.removeItem(EDIT_REQUEST_KEY);
    return v;
  } catch {
    return null;
  }
}

// ---------- Başlat ----------

OBR.onReady(async () => {
  const theme = await OBR.theme.getTheme();
  document.body.dataset.mode = theme.mode;
  OBR.theme.onChange((t) => (document.body.dataset.mode = t.mode));

  S.role = await OBR.player.getRole();
  S.myId = await OBR.player.getId();
  S.myName = await OBR.player.getName();
  S.selection = (await OBR.player.getSelection()) ?? [];
  S.party = await OBR.party.getPlayers();
  OBR.party.onChange((p) => {
    S.party = p;
    render();
  });

  const room = await OBR.room.getMetadata();
  applyRoomMeta(room);
  S.sizeMul = readSize(room);
  OBR.room.onMetadataChange((meta) => {
    applyRoomMeta(meta);
    S.sizeMul = readSize(meta);
    render();
  });

  OBR.player.onChange((p) => {
    const nextSel = p.selection ?? [];
    const changed = p.role !== S.role || nextSel.join() !== S.selection.join() || p.name !== S.myName;
    S.role = p.role;
    S.myName = p.name;
    S.selection = nextSel;
    if (changed && S.mode === "panel") render();
  });

  const load = async () => {
    S.tokens = await OBR.scene.items.getItems(isToken);
    readLog(await OBR.scene.getMetadata());
    render();
  };
  if (await OBR.scene.isReady()) await load();
  else render();
  OBR.scene.onReadyChange((ready) => {
    if (ready) load();
    else {
      S.tokens = [];
      render();
    }
  });
  OBR.scene.items.onChange((items) => {
    S.tokens = items.filter(isToken);
    render();
  });
  OBR.scene.onMetadataChange((meta) => {
    readLog(meta);
    if (isGM() && S.gmTab === "log") render();
  });

  loadCatalog().then((ok) => ok && render());

  handleEditRequest(readEditRequest());
  window.addEventListener("storage", (e) => {
    if (e.key === EDIT_REQUEST_KEY && e.newValue) handleEditRequest(readEditRequest());
  });
});
