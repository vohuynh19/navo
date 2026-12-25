import { useCoordinatorWorkspaceEnabled } from "@/hooks/useCoordinatorWorkspaceEnabled";
import { useSearchParams } from "@/lib/router";
import { Approve } from "@navo/Approve";
import { WhatNeedsMe as UpstreamWhatNeedsMe } from "@upstream/pages/WhatNeedsMe";

export * from "@upstream/pages/WhatNeedsMe";

/** History, waiting, archive and filtered views are Paperclip's own; the default view approves one card at a time. */
export function WhatNeedsMe() {
  const { enabled } = useCoordinatorWorkspaceEnabled();
  const [params] = useSearchParams();
  const upstreamView = ["folder", "view", "for", "decisionId"].some((key) => params.get(key));
  return enabled && !upstreamView ? <Approve /> : <UpstreamWhatNeedsMe />;
}
