import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, MoreHorizontal, Plus } from "lucide-react";
import { AgentAvatar } from "@/components/AgentAvatar";
import { SidebarCompanyMenu } from "@/components/SidebarCompanyMenu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useCompany } from "@/context/CompanyContext";
import { useDialogActions } from "@/context/DialogContext";
import { useCompanyLiveRunsQuery } from "@/hooks/useCompanyLiveRunsQuery";
import { useCoordinatorAttentionCount } from "@/hooks/useCoordinatorAttentionCount";
import { companyAgentsQuery } from "@/lib/company-agents-query";
import { Link, useActiveCompanyPrefix, useLocation } from "@/lib/router";
import { agentRouteRef, cn } from "@/lib/utils";
import { SidebarAccountMenu } from "@upstream/components/SidebarAccountMenu";
import { useAssistant, useAssistants, useIsActive } from "./everything/assistant";
import { LanguageSwitch } from "./lib/language";
import { NavoMark, useBoardRef, useBoards } from "./lib/ui";
import { EVERYTHING, MAIN, MORE, SETTINGS, type NavEntry } from "./nav";

/** Rows a list shows before "see all". */
const SHORT = 6;

/** Paperclip only knows its own route names, so NAVO's own pages carry the company prefix themselves. */
export function useNavHref() {
  const prefix = useActiveCompanyPrefix();
  return (to: string) => (prefix ? `/${prefix}${to}` : to);
}

export function useApprovalCount() {
  const { selectedCompanyId } = useCompany();
  return useCoordinatorAttentionCount(selectedCompanyId);
}

function RailItem({ entry, badge = 0 }: { entry: NavEntry; badge?: number }) {
  const href = useNavHref();
  const active = useIsActive()(entry);
  const Icon = entry.icon;
  return (
    <Link to={href(entry.to)} className={cn("navo-rail-item", active && "navo-rail-active")} aria-current={active ? "page" : undefined}
      aria-label={badge ? `${entry.label}, ${badge} đang chờ` : entry.label}>
      <Icon className="size-5" strokeWidth={1.7} />
      <span className="navo-rail-label">{entry.label}</span>
      {badge ? <span className="navo-badge">{badge > 99 ? "99+" : badge}</span> : null}
    </Link>
  );
}

/**
 * The left side of every screen: Everything first, then the places to work,
 * the AI team and the boards. A narrower window keeps the icons only.
 */
export function Rail() {
  const { openNewIssue } = useDialogActions();
  const isActive = useIsActive();
  const href = useNavHref();
  const waiting = useApprovalCount();
  const [open, setOpen] = useState(false);
  // A chat lights up its agent below, not the menu that also lists all chats.
  const moreActive = !MAIN.some(isActive) && MORE.some((entry) => entry.to !== "/chats" && isActive(entry));
  return (
    <aside className="navo-rail" aria-label="NAVO">
      <div className="navo-rail-top">
        <Link to={href(EVERYTHING.to)} className="navo-logo" aria-label="NAVO"><NavoMark className="size-7" /></Link>
        <button type="button" className="navo-new" onClick={() => openNewIssue()} aria-label="Việc mới" title="Việc mới"><Plus className="size-5" /></button>
      </div>
      <nav className="navo-rail-nav" aria-label="Chính">
        {MAIN.map((entry) => <RailItem key={entry.to} entry={entry} badge={entry === EVERYTHING ? waiting : 0} />)}
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <button type="button" className={cn("navo-rail-item", moreActive && "navo-rail-active")}>
              <MoreHorizontal className="size-5" strokeWidth={1.7} /><span className="navo-rail-label">Thêm</span>
            </button>
          </PopoverTrigger>
          <PopoverContent side="right" align="start" className="grid w-72 grid-cols-2 gap-1 rounded-2xl p-2">
            {MORE.map(({ to, label, icon: Icon }) => (
              <Link key={to} to={href(to)} onClick={() => setOpen(false)} className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm hover:bg-accent">
                <Icon className="size-4 shrink-0 text-muted-foreground" />{label}
              </Link>
            ))}
            <LanguageSwitch className="col-span-2 mt-1" />
          </PopoverContent>
        </Popover>
        <Team />
        <Boards />
      </nav>
      <RailItem entry={SETTINGS} />
      <div className="navo-rail-company"><SidebarCompanyMenu /></div>
      <div className="navo-rail-account"><SidebarAccountMenu /></div>
    </aside>
  );
}

function Section({ title, all, count, children }: { title: string; all: string; count: number; children: ReactNode }) {
  return (
    <section className="navo-rail-section">
      <h2>{title}</h2>
      {children}
      {count > SHORT ? <Link to={all} className="navo-rail-row text-muted-foreground"><ChevronRight className="size-4" />Xem tất cả</Link> : null}
    </section>
  );
}

/** The other agents. Each row opens its chat; a dot means it is working now. */
function Team() {
  const { selectedCompanyId } = useCompany();
  const { agent: assistant } = useAssistant();
  const { data } = useQuery({ ...companyAgentsQuery(selectedCompanyId ?? ""), enabled: !!selectedCompanyId });
  const { data: assistants, isPending } = useAssistants();
  const { data: runs } = useCompanyLiveRunsQuery(selectedCompanyId);
  const { pathname } = useLocation();
  const team = (data ?? []).filter((agent) => agent.id !== assistant?.id && !assistants?.others.includes(agent.id) && !assistants?.closed.includes(agent.id) && agent.status !== "terminated" && agent.status !== "pending_approval");
  // Until it is known whom this person may use, a name would show and then vanish.
  if (isPending || !team.length) return null;
  return (
    <Section title="Nhân sự AI" all="/agents/all" count={team.length}>
      {team.slice(0, SHORT).map((agent) => {
        const to = `/chats/${encodeURIComponent(agentRouteRef(agent))}`;
        const here = pathname.toLowerCase().endsWith(to.toLowerCase());
        return (
          <Link key={agent.id} to={to} className={cn("navo-rail-row", here && "navo-rail-active")} aria-current={here ? "page" : undefined}>
            <AgentAvatar agent={agent} size={20} /><span className="truncate">{agent.name}</span>
            {runs?.some((run) => run.agentId === agent.id && run.status === "running") ? <span className="navo-live ml-auto" title="Đang làm" /> : null}
          </Link>
        );
      })}
    </Section>
  );
}

function Boards() {
  const boards = useBoards();
  const ref = useBoardRef();
  const { pathname } = useLocation();
  if (!boards.length) return null;
  return (
    <Section title="Bảng" all="/projects" count={boards.length}>
      {boards.slice(0, SHORT).map((board) => {
        const here = pathname.includes(`/projects/${ref(board)}`);
        return (
          <Link key={board.id} to={`/projects/${ref(board)}/issues`} className={cn("navo-rail-row", here && "navo-rail-active")} aria-current={here ? "page" : undefined}>
            <span className="navo-dot mx-1.5" style={{ backgroundColor: board.color ?? "var(--muted-foreground)" }} /><span className="truncate">{board.name}</span>
          </Link>
        );
      })}
    </Section>
  );
}
