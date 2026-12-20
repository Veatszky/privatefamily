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
