/* 리뷰 페이백 장부 — 오프라인 서비스워커
 * 화면(index.html)은 '네트워크 먼저': 인터넷이 있으면 새로 올린 파일을 바로 받아
 * 캐시에 갱신하고, 인터넷이 없을 때만 캐시에 있던 화면을 보여 준다.
 * (예전에는 캐시를 먼저 봐서, Netlify 에 새 파일을 올려도 홈 화면 앱이 옛 화면에
 *  갇히는 일이 있었다. 아래 CACHE 이름의 v 숫자도 함께 올린다.)
 * 이 파일(sw.js)은 절대 캐시하지 않는다 — 그래야 앱을 열 때마다 새 버전을 확인한다.
 */
var CACHE = 'review-ledger-pwa-v17';
var ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png'
];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE)
      .then(function (c) { return c.addAll(ASSETS); })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys()
      .then(function (keys) {
        return Promise.all(keys.filter(function (k) { return k !== CACHE; })
          .map(function (k) { return caches.delete(k); }));
      })
      .then(function () { return self.clients.claim(); })
  );
});

/* 화면 요청인지(주소 이동, ./ , ./index.html) */
function isPageRequest(req, url) {
  if (req.mode === 'navigate') return true;
  var path = url.pathname || '';
  return path === '/' || /\/$/.test(path) || /\/index\.html$/.test(path);
}

/* 서비스워커 파일 자체인지 — 이 요청은 캐시에 넣지도, 캐시에서 꺼내지도 않는다 */
function isWorkerFile(url) {
  var path = url.pathname || '';
  if (/\/sw\.js$/.test(path)) return true;
  return path === (self.location.pathname || '');
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;

  var url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (url.origin !== self.location.origin) return;

  /* sw.js 는 브라우저가 직접 받아 가게 둔다(캐시 금지) */
  if (isWorkerFile(url)) return;

  /* 화면 열기: 네트워크 먼저 — 온라인이면 새 화면을 받아 캐시를 갱신하고,
     오프라인(fetch 실패)일 때만 캐시의 index.html 로 연다. */
  if (isPageRequest(req, url)) {
    e.respondWith(
      fetch(req, { cache: 'no-store' }).then(function (res) {
        if (res && res.ok) {
          var copy = res.clone();
          caches.open(CACHE).then(function (c) {
            return c.put('./index.html', copy);
          }).catch(function () {});
          return res;
        }
        /* 서버가 오류를 내면(404 등) 저장해 둔 화면으로 대신 연다 */
        return caches.match('./index.html',{ignoreSearch:true}).then(function (hit) {
          return hit || res;
        });
      }).catch(function () {
        return caches.match('./index.html',{ignoreSearch:true}).then(function (hit) {
          return hit || caches.match('./',{ignoreSearch:true});
        });
      })
    );
    return;
  }

  /* 그 밖의 파일은 캐시 먼저(빠른 실행), 없으면 받아서 캐시에 넣는다 */
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then(function (hit) {
      if (hit) return hit;
      return fetch(req).then(function (res) {
        if (!res || !res.ok) return res;
        var copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put(req, copy); }).catch(function () {});
        return res;
      }).catch(function () {
        return caches.match('./index.html',{ignoreSearch:true});
      });
    })
  );
});
