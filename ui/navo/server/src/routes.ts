// NAVO's own API: who has which assistant, making one for yourself, and which shared agents an employee may use.
import { isDeepStrictEqual } from "node:util";
import { Router, type Request } from "express";
import { and, asc, eq, inArray, isNull, ne, notInArray, or, sql } from "drizzle-orm";
import { agents, authUsers, companies, companyMemberships, issues, routines, routineTriggers, type Db } from "@paperclipai/db";
import { isUuidLike } from "@paperclipai/shared";
import { conflict, forbidden, notFound, unprocessable } from "../../../../server/src/errors.js";
import { redactAgentAdapterConfig } from "../../../../server/src/redaction.js";
import { assertBoard, assertCompanyAccess } from "../../../../server/src/routes/authz.js";
import { logActivity } from "../../../../server/src/services/activity-log.js";
import { agentService } from "../../../../server/src/services/agents.js";
import { parseIssueExecutionState } from "../../../../server/src/services/issue-execution-policy.js";
import { agentAccess, allowAgents, isEmployee, madeByPeople, runsCompany, takeAgents } from "./agent-access.js";
import { handedOn } from "./handing-on.js";
import { assertMayChange, assertMayUseAs, assistantOf, makePersonal, personalAgents, personOf } from "./personal-agents.js";

/** Settings that belong to one agent, or to the place it works in. A new assistant starts without them. */
const OWN_SETTINGS = /^(env|cwd|instructions.*|promptTemplate|bootstrapPromptTemplate|paperclipSkillSync|sessionKey|agentId)$/;

/** How a new assistant runs: like the company's shared agents, minus anything secret or particular to them. */
async function modelFor(db: Db, companyId: string) {
  const [shared] = await db.select({ adapterType: agents.adapterType, adapterConfig: agents.adapterConfig, runtimeConfig: agents.runtimeConfig, environment: agents.defaultEnvironmentId })
    .from(agents).leftJoin(personalAgents, eq(personalAgents.agentId, agents.id))
    .where(and(eq(agents.companyId, companyId), madeByPeople, notInArray(agents.status, ["terminated", "pending_approval"]),
      or(isNull(personalAgents.userId), inArray(personalAgents.userId, db.select({ id: companyMemberships.principalId }).from(companyMemberships).where(runsCompany(companyId))))))
    .orderBy(sql`${personalAgents.userId} is not null`, asc(agents.createdAt)).limit(1);
  if (!shared) throw unprocessable("Create the company's first agent before your own assistant.");
  const config = (shared.adapterConfig ?? {}) as Record<string, unknown>;
  const shown = redactAgentAdapterConfig(config);
  const connection = (shared.runtimeConfig as Record<string, unknown> | null)?.aiConnection;
  return {
    adapterType: shared.adapterType,
    adapterConfig: Object.fromEntries(Object.entries(config).filter(([key, value]) => !OWN_SETTINGS.test(key) && isDeepStrictEqual(shown[key], value))),
    runtimeConfig: connection ? { aiConnection: connection } : {},
    ...(shared.environment ? { defaultEnvironmentId: shared.environment } : {}),
  };
}

const writes = (req: Request) => !["GET", "HEAD", "OPTIONS"].includes(req.method);

/** Changes to a routine that anyone who manages routines may make: stopping it, or handing it to an agent the service then checks. */
const onlyStops = (req: Request) => {
  const change = Object.entries((req.body ?? {}) as Record<string, unknown>).filter(([key]) => key !== "baseRevisionId");
  return req.method === "DELETE" || (req.method === "PATCH" && change.length > 0 && (change.some(([key, value]) => key === "assigneeAgentId" && value)
    || change.every(([key, value]) => (key === "status" && value !== "active") || (key === "enabled" && value === false))));
};

/** Agents a request makes the reviewer, approver or watcher of a task. Paperclip starts them later without asking who chose them. */
function helpersIn(value: unknown, inside = false): string[] {
  if (!value || typeof value !== "object") return [];
  return Object.entries(value).flatMap(([key, entry]) => (inside && key === "agentId" && typeof entry === "string" ? [entry]
    : helpersIn(entry, inside || key === "executionPolicy" || key === "watchdog")));
}

/** Where a task has to be for its agent to work on it. Paperclip also looks for such tasks by itself, and starts their agents. */
const WORKING = ["todo", "in_progress", "in_review"];

