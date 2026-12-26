import { LOCALE } from "@navo/lib/language";
import { useMemo, useState } from "react";
import {
  DndContext, DragOverlay, MouseSensor, TouchSensor, useDroppable, useSensor, useSensors,
  type DragEndEvent, type DragStartEvent,
} from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useQuery } from "@tanstack/react-query";
import { MessageSquare, Plus } from "lucide-react";
import type { Issue, IssueDisplayStatus, Project } from "@paperclipai/shared";
import { AgentAvatar } from "@/components/AgentAvatar";
import { StatusIcon } from "@/components/StatusIcon";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useCompany } from "@/context/CompanyContext";
import { useDialogActions } from "@/context/DialogContext";
import { ANALYTICS_WORK_CONTENT_CLASS } from "@/lib/analytics/privacy";
import { buildCompanyUserProfileMap } from "@/lib/company-members";
import { companyUserDirectoryQueryOptions } from "@/lib/companyUserDirectoryQuery";
import { collectSubtreeLiveCounts } from "@/lib/liveIssueIds";
import { Link, useParams } from "@/lib/router";
import { cn } from "@/lib/utils";
import { useBoardFilter } from "@navo/boardFilter";
import { useBoardRef, useBoards } from "@navo/lib/ui";
import {
  boardStatuses, KANBAN_COLUMN_INITIAL_VISIBLE_LIMIT, KANBAN_COLUMN_REVEAL_INCREMENT, resolveKanbanTargetStatus,
} from "@upstream/components/KanbanBoard";

export * from "@upstream/components/KanbanBoard";

const LABELS: Record<IssueDisplayStatus, string> = {
  backlog: "Chờ xếp lịch",
  todo: "Cần làm",
  in_progress: "Đang làm",
  monitoring: "Đang theo dõi",
  in_review: "Chờ duyệt",
  blocked: "Bị kẹt",
  done: "Xong",
  cancelled: "Đã huỷ",
};
/** Shown only when they hold something, so a normal board stays short. */
const OPTIONAL: ReadonlySet<IssueDisplayStatus> = new Set(["monitoring", "cancelled"]);

interface BoardAgent { id: string; name: string }
type BoardProject = Pick<Project, "name" | "color">;

interface KanbanBoardProps {
  issues: Issue[];
  agents?: BoardAgent[];
  projectById?: ReadonlyMap<string, BoardProject>;
  showProjects?: boolean;
  liveIssueIds?: Set<string>;
  compactCards?: boolean;
  collapsedStatuses?: string[];
  initialVisibleCount?: number;
  revealIncrement?: number;
  showOverflowFades?: boolean;
  onUpdateIssue: (id: string, data: Record<string, unknown>) => void;
}

interface Person { key: string; name: string; agent?: BoardAgent; image?: string | null }

/** Paperclip has one assignee per task. The others on a card are people it already records: reviewer and requester. */
function peopleOn(issue: Issue, agents: ReadonlyMap<string, BoardAgent>, users: ReadonlyMap<string, { label: string; image: string | null }>): Person[] {
  const people = new Map<string, Person>();
  const addAgent = (id: string | null | undefined) => {
    const agent = id ? agents.get(id) : undefined;
    if (agent) people.set(`a:${agent.id}`, { key: `a:${agent.id}`, name: agent.name, agent });
  };
  const addUser = (id: string | null | undefined) => {
    const user = id ? users.get(id) : undefined;
    if (id && user) people.set(`u:${id}`, { key: `u:${id}`, name: user.label, image: user.image });
  };
  addAgent(issue.assigneeAgentId);
  addUser(issue.assigneeUserId);
  if (issue.executionState?.currentParticipant) {
    addAgent(issue.executionState.currentParticipant.agentId);
    addUser(issue.executionState.currentParticipant.userId);
  }
  addUser(issue.responsibleUserId);
  return [...people.values()];
}

function PersonAvatar({ person }: { person: Person }) {
  return (
    <span title={person.name} className="navo-person">
      {person.agent ? <AgentAvatar agent={person.agent} size={24} /> : (
        <Avatar size="sm">
          {person.image ? <AvatarImage src={person.image} alt="" /> : null}
          <AvatarFallback>{person.name.slice(0, 2).toUpperCase()}</AvatarFallback>
        </Avatar>
      )}
    </span>
  );
}

function shortDate(value: Date | string | null | undefined) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toLocaleDateString(LOCALE, { day: "numeric", month: "numeric" });
}

