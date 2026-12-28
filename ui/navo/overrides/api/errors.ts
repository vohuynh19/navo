import { apiErrorMessage as upstreamMessage, describeError as upstreamDescribe } from "@upstream/api/errors";

export * from "@upstream/api/errors";

/** What NAVO's own server rules answer, where the dictionary does not reach. */
const REFUSALS: Record<string, string> = {
  "You have not been given this agent. Ask an owner or admin of your company.": "Bạn chưa được dùng nhân sự AI này. Nhờ chủ công ty hoặc quản trị viên bật giúp nhé.",
  "This assistant works for one person only. Ask them, or use a shared agent.": "Đây là trợ lý riêng của người khác. Bạn nhờ người đó, hoặc giao cho nhân sự AI chung nhé.",
  "This assistant belongs to someone else. Only that person, an owner or an admin can change it.": "Đây là trợ lý riêng của người khác. Chỉ người đó, chủ công ty hoặc quản trị viên sửa được.",
};
const said = (text: string) => (globalThis.NAVO_VI && REFUSALS[text]) || text;

export const apiErrorMessage: typeof upstreamMessage = (status, body) => said(upstreamMessage(status, body));

export const describeError: typeof upstreamDescribe = (error, options) => {
  const shown = upstreamDescribe(error, options);
  // Paperclip puts the title together out of pieces, so there is no whole sentence to translate.
  return { ...shown, title: globalThis.NAVO_VI && shown.title.startsWith("Couldn't ") ? "Chưa làm được" : shown.title, body: said(shown.body) };
};
