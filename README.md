# Bảng theo dõi Reel (Reel Tracker)

Web app miễn phí để quản lý Reel từ ý tưởng tới đăng bài và thống kê.
Không cần cài đặt, không cần server, không cần tài khoản.
Dữ liệu trống — mỗi người tự thêm Reel của mình, dữ liệu chỉ lưu trong
trình duyệt của chính bạn, không gửi đi đâu.

## Xài ngay
- **Online:** mở link GitHub Pages của repo này (nếu đã bật).
- **Tải về:** bấm **Code → Download ZIP**, giải nén, mở `index.html` là chạy.
  Hoặc `python3 -m http.server 8000` rồi vô http://localhost:8000

## Tính năng
- Bảng kanban kéo-thả 5 cột: Ý tưởng · Đang làm · Chờ đăng · Đã đăng · Tạm dừng
  (trên điện thoại đổi trạng thái bằng ô chọn trên thẻ)
- Tìm kiếm không cần dấu, lọc theo chủ đề
- Lịch đăng dự kiến, thống kê lượt coi/thích/bình luận/chia sẻ/follower mới + biểu đồ
- Ảnh bìa từng clip, copy caption + hashtag 1 chạm
- Checklist 6 mục trước khi đăng, cảnh báo hashtag dưới 6
- Xuất CSV, **Backup JSON / Nhập JSON** để sao lưu và chuyển máy

## Lưu ý dữ liệu
Dữ liệu nằm trong `localStorage` của trình duyệt. Xóa dữ liệu trình duyệt
hoặc đổi máy là mất — nhớ bấm **Backup JSON** thường xuyên.

Tác giả: Luân Nguyễn. Giấy phép: xem file LICENSE (nếu có).
