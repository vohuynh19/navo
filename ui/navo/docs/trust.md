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
| G3 | Kiểu dữ liệu | Đã cài gói | Không có lỗi kiểu trong màn hình và phần server của NAVO | `tsc` với `ui/navo/tsconfig.json`, và `server/typecheck.mjs` trên bản đã vá |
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
| G14 | Mở app vào Everything | Người dùng có trợ lý riêng | Địa chỉ gốc, trang công ty, `dashboard` đều vào chat với trợ lý đó, kể cả khi trang mở hai lần liền nhau như lúc vừa đăng nhập. Công ty chưa có nhân sự nào thì thấy lời mời tạo người đầu tiên | Mở từng địa chỉ |
| G15 | Một khung | Màn rộng 1440px | Mọi màn chính có cùng mép trái và mép phải | Đo 11 màn |
| G16 | Hai ngôn ngữ | Mặc định tiếng Việt | 6 màn chính không lẫn tiếng Anh. Đổi ngôn ngữ giữ sau khi tải lại | Đọc chữ trên màn, bấm nút đổi |
| G17 | Mở việc bên cạnh bảng | Bảng có việc | Bấm thẻ: việc mở bên phải, không rời bảng. Nhắn từ đó tới server | Thao tác thật, đọc lại từ API |
| G18 | Lọc nhiều bảng | Có việc ở nhiều bảng | Ẩn một bảng: chỉ mất việc của bảng đó, giữ khi mở lại. Chọn hai bảng: chỉ còn hai bảng đó | Đếm thẻ trước và sau |
| G19 | Duyệt ngay trong Everything | Có N thẻ đang chờ | Số N nằm trên ô nhắn và ở thanh bên. Đóng thẻ hay tải lại không làm mất. Duyệt cạnh chat: server ghi `accepted`, cả hai chỗ còn N-1, sang thẻ kế, không rời chat | Bấm thật, đọc lại từ API |
| G20 | Everything trên điện thoại | Có thẻ đang chờ | Một dòng trên ô nhắn, bấm vào mở màn Duyệt với đúng số thẻ đó. Tên trên header không bấm để đổi chatbot được | Bấm thật ở 390px |
| G21 | Nhắn trợ lý riêng | Trợ lý chạy được | Hỏi về một thẻ: câu hỏi điền sẵn, chỉ gửi khi bấm. Trợ lý trả lời vào đúng chat, việc trong câu trả lời mở bên cạnh | Thao tác thật, nhân sự mẫu là script, không gọi AI |
| G22 | Luật ở server | Mọi bản vá trong `server/patches/` còn khớp file gốc | Hai phần "Ai được…" và phần "Thẻ tới ai" ở dưới đúng với từng vai trò, kể cả khi đi qua nhân sự AI khác, lịch chạy, và công ty cần duyệt nhân sự mới | Test trong `server/tests/`, database thật |
| G23 | Mỗi người một trợ lý | Ba tài khoản: chủ công ty và hai nhân viên | Nhân viên tự tạo trợ lý, nhắn và được trả lời. Chủ công ty đọc được nhưng không nhắn được. Đồng nghiệp không thấy, không đọc, không nhắn, không sửa được | Ba trình duyệt đăng nhập ba tài khoản |
| G24 | Nhân viên chỉ dùng nhân sự AI được cấp | Như G23, có hai nhân sự AI chung | Chủ công ty bật một người và tắt một người cho nhân viên. Nhân viên dùng được ngay người vừa bật. Người vừa tắt biến khỏi thanh bên và Đội ngũ, không nhắn hay giao việc được, chat cũ chỉ còn đọc. Nhân viên không tự cấp quyền được | Như G23 |
| G25 | Trợ lý tự giao việc | Như G23, nhân viên chỉ được dùng một trong hai nhân sự AI chung | Nhân viên nhắn một việc, không nêu tên ai: trợ lý giao cho đúng người làm mảng đó và nói đã giao cho ai. Việc hiện ngay trên ô nhắn, mở được bên cạnh. Thẻ của việc đó hiện trong 15 giây mà không cần tải lại, và chờ nhân viên bấm, trợ lý không bấm thay. Xong thì trợ lý báo lại trong chat. Việc thuộc người chưa được bật thì không được tạo, trợ lý nói rõ lý do | Như G23, nhân sự mẫu là script nên chỉ thử được đường đi, không thử được cách AI chọn |
| G26 | Không sót thẻ, không đi vòng | Như G23, thêm một nhân sự AI luôn chạy lỗi | Thẻ báo lỗi tới Everything của chủ công ty. Nhân viên không cho nhân sự AI chưa được bật bắt đầu một việc đang chờ được. Bình luận vào đó được lưu, màn không báo nhân sự đó đang làm và ghi rõ lý do ngay trên ô nhắn, ở 1440px và 390px | Như G23. Thẻ không của ai, thẻ cũ và từng cách khởi động việc thì G22 thử |

