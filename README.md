# Shafawi

Web app minimalis untuk menguji hafazan Quran sendiri (tebuk ayat) dan mencatat ayat yang lemah.

Pautan app: https://zulfikarair5-ops.github.io/Shafawi/
Direka untuk iPhone (Safari), boleh ditambah ke Skrin Utama dan berfungsi tanpa internet selepas dibuka kali pertama.

## Ciri

- **Tebuk ayat**: 5 mod (rawak 30 juzuk, juzuk, surah, julat muka surat, dari nota). Papar ayat, buka ayat sebelum/seterusnya, kemudian kenal pasti kedudukan ayat (kiri/kanan, atas/bawah) dalam Mushaf Madinah. Skrin jawapan papar muka surat penuh 15 baris dengan ayat soalan berwarna.
- **Catatan Muraja'ah** (nota ayat lemah): surah, ayat, kategori (Ayat Mutasyabihat, Perkataan, Kepala ayat, Kepala muka surat), catatan. Library dengan tab Aktif/Selesai/Semua, 5 kotak ulangan (5 ulangan = selesai), padam, sandaran eksport/import fail JSON.
- Mod gelap (ikut iPhone, atau tukar dengan butang).

## Struktur

| Fail | Isi |
|---|---|
| `index.html` | Kerangka halaman |
| `styles.css` | Gaya Emerald Noir: mod gelap hijau zamrud + emas, mod cerah putih hangat + taupe + coklat gelap, corak khatam |
| `app.js` | Semua logik app, tanpa framework |
| `sw.js` | Service worker untuk mod luar talian |
| `manifest.webmanifest`, `icons/` | Ikon dan tetapan Skrin Utama |
| `data/quran.json` | Teks Rasm Uthmani + susun atur muka surat, baris, ayat, juzuk |
| `data/mushaf.json` | Kod glyph setiap baris untuk fon QCF V1 (paparan mushaf, susunan 1405H) |
| `data/qcf1/` | Fon muka surat KFGQPC QCF V1 (`QCF_P001`–`QCF_P604`) |
| `data/hafs.ttf` | Fon KFGQPC HAFS Uthmanic Script |
| `scripts/build_qcf1.py` | Jana `data/mushaf.json` (QCF V1, susunan 1405H) dan kemas kini baris/muka surat dalam `data/quran.json` |
| `scripts/build_qcf.py` | (lama) Jana `data/mushaf.json` daripada pakej `quran-qcf4` (susunan 1441H) |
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
- Paparan muka surat mushaf menggunakan fon KFGQPC QCF V1 (Mushaf Madinah 1405H, sama susunan dengan kebanyakan mushaf cetakan dan app Muslim), daripada [qpc-fonts](https://github.com/mustafa0x/qpc-fonts) (fail woff2 asal, tidak diubah), dihoskan dalam `data/qcf1/` dan disimpan oleh service worker untuk luar talian. Fon ini hak cipta KFGQPC, percuma untuk diguna. Pecahan baris 1405H daripada pakej npm `quran-madina-html` 2.2.2. Susun atur baris dan muka surat dalam `data/quran.json` dijana semula ikut 1405H supaya jawapan kedudukan sama dengan paparan. Bingkai nama surah guna fon QCF4 QBSML (jsDelivr, `quran-qcf4` 1.1.0). Jika fon tidak dapat dimuat, app guna fon HAFS sebagai ganti.
- Ilustrasi rehal dan ikon dilukis khas untuk app ini.
