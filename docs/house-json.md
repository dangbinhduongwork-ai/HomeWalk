# Nhập tệp phòng mẫu đời đầu

Các thiết kế hiện dùng [định dạng phiên bản 1](SCHEMA.md). [Tệp phòng mẫu cũ](../public/samples/house.json) mô tả một phòng chữ nhật bằng đúng năm trường.

| Trường   | Ý nghĩa                                        |
| -------- | ---------------------------------------------- |
| `name`   | Tên phòng, cũng dùng làm tên thiết kế          |
| `units`  | Đơn vị `m`                                     |
| `width`  | Chiều rộng thông thủy theo trục x của mặt bằng |
| `depth`  | Chiều sâu thông thủy theo trục y của mặt bằng  |
| `height` | Chiều cao thông thủy                           |

Chọn **Nhập JSON**. Ứng dụng kiểm tra các kích thước hữu hạn và lớn hơn 0, tạo một tầng với bốn tường dày 0,2 m phía ngoài đường bao phòng. Phòng mẫu 6 × 4 m vẫn có diện tích 24 m² và cao 2,8 m. Tệp gốc được giữ nguyên. **Xuất JSON** tạo tệp phiên bản 1.

Tệp có trường khác, kể cả `version`, phải đáp ứng đầy đủ cấu trúc phiên bản 1. Nếu tệp bị từ chối, thiết kế đang mở vẫn được giữ nguyên.
