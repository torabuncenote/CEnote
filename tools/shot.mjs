// お知らせ・使い方に添える画面の画像を撮る（2026-12-11）。
// 文字だけの案内は分かりにくいので、押す場所に目印の枠を付けた画面を見せる。
//
// 使い方：
//   1. 手元で配信する       python3 -m http.server 8098
//   2. 撮る                 node tools/shot.mjs tools/shots/<名前>.json
//   出来た画像は設定の out（img/whatsnew/…）に入る。変更履歴の項目に img:'img/whatsnew/…' を書けばお知らせに出る。
//
// 設定（JSON）：
//   out     出力先（img/whatsnew/〇〇.jpg）
//   url     既定 http://localhost:8098/index.html?preview=2（一般職員の見え方・架空のデータ・どこへも送らない）。?preview= の無い住所は使えない
//   width / height   画面の大きさ（既定 390×844＝スマホ）
//   look / theme     見た目（std・glass・cafe・gauge）と明暗（light・dark）。既定は今まで・ライト
//   setup   撮る前に画面で動かす文（await が使える）。架空の連絡表を作る・画面を開くなど
//   marks   目印 [{sel:'CSSセレクタ', n?:番号, pad?:余白px, left?:true（番号を左上に出す。右の文字に重なるとき）}]。押す場所を赤い枠で囲み、番号の札を付ける
//   clip    切り取る範囲 {sel:'CSSセレクタ', pad?:px} か {x,y,w,h}。無ければ画面全体
//   wait    setup の後に待つ ms（既定 1500）
//
// 患者・職員が特定できる情報は入れない（プレビューの見本の名前と、setup で作る架空のデータだけ）。
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const cfgPath = process.argv[2];
if (!cfgPath) { console.error('使い方: node tools/shot.mjs <設定.json>'); process.exit(1); }
const C = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
const url = C.url || 'http://localhost:8098/index.html?preview=2';
if (!/[?&]preview=[123]\b/.test(url)) { console.error('?preview= の付いた住所だけ撮れます（本番のデータに触れないため）'); process.exit(1); }
if (!C.out || !/^img\/whatsnew\/[\w.-]+\.(jpg|png)$/.test(C.out)) { console.error('out は img/whatsnew/〇〇.jpg の形にしてください'); process.exit(1); }
const W = C.width || 390, H = C.height || 844;
const origin = new URL(url).origin;
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const port = 9400 + Math.floor(Math.random() * 400);
const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'cenote-shot-'));
const gpu = process.env.SOFTGL ? ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] : ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu'];
const ch = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${prof}`, ...gpu, '--no-first-run', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let ws, id = 0; const pend = {};
const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })); });
const ev = async e => {
  const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true });
  if (r.result && r.result.exceptionDetails) throw new Error('画面での実行に失敗: ' + JSON.stringify(r.result.exceptionDetails.exception && r.result.exceptionDetails.exception.description || r.result.exceptionDetails.text));
  return r.result && r.result.result && r.result.result.value;
};
try {
  let wsUrl;
  for (let i = 0; i < 60 && !wsUrl; i++) { try { const j = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); const p = j.find(x => x.type === 'page'); if (p) wsUrl = p.webSocketDebuggerUrl; } catch (e) {} if (!wsUrl) await sleep(200); }
  if (!wsUrl) throw new Error('Chrome に接続できません');
  ws = new WebSocket(wsUrl);
  await new Promise(r => ws.onopen = r);
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
  await send('Page.enable'); await send('Runtime.enable');
  const mob = W < 769;
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 2, mobile: mob });
  if (mob) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  /* 見た目・明暗を先に入れ、更新のお知らせは出さない */
  await send('Page.navigate', { url: origin + '/manifest.json' }); await sleep(400);
  await ev(`(function(){localStorage.clear();localStorage.setItem('ce2_seenseq','999999');${C.look && C.look !== 'std' ? `localStorage.setItem('ce2_look',${JSON.stringify(C.look)});` : ''}localStorage.setItem('ce2_theme',${JSON.stringify(C.theme || 'light')});return 1})()`);
  await send('Page.navigate', { url }); await sleep(3000);
  if (C.setup) await ev(`(async function(){ ${C.setup}\n })()`);
  await sleep(C.wait || 1500);
  /* 目印：押す場所を囲む枠と番号の札（画面の上に重ねるだけ。アプリには何も書かない） */
  if (C.marks && C.marks.length) {
    const miss = await ev(`(function(marks){
      var miss = [];
      marks.forEach(function(m, i){
        var el = document.querySelector(m.sel); if (!el) { miss.push(m.sel); return; }
        var b = el.getBoundingClientRect(), p = m.pad == null ? 5 : m.pad;
        var d = document.createElement('div');
        d.style.cssText = 'position:fixed;z-index:2147483646;pointer-events:none;border:3px solid #E8392B;border-radius:' + (parseFloat(getComputedStyle(el).borderTopLeftRadius) + p || 10) + 'px;box-shadow:0 0 0 4px rgba(232,57,43,.18);left:' + (b.left - p) + 'px;top:' + (b.top - p) + 'px;width:' + (b.width + p * 2) + 'px;height:' + (b.height + p * 2) + 'px';
        document.body.appendChild(d);
        if (m.n != null) {
          var t = document.createElement('div');
          t.textContent = m.n;
          t.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;min-width:24px;height:24px;border-radius:12px;background:#E8392B;color:#fff;font:700 14px/24px sans-serif;text-align:center;box-shadow:0 2px 6px rgba(0,0,0,.25);left:' + (m.left ? b.left - p - 12 : b.right + p - 14) + 'px;top:' + (b.top - p - 12) + 'px';
          document.body.appendChild(t);
        }
      });
      return miss;
    })(${JSON.stringify(C.marks)})`);
    if (miss.length) throw new Error('目印の場所が見つかりません: ' + miss.join(', '));
    await sleep(200);
  }
  let clip = { x: 0, y: 0, width: W, height: H, scale: 1 };
  if (C.clip && C.clip.sel) {
    const b = await ev(`(function(){var e=document.querySelector(${JSON.stringify(C.clip.sel)});if(!e)return null;var b=e.getBoundingClientRect();return [b.left+scrollX,b.top+scrollY,b.width,b.height]})()`);
    if (!b) throw new Error('切り取る範囲が見つかりません: ' + C.clip.sel);
    const p = C.clip.pad == null ? 12 : C.clip.pad;
    /* 切り取りはページ全体の座標（スクロールした分を足す） */
    const x = Math.max(0, b[0] - p), y = Math.max(0, b[1] - p);
    clip = { x, y, width: Math.min(W - x, b[2] + p * 2), height: b[3] + p * 2, scale: 1 };
  } else if (C.clip && C.clip.w) clip = { x: C.clip.x || 0, y: C.clip.y || 0, width: C.clip.w, height: C.clip.h, scale: 1 };
  const jpg = /\.jpg$/.test(C.out);
  const r = await send('Page.captureScreenshot', { format: jpg ? 'jpeg' : 'png', quality: jpg ? 80 : undefined, clip });
  fs.mkdirSync(path.dirname(C.out), { recursive: true });
  fs.writeFileSync(C.out, Buffer.from(r.result.data, 'base64'));
  console.log(`${C.out}（${Math.round(fs.statSync(C.out).size / 1024)}KB）`);
} finally {
  ch.kill();
  try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) {}
}
