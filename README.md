# Universal Code Splitter Studio

Tahap A: input kode → analisis → pemisahan → validasi → edit → pratinjau → unduh ZIP.

Belum termasuk: akun pengguna, database, integrasi GitHub, impor ZIP, pemeriksaan sintaks.

## Struktur

- `lib/splitter.js`: logika pemisahan, integritas, validasi, dan pratinjau (tanpa DOM, bisa diuji)
- `lib/zip.js`: penulis ZIP tanpa kompresi, dengan CRC-32
- `app/page.js`: antarmuka utama
- `test/splitter.test.js`: tes unit

## Menjalankan

```bash
npm install
npm test
npm run dev
```

## Deploy ke Vercel

1. Push proyek ini ke GitHub.
2. Di vercel.com, pilih **Add New → Project**, lalu impor repositori.
3. Framework akan terdeteksi sebagai Next.js. Tidak perlu mengisi environment variable.
4. Klik **Deploy**.
