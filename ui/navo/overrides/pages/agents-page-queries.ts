import { useMemo } from "react";
import { useAssistants } from "@navo/everything/assistant";
import type { OrgNode } from "@/api/agents";
import { useAgentsPageQueries as useUpstreamQueries } from "@upstream/pages/agents-page-queries";

export * from "@upstream/pages/agents-page-queries";

/** Takes agents out of the chart. Whoever works under one moves up to its place. */
const without = (tree: OrgNode[], hidden: string[]): OrgNode[] => tree.flatMap((node) => {
  const reports = without(node.reports, hidden);
  return hidden.includes(node.id) ? reports : [{ ...node, reports }];
});

const waiting = <Query,>(query: Query): Query => ({ ...query, data: undefined, status: "pending", isPending: true, isLoading: true, isSuccess: false });

/** An employee's team page leaves out agents they cannot use: shared ones they were not given, and other people's assistants. */
export function useAgentsPageQueries(...args: Parameters<typeof useUpstreamQueries>): ReturnType<typeof useUpstreamQueries> {
  const found = useUpstreamQueries(...args);
  const { data: assistants, isPending } = useAssistants();
  const agents = found.agentsQuery.data;
  const tree = found.orgTree;
  return useMemo(() => {
    if (isPending) return { ...found, orgTree: undefined, agentsQuery: waiting(found.agentsQuery), orgTreeQuery: waiting(found.orgTreeQuery) };
    const hidden = assistants && !assistants.runsCompany ? [...assistants.closed, ...assistants.others] : [];
    if (!hidden.length) return found;
    const orgTree = tree && without(tree, hidden);
    return {
      ...found, orgTree,
      agentsQuery: { ...found.agentsQuery, data: agents?.filter((agent) => !hidden.includes(agent.id)) } as typeof found.agentsQuery,
      orgTreeQuery: { ...found.orgTreeQuery, data: orgTree } as typeof found.orgTreeQuery,
    };
    // `found` is a new object each time; the lists are what matters to the page.
  }, [found, assistants, isPending, agents, tree]);
}
