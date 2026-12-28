import type { AttentionItem } from "@paperclipai/shared";
import { attentionApi as upstream } from "@upstream/api/attention";

export * from "@upstream/api/attention";

/** The button of a card that opens somewhere else. The server names it, where the dictionary does not reach. */
const BUTTONS: Record<string, string> = { "Inspect": "Xem lỗi", "Open run": "Mở lượt chạy", "Open recovery": "Xem cách khắc phục" };
const worded = (item: AttentionItem): AttentionItem =>
  ({ ...item, decisionVerbs: (item.decisionVerbs ?? []).map((verb) => ({ ...verb, label: BUTTONS[verb.label] ?? verb.label })) });

export const attentionApi: typeof upstream = {
  ...upstream,
  list: async (...request) => {
    const feed = await upstream.list(...request);
    return globalThis.NAVO_VI && feed.items ? { ...feed, items: feed.items.map(worded) } : feed;
  },
};
