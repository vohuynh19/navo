import { Fragment } from "react";
import { ChevronLeft, PanelRightClose, PanelRightOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useBreadcrumbs } from "@/context/BreadcrumbContext";
import { usePanel } from "@/context/PanelContext";
import { ANALYTICS_WORK_CONTENT_CLASS } from "@/lib/analytics/privacy";
import { Link, useLocation } from "@/lib/router";
import { cn } from "@/lib/utils";
import { useNavHref } from "./Rail";
import { useIsActive } from "./everything/assistant";
import { EVERYTHING, isTabPage } from "./nav";

/**
 * The top of a page on a phone. A tab needs none: the tab bar already says
 * where you are. A place opened from the menu starts with a large title that
 * scrolls away. Only a page inside another keeps a bar, for the way back.
 */
export function MobileBar({ propertiesToggle }: { propertiesToggle: boolean }) {
  const { breadcrumbs, breadcrumbPanelControl, mobileToolbar } = useBreadcrumbs();
  const { panelVisible, togglePanelVisible } = usePanel();
  const { pathname } = useLocation();
  const href = useNavHref();
  const isActive = useIsActive();
  if (mobileToolbar) return <div className="navo-bar">{mobileToolbar}</div>;

  const current = breadcrumbs.at(-1);
  if (!current) return null;
  if (isTabPage(pathname) || (isActive(EVERYTHING) && breadcrumbs.length === 1)) return <h1 className="sr-only">{current.label}</h1>;

  const panelOpen = breadcrumbPanelControl?.open ?? panelVisible;
  const panel = propertiesToggle || breadcrumbPanelControl ? (
    <Button variant="ghost" size="icon-sm" className="size-10 shrink-0" onClick={breadcrumbPanelControl?.onToggle ?? togglePanelVisible} aria-label={panelOpen ? "Ẩn chi tiết" : "Hiện chi tiết"}>
      {panelOpen ? <PanelRightClose className="size-5" /> : <PanelRightOpen className="size-5" />}
    </Button>
  ) : null;

  if (breadcrumbs.length === 1 && !current.identifier) {
    return (
      <div className="navo-title">
        <h1 className="min-w-0 flex-1 truncate">{current.control ?? current.label}</h1>
        {current.control ? null : current.trailing}
        {panel}
      </div>
    );
  }

  const elsewhere = "Công việc";
  const parent = breadcrumbs.slice(0, -1).findLast((crumb) => crumb.href);
  return (
    <div className="navo-bar">
      <Link to={parent?.href ?? href("/issues?view=all")} onClick={parent?.onClick} className="grid size-10 shrink-0 place-items-center" aria-label={`Về ${parent?.label ?? elsewhere}`}>
        <ChevronLeft className="size-6" />
      </Link>
      <h1 className="flex min-w-0 flex-1 items-center gap-1.5">
        {current.control ?? (
          <Fragment>
            {current.leading ? <span className="flex shrink-0">{current.leading}</span> : null}
            <span className={cn("min-w-0 truncate", ANALYTICS_WORK_CONTENT_CLASS)}>{current.label}</span>
            {current.identifier ? <span className="shrink-0 font-mono text-xs font-normal text-muted-foreground">{current.identifier}</span> : null}
          </Fragment>
        )}
      </h1>
      {current.control ? null : current.trailing}
      {panel}
    </div>
  );
}
