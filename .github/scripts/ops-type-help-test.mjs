// CE集計の「手術の種類別」と、勤務表の取り込みの「ここから下はヘルプ」の試験。
// index.html から使う関数だけを名前で取り出して動かす。名前はすべて架空。
// 実行: node .github/scripts/ops-type-help-test.mjs
import fs from 'fs'; import vm from 'vm'; import assert from 'assert/strict';
import { fileURLToPath } from 'url'; import path from 'path';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
// 行頭の宣言から、次の行頭の } か ; まで（トップレベルの関数・変数はどちらも行頭から始まる）
function grab(name) {
  const f = html.indexOf('\nfunction ' + name + '(');
  if (f >= 0) {
    const nl = html.indexOf('\n', f + 1), line = html.slice(f + 1, nl);
    if (/\}\s*(\/\*.*)?$/.test(line)) return line;
    return html.slice(f + 1, html.indexOf('\n}', f + 1) + 2);
  }
  const v = html.indexOf('\nvar ' + name + ' ');
  assert.ok(v >= 0, name + ' が index.html に見つかりません');
  return html.slice(v + 1, html.indexOf('\n', v + 1));
}
const FN = ['escH', 'pad', 'fbSafeKey', 'fbSafeName', 'normArr', 'opsIsRobotText', 'opsIsLapText', 'OPS_TYPE_NONE', 'opsTypeNames', 'opsTypeOf', 'opsTypeKey', 'opsCntLabel',
  'opsTypeAgg', 'opsItemDept', 'opsItemCat', 'opsItemName', 'opsItemStaff', 'opsItemSup', 'opsItemFilled', 'opsItemsOf', 'opsItemScopeDr', 'opsItemScopeReq',
  'opsDetailRows', 'opsDetFilterDef', '_opsDetFilter', 'setOpsDetFilter', 'opsDetailFiltered', 'opsFreeCards', 'opsFreeFilled', 'exportOpsCsv', 'exportOpsDetailCsv', 'exportOpsTypeCsv',
  'HD_DAY_CODES', 'HD_SHIFT_ALIAS', 'HD_NIGHT_VALS', 'NIGHT_DUTY_VALS', 'SUPPORT_ROW_RE', 'HN_OFF_RE', 'normShiftCode', 'hdCodeNorm', 'plHdRole',
  'shiftHnCode', 'shiftCellPair', 'SIM_WD_CHARS', 'simIsPerson', 'simHelpCell', 'simLineName', 'simLineFind', 'simLineCfg', 'saveShiftLineCfg', 'simReadRows', 'simNeedsLine', 'simLineIssues',
  'validateShiftData', 'dayHasDutyAssigned', 'doSaveSIM', 'getShiftForDay', 'plNewPerson', 'PL_ZONES', 'plZone', 'plDerive', 'plHelpChanged', 'hnEduPeople'];
const csv = [], toasts = [], confirms = [];
const ctx = vm.createContext({
  D: null, _opsSumView: 'day', _opsCardSort: { type: 'count' }, _sim: null, parsedShiftData: null, curDs: '', WDL: ['日', '月', '火', '水', '木', '金', '土'],
  sumDsList: () => Object.keys(ctx.D.pages).sort(), sumRange: () => ({ label: '期間' }), sumFileLabel: () => 'x', downloadCsv: (n, r) => csv.push([n, r]),
  opsItemStartMin: () => null, opsItemRobo: () => null, schedMinToHM: String, mwCount: () => 0, renderOpsSummary() {}, toast: m => toasts.push(m),
  confirm: m => { confirms.push(m); return true; }, autoSaveSnapshot() {}, saveFirebaseSnapshot() {}, saveD() {}, writeLog() {}, closeSIM() {}, safeRenderPage() {},
  renderShiftLineCfg() {}, adminLike: () => ctx.admin, admin: true, applyStaffAdjustments() {}, getDutyCfg: () => [], ensureStaffZone: () => ({ ce: {}, hd: {} }),
});
// PL_ZONES は複数行なので終わりの ]; まで取る
const src = FN.map(n => n === 'PL_ZONES' ? html.slice(html.indexOf('\nvar PL_ZONES = ['), html.indexOf('\n];', html.indexOf('\nvar PL_ZONES = [')) + 3) : grab(n)).join('\n');
vm.runInContext(src, ctx);
const plain = x => JSON.parse(JSON.stringify(x));

