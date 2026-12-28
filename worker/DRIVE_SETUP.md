# 資料（ドライブ）を使えるようにする手順

Googleドライブの**専用フォルダ1つ**を、CENOTE で見られるようにします。アプリからは見るだけで、変更・削除はできません。
かかる時間は約20分。**鍵のファイルの中身は、チャットや GitHub に貼らないでください。**

## 費用

- かかりません。支払い方法（カード）も登録しません
- Google の公式ページでは、標準の範囲（Standard Tier）は料金が発生しないとされています（2027年4月以降も同じ。[Drive API の上限](https://developers.google.com/workspace/drive/api/guides/quotas)、2026-12-28 確認）。途中で「請求先アカウント」の登録を勧められても、登録しないでください
- 中継役（Cloudflare Workers）は、いまナレッジで使っている無料プランのままです

## 1. 読み取り専用のアカウントを作る（約10分）

「サービスアカウント」（人ではなくプログラム用の Google アカウント）を作ります。

1. 専用フォルダを置く Google アカウントで [Google Cloud の新しいプロジェクト](https://console.cloud.google.com/projectcreate) を開く。名前は `cenote-drive`、「作成」
2. [Google Drive API](https://console.cloud.google.com/apis/library/drive.googleapis.com) を開く。上の欄が `cenote-drive` になっているのを確かめて「有効にする」
3. [サービスアカウント](https://console.cloud.google.com/iam-admin/serviceaccounts) を開いて「サービスアカウントを作成」。名前は `cenote-reader`、「作成して続行」→ 役割は**何も選ばず**「完了」
4. できた行の `cenote-reader@….iam.gserviceaccount.com` を控える（次の手順で使う。これは鍵ではありません）
5. その行を押す →「鍵」→「キーを追加」→「新しい鍵を作成」→ **JSON** →「作成」。ファイルが1つ保存される。**これが鍵です**

## 2. フォルダを作って共有する（約3分）

1. [Googleドライブ](https://drive.google.com/) で専用フォルダを作る（例：`CENOTE資料`）
2. フォルダを右クリック →「共有」→ 上の4で控えたアドレスを入れる → **「閲覧者」** を選ぶ → 「通知」のチェックを外して「共有」
3. フォルダを開き、アドレスの `folders/` の後ろの文字を控える（これがフォルダのID）

## 3. 鍵を中継役に登録する（約5分）

1行目の `鍵のファイル名.json` は、保存されたファイルの名前に変えてください。

```bash
cd ~/CENOTE/worker && npx wrangler secret put DRIVE_SA < ~/Downloads/鍵のファイル名.json
```

次は、聞かれたらフォルダのIDを貼ります。

```bash
cd ~/CENOTE/worker && npx wrangler secret put DRIVE_FOLDER
```

2つとも登録できたら、**保存された鍵のファイルを消して、ゴミ箱も空にします**（登録した鍵は後から見られませんが、必要なら手順1の5で作り直せます）。

## 4. ここから先は Claude に頼む

「ドライブの準備ができた」と伝えてください。中継役の公開と、`index.html` の `DRIVE_URL` への住所の記入、動作の確認を行います（公開の前に確認します）。

## 置いてよいもの

- **患者さん・職員が特定できるものは置かない**（承認された職員全員が見られます）
- パワーポイントは、PDFにしたものを一緒に置くとアプリの中で見られます。動画は MP4 が確実です
- Googleドキュメント・スライドの変換は1つ10MBまで。一覧は1500件・8階層まで

## やめたいとき・鍵が漏れたかもしれないとき

- すぐ止める：フォルダの共有から `cenote-reader@…` を外す（1分以内に見られなくなります。開いているファイルは最長10分）
- 鍵を作り直す：手順1の5の画面で古い鍵を削除し、新しい鍵で手順3をやり直す
