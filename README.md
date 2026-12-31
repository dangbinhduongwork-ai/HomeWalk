# HomeWalk

HomeWalk dùng một mô hình `house.json` cho mặt bằng, tham quan 3D, bản vẽ và khối lượng vật liệu. Dữ liệu nhà dùng đơn vị mét. Ứng dụng chạy trong trình duyệt, không cần máy chủ dữ liệu hay tài khoản. Chế độ 3D cần WebGL 2.

[Hướng dẫn thiết kế từng góc nhà, lắp bếp, chỉnh cầu thang và tạo sân vườn](docs/design.md)

![Phòng khách nhà mẫu nhìn từ cửa chính vào ban ngày](docs/homewalk-day.png)

[Xem cùng góc phòng vào ban đêm và cách HomeWalk mô phỏng vật liệu](docs/materials.md)

## Chạy trên máy

Cài Node.js 24 LTS cùng npm rồi chạy trong thư mục dự án.

```sh
npm install
npm run dev
```

Mở [HomeWalk](https://bduongismehome.vercel.app/) hoặc địa chỉ Vite hiển thị, thường là `http://localhost:5173`. Trang chủ mở thẳng mô hình 3D nhà 6 × 20 m có lối vào tầng 2. Chọn **Đi bộ** để vào nhà. Thiết bị thiếu WebGL 2 vẫn xem được mặt bằng hai tầng. Khách xem không cần tài khoản hay tệp JSON.

### Chọn mẫu nhà

Nhấn **Mẫu nhà** trên thanh đầu trang để xem năm thiết kế. Chọn **Xem mặt bằng** để so sánh các tầng, rồi chọn một mẫu để mở trực tiếp trong 3D. Trong trình chỉnh sửa, **Tải nhà mẫu** thay bản hiện tại bằng mẫu đã chọn và lưu bản trước trong **Dự án → Khôi phục gần đây**.

Hai mẫu 6 × 20 m có cùng sân, lối vào tầng 2, cầu thang, tầng 1 và vườn sau. Chúng khác nhau ở cuối tầng 2.

- [Ban công sau](https://bduongismehome.vercel.app/?mau=nha-6x20-loi-vao-tang-2&xem=3d) giữ khu giặt phơi dưới mái tre.
- [Phòng ngủ thứ 3](https://bduongismehome.vercel.app/?mau=nha-6x20-phong-ngu-3&xem=3d) dùng toàn bộ 5,6 × 4,9 m cho phòng ngủ kín có cửa mở vào trong từ sảnh thang, hai cửa sổ và sàn gỗ. Chọn **Đi bộ → Chọn phòng → Phòng ngủ 3 · Tầng 2** để đến phòng.

Liên kết có `xem=3d` luôn hiển thị mẫu gốc. Mỗi mẫu có bản lưu riêng trên thiết bị. Chọn **Bản đang sửa** để tiếp tục bản đã chỉnh sửa của mẫu đó.

### Sân vườn quanh nhà

![Nhà 6 × 20 m nhìn từ vườn trong HomeWalk](docs/homewalk-garden.webp)

Trang chủ mở góc **Nhìn từ vườn**. Trong **Tham quan → Đổi góc nhìn**, chọn **Toàn cảnh nhà** để nhìn qua trần tầng trên, hoặc **Nhìn từ vườn** để xem lại mặt tiền có mái. Chọn **Đi bộ** để bắt đầu từ mặt đường. Chế độ **Ban đêm** đổi ánh sáng bầu trời, cây và phòng khách.

Trong **Chỉnh sửa → Sân vườn** (phím **G**), điều chỉnh cây gần nhà, cây lớn, lối dạo, phần đường nối dài và góc mặt trời. Chọn **Áp dụng cho 3D**. Mẫu 6 × 20 m bố trí 12 cây nhỏ và 120 cây lớn trong bán kính 50 m, lấy tâm ở (3 m, 10 m). Vị trí cây bám theo nhà, tránh công trình và lối vào. Khu đất chật có thể chứa ít cây hơn số yêu cầu.

Phần đường nối thêm, cây tự động, đá, lối dạo và viền mái ở góc nhìn ngoại thất là chi tiết minh họa 3D. Chúng không làm thay đổi diện tích, bản vẽ hay dự toán của thiết kế. Dữ liệu cây và đường đặt thủ công vẫn được lưu như cũ. Bản điện thoại giữ vị trí cây, giảm số cụm lá, bụi cỏ và độ phân giải bóng. Ứng dụng sử dụng Three.js và WebGL 2.

Bề mặt cỏ và vỏ cây sử dụng [Leafy Grass](https://polyhaven.com/a/leafy_grass) của Charlotte Baglioni và [Bark Brown 02](https://polyhaven.com/a/bark_brown_02) của Rob Tuytel từ Poly Haven, [CC0](https://polyhaven.com/license). Các tệp WebP nằm trong `public/garden`, dùng trực tiếp từ máy chủ HomeWalk.

### Phòng khách và chế độ đi bộ

![Góc nhìn từ cửa phòng khách tầng 2](docs/homewalk-living.webp)

Chọn **Đi bộ → Đến phòng → Nhìn từ cửa · Phòng khách · Tầng 2** để nhìn từ cửa vào kệ gỗ và dọc hành lang. Bấm **Vị trí trước** để trở về vị trí và góc nhìn đã dùng. Góc này được tính lại theo cửa, sofa và kệ khi bạn sửa nhà. Nếu lối vào bị chắn, ứng dụng sẽ ẩn lựa chọn này.

Ánh sáng hắt và bóng tiếp xúc trên tường được tính sẵn theo thiết kế. Cây, sách, bình gốm và đèn trần nhỏ là chi tiết minh họa. Chúng không tạo thêm hạng mục trong dự toán. HomeWalk lọc cây cỏ theo từng ô khi xoay, bay và đi bộ. Khi di chuyển, ứng dụng có thể giảm độ phân giải và tầm nhìn của cỏ 3D. Khi dừng, hình ảnh trở lại độ phân giải xem ban đầu.

### Chất lượng đồ họa

Chọn **Tham quan → Đồ họa** trên máy tính. Trên điện thoại, mở **Tùy chọn 3D → Đồ họa**. Nếu đang đi bộ toàn màn hình, chạm **Thoát** để hiện lại thanh công cụ. Bạn có thể chọn **Cao**, **Vừa** hoặc **Thấp**. Lựa chọn được lưu trên trình duyệt nếu máy cho phép. Khi WebGL bị gián đoạn, HomeWalk thử dựng lại cảnh ở mức nhẹ hơn và giữ vị trí tham quan.

[Xem cấu hình, cách đo FPS và chạy lại tuyến tham quan](docs/graphics.md)

### Bản công khai và bản cá nhân

Trang chủ luôn hiển thị bản [nhà 6 × 20 m](public/samples/nha-6x20-loi-vao-tang-2.json) được đóng gói khi build. Để cập nhật bản công khai, thay tệp mẫu này rồi build và triển khai lại. Các chỉnh sửa trong trình duyệt chỉ lưu trên máy đang dùng.

Chọn **Chỉnh sửa** để bắt đầu từ căn nhà này, **Bản đang sửa** hoặc `/?du-an=1` để tiếp tục dự án đã tự lưu. Trong trình chỉnh sửa, chọn **Dự án → + Nhà mới** để tạo nhà trống, hoặc **Tải nhà mẫu** để mở [nhà có tầng âm 6 × 20 m](public/samples/nha-6x20-tang-am.json) hay [nhà ống hai tầng 5 × 20 m](public/samples/nha-ong-5x20.json).

Mở `/?mau=nha-6x20-tang-am` để chỉnh một bản riêng, có vùng tự lưu tách khỏi dự án chính. Tầng 1 có phòng khách, hai phòng ngủ mở ra hành lang bên phải, sảnh thang kèm WC và ban công phía sau. Tầng âm ở cao độ −3 m có ba phòng linh hoạt và bếp chữ L cạnh bàn ăn. Trong **Tham quan**, chọn **Hiển thị → Đến Tầng âm** để xem phần dưới mặt đất. Đây là mẫu bố trí không gian, chưa có thiết kế kỹ thuật thông gió, thoát hiểm, chống thấm hay kết cấu.

[Xem mặt bằng hai tầng nhà 6 × 20 m trên cùng một trang](public/samples/mat-bang-6x20.svg)

| Thẻ                 | Thao tác chính                                                                                                                                                        |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Chỉnh sửa           | Vẽ tường, đặt cửa, chia phòng, thêm cầu thang và nội thất. Bật **2D + 3D** để xem mô hình sau mỗi lần sửa.                                                            |
| Tham quan           | Xoay mô hình, chuyển tầng, đi bộ qua cửa và cầu thang, đổi chế độ chiếu sáng và chụp ảnh.                                                                             |
| Bản vẽ              | Xem mặt bằng (nội thất, trục định vị, mã cửa, cos sàn, bậc thang), 4 mặt đứng, 2 mặt cắt **A–A / B–B** và bảng thống kê **TK-1**. Xuất **SVG**, **PDF** hoặc **DXF**. |
| Khối lượng vật liệu | Kiểm tra khối lượng từng tầng, nhập đơn giá, xuất CSV. Chi phí sơ bộ chưa gồm nhân công, hao hụt và thuế.                                                             |

## Nhà 6 × 20 m có cửa chính ở tầng 2

Mở `/?mau=nha-6x20-loi-vao-tang-2` hoặc chọn **Tải nhà mẫu → Ban công sau**. Tầng 1 ở 0 m có ba phòng và bếp. Đường cao hơn sàn tầng 1 một mét. Từ đường đi qua sân lát gạch 6 × 3 m cùng cao độ, lên 12 bậc đá và qua sảnh sâu 1,4 m là phòng khách tầng 2 ở +3 m. Từ mép đường đến mặt tiền dài 8 m, gồm cả vế thang 3,6 m. [Sơ đồ lối đi giữa hai tầng](public/samples/loi-di-6x20.svg) thể hiện cả sân trước, mặt cắt lối vào và cửa ra sân sau.

Từ tầng 1 đi lên, vế đầu tiên chạy sát tường bên phải, tay vịn gỗ ở bên trái. Lên 9 bậc, ngoặt trái 180° trên chiếu nghỉ rồi đi tiếp 9 bậc lên tầng 2. Để xem từ chân thang, chọn **Tham quan → Đi bộ → Đến phòng → Chân thang · Tầng 1**.

Từ phòng khách tầng 2, đi dọc hành lang qua hai phòng ngủ. Đi qua đoạn lan can ngắn cạnh ô thang rồi rẽ phải xuống thang chữ U. Đi thẳng qua sảnh và cửa kính lùa để ra ban công. Xuống hết cầu thang, rẽ phải để vào bếp hoặc rẽ trái theo hành lang tầng 1. Đi qua Phòng 3 và Phòng 2 rồi đi thẳng qua cửa cuối hành lang vào Phòng 1. Phòng này rộng 5,6 m, sâu 3,6 m và có diện tích 20,16 m².

Phòng 2 và Phòng 3 tầng 1 cùng hai phòng ngủ tầng 2 đều có cửa sổ nhìn ra hành lang. Phòng 1 có ô kính trên cửa cuối hành lang. Hai thang đều thông gầm. Hai cầu thang, sân trước, sảnh và ba cạnh ban công dùng lan can kính với tay vịn mảnh màu than. Thang chữ U chỉ có lan can ở giữa hai vế và cạnh hở. Chọn **Lan can → Vị trí → Bỏ lan can sát tường** để cập nhật lan can khi xoay thang hoặc di chuyển tường.

Cửa sổ phía sau nằm trên chậu rửa. Để ra đất phía sau, đi dọc cạnh bàn ăn phía cửa sổ đến cửa bên tủ lạnh. Ô cửa rộng 1 m, cao 2,25 m, có một cánh gỗ lắp kính mở ra sân đá 1,6 × 1,8 m ngang sàn bếp. Chọn cửa trên mặt bằng để đổi hướng mở trong **Thuộc tính → Cánh cửa**.

Từ cửa bếp đi thẳng qua 1,8 m sân đá đến **Phòng tắm và WC sân sau**. Công trình riêng có kích thước ngoài 3,2 × 3,4 m, diện tích sử dụng 8,99 m². Khoảng sân và phòng tắm chiếm thêm 5,2 m chiều sâu sau nhà chính 6 × 20 m, chưa tính mái đua. Cửa sổ bếp vẫn nhìn ra vườn.

Vách giữa ô thang và ban công có chân tường cao 1,15 m, phía trên là ba ô kính cố định. Cửa lùa rộng 1,18 m, còn 1,07 m sau khi trừ khung. Khi đi bộ trong mô hình, cửa tự trượt dọc phía ban công khi đến gần và khép khi đi xa. Để xem trực diện, chọn **Đến phòng → Ban công · Nhìn về cửa lùa · Tầng 2**.

Sau sảnh thang tầng 2 là **Ban công** rộng 27,44 m². Máy giặt, chậu giặt và giàn phơi nằm dưới mái lấy sáng có lớp nan tre. Để xem nhanh từng khu, chọn **Tham quan → Đi bộ → Đến phòng**. Khi in cả sân và nhà tắm, chọn tỷ lệ 1:125 trên giấy A3.

- Chọn **Tham quan → Từ mặt đường** để nhìn toàn bộ lối vào. Chọn **Đi bộ → Về lối vào** rồi giữ **W** để đi thẳng lên phòng khách.
- Chọn **Tầng 1 → Đường & nền** (L) để điều chỉnh cao độ đường, sân chân thang và số bậc cùng lúc. Bấm vào thang để chỉnh riêng chiều rộng, vật liệu và tay vịn. Chỉnh riêng vị trí hoặc cao độ từng phần có thể làm mất liên kết với sân.
- Xem **Bản vẽ → Mặt cắt A–A** để đối chiếu cao độ. Đây là mô hình minh họa, kích thước ngoài nhà cần được đối chiếu với khu đất trước khi triển khai.

## Khi mặt đường cao hơn sàn nhà

Trong **Chỉnh sửa**, chọn tầng có cửa ra đường, bấm **Đường & nền** (L) rồi chọn **Đường trước nhà**. Mốc 0 là sàn tầng đang chọn. Ví dụ, với đường cao hơn sàn 60 cm, nhập 0,6 m cho đường và 0 m cho sân. Dốc có chiều dài trên mặt bằng 4 m sẽ hiển thị độ dốc 15%. Đây là số minh họa để dựng hình.

- Chọn phía mặt tiền, kích thước sân, chiều dài và bề rộng đường rồi bấm **Tạo đường, dốc và sân**. Phần này nằm ngoài mặt bằng nhà. Chọn lại bất kỳ phần nào để cập nhật cả bộ hoặc **Tách để sửa riêng**.
- Chọn **Vẽ đường**, **Vẽ nền sân** hoặc **Vẽ dốc** và bấm hai điểm trên đường tim. Chỉnh cao độ A, B, chiều rộng, góc, vật liệu và vị trí trong **Thuộc tính**. Có thể dùng số âm cho nền thấp hơn sàn. Dùng công cụ **Chọn** để kéo các đoạn.
- Trong **Tham quan**, dùng **Từ mặt đường** để nhìn về nhà hoặc **Đi bộ → Đến phòng → Mặt đường**. Trong **Bản vẽ**, chọn **Mặt cắt A–A** để so cao độ tuyệt đối theo mm. Với đoạn vẽ riêng, chọn lại đường cắt qua đoạn cần xem.
- Mở `/?mau=nha-6x20-duong-cao` để thử trên bản riêng của nhà 6 × 20 m. Bản này có sân sâu 1 m và dốc dài 4 m ở ngoài nhà. Mô hình chỉ minh họa cao độ và hình dạng, chưa tính đào đắp, cấu tạo đường hay thoát nước.

## Chỉnh sửa nhanh

- Trong **Chọn** (V), kéo trái từ vùng trống bao trọn mặt bằng hoặc nhấn Ctrl+A. Kéo trong khung để di chuyển cả nhà. Bảng thuộc tính cho phép giới hạn ở tầng hiện tại hoặc nhập khoảng dịch chuyển. Kéo phải để dịch khung nhìn.
- Trong **Tham quan**, kéo trái để xoay, kéo phải để dịch, cuộn để thu phóng và bấm đúp để đặt tâm. **Bay tự do** dùng WASD, E lên, Q xuống và Esc để trở về chế độ xoay.
- Nhấn **F** hoặc nút toàn màn hình (cả ở chế độ **Xoay / Dịch / Bay tự do** lẫn **Đi bộ**) để mở **toàn màn hình 100%** kiểu YouTube. Khi đang toàn màn hình có thể chuyển thẳng giữa **Đi bộ ↔ Tổng thể** mà không cần thoát. Nút **Mở rộng** trên thanh đầu trang phóng rộng không gian làm việc ở mọi tab.
- Chọn **Tham quan → Đi bộ** để thấy nhân vật từ phía sau. Dùng WASD hoặc phím mũi tên để đi, giữ Shift để chạy. Nhấp vào cảnh rồi di chuột để nhìn quanh, nhấn Esc để thả chuột. Cuộn để chỉnh khoảng cách camera và bấm V để đổi giữa góc nhìn thứ ba và thứ nhất.
- Trên điện thoại, vào **Tham quan → Đi bộ** rồi chạm **Xoay ngang** ở góc trên bên phải. Nếu máy đã nằm ngang, chạm **Toàn màn hình**. Dùng cần bên trái để đi, vuốt trên cảnh để nhìn quanh và chạm **Thoát** để trở về giao diện cũ. Nếu trình duyệt chặn toàn màn hình, HomeWalk vẫn xoay cảnh trong vùng hiển thị của trang.
- Trong **Tham quan → Đi bộ**, nhìn về phía cần đo rồi nhấn **M** hoặc chọn **Thước đo**. Nhấn giữ chuột trái ở A, kéo đến B và thả, hoặc nhấp từng điểm. Máy đo giữ nguyên góc nhìn, hiển thị chiều dài đoạn thẳng trong không gian, khoảng cách ngang và chênh lệch độ cao theo mét. Hai mốc nằm trên bề mặt mô hình dưới con trỏ, bỏ qua nhân vật. Chọn **Đo lại** để xóa hai mốc hoặc **Hủy đo** (Esc hoặc M) để cất thước và tiếp tục đi bộ. Phép đo không làm thay đổi bản nhà.
- Nhấn **C** để ngồi thấp, **Z** để nằm sấp, nhấn lại cùng phím để đứng. Vẫn có thể di chuyển chậm khi ngồi hoặc bò khi nằm. **Space** để nhảy, nhân vật sẽ đứng dậy trước nếu đang ngồi hoặc nằm. Khi thiếu chỗ nằm hoặc vướng trần thấp, khung nhìn sẽ hiện thông báo. Trên màn hình cảm ứng, dùng các nút tương ứng trong khung 3D.
- Dùng **Nội thất** (F), **Nhà bếp** (K), **Cầu thang** (S) và **Sân vườn** (G). Chọn một món, nhóm hoặc cầu thang rồi mở **Căn theo góc phòng** để đặt theo khoảng cách đến hai mép. Dùng **Xem riêng 3D** để quan sát mà không bị tường che.
- Dùng **Khung phòng** để đặt hai góc đối diện, hoặc **Vẽ tường** để nối từng đoạn. Kích thước nhập cho tường được đo theo đường tim. Phòng do trình chỉnh sửa tạo được tính đến mặt trong tường.
- Dùng **Chọn** để kéo tường, kéo đầu mút hoặc nhập chiều dài trong bảng thuộc tính. Chọn bước bắt điểm 1, 5 hoặc 10 cm. Giữ Shift để gióng góc khi vẽ.
- Giữ Shift và bấm từng món nội thất hoặc dùng **Chọn nhiều**, rồi **Chọn xong**. Kéo để dịch cả nhóm hoặc dùng phím mũi tên trong vùng vẽ.
- Dùng **Sao chép**, chọn tầng đích rồi bấm **Dán**. Ctrl+C, Ctrl+X và Ctrl+V dùng bộ nhớ tạm riêng của trình chỉnh sửa. Khi dán sang tầng khác lần đầu, đồ vật giữ nguyên tọa độ.
- Dùng Ctrl+Z để hoàn tác và Ctrl+Shift+Z để làm lại. Lịch sử có tối đa 100 bước trong phiên. Xem **Phím tắt và thao tác** bên dưới mặt bằng để biết thêm.
- Trên màn hình cảm ứng, dùng **Chọn** và kéo vùng trống để dịch mặt bằng. Dùng hai ngón hoặc nút thu phóng để đổi tỷ lệ.

## Kiểm tra thiết kế và đi bộ

- **Dự án → Kiểm tra thiết kế** rà vùng chồng cao độ của tầng, cửa dẫn vào vùng tường kín và đồ vật trong khoảng 40 cm hai bên phần thông thủy của cửa. Bấm **Xem trên 2D** để chọn vị trí được báo. Đây là gợi ý rà soát hình học. Kết quả chưa đánh giá toàn bộ đường đi giữa các phòng.
- Dùng **Vừa nhà** để bỏ phần đường và sân khỏi khung nhìn, **Vừa khu đất** để xem lại toàn cảnh. Chọn phòng để hiện nút **Vừa phòng**.
- Trong **Đi bộ → Đến phòng**, chọn chiếu nghỉ của thang chữ L hoặc U, hoặc cửa bếp khi có thiết bị nấu và vị trí trống. **Vị trí trước** quay lại góc nhìn đã lưu trước lần chuyển điểm gần nhất.
- Trong **Thước đo**, bật **Bắt cạnh** để ưu tiên góc hoặc cạnh gần điểm chạm trên mô hình, trong khoảng 6 pixel và tối đa 5 cm. Tắt tùy chọn để lấy đúng điểm trên bề mặt. Kết quả là số đo mô hình.

## Khối lượng và bản vẽ

- Tại **Vật liệu**, nhập đơn giá theo dòng. Hai tab cùng trình duyệt cập nhật từng dòng riêng. Nếu cùng sửa một dòng, lần lưu cuối có hiệu lực. Dòng cửa đi chỉ ghi kích thước dành cho khung, các kiểu cánh có đơn giá riêng. Lối thông không tính tiền cửa.
- Chọn tường trong 2D để đặt số mặt sơn, chọn phòng để điều chỉnh sơn trần. Mặc định mái tre không tính sơn. Diện tích mái đã nằm trong trần. Sân và đường tính riêng theo độ dốc. Bật **Tính giá đồ vật và cây** để nhập thêm giá cho các chi tiết nội thất và sân vườn.
- **Bản vẽ** tự lập bộ hồ sơ gồm mặt bằng từng tầng (bật/tắt **Nội thất**, **Trục định vị**, gắn mã cửa `D1`/`W1`, cos sàn và số bậc cầu thang), 4 mặt đứng, 2 mặt cắt (**A–A** và **B–B**, cho phép chọn lại đường cắt và đảo hướng nhìn, có mốc **Đỉnh mái** và dây kích thước) cùng tờ **Thống kê cửa & diện tích (`TK-1`)**. **PDF tờ này** chỉ yêu cầu tờ đang xem vừa khổ; **Xuất PDF** tạo cả bộ (**Nhẹ** / **Bản in**). Tỷ lệ tự chọn từ 1:100 đến 1:200 để cả bộ vừa khổ giấy; nếu tự chọn tỷ lệ lớn hơn, các tờ vượt khổ được báo tên và bỏ qua. Bảng thống kê dài tự sang tờ `TK-2`, `TK-3`. Dùng **Xuất SVG** khi cần phóng to nét vector trên trình duyệt, hoặc **Xuất DXF** (chuẩn AutoCAD R12, đơn vị mm) để mở bằng phần mềm CAD.
- HomeWalk hỗ trợ **PWA / ngoại tuyến**: có thể cài lên màn hình chính trên trình duyệt hỗ trợ; sau lần tải đầu, toàn bộ ứng dụng dùng được khi mất mạng qua Service Worker (`public/sw.js`). Mỗi bản build có bộ đệm riêng do `vite.config.ts` ghi danh sách tệp.

## Lưu và khôi phục

HomeWalk tự lưu bản đang sửa vào localStorage. Trong **Dự án**, đặt tên và bấm **Lưu bản mới** để giữ riêng từng phương án trong IndexedDB. Mỗi bản lưu riêng là một ảnh chụp dữ liệu tại thời điểm lưu. Việc sửa tiếp chỉ cập nhật bản đang làm.

Trước khi thay thiết kế bằng nhà mới, nhà mẫu, tệp JSON hay bản đã lưu, ứng dụng giữ tối đa 10 bản khôi phục gần nhất, bỏ qua nhà mặc định trống và bản trùng. Khi một tab khác đã thay đổi bản tự lưu, chọn **Tải bản mới** hoặc **Ghi đè** trên thanh cảnh báo. Bản không được chọn vẫn nằm trong danh sách khôi phục ở **Dự án**.

Dữ liệu chỉ có trong hồ sơ trình duyệt và địa chỉ đã dùng, bao gồm cổng truy cập. Xóa dữ liệu trang hoặc đóng phiên riêng tư có thể làm mất các bản lưu. **Xuất JSON** để giữ bản sao độc lập hoặc chuyển máy. Ảnh nền dùng để đồ lại mặt bằng chỉ có trong phiên làm việc. Đọc [định dạng phiên bản 1](docs/SCHEMA.md) và [cách nhập tệp cũ](docs/house-json.md).

## Kiểm tra và đóng gói

```sh
npm run build
npm test
npm run lint
npm run format:check
```

Sau khi build, chạy `python scripts/smoke.py` để kiểm tra thêm trên Chrome với Playwright cho Python. Bài thử dùng hồ sơ tạm riêng và máy chủ nội bộ, kiểm tra hai tab, lưu bị chặn, nhập tệp lớn, PDF, DXF, chia đôi màn hình, đo 3D và mất ngữ cảnh WebGL ở giao diện cảm ứng. GitHub Actions tự động chạy cả kiểm tra tĩnh (`format:check`, `lint`, `test`, `build`) lẫn `smoke.py` trên mỗi lần push hoặc Pull Request vào `main`.

Bản biên dịch trong `dist/` có thể chạy trên máy chủ tĩnh. Dùng `npm run format` để định dạng mã. Xem [hướng dẫn đóng góp](AGENTS.md).