/* ===== 1. 手術の種類別 ===== */
const R = (dept, cat, sel, o) => ({ dept, cat, sel, ...o });
const page = (ope, cath, cards = ['ope', 'cath']) => ({ ops_cards: cards, ops: { ope_items: ope, cath_items: cath } });
ctx.D = {
  opeTree: [{ dept: '消化器外科', cats: [{ name: '腹腔鏡下' }, { name: 'ロボット支援下' }] }],
  pages: {
    '2027-01-04': page([
      R('消化器外科', '腹腔鏡下', '低位前方切除術'), R('消化器外科', 'ロボット支援下', '低位前方切除術'),
      R('消化器外科', 'ロボット支援下', '低位前方切除術', { cancelled: true }), {},                       // 空の行は数えない
      { dept: '一般外科', name: '__free__', nameTxt: '試験開腹', sel: '' },                                // 自由入力・種類なし
      { sel: '腹腔鏡下虫垂切除術' }, { dept: '__free__', deptTxt: '婦人科', cat: '__free__', catTxt: '経腟', sel: '子宮全摘術' }, // 以前の形・科と種類の自由入力
    ], [R('冠動脈', '治療', 'PCI'), R('その他', 'その他', '検査')]),
    '2027-01-05': page({ 0: R('泌尿器科', '腹腔鏡下', '前立腺全摘除術（ロボット）'), 2: R('一般外科', 'その他', '甲状腺切除術') }, []), // Firebase がオブジェクトで返した形
    '2027-01-06': page([R('消化器外科', '腹腔鏡下', '消えたカードの術式')], [], ['psg']),                 // カードを消した日は数えない
    '2027-01-07': page([R('一般外科', '開腹', '胃全摘術', { cancelled: true })], []),                     // 中止だけの日
  },
};
const rows = ctx.opsDetailRows();
const agg = ctx.opsTypeAgg(rows);
const T = k => { const t = agg.find(x => x.key === k); return t && [t.n, t.cx, t.procs.map(p => p.name + p.n + '/' + p.cx).join(',')]; };
assert.deepEqual(T('オペ|ロボット支援下'), [2, 1, '低位前方切除術1/1,前立腺全摘除術（ロボット）1/0'], '術式名にロボットとあるものもロボットに入る');
assert.deepEqual(T('オペ|腹腔鏡下'), [2, 0, '低位前方切除術1/0,腹腔鏡下虫垂切除術1/0'], '同じ術式名でもロボットと合算しない・以前の形も読む');
assert.deepEqual(T('オペ|（種類なし）'), [1, 0, '試験開腹1/0'], '種類の無い自由入力を落とさない');
assert.deepEqual(T('オペ|経腟'), [1, 0, '子宮全摘術1/0']);
assert.deepEqual(T('オペ|開腹'), [0, 1, '胃全摘術0/1'], '中止は件数に入れず別に数える');
assert.ok(T('オペ|その他') && T('カテ|その他'), 'オペとカテの「その他」は別');
assert.equal(agg.filter(t => t.kind === 'オペ').at(-1).type, '（種類なし）', '種類なしは最後');
const live = rows.filter(r => !r.cancelled);
assert.equal(agg.reduce((a, t) => a + t.n, 0), live.length, '種類別の合計＝全体の件数');
assert.equal(agg.reduce((a, t) => a + t.cx, 0), 2);
assert.equal(ctx.opsCntLabel(2, 1), '2件・中止1'); assert.equal(ctx.opsCntLabel(2, 0), '2件');
// マスタにロボットの種類が無くても決まった呼び名になる
assert.equal(ctx.opsTypeOf('', 'ロボット胃切除', { robot: 'ロボット支援下', lap: '腹腔鏡下' }), 'ロボット支援下');
// 絞り込み
ctx.setOpsDetFilter('type', 'オペ|ロボット支援下');
assert.equal(ctx.opsDetailFiltered(rows).length, 3);
ctx.setOpsDetFilter('kind', 'カテ');
assert.equal(ctx._opsDetFilter.type, '', 'カテに切り替えたら手術の種類は外す');
ctx._opsDetFilter = ctx.opsDetFilterDef();
// CSV
ctx.exportOpsCsv();
let [, c] = csv.pop();
assert.deepEqual(plain(c[0].slice(0, 8)), ['日付', '曜日', 'オペ', 'カテ', '6MW', 'PSG', 'フリー', '中止']);
const col = n => c[0].indexOf(n), sum = i => c.slice(1).reduce((a, r) => a + (+r[i] || 0), 0);
assert.equal(sum(col('オペ')), live.filter(r => r.kind === 'オペ').length); assert.equal(sum(col('中止')), 2);
assert.equal(c[0].slice(8).reduce((a, n) => a + sum(col(n)), 0), live.length, '種類の列の合計＝オペ＋カテ');
assert.equal(c.length, 4, '中止だけの日も1行出す');
ctx.exportOpsTypeCsv(); [, c] = csv.pop();
assert.ok(c.some(r => r.join('|') === 'オペ|ロボット支援下|消化器外科|低位前方切除術|1|1'));
ctx._opsSumView = 'detail'; ctx.exportOpsCsv(); [, c] = csv.pop();
assert.equal(c[0][3], '種類'); assert.ok(c.slice(1).every(r => r[3] && r.length === c[0].length));
// CSV：自由入力が計算式として動かない。数・ふつうの文字はそのまま
let text = '';
const dl = vm.createContext({ Blob: class { constructor(a) { text = a[0]; } }, URL: { createObjectURL: () => 'x', revokeObjectURL() {} }, setTimeout() {}, toast() {},
  document: { createElement: () => ({ click() {}, style: {}, setAttribute() {} }), body: { appendChild() {}, removeChild() {} } } });
