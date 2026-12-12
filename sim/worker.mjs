/* Web Worker: chạy mô phỏng để các lệnh sleep của MicroPython không làm đứng giao diện. */
import { runSim } from './core.mjs';
self.onmessage = async (e) => {
  const m = e.data;
  if (m.t !== 'start') return;
  try {
    const prelude = await (await fetch(new URL('./prelude.py', import.meta.url))).text();
    const inp = m.sab ? new Int32Array(m.sab) : Int32Array.from(m.init);
    await runSim({ mpUrl: new URL('../vendor/micropython/micropython.mjs', import.meta.url).href, prelude, code: m.code, inp, post: x => self.postMessage(x), speed: (m.speed || 100) / 100 });
  } catch (err) {
    self.postMessage({ t: 'err', s: String((err && err.message) || err) });
    self.postMessage({ t: 'end', result: 'error' });
  }
};
