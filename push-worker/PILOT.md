# 本人限定の配信試験（設定ファイルの初期値は停止）

通常配信用の wrangler.toml は停止したままにする。試験専用の wrangler.pilot.toml も初期値は false。試験の対象は掲示板の新着と本人の勤務表変更。本人の投稿・既読の投稿を除く。端末の到達確認には実機が必要。未到達時の自動再送を行わないため、送信直前の障害では通知が欠落しうる。

## 試験開始に必要な条件

1. Cloudflare Workers Free と Firebase Spark の残量を確認する。7日間で定期起動は最大10,080回の予定。停止時刻以降も定期起動そのものは続くので、期間終了後は試験用のスケジュールも解除する。
2. 送信専用の新規サービスアカウントに cloudmessaging.messages.create だけを付与する。Realtime Database の読み書き権限は付けない。Firebase Authentication の試験用読取ユーザーは CENOTE の利用者・管理者・開発者に追加しない。公開前に専用ユーザーが他の経路で情報にアクセスできないことも確認する。
3. 本番との差分を確認した上で本人がルールとアプリを公開する。過去の資格情報を流用せず、公開鍵・試験期間・受信者の照合用の値を pilotPublic に設定する。試験端末は本人所有のiPhoneだけを登録する。既存の試験ホーム画面とは別の登録が必要。投稿者・勤務変更者が旧版を使用中はイベントが発生しないことがある。
4. pilotControl は管理者がコンソールで設定する。owner、reader、device、start、stop、enabled が必要。start と stop はミリ秒で、期間は3〜7日。試験用 Worker には同一期間・本人・端末・登録先の照合値を固定した PILOT_PLAN が必要。秘密情報はソースやチャットに書かない。開始前に他端末・権限失効・重複・期間外が拒否されることを確認する。
5. 本人が開始を承認した後のみ試験用の配信を有効にする。中断は pilotControl の enabled を false にする。試験の停止後は定期起動、専用の権限、端末登録を確認する。手動停止や終了後の削除は本人の確認を受ける。

## ローカル検査

node .github/scripts/push-test.mjs と node .github/scripts/push-pilot-test.mjs を実行する。node .github/scripts/push-pilot-rules-test.mjs は 127.0.0.1:9477 のエミュレーター専用。demo-cenote-pilot の架空データを毎回初期化する。公開前に node .github/scripts/validate.mjs と試験専用設定の Wrangler dry-run も実行する。
