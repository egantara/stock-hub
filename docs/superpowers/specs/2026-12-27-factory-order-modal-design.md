# Desain Modal Pesanan Pabrik dan Detail Activity

Tanggal: 2026-12-27
Status: Menunggu persetujuan

## Intent

Memungkinkan pengguna memilih SKU secara manual dari modal khusus Pesanan Pabrik, mengisi jumlah yang ingin dipesan, lalu mengunduh Excel siap dikirim ke pabrik dengan foto produk yang sudah tersimpan di PHOTOS/Google Drive. Activity di web juga harus menampilkan rincian setiap aktivitas dan item yang diproses, bukan hanya ringkasan jumlah.

## Goals

- Menyediakan modal `Pesanan Pabrik` terpisah dari Multi SKU.
- Memakai sumber daftar produk yang sama dengan Multi SKU agar SKU, nama, variasi, stok, dan foto konsisten.
- Memungkinkan pencarian dan pemilihan beberapa SKU secara manual.
- Menyediakan input `Qty Pesan` per SKU.
- Menyediakan `Catatan` opsional per SKU.
- Menghasilkan file Excel hanya untuk SKU yang dipilih.
- Menyematkan foto produk dari URL PHOTOS/Google Drive ke Excel.
- Menampilkan seluruh detail Activity: command, marketplace, user, waktu, status, SKU, qty, dan detail error bila tersedia.

## Non-goals

- Tidak membuat picker SKU kedua dengan sumber data berbeda.
- Tidak mengubah stok saat sheet pabrik dibuat.
- Tidak otomatis mengirim pesanan ke pabrik.
- Tidak membuat histori pesanan pabrik permanen pada tahap pertama.
- Tidak mengubah alur Multi SKU yang sudah ada.

## Pendekatan yang dipilih

### Modal terpisah

Modal Pesanan Pabrik mempunyai state dan daftar pilihan sendiri, tetapi mengambil data produk dari endpoint produk yang sama. Pendekatan ini dipilih karena proses memilih barang untuk pabrik berbeda dari operasi stok/status di Multi SKU dan tidak boleh mengganggu input Multi SKU.

### Sheet hasil download

Hasil dibuat sebagai `.xlsx` secara langsung dari server. Kolom yang dihasilkan:

1. `FOTO`
2. `SKU`
3. `NAMA`
4. `VARIASI`
5. `STOK SEKARANG`
6. `QTY PESAN`
7. `CATATAN`

Foto diambil dari mapping PHOTOS berdasarkan SKU dan disematkan ke kolom `FOTO`. Sebelum disematkan, server membuat salinan sementara yang di-crop otomatis berdasarkan area objek utama. Crop menghapus ruang kosong di sekitar produk dan memberi margin kecil agar produk tidak terpotong. Foto asli di PHOTOS/Google Drive tidak diubah. Jika deteksi batas objek gagal atau hasilnya tidak aman, sistem memakai foto asli sebagai fallback. Logo yang berada di luar area objek, seperti logo di pojok atau watermark pada ruang kosong, biasanya ikut terpotong; logo yang tercetak langsung pada produk tidak dihapus oleh crop. Jika foto tidak tersedia atau gagal diunduh, baris tetap dibuat tanpa foto agar seluruh pesanan tetap dapat diekspor.

### Input pesanan

- SKU dipilih manual.
- `Qty Pesan` dimulai kosong agar tidak mengarang jumlah.
- Tombol download menolak ekspor jika belum ada SKU terpilih.
- Nilai `Qty Pesan` harus bilangan bulat tidak negatif.
- Catatan boleh kosong.

## Detail Activity

Dashboard Activity tetap menampilkan ringkasan aktivitas terbaru agar dashboard tidak terlalu panjang. Setiap aktivitas dapat dibuka untuk melihat:

- command/action;
- marketplace;
- user;
- waktu;
- status sukses/gagal;
- jumlah item;
- setiap SKU;
- qty setiap SKU;
- pesan error atau alasan gagal jika tersedia.

Halaman/modal View All Activities menampilkan semua aktivitas yang dikembalikan endpoint, dengan detail item yang selalu dapat dibuka. Data yang sudah ada di LOG dan FILE_LOG dipertahankan; perubahan hanya memperluas normalisasi dan tampilan data yang tersedia.

## Batasan dan keputusan implementasi

- Endpoint baru untuk download factory order menerima daftar SKU, qty, dan catatan dari browser setelah autentikasi.
- Server memvalidasi ulang SKU terhadap PRODUCTS sebelum membuat file, sehingga browser tidak dapat memasukkan produk yang tidak terdaftar.
- Foto tetap dibaca dari PHOTOS, bukan dari credential atau data privat browser.
- Tidak ada credential Google Drive yang masuk ke response.
- Implementasi akan menambahkan test untuk validasi payload, pembuatan baris sheet, detail Activity, dan foto URL Drive.

## Acceptance criteria

- Pengguna dapat membuka modal Pesanan Pabrik tanpa membuka Multi SKU.
- Pengguna dapat mencari dan memilih beberapa SKU.
- Setiap SKU terpilih menampilkan stok dan input Qty Pesan.
- Download menghasilkan Excel dengan hanya SKU terpilih dan kolom yang ditentukan.
- Foto Drive muncul di Excel bila URL dapat diunduh.
- Foto yang berhasil diproses di-crop otomatis berdasarkan area objek, dengan margin kecil.
- Foto asli di PHOTOS/Google Drive tidak berubah.
- Jika crop tidak aman, foto asli dipakai sebagai fallback.
- SKU tanpa foto tetap muncul sebagai baris tanpa gambar.
- Activity dapat dibuka untuk melihat semua SKU dan qty dalam aktivitas.
- Aktivitas gagal menampilkan status gagal dan pesan error bila data tersebut tersedia.
- `npm test` tetap lulus.

## Yang perlu disetujui

Apakah desain ini sudah sesuai, khususnya format kolom Excel `FOTO, SKU, NAMA, VARIASI, STOK SEKARANG, QTY PESAN, CATATAN` dan keputusan bahwa sheet hanya dibuat untuk download tanpa menyimpan histori pesanan pabrik?