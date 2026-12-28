import { useMemo } from "react";
import { useAssistants } from "@navo/everything/assistant";
import { useRoutineFormOptions as useUpstreamOptions } from "@upstream/components/routine-page/useRoutineFormOptions";

export * from "@upstream/components/routine-page/useRoutineFormOptions";

/** A routine is work for its agent, so the form offers only agents this person may use. `allAgents` still names the others. */
export function useRoutineFormOptions(...args: Parameters<typeof useUpstreamOptions>): ReturnType<typeof useUpstreamOptions> {
  const options = useUpstreamOptions(...args);
  const { data: assistants } = useAssistants();
  const agents = useMemo(() => options.agents.filter((agent) => !assistants?.others.includes(agent.id) && !assistants?.closed.includes(agent.id)), [options.agents, assistants]);
  return { ...options, agents };
}
