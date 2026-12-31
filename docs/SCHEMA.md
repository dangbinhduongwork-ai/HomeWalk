# Định dạng `house.json` phiên bản 1

`house.json` lưu mô hình ngôi nhà dùng chung cho trình chỉnh sửa, chế độ tham quan 3D, bản vẽ 2D và bảng khối lượng. Mọi tọa độ và kích thước dài đều tính bằng mét, diện tích tính bằng mét vuông và góc tính bằng độ.

`[x, y]` là tọa độ trên mặt bằng. Các tầng dùng chung hệ tọa độ mặt bằng, còn cao độ mặt sàn mỗi tầng được xác định bởi `elevation`. Góc `northAngleDeg` tính từ trục `+x` về phía `+y`. Với cầu thang và nội thất, khi `rotationDeg` bằng `0`, chiều rộng theo trục `+x` và chiều dài hoặc chiều sâu theo trục `+y`. Góc dương xoay từ `+x` về phía `+y`.

## Cấu trúc tệp

| Trường               | Kiểu              | Ý nghĩa                                      |
| -------------------- | ----------------- | -------------------------------------------- |
| `version`            | `1`               | Phiên bản định dạng.                         |
| `meta.name`          | Chuỗi             | Tên ngôi nhà.                                |
| `meta.northAngleDeg` | Số                | Góc chỉ hướng bắc trên mặt bằng.             |
| `meta.groundColor?`  | `#RRGGBB`         | Màu nền sân trong mô hình 3D và mặt bằng 2D. |
| `meta.landscape?`    | `Landscape`       | Nền sân, cây tự động và hướng nắng trong 3D. |
| `levels`             | `Level[]`         | Các tầng.                                    |
| `walls`              | `Wall[]`          | Các đoạn tường.                              |
| `openings`           | `Opening[]`       | Các ô cửa đi và cửa sổ.                      |
| `rooms`              | `Room[]`          | Các vùng phòng.                              |
| `stairs`             | `Stair[]`         | Cầu thang nối các tầng.                      |
| `furniture`          | `FurnitureItem[]` | Các vật dụng nội thất.                       |
| `site?`              | `SiteStrip[]`     | Mặt đường, nền sân và đường dốc.             |

Các mảng có thể để rỗng. Trường có dấu `?` có thể bỏ qua, kể cả mảng `site` ở các tệp cũ. Chuỗi phải chứa ít nhất một ký tự khác khoảng trắng. Số phải hữu hạn. Trình kiểm tra báo lỗi khi có trường ngoài cấu trúc đã khai báo.

## Trường của từng đối tượng

### `Landscape` · Sân vườn

Khi có `meta.landscape`, cần đủ bốn giá trị `lawn`, `trees`, `sunAzimuth` và `sunElevation`. Ba trường có dấu hỏi là tùy chọn.

| Trường         | Kiểu            | Ý nghĩa                                                |
| -------------- | --------------- | ------------------------------------------------------ |
| `lawn`         | Boolean         | Bật thảm cỏ. Khi tắt, dùng màu nền sân.                |
| `trees`        | Số nguyên 0–36  | Số cây nhỏ tự động gần nhà.                            |
| `sunAzimuth`   | Số 0–360        | Góc từ hướng Bắc theo chiều dương của mặt bằng.        |
| `sunElevation` | Số 1–90         | Góc cao của mặt trời so với đường chân trời.           |
| `groveTrees?`  | Số nguyên 0–160 | Số cây lớn trong vườn, mặc định 0.                     |
| `gardenPath?`  | Boolean         | Hiện lối dạo, bụi cây và đá khi bật cỏ, mặc định tắt.  |
| `extendRoad?`  | Boolean         | Nối đường vào nhà tới rìa vườn trong 3D, mặc định tắt. |

