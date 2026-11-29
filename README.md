# Shafawi

Web app minimalis untuk menguji hafazan Quran sendiri (tebuk ayat) dan mencatat ayat yang lemah.

Pautan app: https://zulfikarair5-ops.github.io/Shafawi/
Direka untuk iPhone (Safari), boleh ditambah ke Skrin Utama dan berfungsi tanpa internet selepas dibuka kali pertama.

## Ciri

- **Tebuk ayat**: 5 mod (rawak 30 juzuk, juzuk, surah, julat muka surat, dari nota). Papar ayat, buka ayat sebelum/seterusnya, kemudian kenal pasti kedudukan ayat (kiri/kanan, atas/bawah) dalam Mushaf Madinah. Skrin jawapan papar muka surat penuh 15 baris dengan ayat soalan berwarna.
- **Catatan Muraja'ah** (nota ayat lemah): surah, ayat, kategori (Ayat Mutasyabihat, Perkataan, Kepala ayat, Kepala muka surat), catatan. Library dengan tab Aktif/Selesai/Semua, 5 kotak ulangan (5 ulangan = selesai), padam, sandaran eksport/import fail JSON.
- **Semak ayat seterusnya: Manual atau Suara AI.** Manual = tekan butang untuk buka ayat seterusnya. Suara AI = baca ayat seterusnya, perkataan yang betul muncul satu demi satu, perkataan yang salah ditanda merah dengan animasi bergegar. Butang *Bantu* tunjuk perkataan seterusnya, *AI salah dengar* terima perkataan yang ditanda.
- Mod gelap (ikut iPhone, atau tukar dengan butang).

## Struktur

| Fail | Isi |
|---|---|
| `index.html` | Kerangka halaman |
| `styles.css` | Gaya Emerald Noir: mod gelap hijau zamrud + emas, mod cerah putih hangat + taupe + coklat gelap, corak khatam |
| `app.js` | Semua logik app, tanpa framework |
| `sw.js` | Service worker untuk mod luar talian |
| `voice.js`, `voice-match.js`, `asr-worker.js`, `ctc-core.js` | Mod Suara AI: rakaman mikrofon, padanan perkataan Uthmani dengan teks yang didengar, dan model AI dalam Web Worker. Dimuat hanya bila mod suara dipilih |
| `manifest.webmanifest`, `icons/` | Ikon dan tetapan Skrin Utama |
| `data/quran.json` | Teks Rasm Uthmani + susun atur muka surat, baris, ayat, juzuk |
| `data/mushaf.json` | Kod glyph setiap baris untuk fon QCF4 (paparan mushaf) |
| `data/hafs.ttf` | Fon KFGQPC HAFS Uthmanic Script |
| `scripts/build_qcf.py` | Jana `data/mushaf.json` daripada data halaman pakej `quran-qcf4` |
| `scripts/build_data.py` | Jana `data/quran.json` daripada `hafs.json` pakej `@quran.ws/text` |

Nota disimpan dalam `localStorage` pelayar (kunci `thebook.notes`). Tiada pelayan, tiada akaun.

## Jalankan secara lokal

```sh
python3 -m http.server 8000
# buka http://localhost:8000
```

## Deploy

Fail statik sahaja, jadi boleh dihoskan di GitHub Pages, Netlify atau Cloudflare Pages tanpa langkah build.
Bila mengubah fail app, naikkan `VERSION` dalam `sw.js` supaya telefon ambil versi baru.

## Sumber data dan lesen

- Teks Quran, susun atur Mushaf Madinah 604 muka surat 15 baris, dan fon: King Fahd Glorious Quran Printing Complex (KFGQPC), riwayat Hafs, diambil melalui dataset [quran-text](https://github.com/quran-ws/quran-text) (pakej npm `@quran.ws/text` 0.1.0, lesen CC BY 4.0). Susunan baris disahkan terhadap `hafsData_v2-0.csv` KFGQPC.
- Baris nama surah dan basmalah tidak ada dalam data; app menambahnya (setiap surah kecuali Al-Fatihah dan At-Taubah ada basmalah). Semua muka surat 3 hingga 604 genap 15 baris.
- Paparan muka surat mushaf menggunakan fon KFGQPC QCF4 (Mushaf Madinah 1441H, khat Uthman Taha), dimuat dari jsDelivr (pakej npm `quran-qcf4` 1.1.0) dan disimpan oleh service worker untuk luar talian. Fon ini hak cipta KFGQPC dan tidak disimpan dalam repo ini; data glyph halaman berlesen MIT. Susunan baris QCF4 disemak sama dengan data teks untuk kesemua 6236 ayat. Jika fon tidak dapat dimuat, app guna fon HAFS sebagai ganti.
- Ilustrasi rehal dan ikon dilukis khas untuk app ini.

## Mod Suara AI

- Model: [Abdou/quran-asr-small](https://huggingface.co/Abdou/quran-asr-small) (Conformer-CTC, 33 juta parameter, lesen MIT), versi ONNX int8, revisi dikunci dalam `asr-worker.js`. Dijalankan dengan [onnxruntime-web](https://github.com/microsoft/onnxruntime) 1.20.1. Ciri audio (log-mel) dan nyahkod CTC ditulis sendiri dalam `ctc-core.js`.
- Model ini kecil dan bukan jenis "tulis ayat penuh" seperti Whisper, jadi ia disemak beberapa kali sesaat pada potongan audio pendek. Perkataan muncul hampir serta-merta semasa membaca.
- Muat turun sekali kira-kira 48 MB (model 36 MB + enjin ONNX 12 MB), disimpan dalam Cache Storage pelayar, kemudian berfungsi tanpa internet. Audio diproses dalam telefon sahaja, tiada pelayan.
- iOS mungkin memadam data laman web yang lama tidak dibuka. Tambah app ke Skrin Utama supaya model kekal tersimpan.
