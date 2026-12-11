# Sistem Parkir RFID Online — Demo Kuliah

Versi ini memisahkan server website online dari koneksi USB Arduino.

## Arsitektur

Arduino Uno + RC522 --USB Serial--> Laptop (`bridge.js`) --Internet/WebSocket--> Server online (`server.js`) + PostgreSQL <--Internet-- HP/browser.

Laptop harus tetap hidup, tersambung internet, dan terhubung USB ke Arduino selama demo. HP dapat menggunakan jaringan seluler atau Wi-Fi lain.

## 1. Perangkat keras

- Arduino Uno
- RFID RC522 dan kartu
- Servo untuk simulasi palang
- Kabel USB dan laptop

Pin RC522: SDA/SS D10, SCK D13, MOSI D11, MISO D12, RST D9, GND ke GND, VCC ke 3.3V (bukan 5V). Servo signal ke D3. Gunakan catu daya servo yang sesuai dan satukan GND catu daya dengan GND Arduino. Periksa kebutuhan level tegangan RC522; modul RC522 bekerja pada logika 3.3V.

Unggah `arduino/parkir.ino` ke Arduino Uno. Tutup Serial Monitor setelah upload.

## 2. Siapkan database PostgreSQL online

Contoh: buat database PostgreSQL pada penyedia database terkelola seperti Neon atau layanan PostgreSQL lain.
1. Buat project/database PostgreSQL.
2. Salin connection string PostgreSQL (biasanya diawali `postgresql://`).
3. Simpan connection string tersebut. Jangan bagikan ke orang lain.
4. Tabel `users` dan `sessions` akan dibuat otomatis saat server pertama kali dijalankan.

## 3. Upload project ke GitHub

1. Ekstrak ZIP ini.
2. Buat repository baru di akun GitHub.
3. Upload seluruh isi folder project (jangan upload file `.env` atau rahasia).
4. Pastikan `server.js`, `bridge.js`, `package.json`, folder `public`, dan `arduino` terlihat di repository.

## 4. Hosting website dengan Render

1. Masuk ke Render dan pilih **New + → Web Service**.
2. Hubungkan repository GitHub project ini.
3. Isi:
   - Runtime: Node
   - Build Command: `npm install`
   - Start Command: `npm start`
4. Pada bagian Environment, tambahkan:
   - `DATABASE_URL` = connection string PostgreSQL
   - `BRIDGE_TOKEN` = token rahasia panjang yang kamu buat sendiri
   - `MAX_SLOTS` = `4`
5. Buat/deploy Web Service.
6. Tunggu status deploy menjadi Live. Catat URL publik, misalnya `https://nama-project.onrender.com`.

Jangan masukkan `BRIDGE_TOKEN` atau `DATABASE_URL` ke kode yang diunggah ke GitHub. Gunakan Environment Variables di Render.

## 5. Jalankan penghubung Arduino di laptop Windows

Pasang Node.js versi LTS pada laptop, lalu buka PowerShell di folder project hasil ekstrak.

Jalankan satu kali:
```powershell
npm install
```

Atur alamat server dan token yang SAMA dengan nilai `BRIDGE_TOKEN` di Render. Ganti URL dan token contoh di bawah:
```powershell
$env:SERVER_URL="https://nama-project.onrender.com"
$env:BRIDGE_TOKEN="ISI_DENGAN_TOKEN_YANG_SAMA"
$env:SERIAL_PORT="COM3"
npm run bridge
```

Jika Arduino bukan COM3, cek di Arduino IDE → Tools → Port, lalu ganti `COM3` sesuai port yang muncul. Tutup Serial Monitor agar port tidak terkunci.

Biarkan jendela PowerShell bridge tetap berjalan. Saat berhasil, terminal menampilkan koneksi ke server online dan Arduino.

## 6. Buka dari HP

1. Buka URL Render yang tadi dicatat, misalnya `https://nama-project.onrender.com`.
2. HP boleh memakai data seluler atau Wi-Fi lain.
3. Pastikan indikator dashboard menunjukkan penghubung Arduino terhubung.
4. Tempelkan kartu yang belum didaftarkan. UID muncul di dashboard.
5. Masukkan UID dan nama, lalu tekan **Daftarkan kartu**.
6. Tempelkan kartu yang sama untuk masuk; struk digital akan muncul.
7. Tempelkan kartu yang sama lagi untuk keluar.

## 7. Jika ada masalah

- `Token bridge salah`: samakan `BRIDGE_TOKEN` di Render dan PowerShell laptop.
- `Penghubung Arduino belum terhubung`: pastikan `npm run bridge` berjalan dan URL server benar.
- `Tidak dapat membuka COM3`: cek port di Arduino IDE dan tutup Serial Monitor.
- Website tidak bisa dibuka: periksa status deploy Render dan URL `https://`.
- UID terbaca tetapi palang tidak bergerak: cek kabel servo, catu daya servo, GND bersama, dan pesan perintah OPEN pada terminal bridge.
- Jika layanan hosting gratis sedang tidur, pembukaan pertama bisa memerlukan waktu beberapa saat.

## Catatan demo dan keamanan

Project ini ditujukan untuk demo perkuliahan, bukan sistem parkir komersial. Endpoint pendaftaran dan penghapusan kartu pada versi demo belum memakai login admin. Jangan gunakan data pribadi penting atau token yang sama dengan akun lain. Untuk penggunaan nyata perlu autentikasi admin, pembatasan akses, pencatatan audit, penanganan transaksi bersamaan, dan pengujian keselamatan perangkat palang.

Database PostgreSQL terpisah digunakan agar data tidak bergantung pada filesystem sementara server hosting.
