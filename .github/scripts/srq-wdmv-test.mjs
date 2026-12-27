// 勤務希望の決まり（パート・休める人数・準夜の翌日・土曜の＋1）と、曜日別業務の振替の試験。
// index.html から使う関数だけを名前で取り出して動かす。
// 実行: node .github/scripts/srq-wdmv-test.mjs
import fs from 'fs'; import vm from 'vm'; import assert from 'assert';
import { fileURLToPath } from 'url'; import path from 'path';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

/* 名前で関数・変数を1つ取り出す（文字列の中の括弧は数えない） */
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
const pad = n => String(n).padStart(2, '0');
const toDSf = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const normArr = v => Array.isArray(v) ? v.filter(x => x != null) : (v && typeof v === 'object' ? Object.keys(v).map(k => v[k]) : []);

/* ---------- 勤務希望 ---------- */
const SRQ = ['SRQ_SEP', 'srqParts', 'srqMain', 'srqAdds', 'srqJoin', 'srqClash', 'srqToggle', 'srqAddDef', 'srqOptV', 'DEF_SHIFT_REQ_MARKS', 'shiftReqMark', 'srqXlCell', 'SRQ_REST_MAX_DEF', 'SRQ_OPT_DEF', 'SRQ_DUTY_OFF', 'srqOpt', 'srqRestMax', 'srqRestCap', 'srqPartList', 'srqIsPart',
  'srqRestMaxFor', 'srqSatBonus', 'srqNames', 'srqDays', 'srqIsNight', 'srqIsDuty', 'srqNightRestDay', 'srqRestCode',
  'srqAutoOf', 'srqSim', 'srqRestCount', 'srqRecsPlain', 'srqOffCount', 'srqDayState', 'srqCheck'];
