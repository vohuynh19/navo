import { useState } from "react";
import { Check, ChevronDown, ChevronRight, ChevronUp } from "lucide-react";
import type { AttentionItem } from "@paperclipai/shared";
import { AgentAvatar } from "@/components/AgentAvatar";
import { useSidebar } from "@/context/SidebarContext";
import { coordinatorCardTitle } from "@/lib/coordinator-attention";
import { Link } from "@/lib/router";
import { cn } from "@/lib/utils";
import { useApprovalQueue, useCardAgent } from "../Approve";

const ROWS = 3;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const FOLDED = "navo-waiting-folded";

/** Time a card has waited, in one unit. */
export function waited(item: Pick<AttentionItem, "createdAt">, now = Date.now()) {
  const age = Math.max(0, now - Date.parse(item.createdAt));
  if (age >= DAY) return `${Math.floor(age / DAY)} ngày`;
  if (age >= HOUR) return `${Math.floor(age / HOUR)} giờ`;
  if (age >= 60_000) return `${Math.floor(age / 60_000)} phút`;
  return "vừa xong";
}

/** A decision with a time limit that has nearly passed. After that nobody can answer it. */
const expiring = (item: AttentionItem) => item.stale?.reason === "decision_expiring";

/**
 * What still needs this person, on top of the message box. The server's list
 * fills it, not the assistant's words, so a card stays here until it is
 * answered: it can fold to one line but not go away. A phone has room for the line only.
 */
export function Waiting({ showing, onOpen }: { showing: string | null; onOpen: (id: string) => void }) {
  const { items, ready } = useApprovalQueue();
  const { isMobile } = useSidebar();
  const [folded, setFolded] = useState(() => sessionStorage.getItem(FOLDED) === "1");
  if (!ready) return null;
  if (items.length === 0) {
    return (
      <div className="navo-waiting navo-waiting-none" data-navo-waiting={0}>
        <Check className="size-4" /><span>Không có gì chờ bạn duyệt</span>
        <Link to="/decisions?folder=history" className="ml-auto">Đã duyệt</Link>
      </div>
    );
  }
  // First what runs out soon, then the longest wait: it is the one a busy chat hides.
  const oldest = [...items].sort((a, b) => Number(expiring(b)) - Number(expiring(a)) || Date.parse(a.createdAt) - Date.parse(b.createdAt));
  const longest = oldest.reduce((a, b) => (Date.parse(b.createdAt) < Date.parse(a.createdAt) ? b : a));
  const late = Date.now() - Date.parse(longest.createdAt) >= DAY;
  const line = !!showing || isMobile;
  const rows = folded || line ? [] : oldest.slice(0, ROWS);
  const fold = () => {
    sessionStorage.setItem(FOLDED, folded ? "0" : "1");
    setFolded(!folded);
  };
  return (
    <section className="navo-waiting" data-navo-waiting={items.length} aria-label="Đang chờ duyệt">
      <div className="navo-waiting-top">
        <button type="button" className="navo-waiting-main" onClick={() => onOpen(showing ?? oldest[0]!.id)}>
          <span className="navo-waiting-count">{items.length}</span>
          <span className="truncate font-medium">chờ bạn duyệt</span>
          {expiring(oldest[0]!) ? <span className="navo-late shrink-0">sắp hết hạn</span>
            : late ? <span className="navo-late shrink-0">lâu nhất {waited(longest)}</span> : null}
          {isMobile ? <ChevronRight className="ml-auto size-4 shrink-0 text-muted-foreground" /> : null}
        </button>
        {line ? null : (
          <button type="button" className="navo-waiting-fold" onClick={fold} aria-expanded={!folded} aria-label={folded ? "Hiện các thẻ" : "Thu gọn"} title={folded ? "Hiện các thẻ" : "Thu gọn"}>
            {folded ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
          </button>
        )}
      </div>
      {rows.map((item) => <Row key={item.id} item={item} onOpen={() => onOpen(item.id)} />)}
      {rows.length && items.length > ROWS ? <Link to="/decisions" className="navo-waiting-more">Còn {items.length - ROWS} thẻ nữa</Link> : null}
    </section>
  );
}

function Row({ item, onOpen }: { item: AttentionItem; onOpen: () => void }) {
  const agent = useCardAgent(item);
  const age = Date.now() - Date.parse(item.createdAt);
  return (
    <button type="button" className="navo-waiting-row" onClick={onOpen} data-navo-waiting-card={item.id}>
      {agent ? <AgentAvatar agent={agent} size={20} /> : <span className="navo-dot mx-1.5" style={{ backgroundColor: item.project?.color ?? "var(--muted-foreground)" }} />}
      <span className="min-w-0 flex-1 truncate">{coordinatorCardTitle(item)}</span>
      <span className={cn("shrink-0 text-xs text-muted-foreground", (age >= DAY || expiring(item)) && "navo-late")}>{expiring(item) ? "sắp hết hạn" : waited(item)}</span>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
    </button>
  );
}
