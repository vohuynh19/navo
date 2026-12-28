// Who gets a card that Paperclip would leave to nobody. Everything and Duyệt show a person's own cards only,
// so a card without a person would wait unseen. The patches in ../patches call this file.
import { and, eq, inArray, sql } from "drizzle-orm";
import { companyMemberships, issues } from "@paperclipai/db";
import type { Runner } from "./agent-access.js";

/** Part of a query: the company's owner, or the one who has been here longest when there are several. */
export const companyOwner = (companyId: string) => sql<string | null>`(select owner.principal_id from ${companyMemberships} owner
  where owner.company_id = ${companyId} and owner.principal_type = 'user' and owner.status = 'active' and owner.membership_role = 'owner'
  order by owner.created_at, owner.id limit 1)`;

/** The person each task is done for, such as the one whose schedule started it, while they still work here. */
export async function doneFor(db: Runner, companyId: string, issueIds: string[]): Promise<[string, string][]> {
  if (!issueIds.length) return [];
  const rows = await db.select({ id: issues.id, userId: sql<string>`${issues.responsibleUserId}` }).from(issues)
    .innerJoin(companyMemberships, and(eq(companyMemberships.companyId, companyId), eq(companyMemberships.principalType, "user"),
      eq(companyMemberships.principalId, issues.responsibleUserId), eq(companyMemberships.status, "active")))
    .where(and(eq(issues.companyId, companyId), inArray(issues.id, issueIds)));
  return rows.map((row) => [row.id, row.userId]);
}