/** Does this request set the task's agent to work, rather than stop it, finish it or change its text? */
function starts(req: Request, task: { status: string; executionPolicy: unknown }) {
  const body = (req.body ?? {}) as Record<string, any>;
  const address = req.path.toLowerCase().replace(/^\/|\/$/g, "");
  if (["checkout", "reopen", "retry", "scheduled-retry/retry-now", "monitor/check-now"].includes(address)) return true;
  if (address === "stalled-review-decision") return body.action !== "approve";
  if (address === "recovery-actions/resolve") return WORKING.includes(body.sourceIssueStatus);
  if (address || req.method !== "PATCH") return false;
  const reminder = body.executionPolicy?.monitor;
  return (WORKING.includes(body.status) && body.status !== task.status)
    || (task.status === "blocked" && Array.isArray(body.blockedByIssueIds))
    || (!!reminder?.nextCheckAt && reminder.nextCheckAt !== (task.executionPolicy as Record<string, any> | null)?.monitor?.nextCheckAt);
}

function isReviewer(req: Request, state: unknown) {
  const review = parseIssueExecutionState(state);
  const reviewer = review?.status === "pending" ? review.currentParticipant : null;
  return !!reviewer && (reviewer.type === "agent" ? req.actor.type === "agent" && req.actor.agentId === reviewer.agentId : req.actor.type === "board" && req.actor.userId === reviewer.userId);
}

