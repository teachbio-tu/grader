/* เก็บตัวแอปไว้ในเครื่อง เปิดได้แม้ไม่มีเน็ต (ไม่เกี่ยวกับข้อมูลนักเรียน ซึ่งอยู่ใน IndexedDB)
   แก้โค้ดแอปเมื่อไร ให้เปลี่ยน V เพื่อให้ iPad โหลดรุ่นใหม่ */
const V = 'bio-1.1.0';
const APP = ['./', 'index.html', 'app.js', 'app.css', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(V).then(c => c.addAll(APP)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (u.origin === location.origin) {
    // ตัวแอป: ใช้ของในเครื่องก่อน ถ้ามีเน็ตค่อยอัปเดตไว้รอบหน้า
    e.respondWith(caches.open(V).then(async c => {
      const hit = await c.match(e.request, { ignoreSearch: true });
      const net = fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; }).catch(() => hit);
      return hit || net;
    }));
  } else if (/fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)) {
    // ฟอนต์: เก็บไว้หลังโหลดครั้งแรก
    e.respondWith(caches.open(V + '-font').then(async c => {
      const hit = await c.match(e.request);
      return hit || fetch(e.request).then(r => { c.put(e.request, r.clone()); return r; }).catch(() => new Response('', { status: 504 }));
    }));
  }
});
