import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { agents, companies, createDb, heartbeatRuns, issues, userCompanyPreferences } from "@paperclipai/db";
import { recoveryPostgresSupport as support, startRecoveryPostgres } from "../../../../server/src/__tests__/helpers/recovery-postgres.js";
import { createAgentLifecycle } from "../../../../server/src/services/agent-lifecycle.js";
import { authorizationService } from "../../../../server/src/services/authorization.js";
import { heartbeatService } from "../../../../server/src/services/heartbeat.js";
import { issueService } from "../../../../server/src/services/issues.js";
import { routineService } from "../../../../server/src/services/routines.js";
import { personOf, preparePersonalAgents } from "../src/personal-agents.js";
import { api, seedCompany, type Actor, type Person, type SeedOptions } from "./company.js";

vi.mock("../../../../server/src/adapters/index.ts", async () => ({
  ...await vi.importActual<object>("../../../../server/src/adapters/index.ts"),
  getServerAdapter: () => ({ supportsLocalAgentJwt: false, execute: async () => ({ exitCode: 0, signal: null, timedOut: false, summary: "Done" }) }),
}));

(support.supported ? describe : describe.skip)("each person's own assistant", () => {
  let database: Awaited<ReturnType<typeof startRecoveryPostgres>>;
  let db: ReturnType<typeof createDb>;
  let heartbeat: ReturnType<typeof heartbeatService>;
  beforeAll(async () => {
    database = await startRecoveryPostgres("navo-personal-agents-");
    db = createDb(database.connectionString);
    heartbeat = heartbeatService(db);
  }, 90_000);
  afterEach(async () => { await heartbeat.drainActiveRunExecutions(); });
  afterAll(async () => {
    await db?.$client.end({ timeout: 5 });
    await database?.cleanup();
  });

  const seed = (options?: SeedOptions) => seedCompany(db, options);
  const as = (companyId: string, actor: Actor) => api(db, companyId, actor);

  it("lets only that person open a chat or give it a task, and leaves shared agents alone", async () => {
    const { companyId, people, shared, assistant } = await seed();
    for (const [name, expected] of [["lan", true], ["minh", false], ["admin", false], ["owner", false]] as const) {
      const api = as(companyId, { userId: people[name] });
      const chat = await api.post(`/api/companies/${companyId}/chats/${assistant.id}`).send({});
      expect([name, "chat", chat.status]).toEqual([name, "chat", expected ? 200 : 403]);
      const task = await api.post(`/api/companies/${companyId}/issues`).send({ title: `Order cups for ${name}`, assigneeAgentId: assistant.id });
      expect([name, "task", task.status]).toEqual([name, "task", expected ? 201 : 403]);
      const other = await api.post(`/api/companies/${companyId}/issues`).send({ title: `Write a post for ${name}`, assigneeAgentId: shared.id });
      expect([name, "shared task", other.status]).toEqual([name, "shared task", 201]);
      const moved = await api.patch(`/api/issues/${other.body.id}`).send({ assigneeAgentId: assistant.id });
      expect([name, "handed over", moved.status]).toEqual([name, "handed over", expected ? 200 : 403]);
      expect((await api.post(`/api/companies/${companyId}/chats/${shared.id}`).send({})).status).toBe(200);
    }
  });

  it("lets other agents reach it only while they work for that person", async () => {
    const { companyId, people, shared, assistant } = await seed();
    const decide = (agentId: string, person: string | null, action: "agent:wake" | "tasks:assign") => authorizationService(db).decide({
      actor: { type: "agent", source: "agent_jwt", agentId, companyId, onBehalfOfUserId: person }, action,
      resource: action === "agent:wake" ? { type: "agent", companyId, agentId: assistant.id } : { type: "issue", companyId, assigneeAgentId: assistant.id },
    });
    expect((await decide(shared.id, people.lan, "tasks:assign")).allowed).toBe(true);
    for (const person of [people.minh, people.owner, null]) {
      const decision = await decide(shared.id, person, "tasks:assign");
      expect(decision).toMatchObject({ allowed: false, reason: "deny_agent_interaction" });
    }
    expect((await decide(assistant.id, people.lan, "tasks:assign")).allowed).toBe(true);
    expect((await decide(assistant.id, people.lan, "agent:wake")).allowed).toBe(true);
    expect((await as(companyId, { agentId: shared.id, for: people.minh }).post(`/api/companies/${companyId}/issues`)
      .send({ title: "Order cups", assigneeAgentId: assistant.id })).status).toBe(403);
  });

  it("does not let anyone else start it by hand or on a schedule", async () => {
    const { companyId, people, assistant } = await seed();
    for (const name of ["owner", "admin", "minh"] as const) {
      expect((await as(companyId, { userId: people[name] }).post(`/api/agents/${assistant.id}/wakeup`).send({})).status).toBe(403);
      await expect(routineService(db).create(companyId, { title: "Every morning", assigneeAgentId: assistant.id } as never, { userId: people[name] }))
        .rejects.toMatchObject({ status: 403 });
    }
    expect(await routineService(db).create(companyId, { title: "Every morning", assigneeAgentId: assistant.id } as never, { userId: people.lan })).toBeTruthy();
  });

  it("starts a run only for its person's work, but accepts an admin's answer to a request", async () => {
    const { companyId, people, shared, assistant } = await seed();
    const task = async (agentId: string, userId: string) => (await issueService(db).create(companyId, {
      title: "Order cups", status: "todo", assigneeAgentId: agentId, createdByUserId: userId, responsibleUserId: userId, trustExplicitResponsibleUserId: true,
    } as never)).id as string;
    const wake = async (agentId: string, issueId: string, by: string, reason: string, source: "automation" | "assignment" = "automation") => {
      const run = await heartbeat.wakeup(agentId, {
        source, triggerDetail: "system", reason, payload: { issueId }, requestedByActorType: "user", requestedByActorId: by,
        contextSnapshot: { issueId, ...(reason === "issue_commented" ? { wakeCommentId: randomUUID() } : {}) },
      } as never);
      await heartbeat.drainActiveRunExecutions();
      return run !== null;
    };
    const mine = await task(assistant.id, people.lan);
    expect(await wake(assistant.id, mine, people.lan, "issue_assigned", "assignment")).toBe(true);
    expect(await wake(assistant.id, await task(assistant.id, people.lan), people.owner, "approval_approved")).toBe(true);
    const runs = async () => (await db.select().from(heartbeatRuns).where(eq(heartbeatRuns.agentId, assistant.id))).length;
    const before = await runs();
    expect(await wake(assistant.id, mine, people.owner, "issue_commented")).toBe(false);
    expect(await wake(assistant.id, mine, people.minh, "issue_assigned", "assignment")).toBe(false);
    expect(await wake(assistant.id, await task(assistant.id, people.minh), people.minh, "issue_commented")).toBe(false);
    expect(await wake(assistant.id, await task(assistant.id, people.owner), people.lan, "issue_commented")).toBe(false);
    expect(await runs()).toBe(before);
    expect(await wake(shared.id, await task(shared.id, people.minh), people.owner, "issue_assigned", "assignment")).toBe(true);
  });

  it("keeps coworkers from changing it, and lets the person and the people who run the company do so", async () => {
    const { companyId, people, shared, assistant } = await seed();
    const change = async (name: Person, agent: string) => {
      const api = as(companyId, { userId: people[name] });
      return [
        (await api.patch(`/api/agents/${agent}`).send({ title: `Renamed for ${name}` })).status,
        (await api.post(`/api/agents/${agent}/keys`).send({ name: `Key for ${name}` })).status,
        (await api.post(`/api/agents/${agent}/pause`).send({})).status,
        (await api.post(`/api/agents/${agent}/resume`).send({})).status,
      ];
    };
    for (const name of ["lan", "owner", "admin"] as const) expect([name, await change(name, assistant.id)]).toEqual([name, [200, 201, 200, 200]]);
    expect(await change("minh", assistant.id)).toEqual([403, 403, 403, 403]);
    expect(await change("minh", shared.id)).toEqual([200, 201, 200, 200]);
    const minh = as(companyId, { userId: people.minh });
    expect((await minh.patch(`/api/agents/lan-s-assistant?companyId=${companyId}`).send({ title: "Mine now" })).status).toBe(403);
    expect((await minh.delete(`/api/agents/${assistant.id}`)).status).toBe(403);
    const configure = (person: string | null) => authorizationService(db).decide({
      actor: { type: "agent", source: "agent_jwt", agentId: shared.id, companyId, onBehalfOfUserId: person },
      action: "agent_config:update", resource: { type: "agent", companyId, agentId: assistant.id },
    });
    expect((await configure(people.minh)).allowed).toBe(false);
    expect((await db.select().from(agents).where(eq(agents.id, assistant.id)))[0]!.title).toBe("Renamed for admin");
  });

  it("offers a person only their own assistant", async () => {
    const { companyId, people, shared, assistant } = await seed();
    const url = `/api/companies/${companyId}/primary-agent/me`;
    expect((await as(companyId, { userId: people.lan }).get(url)).body.primaryAgentId).toBe(assistant.id);
    expect((await as(companyId, { userId: people.minh }).get(url)).body.primaryAgentId).toBeNull();
    for (const name of ["minh", "owner", "admin"] as const) {
      expect((await as(companyId, { userId: people[name] }).put(url).send({ primaryAgentId: assistant.id })).status).toBe(422);
    }
    expect((await as(companyId, { userId: people.lan }).put(url).send({ primaryAgentId: shared.id })).status).toBe(422);
    expect((await as(companyId, { userId: people.lan }).put(url).send({ primaryAgentId: assistant.id })).status).toBe(200);
    expect((await as(companyId, { userId: people.minh }).get(`/api/companies/${companyId}/navo/assistants`)).body).toEqual({ mine: [], others: [assistant.id], closed: [], runsCompany: false, chats: [] });
    expect((await as(companyId, { userId: people.lan }).get(`/api/companies/${companyId}/navo/assistants`)).body)
      .toEqual({ mine: [{ agentId: assistant.id, status: "idle" }], others: [], closed: [], runsCompany: false, chats: [] });
    const chat = await as(companyId, { userId: people.lan }).post(`/api/companies/${companyId}/chats/${assistant.id}`).send({});
    const chats = async (name: Person) => (await as(companyId, { userId: people[name] }).get(`/api/companies/${companyId}/navo/assistants`)).body.chats;
    for (const name of ["owner", "admin"] as const) expect(await chats(name)).toEqual([{ agentId: assistant.id, chatId: chat.body.id, person: "lan" }]);
    expect([await chats("minh"), await chats("lan")]).toEqual([[], []]);
  });

  it("makes an assistant like the shared agents, without their secrets, once", async () => {
    const { companyId, people, assistant } = await seed();
    const minh = as(companyId, { userId: people.minh });
    const made = await minh.post(`/api/companies/${companyId}/navo/assistant`).send({ name: "Minh's assistant" });
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    const [row] = await db.select().from(agents).where(eq(agents.id, made.body.id));
    expect(row).toMatchObject({ name: "Minh's assistant", adapterType: "process", adapterConfig: { command: "node", args: ["work.mjs"] } });
    expect(JSON.stringify(row!.adapterConfig)).not.toMatch(/SHOP_TOKEN|hidden|navo-marketer/);
    expect(await personOf(db, made.body.id)).toBe(people.minh);
    expect((await minh.get(`/api/companies/${companyId}/primary-agent/me`)).body.primaryAgentId).toBe(made.body.id);
    expect((await minh.post(`/api/companies/${companyId}/navo/assistant`).send({ name: "Second" })).status).toBe(409);
    expect((await minh.post(`/api/companies/${companyId}/chats/${made.body.id}`).send({})).status).toBe(200);
    expect((await as(companyId, { userId: people.lan }).post(`/api/companies/${companyId}/chats/${made.body.id}`).send({})).status).toBe(403);
    expect(await personOf(db, assistant.id)).toBe(people.lan);
  });

  it("waits for approval when the company asks for it", async () => {
    const { companyId, people } = await seed({ approval: true });
    const minh = as(companyId, { userId: people.minh });
    const made = await minh.post(`/api/companies/${companyId}/navo/assistant`).send({ name: "Minh's assistant" });
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    const agentId = made.body.agent.id as string;
    const listed = async () => (await minh.get(`/api/companies/${companyId}/navo/assistants`)).body.mine;
    expect(await listed()).toEqual([{ agentId, status: "pending_approval" }]);
    expect((await minh.get(`/api/companies/${companyId}/primary-agent/me`)).body.primaryAgentId).toBeNull();
    expect((await minh.post(`/api/companies/${companyId}/navo/assistant`).send({ name: "Second" })).status).toBe(409);
    await createAgentLifecycle(db).approveHire(agentId, people.owner);
    expect((await minh.get(`/api/companies/${companyId}/primary-agent/me`)).body.primaryAgentId).toBe(agentId);
  });

  it("gives the founder the first agent and shares the ones made later", async () => {
    const [company] = await db.insert(companies).values({ name: "New", issuePrefix: `F${randomUUID().replaceAll("-", "").slice(0, 7).toUpperCase()}` }).returning();
    const hire = (name: string, createdByUserId: string) => createAgentLifecycle(db).requestHire(company!.id, { name, adapterType: "process", status: "idle" }, { createdByUserId });
    const first = await hire("Chief of Staff", "founder");
    const second = await hire("Marketer", "founder");
    const third = await hire("Designer", "employee");
    expect(await Promise.all([first, second, third].map((agent) => personOf(db, agent.id)))).toEqual(["founder", null, null]);
  });

  it("starts from existing choices: one person's agent becomes theirs, a shared choice stays shared", async () => {
    const { companyId, people, shared, assistant } = await seed();
    const [talkedTo] = await db.insert(agents).values({ companyId, name: "Support", role: "general", status: "idle", adapterType: "process" }).returning();
    await db.execute(sql`drop table navo_personal_agents`);
    await db.insert(userCompanyPreferences).values([
      { companyId, userId: people.lan, primaryAgentId: assistant.id, primaryAgentInitialized: true },
      { companyId, userId: people.owner, primaryAgentId: shared.id, primaryAgentInitialized: true },
      { companyId, userId: people.minh, primaryAgentId: shared.id, primaryAgentInitialized: true },
      { companyId, userId: people.admin, primaryAgentId: talkedTo!.id, primaryAgentInitialized: true },
    ]);
    await db.insert(issues).values({ companyId, title: "Chat with Support", status: "in_review", assigneeAgentId: talkedTo!.id,
      conversationAgentId: talkedTo!.id, conversationUserId: people.minh, conversationState: "waiting" });
    await Promise.all([preparePersonalAgents(db), preparePersonalAgents(db)]);
    expect(await Promise.all([assistant, shared, talkedTo!].map((agent) => personOf(db, agent.id)))).toEqual([people.lan, null, null]);
  });
});
