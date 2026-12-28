import type { AttentionItem } from "@paperclipai/shared";

export * from "@upstream/lib/attention-close";

/**
 * Paperclip folds a card away when it is old or about to run out of time. Here a card stays in sight until it is
 * answered, and only one whose task is already closed is folded away.
 */
export function splitStaleAttentionItems(items: AttentionItem[]): { current: AttentionItem[]; stale: AttentionItem[] } {
  const closed = (item: AttentionItem) => item.stale?.reason === "issue_closed";
  return { current: items.filter((item) => !closed(item)), stale: items.filter(closed) };
}
