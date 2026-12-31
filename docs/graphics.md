# Đồ họa và đo hiệu năng 3D

HomeWalk chạy trên Three.js và WebGL 2. [Noniv/abyssal-garden](https://github.com/Noniv/abyssal-garden/tree/a596354eff400d458bc2aeb9bdf5e0a9734b2bcf/source/src) của Maksymilian Dendura (MIT) là nguồn tham khảo cho cách chia ô, giảm chi tiết theo khoảng cách, tự điều chỉnh đồ họa, tạo vân trên GPU, lọc chuyển động chuột và đo thời gian khung hình. HomeWalk triển khai các kỹ thuật này cho mô hình nhà và hệ tọa độ mét hiện có.

## Chọn cấu hình

| Cấu hình | Độ phân giải tối đa                 | Bản đồ bóng   | Cây cỏ và vật liệu                                                                   |
| -------- | ----------------------------------- | ------------- | ------------------------------------------------------------------------------------ |
| Cao      | 1,5 lần kích thước CSS mỗi chiều    | 2.048 × 2.048 | Khử răng cưa đa mẫu, tán dày, bóng bụi cây và đá, lớp phủ bóng                       |
| Vừa      | 1,25 lần và tối đa 720.000 điểm ảnh | 1.024 × 1.024 | Tắt khử răng cưa đa mẫu, tán gọn, bóng tiếp xúc cho bụi và đá, giảm chi tiết đệm ghế |
| Thấp     | 1 lần và tối đa 420.000 điểm ảnh    | 512 × 512     | Tán thưa, một nửa số cụm cỏ so với Vừa, tắt khử răng cưa đa mẫu                      |

- Máy báo RAM từ 4 GB trở xuống bắt đầu ở mức Thấp. Máy có con trỏ chính kiểu cảm ứng hoặc báo RAM dưới 8 GB dùng mức Vừa. Các máy còn lại dùng mức Cao. Nhiều trình duyệt không công bố RAM. Người dùng có thể đổi mức trong **Đồ họa**.
- Trong lúc đi bộ, hai khoảng đo chậm liên tiếp trên 34 ms mỗi khung sẽ hạ một nấc. Tỉ lệ điểm ảnh mỗi chiều lần lượt là 100%, 84%, 84% và 70%. Tầm nhìn cỏ giảm từ 18 m xuống 12 m ở nấc thứ ba. Khi khung hình nhanh hơn 22 ms liên tục, máy thử tăng một nấc. Lần thử thất bại làm thời gian chờ tăng gấp đôi, tối đa 32 giây.
- Trình duyệt ghi dấu lúc dựng cảnh và xóa sau 15 giây kể từ khung hình đầu tiên hoặc khi rời trang. Nếu khởi động bị ngắt bất thường, lần mở tiếp theo thử mức thấp hơn. Tab giữ Web Lock dùng dấu trong localStorage. Các tab khác dùng sessionStorage riêng để tránh hạ mức vì mở nhiều tab. Nếu chặn lưu trữ, đổi chất lượng và phục hồi trong phiên vẫn hoạt động.
- Khi mất WebGL, HomeWalk lưu mức nhẹ hơn và dựng lại vùng vẽ. Mô hình nhà, vị trí, hướng nhìn và chế độ toàn màn hình được giữ lại. Thao tác đo đang dở sẽ kết thúc. Nếu WebGL tiếp tục mất ở mức Thấp trong vòng 15 giây, ứng dụng hiện nút thử lại để tránh lặp vô hạn.

## Cách giảm tải

Các cụm cỏ dùng ô 10 m. Bụi cây dùng ô 16 m. Cây lớn dùng ô 12 m ở mức Cao và ô 24 m ở Vừa hoặc Thấp để giảm lượt vẽ. Mỗi ô giữ nguyên ma trận và màu của từng cây. Camera kiểm tra hộp bao ba chiều và ưu tiên ô gần trong từng nhóm vật liệu. Khi cập nhật bóng, vật thể ngoài tầm nhìn vẫn có thể đổ bóng vào khung hình.

Cỏ thu nhỏ từ 13 đến 18 m ở tầm nhìn đầy đủ. Những lớp lá phụ co về gốc lá từ 19 đến 25 m. Khi toàn bộ gốc cây trong ô cách máy ảnh ít nhất 25 m, bộ vẽ bỏ các lớp đó và các cành nhỏ. Cây giữ nguyên vị trí để khớp với va chạm. Hiệu ứng nhiễu dưới một bước màu trên nền trời giúp giảm dải sọc khi chuyển sắc.

### Chế độ đi bộ

- Nhân vật cao 1,65 m, được tạc bằng công thức trong `src/view3d/person` (không dùng tệp mô hình bên ngoài): khuôn mặt, mắt, tai, tóc từng lọn, bàn tay đủ năm ngón, quần áo có nếp gấp và giày có dây. Toàn thân là một lưới có xương, vẽ trong một lượt, thêm một lượt cho bóng tiếp xúc. Đồ họa **Cao** dùng khoảng 150.000 tam giác, **Vừa** và **Thấp** khoảng 60.000. Hình được dựng một lần khi vào chế độ đi bộ rồi dùng lại. Khớp trung gian ở vai, khuỷu, hông và gối giữ thể tích khi gập. Vật dụng `person` dùng chung bộ dựng này ở mức nhẹ; màu và chất liệu của vật dụng áp vào áo.
- Camera toàn thân kiểm tra vật cản theo ô 3 × 3 m. Tường và đồ vật cố định dùng lại hộp bao cho đến khi sửa mô hình. Cánh cửa trượt được kiểm tra ở vị trí hiện tại.
- Cả ba mức đồ họa đều gộp các chi tiết tĩnh cùng vật liệu. Mức Cao giữ riêng các dải bóng sát tường để kính và bóng được vẽ đúng thứ tự. Khi đo đạc hay chọn đồ vật, ứng dụng vẫn dùng hình học gốc.
- Khi camera ở trong nhà, ứng dụng xét phần khung hình có thể nhìn qua từng cửa, cửa sổ và ô thang để lọc nội thất và cây ngoài sân. Vị trí camera quyết định tầm nhìn ngay cả khi nhân vật ở tầng khác. Lan can kính vẫn cho nhìn xuyên qua. Các mặt nghiêng hoặc hình phức tạp được coi là khoảng mở nếu chưa xác định được phần che khuất.
- Khi camera ra ngoài lưới hoặc thiết kế cần hơn 2.048 ô, HomeWalk dùng kiểm tra khung nhìn và các mảng tường lớn. Khi tính lại bóng nắng, các vật thể khuất vẫn được giữ để đổ bóng.

Xem thêm [cách tạo vật liệu trên GPU và dự phòng bằng Worker](materials.md).

## Đo trên thiết bị

1. Chạy `npm run dev`, mở nhà mẫu 6 × 20 m và chọn tất cả các tầng. Đóng hộp thoại, đưa tiêu điểm ra khỏi ô nhập hoặc danh sách chọn.
2. Nhấn **H** để bật hoặc tắt bảng FPS, thời gian khung hình, kích thước vùng vẽ và số lượt vẽ. Khi dừng di chuyển, ứng dụng chỉ vẽ khi cần.
3. Nhấn **F8** để đi theo tuyến từ đường qua cầu thang ngoài, vào phòng khách rồi quay ra sân. Nhấn lần nữa để hủy. Tuyến dùng camera riêng, có ba khung làm nóng và mặc định chạy 12 giây. Có thể dùng `?benchFrames=120` để lấy cùng số góc nhìn trên hai máy. Giữ nguyên mức đồ họa, kích thước cửa sổ và chế độ ánh sáng khi so sánh.
4. Bảng cuối hiển thị FPS trung bình, khung chậm nhất, phân vị 99%, số khung trên 33,3 ms, số lượt vẽ và tam giác trung bình. Thời gian GPU chỉ có khi trình duyệt cung cấp mẫu hợp lệ từ `EXT_disjoint_timer_query_webgl2`. Thời gian giữa hai khung còn phụ thuộc lịch xử lý của trình duyệt.

Bản triển khai thông thường loại bỏ công cụ đo. Để chạy tự động với Python Playwright và Chromium, tạo bản đo riêng rồi chạy lệnh sau trong thư mục dự án.

```sh
npx vite build --mode benchmark --outDir ../homewalk-bench
python scripts/benchmark.py ../homewalk-bench --frames 30 --repeat 3
```

Có thể truyền hai thư mục chứa bản đo để chạy luân phiên. Đặt biến `CHROME_EXECUTABLE` nếu cần chọn đường dẫn Chromium. Mỗi dòng JSON gồm cả số lần WebGL gọi `bufferSubData` từ lúc bắt đầu tuyến đến khi nhận kết quả, gồm cả giai đoạn làm nóng. Con số này không bao gồm tải ảnh hoặc cấp phát bộ đệm ban đầu. Kích thước màn hình và cảm ứng được giả lập. Nên đo lại trên điện thoại thật khi đánh giá FPS, nhiệt độ và pin.
