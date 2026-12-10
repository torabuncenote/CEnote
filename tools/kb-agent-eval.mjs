/* ナレッジの「AIが道具を使って考える」（/agent）を、本番のデータと本物の Gemini で試す。読むだけで何も書かない。
     GEMINI_API_KEY=… node tools/kb-agent-eval.mjs "今月のロボット手術は何件？" ["質問2" …]
     GEMINI_API_KEY=… node tools/kb-agent-eval.mjs --serve   … 手元の中継役（127.0.0.1:8787）。プレビュー（localhost:8080/?preview=…）のナレッジが本物の Gemini で答える
   ・キーは自分の端末で入れる（チャットやファイルに書かない）
   ・AIへ送るのはアプリと同じ伏せ字済みの文。画面に出す答えも伏せ字のまま（名前を出さない）
   ・index.html から道具が使う関数だけを切り出して動かす（意味の検索は使わず文字の一致だけ） */
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import vm from 'node:vm';
import http from 'node:http';
import { validateAgent, buildAgentRequest, parseAgent } from '../worker/src/ask.js';

const ROOT = new URL('../', import.meta.url);
const PROJECT = 'torabunce-ce814';
const qs = process.argv.slice(2).filter(a => !a.startsWith('--'));
const DRY = process.argv.includes('--dry');   /* AIを呼ばず、道具だけを1回ずつ動かして結果（伏せ字）を見る */
const key = process.env.GEMINI_API_KEY;
if (!key && !DRY && !process.argv.includes('--front')) { console.error('GEMINI_API_KEY が空です'); process.exit(1); }
const SERVE = process.argv.includes('--serve');
/* --front：キーを持たない入口（8080番）。アプリの画面を出し、/agent だけ手元の中継役（8787番）へ回す。
   横のブラウザは別の番号への問い合わせを止めるので、いつものプレビュー（8080番・記録の入った画面）から本物の AI を試すときに使う */
if (process.argv.includes('--front')) {
  const { statSync, createReadStream } = await import('node:fs');
  const rootPath = new URL('../', import.meta.url).pathname;
  const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', css: 'text/css', txt: 'text/plain; charset=utf-8' };
  const okHost = h => /^(localhost|127\.0\.0\.1):8080$/.test(h || '');   /* 別のサイトからの呼び出し・名前の付け替え（DNS rebinding）を断る */
  http.createServer(async (req, res) => {
    if (!okHost(req.headers.host)) { res.writeHead(403); return res.end(); }
    if (req.method === 'POST' && req.url === '/agent') {
      const o = req.headers.origin || '';
      if (!['http://localhost:8080', 'http://127.0.0.1:8080'].includes(o) || !/^application\/json/.test(req.headers['content-type'] || '')) { res.writeHead(403); return res.end(); }
      let raw = ''; for await (const c of req) { raw += c; if (raw.length > 2500000) break; }
      try {
        const r = await fetch('http://127.0.0.1:8787/agent', { method: 'POST', headers: { 'content-type': 'application/json', origin: o }, body: raw });
        res.writeHead(r.status, { 'content-type': 'application/json; charset=utf-8' }); return res.end(await r.text());
      } catch (e) { res.writeHead(502, { 'content-type': 'application/json' }); return res.end('{"error":"no_local_ai"}'); }
    }
    if (req.method !== 'GET') { res.writeHead(404); return res.end(); }
    let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    /* --data=フォルダ：プレビューに入れる本番の写し（data.json・board.json）。リポジトリの外に置き、手元の画面にだけ渡す */
    const dataDir = (process.argv.find(x => x.startsWith('--data=')) || '').slice(7);
    if (dataDir && (path === '/__pv/data.json' || path === '/__pv/board.json')) {
      const fp2 = dataDir.replace(/\/$/, '') + '/' + path.slice(6);
      try { statSync(fp2); } catch (e) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
      return createReadStream(fp2).pipe(res);
    }
    if (path.endsWith('/')) path += 'index.html';
    if (path.split('/').some(s => s.startsWith('.') || s === '..') || /\.xlsx$/i.test(path)) { res.writeHead(404); return res.end(); }
    const fp = rootPath + path.replace(/^\/+/, '');
    try { if (!statSync(fp).isFile()) throw 0; } catch (e) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': TYPES[(fp.split('.').pop() || '').toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' });
    createReadStream(fp).pipe(res);
  }).listen(8080, '127.0.0.1', () => console.log('入口（8080番）を動かしています'));
  await new Promise(() => {});
}
if (!qs.length && !DRY && !SERVE) { console.error('質問を1つ以上渡してください'); process.exit(1); }
const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';

