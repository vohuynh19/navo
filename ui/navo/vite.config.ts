import path from "node:path";
import { defineConfig, mergeConfig, type ConfigEnv, type UserConfig } from "vite";
import upstream from "../vite.config";
import { navoBrand } from "./plugins/brand";
import { navoShadow } from "./plugins/shadow";
import { navoTranslate } from "./plugins/translate";

const navoDir = import.meta.dirname;
const uiDir = path.resolve(navoDir, "..");
const uiSrcDir = path.join(uiDir, "src");

/** Paperclip's own Vite config plus the NAVO layer; upstream build changes come along for free. */
export default defineConfig(async (env: ConfigEnv) => {
  const base = (typeof upstream === "function" ? await upstream(env) : upstream) as UserConfig;
  return mergeConfig(
    {
      root: uiDir,
      ...(process.env.NAVO_VITE_CACHE ? { cacheDir: process.env.NAVO_VITE_CACHE } : {}),
      plugins: [
        navoShadow({ navoDir, uiSrcDir }),
        navoBrand({ navoDir, uiSrcDir }),
        navoTranslate({ navoDir, uiSrcDir }),
      ],
      resolve: { alias: { "@navo": path.join(navoDir, "src") } },
    } satisfies UserConfig,
    base,
  );
});
