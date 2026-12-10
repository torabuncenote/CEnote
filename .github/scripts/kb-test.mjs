/* ナレッジ（kb.js と worker/）の単体試験。node .github/scripts/kb-test.mjs
   架空のデータだけを使う（本番のデータは読まない）。 */
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { handle, verifyIdToken } from '../../worker/src/index.js';
import { validateAsk, validateOcr, buildAskRequest, parseAsk, parseExpand, validateExpand, validateAgent, buildAgentRequest, parseAgent, AGENT_TOOL_NAMES } from '../../worker/src/ask.js';

let fails = 0, n = 0;
function t(name, cond) { n++; if (cond) console.log('  ✓ ' + name); else { fails++; console.log('  ✗ ' + name); } }

const ctx = { console, btoa, atob, Date, Math, JSON, Float32Array, Array, Object, String, Number, RegExp, parseInt, Promise, setTimeout };
vm.createContext(ctx);
vm.runInContext(readFileSync(new URL('../../kb.js', import.meta.url), 'utf8'), ctx);
const K = ctx;

console.log('■ 文字の区切り');
t('英数字は1語、かな漢字は2文字ずつ', JSON.stringify(K.kbTokens('VA回診のルール')) === JSON.stringify(['va', '回診', '診の', 'のル', 'ルー', 'ール']));
t('全角英数字もそろえる', K.kbTokens('ＤＦＰＰ')[0] === 'dfpp');
const qw = K.kbQueryTokens('DFPPのアルブミンっていくつ？');
t('質問のひらがなだけの2文字は捨てる', !qw['って'] && !qw['いく'] && qw['dfpp'] === 1);
t('言い換え（HUGO→ヒューゴ）', K.kbQueryTokens('HUGOのドレープ')['ヒュ'] === 0.6);

