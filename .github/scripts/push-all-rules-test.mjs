// 全員版を、架空の職員・本番と同じルール・本物のアプリと配信のコードで通す。エミュレーター専用（本番へは送らない）。
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {remote,tick} from '../../push-worker/index.mjs';
const ns='demo-cenote-all',B='http://127.0.0.1:9477/',raw=globalThis.fetch;
const b64=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
const token=u=>b64({alg:'none',typ:'JWT'})+'.'+b64({sub:u,user_id:u,iat:Math.floor(Date.now()/1000),exp:Math.floor(Date.now()/1000)+3600,aud:ns,iss:'https://securetoken.google.com/'+ns,firebase:{sign_in_provider:'password'}})+'.';
async function call(uid,method,path,value){
  const r=await raw(B+path.replace(/^\//,'')+'.json?ns='+ns+(uid==='root'?'':'&auth='+token(uid)),{method,headers:uid==='root'?{Authorization:'Bearer owner'}:{},body:value===undefined?undefined:JSON.stringify(value)});
  const v=await r.json();
  if(!r.ok)throw Object.assign(Error(method+' '+path+' '+r.status),{code:'PERMISSION_DENIED'});
  return v;
}
const denied=p=>assert.rejects(p,e=>e.code==='PERMISSION_DENIED');
const html=readFileSync('index.html','utf8').replace(/(var PUSH_PUBLIC_KEY = ')[^']*/,'$1'),failures=[];
let jobs=[];
const D={};
function app(uid,admin){
  const track=p=>{jobs.push(p.then(()=>{},()=>{}));return p.catch(e=>{failures.push(uid+' '+e.message);throw e;});};
  const ref=(p='')=>({
    update:v=>track(call(uid,'PATCH',p,v)),set:v=>track(call(uid,'PUT',p,v)),remove:()=>track(call(uid,'DELETE',p)),
    push(v){const key='k'+Math.random().toString(36).slice(2);return v===undefined?ref(p+'/'+key):ref(p+'/'+key).set(v);},
    child:c=>ref(p+'/'+c),
    once:()=>track(call(uid,'GET',p)).then(v=>({val:()=>v,exists:()=>v!==null,forEach:f=>Object.entries(v||{}).forEach(([key,x])=>f({key,val:()=>x}))}))
  });
  const store=new Map();
  const c=vm.createContext({navigator:{},console,TextEncoder,crypto,location:{hash:''},HD_DAY_CODES:['M'],HD_SHIFT_TIME_DEF:{},APP_CHANGELOG:[],APP_SEQ:1,
    currentUser:{uid},FB_ON:true,_offlineMode:false,mstPreview:()=>false,adminLike:()=>admin,isAdmin:admin,pageSig:JSON.stringify,D,
    normArr:v=>Array.isArray(v)?v:Object.values(v||{}),taskAssignees:t=>t.assignees||[],
    localStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)},
    firebase:{database:{ServerValue:{TIMESTAMP:{'.sv':'timestamp'}}}},fbDB:{ref}});
  vm.runInContext(html.slice(html.indexOf('var PUSH_PUBLIC_KEY ='),html.indexOf('/* Web Push の設定欄')),c);
  c.PUSH_PUBLIC_KEY='test';c._pushBase={};
  return c;
}
const settle=async()=>{for(let i=0;i<20;i++){await new Promise(r=>setTimeout(r,15));await Promise.all(jobs);}jobs=[];};
// 架空の職員19人。s18 は今日の勤務登録がなく「出勤日のみ」
const staff=Array.from({length:19},(_,i)=>'s'+i),ds=new Date(Date.now()+32400000).toISOString().slice(0,10),dev=i=>'12345678-0000-4000-8000-'+String(i).padStart(12,'0');
Object.assign(D,{stfLinks:Object.fromEntries(staff.map(s=>['名'+s,s])),shift:{[ds.slice(0,7)]:{'名s1':{[+ds.slice(8)]:{shift:'CE'}}}},pages:{[ds]:{duties:{x:'名s5'}}},
  hdTreatments:['PMX','CRRT'],emailjsCfg:{hdTreatNotify:{enabled:true,recipientUids:['s1','s2','s6']}}});
