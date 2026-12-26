import { useLocation } from "@/lib/router";
import { useBoardFilter } from "@navo/boardFilter";
import { routeRoot } from "@navo/nav";
import { useTaskListCollection as useUpstreamCollection } from "@upstream/hooks/useTaskListCollection";

export * from "@upstream/hooks/useTaskListCollection";

/** On the Tasks page the chosen boards narrow what Paperclip's list and board work with; its own filters stay on top. */
export function useTaskListCollection(options: Parameters<typeof useUpstreamCollection>[0]): ReturnType<typeof useUpstreamCollection> {
  const { pathname } = useLocation();
  const { shows } = useBoardFilter();
  return useUpstreamCollection(routeRoot(pathname) === "issues" ? { ...options, items: options.items.filter((item) => shows(item.issue.projectId)) } : options);
}
