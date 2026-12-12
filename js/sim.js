/* Mô phỏng 3D: giao diện, vòng lặp, nối giữa worker MicroPython và cảnh three.js */
Object.assign(I18N_EN, {'Mô phỏng 3D':'3D simulator','Bàn thí nghiệm':'Lab bench','Sa bàn robot':'Robot arena','Chạy':'Run','Dừng':'Stop','Âm thanh':'Sound','Đóng':'Close',
 'Đang chạy':'Running','Đã dừng':'Stopped','Chương trình đã kết thúc':'Program finished','Lỗi khi chạy':'Run error','Đang nạp bộ mô phỏng…':'Loading simulator…',
 'Cảm biến và nút':'Sensors and buttons','Chưa có cảm biến hay nút nào để chỉnh. Chạy chương trình để các chân được dùng hiện ra.':'No sensors or buttons to adjust yet. Run the program and the pins it uses will appear.',
 'Tải lại để bật chỉnh trực tiếp':'Reload to enable live sensor control','Sân trống':'Empty arena','Tránh vật cản':'Avoid obstacles','Đường line (oval)':'Line track (oval)','Đường line (số 8)':'Line track (figure 8)',
 'Trình duyệt chưa bật chế độ chỉnh cảm biến trực tiếp (cần tải lại trang một lần). Khi chỉnh, chương trình sẽ khởi động lại.':'Live sensor control is off (reload the page once). Changing a value restarts the program.',
 'Không tạo được cảnh 3D (WebGL).':'Could not create the 3D scene (WebGL).','Mô phỏng':'Simulator',
 'Tối đa':'Max','Gửi dữ liệu thử':'Send test data','Gửi':'Send','Chủ đề (topic)':'Topic','Nội dung':'Message','Phản hồi HTTP':'HTTP response',
 'Nội dung phản hồi (văn bản hoặc JSON)':'Response body (text or JSON)','Đã gửi':'Sent',
 'Sa bàn robot cần tải lại trang một lần để cảm biến vạch và siêu âm gửi được vào chương trình. Hiện robot sẽ không nhìn thấy gì.':'The robot arena needs one page reload so the line and ultrasonic sensors can reach the program. Right now the robot sees nothing.',
 'Khối "chạy nền" (_thread) chưa mô phỏng được: phần chạy nền bị bỏ qua.':'The "run in background" block (_thread) cannot be simulated: the background part is skipped.',
 'Chân {pin} chỉ để đọc (GPIO 34-39), không xuất ra được trên ESP32 thật.':'Pin {pin} is input-only (GPIO 34-39); it cannot be an output on a real ESP32.',
 'Chân {pin} nối với bộ nhớ flash (GPIO 6-11), không nên dùng.':'Pin {pin} is wired to the flash memory (GPIO 6-11); avoid using it.'});
const SIM = { ui: null, view: null, worker: null, inp: null, S: null, mode: 'bench', preset: 'free', open: false, raf: 0, last: 0, cfg: null, keys: new Set(), reserved: new Set(), pinMode: {}, adcPins: new Set(),
  speed: 100, sound: false, audio: null, running: false, restartT: 0, core: null, io: null, ctl: [], injQ: [], pendingInj: null, httpBody: '' };
const simEmpty = () => ({ out: new Array(40).fill(0), pwm: {}, np: {}, stp: 0, ms: 0 });

