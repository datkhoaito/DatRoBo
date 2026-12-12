/* DAT ROBO service worker.
   - Mỗi lần phát hành: đổi VERSION để máy người dùng nhận bản mới (và hiện thông báo "Tải lại").
   - Tài nguyên AI (MediaPipe, model) nằm trong AI_CACHE, trùng AI_RESOURCE_CACHE trong index.html,
     nên tab "AI Resource" phản ánh đúng dữ liệu dùng offline.
   - API thời tiết, Firebase, MQTT... KHÔNG bị cache (luôn đi thẳng ra mạng). */
const VERSION = 'v8';
const CACHE = 'dat-robo-pwa-' + VERSION;
const AI_CACHE = 'datrobo-ai-assets-v1';

const APP_FILES = ["./css/style.css", "./js/i18n.js", "./js/blockly-msg-en.js", "./js/core.js", "./js/blocks.js", "./js/workspace.js", "./js/dialogs.js", "./js/projects.js", "./js/library.js", "./js/codegen.js", "./js/program.js", "./js/examples.js", "./js/tutorials.js", "./js/menu.js", "./js/device.js", "./js/repl-flash.js", "./js/panel.js", "./js/project-file.js", "./js/editor.js", "./js/iot.js", "./js/ui-utils.js", "./js/ai-blocks.js", "./js/ai-core.js", "./js/ai-vision.js", "./js/ai-voice.js", "./js/ai-assets.js", "./js/ai-ui.js", "./js/pwa.js", "./js/sim3d.js", "./js/sim.js", "./sim/core.mjs", "./sim/worker.mjs", "./sim/prelude.py"];
const SHELL_REQUIRED = ['./index.html', './manifest.webmanifest', ...APP_FILES];
const SHELL_OPTIONAL = ['./icon-192.png', './icon-512.png', './icon-maskable-512.png'];
// Thư viện đóng gói sẵn trong ./vendor (Blockly, MQTT, esptool-js). Danh sách tệp nằm trong vendor/files.json
// (do workflow "Tải thư viện offline" sinh ra). Thiếu vendor/ thì app vẫn chạy bằng CDN khi có mạng.
const VENDOR_LIST = './vendor/files.json';
const CDN_HOSTS = ['cdn.jsdelivr.net'];
const isAiAsset = u => u.host === 'storage.googleapis.com' ||
  (u.host === 'cdn.jsdelivr.net' && u.pathname.startsWith('/npm/@mediapipe/tasks-vision@'));

