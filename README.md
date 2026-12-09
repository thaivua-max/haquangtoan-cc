# haquangtoan.cc

Trang web tải ảnh lên và quản lý thư viện ảnh cá nhân (chạy bằng Python chuẩn, không cần cài thư viện ngoài).

## 1. Chạy trên máy cá nhân

```powershell
cd C:\Users\admin\.gemini\antigravity\scratch\haquangtoan-cc
python server.py
```

Mở trình duyệt và truy cập: `http://localhost:8080`

## 2. Đưa lên Internet công khai (24/7)

### Phương án A: Deploy lên Cloud (Railway / Render / Fly.io) bằng `Dockerfile`
1. Đưa thư mục dự án lên GitHub (hoặc deploy trực tiếp qua CLI của nền tảng).
2. Nền tảng sẽ tự nhận diện `Dockerfile` có sẵn.
3. Gắn **Persistent Volume** vào đường dẫn `/app/storage` (biến môi trường `DATA_ROOT=/app/storage` đã được đặt sẵn trong `Dockerfile` để không bị mất ảnh khi khởi động lại).
4. Trong mục **Custom Domain** của dịch vụ, thêm tên miền `haquangtoan.cc`, sau đó trỏ bản ghi DNS (`CNAME` hoặc `A`) tại nơi bạn mua tên miền `haquangtoan.cc` theo hướng dẫn của nền tảng.

### Phương án B: Chạy trên VPS riêng (Ubuntu + Docker + Caddy HTTPS)
1. Copy thư mục dự án lên VPS và chạy container:
   ```bash
   docker build -t haquangtoan-cc .
   docker run -d --name haquangtoan \
     -p 127.0.0.1:8080:8080 \
     -v /var/lib/haquangtoan:/app/storage \
     --restart unless-stopped \
     haquangtoan-cc
   ```
2. Trỏ bản ghi DNS `A` của `haquangtoan.cc` (và `www.haquangtoan.cc`) về **IP công khai** của VPS.
3. Cài **Caddy** làm reverse proxy để tự động có HTTPS (`https://haquangtoan.cc`) với `/etc/caddy/Caddyfile`:
   ```caddy
   haquangtoan.cc {
       reverse_proxy 127.0.0.1:8080
   }
   ```
   Sau đó chạy `sudo systemctl reload caddy`.
