import fs from "node:fs";
import path from "node:path";
import { parseSync } from "oxc-parser";
import type { Plugin } from "vite";

/**
 * Paperclip writes its English text straight into components. This plugin
 * swaps it for Vietnamese while building, from `i18n/vi.json`, so upstream
 * files stay as they are. A phrase that changes upstream simply shows in
 * English until the dictionary is updated; nothing breaks.
 *
 * A single word is translated only where it is certainly on screen (JSX text,
 * labels, titles). A phrase with a space is translated anywhere except in
 * comparisons, imports and keys. `{0}`, `{1}` stand for values in a template.
 */
export interface Dictionary {
  all: Record<string, string>;
  /** Words that only mean this in one file. */
  files: Record<string, Record<string, string>>;
}
export interface Phrase { start: number; end: number; key: string; kind: "jsx" | "attribute" | "string" | "template"; parts?: string[]; raw: string; certain: boolean }

const ATTRIBUTES = new Set(["label", "title", "placeholder", "aria-label", "alt", "message", "description", "tooltip", "action", "heading", "emptyMessage", "confirmLabel", "cancelLabel", "subtitle", "hint", "helperText"]);
const PROPERTIES = new Set(["label", "title", "description", "placeholder", "message", "tooltip", "subtitle", "body", "hint", "ariaLabel", "actionLabel", "heading", "verb", "text"]);
const SKIPPED_CALLS = /^(includes|startsWith|endsWith|indexOf|replace|replaceAll|split|test|match|querySelector|querySelectorAll|closest|getItem|setItem|require|cn|cva|warn|error|log|debug|get|has|set|append|delete)$/;

interface Node { type: string; start: number; end: number; [key: string]: unknown }
const isNode = (value: unknown): value is Node => !!value && typeof value === "object" && typeof (value as Node).type === "string";
const words = (text: string) => text.replace(/\s+/g, " ").trim();
const readable = (text: string) => /[A-Za-z]{2}/.test(text);

export function visiblePhrases(file: string, code: string): Phrase[] {
  const parsed = parseSync(file, code);
  const found: Phrase[] = [];
  const literal = (node: Node, certain: boolean, kind: Phrase["kind"]) => {
    const raw = code.slice(node.start, node.end);
    if (typeof node.value !== "string") return;
    const key = words(node.value);
    if (readable(key) && (certain || /[a-z] [A-Za-z]|[A-Za-z] [a-z]/.test(key))) found.push({ start: node.start, end: node.end, key, kind, raw, certain });
  };
  const visit = (node: Node, certain: boolean) => {
    switch (node.type) {
      case "ImportDeclaration": case "ExportAllDeclaration": case "TSTypeAliasDeclaration": case "TSInterfaceDeclaration":
      case "TSTypeAnnotation": case "TSTypeParameterInstantiation": case "TSEnumDeclaration": case "TaggedTemplateExpression": return;
      case "JSXText": {
        const key = words(String(node.value));
        if (readable(key)) found.push({ start: node.start, end: node.end, key, kind: "jsx", raw: code.slice(node.start, node.end), certain: true });
        return;
      }
      case "JSXAttribute": {
        const name = isNode(node.name) ? String(node.name.name) : "";
        const value = node.value;
        if (!isNode(value)) return;
        if (/^(className|style|key|to|href|id|value|type|data-.*|d)$/.test(name)) return;
        if (value.type === "Literal") return literal(value, ATTRIBUTES.has(name), "attribute");
        return visit(value, ATTRIBUTES.has(name));
      }
      case "Literal": return literal(node, certain, "string");
      case "TemplateLiteral": {
        const quasis = node.quasis as Node[];
        const expressions = node.expressions as Node[];
        const text = quasis.map((quasi, index) => ((quasi.value as { cooked: string }).cooked ?? "") + (index < expressions.length ? `{${index}}` : "")).join("");
        const key = words(text);
        if (readable(key.replace(/\{\d+\}/g, "")) && (certain || /[a-z] /.test(key))) {
          found.push({ start: node.start, end: node.end, key, kind: "template", raw: code.slice(node.start, node.end), certain, parts: expressions.map((entry) => code.slice(entry.start, entry.end)) });
        }
        return;
      }
      case "BinaryExpression": {
        if (node.operator !== "+") { for (const side of [node.left, node.right]) if (isNode(side) && side.type !== "Literal") visit(side, false); return; }
        break;
      }
      case "SwitchCase": for (const child of node.consequent as Node[]) visit(child, false); return;
      case "Property": case "PropertyDefinition": {
        const key = isNode(node.key) ? String(node.key.name ?? node.key.value ?? "") : "";
        if (isNode(node.value)) visit(node.value, PROPERTIES.has(key));
        return;
      }
      case "MemberExpression": if (isNode(node.object)) visit(node.object, false); if (node.computed && isNode(node.property) && node.property.type !== "Literal") visit(node.property, false); return;
      case "CallExpression": case "NewExpression": {
        const callee = node.callee as Node;
        const name = String((isNode(callee.property) ? callee.property.name : callee.name) ?? "");
        visit(callee, false);
        if (!SKIPPED_CALLS.test(name)) for (const argument of node.arguments as Node[]) visit(argument, false);
        else for (const argument of node.arguments as Node[]) if (argument.type !== "Literal" && argument.type !== "TemplateLiteral") visit(argument, false);
        return;
      }
      case "ConditionalExpression": visit(node.test as Node, false); visit(node.consequent as Node, certain); visit(node.alternate as Node, certain); return;
      case "LogicalExpression": visit(node.left as Node, node.operator === "&&" ? false : certain); visit(node.right as Node, certain); return;
      case "JSXExpressionContainer": visit(node.expression as Node, certain); return;
      case "ParenthesizedExpression": case "TSAsExpression": case "TSNonNullExpression": case "TSSatisfiesExpression": visit(node.expression as Node, certain); return;
      case "JSXElement": case "JSXFragment": {
        if (isNode(node.openingElement)) for (const attribute of node.openingElement.attributes as Node[]) visit(attribute, false);
        for (const child of node.children as Node[]) visit(child, true);
        return;
      }
    }
    for (const [key, value] of Object.entries(node)) {
      if (key === "typeAnnotation" || key === "typeArguments" || key === "typeParameters") continue;
      if (Array.isArray(value)) for (const child of value) { if (isNode(child)) visit(child, false); }
      else if (isNode(value)) visit(value, false);
    }
  };
  visit(parsed.program as unknown as Node, false);
  return found;
}

