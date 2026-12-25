import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {accepts,bundle,windowEnd,reminders,tick,digest} from '../../push-worker/index.mjs';
const html=readFileSync('index.html','utf8').replace(/(var PUSH_PUBLIC_KEY = ')[^']*/,'$1');
const ctx=vm.createContext({navigator:{},HD_DAY_CODES:['M'],HD_SHIFT_TIME_DEF:{'遅1':{s:'11:00',e:'19:45'},'遅2':{s:'13:00',e:'21:30'}},isAdmin:false,devOn:()=>false,pageSig:JSON.stringify,D:{stfLinks:{a:'u'}}});
vm.runInContext(html.slice(html.indexOf("var PUSH_PUBLIC_KEY ="),html.indexOf('/* Web Push の設定欄')),ctx);
const kinds=ctx.PUSH_GROUPS.flatMap(g=>g.slice(1).map(i=>i[0]));
assert.equal(new Set(kinds).size,18);
assert.equal(ctx.pushDefaults().length,12);
assert.equal(ctx.pushDayCode({oc:true}),'oc');
assert.equal(ctx.pushDayCode({oc:true,shift:'CE'}),'work');
assert.equal(ctx.pushDayCode({hd:'night'}),'night');
assert.equal(ctx.pushDayCode({}),'');
assert.equal(ctx.pushOff({placement:{people:{a:{spot:'off'}}}},{a:'u'}).u,true);
assert.equal(ctx.pushDiff({'pages/2026-12-21/duties':{a:'a'}},null,{})[0][0],'duty');
assert.equal(ctx.pushDiff({shift:{'2026-12':{a:{1:{shift:'CE'}}}}},null,{})[0][0],'shift');
const day=86400000,now=Date.parse('2026-12-21T07:30:00+09:00');
const p={mode:'pick',items:kinds,end:'17:30',always:false,oc:false,since:1};
for(const [shift,from,to,times] of [
  [{shift:'準'},'13:45','22:45'],[{shift:'遅1'},'10:30','19:45'],
  [{shift:'分遅2'},'12:30','21:30'],[{nd:true},'07:30','17:30'],
  [{shift:'遅2'},'11:45','20:30',{'遅2':{s:'12:15',e:'20:30'}}]
]){
  const shiftData={'2026-12':{a:{21:shift}}};
  const code=ctx.pushCalendar(shiftData,{a:'u'},times)['2026-12-21'].u;
  const at=t=>Date.parse('2026-12-21T'+t+':00+09:00');
  assert.deepEqual(Array.from(ctx.pushHours(code,p)),[from,to]);
  assert.equal(windowEnd(p,at(from)-1,code),0);
  assert.equal(windowEnd(p,at(from),code),at(to));
  assert.equal(windowEnd(p,at(to)-1,code),at(to));
  assert.equal(windowEnd(p,at(to),code),0);
  assert.equal(windowEnd(p,at(from),code,true),0);
  const view={shift:shiftData,hdShiftTimes:times,stfLinks:{a:'u'}};
  assert(ctx.pushWindowText(view,'u',p,at(from)-1).includes(from.replace(/^0/,'')));
  assert(ctx.pushWindowText(view,'u',p,at(from)).includes(to));
}
{
  const d={stfLinks:{a:'u'},shift:{'2026-12':{a:{31:{shift:'CE'}}},'2027-01':{a:{1:{oc:true},2:{nd:true},3:{hd:'day'}}}},pages:{}};
  const at=(time,patch={})=>ctx.pushWindowText(d,'u',{...p,...patch},Date.parse('2026-12-31T'+time+':00+09:00'));
  assert.match(at('07:29'),/今日 7:30/);
  assert.match(at('07:30'),/受信時間内/);
  assert.match(at('17:29'),/受信時間内/);
  assert.match(at('17:30'),/01\/02 7:30/);
  assert.match(at('17:30',{oc:true}),/01\/01 7:30/);
  d.pages['2027-01-02']={offFrom:{a:true}};
  assert.match(at('18:00'),/01\/03 7:30/);
  delete d.shift['2027-01'];
  assert.match(at('18:00'),/未定/);
  d.stfLinks.b='u';
  assert.match(at('09:00'),/保留/);
  assert.match(at('09:00',{always:true}),/いつでも/);
  assert.match(at('09:00',{mode:'off'}),/停止/);
}
for(const kind of kinds)assert(accepts(p,{kind,to:'u',ts:now},'u',true,true),kind);
const e={kind:'board',to:'all',by:'v',ts:now-10,ref:'b'};
assert(!accepts({...p,mode:'off'},e,'u'));
assert(!accepts({...p,items:['reply']},e,'u'));
assert(!accepts(p,e,'v'));
for(const kind of ['feedback','approval','oc'])assert(!accepts(p,{...e,kind},'u',false,false));
assert(!windowEnd(p,now-1,'work'));
assert(windowEnd(p,now,'work'));
assert(!windowEnd(p,now+10*3600000,'work'));
assert(!windowEnd(p,now,'work',true));
assert(!windowEnd(p,now,'oc'));
assert(!windowEnd(p,now));
assert(windowEnd({...p,oc:true},now,'oc'));
assert(windowEnd({...p,always:true},now-1));
assert.equal(bundle([['a',e],['b',{...e,ts:now}]]).length,1);
assert.equal(bundle([['a',{...e,kind:'memo'}],['b',{...e,kind:'mention'}]]).length,1);
assert.equal(reminders(now,{'2027-01':'2026-12-22'},{} )['dl_2027-01'].to,'all');
const state={pushPrefs:{u:p},access:{u:true,v:true},pushDevices:{u:{a:'x',b:'y'}},pushCalendar:{'2026-12-21':{u:'work'}},board:{b:{ts:now-100}},pushEvents:{a:{...e,ts:now-day},b:{...e,kind:'memo',ts:now-day}},data:{shiftReqCfg:{deadlines:{'2027-01':'2026-12-22'}}}};
let ts=now-day;
const sent=[],sentKinds=[];
const api={left:()=>46,async db(path,patch){
  if(patch){
    for(const [key,v] of Object.entries(patch)){
      const parts=key.split('/'),leaf=parts.pop(),o=parts.reduce((o,x)=>o[x]??={},state);
      if(v===null)delete o[leaf];else o[leaf]=v;
    }return;
  }
  if(path.startsWith('pushWake?'))return Object.fromEntries(Object.entries(state.pushWake||{}).filter(([,at])=>at<=ts));
  return structuredClone(path.split('?')[0].split('/').reduce((o,k)=>o?.[k],state));
},async send(token,id,n,end,text){sent.push([id,n]);sentKinds.push(text.kinds);return sent.length===2?'retry':'ok';}};
await tick(api,ts);assert.equal(sent.length,0);
ts=now-1;await tick(api,ts);assert.equal(sent.length,0);
ts=now;await tick(api,ts);assert.deepEqual(sent,[['a',3],['b',3]]);
assert.deepEqual(sentKinds,['board:1,memo:1,deadline:1','board:1,memo:1,deadline:1']);
ts+=60000;await tick(api,ts);assert.deepEqual(sent.at(-1),['b',3]);assert.equal(sent.length,3);
ts+=60000;await tick(api,ts);assert.equal(sent.length,3);
state.board.b.reads={u:{ts}};
state.pushEvents={c:e,d:{...e,kind:'task',ref:'t'},f:{...e,kind:'supreq',note:'n'}};
state.tasks={t:{status:'done'}};state.notifications={u:{n:{read:true}}};
await tick(api,ts);assert.equal(sent.length,3);
state.pushEvents={g:{...e,kind:'memo'}};state.pushOff={'2026-12-21':{u:true}};
await tick(api,ts);assert.equal(sent.length,3);
state.access.u=false;ts+=day;await tick(api,ts);assert.equal(sent.length,3);assert(!state.pushDevices.u);
{
  const date='2026-12-23';
  state.access.u=true;state.pushDevices.u={a:'x'};state.pushCalendar[date]={u:'night'};
  ts=Date.parse(date+'T07:30:00+09:00');
  const opening=Date.parse(date+'T13:45:00+09:00');
  state.pushEvents={n:{kind:'memo',to:'u',by:'v',ts:ts-1}};
  await tick(api,ts);assert.equal(state.pushWake.u,opening);
  ts=opening-1;await tick(api,ts);assert.equal(sent.length,3);
  ts=opening;await tick(api,ts);assert.equal(sent.length,4);
  assert.deepEqual(sent.at(-1),['a',1]);
  ts+=60000;await tick(api,ts);assert.equal(sent.length,4);
  console.log('準夜勤・遅1・遅2・マスタ変更・宿直の境界と13:45の保留解除 OK');
}
console.log('通知18項目・おすすめ11件と特殊治療・勤務/欠勤・前日・既読・まとめ・端末別再送・権限失効 OK');

