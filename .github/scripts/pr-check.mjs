// プルリクエストを main と比べる自動チェック（2026-12-11、編集する人を増やすために足した）。
// 実行: node .github/scripts/pr-check.mjs [比べる相手。既定 origin/main]
//
// 落とすもの（あとから直すのが大変な事故だけ）：
//   1. 版番号（APP_VERSION の末尾 -N）が main より小さい
//      → 公開すると、新しい版を開いている全員の保存が止まる（10/28 の事故）
//   2. index.html を変えたのに版番号を上げていない
//      → 開きっぱなしの古い画面に再読み込みの案内が出ず、古い画面が新しい項目を壊しうる
//   3. 勤務表などの原本（.xlsx / .xls / .csv / .docx）をコミットしている
//      → 職員名などの個人情報が公開リポジトリに載る
// 知らせるだけのもの：
//   - database.rules.json を変えた（本番への反映は手作業。マージしただけでは効かない）
import { execSync } from 'child_process';
const base = process.argv[2] || 'origin/main';
/* 比べる相手はコマンドに入れるので、ブランチ名に使う文字だけを受け付ける */
if (!/^[A-Za-z0-9._\/-]+$/.test(base)) { console.error('比べる相手の名前が正しくありません: ' + base); process.exit(1); }
const sh = c => execSync(c, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
let failed = 0;
const ok = m => console.log('  ✓ ' + m);
const fail = m => { console.error('  ✗ ' + m); failed++; };
const warn = m => { console.log('  ⚠ ' + m); if (process.env.GITHUB_ACTIONS) console.log('::warning::' + m); };

let mb;
try { mb = sh(`git merge-base HEAD ${base}`).trim(); } catch (e) { console.error('比べる相手（' + base + '）が見つかりません。git fetch origin main をしてから実行してください'); process.exit(1); }
const changed = sh(`git diff --name-only --diff-filter=ACMR ${mb} HEAD`).split('\n').filter(Boolean);
const seqOf = t => { const m = /var APP_VERSION = 'Ver\.\d{4}\/\d{2}\/\d{2}-(\d+)'/.exec(t || ''); return m ? +m[1] : 0; };
const headSeq = seqOf(sh('git show HEAD:index.html'));
const baseSeq = seqOf(sh(`git show ${base}:index.html`));

console.log(`main（${base}）と比べます：変わったファイル ${changed.length} 件`);
if (headSeq < baseSeq) fail(`版番号が main より小さい（このPR ${headSeq} ／ main ${baseSeq}）。main を取り込み、番号を ${baseSeq + 1} 以上にしてください`);
else if (changed.includes('index.html') && headSeq === baseSeq) fail(`index.html を変えたのに版番号が main と同じ（${baseSeq}）。APP_VERSION を ${baseSeq + 1} にし、変更履歴の一番上に同じ版を足してください`);
else ok(`版番号（このPR ${headSeq} ／ main ${baseSeq}）`);

const raw = changed.filter(f => /\.(xlsx|xls|xlsm|csv|docx|doc)$/i.test(f));
if (raw.length) fail('原本のファイルはコミットしないでください（個人情報が公開リポジトリに載ります）: ' + raw.join(', '));
else ok('原本ファイル（Excel・CSV・Word）は含まれていない');

if (changed.includes('database.rules.json')) warn('database.rules.json が変わっています。マージしただけでは本番に効きません。管理者が --dry-run で確かめてから反映してください（FIREBASE_RULES.md）');

if (failed) { console.error('\n❌ ' + failed + ' 件の問題があります'); process.exit(1); }
console.log('\n✅ main との比較で問題はありません');
