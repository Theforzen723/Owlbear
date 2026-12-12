// GM "Ajanlar" sekmesi ve token sağ tık kutusu: ajan kartları + düzenleyici
import { AgentData, SIZE_KEY, SIZE_MAX, SIZE_MIN, STATE_LABEL, SkillState, addUltPoints, defaultAgent, newSkill, setState, showcaseEnabled } from "../shared";
import { musicLabel } from "../music";
import { AgentRef, S, agents, canControl, esc, fileName, findAgent, isGM, label, names, notify, setRoomMeta, snapshot, updateAgents } from "./state";
import { bubblesHtml, legend, miniHealth, prefsHtml, ultPips, cr } from "./ui";
import { changeSkill, fireShowcase, refreshAgent } from "./actions";
import { openGallery } from "./gallery";
import { pushLog } from "./log";
import { saveTemplate } from "./templates";
import { makeShowcase } from "../shared";
import { openHealth } from "./health-modal";
import { openCombat } from "./combat-modal";
import { AREA_PRESETS, SkillArea } from "../shared";

export function cardHtml(a: AgentRef, opts: { compact?: boolean } = {}) {
  const t = a.t;
  const d = a.d;
  const sel = S.selection.includes(t.id) ? "sel" : "";
  const hidden = !t.visible ? `<span class="tag" title="Token gizli">gizli</span>` : "";
  const edit = !opts.compact && isGM() && S.editing.has(t.id);
  return `<div class="card ${sel} ${d.health.dead ? "dead" : ""}" data-card="${t.id}">
    <div class="head">
      <button class="name" data-act="select" data-token="${t.id}" title="Haritada seç">${esc(names(a).main)}</button>
      ${names(a).sub ? `<span class="agent">${esc(names(a).sub)}</span>` : ""}${hidden}
      <span class="meta">${cr(d.credits)}</span>
      <span class="spacer"></span>
      ${canControl(a) && !d.health.dead ? `<button class="icon" data-act="combat" data-token="${t.id}" title="Ateş et">⚔</button>` : ""}
      ${isGM() ? `<button class="icon" data-act="health" data-token="${t.id}" title="Can / hasar">❤</button>
      <button class="icon" data-act="refresh" data-token="${t.id}" title="Yetenekleri yenile">↻</button>
      <button class="icon ${edit ? "on" : ""}" data-act="edit" data-token="${t.id}" title="Düzenle">✎</button>` : ""}
    </div>
    <div class="row-hp">${miniHealth(a)}</div>
    <div class="bubbles">${bubblesHtml(a)}</div>
    ${edit ? editorHtml(a) : ""}
  </div>`;
}

