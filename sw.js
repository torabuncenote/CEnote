/* Service Worker — CEnote PWA */
var CACHE = 'cenote-v6';
var SHELL = [
  './index.html',
  './manifest.json',
  './icon-192.svg',
  './icon-512.svg'
];
/* 起動に必要な外部の部品（版番号つきのURLなので中身は変わらない）。災害時にネットが無くても
   アプリを開けるよう、入れたときに端末へ保存しておく（2026-10-21 災害モード段2） */
var CDN_SHELL = [
  'https://www.gstatic.com/firebasejs/10.12.0/firebase-app-compat.js',
  'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth-compat.js',
  'https://www.gstatic.com/firebasejs/10.12.0/firebase-database-compat.js',
  'https://www.gstatic.com/firebasejs/10.12.0/firebase-storage-compat.js',
  'https://www.gstatic.com/firebasejs/10.12.0/firebase-messaging-compat.js',
  'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js',
  'https://cdn.jsdelivr.net/npm/@emailjs/browser@4.4.1/dist/email.min.js'
];
/* 外部の部品（ライブラリ・フォント）。保存してあればそれを使い、無ければ取りに行って保存する */
var CDN_RE = /^https:\/\/(www\.gstatic\.com\/firebasejs\/|cdnjs\.cloudflare\.com\/|cdn\.sheetjs\.com\/|cdn\.jsdelivr\.net\/|fonts\.googleapis\.com\/|fonts\.gstatic\.com\/)/;

/* プッシュ通知の受け取り。届いたら必ず通知を出す（iPhone は、届いたのに表示しないと通知の許可を取り消す）。
   Firebase の部品は画面を開いている間は表示せずに画面へ渡すだけなので、ここでは使わず自分で受け取る。
   端末の照合に合わない・期限切れ・中身が読めないときは、件数も種類も出さない定型文にする。
   ロック画面に出るうえ外部（Google）を通るので、届くのは種類の記号と件数、特殊治療の日付と治療名だけ。文はここの表から作り、本文・名前は出さない */
var PUSH_LABEL = {
  board:'掲示板の新しい投稿', reply:'自分の投稿への返信', mention:'自分あてのメンション', memo:'申し送りへの返信',
  task:'新しいタスクの割り当て', taskc:'タスクへのコメント', taskdue:'タスクの期限', taskdone:'依頼したタスクの完了',
  duty:'自分の担当の変更', shift:'自分の勤務の変更', deadline:'勤務希望の締切', shiftreq:'休みの申請の結果',
  treatment:'特殊治療の変更', supreq:'物品の発注・受取', release:'アプリの更新',
  approval:'休みの申請', oc:'OC対応の完了', feedback:'改善要望の新着'
};
/* 'added|2026-12-25||PMX' → 「特殊治療 12/25 PMX を追加」。形が違えば null */
function pushTreat(x) {
  var m=/^(added|changed|deleted)\|\d{4}-(\d\d)-(\d\d)\|([^|,\n]{0,20})\|([^|,\n]{0,20})$/.exec(x);
  if(!m || !(m[1]==='added'?m[5]:m[4]) || (m[1]==='changed'&&!m[5])) return null;
  return '特殊治療 '+Number(m[2])+'/'+Number(m[3])+' '+(m[1]==='added'?m[5]+' を追加':m[1]==='deleted'?m[4]+' を削除':m[4]+' → '+m[5]+' に変更');
}
/* 'board:2,taskc:1' → 1行に1種類。特殊治療は内容が分かれば1件1行で先頭に出す。多いときは3行＋「ほか」 */
function pushText(kinds, count, tx) {
  var rows=[], treat=String(tx||'').split(',').map(pushTreat).filter(Boolean);
  String(kinds||'').split(',').forEach(function(x){
    var m=/^([a-z]+):(\d{1,3})$/.exec(x);
    if(m && Object.prototype.hasOwnProperty.call(PUSH_LABEL,m[1]) && Number(m[2])>0) rows.push([PUSH_LABEL[m[1]],Number(m[2]),m[1]]);
  });
  var i=rows.findIndex(function(r){return r[2]==='treatment';});
  if(i>=0 && treat.length && treat.length<=rows[i][1]){
    var left=rows[i][1]-treat.length;
    rows.splice(i,1);
    if(left) rows.unshift([PUSH_LABEL.treatment,left]);
    rows=treat.map(function(t){return [t,1,'text'];}).concat(rows);
  }
  if(!rows.length) return count>1?'新しいお知らせが'+count+'件あります。':'新しいお知らせがあります。';
  var show=rows.length>4?rows.slice(0,3):rows;
  var rest=rows.slice(show.length).reduce(function(n,r){return n+r[1];},0);
  return show.map(function(r){return r[2]==='text'?r[0]:r[0]+' '+r[1]+'件';}).concat(rest?['ほか '+rest+'件']:[]).join('\n');
}
self.addEventListener('push', function(event) {
  event.waitUntil((async function(){
    var body=pushText();
    try {
      var d=event.data.json().data||{};
      var cache=await caches.open('cenote-push');
      var binding=await cache.match('./push-binding');
      if(binding && await binding.text()===d.device && Number(d.until)>Date.now()) body=pushText(d.kinds,Number(d.count),d.tx);
    } catch(e) {}
    await self.registration.showNotification('CENOTE', {
      body:body,
      icon:new URL('icon-192.svg',self.registration.scope).href
      /* tag は付けない。付けると後の通知が前の通知を置き換え、前の内容が読めなくなる */
    });
    var list=await clients.matchAll({type:'window'});
    for(var c of list) if(c.visibilityState==='visible') c.postMessage('cenote-push:'+body);
  })());
});

