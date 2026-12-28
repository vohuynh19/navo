# Lấy bản mới của Paperclip

Dành cho agent làm việc này. Core luôn theo Paperclip, chỉ `ui/navo/` được sửa.

Điều kiện trước: cây làm việc sạch, đang ở nhánh `navo`, `verify.mjs` đạt cả 26 mục.

1. `git fetch upstream`, rồi `git merge upstream/master`. Vì NAVO không sửa file của Paperclip nên không có xung đột. Nếu có, ai đó đã sửa core: dừng lại và báo.
2. Chạy `node ui/navo/scripts/start.mjs --demo` một lần để cài gói mới. Nếu gói trong `package.json` đã đổi, xoá `ui/node_modules/vite` trước để lệnh cài lại.
3. Chạy `node ui/navo/scripts/verify.mjs G1 G2`. G1 sẽ báo hỏng cho tới bước 7 vì bản gốc đã đổi. G2 liệt kê file gốc đã đổi mà NAVO đang thay.
4. Với mỗi file G2 nêu, đọc `git diff <commit trong upstream.json> upstream/master -- ui/src/<file>` rồi đưa phần cần thiết vào `overrides/<file>`. File gốc đã bị bỏ thì tìm nơi thay thế nó và chuyển bản của NAVO theo.
5. Chạy `node ui/navo/server/patches.mjs check`. Bản vá nào không còn khớp thì lệnh nêu tên file, và server cũng không chịu mở cho tới khi sửa xong. Cách sửa ở mục dưới.
6. Chạy `node ui/navo/scripts/i18n.mjs` và dịch những câu mới ở màn hay dùng vào `i18n/vi.json`. Chữ NAVO tự viết thì thêm tiếng Anh vào `i18n/en.json`.
7. Chạy `node ui/navo/scripts/adopt.mjs` để ghi bản Paperclip mới. Chỉ chạy sau khi đã đọc hết các file ở bước 4.
8. Chạy `node ui/navo/scripts/verify.mjs`, rồi xem ảnh trong `ui/navo/.verify/`.

Điều kiện sau: 26/26 mục đạt, và `git diff --name-only upstream/master` chỉ có file trong `ui/navo/`.

Không bỏ mục kiểm tra nào để cho đạt. Điều gì chỉ làm được khi sửa core thì ghi lại và hỏi chủ dự án.

## Bản vá ở server

Luật của NAVO nằm trong `server/src/`. Bản vá trong `server/patches/` chỉ gọi luật đó ở đúng chỗ trong file của Paperclip, nên giữ chúng càng ngắn càng tốt. Lúc mở server, NAVO chép file gốc sang `ui/navo/.server/`, áp bản vá lên bản chép rồi chạy bản chép. File gốc trên đĩa không đổi.

```sh
node ui/navo/server/patches.mjs open server/src/services/issues.ts   # mở bản đã vá trong ui/navo/.patching/ để sửa
node ui/navo/server/patches.mjs save                                 # ghi lại bản vá và kiểm tra nó còn khớp
node ui/navo/server/typecheck.mjs
```

Khi Paperclip đổi đúng chỗ đang vá, `open` vẫn mở file mới và để đoạn chưa đặt được trong file `.rej` bên cạnh. Chép đoạn đó vào tay, xoá file `.rej`, rồi chạy `save`.

Sau khi sửa, chạy `node ui/navo/scripts/verify.mjs G3 G4 G22 G23 G24 G25 G26`.
`pnpm dev` của Paperclip chạy file gốc, nên không có các luật này. Đừng mở dữ liệu thật của NAVO bằng lệnh đó.
