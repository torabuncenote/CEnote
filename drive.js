/* 資料（ドライブ）の画面。「資料（ドライブ）」を初めて開いたときだけ読み込む（index.html の driveLoad）。
   Google ドライブの決めたフォルダを、中継役（worker/src/drive.js）を通して読むだけ。アプリからの変更・削除はできない。
   一覧も中身も端末に保存しない（共有PCに残さないため。画面を閉じる・ログアウトで消える）。
   見せ方：PDF・Googleドキュメント・スライド＝PDF／Excel・スプレッドシート＝表／Word＝変換して表示／動画・音声・画像・文字＝その場で／
   パワーポイントなど＝保存して開く（PDF版を一緒に置いてもらう）。 */
var DRV_KEEP_MS = 5 * 60000;            /* 一覧を取り直すまでの時間 */
var DRV_DOC_MAX = 25 * 1024 * 1024;     /* 表・Wordをアプリの中で開く大きさの上限 */
var DRV_ROWS = 1000, DRV_COLS = 60;     /* 表で出す行・列の上限 */
var DRV_MAMMOTH = 'https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.13.1/mammoth.browser.min.js';
var DRV_MAMMOTH_SRI = 'sha512-vvC1pcILvCPi0Xp3vSFR6xR1+Dy9X9fLlxDpGb/nZEF0kgWDmIOhD67Q8bUVaIithrQc1Pwm9bBe9ZLMWazrWg==';
var DRV_KIND = {
  pdf:  { i: 'file-type-pdf', c: 'rd', n: 'PDF' },
  sheet:{ i: 'table', c: 'gr', n: '表' },
  word: { i: 'file-text', c: 'ac', n: 'Word' },
  video:{ i: 'movie', c: 'pu', n: '動画' },
  audio:{ i: 'movie', c: 'pu', n: '音声' },
  image:{ i: 'photo', c: 'or', n: '画像' },
  text: { i: 'file-text', c: 'gy', n: '文字' },
  file: { i: 'file', c: 'gy', n: '保存して開く' },
  none: { i: 'file', c: 'gy', n: '開けない形式' }
};
var _drv = null;        /* {root, folders, files, more, ts} */
var _drvAt = null;      /* 開いているフォルダ（null＝いちばん上） */
var _drvQ = '', _drvErr = '', _drvBusy = false, _drvNo = 0;

