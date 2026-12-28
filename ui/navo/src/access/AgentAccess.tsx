import { useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Agent } from "@paperclipai/shared";
import { ChevronDown } from "lucide-react";
import { api } from "@/api/client";
import { AgentAvatar } from "@/components/AgentAvatar";
import { Button } from "@/components/ui/button";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { useCompany } from "@/context/CompanyContext";
import { useToastActions } from "@/context/ToastContext";
import { companyAgentsQuery } from "@/lib/company-agents-query";
import { queryKeys } from "@/lib/queryKeys";
import { useAssistants } from "../everything/assistant";

interface Employee { userId: string; name: string | null; email: string | null; agentIds: string[] }
interface Access { agentIds: string[]; people: Employee[] }

/** Where an owner or admin chooses which shared agents each employee may use. The server keeps everyone else out. */
export function AgentAccess() {
  const { selectedCompanyId } = useCompany();
  const { data: assistants } = useAssistants();
  return selectedCompanyId && assistants?.runsCompany ? <Employees companyId={selectedCompanyId} /> : null;
}

function Employees({ companyId }: { companyId: string }) {
  const client = useQueryClient();
  const { pushToast } = useToastActions();
  const { data: agents } = useQuery(companyAgentsQuery(companyId));
  // The list of members above decides who is an employee, so read again whenever it changes.
  const { dataUpdatedAt } = useQuery({ queryKey: queryKeys.access.companyMembers(companyId), enabled: false });
  const key = ["navo", "access", companyId, dataUpdatedAt];
  const { data, isError, refetch } = useQuery({ queryKey: key, queryFn: () => api.get<Access>(`/companies/${companyId}/navo/access`), placeholderData: keepPreviousData });
  const save = useMutation({
    mutationFn: ({ userId, ...change }: { userId: string; agentIds: string[]; allowed: boolean }) => api.put(`/companies/${companyId}/navo/access/${userId}`, change),
    onMutate: ({ userId, agentIds, allowed }) => client.setQueryData<Access>(key, (now) => now && {
      ...now, people: now.people.map((person) => (person.userId !== userId ? person
        : { ...person, agentIds: now.agentIds.filter((id) => (agentIds.includes(id) ? allowed : person.agentIds.includes(id))) })),
    }),
    onError: () => pushToast({ title: "Chưa lưu được. Thử lại nhé.", tone: "error" }),
    onSettled: () => client.invalidateQueries({ queryKey: ["navo", "access", companyId] }),
  });
  const shared = (data?.agentIds ?? []).flatMap((id) => agents?.find((agent) => agent.id === id) ?? []);
  return (
    <section className="navo-access" aria-labelledby="navo-access">
      <h2 id="navo-access">Nhân viên dùng được nhân sự AI nào</h2>
      <p>Chủ công ty và quản trị viên dùng được tất cả. Nhân viên mới và nhân sự AI mới thì phải bật ở đây trước.</p>
      {isError ? <Button variant="outline" size="sm" onClick={() => void refetch()}>Chưa tải được. Thử lại</Button>
        : data && !data.people.length ? <p>Công ty chưa có nhân viên nào.</p>
          : data && !shared.length ? <p>Công ty chưa có nhân sự AI chung nào.</p>
            : data?.people.map((person) => <Person key={person.userId} person={person} agents={shared} onChange={(agentIds, allowed) => save.mutate({ userId: person.userId, agentIds, allowed })} />)}
    </section>
  );
}

function Person({ person, agents, onChange }: { person: Employee; agents: Agent[]; onChange: (agentIds: string[], allowed: boolean) => void }) {
  const [open, setOpen] = useState(false);
  const name = person.name || person.email || person.userId;
  const all = person.agentIds.length === agents.length;
  return (
    <div className="navo-access-person" data-navo-access={person.userId}>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="min-w-0 flex-1"><b>{name}</b>{person.name && person.email ? <small>{person.email}</small> : null}</span>
        <span className="navo-access-count">{person.agentIds.length ? `${person.agentIds.length}/${agents.length} nhân sự AI` : "Chưa dùng được ai"}</span>
        <ChevronDown className="size-4 text-muted-foreground" />
      </button>
      {open ? (
        <ul>
          <li><Button variant="ghost" size="sm" className="-ml-3" onClick={() => onChange(agents.map((agent) => agent.id), !all)}>{all ? "Tắt tất cả" : "Bật tất cả"}</Button></li>
          {agents.map((agent) => (
            <li key={agent.id}>
              <AgentAvatar agent={agent} size={24} />
              <span className="min-w-0 flex-1"><b>{agent.name}</b>{agent.title ? <small>{agent.title}</small> : null}</span>
              <ToggleSwitch checked={person.agentIds.includes(agent.id)} aria-label={`${name} dùng được ${agent.name}`} onCheckedChange={(allowed) => onChange([agent.id], allowed)} />
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