function srqCtx({ cfg = {}, reqs = {}, stf = ['あ', 'い', 'う', 'え'], hol = {}, admin = false } = {}) {
  const ctx = {
    D: { stf, stfHidden: {}, shiftReqCfg: cfg }, normArr, pad,
    jpHolidayName: ds => hol[ds] || '',
    shiftReqOf: (ym, n) => (reqs[ym] && reqs[ym][n]) || {},
    shiftReqCodes: () => ['休み', '有休', '準夜勤希望', '宿直希望', '職免', '日勤希望', '出張', '準夜勤×', '宿直×', 'OC×', 'OC希望', '早退希望'],
    adminLike: () => admin
  };
  vm.createContext(ctx);
  vm.runInContext(SRQ.map(grab).join('\n'), ctx);
  return ctx;
}
const YM = '2027-01'; // 2027-01-01 は金曜。1/2 土・1/3 日・1/4 月。1/11 は成人の日（月）
const HOL = { '2027-01-01': '元日', '2027-01-11': '成人の日' };
{
  const c = srqCtx({ hol: HOL });
  // 平日の準夜1回で翌日に休み（以前は2日続いたときだけ）
  let sim = c.srqSim(YM, {}, 5, '準夜勤希望'); // 1/5 火
  ok(sim.m[6] === '休み' && sim.auto[6], '平日の準夜の翌日（水）に休みが入る');
  // 金曜の準夜 → 土曜に休み
  sim = c.srqSim(YM, {}, 8, '準夜勤希望'); // 1/8 金
  ok(sim.m[9] === '休み', '金曜の準夜の翌日（土）にも休みが入る');
  // 土曜の準夜 → 日曜には入れない
  sim = c.srqSim(YM, {}, 9, '準夜勤希望');
  ok(!sim.m[10], '土曜の準夜の翌日（日）には入れない');
  // 翌日が祝日なら入れない（1/10 日→1/11 祝）
  sim = c.srqSim(YM, {}, 10, '準夜勤希望');
  ok(!sim.m[11], '翌日が祝日なら入れない');
  // 自動の休みを準夜で上書きできる（土曜も準夜を続けたい）
  sim = c.srqSim(YM, { '8': '準夜勤希望', '9': '休み', auto: { '9': true } }, 9, '準夜勤希望');
  ok(sim.m[9] === '準夜勤希望' && !sim.auto[9] && !sim.m[10], '自動の休みを準夜で上書きすると、休みは外れ、日曜には入らない');
  // 準夜を外すと自動の休みも外れる
  sim = c.srqSim(YM, { '5': '準夜勤希望', '6': '休み', auto: { '6': true } }, 5, '');
  ok(!sim.m[6], '準夜を外すと自動の休みも外れる');
  // 宿直の翌日は曜日を問わず職免
  sim = c.srqSim(YM, {}, 9, '宿直希望');
  ok(sim.m[10] === '職免', '土曜の宿直の翌日（日）は職免');
}
{
  // 1日に複数（主な希望1つ＋付け足し）
  const c = srqCtx({ hol: HOL, cfg: { marks: [{ n: '独自', top: '', bot: '' }] } });
  const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + '：' + JSON.stringify(a));
  let v = c.srqToggle('', '日勤希望'); v = c.srqToggle(v, '準夜勤×'); v = c.srqToggle(v, 'OC×');
  eq(v, '日勤希望＋OC×＋準夜勤×', '押した順に関係なく同じ並びになる（OCが先）');
  eq(c.srqToggle(v, '休み'), '休み＋OC×＋準夜勤×', '主な希望は1つだけ（選び直すと入れ替わる）');
  eq(c.srqToggle(v, 'OC希望'), '日勤希望＋OC希望＋準夜勤×', 'OC希望とOC×は同時に選べない');
  eq(c.srqToggle('休み＋準夜勤×', '準夜勤希望'), '準夜勤希望', '準夜勤希望を選ぶと準夜勤×は外れる');
  eq(c.srqToggle('準夜勤希望＋OC×', '準夜勤×'), 'OC×＋準夜勤×', '準夜勤×を選ぶと準夜勤希望は外れる');
  eq(c.srqToggle('日勤希望＋OC×', '日勤希望'), 'OC×', 'もう一度押すと外れ、付け足しは残る');
  eq(c.srqToggle('OC×', 'OC×'), '', '最後の1つを外すと空');
  eq([c.srqMain('以前の種類'), c.srqAdds('以前の種類').length], ['以前の種類', 0], '1つだけの以前の値はそのまま読める');
  // Excel の上段・下段
  const xl = x => { const o = c.srqXlCell(x); return [o.top, o.bot]; };
  eq(xl('日勤希望＋OC×'), ['OC×', 'CE'], '日勤＋OC×');
  eq(xl('休み＋OC×＋準夜勤×'), ['OC×準×', '休'], '休み＋OC×＋準夜勤×');
  eq(xl('OC×'), ['OC×', ''], 'OC×だけの日も上段');
  eq(xl('OC希望＋準夜勤×'), ['OC 準×', ''], 'OC希望＋準夜勤×は間を空ける');
  eq(xl('日勤希望'), ['', 'CE'], '1つだけの日勤は今までどおり');
  eq(xl('有休'), ['年', '休'], '1つだけの有休は今までどおり');
  const y = c.srqXlCell('有休＋OC×'); eq([y.top, y.bot, y.left], ['年', '休', ['OC×']], '有休は「年」「休」のまま、書けない分は left');
  eq([c.srqXlCell('独自').bot, c.srqXlCell('独自').raw], ['独自', ['独自']], '文字が未設定なら種類名を書いて知らせる');
  // 自動の休みとの組み合わせ
  let sim = c.srqSim(YM, {}, 5, '準夜勤希望＋OC×');
  ok(sim.m[6] === '休み' && sim.auto[6], '準夜＋OC×の翌日にも休みが入る');
  sim = c.srqSim(YM, {}, 5, '日勤希望＋準夜勤×＋宿直×');
  ok(!sim.m[6], '準夜勤×・宿直×の翌日には入らない');
  sim = c.srqSim(YM, { '6': 'OC×' }, 5, '準夜勤希望');
  ok(sim.m[6] === '休み＋OC×' && sim.auto[6], '翌日がOC×だけなら、休みを足してOC×は残す');
  sim = c.srqSim(YM, { '5': '準夜勤希望', '6': 'OC×' }, 20, '日勤希望');
  ok(sim.m[6] === 'OC×' && !sim.auto[6], '別の日を直しただけでは、前に入れた日を変えない');
  const au = { '5': '準夜勤希望', '6': '休み', auto: { '6': true } };
  sim = c.srqSim(YM, au, 6, '休み＋OC×');
  ok(sim.auto[6] && sim.m[6] === '休み＋OC×', '自動の休みにOC×を足しても自動のまま');
  sim = c.srqSim(YM, { '5': '準夜勤希望', '6': '休み＋OC×', auto: { '6': true } }, 5, '');
  ok(sim.m[6] === 'OC×' && !sim.auto[6], '準夜を外すと休みだけ外れ、OC×は残る');
  // 数え方
  ok(c.srqRestCount(YM, { 4: '休み＋OC×', 5: 'OC×', 6: '日勤希望＋準夜勤×' }) === 1, '休み＋OC×は休1回');
  ok(c.srqRestMaxFor(YM, { 9: '準夜勤希望＋OC×', 16: '日勤希望＋宿直×' }, 'あ') === 4, '土曜の準夜＋OC×は上限＋1、宿直×は数えない');
}
{
  // 組み合わせでも上限・人数・管理者だけの止め方は同じ
  const recs = { '4': '休み＋OC×', '5': '休み', '6': '休み', '8': '早退希望' };
  const c = srqCtx({ hol: HOL, cfg: { restCap: { d2: 1 }, codeOpt: [{ n: '出張', add: 1 }, { n: 'OC×', add: 0 }] }, reqs: { [YM]: { あ: recs, い: { '12': '休み＋OC×' } } } });
  const chk = (d, v) => c.srqCheck(YM, 'あ', d, v, recs, c.srqSim(YM, recs, d, v), {});
  let r = chk(7, '休み＋宿直×'); ok(!r.ok && r.canReq, '4回目の「休み＋宿直×」は申請に回る');
  ok(chk(5, '休み＋準夜勤×').ok, '入っている休みに付け足すのは止めない');
  r = chk(12, '有休＋準夜勤×'); ok(!r.ok && /休める人数/.test(r.msg), '休める人数に達した日は「有休＋準夜勤×」も止まる');
  ok(!chk(7, '日勤希望＋早退希望').ok, '管理者だけの種類は、組み合わせでも本人は足せない');
  ok(chk(8, '日勤希望＋早退希望').ok, '管理者が入れた早退希望を残したまま日勤を足せる');
  ok(c.srqOpt('出張').add && !c.srqOpt('OC×').add && c.srqOpt('準夜勤×').add && !c.srqOpt('日勤希望').add, '付け足せるかはマスタの設定（無ければ既定）');
}
{
  const c = srqCtx({ hol: HOL });
  // 土曜に準夜・宿直を入れた回数だけ上限＋1
  ok(c.srqRestMaxFor(YM, { 9: '準夜勤希望', 16: '宿直希望', 12: '準夜勤希望' }, 'あ') === 5, '土曜の準夜1回＋宿直1回で上限3→5（平日の準夜は増えない）');
  ok(c.srqRestMaxFor(YM, { 9: '準夜勤希望×' }, 'あ') === 3, '「準夜勤×」は数えない');
}
{
  // 休の上限：4回目は本人は止まる。パートは止まらない
  const recs = { '4': '休み', '5': '休み', '6': '休み' };
  const c = srqCtx({ hol: HOL, cfg: { part: ['い'] }, reqs: { [YM]: { あ: recs, い: recs } } });
  let r = c.srqCheck(YM, 'あ', 7, '休み', recs, c.srqSim(YM, recs, 7, '休み'), {});
  ok(!r.ok && r.canReq, '常勤は4回目の休みで止まり、申請に回る');
  r = c.srqCheck(YM, 'い', 7, '休み', recs, c.srqSim(YM, recs, 7, '休み'), {});
  ok(r.ok && !r.confirm, 'パートは休の上限で止まらない');
  // 土曜の準夜があれば4回目も入る
  const recs2 = Object.assign({ '2': '準夜勤希望' }, recs);
  r = c.srqCheck(YM, 'あ', 7, '休み', recs2, c.srqSim(YM, recs2, 7, '休み'), {});
  ok(r.ok, '土曜に準夜があれば上限が1増えて4回目が入る');
}
{
  // 休める人数の上限（月曜＝d1 は2人まで）。パートの休みも数える。パート自身は止まらない
  const reqs = { [YM]: { あ: { '4': '休み' }, い: { '4': '出張' } } };
  const c = srqCtx({ hol: HOL, cfg: { restCap: { d1: 2 }, part: ['え'] }, reqs });
  const st = c.srqDayState(YM, 4);
  ok(st.off === 2 && st.cap === 2 && st.st === 'full', '休む人2人（出張も数える）で上限2人に達する');
  let r = c.srqCheck(YM, 'う', 4, '休み', {}, c.srqSim(YM, {}, 4, '休み'), {});
  ok(!r.ok && /休める人数/.test(r.msg), '上限に達した日は常勤は休みを入れられない');
  r = c.srqCheck(YM, 'え', 4, '休み', {}, c.srqSim(YM, {}, 4, '休み'), {});
  ok(r.ok, 'パートは休める人数で止まらない');
  r = c.srqCheck(YM, 'う', 4, '出張', {}, c.srqSim(YM, {}, 4, '出張'), {});
  ok(r.ok, '「止めない」種類（出張）は入れられる');
  // 準夜明けの自動の休みは人数で止めない（1/3 日に準夜 → 1/4 月に自動の休み… 日曜の翌日の月曜）
  r = c.srqCheck(YM, 'う', 3, '準夜勤希望', {}, c.srqSim(YM, {}, 3, '準夜勤希望'), {});
  ok(r.ok, '準夜明けの自動の休みは休める人数で止めない');
  const r2 = srqCtx({ hol: HOL, cfg: { restCap: { d1: 2 } }, reqs, admin: true });
  r = r2.srqCheck(YM, 'う', 4, '休み', {}, r2.srqSim(YM, {}, 4, '休み'), {});
  ok(r.ok && r.confirm, '管理者は止めずに確認だけ');
}