## Lệnh này không kiểm được

- AI thật có chọn đúng người để giao hay không. Lệnh chỉ kiểm được lời dặn và danh sách mà trợ lý nhận, cùng những gì server chặn.
- Nhân sự AI có chỉnh trang đúng ý hay không. Việc này cần tài khoản AI thật, server tạm không có.
- Nghe đúng giọng nói hay không. G13 chỉ giả lập phần nghe. Cần micro và trình duyệt có hỗ trợ (Chrome, Edge, Safari).
- Đẹp hay chưa. Bạn xem ảnh trong `.verify/` hoặc mở app.

## Ai được làm gì với trợ lý riêng

Server chặn, không chỉ ẩn trên màn hình.

| | Chủ trợ lý | Owner, admin | Đồng nghiệp khác |
|---|---|---|---|
| Đọc cuộc chat | Có | Có, trong chat không ghi điều này | Không, kể cả khi có link |
| Nhắn, giao việc, đặt lịch | Có | Không | Không |
| Sửa cài đặt, dừng, xoá, tạo khoá | Có | Có | Không |

- Nhân sự AI khác chỉ giao việc cho trợ lý khi đang làm thay chính chủ của nó.
- Nhân sự đầu tiên của công ty là trợ lý của người tạo. Các nhân sự tạo sau là dùng chung.
- Người khác bình luận vào việc của trợ lý thì bình luận vẫn được lưu, nhưng trợ lý không chạy vì nó.
- Tài khoản chỉ xem (viewer) không tự tạo được trợ lý.

## Ai được dùng nhân sự AI chung nào

Owner và admin dùng được tất cả. Nhân viên (operator, viewer) chỉ dùng được những người owner hoặc admin bật cho họ, ở **Cài đặt → Thành viên và quyền**. Server chặn, không chỉ ẩn trên màn hình.

- Chưa được bật thì không nhắn, giao việc, đặt lịch, chọn làm người duyệt hay người theo dõi, sửa hay dừng được nhân sự AI đó.
- Đi vòng cũng không được. Nhân sự AI làm thay cho một nhân viên chỉ giao tiếp được cho người mà nhân viên đó được dùng.
- Người mới vào công ty bắt đầu với không ai. Nhân sự AI mới thì chỉ người tạo ra nó, owner và admin dùng được.
- Lần đầu chạy bản này, nhân viên cũ vẫn giữ mọi nhân sự AI chung đang có, để không ai bị mất việc đang làm.
- Tắt giữa chừng: chat cũ còn đọc được, việc đã giao vẫn chạy tới khi xong. Lịch do nhân viên đó lưu lần cuối sẽ báo lỗi thay vì chạy, cho tới khi owner lưu lại.
- Nhân viên vẫn bình luận được vào việc chung của nhân sự AI họ chưa được dùng. Bình luận được lưu nhưng không làm nhân sự đó chạy.
- Thanh bên, trang Đội ngũ và các ô chọn người làm của nhân viên không hiện nhân sự AI chưa được bật và trợ lý của người khác.
- Nhân viên vẫn thấy tên những nhân sự AI đó trên việc và trong lịch sử, và trả lời được khi chính nhân sự đó hỏi họ.
- Khoá API do nhân viên tạo cũng theo giới hạn của nhân viên đó.