self.addEventListener('notificationclick', function(event) {
  event.notification.close();
  event.waitUntil((async function(){
    var list=await clients.matchAll({type:'window'});
    for(var c of list){
      if(c.url.startsWith(self.registration.scope)&&!new URL(c.url).search){
        await c.focus(); c.postMessage('cenote-inbox');return;
      }
    }
    await clients.openWindow(new URL('#push',self.registration.scope).href);
  })());
});

self.addEventListener('install', function(e) {
  e.waitUntil(
    caches.open(CACHE).then(function(c) {
      /* 外部の部品は1つ取れなくても入れ直しを止めない（scriptタグと同じ no-cors で取って保存） */
      var cdn = CDN_SHELL.map(function(u){
        return fetch(u, { mode: 'no-cors' }).then(function(res){ return c.put(u, res); }).catch(function(){});
      });
      return Promise.all([c.addAll(SHELL)].concat(cdn));
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', function(e) {
  e.waitUntil(
    caches.keys().then(function(keys) {
      /* transformers-cache はナレッジの意味検索のモデル（約40MB）。アプリを更新するたびに消すと、全員が取り直すことになるので残す */
      return Promise.all(keys.filter(function(k){ return k !== CACHE && k !== 'cenote-push' && k.indexOf('transformers') !== 0; }).map(function(k){ return caches.delete(k); }));
    })
  );
  self.clients.claim();
});

/* ネットワーク優先・失敗時にキャッシュにフォールバック */
self.addEventListener('fetch', function(e) {
  /* Firebase / CDN リクエストはキャッシュしない（認証トークンが絡むため） */
  var url = e.request.url;
  if (e.request.method === 'GET' && CDN_RE.test(url)) {
    e.respondWith(
      caches.match(e.request).then(function(hit) {
        return hit || fetch(e.request).then(function(res) {
          if (res && (res.ok || res.type === 'opaque')) { var cl = res.clone(); caches.open(CACHE).then(function(c){ c.put(e.request, cl); }); }
          return res;
        });
      })
    );
    return;
  }
  /* ナレッジのモデル（models/）は部品（Transformers.js）が自分で保存する。ここでも保存すると同じ40MBを二重に持つ */
  if (url.indexOf('/models/') !== -1) return;
  if (url.indexOf('firebaseio.com') !== -1 ||
      url.indexOf('firebase') !== -1 ||
      url.indexOf('googleapis.com') !== -1 ||
      url.indexOf('gstatic.com') !== -1) {
    return;
  }
  e.respondWith(
    fetch(e.request).then(function(res) {
      /* 同一オリジンの成功レスポンスはキャッシュを更新 */
      if (res.ok && e.request.url.indexOf(self.location.origin) === 0) {
        var clone = res.clone();
        caches.open(CACHE).then(function(c){ c.put(e.request, clone); });
      }
      return res;
    }).catch(function() {
      /* オフライン：保存してある分を返す。?preview=1 などの付いたURLや、ルート（/CEnote/）を開いたときも
         index.html を返せるよう、検索部分を無視し、画面の読み込みなら index.html にする */
      return caches.match(e.request, { ignoreSearch: true }).then(function(hit) {
        if (hit) return hit;
        if (e.request.mode === 'navigate') return caches.match('./index.html');
        return undefined;
      });
    })
  );
});
