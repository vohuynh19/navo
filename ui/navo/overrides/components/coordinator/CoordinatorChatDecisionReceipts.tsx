import type { DecisionHistoryItem } from "@paperclipai/shared";
import { CoordinatorChatDecisionReceipt as UpstreamReceipt } from "@upstream/components/coordinator/CoordinatorChatDecisionReceipts";

export * from "@upstream/components/coordinator/CoordinatorChatDecisionReceipts";

/** The server names each outcome in English, where the dictionary does not reach. */
const OUTCOMES: Record<string, string> = {
  "Approved": "Đã duyệt",
  "Changes requested": "Đã yêu cầu sửa",
  "Revision requested": "Đã yêu cầu sửa",
  "Rejected": "Đã từ chối",
  "Answers recorded": "Đã trả lời",
  "Answered in task": "Đã trả lời trong việc",
  "Cancelled": "Đã huỷ",
  "Expired": "Đã hết hạn",
  "Failed": "Bị lỗi",
  "Superseded": "Đã có yêu cầu mới hơn",
  "Withdrawn": "Đã rút lại",
  "Withdrawn by user": "Đã rút lại",
  "Skipped": "Đã bỏ qua",
  "Closed with task": "Đã đóng cùng việc",
};

export function CoordinatorChatDecisionReceipt({ receipt }: { receipt: DecisionHistoryItem }) {
  return <UpstreamReceipt receipt={globalThis.NAVO_VI ? { ...receipt, label: OUTCOMES[receipt.label] ?? receipt.label } : receipt} />;
}