Việc đang chờ cũng vậy. Ai không được giao việc cho một nhân sự AI thì cũng không cho nó bắt đầu được: chuyển việc của nó sang "Cần làm", "Đang làm" hay "Chờ duyệt", mở lại, chạy lại, gỡ việc chặn, hẹn giờ nhắc. Luật này áp cho người lẫn nhân sự AI đang làm thay người đó, và cho cả trợ lý riêng của người khác. Họ vẫn dừng, đóng, sửa chữ và bình luận được. Bình luận vào việc đã xong thì việc vẫn là đã xong. Người được chọn làm người duyệt của việc vẫn trả việc lại được.

## Thẻ tới ai

Everything và màn Duyệt chỉ hiện thẻ của chính bạn, nên thẻ nào cũng phải có một người nhận.

1. Người được hỏi đích danh, hoặc người đã nhờ việc đó.
2. Việc do lịch chạy tạo ra: người đứng sau lịch đó, nếu họ còn làm ở công ty.
3. Không có ai ở trên: người duyệt mặc định trong **Cài đặt**. Chưa chọn thì là owner, công ty có nhiều owner thì là người vào sớm nhất.
4. Thẻ của cả công ty (nhân sự AI bị lỗi, chạm mức ngân sách, có người xin vào): owner. Đã chọn người giữ ngân sách thì thẻ chạm trần tới người đó.

- Thẻ bắt buộc mà người nhận để quá 30 ngày thì chuyển sang người ở mục 3.
- Thẻ cũ không tự ẩn. Thẻ có hạn sắp hết đứng đầu dải trên ô nhắn và ghi "sắp hết hạn". Chỉ thẻ của việc đã đóng mới bị gom xuống mục riêng.
- Paperclip gốc để thẻ ở mục 3 và 4 trong danh sách "Chưa ai nhận" và "Công ty", nên không ai được báo.

## Trợ lý tự giao việc

Trong chat với chính chủ, trợ lý tự chọn ai làm, không hỏi lại từng lần.

- Mỗi lần chạy, server đưa cho nó danh sách nhân sự AI chung mà chủ nó được dùng, kèm chức danh và phần mô tả năng lực. Mô tả càng rõ thì nó chọn càng đúng.
- Câu hỏi và việc ngắn thì nó tự làm. Việc dài hoặc thuộc chuyên môn của ai thì tạo việc cho người đó. Việc cần người chưa được bật thì nó nói rõ và gợi ý nhờ owner hoặc admin.
- Nó được dặn ghi vào việc rằng phải hỏi chủ trước khi tiêu tiền, đăng bài hay nhắn cho người ngoài công ty. Đây là lời dặn, server không chặn được.
- **Trợ lý không trả lời thẻ được**, server chặn. Nó chỉ ghi lại được câu trả lời mà chủ nó đã nhắn trong chat, và rút lại thẻ của chính nó.
- Nhân sự khác hỏi trợ lý thì thẻ đó chuyển thẳng tới chủ của nó.
- Việc giao từ chat hiện trên ô nhắn cho tới khi xong hoặc bị huỷ. Lúc cần bạn quyết thì nó chuyển thành thẻ chờ duyệt. Chỉ chủ của cuộc chat thấy dòng này.
- Thẻ của việc đó vào danh sách của người đã nhờ, kể cả thẻ của việc con.

Chat với nhân sự AI chung không đổi: người đó tự nhận việc, trừ khi bạn chỉ định người khác.

## Chưa có

- Trợ lý chưa tự trả lời thẻ thay chủ.
