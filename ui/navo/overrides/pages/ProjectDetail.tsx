import { useCompany } from "@/context/CompanyContext";
import { useParams } from "@/lib/router";
import { BoardTabs } from "@navo/BoardTabs";
import { preferBoardView, useBoardRef, useBoards } from "@navo/lib/ui";
import { WithPeek } from "@navo/Peek";
import { ProjectDetail as UpstreamProjectDetail } from "@upstream/pages/ProjectDetail";

export * from "@upstream/pages/ProjectDetail";

export function ProjectDetail() {
  const { selectedCompanyId } = useCompany();
  const { projectId } = useParams<{ projectId: string }>();
  const boards = useBoards();
  const boardRef = useBoardRef();
  const active = boards.find((board) => board.id === projectId || boardRef(board) === projectId);
  preferBoardView(selectedCompanyId ? `paperclip:project-issues-view:${selectedCompanyId}` : null, JSON.stringify({ viewMode: "board" }));
  return (
    <WithPeek className="navo-board-page navo-project">
      <BoardTabs activeId={active?.id ?? projectId ?? null} />
      <UpstreamProjectDetail />
    </WithPeek>
  );
}
