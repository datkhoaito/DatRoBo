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
