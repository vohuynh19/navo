import { Plus } from "lucide-react";
import { CompanyPatternIcon } from "@/components/CompanyPatternIcon";
import { useCompany } from "@/context/CompanyContext";
import { useDialogActions } from "@/context/DialogContext";
import { useSidebar } from "@/context/SidebarContext";
import { SIDEBAR_SCROLL_RESET_STATE } from "@/lib/navigation-scroll";
import { Link, useLocation } from "@/lib/router";
import { cn } from "@/lib/utils";
import { useApprovalCount, useNavHref } from "@navo/Rail";
import { isActive, TABS, type NavEntry } from "@navo/nav";

const cell = (active: boolean) => cn("flex min-w-0 flex-col items-center justify-center gap-1 text-(length:--text-nano) font-medium", active ? "text-foreground" : "text-muted-foreground");

export function MobileBottomNav({ visible }: { visible: boolean }) {
  const { pathname } = useLocation();
  const { openNewIssue } = useDialogActions();
  const { selectedCompany } = useCompany();
  const { sidebarOpen, setSidebarOpen } = useSidebar();
  const href = useNavHref();
  const waiting = useApprovalCount();
  const item = (entry: NavEntry) => {
    const Icon = entry.icon;
    const active = isActive(entry, pathname);
    const badge = entry.to === "/decisions" ? waiting : 0;
    return (
      <Link key={entry.to} to={href(entry.to)} state={SIDEBAR_SCROLL_RESET_STATE} aria-current={active ? "page" : undefined}
        className={cell(active)}>
        <span className="relative"><Icon className="size-5" strokeWidth={active ? 2.3 : 1.7} />{badge ? <span className="navo-badge">{badge > 99 ? "99+" : badge}</span> : null}</span>
        <span className="truncate">{entry.label}</span>
      </Link>
    );
  };
  return (
    <nav className="mobile-bottom-nav fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background pb-(--sz-safe-bottom) md:hidden" data-visible={visible} inert={!visible} aria-label="Điều hướng">
      <div className="grid h-16 grid-cols-5 px-1">
        {TABS.slice(0, 2).map(item)}
        <button type="button" onClick={() => openNewIssue()} aria-label="Việc mới" className="flex items-center justify-center">
          <span className="flex size-11 items-center justify-center rounded-full bg-primary text-primary-foreground"><Plus className="size-5" /></span>
        </button>
        {TABS.slice(2).map(item)}
        {/* The company's own mark opens the menu, where companies are switched. */}
        <button type="button" onClick={() => setSidebarOpen(true)} aria-label="Mở menu" aria-expanded={sidebarOpen} className={cell(!TABS.some((entry) => isActive(entry, pathname)))}>
          <CompanyPatternIcon companyName={selectedCompany?.name ?? ""} logoUrl={selectedCompany?.logoUrl} className="size-5 rounded-md text-(length:--text-micro)" />
          <span>Menu</span>
        </button>
      </div>
    </nav>
  );
}
