// Runs NAVO on this machine.
//   node ui/navo/scripts/start.mjs           your own data, kept in ~/.navo
//   node ui/navo/scripts/start.mjs --demo    a sample shop in a temporary folder, removed when you stop
//   node ui/navo/scripts/start.mjs --demo --accounts    the same shop, where an owner and two employees sign in
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DIST, NAVO, ROOT, UI, api, build, freePort, needNode, prepareServer, removeHome, run, startServer } from "./lib.mjs";
import { addDemoData } from "./demo-data.mjs";
import { PEOPLE, addDemoPeople } from "./demo-people.mjs";

const demo = process.argv.includes("--demo");
const accounts = demo && process.argv.includes("--accounts");
const must = async (label, work) => {
  console.log(`${label}…`);
  const { code, out } = await work();
  if (code) { console.error(out.slice(-3000)); process.exit(1); }
};
const newest = (target) => {
  const info = fs.statSync(target, { throwIfNoEntry: false });
  if (!info) return 0;
  return info.isDirectory() ? Math.max(0, ...fs.readdirSync(target).filter((name) => !["node_modules", ".verify", ".server", ".patching", "server", "scripts", "docs"].includes(name)).map((name) => newest(path.join(target, name)))) : info.mtimeMs;
};

try { needNode(); } catch (error) { console.error(error.message); process.exit(1); }

if (!fs.existsSync(path.join(UI, "node_modules/vite"))) {
  const lock = path.join(ROOT, "pnpm-lock.yaml");
  const before = fs.readFileSync(lock);
  const { packageManager } = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
  // Paperclip's lockfile can lag behind its package.json, so install loosely and put the lockfile back.
  await must("Cài gói, lần đầu mất vài phút", () => run("npx", ["--yes", packageManager.split("+")[0], "install", "--no-frozen-lockfile"], { quiet: false }));
  fs.writeFileSync(lock, before);
}
await must("Chuẩn bị server", prepareServer);
const built = fs.statSync(path.join(DIST, "index.html"), { throwIfNoEntry: false })?.mtimeMs ?? 0;
const isNavo = built && fs.readFileSync(path.join(DIST, "index.html"), "utf8").includes("data-navo");
if (!isNavo || newest(NAVO) > built || newest(path.join(UI, "src")) > built) await must("Dựng giao diện", build);

const home = demo ? fs.mkdtempSync(path.join(os.tmpdir(), "navo-demo-")) : process.env.PAPERCLIP_HOME ?? path.join(os.homedir(), ".navo");
fs.mkdirSync(home, { recursive: true });
console.log("Mở server…");
const server = await startServer({ home, port: await freePort(3100), isolated: demo, accounts, logFile: path.join(home, "navo.log") });
let stopping = false;
const stop = async () => {
  if (stopping) return;
  stopping = true;
  await server.stop();
  if (demo) removeHome(home);
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
if (accounts) {
  await addDemoPeople(server.url, addDemoData);
  console.log(`\nĐăng nhập bằng: ${Object.values(PEOPLE).map(({ name, email }) => `${name} (${email})`).join(", ")}\nMật khẩu mẫu nằm trong ui/navo/scripts/demo-people.mjs.`);
} else if (demo) await addDemoData(api(server.url));
console.log(`\nNAVO: ${server.url}\nDữ liệu: ${home}\nBấm Ctrl+C để dừng.`);
await server.exit;
await stop();
