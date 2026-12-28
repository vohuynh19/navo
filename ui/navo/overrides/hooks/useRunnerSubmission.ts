import { isOffLimits } from "@navo/everything/assistant";
import { useRunnerSubmission as upstream } from "@upstream/hooks/useRunnerSubmission";

export * from "@upstream/hooks/useRunnerSubmission";

/** A comment does not start an agent this person may not use, so the page must not say the agent is getting ready. */
export const useRunnerSubmission: typeof upstream = (input) =>
  upstream({ ...input, blocked: input.blocked || isOffLimits(input.agentId ?? undefined) });
