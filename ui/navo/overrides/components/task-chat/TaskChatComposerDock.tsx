import { useContext, type ComponentProps } from "react";
import { AboveMessageBox } from "@navo/everything/slot";
import { TaskChatComposerDock as UpstreamDock } from "@upstream/components/task-chat/TaskChatComposerDock";

export function TaskChatComposerDock({ children, ...props }: ComponentProps<typeof UpstreamDock>) {
  const pinned = useContext(AboveMessageBox);
  return <UpstreamDock {...props}>{props.placeholder ? null : pinned}{children}</UpstreamDock>;
}
