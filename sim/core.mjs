/* DAT ROBO simulator core: chạy mã MicroPython (WebAssembly) với phần cứng ESP32 giả.
   Dùng được trong Web Worker và Node (để kiểm thử).
   Bộ nhớ chia sẻ `inp` (Int32Array):
     [0..39]   mức số đầu vào do giao diện ép (-1 = không ép)
     [40..79]  ADC thô 0..4095
     [80]      cờ dừng
     [100..111] kênh cảm biến: 100 siêu âm (cm x10), 101 nhiệt độ DHT (x10), 102 độ ẩm DHT (x10), 103 DS18B20 (x10),
                104 lux, 105..107 gia tốc mg (x,y,z), 108..110 tốc độ quay (°/s x10) */
export const CH = { SR04: 100, DHT_T: 101, DHT_H: 102, DS18: 103, LUX: 104, AX: 105, GX: 108 };
export function defaultInputs(inp) {
  inp.fill(-1, 0, 40); inp.fill(0, 40, 80); inp[80] = 0; inp[81] = 100;
  inp[CH.SR04] = 500; inp[CH.DHT_T] = 250; inp[CH.DHT_H] = 600; inp[CH.DS18] = 245; inp[CH.LUX] = 300;
  inp[CH.AX] = 0; inp[CH.AX + 1] = 0; inp[CH.AX + 2] = 1000; inp[CH.GX] = inp[CH.GX + 1] = inp[CH.GX + 2] = 0;
}
const STEP_SEQ = ['1000', '1100', '0100', '0110', '0010', '0011', '0001', '1001'];

