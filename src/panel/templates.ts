// Ajan şablonları: GM'in tarayıcısında saklanır, JSON olarak dışa/içe aktarılabilir.
import { AgentData, Skill, TEMPLATES_KEY, sanitizeSkill, uid } from "../shared";

export interface Template {
  id: string;
  name: string;
  saved: number;
  agent: string;
  art?: AgentData["art"];
  banner?: AgentData["banner"];
  skills: Skill[];
  /** Eklentiyle gelen hazır ajan (silinemez) */
  kit?: boolean;
}

export function loadTemplates(): Template[] {
  try {
    const raw = JSON.parse(localStorage.getItem(TEMPLATES_KEY) ?? "[]");
    return Array.isArray(raw) ? raw.map(cleanTemplate).filter((t): t is Template => !!t) : [];
  } catch {
    return [];
  }
}

function saveAll(list: Template[]) {
  try {
    localStorage.setItem(TEMPLATES_KEY, JSON.stringify(list));
  } catch {
    /* depolama yok */
  }
}

function cleanTemplate(raw: unknown): Template | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.name !== "string" || !Array.isArray(r.skills)) return null;
  return {
    id: typeof r.id === "string" ? r.id : uid(),
    name: r.name.slice(0, 60),
    saved: typeof r.saved === "number" ? r.saved : Date.now(),
    agent: typeof r.agent === "string" ? r.agent : "",
    ...(r.art && typeof r.art === "object" ? { art: r.art as AgentData["art"] } : {}),
    ...(r.banner && typeof r.banner === "object" ? { banner: r.banner as AgentData["banner"] } : {}),
    skills: r.skills.filter((s) => s && typeof s === "object").map((s) => resetSkill(sanitizeSkill(s as Record<string, unknown>))),
  };
}

/** Şablondaki yetenekler temiz başlar: hazır, şarjlar dolu, ulti 0 puan */
function resetSkill(s: Skill): Skill {
  const out: Skill = { ...s, id: uid() };
  if (out.ult) {
    out.state = "used";
    out.points = 0;
  } else {
    out.state = "ready";
    if ((out.maxCharges ?? 1) > 1) out.charges = out.maxCharges;
  }
  return out;
}

export function saveTemplate(name: string, d: AgentData): Template {
  const t: Template = {
    id: uid(),
    name: name.trim() || d.agent || "Şablon",
    saved: Date.now(),
    agent: d.agent,
    ...(d.art ? { art: d.art } : {}),
    ...(d.banner ? { banner: d.banner } : {}),
    skills: d.skills.map(resetSkill),
  };
  const list = loadTemplates().filter((x) => x.name !== t.name);
  saveAll([t, ...list]);
  return t;
}

export function deleteTemplate(id: string) {
  saveAll(loadTemplates().filter((t) => t.id !== id));
}

/** Şablonu ajana uygula: kimlik, görsel ve yetenekler değişir; kredi, can, sahip, envanter kalır */
export function applyTemplate(t: Template, d: AgentData): AgentData {
  const { art: _a, banner: _b, set: _s, ...rest } = d;
  return {
    ...rest,
    agent: t.agent,
    ...(t.art ? { art: t.art } : {}),
    ...(t.banner ? { banner: t.banner } : {}),
    skills: t.skills.map(resetSkill),
  };
}

// ---------- Eklentideki hazır ajanlar (public/ajanlar/*.json) ----------

let kits: Template[] | null = null;
let kitsLoading = false;

/** JSON'daki "file": "ikonlar/x.png" yollarını tam adrese çevir */
function resolveFiles(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(resolveFiles);
  if (!v || typeof v !== "object") return v;
  const o: Record<string, unknown> = {};
  for (const [k, val] of Object.entries(v)) o[k] = resolveFiles(val);
  if (typeof o.file === "string" && !o.url) {
    o.url = new URL(`/${o.file.replace(/^\/+/, "").split("/").map(encodeURIComponent).join("/")}`, location.origin).toString();
    delete o.file;
  }
  for (const k of ["sound", "music"]) {
    const s = o[k];
    if (typeof s === "string" && s && !/^(https?:|synth:)/.test(s)) {
      o[k] = new URL(`/${s.replace(/^\/+/, "").split("/").map(encodeURIComponent).join("/")}`, location.origin).toString();
    }
  }
  return o;
}

export function getKits(onLoad: () => void): Template[] | null {
  if (kits === null && !kitsLoading) {
    kitsLoading = true;
    (async () => {
      const out: Template[] = [];
      try {
        const res = await fetch(`/ajanlar/liste.json?t=${Date.now()}`);
        const files: unknown = res.ok ? await res.json() : [];
        for (const f of Array.isArray(files) ? files : []) {
          if (typeof f !== "string") continue;
          try {
            const r = await fetch(`/ajanlar/${encodeURIComponent(f)}?t=${Date.now()}`);
            const t = cleanTemplate(resolveFiles(await r.json()));
            if (t) out.push({ ...t, id: `kit:${f}`, kit: true });
          } catch {
            /* bozuk dosya */
          }
        }
      } catch {
        /* liste yok */
      }
      kits = out;
      kitsLoading = false;
      onLoad();
    })();
  }
  return kits;
}

export const findKit = (id: string) => kits?.find((k) => k.id === id);

export const exportTemplates = () => JSON.stringify(loadTemplates(), null, 2);

export function importTemplates(json: string): number {
  const raw = JSON.parse(json);
  const arr = Array.isArray(raw) ? raw : [raw];
  const incoming = arr.map(cleanTemplate).filter((t): t is Template => !!t);
  if (!incoming.length) return 0;
  const names = new Set(incoming.map((t) => t.name));
  saveAll([...incoming, ...loadTemplates().filter((t) => !names.has(t.name))]);
  return incoming.length;
}