/* ---------- 曜日別業務の振替 ---------- */
const WD = ['WD_MV_RANGE', 'CL_CE', 'wdHm', 'clWorkday', 'clNextWorkday', 'dsAdd', 'wdMvKey', '_clMvRec', '_clWdMovedTo', '_clWdMovedIn',
  '_clWdEntries', 'wdApplies', 'wdWeeks', 'nthWk', 'isLastWeek', 'wdText', '_clStatusNs', '_clWdOnceDoneOn', 'isDlyShownOnDate', '_getDlySkip', 'dlyText', 'itemRoles'];
function wdCtx({ wd, pages = {}, hol = {} }) {
  const ctx = {
    D: { dly: [], wd, pages }, pad, normArr, WDL: ['日', '月', '火', '水', '木', '金', '土'],
    jpHolidayName: ds => hol[ds] || '',
    fbSafeKey: s => String(s).replace(/[.#$\[\]/]/g, '_'),
    toDS: toDSf,
    getNextDs: ds => { const p = ds.split('-'); return toDSf(new Date(+p[0], +p[1] - 1, +p[2] + 1)); },
    getPrevDs: ds => { const p = ds.split('-'); return toDSf(new Date(+p[0], +p[1] - 1, +p[2] - 1)); }
  };
  vm.createContext(ctx);
  vm.runInContext(WD.map(grab).join('\n'), ctx);
  return ctx;
}
{
  // 1/11（月・成人の日）の月曜の項目。A は自動の振替あり（12/1 から）、B は無し
  const wd = { 月: [{ t: 'A点検', hm: true, hmFrom: '2026-12-01' }, 'B確認'] };
  const pages = { '2027-01-11': {}, '2027-01-12': { wdMvChecks: {} } };
  const c = wdCtx({ wd, pages, hol: HOL });
  const ents = c._clWdEntries(c.CL_CE, '2027-01-11');
  const mv = c._clWdMovedTo(c.CL_CE, '2027-01-11', ents[0]);
  ok(mv && mv.to === '2027-01-12' && !mv.manual, '祝日の月曜の A は次の平日（火）へ自動で移る');
  ok(!c._clWdMovedTo(c.CL_CE, '2027-01-11', ents[1]), '設定の無い B は移らない');
  let s = c._clStatusNs(c.CL_CE, '2027-01-11');
  ok(s.total === 1, '祝日の日は移した A を数えない（B だけ）');
  const mi = c._clWdMovedIn(c.CL_CE, '2027-01-12');
  ok(mi.length === 1 && mi[0].t === 'A点検' && mi[0].from === '2027-01-11', '火曜に A が移ってくる');
  s = c._clStatusNs(c.CL_CE, '2027-01-12');
  ok(s.total === 1 && s.done === 0, '火曜は移ってきた A を1件として数える');
  pages['2027-01-12'].wdMvChecks[mi[0].key] = true;
  s = c._clStatusNs(c.CL_CE, '2027-01-12');
  ok(s.done === 1, '移ってきた A のチェックは wdMvChecks で数える');
  // 設定前の祝日には効かない
  const c2 = wdCtx({ wd: { 月: [{ t: 'A点検', hm: true, hmFrom: '2027-02-01' }] }, pages: { '2027-01-11': {} }, hol: HOL });
  ok(!c2._clWdMovedTo(c2.CL_CE, '2027-01-11', c2._clWdEntries(c2.CL_CE, '2027-01-11')[0]), '設定した日より前の祝日には効かない');
}
{
  // 手動の振替：1/6（水）の C を 1/8（金）へ。手動は自動より優先
  const wd = { 水: ['C清掃'], 月: [{ t: 'A点検', hm: true, hmFrom: '2026-12-01' }] };
  const pages = {
    '2027-01-06': { wdMoves: { 'C清掃': { to: '2027-01-08', t: 'C清掃' } } }, '2027-01-08': {},
    '2027-01-11': { wdMoves: { 'A点検': { to: '2027-01-13', t: 'A点検' } } }, '2027-01-12': {}, '2027-01-13': {}
  };
  const c = wdCtx({ wd, pages, hol: HOL });
  ok(c._clWdMovedTo(c.CL_CE, '2027-01-06', { t: 'C清掃', it: 'C清掃' }).to === '2027-01-08', '手動で金曜へ移した');
  ok(c._clStatusNs(c.CL_CE, '2027-01-06').total === 0, '元の日では数えない');
  ok(c._clWdMovedIn(c.CL_CE, '2027-01-08').length === 1, '金曜に移ってくる');
  ok(c._clWdMovedIn(c.CL_CE, '2027-01-12').length === 0, '手動の行き先がある祝日の項目は、自動の行き先（火）には来ない');
  const m13 = c._clWdMovedIn(c.CL_CE, '2027-01-13');
  ok(m13.length === 1 && m13[0].manual, '手動の行き先（水）に来る');
}

{
  // 勤務表の取り込み：上段の「OC 準×」は OC、「OC×」「OC準×」などは OC と読まない
  const m = /if \((\/\^OC.*?\/)\.test\(ocVal\)\)/.exec(html); ok(!!m, '取り込みの OC の判定が見つかる');
  const re = vm.runInNewContext(m[1]);
  ['OC', 'OC 準×', 'OC 早', 'OC 準×宿×'].forEach(x => ok(re.test(x), x + ' は OC と読む'));
  ['OC×', 'OC準×', '準OC×', 'OC ×', 'OC×準×', 'OC× 早', 'OCT', 'OC 5/2', ''].forEach(x => ok(!re.test(x), x + ' は OC と読まない'));
}
console.log('✓ 勤務希望の決まり・曜日別業務の振替：' + pass + '件');
