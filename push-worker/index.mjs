// 配信の判定と送信。入口は all-entry.mjs（全員）と pilot-entry.mjs（本人試験）。HTTP の受付は持たない。
const DAY=86400000, JST=9*3600000, START=450;
const valid=s=>typeof s==='string' && /^[A-Za-z0-9_-]{1,128}$/.test(s) && !['__proto__','constructor','prototype'].includes(s);
const date=ts=>new Date(ts+JST).toISOString().slice(0,10);
const start=ts=>Math.floor((ts+JST)/DAY)*DAY-JST+START*60000;
const types='board reply mention memo task taskc taskdue taskdone duty shift deadline shiftreq supreq release approval oc feedback treatment'.split(' ');
export function accepts(p,e,uid,admin,dev){
  if(!p||!types.includes(e.kind)||e.ts<p.since||e.by===uid||!['all',uid].includes(e.to))return false;
  if(['approval','oc'].includes(e.kind)&&!admin)return false;
  if(e.kind==='feedback'&&!dev)return false;
  return p.mode==='all'||(p.mode==='pick'&&Object.values(p.items||{}).includes(e.kind));
}
function shiftWindow(p,ts,code,off){
  if(off||!code||typeof code!=='string')return null;
  let from='07:30',to=p.end;
  if(code==='night'){from='13:45';to='22:45';}
  else if(/^late[12]\/\d\d:\d\d\/\d\d:\d\d$/.test(code))[,from,to]=code.split('/');
  else if(code!=='work'&&!(code==='oc'&&p.oc===true))return null;
  if(![from,to].every(t=>/^([01]\d|2[0-3]):[0-5]\d$/.test(t))||from>=to)return null;
  return [from,to].map(t=>Date.parse(date(ts)+'T'+t+':00+09:00'));
}
export function windowEnd(p,ts,code,off){
  if(p.always===true)return ts+60000;
  const hours=shiftWindow(p,ts,code,off);
  return hours&&ts>=hours[0]&&ts<hours[1]?hours[1]:0;
}
export function reminders(now,deadlines,due){
  const out={};
  for(const [ym,day] of Object.entries(deadlines||{})){
    if(day===date(now+DAY))out['dl_'+ym]={kind:'deadline',ts:start(now),ref:ym,to:'all',day};
  }
  for(const [id,t] of Object.entries(due||{})){
    if(!valid(id)||!t.day||t.day>date(now+DAY))continue;
    const stage=t.day>date(now)?'before':t.day===date(now)?'today':'late';
    for(const uid of Object.keys(t.targets||{})){
      if(valid(uid))out['due_'+id+'_'+t.day+'_'+stage+'_'+uid]={kind:'taskdue',ts:start(now),ref:id,to:uid,day:t.day};
    }
  }
  return out;
}
export function bundle(items){
  const grouped=new Map();
  for(const [key,e] of items){
    const id=e.ref&&['memo','mention'].includes(e.kind)?'memo_'+e.ref:['taskdue','duty','shift','reply','board','deadline'].includes(e.kind)?e.kind+'_'+e.ref:key;
    if(!grouped.has(id)||grouped.get(id)[1].ts<e.ts)grouped.set(id,[key,e]);
  }
  return [...grouped.values()];
}
// 通知文の材料。種類ごとの件数（kinds 例：board:2,taskc:1）と、特殊治療だけは内容
// （tx 例：added|2026-12-25||PMX ＝ 操作|日付|前の治療名|後の治療名）。本文・氏名・参照先は渡さない。
const TX=/^(added|changed|deleted)\|\d{4}-\d\d-\d\d\|[^|,\n]{0,20}\|[^|,\n]{0,20}$/;
export function digest(items){
  const n=new Map();
  for(const e of items)n.set(e.kind,(n.get(e.kind)||0)+1);
  const kinds=[...n].sort((a,b)=>types.indexOf(a[0])-types.indexOf(b[0])).map(x=>x.join(':')).join(',');
  // e.tx＝{a:操作, d:日付, f:前の治療名, t:後の治療名}。治療名がマスタの名前であることは書き込み時にルールが確かめる。
  const tx=items.filter(e=>e.kind==='treatment'&&e.tx).map(({tx})=>[tx.a,tx.d,tx.f||'',tx.t||''].join('|')).filter(x=>TX.test(x)).slice(0,4).join(',');
  return tx?{kinds,tx}:{kinds};
}
let cached;
// 送信（FCM）だけの許可。データベースは通知専用アカウントのログインで読み書きする（all-entry.mjs）。
async function authorization(env){
  if(cached&&cached.until>Date.now()&&cached.issuer===env.CLIENT_EMAIL)return cached.token;
  const enc=new TextEncoder();
  const b64=bytes=>btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
  const json=x=>b64(enc.encode(JSON.stringify(x)));
  const aud='https://oauth2.googleapis.com/token',iat=Math.floor(Date.now()/1000);
  const scope='https://www.googleapis.com/auth/firebase.messaging';
  const data=json({alg:'RS256',typ:'JWT'})+'.'+json({iss:env.CLIENT_EMAIL,aud,scope,iat,exp:iat+3600});
  const key=await crypto.subtle.importKey('pkcs8',Uint8Array.from(atob(env.PRIVATE_KEY.replace(/-----[^-]+-----|\s/g,'')),c=>c.charCodeAt(0)),{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['sign']);
  const sig=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key,enc.encode(data));
  const r=await fetch(aud,{method:'POST',body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion:data+'.'+b64(new Uint8Array(sig))})});
  if(!r.ok)throw Error('OAuth '+r.status);
  const token=(await r.json()).access_token;
  cached={token,until:Date.now()+3300000,issuer:env.CLIENT_EMAIL};return token;
}
export async function senderOnly(env){
  return remote(env,null,await authorization(env)).send;
}
// auth＝通知専用アカウントのIDトークン。messaging＝FCM の許可（省けば送るときに取る）。
export function remote(env,auth,messaging){
  const origin=new URL(env.DATABASE_URL);
  if(origin.protocol!=='https:'||!/(\.firebasedatabase\.app|\.firebaseio\.com)$/.test(origin.hostname))throw Error('database origin');
  const headers={'Content-Type':'application/json'};
  const site=(key,q)=>origin.origin+'/'+key+'.json?'+(q?q+'&':'')+'auth='+encodeURIComponent(auth);
  const started=Date.now();
  let left=46;
  async function request(url,options){
    if(--left<0||Date.now()-started>49000)throw Error('request budget');
    return fetch(url,{redirect:'manual',headers,...options});
  }
  async function db(path,patch){
    const [key,q]=path.split('?');
    const r=await request(site(key,q),patch?{method:'PATCH',body:JSON.stringify(patch)}:{});
    if(!r.ok)throw Error('database '+(key.split('/')[0]||'root')+' '+r.status);
    return r.json();
  }
  async function send(token,device,count,until,text){
    messaging??=await authorization(env);
    // 認証や先行端末の処理中に受信時間を過ぎたら、次回の勤務判定に戻す。
    if(!Number.isSafeInteger(until)||Date.now()>=until)return 'retry';
    const message={token,data:{device,count:String(count),until:String(until),...text},webpush:{headers:{TTL:'0',Urgency:'normal'}}};
    const r=await request('https://fcm.googleapis.com/v1/projects/'+encodeURIComponent(env.PROJECT_ID)+'/messages:send',{method:'POST',headers:{...headers,Authorization:'Bearer '+messaging},body:JSON.stringify({message})});
    if(r.ok)return 'ok';
    const err=await r.json();
    return err.error?.details?.some(x=>x.errorCode==='UNREGISTERED')?'remove':'retry';
  }
  // An ETag prevents two overlapping cron invocations from delivering the same queue.
  async function lock(now){
    const url=site('pushLease');
    const r=await request(url,{headers:{...headers,'X-Firebase-ETag':'true'}});
    if(!r.ok||Number(await r.json())>now)return false;
    const match=r.headers.get('etag');
    if(!match)return false;
    const w=await request(url,{method:'PUT',headers:{...headers,'if-match':match},body:String(now+55000)});
    return w.ok;
  }
  return {db,send,lock,left:()=>left};
}
export async function tick(api,now){
  const {db,send,left}=api;
  const events=await db('pushEvents?orderBy=%22%24key%22&limitToFirst=60')||{};
  const wake=await db('pushWake?orderBy=%22%24value%22&endAt='+now+'&limitToFirst=30')||{};
  const refresh=await db('pushRefresh')||{},changed=await db('pushRefreshAll');
  const refreshPatch={};
  if(changed||Object.keys(refresh).length){
    const waiting=await db('pushWake')||{};
    for(const uid of Object.keys(waiting)){
      if(changed||refresh[uid]){wake[uid]=now;refreshPatch['pushWake/'+uid]=now;}
    }
    if(changed)refreshPatch.pushRefreshAll=null;
    for(const uid of Object.keys(refresh))refreshPatch['pushRefresh/'+uid]=null;
    await db('',refreshPatch);
  }
  const today=date(now);
  let deadlines,due;
  const morning=now>=start(now)&&await db('pushLastDay')!==today;
  if(morning){
    deadlines=await db('data/shiftReqCfg/deadlines')||{};
    due=await db('pushDue')||{};
    Object.assign(events,reminders(now,deadlines,due));
  }
  if(!morning&&!Object.keys(events).length&&!Object.keys(wake).length)return;
  const [prefs,admins,access,devs]=await Promise.all(['pushPrefs','admins','access','devs'].map(async k=>await db(k)||{}));
  const active=u=>valid(u)&&(admins[u]===true||access[u]===true);
  const allowed=(u,e)=>active(u)&&accepts(prefs[u],e,u,admins[u]===true,devs[u]===true);
  const patch={};
  for(const [id,e] of Object.entries(events)){
    if(e.by)patch['pushEvents/'+id]=null;
    if(e.by&&!active(e.by))continue;
    for(const uid of e.to==='all'?Object.keys(prefs):[e.to]){
      if(!allowed(uid,e))continue;
      const dest='pushInbox/'+uid+'/'+id;
      if(e.kind==='taskdue'&&id.includes('_late_')&&e.day<date(now-DAY))continue;
      // Do not expose actor IDs (including anonymous feedback) to the recipient.
      const {by,to,slot,...item}=e;
      patch[dest]=item;
      patch['pushWake/'+uid]=now;
      wake[uid]=now;
    }
  }
  if(morning)patch.pushLastDay=today;
  if(Object.keys(patch).length)await db('',patch);
  if(!Object.keys(wake).length)return;
  const [cal,off]=await Promise.all(['pushCalendar/','pushOff/'].map(async k=>await db(k+today)||{}));
  // 同じ投稿・タスクの状態は全員に共通。1回の実行では1度だけ読み、通信回数の枠を配る人数に回す。
  const shared=new Map();
  const common=async path=>{
    if(!shared.has(path))shared.set(path,await db(path));
    return shared.get(path);
  };
  for(const uid of Object.keys(wake).sort((a,b)=>wake[a]-wake[b])){
    if(!valid(uid)||left()<8)break;
    const w='pushWake/'+uid,base='pushInbox/'+uid;
    if(!active(uid)||prefs[uid]?.mode==='off'||!prefs[uid]){
      await db('',{[w]:null,[base]:null,['pushDevices/'+uid]:null});continue;
    }
    const p=prefs[uid],end=windowEnd(p,now,cal[uid],off[uid]);
    if(!end){
      const hours=shiftWindow(p,now,cal[uid],off[uid]);
      // 翌日分は日付の切り替わりに再判定し、当日の受信開始まで待つ。
      await db('',{[w]:hours&&now<hours[0]?hours[0]:start(now+DAY)-START*60000});continue;
    }
    const inbox=await db(base)||{},pending=[],changes={};
    let more=false;
    for(const [key,e] of Object.entries(inbox)){
      const path=base+'/'+key;
      if(e.read||!allowed(uid,{...e,to:uid})||now-e.ts>60*DAY){changes[path]=null;continue;}
      if(e.sent)continue;
      if(left()<8){more=true;break;}
      let skip=false;
      if(e.note&&valid(e.note))skip=await db('notifications/'+uid+'/'+e.note+'/read')!==false;
      if(['board','reply'].includes(e.kind)&&valid(e.ref)){
        const path='board/'+e.ref;
        skip=!!await common(path+'/resolved')||!await common(path+'/ts')||Number(await db(path+'/reads/'+uid+'/ts'))>=e.ts;
      }
      if(['task','taskc','taskdue'].includes(e.kind)&&valid(e.ref)){
        const state=await common('tasks/'+e.ref+'/status');
        skip=skip||!state||state==='done';
        if(e.kind==='taskc'&&!skip)skip=Number(await db('pushTaskSeen/'+uid+'/'+e.ref))>=e.ts;
        if(e.kind==='taskdue'){due??=await db('pushDue')||{};skip=skip||!due[e.ref]?.targets?.[uid]||due[e.ref].day!==e.day;}
      }
      if(e.kind==='feedback'&&valid(e.ref)){
        const seen=await db('feedbackSeen/'+uid+'/'+e.ref);
        skip=!!seen||!await db('feedback/'+e.ref+'/ts');
      }
      if(e.kind==='deadline'){deadlines??=await db('data/shiftReqCfg/deadlines')||{};skip=deadlines[e.ref]!==e.day||e.day<today;}
      if(skip)changes[path]=null;
      else pending.push([key,e]);
    }
    const selected=bundle(pending);
    const chosen=new Set(selected.map(([k])=>k));
    for(const [k] of pending)if(!chosen.has(k))changes[base+'/'+k]=null;
    let retry=false;
    if(selected.length){
      const devices=await db('pushDevices/'+uid)||{};
      for(const [device,token] of Object.entries(devices)){
        const batch=selected.filter(([,e])=>!e.delivered?.[device]);
        if(!batch.length)continue;
        if(left()<2){retry=true;break;}
        const result=await send(token,device,batch.length,end,digest(batch.map(([,e])=>e))).catch(()=>'retry');
        if(result==='remove')changes['pushDevices/'+uid+'/'+device]=null;
        else if(result==='retry')retry=true;
        else for(const [k] of batch)changes[base+'/'+k+'/delivered/'+device]=true;
      }
      if(!retry)for(const [k] of selected)changes[base+'/'+k+'/sent']=true;
    }
    changes[w]=retry||more?now+60000:null;
    await db('',changes);
  }
}
