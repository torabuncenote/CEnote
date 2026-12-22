// Separate entry point: never invokes the multi-recipient scheduler.
import {activePilot,pilotStep} from './pilot.mjs';
import {senderOnly,reminders} from './index.mjs';
let session;
async function login(env){
  if(session&&session.until>Date.now()&&session.reader===env.READER_ID)return session.id;
  const res=await fetch('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key='+encodeURIComponent(env.FIREBASE_WEB_KEY),{
    method:'POST',redirect:'manual',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:env.READER_EMAIL,password:env.READER_PASSWORD,returnSecureToken:true})});
  if(!res.ok){
    const code=(await res.json().catch(()=>({}))).error?.message;
    const safe=['INVALID_LOGIN_CREDENTIALS','EMAIL_NOT_FOUND','INVALID_PASSWORD','USER_DISABLED','API_KEY_INVALID','OPERATION_NOT_ALLOWED','TOO_MANY_ATTEMPTS_TRY_LATER'].includes(code)?code:'other';
    throw Error('reader '+res.status+' '+safe);
  }
  const account=await res.json();
  if(!account.idToken||!account.localId||account.localId!==env.READER_ID)throw Error('identity');
  session={reader:account.localId,until:Date.now()+3000000,id:account.idToken};
  return session.id;
}
export function pilotApi(env,plan,auth,send){
  const origin=new URL(env.DATABASE_URL);
  if(origin.protocol!=='https:'||!/^[-a-z0-9.]+\.(firebasedatabase\.app|firebaseio\.com)$/.test(origin.hostname))throw Error('origin');
  let count=0,claimed;
  async function db(path,opts={}){
    if(++count>26||!activePilot(plan,Date.now()))throw Error('budget');
    const url=new URL('/'+path+'.json',origin.origin);
    url.searchParams.set('auth',auth);
    const r=await fetch(url,{redirect:'manual',...opts});
    if(!r.ok&&r.status!==412)throw Error('db '+path.split('/')[0]+' '+r.status);
    return r;
  }
  const get=async path=>{const r=await db(path);if(!r.ok)throw Error('read');return r.json();};
  const ledger='pilotLedger/'+plan.start;
  return {
    async status(uid,device,ds){
      const [admin,dev,prefs,code,off,token]=await Promise.all(['admins/'+uid,'devs/'+uid,'pushPrefs/'+uid,'pushCalendar/'+ds+'/'+uid,'pushOff/'+ds+'/'+uid,'pushDevices/'+uid+'/'+device].map(get));
      return {admin,dev,prefs,code,off:off===true,token,active:true,enabled:true,version:plan.start};
    },
    async pending(uid,start,now){
      const [q,seen,log,due,deadlines,taskSeen]=await Promise.all(['pilotQueue','pilotSeen',ledger,'pilotDue','data/shiftReqCfg/deadlines','pushTaskSeen/'+uid].map(get));
      const items=[];
      for(const [id,e] of Object.entries(q||{})){
        if(log?.[id]||e.ts<start||seen?.[id]||e.to&&e.to!==uid)continue;
        if(e.kind==='taskc'&&taskSeen?.[e.ref]>=e.ts)continue;
        if(e.kind==='task'&&!due?.[e.ref])continue;
        items.push({id,to:uid,kind:e.kind,ref:e.kind==='board'?id:e.ref,tx:e.tx,ts:e.ts,self:false,read:false});
      }
      const tasks={};
      for(const [id,day] of Object.entries(due||{})){
        if(/^\d{4}-\d{2}-\d{2}$/.test(day))tasks[id]={day,targets:{[uid]:true}};
      }
      // A missed morning is checked at the next work window. Keep only the newest stage per task.
      const generated=new Map();
      for(let t=now;t>=start-86400000;t-=86400000){
        const today=new Date(now+32400000).toISOString().slice(0,10);
        for(const e of Object.values(reminders(t,deadlines,tasks))){
          if(e.ts>now||e.ts<start||e.kind==='deadline'&&e.day<today)continue;
          const stage=e.kind==='deadline'?'dl':e.day>today?'d1':e.day===today?'d0':'over';
          const key=e.kind==='deadline'?'dl_'+e.ref+'_'+e.day:'due_'+e.ref+'_'+stage+'_'+e.day;
          if(e.kind==='taskdue'&&e.day<new Date(start+32400000-86400000).toISOString().slice(0,10))continue;
          if(!log?.[key]&&!seen?.[key]&&!generated.has(key))generated.set(key,{...e,id:key,to:uid,self:false,read:false});
        }
      }
      return items.concat([...generated.values()]);
    },
    async reserve(uid,start,ids){
      const r=await db(ledger,{headers:{'X-Firebase-ETag':'true'}});
      const match=r.headers.get('etag'),log=await r.json()||{};
      if(!match||ids.some(id=>log[id]))return false;
      const seen=await get('pilotSeen');
      if(ids.some(id=>seen?.[id]))return false;
      for(const id of ids)log[id]='reserved';
      const result=await db(ledger,{method:'PUT',headers:{'if-match':match},body:JSON.stringify(log)});
      if(result.ok)claimed=ids;
      return result.ok;
    },
    async send(token,device,n,end,text){
      if(!claimed||device!==plan.device||Date.now()>=end||!activePilot(plan,Date.now()))return 'cancelled';
      return send(token,device,n,end,text);
    },
    async record(uid,start,ids,result){
      if(ids!==claimed&&JSON.stringify(ids)!==JSON.stringify(claimed))throw Error('claim');
      await db(ledger,{method:'PATCH',body:JSON.stringify(Object.fromEntries(ids.map(id=>[id,result])))});
    }
  };
}
export default {
  async scheduled(controller,env){
    if(env.ENABLED!=='true')return;
    let phase='config';
    try{
      const plan=JSON.parse(env.PILOT_PLAN);
      if(!activePilot(plan,Date.now())||!activePilot(plan,controller.scheduledTime))return;
      phase='login';
      const auth=await login(env);
      phase='processing';
      const result=await pilotStep(pilotApi(env,plan,auth,async(...args)=>{
        const send=await senderOnly(env);
        if(Date.now()>=args[3]||!activePilot(plan,Date.now()))return 'cancelled';
        return send(...args);
      }),plan);
      console.log('pilot state '+result);
    }catch(err){
      const details=String(err?.message||'');
      const code=/^(reader [0-9]{3} [A-Z_]+|identity|origin|budget|claim|db (pushPrefs|pushCalendar|pushOff|pushDevices|pilotQueue|pilotSeen|pilotLedger|admins|devs|pilotDue|pushTaskSeen|data) [0-9]{3})$/i.test(details)?details:'unknown';
      throw Error('pilot error '+phase+' '+code);
    }
  }
};
export {login};
