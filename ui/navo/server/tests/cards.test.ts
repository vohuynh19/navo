import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { agents, budgetIncidents, budgetPolicies, companies, companyMemberships, createDb, invites, issueThreadInteractions, joinRequests } from "@paperclipai/db";
import { recoveryPostgresSupport as support, startRecoveryPostgres } from "../../../../server/src/__tests__/helpers/recovery-postgres.js";
import { attentionService } from "../../../../server/src/services/attention.js";
import { issueService } from "../../../../server/src/services/issues.js";
import { issueThreadInteractionService } from "../../../../server/src/services/issue-thread-interactions.js";
import { seedCompany } from "./company.js";

// Everything and Duyệt show a person's own cards only, so each card has to be somebody's.
(support.supported ? describe : describe.skip)("whose card it is", () => {
  let database: Awaited<ReturnType<typeof startRecoveryPostgres>>;
  let db: ReturnType<typeof createDb>;
  beforeAll(async () => {
    database = await startRecoveryPostgres("navo-cards-");
    db = createDb(database.connectionString);
  }, 90_000);
  afterAll(async () => {
    await db?.$client.end({ timeout: 5 });
    await database?.cleanup();
  });

  const DAY = 86_400_000;
  async function seed() {
    const company = await seedCompany(db);
    const { companyId, people, shared } = company;
    /** A card on work that no person created. `days`: how long it has waited. */
    const ask = async (title: string, more: object = {}, days = 0) => {
      const task = await issueService(db).create(companyId, { title, status: "in_progress", assigneeAgentId: shared.id, trustExplicitResponsibleUserId: true, ...more } as never);
      const card = await issueThreadInteractionService(db).create(task, {
        kind: "request_confirmation", idempotencyKey: "publish", continuationPolicy: "wake_assignee", payload: { version: 1, prompt: "Publish the post?" },
      } as never, { agentId: shared.id });
      const since = new Date(Date.now() - days * DAY);
      if (days) await db.update(issueThreadInteractions).set({ createdAt: since, updatedAt: since }).where(eq(issueThreadInteractions.id, card.id));
    };
    const list = async (userId: string, view = "mine") => {
      const feed = await attentionService(db).list(companyId, { view, userId, actor: { type: "board", userId } } as never);
      const names = feed.items.map((item) => item.relatedIssue?.title ?? item.sourceKind).sort();
      // The number next to Everything comes from a shorter read of the same list.
      const count = await attentionService(db).list(companyId, { view, userId, actor: { type: "board", userId }, countsOnly: true } as never);
      if (view === "mine") expect(count.viewCounts?.mine).toBe(names.length);
      return names;
    };
    return { companyId, people, shared, ask, list };
  }

  it("is the owner's when nobody asked for the work, however long it waits", async () => {
    const { people, shared, ask, list } = await seed();
    await ask("Clean up", { createdByAgentId: shared.id });
    await ask("Tidy the files", { createdByAgentId: shared.id }, 9);
    expect(await list(people.owner)).toEqual(["Clean up", "Tidy the files"]);
    for (const other of [people.admin, people.lan, people.minh]) expect(await list(other)).toEqual([]);
  });

  it("is the person's the work is done for, such as the one whose schedule started it", async () => {
    const { companyId, people, ask, list } = await seed();
    await ask("Morning report", { originKind: "routine_execution", responsibleUserId: people.lan });
    expect([await list(people.lan), await list(people.owner)]).toEqual([["Morning report"], []]);
    await db.update(companyMemberships).set({ status: "suspended" }).where(eq(companyMemberships.principalId, people.lan));
    expect(await list(people.owner)).toEqual(["Morning report"]);
    expect(companyId).toBeTruthy();
  });

  it("goes to someone else when the company chose who decides", async () => {
    const { companyId, people, shared, ask, list } = await seed();
    await ask("Clean up", { createdByAgentId: shared.id });
    await db.update(companies).set({ defaultDecisionOwnerUserId: people.admin }).where(eq(companies.id, companyId));
    expect([await list(people.admin), await list(people.owner)]).toEqual([["Clean up"], []]);
  });

  it("is the owner's when it is about the whole company, and stays in the company's list", async () => {
    const { companyId, people, shared, list } = await seed();
    await db.update(agents).set({ status: "error", errorReason: "Out of memory" }).where(eq(agents.id, shared.id));
    const [invite] = await db.insert(invites).values({ companyId, tokenHash: randomUUID(), expiresAt: new Date(Date.now() + DAY) }).returning();
    await db.insert(joinRequests).values({ inviteId: invite!.id, companyId, requestType: "human", requestIp: "127.0.0.1", requestEmailSnapshot: "new@example.test" });
    const [policy] = await db.insert(budgetPolicies).values({ companyId, scopeType: "company", scopeId: companyId, windowKind: "calendar_month_utc", amount: 100 }).returning();
    await db.insert(budgetIncidents).values({ companyId, policyId: policy!.id, scopeType: "company", scopeId: companyId, metric: "billed_cents", windowKind: "calendar_month_utc",
      windowStart: new Date(), windowEnd: new Date(Date.now() + DAY), thresholdType: "hard", amountLimit: 100, amountObserved: 120 });
    const all = ["agent_error_alert", "budget_alert", "join_request"];
    expect(await list(people.owner)).toEqual(all);
    expect(await list(people.owner, "company")).toEqual(all);
    for (const other of [people.admin, people.lan]) expect(await list(other)).toEqual([]);
    // Someone who only decides about work may not be allowed to settle these.
    await db.update(companies).set({ defaultDecisionOwnerUserId: people.lan }).where(eq(companies.id, companyId));
    expect(await list(people.owner)).toEqual(all);
  });
});