function editorHtml(a: AgentRef) {
  const tokenId = a.t.id;
  const d = a.d;
  const rows = d.skills
    .map((s, i) => {
      const states = (Object.keys(STATE_LABEL) as SkillState[])
        .map((st) => `<option value="${st}" ${st === s.state ? "selected" : ""}>${STATE_LABEL[st]}</option>`)
        .join("");
      const ds = `data-token="${tokenId}" data-skill="${s.id}"`;
      const extra = s.ult
        ? `<label class="num" title="Ultinin dolması için gereken puan">Puan<input type="number" min="1" max="99" data-field="maxPoints" ${ds} value="${s.maxPoints}"></label>`
        : `<label class="num" title="Kaç kez kullanılabilir (şarj)">Şarj<input type="number" min="1" max="9" data-field="maxCharges" ${ds} value="${s.maxCharges ?? 1}"></label>
           <label class="num" title="Mağaza fiyatı"><i class="cr"></i><input type="number" min="0" max="9999" step="50" data-field="price" ${ds} value="${s.price ?? 100}"></label>`;
      const iconBtn = s.icon
        ? `<button class="icon thumb" data-act="pick-icon" ${ds} title="İkonu değiştir"><img src="${esc(s.icon.url)}" alt=""></button>
           <button class="icon" data-act="clear-icon" ${ds} title="İkonu kaldır (harfe dön)">⌫</button>`
        : `<button class="icon" data-act="pick-icon" ${ds} title="İkon seç">🖼</button>`;
      return `<div class="erow">
        ${iconBtn}
        <input class="key" maxlength="3" data-field="key" ${ds} value="${esc(s.key)}" title="Baloncukta yazan kısa etiket">
        <input class="sname" data-field="name" ${ds} value="${esc(s.name)}" placeholder="Yetenek adı">
        <button class="icon" data-act="up" ${ds} title="Sola taşı" ${i === 0 ? "disabled" : ""}>←</button>
        <button class="icon danger" data-act="del-skill" ${ds} title="Sil">✕</button>
        <div class="erow2">
          <select data-field="state" ${ds}>${states}</select>
          ${extra}
          <select data-field="set" ${ds} title="Yetenek seti: iki setli ajanlarda sadece aktif setin yetenekleri görünür">
            ${[0, 1, 2, 3].map((n) => `<option value="${n}" ${(s.set ?? 0) === n ? "selected" : ""}>${n ? `Set ${n}` : "Her sette"}</option>`).join("")}
          </select>
          <label class="chk" title="Kullanılınca ajan bir sonraki sete geçer"><input type="checkbox" data-field="swap" ${ds} ${s.swap ? "checked" : ""}>⇄</label>
        </div>
        <div class="erow2 show">
          <label class="chk" title="Aktif olunca herkesin ekranında gösteri çıksın">
            <input type="checkbox" data-field="showcase" ${ds} ${showcaseEnabled(s) ? "checked" : ""}>✨ Gösteri
          </label>
          ${s.sound
            ? `<button class="snd" data-act="pick-sound" ${ds} title="Sesi değiştir">🔊 ${esc(fileName(s.sound))}</button>
               <button class="icon" data-act="clear-sound" ${ds} title="Sesi kaldır">⌫</button>`
            : `<button class="snd" data-act="pick-sound" ${ds} title="Aktif olunca çalacak ses">🔊 Ses seç</button>`}
          <span class="spacer"></span>
          <button class="icon" data-act="test-showcase" ${ds} title="Gösteriyi sadece kendi ekranında dene">▶</button>
        </div>
        ${areaRow(s.area, ds)}
        ${s.ult ? `<div class="erow2 show">
          <span class="lbl">Arka plan müziği</span>
          ${s.music
            ? `<button class="snd" data-act="pick-music" ${ds} title="Müziği değiştir">🎵 ${esc(musicLabel(s.music))}</button>
               <button class="icon" data-act="clear-music" ${ds} title="Müziği kaldır">⌫</button>`
            : `<button class="snd" data-act="pick-music" ${ds} title="Ulti açılırken arkada çalacak müzik">🎵 Müzik seç</button>`}
        </div>` : ""}
      </div>`;
    })
    .join("");
  return `<div class="editor">
    <label class="agent-name">Ajan adı <input data-field="agent" data-token="${tokenId}" value="${esc(d.agent)}" placeholder="ör. Jett"></label>
    <div class="art-row">
      <span class="lbl">Karakter görseli</span>
      ${d.art
        ? `<button class="art-thumb" data-act="pick-art" data-token="${tokenId}" title="Değiştir"><img src="${esc(d.art.url)}" alt=""></button>
           <span class="artname">${esc(fileName(d.art.url))}</span>
           <button class="icon" data-act="clear-art" data-token="${tokenId}" title="Kaldır">⌫</button>`
        : `<button data-act="pick-art" data-token="${tokenId}" title="Gösteride ekranda beliren karakter PNG'si">🖼 Seç</button>
           <span class="artname muted">yok (gösteride ikon görünür)</span>`}
    </div>
    <div class="art-row">
      <span class="lbl">Ulti banner'ı</span>
      ${d.banner
        ? `<button class="art-thumb wide" data-act="pick-banner" data-token="${tokenId}" title="Değiştir"><img src="${esc(d.banner.url)}" alt=""></button>
           <span class="artname">${esc(fileName(d.banner.url))}</span>
           <button class="icon" data-act="clear-banner" data-token="${tokenId}" title="Kaldır">⌫</button>`
        : `<button data-act="pick-banner" data-token="${tokenId}" title="Ulti açılınca ekranı boydan boya kaplayan geniş görsel">🎞 Seç</button>
           <span class="artname muted">yok (ultide karakter görseli çıkar)</span>`}
    </div>
    ${rows}
    <div class="eactions">
      <button data-act="add-skill" data-token="${tokenId}">+ Yetenek</button>
      <button data-act="add-ult" data-token="${tokenId}">+ Ulti</button>
      <button data-act="save-template" data-token="${tokenId}" title="Bu ajanı şablon olarak kaydet">💾 Şablon</button>
      <span class="spacer"></span>
      <button class="danger" data-act="remove-agent" data-token="${tokenId}">Ajanı kaldır</button>
    </div>
  </div>`;
}