console.log('■ 集める・探す');
const now = Date.parse('2026-12-01');
const D = {
  stf: ['山田 太郎', '佐藤 花子'],
  pages: { '2026-11-10': { memos: [{ text: 'HUGO搬入しておく', ts: Date.parse('2026-11-10'), uid: 'u1' }], hdMemos: [{ text: 'DFPPオーダー入ってません', ts: Date.parse('2026-11-10'), uid: 'u2', replies: { r1: { text: '確認しました' } } }] } },
  manual: { 'PSG 装着': { text: 'センサーを付ける順番' }, '空': { text: '' } },
  ocFlow: '呼ばれたらまず折り返す'
};
const board = {
  a: { title: 'Hugo', text: 'スクエア型配置の際のスコープ準備ですが、結腸切除は0°を、直腸切除は0°と30°を準備してください。', ts: Date.parse('2026-09-03') },
  b: { title: 'Hugo', text: 'スクエア型のスコープは2本準備しておいて下さい。結腸→0°スタート、30°スタンバイ。直腸→30°スタート、0°スタンバイ', ts: Date.parse('2026-11-21') },
  c: { title: 'DFPP', text: 'アルブミンが6本で切られてしまうため最近オーダーが少ないことがあります。', ts: Date.parse('2026-09-09') },
  d: { title: 'HUGOのドレープ掛け', text: 'ドレープ掛けの立ち会いをなくし当院職員だけで行うこととします。Til角度の声かけ、Simの残数％の確認よろしくお願いします。', ts: Date.parse('2026-10-30'), media: ['x'] },
  e: { title: '', text: 'HUGOのドレープ掛けについて ドレープ掛けの立ち合いをなくし当院職員だけで行う事とします。Til角度の声掛け、Simの残数％の確認よろしくお願いします。', ts: Date.parse('2026-11-04') }
};
const docs = K.kbCollect(D, board, { d: { t: '写真：アームの先端を向かい合わせに' } });
t('掲示板5・申し送り2・マニュアル1（空は除く）・OC1', docs.length === 9);
t('写真の文字を文書に足す', docs.find(x => x.id === 'd').img.indexOf('アーム') !== -1);
t('返信も本文に入る', docs.find(x => x.kind === 'hdmemo').text.indexOf('確認しました') !== -1);
t('キーに使えない文字は置き換える', docs.every(x => !/[.#$\[\]\/]/.test(x.key)));
const ix = K.kbIndex(docs);
let r = K.kbRank(ix, 'DFPPのアルブミンはいくつまで？', null, null, now);
t('DFPPの投稿が1位', r.hits[0].doc.id === 'c');
r = K.kbRank(ix, 'Hugoのスクエア型、スコープは何度？', null, null, now);
t('新旧があるときは新しい方が上', r.hits[0].doc.id === 'b');
r = K.kbRank(ix, 'HUGOのドレープ掛け', null, null, now);
const top = r.hits[0];
t('同じ内容の2件は1件にまとめ、新しい方を残す', top.doc.id === 'e' && top.dups.length === 1 && top.dups[0].id === 'd');
r = K.kbRank(ix, 'CHDFの回路交換は何時間ごと？', null, null, now);
t('どこにも無い言葉を知らせる', r.missing.indexOf('chdf') !== -1);
t('「何時間」のような問いの言葉は数えない', r.missing.indexOf('何時間') === -1);
t('短い言い換え（BI）が別の言葉の一部に当たっても「ある」としない', K.kbMissingTerms(K.kbIndex(K.kbCollect({}, { x: { title: 'ambient', text: 'ドレープ', ts: 1 } }, {})), 'バイオロジカルインジケータ').length === 1);
t('言い換えの仲間があれば「無い言葉」にしない', K.kbMissingTerms(K.kbIndex(K.kbCollect({}, { x: { title: 'HUGO', text: 'ドレープ', ts: 1 } }, {})), 'ヒューゴのドレープ').length === 0);
t('関係ない質問は「足りない」', K.kbWeak(K.kbRank(ix, 'ECMOのプライミング', null, null, now)));
t('意味検索なしでも、関係ある質問は足りる', !K.kbWeak(K.kbRank(ix, 'DFPPのアルブミン', null, null, now)));

console.log('■ 待たない仕組み');
t('時間切れなら決めた値で先へ進む', await K.kbTimeout(new Promise(() => {}), 20, 'x') === 'x');
t('間に合えば元の値', await K.kbTimeout(Promise.resolve('y'), 50, 'x') === 'y');

console.log('■ 意味の数値');
const v = new Float32Array(256).map((_, i) => Math.sin(i));
let nn = Math.sqrt(v.reduce((s, x) => s + x * x, 0)); for (let i = 0; i < v.length; i++) v[i] /= nn;
const qz = K.kbQuant(v), back = K.kbDequant(qz);
t('縮めても向きはほぼ同じ（cos>0.999）', K.kbDot(v, back) > 0.999);
t('保存形は400文字以内（ルールの上限）', qz.v.length <= 400);
const vecs = {}; docs.forEach(d => { vecs[d.key] = { h: d._h, f: d.id === 'c' ? back : new Float32Array(256).fill(1 / 16) }; });
r = K.kbRank(ix, 'まったく別の言い方', back, vecs, now);
t('意味の近さだけでも順位が付く', r.hits[0].doc.id === 'c');

console.log('■ 抜き出し');
const sn = K.kbSnippet(board.c.title ? docs.find(x => x.id === 'c') : null, 'アルブミン');
t('質問の言葉に印を付ける', sn.indexOf('<mark>アルブミン</mark>') !== -1);
t('端のひらがなだけの一致には印を付けない', K.kbMark('緊急のスペース', 'Hugoのスクエア').indexOf('<mark>') === -1);
t('HTMLを無害にする', K.kbMark('<b>DFPP</b>', 'dfpp').indexOf('<b>') === -1);

console.log('■ 伏せ字');
const mc = K.kbMaskCtx(K.kbNamesFrom(D));
const src = '山田さんと佐藤 花子が担当。川辺医師とDr.森野の指示。岡沢師長6101、リハ（受付6199）に電話。担当は星野さん070-0000-1111。パスワードは[5611]。PWは123456。@松林 一郎 よろしく。患者さんと看護師さんへ。';
const m = K.kbMask(mc, src);
['山田', '佐藤', '川辺', '森野', '岡沢', '6101', '6199', '星野', '070-0000-1111', '5611', '123456', '松林'].forEach(w => t('「' + w + '」を伏せる', m.indexOf(w) === -1));
t('役割の言葉（患者さん・看護師さん）は残す', m.indexOf('患者さん') !== -1 && m.indexOf('看護師さん') !== -1);
const yph = K.kbMask(mc, '山田さん').replace('さん', '');
t('同じ人は同じ伏せ字', /^［人物\d+］$/.test(yph) && m.indexOf(yph + 'さんと') === 0);
t('戻すと元の文になる', K.kbUnmask(mc, m) === src);
t('知らない伏せ字はそのまま', K.kbUnmask(mc, '［人物99］') === '［人物99］');

console.log('■ AIの答えの確認');
t('番号付きの答えは通す', K.kbCheckAnswer({ answer: '10mmHgです [1]', cites: [1], none: false }, 3) !== null);
t('範囲外の番号は通さない', K.kbCheckAnswer({ answer: '[5]', cites: [5], none: false }, 3) === null);
t('番号の無い答えは通さない', K.kbCheckAnswer({ answer: 'たぶん5本', cites: [], none: false }, 3) === null);
t('「記載なし」は番号が無くても通す', K.kbCheckAnswer({ answer: '記載が見つかりませんでした。', cites: [], none: true }, 3).none === true);
const pl = K.kbAskPayload('山田さんに聞いたDFPPの件', K.kbRank(ix, 'DFPP', null, null, now).hits, mc);
const pl2 = K.kbAskPayload('DFPP', K.kbRank(ix, 'DFPP', null, null, now).hits, mc, t => t.indexOf('アルブミン') !== -1);
t('患者情報の疑いがある根拠は本文を送らない（番号は保つ）', pl2.docs[0].text.indexOf('送っていません') !== -1 && pl2.docs[0].n === 1);
t('送る中身は伏せ字済み・形が正しい', pl.q.indexOf('山田') === -1 && validateAsk(pl) === null);

console.log('■ 中継役：形の確認');
t('長すぎる質問は断る', validateAsk({ q: 'あ'.repeat(301), docs: [{ n: 1, text: 'x' }] }) === 'bad_q');
t('根拠の番号が変なら断る', validateAsk({ q: 'a', docs: [{ n: 0, text: 'x' }] }) === 'bad_doc');
t('画像以外は断る', validateOcr({ images: ['data:text/html;base64,AAAA'] }) === 'bad_image');
const req = buildAskRequest({ q: '質問', docs: [{ n: 1, ds: '2026-11-21', kind: '掲示板', cat: 'オペ室', text: '本文' }] });
t('Gemini への形：JSONで返させる', req.generationConfig.response_mime_type === 'application/json' && req.contents[0].parts[0].text.indexOf('【根拠1】2026-11-21') === 0);
t('Gemini の返事を読む', parseAsk({ candidates: [{ content: { parts: [{ text: '{"answer":"a [1]","cites":[1,9],"none":false}' }] } }] }, 2).cites.join() === '1');

t('言い換え：伏せ字を含む語・空の語は捨てる', JSON.stringify(parseExpand({ candidates: [{ content: { parts: [{ text: '{"terms":["気腹"," ","［人物1］","Hugo"]}' }] } }] }).terms) === '["気腹","Hugo"]');
t('言い換え：読めない返事は空', parseExpand({}).terms.length === 0 && validateExpand({ q: '' }) === 'bad_q');
t('言い換え（端末側）：8語まで・30字まで', K.kbExpandTerms({ terms: ['a'.repeat(40), 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'] }).length === 8 && K.kbExpandTerms({ terms: ['a'.repeat(40)] })[0].length === 30);

console.log('■ 中継役：ログインの確認');
const kp = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const pub = await crypto.subtle.exportKey('jwk', kp.publicKey);
const b64u = (buf) => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function mkToken(claims, kid = 'k1') {
  const h = b64u(JSON.stringify({ alg: 'RS256', kid })), p = b64u(JSON.stringify(claims));
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', kp.privateKey, new TextEncoder().encode(h + '.' + p));
  return h + '.' + p + '.' + b64u(sig);
}
const nowS = Math.floor(Date.now() / 1000);
const good = { aud: 'torabunce-ce814', iss: 'https://securetoken.google.com/torabunce-ce814', sub: 'uid1', iat: nowS - 10, exp: nowS + 3000, auth_time: nowS - 10 };
const calls = [];
const fakeFetch = async (url, opt) => {
  calls.push(String(url));
  if (String(url).indexOf('jwk/securetoken') !== -1) return new Response(JSON.stringify({ keys: [Object.assign({ kid: 'k1' }, pub)] }), { headers: { 'cache-control': 'max-age=3600' } });
  if (String(url).indexOf('/access/uid1.json') !== -1) return new Response('true');
  if (String(url).indexOf('/access/') !== -1 || String(url).indexOf('/admins/') !== -1) return new Response('null');
  if (String(url).indexOf('generativelanguage') !== -1) {
    const body = JSON.parse(opt.body);
    if (opt.headers['x-goog-api-key'] !== 'TESTKEY') return new Response('{}', { status: 403 });
    if (body.tools) return new Response(JSON.stringify({ candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'count_cases', args: { kind: 'ope', from: '2026-12-01', to: '2026-12-31' } }, thoughtSignature: 'SIG', extra: 1 }] } }] }));
    const isOcr = !!body.contents[0].parts[0].inline_data;
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: isOcr ? '1. 手順' : '{"answer":"答え [1]","cites":[1],"none":false}' }] } }] }));
  }
  return new Response('not found', { status: 404 });
};
t('正しいトークンは通す', await verifyIdToken(await mkToken(good), fakeFetch) === 'uid1');
t('別のプロジェクトのトークンは弾く', await verifyIdToken(await mkToken(Object.assign({}, good, { aud: 'other' })), fakeFetch) === null);
t('期限切れは弾く', await verifyIdToken(await mkToken(Object.assign({}, good, { exp: nowS - 1 })), fakeFetch) === null);
const tok = await mkToken(good);
const forged = tok.slice(0, -4) + (tok.slice(-4) === 'AAAA' ? 'BBBB' : 'AAAA');
t('署名を書き換えたものは弾く', await verifyIdToken(forged, fakeFetch) === null);
const kv = new Map();
const env = { GEMINI_KEY: 'TESTKEY', ALLOWED_ORIGINS: 'https://torabuncenote.github.io', KB: { get: async k => kv.get(k) || null, put: async (k, v) => kv.set(k, v) } };
const mkReq = (path, body, token, origin = 'https://torabuncenote.github.io') => new Request('https://w.example' + path, {
  method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token, origin }, body: JSON.stringify(body)
});
let res = await handle(mkReq('/ask', pl, tok), env, fakeFetch);
let j = await res.json();
t('承認済みの職員の質問に答える', res.status === 200 && j.answer === '答え [1]' && res.headers.get('access-control-allow-origin') === 'https://torabuncenote.github.io');
res = await handle(mkReq('/ask', pl, await mkToken(Object.assign({}, good, { sub: 'uid2' }))), env, fakeFetch);
t('承認されていない人は断る', res.status === 403);
res = await handle(mkReq('/ask', pl, 'xxx'), env, fakeFetch);
t('トークンが無ければ断る', res.status === 401);
res = await handle(mkReq('/ocr', { images: ['data:image/jpeg;base64,AAAA'] }, tok), env, fakeFetch);
j = await res.json();
t('写真の書き起こし', res.status === 200 && j.text === '1. 手順');
res = await handle(mkReq('/expand', { q: 'お腹をふくらませる圧' }, tok), env, fakeFetch);
j = await res.json();
t('言い換えの入口も同じ確認を通って答える', res.status === 200 && Array.isArray(j.terms));
res = await handle(mkReq('/ask', pl, tok), {}, fakeFetch);
t('キーが無いときは準備中', res.status === 503);
res = await handle(mkReq('/ask', pl, tok), { GEMINI_KEY: 'TESTKEY' }, fakeFetch);
t('回数を数える場所（KV）が無いときも準備中（数えずに動かさない）', res.status === 503);
kv.clear();
let last = 200;
for (let i = 0; i < 31; i++) last = (await handle(mkReq('/ask', pl, tok), env, fakeFetch)).status;
t('1人1日30回を超えたら断る', last === 429);
t('質問文をどこにも書いていない（KVは回数だけ）', [...kv.values()].every(v => /^\d+$/.test(v)));

