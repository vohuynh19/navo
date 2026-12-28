import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { agents, chatTaskHandoffs, createDb, issues, issueThreadInteractions } from "@paperclipai/db";
import { recoveryPostgresSupport as support, startRecoveryPostgres } from "../../../../server/src/__tests__/helpers/recovery-postgres.js";
import { createHeartbeatRunPreparation } from "../../../../server/src/services/heartbeat/run-preparation.js";
import { prepareHeartbeatTaskContext } from "../../../../server/src/services/heartbeat/task-context.js";
import { attentionService } from "../../../../server/src/services/attention.js";
import { issueService } from "../../../../server/src/services/issues.js";
import { issueThreadInteractionService } from "../../../../server/src/services/issue-thread-interactions.js";
import { allowAgents } from "../src/agent-access.js";
import { makePersonal } from "../src/personal-agents.js";
import { api, runnable, seedCompany } from "./company.js";

// Lan may use Marketer, not Accountant. The boss has an assistant too.
(support.supported ? describe : describe.skip)("an assistant that hands work on", () => {
  let database: Awaited<ReturnType<typeof startRecoveryPostgres>>;
  let db: ReturnType<typeof createDb>;
  beforeAll(async () => {
    database = await startRecoveryPostgres("navo-handing-on-");
    db = createDb(database.connectionString);
  }, 90_000);
  afterAll(async () => {
    await db?.$client.end({ timeout: 5 });
    await database?.cleanup();
  });

  async function seed() {
    const company = await seedCompany(db, { access: ["lan"] });
    const add = async (name: string, more: Partial<typeof agents.$inferInsert> = {}) =>
      (await db.insert(agents).values({ companyId: company.companyId, name, adapterConfig: {}, ...runnable, ...more }).returning())[0]!;
    const accountant = await add("Accountant");
    const boss = await add("Boss's assistant");
    await makePersonal(db, company.companyId, company.people.owner, boss.id);
    await db.update(agents).set({ title: "Marketing", capabilities: "Writes posts and plans ads" }).where(eq(agents.id, company.shared.id));
    return { ...company, accountant, boss, add };
  }

  const chat = async (companyId: string, userId: string, agentId: string) => {
    const opened = await api(db, companyId, { userId }).post(`/api/companies/${companyId}/chats/${agentId}`).send({});
    expect(opened.status, JSON.stringify(opened.body)).toBe(200);
    return opened.body.id as string;
  };

  /** What the agent is told when it starts on this task or chat. */
  async function told(issueId: string, agentId: string) {
    const [issue] = await db.select().from(issues).where(eq(issues.id, issueId));
    const [agent] = await db.select().from(agents).where(eq(agents.id, agentId));
    const context: Record<string, unknown> = { issueId };
    await prepareHeartbeatTaskContext(db, {
      run: { id: randomUUID() }, agent: agent!, task: { issueRef: issue!, issueContext: issue as never, context, taskSession: null },
      policy: { trustPreset: { kind: "standard" }, experimentalInstanceSettings: {} },
      services: { issuesSvc: { getAncestors: async () => [] }, getPinnedSkillTestContext: createHeartbeatRunPreparation(db).getPinnedSkillTestContext },
    } as never);
    return Object.entries(context).filter(([key, value]) => key.startsWith("paperclipTaskMarkdown") && typeof value === "string").map(([, value]) => value as string);
  }

  it("tells an assistant to choose among the agents its person may use", async () => {
    const { companyId, people, shared, assistant, accountant, boss, add } = await seed();
    const paused = await add("Night shift", { status: "paused" });
    const gone = await add("Former agent", { status: "terminated" });
    await allowAgents(db, companyId, people.lan, [paused.id, gone.id]);
    const prompts = await told(await chat(companyId, people.lan, assistant.id), assistant.id);
    expect(prompts.length).toBeGreaterThan(1);
    for (const text of prompts) {
      expect(text).toContain(JSON.stringify({ id: shared.id, name: "Marketer", title: "Marketing", capabilities: "Writes posts and plans ads" }));
      expect(text).toContain(JSON.stringify({ id: paused.id, name: "Night shift", paused: true }));
      for (const other of [accountant, boss, gone]) expect(text).not.toContain(other.id);
      // Paperclip's own rule says the opposite.
      expect(text).not.toMatch(/perceived suitability|Default the assignee to|explicitly specifies that (owner|assignee)/);
    }
    const owner = (await told(await chat(companyId, people.owner, boss.id), boss.id))[0]!;
    for (const agent of [shared, accountant, paused]) expect(owner).toContain(agent.id);
    expect(owner).not.toContain(assistant.id);
  });

  it("leaves every other chat and task as Paperclip has it", async () => {
    const { companyId, people, shared, assistant } = await seed();
    const [withShared] = await told(await chat(companyId, people.lan, shared.id), shared.id);
    expect(withShared).toContain("Do not choose a different agent based on perceived suitability");
    expect(withShared).not.toContain("Handing work on");
    const task = await issueService(db).create(companyId, { title: "Order cups", status: "todo", assigneeAgentId: assistant.id, createdByUserId: people.lan } as never);
    expect((await told(task.id, assistant.id))[0]).not.toContain("Handing work on");
  });

  it("does not let an assistant answer a card", async () => {
    const { companyId, people, shared, assistant } = await seed();
    const task = await issueService(db).create(companyId, { title: "Post for Tet", status: "in_progress", assigneeAgentId: shared.id, createdByAgentId: assistant.id, responsibleUserId: people.lan, trustExplicitResponsibleUserId: true } as never);
    const [card] = await db.insert(issueThreadInteractions).values({
      companyId, issueId: task.id, kind: "request_confirmation", status: "pending", continuationPolicy: "wake_assignee", createdByAgentId: shared.id, title: "Publish?",
      requestedResolverPolicy: "anyone", effectiveResolverPolicy: "anyone", resolverPolicyProvenance: "inherited", effectiveResolverPolicySource: "requested",
      payload: { version: 1, prompt: "Publish the post?" },
    } as never).returning();
    const as = api(db, companyId, { agentId: assistant.id, for: people.lan });
    const answer = (address: string) => as.post(`/api/issues/${task.id}/${address}`).send({}).then(({ status, body }) => [status, body.error]);
    const refused = [403, "An assistant does not answer requests. The person it works for does."];
    for (const how of ["accept", "reject", "respond", "verdicts", "decision", "dismiss", "skip", "ACCEPT/"]) expect([how, ...await answer(`interactions/${card!.id}/${how}`)]).toEqual([how, ...refused]);
    for (const how of ["approve", "reject"]) expect(await answer(how)).toEqual(refused);
    // Writing down what its person said in the chat, and taking back a request of its own, are not its decisions.
    for (const how of ["resolve-from-comment", "withdraw"]) expect((await answer(`interactions/${card!.id}/${how}`))[1]).not.toBe(refused[1]);
    const [still] = await db.select({ status: issueThreadInteractions.status }).from(issueThreadInteractions).where(eq(issueThreadInteractions.id, card!.id));
    expect(still!.status).toBe("pending");
    expect((await api(db, companyId, { userId: people.lan }).post(`/api/issues/${task.id}/interactions/${card!.id}/accept`).send({})).status).toBe(200);
  });

  it("sends a question for an assistant to its person", async () => {
    const { companyId, people, shared, assistant, accountant } = await seed();
    const task = await issueService(db).create(companyId, { title: "Post for Tet", status: "in_progress", assigneeAgentId: shared.id, createdByAgentId: assistant.id, responsibleUserId: people.lan, trustExplicitResponsibleUserId: true } as never);
    const ask = async (addresseeAgentId: string) => {
      const card = await issueThreadInteractionService(db).create(task, {
        kind: "ask_user_questions", idempotencyKey: `which-size-${addresseeAgentId}`, continuationPolicy: "wake_assignee", addresseeAgentId,
        payload: { version: 1, questions: [{ id: "size", prompt: "Which size?", selectionMode: "single", options: [{ id: "a", label: "Small" }, { id: "b", label: "Large" }] }] },
      } as never, { agentId: shared.id });
      return { id: card.id, person: card.addresseeUserId ?? null, agent: card.addresseeAgentId ?? null };
    };
    const first = await ask(assistant.id);
    expect(first).toMatchObject({ person: people.lan, agent: null });
    expect((await ask(assistant.id)).id).toBe(first.id);
    expect(await ask(accountant.id)).toMatchObject({ person: null, agent: accountant.id });
  });

  it("puts requests on work an assistant handed on in its person's list", async () => {
    const { companyId, people, shared, assistant, accountant } = await seed();
    const chatId = await chat(companyId, people.lan, assistant.id);
    const make = (title: string, by: string, more = {}) => issueService(db).create(companyId, { title, status: "in_progress", assigneeAgentId: shared.id, createdByAgentId: by, ...more } as never);
    const ask = (task: { id: string; companyId: string }) => issueThreadInteractionService(db).create(task, {
      kind: "request_confirmation", idempotencyKey: "publish", continuationPolicy: "wake_assignee", payload: { version: 1, prompt: "Publish the post?" },
    } as never, { agentId: shared.id });
    const fromChat = await make("Post for Tet", assistant.id);
    await db.insert(chatTaskHandoffs).values({ taskId: fromChat.id, companyId, conversationId: chatId, agentId: assistant.id, sessionGeneration: 0 });
    const part = await make("Photos for the post", shared.id, { parentId: fromChat.id });
    const later = await make("Post for New Year", assistant.id);
    const nobodys = await make("Clean up", accountant.id);
    for (const task of [fromChat, part, later, nobodys]) await ask(task);
    const list = async (userId: string) => (await attentionService(db).list(companyId, { view: "mine", userId, actor: { type: "board", userId } } as never))
      .items.map((item) => item.relatedIssue?.title).sort();
    expect(await list(people.lan)).toEqual(["Photos for the post", "Post for New Year", "Post for Tet"]);
    expect(await list(people.minh)).toEqual([]);
    // Nobody asked for this one, so the owner of the company gets it.
    expect(await list(people.owner)).toEqual(["Clean up"]);
  });

  it("lists the open work that came out of a person's own chat", async () => {
    const { companyId, people, shared, assistant } = await seed();
    const chatId = await chat(companyId, people.lan, assistant.id);
    const hand = async (title: string, status: string) => {
      const task = await issueService(db).create(companyId, { title, status, assigneeAgentId: shared.id, createdByAgentId: assistant.id, responsibleUserId: people.lan, trustExplicitResponsibleUserId: true } as never);
      await db.insert(chatTaskHandoffs).values({ taskId: task.id, companyId, conversationId: chatId, agentId: assistant.id, sessionGeneration: 0 });
      return task;
    };
    const post = await hand("Post for Tet", "in_progress");
    await hand("Old post", "done");
    await hand("Dropped post", "cancelled");
    const list = async (userId: string) => (await api(db, companyId, { userId }).get(`/api/companies/${companyId}/navo/handed-on`)).body;
    expect(await list(people.lan)).toEqual([{ id: post.id, identifier: post.identifier, title: "Post for Tet", status: "in_progress", agentId: shared.id }]);
    for (const other of [people.minh, people.owner]) expect(await list(other)).toEqual([]);
  });
});
