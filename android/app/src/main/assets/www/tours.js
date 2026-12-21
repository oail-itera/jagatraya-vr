/*
 * Data mode Tour jagatraya VR.
 * Copyright (c) 2026 Tim JagatRaya VR. GNU AGPL v3.
 *
 * Setiap perhentian (stop) punya salah satu:
 *   obj   : nama objek di engine (mis. 'NAME Mars', 'CON western Leo')
 *   radec : [RA, Dec] dalam derajat (J2000), untuk arah yang bukan objek
 * atau tidak punya target sama sekali (kartu pembuka/penutup).
 * r     : radius "ditemukan" dalam derajat (bawaan 5°).
 * zoom  : true = setelah ditemukan, objek diperbesar (teropong di VR).
 * zf    : bagian lingkaran teropong yang diisi piringan objek (bawaan 0,6).
 * zfov  : medan pandang teropong dalam derajat (untuk rasi dan daerah Bima Sakti).
 * hold  : lama minimal (detik) sebelum lanjut ke objek berikutnya.
 */
window.TOURS = {
  zodiak: {
    title: 'Tour Zodiak',
    desc: '12 rasi bintang yang dilintasi Matahari sepanjang tahun',
    stops: [
      { title: 'Tour Zodiak',
        body: 'Zodiak adalah rasi-rasi bintang di sepanjang ekliptika, jalur yang dilalui Matahari di langit selama setahun. Ikuti panah di sekitar titik bidik untuk menemukan tiap rasi.' },
      { title: 'Aries', sub: 'Domba Jantan', obj: 'CON western Ari', r: 12, zoom: true, zfov: 32, hold: 10,
        body: 'Rasi kecil dengan bintang terterang Hamal. Dulu titik musim semi (vernal equinox) berada di sini, sehingga disebut "Titik Aries". Akibat presesi, titik itu kini sudah bergeser ke Pisces.' },
      { title: 'Taurus', sub: 'Banteng', obj: 'CON western Tau', r: 12, zoom: true, zfov: 40, hold: 10,
        body: 'Mata sang banteng adalah Aldebaran, raksasa merah jingga. Di dekatnya ada gugus Hyades dan gugus Pleiades yang di Nusantara dikenal sebagai Lintang Kartika atau Bintang Tujuh.' },
      { title: 'Gemini', sub: 'Si Kembar', obj: 'CON western Gem', r: 12, zoom: true, zfov: 38, hold: 10,
        body: 'Dua bintang terangnya, Castor dan Pollux, menandai kepala si kembar. Pollux sedikit lebih terang dan berwarna jingga.' },
      { title: 'Cancer', sub: 'Kepiting', obj: 'CON western Cnc', r: 12, zoom: true, zfov: 30, hold: 10,
        body: 'Rasi zodiak paling redup. Di tengahnya ada gugus bintang Praesepe (M44) atau "Sarang Lebah" yang tampak seperti bercak kabut di langit gelap.' },
      { title: 'Leo', sub: 'Singa', obj: 'CON western Leo', r: 12, zoom: true, zfov: 45, hold: 10,
        body: 'Mudah dikenali dari pola "tanda tanya terbalik" yang membentuk kepala singa. Bintang terangnya Regulus, hampir tepat di ekliptika.' },
      { title: 'Virgo', sub: 'Gadis', obj: 'CON western Vir', r: 14, zoom: true, zfov: 55, hold: 10,
        body: 'Rasi zodiak terbesar. Bintang terangnya Spica yang kebiruan. Ke arah Virgo terdapat Gugus Galaksi Virgo dengan lebih dari seribu galaksi.' },
      { title: 'Libra', sub: 'Timbangan', obj: 'CON western Lib', r: 12, zoom: true, zfov: 35, hold: 10,
        body: 'Satu-satunya zodiak yang berupa benda, bukan makhluk. Dahulu bintang-bintangnya dianggap capit Kalajengking, sesuai nama bintang Zubenelgenubi ("capit selatan").' },
      { title: 'Scorpius', sub: 'Kalajengking', obj: 'CON western Sco', r: 12, zoom: true, zfov: 45, hold: 10,
        body: 'Jantungnya adalah Antares, raksasa merah yang namanya berarti "saingan Mars". Di antara Scorpius dan Sagittarius, Matahari juga melintasi Ophiuchus (Pembawa Ular) selama sekitar 18 hari.' },
      { title: 'Sagittarius', sub: 'Pemanah', obj: 'CON western Sgr', r: 12, zoom: true, zfov: 45, hold: 10,
        body: 'Bintang-bintang utamanya membentuk asterisme "teko". Ke arah Sagittarius terletak pusat galaksi Bima Sakti, sehingga daerah ini kaya nebula dan gugus bintang.' },
      { title: 'Capricornus', sub: 'Kambing Laut', obj: 'CON western Cap', r: 12, zoom: true, zfov: 38, hold: 10,
        body: 'Rasi redup berbentuk segitiga lebar. Bintang terangnya Deneb Algedi, yang berarti "ekor kambing".' },
      { title: 'Aquarius', sub: 'Pembawa Air', obj: 'CON western Aqr', r: 14, zoom: true, zfov: 50, hold: 10,
        body: 'Rasi besar namun redup. Dari arah Aquarius muncul hujan meteor Eta Aquarids setiap awal Mei, berasal dari serpihan komet Halley.' },
      { title: 'Pisces', sub: 'Ikan', obj: 'CON western Psc', r: 14, zoom: true, zfov: 50, hold: 10,
        body: 'Rasi panjang dan redup berbentuk dua ikan yang terikat tali. Titik musim semi (vernal equinox) saat ini berada di Pisces.' },
      { title: 'Tour selesai',
        body: 'Anda sudah menjelajahi ke-12 rasi zodiak.' },
    ],
  },

  planet: {
    title: 'Tour Planet-Planet',
    desc: 'Bulan dan tujuh planet di tata surya kita',
    stops: [
      { title: 'Tour Planet-Planet',
        body: 'Planet berpindah posisi dari hari ke hari, jadi posisinya dihitung sesuai waktu dan lokasi Anda sekarang. Ikuti panah untuk menemukannya.' },
      { title: 'Bulan', sub: 'Satelit alami Bumi', obj: 'NAME Moon', r: 5, zoom: true, zf: 0.75, hold: 10,
        body: 'Berjarak rata-rata sekitar 384.400 km. Bulan selalu menghadapkan sisi yang sama ke Bumi karena kala rotasinya sama dengan kala revolusinya.' },
      { title: 'Merkurius', sub: 'Planet terdekat dari Matahari', obj: 'NAME Mercury', zoom: true, hold: 10,
        body: 'Mengelilingi Matahari hanya dalam 88 hari. Karena selalu dekat Matahari, Merkurius hanya bisa dilihat sebentar saat senja atau fajar.' },
      { title: 'Venus', sub: 'Bintang Kejora', obj: 'NAME Venus', zoom: true, hold: 10,
        body: 'Benda paling terang di langit malam setelah Bulan, dikenal sebagai Bintang Kejora atau Bintang Timur. Atmosfernya yang tebal membuat permukaannya sekitar 460 °C, terpanas di tata surya.' },
      { title: 'Mars', sub: 'Planet Merah', obj: 'NAME Mars', zoom: true, hold: 10,
        body: 'Warnanya berasal dari oksida besi (karat) di permukaannya. Mars memiliki Olympus Mons, gunung berapi terbesar yang diketahui di tata surya.' },
      { title: 'Jupiter', sub: 'Planet terbesar', obj: 'NAME Jupiter', zoom: true, hold: 10,
        body: 'Raksasa gas dengan Bintik Merah Besar, badai yang lebih besar dari Bumi. Dengan binokuler, Anda bisa melihat empat satelit Galileo di sampingnya.' },
      { title: 'Saturnus', sub: 'Planet bercincin', obj: 'NAME Saturn', zoom: true, zf: 0.3, hold: 10,
        body: 'Cincinnya tersusun dari bongkahan es dan batuan, dan sudah terlihat dengan teleskop kecil. Kerapatan rata-rata Saturnus lebih rendah daripada air.' },
      { title: 'Uranus', sub: 'Raksasa es', obj: 'NAME Uranus', zoom: true, hold: 10,
        body: 'Sangat redup, di batas penglihatan mata telanjang. Sumbu rotasinya miring sekitar 98°, sehingga Uranus seolah berputar sambil "rebahan". Ditemukan William Herschel pada 1781.' },
      { title: 'Neptunus', sub: 'Planet terjauh', obj: 'NAME Neptune', zoom: true, hold: 10,
        body: 'Perlu binokuler atau teleskop untuk melihatnya. Neptunus ditemukan pada 1846 berkat perhitungan matematika dari gangguan orbit Uranus. Anginnya termasuk yang tercepat di tata surya.' },
      { title: 'Tour selesai',
        body: 'Anda sudah mengunjungi Bulan dan tujuh planet.' },
    ],
  },

  milkyway: {
    title: 'Tour Bima Sakti',
    desc: 'Pusat galaksi, awan bintang, dan tetangga galaksi kita',
    stops: [
      { title: 'Tour Bima Sakti',
        body: 'Bima Sakti adalah galaksi kita. Pita cahayanya di langit berasal dari ratusan miliar bintang di piringan galaksi. Paling indah dilihat dari tempat yang gelap, jauh dari lampu kota.' },
      { title: 'Pusat Galaksi', sub: 'Arah Sagittarius A*', radec: [266.417, -29.008], r: 6, zoom: true, zfov: 22, hold: 10,
        body: 'Sekitar 26.000 tahun cahaya dari kita. Di pusatnya ada lubang hitam supermasif Sagittarius A* dengan massa sekitar 4 juta kali Matahari. Debu antarbintang menghalangi cahayanya dari pandangan mata.' },
      { title: 'Awan Bintang Sagitarius Kecil', sub: 'M24', radec: [274.2, -18.5], r: 6, zoom: true, zfov: 22, hold: 10,
        body: 'Bagian piringan Bima Sakti yang terlihat melalui "jendela" di antara awan debu. Ribuan bintang tampak berkerumun rapat di area ini.' },
      { title: 'Awan Bintang Scutum', sub: 'Dekat gugus M11', radec: [282.8, -6.3], r: 7, zoom: true, zfov: 22, hold: 10,
        body: 'Salah satu bagian Bima Sakti paling terang di luar arah pusat galaksi. Di dalamnya ada gugus Bebek Liar (M11).' },
      { title: 'Celah Besar Cygnus', sub: 'Great Rift', radec: [310.4, 45.3], r: 8, zoom: true, zfov: 22, hold: 10,
        body: 'Jalur gelap yang membelah Bima Sakti dari Cygnus hingga Sagittarius. Celah ini bukan ruang kosong, melainkan awan debu tebal yang menutupi cahaya bintang di belakangnya.' },
      { title: 'Anti-pusat Galaksi', sub: 'Perbatasan Auriga dan Taurus', radec: [86.4, 28.9], r: 8, zoom: true, zfov: 22, hold: 10,
        body: 'Arah yang berlawanan dengan pusat galaksi. Di sini kita memandang ke tepi luar piringan, sehingga Bima Sakti tampak lebih tipis dan redup.' },
      { title: 'Nebula Carina', sub: 'Rumah bintang Eta Carinae', radec: [161.3, -59.7], r: 6, zoom: true, zfov: 22, hold: 10,
        body: 'Nebula besar dan terang di langit selatan, lebih besar dari Nebula Orion. Di dalamnya ada Eta Carinae, bintang raksasa yang suatu saat bisa meledak sebagai supernova.' },
      { title: 'Kantong Batu Bara', sub: 'Coalsack, dekat Rasi Pari', radec: [192.5, -62.5], r: 6, zoom: true, zfov: 22, hold: 10,
        body: 'Nebula gelap di samping Rasi Pari (Crux), yang di Jawa dikenal sebagai Gubuk Penceng. Awan debu ini menutupi cahaya Bima Sakti di belakangnya.' },
      { title: 'Awan Magellan Besar', sub: 'Galaksi tetangga', radec: [80.9, -69.8], r: 7, zoom: true, zfov: 22, hold: 10,
        body: 'Galaksi satelit Bima Sakti, sekitar 160.000 tahun cahaya dari kita. Dari langit gelap ia tampak seperti potongan awan yang terlepas dari Bima Sakti.' },
      { title: 'Awan Magellan Kecil', sub: 'Galaksi tetangga', radec: [13.2, -72.8], r: 7, zoom: true, zfov: 22, hold: 10,
        body: 'Galaksi kerdil sekitar 200.000 tahun cahaya dari kita. Bersama Awan Magellan Besar, keduanya hanya terlihat dari belahan bumi selatan dan daerah tropis seperti Indonesia.' },
      { title: 'Tour selesai',
        body: 'Anda sudah berkeliling Bima Sakti.' },
    ],
  },
};
