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
| G2 | File thay thế còn khớp | Mỗi file trong `overrides/` có file gốc cùng đường dẫn | File gốc còn tồn tại và chưa đổi từ lần NAVO đọc nó. Mọi chữ của NAVO có tiếng Anh | So mã băm trong `upstream.json`, đọc `i18n/en.json` |
| G3 | Kiểu dữ liệu | Đã cài gói | Không có lỗi kiểu trong `ui/navo` | `tsc` với `ui/navo/tsconfig.json` |
| G4 | Bản build | G3 đạt | `ui/dist` là NAVO: tên, câu khẩu hiệu, biểu tượng, chữ tiếng Việt | Build thật rồi đọc `ui/dist` |
| G5 | Mở được mọi trang | Server tạm chạy bản build ở G4 | Trang có nội dung, không lỗi, không tràn ngang, ở cả 1440px và 390px | Chromium mở từng trang |
| G6 | Duyệt | Có N thẻ đang chờ | Bấm duyệt: server ghi `accepted`, còn N-1 thẻ, màn hình tự sang thẻ kế | Bấm thật, đọc lại từ API |
| G7 | Trả lại | Có thẻ đang chờ | Bấm sửa lại kèm lý do: server ghi `rejected` và giữ nguyên lý do | Như trên |
| G8 | Kéo việc | Việc ở cột A | Thả sang cột B: trạng thái trên server là B | Kéo thật bằng chuột |
| G9 | Tạo việc | Đang ở một bảng | Việc mới thuộc đúng bảng đó | Tạo từ nút trong cột |
| G10 | Trang báo cáo riêng | Người dùng chưa có trang riêng | Thêm ô rồi tải lại: ô vẫn còn. Gửi yêu cầu bằng chữ: có việc giao cho nhân sự AI kèm đúng câu đó. Dữ liệu sai: bỏ ô hỏng, trang vẫn mở | Thao tác thật, đọc lại từ API |
| G11 | Khung trên điện thoại | Có hai công ty, app mở kiểu đã cài vào máy | Duyệt, Công việc, Báo cáo không có header. Menu mở từ thanh dưới, đổi được công ty | Bấm thật ở 390px |
| G12 | Duyệt trọn màn hình | Có thẻ đang chờ | Không khung thẻ. Nút duyệt sát mép dưới, không bị che | Đo ở 390px và 1440px |
| G13 | Nói dài | Trình duyệt nghe được giọng nói (giả lập) | Tới 400 từ, con trỏ và chữ mới nhất vẫn hiện. Chữ gõ trước còn nguyên | Đọc vị trí con trỏ và vùng cuộn |
| G14 | Mở app vào Duyệt | Có một công ty | Địa chỉ gốc, trang công ty, `dashboard` đều vào Duyệt | Mở từng địa chỉ |
| G15 | Một khung | Màn rộng 1440px | Mọi màn chính có cùng mép trái và mép phải | Đo 11 màn |
| G16 | Hai ngôn ngữ | Mặc định tiếng Việt | 5 màn chính không lẫn tiếng Anh. Đổi ngôn ngữ giữ sau khi tải lại | Đọc chữ trên màn, bấm nút đổi |
| G17 | Mở việc bên cạnh bảng | Bảng có việc | Bấm thẻ: việc mở bên phải, không rời bảng. Nhắn từ đó tới server | Thao tác thật, đọc lại từ API |
| G18 | Lọc nhiều bảng | Có việc ở nhiều bảng | Ẩn một bảng: chỉ mất việc của bảng đó, giữ khi mở lại. Chọn hai bảng: chỉ còn hai bảng đó | Đếm thẻ trước và sau |

## Lệnh này không kiểm được

- Nhân sự AI có chỉnh trang đúng ý hay không. Việc này cần tài khoản AI thật, server tạm không có.
- Nghe đúng giọng nói hay không. G13 chỉ giả lập phần nghe. Cần micro và trình duyệt có hỗ trợ (Chrome, Edge, Safari).
- Đẹp hay chưa. Bạn xem ảnh trong `.verify/` hoặc mở app.
