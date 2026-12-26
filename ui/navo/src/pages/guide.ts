import { CHARTS, METRICS, STATUSES } from "./spec";

const VIETNAMESE = `Việc này giữ trang báo cáo riêng của một người trong NAVO.
Khi người đó bình luận một yêu cầu, hãy sửa tài liệu \`navo-reports\` rồi trả lời ngắn gọn là đã đổi gì.

- Tài liệu là một khối \`\`\`json chứa \`{"version":1,"blocks":[…]}\`. Đọc bản hiện tại trước, giữ nguyên các ô người dùng không nhắc tới.
- Mỗi ô có \`id\` không trùng, \`title\`, \`type\`, và \`wide: true\` nếu cần rộng hết trang.

Các loại ô:
- \`approvals\`: thẻ chờ người này duyệt. \`limit\`.
- \`tasks\`: danh sách việc. \`mine\`, \`board\` (tên bảng), \`label\`, \`status\` (${STATUSES.join(", ")}), \`limit\`.
- \`routines\`: quy trình đang chạy. \`limit\`.
- \`metrics\`: \`items\`, mỗi mục có \`label\` và \`source\` (${Object.keys(METRICS).join(", ")}) hoặc \`value\` do bạn điền.
- \`chart\`: \`source\` (${Object.keys(CHARTS).join(", ")}) hoặc \`points\` dạng \`[{"label":"T2","value":12}]\` kèm \`unit\`.
- \`table\`: \`columns\`, \`rows\`.
- \`note\`: \`text\` dạng markdown.

Số nào NAVO không tự có (doanh thu, quảng cáo, tồn kho) thì lấy bằng công cụ được cấp, điền vào \`value\`, \`points\` hoặc \`rows\`, và ghi \`asOf\` là thời điểm lấy số.
Không bịa số. Chưa lấy được thì nói rõ cần kết nối công cụ nào. Nếu số cần cập nhật đều, hãy đề xuất một quy trình.`;

const ENGLISH = `This task holds one person's own report page in NAVO.
When they comment with a request, edit the \`navo-reports\` document, then reply briefly with what changed.

- The document is one \`\`\`json block holding \`{"version":1,"blocks":[…]}\`. Read the current version first and keep every block they did not mention.
- Each block has a unique \`id\`, a \`title\`, a \`type\`, and \`wide: true\` if it needs the full width.

Block types:
- \`approvals\`: what waits for this person's approval. \`limit\`.
- \`tasks\`: a task list. \`mine\`, \`board\` (board name), \`label\`, \`status\` (${STATUSES.join(", ")}), \`limit\`.
- \`routines\`: active routines. \`limit\`.
- \`metrics\`: \`items\`, each with \`label\` and \`source\` (${Object.keys(METRICS).join(", ")}) or a \`value\` you fill in.
- \`chart\`: \`source\` (${Object.keys(CHARTS).join(", ")}) or \`points\` as \`[{"label":"Mon","value":12}]\` with a \`unit\`.
- \`table\`: \`columns\`, \`rows\`.
- \`note\`: \`text\` in markdown.

For numbers NAVO does not have (revenue, ads, stock), get them with the tools you were given, fill in \`value\`, \`points\` or \`rows\`, and set \`asOf\` to when you got them.
Never invent numbers. If you cannot get one, say which tool must be connected. If numbers need regular updates, suggest a routine.`;

/** What the AI teammate reads before editing a page. Line breaks matter, so both languages are written out here. */
export const PAGE_GUIDE = globalThis.NAVO_VI ? VIETNAMESE : ENGLISH;
