# Lấy bản mới của Paperclip

Dành cho agent làm việc này. Core luôn theo Paperclip, chỉ `ui/navo/` được sửa.

Điều kiện trước: cây làm việc sạch, đang ở nhánh `navo`, `verify.mjs` đạt cả 18 mục.

1. `git fetch upstream`, rồi `git merge upstream/master`. Vì NAVO không sửa file của Paperclip nên không có xung đột. Nếu có, ai đó đã sửa core: dừng lại và báo.
2. Chạy `node ui/navo/scripts/start.mjs --demo` một lần để cài gói mới. Nếu gói trong `package.json` đã đổi, xoá `ui/node_modules/vite` trước để lệnh cài lại.
3. Chạy `node ui/navo/scripts/verify.mjs G1 G2`. G1 sẽ báo hỏng cho tới bước 6 vì bản gốc đã đổi. G2 liệt kê file gốc đã đổi mà NAVO đang thay.
4. Với mỗi file G2 nêu, đọc `git diff <commit trong upstream.json> upstream/master -- ui/src/<file>` rồi đưa phần cần thiết vào `overrides/<file>`. File gốc đã bị bỏ thì tìm nơi thay thế nó và chuyển bản của NAVO theo.
5. Chạy `node ui/navo/scripts/i18n.mjs` và dịch những câu mới ở màn hay dùng vào `i18n/vi.json`. Chữ NAVO tự viết thì thêm tiếng Anh vào `i18n/en.json`.
6. Chạy `node ui/navo/scripts/adopt.mjs` để ghi bản Paperclip mới. Chỉ chạy sau khi đã đọc hết các file ở bước 4.
7. Chạy `node ui/navo/scripts/verify.mjs`, rồi xem ảnh trong `ui/navo/.verify/`.

Điều kiện sau: 18/18 mục đạt, và `git diff --name-only upstream/master` chỉ có file trong `ui/navo/`.

Không bỏ mục kiểm tra nào để cho đạt. Điều gì chỉ làm được khi sửa core thì ghi lại và hỏi chủ dự án.
