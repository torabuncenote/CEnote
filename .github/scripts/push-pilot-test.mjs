import {strict as assert} from 'node:assert';
import {pilotStep,binding,activePilot} from '../../push-worker/pilot.mjs';
const day=86400000,start=Date.parse('2027-01-01T07:30:00+09:00');
const uid='sample',device='12345678-0000-4000-8000-0123456789ab',token='fake';
const plan={enabled:true,uid,device,binding:await binding(uid,device,token),start,stop:start+day*7};
assert(!activePilot({...plan,stop:plan.stop+1},start));
assert(!activePilot(plan,plan.stop));
assert(!activePilot(plan,start-1));
const prefs={mode:'pick',items:['shift','board'],since:start,end:'17:30'};
const status={enabled:true,active:true,version:start,token,prefs,code:'work',off:false};
const event={id:'a',to:uid,self:false,read:false,kind:'board',ts:start};
let sent=[],seen=new Set(),now=start;
const api={status:async()=>status,pending:async()=>[event,event,{...event,id:'b',kind:'shift'},{...event,id:'c',to:'other'},{...event,id:'d',self:true},{...event,id:'e',read:true},{...event,id:'f',ts:start-1}],
  reserve:async(u,s,ids)=>{if(ids.some(id=>seen.has(id)))return false;ids.forEach(id=>seen.add(id));return true;},
  send:async(...args)=>{sent.push(args);return 'ok';},record:async()=>{}};
const run=(changes={},config=plan)=>pilotStep({...api,...changes},config,()=>now);
for(const v of [{token:'other'},{active:false},{enabled:false},{prefs:{...prefs,mode:'off'}},{version:start+1},{off:true},{code:null},{code:'night'}])
  await run({status:async()=>({...status,...v})});
await run({},{...plan,device:device.replace('1234','abcd')});
await run({},{...plan,uid:'other'});
assert.equal(sent.length,0);
let n=0;
await run({status:async()=>({...status,active:++n===1})});
assert.equal(sent.length,0);seen.clear();
now=start+375*60000;
const night={status:async()=>({...status,code:'night'})};
await Promise.all([run(night),run(night)]);
assert.deepEqual(sent,[[token,device,2,start+915*60000,{kinds:'board:1,shift:1'}]]);
now=plan.stop;assert.equal(await run(),'stopped');
console.log('本人・端末固定、失効、休日、準夜勤、既読、自投稿、同時実行、7日停止 OK');
const {readFileSync}=await import('node:fs');
const {default:vm}=await import('node:vm');
const html=readFileSync('index.html','utf8').replace(/(var PUSH_PUBLIC_KEY = ')[^']*/,'$1');
const dbwrites=[],runtime=vm.createContext({APP_CHANGELOG:[],
  currentUser:{uid:'two'},_offlineMode:false,FB_ON:true,navigator:{},adminLike:()=>true,mstPreview:()=>false,TextEncoder,crypto,HD_DAY_CODES:[],
  D:{stfLinks:{a:'one',b:'two'},pages:{},shift:{}},_syncBase:{},firebase:{database:{ServerValue:{TIMESTAMP:1}}},
  fbDB:{ref(path){return {once:async()=>({val:()=>config}),update:async patch=>dbwrites.push(patch),child:id=>({set:async v=>dbwrites.push([id,v])}),push:()=>({set:async v=>dbwrites.push(v)})}}}
});
vm.runInContext(html.slice(html.indexOf("var PUSH_PUBLIC_KEY ="),html.indexOf("/* Web Push の設定欄")),runtime);
const config={key:'B'+'a'.repeat(86),start:Date.now()-5000,stop:Date.now()+day*6};
config.ownerTag=await runtime.pushOwner('one',String(config.start));
const ds=new Date(Date.now()+32400000).toISOString().slice(0,10);
runtime.D.shift[ds.slice(0,7)]={a:{[+ds.slice(-2)]:{shift:'準'}},b:{[+ds.slice(-2)]:{shift:'CE'}}};
await runtime.pilotConnect();
assert(!runtime.pushLive());assert.equal(dbwrites[0]['pushCalendar/'+ds+'/one'],'night');
assert(!Object.keys(dbwrites[0]).some(k=>k.endsWith('/two')));
runtime.pushEvent('board','all','post');
runtime.pushEvent('shift','two','date');
assert.equal(dbwrites.length,2);assert.equal(dbwrites[1][0],'post');
assert.deepEqual(Object.keys(dbwrites[1][1]),['kind','ts']);
runtime.currentUser={uid:'one'};runtime.isAdmin=true;runtime.devOn=()=>true;runtime.document={getElementById:()=>null};
await runtime.pilotConnect();assert(runtime.pushLive());
assert.equal(runtime.pushDefaults().length,12);assert.equal(runtime.pushOptions().flatMap(g=>g.slice(1)).length,18);
runtime.pushEvent('board','all','own');assert.equal(dbwrites.length,3);
console.log('通常保存と分離した本人勤務同期・投稿本文なし・本人だけの項目 OK');
runtime.isAdmin=false;
assert.equal(runtime.pushOptions().flatMap(g=>g.slice(1)).length,16);
const recommended=Array.from(runtime.pushDefaults());
assert.equal(recommended.length,12);
assert(recommended.includes('treatment'));
runtime.D.emailjsCfg={hdTreatNotify:{enabled:true,recipientUids:['one']}};
runtime.pilotEvent('treatment','one','hdtm_fake');
assert.deepEqual(Object.keys(dbwrites.at(-1)[1]).sort(),['kind','slot','ts']);
runtime.normArr=v=>Array.isArray(v)?v:Object.values(v||{});runtime.D.hdTreatments=['PMX','CRRT'];
runtime.pushTreatment('2026-12-25','added','hdtm_named',{from:'',to:'PMX'});
assert.deepEqual({...dbwrites.at(-1)[1].tx},{a:'added',d:'2026-12-25',t:'PMX',ti:'0'});
// マスタに無い名前（自由な文字）は通知に載せない
runtime.pushTreatment('2026-12-25','added','hdtm_free',{from:'',to:'ひみつ'});
assert.equal(dbwrites.at(-1)[0],'hdtm_free');assert(!('tx' in dbwrites.at(-1)[1]));
runtime.pilotEvent('treatment','one','hdtm_fake');
runtime.D.emailjsCfg.hdTreatNotify.enabled=false;
runtime.pilotEvent('treatment','one','hdtm_ignore');
assert.equal(dbwrites.at(-1)[0],'hdtm_fake');
const full=Array.from(runtime.PUSH_GROUPS.flatMap(g=>g.slice(1).map(i=>i[0])));
for(const k of full){
  seen.clear();sent=[];now=start;
  const runKind=(admin,dev,items)=>run({
    status:async()=>({...status,admin,dev,prefs:{...prefs,items}}),
    pending:async()=>[{...event,kind:k}]
  });
  await runKind(true,true,[]);assert.equal(sent.length,0);
  await runKind(false,true,[k]);assert.equal(sent.length,['oc','approval'].includes(k)?0:1,k);
  seen.clear();sent=[];
  await runKind(true,true,[k]);assert.equal(sent.length,1,k);
}
console.log('全18種類のON/OFF・開発者16種類・初期12種類・治療名なし OK');
