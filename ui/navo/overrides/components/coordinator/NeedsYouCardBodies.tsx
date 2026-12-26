import type { ComponentProps } from "react";
import { BlockedTaskCardBody as UpstreamBody } from "@upstream/components/coordinator/NeedsYouCardBodies";
import { issueFilterLabel } from "@/lib/issue-filters";

export * from "@upstream/components/coordinator/NeedsYouCardBodies";

/** Paperclip prints the status code as a word on this card, so it is named here. */
export function BlockedTaskCardBody({ item, ...rest }: ComponentProps<typeof UpstreamBody>) {
  const status = item.subject.status;
  return <UpstreamBody {...rest} item={status ? { ...item, subject: { ...item.subject, status: issueFilterLabel(status) } } : item} />;
}
