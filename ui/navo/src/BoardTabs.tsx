import { Plus } from "lucide-react";
import { useDialogActions } from "@/context/DialogContext";
import { Link } from "@/lib/router";
import { cn } from "@/lib/utils";
import { useBoardRef, useBoards } from "./lib/ui";

/** Every board of the company, one tap apart. `activeId` is null for "all boards". */
export function BoardTabs({ activeId }: { activeId: string | null }) {
  const boards = useBoards();
  const boardRef = useBoardRef();
  const { openNewProject } = useDialogActions();
  const tab = (active: boolean) => cn("navo-tab", active && "navo-tab-active");
  return (
    <nav className="navo-tabs" aria-label="Bảng">
      <Link to="/issues?view=all" className={tab(activeId === null)} aria-current={activeId === null ? "page" : undefined}>Tất cả</Link>
      {boards.map((board) => (
        <Link key={board.id} to={`/projects/${boardRef(board)}/issues`} className={tab(board.id === activeId)} aria-current={board.id === activeId ? "page" : undefined}>
          <span className="navo-dot" style={{ backgroundColor: board.color ?? "var(--muted-foreground)" }} aria-hidden="true" />
          {board.name}
        </Link>
      ))}
      <button type="button" className="navo-tab" onClick={openNewProject} aria-label="Thêm bảng"><Plus className="size-4" /></button>
    </nav>
  );
}
