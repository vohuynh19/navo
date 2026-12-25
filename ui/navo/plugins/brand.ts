import fs from "node:fs";
import path from "node:path";
import type { Plugin } from "vite";

export const BRAND = { name: "NAVO", slogan: "You approve. Navo moves." };

const TYPES: Record<string, string> = {
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".webmanifest": "application/manifest+json",
};

/** Name, slogan, icons and the NAVO stylesheet, applied without editing ui/. */
export function navoBrand({ navoDir, uiSrcDir }: { navoDir: string; uiSrcDir: string }): Plugin {
  const publicDir = path.join(navoDir, "public");
  const files = fs.existsSync(publicDir) ? fs.readdirSync(publicDir) : [];
  let outDir = "";
  return {
    name: "navo-brand",
    enforce: "pre",
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    transformIndexHtml: {
      order: "pre",
      handler(html) {
        return html
          .replace(/<title>[^<]*<\/title>/, `<title>${BRAND.name}</title>`)
          .replace('<html lang="en" class="dark"', '<html lang="vi" class="dark" data-navo')
          .replace("Control plane for AI-agent companies.", BRAND.slogan)
          .replaceAll('content="Paperclip"', `content="${BRAND.name}"`)
          // NAVO opens in light mode; the account menu still offers dark and system.
          .replace('const fallback = prefersDark ? "dark" : "light";', 'const fallback = "light";')
          .replace(/Paperclip (couldn’t start)/g, `${BRAND.name} không mở được`)
          .replace("Paperclip is taking longer to load", `${BRAND.name} đang tải lâu hơn bình thường`)
          .replaceAll("Part of the app failed to load. Check your connection and reload this page to try again.", "Kiểm tra kết nối rồi tải lại trang.")
          .replace("You can keep waiting, or reload this page to try again.", "Bạn có thể chờ thêm hoặc tải lại trang.")
          .replace("Reload page", "Tải lại");
      },
    },
    transform(code, id) {
      if (id.split("?")[0] !== path.join(uiSrcDir, "main.tsx")) return null;
      return { code: `${code}\nimport ${JSON.stringify(path.join(navoDir, "styles/navo.css"))};\n`, map: null };
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const name = (req.url ?? "").split("?")[0]!.slice(1);
        if (!files.includes(name)) return next();
        res.setHeader("Content-Type", TYPES[path.extname(name)] ?? "application/octet-stream");
        fs.createReadStream(path.join(publicDir, name)).pipe(res);
      });
    },
    closeBundle() {
      if (!fs.existsSync(outDir)) return;
      for (const name of files) fs.copyFileSync(path.join(publicDir, name), path.join(outDir, name));
    },
  };
}
