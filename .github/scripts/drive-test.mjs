/* 資料（ドライブ）の中継役（worker/src/drive.js）の試験。node .github/scripts/drive-test.mjs
   偽の Google と架空のトークンだけを使う（どこへも送らない）。 */
import { handle } from '../../worker/src/index.js';
import { kindOf, signTicket, readTicket, driveReset, TICKET_SEC } from '../../worker/src/drive.js';
let n = 0, bad = 0;
const t = (name, ok) => { n++; if (ok) console.log('  ✓ ' + name); else { bad++; console.log('  ✗ ' + name); } };
const b64u = b => Buffer.from(b).toString('base64url');
const gen = () => crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const user = await gen(), sa = await gen();
const jwk = await crypto.subtle.exportKey('jwk', user.publicKey);
const pem = '-----BEGIN PRIVATE KEY-----\n' + Buffer.from(await crypto.subtle.exportKey('pkcs8', sa.privateKey)).toString('base64').replace(/(.{64})/g, '$1\n') + '\n-----END PRIVATE KEY-----\n';
const now = Math.floor(Date.now() / 1000), P = 'torabunce-ce814';
async function idToken(uid, ex) {
  const h = b64u(JSON.stringify({ alg: 'RS256', kid: 'k1' })), p = b64u(JSON.stringify({ aud: P, iss: 'https://securetoken.google.com/' + P, sub: uid, iat: now - 5, exp: now + (ex || 3000) }));
  return h + '.' + p + '.' + b64u(new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', user.privateKey, new TextEncoder().encode(h + '.' + p))));
}
const ROOT = 'rootfolder0001', F = 'application/vnd.google-apps.folder', G = 'application/vnd.google-apps.';
const db = {
  [ROOT]: { name: '資料', mimeType: F, parents: [] },
  folderAAAA01: { name: 'マニュアル', mimeType: F, parents: [ROOT] }, folderBBBB02: { name: '古い', mimeType: F, parents: ['folderAAAA01'] },
  filepdf00001: { name: "手順 (1)'s.pdf", mimeType: 'application/pdf', parents: [ROOT], size: '11', body: '%PDF-架空' },
  filedoc00001: { name: '会議メモ', mimeType: G + 'document', parents: ['folderAAAA01'] },
  filesheet001: { name: '一覧表', mimeType: G + 'spreadsheet', parents: ['folderBBBB02'] },
  filemp400001: { name: '操作.mp4', mimeType: 'video/mp4', parents: ['folderBBBB02'], size: '10', body: '0123456789' },
  filehtml0001: { name: 'x.html', mimeType: 'text/html', parents: [ROOT], size: '9', body: '<script>1' },
  fileform0001: { name: 'アンケート', mimeType: G + 'form', parents: [ROOT] },
  filebigdoc01: { name: '大きい', mimeType: G + 'presentation', parents: [ROOT], big: true },
  filetrash001: { name: '捨てた.pdf', mimeType: 'application/pdf', parents: [ROOT], trashed: true },
  outerfolder1: { name: '外', mimeType: F, parents: [] }, fileoutside1: { name: '外の.pdf', mimeType: 'application/pdf', parents: ['outerfolder1'], body: 'x' }
};
let calls = [], tokenBody = '';
const J = (o, s, h) => new Response(JSON.stringify(o), { status: s || 200, headers: h });
const fake = async (u, o) => {
  u = new URL(u); calls.push(u.pathname + u.search);
  if (u.pathname.includes('jwk/securetoken')) return J({ keys: [{ ...jwk, kid: 'k1' }] });
  if (u.hostname.includes('firebasedatabase')) return J(/access\/ok\d*\./.test(u.pathname) ? true : null);
  if (u.hostname === 'oauth2.googleapis.com') { tokenBody = o.body; return J({ access_token: 'GTOKEN', expires_in: 3600 }); }
  if (o.headers.authorization !== 'Bearer GTOKEN') return J({}, 401);
  const m = /files\/([^/]+)(\/export)?$/.exec(u.pathname);
  if (!m) { const q = u.searchParams.get('q'), ps = [...q.matchAll(/'([^']+)' in parents/g)].map(x => x[1]);
    return J({ files: Object.entries(db).filter(([, f]) => !f.trashed && f.parents.some(p => ps.includes(p))).map(([id, f]) => ({ id, name: f.name, mimeType: f.mimeType, parents: f.parents, size: f.size, modifiedTime: '2026-12-01T00:00:00Z' })) }); }
  const f = db[m[1]]; if (!f) return J({}, 404);
  if (m[2]) return f.big ? J({}, 403) : new Response('変換した中身 ' + u.searchParams.get('mimeType'));
  if (u.searchParams.get('alt') !== 'media') return J({ id: m[1], name: f.name, mimeType: f.mimeType, parents: f.parents, size: f.size, trashed: !!f.trashed });
  const r = o.headers.range && /bytes=(\d+)-(\d*)/.exec(o.headers.range);
  if (r) { const e = r[2] ? +r[2] : f.body.length - 1; return new Response(f.body.slice(+r[1], e + 1), { status: 206, headers: { 'content-range': `bytes ${r[1]}-${e}/${f.body.length}`, 'content-length': String(e + 1 - r[1]) } }); }
  return new Response(f.body, { headers: { 'content-type': f.mimeType } });
};
const env = { DRIVE_SA: JSON.stringify({ client_email: 'reader@example.test', private_key: pem }), DRIVE_FOLDER: ROOT, ALLOWED_ORIGINS: 'https://torabuncenote.github.io' };
const post = (path, body, tok, e) => handle(new Request('https://w.example' + path, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok, origin: 'https://torabuncenote.github.io' }, body: JSON.stringify(body) }), e || env, fake);
const get = (path, h, m) => handle(new Request('https://w.example' + path, { method: m || 'GET', headers: h || {} }), env, fake);
const ok = await idToken('ok1');

