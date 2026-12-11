// 使用物品のプリセット（術式ごとのいつもの物品）とオーダー未確認の印の試験。
// index.html から使う関数だけを名前で取り出して動かす。
// 実行: node .github/scripts/sup-preset-test.mjs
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
let pass = 0; const ok = (c, m) => { assert.ok(c, m); pass++; };
const normArr = v => Array.isArray(v) ? v.filter(x => x != null) : (v && typeof v === 'object' ? Object.keys(v).map(k => v[k]) : []);
const FN = ['SUP_PRESET_MAX', 'roboProcKey', 'opsItemDept', 'opsItemCat', 'opsItemName', 'opsItemSup', 'supPresetsOf', 'supPresetKey',
  'supPresetFor', 'supPresetLabel', 'supSameSet', 'supPresetPut', 'opsPickApplyPreset'];
const logs = [], toasts = [];
const ctx = { D: { supPresets: [] }, normArr, currentUser: { displayName: 'あ' }, saveD() {}, writeLog(a, b) { logs.push(a + ':' + b); },
  toast(m) { toasts.push(m); }, renderSupPresetList() {} };
vm.createContext(ctx);
vm.runInContext(FN.map(grab).join('\n'), ctx);
const K = '一般外科|腹腔鏡下|胆嚢摘出術';

ok(ctx.supPresetKey({ dept: '一般外科', cat: '腹腔鏡下', sel: '胆嚢摘出術' }) === K, '術式のキーは 科|中カテゴリ|術式');
ok(ctx.supPresetKey({ dept: '一般外科', cat: '', sel: '' }) === '', '術式が無ければキーは空');
ok(ctx.supPresetKey({ dept: '一般外科', name: '__free__', nameTxt: '自由な術式' }) === '一般外科||自由な術式', '自由入力の術式もキーになる');
ok(ctx.supPresetFor(K) === null, '登録前は無い');
ctx.supPresetPut(K, ['電気メス', '吸引']);
ok(ctx.supPresetFor(K).items.join() === '電気メス,吸引', '登録できる');
ctx.supPresetPut(K, ['電気メス', '吸引', 'スコープ']);
ok(ctx.supPresetsOf().length === 1 && ctx.supPresetFor(K).items.length === 3, '同じ術式は上書き（2件にならない）');
ok(ctx.supSameSet(['a', 'b'], ['b', 'a']) && !ctx.supSameSet(['a'], ['a', 'b']), '順番違いは同じとみなす');
ok(ctx.supPresetLabel(K) === '一般外科 / 腹腔鏡下 / 胆嚢摘出術', '表示は / 区切り');
// Firebase がオブジェクトで返しても読める
ctx.D.supPresets = { 0: { op: K, items: { 0: 'x', 1: 'y' } } };
ok(ctx.supPresetFor(K).items.join() === 'x,y', 'オブジェクト形でも読める');
ctx.supPresetPut(K, []);
ok(ctx.supPresetFor(K) === null && ctx.supPresetsOf().length === 0, '空にすると消える');

// 術式ポップアップ：空のときだけ入れる・別の術式に選び直したら入れ替える
ctx.supPresetPut(K, ['電気メス', '吸引']);
let c = { withSup: true, sup: [], presetFrom: '', dept: '一般外科', cat: '腹腔鏡下', sel: '胆嚢摘出術' };
ctx.opsPickApplyPreset(c);
ok(c.sup.join() === '電気メス,吸引' && c.presetFrom === K && c.supOpen, '空なら術式のプリセットが入る');
c.dept = '一般外科'; c.cat = '開腹'; c.sel = '虫垂切除術';
ctx.opsPickApplyPreset(c);
ok(c.sup.length === 0 && c.presetFrom === '', 'プリセットの無い術式に選び直すと、入れた物品を外す');
c = { withSup: true, sup: ['自分で選んだ品'], presetFrom: '', dept: '一般外科', cat: '腹腔鏡下', sel: '胆嚢摘出術' };
ctx.opsPickApplyPreset(c);
ok(c.sup.join() === '自分で選んだ品' && !c.presetFrom, 'すでに選んだ物品があれば上書きしない');
c = { withSup: false, sup: [], presetFrom: '', dept: '一般外科', cat: '腹腔鏡下', sel: '胆嚢摘出術' };
ctx.opsPickApplyPreset(c);
ok(c.sup.length === 0, 'カテ（使用物品なし）には入れない');
ok(logs.some(l => l.indexOf('使用物品プリセット登録') === 0), '登録はログに残る');
console.log('✅ 使用物品プリセットの試験 ' + pass + ' 件すべて通過');
