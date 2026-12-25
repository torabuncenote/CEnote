// Cloudflare 2025-05-01 compatibility: use manual and reject redirects.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pilotApi} from '../../push-worker/pilot-entry.mjs';
const source=f=>readFileSync(new URL('../../push-worker/'+f,import.meta.url),'utf8');
const login=Function('let session;'+source('pilot-entry.mjs').split('let session;')[1].split('export function pilotApi')[0]+';return login')();
const remote=Function('return function remote('+source('index.mjs').split('function remote(')[1].split('export async function tick')[0])();
const env={DATABASE_URL:'https://demo.firebaseio.com',PROJECT_ID:'demo',READER_ID:'test'};
const plan={enabled:true,uid:'sample',device:'12345678-0000-4000-8000-0123456789ab',binding:'a'.repeat(64),start:Date.now()-10000,stop:Date.now()+4*86400000};
const old=globalThis.fetch;
try{
 let sends=0;
 globalThis.fetch=async()=>{sends++;return new Response('{}')};
 const delivery=remote(env,'fake','fcm');
 assert.equal(await delivery.send('sample',plan.device,1,Date.now()),'retry');
 assert.equal(sends,0);
 assert.equal(await delivery.send('sample',plan.device,1,plan.stop),'ok');
 assert.equal(sends,1);
 for(const status of [301,302,303,307,308]){
  let calls=0;
  globalThis.fetch=async(url,options)=>{
    assert.equal(options.redirect,'manual');
    assert.notEqual(new URL(url).hostname,'other.invalid');
    calls++;
    return new Response('{}',{status,headers:{location:'https://other.invalid/'}});
  };
  await assert.rejects(login(env),/reader/);
  await assert.rejects(pilotApi(env,plan,'fake',null).pending('sample',plan.start),/db/);
  const api=remote(env,'fake','fcm');
  await assert.rejects(api.db('sample'),/database/);
  assert.equal(await api.send('sample',plan.device,1,plan.stop),'retry');
  assert.equal(calls,9);
 }
 console.log('301/302/303/307/308: manual, no follow, no successful delivery');
}finally{globalThis.fetch=old}
