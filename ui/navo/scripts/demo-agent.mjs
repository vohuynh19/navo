// The sample shop's agents. They answer from the shop's own data with fixed sentences and never call an AI.
const { PAPERCLIP_API_URL: url, PAPERCLIP_API_KEY: key, PAPERCLIP_RUN_ID: run, PAPERCLIP_AGENT_ID: me, PAPERCLIP_COMPANY_ID: company } = process.env;
const call = async (method, path, body) => {
  const response = await fetch(`${url.replace(/\/api\/?$/, "")}/api${path}`, {
    method,
    headers: { authorization: `Bearer ${key}`, "x-paperclip-run-id": run, "content-type": "application/json" },
    body: body && JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${(await response.text()).slice(0, 300)}`);
  return response.json();
};

/** What the sample assistant takes for a request, and the field each kind of work belongs to. */
const WANTS = /^(nhờ|giúp|viết|soạn|đăng|làm|lên|chuẩn bị|đối chiếu|tính|trả lời|kiểm kê|gọi)(?=\s)/iu;
const FIELDS = { "Marketing": /bài|đăng|quảng cáo|ảnh/iu, "Kế toán": /doanh thu|hoá đơn|hóa đơn|chi phí|thuế|tiền/iu, "Chăm sóc khách": /khách|đổi trả|đổi size/iu, "Vận hành": /kho|giao hàng|shipper/iu };

/** Gives the request to the agent whose title fits, out of those NAVO's guide in this run says the person may use. */
async function handOn(chat, asked, link) {
  const team = (contextSnapshot.paperclipTaskMarkdown ?? "").split("\n").filter((line) => line.startsWith('{"id":')).map((line) => JSON.parse(line)).filter((agent) => !agent.paused);
  const field = Object.keys(FIELDS).find((name) => FIELDS[name].test(asked));
  const worker = team.find((agent) => agent.title === field);
  if (field && !worker) return `Việc này cần người làm ${field}, mà bạn chưa được dùng ai làm phần đó. Bạn nhờ chủ công ty hoặc quản trị viên bật giúp nhé.`;
  const task = await call("POST", `/companies/${company}/issues`, { title: asked.slice(0, 120), description: `Yêu cầu từ cuộc chat: ${asked}`, status: "todo", assigneeAgentId: worker?.id ?? me });
  return worker ? `Tôi giao cho ${worker.name} (${worker.title}) rồi nhé: ${link(task)}` : `Việc này tôi tự làm: ${link(task)}`;
}

/** Work an assistant handed on: something to publish waits for the person, anything else is done at once. */
async function start(task) {
  const publishes = FIELDS.Marketing.test(task.title);
  // Long enough to see on screen that somebody is working on it.
  await new Promise((resolve) => setTimeout(resolve, 5000));
  if (!publishes) return call("PATCH", `/issues/${task.id}`, { status: "done", comment: "Đã làm xong. (Nhân sự mẫu, không dùng AI.)" });
  await call("POST", `/issues/${task.id}/interactions`, {
    kind: "request_confirmation", title: task.title, continuationPolicy: "wake_assignee",
    payload: { version: 1, prompt: "Đăng bài này?", detailsMarkdown: "> Tết này mặc gì cho cả nhà? Lumi có áo dài đủ size từ bé đến lớn, nhận may gấp trong 3 ngày.", acceptLabel: "Đăng", rejectLabel: "Sửa lại", rejectRequiresReason: true },
  });
  await call("PATCH", `/issues/${task.id}`, { status: "in_review" });
}

/** The assistant's chat: what waits, or what a named task is about. */
async function answer(chat) {
  const comments = await call("GET", `/issues/${chat.id}/comments`);
  const asked = comments.filter((comment) => comment.authorUserId).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0]?.body ?? "";
  const tasks = (await call("GET", `/companies/${company}/issues`)).filter((task) => !task.conversationAgentId);
  const link = (task) => `[${task.identifier} ${task.title}](/${task.identifier.split("-")[0]}/issues/${task.identifier})`;
  const about = tasks.find((task) => new RegExp(`\\b${task.identifier}\\b`).test(asked));
  const list = (status) => tasks.filter((task) => task.status === status).map((task) => `- ${link(task)}`).join("\n");
  const waiting = list("in_review");
  const stuck = list("blocked");
  const finished = contextSnapshot.chatCompletionUpdates ?? [];
  const body = finished.length
    ? `Xong rồi bạn nhé:\n\n${tasks.filter((task) => finished.some((update) => update.identifier === task.identifier)).map((task) => `- ${link(task)}`).join("\n")}`
    : WANTS.test(asked.trim()) && !about ? await handOn(chat, asked.trim(), link)
    : about
    ? `${link(about)}\n\n${about.description || "Việc này chưa có mô tả."}`
    : [
      waiting ? `Chào bạn, mấy việc này đang chờ bạn quyết:\n\n${waiting}` : "Chào bạn, không có việc nào chờ bạn quyết.",
      stuck && `Việc đang vướng:\n\n${stuck}`,
      "Cần hỏi thêm về việc nào, bạn cứ nhắn mã việc cho tôi.",
    ].filter(Boolean).join("\n\n");
  await call("POST", `/issues/${chat.id}/comments`, { body: `${body}\n\n_Câu trả lời mẫu, không dùng AI._` });
}

/** After a decision: finish the task, or ask again with the reason taken in. */
async function carryOn(task) {
  const last = (await call("GET", `/issues/${task.id}/interactions`)).at(-1);
  if (!last && task.createdByAgentId) return start(task);
  if (last?.status === "accepted" || last?.status === "answered") {
    await call("PATCH", `/issues/${task.id}`, { status: "done", comment: "Đã làm theo quyết định của bạn. (Nhân sự mẫu, không dùng AI.)" });
  } else if (last?.status === "rejected" && last.kind === "request_confirmation") {
    const { version, prompt, detailsMarkdown, acceptLabel, rejectLabel, rejectRequiresReason } = last.payload;
    const reason = last.result?.reason;
    await call("POST", `/issues/${task.id}/interactions`, {
      kind: last.kind, title: `${last.title} (bản sửa)`, continuationPolicy: last.continuationPolicy,
      payload: { version, prompt, acceptLabel, rejectLabel, rejectRequiresReason, detailsMarkdown: [detailsMarkdown, reason && `Đã sửa theo ý bạn: ${reason}`].filter(Boolean).join("\n\n") || null },
    });
  }
}

const { contextSnapshot } = await call("GET", `/heartbeat-runs/${run}`);
const id = contextSnapshot?.issueId ?? contextSnapshot?.taskId;
const issue = id && (await call("GET", `/issues/${id}`));
if (issue?.conversationAgentId === me) await answer(issue);
else if (issue?.assigneeAgentId === me && issue.status !== "done") await carryOn(issue);
