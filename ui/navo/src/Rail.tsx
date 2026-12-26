import { useState } from "react";
import { MoreHorizontal, Plus } from "lucide-react";
import { SidebarCompanyMenu } from "@/components/SidebarCompanyMenu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useCompany } from "@/context/CompanyContext";
import { useDialogActions } from "@/context/DialogContext";
import { useCoordinatorAttentionCount } from "@/hooks/useCoordinatorAttentionCount";
import { Link, useActiveCompanyPrefix, useLocation } from "@/lib/router";
import { cn } from "@/lib/utils";
import { SidebarAccountMenu } from "@upstream/components/SidebarAccountMenu";
import { LanguageSwitch } from "./lib/language";
import { NavoMark } from "./lib/ui";
import { HOME, isActive, MAIN, MORE, SETTINGS, type NavEntry } from "./nav";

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
  const { pathname } = useLocation();
  const href = useNavHref();
  const active = isActive(entry, pathname);
  const Icon = entry.icon;
  return (
    <Link to={href(entry.to)} className={cn("navo-rail-item", active && "navo-rail-active")} aria-current={active ? "page" : undefined}
      aria-label={badge ? `${entry.label}, ${badge} đang chờ` : entry.label}>
      <span className="relative"><Icon className="size-5" strokeWidth={1.7} />{badge ? <span className="navo-badge">{badge > 99 ? "99+" : badge}</span> : null}</span>
      <span className="navo-rail-label">{entry.label}</span>
    </Link>
  );
}

export function Rail() {
  const { openNewIssue } = useDialogActions();
  const { pathname } = useLocation();
  const href = useNavHref();
  const waiting = useApprovalCount();
  const [open, setOpen] = useState(false);
  const moreActive = !MAIN.some((entry) => isActive(entry, pathname)) && MORE.some((entry) => isActive(entry, pathname));
  return (
    <aside className="navo-rail" aria-label="NAVO">
      <Link to={HOME} className="navo-logo" aria-label="NAVO"><NavoMark className="size-8" /></Link>
      <button type="button" className="navo-new" onClick={() => openNewIssue()} aria-label="Việc mới" title="Việc mới"><Plus className="size-5" /></button>
      <nav className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto" aria-label="Chính">
        {MAIN.map((entry) => <RailItem key={entry.to} entry={entry} badge={entry.to === "/decisions" ? waiting : 0} />)}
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
      </nav>
      <RailItem entry={SETTINGS} />
      <div className="navo-rail-company"><SidebarCompanyMenu /></div>
      <div className="navo-rail-account"><SidebarAccountMenu /></div>
    </aside>
  );
}
