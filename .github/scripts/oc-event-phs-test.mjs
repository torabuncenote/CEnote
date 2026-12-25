// 架空の連絡表で実際の関数を検証。端末の記録・Firebaseは使わない。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const src = fs.readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
const ds = '2026-12-25', next = '2026-12-26';
const pg = {
  events:['あさ','ごご','よてい'],
  evtMeta:{あさ:{t:[{s:'09:00',e:'10:00'},{s:'15:00',e:'16:00'}]},ごご:{s:'14:00'}},
  phsNums:{a:'101'}, extra_free:[{phs:'102'}], ocData:{staff:'あお',done:true}
};
const D = {pages:{[ds]:pg,[next]:{ocData:{staff:'はな',done:true,kind:'leftover'}}},
  evtRanges:[{id:'x',n:'きかん',from:ds,to:next}],phs:['101','102','103']};
let writes=0, csv;
const ctx=vm.createContext({D,FB_ON:false,can:()=>true,confirm:()=>false,fbSafeKey:n=>n,
  fmtJ:n=>n,escH:n=>n,writeLog(){},saveD(){writes++},toast(){},
  evtDesc:false,ocPerson:'',OC_KIND_LEFTOVER:'leftover',OC_KIND_DISPATCH:'dispatch',
  WDL:[],sumRange:()=>({}),sumDsList:()=>[ds,next],sumFileLabel:()=>'',downloadCsv:(_,rows)=>{csv=rows}});
for(const name of ['normArr','phsKey','phsUsed','phsChangeOK','phsAutoFill','phsCommit','sharedEdit','phsChoices','evtMetaOf',
  'evtCompare','evtSorted','evtDayNames','evtSetDone','evtRangesAll','evtRangesOn',
  'ocPersonTable','ocKind','ocKindLabel','exportOcCsv']){
  const start=src.indexOf('\nfunction '+name+'(');
  assert.ok(start>=0,name);
  const end=src.indexOf('\n',start+1);
  vm.runInContext(src.slice(start,src[end-1]==='}'?end:src.indexOf('\n}',end)+2),ctx);
}
assert.deepEqual(ctx.phsChoices(pg,'101','a'),['101','103']);
assert.deepEqual(ctx.phsChoices(pg,'',null,1),['103']);
assert.equal(ctx.phsChangeOK(pg,'','１０１',null,1),false);
assert.equal(ctx.phsChangeOK(pg,'102','',null,0),false);
assert.equal(ctx.phsUsed(D.pages[next],'101'),false);
assert.deepEqual(ctx.evtSorted(['よてい','ごご','あさ'],pg),pg.events);
pg.evtMeta.ごご.s='17:00';
ctx.evtDesc=true;
assert.equal(ctx.evtMetaOf(pg,'あさ').times[0].e,'16:00');
assert.equal(pg.evtMeta.あさ.t[0].s,'09:00');
assert.deepEqual(ctx.evtSorted(['よてい','あさ','ごご'],pg),['ごご','あさ','よてい']);
for(const [name,range] of [['あさ',''],['きかん','x']]){
  const cb={dataset:{ds,name,range},checked:true};
  ctx.evtSetDone(cb);
  cb.checked=false;
  ctx.evtSetDone(cb);
  assert.equal(cb.checked,true);
}
assert.equal(writes,2);
assert.equal(ctx.evtRangesOn(next)[0].done,true);
assert.equal(pg.evtMeta.あさ.done,true);
ctx.ocPerson='はな';
ctx.exportOcCsv();
assert.equal(csv.length,2);
assert.equal(csv[1][2],'はな');
assert.match(ctx.ocPersonTable(Object.values(D.pages).map(pg=>({pg}))),/はな<\/th><td>1<\/td><td>0<\/td><td>1/);
// 別の端末が先に確定した通常枠を、古い追加枠の操作で重複させない。
const remote=structuredClone(pg);
remote.phsNums.b='103';
let attempts=0;
Object.assign(ctx,{FB_ON:true,_fbConnected:true,_fbDataLoaded:true,_staleApp:false,_offlineMode:false,
  currentUser:{uid:'a'}, memoCacheConfirmed(){}, pageSig:JSON.stringify,
  SLOT_PHS_MAP:{c:'103',d:'104'}, getDutyCfg:()=>[{id:'a'},{id:'b'}],
  fbDB:{ref:()=>({transaction:async edit=>{
    attempts++;
    return {committed:!!edit(remote)};
  }})}});
assert.equal(await ctx.phsCommit(ds,null,0,'102','103'),false);
assert.equal(remote.extra_free[0].phs,'102');
assert.equal(await ctx.phsCommit(ds,'a',null,'101','103'),false);
assert.equal(await ctx.phsCommit(ds,'a',null,'101','105'),true);
assert.equal(await ctx.phsCommit(ds,'a',null,'101','106'),false);
assert.deepEqual(remote.phsNums,{a:'105',b:'103'});
ctx._fbConnected=false;
assert.equal(await ctx.phsCommit(ds,null,0,'102','106'),false);
assert.equal(attempts,4);
remote.duties={c:'あお',d:'はな'};
ctx.phsAutoFill(remote,[{slot:{id:'c'},name:'あお'},{slot:{id:'d'},name:'はな'}]);
assert.deepEqual(remote.phsNums,{a:'105',b:'103',d:'104'});
console.log('OC・イベント・PHSの確認 OK');
