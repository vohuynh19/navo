import { isOffLimits } from "@navo/everything/assistant";
import { isAgentTaskTarget as upstreamIsAgentTaskTarget } from "@upstream/lib/company-members";

export * from "@upstream/lib/company-members";

/** No list offers an agent that this person cannot give work to. */
export function isAgentTaskTarget(agent: Parameters<typeof upstreamIsAgentTaskTarget>[0] & { id?: string }) {
  return upstreamIsAgentTaskTarget(agent) && !isOffLimits(agent.id);
}
