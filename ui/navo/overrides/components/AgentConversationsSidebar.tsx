import type { ComponentProps } from "react";
import { useQuery } from "@tanstack/react-query";
import { AgentAvatar } from "@/components/AgentAvatar";
import { useCompany } from "@/context/CompanyContext";
import { useSidebar } from "@/context/SidebarContext";
import { companyAgentsQuery } from "@/lib/company-agents-query";
import { useLocation } from "@/lib/router";
import { isChatOf, useAssistant, useAssistants } from "@navo/everything/assistant";
import type { AgentConversationsSidebar as UpstreamSidebar } from "@upstream/components/AgentConversationsSidebar";

/**
 * Paperclip's list for switching between agents. NAVO has none: on desktop its sidebar lists the agents, and on a
 * phone the top of a chat only says whose chat it is. Other agents are under "Đội ngũ" in the menu.
 */
export function AgentConversationsSidebar(_: ComponentProps<typeof UpstreamSidebar>) {
  const { isMobile } = useSidebar();
  return isMobile ? <ChatName /> : <span data-navo-elsewhere hidden />;
}

/** A shared agent's chat already has its name as the page title. */
function ChatName() {
  const { pathname } = useLocation();
  const { selectedCompanyId } = useCompany();
  const { agent: assistant } = useAssistant();
  const { data: assistants } = useAssistants();
  const { data: agents } = useQuery({ ...companyAgentsQuery(selectedCompanyId ?? ""), enabled: !!selectedCompanyId });
  const ref = pathname.split("/chats/")[1]?.split("/")[0];
  const open = ref && decodeURIComponent(ref);
  const agent = isChatOf(assistant, open) ? assistant : agents?.find((entry) => isChatOf(entry, open) && assistants?.others.includes(entry.id));
  if (!agent) return null;
  return (
    <div className="navo-chat-name" data-navo-chat-name>
      <AgentAvatar agent={agent} size={20} />
      <span className="truncate">{agent.name}</span>
    </div>
  );
}
