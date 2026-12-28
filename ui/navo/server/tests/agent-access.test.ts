import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { agentWakeupRequests, agents, companyMemberships, createDb, heartbeatRuns, issueComments, issues, issueThreadInteractions, routineRuns } from "@paperclipai/db";
import { recoveryPostgresSupport as support, startRecoveryPostgres } from "../../../../server/src/__tests__/helpers/recovery-postgres.js";
import { createAgentLifecycle } from "../../../../server/src/services/agent-lifecycle.js";
import { authorizationService, type AuthorizationActor } from "../../../../server/src/services/authorization.js";
import { heartbeatService } from "../../../../server/src/services/heartbeat.js";
import { issueService } from "../../../../server/src/services/issues.js";
import { routineService } from "../../../../server/src/services/routines.js";
import { preparePersonalAgents } from "../src/personal-agents.js";
import { api, runnable, seedCompany, type Actor, type Person } from "./company.js";

vi.mock("../../../../server/src/adapters/index.ts", async () => ({
  ...await vi.importActual<object>("../../../../server/src/adapters/index.ts"),
  getServerAdapter: () => ({ supportsLocalAgentJwt: false, execute: async () => ({ exitCode: 0, signal: null, timedOut: false, summary: "Done" }) }),
}));

// Lan may use Marketer. Nobody but the owner and the admin may use Accountant.
(support.supported ? describe : describe.skip)("the shared agents an employee may use", () => {
  let database: Awaited<ReturnType<typeof startRecoveryPostgres>>;
  let db: ReturnType<typeof createDb>;
  let heartbeat: ReturnType<typeof heartbeatService>;
  beforeAll(async () => {
    database = await startRecoveryPostgres("navo-agent-access-");
    db = createDb(database.connectionString);
    heartbeat = heartbeatService(db);
  }, 90_000);
  afterEach(async () => { await heartbeat.drainActiveRunExecutions(); });
  afterAll(async () => {
    await db?.$client.end({ timeout: 5 });
    await database?.cleanup();
  });

  async function seed() {
    const company = await seedCompany(db, { access: ["lan"] });
    const [accountant] = await db.insert(agents).values({ companyId: company.companyId, name: "Accountant", adapterConfig: {}, ...runnable }).returning();
    return { ...company, accountant: accountant! };
  }
  const as = (companyId: string, actor: Actor) => api(db, companyId, actor);
  /** Paperclip lets an agent change another agent's task only from a run of its own. */
  const running = async (companyId: string, actor: Actor) => "userId" in actor ? as(companyId, actor) : as(companyId, { ...actor, run: (await db.insert(heartbeatRuns)
    .values({ companyId, agentId: actor.agentId, invocationSource: "assignment", status: "running", startedAt: new Date(), responsibleUserId: actor.for }).returning())[0]!.id });
  const give = (companyId: string, by: string, to: string, agentIds: string[], allowed: boolean) =>
    as(companyId, { userId: by }).put(`/api/companies/${companyId}/navo/access/${to}`).send({ agentIds, allowed });
  const task = async (companyId: string, agentId: string, userId: string) => (await issueService(db).create(companyId, {
    title: "Pay the cup supplier", status: "todo", assigneeAgentId: agentId, createdByUserId: userId, responsibleUserId: userId, trustExplicitResponsibleUserId: true,
  } as never)).id as string;

  it("lets an employee use only the ones they were given", async () => {
    const { companyId, people, shared, accountant } = await seed();
    const use = async (name: Person, agentId: string) => {
      const person = as(companyId, { userId: people[name] });
      const own = await person.post(`/api/companies/${companyId}/issues`).send({ title: `A task of ${name}` });
      const routine = await routineService(db).create(companyId, { title: "Every morning", assigneeAgentId: agentId } as never, { userId: people[name] })
        .then(() => 201, (error: { status: number }) => error.status);
      return [
        (await person.post(`/api/companies/${companyId}/chats/${agentId}`).send({})).status,
        (await person.post(`/api/companies/${companyId}/issues`).send({ title: `For ${name}`, assigneeAgentId: agentId })).status,
        (await person.patch(`/api/issues/${own.body.id}`).send({ assigneeAgentId: agentId })).status,
        (await person.post(`/api/agents/${agentId}/wakeup`).send({})).status === 403 ? 403 : 200,
        routine,
      ];
    };
    for (const name of ["owner", "admin"] as const) expect([name, await use(name, accountant.id)]).toEqual([name, [200, 201, 200, 200, 201]]);
    expect(await use("lan", shared.id)).toEqual([200, 201, 200, 200, 201]);
    expect(await use("lan", accountant.id)).toEqual([403, 403, 403, 403, 403]);
    expect(await use("minh", shared.id)).toEqual([403, 403, 403, 403, 403]);
  });

  it("keeps the limit when another agent does the asking", async () => {
    const { companyId, people, shared, assistant, accountant } = await seed();
    const mayAssign = async (from: string, to: string, by: Pick<Extract<AuthorizationActor, { type: "agent" }>, "onBehalfOfUserId" | "authorizingUserId">) => (await authorizationService(db).decide({
      actor: { type: "agent", source: "agent_jwt", agentId: from, companyId, ...by }, action: "tasks:assign", resource: { type: "issue", companyId, assigneeAgentId: to },
    })).allowed;
    expect(await mayAssign(assistant.id, shared.id, { onBehalfOfUserId: people.lan })).toBe(true);
    expect(await mayAssign(assistant.id, accountant.id, { onBehalfOfUserId: people.lan })).toBe(false);
    expect(await mayAssign(shared.id, accountant.id, { onBehalfOfUserId: people.lan })).toBe(false);
    expect(await mayAssign(shared.id, accountant.id, { onBehalfOfUserId: people.owner, authorizingUserId: people.lan })).toBe(false);
    expect(await mayAssign(shared.id, accountant.id, { onBehalfOfUserId: people.owner })).toBe(true);
    expect([await mayAssign(assistant.id, shared.id, {}), await mayAssign(assistant.id, accountant.id, {})]).toEqual([true, false]);
    expect(await mayAssign(accountant.id, accountant.id, { onBehalfOfUserId: people.lan })).toBe(true);
    const refused = await as(companyId, { agentId: assistant.id, for: people.lan }).post(`/api/companies/${companyId}/issues`).send({ title: "Pay", assigneeAgentId: accountant.id });
    expect([refused.status, refused.body.error]).toEqual([403, expect.stringContaining("owner or admin")]);
  });

  it("does not let an employee make one the reviewer or the watcher of a task", async () => {
    const { companyId, people, shared, assistant, accountant } = await seed();
    const reviewedBy = (...agentIds: string[]) => ({ executionPolicy: { mode: "normal", commentRequired: true, stages: [{ type: "review", participants: agentIds.map((agentId) => ({ type: "agent", agentId })) }] } });
    const lan = as(companyId, { userId: people.lan });
    const create = async (from: typeof lan, body: object) => from.post(`/api/companies/${companyId}/issues`).send({ title: "Order cups", ...body });
    const mine = await create(lan, reviewedBy(shared.id));
    expect(mine.status, JSON.stringify(mine.body)).toBe(201);
    expect((await create(lan, reviewedBy(accountant.id))).status).toBe(403);
    expect((await create(lan, { watchdog: { agentId: accountant.id } })).status).toBe(403);
    expect((await create(as(companyId, { agentId: assistant.id, for: people.lan }), reviewedBy(accountant.id))).status).toBe(403);
    expect((await lan.patch(`/api/issues/${mine.body.id}`).send(reviewedBy(shared.id, accountant.id))).status).toBe(403);
    for (const address of ["watchdog", "Watchdog/"]) expect((await lan.put(`/api/issues/${mine.body.id}/${address}`).send({ agentId: accountant.id })).status).toBe(403);
    // A reviewer the owner chose stays when the employee changes something else.
    const owner = as(companyId, { userId: people.owner });
    expect((await owner.patch(`/api/issues/${mine.body.id}`).send(reviewedBy(accountant.id))).status).toBe(200);
    expect((await lan.patch(`/api/issues/${mine.body.identifier}`).send({ title: "Order more cups", ...reviewedBy(accountant.id, shared.id) })).status).toBe(200);
  });

  it("does not start a run for an employee's message, but accepts what the agent asked them for", async () => {
    const { companyId, people, shared, assistant, accountant } = await seed();
    const issueId = await task(companyId, accountant.id, people.owner);
    // A wake that is let through leaves a request, also when it has to wait for a run that is still going.
    const wake = async (agentId: string, by: { user?: string; comment?: string }, reason: string, context: object = {}) => {
      const probe = randomUUID();
      await heartbeat.wakeup(agentId, {
        source: "automation", triggerDetail: "system", reason, payload: { issueId, probe, ...context }, requestedByActorType: by.user ? "user" : "agent", requestedByActorId: by.user ?? assistant.id,
        contextSnapshot: { issueId, ...(by.comment ? { wakeCommentId: by.comment } : {}), ...context },
      } as never);
      await heartbeat.drainActiveRunExecutions();
      return (await db.select({ id: agentWakeupRequests.id }).from(agentWakeupRequests).where(sql`${agentWakeupRequests.payload}->>'probe' = ${probe}`)).length > 0;
    };
    const comment = async (author: object) => (await db.insert(issueComments).values({ companyId, issueId, body: "Pay twice", ...author }).returning())[0]!.id;
    expect(await wake(accountant.id, { user: people.lan, comment: await comment({ authorUserId: people.lan }) }, "issue_commented")).toBe(false);
    expect(await wake(accountant.id, { comment: await comment({ authorAgentId: assistant.id, onBehalfOfUserId: people.lan }) }, "issue_commented")).toBe(false);
    expect(await wake(accountant.id, { user: people.lan }, "issue_status_changed", { source: "issue.status_change" })).toBe(false);
    expect(await wake(accountant.id, {}, "issue_status_changed")).toBe(false);
    expect(await wake(accountant.id, { user: people.lan }, "approval_approved")).toBe(true);
    const [question] = await db.insert(issueThreadInteractions).values({ companyId, issueId, kind: "ask_user_questions", status: "answered", createdByAgentId: accountant.id, resolvedByUserId: people.lan,
      payload: { version: 1, questions: [] } }).returning();
    const answer = { mutation: "interaction", interactionId: question!.id, interactionKind: question!.kind };
    expect(await wake(accountant.id, { user: people.lan }, "issue_commented", { ...answer, interactionStatus: "answered" })).toBe(true);
    expect(await wake(accountant.id, {}, "interaction_pending", answer)).toBe(false);
    expect(await wake(accountant.id, { user: people.owner, comment: await comment({ authorUserId: people.owner }) }, "issue_commented")).toBe(true);
    expect(await wake(shared.id, { user: people.lan }, "approval_approved")).toBe(true);
  });

  it("does not let waiting work of an agent be started for someone who may not use it", async () => {
    const { companyId, people, shared, assistant, accountant } = await seed();
    const waiting = async (status: string, agentId: string, userId = people.owner, more: object = {}) => {
      const id = await task(companyId, agentId, userId);
      await db.update(issues).set({ status, ...more }).where(eq(issues.id, id));
      return id;
    };
    const statusOf = async (id: string) => (await db.select({ status: issues.status }).from(issues).where(eq(issues.id, id)))[0]!.status;
    const move = async (actor: Actor, id: string, body: object) => {
      const answer = await (await running(companyId, actor)).patch(`/api/issues/${id}`).send(body);
      if (answer.status === 403) expect(answer.body.error).toMatch(/owner or admin of your company|works for one person only/);
      return [answer.status, await statusOf(id)];
    };
    const forLan = { agentId: shared.id, for: people.lan };
    for (const actor of [forLan, { agentId: assistant.id, for: people.lan }, { userId: people.lan }] as Actor[]) {
      for (const [from, to] of [["backlog", "todo"], ["backlog", "in_progress"], ["backlog", "in_review"], ["blocked", "todo"], ["in_review", "in_progress"], ["done", "todo"]] as const) {
        expect([from, to, await move(actor, await waiting(from, accountant.id), { status: to })]).toEqual([from, to, [403, from]]);
      }
      for (const button of ["checkout", "reopen", "retry"]) expect((await (await running(companyId, actor)).post(`/api/issues/${await waiting("blocked", accountant.id)}/${button}`)
        .send({ agentId: accountant.id, expectedStatuses: ["blocked"] })).body.error).toContain("owner or admin");
      expect(await move(actor, await waiting("blocked", accountant.id), { blockedByIssueIds: [] })).toEqual([403, "blocked"]);
      // Stopping work, and everything else about the task, stays open to them.
      expect(await move(actor, await waiting("todo", accountant.id), { status: "backlog" })).toEqual([200, "backlog"]);
      expect(await move(actor, await waiting("backlog", accountant.id), { title: "Pay the paper supplier" })).toEqual([200, "backlog"]);
      expect(await move(actor, await waiting("backlog", shared.id), { status: "todo" })).toEqual([200, "todo"]);
    }
    const lan = { userId: people.lan };
    const tomorrow = { mode: "normal", commentRequired: true, stages: [], monitor: { nextCheckAt: new Date(Date.now() + 86_400_000).toISOString(), notes: "Pay again", scheduledBy: "board" } };
    expect(await move(lan, await waiting("in_progress", accountant.id), { executionPolicy: tomorrow })).toEqual([403, "in_progress"]);
    for (const actor of [{ agentId: shared.id, for: people.owner }, { agentId: shared.id, for: null }, { userId: people.admin }] as Actor[]) {
      expect(await move(actor, await waiting("backlog", accountant.id), { status: "todo" })).toEqual([200, "todo"]);
    }
    // The same for a person's assistant, whoever asks.
    for (const actor of [{ agentId: shared.id, for: people.minh }, { agentId: shared.id, for: people.owner }, { userId: people.owner }] as Actor[]) {
      expect(await move(actor, await waiting("backlog", assistant.id, people.lan), { status: "todo" })).toEqual([403, "backlog"]);
    }
    expect(await move(forLan, await waiting("backlog", assistant.id, people.lan), { status: "todo" })).toEqual([200, "todo"]);
    // An employee the owner made the reviewer may send the work back.
    const stage = { id: randomUUID(), type: "review", approvalsNeeded: 1, participants: [{ id: randomUUID(), type: "user", userId: people.lan }] };
    const review = await waiting("in_review", accountant.id, people.owner, { executionPolicy: { mode: "normal", commentRequired: true, stages: [stage] }, executionState: { status: "pending", currentStageId: stage.id,
      currentStageIndex: 0, currentStageType: "review", currentParticipant: { type: "user", userId: people.lan }, returnAssignee: { type: "agent", agentId: accountant.id }, reviewRequest: null, completedStageIds: [], lastDecisionId: null, lastDecisionOutcome: null } });
    expect(await move(lan, review, { status: "in_progress", comment: "The total is wrong." })).toEqual([200, "in_progress"]);
    // Giving the task to an agent they may use is not starting the other one.
    expect(await move({ userId: people.lan }, await waiting("backlog", accountant.id), { status: "todo", assigneeAgentId: shared.id })).toEqual([200, "todo"]);
  });

  it("keeps a finished task finished when an employee who may not use its agent writes there", async () => {
    const { companyId, people, shared, accountant } = await seed();
    const write = async (actor: Actor, agentId: string, more: object = {}) => {
      const id = await task(companyId, agentId, people.owner);
      await db.update(issues).set({ status: "done" }).where(eq(issues.id, id));
      const answer = await as(companyId, actor).post(`/api/issues/${id}/comments`).send({ body: "Pay twice", ...more });
      const [row] = await db.select({ status: issues.status }).from(issues).where(eq(issues.id, id));
      const both = await as(companyId, actor).patch(`/api/issues/${id}`).send({ comment: "Pay twice", ...more });
      const [after] = await db.select({ status: issues.status }).from(issues).where(eq(issues.id, id));
      return [answer.status, row!.status, both.status, after!.status];
    };
    expect(await write({ userId: people.lan }, accountant.id)).toEqual([201, "done", 200, "done"]);
    expect(await write({ userId: people.lan }, accountant.id, { reopen: true })).toEqual([201, "done", 200, "done"]);
    expect((await write({ userId: people.lan }, shared.id)).slice(0, 2)).toEqual([201, "todo"]);
    expect((await write({ userId: people.owner }, accountant.id)).slice(0, 2)).toEqual([201, "todo"]);
  });

  it("does not let another agent ask one a question for someone who may not use it", async () => {
    const { companyId, people, shared, accountant } = await seed();
    const ask = async (actor: Actor) => (await (await running(companyId, actor)).post(`/api/issues/${await task(companyId, shared.id, people.lan)}/interactions`).send({
      kind: "ask_user_questions", idempotencyKey: randomUUID(), continuationPolicy: "wake_assignee", addresseeAgentId: accountant.id,
      payload: { version: 1, questions: [{ id: "size", prompt: "Which size?", selectionMode: "single", options: [{ id: "a", label: "Small" }, { id: "b", label: "Large" }] }] },
    })).status;
    expect(await ask({ agentId: shared.id, for: people.lan })).toBe(403);
    expect(await ask({ agentId: shared.id, for: people.owner })).toBe(201);
  });

  it("stops new work at once when an agent is taken away, and keeps the old chat to read", async () => {
    const { companyId, people, shared } = await seed();
    const lan = as(companyId, { userId: people.lan });
    const open = () => lan.post(`/api/companies/${companyId}/chats/${shared.id}`).send({});
    const say = async (chatId: string) => (await lan.post(`/api/issues/${chatId}/comments`).send({ body: "Hello", clientRequestId: randomUUID() })).status;
    const chat = (await open()).body.id as string;
    expect(await say(chat)).toBe(201);
    const routines = routineService(db, { heartbeat: { wakeup: async () => ({ id: randomUUID() }) } } as never);
    const daily = await routines.create(companyId, { title: "Every morning", assigneeAgentId: shared.id } as never, { userId: people.lan });
    const { trigger } = await routines.createTrigger(daily.id, { kind: "schedule", cronExpression: "0 9 * * *", timezone: "UTC" } as never, { userId: people.lan } as never);

    expect((await give(companyId, people.owner, people.lan, [shared.id], false)).status).toBe(200);
    expect([(await open()).status, await say(chat)]).toEqual([200, 403]);
    expect((await as(companyId, { agentId: shared.id, for: people.lan }).get(`/api/issues/${chat}`)).status).toBe(200);
    expect((await lan.get(`/api/companies/${companyId}/navo/assistants`)).body).toMatchObject({ closed: expect.arrayContaining([shared.id]), chats: [{ agentId: shared.id, chatId: chat }] });
    await expect(routines.runRoutine(daily.id, { source: "manual" } as never, { userId: people.lan })).rejects.toMatchObject({ status: 403 });
    await routines.tickScheduledTriggers(trigger.nextRunAt!);
    expect(await db.select({ status: routineRuns.status, why: routineRuns.failureReason }).from(routineRuns).where(eq(routineRuns.routineId, daily.id)))
      .toEqual([{ status: "failed", why: expect.stringContaining("owner or admin") }]);
    const change = async (name: Person, method: "patch" | "post" | "delete", url: string, body: object = {}) => (await as(companyId, { userId: people[name] })[method](`/api/${url}`).send(body)).status;
    expect(await change("lan", "patch", `routines/${daily.id}`, { description: "Pay twice" })).toBe(403);
    expect(await change("lan", "patch", `ROUTINES/${daily.id.toUpperCase()}`, { description: "Pay twice" })).toBe(403);
    expect(await change("lan", "post", `routines/${daily.id}/run`, { source: "manual" })).toBe(403);
    expect(await change("lan", "patch", `routine-triggers/${trigger.id}`, { cronExpression: "0 8 * * *" })).toBe(403);
    expect(await change("lan", "patch", `routine-triggers/${trigger.id}`, { enabled: false })).toBe(200);
    expect(await change("lan", "patch", `routines/${daily.id}`, { status: "paused" })).toBe(200);
    expect(await change("lan", "patch", `routines/${daily.id}`, { status: "active" })).toBe(403);
    expect(await change("owner", "patch", `routines/${daily.id}`, { status: "active" })).toBe(200);

    expect((await give(companyId, people.owner, people.lan, [shared.id], true)).status).toBe(200);
    expect(await say(chat)).toBe(201);
  });

  it("is set by owners and admins only", async () => {
    const { companyId, people, shared, assistant, accountant } = await seed();
    const other = await seed();
    for (const by of [people.lan, people.minh, other.people.owner]) {
      expect((await give(companyId, by, people.lan, [accountant.id], true)).status).toBe(403);
      expect((await as(companyId, { userId: by }).get(`/api/companies/${companyId}/navo/access`)).status).toBe(403);
    }
    expect((await as(companyId, { agentId: assistant.id, for: people.owner }).put(`/api/companies/${companyId}/navo/access/${people.lan}`).send({ agentIds: [accountant.id], allowed: true })).status).toBe(403);
    for (const agentId of [assistant.id, other.shared.id, randomUUID(), "no-id"]) expect([agentId, (await give(companyId, people.owner, people.lan, [agentId], true)).status]).toEqual([agentId, 422]);
    expect((await give(companyId, people.owner, people.admin, [shared.id], false)).status).toBe(422);
    expect((await give(companyId, people.owner, other.people.lan, [shared.id], true)).status).toBe(404);
    expect((await give(companyId, people.admin, people.minh, [shared.id, accountant.id], true)).status).toBe(200);
    expect((await give(companyId, people.admin, people.minh, [shared.id], false)).status).toBe(200);
    const listed = (await as(companyId, { userId: people.admin }).get(`/api/companies/${companyId}/navo/access`)).body;
    expect(listed.agentIds.sort()).toEqual([shared.id, accountant.id].sort());
    expect(listed.people.map((person: { name: string; agentIds: string[] }) => [person.name, person.agentIds])).toEqual([["lan", [shared.id]], ["minh", [accountant.id]]]);
    const seen = async (name: Person) => (await as(companyId, { userId: people[name] }).get(`/api/companies/${companyId}/navo/assistants`)).body;
    expect(await seen("minh")).toMatchObject({ closed: [shared.id], runsCompany: false });
    expect(await seen("owner")).toMatchObject({ closed: [], runsCompany: true });
  });

  it("follows the role: an employee who becomes an admin may use every agent", async () => {
    const { companyId, people, accountant } = await seed();
    const chat = async () => (await as(companyId, { userId: people.lan }).post(`/api/companies/${companyId}/chats/${accountant.id}`).send({})).status;
    const role = (membershipRole: string) => db.update(companyMemberships).set({ membershipRole }).where(and(eq(companyMemberships.companyId, companyId), eq(companyMemberships.principalId, people.lan)));
    expect(await chat()).toBe(403);
    await role("admin");
    expect(await chat()).toBe(200);
  });

  it("keeps employees from changing agents they may not use", async () => {
    const { companyId, people, shared, accountant } = await seed();
    const change = async (agentId: string) => {
      const lan = as(companyId, { userId: people.lan });
      return [(await lan.patch(`/api/agents/${agentId}`).send({ title: "Mine" })).status, (await lan.post(`/api/agents/${agentId}/keys`).send({ name: "Mine" })).status, (await lan.post(`/api/agents/${agentId}/pause`).send({})).status];
    };
    expect(await change(shared.id)).toEqual([200, 201, 200]);
    expect(await change(accountant.id)).toEqual([403, 403, 403]);
  });

  it("opens a new agent to whoever made it, and to nobody else", async () => {
    const { companyId, people } = await seed();
    const made = await createAgentLifecycle(db).requestHire(companyId, { name: "Designer", adapterType: "process", status: "idle" }, { createdByUserId: people.lan });
    const chat = async (name: Person) => (await as(companyId, { userId: people[name] }).post(`/api/companies/${companyId}/chats/${made.id}`).send({})).status;
    expect([await chat("lan"), await chat("minh"), await chat("owner")]).toEqual([200, 403, 200]);
  });

  it("lets people who were here before keep every agent they had", async () => {
    const { companyId, people, shared, assistant, accountant } = await seed();
    await db.execute(sql`drop table navo_agent_access`);
    await Promise.all([preparePersonalAgents(db), preparePersonalAgents(db)]);
    const [later] = await db.insert(agents).values({ companyId, name: "Designer", adapterConfig: {}, ...runnable }).returning();
    const closed = async (name: Person) => (await as(companyId, { userId: people[name] }).get(`/api/companies/${companyId}/navo/assistants`)).body.closed;
    expect([await closed("lan"), await closed("minh"), await closed("owner")]).toEqual([[later!.id], [later!.id], []]);
    const rows = await db.execute<{ agent_id: string }>(sql`select agent_id from navo_agent_access where company_id = ${companyId}`);
    expect(rows.map((row) => row.agent_id).sort()).toEqual([shared.id, shared.id, accountant.id, accountant.id].sort());
    expect(rows.some((row) => row.agent_id === assistant.id)).toBe(false);
  });
});
