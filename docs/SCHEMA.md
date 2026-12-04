# Định dạng `house.json` phiên bản 1

`house.json` lưu mô hình ngôi nhà dùng chung cho trình chỉnh sửa, chế độ tham quan 3D và bản vẽ 2D. Mọi tọa độ và kích thước dài đều tính bằng mét, diện tích tính bằng mét vuông và góc tính bằng độ.

`[x, y]` là tọa độ trên mặt bằng. Các tầng dùng chung hệ tọa độ mặt bằng, còn cao độ mặt sàn mỗi tầng được xác định bởi `elevation`. Góc `northAngleDeg` tính từ trục `+x` về phía `+y`. Với cầu thang và nội thất, khi `rotationDeg` bằng `0`, chiều rộng theo trục `+x` và chiều dài hoặc chiều sâu theo trục `+y`. Góc dương xoay từ `+x` về phía `+y`.

## Cấu trúc tệp

| Trường               | Kiểu              | Ý nghĩa                          |
| -------------------- | ----------------- | -------------------------------- |
| `version`            | `1`               | Phiên bản định dạng.             |
| `meta.name`          | Chuỗi             | Tên ngôi nhà.                    |
| `meta.northAngleDeg` | Số                | Góc chỉ hướng bắc trên mặt bằng. |
| `levels`             | `Level[]`         | Các tầng.                        |
| `walls`              | `Wall[]`          | Các đoạn tường.                  |
| `openings`           | `Opening[]`       | Các ô cửa đi và cửa sổ.          |
| `rooms`              | `Room[]`          | Các vùng phòng.                  |
| `stairs`             | `Stair[]`         | Cầu thang nối các tầng.          |
| `furniture`          | `FurnitureItem[]` | Các vật dụng nội thất.           |

Tất cả các mảng đều bắt buộc và có thể để rỗng. Trường có dấu `?` có thể bỏ qua. Chuỗi phải chứa ít nhất một ký tự khác khoảng trắng. Số phải hữu hạn. Trình kiểm tra báo lỗi khi có trường ngoài cấu trúc đã khai báo.

## Trường của từng đối tượng

### `Level` · Tầng

| Trường           | Kiểu        | Ý nghĩa                                               |
| ---------------- | ----------- | ----------------------------------------------------- |
| `id`             | Chuỗi       | Mã tầng.                                              |
| `name`           | Chuỗi       | Tên hiển thị.                                         |
| `elevation`      | Số          | Cao độ mặt sàn so với mốc `0` của ngôi nhà.           |
| `height`         | Số dương    | Chiều cao thông thủy và chiều cao mặc định của tường. |
| `floorThickness` | Số không âm | Độ dày kết cấu sàn tính xuống từ mặt sàn.             |

### `Wall` · Tường

| Trường         | Kiểu     | Ý nghĩa                                                                             |
| -------------- | -------- | ----------------------------------------------------------------------------------- |
| `id`           | Chuỗi    | Mã tường.                                                                           |
| `levelId`      | Chuỗi    | Mã tầng chứa tường.                                                                 |
| `start`, `end` | `[x, y]` | Hai đầu đường tim tường. Chiều từ `start` đến `end` xác định hướng đo vị trí ô cửa. |
| `thickness`    | Số dương | Bề dày tường, tính đối xứng qua tim tường.                                          |
| `height?`      | Số dương | Chiều cao riêng của tường tính từ mặt sàn. Khi bỏ qua, dùng `height` của tầng.      |
| `material`     | Chuỗi    | Mã vật liệu tường, ví dụ `gach`.                                                    |

### `Opening` · Ô cửa

| Trường       | Kiểu                 | Ý nghĩa                                                 |
| ------------ | -------------------- | ------------------------------------------------------- |
| `id`         | Chuỗi                | Mã ô cửa.                                               |
| `wallId`     | Chuỗi                | Mã tường chứa ô cửa.                                    |
| `type`       | `door` hoặc `window` | Cửa đi hoặc cửa sổ.                                     |
| `offset`     | Số không âm          | Khoảng cách dọc tim tường từ `start` đến **tâm** ô cửa. |
| `width`      | Số dương             | Chiều rộng dọc tường.                                   |
| `height`     | Số dương             | Chiều cao ô cửa.                                        |
| `sillHeight` | Số không âm          | Độ cao từ mặt sàn đến mép dưới của ô cửa.               |

### `Room` · Phòng

