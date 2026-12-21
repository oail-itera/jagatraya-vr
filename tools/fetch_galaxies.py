#!/usr/bin/env python3
"""
Unduh citra survei langit untuk teropong di mode Tour jagatraya VR
(Tour Galaksi, Tour Nebula, dan tour lain yang memakai `img` di tours.js).

Citra diambil dari layanan hips2fits CDS (Strasbourg): proyeksi TAN, utara di
atas dan timur di kiri, sesuai posisi (radec) dan medan pandang (img.fov) di
tours.js. Survei dicoba berurutan dari yang paling bagus; bila objek tidak
tercakup (ada daerah kosong hitam ATAU putih), skrip pindah ke survei berikutnya:
  Semua objek: DSS2 berwarna (mulus, mencakup seluruh langit)
DESI Legacy DR10 dan DECaPS TIDAK dipakai otomatis: lewat hips2fits keduanya
berpetak-petak dan memberi citra putih polos di luar cakupan. Tetap bisa
dipakai manual lewat img.hips atau dibandingkan dengan --compare.
Bisa dipaksa per objek lewat img.hips (string, atau daftar dipisah '|').

Pemakaian (dari folder repositori, misalnya di GitHub Codespaces):
    python3 tools/fetch_galaxies.py              # unduh yang belum ada
    python3 tools/fetch_galaxies.py --force      # unduh ulang semua
    python3 tools/fetch_galaxies.py --only m42.jpg,m45.jpg --force
    python3 tools/fetch_galaxies.py --list       # tampilkan daftar saja
    python3 tools/fetch_galaxies.py --compare ngc253.jpg
        # unduh versi dari SEMUA survei ke www/skydata/_compare/ untuk dibandingkan

Contoh survei lain untuk img.hips: 'CDS/P/DSS2/color',
'CDS/P/PanSTARRS/DR1/color-z-zg-g', 'CDS/P/DESI-Legacy-Surveys/DR10/color',
'CDS/P/2MASS/color' (inframerah), 'CDS/P/Mellinger/color' (medan sangat lebar).

Copyright (c) 2026 Tim JagatRaya VR. GNU AGPL v3.
"""
import argparse, json, os, re, time, urllib.parse, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SKY = os.path.join(ROOT, 'www', 'skydata')
PS1 = 'CDS/P/PanSTARRS/DR1/color-z-zg-g'
DSS = 'CDS/P/DSS2/color'
LEGACY = 'CDS/P/DESI-Legacy-Surveys/DR10/color'
DECAPS = 'CDS/P/DECaPS/DR2/color'
SIZE = 2048

def default_chain(dec, d='galaxies'):
    return [DSS]

def coverage_ok(data):
    """True bila citra tidak punya daerah kosong: blok hitam pekat atau putih polos
    (hips2fits mengisi daerah di luar cakupan survei dengan hitam atau putih)."""
    try:
        from PIL import Image
        import io
    except ImportError:
        return len(data) > 100000  # tanpa Pillow: tebakan kasar dari ukuran file
    im = Image.open(io.BytesIO(data)).convert('L').resize((256, 256))
    px = im.load()
    empty = 0
    for by in range(0, 256, 8):
        for bx in range(0, 256, 8):
            v = [px[x, y] for y in range(by, by + 8) for x in range(bx, bx + 8)]
            if max(v) <= 3 or min(v) >= 252:
                empty += 1
    return empty / 1024.0 < 0.01

def parse_img(txt):
    d = {}
    for k, v in re.findall(r"(\w+):\s*('[^']*'|[-\d.]+)", txt):
        d[k] = v.strip("'") if v.startswith("'") else float(v)
    return d

def stops():
    js = open(os.path.join(ROOT, 'www', 'tours.js'), encoding='utf-8').read()
    out = []
    for m in re.finditer(r"radec: \[([-\d.]+), ([-\d.]+)\][^{}]*?img: \{([^}]*)\}", js):
        img = parse_img(m.group(3))
        ra, dec = float(m.group(1)), float(m.group(2))
        chain = img['hips'].split('|') if img.get('hips') else default_chain(dec, img.get('dir', 'galaxies'))
        out.append(dict(file=img['file'], dir=img.get('dir', 'galaxies'), fov=img['fov'],
                        ra=ra, dec=dec, chain=chain, hips=chain[0]))
    return out

