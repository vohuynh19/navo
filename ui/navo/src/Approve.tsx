import { useEffect, useMemo, useRef, useState, type TouchEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronLeft, ChevronRight, History, List, MessageSquare, X } from "lucide-react";
import type { AttentionItem } from "@paperclipai/shared";
import { issuesApi } from "@/api/issues";
import { AgentAvatar } from "@/components/AgentAvatar";
import { CoordinatorNeedsYou } from "@/components/coordinator/CoordinatorNeedsYou";
import { needsYouArtifact } from "@/components/coordinator/CoordinatorReviewPanel";
import { MarkdownBody } from "@/components/MarkdownBody";
import { Button } from "@/components/ui/button";
import { useBreadcrumbs } from "@/context/BreadcrumbContext";
import { useCompany } from "@/context/CompanyContext";
import { useCoordinatorAttentionCounts } from "@/hooks/useAttentionViews";
import { attentionDetailImages, attentionImageUrl } from "@/lib/attention";
import { splitStaleAttentionItems } from "@/lib/attention-close";
import { foldAttentionObligations } from "@/lib/attention-obligations";
import { companyAgentsQuery } from "@/lib/company-agents-query";
import { coordinatorCardTitle } from "@/lib/coordinator-attention";
import { queryKeys } from "@/lib/queryKeys";
import { Link } from "@/lib/router";
import { cn } from "@/lib/utils";

export interface ApprovePanel {
  chosen: string | null;
  onChoose: (id: string) => void;
  onClose: () => void;
  /** Name of the person's assistant, who can be asked about the open card. */
  assistant?: string;
  onAsk: (item: AttentionItem) => void;
}

/** Same order as Paperclip's list: newest first. */
export function useApprovalQueue() {
  const { selectedCompanyId } = useCompany();
  const { feed } = useCoordinatorAttentionCounts(selectedCompanyId, { view: "mine", enabled: !!selectedCompanyId, enableFeed: true });
  const items = useMemo(() => {
    const { current } = splitStaleAttentionItems(foldAttentionObligations(feed.data?.items ?? []).cards);
    return [...current].sort((a, b) => Date.parse(b.activityAt) - Date.parse(a.activityAt));
  }, [feed.data]);
  return { items, ready: feed.isSuccess };
}

/**
 * One decision fills the page: the ask, what it is about, and the answer pinned
 * to the bottom edge. The decision itself is Paperclip's, with every action,
 * undo and keyboard rule it has; NAVO shows only the chosen one.
 *
 * With `panel` the same page stands beside the assistant's chat, which then
 * decides which card is open.
 */
export function Approve({ panel }: { panel?: ApprovePanel } = {}) {
  const { setBreadcrumbs } = useBreadcrumbs();
  const { items, ready } = useApprovalQueue();
  const [own, setOwn] = useState<string | null>(null);
  const chosen = panel ? panel.chosen : own;
  const setChosen = panel ? panel.onChoose : setOwn;
  const [showAll, setShowAll] = useState(false);
  const [lastIndex, setLastIndex] = useState(0);
  const inPanel = !!panel;
  useEffect(() => { if (!inPanel) setBreadcrumbs([{ label: "Duyệt" }]); }, [inPanel, setBreadcrumbs]);

  // When the open card is answered it leaves the queue and the next one takes its place.
  const found = items.findIndex((item) => item.id === chosen);
  const index = found >= 0 ? found : Math.min(lastIndex, Math.max(items.length - 1, 0));
  const current = items[index];
  const go = (next: number) => {
    const target = items[next];
    if (!target) return;
    setLastIndex(next);
    setChosen(target.id);
  };
  useEffect(() => { if (found >= 0) setLastIndex(found); }, [found]);

  // A sideways swipe turns the page, unless it scrolls something wide or starts in a text box.
  const touch = useRef<{ x: number; y: number } | null>(null);
  const swipeStart = (event: TouchEvent) => {
    const point = event.touches[0];
    let node = event.target as HTMLElement | null;
    while (node && node !== event.currentTarget && !(node.scrollWidth > node.clientWidth + 4 && getComputedStyle(node).overflowX !== "visible") && !node.matches("textarea, input")) node = node.parentElement;
    touch.current = point && node === event.currentTarget ? { x: point.clientX, y: point.clientY } : null;
  };
  const swipeEnd = (event: TouchEvent) => {
    const from = touch.current;
    const point = event.changedTouches[0];
    touch.current = null;
    if (!from || !point || showAll) return;
    const across = point.clientX - from.x;
    if (Math.abs(across) > 60 && Math.abs(across) > 2 * Math.abs(point.clientY - from.y)) go(index + (across < 0 ? 1 : -1));
  };
  const scroller = useRef<HTMLDivElement>(null);
  const currentId = current?.id;
  useEffect(() => {
    scroller.current?.scrollTo({ top: 0 });
    if (!inPanel && window.innerWidth < 768) window.scrollTo({ top: 0 });
  }, [currentId, inPanel]);

  const links = (
    <div className="ml-auto flex items-center gap-1">
      {panel?.assistant && current ? <Button variant="ghost" size="sm" onClick={() => panel.onAsk(current)}><MessageSquare className="size-4" />Hỏi {panel.assistant}</Button> : null}
      {items.length > 1 && !panel ? <Button variant="ghost" size="icon-sm" aria-pressed={showAll} aria-label="Xem tất cả" title="Xem tất cả" onClick={() => setShowAll(!showAll)}><List className="size-4" /></Button> : null}
      <Button asChild variant="ghost" size="icon-sm"><Link to="/decisions?folder=history" aria-label="Đã duyệt" title="Đã duyệt"><History className="size-4" /></Link></Button>
      {panel ? <Button variant="ghost" size="icon-sm" onClick={panel.onClose} aria-label="Đóng" title="Đóng"><X className="size-4" /></Button> : null}
    </div>
  );

  if (ready && !current) {
    return (
      <div className="navo-approve-empty">
        {panel ? <Button variant="ghost" size="icon-sm" className="absolute right-4 top-4" onClick={panel.onClose} aria-label="Đóng"><X className="size-4" /></Button> : null}
        <span className="flex size-14 items-center justify-center rounded-full bg-muted"><Check className="size-6" /></span>
        <p className="text-lg">Không còn gì chờ bạn duyệt</p>
        <Button asChild variant="outline" size="sm"><Link to="/decisions?folder=history">Đã duyệt</Link></Button>
      </div>
    );
  }
  return (
    <div className={cn("navo-approve", panel && "navo-approve-beside")} data-navo-approve={items.length} data-all={showAll || undefined}>
      {current && !showAll ? <style>{`.navo-approve [data-attention-card]:not([data-attention-card=${JSON.stringify(current.id)}]),.navo-approve .space-y-3 > div:has([data-attention-card]):not(:has([data-attention-card=${JSON.stringify(current.id)}])){display:none}`}</style> : null}
      {panel ? null : (
        <aside className="navo-queue" aria-label="Đang chờ duyệt">
          {items.map((item, position) => <QueueRow key={item.id} item={item} active={item.id === current?.id} onOpen={() => go(position)} />)}
        </aside>
      )}
      <div className="navo-approve-main" onTouchStart={swipeStart} onTouchEnd={swipeEnd}>
        <div className="navo-approve-top">
          {items.length > 1 && !showAll ? <>
            <Button variant="ghost" size="icon-sm" aria-label="Thẻ trước" disabled={index === 0} onClick={() => go(index - 1)}><ChevronLeft className="size-4" /></Button>
            <span className="min-w-12 text-center text-sm tabular-nums text-muted-foreground" data-navo-position>{index + 1} / {items.length}</span>
            <Button variant="ghost" size="icon-sm" aria-label="Thẻ sau" disabled={index >= items.length - 1} onClick={() => go(index + 1)}><ChevronRight className="size-4" /></Button>
          </> : null}
          {links}
        </div>
        <div ref={scroller} className="navo-approve-page">
          <CoordinatorNeedsYou />
          {current && !showAll ? <Subject key={current.id} item={current} /> : null}
        </div>
      </div>
    </div>
  );
}

