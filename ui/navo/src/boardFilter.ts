import { useCompany } from "@/context/CompanyContext";
import { useSearchParams } from "@/lib/router";
import { useBoardRef, useBoards } from "./lib/ui";

export const BOARDS_PARAM = "boards";
const ALL = "all";
const HIDDEN = "-";

/**
 * Which boards the Tasks page shows. `?boards=marketing,ke-toan` shows two,
 * `?boards=-cskh` shows all but one, so a view can be shared as a link. The
 * last choice is kept on this device for the next plain visit.
 */
export function useBoardFilter() {
  const { selectedCompanyId } = useCompany();
  const [params, setParams] = useSearchParams();
  const boards = useBoards();
  const boardRef = useBoardRef();
  const storageKey = `navo:boards:${selectedCompanyId}`;

  const entries = (params.get(BOARDS_PARAM) ?? read(storageKey) ?? ALL).split(",");
  // A board that was deleted or renamed drops out instead of emptying the page.
  const pick = (hidden: boolean) => boards.filter((board) => entries.includes((hidden ? HIDDEN : "") + boardRef(board)));
  const only = pick(false);
  const hidden = only.length ? [] : pick(true);

  const save = (refs: string[]) => {
    const value = refs.join(",") || ALL;
    try { localStorage.setItem(storageKey, value); } catch { /* The address still carries the choice. */ }
    setParams((current) => { const next = new URLSearchParams(current); next.set(BOARDS_PARAM, value); return next; });
  };
  const without = (list: typeof boards, id: string) => list.filter((board) => board.id !== id);
  const saveOnly = (list: typeof boards) => save(list.map(boardRef));
  const saveHidden = (list: typeof boards) => save(list.map((board) => HIDDEN + boardRef(board)));

  return {
    only, hidden,
    /** A task without a board shows unless specific boards were picked. */
    shows: (boardId: string | null | undefined) => (only.length ? only.some((board) => board.id === boardId) : !hidden.some((board) => board.id === boardId)),
    showAll: () => save([]),
    toggle: (board: (typeof boards)[number]) => {
      if (hidden.includes(board)) saveHidden(without(hidden, board.id));
      else saveOnly(only.includes(board) ? without(only, board.id) : [...only, board]);
    },
    hide: (board: (typeof boards)[number]) => (only.length ? saveOnly(without(only, board.id)) : saveHidden([...hidden, board])),
  };
}

function read(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
