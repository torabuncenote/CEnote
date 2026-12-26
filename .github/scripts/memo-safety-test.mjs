// 実際の関数を切り出し、保存の競合・画面の入れ替わりを再現。実データ・外部接続なし。
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const html=readFileSync(new URL('../../index.html',import.meta.url),'utf8');
const ctx={console,document:{body:{contains:()=>true}},D:{pages:{}},toast(){},safeRenderPage(){},opsRowLog(){}};
vm.createContext(ctx);
function part(a,b){
  const i=html.indexOf(a), j=html.indexOf(b,i+1);
  assert.ok(i>=0&&j>i,a);
  vm.runInContext(html.slice(i,j),ctx);
}
part('function normArr(v)','function memosOf(');
part('function _sigNorm(v)','function openDefaultPage(');
part('function supRowSig(it)', '/* ===== 使用物品のプリセット');
part('function opsRowSnap(', '/* ===== 術式（種別）');
Object.assign(ctx,{opsItemDept:r=>r.dept,opsItemCat:r=>r.cat,opsItemName:r=>r.sel});
for(const scenario of ['removed','reordered','last','unchanged']){
  const items=['a','b'].map(_rid=>({_rid,dept:'あ',cat:'い',sel:'う',sup:[]}));
  const st={base:ctx.opsRowsCopy(items)}, sig=ctx.supRowSig(items[0]);
  const live=structuredClone(items);
  if(scenario==='removed')live.shift();
  if(scenario==='reordered')live.reverse();
  if(scenario==='last')live.length=0;
  ctx.D.pages.day={ops:{ope_items:live}};
  ctx.opsApplyLiveRow('day','ope_items',items,0,sig,{},()=>ctx.opsSaveRows('day','ope_items',items,st),()=>{},it=>{it.sup=['もの']});
  const rows=ctx.D.pages.day.ops.ope_items;
  assert.equal(rows.find(r=>r._rid==='b')?.sup.length||0,0,'別の症例に反映 '+scenario);
  assert.equal(rows.find(r=>r._rid==='a')?.sup.length||0,['reordered','unchanged'].includes(scenario)?1:0,scenario);
}
// まだ未保存の最初の入力欄は決定できる。保存済みの最終行削除とは区別。
const first=[{_rid:'new',sup:[]}];
ctx._opsEmptyRows.add(first[0]);
ctx.D.pages.day={ops:{}};
ctx.opsApplyLiveRow('day','ope_items',first,0,ctx.supRowSig(first[0]),{},
  ()=>ctx.opsSaveRows('day','ope_items',first,{base:[]}),()=>{},it=>{it.sup=['もの']});
assert.equal(ctx.D.pages.day.ops.ope_items[0].sup[0],'もの');
part('var _syncBase = null;', 'var _recentBkTs =');
const pg={checks:{a:true},memos:[{ts:1,text:'あ'}]};
ctx.D={pages:{day:structuredClone(pg)}};
ctx._syncBase=ctx.syncSigMap(ctx.D);
ctx.D.pages.day.checks.b=true;
const diff=ctx.syncTakeDiff();
assert.deepEqual(Object.keys(diff),['pages/day/checks/b'],'チェックだけで申し送りを上書き');
ctx.D.pages.day.memos=[];
assert.equal(ctx.syncTakeDiff()['pages/day/memos'],null);
ctx.D.pages.day.memos=[];
assert.equal(Object.keys(ctx.syncTakeDiff()).length,0);
console.log('症例と保存の競合試験 OK');

// 受信の直前に同じ日に保存待ちのチェックがあっても、他端末の返信を戻さない。
ctx.D={pages:{day:structuredClone(pg)}};
ctx._syncBase=ctx.syncSigMap(ctx.D);
ctx.D.pages.day.checks.b=true;
ctx._savePageQueue={day:true};
ctx.d={pages:{day:structuredClone(pg)}};
ctx.d.pages.day.checks.other=true;
ctx.d.pages.day.memos[0].replies={r:{text:'はい'}};
part('var keepPages = {};','D.stf   = d.stf');
part('_syncBase = syncSigMap(Object.assign({}, D, {pages:d.pages', '/* slot_cathsub');
assert.equal(ctx.D.pages.day.checks.other,true);
assert.equal(ctx.D.pages.day.memos[0].replies.r.text,'はい');
assert.equal(ctx.d.pages.day.checks.b,undefined);
assert.equal(ctx.syncPagePatch('day',ctx.D.pages.day)['checks/b'],true);
assert.deepEqual(Object.keys(ctx.syncTakeDiff()),['pages/day/checks/b']);

