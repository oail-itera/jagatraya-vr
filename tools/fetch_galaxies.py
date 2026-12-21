#!/usr/bin/env python3
"""
Unduh citra galaksi untuk Tour Galaksi jagatraya VR.

Citra diambil dari layanan hips2fits CDS (Strasbourg): cuplikan survei langit
Pan-STARRS DR1 (langit utara) atau DSS2 berwarna (langit selatan), proyeksi TAN,
utara di atas dan timur di kiri, sesuai posisi dan medan pandang di tours.js.

Jalankan dari folder repositori (misalnya di GitHub Codespaces):
    python3 tools/fetch_galaxies.py
Hasil: www/skydata/galaxies/*.jpg
Copyright (c) 2026 Tim JagatRaya VR. GNU AGPL v3.
"""
import io, json, os, re, subprocess, sys, time, urllib.parse, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
OUT = os.path.join(ROOT, 'www', 'skydata', 'galaxies')
PS1 = 'CDS/P/PanSTARRS/DR1/color-z-zg-g'
DSS = 'CDS/P/DSS2/color'
SIZE = 2048

def stops():
    js = open(os.path.join(ROOT, 'www', 'tours.js'), encoding='utf-8').read()
    out = []
    for m in re.finditer(r"radec: \[([-\d.]+), ([-\d.]+)\][^{}]*?img: \{ file: '([^']+)', fov: ([\d.]+) \}", js):
        out.append((m.group(3), float(m.group(1)), float(m.group(2)), float(m.group(4))))
    return out

def fetch(name, ra, dec, fov):
    hips = PS1 if dec > -28 else DSS
    q = dict(hips=hips, width=SIZE, height=SIZE, fov=fov, projection='TAN', coordsys='icrs',
             rotation_angle=0.0, ra=ra, dec=dec, format='jpg')
    url = 'https://alasky.cds.unistra.fr/hips-image-services/hips2fits?' + urllib.parse.urlencode(q)
    for attempt in range(3):
        try:
            with urllib.request.urlopen(url, timeout=120) as r:
                data = r.read()
            if len(data) < 5000:
                raise RuntimeError('citra terlalu kecil (%d byte)' % len(data))
            open(os.path.join(OUT, name), 'wb').write(data)
            return hips, len(data)
        except Exception as e:
            print('  gagal (%s), coba lagi...' % e)
            time.sleep(5)
    raise SystemExit('Gagal mengunduh ' + name)

def main():
    os.makedirs(OUT, exist_ok=True)
    lst = stops()
    if not lst:
        raise SystemExit('Tidak ada perhentian dengan img di tours.js')
    credits = []
    for name, ra, dec, fov in lst:
        print('%-12s RA %8.4f  Dec %+8.4f  FOV %.2f°' % (name, ra, dec, fov))
        hips, n = fetch(name, ra, dec, fov)
        print('  OK  %s  (%d KB)' % (hips, n // 1024))
        credits.append({'file': name, 'survey': hips, 'ra': ra, 'dec': dec, 'fov_deg': fov})
    json.dump(credits, open(os.path.join(OUT, 'sources.json'), 'w'), indent=1)
    print('\nSelesai. Salin juga ke android/app/src/main/assets/www/skydata/galaxies/ (Actions melakukannya otomatis).')

if __name__ == '__main__':
    main()
