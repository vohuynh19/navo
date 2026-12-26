import { useCompany } from "@/context/CompanyContext";
import { useCoordinatorWorkspaceEnabled } from "@/hooks/useCoordinatorWorkspaceEnabled";
import { Navigate, useLocation } from "@/lib/router";
import { normalizeTaskViewKey, taskView } from "@/lib/task-views";
import { BoardFilter } from "@navo/BoardTabs";
import { preferBoardView } from "@navo/lib/ui";
import { WithPeek } from "@navo/Peek";
import { Issues as UpstreamIssues } from "@upstream/pages/Issues";

export * from "@upstream/pages/Issues";

export function Issues() {
  const { selectedCompanyId } = useCompany();
  const { userId, loaded } = useCoordinatorWorkspaceEnabled();
  const { search } = useLocation();
  // A bare link opens every task on the board; a saved or shared view keeps its own address.
  if (!search) return <Navigate to="/issues?view=all" replace />;
  if (selectedCompanyId && userId) {
    preferBoardView(JSON.stringify(["paperclip:coordinator-task-layout:v1", selectedCompanyId, userId]), "board");
  }
  // "Mine" and the other personal views are Paperclip's inbox, which boards do not narrow.
  const view = normalizeTaskViewKey(new URLSearchParams(search).get("view"));
  return (
    <WithPeek className="navo-board-page">
      {view && taskView(view).surface === "inbox" ? null : <BoardFilter />}
      {loaded ? <UpstreamIssues key={userId ?? "guest"} /> : null}
    </WithPeek>
  );
}
