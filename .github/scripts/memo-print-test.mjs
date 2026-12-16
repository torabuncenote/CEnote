// 申し送りの警告と印刷範囲の回帰試験。外部接続や追加パッケージは不要。
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const html = readFileSync(new URL('../../index.html',import.meta.url),'utf8');
const listeners = {}, nodes = {}, day = '2026-12-15', sent = [];
const ctx = vm.createContext({
  document:{getElementById:id=>nodes[id]}, currentUser:{uid:'preview'}, curDs:day, _viewMode:'ce',
  _memoSending:{}, _memoReplyMediaBuf:{}, can:()=>true, writeLog(){}, toast(){}, ico:()=>'', escH:x=>x,
  detectPHI:()=>({red:[], yellow:['かくにん']}),
  _doPostMemoReply:(...args)=>sent.push(args),
  renderOpsSummary(){},renderOCSummary(){},renderHdSummary(){},fmtJ:x=>x,
});
function load(a,b){
  const start = html.indexOf(a), end = html.indexOf(b,start+1);
  assert.ok(start>0 && end>start,a);
  vm.runInContext(html.slice(start,end),ctx);
}
load('function initPHIGuard()', '/* ===== 申し送りの編集');
load('function phiHasBlock(', '/* ===== テキストエリアの自動リサイズ');
load('function memoConfirmedAction(', 'function saveMemoEdit(');
load('function postMemoReply(', 'function _doPostMemoReply(');
nodes.main = {addEventListener:(event,fn)=>listeners[event]=fn};
nodes['modal-phi'] = {classList:{add(){},remove(){}}};
nodes['phi-actions'] = {}; nodes['phi-body'] = {};
ctx.initPHIGuard();
const reply = nodes['mp-ri-a'] = {
  id:'mp-ri-a', tagName:'TEXTAREA', value:'へんしん', matches:s=>s.includes('textarea.mp-ri'),
  hasAttribute:()=>false, getAttribute:()=>'', focus(){}
};
// ブラウザでは欄から離れる処理がボタンのクリックより先に走る。
listeners.focusout({target:reply});
assert.equal(ctx._phiCtx,null);
ctx.postMemoReply(day,'a');
assert.match(nodes['phi-actions'].innerHTML,/確認して送信/);
assert.equal(sent.length,0);
ctx.phiPopupProceed(); ctx.phiPopupProceed();
assert.deepEqual(sent,[[day,'a','へんしん']]);
ctx.postMemoReply(day,'a'); ctx.phiPopupFix();
assert.equal(reply.value,'へんしん');
ctx.postMemoReply(day,'a'); reply.value='へんこう'; ctx.phiPopupProceed();
ctx.postMemoReply(day,'a'); ctx.curDs='2026-12-16'; ctx.phiPopupProceed(); ctx.curDs=day;
ctx.detectPHI=()=>({red:['氏名'],yellow:[]});
ctx.postMemoReply(day,'a');
assert.doesNotMatch(nodes['phi-actions'].innerHTML,/phiPopupProceed/);
ctx.phiPopupProceed();
assert.equal(sent.length,1);
listeners.focusout({target:{...reply,matches:()=>false}});
assert.equal(ctx._phiCtx.mode,'field','通常欄の警告を維持');
console.log('警告の確認、二重送信防止、修正、入力変更、送信禁止 OK');

load('function printTarget()', 'function printOpsScope()');
load('function sumRange()', '/* 期間内で実際に連絡表');
load('function applySumRange(', '/* 期間切替のコントロール');
Object.assign(ctx,{curTab:'sum', _curSumTab:'oc', _curSubTab:'at', _sumMode:'range'});
assert.equal(ctx.printTarget(),'oc');
ctx.curTab='assign';assert.equal(ctx.printTarget(),'at');
ctx.curTab='cal';assert.equal(ctx.printTarget(),'day');
nodes['paper-prev-frame']={}; assert.equal(ctx.printTarget(),'paper');
nodes['oc-sum-from']={value:'2027-01-02'};
nodes['oc-sum-to']={value:day};
ctx.applySumRange('oc');
const range=ctx.sumRange();
assert.equal(range.from,day);
assert.equal(range.to,'2027-01-02');
assert.equal(ctx.sumDayLabel(range.to,range),'2027/1/2');
nodes['oc-sum-to'].value='';
ctx.applySumRange('oc');
assert.equal(ctx.sumRange().from,day,'片方だけ空のときに適用済みの期間を失わない');
console.log('集計、担当、連絡表、災害用の印刷対象と年をまたぐ逆順の集計 OK');
