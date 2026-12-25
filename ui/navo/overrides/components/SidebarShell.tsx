import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Rail } from "@navo/Rail";

interface SidebarShellProps {
  children: ReactNode;
  open: boolean;
  resizable?: boolean;
  storageKey?: string;
  className?: string;
}

/**
 * Desktop frame: the NAVO icon rail, then Paperclip's contextual sidebar
 * (settings, apps, skills…) only on the pages that have one. The width rule
 * is in navo.css, keyed on Paperclip's own `data-secondary-sidebar` marker.
 */
export function SidebarShell({ children, open, className }: SidebarShellProps) {
  return (
    <div className={cn("sidebar-shell flex h-full shrink-0", className)}>
      <Rail />
      <div className="navo-context" data-open={open || undefined} inert={!open}>{children}</div>
    </div>
  );
}