/** The agent that asks, when it still works here. */
export function useCardAgent(item: AttentionItem) {
  const { selectedCompanyId } = useCompany();
  const { data: agents } = useQuery({ ...companyAgentsQuery(selectedCompanyId ?? ""), enabled: !!selectedCompanyId });
  return agents?.find((entry) => entry.name === item.originAgentName) ?? agents?.find((entry) => entry.id === item.requester?.id);
}

function QueueRow({ item, active, onOpen }: { item: AttentionItem; active: boolean; onOpen: () => void }) {
  const agent = useCardAgent(item);
  return (
    <button type="button" onClick={onOpen} aria-current={active || undefined} className={cn("navo-queue-row", active && "navo-queue-active")}>
      {agent ? <AgentAvatar agent={agent} size={24} /> : <span className="navo-dot mx-2 mt-1.5" style={{ backgroundColor: "var(--foreground)" }} />}
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 text-sm leading-5">{coordinatorCardTitle(item)}</span>
        <span className="block truncate text-xs text-muted-foreground">{item.project?.name ?? "Chung"}</span>
      </span>
    </button>
  );
}

/** What the decision is about: the document, the pictures, or the task's own text. */
function Subject({ item }: { item: AttentionItem }) {
  const artifact = needsYouArtifact(item);
  const doc = artifact?.kind === "document" ? artifact : null;
  const revisionId = doc?.documentTarget?.revisionId;
  const issueId = item.relatedIssue?.id;
  const document = useQuery<{ title: string | null; body: string }>({
    queryKey: revisionId ? [...queryKeys.issues.document(doc!.issueId, doc!.key), "revision", revisionId] : queryKeys.issues.document(doc?.issueId ?? "", doc?.key ?? ""),
    queryFn: () => (revisionId ? issuesApi.getDocumentRevision(doc!.issueId, doc!.key, revisionId) : issuesApi.getDocument(doc!.issueId, doc!.key)),
    enabled: !!doc,
  });
  const issue = useQuery({ queryKey: queryKeys.issues.detail(issueId ?? ""), queryFn: () => issuesApi.get(issueId!), enabled: !!issueId && !doc });
  const images = attentionDetailImages(item);
  const body = doc ? document.data?.body : issue.data?.description;
  if (!body && images.length === 0) return null;
  return (
    <section className="navo-subject" aria-label="Nội dung cần duyệt" data-navo-subject>
      {images.map((image, index) => <img key={index} src={attentionImageUrl(image.assetId)} alt={image.alt ?? ""} className="w-full rounded-xl border border-border" />)}
      {body ? <MarkdownBody>{body}</MarkdownBody> : null}
    </section>
  );
}