def download(st, hips):
    q = dict(hips=hips, width=SIZE, height=SIZE, fov=st['fov'], projection='TAN',
             coordsys='icrs', rotation_angle=0.0, ra=st['ra'], dec=st['dec'], format='jpg')
    url = 'https://alasky.cds.unistra.fr/hips-image-services/hips2fits?' + urllib.parse.urlencode(q)
    for attempt in range(3):
        try:
            with urllib.request.urlopen(url, timeout=180) as r:
                data = r.read()
            if len(data) < 5000:
                raise RuntimeError('citra terlalu kecil (%d byte)' % len(data))
            return data
        except Exception as e:
            print('    gagal (%s), coba lagi...' % e)
            time.sleep(5)
    return None

def fetch(st):
    """Coba survei sesuai urutan; simpan yang pertama mencakup objek dengan baik."""
    path = os.path.join(SKY, st['dir'], st['file'])
    fallback = None
    for hips in st['chain']:
        print('  mencoba', hips)
        data = download(st, hips)
        if not data:
            continue
        if coverage_ok(data) or len(st['chain']) == 1:
            open(path, 'wb').write(data)
            st['hips'] = hips
            return len(data)
        print('    ada daerah kosong (di luar cakupan), coba survei berikutnya')
        fallback = fallback or (hips, data)
    if fallback:
        st['hips'], data = fallback
        open(path, 'wb').write(data)
        print('  (memakai hasil terbaik yang ada:', st['hips'] + ')')
        return len(data)
    print('  !! GAGAL mengunduh', st['file'])
    return 0

def compare(st):
    d = os.path.join(SKY, '_compare')
    os.makedirs(d, exist_ok=True)
    base = os.path.splitext(st['file'])[0]
    for hips in [LEGACY, PS1, DECAPS, DSS, 'CDS/P/2MASS/color']:
        data = download(st, hips)
        tag = hips.split('/')[2]
        if data:
            fn = os.path.join(d, '%s_%s.jpg' % (base, tag))
            open(fn, 'wb').write(data)
            print('  %-28s -> %s %s' % (hips, fn, '' if coverage_ok(data) else '(ada daerah kosong)'))

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--force', action='store_true', help='unduh ulang walau file sudah ada')
    ap.add_argument('--only', default='', help='daftar nama file dipisah koma')
    ap.add_argument('--list', action='store_true', help='tampilkan daftar saja')
    ap.add_argument('--compare', default='', help='unduh semua versi survei untuk file ini ke _compare/')
    a = ap.parse_args()
    only = set(x.strip() for x in a.only.split(',') if x.strip())
    lst = stops()
    if a.compare:
        for st in lst:
            if st['file'] == a.compare:
                compare(st)
                print('Buka folder www/skydata/_compare/ untuk membandingkan, lalu set img.hips di tours.js.')
                return
        raise SystemExit('File tidak ditemukan di tours.js: ' + a.compare)
    by_dir = {}
    prev = {}
    for d in set(x['dir'] for x in lst):
        try:
            for it in json.load(open(os.path.join(SKY, d, 'sources.json'))):
                prev[it['file']] = it['survey']
        except Exception:
            pass
    for st in lst:
        if only and st['file'] not in only:
            continue
        os.makedirs(os.path.join(SKY, st['dir']), exist_ok=True)
        path = os.path.join(SKY, st['dir'], st['file'])
        tag = '%-9s %-12s RA %8.4f Dec %+8.4f FOV %.2f°  %s' % (st['dir'], st['file'], st['ra'], st['dec'], st['fov'], ' > '.join(x.split('/')[2] for x in st['chain']))
        if a.list:
            print(tag, '(ada)' if os.path.exists(path) else '')
            continue
        if os.path.exists(path) and not a.force:
            print(tag, '-> sudah ada, dilewati')
            old = prev.get(st['file'])
            if old: st['hips'] = old
        else:
            print(tag)
            n = fetch(st)
            if n: print('  OK (%d KB)' % (n // 1024))
        by_dir.setdefault(st['dir'], []).append(
            {'file': st['file'], 'survey': st['hips'], 'ra': st['ra'], 'dec': st['dec'], 'fov_deg': st['fov']})
    if not a.list:
        for d, items in by_dir.items():
            json.dump(items, open(os.path.join(SKY, d, 'sources.json'), 'w'), indent=1)
        print('\nSelesai. (Actions menyalin www/ ke aset Android secara otomatis.)')

if __name__ == '__main__':
    main()
