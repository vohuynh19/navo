import { useQuery } from "@tanstack/react-query";
import { useCompany } from "@/context/CompanyContext";
import { companyAgentsQuery } from "@/lib/company-agents-query";
import { Link, useParams } from "@/lib/router";
import { Button } from "@/components/ui/button";
import { Everything } from "@navo/everything/Everything";
import { isChatOf, useAssistant, useAssistants } from "@navo/everything/assistant";
import { useNavHref } from "@navo/Rail";
import { AgentChat as UpstreamAgentChat } from "@upstream/pages/AgentChat";

/** A chat with the person's own assistant is the Everything screen. */
export function AgentChat() {
  const { agentRef } = useParams<{ agentRef: string }>();
  const { selectedCompanyId } = useCompany();
  const { agent: assistant } = useAssistant();
  const { data: agents } = useQuery({ ...companyAgentsQuery(selectedCompanyId ?? ""), enabled: !!selectedCompanyId });
  const { data: assistants, isError } = useAssistants();
  const active = isChatOf(assistant, agentRef);
  const agent = active ? assistant : agents?.find((entry) => isChatOf(entry, agentRef)) ?? null;
  // Opening a chat prepares the agent to run, so first be sure it is not somebody else's.
  if (!active && !assistants && !isError) return null;
  if (agent && assistants?.others.includes(agent.id)) {
    return <SomeoneElses name={agent.name} chat={assistants.chats.find((entry) => entry.agentId === agent.id)} />;
  }
  if (agent && assistants?.closed.includes(agent.id)) {
    return <NotGiven name={agent.name} chat={assistants.chats.find((entry) => entry.agentId === agent.id)} />;
  }
  return <Everything active={active} agent={agent}><UpstreamAgentChat /></Everything>;
}

/** A shared agent this employee may not use. What they said to it before stays readable. */
function NotGiven({ name, chat }: { name: string; chat?: { chatId: string } }) {
  const href = useNavHref();
  return (
    <div className="navo-approve-empty text-center" data-navo-not-given>
      <div><p className="text-lg">{`Bạn chưa được dùng ${name}`}</p><p className="mt-1 text-sm text-muted-foreground">Nhờ chủ công ty hoặc quản trị viên bật cho bạn.</p></div>
      {chat ? <Button asChild variant="outline" size="sm"><Link to={href(`/issues/${chat.chatId}`)}>Đọc cuộc chat cũ</Link></Button> : null}
    </div>
  );
}

/** Only its person can write here. Owners and admins may read along. */
function SomeoneElses({ name, chat }: { name: string; chat?: { chatId: string; person: string | null } }) {
  const href = useNavHref();
  return (
    <div className="navo-approve-empty">
      <p className="text-lg">{chat?.person ? `${name} là trợ lý riêng của ${chat.person}` : `${name} là trợ lý riêng của người khác`}</p>
      {chat ? <Button asChild variant="outline" size="sm"><Link to={href(`/issues/${chat.chatId}`)}>Đọc cuộc chat</Link></Button> : null}
    </div>
  );
}