function areaRow(area: SkillArea | undefined, ds: string) {
  const preset = area ? AREA_PRESETS.find((p) => p.area.shape === area.shape && p.area.color === area.color)?.id ?? "custom" : "";
  return `<div class="erow2 show area">
    <span class="lbl" title="Yetenek kullanılınca haritaya bırakılan alan">Alan</span>
    <select data-field="area-preset" ${ds}>
      <option value="" ${!area ? "selected" : ""}>Yok</option>
      ${AREA_PRESETS.map((p) => `<option value="${p.id}" ${preset === p.id ? "selected" : ""}>${p.name}</option>`).join("")}
      ${area && preset === "custom" ? `<option value="custom" selected>Özel</option>` : ""}
    </select>
    ${area ? `<label class="num" title="${area.shape === "circle" ? "Yarıçap" : "Uzunluk"} (hücre)">${area.shape === "circle" ? "⌀" : "↔"}<input type="number" min="0.5" max="20" step="0.5" data-field="area-size" ${ds} value="${area.size}"></label>
      <label class="num" title="Kaç sıra turu sürer (0 = tur sonuna kadar)">⏱<input type="number" min="0" max="20" data-field="area-turns" ${ds} value="${area.turns}"></label>
      <input type="color" data-field="area-color" ${ds} value="${area.color}" title="Renk">` : ""}
  </div>`;
}

export function renderAgents(): string {
  const list = agents();
  const selectable = S.selection.filter((id) => {
    const t = S.tokens.find((x) => x.id === id);
    return t && !findAgent(id) && (t.layer === "CHARACTER" || t.layer === "MOUNT");
  });
  return `
    <div class="toolbar">
      <button class="primary" data-act="add-selected" ${selectable.length ? "" : "disabled"}
        title="Seçili token(lar)a varsayılan C/Q/E/X kitini ekle">+ Seçiliye ekle${selectable.length > 1 ? ` (${selectable.length})` : ""}</button>
      <button data-act="refresh-all" title="Bütün ajanların yeteneklerini yenile (ultiler hariç)">↻ Hepsini yenile</button>
      <button data-act="ult-all" title="Herkese +1 ulti puanı">+1 Ulti herkese</button>
    </div>
    <label class="sizectl" title="Haritadaki bütün baloncukların boyutu (token boyutuna ek olarak)">
      Baloncuk boyutu
      <input type="range" min="${SIZE_MIN}" max="${SIZE_MAX}" step="0.1" value="${S.sizeMul}" data-global="size">
      <span class="sizeval">${Math.round(S.sizeMul * 100)}%</span>
    </label>
    ${prefsHtml()}
    ${legend}
    <main>
      ${list.length
        ? list.map((a) => cardHtml(a)).join("")
        : `<div class="empty">Henüz ajan yok.<br>Haritada bir token seç ve <b>+ Seçiliye ekle</b>'ye bas,
           ya da token'a sağ tıklayıp <b>Ajan Yetenekleri</b>'ni aç.</div>`}
    </main>`;
}

/** Sağ tık kutusu */
export function renderTokenBox(): string {
  const a = findAgent(S.selection[0]);
  const t = S.tokens.find((x) => x.id === S.selection[0]);
  if (!t) return `<div class="empty">Token seçili değil.</div>`;
  if (!a) {
    return isGM()
      ? `<div class="token-empty"><div>Bu token'ın yetenekleri yok.</div>
         <button class="primary" data-act="add-agent" data-token="${t.id}">Ajan kiti ekle (C / Q / E / X)</button></div>`
      : `<div class="token-empty"><div>Bu token bir ajan değil.</div></div>`;
  }
  return `${cardHtml(a, { compact: true })}${a.d.skills.some((s) => s.ult) ? ultPips(a.d) : ""}`;
}

// ---------- Etkileşim ----------

