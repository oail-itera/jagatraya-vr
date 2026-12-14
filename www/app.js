/*
 * jagatraya VR — lapisan Cardboard untuk Stellarium Web Engine.
 * Copyright (c) 2026 Tim Jagat Raya VR.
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
  let gl = null, prog = null, quadBuf = null, skyTex = null, labelTex = null;
  let skyTexW = 0, skyTexH = 0;
  const U = {};

  const VS = `
    attribute vec2 aPos;
    varying vec2 vPos;
    void main() { vPos = aPos; gl_Position = vec4(aPos, 0.0, 1.0); }`;
  const FS = `
    precision highp float;
    varying vec2 vPos;
    uniform sampler2D uSky, uLabel;
    uniform float uAspect, uLensOffset, uScale, uProgress, uReticle, uLabelOn, uHover;
    uniform vec2 uK, uTanMax, uTexPx, uLabelPx;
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

      // Titik bidik + cincin progres (digambar di ruang gambar, ikut terdistorsi).
      vec2 d = (uv - 0.5) * uTexPx;
      float rr = length(d);
      float w = uReticle * 0.18;
      float ring = 1.0 - smoothstep(0.0, w, abs(rr - uReticle));
      col = mix(col, mix(vec3(0.8), vec3(0.45, 0.85, 1.0), uHover), ring * 0.85);
      float dotc = 1.0 - smoothstep(0.0, w, rr - w);
      col = mix(col, vec3(1.0), dotc * 0.9);
      float a01 = fract(atan(d.x, d.y) / 6.2831853 + 1.0);
      float arc = (1.0 - smoothstep(0.0, w * 1.2, abs(rr - uReticle * 1.55))) * step(a01, uProgress);
      col = mix(col, vec3(1.0, 0.78, 0.25), arc);

      // Label nama objek di bawah titik bidik.
      if (uLabelOn > 0.5) {
        vec2 c = vec2(0.0, -(uReticle * 2.4 + uLabelPx.y * 0.5));
        vec2 lp = (d - c) / uLabelPx + 0.5;
        if (lp.x >= 0.0 && lp.y >= 0.0 && lp.x <= 1.0 && lp.y <= 1.0) {
          vec4 l = texture2D(uLabel, lp);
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
     'uHover', 'uK', 'uTanMax', 'uTexPx', 'uLabelPx'].forEach((n) => { U[n] = gl.getUniformLocation(prog, n); });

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
    labelTex = mkTex();
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  // Kanvas 2D kecil untuk teks label (diunggah hanya saat teks berubah).
  const labelCanvas = document.createElement('canvas');
  labelCanvas.width = 512; labelCanvas.height = 128;
  const lctx = labelCanvas.getContext('2d');
  let labelKey = '';
  function updateLabel(line1, line2, selected) {
    const key = line1 + '|' + line2 + '|' + selected;
    if (key === labelKey) return;
    labelKey = key;
    lctx.clearRect(0, 0, 512, 128);
    if (line1) {
      lctx.textAlign = 'center';
      lctx.font = 'bold 46px Roboto, sans-serif';
      const w = Math.min(500, Math.max(lctx.measureText(line1).width, 120) + 40);
      lctx.fillStyle = 'rgba(0,0,0,0.55)';
      lctx.beginPath();
      if (lctx.roundRect) lctx.roundRect(256 - w / 2, 4, w, line2 ? 118 : 64, 18);
      else lctx.rect(256 - w / 2, 4, w, line2 ? 118 : 64);
      lctx.fill();
      lctx.fillStyle = selected ? '#ffd36b' : '#ffffff';
      lctx.fillText(line1, 256, 52, 480);
      if (line2) {
        lctx.font = '34px Roboto, sans-serif';
        lctx.fillStyle = '#b9c6e4';
        lctx.fillText(line2, 256, 100, 480);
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
    gl.uniform2f(U.uLabelPx, 150 * s, 37.5 * s);
    gl.uniform1f(U.uProgress, gaze.progress);
    gl.uniform1f(U.uHover, gaze.ptr ? 1 : 0);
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

    const s = mode === 'vr' ? cfg.renderScale : Math.min(window.devicePixelRatio || 1, 2);
    const W = canvas.clientWidth, H = canvas.clientHeight;
    const cw = Math.round(W * s), ch = Math.round(H * s);
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }

    setTime(now);
    const v = computeView(dt);
    if (mode === 'vr' || (mode === 'flat' && gyroFlat)) {
      if (v) {
        const obs = stel.core.observer;
        obs.yaw = v.yaw; obs.pitch = v.pitch; obs.roll = v.roll;
      }
    }

    stel._core_update();

    if (mode !== 'vr') {
      stel._core_render(cw / s, ch / s, s);
      return;
    }

    const ewPx = Math.floor(cw / 2), ehPx = ch;
    const aspect = ewPx / ehPx;
    const tan = eyeTan(aspect);
    const fovKey = tan.tanX.toFixed(4) + '/' + aspect.toFixed(4);
    if (fovKey !== curFovKey) {
      curFovKey = fovKey;
      // Untuk proyeksi perspektif engine, 'fov' = sudut pada sisi terpendek.
      stel.core.fov = 2 * Math.atan(aspect >= 1 ? tan.tanY : tan.tanX);
    }
    stel._core_render(ewPx / s, ehPx / s, s);
    updateGaze(now, dt, ewPx / s / 2, ehPx / s / 2);
    composite(ewPx, ehPx, s, tan, aspect);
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
    if (drag && !drag.moved && mode === 'vr') {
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
    c.lines.azimuthal.visible = !!cfg.azgrid;
    c.lines.equatorial.visible = !!cfg.eqgrid;
    c.observer.latitude = cfg.lat * D2R;
    c.observer.longitude = cfg.lon * D2R;
    lastTimeSet = 0;
  }

  const fmt = { k1: 2, k2: 2, viewScale: 2, lensOffset: 2, renderScale: 2, yawOffsetDeg: 0, timeOffsetH: 2 };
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
      s.setFont('regular', 'fonts/Roboto-Regular.ttf', 1.38);
      s.setFont('bold', 'fonts/Roboto-Bold.ttf', 1.38);
      c.observer.pitch = 30 * D2R;
      c.projection = 2;
      c.fov = 80 * D2R;
      applySky();
      initGL();
      applySensorMode();
      s.renderHook = renderHook;
      statusEl.textContent = 'Siap. Pasang HP di Cardboard lalu tekan "Masuk mode Cardboard".';
      $('#btn-vr').disabled = false;
      $('#btn-flat').disabled = false;
      window.__langitReady = true;
    },
  });
})();
