# Mô phỏng 3D (sim/)

Chạy đúng mã MicroPython mà app sinh ra, trên phần cứng ESP32 giả, hiển thị bằng three.js.

- `core.mjs`   : lõi chạy MicroPython WebAssembly, giải mã thiết bị (OLED SSD1306, LCD HD44780, TM1637, MAX7219,
                 WS2812B, động cơ bước, MPU6050, BH1750, DS3231, DHT, DS18B20, HC-SR04). Dùng được trong Worker và Node.
- `prelude.py` : các module MicroPython giả: `machine` (Pin, ADC, PWM, I2C), `time`, `neopixel`, `dht`, `onewire`,
                 `network`, `umqtt`, `urequests`, `espnow`, `bluetooth` (giả)...
- `worker.mjs` : Web Worker bọc `core.mjs`.
- `../js/sim.js`, `../js/sim3d.js` : giao diện, cảnh 3D (bàn thí nghiệm, sa bàn robot).
- `../vendor/micropython`, `../vendor/three` : MicroPython WASM và three.js r160 (có sẵn để chạy offline).

Chỉnh cảm biến lúc đang chạy cần `SharedArrayBuffer`, tức trang phải được cô lập nguồn gốc (COOP/COEP).
`sw.js` thêm hai tiêu đề này, nên lần mở đầu tiên chưa bật, tải lại trang một lần là có.
Trình duyệt không hỗ trợ thì chạy chế độ dự phòng: chỉnh cảm biến sẽ khởi động lại chương trình.

Thêm thiết bị mới: thêm bộ giải mã vào `core.mjs` (hàm `i2cWrite`, `onPin`...), thêm lớp giả vào `prelude.py` nếu cần
module mới, và thêm một hàm dựng 3D vào `F` trong `sim3d.js`.

## Gửi dữ liệu thử, tốc độ, cảnh báo

- Hộp thư giao diện -> chương trình: `inp[200]` = loại (0 trống, 1 ESP-NOW, 2 MQTT `topic\0nội dung`, 3 Bluetooth, 4 phản hồi HTTP),
  `inp[201]` = độ dài, `inp[202..]` = mã ký tự (tối đa 300). Prelude đọc bằng `hw.inject_pop()` mỗi lần `sleep` (`_poll_inject`).
  Cần `SharedArrayBuffer`; không có thì gửi xong chương trình khởi động lại với gói đó.
- `machine.Timer` chạy thật (kiểm tra mỗi lần `sleep`, độ phân giải theo thời gian chờ).
- Tốc độ `inp[81]`: 100 = 1×; `>= 100000` = "Tối đa" (đồng hồ ảo nhảy qua mỗi lần chờ, mỗi lần chỉ tốn khoảng 1 ms thật).
  Đồng hồ ảo cộng dồn nên đổi tốc độ giữa chừng không làm `ticks_ms` nhảy lùi.
- Chưa mô phỏng: `_thread` (hiện hộp cảnh báo), UART/SPI phần cứng, `asyncio`.
- Cảnh báo (không chặn): ghi ra chân 34-39 (chỉ vào) và dùng chân 6-11 (flash).
- `scanCode` lấy lời gọi `*_init(...)` CUỐI CÙNG trong mã, vì mã thư viện có sẵn lời gọi mặc định nằm trước lời gọi của người dùng.