export async function clickAgents(act: string, ds: DOMStringMap, btn: HTMLButtonElement): Promise<boolean> {
  const tokenId = ds.token ?? "";
  const skillId = ds.skill ?? "";
  const upd = (fn: (cur: AgentData) => AgentData) => updateAgents([tokenId], (cur) => (cur ? fn(cur) : cur));
  switch (act) {
    case "refresh":
      await refreshAgent(tokenId);
      return true;
    case "health":
      openHealth(tokenId);
      return true;
    case "combat":
      openCombat(tokenId);
      return true;
    case "edit":
      if (S.mode === "token") {
        try {
          localStorage.setItem(`com.cyn.ajan-yetenekleri/edit-request`, `${tokenId}|${Date.now()}`);
        } catch {
          /* yok */
        }
        const { default: OBR } = await import("@owlbear-rodeo/sdk");
        await OBR.action.open();
        return true;
      }
      S.editing.has(tokenId) ? S.editing.delete(tokenId) : S.editing.add(tokenId);
      return false; // yeniden çiz
    case "add-agent":
      await updateAgents([tokenId], (cur) => cur ?? defaultAgent());
      return true;
    case "add-selected": {
      const ids = S.selection.filter((id) => !findAgent(id));
      await updateAgents(ids, (cur) => cur ?? defaultAgent());
      return true;
    }
    case "refresh-all": {
      const ids = agents().map((a) => a.t.id);
      for (const id of ids) await refreshAgent(id);
      return true;
    }
    case "ult-all": {
      const ids = agents().map((a) => a.t.id);
      const snap = snapshot(ids);
      if (await updateAgents(ids, (cur) => (cur ? { ...cur, skills: cur.skills.map((s) => addUltPoints(s, 1)) } : cur)))
        pushLog("Herkese +1 ulti puanı", snap);
      return true;
    }
    case "add-skill":
    case "add-ult":
      await upd((cur) => {
        const skill = newSkill(act === "add-ult");
        const ultIdx = cur.skills.findIndex((s) => s.ult);
        const skills = [...cur.skills];
        if (act === "add-skill" && ultIdx >= 0) skills.splice(ultIdx, 0, skill);
        else skills.push(skill);
        return { ...cur, skills };
      });
      return true;
    case "pick-icon":
      openGallery("ikonlar", { tokenId, skillId });
      return true;
    case "pick-art":
      openGallery("karakterler", { tokenId });
      return true;
    case "pick-banner":
      openGallery("bannerlar", { tokenId });
      return true;
    case "clear-banner":
      await upd(({ banner: _b, ...rest }) => rest);
      return true;
    case "pick-sound":
      openGallery("sesler", { tokenId, skillId });
      return true;
    case "pick-music":
      openGallery("muzikler", { tokenId, skillId });
      return true;
    case "clear-art":
      await upd(({ art: _a, ...rest }) => rest);
      return true;
    case "clear-icon":
    case "clear-sound":
    case "clear-music": {
      const key = act === "clear-icon" ? "icon" : act === "clear-sound" ? "sound" : "music";
      await upd((cur) => ({
        ...cur,
        skills: cur.skills.map((s) => {
          if (s.id !== skillId) return s;
          const copy = { ...s };
          delete (copy as Record<string, unknown>)[key];
          return copy;
        }),
      }));
      return true;
    }
    case "test-showcase": {
      const a = findAgent(tokenId);
      const s = a?.d.skills.find((x) => x.id === skillId);
      if (a && s) fireShowcase(makeShowcase(a.t.name, a.d, s), "LOCAL");
      return true;
    }
    case "del-skill":
      await upd((cur) => ({ ...cur, skills: cur.skills.filter((s) => s.id !== skillId) }));
      return true;
    case "up":
      await upd((cur) => {
        const i = cur.skills.findIndex((s) => s.id === skillId);
        if (i <= 0) return cur;
        const skills = [...cur.skills];
        [skills[i - 1], skills[i]] = [skills[i], skills[i - 1]];
        return { ...cur, skills };
      });
      return true;
    case "save-template": {
      const a = findAgent(tokenId);
      if (!a) return true;
      const tpl = saveTemplate(label(a), a.d);
      notify(`"${tpl.name}" şablonu kaydedildi (Şablon sekmesinde).`, "SUCCESS");
      return true;
    }
    case "remove-agent":
      if (!confirmInline(btn)) return true;
      S.editing.delete(tokenId);
      await updateAgents([tokenId], () => null);
      return true;
  }
  return false;
}