console.log('■ 通してよい人だけ');
t('ログインの証明なしは断る', (await post('/drive/list', {}, 'x')).status === 401);
t('期限切れの証明は断る', (await post('/drive/list', {}, await idToken('ok1', -10))).status === 401);
t('未承認の人は断る（一覧・札とも）', (await post('/drive/list', {}, await idToken('no1'))).status === 403 && (await post('/drive/ticket', { id: 'filepdf00001' }, await idToken('no2'))).status === 403);
t('断ったときは Google へ問い合わせない', !calls.some(c => c.includes('drive/v3')));
t('鍵が無いときは準備中', (await post('/drive/list', {}, ok, { ALLOWED_ORIGINS: env.ALLOWED_ORIGINS })).status === 503);
t('ナレッジの入口は今までどおり（鍵なしは準備中）', (await post('/ask', {}, ok)).status === 503);

console.log('■ 一覧');
let r = await post('/drive/list', {}, ok), j = await r.json();
t('中のフォルダまでたどる', r.status === 200 && j.folders.length === 2 && j.files.some(f => f.id === 'filemp400001' && f.p === 'folderBBBB02'));
t('外のもの・ごみ箱は出ない', !JSON.stringify(j).includes('outside') && !JSON.stringify(j).includes('trash'));
t('種類が付く', j.files.find(f => f.id === 'filedoc00001').k === 'pdf' && j.files.find(f => f.id === 'filesheet001').k === 'sheet' && j.files.find(f => f.id === 'fileform0001').k === 'none');
const claim = JSON.parse(Buffer.from(new URLSearchParams(tokenBody).get('assertion').split('.')[1], 'base64url'));
t('Google には読み取り専用の範囲だけを求める', claim.scope === 'https://www.googleapis.com/auth/drive.readonly');

console.log('■ 札と受け渡し');
const tk = async (id, x) => { const r = await post('/drive/ticket', { id, ...x }, ok); return { s: r.status, ...(await r.json()) }; };
let a = await tk('filepdf00001'), f = await get(a.path);
t('PDFはそのまま開ける', a.kind === 'pdf' && f.status === 200 && f.headers.get('content-type') === 'application/pdf' && /^inline/.test(f.headers.get('content-disposition')) && await f.text() === '%PDF-架空');
t('ファイル名の記号は崩れない', f.headers.get('content-disposition').endsWith("''" + '%E6%89%8B%E9%A0%86%20%281%29%27s.pdf'));
t('枠に入れられるのはアプリだけ・残さない', f.headers.get('content-security-policy') === 'frame-ancestors https://torabuncenote.github.io' && /no-store/.test(f.headers.get('cache-control')) && f.headers.get('x-content-type-options') === 'nosniff');
f = await get((await tk('filepdf00001', { save: true })).path); t('保存を選べば保存になる', /^attachment/.test(f.headers.get('content-disposition')));
a = await tk('filedoc00001'); f = await get(a.path); t('ドキュメントはPDFに変換', a.name === '会議メモ.pdf' && (await f.text()).endsWith('application/pdf'));
a = await tk('filesheet001'); f = await get(a.path); t('スプレッドシートはExcelの形に変換', a.name === '一覧表.xlsx' && /spreadsheetml/.test(await f.text()));
a = await tk('filemp400001'); f = await get(a.path, { range: 'bytes=3-5' });
t('動画は途中から受け取れる', f.status === 206 && await f.text() === '345' && f.headers.get('content-range') === 'bytes 3-5/10' && f.headers.get('accept-ranges') === 'bytes');
a = await tk('filehtml0001'); f = await get(a.path); t('HTMLは画面で動かさず保存扱い', /^attachment/.test(f.headers.get('content-disposition')) && f.headers.get('content-type') === 'application/octet-stream');
a = await tk('filebigdoc01'); f = await get(a.path); t('大きすぎる変換は理由を返す', f.status === 413 && f.headers.get('x-drive-error') === 'too_large');
t('フォームなどは開けないと返す', (await tk('fileform0001')).s === 415);

