// Lists what is on screen in English and not yet in i18n/vi.json.
//   node ui/navo/scripts/i18n.mjs [path filter…]
import fs from "node:fs";
import path from "node:path";
import { visiblePhrases, SKIPPED_FILES, translate, translateOwn } from "../plugins/translate.ts";

const navoDir = path.resolve(import.meta.dirname, "..");
const src = path.resolve(navoDir, "../src");
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => entry.isDirectory() ? walk(path.join(dir, entry.name)) : [path.join(dir, entry.name)]);

export function audit(filters = []) {
  const dictionary = JSON.parse(fs.readFileSync(path.join(navoDir, "i18n/vi.json"), "utf8"));
  const used = new Set();
  const missing = new Map();
  const broken = [];
  let total = 0;
  for (const file of walk(src)) {
    const rel = path.relative(src, file).split(path.sep).join("/");
    if (!/\.tsx?$/.test(file) || SKIPPED_FILES.test(file)) continue;
    const code = fs.readFileSync(file, "utf8");
    const out = translate(file, rel, code, dictionary, used);
    if (out !== null) { try { visiblePhrases(file, out); } catch { broken.push(rel); } }
    if (filters.length && !filters.some((filter) => rel.includes(filter))) continue;
    for (const phrase of visiblePhrases(file, code)) {
      if (!phrase.certain) continue;
      total += 1;
      if (Object.hasOwn(dictionary.all, phrase.key) || Object.hasOwn(dictionary.files[rel] ?? {}, phrase.key)) continue;
      missing.set(phrase.key, [...(missing.get(phrase.key) ?? []), rel]);
    }
  }
  const english = JSON.parse(fs.readFileSync(path.join(navoDir, "i18n/en.json"), "utf8"));
  const usedOwn = new Set();
  const untranslated = ["src", "overrides"].flatMap((dir) => walk(path.join(navoDir, dir))).filter((file) => /\.tsx?$/.test(file) && !/(language\.tsx|guide\.ts)$/.test(file)).flatMap((file) => {
    const { code, missing } = translateOwn(file, fs.readFileSync(file, "utf8"), english, usedOwn);
    try { visiblePhrases(file, code, true); } catch { broken.push(path.relative(navoDir, file)); }
    return missing.map((line) => `${path.relative(navoDir, file)}: ${line}`);
  });
  const unused = [
    ...Object.keys(english).filter((key) => !usedOwn.has(key)),
    ...Object.keys(dictionary.all).filter((key) => !used.has(key)),
    ...Object.entries(dictionary.files).flatMap(([rel, words]) => Object.keys(words).filter((key) => !used.has(`${rel}\n${key}`)).map((key) => `${rel}: ${key}`)),
  ];
  return { total, missing, unused, broken, untranslated };
}

if (import.meta.filename === process.argv[1]) {
  const { total, missing, unused, broken, untranslated } = audit(process.argv.slice(2));
  for (const [key, files] of [...missing].sort((a, b) => b[1].length - a[1].length)) console.log(`${files.length}\t${key}\t${[...new Set(files)].slice(0, 2).join(", ")}`);
  for (const line of untranslated) console.error(`Chưa có tiếng Anh: ${line}`);
  console.error(`${missing.size} câu chưa dịch trên ${total} chỗ hiện chữ. ${unused.length} câu trong từ điển không còn dùng.${broken.length ? ` Lỗi cú pháp: ${broken}` : ""}`);
}
