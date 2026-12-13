# Thiết kế từng góc nhà trong HomeWalk

Muốn thử nhanh, chọn **Dự án → Lưu bản mới** hoặc **Xuất JSON** để giữ thiết kế hiện tại. Bấm **Tải nhà mẫu**. Nhà ống 5 × 20 m có sẵn bếp 8 món ở tầng 1, cầu thang gỗ, lối đi lát đá và sân có cây xanh.

![Góc nhìn trong bếp nhà mẫu](homewalk-kitchen.png)

## Kéo chọn và di chuyển mặt bằng

1. Bấm **Chọn** (V). Giữ chuột trái ở vùng trống, kéo khung bao trọn mặt bằng, kể cả các món đặt ngoài sân, rồi thả. Có thể kéo theo chiều ngược lại. Hoặc bấm **Chọn cả nhà** (Ctrl+A).
2. Khi khung nét đứt hiện ra, kéo chuột trái ở bất kỳ đâu bên trong khung để dời cả nhà. Tất cả các tầng cùng dịch chuyển, gồm tường, cửa, phòng, cầu thang và đồ vật. Ảnh nền để đồ lại bản vẽ vẫn nằm yên.
3. Muốn chỉ dịch một tầng, chọn **Tầng này** trong bảng thuộc tính. Cầu thang chung cũng được dịch theo, nên hãy kiểm tra vị trí đầu thang ở tầng còn lại.
4. Dùng phím mũi tên để dịch từng bước lưới. Giữ **Alt** lúc kéo để chỉnh tự do đến 1 mm. Muốn dịch đúng 1,2 m sang phải và 0,5 m lên trên, nhập `1.2` và `-0.5` vào hai ô khoảng cách rồi bấm **Di chuyển**.
5. **Esc** hủy lần kéo đang làm hoặc bỏ chọn. **Ctrl+Z** hoàn tác một lần dời. Nếu chỉ cần dịch khung nhìn, kéo chuột phải, chuột giữa hoặc giữ **Space** và kéo trái. **Vừa khung** đưa mặt bằng trở lại giữa màn hình.

Khung nhỏ chỉ chọn nội thất nằm trọn bên trong, hoặc một cầu thang khi không có nội thất được chọn. Dùng **Shift** và bấm vào từng món để điều chỉnh nhóm.

## Điều khiển góc nhìn 3D

**Tham quan** mở ở góc nhìn tổng thể. Các nút dưới đây cũng dùng được trong **2D + 3D**.

| Thao tác               | Tác dụng                                                                                                                      |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| **Xoay** và kéo trái   | Xoay quanh tâm đang xem. Kéo phải để dịch khung nhìn.                                                                         |
| **Dịch** và kéo trái   | Dịch khung nhìn bằng chuột trái.                                                                                              |
| Bấm đúp lên một bề mặt | Đưa điểm đó vào giữa khung và phóng gần. Dùng con lăn để thu phóng theo vị trí con trỏ.                                       |
| **Đổi góc nhìn**       | Chọn phối cảnh, từ trên xuống, mặt trước, mặt sau, bên trái hoặc bên phải. Dùng **Hiển thị** để mở từng tầng.                 |
| **Bay tự do**          | Kéo chuột trái để nhìn, WASD để di chuyển, E lên, Q xuống. Giữ Shift để nhanh hơn, cuộn để tiến lùi. Bấm Esc để trở lại xoay. |
| **Đi bộ**              | Trở lại chế độ đi theo sàn và cầu thang có kiểm tra va chạm.                                                                  |
| **Đặt lại góc nhìn**   | Đưa phần mô hình đang hiển thị về giữa khung.                                                                                 |

Chế độ bay cho phép xuyên tường để quan sát bên trong. Nếu vừa nhập thông số hoặc dùng bảng thuộc tính, bấm vào vùng 3D để điều khiển bằng phím.

## Căn một món hoặc cả bộ theo góc phòng

