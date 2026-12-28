import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Agent } from "@paperclipai/shared";
import { api } from "@/api/client";
import { usePrimaryAgentPresentation } from "@/components/primary-agent/PrimaryAgentPresentation";
import { useCompany } from "@/context/CompanyContext";
import { queryKeys } from "@/lib/queryKeys";
import { useLocation } from "@/lib/router";
import { agentRouteRef } from "@/lib/utils";
import { EVERYTHING, isActive, type NavEntry } from "../nav";

/** The one agent that works for this account. Its chat is the Everything screen. */
export function useAssistant() {
  const { selectedCompanyId } = useCompany();
  const primary = usePrimaryAgentPresentation(selectedCompanyId);
  const agent = primary?.primaryAgent ?? null;
  return useMemo(() => ({
    agent,
    route: agent ? agentRouteRef(agent) : null,
    loading: !primary || !!primary.loading,
    failed: primary?.error ? primary.onRetry : undefined,
  }), [agent, primary]);
}

interface Assistants {
  mine: { agentId: string; status: string }[];
  /** Assistants of other people. The server refuses to let anyone else use them. */
  others: string[];
  /** Shared agents this employee was not given. The server refuses these too. */
  closed: string[];
  /** An owner or admin, who decides what employees may use. */
  runsCompany: boolean;
  /** Chats to read only: other people's with their assistants for an owner or admin, or one's own with an agent that was taken away. */
  chats: { agentId: string; chatId: string; person: string | null }[];
}

const offLimits = new Map<string, string[]>();
/** For Paperclip's lists of agents to choose from, which only have the agent at hand. */
export const isOffLimits = (agentId: string | undefined) => !!agentId && [...offLimits.values()].some((ids) => ids.includes(agentId));

const assistantsKey = (companyId: string) => ["navo", "assistants", companyId];

export function useAssistants() {
  const { selectedCompanyId } = useCompany();
  return useQuery({
    queryKey: assistantsKey(selectedCompanyId ?? ""),
    queryFn: async () => {
      const answer = await api.get<Assistants>(`/companies/${selectedCompanyId}/navo/assistants`);
      offLimits.set(selectedCompanyId!, [...answer.others, ...answer.closed]);
      return answer;
    },
    enabled: !!selectedCompanyId,
    staleTime: 60_000,
    // An assistant that waits for approval appears here as soon as someone approves it.
    refetchInterval: (query) => (query.state.data?.mine.some((agent) => agent.status === "pending_approval") ? 10_000 : false),
  });
}

/** Makes this account's own assistant. It runs like the company's other agents. */
export function useMakeAssistant() {
  const { selectedCompanyId } = useCompany();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => api.post(`/companies/${selectedCompanyId}/navo/assistant`, { name }),
    onSuccess: () => Promise.all([
      client.invalidateQueries({ queryKey: assistantsKey(selectedCompanyId!) }),
      client.invalidateQueries({ queryKey: queryKeys.agents.list(selectedCompanyId!) }),
      client.invalidateQueries({ queryKey: ["primary-agent"] }),
    ]),
  });
}

/** Whether a `/chats/:ref` address belongs to this agent. */
export function isChatOf(agent: Agent | null, ref: string | undefined) {
  return !!agent && !!ref && (ref === agent.id || ref.toLowerCase() === agentRouteRef(agent).toLowerCase());
}

/** The assistant's chat lights up Everything; a chat with anyone else belongs to that agent. */
export function useIsActive() {
  const { pathname } = useLocation();
  const { agent } = useAssistant();
  const [, root, ref] = pathname.split("/").filter(Boolean);
  const onAssistant = root?.toLowerCase() === "chats" && isChatOf(agent, ref && decodeURIComponent(ref));
  return (entry: NavEntry) => (onAssistant ? entry === EVERYTHING : isActive(entry, pathname));
}
