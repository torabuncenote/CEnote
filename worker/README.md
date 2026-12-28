# ナレッジのAI中継役（Cloudflare Workers）

> 同じ中継役が「資料（ドライブ）」の受け渡し（`/drive/…`、`src/drive.js`）も受け持ちます。使い始める手順は [DRIVE_SETUP.md](DRIVE_SETUP.md)、試験は `node .github/scripts/drive-test.mjs`。

CENOTE の「ナレッジ」で、AIが道具を使って調べる1手（`/agent`）・AIの答え（`/ask`）・質問の言い換え（`/expand`）・写真の書き起こし（`/ocr`）を Gemini に取り次ぐ小さなプログラムです。`/agent` は1回の呼び出しが1手で、1人1日120手まで（道具を動かすのは端末）。
検索そのものは端末だけで動くので、**これを置かなくてもナレッジの検索は使えます**（AIの答えと写真の書き起こしだけが「準備中」になります）。

## なぜ中継役が要るか

- Gemini の APIキー（合言葉）をアプリの中に書くと、誰でも見られてしまう。キーはここにだけ置く
- CENOTE にログインした承認済みの職員だけが使えるように、ここでログインの証明を確かめる
- 1人1日の回数（質問30回・書き起こし20回）を数えて、使いすぎを止める

送られてくる文は端末で伏せ字済み（職員・医師の名前、電話・内線番号）。質問文と答えはどこにも記録しません。

## 費用

- Cloudflare Workers：無料プラン（1日10万回まで）で足ります。クレジットカードの登録は不要
- Gemini：**無料枠のキー**を使う（Google AI Studio で、支払い設定をしないまま作ったキー）。無料枠は送った文が Google の製品改善に使われ、人が読むことがある点に注意（2026-12-05 本人了承）
- 有料に切り替えると、1問あたり約0.5円の見込み（1日50問で月750円前後）。切り替えるときは事前に相談

## 置き方（初回だけ、30分ほど）

1. **Cloudflare のアカウントを作る**（本人が作る）：https://dash.cloudflare.com/sign-up
2. **Gemini の APIキーを作る**（本人が作る）：https://aistudio.google.com/apikey で「APIキーを作成」。支払い設定はしない
3. ターミナルでこのフォルダへ移り、Cloudflare にログインする

   ```bash
   cd ~/CENOTE/worker && npx wrangler login
   ```

4. APIキーを登録する（聞かれたらキーを貼る。チャットやファイルには書かない）

   ```bash
   npx wrangler secret put GEMINI_KEY
   ```

5. 1人1日の回数を数える場所を作る（必須。無料。無いと使いすぎを止められないので、中継役は動きません）。表示された id を `wrangler.toml` の `[[kv_namespaces]]` に貼って `#` を外す

   ```bash
   npx wrangler kv namespace create KB
   ```

6. 公開する。最後に `https://cenote-kb.○○.workers.dev` のような住所が出る

   ```bash
   npx wrangler deploy
   ```

7. その住所を `kb.js` の `KB_AI_URL` に入れて、アプリを公開し直す（Claude に頼めばよい）

公開前に自分の端末だけで試すときは、ブラウザの開発ツールで `localStorage.setItem('ce2_kb_ai_url', '住所')` を入れると、その端末だけ中継役を使います（`https://○○.cenote-kb-lbgo7.workers.dev`＝自分たちの中継役だけ。ログアウトで消えます、管理者・デベロッパのアカウントのときだけ受け付けます）。

## Firebase のルール

ナレッジは `/kb`（意味の数値 `/kb/vec`、写真の文字 `/kb/img`）を使います。`database.rules.json` の `kb` を本番に反映するまで、
意味の数値は端末にだけ残り（毎回作り直す）、写真の文字は保存できません。反映の前に必ず `--dry-run` で確かめる：

```bash
firebase deploy --only database --dry-run --project torabunce-ce814
```

## 試験

```bash
node .github/scripts/kb-test.mjs
```

中継役の、ログインの確認・承認の確認・回数の上限・Gemini への渡し方を、架空のトークンと偽の Gemini で確かめます。

## モデルを変えるとき

`wrangler.toml` の `GEMINI_MODEL` を変えて `npx wrangler deploy`。変えたら `node tools/kb-eval.mjs --ai` で20問の答えを見直す。