1. Mở **Chỉnh sửa** và chọn tầng. Nếu bắt đầu từ bản vẽ có sẵn, dùng **Ảnh nền** và đồ theo kích thước đã đo. Dùng **Khung phòng** hoặc khép kín các đoạn tường rồi chọn **Phòng** để có đường bao trong.
2. Chọn món đồ trên mặt bằng. Khi tủ trên và tủ dưới trùng nhau, dùng danh sách **Đồ vật & cầu thang** trong **Thuộc tính**. Để di chuyển cả bếp, chọn **Tủ chậu rửa → Chọn cả bộ (8)** trong nhà mẫu.
3. Mở **Căn theo góc phòng**. Chọn **Cạnh phòng** và nhìn hình xem trước. Đường xanh đậm nối A với B là mép trong phòng được dùng làm mốc. Có thể chọn cả cạnh xiên.
4. Chọn **Góc A**, **Góc B** hoặc **Giữa cạnh**. **Cách góc** đo từ góc đến mép ngoài của cả nhóm dọc theo cạnh. **Cách mép tường** đo khoảng hở theo phương vuông góc. Cả hai tính bằng mét. Với bộ bếp, góc xoay 0° đặt lưng dãy chính hướng về tường.
5. Ví dụ ở **Bếp và phòng ăn** của nhà mẫu, chọn cạnh bên trái dài 4,8 m có mũi tên đi lên, góc A ở dưới. Nhập `0.15` cho **Cách góc** và `0.02` cho **Cách mép tường**. Bấm **Đặt theo cạnh**. Bộ bếp dài 4,36 m sẽ cách góc B 0,29 m. Đổi khoảng cách thành `0.7` sẽ vượt chiều dài cạnh, nên ứng dụng báo lỗi và giữ nguyên vị trí.
6. Bấm **Xem riêng 3D** để xem chi tiết. **Xem cả nhà** đưa các tường và đồ vật còn lại trở lại. Trong **Tham quan**, bấm vào đồ vật hoặc cầu thang khi đang xoay mô hình, rồi chọn **Sửa đồ vật** hoặc **Sửa cầu thang** để trở về đúng mục.

Hình xem trước kiểm tra từng phần của nhóm có nằm trong đường bao phòng hay không. Hãy kiểm tra thêm cửa, khoảng đi lại và đồ vật khác bằng **Thước đo** và chế độ đi bộ. Căn theo cạnh là một lần đặt. Nếu thay đổi tường hoặc kích thước tủ, hãy căn lại. Dùng **Ctrl+Z** để hoàn tác một lần đặt cả nhóm.

## F · Tự ghép đồ nội thất

Bật **2D + 3D** và chọn **Nội thất**. Có thể dùng đồ làm sẵn, **Khối hộp**, **Khối bo tròn** hoặc **Khối trụ**. Khi chọn một món, đặt **Tên riêng**, chỉnh kích thước, góc xoay, vật liệu và **Cách sàn**. Bấm **Áp dụng** trước khi nhân bản hoặc đổi màu.

Ví dụ làm kệ gỗ treo tường ba tầng với ba tấm cùng vị trí trên mặt bằng.

| Tấm kệ  | Rộng × sâu × cao (m) | Cách sàn (m) |
| ------- | -------------------- | ------------ |
| Kệ dưới | 1,2 × 0,28 × 0,035   | 0,90         |
| Kệ giữa | 1,2 × 0,28 × 0,035   | 1,25         |
| Kệ trên | 1,2 × 0,28 × 0,035   | 1,60         |

Đặt **Khối hộp** đầu tiên và điền thông số kệ dưới. Dùng **Chồng lên trên** để tạo bản sao cùng X, Y. Sửa tên và **Cách sàn** theo bảng rồi lặp lại với tấm cuối. Dùng **Ghép bên cạnh** để tạo phần nối ngang theo góc xoay hiện tại.