function simUI() {
  if (SIM.ui) return SIM.ui;
  const d = document.createElement('div'); d.id = 'simOv'; d.hidden = true;
  d.innerHTML = `<div class="sim-bar"><b>🧪 ${i18t('Mô phỏng 3D')}</b>
   <div class="sim-tabs"><button data-m="bench" class="on">${i18t('Bàn thí nghiệm')}</button><button data-m="arena">${i18t('Sa bàn robot')}</button></div>
   <select id="simPreset" hidden></select>
   <button id="simRun" class="sim-b" title="${i18t('Chạy')}">▶</button><button id="simStopB" class="sim-b" title="${i18t('Dừng')}">■</button>
   <select id="simSpeed"><option value="50">0.5×</option><option value="100" selected>1×</option><option value="200">2×</option><option value="400">4×</option><option value="1000">10×</option><option value="100000">${i18t('Tối đa')}</option></select>
   <button id="simSnd" class="sim-b" title="${i18t('Âm thanh')}">🔇</button><span id="simSt" class="sim-st"></span><button id="simClose" class="sim-b" title="${i18t('Đóng')}">✕</button></div>
  <div class="sim-body"><div id="simView"></div><div class="sim-side"><div id="simNote"></div><h4>${i18t('Cảm biến và nút')}</h4><div id="simCtl"></div><div id="simInj"></div><pre id="simLog"></pre></div></div>`;
  document.body.appendChild(d); SIM.ui = d; const q = s => d.querySelector(s);
  q('#simClose').onclick = simClose; q('#simRun').onclick = () => simStart(); q('#simStopB').onclick = () => simStop(i18t('Đã dừng'));
  d.querySelectorAll('.sim-tabs button').forEach(b => b.onclick = () => simSetMode(b.dataset.m));
  const ps = q('#simPreset'); ['free', 'obstacles', 'line', 'line8'].forEach(k => { const o = document.createElement('option'); o.value = k; o.textContent = i18t(Sim3D.PRESETS[k].name); ps.appendChild(o); });
  ps.onchange = () => { SIM.preset = ps.value; simSetMode('arena'); };
  q('#simSpeed').onchange = e => { SIM.speed = +e.target.value; if (SIM.io) SIM.io.set(81, SIM.speed); if (!SIM.shared) simStart(); };
  q('#simSnd').onclick = () => { SIM.sound = !SIM.sound; q('#simSnd').textContent = SIM.sound ? '🔊' : '🔇'; simAudio(); };
  new ResizeObserver(() => SIM.view && SIM.view.resize()).observe(q('#simView'));
  return d;
}
const simLog = (t, cls) => { const el = SIM.ui.querySelector('#simLog'), s = document.createElement('div'); if (cls) s.className = cls; s.textContent = t; el.appendChild(s); while (el.childNodes.length > 300) el.removeChild(el.firstChild); el.scrollTop = el.scrollHeight; };
const simStatus = t => { SIM.ui.querySelector('#simSt').textContent = t; };
const simCode = () => { if (!$('manual').checked) { try { gen(); } catch (e) { dwarn(e); } } return $('py').value; };

async function simOpen() {
  /* Đóng ô nhập số/dropdown/flyout của Blockly (nằm ngoài vùng workspace) trước khi che bằng mô phỏng */
  try { Blockly.hideChaff(); if (Blockly.WidgetDiv) Blockly.WidgetDiv.hide(); if (Blockly.DropDownDiv) Blockly.DropDownDiv.hideWithoutAnimation(); if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); } catch (e) { dwarn(e); }
  const ui = simUI(); ui.hidden = false; SIM.open = true; simStatus(i18t('Đang nạp bộ mô phỏng…'));
  try {
    await Sim3D.load(); SIM.core = SIM.core || await import('../sim/core.mjs');
    if (!SIM.view) SIM.view = Sim3D.createView(ui.querySelector('#simView'));
  } catch (e) { dwarn(e); simStatus(i18t('Không tạo được cảnh 3D (WebGL).')); simLog(String(e && e.message || e), 'sim-err'); return; }
  SIM.view.resize(); cancelAnimationFrame(SIM.raf); SIM.last = performance.now(); SIM.raf = requestAnimationFrame(simFrame);
  simSetMode(SIM.mode);
}
function simClose() { simStop(); SIM.open = false; cancelAnimationFrame(SIM.raf); SIM.ui.hidden = true; if (SIM.audio) { try { SIM.audio.osc.stop(); } catch (_) {} SIM.audio = null; } }

function simSetMode(m) {
  SIM.mode = m; const ui = SIM.ui;
  ui.querySelectorAll('.sim-tabs button').forEach(b => b.classList.toggle('on', b.dataset.m === m));
  ui.querySelector('#simPreset').hidden = m !== 'arena'; ui.querySelector('#simPreset').value = SIM.preset;
  simStart();
}