console.log('■ 道具を使って考える（/agent）');
const q0 = { role: 'user', parts: [{ text: '今日は 2026-12-11（木）。\n【質問】今月のロボット手術は何件？' }] };
const fc = { role: 'model', parts: [{ functionCall: { name: 'count_cases', args: { kind: 'ope' } }, thoughtSignature: 'S1', junk: 'x' }] };
const fr = { role: 'user', parts: [{ functionResponse: { name: 'count_cases', response: { total: 3, n: 1 } } }] };
const okb = { contents: [q0, fc, fr] };
t('正しい形は通す', validateAgent(okb) === null);
t('署名は残し、知らない欄は捨てる', okb.clean[1].parts[0].thoughtSignature === 'S1' && !('junk' in okb.clean[1].parts[0]));
t('知らない道具は弾く', validateAgent({ contents: [q0, { role: 'model', parts: [{ functionCall: { name: 'rm_rf', args: {} } }] }, fr] }) === 'bad_part');
t('最後がAIの番なら弾く', validateAgent({ contents: [q0, fc] }) === 'bad_contents');
t('最初が質問でなければ弾く', validateAgent({ contents: [fr] }) === 'bad_q');
t('大きすぎれば弾く', validateAgent({ contents: [q0, { role: 'model', parts: [{ text: 'x'.repeat(170000) }] }, fr] }) === 'too_long');
validateAgent(okb);
t('最後の1手は答えだけ許す', JSON.stringify(buildAgentRequest(Object.assign({ final: true }, okb)).toolConfig.functionCallingConfig.allowedFunctionNames) === '["answer"]');
t('ふだんは全部の道具', buildAgentRequest(okb).toolConfig.functionCallingConfig.allowedFunctionNames.length === AGENT_TOOL_NAMES.length);
const pa = parseAgent({ candidates: [{ content: { parts: [{ text: '今月は3件です' }] } }] });
t('道具を呼ばずに文だけ返したら答えとして扱う', pa.parts[0].functionCall.name === 'answer' && pa.parts[0].functionCall.args.text === '今月は3件です');
t('端末の道具が受付の道具とそろっている', AGENT_TOOL_NAMES.filter(x => x !== 'answer').every(x => x in K.KB_TOOLS));
res = await handle(mkReq('/agent', { contents: [q0] }, tok), env, fakeFetch);
const aj = await res.json();
t('/agent はAIの1手を返す（署名つき）', res.status === 200 && aj.parts[0].functionCall.name === 'count_cases' && aj.parts[0].thoughtSignature === 'SIG' && !('extra' in aj.parts[0]));