export function navoRoutes(db: Db) {
  const router = Router();

  /** Paperclip's addresses take an agent's id, or its short name together with the company. */
  async function agentNamed(req: Request) {
    const name = String(req.params.agent).trim();
    if (isUuidLike(name)) return name;
    const companyId = typeof req.query.companyId === "string" ? req.query.companyId.trim() : req.actor.type === "agent" ? req.actor.companyId : null;
    return companyId && isUuidLike(companyId) ? (await agentService(db).resolveByReference(companyId, name)).agent?.id ?? null : null;
  }

  // Every change to one agent (settings, instructions, keys, pause, delete) has an address that starts like this.
  router.use("/agents/:agent", async (req, _res, next) => {
    if (writes(req)) {
      const agentId = await agentNamed(req);
      if (agentId) await assertMayChange(db, agentId, req.actor);
    }
    next();
  });

  // A routine is work for its agent, again and again.
  router.use(["/routines/:id", "/routine-triggers/:id"], async (req, _res, next) => {
    const id = req.params.id as string;
    if (writes(req) && isUuidLike(id) && !/^\/description\//i.test(req.path) && !onlyStops(req)) {
      const [routine] = await db.select({ agentId: routines.assigneeAgentId }).from(routines).where(!/\/routine-triggers\//i.test(req.baseUrl) ? eq(routines.id, id)
        : inArray(routines.id, db.select({ id: routineTriggers.routineId }).from(routineTriggers).where(eq(routineTriggers.id, id))));
      await assertMayUseAs(db, routine?.agentId ?? null, req.actor);
    }
    next();
  });

  // Express takes an address in any case, so the tests on addresses here do too.
  router.use(["/companies/:companyId/issues", "/issues/:issue"], async (req, _res, next) => {
    if (!writes(req)) return next();
    const id = String(req.params.issue ?? "");
    const [task] = id ? await db.select({ companyId: issues.companyId, status: issues.status, agentId: issues.assigneeAgentId, executionPolicy: issues.executionPolicy, executionState: issues.executionState })
      .from(issues).where(isUuidLike(id) ? eq(issues.id, id) : eq(issues.identifier, id.toUpperCase())) : [];
    const chosen = helpersIn(req.body, /^\/watchdog\/?$/i.test(req.path));
    if (/^\/interactions\/?$/i.test(req.path) && typeof req.body?.addresseeAgentId === "string") chosen.push(req.body.addresseeAgentId);
    const already = helpersIn(task?.executionPolicy, true);
    for (const agentId of new Set(chosen)) if (isUuidLike(agentId) && !already.includes(agentId)) await assertMayUseAs(db, agentId, req.actor);

    // A task that waits for an agent is work for it as soon as somebody moves it on, so that asks the same as assigning it.
    // Whoever was made its reviewer may send it back.
    if (task && starts(req, task) && !isReviewer(req, task.executionState)) {
      const given = req.body?.assigneeAgentId as unknown;
      const agentId = typeof given === "string" && !isUuidLike(given) ? (await agentService(db).resolveByReference(task.companyId, given)).agent?.id ?? null
        : given === undefined && !req.body?.assigneeUserId ? task.agentId : given as string | null ?? null;
      await assertMayUseAs(db, agentId, req.actor);
    }
    next();
  });

  // Paperclip lets any agent answer a request that names nobody. An assistant leaves that to its person: it only
  // writes down what they said in the chat, or takes back a request of its own.
  router.post(["/issues/:issue/interactions/:request/:answer", "/issues/:issue/:answer"], async (req, _res, next) => {
    const answer = String(req.params.answer).toLowerCase();
    const answers = req.params.request ? !["resolve-from-comment", "withdraw", "cancel"].includes(answer) : ["approve", "reject"].includes(answer);
    if (answers && req.actor.type === "agent" && req.actor.agentId && await personOf(db, req.actor.agentId)) {
      throw forbidden("An assistant does not answer requests. The person it works for does.");
    }
    next();
  });

  router.use("/companies/:companyId/navo", (req, _res, next) => {
    assertBoard(req);
    assertCompanyAccess(req, req.params.companyId as string);
    if (!req.actor.userId) throw forbidden("User access required");
    next();
  });

  const runsThis = async (req: Request, companyId: string) => req.actor.isInstanceAdmin || (await db.select({ id: companyMemberships.id }).from(companyMemberships)
    .where(and(runsCompany(companyId), eq(companyMemberships.principalId, req.actor.userId!)))).length > 0;

  const sharedAgents = async (companyId: string) => (await db.select({ id: agents.id }).from(agents).leftJoin(personalAgents, eq(personalAgents.agentId, agents.id))
    .where(and(eq(agents.companyId, companyId), madeByPeople, isNull(personalAgents.agentId), ne(agents.status, "terminated"))).orderBy(asc(agents.createdAt))).map((agent) => agent.id);

  router.use("/companies/:companyId/navo/access", async (req, _res, next) => {
    if (!(await runsThis(req, req.params.companyId as string))) throw forbidden("Only an owner or admin decides which agents people may use.");
    next();
  });

  router.get("/companies/:companyId/navo/access", async (req, res) => {
    const companyId = req.params.companyId as string;
    const people = await db.select({ userId: companyMemberships.principalId, name: authUsers.name, email: authUsers.email, image: authUsers.image, role: companyMemberships.membershipRole })
      .from(companyMemberships).leftJoin(authUsers, eq(authUsers.id, companyMemberships.principalId)).where(isEmployee(companyId)).orderBy(asc(authUsers.name), asc(companyMemberships.createdAt));
    const given = await db.select({ userId: agentAccess.userId, agentId: agentAccess.agentId }).from(agentAccess).where(eq(agentAccess.companyId, companyId));
    const agentIds = await sharedAgents(companyId);
    res.json({ agentIds, people: people.map((person) => ({ ...person, agentIds: agentIds.filter((agentId) => given.some((row) => row.userId === person.userId && row.agentId === agentId)) })) });
  });

  router.put("/companies/:companyId/navo/access/:userId", async (req, res) => {
    const { companyId, userId } = req.params as { companyId: string; userId: string };
    const { agentIds, allowed } = (req.body ?? {}) as { agentIds?: unknown; allowed?: unknown };
    if (!Array.isArray(agentIds) || !agentIds.length || typeof allowed !== "boolean") throw unprocessable("Say which agents, and whether they are allowed.");
    const [person] = await db.select({ role: companyMemberships.membershipRole }).from(companyMemberships)
      .where(and(eq(companyMemberships.companyId, companyId), eq(companyMemberships.principalType, "user"), eq(companyMemberships.principalId, userId), eq(companyMemberships.status, "active")));
    if (!person) throw notFound("Person not found");
    if (person.role === "owner" || person.role === "admin") throw unprocessable("Owners and admins may use every shared agent.");
    const shared = await sharedAgents(companyId);
    if (!agentIds.every((agentId) => shared.includes(agentId))) throw unprocessable("Choose shared agents of this company.");
    await db.transaction(async (tx) => {
      if (allowed) await allowAgents(tx, companyId, userId, agentIds);
      else await takeAgents(tx, userId, agentIds);
    });
    await logActivity(db, { companyId, actorType: "user", actorId: req.actor.userId!, action: allowed ? "agent.access_given" : "agent.access_taken", entityType: "user", entityId: userId, details: { agentIds } });
    res.json({ allowed, agentIds });
  });

  router.get("/companies/:companyId/navo/handed-on", async (req, res) => {
    res.json(await handedOn(db, req.params.companyId as string, req.actor.userId!));
  });

  router.get("/companies/:companyId/navo/assistants", async (req, res) => {
    const companyId = req.params.companyId as string;
    const rows = await db.select({ agentId: personalAgents.agentId, userId: personalAgents.userId, status: agents.status })
      .from(personalAgents).innerJoin(agents, eq(agents.id, personalAgents.agentId))
      .where(and(eq(personalAgents.companyId, companyId), sql`${agents.status} <> 'terminated'`));
    const userId = req.actor.userId!;
    const runs = await runsThis(req, companyId);
    const given = runs ? [] : await db.select({ agentId: agentAccess.agentId }).from(agentAccess).where(and(eq(agentAccess.companyId, companyId), eq(agentAccess.userId, userId)));
    const closed = runs ? [] : (await sharedAgents(companyId)).filter((agentId) => !given.some((row) => row.agentId === agentId));
    const chats = runs ? await db.select({ agentId: personalAgents.agentId, chatId: issues.id, person: authUsers.name }).from(personalAgents)
      .innerJoin(issues, and(eq(issues.conversationAgentId, personalAgents.agentId), eq(issues.conversationUserId, personalAgents.userId)))
      .leftJoin(authUsers, eq(authUsers.id, personalAgents.userId))
      .where(and(eq(personalAgents.companyId, companyId), ne(personalAgents.userId, userId))).orderBy(asc(issues.createdAt))
      : closed.length ? await db.select({ agentId: sql<string>`${issues.conversationAgentId}`, chatId: issues.id, person: sql<null>`null` }).from(issues)
        .where(and(eq(issues.companyId, companyId), eq(issues.conversationUserId, userId), inArray(issues.conversationAgentId, closed))).orderBy(asc(issues.createdAt)) : [];
    res.json({
      mine: rows.filter((row) => row.userId === req.actor.userId).map(({ agentId, status }) => ({ agentId, status })),
      others: rows.filter((row) => row.userId !== req.actor.userId).map((row) => row.agentId),
      // Shared agents this person was not given.
      closed,
      runsCompany: runs,
      // Chats to read only: other people's with their assistants for an owner or admin, or a person's own with an agent they lost.
      chats,
    });
  });

  // Paperclip's own route creates the agent, with its checks and its approval step. This one fills in the form and,
  // once the agent exists, records whose it is.
  router.post("/companies/:companyId/navo/assistant", async (req, res, next) => {
    const companyId = req.params.companyId as string;
    const userId = req.actor.userId!;
    const name = typeof req.body?.name === "string" ? req.body.name.trim().slice(0, 80) : "";
    if (!name) throw unprocessable("Name your assistant.");
    const [company] = await db.select({ needsApproval: companies.requireBoardApprovalForNewAgents }).from(companies).where(eq(companies.id, companyId));
    if (!company) throw notFound("Company not found");
    const [waiting] = await db.select({ id: agents.id }).from(personalAgents).innerJoin(agents, eq(agents.id, personalAgents.agentId))
      .where(and(eq(personalAgents.companyId, companyId), eq(personalAgents.userId, userId), eq(agents.status, "pending_approval"))).limit(1);
    if (waiting || await assistantOf(db, companyId, userId, null)) throw conflict("You already have an assistant.");
    req.body = { name, role: "general", title: "Personal assistant", ...await modelFor(db, companyId) };
    const send = res.json.bind(res);
    res.json = ((body: { id?: string; agent?: { id?: string } }) => {
      const agentId = res.statusCode === 201 ? body.agent?.id ?? body.id : undefined;
      if (!agentId) return send(body);
      makePersonal(db, companyId, userId, agentId)
        .then(() => logActivity(db, { companyId, actorType: "user", actorId: userId, action: "agent.made_personal", entityType: "agent", entityId: agentId }))
        .then(() => send(body), next);
      return res;
    }) as typeof res.json;
    req.url = `/companies/${companyId}/${company.needsApproval ? "agent-hires" : "agents"}`;
    next();
  });

  return router;
}