/* ---- dựng cảnh theo mã đang chạy ---- */
function simBuild(code) {
  const cfg = SIM.cfg = SIM.core.scanCode(code), v = SIM.view;
  SIM.keys = new Set(); SIM.reserved = new Set(); SIM.pinMode = {}; SIM.adcPins = new Set(); SIM.ctl = [];
  const res = (...p) => p.filter(x => x != null).forEach(x => SIM.reserved.add(+x));
  if (cfg.tm) res(...cfg.tm); if (cfg.mx) res(cfg.mx[0], cfg.mx[1], cfg.mx[2]); if (cfg.stp) res(...cfg.stp);
  if (cfg.sr04Pins) res(cfg.sr04Pins[0], cfg.sr04Pins[1]);
  const motor = cfg.xeCfg ? cfg.xeCfg.slice(0, 4).map(Number) : [26, 27, 14, 12];
  SIM.motor = { pins: motor, mode: cfg.xeCfg ? cfg.xeCfg[4] : 'dir2' };
  if (cfg.xe) res(...motor);
  const L = cfg.line ? cfg.line : (cfg.lineOne ? [cfg.lineOne[0], 35, 32, cfg.lineOne[1]] : [34, 35, 32, 1]);
  SIM.line = { pins: [L[0], L[1], L[2]], level: L[3] };
  if (SIM.mode === 'arena') { res(...SIM.line.pins); Sim3D.setArena(v, SIM.preset, {}); }
  else {
    Sim3D.setBench(v);
    if (cfg.oled) simAdd('oled'); if (cfg.lcd) simAdd('lcd'); if (cfg.tm) simAdd('tm'); if (cfg.mx) simAdd('mx', { n: cfg.mx[3] });
    if (cfg.sr04) simAdd('sr04'); if (cfg.dht) simAdd('dht'); if (cfg.ds18) simAdd('ds18'); if (cfg.bh) simAdd('bh'); if (cfg.mpu) simAdd('mpu'); if (cfg.rtc) simAdd('rtc'); if (cfg.stp) simAdd('stepper');
  }
  simControls(); simInjectUI(code);
}
function simAdd(kind, opts = {}, key = kind + (opts.pin ?? '')) {
  if (SIM.keys.has(key) || SIM.mode !== 'bench') return null; SIM.keys.add(key);
  const c = Sim3D.addComp(SIM.view, kind, opts, opts.pin != null ? [opts.pin] : []); if (c && c.controls) { SIM.ctl.push(...c.controls); simControls(true); } return c;
}
function simControls(append) {
  const box = SIM.ui.querySelector('#simCtl'); box.innerHTML = '';
  if (!SIM.ctl.length) { box.textContent = i18t('Chưa có cảm biến hay nút nào để chỉnh. Chạy chương trình để các chân được dùng hiện ra.'); box.className = 'sim-empty'; return; }
  box.className = '';
  SIM.ctl.forEach(c => {
    const row = document.createElement('div'); row.className = 'sim-row';
    if (c.type === 'range') {
      const lab = document.createElement('label'), val = document.createElement('span'), r = document.createElement('input'); r.type = 'range'; r.min = c.min; r.max = c.max; r.step = c.step; r.value = c.value;
      lab.textContent = c.label + ': '; val.textContent = c.value; lab.appendChild(val); r.oninput = () => { c.value = +r.value; val.textContent = r.value; c.apply(c.value, SIM.io); simRestartIfNeeded(); };
      row.append(lab, r);
    } else {
      const b = document.createElement('button'); b.className = 'sim-hold'; b.textContent = c.label;
      const dn = e => { e.preventDefault(); c.down(SIM.io); b.classList.add('on'); simRestartIfNeeded(); }, up = () => { c.up(SIM.io); b.classList.remove('on'); };
      b.addEventListener('pointerdown', dn); b.addEventListener('pointerup', up); b.addEventListener('pointerleave', up); b.addEventListener('pointercancel', up); row.append(b);
    }
    box.appendChild(row);
  });
}
function simRestartIfNeeded() { if (SIM.shared || !SIM.running) return; clearTimeout(SIM.restartT); SIM.restartT = setTimeout(() => simStart(true), 500); }

