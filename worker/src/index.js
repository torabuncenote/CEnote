/* CENOTE の中継役（Cloudflare Workers）。ナレッジのAIと、資料（ドライブ）の受け渡し（/drive/…、中身は drive.js）
   入口：/agent（道具を使って考える。1回の呼び出し＝AIの1手）・/ask（答えをまとめる）・/expand（質問を検索語に言い換える）・/ocr（写真の書き起こし）
   役目：①CENOTE のログイン証明（Firebase の IDトークン）を確かめる ②承認済みの職員か確かめる
        ③1人1日の回数を数える（KV が要る） ④Gemini を呼ぶ。Gemini の APIキーはここ（シークレット GEMINI_KEY）にだけ置く。
   送られてくる文は端末で伏せ字済み。質問文や答えは記録しない。 */
import { validateAsk, validateOcr, validateExpand, validateAgent, buildAskRequest, buildOcrRequest, buildExpandRequest, buildAgentRequest, parseAsk, parseExpand, parseAgent, geminiText } from './ask.js';
import { driveApi, driveFile } from './drive.js';

const PROJECT = 'torabunce-ce814';
const DB_URL = 'https://torabunce-ce814-default-rtdb.asia-southeast1.firebasedatabase.app';
const JWK_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const DEF_ORIGINS = 'https://torabuncenote.github.io';
const LIMIT = { ask: 30, expand: 40, ocr: 20, agent: 120 };   /* 1人1日の上限（日本時間で数える）。agent は手の数（1問で3〜5手） */

let jwkCache = { keys: null, exp: 0 };
const accessCache = new Map();        /* uid → {ok, exp} */

function corsHeaders(env, origin) {
  const list = String(env.ALLOWED_ORIGINS || DEF_ORIGINS).split(',').map(s => s.trim()).filter(Boolean);
  const ok = origin && list.includes(origin);
  return {
    'Access-Control-Allow-Origin': ok ? origin : list[0],
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, content-type',
    'Access-Control-Expose-Headers': 'x-drive-error',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin'
  };
}
function json(obj, status, cors) {
  return new Response(JSON.stringify(obj), { status: status || 200, headers: Object.assign({ 'content-type': 'application/json; charset=utf-8' }, cors) });
}
function b64urlToBytes(s) {
  s = s.replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  const bin = atob(s), out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
async function googleKeys(fetcher) {
  if (jwkCache.keys && jwkCache.exp > Date.now()) return jwkCache.keys;
  const r = await fetcher(JWK_URL);
  if (!r.ok) throw new Error('jwk');
  const j = await r.json();
  const m = /max-age=(\d+)/.exec(r.headers.get('cache-control') || '');
  jwkCache = { keys: j.keys || [], exp: Date.now() + (m ? Math.min(+m[1], 21600) : 3600) * 1000 };
  return jwkCache.keys;
}
/* Firebase の IDトークンを確かめて uid を返す（だめなら null） */
export async function verifyIdToken(token, fetcher, now) {
  now = now || Math.floor(Date.now() / 1000);
  const parts = String(token || '').split('.');
  if (parts.length !== 3) return null;
  let head, pay;
  try {
    head = JSON.parse(new TextDecoder().decode(b64urlToBytes(parts[0])));
    pay = JSON.parse(new TextDecoder().decode(b64urlToBytes(parts[1])));
  } catch (e) { return null; }
  if (head.alg !== 'RS256' || !head.kid) return null;
  if (pay.aud !== PROJECT || pay.iss !== 'https://securetoken.google.com/' + PROJECT) return null;
  if (typeof pay.sub !== 'string' || !pay.sub || pay.sub.length > 128) return null;
  if (!(pay.exp > now) || !(pay.iat <= now + 300) || (pay.auth_time && pay.auth_time > now + 300)) return null;
  const keys = await googleKeys(fetcher);
  const jwk = keys.find(k => k.kid === head.kid);
  if (!jwk) return null;
  const key = await crypto.subtle.importKey('jwk', { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: 'RS256', ext: true },
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlToBytes(parts[2]),
    new TextEncoder().encode(parts[0] + '.' + parts[1]));
  return ok ? pay.sub : null;
}
/* 承認済み（/access/{uid}）か管理者（/admins/{uid}）か。本人のトークンで読む＝ルールがそのまま効く */
export async function isApproved(uid, token, fetcher) {
  const c = accessCache.get(uid);
  if (c && c.exp > Date.now()) return c.ok;
  let ok = false;
  for (const p of ['access', 'admins']) {
    const r = await fetcher(`${DB_URL}/${p}/${encodeURIComponent(uid)}.json?auth=${encodeURIComponent(token)}`);
    if (r.ok && (await r.json()) === true) { ok = true; break; }
  }
  /* 利用停止がすぐ効くよう、覚えておくのは1分だけ */
  accessCache.set(uid, { ok, exp: Date.now() + 60 * 1000 });
  return ok;
}
function jstDay() { return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10); }
/* 1人1日の回数。KV（KB）が無ければ使わせない（数えられないまま動かさない）。
   読んでから書くので、同時に送ると1〜2回多く通ることはある（上限の目安としては足りる） */