Cảnh 3D giới hạn các cây tự động trong bán kính 50 m tính từ tâm mặt bằng tầng đón khách, hoặc tâm nhà nếu không có cầu thang từ đường. Phần đường nối giữ cao độ và bề rộng của đường gốc. Cây và phần đường nối được dựng lại từ mặt bằng, không ghi vào khối lượng xây dựng. Đặt cả hai số lượng cây về 0 để bỏ cây tự động.

Các tệp cũ mặc định có 12 cây, góc phương vị 145° và góc cao 36°. Thảm cỏ bật mặc định, trừ khi tệp đã có `meta.groundColor`. Cây và đá đặt thủ công được lưu trong `furniture`.

### `SiteStrip` · Đường và nền

Mỗi đoạn là một hình chữ nhật trên mặt bằng. Trường `name` tùy chọn (tối đa 80 ký tự) đặt tên riêng cho từng bề mặt như sân chân thang hoặc sảnh vào. Hai điểm `start` và `end` là trung điểm của hai cạnh đầu và cuối. Đoạn có thể chạm mép phòng nhưng không được chồng lên diện tích phòng cùng tầng.

| Trường                     | Ý nghĩa                                                                                                                                                                       |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`, `levelId`            | Mã đoạn và mã tầng dùng làm mốc cao độ.                                                                                                                                       |
| `kind`                     | `road` (mặt đường), `yard` (nền sân) hoặc `ramp` (đường dốc).                                                                                                                 |
| `start`, `end`             | Hai tọa độ `[x, y]` khác nhau trên đường tim.                                                                                                                                 |
| `width`                    | Bề rộng đo vuông góc với đường tim, lớn hơn 0.                                                                                                                                |
| `startHeight`, `endHeight` | Cao độ hai đầu so với sàn tầng đã chọn. Giá trị âm nằm dưới sàn.                                                                                                              |
| `finish`                   | `asphalt`, `concrete`, `tile`, `stone` hoặc `grass`.                                                                                                                          |
| `markings?`                | Bật vạch kẻ đường khi bằng `true`.                                                                                                                                            |
| `frontage?`                | Cạnh mặt tiền của bộ đường, sân và dốc liên kết, nhận `top`, `right`, `bottom` hoặc `left`. Mỗi tầng có tối đa một đoạn liên kết mỗi loại. Bỏ trường này để sửa đoạn độc lập. |

Cao độ thay đổi tuyến tính dọc tim đoạn. Mặt cắt cộng thêm `elevation` của tầng để ghi cao độ so với mốc chung của nhà. Ví dụ, khi sàn ở 0 m, đoạn dài 4 m trên mặt bằng đi từ sân `0` đến đường `0.6` có độ dốc 15% và đầu đường ở +600 mm.

### `Level` · Tầng

| Trường           | Kiểu        | Ý nghĩa                                               |
| ---------------- | ----------- | ----------------------------------------------------- |
| `id`             | Chuỗi       | Mã tầng.                                              |
| `name`           | Chuỗi       | Tên hiển thị.                                         |
| `elevation`      | Số          | Cao độ mặt sàn so với mốc `0` của ngôi nhà.           |
| `height`         | Số dương    | Chiều cao thông thủy và chiều cao mặc định của tường. |
| `floorThickness` | Số không âm | Độ dày kết cấu sàn tính xuống từ mặt sàn.             |

### `Wall` · Tường

| Trường         | Kiểu        | Ý nghĩa                                                                             |
| -------------- | ----------- | ----------------------------------------------------------------------------------- |
| `id`           | Chuỗi       | Mã tường.                                                                           |
| `levelId`      | Chuỗi       | Mã tầng chứa tường.                                                                 |
| `start`, `end` | `[x, y]`    | Hai đầu đường tim tường. Chiều từ `start` đến `end` xác định hướng đo vị trí ô cửa. |
| `thickness`    | Số dương    | Bề dày tường, tính đối xứng qua tim tường.                                          |
| `height?`      | Số dương    | Chiều cao riêng của tường tính từ mặt sàn. Khi bỏ qua, dùng `height` của tầng.      |
| `paintSides?`  | 0, 1 hoặc 2 | Số mặt tính sơn của tường. Mặc định là 2. Bỏ qua với lan can kính.                  |
| `material`     | Chuỗi       | Mã vật liệu tường. Dùng `glass-railing` cho lan can kính theo biên sàn.             |
| `color?`       | `#RRGGBB`   | Màu hoàn thiện tùy chỉnh cho tường.                                                 |