/* ---- chạy / dừng ---- */
function simStart(keepScene) {
  if (!SIM.open || !SIM.view) return;
  simStop(null); const ui = SIM.ui; ui.querySelector('#simLog').innerHTML = '';
  const code = simCode();
  if (!keepScene) simBuild(code);
  SIM.S = simEmpty();
  const iso = typeof crossOriginIsolated !== 'undefined' && crossOriginIsolated && typeof SharedArrayBuffer !== 'undefined';
  SIM.shared = iso; const buf = iso ? new SharedArrayBuffer(512 * 4) : new ArrayBuffer(512 * 4); SIM.inp = new Int32Array(buf); SIM.core.defaultInputs(SIM.inp); SIM.inp[81] = SIM.speed;
  if (SIM.httpBody) simMail(SIM.inp, 4, SIM.httpBody);
  if (!iso && SIM.pendingInj) { simMail(SIM.inp, SIM.pendingInj[0], SIM.pendingInj[1]); SIM.pendingInj = null; }
  SIM.injQ = [];
  SIM.io = { set: (i, v) => { SIM.inp[i] = v; } };
  SIM.ctl.forEach(c => { if (c.type === 'range') c.apply(c.value, SIM.io); });
  const note = ui.querySelector('#simNote'); note.innerHTML = '';
  if (!iso) { const p = document.createElement('div'); p.className = 'sim-warn'; p.textContent = SIM.mode === 'arena' ? i18t('Sa bàn robot cần tải lại trang một lần để cảm biến vạch và siêu âm gửi được vào chương trình. Hiện robot sẽ không nhìn thấy gì.') : i18t('Trình duyệt chưa bật chế độ chỉnh cảm biến trực tiếp (cần tải lại trang một lần). Khi chỉnh, chương trình sẽ khởi động lại.'); const b = document.createElement('button'); b.textContent = i18t('Tải lại để bật chỉnh trực tiếp'); b.onclick = () => location.reload(); p.appendChild(b); note.appendChild(p); }
  try {
    const w = SIM.worker = new Worker('./sim/worker.mjs', { type: 'module' });
    w.onmessage = e => simOnMsg(e.data); w.onerror = e => { simLog(String(e.message || 'worker error'), 'sim-err'); simStatus(i18t('Lỗi khi chạy')); };
    w.postMessage({ t: 'start', code, speed: SIM.speed, sab: iso ? buf : null, init: iso ? null : Array.from(SIM.inp) });
    SIM.running = true; simStatus(i18t('Đang chạy'));
  } catch (err) { simLog(String(err.message || err), 'sim-err'); simStatus(i18t('Lỗi khi chạy')); }
}
function simStop(msg) { clearTimeout(SIM.restartT); if (SIM.worker) { SIM.worker.terminate(); SIM.worker = null; } SIM.running = false; if (msg && SIM.ui) simStatus(msg); simAudio(); }

