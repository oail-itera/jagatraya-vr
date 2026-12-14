# Stellarium Web Engine — versi modifikasi untuk jagatraya VR

Folder ini berisi kode sumber Stellarium Web Engine (© Stellarium Labs SRL, GNU AGPL v3.0)
yang dipakai di jagatraya VR, **sudah termasuk modifikasinya**.

- Basis: https://github.com/Stellarium/stellarium-web-engine
  commit `e7ed3c82f3deefc22fc9ad830c0b03f18cfb7c10`
- Folder `apps/web-frontend` dan `apps/test-skydata` dari repositori asli tidak disertakan
  di sini (data langit yang dipakai ada di `../www/skydata`).
- Daftar perubahan lengkap: `../engine-patch.diff`. Ringkasnya:
  - `SConstruct`: penyesuaian untuk emscripten 3.x.
  - `src/core.c`: `core_get_obj_at` diekspor ke JavaScript.
  - `src/js/obj.js`: fungsi `getObjAt()`.
  - `src/js/canvas.js`: `Module.renderHook` untuk mode Cardboard.

Build:

```bash
cd engine
emscons scons -j4 mode=release werror=0
cp build/stellarium-web-engine.js build/stellarium-web-engine.wasm ../www/js/
```
