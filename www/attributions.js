/*
 * Daftar atribusi pihak ketiga untuk jagatraya VR.
 * Setiap entri: nama, pemegang hak cipta, lisensi, tautan, dan (bila ada)
 * berkas teks lisensi lengkap di folder licenses/.
 */
// Alamat repositori kode sumber jagatraya VR (wajib AGPL: pengguna harus bisa
// mendapatkan kode sumber versi yang mereka pakai). Ganti sesuai repositori Anda.
window.APP_SOURCE_URL = 'https://github.com/oail-itera/jagatraya-vr';
window.APP_AUTHOR = 'Tim JagatRaya VR';

window.ATTRIBUTIONS = [
  {
    group: 'Mesin planetarium',
    items: [
      {
        name: 'Stellarium Web Engine',
        by: '© Stellarium Labs SRL',
        license: 'GNU AGPL v3.0', file: 'agpl-3.0',
        url: 'https://github.com/Stellarium/stellarium-web-engine',
        note: 'Dimodifikasi untuk jagatraya VR (mode Cardboard, seleksi lewat tatapan). Perubahan tercatat di engine-patch.diff.',
      },
    ],
  },
  {
    group: 'Pustaka di dalam engine',
    items: [
      { name: 'ERFA (Essential Routines for Fundamental Astronomy)', by: '© 2013–2020 NumFOCUS Foundation. Diturunkan, dengan izin, dari pustaka IAU SOFA.',
        license: 'BSD 3-Clause', file: 'erfa', url: 'https://github.com/liberfa/erfa' },
      { name: 'inih', by: '© 2009–2020 Ben Hoyt',
        license: 'BSD 3-Clause', file: 'inih', url: 'https://github.com/benhoyt/inih' },
      { name: 'json-parser', by: '© 2012–2014 James McLaughlin et al.',
        license: 'BSD 2-Clause', file: 'json-parser', url: 'https://github.com/json-parser/json-parser' },
      { name: 'json-builder', by: '© 2014 James McLaughlin',
        license: 'BSD 2-Clause', file: 'json-builder', url: 'https://github.com/json-parser/json-builder' },
      { name: 'libtess2', by: '© Silicon Graphics, Inc.; adaptasi oleh Mikko Mononen',
        license: 'SGI Free Software License B 2.0', file: 'libtess2', url: 'https://github.com/memononen/libtess2' },
      { name: 'MD4C', by: '© 2016–2020 Martin Mitáš',
        license: 'MIT', file: 'md4c', url: 'https://github.com/mity/md4c' },
      { name: 'NanoVG', by: '© 2013 Mikko Mononen',
        license: 'zlib', file: 'nanovg', url: 'https://github.com/memononen/nanovg' },
      { name: 'FontStash', by: '© 2009–2013 Mikko Mononen; © 2008–2010 Bjoern Hoehrmann',
        license: 'zlib', file: 'fontstash', url: 'https://github.com/memononen/fontstash' },
      { name: 'SGP4', by: 'David A. Vallado, Paul Crawford, Richard Hujsak, T.S. Kelso',
        license: 'Kode pendamping "Fundamentals of Astrodynamics and Applications", didistribusikan bebas', file: 'sgp4',
        url: 'https://celestrak.org' },
      { name: 'stb (stb_image, stb_truetype, dll.)', by: 'Sean Barrett',
        license: 'MIT / Public Domain', file: 'stb', url: 'https://github.com/nothings/stb' },
      { name: 'uthash', by: '© 2003–2021 Troy D. Hanson',
        license: 'BSD 1-Clause', file: 'uthash', url: 'https://troydhanson.github.io/uthash/' },
      { name: 'libwebp', by: '© 2010 Google Inc.',
        license: 'BSD 3-Clause', file: 'libwebp', url: 'https://chromium.googlesource.com/webm/libwebp' },
      { name: 'zlib', by: '© 1995–2017 Jean-loup Gailly dan Mark Adler',
        license: 'zlib', file: 'zlib', url: 'https://zlib.net' },
      { name: 'Emscripten (runtime JavaScript)', by: '© Emscripten authors',
        license: 'MIT / University of Illinois NCSA', file: 'emscripten', url: 'https://emscripten.org' },
    ],
  },
  {
    group: 'Aplikasi Android',
    items: [
      { name: 'AndroidX WebKit', by: '© The Android Open Source Project',
        license: 'Apache License 2.0', file: 'apache-2.0', url: 'https://developer.android.com/jetpack/androidx/releases/webkit' },
      { name: 'Kotlin Standard Library', by: '© JetBrains s.r.o. dan kontributor Kotlin',
        license: 'Apache License 2.0', file: 'apache-2.0', url: 'https://kotlinlang.org' },
    ],
  },
  {
    group: 'Huruf',
    items: [
      { name: 'Roboto', by: '© Google',
        license: 'Apache License 2.0', file: 'apache-2.0', url: 'https://fonts.google.com/specimen/Roboto' },
    ],
  },
  {
    group: 'Data langit',
    items: [
      { name: 'Katalog bintang, objek langit dalam (DSO), Bima Sakti, tekstur Matahari, dan lanskap Guéreins',
        by: 'Data contoh Stellarium Web Engine — © Stellarium Labs SRL dan tim Stellarium',
        license: 'Didistribusikan bersama Stellarium Web Engine', url: 'https://github.com/Stellarium/stellarium-web-engine' },
      { name: 'Tekstur Merkurius, Mars, Jupiter, Saturnus, Uranus, dan Neptunus',
        by: '© 2010–2017 Solar System Scope (salinan berukuran 1638×819 dari contoh Qt 3D); diubah ke format HiPS oleh Tim JagatRaya VR',
        license: 'CC BY 4.0', url: 'https://www.solarsystemscope.com/textures/' },
      { name: 'Citra galaksi/nebula: DESI Legacy Imaging Surveys DR10',
        by: 'The Legacy Surveys (DECaLS, BASS, MzLS, dan data DECam lain) — NSF NOIRLab, Lawrence Berkeley National Laboratory, dan mitra; HiPS oleh CDS',
        license: 'Data publik dengan pencantuman sumber', url: 'https://www.legacysurvey.org/acknowledgment/' },
      { name: 'Citra nebula: DECaPS DR2 (bidang galaksi selatan)',
        by: 'DECam Plane Survey (Schlafly dkk. 2018; Saydjari dkk. 2023) — NSF NOIRLab/CTIO; HiPS oleh CDS',
        license: 'Data publik dengan pencantuman sumber', url: 'https://decaps.skymaps.info' },
      { name: 'Citra galaksi/nebula: Pan-STARRS1',
        by: 'Pan-STARRS1 Surveys (PS1) dan PS1 public science archive — Institute for Astronomy, University of Hawaii, dan mitra; HiPS oleh CDS',
        license: 'Data publik dengan pencantuman sumber', url: 'https://panstarrs.stsci.edu' },
      { name: 'Citra galaksi/nebula: Digitized Sky Survey 2 berwarna',
        by: 'The Digitized Sky Surveys were produced at the Space Telescope Science Institute under U.S. Government grant NAG W-2166; © AURA/STScI. HiPS berwarna oleh CDS',
        license: 'Penggunaan non-komersial dengan pencantuman sumber', url: 'https://archive.stsci.edu/dss/' },
      { name: 'Layanan hips2fits', by: 'CDS, Strasbourg Astronomical Observatory, France',
        license: 'Dipakai untuk membuat cuplikan citra galaksi', url: 'https://alasky.cds.unistra.fr/hips-image-services/hips2fits' },
      { name: 'Tekstur awan Venus', by: 'Dibuat secara prosedural oleh Tim JagatRaya VR',
        license: 'GNU AGPL v3.0 (bagian dari jagatraya VR)' },
      { name: 'Tekstur Bulan', by: 'Oleg Pluton (Helleformer), dari data NASA (domain publik)',
        license: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' },
      { name: 'Budaya langit Barat — garis dan nama rasi', by: 'Tim Stellarium',
        license: 'CC BY-SA', url: 'https://creativecommons.org/licenses/by-sa/4.0/' },
      { name: 'Budaya langit Barat — ilustrasi rasi', by: 'Johan Meuris',
        license: 'Free Art License', url: 'https://artlibre.org/licence/lal/en/' },
    ],
  },
  {
    group: 'Logo',
    items: [
      { name: 'Logo jagatraya VR', by: '© 2026 Tim JagatRaya VR', license: 'Hak cipta pengembang' },
    ],
  },
];
