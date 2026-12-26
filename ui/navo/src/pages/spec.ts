/**
 * A personal page is a short list of blocks, kept as JSON inside a document of
 * a Paperclip task. People edit it by hand or by asking; agents edit the same
 * document. `PAGE_GUIDE` is the only description of the format agents get, so
 * keep it in step with `readPage`.
 */

export const METRICS = {
  "approvals": "Chờ bạn duyệt",
  "tasks.open": "Việc đang mở",
  "tasks.in_progress": "Đang làm",
  "tasks.blocked": "Bị kẹt",
  "tasks.done": "Đã xong",
  "agents.active": "Nhân sự AI",
  "agents.running": "Đang chạy",
  "cost.month": "Chi phí AI tháng này",
} as const;
export type MetricSource = keyof typeof METRICS;

export const CHARTS = {
  "tasks_by_board": "Việc đang mở theo bảng",
  "tasks_by_status": "Việc theo trạng thái",
  "runs_by_day": "Lượt chạy mỗi ngày",
  "cost_by_agent": "Chi phí theo nhân sự AI",
  "cost_by_board": "Chi phí theo bảng",
} as const;
export type ChartSource = keyof typeof CHARTS;

export interface Metric { label: string; source?: MetricSource; value?: string; note?: string }
export interface Point { label: string; value: number }
interface Base { id: string; title: string; wide: boolean; asOf?: string }
export type Block = Base & (
  | { type: "approvals"; limit: number }
  | { type: "tasks"; mine: boolean; board?: string; label?: string; status: string[]; limit: number }
  | { type: "metrics"; items: Metric[] }
  | { type: "chart"; source?: ChartSource; points: Point[]; unit?: string }
  | { type: "table"; columns: string[]; rows: string[][] }
  | { type: "note"; text: string }
  | { type: "routines"; limit: number }
);
export interface Page { version: 1; blocks: Block[] }

export const STATUSES = ["backlog", "todo", "in_progress", "in_review", "blocked", "done", "cancelled"];

const str = (value: unknown, max = 200) => (typeof value === "string" || typeof value === "number" ? String(value).slice(0, max) : undefined);
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const record = (value: unknown): Record<string, unknown> | null => (value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null);
const limitOf = (value: unknown) => (typeof value === "number" && value >= 1 ? Math.min(Math.floor(value), 20) : 5);

function readBlock(raw: unknown, index: number): Block | null {
  const input = record(raw);
  if (!input) return null;
  const base = { id: str(input.id, 60) ?? `o${index + 1}`, title: str(input.title) ?? "", wide: input.wide === true, asOf: str(input.asOf, 40) };
  switch (input.type) {
    case "approvals": return { ...base, type: "approvals", limit: limitOf(input.limit) };
    case "routines": return { ...base, type: "routines", limit: limitOf(input.limit) };
    case "tasks": return {
      ...base, type: "tasks", mine: input.mine === true, board: str(input.board), label: str(input.label), limit: limitOf(input.limit),
      status: list(input.status).filter((status): status is string => STATUSES.includes(status as string)),
    };
    case "metrics": {
      const items = list(input.items).flatMap((entry): Metric[] => {
        const item = record(entry);
        const source = item && typeof item.source === "string" && Object.hasOwn(METRICS, item.source) ? (item.source as MetricSource) : undefined;
        const value = str(item?.value, 40);
        if (!item || (!source && value === undefined)) return [];
        return [{ label: str(item.label, 60) ?? (source ? METRICS[source] : ""), source, value, note: str(item.note, 80) }];
      }).slice(0, 8);
      return items.length ? { ...base, type: "metrics", items } : null;
    }
    case "chart": {
      const source = typeof input.source === "string" && Object.hasOwn(CHARTS, input.source) ? (input.source as ChartSource) : undefined;
      const points = list(input.points).flatMap((entry): Point[] => {
        const point = record(entry);
        const value = Number(point?.value);
        return point && Number.isFinite(value) ? [{ label: str(point.label, 60) ?? "", value }] : [];
      }).slice(0, 60);
      return source || points.length ? { ...base, type: "chart", source, points, unit: str(input.unit, 12) } : null;
    }
    case "table": {
      const columns = list(input.columns).map((cell) => str(cell, 80) ?? "").slice(0, 8);
      const rows = list(input.rows).slice(0, 50).map((row) => columns.map((_, cell) => str(list(row)[cell], 200) ?? ""));
      return columns.length ? { ...base, type: "table", columns, rows } : null;
    }
    case "note": {
      const text = str(input.text, 6000);
      return text ? { ...base, type: "note", text } : null;
    }
    default: return null;
  }
}

/** Reads the document an agent or a person wrote. A bad block is dropped and counted; it never breaks the page. */
export function readPage(body: string | null | undefined): { page: Page; dropped: number } | null {
  if (!body) return null;
  const fenced = body.match(/```(?:json)?\s*\n([\s\S]*?)```/)?.[1] ?? body;
  let parsed: Record<string, unknown> | null;
  try {
    parsed = record(JSON.parse(fenced));
  } catch {
    return null;
  }
  if (!parsed || !Array.isArray(parsed.blocks)) return null;
  const seen = new Set<string>();
  const read = parsed.blocks.map(readBlock);
  const blocks = read.flatMap((block) => {
    if (!block) return [];
    let id = block.id;
    while (seen.has(id)) id += "-";
    seen.add(id);
    return [{ ...block, id }];
  });
  return { page: { version: 1, blocks }, dropped: read.length - blocks.length };
}

export function writePage(page: Page): string {
  return `\`\`\`json\n${JSON.stringify(page, null, 2)}\n\`\`\`\n`;
}

/** Blocks a person can add with one tap, without asking anyone. */
export const GALLERY: Block[] = [
  { id: "duyet", type: "approvals", title: "Chờ bạn duyệt", wide: true, limit: 5 },
  { id: "so-lieu", type: "metrics", title: "Hôm nay", wide: true, items: (["tasks.in_progress", "tasks.blocked", "tasks.done", "cost.month"] as const).map((source) => ({ source, label: METRICS[source] })) },
  { id: "viec-cua-toi", type: "tasks", title: "Việc của tôi", wide: false, mine: true, status: ["todo", "in_progress", "in_review", "blocked"], limit: 5 },
  { id: "bi-ket", type: "tasks", title: "Đang bị kẹt", wide: false, mine: false, status: ["blocked"], limit: 5 },
  { id: "quy-trinh", type: "routines", title: "Quy trình", wide: false, limit: 5 },
  ...(Object.keys(CHARTS) as ChartSource[]).map((source): Block => ({ id: source, type: "chart", title: CHARTS[source], wide: false, source, points: [] })),
];
const from = (...ids: string[]) => GALLERY.filter((block) => ids.includes(block.id));

export const DEFAULT_PAGE: Page = { version: 1, blocks: from("so-lieu", "tasks_by_board", "runs_by_day", "cost_by_agent", "cost_by_board") };

export const PAGE_NAME = "Báo cáo";
export const PAGE_KEY = "navo-reports";
