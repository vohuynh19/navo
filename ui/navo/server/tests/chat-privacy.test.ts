import { randomUUID } from "node:crypto";
import express from "express";
import request from "supertest";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  agents,
  companies,
  companyMemberships,
  createDb,
  issueAccessGrants,
  issueComments,
  issues,
} from "@paperclipai/db";
import { recoveryPostgresSupport as support, startRecoveryPostgres } from "../../../../server/src/__tests__/helpers/recovery-postgres.js";
import { errorHandler } from "../../../../server/src/middleware/index.js";
import { issueRoutes } from "../../../../server/src/routes/issues.js";
import { ensureHumanRoleDefaultGrants } from "../../../../server/src/services/principal-access-compatibility.js";
import { issueService } from "../../../../server/src/services/issues.js";

type Role = "owner" | "admin" | "operator" | "viewer";
const secret = "The supplier will drop the price on Friday";

(support.supported ? describe : describe.skip)("who can read a person's agent chat", () => {
  let database: Awaited<ReturnType<typeof startRecoveryPostgres>>;
  let db: ReturnType<typeof createDb>;
  beforeAll(async () => {
    database = await startRecoveryPostgres("paperclip-agent-chat-privacy-");
    db = createDb(database.connectionString);
  }, 90_000);
  afterAll(async () => {
    await db?.$client.end({ timeout: 5 });
    await database?.cleanup();
  });

  async function addMember(companyId: string, membershipRole: Role) {
    const userId = randomUUID();
    await db.insert(companyMemberships).values({
      companyId, principalType: "user", principalId: userId, status: "active", membershipRole,
    });
    await ensureHumanRoleDefaultGrants(db, { companyId, principalId: userId, membershipRole, grantedByUserId: null });
    return userId;
  }

  async function seed() {
    const issuePrefix = `CP${randomUUID().replaceAll("-", "").slice(0, 6).toUpperCase()}`;
    const [company] = await db.insert(companies).values({ name: "Chat privacy", issuePrefix }).returning();
    const [assistant, other] = await db.insert(agents).values(["Assistant", "Marketer"].map((name) => ({
      companyId: company.id, name, role: "general", status: "idle" as const, adapterType: "process",
    }))).returning();
    const people = {
      person: await addMember(company.id, "operator"),
      owner: await addMember(company.id, "owner"),
      admin: await addMember(company.id, "admin"),
      operator: await addMember(company.id, "operator"),
      viewer: await addMember(company.id, "viewer"),
    };
    const chat = await issueService(db).create(company.id, {
      title: "Chat with Assistant", assigneeAgentId: assistant.id, conversationAgentId: assistant.id,
      conversationUserId: people.person, conversationState: "waiting", status: "in_review",
      createdByUserId: people.person,
    });
    await db.insert(issueComments).values({
      companyId: company.id, issueId: chat.id, authorType: "user", authorUserId: people.person, body: secret,
    });
    return { company, assistant, other, people, chat };
  }

  function appFor(actor: Express.Request["actor"]) {
    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => { req.actor = actor; next(); });
    app.use("/api", issueRoutes(db, { wakeup: async () => null } as never));
    app.use(errorHandler);
    return app;
  }
  const asUser = (companyId: string, userId: string) =>
    appFor({ type: "board", source: "session", userId, companyIds: [companyId], isInstanceAdmin: false });
  const asAgent = (companyId: string, agentId: string, onBehalfOfUserId: string | null, membershipRole: Role = "operator") =>
    appFor({
      type: "agent", source: "agent_jwt", agentId, companyId, onBehalfOfUserId,
      onBehalfOfMemberships: onBehalfOfUserId ? [{ companyId, membershipRole, status: "active" }] : [],
    });

  async function reads(app: express.Express, companyId: string, chatId: string) {
    const [detail, comments, search] = await Promise.all([
      request(app).get(`/api/issues/${chatId}`),
      request(app).get(`/api/issues/${chatId}/comments`),
      request(app).get(`/api/companies/${companyId}/issues`).query({ q: "Chat with Assistant" }),
    ]);
    expect(search.status, JSON.stringify(search.body)).toBe(200);
    return {
      detail: detail.status,
      comments: comments.status,
      text: JSON.stringify(comments.body).includes(secret),
      found: (search.body as Array<{ id: string }>).some((issue) => issue.id === chatId),
    };
  }
  const readable = { detail: 200, comments: 200, text: true, found: true };
  const hidden = { detail: 404, comments: 404, text: false, found: false };

  it("lets the person, owners and admins read the chat, and hides it from other members", async () => {
    const { company, people, chat } = await seed();
    const read = (userId: string) => reads(asUser(company.id, userId), company.id, chat.id);
    expect(await read(people.person)).toEqual(readable);
    expect(await read(people.owner)).toEqual(readable);
    expect(await read(people.admin)).toEqual(readable);
    expect(await read(people.operator)).toEqual(hidden);
    expect(await read(people.viewer)).toEqual(hidden);
  });

  it("keeps an owner of another company out and drops access with the admin role", async () => {
    const { company, people, chat } = await seed();
    const elsewhere = await seed();
    await db.insert(companyMemberships).values({
      companyId: company.id, principalType: "user", principalId: elsewhere.people.owner,
      status: "active", membershipRole: "operator",
    });
    await ensureHumanRoleDefaultGrants(db, {
      companyId: company.id, principalId: elsewhere.people.owner, membershipRole: "operator", grantedByUserId: null,
    });
    expect(await reads(asUser(company.id, elsewhere.people.owner), company.id, chat.id)).toEqual(hidden);
    expect(await reads(asUser(company.id, people.admin), company.id, chat.id)).toEqual(readable);
  });

  it("lets owners and admins read but not write in another person's chat", async () => {
    const { company, people, chat } = await seed();
    for (const userId of [people.owner, people.admin]) {
      const response = await request(asUser(company.id, userId)).post(`/api/issues/${chat.id}/comments`)
        .send({ body: "Hello", clientRequestId: randomUUID() });
      expect(response.status).toBe(403);
    }
  });

  it("applies the same rule to a chat that is marked private, and honors an explicit share", async () => {
    const { company, people, chat } = await seed();
    const made = await request(asUser(company.id, people.person)).patch(`/api/issues/${chat.id}`).send({ visibility: "private" });
    expect(made.status, JSON.stringify(made.body)).toBe(200);
    expect(await reads(asUser(company.id, people.owner), company.id, chat.id)).toEqual(readable);
    expect(await reads(asUser(company.id, people.admin), company.id, chat.id)).toEqual(readable);
    expect(await reads(asUser(company.id, people.operator), company.id, chat.id)).toEqual(hidden);
    await db.insert(issueAccessGrants).values({
      companyId: company.id, issueId: chat.id, subjectType: "user", subjectId: people.operator,
      source: "explicit", grantedByUserId: people.person,
    });
    expect(await reads(asUser(company.id, people.operator), company.id, chat.id)).toEqual(readable);
    expect(await reads(asUser(company.id, people.viewer), company.id, chat.id)).toEqual(hidden);
  });

  it("limits agents to the chats of the person they act for", async () => {
    const { company, assistant, other, people, chat } = await seed();
    const read = (agentId: string, userId: string | null, role?: Role) =>
      reads(asAgent(company.id, agentId, userId, role), company.id, chat.id);
    expect(await read(assistant.id, people.person)).toEqual(readable);
    expect(await read(other.id, people.person)).toEqual(readable);
    expect(await read(assistant.id, null)).toEqual(readable);
    expect(await read(other.id, null)).toEqual(hidden);
    expect(await read(other.id, people.operator)).toEqual(hidden);
    expect(await read(assistant.id, people.operator)).toEqual(hidden);
    expect(await read(other.id, people.owner, "owner")).toEqual(hidden);
  });

  it("does not hide ordinary tasks that come from the chat", async () => {
    const { company, other, people, chat } = await seed();
    const task = await issueService(db).create(company.id, {
      title: "Write the spring menu", assigneeAgentId: other.id, createdByUserId: people.person,
    });
    await db.update(issues).set({ originIssueId: chat.id }).where(eq(issues.id, task.id));
    for (const userId of [people.operator, people.viewer, people.owner]) {
      expect((await request(asUser(company.id, userId)).get(`/api/issues/${task.id}`)).status).toBe(200);
    }
  });
});
