// 改善要望。Firebaseに接続せず、アプリ本体の未読・返信判定を役割別に確認する。
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const html = readFileSync('index.html','utf8');
const rules = JSON.parse(readFileSync('database.rules.json','utf8')).rules;
const ctx = vm.createContext({currentUser:{uid:'dev'}, isAdmin:false, isDev:true, _devAsGeneral:false});
function load(from, to) {
  const a = html.indexOf(from), b = html.indexOf(to,a+1);
  assert.ok(a > 0 && b > a,from);
  vm.runInContext(html.slice(a,b),ctx);
}
load('function devOn()', 'function adminLike()');
load('function adminLike()', '\n');
load('function fbComments(', 'function fbSeenKey(');
load('function fbCanReply(', 'function fbThreadHTML(');
load('var _fbSeen =', 'var _fbOpenedIds');
const ts = Date.parse('2026-12-18T00:00:00+09:00');
const post = { _id:'a', uid:'user', ts, status:'new', comments:{} };
const reply = {by:'admin', authorUid:'dev', ts:ts+1, text:'たいおうします'};
ctx._fbList = [post];
assert.equal(ctx.fbUnreadN(),1);
assert.ok(ctx.fbCanEditReply(post,reply,'admin'));
assert.ok(!ctx.fbCanEditReply(post,{...reply,authorUid:'another'},'admin'));
assert.ok(!ctx.fbCanEditReply(post,{by:'admin'},'admin'));
assert.ok(!ctx.fbCanReply({...post,anon:true},'admin'));
ctx._devAsGeneral = true;
assert.ok(!ctx.fbCanReply(post,'admin'));
ctx._devAsGeneral = false;
post.status = 'done';
post.comments.r = reply;
assert.equal(ctx.fbUnreadN(),1,'別の担当者が対応しても未読');
ctx._fbSeen.a = ts;
assert.equal(ctx.fbUnreadN(),0);
post.comments.u = {by:'user',ts:ts+2,text:'ついか'};
assert.ok(ctx.fbUserNew(post));
assert.equal(ctx.fbUnreadN(),1,'対応済みに本人が追記したら再通知');
ctx._fbSeen.a = ts+2;
assert.equal(ctx.fbUnreadN(),0);
assert.ok(!ctx.fbUnread({_id:'b',ts:10,status:'done'}),'過去の処理済みは一斉に通知しない');
ctx.currentUser.uid = 'admin'; ctx.isAdmin = true; ctx.isDev = false;
assert.ok(!ctx.fbCanEditReply(post,reply,'admin'));
assert.ok(ctx.fbCanEditReply(post,{by:'admin'},'admin'));
ctx.currentUser.uid = 'user'; ctx.isAdmin = false;
assert.ok(ctx.fbCanEditReply(post,post.comments.u,'user'));
assert.ok(!ctx.fbCanReply(post,'admin'));
assert.ok(!ctx.fbCanReply({...post,uid:'another'},'user'));

const fb = rules.feedback.$id;
assert.ok(!rules.feedback['.write'] && !fb['.write'].includes("child('devs')"));
assert.ok(!rules.feedbackMemo['.write'].includes("child('devs')"));
for (const gate of [fb.status['.write'],fb.stTs['.write'],fb.comments.$cid['.write'],rules.feedbackSeen.$uid.$id['.write']]) {
  assert.ok(gate.includes("child('devs')") && gate.includes("child('access')"));
}
assert.ok(fb.comments.$cid['.validate'].includes("data.child('authorUid').val() === auth.uid"));
assert.ok(rules.feedbackSeen.$uid['.read'].includes('auth.uid === $uid'));
assert.ok(rules.feedbackSeen.$uid.$id['.write'].includes('auth.uid === $uid'));
console.log('改善要望の未読と返信権限 OK');

// 管理者の共有既読が開発担当者の通知に干渉しない。
ctx.isAdmin = true;
ctx._fbSeen = {};
post.adminSeen = ts+3;
assert.equal(ctx.fbUnreadN(),0);
post.status = 'new';
assert.equal(ctx.fbUnreadN(),1);
post.status = 'done';
ctx.isAdmin = false;
ctx.isDev = true;
assert.ok(ctx.fbUserNew(post));
assert.equal(ctx.fbUnreadN(),1);