console.log('■ 決めたフォルダの外は返さない');
for (const [nm, id] of [['外のファイル', 'fileoutside1'], ['ごみ箱', 'filetrash001'], ['フォルダ自体', 'folderAAAA01'], ['存在しないもの', 'filenothing1']]) t(nm, (await tk(id)).s === 404);
driveReset(); t('一覧を先に取っていなくても、上へたどって確かめる', (await tk('filemp400001')).s === 200 && (await tk('fileoutside1')).s === 404);
t('IDでない文字列は断る', (await tk('../../x?y=1')).s === 400 && (await tk("a' or 'b")).s === 400);

console.log('■ 札の偽造・期限切れ');
a = await tk('filepdf00001'); const raw = a.path.split('t=')[1], [pl, sg] = raw.split('.');
const o = JSON.parse(Buffer.from(pl, 'base64url'));
t('期限は約10分', TICKET_SEC === 600 && o.e - now >= 598 && o.e - now <= 700);
t('中身を書き換えた札は断る', (await get('/drive/f?t=' + b64u(JSON.stringify({ ...o, f: 'fileoutside1' })) + '.' + sg)).status === 410);
t('期限切れの札は断る', (await get('/drive/f?t=' + await signTicket({ ...o, e: now - 1 }, env))).status === 410);
t('別の鍵で作った札は断る', await readTicket(await signTicket(o, { ...env, DRIVE_SA: env.DRIVE_SA.replace('reader', 'other') }), env) === null);
t('札なし・壊れた札は断る', (await get('/drive/f')).status === 410 && (await get('/drive/f?t=abc.def')).status === 410);
t('書き込みの入口は無い', (await get('/drive/list')).status === 404 && (await handle(new Request('https://w.example/drive/f?t=' + raw, { method: 'DELETE' }), env, fake)).status === 404);
t('種類の見分け', kindOf('application/octet-stream', 'a.DOCX').kind === 'word' && kindOf('application/vnd.ms-powerpoint', 'a.ppt').kind === 'file' && kindOf('image/svg+xml', 'a.svg').kind === 'file');

console.log('■ 計算時間（無料枠は1回10ミリ秒）');
for (let i = 0; i < 1400; i++) db['bulkfile' + String(i).padStart(5, '0')] = { name: '架空の資料ファイルの名前 ' + i + '.pdf', mimeType: 'application/pdf', parents: [i % 2 ? ROOT : 'folderAAAA01'], size: '1000' };
const cpu = async fn => { const T = []; for (let i = 0; i < 12; i++) { const c = process.cpuUsage(); await fn(); const d = process.cpuUsage(c); T.push((d.user + d.system) / 1000); } return T.sort((x, y) => x - y)[6]; };
const cl = await cpu(async () => (await post('/drive/list', {}, ok)).text()), ct = await cpu(() => tk('filepdf00001')), cf = await cpu(async () => (await get(a.path)).arrayBuffer());
console.log(`  一覧（1400件） ${cl.toFixed(1)}ms ／ 札 ${ct.toFixed(1)}ms ／ 受け渡し ${cf.toFixed(1)}ms（偽の Google 側の計算も含む。目安）`);
console.log(bad ? `\n❌ ${bad} 件失敗` : `\n✅ ${n} 件すべて成功`); process.exit(bad ? 1 : 0);
