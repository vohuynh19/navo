import {
  resolveTaskStatusPresentation as resolveUpstream, taskStatusLabel as upstreamLabel,
  type TaskStatusPresentation, type TaskStatusPresentationInput,
} from "@upstream/lib/task-status-presentation";

export * from "@upstream/lib/task-status-presentation";

const NAMES: Record<string, string> = {
  Backlog: "Chờ xếp lịch", Todo: "Cần làm", "In Progress": "Đang làm", "In Review": "Chờ duyệt",
  Blocked: "Bị kẹt", Done: "Xong", Cancelled: "Đã huỷ", Monitoring: "Đang theo dõi", Idle: "Đang chờ",
};
const name = (label: string) => NAMES[label] ?? label;

export function taskStatusLabel(status: string): string {
  return name(upstreamLabel(status));
}

export function resolveTaskStatusPresentation(input: TaskStatusPresentationInput): TaskStatusPresentation {
  const result = resolveUpstream(input);
  // The longer blocked reason stays as upstream words it; only its first word is a status name.
  return { ...result, label: name(result.label), ariaLabel: result.ariaLabel.replace(/^[A-Z][A-Za-z ]*?(?= ·|$)/, name) };
}