console.log('■ 端末の道具');
const R = K.kbRange({}, new Date(2026, 11, 11));
t('期間が無ければ今月', R.from === '2026-12-01' && R.to === '2026-12-31');
t('逆なら入れ替える', K.kbRange({ from: '2026-12-31', to: '2026-12-01' }).from === '2026-12-01');
t('3年より長ければ縮める', K.kbRange({ from: '2000-01-01', to: '2026-12-31' }).from === '2023-12-27');
/* index.html の関数の代わり（架空の症例） */
const it = (o) => Object.assign({ dept: '消化器外科', cat: 'ロボット支援下', name: '低位前方切除術', staff: ['山田 太郎'] }, o);
Object.assign(K, {
  opsItemsOf: (pg, k) => (pg.ops && pg.ops[k + '_items']) || [],
  opsItemFilled: () => true, opsItemIsRobot: x => /ロボット/.test(x.cat), opsItemIsLap: x => /腹腔鏡/.test(x.cat),
  opsItemScopeReq: () => false, opsItemDept: x => x.dept, opsItemCat: x => x.cat, opsItemName: x => x.name,
  opsItemStaff: x => x.staff, opsItemStartMin: x => x.st == null ? null : x.st
});
const D2 = { pages: {
  '2026-12-02': { ops: { ope_items: [it({ st: 540, endTime: 720 }), it({ cat: '腹腔鏡下', staff: ['佐藤 花子'] }), it({ cancelled: true })] } },
  '2026-12-09': { ops: { ope_items: [it({ staff: ['佐藤 花子', 'ヘルプ 次郎'] })] } },
  '2026-11-30': { ops: { ope_items: [it({})] } }
} };
const cc = K.kbToolCountCases({ kind: 'ope', robot: true, from: '2026-12-01', to: '2026-12-31', group_by: 'staff' }, D2);
t('ロボットだけ・中止は別に数える', cc.total === 2 && cc.cancelled === 1);
t('担当者別（1件に2人ならそれぞれ）', JSON.stringify(cc.groups.map(g => g.key + g.n)) === JSON.stringify(['ヘルプ 次郎1', '佐藤 花子1', '山田 太郎1']) || cc.groups.length === 3);
t('平均所要分', cc.avg_min === 180);
const ctxA = K.kbMaskCtx(['山田 太郎']);
const mk = K.kbAgMask(ctxA, cc);
const mkS = JSON.stringify(mk);
t('名簿に無いヘルプの人も伏せ字にする', mkS.indexOf('ヘルプ') === -1 && mkS.indexOf('山田') === -1 && mkS.indexOf('佐藤') === -1);
t('伏せ字は戻せる', K.kbAgUnmaskArgs(ctxA, { staff: mk.groups[0].key }).staff === cc.groups[0].key);
t('答えの番号が範囲外なら使わない', K.kbAgCheck({ text: '3件です [2]', cites: [] }, 1) === null);
t('本文の番号を根拠に足す', JSON.stringify(K.kbAgCheck({ text: '3件です [1]', cites: [] }, 1).cites) === '[1]');
t('まとめて書いた番号も読む', JSON.stringify(K.kbAgCheck({ text: '2件 [1, 4]・[2、3]', cites: [] }, 4).cites) === '[1,4,2,3]');
t('まとめて書いた番号も押せる', (K.kbCiteChips('a [1, 4]').match(/kb-cite/g) || []).length === 2);
t('道具の一言', K.kbToolLabel('count_cases', { kind: 'ope', robot: true, from: '2026-12-01', to: '2026-12-31', group_by: 'dept' }).indexOf('ロボット') !== -1);

console.log(fails ? `\n❌ ${fails}/${n} 件失敗` : `\n✅ ${n} 件すべて成功`);
process.exit(fails ? 1 : 0);