### `Opening` · Ô cửa

| Trường       | Kiểu                          | Ý nghĩa                                                                                                                                                                      |
| ------------ | ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`         | Chuỗi                         | Mã ô cửa.                                                                                                                                                                    |
| `wallId`     | Chuỗi                         | Mã tường chứa ô cửa.                                                                                                                                                         |
| `type`       | `door` hoặc `window`          | Cửa đi hoặc cửa sổ.                                                                                                                                                          |
| `offset`     | Số không âm                   | Khoảng cách dọc tim tường từ `start` đến **tâm** ô cửa.                                                                                                                      |
| `width`      | Số dương                      | Chiều rộng dọc tường.                                                                                                                                                        |
| `height`     | Số dương                      | Chiều cao ô cửa.                                                                                                                                                             |
| `sillHeight` | Số không âm                   | Độ cao từ mặt sàn đến mép dưới của ô cửa.                                                                                                                                    |
| `doorSwing?` | `inward`, `outward`           | Cửa đi một cánh mở 90° vào trong hoặc ra ngoài. Bỏ trống để chỉ có khung cửa trong mặt bằng, 3D, bản vẽ và bảng thống kê.                                                    |
| `doorStyle?` | `solid`, `passage`, `sliding` | `solid` là cánh gỗ kín, cần `doorSwing`. `passage` là lối thông và `sliding` là cửa kính lùa, đều bỏ trống `doorSwing`. Cửa có hướng mở và bỏ trống kiểu dùng cánh lắp kính. |

Cửa lùa cần một đoạn tường trống cửa đi dài ít nhất bằng chiều rộng ô cửa, ưu tiên phía đầu tường. Trong chế độ đi bộ, cánh tự trượt khi người xem đến gần. Vị trí tức thời của cánh chỉ dùng khi hiển thị 3D.

### `Room` · Phòng

| Trường             | Kiểu         | Ý nghĩa                                                                                                                                                  |
| ------------------ | ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`               | Chuỗi        | Mã phòng.                                                                                                                                                |
| `levelId`          | Chuỗi        | Mã tầng chứa phòng.                                                                                                                                      |
| `name`             | Chuỗi        | Tên hiển thị.                                                                                                                                            |
| `polygon`          | `[x, y][]`   | Các đỉnh liên tiếp theo chu vi phòng, cùng chiều hoặc ngược chiều kim đồng hồ. Lặp lại đỉnh đầu ở cuối mảng để khép kín.                                 |
| `holes?`           | `[x, y][][]` | Các phần rỗng nằm trong phòng, ví dụ lõi thang hoặc phòng nhỏ ở giữa. Mỗi đường bao khép kín như `polygon`. Diện tích, sàn và trần đều trừ các phần này. |
| `floorMaterial`    | Chuỗi        | Mã vật liệu hoàn thiện sàn.                                                                                                                              |
| `floorColor?`      | `#RRGGBB`    | Màu hoàn thiện tùy chỉnh cho nền sàn.                                                                                                                    |
| `paintCeiling?`    | Boolean      | Bật hoặc bỏ sơn trần trong dự toán. Nếu không khai báo, mái tre bỏ qua sơn, các trần khác tính sơn.                                                      |
| `ceilingMaterial?` | Chuỗi        | Mã vật liệu hoàn thiện trần.                                                                                                                             |
| `ceilingColor?`    | `#RRGGBB`    | Màu hoàn thiện tùy chỉnh cho trần.                                                                                                                       |

