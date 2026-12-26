import { LOCALE } from "@navo/lib/language";
import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import type { CompactIssue, Issue } from "@paperclipai/shared";
import { costsApi } from "@/api/costs";
import { dashboardApi } from "@/api/dashboard";
import { issuesApi } from "@/api/issues";
import { routinesApi } from "@/api/routines";
import { MarkdownBody } from "@/components/MarkdownBody";
import { StatusIcon } from "@/components/StatusIcon";
import { useCompany } from "@/context/CompanyContext";
import { useCoordinatorWorkspaceEnabled } from "@/hooks/useCoordinatorWorkspaceEnabled";
import { coordinatorCardTitle } from "@/lib/coordinator-attention";
import { queryKeys } from "@/lib/queryKeys";
import { Link } from "@/lib/router";
import { formatCents } from "@/lib/utils";
import { useApprovalQueue } from "../Approve";
import { useBoards } from "../lib/ui";
import { useApprovalCount } from "../Rail";
import type { Block, ChartSource, Metric, Point } from "./spec";

const OPEN = ["backlog", "todo", "in_progress", "in_review", "blocked"];
const STATUS_NAME: Record<string, string> = { backlog: "Chờ xếp lịch", todo: "Cần làm", in_progress: "Đang làm", in_review: "Chờ duyệt", blocked: "Bị kẹt", done: "Xong", cancelled: "Đã huỷ" };

function useCompanyId() {
  return useCompany().selectedCompanyId ?? "";
}
function useDashboard() {
  const companyId = useCompanyId();
  return useQuery({ queryKey: queryKeys.dashboard(companyId), queryFn: () => dashboardApi.summary(companyId), enabled: !!companyId });
}
function useTasks(enabled = true) {
  const companyId = useCompanyId();
  return useQuery({
    queryKey: [...queryKeys.issues.list(companyId), "navo-page"],
    queryFn: () => issuesApi.listAll(companyId, { projection: "index", includeRoutineExecutions: true, includeAgentCreatedTasks: true }),
    enabled: !!companyId && enabled,
    staleTime: 30_000,
  });
}
function monthStart() {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
}

export function BlockView({ block }: { block: Block }) {
  switch (block.type) {
    case "approvals": return <Approvals limit={block.limit} />;
    case "tasks": return <Tasks block={block} />;
    case "metrics": return <Metrics items={block.items} />;
    case "chart": return block.source ? <LiveChart source={block.source} /> : <Chart points={block.points} unit={block.unit} />;
    case "table": return (
      <div className="overflow-x-auto"><table className="navo-table">
        <thead><tr>{block.columns.map((column, index) => <th key={index}>{column}</th>)}</tr></thead>
        <tbody>{block.rows.map((row, index) => <tr key={index}>{row.map((cell, column) => <td key={column}>{cell}</td>)}</tr>)}</tbody>
      </table></div>
    );
    case "note": return <MarkdownBody>{block.text}</MarkdownBody>;
    case "routines": return <Routines limit={block.limit} />;
  }
}

const Quiet = ({ children }: { children: ReactNode }) => <p className="py-3 text-sm text-muted-foreground">{children}</p>;

function Row({ to, icon, title, side }: { to: string; icon?: ReactNode; title: string; side?: ReactNode }) {
  return (
    <Link to={to} className="navo-row">
      {icon}<span className="min-w-0 flex-1 truncate">{title}</span>
      {side ? <span className="shrink-0 text-xs text-muted-foreground">{side}</span> : null}
    </Link>
  );
}

function Approvals({ limit }: { limit: number }) {
  const { items, ready } = useApprovalQueue();
  if (!ready) return <Quiet>…</Quiet>;
  if (!items.length) return <Quiet>Không còn gì chờ bạn duyệt</Quiet>;
  return <>{items.slice(0, limit).map((item) => <Row key={item.id} to="/decisions" title={coordinatorCardTitle(item)} side={item.project?.name ?? "Chung"} />)}</>;
}

function Tasks({ block }: { block: Extract<Block, { type: "tasks" }> }) {
  const { userId } = useCoordinatorWorkspaceEnabled();
  const boards = useBoards();
  const tasks = useTasks();
  const same = (a: string | undefined, b: string) => a?.trim().toLocaleLowerCase("vi") === b.trim().toLocaleLowerCase("vi");
  const rows = ((tasks.data ?? []) as (Issue | CompactIssue)[]).filter((issue) => (
    (!block.mine || issue.assigneeUserId === userId)
    && (block.status.length ? block.status : OPEN).includes(issue.status)
    && (!block.board || boards.some((board) => board.id === issue.projectId && same(block.board, board.name)))
    && (!block.label || (issue.labels ?? []).some((label) => same(block.label, label.name)))
  )).sort((a, b) => Date.parse(String(b.updatedAt)) - Date.parse(String(a.updatedAt)));
  if (!tasks.isSuccess) return <Quiet>…</Quiet>;
  if (!rows.length) return <Quiet>Không có việc nào</Quiet>;
  return <>{rows.slice(0, block.limit).map((issue) => (
    <Row key={issue.id} to={`/issues/${issue.identifier ?? issue.id}`} icon={<StatusIcon status={issue.status} />} title={issue.title}
      side={boards.find((board) => board.id === issue.projectId)?.name ?? "Chung"} />
  ))}</>;
}

