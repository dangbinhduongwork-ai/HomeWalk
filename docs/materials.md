# Vật liệu và ánh sáng 3D

Hai ảnh dưới đây được xuất bằng chức năng chụp PNG của HomeWalk. Để xem trực tiếp, chọn **Tải nhà mẫu**, mở **Tham quan**, đi vào phòng khách tầng một và đổi chế độ chiếu sáng. Khi đổi góc nhìn, hãy quan sát ánh phản chiếu trên mặt gạch, vải sofa và bóng sát chân tường.

| Ban ngày                                                     | Ban đêm                                                     |
| ------------------------------------------------------------ | ----------------------------------------------------------- |
| ![Ánh sáng ban ngày trên gạch men và sofa](homewalk-day.png) | ![Ánh đèn ấm trên tường và sàn lúc đêm](homewalk-night.png) |

## Tỷ lệ và bề mặt

HomeWalk dùng tọa độ tính bằng mét để giữ kích thước vân ổn định khi thay đổi chiều dài tường, mở cửa hoặc cắt ô cầu thang. Các kích thước sau là quy ước hiển thị. Chúng không làm thay đổi số đo hay khối lượng trong bản vẽ.

| Bề mặt                                 | Chi tiết khi xem gần                                           |
| -------------------------------------- | -------------------------------------------------------------- |
| Gạch men                               | Viên 60 × 60 cm, vân đá, lớp men phản sáng và mạch gạch mờ hơn |
| Gạch chống trượt                       | Viên 30 × 30 cm, bề mặt nhám                                   |
| Sàn gỗ                                 | Ván rộng 18 cm, mối nối so le, có thớ và mắt gỗ                |
| Đồ gỗ và khuôn cửa                     | Vân gỗ chạy dọc cấu kiện, không có mạch ván sàn                |
| Vải                                    | Vân dệt và ánh sáng mềm ở mép đệm                              |
| Sơn, gạch trần, bê tông, đá và nền sân | Độ nhám, hạt và vân riêng cho từng loại                        |

Mỗi bề mặt có ba lớp. Lớp màu do [GPU](../src/view3d/gpu-surfaces.ts) tạo dùng giá trị tuyến tính. Lớp màu do [CPU](../src/view3d/surface-patterns.ts) tạo dùng sRGB và được giải mã khi lấy mẫu. Lớp pháp tuyến mô tả hướng của bề mặt dựa trên chênh lệch độ cao. Lớp độ nhám điều chỉnh độ sắc của ánh phản chiếu. Khi người dùng đổi màu, [vật liệu mới](../src/view3d/materials.ts) giữ các lớp này cùng độ bóng của lớp phủ hoặc ánh vải.

## Hiệu năng và giới hạn

- Với WebGL 2, HomeWalk tạo vân gỗ, sàn gỗ, đá, gạch lát và gạch chống trượt ngay khi dựng cảnh. Mỗi lần vẽ trên GPU sinh đồng thời màu, pháp tuyến và độ nhám cho một vật liệu. [Web Worker](../src/view3d/texture-worker.ts) xử lý năm loại còn lại và nhận cả mười loại nếu GPU không dựng được các lớp. Các bề mặt chờ Worker có thể còn trơn lúc mới mở. Nếu trình duyệt chặn Worker, [bộ nạp](../src/view3d/textures.ts) tạo lần lượt các mẫu còn thiếu trên luồng chính. Khi WebGL khôi phục, ứng dụng tạo lại các lớp trên GPU.
- [Trình hiển thị](../src/view3d/room-preview.ts) dùng môi trường ánh sáng dựng sẵn của Three.js để mô phỏng phản chiếu. Bề mặt bóng không phản chiếu chính xác từng món đồ trong phòng. Đèn ấm đi theo phòng đang tham quan vào ban đêm.
- [Bóng tiếp xúc](../src/view3d/floor-occlusion.ts) làm tối vùng sàn sát tường và đồ đạc, có chừa lối qua cửa. Đây là hiệu ứng trực quan phục vụ tham quan. Không dùng ảnh kết xuất để tính độ rọi thực tế.

## Mã nguồn tham khảo trên GitHub

- [Three.js – Physical clearcoat](https://github.com/mrdoob/three.js/blob/dev/examples/webgl_materials_physical_clearcoat.html) minh họa cách kết hợp lớp phủ bóng và bản đồ pháp tuyến.
- [boytchev/tsl-textures](https://github.com/boytchev/tsl-textures) minh họa cách tạo họa tiết bằng hàm toán học. HomeWalk tự tính các lớp điểm ảnh bằng GLSL và TypeScript.
- [google/model-viewer – EnvironmentScene](https://github.com/google/model-viewer/blob/master/packages/model-viewer/src/three-components/EnvironmentScene.ts) minh họa cách dựng môi trường chiếu sáng trong nhà.
- [pmndrs/drei – Environment](https://github.com/pmndrs/drei/blob/master/src/core/Environment.tsx) minh họa cách điều chỉnh cường độ ánh sáng môi trường và giải phóng tài nguyên khi đổi cảnh.
