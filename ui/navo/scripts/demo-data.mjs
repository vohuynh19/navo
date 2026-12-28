// A small shop to look at and to test on. Nothing here calls an AI: the agents are a script.
import { randomUUID } from "node:crypto";
import path from "node:path";

const AGENT = { command: process.execPath, args: [path.join(import.meta.dirname, "demo-agent.mjs")] };

/** `me` is the person who makes the shop: the one account of a local server, or somebody who signed in. */
export async function addDemoData(f, me = "local-board") {
  const c = await f("POST", "/companies", { name: "Lumi Store", description: "Cửa hàng thời trang" });
  const C = c.id;
  const ag = async (name, role, title) =>
    f("POST", `/companies/${C}/agents`, {
      name,
      role,
      title,
      adapterType: "process",
      adapterConfig: AGENT,
      runtimeConfig: { heartbeat: { enabled: false } },
    });
  const chief = await ag("Minh", "ceo", "Điều phối"),
    mk = await ag("Vy", "cmo", "Marketing"),
    cs = await ag("An", "general", "Chăm sóc khách"),
    kt = await ag("Tú", "cfo", "Kế toán"),
    vh = await ag("Khoa", "general", "Vận hành");
  const pr = async (name, color) => f("POST", `/companies/${C}/projects`, { name, color, status: "in_progress" });
  const P = {
    chung: await pr("Chung", "#6b7280"),
    mk: await pr("Marketing", "#7c3aed"),
    cs: await pr("CSKH", "#d97706"),
    kt: await pr("Kế toán", "#0f9d6e"),
    vh: await pr("Vận hành", "#2563eb"),
  };
  const L = {};
  for (const [n, color] of [
    ["khuyến mãi", "#d97706"],
    ["hoá đơn", "#0f9d6e"],
    ["đổi trả", "#dc2626"],
  ])
    L[n] = await f("POST", `/companies/${C}/labels`, { name: n, color });
  const is = (title, description, p, a, status, extra = {}) =>
    f("POST", `/companies/${C}/issues`, {
      title,
      description,
      projectId: P[p]?.id,
      ...(a === "me" ? { assigneeUserId: me } : a ? { assigneeAgentId: a.id } : {}),
      status,
      ...extra,
    });
  const I = {};
  I.bf = await is("Bài đăng Facebook cho bộ sưu tập Tết", "Ba bài, mỗi bài một ảnh và một đoạn chữ dưới 80 từ.", "mk", mk, "in_review", {
    labelIds: L["khuyến mãi"] ? [L["khuyến mãi"].id] : [],
  });
  I.kv = await is("Kế hoạch quảng cáo tháng 1", "Chia ngân sách theo kênh, có mục tiêu đơn hàng.", "mk", mk, "in_review");
  I.seo = await is("Báo cáo lượng truy cập tuần 51", "Tổng hợp lượt xem, đơn hàng và trang có lượng truy cập cao.", "mk", mk, "backlog");
  I.lan = await is("Chị Lan hỏi đổi size áo khoác", "Khách mua hôm 22/12, muốn đổi từ M sang L.", "cs", cs, "in_review", {
    labelIds: L["đổi trả"] ? [L["đổi trả"].id] : [],
  });
  I.hung = await is("Anh Hùng hỏi thời gian giao hàng Đà Nẵng", "Đơn 10482, khách cần trước thứ Bảy.", "cs", cs, "backlog");
  I.hd = await is("Hoá đơn vải tháng 12 của Thái Tuấn", "Đối chiếu với phiếu nhập kho rồi chuẩn bị thanh toán.", "kt", kt, "in_review", {
    labelIds: L["hoá đơn"] ? [L["hoá đơn"].id] : [],
  });
  I.dt = await is("Đối chiếu doanh thu Shopee tuần 51", "", "kt", kt, "done");
  I.kho = await is("Kiểm kê kho trước Tết", "Đếm tồn thực tế, ghi lại chênh lệch.", "vh", vh, "blocked");
  I.nv = await is("Lịch trực cửa hàng tuần sau", "", "vh", "me", "todo");
  I.hop = await is("Chuẩn bị họp tổng kết năm", "Gom số liệu của bốn nhóm.", "chung", "me", "todo");
  I.sub = await is("Chụp ảnh mẫu áo dài", "", "mk", "me", "todo", { parentId: I.bf?.id });
  const doc = (i, key, title, body) => f("PUT", `/issues/${i.id}/documents/${key}`, { title, format: "markdown", body, changeSummary: null, baseRevisionId: null });
  const d1 = await doc(
    I.kv,
    "plan",
    "Kế hoạch quảng cáo tháng 1",
    "# Kế hoạch quảng cáo tháng 1\n\nMục tiêu 420 đơn, chi phí mỗi đơn dưới 65.000 ₫.\n\n| Kênh | Ngân sách | Đơn dự kiến |\n|---|---|---|\n| Facebook | 14.000.000 ₫ | 230 |\n| TikTok | 9.000.000 ₫ | 140 |\n| Zalo | 3.500.000 ₫ | 50 |\n\n## Lịch chạy\n\n- 02/01 đến 10/01: bộ sưu tập Tết\n- 11/01 đến 24/01: khách cũ quay lại\n",
  );
  const conf = (i, title, prompt, details, accept, reject, target, needsReason = false) =>
    f("POST", `/issues/${i.id}/interactions`, {
      kind: "request_confirmation",
      title,
      continuationPolicy: "wake_assignee",
      payload: {
        version: 1,
        prompt,
        detailsMarkdown: details,
        acceptLabel: accept,
        rejectLabel: reject,
        rejectRequiresReason: needsReason,
        ...(target ? { target } : {}),
      },
    });
  await conf(
    I.lan,
    "Trả lời chị Lan",
    "Gửi tin nhắn này cho chị Lan?",
    "> Dạ chị Lan ơi, bên em còn size L màu be ạ. Chị gửi áo M về, em đổi miễn phí và ship lại trong 2 ngày nhé.\n\nTồn kho size L: **4 áo**.",
    "Gửi",
    "Sửa lại",
    undefined,
    true,
  );
  await conf(I.hd, "Thanh toán hoá đơn", "Thanh toán 18.400.000 ₫ cho Thái Tuấn?", "Khớp phiếu nhập 12/12. Hạn trả 31/12.", "Duyệt chi", "Không duyệt");
  if (d1)
    await conf(I.kv, "Kế hoạch tháng 1", "Duyệt kế hoạch quảng cáo tháng 1?", null, "Duyệt", "Sửa lại", {
      type: "issue_document",
      issueId: I.kv.id,
      key: "plan",
      documentId: d1.id,
      revisionId: d1.latestRevisionId,
      revisionNumber: d1.latestRevisionNumber,
      label: "Kế hoạch quảng cáo tháng 1",
    });
  await f("POST", `/issues/${I.bf.id}/interactions`, {
    kind: "ask_user_questions",
    title: "Chọn ảnh bìa",
    payload: {
      version: 1,
      questions: [
        {
          id: "q1",
          prompt: "Dùng ảnh nào làm ảnh bìa?",
          selectionMode: "single",
          required: true,
          options: [
            { id: "a", label: "Áo dài đỏ, nền trắng" },
            { id: "b", label: "Cả gia đình, phòng khách" },
            { id: "c", label: "Cận cảnh hoa văn" },
          ],
        },
      ],
    },
  });
  const rt = async (title, description, p, a, cron) => {
    const r = await f("POST", `/companies/${C}/routines`, { title, description, projectId: P[p].id, assigneeAgentId: a.id });
    if (r && cron) await f("POST", `/routines/${r.id}/triggers`, { kind: "schedule", cronExpression: cron, timezone: "Asia/Ho_Chi_Minh", enabled: true });
    return r;
  };
  await rt("Đối chiếu doanh thu mỗi sáng", "1. Tải đơn từ Shopee\n2. So với sao kê ngân hàng\n3. Ghi chênh lệch", "kt", kt, "0 8 * * *");
  await rt("Báo cáo quảng cáo thứ Hai", "1. Lấy số từ Meta và TikTok\n2. So với tuần trước\n3. Đề xuất chỉnh ngân sách", "mk", mk, "0 9 * * 1");
  await rt("Gom câu hỏi của khách", "1. Đọc các cuộc hội thoại trong ngày\n2. Nhóm câu hỏi lặp lại\n3. Đề xuất câu trả lời mẫu", "cs", cs, "0 18 * * *");
  const chat = await f("POST", `/companies/${C}/chats/${chief.id}`, {});
  await f("POST", `/issues/${chat.id}/comments`, { body: "Sáng nay có gì cần mình xem không?", clientRequestId: randomUUID() });
  return { company: c, agents: { chief, mk, cs, kt, vh }, boards: P, tasks: I };
}