Với các món tách nhau, giữ **Shift** và bấm từng món hoặc dùng **Chọn nhiều → Chọn xong**. Bấm **Ghép thành bộ** để sau này có thể chọn lại cả nhóm. Có thể kéo, **Xoay nhóm 90°**, sao chép sang tầng khác hoặc **Tách bộ**. Nếu các tấm trùng nhau trên mặt bằng, chọn tấm đầu tiên, bấm **Chọn nhiều** rồi chọn hai tấm còn lại trong danh sách **Thêm / bỏ món**. Dấu ✓ đánh dấu từng món đã chọn. Bấm **Chọn xong → Ghép thành bộ**. Mốc X, Y là tâm hình chiếu của món đồ. Chọn **Bắt điểm → 1 cm** để chỉnh từng bước nhỏ.

## K · Lắp nhà bếp

1. Chọn **Nhà bếp**, sau đó chọn **Bộ chữ I** (8 món), **Bộ chữ L** (10 món) hoặc **Bộ chữ U** (12 món). Cũng có thể đặt tủ, chậu rửa, đảo bếp, bếp từ kèm lò, hút mùi hoặc tủ lạnh riêng.
2. Nhập **Dài dãy chính**, **Dài nhánh bên** nếu có, **Cao mặt bếp** và **Góc xoay**. Bấm **Cập nhật mẫu bếp** rồi bấm vào tâm dãy chính trên mặt bằng. Các số đo này dùng cho lần đặt mới. Bộ vừa đặt đã được ghép nhóm.
3. Ví dụ với chữ U, dãy chính 4,5 m, nhánh bên 2,1 m và cao mặt 0,94 m, tổng chiều sâu là 2,72 m vì nhánh bên nối tiếp dãy chính sâu 0,62 m. Xoay 90° để đổi hướng hoặc dùng **Căn theo góc phòng**.
4. Chọn từng tủ để thay cánh mở bằng ngăn kéo hoặc kệ mở. Chỉnh số ngăn, tay nắm, màu, chất liệu và độ dày mặt bếp. Dùng **Cách sàn** cho tủ treo và máy hút mùi. Nếu đổi **Loại đồ**, bấm **Áp dụng** để hiện các trường mới.

![Tám mô-đun bếp khi xem riêng trong 3D](homewalk-cabinetry.png)

## S · Chia bậc và làm tay vịn

Trong chế độ **Chọn** (V), bấm vào cầu thang và kéo nút tròn ↻ trên mặt bằng. Giữ **Shift** để xoay từng 15°, nhấn **Esc** khi đang kéo để hủy hoặc **Ctrl+Z** sau khi thả để hoàn tác. Cần góc chính xác thì nhập **Góc xoay** và nhấn Enter. Các nút −90°, +90°, 180° và **Về 0°** áp dụng ngay.

Ở **Tâm xoay**, chọn giữa thang hoặc một trong hai đầu thang. Với mẫu 6 × 20 m có lối vào tầng 2, chọn **Đầu thang ở tầng đến** để giữ điểm tiếp giáp sảnh trên khi thay đổi hướng thang. Sân, sảnh và các đoạn lan can rời vẫn ở nguyên vị trí. Kiểm tra lại lối đi sau khi xoay.

Ở mẫu nhà 6 × 20 m có lối vào tầng 2, hai thang dùng **Kiểu lan can → Kính hiện đại · Tay vịn mảnh**. Bạn có thể chỉnh chiều cao và chọn bên có lan can. Chọn **Nội thất → Lan can kính hiện đại** để thêm đoạn rời ở sảnh. Để giữ đường biên phòng khi đổi tường thấp thành lan can, chọn tường, đặt **Vật liệu tường → Lan can kính hiện đại**, nhập chiều cao rồi bấm **Áp dụng**. Màu tay vịn chỉnh riêng, kính giữ nguyên độ trong.

Trong **Kiểu lan can**, chọn **Gỗ tiện truyền thống Việt Nam**, chọn màu gỗ và chỉnh chiều cao tay vịn rồi bấm **Áp dụng**. Trụ cái có chóp búp sen nhô cao hơn tay vịn. Để nối thêm một đoạn ngang ở chiếu nghỉ, chọn **Nội thất → Lan can gỗ tiện**.

