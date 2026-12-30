/*
 * CEnote 軽量バリデーション
 * - index.html 内のインラインJSの構文チェック（構文エラー＝全停止を防ぐ）
 * - マージ競合マーカーの残留チェック
 * - manifest.json / sw.js の妥当性チェック
 * ビルドも依存パッケージも不要。Node 標準機能のみで動く。
 */
import { readFileSync, existsSync } from 'node:fs';

let failed = 0;
function ok(msg)   { console.log('  ✓ ' + msg); }
function fail(msg) { console.error('  ✗ ' + msg); failed++; }

/* ===== 1. index.html ===== */
const htmlPath = 'index.html';
if (!existsSync(htmlPath)) {
  fail('index.html が見つかりません');
} else {
  const html = readFileSync(htmlPath, 'utf8');

  /* --- 競合マーカー残留チェック --- */
  const markers = html.match(/^(<{7}|={7}|>{7})/gm);
  if (markers) fail('マージ競合マーカーが残っています (' + markers.length + '箇所)');
  else ok('マージ競合マーカーなし');

  /* --- インラインJSの構文チェック --- */
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  if (!scripts.length) {
    fail('インライン <script> が見つかりません');
  } else {
    const main = scripts.sort((a, b) => b.length - a.length)[0];
    try {
      new Function(main); // パースのみ。実行はしない
      ok('インラインJS構文OK (' + main.length + ' 文字)');
    } catch (e) {
      fail('インラインJS構文エラー: ' + e.message);
    }
  }
}

/* ===== 2. manifest.json ===== */
if (existsSync('manifest.json')) {
  try {
    const m = JSON.parse(readFileSync('manifest.json', 'utf8'));
    if (!m.name || !m.icons) fail('manifest.json に name / icons がありません');
    else ok('manifest.json 妥当');
  } catch (e) {
    fail('manifest.json が不正なJSON: ' + e.message);
  }
}

/* ===== 2b. kb.js（ナレッジ。index.html とは別ファイルで、開いたときだけ読み込む） ===== */
if (existsSync('kb.js')) {
  try {
    new Function(readFileSync('kb.js', 'utf8'));
    ok('kb.js 構文OK');
  } catch (e) {
    fail('kb.js 構文エラー: ' + e.message);
  }
}
/* ===== 2b2. docs.js（管理資料とルールの控え）・changelog.js（古い変更履歴）。どちらも開いたときだけ読み込む ===== */
for (const f of ['docs.js', 'changelog.js', 'drive.js']) {
  if (!existsSync(f)) { fail(f + ' が見つかりません（index.html から読み込んでいます）'); continue; }
  try {
    new Function(readFileSync(f, 'utf8'));
    ok(f + ' 構文OK');
  } catch (e) {
    fail(f + ' 構文エラー: ' + e.message);
  }
}
/* ===== 2c. glass.js（見た目「液体ガラス」の描画。選んだ端末と試験ページ tools/glass-test.html だけが読み込む） ===== */
if (existsSync('glass.js')) {
  try {
    new Function(readFileSync('glass.js', 'utf8'));
    ok('glass.js 構文OK');
  } catch (e) {
    fail('glass.js 構文エラー: ' + e.message);
  }
}

/* ===== 3. sw.js ===== */
if (existsSync('sw.js')) {
  try {
    new Function(readFileSync('sw.js', 'utf8'));
    ok('sw.js 構文OK');
  } catch (e) {
    fail('sw.js 構文エラー: ' + e.message);
  }
}

