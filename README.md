# Universal Code Splitter Studio

From Code to Complete Application. Aplikasi Next.js untuk memisahkan kode, mengelola proyek, dan mendorongnya ke GitHub, dengan membership FREE dan PRO.

## Status per tahap

| Tahap | Isi | Status |
|---|---|---|
| 1 | Dashboard, akun, membership, desain utama | Selesai: Upgrade Page, Membership Dashboard, Feature Gate |
| 2 | Advanced Code Splitter dan Project Management | Selesai: batch, aturan kustom, analisis dependency, panel UI (PRO). Project Management (ganti nama, duplikat, hapus, cari, filter, urut) sudah ada |
| 3 | App Builder dan Workspace Designer | Selesai: App Builder untuk aplikasi web statis (Visual, Code, Hybrid, build, simpan, ZIP), drag-and-drop di desktop, dan impor ZIP ke App Builder (mode Code). Workspace Designer sudah ada |
| 4 | CODE DNA dan Project Explorer | Selesai: CODE DNA dan Project Explorer (graf interaktif: zoom, pan, seret node, cari, filter, jalur, ekspor peta) |
| 5 | Web Crawler dan Developer Tools | Selesai (PRO): Web Crawler Studio dan Developer Tools (diff, pencarian lintas file) |
| 6 | GitHub lanjutan, backend, export, testing | Sebagian (hubungkan GitHub dan push sudah ada). Berikutnya: Advanced Export, GitHub pull dan sync, Cloud Backup |

## Yang sudah berfungsi

- Pemisahan kode, validasi, editor Monaco, pratinjau, ekspor dan impor ZIP (`lib/splitter.js`, `lib/zip.js`, `lib/unzip.js`)
- Login dan register, sesi cookie httpOnly, database Neon Postgres
- Penyimpanan proyek (FREE 3, PRO 200)
- App Builder untuk aplikasi web statis (PRO)
- GitHub OAuth, token terenkripsi, push, daftar branch
- Panel admin di `/admin` untuk mengaktifkan, memperpanjang, dan mencabut PRO
- Halaman Membership dan Upgrade: paket aktif, sisa hari, pemakaian proyek, daftar fitur FREE dan PRO, riwayat perubahan paket

## App Builder (PRO)

- Logika murni di `lib/app-builder.js`: validasi blueprint, operasi pohon, generate `index.html` dan `styles.css`, dan laporan validasi. Dipakai server dan UI.
- Route `app/api/app-builder/generate` dan `build` memakai `requireFeature('app_builder')`. Penyimpanan proyek bermode `app-builder` juga dicek di server (`lib/app-builder-save.js`) pada POST dan PUT.
- Blueprint disimpan di proyek sebagai `blueprint.json`. Kode hasil generate disimpan sebagai file biasa, sehingga bisa dibuka, diedit, dan diunduh sebagai ZIP.
- Mode **Visual** mengubah desain. Mode **Code** mengedit file langsung. Mode **Hybrid** menampilkan keduanya.
- Sinkronisasi hanya satu arah: desain menghasilkan kode. Edit kode manual tidak dikembalikan ke desain. Jika kode sudah diedit lalu desain diubah, aplikasi meminta konfirmasi sebelum menimpa kode.
- Build membuat dan memeriksa HTML dan CSS statis dengan mesin validasi Code Splitter. Belum ada bundler React atau Next.js, sehingga APK, aplikasi desktop, dan kode JavaScript komponen tidak dijalankan.
- Komponen: Button, Text, Image, Input, Card, Form, Navbar, Sidebar. Container bisa berisi komponen lain sampai kedalaman 4, dengan batas 200 komponen.
- Drag-and-drop di desktop: seret komponen dari palet atau seret baris di struktur. Tepi atas dan bawah baris menaruh komponen sebelum atau sesudah, tengah container memasukkannya ke dalam. Aturan batas kedalaman dan jumlah komponen tetap berlaku (`moveNodeTo` dan `placeAt` di `lib/app-builder.js`).
- Kontrol naik/turun dan duplikat tetap ada sebagai pengganti di layar sentuh (Android), karena drag-and-drop HTML5 tidak andal di sana.
- Impor ZIP (`lib/app-builder-import.js`): berkas dibaca di browser, folder pembungkus tunggal dibuang, `node_modules`, `.git`, berkas biner, dan path tidak aman dilewati dan dilaporkan. Proyek impor ditandai `imported: true` di blueprint, hanya punya mode Code, dan tidak pernah dibuat ulang dari desain. Server menolak generate dan build dari desain untuk proyek ini.

## CODE DNA (PRO)

