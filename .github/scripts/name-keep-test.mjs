// 「No.5」などの名前を入力したまま残し、キーにするときだけ変換する試験。実際の関数を切り出して動かす。名前はすべて架空。
// 実行: node .github/scripts/name-keep-test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const src = fs.readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
const plain = v => JSON.parse(JSON.stringify(v));
const toasts = [];
const ctx = vm.createContext({ D: {}, WDL: ['日', '月', '火', '水', '木', '金', '土'], toast: m => toasts.push(m) });
function load(name) {
  const i = src.indexOf('\nfunction ' + name + '('); assert.ok(i >= 0, name + ' が index.html に見つかりません');
  const line = src.indexOf('\n', i + 1), one = /\}\s*(\/\*.*)?$/.test(src.slice(i + 1, line));
  vm.runInContext(src.slice(i, one ? line : src.indexOf('\n}', line) + 2), ctx);
}
['normArr', 'fbSafeKey', 'fbSafeName', 'sameKeyName', 'wdText', 'wdSubs', 'itemRebuild', 'devMasterOf', 'wdSubProgress', 'wdDeptAdd', 'wdDeptSwap', 'evtKindOf', 'evtMetaOf', 'evtCompare', 'evtRename'].forEach(load);
const BAD = /[.#$\[\]/]/;
const keysOk = o => { if (o && typeof o === 'object') Object.entries(o).forEach(([k, v]) => { assert.ok(!BAD.test(k), 'キーに使えない文字: ' + k); keysOk(v); }); };

/* 1. 変換の口 */
assert.equal(ctx.fbSafeKey('No.5/[A]#$'), 'No_5__A___');
assert.equal(ctx.fbSafeName('J.スミス/#$[]'), 'J．スミス／＃＄［］');
assert.ok(!BAD.test(ctx.fbSafeName('.#$[]/')));
assert.equal(ctx.fbSafeName('山田 太郎'), '山田 太郎');

/* 2. 部署：「No_5」→「No.5」。選んでいる業務（CE・HD）・機器・消し込みがつながったまま */
const mk = () => ({
  wdDepts: ['No_1', 'No_5', 'ICU'],
  wd: { 月: [{ t: '点検', sid: 's1', once: true, wk: [2], subs: ['No_1', 'No_5'] }, '文字だけ'] },
  hdWd: { 火: [{ t: '透析側', sid: 's2', subs: ['No_5'] }] },
  devMaster: [{ id: 'k', n: '機種', items: [{ id: 'u', n: '1号', no: '', loc: 'No_5' }, { id: 'v', n: '2号', no: '', loc: 'ICU' }] }],
  pages: { '2027-01-04': { subChecks: { s1: { No_5: { by: 'あ', ts: 1 } } } }, '2026-12-07': { subChecks: { s1: { No_5: { by: 'い', ts: 2 }, ICU: { by: 'う', ts: 3 } } } } }
});
ctx.D = mk();
const before = plain(ctx.D.pages);
ctx.D.wdDepts[1] = 'No.5';
assert.equal(ctx.wdDeptSwap('No_5', 'No.5'), 2);
assert.deepEqual(plain(ctx.D.wd['月']), [{ t: '点検', sid: 's1', once: true, wk: [2], subs: ['No_1', 'No.5'] }, '文字だけ'], 'ほかの設定は消えない');
assert.deepEqual(plain(ctx.D.hdWd['火'][0].subs), ['No.5']);
assert.deepEqual(plain(ctx.D.devMaster[0].items.map(u => u.loc)), ['No.5', 'ICU']);
assert.deepEqual(plain(ctx.D.pages), before, '同じキーなので記録は動かさない');
assert.equal(ctx.wdSubProgress('2027-01-20', 's1')[ctx.fbSafeKey('No.5')], '2027-01-04', '消し込みがつながる');

/* 3. 別の名前への改名は、消し込みのキーも移す。移した先に記録があれば消さない */
ctx.D = mk();
ctx.wdDeptSwap('No_5', '5/A 病棟');
assert.deepEqual(plain(ctx.D.pages['2027-01-04'].subChecks), { s1: { '5_A 病棟': { by: 'あ', ts: 1 } } });
ctx.D = mk();
ctx.wdDeptSwap('No_5', 'ICU');
assert.deepEqual(plain(ctx.D.pages['2026-12-07'].subChecks.s1), { ICU: { by: 'う', ts: 3 } });
keysOk(ctx.D.pages);

/* 4. 追加：同じキーになる別の書き方は足さずに知らせる。消してから足し直したら選択をつなぎ直す */
ctx.D = mk(); toasts.length = 0;
assert.equal(ctx.wdDeptAdd('No.5'), ''); assert.equal(ctx.D.wdDepts.length, 3); assert.match(toasts[0], /No_5.*鉛筆/);
assert.equal(ctx.wdDeptAdd('ICU'), 'ICU'); assert.equal(ctx.D.wdDepts.length, 3);
assert.equal(ctx.wdDeptAdd(''), '');
ctx.D.wdDepts.splice(1, 1);
assert.equal(ctx.wdDeptAdd('No.5'), 'No.5');
assert.deepEqual(plain(ctx.D.wd['月'][0].subs), ['No_1', 'No.5']); assert.deepEqual(plain(ctx.D.hdWd['火'][0].subs), ['No.5']);

/* 5. イベント：名前はそのまま、色・時刻のキーだけ変換。以前「_」で入れた分も直せる */
ctx.D = { evts: {}, pages: { '2027-01-04': { events: ['透析_OPE合同', 'ほか'], evtKinds: { 透析_OPE合同: 'hd' }, evtMeta: { 透析_OPE合同: { s: '09:00', done: true } } } } };
const pg = ctx.D.pages['2027-01-04'];
assert.ok(ctx.evtRename('2027-01-04', '透析_OPE合同', '透析/OPE合同'));
assert.deepEqual(plain(pg.events), ['透析/OPE合同', 'ほか']);
assert.equal(ctx.evtKindOf(pg, '透析/OPE合同'), 'hd'); assert.equal(ctx.evtMetaOf(pg, '透析/OPE合同').s, '09:00');
keysOk(pg);
assert.ok(ctx.evtRename('2027-01-04', '透析/OPE合同', 'A.B'));
assert.deepEqual(plain(pg.evtKinds), { A_B: 'hd' }); assert.deepEqual(plain(pg.evtMeta), { A_B: { s: '09:00', done: true } });
console.log('名前を入力どおり残す試験 OK');
