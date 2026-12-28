// Which shared agents each employee may use. An owner or admin may use all of them; everyone else only
// those with a row here. The gates that ask are in personal-agents.ts.
import { and, eq, inArray, notExists, sql, type SQL } from "drizzle-orm";
import { pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { agents, companyMemberships, instanceUserRoles, type Db } from "@paperclipai/db";
import { BUILT_IN_AGENT_METADATA_KEY } from "../../../../server/src/lib/built-in-agent-metadata.js";

export type Runner = Db | Parameters<Parameters<Db["transaction"]>[0]>[0];

export const agentAccess = pgTable("navo_agent_access", {
  companyId: uuid("company_id").notNull(),
  userId: text("user_id").notNull(),
  agentId: uuid("agent_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [primaryKey({ columns: [table.userId, table.agentId] })]);

/** Agents that Paperclip makes for its own chores are nobody's colleague, so no rule here is about them. */
export const madeByPeople = sql`not (coalesce(${agents.metadata}, '{}'::jsonb) ? ${BUILT_IN_AGENT_METADATA_KEY})`;

const activePerson = eq(companyMemberships.principalType, "user");
/** People who run the company: they may use every shared agent, and stop or change anyone's assistant. */
export const runsCompany = (companyId: string) => and(eq(companyMemberships.companyId, companyId), activePerson,
  eq(companyMemberships.status, "active"), inArray(companyMemberships.membershipRole, ["owner", "admin"]));
/** Everyone else in the company. */
export const isEmployee = (companyId: string | SQL | typeof agents.companyId) => and(eq(companyMemberships.companyId, companyId), activePerson,
  eq(companyMemberships.status, "active"), sql`coalesce(${companyMemberships.membershipRole}, '') not in ('owner', 'admin')`);

/** The first time, everyone who already works here keeps every shared agent. After that an employee starts with none. */
export async function prepareAgentAccess(tx: Runner) {
  const [found] = await tx.execute<{ ready: boolean }>(sql`select to_regclass('navo_agent_access') is not null as ready`);
  if (found?.ready) return;
  await tx.execute(sql`create table navo_agent_access (
    company_id uuid not null references companies(id) on delete cascade,
    user_id text not null,
    agent_id uuid not null references agents(id) on delete cascade,
    created_at timestamptz not null default now(),
    primary key (user_id, agent_id)
  )`);
  await tx.execute(sql`insert into navo_agent_access (company_id, user_id, agent_id)
    select ${agents.companyId}, ${companyMemberships.principalId}, ${agents.id} from ${agents}
    join ${companyMemberships} on ${isEmployee(agents.companyId)}
    where ${madeByPeople} and ${agents.status} <> 'terminated'
      and not exists (select 1 from navo_personal_agents p where p.agent_id = ${agents.id})`);
}

export async function allowAgents(db: Runner, companyId: string, userId: string, agentIds: string[]) {
  if (agentIds.length) await db.insert(agentAccess).values(agentIds.map((agentId) => ({ companyId, userId, agentId }))).onConflictDoNothing();
}

export async function takeAgents(db: Runner, userId: string, agentIds: string[]) {
  if (agentIds.length) await db.delete(agentAccess).where(and(eq(agentAccess.userId, userId), inArray(agentAccess.agentId, agentIds)));
}

/** Of these people, is there an employee who was not given this shared agent? */
export async function closedTo(db: Runner, agentId: string, people: (string | null | undefined)[]) {
  const asked = [...new Set(people.map((person) => person?.trim()).filter((person): person is string => !!person))];
  if (!asked.length) return false;
  const [row] = await db.select({ id: companyMemberships.id }).from(agents)
    .innerJoin(companyMemberships, and(isEmployee(agents.companyId), inArray(companyMemberships.principalId, asked)))
    .where(and(eq(agents.id, agentId), madeByPeople,
      notExists(db.select({ one: sql`1` }).from(agentAccess).where(and(eq(agentAccess.agentId, agents.id), eq(agentAccess.userId, companyMemberships.principalId)))),
      notExists(db.select({ one: sql`1` }).from(instanceUserRoles).where(and(eq(instanceUserRoles.userId, companyMemberships.principalId), eq(instanceUserRoles.role, "instance_admin")))))).limit(1);
  return !!row;
}