function drvReset() { _drv = null; _drvAt = null; _drvQ = ''; _drvErr = ''; _drvBusy = false; _drvNo++; drvClose(); var r = document.getElementById('drv-root'); if (r) r.innerHTML = ''; }
function drvPost(path, body) {
  var url = driveUrl(), u = (typeof firebase !== 'undefined' && firebase.auth) ? firebase.auth().currentUser : null;
  if (!url) return Promise.reject({ code: 'not_ready' });
  if (!u) return Promise.reject({ code: 'denied' });
  return u.getIdToken().then(function(tok) {
    var ctl = new AbortController(), t = setTimeout(function() { ctl.abort(); }, 30000);
    return fetch(url + path, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok }, body: JSON.stringify(body), signal: ctl.signal })
      .then(function(r) { return r.json().catch(function() { return {}; }).then(function(j) { if (!r.ok) throw { code: j.error || 'http', status: r.status }; return j; }); })
      .finally(function() { clearTimeout(t); });
  });
}
function drvErrMsg(e) {
  var c = e && e.code;
  if (c === 'not_ready') return '資料の準備がまだできていません。管理者に知らせてください';
  if (c === 'denied') return '見る許可を確認できませんでした。ログインし直してください';
  if (c === 'drive_auth' || c === 'drive_denied') return 'ドライブにつながりませんでした。フォルダの共有が外れていないか、管理者に知らせてください';
  if (c === 'not_found') return 'ファイルが見つかりません。消されたか、移された可能性があります。「更新」を押してください';
  if (c === 'too_large') return '大きすぎて変換できませんでした（変換は10MBまで）。PDFにしてフォルダへ置いてください';
  if (c === 'unsupported') return 'この形式は開けません（フォームなど）';
  if (c === 'expired') return '表示の期限が切れました。もう一度開いてください';
  if (c === 'busy') return '混み合っています。少し待ってから、もう一度お試しください';
  if (!navigator.onLine) return 'ネットにつながっていないため、資料は見られません';
  return '読み込めませんでした。通信を確かめて、もう一度お試しください';
}
/* プレビュー用の見本（架空） */
function drvSample() {
  return { root: 'r', sample: true, ts: Date.now(), folders: [{ id: 'a', n: '機器のマニュアル', p: 'r' }, { id: 'b', n: '勉強会', p: 'r' }, { id: 'c', n: '人工呼吸器', p: 'a' }],
    files: [['1', '災害時の連絡の流れ.pdf', 'pdf', 'r', 420000], ['2', '備品の一覧', 'sheet', 'r', 0], ['3', '点検のやり方.docx', 'word', 'a', 88000], ['4', '回路の組み立て.mp4', 'video', 'c', 52000000], ['5', '勉強会スライド.pptx', 'file', 'b', 3100000], ['6', '勉強会スライド.pdf', 'pdf', 'b', 900000]]
      .map(function(x) { return { id: x[0], n: x[1], k: x[2], p: x[3], s: x[4], m: '2026-12-01T00:00:00Z' }; }) };
}
function drvLoadList(force) {
  if (_drvBusy) return;
  if (_drv && !force && Date.now() - _drv.ts < DRV_KEEP_MS) return;
  if (mstPreview() && !driveUrl()) { _drv = drvSample(); drvRenderList(); return; }
  var no = ++_drvNo; _drvBusy = true; _drvErr = ''; drvRenderList();
  drvPost('/drive/list', {}).then(function(j) {
    if (no !== _drvNo) return;
    j.ts = Date.now(); _drv = j; _drvBusy = false;
    if (_drvAt && !drvFolder(_drvAt)) _drvAt = null; /* 開いていたフォルダが無くなった */
    drvRenderList();
  }, function(e) { if (no !== _drvNo) return; _drvBusy = false; _drvErr = drvErrMsg(e); drvRenderList(); });
}
function drvFolder(id) { return _drv ? _drv.folders.filter(function(f) { return f.id === id; })[0] : null; }
/* いちばん上からの道すじ */
function drvPath(id) {
  var out = [], f = drvFolder(id), n = 0;
  while (f && n++ < 12) { out.unshift(f); f = drvFolder(f.p); }
  return out;
}
/* Mac で付けた名前は濁点が分かれているので、そろえてから比べる */
function drvNorm(s) { return String(s || '').normalize('NFKC').toLowerCase(); }
function drvSize(n) { return !n ? '' : n < 1048576 ? Math.max(1, Math.round(n / 1024)) + 'KB' : (n / 1048576).toFixed(1) + 'MB'; }
function drvRender() {
  var root = document.getElementById('drv-root'); if (!root) return;
  if (!document.getElementById('drv-q')) {
    root.innerHTML = '<div class="drv-note">' + ico('alert-triangle', 13) + ' 患者さんや職員が特定できるものは、このフォルダに置かないでください</div>'
      + '<div class="drv-bar"><input type="search" id="drv-q" placeholder="ファイルの名前でさがす" aria-label="ファイルの名前でさがす">'
      + '<button type="button" class="btn btn-g btn-sm" id="drv-re">' + ico('refresh', 14) + ' 更新</button></div><div id="drv-list"></div>';
    var q = document.getElementById('drv-q'); q.value = _drvQ;
    q.oninput = function() { _drvQ = q.value; drvRenderList(); };
    document.getElementById('drv-re').onclick = function() { drvLoadList(true); };
    document.getElementById('drv-list').onclick = function(e) {
      var b = e.target.closest('[data-fo],[data-fi]'); if (!b) return;
      if (b.dataset.fo !== undefined) { _drvAt = b.dataset.fo || null; _drvQ = ''; q.value = ''; drvRenderList(); return; }
      drvOpen(b.dataset.fi);
    };
  }
  drvLoadList(false); drvRenderList();
}
function drvRenderList() {
  var el = document.getElementById('drv-list'); if (!el) return;
  var re = document.getElementById('drv-re'); if (re) re.disabled = _drvBusy;
  if (!_drv) { el.innerHTML = '<div class="drv-empty">' + (_drvErr ? escH(_drvErr) : '読み込んでいます…') + '</div>'; return; }
  var cmp = function(a, b) { return a.n.localeCompare(b.n, 'ja', { numeric: true }); }, q = drvNorm(_drvQ.trim()), at = _drvAt || _drv.root, h = '';
  if (_drvErr) h += '<div class="drv-empty">' + escH(_drvErr) + '</div>';
  var fos = [], fis;
  if (q) {
    var ws = q.split(/\s+/), hit = function(x) { var n = drvNorm(x.n); return ws.every(function(w) { return n.indexOf(w) !== -1; }); };
    fos = _drv.folders.filter(hit).sort(cmp); fis = _drv.files.filter(hit).sort(cmp);
    h += '<div class="drv-crumb"><span>「' + escH(_drvQ.trim()) + '」' + (fos.length + fis.length) + '件</span></div>';
  } else {
    fos = _drv.folders.filter(function(f) { return f.p === at; }).sort(cmp); fis = _drv.files.filter(function(f) { return f.p === at; }).sort(cmp);
    var path = drvPath(_drvAt);
    if (path.length) h += '<div class="drv-crumb"><button type="button" data-fo="">資料</button>' + path.map(function(f, i) { return '<i>›</i>' + (i === path.length - 1 ? '<span>' + escH(f.n) + '</span>' : '<button type="button" data-fo="' + escH(f.id) + '">' + escH(f.n) + '</button>'); }).join('') + '</div>';
  }
  var where = function(p) { if (!q) return ''; var t = drvPath(p).map(function(f) { return f.n; }).join(' › '); return t ? escH(t) + '　' : ''; };
  h += fos.map(function(f) {
    var n = _drv.files.filter(function(x) { return x.p === f.id; }).length + _drv.folders.filter(function(x) { return x.p === f.id; }).length;
    return '<button type="button" class="drv-row hc-gd" data-fo="' + escH(f.id) + '"><span class="drv-ic">' + homeIcon('folder', 20) + '</span><span class="drv-tx"><b>' + escH(f.n) + '</b><small>' + where(f.p) + n + '件</small></span>' + ico('chevron-right', 16) + '</button>';
  }).join('');
  h += fis.map(function(f) {
    var k = DRV_KIND[f.k] || DRV_KIND.file, d = f.m ? new Date(f.m) : null;
    return '<button type="button" class="drv-row hc-' + k.c + '" data-fi="' + escH(f.id) + '"' + (f.k === 'none' ? ' disabled' : '') + '><span class="drv-ic">' + homeIcon(k.i, 20) + '</span><span class="drv-tx"><b>' + escH(f.n) + '</b><small>' + where(f.p)
      + k.n + (d ? '・' + d.getFullYear() + '/' + (d.getMonth() + 1) + '/' + d.getDate() : '') + (f.s ? '・' + drvSize(f.s) : '') + '</small></span>' + ico('chevron-right', 16) + '</button>';
  }).join('');
  if (!fos.length && !fis.length) h += '<div class="drv-empty">' + (q ? '見つかりませんでした' : 'まだ何も入っていません') + '</div>';
  if (_drv.more) h += '<div class="drv-empty">多すぎるため、一部だけ出しています（1500件まで）</div>';
  el.innerHTML = h;
}

