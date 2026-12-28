import { isOffLimits } from "@navo/everything/assistant";
import { sortAgentsByRecency as upstreamSort } from "@upstream/lib/recent-assignees";

export * from "@upstream/lib/recent-assignees";

/** Every caller sorts agents to choose from, so this leaves out the ones that this person cannot give work to. */
export function sortAgentsByRecency<Agent extends { id: string; name: string }>(agents: Agent[], recent: string[]): Agent[] {
  return upstreamSort(agents.filter((agent) => !isOffLimits(agent.id)), recent);
}
