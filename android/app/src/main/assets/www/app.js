/*
 * jagatraya VR — lapisan Cardboard untuk Stellarium Web Engine.
 * Copyright (c) 2026 Tim JagatRaya VR.
 * Dilisensikan di bawah GNU AGPL v3 (lihat LICENSE).
 *
 * Ide utama: bintang berada di "tak hingga", jadi gambar mata kiri dan kanan
 * praktis identik. Engine cukup merender SEKALI (seukuran satu mata) lalu
 * hasilnya disalin ke dua sisi layar dengan shader distorsi lensa (barrel).
 */
(function () {
  'use strict';

  // ---------------------------------------------------------------- setelan
  const DEFAULTS = {
    k1: 0.34, k2: 0.55,          // distorsi lensa (Cardboard v2)
    viewScale: 1.0,              // skala tampilan per mata
    lensOffset: 0.0,             // geser pusat lensa ke arah tengah layar
    renderScale: Math.min(window.devicePixelRatio || 1, 2),
    yawOffsetDeg: 0,             // koreksi utara
    timeOffsetH: 0,
    lines: true, art: false, names: true, atmosphere: true, landscape: true,
    azgrid: false, eqgrid: false,
    lat: -5.3581, lon: 105.3145, // default: ITERA, Lampung Selatan
    sensorMode: 'hybrid',        // hybrid | rv | grv | am | browser
    cfgVersion: 2,
    debug: false,                // tampilkan Az/Alt/Roll
    tourMode: 'vr',              // vr | flat
    tourStartSec: 15,            // hitung mundur sebelum tour mulai (mode Cardboard)
    tourNextSec: 5,              // jeda setelah objek ditemukan (mode Cardboard)
    tts: true,                   // suara penjelasan saat tour
    ttsRate: 1.0,                // kecepatan suara
  };
  const PRESETS = {
    v1: { k1: 0.441, k2: 0.156 },
    v2: { k1: 0.34, k2: 0.55 },
    none: { k1: 0, k2: 0 },
  };
  const DWELL_SEC = 1.5;
  const D2R = Math.PI / 180;

  let cfg = Object.assign({}, DEFAULTS);
  try {
    const saved = JSON.parse(localStorage.getItem('langitvr') || '{}');
    Object.assign(cfg, saved);
    if (saved.cfgVersion !== 2) { cfg.sensorMode = 'hybrid'; cfg.cfgVersion = 2; }
  } catch (e) { /* abaikan */ }
  function save() {
    try { localStorage.setItem('langitvr', JSON.stringify(cfg)); } catch (e) { /* abaikan */ }
  }

  // ---------------------------------------------------------------- elemen
  const $ = (s) => document.querySelector(s);
  const canvas = $('#stel');
  const menu = $('#menu');
  const touch = $('#touch');
  const statusEl = $('#status');

  let stel = null;
  let mode = 'menu';           // 'menu' | 'vr' | 'flat'
  let gyroFlat = false;
  let lensPreview = false;     // pratinjau langsung di halaman Lensa Cardboard

  // ================================================================ SENSOR
  // Matriks rotasi perangkat -> bumi (X=Timur, Y=Utara, Z=Atas), baris-utama.
  let Rdev = null;
  let sensorSrc = '-';
  let nativeAngle = null;
  let gotNative = false, gotAbsolute = false;

  function matMul(a, b) {
    const r = [];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++)
      r[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j];
    return r;
  }
  function eulerToMatrix(alpha, beta, gamma) {
    // Spesifikasi W3C: R = Rz(alpha) * Rx(beta) * Ry(gamma)
    const a = alpha * D2R, b = beta * D2R, g = gamma * D2R;
    const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b),
          cg = Math.cos(g), sg = Math.sin(g);
    const Rz = [ca, -sa, 0, sa, ca, 0, 0, 0, 1];
    const Rx = [1, 0, 0, 0, cb, -sb, 0, sb, cb];
    const Ry = [cg, 0, sg, 0, 1, 0, -sg, 0, cg];
    return matMul(matMul(Rz, Rx), Ry);
  }

  const SRC_NAMES = {
    hybrid: 'Android native (gabungan: game rotation + kompas)',
    rv: 'Android native (rotation vector)',
    grv: 'Android native (game rotation vector — perlu kalibrasi utara)',
    am: 'Android native (akselerometer + kompas)',
  };
  function onOrientation(e, absolute) {
    if (gotNative && cfg.sensorMode !== 'browser') return;
    if (e.alpha == null) return;
    if (absolute) gotAbsolute = true;
    else if (gotAbsolute) return; // utamakan yang absolut
    Rdev = eulerToMatrix(e.alpha, e.beta, e.gamma);
    sensorSrc = absolute ? 'browser (absolut, kompas)' : 'browser (relatif — perlu kalibrasi utara)';
  }
  window.addEventListener('deviceorientationabsolute', (e) => onOrientation(e, true));
  window.addEventListener('deviceorientation', (e) => onOrientation(e, !!e.absolute));

  // Dipanggil dari aplikasi Android (sensor ROTATION_VECTOR native).
  window.__nativeRot = function (m, displayRotationDeg, src) {
    gotNative = true;
    if (cfg.sensorMode === 'browser') return;
    Rdev = m;
    nativeAngle = displayRotationDeg;
    sensorSrc = SRC_NAMES[cfg.sensorMode === 'hybrid' ? 'hybrid' : src] || SRC_NAMES.rv;
  };
  // Mode gabungan: matriks dari akselerometer + kompas, hanya dipakai untuk
  // mengoreksi arah utara game rotation vector secara perlahan.
  let Ram = null;
  window.__nativeAM = function (m) {
    if (cfg.sensorMode === 'hybrid') Ram = m;
  };
  function applySensorMode() {
    if (cfg.sensorMode === 'browser') { nativeAngle = null; Rdev = null; gotAbsolute = false; }
    smDir = null; Ram = null; autoNorth = null;
    if (window.LangitNative && LangitNative.setSensorMode)
      LangitNative.setSensorMode(cfg.sensorMode === 'browser' ? 'off' : cfg.sensorMode);
  }

  function screenAngle() {
    if (nativeAngle != null) return nativeAngle;
    if (screen.orientation && typeof screen.orientation.angle === 'number') return screen.orientation.angle;
    if (typeof window.orientation === 'number') return window.orientation;
    return 0;
  }

  const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

  let smDir = null, smRight = null, lastRoll = 0;
  let autoNorth = null; // koreksi utara otomatis (mode gabungan), radian

  const wrapPi = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  function dirOf(R, th) {
    const c = Math.cos(th), s = Math.sin(th);
    const S = matMul(R, [c, -s, 0, s, c, 0, 0, 0, 1]);
    return [-S[2], -S[5], -S[8]];
  }
  let rawAz = 0;

  // Hitung yaw (azimut), pitch (altitud), roll dari sensor.
  function computeView(dt) {
    if (!Rdev) return null;
    const th = -screenAngle() * D2R;
    const c = Math.cos(th), s = Math.sin(th);
    const Rs = [c, -s, 0, s, c, 0, 0, 0, 1];   // Rz(-angle): layar -> perangkat
    const S = matMul(Rdev, Rs);                // layar -> bumi
    const col = (i) => [S[i], S[3 + i], S[6 + i]];
    const dir = col(2).map((x) => -x);         // arah pandang = menembus belakang layar
    const right = col(0);

    // Penghalusan ringan agar tidak goyang.
    const k = 1 - Math.exp(-dt / 0.035);
    if (!smDir) { smDir = dir; smRight = right; }
    smDir = norm(smDir.map((x, i) => x + (dir[i] - x) * k));
    smRight = norm(smRight.map((x, i) => x + (right[i] - x) * k));

    const d = smDir;
    rawAz = Math.atan2(d[0], d[1]);
    const alt = Math.asin(Math.max(-1, Math.min(1, d[2])));
    let r0 = cross(d, [0, 0, 1]);
    let roll = lastRoll;
    if (Math.hypot(r0[0], r0[1], r0[2]) > 1e-3) {
      r0 = norm(r0);
      roll = Math.atan2(dot(cross(r0, smRight), d), dot(r0, smRight));
      lastRoll = roll;
    }
    let north = 0;
    if (cfg.sensorMode === 'hybrid' && Ram) {
      // Azimut versi kompas, dibandingkan dengan azimut game rotation vector.
      // Hanya diperbarui saat tidak terlalu menengadah (kompas kurang stabil di dekat zenit).
      const dAm = dirOf(Ram, th);
      if (Math.abs(dAm[2]) < 0.85 && Math.abs(d[2]) < 0.85) {
        const diff = wrapPi(Math.atan2(dAm[0], dAm[1]) - rawAz);
        if (autoNorth === null) autoNorth = diff;
        else autoNorth = wrapPi(autoNorth + wrapPi(diff - autoNorth) * (1 - Math.exp(-dt / 2.0)));
      }
      north = autoNorth || 0;
    }
    lastView = { yaw: rawAz + north + cfg.yawOffsetDeg * D2R, pitch: alt, roll: roll };
    return lastView;
  }
  let lastView = null;
  function viewText() {
    if (!lastView) return 'sensor belum terbaca';
    let az = (lastView.yaw / D2R) % 360; if (az < 0) az += 360;
    return 'Az ' + az.toFixed(0) + '° · Alt ' + (lastView.pitch / D2R).toFixed(0) +
      '° · Roll ' + (lastView.roll / D2R).toFixed(0) + '° · layar ' + screenAngle() + '°';
  }

  // ================================================================ GL KOMPOSIT
  let gl = null, prog = null, quadBuf = null, skyTex = null, labelTex = null, zoomTex = null;
  let zoomTexW = 0, zoomTexH = 0, galTex = null;
  let skyTexW = 0, skyTexH = 0;
  const U = {};

  const VS = `
    attribute vec2 aPos;
    varying vec2 vPos;
    void main() { vPos = aPos; gl_Position = vec4(aPos, 0.0, 1.0); }`;
  const FS = `
    precision highp float;
    varying vec2 vPos;
    uniform sampler2D uSky, uLabel, uZoom, uGal;
    uniform float uZoomOn, uZoomR, uZoomA, uGalOn, uGalK;
    uniform vec2 uGalN, uGalE;
    uniform float uAspect, uLensOffset, uScale, uProgress, uReticle, uLabelOn, uHover;
    uniform float uArrowOn, uArrowAng, uTgtOn, uTime, uLabelGap;
    uniform vec2 uK, uTanMax, uTexPx, uLabelPx, uTgtUV, uZoomC, uLabelC, uLabelV;
    void main() {
      vec2 p = vec2(vPos.x * uAspect - uLensOffset, vPos.y);
      vec2 t = p * uScale;
      float r2 = dot(t, t);
      vec2 td = t * (1.0 + uK.x * r2 + uK.y * r2 * r2);
      vec2 uv = 0.5 + 0.5 * td / uTanMax;
      if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) {
        gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return;
      }
      vec3 col = texture2D(uSky, uv).rgb;

      vec2 d = (uv - 0.5) * uTexPx;
      float rr = length(d);
      float w = uReticle * 0.18;

      // Teropong: lingkaran tengah berisi tampilan yang diperbesar.
      if (uZoomOn > 0.5) {
        vec2 dz = d - uZoomC;
        float rz = length(dz);
        if (rz < uZoomR) {
          vec2 zuv = 0.5 + vec2(dz.x * uTexPx.y / uTexPx.x, dz.y) / (2.0 * uZoomR);
          vec3 zc = texture2D(uZoom, zuv).rgb;
          // Citra galaksi ditempel sesuai arah utara/timur dan skala langit.
          if (uGalOn > 0.5) {
            vec2 gp = vec2(-dot(dz, uGalE), dot(dz, uGalN)) * uGalK;
            if (abs(gp.x) < 0.5 && abs(gp.y) < 0.5) {
              float fe = 1.0 - smoothstep(0.38, 0.5, max(abs(gp.x), abs(gp.y)));
              vec3 g = texture2D(uGal, gp + 0.5).rgb * fe;
              zc = 1.0 - (1.0 - zc) * (1.0 - g);
            }
          }
          col = mix(col, zc, uZoomA);
        }
        float edge = 1.0 - smoothstep(0.0, w * 1.6, abs(rz - uZoomR));
        col = mix(col, vec3(0.4, 0.9, 1.0), edge * uZoomA);
        float az01 = fract(atan(dz.x, dz.y) / 6.2831853 + 1.0);
        float zarc = (1.0 - smoothstep(0.0, w * 1.6, abs(rz - uZoomR - w * 5.0))) * step(az01, uProgress);
        col = mix(col, vec3(1.0, 0.78, 0.25), zarc);
      } else {

      // Titik bidik + cincin progres (digambar di ruang gambar, ikut terdistorsi).
      float ring = 1.0 - smoothstep(0.0, w, abs(rr - uReticle));
      col = mix(col, mix(vec3(0.8), vec3(0.45, 0.85, 1.0), uHover), ring * 0.85);
      float dotc = 1.0 - smoothstep(0.0, w, rr - w);
      col = mix(col, vec3(1.0), dotc * 0.9);
      float a01 = fract(atan(d.x, d.y) / 6.2831853 + 1.0);
      float arc = (1.0 - smoothstep(0.0, w * 1.2, abs(rr - uReticle * 1.55))) * step(a01, uProgress);
      col = mix(col, vec3(1.0, 0.78, 0.25), arc);
      }

      // Pengarah tour: lingkaran + panah yang menunjuk ke target.
      if (uArrowOn > 0.5) {
        float Ra = uReticle * 3.0;
        float ringA = 1.0 - smoothstep(0.0, w, abs(rr - Ra));
        col = mix(col, vec3(1.0, 0.78, 0.25), ringA * 0.6);
        float ca = cos(uArrowAng), sa = sin(uArrowAng);
        vec2 q = vec2(d.x * ca + d.y * sa, -d.x * sa + d.y * ca);
        float pulse = 0.5 + 0.5 * sin(uTime * 6.0);
        float base = Ra + w * 2.0 + pulse * uReticle * 0.5;
        float tip = base + uReticle * 1.7;
        float hw = uReticle * 1.0;
        float inside = step(base, q.x) * step(q.x, tip) * step(abs(q.y), (tip - q.x) / (tip - base) * hw);
        col = mix(col, vec3(1.0, 0.78, 0.25), inside);
      }
      // Penanda posisi target (lingkaran biru berdenyut).
      if (uTgtOn > 0.5) {
        vec2 dg = (uv - uTgtUV) * uTexPx;
        float Rt = uReticle * (2.2 + 0.35 * sin(uTime * 4.0));
        float ringT = 1.0 - smoothstep(0.0, w * 1.3, abs(length(dg) - Rt));
        col = mix(col, vec3(0.4, 0.9, 1.0), ringT);
      }

      // Label nama objek / kartu tour di bawah titik bidik.
      if (uLabelOn > 0.5) {
        vec2 lp = (d - uLabelC) / uLabelPx + 0.5;
        if (lp.x >= 0.0 && lp.y >= 0.0 && lp.x <= 1.0 && lp.y <= 1.0) {
          vec4 l = texture2D(uLabel, vec2(lp.x, lp.y * uLabelV.x + uLabelV.y));
          col = mix(col, l.rgb, l.a);
        }
      }
      gl_FragColor = vec4(col, 1.0);
    }`;

  function initGL() {
    gl = canvas.getContext('webgl'); // konteks yang sama dengan milik engine
    const sh = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
    gl.bindAttribLocation(prog, 0, 'aPos');
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    ['uSky', 'uLabel', 'uAspect', 'uLensOffset', 'uScale', 'uProgress', 'uReticle', 'uLabelOn',
     'uHover', 'uK', 'uTanMax', 'uTexPx', 'uLabelPx', 'uArrowOn', 'uArrowAng', 'uTgtOn', 'uTgtUV',
     'uTime', 'uLabelGap', 'uZoom', 'uZoomOn', 'uZoomR', 'uZoomA', 'uGal', 'uGalOn', 'uGalK',
     'uGalN', 'uGalE', 'uZoomC', 'uLabelC', 'uLabelV'].forEach((n) => { U[n] = gl.getUniformLocation(prog, n); });

    quadBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);

    const mkTex = () => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    };
    skyTex = mkTex();
    zoomTex = mkTex();
    galTex = mkTex();
    labelTex = mkTex();
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  // Kanvas 2D untuk teks label / kartu tour (diunggah hanya saat teks berubah).
  const LW = 640, LH = 760;  // label biasa memakai 320 baris teratas; panel samping memakai semuanya
  const LH_WIDE = 320;
  let labelSide = false;
  const labelCanvas = document.createElement('canvas');
  labelCanvas.width = LW; labelCanvas.height = LH;
  const lctx = labelCanvas.getContext('2d');
  let labelKey = '';
  function wrapText(ctx, text, maxW) {
    const out = [];
    for (const para of String(text).split('\n')) {
      let line = '';
      for (const word of para.split(' ')) {
        const t = line ? line + ' ' + word : word;
        if (ctx.measureText(t).width > maxW && line) { out.push(line); line = word; }
        else line = t;
      }
      out.push(line);
    }
    return out;
  }
  function roundBox(x, y, w, h, r) {
    lctx.beginPath();
    if (lctx.roundRect) lctx.roundRect(x, y, w, h, r); else lctx.rect(x, y, w, h);
    lctx.fill();
  }
  // Panel samping (tour mode Cardboard): judul, status, dan seluruh penjelasan.
  function drawSidePanel(line1, line2, selected, body) {
    const pad = 30, tw = LW - 2 * pad;
    lctx.font = 'bold 50px Roboto, sans-serif';
    const tl = wrapText(lctx, line1, tw).slice(0, 2);
    lctx.font = '34px Roboto, sans-serif';
    let bl = wrapText(lctx, body, tw);
    const maxBody = Math.floor((LH - 40 - tl.length * 58 - (line2 ? 50 : 0) - 24) / 42);
    if (bl.length > maxBody) { bl = bl.slice(0, maxBody); bl[maxBody - 1] += ' …'; }
    const h = 34 + tl.length * 58 + (line2 ? 50 : 0) + (bl.length ? 18 + bl.length * 42 : 0) + 6;
    const y0 = Math.max(4, (LH - h) / 2);
    lctx.fillStyle = 'rgba(4,8,18,0.80)';
    roundBox(4, y0, LW - 8, h, 26);
    lctx.strokeStyle = 'rgba(100,230,255,0.45)'; lctx.lineWidth = 3;
    if (lctx.roundRect) { lctx.beginPath(); lctx.roundRect(4, y0, LW - 8, h, 26); lctx.stroke(); }
    lctx.textAlign = 'left';
    let y = y0 + 18;
    lctx.font = 'bold 50px Roboto, sans-serif';
    lctx.fillStyle = selected ? '#ffd36b' : '#ffffff';
    for (const l of tl) { y += 58; lctx.fillText(l, pad, y - 12); }
    if (line2) {
      y += 50;
      lctx.font = '34px Roboto, sans-serif';
      lctx.fillStyle = '#9fe6ff';
      lctx.fillText(line2, pad, y - 12, tw);
    }
    if (bl.length) {
      y += 18;
      lctx.font = '34px Roboto, sans-serif';
      lctx.fillStyle = '#e6ebf5';
      for (const l of bl) { y += 42; lctx.fillText(l, pad, y - 10); }
    }
  }
  function updateLabel(line1, line2, selected, body, side) {
    body = body || '';
    side = !!(side && line1);
    const key = line1 + '|' + line2 + '|' + selected + '|' + body + '|' + side;
    if (key === labelKey) return;
    labelKey = key;
    labelSide = side;
    lctx.clearRect(0, 0, LW, LH);
    if (side) drawSidePanel(line1, line2, selected, body);
    else if (line1) {
      let lines = [];
      if (body) {
        lctx.font = '28px Roboto, sans-serif';
        lines = wrapText(lctx, body, LW - 60).slice(0, 5);
      }
      lctx.font = 'bold 46px Roboto, sans-serif';
      let w = Math.max(lctx.measureText(line1).width, 120) + 40;
      if (line2) {
        lctx.font = '34px Roboto, sans-serif';
        w = Math.max(w, lctx.measureText(line2).width + 40);
      }
      if (lines.length) w = LW - 8;
      w = Math.min(LW - 8, w);
      const h = 64 + (line2 ? 46 : 0) + (lines.length ? lines.length * 34 + 14 : 0);
      const x0 = LW / 2 - w / 2;
      lctx.fillStyle = 'rgba(0,0,0,0.62)';
      roundBox(x0, 4, w, h, 18);
      lctx.textAlign = 'center';
      lctx.font = 'bold 46px Roboto, sans-serif';
      lctx.fillStyle = selected ? '#ffd36b' : '#ffffff';
      lctx.fillText(line1, LW / 2, 52, LW - 30);
      let y = 52;
      if (line2) {
        y += 46;
        lctx.font = '34px Roboto, sans-serif';
        lctx.fillStyle = '#b9c6e4';
        lctx.fillText(line2, LW / 2, y, LW - 30);
      }
      if (lines.length) {
        lctx.textAlign = 'left';
        lctx.font = '28px Roboto, sans-serif';
        lctx.fillStyle = '#e6ebf5';
        y += 10;
        for (const l of lines) { y += 34; lctx.fillText(l, x0 + 24, y); }
      }
    }
    gl.bindTexture(gl.TEXTURE_2D, labelTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, labelCanvas);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); // kembalikan untuk engine
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  // Sudut pandang (tangen) yang dibutuhkan agar seluruh layar mata terisi.
  function eyeTan(aspect) {
    const f = (t) => t * (1 + cfg.k1 * t * t + cfg.k2 * t * t * t * t);
    const tx = f((aspect + Math.abs(cfg.lensOffset)) * cfg.viewScale);
    const ty = f(1 * cfg.viewScale);
    let tanX = Math.min(Math.max(tx, ty * aspect), 11.4);
    return { tanX: tanX, tanY: tanX / aspect };
  }

  function composite(ewPx, ehPx, s, tan, aspect) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.disable(gl.STENCIL_TEST);
    gl.disable(gl.CULL_FACE); gl.disable(gl.SCISSOR_TEST);
    gl.colorMask(true, true, true, true);

    // 1) Salin hasil render engine (kiri bawah framebuffer) ke tekstur.
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, skyTex);
    if (ewPx !== skyTexW || ehPx !== skyTexH) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, ewPx, ehPx, 0, gl.RGB, gl.UNSIGNED_BYTE, null);
      skyTexW = ewPx; skyTexH = ehPx;
    }
    gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, ewPx, ehPx);

    // 2) Bersihkan, lalu gambar dua mata.
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);

    gl.useProgram(prog);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, labelTex);
    gl.uniform1i(U.uSky, 0);
    gl.uniform1i(U.uLabel, 1);
    gl.uniform1f(U.uAspect, aspect);
    gl.uniform1f(U.uScale, cfg.viewScale);
    gl.uniform2f(U.uK, cfg.k1, cfg.k2);
    gl.uniform2f(U.uTanMax, tan.tanX, tan.tanY);
    gl.uniform2f(U.uTexPx, ewPx, ehPx);
    gl.uniform1f(U.uReticle, 7 * s);
    // Tata letak mata: teropong di kiri tengah, panel keterangan di kanan tengah
    // (dekat pusat lensa, jadi tidak terpotong/terdistorsi seperti di tepi bawah).
    const zr = (zoomVR.on && labelSide ? 0.15 : 0.21) * ehPx;
    const zcx = zoomVR.on && labelSide ? -0.145 * ewPx : 0;
    gl.uniform2f(U.uZoomC, zcx, 0);
    if (labelSide) {
      const pw = (zoomVR.on ? 0.27 : 0.4) * ewPx;
      const ph = Math.min(pw * LH / LW, 0.6 * ehPx);
      gl.uniform2f(U.uLabelPx, ph * LW / LH, ph);
      gl.uniform2f(U.uLabelC, zoomVR.on ? 0.145 * ewPx : 0, 0);
      gl.uniform2f(U.uLabelV, 1, 0);
    } else {
      const lw = 184 * s, lh = 92 * s;
      const gap = 7 * s * (tour && guide.arrowOn ? 5.2 : 2.6);
      gl.uniform2f(U.uLabelPx, lw, lh);
      gl.uniform2f(U.uLabelC, 0, -(gap + lh / 2));
      gl.uniform2f(U.uLabelV, LH_WIDE / LH, 1 - LH_WIDE / LH);
    }
    gl.uniform1f(U.uZoomOn, zoomVR.on ? 1 : 0);
    gl.uniform1f(U.uZoomR, zr);
    gl.uniform1f(U.uZoomA, zoomVR.alpha);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, zoomTex);
    gl.uniform1i(U.uZoom, 2);
    const galOn = zoomVR.on && gal.ready && zoomVR.n;
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, galTex);
    gl.uniform1i(U.uGal, 3);
    gl.uniform1f(U.uGalOn, galOn ? 1 : 0);
    if (galOn) {
      gl.uniform1f(U.uGalK, (zoomVR.fov / (2 * zr)) / (gal.fov * D2R));
      gl.uniform2f(U.uGalN, zoomVR.n[0], zoomVR.n[1]);
      gl.uniform2f(U.uGalE, zoomVR.e[0], zoomVR.e[1]);
    }
    gl.activeTexture(gl.TEXTURE1);
    gl.uniform1f(U.uArrowOn, tour ? guide.arrowOn : 0);
    gl.uniform1f(U.uArrowAng, guide.ang);
    gl.uniform1f(U.uTgtOn, (tour && !zoomVR.on) ? guide.tgtOn : 0);
    gl.uniform2f(U.uTgtUV, guide.tgtU, guide.tgtV);
    gl.uniform1f(U.uTime, (performance.now() / 1000) % 1000);
    gl.uniform1f(U.uProgress, tour ? (tour.cdFrac || 0) : gaze.progress);
    gl.uniform1f(U.uHover, (gaze.ptr && !tour) ? 1 : 0);
    gl.uniform1f(U.uLabelOn, labelKey && labelKey[0] !== '|' ? 1 : 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    for (let eye = 0; eye < 2; eye++) {
      gl.viewport(eye * ewPx, 0, ewPx, ehPx);
      // Pusat lensa digeser ke arah tengah layar (mata kiri +, mata kanan -).
      gl.uniform1f(U.uLensOffset, eye === 0 ? cfg.lensOffset : -cfg.lensOffset);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    // 3) Bereskan state supaya engine tidak terganggu.
    gl.disableVertexAttribArray(0);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.useProgram(null);
  }

  // ================================================================ GAZE
  const gaze = { ptr: 0, t: 0, progress: 0, selected: 0, lastCheck: 0 };

  function cleanName(n) { return (n || '').replace(/^NAME /, '').replace(/^\* /, ''); }

  function objInfo(o) {
    let name = '', sub = '';
    try {
      const cd = o.culturalDesignations();
      if (cd && cd.length) {
        const c0 = cd[0];
        name = (c0.user_prefer_native ? c0.name_native : c0.name_english) ||
               c0.name_native || c0.name_english || c0.name_pronounce || '';
      }
    } catch (e) { /* */ }
    if (!name) {
      try {
        const ds = o.designations();
        const named = ds.find((x) => /^NAME /.test(x));
        name = cleanName(named || ds[0]).replace(/^CON \w+ /, '');
      } catch (e) { /* */ }
    }
    try {
      const vm = o.getInfo('vmag');
      if (typeof vm === 'number' && isFinite(vm)) sub = 'mag ' + vm.toFixed(1);
    } catch (e) { /* */ }
    return { name: name, sub: sub };
  }

  function selectAt(x, y) {
    const o = stel.getObjAt(x, y, 24);
    if (!o) return false;
    stel.core.selection = o;
    gaze.selected = o.v;
    o.destroy();
    if (navigator.vibrate) navigator.vibrate(25);
    return true;
  }

  function updateGaze(now, dt, cx, cy) {
    if (now - gaze.lastCheck < 90) {
      if (gaze.ptr) gaze.t += dt;
    } else {
      gaze.lastCheck = now;
      const o = stel.getObjAt(cx, cy, 24);
      if (o) {
        if (o.v !== gaze.ptr) { gaze.ptr = o.v; gaze.t = 0; }
        else gaze.t += dt;
        const info = objInfo(o);
        o.destroy();
        updateLabel(info.name, info.sub, gaze.selected === gaze.ptr);
      } else {
        gaze.ptr = 0; gaze.t = 0;
        if (cfg.debug && lastView) {
          const t = viewText().split(' · ');
          updateLabel(t[0] + '  ' + t[1], t[2] + ' · ' + t[3], false);
        } else updateLabel('', '', false);
      }
    }
    gaze.progress = gaze.ptr && gaze.selected !== gaze.ptr ? Math.min(1, gaze.t / DWELL_SEC) : 0;
    if (gaze.ptr && gaze.selected !== gaze.ptr && gaze.t >= DWELL_SEC) {
      selectAt(cx, cy);
      labelKey = ''; // paksa label digambar ulang (warna terpilih)
    }
  }

  // ================================================================ RENDER LOOP
  let lastT = 0, lastTimeSet = 0, curFovKey = '';

  function setTime(now) {
    if (now - lastTimeSet < 250) return;
    lastTimeSet = now;
    stel.core.observer.utc = Date.now() / 86400000 + 40587 + cfg.timeOffsetH / 24;
  }

  function renderHook(ts) {
    const now = performance.now();
    const dt = lastT ? Math.min(0.1, (now - lastT) / 1000) : 0.016;
    lastT = now;

    const vr = mode === 'vr' || lensPreview;
    const s = vr ? cfg.renderScale : Math.min(window.devicePixelRatio || 1, 2);
    const W = canvas.clientWidth, H = canvas.clientHeight;
    const cw = Math.round(W * s), ch = Math.round(H * s);
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }

    setTime(now);
    const v = computeView(dt);
    if (lensPreview) {
      // Arah tetap supaya mudah membandingkan saat menggeser slider.
      const obs = stel.core.observer;
      obs.yaw = LENS_VIEW.yaw; obs.pitch = LENS_VIEW.pitch; obs.roll = 0;
    } else if (mode === 'vr' || (mode === 'flat' && gyroFlat)) {
      if (v) {
        const obs = stel.core.observer;
        obs.yaw = v.yaw; obs.pitch = v.pitch; obs.roll = v.roll;
      }
    }

    stel._core_update();

    if (!vr) {
      if (tour && tour.zoom && mode === 'flat') { zoomFlat(now); stel._core_update(); }
      stel._core_render(cw / s, ch / s, s);
      if (tour && mode === 'flat') tourFlat(now);
      return;
    }

    const ewPx = Math.floor(cw / 2), ehPx = ch;
    const aspect = ewPx / ehPx;
    const tan = eyeTan(aspect);
    // Untuk proyeksi perspektif engine, 'fov' = sudut pada sisi terpendek.
    const mainFov = 2 * Math.atan(aspect >= 1 ? tan.tanY : tan.tanX);
    const fovKey = tan.tanX.toFixed(4) + '/' + aspect.toFixed(4);
    if (fovKey !== curFovKey) { curFovKey = fovKey; stel.core.fov = mainFov; }
    zoomVR.on = false;
    if (tour && tour.zoom) zoomPassVR(now, ewPx, ehPx, s, mainFov);
    stel._core_render(ewPx / s, ehPx / s, s);
    if (tour) tourVR(now, tan); else if (!lensPreview) updateGaze(now, dt, ewPx / s / 2, ehPx / s / 2);
    composite(ewPx, ehPx, s, tan, aspect);
  }

  // ================================================================ SUARA (TTS)
  // Di aplikasi Android memakai TextToSpeech native (WebView tidak punya
  // speechSynthesis); di browser memakai Web Speech API bila tersedia.
  const tts = { speaking: false, seq: 0, lastId: null, until: 0 };
  const hasNativeTTS = () => !!(window.LangitNative && LangitNative.speak);
  function ttsSupported() {
    if (hasNativeTTS()) {
      try { return LangitNative.ttsAvailable ? LangitNative.ttsAvailable() : true; } catch (e) { return false; }
    }
    return 'speechSynthesis' in window;
  }
  function sayText(t) {
    return String(t)
      .replace(/°C/g, ' derajat Celsius').replace(/°/g, ' derajat')
      .replace(/A\*/g, 'A bintang').replace(/\bM(\d+)/g, 'M $1')
      .replace(/\bkm\b/g, 'kilometer').replace(/[“”"]/g, '').replace(/–/g, ' sampai ')
      .replace(/\(([^)]*)\)/g, ', $1,').replace(/\s+/g, ' ').trim();
  }
  function speak(text) {
    if (!cfg.tts || !text) return;
    const id = 'u' + (++tts.seq);
    const say = sayText(text);
    tts.lastId = id; tts.speaking = true;
    // Batas aman bila callback selesai tidak pernah datang.
    tts.until = performance.now() + 4000 + say.length * 95 / (cfg.ttsRate || 1);
    try {
      if (hasNativeTTS()) {
        LangitNative.speak(say, id, cfg.ttsRate || 1);
      } else if (window.speechSynthesis) {
        speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(say);
        u.lang = 'id-ID'; u.rate = cfg.ttsRate || 1;
        const v = speechSynthesis.getVoices().find((x) => /^id|^in/i.test(x.lang));
        if (v) u.voice = v;
        u.onend = u.onerror = () => window.__ttsDone(id);
        speechSynthesis.speak(u);
      } else tts.speaking = false;
    } catch (e) { tts.speaking = false; }
  }
  function stopSpeak() {
    tts.speaking = false; tts.lastId = null;
    try {
      if (hasNativeTTS()) LangitNative.stopSpeak();
      else if (window.speechSynthesis) speechSynthesis.cancel();
    } catch (e) { /* */ }
  }
  window.__ttsDone = function (id) { if (id === tts.lastId) tts.speaking = false; };
  const ttsBusy = (now) => tts.speaking && now < tts.until;

  // ================================================================ TOUR
  // Mode tour: pengguna dipandu ke objek demi objek dengan panah di sekitar
  // titik bidik. Data perhentian ada di tours.js.
  let tour = null;
  const guide = { arrowOn: 0, ang: 0, tgtOn: 0, tgtU: 0.5, tgtV: 0.5 };

  const hasTarget = (st) => !!(st && (st.obj || st.radec));

  // Arah target dalam kerangka OBSERVED engine (x=Utara, y=Timur, z=Atas).
  function tourTargetVec(st) {
    let rd = null;
    try {
      if (st.obj) {
        const o = stel.getObj(st.obj);
        if (!o) return null;
        rd = o.getInfo('radec');
        o.destroy();
      } else if (st.radec) {
        const a = st.radec[0] * D2R, d = st.radec[1] * D2R;
        rd = [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d), 0];
      } else return null;
      const v = stel.convertFrame(stel.core.observer, 'ICRF', 'OBSERVED', rd);
      const l = Math.hypot(v[0], v[1], v[2]) || 1;
      return [v[0] / l, v[1] / l, v[2] / l];
    } catch (e) { return null; }
  }

  // Proyeksikan arah t ke sumbu kamera yang sedang tampil: [kanan, atas, depan].
  function camScreen(t) {
    const o = stel.core.observer, y = o.yaw, p = o.pitch, ro = o.roll || 0;
    const f = [Math.cos(p) * Math.cos(y), Math.cos(p) * Math.sin(y), Math.sin(p)];
    const r0 = [-Math.sin(y), Math.cos(y), 0];
    const u0 = [-Math.sin(p) * Math.cos(y), -Math.sin(p) * Math.sin(y), Math.cos(p)];
    const c = Math.cos(ro), s = Math.sin(ro);
    const r = r0.map((x, i) => x * c - u0[i] * s);
    const u = u0.map((x, i) => x * c + r0[i] * s);
    return [dot(t, r), dot(t, u), dot(t, f)];
  }

  function dirHint(sx, sy, sz, off) {
    const deg = Math.round(off) + '°';
    if (sz < -0.3) return 'Berbalik ke ' + (sx >= 0 ? 'kanan' : 'kiri') + ' · ' + deg;
    const L = Math.hypot(sx, sy) || 1;
    const parts = [];
    if (Math.abs(sx) / L > 0.38) parts.push(sx > 0 ? 'kanan' : 'kiri');
    if (Math.abs(sy) / L > 0.38) parts.push(sy > 0 ? 'atas' : 'bawah');
    return 'Arahkan ke ' + parts.join(' ') + ' · ' + deg;
  }

  function tourCounts() {
    const stops = tour.def.stops;
    const targets = stops.filter(hasTarget);
    const n = stops.slice(0, tour.i + 1).filter(hasTarget).length;
    return { n: n, total: targets.length };
  }

  // Hitung mundur otomatis (hanya mode Cardboard: di VR layar tidak bisa disentuh).
  function tourCountdown(sec) {
    if (!tour.auto) { tour.cdEnd = null; return; }
    tour.cdTotal = sec * 1000;
    tour.cdEnd = performance.now() + tour.cdTotal;
  }

  function tourEnterStop() {
    const st = tour.def.stops[tour.i];
    if (tour.zoom) {
      tour.zoom = null;
      loadGalaxy(null);
      if (mode === 'flat') stel.core.fov = 80 * D2R;
    }
    tour.found = !hasTarget(st);
    tour.cdEnd = null; tour.cdFrac = 0;
    if (!hasTarget(st)) {
      const last = tour.i === tour.def.stops.length - 1;
      tourCountdown(last ? 10 : (tour.i === 0 ? cfg.tourStartSec : cfg.tourNextSec));
      speak(st.title + '. ' + st.body);
    } else {
      speak('Berikutnya, ' + st.title + '. Ikuti panah.');
    }
    tour.tgt = null; tour.tgtAt = 0; tour.below = null;
    guide.arrowOn = 0; guide.tgtOn = 0;
    labelKey = ''; flatKey = '';
    try { stel.core.selection = null; } catch (e) { /* */ }
    stel.core.landscapes.visible = !!cfg.landscape;
    // Di layar biasa, penunjuk engine membantu menemukan objek.
    if (mode === 'flat' && st.obj) {
      const o = stel.getObj(st.obj);
      if (o) { stel.core.selection = o; o.destroy(); }
    }
  }

  function startTour(key) {
    if (!stel || !window.TOURS || !TOURS[key]) return;
    tour = { key: key, def: TOURS[key], i: 0, found: false, lastTap: 0, tgt: null, tgtAt: 0,
             auto: cfg.tourMode !== 'flat', cdEnd: null, cdFrac: 0 };
    // Langit siang dimatikan sementara supaya objek terlihat.
    const sun = tourTargetVec({ obj: 'NAME Sun' });
    tour.daytime = !!(sun && sun[2] > Math.sin(-6 * D2R));
    if (tour.daytime) stel.core.atmosphere.visible = false;
    if (key === 'zodiak') {
      stel.core.constellations.lines_visible = true;
      stel.core.constellations.labels_visible = true;
    }
    if (cfg.tourMode === 'flat') {
      enterFlat();
      $('#flat-hud').hidden = true;
      $('#tour-hud').hidden = false;
      document.body.classList.add('tour-flat'); // langit di kiri, kartu keterangan di kanan
    } else {
      enterVR();
    }
    tourEnterStop();
  }

  function tourCleanup() {
    stopSpeak();
    loadGalaxy(null);
    tour = null;
    zoomVR.on = false;
    guide.arrowOn = 0; guide.tgtOn = 0;
    $('#tour-hud').hidden = true;
    document.body.classList.remove('tour-flat');
    labelKey = '';
    try { stel.core.selection = null; } catch (e) { /* */ }
    applySky();
  }

  function tourNext() {
    if (!tour) return;
    tour.i++;
    if (tour.i >= tour.def.stops.length) { showMenu(); return; }
    tourEnterStop();
  }

  // Sentuhan / tombol Cardboard saat tour.
  function tourTap() {
    if (!tour) return;
    const st = tour.def.stops[tour.i];
    const now = performance.now();
    if (tour.found || !hasTarget(st)) { tourNext(); return; }
    if (now - tour.lastTap < 450) { tourNext(); return; } // ketuk dua kali = lewati
    tour.lastTap = now;
  }

  // Hitung status tour untuk frame ini (dipakai VR maupun layar biasa).
  function tourState(now) {
    // Hitung mundur habis: lanjut ke perhentian berikutnya.
    if (tour.cdEnd && now >= tour.cdEnd) {
      tourNext();
      if (!tour) return null;
    }
    // Selama narasi berbunyi, hitung mundur ditahan supaya penjelasan tidak terpotong.
    if (tour.cdEnd && ttsBusy(now)) tour.cdEnd = Math.max(tour.cdEnd, now + 1200);
    const left = tour.cdEnd ? Math.max(1, Math.ceil((tour.cdEnd - now) / 1000)) : 0;
    tour.cdFrac = tour.cdEnd ? Math.min(1, 1 - (tour.cdEnd - now) / tour.cdTotal) : 0;

    const st = tour.def.stops[tour.i];
    const last = tour.i === tour.def.stops.length - 1;
    if (!hasTarget(st)) {
      guide.arrowOn = 0; guide.tgtOn = 0;
      let line2;
      if (tour.auto) line2 = last ? 'Kembali ke menu dalam ' + left + ' detik'
                                  : 'Tour dimulai dalam ' + left + ' detik';
      else line2 = last ? 'Tekan Selesai untuk kembali ke menu' : 'Tekan Lanjut untuk mulai';
      return { title: st.title, line2: line2, body: st.body, found: true, sxyz: null };
    }
    if (!tour.tgt || now - tour.tgtAt > 500) { tour.tgt = tourTargetVec(st); tour.tgtAt = now; }
    const c = tourCounts();
    const title = st.title + '  (' + c.n + '/' + c.total + ')';
    const t = tour.tgt;
    if (!t) {
      guide.arrowOn = 0; guide.tgtOn = 0;
      if (!tour.found) { tour.found = true; tourCountdown(3); }
      return { title: title, line2: 'Objek tidak tersedia, dilewati', body: '', found: true, sxyz: null };
    }
    const below = t[2] < 0;
    if (below !== tour.below) {
      tour.below = below;
      stel.core.landscapes.visible = below ? false : !!cfg.landscape;
    }
    const sxyz = camScreen(t);
    const off = Math.acos(Math.max(-1, Math.min(1, sxyz[2]))) / D2R;
    if (!tour.found && off < (st.r || 5)) {
      tour.found = true;
      labelKey = ''; flatKey = '';
      if (navigator.vibrate) navigator.vibrate([40, 60, 40]);
      if (st.obj) {
        const o = stel.getObj(st.obj);
        if (o) { stel.core.selection = o; o.destroy(); }
      }
      if (st.zoom) startZoom(st);
      tourCountdown(Math.max(cfg.tourNextSec, st.hold || 0));
      speak(st.title + (st.sub ? ', ' + st.sub : '') + '. ' + st.body);
    }
    guide.arrowOn = tour.found ? 0 : 1;
    // Target di belakang: panah mendatar (berbalik kiri/kanan), searah petunjuk teks.
    guide.ang = sxyz[2] < -0.3 ? (sxyz[0] >= 0 ? 0 : Math.PI) : Math.atan2(sxyz[1], sxyz[0]);
    const bh = below ? ' · di bawah cakrawala' : '';
    if (tour.found) {
      const nxt = !tour.cdEnd ? '' : ttsBusy(now) ? ' · 🔊 narasi' : ' · lanjut dalam ' + left + ' dtk';
      return { title: title, line2: '✓ Ditemukan' + bh + nxt,
               body: (st.sub ? st.sub + '. ' : '') + st.body, found: true, sxyz: sxyz };
    }
    return { title: title, line2: dirHint(sxyz[0], sxyz[1], sxyz[2], off) + bh,
             body: '', found: false, sxyz: sxyz };
  }

  // ---- Zoom planet (teropong di VR, layar penuh di layar biasa)
  const zoomVR = { on: false, alpha: 0 };

  // Arah apparent objek saat ini (kerangka OBSERVED), dihitung ulang tiap frame
  // karena pada perbesaran tinggi rotasi langit beberapa detik busur pun terlihat.
  function objDir(name) {
    const o = stel.getObj(name);
    if (!o) return null;
    const v = stel.convertFrame(stel.core.observer, 'ICRF', 'OBSERVED', o.getInfo('radec'));
    o.destroy();
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
  }

  function startZoom(st) {
    let f = 0;
    if (st.zfov) {
      f = st.zfov * D2R;                     // medan pandang tetap (rasi, Bima Sakti)
    } else if (st.obj) {
      const o = stel.getObj(st.obj);
      if (!o) return;
      let r = 0;
      try { r = o.getInfo('radius') || 0; } catch (e) { /* */ }
      o.destroy();
      if (!(r > 0)) return;
      f = Math.max(2.5e-5, 2 * r / (st.zf || 0.6));
    }
    if (!(f > 0)) return;
    tour.zoom = { st: st, fov: f, fovStart: Math.min(1.6, Math.max(0.12, f * 2.5)), t0: performance.now() };
    loadGalaxy(st);
  }

  function zoomFov(z, now) {
    const k = Math.min(1, (now - z.t0) / 1800);
    const e = k * k * (3 - 2 * k);
    return Math.exp(Math.log(z.fovStart) * (1 - e) + Math.log(z.fov) * e);
  }

  // ---- Citra galaksi (cuplikan survei langit, utara di atas, timur di kiri)
  const gal = { file: null, fov: 0, ready: false, img: null };
  function loadGalaxy(st) {
    gal.ready = false; gal.file = null; gal.img = null;
    $('#gal-img').hidden = true;
    if (!st || !st.img) return;
    gal.file = st.img.file; gal.fov = st.img.fov;
    const im = new Image();
    im.onload = () => {
      if (gal.file !== st.img.file) return;
      gl.bindTexture(gl.TEXTURE_2D, galTex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, im);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.bindTexture(gl.TEXTURE_2D, null);
      gal.img = im; gal.ready = true;
      $('#gal-img').src = im.src;
    };
    im.onerror = () => { gal.ready = false; };
    im.src = 'skydata/' + (st.img.dir || 'galaxies') + '/' + st.img.file;
  }
  // Arah utara dan timur langit di layar, di sekitar target (vektor satuan).
  function skyAxes(st) {
    const [ra, dec] = st.radec;
    const n = tourTargetVec({ radec: [ra, dec + 0.05] });
    const e = tourTargetVec({ radec: [ra + 0.05 / Math.max(0.05, Math.cos(dec * D2R)), dec] });
    if (!n || !e) return null;
    const sn = camScreen(n), se = camScreen(e);
    const ln = Math.hypot(sn[0], sn[1]) || 1, le = Math.hypot(se[0], se[1]) || 1;
    return { n: [sn[0] / ln, sn[1] / ln], e: [se[0] / le, se[1] / le] };
  }

  function zoomPassVR(now, ewPx, ehPx, s, mainFov) {
    const z = tour.zoom;
    const dir = tourTargetVec(z.st);
    if (!dir) return;
    const obs = stel.core.observer;
    const sy = obs.yaw, sp = obs.pitch;
    obs.yaw = Math.atan2(dir[1], dir[0]);
    obs.pitch = Math.asin(dir[2]);
    const fz = zoomFov(z, now);
    stel.core.fov = fz;
    zoomVR.fov = fz;
    zoomVR.n = null;
    if (z.st.img && z.st.radec && gal.ready) {
      const ax = skyAxes(z.st);
      if (ax) { zoomVR.n = ax.n; zoomVR.e = ax.e; }
    }
    // Saat citra survei ditempel, sembunyikan garis penanda objek (elips DSO).
    const hideHints = !!zoomVR.n;
    if (hideHints) stel.core.dsos.hints_visible = false;
    stel._core_update();
    stel._core_render(ewPx / s, ehPx / s, s);
    if (hideHints) stel.core.dsos.hints_visible = true;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, zoomTex);
    if (ewPx !== zoomTexW || ehPx !== zoomTexH) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, ewPx, ehPx, 0, gl.RGB, gl.UNSIGNED_BYTE, null);
      zoomTexW = ewPx; zoomTexH = ehPx;
    }
    gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, ewPx, ehPx);
    gl.bindTexture(gl.TEXTURE_2D, null);
    obs.yaw = sy; obs.pitch = sp;
    stel.core.fov = mainFov;
    stel._core_update();
    zoomVR.on = true;
    zoomVR.alpha = Math.min(1, (now - z.t0) / 500);
  }

  function zoomFlat(now) {
    const z = tour.zoom;
    const dir = tourTargetVec(z.st);
    if (!dir) return;
    stel.core.observer.yaw = Math.atan2(dir[1], dir[0]);
    stel.core.observer.pitch = Math.asin(dir[2]);
    if (!z.flatInit) { z.flatInit = true; z.fovStart = Math.max(z.fovStart, stel.core.fov); }
    const fz = zoomFov(z, now);
    stel.core.fov = fz;
    const gi = $('#gal-img');
    if (z.st.img && z.st.radec && gal.ready) {
      const ax = skyAxes(z.st);
      if (ax) {
        const px = (gal.fov * D2R) * Math.min(canvas.clientWidth, canvas.clientHeight) / fz;
        gi.style.width = gi.style.height = px + 'px';
        gi.style.transform = 'translate(-50%, -50%) rotate(' + Math.atan2(ax.n[0], ax.n[1]) + 'rad)';
        gi.style.opacity = Math.min(1, (now - z.t0) / 800);
        gi.hidden = false;
      }
    } else gi.hidden = true;
  }

  function tourVR(now, tan) {
    const ts = tourState(now);
    if (!ts) return;
    guide.tgtOn = 0;
    if (ts.sxyz && ts.sxyz[2] > 0.05) {
      const u = 0.5 + 0.5 * (ts.sxyz[0] / ts.sxyz[2]) / tan.tanX;
      const v = 0.5 + 0.5 * (ts.sxyz[1] / ts.sxyz[2]) / tan.tanY;
      if (u > 0.02 && u < 0.98 && v > 0.02 && v < 0.98) { guide.tgtOn = 1; guide.tgtU = u; guide.tgtV = v; }
    }
    updateLabel(ts.title, ts.line2, ts.found && !!ts.sxyz, ts.body, !!ts.body);
  }

  // Untuk pengujian/debug dari konsol.
  window.__tourDebug = () => ({ tour: tour && { key: tour.key, i: tour.i, found: tour.found, tgt: tour.tgt },
                                 guide: Object.assign({}, guide), tourTap: tourTap });

  let flatKey = '';
  function tourFlat(now) {
    const ts = tourState(now);
    if (!ts) return;
    $('#tour-ring').classList.toggle('found', !guide.arrowOn);
    $('#tour-ring').hidden = !ts.sxyz || !!tour.zoom;
    $('#tour-arrow').style.transform = 'rotate(' + (-guide.ang) + 'rad)';
    const key = ts.title + '|' + ts.line2 + '|' + ts.body;
    if (key === flatKey) return;
    flatKey = key;
    $('#tc-title').textContent = ts.title;
    $('#tc-hint').textContent = ts.line2;
    $('#tc-body').textContent = ts.body;
    $('#tour-next').disabled = !ts.found;
    $('#tour-next').textContent = tour.i >= tour.def.stops.length - 1 ? 'Selesai' : 'Lanjut ▶';
  }

  // ================================================================ MODE
  let wakeLock = null;
  async function requestSensors() {
    try {
      if (typeof DeviceOrientationEvent !== 'undefined' &&
          typeof DeviceOrientationEvent.requestPermission === 'function') {
        await DeviceOrientationEvent.requestPermission();
      }
    } catch (e) { /* iOS menolak */ }
  }

  async function enterVR() {
    await requestSensors();
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen)
        await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    } catch (e) { /* */ }
    // Kunci ke SATU arah landscape. Kalau dibiarkan 'landscape', layar bisa berputar
    // 180° sendiri saat HP menengadah (mendekati datar), dan langit tampak terbalik.
    try { if (screen.orientation && screen.orientation.lock) await screen.orientation.lock('landscape-primary'); } catch (e) { /* */ }
    try { if (navigator.wakeLock) wakeLock = await navigator.wakeLock.request('screen'); } catch (e) { /* */ }
    mode = 'vr';
    stel.core.projection = 1; // PROJ_PERSPECTIVE
    curFovKey = '';
    gaze.selected = 0;
    menu.hidden = true; touch.hidden = false; $('#btn-exit').hidden = false; $('#flat-hud').hidden = true;
    if (window.LangitNative && LangitNative.setVR) LangitNative.setVR(true);
  }

  function enterFlat() {
    mode = 'flat';
    stel.core.projection = 2; // PROJ_STEREOGRAPHIC
    stel.core.fov = 80 * D2R;
    stel.core.observer.roll = 0;
    menu.hidden = true; touch.hidden = true; $('#btn-exit').hidden = true; $('#flat-hud').hidden = false;
  }

  function showMenu() {
    if (tour) tourCleanup();
    closePage();
    mode = 'menu';
    menu.hidden = false; touch.hidden = true; $('#btn-exit').hidden = true; $('#flat-hud').hidden = true;
    if (stel) { stel.core.projection = 2; stel.core.fov = 80 * D2R; stel.core.observer.roll = 0; }
    try { if (wakeLock) { wakeLock.release(); wakeLock = null; } } catch (e) { /* */ }
    if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
    if (window.LangitNative && LangitNative.setVR) LangitNative.setVR(false);
    refreshMenu();
  }

  // Tombol "kembali" Android memanggil ini; true = sudah ditangani.
  window.__onBack = function () {
    for (const id of ['license-view', 'credits']) {
      const el = document.getElementById(id);
      if (el && !el.hidden) { el.hidden = true; return true; }
    }
    if (curPage) { closePage(); return true; }
    if (mode === 'menu') return false;
    showMenu();
    return true;
  };

  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && mode === 'vr' && !window.LangitNative) showMenu();
  });

  // Di mode VR: tombol Cardboard (= sentuhan) memilih objek; dua jari = keluar.
  touch.addEventListener('touchstart', (e) => {
    e.preventDefault();
    if (e.touches.length >= 2) { showMenu(); return; }
    if (tour) { tourTap(); return; }
    const ew = Math.floor(canvas.width / 2) / cfg.renderScale;
    const eh = canvas.height / cfg.renderScale;
    if (!selectAt(ew / 2, eh / 2)) stel.core.selection = null;
    labelKey = '';
  }, { passive: false });
  // Mouse (untuk tes di laptop tanpa sensor): seret = menoleh, klik = pilih.
  let drag = null;
  touch.addEventListener('mousedown', (e) => {
    drag = { x: e.clientX, y: e.clientY, moved: false,
             yaw: stel.core.observer.yaw, pitch: stel.core.observer.pitch };
  });
  window.addEventListener('mousemove', (e) => {
    if (!drag || mode !== 'vr') return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
    if (Rdev) return; // sensor aktif: arah dari sensor
    const k = 0.25 * D2R; // derajat per piksel
    stel.core.observer.yaw = drag.yaw - dx * k;
    stel.core.observer.pitch = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, drag.pitch + dy * k));
  });
  window.addEventListener('mouseup', () => {
    if (drag && !drag.moved && mode === 'vr' && tour) {
      tourTap();
    } else if (drag && !drag.moved && mode === 'vr') {
      const ew = Math.floor(canvas.width / 2) / cfg.renderScale;
      selectAt(ew / 2, canvas.height / cfg.renderScale / 2);
      labelKey = '';
    }
    drag = null;
  });
  $('#btn-exit').addEventListener('click', showMenu);
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (!window.__onBack()) { /* sudah di menu */ }
  });

  // ================================================================ MENU
  function applySky() {
    if (!stel) return;
    const c = stel.core;
    c.constellations.lines_visible = !!cfg.lines;
    c.constellations.images_visible = !!cfg.art;
    c.constellations.labels_visible = !!cfg.names;
    c.atmosphere.visible = !!cfg.atmosphere;
    c.landscapes.visible = !!cfg.landscape;
    c.lines.azimuthal.visible = !!cfg.azgrid || (lensPreview && $('#lens-grid').checked);
    c.lines.equatorial.visible = !!cfg.eqgrid;
    c.observer.latitude = cfg.lat * D2R;
    c.observer.longitude = cfg.lon * D2R;
    lastTimeSet = 0;
  }

  const fmt = { ttsRate: 2, tourStartSec: 0, tourNextSec: 0, k1: 2, k2: 2, viewScale: 2, lensOffset: 2, renderScale: 2, yawOffsetDeg: 0, timeOffsetH: 2 };
  function refreshMenu() {
    document.querySelectorAll('[data-num]').forEach((el) => { el.value = cfg[el.dataset.num]; });
    document.querySelectorAll('[data-out]').forEach((el) => {
      const k = el.dataset.out; el.textContent = Number(cfg[k]).toFixed(fmt[k]);
    });
    document.querySelectorAll('[data-opt]').forEach((el) => { el.checked = !!cfg[el.dataset.opt]; });
    $('#sensor-src').textContent = sensorSrc;
    $('#loc').textContent = cfg.lat.toFixed(4) + '°, ' + cfg.lon.toFixed(4) + '°';
  }

  document.querySelectorAll('[data-num]').forEach((el) => {
    el.addEventListener('input', () => {
      cfg[el.dataset.num] = parseFloat(el.value); save(); refreshMenu(); applySky(); curFovKey = '';
    });
  });
  document.querySelectorAll('[data-opt]').forEach((el) => {
    el.addEventListener('change', () => { cfg[el.dataset.opt] = el.checked; save(); applySky(); });
  });
  const sensorSel = $('#sensor-mode');
  sensorSel.value = cfg.sensorMode;
  sensorSel.addEventListener('change', () => {
    cfg.sensorMode = sensorSel.value; save(); applySensorMode();
    sensorSrc = '-';
  });
  document.querySelectorAll('[data-preset]').forEach((el) => {
    el.addEventListener('click', () => { Object.assign(cfg, PRESETS[el.dataset.preset]); save(); refreshMenu(); curFovKey = ''; });
  });
  $('#btn-calib').addEventListener('click', async () => {
    await requestSensors();
    setTimeout(() => {
      if (!Rdev) { alert('Sensor orientasi belum terbaca.'); return; }
      const v = computeView(1);
      cfg.yawOffsetDeg = Math.round(-(v.yaw - cfg.yawOffsetDeg * D2R) / D2R);
      if (cfg.yawOffsetDeg > 180) cfg.yawOffsetDeg -= 360;
      if (cfg.yawOffsetDeg < -180) cfg.yawOffsetDeg += 360;
      save(); refreshMenu();
    }, 300);
  });
  $('#btn-gps').addEventListener('click', () => {
    if (!navigator.geolocation) { alert('GPS tidak tersedia.'); return; }
    $('#loc').textContent = 'mencari…';
    navigator.geolocation.getCurrentPosition((p) => {
      cfg.lat = p.coords.latitude; cfg.lon = p.coords.longitude; save(); applySky(); refreshMenu();
    }, (err) => { alert('Gagal membaca GPS: ' + err.message); refreshMenu(); },
    { enableHighAccuracy: true, timeout: 15000 });
  });
  $('#btn-vr').addEventListener('click', enterVR);
  $('#btn-flat').addEventListener('click', enterFlat);
  $('#btn-menu').addEventListener('click', showMenu);
  $('#btn-gyro').addEventListener('click', async () => {
    await requestSensors();
    gyroFlat = !gyroFlat;
    $('#btn-gyro').textContent = 'Sensor: ' + (gyroFlat ? 'nyala' : 'mati');
    if (!gyroFlat) stel.core.observer.roll = 0;
  });
  // ---------------------------------------------------------------- tour (menu)
  const TOUR_ICON = { zodiak: '♈', planet: '🪐', milkyway: '🌌', galaksi: '🌀', nebula: '✨' };
  (function buildTourMenu() {
    const box = $('#tour-list');
    if (!box || !window.TOURS) return;
    for (const key of Object.keys(TOURS)) {
      const t = TOURS[key];
      const n = t.stops.filter(hasTarget).length;
      const b = document.createElement('button');
      b.className = 'card tour';
      b.dataset.tour = key;
      b.disabled = true;
      b.title = t.desc;
      b.innerHTML = '<span class="ic">' + (TOUR_ICON[key] || '⭐') + '</span><b>' +
        esc(t.title.replace(/^Tour /, '')) + '</b><small>' + esc(t.desc) + '</small><span class="n">' + n + ' objek</span>';
      b.addEventListener('click', () => startTour(key));
      box.appendChild(b);
    }
    if (!ttsSupported()) $('#tts-note').textContent = 'Suara tidak tersedia di perangkat/browser ini. Di Android, pasang "Layanan Ucapan Google" dan data suara Bahasa Indonesia.';
    $('#tts-test').addEventListener('click', () => speak('Halo, ini suara penjelasan jagatraya VR.'));
    const segs = document.querySelectorAll('[data-tourmode]');
    const paint = () => segs.forEach((b) => b.classList.toggle('on', b.dataset.tourmode === cfg.tourMode));
    segs.forEach((b) => b.addEventListener('click', () => { cfg.tourMode = b.dataset.tourmode; save(); paint(); }));
    paint();
    $('#tour-next').addEventListener('click', tourNext);
    $('#tour-skip').addEventListener('click', tourNext);
    $('#tour-quit').addEventListener('click', showMenu);
  })();

  // ---------------------------------------------------------------- halaman pengaturan
  let curPage = null;
  const LENS_VIEW = { yaw: 180 * D2R, pitch: 25 * D2R };
  function openPage(id) {
    closePage();
    const el = document.getElementById(id);
    if (!el) return;
    el.hidden = false; el.scrollTop = 0; curPage = el;
    refreshMenu();
    if (id === 'page-lens') setLensPreview(true);
  }
  function closePage() {
    if (!curPage) return;
    if (curPage.id === 'page-lens') setLensPreview(false);
    curPage.hidden = true; curPage = null;
  }
  function setLensPreview(on) {
    if (!stel) { lensPreview = false; return; }
    lensPreview = on;
    menu.classList.toggle('lens-live', on);
    curFovKey = '';
    if (on) {
      stel.core.projection = 1; // PROJ_PERSPECTIVE, sama seperti mode Cardboard
      stel.core.selection = null; labelKey = '';
    } else {
      stel.core.projection = 2; stel.core.fov = 80 * D2R; stel.core.observer.roll = 0;
    }
    applySky();
  }
  $('#lens-grid').addEventListener('change', () => { if (lensPreview) setLensPreview(true); });
  document.querySelectorAll('[data-page]').forEach((b) => b.addEventListener('click', () => openPage(b.dataset.page)));
  document.querySelectorAll('[data-back]').forEach((b) => b.addEventListener('click', closePage));
  $('#btn-time-now').addEventListener('click', () => { cfg.timeOffsetH = 0; save(); refreshMenu(); applySky(); });

  // ---------------------------------------------------------------- atribusi
  function esc(t) {
    return String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  }
  function renderCredits() {
    const box = $('#credits-list');
    if (box.childElementCount || !window.ATTRIBUTIONS) return;
    let html = '';
    for (const g of window.ATTRIBUTIONS) {
      html += '<div class="credit-group">' + esc(g.group) + '</div>';
      for (const it of g.items) {
        html += '<div class="credit"><div class="nm">' + esc(it.name) + '</div>' +
          (it.by ? '<div class="by">' + esc(it.by) + '</div>' : '') +
          (it.note ? '<div class="note">' + esc(it.note) + '</div>' : '') +
          '<div class="meta"><span class="chip">' + esc(it.license) + '</span>' +
          (it.file ? '<button data-license="' + esc(it.file) + '" data-title="' + esc(it.name + ' — ' + it.license) + '">Teks lisensi</button>' : '') +
          (it.url ? '<a href="' + esc(it.url) + '" target="_blank" rel="noopener">' + esc(it.url.replace(/^https?:\/\//, '')) + '</a>' : '') +
          '</div></div>';
      }
    }
    box.innerHTML = html;
  }
  async function showLicense(file, title) {
    $('#license-title').textContent = title || 'Lisensi';
    $('#license-text').textContent = 'Memuat…';
    $('#license-view').hidden = false;
    try {
      const r = await fetch('licenses/' + file + '.txt');
      if (!r.ok) throw new Error(r.status);
      $('#license-text').textContent = await r.text();
    } catch (e) {
      $('#license-text').textContent = 'Gagal memuat teks lisensi (' + e.message + ').';
    }
  }
  if (window.APP_SOURCE_URL) {
    const a = $('#src-url');
    a.href = window.APP_SOURCE_URL;
    a.textContent = window.APP_SOURCE_URL.replace(/^https?:\/\//, '');
  }
  $('#btn-credits').addEventListener('click', () => { renderCredits(); $('#credits').hidden = false; });
  document.addEventListener('click', (e) => {
    const lb = e.target.closest('[data-license]');
    if (lb) { showLicense(lb.dataset.license, lb.dataset.title); return; }
    const cb = e.target.closest('[data-close]');
    if (cb) $('#' + cb.dataset.close).hidden = true;
  });

  setInterval(() => {
    if (mode === 'menu') {
      $('#sensor-src').textContent = sensorSrc;
      $('#view-now').textContent = viewText();
    }
    if (mode === 'flat' && stel) {
      const sel = stel.core.selection;
      const name = sel ? objInfo(sel).name : '';
      $('#flat-info').textContent = (gyroFlat || cfg.debug) ? (name ? name + ' — ' : '') + viewText() : name;
    }
  }, 500);
  refreshMenu();

  // ================================================================ START
  // Tampilkan error apa pun di layar menu, supaya tidak diam di "Memuat engine…".
  window.addEventListener('error', (e) => {
    if (!stel) statusEl.textContent = 'Gagal memuat: ' + (e.message || e.type);
  });
  window.addEventListener('unhandledrejection', (e) => {
    if (!stel) statusEl.textContent = 'Gagal memuat: ' + (e.reason && e.reason.message || e.reason);
  });
  if (location.protocol === 'file:') {
    statusEl.innerHTML = 'Halaman dibuka langsung dari file (file://), sehingga browser memblokir ' +
      'pemuatan engine (.wasm) dan data langit.<br>Jalankan lewat server lokal: buka terminal di folder ' +
      '<b>www</b>, ketik <code>python -m http.server 8000</code>, lalu buka ' +
      '<b>http://localhost:8000</b>.';
    return;
  }
  if (typeof StelWebEngine === 'undefined') {
    statusEl.textContent = 'File js/stellarium-web-engine.js tidak ditemukan.';
    return;
  }
  setTimeout(() => {
    if (!stel) statusEl.textContent = 'Engine belum siap setelah 20 detik. Buka konsol browser (F12) ' +
      'untuk melihat errornya, dan pastikan WebGL aktif.';
  }, 20000);

  StelWebEngine({
    wasmFile: 'js/stellarium-web-engine.wasm',
    canvas: canvas,
    onReady: function (s) {
      stel = s;
      window.stel = s; // untuk debugging
      const c = s.core, b = 'skydata/';
      c.stars.addDataSource({ url: b + 'stars' });
      c.skycultures.addDataSource({ url: b + 'skycultures/western', key: 'western' });
      c.dsos.addDataSource({ url: b + 'dso' });
      c.landscapes.addDataSource({ url: b + 'landscapes/guereins', key: 'guereins' });
      c.milkyway.addDataSource({ url: b + 'surveys/milkyway' });
      c.planets.addDataSource({ url: b + 'surveys/sso/moon', key: 'moon' });
      c.planets.addDataSource({ url: b + 'surveys/sso/sun', key: 'sun' });
      c.planets.addDataSource({ url: b + 'surveys/sso/moon', key: 'default' });
      for (const pl of ['mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune'])
        c.planets.addDataSource({ url: b + 'surveys/sso/' + pl, key: pl });
      s.setFont('regular', 'fonts/Roboto-Regular.ttf', 1.38);
      s.setFont('bold', 'fonts/Roboto-Bold.ttf', 1.38);
      c.observer.pitch = 30 * D2R;
      c.projection = 2;
      c.fov = 80 * D2R;
      applySky();
      initGL();
      applySensorMode();
      s.renderHook = renderHook;
      statusEl.textContent = 'Siap. Pilih mode tampilan atau mulai tour.';
      $('#btn-vr').disabled = false;
      $('#btn-flat').disabled = false;
      document.querySelectorAll('#tour-list .card').forEach((b) => { b.disabled = false; });
      window.__langitReady = true;
    },
  });
})();