Chọn **Cầu thang** rồi đặt kiểu thẳng, chữ L, chữ U hoặc xoắn ốc. Chọn tầng đi, tầng đến, chiều rộng và chiều dài ô thang. Nếu đổi kiểu, bấm **Áp dụng** để hiện tùy chọn tương ứng.

- **Số bậc** có thể để tự động hoặc đặt từ 5 đến 64. Bảng thuộc tính hiển thị chiều cao mỗi bậc sau khi áp dụng.
- Với chữ L và U, hướng trái hoặc phải tính theo người đi từ **Tầng đi** đến **Tầng đến**, kể cả khi xoay thang. Bạn có thể chọn số bậc trước chiếu nghỉ và kích thước chiếu nghỉ. Ví dụ 21 bậc gồm 8 bậc trước, 1 chiếu nghỉ và 12 bậc sau. Chữ U còn có khe giữa hai vế.
- Thang xoắn chỉnh được góc xoắn từ 90° đến 350°. Với các kiểu còn lại, điền **Dày bậc hở** để mở khoảng trống dưới bậc hoặc để trống cho bậc đặc.
- Chọn vật liệu bậc, kiểu tay vịn và chiều cao. Thang thẳng chọn được bên trái, phải hoặc cả hai. Dùng **Xem riêng 3D**, sau đó **Xem cả nhà** và thử đi lên xuống.

![Cầu thang nhà mẫu khi xem riêng](homewalk-stairs.png)

Các thông số minh họa phục vụ dựng hình. HomeWalk chưa kiểm tra kết cấu, khoảng thông thủy hay quy chuẩn thi công cầu thang.

## G · Tạo sân và chỉnh hướng nắng

Chọn **Sân vườn** để bật **Thảm cỏ**, chỉnh số cây tự động từ 0 đến 36 và chọn **Sáng**, **Trưa** hoặc **Chiều**. Muốn tự chỉnh nắng, nhập góc tính từ hướng Bắc và góc cao rồi bấm **Áp dụng cho 3D**. Góc cao nhỏ tạo bóng dài hơn. Đây là ánh sáng minh họa theo góc đã đặt, không tính theo vị trí địa lý và ngày giờ thực.

Muốn tự chọn từng vị trí cây, đặt số cây tự động bằng 0. Chọn **Cây bóng mát**, **Bụi cây**, **Chậu cây** hoặc **Đá lát sân** rồi đặt từng món trên mặt bằng. Có thể di chuyển, đổi kích thước và sao chép như nội thất. Cây tự động chỉ tạo cảnh nền. Vào **Tham quan → Góc sân** để xem toàn cảnh, bật **Ban đêm** hoặc **Chụp ảnh 3D**.

![Sân trước và nắng trong nhà mẫu](homewalk-garden.png)

## Giao cho mình thiết kế từng góc

Dùng **Xuất JSON** để gửi đúng phiên bản nhà đang làm cùng một ảnh mặt bằng khoanh vùng hoặc ảnh chụp góc phòng. Ghi tên tầng, phòng, mốc đo, kích thước, vật liệu, màu và những phần phải giữ nguyên. Nếu có ảnh mẫu, chỉ rõ phần muốn lấy theo ảnh và ít nhất một kích thước thực.

> Tầng 1, phòng bếp, nhìn từ cửa phòng khách vào. Giữ nguyên cửa, bàn ăn và tường. Đặt bếp chữ L dọc tường trái, dãy chính dài 3,6 m, cách góc cuối phòng 15 cm. Nhánh 1,5 m quay về bàn ăn. Chậu đặt dưới cửa sổ, tủ dưới xanh rêu, ba ngăn kéo, mặt đá sáng dày 3 cm. Tủ trên vân gỗ, đáy cách sàn 1,5 m. Kiểm tra lối đi, gửi lại tệp JSON và ảnh nhìn từ cửa.

Nếu muốn so sánh hai phương án, lưu mỗi bản bằng **Dự án → Lưu bản mới** với tên khác nhau. Tệp JSON lưu cả vị trí, kích thước, nhóm, cầu thang và sân vườn. Ảnh nền dùng để đồ mặt bằng chỉ tồn tại trong phiên làm việc.