| Trường             | Kiểu       | Ý nghĩa                                                                                                                  |
| ------------------ | ---------- | ------------------------------------------------------------------------------------------------------------------------ |
| `id`               | Chuỗi      | Mã phòng.                                                                                                                |
| `levelId`          | Chuỗi      | Mã tầng chứa phòng.                                                                                                      |
| `name`             | Chuỗi      | Tên hiển thị.                                                                                                            |
| `polygon`          | `[x, y][]` | Các đỉnh liên tiếp theo chu vi phòng, cùng chiều hoặc ngược chiều kim đồng hồ. Lặp lại đỉnh đầu ở cuối mảng để khép kín. |
| `floorMaterial`    | Chuỗi      | Mã vật liệu hoàn thiện sàn.                                                                                              |
| `ceilingMaterial?` | Chuỗi      | Mã vật liệu hoàn thiện trần.                                                                                             |

Ví dụ, `[[0, 0], [4, 0], [4, 3], [0, 3], [0, 0]]` là phòng hình chữ nhật rộng 4 m, sâu 3 m, diện tích 12 m².

### `Stair` · Cầu thang

| Trường            | Kiểu     | Ý nghĩa                                 |
| ----------------- | -------- | --------------------------------------- |
| `id`              | Chuỗi    | Mã cầu thang.                           |
| `levelId`         | Chuỗi    | Mã tầng xuất phát.                      |
| `toLevelId`       | Chuỗi    | Mã tầng đích.                           |
| `position`        | `[x, y]` | Tâm hình chiếu cầu thang trên mặt bằng. |
| `rotationDeg`     | Số       | Góc xoay trên mặt bằng.                 |
| `width`, `length` | Số dương | Chiều rộng và chiều dài hình chiếu.     |

### `FurnitureItem` · Nội thất

| Trường        | Kiểu        | Ý nghĩa                                                      |
| ------------- | ----------- | ------------------------------------------------------------ |
| `id`          | Chuỗi       | Mã vật dụng.                                                 |
| `levelId`     | Chuỗi       | Mã tầng chứa vật dụng.                                       |
| `kind`        | Chuỗi       | Mã loại vật dụng, ví dụ `bed` hoặc `sofa`.                   |
| `position`    | `[x, y]`    | Tâm hình chiếu vật dụng trên mặt bằng.                       |
| `rotationDeg` | Số          | Góc xoay trên mặt bằng.                                      |
| `size`        | `[w, d, h]` | Chiều rộng, chiều sâu và chiều cao. Cả ba giá trị đều dương. |

## Quy tắc kiểm tra hình học

- Mỗi `id` là duy nhất trong mảng chứa nó. `levelId` và `toLevelId` phải trỏ đến một tầng có thật, còn `wallId` phải trỏ đến một tường có thật.
- Chiều dài tim tường, tính bằng khoảng cách Euclid giữa `start` và `end`, phải hữu hạn và lớn hơn `10⁻⁹` m.
- Ô cửa nằm trong giới hạn ngang của tường. Mép gần là `offset - width / 2` và mép xa là `offset + width / 2`. Giới hạn đứng được tính bằng `sillHeight + height` so với chiều cao riêng của tường hoặc chiều cao tầng.
- Đa giác phòng có ít nhất ba đỉnh và một điểm cuối lặp lại đỉnh đầu. Đỉnh cuối và đầu được coi là trùng nhau nếu cách nhau tối đa `10⁻⁹` m. Diện tích phải hữu hạn và lớn hơn `0`.
- Kiểm tra mép ô cửa cho phép sai số tối đa `10⁻⁹` m để xử lý phép tính dấu phẩy động tại biên.

## Sử dụng trong TypeScript

`parseHouseFile(value)` nhận `unknown`, trả về `HouseFile` nếu hợp lệ và ném `ZodError` nếu dữ liệu sai. Dùng `houseFileSchema.safeParse(value)` để đọc danh sách lỗi cùng đường dẫn đến trường dữ liệu mà không cần bắt ngoại lệ. Cả hai được xuất từ `src/schema/house-file.ts`.

Các hàm thuần trong `src/schema/geometry.ts` gồm `wallLength(wall)` để tính chiều dài tim tường, `roomArea(room)` để tính diện tích đa giác và `pointOnWall(wall, offset)` để tìm tọa độ dọc tường. `pointOnWall` giới hạn vị trí trong đoạn tường và trả về `start` khi chiều dài bằng `0`.

[Mẫu nhà ống 5 × 20 m](../public/samples/nha-ong-5x20.json) có hai tầng, phòng khách, bếp, ba phòng ngủ, hai phòng tắm và cầu thang nối tầng. Kích thước 5 × 20 m được đo đến mặt ngoài tường bao.
