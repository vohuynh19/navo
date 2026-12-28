import { formatDurationWords as upstreamDuration } from "@upstream/lib/issue-chat-messages";

export * from "@upstream/lib/issue-chat-messages";

const UNITS: Record<string, string> = { hour: "giờ", minute: "phút", second: "giây" };

/** How long an agent has been working. Paperclip adds an English plural to the unit, which the dictionary cannot follow. */
export function formatDurationWords(ms: number | null) {
  const words = upstreamDuration(ms);
  return words && globalThis.NAVO_VI ? words.replace(/(hour|minute|second)s?/g, (_, unit: string) => UNITS[unit]!) : words;
}
