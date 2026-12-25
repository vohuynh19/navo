import { useCompany } from "@/context/CompanyContext";
import { useCoordinatorWorkspaceEnabled } from "@/hooks/useCoordinatorWorkspaceEnabled";
import { Navigate, useLocation } from "@/lib/router";
import { BoardTabs } from "@navo/BoardTabs";
import { preferBoardView } from "@navo/lib/ui";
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
  return (
    <div className="navo-board-page">
      <BoardTabs activeId={null} />
      {loaded ? <UpstreamIssues key={userId ?? "guest"} /> : null}
    </div>
  );
}
