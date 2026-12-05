#!/usr/bin/env node
/* ナレッジの評価（20問）。本番の掲示板・申し送り・マニュアルを「読むだけ」で使い、検索の当たり具合を測る。
   使い方：
     node tools/kb-eval.mjs            … 文字＋意味の検索（端末と同じ）
     node tools/kb-eval.mjs --nosem    … 文字の検索だけ
     node tools/kb-eval.mjs --ai       … AIの答えまで試す（環境変数 GEMINI_API_KEY が要る。送るのは伏せ字済みの文）
   準備：意味の検索には @huggingface/transformers が要る（このリポジトリには入れない）。
     別の場所で npm i @huggingface/transformers し、KB_TRANSFORMERS にその node_modules/@huggingface/transformers の場所を入れる。
   ・Firebase CLI のログイン中のアカウントで読む。書き込みはしない。読んだ中身はファイルに残さない。
   ・画面には投稿キーの末尾・日付・種類だけを出す（本文・名前は出さない）。AIの答えは伏せ字のまま出す。 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import vm from 'node:vm';

const PROJECT = 'torabunce-ce814';
const ROOT = new URL('../', import.meta.url);
const args = process.argv.slice(2);
const NOSEM = args.includes('--nosem'), AI = args.includes('--ai');

function get(path) {
  const out = execFileSync('firebase', ['database:get', path, '--project', PROJECT], { encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
  return JSON.parse(out || 'null');
}
const K = { console, btoa, atob, Date, Math, JSON, Float32Array };
vm.createContext(K);
vm.runInContext(readFileSync(new URL('kb.js', ROOT), 'utf8'), K);

const set = JSON.parse(readFileSync(new URL('tools/kb-eval.json', ROOT), 'utf8')).questions;
console.log('本番のデータを読んでいます…');
const board = get('/board') || {}, data = get('/data') || {}, imgs = get('/kb/img') || {};
const docs = K.kbCollect(data, board, imgs);
const ix = K.kbIndex(docs);
console.log(`記録 ${docs.length} 件（掲示板 ${docs.filter(d => d.kind === 'board').length}）`);

let vecs = null, embed = null;
if (!NOSEM) {
  const tfPath = process.env.KB_TRANSFORMERS;
  if (!tfPath) { console.error('KB_TRANSFORMERS が空です（--nosem で文字の検索だけ測れます）'); process.exit(1); }
  const { pipeline, env } = await import(pathToFileURL(tfPath.replace(/\/$/, '') + '/dist/transformers.node.mjs').href).catch(() => import(tfPath));
  env.allowRemoteModels = false; env.allowLocalModels = true;
  env.localModelPath = new URL('models/', ROOT).pathname;
  const ex = await pipeline('feature-extraction', K.KB_MODEL, { dtype: 'q8' });
  embed = async (texts) => {
    const out = await ex(texts, { pooling: 'mean', normalize: true });
    const dim = out.dims[out.dims.length - 1], arr = out.data, res = [];
    for (let i = 0; i < texts.length; i++) res.push(Float32Array.from(arr.subarray(i * dim, (i + 1) * dim)));
    return res;
  };
  const t0 = Date.now();
  vecs = {};
  for (let i = 0; i < docs.length; i += 16) {
    const b = docs.slice(i, i + 16);
    const vs = await embed(b.map(d => '検索文書: ' + d._emb));
    b.forEach((d, j) => { vecs[d.key] = { h: d._h, f: K.kbDequant(K.kbQuant(vs[j])) }; }); /* 端末と同じく縮めてから使う */
  }
  console.log(`意味の数値を作成 ${((Date.now() - t0) / 1000).toFixed(1)} 秒`);
}

