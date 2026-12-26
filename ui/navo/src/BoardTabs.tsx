import type { Project } from "@paperclipai/shared";
import { EyeOff, Plus, Settings2 } from "lucide-react";
import { useDialogActions } from "@/context/DialogContext";
import { Link } from "@/lib/router";
import { cn } from "@/lib/utils";
import { BOARDS_PARAM, useBoardFilter } from "./boardFilter";
import { useBoardRef, useBoards } from "./lib/ui";

const tab = (active: boolean) => cn("navo-tab", active && "navo-tab-active");
const Dot = ({ board }: { board: Project }) => <span className="navo-dot" style={{ backgroundColor: board.color ?? "var(--muted-foreground)" }} aria-hidden="true" />;

function AddBoard() {
  const { openNewProject } = useDialogActions();
  return <button type="button" className="navo-tab" onClick={openNewProject} aria-label="Thêm bảng"><Plus className="size-4" /></button>;
}

/** On the Tasks page every board is a switch: pick several, or hide the ones in the way. */
export function BoardFilter() {
  const boards = useBoards();
  const boardRef = useBoardRef();
  const { only, hidden, showAll, toggle, hide } = useBoardFilter();
  const single = only.length === 1 ? only[0] : undefined;
  return (
    <div className="navo-tabs" role="group" aria-label="Bảng">
      <button type="button" className={tab(!only.length && !hidden.length)} aria-pressed={!only.length && !hidden.length} onClick={showAll}>Tất cả</button>
      {boards.map((board) => {
        const picked = only.includes(board);
        const off = hidden.includes(board);
        // Touch has no hover for the eye, so a second tap on a picked board hides it.
        const press = () => (picked && only.length === 1 && window.matchMedia("(hover: none)").matches ? (showAll(), hide(board)) : toggle(board));
        return (
          <span key={board.id} className={cn(tab(picked), "navo-switch", off && "navo-switch-off")} data-navo-board={boardRef(board)}>
            <button type="button" aria-pressed={picked} onClick={press} aria-label={off ? `Hiện lại ${board.name}` : board.name}><Dot board={board} />{board.name}</button>
            {off ? <EyeOff className="size-3.5" aria-hidden="true" /> : <button type="button" className="navo-hide" onClick={() => hide(board)} aria-label={`Ẩn ${board.name}`} title={`Ẩn ${board.name}`}><EyeOff className="size-3.5" /></button>}
          </span>
        );
      })}
      {single ? <Link to={`/projects/${boardRef(single)}/configuration`} className="navo-tab" aria-label="Cài đặt bảng" title="Cài đặt bảng"><Settings2 className="size-4" /></Link> : null}
      <AddBoard />
    </div>
  );
}

/** Inside one board, the others are one tap away. */
export function BoardTabs({ activeId }: { activeId: string | null }) {
  const boards = useBoards();
  const boardRef = useBoardRef();
  return (
    <nav className="navo-tabs" aria-label="Bảng">
      <Link to={`/issues?view=all&${BOARDS_PARAM}=all`} className={tab(false)}>Tất cả</Link>
      {boards.map((board) => (
        <Link key={board.id} to={`/projects/${boardRef(board)}/issues`} className={tab(board.id === activeId)} aria-current={board.id === activeId ? "page" : undefined}><Dot board={board} />{board.name}</Link>
      ))}
      <AddBoard />
    </nav>
  );
}
