/* 資料（ドライブ）の中継。読むだけ。変更・削除の入口は作らない。
   入口：POST /drive/list（フォルダの中身の一覧）・POST /drive/ticket（ファイル1つの閲覧札）・GET /drive/f?t=札（中身の受け渡し）
   一覧と札はログインの証明が要る（index.js が確かめてから呼ぶ）。/drive/f は PDF・動画の表示枠から直接開くため証明を付けられないので、
   約10分だけ有効な署名付きの札で通す。札には「どのファイルを・どの形で」が書いてあり、書き換えると署名が合わない。
   決めたフォルダ（DRIVE_FOLDER）の中だけを返す。札を出すときに、親フォルダをたどって必ず確かめる。
   中身は受け取りながらそのまま流す（ためない・読まない）ので、大きい動画でも計算時間を使わない。
   鍵：DRIVE_SA（サービスアカウントのJSON）・DRIVE_FOLDER（フォルダのID）。どちらも wrangler secret に入れる。 */
const API = 'https://www.googleapis.com/drive/v3/files';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const FOLDER = 'application/vnd.google-apps.folder';
const G = 'application/vnd.google-apps.';
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
export const TICKET_SEC = 600;
const ID_RE = /^[A-Za-z0-9_-]{10,120}$/;

/* 画面の中でそのまま開いてよい形。ここに無いものは必ず「保存」扱いで返す（HTML・SVG などを中継役の住所で動かさない） */
const INLINE = /^(application\/pdf|image\/(png|jpeg|gif|webp)|video\/(mp4|webm|quicktime)|audio\/(mpeg|mp4|wav|x-wav))$/;