/** İlk tıklamada "Emin misin?" yazar, ikinci tıklamada onaylar (tarayıcı diyaloğu kullanmadan). */
export function confirmInline(btn: HTMLButtonElement, text = "Emin misin? Tekrar bas") {
  if (btn.dataset.armed === "1") return true;
  btn.dataset.armed = "1";
  const old = btn.textContent;
  btn.textContent = text;
  setTimeout(() => {
    btn.dataset.armed = "";
    btn.textContent = old;
  }, 2500);
  return false;
}

export function changeAgents(el: HTMLInputElement | HTMLSelectElement): boolean {
  if (el.dataset.global === "size") {
    S.sizeMul = parseFloat(el.value) || 1;
    setRoomMeta({ [SIZE_KEY]: S.sizeMul });
    el.blur();
    return true;
  }
  const field = el.dataset.field;
  const tokenId = el.dataset.token;
  if (!field || !tokenId) return false;
  const a = findAgent(tokenId);
  if (!a || !canControl(a)) return true;
  const skillId = el.dataset.skill ?? "";
  const value = el.value;

  if (field === "agent") {
    updateAgents([tokenId], (cur) => (cur ? { ...cur, agent: value.trim() } : cur));
    return true;
  }
  if (field === "set" || field === "swap") {
    const chk = (el as HTMLInputElement).checked;
    updateAgents([tokenId], (cur) =>
      cur ? { ...cur, skills: cur.skills.map((s) => {
        if (s.id !== skillId) return s;
        if (field === "swap") {
          const { swap: _w, ...rest } = s;
          return chk ? { ...rest, swap: true } : rest;
        }
        const n = parseInt(value) || 0;
        const { set: _s, ...rest } = s;
        return n ? { ...rest, set: n } : rest;
      }) } : cur,
    );
    el.blur();
    return true;
  }
  if (field === "showcase") {
    updateAgents([tokenId], (cur) =>
      cur ? { ...cur, skills: cur.skills.map((s) => (s.id === skillId ? { ...s, showcase: (el as HTMLInputElement).checked } : s)) } : cur,
    );
    el.blur();
    return true;
  }
  if (field.startsWith("area-")) {
    const v = el.value;
    updateAgents([tokenId], (cur) =>
      cur ? { ...cur, skills: cur.skills.map((s) => {
        if (s.id !== skillId) return s;
        if (field === "area-preset") {
          if (!v) {
            const { area: _a, ...rest } = s;
            return rest;
          }
          const p = AREA_PRESETS.find((x) => x.id === v);
          return p ? { ...s, area: { ...p.area } } : s;
        }
        if (!s.area) return s;
        if (field === "area-size") return { ...s, area: { ...s.area, size: Math.max(0.5, Math.min(20, parseFloat(v) || 1)) } };
        if (field === "area-turns") return { ...s, area: { ...s.area, turns: Math.max(0, Math.min(20, parseInt(v) || 0)) } };
        if (field === "area-color") return { ...s, area: { ...s.area, color: v } };
        return s;
      }) } : cur,
    );
    el.blur();
    return true;
  }
  if (field === "state") {
    el.blur();
    changeSkill(tokenId, skillId, (s) => setState(s, value as SkillState));
    return true;
  }
  updateAgents([tokenId], (cur) =>
    cur
      ? {
          ...cur,
          skills: cur.skills.map((s) => {
            if (s.id !== skillId) return s;
            switch (field) {
              case "key":
                return { ...s, key: value.trim().slice(0, 3) || "?" };
              case "name":
                return { ...s, name: value.trim() };
              case "price":
                return { ...s, price: Math.max(0, Math.min(9999, parseInt(value) || 0)) };
              case "maxPoints": {
                const max = Math.max(1, Math.min(99, parseInt(value) || 7));
                return addUltPoints({ ...s, maxPoints: max, points: Math.min(s.points ?? 0, max) }, 0);
              }
              case "maxCharges": {
                const max = Math.max(1, Math.min(9, parseInt(value) || 1));
                if (max <= 1) {
                  const { charges: _c, maxCharges: _m, ...rest } = s;
                  return rest;
                }
                return { ...s, maxCharges: max, charges: max };
              }
            }
            return s;
          }),
        }
      : cur,
  );
  return true;
}

export { label };