self.addEventListener('install', event => {
  // Không skipWaiting: bản mới chờ người dùng bấm "Tải lại" để không ngắt kết nối BLE/USB giữa chừng.
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(SHELL_REQUIRED.map(u => new Request(u, { cache: 'reload' })));
    // vendor/ là tuỳ chọn: thiếu (chưa chạy workflow) thì app vẫn cài, dùng CDN khi có mạng và tự cache CDN lúc chạy.
    try {
      const list = await (await fetch(VENDOR_LIST, { cache: 'reload' })).json();
      await cache.addAll(list.map(u => new Request(u, { cache: 'reload' })));
    } catch (e) { /* offline hoàn toàn cần vendor/ đầy đủ */ }
    // Thư viện (lib/) và ví dụ (examples/): đọc index.json rồi cache từng mục để dùng offline. Lỗi một mục không làm hỏng lần cài.
    await Promise.allSettled(['lib', 'examples'].map(async kind => {
      const base = './' + kind + '/';
      await cache.add(new Request(base + 'index.json', { cache: 'reload' }));
      const idx = await (await cache.match(base + 'index.json')).json();
      await Promise.allSettled((idx.items || []).map(async id => {
        const dir = base + id + '/';
        await cache.add(new Request(dir + 'info.json', { cache: 'reload' }));
        const info = await (await cache.match(dir + 'info.json')).json();
        const files = [info.lib, info.project, info.preview].filter(Boolean);
        await Promise.allSettled(files.map(f => cache.add(new Request(dir + f, { cache: 'reload' }))));
      }));
    }));
    // Icon: lỗi từng tệp không làm hỏng cả lần cài.
    await Promise.allSettled(SHELL_OPTIONAL.map(u => cache.add(u)));
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const old = (await caches.keys()).filter(k => k.startsWith('dat-robo-pwa-') && k !== CACHE);
    // Chuyển tài nguyên AI từ cache cũ sang AI_CACHE trước khi xoá, để không phải tải lại model.
    try {
      const ai = await caches.open(AI_CACHE);
      for (const k of old) {
        const oc = await caches.open(k);
        for (const rq of await oc.keys()) {
          if (!isAiAsset(new URL(rq.url)) || await ai.match(rq.url)) continue;
          const r = await oc.match(rq);
          if (r && r.ok) await ai.put(rq.url, r.clone());
        }
      }
    } catch (e) { /* bỏ qua: tối đa là phải tải lại model */ }
    await Promise.all(old.map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

async function notifyUpdate() {
  for (const c of await self.clients.matchAll({ type: 'window' })) c.postMessage({ type: 'APP_UPDATED' });
}

// Cache-first cho tài nguyên AI (lưu vào AI_CACHE; chỉ lưu phản hồi 200 đầy đủ).
async function aiAsset(req) {
  const cache = await caches.open(AI_CACHE);
  const hit = await cache.match(req.url, { ignoreVary: true });
  if (hit) return hit;
  try {
    const res = await fetch(req);
    if (res.ok && res.status === 200 && res.type !== 'opaque') cache.put(req.url, res.clone()).catch(() => {});
    return res;
  } catch (e) { return Response.error(); }
}

// Cache-first cho thư viện CDN tĩnh (URL đã ghim phiên bản).
async function cdnAsset(req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req, { ignoreVary: true });
  if (hit) return hit;
  try {
    const res = await fetch(req);
    if (res.ok) cache.put(req, res.clone()).catch(() => {});
    return res;
  } catch (e) { return Response.error(); }
}

// Tệp của app: trả bản cache ngay, làm mới nền; nếu index.html đổi nội dung thì báo cho trang.
async function appAsset(event, req, url) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req, { ignoreSearch: req.mode === 'navigate' });
  const isDoc = req.mode === 'navigate' || url.pathname.endsWith('/index.html');
  const before = hit && isDoc ? hit.clone() : null; // clone trước khi trả hit cho trình duyệt
  const refresh = fetch(req, { cache: 'no-cache' }).then(async res => {
    if (!res || !res.ok) return res;
    let changed = false;
    if (before) changed = (await before.text()) !== (await res.clone().text());
    await cache.put(req, res.clone());
    if (changed) await notifyUpdate();
    return res;
  }).catch(() => null);
  if (hit) { event.waitUntil(refresh); return hit; }
  const res = await refresh;
  return res || (req.mode === 'navigate' && await cache.match('./index.html')) || Response.error();
}

// Bật cô lập nguồn gốc (COOP/COEP) để trang dùng được SharedArrayBuffer: mô phỏng cảm biến trực tiếp.
function isolate(res) {
  if (!res || res.type === 'opaque' || res.status === 0 || res.status === 101 || res.status === 204 || res.status === 304) return res;
  const h = new Headers(res.headers);
  h.set('Cross-Origin-Opener-Policy', 'same-origin');
  h.set('Cross-Origin-Embedder-Policy', 'credentialless');
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET' || req.headers.has('range')) return;
  const url = new URL(req.url);
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return;
  const same = url.origin === self.location.origin;
  if (!same && !CDN_HOSTS.includes(url.host) && url.host !== 'storage.googleapis.com') return; // API: đi thẳng ra mạng
  if (isAiAsset(url)) event.respondWith(aiAsset(req));
  else if (same) event.respondWith(appAsset(event, req, url).then(isolate));
  else event.respondWith(cdnAsset(req));
});
