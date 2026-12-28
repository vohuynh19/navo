// Three accounts in one company, for looking at NAVO as an owner and as an employee. Sample data on this machine only.
import path from "node:path";
import { api } from "./lib.mjs";

const AGENT = { adapterType: "process", adapterConfig: { command: process.execPath, args: [path.join(import.meta.dirname, "demo-agent.mjs")] }, runtimeConfig: { heartbeat: { enabled: false } } };

/** Sample accounts for a throwaway server on this machine. Never use them for anything else. */
export const PEOPLE = {
  owner: { name: "Chủ Hà", email: "ha@example.test" },
  lan: { name: "Nguyễn Lan", email: "lan@example.test" },
  duc: { name: "Trần Đức", email: "duc@example.test" },
};
export const SAMPLE_PASSWORD = "lumi-store-xem-thu";

/** A company with an owner's assistant and two shared agents. */
async function smallCompany(call) {
  const company = await call("POST", "/companies", { name: "Lumi Store" });
  const hire = (name, role, title) => call("POST", `/companies/${company.id}/agents`, { name, role, title, ...AGENT });
  return { company, agents: { chief: await hire("Minh", "ceo", "Điều phối"), mk: await hire("Vy", "cmo", "Marketing"), kt: await hire("Tú", "cfo", "Kế toán") } };
}

/** Signs a new person up and returns their API and the cookie a browser needs to be them. */
async function signUp(url, person) {
  const account = { ...person, password: SAMPLE_PASSWORD };
  const answer = await fetch(`${url}/api/auth/sign-up/email`, { method: "POST", headers: { "content-type": "application/json", origin: url }, body: JSON.stringify(account) });
  if (!answer.ok) throw new Error(`Không tạo được tài khoản mẫu ${person.name}: ${answer.status} ${(await answer.text()).slice(0, 200)}`);
  const cookies = answer.headers.getSetCookie().map((line) => line.split(";")[0]);
  return { ...account, id: (await answer.json()).user.id, call: api(url, cookies.join("; ")), cookies: cookies.map((pair) => ({ name: pair.slice(0, pair.indexOf("=")), value: pair.slice(pair.indexOf("=") + 1), url })) };
}

export async function addDemoPeople(url, makeCompany = smallCompany) {
  const owner = await signUp(url, PEOPLE.owner);
  await owner.call("POST", "/bootstrap/claim", {});
  const { company, agents } = await makeCompany(owner.call, owner.id);
  const join = async (who) => {
    const person = await signUp(url, who);
    const invite = await owner.call("POST", `/companies/${company.id}/invites`, { allowedJoinTypes: "human", humanRole: "operator" });
    const asked = await person.call("POST", `/invites/${invite.token}/accept`, { requestType: "human" });
    if (asked.status === "pending_approval") await owner.call("POST", `/companies/${company.id}/join-requests/${asked.id}/approve`, {});
    return person;
  };
  const [lan, duc] = [await join(PEOPLE.lan), await join(PEOPLE.duc)];
  // An employee starts with no shared agent, so the owner turns some on.
  const give = (person, given) => owner.call("PUT", `/companies/${company.id}/navo/access/${person.id}`, { agentIds: given.filter(Boolean).map((agent) => agent.id), allowed: true });
  await give(lan, [agents.mk, agents.cs]);
  await give(duc, [agents.mk]);
  return { company, owner, lan, duc, chief: agents.chief, marketer: agents.mk, accountant: agents.kt };
}
