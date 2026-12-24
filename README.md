# MathCraft

Game hitung 3D di browser. Monster balok datang membawa soal; hitung, ketik angkanya, dan monster
itu kalah. Dibuat untuk bermain sambil belajar, dari penjumlahan sampai pembagian.

Karakter, dunia, cerita, dan musiknya orisinal. Gaya balok dan pikselnya umum dipakai di game voxel;
game ini tidak memakai aset Minecraft dan tidak terkait dengan Mojang atau Microsoft.

## Cara main

- Ketik jawaban soal di atas monster. Jawaban yang lengkap langsung ditembakkan, tanpa Enter.
- Salah ketik menghapus angka yang sudah diketik, memutus combo, dan membuat monster maju sedikit.
- `Backspace` melepas target, `Esc` menjeda. Di ponsel, papan angka muncul di layar.
- Di antara soal yang tampil, tidak ada jawaban yang sama atau menjadi awalan jawaban lain.
  Kalau `12` ada di layar, `1` tidak akan muncul.

### Dua pengaturan terpisah

| Tingkat | Monster aktif | Kecepatan | Skor |
|---|---|---|---|
| Mudah | 3 | lambat | ×1 |
| Normal | 5 | sedang | ×1,5 |
| Sulit | 7 | cepat | ×2 |

**Operasi** adalah slider `+` → `−` → `×` → `÷` yang bersifat kumulatif. Operasi di atas pilihan
tidak pernah muncul, jadi game bisa ditamatkan dengan `+` saja. Monster kecil lebih sering memakai
operasi yang mudah, bos yang sulit. Poin dasar: `+` 10, `−` 15, `×` 25, `÷` 30, lalu dikali tingkat
dan combo (maksimal ×5).

### Stage

| | Tempat | Bos |
|---|---|---|
| 1 | Kebun Kabut | Mbah Akar |
| 2 | Gua Kristal | Ratu Geode |
| 3 | Kawah Bara | Raja Tungku |
| 4 | Kutub Kulkas | Jenderal Beku |
| 5 | Pulau Langit | Sang Nol |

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

Satu proses Node tanpa dependensi, dengan data SQLite.

```bash
cp server/.env.example server/.env   # lalu isi HOST
npm run server
```

| Variabel | Default | Isi |
|---|---|---|
| `HOST` | `127.0.0.1` | Alamat yang didengarkan. Pakai IP LAN kalau nginx ada di mesin lain |
| `PORT` | `8788` | Port server |
| `BASE_PATH` | `/mathcraft` | Awalan semua endpoint |
| `ALLOWED_ORIGINS` | lihat `.env.example` | Asal game yang boleh memanggil API |
| `GAME_URL` | – | Tautan ke game di dashboard |
| `DB_PATH` | `server/data/scores.db` | Berkas database |

| Endpoint | Isi |
|---|---|
| `GET /mathcraft` | Dashboard statistik |
| `GET`, `POST /mathcraft/api/scores` | Leaderboard, dengan filter `difficulty` dan `ops` |
| `POST /mathcraft/api/events` | Statistik kiriman game |
| `GET /mathcraft/api/stats` | Angka dashboard dalam JSON |
| `GET /mathcraft/api/health` | Cek server hidup |

Contoh nginx ada di `deploy/nginx.conf.example`, contoh systemd di `deploy/mathcraft.service.example`.
Dashboard terbuka tanpa login, jadi sarankan pemain memakai nama panggilan.

## Struktur

- `src/engine` – renderer WebGL2, bentuk balok, partikel, dan audio sintesis
- `src/game` – soal (`math.ts`), aturan main, monster, dunia, cerita, statistik
- `src/ui` – HUD, menu, papan angka
- `server` – API, database, dashboard

## Lisensi font

Jersey 10 dan Nunito, keduanya SIL Open Font License 1.1. Teks lisensinya ada di `server/assets`.