function simOnMsg(m) {
  switch (m.t) {
    case 'state': Object.assign(SIM.S, m); break;
    case 'out': simLog(m.s); break;
    case 'err': simLog(m.s, 'sim-err'); break;
    case 'log': simLog('[' + m.k + '] ' + m.m, 'sim-log'); break;
    case 'reserve': (m.pins || []).forEach(p => p >= 0 && SIM.reserved.add(p)); SIM.view.comps.filter(c => c.kind === 'led' || c.kind === 'button').forEach(c => { if (c.pins.some(p => SIM.reserved.has(p))) simRemove(c); }); break;
    case 'pincfg': SIM.pinMode[m.pin] = m; simPinComp(m.pin); break;
    case 'dev': simOnDev(m); break;
    case 'warnbox': simWarnBox(m); break;
    case 'end': SIM.running = false; simStatus(m.result === 'error' ? i18t('Lỗi khi chạy') : (m.result === 'stopped' ? i18t('Đã dừng') : i18t('Chương trình đã kết thúc'))); break;
  }
}
function simRemove(c) { const v = SIM.view; v.group.remove(c.g); const i = v.comps.indexOf(c); if (i >= 0) v.comps.splice(i, 1); SIM.keys.delete(c.key); if (c.controls) { SIM.ctl = SIM.ctl.filter(x => !c.controls.includes(x)); simControls(true); } }
function simPinComp(pin) {
  if (SIM.mode !== 'bench' || SIM.reserved.has(pin)) return; const pm = SIM.pinMode[pin] || {};
  if (SIM.adcPins.has(pin)) { simAddKeyed('pot', { pin }, 'pot' + pin); return; }
  if (pm.mode === 1) simAddKeyed('led', { pin }, 'led' + pin);
  else if (pm.mode === 0) simAddKeyed('button', { pin, pull: pm.pull }, 'btn' + pin);
}
function simAddKeyed(kind, opts, key) { const c = simAdd(kind, opts, key); if (c) c.key = key; return c; }
function simOnDev(m) {
  if (SIM.mode !== 'bench') return;
  if (m.k === 'adc') { SIM.adcPins.add(m.pin); const b = SIM.view.comps.find(c => c.key === 'btn' + m.pin); if (b) simRemove(b); simPinComp(m.pin); }
  else if (m.k === 'np') { SIM.reserved.add(m.pin); const l = SIM.view.comps.find(c => c.key === 'led' + m.pin); if (l) simRemove(l); simAddKeyed('np', { pin: m.pin, n: m.n }, 'np' + m.pin); }
  else if (m.k === 'dht') { SIM.reserved.add(m.pin); simAddKeyed('dht', {}, 'dht'); }
  else if (m.k === 'ds18') { SIM.reserved.add(m.pin); simAddKeyed('ds18', {}, 'ds18'); }
  else if (m.k === 'sr04') { simAddKeyed('sr04', {}, 'sr04'); }
  else if (m.k === 'pwm') {
    /* tần số lấy từ chính message 'dev' (message 'state' tới sau nên SIM.S.pwm chưa có chân này) */
    const fr = m.f != null ? m.f : (SIM.S && SIM.S.pwm[m.pin] ? SIM.S.pwm[m.pin][0] : null);
    if (SIM.motor && SIM.cfg.xe && SIM.motor.pins.includes(m.pin)) return;
    if (fr === 50) { simAddKeyed('servo', { pin: m.pin }, 'servo' + m.pin); const l = SIM.view.comps.find(c => c.key === 'led' + m.pin); if (l) simRemove(l); }
    else if (!SIM.reserved.has(m.pin)) simAddKeyed('led', { pin: m.pin }, 'led' + m.pin);
  }
}

/* ---- hộp cảnh báo từ worker ---- */
function simWarnBox(m) {
  const note = SIM.ui.querySelector('#simNote'), tpl = {
    thread: 'Khối "chạy nền" (_thread) chưa mô phỏng được: phần chạy nền bị bỏ qua.',
    inonly: 'Chân {pin} chỉ để đọc (GPIO 34-39), không xuất ra được trên ESP32 thật.',
    flash: 'Chân {pin} nối với bộ nhớ flash (GPIO 6-11), không nên dùng.'
  }[m.k]; if (!tpl) return;
  const p = document.createElement('div'); p.className = 'sim-warn'; p.style.marginBottom = '6px'; p.textContent = i18t(tpl).replace('{pin}', m.pin); note.appendChild(p);
}

