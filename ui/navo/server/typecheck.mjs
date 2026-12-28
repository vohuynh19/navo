// Checks the types of NAVO's server files and the patched copies only. Checking all of Paperclip's server takes minutes.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { COPIES, ROOT, applyPatches } from "./patches.mjs";

const { API } = await import(pathToFileURL(path.join(ROOT, "node_modules/typescript/dist/api/sync/api.js")).href);
const src = path.join(import.meta.dirname, "src");
const files = [...applyPatches().map((file) => path.join(COPIES, file)), ...fs.readdirSync(src).map((name) => path.join(src, name))];
const config = path.join(import.meta.dirname, "tsconfig.json");
// Both folders use the packages Paperclip's server has.
for (const folder of [COPIES, import.meta.dirname]) {
  const link = path.join(folder, "node_modules");
  if (!fs.existsSync(link)) fs.symlinkSync(path.join(ROOT, "server/node_modules"), link, "junction");
}
const api = new API();
try {
  const { program } = api.updateSnapshot({ openProjects: [config] }).getProject(config);
  const problems = files.flatMap((file) => {
    const text = fs.readFileSync(file, "utf8");
    return [...program.getSyntacticDiagnostics(file), ...program.getSemanticDiagnostics(file)].map((problem) => `${path.relative(ROOT, file)}:${text.slice(0, problem.pos).split("\n").length} TS${problem.code} ${problem.text}`);
  });
  if (problems.length) console.error(problems.join("\n"));
  console.log(`${files.length} file, ${problems.length} lỗi`);
  process.exitCode = problems.length ? 1 : 0;
} finally {
  api.close();
}
