# DAT ROBO PWA

Gói PWA tạo từ file DAT ROBO gốc của bạn. Giao diện và mã ứng dụng hiện tại được giữ nguyên; chỉ thêm manifest, service worker, biểu tượng và metadata cài đặt.

## Đưa lên mạng để cài
1. Giải nén thư mục này.
2. Đưa toàn bộ nội dung thư mục `DAT-ROBO-PWA` lên một hosting tĩnh có HTTPS (ví dụ GitHub Pages hoặc Netlify). Không chỉ tải riêng `index.html`.
3. Mở URL HTTPS bằng Chrome trên Android hoặc Safari trên iPhone/iPad.
4. Android: menu Chrome ⋮ → Install app / Add to Home screen. iPhone/iPad: nút Share → Add to Home Screen.
5. Mở ứng dụng ít nhất một lần khi có Internet để tải thư viện Blockly từ CDN; sau đó service worker có thể giữ lại các tài nguyên đã tải để dùng offline.

## Lưu ý quan trọng về BLE/USB
- PWA có thể cài trên Android và iOS, nhưng quyền kết nối phần cứng không giống nhau.
- Web Bluetooth hoạt động trên Chrome Android (HTTPS); Safari iOS không hỗ trợ Web Bluetooth. Vì vậy BLE hiện tại không thể chạy trên iPhone chỉ bằng PWA.
- Web Serial trên iOS không được hỗ trợ. Trên Android, khả năng Web Serial phụ thuộc phiên bản Chrome và loại cổng/thiết bị; USB OTG cần kiểm tra thực tế trên điện thoại.
- Vì vậy gói này chưa thể bảo đảm cả BLE và USB OTG trên cả hai hệ điều hành. Muốn đủ cả hai trên iPhone lẫn Android cần app native/bridge riêng (hoặc thay đổi phần kết nối), không còn là PWA thuần.
- File HTML hiện tại dùng Blockly từ jsDelivr CDN; lần mở đầu cần Internet. Service worker cache các file CDN khi trình duyệt tải được chúng.

## Không thay đổi
Không chỉnh giao thức UART/NUS, code Blockly/Python, bố cục làm việc hoặc cách lưu dự án trong ứng dụng.


Ban nay khong can tao folder icons. Ba file PNG nam ngay cung cap voi index.html. Upload tat ca cac file vao root repository GitHub.