// Browser-side enrollment and Service Worker with test doubles only.
const writes=[];
let permissions=0,detached=0,made=0;
const mockMessaging={isSupported:()=>true,getToken:async()=> 'test',deleteToken:async()=>detached++};
const store=new Map();
Object.assign(ctx,{
  PUSH_PUBLIC_KEY:'test',FB_ON:true,_fbConnected:true,_offlineMode:false,
  currentUser:{uid:'u'},mstPreview:()=>false,
  TextEncoder,crypto:{randomUUID:()=>made++?'device'+made:'device',subtle:crypto.subtle},firebase:{messaging:Object.assign(()=>mockMessaging,{isSupported:()=>true}),database:{ServerValue:{TIMESTAMP:1}}},
  fbDB:{ref:()=>({update:async v=>writes.push(v)})},
  localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},
  caches:{open:async()=>({put:async()=>{}}),delete:async()=>{}},
  window:{Notification:{}},Notification:{requestPermission:async()=>{permissions++;return 'granted';}},
  Response,setTimeout:()=>{},navigator:{serviceWorker:{ready:Promise.resolve({})}}
});
await ctx.pushSave({...p},true,{},true);
assert.equal(permissions,1);assert.equal(writes[0]['pushDevices/u/device'],'test');
await ctx.pushSave({...p,mode:'off'},true);
assert.equal(permissions,1);assert.equal(writes[1]['pushDevices/u'],null);
assert.equal(detached,1);assert(!ctx.pushDevice());
// 届いた通知は必ず表示する（表示しないと iPhone が許可を取り消す）。
let binding='a',cacheFails=false,windows=[];
const shown=[],posted=[],handlers={};
const sw=readFileSync('sw.js','utf8');
assert(!/onBackgroundMessage|importScripts\(/.test(sw));
const sc={URL,Date,clients:{matchAll:async()=>windows},
  caches:{open:async()=>{if(cacheFails)throw Error('cache');return {match:async()=>binding&&({text:async()=>binding})};}},
  self:{registration:{scope:'https://example.invalid/app/',showNotification:async(title,opt)=>shown.push(opt)},addEventListener:(k,f)=>handlers[k]=f}};
vm.runInNewContext(sw,sc);
const receive=async json=>{
  let wait;const before=shown.length;
  handlers.push({data:json&&{json},waitUntil:p=>wait=p});
  await wait;assert.equal(shown.length,before+1);
  assert(!JSON.stringify(shown).includes('ひみつ'));
  return shown.at(-1).body;
};
const plain='新しいお知らせがあります。',payload={data:{device:'a',until:String(Date.now()+60000),count:'2'},notification:{body:'ひみつ'}};
assert.equal(await receive(()=>payload),'新しいお知らせが2件あります。');assert.equal(posted.length,0);
windows=['visible','hidden'].map(v=>({visibilityState:v,postMessage:m=>posted.push(v+m)}));
assert.equal(await receive(()=>payload),'新しいお知らせが2件あります。');
assert.deepEqual(posted,['visiblecenote-push:新しいお知らせが2件あります。']);
// 種類が付いていれば「種類 N件」を1行ずつ。照合外・期限切れでは出さない。知らない記号は捨てる。
assert.deepEqual(digest(['taskc','board','board'].map(kind=>({kind}))),{kinds:'board:2,taskc:1'});
assert.deepEqual(digest([{kind:'treatment',tx:{a:'added',d:'2026-12-25',t:'PMX',ti:'0'}},{kind:'treatment',tx:{a:'ひみつ'}},{kind:'treatment'},{kind:'board',tx:{a:'added',d:'2026-12-25',t:'PMX'}}]),{kinds:'board:1,treatment:3',tx:'added|2026-12-25||PMX'});
payload.data.kinds='board:2,taskc:1,constructor:1,ひみつ:1,xx:3';
assert.equal(await receive(()=>payload),'掲示板の新しい投稿 2件\nタスクへのコメント 1件');
payload.data.kinds='board:2,reply:1,task:1,duty:1,shift:2';
assert.equal(await receive(()=>payload),'掲示板の新しい投稿 2件\n自分の投稿への返信 1件\n新しいタスクの割り当て 1件\nほか 3件');
payload.data.kinds='ひみつ';assert.equal(await receive(()=>payload),'新しいお知らせが2件あります。');
for(const k of kinds){payload.data.kinds=k+':1';assert.match(await receive(()=>payload),/^(?!新しいお知らせ).+ 1件$/,k);}
// 特殊治療は日付・治療名・操作を先頭に出す。形の違うものは件数だけ
payload.data.kinds='board:2,treatment:4';payload.data.tx='added|2026-12-25||PMX,deleted|2026-01-05|CRRT|,changed|2026-12-25|PMX|CART,ひみつ';
assert.equal(await receive(()=>payload),'特殊治療 12/25 PMX を追加\n特殊治療 1/5 CRRT を削除\n特殊治療 12/25 PMX → CART に変更\nほか 3件');
payload.data.kinds='treatment:1';payload.data.tx='added|2026-12-25||PMX';assert.equal(await receive(()=>payload),'特殊治療 12/25 PMX を追加');
payload.data.tx='added|2026-12-25||';assert.equal(await receive(()=>payload),'特殊治療の変更 1件');
payload.data.kinds='board:1';payload.data.tx='added|2026-12-25||PMX';assert.equal(await receive(()=>payload),'掲示板の新しい投稿 1件');
delete payload.data.tx;
assert.equal(ctx.pushTreatLabel({a:'changed',d:'2026-12-25',f:'PMX',t:'CART'}),'特殊治療 12/25 PMX → CART に変更');
assert(shown.every(o=>!o.tag));
binding='b';assert.equal(await receive(()=>payload),plain);
binding=null;assert.equal(await receive(()=>payload),plain);
binding='a';payload.data.until='0';assert.equal(await receive(()=>payload),plain);
cacheFails=true;assert.equal(await receive(()=>payload),plain);
assert.equal(await receive(()=>{throw Error('json');}),plain);
assert.equal(await receive(null),plain);
console.log('許可操作・全端末停止・受信時は必ず表示・照合外は件数なし・本文非表示 OK');

let signouts=0,unregistrations=0;
ctx.firebase.auth=()=>({signOut:async()=>signouts++});
ctx.fbDB.ref=()=>({update:async v=>writes.push(v),remove:async()=>unregistrations++});
await ctx.pushSave({...p},true,{},true);
assert(ctx.pushPersonal());assert(!('personal' in writes.at(-1)['pushPrefs/u']));
await ctx.pushLogout(true);
assert.equal(signouts,1);assert.equal(unregistrations,0);assert(ctx.pushKept());
await ctx.pushCheckOwner('u');assert(ctx.pushPersonal());assert(!ctx.pushKept());
await ctx.pushLogout();
assert.equal(unregistrations,1);assert(!ctx.pushDevice());
// 共有端末では登録できない（何も書かない）。以前に共有として登録した端末は、自動ログアウトで外れる
{const n=writes.length;await assert.rejects(ctx.pushSave({...p},true,{},false),e=>/共有PC/.test(e.userMessage));assert.equal(writes.length,n);assert(!ctx.pushDevice());}
await ctx.pushSave({...p},true,{},true);store.delete('ce2_push_personal');
await ctx.pushLogout(true);assert.equal(unregistrations,2);assert(!ctx.pushDevice());
await ctx.pushSave({...p},true,{},true);
await ctx.pushLogout(true);await ctx.pushCheckOwner('other');assert(!ctx.pushDevice());
assert.equal(signouts,4);
// 解除後に同じ人が登録し直しても番号は増えない。別の人には別の番号
await ctx.pushSave({...p},true,{},true);
assert.equal(ctx.pushDevice(),'device');assert.equal(made,1);
await ctx.pushDetach();ctx.currentUser={uid:'other'};
await ctx.pushSave({...p},true,{},true);assert.equal(ctx.pushDevice(),'device2');
console.log('専用端末の自動ログアウト後の継続・手動解除・共有端末の解除・別アカウントへの切替 OK');
// アプリを閉じて開き直すとログインが切れて始まる。自分専用なら番号も受信も残り、共有なら外れる
{
  ctx.currentUser=null;ctx._messaging=null;
  const id=ctx.pushDevice();ctx.pushSignedOut();
  assert.equal(ctx.pushDevice(),id);assert(ctx.pushKept());
  await ctx.pushCheckOwner('other');assert.equal(ctx.pushDevice(),id);assert(!ctx.pushKept());
  let off=0;ctx.navigator.serviceWorker.getRegistration=async()=>({pushManager:{getSubscription:async()=>({unsubscribe:async()=>off++})}});
  store.delete('ce2_push_personal');ctx._messaging=null;ctx.pushSignedOut();
  await new Promise(r=>setImmediate(r));
  assert(!ctx.pushDevice());assert.equal(off,1);
  assert(/if \(!user\) \{[\s\S]{0,600}pushSignedOut\(\);/.test(html));
  console.log('閉じて開き直した後の継続（自分専用）と解除（共有） OK');
}
