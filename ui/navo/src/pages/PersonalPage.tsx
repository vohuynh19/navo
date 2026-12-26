import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpRight, Mic, Plus, SlidersHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useBreadcrumbs } from "@/context/BreadcrumbContext";
import { usePageContentReady } from "@/hooks/usePageContentReady";
import { Link } from "@/lib/router";
import { cn } from "@/lib/utils";
import { BlockView } from "./Blocks";
import { DEFAULT_PAGE, GALLERY, PAGE_NAME, type Block } from "./spec";
import { usePersonalPage } from "./usePersonalPage";
import { useVoice } from "./useVoice";

const LINK: Partial<Record<Block["type"], string>> = { approvals: "/decisions", tasks: "/issues?view=all", routines: "/routines" };
const IDEAS = ["Thêm doanh thu theo ngày của tuần này", "So chi phí quảng cáo với số đơn", "Đưa việc đang bị kẹt lên đầu", "Tóm tắt tuần này trong 5 dòng"];

export function PersonalPage() {
  const { setBreadcrumbs } = useBreadcrumbs();
  const { page, broken, dropped, ready, helper, task, pending, save, ask } = usePersonalPage();
  const [editing, setEditing] = useState(false);
  useEffect(() => setBreadcrumbs([{ label: PAGE_NAME }]), [setBreadcrumbs]);
  usePageContentReady(ready);
  if (!ready) return null;

  const blocks = page.blocks;
  const store = (next: Block[]) => save.mutate({ version: 1, blocks: next });
  const move = (index: number, step: number) => {
    const next = [...blocks];
    const [block] = next.splice(index, 1);
    next.splice(index + step, 0, block!);
    store(next);
  };
  const missing = GALLERY.filter((option) => !blocks.some((block) => block.id === option.id));
  const failure = save.error ?? ask.error;

  return (
    <div className="navo-page" data-navo-page="reports">
      <Ask busy={ask.isPending} disabled={!helper} onAsk={(text, done) => ask.mutate(text, { onSuccess: done })}
        editing={editing} onEdit={() => setEditing(!editing)} />
      {pending ? (
        <Link to={`/issues/${task?.identifier ?? task?.id}`} className="navo-pending"><span className="navo-live" /><span className="min-w-0 flex-1 truncate">{pending}</span><ArrowUpRight className="size-4" /></Link>
      ) : null}
      {broken || dropped ? <p role="status" className="text-sm text-muted-foreground">{broken ? "Trang đã lưu bị lỗi, đang hiện bản mặc định." : `${dropped} ô bị lỗi nên không hiện.`}{" "}
        {task ? <Link className="underline" to={`/issues/${task.identifier ?? task.id}`}>Mở bản đã lưu</Link> : null}</p> : null}
      {failure ? <p role="alert" className="text-sm text-destructive">Chưa lưu được: {failure.message}</p> : null}
      <div className="navo-blocks" aria-busy={save.isPending || undefined}>
        {blocks.map((block, index) => (
          <section key={block.id} className={cn("navo-block", block.wide && "navo-block-wide")} data-navo-block={block.id}>
            <header>
              <h2>{!editing && LINK[block.type] ? <Link to={LINK[block.type]!}>{block.title}</Link> : block.title}</h2>
              {block.asOf ? <time>{block.asOf}</time> : null}
              {editing ? <span className="ml-auto flex">
                <Button variant="ghost" size="icon-sm" aria-label={`Đưa ${block.title} lên`} disabled={index === 0 || save.isPending} onClick={() => move(index, -1)}><ArrowUp className="size-4" /></Button>
                <Button variant="ghost" size="icon-sm" aria-label={`Đưa ${block.title} xuống`} disabled={index === blocks.length - 1 || save.isPending} onClick={() => move(index, 1)}><ArrowDown className="size-4" /></Button>
                <Button variant="ghost" size="icon-sm" aria-label={`Bỏ ${block.title}`} disabled={save.isPending} onClick={() => store(blocks.filter((entry) => entry !== block))}><X className="size-4" /></Button>
              </span> : null}
            </header>
            <BlockView block={block} />
          </section>
        ))}
      </div>
      {editing ? (
        <div className="flex flex-wrap gap-2" aria-label="Thêm ô">
          {missing.map((option) => <button key={option.id} type="button" className="navo-idea" disabled={save.isPending} onClick={() => store([...blocks, option])}><Plus className="size-3.5" />{option.title}</button>)}
          <button type="button" className="navo-idea" disabled={save.isPending} onClick={() => store(DEFAULT_PAGE.blocks)}>Về mặc định</button>
        </div>
      ) : null}
    </div>
  );
}

function Ask({ busy, disabled, editing, onEdit, onAsk }: {
  busy: boolean; disabled: boolean; editing: boolean; onEdit: () => void; onAsk: (text: string, done: () => void) => void;
}) {
  const [text, setText] = useState("");
  const [focused, setFocused] = useState(false);
  const voice = useVoice(text, setText);
  const box = useRef<HTMLTextAreaElement>(null);
  // While listening, the caret stays behind the last word heard and in view.
  useLayoutEffect(() => {
    const field = box.current;
    if (!field) return;
    if (!CSS.supports("field-sizing", "content")) {
      field.style.height = "auto";
      field.style.height = `${field.scrollHeight}px`;
    }
    if (!voice.listening) return;
    field.focus({ preventScroll: true });
    field.setSelectionRange(field.value.length, field.value.length);
    field.scrollTop = field.scrollHeight;
  }, [text, voice.listening]);
  const send = () => { if (voice.listening) voice.toggle(); if (text.trim() && !busy && !disabled) onAsk(text.trim(), () => setText("")); };
  return (
    <div className="space-y-2" onFocus={() => setFocused(true)}>
      <form className={cn("navo-ask", voice.listening && "navo-ask-live")} onSubmit={(event) => { event.preventDefault(); send(); }}>
        <textarea ref={box} rows={1} value={text} onChange={(event) => setText(event.target.value)} disabled={disabled}
          inputMode={voice.listening ? "none" : undefined} enterKeyHint="send"
          onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); send(); } }} aria-label="Bạn muốn trang này có gì?"
          placeholder={voice.listening ? "Đang nghe…" : disabled ? "Thêm một nhân sự AI để đổi trang bằng lời" : "Bạn muốn trang này có gì?"} />
        {voice.supported && !disabled ? <Button type="button" variant={voice.listening ? "default" : "ghost"} size="icon-sm" onClick={voice.toggle} aria-pressed={voice.listening} aria-label="Nói"><Mic className="size-4" /></Button> : null}
        {text.trim() ? <Button type="submit" size="icon-sm" disabled={busy} aria-label="Gửi"><ArrowUp className="size-4" /></Button> : null}
        <Button type="button" variant={editing ? "secondary" : "ghost"} size="icon-sm" onClick={onEdit} aria-pressed={editing} aria-label="Tự sắp xếp" title="Tự sắp xếp"><SlidersHorizontal className="size-4" /></Button>
      </form>
      {voice.blocked ? <p role="alert" className="text-sm text-muted-foreground">Trình duyệt đang chặn micro.</p> : null}
      {focused && !text && !disabled ? <div className="flex flex-wrap gap-2">{IDEAS.map((idea) => <button key={idea} type="button" className="navo-idea" onClick={() => setText(idea)}>{idea}</button>)}</div> : null}
    </div>
  );
}
