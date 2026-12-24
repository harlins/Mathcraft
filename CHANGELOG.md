# Changelog

Format mengikuti [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added
- Game hitung 3D bergaya balok: lima stage dengan bos, cerita orisinal, dan musik sintesis.
- Tiga tingkat kesulitan dan slider operasi kumulatif (`+`, `−`, `×`, `÷`) yang terpisah.
- Jawaban yang aktif dijamin tidak sama dan tidak menjadi awalan jawaban lain.
- Skor per operasi, papan skor dengan filter, dan halaman kemajuan per operasi.
- Tombol **LANJUTKAN**: skor, nyawa, dan kredit disimpan di browser setiap stage tamat, per nama pemain.
- Papan angka di layar sentuh dan pemasangan sebagai aplikasi (PWA).
- Server skor dan dashboard statistik di bawah `/mathcraft`, port `8788`, sebagai container Docker.
- Deploy otomatis ke GitHub Pages dari `main`.
