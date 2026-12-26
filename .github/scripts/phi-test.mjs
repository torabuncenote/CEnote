// 患者情報の判定（detectPHI／detectPHIStrict）の試験。index.html から該当部分だけを取り出して動かす。
// 実行: node .github/scripts/phi-test.mjs　（文はすべて架空）
// 守ること：①普通の業務文で警告を出さない（出しすぎると読まれなくなる）②フルネーム・ID・カルテ番号・生年月日は止める
//           ③AIへ送る前の確認 detectPHIStrict は緩めない
import fs from 'fs'; import vm from 'vm'; import assert from 'assert';
import { fileURLToPath } from 'url'; import path from 'path';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const h = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const a = h.indexOf('/* ===== 患者情報検知 ====='), b = h.indexOf('/* ===== 患者情報検知ポップアップ');
assert.ok(a > 0 && b > a, '判定の部分が index.html に見つかりません');
const ctx = { curDs: null, escH: s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'),
  D: { stf: ['原 一郎', '林 実', '中村 健', '山田 花子'], makers: { list: [{ person: '鈴木 健太' }] }, shift: { '2026-12': { '小林 優': {} } }, pages: {} } };
vm.createContext(ctx); vm.runInContext(h.slice(a, b), ctx);

const NONE = `レギュラーPtの補液量が何故かFNで1日のみ変更になっていた事例がありました。原因不明。他でも起きないかタイムアウトの際しばらく注意して下さい。
原則として原液で
原理を説明
人工呼吸器の回路交換をお願いします
3番ベッドのコンソール、液漏れのため使用中止
明日の勉強会は17時半から会議室です
物品の在庫が少なくなっています
除細動器のバッテリー交換済み
電気メスの対極板が残り少ないです
来週月曜に業者が来院します
山田先生に確認済みです
田中先生の指示で透析条件を変更しました
テルモの鈴木さんが14時に来られます
内視鏡タワーの光源が点灯しない
腹腔鏡の気腹装置、警報が鳴ります
本日の残り当番は中村さんに交代
中村さん、穿刺お願いします
年末年始の勤務希望は20日まで
糖尿病の勉強会は来月に延期
心不全のカンファは15時から
高田製薬のパンフレットが届きました
石川県の学会に参加します
大野市の施設へ見学
上田式の固定具を発注
上田電子の端子を交換
血液浄化の回路が欠品しています
請求書番号20261201を総務へ提出
20261225の記録を確認
管理番号 12345678 のポンプが故障
シリアル AB12345678
輸液ポンプ 管理番号 ID:0123 が故障
泉州地区の研修会案内
本日の透析終了後、患者さんの荷物が残っていました
業者様が来院されます
お客様用の駐車場
この仕様で問題ありません
同様の症状が出ています
お疲れ様です。透析終わりました
発作様の動きで警報
患者の血圧低下時の対応を確認
看護師さんから穿刺の依頼
患者の娘さんから問い合わせ、血圧低下のため
昭和55年4月1日設置の配管
令和8年12月25日に点検
2026/12/25 生食交換
生年月日は書かないでください
田中K 血圧低下
ID:5678 除水量に注意
小林優が夜勤です
山田花子さんに引き継ぎ済み
テルモの鈴木健太さんがデモで来院、血圧計の説明
佐藤健一先生に報告済み
メーカーさんに透析装置を見てもらった
堀江さんから電話
小川町の倉庫に古い機器を移動
松本市の業者が除細動器を引き取りに来ます
高橋部長から依頼のあった資料
橋本さんが休みなので藤井さんと交代します
師長さんから機器の使い方の質問あり
担当者様より、プログラマの更新連絡
佐藤健一技士が穿刺を担当
石川県の透析施設へ見学
高田製薬の穿刺針
福田工業の透析装置
患者の大野市からの転院
石田担当で穿刺
前田準備、入室は9時
松本内科から透析の紹介`.split('\n');
const YELLOW = `田中さんが血圧低下で中止
田中さん
血圧低下で中止|2
田中様 穿刺困難でした
患者の東海林さんが転倒
タナカタロウさん 血圧低下
304号室の方、除水量に注意
糖尿病の佐々木さん 低血糖あり
渡邉様 本日より週3回
林さん 抜針事故
中村さん 透析中に血圧低下
鈴鹿さん 穿刺困難
患者：田中 穿刺困難
Pt高橋、シャント音弱い
西村さんPCI後、止血確認
512号室へ人工呼吸器を搬入
松田蒼空 血圧低下
上野凪さん、穿刺困難
患者の石田凪咲が転倒
山田太郎 技士確認
カルテ番号 5678`.split('\n').reduce((r, s) => { if (s.endsWith('|2')) r.push(r.pop() + '\n' + s.slice(0, -2)); else r.push(s); return r; }, []);
const RED = `原太郎さんの透析
患者は原田花子
林花子の件
原一郎が対応、山田太郎の件
患者ID 12345678
佐藤太郎様の透析条件を変更
佐藤 太郎 の透析条件を変更
佐藤　健 穿刺困難
斉藤一郎さんがシャント閉塞
長谷川花子 AVF閉塞
東海林一郎 穿刺困難
鹿野花子さん
田中さくらさん
藤原一郎 転院
中村太郎 発熱
高橋 次郎、心房細動で除細動
12345678 の条件変更
１２３４５６７８ 除水
19550503 の方
患者番号 123456
カルテ番号 445566
昭和30年5月3日生まれの方
生年月日 1955/5/3
S30.5.3 の患者
1955年5月3日生
大久保 正 ドライウェイト変更
松田一夫 K値6.8
患者 山田太郎 CE立ち会い
患者名 松田蒼空
患者：石田凪咲
患者管理番号 12345678
患者受付番号 12345678
受付番号 12345678
カルテ製造番号 12345678
患者 20261201`.split('\n');
const lv = r => r.red.length ? 'red' : r.yellow.length ? 'yellow' : 'none';
const bad = [];
for (const [list, exp] of [[NONE, 'none'], [YELLOW, 'yellow'], [RED, 'red']]) for (const t of list) {
  const r = ctx.detectPHI(t); if (lv(r) !== exp) bad.push(`「${t}」は ${exp} のはずが ${lv(r)}：${[...r.red, ...r.yellow].join('、')}`);
  if (exp !== 'none' && !r.hits.length) bad.push('場所が無い：' + t);
}
assert.ok(!bad.length, '\n' + bad.join('\n'));
/* 赤だけが止まる */
assert.ok(ctx.phiHasBlock(ctx.detectPHI('カルテ番号 445566')) && !ctx.phiHasBlock(ctx.detectPHI('田中様 穿刺困難')));
/* 色を付ける場所と、文字の無害化 */
const ex = ctx.phiExcerptHTML(ctx.detectPHI('<b>佐藤太郎</b>様'));
assert.ok(ex.includes('<mark class="phi-hit r">佐藤太郎</mark>') && !ex.includes('<b>'), ex);
const longT = 'あ'.repeat(200) + '田中様 穿刺困難' + 'い'.repeat(200), le = ctx.phiExcerptHTML(ctx.detectPHI(longT));
assert.ok(le.includes('田中様</mark>') && le.length < 250, '長い文は前後だけ');
/* 説明（操作ログに残る）に名前・番号を入れない */
for (const t of [...YELLOW, ...RED]) { const r = ctx.detectPHI(t); assert.ok(!/佐藤|田中|花子|蒼空|12345678|445566/.test([...r.red, ...r.yellow].join())); }
/* AIへ送る前の確認は、以前止めていた文を今も止める＋新しい赤も止める */
for (const t of ['高田製薬の件', '304号室の方', '心不全のカンファ', '20261201', 'カルテ番号 5678', ...RED]) assert.ok(ctx.detectPHIStrict(t).red.length, 'AI側が緩んでいる：' + t);
const kb = fs.readFileSync(path.join(root, 'kb.js'), 'utf8');
/* kb.js：detectPHIStrict が無ければ以前の detectPHI、どちらも無い・壊れているときは「送らない」 */
const ki = kb.indexOf('function kbPhiRed('), kf = kb.slice(ki, kb.indexOf('\n}', ki) + 2);
const gate = env => { const c = vm.createContext(env); vm.runInContext(kf, c); return c.kbPhiRed('文'); };
const R = { red: ['x'] }, N = { red: [] };
assert.equal(gate({}), true, '判定が無いのに送ってしまう');
assert.equal(gate({ detectPHI: () => R }), true); assert.equal(gate({ detectPHI: () => N }), false);
assert.equal(gate({ detectPHIStrict: () => R, detectPHI: () => N }), true, 'AI側が緩い判定を使っている');
assert.equal(gate({ detectPHIStrict: () => { throw new Error('x'); } }), true);
assert.ok(!/detectPHI(?:Strict)?\(/.test(kb), 'kb.js の判定は kbPhiRed だけを通すこと');
console.log(`OK 警告なし${NONE.length}・確認${YELLOW.length}・止める${RED.length}件`);