/* index.html から、名前で呼ばれている関数・定数をたどって切り出す */
const html = readFileSync(new URL('index.html', ROOT), 'utf8');
const defs = Object.create(null);   /* toString などの名前で辞書の元の関数を拾わないように */
const reFn = /^function ([A-Za-z_$][\w$]*)\s*\(/gm;
let m;
function blockEnd(src, i) {
  let d = 0, q = null, esc = false;
  for (; i < src.length; i++) {
    const c = src[i];
    if (q) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === q) q = null; continue; }
    if (c === '"' || c === "'" || c === '`') { q = c; continue; }
    if (c === '/' && src[i + 1] === '/') { i = src.indexOf('\n', i); continue; }
    if (c === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i) + 1; continue; }
    if (c === '{') d++;
    else if (c === '}') { d--; if (d === 0) return i + 1; }
  }
  return -1;
}
while ((m = reFn.exec(html))) { const s = m.index, e = blockEnd(html, html.indexOf('{', s)); if (e > 0 && !defs[m[1]]) defs[m[1]] = html.slice(s, e); }
/* 定数（大文字の名前）。D は本番のデータを入れるので切り出さない。複数行の [ ] { } は対応する括弧まで */
const reVar = /^var ([A-Za-z_$][\w$]*)\s*=\s*/gm;
while ((m = reVar.exec(html))) {
  if (m[1] === 'D' || defs[m[1]]) continue;
  const v0 = m.index + m[0].length, c = html[v0];
  let e;
  if (c === '{' || c === '[' || c === '(') {
    const open = c, close = c === '{' ? '}' : c === '[' ? ']' : ')'; let d = 0, q = null, esc = false;
    for (e = v0; e < html.length; e++) {
      const ch = html[e];
      if (q) { if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === q) q = null; continue; }
      if (ch === '"' || ch === "'" || ch === '`') { q = ch; continue; }
      if (ch === '/' && html[e + 1] === '/') { e = html.indexOf('\n', e); continue; }
      if (ch === '/' && html[e + 1] === '*') { e = html.indexOf('*/', e) + 1; continue; }
      if (ch === open) d++; else if (ch === close) { d--; if (d === 0) { e++; break; } }
    }
    if (c === '(') e = html.indexOf('\n', e);   /* (function(){…})(); の後ろまで */
  } else e = html.indexOf('\n', v0);
  defs[m[1]] = html.slice(m.index, e).replace(/;?\s*$/, ';');
}
const want = ['opsItemsOf', 'opsItemFilled', 'opsItemDept', 'opsItemCat', 'opsItemName', 'opsItemStaff', 'opsItemIsRobot', 'opsItemIsLap', 'opsItemScopeReq',
  'opsItemStartMin', 'opsItemTitle', 'opsItemTimeLabel', 'ocKind', 'ocKindLabel', 'hdCountN', 'hdCountSpFilled', 'hdWardN', 'hdEmCount', 'hdCountTotal',
  'mwItems', 'mwItemFilled', 'mwCount', 'getDutyCfg', 'getShiftForDay', 'eduCatItems', 'getDutyMaster', 'supMasterOf', 'devMasterOf', 'detectPHI', 'GD_CARDS', 'GD_FAQ', 'jpHolidayName'];