/* ファイルの種類 → アプリでの見せ方と、受け取る形 */
export function kindOf(mime, name) {
  const ext = (/\.([a-z0-9]{1,5})$/i.exec(name || '') || [])[1] || '', e = ext.toLowerCase();
  if (mime === G + 'document' || mime === G + 'presentation' || mime === G + 'drawing') return { kind: 'pdf', out: 'application/pdf', exp: true };
  if (mime === G + 'spreadsheet') return { kind: 'sheet', out: XLSX, exp: true };
  if (mime.indexOf(G) === 0) return { kind: 'none' };          /* フォーム・サイトなど。中身を受け取れない */
  if (mime === 'application/pdf') return { kind: 'pdf', out: mime };
  if (mime === XLSX || mime === 'application/vnd.ms-excel' || e === 'xlsx' || e === 'xls' || e === 'xlsm') return { kind: 'sheet', out: /^application\//.test(mime) ? mime : XLSX };
  if (mime === DOCX || e === 'docx') return { kind: 'word', out: DOCX };
  if (/^video\/(mp4|webm|quicktime)$/.test(mime)) return { kind: 'video', out: mime };
  if (/^audio\/(mpeg|mp4|wav|x-wav)$/.test(mime)) return { kind: 'audio', out: mime };
  if (/^image\/(png|jpeg|gif|webp)$/.test(mime)) return { kind: 'image', out: mime };
  if (mime === 'text/plain') return { kind: 'text', out: 'text/plain; charset=utf-8' };
  return { kind: 'file', out: 'application/octet-stream' };    /* パワーポイント・古いWordなど。保存して開く */
}

const enc = new TextEncoder();
function b64url(bytes) {
  let s = ''; for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function unb64(s) {
  s = s.replace(/-/g, '+').replace(/_/g, '/').replace(/\s+/g, '');
  const bin = atob(s), out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function fail(code, status) { const e = new Error(code); e.code = code; e.status = status; return e; }

/* 鍵の読み取り。形が違えば「準備中」 */
let saCache = { raw: null, val: null };
function account(env) {
  if (!env.DRIVE_SA || !ID_RE.test(String(env.DRIVE_FOLDER || '').trim())) throw fail('not_ready', 503);
  if (saCache.raw !== env.DRIVE_SA) {
    let j; try { j = JSON.parse(env.DRIVE_SA); } catch (e) { throw fail('not_ready', 503); }
    if (!j || !j.client_email || !/BEGIN PRIVATE KEY/.test(j.private_key || '')) throw fail('not_ready', 503);
    saCache = { raw: env.DRIVE_SA, val: { email: j.client_email, der: unb64(j.private_key.replace(/-----[^-]+-----/g, '')) } };
  }
  return saCache.val;
}
/* Google の通行証（約1時間有効）。読み取り専用の範囲だけを求める */
let tok = { for: null, val: null, exp: 0 };
async function googleToken(env, fetcher) {
  const sa = account(env);
  if (tok.for === sa.email && tok.exp > Date.now()) return tok.val;
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(enc.encode(JSON.stringify({ alg: 'RS256', typ: 'JWT' })));
  const pay = b64url(enc.encode(JSON.stringify({ iss: sa.email, scope: 'https://www.googleapis.com/auth/drive.readonly', aud: TOKEN_URL, iat: now, exp: now + 3600 })));
  const key = await crypto.subtle.importKey('pkcs8', sa.der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, enc.encode(head + '.' + pay)));
  const r = await fetcher(TOKEN_URL, {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=' + encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer') + '&assertion=' + head + '.' + pay + '.' + b64url(sig)
  });
  if (!r.ok) throw fail('drive_auth', 502);
  const j = await r.json();
  if (!j.access_token) throw fail('drive_auth', 502);
  tok = { for: sa.email, val: j.access_token, exp: Date.now() + (Math.min(+j.expires_in || 3600, 3600) - 300) * 1000 };
  return tok.val;
}
async function gget(url, env, fetcher, headers) {
  const t = await googleToken(env, fetcher);
  return fetcher(url, { headers: Object.assign({ authorization: 'Bearer ' + t }, headers || {}) });
}
async function gjson(url, env, fetcher) {
  const r = await gget(url, env, fetcher);
  if (r.status === 404) throw fail('not_found', 404);
  if (r.status === 429 || r.status === 403) throw fail(r.status === 429 ? 'busy' : 'drive_denied', r.status === 429 ? 503 : 502);
  if (!r.ok) throw fail('drive', 502);
  return r.json();
}

/* 決めたフォルダから下へ1段ずつたどる（'親' in parents）。
   親を指定しない一覧は「直接共有されたもの」だけで、中のフォルダのファイルが漏れることがあるので使わない。
   たどるので、フォルダの外のものは最初から混ざらない。1回の問い合わせに親を30個までまとめる */
const DEPTH = 8, MAX_ITEMS = 1500, MAX_CALLS = 30, BATCH = 30;
let inside = { root: null, map: new Map() };   /* 決めたフォルダの中だと分かっているフォルダ：id → 期限 */
function insideMap(root) { if (inside.root !== root) inside = { root, map: new Map() }; return inside.map; }
/* 一覧：{root, folders:[{id,n,p}], files:[{id,n,k,p,m,s}], more?}。多すぎるときは途中で止めて more を付ける */
async function list(env, fetcher) {
  account(env);
  const root = String(env.DRIVE_FOLDER).trim(), map = insideMap(root), until = Date.now() + 60000;
  const out = { root, folders: [], files: [] }, seen = new Set([root]);
  let level = [root], calls = 0, n = 0;
  for (let d = 0; d < DEPTH && level.length; d++) {
    const jobs = [];
    for (let i = 0; i < level.length; i += BATCH) jobs.push(level.slice(i, i + BATCH));
    const next = [];
    await Promise.all(jobs.map(async ids => {
      const known = new Set(ids);
      const q = encodeURIComponent('(' + ids.map(x => `'${x}' in parents`).join(' or ') + `) and mimeType!='${G}shortcut' and trashed=false`);
      let page = '';
      do {
        if (calls >= MAX_CALLS || n >= MAX_ITEMS) { out.more = true; return; }
        calls++;
        const j = await gjson(`${API}?q=${q}&pageSize=1000&fields=nextPageToken,files(id,name,mimeType,parents,modifiedTime,size)&supportsAllDrives=true&includeItemsFromAllDrives=true${page ? '&pageToken=' + encodeURIComponent(page) : ''}`, env, fetcher);
        for (const f of j.files || []) {
          const p = (f.parents || []).find(x => known.has(x));
          if (!p || seen.has(f.id) || !ID_RE.test(f.id)) continue;
          if (n >= MAX_ITEMS) { out.more = true; return; }
          seen.add(f.id); n++;
          if (f.mimeType === FOLDER) { out.folders.push({ id: f.id, n: f.name, p }); next.push(f.id); map.set(f.id, until); }
          else out.files.push({ id: f.id, n: f.name, k: kindOf(f.mimeType, f.name).kind, p, m: f.modifiedTime, s: +f.size || 0 });
        }
        page = j.nextPageToken || '';
      } while (page);
    }));
    level = next;
  }
  if (level.length) out.more = true;
  return out;
}
/* その親フォルダが、決めたフォルダの中か。上へたどって確かめる */
async function isInside(id, env, fetcher) {
  const root = String(env.DRIVE_FOLDER).trim(), map = insideMap(root), path = [];
  for (let d = 0; d <= DEPTH && id; d++) {
    if (id === root || map.get(id) > Date.now()) { path.forEach(x => map.set(x, Date.now() + 60000)); return true; }
    if (!ID_RE.test(id)) return false;
    path.push(id);
    let f; try { f = await gjson(`${API}/${id}?fields=id,parents,trashed&supportsAllDrives=true`, env, fetcher); } catch (e) { if (e.code === 'not_found') return false; throw e; }
    if (f.trashed) return false;
    id = (f.parents || [])[0];
  }
  return false;
}

/* 札：中身.署名。署名の鍵は DRIVE_SA から作る（別の合言葉を登録しなくて済むように）。鍵を作り直せば古い札は全部使えなくなる */
let macCache = { raw: null, key: null };
async function macKey(env) {
  account(env);
  if (macCache.raw !== env.DRIVE_SA) {
    const d = await crypto.subtle.digest('SHA-256', enc.encode('cenote-drive-ticket\n' + env.DRIVE_SA));
    macCache = { raw: env.DRIVE_SA, key: await crypto.subtle.importKey('raw', d, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']) };
  }
  return macCache.key;
}
export async function signTicket(o, env) {
  const p = b64url(enc.encode(JSON.stringify(o)));
  return p + '.' + b64url(new Uint8Array(await crypto.subtle.sign('HMAC', await macKey(env), enc.encode(p))));
}
export async function readTicket(s, env) {
  const m = /^([A-Za-z0-9_-]{10,3000})\.([A-Za-z0-9_-]{43})$/.exec(String(s || ''));
  if (!m) return null;
  if (!await crypto.subtle.verify('HMAC', await macKey(env), unb64(m[2]), enc.encode(m[1]))) return null;
  let o; try { o = JSON.parse(new TextDecoder().decode(unb64(m[1]))); } catch (e) { return null; }
  return o && o.e > Date.now() / 1000 ? o : null;
}
async function ticket(body, env, fetcher) {
  if (!ID_RE.test(body.id || '')) throw fail('bad_body', 400);
  account(env);
  const f = await gjson(`${API}/${body.id}?fields=id,name,mimeType,parents,size,trashed&supportsAllDrives=true`, env, fetcher);
  /* フォルダの外・ごみ箱は「無い」と同じ返事にする */
  if (f.trashed || f.mimeType === FOLDER || !await isInside((f.parents || [])[0], env, fetcher)) throw fail('not_found', 404);
  const k = kindOf(f.mimeType, f.name);
  if (k.kind === 'none') throw fail('unsupported', 415);
  const save = body.save === true && !k.exp;
  const name = String(f.name || 'file').slice(0, 150) + (k.exp ? (k.kind === 'sheet' ? '.xlsx' : '.pdf') : '');
  const tk = await signTicket({ f: f.id, x: k.exp ? k.out : 0, o: k.out, n: name, d: save ? 1 : 0, e: Math.floor(Date.now() / 1000) + TICKET_SEC }, env);
  return { path: '/drive/f?t=' + tk, kind: k.kind, name, size: +f.size || 0, sec: TICKET_SEC };
}
/* 中身の受け渡し。動画は途中から（Range）も受け取れる */
async function deliver(req, env, fetcher, cors) {
  const t = await readTicket(new URL(req.url).searchParams.get('t'), env);
  if (!t) throw fail('expired', 410);
  const range = req.headers.get('range');
  const url = t.x ? `${API}/${t.f}/export?mimeType=${encodeURIComponent(t.x)}` : `${API}/${t.f}?alt=media&supportsAllDrives=true`;
  const r = await gget(url, env, fetcher, !t.x && range && /^bytes=\d*-\d*$/.test(range) ? { range } : null);
  if (r.status === 416) return new Response(null, { status: 416, headers: Object.assign({ 'content-range': r.headers.get('content-range') || 'bytes */*' }, cors) });
  if (r.status === 404) throw fail('not_found', 404);
  if (!r.ok) throw fail(t.x && r.status === 403 ? 'too_large' : 'drive', t.x && r.status === 403 ? 413 : 502); /* 変換は10MBまで */
  const h = new Headers(cors);
  const inline = !t.d && INLINE.test(t.o);
  h.set('content-type', t.o);
  h.set('content-disposition', (inline ? 'inline' : 'attachment') + "; filename*=UTF-8''" + encodeURIComponent(t.n).replace(/['()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase()));
  h.set('x-content-type-options', 'nosniff');
  h.set('referrer-policy', 'no-referrer');
  h.set('cache-control', 'private, no-store');
  h.set('content-security-policy', "frame-ancestors " + String(env.ALLOWED_ORIGINS || 'https://torabuncenote.github.io').split(',').map(s => s.trim()).join(' '));
  /* 圧縮されて届いたときの長さは中身と合わないので付けない */
  if (!r.headers.get('content-encoding')) for (const k of ['content-length', 'content-range']) { const v = r.headers.get(k); if (v) h.set(k, v); }
  if (!t.x) h.set('accept-ranges', 'bytes');
  return new Response(req.method === 'HEAD' ? null : r.body, { status: r.status, headers: h });
}

/* GET /drive/f（札だけで通る） */
export async function driveFile(req, env, fetcher, cors) {
  try { return await deliver(req, env, fetcher, cors); }
  catch (e) {
    const msg = { expired: '表示の期限が切れました。アプリに戻って、もう一度開いてください。', too_large: '大きすぎて変換できませんでした。PDFにしてフォルダへ置いてください。', not_found: 'ファイルが見つかりませんでした。' }[e.code] || 'ファイルを開けませんでした。時間をおいて、もう一度お試しください。';
    return new Response(msg, { status: e.status || 502, headers: Object.assign({ 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-drive-error': e.code || 'drive' }, cors) });
  }
}
/* POST /drive/list・/drive/ticket（ログインの証明を確かめた後に呼ぶ） */
export async function driveApi(path, body, env, fetcher) {
  if (!body || typeof body !== 'object') throw fail('bad_body', 400);
  return path === '/drive/list' ? list(env, fetcher) : ticket(body, env, fetcher);
}
/* 試験用：覚えているものを消す */
export function driveReset() { saCache = { raw: null, val: null }; tok = { for: null, val: null, exp: 0 }; inside = { root: null, map: new Map() }; macCache = { raw: null, key: null }; }
