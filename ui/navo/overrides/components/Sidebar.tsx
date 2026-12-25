import type { ReactNode } from "react";
import { SidebarCompanyMenu } from "@/components/SidebarCompanyMenu";
import { SidebarNavItem } from "@/components/SidebarNavItem";
import { useSidebar } from "@/context/SidebarContext";
import { useLocation } from "@/lib/router";
import { useApprovalCount, useNavHref } from "@navo/Rail";
import { isActive, MAIN, MORE, SETTINGS } from "@navo/nav";

/** Desktop navigation is the rail in SidebarShell. The phone drawer lists the same places by name. */
export function Sidebar(_props: { children?: ReactNode }) {
  const { isMobile } = useSidebar();
  return isMobile ? <DrawerNav /> : null;
}

function DrawerNav() {
  const { pathname } = useLocation();
  const href = useNavHref();
  const waiting = useApprovalCount();
  return (
    <aside className="flex h-full min-h-0 w-full flex-col bg-sidebar">
      <div className="flex h-(--sz-60px) shrink-0 items-center px-3"><SidebarCompanyMenu /></div>
      <nav className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto pb-4" aria-label="Chính">
        {[...MAIN, ...MORE, SETTINGS].map((entry) => (
          <SidebarNavItem key={entry.to} to={href(entry.to)} label={entry.label} icon={entry.icon} active={isActive(entry, pathname)}
            badge={entry.to === "/decisions" ? waiting : undefined} />
        ))}
      </nav>
    </aside>
  );
}
