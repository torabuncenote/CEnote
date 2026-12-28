// 終了時間の入れ忘れ（endMissList）と、設定で消している機能の説明を省く（gdSteps）試験。
// index.html から使う関数だけを名前で取り出して動かす。実行: node .github/scripts/end-miss-test.mjs
import fs from 'fs'; import vm from 'vm'; import assert from 'assert';
import { fileURLToPath } from 'url'; import path from 'path';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
function grab(name) {
  let i = html.indexOf('\nfunction ' + name + '(');
  let isVar = false;
  if (i < 0) { i = html.indexOf('\nvar ' + name + ' '); isVar = true; }
  assert.ok(i >= 0, name + ' が index.html に見つかりません');
  i++;
  let depth = 0, q = null, started = false;
  for (let k = i; k < html.length; k++) {
    const c = html[k];
    if (q) { if (c === '\\') { k++; continue; } if (c === q) q = null; continue; }
    if (c === "'" || c === '"' || c === '`') { q = c; continue; }
    if (c === '/' && html[k + 1] === '*') { k = html.indexOf('*/', k) + 1; continue; }
    if (c === '{' || c === '(' || c === '[') { depth++; started = true; continue; }
    if (c === '}' || c === ')' || c === ']') {
      depth--;
      if (!isVar && depth === 0 && c === '}' && started) return html.slice(i, k + 1);
      continue;
    }
    if (isVar && depth === 0 && c === ';') return html.slice(i, k + 1);
  }
  throw new Error(name + ' の終わりが見つかりません');
}
let pass = 0; const eq = (a, b, m) => { assert.deepEqual(JSON.parse(JSON.stringify(a)), b, m); pass++; };
const ctx = { D: { pages: {}, opsCfg: [] }, _viewMode: 'ce', perms: { ops: true, duty: true }, console };
ctx.can = k => ctx.perms[k];
vm.createContext(ctx);
vm.runInContext(['END_DAYS', 'normArr', 'pad', 'toDS', 'parseItemTime', 'opsItemStaff', 'opsItemSup', 'opsItemDept', 'opsItemCat', 'opsItemName', 'opsItemFilled', 'opsItemsOf', 'opsItemTimeLabel',
  'supRowSig', 'mwItems', 'mwChk', 'mwItemFilled', 'mwCount', 'HD_EM_PLACES', 'hdEmPlaceLabel', 'hdEmNorm', 'hdEmArr', 'hdEmFilled', 'OC_KIND_DISPATCH', 'OC_LEFTOVER_START', 'ocKind', 'ocKindLabel',
  'tabletHMToMin', 'schedMinToHM', 'endMissList', 'GD_ON', 'gdOn', 'gdSteps', 'featOn', 'shiftReqVisibility', 'flowUpcoming', 'flowLate'].map(grab).join('\n') + "\nfunction opsItemTitle(it){ return opsItemName(it); }", ctx);
const at = (h, m) => new Date(2026, 11, 28, h, m), P = ctx.D.pages, L = (h = 9, m = 0) => ctx.endMissList(at(h, m)).map(x => x.ds.slice(8) + x.k);
const op = o => ({ dept: '外科', name: '架空の術式', sel: '架空の術式', ...o }), page = (ops, oc) => ({ ops_cards: ['ope', 'cath', 'mw'], ops, ocData: oc || {} });

P['2026-12-25'] = page({ ope_items: [op(), op({ done: true, endTime: 600 }), op({ cancelled: true }), {}], cath_items: { 0: op() }, mw_items: [{ _rid: 'a', time: '10:00' }, { _rid: 'b' }] });
eq(L(), ['25ope', '25cath', '25mw'], '終了なしだけ（済・中止・空の行は出さない。配列がオブジェクトで届いても読む）');
P['2026-12-25'] = page({ ope_items: [op({ done: true })] }); eq(L(), ['25ope'], '終了でも時刻が空なら出す');
P['2026-12-25'] = { ...page({ ope_items: [op()] }), ops_cards: ['mw'] }; eq(L(), [], '消したカードの残りは出さない');
delete P['2026-12-25'];
P['2026-12-14'] = page({ ope_items: [op()] }); P['2026-12-13'] = page({ ope_items: [op()] }); eq(L(), ['14ope'], '14日より前は出さない');
delete P['2026-12-14']; delete P['2026-12-13'];
P['2026-12-28'] = page({ ope_items: [op()], mw_items: [{ time: '9:00' }] }, { startTime: '16:45' });
eq(L(23, 59), [], '今日の分は何時でも出さない（画面下のバーで見る）');
P['2026-12-28'] = page({ ope_items: [op({ done: true, endTime: 1200 })] }); eq(L(23, 0), [], '今日のOCも出さない');
delete P['2026-12-28'];
const oc = (end, o) => { P['2026-12-26'] = page({ ope_items: [op({ done: true, endTime: end })] }, o); return L(); };
eq(oc(1005), [], '16:45までに終わればOCを聞かない'); eq(oc(1006), ['26ocnone'], '過ぎたら聞く');
eq(oc(1100, { noResp: { ts: 1 } }), [], '対応なしなら聞かない'); eq(oc(1100, { startTime: '16:45' }), ['26oc'], '開始だけ');
eq(oc(600, { done: true, kind: 'dispatch' }), ['26oc'], '対応済みだけ'); eq(oc(1100, { done: true, startTime: '16:45', endTime: '18:00' }), [], '全部入っていれば出さない');
P['2026-12-26'] = { hdCount: { em: [{ id: 'x', start: '22:30' }, { id: 'y' }, { id: 'z', start: '1:00', end: '2:00' }] }, ops: { ope_items: [op()] }, ops_cards: ['ope'] };
ctx._viewMode = 'hd'; eq(L(), ['26em'], 'HDは緊急透析だけ（空の行・終了ありは除く）'); ctx.perms.ops = false; eq(L(), [], '権限が無ければ出さない');
ctx._viewMode = 'ce'; eq(L(), [], 'CEも同じ');

const c = { steps: ['いつも', { on: 'brk', t: '休憩' }, { on: '!brk', t: '休憩なし' }, { on: 'srqOther', t: 'ほか' }, { on: '知らない名前', t: '残す' }] }, G = () => ctx.gdSteps(c).map(x => x.t);
ctx.D.shiftReqCfg = {}; eq(G(), ['いつも', '休憩', '残す'], '使っているとき'); ctx.D.featCfg = { brk: false }; ctx.D.shiftReqCfg = { visibility: 'count' };
eq(G(), ['いつも', '休憩なし', 'ほか', '残す'], '消しているとき'); eq(ctx.gdSteps(c).map(x => x.i), [0, 2, 3, 4], '画像を付ける番号はずれない');
const fl = (e, h, m = 0) => ctx.flowLate(e, h * 60 + m);
eq([fl({ kind: 'ope', start: 540 }, 9, 20), fl({ kind: 'ope', start: 540 }, 9, 31), fl({ kind: 'ope', start: 540, done: true }, 17)], [false, true, false], '次の予定：時刻を過ぎて終了なしだけ「終了がまだ」');
eq([fl({ kind: 'cath', band: 'am' }, 11), fl({ kind: 'cath', band: 'am' }, 12), fl({ kind: 'ope', band: 'tbd' }, 20), fl({ kind: 'oc', start: 1005 }, 20), fl({ kind: 'mw', start: 600 }, 11)], [false, true, false, false, true], '午前の帯は12時から。時刻未定・OCは数えない');
console.log('✅ 終了時間・説明の省略：' + pass + '件すべて成功');
