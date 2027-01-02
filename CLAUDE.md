# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What This Is

**分院CE連絡表 (CEnote)** — A clinical engineering department daily scheduling and communication web app for a hospital branch. Written entirely in Japanese, intended for staff to manage daily duty assignments, checklists, memos, OPE/catheter procedures, and shift data.

## Project Structure

This is a **single-file web app**: all HTML, CSS, and JavaScript lives in `index.html` (about 1.3MB / 21,000+ lines — grep for a function name or CSS class to navigate). There is no build system, no bundler, no package manager, and no test framework.

Additional files:
- `drive.js` — 資料（ドライブ）の画面。開いたときだけ `driveLoad(cb)` が読み込む（「資料（ドライブ）」節）
- `docs.js` — 管理資料（仕様書・操作マニュアル・管理者設定・法令・引き継ぎ）と、資料に載せる Firebase ルールの控え（`LATEST_DB_RULES`／`LATEST_STORAGE_RULES`）。開いたときだけ `docsLoad(cb)` が読み込む
- `changelog.js` — 変更履歴の古い分（`APP_CHANGELOG_OLD`）。下の Changelog System 節
- `manifest.json` / `sw.js` — PWA support (offline caching, cache name `cenote-v5`)
- `icon-192.svg` / `icon-512.svg` — PWA icons
- `.github/scripts/validate.mjs` — lightweight syntax checker (run after every change)
- `firebase.json` / `.firebaserc` — Firebase CLI config, **deliberately scoped to `database` only**. Deploy with `firebase deploy --only database`. Storage rules and Hosting are intentionally absent: the app is published via GitHub Pages, so a bare `firebase deploy` must never be able to push Hosting, and `storage.rules` has not been verified against production. Add either one only after verifying it.
- `glass.js` — 見た目「液体ガラス」の描画（WebGL）。選んだ端末と試験ページだけが読み込む（下の「見た目」節）
- `tools/glass-test.html` — 液体ガラスの重さを実機で確かめる試験ページ（架空のデータ。どこへも送らない。`#auto` を付けると2秒後に負荷テストを始め、結果を題名に書く）
- `tools/shot.mjs` — お知らせ・使い方に添える画面の画像を、プレビュー（架空のデータ）で撮り、押す場所に赤い枠と番号の目印を付ける。設定は `tools/shots/*.json`、出力は `img/whatsnew/`（下の Changelog System 節）
- `AGENTS.md` — pointer file for other AI agents (Codex etc.): it references this CLAUDE.md as the single source of truth. Do **not** duplicate rules there — update only CLAUDE.md.

## Validation

```sh
node .github/scripts/validate.mjs
```

Checks: merge conflict markers, inline JS syntax (`new Function()`), manifest.json validity, sw.js syntax, plus project-specific rules — the `D` five-location rule, permission checks going through `can()`, edu keys going through `eduKey()`, every subtab being registered in the print CSS, master-tab sections living inside a `.mgrp-body`, and **every function this file names actually existing in `index.html`**. **Run this before every commit.**

That last check exists because this file doubles as an index of "which function is the entry point" — a name left behind after the function was deleted sends the next reader (or agent) to call something that isn't there. It caught `updatePendingBadge()`, still listed in Key Functions while the Media Uploads section said the badge had been deleted outright. Names deliberately kept as a record of something removed (e.g. `poolHiddenReason`) are listed in the check's `IGNORE` set.

## Running Locally

```sh
python3 -m http.server 8080
# then open http://localhost:8080
```

**Preview mode (no Firebase login required):**
- `?preview=1` — admin mode (all tabs unlocked, local storage only)
- `?preview=2` — regular user mode (restricted tabs, local storage only)
- `?preview=3` — developer mode (see デベロッパ below, local storage only)

**On localhost the app does not connect to Firebase unless the URL has `?live=1`** (`localNeedsLiveFlag()` / `showLocalGuard()`, hosts matched by `LOCAL_HOST_RE`). Without a flag it shows a card with links to `?preview=1` / `?preview=2`. Reason: on 2026-10-28 a plain `localhost:8080` tab still had an admin login, so an unreleased branch (Ver-142) saved to production and raised `/data/_appSeq`; every device on the published Ver-140 was locked out by `checkStaleApp` until `_appSeq` was set back by hand. Only use `?live=1` when the local code has the same `APP_SEQ` as the published app. Do not remove this guard.

## 起動の速さ（2026-12-28）

起動のたびに全員が `index.html` を丸ごと読むので、**開いたときだけ要るものを `index.html` に足さない**。10月から3か月で1.8MB→3.1MBに増え、起動が遅いと指摘された。
- 別ファイル・外部の部品は `jsLoad(url, ready)` で使うときに読む（失敗したら次に押したときにやり直す）。`docsLoad(cb)`＝管理資料、`changelogLoad()`＝古い変更履歴、`xlsxThen(fn)`＝Excelの読み取り（SheetJS。`FileReader` の `onload` を必ずこれで包む。validate.mjs が確かめる）。`kbLoad`・`srqLoadExcelJS`・`glass.js` は従来どおり
- ログイン直後、権限の確認（`/admins` など）と同時に `/data` の受信を始める（`fbInit` の `dataWarm`＝何もしない受け手）。`D` に入れて `_fbDataLoaded` を立てるのは、退職・未承認の締め出しが済んだ後に付ける本来の受け手だけ。**`dataWarm` の中で `D` に触らないこと**
- 受信直後の処理（マスタの一覧・控えの保存など）はCPUを4倍遅くしても合計0.1秒未満だった。遅さの主因は通信量なので、ここを先に削らないこと

## Architecture

### Global State Object `D`

All application data lives in a single global variable `D`:

```js
var D = {
  pages: {},        // daily pages keyed by "YYYY-MM-DD"
  stf: [],          // staff names list
  stfHidden: {},    // { name: true } — hidden from assignment table/dropdowns
  phs: [],          // phone extension numbers
  dly: [],          // daily checklist items (every day)
  wd: {},           // weekday-specific checklist items { 月: [...], 火: [...], ... }
  lk: {},           // lock flags { duty: true, sm: true, ... }
  ope: [], cath: [], sup: [],          // procedure/supply type lists
  opeTree: [], cathTree: [], supTree: [], // hierarchical masters（supTree は旧・読むだけ。使用物品は下の supMaster）
  supPresets: [],   // 使用物品のプリセット [{op:'科|中カテゴリ|術式', items:['品名',…], by, ts}]。詳細は「OPE / カテカード」節
  supMaster: [],    // 使用物品マスタ [{kind:'タワー', items:[{n:'ウロタワー', depts:['泌尿器科'], all:true?}]}]。詳細は「OPE / カテカード」節
  roboLayouts: [],  // ロボット配置マスタ [{id:'rl_…', n:'配置A', imgs:[{k}], op?:'科|中カテゴリ|術式', room?:'1R', typ?:'非スクエア'}]。imgs は画像プールの図の置き場所。詳細は「OPE / カテカード」節
  roboPool: [],     // ロボット配置図の画像プール [{k, ts, sz, cap}]。図そのものは /robotImg/{k}
  roboRooms: [],    // ロボットの部屋の一覧 ['1R','2R','3R']（空なら ROBO_ROOMS_DEF）。読み出しは roboRoomsOf()
  featCfg: {},      // 機能のオン・オフ（管理者だけ）{ brk:false } のようにオフにした機能だけ持つ。読み出しは featOn(名前)
  homeCfg: {},      // トップページの初期の並び（管理者だけ）{ tiles:['today','cal',…] }。無ければ既定の6つ。個人の並びは /userPrefs/{uid}（/data の外）。詳細は「トップページ」節
  dutyCfgMaster: [], dutyCfg: [],     // duty slot definitions
  opsCfg: [], oc: [],                 // ops config, on-call config
  shift: {}, evts: {},                // shift/event data
  manual: {},       // task manuals { taskName: { text, media: [{url, name, type, pending?}] } }
  schedPresets: [], // schedule timetable presets
  stfLinks: {},     // { name: uid } — staff ↔ Firebase auth linkage
  stfEdu: {},       // { name: [...slots] } — education slot config
  fcmCfg: {},       // FCM push notification config
  emailjsCfg: {},   // EmailJS notification config
  autoAssignMode: 'weekday', // auto-assign mode
  psgAlertTime: '10:00',     // PSG 付箋未入力アラート時刻
  psgBannerStart: '07:30',   // PSG取り外しバナー表示開始時刻
  psgBannerEnd:   '08:30',   // PSG取り外しバナー表示終了時刻
  autoDelCfg: { enabled:false, period:365, interval:30, lastClean:0 }, // 自動削除設定（旧: localStorage個別キー、_migVer 4で移行）
  tablets: [],      // タブレット台帳（貸出対象名の配列）— 日々の貸出ログは D.pages[ds].tabletLogs
  ocFlow: '',       // OC対応フローチャート本文（複数行テキスト。OC集計タブのボタン→openOcFlowModal で全員閲覧、業務マスタの mst セクションで編集）
  makers: { cats: [], list: [] }, // メーカー担当者連絡先。cats:[{id,name}]（表示順）、list:[{id,cat,maker,person,tel1,tel2,mail,note,upd,ts,by}]。詳細は下記「メーカー担当者連絡先」節
  devMaster: [],    // 機器マスタ [{id:'dk…', n:機種名, items:[{id:'dv…', n:機器名, no:管理番号, loc:設置場所}]}]。詳細は「機器マスタ」節
  wdDepts: [],      // 設置部署マスタ（D.wd項目のsubsで選ぶ部署名の共通リスト。PHSマスタ/tabletsと同型の単純な文字列配列）
  eduProgress: {},  // 教育到達度 { 氏名: { 項目key: {lv,by,ts,hist[],goalFy?} } }。詳細は下記「実績・教育到達度」節
  eduCfg: { ceEdu:false }, // オペ・カテ症例行に教育者欄を出すか（既定OFF）
  eduItems: { ward:[], device:[], hd:[] }, // 教育到達度6分類のうち病棟外回り/機器管理/透析の細目マスタ（新設・空スタート）
  shiftImpCfg: {},  // 勤務表の取り込みの区分けライン {helpAfter:職員の一番下の人}（一番上から全員ヘルプの表だけ {helpFrom:一番上の人}）。「Shift Import」節
  hdShiftTimes: {}, // HD遅出の勤務時間 { '遅1':{s:'11:00',e:'19:45'}, … }。読み出しは hdShiftTime(code)（無ければ HD_SHIFT_TIME_DEF）
  evtRanges: [],    // 期間イベント [{id, n, from, to, kind?:'hd', skip?:{日付:true}, by, ts}]。1日ずつの events / D.evts とは別に持ち、表示のときだけ合わせる（evtRangesOn(ds)）
  hnEduItems: [],   // 本院ヘルプへの分院ルールの説明項目 [{id:'he_…', t:'項目'}]（教育担当・管理者が編集）
  hnEdu: {},        // その記録 { ヘルプの氏名: { 項目id: {by, ts} } }。キーがある＝説明済み。詳細は「本院ヘルプへの分院ルールの説明」節
  supReqCats: [],   // 物品請求のカテゴリ [{id:'sc_…', n:'透析'}]。空なら初期の5つ（srCats()）。「物品請求」節
  supReqItems: {},  // よく使う物品 { id: {n, mk?, model?, qty?, by, ts} }（部署で共通）。詳細は「物品請求」節
  supReq: {},       // 物品請求 { id: {n, mk?, model?, qty?, note?, reqDs, reqBy, reqUid, ts, ordDs?…, rcvDs?…, cxl?} }。詳細は「物品請求」節
  lendBook: {},     // 本分院の貸出返却の台帳 { id: {dev, dir:'h2b'|'b2h', from, to, by, note, …} }。詳細は「掲示板のカテゴリ」節の台帳の項
  boardCats: [],    // 掲示板のカテゴリ [{id:'bc_…', n:'透析'}]。空なら初期の5つ。詳細は「掲示板のカテゴリ」節
  opsChk: {},       // 6MW・PSGの確認項目 { mw:[{id,t}], psgOn:[…], psgOff:[…] }（既定値は読むときに補う。詳細は「OPE / カテカード」節）
  _migVer: 6        // data migration version flag (increment when running one-time migrations)
};
```

Each `D.pages["YYYY-MM-DD"]` contains all data for a single day: `duties`, `checks`, `memos`, `ops`, `ocData`, `schedule`, `placement`, `ops_cards`, `tabletLogs`, etc.（`staffZone`/`staffAdj`/`hdDuty` は `placement` に統合済みの旧フィールド。削除はせず読み出し時に吸収する）

### Adding New D Properties

When adding a new top-level property to `D`, update **all five** of these locations:

1. `var D = {...}` initialization (line ~1539)
2. `loadD()` — localStorage hydration (`D.newProp = s.newProp || default`)
3. Firebase `/data` listener — hydration from Firebase (`D.newProp = d.newProp || default`)
4. Logout reset block (`D.newProp = default`)
5. Backup/restore key arrays — **three** `forEach` calls containing `'emailjsCfg','fcmCfg','stfLinks',...`: Firebase snapshot restore, local auto-backup restore, and `importBackup()` (JSON file restore). All three must stay identical; `importBackup()` was previously missed and silently dropped 12 settings on restore.

### Persistence

- **Firebase ON**: `saveD()` sends **only the paths that changed** with `fbDB.ref('/data').update()` (差分保存, 2026-09-30). Paths are top-level keys, except `pages`, which is split per field of each day (`pages/YYYY-MM-DD/field`, via `syncPageFields`). `_syncBase` (path → JSON string) holds "what the server last had"; `syncTakeDiff()` compares it with the current `D`, returns `{path: value|null}` and advances the base. The `/data` listener resets `_syncBase` right after hydrating `D` (before migrations), using the incoming value for pages kept from `_savePageQueue`. Failed writes call `syncForget()` so the paths go out again next time; `_syncBase = null` forces every path (used when correcting a stale-session overwrite). **Do not go back to `set(D)`**: at 0.77MB per save plus the same again to `/recent_backup`, a save took seconds on the ward network, queued saves waited, and the stale full copy overwrote other people's input.
  - **A permission denial never stalls later saves.** `_doFbWrite` sends through `_sendDataUpdate(upd)`: if the batch is still rejected with `PERMISSION_DENIED` (e.g. this device's copy of `D.lk` is stale), it re-sends path by path, commits what is allowed and drops only the denied paths (one toast + `writeLog` per key per session). Without this, `syncForget` re-queued the same rejected batch on every save and *all* saves failed until reload. `saveDPaths` falls back to `saveD()` on any error (including denial) for the same reason.
  - **The old "古いセッション上書き検出" no longer re-sends anything.** It compared `_savedAt` (each device's own clock) and, when an incoming value was 8 s older than this device's last save, discarded the incoming snapshot and re-sent this device's whole `D` (`_syncBase = null`). Since diff saves, a stale session can only send the paths it changed, so this guarded nothing and instead fired on clock skew alone (2026-10-14: a 10-second skew) — dropping the other person's newest change and re-sending every page. It now only writes a log line (at most every 10 min). Do not restore the re-send.
  - **Regular users never send a key they may not write.** `_doFbWrite` passes the diff through `regularDataUpdate()` for non-admins, which drops every path whose top-level key fails `dataWritable(key)`. A multi-path `update()` is rejected as a whole if any single path is denied, and that would stall every later save — so the filter is not optional. Dropped keys simply revert to the server value on the next `/data` event.
  - **`DATA_WRITE_PERM` is the single table of who may write each `/data/{key}`** (`'all'` = every approved user, a lock id = `can(id)`, `'edu'` = `perm_edu`, `'rec'` = every approved user may create/update one child at a time but only admins/devs may delete or overwrite the whole key — the key must also be split per child in `syncSigMap`, `'recd'` = the same but staff may also delete one child (`supReqItems`), absent = admin only). `database.rules.json`'s `data` children must list exactly the same keys with the matching condition — `validate.mjs` checks both directions. **When adding a new top-level `D` property that non-admins edit, add it to `DATA_WRITE_PERM` *and* `database.rules.json` (and `database.rules.prepare.json` is unaffected: it still allows all of `/data`).** Forgetting it doesn't throw; the edit just silently never reaches other staff once the final rules are live.
- **Firebase OFF / fallback**: writes to `localStorage` key `'ce2'`
- **Logs**: written via `writeLog()` to Firebase `/logs`
- **Media**: uploaded to Firebase Storage at `manual/{taskName}/{timestamp}_{filename}` (manuals), `memo/{ds}/{ts}_{idx}_{filename}` (memos), `board/{ts}_{idx}_{filename}` (board post images), `board/reply_{ts}_{idx}_{filename}` (board reply images)
- **Board**: stored at Firebase `/board` (independent of `/data`). One board for CE and HD since 2026-11-16, split by category `p.cat` (see 掲示板のカテゴリ). Posts (and replies) may carry a `media` array (images only); non-admin uploads get `pending: true` and go through the same approval flow as memo media (`approveBoardMedia`/`rejectBoardMedia` for posts, `approveBoardReplyMedia`/`rejectBoardReplyMedia` for replies — both scanned by `listPendingMedia`, which emits `kind:'board'` and `kind:'boardReply'` entries)
  - **既読 (read receipts)**: each post carries `reads: { uid: { n: displayName, ts } }`. `renderBoard()` writes the current user's read entry the first time it renders a post they haven't read yet — **only while the board modal is actually open (`boardPanelOpen()`)**; `#pane-board` never gets `display:none` when the modal is closed, so the `/board` listener used to re-render (and mark read) for everyone. The listener and `flushPendingRender` also check `boardPanelOpen()`. `openBoardPanel()` resets the category to すべて and clears the search (checked via `p.reads[currentUser.uid]` so it never re-writes — no infinite loop). The 👀 count shown excludes the post author's own read; `toggleBoardReads(id)` expands the name+time list.
  - **カテゴリタグ**: posts carry `tag` (`'info'`|`'req'`|`'etc'`, default `'etc'`, see `BOARD_TAGS`). `req`-tagged posts can be marked `resolved: true/false` (with `resolvedBy`/`resolvedAt`) by the author or an admin via `toggleBoardResolved()`; resolved posts render dimmed (`.brd-post.resolved`). `board-list` has a filter chip row (`setBoardFilter()`, module-level `_boardFilter`) for all/info/req/etc/unresolved-only.
  - **並び・新しい返信・編集（2026-11-24）**: 並びはピン留め→ `boardLastAct(p)`（投稿か返信の新しい方。編集・既読・ピンでは動かさない）。自分以外の、既読時刻より後の返信は `boardNewReplies(p, readTs, uid)` が返し、投稿に「💬 新しい返信 N」、返信行に `.brd-reply.new`。未読バッジ（`boardUnreadCount`）も同じ関数で数える（自分の返信は数えない）。掲示板を開いている間は開く前の既読時刻 `_boardOpenReadTs` で判定する（`openBoardPanel` が `markBoardRead` で時刻を進めるため）。編集は `boardCanEdit(p)`＝書いた本人だけ、Excel取り込み分（`p.imp`）だけ `isAdmin`（2026-11-24 本人）。`openBoardEdit(id)` → `saveBoardEdit` で カテゴリ・件名・本文を直し、変わった項目と `editedAt`/`editedBy` だけを `update()`（返信・既読は触らない）。編集前の文は残さない（ログに冒頭20文字だけ）。患者情報の確認は投稿と同じ。ルールは元から「投稿の書き換えは本人か管理者」なので変更なし
  - **セルフ既読（2026-12-05 本人）**：⚙ 設定の「掲示板のセルフ既読」（`/userPrefs/{uid}.brdSelf`、`brdSelfOn()`／`brdSelfSet(on)`）を使う人だけ、投稿ごとに「確認」ボタン（`brdChkToggle(id)`）が出る。記録は `/boardChk/{uid}/{投稿id} = 確認した時刻`（本人だけが読み書き＝ルールで強制、端末の写し `ce2_brdchk_{uid}`）。掲示板を開いたときに `brdChkLoad()` が1回だけ読む。未確認の判定は `brdUnchecked(p)`＝押していない、または押したあと返信・編集で動いた（「確認後に更新」）。絞り込みチップ「未確認だけ」（`_boardFilter='unchk'`）。自動の既読（`reads`）とは別で、ほかの人には見えない。**本番でアカウントに保存するには `database.rules.json` の `userPrefs`（`brdSelf`）と `boardChk` の反映が必要**（未反映だと端末にだけ残る）。
  - **ピン留め期限**: `pinBoard(id, pin)` prompts for a number of days when pinning (blank = no expiry) and stores `pinUntil` (ts). `boardPinActive(p)` — `p.pin && (!p.pinUntil || p.pinUntil > Date.now())` — is the single source of truth for sort order and the 📌 badge/expiry-date label. Admins auto-clear expired pins (`/board/{id}/pin` → `false`) inside `renderBoard()`.

`saveD()` always writes the **full** `D` object to localStorage; Firebase receives only the diff. After mutating any property of `D`, call `saveD()`.

**Critical guard**: `_fbDataLoaded` must be `true` before `saveD()` writes to Firebase. It is set when the `/data` listener first fires. This prevents empty-D overwrites on login. **Do not bypass this guard.**

**The guard's side effect is covered by a blocking overlay (`#sync-ov`).** Anything typed between login and the first `/data` response is written only to `localStorage`, then silently replaced when the data arrives. `onAuthStateChanged` calls `showSyncOverlay()` on login, and the `/data` listener calls `hideSyncOverlay(true)` right where it sets `_fbDataLoaded = true` (shows 「✅ 同期しました」 for 2 s). The top-bar label `#sl` is `display:none` on phones, which left only an 8 px dot — that is why this is a centered overlay rather than a better label. After `SYNC_SLOW_MS` (15 s) the card offers 🔄 再読み込み instead of trapping the user; a listener error calls `syncOverlayFail(msg)`. **Offline after the first load is deliberately not blocked** — the SDK queues writes and sends them on reconnect, so `updateOfflineBanner()` only shows a strip (`#offline-bar`) under the top bar; blocking would stop recording wherever reception is weak. While the strip is up, `body.is-offline` sets `--offline-h` (24px) — `--off-h` is the sum of `--offline-h` and the PSG-removal strip's `--psgb-h` (see PSG外し Detection), defined on `body` — and the three layouts that offset by the top-bar height (`.ab`, the mobile `.sb`, the mobile `#pane-assign,#pane-sum`) add it, so the strip pushes the page down instead of hiding the mobile tab row — **any new layout that offsets by `var(--th-all)` must add `var(--off-h,0px)` too.** Do not remove the overlay to "let people start typing sooner" — the typed input would be lost.

#### ユーザー入力がFirebaseのキーになる箇所（保存が止まる事故の元）

Firebase RTDB はキーに `. # $ [ ] /` を使えず、含まれると `set()` が **Promise の reject ではなく同期 throw** する。以前はこれで `_saveWriting = true` のまま中断し、**リロードするまでアプリ全体の保存が止まった**。いまは `trySend` が受け止めて壊れた経路だけを捨てる（下の「形の壊れた値で保存を止めない」）が、その項目は保存されないままなので、入り口での正規化は今までどおり要る。

**守り方は値の種類で2つに分ける（2027-01-02、「No.5」が「No_5」と出ていたのを直したとき）。**
- **人の名前は、入り口で `fbSafeName()` を通す。** 氏名は何十か所でそのままキーになるので、表示とキーを分けない。使えない文字だけを全角にする（`J.スミス` → `J．スミス`）。
- **部署・イベント・特殊治療・教育項目は、入力した文字のまま `D` に入れ、キーにするときだけ `fbSafeKey()` を通す**（`No.5` → キーは `No_5`）。キーにする場所は `dat.subChecks[sid]`・`dat.evtKinds`・`dat.evtMeta`・`eduKey()` だけ。**入り口で `fbSafeKey` を通す形に戻さないこと**（画面の名前が「_」に化ける）。読むときも必ず通す（`wdSubProgress(ds, sid)[fbSafeKey(部署名)]`）。
- `No.1` と `No_1` は同じキーになって記録が混ざるので、追加・改名の重複の確認は `sameKeyName(a, b)` を使う。逆に、この性質のおかげで「No_1」→「No.1」の改名では記録を動かさなくてよい。
- 試験は `node .github/scripts/name-keep-test.mjs`（CI でも実行）。

| 入り口 | 正規化する値 | これで守られる下流 |
|---|---|---|
| `addStf()` / `confirmEditModal()` の `type:'stf'` | スタッフ氏名 | `D.stfLinks` `D.stfHidden` `D.stfEdu` `dat.placement.people` `dat.hdNotes` `dat.hdAbsent` |
| `addHelpStaffFromModal()` | ヘルプ職員名 | `dat.placement.people` |
| `parseShiftSheet()`（`name` と `hn`） | 勤務表Excelの氏名 | `D.shift[ym]` |
| `eduKey(catId, dept, cat, name)` | 到達度の項目キー | `D.eduProgress[氏名]` |
| `hnEduSet(name, id, on)`（ヘルプの氏名は入口の `addHelpStaffFromModal`・`parseShiftSheet` で正規化済み） | ヘルプの氏名 | `D.hnEdu[氏名]` |

**`D` に入る値が新しくオブジェクトのキーになるときは、人の名前ならこの表に足して入り口で `fbSafeName` を、それ以外ならキーにする場所で `fbSafeKey` を通すこと。** 保存前のサニタイズ（`sanitizeManualKeys` / `sanitizeEduProgressKeys`）は既存データの後始末であって、キーと値の対応が崩れる（`D.stf` の氏名は元のまま、`D.stfLinks` のキーだけ変わる等）ので、新規の防御には使わない。

After `saveD()`, `_savingTs` suppresses listener-triggered re-renders for 2 seconds to prevent the Firebase echo from overwriting in-progress UI state. **見送った再描画は捨てずに後で行う**：リスナーは入力中（`#main` の入力欄にフォーカス）と保存直後2秒は `renderPage` を見送るが、開いている連絡表の中身が本当に変わっていれば（`pageSig(v)` で比較。Firebase が空配列・null を保存しない差と `_` で始まるキーは無視するので、自分の保存のエコーは「変わっていない」になる）`markPageRenderPending()` で印を付け、`flushPendingRender()` が入力欄から離れ・指も離れて600ms後に描き直す。**「入力中」は `mainEditing()` が唯一の判定**（リスナー・`safeRenderPage`・`flushPendingRender` 共通）：文字を打つ欄（`isTypingField`）はカーソルがある間ずっと、チェックボックス等は最後の操作から3秒、選択欄は8秒だけ入力中とみなす。PCは押したあともカーソルが残るので、カーソルの有無だけで判定すると他の人の変更を延々と出さなくなる（2026-09-30「PCだけ同期が不安定」の原因）。文字欄は描き直し待ちのまま20秒打たなければ、**書き換えていない欄（`data-phi-base`／`defaultValue` と同じ値）だけ**カーソルを外して進める（変換中は除く）。書き換えた欄を勝手に外すと患者情報の警告や保存が本人の操作なしに走るので、外さずに「🔄 他の人の更新があります」の案内（`showPendingRenderChip`）を出して押してもらう。すぐ描き直さないのは、入力欄の次に押そうとしたボタンが押す前に作り直されてタップが空振りするため。入力欄が DOM ごと消えると `focusout` が出ない端末があるので、見送り中は1.5秒ごとに自分でも見直す。`safeRenderPage()` も入力中なら同じ印を付ける。

#### 送信前の入力（下書き）を作り直しから守る

`renderPage`/`renderPageHD` は `#main` を、`renderMemos` は `#memo-list` を、`renderBoard` は `#board-list` を丸ごと作り直すので、他の職員の保存を受信しただけで送信前の申し送り・返信・編集中の本文・掲示板の返信が空に戻っていた（現場報告あり）。作り直す前に `draftCapture(root)` で拾い、後で `draftApply(d)` で戻す。
- 対象は `DRAFT_TEXT_SEL`（`#memo-new`・返信 `mp-ri-*`・編集 `mp-ei-*`・掲示板返信 `brd-ri-*`）と `#memo-carry`、開いている返信欄・編集欄（`DRAFT_OPEN_SEL`）、フォーカスとカーソル位置だけ。**D に保存済みの欄は対象にしないこと**——D の値のほうが新しく、古い入力で上書きしてしまう。
- 連絡表は `mainDraftsBefore()`（両レンダラーの冒頭）／`mainDraftsAfter(ds)`（`bindMemoInput` の直後）。いま映っている日のキー（`mainDraftKey(ds)`＝「日付|主観」）を `#main` の `data-draft-key` に持たせ、`_draftStore[キー]` に拾う——`openPage` は `curDs` を先に書き換えるので `curDs` は当てにならない。別の日を開いて戻っても残る。
- **送信・保存が済んだ欄は、描き直す前に閉じて空にすること**（`memoReplySent`・`_doSaveMemoEdit` がそうしている）。閉じずに `renderMemos` を呼ぶと下書きとして戻ってしまう。
- 掲示板は返信欄にフォーカスがある間 `/board` の受信で描き直さず `_boardRenderPending` を立てる（誰かが掲示板を開くだけで既読の書き込みが全員に届くため）。

#### 保存待ちのページは受信で上書きしない

`/data` の受信時、`_savePageQueue` の待機分は `syncPagePatch` で前回の同期との差を取り、新しいページの該当欄だけに重ねる。受信データ自体に書き込むと未送信の変更を保存済みと誤認するので、`_syncBase` は必ず受信したままのページで作る。

`_saveQueued`（全体保存の順番待ち。前の保存の返事を待つ間の変更）も同じで、`syncOverlayQueued(d, _saveQueued)` が受信した値に重ねてから `D` に入れる。重ねないと、待っている間に他の人の変更が届いただけで手元の変更が消え、続けて編集すると消えたまま確定する（2026-12-26 の点検で再現）。

#### 受信すると空の欄は無くなる

Firebase は空の `{}`・`[]`・null を保存しないので、描画のときに `dat.ocData = {}` と補っても、次の受信（自分の保存のエコーを含む）で `D.pages[ds]` ごと差し替わり、欄が無くなる。保存直後2秒は描き直さないので、**イベントの中で `D.pages[ds].欄.項目` を直に読み書きしないこと**——例外になり、入力がエラーも出さず保存されない（OC欄で起きていた）。その場で欄を作り直してから書く（OC欄は `live()`）。配列も同じで、最後の1件を消すと undefined になる（`normArr` を通す）。

#### 形の壊れた値で保存を止めない

キーに使えない文字があると SDK は Promise を返さず例外を投げる。`/data` への送信は必ず `trySend(body, ds)` を通し（`INVALID_DATA` の reject に変わる）、`sendWithoutInvalid` が壊れた経路だけを捨てて残りを送る。入口で `fbSafeKey()` を通すのが本命で、これは最後の受け皿。試験は `node .github/scripts/sync-guard-test.mjs`（CI でも実行）。

業務マニュアルを引くのは `manualOf(task)` だけ（`D.manual` のキーは `fbSafeKey` 済み。業務名のまま引くと `/` を含む業務が空に見え、書き直しも捨てられる）。

#### `saveDPage(ds)` — page-level partial write (limited use)

`saveDPage(ds)` は `syncPagePatch(ds, page)` を使って `/data/pages/{ds}` 直下の変更欄のみを `update()` する。削除した欄は null。チェックや症例だけの保存で申し送りを上書きしない。端末内の控えは従来どおり D 全体。

- Uses its own state (`_savePageWriting`, `_savePageQueue`) — completely separate from `saveD()`'s queue (`_saveWriting`/`_saveQueued`). Multiple `saveDPage()` calls serialize through this queue (dedup by `ds`).
- Same `_fbDataLoaded` guard as `saveD()` — never bypassed.
- If `D.pages[ds]` doesn't exist (page deleted), delegates to full `saveD()`.
- **Ordering guard**: if a full `saveD()` write is in-flight or pending (`_saveWriting || _savePending`), `saveDPage()` defers entirely to `saveD()` instead of writing the page directly. This prevents a stale full-`D` snapshot (taken *before* the page edit) from landing in Firebase *after* the page-level write and silently reverting it.
- Does **not** touch `/recent_backup` — that's updated only by full `saveD()`'s success callback.

**Only use `saveDPage(ds)` where the change is unambiguously scoped to a single page** — currently: ops card item lists and field binds (`buildOPS`'s `saveItems()` / `bind()` / free-card / PSG付箋 handlers), checklist checkbox toggles (`mkCk`), memo post/done-check/delete (`_finishPostMemo`, `doneMemo` handler, `delMemo`), and schedule block add/import/clear/move/resize/delete (`schedAddBlock`, `schedImportDuties`, `schedClear`, `schedBindInteractions`). Duty assignment, staff/master edits, and anything with cross-page side effects still use full `saveD()` — do not switch those to `saveDPage()` without re-checking every side effect (`maybeLateToast`, `writeLog`, pool refresh, etc.).

### Firebase Setup

```js
var FB_CFG = { apiKey: "...", ... };
var FB_ON = !FB_CFG.apiKey.includes("YOUR_");
```

`FB_ON` is `true` when a real API key is configured.

### Authentication & Access Control

- Firebase Email/Password auth
- Admin status: `/admins/{uid}` = `true` in Firebase
- Per-user granular permissions: `/userPerms/{uid}` = `{ duty: true, memo: true, tab_master: true, ... }`
- Global: `isAdmin` boolean, `currentUser = { uid, email, displayName, isAdmin, perms: {} }`
- Idle auto-logout: 30 minutes with 5-minute countdown warning

```js
function lk(id)  { return !!(D.lk && D.lk[id]); }  // is section globally locked?
function can(id) {
  if (isAdmin) return true;
  if (!lk(id)) return true;
  return !!(currentUser && currentUser.perms && currentUser.perms[id]); // per-user override
}
```

**Always use `can(id)` for permission checks — not `lk(id)&&!isAdmin`.** The latter ignores per-user grants.

**デベロッパ（`/devs/{uid}: true`、`isDev` / `devOn()` / `adminLike()`、2026-10-29）**：管理者とは別の権限。海斗の開発用アカウント向け。
- **読むのは管理者と同じ全部、変えられるのは業務とマスタ全部、「人と安全」は変えられない。** 人と安全＝職員名簿・紐付け・非表示・職員番号・教育枠（`stf`/`stfLinks`/`stfHidden`/`stfNo`/`stfEdu`）、ロック設定（`lk`）、自動削除、災害PIN・災害対応中、通知設定（`emailjsCfg`/`fcmCfg`）、ユーザー管理・権限・利用許可・`/devs` の付け外し、バックアップの作成以外（復元・削除・間引き）、改善要望の削除と管理者メモの変更、担当の希望の状態・返信・メモ。**この線はルール（`DEV` の条件）とアプリの両方で引いている。**
- アプリ側：`adminLike()`（管理者かデベロッパ）は「管理者の画面を見る・業務とマスタを変える」判定、`isAdmin` は「人と安全」の判定のまま。**新しく管理者限定の処理を足すときは、どちらに当たるかを決めてから書くこと**（迷ったら `isAdmin`）。`can(id)`・`canEdu()`・`dataWritable(key)` はデベロッパに真を返す。`DATA_WRITE_PERM` の `'dev'` は「管理者とデベロッパだけ」（`phs`・`shift`）。人と安全の `D` の項目は表に載せない（＝管理者だけ）。
- ルール側：`/data` の各項目に `DEV` を足し（validate.mjs が `DATA_WRITE_PERM` と照合）、管理者だけが読める場所（`/logs`・`/backups`・`/backup_meta`・`/recent_backup*`・`/feedback`・`/feedbackMemo`・`/dutyReq`・`/userPerms`・`/access`・`/fcmTokens`）の読み取りに `DEV` を足した。他人の掲示板投稿・タスク・ロボット配置図・勤務希望テンプレの書き込みも `DEV` 可。`/devs` の書き込みは管理者だけ。
- 付け外しは管理者のユーザー管理の「🛠 デベロッパにする／外す」（`toggleDevPriv`）。退職処理（`retireStaff`）と利用停止（`setUserAccess(uid, false)`）は `/devs` も消す。管理者には付けない。**ルールの `DEV` は「`/devs` が true かつ `/access` が true」**——`/devs` だけを見ると、利用停止にした人がデベロッパの権限を持ち続ける（2026-10-29 のセキュリティレビューで指摘）。アプリの `isDev` も同じ条件で決める。
- **他の人の画面にデベロッパだと分かる印は出さない**（申し送り・掲示板の「管理者」バッジは `isAdmin` のまま）。🛠 は本人のトップバーと、管理者のユーザー管理・ログ画面にだけ出る。
- 本人のトップバーの「🛠 開発」（`toggleDevView`）で「一般の見え方」に切り替えられる（`_devAsGeneral`、その画面を開いている間だけ）。切り替え中は `devOn()` が偽になり、画面とアプリ側の書き込み判定が一般職員と同じになる（ルール上の権限は変わらない）。
- `writeLog` はデベロッパの操作に `dev:true` を付け（切り替え中も）、ログ画面の「🛠 開発」で絞り込める。
- **開発の道具**：トップバーの「🛠 開発」は開発パネル（`openDevPanel` / `renderDevPanel`）を開く。版番号と本番の `_appSeq`（`checkStaleApp` が受信のたびに `_srvAppSeq` に控える。食い違いを色で出す）、同期の状態、`D` の大きさ、この画面のエラー（`_errRing`）、全員のエラー（`devLoadErrLogs`、`/errLogs` の最新30件）、アナリティクス（`openAnalytics`、下の `/usageD` の項）、一般の見え方の切り替え。
- **エラーの日本語の説明（`errExplain(msg)` / `ERR_JA` / `errWhereJa`）**：開発パネルのエラーに、何が起きたかの日本語と目安（影響小／要注意／不具合）を付け、元の英語の文は下に残す。`ERR_JA` は上から順に最初に当たった式を使う。説明の無いエラーが出たら `ERR_JA` に足すこと。
- **エラーの自動記録（`errCapture`）**：`window` の `error`／`unhandledrejection` を `/errLogs/{id} = {ts, ver, msg, src, line, col, stack?, where, mode, dev}` に残す。**職員名・uid は入れない**。患者情報の赤が出る文字列は伏せる。同じエラーは1画面1回、1画面 `ERR_SEND_MAX`（10）件まで、プレビュー・初回受信前・災害モード・古い画面では送らない。作成は承認済みの職員なら誰でも、読む・消すは管理者とデベロッパ（ルール）。`ERR_KEEP_DAYS`（30日）より古いものは管理者かデベロッパのログイン時に `cleanOldErrLogs` が消す。
- **Claude 用の確認コマンド `tools/peek.mjs`**（`node tools/peek.mjs feedback [--all]` / `errors`）：Firebase CLI で本番の改善要望（管理者メモ付き）とエラー記録を読むだけ。名前は出さず記名／匿名だけ、写真は「写真あり」だけ。
- ロックタブ（ロック設定・ユーザー管理・自動削除）はデベロッパに出さない。改善要望は返信・自分の返信の修正・進捗変更ができる。担当の希望の一覧は読むだけ。勤務表の取り込みで職員番号（`stfNo`）は送られない（人の項目なので `regularDataUpdate` が落とす）。

**職員とアカウント（マスタの「職員・勤務表」の組、`renderStfList`。2026-11-30 に👥スタッフタブから移した）**：名簿（`D.stf`）とログイン用アカウント（`/users`・`/admins`・`/userPerms`）を1人1行にまとめた画面。アカウント情報は `loadStfAcct()` が開いたときに読んで `_stfAcct` に持つ（60秒で読み直し）。プレビューでは Firebase に触れず `stfAcctDemo()` の見本で描く（`stfAcctReal()` が偽）。
- 追加は `openStfAddModal()` → `doRegister()`：氏名だけなら名簿へ、メールもあれば別アプリ枠（secondApp）でアカウントを作り `D.stfLinks[氏名]=uid` まで一度に行う。既存の職員にアカウントを足すときは `openRegModal(氏名)`（氏名欄は読み取り専用）
- 職員ごとの `openStfAcctModal(氏名)`：パスワード再設定メール（`sendStfResetMail` → `sendPasswordResetEmail`。メールアドレスはログに残さない）・管理者・編集権限（`acctPermsHTML(uid, perms)`、ユーザー管理画面と共用）・紐付け
- **退職は `retireStaff(氏名)` だけを通す**：名簿から外す・`D.stfLinks`/`D.stfHidden` を外す・アカウントがあれば `/users/{uid}/retired=true`＋`/admins`・`/userPerms` を消す。過去の記録（連絡表・到達度・職員番号）は消さない。ログイン時（`fbInit` の `/admins` 読み込みと同じ Promise.all）に `retired` を見て、管理者以外は締め出す——`/users` の `set()` より前で判定すること（set すると印が消える）。**鍵ではなくガードレール**なので、確実に止めるには Firebase Console でアカウントを無効化する（確認画面でも案内）。旧 `rmStf` は確認なしで消していたので `retireStaff` へ寄せた
- 本人のパスワード変更は `openPwChangeModal()`（右上の名前 → 表示名の画面のボタン）。今のパスワードで `reauthenticateWithCredential` してから `updatePassword`
- 名簿の誰にも紐付いていないアカウントは表の下（`#stf-orphans`）に出し、`stfAdoptAccount(uid)` で氏名を決めて名簿に入れられる

**Exception — スタッフマスタ is `isAdmin`, not a lock.** `renderStfList` / `addStf` / `rmStf` / `mvStf` / `editStfItem` / `confirmEditModal`'s `type:'stf'` branch all gate on `isAdmin` directly, and the 👥 スタッフ tab itself is admin-only (which also puts PHS番号 and 勤務表インポート behind admin, since they share `pane-staff`). The old `sm` lock was **removed from `LOCK_DEFS`** rather than left as a dead toggle. Before removing it, `sm` was doubling as the permission for 使用物品マスタ (`supTree`) renames while `opeTree`/`cathTree` referenced `om`/`cm` — ids that never existed in `LOCK_DEFS`, so `lk()` returned false and `can()` always allowed them; all three now use `mst`, matching their sections' own `data-perm`. Stale `D.lk.sm` / `userPerms[uid].sm` values are simply never read.

#### Lock IDs (`LOCK_DEFS`)

| id | label | notes |
|---|---|---|
| `duty` | 担当割り当て | |
| `phs` | PHS番号の変更 | |
| `ops` | 業務内容（オペ/カテ等） | |
| `dm` | チェックリスト（共通）の編集 | pane-master 共通業務セクション |
| `wm` | チェックリスト（曜日別）の編集 | pane-master 曜日別業務セクション |
| `mst` | 各種マスタの編集 | OPE/カテ/使用物品/担当枠/スケジュール/PSG通知/タブレット台帳/HD特殊治療セクション。3階層ツリー（`opeTree`/`cathTree`/`supTree`）のリネーム（`confirmEditModal` の `type:'tree'` と `editTreeItem`）もこれ |
| `cl` | チェックリストの入力 | |
| `memo` | 業務連絡・申し送りの編集 | |
| `pg` | 連絡表の生成・削除 | |
| `show_phs` | PHS番号欄の表示切替 | 反転ロジック（ON=表示、OFF=非表示） |
| `tablet` | タブレット貸出の記録 | 貸出/返却/削除の操作をゲート。台帳マスタ編集は `mst` |
| `maker` | メーカー連絡先の編集 | 閲覧・検索・コピーは常に全員可。追加/編集/削除のみゲート。既定は未ロック。Excel一括取り込みはこのロックと無関係に常に管理者限定（`isAdmin` 判定） |

**セクションの `data-perm` と、その中身を書き換える関数の `can()` は必ず同じidにすること。** かつて スケジュールプリセット（`addSchedPreset`/`rmSchedPreset`/`mvSchedPreset`/`editSchedPreset`）・PSG通知設定（`savePsgAlertTime`/`savePsgBannerTime`）・担当枠マスタ（`editDutyMaster`）の7関数が、セクションは `data-perm="mst"` なのに `can('dm')` で判定していた（`dm` だけ付与された人がコンソール経由でマスタを編集できる状態）。`addDutyMaster`/`rmDutyMaster` に至ってはチェック自体が無かった。すべて `mst` に統一済み。

**UIでボタンを隠すだけで済ませないこと。** `/data` は Firebase ルール上「認証済みなら誰でも読み書き可」なので、クライアント側のチェックは鍵ではなく**ガードレール**（誤操作の防止と、将来の変更で誤った経路から呼ばれることの防止）。それでも、破壊的な操作と機微情報の露出は関数側でも必ず判定する：

- `runAutoDelNow` / `checkAndDeleteOldData` / `saveAutoDelSettings` — `isAdmin`（連絡表・画像・ログを**不可逆に**消すため）
- `delMemo` — `isAdmin || 本人`（`delMemoReply` と同じ条件。申し送りは患者ケアの引き継ぎ記録）
- `exportEduMapCsv` — `canEdu()`（全職員の到達度を書き出す）
- `renderPerf` — 表示対象が自分以外なら `canEdu()`。`_perfName` はただのモジュール変数なので、**毎回照合しないと**「変更」ボタンを経由しない経路で他人の到達度が出る

#### Tab Visibility

`updateTabVisibility()` controls which sidebar tabs non-admin users can see. It must be called after any change to `currentUser.perms` (e.g., inside `saveUserPerm()` when the current user's own permissions change).

```js
// Tab visibility is controlled by explicit tab_ permissions,
// NOT by edit-lock permissions
// 'staff'・'lock' タブは 2026-11-30 に廃止し、マスタの組「職員・勤務表」「ロック・自動削除」へ移した
'master': isAdmin || hasPerm('tab_master'),  // マスタタブ（中身は data-perm / data-mode でさらに出し分け）
'logs':   isAdmin,
'docs':   isAdmin,
```

`cal` / `assign` / `sum` / `task` / `shiftreq` / `supreq` / `lib` are deliberately **not** in the `show` map — they are usable by everyone in both modes, and the map only lists tabs that need controlling. **Since the トップページ they are also hidden in the tab strip** (`.stab-off` = `display:none!important`, so `updateTabVisibility` can never show them again; the buttons stay in the DOM because `swTab`'s highlight loop and the many `swTab('cal')` callers refer to the ids). The strip shows only トップ / すべての機能 / 設定 plus the admin tabs above (every visible tab and the 管理資料 submenu use line icons — `<span class="hm-sic" data-ic="…">` filled by `homeFillIcons()`, colour = text colour); every other feature is reached through `homeOpen(id)` (see トップページ).

**主観モードによる出し分けはタブではなくサブタブで行う。** `updateTabVisibility()` の後半が `subtab-at`（CE担当表）と `subtab-fair`（CE公平性）を HD主観で、`subtab-hdfair`（HD公平性）を CE主観で隠し、隠れたサブタブを開いたままモードを切り替えたときは `swSubTab('my')` へ退避させる。公平性2つはどちらも管理者のみ。担当表タブごと隠さないのは、**マイ担当がHD勤務のシフトも出す画面**（`renderMySchedule` は `_viewMode` で分岐しない）で、HD主観からも辿れる必要があるため。`swTab('assign')` の既定サブタブも主観で変わる（HDなら `my`）。

集計タブ（`sum`）は主観でもパーミッションでも出し分けない——集計は「どちらの目で見るか」に依らない事実だから。HD集計サブタブもCE主観から見える。

**`swTab` must never call `updateTabVisibility()`** or the escape lines become an infinite loop.

`tab_master` is stored in `/userPerms/{uid}` alongside regular lock permissions, but is granted via the "タブ表示" section in `renderAdminUsers()` rather than the lock-permission buttons. `tab_staff` used to work the same way and was removed when the スタッフ tab became admin-only; stale `tab_staff` values in existing `/userPerms` are simply never read.

#### pane-master Section Gating

Each section div in `#pane-master .sp` carries a `data-perm` attribute (permission) and optionally a `data-mode` attribute (主観モード). `swTab('master')` evaluates both after rendering, then folds the groups:

```js
document.querySelectorAll('#pane-master .sp div[data-perm]').forEach(function(sec){
  var perm = sec.getAttribute('data-perm');
  var mode = sec.getAttribute('data-mode');
  var permOk = (perm === 'admin' ? isAdmin : can(perm));
  var modeOk = (!mode || mode === _viewMode);
  sec.style.display = (permOk && modeOk) ? '' : 'none';
});
applyMstGroups();   /* 各セクションの display が確定した「後」に呼ぶ */
```

- `data-perm="dm"` — 共通チェックリスト section (CE and HD each have their own)
- `data-perm="wm"` — 曜日別チェックリスト section (CE and HD each have their own) ＋ 設置部署マスタ
- `data-perm="mst"` — OPE/カテ/使用物品/担当枠/スケジュールプリセット/PSG通知/タブレット台帳/HD特殊治療/OC対応フローチャート sections
- `data-perm="admin"` — メール通知/月次自動割り当て・職員とアカウント・ロック・自動削除 sections (admin-only regardless of locks)
- `data-perm="adminlike"` — 管理者とデベロッパ（PHS番号・勤務表インポート）。判定は `mstPermOk(perm)` が唯一の口（swTab・mstEntryAllowed・主観切替の3か所がこれを使う）。別の画面からマスタの項目へ飛ぶときは `mstJump(要素id)`
- `data-mode="ce"` / `data-mode="hd"` — show only in that 主観モード. **Omitting `data-mode` means "both modes"** — 設置部署、勤務希望、祝日、管理者向けEmailJS接続設定など。

**設置部署マスタ must stay its own top-level section.** It was originally nested inside the CE 📅 曜日別業務 block, but `D.wdDepts` is shared by both CE and HD 曜日別業務 (the 🏥 部署 modal on either side reads the same list). Leaving it nested meant hiding the CE block in HD mode also took away the only place to add or reorder departments.

#### マスタタブのグループと個別編集

6つの大カテゴリ（業務・チェックリスト／業務内容マスタ／担当・スケジュール／教育／備品・台帳／通知・連絡）は維持する。カテゴリを開くと項目名・短い説明・保存済み状態の一覧を表示し、「開く」でマスタ領域内の個別編集へ進む。「一覧へ戻る」で元のカテゴリ・スクロール位置を復元する。教育項目は6分類ごとに開き、術式・特殊治療は業務マスタと同じデータであることを表示する。

- `initMstNavigation()` が既存の編集DOMをその場に保持したまま一覧を作る。通常セクションは `.mgrp-body` 直下のまま。教育の各分類だけ既存の `#edu-items-section` 内を個別項目として扱う。入力欄IDや既存保存ハンドラを変更しない。
- `mstEntryAllowed()` でタブ権限・各項目の `can()`／管理者・CE/HD・教育権限を確認する。`applyMstGroups()` の件数は「表示可能な項目数」で、詳細表示による非表示とは独立させる。現在の編集対象がモード・権限変更で非表示対象になったら一覧へ戻す。
- `mstOpen()` / `mstBack()` はDOMの表示とフォーカスだけを切り替え、保存・再生成しない。EmailJS・FCM・特殊治療メール・OC本文の手動保存欄は入力イベントで未保存フラグを持ち、同期による再描画で上書きしない。保存時に解除し、利用者変更時にも解除する。下書きはDやlocalStorageに追加しない。
- 大カテゴリの開閉状態は端末ローカル `ce2_mstgrp`（既定は閉じる）。詳細選択・一覧スクロール位置はメモリ内のみ。
- 管理者のEmailJS設定はCE/HD双方に表示。HDの「特殊治療メール・送信先」は一覧に有効／無効と保存済み人数を表示。プレビューのみ、ひらがなの架空ユーザー3名で選択画面を表示し、設定はlocalStorageにだけ保存する。実ユーザー取得・外部メール送信はしない。

### Firebase Listener Lifecycle

`/data` and `/board` listeners are set inside a single `if (!dataListenerOn)` block in `fbInit()`. **`/tasks` is not subscribed at login** — `ensureTasksListener()` starts it the first time the タスク tab (or the admin storage screen) is opened, guarded by `_tasksListenerOn`. Subscribing at login made every app open download all tasks (2.6MB of embedded images on 2026-10-18 — 60% of each open). Nothing outside the task tab may rely on `_tasksData` being populated. Until the first snapshot arrives (`_tasksLoaded`), `renderTasks()` shows 「読み込み中…」 instead of 「タスクはありません」. On logout, **all three** must be detached (and `_tasksListenerOn = false`):
```js
fbDB.ref('/data').off(); fbDB.ref('/board').off(); fbDB.ref('/tasks').off();
dataListenerOn = false;
```
On logout also reset: `_saveWriting`, `_savePending`, `_saveQueued`, `_fbEverConn`, `_fbConnected`, `_fbDataLoaded`, `_fbLastPageCount` — and remove the sync overlay / offline strip (`hideSyncOverlay(false); updateOfflineBanner();`) so they never carry over to the next user.

### Firebase Database Structure

```
/data/                      — full D object (saveD())
/board/                     — 掲示板 posts (independent of /data)
/tasks/                     — タスク管理 (independent of /data; see Task Management section)
/feedback/{id}              — 改善要望 {kind, area, level, text, img?, anon, uid?, name?, ts, ver, dev, status, stTs?, comments?, adminSeen?}（受信箱は管理者・開発、本人は自分の分。削除は管理者）
/feedbackSeen/{uid}/{id}    — 開発の個人別既読時刻（管理者の画面は従来の adminSeen）
/userPrefs/{uid}           — 自分のトップページの設定 {home?:[機能id…], start?:'home'|'today', style?:'circle'|'tint', ts}（/data の外。本人だけが読み書き＝ルールで強制。/users は login のたびに set() で上書きされるので使えない）
/dutyReq/{uid}/{id}         — 担当の希望 {name, kind:'day'|'range'|'open', ds?, from?, to?, slots?[], strength, note?, ts, status?:'consider'|'plan'|'skip', reply?, replyTs?}（/data の外。本人は自分の uid 配下、管理者は全体を読む。status/reply は管理者だけが変えられる＝ルールで強制）
/usage/{YYYY-MM}/{機能id}    — 職員が画面を開いた回数（数字だけ。名前・uidなし、管理者とデベロッパは数えない）。usageHit(id) が swTab・swSubTab（assign_…）・swSumTab（sum_…）・openPage（page）・掲示板・タイムライン・タブレットから +1 の transaction で書く（ルールも前の値＋1だけ許す。transaction は今の値を読むので、1件の数 `/usage/{ym}/{id}` だけは承認済みの職員も読める——読めないと毎回失敗する。2026-12-06 まで1件も記録されていなかった。失敗はエラー記録に1画面1回）。ルール上は管理者とデベロッパが月の一覧を読めるが、**表示はデベロッパの開発パネルだけ**（アナリティクスの一番下の「月の合計」、表は `usageTableHTML`、名前は `USAGE_LABELS`。2026-12-06 本人：ログ画面から移した）。同じ画面を10秒以内に開き直した分は数えない
/usageD/{YYYY-MM-DD}/{種類}/{id} — アナリティクスの日ごとの内訳（2026-12-12 本人）。種類：s＝画面を開いた回数／u＝その画面の人数／m＝うちスマホ（幅768px以下）／hd＝うちHD主観／h＝時刻ごと（id 00〜23）／a＝画面の中の操作（`usageAct(id)`、名前は `USAGE_ACT_LABELS`、t_{機能}＝トップのタイル・f_{機能}＝すべての機能から）／au＝その操作の人数／t＝dau（その日の利用人数）・look_*（見た目ごとの端末）。書くのは `usageSendD`（usageHit・usageAct から）が `ServerValue.increment(1)` の複数パス update で1回（ルールは「前の値＋1」だけ・作成は承認済みの職員・日ごと消すのは管理者とデベロッパ・読むのは管理者とデベロッパ）。**人数は端末で数える**：その日（月）に初めてのときだけ +1、印は `ce2_uu_{uid}`（同じ人が2台なら2人＝目安）。名前・uid は残さない。管理者とデベロッパは数えない。`USAGE_D_KEEP_DAYS`（180日）より古い日はログイン時に `cleanOldUsageD` が消す。見るのは開発パネルの「アナリティクスを開く」（`openAnalytics` → `renderAnalytics`。7／30／90日、利用人数・開いた回数の棒、曜日×時間帯、画面ごと・操作ごとの表。プレビューは `anaDemoData` の見本）
/usageM/{YYYY-MM}/{u|au|t}/{id} — その月に使った人数（t/mau＝その月の利用人数）。書き方・読める人は /usageD と同じ。**本番で数えるには `database.rules.json` の `usageD`・`usageM` の反映が必要**
/usageP/{YYYY-MM-DD}/{uid}/{s_画面id|a_操作id} — 人ごと・日ごとの使った回数（2026-12-22 本人：誰が何を使ったかを改善に活かす）。読めるのはデベロッパだけ（管理者も不可）、書くのは本人だけで+1のみ。管理者・デベロッパの分も残す（`usageMine`。合計の /usage・/usageD は今までどおり除く）。名前は保存せず見るときに uid から引く。180日より古い日はデベロッパのログイン時に `cleanOldUsageD` が消す
/usageS/{uid}/{端末id} — その端末でいま使っている設定（見た目・背景・ライト/ダーク・文字・CE/HD・トップの並び等、`usageSetNow`／`usageSetSend`）。読み書きの範囲は /usageP と同じ考え方。表示は開発パネル→アナリティクスの「誰が何を」「設定の内訳」（`anaWhoHTML`／`anaSetHTML`）。設定の項目を足すときは `usageSetNow`・`ANA_SETS`・`database.rules.json` の `usageS`（`$other` で知らない欄を拒否）の3か所
/errLogs/{id}               — 画面で起きたエラー {ts, ver, msg, src, line, col, stack?, where, mode, dev}（名前・uidなし。作成は承認済みの職員、読む・消すは管理者とデベロッパ。30日で消す）
/devs/{uid}                 — デベロッパの印（true。付け外しは管理者だけ）
/feedbackMemo/{id}          — 改善要望の管理者メモ（開発は閲覧のみ、管理者が編集）
/robotImg/{id}              — ロボット配置図 {data, ts, by, size}（/data の外。D.roboLayouts[i].img が登録時刻）
/kb/vec/{記録キー}           — ナレッジの意味の数値 {h, s, v, ts}（承認済みの職員が作る。kb.js）
/kb/img/{投稿id}             — 掲示板の写真の書き起こし {t, ts, uid}（書いた本人と管理者・デベロッパ）
/media/{id}                 — 添付画像1枚 {d: dataURL, by: uid, ts}。記録側は url/data に 'media:{id}' を持つ（Media Uploads 節）。/media 全体は誰も読めず1枚ずつ読む
/honin/{YYYY-MM}            — 本院の勤務 {ts, by, secs:[{t:部署名, rows:[{n:氏名, a:上段(タブ区切り), b:下段(タブ区切り)}]}]}（/data の外。読むのは承認済みの職員、書くのは管理者とデベロッパ）
/shiftReqTpl                — 勤務希望のExcel出力テンプレ {data, ts, by, size}（/data の外。D.shiftReqCfg.tpl に名前・日時。書き込みは管理者のみ）
/logs/                      — activity log (append-only via push())
/admins/{uid}               — true for admin users
/users/{uid}                — { email, displayName, lastLogin }
/userPerms/{uid}            — { lockId: true, tab_master: true, tab_staff: true, ... }
/backups/YYYY-MM-DD_HH      — hourly Firebase snapshots (7-day retention)
/backup_meta/YYYY-MM-DD_HH  — snapshot metadata { ts, label, pages, stf }
/recent_backup              — latest snapshot written by an admin's save (always 1 entry)
/recent_backup_staff/{uid}  — the same, written by each approved staff member's own saves (staff cannot overwrite each other's or the shared one)
```

**症例の変更のログ（`opsRowLog(ds, kindOrKey, before, after)`、2026-11-16）**：術式・入室時間・担当者・終了の違いだけを1行にまとめる。1文字ごとには呼ばず、ポップアップの決定（`opsApplyLiveRow`）・担当者の追加削除・終了ボタンのときだけ。同じ日に OC の対応済み・時刻・年休、CE の休み、申し送りの済、その日だけのイベント、血液浄化の件数（タイルから離れたとき）・特殊治療、兼務もログに残すようにした。

**操作ログのCE/HD主観**: `writeLog()` writes the current `_viewMode` into each entry as `view` (`'ce'|'hd'`) — the ~80 existing call sites need no changes, it's picked up automatically. Logs written before this field existed have no `view`; reading always goes through `logViewOf(l)` (defaults to `'ce'`, mirrors the board's `boardKindOf`). Admin actions (master-data edits, user permissions, backups, etc.) are classified by whatever subjective mode was open at the time, so the ログ screen's default tab is **「すべて」**, not `'ce'`/`_viewMode`-linked — otherwise an admin watching only one tab would miss the other's admin actions. Display filters by subjective mode first, then caps at `LOG_SHOW_MAX` (100); fetch size is fixed at `LOG_FETCH_MAX` (3000 — ~60 days' worth at the observed ~35 logs/day). There used to be a「⬇️ さらに読み込む」button that grew the fetch size, but since the display cap never moved, pressing it never showed more rows — removed as confusing.

**ログの自動削除**: `cleanOldLogs()` deletes logs older than `logKeepDays()` (default 60 — return value of `D.autoDelCfg.logKeepDays`, falling back to `LOG_KEEP_DAYS_DEF`; `0` disables it) in one login-time pass, capped at once per day via `D.autoDelCfg.logLastClean`. **This runs independently of `D.autoDelCfg.enabled`** (the 連絡表/画像 auto-delete toggle) — logs cost everyone's bandwidth if left to grow, whereas skipping them doesn't stall any workflow, so it must not be nested inside `checkAutoDelTiming()`'s `!enabled` early-return. **`D.autoDelCfg`'s default-value literal (`{enabled:false,period:365,interval:30,lastClean:0}`) is duplicated at several call sites — do not add `logKeepDays`/`logLastClean` to any of them.** `logKeepDays()` fills in the default at read time instead (same pattern as `ensureStaffZone`/`hdCountSpArr`), so a missed call site can never leak a stale value. Deletion is a keyed bulk `update({key:null,...})` in batches of 500 (`logSplitBatches(keys)`) rather than removing one key at a time — the first run had ~1,300 rows to clear and per-key removal would be far too slow.

**ストレージ画面が見せる数字**: `renderStorageUsage()` は長らく `/data` の内訳しか出しておらず、実測ではFirebaseコンソールの45MBに対して1.2MBしか表示していなかった。**乖離の正体はほぼ全部が `/backups`**（1個が `D` 全体のコピーで約0.6MB、実測75個で約45MB）。いまは `/data` に加えて `/board`・`/tasks`・`/taskMemos`（同期。クライアントのキャッシュから `calcBytes`）と、`/logs`・`/backups`（非同期で後埋め）を出し、`_updateStorageGrandTotal()` が総量を出してコンソールと突き合わせられるようにしてある。**`/backups` は丸ごと読むと数十MBを転送してダウンロード枠を食うので、「`/backup_meta` の個数 × 実体1個のサイズ」で概算する** — 全件取得に変えないこと。

### Backup System (3 layers)

| Layer | Where | Retention | Trigger |
|---|---|---|---|
| ☁️ Firebase hourly snapshot | `/backups/YYYY-MM-DD_HH` | every hour for 48h, then 1/day for 30 days | `saveFirebaseSnapshot(label, periodic)` — daily auto + 1h interval, by any approved user |
| ⚡ Recent backup | `/recent_backup` | Latest 1 | Successful `saveD()` write, at most every 10 min (`RECENT_BK_MS`) |
| 🔄 PC local auto-backup | `localStorage ce2_autobk` | Latest 2 (images stripped) | Firebase first-load, 30-min interval, before destructive ops |

**1時間ごとのスナップショットには画像を入れない（`bkStripMedia(copy)` / `bkRestoreMedia(data, cur)`）。** 画像は Storage が使えないため base64 で `D` の中にあり（実測でDB全体の3割超）、`D` を丸ごとコピーすると画像1枚が最大168回（7日×24時間）複製されていた。`saveFirebaseSnapshot()` はコピー直後に `bkStripMedia` を通し、申し送り（`memos`/`hdMemos` の本文と返信）とマニュアルの埋め込み画像（`_isEmbeddedMedia`）の `url`/`data` を外して `{bkStripped:true, len}` に置き換える。復元（`restoreFirebaseSnapshot` と、`doPartialRestore` で `manual` を選んだとき）は `D` に代入する**前に** `bkRestoreMedia(data, D)` を呼び、いまの `D` にある同じ画像（申し送りは `memoKeyOf`＋返信の `rid`、マニュアルは業務名で場所を特定し、`name`＋`len` で照合）を付け直す。見つからない画像は中身が無く表示が壊れるので配列から除き、その枚数をトーストで知らせる。**`/recent_backup`（最新1個）・端末内の自動バックアップ・JSONファイル書き出しは画像を残す**——データが全部消えたときの最後の砦で、1個分なので容量への影響は小さい。`bkStripped` を持たない古いスナップショットは今までどおりそのまま戻る。

**スナップショットは `/backup_meta` → `/backups` の順で書く。** 逆にすると、本体だけができてメタの書き込みに失敗したとき **掃除の手が届かない実体が残る** — `cleanOldSnapshots()` は `/backup_meta` のキーを走査して `/backups` を消すので、メタの無い実体は保持日数を過ぎても永久に残り0.6MBを占め続ける（実際に1個できていた）。メタだけが残る形なら容量はごくわずかで次の掃除で消え、本体の書き込みに失敗したときはメタ側を取り消すので復元一覧に中身の無い項目も出ない。**この順序を入れ替えないこと。**

`cleanOldSnapshots()` は `fbInit` のログイン処理と `saveFirebaseSnapshot()` の成功時の**両方**から呼ぶ（関数側に1日1回のガードがあるので二重には走らない）。以前はスナップショット成功時だけで、スナップが取れない日は掃除も止まり、数日空けると保持日数を超えて溜まった。削除はマルチパス更新で一度に行い、**失敗を握りつぶさず `_lastCleanupDate` を戻して次の機会に再試行させる** — 以前は `remove()` ごとの `.catch(function(){})` で捨てており、消えていないことに誰も気づけなかった。

**項目を選んで復元（`openPartialRestore(dateStr)` / `doPartialRestore(dateStr, data, sel)`）**：スナップショット一覧の「項目を選ぶ」から、マスタなど選んだ項目だけを戻す（管理者のみ）。「復元」は D 全体を戻すので、マスタ1つが消えただけでも今日の連絡表まで巻き戻ってしまうため。**`pages`（連絡表）は対象にしない**——日々の記録を戻すなら全体復元を使う。対象と表示名は `PARTIAL_RESTORE_LABELS`、各項目に「バックアップ N件／現在 N件」を出して、どの時点を戻すか判断できるようにしている。

**古いアプリの保存を止める（`checkStaleApp(d)` / `_staleApp` / `APP_SEQ`）**：2026-09-12、再読み込みせずに開きっぱなしだった古い画面（`supMaster` を知らないバージョン）が保存し、`/data` 全体の上書きで使用物品マスタが消えた。`_doFbWrite` が `/data._appSeq` に `APP_SEQ`（`APP_VERSION` 末尾の `-N`）を書き、`/data` リスナーが受信のたびに `checkStaleApp(d)` で照合する。自分より新しい番号なら `_staleApp=true` にして `saveD`/`saveDPage`/`_doFbWrite` が Firebase へ書かなくなり、`#sync-ov` に再読み込みを促す覆いを出す（再読み込みまで戻さない）。加えて、リスナーは**このバージョンが知らない項目（`_` で始まらないもの）も D に写して持ち回る**——1つ前のアプリが保存しても新しい項目が消えないように。**この照合より前のバージョンのアプリには効かない**ので、項目を足すリリースの後は開いたままの端末を再読み込みしてもらうこと。

`autoSaveSnapshot(label)` adds to the local ring buffer. It is called **after Firebase first load** (not at `init()` time) to ensure fresh data is saved.

**Auto-delete settings** (`D.autoDelCfg`, used by `checkAndDeleteOldData()`/`checkAutoDelTiming()`) live in the synced `D` object, not per-PC `localStorage` — previously they were `localStorage` keys (`autoDelEnabled`/`autoDelPeriod`/`autoDelInterval`/`lastAutoClean`), which meant the auto-delete schedule could disagree between devices. `_migVer` 4 migrates any existing per-PC values into `D.autoDelCfg` once.

### Firebase Security Rules

`database.rules.prepare.json` is a one-time preparation rule; `database.rules.json` is the final RTDB rule, and `storage.rules` covers new UID-scoped uploads. **None is auto-deployed.** Apply them in the order in `FIREBASE_RULES.md`, and do not add Storage/Hosting to `firebase.json` without production verification. The prepared rule keeps existing data access working while the administrator approves staff under `/access/{uid}`. The final rule requires `/access/{uid}: true` for non-admin users; `/admins/{uid}: true` remains the administrator authority. `/security/enforced: true` makes the app log out unapproved users after final rule cutover; the server rule itself denies access even without this UI flag. App rule text in `LATEST_DB_RULES` and `LATEST_STORAGE_RULES` must match the files; `node .github/scripts/validate.mjs` checks both.

`/data` root `set()` is admin-only. Regular-user `saveD()` uses `regularDataUpdate()` and top-level rules; `saveDPage()` and `saveDPaths()` still use their scoped writes. The shared `/data/pages` subtree remains collaboratively writable by approved users. Review both the `regularDataUpdate()` key mapping and DB rules before changing a D field's editor permission. Firebase snapshots and their metadata are **read/overwrite/delete admin-only, but any approved user may create a new one** (`$date` write = admin, or access && `!data.exists()`), so hourly backups keep running on days no admin opens the app — limiting creation to admins was the 9/28 design and would have stopped backups for days. `cleanOldSnapshots()` (thinning) and restore stay admin-only. Because staff can create snapshots, each `/backup_meta` entry records `uid`/`by`/`admin` and a server-side `ts` (`ServerValue.TIMESTAMP`; the rule requires `ts === now`, the key format `YYYY-MM-DD_HH`, and that `uid`/`admin` are not forged), a body may only be created by the user who created its meta, and the restore list shows the author — `snapStaffAuthoredOk()` asks for an extra confirmation before restoring a staff-authored snapshot, since it carries admin-only keys too. The shared `/recent_backup` is admin-written; staff saves go to `/recent_backup_staff/{uid}` (both read by admins only).

**When rules are tightened, raise `/data/_appSeq` to the newest `APP_SEQ` by hand** (`firebase database:set /data/_appSeq --data N`). It is normally written by every `saveD()`, but if nobody on the new version has done a full save yet, tabs still open on an older version never see the stale-app overlay — and versions without `regularDataUpdate` would send keys the new rules reject. On 2026-10-19 it was still 127 the morning after the cutover and was raised to 131 by hand.

**Always syntax-check the rules before publishing:** `firebase deploy --only database --dry-run --project torabunce-ce814` validates `database.rules.json` on the server without applying it (`--dry-run` skips the deploy/release steps — verified in firebase-tools' `deploy/index.js`). The 9/28 final rules had 32 syntax errors (`!root.child(...).val()` — `!` only accepts booleans; lock checks must be `val() !== true`) and could never have been published; `validate.mjs` cannot catch this because it needs the server. The admin dashboard verifies the latest backup body exists and warns after 24 hours. `setUserAccess()` only changes RTDB access; an administrator must also disable the Authentication account in Firebase Console for complete offboarding, because Storage rules cannot read RTDB `/access`.

Browser-held FCM server-key sending has been disabled (`pushEvent()` queues metadata for the separate scheduled push-worker only when configured; the Web Push settings section in マスタ was removed on 2026-11-30), and the admin's first data sync removes an old `D.fcmCfg.serverKey` from `/data`. In-app notifications continue. **Only personal devices may register** (2026-12-24 本人の決定): the app cannot detect a shared PC, so `pushSave()` rejects a registration unless the person ticks 「自分だけが使う端末です」 (`PUSH_SHARED_MSG`); do not reintroduce a shared-device mode. The how-to card (`GD_PUSH`, added by `gdPushAdd()`) stays hidden from staff until `PUSH_PUBLIC_KEY` is set — previews and the pilot user see it. **`sw.js` handles `push` itself and must call `showNotification` for every push it receives** (app open, expired, or device mismatch included — the last two just omit the count): Safari revokes the permission when a push is not shown, and the Firebase SDK's `onBackgroundMessage` skips it while the app is visible, so do not go back to it. The payload carries only kind codes and counts (`digest` in `push-worker/index.mjs` → `kinds:'board:2,taskc:1'`), plus date and treatment name for 特殊治療 (`tx`, built by `pushTreatment()`; the rules check each name against `D.hdTreatments` and the recipient against `hdTreatNotify.recipientUids`, so no free text can reach a lock screen); `sw.js` turns them into text with its own `PUSH_LABEL` table, so **a new notification kind needs a `PUSH_LABEL` entry too** (push-test checks every kind in `PUSH_GROUPS`). Never put message text, titles or names in the payload: it shows on lock screens and passes through Google. **`pushWrite(body, ds)` sends `/data` on its own and only then, in `pushAfter()`, the notification copies (`pushCalendar`/`pushOff`) and events** — never merge them back into one multi-path `update()`: one denied notification path would reject the ward's save with it (checked by `push-save-test.mjs`). A failed `pushSync()` keeps its marks in `_pushTodo` and is rebuilt from the current `D` on the next save; an admin device also rebuilds everything once a day. The all-staff worker (`push-worker/all-entry.mjs`, not deployed yet) signs in as a notification-only account; everything it may touch is granted by the `pushControl` condition in `database.rules.json`, so **a new path read in `tick()` needs a rule there too** (`push-all-rules-test.mjs`, emulator only). `pushControl/enabled=false` stops it. New Storage uploads are placed under `uploads/{uid}/shared` or `uploads/{uid}/private` by `uploadToStorage()` and record the returned `storedPath`; historical paths are read-only. Production Storage is not verified, so test actual attachments before applying those rules. Signed-out Firebase sessions call `clearSensitiveLocalCache()` to remove the local working copy (`ce2`) — **the local auto-backups (`ce2_autobk`) are deliberately kept** (2026-10-18 decision: they are the last copy outside Firebase); do not reintroduce signed-out cached data without a separate security decision.

### UI Layout

```
.tb       — top bar (fixed)
.ab       — app body (flex row)
  .sb     — sidebar (left, collapsible)
    .stabs — tab strip（🏠 トップ / 🗂 すべての機能 / ⚙ 設定 ＋ 管理者用タブだけ見える。他は .stab-off で隠す）
    pane-home / pane-allfeat / pane-mypref — トップページ・すべての機能・設定（全ユーザー。「トップページ」節）
    pane-dreq / pane-chglog — 「勤務・担当」の担当の希望／「ヘルプ」の変更履歴（左のメニューにタブは無い。「トップページ」節のまとめ）
    pane-cal    — calendar with month navigation
    pane-assign — 📊 担当表, with subtabs (swSubTab / `_curSubTab`):
                  at (担当表) / my (マイ担当) / fair (CE公平性) / hdfair (HD公平性)
                  タブ自体は両主観で出す。at と fair がCE主観、hdfair がHD主観（下記）
    pane-sum    — 📈 集計, with subtabs (swSumTab / `_curSumTab`):
                  ops (CE集計) / oc (OC集計) / hd (HD集計)
                  全ユーザー・両主観。パーミッションでも主観でも出し分けない
    pane-task   — 📋 タスク管理 (all users; was a subtab of pane-assign until it was promoted to a top-level tab — it was too easy to miss in there)
    pane-guide  — user guide
    pane-makers — 🏭 メーカー担当者連絡先 (all users; see メーカー担当者連絡先 section below)
    pane-master / pane-logs — admin-only（旧 pane-staff・pane-lock はマスタの組「職員・勤務表」「ロック・自動削除」へ。旧 pane-changelog はヘルプの変更履歴へまとめた）
    pane-spec / pane-manual / pane-adminm / pane-dev / pane-regs / pane-changelog — docs sub-tabs
  .main   — day detail view (right, scrollable)
  .es     — empty-state placeholder (shown when no page is selected)
```

`pane-board`（掲示板）は元々サイドバーのタブだったが、活用されないためモーダル（`#board-panel-ov`、`openBoardPanel()`）に変換済み。中の要素 id（`#pane-board`）は元のままなので `renderBoard()` は無改造で動く。いまはトップのタイルから開く。旧 `pane-sched`（タイムライン）は 2026-11-30 に撤去し、連絡表の「次の予定」に置き換えた（下の「次の予定」節）。

Mobile (`max-width: 768px`): sidebar becomes a fixed full-screen overlay. **The top-left ☰ (`.hbg` → `togSB` → `toggleNavMenu`) no longer opens the sidebar** (2026-11-25, 本人: 押すとカレンダーが出るのは変): it shows a small menu over the current screen listing 「連絡表（開いている日）」 plus every visible `.stabs` tab (copied from the DOM, so `updateTabVisibility` still decides what shows). The old sidebar toggle is kept as `togSBLegacy` and is not called. `#pane-assign` is a `position:fixed` full-screen overlay on mobile.

**前後の日への移動（`pageNav(dir)` / `pageNavTitleHTML(title)` / `initPageSwipe()`）**：連絡表の見出し（CE・HDとも）の左右に ‹ › を置く。連絡表が無い日は、`can('pg')` なら「1日分を追加」（`openNM`、カレンダーの空き日と同じ入口）を開き、無ければその方向で31日以内の一番近い連絡表へ飛ぶ。スワイプは `#main` に1回だけ登録し、横80px以上・縦の2倍以上・600ms以内・1本指だけを数える。入力欄・ボタン・配置盤（`#placement-wrap`）・HD担当表・担当カード（`.dg`）・プール・横スクロールできる箱・画面端24px・ピンチ拡大中・文字選択中は無視する（`pnavSwipeBlocked`）。**中でドラッグや横スワイプを使う部品を `#main` に足したら、`pnavSwipeBlocked` にも足すこと。** ページの途中用に、`#main` の左右の端へ薄い丸ボタン（`#pnav-float`、`updatePnavFloat(ds)`）を置く。出し入れは `updateCloseBar` の先頭から呼ぶ（日ページの表示・非表示・タブ切替がすべてそこを通るため）。普段は `opacity:.2`、マウスを乗せる・押すと濃くなる。スマホ（768px以下）は本文の左右の余白に収まる細いつまみ（幅16px）にする——丸ボタンだと本文の端に重なり、押したつもりが日付の移動になった。サイドバーの開閉（`togSB`）でも置き直す。「入力中」の判定は `isTextEntry(el)`（文字を打つ欄だけ）——Android の Chrome は押したチェックボックスにフォーカスを残すので、INPUT 全部を入力中とみなすとスワイプ・丸ボタン・消し込みバーが止まったままになる。スマホで入力中（キーボード表示中）は `body.pnav-kb` で隠す。z-index は150（スマホのサイドバー200・消し込みバー250より下）。

**災害モード段2：オフラインで開いて見る（`offlineSaveCopy` / `offlineUnlock` / `enterOfflineMode`）**：ネットが全部止まると Firebase にログインできずデータも受け取れないので、ログイン中の端末は10分ごと（初回受信の4秒後・画面を離れたときも）に `D` の控えを暗号化して IndexedDB `cenote-offline` に残す。ログイン画面の「📴 オフラインで開く（災害時）」（この端末に控えがあるときだけ `refreshOfflineOpenBtn` が出す）→ 部署共通のPIN → 名前を選ぶ、で控えを開く（記録は下の段3）。鍵の作り：データ用の鍵 `D.disasterCfg.k`（ランダム。`/data` を読める職員なら見える＝D と同じ扱い。**控えには入れない**）で控えを AES-GCM 暗号化し、控えには K を PIN 由来の鍵（PBKDF2 20万回）で包んだ `wk` だけを入れる。PINは管理者がセキュリティ管理の「🔑 災害モードのPIN」で決め（`setDisasterPin`、職員には口頭で伝える。アプリには表示しない）、変えても K は変えず包み直すだけ。`_offlineMode` の間は `writeLog` は何もせず、`saveD`/`saveDPage`/`saveDPaths` は Firebase にも localStorage にも書かず操作ログ（段3）にだけ残す（**控えの中身を端末に平文で書かない**）、自動ログアウトは記録を書き終えてから再読み込み、下に赤い帯（`#offline-mode-bar`、「終わる」＝再読み込み）を出す。控えはログアウトでも消さない（`clearSensitiveLocalCache` の対象外、2026-10-21 本人判断）。PINは4〜6桁なので端末を持ち出して総当たりされれば破られうる。`sw.js`（`cenote-v6`）は起動に必要な外部の部品（Firebase・Excel・EmailJS・フォント）を入れたときに保存し、以後は保存した物を先に使う（版番号つきURLなので中身は変わらない）。オフラインの画面読み込みは検索部分を無視して `index.html` を返す。

**災害モード段3・4：記録と復旧後の取り込み（`ofDiffPages` / `ofApply` / `offlineRecordNow` / `offlineApplyPending`）**：
- **記録できる操作は `OFFLINE_REC_LOCKS`（`cl`・`memo`・`duty`・`ops`・`tablet`）**＝チェックリスト・申し送り・担当表と休・オペカテ症例・OC（`duty` ロック）・タブレット貸出（2026-10-21 合意）。災害モード中の `can()` はこのロックIDだけ true を返し、ほかは見るだけ。連絡表を1日分作る（`openNM`/`doAddPage`）だけは許し、削除・一括生成は不可。掲示板・タスク・通知は関数の入口で止める（Firebase につながっていないので、送ったように見えて消える）。画像は `/media` に置けないので本文に埋め込む（`mediaStore`）。
- **機能ごとに記録の処理を書かない。** 保存（`saveD`等）が呼ばれたら `offlineRecordSoon()`（300ms 間引き）→ `offlineRecordNow()` が、直前の状態 `_offlineBase`（`D.pages` の写し）と今を `ofDiffPages` で比べ、日ページの決まった欄（`OF_REC_FIELDS`）の違いだけを操作 `{id, kind:'set'|'add'|'remove', path, before, after, by, ts, dev}` にする。経路の1段は文字か `{k}`（配列の中の1件を中身で特定：`id`／`_rid`／`ts+uid`。位置で特定すると他の人の追加・削除で別の件を指す）。チェック欄（`OF_POSITIONAL`）は項目の位置ごと、人員配置は1人分を1つの値（`_ofAtom`）。比べるときは `_ofCanon`（無い・空文字・false・空の入れ物は同じ、キーの順は並べ替え）——**Firebase は空を保存せずキーを名前順で返すので、これを外すと形の違いだけで食い違いが出る。**
- 操作ログはデータ用の鍵 K（`offlineUnlock` がメモリにだけ持つ）で暗号化して IndexedDB `cenote-offline` の `ops` に残す。災害モードを開き直したら控えに `ofApply(…, force)` で当てはめ直してから開く（`enterOfflineMode`）。ログインしたままネットが止まった端末は、「同期中…」の時間切れ画面に「📴 オフラインで開く」を出す。災害モードに入ると `fbDB.goOffline()` で Firebase とのやり取りを止める（あとから受信が届くと、比べ直しに他人の変更が混ざるため）。
- **復旧**：普通にログインして初回受信の4秒後、`offlineApplyPending()` が操作ログを今の `D` に1件ずつ当てはめる。前の値のままなら反映、同じなら何もしない（二度取り込んでも増えない）、別の値に変わっていれば**食い違い**として `D.pages[日].disasterConflicts[操作id]` に残す（ページは承認済みの職員なら書けるのでルール変更なし）。当てはめる前に `autoSaveSnapshot`、`saveD` が成功してから端末の `ops` を `opsDone` に移す（失敗したら残して次のログインで再試行）。その後で控えを作り直す（順序を逆にしない）。管理者はログイン時にトーストで知らされ、セキュリティ管理の災害ボックスで1件ずつ「今のまま」／「災害時の記録にする」（`disasterConflictResolve`）。
- **練習（`startDisasterDrill`）**：使い方タブ・セキュリティ管理の「🧪」から。`sessionStorage` の `ce2_drill` を立てて再読み込みし、`fbInit` を呼ばずに PIN→名前の流れだけを通す。`_offlineTrial` の間は操作ログを端末に残さない（紫の帯）。
- エンジンの単体試験は `node .github/scripts/oplog-test.mjs`（index.html から該当部分を切り出して動かす。CI でも実行）。**`OF_REC_FIELDS` に欄を足す・比べ方を変えるときは試験も足すこと。**

**災害時だけの表示（`applyDisasterUi()` / `disasterUiOn()`）**：「📄 紙用」は平常時は出さない（`.paper-btn` は既定で隠し、`body.disaster-on` のときだけ出す）。出すのは ①通信が切れて `DISASTER_ASK_MS`（10秒）たっても戻らないとき `disasterAskDialog()` の確認で「使う」を選んだ端末（`_disasterLocal`、その画面を開いている間だけ。`updateOfflineBanner` → `disasterWatchOffline`）②管理者がセキュリティ管理の一番上の「🆘 災害対応中」をオンにしたとき（`D.disasterCfg.on`、`/data` 経由で全員に届く。書けるのは管理者だけ）。「使わない」を選んだらその通信断の間はもう聞かず、通信が戻ってまた切れたら聞き直す。段2以降の「オフラインで記録する災害モード」の入口もここにする。

**紙用の様式・災害用セット（`openPaperSheet(ds)` / `paperDocHTML(dsList, blank, hd)` / `paperDaySheetHTML(ds, hd)`）**：連絡表ヘッダーの「📄 紙用」。停電・回線断のときにアナログで記録するための紙で、**災害当日、まだ電源と院内ネットが生きているうちに「🆘 災害用セット」（開いている日から3日分＋日付なしの白紙）をまとめて刷る**のが前提（2026-10-21 合意。正本は Obsidian `60_アプリ開発/2026-10-21_CENOTE災害モード設計.md`）。1日分だけ・白紙だけも刷れる。各ページには災害モードで記録する操作と同じ欄（担当表と休／チェックリスト／申し送り／CEはオペ・カテ症例とOC／タブレット貸出）を並べ、行ごとに「入力済」の□（復旧後にアプリへ書き写した印）を付ける。主観で CE/HD を出し分け、済んだ項目は☑で刷る。白紙版（`ds=null`）は毎日の項目と担当枠・HDの役割だけを入れる。チェック項目は `_paperChecklistRows(ns, ds, dat)` が `CL_CE`/`CL_HD` の記述子で集める（CE/HDの双子を作らない）。データは書き換えない。画面の印刷（`window.print()`）とは別物。**選ぶといきなり印刷せず、`openPaperPreview(html, label)` の確認画面（枠＝iframe の中に紙の見た目をそのまま出す）を開き、そこで「🖨 印刷」（枠の中だけを刷る）か「別のタブで開く」（`_paperPrint`、枠の中だけを刷れない端末向け）を押す。** 紙は画面ではA4幅（794px）で灰色の地に並べ、狭い画面では `PAPER_FIT_JS` が幅に合わせて縮める（`@media print` で zoom を1に戻すので印刷には効かない）。

`openDefaultPage()` — called at Firebase first-load and in preview mode. **By default it opens the トップページ (`swTab('home')`)**; only when the person chose 「今日の連絡表」 in ⚙ 設定 (`homeStart()` = `'today'`) or is in 災害モード does it keep the old behaviour: open today's page if it exists, else show the `.es` placeholder.

**今日へ戻る（`pageNavToday()`、2026-11-16）**：見出しの ‹ › の横に、今日以外を開いているときだけ「本日へ」を出す（`pageNavTitleHTML`）。今日の連絡表が無ければ、作れる人には「1日分を追加」を開き、作れない人には知らせる。ボタンは `pageNavTodayBtnHTML(cls)` 1つで作り、PCは見出しの › の右（`.pnav-today`）、スマホ（768px以下）は › と押し間違えるのでヘッダーのタイムラインの横（`.pnav-today-m`）に出す（2026-11-19 本人）。連絡表ヘッダーの掲示板ボタンは外した（2026-11-29 本人。掲示板はトップのタイルから）ので、スマホでも タブレット・タイムライン・本日へ は文字付きで1行に収まる（375px で確認）。359px以下だけタイムラインを絵にする（`.pg-hd:has(.pnav-today-m)`）。上のバーの「1ヶ月生成」も外した（担当表タブ・カレンダーの空表示には残る）。

連絡表を1日だけ作る入り口は、カレンダーで連絡表の無い日を押したとき（`renderCal` の日セル）だけ。トップバーの「＋ 1日追加」ボタンは使われていなかったので削除した（`openNM` と `#modal-nm` はこの入り口のために残してある）。

`swSubTab(id)` switches between the subtabs inside `pane-assign` (`at` / `my` / `fair` / `hdfair` / `honin` / `perf`), `swSumTab(id)` between those inside `pane-sum` (`ops` / `oc` / `hd`). Each subtab has a matching `subpane-{id}` div, and the two panes keep separate state (`_curSubTab` / `_curSumTab`) because each has its own CSV and 印刷 button targeting a different thing.

CSVは担当表・スキルマップと集計3つで出せる。印刷ボタンとブラウザの印刷は `preparePrintSheet(id)` で選択中の領域だけを `#print-sheet` に複製し、`afterprint` で片付ける。サブタブ追加時は `PRINT_TITLES` と印刷CSSの `data-print-sub` にも追加する。横長の表は `printColumns` が左端の列を残して分割する。日別で印刷しない操作欄には `screen-only` を付ける。下書きとHD担当者の備考は通常・災害用ともに出さない。

**Adding a top-level sidebar tab** touches six places (plus, for a feature people should reach from the トップページ: one entry in `HOME_FEATS` and one `case` in `homeOpen`, and hide its `.stabs` button with `.stab-off`. A screen that belongs to a まとめ — 勤務・担当／ヘルプ, `HOME_SETS` — needs no `.stabs` button at all: add it to `HOME_SETS`, put `<div class="hm-tabs-host" data-set="…"></div>` at the very top of its pane, and add its id to `swTab`'s `tabs`/`contentPanes`), and the last one is the easy miss: the `.stabs` button (`tab-{id}`), the `pane-{id}` div, `swTab`'s `tabs` array, `swTab`'s `contentPanes` array (PC full-width), the per-tab render call in `swTab`, and **any Firebase listener that re-renders only while that pane is visible**. When `task` was promoted out of `pane-assign`, the three `/tasks` + `/taskMemos` listeners still queried `#subpane-task`; leaving them would have silently stopped real-time updates.

`init()` calls `updateTabVisibility()` once at startup (right after `fbInit()`). Without it the mode-dependent tabs are never evaluated on a cold load: `_viewMode` is restored from `localStorage` at the top of `init()`, but the Firebase path only re-evaluates on login and the preview path used to hand-set `display=''` on the admin tabs, so reloading while in HD mode left 担当表 showing and HD集計 hidden. Do not replace that call with per-tab `style.display` assignments again.

### トップページ・すべての機能・設定（`pane-home` / `pane-allfeat` / `pane-mypref`、`D.homeCfg`、`/userPrefs/{uid}`、2026-11-25）

アプリを開くと最初に出る画面。大きいタイル（線のアイコン・名前・一言・右上に赤い未読の数）を2列に並べ、押すとその機能を開く。左のメニューは「🏠 トップ／🗂 すべての機能／⚙ 設定」と管理者用のタブだけにした（他の機能のタブボタンは `.stab-off` で隠すだけで残す。Tab Visibility 節）。

- **機能の一覧は `HOME_FEATS` が唯一の正本**（`{id, g:グループ, i:アイコン名, c:色, n, d:一言の既定, tab?, p?}`、グループは `HOME_GROUPS`。`p` は入っているまとめのid）。トップのタイル・すべての機能・管理者の初期設定がすべてこれを読む。**機能を開く処理は `homeOpen(id)` の1か所**（`today` は `homeOpenToday()`＝`swTab('cal')`→今日の連絡表を `openPage`、無ければ作れる人に `openNM`／作れない人に知らせる。`duty`/`help` は まとめ（下記）＝`swTab(homeSetLast(id))`。`my`/`perf` は `swTab('assign')`→`swSubTab`。`board` はモーダル。`tablet` は開いている日（無ければ今日）の連絡表を開いてから `openTabletPanel(ds)`。`docs` は `toggleDocsMenu()`）。機能を足すときは `HOME_FEATS` と `homeOpen` の両方。
- **使えるかは `homeFeatOk(id)`**。管理者用（`tab` を持つもの）は `tab-{id}` の `style.display` をそのまま見る——**`updateTabVisibility` の判定を二重に持たない**ため。`my`/`perf` はサブタブのボタンが出ているか。
- **並びの優先順位**：個人 `_homePref.home` → 管理者の `D.homeCfg.tiles` → `HOME_DEF`（既定の7つ：連絡表・カレンダー・勤務・担当・タスク・掲示板・メーカー連絡先・ヘルプ。ヘルプは使い方への入口として 2026-12-10 本人の依頼で足した）。読み出しは `homeList()`（知らない・重複idを除く）、画面に出す・個人設定として保存するのは `homeVisible()`（使えるものだけ）。個人の設定を初めて変えるときは、いま見えている `homeVisible()` から始める。**トップには最低1つ残す**（Firebase は空の配列を保存しないので、空にすると「設定なし＝初期に戻る」と区別できないため）。
- **線のアイコンと見た目（絵文字はやめた、2026-11-25 本人「ダサい」）**：アイコンは Tabler Icons（MIT）3.19.0 の outline から使うものだけの中身を `HOME_ICONS`（名前→`<path …/>` の文字列）に埋め込み、`homeIcon(name, size)` が `<svg>` にして返す（外部の読み込みは増やさない。足すときは `curl -s https://unpkg.com/@tabler/icons@3.19.0/icons/outline/<名前>.svg` の中身を写す）。機能の色は `HOME_FEATS` の `c`（`ac/or/gr/pu/rd/gd/oc`＝アプリの意味色、`gy`＝グレー）で1つずつ固定し、CSS の `.hc-xx`（`--hc`）で当てる。並びで隣どうしが同じ色にならないように割り振ってあるので、機能を足すときも前後と違う色にする。見た目は個人の `style`：`'circle'`（既定。白いタイル＋機能の色の丸＋`--on-ac` の線）／`'tint'`（タイル全体を `color-mix(機能の色 12%, --sur)` で淡く塗る。ダークは濁らないよう17%。割合は `--hm-t1〜t3`）。`#home-body`・`#allfeat-body`・`#home-cfg-form` の `data-hs` で切り替え、アイコンの入れ物は `homeIc(f, kind)`（`t`＝タイル／`r`＝すべての機能の行／`s`＝マスタの行／`p`＝設定の見本）。色・影・枠は CSS 変数と `.hm-*`／`.af-*` に閉じている（タイルに影は付けない）。
  - **画面の部品（見出し・ボタン・チップ）のアイコンは `ico(name, size)`**（2026-11-26、連絡表のページから始め、同じ日にほかの画面もまとめて置き換えた。印は CE＝`heart-rate-monitor`、HD＝`dialyzer`、カテ＝`heart`、オペ＝`blade`、機器＝`stethoscope`）。**静的なHTML**（`<body>` の骨組み）では関数を呼べないので `<span class="hm-sic" data-ic="名前" data-s="大きさ"></span>` と書き、`homeFillIcons()` が読み込み時に1回だけ埋める。**`textContent`・`<option>`・`title`/`placeholder` 属性・トースト・`confirm`・ログには入れない**（SVG の文字がそのまま出るか、何も出ない）——文字だけの場所は絵文字のまま：`homeIcon` を `<span class="ico">` で包んで返す。`size` は数字（px）か `'1.15em'`（配置ボードのように文字の大きさが変数のところ）。目安は、見出し・ボタンが14〜16、小さいチップ・ラベルが11〜13。色は文字色、縦の位置は `.ico`（`inline-flex`・`vertical-align:-3px`・`flex:none`）が揃える——**直書きの style を散らさず、このクラスだけを使う**。文字との間は、ふつうの行では直後の空白、`.btn`・`.st`・`.clt` など flex の行は `gap`（`.ico` に余白は持たせない）。足りない絵は `HOME_ICONS` に足す（連絡表用は末尾の区切りコメントの下）。`textContent` で文字を入れていたボタン・ラベルは `innerHTML` に変え、利用者が入れた文字（術式名・スコープ依頼Dr.・配置名など）は必ず `escH` を通す。**置き換えないもの**：D に保存されている絵文字（担当枠マスタの `icon`、`PL_ZONES.icon`＝紙・CSV・旧画面が使うので線のアイコンは別に `ic` を持つ）、状態の印（`✓` `✕` `⚠` `休` `‹ ›` `☰` `✅ 済` `🔒` `📴`、名札の印 `.pl2-mk`／`.hdr-mk`／`.dc-mk`）、トースト・ログ・確認文、紙用の様式。
- **個人の設定は `/userPrefs/{uid}` = `{home?:[id…], start?:'home'|'today', style?:'circle'|'tint', ts}`**（`D` の外。本人だけが読み書き＝ルールで強制、`home` の各要素は `^[a-z0-9_]+$`・20字以内、知らないキーは拒否。`$uid` は home・start・style のどれかがあること）。`circle`・`home`（start）は既定なので保存しない（`homePrefSet` の `null` でキーごと消す）。`homePrefLoad()` がログイン後（とプレビュー起動時）に1回、端末の写し `ce2_home_{uid}` で先に動かし、`once()` の結果が新しければ入れ替える。書き込みは変えたときだけ `homePrefSet(patch)`（値 `null` のキーを消す。`home` も `start` も無くなったら node ごと消す）→ `homePrefPush()`。プレビュー・災害モード（`homeLocalOnly()`）は localStorage だけ。ログアウトで `_homePref` を捨てる（端末の写しは uid ごとなので残してよい）。**ルール未反映でも端末の写しで動く**（保存失敗は1セッション1回だけトーストで知らせる）。**本番で個人設定をサーバーに保存するには `database.rules.json` の `userPrefs` の反映が必要。**
- **管理者の初期の並び `D.homeCfg`**：新しいトップレベルの `D` 項目（5か所＋バックアップ3配列は `featCfg` と同じ）。`DATA_WRITE_PERM` にも `database.rules.json` の `data` にも載せない＝管理者だけが書く（デベロッパにも書かせない）。マスタ「🔔 通知・連絡」の「トップページの初期の並び」（`renderHomeCfg` / `homeCfgToggle` / `homeCfgMove` / `homeCfgReset`、`data-perm="admin"`）。既定の6つと同じ並びなら `D.homeCfg = {}` にして持たない（読むと既定になる）。個人の設定を持つ人には効かない。
- **タイルの一言・数字は読むだけ**（`homeInfo(id)`／数字は `homeBadgeN(id)`）：連絡表＝`closeItems(今日)` の残り（無ければ「未作成」）、タスク＝`taskUnreadIds()` の数（`/tasks` はログイン時に読まないので、未読の印だけで数える既存のタブのバッジと同じ）、物品請求＝未完了件数、掲示板＝`boardUnreadCount()`、メーカー＝件数、ヘルプ＝改善要望の未読 `fbUnreadN()`/`fbMineUnreadN()`（資料タブのバッジを隠したので、ここが見える場所）。**勤務・担当**＝今日の自分の担当（`myDutyLabels`、例「今日：オペ担当」）→ 無ければ勤務希望の今月・来月の次の締切（`homeShiftreqNote`＝`shiftReqDeadline`）→ 担当が無い日は「今日の担当はありません」。取れないものは `HOME_FEATS` の `d`。
- **まとめ（`HOME_SETS`、2026-11-25 本人決定）**：**勤務・担当**（`duty`＝担当表 `assign`／勤務希望 `shiftreq`／担当の希望 `dreq`）と **ヘルプ**（`help`＝使い方 `guide`／変更履歴 `chglog`／改善要望 `feedback`）は、トップのタイルもすべての機能も**1項目**。押すと**前回見ていた中身**（端末ローカル `ce2_hset_{まとめのid}`、初回は先頭。`homeSetLast`）が開き、その画面の一番上に切り替えのタブが出る。タブは**部品1つ**＝`homeTabsRender(t)`（`swTab` が最後に呼ぶ）が、各画面（`pane-assign`・`pane-shiftreq`・`pane-dreq`・`pane-guide`・`pane-feedback`・`pane-chglog`）の先頭の `<div class="hm-tabs-host" data-set="…">` に描く。中身のidは `swTab` のid（`dreq`・`chglog` は左のメニューにタブを持たない画面）。**担当の希望はモーダルの描画をそのまま画面にも使う**：`renderDutyReqModalBody()` が `dreqHost()`（モーダル `#dreq-md` が開いていればそこ、無ければ `pane-dreq` が出ているときの `#dreq-pane-body`）へ描き、画面のときは「閉じる／キャンセル」を出さない（`dreqFootClose`・`dreqInModal`）。`swTab('dreq')` は `dreqOpenPane()`（モーダルを開くときと同じ初期状態）。変更履歴は `changelogPublicHTML()`（モーダル `openChangelogPublic` と同じ中身）を `renderChglog()` が `pane-chglog` に描く（管理者向けの全件 `pane-changelog` とは別）。災害モードでは担当の希望をタブから外す（`homeSetMembers`）。マイ担当（`my`）・実績（`perf`）は単独のタイルとしても残り、すべての機能では「勤務・担当」の下に**字下げで**並べた（`HOME_FEATS` の `p:'duty'`。まとめの行にも中身の名前を小さく添える＝個別の項目が消えたので「勤務希望はどこ？」で迷わないように）。担当表・集計のスマホ用「← 戻る」の戻り先は今までどおりトップ。
- **古いidの読み替え（`HOME_ID_MAP` / `homeIdNorm`）**：以前の個人設定・管理者の初期の並びに `assign`/`shiftreq`/`dreq`/`guide`/`changelog`/`feedback` が入っていても、**読むとき**（`homeList()`・`homeCfgList()`）だけまとめのid（`duty`/`help`）に読み替え、重複は最初の1つにする。**保存済みのデータは書き換えない**（次に並びを変えて保存したとき新しいidで入る）。まとめを足す・分けるときは `HOME_ID_MAP` も直す。
- **並べ替えは長押し→つかんで動かす（iPhone のホーム画面と同じ。2026-11-25）**：入り方は「編集」ボタン、またはタイルの**長押し**（`HOME_LP_MS`＝500ms。指が `HOME_LP_SLOP`＝8px 以上動いたら長押しを取り消してスクロールに任せる）。編集中はタイルが小さく揺れ（`rotate` のアニメ。`prefers-reduced-motion` では止める）、右上に丸い ✕（押すとトップから外す。最後の1つは外せない）、赤い数字は隠す。**↑↓ボタンは廃止**。Pointer Events（マウス・タッチ共通。`pane-home` に `homePtrDown` と `click` を1回だけ登録＝`homeBindOnce`）で、編集中のタイル（`touch-action:none`）を `HOME_DRAG_SLOP`＝4px 動かすとつかむ（`homeDragStart`）：**指に付くのは `#home-body` の中の position:fixed の複製**（`[data-hs]` の見た目が効く／`--ui-zoom` の zoom の中なので長さと位置を `uiZoom()` で割る。原点は left/top:0 のときの実測）、元のタイルは空き枠（`.hm-ghost`）。指の下のタイルと並びを入れ替えて場所を空け（`homeDragSwap`＝DOM の並びを入れ替え、ほかのタイルは FLIP で滑らせる。動いている最中の位置で判定し直すと連鎖するので `HOME_SWAP_MS` の間は判定しない）、画面の上下端 `HOME_SCROLL_EDGE` 以内では自動スクロール（`homeDragLoop`）。離したら複製が空き枠へ収まってから、並びが変わっていれば `homePrefSet({home:並び})` で保存（`homeDragEnd`）。**つかんでいる間は `renderHome()` が描き直しを見送り**（`_homeDragPending`、受信で DOM が作り直されて複製・並びが消えないように）、終わってから描く。編集中にタイルを押しても機能は開かず、「完了」またはタイル以外の所を押すと終わる（`homePaneClick`）。**長押しで編集に入った直後・ドラッグを離した直後に続けて来る `click` は1回だけ無視する**（`_homeSwallow`。無視しないと機能が開く・編集がすぐ終わる）。調整値（時間・px）は定数 `HOME_*`。キーボードだけで並べ替える手段は今のところ無い（✕ だけ押せる）。
- **描き直し**：`refreshHomeIfOpen()`（トップ／すべての機能が開いていれば `renderHome()`／`renderAllFeat()`）。呼び元は `/data` の受信（リスナーの `refreshSupReqIfOpen` の次）・`/board` の受信・`taskRefreshBadge`・`fbRefreshBadge`・`updateTabVisibility`（管理者用機能の出し分けが変わったとき）。**直前に描いた HTML と同じなら `innerHTML` を触らない**（`_homeHtml`。受信のたびに作り直すとタップが空振りする）。編集中（`_homeEdit`）は ✕ と「機能を足す」（＝すべての機能へ。ドラッグの対象外で末尾に残る）を出し、別のタブへ移ると解除（`swTab` が `homeDragAbort()` も呼ぶ）。
- 最初に開く画面（`start`）は ⚙ 設定（`renderMyPref` / `homeSetStart`）。`openDefaultPage()` が `homeStart()` を見る（既定はトップ。災害モードは今日の連絡表）。
- `onclick` には機能の id だけを `data-f` 経由で渡す（`homeOpen(this.dataset.f)`）。

### 文字サイズ（`--ui-zoom`）

端末ローカル設定（localStorage `ce2_fontscale`、`getFontScale()`/`setFontScale(v)`/`cycleFontScale()`/`applyFontScale()`/`uiZoom()`）。テーマと同じく `D` には入れず、ログアウトでもリセットしない。トップバーの `#fs-toggle` が **小(0.9) → 標準(1.0) → 大(1.15) → 特大(1.3)** を回す。**既定は標準＝現状と1pxも変わらない。**

**font-size の変数化ではなく `zoom` で実装している。** この画面は `font-size` が px 直書きで818箇所あり、うち77%が10〜12px。`font-size` だけを動かしても固定pxの `padding`・`min-width` は付いてこないので、**大きくした文字が変わらない箱の中でかえって見切れる**。`zoom` なら文字・余白・枠線・幅がまとめて拡大される。`#at-zoom-inner` に前例がある。**トークン化に作り替えるなら、padding/min-width まで一緒に動かす手当てが要る。**

- 適用先は `#main`（連絡表本体）・`.md`（モーダル）・サイドバーの各タブ（`.stabs`・サブメニュー・`pane-*`）。**`#pane-assign` は対象外** — 独自のピンチズーム（`_atZoom` / `#at-zoom-inner`）を持っており、掛け合わせると `initAtPinchZoom` の座標計算が合わなくなる。**`#pane-sum` は本体ではなく中の `.atw` に掛ける** — スマホで `position:fixed` になるので、本体に掛けると `top`（トップバーの高さ）まで拡大されて隙間ができる。PCの細いサイドバーは `@media (min-width:769px)` で幅も `var(--sw) * var(--ui-zoom)` に広げる（広げないと中身が窮屈になる。スマホは `--sw:100vw` なので広げない）
- **zoom の掛かった要素の中で `vh` を使うときは `calc(85vh / var(--ui-zoom,1))` のように割り戻すこと。** `vh` にも zoom が掛かり、特大（1.3）の `90vh` は画面の117%になって、モーダルの見出しと「決定」ボタンが画面外に切れていた（`.ov` は中央寄せでスクロールしない）。`.md` の `max-height`、スケジュール・掲示板パネルの `height`、JSで `md.style.maxHeight` を入れる各モーダルがこの形になっている
- **viewport の `maximum-scale=1.0` は iPhone/iPad にだけ付け直す**（`<head>` のスクリプト）。Android はこれがあるとピンチ拡大できなくなるので外した。iOS はこの指定があってもピンチを許す一方、無いと 16px 未満の入力欄に触れるたびに画面を自動で拡大して戻らない（このアプリの入力欄は大半が12〜14px）。**`<meta>` 側に戻すことも、iOS 側の付け直しを消すこともしないこと**
- **印刷では `@media print{:root{--ui-zoom:1!important}}` で1に戻す**（紙を端末ごとの設定に引きずらせない。ダークパレットを `@media screen` に閉じ込めてあるのと同じ流儀）。`--ui-zoom` はJSが inline style で書くので `!important` が要る
- `<head>` のちらつき防止スクリプトにも同じ倍率表がある。**`FS_SCALES` と片方だけ直さないこと**
- `applyFontScale()` は `--ui-zoom` に加えて `<html>` に `data-fs` も書く。**メディアクエリは `zoom` を見ない**（ビューポート幅で判定する）ので、拡大中は狭い画面用の折り返しルールが効かないまま `.main{overflow-x:hidden}` に内容を切り落とされる。`:root[data-fs="l"|"xl"] .main{overflow-x:auto}` で横スクロールを許し、内容が失われないようにしている
- **座標を測る側は `uiZoom()` で正規化すること。** `el.getBoundingClientRect()`・`clientX/Y` は zoom 済みの実ピクセル、`scrollTop` や px 定数（`SCHED_PXMIN` など）は要素自身の（zoom前の）CSSピクセルなので、混ぜると拡大するほどずれる。現在の該当箇所は `dashJumpTop`（スクロール位置）と `schedMinFromPx`（スケジュールの座標→分。特大で12:00を押すと13:12に置かれていた）。**逆に「分→px」のように要素ローカルで完結する計算は割ってはいけない**——`SCHED_PXMIN` を直接使う
- **狭い画面用の `@media` ブロックは、打ち消したい無条件ルールより後ろに置くこと。** 詳細度が同じなので前に置くと負けて効かない（`.log-item .li-user{min-width:0}` が実際に効いていなかった）

### テーマ（ライト／ダーク）

端末ローカル設定（localStorage `ce2_theme`、`getTheme()`/`setTheme(t)`/`cycleTheme()`）。`_viewMode` と同じく `D` には入れず、ログアウトでもリセットしない。トップバーの `#theme-toggle` が **☀️ライト → 🌙ダーク → 🌓端末に合わせる** の3状態を回す。

**既定はライト（`auto` ではない）。** 端末のダーク設定に勝手に引きずられると、更新した瞬間に職員の画面が黒くなって驚かせるため、端末設定への追従は🌓を選んだときだけの動作にしている。**`getTheme()` の既定値を `'auto'` に戻さないこと。**

**`setTheme()` は `'auto'` も localStorage に保存する。** 既定がライトになったので、`'auto'` をキー削除で表すと「端末に合わせる」を選んだこと自体が次回起動時に失われる（キー無し＝ライト、と解釈されるため）。`<head>` のちらつき防止スクリプトも同じ3分岐を持つので、**片方だけ直さないこと**。

**`data-theme` には必ず `light`/`dark` のどちらかが入る。** `auto` は `localStorage` 側の状態としてのみ存在し、`applyTheme()` が `effectiveTheme()`（`matchMedia('(prefers-color-scheme: dark)')` を見る）で解決してから属性に書く。こうすることで CSS 側は `:root[data-theme="dark"]` 1ブロックで済み、`@media (prefers-color-scheme:dark)` に同じパレットを二重管理せずに済む。`auto` のまま端末設定が変わったときは `matchMedia` の `change` リスナーが `applyTheme()` + `repaintForTheme()` を呼ぶ。**`data-theme` を消して `@media` に任せる形に戻さないこと** — 戻すとパレットの定義箇所が2つになり、片方だけ直したときに端末設定追従のユーザーにだけ古い色が残る。

**ダークのパレットは `@media screen` の中に置く。** 印刷時はこのブロック自体が適用されず `:root` のライト値がそのまま効くので、紙用のパレットを別に転記する必要がない（転記すると二重管理になり、ライト側の色を変えたときに紙だけ古い色になる）。

`<head>` に小さなインラインスクリプトがあり、CSSより先に `data-theme` を当てている。`init()` を待つと、暗い設定の端末で起動時に一瞬ライトの画面が見える。

**`--txt3`（説明文の灰色）は地に対して約4以上の明暗差を保つこと**（2027-01 に濃くした。以前は2.3〜2.6で読めなかった）。**`.btn` は `word-break:keep-all`**（「閉じ／る」と語の途中で折れない）。

**新しい色は直書きせずCSS変数を足す。** ライト `:root` とダークブロックの2箇所に定義すれば全体に効く。既存の意味色に加えて `--rd-bdr`（赤系ボーダー）、`--ac-bg2`（`--ac-bg` より一段濃い青。担当表のホバー時に日付列 `td.sc` を通常セルと見分けるためだけに存在する——同じ `--ac-bg` にすると区別が消える）、`--alert-fg`/`--alert-bg`/`--alert-bdr`（**患者個人情報の警告専用**。通常の `--rd` より鮮やかにして他の赤より強く目に入るようにしている。`--rd` で代用しないこと）、`--warn-bg`/`--warn-fg`/`--warn-fg2`/`--warn-bdr`（PHI警告・OCアラート・PSGバナーで共有）、`--toast-bg`/`--toast-fg`/`--toast-warn`、`--code-bg`/`--code-fg`（資料ページのコードブロック）、`--on-ac`（**意味色をベタ塗りした上に載せる文字色**。ライトは白、ダークは地の色。ダークでは意味色を明るくしてあるので、白のままだとコントラストが2倍前後まで落ちて10pxのバッジが読めなくなる。`background:var(--ac)` 等と組で使い、`#fff` を直書きしないこと）がある。トーストはライトでは地より暗く、ダークでは地より明るい——「反転」ではなく「浮かせる」方向で揃えている。

`color-scheme` を `light`/`dark` で切り替えているので、背景色を指定していない `input`/`textarea`/`select`、日付・時刻ピッカー、スクロールバーもまとめて追従する。加えて `input:not([type=checkbox]):not([type=radio]):not([type=color]),textarea,select{background:var(--sur);color:var(--txt)}` を1行だけ置いている（詳細度が低いのでクラスで色を持つ入力欄には影響しない）。

**JSが色を計算して埋めている箇所はCSS変数だけでは変わらない**ので、テーマ切替時に `repaintForTheme()` が塗り直す（`_dutyDarkCache` のクリア＋開いている日ページ・カレンダー・担当表・業務集計・公平性の再描画）。対象は担当枠の色と集計グラフの系列色。

**担当枠の17色（`DUTY_COLOR_MAP` / `DUTY_PALETTE`）はダーク用に手書きし直さない。** `dutyColorFor(slot)` が `themePair()` → `darkenPair()` を通し、文字色(`fg`)の**色相を軸に計算で**「暗い地＋明るい文字」を作る（`_dutyDarkCache` にメモ化）。ライト用の定義だけを正本にしておくことで、枠を1つ足すたびにダーク用の色も足す、という二重作業が発生しない。`bg`/`fg` が `var(...)` の組（`__free` など）は `_hexToRgb` が `null` を返すのでそのまま素通しになり、CSS変数側の切り替えに任せる。

集計グラフの系列色は `getComputedStyle(document.documentElement).getPropertyValue('--sum-'+k)` で読む。`renderOpsSummary()` 内の `COLORS` に直書きしないこと。

### 見た目（`data-look`、2026-12-09〜。正本は Obsidian `60_アプリ開発/2026-12-08_CENOTEデザイン刷新.md`）

⚙ 設定で「今まで／液体ガラス／カフェ／計器盤」を選ぶ。テーマと同じく端末ローカル設定（localStorage `ce2_look`、液体ガラスの背景は `ce2_lookbg`）。`D` には入れずログアウトでもリセットしない。**既定は「今まで」。**

- `<html data-look="std|glass|cafe|gauge">`。`<head>` のちらつき防止スクリプトが先に当て、`applyLook()` が init と初回受信のあとに正す。読み出しは `getLook()`（作成中＝`ready:false` の見た目はデベロッパ以外には `'std'` を返す）、書き込みは `setLook(id)`（描き直しまで行う）。一覧は `LOOKS`——**`<head>` のスクリプトの名前の一覧と片方だけ直さないこと。**
- **連絡表・トップを描く関数は見た目ごとに分けない。** 違いは `:root[data-look="…"]` の CSS で出す。見た目専用の部品（メーター・カップの列・はんこ等）は共通の関数が「いまの見た目のときだけ」作る。CE/HDの双子関数を増やさない方針の延長。
- **見た目の CSS は `@media screen` の中に書く**（紙は見た目に関係なく今までの形で刷る。ダークのパレットと同じ流儀）。
- 文字は `LOOK_FONTS` を `lookLoadFonts(lk)` がその見た目を選んだ端末だけ読み込む（sw.js は googleapis を保存しないので、オフラインでは端末の文字になる）。
- 使用回数：`lookUsageHit()` が1台1日1回 `look_{見た目}` を数える（最終的な既定はこの数で決める）。
- ⚙ 設定の欄は `lookPrefHTML()`。選べるのが「今まで」だけのあいだは欄ごと出さない。
- 作成中の見た目を外すのは、初回受信・プレビュー起動・ログアウト（ログイン画面）・災害モード・「一般の見え方」への切り替えのとき（どれも `applyLook()`）。
- **ログイン画面**：まだ誰か分からないので、`ce2_look_dev`（この端末で最後にログインしたのがデベロッパなら '1'。`applyLook()` がログイン中に `isDev` で付け外しする）が立つ端末だけ作成中の見た目のまま出す（`lookDevDevice()`、2026-12-11 本人）。職員がログインすると消える。見た目ごとの地と箱は CSS の「ログイン画面の見た目」の区画（`#login-ov`）。
- 起動直後はデベロッパかどうかがまだ分からないので、init は `applyLook(true)`（保存された値のまま当てる）。作成中の見た目を外すのは初回受信のあととプレビュー起動時の `applyLook()`。**init で `getLook()` を使うと、デベロッパでも再読み込みのたびに「今まで」に戻る。**
- 見た目専用の部品は `lookIs(id)` で判定して、違う見た目なら `''` を返す関数にする。計器盤：`lookSummaryCardHTML(ds, ns)`（連絡表の一番上のメーターと内訳。CE は `CL_CE`、HD は `CL_HD`。チェックのたびに `_clUpdProg` が `refreshLookSummary(ds, ns)` で差し替える）、`lookFlowBandHTML`（次の予定の今日の流れの帯。毎分の `refreshFlowBox` で今の線が動く）、`lookAgeHTML(m)`（申し送りの経過時間）、`lookHomeTodayHTML()`（トップの連絡表タイル）。メーターの絵は `lookMeterSVG(全部, 済み, 前の済み, 名前)`（半円を項目の数で区切って点灯させるモニター風。20を超えたら20マスにまとめる。全部済むと緑。色は CSS の `.lkm-*`。2026-12-09 本人：車の針より半円）。
- カフェ：同じ `lookSummaryCardHTML` が `lookCafeCardHTML`（カップの列 `lookCupsHTML`＋一言 `lookCafeNote`）を返す。`lookAgeHTML` は1日以上前の申し送りに札（付箋が桃色になる）、トップは `lookGreetHTML`（あいさつ。名前はスタッフ名簿と紐付いているときだけ）。文字は Zen Maru Gothic と Klee One（`--lk-hw`）。
- 計器盤の CSS は `:root[data-look="gauge"]` の色の変数（地・面・文字・角・等幅の文字）の上書きが中心。ほかの画面にも色と文字だけ効く（2026-12-09 本人：配置は変えない）。
- **動きも見た目ごと**（2026-12-09 本人：今までの動きのままだと合わない）。液体ガラス＝弾む（押すと縮む・ポップアップが膨らむ）、カフェ＝紙のように沈む・下からそっと・「済」のはんこ（押した症例だけ `_lookJustDone`）、計器盤＝弾まず短く・半円の目盛りが順に点く。CSS の「見た目ごとの動き」の区画にまとめ、動きを減らす設定の端末では動かさない。**開いたときの動きは `lookEnter(el)` が付ける `.lk-enter` の間だけ**（`openPage`・`swTab('home')` から。受信の描き直しで毎回動かさないため）。半円の目盛り・輪・カップは `lookFromP(key, 値)` が覚えた前の値から動く（値が変わらなければ動かない）。
- **液体ガラスは2層で描く**（2026-12-09 作り直し）：背景は画面に固定した描画面（`.lg-canvas`）、板と板の影は**スクロールする箱ごとの透明な描画面**（`.lg-layer`）。箱は `hostOf(el)`＝近い先祖でその中がスクロールする箱か画面に固定された箱、無ければページ全体。描画面はその箱の「いま見えている範囲」ちょうどに置くので（箱の中に `position:absolute`、箱には `isolation:isolate` を付け、止めたら戻す）、描き直しが遅れても中身と一緒に動いて影が残らない。画面に固定した1枚に板まで描くと、スクロールの最初の1〜2コマ板の絵が元の位置に残っていた。描画面がページの長さを伸ばさないよう、一番下を決めていそうなときは縮めて測ってから置き直す。開くときの動き（transform）の間だけは位置を追えないので板を描かず CSS の半透明の板に任せる（`G.hold(ms)`、`<html data-glass-moving>`）。板の描画面は見えている範囲より上下に `OVER`（0.6）ずつ広く取り、その範囲の板も描く（スクロールは描き直しより先に進むので、ちょうどの大きさだと止まった直後に枠が全部透明になるコマが出た。2026-12-11 本人指摘）。画素が `PIX_MAX` を超えるときは細かさを下げる。板の数が `MAXN` を超えたら見えている板から描く。試し方は scratchpad の CDP の撮影（指・ホイール・ゆっくり・飛び先・日の移動・トップ・ダーク・PC）。
- **全員に開けるときは `LOOKS` のその見た目の `ready` を true にするだけ**（⚙ 設定に出る。`<head>` のスクリプトは保存された値をそのまま当てるので直さなくてよい）。2026-12-11（Ver-209）に3つとも true にして全員に開けた（本人。液体ガラスは遅い端末では自動で軽くなり、最後は CSS のすりガラスになる）。
- 液体ガラスは `glass.js`（`window.CENOTE_GLASS`：start・stop・setBg・setDark・status）。自分で描いた背景と、`sel`（本体では `LOOK_GLASS_SEL`）に当たる板を描く（2層の作りは下の項）。隠れている（visibility:hidden）板は描かない。板の下の文字は曲げないので、**中身の上に浮く板（画面下の帯など）は CSS のぼかしで下を隠すこと**。重ければ自動で軽くし（色ずれ→細かさ→CSS のすりガラス）、WebGL が無い端末と「透明度を下げる」「視差効果を減らす（動きを減らす）」の設定では初めから CSS のすりガラス、どちらで描いているかは `<html data-glass="webgl|css">`、CSS用の背景は `--lg-bg`。
- 本体では `applyLook` → `lookGlassSync(lk)` が、液体ガラスのときだけ `glass.js?v=APP_SEQ` を読み込んで `start`、ほかの見た目では `stop`。板にする要素は `LOOK_GLASS_SEL`（**CSS の `:root[data-look="glass"] :is(…)` の一覧と片方だけ直さないこと**）。`.lg` のクラスを描画関数に足して回らず、セレクタで選ぶ（描画関数を見た目ごとに変えないため）。背景は `setLookBg`→`setBg`、ダーク（`applyTheme`）→`setDark`（夜のブルーム）。WebGL のときは板そのものを透明、それ以外（読み込み前・CSS のすりガラス）は白い半透明＋ぼかし。地を塗る要素（body・.ab・.main・.sb）は透明にし、スマホで左の列が出ている間は `.main` を隠す（左の列が透明なので下の連絡表が透けるため）。まとめは `lookGlassCardHTML`（輪 `lookRingSVG`）。

### CSS Conventions

All class names are abbreviated:
- `.tb` toolbar, `.sb` sidebar, `.ab` app body, `.cw` calendar, `.cg` calendar grid, `.cd` calendar day
- `.dg` duty grid, `.dc` duty card, `.ds2` duty select
- `.btn-p` primary (blue), `.btn-g` ghost/secondary, `.btn-d` danger
- `.ov` overlay backdrop, `.md` modal dialog, `.sp-panel` side peek panel
- `.brd-*` board post/reply elements
- **`.pchip.sp`（余剰人員チップ）の `sp` はサイドバーのスクロール枠 `.sp` とクラス名が衝突する。** `.sp` が持つ `flex:1` / `flex-direction:column` / `overflow-y:auto` をチップ側は一切上書きしていなかったため、flex親の中に置くと横いっぱいに伸び、氏名とシフトコードが縦積みになっていた。`.pchip.sp`（specificity 0,2,0）で `flex:0 0 auto;flex-direction:row;overflow:visible` を打ち消している。`.sp` は汎用名なので、新しいチップ系クラスに `sp` を使い回さないこと
- CSS custom properties: `--ac` accent blue, `--rd` red, `--gr` green, `--or` orange, `--pu` purple, `--gd` gold, `--oc` light blue (on-call)

### Key Functions

| Function | Purpose |
|---|---|
| `init()` | Bootstrap — `loadD()`, start intervals, `fbInit()`, render UI |
| `loadD()` | Hydrate `D` from localStorage |
| `fbInit()` | Firebase auth listener → login → `/data` + `/board` + `/tasks` listeners |
| `saveD()` | Persist `D` to Firebase or localStorage |
| `updateTabVisibility()` | Show/hide sidebar tabs based on `isAdmin` and `currentUser.perms` |
| `openDefaultPage()` | Open today's page on startup (if exists) |
| `openPage(ds)` | Open a day's detail view in `.main`; calls `updateOpsHeader` + `updatePsgRemovalBanner` |
| `renderPage(ds)` | Re-render the open day page |
| `safeRenderPage()` | `renderPage(curDs)` only if page is open（入力中なら `markPageRenderPending()` で後に回す） |
| `draftCapture(root)` / `draftApply(d)` / `mainDraftsBefore()` / `mainDraftsAfter(ds)` | 送信前の入力（下書き）を作り直しの前に拾い、後で戻す（Persistence 節） |
| `markPageRenderPending()` / `flushPendingRender()` / `pageSig(v)` | 入力中・保存直後に見送った再描画を後で行う／中身比較用の正規化文字列 |
| `opsSaveRows(ds, key, items, st)` / `opsMergeRows(base, local, live)` | 症例行の保存本体（他の人の変更と行・欄単位で合流）／3方向マージ（OPE / カテカード節） |
| `renderCal()` | Render calendar sidebar |
| `renderAT()` / `renderFairness()` / `renderHdFairness()` | Monthly assignment table / CE公平性 / HD公平性（いずれも `D.stfHidden` を除外） |
| `buildDG(ds, dat, locked)` | Duty card grid |
| `buildDutyCard(ds, dat, d, locked, showPhs, phsLk, g)` / `openDutyCardModal(ds, slotId)` / `dutyCardApply(ds, slotId, o, n, cp, coOpen)` | CE担当カード（名前のボタン1つ）／押すと開くポップアップ（担当者・休み・役割・業務チェック・PHS・兼務・備考をまとめて直す）／「決定」で変えた項目だけ書く |
| `dutyAssign(ds, did, name)` / `dutyAbsentApply(ds, did, on)` / `dutyCardChecks(ds, dat, d)` / `dutyCardWhoOptsHTML(sv)` | 担当者の付け替え（plMove／クリア）／担当枠の「休」の付け外し（absentSet／absentRestore。true＝保存まで済み）／カードの業務チェックの組み立て／担当者の選択肢 |
| `buildCL(ds, dat, wtl, all, locked)` | Checklist section |
| `buildOPS(ds, dat, locked)` | OPE/cath/ops record section |
| `renderMemos(ds, dat, locked)` | Memo/comment thread (incl. nested replies) |
| `memoKeyOf(m)` / `findMemoByKey(ds, key)` | 申し送り1件を指す安定キー（`ts+uid`）と逆引き。配列インデックスは Firebase のエコーでずれるので返信はこちらで親を特定する |
| `priorUnfinishedMemos(ds)` / `refreshPriorMemoAlert(ds)` / `priorMemoAlertJump(ds,key)` | 表示中のCE/HDモードで前日以前から残る未完了を集め、ヘッダー直下に出所付きで表示し、安定キーで投稿へ移動する |
| `memoReplies(m)` / `memoMediaArr(m)` / `memoReplyMediaArr(r)` | 申し送りの返信・添付の正規化アクセサ（Firebase の配列→オブジェクト化対策） |
| `postMemoReply(ds, mkey)` / `delMemoReply(ds, mkey, rid)` / `toggleMemoReply(mkey)` | 申し送りへの返信の投稿・削除・入力欄の開閉 |
| `bindMemoListEvents(el)` | `#memo-list` のクリック/change を**一度だけ**登録する（下記参照） |
| `mediaBufPreview(wrap, buf, onChange)` | 送信前の画像バッファのサムネイル表示（申し送り返信・タスクで共有） |
| `ocSetDone(ds, val)` / `updateOcDashChip(ds)` | OC「対応済み」の唯一の書き換え口／ダッシュボードチップの部分更新 |
| `taskMediaArr(t)` / `taskMediaHTML(t)` / `taskMediaCleanup(list)` | タスク・自分専用メモの添付画像の正規化・表示・Storage削除 |
| `clStatus(ds)` | Single done/total counting entry point for the checklist (`{done,total,undone,exists}`); `getPct`/dashboard/`closeItems` all call it |
| `riHeadHTML(icon, text, tools, mv)` / `riMvHTML(i, edit, mv, rm)` / `riDaysHTML(it, i, tog, ok, withHol)` / `riNotifHTML(i, n, tog, set)` | マスタの業務の行の部品（共通・曜日別、CE/HD共用）。業務名（`.rn`）とボタン（`.ri-tools`）は広ければ1行、狭ければ2行に分かれる。**1行に詰め直さないこと**（スマホで業務名が1文字ずつ縦に並び ↓× が画面外へ出た、2027-01）。出す日は打ち消し線ではなく色で示す |
| `mstItemSame(item, text)` / `editTargetNow(st)` / `editOrigMark()` | 設定の窓は項目を番号で指すので、開いている間にほかの人が並べ替え・改名していたら保存を止める（部署・機器の設定／名前の編集）。**番号で保存する窓を足すときは必ずどちらかを通す** |
| `manualRename(oldT, newT)` / `opeKeyRename(oldP, newP)` | 改名の引き継ぎ：業務名→`D.manual`（同じ名前の業務が残っていれば写すだけ）／オペの科・中カテゴリ・術式→`D.supPresets`・`D.roboLayouts` の `op` |
| `clNotifDue(ds, now)` | 通知の時刻が来たCEの業務。その日に出さない・済み・振替で出た業務は除き、振替で来た業務は入れる。時刻ちょうどではなく前回の見直しから今まで（最大60分）で見る |
| `itemRebuild(oldIt, patch)` | Merges `patch` into a `D.dly`/`D.wd` item without dropping unmentioned keys (`null`/`undefined` in patch deletes that key); all writes to those items go through this |
| `wdEntriesForDate(ds)` / `wdOnce(it)` / `wdSubs(it)` / `wdSid(it)` | Accessors for weekday-item flags (`{t,it}` pairs for a date / once flag / installed-location array / stable id) |
| `wdOnceDoneOn(ds, ent)` | Returns the earlier date this month (if any) an `once` item was already done — only scans backward, never forward |
| `wdSubProgress(ds, sid)` | `{locationName: doneDs}` map for a `subs`-bearing item, scanning only pages in `ds`'s calendar month (monthly reset) |
| `subsChecksHTML(boxId, sel)` / `subsPicked(boxId)` | 設置部署のチェック欄（CE/HD共用）。マスタから消えた部署も選ばれていれば「（マスタに無い）」で出す（出さないと保存しただけで外れる） |
| `renderWdDeptList()` / `addWdDept()` / `editWdDept(i)` / `rmWdDept(i)` / `mvWdDept(i,d)` | `D.wdDepts` master list editor (add/rename/reorder/remove; 改名は `wdDeptSwap(旧, 新)` が選んでいる業務・機器の設置場所・消し込みを移す。追加は `wdDeptAdd(名前)` が共通の口) in the 曜日別業務 master section, gated by `can('wm')` |
| `openWdSubsModal(i)` / `renderWdSubsModalBody(i)` / `addWdDeptFromModal(i)` / `saveWdSubs(i)` | Per-item department picker modal — checkboxes sourced from `D.wdDepts`; `addWdDeptFromModal` adds to the master inline without closing the modal |
| `timelineEvents(ds)` / `refreshFlowBox(ds)` / `flowBoxHTML(ds)` | 自動の予定を集める唯一の入口／連絡表の「次の予定」の描き直し・中身（書き込まない）／流れの一覧／担当別で重なる自動の予定を横に並べる |
| `renderBoard()` / `postBoard()` / `postBoardReply()` | Bulletin board (also handles read-receipt marking, tag/resolved rendering, pin-expiry sort/cleanup, filter chips) |
| `boardCats()` / `boardCatsForWrite()` / `boardCatOf(p)` / `boardCatName(id)` / `setBoardCat(c)` / `setBoardSearch(v)` | 掲示板のカテゴリ：マスタの読み出し／書き換え用／投稿のカテゴリ（以前の投稿は kind で読み替え）／表示名／チップ／検索（「掲示板のカテゴリ」節） |
| `openBoardImpModal()` / `parseBoardBook(wb)` / `doBoardImport()` / `boardImpRemoveAll()` | CE長期申し送り（Excel）の取り込み（管理者だけ）／取り込んだ投稿をまとめて消す |
| `lendList()` / `lendSave(id, rec)` / `openLendModal(id)` / `openLendReturn(id)` / `delLend(id)` / `parseLendSheet(sh, rows)` | 本分院の貸出返却の台帳：一覧／書き込みの唯一の口／記録・修正／返却／削除（管理者）／Excelのシートの読み取り |
| `toggleBoardResolved(id, val)` / `pinBoard(id, pin)` / `boardPinActive(p)` | Board: 依頼解決トグル／ピン留め（期限プロンプト）／ピン有効判定 |
| `toggleBoardReads(id)` / `setBoardFilter(f)` | Board: 既読者一覧の開閉／フィルタチップ切替（`_boardFilter`） |
| `renderPlacementBoard(ds, dat, locked)` / `bindPlacementDnD(ds)` | 配置ボードの描画（中身は `renderPlacementBoardV2`）／⋯・受け取る・追加・取り込み直しなどのボタンの委譲登録（`#placement-wrap` に1回だけ。名前の移動は `bindPlacementV2`） |
| `plPeople(ds)` / `plDerive(ds)` / `plFix(ds)` / `plNames(ds)` | 名簿の取得／勤務表＋旧フィールドからの導出／名簿の固定／表示順 |
| `plSpot(ds, name)` / `plSpotLabel(sp)` / `plClearSpot(ds, name)` | いま居る場所の判定／その表示名／どこからでも外す（保存しない） |
| `plPlaceLabel(ds, name, ppl)` | 担当表・マイ担当・CSVに出す居場所の表示名。表示だけで書き込まない |
| `plMove(ds, name, spec)` | **配置を変える唯一の口**。担当枠・フリー枠・HD役割・余剰・ゾーン・未割当のすべてがここを通る |
| `plOffer` / `plCancelOffer` / `plAccept` / `plSetRole` / `plEditMemo` | 提供／取り下げ／受け取り／HD役割の付与／メモ |
| `plAddPerson(ds, side)` / `plRemovePerson(ds, name)` / `plResync(ds)` | 名簿への追加（スタッフ選択モーダル）／除外／勤務表から取り込み直す |
| `refreshHdRoster(ds)` / `hdRoleOccupant(ds, role, except)` / `hdRosterMove(ds, name, spec)` / `openHdRolePicker(ds, name)` | HD担当表（`#hd-roster-box`）の再描画の唯一の入口／role の現担当者（1人のときだけ）／取り消し付きの移動／配置盤の「役割」枠に落としたときに出す役割選択ダイアログ |
| `plCounts(ds)` / `plSurplusNames(ds)` / `plAway(sp)` | 見出しバッジの集計／担当表・CSVの「余剰」列／本院へ出ていて分院の人数に数えない人か |
| `staffZoneCounts(ds)` / `updateStaffZoneBadge(ds)` | 「👥 人員配置管理」見出しの「当日N名」「未割当N」バッジ（集計の実体は `plCounts(ds)`）／DOM部分更新 |
| `dashJump(sel)` / `dashJumpTop(el)` | ダッシュボードカード・消し込みバーからの共通ジャンプ＋2秒ハイライト（詳細は下記 Dashboard Jump 節） |
| `closeItems(ds)` / `updateCloseBar(ds)` | 消し込みバー（`.cbar`）の6カテゴリ集計の唯一の入口／バー本体の再描画（詳細は下記 消し込みバー 節） |
| `renderOpsSummary()` | CE集計サブタブ（旧「業務集計」）— monthly OPE/cath/6MW/PSG counts |
| `renderOCSummary()` | OC集計サブタブ — on-call response log |
| `fairnessHTML(o)` | 公平性マトリクスの表組み。CE/HDで共通（複製しないこと） |
| `canEdu()` | 教育到達度の閲覧・記録権限（`isAdmin` または `perm_edu` 付与）。`D.lk` ロックではなく明示付与 |
| `treeEditOk()` | オペ/カテ術式マスタとHD特殊治療マスタの書き込み権限（`can('mst')` または `canEdu()`）。業務マスタと教育項目マスタの両方の入口がこれを通る |
| `eduStats(dsList)` | 期間内の症例・治療・配置日数・指導・OCを1回の走査で全スタッフ分集計する唯一の入口 |
| `eduGet/eduSet/eduSetBulk/eduAddGoal/eduRemoveGoal/eduRestore` | 到達度レコードの読み取り／段階変更（履歴に必ず追記。lv:0＝未評価に戻す）／一括設定（既定は未評価のみ）／目標の追加・削除／取り消し。書き込みはこれらと改名の付け替えだけを通す |
| `saveDPaths(paths)` | D の指定した場所だけを `update()` で送る（到達度用。守りは `saveDPage` と同じ） |
| `renameStaffKeys(oldName, newName)` / `eduRenameKeys(catId, oldParts, newParts)` / `eduMergeRec(a, b)` | 改名で到達度（とスタッフの紐付け・非表示・教育スロット・職員番号・勤務希望）を新しい名前へ移す／移動先の記録と合わせる |
| `editEduItem(kind, i)` / `editHdTreat(i)` | 教育項目・HD特殊治療の改名モーダル（✏️）。確定は `confirmEditModal` |
| `renderTreeAll(saveKey)` | オペ/カテ術式マスタ（`opeTree`/`cathTree`）を業務マスタ・教育項目マスタ両方のマウント先（`TREE_MOUNTS`）のうちDOMに存在する方へ再描画する唯一の入口。`renderTree` 内の自己再描画（追加・削除・改名後）もこれを通る |
| `lastAsgIndex()` / `lastAsgOf(key, name, ds)` / `lastAsgOptHTML(name, key, ds)` / `openLastAsgModal(key, title, ds, cands)` | 「前回この業務に入った日」：全ページを1回走査して 術式（`eduKey`）→人→日付 の索引（5秒・ページ数で使い回す）／開いている日より前の最後の日と回数／担当者を選ぶ一覧の名前に「前回 9/12・29日前／未経験」／行の🕘で最近入った人の一覧。対象はオペ・カテの症例の担当者（中止は除く）とHD特殊治療の実施者。業務カードに常時は出さない |
| `eduExperiencedKeys(name)` / `eduChildItems(name, kind)` | 全期間の経験済み細目（症例担当者/HD特殊治療実施者ベース）／それに手動目標を足した細目一覧（マスタ全項目は並べない） |
| `renderPerf()` / `renderPerfPersonHTML(name)` / `renderPerfMapHTML()` | 実績サブタブの入口／個人ビュー／スキルマップ（`_viewMode`で分岐しない） |
| `openEduLvPicker(name, key)` / `eduItemRowHTML(name, cat, it, o)` | 段階ポップアップ（段階を付ける唯一の画面）／細目の1行（段階チップ） |
| `eduLevels(catId)` / `eduLevelLabel(catOrKey, lv)` / `eduCanLv(catId)` / `eduLvColor(catId, lv)` / `eduRate(name, catId)` | 分類ごとの段階名・「できる」の基準・色・習熟率 |
| `openEduSettings(catId)` / `eduSaveLevels(catId, names, can)` / `eduItemSeed(kind)` / `eduMasterRename(kind, i, newName)` | 項目と段階の設定画面／段階の保存（部分保存）／たたき台／教育項目・特殊治療の改名 |
| `writeLog(action, detail)` | Append to Firebase `/logs` |
| `showSyncOverlay()` / `hideSyncOverlay(done)` / `syncOverlayFail(msg)` / `updateOfflineBanner()` | 初回同期の覆い（入力を止める）／外す（`done` で「✅ 同期しました」）／失敗表示／オフラインの帯。詳細は Persistence 節の Critical guard |
| `autoSaveSnapshot(label)` | Add to local PC backup ring buffer |
| `saveFirebaseSnapshot(label)` | Write to `/backups/YYYY-MM-DD_HH` |
| `renderAdminUsers()` / `deleteAppUser(uid, name)` | User management (soft-delete removes `/users/{uid}`, `/admins/{uid}`, `/userPerms/{uid}`) |
| `saveUserPerm(uid, permId, grant)` | Grant/revoke single permission in `/userPerms/{uid}`; calls `updateTabVisibility()` when uid === currentUser.uid |
| `can(id)` / `lk(id)` | Access control helpers |
| `jsLoad(url, ready)` / `docsLoad(cb)` / `changelogLoad()` / `xlsxThen(fn)` | 使うときだけ読み込む部品（「起動の速さ」節） |
| `opsHeaderChips(opeN, cathN, mwN, psgN, psgRemoval, opeDone, cathDone)` | Builds 業務 header chips (5th arg = PSG外し flag; 6th/7th = 業務終了済み件数 → 「2/3件終了」進捗表示) |
| `updateOpsHeader(ds)` | Refreshes `#ops-header-row` DOM element dynamically |
| `updatePsgRemovalBanner(ds)` | Shows/hides `#psg-removal-banner` (today only, within `psgBannerStart`–`psgBannerEnd`) |
| `toggleStfHidden(name)` | Toggle `D.stfHidden[name]`; affects AT columns, dropdowns, fairness matrix |
| `setAtZoom(z)` / `initAtPinchZoom()` | 担当表ピンチズーム（ease-out animation for buttons, GPU transform during pinch） |
| `getPct(ds)` | Correct checklist completion % — use this as the reference implementation for done/total counting |
| `renderTasks()` / `renderTaskPerson(el, name)` | タスク管理 — 俯瞰ビュー（負荷グラフ+フィルタ+リスト）／個人詳細ビュー |
| `taskCycleStatus(id)` / `taskPersist(id, t)` / `taskDelete(id)` | タスクのステータス循環（未着手→進行中→完了）／楽観更新保存／削除 |
| `openTaskModal(id)` / `saveTaskFromModal(id)` | タスク作成・編集モーダル（動的生成の `.ov`/`.md`） |
| `openMoveMemoModal(ds, idx)` / `moveMemo(ds, idx, targetDs)` | 申し送りを別日へ移動するモーダルと移動処理（`movedFrom`付与、`saveD()`使用） |
| `carryOverMemos()` / `toggleMemoCarry(ds, mkey)` / `memoCarryStubsHTML(dat)` | 申し送りの自動繰り越し（CE/HD両方）／1件ごとのON/OFF／最初の日に残す「→繰越」記録の描画（Memo Move 節参照） |
| `openTabletPanel(ds)` / `renderTabletPanelBody(ds)` | タブレット貸出・返却モーダルパネル（ヘッダーの📱ボタンから起動）— 貸出中サマリ＋リスト/タイムライン切替（`_tabletView`） |
| `updateTabletBtnBadge(ds)` | ヘッダー📱ボタンの貸出中バッジ（未返却台数）を更新 |
| `renderTabletList()` / `addTablet()` / `rmTablet()` | タブレット台帳マスタ（`D.tablets`、`mst`権限、PHSマスタと同型） |
| `openOcFlowModal()` / `saveOcFlow()` | OC対応フローチャートの閲覧モーダル（OC集計サブタブ上部の常設ボタンから、全ユーザー可）／マスタ保存（`mst`権限。textareaの値投入は `renderDlyList` 内） |
| `openTabletLendModal(ds, mode)` / `openTabletReturnModal(ds, id, mode)` | 今日限定の貸出／日付跨ぎ対応の返却モーダル。対象日と主観を固定し、保存前にも権限・日付を検査 |
| `tabletIsReturned(l)` / `tabletCarryOver(ds, mode)` / `tabletReturnedHere(ds, mode)` | 午前0時を含む共通返却判定／全保存日から未返却と当日返却を検索 |
| `renderHdTreatMailCfg()` / `saveHdTreatMailCfg()` / `hdTreatMailRecordNameChange(ds, action, rowId)` | HD管理者向けの限定宛先設定／治療名変更イベントの保存確認付きメール処理 |
| `renderShiftReq()` / `shiftReqOf(ym, name)` / `shiftReqCodes()` / `shiftReqDeadline(ym)` | 勤務希望タブ（`pane-shiftreq`）の描画／その人のその月の希望`{日:種類}`／種類マスタ／締切日の4アクセサ。書き込みは `shiftReqSave(ym, name, day, code)` 経由（勤務希望節参照） |
| `renderShiftReqExcel(ym)` / `srqExportExcel()` / `srqBuildWorkbook(X, buf, ym, issues)` / `srqTplUpload(inp)` / `shiftReqMark(code)` | 勤務希望のExcel出力：管理者ブロックの描画／出力（ExcelJSは押したときだけ読み込む）／テンプレを対象月で埋める本体／テンプレ登録（`/shiftReqTpl`）／種類ごとの上段・下段の文字 |
| `jpHolidayName(ds)` | 祝日判定の唯一の入口。`D.holidayOv` の上書きを先に見て、無ければ計算（振替休日・国民の休日を含む）で判定する。現状は勤務希望タブのカレンダーだけが参照する（勤務希望節参照） |
| `renderMakers()` / `renderMakersList()` | メーカー担当者連絡先パネル全体（ヘッダーボタン・`#mk-catnav`のカテゴリチップ）／一覧のみ（`#mk-list`）を再描画。検索欄自体は静的HTMLで作り直さない |
| `mkCatColor(catId)` | カテゴリIDをハッシュして`MK_PALETTE`（アプリ既存の7色 --ac/--gr/--or/--pu/--rd/--oc/--gd を再利用、新規hexは定義しない）から固定色を返す。並べ替え・改名しても同じカテゴリは常に同じ色。カテゴリチップ・セクション見出し・カード左帯・電話アイコンの4箇所で同じ値を使い回して視覚的に連動させる |
| `openMakerModal(id)` / `saveMakerFromModal(id)` | 追加・編集モーダル（`id`省略で新規）／保存（備考欄だけ`phiGuardText`を通し`saveD()`） |
| `mkCopyTel(id, which)` / `mkCopyMail(id)` / `mkFlashCopied(el)` | 電話番号(1/2)・メールをクリップボードへコピー（`navigator.clipboard`失敗時は`<textarea>`+`execCommand('copy')`にフォールバック）。コピー成功時はトーストに加え、押したボタン自体のアイコンを`data-ic`属性の元絵文字から一瞬✓に変える（`mkFlashCopied`）。ボタンDOM idは`mk-tel-{id}-{1|2}` / `mk-mail-{id}`で固定 |
| `openDevStModal(ds, it, task, wrapEl, devId)` / `devMaybeCycle(...)` / `DEV_ST` | 機器の消し込みで「見送り・点検不可・不在」を記録する小窓（記録は `devChecks[sid][機器id] = {by, ts, st, note}`、`st` が無いものが「済」）／状態で全台そろったときの一巡の区切り／状態の定義。済に数えるかは項目の機器設定 `dev.sd`（`devProgress(ds, sid, mode, sd)` が `done` と、状態の最新 `stat` を返す。`stat` は「済」より後に付けた状態だけ残す＝点検済みの後の見送りも印で出る）。チェックボックス＝済の切り替え、機器の名前の部分＝状態メニュー |
| `parseMakerBook(wb, fileName)` | Excelワークブック全件をパースしプレビュー用の中間データを返す（`D`へは未反映）。`wb.SheetNames`を全件ループし、シート内の複数見出し行を別カテゴリとして分離 |
| `doSaveMkImp()` | Excel取り込みの確定保存（管理者限定）。保存直前に`autoSaveSnapshot()`/`saveFirebaseSnapshot()`でバックアップ |
| `supDeptOptions()` / `supItemForDept(it, dept)` | 科の選択肢（術式マスタの科）／その品名をこの科の症例で先頭に出すか（全科を含む） |
| `renderSupMaster()` / `openSupItemDeptModal(ki, ii)` / `saveSupItemDepts()` / `addSupKind()` / `addSupItem(ki)` | 使用物品マスタ（種類→品名）の編集と、品名ごとの「使う科／全科」のモーダル（`mst` 権限）。設置部署マスタ `openWdSubsModal` と同じ作り |
| `openSupPickerModal(opts)` / `renderSupPickBody()` / `supTriggerRowHTML(sup, locked)` | 使用物品を選ぶ中央ポップアップ（開く／中身を描く）と、症例行に置くトリガー行。詳細は上記「OPE / カテカード」節 |
| `supMasterOf()` / `supMasterForWrite()` / `supMasterSave(m)` / `supLegacyToMaster(tree, pages)` / `supMasterAfterRestore(data)` | 使用物品マスタの読み出しの唯一の入口／書き換え用／保存／旧 supTree からの移行／復元時の移行 |
| `buildSupRow(ds, key, items, idx, locked, saveItems, renderItems)` / `supRowSig(it)` | 症例行の使用物品ブロック（ツリー版・フラット版共通）／決定時に読み直した配列から開いた行を探す印 |
| `openOpsPickerModal(opts)` / `renderOpsPickBody()` / `opsPickApply()` | 術式（種別）・入室時間・配置を選ぶポップアップ（ツリー版の症例行から） |
| `opsItemTitle(it, kind)` / `opsItemTimeLabel(it)` / `opsItemIsRobot(it)` / `opsItemRobo(it)` | 症例行の1行表示／入室時間の表記／ロボット支援下の判定／症例の配置 |
| `opsApplyLiveRow(...)` / `opsApplyPatch(it, patch)` | 症例行のポップアップ（使用物品・術式）で決定したときの書き戻し |
| `supPickListHTML(o)` / `opsItemIsLap(it)` | 使用物品の一覧（使用物品・術式ポップアップ共用）／腹腔鏡下の判定（スコープ欄を出すか） |
| `opsItemTimeMissing(it)` / `openOpsTimeFixModal(opts)` | 入室時間が空欄・OCか／終了時に実際の入室時間を聞くポップアップ |
| `roboPoolOf()` / `roboSave(a, pool)` / `openRoboPool()` / `roboEdToggle(k)` | ロボット配置図の画像プール：読み出し（以前の形の図を含む）／配置とプールの保存（唯一の口）／プールの画面／配置に付ける・外す |
| `roboProcs()` / `roboProcKey(dept, cat, name)` / `roboRoomsOf()` / `roboGuess(r, procs, rooms)` / `opsPickRoboRoom(ri)` | ロボットの術式の一覧／配置の術式キー／部屋の一覧／以前の配置名から術式・部屋・型を読み取る／症例のポップアップで部屋を選ぶ |
| `renderRoboMaster()` / `openRoboImgsEditor(i)` / `compressDiagram(file, cb)` / `roboImgGet(im, cb)` / `roboFillImg(el, r, start)` / `openRoboImgModal(id, start)` | ロボット配置マスタ／配置図（最大5枚）の管理／圧縮／読み込み／1枚ずつ切り替える表示／拡大表示 |
| `getFontScale()` / `setFontScale(v)` / `cycleFontScale()` / `applyFontScale()` / `uiZoom()` | 文字サイズ（小／標準／大／特大）。`--ui-zoom` と `data-fs` を書く。座標を測る側は `uiZoom()` で正規化する |
| `getTheme()` / `setTheme(t)` / `cycleTheme()` / `effectiveTheme()` / `applyTheme()` | 表示テーマ（ライト／ダーク／端末設定）。`data-theme` には常に light/dark のどちらかを書く |
| `repaintForTheme()` | テーマ切替時に、JSが色を埋めている箇所（担当枠・集計グラフ）を塗り直す |
| `darkenPair(c)` / `themePair(c)` | ライト用の「淡い地＋濃い文字」ペアを、色相を軸に暗背景用へ計算変換（`_dutyDarkCache` にメモ化） |
| `openSubmenu(id)` | `docs-submenu`（🔑 管理資料）と`lib-submenu`（📚 資料）を相互排他で開閉。`id`が`null`なら両方閉じる |
| `mediaStore(dataUrl, cb)` / `mediaLoad(id)` / `mediaAttr(m, isVideo)` / `mediaApply(el, m)` / `mediaDelete(med)` / `mediaRefId(m)` | 画像の分離：/media へ保存／中身を得る（端末に記憶）／表示用の属性／createElement 用／削除／目印から id を取り出す（Media Uploads 節） |
| `ensureTasksListener()` | /tasks の受信を始める（タスク画面を初めて開いたとき。何度呼んでもよい） |
| `getLook()` / `setLook(id)` / `applyLook()` / `lookPrefHTML()` / `lookUsageHit()` | 見た目（data-look）の読み出し・切り替え・適用・⚙ 設定の欄・使用回数（「見た目」節） |
| `maybeShowWhatsNew()` | 更新後に初めて開いたときだけ、変更点を1回ポップアップで知らせる（既読は端末ローカル `ce2_seenseq`）。詳細は Changelog System 節 |

### Duty/Assignment System

`DUTIES` defines fixed slot types. `DEF_DUTY_MASTER` is the admin-editable master. Each day stores assignments as `{ ope: "name", cath: "name", ... }` plus a pool of unassigned staff for drag-and-drop.

**人員配置台帳（`dat.placement`）**: 「その日この人はどこにいるか」を1人1レコードで持つ唯一の台帳。詳細は下記「人員配置管理（配置盤）」節を参照。担当枠の割り当ては従来どおり `dat.duties` が正本で、台帳側は `plSpot()` がそれを読んで答える。**割り当て・移動はすべて `plMove(ds, name, spec)` を通すこと** — その中で担当枠・フリー枠・台帳から一旦外してから入れるので、1人が2か所に居る状態は作れない。

**Duty assignment paths** (3 total — all must call `maybeLateToast` and `writeLog`; `plMove` does both, so route through it):
1. The CE duty card popup's 「決定」 (`openDutyCardModal` → `dutyCardApply` → `dutyAssign`: pick a person = `plMove`, 「— 未割当 —」 = clear). The card itself no longer has a `<select>` (2026-11-26)
2. Touch drop (`onTouchEnd`)
3. Mouse drop (`onDrop`)

**Staff visibility**: `D.stfHidden[name] = true` hides staff from `renderAT()` columns, `renderFairness()` names, and duty dropdown options. Hidden staff who are already assigned show as `（非表示）` in the dropdown. HD workers (from shift data) are unaffected.

### 人員配置管理（配置盤 / `dat.placement`）

その日の人員配置は **`dat.placement` 1本**が正本。

```js
dat.placement = {
  fixed: true,                 // その日の名簿を固定したか（一度でも書き込むと true）
  people: {
    "氏名": {
      base:'ce'|'hd'|'oc'|'',  // 勤務表由来の所属（写し取り）
      shift:'CE'|'A1'|'準'|'', oc:false, night:false,
      side:'ce'|'hd',          // いま居る側
      spot:''|'pool'|'surplus'|'maint'|'off'|'other'|'<HD役割>',
      offer:''|'ce'|'hd',      // 相手側へ提供中（まだ受け取られていない）
      from:''|'ce'|'hd',       // 応援で来た元の側
      memo:''
    }
  }
}
```

**これ以前は同じ人の居場所が7か所（`D.shift` / `staffAdj` / `duties` / `extra_free` / `ocData.staff` / `staffZone.ce`+`.hd` / `hdDuty.overrides`）に分散していた。** 「移動」が『片方から消して、もう片方に足す』2操作でしか表せず、片方だけ動かすと中途半端な状態が残る——`refreshPool` が「担当・余剰・フリーに居る人はプールから隠す」という隠蔽ルールで辻褄を合わせ、隠れた理由を説明するためだけの `poolHiddenReason()` まで存在していた。これらは配置盤の導入で全て削除済み。

- **担当枠への書き込みも必ず `plMove` を通す**（`poolAssign` のタップ割り当て、担当カードのポップアップ（`dutyAssign`）・ドロップを含む）。`dat.duties` へ直接書くと台帳側の `spot` が古い値のまま残り、`plSpot` は duties を優先するので画面は正しく見えるのに台帳だけ食い違う。`plDerive` も担当枠・フリー枠に居る人の `spot` を空に正規化する。
- **書き込みは必ず `plMove(ds, name, spec)` を通す。** `spec` は `{kind:'duty',slot}` / `{kind:'free'}` / `{kind:'pool'}` / `{kind:'surplus',side}` / `{kind:'zone',zone,side}` / `{kind:'hdrole',role}`。冒頭で `plClearSpot()` を呼び、担当枠・フリー枠・台帳のすべてから外してから入れるので、**1人が2か所に居る状態は原理的に作れない**。担当カードのポップアップ（`dutyAssign`）・担当カードへのドロップ・配置盤のドラッグ・タップ割り当ての4経路すべてがここを通る（クリアだけは `dutyAssign` が枠を空にして台帳から外す）。
- **担当枠（`dat.duties`）とフリー枠（`dat.extra_free`）だけは従来どおりそこが正本**。担当表・公平性・マイ担当・CSVがすべて `dat.duties` を読んでいるため。`plSpot()` が duties/extra_free を先に見て「いま担当枠にいる」と答えるので、台帳と二重管理にはならない。**`placement.people[name].spot` に担当枠IDを入れてはいけない**（正本が2つになる）。
- **ヘルプ（他部署からの応援）は `base:'help'`。** 入り口は勤務表のサポート欄・区分けラインより下の人（「Shift Import」節）・手入力の3つ。勤務表の下部にある「サポート」欄は**2行1組**——見出し行（col2 が `SUPPORT_ROW_RE` に一致）の日付セルに**名前**、そのすぐ下の行の同じ日付セルに**役割**（HDのコード）が入る（スタッフ行が「職員番号行→氏名行」の2行組なのと同じ）。実データではこの組が2つ並ぶ。`parseShiftSheet` がこれを読み `D.shift[ym][名前][日]={shift:役割, help:true}` として取り込み、`getShiftForDay().help` → `plDerive` の順で名簿に載る（役割があればHD側のその持ち場、無ければCEの未割当）。役割は `plHdRole()` を通すので「休」等は役割にならない。**`getShiftForDay` ではヘルプを CE/OC/HD のどの枠にも入れないこと** — HDの役割コードを持つので、素通しすると通常のHD勤務者として二重に数えられ、HD担当表にも分院スタッフとして並ぶ。**`D.stf` には登録しない**（分院のスタッフではないため）。1セル複数名は「、・,／改行」で区切り、**空白では割らない**（「田中 太郎」を2人に割ってしまう）。手入力は配置盤の「＋追加」モーダル下部の欄（`addHelpStaffFromModal`）から——名前と一緒にHDの役割も選べ、選べばそのままHD担当表のその枠に入る（あとからメニューで選び直す2手を避けるため）。**手で足した人には `manual:true` を立て、`plResync` の「除外」候補から外すこと** — 勤務表に載っていないのは当たり前なので、取り込み直しのたびに消えてしまう。ここは職員名を入れる欄なので**氏名パターンの黄色警告では止めない**（メーカー担当者名と同じ判断。`phiHasBlock` の対象＝患者IDなどだけ弾く）。`validateShiftData` の「名簿に未登録」警告もヘルプには出さない。
- **本院へのヘルプは `PL_ZONES` の `honin`（🏥本院へ）。** 分院の勤務表の「本院」「宿直」等（`shiftHnCode` が決める `D.shift[ym][氏名][日].hn`）を `getShiftForDay().hn` → `plDerive` が拾い、**分院の勤務コードがあっても無くても** `spot:'honin'`・`hn:コード` で置く（上段「本院」＋下段 CE・A1 の行は本院でのその勤務なので、素通しすると分院の未割当・HD担当表に並ぶ）。担当枠・フリー枠に入れてあればそちらが勝つ。手で移すこともできる（普通のゾーンと同じ `plMove`）。**分院の外に居るので人数にも余剰にも数えない**——判定は `plAway(sp)` 1つで、`plCounts`（当日N名）・配置ボードの CE/HD 名・旧配置盤の列見出し・`plSurplusNames`（担当表の余剰列）がこれで外す。担当表・CSV には HD 勤務者でも `plPlaceLabel` が「🏥本院」を出す。固定済みの日は `plResync` が `hn` の付け外しも「勤務コード変更」として拾う。
- **名簿は書き込むまで導出、書き込んだら固定**。`plPeople(ds)` は `placement.fixed` が立っていれば `people` を、立っていなければ `plDerive(ds)`（勤務表＋旧フィールド）を返す。**判定に「人が1人以上いること」を混ぜないこと** — 全員を名簿から外した日が導出へフォールバックして勤務表から全員復活する（Firebaseは空オブジェクトを保存しないので再読込後も同じ経路に落ちる）。同じ理由で `plFix` の再スナップショット条件も `!p.fixed` だけを見る。
- **読み取りのために `plFix()` を呼ばないこと。** `plFix` は名簿を固定する副作用を持つので、表示・ダイアログの初期値取得には `plPeople(ds)[name]` を使う。以前 `plEditMemo` がこれを誤り、メモを開いて閉じただけでその日が勤務表に追随しなくなっていた。
- **HDの役割コードは `plHdRole(code)` を通す**（`HD_DAY_CODES` と `'準'` 以外は空＝役割なし）。勤務表に `shift:'CE'` かつ `hd:'day'` の行があるとHD側にも載るため、素通しすると役割名として `'CE'` や内部値がそのまま画面に出る。`plDerive`・`plSpot`・`plMove` の押し出し判定の3か所で同じ式を使う。`plFix(ds)` が書き込み前に必ず呼ばれてスナップショットを取る。あとから勤務表を直したときは `plResync(ds)` が差分（追加／除外／勤務コード変更）を出して確認のうえ反映する——**担当枠に入っている人の割り当ては変えない**。
- **旧フィールドは消さない。** `plDerive()` が読み出し時に吸収する（`ensureStaffZone` と同じ方針）。`staffZone.ce[名前]==='hd'` は「HDへ応援（受け取り済み）」、`staffZone.hd[名前]==='to_ce'` は「CEへ応援」として読む。`hdDuty.overrides` の `{元の人:差し替え後}` は、元の人を名簿から外して差し替え後の人にその役割を持たせる形に読み替える。**`plSpot()` の hdrole 判定は `spot` を必ず `plHdRole()` で正規化してから返す** ので、旧データや誤った値（かつての `spot:'応援'` を含む）が入っていても役割名としてそのまま画面に出ることはなく、単に「役割なし」として扱われる。
- **提供 → 受け取りの2段階**。`plOffer(ds,name,to)` は**どの持ち場からでも呼べる**（未割当・担当枠・フリー枠・ゾーンのいずれからでもメニューに出す）。冒頭で `plClearSpot()` を通すので、担当枠から直接出したときはその割り当てが外れる——ここを通さないと担当枠に名前が残ったまま提供中にもなり、1人が2か所に居る状態ができる。自分側の余剰に残したまま `offer` を立て、相手側の「⇦ 提供されています」枠にも出す（同じ人が2か所に見えるのはこの状態だけで、意図的）。`plAccept(ds,name)` で初めて `side` が移り `from` が付く。`plCancelOffer()` で取り下げ。**直接ドラッグして相手側へ移すことも許している** — 提供は「相手に判断を委ねたいとき」の手段であって、責任者が両方を見て決める操作を禁じるものではない。
- **HD担当表（`buildHdRoster`/`hdShiftWorkers`）は台帳から作る。** `side==='hd'` かつ `plSpot().kind==='hdrole'` の人だけが並ぶ（余剰・ゾーンの人は配置盤側に出る）。役割は `spot || shift`。**`plMove` 側で「同じ役割の人を無条件に押し出す」ことはしない** — 準夜は3名固定のように同じ役割を複数人で持つ枠があり、押し出すと3名のうち1人を触っただけで残り2名が余剰へ落ち、担当表に1枠しか残らなくなる（実際に起きた）。
- **役割の入れ替えは `plMove` の `spec.with`（日勤だけ）で1対1に表現する。** `hdRoleOccupant(ds, role, except)` がその role にいま「ちょうど1人」いるときだけその氏名を返す（0人・2人以上の異常データ・準夜は `''`）。`plMove(ds, name, {kind:'hdrole', role, with})` は、相手が実際にいま `role` に居るときだけ相手も動かす——動かす人の元が hdrole で role を持っていれば相手はそこへ、それ以外（控え・余剰など）なら相手はHD余剰へ。相手の書き換えは `plMove` の中で直接行い（再帰呼び出しはしない）、`saveD`/`writeLog` は1回にまとめ、ログ詳細に相手の移動も含める。準夜は `with` を無視する（人数を増やすだけで入れ替えではないため）。
- **HD担当表の編集・配置盤の役割ピッカーからの移動は、必ず `hdRosterMove(ds, name, spec)` を通す**（`plMove` を直接呼ばない）。**呼ぶ前に行き先がいまの居場所と同じ（空振り）かを確認し、同じなら `plMove` を呼ばず保存・トースト・ログも出さない**（控え→控え、同じ日勤役割へ、準夜→準夜はすべて空振り扱い——準夜は `with` を無視するので、誰の行に落としても実質は元のまま）。入れ替わったかどうかは `with` の有無ではなく**相手の `plSpot`（`kind`・`role`・`side`）が `plMove` の前後で実際に変わったか**で判定し、トースト文面も「役割どうしの入れ替え」「控えへの押し出しを伴う単独の移動」「空いている役割への単独の移動」で書き分ける（`with` が指す相手が実は動いていなければ、入れ替えとは表示しない）。操作前に `placement`/`duties`/`extra_free` を写し取り、成功したら「取り消す」付きトースト（`toast(msg,'ok',8000,{label,fn})`）を出す。取り消しはその時点の `D.pages[ds]` へ写しを書き戻し、`renderPlacementBoard`（＝担当表も揃う）・`writeLog` を行う。
- 見出しバッジは `.staffz`（`toggleStaffZone()` / `_staffZoneOpen`、既定 `false`）に出す。集計の実体は `plCounts(ds)` ひとつで、`staffZoneCounts()` はその別名。`updateStaffZoneBadge(ds)` が `#staffz-badge-staff` / `#staffz-badge-unassigned` だけを差し替える。
- **スマホのドラッグは長押し（250ms）で開始する。** `touchstart` で即ドラッグ状態に入ると、以降の `touchmove` を `preventDefault` するせいでチップの上から始めたスワイプがページスクロールにならず、指を離した枠へその人が移動してしまう（配置盤は面積の大半がチップなので誤操作が起きやすい）。長押しが成立する前に8px以上動いたらスクロールとみなしてドラッグ候補を捨てる。
- **配置ボード**：`renderPlacementBoard` は `renderPlacementBoardV2(ds, dat)` を描く（旧配置盤と切り替え `plBoardV2`/`ce2_plv2` は 2026-11-30 に撤去）。左＝CE担当枠（`getDutyCfg` の1枠1行＋フリー枠）、右＝HD役割（`HD_DAY_CODES` の1役割1行＋準夜の見出し「＋追加」と居る人）、下に共通の控え（未割当・余剰・`PL_ZONES`）。スマホでも2列のまま。**書き込みは `pl2Apply(ds, name, spec, other)` だけを通す**——`other`（行き先に居る人）がいれば、その人は `pl2SpecOf(plSpot(動かす人))`＝動かした人の元の場所へ移る（入れ替えの規則はこれ1つ。CE⇄HD・控えも同じ）。中身は `plClearSpot` で2人とも外してから `pl2Put` で入れ、保存・ログ・「取り消す」付きトーストは1回。操作は `bindPlacementV2(wrap)`：タップ2回（`_pl2Pick`）、スマホの横スワイプ（横に払い始めると名前札 `.pl2-ghost` が指に付き、離した所の行・控え（`[data-t]`、`elementFromPoint` で離した座標から引き直す）へ `pl2Apply`＝人がいれば入れ替え。何もない所で `PL2_SWIPE_PX`＝60px 以上動いていれば `cross:true` で反対側が行き先・「余剰へ」ボタン。画面の上下端では自動スクロール。左端 `PL2_EDGE_PX` は iPhone の戻るに譲る。縦に先に動いたらスクロール）、PCのドラッグ。⋯・受け取る・＋追加・取り込み直しは `[data-pl-act]` のまま `bindPlacementDnD` が処理する。HD担当表の「役割を編集」ボタンは出さない（`hdRosterEditBtnHTML`。人を動かす場所をボードに集めたため）。旧配置盤は 2026-11-30 に撤去した
- 監査ログは `plMove`（`人員配置変更`）・`plOffer`/`plCancelOffer`/`plAccept`（`応援の提供`／`取り下げ`／`受け取り`）・`plAddPerson`/`plRemovePerson`（`名簿に追加`／`名簿から除外`）・`plResync`（`勤務表から取り込み直し`）が書く。
- **「休」は人員配置の休み枠と連動する（2026-10-19〜）。** HD担当表の「休」（`dat.hdAbsent[氏名]`）と CE担当カードの「休」（`dat.dutyAbsent[枠ID]`、人が居れば値はその氏名。付け外しは担当カードのポップアップの「休み」、処理は `dutyAbsentApply`）を付けると、`absentSet` がその人を休み枠（`{kind:'zone', zone:'off'}`）へ `plMove` で移し、元の持ち場を `dat.offFrom[氏名]`（`{kind:'duty', slot}` か `{kind:'hdrole', role}`）に覚える。外すと `absentRestore` が、まだ休み枠に居るときだけ元の持ち場へ戻す——元の枠に別の人が入っていれば CE は未割当・HD は控え（HD余剰）へ戻して知らせる。休みの人は HD担当表の「🏖️ 休み」の行（`hdAbsentOffRows`）と CE担当カードの「（休：氏名）」に残るので、そこから外せる。**`plMove` は休み枠以外へ動かしたときに `absentClearMarks` で印を片付ける**（配置盤で手で戻したときに印だけ残らないように）。担当枠に別の人を入れたときは、その枠に残っていた前の人の「休」表示だけを外す（前の人は休み枠に居たまま）。以前は見た目の印だけで、配置・件数には影響しなかった。
- **配置盤は主観で中身を変えない。** `_viewMode` が効くのは「自分側の列を先に並べる」ことだけ（スマホでは自分側が上に来る）。CE主観・HD主観で別の画面を作らないこと——CE/HDの双子関数がこれ以上増えるのを避けるため、`renderPlacementBoard` は1つしかない。
- **担当表・マイ担当・担当表CSVの状態表示（CE未振分・CE余剰・ゾーン・HD（未振り分け）・HD応援）は `plPlaceLabel` が唯一の入口。** 呼び出し側は日ごとに `plPeople(ds)` を1回取って渡す。OC専用（`base:'oc'`）は未振分にしない。

### HD主観モード（`_viewMode`）

`_viewMode`（`'ce'|'hd'`）は端末ローカル設定（localStorage `ce2_viewmode`、`getViewMode()`/`setViewMode(m)`/`toggleViewMode()`）で、`D`には入れずログアウトでもリセットしない。トップバーの `#mode-toggle` ボタン（`updateModeToggleBtn()` が絵文字とラベル・`.hd-on`クラスを付け替え）で切り替える。`renderPage(ds)` は冒頭で `if(_viewMode==='hd'){ renderPageHD(ds); return; }` と分岐する。

`renderPageHD(ds)` はCE版と別の日ページビルダー。並び順は **ヘッダー・通知 → イベント → 血液浄化 → 人員配置管理 → HD担当表 → CE担当表（読み取り専用） → 進捗バー → HDチェックリスト → 申し送り**。人員配置管理を上部へ移し、HD担当表と血液浄化の表示順も保つ。HD担当表は空の入れ物 `<div id="hd-roster-box" data-ds data-variant="hd">` を置くだけで、中身は `refreshHdRoster(ds)` が描く（`renderPlacementBoard` を呼ぶたびに自動で最新化される）。人員配置管理は `renderPlacementBoard` をCEとそのまま共有し、申し送りは `dat.hdMemos` に保存してCEの `dat.memos` と分ける。**`#dg`/`#pool-chips`/`#ops-grid` は絶対に作らない**（`buildDG`はnullチェックが無くこれらのidが無い状態で呼ぶと例外になるため、呼ばない。`buildOPS`はnullガード付きなので将来的にHD側で使うこと自体は可能）。CE専用の`#dcl`/`#wcl`（`buildCL`が対象、nullガード無し）とは別に、HD版の`#hdcl`/`#hdwcl`は`buildHdCL`が冒頭で`if(!el) return;`する独自実装なので作ってよい。

`dat.hdDuty = { overrides: {...} }` は**旧フィールド**（`plDerive()` が読み出し時にだけ吸収する。上記「人員配置管理（配置盤）」節）——現在のHD担当表の編集はすべて台帳（`dat.placement`）を `hdRosterMove`/`plMove` 経由で直接動かすので、新規には書き込まれない。`dat.hdNotes = { 実効氏名: 'テキスト' }` — 担当表の備考（スタッフのポップアップで入れ、名前の横に出す。`saveDPage(ds)`）。`dat.hdAbsent = { 実効氏名: true }` — スタッフのポップアップの「休み」（画面の表記は「休」。「欠勤」は語気が強いので2026-10に改めた。CE担当カードの `dat.dutyAbsent` も同じ表記。データ名・クラス名の `absent` はそのまま。`hdIsAbsent(dat, name)`、`can('duty')`、`saveDPage(ds)`）。役割を持つ人は休み枠へ移る（下記「「休」は人員配置の休み枠と連動する」）。準夜のように同じ役割を複数人で持つので、役割ではなく氏名で持つ。表では付いた行だけ赤く、名前の横に「休」の印を出す。`buildHdRoster(ds)`は`hdShiftWorkers(ds)`（台帳から作る実効HD勤務者一覧。HD担当表と余剰人員パネルの両方がこの1関数を共通の入口にする）を`HD_DAY_CODES`順にソートして返す。

**HD担当表のスタッフのポップアップ（`openHdStaffModal(ds, 氏名)` / `hdStaffApply`、2026-11-23）**：通常表示の行は「役割｜スタッフ」の2列で、スタッフの欄は名前のボタン（`.hdr-staff-btn`）1つ。中に名前・印（🛏病棟・🩺CEから・休・📘説明）・備考の文字（`.hdr-note-tx`、折り返して全文）・兼務の行（`coRowInnerHTML` を `locked` で）を並べる。押すとポップアップで休み・病棟の印・兼務・備考を直し、**「決定」で一度に書く**（「やめる」なら何も変えない）。書くときは `D.pages[ds]` を読み直し、開いたときから変えた項目だけを当てる。休みの付け外しは従来どおり `absentSet`／`absentRestore`（＝`plMove`）。担当のロックや災害モードで編集できない人には見るだけで開く。ヘルプの人には本院ヘルプへの説明（`openHnEduModal`）を開くボタン。備考は外部のメールにも紙にも出さない——**印刷では `.hdr-note-tx` を伏せる**（以前の「備考の列を `td:last-child` で隠す」規則は列が無くなったので外した。戻すとスタッフの列が消える）。行に入力欄・チェック・「＋兼務」は置かない（表が散らかるため、本人）。「✏️ 役割を編集」の表にも備考欄は無い。CE担当カードも同じ作りに揃えた（2026-11-26、次の段落）。

**CE担当カードのポップアップ（`openDutyCardModal(ds, 枠ID)` / `dutyCardApply`、2026-11-26）**：`buildDutyCard` は `<select>`・入力欄・「休」のチェックを持たず、見出し（☰・アイコン・枠名・「（休：氏名）」）＋名前のボタン（`.dc-staff-btn`）1つ＋☕休憩（`brkBtnHTML`。ボタンの外）だけを描く。ボタンの中は 担当者名（未割当は薄字）・印（`.dc-mk`：休／フリー以外の役割／📞PHS）・済んだ業務チェック（`✓…`）・兼務の行（`coDutyRowHTML(…, true)`＝表示だけ）・備考の文字（印刷にも出る。HDの備考と違い紙に出す）。押すとポップアップで 担当者・休み・役割（`d.freeRole` の枠だけ）・業務のチェック・PHS（`show_phs` が偽なら無し、`can('phs')` が無ければ無効）・兼務・備考をまとめて直し、**「決定」で一度に書く**（「やめる」なら何も変えない）。`.dc.lc`（ロック中。`pointer-events:none`）でも `.dc.lc .dc-staff-btn{pointer-events:auto}` で見るだけの画面は開ける。
- **開いたときの値 `o` から変わった項目だけ**を、決定のとき `D.pages[ds]` を読み直して当てる（`dutyCardApply`）。役割・業務チェック・PHS・備考・兼務はページに書くだけで、担当者の変更（`dutyAssign`＝`plMove`／クリア）と休み（`dutyAbsentApply`＝`absentSet`／`absentRestore`）が保存まで行う。**順番は 担当者 → 休み**（休みは新しい担当者に対して付ける）。何も変えていなければ保存しない。
- 保存先は以前と同じ（`dutyRoles`／`dutyChecks`／`phsNums`／`dutyNotes`）。**自由記述の役割と備考は同じ `dutyNotes[枠ID]`**（昔からの作り）なので、ポップアップでは1つの値として持ち、役割が自由記述のときは入力欄を役割側に出し備考欄を隠す（切り替えると値を写す）。カードでも自由記述の文字は役割の印として出し、備考の文字としては重ねて出さない。業務チェックの組み立ては `dutyCardChecks`（前日PSG装着があれば `slot_ward` に PSG取り外しを足し、記録が無いうちは既定ON。カードとポップアップで共用）、担当者の選択肢は `dutyCardWhoOptsHTML`。
- **兼務はいまの担当者に付く印**：ポップアップの兼務欄は開いたときの担当者（`o.who`）のぶん（`coPickItems`／`coPickButtonsHTML`／`coApplyPicks` を HD と共用）。担当者を変えたときは兼務の選択を受け付けず（反映もしない）、決定のあとにもう一度開いて付けてもらう。担当者が空のときは兼務欄を出さない。災害モードでは付けられない（HD と同じ）。`openCoPick`（旧・兼務の小窓）は呼び出し元が無くなった（`coRowInnerHTML` を `locked:false` で呼ぶ経路が残っているだけ）。
- **備考は `#main` の外なので `initPHIGuard` が効かない**——決定のとき、変えた備考と PHS の自由記述だけ `phiGuardText` に通す。災害モードでも担当・備考・PHS・業務チェックは今までどおり編集できる（`can('duty')` は真）。
- 古い `dcExpandField`（備考・PHS の「＋」折りたたみ）は削除した（`expandField` は症例行の備考が使うので残す）。

**遅出（`遅1`・`遅2`）**：`HD_DAY_CODES` の末尾にある役割。勤務表の表記 `分遅1`・`分遅2` は `hdCodeNorm()`（`HD_SHIFT_ALIAS`）で変換する。本院の遅出 `本遅` は別物。毎日は置かないので `HD_OPTIONAL_CODES` に入れ、配置ボードの「空き」に数えない。勤務時間は `hdShiftTimeLabel(code)` が唯一の入口で、担当表の役割欄（`hdRoleCellHTML`）とマイ担当に出す。編集はマスタの `renderHdShiftTimes()`（`mst`、HD主観）。

**HD担当表の役割編集（`#hd-roster-box` / `refreshHdRoster`）**：HD日ページの「🩸 HD担当表」とCE日ページの相互参照は、同じ入れ物・同じ関数群で描く1つの共通部品——CE/HDの双子関数を増やさない方針の延長で、以前あった読み取り専用の `hdRosterRefHTML`（CE日ページ用）は廃止し、**CE日ページからも編集できる**ようにした（同じ日の同じ現場なので、どちらの主観からでも動かせてよい、という判断）。
- 安定要素 `<div id="hd-roster-box" data-ds data-variant="hd"|"ce">` の中身は `refreshHdRoster(ds)` が作る（`hdRosterBoxHTML`→`hdRosterTableHTML`→通常表示 `hdRosterNormalTableHTML` / 編集表示 `hdRosterEditTableHTML`）。**`renderPlacementBoard(ds,...)` が早期returnより前で必ず `refreshHdRoster(ds)` を呼ぶ** ので、`plMove`/`plOffer`/`plCancelOffer`/`plAccept`/`plEditMemo`/名簿の増減/`plResync` のどの経路を通っても、同じ画面のHD担当表が自動で揃う——個々の呼び出し側が更新を意識する必要はない。`renderPageHD`/`renderPage` は入れ物を置いた直後にも1回 `refreshHdRoster(ds)` を呼ぶ（`renderPlacementBoard` までの間に空のまま描画される瞬間を作らないため。二重に呼んでも軽い）。
- **通常表示**は居る人の行だけ（役割なしは「—」）。**編集モード**（`✏️ 役割を編集`、`can('duty')` のときだけ、モジュール変数 `_hdRosterEdit`＝編集中の `ds`、非永続）は日勤 `HD_DAY_CODES` の8行を必ず出し（空きは点線）、準夜は居る人＋追加行、役割なし・HD余剰の人は下の「控え」枠にまとめる。操作は「名前をタップ→役割をタップ」（`_hdRosterPick` で選択状態を保持）と「長押しドラッグ」（配置盤 `bindPlacementDnD` と同じ250ms・8pxスロップの規則を `hdRosterBindEvents` 内に独立実装——配置盤のコード自体は共通化しない）の両方に対応。**別の日を開くと編集は自然に解除される**——`refreshHdRoster(ds)` が、いま開こうとしている `ds` が `_hdRosterEdit` と違えば冒頭でリセットする。
- 確定は必ず `hdRosterMove(ds,name,spec)` を通す（`plMove` を直接呼ばない）。日勤の役割に人が居れば `hdRoleOccupant(ds,role,except)` で1対1の入れ替え（`spec.with`）になり、取り消し付きトーストを出す。
- **編集ボタン（`hdRosterEditBtnHTML`）は見出し（`.st`／`.staffz-hd`）ではなく、表の最初の区切り行（通常は🔵 日勤。表が空なら「勤務表データがありません」の文言の横）の右端に置く**（`hdRosterGroupRowHTML`）。CE日ページ側（`variant='ce'`）は `.staffz` 折りたたみシェルを流用し、対象0件でも**編集中なら見出しごと出す**（全員を控えへ移した瞬間にセクションが消えて編集に戻れなくなるのを防ぐため）。編集ボタンは表の中にあるため折りたたみを閉じている間は見えないが、`hdRosterToggleEdit` は念のため非編集→編集に入る瞬間に `_hdRefOpen` を強制的に開く（閉じたままだと `#hd-ref-body` が `display:none` で編集モードに入っても何も見えないため）。
- 印刷は編集用要素（`.hdr-hint`/`.hdr-tray`/`.hdr-edit-btn`/`.hdr-add`/`.hdr-empty-row`）をCSSで非表示にし、居る人の行だけが残る通常表示に近い紙面になる。備考は `.hdr-note-tx` だけを外す。スタッフ名を含む最終列を隠さない。

**血液浄化の実施件数（`dat.hdCount`）**：その日に実施した血液浄化の回数を区分ごとに数える（スタッフ数ではない）。保存キーは従来どおり `{ day, night, bw, ward }`（`day` の表示名は「日中透析室」）＋ `sp`（特殊治療名の配列、`D.hdTreatments`から選ぶ。**配列の長さがそのまま件数**）。読み取りは必ず `hdCountN(v)`／`hdCountSpArr(dat)` を経由し、`sp`を書き換える前には`hdCountEnsureSpArr(dat)`で実配列へ正規化する。各 `sp` 行は `{id,n,staff,edu}`。旧文字列・旧オブジェクトは読み出し時に `hdSpNorm` で正規化し、安定IDがない既存行は編集時にIDを付けて保存する。保存は`saveDPage(ds)`で、編集中は入力ごとに全体を再描画せず `.hdash-total b` の合計だけ差し替えてフォーカスを保つ。**特殊治療名の追加・変更・削除は今日または未来日のみメール通知候補**。管理者はHDモードの各種マスタで送信を有効にし、登録ユーザーから複数の宛先を選ぶ。EmailJS設定は既存の`D.emailjsCfg`を共有し、送信先設定は同プロパティ内の`hdTreatNotify`に保存する（新しいトップレベルD項目ではない）。メールの件名・本文は管理者がマスタで編集でき（`hdTreatNotify.subject`/`body`、未設定・初期文面と同じなら保存せず `HD_TREAT_MAIL_DEF_*` を読むときに補う）、`hdTreatMailCompose(ev, ds)` が `{日付}{治療内容}{操作}{URL}` を差し込む。治療名は2026-09-30に本人の依頼で載せるようにした（ログの `from`/`to` に記録時の治療名を残し、削除後も送れるようにしている）。**職員名は差し込めるようにしないこと**（外部のメールに載るため）。ページ内の`hdTreatMailLog`に保存確認・宛先別の送信結果を残す。送信経路は保存ACK後の編集操作だけで、Firebaseリスナーや再描画からは送らない。送信結果が不明なら自動再送しない。プレビューは模擬結果だけを記録し、実メールは送らない。

**緊急透析（時間外、`dat.hdCount.em`）**：血液浄化の欄の「🚑 緊急」。1件＝`{id, place:'room'|'ward'|'icu'|'other', start, end, staff[], note}`（場所は `HD_EM_PLACES`）。読み出しは必ず `hdEmArr(dat)`、件数は `hdEmCount(dat)`（空行は `hdEmFilled` で除く）、書き込みは `hdEmEnsureArr(dat)` で行を ID で引き直す。**血液浄化の合計に足す**（準夜・病棟などの内数にしない＝二重に数えない、2026-11-09 本人）。日付をまたぐ対応は始まった日に1件、長さは `hdEmMin(it)`（終了＜開始なら24時間足す）。時刻・場所の変更ではパネルを描き直さない（PCの時刻欄は打ち込み途中でも change が来るため）。翌日の出勤ルールはCEのオンコールと同じ（2026-11-09 本人）：終了を入れると `notifyHdEmRule` が知らせ、翌日のHD連絡表の上に管理者向けの帯（`hdEmAlertFor(ds)`、判定は `calcOcNextDayRule`、「確認済み」は `dat.hdEmAlertSeen`）。HD集計・CSVに「緊急」の列と場所別・時間の合計。編集権限は血液浄化と同じ `ops`。

**病棟タンク（`dat.hdCount.wt`、2026-11-19）**：病棟タイルは入力欄ではなくボタンで、押すと下に「🛏 病棟透析」「🧪 検体採取」の2つの枠が開く（`_hdCountOpen='wt'`。用途は追加ボタンで決まり、行の中では切り替えない。番号は用途ごとに `hdWtNoLabel`＝「1件目」「検体1」——検体は透析の件数ではないため、2026-11-23 本人）。1件＝`{id, tank:'1'|'2'|'', use:'hd'|'smp', staff[]}`（`hdWtNorm`、読み出しは `hdWtArr`、書き込みは `hdWtEnsureArr` で行を ID で引き直す）。**病棟の件数は必ず `hdWardN(dat)` を通す**——行があれば `use:'hd'`（病棟透析）の行の数、無い以前の日は手入力の `hdCount.ward`（書き換えない）。検体採取（`hdWtSmpN`）は血液浄化の合計に入れず、タイルに「＋検体N」。`hdCountTotal`・HD集計・CSV はすべて `hdWardN`。HD集計には `hdWtSumHTML(rows)`（タンクごとの件数・用途別・最後に使った日・1件ずつの一覧）と日別表の「タンクNo1／No2」列、CSV に「タンクNo1・タンクNo2・検体採取」。編集は血液浄化と同じ `ops`。

**病棟透析に行く人の印（`dat.wardGo = {氏名:true}`、2026-11-19）**：役割は動かさず、HD担当表の名前の横に「🛏病棟」（`.hdr-mk.ward`）、配置ボードの名札に `.pl2-mk.ward` を出すだけ（🏥は本院の印に使っているので別の絵）。付け外しはHD担当表のスタッフのポップアップ（`openHdStaffModal`）の「🛏 病棟透析に行く」。権限は `can('duty')`、保存は `saveDPage`。災害モードでは付けない（`OF_REC_FIELDS` に無い）。

**休憩（CE、`dat.brk = {氏名:{t:'HH:MM', by, ts}}`、2026-11-19）**：担当カードの担当者の下の☕（`brkBtnHTML(ds, dat, 氏名)`／`brkToggle(btn)`）。誰でも押せ、押した時刻が「☕ 12:05〜」とその日ずっと出る（終わりは記録しない）。押せるのは今日の連絡表だけ、もう一度押すと確認のうえ取り消す。押した人は `by` とログに残す。災害モードでは記録しない。HDの休憩は未実装（CEで使ってから決める）。管理者はマスタの「☕ 休憩ボタン」（`renderFeatCfg`／`setFeat`、`D.featCfg.brk`、`DATA_WRITE_PERM` に載せない＝管理者だけ）で出す／出さないを切り替えられ、出さないときは記録済みの時刻も表示しない（`featOn('brk')`）。

**血液浄化はタイルを直接押して直す（2026-11-16）**：「✏️ 編集」ボタンは廃止。日中透析室・準夜・BW・病棟はタイルの数字がそのまま入力欄（`.hdash-n-in`、見た目は表示と同じ。鉛筆の目印は付けない（2026-11-16 本人）。数字以外は除く・全角数字は半角に）で、保存は従来の `data-hdcnt-field` の処理（600ms 間引き）。特殊・緊急のタイルを押すと、その区分の行だけがタイルの下に開く（`_hdCountOpen` ＝ `''|'sp'|'em'`、`data-action="hdcnt-open"`）。ロック中（`ops`）は押せない。

**兼務（`dat.coDuty`、2026-11-16）**：`{ce: {担当枠id: [氏名]}, hd: {役割コード: [氏名]}}`。**付けるのは本人の持ち場から**（2026-11-18 作り替え。例：病棟外回りの人に急なカテ→病棟外回りのカードからカテを選ぶ）：CE・HDとも担当カード／担当表のスタッフのポップアップ（`openDutyCardModal`／`openHdStaffModal`）の「🤝 兼務」で（候補は `coPickItems`、書き込みは `coApplyPicks` を共用。カードの表示は `coDutyRowHTML(…, true)` で付け外しのボタンは出さない。旧・CEの小窓 `openCoPick` は呼び出し元が無くなった）、CEの担当枠とHDの役割の両方（2026-11-23 本人：CEとHDをまたいだ兼務もある）から自分の持ち場（`coMainKey`）以外を選ぶ。反対側の担当は「HD A1」「CE カテ」のように側を付けて出す（`coMineAll`／`coPickLabel`／`coMainLabelAny`）。CEの候補はその日のカードに限らず**担当枠マスタ全部**（`coCeKeys`：その日に同じ名前のカードがあればそのid、無ければマスタのid）。カードのidは日ごとに振り直されるので、兼ねられた側の表示（`coDutyOfLabel`）と選択済みの判定は名前で照合し、保存はその人の兼務を一度すべて外してから付け直す。表示は `coRowInnerHTML` 1つで、本人のカードに「🤝 兼務：カテ」、兼ねられた側のカードに「🤝 ○○（病棟外回り）が兼務」。帯・お知らせは出さない（カードの中で完結させる、本人判断）。保存の形は以前のまま。**印だけ**で、`dat.placement`・`dat.duties`・人数・公平性・未割当には一切入れない（配置の「1人1か所」を崩さないため）。マイ担当には「（兼務）」で出す（`coDutyOf`）。権限は `can('duty')`、保存は `saveDPage(ds)`。災害モードでは付けさせない（`coDuty` は `OF_REC_FIELDS` に無く、復旧後の取り込みで消えるため）。

**HD集計（`renderHdSummary()`）**：`dat.hdCount`の期間集計。📈 集計タブ（`pane-sum`）の `subpane-hd` にCE集計・OC集計と並べて置く。**主観でもパーミッションでも出し分けない**——集計は「どちらの目で見るか」に依らない事実なので、CE主観からもHD集計が見える（逆も同様）。集計の骨格は`renderOCSummary()`と同型（`sumRange()`/`sumDsList()`/`sumCtlHTML('hd')`/`sumMonthKeys()`を共有、グラフ無し）。詳細は Summary Period 節を参照。

**HDモードのタブ構成**：**タブの並び自体は主観で変わらない**（予定 / 担当表 / 集計 / タスク / 資料、＋管理者専用タブ）。主観で切り替わるのは担当表タブの中のサブタブだけで、`updateTabVisibility()` が HD主観で `subtab-at`（CE担当表）と `subtab-fair`（公平性）を隠す。管理者専用タブはHD主観でも管理者には出したままにする（モード切替はボタン1回なので締め出さない）。マスタタブ（`master`）はタブ自体は両モードで出し、**中身のセクションを `data-mode` で出し分ける**（pane-master Section Gating 節を参照）——HD主観ではHD共通業務・HD曜日別業務・HD特殊治療マスタと、CE/HD共通の設置部署マスタだけが残る。

**マイ担当（`renderMySchedule`）は担当表と同じ表示月（`asY`/`asM`）の1か月だけを出す。** 以前は「当月1日〜今日+30日」の固定窓で、月ナビ（`‹ ›`）を動かしても中身が変わらず常に2か月ぶんが混ざっていた。`asPrevM()`/`asNextM()` は `#subpane-my` が表示中なら `renderMySchedule()` を呼び直す。表示対象のスタッフは `_mySchedName`（非永続、ログアウトで破棄）にキャッシュし、「変更」ボタンは `_mySchedPick=true` を立てて選択画面を強制表示する — このフラグが無いと、アカウントが自分のスタッフ名に紐づいている人（＝ほぼ全員）は `_mySchedName` を空にしても即座に自分へ再解決され、ボタンが無反応に見える。

**マイ担当（`renderMySchedule`）はHDの役割も出す**：CE担当枠（`getDutyCfg`＋`dat.duties`）とスケジュールブロックに加えて、`buildHdRoster(ds)` から自分の行のシフトコード（M・A1・準夜等）を `🩸 ` 付きで並べる。**`_viewMode` で分岐させない** — その人がその日HD勤務かどうかは主観と無関係な事実で、HD勤務が無い人は `getShiftForDay(ds).hd` に載らず何も出ない。`buildHdRoster` 経由なので台帳（`hdRosterMove`/`plMove`）での役割変更もそのまま反映される。

**CE⇄HD 相互参照**：同じ日の同じ現場を別主観で見ているだけなので、相手側の割り当ては見えるべき、という方針。`ceRosterRefHTML(ds,dat)` がHD日ページに「🩺 CE担当表」（`getDutyCfg`＋`dat.duties`、枠の色は`dutyColorFor(slot)`）を出す——こちらは今も**`<select>`を使わない読み取り専用のテキスト表示**で、編集はCE主観の担当カードで行う。折りたたみの外枠は人員配置管理と同じ`.staffz`シェルを流用（新規CSS不要・見た目も揃う）、開閉は`_ceRefOpen`（非永続、既定は閉じる）。対象が0件のときは見出しごと出さない。印刷CSSでは`#ce-ref-body`を`#staffz-body`と同様に強制表示する。CE日ページに出す「🩸 HD担当表」は**読み取り専用ではなくなった**——上記「HD担当表の役割編集」節の `#hd-roster-box`（`variant='ce'`）そのもので、開閉は同じく`_hdRefOpen`/`#hd-ref-arrow`/`#hd-ref-body`を使うが、中身の描画・編集イベントは `hdRosterRefHTML` ではなく `refreshHdRoster(ds)` が担う。

**カレンダーの完了ドットは主観に追従する**：`renderCal()` の日セル判定は `pctForView(ds)`（`_viewMode==='hd' ? getHdPct : getPct`）を通す。HD勤務者にCEの未完了を見せても意味が無いため。`setViewMode` と `updHdProg` の両方が `renderCal()` を呼んで塗り直す。**担当表（`renderAT`）はCE専用画面なので `getPct` のまま**——ここを `pctForView` にすると、HD主観で担当表を開いたときに日付セルの色だけHD基準になってしまう。

**申し送りセクションのマークアップは `memoSectionHTML(ds, mlk)` に集約**：CE版とHD版はそれぞれ `dat.memos` / `dat.hdMemos` を使うが、入力・注意書き・一覧UIは同じ関数で描く。とくに患者情報を書かせないための注意書き（`.memo-notice`）が2箇所にあると、片方だけ文面を直したときにもう一方の主観に古い注意書きが残る。**患者安全に関わる文言なので複製を戻さないこと。**

**未返却タブレットの台数は `tabletUnreturnedCount(ds, mode)` が唯一の集計元**：ヘッダーバッジ・CE日ページ・HD日ページが同じ数を出し、CE/HD台帳を混ぜない。返却判定は `tabletIsReturned(l)` に統一し、新規記録は `returned:false`、返却時は `returned:true` を明示する。旧記録は返却日・返却者・時刻を使って互換判定するため、午前0時の返却も未返却に戻らない。

**貸出・返却の日付規則**：新規貸出は今日の連絡表だけで許可する。過去・未来ページからは理由と「今日の連絡表へ」を表示し、今日のページが無い場合は作成権限のある既存導線で利用者が作る。モーダル開始時・保存直前・PHI確認後に権限、日付、CE/HDモードを再確認する。貸出中記録は貸出日のページに保持し、`tabletCarryOver(ds, mode)` と `tabletReturnedHere(ds, mode)` は保存済みページ全体を走査する（7日制限なし）。同一タブレットの未返却記録がある間は再貸出できず、保存直前にも確認する。返却日は今日が初期値で、貸出日から今日までの後追い入力が可能。未来日・貸出前の返却日時は拒否する。日付をまたいで開いたモーダルは保存せず、再入力を促す。

**申し送り・スケジュール・イベントのCE/HD分離**（掲示板は2026-11-16に1つにまとめた。下の「掲示板のカテゴリ」節）：どれも「読む相手が違う」ため分ける。関数は複製せず、主観で切り替えるアクセサ1組で扱う（`dat.checks`のような添字の共有規約が無いので複製が不要）。

| 対象 | CE | HD | アクセサ |
|---|---|---|---|
| 申し送り | `dat.memos` | `dat.hdMemos` | `memoKey()` / `memosOf(dat)` / `ensureMemos(dat)` |
| スケジュール（撤去済み・データだけ） | `dat.schedule` | `dat.hdSchedule` | 画面からは使わない（2026-11-30） |
| タブレット台帳 | `D.tablets` / `dat.tabletLogs` | `D.hdTablets` / `dat.hdTabletLogs` | `tabletMaster()` / `tabletLogsOf(dat)` / `ensureTabletLogs(dat)` |

- **`hdMemos`／`hdSchedule` が無い既存データは全てCE扱い**になるので、移行処理は不要。
- **読み取りは `*Of`、要素を足し引きするときは `ensure*` を使う。** `memosOf`/`schedOf` は `normArr` を通すため、Firebaseがオブジェクト形状で返したときには**正規化した別配列**を返す。その戻り値に対して `splice`/`push` しても元データは変わらないので、削除が効かない・移動すると移動元に残って二重になる、という形で壊れる（`delMemo`/`moveMemo` で実際に起きていた）。`ensure*` は `dat[k]` を実配列に置き換えてからその実体を返すので、破壊的操作はこちらを通すこと。
- **`*Of` / `ensure*` アクセサは必ず `normArr(v)` を通す。** Firebaseは疎な配列をオブジェクトとして返すことがあり（`ensureStaffZone` で実害が出たのと同じ罠）、`Array.isArray` だけで判定して空配列に差し替えると**既存データを破壊する**。以前のタイムラインは開くたびに `ensureSched` を呼んでいたため、その日のスケジュールが消える事故になる。
- **`schedImportDuties`（🔄 業務割当から取込）はCE専用。** 取り込み元の `dat.duties`/`getDutyCfg` がCEのデータなので、HD主観ではボタンを出さず実行側でも弾く（通すとCEの担当枠が `hdSchedule` に流れ込む）。
- スケジュールのパネルは同じモーダルが主観で別スレッドを映すので、**見出しに主観を出す**（`🩺 CE|🩸 HD …のスケジュール`）。

**掲示板のカテゴリ（`D.boardCats`、2026-11-16）**：掲示板はCE/HDで1つ（どちらの主観でも全投稿が見える）。代わりにカテゴリで分ける。元は Excel「CE長期申し送り」のシート名。
- マスタは `D.boardCats = [{id:'bc_…', n:名前}]`（マスタ「🔔 通知・連絡」の「📢 掲示板のカテゴリ」、`mst`）。読み出しは `boardCats()`（空なら `DEF_BOARD_CATS` の5つ＝透析／呼吸器・HOT・6MW・PSG／オペ室／カテ室／その他。**D は読むだけで書かない**——読むたびに埋めると権限の無い職員の保存に毎回混ざる）、書き換えは `boardCatsForWrite()` で取ってから `saveD()`。
- 投稿はカテゴリを**固定ID** `p.cat` で持つ（改名が過去の投稿にも効く）。読むのは必ず `boardCatOf(p)`：`cat` が無い以前の投稿は `kind` で読み替える（HD発→`bc_hd`、それ以外→`bc_etc`）。マスタに無いIDは `''`＝未分類。**削除・改名で `/board` は書き換えない**。新しい投稿には `kind` を付けない。
- 投稿欄はカテゴリ必須（初期値なし、2026-11-16 本人）・件名 `p.title` は任意（40字）。絞り込みは カテゴリのチップ（`_boardCat`）→ 種類のタグ（`_boardFilter`）→ 検索（`_boardQ`、`boardPostMatches`）。新しい順に `BOARD_PAGE`（30）件ずつ（`_boardShowN`、絞り込みを変えたら `boardResetPage()`）。検索欄とチップは `#board-list` の外（`.brd-head`）にあり、検索欄は描き直さない。
- **Excel取り込み（`openBoardImpModal` / `parseBoardBook` / `doBoardImport`、管理者だけ）**：見出しに「申し送り内容」がある行を探し、日付／分類＝件名／申し送り内容＝本文／担当者＝投稿者名（アカウントと紐付けない）／備考＝`p.note`（本文の下の「追記」）。タグは `info`、`imp:true`、`impKey`（日付＋件名＋本文。同じものは二度入れない）。患者情報は**赤だけ**止める（氏名の判定は外す。本文に医師名・PHSが普通に入るため）。日付の無い行は確認画面で選んだときだけ直前の行の日付で入れる。取り込み分は未読に数えず既読記録も付けない（`boardUnreadCount`・`renderBoard`）、消せるのは管理者だけ。まとめて消すのは `boardImpRemoveAll()`。
- 既読の基準時刻は利用者ごと（`boardReadKey()`＝`ce2_boardread_{uid}`）。以前HD側に残した `ce2_boardread_hd_{uid}` も `getBoardReadTs()` が読んで新しい方を使う。**ログアウトで消さないこと**（`clearSensitiveLocalCache` の対象外。消すとログインのたびに全投稿が未読に戻る——10/19 に現場から指摘）。端末で初めてのときは投稿の既読記録 `reads/{uid}` の最新時刻から割り出す。
- **本番で管理者以外がカテゴリを編集するには `database.rules.json` の `boardCats` の反映が必要**。
- **本分院の貸出返却の台帳（`D.lendBook`、2026-11-16）**：カテゴリのチップの右端「🔁 本分院貸出返却」（`_boardCat === '__lend'`）で、投稿の代わりに表（`lendBookHTML`、貸出中が上・返却済みは30件ずつ）を出し、投稿欄を隠す。カテゴリのマスタには入れない（固定）。1件＝`{dev, dir:'h2b'(本院→分院)|'b2h'(分院→本院), from, to?, by?, note?, ts, upd?, updBy?, imp?, impKey?}`、返却日が空なら貸出中（`lendOpen`）。**1件ずつ別キーで持ち、書き込みは `lendSave(id, rec)` だけ**（`saveDPaths([['lendBook', id]])`。配列にすると同時に書いた人の記録を消す）。記録・返却・修正は職員なら誰でも、削除と丸ごとの上書きは管理者とデベロッパだけ——**ルールで強制**している（`DATA_WRITE_PERM` の `'rec'`：`/data/lendBook` 自体の `.write` は管理者・デベロッパ、子 `$id` の `.write` は職員にも `newData.exists()` を条件に許し、`.validate` で形と長さを確かめる。validate.mjs が照合）。そのため**差分保存は `lendBook` も `pages` と同じく1件ずつの経路にする**（`syncSigMap`）——丸ごとの経路で送ると一般職員の保存が拒否される。機器名・備考は赤（氏名以外）だけ止める（`lendCheckText`）。チップの数は貸出中だけ（`lendOpenCount`）。`/data` の受信で開いていれば `refreshLendIfOpen()` が描き直す。Excel取り込みは見出しに「医療機器名」のあるシートを `parseLendSheet` が読み、`impKey`（貸出日＋機器名＋区分）で二重取り込みを防ぐ。`boardImpRemoveAll()` は台帳の取り込み分も消す。**本番で一般職員が記録するには `database.rules.json` の `lendBook` の反映が必要**。
- **横断検索と自動削除のメディア掃除は両スレッドを走査する** — 検索は「どこかに書いたはず」を探す機能なので主観に関係なくヒットさせ、掃除は片方だけだと添付がStorageに残り続けるため。
- **マイ担当（`renderMySchedule`）も両方のタイムテーブルを見る**（HD分は`🩸`付き）。自分の予定であることは主観と無関係なので。

**期間イベント（`D.evtRanges`）**：「＋ イベント追加」（`addEvtPrompt`、小窓）で「期間」を選ぶと、開いている日から終了日までの毎日に出る。読み出しは `evtRangesOn(ds)`（`skip` の日は除く）。連絡表では点線の枠、カレンダーは期間中の毎日に印、月の一覧には始まりの日（月をまたぐときは1日）だけ期間付きで出す。消すときは `openEvtRangeRemove(ds, rid)` で「この日だけ外す（`skip`）／この日で終わり（`to` を縮める）／期間ごと消す」。権限は1日のイベントと同じ `can('pg')`。

**イベントの時刻・スタッフ名（2026-11-16）**：その日だけのイベントは名前の文字列のまま、時刻と名前は別のマップ `dat.evtMeta = { fbSafeKey(名前): {s, e, t?:[{s,e}…], staff[]} }`（勤務表由来の `D.evts` にも付く）。**時間帯は複数持てる**（2026-12-11 本人、`EVT_TIMES_MAX`＝6）：2つ以上のときだけ `t` に全部を入れ、`s`・`e` には1つ目を残す（`t` を知らない以前の画面でも1つ目は出る）。読み出しは `evtMetaOf(...).times`、表示は `evtTimeLabel`（「9:00〜10:00・14:00〜15:00」）、小窓の時刻の行は `evtTimeRowHTML`。期間イベントはスタッフ名だけ（`r.staff`、毎日同じ時刻とは限らないため時刻は持たない）。読み出しは `evtMetaOf(dat, name)`、表示は `evtTimeLabel`（終了が空なら開始だけ）。追加と直すは同じ小窓 `addEvtPrompt(ds, edit)`（`edit`＝`{name}`／`{rid}`）。名前も直せる（2026-12-04 本人）：1日だけのイベントは `evtRename(ds, 旧, 新)` が `dat.events`／`D.evts` の同じ位置を書き換え、`evtKinds`・`evtMeta` のキーも移す（同じ日に同じ名前があれば止める＝`evtDayNames`）。期間イベントは名前・開始日・終了日を直せ、範囲外になった `skip` は捨てる。名前を変えたときだけ `phiGuardText` を通す。チップを押すと直す（`editEvt`／`editEvtRange`）。スタッフは名簿から選び、連絡表に出すだけ（マイ担当・通知には使わない）。`removeEvt` は `evtMeta` も片付ける。

**イベントはCE/HD共通で見せ、登録した側で色分けする**（`evtAreaHTML(ds,dat,allEvts)`／`evtKindOf(dat,name)`）。同じ日の同じ現場の予定なので両方から見えるべきだが、どちら発かは分かったほうがよい。出所は `dat.evtKinds = { fbSafeKey(イベント名):'hd' }` の**別マップ**で持つ——イベント本体は文字列の配列（`dat.events` / `D.evts[ym][day]`）で既存データが入っているため、形を変えずに横へ足せる。**印が無いものはCE扱い**（CE発＝橙・📅／HD発＝紫・🩸）。`removeEvt` は削除時に印も片付ける。

**人員配置管理は主観で中身を変えない（`renderPlacementBoard`）**：CE列とHD列を1枚に並べ、`_viewMode` は**並び順だけ**を変える（自分側を先に置くので、スマホでは自分側が上に来る）。以前は主観ごとに「上のチップ行」と「折りたたみのソースパネル」を入れ替えて出し分けていたが、同じものを2通りに描き分ける必要は無くなった。開閉（`#staffz-body` / `toggleStaffZone()` / `_staffZoneOpen`）と見出しバッジ（`#staffz-badge-staff` / `#staffz-badge-unassigned`）はCE/HDで共有する。**開閉の矢印は必ず`id`で引く**（`#staffz-arrow`/`#ce-ref-arrow`/`#hd-ref-arrow`）——HD日ページには`.staffz`シェルを流用したセクションが複数並ぶため、`querySelector('.staffz-arrow')`で先頭1つを取ると別セクションの矢印が反転して本体と食い違う。

> **⚠️ チェックリスト系の関数は CE/HD で共通化済み。CE版とHD版を新しく複製しないこと。**
> 中核の9組は `CL_CE` / `CL_HD` という**名前空間の記述子**を受け取る共通実装1本になっている。記述子は「読む `D` のキー・`dat` のキー・DOM id・ログ文言」を1組にまとめたもので、既存の関数名（`clStatus` / `hdClStatus` など）は**薄いラッパーとして残してある**ので、呼び出し側は今までどおり書ける。
>
> | 共通実装 | ラッパー（CE / HD） |
> |---|---|
> | `_clWdEntries(ns, ds)` | `wdEntriesForDate` / `hdWdEntriesForDate` |
> | `_clWdItems(ns, ds)` | `wdItemsForDate` / `hdWdItemsForDate` |
> | `_clWdOnceDoneOn(ns, ds, ent)` | `wdOnceDoneOn` / `hdWdOnceDoneOn` |
> | `_clRemapDly(ns, mapFn)` | `remapDlyChecks` / `remapHdDlyChecks` |
> | `_clRemapWd(ns, wdKey, oldArr, newArr)` | `remapWdChecks` / `remapHdWdChecks` |
> | `_clStatusNs(ns, ds)` | `clStatus` / `hdClStatus` |
> | `_clPct(ns, ds)` | `getPct` / `getHdPct` |
> | `_clMkCk(ns, ds, idx, task, dat, locked, it)` | `mkCk` / `mkHdCk` |
> | `_clUpdProg(ns, ds)` | `updProg` / `updHdProg` |
>
> **共通実装の中から別の共通実装を呼ぶときは、必ず `ns` を引き回すこと。** ここでラッパー（`wdItemsForDate` など）を呼ぶと、HD側からの呼び出しがCEのデータを読む——例外は出ず、CE主観で動作確認すると正常に見えるので、透析スタッフだけが壊れた記録に当たる。チェックリストは機器点検の記録なので、月次リセット絡み（`_clWdOnceDoneOn`）でズレると月末まで発覚しない。**新しくチェックリスト系の関数を足すときも、CE版/HD版を複製せず記述子を受け取る形で書くこと。**
>
> **`buildCL` / `buildHdCL` はあえて共通化していない。** 引数が違い（`(ds,dat,wtl,all,locked)` vs `(ds,dat,locked)`）、CE版は呼び出し側のnullガード前提・HD版は冒頭で `if(!el) return;` して `innerHTML=''` もする、という意図的な差があるため。統一すると呼び出し側（`renderPage`）まで巻き込む。
>
> **マスタ編集UIの双子（`renderHdDlyList` / `addHdDly` / `togHdWdWeek` / `renderHdWdlyList` / `renderHdTabletList` ほか約24組）も残してある。** 壊れても点検記録は消えず画面の見た目だけの問題であること、HD版は通知設定（🔔）を出さないなどの**意図的な差**があること、DOM構造とidがバラバラで記述子が肥大化することが理由。ここを共通化するなら、記述子にUI用のキーを足すのではなく、まず「意図的な差」を洗い出してからにすること。

**HDチェックリスト（`D.hdDly`/`D.hdWd` + `dat.hdChecks`）**：CE側（`D.dly`/`D.wd` + `dat.checks`、[Checklist Items & Week-of-Month Filtering](#checklist-items--week-of-month-filtering) 節を参照）とは名前空間もdat上のキーも完全に別。**`dat.checks`に相乗りしてはいけない** — `remapDlyChecks`/`remapWdChecks`は`D.dly.length`基準の固定オフセット規約に強く依存しており、HD項目をその末尾に継ぎ足す実装にするとCE側マスタを1回並べ替えるだけでHD側のチェックが全部ずれる／消える。別キーにすることで、CE側マスタ編集は`dat.checks`しか触らずHD側は自動的に無傷になる（逆も同様）。

- `wdText`/`dlyText`/`dlyNotif`/`itemRebuild`/`isDlyShownOnDate`/`wdWeeks`/`wdOnce`/`wdSubs`/`wdSid`/`newSid`/`nthWk`/`isLastWeek`/`wdApplies`/`wdSubProgress`/`renderSubPanel`は渡された項目オブジェクトだけを見る純粋な関数（`D.dly`/`D.wd`を直接参照しない）なので、CE版をそのままHD版にも使い回す。`renderSubPanel`が書く`dat.subChecks`と設置部署マスタ`D.wdDepts`もCE/HD共通——院内の部署は主観と無関係なため、ここだけは別マスタを持たない。
- HD版だけ新規に用意した関数：`hdWdEntriesForDate`/`hdWdItemsForDate`/`hdWdOnceDoneOn`（`wdOnceDoneOn`のHD版。`D.dly.length`→`D.hdDly.length`、`pg.checks`→`pg.hdChecks`、`wdItemsForDate`→`hdWdItemsForDate`の3点だけが違う）/`remapHdDlyChecks`/`remapHdWdChecks`（呼ぶタイミングもCE版と同じ非対称性を踏襲：dlyは変更の**前**、wdlyは変更の**後**）/`hdClStatus`/`getHdPct`/`buildHdCL(ds,dat,locked)`/`mkHdCk`/`updHdProg(ds)`（`updProg`のHD版。`#hd-pgf`/`#hd-pgt`/`#hd-pgp`を更新し、CE版と同じく`renderCal()`も呼ぶ）。
- `buildHdCL`は冒頭で`if(!el) return;`する（`#hdcl`/`#hdwcl`が無い状態で呼ばれても安全）ため、CE版`buildCL`と違い呼び出し側でのnullガードは不要。`renderPageHD`から無条件に呼ぶ。
- マスタ編集UI：`renderHdDlyList`/`addHdDly`/`rmHdDly`/`mvHdDly`/`editHdDly`/`togHdDlyDay`（共通業務）と`renderHdWdTabs`/`renderHdWdlyList`/`addHdWdly`/`rmHdWdly`/`mvHdWdly`/`editHdWdly`/`setHdWdWeeks`/`togHdWdWeek`/`togHdWdOnce`/`openHdWdSubsModal`/`saveHdWdSubs`（曜日別業務、選択中の曜日は`_hdSelWd`＝CE版`selWd`のHD版）。`pane-master`の`.sp`直下にCE版と同じ`data-perm="dm"`/`"wm"`の別セクションとして追加する（新規ロックIDは作らない）。**通知設定（🔔）の入力欄はCE版と違い出さない** — `itemRebuild`が`notif`キーを保持できる形状はCE版と揃えてあるが、実際に監視して通知を飛ばす`checkTimeNotifs`側のHD対応は別スコープのため、「設定したのに鳴らない」状態を画面に出さない判断。`confirmEditModal`の`state.type`に`'hdDly'`/`'hdWdly'`分岐を追加。
- `renderPageHD`は`buildHdCL(ds, dat, clk)`を呼ぶ（`clk = !can('cl')`、CE版と同じ`cl`ロックを流用）。チェックリストのラッパー`<div class="clg">`はCE版と**同じクラス名**を使う——`dashJump('.clg')`と`closeItems`の`{key:'checklist', sel:'.clg', ...}`が`#main`内を`querySelector`するだけの実装なので、クラス名さえ揃えれば新規分岐なしでHD日ページでも正しくジャンプ・消し込みバー連動する。
- `closeItems(ds)`の`checklist`カテゴリは`_viewMode`で分岐：HDモードは`hdClStatus(ds).undone`を数える（CE版の`clStatus`のままだとCE共通業務がHD日ページの消し込みバーに出てしまう）。`mine`判定もCE側「オペ/カテ担当枠が無い人だけ自分ごと」はHDに担当枠の概念自体が無いため意味を成さず、HDでは`!!self`（自分が特定できていれば自分ごと）に単純化する。`ope`/`cath`/`oc`の3カテゴリはHD主観では**丸ごと数えない**（`if (_viewMode === 'hd') return cats;` で打ち切る）。`dat.ops`/`dat.ocData`はCE・HDで**同じページオブジェクトを共有している**ので、分岐させないとHD日ページでCEの未了が数えられてしまい、しかもジャンプ先（`#ops-card-ope`/`.oc-card`）はHD日ページに存在しないため「→」も「▶次へ」も無反応になる（`dashJump`は要素が無いと黙って何もしない）。

### OPE / カテカード（buildOPS内）

`buildItemList(card, key, masterList, labelName, itemId, withTime, withOrder, withSup, withDept)` and `buildItemListTree(card, key, masterTree, labelName, itemId, withTime, withOrder, withSup)` build per-item rows inside an ops card.

- OPE card: `withTime=true, withOrder=false, withSup=true`
- カテ card: `withTime=true, withOrder=false`

**術式（種別）・入室時間・配置はポップアップで選ぶ（ツリー版 `buildItemListTree`）**: 症例行は `opsItemTitle(it, kind)` の1行（オペ＝中カテゴリ＋術式「腹腔鏡下胆嚢摘出術」、中カテゴリ「その他」は術式名だけ、カテ＝種別名だけ。**科は行に出さない**＝ポップアップの折りたたみ見出しにだけ使う）と入室時間 `opsItemTimeLabel(it)` を出すボタンで、押すと `openOpsPickerModal(opts)` が開く。
- 作りは使用物品の `openSupPickerModal` と同じ：開いた時点のマスタを複製して持ち、`onclick` には添字だけを渡す。科ごとの折りたたみ→中カテゴリの小見出し→術式ボタン（1つ選ぶ）、自由入力（科を選んでから名前）、入室時間（端末標準の `<input type="time" step="300">`＋「AMOC」「PMOC」の2ボタン。スマホは端末の時刻選択、PCは打ち込み・矢印キーで5分ずつ。**値は1分単位のまま保存し丸めない**——`step` はPCの矢印キーのためだけで、スマホの端末はこの指定を無視する。一度自前のリールにしたが、PCのマウスで回しにくく端末標準に戻した）、ロボットなら配置。入力中はポップアップ全体を描き直さず、`opsPickRefreshTime()` が上の欄・濃淡・AMOC/PMOCの選択表示だけを直す（全体を描き直すと入力中の端末のピッカーが閉じる）。触らなければ既存の値（7:07など）は変えない。入力欄の値は `opsTimeInputVal(h, m)` で2桁の `HH:MM` にそろえる（`9:05` のままでは入力欄が受け付けない）。
- **保存の形は変えていない**（`dept`/`cat`/`sel`、自由入力は `name:'__free__'`）。集計・CSV・`eduKey` は無改造で読める。決定は `opsPickApply()` が patch を作り（値が `null` のキーは消す＝`opsApplyPatch`）、**術式を選び直していなければ術式のキーには触れない**（入室時間だけ直したときに旧形式の行を書き換えないため）。自由入力も同じで、入力欄に打ち込むか科を選び直したとき（`freeTouched`、判定は `opsPickFreeActive(c)`）だけ新しい値とみなす——以前は開いただけで既存の自由入力行を書き直し、中カテゴリの自由入力（`catTxt`）を消していた。
- 「決定」の書き戻しは使用物品と共通の `opsApplyLiveRow(...)`：`D.pages[ds]` から読み直し、開いた時点の `supRowSig` で行を探してその行にだけ当てる。**開いた時点の `items` を丸ごと書き戻さないこと**（開いている間の他人の入力が消える）。
- 入室時間の「今」ボタンはツリー版では廃止。フラット版 `buildItemList`（マスタが空のときの予備）は3段セレクト・「今」ボタンのまま残してある。入室時間の部品（`makeTimeHourOpts` ほか）はポップアップからも使うのでグローバルに出した。
- **ロボット配置**：`opsItemIsRobot(it)`（中カテゴリか術式名に「ロボット」を含む）のときだけ、ポップアップに配置欄、行に `.ops-robo-chip`（押すと `openRoboImgModal(id)` で配置図。ロック中でも見るだけはできる）を出す。症例には `item.robo = {id, n}`（`n` は記録時の名前の写し＝マスタから消しても明細・CSVに名前が残る）。読み出しは必ず `opsItemRobo(it)`（マスタにあれば今の名前＝改名に追随）。ロボットでない術式に選び直したら `robo` は消す。CE集計の明細・明細CSV・横断検索に「配置」を出す。
- **配置は「術式 → 部屋 → 型」で選ぶ（2026-11-30）**：以前は「右半結腸 1R」のように配置を名前だけで並べていた。いまは各配置が `op`（`roboProcKey(dept,cat,name)`＝術式マスタの `科|中カテゴリ|術式`）・`room`（`D.roboRooms` の1つ）・`typ`（任意。「非スクエア」など）を持つ。名前 `n` は `roboLayoutName(op,room,typ)` で作り直す（症例側の `item.robo.n` は記録時の写しなので変わらない＝過去の症例・集計はそのまま）。
  - 症例のポップアップ（`renderOpsPickBody` の配置欄）：いま選んでいる術式の配置（`op` が一致するもの）があれば部屋のボタン（`opsPickRoboRoom(ri)`、`c.roboRoom`）を出し、その部屋が1つならそのまま決まり、2つ以上なら型のボタンを出す。術式の配置が無ければ「まだありません」と、畳んだ「ほかの術式の配置から選ぶ」（従来の一覧）。術式を、自分の配置を持つ別の術式に選び直したら `c.robo` を外す。開いたときは記録済みの配置から部屋を復元する。
  - マスタ（`renderRoboMaster`）：ロボットの術式（`roboProcs()`＝`D.opeTree` の中で `opsIsRobotText` に当たる中カテゴリか術式）を行、部屋を列にした表。マスを押すと `openRoboCell(pi, ri)`（型の追加・改名・外す、図の編集は従来の `openRoboImgsEditor`）。部屋の一覧は `openRoboRooms`（改名すると配置の `room` と名前も付け替える）。`op` の無い配置（以前の形）は表の下に「術式・部屋が決まっていない配置」として出し、`openRoboClassify` が名前から `roboGuess` で読み取った術式・部屋・型を確認の表で直してから `roboClassifyApply` で付ける（先に `autoSaveSnapshot`、同じ術式・部屋・型が既にあるものは飛ばす）。術式マスタの名前を変えると `op` が合わなくなり、その配置は表から外れて「決まっていない配置」に戻る（消えはしない）。
  - **本番で使うには `database.rules.json` の `roboRooms` の反映が必要**（未反映だと管理者以外の `mst` 権限者の部屋の編集が届かない）。
- マスタは `D.roboLayouts`（業務マスタ🔪グループの「🤖 ロボット配置マスタ」、`mst`、`renderRoboMaster()`）と、**図の正本の画像プール `D.roboPool = [{k, ts, sz, cap}]`**（2026-11-16）。配置は `imgs = [{k}]` で図の置き場所だけを持ち、同じ図を何個の配置にでも付けられる（1配置に最大5枚＝`ROBO_IMG_MAX_N`、プールは `ROBO_POOL_MAX`＝50枚）。説明 `cap` は図に1つで、どの配置で見ても同じ。**図そのものは `D` に入れず `/robotImg/{k}` に置く**——`D` に入れると保存のたびに画像ごと全員へ送り直し、1時間ごとのバックアップにも毎回複製される。
  - 読み出しは `roboPoolOf()`（プール＋配置側に残る以前の形の図＝配置の imgs に ts/sz/cap まで持つ形・`r.img` の1枚だけの形）と `roboLayouts()`（各配置の imgs をプールで引いて返す。`r.img`＝1枚目の時刻・`r.sz`＝合計は「図があるか」「容量」の判定用）。**以前の形は移し替え処理を持たない**：`roboSave(a, pool)` が配置を書き換える「前に」`roboPoolOf()` を取ってプールへ書くので、どこかを保存した時点でプールへ移る（図の置き場所は変えない）。配置・プールの書き込みは必ず `roboSave`／`roboPoolSave` を通す。
  - 画面：マスタの「🖼 画像プール」（`openRoboPool`／`renderRoboPool`：追加（複数可、`roboPoolPick`→`roboPoolUpload`）・説明（`roboPoolCaption`）・差し替え（`roboPoolReplace`、同じ k で ts だけ変える＝付けている配置すべてに反映）・削除（`roboPoolRemove`、使っている配置名を出して確認し全部から外す））と、配置ごとの📷（`openRoboImgsEditor(i)`：「プールから選ぶ」で押すと付く・もう一度で外れる `roboEdToggle(k)`、新しくアップ `roboEdUpload`、並べ替え、外す `roboEdRemove`＝図はプールに残る）。配置を消しても図はプールに残る。開いている間は配置の id で引き直す。新しい図の置き場所は `rp_{時刻}{乱数}`。
  - 説明は `phiHasBlock` が弾くもの（患者IDなど）だけ止める（氏名パターンの黄色警告は「術者側から」でも出るので、使用物品の自由入力と同じく止めない）。見るのは `roboFillImg(el, r, start)`（1枚ずつ・‹ ›・左右に払う・下の小さな一覧）で、拡大モーダル `openRoboImgModal(id, start)` と術式ポップアップの配置欄が共用する。図を押すと全画面の `openRoboZoom(src, title)`（2本指・ダブルタップ・＋−・PCはホイール／ドラッグ、最大 `RZ_MAX` 倍）。拡大はこの画面の中の transform だけで行い、ページ全体の拡大には頼らない（iPhone で戻しにくく、ほかのモーダルの位置もずれるため）。読むのは見るときだけ（`roboImgGet(im, cb)`、`k@ts` でキャッシュするので差し替えれば自然に取り直す）。`/robotImg/$id` のルールは名前を問わない。圧縮は写真向けの `compressImage`（800px・55%）ではなく `compressDiagram(file, cb)`（長辺1600px・JPEG85%から、300KBに収まるまで画質→大きさの順に落とす。透過PNGは白で塗ってから）。プレビューモードは端末内（localStorage）に置く。**本番で使うには `database.rules.json` の `robotImg` と `roboPool` の反映が必要**（`roboPool` が未反映だと、管理者以外の `mst` 権限者の保存がサーバーに届かない）。図はバックアップに入らない（元のパワポから入れ直す前提）。ストレージ画面は `roboPoolOf()` の `sz` を足して出す（同じ図を複数の配置に付けても1回だけ数える。図そのものは読まない）。
- **使用物品・スコープもこのポップアップで選ぶ**（ツリー版のオペ）。使用物品は一番下の折りたたみ（既定は閉じる＝術式だけ入れる手数を増やさない）で、中身は `supPickListHTML(o)`（使用物品ポップアップ `renderSupPickBody` と共用。複製しないこと）。並びに使う科は「いま選んでいる術式の科」。行には `supViewHTML` の一覧だけを置き、押すと使用物品を開いた状態でポップアップを出す（行の「選ぶ」ボタンは廃止）。スコープは `opsItemIsLap(it)`（中カテゴリか術式名に「腹腔鏡」）のときだけトグルを出し、行に `.ops-scope-chip`。**腹腔鏡でない術式に選び直しても既存の `scope` は消さない**（チップも出したまま）。代わりに、以前🔭を付けた症例はポップアップにもスコープ欄を出し、そこで外せるようにしている（`opsPickShowScope(c)`）。フラット版は従来どおり🏷行のスコープボタンと `buildSupRow`——`buildItemMetaRows` の第9引数 `{picker:true}` で出し分けており、ツリー版の🏷行は「急患・中止」（カテは中止だけ）、フラット版は中止が終了行に残る。
- **入室時間の後追い**：`opsItemTimeMissing(it)`（空欄・OC＝`AMOC`/`PMOC`/`9:OC`）のまま終了にすると `openOpsTimeFixModal(opts)` で実際の時刻を聞く。入力は術式ポップアップと同じ端末標準の時刻入力（0〜23時なので時間外の緊急も入る）で、今の時刻から始める。「後で入れる」なら行に `.ops-time-warn`（押すと同じ画面）、消し込みバーの `optime` に数える。どちらも**終了済み・中止以外だけ**が対象（入室前の予定まで数えると一日中並び続ける）。⚠は「（旧）」表示の行にも出す。消し込みバーは**ツリー版のカードの症例だけ**を数える——フラット版は⚠を出さないので、数えると飛び先の無い項目になる。

**入室時間ピッカー**: `withTime=true` の行は、カテのブリーフィング欄と同じ「○時：△分」方式（ツリー版は上記ポップアップの端末標準の時刻入力＋AMOC/PMOC、フラット版は2セレクト `makeTimeHourOpts`/`makeTimeMinuteOpts`）。○は8〜16時＋AM／PM、△は0〜55分（5分刻み）＋OC。値は `item.time` に単一文字列で保存（`combineItemTime(h,m)` で結合、`parseItemTime(t)` で復元。旧形式 `"8:15"` `"AMOC"` `"PMOC"` も読める）。「自由入力」ボタンで `item.time='__free__'` に切替えるとテキスト入力（`item.timeTxt`）に変わる。

**科・中カテゴリ・術式の自由入力**: 保存の型は入室時間と同じ `'__free__'`＋`*Txt`。ポップアップの自由入力は「科を選んでから術式名」を入れ、`dept`（マスタに無い科なら `'__free__'`＋`deptTxt`）＋`name:'__free__'`＋`nameTxt` で書く（中カテゴリは持たない）。以前の3セレクト時代にそれぞれ独立に自由入力した行もそのまま読める。科は `item.dept==='__free__'` で `item.deptTxt`、中カテゴリは `item.cat==='__free__'` で `item.catTxt`。術式は既存の `item.sel`（マスタ選択値）とは別に `item.name==='__free__'` のときだけ `item.nameTxt` を使う（自由入力に切替えた瞬間 `item.sel` は空にするため、既存の「マスタから選んだ値」の読み出しには影響しない）。フラット版 `buildItemList` は元々 `item.sel==='__free__'`→`item.txt` で自由記述に対応済みで、これも同じ枠組みで吸収する。表示・集計は必ず `opsItemDept(it)` / `opsItemCat(it)` / `opsItemName(it)` を経由し（`'__free__'`という内部値が画面・CSVに出ないようにする）、`opsItemFilled(it)` もこの3つのヘルパー経由に統一済み。横断検索（`_doSearch`）も同じ3ヘルパーを経由してヒット判定する — `item.sel`/`item.name` を生のまま文字列比較すると自由入力とマスタ選択のどちらか一方を取りこぼす。tree導入前の生 `item.sel` のみのデータ・旧仕様で科全体を自由記述にしていたデータ（`item.dept==='__free__'`のまま`item.sel`に実データが残る旧形）は「（旧）」表示＋再選択ボタンで保護し、値を消さない。

**症例ごとの備考**: `item.note`（1症例=1行ごとの備考、`buildItemList`/`buildItemListTree` 共通）。値が空なら「＋備考」リンクのみ表示し、1文字でも入っていれば開いたまま。カード全体で1つだけの旧仕様（`ops.ope_note`/`ops.cath_note`）は新規作成不可になったが、既存値があるカードだけ「📝 備考（旧・カード共通）」として表示・編集を残す（値は消さない）。横断検索も `item.note` を対象に含む。

**同時編集（行単位の3方向マージ）**: 症例行の配列 `items` は描画時の配列を閉じ込めているので、入力中・保存直後に届いた他の人の入力を、以前は `saveItems()` の丸ごと書き戻しで巻き戻していた。いまは `saveItems()` が `opsSaveRows(ds, key, items, rowSt)` を通し、描画（または最後の保存）時点の写し `rowSt.base` といまの `D.pages[ds].ops[key]` を比べ、違っていれば `opsMergeRows` で合流してから書く（自分が触った欄は自分の値、触っていない欄・行は最新、相手が足した行は残す、自分が消した行は消す）。合流したら `opsRerenderSoon` が入力欄から離れるのを待って行を描き直す。行の識別は `item._rid`：既存行は `'L'+位置`（どの端末でも同じ値になるので同時に付けても食い違わない）、**新しく行を足すときは必ず `_rid: opsNewRid()` を付けること**（付けないと `'L'+位置` が相手の追加行と重なり、相手の行を自分の行と取り違える）。`_rid` は件数・集計・CSVに影響しない（`opsItemFilled` は決まった欄しか見ず、`pageSig` は `_` で始まるキーを比べない）。

**使用物品はモーダルで選ぶ**: 症例行の下に3段セレクトの箱を埋め込む方式は、症例行が縦に長い（科/中カテゴリ/術式・入室時間・担当者・終了時刻…）ぶん端末やスクロール位置によって枠外へ出て見切れ、しかも1品ずつしか追加できなかったため、画面中央のポップアップ `openSupPickerModal(opts)` に移した。行内に残すのは `supTriggerRowHTML(sup, locked)` が作る「選ぶ」ボタンと、`supViewHTML(supArr)` の読み取り用の折り返しビュー（`.ops-sup-view`。各品目を `.sup-tok`＝`white-space:nowrap` で包み、品目名の途中では改行させず品目とカンマの間でだけ折り返す）だけ。

- `opts` は `{title, dept, current, onApply}`。モーダルは配列だけを受け渡す。症例行の「🧰 使用物品」ブロックはツリー版・フラット版とも `buildSupRow(ds, key, items, idx, locked, saveItems, renderItems)` 1つで作る。`item.sup` は**文字列配列のまま**（集計・CSV・横断検索・`opsItemFilled` がこの形を読む）。読み出しは必ず `opsItemSup(it)` を経由（Firebaseの配列→オブジェクト化対策）
- **「決定」で開いた時点の `items` を書き戻さないこと。** ポップアップは `body` 直下にあってページが再描画されても閉じないので、選んでいる間に他のスタッフが同じカードを編集していることがある。`buildSupRow` の `onApply` は `D.pages[ds].ops[key]` を読み直し、開いた行を `supRowSig(it)`（行の _rid・科・中カテゴリ・術式・入室時間）で探して `sup` だけを書き換える。行が一意に見つからなければ反映せずに知らせる。終了時刻・担当者を印に含めないのは、他の人がその行の終了を押しただけで照合に失敗させないため
- ロック中（`ops`）は「選ぶ」ボタン自体を押せなくしている。記録済みの品目は症例行に並んでいるので、ポップアップに閲覧専用の表示は持たせていない
- **マスタは `D.supMaster`（種類→品名の2段）。品名ごとに「使う科」（`depts`）か「全科」（`all:true`）を持つ。** 読み出しは必ず `supMasterOf()`（正規化済みの新しい配列を返す）、書き換えは `supMasterForWrite()` で取って `supMasterSave(m)` で保存（空の `depts`／`all:false` は保存しない）。以前の `D.supTree`（カテゴリ→種別→品名の3段）は**消さずに残してあるが、もう読まない**（`staffZone` と同じ方針）
- **ポップアップの並び**：先頭の枠に「その症例の科の品名＋全科の品名」を**種類の順＋マスタの順**で、種類名の小見出し付きで並べる（`supItemForDept(it, dept)`）。残りは種類ごとの折りたたみ（既定は閉じる）。**先頭に出した品名は種類側に出さない**。症例の科が未選択、またはその科に紐づいた品名が1件も無いときは、種類の一覧を最初から開く。症例の科は `opsItemDept(it)` 経由で渡すので、自由入力の科は全科の品名だけが先頭に出る
- **ポップアップは開いた時点のマスタを `ctx.master` に複製して持ち、`onclick` には（種類の添字, 品名の添字）だけを渡す**（`supPickToggleItem(ki, ii)`）。品名にアポストロフィが入ると `onclick` 文字列が壊れるため名前は埋め込まない。複製を持つのは、開いている間に同期でマスタが変わっても添字が別の品名を指さないようにするため
- **科を「種別に付けるタグ」にしてマスタを科ごとに作り直す案、「種類→科→品名」の3段にする案は採らなかった**——電気メスのような共通物品やウロタワーのように複数科で使う物品を、科の数だけ重複登録することになる（旧マスタでは実際にウロタワーが4か所にあった）。品名に科を複数付ければ1か所で済み、名前を直すのも1回で済む
- 科の選択肢（`supDeptOptions()`）は**術式マスタ（`D.opeTree`/`D.cathTree`）の科をそのまま使う**。物品側に別の科名リストを持たせると表記ゆれで症例側と永久に噛み合わなくなる
- **品名は症例に「名前（文字列）」で記録されるので、マスタ内で同じ品名を2か所に置かせない**（`supFindItemName`）。名前を変えても過去の記録は元の名前のまま残る（集計では別の品名として数えられる）
- 科の紐づけのモーダル（`openSupItemDeptModal(ki, ii)`）は、保存時に**添字ではなく品名で引き直す**。開いている間に他の管理者が並べ替え・削除していると、添字のままでは別の品名に保存してしまう
- **移行（`_migVer` 6、`supLegacyToMaster(tree, pages)`）**：旧 supTree の1段目を種類に（`SUP_KIND_RENAME` で「モニタリング」は「その他」へ）、2段目が術式マスタの科名ならその下の品名にその科を付け、同じ種類の同名品は1つにまとめる。科名でない段（高周波手術器など）の品名は紐づけなしで種類の直下へ。さらに**過去の記録で「その科で `SUP_TAG_MIN_USES`（3）回以上」使われた組み合わせを補う**。種類は `SUP_KIND_ORDER`（タワー／オペセット／エネルギーデバイス／スコープ／その他）の順
- **移行前の端末（`_migVer` < 6）だけ `supMasterOf()` が旧マスタから作って見せる。** 移行後に種類を全部消したときに旧マスタが生き返らないよう、「空かどうか」ではなく `_migVer` で判定する（Firebaseは空配列を保存しないので区別できない）。**このフォールバックは `supTree` だけでなく、さらに古いフラットな `D.sup` も同じ `_migVer` で塞ぐこと** — `D.sup` は保存が無ければ `DEF_SUP` で埋め直されるので実質空にならず、`supTree` 側だけ塞いでも6品目が「その他」として生き返り、次にマスタを編集した時点で `supMasterForWrite` が `D.supMaster` に焼き付けてしまう
- **復元3経路は `supMasterAfterRestore(data)` を必ず呼ぶ。** 旧バックアップ（`supMaster` を持たない）から戻すと supTree だけが古くなるので、その場で新しい形へ移す（復元は `_migVer` を回し直さない）
- **手動復旧（`rebuildSupMasterFromLegacy()`）**：`supMasterOf()` が空のとき、`renderSupMaster()` の空表示に「📦 物品マスタ（旧）から作り直す」ボタンを出す（`can('mst')`）。2026-09-12、古いアプリの保存で `D.supMaster` が空になり、以後の1時間ごとのバックアップも壊れた状態のまま上書きされ続けた（バックアップは「今のD」を保存するだけなので、壊れてから何度保存されても直らない）——過去のスナップショットを探すより、削除していない `D.supTree`（旧マスタ）へもう一度 `supLegacyToMaster()`（移行 `_migVer` 6 と同じ変換）をかける方が確実。**空のときだけボタンを出す**——データがある状態で押せると、移行後に使用物品マスタだけへ加えた変更（追加・改名・科の付け替え）を無言で消してしまう。
- **自由入力は氏名パターンの黄色警告では止めない**（`phiHasBlock` のブロック対象＝患者IDや姓名フル一致だけ弾く）。ヘルプ職員名・メーカー担当者名と同じ判断。実測すると漢字を含む品名はほとんどが氏名パターンに当たり（中心静脈カテーテル／生体情報モニタ／自己血回収装置／電気メス先端チップ／吸収糸…）、毎回警告を挟むとアラート疲れで本物の患者情報の警告まで読み飛ばされる。**`phiGuardText` にそのまま通す形へ戻さないこと**

**使用物品のプリセット（`D.supPresets`、2026-12-11 本人）**：術式ごとの物品のプリセット（画面の名前も「プリセット」）。キーは `supPresetKey(it)`＝`roboProcKey(科, 中カテゴリ, 術式)`（自由入力の術式も可）、読み出しは `supPresetsOf()`／`supPresetFor(key)`、書き込みは `supPresetPut(key, items)`（空で削除、`SUP_PRESET_MAX`＝200件）。名前をキーにせず配列で持つ（Firebase の禁止文字を避けるため）。
- 術式ポップアップ（ツリー版のオペ）で術式を選んだとき、使用物品が空なら `opsPickApplyPreset(c)` がその術式のプリセットを入れる（このポップアップで入れたプリセットは、プリセットの無い術式に選び直すと外す。自分で選んだ物品は上書きしない）。決定で症例に `supPre:true`（オーダー未確認）。ポップアップの「オーダーを確認した」か、行の「確認した」で `supPre` を外し `supOk:{by, ts}`（`supOkRec()`）を残す。物品を全部外したら `supPre` も外す。
- 行の表示は `supPresetRowHTML(it, locked)`（未確認＝点線の枠 `.ops-sup-pre` と橙の札、確認済み＝小さく「✓ 名前 が確認」）。登録は物品を選ぶ画面（術式ポップアップの使用物品の欄）の「この術式のプリセットに登録／更新」（`opsPickPresetBtnHTML` → `supPresetRegister(key, arr)`。術式と物品があり、今のプリセットと違うときだけ出す。2026-12-11 本人：行ではなく物品を選ぶ画面に置く）。未確認のまま終了を押すとトーストで知らせ、消し込みバーの `supchk`（ツリー版のオペ・中止以外）に数える。
- マスタは「使用物品のプリセット」（`renderSupPresetList`、`data-perm="mst"`、選び直す `editSupPreset`＝`openSupPickerModal`・消す `rmSupPreset`）。書き込みの権限は **`ops`**（症例から登録するため。`DATA_WRITE_PERM` と `database.rules.json`）、マスタの編集はさらに `can('mst')`。**本番で管理者以外が登録するには `database.rules.json` の `supPresets` の反映が必要**。プリセットで入った物品も記録は今までどおり `item.sup`（集計・CSVは変わらない）。試験は `node .github/scripts/sup-preset-test.mjs`（CI でも実行）。

**6MW（`ops.mw_items`）**：1件ずつのブロック `[{_rid, time:'HH:MM', doc, staff:[], note, chk:{確認項目id:true}, done?, endTime?:'HH:MM', doneBy?}]`。終了ボタン（`data-act="done"`、2026-12-05）は押すと終了時刻（今）と、実施CEが空なら自分（`opsSelfName`）を入れて `.mw-done` で薄く出す。取り消しは done・endTime・doneBy を外し実施CEは残す。描画・編集は `renderMwBlocks(ds, box, locked)`（ブロックの入れ物に1回だけ委譲。書き込みは毎回 `mwFind(ds, rid)` で `D.pages[ds]` から引き直す）。**件数は必ず `mwCount(pg, header)` を通す**——ブロックがある日はブロック数（集計は `mwItemFilled` の行だけ）、無い日は従来の `ops.mw_n`（書き換えない。画面では「N件（旧形式）」と読むだけ）。担当医は自由入力で `data-no-phi`（`initPHIGuard` は氏名の判定——赤の「氏名」も黄色も——を外し、患者IDなど氏名以外の赤だけ出す。「田中先生」も赤の氏名として検知されるため、`phiHasBlock` をそのまま当てると医師名を入れるたびに止まる）、候補は全ページの入力済みの名前（`mwDocNames`）。CE集計の `mwBreakdownHTML()` が担当医別・実施CE別、タイムラインは開始時刻のあるブロックだけ（`kind:'mw'`）。

**PSGカードの2段（2026-11-24）**：`buildPsgCard` は前日に PSG がある日（外しの日）だけ、カードの中を「☀️ 朝：外し」（`.psg-sec.off`）→「🌙 夕：装着」（`.psg-sec.on`）の順に分け、見出しに `.psg-badge`（両方＝「☀️外し＋🌙装着」＋カードの枠 `.psg-both`、外しだけ＝「☀️外しのみ」）。外しが無い日は従来どおり区切りなし。入力欄の id（`ops-psg-on`/`ops-psg-off` ほか）と保存先は変えていない。

**6MW・PSGの確認項目（`D.opsChk`）**：`{mw, psgOn, psgOff}` の各配列 `[{id, t}]`。読み出しは `opsChkList(kind)`、保存は `opsChkSave(kind, arr)`、マスタは業務マスタ🔪グループの「✅ 6MW・PSGの確認項目」（`renderOpsChkMaster`、`mst`）。当日の記録は**項目の id で持つ**（6MW＝各ブロックの `chk`、PSG＝`ops.psg_chk_on`／`psg_chk_off`）ので、改名・並べ替えでチェックは外れない。連絡表では `opsChkDetailsHTML(key, title, list, ck, locked, pre)` の折りたたみ（開閉は `_opsChkOpen`、非永続）。PSGの装着・外しの折りたたみの見出しには「📖 マニュアル」（`opsChkDetailsHTML` の第7引数 `man`、業務マニュアル `openSP('PSG 装着'|'PSG 外し')` と同じ `D.manual`）を置く。外しの折りたたみは確認項目が0件でもマニュアルのために出す。PSG装着の「付箋入力済」は従来の `ops.psg_fusen` のまま先頭に固定で置く（`runPsgFusenCheck` の10時のお知らせがこれを見ていて、お知らせのときは折りたたみを開く）。消し込みバーは `mwchk`（実施CEに自分がいれば自分あて）・`psgchk`（名前に「PSG」を含む担当枠の人が自分あて。装着は装着欄に入力がある日、外しは `tlIsPsgRemovalDay` の日）。

カテカード固定フィールド（`ops.` に保存）:
- `cath_briefing_h` / `cath_briefing_m` — ブリーフィング時間（時・分）、8〜16時・5分刻み
- `cath_note` — 備考

**opeN / cathN の集計ルール**: `ope_items` / `cath_items` の配列長ではなく、`opsItemFilled(it)` が true の行だけをカウントする（科・中カテゴリのみの選択、自由記述、入室時間、順番、使用物品、担当者、終了時刻など何らかの入力があれば1件。完全に空の初期行は除外）。`updateOpsHeader()`・`renderPage()`・`renderOpsSummary()`・`opsDetailRows()`・`exportOpsCsv()` すべてでこの共通ヘルパーを使用する。

**症例行の取得は必ず `opsItemsOf(pg, 'ope'|'cath')` を経由する**（`pg.ops.ope_items` を直接読まない）。`pg.ops_cards` が配列で、その中に当該カードが無ければ空を返す — カードを削除した日の残骸を数えないための門で、フリーカードの `opsFreeCards(pg)` と同じ方針。`ops_cards` が `null`/`undefined` のときはテンプレ表示中なので従来どおり全部数える（ここで `D.opsCfg` を見に行かないこと。テンプレからカードを1つ外すだけで、過去の全ページの件数が集計から消えてしまう）。`removeOpsCard()` 側でもオペ/カテを消すときは入力済み症例数を出して `confirm()` し、OKなら `ops.ope_items`/`cath_items` ごと削除する（PSG・フリーと揃えた）。**横断検索（`_doSearch`）だけは意図的に `opsItemsOf` を通していない** — 「どこかに書いたはず」を探す機能なので、カードを消した日の記録もヒットさせる。

**症例ごとの印（急患・スコープ）**: `item.emergency` / `item.scope`（true のときだけ持つ）。**スコープ依頼は依頼Dr.（`item.scopeDr`、自由記述）が入っているときだけ「スコープ依頼」として表示・集計する**（2026-10-19〜）。判定は必ず `opsItemScopeReq(it)`、名前は `opsItemScopeDr(it)` を通す——CE集計の明細・バッジ・「スコープのみ」・並べ替え・明細CSV（「依頼Dr.」列）・実績の件数がすべてこれを使う。印だけで依頼Dr.が無い行は、症例行に「⚠ スコープの依頼Dr.未入力」を出して入力を促す（押すと術式ポップアップ）。入力欄は職員名なので `data-phi-skip` で患者情報の警告から外す（`initPHIGuard` がこの属性を見る）。ツリー版ではスコープは術式ポップアップへ移した（上記）。**オペカードのみ**に出す（`buildItemMetaRows` の `itemId === 'ope'` で分岐。カテには概念が無い）。`.ops-done-btn` と同じ作りのトグルで、`.ops-tag-btn.em` / `.sc` が色だけ変える。押していない状態（`.ops-tag-btn:not(.on)`、中止ボタンも含む）は半透明＋灰色寄りの靄で目立たせず、押している間と `hover:hover` 端末のマウスオーバーだけ元の色に戻す。押した後（`.on`）と終了ボタンは靄の対象外。**`opsItemFilled()` に `it.emergency || it.scope` を含めてある** — 含めないと「急患だけ押して他は未入力」の行が件数・明細・CSVから丸ごと漏れる。集計側は `opsDetailRows()` の `emergency`/`scope`、フィルタは `_opsDetFilter.emOnly`/`scOnly`、CE集計のサマリーバッジと明細の「印」列（`opsTagLabel`）、`exportOpsDetailCsv` の2列。

**業務終了フラグ・担当者・終了時刻**: 各術式/種別行に「終了」トグルボタンがあり、`item.done = true` で行全体（`.ops-item-wrap.ops-item-done`）が薄暗く表示される。件数カウントには影響しない。`buildItemList` / `buildItemListTree` の両方に実装。付随動作:
- `opsToggleDone(items, idx)` — 押した行は配列内の位置を変えずその場に残す（どれを押したか見失うため並べ替えはしない）。終了にした瞬間、`item.endTime` が未設定なら現在時刻（0時からの分）を、`item.staff`（担当者名の配列）に誰もいなければ `opsSelfName()` で解決したログイン中スタッフ名を自動追加し `item.doneBy` にも記録する。取り消し時は `endTime`/`staff` のどちらかに値があるときだけ `confirm()` で確認し、OKなら `endTime`/`doneBy`/`staff` を全てクリア、キャンセルなら `done` フラグだけ外して他は残す（値が無ければ確認なしでそのまま外す）
- `item.staff` は行の「👤 担当者」行（常時表示、`buildItemMetaRows()` が Tree版・フラット版共通で描画）でチップの追加・削除が手動でも可能。候補は `opsStaffCandidates(ds)`（当日の `duties`/`extra_free`/`ocData.staff` を「本日の担当」、`D.stf` を「スタッフ」としてoptgroup分け）。Firebase の配列オブジェクト化対策として読み出しは必ず `opsItemStaff(it)` を通す
- `item.endTime`（終了時刻、0時からの分）は `done || endTime != null` のときだけ「🏁 終了」行を表示し、`<input type="time">` で手動修正できる（`schedMinToHM`/`tabletHMToMin` を流用）。入室時間 `item.time` とは別物 — `item.time` は `'8:15'`/`'AMOC'`/`'PMOC'`/自由入力という予定を大づかみに入れる語彙で実時刻を表せないため、所要時間計算のために分単位で別途持たせている（`opsItemStartMin(it)` が入室時間を分に変換、表せない値は `null`）
- `updateOpsCardDoneBadge(cardEl, items)` — 入力済み全行が終了ならカードタイトルに「✅ 本日終了」バッジ（`.ops-card-done-badge`）を表示
- ヘッダーチップは終了数があると「🔪 オペ 2/3件終了」形式になり、全件終了で緑色+✅表示（`opsHeaderChips` の第6・7引数 `opeDone`/`cathDone`）。中止症例がある日は「うちN件中止」を併記し、分母（「/3件」の3）は中止を除いた数になる（第8・9引数 `opeCancelled`/`cathCancelled`。詳細は次項）

**症例の中止（⛔）**: `item.cancelled`（true のときだけ持つ。`emergency`/`scope`と同じ流儀）。終了と排他——`opsToggleCancel(items, idx)` でONにする際は `done`/`endTime`/`doneBy` を消す（`opsToggleDone` の取り消しとまったく同じ流儀で、`endTime` か `staff` に値があるときだけ `confirm()` する。キャンセルなら何もしない）。`opsToggleDone` 側もONにするとき `cancelled` を消し、両者が同時に立たないようにしている。ボタンは `buildItemMetaRows` の `endRow`（終了トグルの右）に1箇所だけ実装——オペ・カテ両方に出す（急患・スコープと違い、中止はカテにも起こる）。

**中止行は連絡表の件数には含めるが、集計・実績からは除く。** `opsItemFilled()` は中止行も true を返すので、その日の症例数（ヘッダーチップ・`updateOpsHeader`）には中止も含めて数える——「その日なぜ人を多めに配置していたか」を後から説明できるようにするための予定ベースの件数で、これが今回の目的そのもの。一方 `renderOpsSummary()`（CE集計）は中止行を件数から除いて「⛔ 中止 N件」を別バッジで出し、`eduStats()`（実績）は担当者・教育者どちらの実績にも一切加算しない——こちらは「実際にやった量」なので、やらなかった症例を混ぜると実績が水増しされる。`closeItems()` の終了未チェック判定と `updateOpsCardDoneBadge()` の「本日終了」判定も中止行を除く（中止した症例に「終了を押せ」と迫らないため）。**将来「中止も件数に入れるべきでは」と揺り戻さないこと** — 見出しと集計で分母が違って見えるのは意図的な仕様。

**フリー業務カード**: `buildFreeCard(uid)` は本文 `ops['free_'+uid]`（単一文字列）に加え、`.ops-ttl` 内に業務名入力欄（`ops.freeNames[uid]`）を持つ。カードの走査（件数集計・削除）は必ず `opsFreeCards(pg)` / `opsFreeFilled(f)` を経由する — `ops` のキーを直接 `indexOf('free_')===0` で走査すると、`removeOpsCard()` でカードを消した後も本文が残って集計され続けるバグを再発させる（`opsFreeCards` は `pg.ops_cards` が配列ならそれを正として走査し、削除済みカードの残骸を数えない）。

### 業務集計サブタブ（renderOpsSummary）

**手術の種類（2026-12-26 本人：ロボットか腹腔鏡かで見たい）**：種類は `opsTypeOf(中カテゴリ, 術式名, 呼び名)` が唯一の判定で、`opsDetailRows()` の各行の `type` に入る。ふつうは中カテゴリそのまま。術式名に「ロボット」とあれば中カテゴリが違ってもロボット（`opsItemIsRobot` と同じ）、中カテゴリの無い行（以前の形・自由入力）は術式名の「腹腔鏡」で読み取り、どちらでもなければ `OPS_TYPE_NONE`（「（種類なし）」、並びは最後）。読み取った分の呼び名はマスタに合わせる（`opsTypeNames`）。
- 数えるのは `opsTypeAgg(rows, 並び)` だけ（オペ／カテ → 種類 → 科＋術式）。**術式名だけで合算しない**——低位前方切除術は腹腔鏡下にもロボット支援下にもある。中止は件数に入れず `cx` に分け、表示は `opsCntLabel(n, cx)`（「2件・中止1」）。明細の4枚のカード・まとめの見出し・日別CSVも同じ決まり（以前は中止を含めていた）。
- 表示は `opsTypeBlockHTML(rows)`（日別は全部、明細は絞り込んだ行）。開閉は `_opsTypeOpen`（非永続。紙では全部開く）、`onclick` には `_opsTypeKeys` の番号だけを渡す。絞り込みは `_opsDetFilter.type`（`opsTypeKey`＝`オペ|ロボット支援下`。オペとカテに同じ「その他」があるため種別を付ける）、初期値は `opsDetFilterDef()`。
- CSV：日別は右側に「中止」と種類ごとの列、明細は「種類」列、`exportOpsTypeCsv()` は種類・術式ごとの件数。

`_opsSumView`（`'day'|'detail'`、既定 `'day'`）で日別ビュー（既存・週/月別グラフ＋日別テーブル・印刷対象）と明細ビューを切替。明細ビューは `opsDetailRows()`（期間内の全 `ope_items`/`cath_items` を `{ds,kind,dept,cat,name,startMin,endMin,dur,staff,sup,done,emergency,scope,cancelled}` に平坦化、`opsItemFilled` で採否を揃える——中止行も除外せずそのまま含める）と `_opsDetFilter`（種別/科/担当者/使用物品/終了済/急患/スコープ/中止/グルーピング）を `renderOpsDetailBody()` が描画。集計カードは科別・術式別TOP10・担当者別（所要時間の平均は入室と終了が両方揃った行のみ算入）・使用物品別（カテには使用物品欄が無いため常にオペのみ）の4枚。CSVは `exportOpsCsv()` が `_opsSumView` で `exportOpsDetailCsv()` に分岐する。

### 担当表の色分け（dutyColorFor）

担当枠の色はどこにも保存せず、`dutyColorFor(slot)` が呼ばれるたびに導出する（`DEF_DUTY_MASTER`/`D.dutyCfgMaster` に色を持たせると既存環境の保存済みデータに届かずマイグレーションが要るため）。既定枠（`slot_ope`〜`slot_late_free`）は `DUTY_COLOR_MAP` で旧 `.dc-*` と同じ色、カスタム枠は `id` の安定ハッシュで `DUTY_PALETTE` から選ぶ（並び順や `customDuties` の配列位置に依存させると同じ枠が日によって色が変わるため index は使わない）。凡例は静的HTMLではなく `renderAtLegend(adates)` が実際にその期間で使われている枠から生成し、`renderAT()` の早期return（連絡表が無い月）より前に呼ぶ。

### On-Call (OC) 対応済み判定

`D.pages[ds].ocData` is a single object (one OC record per day): `{staff, note, done, kind, startTime, endTime, nenkyu}` (plus a dead legacy `time` that nothing writes).

**対応は2種別（`ocData.kind`）**：`'dispatch'`（🚑 OC出動対応＝病院からのコールで出動）と `'leftover'`（🕔 残り当番＝日勤帯で終わらない手術の残りを引き継ぐ）。日ページでは横並びの2つのチェックボックス（`#oc-done-dispatch` / `#oc-done-leftover`）で**排他選択**する。対応時間（開始・退勤）と年休の欄は**両種別で共用**で、どちらにチェックを入れたかで計上先が変わる。

- **`done` を false にするときも `kind` は消さないこと。** `ocSyncFromTimes` は「開始と退勤が両方揃っているか」で done を切り替えるので、退勤を打ち間違えて消す・開始を直すといった操作のたびに done=false を通る。そこで kind を捨てると、次に true へ戻ったとき既定の出動対応に化け、残り当番として記録したはずの日が黙って書き換わる（実際に再現した）。done=false の間は kind が残っていても画面にも集計にも出ない（どちらも done で判定するため）
- **読み取りは必ず `ocKind(od)` を通す**（`kind` を持たない過去の記録はすべて出動対応として読むので、移行処理は不要）。表示名は `ocKindLabel(k)`、アイコンは `ocKindIcon(k)`
- 残り当番をONにしたとき `startTime` が空なら `OC_LEFTOVER_START`（`'16:45'`）を入れる。日勤から引き継ぐのでそこから退勤までが対応時間になる（手で直せる）
- **翌日の出勤ルール（`calcOcNextDayRule` / `notifyOcRule` / `ocAlertFor`）は種別を見ない**。実際に遅くまで働いた事実は同じなので両方に適用する。文言にだけ種別を出す
- 「✅対応済」のような種別非依存の文言をUIに書かないこと。ダッシュボードチップは `renderPage` の初期描画と `updateOcDashChip` の**2か所**にあるので、片方だけ直すと開いた直後だけ古い表記が出る

`done` と `kind` is written from two places — the 対応 checkboxes and the 開始/退勤 time inputs — so **every write goes through `ocSetDone(ds, val, kind)`**, which updates `ocData.done`/`.kind`, auto-fills 16:45 for 残り当番, `saveD()`s, syncs the checkbox DOM (`syncOcKindCheckboxes` — 排他はここで担保する), refreshes the dashboard chip (`updateOcDashChip`), calls `updateCloseBar` and `notifyOcRule`, and fires the admin notification **only on the false→true edge**. `kind` を省略すると現在の種別を保つ（未設定なら `'dispatch'`）。

- The 対応時間/年休 block (`#oc-done-detail`) is now **always visible**. It used to be revealed only when the checkbox was ticked, which made "enter the leave time and it's done" impossible.
- Entering both `startTime` and `endTime` sets `done`; clearing either one clears it. Ticking the checkbox by hand still works with no times entered (the tick-first-fill-later workflow is intact).
- Un-ticking by hand `confirm()`s before wiping `startTime`/`endTime`/`nenkyu`; cancelling keeps the times. Previously they were destroyed silently.
- `exportOcCsv` must format the time column from `startTime`/`endTime` the same way `renderOCSummary` does — reading the legacy `oc.time` alone leaves the column permanently blank. 種別列も `ocKindLabel(ocKind(oc))` で同じ表記にする。
- OC集計（`renderOCSummary`）のバッジ・月別内訳・明細はすべて種別ごとに分けて数える。「対応件数」という種別をまたいだ数え方に戻さないこと（分けるのが今回の目的）

### PSG外し Detection

```js
var prevDs = getPrevDs(ds);
var prevDat = D.pages[prevDs];
var isPsgRemoval = !!(prevDat && (
  (prevDat.ops_cards && prevDat.ops_cards.indexOf('psg') !== -1) ||
  (prevDat.ops && prevDat.ops.psg_on)
));
```

Used in: `buildDG` (duty card checkbox), `updateOpsHeader` (header chip), `updatePsgRemovalBanner` (persistent banner). The banner is a strip right under the top bar (not over it — it used to sit at `top:0`/`z-index:9000` and covered the top-bar buttons every morning). It is shown/hidden only through `setPsgBannerShown(show)`, which also toggles `body.has-psgb`; that sets `--psgb-h`, and `--off-h` is defined as `--offline-h + --psgb-h`, so the layouts that already add `var(--off-h,0px)` move down for both strips. ✕ calls `closePsgRemovalBanner()`, which stores today's date in localStorage `ce2_psgb_closed` so the per-minute re-check doesn't bring it back that day. The banner shows only when `ds === todayStr` and `nowMin` is within `[psgBannerStart, psgBannerEnd)`. Called every minute via `runPsgFusenCheck()`.

### Dashboard Jump（`dashJump(sel)` / `dashJumpTop(el)`）

Used by the day-page dashboard cards (✅進捗/📊業務/📞オンコール/📝申し送り, each `.dash-chip`) and the 消し込みバーの各行・「▶ 次へ」ボタン to scroll to and 2-second-highlight (`.dash-highlight`) a target element inside `#main`.

**Why not `scrollIntoView`**: `#main` has `overflow:auto`, so on narrow (mobile) viewports the browser's "nearest scrollable ancestor" search for `scrollIntoView` stops at `#main` and never reaches the container that actually needs to scroll. `dashJumpTop(el)` instead re-measures on every call which container is truly scrollable (`mainEl.scrollHeight > mainEl.clientHeight` → use `#main`, else `document.scrollingElement`) and computes the target offset itself (element position minus the fixed `.tb` top-bar height).

`dashJump(sel)` queries `sel` inside `#main` only (avoids false hits from same-selector elements elsewhere in the DOM), scrolls via `scrollTo({behavior:'smooth'})`, then re-measures and snaps to the exact position 400ms later — a safety net for environments where smooth-scroll doesn't animate or stops short, since layout can shift mid-animation and the click-time offset would otherwise be stale.

### 担当表ピンチズーム

Structure: `.ato#ato-wrap` > `#at-zoom-inner` > `#at-body` (table content).

- During pinch: applies `transform: scale(ratio)` with `transform-origin` at the pinch midpoint (GPU-accelerated, no reflow)
- On `touchend`: commits to `zoom` property and corrects scroll position; 8-frame `requestAnimationFrame` relock overrides iOS's async `scrollTop` adjustment
- Button clicks: ease-out cubic animation over 10 frames via `_atZoomAnimRAF`
- `_atZoom` global tracks current zoom level (0.25–3)

### 次の予定（旧タイムライン、2026-11-30）

連絡表の進捗カードの下（HDはイベントの下）に「次の予定」を出す。今日はこれからの予定を `FLOW_SHOW`（3）件、他の日は「この日の予定」。「すべて（N件）」でその場に1日分を開く（`_flowOpen`、非永続）。行を押すとその欄へ飛ぶ（`FLOW_JUMP`、タブレットは `openTabletPanel`）。**手で入れる操作は無い。**
- 中身は `timelineEvents(ds)` が唯一の入口（症例＝担当者が無ければその日のオペ／カテ担当枠の人を仮に `assumed`、6MW・PSG外し・OC・タブレット貸出と前日以前からの未返却・通知時刻付きのチェック）。書き込みはしない。並べるのは `flowEvents`、これからかの判定は `flowUpcoming`（終わりの時刻まで、無ければ始まりから30分。午前の帯は12時、午後は18時まで）。
- 時刻を過ぎても終了していない今日の症例・6MWは「終了がまだ N件」（`flowLate`。押すとその欄へ）。6MWの済は終了ボタン（`it.done`）で見る。何も残っていなければ「このあとの予定はありません」。
- 描き直しは `refreshFlowBox(ds)`：`updateCloseBar` の先頭（担当・症例・貸出の変更がすべて通る）と毎分の `checkTimeNotifs`。同じ中身なら触らない（`el._h`）。印刷では隠す。
- 以前の「🕒 タイムライン」の小窓（流れ／担当別）・手で置く予定・マスタの「タイムラインのプリセット」は撤去した（10月以降、手で置いた日は0日）。`D.schedPresets` と `dat.schedule`／`dat.hdSchedule` は消さずに持ち回るだけ（`DEF_SCHED_PRESETS` は読み込みのため残す）。使用回数の `sched` は過去の分、トップの古いタイル `sched` は連絡表として読む（`HOME_ID_MAP`）。

### Checklist Items & Week-of-Month Filtering

`wdItemsForDate(ds)` returns the weekday items applicable to the given date (text only), filtered by `wdApplies(ds, it)` (week-of-month). `wdEntriesForDate(ds)` returns the same set as `{t, it}` pairs (text + the raw master item) — `wdItemsForDate` just maps it to `.t` — so code that needs to inspect item flags (`once`, `subs`, ...) should call `wdEntriesForDate` instead of re-deriving the list. `dat.checks[]` is indexed against the **original** `D.dly` array positions, not filtered positions.

**`clStatus(ds)` is the single counting entry point** for done/total. It returns `{done, total, undone, exists}` (`exists:false` when `D.pages[ds]` doesn't exist, distinguishing "no page → 0%" from "page exists but 0 items → 100%"). `getPct(ds)`, the dashboard progress chip, and `closeItems(ds)`'s checklist category all call it — none of them re-implement the counting loop. Previously the same counting logic was duplicated across ~4 call sites, and one of them silently ignored `skip_wd`/`skip_sat`/`skip_sun` (weekday-exclusion settings on common tasks), making the progress bar and its text disagree on the denominator on days affected by those settings. When writing new code that needs done/total, call `clStatus(ds)` — do not re-iterate `D.dly`/`D.wd` by hand.

```js
// clStatus's internal pattern (do not duplicate elsewhere — call clStatus instead):
for (var i = 0; i < D.dly.length; i++) {
  if (!isDlyShownOnDate(D.dly[i], ds)) continue;
  total++;
  if (dat.checks && dat.checks[i]) done++;
}
var ents = wdEntriesForDate(ds);
for (var j = 0; j < ents.length; j++) {
  total++;
  if ((dat.checks && dat.checks[D.dly.length + j]) || wdOnceDoneOn(ds, ents[j])) done++;
}
```

#### `roles` — チェック項目の役割（CE・HD、共通業務・曜日別業務すべて）

各項目に `roles:[…]` を持てる（`itemRebuild` 経由で書く）。CEは担当枠の**名前**（`getDutyMaster()` の label。id は追加のたびに振り直されるので使わない）、HDは `HD_DAY_CODES` ＋ `'準'`。読み出しは `itemRoles(it)`、その日の自分の役割は `myClRoles(ds, isHd)`（CE＝`myDutyLabels`、HD＝`hdShiftWorkers` の自分の行）。編集はマスタの「🏷 役割」（`openRoleCfgModal(list, i)`、対象と権限は「🩺 機器」と同じ `DEV_LISTS`）。当日のチェックリストに印（`.cli-role`、自分の役割は `.me`）、見出しの「自分の役割だけ」（`_clMineOnly`、端末ローカル `ce2_clmine`）で役割が付いて自分の役割を含まない項目を隠す。**数え方（`clStatus`/`getPct`）は役割で変えない**——隠しても未了は未了。`_clStatusNs` の `undone` は `roles` を持ち、`closeItems` は役割付きの項目だけ「自分の役割を含むか」で `mine` を決める（役割なしの項目は従来の判定のまま）。消し込みバーの内訳には役割ごとの残り件数（`.cbar-roles`）を出す。

#### `once` / `subs` / `sid` — per-item fields on `D.wd[曜日]` entries

Weekday-master items (`D.wd[曜日][i]`) are either a plain string (legacy) or an object `{t, wk, once, subs, sid, notif, ...}`. **All writes to these items (and to `D.dly[i]`) must go through `itemRebuild(oldIt, patch)`** — it merges `patch` into a copy of the existing item (a `null`/`undefined` value in `patch` deletes that key) and collapses back to a plain string if only `t` remains. Building the replacement object inline (e.g. `{t:..., notif:...}`) instead silently drops any key not mentioned — this exact bug previously wiped `once`/`wk`/`subs` when only toggling notifications, and vice versa.

- **`once:true`** ("月内どれか1回でよい" — only one occurrence in the month needs doing) is only allowed when `wk` (week-of-month restriction) is set; going back to "毎週" auto-clears it. `wdOnceDoneOn(ds, ent)` looks for whether the item was already checked on an earlier applicable date **in the same month** — it only scans backward (`d < day`), never forward, so checking a later occurrence can never retroactively flip an earlier day's display (that would look like a past inspection record being rewritten after the fact). Notification firing (`checkTimeNotifs()`'s weekday-item loop, not `runPsgFusenCheck`) also skips items already satisfied via `wdOnceDoneOn`.
- **`subs`** is an array of installed-location names (e.g. department names) for items that need per-location sign-off (e.g. "各部署の生体情報モニタ点検"), selected via checkboxes from the shared **`D.wdDepts`** master (not free-typed per item — an earlier free-text-per-item design was replaced after real-world feedback, since retyping the same ward names on every item invites spelling drift). `openWdSubsModal`/`renderWdSubsModalBody` render one checkbox per `D.wdDepts` entry; `addWdDeptFromModal` lets an admin add a missing department to the master inline (saved immediately) without leaving the modal — but, like the other checkboxes, whether it ends up in *this item's* `subs` is only decided when `saveWdSubs` is clicked. **`sid`** is a stable id assigned once (`newSid()`) when the list is first saved, and is deliberately kept even if `subs` is later emptied — signoff progress is looked up by `sid`, not by item text, so renaming the item or removing/renaming a department in `D.wdDepts` never breaks the link (mirrors — and is a deliberate fix for — the weakness where `D.manual` keys by task name and breaks on rename). Per-location signoffs live in `D.pages[ds].subChecks[sid][fbSafeKey(name)] = {by, ts}` (a page-scoped field, not a new top-level `D` property — this makes the monthly reset automatic, since `wdSubProgress(ds, sid)` only scans pages within the current calendar month). The parent checklist item itself is **not** auto-checked when all locations are signed off — that requires a manual check.
- The **`once` checkbox is always rendered** in `renderWdlyList()` once `can('wm')`, even when the item has no week restriction (`wk` unset = 毎週) — it's shown `disabled` with an explanatory label/title rather than omitted entirely. It was originally hidden outright when `!weeks`, but the seed data's `月一BSM点検（第二 or 第四）` item is actually stored as a plain string (`wk` unset) despite its name, and with `weeks=null` every week-chip renders as "selected" — so an admin looking at that item saw no obvious next step to reach the `once` option. Showing it disabled-with-reason fixed the discoverability gap.

#### 曜日別業務の振替（`wdMoves` / `wdMvChecks`、2026-12-11）

祝日などで曜日別業務をその日にできないとき、別の日へ移す。CE・HD とも同じ関数（記述子に `mv`・`mvChecks` を足した：CE＝`wdMoves`/`wdMvChecks`、HD＝`hdWdMoves`/`hdWdMvChecks`）。
- **自動**：マスタの項目に `hm:true`・`hmFrom`（設定した日）を `itemRebuild` で持たせる（`togWdHm(isHd, i)`、表示は `wdHmLabelHTML`、権限 `wm`）。`hmFrom` 以降の祝日に当たった日は、次の平日（月〜金・祝日除く、`clNextWorkday`）へ移す。設定前の祝日には効かない（過去の件数を変えないため）。
- **手動**：その日の行の「振替」（`openWdMoveModal(isHd, ds, 本文, 今の行き先)`、権限 `cl`、前後 `WD_MV_RANGE`＝31日）→ 元の日のページに `dat[ns.mv][fbSafeKey(本文)] = {to, t, by, ts}`（`saveDPage`）。手動があれば自動より優先。戻すのは `wdMoveUndo`（元の日の行と、移った先の行の両方から押せる）。災害モードでは移せない。
- 判定は `_clWdMovedTo(ns, ds, ent)`（`{to, manual}` か null）と `_clWdMovedIn(ns, ds)`（前後31日のページの手動と、直前の平日までの祝日の自動を集める）。
- **元の日の行は消さない**（`_clMvAwayRow`、「→ 12/24 へ振替」、数えない）——消すと後ろの項目の `dat.checks` の位置がずれ、別の項目のチェックに化ける。**移った先の行のチェックは位置ではなく `dat[ns.mvChecks][元の日_本文]`**（`_clMkCk` の idx が `'mv:キー'`）——位置で持つとマスタの並べ替え（`_clRemapWd`）で行き先を失う。`wdMvChecks`/`hdWdMvChecks` は災害モードの記録欄（`OF_REC_FIELDS`）にも入れた。
- 数え方（`_clStatusNs`）・紙（`_paperChecklistRows`）・時刻の通知・次の予定は、元の日を外し移った先に足す。本文で項目を特定するので、本文を直すと手動の振替は外れる（`D.manual` と同じ制約）。

### 機器マスタ（`D.devMaster`）と機器の消し込み

設置部署（`D.wdDepts`）の機器版。台数が多いので **機種 → 機器（1台ずつ）** の2段で、機種・機器とも固定ID（`devNewId('dk'|'dv')`）を持つ。**消し込みは機器IDで記録する**（部署は名前で記録しているが、機器は改名・管理番号の付け替えがあり、名前で持つと台数分ずれる）。設置場所は `D.wdDepts` から選ぶ。CE/HD共通、権限は設置部署と同じ `wm`（マスタ）／項目への割り当ては共通業務 `dm`・曜日別 `wm`。

- 読み出しは必ず `devMasterOf()`（正規化した新しい配列）、書き換えは取ったものを直して `devMasterSave(m)`。
- チェック項目（`D.dly`/`D.wd`/`D.hdDly`/`D.hdWd`）は `itemRebuild` で `dev:{k:[機種ID＝全台。後で足した台も含む], i:[個別の機器ID], x:[機種丸ごとから外した機器ID], r:'day'|'month'|'cycle'}` と `sid`（設置部署と共用）を持つ。読み出しは `itemDev(it)`、対象機器は `devResolve(cfg)`（マスタ順・機種ごと）。設定画面は `openDevCfgModal(list, i)`（`DEV_LISTS` が4つのリストを束ねる）。
- 共通業務にも付けられるよう、`buildCL`/`buildHdCL` は `mkCk`/`mkHdCk` の7番目の引数に共通業務のマスタ項目（`dlyIt`）を渡す。`_clMkCk` の `it`（曜日別の項目）は once 判定に使うので、そこへ共通業務の項目を入れないこと。
- 消し込みは `D.pages[ds].devChecks[sid][機器ID] = {by, ts}`、状態は `devProgress(ds, sid, r)`。`day`＝その日だけ／`month`＝同じ月（`wdSubProgress` と同じ月次リセット）／`cycle`＝期限なし。全台そろった瞬間にそのページへ `devCycle[sid] = {ts, by}` を書き、それより後の消し込みだけを数える。新しいトップレベルDは増やさず、ページを走査して求める。
- 開いている日より後の日付のページは数えない（過去の日を開いたとき、後日の消し込みで「済」に化けないように）。
- 一巡の押し間違いは、完了時のトーストの「取り消す」（最後の1台の消し込みも外す）か、その日のパネルの「一巡を取り消す」（`devCycleUndo`）で戻せる。
- 親のチェック項目は全台そろっても自動でチェックしない（設置部署と同じ）。マスタから消した機器・機種の記録は残る（表示されなくなるだけ）。

### 終了時間の入れ忘れ（`endMissList` / `openEndMiss`、2026-12-28）

**決まりは1つ：今日の分は画面下のバー（`closeItems` の `ope`・`cath`・`mwend`）、前の日までの分は連絡表の上の帯。** 種類や時刻ごとに出し始めを変えない（一度 16:30・17時・翌日と分けて、ごちゃつくと言われて戻した）。
帯 `#end-miss`（`refreshEndMiss`。どの日を開いていても、`updateCloseBar`・毎分・`/data` 受信で見直す）→ 小窓 `openEndMiss()` でまとめて入れる。直す権限（症例・6MW・緊急は `ops`、OCは `duty`）の無い人には出さない。
- **対象は `endMissList(now)` が唯一の入口**。CE＝オペ・カテ・6MWの終了なし／OCの開始か対応済みがあるのに退勤なし（`oc`）／症例が `OC_LEFTOVER_START`（16:45、残り当番の始まり）を過ぎて終わったのにOCの記録が空（`ocnone`）、HD＝緊急透析の終了なし。さかのぼるのは `END_DAYS`（14日）。それより前は、終了ボタンが無かった6・7月の記録が残っているため出さない。
- `ocnone` は「対応なし」で `ocData.noResp = {by, ts}` を付けると出なくなる。
- 書き込みは `endMissAct` だけ：直前に `endMissList()` を引き直し、まだ空いている1件にだけ入れる。**症例の担当者には自分を足さない**（後から別の人が入れることがあるため。`opsToggleDone` とは違う）。OCは `ocSetDone` を通す（知らせ・翌日の出勤ルールは今までどおり）。
- 試験は `node .github/scripts/end-miss-test.mjs`（CI でも実行）。

### 消し込みバー（`.cbar` / `closeItems(ds)` / `updateCloseBar(ds)`）

Fixed bar at the bottom of the screen, shown only while a day page is open — `updateCloseBar(ds)` hides it and clears `body.has-cbar` when `ds` is falsy or `!D.pages[ds]` (e.g. via `showEmpty()`).

`closeItems(ds)` is the **single counting source** for the categories listed in its `cats` array (the numbered list below plus `mwchk`＝6MWの確認残り・`psgchk`＝PSGの確認残り, see the OPE / カテカード section) of "not finished today": ①自分あてメンションを含む未完了の申し送り（`extractMentions` に自分の名前が含まれ `m.done` でない `memos`） ②チェックリスト未了（`clStatus(ds).undone`） ③オペ終了未チェック（`opsItemFilled(it) && !it.done`） ④カテ終了未チェック（同上） ⑤タブレット未返却（当日分＋`tabletCarryOver(ds)` の前日以前持ち越し分） ⑥オンコール担当未設定（`!dat.ocData.staff`） ⑦入室時間未入力（`optime`：終了済み・中止以外で `opsItemTimeMissing(it)`。ジャンプ先は行の `.ops-time-warn`）。各カテゴリは `{mine:boolean}` を持つ `items[]` を返し、`mine` の判定は `taskSelfName()`（表示名がスタッフ名簿と完全一致→その名前／一致しなければ `D.stfLinks` で逆引き）。**アカウントが未紐づけのユーザーは常に `mine:false`**。

**`mine` はその日の担当枠と連動する**（`myDutyLabels(ds)`、`closeItems` 内で1回だけ呼ぶ）。スロットの `id` は「追加」のたびに `'slot_'+Date.now()` で再採番されるため、`dutyColorFor`/`FAIR_MERGE` と同じくスロットの `label` 文字列（部分一致：`オペ|OPE` → ope、`カテ` → cath）で照合する。オペ/カテ担当枠を持つ人は、症例行に自分の名前がまだ無くてもその日の ope/cath が `mine:true`。逆にどちらの枠も持たない人（フリー・機器管理・担当なしなど）は checklist が `mine:true` になる——共通業務の担い手という実際の運用に合わせたもの。担当枠の割り当て（担当カードのポップアップ `dutyAssign`・タッチ/マウスドロップ・`poolAssign`）は必ず `updateCloseBar(ds)` も呼び、割り当て直後に `mine` の再評価を反映させる。

**HD主観では③④⑥⑦（オペ・カテ・オンコール・入室時間）と 6MW・PSG の確認残りを数えない。** 詳細は「HD主観モード」節を参照。ジャンプ先が存在しないカテゴリを数えると「→」も「▶次へ」も無反応になる（`dashJump` は要素が無いと黙って何もしない）ので、**新しいカテゴリを足すときは、そのセレクタが両主観の日ページに存在するかを必ず確認すること。**

`D.pages[ds].closeSkip[key]`（`key` はカテゴリの `key`、`saveDPage(ds)` で保存）で「今日は対象外」をカテゴリ単位・その日限りで持てる。`closeBarSkip(ds, key)` がトグル、`renderCbarDetail()` の「対象外」／「戻す」ボタンから呼ぶ。

`updateCloseBar(ds)` は `closeItems(ds)` を集計し、`.warn`（🔴 今日・未了あり）/`.ref`（⚪ 今日以外を開いている・グレーの参照表示）/`.ok`（✅ 残り0）の3状態を切り替える。`body.classList.add('has-cbar')` は CSS 側で `.fb-toast`（`toast()` の一般トースト）・`#idle-warn`（自動ログアウトのカウントダウン警告）・`.notif-toast`・`#scroll-top-btn` の `bottom` をバーの高さぶん押し上げ、画面下端での重なりを防ぐ。`updateCloseBar(ds)` に単独の集中呼び出し口はなく、`updateOpsHeader(ds)`/`updateTabletBtnBadge(ds)` と同じ箇所（担当割り当て・OPS入力・タブレット貸出返却・申し送り投稿など）から都度呼ぶ。

**画面下端が隠れない仕組み（`--cbar-h`）**：バーは `position:fixed` なので、何も手当てしないとページ末尾がバーの裏に入る。`syncCbarHeight()` が**バーの実測高さ**を `--cbar-h` に流し込み、`.main`・`.sp`（サイドバーの各タブ）・画面下端の固定要素（`.fb-toast`／`#idle-warn`／`.notif-toast`／`#scroll-top-btn`）がすべて `calc(... + var(--cbar-h, 0px))` でこれを避ける。**決め打ちの数値に戻さないこと** — 以前は `.main{padding-bottom:80px}` 固定で、セーフエリアや端末の下部UI（`--vv-bottom` は最大160px）でバーが厚くなると末尾が隠れていた。`updateCloseBar`（表示/非表示・文言変更の後）・`syncCbarInset`（`--vv-bottom` はバーの padding に入るため）・`resize` の3経路から測り直す。バーが出ていないときは 0 になるので余分な余白は残らない。

**Android対策3点**（実機フィードバックで判明した「バーが出ない／出たり出なかったりする」不具合の修正）：①`updateCloseBar(ds)` の冒頭で `_cbarInputFocused` を `document.activeElement` の実態から毎回上書きする自己修復を入れている——`focusin`/`focusout` リスナー（入力欄フォーカス中はバーを隠す）は、フォーカス中の要素が `renderPage()` の `#main` 丸ごと差し替えで DOM ごと消えると `focusout` が発火せず、フラグが `true` のまま固まってリロードするまでバーが出なくなるため。②`.cbar` の `z-index` は `250`——スマホの全画面サイドバー（`.sb`=200）や `#pane-assign`（201）より上に置かないと、サイドバーを開くたびにその裏へ完全に隠れる。③`syncCbarInset()` は実測した下端インセットを、以前は120px超で一律0（補正なし）に捨てていたが、ナビゲーションバー＋ブラウザUIが厚い端末では平常時でもこれを超えてバーが沈む機種があったため、キーボード（200px超）と単に厚いUI（120〜200px）を分け、後者は160pxで捨てずにクランプするよう変更した。

### Shift Import

**Excelの読み込みは SheetJS 0.20.3 を公式CDN（`cdn.sheetjs.com`）から、使うときだけ読む（`XLSX_URL`・`xlsxThen(fn)`）。** 0.18.5 で npm/cdnjs への公開が止まり、修正版（CVE-2023-30533 細工したファイルでの prototype 汚染・CVE-2024-22363 ReDoS）は公式CDNにしか無い。**cdnjs の 0.18.5 に戻さないこと。** 版を上げるときは、勤務表とメーカー連絡先の取り込み結果が旧版と一致するかを架空のExcelで比べる。EmailJS も `@4.4.1` のように版を固定する（`@4` のままだと配布元の更新がそのまま全員の画面に入る）。

`parseShiftSheet(wb, fileName)` parses Excel → `D.shift[ym][name][day] = { shift, hd, oc }`. **The month comes from the sheet name first** (`202611`, `分202611`…): the in-sheet date (C2) is copied from the previous year's sheet and its year is sometimes left unchanged (the 2026 original had 2027 inside the 202611 sheet), so when the sheet name has a valid YYYYMM it wins and the preview shows a ⚠ line if the in-sheet date disagreed. The in-sheet date is used only when the sheet name has no year-month. `doSaveSIM()` protects days with existing duty assignments from being overwritten. Shift codes: `'CE'` (clinical engineer on duty), `'OC'` (on-call flag), HD day codes `['M','A1','A2',...]`, HD night codes `['準','準夜']`.

**区分けライン（ここから下はヘルプ、`D.shiftImpCfg = {helpAfter}`、2026-12-26 本人）**：サポート行に書かれていなくても、線より下の人は全員 `{shift:役割|'ヘルプ', help:true}` で入れる。線を引かなければ今までどおり。
- 人の読み取りは `simReadRows(grid, colToDay, start, lineRow)`（画面にもDにも触らない。`lineRow`＝線のすぐ下の人の行、-1＝なし）。`parseShiftSheet` は表を `_sim` に置くだけで、線を動かすたびに `simRender()` が読み直して確認画面と `parsedShiftData` を作り直す。人の行かどうかは `simIsPerson`（すぐ上に職員番号、または日付のセルに数字以外の文字。「CE勤務者数」などの集計の行を外すため）。
- 線より下の1日分は `simHelpCell`：HDの役割コード・準夜→その役割、CE・「ヘルプ」など→`'ヘルプ'`、休み・空→来ない日、本院での勤務（`shiftHnCode`）・OC・知らない文字→入れずに確認画面へ出す（黙って捨てない）。**職員番号・OC・宿直の印は付けない**（OC欄の自動入力・`D.stfNo` に混ざるため）。同じ名前が線の上にもいれば職員の行だけを使う。
- **線は行番号ではなく「職員の一番下の人」の名前で覚える**（人の増減で1段ずれると、職員がヘルプに化けるため）。取り込む前にマスタの勤務表インポートの欄（`renderShiftLineCfg`／`saveShiftLineCfg`、`adminLike()`）で名簿から選んでおける（本人：取り込むたびに決めたくない）。`simLineFind(people, cfg)` は、その人が1人だけ見つかれば `ok`＝すぐ下に線を引いて確認なしで通す（下のヘルプの顔ぶれは見ない）。見つからない・2か所にあれば `lost` で、選び直すまで保存できない（`simNeedsLine`）。すぐ上に人がいない表だけ `helpFrom`（一番上の人）で覚え、その上に人が増えたら `check`。確認画面の「ここから下」で動かして保存すると同じ設定が変わる（`simLineCfg`、保存前に `simCfgNoteHTML` が知らせる）。改名は `renameStaffKeys` が付け替える。
- 設定した人より下に新しい職員を足すとヘルプになる。名簿にいる人なら `simLineIssues` が確認事項に出す。
- 担当を割り当てた日の保護はヘルプにも効く（その日は前の内容のまま）。名簿を固定した日は `plResync` で反映し、職員⇄ヘルプの変化は `plHelpChanged` が拾う（手で足した人は除く）。
- 書けるのは管理者とデベロッパ（`'dev'`）。**本番でデベロッパが線を覚えさせるには `database.rules.json` の `shiftImpCfg` の反映が必要**（管理者は反映前でも使える）。
- 試験は `node .github/scripts/ops-type-help-test.mjs`（CI でも実行）。

### 勤務希望（`D.shiftReq`）

翌月などの勤務希望を、各職員がカレンダーで入力し、管理者が全員分を一覧で確認する（トップレベルタブ「📝 勤務希望」、`pane-shiftreq`、全ユーザーに表示・主観では出し分けない）。段1（入力・締切・一覧）・段2a（祝日・職員番号）・段2b（テンプレ登録とExcel出力）まで実装済み。

```js
D.shiftReq = { 'YYYY-MM': { 氏名: { '1':'休み', '2':'日勤希望', … } } }  // 日は文字列キー、値は D.shiftReqCodes の文字列（複数は「日勤希望＋OC×」のように「＋」でつなぐ）
D.shiftReqCodes = ['日勤希望','準夜勤希望','宿直希望','休み','有休','計画年休','夏休み']  // 単純な文字列配列という「形」は D.wdDepts/D.tablets と同型。初期値はこの7種（DEF_SHIFT_REQ_CODES）
D.shiftReqCfg = {}  // visibility:'self'|'count'|'all'、deadlines:{'YYYY-MM':'YYYY-MM-DD'} は読むときに補う（下記）
```

- **既定値は読むときに補う。** `D.eduCfg.levels` と同じ流儀で、`visibility`/`deadlines` は `D.shiftReqCfg` の初期リテラルに含めない（空 `{}` のまま）。`shiftReqVisibility()` は未設定なら `'self'`、`shiftReqDeadline(ym)` は未設定なら `''` を返す。**理由はドキュメント上の一貫性だけではない**——`var D = {...}` の初期化はバリデーションスクリプトが正規表現でトップレベルキーを機械的に拾うため、`shiftReqCfg:{visibility:'self',deadlines:{}}` のようにネストしたキーを literal に書くと `visibility`/`deadlines` も「D直下のプロパティ」と誤認され、5箇所ルールの偽陽性で落ちる（`autoDelCfg`/`makers`/`eduItems` の入れ子キーが validate.mjs の `NESTED` 除外リストに個別登録されているのと同じ問題）。空 `{}` のまま持ち回ればこの問題自体が起きない。
- **読み出しは4アクセサ経由に統一**：`shiftReqOf(ym, name)`（その人のその月の `{日:種類}`、存在しなければ `{}`）／`shiftReqCodes()`／`shiftReqVisibility()`／`shiftReqDeadline(ym)`。`D.shiftReq`/`D.shiftReqCfg` を直接読まない。
- **1日に複数の希望（2026-12-26 本人）**：値は文字列1つのまま、`SRQ_SEP`（＋）でつなぐ。主な希望（日勤・準夜・休みなど）は1日1つ、付け足せる種類（`srqOpt(code).add`。既定は名前が「×」で終わる種類・OC希望・早退希望＝`srqAddDef`、マスタの「ほかの希望と一緒に選べる」で `codeOpt[].add` に0/1）は何個でも。**値を種類名として直接使わず、`srqParts`／`srqMain`／`srqAdds` で分けて読み、作るときは `srqJoin`（主な希望→OC→マスタの順）を通す。** 設定は1日の値なら `srqOptV(v)`、種類1つなら `srqOpt(code)`。選ぶ画面は押すたびに `srqToggle(v, code)` で下書きを直し「決定」で保存（反対どうし＝`srqClash` は入れ替わる）。`auto` は主な希望についての印（自動の休みに OC× を足しても自動のまま、準夜を外すと休みだけ外れる）。種類の名前に「＋」は使わせない。Excel の文字は `srqXlCell(v)`：付け足しは上段（「OC×準×」と並べ、× で終わらない文字の後ろだけ空ける＝「OC 準×」）、主な希望は自分の上段・下段。主な希望が上段を使う種類（有休の「年」）には足さず `left` で返し、出力後の注意に出す（年休数の式が上段「年」だけのセルを数えるため。年休＋OC の書き方は本人が保留）。取り込み（`simReadRows`）は上段の「OC 準×」も OC と読む。
- **書き込みの唯一の入口は `shiftReqSave(ym, name, day, code)`**（`code` が空なら消去）。到達度と同じ理由で `saveDPaths([['shiftReq', ym, name, String(day)]])` を使い、全体保存で他の人の希望を後勝ちで消さないようにする。**削除は `null` を明示的に送るのではなく、先に `D` から `delete` してから同じパスを `saveDPaths` に渡す**——`saveDPaths` は指定パスの「いまの値」を読んでから送るため、削除後に呼べば読み取り結果が `undefined` になり、そのまま `null` としてFirebaseへ送られてキーが消える。既存の `saveDPaths` の使い方（値を読んで送る）にそのまま合うため `saveD()` へのフォールバックは持たない。書き込みのたびに `writeLog('勤務希望', …)` に対象月・氏名・日・種類（消去時は「消去」）を残す——管理者が代理で直したときの記録になる。
- **締切（`deadlines[ym]`、月ごと）**：`srqPastDeadline(ym)` は締切日の翌日以降を過ぎたと判定する（締切当日はまだ編集可＝「今日まで」）。過ぎると本人はカレンダーをタップしても `openShiftReqPicker` が開かずトーストで理由を出す。**管理者は締切を無視して常に編集できる**（`isAdmin` で判定をバイパス）。
- **見え方（`visibility`、全体共通の設定）**：`'self'`（既定）は自分の分だけ。`'count'`/`'all'` は、非管理者のカレンダーのマス目に「本人以外」の希望を**略字＋人数**で多い順に2つまで重ねて表示する（`srqCellExtraHTML`、残りは「+N」。略字は `srqShort`＝Excel出力と同じ `shiftReqMark`。氏名と種類を文字で並べると読みにくい、2026-12-28 本人）。内訳は日を押した画面の `srqOthersHTML`（`'count'` なら人数だけで名前は出さない。締切後も見るだけなら開ける）。**管理者はこの設定を経由せず、常に専用の全員一覧（月×スタッフのマトリクス、`renderShiftReqMatrix`）で全員分を見られる**——個人カレンダーに全員分を重ねると代理入力の妨げになるための判断。マトリクスは `.data-tbl`/`.data-wrap` を流用し、列（日）が多い月は横スクロールする。
- **まとめ入力（`openSrqBulk`、2026-12-28 本人）**：種類1つを、期間（月またぎ可・最長 `SRQ_BULK_MAX`＝366日、土日祝を除く切り替え）か選んだ日へ一度に入れる・消す。計算は `srqPlanMany(name, dates, code, overwrite)`（D を変えない。1日ずつ `srqSim`→`srqCheck` を順に通すので決まりは1日ずつと同じ。すでに主な希望がある日・上限・締切後・管理者だけの種類は飛ばして理由を返す。OC× などの付け足しは今の希望を残して足す）、保存は `shiftReqSaveMany`（押した時点の D で計算し直し、変わった日だけ `saveDPaths` 1回・ログ1行）、取り消しは `srqUndoMany`（あとから直された日は触らない）。**勤務希望の決まりを変えるときは `srqSim`／`srqCheck` を直すこと**（まとめ側に条件を書き足さない）。
- **管理者の代理入力**：`<select id="srq-stf-sel">`（`D.stfHidden` でない `D.stf`）で対象スタッフを切り替え、`_srqAdminName`（非永続）に保持。自分以外を選んでいるときはヘッダーとポップアップの両方に「👤 代理で入力中」を出す。
- **自分の解決は `taskSelfName()`**（表示名がスタッフ名と完全一致→その名前／なければ `D.stfLinks` で逆引き）。紐づいていない非管理者は入力欄自体を出さず理由を表示する。
- **種類マスタ（`D.shiftReqCodes`）に改名ボタンは無い。** 過去の希望は文字列としてそのまま `D.shiftReq` に残るため、改名すると過去分の表記だけ食い違う（使用物品マスタ・術式マスタと同じ制約）。追加・削除・並べ替えのみで `D.wdDepts` と同じ形（`renderShiftReqCodeList`/`addShiftReqCode`/`rmShiftReqCode`/`mvShiftReqCode`、マスタタブ🎯担当・スケジュールグループの `data-perm="mst"` セクション）。色分け（カレンダー・マトリクス・凡例）はコード文字列自体をハッシュして `MK_PALETTE`（メーカー連絡先と共通の7色）から選ぶ（`srqCodeColor`）——新しい色は定義しない。
- **`shiftReqCodes()` は空なら `D.shiftReqCodes` 自体を既定値で埋めてから返す**（旧 `getSchedPresets` と同じ流儀。`D.wdDepts` の素の `||[]` フォールバックとは違い、別配列を返すだけだと `rmShiftReqCode`/`mvShiftReqCode` の添字操作が実体の空配列に当たらず削除・並べ替えが効かなくなるため）。空にしても次回読み込み時に7種へ戻る——選択肢が0件だとタブ自体が使えなくなるための安全策で、`D.schedPresets` と同じ割り切り。
- 種類の選択はマスタからのボタン選択のみで自由記述欄が無いため、`detectPHI` は通さない（メーカー担当者名・ヘルプ職員名と同じ判断）。
- タブ追加は「Adding a top-level sidebar tab」の6箇所を通常どおり配線した。`D.shiftReq`/`D.shiftReqCodes`/`D.shiftReqCfg` は `/data` 全体の一部として届くため、`/tasks`/`/board` のような専用リスナーは無く、「表示中だけ再描画する専用リスナー」の項目は該当しない（タブを開くたび `renderShiftReq()` が最新の `D` から描き直す）。
- **休の上限・休める人数・パート・準夜の翌日（2026-12-04、12-11 見直し）**：すべて `D.shiftReqCfg` の中（新しいトップレベルDは増やしていない）。既定値は読むときに補う。試験は `node .github/scripts/srq-wdmv-test.mjs`（CI でも実行）。
  - 種類ごとの設定 `codeOpt = [{n, cnt?, adm?, off?:'blk'|'free'}]`（marks と同じく名前をキーにしない配列）。読み出しは `srqOpt(code)`（無ければ `SRQ_OPT_DEF`）、書き込みは `setSrqOpt(code, key, val)`（マスタの種類の行、`mst`）。`cnt`＝休の回数に数える、`adm`＝管理者だけが入れる、`off`＝その日は勤務しない（`blk`＝最低人数に達した日は本人が入れられない／`free`＝止めない：産休・病休・出張など）。
  - 休の上限 `restMax`（`srqRestMax()`、既定3）。その人のその月の上限は `srqRestMaxFor(ym, m, 氏名)`＝既定＋**土曜に準夜・宿直を入れた回数**（`srqSatBonus`、2026-12-11 本人）、パートは `Infinity`（表示は `srqMaxLabel`）。休める人数の上限 `restCap = {d0..d6, h}`（`srqRestCap(ym, d)`。**キーに d を付けるのは、数字だけのキーだと Firebase が配列に変えるため**。2026-12-11 に以前の「最低勤務人数 `minStaff`」から置き換えた。本番では minStaff は未設定だった）。パート職員は `part`＝氏名の配列（`srqIsPart`。改名は `renameStaffKeys` が付け替える）で、休の上限も休める人数も止めない（`srqCheck` の冒頭で通す。管理者だけの種類は止める）。編集は見え方（`visibility`）と一緒にマスタの「勤務希望の決まり」（`renderShiftReqRules`／`saveShiftReqRules`、`data-perm="adminlike"`＝移す前と同じ管理者とデベロッパだけ）。勤務希望タブの管理者の設定（`renderShiftReqSettings`／`saveShiftReqCfg`）は月ごとの締切日だけ（2026-12-04 本人）。カレンダーの上の種類の凡例は出さない（選ぶ画面にあるため）。休む人＝`srqNames()`（名簿の非表示以外）のうち off の種類（blk・free とも）を入れている人（`srqOffCount`、パートも数える）、状態は `srqDayState`（上限まであと1人＝warn・達した＝full）。達した日に止めるのは本人が新しく入れる `blk` の種類だけで、準夜明けの自動の休み（`sim.auto`）は止めない。
  - 準夜の翌日：`srqSim(ym, recs, day, code)` が入れたあとの姿を作る（D は変えない）。準夜（`srqIsNight`＝名前に「準夜」を含み「×」を含まない）を**1回**入れたら、翌日が月〜土（祝日除く、`srqNightRestDay`）のとき翌日に `srqRestCode()` を入れ `D.shiftReq[ym][氏名].auto[日]=true` で覚える（2026-12-11 本人：以前は2日続いて翌日が平日のときだけ）。休の回数に数える。準夜を外すと一緒に外す。本人が別の種類（土曜も準夜を続けるなど）を入れた日は上書きしない。月をまたぐ並びは見ない。宿直（`srqIsDuty`）の翌日は曜日を問わず `SRQ_DUTY_OFF`（職免、`off:'free'`・休の回数に数えない）を同じ仕組みで自動で入れる。
  - **`shiftReqSave` は `srqSim` → `srqCheck`（管理者だけの種類・上限・最低人数。本人は止め、`adminLike()` は確認だけ）→ 変わった日と auto の経路だけ `saveDPaths`。** 配列で届いた希望は書く前に素のオブジェクトに直す（配列のままだと auto が JSON に乗らない）。`shiftReqOf` の結果には `auto` キーが混ざるので、日を走査するときは `String(d)` で引くこと（Excel出力は `parseInt` で日以外を捨てている）。
  - 新しい種類は `SRQ_MORE_CODES`。管理者（`can('mst') && adminLike()`）が勤務希望を開いたとき `srqEnsureMoreCodes()` が1回だけ足し、足し終えた種類を `D.shiftReqCfg.moreDone`（種類名の配列）に覚える。あとで `SRQ_MORE_CODES` に足した種類だけが次に入る（消した種類は戻らない）。残りは「まとめて足す」ボタン（`addShiftReqMoreCodes`）。
  - 選べない種類（管理者だけ・休める人数に達した日の `blk`）は選ぶ画面で `disabled`（パートは管理者だけの種類以外は全部選べる）。休の上限だけは押すと申請画面（`srqOpenReq`）へ進む。
  - **休の申請**：`D.shiftReq[ym][氏名].req[日] = {c, note?, ts, by}`（キーがある＝申請中、休の回数・勤務できる人には数えない）。出す `srqReqSubmit`（管理者全員へアプリ内のお知らせ `srqNotifyAdmins`）、取り下げ `srqReqCancel`、管理者の判断 `srqReqDecide(ym, 氏名, 日, ok)`（承認＝`shiftReqSave(…, {approve:true})` で上限の確認を飛ばして入れ、req も消す／見送り＝req を消して理由を本人へ `srqNotifyUser`）。一覧は勤務希望タブの管理者ブロックの「休の申請」（`renderShiftReqReqs`、`srqPendingReqs` は全部の月）。理由は `phiHasBlock` だけ止める。
- **祝日（`D.holidayOv` / `jpHolidayName(ds)`）**：祝日判定の唯一の入口は `jpHolidayName(ds)`。元日・成人の日・建国記念の日・天皇誕生日・春分の日・昭和の日・憲法記念日・みどりの日・こどもの日・海の日・山の日・敬老の日・秋分の日・スポーツの日・文化の日・勤労感謝の日を計算し（`jpHolidayFixed(y)`）、振替休日（日曜と重なった祝日の直後の平日）と国民の休日（祝日に挟まれた平日）も加える（`jpHolidayCalc(y)`、年ごとに `_holidayCalcCache` でメモ化する純計算）。春分・秋分は天文学的な近似式（1980〜2099年向けの略算式）を使っており、2100年以降は係数がずれるため合わなくなる。**`D.holidayOv = {'YYYY-MM-DD':'名前'}` を `jpHolidayName` は必ず先に見る**——値が空文字ならその日を祝日から外す印、それ以外の文字列なら祝日名の上書き、または院内の創立記念日など計算に無い日の追加。マスタタブ🎯担当・スケジュールグループの「🎌 祝日」セクション（`data-perm="mst"`、両モード共通）から年ごとに一覧・追加・名前変更・除外・取り消しができる（`renderHolidayMaster`/`addHolidayOv`/`renameHolidayOv`/`excludeHolidayCalc`/`restoreHolidayCalc`）。**参照しているのは📝勤務希望タブと、共通業務の `hol_only`（祝日のみ）**——勤務希望はカレンダー（`renderShiftReqCal`）と管理者の全員一覧の日付見出し（`renderShiftReqMatrix`）を、どちらも日曜と同じ `var(--rd)` で塗り `title` に祝日名を入れる。共通業務の項目に `hol_only:true` があると `isDlyShownOnDate` が祝日（`jpHolidayName` が名前を返す日）以外で隠す（曜日のスキップ設定はその上で効く）。マスタの切り替えボタン（🎌祝日のみ）はHD共通業務（`renderHdDlyList` → `togHdDlyDay(i,'hol_only')`）にだけ置いている（休日加算のため）。**連絡表のカレンダー（`renderCal`）にはまだ適用していない。**
- **Excel出力（段2b、管理者のみ）**：勤務希望タブの「⬇️ Excel出力（管理者）」（`renderShiftReqExcel(ym)`）。管理者が部署の年度勤務表（.xlsx）を1回登録（`srqTplUpload`）し、「⬇️ ○年○月をExcelで出力」（`srqExportExcel`）で対象月のシートを埋めて書き出す。**ExcelJS（cdnjs、`EXCELJS_URL`）は押したときだけ読み込む**（`srqLoadExcelJS`。SheetJS（`XLSX`）は書式を保って書き出せないため別ライブラリ）。
  - **テンプレ本体は `D` の外（`/shiftReqTpl` = `{data:base64, ts, by, size}`）**、`D.shiftReqCfg.tpl` には名前・大きさ・日時・シート名だけ（ロボット配置図 `/robotImg` と同じ流儀。`D` に入れると保存のたびに約0.8MBを全員へ送り直し、1時間ごとのバックアップにも複製される）。書き込みはルールで管理者のみ。**本番で使うには `database.rules.json` の `shiftReqTpl` の反映が必要**（未反映だと登録時にトーストで知らせる）。プレビューは端末内（`localStorage` の `ce2_srqtpl`、判定は `roboIsLocal()`）。
  - **テンプレの配置（実物「分202703」で確認）**：AH2＝年・AN2＝月（数値。C2 は `=DATE(AH2,AN2,1)`）、3行目＝日付・4行目＝曜日・5行目（5〜6行結合）＝祝日名で、**いずれも値の直書きなので毎回書き直す**。D列から2列ずつ31日ぶん（D〜BM）、月末を超える列は空にして塗りも外す。7〜56行目が25人ぶん（2行1組、C列の上＝職員番号・下＝氏名）。希望は日付の左列に上段・下段で、赤字（`srqSetRed`）で書く。氏名・職員番号は黒のまま。**D7:BM56 と C7:C56 は出力前に全部消す**（テンプレに入っている休・育休・年などを持ち込まない）。58行目以降の日別 `COUNTIF` と BN列の個人集計は本体の文字を数える式なので触らない。定数は `SRQ_XL`。
  - **塗り（4〜56行目・日付ごとの2列）**：土＝theme 8（accent5）tint 0.8（#DBEEF4）／日・祝＝theme 9（accent6）tint 0.8（#FDEADA）／平日＝塗りなし。祝日判定は `jpHolidayName`（`D.holidayOv` を含む）。3行目は塗らない。書式は他のセルと共有されていることがあるので `srqSetFill` で書式オブジェクトを作り直してから塗る。
  - **出力は対象月のシート1枚だけ**（`分YYYYMM` があればそれ、無ければ最初の `分\d{6}`、それも無ければ1枚目を使い、他は削除。シート名は `分YYYYMM` に変える）。他のシートを参照する式（年度計 BO4 など）は参照先が無くなるので空にする。開いたときに式を計算し直させるため `fullCalcOnLoad` を立てる。テーマ（色の基準・日本語フォント）・結合・印刷設定・固定枠は ExcelJS がそのまま引き継ぐことを実物で確認済み。**既知の差**：書式を持たないセルの既定フォントが Calibri 11 になる（ExcelJS が書き出す既定フォントのため。元は ＭＳ Ｐゴシック 12）。
  - **Excelに書く文字**は `D.shiftReqCfg.marks = [{n:種類名, top, bot}]`（**種類名をキーにしない配列**＝Firebaseのキー禁止文字の心配が無い）。読み出しは `shiftReqMark(code)`、未設定は `DEF_SHIFT_REQ_MARKS` を読むときに補う（休み＝/休、有休＝年/休、計画年休＝計/休、夏休み＝/夏、日勤希望＝/CE、準夜勤希望＝/準、宿直希望＝/宿直）。マスタ「勤務希望の種類」の各行の2つの欄（`setShiftReqMark`、`mst` 権限。種類名は `data-code` で渡し onclick に埋め込まない）。上段・下段とも空の種類は、種類名をそのまま下段に書いて注意に出す。
  - 書けなかったもの（25人を超えたスタッフ・職員番号の未登録・文字未設定の種類）は出力後にボタンの下へ一覧で出す（`_srqExcelIssues`、非永続）。
- **職員番号（`D.stfNo`）**：`D.stfNo = {氏名:"職員番号"}`。勤務表インポート（`parseShiftSheet`）がスタッフの2行1組（職員番号行→氏名行）のうち職員番号行のcol2（数字）を拾い、取り込み確定（`doSaveSIM`）時に `D.stfNo` へマージする（氏名は取り込み側の既存正規化＝`fbSafeKey(col2)` をそのまま使い、番号専用の正規化は作らない）。プレビュー画面に「🆔 職員番号をN件 取り込みます」の1行が出る。スタッフ一覧（`renderStfList`、管理者限定）で氏名の右に表示・編集でき、書き込みは `setStfNo(name, val)` → `saveD()`。**氏名と同じく個人を指す情報のため `writeLog` には残さない。** 次の更新（勤務希望のExcel出力）で使う想定。

### PHI Detection

`detectPHI(text)` → `{ red, yellow, hits:[{s,e,lv}], text }`. `showPHIPopup(opts)` is the unified warning modal（`phiExcerptHTML` が `hits` の場所に色を付けて出す）.

**2026-12-25 作り直し（本人）**：以前は除外リストに無い漢字2〜4文字をすべて「氏名かも」としていて、普通の業務文の大半で警告が出て読まれなくなっていた。**「名前らしい漢字」だけで警告する形に戻さないこと。** 患者さんのことを書いていそうな文だけに絞る。
- **赤（`phiHasBlock`＝送信・保存を止める）**：フルネーム（一覧の姓＋名 `phiGivenLen`）・8桁の患者ID・カルテ番号（5桁以上）・生年月日（日付があるとき）。
- **黄（確認すれば送れる）**：〇〇様／〇〇さん＋前後40文字に診療の言葉（`PHI_CLIN`・`PHI_DISEASE`）／「患者」の直後の姓／号室。職員と同じ姓の「さん」は状態の言葉（`PHI_STATE`）があるときだけ、業者の話（`PHI_VENDOR`）も同じ。
- **出さない**：〇〇先生・登録済みの人のフルネーム（`phiKnownNames`）・地名・会社名・病名だけ・姓＋イニシャル・ID下4桁・機器や書類の番号。例外は「患者・診察・カルテ・Pt」が直前にあるときは使わない。職名の例外は名前に空白なしで付いたものだけ（空白をはさめば確認）。
- 名の一覧に無い名（姓＋漢字1〜3文字）は、「患者：」「患者名」の直後なら止め、診療の言葉が近くにあれば確認（`PHI_NOT_GIVEN`・`phiCommonWord` で地名・業務の言葉を除く）。見逃すと分かっている書き方：敬称も「患者」も無い姓だけ（「田中 穿刺困難」）、一覧に無い姓で敬称なし。
- **AI（外部）へ送る前の確認（kb.js の `kbPhiBad`・`kbPhiQ`）とエラー記録の伏せ字は `detectPHIStrict`**（以前からの厳しい判定＋新しい赤）。使いやすさのために緩めない。kb.js では `kbPhiRed` だけを通し、判定の関数が無い・失敗したときは「送らない」に倒す（古い画面が新しい kb.js を読むことがあるため）。
- 説明の文字列は操作ログに残るので、名前・番号そのものを入れない。氏名の説明には必ず「氏名」を含める（機器名・担当者名を書く欄は `phiNonName` で氏名以外だけを見る）。
- 直したら `node .github/scripts/phi-test.mjs`（架空の文。警告を出さない文・確認・止める文の3組）に例を足す。

- **Memos**: `postMemo(ds)` calls `detectPHI` explicitly.
- **`#main` free-text fields**: `initPHIGuard()` attaches a delegated `focusout` listener on `#main` — covers all `textarea`/`input[type=text]` added under `#main` automatically.
- **Board (`#pane-board`)**: Outside `#main` — `postBoard()` and `postBoardReply()` call `detectPHI` explicitly. Any new board input fields must do the same.
- **Memo inputs**: Exclude only `#memo-new`, `textarea.mp-ri` and `.mp-edit-form textarea` from the delegated check. A focusout popup intercepts the submit click. `postMemo`, `postMemoReply` and `saveMemoEdit` call `detectPHI` on submit. Respect `phiHasBlock` and run the confirmed action once for the same draft and session.
- **Tasks (`#pane-task`)**: Outside `#main` — `saveTaskFromModal()` calls `detectPHI` on `title+'\n'+desc` explicitly before persisting.
- **Makers (`#pane-makers`)**: Outside `#main`, so `initPHIGuard` does not cover its modals either. Only the 備考 field is guarded — `saveMakerFromModal()` calls `phiGuardText(note, ...)` explicitly. メーカー名・担当者名・電話番号・メールには**意図的に** `detectPHI` をかけない: `detectPHI` blocks full names, but the 担当者 field's whole purpose is to hold a manufacturer employee's name, so applying it there would permanently block legitimate input.

### Media Uploads

Storage paths: `manual/{taskName}/…`, `memo/{ds}/…`, `memo/{ds}/reply_…`, `board/…`, `board/reply_…`, `task/{taskId}/…`, `taskMemo/{uid}/{memoId}/…`. Everything except memos and manuals is images only. `uploadToStorage(path, blobOrData, cb)` and `compressImage(file, cb)` are the shared primitives; `mediaBufPreview(wrap, buf, onChange)` renders the pre-send thumbnails for the newer call sites (memo replies, tasks) — the four older per-feature preview renderers were left alone deliberately rather than migrated.

All image/video uploads (memo, memo reply, board post, board reply, manual, task) display immediately regardless of uploader — there is no admin approval gate. This was removed after real-world feedback that the review step was unnecessary friction; the earlier `pending: true` flag, the approve/reject UI, and the toolbar's pending-count badge were deleted outright rather than left dormant, since nothing sets `pending` anymore and no legacy `pending:true` records are known to exist in production. If a stray `pending:true` value is ever found on an old record, it is simply inert — no code reads that field anymore, so the media just displays like any other.

**Media records carry `size`** (uploaded byte count, `null` for the base64 fallback path — that data lives in RTDB, not Storage, so it must not be mixed into Storage usage totals). `uploadToStorage(path, dataOrBlob, callback)`'s callback is `callback(url, fallback, size)` — `size` comes from `snapshot.metadata.size` on successful Storage upload. All 6 call sites (manual/memo/memo-reply/board/board-reply/task+taskMemo) attach it next to `storagePath`. Existing records predating this change simply have no `size` key — nothing back-fills them.

**管理者向けストレージ画面（`renderStorageUsage`）の Firebase Storage 使用量は、開くたびに自動計測しない。** `measureStorageUsage()` がボタン押下時にだけ `fbST.ref('/').listAll()` を自前で再帰して全ファイルを集め（`listAll` は子孫を再帰しない）、Storage SDKの `getMetadata` を同時実行8本に絞って呼ぶ。用途別（`memo`/`board`/`manual`/`task`/`taskMemo`＋その他）の件数・合計サイズだけを表示し、**無料枠との比較バーは出さない**——RTDBの1GBと違い Storage の無料枠はプラン・リージョンで変わり、2024年9月以降 Spark（無料）プランは Cloud Storage for Firebase を新規サポートしていないため、固定値をアプリに書くと誤った安心・不安を与える。正確な使用量・請求額は Firebase コンソールの使用状況ページへのリンクに委ねる。

**`uploadToStorage` は既定で Storage を使わない（`_storageDown = true`）。** 本番のバケットは存在せず（404）、SDK はそれを最長10分再試行するため「送信中...」のまま止まっていた。Storage を使えるようにしたら `false` に戻す（そのときも12秒の時間切れ `STORAGE_UPLOAD_TIMEOUT_MS` で base64 に切り替わる）。

**画像は記録に埋め込まず `/media/{id}` に1枚ずつ置く（2026-10-18〜）。** 本番は Spark プランで Storage が使えず、以前は `_uploadFallback` が base64 を `media.url`/`.data` に直接入れていた。そのため連絡表・タスク・掲示板を受信するたびに全員が全部の画像を受信し、1回の受信4.4MBのうち3.7MBが画像、10月は月10GBの無料枠（ダウンロード）を超える見込みだった。今は `_uploadFallback` → `mediaStore(dataUrl, cb)` が `/media/{id}` に書き、記録には `'media:{id}'`（`MEDIA_REF`）を渡す——6つの呼び出し側は `url: url || fallback` のままで変更不要。表示は `mediaAttr(m, isVideo)`（HTML文字列）／`mediaApply(el, m)`（createElement）で仮画像＋`data-mid` を付け、`document.body` の MutationObserver が `mediaHydrate` → `mediaLoad(id)`（メモリ → IndexedDB `cenote-media` → Firebase の順）で差し込む。**画像を表示する新しい箇所は `m.url` を直接 `src` に入れず、必ずこの2つを通すこと**（入れると 'media:…' という壊れたURLになる）。消すときは `mediaDelete(med)`（Storage の実体と `/media` の両方。他人の `/media` はルールで消せない）。`/media` に書けないとき（プレビュー・ルール未適用・10秒の時間切れ）は従来どおり base64 を埋め込むので画像は失われない。端末の IndexedDB はログアウトでも消さない（消すとログインのたびに受信し直す）。`/media` は1時間ごとのバックアップに入らない（ロボット配置図と同じ。記録側の目印だけが入る）。**手動バックアップ（JSON、`exportBackup`）だけは書き出すときに画像を取り寄せて中身ごと入れる**（`_eachDMedia` で申し送り・返信・マニュアルの添付を走査。全部消えたときの最後の砦のため）。既存の埋め込み画像は管理者が一度だけ移し替える（`_isEmbeddedMedia` が残りを数える）。

### Fairness Check（CE公平性 / HD公平性）

担当表タブのサブタブ2枚。どちらも `asY/asM` の1か月ぶんを「スタッフ×列」の回数マトリクスにし、列ごとに最多(赤)/最少(青)を強調、`max−min ≥ FAIR_GAP_WARN`（既定3）で偏り警告を出す。`D.stfHidden` のスタッフは除外する。

| | 数える対象 | 列 | データ元 |
|---|---|---|---|
| `renderFairness()`（CE公平性） | CE担当枠の割り当て回数 | `FAIR_MERGE` で束ねた枠名 | `pg.duties` ＋ `getDutyCfg(pg)` |
| `renderHdFairness()`（HD公平性） | HDの役割が当たった回数 | `HD_DAY_CODES` 順（M→A1→…→B）＋ 準夜 ＋ 未知コード | `hdShiftWorkers(ds)` |

**表の組み立ては `fairnessHTML(o)` に集約してある。** CE版とHD版で違うのは「何を数えるか」だけで、最多/最少のハイライト・偏り警告・出勤日数バーは同じなので、ここを複製しないこと（CE/HDの双子関数がこれ以上増えるのを避ける）。`o` は `{counts, labelsOrder, workedDays, periodLabel, totalHead, dayUnit, note, emptyMsg}`。

- HD側が `buildHdRoster` ではなく **`hdShiftWorkers(ds)` を直接使う**のは、並べ替えや行の組み立てが要らないため。どちらも同じ関数（＝台帳）を通るので、日ページのHD担当表で役割を変えた分は自動で反映される。
- 準夜は `getShiftForDay` が `shift:'準', night:true` に正規化して返すので、`h.night` を見て `'準夜'` の1列に寄せる。`'準'` と `'準夜'` の表記ゆれを列として分けないこと。
- 警告列のヘッダーは地を `--warn-fg` で塗るので、文字色に `--sur` を当てて反転させている（これが無いとライトは暗地に暗字、ダークは明地に明字で読めない）。

### 本院の勤務（担当表タブの🏥本院サブタブ）

取り込みの入口は👥スタッフタブの勤務表インポート（`openSIM()`→`setSimKind('honin')`）の1か所だけ。全部署の年間勤務表（`hnParseBook` → `hnParseSheet`）から、本院スタッフだけを（部署は集計行 `HN_SEC_ENDS` で区切り、`OR勤務者数` より下の分院は読まない。A列の部署名は多くの月で空なので使わない） `/honin/{YYYY-MM}` に置き、`renderHonin()` が開いている月の分だけ読む。人数が多いので `/data` には入れない。月はシート名から取る（シート内の日付には誤りがある）。読み取れなかった月は取り込まず、確認画面に月を出す（`hnParseBook` の `skipped`）。全部署の勤務表を「分院」で選ぶと `hnIsAllDeptBook` が止める（読み進めると本院スタッフが分院の配置に混ざる）。開くたびと月を移すたびに読み直す（`renderHonin(true)`）。氏名は「数字だけの行のすぐ下」の行のC列。休暇の種類は勤務表のまま出す（2026-11-02 本人判断）。本院スタッフは分院の名簿・担当枠・配置・公平性に混ぜない。

本院へのヘルプは**分院の勤務表だけで判断する**（`shiftHnCode(上段, 下段)`、1日2列は `shiftCellPair` でつなぐ）：上段か下段に「本院」か「宿直」、または下段が「本」で始まる（本CE・本遅など）ならヘルプ。ただし下段が休み（`HN_OFF_RE` か「休」を含む＝振休・代休も）の日と、上段が「宿直明け」「前宿直」で下段が空の日は入れない（実物の「宿直明け／休」「前宿直／休」）。**`getShiftForDay` は hn のある人を CE・HD・宿直の一覧に入れず `res.hn` にだけ入れる**（OC の印だけは残す）——入れると月次自動割り当て（`si.ce` が候補）で分院の担当に割り当てられ、公平性の出勤日数にも数えられる。結果は `D.shift[ym][氏名][日].hn`（例「本CE・CE宿直」「ICU・CE宿直」「OR」）に入れ、マイ担当と配置盤の「🏥本院へ」に出す。本院の勤務表（`/honin`）からは判断しない。配置に関わらないので、担当を割り当て済みの保護日（`doSaveSIM`）でも `hn` だけは新しい勤務表の内容にする。

### 実績・教育到達度（担当表タブの🎓実績サブタブ）

「誰がどの仕事・症例・治療にどれだけ携わったか」の個人実績と、教育の到達度（5段階）。症例ごとの主・サブは記録しない——「教育者が付いているか」が実質的にその役割を果たすので、**到達段階は必ず人が押す**。件数から自動推定してはいけない。

**到達度・実績は「OPE／カテ／病棟外回り／機器管理／透析／特殊治療」の6分類に統一している。** 担当枠やHD役割（M・A1・…・B・準夜）は「その日どこに立ったか」であってスキルではないので評価単位にしない——枠ごとの回数は CE公平性/HD公平性タブが既に担当しているため重複させない。フリー・遅出フリーは実績にだけ「その他」として日数を出す（到達度は持たない。フリー中心の人の実績が全項目0日になって「何もしていない」ように見えるのを防ぐため）。

```js
D.eduProgress = {
  "松野 敏宏": {
    "cat:ope":                              { lv:4, by:"山田 太郎", ts:1756800000000, hist:[{lv,by,ts},...] }, // 大分類
    "ope:消化器外科|腹腔鏡下|低位前方切除術": { lv:3, by:"…", ts:…, hist:[…] },        // 細目（OPE/カテは科|中カテゴリ|術式）
    "ope:消化器外科|ロボット支援下|低位前方切除術": { lv:1, by:"…", ts:…, hist:[…] },  // ↑と同名だが別項目
    "cath:循環器内科|治療|PCI（ステント留置）":     { lv:1, by:"…", ts:…, hist:[…], goalFy:2026 },
    "hd:穿刺":                              { lv:5, by:"…", ts:…, hist:[…] },        // 階層なしの分類はそのまま
    "hdsp:PMX":                             { lv:4, by:"…", ts:…, hist:[…] }
  }
}
D.eduCfg = { ceEdu:false, levels:{ 分類id:{names:[…], can:N} } }  // 教育者欄を出すか（既定OFF）＋分類ごとの段階（未設定は既定の5段階）
D.eduItems = { ward:[], device:[], hd:[] } // 病棟外回り/機器管理/透析の細目マスタ（新設・空スタート）
```

- **キーが存在しない＝未評価**。`lv:0` は「未評価に戻した」記録（履歴を残すためキーごとは消さない。付けた段階をもう一度押すと戻る）で、読む側は `rec ? rec.lv : 0` なのでどちらも未評価に見える。`lv`：1=未／2=見学／3=介助／4=単独／5=指導可。押すたびに `hist` へ `{lv,by,ts}` を追記——現在値の上書きだけでなく履歴を必ず残す。書き込みは `eduSet`/`eduSetBulk`/`eduAddGoal`/`eduRemoveGoal`/`eduRestore` と改名の付け替え（`eduRenameKeys`/`renameStaffKeys`）だけを通し、`D.eduProgress` に直接代入しない。
- **到達度の保存は `saveDPaths([['eduProgress', 氏名, 項目key], …])`**（変わった項目だけを `update()` で送る）。`D` 全体の `saveD()` に戻さないこと——1回押すごとに約0.6MBを送り、同時に他の人が保存すると後勝ちで段階が消えていた。守りは `saveDPage` と同じ（初回受信前・古いアプリは送らない、全体保存の進行中・予約中は `saveD()` に任せる、失敗したら `saveD()` で送り直す）。
- **段階を変えたら「取り消す」付きのトースト**（`toast(msg, type, ms, {label, fn})`）を出し、`eduRestore(name, snaps)` で変える前の写しに戻す。**「まとめて設定」は既定で未評価の項目だけ**（`eduSetBulk(name, keys, lv, onlyUnrated)`）。以前は分類の全項目を上書きし、既に「単独」だった項目まで戻していた。
- **改名で到達度を引き継ぐ**：スタッフ改名は `renameStaffKeys(旧, 新)`（到達度に加え `D.stfLinks`・`D.stfHidden`・`D.stfEdu`・`D.stfNo` も移し、月ごとの入れ子である `D.shiftReq[ym][氏名]` は個別のループで移す。**氏名をキーにする `D` のマップを足したら、ここにも足すこと**——移し忘れると改名した人のその記録だけが旧姓のまま画面から消える）、術式マスタの科・中カテゴリ・術式と、教育項目・HD特殊治療の改名（✏️、`editEduItem`/`editHdTreat`）は `eduRenameKeys(catId, 旧の先頭部分, 新の先頭部分)`。移動先に記録があれば `eduMergeRec` で新しい方を残し履歴をつなぐ。過去の連絡表の症例名・治療名は書き換えないので、改名前の症例は「経験あり」の印・件数に数えられなくなる（使用物品マスタと同じ方針）。
- 実績サブタブを開いている間は、`/data` の受信で `refreshPerfIfOpen(justSaved)` が描き直す（他の教育担当が付けた段階が反映される。ポップアップ表示中・入力中・自分の保存直後は見送る）。
- **項目キーの名前空間**：大分類は `cat:<分類id>`（`eduCategories()` が返す固定6分類、id は `ope`/`cath`/`ward`/`device`/`hd`/`hdsp`）。細目は **OPE/カテだけ階層をキーに含める**（`ope:<科>|<中カテゴリ>|<術式>` / `cath:<同>`）。`ward`/`device`/`hd`/`hdsp` は階層が無いので `hd:<項目>` のまま。
- **キー生成は必ず `eduKey(catId, dept, cat, name)` を通すこと。** 理由が2つある。①**禁止文字**：術式名にFirebase RTDBが使えない文字（`. # $ [ ] /`）が入りうる（初期マスタの「OCT/IVUS」「VT/PVC」が実例）。素通しすると `set()` が同期throwし `_saveWriting` が立ったままアプリ全体の保存が止まる。②**同名術式**：実データの「低位前方切除術」は消化器外科の腹腔鏡下とロボット支援下の**両方**にあり（他に右半結腸切除術・左半結腸切除術・S状結腸切除術も同様）、術式名だけをキーにすると2つの到達度が同じレコードに混ざる。
- **キーと表示は別物として持ち歩く。** `eduCatItems()` が返すのは `eduItemOf()` の記述子 `{dept, cat, name, key, label}` で、`key` は `fbSafeKey` 済みなので**元の表記に戻せない**（`OCT/IVUS` → `OCT_IVUS`）。画面には必ず `label`（`中カテゴリ / 術式`）を使うこと。科は列見出しの `title` 属性と個人ビューの区切り見出し（`.edu-dept-sep`）に出し、並び順にも使う（ツリー順で返すので科ごとにまとまる）。
- **細目マスタの出どころ**：OPE=`D.opeTree`・カテ=`D.cathTree`・特殊治療=`D.hdTreatments`（いずれも既存マスタを流用）、病棟外回り/機器管理/透析=`D.eduItems.{ward,device,hd}`（新設・初期値は空。現場が「🎓 教育項目マスタ」から埋める）。**唯一の入口は `eduCatItems(catId)`**——マスタ全件を経験の有無に関わらず返す（決定：以前は「経験済み＋目標だけ」だったが、実データで確認したところOPE34+カテ15=計49術式に収まる規模だったため、マスタ全件を列にしてよいと判断を変えた）。
- **担当枠ラベル→分類idの変換は `eduDutyCat(label)`**（実績「配置の日数」の集計にだけ使う。到達度の大分類キーは常に `cat:<id>` 固定でラベル文字列に依存しない）。`/オペ|OPE/`・`/カテ/`・`/病棟外回り/`・`/機器管理/`・`/フリー/` の部分一致。**`slot.id` ではなく `label` 文字列で照合する**——`id` は「追加」のたびに `'slot_'+Date.now()` で再採番されるため、`dutyColorFor`/`FAIR_MERGE`/`myDutyLabels` と同じ理由。フリー・遅出フリーは `'free'` を返す（到達度分類ではなく実績の「その他」用）。
- **経験の有無・目標は項目ごとの印として添えるだけで、列の絞り込みには使わない。** `eduExperiencedKeys(name)` が全 `D.pages` を走査し、症例の担当者/HD特殊治療の実施者に名前があるものだけを拾う。戻り値は `{ 分類id: { 項目key: 表示ラベル } }` で、**キーで突き合わせ・ラベルを表示する**（`ope`/`cath`/`hdsp` の3キーのみ——`ward`/`device`/`hd` は経験を自動判定するデータ源が無いため常に空。教育者に名前があるだけでは経験済みにならない）。症例側の科・中カテゴリは `opsItemDept`/`opsItemCat` を通すので、自由入力の症例もマスタ選択の症例も同じ規則でキーになる。年度付きの目標は `eduAddGoal`（`goalFy`）で手動追加できるが、**候補はマスタ全件から選ぶ（自由入力は受け付けない）**——受け付けるとマスタ全件表示の細目一覧に出てこなくなり、目標が「見えない記録」になってしまうため。
- **マスタに無い自由入力の術式（OPE/カテのみ）で経験があるものは、個人ビューに「マスタに無い術式の経験がN件あります」と件数だけ注記する**（`eduFreeExpNoteHTML`）。教育担当が気づいてマスタへ追加できるようにするための注記で、列には加えない。
- **未評価とレベル1（未）を画面上でも区別する**——分けないと導入直後にスキルマップが全項目「未＝できない」に見え、ベテランの実態と食い違う。
- **段階は分類ごとに名前と数（2〜7）を変えられる**（`D.eduCfg.levels = {分類id:{names:[…], can:N}}`。実績画面の「⚙ 項目と段階」＝`openEduSettings` → `eduSaveLevels`、部分保存）。読み出しは必ず `eduLevels(catId)`/`eduLevelLabel(分類idか項目key, lv)`/`eduCanLv(catId)`/`eduLvColor(catId, lv)`/`eduLvClamp(catId, lv)` を通すこと（固定の段階名の配列を直接読む書き方は廃止した）。既定値は読むときに補う——`D.eduCfg` の既定リテラル `{ceEdu:false}` に `levels` を足さない。段階を減らして記録の `lv` が上限を超えたら一番上の段階として表示し、記録は書き換えない。
- **大分類は習熟率（％）**＝その分類の細目のうち `eduCanLv(catId)` 以上の項目の割合（`eduRate(name, catId)`、色は `eduRateBand(pct)` の20%刻み5色）。手で押す大分類の段階（`cat:*` キー）は廃止し画面に出さない（既存の記録は消さない）。症例数からの自動推定はしない方針のまま——習熟率は人が押した段階を数えるだけ。
- **個人ビューの並び**：📈習熟率カード（押すとその分類を開いて移る）→ 🎯今年度の目標 → 📌経験したのに未評価（`EDU_UNRATED_LIMIT` 件まで）→ 分類ごとの細目（絞り込み `_perfCatFilter`：すべて/経験あり/未評価/目標）→ 📊実績の件数（`_perfStatsOpen`、既定は畳む。印刷CSSの `.perf-stats` で紙には常に出す）。細目の行は段階の色付きチップ1つ（`eduItemRowHTML`）で、押すと段階ポップアップ。以前の「1項目に小さな5ボタン列」は押しにくく、34項目×5ボタンで画面が埋まっていたのでやめた。
- **段階ポップアップ `openEduLvPicker(name, key)` が段階を付ける唯一の画面**：個人ビューのチップ・スキルマップのマス・症例行（ツリー版）の担当者チップの🎓・HD特殊治療の実施者チップの🎓の4か所から開く。マスタに無い項目（自由入力の術式など）は開かずに知らせる（付けると一覧にもスキルマップにも出ない「見えない記録」になる）。未評価に戻す・今年度の目標のON/OFF・履歴もここ。症例行の🎓は業務のロック（`ops`）と関係なく `canEdu()` で出す。
- **細目のたたき台（`EDU_SEED_ITEMS`）は空の分類にだけ、設定画面のボタンを押したときに入れる**（勝手には入れない。AIが作った一般的な項目で、教育担当が現場に合わせて直す前提）。教育項目の追加・削除・並べ替え・改名は `eduItemAdd`/`eduItemRemove`/`eduItemMove`/`eduMasterRename` が共通の口で、マスタタブの `addEduItem`/`rmEduItem`/`mvEduItem` と改名モーダル（`confirmEditModal`）もこれを通す。
- **`perm_edu` はロックにしない。** `tab_master` と同じ「明示付与」の権限（`canEdu() = isAdmin || currentUser.perms.perm_edu`）にしてある。`D.lk` の既定は全解放（`D.lk={}`）なので、ロックにすると既定で全員が押せてしまう。ユーザー管理の「📑 タブ表示」ブロックから付与する。閲覧・記録は管理者と `perm_edu` 保持者のみ全員分、本人は自分の分だけ常に閲覧可（記録・段階変更は不可）。
- **教育項目マスタ画面は教育到達度6分類ぶんをまとめて編集できる。** 病棟外回り/機器管理/透析の細目（`D.eduItems`。編集権限は従来どおり `mst` ではなく `isAdmin || canEdu()`＝`eduItemMasterOk()`。`mst` を渡すと OPE/カテ術式マスタや担当枠まで触れてしまうので、余分な権限を渡さずに済ませる）に加えて、**オペ・カテの術式マスタ（`D.opeTree`/`D.cathTree`）とHD特殊治療マスタ（`D.hdTreatments`）もそのまま同じ画面に描く**——教育用の別リストは作らず、業務マスタ側の既存セクションと完全に同じデータを兼ねる（どちらから直しても同じ）ので、業務マスタ側のセクションは削除していない。この3つ（オペ・カテ・特殊治療）の書き込み系は `treeEditOk()`（`can('mst') || eduItemMasterOk()`）で判定する——業務マスタ（`mst`）からは従来どおり、教育到達度の権限だけを持つ人も同じ画面から編集できるようにするため、`D.eduItems` の権限とは別関数にしてある。**HD主観（`_viewMode==='hd'`）ではオペ・カテのブロック（`#edu-ope-block`/`#edu-cath-block`）を隠す**（HDに担当枠・症例の概念が無いため）。特殊治療は両主観で表示する。UIは `renderHdTreatList`（HD特殊治療マスタ。業務マスタ側・教育項目マスタ側の要素id〈`'hd-treat-list'`/`'edu-hd-treat-list'`〉のうちDOMにある方だけ描く）と同型の `renderEduItemList(kind)`/`addEduItem(kind)`/`rmEduItem(kind,i)`/`mvEduItem(kind,i,d)`（`kind` は `'ward'|'device'|'hd'`）。オペ・カテの術式ツリーは業務マスタ側の `renderTree`/`editTreeItem` をそのまま再利用し、`renderTreeAll(saveKey)` が `TREE_MOUNTS[saveKey]`（マウント先elIdの一覧）のうちDOMに存在する方だけ描き直す——`renderTree` 内の自己再描画（追加・削除・改名後の再描画）はすべてこれを通るので、業務マスタ側だけ開いていても教育項目マスタ側だけ開いていても両方が揃う。マスタタブの「🎓 教育項目マスタ」セクションは `data-perm` を使わない（pane-master Section Gating の対象外）——`renderEduItemMaster()` が `#edu-items-section`／`#edu-ope-block`／`#edu-cath-block` の表示切替を自前で行う。置き場所は🎓教育グループの `.mgrp-body` 直下で、そこは他セクションと同じ（マスタタブのグループ節を参照）。
- **`dat.hdCount.sp` の要素はオブジェクト形式**（`{n:治療名, staff:実施者[], edu:教育者[]}`）。旧形式（治療名だけの文字列）との後方互換は `hdSpNorm(v)` が担い、`hdCountSpArr`/`hdCountSpFilled`/`hdCountEnsureSpArr` の3アクセサが必ずこれを通す——**旧データを書き換えない**（読み出し時に正規化するだけ）。治療名を変更しても `arr[idx].n = ...` で `staff`/`edu` は保持される。
- **CE症例行の教育者欄（`item.edu`）は `D.eduCfg.ceEdu` が真のときだけ表示**（既定OFF・マスタタブのCEセクションで管理者がON/OFF）。`opsItemFilled()` には `edu` を条件として含めない——教育者だけ入って他が空の行は実質存在しないため、含めると空行が件数に混ざるリスクだけが増える。
- **対象スタッフは `D.stfHidden` でない `D.stf` のみ**（CE/HD公平性と同じ）。ヘルプ（`base:'help'`、`D.stf` 未登録）は実施者・教育者として記録は残る（`hdSpStaffCandidates`/`opsStaffCandidates` の候補には出る）が、実績ページ・スキルマップの対象一覧には並ばない。
- 実績の集計（症例件数・配置日数・OC件数など）は `eduStats(dsList)` が1回の走査で全スタッフ分をまとめて作る——個人ビュー・スキルマップ・CSVはすべてこの戻り値だけを読み、自前で数え直さない。`eduStats` の返り値は `cat:{ope,cath,ward,device,hd}`（配置日数）＋`free`（フリー日数）＋`ope`/`cath`/`hdsp`（件数・byName等、従来どおり）。透析は `hdShiftWorkers(ds)` に載っていれば役割コードを問わず `cat.hd` を+1（役割ごとの内訳は持たない——HD公平性タブの役目）。
- **スキルマップ（`renderPerfMapHTML`）は分類チップを常設**（総括／OPE／カテ／病棟外回り／機器管理／透析／特殊治療、`_perfMapCol`：`null`=総括、それ以外は分類id）。**列見出しクリックという隠し導線は廃止した**。総括は6分類の**習熟率（％）**で、マスを押すとその分類の細目マップへ移る。細目マップはマスタ全件を列にし、セルは「段階名の頭文字＋経験件数」（例`単 3`）——経験があるのに未評価の項目を見分けられるようにするため。**細目のマスを押すと段階ポップアップ**（`openEduLvPicker`、`canEdu()` のみ）で、その場で付けられる。経験件数は`eduMapCountSrc(catId)`が全期間`eduStats`の**`byKey`**から引く（OPE/カテ/特殊治療のみ算出でき、ward/device/hdは常に頭文字のみ）。**`byName`から引いてはいけない**——`byName`は術式名だけの集計なので、腹腔鏡下とロボット支援下の「低位前方切除術」に同じ合算値が出てしまう。`byName`は実績ブロックの「トップN内訳」用に別途残してある（あちらは読みやすさ優先で同名を合算してよい）。
- CE/HDの双子関数を増やさない方針を踏襲し、`renderPerf`/`eduStats` 等は**1つだけ**（`_viewMode` で分岐しない）——実績は「どちらの目で見るか」に依らない事実のため、CE公平性/HD公平性のような分割はしない。
- サブタブ `perf` を担当表タブに追加した際、印刷CSS（`body[data-print-sub="perf"] #print-sheet`）と `printSubTab()`/`exportSubCsv()`/`asPrevM`/`asNextM` への配線を通常どおり全て行った。**サブタブの行（`.asub`）は3ボタンまでは290px幅のサイドバーに収まっていたが、4つ目（🎓実績）を足すと `.sb{overflow:hidden}` で見切れることが実際に発覚した**——`.asub{flex-wrap:wrap}` を追加して2行に折り返すようにした。新しいサブタブ・ボタンをこの行に足すときは、290px幅で見切れないか必ず確認すること。

### 本院ヘルプへの分院ルールの説明（`D.hnEduItems` / `D.hnEdu`）

本院から分院へヘルプに来た人（配置盤の `base:'help'`）に、分院の決まりをどこまで説明したかを残す（2026-11-09 本人合意：対象はヘルプで来た人だけ・「説明した／まだ」の2段・付けるのは職員なら誰でも・名札から開く・項目は空スタート）。
- 項目は `hnEduItems()`（`[{id, t}]`）。編集は教育項目マスタの1区画（`#hn-edu-block`、`renderHnEduItemList`／`addHnEduItem`／`rmHnEduItem`／`mvHnEduItem`／`editHnEduItem`→`confirmEditModal` の `type:'hnEduItem'`）で、権限は `eduItemMasterOk()`。**記録は項目の id で持つ**ので、文言を変えても・並べ替えても記録は残る。項目を外しても記録は消さない（出なくなるだけ）。文言は `hnEduTextOk`（`phiHasBlock` だけ止める＝使用物品と同じ判断）。
- 記録は `D.hnEdu[氏名][項目id] = {by, ts}`。読み出しは `hnEduRec(name)`／`hnEduStatus(name)`、書き込みは **`hnEduSet(name, id, on)` だけ**（`saveDPaths([['hnEdu', 氏名, id]])` で1件だけ送る。災害モードでは記録しない）。書いたら `hnEduRefreshViews()` が配置盤の印・本院タブの一覧・開いているチェック表を揃える。他の人の✓は `/data` 受信で同じく描き直す。
- 入口：配置ボードのヘルプの名札の `hnEduMarkHTML`（`data-pl-act="hnedu"` → `bindPlacementDnD` → `openHnEduModal(name)`）。項目が1つも無いうちは印を出さない。担当のロック（`duty`）とは無関係に押せる。
- 一覧：担当表タブ🏥本院の上（`#hnedu-body`、`renderHnEduList`。`renderHonin` の冒頭で呼ぶので本院のデータの有無に関係なく出る）。対象は `hnEduPeople()`＝勤務表のサポート行（`D.shift[ym][氏名][日].help`）・固定した名簿のヘルプ・記録のある人、最後に来た日の新しい順。
- 書き込み権限：`hnEdu` は `'all'`、`hnEduItems` は `'edu'`（`DATA_WRITE_PERM` と `database.rules.json`）。**本番で一般職員が✓を付けるには `database.rules.json` の反映が必要**（未反映だと管理者以外の✓はサーバーに届かず、次の受信で消える）。

### Task Management (`/tasks`)

Independent Firebase path (like `/board`), not part of the `D` object — the "5 locations" rule for `D` properties does not apply. Cached client-side in `_tasksData` (mirrors `_boardData`'s pattern), rendered by `renderTasks()` (overview) / `renderTaskPerson(el, name)` (per-staff detail, toggled via module-level `_taskView`).

`swTab('task')` resets `_taskView = taskSelfName() || null` on every entry — the tab opens straight to the current user's own page when their account is linked to a staff name (same "always reset to a default sub-view on entry" convention as `swTab('assign')` resetting to the `at` subtab), falling back to the overview when unlinked. `taskMemoListHTML(today, opts)` renders the 🔒自分専用メモ block and is shared by both views, placed at the very top of the content (`opts.filter:false` skips the `_taskFilter` status filter for the personal page, since that page doesn't filter its task lists either). It only appears in `renderTaskPerson` when `name === taskSelfName()` — the memo data is always the viewer's own, so showing it while looking at someone else's task page would be misleading.

```js
/tasks/{taskId} = {
  title:     '...',                 // required, PHI-checked
  desc:      '...',                 // optional, PHI-checked, '' if empty
  assignees: ['松野 敏宏', ...],    // D.stf names, 1+ required
  status:    'todo',                // 'todo' | 'doing' | 'done'
  due:       '2026-07-20',          // optional, '' if unset
  media:     [{type:'image', name, url, storagePath, data}],  // images only
  createdBy: { uid, name },
  ts: 0, updatedTs: 0, doneAt: 0    // doneAt is 0 while not done
}
```

- **Attachments** are images only (no video) and live at `task/{taskId}/{ts}_{idx}_{file}` in Storage. Read them through `taskMediaArr(t)` — same Firebase array→object normalization as `taskAssignees`. `taskMediaHTML(t)` renders the card thumbnails; `taskMediaCleanup(list)` deletes the `storagePath`s and is called from `taskDelete`/`memoDelete` and from the save path for attachments removed while editing.
- Because uploads are async, **`saveTaskFromModal` reads every modal DOM value up front** into a `form` object and hands it to `_doSaveTask(id, form)` / `_doSaveMemo(id, form)`; those call `_uploadTaskMedia(prefix, cb)` and only persist + close the modal in the callback. Reading `task-md-st`/`task-md-due` inside the save function (as the old synchronous version did) breaks the moment the modal closes first. `_uploadTaskMedia` short-circuits when nothing new was picked, so attachment-free saves stay effectively synchronous.
- Modal-scoped attachment state is three module-level arrays reset by `openTaskModal`: `_taskMediaBuf` (newly picked, not yet uploaded), `_taskMediaKeep` (existing attachments still wanted), `_taskMediaDrop` (existing attachments the user removed — deleted from Storage on save, not on click, so cancelling the modal doesn't destroy anything).

- `assignees` is stored by **staff name**, not uid, so the load graph and per-staff view can key off `D.stf` directly. `taskAssignees(t)` normalizes Firebase's array→object coercion (same shape as `_boardMediaArr`).
- **Permission model is app-side, not Firebase-rule-enforced** (RTDB rules cannot inspect array membership against `auth.uid`): everyone can create/edit; `taskCanStatus(t)` additionally allows any assignee to cycle status; `taskCanDelete(t)` / `taskCanEditAll(t)` restrict to the creator or an admin. The `/tasks` RTDB rule hard-enforces two boundaries: the delete permission, and `createdBy.uid` immutability via `.validate` (must be a string on create, must equal the existing value on update — otherwise anyone could rewrite `createdBy` to themselves and then delete). See `database.rules.json` / `LATEST_DB_RULES`.
- `taskCycleStatus(id)` cycles todo→doing→done→todo (Notion-style tag click) and updates `doneAt`/`updatedTs`.
- Completed tasks are kept but **folded**: `taskDoneSectionHTML(sec, pairs, isMemo, today, forceOpen)` renders a single `✅ 完了（N件）▸` header (open state in the non-persistent `_taskDoneOpen[sec]`, `sec` = `'all'|'person'|'memo'`, default closed; forced open when the 完了 filter chip is on), and when opened each item is a one-line `taskDoneRowHTML` (✅ tag = revert to 未着手, title, done date). Clicking a title expands just that item to its full card (`_taskDoneItemOpen['t:'|'m:'+id]`, collapsed again by the card's ▴ button). Private memos fold the same way. The staff load graph shows only 未着手/進行中 bars (scaled by the larger of those two) — 完了 is a count under the name (`✅ 完了 N`), since the graph compares what each person is currently carrying and a done bar only shrank the others.
- **Attachments on done tasks/memos are deleted `TASK_MEDIA_KEEP_DAYS` (7) days after `doneAt`** by `sweepDoneTaskMedia()`, called from the `/tasks` and `/taskMemos` listeners and on `swTab('task')` — **never from `renderTasks`** (rendering must not write). Deliberately not at the moment of completion: `/tasks`/`/taskMemos` are outside every backup, so one mis-tap on the status tag would destroy the images irrecoverably; reverting within 7 days resets `doneAt` and keeps them. Cards show the deletion date (`_taskMediaExpireNote`). The `/tasks` rule lets any authenticated user update, so whichever client sweeps first wins (idempotent); memos are only swept on the owner's client.
- `taskPersist(id, t)` follows the optimistic-update pattern: mutate `_tasksData` + re-render immediately, then `fbDB.ref('/tasks/'+id).update(…)` with only the `TASK_FIELDS` keys (never `set(t)` — that would wipe comments) (local/preview mode skips the Firebase write, cache-only, same as `postBoard`). On write failure the `.catch` rolls the cache back to the previous value and re-renders (`taskDelete` likewise restores the deleted entry) so the UI never shows a phantom saved/deleted state.
- Listener setup/teardown mirrors `/board`: `fbDB.ref('/tasks').on('value', ...)` inside `fbInit()`'s `if (!dataListenerOn)` block; `fbDB.ref('/tasks').off()` plus `_tasksData={}; _taskView=null; _taskFilter='all';` on logout.
- **Assignment notification**: `_doSaveTask()` calls `notifyTaskAssigned(name, t)` for each name in `asg` that is **not** already in the previous `assignees` and is **not** `taskSelfName()`. That helper resolves the name via `getUidByName()` and pushes to `/notifications/{uid}` through the existing `sendNotificationToUid()` (which also fires FCM + EmailJS). The recipient's `startNotifListener()` → `showNotifPopup()` shows it in real time, or on next login if they're offline. Staff with no linked account are silently skipped.
- **コメント・未読・期限と完了の知らせ（2026-11-11）**：`t.comments = {cid: {uid, name, text, ts}}`（`/tasks/{id}/comments/{cid}` に1件ずつ書く。読み出しは `taskComments(t)`）。書き込みは `taskPostComment(id)`／`taskDelComment(id, cid)`（消すのは本人と `adminLike()`）。患者情報は投稿と同じ確認を通す（赤＝止める、黄＝確認）。**`taskPersist` は `set()` ではなく `TASK_FIELDS` の欄だけを `update()` で送る**——丸ごと書くと編集中に付いた他の人のコメントが消えるため。タスクの欄を足したら `TASK_FIELDS` にも足すこと。
  - 知らせはアプリ内だけ（`notifyInApp(uid, …)` → `/notifications`。メールは送らない＝`sendNotificationToUid` を使わない）。コメントは `taskNotifyRelated`（担当者＋作成者、自分と重複は除く、`type:'taskc'`・`taskId`）、完了は `taskNotifyDone`（作成者へ、`taskCycleStatus` と編集画面で完了にしたとき）。
  - 期限：`taskDailyCheck()` が1日1回（初回受信の6秒後・毎分の `checkTimeNotifs`、同じ日は端末内 `ce2_taskchk_{uid}` で何もしない）、自分が担当の未完了で前日（`d1`）・当日（`d0`）・超過（`over`）のものを、**自分あての** `/notifications/{uid}/due_{id}_{種類}_{期限}` に無いときだけ書く（端末を2台使っても1回）。タスク画面をまだ開いていなければ `/tasks` を `once` で1回だけ読む（常時受信はしない）。カードの表示は `taskDueHTML(t, today)`。
  - 未読：端末内の既読時刻 `ce2_taskseen_{uid}`（無ければ `taskSeenBase()`＝その端末で初めて使った時刻）と、届いたコメントの知らせの印 `ce2_taskunread_{uid}`（`startNotifListener` → `taskNoteNotifs`）。件数は `taskUnreadN(id, t)`、タブのバッジは `taskRefreshBadge()`。コメント欄を開く（`taskToggleComments`）と既読。描き直しは `taskSetBody(el, h)` を通す（書きかけのコメントとカーソルを戻す）。
  - 作るボタンは個人ページにも置き（`taskNewForView()` → `openTaskModal(null, false, 担当の初期値)`）、急ぎは `t.urgent`（`taskActSort` で一番上）、絞り込みは `_taskWho`（`all|mine|req`）。

### Private Memos (`/taskMemos/{uid}`)

Self-only notes shown at the bottom of the タスク tab (`#pane-task`). **Separate Firebase path from `/tasks`, and unlike task permissions this one IS rule-enforced**: `/taskMemos/$uid` grants read+write only when `auth.uid === $uid`, so no other user (admin included) can read them. Adding the RTDB rule is mandatory — without it the writes fail.

```js
/taskMemos/{uid}/{memoId} = { title, desc, status, due, media, ts, updatedTs, doneAt }
```

- Memos take the same image attachments as tasks, stored at `taskMemo/{uid}/{memoId}/{ts}_{idx}_{file}`. **The RTDB record is private but the Storage object is not** — `storage.rules` grants read to any authenticated user — so the path deliberately carries no title or other content, only ids.

- No `assignees` and no `createdBy` — ownership is the path itself.
- Cached in `_memosData`; listener ref kept in `_memoRef` (set in `fbInit()`'s `if (!dataListenerOn)` block, `.off()`'d and `_memosData={}` on logout so the next user never sees the previous user's memos).
- `memoPersist` / `memoDelete` / `memoCycleStatus` mirror the task equivalents including the optimistic-update rollback. `memoCycleStatus` copies the object before mutating (the task-side bug that made rollback a no-op).
- The modal is shared: `openTaskModal(id, isMemo)` hides the assignee block and swaps the store; `saveTaskFromModal(id, isMemo)` branches to `_doSaveMemo`. PHI detection still runs (blocking categories are refused, same as tasks).
- Memo contents are **never** written to `/logs`.

### Summary Period (OC集計 / 業務集計 / HD集計)

`renderOCSummary()`, `renderOpsSummary()`, and `renderHdSummary()` no longer iterate the days of `asY/asM` directly. All three go through:

- `_sumMode` (`'month'|'year'|'range'`), `_sumFrom`, `_sumTo` — module-level state shared by all three.
- `sumRange()` → `{from, to, label, multi}` (`multi` = spans more than one calendar month).
- `sumDsList()` → existing `D.pages` keys inside the range, sorted (string compare works for `YYYY-MM-DD`).
- `sumCtlHTML(pfx)` renders the 月／年／期間指定 switcher; `pfx` (`'oc'`/`'ops'`/`'hd'`) keeps the date-input ids unique because all three subpanes are in the DOM at once. 期間の指定・前後の月移動は `sumCtlHTML` が自前で持つので、`pane-sum` のヘッダーには月ナビを置かない（置くと同じ操作が画面に2つ並ぶ）。

When `multi` is true all three renderers add a per-month breakdown, the ops trend graph buckets by month instead of week (bar width shrinks via `BW`/`BG` so 12 groups still fit), and date cells show `M/D` instead of `D日`. `exportOcCsv()` / `exportOpsCsv()` / `exportHdCsv()` follow the same range and name the file via `sumFileLabel()`.

`sumShift(d)` は月モードなら前後の月（`asPrevM()`/`asNextM()` に委譲）、年モードなら `asY` を±1して3集計を描き直す。`sumCtlHTML` が期間ラベルの左右に `‹ ›` として出す（期間指定モードでは出さない）。**集計タブのヘッダーには月ナビを置かない**方針なので、ここを消すと「📅 月」を選んでいるのに表示月を変える手段が画面から無くなる（担当表タブで月を変えてから戻る、という操作を強いていた）。印刷時は「表示」を押す前でも選択中の集計の開始日・終了日を適用し、`sumRange().label` を見出しに使う。日付が片方でも空なら印刷を止める。

**表の並べ替え（`_sumSort` / `setSumSort` / `sumSortTh` / `sumSortRows`）**：CE明細・OC集計・HD集計の3つの表で同じ仕組みを共有する（表ごとに実装を書き写さない）。列見出しをクリックすると昇順→降順で反転し、**値が空の行は方向に関わらず常に末尾**に置く（未入力が先頭に並ぶのを避けるため）。`sumSortRows` は安定ソートなので、CE明細のグルーピングは「全体をソートしてからグループに割る」だけでグループ内も指定順になる。OC集計の「対応時間」列は開始時刻ではなく**対応の長さ（分）**で並べる（日跨ぎの退勤は24時間足して負にしない）。集計カード（科別・術式別・担当者別・使用物品別）は列が無いので `_opsCardSort`（件数順／名前順／平均所要順）を見出しの `<select>` で切り替える。**この状態はカードごとに持つこと**——1つの変数を4枚で共有すると、1枚を変えただけで他の3枚まで並びが変わり（各カードに選択欄があるので「このカードだけ」と読める）、担当者別だけにある「平均所要順」を選んだときに他3枚の選択欄が「件数順」表示に戻ってちぐはぐになる。

`setSumMode(m)` and `applySumRange(pfx)` call all three renderers unconditionally (`renderOCSummary(); renderOpsSummary(); renderHdSummary();`) regardless of which pane is actually visible — each renderer's own `if(!el) return` (element-existence, not visibility) is the only guard, and writing into a hidden pane's `innerHTML` is harmless. The calendar month-nav `asPrevM()`/`asNextM()`, by contrast, checks whether `pane-sum` is open and re-renders only `_curSumTab`'s sheet, since walking `D.pages` on every month click is wasted work when nothing will be shown — follow this existing asymmetry (unconditional in the two setters, display-gated in the month-nav) rather than "fixing" it to be consistent.

### Memo Move-to-Another-Day

Incomplete memo posts show a 📅 button (`.mp-move`) next to the 済 checkbox in `renderMemos()`, gated by `can('memo')` (`!locked`) — **not** `canDel`. Unlike delete, moving never rewrites `m.name`/`m.uid`, so it's safe to let anyone with memo edit permission relocate a post (not just the original author or an admin); the original author stays correctly attributed regardless of who performed the move. Clicking it opens `openMoveMemoModal(ds, idx)` (dynamic `.ov`/`.md` with a date input, defaulting to tomorrow), which calls `moveMemo(ds, idx, targetDs)`.

`moveMemo` splices the memo out of `D.pages[ds].memos`, tags it with `movedFrom: ds`, and pushes it into `D.pages[targetDs].memos` (auto-creating the target page via the same minimal structure as `_doPostMemo` if it doesn't exist yet, gated by `can('pg')`). **Because this mutates two different pages, it must use full `saveD()` — not `saveDPage()`** (per the page-scoped-only rule above). Moved memos display a small "(M/DDから移動)" annotation in `.mp-meta` when `m.movedFrom` is set.

**自動繰り越し（`carryOverMemos()` / `toggleMemoCarry(ds, mkey)`）**：申し送り1件ごとの `m.carry:true`（投稿欄の `#memo-carry` チェック、または投稿後の🔁。既定OFF、切り替えは📅と同じ `can('memo')`）。済にならないまま日付が変わると「今日以降で最初に連絡表がある日」へ移す（連絡表は作らない。先に1枚も無ければ残す。何日分たまっていても1回で行き先へ）。

- `m.origDs`＝最初に書かれた日（`memoOrigDs(m, ds)`＝`origDs || movedFrom || 今の日`。一度決めたら上書きしない。手動の `moveMemo` も同じ式で入れる）、`m.lastMove`＝`'carry'|'move'`。表示は `'carry'` なら「🔁 9/10から繰越（4日目）」（`memoCarryDays`、初日＝1日目の暦日）、`'move'` は従来の「(9/10から移動)」
- 最初の日には「→繰越」の記録を残す。**記録は `memos` 配列に混ぜず、別のキー付きオブジェクト**（CE `dat.memoCarry` / HD `dat.hdMemoCarry`、キーは `memoKeyOf(m)`、値 `{to, name, head, ts, doneDs?, delDs?}`）に持つ——配列に混ぜると `closeItems` のメンション集計・ダッシュボードの未済件数・`delMemo` の添字・横断検索・メディア掃除・`countEmbeddedMedia` がすべて拾ってしまう。`memoCarryStubsHTML(dat)` が `#memo-list` の末尾に出し、押すと `memoStubJump(to)` で行き先へ飛ぶ。済チェック（`doneDs`）・`delMemo`（`delDs`）・`moveMemo`（`to`。最初の日へ戻したら記録を消す）が `memoStubMark` で追随する。記録が別の日にあるときは2ページを書くので `saveD()`
- CE/HD両方を `MEMO_THREADS` で処理する。プレビューは `carryOverMemos` で端末内だけに保存する。共通の移動処理 `memoCarryApply` は渡された pages だけを変更する。
- **初回受信と日替わりは `memoCarryOnDayChange()`**。未同期・旧版・未接続・保存中は次の1分に見直す。繰越対象と行き先があるときに限り /data/pages の transaction で元・先・最初の日の記録を一緒に確定し、競合時には最新のページでやり直す。確定値は /data 受信で反映する。確認コマンドは `node .github/scripts/memo-carry-test.mjs` と `node .github/scripts/memo-safety-test.mjs`。
- メンション通知は繰り越しのたびに送り直さない（消し込みバーの「自分あて未完了」には毎日載る）

**前日以前の未完了申し送り通知（`priorUnfinishedMemos`）**：表示中の主観に属する本投稿だけを、全保存ページから走査する。`memoOrigDs(m, storageDs) < 今日`・現在の保存先日付が今日以前・`m.done`でないものだけを出し、未来日へ意図的に移した投稿はその日になるまで除外する。`memoKeyOf` と `memoOrigDs` を使い、`memoCarry`/`hdMemoCarry`の控えは通知件数に含めず、通知のために投稿を移動・複製しない。日ページのヘッダー直下に件数を置き、展開すると元の日付・CE/HD・投稿者・本文冒頭・現在の日付を示す。`priorMemoAlertJump` は保存先の日を開き、キーで再特定して `#memo-post-*` へ移動・強調する。同期直後に同じ日付のDOMが古い場合は `renderMemos` だけを更新し、送信欄と返信下書きを作り直さない。リスナー更新・完了・削除・移動・初回同期・毎分の日付確認で更新し、HTMLが変わらない限り展開状態を保つ。メンション設定に関係なく全員へ出すが、メールや毎日のポップアップは追加しない。

### Memo Editing (申し送りの編集)

投稿済みの申し送りは `✏️` から本文を編集できる（`editMemo` / `cancelMemoEdit` / `saveMemoEdit` / `_doSaveMemoEdit`）。

- **編集できるのは投稿者本人と管理者だけ**（`canEdit = canDel`）。移動（`mp-move`）は `can('memo')` があれば誰でもできるが、あれは本文を書き換えないため。**編集は本文そのものを変えるので削除と同じ範囲に絞る。**
- 対象の特定は `memoKeyOf`（`ts+uid`）→ `findMemoByKey`。**インデックスを使わない** — Firebaseのエコーで `memos` の並びが変わっても同じ投稿を指し続けるため（返信と同じ理由）。`_doSaveMemoEdit` は保存直前にもう一度引き直す。
- **`m.name` / `m.uid` は書き換えない。** 誰が最初に書いたかの表示は編集後も変わらず、代わりに `m.editedAt` / `m.editedBy` を記録して本文末尾に「◯◯ に △△ が編集」と出す。
- PHI検知は `postMemo` と同じ契約（`phiHasBlock(result)` なら送信を止め、それ以外は確認して続行可）。
- 保存は `saveDPage(ds)`（ページ単独スコープ）。`writeLog('申し送り編集', …)` に編集前後の冒頭20文字を残す。
- **「済」チェックと操作ボタン（✏️📅✕）は `.mp-actions` の1つのflex行にまとめる。** 以前はそれぞれを個別に `position:absolute` ＋ 固定の `right` 値で並べており、編集ボタンを足したときに位置計算を更新し忘れて「済」の文字がボタンの下に隠れた。**個別の絶対配置に戻さないこと** — 横並びなら表示されるボタンの数が変わっても自動で詰まる。

### 返事を書いた本人が直す（2026-11-29 本人）

返事・コメントは**書いた本人だけ**が直せる（管理者でも他人の返事は直さない。消すのは従来どおり）。小窓は `openTextEditModal({title, text, max, phi, onSave})` の1つを共用し、空にはできない。直したものには `editedAt` を持たせ、`editedMarkHTML(x)` が「（編集済み）」を出す。
- 申し送りの返信 `editMemoReply(ds, mkey, rid)`（`bindMemoListEvents` の `data-action="editMemoReply"`、`saveDPage`）、掲示板の返信 `editBoardReply(postId, rid)`（`/board/{id}/replies/{rid}` に text・editedAt だけ update）、タスクのコメント `taskEditComment(id, cid)`（同じく update。知らせは送り直さない）、改善要望のやり取り `fbEditComment(id, cid, role)`（本人は by:'user'、管理者・開発は by:'admin' のうち自分の分）、担当の希望 `dreqEdit(el)`（入力欄に戻して同じ id に書き直す。`_dreqEditId`。出した時刻・status・reply は元のまま）。
- 患者情報の確認は投稿と同じ基準（どこも赤＝止める、黄＝確認）。
- **改善要望の本人の書き換えは `database.rules.json` の `feedback/$id/comments/$cid` の変更（`!data.exists() || data.child('by').val() === 'user'`）の反映が必要**。未反映だと直せず、トーストで知らせる。ほかの4つはルール変更なし。

### Memo Replies (申し送りの返信)

Each memo carries `m.replies = { [rid]: {uid, name, isAdmin, text, media, ts} }` — **a keyed object, not an array**. `memos` itself is an array under `/data/pages/{ds}`, so a nested array would collide on index whenever two people reply at once; this mirrors the board's `/board/{id}/replies`. The key is `'r' + ts + '_' + uid.slice(0,8)`.

- Read replies through `memoReplies(m)` (sorted by `ts`, each entry tagged `_rid`) and their images through `memoReplyMediaArr(r)`.
- 投稿の「済」・移動・削除は表示位置を信用せず `memoActionTarget` でキーを照合する。返信は送信開始時のCE/HDを保ち、`_finishPostMemoReply` が画像送信後にも投稿キーで行き先を探す。同期時は該当日のスレッドで transaction を行い、保存できたときだけ `memoReplySent` が欄を閉じ、ログと通知を送る。失敗時は `memoReplyFailed` が再送用に入力を残す。プレビュー・災害モードは従来の `saveDPage` を通す。
- Replies take images only (`memo/{ds}/reply_{ts}_{idx}_{file}`); video stays on the top-level post. `delMemo` sweeps reply attachments too, so deleting a parent leaves no orphans in Storage.
- PHI detection follows `postMemo`'s contract — `phiHasBlock(result)` blocks the send. (`postBoardReply` does *not* honour `phiHasBlock`; do not copy that behaviour into new code.)
- **Mentions inside a reply send a notification but are not counted by the 消し込みバー.** `closeItems`'s `mention` category counts *unfinished memos*, and a reply has no individual 済 checkbox to clear.

`.memo-list` deliberately has **no `max-height`** — the list grows with its content. It used to be capped at 360px with an inner scroll, which hid how many memos there were; do not re-add an inner scroll.

`renderMemos` re-fills `#memo-list` with `innerHTML`, but `#memo-list` itself is a persistent element — `addEventListener` on it inside `renderMemos` accumulated one more handler on every render (this is why a single delete click could raise several confirms). Handlers now go through `bindMemoListEvents(el)`, which guards on an `el._memoBound` flag. Any new memo-list interaction belongs in that one delegated listener.

### Tablet Lending/Return (タブレット貸出・返却)

Digitizes the paper tablet loan log. Two data pieces:

- **Master `D.tablets`** — array of tablet names (strings), top-level D property (follows the 5-location rule; edited in pane-master's `📱 タブレット台帳` section via `renderTabletList`/`addTablet`/`rmTablet`, gated `can('mst')`, modeled on the PHS master).
- **CE/HDで台帳が分かれる**：透析室のタブレットはCEのものとは別の端末なので、マスタ（`D.tablets` / `D.hdTablets`）も貸出ログ（`dat.tabletLogs` / `dat.hdTabletLogs`）も別に持つ。分けないと片方の未返却がもう片方のヘッダーバッジ・消し込みバー・持ち越し判定（`tabletCarryOver`）に混ざる。**読み書きは必ず `tabletMaster()` / `tabletLogsOf(dat)` / `ensureTabletLogs(dat)` / `tabletLogsKey()` を通す**（`_viewMode` で切り替わる）。チェックリスト（`dat.checks`/`dat.hdChecks`）と違い、ログは id で引く独立した配列で添字の共有規約が無いため、関数を複製せずこのアクセサ1組で足りている。マスタ編集UIだけはCE/HDそれぞれの `data-mode` セクションに分かれている（`renderTabletList`/`renderHdTabletList`）
- **Per-page `D.pages[ds].tabletLogs`** — array of loan records `{ id, tablet, borrower, lentAt, returnedBy, returnedAt, returned, returnedDs? }`. Times are **minutes-from-midnight**. Use `tabletIsReturned(l)` for all open/returned checks: `returnedAt===0` collides with midnight, so new records store explicit `returned:false/true` and legacy records use return date/person/time compatibility. The CE and HD ledgers stay separate.

The day page does **not** show an inline tablet section (it would occupy too much space). Instead, `renderPage` adds a compact `📱 タブレット` button (`#tablet-btn`) to the page header next to 印刷, carrying a red `#tablet-btn-badge` showing the current unreturned count (glanceable 揃い確認; hidden when 0). Clicking it calls `openTabletPanel(ds)`, a modal `.ov`/`.md` (`#tablet-panel-ov`, max-height 85vh scroll, click-outside/✕ closes) whose body is filled by `renderTabletPanelBody(ds)`. That body shows the "現在貸出中: N台" summary (red when N>0), a record button, and a list/timeline toggle (`_tabletView`, `setTabletView` → re-renders the panel body). The **list** view shows each loan (green/red left-border by returned state) with 返却/削除 buttons; the **timeline** view (`buildTabletTimeline`) reuses the schedule grid structure — vertical time axis × one column per tablet — with returned loans as solid blocks and unreturned ones as red-striped blocks extending to the current time (today only, else axis end). Timeline is view-only; editing happens in the list. After any lend/return/delete, the handlers call `renderTabletPanelBody(ds)` **and** `updateTabletBtnBadge(ds)` so both the open panel and the header badge stay current.

`openTabletLendModal(ds, mode)` / `openTabletReturnModal(ds, id, mode)` are dynamic `.ov`/`.md` modals with tablet and borrower/returner fields. New lending is allowed only for today's date. Because the modals live **outside `#main`**, `saveTabletLend`/`saveTabletReturn` call `detectPHI` explicitly; the PHI confirmation callback also rechecks date and mode. A return modal remembers its loan ID, source date, mode, and opening date; save re-reads the record by ID and blocks a second return. All operations are gated by `can('tablet')`. **No Firebase rule change needed** — the ledgers live under `/data`.

### 改善要望（`/feedback`、ヘルプ → 改善要望）

- `renderFeedback()` は管理者・開発に受信箱と「自分も書く」、一般職員に投稿フォームと「自分の要望」を表示。本人は `fbLoadMine` が uid で絞った自分の記名分だけ読める。管理者メモは `/feedbackMemo` に分離し開発は閲覧のみ。移行は `fbMigrateMemos`。
- `fbLoadList` は開発のみ自分の `/feedbackSeen/{uid}` と最新300件の要望を購読。上部の件数から `fbOpenInbox` で未読一覧へ。初回以外の新着は短く知らせる。ログアウト・一般表示への切替・災害モードでは `fbStopInbox` で解除。プレビューは端末内で役割ごとに分ける。
- 既読と進捗は独立。本文か本人の最新返信が画面内に入った分だけ開発は `fbMarkDevSeen` が受信時刻を記録。管理者はログイン時と手動更新時の読み込み、ヘルプの未確認・返信件数、`fbMarkAdminSeen` による表示分の返信既読を維持。本人側は従来どおり `fbAdminActTs` と端末の既読時刻を比べる。
- 対応側の返信は `by:'admin'` と `authorUid` を保存し、修正は書いた本人だけ（旧返信で書き手がない場合は従来どおり管理者）。開発には進捗 `status` と `stTs`、自分の返信だけを書き込み許可。要望の削除は管理者だけ。返信の書きかけは画面内で保持し、アカウント切替時に破棄。

- **匿名（`anon`）のときは uid も名前も保存せず、`writeLog` も呼ばない**（writeLog は操作者名を自動で記録するため）。
- 本文は `#main` の外なので `detectPHI` を明示的に通す（赤＝止める、黄＝確認。2026-12-25 に判定を絞ったので黄も出すようにした）。
- 画像は `compressImage` → dataURL で本体に入れる（Storage は使えない）。ルールで1枚40万文字までに制限。
- 場所の初期値は「どの画面から来たか」（`swTab` が `_fbFrom` に記録）から推測する。プレビューは `localStorage ce2_feedback_pv` に保存して管理者画面まで試せる。
- **本番で使うには `database.rules.json` の `feedback`・`feedbackSeen`・`feedbackMemo` の反映が必要**（未反映だと送信・読み込み時にトーストで知らせる。自分の要望は読み込めない旨を表示する）。

### 担当の希望（`/dutyReq`、🙋）

職員が「この日はこの担当枠にしてほしい／できればご一考を」を前もって管理者に出す（2026-10-28 合意。正本は Obsidian `60_アプリ開発/2026-10-28_CENOTE担当希望と要望返信.md`）。

- **置き場所は `/data` の外の `/dutyReq/{uid}/{id}`**。見られるのは本人と管理者だけなので、`D` に入れると全員の端末に届いてしまう。一般職員は自分の uid 配下だけ、管理者は全体を `dreqStartListener` で受信する（ログアウトで `dreqStop`）。プレビューは `ce2_dutyreq_pv`。
- 形は日付指定（`ds`）／期間のどこかで（`from`〜`to`、最長92日）／期間なし（取り下げるまで）。担当枠は **id ではなく label で持ち、複数選べる**（`slots` 配列。id は追加のたびに振り直されるため）。読み出しは必ず `dreqSlots(r)`（配列のオブジェクト化と、以前の1枠の形 `slot:'名前'` を吸収する）。枠を選ばない「ひとことだけ」の希望もある。
- **「叶った」は保存しない。** `dreqDoneDs(r)` がその日（期間なら期間内の各日）の `dat.duties` を見て毎回判定し、選んだ枠の**どれか1つ**に入れば叶った。期間なし・枠なしの希望は判定しない。管理者は状態（`DREQ_ST`：受付中＝status無し／検討中 `consider`／対応予定 `plan`／見送り `skip`、`dreqSetStatus`）とひとこと（`reply`、`dreqEditReply`）を付け、そのたびに `replyTs` を更新する。表示の状態は `dreqState(r)`（見送り→叶った→期間終了→検討中／対応予定→受付中の順）。管理者の一覧は `DREQ_FILTERS`（進行中＝受付中・検討中・対応予定／各状態／すべて、`_dreqFilter`）で絞り込む。本人の未読は端末内 `ce2_dreq_seen_{uid}` と `replyTs` を比べる。
- 連絡表（CE）の「🎯 担当割り当て」見出しの右に小ボタン `#dreq-box`（`dutyReqBoxHTML` / `refreshDutyReqBox`）だけを置き、押すとその日に関係する希望（`dreqForDay`）を小窓（`openDutyReqModal(ds, true)` → `dreqDayHTML`）で開く。管理者は希望がある日だけ「🙋 希望 N」（受付中があれば橙）、一般職員は「🙋 希望を出す／希望 N」。**欄として担当カードの上に並べないこと**（2026-10-28、担当カードを押し下げて邪魔だと言われて小ボタンにした）。**担当の割り当て経路はすべて `updateCloseBar` を通るので、そこから `refreshDutyReqBox` を呼んで「叶った」を追随させている。** 予定タブの「🙋 担当の希望」（`openDutyReqModal(null)`、`#dreq-badge`＝管理者は受付中の件数、本人は見送りの未読）からは日付を問わず出せる・一覧できる。書き込みは `dreqWrite(uid, id, rec)` だけを通す。
- 月次自動割り当てには反映しない。「避けたい」希望・HDの役割は対象外。印刷では隠す。
- **本番で使うには `database.rules.json` の `dutyReq` の反映が必要**（未反映だと「サーバー側の準備がまだ」と表示し、保存は戻す）。

### 物品請求（`D.supReq`、📦 物品請求タブ、2026-11-24）

紙・Excelで管理していた物品請求。トップレベルタブ `pane-supreq`（全ユーザー・主観で出し分けない。トップページを作るときにそちらへ移す）。
- 1件＝`{n:品名, mk?:メーカー, model?:型番, qty?:数量(文字), note?, reqDs:依頼日, reqBy, reqUid, ts, ordDs?/ordBy?/ordUid?, rcvDs?/rcvBy?/rcvUid?, cxl?:{by,uid,ts}, upd?, updBy?}`。状態は保存せず `srState(r)`（取消＞受取済＞発注済＞請求済。請求済＝まだ発注していない）。
- **書き込みは `srSave(id, rec)` だけ**（`saveDPaths([['supReq', id]])`）。作りは `lendBook` と同じ：`DATA_WRITE_PERM` は `'rec'`、`syncSigMap` で1件ずつの経路、ルールの子 `$id` に `.validate`。**本番で一般職員が書くには `database.rules.json` の `supReq` の反映が必要**。
- 請求・発注・受取は全員。直す・取り消すのは入れた本人だけ（品目と取消＝`reqUid`、発注の取消＝`ordUid`、受取の取消＝`rcvUid`）。**ルールの `.validate` でも強制**：新規は `reqUid === auth.uid`、`reqUid` は変えられない、品目（n/mk/model/qty/note/reqDs/reqBy）と `cxl` を変えられるのは `reqUid` 本人だけ、`ord*`/`rcv*` は空のときに自分の uid で入れるか、入れた本人が直す・消すだけ。取消は消さずに `cxl` を付けて一覧に残す。完全に消すのは `isAdmin`（`srDelete`）。
- 発注・受取を入れたら依頼者へ `notifyInApp`（アプリ内だけ、type `'supreq'`）。自由入力は `lendCheckText`（赤の氏名以外だけ止める）。
- 一覧は未完了（請求済→発注済）が上、絞り込み `_srFilter`、検索 `_srQ`。`/data` 受信で `refreshSupReqIfOpen()`。
- **カテゴリ（`D.supReqCats`、2026-11-24 本人）**：請求とよく使う物品に固定ID `cat` を付ける（任意）。マスタは掲示板のカテゴリと同じ作りの別物（マスタタブ「備品・台帳」の「📦 物品請求のカテゴリ」、`mst`）。読み出しは `srCats()`（空なら `DEF_SR_CATS`。D は読むだけ）、書き換えは `srCatsForWrite()`、各記録は `srCatOf(r)`（マスタに無いIDは未分類）。一覧はカテゴリのチップ（`_srCat`）×状態のチップで絞る。よく使う物品から呼び出すとカテゴリも入る。
- **よく使う物品（`D.supReqItems`）**：一覧の「⭐ 登録」（`srItemFromReq`）か、請求するときの「よく使う物品にも登録する」で登録し、請求の入力画面の「⭐ よく使う物品から選ぶ」ボタン（`openSrItems(true)`＝入力画面の上にポップアップ、カテゴリ別に絞れる。押すと `srFillFromItem` で入れて閉じる）で品名・メーカー・型番・数量を呼び出す（備考は入れない）。部署で共通、誰でも1件ずつ登録・削除できる（`DATA_WRITE_PERM` は `'recd'`＝子 `$id` は職員も書ける・消せる、`/data/supReqItems` 丸ごとは管理者とデベロッパだけ。`syncSigMap` で1件ずつの経路。ルールは項目ごとの `.validate` と `$other: false` で知らない欄を拒否）。同じ品名・メーカー・型番は1つだけ（`srItemFind`）。書き込みは `srItemSave` だけ。ヘッダーの「⭐ よく使う物品」（`openSrItems`）で一覧・削除・そのまま請求。

### メーカー担当者連絡先 (`D.makers`)

Independent of any day page — a flat lookup table for manufacturer support contacts (機器トラブル時にすぐ電話できるように), reachable from `pane-guide`'s sibling tab `pane-makers` (📚 資料 → 🏭 メーカー, visible to all users).

```js
D.makers = {
  cats: [ { id:'mc_xxxxx', name:'...' }, ... ],   // array order = display order
  list: [ {
    id:'mk_xxxxx', cat:'mc_xxxxx',                // cat:'' means 未分類 (uncategorized)
    maker:'', person:'', tel1:'', tel2:'', mail:'', note:'',
    upd:'',                                        // 'YYYY-MM-DD'
    ts:0, by:''                                    // last-edit epoch ms / editor display name
  }, ... ]
};
```

- **Always read through the accessors** — `mkCats()` / `mkList()` / `mkFind(id)` — never `D.makers.list.forEach` directly (except inside the category-modal editing flow, which deliberately mutates `D.makers` in place before a single batched `saveD()`; see below). Firebase turns sparse arrays into objects, so all three accessors funnel through `normMakers(x)`, which normalizes `cats`/`list` to real arrays and fills in missing fields — same pattern as `taskAssignees`/`opsItemStaff`.
- **`onclick` handlers pass only the record `id`, never inline field values** (`mkEdit('mk_xxx')`, `mkCopyTel('mk_xxx', 1)`, etc. — never e.g. `onclick="mkEdit('${r.maker}')"`). A manufacturer name containing an apostrophe would otherwise break the generated `onclick` string (this class of bug has bitten this codebase before — see the `changelog` entry for staff/duty names with `'`). Card text itself still goes through `escH()`.
- **Excel bulk import (`openMkImpModal`/`doSaveMkImp`) is admin-only** (`isAdmin`, not `can('maker')`) — a single import can replace or delete on the order of a hundred records in one action, a blast radius roughly two orders of magnitude larger than editing one record, so it is deliberately not covered by the `maker` lock/per-user-permission model that governs individual add/edit/delete.
- **Category deletion never deletes records.** `mkCatDel(i)` in the category-management modal: if the category being removed still has records (`mkCountByCat`), it prompts for confirmation, then sets `cat:''` on every record that referenced it (moving them to the virtual "未分類" bucket, which only appears in the UI when it has ≥1 member) before splicing the category out of `cats`. The modal batches all category add/rename/reorder/delete edits into a single `saveD()` on close (`mkCatModalClose()`) rather than saving on every keystroke/click, since a ~150-record dataset makes a full-`D` write on every micro-edit expensive.
- **担当交代の履歴（`r.hist`）**：各レコードが `hist:[{person,tel1,tel2,mail,until,ts,by}]`（新しい順、`MK_HIST_MAX`=5件まで）を持つ。前任を別カードにしない（一覧に同じメーカーが並んで今の担当を探しにくくなるため）。読み出しは `normMakers` 内の `mkHistNorm`、積むのは `mkPushHist(rec, until, by)` だけ。**✏️（`openMakerModal(id)`＝誤字・番号の修正）では履歴を残さず、👤（`openMakerModal(id, true)`＝担当交代）だけが積む**——直すたびに履歴が増えないように分けている。検索は前任の名前・電話にも当て、前任だけに一致したカードは前任一覧を開いて出す。Excel取込（全入れ替え・更新）は「Excel側でそのメーカーが1行、手元でも1件」のときだけ担当者名の違いを交代とみなす（`mkImpHandoverTarget`。複数担当のメーカーは誰が誰に代わったか決められないため）。全入れ替えでも同じ担当なら履歴を引き継ぐ。
- **会社ごとのまとめ（2026-11-09）**：記録は今までどおり1件＝1人のまま、表示のときに「会社 → 担当者」にまとめる（`mkGroupCos(rows)`）。**会社は会社名だけで決め、カテゴリをまたいで1つ**（`mkCoKey(r)`＝`mkNorm(会社名)`、会社名が空の記録は1件で1社）。カテゴリは担当者ごとの「分野の印」（`r.cat`＝主な分野＋`r.tags`＝ほかの分野、読み出しは `mkRecCats(r)`）で、カテゴリのチップはその分野を持つ担当者で絞る。**記録を移し替えない方式にしたのは、移行で147件が欠ける心配をなくすため**。
  - **公開の切り替え**：`D.makers.tree` が true になるまでは、一般職員には今までの一覧（`renderMakersListFlat`／`mkCardHTMLFlat`、作り替える前のまま）を出し、管理者・デベロッパだけ新しい表示（`renderMakersListTree`）を出す（`mkTreeOn()`、2026-11-09 本人判断：ダブりの整理が済むまで扱いづらいため）。管理者には `mkTreeBanner()` が「管理者だけに出ています」と「🧹 整理」「全員に公開する」（`mkSetTree`）を出す。公開して落ち着いたら Flat 側は消してよい。
  - **整理の道具**（`openMkTidyModal`、管理者）：似た会社名（`mkCoreName` で株式会社・括弧書き・営業／技術などを外した芯が同じ）を `mkTidyMerge` で1社に（違いは備考の頭に【営業】のように残す）、会社・担当者・電話が同じ記録を `mkTidyDedup` で1件に（更新日の新しい方を残し、分野は `tags` に足す）。どちらも最初の1回だけ `autoSaveSnapshot`。
  - 代表番号は `mkCoReps(cat, name, members)`（`[{t, l}]`。1つ目の番号だけなら `mkCoRep`）：手で決めたもの（`D.makers.reps = [{cat, name, tel, tels:[{t, l?}]}]`、照合は会社名だけ、`tels` が空＝「なし」）があればそれ、無ければ `mkRepAuto`＝**2人以上が共通で持つ固定電話**（携帯 `mkIsMobile`＝090/080/070 は除く）の1つ。**代表番号は1社 `MK_REP_MAX`（5）つまで、番号ごとに名前 `l`（修理受付・夜間など）を付けられる**（2026-12-11 本人）。`tel` は1つ目の写しで、`tels` を知らない以前の画面のためだけに持つ（以前の形 `tel` だけは `mkRepTelsNorm` が `tels=[{t:tel}]` として読む）。reps へ書くのは必ず `mkRepRec(会社名, tels)`。担当者のカードには代表番号のどれかと同じ番号を出さない（`mkCardHTML` の第3引数）。選び直しは各会社の「✏️ 会社」（`openMkCoModal(key)`、会社名をまとめて変えるのもここ）と、ヘッダーの「🏢 代表番号」（`openMkRepListModal`）で、入力欄は共通の `mkRepEditorHTML(co)`（自動／番号を決める／なし）、読み取りは `mkRepFromEditor(wrap)`。
  - **`D.makers` へ書き戻すときは必ず `mkPut(cats, list, reps?)` を通す**（`{cats, list}` を直書きすると `reps`・`tree` が消える）。カテゴリを消したときは `reps` を未分類へ・`tags` から外す、Excelの全入れ替えはカテゴリ名で `reps`・`tags` を付け替える。
  - 1人だけの会社は開いたまま（枠1つ）、2人以上は既定で閉じて担当者名だけを出す。開閉は `_mkCoOpen`（非永続）、検索中は当たった会社を開く。検索は会社名か代表番号に当たれば全員、そうでなければ当たった人だけ。会社の並びは株式会社などを外した名前の順（`mkCoSortKey`）。更新日（`upd`）が `MK_STALE_DAYS`（365日）より前なら「⚠ 1年以上前」。タップで電話をかける機能は入れない（11/02合意）。
- Manufacturer/person/phone/email fields are intentionally excluded from `detectPHI` (see PHI Detection section above); only `note` is guarded.

### ナレッジ（`kb.js`、🔎 ナレッジ、2026-12-06）

掲示板・申し送り（CE/HD、返信込み）・業務マニュアル・OC対応フローを、自然な言葉の質問で探す画面（`pane-kb`、トップ／すべての機能の「ナレッジ」、全ユーザー）。正本の設計は Obsidian `60_アプリ開発/2026-12-05_CENOTEナレッジベース設計.md`。

- **コードは別ファイル `kb.js`**（index.html を太らせないため）。`swTab('kb')` が初めて開いたときに `kbLoad(cb)` で `kb.js?v=APP_SEQ` を読み込み、`kbRender()` を呼ぶ。index.html 側に置くのは `kbLoad`・`kbOcrOpen`・タブの配線と、`/data`・`/board` の受信で呼ぶ `kbOnData()`（読み込み前は無視）だけ。validate.mjs は kb.js の構文・関数名の重複・CLAUDE.md の関数名も見る。
- **検索は端末だけで動く**（外へ何も送らない）。`kbCollect` が記録を集め（キー：`b_{投稿id}`／`m_c_`・`m_h_{ts_uid}`／`u_{業務名}`／`o_flow`）、`kbIndex`（かな漢字は2文字ずつ・英数字は1語。見出しは2倍）→ `kbRank` が 文字の一致（BM25）と意味の近さ（ruri-v3-30m、`KB_SEM_MARGIN` 以内だけ）を順位で混ぜ（RRF）、種類の重み（`KB_KIND`、短い申し送りは軽く）と新しさで並べ、ほぼ同じ本文は `kbDedup` で1件にまとめて新しい方を残す。「ぴったりの記録が無い」は `kbWeak`、どこにも無い言葉は `kbMissingTerms`。
- **意味の検索のモデルは自前で置く**（`models/ruri-v3-30m/`、q8 で約37MB。外部のモデル置き場は使わない＝`env.remoteHost` を自分の `models/` に向ける。`localModelPath` に http の住所を入れるとブラウザ版はファイルの有無を確かめずに失敗するので戻さない）。Transformers.js は jsDelivr から module Worker で読む（`kbWorkerSrc`）。sw.js は `/models/` を素通しし、`transformers` で始まるキャッシュを消さない。
- 意味の数値は `/kb/vec/{記録キー} = {h, s, v, ts}`（256次元を8bitに縮めた base64、`kbQuant`）。**画面を開いた端末が足りない分を作って書く**（`kbFillVecs`、本文が変われば `h` が変わって作り直し）。端末の IndexedDB `cenote-kb` に写しを持ち、2回目からは `ts` 以降の差分だけ読む。モデルや作り方を変えたら `KB_VEC_VER` を上げる（全部作り直しになる）。
- **AIの答え（任意、既定オン・端末ごとに切り替え `ce2_kb_ai`）**：上位 `KB_AI_N` 件を `kbMask` で伏せ字（職員・医師・メーカー担当者の名前、電話・内線、パスワード、@の宛先）にして中継役（`worker/`、Cloudflare Workers）へ送り、Gemini の答えを `kbCheckAnswer` で確かめて（根拠の番号が無い・範囲外なら出さない）から `kbUnmask` で戻して出す。質問は `kbPhiQ`（伏せ字の後の質問に、氏名を含む赤が1つでもあれば）に当たれば言い換えにも答えにも送らない。根拠の本文も `kbPhiBad`（伏せ字の後の文で、氏名を含む赤が1つでも）に当たれば本文を送らない（番号は保つ）。**中継役の住所は `KB_AI_URL`（2026-12-06 に `https://cenote-kb.cenote-kb-lbgo7.workers.dev` を設置。空にするとAIの部分を出さない＝止めたいときの手段）**（端末ごとの試しは `ce2_kb_ai_url`。ログインの証明を送る先になるので `*.cenote-kb-lbgo7.workers.dev`（`WORKER_OWN_RE`＝自分たちの中継役） だけ・プレビューか管理者とデベロッパだけ受け付ける）。中継役は Firebase の IDトークンと `/access`・`/admins`（覚えておくのは1分）を確かめ、1人1日30問。回数を数える KV が無いと動かない（503）。置き方は `worker/README.md`。
- **AIが道具を使って考える（`kbAgent`、2026-12-11 本人：横断検索を強くしただけでなく、質問に対して筋道を立てて答えてほしい）**：AIの答えを使う設定のとき、`kbSearch` は以前の「言い換え→まとめ」の代わりに `kbAgent(q)` を呼ぶ。AIは質問を読んで「道具」を選ぶだけで、**道具を動かして数字・記録を出すのは端末**（AIは数え間違えるため。数字は必ず道具の結果を使わせる）。1手ごとに受付の `/agent` を呼び（Gemini の function calling、`toolConfig` は `ANY`＝毎回どれかの道具を呼ばせ、結論も道具 `answer` で書かせる。最後の1手（`KB_AGENT_STEPS`＝6）は `answer` だけ許す）、返ってきた道具の呼び出しを端末で動かして結果（伏せ字）を返す、を繰り返す。返事の `thoughtSignature` は必ずそのまま返す（Gemini 3 の決まり）。
  - 道具の一覧の正本は `worker/src/ask.js` の `AGENT_TOOLS`（説明文・引数）と `SYS_AGENT`。端末の実体は kb.js の `KB_TOOLS`（`search_records`＝`kbAgSearch`、`count_cases`＝`kbToolCountCases`、`count_work`＝`kbToolCountWork`（oc・hd・mw・psg・duty）、`get_day`、`get_shift`（31日まで）、`get_master`、`app_help`＝`kbToolAppHelp`（使い方タブの `GD_CARDS`・`GD_FAQ` から近い項目））。最初の文に今日の日付と「質問した人」（`taskSelfName()` を伏せ字で）を入れる。**名前をそろえること**（kb-test が照合する）。数え方は集計タブと同じ（`opsItemsOf`・`opsItemFilled`・中止は別に数える・`mwCount`・`hdCountTotal` の区分）。明日以降の日の分は `upcoming` として分けて返す。
  - 伏せ字：結果は `kbAgMask` で、人の名前が入る欄（`KB_AG_NAME_KEYS`・担当者別の `groups` のキー・職員の一覧）は値ごと `kbPh` で置き換え（名簿に無いヘルプの人も漏らさない）、ほかの文字は `kbMask`。名簿は `kbAgNames()`（職員・メーカー担当者・勤務表の名前）。AIが道具に渡した伏せ字は `kbAgUnmaskArgs` で戻して使う。申し送り・イベント・探した記録の本文は伏せ字の後に `kbPhiBad` で確かめ、赤があれば送らない。
  - 根拠：道具の結果ごと（探した記録は1件ごと）に番号 `n` を振り、答えの [n] と照合する（`kbAgCheck`、範囲外の番号があれば答えを出さない）。画面は答え＋「こう調べました」（手順と根拠。名前は戻して出す。`kbEvHTML`）。番号を押すと `#kb-e-n` へ。
  - 受付の回数は手の数で数える（`LIMIT.agent`＝1人1日120手。1問でおよそ2〜4手）。受付が古く `/agent` が無い（404）ときは以前の `kbExpand` に戻る。プレビューは `kbAgentMock`（決まった手順で道具を動かす）。
  - 本番のデータと本物の Gemini で試す：`GEMINI_API_KEY=… node tools/kb-agent-eval.mjs "質問"`（読むだけ。表示は伏せ字のまま。`--dry` はAIを呼ばず道具だけ動かす。`--serve` は手元の中継役（127.0.0.1:8787）で、localhost のプレビューのナレッジが本物の Gemini で答える（`kbAgentLocal`。動いていなければ見本 `kbAgentMock`）。index.html から道具が使う関数を名前でたどって切り出す）。
- **AIの言い換え（`kbExpand`）**：AIの答えを使う設定のとき、まず元の質問で探して出し、同時に質問を伏せ字にして受付の `/expand` へ送り、返ってきた検索語（`kbExpandTerms`、8語まで）を足して探し直して差し替える（8秒で打ち切り、失敗したら元の結果のまま）。「含む記録はありません」は元の質問で判断する。答え（`/ask`）はその後の結果で作る。受付の1人1日の上限は 言い換え40・答え30・書き起こし20。
- **写真の書き起こし**：掲示板の画像付き投稿の「写真を文字に」（書いた本人と `adminLike()`。ルールでも、職員は自分の投稿（`/board/{id}/uid`）にだけ書ける）→ `kbOcrOpen(投稿id)` → 患者情報が写っていないことの確認 → 中継役 `/ocr` → 直して保存 → `/kb/img/{投稿id} = {t, ts, uid}`。検索の対象に入り、結果には「写真の文字」と出す。
- **横断検索はナレッジにまとめた（2026-12-06）**：🔍ボタンと Ctrl/Cmd+K は `openSearch()` → ナレッジ。以前の横断検索のモーダルは外し、`_doSearch(q)` は「連絡表の記録」を探して `[{ds, snippets}]` を返すだけにした（空白で区切った言葉が同じ日に全部出てくる日、新しい順に100日まで。担当は枠名、症例はオペ／カテ・担当者でも当たる）。ナレッジは `kbRecHTML` でその結果を並べ、決まり・知識の記録が弱いときは先に出す。押すと `kbOpenDay(ds)`。
- **評価**：`tools/kb-eval.json`（20問、正解の投稿キーの末尾）と `node tools/kb-eval.mjs [--nosem|--ai]`（本番を読むだけ。本文・名前は出さない）。2026-12-06：上位5件に正解 18/18、言い回しを変えた6問は 4/6（`KB_SEM_W`・`KB_REC_W`・`KB_RRF_K` はこの結果で決めた。変えたら測り直す）。記録の無い2問のうち「停電の透析室」は `kbWeak` では見分けられない（意味の近さの数値が正解のある問いと重なる）ので、「記録なし」の判断は AI の答えに任せる。単体試験は `node .github/scripts/kb-test.mjs`（CI でも実行）。
- **本番で使うには `database.rules.json` の `kb` の反映が必要**（未反映だと意味の数値は端末にだけ残り毎回作り直し、写真の文字は保存できない）。

### 資料（ドライブ）（`drive.js`・`worker/src/drive.js`、2026-12-28）

Googleドライブの**専用フォルダ1つ**を、中継役を通して読むだけの画面（`pane-drive`、すべての機能の「資料（ドライブ）」、一般職員も可）。本人が行う設定の手順は `worker/DRIVE_SETUP.md`。
- **`DRIVE_URL`（`index.html`）が空のあいだは、どこにも入口を出さない**（`driveOk()`。プレビューは架空の見本 `drvSample`）。災害モードでも出さない。使い方のカード `GD_DRIVE` も `driveOk()` のときだけ足す。試し用の上書きは `localStorage.ce2_drive_url`（`*.cenote-kb-lbgo7.workers.dev`（`WORKER_OWN_RE`＝自分たちの中継役）・管理者とデベロッパだけ）。
- **中継役の入口は3つ**：`POST /drive/list`・`POST /drive/ticket`（ログインの証明＋承認を `index.js` が確かめた後だけ）・`GET /drive/f?t=札`。PDF・動画の表示枠は証明を付けられないので、署名付きの札（ファイル1つ・約10分）で通す。署名の鍵は `DRIVE_SA` から作る。書き込みの入口は作らない。Google へも読み取り専用の範囲だけを求める。
- **決めたフォルダの外は返さない**：一覧は `DRIVE_FOLDER` から `'親' in parents` で下へたどり（親を指定しない一覧は、入れ子のファイルが漏れることがある）、札は親をさかのぼって（`isInside`）確かめる。外のもの・ごみ箱は「無い」と同じ返事。
- 中継役の住所で動くと困るもの（HTML・SVGなど）は `INLINE` に無いので必ず保存扱い。種類→見せ方は `kindOf(mime, name)` が唯一の判定で、アプリ側は `DRV_KIND` で名前とアイコンを付ける。
- 中身はためずにそのまま流す（無料枠は1回10ミリ秒の計算まで。一覧1400件で約4ミリ秒）。Googleドキュメント・スライドはPDF、スプレッドシートはExcelに変換（10MBまで）。
- アプリ側：表は SheetJS で読み自前の `<table>`（`drvTableHTML`、`escH`）、Word は mammoth（SRI付き、`jsLoad` の第3引数）→ **プログラムの動かない枠（`sandbox`）の中にだけ**出す。スマホのPDFは別の画面で開く。動画は札が切れたら取り直して同じ所から続ける。一覧も中身も端末に保存しない。ログアウトは `drvReset()`。
- 試験は `node .github/scripts/drive-test.mjs`（偽の Google。CI でも実行）。

### お知らせから、その場所を開く（`notifOpen(it)`、2026-12-28）

画面内のお知らせ（`/notifications/{uid}` の `type`）と、スマホの通知履歴（`/pushInbox/{uid}` の `kind`、`pushOpenItem(e)` が同じ形に直す）の行を押すと、行き先が開く。
- **行き先は送る側が付ける**：`sendNotificationToUid`／`sendNotification`／`sendAdminNotification` の最後の引数 `extra`、`notifyInApp` の `extra`。欄は `taskId`／`ds`・`mkey`・`hd`（申し送り）／`ym`（勤務希望）／`reqId`（物品請求）／`ds`（OC・担当）。**本文は増やさない**（外部のメールにも載るため）。`/notifications` のルールは欄を限定していないので反映は要らない。
- 新しい種類の知らせを足すときは、送る側で行き先を付け、`notifOpen` に開き方を足す。行き先の無い以前のお知らせは種類の画面だけを開き、消えていれば `notifNone()`。
- 申し送りは移動・繰り越しで日が変わるので、`mkey` で全部の日・CE/HD両方から探す（`notifFindMemo`）。主観が違えば切り替えて開く。
- 1件を押すと**その1件だけ既読**。残りは未読のまま左下の「お知らせ あとN件」（`#notif-chip`、`notifChip`）に残す。一度見せたキーは `_notifShown` に覚え、行き先の画面に一覧をかぶせ直さない。新しい知らせが届いたときだけ一覧を出す。
- 選びかけの小窓（`.ov`）が開いているときは移らず、既読にもしない（`notifCanOpen`）。
- 目印（`notifFlash(find)`）は、開いた直後の描き直しで消えるので、出している間は探し直して付け直す。

### 設定で消している機能の説明を出さない（`GD_ON` / `gdOn` / `gdSteps`、2026-12-28）

機能そのもののオン・オフを見て、説明を自動で省く（説明用の切り替えは作らない）。手順は文字のほか `{ on:'brk', t:'文' }`（使っているときだけ。`'!phs'` は使っていないとき）、変更履歴の項目は `feat:'brk'` と書ける。**機能のオン・オフを足したら `GD_ON` に1行足し、説明と変更履歴の項目に印を付けること。** 使い方・「？」・ナレッジ（`app_help`）は `gdSteps(c)` を、変更履歴と更新のお知らせは `gdOn(it.feat)` を通る。使い方ページは `gdSig()` が変わると描き直す。

### 見出しの「？」（`helpBtnHTML(id)` / `openHelp(id, ev)`、2026-12-28）

見出しの横の「？」を押すと、今の画面のまま小窓（`#help-ov`）が開き、その場面の手順だけを出す。
- **文の正本は使い方ページの `GD_CARDS`**（`{id, c:色, i:アイコン, t, s, steps[], imgs?}`）。小窓用の文を別に持たない。手順の描画は `gdStepsHTML(c)` を両方で使う。**画面や操作を変えたらカードを直す**——「？」の説明も同時に変わる。
- 置くのは**1つの見出しに1つまで**。JSで描く見出しは `helpBtnHTML('id')`、静的HTMLは `<span class="hp-host" data-help="id"></span>`（`helpFillHosts` が読み込み時に埋める）。知らない id なら何も出ない。
- 折りたたみの見出しの中にも置くので `openHelp` は `stopPropagation` する。画面は描き直さない（書きかけの文字を消さないため）。押せる範囲は34pxで、余白を打ち消して見出しの高さは変えない。印刷では隠す。
- 「使い方をぜんぶ見る」（`helpAll`）は、術式・勤務希望など**選びかけの小窓の上では出さない**（画面を移ると選びかけが残るため。掲示板・タブレットは閉じて移る）。
- 押した回数は `usageAct('help_{id}')`（アナリティクスに「「？」 › カードの題名」で出る。よく押される所＝分かりにくい所）。

### Changelog System

`APP_VERSION` (string) and `APP_CHANGELOG` (array, newest release first) live near line 3480, hand-maintained — there is no build step that generates them. Each release is `{ ver, date, title, items:[{t, d, admin?}] }` where `t` is `'new'|'fix'|'imp'`.

- **2つのファイルに分けている（2026-12-28）**：新しい約15版は `index.html` の `APP_CHANGELOG`、古い分は `changelog.js` の `APP_CHANGELOG_OLD`。読むのは必ず `changelogAll()`（読み込み前は新しい分だけ）、画面に出すのは `changelogFill(el)`（新しい分をすぐ出し、古い分は届いてから書き直す）。久しぶりに開いた端末のお知らせは、古い分を読んでから出す。`index.html` 側が30版を超えると validate.mjs が落ちるので、古い版を `changelog.js` の先頭へ移す。
- **`admin` flag**: optional on each item; omit for general-audience items (default), set `admin:true` for entries that only matter to admins (master-data editing, backups, EmailJS/FCM config, user management, `/logs`, monthly bulk auto-assign, etc.). `filterChangelogForGeneral(changelog)` strips `admin:true` items and drops any release left with zero items.
- **`dev` flag**: `dev:true`（`admin:true` と併せて付ける）の項目はデベロッパにだけ出す（`changelogSeen`）。**デベロッパ関連の変更は、管理者に見える形で変更履歴に書かない**（2026-12-23 本人。以前の分は削除した）。版の題名にも入れない。
- **`fix` items are always hidden from general users, regardless of `admin`**: `filterChangelogForGeneral` also strips every `t:'fix'` item (`it.t !== 'fix'`) — a bug fix has no "here's what you can now do" framing for someone who never knew the bug existed, so surfacing it is just noise. General users only ever see `new`/`imp`; the admin-only `renderChangelog()` view still shows all types including `fix`. When writing a new release entry, phrase every non-`admin` item as something the user can now *do* (`new`/`imp`), and keep actual bug-fix wording under `t:'fix'` even if the fix is user-facing.
- **Version format**: new releases use `formatVerString('YYYY-MM-DD', nextChangelogSeq())` → `'Ver.YYYY/MM/DD-N'` where N is the all-time cumulative release count (`nextChangelogSeq()` scans existing `Ver.*-N` entries and returns max+1, defaulting to 24 as the base since the pre-existing 24 releases used the old `'2026.06y'`-style string and are never renumbered). `verDisplay(ver)` renders old-style strings with a `v` prefix and new-style strings as-is, so both eras display correctly side by side.
- **2026-11-30〜 管理資料の「変更履歴」（pane-changelog）は廃止。** ヘルプの変更履歴（`renderChglog` → `changelogPublicHTML()`）が、管理者・デベロッパには全件（admin・fix 含む）、一般職員には `filterChangelogForGeneral` を出す。`renderChangelog()` は描き先が無いと何もしない（残してあるだけ）。
- **Two render paths, one HTML builder**: `buildChangelogHTML(changelog, opts)` is shared. `renderChangelog()` (admin-only, sidebar `資料▾→変更履歴` / `pane-changelog`) calls it with the full unfiltered `APP_CHANGELOG` — output is unchanged from before this system existed. `renderChangelogPublic()` (all users, opened via the "📝 変更履歴" button in the top-right of the 使い方 guide tab → `openChangelogPublic()`/`closeChangelogPublic()`, modal `#modal-changelog-public`) calls it with `filterChangelogForGeneral(APP_CHANGELOG)` and `{heading:false}` since the modal's own `<h3>` already provides the title.
- When adding a new release entry: prepend it to `APP_CHANGELOG` (array is newest-first), update `APP_VERSION` to match, and judge each item's `admin` flag by who the change is actually relevant to — not by whether the *setting* lives on an admin screen (e.g. EmailJS notifications are admin-configured but the resulting emails land in general users' inboxes, so that kind of item is left general).
- **画像を添える（`img` / `alt` / `cap`、2026-12-11 本人：文字だけのお知らせは分かりにくい）**：項目に `img:'img/whatsnew/〇〇.jpg'`（何の画面かを `alt`、画像の下の一言を `cap`）を書くと、お知らせのポップアップと変更履歴の両方で文の下に画像を出す（`changelogImgHTML(it)`、押すと `openRoboZoom` で拡大、紙には出さない）。画像は `node tools/shot.mjs tools/shots/〇〇.json` で撮る（手元で `python3 -m http.server 8098` を動かしてから。既定は `?preview=2`＝一般職員の見え方・架空のデータ。`marks` で押す場所に枠と番号）。**患者・職員が特定できる情報を写さないこと。** `validate.mjs` が、書いた `img` のファイルがあるかを確かめる。notify の項目を表で確認するとき、画像を付けるか・どの画面を撮るかも一緒に決める。
- **Update notice (`maybeShowWhatsNew()`)**: the first time the app is opened after an update, a one-time popup (dynamic `.ov`/`.md`, `#whatsnew-ov`, built the same way as `plDialog`) shows what changed since the device last saw it. The seen release number lives in `localStorage` (`ce2_seenseq`, a plain number string) — device-local like `ce2_theme`/`ce2_viewmode`, not part of `D`, never cleared on logout; all reads/writes go through `try/catch` (`whatsNewMarkSeen()`) so a blocked/full localStorage just means the popup never appears rather than throwing.
  - **A device with no key yet is silently marked as seen at the current `APP_SEQ` and shows nothing** — otherwise a brand-new device (or one that just cleared storage) would see every past release at once instead of only what's new going forward.
  - `whatsNewReleases(seenSeq)` only considers releases whose `ver` matches the new `Ver.YYYY/MM/DD-N` format (old-style `'2026.06y'` entries can never be "new"), filtered to those numbered above `seenSeq`, then filtered per-item like the two existing changelog views: general users go through the existing `filterChangelogForGeneral()` (drops `admin:true` and `t:'fix'`); admins keep `admin:true` items but still drop `t:'fix'` — a bug fix has no "here's what changed for you" framing for either audience, so it's excluded for both, not just general users. **On top of that, the popup is opt-in: only items carrying `notify:true` survive** (for both audiences) — `new`/`imp` alone is not enough. `notify:true` is added to a changelog item only after the author has confirmed that specific item one-by-one with the user in a table before merging; it is never set by default when writing a release entry. **The changelog screens (`renderChangelog`/`renderChangelogPublic`/`buildChangelogHTML`/`filterChangelogForGeneral`) are unaffected by `notify` and always show every item regardless** — only the popup is opt-in. Releases left with zero items after filtering are dropped; if filtering leaves nothing to show at all, it marks itself seen immediately rather than popping up empty.
  - The `<li>` markup for each item (`changelogTagHTML(it)` + `escH(it.d)`) is factored out of `buildChangelogHTML` so the popup reuses the exact same `cl-tag`/`cl-tag-new`/`cl-tag-imp` styling instead of duplicating the tag-label maps — `renderChangelog()`/`renderChangelogPublic()`'s output is unchanged by this.
  - **Marking as seen happens only when the popup is closed** (background click, 閉じる, or Escape all call `closeWhatsNew()`) — never on open — so reloading before closing shows it again.
  - Called from two places: the `/data` listener's first load, `setTimeout(maybeShowWhatsNew, 800)` placed right after `hideSyncOverlay(true)` so it doesn't collide with the "✅ 同期しました" toast; and preview-mode startup (`isPreview` branch in `init()`), so it can be exercised without Firebase.
  - Skipped entirely while `_staleApp` is true (an outdated open tab has no business announcing releases it doesn't actually run).

## Making Changes

Since everything is in one file, search for function names or CSS classes to locate sections. File organization:
1. `<head>` — CDN scripts, CSS
2. HTML structure (modals, toolbar, sidebar panes, main area)
3. `<script>` — all JS starting at line ~933

**Key rules:**
- After mutating `D`, call `saveD()`.
- For rendering, call the targeted function (e.g., `renderStfList()`) rather than `renderPage()` to avoid full re-renders.
- `renderPage()` must sometimes be called **before** `saveD()` to avoid the Firebase echo overwriting the new UI state.
- For one-time data migrations: check `D._migVer`, run migration, increment `D._migVer`, call `saveD()`. Current `_migVer` is **6** (v6: builds `D.supMaster` from the legacy `D.supTree` via `supLegacyToMaster()` — see the OPE / カテカード section; restore paths call `supMasterAfterRestore(data)` instead because they don't re-run `_migVer`. v4: migrates auto-delete settings from per-PC `localStorage` keys `autoDelEnabled`/`autoDelPeriod`/`autoDelInterval`/`lastAutoClean` into `D.autoDelCfg`, applied in both `loadD()` and the Firebase `/data` listener. v5: migrates each page's `surplus`/`surplusStatus`/`hdStatus` fields into `dat.staffZone={ce,hd}` via `ensureStaffZone(pg)`, applied the same way in both locations — this migration is a convenience only, not the safety net; the legacy fields are never deleted, so `ensureStaffZone()` keeps absorbing them lazily on read even for pages the migration never touched, e.g. pages restored from a pre-v5 backup via `importBackup()`, which does not re-run `_migVer` gating).
- Stale closure bug: closures that capture `dat` become stale after Firebase updates `D`. Always reference `D.pages[ds]` (live) inside async callbacks, not the closed-over `dat`.
- When changing `currentUser.perms` (e.g., in `saveUserPerm`), call `updateTabVisibility()` if the change affects the currently logged-in user.