function render(phrase: Phrase, text: string): string {
  switch (phrase.kind) {
    // Keep the spacing around the words: JSX uses it between text and values.
    case "jsx": {
      const lead = /^\s*/.exec(phrase.raw)![0];
      const tail = /\s*$/.exec(phrase.raw)![0];
      return lead + text.replace(/[{}<>]/g, (char) => `{"${char}"}`) + tail;
    }
    case "attribute": return `{${JSON.stringify(text)}}`;
    case "string": {
      const value = phrase.raw.slice(1, -1);
      return JSON.stringify((/^\s/.test(value) ? " " : "") + text + (/\s$/.test(value) ? " " : ""));
    }
    case "template": {
      const inner = phrase.raw.slice(1, -1);
      const body = text.replace(/[`\\]|\$\{/g, "\\$&").replace(/\{(\d+)\}/g, (_, index: string) => `\${${phrase.parts![Number(index)]}}`);
      return `\`${/^\s/.test(inner) ? " " : ""}${body}${/\s$/.test(inner) ? " " : ""}\``;
    }
  }
}

/** Paperclip's name on screen becomes NAVO; its cloud product, web addresses and commands keep theirs. */
export function rebrand(text: string): string {
  return /https?:|paperclip\.ing|\.paperclip|paperclipai|Paperclip Cloud/.test(text) ? text : text.replace(/\bPaperclip\b/g, "NAVO");
}

export function translate(file: string, rel: string, code: string, dictionary: Dictionary, used?: Set<string>): string | null {
  let phrases: Phrase[];
  try {
    phrases = visiblePhrases(file, code);
  } catch {
    return null;
  }
  const local = dictionary.files[rel] ?? {};
  let out = code;
  for (const phrase of phrases.sort((a, b) => b.start - a.start)) {
    const own = Object.hasOwn(local, phrase.key);
    const text = own ? local[phrase.key]! : Object.hasOwn(dictionary.all, phrase.key) ? dictionary.all[phrase.key]! : rebrand(phrase.key);
    if (text === phrase.key) continue;
    used?.add(own ? `${rel}\n${phrase.key}` : phrase.key);
    out = out.slice(0, phrase.start) + render(phrase, text) + out.slice(phrase.end);
  }
  // Per-file words can also sit in plain records, such as status names.
  for (const [key, text] of Object.entries(local)) {
    const plain = new RegExp(`(:\\s*|return\\s+|\\?\\s*|(?<![=!<>])=\\s*)(["'])${key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\2`, "g");
    out = out.replace(plain, (_, before: string) => { used?.add(`${rel}\n${key}`); return before + JSON.stringify(text); });
  }
  return out === code ? null : out;
}

export const SKIPPED_FILES = /\.(test|stories)\.|\/(storybook|fixtures|__tests__|design-[^/]*)\//;

export function navoTranslate({ navoDir, uiSrcDir }: { navoDir: string; uiSrcDir: string }): Plugin {
  const source = path.join(navoDir, "i18n/vi.json");
  const load = () => JSON.parse(fs.readFileSync(source, "utf8")) as Dictionary;
  let dictionary = load();
  return {
    name: "navo-translate",
    enforce: "pre",
    buildStart() {
      dictionary = load();
      this.addWatchFile(source);
    },
    transform(code, id) {
      const file = id.split("?")[0]!;
      if (!file.startsWith(uiSrcDir + path.sep) || !/\.tsx?$/.test(file) || SKIPPED_FILES.test(file)) return null;
      const out = translate(file, path.relative(uiSrcDir, file).split(path.sep).join("/"), code, dictionary);
      return out === null ? null : { code: out, map: null };
    },
  };
}
