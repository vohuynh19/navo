import { issueFilterLabel as upstreamLabel } from "@upstream/lib/issue-filters";

export * from "@upstream/lib/issue-filters";

const LABELS: Record<string, string> = {
  backlog: "Chờ xếp lịch", todo: "Cần làm", in_progress: "Đang làm", monitoring: "Đang theo dõi", in_review: "Chờ duyệt", blocked: "Bị kẹt", done: "Xong", cancelled: "Đã huỷ",
  critical: "Khẩn cấp", high: "Cao", medium: "Vừa", low: "Thấp",
};

/** Paperclip builds these words from the status code, so there is no text for the dictionary to find. */
export function issueFilterLabel(value: string): string {
  return LABELS[value] ?? upstreamLabel(value);
}