// 受信側の配列の穴、明示的な解除、機器記録、担当・メモ、描画時の空欄を区別する。
ctx.D={pages:{day:{checks:[true,null,true],hdChecks:{3:true},devChecks:{a:{x:{ts:1}}},
  ocData:{staff:'あお'},ops:{},dutyChecks:{a:{あ:true}}}}};
ctx._syncBase=ctx.syncSigMap(ctx.D);
const local=ctx.D.pages.day;
local.checks[1]=true;
local.hdChecks[3]=false;
delete local.devChecks.a.x;
local.ocData.note='あした';
local.dutyChecks.a.い=true;
ctx.d={pages:{day:{checks:[false,null,true],hdChecks:{3:true},devChecks:{a:{x:{ts:1},y:{ts:2}}},
  ocData:{staff:'はな'},ops:{ope_items:[{name:'あ'}]},dutyChecks:{a:{う:true}}}}};
const received=structuredClone(ctx.d);
part('var keepPages = {};','D.stf   = d.stf');
part('_syncBase = syncSigMap(Object.assign({}, D, {pages:d.pages', '/* slot_cathsub');
assert.deepEqual(ctx.d,received);
const merged=ctx.D.pages.day;
assert.equal(merged.checks[0],false);
assert.equal(merged.ocData.staff,'はな');
assert.equal(merged.ops.ope_items[0].name,'あ');
assert.equal(merged.devChecks.a.y.ts,2);
assert.equal(merged.dutyChecks.a.う,true);
assert.deepEqual({...ctx.syncPagePatch('day',merged)},{
  'checks/1':true,'hdChecks/3':false,'devChecks/a/x':null,'ocData/note':'あした','dutyChecks/a/い':true
});
ctx._syncBase=ctx.syncSigMap({pages:{day:{}}});
assert.deepEqual({...ctx.syncPagePatch('day',{checks:[null,true],ops:{},ocData:{},memos:[]})},{'checks/1':true});

part('function memoKeyOf(m)', 'function priorUnfinishedMemos(');
part('function memoReplyTarget(job)', 'function memoReplySent(');
part('function memoActionTarget(el)', 'function bindMemoListEvents(');
part('function findMemoByKey(ds, key)', 'function renderMemos(');
let failures=0, successes=0;
Object.assign(ctx,{
  currentUser:{uid:'a'}, _memoSending:{},_offlineMode:false, FB_ON:true, _fbDataLoaded:true,
  _staleApp:false,_fbConnected:true,can:()=>true,curDs:'day',
  memosOf:pg=>pg.memos, renderMemos(){}, memoReplyFailed(){failures++},memoReplySent(){successes++}
});
const key='1_a', job={key,ds:'day',mk:'memos',user:ctx.currentUser};
const reply={ts:22,uid:'a',text:'はい'};
const old={ts:1,uid:'a'}, other={ts:2,uid:'a'};
ctx._memoSending[key]=job;
ctx.D.pages={day:{memos:[other]},next:{memos:[old]}};
const el={getAttribute:k=>k==='data-ds'?'day':key};
assert.ok(!ctx.memoActionTarget(el),'古いボタンで別の投稿を変更');
ctx.D.pages.day.memos.push(old);
assert.equal(ctx.memoActionTarget(el).idx,1);
ctx.D.pages.day.memos.pop();
let path, saved;
ctx.fbDB={ref:p=>({async transaction(fn,_,local){
  path=p;
  assert.equal(local,false);
  const raw=[{...old,replies:{r:{text:'さき'}}}];
  saved=fn(raw);
  return {committed:!!saved};
}})};
const send=async()=>{ctx._finishPostMemoReply(job,reply); await new Promise(resolve=>setImmediate(resolve));};
await send();
assert.equal(path,'/data/pages/next/memos');
assert.equal(saved[0].replies.r.text,'さき');
assert.equal(saved[0].replies.r22_a.text,'はい');
assert.equal(successes,1);
ctx.fbDB={ref:()=>({transaction:async()=>{throw new Error('denied')}})};
await send();
ctx._fbConnected=false;
await send();
assert.equal(failures,2);
assert.equal(successes,1);
assert.equal(old.replies,undefined);
console.log('返信・別日移動・保存失敗・保存待ちの試験 OK');

