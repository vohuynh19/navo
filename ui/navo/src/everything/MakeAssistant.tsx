import { useEffect, useId, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { authApi } from "@/api/auth";
import { ApiError } from "@/api/client";
import { describeError } from "@/api/errors";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useCompany } from "@/context/CompanyContext";
import { companyAgentsQuery } from "@/lib/company-agents-query";
import { queryKeys } from "@/lib/queryKeys";
import { Link } from "@/lib/router";
import { useNavHref } from "../Rail";
import { useAssistants, useMakeAssistant } from "./assistant";

/** A new account starts here: one name, one button. */
export function MakeAssistant() {
  const { data: assistants, error, refetch } = useAssistants();
  const { data: session } = useQuery({ queryKey: queryKeys.auth.session, queryFn: () => authApi.getSession() });
  const { selectedCompanyId } = useCompany();
  const { data: agents } = useQuery({ ...companyAgentsQuery(selectedCompanyId ?? ""), enabled: !!selectedCompanyId });
  const make = useMakeAssistant();
  const client = useQueryClient();
  const href = useNavHref();
  const id = useId();
  const [typed, setTyped] = useState<string | null>(null);
  const person = session?.user?.name?.trim().split(/\s+/).at(-1);
  const name = typed ?? (person ? `Trợ lý của ${person}` : "Trợ lý của tôi");

  // Somebody approved it while this screen was open: fetch it, and Everything opens its chat.
  const ready = !!assistants?.mine.some((agent) => agent.status !== "pending_approval");
  useEffect(() => {
    if (!ready || !selectedCompanyId) return;
    void client.invalidateQueries({ queryKey: queryKeys.agents.list(selectedCompanyId) });
    void client.invalidateQueries({ queryKey: ["primary-agent"] });
  }, [client, ready, selectedCompanyId]);

  if (error) {
    return (
      <div className="navo-approve-empty">
        <p className="text-lg">Chưa tải được trợ lý của bạn</p>
        <Button variant="outline" size="sm" onClick={() => void refetch()}>Thử lại</Button>
      </div>
    );
  }
  if (!assistants || !agents || ready) return null;
  if (assistants.mine.some((agent) => agent.status === "pending_approval")) {
    return (
      <div className="navo-approve-empty" data-navo-assistant="waiting">
        <p className="text-lg">Trợ lý của bạn đang chờ duyệt</p>
        <p className="max-w-sm text-center text-sm text-muted-foreground">Chủ công ty duyệt xong là bạn nhắn được ngay ở đây.</p>
      </div>
    );
  }
  // The first agent decides how the others run, so an owner sets that one up in full. It becomes their own assistant.
  if (!agents.length) {
    return (
      <div className="navo-approve-empty" data-navo-assistant="first">
        <p className="text-lg">Công ty chưa có nhân sự AI nào</p>
        <p className="max-w-sm text-center text-sm text-muted-foreground">Nhân sự đầu tiên sẽ là trợ lý riêng của người tạo ra nó.</p>
        <Button asChild size="sm"><Link to={href("/agents/new")}>Tạo nhân sự đầu tiên</Link></Button>
      </div>
    );
  }
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (name.trim() && !make.isPending) make.mutate(name.trim());
  };
  return (
    <form className="navo-approve-empty" data-navo-assistant="none" onSubmit={submit}>
      <p className="text-lg">Tạo trợ lý riêng của bạn</p>
      <p className="max-w-sm text-center text-sm text-muted-foreground">Trợ lý này chỉ làm việc cho bạn. Đồng nghiệp không nhắn hay giao việc cho nó được.</p>
      <label htmlFor={id} className="sr-only">Tên trợ lý</label>
      <div className="flex w-full max-w-sm gap-2">
        <Input id={id} value={name} maxLength={80} onChange={(event) => setTyped(event.target.value)} />
        <Button type="submit" disabled={!name.trim() || make.isPending}>{make.isPending ? "Đang tạo…" : "Tạo trợ lý"}</Button>
      </div>
      {make.error ? <p role="alert" className="max-w-sm text-center text-sm text-destructive">{reason(make.error)}</p> : null}
    </form>
  );
}

function reason(error: unknown) {
  if (error instanceof ApiError && error.status === 403) return "Tài khoản này chưa được tạo nhân sự AI. Nhờ chủ công ty đổi quyền giúp bạn.";
  if (error instanceof ApiError && error.status === 409) return "Bạn đã có trợ lý rồi. Tải lại trang để mở.";
  return describeError(error).body;
}