- Mesin analisis statis di `lib/code-dna.js` (fungsi murni, diuji di `test/code-dna.test.js`). Route `app/api/code-dna` memanggil `requireFeature('code_dna')` di server, lalu menganalisis proyek tersimpan milik pengguna atau daftar berkas yang dikirim.
- Dibaca: JS, JSX, TS, TSX, MJS, CJS (impor, require, import dinamis, re-export), HTML (script, stylesheet, img, tautan lokal), CSS (`@import`, `url()`), Python (import dan from-import). Bahasa lain ditandai belum didukung dan tidak dianalisis.
- Hasil: entry point, graf hubungan, referensi rusak, named import yang tidak diekspor, dependency sirkular, file yatim, import dan fungsi yang tidak terpakai (perkiraan), dependency yang dipakai tapi tidak dideklarasi atau sebaliknya, file kompleks, blok kode duplikat, perkiraan urutan eksekusi.
- Impact simulator dan trace jalur dihitung dari graf yang sama. Blueprint Markdown dibuat otomatis dan hanya memuat yang dianalisis.
- Skor kesehatan 0–100: mulai dari 100, setiap indikator dikurangi jumlah temuan dikali bobot, sampai batas maksimal per indikator. Aturan lengkap ada di `SCORE_RULES`.
- Keterbatasan: parser berbasis pola, jadi impor dinamis dengan variabel tidak bisa diikuti dan alur runtime tidak dipastikan. Alias seperti `@/` tidak diselesaikan tanpa konfigurasi. Graf interaktif ada di Project Explorer.

## Project Explorer (PRO)

- Logika murni di `lib/project-explorer.js` (diuji di `test/project-explorer.test.js`). Route `app/api/project-explorer` memanggil `requireFeature('project_explorer')` di server, lalu memakai mesin analisis CODE DNA pada proyek tersimpan milik pengguna.
- Semua titik adalah berkas proyek dan semua garis adalah impor atau referensi hasil analisis. Tidak ada data dekoratif.
- Interaksi: zoom (roda mouse, cubit dua jari, tombol ＋ −), pan (seret latar), seret titik, klik titik untuk melihat mengimpor, diimpor oleh, dan referensi rusak, cari file, filter jenis file (entry, yatim, rusak), bahasa, jenis hubungan, dan folder, fokus tetangga 1–3 langkah, jalur impor antar dua file, tampilan folder, dan daftar temuan.
- Tata letak gaya-tolak deterministik. Posisi hasil seretan tidak disimpan ke server.
- Ekspor peta (sesuai filter yang sedang aktif): JSON, Mermaid, Markdown.
- Batas: maksimal 300 titik ditampilkan (yang paling terhubung); persempit filter untuk melihat sisanya. Keterbatasan analisis sama dengan CODE DNA: statis, perkiraan, tanpa runtime trace.

## Membership dan Feature Gate

- Katalog fitur ada di `lib/features.js`. Setiap fitur punya paket minimum dan status `available` atau `coming_soon`. Halaman Upgrade, endpoint `/api/membership`, dan gate backend memakai katalog yang sama.
- Gate backend ada di `lib/feature-gate.js`. Pasang di awal route API fitur berbayar:

```js
import { requireFeature } from '../../../lib/feature-gate.js';

export async function POST(req) {
  const gate = await requireFeature('advanced_splitter');
  if (gate.error) return gate.error;
  const { user, plan } = gate;
  // ...logika fitur
}
```

  Hasilnya 401 jika belum masuk, 403 (`PRO_REQUIRED`) jika paket FREE, dan 501 (`COMING_SOON`) jika fitur belum dibuat. Saat sebuah fitur selesai, ubah `status` di `lib/features.js` menjadi `available`.
- Batas proyek dicek di server (`/api/projects` dan duplikasi), dengan kode `LIMIT_REACHED`. Antarmuka lalu mengarahkan pengguna ke bagian Upgrade.
- Pembayaran belum ada. PRO diaktifkan manual oleh admin. Jangan tambahkan payment gateway sebelum kredensialnya tersedia.

## Menjalankan

```bash
npm install
cp .env.example .env.local   # isi DATABASE_URL dan ADMIN_EMAILS dulu
npm test
npm run dev
```

Tabel database dibuat otomatis saat server pertama kali dipakai. Cookie sesi memakai `secure: true`, jadi login lewat `http://localhost` bisa gagal di sebagian browser; uji lewat HTTPS atau deploy ke Vercel.

## Struktur

- `lib/`: logika tanpa DOM (splitter, zip, unzip, aturan membership, katalog fitur, gate, GitHub, database)
- `app/page.js`: antarmuka utama
- `app/components/`: komponen antarmuka (termasuk `MembershipPanel.js`)
- `app/api/`: route backend (auth, projects, github, admin, membership, dashboard, activity)
- `test/`: tes unit (`npm test`)

## Deploy ke Vercel

1. Push proyek ini ke GitHub.
2. Di vercel.com, pilih **Add New → Project**, lalu impor repositori.
3. Isi environment variable seperti di `.env.example` (minimal `DATABASE_URL` dan `ADMIN_EMAILS`).
4. Klik **Deploy**.
