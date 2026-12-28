// A company with an owner, an admin and two employees, one shared agent and Lan's assistant.
import { randomUUID } from "node:crypto";
import os from "node:os";
import path from "node:path";
import express from "express";
import request from "supertest";
import { agents, authUsers, companies, companyMemberships, type Db } from "@paperclipai/db";
import { errorHandler } from "../../../../server/src/middleware/index.js";
import { agentRoutes } from "../../../../server/src/routes/agents.js";
import { issueRoutes } from "../../../../server/src/routes/issues.js";
import { routineRoutes } from "../../../../server/src/routes/routines.js";
import { primaryAgentRoutes } from "../../../../server/src/routes/primary-agent.js";
import { ensureHumanRoleDefaultGrants } from "../../../../server/src/services/principal-access-compatibility.js";
import { allowAgents } from "../src/agent-access.js";
import { makePersonal } from "../src/personal-agents.js";
import { navoRoutes } from "../src/routes.js";

const ROLES = { owner: "owner", admin: "admin", lan: "operator", minh: "operator" } as const;
export type Person = keyof typeof ROLES;
/** `run`: the run an agent acts from. Paperclip asks for one before an agent changes a task that is not its own. */
export type Actor = { userId: string } | { agentId: string; for: string | null; run?: string };
/** `access`: the employees who may use the shared agent. */
export interface SeedOptions { approval?: boolean; access?: Person[] }

export async function seedCompany(db: Db, { approval = false, access = ["lan", "minh"] }: SeedOptions = {}) {
  const [company] = await db.insert(companies).values({
    name: "Lumi", issuePrefix: `N${randomUUID().replaceAll("-", "").slice(0, 7).toUpperCase()}`, requireBoardApprovalForNewAgents: approval,
  }).returning();
  const people = {} as Record<Person, string>;
  for (const [name, membershipRole] of Object.entries(ROLES)) {
    const id = people[name as Person] = randomUUID();
    await db.insert(authUsers).values({ id, name, email: `${id}@example.test`, emailVerified: true, createdAt: new Date(), updatedAt: new Date() });
    await db.insert(companyMemberships).values({ companyId: company!.id, principalType: "user", principalId: id, status: "active", membershipRole });
    await ensureHumanRoleDefaultGrants(db, { companyId: company!.id, principalId: id, membershipRole, grantedByUserId: null });
  }
  const [shared, assistant] = await db.insert(agents).values([
    { name: "Marketer", adapterConfig: { command: "node", args: ["work.mjs"], env: { SHOP_TOKEN: "hidden" }, cwd: path.join(os.tmpdir(), "navo-marketer") } },
    { name: "Lan's assistant", adapterConfig: {} },
  ].map((agent) => ({ ...agent, ...runnable, companyId: company!.id }))).returning();
  await makePersonal(db, company!.id, people.lan, assistant!.id);
  for (const name of access) await allowAgents(db, company!.id, people[name], [shared!.id]);
  return { companyId: company!.id, people, shared: shared!, assistant: assistant! };
}

/** What an agent needs to start a run in a test. */
export const runnable = { role: "general", status: "idle" as const, adapterType: "process", runtimeConfig: { heartbeat: { enabled: true, wakeOnDemand: true } } };

/** The API as one person, or as an agent that works for someone. */
export function api(db: Db, companyId: string, actor: Actor) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.actor = "userId" in actor
      ? { type: "board", source: "session", userId: actor.userId, companyIds: [companyId], isInstanceAdmin: false,
        memberships: [{ companyId, membershipRole: "operator", status: "active" }] }
      : { type: "agent", source: "agent_jwt", agentId: actor.agentId, companyId, runId: actor.run, onBehalfOfUserId: actor.for,
        onBehalfOfMemberships: actor.for ? [{ companyId, membershipRole: "operator", status: "active" }] : [] };
    next();
  });
  const routes = express.Router();
  routes.use(navoRoutes(db), primaryAgentRoutes(db), issueRoutes(db, { wakeup: async () => null } as never), agentRoutes(db), routineRoutes(db));
  app.use("/api", routes, errorHandler);
  return request(app);
}
