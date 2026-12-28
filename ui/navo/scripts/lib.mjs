// Shared by start.mjs and verify.mjs: where things are, and how to run Paperclip's own server with NAVO's build.
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { applyPatches } from "../server/patches.mjs";

export const NAVO = path.resolve(import.meta.dirname, "..");
export const UI = path.resolve(NAVO, "..");
export const ROOT = path.resolve(UI, "..");
export const DIST = path.join(UI, "dist");

export function needNode() {
  const [major, minor] = process.versions.node.split(".").map(Number);
  if (major < 24 || (major === 24 && minor < 11)) throw new Error(`Cần Node 24.11 trở lên, máy đang dùng ${process.versions.node}. Tải ở https://nodejs.org`);
}

/** Runs a command and returns what it printed. `quiet: false` also shows it. */
export function run(command, args, { cwd = ROOT, env, quiet = true } = {}) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd, env: { ...process.env, ...env }, stdio: quiet ? ["ignore", "pipe", "pipe"] : "inherit" });
    let out = "";
    child.stdout?.on("data", (chunk) => { out += chunk; });
    child.stderr?.on("data", (chunk) => { out += chunk; });
    child.on("error", (error) => resolve({ code: 1, out: String(error) }));
    child.on("close", (code) => resolve({ code: code ?? 1, out }));
  });
}

export const typecheck = () => run(process.execPath, [path.join(ROOT, "node_modules/typescript/bin/tsc"), "-p", path.join(NAVO, "tsconfig.json"), "--noEmit"], { cwd: UI });
export const build = () => run(process.execPath, [path.join(UI, "node_modules/vite/bin/vite.js"), "build", "-c", path.join(NAVO, "vite.config.ts")], { cwd: UI });
/** Paperclip's server needs two of its packages compiled first; this is Paperclip's own script. */
export const prepareServer = () => run(process.execPath, [path.join(ROOT, "scripts/ensure-plugin-build-deps.mjs")]);

export function freePort(from = 0) {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once("error", (error) => (from && error.code === "EADDRINUSE" ? resolve(freePort(from + 1)) : reject(error)));
    probe.listen(from, "127.0.0.1", () => { const { port } = probe.address(); probe.close(() => resolve(port)); });
  });
}

/**
 * Agents prove who they are with keys signed by this secret. Paperclip's own
 * setup command makes one; NAVO skips that command, and without a secret no
 * agent can answer a chat or update its task.
 */
function agentSecret(home) {
  const file = path.join(home, "instances/default/.env");
  const text = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
  const known = /^PAPERCLIP_AGENT_JWT_SECRET=["']?([^"'\s]+)/m.exec(text)?.[1];
  if (known) return known;
  const secret = randomBytes(32).toString("hex");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, `${text && !text.endsWith("\n") ? "\n" : ""}PAPERCLIP_AGENT_JWT_SECRET=${secret}\n`, { mode: 0o600 });
  return secret;
}

/**
 * Starts Paperclip's server with NAVO's patches on top (see server/). The files
 * on disk stay Paperclip's own. `home` holds its database and files.
 * With `isolated`, nothing of the person's own Paperclip setup is read.
 * With `accounts`, people sign in; without it the setup decides, and a new one is for one person who never signs in.
 */
export async function startServer({ home, port, isolated = false, accounts = false, logFile }) {
  const env = { ...process.env };
  if (isolated) {
    for (const key of Object.keys(env)) if (key.startsWith("PAPERCLIP_")) delete env[key];
    Object.assign(env, { DATABASE_URL: "", PAPERCLIP_CONFIG: path.join(home, "instances/default/config.json"), PAPERCLIP_TELEMETRY_DISABLED: "1" });
  }
  Object.assign(env, { PAPERCLIP_HOME: home, PORT: String(port), SERVE_UI: "true" });
  if (accounts) Object.assign(env, { PAPERCLIP_DEPLOYMENT_MODE: "authenticated", PAPERCLIP_DEPLOYMENT_EXPOSURE: "private" });
  fs.mkdirSync(home, { recursive: true });
  env.PAPERCLIP_AGENT_JWT_SECRET ||= agentSecret(home);
  applyPatches();
  const log = fs.openSync(logFile, "w");
  const server = path.join(ROOT, "server");
  // The patches load first, so tsx compiles the patched copy like any other file.
  const loaders = [path.join(NAVO, "server/hooks.mjs"), path.join(server, "node_modules/tsx/dist/loader.mjs")];
  const child = spawn(process.execPath, [...loaders.flatMap((file) => ["--import", pathToFileURL(file).href]), "src/index.ts"], { cwd: server, env, stdio: ["ignore", log, log], detached: true });
  fs.closeSync(log);
  let ended = false;
  const exit = new Promise((resolve) => child.on("exit", () => { ended = true; resolve(); }));
  const stop = async () => {
    if (ended) return;
    child.kill("SIGTERM");
    const slow = setTimeout(() => { try { process.kill(-child.pid, "SIGKILL"); } catch { /* already gone */ } }, 15_000);
    await exit;
    clearTimeout(slow);
  };
  const url = `http://127.0.0.1:${port}`;
  for (let tries = 0; tries < 360 && !ended; tries += 1) {
    if (await fetch(`${url}/api/health`).then((answer) => answer.ok, () => false)) return { url, stop, exit };
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  await stop();
  throw new Error(`Server không khởi động được. Nhật ký: ${logFile}\n${fs.readFileSync(logFile, "utf8").slice(-1500)}`);
}

export function api(url, cookie) {
  return async (method, route, body) => {
    const answer = await fetch(`${url}/api${route}`, {
      method, headers: { "content-type": "application/json", origin: url, ...(cookie && { cookie }) }, body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await answer.text();
    if (!answer.ok) throw new Error(`${method} ${route}: ${answer.status} ${text.slice(0, 300)}`);
    return text ? JSON.parse(text) : null;
  };
}

/** Removes a temporary server folder. Paperclip marks some of its files read-only, so unlock them first. */
export function removeHome(home) {
  const unlock = (dir) => {
    fs.chmodSync(dir, 0o700);
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) if (entry.isDirectory()) unlock(path.join(dir, entry.name));
  };
  unlock(home);
  fs.rmSync(home, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
}