/* ---- gửi dữ liệu thử vào chương trình (ESP-NOW, MQTT, Bluetooth, HTTP) ---- */
function simMail(inp, kind, text) {
  const cps = Array.from(String(text)).slice(0, 300);
  Atomics.store(inp, 201, cps.length); cps.forEach((ch, i) => Atomics.store(inp, 202 + i, ch.codePointAt(0))); Atomics.store(inp, 200, kind);
}
function simPump() {
  const inp = SIM.inp; if (!inp || !SIM.shared || !SIM.running || !SIM.injQ.length || Atomics.load(inp, 200) !== 0) return;
  const [k, s] = SIM.injQ.shift(); simMail(inp, k, s);
}
function simSend(kind, text, topic) {
  const s = kind === 2 ? (topic || '') + '\u0000' + text : text;
  if (kind === 4) SIM.httpBody = text;
  if (SIM.shared) { SIM.injQ.push([kind, s]); simPump(); }
  else { SIM.pendingInj = [kind, s]; simStart(true); }
}
function simInjectUI(code) {
  const box = SIM.ui.querySelector('#simInj'); box.innerHTML = '';
  const kinds = [];
  if (/\bespnow\b/.test(code)) kinds.push([1, 'ESP-NOW']);
  if (/\bumqtt\b/.test(code)) kinds.push([2, 'MQTT']);
  if (/\bbluetooth\b/.test(code)) kinds.push([3, 'Bluetooth']);
  if (/\b(?:urequests|requests)\b/.test(code)) kinds.push([4, i18t('Phản hồi HTTP')]);
  if (!kinds.length) return;
  const h = document.createElement('h4'); h.textContent = i18t('Gửi dữ liệu thử'); box.appendChild(h);
  const sel = document.createElement('select'); kinds.forEach(([k, n]) => { const o = document.createElement('option'); o.value = k; o.textContent = n; sel.appendChild(o); });
  const topic = document.createElement('input'); topic.placeholder = i18t('Chủ đề (topic)');
  const txt = document.createElement('input'); const go = document.createElement('button'); go.className = 'sim-hold'; go.textContent = i18t('Gửi');
  const sync = () => { const k = +sel.value; topic.hidden = k !== 2; txt.placeholder = k === 4 ? i18t('Nội dung phản hồi (văn bản hoặc JSON)') : i18t('Nội dung'); };
  sel.onchange = sync; sync();
  const fire = () => { simSend(+sel.value, txt.value, topic.value); simStatus(i18t('Đã gửi')); };
  go.onclick = fire; txt.onkeydown = e => { if (e.key === 'Enter') fire(); };
  box.append(sel, topic, txt, go);
}

/* ---- vòng lặp hình ảnh ---- */
function simFrame(ts) {
  if (!SIM.open) return; SIM.raf = requestAnimationFrame(simFrame);
  const dt = Math.min(.05, (ts - SIM.last) / 1000); SIM.last = ts; const S = SIM.S || simEmpty(), v = SIM.view; if (!v) return;
  if (SIM.mode === 'arena' && v.arena && SIM.inp) {
    const m = SIM.motor, duty = p => S.pwm[p] ? S.pwm[p][1] / 65535 : (S.out[p] ? 1 : 0);
    const sp = i => { const a = m.pins[i * 2], b = m.pins[i * 2 + 1]; return m.mode === 'dir2' ? duty(a) - duty(b) : duty(a) * (S.out[b] ? -1 : 1); };
    const r = Sim3D.stepArena(v, Math.max(-1, Math.min(1, sp(0))), Math.max(-1, Math.min(1, sp(1))), dt * Math.min(SIM.speed, 400) / 100);
    if (r && SIM.running) { SIM.inp[100] = Math.round(Math.min(400, r.dist) * 10); const lv = SIM.line.level; SIM.line.pins.forEach((p, i) => { SIM.inp[p] = r.black[i] ? lv : 1 - lv; }); }
  }
  simPump();
  for (const c of v.comps) c.update(S, SIM.inp || new Int32Array(512).fill(-1));
  v.render(); simSound(S);
}
function simAudio() {
  if (SIM.sound && !SIM.audio) { try { const ctx = new (window.AudioContext || window.webkitAudioContext)(), osc = ctx.createOscillator(), g = ctx.createGain(); g.gain.value = 0; osc.connect(g); g.connect(ctx.destination); osc.start(); SIM.audio = { ctx, osc, g }; } catch (_) {} }
  if (!SIM.sound && SIM.audio) { SIM.audio.g.gain.value = 0; }
}
function simSound(S) {
  const a = SIM.audio; if (!a) return; let f = 0;
  if (SIM.sound && SIM.running) for (const k in S.pwm) { const p = +k, [fr, d] = S.pwm[k]; if (fr >= 100 && fr <= 8000 && d > 0 && !(SIM.cfg && SIM.cfg.xe && SIM.motor.pins.includes(p))) { f = fr; break; } }
  if (f) { a.osc.frequency.value = f; a.g.gain.value = .04; } else a.g.gain.value = 0;
}

/* ---- nút trên thanh công cụ ---- */
(() => {
  const b = document.createElement('button'); b.className = 'ic'; b.id = 'bSim'; b.title = i18t('Mô phỏng 3D'); b.textContent = '🧪'; b.style.cssText = 'background:#8b5cf6;color:#fff';
  const rc = $('runControls'); if (rc) rc.appendChild(b); b.onclick = guard(() => simOpen());
})();
