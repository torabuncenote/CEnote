// 本番の全員用キューとは別の本人試験。試験用の予定・登録が揃うまで配信しない。
import {windowEnd,accepts,bundle,tally} from './index.mjs';
const DAY=86400000;
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x)&&!['constructor','__proto__','prototype'].includes(x);
const date=t=>new Date(t+32400000).toISOString().slice(0,10);
export function activePilot(plan,now){
  return !!plan&&plan.enabled===true&&id(plan.uid)&&plan.uid!=='all'&&
    /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(plan.device)&&
    /^[a-f0-9]{64}$/.test(plan.binding)&&Number.isSafeInteger(plan.start)&&Number.isSafeInteger(plan.stop)&&
    plan.stop-plan.start>=3*DAY&&plan.stop-plan.start<=7*DAY&&plan.start<=now&&now<plan.stop;
}
export async function binding(uid,device,token){
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([uid,device,token])));
  return Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('');
}
export async function pilotStep(api,plan,clock=Date.now){
  const now=clock();
  if(!activePilot(plan,now))return 'stopped';
  const {uid,device,start,stop}=plan;
  const check=async t=>{
    if(!activePilot(plan,t))return null;
    const v=await api.status(uid,device,date(t));
    if(!v||!v.active||!v.enabled||v.version!==start||!v.token||v.off===undefined||
       await binding(uid,device,v.token)!==plan.binding)return null;
    const p=v.prefs;
    if(!p||!['pick','all'].includes(p.mode)||!Number.isSafeInteger(p.since))return null;
    const selected=k=>accepts(p,{kind:k,to:uid,ts:t},uid,v.admin===true,v.dev===true);
    return {token:v.token,from:Math.max(start,p.since),selected,end:Math.min(stop,windowEnd(p,t,v.code,v.off))};
  };
  const first=await check(now);
  if(!first)return 'inactive';
  if(!first.end)return 'held';
  const pending=await api.pending(uid,start,now);
  const eligible=(e,s,t)=>e&&id(e.id)&&e.to===uid&&e.self===false&&s.selected(e.kind)&&
    e.read===false&&Number.isSafeInteger(e.ts)&&e.ts>=s.from&&e.ts<=t;
  const items=[...new Map(pending.filter(e=>eligible(e,first,now)).map(e=>[e.id,e])).values()];
  const shown=bundle(items.map(e=>[e.id,e]));
  if(!items.length)return 'idle';
  // 比較更新で送信前に確保。応答が途切れた場合も同一通知を自動再送しない。
  if(!await api.reserve(uid,start,items.map(e=>e.id)))return 'busy';
  const second=await check(clock());
  const at=clock();
  if(!second||at>=second.end||date(at)!==date(now)||!items.every(e=>eligible(e,second,at)))return 'cancelled';
  const result=await api.send(second.token,device,shown.length,second.end,tally(shown.map(([,e])=>e.kind))).catch(()=>'unknown');
  await api.record(uid,start,items.map(e=>e.id),result);
  return result;
}
