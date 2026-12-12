import { existsSync, readdirSync } from "fs";
import { resolve } from "path";
import { defineConfig, Plugin } from "vite";

const IMG_EXT = /\.(png|webp|svg|jpe?g|gif)$/i;
const SOUND_EXT = /\.(mp3|ogg|wav|m4a|webm)$/i;
const VIDEO_EXT = /\.(mp4|webm|m4v|mov)$/i;
const JSON_EXT = /\.json$/i;
// public/ altındaki klasörler: her birinin içindekiler <klasör>/liste.json olarak listelenir
const FOLDERS: Record<string, RegExp> = { ikonlar: IMG_EXT, karakterler: IMG_EXT, sesler: SOUND_EXT, muzikler: SOUND_EXT, videolar: VIDEO_EXT, bannerlar: IMG_EXT, ajanlar: JSON_EXT };

function listFolder(name: string): string[] {
  const dir = resolve(import.meta.dirname, "public", name);
  return existsSync(dir)
    ? readdirSync(dir).filter((f) => FOLDERS[name].test(f) && f !== "liste.json").sort((a, b) => a.localeCompare(b, "tr"))
    : [];
}

/** ikonlar / karakterler / sesler klasörlerinin dosya listelerini üretir */
function folderLists(): Plugin {
  return {
    name: "klasor-listeleri",
    configureServer(server) {
      // Geliştirme modunda her istekte klasörü yeniden okur: dosya ekle, paneli yenile, çıksın
      for (const name of Object.keys(FOLDERS)) {
        server.middlewares.use(`/${name}/liste.json`, (_req, res) => {
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify(listFolder(name)));
        });
      }
    },
    generateBundle() {
      for (const name of Object.keys(FOLDERS)) {
        this.emitFile({ type: "asset", fileName: `${name}/liste.json`, source: JSON.stringify(listFolder(name), null, 2) });
      }
    },
  };
}

export default defineConfig({
  base: "/",
  plugins: [folderLists()],
  server: {
    // Owlbear'ın localhost'taki eklentiyi okuyabilmesi için
    cors: { origin: "https://www.owlbear.rodeo" },
  },
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, "index.html"),
        background: resolve(import.meta.dirname, "background.html"),
        showcase: resolve(import.meta.dirname, "showcase.html"),
        cinema: resolve(import.meta.dirname, "cinema.html"),
        hud: resolve(import.meta.dirname, "hud.html"),
      },
    },
  },
});
