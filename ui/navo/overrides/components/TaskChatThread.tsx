import { useContext, useMemo, type ComponentProps } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getIssueCoreQueryOptions } from "@/lib/issueDetailCache";
import { useCompany } from "@/context/CompanyContext";
import { companyAgentsQuery } from "@/lib/company-agents-query";
import { useAssistants } from "@navo/everything/assistant";
import { AboveMessageBox, ChatOnScreen } from "@navo/everything/slot";
import { TaskChatThread as UpstreamThread } from "@upstream/components/TaskChatThread";

export * from "@upstream/components/TaskChatThread";

/**
 * An owner or admin who reads somebody else's chat gets the messages only. The server takes no message from them,
 * and keeps the extra cards of a chat for its own person. The same goes for a chat with an agent that was taken away.
 * On a task, a comment is still for the people there, so the box stays and a line above it says the agent will not act on it.
 */
export function TaskChatThread(props: ComponentProps<typeof UpstreamThread>) {
  const { issueId, currentUserId } = props;
  // The page around this loads the task; this only listens to the same copy.
  const { data: chat } = useQuery({ ...getIssueCoreQueryOptions(useQueryClient(), issueId ?? ""), enabled: false });
  const { data: assistants } = useAssistants();
  const { selectedCompanyId } = useCompany();
  const agentId = chat?.conversationAgentId ?? chat?.assigneeAgentId ?? "";
  const closed = !!assistants?.closed.includes(agentId);
  const someoneElses = !!assistants?.others.includes(agentId);
  const { data: agents } = useQuery({ ...companyAgentsQuery(selectedCompanyId ?? ""), enabled: !!selectedCompanyId && (closed || someoneElses) });
  const name = agents?.find((agent) => agent.id === agentId)?.name ?? "nhân sự AI này";
  const pinned = useContext(AboveMessageBox);
  const messages = props.comments.length;
  const onScreen = useMemo(() => ({ id: issueId ?? null, messages }), [issueId, messages]);
  const readingAlong = !!chat?.conversationUserId && !!currentUserId && chat.conversationUserId !== currentUserId;
  if (!readingAlong && !closed && !someoneElses) return <ChatOnScreen.Provider value={onScreen}><UpstreamThread {...props} /></ChatOnScreen.Provider>;
  if (!chat?.conversationUserId) {
    const current = { id: `agent:${agentId}`, label: name };
    return (
      <AboveMessageBox.Provider value={<>{pinned}<WillNotAct name={name} closed={closed} /></>}>
        {/* The list to choose from leaves this agent out, so without its name the box would read as nobody's task. */}
        <UpstreamThread {...props} reassignOptions={props.reassignOptions?.some((option) => option.id === current.id) ? props.reassignOptions : [current, ...(props.reassignOptions ?? [])]} />
      </AboveMessageBox.Provider>
    );
  }
  return (
    <>
      <UpstreamThread {...props} showComposer={false} conversationMode={false} />
      <p className="navo-reading" data-navo-reading>{closed ? `Bạn không còn được dùng ${name}, nên chỉ đọc được cuộc chat này.` : "Bạn chỉ đọc được cuộc chat này. Trợ lý chỉ nhận tin từ chủ của nó."}</p>
    </>
  );
}

function WillNotAct({ name, closed }: { name: string; closed: boolean }) {
  return (
    <p className="navo-note" data-navo-not-given>
      {closed
        ? `Bạn chưa được dùng ${name}. Bình luận của bạn vẫn được lưu, nhưng nhân sự AI này không làm theo.`
        : `${name} là trợ lý riêng của người khác. Bình luận của bạn vẫn được lưu, nhưng trợ lý này không làm theo.`}
    </p>
  );
}
