import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { Maximize2, X } from "lucide-react";
import {
  createPath, Route, Router, Routes, UNSAFE_LocationContext, UNSAFE_RouteContext, useNavigate as useAppNavigate, type Location, type Navigator, type To,
} from "react-router-dom";
import { Button } from "@/components/ui/button";
import { BreadcrumbProvider, useBreadcrumbs } from "@/context/BreadcrumbContext";
import { PanelProvider, usePanel } from "@/context/PanelContext";
import { useSidebar } from "@/context/SidebarContext";
import { Link, useActiveCompanyPrefix, useSearchParams } from "@/lib/router";
import { cn } from "@/lib/utils";

const IssueDetail = lazy(() => import("@/pages/IssueDetail").then((module) => ({ default: module.IssueDetail })));

export const PEEK = "peek";
const taskIn = (path: string) => /^\/[^/]+\/issues\/([^/?#]+)$/.exec(path)?.[1];

/**
 * A page of tasks with room for one open task on the right. A plain click on
 * any task link inside opens it there; a click with a modifier, and every
 * click on a phone, still goes to the task's own page.
 */
export function WithPeek({ className, children }: { className: string; children: ReactNode }) {
  const { isMobile } = useSidebar();
  const [params, setParams] = useSearchParams();
  const open = isMobile ? null : params.get(PEEK);
  const show = useCallback((task: string | null) => setParams((current) => {
    const next = new URLSearchParams(current);
    if (task) next.set(PEEK, task); else next.delete(PEEK);
    return next;
  }, { replace: true }), [setParams]);

  const click = (event: MouseEvent) => {
    if (isMobile || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = (event.target as Element).closest<HTMLAnchorElement>("a[href]");
    const task = link && link.origin === window.location.origin && link.target !== "_blank" ? taskIn(link.pathname) : undefined;
    if (!task) return;
    event.preventDefault();
    event.stopPropagation();
    show(task);
  };

  return (
    <div className={className} data-peek={open ?? undefined}>
      <div className="contents" onClickCapture={click}>{children}</div>
      {open ? <Peek key={open} task={open} onShow={show} /> : null}
    </div>
  );
}

function Peek({ task, onShow }: { task: string; onShow: (task: string | null) => void }) {
  const prefix = useActiveCompanyPrefix();
  const frame = useRef<HTMLElement>(null);
  const [title] = useState(() => document.title);
  useEffect(() => () => { document.title = title; }, [title]);
  useEffect(() => {
    const mark = document.querySelector(`[data-navo-card="${CSS.escape(task)}"]`);
    mark?.setAttribute("data-open", "");
    mark?.scrollIntoView({ block: "nearest", inline: "nearest" });
    return () => mark?.removeAttribute("data-open");
  }, [task]);
  useEffect(() => {
    const close = (event: KeyboardEvent) => {
      // Escape first belongs to whatever is open on top, or to the text being written.
      const target = event.target as HTMLElement;
      if (event.key === "Escape" && !event.defaultPrevented && !target.closest("input, textarea, [contenteditable=true], [role=dialog], [role=menu]")) onShow(null);
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [onShow]);
  if (!prefix) return null;
  return (
    <aside ref={frame} className="navo-peek" aria-label="Việc này">
      <TaskRouter path={`/${prefix}/issues/${task}`} onShow={onShow}>
        <BreadcrumbProvider>
          <PanelProvider>
            <PeekBody task={task} onClose={() => onShow(null)} />
          </PanelProvider>
        </BreadcrumbProvider>
      </TaskRouter>
    </aside>
  );
}

/** Paperclip's task page, whole, with its own title and side panel turned into two tabs. */
function PeekBody({ task, onClose }: { task: string; onClose: () => void }) {
  const { breadcrumbs } = useBreadcrumbs();
  const { panelContent, panelVisible, setPanelVisible } = usePanel();
  const current = breadcrumbs.at(-1);
  const details = panelVisible && !!panelContent;
  const panel = useRef<HTMLDivElement>(null);
  // Paperclip opens its panel on a list of what it can show. The task's status, people and board come first here.
  const landed = useRef(false);
  useEffect(() => {
    const host = panel.current;
    if (!details || !host || landed.current) return;
    const land = () => {
      const first = host.querySelector<HTMLElement>('[role="option"]');
      if (!first) return;
      landed.current = true;
      observer.disconnect();
      first.click();
    };
    const observer = new MutationObserver(land);
    observer.observe(host, { childList: true, subtree: true });
    land();
    return () => observer.disconnect();
  }, [details]);
  return (
    <>
      <header className="navo-peek-top">
        <div className="navo-peek-tabs" role="group" aria-label="Nội dung việc">
          <button type="button" aria-pressed={!details} onClick={() => setPanelVisible(false)}>Trao đổi</button>
          <button type="button" aria-pressed={details} disabled={!panelContent} onClick={() => setPanelVisible(true)}>Chi tiết</button>
        </div>
        <span className="ml-auto font-mono text-xs text-muted-foreground">{current?.identifier ?? task}</span>
        <Button variant="ghost" size="icon-sm" asChild><FullPage task={task} /></Button>
        <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Đóng"><X className="size-4" /></Button>
      </header>
      {/* The conversation stays mounted, so a half-written message survives a look at the details. */}
      <div className={cn("navo-peek-body", details && "hidden")}>
        <Suspense fallback={null}>
          <Routes><Route path=":companyPrefix/issues/:issueId" element={<IssueDetail />} /></Routes>
        </Suspense>
      </div>
      {details ? <div ref={panel} className="navo-peek-details">{panelContent}</div> : null}
    </>
  );
}

function FullPage({ task, ...props }: { task: string } & Record<string, unknown>) {
  return <Link {...props} to={`/issues/${task}`} disableIssueQuicklook state={{ fullPage: true }} aria-label="Mở cả trang" title="Mở cả trang"><Maximize2 className="size-4" /></Link>;
}

/**
 * The task page reads its task from the address. Here it gets an address of
 * its own; anything that leads to another page still moves the whole app.
 */
function TaskRouter({ path, onShow, children }: { path: string; onShow: (task: string | null) => void; children: ReactNode }) {
  const appNavigate = useAppNavigate();
  const [location, setLocation] = useState<Location>({ pathname: path, search: "", hash: "", state: null, key: "peek" });
  const navigator = useMemo<Navigator>(() => {
    const go = (to: To, state: unknown, replace: boolean) => {
      const target = new URL(typeof to === "string" ? to : createPath(to), window.location.origin);
      const task = taskIn(target.pathname);
      const wantsPage = !!state && typeof state === "object" && "fullPage" in state;
      if (!task || wantsPage) return appNavigate(to, { state: wantsPage ? null : state, replace: replace && !wantsPage });
      if (replace || target.pathname === path) setLocation({ pathname: target.pathname, search: target.search, hash: target.hash, state, key: String(Date.now()) });
      else onShow(task);
    };
    return {
      createHref: (to) => (typeof to === "string" ? to : createPath(to)),
      go: (delta) => appNavigate(delta),
      push: (to, state) => go(to, state, false),
      replace: (to, state) => go(to, state, true),
    };
  }, [appNavigate, onShow, path]);
  return (
    <UNSAFE_LocationContext.Provider value={null as never}>
      <UNSAFE_RouteContext.Provider value={{ outlet: null, matches: [], isDataRoute: false }}>
        <Router location={location} navigator={navigator}>{children}</Router>
      </UNSAFE_RouteContext.Provider>
    </UNSAFE_LocationContext.Provider>
  );
}