await call('root','PUT','.settings/rules',JSON.parse(readFileSync('database.rules.json','utf8')));
await call('root','PUT','',{admins:{boss:true},access:Object.fromEntries(staff.map(s=>[s,true])),data:D,users:{s1:{email:'x'}},
  pushControl:{enabled:true,bot:'bot'},feedback:{f1:{uid:'s1',text:'ひみつ',ts:1}},logs:{a:1}});
for(const [i,s] of staff.entries()){
  await call(s,'PATCH','',{['pushDevices/'+s+'/'+dev(i)]:'token-'+s,['pushRefresh/'+s]:{'.sv':'timestamp'},
    ['pushPrefs/'+s]:{mode:'all',always:s!=='s18',oc:false,end:'17:30',since:{'.sv':'timestamp'}}});
}
await call('s0','PUT','pushDevices/s0/'+dev(99),'token-gone');
// 管理者の初回準備
app('boss',true).pushInitial();await settle();
assert.equal((await call('root','GET','pushCalendar/'+ds)).s1,'work');
// 掲示板（s3）・担当変更（s4 が s5 を外す）・特殊治療（s6 が PMX を追加）
await call('s3','PUT','board/p1',{uid:'s3',text:'ひみつ',ts:{'.sv':'timestamp'}});
app('s3',false).pushEvent('board','all','p1');
const s4=app('s4',false);s4._pushBase={['pages/'+ds+'/duties']:JSON.stringify(D.pages[ds].duties)};
D.pages[ds].duties={x:'名s7'};await s4.pushWrite({duties:D.pages[ds].duties},ds);
app('s6',false).pushTreatment(ds,'added','hdtm_a',{from:'',to:'PMX'});
await settle();
assert.deepEqual(failures,[]);
// 配信。Cloudflare の代わりに同じ関数を回し、送信先（FCM）だけ偽物にする
const sent=[];let requests=0,most=0,ticks=0,clock=Date.now();
globalThis.fetch=async(url,o)=>{
  requests++;const u=new URL(url);
  if(u.hostname==='fcm.googleapis.com'){
    assert.equal(o.headers.Authorization,'Bearer fcm');const m=JSON.parse(o.body).message;assert(!o.body.includes('ひみつ')&&!o.body.includes('名s'));
    if(m.token==='token-gone')return new Response(JSON.stringify({error:{details:[{errorCode:'UNREGISTERED'}]}}),{status:404});
    sent.push(m);return new Response('{}');
  }
  assert.equal(u.searchParams.get('auth'),token0);assert(!o.headers.Authorization);
  u.searchParams.set('ns',ns);return raw(B+u.pathname.slice(1)+u.search,{...o,redirect:'follow'});
};
const token0=token('bot'),env={DATABASE_URL:'https://demo-cenote-all.firebaseio.com',PROJECT_ID:'demo'};
const run=async()=>{const api=remote(env,token0,'fcm');await call('root','PUT','pushLease',null);requests=0;assert(await api.lock(clock));await tick(api,clock);most=Math.max(most,requests);ticks++;clock+=60000;};
try{
  do await run(); while(ticks<12&&Object.values(await call('root','GET','pushWake')||{}).some(at=>at<=clock));
  const by={};for(const m of sent)(by[m.token]??=[]).push(m.data);
  for(const s of staff){
    const got=by['token-'+s]||[];
    if(s==='s3'){assert.equal(got.length,0,'自分の投稿は届かない');continue;}
    if(s==='s18'){assert.equal(got.length,0,'勤務登録のない人は保留');continue;}
    assert.equal(got.length,1,s+' に1通');
  }
  assert.equal(by['token-s8'][0].kinds,'board:1');
  assert.equal(by['token-s5'][0].kinds,'board:1,duty:1');assert.equal(by['token-s7'][0].kinds,'board:1,duty:1');
  for(const s of ['s1','s2'])assert.equal(by['token-'+s][0].tx,'added|'+ds+'||PMX');
  assert(!by['token-s6'][0].tx);assert(!JSON.stringify(await call('root','GET','pushInbox')).includes('slot'));assert(!by['token-s8'][0].tx);
  assert.deepEqual(Object.keys(await call('root','GET','pushDevices/s0')),[dev(0)],'使えない端末は外れる');
  const n=sent.length;await run();assert.equal(sent.length,n,'同じ通知は二度送らない');
  assert(most<=48,'1回の通信 '+most);
  console.log('全員版：職員19人・掲示板と担当と特殊治療・本人除外・保留・二重なし OK（'+ (ticks-1) +'回＝約'+(ticks-1)+'分で配り終え、1回の通信は最大'+most+'回）');
  // 専用アカウントは通知に要る場所だけ
  for(const p of ['','data','data/pages','data/shift','board','board/p1','board/p1/text','users','feedback','feedback/f1','feedback/f1/text','logs','notifications/s1','tasks','pushControl','pilotControl'])await denied(call('bot','GET',p));
  for(const [p,v] of [['data/x',1],['board/p1/text','x'],['pushPrefs/s1/mode','off'],['access/bot',true],['admins/bot',true],['pushDevices/s1/'+dev(1),'x'],['pushEvents/z',{kind:'duty',to:'s1',by:'bot',ts:{'.sv':'timestamp'}}],['pushControl/enabled',true]])await denied(call('bot','PUT',p,v));
  // 職員どうしの境界と、通知に載せる文字の形
  for(const p of ['pushDevices/s2','pushPrefs/s2','pushInbox/s2','pushEvents','pushWake','pushCalendar'])await denied(call('s1','GET',p));
  const ev=(o)=>call('s1','PUT','pushEvents/t'+Math.random().toString(36).slice(2),{kind:'treatment',to:'s2',slot:'1',by:'s1',ts:{'.sv':'timestamp'},...o});
  const d='2026-12-25',ok={a:'added',d,t:'PMX',ti:'0'};
  for(const o of [{},{tx:ok},{tx:{a:'deleted',d,f:'CRRT',fi:'1'}},{tx:{a:'changed',d,f:'PMX',fi:'0',t:'CRRT',ti:'1'}}])await ev(o);
  // 送信先でない人・位置のずれ・送信先の指定なし
  for(const o of [{to:'s9'},{to:'s9',slot:'9'},{slot:'0'},{slot:null}])await denied(ev({tx:ok,...o}));
  // マスタに無い名前・位置と名前の食い違い・欠け・余計な項目
  for(const tx of ['自由な文',{...ok,t:'自由な文'},{...ok,ti:'1'},{...ok,ti:'9'},{a:'added',d,t:'PMX'},{a:'added',d,ti:'0'},{a:'added',d},{a:'changed',d,t:'PMX',ti:'0'},{...ok,a:'x'},{...ok,d:'自由な文'},{...ok,x:'自由な文'}])await denied(ev({tx}));
  for(const o of [{by:'s2'},{kind:'duty',slot:null,tx:ok},{kind:'duty'},{text:'x'},{to:'all'}])await denied(ev(o));
  // 停止スイッチ
  await call('root','PUT','pushControl/enabled',false);
  for(const p of ['pushEvents','pushDevices/s1','pushInbox/s1','pushPrefs'])await denied(call('bot','GET',p));
  await assert.rejects(tick(remote(env,token0,'fcm'),Date.now()),/database pushEvents/);
  console.log('専用アカウントの範囲外の読み書き拒否・職員どうしの境界・治療名の形・停止スイッチ OK');
}finally{globalThis.fetch=raw;}