Với phòng hình chữ nhật song song trục và không có lỗ trần, `ceilingMaterial` nhận `mai-bang` để dựng mái bằng hoặc `mai-tre` để dựng mái dốc có nan tre và tấm lấy sáng. Cột đỡ là các vật thể riêng trong `furniture`.

Ví dụ, `[[0, 0], [4, 0], [4, 3], [0, 3], [0, 0]]` là phòng hình chữ nhật rộng 4 m, sâu 3 m, diện tích 12 m².

### `Stair` · Cầu thang

| Trường            | Kiểu                                       | Ý nghĩa                                                                                                                                               |
| ----------------- | ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`              | Chuỗi                                      | Mã cầu thang.                                                                                                                                         |
| `levelId`         | Chuỗi                                      | Mã tầng xuất phát.                                                                                                                                    |
| `toLevelId`       | Chuỗi                                      | Mã tầng đích.                                                                                                                                         |
| `startHeight?`    | Số không âm                                | Cao độ chân thang so với sàn tầng đi, mặc định 0 m. Nếu nâng chân thang thì chân phải thấp hơn sàn tầng đích.                                         |
| `position`        | `[x, y]`                                   | Tâm hình chiếu cầu thang trên mặt bằng.                                                                                                               |
| `rotationDeg`     | Số                                         | Góc xoay trên mặt bằng.                                                                                                                               |
| `width`, `length` | Số dương                                   | Chiều rộng và chiều dài hình chiếu.                                                                                                                   |
| `style?`          | `straight`, `l-shape`, `u-shape`, `spiral` | Kiểu dáng cầu thang (mặc định là `straight`).                                                                                                         |
| `color?`          | `#RRGGBB`                                  | Màu hoàn thiện tùy chỉnh cho cầu thang.                                                                                                               |
| `steps?`          | Số nguyên 5–64                             | Tổng số bậc, gồm cả chiếu nghỉ. Bỏ trống để tính theo chênh cao.                                                                                      |
| `flightSteps?`    | Số nguyên                                  | Bậc trước chiếu nghỉ của thang L hoặc U. Cần có `steps` và giá trị từ 2 đến `steps - 3`.                                                              |
| `landing?`        | Số dương                                   | Cạnh chiếu nghỉ L nhỏ hơn cả hai kích thước ô thang. Chiều sâu chiếu nghỉ U nhỏ hơn chiều dài ô.                                                      |
| `gap?`            | Số không âm                                | Khe giữa hai vế thang U, nhỏ hơn bề rộng ô.                                                                                                           |
| `mirrored?`       | Boolean                                    | Đối với thang L và U, nhìn từ tầng đi về tầng đến, mặc định rẽ trái. Đặt `true` để rẽ phải.                                                           |
| `sweep?`          | Số 90–350                                  | Góc xoắn thang xoắn ốc, mặc định 297°.                                                                                                                |
| `finish?`         | `concrete`, `wood`, `stone`, `tile`        | Vật liệu bậc.                                                                                                                                         |
| `treadThickness?` | Số dương                                   | Độ dày từng bậc và chiếu nghỉ, tính từ mặt bậc xuống để chừa gầm. Bỏ trống cho bậc đặc, riêng thang xoắn dùng độ dày tự động.                         |
| `railing?`        | `metal`, `wood`, `traditional`, `glass`    | Kim loại, gỗ trơn, gỗ tiện truyền thống hoặc kính. Bỏ trống để ẩn lan can.                                                                            |
| `railColor?`      | `#RRGGBB`                                  | Màu gỗ tiện. Mặc định là màu cánh gián `#914724`.                                                                                                     |
| `railHeight?`     | Số dương                                   | Chiều cao tay vịn, mặc định 0,9 m.                                                                                                                    |
| `railSide?`       | `left`, `right`, `both`, `auto`            | Thang thẳng chọn bên trái hoặc phải. Với thang thẳng, L và U, `auto` bỏ đoạn lan can ngoài nếu cả hai tầng có tường chạy suốt cạnh, cách tối đa 8 cm. |

