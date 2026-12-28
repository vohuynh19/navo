import type { ComponentProps } from "react";
import { PrimaryAgentCrownButton as UpstreamCrown, usePrimaryAgentPresentation } from "@upstream/components/primary-agent/PrimaryAgentPresentation";

export * from "@upstream/components/primary-agent/PrimaryAgentPresentation";

/** People make their assistant in Everything instead of picking a shared agent, so only the assistant itself has a crown. */
export function PrimaryAgentCrownButton(props: ComponentProps<typeof UpstreamCrown>) {
  const primary = usePrimaryAgentPresentation(props.agent.companyId);
  return primary?.primaryAgentId === props.agent.id ? <UpstreamCrown {...props} /> : null;
}
