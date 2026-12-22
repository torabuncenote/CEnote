// Separate entry point: never invokes the multi-recipient scheduler.
import {activePilot,pilotStep} from './pilot.mjs';
import {senderOnly} from './index.mjs';
let session;
async function login(env){
  if(session&&session.until>Date.now()&&session.reader===env.READER_ID)return session.id;
  const res=await fetch('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key='+encodeURIComponent(env.FIREBASE_WEB_KEY),{
    method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:env.READER_EMAIL,password:env.READER_PASSWORD,returnSecureToken:true})});
  if(!res.ok)throw Error('reader');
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
    if(++count>22||!activePilot(plan,Date.now()))throw Error('budget');
    const url=new URL('/'+path+'.json',origin.origin);
    url.searchParams.set('auth',auth);
    const r=await fetch(url,{redirect:'error',...opts});
    if(!r.ok&&r.status!==412)throw Error('db '+r.status);
    return r;
  }
  const get=async path=>{const r=await db(path);if(!r.ok)throw Error('read');return r.json();};
  const ledger='pilotLedger/'+plan.start;
  return {
    async status(uid,device,ds){
      const [prefs,code,off,token]=await Promise.all(['pushPrefs/'+uid,'pushCalendar/'+ds+'/'+uid,'pushOff/'+ds+'/'+uid,'pushDevices/'+uid+'/'+device].map(get));
      return {prefs,code,off:off===true,token,active:true,enabled:true,version:plan.start};
    },
    async pending(uid,start){
      const [q,seen,log]=await Promise.all(['pilotQueue','pilotSeen',ledger].map(get));
      return Object.entries(q||{}).filter(([id,e])=>!log?.[id]&&e.ts>=start).map(([id,e])=>({id,to:e.kind==='board'?uid:e.to,kind:e.kind,ts:e.ts,self:false,read:seen?.[id]===true}));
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
    async send(token,device,n,end){
      if(!claimed||device!==plan.device||Date.now()>=end||!activePilot(plan,Date.now()))return 'cancelled';
      return send(token,device,n,end);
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
    try{
      const plan=JSON.parse(env.PILOT_PLAN);
      if(!activePilot(plan,Date.now())||!activePilot(plan,controller.scheduledTime))return;
      const auth=await login(env);
      const result=await pilotStep(pilotApi(env,plan,auth,async(...args)=>{
        const send=await senderOnly(env);
        if(Date.now()>=args[3]||!activePilot(plan,Date.now()))return 'cancelled';
        return send(...args);
      }),plan);
      if(!['idle','held'].includes(result))console.log('pilot',result);
    }catch{throw Error('pilot unavailable');}
  }
};
