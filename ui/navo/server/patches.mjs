// NAVO changes a few of Paperclip's server files without touching them on disk.
// Each patch is applied to a copy in ui/navo/.server/, and hooks.mjs hands that copy to Node in place of the original.
//   node ui/navo/server/patches.mjs check          says which patches no longer fit
//   node ui/navo/server/patches.mjs open [file…]   puts patched copies in .patching/ to edit, and adds files without a patch
//   node ui/navo/server/patches.mjs save           writes your edits back into patches/, one patch for each file
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const ROOT = path.resolve(import.meta.dirname, "../../..");
export const COPIES = path.resolve(import.meta.dirname, "../.server");
const EDITING = path.resolve(import.meta.dirname, "../.patching");
const PATCHES = path.join(import.meta.dirname, "patches");

const git = (args, cwd) => spawnSync("git", args, { cwd, encoding: "utf8", env: { ...process.env, GIT_CEILING_DIRECTORIES: path.dirname(cwd), GIT_DIR: undefined, GIT_WORK_TREE: undefined } });
const patchName = (file) => `${file.replaceAll("/", "__")}.patch`;
export const patchedFiles = () => fs.readdirSync(PATCHES).filter((name) => name.endsWith(".patch")).sort().map((name) => name.slice(0, -".patch".length).replaceAll("__", "/"));

const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => entry.isDirectory() ? walk(path.join(dir, entry.name)) : entry.isFile() ? [path.join(dir, entry.name)] : []);

/** Fresh copies of the patched files. A patch that no longer fits stops here, before a server runs without it. */
export function applyPatches(target = COPIES) {
  // Outside the repository, git treats the folder as plain files.
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "navo-server-"));
  const failed = [];
  try {
    for (const file of patchedFiles()) {
      const original = path.join(ROOT, file);
      if (!fs.existsSync(original)) { failed.push(`${file}: Paperclip đã bỏ file này`); continue; }
      const copy = path.join(work, file);
      fs.mkdirSync(path.dirname(copy), { recursive: true });
      fs.copyFileSync(original, copy);
      const { status, stderr } = git(["apply", "--whitespace=nowarn", path.join(PATCHES, patchName(file))], work);
      if (status) failed.push(`${file}: ${stderr.trim().split("\n").slice(0, 3).join(" ")}`);
    }
    if (failed.length) throw new Error(`Bản vá server không còn khớp với Paperclip:\n${failed.join("\n")}`);
    // Replace only what changed: a running server or a test may be reading the others.
    const wanted = new Set(walk(work).map((file) => path.relative(work, file)));
    for (const file of fs.existsSync(target) ? walk(target) : []) if (!wanted.has(path.relative(target, file))) fs.rmSync(file);
    for (const file of wanted) {
      const [from, to] = [path.join(work, file), path.join(target, file)];
      if (fs.existsSync(to) && fs.readFileSync(to).equals(fs.readFileSync(from))) continue;
      fs.mkdirSync(path.dirname(to), { recursive: true });
      const part = `${to}.${process.pid}`;
      fs.copyFileSync(from, part);
      fs.renameSync(part, to);
    }
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
  return patchedFiles();
}

/** Pieces of a patch that found no place in a changed file; git leaves them beside it. */
const leftovers = () => walk(EDITING).filter((file) => file.endsWith(".rej")).map((file) => path.relative(process.cwd(), file));

function save() {
  if (!fs.existsSync(EDITING)) throw new Error("Chưa mở bản nào để sửa. Chạy open trước.");
  if (leftovers().length) throw new Error(`Còn đoạn chưa đưa vào. Chép từng đoạn vào file cùng tên rồi xoá file .rej:\n${leftovers().join("\n")}`);
  fs.mkdirSync(PATCHES, { recursive: true });
  for (const copy of walk(EDITING)) {
    const file = path.relative(EDITING, copy).split(path.sep).join("/");
    const { stdout } = git(["diff", "--no-index", "--no-color", "--src-prefix=a/", "--dst-prefix=b/", path.join(ROOT, file), copy], ROOT);
    const body = stdout.slice(stdout.indexOf("\n@@") + 1);
    const patch = path.join(PATCHES, patchName(file));
    if (stdout) fs.writeFileSync(patch, `--- a/${file}\n+++ b/${file}\n${body}`);
    else fs.rmSync(patch, { force: true });
    console.log(`${stdout ? "Đã ghi" : "Không đổi"}: ${file}`);
  }
  applyPatches();
  fs.rmSync(EDITING, { recursive: true, force: true });
}

function open(more) {
  if (fs.existsSync(EDITING)) throw new Error(`Đang có bản sửa dở ở ${EDITING}. Chạy save, hoặc xóa thư mục đó rồi mở lại.`);
  // Built outside the repository for the same reason as in applyPatches, then moved in.
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "navo-server-"));
  const patched = new Set(patchedFiles());
  const gone = [];
  for (const file of new Set([...patched, ...more])) {
    if (!fs.existsSync(path.join(ROOT, file))) { gone.push(file); continue; }
    fs.mkdirSync(path.dirname(path.join(work, file)), { recursive: true });
    fs.copyFileSync(path.join(ROOT, file), path.join(work, file));
    if (patched.has(file)) git(["apply", "--reject", "--whitespace=nowarn", path.join(PATCHES, patchName(file))], work);
  }
  fs.cpSync(work, EDITING, { recursive: true });
  fs.rmSync(work, { recursive: true, force: true });
  console.log(`Sửa ở ${path.relative(process.cwd(), EDITING)}, xong thì chạy save:\n${walk(EDITING).map((copy) => path.relative(EDITING, copy)).join("\n")}`);
  if (leftovers().length) console.log(`\nPaperclip đã đổi các chỗ này, file .rej giữ đoạn cần chép vào tay:\n${leftovers().join("\n")}`);
  if (gone.length) console.log(`\nPaperclip đã bỏ các file này. Tìm nơi thay thế rồi xoá bản vá cũ trong patches/:\n${gone.join("\n")}`);
}

if (import.meta.filename === process.argv[1]) {
  const [, , command, ...files] = process.argv;
  try {
    if (command === "check") console.log(`${applyPatches().length} bản vá còn khớp`);
    else if (command === "open") open(files);
    else if (command === "save") save();
    else { console.error("Dùng: patches.mjs check | open [file…] | save"); process.exit(2); }
  } catch (error) { console.error(error.message); process.exit(1); }
}
