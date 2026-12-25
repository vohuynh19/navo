import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Issue } from "@paperclipai/shared";
import { ApiError } from "@/api/client";
import { issuesApi } from "@/api/issues";
import { useCompany } from "@/context/CompanyContext";
import { useCoordinatorWorkspaceEnabled } from "@/hooks/useCoordinatorWorkspaceEnabled";
import { companyAgentsQuery } from "@/lib/company-agents-query";
import { DEFAULT_PAGE, PAGE_GUIDE, PAGE_KEY, PAGE_NAME, readPage, writePage, type Page, type PageKind } from "./spec";

const marker = (userId: string) => `navo-page:${userId}`;

/**
 * Each person has one task that holds their pages. It is a normal task, so the
 * request, the agent's answer and every past version are kept where Paperclip
 * already keeps them, and no server change is needed.
 */
export function usePersonalPage(kind: PageKind) {
  const { selectedCompanyId: companyId } = useCompany();
  const { userId } = useCoordinatorWorkspaceEnabled();
  const client = useQueryClient();
  const key = PAGE_KEY[kind];
  const taskKey = ["navo", "page-task", companyId, userId];
  const { data: agents } = useQuery({ ...companyAgentsQuery(companyId ?? ""), enabled: !!companyId });
  /** The person who runs the company's agents takes page requests. */
  const helper = useMemo(() => {
    const working = (agents ?? []).filter((agent) => agent.status !== "terminated" && agent.status !== "pending_approval");
    return working.find((agent) => agent.role === "ceo") ?? working.find((agent) => !agent.reportsTo) ?? working[0] ?? null;
  }, [agents]);

  const task = useQuery({
    queryKey: taskKey,
    enabled: !!companyId && !!userId,
    queryFn: async (): Promise<Issue | null> => {
      const found = await issuesApi.list(companyId!, { q: marker(userId!), limit: 20 });
      return found.find((issue) => issue.createdByUserId === userId && issue.description?.includes(marker(userId!))) ?? null;
    },
  });
  const taskId = task.data?.id;
  const docKey = ["navo", "page-doc", taskId, key];
  const document = useQuery({
    queryKey: docKey,
    enabled: !!taskId,
    queryFn: async () => {
      try {
        return await issuesApi.getDocument(taskId!, key);
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) return null;
        throw error;
      }
    },
    refetchInterval: 15_000,
  });
  const comments = useQuery({
    queryKey: ["navo", "page-comments", taskId],
    enabled: !!taskId,
    queryFn: () => issuesApi.listComments(taskId!),
    refetchInterval: 15_000,
  });

  const ensureTask = async (): Promise<Issue> => {
    const known = task.data ?? (await task.refetch()).data;
    if (known) return known;
    return issuesApi.create(companyId!, {
      title: "Trang cá nhân",
      // The marker comes first: task lists only return the start of a description.
      description: `<!-- ${marker(userId!)} -->\n\n${PAGE_GUIDE}`,
      status: "backlog",
      visibility: "private",
      ...(helper ? { assigneeAgentId: helper.id } : {}),
    });
  };

  const save = useMutation({
    mutationFn: async (page: Page) => {
      const issue = await ensureTask();
      const saved = await issuesApi.upsertDocument(issue.id, key, {
        title: PAGE_NAME[kind], format: "markdown", body: writePage(page), changeSummary: null,
        baseRevisionId: document.data?.latestRevisionId ?? null,
      });
      return { issue, saved };
    },
    // Document before task: a read that started before the save must not put the old page back.
    onSuccess: async ({ issue, saved }) => {
      const savedKey = ["navo", "page-doc", issue.id, key];
      await client.cancelQueries({ queryKey: savedKey });
      client.setQueryData(savedKey, saved);
      client.setQueryData(taskKey, issue);
    },
    onError: () => void document.refetch(),
  });

  const ask = useMutation({
    mutationFn: async (text: string) => {
      const issue = await ensureTask();
      if (helper && issue.assigneeAgentId !== helper.id && !issue.assigneeAgentId) await issuesApi.update(issue.id, { assigneeAgentId: helper.id });
      // The agent starts from what the person sees, also when that is still the default page.
      if (!document.data) {
        await issuesApi.upsertDocument(issue.id, key, { title: PAGE_NAME[kind], format: "markdown", body: writePage(page), changeSummary: null, baseRevisionId: null });
      }
      await issuesApi.addComment(issue.id, `${PAGE_NAME[kind]} (\`${key}\`): ${text}`, true);
      if (issue.status === "backlog") await issuesApi.update(issue.id, { status: "todo" });
      return issue;
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["navo"] });
    },
  });

  const read = useMemo(() => readPage(document.data?.body), [document.data?.body]);
  const page = read?.page ?? DEFAULT_PAGE[kind];
  const lastAsk = [...(comments.data ?? [])].filter((comment) => comment.authorUserId === userId && comment.body.includes(`\`${key}\``))
    .sort((a, b) => Date.parse(String(b.createdAt)) - Date.parse(String(a.createdAt)))[0];
  const answered = lastAsk && ((comments.data ?? []).some((comment) => comment.authorAgentId && Date.parse(String(comment.createdAt)) > Date.parse(String(lastAsk.createdAt)))
    || (document.data?.updatedByAgentId && Date.parse(String(document.data.updatedAt)) > Date.parse(String(lastAsk.createdAt))));

  return {
    page,
    /** The saved document exists but is not a page we can read: say so instead of silently showing the default. */
    broken: Boolean(document.data && !read),
    dropped: read?.dropped ?? 0,
    ready: !!companyId && (task.isSuccess ? !taskId || document.isFetched : task.isError),
    helper,
    task: task.data ?? null,
    pending: lastAsk && !answered ? lastAsk.body.replace(/^.*?`\):\s*/, "") : null,
    save, ask,
  };
}