async function countUp(env, uid, kind) {
  if (!env.KB) return null;
  const k = `n:${jstDay()}:${kind}:${uid}`;
  const n = parseInt((await env.KB.get(k)) || '0', 10);
  if (n >= LIMIT[kind]) return false;
  await env.KB.put(k, String(n + 1), { expirationTtl: 172800 });
  return true;
}
async function callGemini(env, body, fetcher, retry) {
  const model = env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  const r = await fetcher(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': env.GEMINI_KEY },
    body: JSON.stringify(body)
  });
  /* 考える量の指定（thinkingConfig）が使えないモデルだと 400 になるので、外して1回だけやり直す */
  if (r.status === 400 && body.generationConfig && body.generationConfig.thinkingConfig) {
    const b2 = Object.assign({}, body, { generationConfig: Object.assign({}, body.generationConfig) });
    delete b2.generationConfig.thinkingConfig;
    return callGemini(env, b2, fetcher, retry);
  }
  /* 混み合い（503）・一時的な不調（500）は少し待って1回だけやり直す（上限は1回。失敗した呼び出しは無料枠を使わないので、回数の数え直しはしない） */
  if ((r.status === 503 || r.status === 500) && !retry) { await new Promise(res => setTimeout(res, 1500)); return callGemini(env, body, fetcher, true); }
  if (r.status === 503) { const e = new Error('busy'); e.code = 'busy'; throw e; }
  if (r.status === 429) { const e = new Error('quota'); e.code = 'quota'; throw e; }
  if (!r.ok) { const e = new Error('gemini_' + r.status); e.code = 'upstream'; throw e; }
  return r.json();
}

export async function handle(req, env, fetcher) {
  fetcher = fetcher || fetch;
  const origin = req.headers.get('origin') || '';
  const cors = corsHeaders(env, origin);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  const path = new URL(req.url).pathname;
  if (path === '/drive/f' && (req.method === 'GET' || req.method === 'HEAD')) return driveFile(req, env, fetcher, cors);
  const drive = path === '/drive/list' || path === '/drive/ticket';
  if (req.method !== 'POST' || (!drive && ['/ask', '/expand', '/ocr', '/agent'].indexOf(path) === -1)) return json({ error: 'not_found' }, 404, cors);
  if (!drive && !env.GEMINI_KEY) return json({ error: 'not_ready' }, 503, cors);
  const len = parseInt(req.headers.get('content-length') || '0', 10);
  if (len > 2500000) return json({ error: 'too_large' }, 413, cors);

  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  let uid = null;
  try { uid = await verifyIdToken(token, fetcher); } catch (e) { uid = null; }
  if (!uid) return json({ error: 'denied' }, 401, cors);
  let approved = false;
  try { approved = await isApproved(uid, token, fetcher); } catch (e) { approved = false; }
  if (!approved) return json({ error: 'denied' }, 403, cors);

  let body;
  try { body = await req.json(); } catch (e) { return json({ error: 'bad_body' }, 400, cors); }
  if (drive) {
    try { return json(await driveApi(path, body, env, fetcher), 200, cors); }
    catch (e) { return json({ error: e.code || 'drive' }, e.status || 502, cors); }
  }
  const kind = path.slice(1);
  const bad = kind === 'ask' ? validateAsk(body) : kind === 'expand' ? validateExpand(body) : kind === 'agent' ? validateAgent(body) : validateOcr(body);
  if (bad) return json({ error: bad }, 400, cors);
  const cnt = await countUp(env, uid, kind);
  if (cnt === null) return json({ error: 'not_ready' }, 503, cors);
  if (!cnt) return json({ error: 'limit' }, 429, cors);

  try {
    if (kind === 'agent') {
      const out = parseAgent(await callGemini(env, buildAgentRequest(body), fetcher));
      if (!out) return json({ error: 'bad_answer' }, 502, cors);
      return json(out, 200, cors);
    }
    if (kind === 'ask') {
      const j = await callGemini(env, buildAskRequest(body), fetcher);
      const out = parseAsk(j, body.docs.length);
      if (!out) return json({ error: 'bad_answer' }, 502, cors);
      return json(out, 200, cors);
    }
    if (kind === 'expand') return json(parseExpand(await callGemini(env, buildExpandRequest(body), fetcher)), 200, cors);
    const j = await callGemini(env, buildOcrRequest(body), fetcher);
    return json({ text: geminiText(j).slice(0, 4000) }, 200, cors);
  } catch (e) {
    return json({ error: e.code || 'upstream' }, e.code === 'quota' ? 429 : e.code === 'busy' ? 503 : 502, cors);
  }
}

export default { fetch: (req, env) => handle(req, env) };
