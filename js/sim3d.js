/* Cảnh 3D cho mô phỏng: bàn thí nghiệm (linh kiện) và sa bàn robot. Dùng three.js (nạp theo yêu cầu). */
const Sim3D = (() => {
  let T = null;
  const load = async () => (T = T || await import('../vendor/three/three.module.min.js'));
  const at = (m, x, y, z) => { m.position.set(x, y, z); return m; };
  const hex = c => new T.Color(c);
  const box = (w, h, d, c, o = {}) => { const m = new T.Mesh(new T.BoxGeometry(w, h, d), new T.MeshStandardMaterial({ color: c, roughness: .6, metalness: .1, ...o })); return m; };
  const cyl = (r, h, c, o = {}) => new T.Mesh(new T.CylinderGeometry(r, r, h, 20), new T.MeshStandardMaterial({ color: c, roughness: .5, metalness: .2, ...o }));
  const canv = (w, h) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const tex = new T.CanvasTexture(cv); tex.colorSpace = T.SRGBColorSpace; return { cv, ctx: cv.getContext('2d'), tex }; };
  const label = (text, size = 1.6, color = '#e2e8f0') => {
    const { cv, ctx, tex } = canv(512, 64); ctx.fillStyle = color; ctx.font = 'bold 34px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, 256, 34, 500); tex.needsUpdate = true;
    const s = new T.Sprite(new T.SpriteMaterial({ map: tex, transparent: true, depthTest: false })); s.scale.set(size * 8, size, 1); s.renderOrder = 5; return s;
  };
  const screen = (w, h, c) => { const { cv, ctx, tex } = canv(c.w, c.h); const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map: tex })); m.rotation.x = -Math.PI / 2; return { mesh: m, cv, ctx, tex }; };

  /* ---- linh kiện ---- */
  const F = {};
  F.led = ({ pin }) => {
    const g = new T.Group(); g.add(at(box(2, .4, 2, 0x334155), 0, .2, 0));
    const bulb = new T.Mesh(new T.SphereGeometry(.8, 20, 16), new T.MeshStandardMaterial({ color: 0x7f1d1d, emissive: 0xff2222, emissiveIntensity: 0 })); bulb.position.y = 1.1; g.add(bulb);
    return { g, name: 'LED GPIO ' + pin, update: s => { const pw = s.pwm[pin]; const lv = pw && pw[0] !== 50 ? pw[1] / 65535 : s.out[pin]; bulb.material.emissiveIntensity = lv * 2.2; bulb.material.color.setHex(lv > .02 ? 0xff6b6b : 0x7f1d1d); } };
  };
  F.button = ({ pin, pull }) => {
    const g = new T.Group(); g.add(at(box(3, .8, 3, 0x1e293b), 0, .4, 0));
    const cap = cyl(.9, .7, 0xef4444); cap.position.y = 1.1; g.add(cap);
    return { g, name: 'Nút GPIO ' + pin, press: true, update: (s, inp) => { cap.position.y = (inp[pin] >= 0 && inp[pin] !== (pull === 2 ? 1 : 0)) ? .8 : 1.1; },
      controls: [{ type: 'hold', label: 'Giữ nút (GPIO ' + pin + ')', down: io => io.set(pin, pull === 2 ? 0 : 1), up: io => io.set(pin, -1) }] };
  };
  F.pot = ({ pin }) => {
    const g = new T.Group(); g.add(at(box(3, .8, 3, 0x1d4ed8), 0, .4, 0));
    const k = cyl(1, .8, 0xe5e7eb); k.position.y = 1.2; g.add(k); const mark = box(.2, .2, 1, 0x111827); mark.position.set(0, 1.65, -.5); k.add(mark);
    return { g, name: 'Analog GPIO ' + pin, update: (s, inp) => { k.rotation.y = -(inp[40 + pin] / 4095) * Math.PI * 1.5 + Math.PI * .75; },
      controls: [{ type: 'range', label: 'Analog GPIO ' + pin, min: 0, max: 4095, step: 1, value: 0, apply: (v, io) => io.set(40 + pin, v) }] };
  };
  F.np = ({ pin, n }) => {
    const g = new T.Group(), cells = [], cnt = Math.min(n || 8, 60), w = Math.min(1.6, 24 / cnt);
    g.add(at(box(cnt * w + 1, .3, 2.2, 0x111827), 0, .15, 0));
    for (let i = 0; i < cnt; i++) { const c = box(w * .8, .5, 1.4, 0x222222, { emissive: 0x000000 }); c.position.set((i - (cnt - 1) / 2) * w, .5, 0); g.add(c); cells.push(c); }
    return { g, name: 'WS2812B GPIO ' + pin, update: s => { const a = s.np[pin]; if (!a) return; for (let i = 0; i < cells.length; i++) { const r = a[i * 3] || 0, gg = a[i * 3 + 1] || 0, b = a[i * 3 + 2] || 0; cells[i].material.emissive.setRGB(r / 255, gg / 255, b / 255); cells[i].material.color.setRGB(.1 + r / 400, .1 + gg / 400, .1 + b / 400); cells[i].material.emissiveIntensity = (r + gg + b) ? 1.6 : 0; } } };
  };
  F.oled = () => {
    const g = new T.Group(); g.add(at(box(8, .4, 5, 0x0b1220), 0, .2, 0));
    const sc = screen(6.8, 3.4, { w: 128, h: 64 }); sc.mesh.position.y = .42; g.add(sc.mesh); let last = null;
    const draw = o => { const { ctx, tex } = sc; ctx.fillStyle = '#020617'; ctx.fillRect(0, 0, 128, 64); if (o.on) { const img = ctx.getImageData(0, 0, 128, 64), d = img.data, pages = Math.floor(o.buf.length / 128); for (let p = 0; p < pages; p++) for (let x = 0; x < 128; x++) { const b = o.buf[p * 128 + x]; for (let bit = 0; bit < 8; bit++) if (b & (1 << bit)) { const y = p * 8 + bit, i = (y * 128 + x) * 4; d[i] = 120; d[i + 1] = 230; d[i + 2] = 255; d[i + 3] = 255; } } ctx.putImageData(img, 0, 0); } tex.needsUpdate = true; };
    draw({ buf: new Uint8Array(1024), on: true });
    return { g, name: 'OLED (I2C)', update: s => { if (s.oled && s.oled !== last) { last = s.oled; draw(s.oled); } } };
  };
  F.lcd = () => {
    const g = new T.Group(); g.add(at(box(11, .5, 4.6, 0x14532d), 0, .25, 0));
    const sc = screen(9.6, 3.2, { w: 320, h: 100 }); sc.mesh.position.y = .52; g.add(sc.mesh); let last = null, rows = 2;
    const draw = o => { const { ctx, tex } = sc; ctx.fillStyle = o.bl ? '#74d36a' : '#1d3a1d'; ctx.fillRect(0, 0, 320, 100); ctx.fillStyle = '#10300f'; ctx.font = 'bold 26px monospace'; ctx.textBaseline = 'top'; for (let r = 0; r < rows; r++) ctx.fillText(o.rows[r].slice(0, 16).padEnd(16, ' '), 12, 12 + r * 38); tex.needsUpdate = true; };
    draw({ rows: ['', '', '', ''], bl: 1 });
    return { g, name: 'LCD 1602 (I2C)', update: s => { if (s.lcd && s.lcd !== last) { last = s.lcd; draw(s.lcd); } } };
  };
  const SEG = { a: [2, 1, 10, 2], b: [12, 3, 2, 10], c: [12, 14, 2, 10], d: [2, 25, 10, 2], e: [0, 14, 2, 10], f: [0, 3, 2, 10], g: [2, 13, 10, 2] };
  F.tm = () => {
    const g = new T.Group(); g.add(at(box(9, .4, 3.8, 0x0f172a), 0, .2, 0));
    const sc = screen(8, 3, { w: 256, h: 96 }); sc.mesh.position.y = .42; g.add(sc.mesh); let last = null;
    const draw = o => { const { ctx, tex } = sc; ctx.fillStyle = '#050505'; ctx.fillRect(0, 0, 256, 96); const names = 'abcdefg'; for (let d = 0; d < 4; d++) { const ox = 12 + d * 60, oy = 20; for (let i = 0; i < 7; i++) { const [x, y, w, h] = SEG[names[i]]; ctx.fillStyle = (o.on && (o.seg[d] & (1 << i))) ? '#ff3030' : '#2a0a0a'; ctx.fillRect(ox + x * 2.2, oy + y * 1.8, w * 2.2, h * 1.8); } if (d === 1) { ctx.fillStyle = (o.on && (o.seg[1] & 0x80)) ? '#ff3030' : '#2a0a0a'; ctx.fillRect(ox + 58, oy + 14, 6, 6); ctx.fillRect(ox + 58, oy + 30, 6, 6); } } tex.needsUpdate = true; };
    draw({ seg: [0, 0, 0, 0], on: true });
    return { g, name: 'TM1637', update: s => { if (s.tm && s.tm !== last) { last = s.tm; draw(s.tm); } } };
  };
  F.mx = ({ n }) => {
    const g = new T.Group(), cnt = n || 1; g.add(at(box(cnt * 5 + .5, .4, 5.4, 0x14532d), 0, .2, 0));
    const sc = screen(cnt * 4.6, 4.6, { w: 64 * cnt, h: 64 }); sc.mesh.position.y = .42; g.add(sc.mesh); let last = null;
    const draw = o => { const { ctx, tex } = sc; ctx.fillStyle = '#0a0a0a'; ctx.fillRect(0, 0, 64 * cnt, 64); for (let m = 0; m < cnt; m++) for (let r = 0; r < 8; r++) { const v = (o.rows[m] || [])[r] || 0; for (let c = 0; c < 8; c++) { ctx.fillStyle = (o.on && (v & (0x80 >> c))) ? '#ff2a2a' : '#2b0f0f'; ctx.beginPath(); ctx.arc(m * 64 + c * 8 + 4, r * 8 + 4, 3, 0, 6.3); ctx.fill(); } } tex.needsUpdate = true; };
    draw({ rows: [], on: true });
    return { g, name: 'Ma trận LED', update: s => { if (s.mx && s.mx !== last) { last = s.mx; draw(s.mx); } } };
  };
  F.sr04 = () => {
    const g = new T.Group(); g.add(at(box(5, .4, 2.2, 0x1d4ed8), 0, .2, 0));
    for (const x of [-1.3, 1.3]) { const e = cyl(.9, 1, 0xcbd5e1); e.rotation.x = Math.PI / 2; e.position.set(x, 1.1, 0); g.add(e); }
    return { g, name: 'HC-SR04', update: () => {}, controls: [{ type: 'range', label: 'Khoảng cách (cm)', min: 2, max: 400, step: 1, value: 50, apply: (v, io) => io.set(100, Math.round(v * 10)) }] };
  };
  F.dht = () => {
    const g = new T.Group(); g.add(at(box(2.6, 3.4, 1.6, 0x38bdf8), 0, 1.7, 0));
    return { g, name: 'DHT', update: () => {}, controls: [
      { type: 'range', label: 'Nhiệt độ (°C)', min: -10, max: 60, step: .5, value: 25, apply: (v, io) => io.set(101, Math.round(v * 10)) },
      { type: 'range', label: 'Độ ẩm (%)', min: 0, max: 100, step: 1, value: 60, apply: (v, io) => io.set(102, Math.round(v * 10)) }] };
  };
  F.ds18 = () => {
    const g = new T.Group(); const c = cyl(.5, 4, 0x94a3b8); c.position.y = 2; g.add(c);
    return { g, name: 'DS18B20', update: () => {}, controls: [{ type: 'range', label: 'Nhiệt độ DS18B20 (°C)', min: -20, max: 100, step: .5, value: 24.5, apply: (v, io) => io.set(103, Math.round(v * 10)) }] };
  };
  F.bh = () => {
    const g = new T.Group(); g.add(at(box(3, .4, 2.4, 0x7c3aed), 0, .2, 0)); const s = box(.9, .5, .9, 0xfef3c7); s.position.set(0, .6, 0); g.add(s);
    return { g, name: 'BH1750', update: () => {}, controls: [{ type: 'range', label: 'Ánh sáng (lux)', min: 0, max: 10000, step: 10, value: 300, apply: (v, io) => io.set(104, Math.round(v)) }] };
  };
  F.mpu = () => {
    const g = new T.Group(), b = box(3.4, .4, 2.6, 0x0d9488); b.position.y = 1.2; g.add(b); const st = { roll: 0, pitch: 0 };
    const set = (io) => { const r = st.roll * Math.PI / 180, p = st.pitch * Math.PI / 180; io.set(105, Math.round(-Math.sin(p) * 1000)); io.set(106, Math.round(Math.sin(r) * Math.cos(p) * 1000)); io.set(107, Math.round(Math.cos(r) * Math.cos(p) * 1000)); b.rotation.set(-st.pitch * Math.PI / 180, 0, -st.roll * Math.PI / 180); };
    return { g, name: 'MPU6050', update: () => {}, controls: [
      { type: 'range', label: 'Góc lăn (°)', min: -90, max: 90, step: 1, value: 0, apply: (v, io) => { st.roll = v; set(io); } },
      { type: 'range', label: 'Góc chúi (°)', min: -90, max: 90, step: 1, value: 0, apply: (v, io) => { st.pitch = v; set(io); } },
      { type: 'range', label: 'Tốc độ quay Z (°/s)', min: -250, max: 250, step: 1, value: 0, apply: (v, io) => io.set(110, Math.round(v * 10)) }] };
  };
  F.rtc = () => {
    const g = new T.Group(); g.add(at(box(4, .4, 3, 0x0e7490), 0, .2, 0));
    const sc = screen(3.6, 1.2, { w: 256, h: 80 }); sc.mesh.position.y = .42; g.add(sc.mesh); let lastS = '';
    return { g, name: 'DS3231', update: () => { const t = new Date().toLocaleTimeString('vi-VN'); if (t !== lastS) { lastS = t; const { ctx, tex } = sc; ctx.fillStyle = '#020617'; ctx.fillRect(0, 0, 256, 80); ctx.fillStyle = '#67e8f9'; ctx.font = 'bold 40px monospace'; ctx.fillText(t, 20, 54); tex.needsUpdate = true; } } };
  };
  F.servo = ({ pin }) => {
    const g = new T.Group(); g.add(at(box(4, 3.2, 2, 0x1d4ed8), 0, 1.6, 0));
    const horn = new T.Group(); horn.position.set(1, 3.4, 0); const arm = box(3.4, .3, .6, 0xf8fafc); arm.position.x = 1.3; horn.add(arm); g.add(horn);
    return { g, name: 'Servo GPIO ' + pin, update: s => { const pw = s.pwm[pin]; if (!pw) return; const us = pw[1] / 65535 * 20000, a = Math.max(0, Math.min(180, (us - 500) / 2000 * 180)); horn.rotation.y = -a * Math.PI / 180; } };
  };
  F.stepper = () => {
    const g = new T.Group(); const body = cyl(2.4, 2.2, 0x94a3b8); body.position.y = 1.1; g.add(body);
    const shaft = new T.Group(); shaft.position.y = 2.3; const p = box(.4, .4, 2.6, 0xef4444); p.position.z = -1.2; shaft.add(p); g.add(shaft);
    return { g, name: 'Động cơ bước', update: s => { shaft.rotation.y = -(s.stp / 4096) * Math.PI * 2; } };
  };
  F.board = () => {
    const g = new T.Group(); g.add(at(box(12, .5, 7, 0x14532d), 0, .25, 0));
    g.add(at(box(5, .4, 3.2, 0x111827), 1.2, .7, 0));
    g.add(at(box(2.4, 1, 1.8, 0xcbd5e1), -5.4, .75, 0));
    const sc = screen(5, 1.4, { w: 320, h: 90 }); sc.mesh.position.set(1.2, .92, 0); sc.ctx.fillStyle = '#e2e8f0'; sc.ctx.font = 'bold 48px sans-serif'; sc.ctx.textAlign = 'center'; sc.ctx.fillText('DAT Controller', 160, 62); sc.tex.needsUpdate = true; sc.mesh.material.transparent = true; g.add(sc.mesh);
    return { g, name: 'DAT Controller', update: () => {} };
  };

  /* ---- khung nhìn ---- */
  function createView(container) {
    const canvas = document.createElement('canvas'); canvas.style.cssText = 'width:100%;height:100%;display:block;touch-action:none'; container.appendChild(canvas);
    const renderer = new T.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true }); renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    const scene = new T.Scene(); scene.background = hex(0x0f172a);
    scene.add(new T.AmbientLight(0xffffff, .75)); const sun = new T.DirectionalLight(0xffffff, .9); sun.position.set(30, 60, 20); scene.add(sun);
    const camera = new T.PerspectiveCamera(45, 1, .5, 1200);
    const orb = { th: .3, ph: 1.0, r: 70, tx: 0, tz: 0, ty: 0 };
    const place = () => { camera.position.set(orb.tx + orb.r * Math.sin(orb.ph) * Math.sin(orb.th), orb.ty + orb.r * Math.cos(orb.ph), orb.tz + orb.r * Math.sin(orb.ph) * Math.cos(orb.th)); camera.lookAt(orb.tx, orb.ty, orb.tz); };
    const ptr = new Map(); let pd = 0;
    canvas.addEventListener('pointerdown', e => { canvas.setPointerCapture(e.pointerId); ptr.set(e.pointerId, [e.clientX, e.clientY]); pd = 0; });
    canvas.addEventListener('pointerup', e => ptr.delete(e.pointerId)); canvas.addEventListener('pointercancel', e => ptr.delete(e.pointerId));
    canvas.addEventListener('pointermove', e => { const p = ptr.get(e.pointerId); if (!p) return;
      if (ptr.size === 1) { orb.th -= (e.clientX - p[0]) * .008; orb.ph = Math.max(.15, Math.min(1.5, orb.ph - (e.clientY - p[1]) * .008)); }
      else if (ptr.size === 2) { const o = [...ptr.entries()].find(([k]) => k !== e.pointerId)[1], d0 = Math.hypot(p[0] - o[0], p[1] - o[1]), d1 = Math.hypot(e.clientX - o[0], e.clientY - o[1]); orb.r = Math.max(15, Math.min(400, orb.r * d0 / (d1 || 1))); }
      p[0] = e.clientX; p[1] = e.clientY; orb.moved = true; place(); });
    canvas.addEventListener('wheel', e => { e.preventDefault(); orb.r = Math.max(15, Math.min(400, orb.r * (1 + e.deltaY * .001))); orb.moved = true; place(); }, { passive: false });
    const view = { T, canvas, renderer, scene, camera, orb, place, comps: [], arena: null, group: new T.Group(), io: null };
    scene.add(view.group);
    view.resize = () => { const w = container.clientWidth || 300, h = container.clientHeight || 200; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); };
    view.clear = () => { view.group.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } }); view.group.clear(); view.comps = []; view.arena = null; };
    view.render = () => renderer.render(scene, camera);
    view.dispose = () => { view.clear(); renderer.dispose(); canvas.remove(); };
    view.resize(); place();
    return view;
  }

  /* ---- bàn thí nghiệm ---- */
  const SLOTS = []; for (const z of [14, -14, 28, -28]) for (const x of [-16, 0, 16]) SLOTS.push([x, z]);
  function addComp(view, kind, opts, pins = []) {
    const f = F[kind]; if (!f) return null; const c = f(opts); c.kind = kind; c.pins = pins; view.comps.push(c);
    const i = view.comps.length - 1, [x, z] = kind === 'board' ? [0, 0] : (SLOTS[(i - 1) % SLOTS.length] || [0, 0]); c.g.position.set(x, 0, z); view.group.add(c.g);
    if (kind !== 'board') {
      const nm = label(c.name, 1.7); nm.position.set(x, 7, z); view.group.add(nm);
      const col = [0xf59e0b, 0x22c55e, 0x38bdf8, 0xe879f9, 0xf87171][i % 5], ax = x > 8 ? 4 : x < -8 ? -4 : 0, az = z > 0 ? 3.5 : -3.5;
      const pts = [new T.Vector3(ax, 1, az), new T.Vector3(ax, 1, z > 0 ? z - 3 : z + 3), new T.Vector3(x, 1.2, z > 0 ? z - 2 : z + 2)];
      view.group.add(new T.Line(new T.BufferGeometry().setFromPoints(pts), new T.LineBasicMaterial({ color: col })));
    }
    fit(view);
    return c;
  }
  function fit(view) {
    if (view.orb.moved || view.mode !== 'bench') return; let minx = -8, maxx = 8, minz = -5, maxz = 5;
    for (const c of view.comps) { const p = c.g.position; minx = Math.min(minx, p.x - 7); maxx = Math.max(maxx, p.x + 7); minz = Math.min(minz, p.z - 6); maxz = Math.max(maxz, p.z + 6); }
    const w = maxx - minx, d = maxz - minz; view.orb.tx = (minx + maxx) / 2; view.orb.tz = (minz + maxz) / 2;
    view.orb.r = Math.max(36, Math.max(w / (view.camera.aspect || 1.4) * 1.15, d * 1.1) * 1.25 + 16); view.place();
  }
  function floor(view, w, d, color) { const m = new T.Mesh(new T.PlaneGeometry(w, d), new T.MeshStandardMaterial({ color, roughness: 1 })); m.rotation.x = -Math.PI / 2; m.position.y = -.05; view.group.add(m); return m; }
  function setBench(view) { view.clear(); view.mode = 'bench'; view.orb.moved = false; floor(view, 160, 120, 0x1e293b); const gh = new T.GridHelper(160, 32, 0x334155, 0x273449); gh.position.y = 0; view.group.add(gh);
    Object.assign(view.orb, { th: .2, ph: 1.05, r: 52, tx: 0, tz: 0, ty: 0 }); view.place(); addComp(view, 'board', {}); }

  /* ---- sa bàn robot ---- */
  const AR = { W: 200, D: 140, PX: 5 };
  const PRESETS = {
    free: { name: 'Sân trống', boxes: [] },
    obstacles: { name: 'Tránh vật cản', boxes: [[-30, -20, 14, 14], [30, 15, 16, 16], [-5, 35, 12, 12], [55, -35, 14, 10], [-60, 25, 10, 18]] },
    line: { name: 'Đường line (oval)', boxes: [], track: 'oval' },
    line8: { name: 'Đường line (số 8)', boxes: [], track: 'eight' }
  };
  function drawTrack(ctx, kind) {
    ctx.fillStyle = '#e5e7eb'; ctx.fillRect(0, 0, AR.W * AR.PX, AR.D * AR.PX);
    ctx.strokeStyle = '#0a0a0a'; ctx.lineWidth = 4 * AR.PX; ctx.lineJoin = 'round';
    const cx = AR.W * AR.PX / 2, cy = AR.D * AR.PX / 2; ctx.beginPath();
    if (kind === 'oval') ctx.ellipse(cx, cy, 70 * AR.PX, 42 * AR.PX, 0, 0, Math.PI * 2);
    else if (kind === 'eight') { for (let i = 0; i <= 120; i++) { const t = i / 120 * Math.PI * 2, x = cx + 72 * AR.PX * Math.sin(t), y = cy + 36 * AR.PX * Math.sin(2 * t); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); } ctx.closePath(); }
    if (kind) ctx.stroke();
  }
  function setArena(view, presetId, sensors) {
    view.clear(); view.mode = 'arena'; const P = PRESETS[presetId] || PRESETS.free;
    const fl = canv(AR.W * AR.PX, AR.D * AR.PX); drawTrack(fl.ctx, P.track); fl.tex.needsUpdate = true;
    const fm = new T.Mesh(new T.PlaneGeometry(AR.W, AR.D), new T.MeshStandardMaterial({ map: fl.tex, roughness: 1 })); fm.rotation.x = -Math.PI / 2; view.group.add(fm);
    const aabbs = []; const wall = (x, z, w, d) => { const m = box(w, 8, d, 0x475569); m.position.set(x, 4, z); view.group.add(m); aabbs.push([x - w / 2, z - d / 2, x + w / 2, z + d / 2]); };
    wall(0, -AR.D / 2 - 1, AR.W + 4, 2); wall(0, AR.D / 2 + 1, AR.W + 4, 2); wall(-AR.W / 2 - 1, 0, 2, AR.D); wall(AR.W / 2 + 1, 0, 2, AR.D);
    for (const [x, z, w, d] of P.boxes) { const m = box(w, 8, d, 0xf97316); m.position.set(x, 4, z); view.group.add(m); aabbs.push([x - w / 2, z - d / 2, x + w / 2, z + d / 2]); }
    const robot = new T.Group(); const body = box(11, 4, 14, 0x0ea5e9); body.position.y = 3.2; robot.add(body);
    for (const sx of [-6.2, 6.2]) { const w = cyl(3, 2, 0x111827); w.rotation.z = Math.PI / 2; w.position.set(sx, 3, 1.5); robot.add(w); }
    for (const sx of [-2.4, 2.4]) { const e = cyl(1.4, 2, 0xe2e8f0); e.rotation.x = Math.PI / 2; e.position.set(sx, 4.6, -7.4); robot.add(e); }
    const arrow = box(2, 1, 4, 0xfacc15); arrow.position.set(0, 5.4, 2); robot.add(arrow);
    for (const lx of [-3, 0, 3]) { const s = box(1.6, .6, 1.6, 0xfacc15); s.position.set(lx, 1.2, -8); robot.add(s); }
    view.group.add(robot);
    Object.assign(view.orb, { th: 0, ph: .75, r: 190, tx: 0, tz: 8, ty: 0 }); view.place();
    view.arena = { robot, aabbs, floor: fl, x: -60, z: 40, th: P.track ? 0 : 0, sensors: sensors || {}, preset: presetId, dist: 400, black: [0, 0, 0], v: [0, 0], trail: 0 };
    if (P.track === 'oval') { view.arena.x = 0; view.arena.z = 42 - 0; view.arena.th = Math.PI / 2; }
    if (P.track === 'eight') { view.arena.x = 72; view.arena.z = 0; view.arena.th = 0; }
    // 3D tâm robot theo hướng
    return view.arena;
  }
  function rayBox(ox, oz, dx, dz, b) { let t0 = 0, t1 = 1e9; for (const [o, d, lo, hi] of [[ox, dx, b[0], b[2]], [oz, dz, b[1], b[3]]]) { if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) return 1e9; } else { let a = (lo - o) / d, c = (hi - o) / d; if (a > c) [a, c] = [c, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, c); if (t0 > t1) return 1e9; } } return t0; }
  /* mỗi khung hình: nhận tốc độ hai bánh (-1..1) và dt (giây, đã nhân tốc độ mô phỏng), trả về cảm biến */
  function stepArena(view, vl, vr, dt) {
    const A = view.arena; if (!A) return null; const VMAX = 30, TRACK = 9, R = 8;
    const v = (vl + vr) / 2 * VMAX; A.th += (vl - vr) * VMAX / TRACK * dt; A.v = [vl, vr];
    let nx = A.x + Math.sin(A.th) * v * dt, nz = A.z - Math.cos(A.th) * v * dt;
    for (const b of A.aabbs) { const cx = Math.max(b[0], Math.min(nx, b[2])), cz = Math.max(b[1], Math.min(nz, b[3])), dx = nx - cx, dz = nz - cz, d2 = dx * dx + dz * dz; if (d2 < R * R) { const d = Math.sqrt(d2) || .001; if (d2 === 0) { nx = A.x; nz = A.z; } else { nx = cx + dx / d * R; nz = cz + dz / d * R; } } }
    A.x = nx; A.z = nz;
    const fx = Math.sin(A.th), fz = -Math.cos(A.th), rx = Math.cos(A.th), rz = Math.sin(A.th);
    const ox = A.x + fx * 7, oz = A.z + fz * 7; let best = 400;
    for (const b of A.aabbs) { const t = rayBox(ox, oz, fx, fz, b); if (t >= 0 && t < best) best = t; }
    A.dist = best;
    const ctx = A.floor.ctx; A.black = [-3, 0, 3].map(l => { const px = Math.round((A.x + fx * 8 + rx * l + AR.W / 2) * AR.PX), py = Math.round((A.z + fz * 8 + rz * l + AR.D / 2) * AR.PX); if (px < 0 || py < 0 || px >= AR.W * AR.PX || py >= AR.D * AR.PX) return 0; const d = ctx.getImageData(px, py, 1, 1).data; return (d[0] + d[1] + d[2]) / 3 < 90 ? 1 : 0; });
    A.robot.position.set(A.x, 0, A.z); A.robot.rotation.y = -A.th;
    return { dist: A.dist, black: A.black };
  }
  return { load, createView, setBench, setArena, stepArena, addComp, PRESETS, F };
})();