### `FurnitureItem` · Nội thất

| Trường          | Kiểu                       | Ý nghĩa                                                                                                                                               |
| --------------- | -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`            | Chuỗi                      | Mã vật dụng.                                                                                                                                          |
| `levelId`       | Chuỗi                      | Mã tầng chứa vật dụng.                                                                                                                                |
| `kind`          | Chuỗi                      | Mã loại vật dụng, ví dụ `bed`, `sofa`, `dining-table`, `wardrobe`, `desk`, `kitchen-counter`, `toilet`, `tv-stand`, hoặc `person` (người mẫu 1,65 m). |
| `position`      | `[x, y]`                   | Tâm hình chiếu vật dụng trên mặt bằng.                                                                                                                |
| `rotationDeg`   | Số                         | Góc xoay trên mặt bằng.                                                                                                                               |
| `size`          | `[w, d, h]`                | Chiều rộng, chiều sâu và chiều cao. Cả ba giá trị đều dương.                                                                                          |
| `color?`        | `#RRGGBB`                  | Màu tùy chỉnh cho vật dụng (hoặc màu áo với `person`).                                                                                                |
| `name?`         | Chuỗi                      | Tên riêng, tối đa 80 ký tự.                                                                                                                           |
| `groupId?`      | Chuỗi                      | Các món có cùng mã trên cùng tầng tạo thành một bộ.                                                                                                   |
| `elevation?`    | Số không âm                | Khoảng cách từ sàn tầng đến đáy đồ vật, mặc định 0.                                                                                                   |
| `finish?`       | Chuỗi                      | `wood`, `stone`, `paint`, `metal`, `fabric`, `glass`, `concrete` hoặc `ceramic`.                                                                      |
| `sections?`     | Số nguyên 1–12             | Số cánh, ngăn, ô kệ, đệm ghế hoặc cặp ghế tùy loại.                                                                                                   |
| `front?`        | `doors`, `drawers`, `open` | Tủ cánh mở, ngăn kéo hoặc kệ mở.                                                                                                                      |
| `handles?`      | `bar`, `knob`, `none`      | Tay nắm thanh dài, núm hoặc ẩn.                                                                                                                       |
| `topFinish?`    | Chuỗi                      | Mặt bếp dùng `wood`, `stone`, `concrete` hoặc `metal`.                                                                                                |
| `topThickness?` | Số dương                   | Độ dày mặt bếp, nhỏ hơn `size[2]`.                                                                                                                    |

Lan can kính rời dùng `kind` là `glass-railing`. Với đoạn rời hoặc biên sàn bằng kính, `color` là màu tay vịn và chân kẹp. Bảng khối lượng tính diện tích bao của lan can ngang theo chiều dài nhân chiều cao, trừ ô mở nếu có. Lan can dốc thuộc bộ cầu thang.

Đoạn lan can gỗ tiện đặt rời ở sảnh và miệng ô thang có mã `wood-railing`. Kích thước lần lượt là chiều dài, độ dày và chiều cao toàn bộ tính cả búp sen.

Các mẫu ghép gồm `block`, `round-block`, `cylinder` và `shelf`. Bếp chữ I, L và U lưu thành từng mô-đun dùng chung `groupId`, gồm `base-cabinet`, `wall-cabinet`, `kitchen-counter`, `cooktop`, `hood` và `fridge`. Có thể đặt thêm `island`. Sân vườn có `tree`, `shrub`, `planter` và `paver`. Thao tác [căn theo góc phòng](design.md) cập nhật `position` và `rotationDeg` của từng món hoặc cầu thang.

## Quy tắc kiểm tra hình học