function Routines({ limit }: { limit: number }) {
  const companyId = useCompanyId();
  const routines = useQuery({ queryKey: queryKeys.routines.list(companyId), queryFn: () => routinesApi.list(companyId), enabled: !!companyId });
  if (!routines.isSuccess) return <Quiet>…</Quiet>;
  if (!routines.data.length) return <Quiet>Chưa có quy trình</Quiet>;
  return <>{routines.data.slice(0, limit).map((routine) => {
    const next = routine.triggers?.map((trigger) => trigger.nextRunAt).filter(Boolean).sort()[0];
    return <Row key={routine.id} to={`/routines/${routine.id}`} title={routine.title}
      side={next ? new Date(next).toLocaleString(LOCALE, { weekday: "short", hour: "2-digit", minute: "2-digit" }) : null} />;
  })}</>;
}

function Metrics({ items }: { items: Metric[] }) {
  const dashboard = useDashboard();
  const approvals = useApprovalCount();
  const live = (item: Metric) => {
    const data = dashboard.data;
    if (item.source === "approvals") return String(approvals);
    if (!data) return "…";
    switch (item.source) {
      case "tasks.open": return String(data.tasks.open);
      case "tasks.in_progress": return String(data.tasks.inProgress);
      case "tasks.blocked": return String(data.tasks.blocked);
      case "tasks.done": return String(data.tasks.done);
      case "agents.active": return String(data.agents.active);
      case "agents.running": return String(data.agents.running);
      case "cost.month": return formatCents(data.costs.monthSpendCents);
      default: return "";
    }
  };
  return (
    <dl className="navo-metrics">
      {items.map((item, index) => (
        <div key={index}>
          <dd>{item.source ? live(item) : item.value}</dd>
          <dt>{item.label}{item.note ? <span> · {item.note}</span> : null}</dt>
        </div>
      ))}
    </dl>
  );
}

function LiveChart({ source }: { source: ChartSource }) {
  const companyId = useCompanyId();
  const boards = useBoards();
  const cost = source.startsWith("cost_");
  const dashboard = useDashboard();
  const tasks = useTasks(source.startsWith("tasks_"));
  const from = monthStart();
  const costs = useQuery({
    queryKey: ["navo", source, companyId, from],
    enabled: !!companyId && cost,
    queryFn: async (): Promise<Point[]> => (source === "cost_by_agent"
      ? (await costsApi.byAgent(companyId, from)).map((row) => ({ label: row.agentName ?? "Khác", value: row.costCents / 100 }))
      : (await costsApi.byProject(companyId, from)).map((row) => ({ label: row.projectName ?? "Chung", value: row.costCents / 100 }))),
  });
  if (source === "runs_by_day") {
    const days = dashboard.data?.runActivity ?? [];
    return <Chart columns points={days.map((day) => ({ label: day.date.slice(5).split("-").reverse().map(Number).join("/"), value: day.succeeded + day.failed }))} />;
  }
  if (cost) return <Chart points={(costs.data ?? []).filter((point) => point.value > 0)} unit="$" />;
  const rows = tasks.data ?? [];
  if (source === "tasks_by_status") {
    return <Chart points={[...OPEN, "done"].map((status) => ({ label: STATUS_NAME[status]!, value: rows.filter((issue) => issue.status === status).length }))} />;
  }
  const open = rows.filter((issue) => OPEN.includes(issue.status));
  const points = boards.map((board) => ({ label: board.name, value: open.filter((issue) => issue.projectId === board.id).length }));
  const loose = open.filter((issue) => !issue.projectId).length;
  return <Chart points={loose ? [...points, { label: "Chưa có bảng", value: loose }] : points} />;
}

/** One ink, no legend: the numbers are written out, so colour carries nothing. */
function Chart({ points, unit, columns = points.length > 8 }: { points: Point[]; unit?: string; columns?: boolean }) {
  if (!points.some((point) => point.value !== 0)) return <Quiet>Chưa có số liệu</Quiet>;
  const max = Math.max(...points.map((point) => Math.abs(point.value)));
  const show = (value: number) => (unit === "$" ? value.toLocaleString("en-US", { style: "currency", currency: "USD" }) : `${value.toLocaleString(LOCALE)}${unit ? ` ${unit}` : ""}`);
  const size = (value: number) => `${(Math.abs(value) / max) * 100}%`;
  if (columns) {
    return (
      <div className="navo-columns" role="img" aria-label={points.map((point) => `${point.label}: ${show(point.value)}`).join(", ")}>
        {points.map((point, index) => (
          <div key={index} title={`${point.label}: ${show(point.value)}`}>
            <span style={{ height: size(point.value) }} />
            <small>{index % Math.ceil(points.length / 7) === 0 ? point.label : ""}</small>
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="navo-bars">
      {points.map((point, index) => (
        <div key={index}><span>{point.label}</span><i><b style={{ width: size(point.value) }} /></i><span className="tabular-nums">{show(point.value)}</span></div>
      ))}
    </div>
  );
}
