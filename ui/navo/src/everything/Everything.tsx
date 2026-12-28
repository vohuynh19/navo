import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { AgentAvatar } from "@/components/AgentAvatar";
import { Button } from "@/components/ui/button";
import { BreadcrumbProvider, useBreadcrumbs, type Breadcrumb } from "@/context/BreadcrumbContext";
import { useCompany } from "@/context/CompanyContext";
import { PanelProvider, usePanel } from "@/context/PanelContext";
import { useSidebar } from "@/context/SidebarContext";
import { usePageContentReady } from "@/hooks/usePageContentReady";
import { coordinatorCardTitle } from "@/lib/coordinator-attention";
import { useNavigate, useSearchParams } from "@/lib/router";
import type { Agent, AttentionItem } from "@paperclipai/shared";
import { Approve, useApprovalQueue } from "../Approve";
import { MoveTo } from "../MoveTo";
import { PEEK, WithPeek } from "../Peek";
import { useNavHref } from "../Rail";
import { EVERYTHING } from "../nav";
import { useAssistant } from "./assistant";
import { HandedOn } from "./HandedOn";
import { MakeAssistant } from "./MakeAssistant";
import { AboveMessageBox } from "./slot";
import { Waiting } from "./Waiting";

const CLOSED = "navo-cards-closed";
/** Below this the chat would get too narrow for a second column to open by itself. */
const ROOM = 1200;

/**
 * One chat with the person's own assistant. What needs an answer is pinned
 * above the message box and opens beside the chat, one card at a time.
 * A chat with any other agent only gets that agent's name.
 */
export function Everything({ active, agent, children }: { active: boolean; agent: Agent | null; children: ReactNode }) {
  const { isMobile } = useSidebar();
  const { items, ready } = useApprovalQueue();
  const { panelContent, panelVisible, setPanelVisible } = usePanel();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const [chosen, setChosen] = useState<string | null>(null);
  const [opened, setOpened] = useState(false);
  const peeking = !!params.get(PEEK);
  // A task, or Paperclip's own panel, takes the same place on the right.
  const beside = active && !isMobile && opened && !peeking && !(panelVisible && panelContent);

  // Waiting cards show themselves once per visit, unless the person closed them.
  const offered = useRef(false);
  useEffect(() => {
    if (!active || isMobile || !ready || offered.current) return;
    offered.current = true;
    if (items.length && window.innerWidth >= ROOM && sessionStorage.getItem(CLOSED) !== "1") setOpened(true);
  }, [active, isMobile, items.length, ready]);

  const open = useCallback((id: string) => {
    if (isMobile) return navigate("/decisions");
    sessionStorage.removeItem(CLOSED);
    setChosen(id);
    setOpened(true);
    setPanelVisible(false);
    setParams((current) => {
      const next = new URLSearchParams(current);
      next.delete(PEEK);
      return next;
    }, { replace: true });
  }, [isMobile, navigate, setPanelVisible, setParams]);
  const close = useCallback(() => {
    sessionStorage.setItem(CLOSED, "1");
    setOpened(false);
  }, []);

  return (
    <>
      <PageName agent={agent} label={active ? EVERYTHING.label : agent?.name} />
      <WithPeek className="navo-everything">
        <AboveMessageBox.Provider value={active ? <><HandedOn /><Waiting showing={beside ? chosen ?? items[0]?.id ?? null : null} onOpen={open} /></> : null}>
          {children}
        </AboveMessageBox.Provider>
      </WithPeek>
      {beside ? <Beside chosen={chosen} onChoose={setChosen} onClose={close} /> : null}
    </>
  );
}

function Beside({ chosen, onChoose, onClose }: { chosen: string | null; onChoose: (id: string) => void; onClose: () => void }) {
  const { agent } = useAssistant();
  const { selectedCompany } = useCompany();
  return (
    <aside className="navo-peek navo-beside" aria-label="Thẻ chờ duyệt">
      <BreadcrumbProvider companyName={selectedCompany?.name}>
        <PanelProvider>
          <PageName agent={agent} label={EVERYTHING.label} />
          <BesideBody>
            <Approve panel={{ chosen, onChoose, onClose, assistant: agent?.name, onAsk: (item) => askAbout(item) }} />
          </BesideBody>
        </PanelProvider>
      </BreadcrumbProvider>
    </aside>
  );
}

/** A card can open its document or pictures; they cover the card until the person goes back. */
function BesideBody({ children }: { children: ReactNode }) {
  const { panelContent, panelVisible, setPanelVisible } = usePanel();
  const details = panelVisible && !!panelContent;
  return (
    <>
      <div className={details ? "hidden" : "contents"}>{children}</div>
      {details ? (
        <>
          <header className="navo-peek-top"><Button variant="ghost" size="sm" onClick={() => setPanelVisible(false)}>Về thẻ</Button></header>
          <div className="navo-peek-details">{panelContent}</div>
        </>
      ) : null}
    </>
  );
}

/** Adds the question to the message box; the person still reads it and sends it. A card can be on screen before the box is. */
function askAbout(item: AttentionItem, tries = 100) {
  const box = document.querySelector<HTMLElement>('[data-testid="task-chat-composer-input"] :is(textarea, [contenteditable="true"])');
  if (!box) {
    if (tries > 0) setTimeout(() => askAbout(item, tries - 1), 100);
    return;
  }
  const task = item.relatedIssue?.identifier ?? item.subject.identifier;
  const name = [task, `“${coordinatorCardTitle(item)}”`].filter(Boolean).join(" ");
  const question = `${name}: tôi nên biết gì trước khi duyệt?`;
  if (box instanceof HTMLTextAreaElement) {
    // The plain box Paperclip shows until its editor has loaded.
    const text = box.value.trim() ? `${box.value.trimEnd()}\n\n${question}` : question;
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set?.call(box, text);
    box.dispatchEvent(new Event("input", { bubbles: true }));
    box.focus();
    return;
  }
  const written = !!box.textContent?.trim();
  box.focus();
  document.getSelection()?.selectAllChildren(box);
  document.getSelection()?.collapseToEnd();
  document.execCommand("insertText", false, written ? ` ${question}` : question);
}

/** Keeps this screen's name while the parts inside it set names of their own. */
function PageName({ agent, label }: { agent: Agent | null; label?: string }) {
  const { breadcrumbs, setBreadcrumbs } = useBreadcrumbs();
  useEffect(() => {
    const key = agent?.id;
    if (!label || (breadcrumbs.length === 1 && breadcrumbs[0]!.label === label && breadcrumbs[0]!.leadingKey === key)) return;
    const name: Breadcrumb = agent ? { label, leading: <AgentAvatar agent={agent} size={24} />, leadingKey: key } : { label };
    setBreadcrumbs([name]);
  }, [agent, breadcrumbs, label, setBreadcrumbs]);
  return null;
}

/** `/:company/everything`: finds the person's assistant and opens its chat. */
export function OpenEverything() {
  const { route, loading, failed } = useAssistant();
  const href = useNavHref();
  usePageContentReady(!loading);
  if (route) return <MoveTo to={href(`/chats/${encodeURIComponent(route)}`)} />;
  if (loading) return null;
  if (!failed) return <><PageName agent={null} label={EVERYTHING.label} /><MakeAssistant /></>;
  return (
    <div className="navo-approve-empty">
      <PageName agent={null} label={EVERYTHING.label} />
      <p className="text-lg">Chưa tải được trợ lý của bạn</p>
      <Button variant="outline" size="sm" onClick={failed}>Thử lại</Button>
    </div>
  );
}
