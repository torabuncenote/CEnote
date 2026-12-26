// 保存と同期の守り（2026-12-26 の全体点検で見つけた不具合の再発防止）。実際の関数を切り出して動かす。実データ・外部接続なし。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const src = fs.readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
const plain = v => JSON.parse(JSON.stringify(v));
const ctx = vm.createContext({ console: { warn(){}, error(){}, log(){} }, setTimeout, Promise, D: { pages: {}, stf: ['あ'] } });
function load(name) {
  const i = src.indexOf('\nfunction ' + name + '('); assert.ok(i >= 0, name);
  const line = src.indexOf('\n', i + 1);
  vm.runInContext(src.slice(i, src[line - 1] === '}' ? line : src.indexOf('\n}', line) + 2), ctx);
}
const wait = ms => new Promise(r => setTimeout(r, ms));

/* 1. 順番待ちの変更を、受信したデータに重ねる */
load('syncOverlayQueued');
const got = ctx.syncOverlayQueued(
  { pages: { a: { memo: 'よそ', checks: { 0: true } }, b: { memo: '消す' } }, phs: ['1'] },
  { 'pages/a/events': ['じぶん'], 'pages/a/checks/1': true, 'pages/b/memo': null, 'pages/c/memo': 'あたらしい日', 'pages/z/memo': null, phs: ['1', '2'] });
assert.deepEqual(plain(got), { pages: { a: { memo: 'よそ', checks: { 0: true, 1: true }, events: ['じぶん'] }, c: { memo: 'あたらしい日' } }, phs: ['1', '2'] });
assert.deepEqual(plain(ctx.syncOverlayQueued({ x: 1 }, null)), { x: 1 });
const q = src.indexOf('syncOverlayQueued(d, _saveQueued)');
assert.ok(q > src.indexOf("fbDB.ref('/data').on('value'") && q < src.indexOf('D.stf   = d.stf   || DEF_STF.slice();\n            D.phs'), '受信した値を D に入れる前に重ねる');

/* 2. 形の壊れた値が混ざっても、ほかの保存は届き、例外は外へ出ない */
const sent = [], logs = [];
Object.assign(ctx, { isAdmin: true, _invalidShown: {}, _deniedKeysShown: {}, writeLog(){}, toast(){}, errCapture: e => logs.push(e.msg), regularDataUpdate: b => b,
  pushWrite(body) {
    Object.keys(body).forEach(p => { if (/[.#$[\]]/.test(p)) throw new Error('invalid key'); });
    sent.push(...Object.keys(body)); return Promise.resolve();
  } });
['trySend', 'sendWithoutInvalid', '_sendDataUpdate'].forEach(load);
await ctx._sendDataUpdate({ 'pages/2026-01-01/memo': 'あ', 'pages/2026-01-01/subChecks/s/I.U': 1 });
assert.deepEqual(sent, ['pages/2026-01-01/memo']);
assert.equal(logs.length, 1);
assert.ok(!/I\.U|2026/.test(logs[0]), '記録に値や日付を残さない');
await ctx._sendDataUpdate({ 'pages/2026-01-01/subChecks/s/I.U': 1 });
assert.equal(logs.length, 1, '同じ場所は1回だけ知らせる');

/* 3. ページ保存の再試行が全体保存と重なっても、書き込み中の印が残らない */
load('_doFbPageWrite');
Object.assign(ctx, { _saveWriting: true, _savePending: true, _savePageWriting: true, _savePageQueue: { a: true }, _savePageCallbacks: {}, saveD: cb => cb(true), D: { pages: { a: {} } } });
ctx._doFbPageWrite('a', 1, []);
assert.equal(ctx._savePageWriting, false);
Object.assign(ctx, { _saveWriting: false, _savePending: false, _savePageWriting: true, _savePageQueue: {}, D: { pages: {} } });
ctx._doFbPageWrite('消えた日', 1, []);
assert.equal(ctx._savePageWriting, false);
await wait(1);

/* 4. 業務名に / などを含むマニュアルも、保存した名前で引ける */
['fbSafeKey', 'manualOf'].forEach(load);
ctx.D = { manual: { 'あ _ い': { text: '本文' }, う: '旧形式' } };
assert.equal(ctx.manualOf('あ / い').text, '本文');
assert.equal(ctx.manualOf('う'), '旧形式');
assert.equal(ctx.manualOf('constructor'), undefined);
for (const f of ['openSP', 'closeSP', 'getSPEntry']) {
  const i = src.indexOf('\nfunction ' + f + '(');
  assert.ok(!/D\.manual\s*\[/.test(src.slice(i, src.indexOf('\n}', i))), 'マニュアルは manualOf で引く: ' + f);
}

/* 5. 空の欄は受信すると無くなる。オンコール欄の入力は、その場で欄を作り直してから書く */
const oc = src.slice(src.indexOf('  /* OC events */'), src.indexOf('  /* 申し送り投稿リストを描画 */'));
assert.ok(oc.length > 500 && !/D\.pages\[ds\]\.ocData\.\w/.test(oc), 'OC欄は live() を通す');

/* 6. 名前・備考をそのまま HTML に埋め込まない */
for (const bad of ["'+D.stf[i]+'", "'+D.stf[j]+'", "'+allS[si]+'", "'+(dat.ocData.note||'')+'", "'+(ef.note||'')+'", "'+(ef.roleFreeText||'')+'", "surNames.join('<br>')"])
  assert.ok(!src.includes(bad), 'escH を通していない: ' + bad);
console.log('保存と同期の守りの試験 OK');
