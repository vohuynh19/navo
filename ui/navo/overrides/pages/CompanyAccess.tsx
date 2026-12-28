import { AgentAccess } from "@navo/access/AgentAccess";
import { useSearchParams } from "@/lib/router";
import { CompanyAccess as UpstreamCompanyAccess } from "@upstream/pages/CompanyAccess";

export * from "@upstream/pages/CompanyAccess";

/** Members and their roles, then which shared agents each employee may use. */
export function CompanyAccess() {
  const [params] = useSearchParams();
  return <><UpstreamCompanyAccess />{params.get("tab") === "invites" ? null : <AgentAccess />}</>;
}
