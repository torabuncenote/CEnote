// Local emulator only. No production project or account.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const namespace='demo-cenote-pilot';
async function check(path,uid,expected,value){
 let query='';const headers={'Content-Type':'application/json'};
 if(uid==='root')headers.Authorization='Bearer owner';
 else if(uid){
  const b=obj=>Buffer.from(JSON.stringify(obj)).toString('base64url');
  query='&auth='+b({alg:'none',typ:'JWT'})+'.'+b({sub:uid,user_id:uid,iat:Math.floor(Date.now()/1000),exp:Math.floor(Date.now()/1000)+3600,aud:namespace,iss:'https://securetoken.google.com/'+namespace,firebase:{sign_in_provider:'password'}})+'.';
 }
 const r=await fetch('http://127.0.0.1:9477/'+path+'.json?ns='+namespace+query,{redirect:'error',headers,method:value===undefined?'GET':'PUT',body:JSON.stringify(value)});
 assert.equal(r.ok,expected,path+' '+uid+' '+r.status);
 if(!expected)assert([401,403].includes(r.status));
}
const now=Date.now();
const control={owner:'one',reader:'bot',enabled:true,start:now-60000,stop:now+86400000,device:'phone'};
const rules=JSON.parse(readFileSync('database.rules.json','utf8'));
await check('.settings/rules','root',true,rules);
await check('','root',true,{pilotControl:control,access:{one:true,two:true},board:{a:{uid:'two',ts:now},b:{uid:'one',ts:now}}});
for(const path of ['pushDevices/one/phone','pushPrefs/one','pushCalendar/2026-12-23/one','pushOff/2026-12-23/one','pilotQueue','pilotLedger','pilotSeen'])await check(path,'bot',true);
for(const path of ['data','data/shift','board','board/a','pushDevices','pushDevices/one','pushDevices/one/other','pushDevices/two/phone','pushPrefs/two','pushCalendar/2026-12-23/two','pilotControl','notifications/one'])await check(path,'bot',false);
for(const user of ['two','one',null])await check('pilotQueue',user,false);
await check('pilotLedger','bot',true,{a:true});
await check('pilotLedger','two',false,{a:true});
await check('pushPrefs/one','bot',false,{mode:'off'});
const post={kind:'board',ts:{'.sv':'timestamp'}};
await check('pilotQueue/a','two',false,{...post,text:'あ'});
await check('pilotQueue/b','one',false,post);
await check('pilotQueue/a','two',true,post);
await check('data/emailjsCfg/hdTreatNotify','root',true,{enabled:true,recipientUids:['one','two']});
const treatment={kind:'treatment',slot:'0',ts:{'.sv':'timestamp'}};
await check('pilotQueue/hdtm_test','two',false,{...treatment,slot:'1'});
await check('pilotQueue/hdtm_test','two',false,{...treatment,body:'あ'});
await check('data/hdTreatments','root',true,['PMX']);
for(const tx of ['自由な文',{a:'added',d:'2026-12-25',t:'自由な文',ti:'0'},{a:'added',d:'2026-12-25',t:'PMX'}])await check('pilotQueue/hdtm_test','one',false,{...treatment,tx});
await check('pilotQueue/hdtm_test','one',true,{...treatment,tx:{a:'added',d:'2026-12-25',t:'PMX',ti:'0'}});
await check('data/emailjsCfg','bot',false);
await check('data/shiftReqCfg/deadlines','bot',true);
await check('data/shiftReqCfg','bot',false);
await check('pilotDue','bot',true);
await check('tasks','bot',false);
await check('admins/two','bot',false);
await check('devs/two','bot',false);
await check('notifications/one','bot',false);
await check('pilotControl/enabled','root',true,false);
await check('pilotQueue','bot',false);
await check('pilotControl','root',true,{...control,start:now-86400000,stop:now-100});
await check('pushDevices/one/phone','bot',false);
console.log('試験用DBの限定読取・他端末拒否・本文拒否・本人投稿拒否・停止・期限切れ OK');
// Run the real pilot adapter with synthetic tokens against the same loopback emulator.
const {pilotApi}=await import('../../push-worker/pilot-entry.mjs');
const {pilotStep,binding}=await import('../../push-worker/pilot.mjs');
const uid='one',device='12345678-0000-4000-8000-0123456789ab',token='fake';
const b64=obj=>Buffer.from(JSON.stringify(obj)).toString('base64url');
const bot=b64({alg:'none',typ:'JWT'})+'.'+b64({sub:'bot',user_id:'bot',iat:Math.floor(now/1000),exp:Math.floor(now/1000)+3600,aud:namespace,iss:'https://securetoken.google.com/'+namespace,firebase:{sign_in_provider:'password'}})+'.';
const plan={enabled:true,uid,device,binding:await binding(uid,device,token),start:now-60000,stop:now+4*86400000};
await check('pilotControl','root',true,{...control,device,stop:plan.stop});
await check('pushDevices/one/'+device,'root',true,token);
await check('pushPrefs/one','root',true,{mode:'all',always:true,since:plan.start});
const raw=globalThis.fetch,sent=[];
globalThis.fetch=async(url,opts)=>{
  const u=new URL(url);
  assert.equal(u.hostname,'demo-cenote-pilot.firebaseio.com');
  u.searchParams.set('ns',namespace);
  return raw('http://127.0.0.1:9477'+u.pathname+u.search,opts);
};
try{
  const run=()=>pilotStep(pilotApi({DATABASE_URL:'https://demo-cenote-pilot.firebaseio.com'},plan,bot,async(...args)=>{sent.push(args);return 'ok';}),plan);
  const results=await Promise.all([run(),run()]);
  assert(results.includes('ok'));
  assert.equal(await run(),'idle');
  assert.equal(sent.length,1);assert.deepEqual(sent[0].slice(0,3),[token,device,2]);
  console.log('架空DBからの受信対象限定と送信重複防止 OK');
}finally{globalThis.fetch=raw;}
