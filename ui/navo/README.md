# NAVO

You approve. Navo moves.

Giao diện NAVO đặt trên [Paperclip](https://github.com/paperclipai/paperclip). Mọi thứ của NAVO nằm trong `ui/navo/`; không file nào của Paperclip bị sửa. Chỗ cần đổi ở server thì NAVO vá lên bản chép lúc mở.

## Chạy

Cần Node 24.11 trở lên. Đứng ở thư mục gốc của repo:

```sh
node ui/navo/scripts/start.mjs --demo   # xem thử với cửa hàng mẫu, dừng là tự xoá
node ui/navo/scripts/start.mjs --demo --accounts   # như trên, có chủ công ty và hai nhân viên để đăng nhập thử
node ui/navo/scripts/start.mjs          # chạy thật, dữ liệu ở ~/.navo
node ui/navo/scripts/verify.mjs         # tự kiểm tra 26 mục
```

Lần đầu, lệnh `start` tự cài gói và dựng giao diện, mất vài phút. `verify` mất khoảng 2 phút, dùng dữ liệu tạm, cần Chrome.
`pnpm dev` của Paperclip vẫn mở giao diện gốc của Paperclip, và không có các luật của NAVO ở server.

Điều kiện trước, điều kiện sau và cách kiểm từng phần: [docs/trust.md](docs/trust.md).
Lấy bản mới của Paperclip: [docs/update.md](docs/update.md).

## Trong này có gì

| Chỗ | Để làm gì |
|---|---|
| `overrides/<đường dẫn>` | Thay cho `ui/src/<đường dẫn>` lúc build. File gốc vẫn gọi được bằng `@upstream/<đường dẫn>` |
| `src/` | Phần riêng của NAVO: thanh bên, Everything, màn Duyệt, bảng, việc mở bên cạnh, báo cáo riêng |
| `styles/navo.css` | Màu, khoảng cách, bo góc |
| `i18n/vi.json` | Tiếng Việt cho chữ của Paperclip, áp lúc build. Chữ chưa có trong đây hiện tiếng Anh |
| `i18n/en.json` | Tiếng Anh cho chữ của NAVO |
| `plugins/` | Ba plugin Vite làm các việc trên |
| `server/` | Luật ở server: mỗi người một trợ lý, nhân viên dùng được ai, ai đọc được chat, trợ lý giao việc ra sao. Cách vá: [docs/update.md](docs/update.md) |
| `scripts/` | Chạy, kiểm tra, ghi nhận bản Paperclip |

## NAVO dùng Paperclip thế nào

| Trong NAVO | Trong Paperclip |
|---|---|
| Bảng | Project |
| Everything | Cuộc chat với primary agent của người đang đăng nhập |
| Việc, kể cả cuộc hội thoại với khách | Issue |
| Thẻ chờ duyệt | Decision |
| Quy trình, mỗi lần chạy mở một việc | Routine |
| Báo cáo của từng người | Một tài liệu JSON trong một việc riêng tư. Định dạng ở `src/pages/spec.ts` |