/* ===== セキュリティルールとアプリ内表示の一致 ===== */
if (existsSync(htmlPath) && existsSync('database.rules.json') && existsSync('storage.rules')) {
  const H = readFileSync(htmlPath, 'utf8');
  const dbText = readFileSync('database.rules.json', 'utf8').trim();
  const storageText = readFileSync('storage.rules', 'utf8').trim();
  try {
    const db = JSON.parse(dbText).rules;
    const active = db.data?.['.read'] || '';
    if (!active.includes("root.child('access').child(auth.uid)")) fail('/data の読み取りに利用許可判定がありません');
    else if (db.data?.['.write'] !== "auth != null && root.child('admins').child(auth.uid).val() === true") fail('/data 全体の上書きが管理者限定ではありません');
    else {
      /* バックアップ系は全文一致で照合する（部分一致だと、上の階層に書き込み許可を足すなどの緩め方を見逃す） */
      const ADM = "root.child('admins').child(auth.uid).val() === true", ACC = "root.child('access').child(auth.uid).val() === true";
      const DEV = "(root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true)"; /* デベロッパ：読むのは管理者と同じ、バックアップの作成・上書き・削除は不可 */
      const adm = `auth != null && ${ADM}`, admDev = `auth != null && (${ADM} || ${DEV})`, KEY = "$date.matches(/^\\d{4}-\\d{2}-\\d{2}_\\d{2}$/)";
      const want = {
        backup_meta: { '.read': admDev, $date: { '.write': `auth != null && (${ADM} || (${ACC} && !data.exists() && newData.exists()))`,
          '.validate': `${KEY} && newData.child('uid').val() === auth.uid && newData.child('ts').val() === now && newData.child('admin').val() === (${ADM})` } },
        backups: { '.read': admDev, $date: { '.write': `auth != null && (${ADM} || (${ACC} && !data.exists() && newData.exists() && root.child('backup_meta').child($date).child('uid').val() === auth.uid))`, '.validate': KEY } },
        recent_backup: { '.read': admDev, '.write': adm },
        media: { $id: { '.read': `auth != null && (${ADM} || ${ACC})`,
          '.write': `auth != null && (${ADM} || (${ACC} && ((!data.exists() && newData.exists() && newData.child('by').val() === auth.uid) || (data.exists() && !newData.exists() && data.child('by').val() === auth.uid))))`,
          '.validate': "newData.hasChildren(['d', 'by', 'ts']) && newData.child('d').isString() && newData.child('d').val().length <= 500000 && (newData.child('d').val().beginsWith('data:image/') || newData.child('d').val().beginsWith('data:video/')) && newData.child('ts').val() === now" } },
        recent_backup_staff: { '.read': admDev, $uid: { '.write': `auth != null && auth.uid === $uid && ${ACC}`, '.validate': "newData.hasChild('pages')" } },
      };
      const bad = Object.keys(want).filter(k => JSON.stringify(db[k]) !== JSON.stringify(want[k]));
      if (bad.length) fail('バックアップ系のルールが想定と違います: ' + bad.join(', '));
      else ok('DBルールの利用許可・管理者保護OK（バックアップ系は全文一致）');
    }
  } catch (e) { fail('database.rules.json が不正: ' + e.message); }
  /* 権限表 DATA_WRITE_PERM と /data 直下のルールが両方向で一致しているか。
     片方だけに足すと、最終ルール適用後に一般職員の変更が黙って他の人に届かなくなる */
  try {
    const db = JSON.parse(dbText).rules.data;
    const m = H.match(/var DATA_WRITE_PERM = (\{[\s\S]*?\});/);
    if (!m) fail('DATA_WRITE_PERM が見つかりません');
    else {
      const table = new Function('return ' + m[1])();
      const ADM = "root.child('admins').child(auth.uid).val() === true", ACC = "root.child('access').child(auth.uid).val() === true";
      const DEV = "(root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true)";
      /* 'dev'＝管理者とデベロッパだけ。デベロッパは 'all' 以外のすべての項目も書ける（人と安全の項目は表に載せない＝管理者だけ） */
      const want = p => p === 'all' ? `auth != null && (${ADM} || ${ACC})`
        : p === 'dev' ? `auth != null && (${ADM} || ${DEV})`
        : p === 'edu' ? `auth != null && (${ADM} || ${DEV} || (${ACC} && root.child('userPerms').child(auth.uid).child('perm_edu').val() === true))`
        : `auth != null && (${ADM} || ${DEV} || (${ACC} && (root.child('data').child('lk').child('${p}').val() !== true || root.child('userPerms').child(auth.uid).child('${p}').val() === true)))`;
      const bad = [];
      /* 'rec'＝1件ずつなら職員も追加・変更できる、削除と丸ごとは管理者とデベロッパだけ（親は管理者・デベロッパ、子 $id で newData.exists() を条件に職員を許す） */
      const recOk = n => n?.['.write'] === `auth != null && (${ADM} || ${DEV})`
        && n?.$id?.['.write'] === `auth != null && (${ADM} || ${DEV} || (${ACC} && newData.exists()))`
        && typeof n?.$id?.['.validate'] === 'string';
      /* 'recd'＝'rec' に加えて職員も1件ずつ消せる（子 $id の .write に newData.exists() を付けない）。丸ごとは管理者とデベロッパだけ */
      const recdOk = n => n?.['.write'] === `auth != null && (${ADM} || ${DEV})`
        && n?.$id?.['.write'] === `auth != null && (${ADM} || ${DEV} || ${ACC})`
        && typeof n?.$id?.['.validate'] === 'string';
      for (const [k, p] of Object.entries(table)) if (p === 'rec' ? !recOk(db[k]) : p === 'recd' ? !recdOk(db[k]) : db[k]?.['.write'] !== want(p)) bad.push(k);
      for (const k of Object.keys(db)) if (k[0] !== '.' && !(k in table)) bad.push(k + '（ルールのみ）');
      if (bad.length) fail('DATA_WRITE_PERM と database.rules.json の data が食い違っています: ' + bad.join(', '));
      else ok('書き込み権限表とDBルール一致（' + Object.keys(table).length + '項目）');
    }
  } catch (e) { fail('DATA_WRITE_PERM の照合に失敗: ' + e.message); }
  for (const [name, text] of [['DB', dbText], ['Storage', storageText]]) {
    const m = readFileSync('docs.js', 'utf8').match(new RegExp('var LATEST_' + name.toUpperCase() + '_RULES = ("(?:\\\\.|[^"\\\\])*");'));
    if (!m || JSON.parse(m[1]) !== text) fail(name + 'ルールのアプリ内表示とファイルが一致しません');
    else ok(name + 'ルールのアプリ内表示一致');
  }
}

