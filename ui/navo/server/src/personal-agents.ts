// Whose assistant an agent is, and the gates that Paperclip asks before a person or an agent gives an agent work.
// Most agents are shared; an agent with a row here works for one person only. The patches in ../patches call this file.
import { and, desc, eq, notInArray, sql } from "drizzle-orm";
import { pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { agents, companyMemberships, issueComments, issues, type Db } from "@paperclipai/db";
import { isUuidLike } from "@paperclipai/shared";
import { forbidden } from "../../../../server/src/errors.js";
import type { AuthorizationAction, AuthorizationActor, AuthorizationResource } from "../../../../server/src/services/authorization.js";
import { agentAccess, closedTo, madeByPeople, prepareAgentAccess, runsCompany, type Runner } from "./agent-access.js";

export const personalAgents = pgTable("navo_personal_agents", {
  agentId: uuid("agent_id").primaryKey(),
  companyId: uuid("company_id").notNull(),
  userId: text("user_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** NAVO's tables are made when the server starts, apart from Paperclip's numbered migrations. */
export async function preparePersonalAgents(db: Db) {
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended('navo_personal_agents', 0))`);
    await prepareAssistants(tx);
    await prepareAgentAccess(tx);
  });
}

/** The first time, an agent that only one person has chosen and talked to becomes that person's. */
async function prepareAssistants(tx: Runner) {
  const [found] = await tx.execute<{ ready: boolean }>(sql`select to_regclass('navo_personal_agents') is not null as ready`);
  if (found?.ready) return;
  await tx.execute(sql`create table navo_personal_agents (
    agent_id uuid primary key references agents(id) on delete cascade,
    company_id uuid not null references companies(id) on delete cascade,
    user_id text not null,
    created_at timestamptz not null default now()
  )`);
  await tx.execute(sql`create index navo_personal_agents_person on navo_personal_agents (company_id, user_id)`);
  await tx.execute(sql`insert into navo_personal_agents (agent_id, company_id, user_id)
    select p.primary_agent_id, p.company_id, p.user_id from user_company_preferences p
    join agents a on a.id = p.primary_agent_id and a.company_id = p.company_id
    where not exists (select 1 from user_company_preferences other
        where other.primary_agent_id = p.primary_agent_id and other.user_id <> p.user_id)
      and not exists (select 1 from issues chat
        where chat.conversation_agent_id = p.primary_agent_id and chat.conversation_user_id <> p.user_id)`);
}

/** The one person this agent works for, or null when it is shared. */
export async function personOf(db: Runner, agentId: string): Promise<string | null> {
  const [row] = await db.select({ userId: personalAgents.userId }).from(personalAgents).where(eq(personalAgents.agentId, agentId));
  return row?.userId ?? null;
}

export async function makePersonal(db: Runner, companyId: string, userId: string, agentId: string) {
  await db.insert(personalAgents).values({ agentId, companyId, userId }).onConflictDoNothing();
  await db.delete(agentAccess).where(eq(agentAccess.agentId, agentId));
}

/** The first agent of a company is its founder's assistant. Agents made later are shared, whoever makes them. */
export async function isOnlyAgent(db: Runner, companyId: string, agentId: string) {
  const [other] = await db.select({ id: agents.id }).from(agents)
    .where(and(eq(agents.companyId, companyId), sql`${agents.id} <> ${agentId}`, madeByPeople)).limit(1);
  return !other;
}

/** A person's assistant: the one they prefer if it is theirs, or else their newest one that can work. */
export async function assistantOf(db: Runner, companyId: string, userId: string, preferred: string | null) {
  const mine = await db.select({ id: agents.id }).from(personalAgents)
    .innerJoin(agents, eq(agents.id, personalAgents.agentId))
    .where(and(eq(personalAgents.companyId, companyId), eq(personalAgents.userId, userId),
      notInArray(agents.status, ["terminated", "pending_approval"])))
    .orderBy(desc(personalAgents.createdAt));
  return mine.find((agent) => agent.id === preferred)?.id ?? mine[0]?.id ?? null;
}

const REFUSED = "This assistant works for one person only. Ask them, or use a shared agent.";
const NOT_YOURS = "This assistant belongs to someone else. Only that person, an owner or an admin can change it.";
const NOT_GIVEN = "You have not been given this agent. Ask an owner or admin of your company.";

/** Who stands behind a request: the signed-in person, or the one an agent works for right now. */
const personBehind = (actor: AuthorizationActor) =>
  (actor.type === "board" ? actor.userId : actor.type === "agent" ? actor.onBehalfOfUserId ?? actor.authorizingUserId : null)?.trim() || null;

/** Everyone whose limits count. An assistant always works for its person, also when a run does not say so. */
const peopleBehind = async (db: Runner, actor: AuthorizationActor) => actor.type === "board" ? [actor.isInstanceAdmin ? null : actor.userId]
  : actor.type === "agent" ? [actor.onBehalfOfUserId, actor.authorizingUserId, actor.agentId ? await personOf(db, actor.agentId) : null] : [];

/** Why this request may not give the agent work, or null. */
async function useRefusal(db: Runner, agentId: string, person: string | null, people: (string | null | undefined)[]) {
  const owner = await personOf(db, agentId);
  if (owner) return owner === person ? null : REFUSED;
  return await closedTo(db, agentId, people) ? NOT_GIVEN : null;
}

/** The same for a signed-in person or an agent, with everyone behind that agent. An agent may always go on with its own work. */
export async function refusalFor(db: Runner, agentId: string | null | undefined, actor: AuthorizationActor) {
  if (!agentId || (actor.type === "agent" && actor.agentId === agentId)) return null;
  return useRefusal(db, agentId, personBehind(actor), await peopleBehind(db, actor));
}

/** Why this request may not change the agent, or null. */
async function changeRefusal(db: Runner, agentId: string, actor: AuthorizationActor) {
  if (actor.type === "agent" && actor.agentId === agentId) return null;
  const [row] = await db.select({ userId: personalAgents.userId, companyId: personalAgents.companyId }).from(personalAgents).where(eq(personalAgents.agentId, agentId));
  if (!row) return await closedTo(db, agentId, await peopleBehind(db, actor)) ? NOT_GIVEN : null;
  if (row.userId === personBehind(actor)) return null;
  if (actor.type !== "board" || !actor.userId) return NOT_YOURS;
  if (actor.isInstanceAdmin) return null;
  const [role] = await db.select({ id: companyMemberships.id }).from(companyMemberships).where(and(runsCompany(row.companyId), eq(companyMemberships.principalId, actor.userId)));
  return role ? null : NOT_YOURS;
}

/** Stops people who may configure agents from rewriting, stopping or making keys for one that is not theirs to use. */
export async function assertMayChange(db: Runner, agentId: string, actor: AuthorizationActor) {
  const refusal = await changeRefusal(db, agentId, actor);
  if (refusal) throw forbidden(refusal);
}

/** Part of Paperclip's `decide`: nobody else may start a person's assistant, and an employee only starts agents they were given. */
export async function personalAgentRefusal(db: Runner, input: { actor: AuthorizationActor; action: AuthorizationAction; resource: AuthorizationResource }) {
  const { actor, action, resource } = input;
  if ((action === "agent_config:update" || action === "agent_instructions:update") && resource.type === "agent" && resource.agentId) {
    return changeRefusal(db, resource.agentId, actor);
  }
  const agentId = action === "agent:wake" && resource.type === "agent" ? resource.agentId
    : action === "tasks:assign" && resource.type === "issue" ? resource.assigneeAgentId : null;
  return refusalFor(db, agentId, actor);
}

/** For places that act for a person without asking `decide`: a chat, a routine. */
export async function assertMayUse(db: Runner, agentId: string | null | undefined, by: { userId?: string | null; agentId?: string | null }) {
  if (!agentId || (by.agentId && by.agentId === agentId)) return;
  const refusal = await useRefusal(db, agentId, by.userId ?? null, [by.userId, by.agentId ? await personOf(db, by.agentId) : null]);
  if (refusal) throw forbidden(refusal);
}

/** For requests that give an agent work without assigning it anything: changing a routine, or starting a task that already waits for it. */
export async function assertMayUseAs(db: Runner, agentId: string | null, actor: AuthorizationActor) {
  const refusal = await refusalFor(db, agentId, actor);
  if (refusal) throw forbidden(refusal);
}

/** A routine that runs by itself runs for whoever saved it last. A person's assistant has its own gate below. */
export async function assertRoutineMayRun(db: Runner, agentId: string, routine: { updatedByUserId: string | null; responsibleUserId: string | null; createdByUserId: string | null }) {
  if (!(await personOf(db, agentId)) && await closedTo(db, agentId, [routine.updatedByUserId ?? routine.responsibleUserId ?? routine.createdByUserId])) throw forbidden(NOT_GIVEN);
}

interface Wake {
  issueId: string | null;
  byUserId: string | null;
  byAgentId: string | null;
  commentId: string | null;
  /** Somebody's message, assignment or click, rather than work that finished or a request that was answered. */
  direct: boolean;
  reason: string | null;
}

/** Other ways to start an agent on purpose: moving its task to where it picks work up, or asking it a question. */
const ON_PURPOSE = ["issue_status_changed", "issue_checked_out", "interaction_pending"];

/**
 * Every run starts from a wake, so this is the last gate. A person's assistant only does that person's tasks,
 * and nobody else's message or assignment starts it. A shared agent does not start for an employee who was not
 * given it. An answer to a request that the agent made is always let through.
 */
export async function mayWake(db: Runner, agentId: string, wake: Wake) {
  const person = await personOf(db, agentId);
  if (!person) {
    if (!(wake.direct || ON_PURPOSE.includes(wake.reason ?? "")) || wake.byAgentId === agentId) return true;
    if (wake.byUserId) return !(await closedTo(db, agentId, [wake.byUserId]));
    const [comment] = wake.commentId && isUuidLike(wake.commentId) ? await db.select({ author: issueComments.authorUserId, behalf: issueComments.onBehalfOfUserId })
      .from(issueComments).where(eq(issueComments.id, wake.commentId)) : [];
    return !(await closedTo(db, agentId, [comment?.author, comment?.behalf, wake.byAgentId && isUuidLike(wake.byAgentId) ? await personOf(db, wake.byAgentId) : null]));
  }
  if (wake.direct && wake.byUserId && wake.byUserId !== person) return false;
  if (!wake.issueId) return true;
  const [task] = await db.select({ responsible: issues.responsibleUserId, chatWith: issues.conversationUserId }).from(issues)
    .where(sql`${issues.id}::text = ${wake.issueId} or ${issues.identifier} = ${wake.issueId.toUpperCase()}`).limit(1);
  const owner = task?.chatWith ?? task?.responsible ?? null;
  return !owner || owner === person;
}
