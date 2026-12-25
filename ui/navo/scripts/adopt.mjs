// Records which Paperclip version NAVO was last checked against. Run it after reading every file that G2 lists.
//   node ui/navo/scripts/adopt.mjs [commit]     default: where this branch left upstream/master
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { NAVO, UI, run } from "./lib.mjs";

const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => entry.isDirectory() ? walk(path.join(dir, entry.name)) : [path.join(dir, entry.name)]);

/** Every file NAVO replaces, with the hash of Paperclip's version (null when Paperclip no longer has it). */
export function replacedFiles() {
  return Object.fromEntries(walk(path.join(NAVO, "overrides")).map((file) => path.relative(path.join(NAVO, "overrides"), file).split(path.sep).join("/")).sort().map((rel) => {
    const original = path.join(UI, "src", rel);
    return [rel, fs.existsSync(original) ? createHash("sha256").update(fs.readFileSync(original)).digest("hex").slice(0, 16) : null];
  }));
}

if (import.meta.filename === process.argv[1]) {
  const asked = process.argv[2] ? ["rev-parse", "--verify", `${process.argv[2]}^{commit}`] : ["merge-base", "HEAD", "upstream/master"];
  const { code, out } = await run("git", asked);
  if (code) { console.error(out.trim()); process.exit(1); }
  fs.writeFileSync(path.join(NAVO, "upstream.json"), `${JSON.stringify({ commit: out.trim(), replaced: replacedFiles() }, null, 2)}\n`);
  console.log(`Đã ghi bản Paperclip ${out.trim().slice(0, 10)}.`);
}