const tail = (id) => String(id).slice(-6);
const ds = (d) => d.ts ? new Date(d.ts).toISOString().slice(5, 10) : '--';
let hit = 0, total = 0, noneOk = 0, noneN = 0, falseWeak = 0, paraHit = 0, paraN = 0;
const lines = [];
for (const Q of set) {
  const qv = embed ? (await embed(['検索クエリ: ' + Q.q]))[0] : null;
  const r = K.kbRank(ix, Q.q, qv, vecs);
  const weak = K.kbWeak(r);
  const top = r.hits.slice(0, K.KB_SHOW);
  const shown = top.flatMap((h, i) => [{ id: h.doc.id, rank: i + 1 }].concat(h.dups.map(d => ({ id: d.id, rank: i + 1 }))));
  const z = r.semZ == null ? '  -  ' : r.semZ.toFixed(2).padStart(5);
  const sig = `z=${z} 文字=${r.bmCover.toFixed(2)}${weak ? ' 【足りない】' : ''}${r.missing.length ? ' 無い語:' + r.missing.join(',') : ''}`;
  if (Q.none) {
    noneN++; if (weak || r.missing.length) noneOk++;
    lines.push(`Q${String(Q.n).padStart(2)} ${weak || r.missing.length ? '○' : '×'}（記録なし問題） ${sig}`);
    continue;
  }
  if (!Q.para) total++; else paraN++;
  const found = Q.expect.map(e => shown.find(s => s.id && s.id.endsWith(e))).filter(Boolean);
  const best = found.length ? Math.min(...found.map(f => f.rank)) : null;
  if (best) { if (Q.para) paraHit++; else hit++; }
  if (weak && !Q.para) falseWeak++;
  let extra = '';
  if (Q.expect.length > 1) extra += ` 網羅 ${found.length}/${Q.expect.length}`;
  if (Q.newest) {
    const nw = shown.find(s => s.id.endsWith(Q.newest));
    const old = Q.expect.filter(e => e !== Q.newest).map(e => shown.find(s => s.id.endsWith(e))).filter(Boolean);
    extra += nw && (!old.length || nw.rank <= Math.min(...old.map(o => o.rank))) ? ' 新しい方が上:○' : ' 新しい方が上:×';
  }
  lines.push(`Q${String(Q.n).padStart(2)} ${best ? '○ ' + best + '位' : '×    '}${extra} ${sig}` +
    (best ? '' : `\n      上位: ${top.map(h => `${h.doc.kind}:${tail(h.doc.id)}(${ds(h.doc)})`).join(' ')}`));
}
console.log('\n' + lines.join('\n'));
console.log(`\n上位${K.KB_SHOW}件に正解：${hit}/${total}（目安 16 以上）　記録なし問題の抑止：${noneOk}/${noneN}　正解があるのに「足りない」：${falseWeak}　言い換え：${paraHit}/${paraN}`);

if (AI) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) { console.error('GEMINI_API_KEY が空です'); process.exit(1); }
  const { buildAskRequest, parseAsk } = await import(new URL('worker/src/ask.js', ROOT).href);
  const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  const mc = K.kbMaskCtx(K.kbNamesFrom(data));
  console.log(`\n■ AIの答え（${model}、伏せ字のまま表示）`);
  for (const Q of set) {
    const qv = embed ? (await embed(['検索クエリ: ' + Q.q]))[0] : null;
    const r = K.kbRank(ix, Q.q, qv, vecs);
    if (!r.hits.length) { console.log(`Q${Q.n} 根拠なし`); continue; }
    const pl = K.kbAskPayload(Q.q, r.hits, mc);
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(buildAskRequest(pl))
    });
    if (!res.ok) { console.log(`Q${Q.n} エラー ${res.status}`); if (res.status === 429) break; continue; }
    const out = parseAsk(await res.json(), pl.docs.length);
    const chk = out && K.kbCheckAnswer(out, pl.docs.length);
    console.log(`\nQ${Q.n} ${Q.q}\n  ${chk ? '' : '【確認で不合格】'}${out ? out.answer.replace(/\n/g, '\n  ') : '（読めない返事）'}`);
    await new Promise(r => setTimeout(r, 4500)); /* 無料枠の1分あたりの上限に当たらないように */
  }
}