interface CardContext {
  agents: ReadonlyMap<string, BoardAgent>;
  users: ReadonlyMap<string, { label: string; image: string | null }>;
  projects: ReadonlyMap<string, BoardProject>;
  children: ReadonlyMap<string, { done: number; total: number }>;
  live: ReadonlySet<string>;
  subtreeLive: ReadonlyMap<string, number>;
  compact: boolean;
}

function CardBody({ issue, context }: { issue: Issue; context: CardContext }) {
  const project = issue.projectId ? context.projects.get(issue.projectId) : undefined;
  const progress = context.children.get(issue.id);
  const people = peopleOn(issue, context.agents, context.users);
  const live = context.live.has(issue.id) || (context.subtreeLive.get(issue.id) ?? 0) > 0;
  const date = shortDate(issue.lastActivityAt ?? issue.updatedAt);
  return (
    <>
      <p className={cn("navo-card-title", ANALYTICS_WORK_CONTENT_CLASS)}>{issue.title}</p>
      {!context.compact && issue.description ? <p className={cn("navo-card-text", ANALYTICS_WORK_CONTENT_CLASS)}>{issue.description}</p> : null}
      <div className="flex flex-wrap items-center gap-1.5">
        {/* The team a task belongs to is always readable from outside. */}
        <span className="navo-tag" style={{ "--tag": project?.color ?? "#6b7280" } as React.CSSProperties}><i />{project?.name ?? "Chung"}</span>
        {(issue.labels ?? []).slice(0, 2).map((label) => (
          <span key={label.id} className="navo-tag navo-tag-plain" style={{ "--tag": label.color } as React.CSSProperties}><i />{label.name}</span>
        ))}
        {issue.isUnreadForMe ? <span className="navo-chip ml-auto" title="Có tin mới"><MessageSquare className="size-3" />{issue.unreadMessageCount || null}</span> : null}
      </div>
      {progress ? (
        <div className="flex items-center gap-2.5 text-xs text-muted-foreground tabular-nums">
          <span className="navo-progress"><span style={{ width: `${(progress.done / progress.total) * 100}%` }} /></span>{progress.done}/{progress.total}
        </div>
      ) : null}
      <div className="flex min-h-6 items-center gap-2">
        {date ? <span className="navo-chip">{date}</span> : null}
        {live ? <span className="navo-chip"><span className="navo-live" />Đang chạy</span> : null}
        <span className="ml-auto flex -space-x-1.5">{people.slice(0, 3).map((person) => <PersonAvatar key={person.key} person={person} />)}</span>
      </div>
    </>
  );
}

function BoardCard({ issue, context }: { issue: Issue; context: CardContext }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: issue.id, data: { issue } });
  return (
    <div ref={setNodeRef} data-issue-row-details={issue.id} data-navo-card={issue.identifier ?? issue.id} {...attributes} {...listeners}
      style={{ transform: CSS.Transform.toString(transform), transition }} className={cn("navo-card", isDragging && "opacity-30")}>
      <Link to={`/issues/${issue.identifier ?? issue.id}`} disableIssueQuicklook draggable={false} className="navo-card-link"
        onClick={(event) => { if (isDragging) event.preventDefault(); }}>
        <CardBody issue={issue} context={context} />
      </Link>
    </div>
  );
}

function Column({ status, issues, context, visible, onMore, onAdd }: {
  status: IssueDisplayStatus; issues: Issue[]; context: CardContext; visible: number; onMore: () => void; onAdd?: () => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: status, disabled: status === "monitoring" });
  const shown = issues.slice(0, visible);
  const hidden = issues.length - shown.length;
  return (
    <section className="navo-column" data-navo-column={status} aria-label={LABELS[status]}>
      <header className="navo-column-head"><StatusIcon status={status} /><h2>{LABELS[status]}</h2><span>{issues.length || null}</span></header>
      <div ref={setNodeRef} className={cn("navo-tray", isOver && "navo-tray-over", (status === "done" || status === "cancelled") && "navo-tray-quiet")}>
        <SortableContext items={shown.map((issue) => issue.id)} strategy={verticalListSortingStrategy}>
          {shown.map((issue) => <BoardCard key={issue.id} issue={issue} context={context} />)}
        </SortableContext>
        {hidden > 0 ? <button type="button" className="navo-add" onClick={onMore}>Còn {hidden} việc</button> : null}
        {onAdd ? <button type="button" className="navo-add" onClick={onAdd}><Plus className="size-4" />Thêm việc</button> : null}
      </div>
    </section>
  );
}