// チェックの送信中に別の操作が待機。同期受信→別日の全体保存→先の保存完了の順を固定する。
part('var _savePending = false;', '/* /data 直下の項目ごとの書き込み権限');
part('function _doFbWrite(data, attempt, callbacks)', '/* ===== D の一部だけを書く');
part('function trySend(body, ds)','/* 形の壊れた経路だけを捨てて');
ctx.pushWrite=(body,ds)=>ctx.fbDB.ref('/data/pages/'+ds).update(body);
const writes=[];
let releasePage, releaseFull;
Object.assign(ctx,{
  D:{pages:{day:structuredClone(pg),next:{checks:{a:true}}}},
  _fbConnected:true, _saveWriting:false, _recentBkTs:Date.now(), _mstEntries:[],
  APP_SEQ:215,_sessionId:'mock',localStorage:{setItem(){}},setSyncLbl(){},
  sanitizeManualKeys(){},sanitizeEduProgressKeys(){},
  fbDB:{ref:path=>({update(body){writes.push({path,body});return new Promise(r=>{releasePage=r})}})},
  _sendDataUpdate(body){writes.push({path:'/data',body});return new Promise(r=>{releaseFull=r})}
});
ctx._syncBase=ctx.syncSigMap(ctx.D);
ctx.D.pages.day.checks.b=true;
ctx.saveDPage('day');
ctx.D.pages.day.checks.c=true;
ctx.saveDPage('day');
assert.equal(ctx._savePageQueue.day,true);
ctx.d=structuredClone(ctx.D);
delete ctx.d.pages.day.checks.c;
ctx.d.pages.day.checks.other=true;
ctx.d.pages.day.memos[0].replies={r:{text:'はい'}};
part('var keepPages = {};','D.stf   = d.stf');
part('_syncBase = syncSigMap(Object.assign({}, D, {pages:d.pages', '/* slot_cathsub');
ctx.D.pages.next.note='あ';
ctx.saveD();
releasePage(); await new Promise(r=>setImmediate(r));
releaseFull(); await new Promise(r=>setImmediate(r));
assert.equal(writes.length,2);
assert.deepEqual(Object.keys(writes[0].body),['checks/b']);
assert.equal(writes[1].body['pages/day/checks/c'],true);
assert.equal(writes[1].body['pages/next/note'],'あ');
assert.ok(!Object.keys(writes[1].body).some(k=>k.includes('memos')));
assert.equal(ctx.D.pages.day.checks.other,true);
assert.equal(ctx.D.pages.day.memos[0].replies.r.text,'はい');
assert.equal(ctx._savePageWriting || ctx._saveWriting,false);
console.log('日ごとの保存と全体保存の重なり OK');

// 申し送りの新規投稿は、初回読み取り後にほかの投稿が増えても再計算する。
part('function _finishPostMemo(job)', 'function memoPostResult(');
let postResult;
const newPost={ds:'day',user:ctx.currentUser,mk:'memos',entry:{uid:'a',ts:3,text:'う'}};
Object.assign(ctx,{_memoPosting:newPost,memoPostResult(job,ok){postResult=ok;}});
ctx.fbDB={ref(path){
  assert.equal(path,'/data/pages/day/memos');
  return {transaction(fn,cb,local){
    assert.equal(local,false);
    assert.equal(fn(null).length,1);
    const earlier={uid:'b',ts:1,text:'あ',replies:{r:{text:'い'}}};
    assert.deepEqual([...fn({2:earlier})],[earlier,newPost.entry]);
    assert.equal(fn([newPost.entry]),undefined);
    return Promise.resolve({committed:true});
  }};
}};
ctx._finishPostMemo(newPost);
await new Promise(r=>setImmediate(r));
assert.equal(postResult,true);
ctx.fbDB={ref:()=>({transaction:()=>Promise.reject(new Error('denied'))})};
ctx._finishPostMemo(newPost);
await new Promise(r=>setImmediate(r));
assert.equal(postResult,false);
console.log('新規投稿の再計算と保存失敗 OK');