export function scanCode(code) {
  /* Lấy kết quả khớp CUỐI CÙNG: mã thư viện chứa sẵn lời gọi mặc định (vd tm_init(18, 19) trong _td()) nằm trước lời gọi của người dùng */
  const last = re => { const g = new RegExp(re.source, 'g'); let m, r = null; while ((m = g.exec(code))) r = m; return r; };
  const R = re => { const m = last(re); return m ? m.slice(1).map(Number) : null; };
  const has = re => re.test(code);
  return {
    tm: has(/\btm_(?:init|number|time|text|bright|clear)\(/) ? (R(/tm_init\((\d+), (\d+)\)/) || [18, 19]) : null,
    mx: has(/\bmx_(?:init|bright|clear|text|pixel|show|scroll)\(/) ? (R(/mx_init\((\d+), (\d+), (\d+), (\d+), (\d+)\)/) || [23, 18, 5, 1, 0]) : null,
    stp: has(/\bstp_(?:init|steps|deg|off)\(/) ? (R(/stp_init\((\d+), (\d+), (\d+), (\d+)\)/) || [14, 27, 26, 25]) : null,
    oled: has(/\boled_(?:init|clear|text|show|pixel|line|rect|circle)\(/),
    lcd: has(/\blcd_(?:init|clear|print|light)\(/),
    bh: has(/\bbh_(?:init|lux)\(/), mpu: has(/\bmpu_(?:init|accel|gyro|angle)\(/), rtc: has(/\brtc_(?:init|set|get|text)\(/),
    sr04: has(/\bsr04_(?:cm|near)\(/), dht: has(/\bdht_(?:temp|hum)\(/), ds18: has(/\bds18_temp\(/),
    xe: has(/\b(?:xe_move|dong_co|xe_joy|xe_dung)\(/),
    xeCfg: (m => m ? m.slice(1) : null)(last(/xe_cau_hinh\((\d+), (\d+), (\d+), (\d+), '(\w+)'\)/)),
    sr04Pins: R(/sr04_(?:cm|near)\((\d+), (\d+)/), line: R(/line_err\((\d+), (\d+), (\d+), (\d)\)/), lineOne: R(/line_black\((\d+), (\d)\)/)
  };
}

export async function runSim({ mpUrl, prelude, code, inp, post, limitMs = 0, speed = 1 }) {
  const mpMod = await import(mpUrl);
  const cfg = scanCode(code);
  const hasSAB = typeof SharedArrayBuffer !== 'undefined';
  const sleepArr = hasSAB ? new Int32Array(new SharedArrayBuffer(4)) : null;
  const MAXSPD = 100000;   /* inp[81] >= MAXSPD: chế độ "tối đa", bỏ qua thời gian chờ */
  let spd = speed >= MAXSPD / 100 ? 1 : speed, vt = 0, lastReal = performance.now(), extraMs = 0, lastPost = 0, stopped = false;
  /* Đồng hồ cộng dồn: đổi tốc độ giữa chừng chỉ ảnh hưởng đoạn sau, thời gian không bị nhảy lùi/tiến */
  const nowMs = () => { const r = performance.now(); vt += (r - lastReal) * spd; lastReal = r; return vt + extraMs; };

  // ---- trạng thái thiết bị ----
  const st = { out: new Uint8Array(40), mode: new Int8Array(40).fill(-1), pull: new Int8Array(40).fill(-1), pwm: {}, np: {}, d: {} };
  const seen = new Set();
  const disc = (k, o = {}) => { const key = k + ':' + (o.pin ?? ''); if (seen.has(key)) return; seen.add(key); post({ t: 'dev', k, ...o }); };
  const dirty = new Set();
  // OLED
  const oled = { buf: null, on: true };
  // LCD
  const lcd = { ddram: new Uint8Array(128).fill(32), addr: 0, bl: 1, nib: [], mode4: false, prevE: 0, initN: 0 };
  // TM1637
  const tm = { clk: 0, dio: 0, inB: false, bit: 0, cur: 0, first: true, addr: 0, writing: false, seg: [0, 0, 0, 0], br: 7, on: true };
  // MAX7219
  const mx = { din: 0, clk: 0, cs: 1, bits: [], n: 1, rows: [], bright: 4, on: true };
  // stepper
  const stp = { total: 0, idx: -1 };
  // đồng hồ DS3231
  let rtcOffset = 0;

  const flush = (force) => {
    const now = performance.now();
    if (!force && now - lastPost < 30) return;
    lastPost = now;
    const m = { t: 'state', ms: Math.floor(nowMs()), out: Array.from(st.out), pwm: st.pwm, stp: stp.total };
    if (dirty.has('np')) m.np = st.np;
    if (dirty.has('oled') && oled.buf) m.oled = { buf: oled.buf.slice(), on: oled.on };
    if (dirty.has('lcd')) m.lcd = { rows: lcdRows(), bl: lcd.bl };
    if (dirty.has('tm')) m.tm = { seg: tm.seg.slice(), br: tm.br, on: tm.on };
    if (dirty.has('mx')) m.mx = { n: mx.n, rows: mx.rows.map(r => r.slice()), bright: mx.bright, on: mx.on };
    dirty.clear();
    post(m);
  };
  const lcdRows = () => {
    const offs = [0x00, 0x40, 0x14, 0x54], rows = [];
    for (let r = 0; r < 4; r++) { let s = ''; for (let c = 0; c < 20; c++) s += String.fromCharCode(lcd.ddram[offs[r] + c] || 32); rows.push(s); }
    return rows;
  };

  // ---- thiết bị bit-bang ----
  const watch = new Set();
  if (cfg.tm) { watch.add(cfg.tm[0]); watch.add(cfg.tm[1]); }
  if (cfg.mx) { watch.add(cfg.mx[0]); watch.add(cfg.mx[1]); watch.add(cfg.mx[2]); }
  if (cfg.stp) cfg.stp.forEach(p => watch.add(p));
  const onPin = (n, v, prev) => {
    if (cfg.tm && (n === cfg.tm[0] || n === cfg.tm[1])) {
      const clk = cfg.tm[0], dio = cfg.tm[1];
      if (n === dio) {
        if (tm.clk === 1) { if (prev === 1 && v === 0) { tm.inB = true; tm.bit = 0; tm.cur = 0; tm.first = true; tm.writing = false; } else if (prev === 0 && v === 1) { tm.inB = false; } }
        tm.dio = v;
      } else {
        const rise = tm.clk === 0 && v === 1; tm.clk = v;
        if (rise && tm.inB) {
          if (tm.bit < 8) { tm.cur |= (tm.dio << tm.bit); tm.bit++; }
          else { tmByte(tm.cur); tm.bit = 0; tm.cur = 0; }
        }
      }
    }
    if (cfg.mx && (n === cfg.mx[0] || n === cfg.mx[1] || n === cfg.mx[2])) {
      const [din, clk, cs] = cfg.mx;
      if (n === din) mx.din = v;
      else if (n === clk) { const rise = mx.clk === 0 && v === 1; mx.clk = v; if (rise && mx.cs === 0) mx.bits.push(mx.din); }
      else if (n === cs) { if (mx.cs === 1 && v === 0) mx.bits = []; if (mx.cs === 0 && v === 1) mxLatch(); mx.cs = v; }
    }
    if (cfg.stp && cfg.stp.includes(n)) {
      const pat = cfg.stp.map(p => st.out[p]).join(''), i = STEP_SEQ.indexOf(pat);
      if (i >= 0) { if (stp.idx >= 0) { let d = (i - stp.idx + 8) % 8; if (d > 4) d -= 8; stp.total += d; } stp.idx = i; }
    }
  };
  const tmByte = (b) => {
    if (tm.first) { tm.first = false;
      if ((b & 0xC0) === 0x80) { tm.on = !!(b & 8); tm.br = b & 7; dirty.add('tm'); }
      else if ((b & 0xC0) === 0xC0) { tm.addr = b & 7; tm.writing = true; }
    } else if (tm.writing && tm.addr < 4) { tm.seg[tm.addr++] = b; dirty.add('tm'); }
  };
  const mxLatch = () => {
    const words = Math.floor(mx.bits.length / 16); if (!words) return;
    if (words > mx.n || !mx.rows.length) { mx.n = Math.max(mx.n, words); }
    while (mx.rows.length < mx.n) mx.rows.push(new Array(8).fill(0));
    for (let k = 0; k < words; k++) {
      let w = 0; for (let i = 0; i < 16; i++) w = (w << 1) | mx.bits[k * 16 + i];
      const reg = w >> 8, val = w & 255, mod = words - 1 - k;
      if (reg >= 1 && reg <= 8) mx.rows[mod][reg - 1] = val;
      else if (reg === 0x0A) mx.bright = val & 15;
      else if (reg === 0x0C) mx.on = !!(val & 1);
    }
    dirty.add('mx');
  };

  // ---- I2C ----
  const present = () => { const a = []; if (cfg.oled) a.push(0x3C); if (cfg.lcd) a.push(0x27); if (cfg.bh) a.push(0x23); if (cfg.mpu || cfg.rtc) a.push(0x68); return a; };
  const lcdIsAddr = a => a === 0x27 || a === 0x3F;
  const lcdNibble = (byte) => {
    const e = (byte >> 2) & 1, rs = byte & 1; lcd.bl = (byte >> 3) & 1;
    if (lcd.prevE === 1 && e === 0) {
      const n = byte >> 4;
      if (!lcd.mode4) { if (rs === 0 && n === 2 && lcd.initN >= 1) lcd.mode4 = true; if (n === 3) lcd.initN++; }
      else { lcd.nib.push(n); if (lcd.nib.length === 2) { lcdByte(((lcd.nib[0] << 4) | lcd.nib[1]), rs); lcd.nib = []; } }
    }
    lcd.prevE = e; dirty.add('lcd');
  };
  const lcdByte = (v, rs) => {
    if (rs) { lcd.ddram[lcd.addr & 127] = v; lcd.addr++; }
    else if (v === 1) { lcd.ddram.fill(32); lcd.addr = 0; }
    else if (v & 0x80) lcd.addr = v & 0x7F;
  };
  let PyProxy;
  const bytesOf = (b) => { const u = PyProxy.toJs(b); return u instanceof Uint8Array ? u : Uint8Array.from(u); };
  const i2cWrite = (addr, b) => {
    const d = bytesOf(b);
    if (addr === 0x3C) {
      if (d[0] === 0x40) { oled.buf = d.slice(1); dirty.add('oled'); }
      else if (d[0] === 0x80 && d.length >= 2) { if (d[1] === 0xAE) oled.on = false; if (d[1] === 0xAF) { oled.on = true; dirty.add('oled'); } }
    } else if (lcdIsAddr(addr)) { for (const x of d) lcdNibble(x); }
  };
  const bcd = n => ((Math.floor(n / 10) << 4) | (n % 10));
  const rawS16 = (v) => { v = Math.round(v); if (v < 0) v += 65536; return [v >> 8, v & 255]; };
  const i2cReadMem = (addr, reg, n) => {
    if (addr === 0x68) {
      if (cfg.mpu) {
        const out = [];
        if (reg === 0x3B) for (let i = 0; i < 3; i++) out.push(...rawS16(inp[CH.AX + i] / 1000 * 16384));
        else if (reg === 0x43) for (let i = 0; i < 3; i++) out.push(...rawS16(inp[CH.GX + i] / 10 * 131));
        while (out.length < n) out.push(0);
        return out.slice(0, n);
      }
      const d = new Date(Date.now() + rtcOffset);
      return [bcd(d.getSeconds()), bcd(d.getMinutes()), bcd(d.getHours()), d.getDay() + 1, bcd(d.getDate()), bcd(d.getMonth() + 1), bcd(d.getFullYear() % 100)].slice(0, n);
    }
    return new Array(n).fill(0);
  };
  const i2cWriteMem = (addr, reg, b) => {
    if (addr === 0x68 && !cfg.mpu && reg === 0) {
      const d = bytesOf(b), dec = x => (x >> 4) * 10 + (x & 15);
      const t = new Date(2000 + dec(d[6]), dec(d[5]) - 1, dec(d[4]), dec(d[2]), dec(d[1]), dec(d[0]));
      rtcOffset = t.getTime() - Date.now();
    }
  };

  // ---- thời gian ----
  const waitReal = (ms) => {
    if (ms <= 0) return;
    if (sleepArr) Atomics.wait(sleepArr, 0, 0, ms);
    else { const e = performance.now() + ms; while (performance.now() < e); }
  };
  const irqWatch = new Set(), irqLast = {};
  const pinRead = (n) => {
    if (inp[n] >= 0) return inp[n];
    if (st.pull[n] === 2) return 1;
    if (st.pull[n] === 1) return 0;
    return st.mode[n] === 1 ? st.out[n] : 0;
  };

  const warned = new Set();
  const warn = (k, pin) => { const key = k + ':' + (pin ?? ''); if (warned.has(key)) return; warned.add(key); post({ t: 'warnbox', k, pin }); };
  const pinWarn = (n, asOutput) => { if (asOutput && n >= 34 && n <= 39) warn('inonly', n); if (n >= 6 && n <= 11) warn('flash', n); };
  /* Hộp thư 1 ô để giao diện gửi dữ liệu giả vào chương trình: inp[200]=loại (0 = trống), inp[201]=độ dài, inp[202..]=mã ký tự */
  const MB = 200;
  let mp, lastOut = -1;
  const out = [];
  const hw = {
    sleep_ms: (ms) => {
      if (inp[81] >= MAXSPD) {
        spd = 1;
        if (inp[80] || (limitMs && nowMs() > limitMs)) { stopped = true; return true; }
        extraMs += ms; waitReal(1); flush(false);
        if (inp[80] || (limitMs && nowMs() > limitMs)) { stopped = true; return true; }
        return false;
      }
      let rem = ms, end = nowMs() + ms;
      if (inp[81] > 0) spd = inp[81] / 100;
      while (rem > 0) {
        const slice = Math.min(rem, 20 * spd);
        waitReal(slice / spd);
        rem = end - nowMs();
        if (inp[81] > 0) spd = inp[81] / 100;
        flush(false);
        if (inp[80] || (limitMs && nowMs() > limitMs)) { stopped = true; return true; }
      }
      flush(false);
      return !!(inp[80] || (limitMs && nowMs() > limitMs));
    },
    sleep_us: (us) => { extraMs += us / 1000; },
    ticks_ms: () => Math.floor(nowMs()) & 0x3FFFFFFF,
    ticks_us: () => Math.floor(nowMs() * 1000) & 0x3FFFFFFF,
    pin_cfg: (n, mode, pull) => { if (n < 0 || n > 39) return; if (mode >= 0) pinWarn(n, mode === 1 || mode === 2); else pinWarn(n, false); const m0 = st.mode[n], p0 = st.pull[n]; if (mode >= 0) st.mode[n] = mode; if (pull >= 0) st.pull[n] = pull; disc('pin', { pin: n }); if (m0 !== st.mode[n] || p0 !== st.pull[n]) post({ t: 'pincfg', pin: n, mode: st.mode[n], pull: st.pull[n] }); },
    pin_write: (n, v) => { if (n < 0 || n > 39) return; if (st.mode[n] === 1) lastOut = n; const prev = st.out[n]; st.out[n] = v ? 1 : 0; if (!seen.has('pin:' + n)) disc('pin', { pin: n }); if (watch.has(n)) onPin(n, st.out[n], prev); flush(false); },
    pin_read: pinRead,
    irq_watch: (n) => { irqWatch.add(n); irqLast[n] = pinRead(n); },
    irq_poll: () => { const ev = []; for (const n of irqWatch) { const v = pinRead(n); if (v !== irqLast[n]) { irqLast[n] = v; ev.push(n, v); } } return ev; },
    adc_reg: (n) => disc('adc', { pin: n }),
    adc_read: (n) => inp[40 + n] | 0,
    pwm_set: (n, f, d) => { st.pwm[n] = [f, d]; pinWarn(n, true); disc('pwm', { pin: n, f }); flush(false); },
    inject_pop: () => {
      const k = Atomics.load(inp, MB); if (!k) return [];
      const n = Math.min(Atomics.load(inp, MB + 1), 300); let s = '';
      for (let i = 0; i < n; i++) s += String.fromCodePoint(Atomics.load(inp, MB + 2 + i));
      Atomics.store(inp, MB, 0); return [k, s];
    },
    warn: (k) => warn(k),
    pwm_off: (n) => { delete st.pwm[n]; },
    i2c_scan: () => present(),
    i2c_write: (a, b) => i2cWrite(a, b),
    i2c_read: (a, n) => {
      if (a === 0x23) { const lux = Math.round(inp[CH.LUX] * 1.2); return [lux >> 8, lux & 255].slice(0, n); }
      return new Array(n).fill(0);
    },
    i2c_write_mem: (a, r, b) => i2cWriteMem(a, r, b),
    i2c_read_mem: (a, r, n) => i2cReadMem(a, r, n),
    np_reg: (pin, n) => { disc('np', { pin, n }); },
    np_write: (pin, flat) => { st.np[pin] = Array.from(PyProxy.toJs(flat)); dirty.add('np'); flush(false); },
    sr04_us: (echo) => { if (!seen.has('sr04:r')) { seen.add('sr04:r'); post({ t: 'reserve', pins: [echo, lastOut] }); } disc('sr04'); const cm = inp[CH.SR04] / 10; return cm > 0 && cm <= 400 ? Math.round(cm * 58.2) : -1; },
    dht_reg: (pin) => disc('dht', { pin }),
    dht_read: () => [Math.round(inp[CH.DHT_T]) / 10, Math.round(inp[CH.DHT_H]) / 10],
    ds_reg: (pin) => disc('ds18', { pin }),
    ds_read: () => inp[CH.DS18] / 10,
    log: (k, m) => post({ t: 'log', k, m })
  };
  mp = await mpMod.loadMicroPython({ stdout: s => post({ t: 'out', s }), stderr: s => post({ t: 'err', s }), heapsize: 4 * 1048576 });
  PyProxy = mp.PyProxy;
  mp.registerJsModule('hw', hw);
  post({ t: 'cfg', cfg });
  // bơm trạng thái ban đầu của thiết bị
  if (cfg.tm) dirty.add('tm'); if (cfg.mx) dirty.add('mx'); if (cfg.lcd) dirty.add('lcd');
  mp.runPython(prelude);
  let result = 'done';
  try { mp.runPython(code); }
  catch (e) {
    if (e && e.type === 'SystemExit') result = stopped ? 'stopped' : 'exit';
    else { result = 'error'; post({ t: 'err', s: String(e.message || e).split('\n').slice(-4).join('\n') }); }
  }
  flush(true);
  post({ t: 'end', result });
}