export function KanbanBoard({
  issues, agents, projectById, liveIssueIds, compactCards = false, collapsedStatuses = [],
  initialVisibleCount = KANBAN_COLUMN_INITIAL_VISIBLE_LIMIT, revealIncrement = KANBAN_COLUMN_REVEAL_INCREMENT, onUpdateIssue,
}: KanbanBoardProps) {
  const { selectedCompanyId } = useCompany();
  const { openNewIssue } = useDialogActions();
  const { projectId: routeBoard } = useParams<{ projectId?: string }>();
  const boards = useBoards();
  const boardRef = useBoardRef();
  const { only } = useBoardFilter();
  const { data: directory } = useQuery(companyUserDirectoryQueryOptions(selectedCompanyId));
  const [dragging, setDragging] = useState<string | null>(null);
  const [extra, setExtra] = useState<Record<string, number>>({});
  // Touch needs a hold, so a swipe still scrolls the board.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
  );

  const columns = useMemo(() => {
    const byStatus = new Map<IssueDisplayStatus, Issue[]>(boardStatuses.map((status) => [status, []]));
    for (const issue of issues) byStatus.get(issue.displayStatus ?? issue.status)?.push(issue);
    return byStatus;
  }, [issues]);
  const children = useMemo(() => {
    const counts = new Map<string, { done: number; total: number }>();
    for (const issue of issues) {
      if (!issue.parentId || issue.status === "cancelled") continue;
      const entry = counts.get(issue.parentId) ?? { done: 0, total: 0 };
      entry.total += 1;
      if (issue.status === "done") entry.done += 1;
      counts.set(issue.parentId, entry);
    }
    return counts;
  }, [issues]);
  const context: CardContext = {
    agents: useMemo(() => new Map((agents ?? []).map((agent) => [agent.id, agent])), [agents]),
    users: useMemo(() => buildCompanyUserProfileMap(directory?.users), [directory?.users]),
    projects: useMemo<ReadonlyMap<string, BoardProject>>(() => new Map<string, BoardProject>([...(projectById ?? []), ...boards.map((board) => [board.id, board] as const)]), [projectById, boards]),
    children,
    live: useMemo(() => liveIssueIds ?? new Set<string>(), [liveIssueIds]),
    subtreeLive: useMemo(() => collectSubtreeLiveCounts(issues, liveIssueIds ?? new Set<string>()), [issues, liveIssueIds]),
    compact: compactCards,
  };
  const currentBoard = routeBoard ? boards.find((board) => board.id === routeBoard || boardRef(board) === routeBoard) : only.length === 1 ? only[0] : undefined;
  const collapsed = new Set(collapsedStatuses);
  const active = dragging ? issues.find((issue) => issue.id === dragging) : undefined;

  const drop = (event: DragEndEvent) => {
    setDragging(null);
    const issue = issues.find((entry) => entry.id === event.active.id);
    if (!issue || !event.over) return;
    const target = resolveKanbanTargetStatus(String(event.over.id), issues);
    if (target && target !== issue.status) onUpdateIssue(issue.id, { status: target });
  };

  return (
    <DndContext sensors={sensors} onDragStart={(event: DragStartEvent) => setDragging(String(event.active.id))} onDragCancel={() => setDragging(null)} onDragEnd={drop}>
      <div className="navo-board" role="group" aria-label="Bảng công việc">
        {boardStatuses.filter((status) => {
          const count = columns.get(status)?.length ?? 0;
          return count > 0 || (!OPTIONAL.has(status) && !collapsed.has(status));
        }).map((status) => (
          <Column key={status} status={status} issues={columns.get(status) ?? []} context={context}
            visible={initialVisibleCount + (extra[status] ?? 0)}
            onMore={() => setExtra((current) => ({ ...current, [status]: (current[status] ?? 0) + revealIncrement }))}
            onAdd={["backlog", "todo"].includes(status) ? () => openNewIssue({ status, ...(currentBoard ? { projectId: currentBoard.id } : {}) }) : undefined} />
        ))}
      </div>
      <DragOverlay>{active ? <div className="navo-card navo-card-lifted"><div className="navo-card-link"><CardBody issue={active} context={context} /></div></div> : null}</DragOverlay>
    </DndContext>
  );
}
