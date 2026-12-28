import { useContext, useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, ChevronUp } from "lucide-react";
import type { IssueStatus } from "@paperclipai/shared";
import { api } from "@/api/client";
import { AgentAvatar } from "@/components/AgentAvatar";
import { useCompany } from "@/context/CompanyContext";
import { companyAgentsQuery } from "@/lib/company-agents-query";
import { Link } from "@/lib/router";
import { taskStatusLabel } from "@/lib/task-status-presentation";
import { useApprovalQueue } from "../Approve";
import { ChatOnScreen } from "./slot";

interface Work {
  id: string;
  identifier: string;
  title: string;
  status: IssueStatus;
  agentId: string | null;
}

const ROWS = 5;

/**
 * The work that came out of this chat and is still going on: one line, which unfolds when there is more than one.
 * A task that waits for the person is in the strip below instead, so it is never in both.
 */
export function HandedOn() {
  const { selectedCompanyId } = useCompany();
  const { id: chatId, messages } = useContext(ChatOnScreen);
  const [unfolded, setUnfolded] = useState(false);
  const { items: waiting } = useApprovalQueue();
  const { data, refetch } = useQuery({
    // Paperclip's live updates refresh what has this name when one of the tasks changes.
    queryKey: ["issues", "chat-handoffs", chatId, "navo", selectedCompanyId],
    queryFn: () => api.get<Work[]>(`/companies/${selectedCompanyId}/navo/handed-on`),
    enabled: !!selectedCompanyId && !!chatId,
    refetchInterval: 30_000,
  });
  // A new task is announced in the chat, so look again when somebody writes there.
  useEffect(() => { if (chatId && messages) void refetch(); }, [chatId, messages, refetch]);
  const work = (data ?? []).filter(({ id }) => !waiting.some((card) => card.relatedIssue?.id === id));
  if (!work.length) return null;
  if (work.length === 1) return <section className="navo-handed" data-navo-handed={1} aria-label="Việc đang làm giúp bạn"><Row work={work[0]!} /></section>;
  return (
    <section className="navo-handed" data-navo-handed={work.length} aria-label="Việc đang làm giúp bạn">
      <button type="button" className="navo-handed-row" onClick={() => setUnfolded(!unfolded)} aria-expanded={unfolded}>
        <span className="min-w-0 flex-1 truncate">{work.length} việc đang làm giúp bạn</span>
        {unfolded ? <ChevronDown className="size-4 shrink-0" /> : <ChevronUp className="size-4 shrink-0" />}
      </button>
      {unfolded ? work.slice(0, ROWS).map((item) => <Row key={item.id} work={item} />) : null}
      {unfolded && work.length > ROWS ? <Link to="/issues" className="navo-waiting-more">Còn {work.length - ROWS} việc nữa</Link> : null}
    </section>
  );
}

function Row({ work }: { work: Work }) {
  const { selectedCompanyId } = useCompany();
  const { data: agents } = useQuery({ ...companyAgentsQuery(selectedCompanyId ?? ""), enabled: !!selectedCompanyId });
  const agent = agents?.find(({ id }) => id === work.agentId);
  return (
    <Link to={`/issues/${work.identifier}`} className="navo-handed-row" data-navo-handed-task={work.identifier}>
      {agent ? <AgentAvatar agent={agent} size={20} /> : null}
      {agent ? <span className="shrink-0 font-medium text-foreground">{agent.name}</span> : null}
      <span className="min-w-0 flex-1 truncate">{work.title}</span>
      <span className="shrink-0 text-xs">{taskStatusLabel(work.status)}</span>
      <ChevronRight className="size-4 shrink-0" />
    </Link>
  );
}
