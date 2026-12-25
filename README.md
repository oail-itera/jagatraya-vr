# jagatraya VR

Planetarium untuk Google Cardboard di Android. Dibangun di atas
[Stellarium Web Engine](https://github.com/Stellarium/stellarium-web-engine) (C → WebAssembly, WebGL)
yang dimodifikasi.

Dibuat oleh Tim JagatRaya VR di Observatorium Astronomi Itera Lampung, Institut Teknologi Sumatera,
dengan bantuan Claude Opus 5.5 (Anthropic).

## Lisensi

jagatraya VR adalah perangkat lunak bebas: Anda boleh menyebarkan dan/atau mengubahnya
menurut ketentuan **GNU Affero General Public License versi 3** (lihat [`LICENSE`](LICENSE)).
Aplikasi ini diberikan **tanpa jaminan apa pun**.

- Stellarium Web Engine © Stellarium Labs SRL, GNU AGPL v3.0. Versi termodifikasi ada di folder
  [`engine/`](engine/), dengan daftar perubahan di [`engine-patch.diff`](engine-patch.diff)
  dan [`engine/MODIFIED.md`](engine/MODIFIED.md).
- Komponen dan data pihak ketiga lain beserta lisensinya: [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).
  Teks lisensi lengkap ada di [`www/licenses/`](www/licenses/), dan juga bisa dibuka di dalam aplikasi
  (Beranda → kartu Tentang → Atribusi & lisensi open source).
- "Stellarium" adalah nama proyek aslinya. jagatraya VR adalah proyek terpisah dan tidak berafiliasi
  dengan Stellarium Labs.

## Isi repositori

| Folder / file | Isi |
|---|---|
| `www/` | Aplikasi web (engine hasil build, mode Cardboard, data langit, teks lisensi) |
| `android/` | Proyek Android Studio (WebView). `www/` disalin ke `app/src/main/assets/www` |
| `engine/` | Kode sumber Stellarium Web Engine yang sudah dimodifikasi |
| `engine-patch.diff` | Perubahan terhadap engine asli |
| `.github/workflows/build-apk.yml` | Build APK otomatis di GitHub Actions |

## Build APK

**Android Studio:** buka folder `android/`, tunggu Gradle sync, lalu Run ▶ atau
*Build > Build APK(s)*. Kalau `www/` diubah, salin ulang ke `android/app/src/main/assets/www/`.

**GitHub Actions:** setiap *push* otomatis membuat APK debug. Unduh dari tab
*Actions* → run terakhir → *Artifacts*.

## Build ulang engine (opsional)

Butuh emscripten dan scons (prototipe ini memakai emscripten 3.1.6):

```bash
cd engine
emscons scons -j4 mode=release werror=0
cp build/stellarium-web-engine.js build/stellarium-web-engine.wasm ../www/js/
```

## Cara kerja mode Cardboard

1. Engine merender langit sekali, seukuran satu mata. Bintang berada di "tak hingga",
   jadi gambar mata kiri dan kanan praktis identik.
2. Hasilnya digambar ke dua sisi layar lewat shader distorsi *barrel* (k1, k2).
3. Arah pandang dari sensor. Bawaannya mode **gabungan**: game rotation vector untuk gerakan,
   ditambah akselerometer + kompas untuk arah utara.
4. Titik bidik di tengah. Tatap objek 1,5 detik atau tekan tombol Cardboard untuk memilih.

## Mode Tour

Menu **Tour langit** berisi tour Zodiak (12 rasi), Planet-Planet (Bulan dan 7 planet), dan Bima Sakti
(9 tempat menarik). Pengguna dipandu oleh lingkaran berpanah di sekitar titik bidik menuju tiap objek
sesuai waktu dan lokasi saat itu. Setelah ditemukan, muncul kartu penjelasan. Di mode Cardboard tour berjalan otomatis: hitung mundur
15 detik sebelum mulai dan 5 detik ke objek berikutnya (bisa diatur di menu). Data tour ada di `www/tours.js`.

Tata letak saat tour: di **layar biasa**, langit menempati 60% kiri layar (objek tepat di tengahnya) dan
kartu keterangan 40% kanan; saat HP tegak, langit di atas dan kartu di bawah. Di **mode Cardboard**,
teropong (zoom) ada di kiri tengah dan panel keterangan di kanan tengah tiap mata, dekat pusat lensa
supaya teks tidak terpotong di tepi.

Di Tour Planet-Planet, setelah objek ditemukan muncul **teropong**: lingkaran di tengah pandangan
yang memperbesar Bulan atau planet dengan tekstur aslinya (Solar System Scope, CC BY 4.0), lengkap
dengan fase dan cincin Saturnus. Tekstur planet ada di `www/skydata/surveys/sso/` dalam format HiPS.
Teropong juga dipakai di Tour Zodiak (menampilkan ilustrasi rasi) dan Tour Bima Sakti.

**Suara penjelasan:** setiap objek dinarasikan dalam bahasa Indonesia memakai Text-to-Speech bawaan
Android (di browser: Web Speech API). Hitung mundur ditahan sampai narasi selesai. Bisa dimatikan dan
diatur kecepatannya di kartu Tour & suara.

**Tour Galaksi** (10 galaksi) dan **Tour Nebula** (14 nebula dan gugus) memakai citra survei langit (Digitized Sky Survey 2 berwarna) yang ditempel
di teropong sesuai arah utara dan skalanya. Citra diunduh sekali dengan:

    python3 tools/fetch_galaxies.py

(misalnya di GitHub Codespaces), lalu di-commit ke `www/skydata/galaxies/` dan `www/skydata/nebulae/`.
Survei bisa diganti per objek lewat `img.hips` di `www/tours.js` (lihat `python3 tools/fetch_galaxies.py --help`).

## Penyetelan lensa

Kartu **Lensa Cardboard** (dengan pratinjau langsung: mata kiri tampil di sisi kiri, slider di sisi kanan): k1/k2 (kekuatan distorsi), skala tampilan, geser pusat lensa
(kalau titik bidik terlihat dobel), dan kualitas render (turunkan kalau HP berat).
