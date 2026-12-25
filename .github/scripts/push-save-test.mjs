// 業務の保存と通知側の書き込みが切り離されていること。通知側がどう失敗しても保存は成功のまま。
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const html=readFileSync('index.html','utf8').replace(/(var PUSH_PUBLIC_KEY = ')[^']*/,'$1');
const ds='2026-12-23',settle=()=>new Promise(r=>setTimeout(r,10));
function setup(){
  const log=[],mode={save:'ok',side:'ok'};
  const act=(how,path,v)=>{
    log.push([path,v]);
    if(how==='throw')throw Error('sync');
    return how==='deny'?Promise.reject(Object.assign(Error('denied'),{code:'PERMISSION_DENIED'})):Promise.resolve();
  };
  const c=vm.createContext({
    navigator:{},console:{warn(){}},TextEncoder,crypto,HD_DAY_CODES:['M'],HD_SHIFT_TIME_DEF:{},APP_CHANGELOG:[],
    currentUser:{uid:'me'},FB_ON:true,_offlineMode:false,mstPreview:()=>false,adminLike:()=>true,pageSig:JSON.stringify,
    D:{stfLinks:{a:'u'},shift:{'2026-12':{a:{23:{shift:'CE'}}}},pages:{[ds]:{duties:{x:'a'},offFrom:{a:true}}}},
    firebase:{database:{ServerValue:{TIMESTAMP:1}}},
    fbDB:{ref:(p='')=>({update:v=>act(p.startsWith('/data')?mode.save:mode.side,p,v),push:()=>({}),
      ...(p==='pushEvents'?{push:v=>act(mode.side,p,v)}:{})})}
  });
  vm.runInContext(html.slice(html.indexOf('var PUSH_PUBLIC_KEY ='),html.indexOf('/* Web Push の設定欄')),c);
  c.PUSH_PUBLIC_KEY='test';c._pushBase={};
  return {c,log,mode};
}
const body={duties:{x:'a'}};
// 成功時：業務だけを単独で送り、そのあと写しと知らせ
{
  const {c,log}=setup();
  await c.pushWrite(body,ds);await settle();
  assert.deepEqual(log[0],['/data/pages/'+ds,body]);
  assert.deepEqual(Object.keys(log[1][1]).sort(),['pushOff/'+ds,'pushRefreshAll']);
  assert.equal(log[1][1]['pushOff/'+ds].u,true);
  assert.deepEqual(log.slice(2).map(x=>[x[0],x[1].kind,x[1].to]),[['pushEvents','duty','u']]);
  assert(!log.slice(1).some(x=>JSON.stringify(x).includes('data/')));
}
// 通知側が拒否・同期例外でも保存は成功。写しは次の保存で、いまの D から作り直して送る
for(const side of ['deny','throw']){
  const {c,log,mode}=setup();mode.side=side;
  await c.pushWrite(body,ds);await settle();
  await c.pushWrite({shift:c.D.shift});await settle();
  mode.side='ok';log.length=0;delete c.D.pages[ds].offFrom;
  await c.pushWrite({memo:1},ds);await settle();
  assert.deepEqual(Object.keys(log[1][1]).sort(),['pushCalendar','pushOff/'+ds,'pushRefreshAll'],side);
  assert.equal(log[1][1].pushCalendar[ds].u,'work');
  assert.deepEqual({...log[1][1]['pushOff/'+ds]},{});
  log.length=0;await c.pushWrite({memo:2},ds);await settle();
  assert.equal(log.length,1);
}
// 通知側の計算が壊れたデータで例外になっても、保存は送られて成功する
{
  const {c,log}=setup();
  c.pushDiff=()=>{throw Error('diff');};c.pushOff=()=>{throw Error('off');};
  await c.pushWrite(body,ds);await settle();
  assert.equal(log.length,1);
  c.pushEventAdd=()=>{throw Error('event');};c.pushTaskStateSet=()=>{throw Error('task');};
  c.pushEvent('board','all','p');c.pushTaskState('t',{});
}
// 業務の保存が拒否されたら、そのまま失敗を返し、通知側へは何も書かない
{
  const {c,log,mode}=setup();mode.save='deny';
  await assert.rejects(c.pushWrite(body,ds),e=>e.code==='PERMISSION_DENIED');await settle();
  assert.equal(log.length,1);
}
// 一般職員は勤務表の写し（管理者だけが書ける）に触らない。保存中にログアウトしたら通知側へ書かない
{
  const {c,log}=setup();c.adminLike=()=>false;
  await c.pushWrite({shift:{},stfLinks:{}});await settle();
  assert(!log.slice(1).some(x=>x[1].pushCalendar||x[1].pushOff));
  log.length=0;const w=c.pushWrite(body,ds);c.currentUser=null;await w;await settle();
  assert.equal(log.length,1);
}
console.log('業務の保存を単独で送信・通知側の拒否と例外は保存に影響なし・取りこぼしの送り直し・ログアウト後は書かない OK');
