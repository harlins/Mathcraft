# MathCraft

**Main di sini: https://harlins.github.io/Mathcraft/**

Game hitung 3D di browser. Monster balok datang membawa soal; hitung, ketik angkanya, dan monster
itu kalah. Dibuat untuk bermain sambil belajar, dari penjumlahan sampai pembagian.

Karakter, dunia, cerita, dan musiknya orisinal. Gaya balok dan pikselnya umum dipakai di game voxel;
game ini tidak memakai aset Minecraft dan tidak terkait dengan Mojang atau Microsoft.

## Cara main

- Ketik jawaban soal di atas monster. Jawaban yang lengkap langsung ditembakkan, tanpa Enter.
- Salah ketik menghapus angka yang sudah diketik, memutus combo, dan membuat monster maju sedikit.
- `Backspace` melepas target, `Esc` menjeda. Di ponsel, papan angka muncul di layar
  dan game hanya dimainkan dengan posisi tegak.
- Di antara soal yang tampil, tidak ada jawaban yang sama atau menjadi awalan jawaban lain.
  Kalau `12` ada di layar, `1` tidak akan muncul.

Benda di arena juga membawa soal, dan labelnya menyebut efeknya:

| Benda | Efek |
|---|---|
| Tabung gas merah | Meledak dan mengalahkan monster di dekatnya |
| Toples madu | Tumpah dan memperlambat monster yang lewat |
| Keranjang buah | Menambah nyawa |

### Tiga pengaturan terpisah

Pemain baru diajak memilih tingkat dan operasi lewat panduan singkat. Semuanya bisa diubah di menu.
Saat tingkat diganti, pemain memilih operasinya lagi. Yang cocok disorot (TK: `+`, Kelas 1-3: sampai `×`,
Kelas 4-6 ke atas: sampai `÷`), tetapi semua boleh dipilih.

**TINGKAT** menentukan besar angka. Contoh untuk penjumlahan:

| Tingkat | Monster | Bos | Skor |
|---|---|---|---|
| TK | 6 + 3 | 8 + 7 | ×0,5 |
| Kelas 1-3 | 13 + 7 | 46 + 9 | ×0,75 |
| Kelas 4-6 | 28 + 7 | 45 + 38 | ×1 |
| SMP | 45 + 19 | 125 + 46 | ×1,5 |
| SMA | 92 + 156 | 457 + 103 | ×2 |
| Kuliah | 47 + 36 + 41 | 224 + 262 + 337 | ×3 |

Monster otomatis lebih lambat di tingkat tinggi, supaya ada waktu berpikir.

**KECEPATAN** mengatur laju dan jumlah monster:

| Kecepatan | Monster aktif | Skor |
|---|---|---|
| Santai | 3 | ×1 |
| Normal | 5 | ×1,5 |
| Cepat | 7 | ×2 |

**OPERASI** adalah slider `+` → `−` → `×` → `÷` yang bersifat kumulatif. Operasi di atas pilihan
tidak pernah muncul, jadi game bisa ditamatkan dengan `+` saja. Monster kecil lebih sering memakai
operasi yang mudah, bos yang sulit. Poin dasar: `+` 10, `−` 15, `×` 25, `÷` 30, lalu dikali tingkat,
kecepatan, dan combo (maksimal ×5).

### Stage

| | Tempat | Bos |
|---|---|---|
| 1 | Kebun Kabut | Mbah Akar |
| 2 | Gua Kristal | Ratu Geode |
| 3 | Kawah Bara | Raja Tungku |
| 4 | Kutub Kulkas | Jenderal Beku |
| 5 | Pulau Langit | Sang Nol |

Setiap stage yang tamat menyimpan skor, nyawa, combo, dan kredit di browser, terpisah per nama pemain.
Tombol **LANJUTKAN** di menu meneruskan permainan itu walau tab sempat ditutup. Server skor yang sedang
mati tidak mengganggu permainan; skornya dikirim belakangan.

Menu **KEMAJUAN** menampilkan akurasi dan waktu jawab per operasi, serta soal yang perlu dilatih.
Soal yang sering salah muncul lebih sering.

## Menjalankan

Butuh Node.js 24.

```bash
npm install
npm run dev      # game di mode pengembangan
npm test         # tes
npm run build    # typecheck, lalu hasil akhir di dist/
```

## Deploy game: GitHub Pages

1. Di GitHub, buka **Settings → Pages → Source** dan pilih **GitHub Actions** (sekali saja).
2. Setiap push ke `main` menjalankan tes, build, lalu deploy lewat `.github/workflows/pages.yml`.

Alamat API server skor dibaca saat build dari `VITE_SCORE_API` di `.env.production`. Kalau dikosongkan,
game tetap jalan dan skor hanya tersimpan di browser.

## Server skor dan statistik

Satu proses Node tanpa dependensi, dengan data SQLite. Dijalankan sebagai container Docker:

```bash
cp .env.example .env             # lalu isi BIND_IP
mkdir -p server/data             # tempat database, milik user 1000
docker compose up -d --build     # jalankan, atau perbarui setelah git pull
docker compose logs -f           # lihat log
```

Container menyala lagi sendiri setelah crash atau restart mesin. Database ada di
`server/data/scores.db`, di luar container, jadi tetap aman saat image dibangun ulang.

| Variabel di `.env` | Default | Isi |
|---|---|---|
| `BIND_IP` | `127.0.0.1` | Alamat yang dibuka. Pakai IP LAN kalau nginx ada di mesin lain |
| `BIND_PORT` | `8788` | Port yang dibuka |
| `ALLOWED_ORIGINS` | wajib | Asal game yang boleh memanggil API |
| `GAME_URL` | – | Tautan ke game di dashboard |
| `DATA_DIR` | `./server/data` | Folder database |
| `DATA_UID`, `DATA_GID` | `1000` | Pemilik folder database |

Port yang dibuka Docker tidak melewati aturan `ufw` biasa. Untuk pengembangan tanpa Docker, pakai
`npm run server`.

| Endpoint | Isi |
|---|---|
| `GET /mathcraft` | Dashboard statistik |
| `GET`, `POST /mathcraft/api/scores` | Leaderboard, dengan filter `level` (tingkat), `difficulty` (kecepatan), dan `ops` |
| `POST /mathcraft/api/events` | Statistik kiriman game |
| `GET /mathcraft/api/stats` | Angka dashboard dalam JSON |
| `GET /mathcraft/api/health` | Cek server hidup |

Contoh nginx ada di `deploy/nginx.conf.example`.
Dashboard terbuka tanpa login, jadi sarankan pemain memakai nama panggilan.

## Struktur

- `src/engine` – renderer WebGL2, bentuk balok, partikel, dan audio sintesis
- `src/game` – soal (`math.ts`), aturan main, monster, dunia, cerita, statistik
- `src/ui` – HUD, menu, papan angka
- `server` – API, database, dashboard

## Lisensi font

Jersey 10 dan Nunito, keduanya SIL Open Font License 1.1. Teks lisensinya ada di `server/assets`.
