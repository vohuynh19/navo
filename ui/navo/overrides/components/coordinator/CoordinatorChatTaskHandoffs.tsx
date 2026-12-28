import { useContext, type ComponentProps } from "react";
import { AboveMessageBox } from "@navo/everything/slot";
import { CoordinatorChatTaskHandoff as UpstreamHandoff } from "@upstream/components/coordinator/CoordinatorChatTaskHandoffs";

export * from "@upstream/components/coordinator/CoordinatorChatTaskHandoffs";

/** Everything already names the task in the assistant's words and keeps it above the message box until it is done. */
export function CoordinatorChatTaskHandoff(props: ComponentProps<typeof UpstreamHandoff>) {
  return useContext(AboveMessageBox) ? null : <UpstreamHandoff {...props} />;
}