vm.runInContext(grab('downloadCsv'), dl);
dl.downloadCsv('x.csv', [['=HYPERLINK("a","b")', '+1+2', '-cmd', '@SUM(1)', ' =1', '＝1'], [-5, '-5', '3', 0, null, 'TUR-P']]);
assert.equal(text.slice(1), `"'=HYPERLINK(""a"",""b"")",'+1+2,'-cmd,'@SUM(1),' =1,'＝1\r\n-5,-5,3,0,,TUR-P\r\n`);
// 途中に CR だけがあっても1つのマスのまま（囲まないと Excel が行を分け、続きが計算式になる）
dl.downloadCsv('x.csv', [['a\r=1+1', 'b']]); assert.equal(text.slice(1), '"a\r=1+1",b\r\n');
// CSVの書き出しは downloadCsv だけ（別の書き出しを作ると計算式の対策が抜ける）
assert.equal(html.split("type:'text/csv").length - 1, 1); assert.equal((html.match(/a\.download\s*=\s*'[^']*\.csv|\.csv'\s*;/g) || []).length, 0);
// 担当表：担当枠の名前が = で始まっても文字のまま、値と並びは今までどおり
Object.assign(dl, { asY: 2027, asM: 0, pad: ctx.pad, WDL: ctx.WDL, plPeople: () => ({}), plPlaceLabel: () => null, plSurplusNames: () => ['井上 二'],
  getDutyCfg: () => [{ id: 's1', label: '=1+1' }, { id: 's2', label: 'カテ担当' }],
  D: { stf: ['青木 一', '井上 二', '上田 三'], stfHidden: { '上田 三': true }, pages: { '2027-01-04': { duties: { s1: '青木 一', s2: '青木 一' }, ocData: { staff: '井上 二' } } } } });
vm.runInContext(grab('exportAtCsv'), dl); dl.exportAtCsv();
assert.equal(text.slice(1), "日付,曜日,青木 一,井上 二,余剰\r\n2027/1/4,月,'=1+1/カテ担当,OC,井上 二\r\n");
console.log('手術の種類別（合算しない・落とさない・中止は別・CSV） OK');

/* ===== 2. 区分けライン ===== */
const C2D = {}; for (let d = 1; d <= 31; d++) C2D[1 + 2 * d] = d;
// 1人＝[番号, 名前, {日:下段 か [上段,下段]}]。文字だけなら集計の行、{sup} ならサポート行
function sheet(list) {
  const g = [[], [], [], [], []];
  for (const p of list) {
    if (typeof p === 'string') { const r = [null, null, p]; for (const ci in C2D) r[ci] = 3; g.push(r); continue; }
    const up = [null, null, p.sup ? 'サポート' : p[0]], lo = [null, null, p.sup ? null : p[1]];
    for (const [d, v] of Object.entries(p.sup || p[2])) { const c = 1 + 2 * d; if (Array.isArray(v)) { up[c] = v[0]; lo[c] = v[1]; } else lo[c] = v; }
    g.push(up, lo);
  }
  return g;
}
const A = [9001, '青木 一', { 4: 'CE', 5: ['OC', 'CE'], 6: '休' }], B = [9002, '井上 二', { 4: 'A1', 5: '準' }], N = [9009, '小林 八', { 4: 'CE' }];
const H = [9101, '大野 五', { 4: 'A3', 5: ['OC', 'CE'], 6: '準夜', 7: '休', 8: '本CE', 9: ['本院', 'CE'], 10: '日', 11: 'Ａ２', 12: '宿直', 13: ['OC', null] }];
const H2 = [null, '加藤/六', { 5: 'ヘルプ', 6: '分遅1' }], SUP = { sup: { 4: ['大野 五・久保', ''], 5: ['久保', 'A1'] } };
const list = [A, B, H, H2, SUP, 'CE勤務者数', '準夜'];
const g = sheet(list);
const base = plain(ctx.simReadRows(g, C2D, 5, -1));
assert.deepEqual(base.result['大野 五'][8], { hn: '本CE' }); assert.equal(base.stfNo['大野 五'], '9101');
assert.deepEqual(base.result['久保'], { 4: { help: true, shift: 'ヘルプ' }, 5: { help: true, shift: 'A1' } }, '線が無くてもサポート行は今までどおり');
assert.deepEqual(base.people.map(p => p.name), ['青木 一', '井上 二', '大野 五', '加藤／六'], '集計の行は人に数えない・名前は fbSafeName 済み');
assert.ok(base.people.every(p => !p.help));
const line = base.people[2].row;
const got = plain(ctx.simReadRows(g, C2D, 5, line));
assert.deepEqual(got.result['青木 一'], base.result['青木 一']); assert.deepEqual(got.result['井上 二'], base.result['井上 二']);
assert.deepEqual(got.result['大野 五'], { 4: { help: true, shift: 'A3' }, 5: { help: true, shift: 'ヘルプ' }, 6: { help: true, shift: '準' }, 11: { help: true, shift: 'A2' } },
  'OC・宿直・本院の印は付けない。役割の無いサポート行で A3 を消さない');
assert.deepEqual(got.result['加藤／六'], { 5: { help: true, shift: 'ヘルプ' }, 6: { help: true, shift: '遅1' } }, '職員番号が無い人も入る');
assert.deepEqual(got.result['久保'], base.result['久保']);
assert.deepEqual(Object.keys(got.stfNo), ['青木 一', '井上 二'], 'ヘルプの職員番号は取り込まない');
assert.ok(!got.result['CE勤務者数'] && !got.result['準夜']);
const hp = got.people.find(p => p.name === '大野 五');
assert.deepEqual([hp.days, hp.skip], [4, { 本CE: 1, 本院のCE: 1, 日: 1, 宿直: 1, OC: 1 }], '読まなかった文字を残す');
// 線の上下に同じ名前がいれば職員の行だけ使う
const dup = plain(ctx.simReadRows(sheet([A, B, [null, '青木 一', { 4: 'A3', 20: 'A3' }]]), C2D, 5, 9));
assert.ok(dup.people[2].dup); assert.deepEqual(dup.result['青木 一'], base.result['青木 一']);

// 覚えた線の当てはめ
const find = (l, cfg) => { const p = ctx.simReadRows(sheet(l), C2D, 5, -1).people; const r = ctx.simLineFind(p, cfg); return [r.state, r.row < 0 ? '' : (p.find(x => x.row === r.row) || {}).name || '下に誰もいない', r.why]; };
const cfg = plain(ctx.simLineCfg(base.people, line));
assert.deepEqual(cfg, { helpAfter: '井上 二' }, '覚えるのは職員の一番下の人だけ');
assert.deepEqual(find(list, {}).slice(0, 2), ['none', '']); assert.equal(find(list, undefined)[0], 'none');
assert.deepEqual(find([N, A, B, H], cfg).slice(0, 2), ['ok', '大野 五'], '上に人が増えて行がずれても同じ人の下');
assert.deepEqual(find([A, B, H2], cfg).slice(0, 2), ['ok', '加藤／六'], 'ヘルプの顔ぶれが変わっても自動で通る');
assert.deepEqual(find([A, B, N, H], cfg).slice(0, 2), ['ok', '小林 八']);
assert.deepEqual(find([A, B], cfg).slice(0, 2), ['ok', '下に誰もいない'], 'ヘルプが1人もいない月も止めない');
const gone = find([A, N, H], cfg); assert.equal(gone[0], 'lost', '設定した人がいないと止まる'); assert.match(gone[2], /井上 二.*見つかりません/);
assert.match(find([A, B, H, B], cfg)[2], /2か所/); assert.equal(find([A, B, H, B], cfg)[0], 'lost');
assert.equal(find([A, B, H], { helpAfter: '井上　二' })[0], 'ok', '名簿側が全角の空白でも同じ人');
// 一番上から全員ヘルプ／以前の形
assert.deepEqual(plain(ctx.simLineCfg(base.people, base.people[0].row)), { helpFrom: '青木 一' });
assert.deepEqual(plain(ctx.simLineCfg(base.people, -1)), {}); assert.deepEqual(plain(ctx.simLineCfg([], 5)), {});
assert.deepEqual(find([H, H2], { helpFrom: '大野 五' }).slice(0, 2), ['ok', '大野 五']);
assert.deepEqual(find([A, H], { helpFrom: '大野 五', helpAfter: '' }).slice(0, 2), ['check', '大野 五']); assert.equal(find([A, B], { helpFrom: '大野 五' })[0], 'lost');
assert.deepEqual(find([A, B, H2], { helpFrom: '大野 五', helpAfter: '井上 二' }).slice(0, 2), ['ok', '加藤／六'], '2人とも覚えた形は職員の側だけを見る');
console.log('区分けラインの読み取りと、翌月の当てはめ OK');

/* ===== 3. 保存と、つながる先 ===== */
const people = ctx.simReadRows(g, C2D, 5, -1).people;
const setSim = (state, row, touched) => { ctx._sim = { people, lineRow: row, state, touched }; const r = ctx.simReadRows(g, C2D, 5, row); ctx.parsedShiftData = { ym: '2027-01', data: r.result, evts: {}, stfNo: r.stfNo }; };
const freshD = () => { ctx.D = { stf: ['青木 一', '井上 二'], pages: { '2027-01-04': {}, '2027-01-05': {}, '2027-01-06': { duties: { slot_ope: '青木 一' } } }, shift: {}, evts: {}, shiftImpCfg: {} }; };
freshD(); setSim('check', line, false); ctx.doSaveSIM();
assert.deepEqual(plain(ctx.D.shift), {}, '確かめる前は保存しない');
ctx.D.shift['2027-01'] = { '大野 五': { 6: { shift: '準', hd: 'night' }, 4: { shift: 'A3', hd: 'day' } } };
setSim('ok', line, true); ctx.doSaveSIM();
assert.deepEqual(plain(ctx.D.shiftImpCfg), cfg); assert.deepEqual(plain(ctx.D.stf), ['青木 一', '井上 二']); assert.ok(!ctx.D.stfNo['大野 五']);
assert.equal(ctx.D.pages['2027-01-05'].ocData.staff, '青木 一', 'ヘルプの上段の OC はOC欄に入れない');
assert.deepEqual(plain(ctx.D.shift['2027-01']['大野 五'][6]), { shift: '準', hd: 'night' }, '担当を割り当てた日は前の内容のまま'); assert.match(confirms.at(-1), /6日/);
const day = plain(ctx.getShiftForDay('2027-01-04'));
assert.deepEqual([day.ce, day.oc, day.hd, day.help].map(a => a.map(x => x.name)), [['青木 一'], [], ['井上 二'], ['大野 五', '久保']]);
const pl = plain(ctx.plDerive('2027-01-04'));
assert.deepEqual([pl['大野 五'].base, pl['大野 五'].side, pl['大野 五'].spot], ['help', 'hd', 'A3']);
const pl5 = plain(ctx.plDerive('2027-01-05')); assert.deepEqual([pl5['大野 五'].base, pl5['大野 五'].side, pl5['大野 五'].spot, pl5['大野 五'].oc], ['help', 'ce', 'pool', false]);
assert.ok(ctx.plHelpChanged({ base: 'hd' }, { base: 'help' }) && !ctx.plHelpChanged({ base: 'help', manual: true }, { base: 'ce' }) && !ctx.plHelpChanged({ base: 'ce' }, { base: 'hd' }));
assert.ok(plain(ctx.hnEduPeople()).some(x => x.name === '大野 五' && x.last === '2027-01-11'));
// 線を動かしていなければ設定はそのまま、消したら設定も消える
setSim('ok', line, false); ctx.D.shiftImpCfg = { ...cfg }; ctx.doSaveSIM(); assert.deepEqual(plain(ctx.D.shiftImpCfg), cfg);
setSim('none', -1, true); ctx.doSaveSIM(); assert.deepEqual(plain(ctx.D.shiftImpCfg), {});
// マスタの設定
freshD(); ctx.saveShiftLineCfg('井上 二'); assert.deepEqual(plain(ctx.D.shiftImpCfg), { helpAfter: '井上 二' });
ctx.admin = false; ctx.saveShiftLineCfg(''); assert.deepEqual(plain(ctx.D.shiftImpCfg), { helpAfter: '井上 二' }, '権限が無ければ変えない'); ctx.admin = true;
ctx.saveShiftLineCfg(''); assert.deepEqual(plain(ctx.D.shiftImpCfg), {});
// 確認事項
freshD(); ctx.D.stf.push('大野 五');
const read = ctx.simReadRows(g, C2D, 5, line), iss = plain(ctx.simLineIssues(read.people)).map(x => x.msg).join('\n');
assert.match(iss, /大野 五」は名簿の職員ですが/); assert.match(iss, /読まなかった文字.*日×1/);
ctx.D.stf.pop();
assert.ok(!plain(ctx.validateShiftData(read.result, '2027-01')).some(i => /大野 五|加藤／六/.test(i.msg)), 'ヘルプに「名簿に未登録」を出さない');
console.log('保存・保護・配置・分院ルールの説明へのつながり OK');
