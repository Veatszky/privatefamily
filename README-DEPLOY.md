# Private Family di Next.js
1. Isi public/js/config.js -> window.CONFIG = { GAS_URL: 'URL_EXEC_ANDA' };
2. npm install && npm run dev  (tes di http://localhost:3000)
3. npm run build  (harus sukses) lalu push ke GitHub dan import di Vercel.

## Pembaruan 2.2.0: wacana bersama dan pratinjau ujian

Urutan pasang: backend (Kode.gs) dulu, lalu frontend.

1. Di editor Apps Script, jalankan fungsi `backupDatabase` sekali.
   Salinan spreadsheet tersimpan di folder Drive aplikasi.
2. Ganti seluruh isi Kode.gs dengan Kode.gs versi ini, lalu simpan.
3. Deploy > Manage deployments > ikon pensil > Version: New version > Deploy.
   URL /exec tetap sama, jadi public/js/config.js tidak perlu diubah.
4. Push folder ini ke GitHub (Vercel membangun ulang otomatis),
   atau jalankan npm run build lalu deploy seperti biasa.
5. Buka aplikasi dan login admin. Bila tampilan belum berubah, muat ulang halaman sekali
   (versi berkas sudah dinaikkan ke 202612162300, jadi cache lama ikut diganti).

Yang terjadi otomatis saat permintaan pertama ke backend baru:
- Sheet `Wacana` dibuat, dan kolom `idWacana` ditambahkan ke sheet `Soal` dan `Bank`.
- Wacana lama yang tertulis langsung di soal dipindahkan ke sheet `Wacana`.
  Soal yang teks wacananya persis sama digabung menjadi satu wacana
  (diberi nama Wacana A, Wacana B, dan seterusnya; nama bisa diubah di Bank Soal > tab Wacana).
- Migrasi ini hanya berjalan sekali (penanda `MIG_WACANA` di Script Properties).
- Sesi ujian siswa yang sedang berjalan tetap bisa dilanjutkan.

Cara pakai singkat:
- Bank Soal > tab Wacana: buat wacana, lalu "Tambah soal" untuk menulis soal-soal yang memakai wacana itu.
  Di editor soal, pilih wacana dari daftar "Wacana" (atau "Buat wacana baru").
- Ujian & Soal > "Atur soal": soal dengan wacana yang sama otomatis dikelompokkan dan selalu berurutan,
  misalnya Wacana A untuk soal nomor 1-5. Urutan bisa diubah dengan tombol panah.
- Tombol "Pratinjau" (di daftar ujian, di halaman Atur soal, dan "Layar penuh" di editor soal)
  menampilkan layar ujian persis seperti yang dilihat siswa, dengan pilihan ukuran Laptop/Tablet/HP.
  Jawaban saat pratinjau tidak disimpan dan tidak masuk ke Hasil peserta.

## Pembaruan 2.5.0: kode pembahasan

Urutan pasang sama seperti sebelumnya: jalankan `backupDatabase`, ganti Kode.gs, Deploy > New version, lalu deploy frontend.

- Membeli pembahasan saja (upgrade) sekarang menghasilkan **kode redeem pembahasan** sendiri (format PF-XXXX-XXXX).
  Kode ini tidak bisa dipakai memulai ujian. Kode ini membuka hasil ujian dan pembahasannya kapan saja.
- Peserta memasukkan kode di menu **Buka Pembahasan** (menu atas), atau di kolom **Kode redeem** pada beranda.
  Hasil dicari lewat kode akses ujian (ujian berbayar) atau nomor WhatsApp yang sama (ujian gratis).
- Setelah ujian selesai, peserta yang belum punya pembahasan melihat pemberitahuan "Beli pembahasan?".
- Pembayaran upgrade lama (versi 2.4.0) yang sudah disetujui otomatis diberi kode pembahasan sekali saja (penanda `MIG_PEMB`).
  Peserta mengambil kodenya di **Cek status pembayaran**.
- Kolom baru `tipe`, `kodeRef`, `wa` di sheet `Kode_Redeem` dibuat otomatis.
- Pembahasan soal boleh berisi URL gambar (satu URL per baris) atau gambar yang diunggah.

## Pembaruan 2.5.1: perbaikan Buka Pembahasan dan URL gambar

Urutan pasang: `backupDatabase`, ganti Kode.gs, **jalankan fungsi `backupDatabase` (atau fungsi apa saja) sekali dari editor lalu setujui izin baru**, Deploy > Manage deployments > New version, lalu deploy frontend.

- Pesan "Aksi tidak dikenal" di menu Buka Pembahasan berarti backend yang aktif belum versi 2.5.x. Pastikan deployment memakai **New version** dari Kode.gs terbaru.
- Menu Buka Pembahasan sekarang juga menerima kode akses ujian berbayar yang sudah memuat pembahasan.
- URL halaman hosting gambar (mis. yourimageshare.com/ib/...) di kolom soal, opsi, wacana, dan pembahasan otomatis diunduh dan disimpan ke Drive saat kolom ditinggalkan atau soal disimpan, sehingga tampil sebagai gambar.
  Fitur ini memakai UrlFetchApp, jadi Google akan meminta izin "terhubung ke layanan eksternal" satu kali.
  Tanpa izin, soal tetap tersimpan dan URL tampil sebagai tautan seperti sebelumnya.

## Pembaruan 2.6.0: slideshow testimoni dan Bank Soal per halaman

Urutan pasang: `backupDatabase`, ganti Kode.gs, Deploy > New version, lalu deploy frontend (versi berkas 202612210700).

- **Slideshow testimoni** di beranda aktif otomatis bila testimoni yang tampil 7 atau lebih (6 ke bawah tetap berupa kartu biasa).
  Durasi diatur di Pengaturan Beranda > kartu Testimoni Siswa (2 sampai 10 detik, tersimpan otomatis). Pengunjung bisa menjeda dan melanjutkan.
  Desktop menampilkan 3 testimoni per slide, tablet 2, HP 1. Slideshow juga berhenti sementara saat kursor di atasnya.
  Beranda kini memuat sampai 30 testimoni terbaru (sebelumnya 12).
- **Bank Soal per halaman**: pilih 10, 15, 20, atau 30 soal per halaman (pilihan diingat di peramban), sisanya di halaman berikutnya.
  Kotak centang di judul tabel memilih soal di halaman itu saja. Untuk memilih semua hasil filter, klik "Pilih semua N soal".

## Pembaruan 2.7.0: kode redeem yang sudah dipakai, Buka Pembahasan, dan paket bundling

Urutan pasang: `backupDatabase`, ganti Kode.gs, Deploy > Manage deployments > **New version**, lalu deploy frontend (versi berkas 202612212000).

- **Kode akses ujian yang sudah dipakai** (di kolom "Gunakan kode" maupun menu Buka Pembahasan): bila pembahasan belum dibeli muncul dialog "Ujian ini sudah dikerjakan" dengan tombol Beli pembahasan (harga tampil), Lihat skor, dan Nanti saja. Bila pembahasan sudah dimiliki, hasilnya langsung terbuka.
- **Menu Buka Pembahasan** menerima tiga jenis kode (pembahasan, akses ujian, paket) dan menjelaskannya di dalam jendela.
- **Paket bundling**: kode paket yang sudah dipakai bisa dimasukkan di Buka Pembahasan untuk membuka pembahasan semua ujian yang sudah selesai, tanpa bayar lagi. Kartu paket dan jendela paket menjelaskan bahwa pembahasan sudah termasuk, dan persentase "Hemat" kini memperhitungkan nilai pembahasan.

## Pembaruan 2.8.0: notifikasi WhatsApp ke admin dan urutan paket

**Berkas baru: `Notifikasi.gs`.** Di editor Apps Script klik **+ > Skrip**, beri nama `Notifikasi`, tempel isinya. Lalu ganti `Kode.gs`, dan Deploy > Manage deployments > **New version**. Frontend: deploy berkas versi 202612222100.

Langkah aktivasi (sekali saja):
1. Di Pengaturan Beranda > Identitas & Kontak, isi **WhatsApp admin** (format 62... atau 08...), klik Simpan identitas.
2. Di kartu **Notifikasi WhatsApp (Fonnte)**, tempel **Token Fonnte**, klik Simpan pengaturan. Token disimpan di Script Properties, tidak pernah tampil lagi dan tidak masuk Sheets atau GitHub. (Alternatif: jalankan `aturTokenFonnte` dari editor.)
3. Di editor, jalankan fungsi **`aktifkanNotifikasi`** sekali, lalu setujui izin "terhubung ke layanan eksternal". Ini juga memasang pengulangan otomatis tiap 5 menit untuk pesan yang gagal (maks. 3 kali).
4. Klik **Kirim pesan uji ke admin** dan cek WhatsApp Anda.

Isi notifikasi ke admin: pembelian ujian, paket bundling, pembahasan saja (termasuk upgrade), bukti pembayaran yang dikirim ulang, dan bukti bayar tagihan les. Pesan memuat nama, jenis, nominal, voucher, dan info transfer.
Pesan ke pembeli/siswa (diterima, disetujui beserta kode, ditolak, tagihan lunas) **nonaktif secara bawaan**; aktifkan lewat saklar "Pesan ke pembeli / siswa".
Bila Fonnte atau token bermasalah, transaksi tetap berjalan normal; pesan gagal masuk sheet `AntrianNotif` dan dicoba ulang.

- Beranda dan Simulasi Tes: kartu ujian biasa di atas, Paket Bundling di bawahnya.

## Pembaruan 2.8.1: hapus banyak soal sekaligus dari ujian

Ganti `Kode.gs` (Deploy > New version) dan deploy frontend (versi berkas 202612220700).
Di Ujian & Soal > Editor Soal, setiap soal punya kotak centang. Centang soal yang mau dikeluarkan (atau "Pilih semua"), lalu klik **Hapus yang dicentang**. Soal di Bank Soal tidak ikut terhapus, dan nomor soal otomatis terurut ulang.

## Pembaruan 2.9.0: QRIS dinamis tanpa payment gateway

Saat pembeli memilih QRIS, QR yang tampil sudah berisi nominal yang harus dibayar. Contoh: akses Rp7.000 menghasilkan QR Rp7.000; bila "Tambah pembahasan soal" dicentang, QR langsung berganti menjadi Rp12.000; voucher ikut mengurangi nominal di QR. Tagihan les siswa juga memakai QR bernominal.

Cara kerjanya: teks QRIS statis milik Anda diubah di browser pembeli (tag 01 menjadi 12, nominal disisipkan di tag 54, CRC dihitung ulang). Tidak ada pihak ketiga dan tidak ada biaya tambahan. Uang tetap masuk ke merchant QRIS Anda seperti biasa.

Urutan pasang:
1. Jalankan `backupDatabase` dari editor Apps Script.
2. Ganti seluruh isi `Kode.gs`, simpan, lalu Deploy > Manage deployments > **New version**. `Notifikasi.gs` tidak berubah. Tidak ada izin baru.
3. Frontend: salin folder `public` versi ini, termasuk folder baru **`public/js/vendor/`** (`qrcode.min.js` untuk membuat QR, `jsQR.min.js` untuk membaca gambar QRIS di halaman admin). Push ke GitHub (versi berkas 202612251700).

Aktivasi (sekali saja):
1. Login admin, buka **Pembayaran & Kode > tab Metode Pembayaran**.
2. Klik **Unggah gambar QRIS**, pilih gambar QRIS asli dari aplikasi merchant (mis. GoBiz > QRIS > unduh). Sistem membaca isi QR dan menampilkan nama merchant untuk dikonfirmasi.
   Bila gambar tidak terbaca, buka "Tempel teks QRIS" dan tempel teks hasil scan aplikasi pembaca QR biasa (diawali `000201`).
3. Di kartu **Uji sebelum dipakai**, buat QR Rp1.000, scan dengan dua atau tiga aplikasi (GoPay, DANA, OVO, ShopeePay, m-banking). Pastikan nominal muncul sendiri, lalu batalkan tanpa membayar.

Perubahan tampilan:
- Form Beli akses / paket / pembahasan: tab **QRIS (nominal otomatis)** tampil pertama dan terpilih. Ada tombol **Simpan QR** untuk pembeli yang membuka dari HP (simpan ke galeri, lalu scan dari aplikasi pembayaran).
- Upload bukti tagihan siswa: QR bernominal terbuka otomatis, metode bawaan "Scan QRIS".
- Pengaturan QRIS pindah dari Pengaturan Akun ke **Pembayaran & Kode > Metode Pembayaran**, satu tempat dengan teks rekening transfer, alat uji QR, dan panduan verifikasi.
- Tab Metode Pembayaran memberi tanda **!** selama QRIS dinamis belum aktif.

Yang perlu diketahui:
- Tanpa payment gateway tidak ada konfirmasi otomatis dari bank. Admin tetap mencocokkan nominal, ID transaksi, dan jam di riwayat aplikasi merchant sebelum klik Setujui.
- Konversi statis ke dinamis tidak diterbitkan resmi oleh penyedia QRIS. Umumnya aplikasi pembayaran membacanya dengan benar, tetapi hasilnya bisa berbeda antar aplikasi, jadi selalu uji dulu (langkah 3). Bila ada aplikasi yang tetap meminta nominal, pembeli diminta mengetik nominal yang tertera.
- Bila QRIS diganti lewat jalur lama atau dihapus, form kembali ke perilaku sebelumnya (gambar statis atau hanya Transfer BCA).

## Pembaruan 2.10.0: impor soal dari Excel

Urutan pasang: `backupDatabase`, ganti `Kode.gs`, Deploy > Manage deployments > **New version**, lalu push seluruh folder `public` (versi berkas 202612252300). `Notifikasi.gs` tidak berubah dan tidak ada izin baru.
Berkas baru di `public`: `js/vendor/fflate.min.js` dan `template/Template-Bank-Soal.xlsx`.

- Tombol **Impor Excel** ada di Bank Soal, Editor Bank Soal, dan Ujian & Soal > Atur soal. Template diunduh dari jendela yang sama.
- Soal bisa disimpan ke Bank Soal saja, atau sekaligus dimasukkan ke satu ujian.
- Semua baris diperiksa dan ditampilkan dulu. Baris yang salah diberi keterangan, baris yang benar tetap bisa diimpor. Soal yang sudah ada di Bank Soal dilewati.
- Gambar boleh ditempel langsung di sel Soal, Gambar, Opsi, Pembahasan, atau Isi wacana (PNG/JPG, diletakkan di atas sel).
- Maksimal 300 soal per berkas. Soal hasil impor bisa dicari di Bank Soal dengan kata "Impor Excel".

## Pembaruan 2.11.0: harga pembahasan, Bank Soal per kategori, dan tampilan HP

Urutan pasang: `backupDatabase`, ganti `Kode.gs`, Deploy > Manage deployments > **New version**, lalu push seluruh folder `public` (versi berkas 202612262200). `Notifikasi.gs` tidak berubah, tidak ada izin baru, dan tidak ada kolom baru di spreadsheet.

- **Ujian & Soal**: kolom "Akses & harga" menampilkan harga soal, harga pembahasan, dan totalnya. Bila pembahasan tidak dijual terpisah, tertulis Termasuk, Gratis, atau Tidak ada.
- **Bank Soal**: pilih jenjang di atas dan kategori di kiri (di HP lewat tombol Kategori). Klik soal untuk melihat isi lengkapnya. Soal yang dicentang bisa dimasukkan ke ujian, dipindahkan kategori/jenjangnya, atau dihapus sekaligus. Kategori bisa diganti nama atau digabung.
- Tombol "Hapus semua" di Bank Soal diganti: klik "Pilih semua N soal", lalu Hapus.
- **Editor Bank Soal**: navigasi nomor soal bisa disaring per kategori.
- **HP**: editor soal, filter Bank Soal, bilah atas dan tombol navigasi ujian, tabel Benar/Salah, tabel lebar, dan rumus panjang tidak lagi terpotong.

## Pembaruan 2.12.0: Ujian & Soal per kelas, tab Paket, dan katalog siswa

Cukup push seluruh folder `public` (versi berkas 202612262300). `Kode.gs`, `Notifikasi.gs`, dan spreadsheet tidak berubah dari 2.11.0.

- **Ujian & Soal**: satu ujian satu baris, dikelompokkan per kelas, dengan pencarian, filter akses dan status, urutan, dan halaman. Harga soal dan pembahasan tetap terlihat.
- Tombol **Lainnya** berisi Pratinjau, Hasil peserta, Ubah pengaturan, Jadikan draft/Aktifkan, dan Hapus.
- Centang beberapa ujian untuk mengaktifkan, menjadikan draft, membuat paket, atau menghapus sekaligus. Tombol "Hapus semua ujian" diganti "Pilih semua", lalu Hapus.
- **Paket Bundling** punya tab sendiri, lengkap dengan harga normal dan persentase hemat.
- **Katalog siswa**: tab Ujian dan Paket hemat, pilihan kelas, pencarian, dan daftar yang tampil bertahap.

## Pembaruan 2.13.0: Pembayaran & Kode

Urutan pasang: `backupDatabase`, ganti `Kode.gs`, Deploy > Manage deployments > **New version**, lalu push seluruh folder `public` (versi berkas 202612262359). `Notifikasi.gs`, izin, dan kolom spreadsheet tidak berubah.

- **Verifikasi Pembayaran**: centang satu, satu halaman, atau semua pembayaran, lalu hapus sekaligus. Foto bukti dan kode yang belum dipakai ikut terhapus, voucher dari pembayaran yang belum disetujui dikembalikan. Kode yang sudah dipakai tetap ada.
- Pembayaran dan kode bisa dicari dan disaring menurut status atau ujian. Yang menunggu tampil paling atas.
- **Kode Redeem**: kode yang dicentang bisa disalin atau dihapus sekaligus. "Hapus semua kode" diganti "Pilih semua", lalu Hapus.

## Pembaruan 2.13.1: hasil ujian tidak lagi diingat perangkat

Cukup push folder `public` (versi berkas 202612270045). `Kode.gs` sama dengan 2.13.0. Tombol "Buka hasil ujian terakhir" dihapus, dan catatan hasil yang tersimpan di perangkat peserta dibersihkan. Untuk melihat hasil lagi, peserta memasukkan kodenya di kolom kode redeem atau menu Buka Pembahasan.
Peringatan hapus pembayaran kini menyebut pembelian pembahasan yang ikut terhapus.

## Pembaruan 2.14.0: hapus per kategori dan mata pelajaran

Ganti `Kode.gs`, deploy sebagai New version, lalu push folder `public` (versi berkas 202612271200). `Notifikasi.gs` tidak berubah.

- Bank Soal: pilih kategori, lalu tekan **Hapus kategori**. Salinan soal di ujian tidak ikut terhapus. Bisa dibatasi pada soal yang belum dipakai, dan wacana yang tidak dipakai lagi bisa ikut dihapus.
- Ujian & Soal dan katalog peserta: ujian bisa disaring menurut mata pelajaran. Mapel dibaca dari judul; bila tidak terbaca, isi kolom **Mata pelajaran** di Ubah pengaturan.
- Sheet `Ujian` mendapat satu kolom baru, `mapel`, di ujung kanan. Kolom itu dibuat otomatis dan data lama tidak berubah.

## Pembaruan 2.14.1: pindah halaman selalu mulai dari atas

Cukup push folder `public` (versi berkas 202612271400). `Kode.gs` sama dengan 2.14.0. Tombol "Lihat Semua Simulasi" dan perpindahan halaman lain sekarang selalu membuka bagian paling atas.

## Pembaruan 2.14.2: deskripsi ujian tampil utuh

Cukup push folder `public` (versi berkas 202612272230). `Kode.gs` sama dengan 2.14.0. Deskripsi di kartu ujian tidak lagi dibatasi dua baris.