/* ===== 1つ開く ===== */
function drvClose() {
  var ov = document.getElementById('drv-ov'); if (!ov) return;
  document.removeEventListener('keydown', ov._key);
  var v = ov.querySelector('video,audio'); if (v) { v.pause(); v.removeAttribute('src'); }
  ov.remove();
}
function drvOpen(id) {
  var f = _drv && _drv.files.filter(function(x) { return x.id === id; })[0]; if (!f) return;
  drvClose(); usageAct('drive_open');
  var ov = document.createElement('div'); ov.id = 'drv-ov'; ov.className = 'ov';
  ov.innerHTML = '<div class="md" role="dialog" aria-modal="true"><div class="drv-hd"><b>' + escH(f.n) + '</b><button type="button" class="btn btn-g btn-sm" id="drv-x">✕ 閉じる</button></div>'
    + '<div id="drv-v"><div class="drv-empty">開いています…</div></div><div class="drv-ft" id="drv-ft"></div></div>';
  ov._key = function(e) { if (e.key === 'Escape') drvClose(); };
  document.addEventListener('keydown', ov._key);
  document.body.appendChild(ov);
  document.getElementById('drv-x').onclick = drvClose;
  if (_drv.sample) { drvBody('<div class="drv-empty">見本なので、中身は開けません</div>'); return; }
  var here = function() { return ov.isConnected; };
  drvPost('/drive/ticket', { id: id }).then(function(t) { if (here()) return drvShow(f, t, here); })
    .catch(function(e) { if (here()) { drvBody('<div class="drv-empty">' + escH(drvErrMsg(e)) + '</div>'); drvFoot(f, null); } });
}
function drvBody(h) { var v = document.getElementById('drv-v'); if (v) v.innerHTML = h; return v; }
/* 下のボタン。保存は、変換が要らないものだけ（Google の形式は元の形で保存できないため） */
function drvFoot(f, url) {
  var ft = document.getElementById('drv-ft'); if (!ft) return;
  ft.innerHTML = '';
  if (url) { var a = document.createElement('a'); a.className = 'btn btn-g'; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.href = url; a.innerHTML = ico('external-link', 15) + ' 別の画面で開く'; ft.appendChild(a); }
  if (!f.s) return;
  var b = document.createElement('button'); b.type = 'button'; b.className = 'btn btn-g'; b.innerHTML = ico('download', 15) + ' 保存して開く';
  b.onclick = function() {
    b.disabled = true;
    drvPost('/drive/ticket', { id: f.id, save: true }).then(function(t) { b.disabled = false; var a = document.createElement('a'); a.href = driveUrl() + t.path; a.rel = 'noreferrer'; document.body.appendChild(a); a.click(); a.remove(); },
      function(e) { b.disabled = false; toast(drvErrMsg(e), 'warn'); });
  };
  ft.appendChild(b);
}
function drvGet(url) {
  return fetch(url).then(function(r) { if (!r.ok) throw { code: r.headers.get('x-drive-error') || 'http' }; return r.arrayBuffer(); });
}
function drvShow(f, t, here) {
  var url = driveUrl() + t.path, k = t.kind, sp = window.innerWidth <= 768;
  if (k === 'pdf') {
    /* スマホは枠の中のPDFが1ページ目しか出ない・拡大できないことがあるので、別の画面で開く */
    if (sp) { drvBody('<div class="drv-big"><a class="btn btn-p" target="_blank" rel="noopener noreferrer" href="' + escH(url) + '">' + ico('external-link', 16) + ' PDFを開く</a><small>別の画面で開きます。10分たったら開き直してください</small></div>'); drvFoot(f, null); return; }
    drvBody('<iframe class="drv-frame" title="' + escH(t.name) + '" src="' + escH(url) + '" referrerpolicy="no-referrer"></iframe>'); drvFoot(f, url); return;
  }
  if (k === 'video' || k === 'audio') { drvMedia(f, k, url, here); drvFoot(f, null); return; }
  if (k === 'image') { drvBody('<img class="drv-img" alt="' + escH(t.name) + '" src="' + escH(url) + '">'); drvFoot(f, url); return; }
  if (k === 'file') { drvBody('<div class="drv-empty">この形式はアプリの中では開けません。<br>「保存して開く」を押すか、PDFにしたものをフォルダに置いてください。</div>'); drvFoot(f, null); return; }
  drvFoot(f, null);
  if (t.size > DRV_DOC_MAX) { drvBody('<div class="drv-empty">大きいため（' + drvSize(t.size) + '）、アプリの中では開けません。「保存して開く」を押してください。</div>'); return; }
  if (k === 'text') return drvGet(url).then(function(b) { if (here()) { drvBody('<pre class="drv-text"></pre>').firstChild.textContent = drvDecode(b); } });
  if (k === 'sheet') return Promise.all([drvGet(url), jsLoad(XLSX_URL, function() { return !!window.XLSX; })]).then(function(r) { if (here()) drvSheet(r[0]); });
  return Promise.all([drvGet(url), jsLoad(DRV_MAMMOTH, function() { return !!window.mammoth; }, DRV_MAMMOTH_SRI)])
    .then(function(r) { return window.mammoth.convertToHtml({ arrayBuffer: r[0] }); })
    .then(function(r) { if (here()) drvWord(r.value); }, function(e) { if (e && e.code) throw e; if (here()) drvBody('<div class="drv-empty">このWordファイルは読み取れませんでした。PDFにして置くと確実に見られます。</div>'); });
}
/* メモ帳の文字は UTF-8 でなければ Shift_JIS とみなす */
function drvDecode(b) { try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch (e) { return new TextDecoder('shift_jis').decode(b); } }
/* 動画。札の期限（約10分）が切れたら取り直して、同じ所から続ける */
function drvMedia(f, k, url, here) {
  var v = document.createElement(k); v.controls = true; v.preload = 'metadata'; v.setAttribute('playsinline', ''); v.className = 'drv-media';
  var got = Date.now();
  v.onerror = function() {
    if (!here() || !v.getAttribute('src')) return;
    if (Date.now() - got < 60000) { drvBody('<div class="drv-empty">再生できませんでした。動画は MP4（H.264）にすると、どの端末でも見られます。</div>'); return; }
    var at = v.currentTime, play = !v.paused;
    drvPost('/drive/ticket', { id: f.id }).then(function(t) {
      if (!here()) return;
      got = Date.now(); v.src = driveUrl() + t.path;
      v.addEventListener('loadedmetadata', function() { v.currentTime = at; if (play) v.play().catch(function() {}); }, { once: true });
    }, function(e) { if (here()) drvBody('<div class="drv-empty">' + escH(drvErrMsg(e)) + '</div>'); });
  };
  v.src = url;
  var box = drvBody(''); if (box) box.appendChild(v);
}
/* 表。色や枠は出さない。セルの結合と、画面に出ている形の数字・日付は残す */
function drvSheet(buf) {
  var wb = XLSX.read(new Uint8Array(buf), { type: 'array', cellDates: false }), names = wb.SheetNames.filter(function(n, i) { var s = wb.Workbook && wb.Workbook.Sheets && wb.Workbook.Sheets[i]; return !(s && s.Hidden); });
  if (!names.length) names = wb.SheetNames;
  var box = drvBody('<div class="drv-tabs"></div><div class="drv-sheet"></div>'), tabs = box.firstChild, out = box.lastChild;
  var show = function(i) {
    [].forEach.call(tabs.children, function(b, j) { b.classList.toggle('on', i === j); });
    out.innerHTML = drvTableHTML(wb.Sheets[names[i]]); out.scrollTop = out.scrollLeft = 0;
  };
  names.forEach(function(n, i) { var b = document.createElement('button'); b.type = 'button'; b.textContent = n; b.onclick = function() { show(i); }; tabs.appendChild(b); });
  if (names.length < 2) tabs.style.display = 'none';
  show(0);
}
function drvTableHTML(ws) {
  if (!ws || !ws['!ref']) return '<div class="drv-empty">空のシートです</div>';
  var r = XLSX.utils.decode_range(ws['!ref']), cut = false, skip = {}, span = {};
  /* 書式だけが下まで付いた表があるので、文字の入っている所までにする */
  var last = r.s.r - 1, lastC = r.s.c - 1;
  Object.keys(ws).forEach(function(k) { if (k[0] === '!' || !ws[k] || ws[k].v === undefined || ws[k].v === '') return; var a = XLSX.utils.decode_cell(k); if (a.r > last) last = a.r; if (a.c > lastC) lastC = a.c; });
  if (last < r.s.r) return '<div class="drv-empty">空のシートです</div>';
  if (last - r.s.r >= DRV_ROWS) { last = r.s.r + DRV_ROWS - 1; cut = true; }
  if (lastC - r.s.c >= DRV_COLS) { lastC = r.s.c + DRV_COLS - 1; cut = true; }
  (ws['!merges'] || []).forEach(function(m) {
    if (m.s.r > last || m.s.c > lastC) return;
    var er = Math.min(m.e.r, last), ec = Math.min(m.e.c, lastC);
    span[m.s.r + ',' + m.s.c] = (er > m.s.r ? ' rowspan="' + (er - m.s.r + 1) + '"' : '') + (ec > m.s.c ? ' colspan="' + (ec - m.s.c + 1) + '"' : '');
    for (var i = m.s.r; i <= er; i++) for (var j = m.s.c; j <= ec; j++) if (i !== m.s.r || j !== m.s.c) skip[i + ',' + j] = 1;
  });
  var h = '';
  for (var i = r.s.r; i <= last; i++) {
    h += '<tr>';
    for (var j = r.s.c; j <= lastC; j++) {
      var k = i + ',' + j; if (skip[k]) continue;
      var c = ws[XLSX.utils.encode_cell({ r: i, c: j })];
      h += '<td' + (span[k] || '') + (c && c.t === 'n' ? ' class="n"' : '') + '>' + (c ? escH(c.w !== undefined ? c.w : c.v === undefined ? '' : String(c.v)) : '') + '</td>';
    }
    h += '</tr>';
  }
  return (cut ? '<div class="drv-empty">大きい表なので、はじめの' + DRV_ROWS + '行・' + DRV_COLS + '列だけ出しています</div>' : '') + '<table>' + h + '</table>';
}
/* Word。変換した中身は、プログラムが一切動かない枠（sandbox）の中にだけ出す */
function drvWord(html) {
  var fr = document.createElement('iframe'); fr.className = 'drv-frame drv-word'; fr.title = 'Wordの中身';
  fr.setAttribute('sandbox', 'allow-popups allow-popups-to-escape-sandbox');
  fr.srcdoc = '<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\';img-src data:;style-src \'unsafe-inline\'"><base target="_blank"><meta name="viewport" content="width=device-width,initial-scale=1"><style>'
    + 'body{font:' + Math.round(15 * uiZoom()) + 'px/1.8 -apple-system,"Hiragino Sans","Noto Sans JP",sans-serif;color:#1b1b1b;background:#fff;margin:0;padding:18px;overflow-wrap:anywhere}img{max-width:100%;height:auto}table{border-collapse:collapse;max-width:100%}td,th{border:1px solid #bbb;padding:4px 8px;vertical-align:top}h1{font-size:1.4em}h2{font-size:1.2em}h3{font-size:1.05em}td p{margin:0}</style></head><body>' + (html || '（文字が入っていません）') + '</body></html>';
  var box = drvBody('<div class="drv-empty drv-hint">表や図形の並びは、元のファイルと違って見えることがあります</div>'); if (box) box.appendChild(fr);
}
