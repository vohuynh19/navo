# Tin được bản này khi nào

Mỗi phần có điều kiện trước (phải đúng thì mới chạy) và điều kiện sau (phải đúng thì mới coi là xong).
Một lệnh kiểm tra tất cả:

```sh
node ui/navo/scripts/verify.mjs
```

Lệnh dựng một server và một cơ sở dữ liệu tạm, tự xoá khi xong. Nó không đụng dữ liệu thật của bạn.
Kết quả ghi ở `ui/navo/.verify/report.md`, ảnh chụp ở `ui/navo/.verify/`.

| Mã | Phần | Điều kiện trước | Điều kiện sau | Cách kiểm |
|---|---|---|---|---|
| G1 | Core không bị đụng | Có commit Paperclip gốc ghi trong `upstream.json` | Mọi file khác với bản gốc đều nằm trong `ui/navo/` hoặc `.github/README.md` | `git diff` với commit gốc, kể cả file chưa commit |
| G2 | File thay thế còn khớp | Mỗi file trong `overrides/` có file gốc cùng đường dẫn | File gốc còn tồn tại và chưa đổi từ lần NAVO đọc nó | So mã băm trong `upstream.json` |
| G3 | Kiểu dữ liệu | Đã cài gói | Không có lỗi kiểu trong `ui/navo` | `tsc` với `ui/navo/tsconfig.json` |
| G4 | Bản build | G3 đạt | `ui/dist` là NAVO: tên, câu khẩu hiệu, biểu tượng, chữ tiếng Việt | Build thật rồi đọc `ui/dist` |
| G5 | Mở được mọi trang | Server tạm chạy bản build ở G4 | Trang có nội dung, không lỗi, không tràn ngang, ở cả 1440px và 390px | Chromium mở từng trang |
| G6 | Duyệt | Có N thẻ đang chờ | Bấm duyệt: server ghi `accepted`, còn N-1 thẻ, màn hình tự sang thẻ kế | Bấm thật, đọc lại từ API |
| G7 | Trả lại | Có thẻ đang chờ | Bấm sửa lại kèm lý do: server ghi `rejected` và giữ nguyên lý do | Như trên |
| G8 | Kéo việc | Việc ở cột A | Thả sang cột B: trạng thái trên server là B | Kéo thật bằng chuột |
| G9 | Tạo việc | Đang ở một bảng | Việc mới thuộc đúng bảng đó | Tạo từ nút trong cột |
| G10 | Trang cá nhân | Người dùng chưa có trang riêng | Thêm ô rồi tải lại: ô vẫn còn. Gửi yêu cầu bằng chữ: có việc giao cho nhân sự AI kèm đúng câu đó. Dữ liệu sai: bỏ ô hỏng, trang vẫn mở | Thao tác thật, đọc lại từ API |

## Lệnh này không kiểm được

- Nhân sự AI có chỉnh trang đúng ý hay không. Việc này cần tài khoản AI thật, server tạm không có.
- Nghe giọng nói. Cần micro và trình duyệt có hỗ trợ (Chrome, Edge, Safari).
- Đẹp hay chưa. Bạn xem ảnh trong `.verify/` hoặc mở app.
