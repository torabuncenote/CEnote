// AI（無料プランを含む）に渡すための「抜き出し」を作る（2026-12-11）。
// index.html は大きすぎて丸ごとは渡せないので、直したい関数と、その関数を呼んでいる関数の名前、
// CLAUDE.md の関係する段落だけを1つのファイルにまとめる。
//
// 使い方：
//   node tools/excerpt.mjs 関数名 [関数名…]          → 画面に出す
//   node tools/excerpt.mjs 関数名 … > 抜き出し.txt   → ファイルにする（これをAIに渡す）
//   node tools/excerpt.mjs --find 言葉                → その言葉を含む関数の名前を探す（何を抜き出すか決めるとき）
//
// 目安は100KBまで。超えたら関数を減らして2回に分ける。
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const md = fs.readFileSync(path.join(root, 'CLAUDE.md'), 'utf8');
const args = process.argv.slice(2);
if (!args.length) { console.error('使い方: node tools/excerpt.mjs 関数名 [関数名…]  ／  node tools/excerpt.mjs --find 言葉'); process.exit(1); }

/* 関数の始まりの位置と名前の一覧（行頭の function だけ） */
const fnStarts = [];
html.replace(/\nfunction ([A-Za-z0-9_$]+)\s*\(/g, (m, n, i) => { fnStarts.push({ n, i: i + 1 }); return m; });
function bodyAt(i) {
  let d = 0, q = null, st = false;
  for (let k = i; k < html.length; k++) {
    const c = html[k];
    if (q) { if (c === '\\') { k++; continue; } if (c === q) q = null; continue; }
    if (c === "'" || c === '"' || c === '`') { q = c; continue; }
    if (c === '/' && html[k + 1] === '*') { k = html.indexOf('*/', k) + 1; continue; }
    if (c === '/' && html[k + 1] === '/') { k = html.indexOf('\n', k); continue; }
    if (c === '{') { d++; st = true; } else if (c === '}') { d--; if (st && d === 0) return html.slice(i, k + 1); }
  }
  return '';
}
/* 関数の直前のコメント（説明） */
function commentBefore(i) {
  const pre = html.slice(Math.max(0, i - 3000), i).replace(/\s+$/, '');
  if (!pre.endsWith('*/')) return '';
  const st = pre.lastIndexOf('/*');
  return st < 0 ? '' : pre.slice(st) + '\n';
}
const lineOf = i => html.slice(0, i).split('\n').length;

if (args[0] === '--find') {
  const w = args.slice(1).join(' ');
  const hits = fnStarts.filter(f => bodyAt(f.i).includes(w)).map(f => f.n);
  console.log(hits.length ? hits.join('\n') : '見つかりませんでした');
  process.exit(0);
}

let out = '# CENOTE の抜き出し（' + new Date().toISOString().slice(0, 10) + '）\n'
  + '# これは index.html の一部です。直すときは、ここにある関数だけを直し、名前や引数を変えないでください。\n'
  + '# 守ること：患者・職員の名前を書かない／保存の仕組み（saveD など）を変えない／返事は「どの関数の、どこを、どう変えるか」で。\n\n';
const missing = [];
args.forEach(name => {
  const f = fnStarts.find(x => x.n === name);
  if (!f) { missing.push(name); return; }
  const b = bodyAt(f.i);
  const callers = fnStarts.filter(x => x.n !== name && bodyAt(x.i).includes(name + '(')).map(x => x.n);
  out += '======== ' + name + '（index.html ' + lineOf(f.i) + '行目）========\n'
    + commentBefore(f.i) + b + '\n'
    + '--- この関数を呼んでいる関数: ' + (callers.length ? callers.slice(0, 30).join(', ') + (callers.length > 30 ? ' ほか' + (callers.length - 30) + '件' : '') : 'なし') + '\n\n';
});
/* CLAUDE.md で関数名が出てくる段落 */
const paras = md.split(/\n(?=\*\*|- |#|\|)/).filter(p => args.some(a => p.includes('`' + a + '(') || p.includes('`' + a + '`')));
if (paras.length) out += '======== 説明書（CLAUDE.md）の関係する段落 ========\n' + paras.slice(0, 12).join('\n') + '\n';
if (missing.length) console.error('見つからない関数: ' + missing.join(', ') + '（--find で探せます）');
const kb = Math.round(Buffer.byteLength(out) / 1024);
process.stdout.write(out);
console.error('抜き出しの大きさ: ' + kb + 'KB' + (kb > 100 ? '（100KBを超えています。関数を減らして分けてください）' : ''));