- Mỗi `id` là duy nhất trong mảng chứa nó. `levelId` và `toLevelId` phải trỏ đến một tầng có thật, còn `wallId` phải trỏ đến một tường có thật.
- Chiều dài tim tường, tính bằng khoảng cách Euclid giữa `start` và `end`, phải hữu hạn và lớn hơn `10⁻⁹` m.
- Ô cửa nằm trong giới hạn ngang của tường. Mép gần là `offset - width / 2` và mép xa là `offset + width / 2`. Giới hạn đứng được tính bằng `sillHeight + height` so với chiều cao riêng của tường hoặc chiều cao tầng.
- Đa giác phòng có ít nhất ba đỉnh và một điểm cuối lặp lại đỉnh đầu. Đỉnh cuối và đầu được coi là trùng nhau nếu cách nhau tối đa `10⁻⁹` m. Diện tích phải hữu hạn và lớn hơn `0`.
- Kiểm tra mép ô cửa cho phép sai số tối đa `10⁻⁹` m để xử lý phép tính dấu phẩy động tại biên.
- Hai tường cùng tầng có thể giao nhau tại điểm hoặc dùng chung đầu mút. Các đoạn thẳng hàng chồng chiều dài bị từ chối. Công cụ vẽ tự bỏ phần trùng của tường mới để giữ mã và vị trí ô cửa trên tường cũ.
- Hai ô cửa trên cùng tường được phép chạm mép. Các ô chồng nhau cả chiều ngang và chiều đứng bị từ chối.
- Đa giác phòng phải đơn, không tự cắt và không chồng diện tích phòng khác cùng tầng. Hai phòng có thể chạm cạnh. Cầu thang phải nối hai tầng có cao độ khác nhau.

## Diện tích và cao độ

Khi tạo phòng từ tường, trình chỉnh sửa dịch đường bao từ tim vào mặt trong theo nửa độ dày của từng đoạn. Khi chia phòng, phần có diện tích giao lớn nhất giữ mã và tên cũ. Các phần còn lại kế thừa vật liệu và màu. Nhóm tường khép kín nằm trong một phòng tạo thành `holes` của phòng bao ngoài. Khi nhập tệp, `polygon` là đường bao dùng để đo diện tích, vì vậy nên dùng kích thước thông thủy.

`roomArea` cho diện tích hình học của đường bao. `roomMeasurements` trong `src/schema/surfaces.ts` tính riêng diện tích sàn và trần sau khi trừ hợp các ô cầu thang. Ô thang cắt các mặt cao hơn mặt sàn thấp và không vượt mặt sàn cao của hai tầng. Cầu thang đi lên từ tầng 1 cắt trần tầng 1 và sàn tầng 2. Phần giao giữa nhiều ô chỉ bị trừ một lần.

Khi thêm tầng, cao độ mặt sàn mới bằng cao độ tầng trên cùng cộng chiều cao thông thủy của tầng đó và độ dày sàn mới. Khi bật tự điều chỉnh cao độ và đổi độ dày sàn ở tầng trên, trình chỉnh sửa giữ cao độ đáy sàn nếu người dùng không sửa cao độ mặt sàn.

## Sử dụng trong TypeScript

`parseHouseFile(value)` nhận `unknown`, trả về `HouseFile` nếu hợp lệ và ném `ZodError` nếu dữ liệu sai. Dùng `houseFileSchema.safeParse(value)` để đọc danh sách lỗi cùng đường dẫn đến trường dữ liệu mà không cần bắt ngoại lệ. Cả hai được xuất từ `src/schema/house-file.ts`.

Các hàm thuần trong `src/schema/geometry.ts` gồm `wallLength(wall)` để tính chiều dài tim tường, `roomArea(room)` để tính diện tích đa giác và `pointOnWall(wall, offset)` để tìm tọa độ dọc tường. `pointOnWall` giới hạn vị trí trong đoạn tường và trả về `start` khi chiều dài bằng `0`.

[Mẫu nhà ống 5 × 20 m](../public/samples/nha-ong-5x20.json) có hai tầng, phòng khách, bếp, ba phòng ngủ, hai phòng tắm và cầu thang nối tầng. Kích thước 5 × 20 m được đo đến mặt ngoài tường bao.