const got = new Set(), order = [];
function need(n) {
  if (got.has(n) || !defs[n]) return; got.add(n);
  const src = defs[n];
  for (const id of new Set(src.match(/[A-Za-z_$][\w$]*/g))) if (id !== n && defs[id]) need(id);
  order.push(src);
}
want.forEach(need);
async function gemini(body, retry) {
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body)
  });
  const j = await r.json();
  if (r.status === 400 && body.generationConfig && body.generationConfig.thinkingConfig) {
    console.log('  （考える量の指定が使えないモデルなので外します）');
    const b2 = Object.assign({}, body, { generationConfig: Object.assign({}, body.generationConfig) }); delete b2.generationConfig.thinkingConfig;
    return gemini(b2, retry);
  }
  if ((r.status === 503 || r.status === 500) && (retry || 0) < 3) { await new Promise(res => setTimeout(res, 2000)); return gemini(body, (retry || 0) + 1); }
  if (!r.ok) throw new Error('Gemini ' + r.status + ' ' + JSON.stringify(j).slice(0, 300));
  return j;
}
if (SERVE) {
  /* プレビューの画面から1手ずつ受けて Gemini に取り次ぐ（受付の /agent と同じ確認を通す）。手元の 127.0.0.1 だけで待つ */
  const ORIGINS = ['http://localhost:8080', 'http://127.0.0.1:8080', 'http://localhost:8787', 'http://127.0.0.1:8787'];
  const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', css: 'text/css', onnx: 'application/octet-stream', txt: 'text/plain; charset=utf-8' };
  const { statSync, createReadStream } = await import('node:fs');
  const rootPath = new URL('.', ROOT).pathname;
  http.createServer(async (req, res) => {
    const origin = req.headers.origin || '';
    if (!/^(localhost|127\.0\.0\.1):8787$/.test(req.headers.host || '')) { res.writeHead(403); return res.end(); }
    /* アプリの画面も出す（同じ場所からなら、横のブラウザでも /agent に届く）。リポジトリの中のファイルだけ、隠しファイルは出さない */
    if (req.method === 'GET') {
      let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (path.endsWith('/')) path += 'index.html';
      if (path.split('/').some(s => s.startsWith('.') || s === '..') || /\.xlsx$/i.test(path)) { res.writeHead(404); return res.end(); }
      const fp = rootPath + path.replace(/^\/+/, '');
      try { if (!statSync(fp).isFile()) throw 0; } catch (e) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'content-type': TYPES[(fp.split('.').pop() || '').toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' });
      return createReadStream(fp).pipe(res);
    }
    const h = { 'Access-Control-Allow-Origin': ORIGINS.includes(origin) ? origin : ORIGINS[0], 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'content-type', 'content-type': 'application/json; charset=utf-8' };
    if (req.method === 'OPTIONS') { res.writeHead(204, h); return res.end(); }
    if (req.method !== 'POST' || req.url !== '/agent' || !ORIGINS.includes(origin) || !/^application\/json/.test(req.headers['content-type'] || '')) { res.writeHead(404, h); return res.end('{"error":"not_found"}'); }
    let raw = ''; for await (const c of req) { raw += c; if (raw.length > 2500000) break; }
    let out, st = 200;
    try {
      const body = JSON.parse(raw), bad = validateAgent(body);
      if (bad) { st = 400; out = { error: bad }; }
      else {
        /* 受付の指示（ask.js）を直したら、止めずにそのまま使う（直した時刻が変わったときだけ読み直す） */
        const { statSync } = await import('node:fs');
        const mt = statSync(new URL('../worker/src/ask.js', import.meta.url)).mtimeMs;
        const A = await import('../worker/src/ask.js?t=' + mt);
        const bad2 = A.validateAgent(body);
        if (bad2) { st = 400; out = { error: bad2 }; }
        else { out = A.parseAgent(await gemini(A.buildAgentRequest(body))); if (!out) { st = 502; out = { error: 'bad_answer' }; } }
      }
    } catch (e) { st = 502; out = { error: /503/.test(e.message) ? 'busy' : 'upstream' }; console.log('  失敗：' + e.message.slice(0, 120)); }
    const calls = (out.parts || []).filter(p => p.functionCall).map(p => p.functionCall.name);
    console.log(new Date().toLocaleTimeString('ja-JP') + '  ' + st + '  ' + (calls.join('・') || out.error || ''));
    res.writeHead(st, h); res.end(JSON.stringify(out));
  }).listen(8787, '127.0.0.1', () => console.log('手元の中継役を動かしています。プレビューは http://localhost:8787/?preview=3 で開き、ナレッジで質問してください。止めるときは Ctrl-C'));
} else {
const D = JSON.parse(execFileSync('firebase', ['database:get', '/data', '--project', PROJECT], { encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 }) || 'null') || {};
const board = JSON.parse(execFileSync('firebase', ['database:get', '/board', '--project', PROJECT], { encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 }) || 'null') || {};
const ctx = { console, Date, Math, JSON, Float32Array, Array, Object, String, Number, RegExp, parseInt, Promise, setTimeout, D, _boardData: board, _viewMode: 'ce', currentUser: null };
vm.createContext(ctx);
for (const src of order) { try { new vm.Script(src); } catch (e) { console.error("切り出し失敗:", src.slice(0, 80)); } }
vm.runInContext(order.join("\n"), ctx);
vm.runInContext('function applyStaffAdjustments(){}', ctx);
vm.runInContext(readFileSync(new URL('kb.js', ROOT), 'utf8'), ctx);
const K = ctx;
K.KB.sem = 'off';

const now = new Date();
if (DRY) {
  const ag = { ctx: K.kbMaskCtx(K.kbAgNames()), ev: [null] };
  const ym = K.kbYmdOf(now).slice(0, 7), from = ym + '-01', to = K.kbYmdOf(new Date(now.getFullYear(), now.getMonth() + 1, 0));
  const tries = [
    ['count_cases', { kind: 'ope', robot: true, from, to, group_by: 'procedure' }],
    ['count_cases', { kind: 'all', from, to, group_by: 'staff' }],
    ['count_work', { kind: 'oc', from, to, group_by: 'staff' }],
    ['count_work', { kind: 'hd', from, to, group_by: 'type' }],
    ['count_work', { kind: 'mw', from, to }], ['count_work', { kind: 'psg', from, to }],
    ['count_work', { kind: 'duty', duty: 'カテ', from, to, group_by: 'staff' }],
    ['get_day', { date: K.kbYmdOf(new Date(now.getTime() - 864e5)) }],
    ['get_shift', { from: K.kbYmdOf(now), to: K.kbYmdOf(now) }],
    ['get_absences', { from: '2026-11-01', to: '2026-11-30' }],
    ['get_master', { kind: 'ope' }], ['get_master', { kind: 'duties' }], ['get_master', { kind: 'staff' }],
    ['search_records', { query: 'HUGO ドレープ' }]
  ];
  for (const [n, a] of tries) {
    const r = await K.kbRunTool(ag, n, a);
    const s = JSON.stringify(r.masked);
    console.log(K.kbToolLabel(n, a) + '\n  → ' + s.length + '字 ' + s.slice(0, 220));
  }
  process.exit(0);
}
for (const q of qs) {
  const t0 = Date.now();
  const ag = { q, ctx: K.kbMaskCtx(K.kbAgNames()), ev: [null], steps: [] };
  const contents = [{ role: 'user', parts: [{ text: '今日は ' + K.kbYmdOf(now) + '（' + K.KB_WD[now.getDay()] + '曜）。\n【質問】' + K.kbMask(ag.ctx, q).slice(0, 300) }] }];
  console.log('\n■ ' + K.kbMask(ag.ctx, q));
  let ans = null;
  for (let i = 0; i < K.KB_AGENT_STEPS && !ans; i++) {
    const body = { contents, final: i >= K.KB_AGENT_STEPS - 1 };
    const bad = validateAgent(body);
    if (bad) { console.log('  受付で弾かれる形：' + bad); break; }
    const out = parseAgent(await gemini(buildAgentRequest(body)));
    if (!out) { console.log('  返事が読めない'); break; }
    contents.push({ role: 'model', parts: out.parts });
    const calls = out.parts.filter(p => p.functionCall).map(p => p.functionCall);
    const fin = calls.find(c => c.name === 'answer');
    if (fin) { ans = K.kbAgCheck(fin.args, ag.ev.length - 1) || { answer: '（番号が合わない）' + fin.args.text }; break; }
    const rs = [];
    for (const c of calls) {
      const a = K.kbAgUnmaskArgs(ag.ctx, c.args);
      console.log('  ' + (i + 1) + '. ' + K.kbMask(ag.ctx, K.kbToolLabel(c.name, a)));
      const r = await K.kbRunTool(ag, c.name, a);
      const s = JSON.stringify(r.masked);
      console.log('     → ' + s.slice(0, 260) + (s.length > 260 ? '…' : ''));
      rs.push({ functionResponse: { name: c.name, response: r.masked } });
    }
    contents.push({ role: 'user', parts: rs });
  }
  console.log('  答え（伏せ字のまま）：' + (ans ? ans.answer : '（なし）'));
  console.log('  ' + ((Date.now() - t0) / 1000).toFixed(1) + '秒・AIの手 ' + Math.ceil((contents.length - 1) / 2));
}
}