/* ===== 4. CLAUDE.md の規約チェック =====
 * 構文エラーは new Function() で捕まるが、規約違反は捕まらない。
 * CLAUDE.md に「〜すること」と書いただけの決まりは、破っても誰も気づかないまま本番に出る
 * （実際に「復元キー配列の1本だけ更新漏れ → 12設定が復元されない」事故が起きている）。
 * 機械的に判定できる規約だけをここで落とす。判定は保守的に——誤検知でCIを赤くしない。 */
if (existsSync(htmlPath)) {
  const H = readFileSync(htmlPath, 'utf8');
  const seg = (from, len) => { const i = H.indexOf(from); return i === -1 ? '' : H.slice(i, i + len); };

  /* --- 4-1. D のプロパティは5箇所すべてに登録する --- */
  const dm = H.match(/^var D = \{([\s\S]*?)\};$/m);
  if (!dm) fail('var D = {...} の初期化が見つかりません');
  else {
    /* ネストしたオブジェクトのキー（autoDelCfg の中身など）は対象外 */
    const NESTED = new Set(['enabled','period','interval','lastClean','cats','list','ceEdu','ward','device','hd']);
    const props = [...dm[1].matchAll(/([a-zA-Z_]\w*)\s*:/g)].map(m => m[1]).filter(p => !NESTED.has(p));
    const loadD    = seg('function loadD()', 4000);
    const listener = seg('D.pages = d.pages', 4000);
    const logout   = seg('D.pages={}; D.stf=[]', 1600);
    const arrays   = [...H.matchAll(/\[\s*'pages','stf','phs'[\s\S]*?\]\.forEach/g)].map(m => m[0]);
    let miss = 0;
    props.forEach(p => {
      const where = [];
      if (!new RegExp(`D\\.${p}\\s*=`).test(loadD))    where.push('loadD');
      if (!new RegExp(`D\\.${p}\\s*=`).test(listener)) where.push('/dataリスナー');
      if (!new RegExp(`D\\.${p}\\s*=`).test(logout))   where.push('ログアウトリセット');
      arrays.forEach((a, i) => { if (!a.includes(`'${p}'`)) where.push(`復元配列${i + 1}`); });
      if (where.length) { fail(`D.${p} が未登録: ${where.join(' / ')}`); miss++; }
    });
    if (arrays.length !== 3) fail(`バックアップ復元のキー配列が3本ではありません（${arrays.length}本）`);
    else {
      const n = arrays.map(a => a.replace(/\s+/g, ''));
      if (n[0] !== n[1] || n[1] !== n[2]) fail('復元キー配列3本の中身が食い違っています（importBackup の更新漏れが再発）');
      else if (!miss) ok(`D の5箇所ルールOK（${props.length}プロパティ / 復元配列3本一致）`);
    }
  }

  /* --- 4-2. 権限判定は can() を使う（lk()&&!isAdmin は per-user 付与を無視する） --- */
  const lkDirect = [...H.matchAll(/lk\(['"][a-z_]+['"]\)\s*&&\s*!\s*isAdmin/g)];
  if (lkDirect.length) fail(`lk()&&!isAdmin での権限判定が${lkDirect.length}箇所（can() を使うこと）`);
  else ok('権限判定は can() 経由');

  /* --- 4-3. 到達度の項目キーは eduKey() で作る（禁止文字と同名術式の両方を吸収する） --- */
  const rawKey = [...H.matchAll(/.*(?:catId|cat\.id)\s*\+\s*['"]:['"]\s*\+.*/g)]
    .map(m => m[0]).filter(l => !l.includes('function eduKey') && !l.includes('parts.join'));
  if (rawKey.length) fail(`到達度キーの直接連結が${rawKey.length}件（eduKey() を通すこと）`);
  else ok('到達度キーは eduKey() 経由');

  /* --- 4-4. サブタブは印刷CSSにも登録する（漏れると印刷が白紙になる） --- */
  const subIds  = [...H.matchAll(/id="subpane-(\w+)"/g)].map(m => m[1]);
  const printed = [...H.matchAll(/data-print-sub="(\w+)"/g)].map(m => m[1]);
  const noPrint = subIds.filter(id => !printed.includes(id));
  if (noPrint.length) fail(`印刷CSSに未登録のサブタブ: ${noPrint.join(', ')}`);
  else ok(`サブタブの印刷CSS対応OK（${subIds.length}件）`);

  /* --- 4-6. CLAUDE.md が参照する関数が実在するか ---
     CLAUDE.md は「どれが正本の入口か」を示す索引でもあるので、消した関数の名前が
     残っていると、次に読む人（や別のエージェント）が存在しない関数を呼びに行く。
     実際に updatePendingBadge() が、同じ文書の別の節に「バッジごと削除した」と
     書いてあるのに Key Functions 表だけ残っていた。
     「削除済み」と本文で明記している名前は対象外にするため、除外リストを持つ。 */
  if (existsSync('CLAUDE.md')) {
    const MD = readFileSync('CLAUDE.md', 'utf8');
    /* JSの組み込み・DOM API・「もう無いことの記録」として意図的に残している名前 */
    const IGNORE = new Set([
      'confirm', 'alert', 'prompt', 'set', 'get', 'parseInt', 'push', 'map', 'filter',
      'addEventListener', 'querySelector', 'scrollIntoView', 'scrollTo', 'splice',
      'remove', 'update', 'once', 'listAll', 'getMetadata', /* Firebase SDK / DOM のメソッド */
      /* 以下は「もう無いこと」自体を記録するために本文が名前を挙げているもの。
         消したという事実は残す価値があるので、名前ごと消させない。 */
      'poolHiddenReason',  /* 配置盤の導入で削除済み */
      'updatePendingBadge' /* メディア承認フローの廃止で削除済み。このチェックを入れた発端 */
    ]);
    const names = new Set();
    for (const m of MD.matchAll(/`([a-zA-Z_][a-zA-Z0-9_]*)\(\)`/g)) names.add(m[1]);
    for (const row of MD.matchAll(/^\|\s*`([^`]+)`/gm))
      for (const f of row[1].matchAll(/([A-Za-z_][A-Za-z0-9_]*)\s*\(/g)) names.add(f[1]);
    const HK = H + ['kb.js', 'docs.js', 'drive.js'].map(f => existsSync(f) ? '\n' + readFileSync(f, 'utf8') : '').join(''); /* ナレッジの関数は kb.js、管理資料は docs.js にある */
    const ghosts = [...names].filter(n =>
      !IGNORE.has(n) && !new RegExp('\\bfunction ' + n + '\\s*\\(').test(HK));
    if (ghosts.length) fail(`CLAUDE.md が存在しない関数を参照: ${ghosts.join(', ')}`);
    else ok(`CLAUDE.md の関数参照OK（${names.size}件）`);
  }

  /* --- 4-4b. トップレベルの関数名が重複していない ---
     function 宣言は後に書いた方が黙って勝つ。2026-10-29 に開発パネルの renderDevPanel() を足したとき、
     機器の消し込み欄の renderDevPanel(ds, it, wrapEl) が上書きされ、🩺ボタンが空のまま潰れて
     機器リストが一切出なくなった（例外も出ないので気づけない）。 */
  {
    const seen = new Map(), dups = new Set();
    /* kb.js・docs.js も同じ画面（グローバル）で動くので、index.html と名前がぶつかっても上書きになる */
    for (const src of [H, ...['kb.js', 'docs.js', 'drive.js'].map(f => existsSync(f) ? readFileSync(f, 'utf8') : '')]) for (const m of src.matchAll(/^function ([A-Za-z0-9_$]+)\s*\(/gm)) {
      if (seen.has(m[1])) dups.add(m[1]); else seen.set(m[1], true);
    }
    if (dups.size) fail(`同じ名前のトップレベル関数が複数あります（後の定義が前を上書きします）: ${[...dups].join(', ')}`);
    else ok(`トップレベル関数名の重複なし（${seen.size}件）`);
  }

  /* --- 4-4c. XLSX（SheetJS）は使うときだけ読み込む。FileReader の onload は xlsxThen() で包む --- */
  {
    const lines = H.split('\n');
    const bare = lines.flatMap((l, i) => /XLSX\.read\(/.test(l) && !lines.slice(Math.max(0, i - 5), i + 1).some(x => x.includes('xlsxThen(')) ? [i + 1] : []);
    if (bare.length || /<script src="https:\/\/cdn\.sheetjs/.test(H)) fail(`XLSX を xlsxThen() を通さずに使っています（行 ${bare.join(', ') || 'head'}）`);
    else ok('Excelの読み取りは xlsxThen() 経由');
  }

  /* --- 4-4b. 変更履歴の画像（img:'img/whatsnew/…'）はファイルがあること（無いとお知らせに壊れた画像が出る） --- */
  {
    const cur = seg('var APP_CHANGELOG = [', 400000).split('\n];')[0];
    const old = existsSync('changelog.js') ? readFileSync('changelog.js', 'utf8') : '';
    const cl = cur + old;
    /* 新しい順に並び、2つのファイルで版が重ならない・抜けない（お知らせは番号で新旧を見る） */
    const vers = [...cl.matchAll(/^  \{ ver:'([^']+)'/gm)].map(m => m[1]);
    const nums = vers.map(v => (/^Ver\..*-(\d+)$/.exec(v) || [])[1]).filter(Boolean).map(Number);
    if (new Set(vers).size !== vers.length || nums.some((n, i) => i && n >= nums[i - 1])) fail('変更履歴の版が重なっているか、新しい順に並んでいません');
    const curN = [...cur.matchAll(/^  \{ ver:'/gm)].length;
    if (curN > 30) fail(`index.html の APP_CHANGELOG が${curN}版あります。古い版を changelog.js の先頭へ移してください（起動のたびに全員が読むため）`);
    else ok(`変更履歴の分け方OK（index.html ${curN}版・changelog.js ${vers.length - curN}版）`);
    const imgs = [...cl.matchAll(/img\s*:\s*'([^']*)'/g)].map(m => m[1]);
    const bad = imgs.filter(p => !/^img\/whatsnew\/[\w.-]+\.(jpg|png|webp)$/.test(p) || !existsSync(p));
    if (bad.length) fail(`変更履歴の画像が見つからないか、置き場所が img/whatsnew/ ではありません: ${bad.join(', ')}`);
    else ok(`変更履歴の画像（${imgs.length}件）`);
  }

  /* --- 4-5. マスタタブのセクションはグループ(.mgrp-body)の中に置く（外に置くと画面に出ない） --- */
  const pmStart = H.indexOf('<div id="pane-master"');
  const pmEnd   = H.indexOf('<!-- マスタタブここまで');
  if (pmStart !== -1 && pmEnd > pmStart) {
    const outside = H.slice(pmStart, pmEnd).split('<div class="mgrp"')[0];
    if (/data-perm=/.test(outside)) fail('マスタタブに、どのグループにも入っていないセクションがあります（画面に出ません）');
    else ok('マスタタブのセクションは全てグループ内');
  }
}

/* ===== 安全装置が消されていないか（2026-12-11） =====
   編集する人が増えたので、壊すと「全員の保存が止まる」「本番のデータを壊す」守りを、関数の中身まで見て確かめる。
   ここで落ちたら、その守りを消していないかを見直すこと（CLAUDE.md の Persistence 節・Running Locally 節） */
if (existsSync(htmlPath)) {
  const H = readFileSync(htmlPath, 'utf8');
  const body = name => {
    const i = H.indexOf('\nfunction ' + name + '(');
    if (i < 0) return null;
    let d = 0, st = false;
    for (let k = i; k < H.length; k++) {
      const c = H[k];
      if (c === '{') { d++; st = true; } else if (c === '}') { d--; if (st && d === 0) return H.slice(i, k + 1); }
    }
    return null;
  };
  const GUARDS = [
    ['saveD', ['_fbDataLoaded', '_staleApp'], '初回受信前・古いアプリの保存を止める守り'],
    ['saveDPage', ['_fbDataLoaded', '_staleApp'], '同上（1日分の保存）'],
    ['saveDPaths', ['_fbDataLoaded', '_staleApp'], '同上（一部の保存）'],
    ['_doFbWrite', ['_staleApp', '_appSeq', '_sendDataUpdate'], '古いアプリの書き込み停止・版番号の記録'],
    ['_sendDataUpdate', ['regularDataUpdate'], '一般職員の権限外の項目を送らない'],
    ['checkStaleApp', ['APP_SEQ', '_staleApp'], '新しい版が出たら古い画面の保存を止める'],
    ['localNeedsLiveFlag', ['LOCAL_HOST_RE'], '手元のサーバーでは本番につながない（?live=1 が無ければ）'],
    ['regularDataUpdate', ['dataWritable'], '一般職員が書けない項目を送らない']
  ];
  const bad = [];
  GUARDS.forEach(([fn, need, why]) => {
    const b = body(fn);
    if (!b) { bad.push(fn + ' が見つからない（' + why + '）'); return; }
    need.forEach(w => { if (b.indexOf(w) < 0) bad.push(fn + ' に ' + w + ' が無い（' + why + '）'); });
  });
  if (!/localNeedsLiveFlag\(\)\)\s*showLocalGuard\(\)/.test(H)) bad.push('起動時に localNeedsLiveFlag() → showLocalGuard() を通していない（手元のサーバーが本番につながる）');
  const seqM = /var APP_VERSION = 'Ver\.\d{4}\/\d{2}\/\d{2}-(\d+)';/.exec(H);
  const clM = /var APP_CHANGELOG = \[\s*\{\s*ver:'([^']+)'/.exec(H);
  const verM = /var APP_VERSION = '([^']+)'/.exec(H);
  if (!seqM) bad.push("APP_VERSION が 'Ver.YYYY/MM/DD-番号' の形ではない");
  else if (!clM || !verM || clM[1] !== verM[1]) bad.push('変更履歴の一番上の版（' + (clM ? clM[1] : '無し') + '）が APP_VERSION（' + (verM ? verM[1] : '無し') + '）と違う');
  if (bad.length) bad.forEach(m => fail('安全装置：' + m));
  else ok('安全装置（保存の守り・古い版の停止・手元の本番接続防止・版番号と変更履歴）');
}

/* ===== 結果 ===== */
if (failed) {
  console.error('\n❌ ' + failed + ' 件の問題が見つかりました');
  process.exit(1);
} else {
  console.log('\n✅ すべてのチェックを通過しました');
}
