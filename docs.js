/* CENOTE 管理資料（仕様書・操作マニュアル・管理者設定・法令・引き継ぎ）と、資料に載せる Firebase ルールの控え。
   管理者とデベロッパが開いたときだけ index.html の docsLoad() が読み込む（全員が起動のたびに読む量を減らすため、2026-12-28 に分けた）。
   index.html と同じ画面（グローバル）で動くので、関数名を重ねないこと（validate.mjs が確かめる）。
   ルールを変えたら LATEST_DB_RULES / LATEST_STORAGE_RULES も同じ中身にする（同じく validate.mjs が確かめる）。 */
/* 各資料で共有する最新のFirebase Realtime Databaseセキュリティルール（掲示板・バックアップ・ユーザー管理対応） */
var LATEST_STORAGE_RULES = "rules_version = '2';\n\n// 新しい添付はアップロード者のUID配下に置く。StorageルールからRTDBの\n// /access は参照できないため、利用停止時はAuthentication側の無効化も必要。\nservice firebase.storage {\n  match /b/{bucket}/o {\n    match /uploads/{uid}/private/{allPaths=**} {\n      allow read: if request.auth != null && request.auth.uid == uid;\n      allow write: if request.auth != null && request.auth.uid == uid\n        && (request.resource == null || (request.resource.size < 50 * 1024 * 1024\n          && request.resource.contentType.matches('image/.*|video/.*')));\n    }\n    match /uploads/{uid}/shared/{allPaths=**} {\n      allow read: if request.auth != null;\n      allow write: if request.auth != null && request.auth.uid == uid\n        && (request.resource == null || (request.resource.size < 50 * 1024 * 1024\n          && request.resource.contentType.matches('image/.*|video/.*')));\n    }\n    // 旧形式の添付は表示を保ち、新規の書き込みは止める。\n    match /taskMemo/{uid}/{allPaths=**} {\n      allow read: if request.auth != null && request.auth.uid == uid;\n    }\n    match /manual/{allPaths=**} { allow read: if request.auth != null; }\n    match /memo/{allPaths=**} { allow read: if request.auth != null; }\n    match /board/{allPaths=**} { allow read: if request.auth != null; }\n    match /task/{allPaths=**} { allow read: if request.auth != null; }\n  }\n}";
var LATEST_DB_RULES = "{\n  \"rules\": {\n    \"data\": {\n      \".read\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true)\",\n      \".write\": \"auth != null && root.child('admins').child(auth.uid).val() === true\",\n      \"pages\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true)\"\n      },\n      \"manual\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true)\"\n      },\n      \"evts\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true)\"\n      },\n      \"shiftReq\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true)\"\n      },\n      \"lendBook\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true))\",\n        \"$id\": {\n          \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true) || (root.child('access').child(auth.uid).val() === true && newData.exists()))\",\n          \".validate\": \"!newData.exists() || (newData.child('dev').isString() && newData.child('dev').val().length <= 60 && (newData.child('dir').val() === 'h2b' || newData.child('dir').val() === 'b2h') && newData.child('from').isString() && (!newData.child('note').exists() || (newData.child('note').isString() && newData.child('note').val().length <= 300)))\"\n        }\n      },\n      \"supReq\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true))\",\n        \"$id\": {\n          \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true) || (root.child('access').child(auth.uid).val() === true && newData.exists()))\",\n          \".validate\": \"!newData.exists() || (newData.child('n').isString() && newData.child('n').val().length >= 1 && newData.child('n').val().length <= 80 && newData.child('reqDs').isString() && (!newData.child('cat').exists() || (newData.child('cat').isString() && newData.child('cat').val().length <= 30)) && (!newData.child('mk').exists() || (newData.child('mk').isString() && newData.child('mk').val().length <= 60)) && (!newData.child('model').exists() || (newData.child('model').isString() && newData.child('model').val().length <= 60)) && (!newData.child('qty').exists() || (newData.child('qty').isString() && newData.child('qty').val().length <= 20)) && (!newData.child('note').exists() || (newData.child('note').isString() && newData.child('note').val().length <= 300)) && (!newData.child('reqBy').exists() || (newData.child('reqBy').isString() && newData.child('reqBy').val().length <= 40)) && (!newData.child('ordBy').exists() || (newData.child('ordBy').isString() && newData.child('ordBy').val().length <= 40)) && (!newData.child('rcvBy').exists() || (newData.child('rcvBy').isString() && newData.child('rcvBy').val().length <= 40)) && (data.exists() ? newData.child('reqUid').val() === data.child('reqUid').val() : newData.child('reqUid').val() === auth.uid) && (!data.exists() || data.child('reqUid').val() === auth.uid || (newData.child('n').val() === data.child('n').val() && newData.child('mk').val() === data.child('mk').val() && newData.child('model').val() === data.child('model').val() && newData.child('qty').val() === data.child('qty').val() && newData.child('note').val() === data.child('note').val() && newData.child('reqDs').val() === data.child('reqDs').val() && newData.child('reqBy').val() === data.child('reqBy').val() && newData.child('cat').val() === data.child('cat').val())) && ((newData.child('ordDs').val() === data.child('ordDs').val() && newData.child('ordBy').val() === data.child('ordBy').val() && newData.child('ordUid').val() === data.child('ordUid').val()) || (!data.child('ordUid').exists() && newData.child('ordUid').val() === auth.uid) || (data.child('ordUid').val() === auth.uid && (!newData.child('ordUid').exists() || newData.child('ordUid').val() === auth.uid))) && ((newData.child('rcvDs').val() === data.child('rcvDs').val() && newData.child('rcvBy').val() === data.child('rcvBy').val() && newData.child('rcvUid').val() === data.child('rcvUid').val()) || (!data.child('rcvUid').exists() && newData.child('rcvUid').val() === auth.uid) || (data.child('rcvUid').val() === auth.uid && (!newData.child('rcvUid').exists() || newData.child('rcvUid').val() === auth.uid))) && ((newData.child('cxl').child('uid').val() === data.child('cxl').child('uid').val() && newData.child('cxl').child('ts').val() === data.child('cxl').child('ts').val()) || data.child('reqUid').val() === auth.uid))\"\n        }\n      },\n      \"supReqItems\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true))\",\n        \"$id\": {\n          \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true) || root.child('access').child(auth.uid).val() === true)\",\n          \".validate\": \"newData.hasChildren(['n'])\",\n          \"n\": {\n            \".validate\": \"newData.isString() && newData.val().length >= 1 && newData.val().length <= 80\"\n          },\n          \"mk\": {\n            \".validate\": \"newData.isString() && newData.val().length <= 60\"\n          },\n          \"model\": {\n            \".validate\": \"newData.isString() && newData.val().length <= 60\"\n          },\n          \"qty\": {\n            \".validate\": \"newData.isString() && newData.val().length <= 20\"\n          },\n          \"by\": {\n            \".validate\": \"newData.isString() && newData.val().length <= 40\"\n          },\n          \"ts\": {\n            \".validate\": \"newData.isNumber()\"\n          },\n          \"$other\": {\n            \".validate\": false\n          },\n          \"cat\": {\n            \".validate\": \"newData.isString() && newData.val().length <= 30\"\n          }\n        }\n      },\n      \"supReqCats\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true) || (root.child('access').child(auth.uid).val() === true && (root.child('data').child('lk').child('mst').val() !== true || root.child('userPerms').child(auth.uid).child('mst').val() === true)))\",\n        \"$i\": {\n          \".validate\": \"newData.hasChildren(['id','n'])\",\n          \"id\": {\n            \".validate\": \"newData.isString() && newData.val().length <= 40\"\n          },\n          \"n\": {\n            \".validate\": \"newData.isString() && newData.val().length >= 1 && newData.val().length <= 20\"\n          },\n          \"$other\": {\n            \".validate\": false\n          }\n        }\n      },\n      \"_appSeq\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true)\"\n      },\n      \"_savedAt\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true)\"\n      },\n      \"_sessionId\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true)\"\n      },\n      \"_lastWriter\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true)\"\n      },\n      \"dly\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true) || (root.child('access').child(auth.uid).val() === true && (root.child('data').child('lk').child('dm').val() !== true || root.child('userPerms').child(auth.uid).child('dm').val() === true)))\"\n      },\n      \"hdDly\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true) || (root.child('access').child(auth.uid).val() === true && (root.child('data').child('lk').child('dm').val() !== true || root.child('userPerms').child(auth.uid).child('dm').val() === true)))\"\n      },\n      \"wd\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true) || (root.child('access').child(auth.uid).val() === true && (root.child('data').child('lk').child('wm').val() !== true || root.child('userPerms').child(auth.uid).child('wm').val() === true)))\"\n      },\n      \"hdWd\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true) || (root.child('access').child(auth.uid).val() === true && (root.child('data').child('lk').child('wm').val() !== true || root.child('userPerms').child(auth.uid).child('wm').val() === true)))\"\n      },\n      \"wdDepts\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true) || (root.child('access').child(auth.uid).val() === true && (root.child('data').child('lk').child('wm').val() !== true || root.child('userPerms').child(auth.uid).child('wm').val() === true)))\"\n      },\n      \"ope\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true) || (root.child('access').child(auth.uid).val() === true && (root.child('data').child('lk').child('mst').val() !== true || root.child('userPerms').child(auth.uid).child('mst').val() === true)))\"\n      },\n      \"cath\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true) || (root.child('access').child(auth.uid).val() === true && (root.child('data').child('lk').child('mst').val() !== true || root.child('userPerms').child(auth.uid).child('mst').val() === true)))\"\n      },\n      \"sup\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true) || (root.child('access').child(auth.uid).val() === true && (root.child('data').child('lk').child('mst').val() !== true || root.child('userPerms').child(auth.uid).child('mst').val() === true)))\"\n      },\n      \"opeTree\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true) || (root.child('access').child(auth.uid).val() === true && (root.child('data').child('lk').child('mst').val() !== true || root.child('userPerms').child(auth.uid).child('mst').val() === true)))\"\n      },\n      \"cathTree\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true) || (root.child('access').child(auth.uid).val() === true && (root.child('data').child('lk').child('mst').val() !== true || root.child('userPerms').child(auth.uid).child('mst').val() === true)))\"\n      },\n      \"supTree\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true) || (root.child('access').child(auth.uid).val() === true && (root.child('data').child('lk').child('mst').val() !== true || root.child('userPerms').child(auth.uid).child('mst').val() === true)))\"\n      },\n      \"supMaster\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true) || (root.child('access').child(auth.uid).val() === true && (root.child('data').child('lk').child('mst').val() !== true || root.child('userPerms').child(auth.uid).child('mst').val() === true)))\"\n      },\n      \"supPresets\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true) || (root.child('access').child(auth.uid).val() === true && (root.child('data').child('lk').child('ops').val() !== true || root.child('userPerms').child(auth.uid).child('ops').val() === true)))\"\n      },\n      \"roboLayouts\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true) || (root.child('access').child(auth.uid).val() === true && (root.child('data').child('lk').child('mst').val() !== true || root.child('userPerms').child(auth.uid).child('mst').val() === true)))\"\n      },\n      \"roboPool\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true) || (root.child('access').child(auth.uid).val() === true && (root.child('data').child('lk').child('mst').val() !== true || root.child('userPerms').child(auth.uid).child('mst').val() === true)))\"\n      },\n      \"roboRooms\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true) || (root.child('access').child(auth.uid).val() === true && (root.child('data').child('lk').child('mst').val() !== true || root.child('userPerms').child(auth.uid).child('mst').val() === true)))\",\n        \"$i\": {\n          \".validate\": \"$i.matches(/^[0-9]{1,2}$/) && newData.isString() && newData.val().length >= 1 && newData.val().length <= 10\"\n        }\n      },\n      \"dutyCfgMaster\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true) || (root.child('access').child(auth.uid).val() === true && (root.child('data').child('lk').child('mst').val() !== true || root.child('userPerms').child(auth.uid).child('mst').val() === true)))\"\n      },\n      \"dutyCfg\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true) || (root.child('access').child(auth.uid).val() === true && (root.child('data').child('lk').child('mst').val() !== true || root.child('userPerms').child(auth.uid).child('mst').val() === true)))\"\n      },\n      \"opsCfg\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true) || (root.child('access').child(auth.uid).val() === true && (root.child('data').child('lk').child('mst').val() !== true || root.child('userPerms').child(auth.uid).child('mst').val() === true)))\"\n      },\n      \"oc\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true) || (root.child('access').child(auth.uid).val() === true && (root.child('data').child('lk').child('mst').val() !== true || root.child('userPerms').child(auth.uid).child('mst').val() === true)))\"\n      },\n      \"schedPresets\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true) || (root.child('access').child(auth.uid).val() === true && (root.child('data').child('lk').child('mst').val() !== true || root.child('userPerms').child(auth.uid).child('mst').val() === true)))\"\n      },\n      \"psgAlertTime\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true) || (root.child('access').child(auth.uid).val() === true && (root.child('data').child('lk').child('mst').val() !== true || root.child('userPerms').child(auth.uid).child('mst').val() === true)))\"\n      },\n      \"psgBannerStart\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true) || (root.child('access').child(auth.uid).val() === true && (root.child('data').child('lk').child('mst').val() !== true || root.child('userPerms').child(auth.uid).child('mst').val() === true)))\"\n      },\n      \"psgBannerEnd\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true) || (root.child('access').child(auth.uid).val() === true && (root.child('data').child('lk').child('mst').val() !== true || root.child('userPerms').child(auth.uid).child('mst').val() === true)))\"\n      },\n      \"tablets\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true) || (root.child('access').child(auth.uid).val() === true && (root.child('data').child('lk').child('mst').val() !== true || root.child('userPerms').child(auth.uid).child('mst').val() === true)))\"\n      },\n      \"hdTablets\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true) || (root.child('access').child(auth.uid).val() === true && (root.child('data').child('lk').child('mst').val() !== true || root.child('userPerms').child(auth.uid).child('mst').val() === true)))\"\n      },\n      \"hdTreatments\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true) || (root.child('access').child(auth.uid).val() === true && (root.child('data').child('lk').child('mst').val() !== true || root.child('userPerms').child(auth.uid).child('mst').val() === true)))\"\n      },\n      \"ocFlow\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true) || (root.child('access').child(auth.uid).val() === true && (root.child('data').child('lk').child('mst').val() !== true || root.child('userPerms').child(auth.uid).child('mst').val() === true)))\"\n      },\n      \"holidayOv\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true) || (root.child('access').child(auth.uid).val() === true && (root.child('data').child('lk').child('mst').val() !== true || root.child('userPerms').child(auth.uid).child('mst').val() === true)))\"\n      },\n      \"hdShiftTimes\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true) || (root.child('access').child(auth.uid).val() === true && (root.child('data').child('lk').child('mst').val() !== true || root.child('userPerms').child(auth.uid).child('mst').val() === true)))\"\n      },\n      \"makers\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true) || (root.child('access').child(auth.uid).val() === true && (root.child('data').child('lk').child('maker').val() !== true || root.child('userPerms').child(auth.uid).child('maker').val() === true)))\"\n      },\n      \"eduProgress\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true) || (root.child('access').child(auth.uid).val() === true && root.child('userPerms').child(auth.uid).child('perm_edu').val() === true))\"\n      },\n      \"eduItems\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true) || (root.child('access').child(auth.uid).val() === true && root.child('userPerms').child(auth.uid).child('perm_edu').val() === true))\"\n      },\n      \"hnEduItems\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true) || (root.child('access').child(auth.uid).val() === true && root.child('userPerms').child(auth.uid).child('perm_edu').val() === true))\"\n      },\n      \"_migVer\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true)\"\n      },\n      \"evtRanges\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true)\"\n      },\n      \"hnEdu\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true)\"\n      },\n      \"devMaster\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true) || (root.child('access').child(auth.uid).val() === true && (root.child('data').child('lk').child('wm').val() !== true || root.child('userPerms').child(auth.uid).child('wm').val() === true)))\"\n      },\n      \"opsChk\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true) || (root.child('access').child(auth.uid).val() === true && (root.child('data').child('lk').child('mst').val() !== true || root.child('userPerms').child(auth.uid).child('mst').val() === true)))\"\n      },\n      \"shiftReqCodes\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true) || (root.child('access').child(auth.uid).val() === true && (root.child('data').child('lk').child('mst').val() !== true || root.child('userPerms').child(auth.uid).child('mst').val() === true)))\"\n      },\n      \"boardCats\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true) || (root.child('access').child(auth.uid).val() === true && (root.child('data').child('lk').child('mst').val() !== true || root.child('userPerms').child(auth.uid).child('mst').val() === true)))\"\n      },\n      \"shiftReqCfg\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true) || (root.child('access').child(auth.uid).val() === true && (root.child('data').child('lk').child('mst').val() !== true || root.child('userPerms').child(auth.uid).child('mst').val() === true)))\",\n        \"deadlines\": {\n          \".read\": \"auth != null && root.child('pilotControl').child('enabled').val() === true && root.child('pilotControl').child('start').val() <= now && now < root.child('pilotControl').child('stop').val() && root.child('pilotControl').child('stop').val() - root.child('pilotControl').child('start').val() <= 604800000 && (root.child('admins').child(root.child('pilotControl').child('owner').val()).val() === true || root.child('access').child(root.child('pilotControl').child('owner').val()).val() === true) && auth.uid === root.child('pilotControl').child('reader').val() && !(root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true) && auth.uid !== root.child('pilotControl').child('owner').val() || (auth != null && root.child('pushControl').child('enabled').val() === true && auth.uid === root.child('pushControl').child('bot').val())\"\n        }\n      },\n      \"eduCfg\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true) || (root.child('access').child(auth.uid).val() === true && root.child('userPerms').child(auth.uid).child('perm_edu').val() === true))\"\n      },\n      \"phs\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true))\"\n      },\n      \"shift\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true))\"\n      },\n      \"shiftImpCfg\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true))\"\n      }\n    },\n    \"board\": {\n      \".read\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true)\",\n      \"$postId\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true) && (!data.exists() || data.child('uid').val() === auth.uid || root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true))\",\n        \"reads\": {\n          \"$uid\": {\n            \".write\": \"auth != null && auth.uid === $uid && root.child('access').child(auth.uid).val() === true\",\n            \"ts\": {\n              \".read\": \"(auth != null && root.child('pushControl').child('enabled').val() === true && auth.uid === root.child('pushControl').child('bot').val())\"\n            }\n          }\n        },\n        \"replies\": {\n          \"$replyId\": {\n            \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true) && (!data.exists() || data.child('uid').val() === auth.uid || root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true))\",\n            \"uid\": {\n              \".validate\": \"newData.val() === data.val() || newData.val() === auth.uid || root.child('admins').child(auth.uid).val() === true\"\n            }\n          }\n        },\n        \"uid\": {\n          \".validate\": \"newData.val() === data.val() || newData.val() === auth.uid || root.child('admins').child(auth.uid).val() === true\"\n        },\n        \"resolved\": {\n          \".read\": \"(auth != null && root.child('pushControl').child('enabled').val() === true && auth.uid === root.child('pushControl').child('bot').val())\"\n        },\n        \"ts\": {\n          \".read\": \"(auth != null && root.child('pushControl').child('enabled').val() === true && auth.uid === root.child('pushControl').child('bot').val())\"\n        }\n      }\n    },\n    \"tasks\": {\n      \".read\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true)\",\n      \"$taskId\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true) && (newData.exists() || data.child('createdBy').child('uid').val() === auth.uid || root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true))\",\n        \".validate\": \"newData.child('createdBy').child('uid').isString() && (data.exists() ? newData.child('createdBy').child('uid').val() === data.child('createdBy').child('uid').val() : (newData.child('createdBy').child('uid').val() === auth.uid || root.child('admins').child(auth.uid).val() === true))\",\n        \"status\": {\n          \".validate\": \"newData.val() === 'todo' || newData.val() === 'doing' || newData.val() === 'done'\",\n          \".read\": \"(auth != null && root.child('pushControl').child('enabled').val() === true && auth.uid === root.child('pushControl').child('bot').val())\"\n        }\n      }\n    },\n    \"taskMemos\": {\n      \"$uid\": {\n        \".read\": \"auth != null && auth.uid === $uid && (root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true)\",\n        \".write\": \"auth != null && auth.uid === $uid && (root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true)\",\n        \"$memoId\": {\n          \"status\": {\n            \".validate\": \"newData.val() === 'todo' || newData.val() === 'doing' || newData.val() === 'done'\"\n          }\n        }\n      }\n    },\n    \"robotImg\": {\n      \".read\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true)\",\n      \"$id\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true) || (root.child('access').child(auth.uid).val() === true && (root.child('data').child('lk').child('mst').val() !== true || root.child('userPerms').child(auth.uid).child('mst').val() === true)))\"\n      }\n    },\n    \"media\": {\n      \"$id\": {\n        \".read\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true)\",\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('access').child(auth.uid).val() === true && ((!data.exists() && newData.exists() && newData.child('by').val() === auth.uid) || (data.exists() && !newData.exists() && data.child('by').val() === auth.uid))))\",\n        \".validate\": \"newData.hasChildren(['d', 'by', 'ts']) && newData.child('d').isString() && newData.child('d').val().length <= 500000 && (newData.child('d').val().beginsWith('data:image/') || newData.child('d').val().beginsWith('data:video/')) && newData.child('ts').val() === now\"\n      }\n    },\n    \"feedback\": {\n      \".read\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true) || (root.child('access').child(auth.uid).val() === true && query.orderByChild === 'uid' && query.equalTo === auth.uid))\",\n      \".indexOn\": [\n        \"ts\",\n        \"uid\"\n      ],\n      \"$id\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true) && (!data.exists() || root.child('admins').child(auth.uid).val() === true)\",\n        \".validate\": \"!newData.exists() || (newData.child('text').isString() && newData.child('text').val().length <= 4000 && (!newData.child('img').exists() || (newData.child('img').isString() && newData.child('img').val().beginsWith('data:image/') && newData.child('img').val().length <= 400000)))\",\n        \"status\": {\n          \".write\": \"auth != null && (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true) && root.child('feedback').child($id).exists() && newData.exists()\",\n          \".validate\": \"newData.val() === 'new' || newData.val() === 'seen' || newData.val() === 'plan' || newData.val() === 'done' || newData.val() === 'skip'\"\n        },\n        \"stTs\": {\n          \".write\": \"auth != null && (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true) && root.child('feedback').child($id).exists() && newData.exists()\",\n          \".validate\": \"newData.isNumber() && newData.val() > 0\"\n        },\n        \"comments\": {\n          \"$cid\": {\n            \".write\": \"auth != null && root.child('access').child(auth.uid).val() === true && newData.exists() && ((root.child('feedback').child($id).child('uid').val() === auth.uid && newData.child('by').val() === 'user') || ((root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true) && newData.child('by').val() === 'admin'))\",\n            \".validate\": \"newData.hasChildren(['by', 'text', 'ts']) && root.child('feedback').child($id).child('anon').val() !== true && root.child('feedback').child($id).child('uid').isString() && (newData.child('by').val() === 'admin' ? ((root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true)) && (data.exists() ? (data.child('authorUid').exists() ? data.child('authorUid').val() === auth.uid && newData.child('authorUid').val() === auth.uid : root.child('admins').child(auth.uid).val() === true && !newData.child('authorUid').exists()) : newData.child('authorUid').val() === auth.uid)) : (newData.child('by').val() === 'user' && root.child('feedback').child($id).child('uid').val() === auth.uid && !newData.child('authorUid').exists()))\",\n            \"by\": {\n              \".validate\": \"!data.exists() || newData.val() === data.val()\"\n            },\n            \"text\": {\n              \".validate\": \"newData.isString() && newData.val().length > 0 && newData.val().length <= 1000\"\n            },\n            \"ts\": {\n              \".validate\": \"newData.isNumber() && (!data.exists() || newData.val() === data.val())\"\n            },\n            \"name\": {\n              \".validate\": \"newData.isString() && newData.val().length <= 100\"\n            },\n            \"editedAt\": {\n              \".validate\": \"newData.isNumber()\"\n            },\n            \"$other\": {\n              \".validate\": false\n            },\n            \"authorUid\": {\n              \".validate\": \"newData.val() === auth.uid\"\n            }\n          }\n        },\n        \"ts\": {\n          \".read\": \"(auth != null && root.child('pushControl').child('enabled').val() === true && auth.uid === root.child('pushControl').child('bot').val())\"\n        }\n      }\n    },\n    \"feedbackSeen\": {\n      \"$uid\": {\n        \".read\": \"auth != null && auth.uid === $uid && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true))\",\n        \"$id\": {\n          \".write\": \"auth != null && auth.uid === $uid && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true)) && newData.isNumber() && root.child('feedback').child($id).exists()\",\n          \".validate\": \"newData.val() > 0 && (!data.exists() || newData.val() >= data.val())\",\n          \".read\": \"(auth != null && root.child('pushControl').child('enabled').val() === true && auth.uid === root.child('pushControl').child('bot').val())\"\n        }\n      }\n    },\n    \"feedbackMemo\": {\n      \".read\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true))\",\n      \".write\": \"auth != null && root.child('admins').child(auth.uid).val() === true\"\n    },\n    \"dutyReq\": {\n      \".read\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true))\",\n      \"$uid\": {\n        \".read\": \"auth != null && auth.uid === $uid && (root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true)\",\n        \"$id\": {\n          \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (auth.uid === $uid && root.child('access').child(auth.uid).val() === true))\",\n          \".validate\": \"!newData.exists() || (newData.hasChildren(['name', 'kind', 'ts']) && newData.child('kind').isString() && newData.child('kind').val().matches(/^(day|range|open)$/) && (!newData.child('note').exists() || (newData.child('note').isString() && newData.child('note').val().length <= 300)) && (root.child('admins').child(auth.uid).val() === true || (newData.child('status').val() === data.child('status').val() && newData.child('reply').val() === data.child('reply').val())))\"\n        }\n      }\n    },\n    \"usage\": {\n      \".read\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true))\",\n      \"$ym\": {\n        \"$id\": {\n          \".read\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true)\",\n          \".write\": \"auth != null && newData.exists() && (root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true)\",\n          \".validate\": \"$ym.matches(/^20[0-9]{2}-(0[1-9]|1[0-2])$/) && $id.matches(/^[a-z0-9_]{1,24}$/) && newData.isNumber() && newData.val() === (data.exists() ? data.val() + 1 : 1)\"\n        }\n      }\n    },\n    \"usageD\": {\n      \".read\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true))\",\n      \"$d\": {\n        \".write\": \"auth != null && !newData.exists() && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true))\",\n        \".validate\": \"$d.matches(/^20[0-9]{2}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$/)\",\n        \"$k\": {\n          \".validate\": \"$k.matches(/^(s|u|m|hd|h|a|au|t)$/)\",\n          \"$id\": {\n            \".write\": \"auth != null && newData.exists() && (root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true)\",\n            \".validate\": \"$id.matches(/^[a-z0-9_]{1,24}$/) && newData.isNumber() && newData.val() === (data.exists() ? data.val() + 1 : 1)\"\n          }\n        }\n      }\n    },\n    \"usageM\": {\n      \".read\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true))\",\n      \"$ym\": {\n        \".write\": \"auth != null && !newData.exists() && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true))\",\n        \".validate\": \"$ym.matches(/^20[0-9]{2}-(0[1-9]|1[0-2])$/)\",\n        \"$k\": {\n          \".validate\": \"$k.matches(/^(u|au|t)$/)\",\n          \"$id\": {\n            \".write\": \"auth != null && newData.exists() && (root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true)\",\n            \".validate\": \"$id.matches(/^[a-z0-9_]{1,24}$/) && newData.isNumber() && newData.val() === (data.exists() ? data.val() + 1 : 1)\"\n          }\n        }\n      }\n    },\n    \"usageP\": {\n      \".read\": \"auth != null && (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true)\",\n      \"$d\": {\n        \".write\": \"auth != null && !newData.exists() && (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true)\",\n        \".validate\": \"$d.matches(/^20[0-9]{2}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$/)\",\n        \"$uid\": {\n          \"$k\": {\n            \".write\": \"auth != null && auth.uid === $uid && newData.exists() && (root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true)\",\n            \".validate\": \"$k.matches(/^[sa]_[a-z0-9_]{1,24}$/) && newData.isNumber() && newData.val() === (data.exists() ? data.val() + 1 : 1)\"\n          }\n        }\n      }\n    },\n    \"usageS\": {\n      \".read\": \"auth != null && (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true)\",\n      \"$uid\": {\n        \"$dev\": {\n          \".write\": \"auth != null && auth.uid === $uid && newData.exists() && (root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true)\",\n          \".validate\": \"$dev.matches(/^d[a-z0-9]{6,20}$/) && newData.hasChildren(['look', 'ts'])\",\n          \"look\": {\n            \".validate\": \"newData.isString() && newData.val().length <= 12\"\n          },\n          \"bg\": {\n            \".validate\": \"newData.isString() && newData.val().length <= 12\"\n          },\n          \"theme\": {\n            \".validate\": \"newData.isString() && newData.val().length <= 12\"\n          },\n          \"fs\": {\n            \".validate\": \"newData.isString() && newData.val().length <= 12\"\n          },\n          \"view\": {\n            \".validate\": \"newData.isString() && newData.val().length <= 12\"\n          },\n          \"style\": {\n            \".validate\": \"newData.isString() && newData.val().length <= 12\"\n          },\n          \"start\": {\n            \".validate\": \"newData.isString() && newData.val().length <= 12\"\n          },\n          \"brd\": {\n            \".validate\": \"newData.isString() && newData.val().length <= 12\"\n          },\n          \"m\": {\n            \".validate\": \"newData.isString() && newData.val().length <= 12\"\n          },\n          \"tiles\": {\n            \".validate\": \"newData.isString() && newData.val().length <= 300\"\n          },\n          \"own\": {\n            \".validate\": \"newData.isBoolean()\"\n          },\n          \"ver\": {\n            \".validate\": \"newData.isNumber()\"\n          },\n          \"ts\": {\n            \".validate\": \"newData.isNumber() && newData.val() === now\"\n          },\n          \"$other\": {\n            \".validate\": \"false\"\n          }\n        }\n      }\n    },\n    \"userPrefs\": {\n      \"$uid\": {\n        \".read\": \"auth != null && auth.uid === $uid\",\n        \".write\": \"auth != null && auth.uid === $uid && (root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true)\",\n        \".validate\": \"newData.hasChildren(['home']) || !newData.exists() || newData.hasChildren(['start']) || newData.hasChildren(['style']) || newData.hasChildren(['brdSelf'])\",\n        \"home\": {\n          \".validate\": \"newData.hasChildren()\",\n          \"$i\": {\n            \".validate\": \"$i.matches(/^[0-9]{1,2}$/) && newData.isString() && newData.val().length <= 20 && newData.val().matches(/^[a-z0-9_]+$/)\"\n          }\n        },\n        \"start\": {\n          \".validate\": \"newData.isString() && (newData.val() === 'home' || newData.val() === 'today')\"\n        },\n        \"style\": {\n          \".validate\": \"newData.isString() && (newData.val() === 'circle' || newData.val() === 'tint')\"\n        },\n        \"ts\": {\n          \".validate\": \"newData.isNumber()\"\n        },\n        \"brdSelf\": {\n          \".validate\": \"newData.val() === true\"\n        },\n        \"$other\": {\n          \".validate\": false\n        }\n      }\n    },\n    \"boardChk\": {\n      \"$uid\": {\n        \".read\": \"auth != null && auth.uid === $uid\",\n        \".write\": \"auth != null && auth.uid === $uid && (root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true)\",\n        \"$pid\": {\n          \".validate\": \"$pid.length <= 40 && newData.isNumber()\"\n        }\n      }\n    },\n    \"shiftReqTpl\": {\n      \".read\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true)\",\n      \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true))\"\n    },\n    \"honin\": {\n      \".read\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true)\",\n      \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true))\"\n    },\n    \"kb\": {\n      \".read\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true)\",\n      \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true))\",\n      \"vec\": {\n        \".indexOn\": [\n          \"ts\"\n        ],\n        \"$id\": {\n          \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true)\",\n          \".validate\": \"!newData.exists() || ($id.length <= 120 && newData.hasChildren(['h', 's', 'v', 'ts']) && newData.child('h').isString() && newData.child('h').val().length <= 16 && newData.child('s').isNumber() && newData.child('v').isString() && newData.child('v').val().length <= 400 && newData.child('ts').val() === now)\"\n        }\n      },\n      \"img\": {\n        \"$id\": {\n          \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true) || (root.child('access').child(auth.uid).val() === true && root.child('board').child($id).child('uid').val() === auth.uid && (!data.exists() || data.child('uid').val() === auth.uid)))\",\n          \".validate\": \"!newData.exists() || ($id.length <= 120 && newData.hasChildren(['t', 'ts', 'uid']) && newData.child('t').isString() && newData.child('t').val().length <= 4000 && newData.child('ts').val() === now && newData.child('uid').val() === auth.uid)\"\n        }\n      }\n    },\n    \"backups\": {\n      \".read\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true))\",\n      \"$date\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('access').child(auth.uid).val() === true && !data.exists() && newData.exists() && root.child('backup_meta').child($date).child('uid').val() === auth.uid))\",\n        \".validate\": \"$date.matches(/^\\\\d{4}-\\\\d{2}-\\\\d{2}_\\\\d{2}$/)\"\n      }\n    },\n    \"backup_meta\": {\n      \".read\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true))\",\n      \"$date\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('access').child(auth.uid).val() === true && !data.exists() && newData.exists()))\",\n        \".validate\": \"$date.matches(/^\\\\d{4}-\\\\d{2}-\\\\d{2}_\\\\d{2}$/) && newData.child('uid').val() === auth.uid && newData.child('ts').val() === now && newData.child('admin').val() === (root.child('admins').child(auth.uid).val() === true)\"\n      }\n    },\n    \"recent_backup\": {\n      \".read\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true))\",\n      \".write\": \"auth != null && root.child('admins').child(auth.uid).val() === true\"\n    },\n    \"recent_backup_staff\": {\n      \".read\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true))\",\n      \"$uid\": {\n        \".write\": \"auth != null && auth.uid === $uid && root.child('access').child(auth.uid).val() === true\",\n        \".validate\": \"newData.hasChild('pages')\"\n      }\n    },\n    \"logs\": {\n      \".read\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true))\",\n      \".indexOn\": [\n        \"ts\"\n      ],\n      \"$logId\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('access').child(auth.uid).val() === true && !data.exists() && newData.child('uid').val() === auth.uid))\"\n      }\n    },\n    \"errLogs\": {\n      \".read\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true))\",\n      \".indexOn\": [\n        \"ts\"\n      ],\n      \"$id\": {\n        \".write\": \"auth != null && (((root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true) && !data.exists() && newData.exists()) || ((root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true)) && !newData.exists()))\",\n        \".validate\": \"!newData.exists() || (newData.hasChildren(['ts', 'msg', 'ver']) && newData.child('ts').val() === now && newData.child('msg').isString() && newData.child('msg').val().length <= 400 && (!newData.child('stack').exists() || (newData.child('stack').isString() && newData.child('stack').val().length <= 1200)))\"\n      }\n    },\n    \"admins\": {\n      \".read\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true) || (auth != null && root.child('pushControl').child('enabled').val() === true && auth.uid === root.child('pushControl').child('bot').val())\",\n      \"$uid\": {\n        \".write\": \"root.child('admins').child(auth.uid).val() === true\",\n        \".read\": \"(auth != null && auth.uid === $uid) || (auth != null && root.child('pilotControl').child('enabled').val() === true && root.child('pilotControl').child('start').val() <= now && now < root.child('pilotControl').child('stop').val() && root.child('pilotControl').child('stop').val() - root.child('pilotControl').child('start').val() <= 604800000 && (root.child('admins').child(root.child('pilotControl').child('owner').val()).val() === true || root.child('access').child(root.child('pilotControl').child('owner').val()).val() === true) && auth.uid === root.child('pilotControl').child('reader').val() && !(root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true) && auth.uid !== root.child('pilotControl').child('owner').val() && $uid === root.child('pilotControl').child('owner').val())\"\n      }\n    },\n    \"devs\": {\n      \".read\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true)) || (auth != null && root.child('pushControl').child('enabled').val() === true && auth.uid === root.child('pushControl').child('bot').val())\",\n      \"$uid\": {\n        \".read\": \"(auth != null && auth.uid === $uid) || (auth != null && root.child('pilotControl').child('enabled').val() === true && root.child('pilotControl').child('start').val() <= now && now < root.child('pilotControl').child('stop').val() && root.child('pilotControl').child('stop').val() - root.child('pilotControl').child('start').val() <= 604800000 && (root.child('admins').child(root.child('pilotControl').child('owner').val()).val() === true || root.child('access').child(root.child('pilotControl').child('owner').val()).val() === true) && auth.uid === root.child('pilotControl').child('reader').val() && !(root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true) && auth.uid !== root.child('pilotControl').child('owner').val() && $uid === root.child('pilotControl').child('owner').val())\",\n        \".write\": \"auth != null && root.child('admins').child(auth.uid).val() === true\",\n        \".validate\": \"newData.isBoolean()\"\n      }\n    },\n    \"users\": {\n      \".read\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true)\",\n      \".indexOn\": [\n        \"displayName\"\n      ],\n      \"$uid\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (auth.uid === $uid && root.child('access').child(auth.uid).val() === true))\",\n        \"email\": {\n          \".validate\": \"auth.uid !== $uid || newData.val() === auth.token.email\"\n        }\n      }\n    },\n    \"userPerms\": {\n      \".read\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true))\",\n      \"$uid\": {\n        \".read\": \"auth != null && auth.uid === $uid && (root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true)\",\n        \".write\": \"root.child('admins').child(auth.uid).val() === true\"\n      }\n    },\n    \"notifications\": {\n      \"$uid\": {\n        \".read\": \"auth != null && auth.uid === $uid && (root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true)\",\n        \".indexOn\": [\n          \"read\"\n        ],\n        \"$notifId\": {\n          \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true) && (!data.exists() || auth.uid === $uid)\",\n          \"read\": {\n            \".read\": \"(auth != null && root.child('pushControl').child('enabled').val() === true && auth.uid === root.child('pushControl').child('bot').val())\"\n          }\n        }\n      }\n    },\n    \"pushWake\": {\n      \".indexOn\": \".value\",\n      \".read\": \"(auth != null && root.child('pushControl').child('enabled').val() === true && auth.uid === root.child('pushControl').child('bot').val())\",\n      \".write\": \"(auth != null && root.child('pushControl').child('enabled').val() === true && auth.uid === root.child('pushControl').child('bot').val())\"\n    },\n    \"pushTaskSeen\": {\n      \"$uid\": {\n        \"$id\": {\n          \".write\": \"auth != null && auth.uid === $uid && (root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true)\",\n          \".validate\": \"newData.val() === now\"\n        },\n        \".read\": \"(auth != null && root.child('pilotControl').child('enabled').val() === true && root.child('pilotControl').child('start').val() <= now && now < root.child('pilotControl').child('stop').val() && root.child('pilotControl').child('stop').val() - root.child('pilotControl').child('start').val() <= 604800000 && (root.child('admins').child(root.child('pilotControl').child('owner').val()).val() === true || root.child('access').child(root.child('pilotControl').child('owner').val()).val() === true) && auth.uid === root.child('pilotControl').child('reader').val() && !(root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true) && auth.uid !== root.child('pilotControl').child('owner').val() && $uid === root.child('pilotControl').child('owner').val())\"\n      },\n      \".read\": \"(auth != null && root.child('pushControl').child('enabled').val() === true && auth.uid === root.child('pushControl').child('bot').val())\"\n    },\n    \"pushPrefs\": {\n      \"$uid\": {\n        \".read\": \"(auth != null && (root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true) && auth.uid === $uid) || (auth != null && root.child('pilotControl').child('enabled').val() === true && root.child('pilotControl').child('start').val() <= now && now < root.child('pilotControl').child('stop').val() && root.child('pilotControl').child('stop').val() - root.child('pilotControl').child('start').val() <= 604800000 && (root.child('admins').child(root.child('pilotControl').child('owner').val()).val() === true || root.child('access').child(root.child('pilotControl').child('owner').val()).val() === true) && auth.uid === root.child('pilotControl').child('reader').val() && !(root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true) && auth.uid !== root.child('pilotControl').child('owner').val() && $uid === root.child('pilotControl').child('owner').val())\",\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true) && auth.uid === $uid\",\n        \".validate\": \"newData.hasChildren(['mode', 'always', 'oc', 'end', 'since'])\",\n        \"mode\": {\n          \".validate\": \"newData.isString() && newData.val().matches(/^(off|pick|all)$/)\"\n        },\n        \"always\": {\n          \".validate\": \"newData.isBoolean()\"\n        },\n        \"oc\": {\n          \".validate\": \"newData.isBoolean()\"\n        },\n        \"end\": {\n          \".validate\": \"newData.isString() && newData.val().matches(/^(07:[3-5][0-9]|0[89]:[0-5][0-9]|1[0-9]:[0-5][0-9]|2[0-3]:[0-5][0-9])$/)\"\n        },\n        \"since\": {\n          \".validate\": \"newData.val() === now || (data.exists() && newData.val() === data.val())\"\n        },\n        \"items\": {\n          \"$i\": {\n            \".validate\": \"$i.matches(/^([0-9]|1[0-7])$/) && newData.isString() && newData.val().matches(/^(board|reply|mention|memo|task|taskc|taskdone|duty|shift|shiftreq|approval|supreq|oc|feedback|release|taskdue|deadline|treatment)$/)\"\n          }\n        },\n        \"$other\": {\n          \".validate\": false\n        }\n      },\n      \".read\": \"(auth != null && root.child('pushControl').child('enabled').val() === true && auth.uid === root.child('pushControl').child('bot').val())\"\n    },\n    \"pushDevices\": {\n      \"$uid\": {\n        \".write\": \"(auth != null && (root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true) && auth.uid === $uid) || (auth != null && root.child('admins').child(auth.uid).val() === true && !newData.exists()) || ((auth != null && root.child('pushControl').child('enabled').val() === true && auth.uid === root.child('pushControl').child('bot').val()) && !newData.exists())\",\n        \"$id\": {\n          \".validate\": \"$id.matches(/^[0-9a-f-]{36}$/) && newData.isString() && newData.val().length <= 4096\",\n          \".read\": \"auth != null && root.child('pilotControl').child('enabled').val() === true && root.child('pilotControl').child('start').val() <= now && now < root.child('pilotControl').child('stop').val() && root.child('pilotControl').child('stop').val() - root.child('pilotControl').child('start').val() <= 604800000 && (root.child('admins').child(root.child('pilotControl').child('owner').val()).val() === true || root.child('access').child(root.child('pilotControl').child('owner').val()).val() === true) && auth.uid === root.child('pilotControl').child('reader').val() && !(root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true) && auth.uid !== root.child('pilotControl').child('owner').val() && $uid === root.child('pilotControl').child('owner').val() && $id === root.child('pilotControl').child('device').val()\",\n          \".write\": \"((auth != null && root.child('pushControl').child('enabled').val() === true && auth.uid === root.child('pushControl').child('bot').val()) && !newData.exists())\"\n        }\n      },\n      \".read\": \"(auth != null && root.child('pushControl').child('enabled').val() === true && auth.uid === root.child('pushControl').child('bot').val())\"\n    },\n    \"pushRefresh\": {\n      \"$uid\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true) && auth.uid === $uid || ((auth != null && root.child('pushControl').child('enabled').val() === true && auth.uid === root.child('pushControl').child('bot').val()) && !newData.exists())\",\n        \".validate\": \"newData.val() === now\"\n      },\n      \".read\": \"(auth != null && root.child('pushControl').child('enabled').val() === true && auth.uid === root.child('pushControl').child('bot').val())\"\n    },\n    \"pushRefreshAll\": {\n      \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true) || ((auth != null && root.child('pushControl').child('enabled').val() === true && auth.uid === root.child('pushControl').child('bot').val()) && !newData.exists())\",\n      \".validate\": \"newData.val() === now\",\n      \".read\": \"(auth != null && root.child('pushControl').child('enabled').val() === true && auth.uid === root.child('pushControl').child('bot').val())\"\n    },\n    \"pushSetup\": {\n      \".read\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true))\",\n      \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true))\",\n      \".validate\": \"newData.isNumber()\"\n    },\n    \"pushCalendar\": {\n      \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true))\",\n      \"$day\": {\n        \".validate\": \"$day.matches(/^\\\\d{4}-\\\\d{2}-\\\\d{2}$/)\",\n        \"$uid\": {\n          \".validate\": \"newData.val() === 'work' || newData.val() === 'oc' || newData.val() === 'night' || (newData.isString() && newData.val().matches(/^late[12]\\\\/([01][0-9]|2[0-3]):[0-5][0-9]\\\\/([01][0-9]|2[0-3]):[0-5][0-9]$/))\",\n          \".read\": \"auth != null && root.child('pilotControl').child('enabled').val() === true && root.child('pilotControl').child('start').val() <= now && now < root.child('pilotControl').child('stop').val() && root.child('pilotControl').child('stop').val() - root.child('pilotControl').child('start').val() <= 604800000 && (root.child('admins').child(root.child('pilotControl').child('owner').val()).val() === true || root.child('access').child(root.child('pilotControl').child('owner').val()).val() === true) && auth.uid === root.child('pilotControl').child('reader').val() && !(root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true) && auth.uid !== root.child('pilotControl').child('owner').val() && $uid === root.child('pilotControl').child('owner').val()\"\n        }\n      },\n      \".read\": \"(auth != null && root.child('pushControl').child('enabled').val() === true && auth.uid === root.child('pushControl').child('bot').val())\"\n    },\n    \"pushOff\": {\n      \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true))\",\n      \"$day\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true)\",\n        \".validate\": \"$day.matches(/^\\\\d{4}-\\\\d{2}-\\\\d{2}$/)\",\n        \"$uid\": {\n          \".validate\": \"newData.val() === true\",\n          \".read\": \"auth != null && root.child('pilotControl').child('enabled').val() === true && root.child('pilotControl').child('start').val() <= now && now < root.child('pilotControl').child('stop').val() && root.child('pilotControl').child('stop').val() - root.child('pilotControl').child('start').val() <= 604800000 && (root.child('admins').child(root.child('pilotControl').child('owner').val()).val() === true || root.child('access').child(root.child('pilotControl').child('owner').val()).val() === true) && auth.uid === root.child('pilotControl').child('reader').val() && !(root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true) && auth.uid !== root.child('pilotControl').child('owner').val() && $uid === root.child('pilotControl').child('owner').val()\"\n        }\n      },\n      \".read\": \"(auth != null && root.child('pushControl').child('enabled').val() === true && auth.uid === root.child('pushControl').child('bot').val())\"\n    },\n    \"pushDue\": {\n      \"$id\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true)\",\n        \".validate\": \"newData.hasChildren(['day', 'targets'])\",\n        \"day\": {\n          \".validate\": \"newData.isString() && newData.val().matches(/^\\\\d{4}-\\\\d{2}-\\\\d{2}$/)\"\n        },\n        \"targets\": {\n          \"$uid\": {\n            \".validate\": \"newData.val() === true\"\n          }\n        },\n        \"$other\": {\n          \".validate\": false\n        }\n      },\n      \".read\": \"(auth != null && root.child('pushControl').child('enabled').val() === true && auth.uid === root.child('pushControl').child('bot').val())\"\n    },\n    \"pushEvents\": {\n      \"$id\": {\n        \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true) && !data.exists() && newData.exists() || ((auth != null && root.child('pushControl').child('enabled').val() === true && auth.uid === root.child('pushControl').child('bot').val()) && !newData.exists())\",\n        \".validate\": \"newData.hasChildren(['kind', 'ts', 'to', 'by']) && (newData.child('kind').val() !== 'board' || (newData.hasChild('ref') && root.child('board').child(newData.child('ref').val()).child('uid').val() === auth.uid)) && (newData.child('kind').val() !== 'reply' || (newData.hasChild('ref') && root.child('board').child(newData.child('ref').val()).child('uid').val() === newData.child('to').val())) && (newData.child('kind').val() !== 'feedback' || (newData.hasChild('ref') && root.child('feedback').child(newData.child('ref').val()).exists())) && (newData.child('kind').val() !== 'treatment' || (newData.hasChild('slot') && root.child('data').child('emailjsCfg').child('hdTreatNotify').child('enabled').val() === true && root.child('data').child('emailjsCfg').child('hdTreatNotify').child('recipientUids').child(newData.child('slot').val()).val() === newData.child('to').val()))\",\n        \"kind\": {\n          \".validate\": \"newData.isString() && newData.val().matches(/^(board|reply|mention|memo|task|taskc|taskdone|duty|shift|shiftreq|approval|supreq|oc|feedback|release|treatment)$/) && (!newData.val().matches(/^(shift|release|shiftreq)$/) || (auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true))))\"\n        },\n        \"by\": {\n          \".validate\": \"newData.val() === auth.uid\"\n        },\n        \"to\": {\n          \".validate\": \"newData.isString() && newData.val().matches(/^[a-zA-Z0-9_-]{1,128}$/) && (newData.val() !== 'all' || newData.parent().child('kind').val().matches(/^(board|feedback|release)$/))\"\n        },\n        \"ts\": {\n          \".validate\": \"newData.val() === now\"\n        },\n        \"ref\": {\n          \".validate\": \"newData.isString() && newData.val().matches(/^[a-zA-Z0-9_-]{1,128}$/)\"\n        },\n        \"note\": {\n          \".validate\": \"newData.isString() && newData.val().matches(/^[a-zA-Z0-9_-]{1,128}$/)\"\n        },\n        \"$other\": {\n          \".validate\": false\n        },\n        \"tx\": {\n          \".validate\": \"newData.parent().child('kind').val() === 'treatment' && newData.hasChildren(['a', 'd']) && (newData.child('a').val() === 'added' || newData.hasChild('f')) && (newData.child('a').val() === 'deleted' || newData.hasChild('t'))\",\n          \"a\": {\n            \".validate\": \"newData.isString() && newData.val().matches(/^(added|changed|deleted)$/)\"\n          },\n          \"d\": {\n            \".validate\": \"newData.isString() && newData.val().matches(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/)\"\n          },\n          \"f\": {\n            \".validate\": \"newData.parent().hasChild('fi') && newData.isString() && newData.val() === root.child('data').child('hdTreatments').child(newData.parent().child('fi').val()).val()\"\n          },\n          \"fi\": {\n            \".validate\": \"newData.isString() && newData.val().matches(/^[0-9]{1,3}$/) && newData.parent().hasChild('f')\"\n          },\n          \"t\": {\n            \".validate\": \"newData.parent().hasChild('ti') && newData.isString() && newData.val() === root.child('data').child('hdTreatments').child(newData.parent().child('ti').val()).val()\"\n          },\n          \"ti\": {\n            \".validate\": \"newData.isString() && newData.val().matches(/^[0-9]{1,3}$/) && newData.parent().hasChild('t')\"\n          },\n          \"$other\": {\n            \".validate\": false\n          }\n        },\n        \"slot\": {\n          \".validate\": \"newData.parent().child('kind').val() === 'treatment' && newData.isString() && newData.val().matches(/^[0-9]{1,4}$/)\"\n        }\n      },\n      \".read\": \"(auth != null && root.child('pushControl').child('enabled').val() === true && auth.uid === root.child('pushControl').child('bot').val())\"\n    },\n    \"pushInbox\": {\n      \"$uid\": {\n        \".read\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true) && auth.uid === $uid\",\n        \"$id\": {\n          \"read\": {\n            \".write\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true) && auth.uid === $uid && data.parent().exists() && newData.val() === true\"\n          }\n        }\n      },\n      \".read\": \"(auth != null && root.child('pushControl').child('enabled').val() === true && auth.uid === root.child('pushControl').child('bot').val())\",\n      \".write\": \"(auth != null && root.child('pushControl').child('enabled').val() === true && auth.uid === root.child('pushControl').child('bot').val())\"\n    },\n    \"fcmTokens\": {\n      \".read\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true))\",\n      \"$uid\": {\n        \".write\": \"auth != null && auth.uid === $uid && (root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true)\"\n      }\n    },\n    \"access\": {\n      \".read\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || (root.child('devs').child(auth.uid).val() === true && root.child('access').child(auth.uid).val() === true)) || (auth != null && root.child('pushControl').child('enabled').val() === true && auth.uid === root.child('pushControl').child('bot').val())\",\n      \"$uid\": {\n        \".read\": \"auth != null && auth.uid === $uid\",\n        \".write\": \"auth != null && root.child('admins').child(auth.uid).val() === true\",\n        \".validate\": \"newData.isBoolean()\"\n      }\n    },\n    \"security\": {\n      \"enforced\": {\n        \".read\": \"auth != null\",\n        \".write\": \"auth != null && root.child('admins').child(auth.uid).val() === true\",\n        \".validate\": \"newData.isBoolean()\"\n      }\n    },\n    \"pilotControl\": {\n      \".read\": false,\n      \".write\": false\n    },\n    \"pilotQueue\": {\n      \".read\": \"auth != null && root.child('pilotControl').child('enabled').val() === true && root.child('pilotControl').child('start').val() <= now && now < root.child('pilotControl').child('stop').val() && root.child('pilotControl').child('stop').val() - root.child('pilotControl').child('start').val() <= 604800000 && (root.child('admins').child(root.child('pilotControl').child('owner').val()).val() === true || root.child('access').child(root.child('pilotControl').child('owner').val()).val() === true) && auth.uid === root.child('pilotControl').child('reader').val() && !(root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true) && auth.uid !== root.child('pilotControl').child('owner').val()\",\n      \"$id\": {\n        \".write\": \"auth != null && root.child('pilotControl').child('enabled').val() === true && root.child('pilotControl').child('start').val() <= now && now < root.child('pilotControl').child('stop').val() && root.child('pilotControl').child('stop').val() - root.child('pilotControl').child('start').val() <= 604800000 && (root.child('admins').child(root.child('pilotControl').child('owner').val()).val() === true || root.child('access').child(root.child('pilotControl').child('owner').val()).val() === true) && (root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true) && (auth.uid !== root.child('pilotControl').child('owner').val() || newData.child('kind').val() === 'treatment' || newData.child('kind').val() === 'release') && !data.exists() && newData.exists()\",\n        \".validate\": \"newData.hasChildren(['kind','ts']) && newData.child('ts').val() === now && ((newData.child('kind').val() === 'board' && root.child('board').child($id).child('uid').val() === auth.uid && root.child('board').child($id).child('ts').val() >= root.child('pilotControl').child('start').val()) || (newData.child('kind').val() === 'shift' && (root.child('admins').child(auth.uid).val() === true || root.child('devs').child(auth.uid).val() === true) && newData.child('to').val() === root.child('pilotControl').child('owner').val()) || (newData.child('kind').val() === 'treatment' && $id.matches(/^hdtm_[a-z0-9_]+$/) && newData.hasChild('slot') && root.child('data').child('emailjsCfg').child('hdTreatNotify').child('enabled').val() === true && root.child('data').child('emailjsCfg').child('hdTreatNotify').child('recipientUids').child(newData.child('slot').val()).val() === root.child('pilotControl').child('owner').val()) || (newData.child('kind').val().matches(/^(mention|task|taskc|taskdone|shiftreq|approval|supreq|oc)$/) && root.child('notifications').child(root.child('pilotControl').child('owner').val()).child($id).child('type').val() === newData.child('kind').val()) || (newData.child('kind').val() === 'reply' && newData.hasChild('ref') && root.child('board').child(newData.child('ref').val()).child('uid').val() === root.child('pilotControl').child('owner').val()) || (newData.child('kind').val() === 'feedback' && $id.matches(/^fb_[a-zA-Z0-9_-]+$/) && root.child('devs').child(root.child('pilotControl').child('owner').val()).val() === true) || (newData.child('kind').val() === 'release' && $id.matches(/^release_[0-9]+$/) && (root.child('admins').child(auth.uid).val() === true || root.child('devs').child(auth.uid).val() === true)) || (newData.child('kind').val().matches(/^(duty|memo)$/)))\",\n        \"kind\": {\n          \".validate\": \"newData.isString()\"\n        },\n        \"ts\": {\n          \".validate\": \"newData.isNumber()\"\n        },\n        \"to\": {\n          \".validate\": \"newData.val() === root.child('pilotControl').child('owner').val()\"\n        },\n        \"$other\": {\n          \".validate\": false\n        },\n        \"slot\": {\n          \".validate\": \"newData.parent().child('kind').val() === 'treatment' && newData.isString() && newData.val().matches(/^[0-9]{1,4}$/)\"\n        },\n        \"ref\": {\n          \".validate\": \"newData.parent().child('kind').val().matches(/^(mention|memo|reply|task|taskc|taskdone)$/) && newData.isString() && newData.val().matches(/^[a-zA-Z0-9_-]{1,100}$/)\"\n        },\n        \"tx\": {\n          \".validate\": \"newData.parent().child('kind').val() === 'treatment' && newData.hasChildren(['a', 'd']) && (newData.child('a').val() === 'added' || newData.hasChild('f')) && (newData.child('a').val() === 'deleted' || newData.hasChild('t'))\",\n          \"a\": {\n            \".validate\": \"newData.isString() && newData.val().matches(/^(added|changed|deleted)$/)\"\n          },\n          \"d\": {\n            \".validate\": \"newData.isString() && newData.val().matches(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/)\"\n          },\n          \"f\": {\n            \".validate\": \"newData.parent().hasChild('fi') && newData.isString() && newData.val() === root.child('data').child('hdTreatments').child(newData.parent().child('fi').val()).val()\"\n          },\n          \"fi\": {\n            \".validate\": \"newData.isString() && newData.val().matches(/^[0-9]{1,3}$/) && newData.parent().hasChild('f')\"\n          },\n          \"t\": {\n            \".validate\": \"newData.parent().hasChild('ti') && newData.isString() && newData.val() === root.child('data').child('hdTreatments').child(newData.parent().child('ti').val()).val()\"\n          },\n          \"ti\": {\n            \".validate\": \"newData.isString() && newData.val().matches(/^[0-9]{1,3}$/) && newData.parent().hasChild('t')\"\n          },\n          \"$other\": {\n            \".validate\": false\n          }\n        }\n      }\n    },\n    \"pilotSeen\": {\n      \".read\": \"auth != null && root.child('pilotControl').child('enabled').val() === true && root.child('pilotControl').child('start').val() <= now && now < root.child('pilotControl').child('stop').val() && root.child('pilotControl').child('stop').val() - root.child('pilotControl').child('start').val() <= 604800000 && (root.child('admins').child(root.child('pilotControl').child('owner').val()).val() === true || root.child('access').child(root.child('pilotControl').child('owner').val()).val() === true) && auth.uid === root.child('pilotControl').child('reader').val() && !(root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true) && auth.uid !== root.child('pilotControl').child('owner').val()\",\n      \"$id\": {\n        \".write\": \"auth != null && root.child('pilotControl').child('enabled').val() === true && root.child('pilotControl').child('start').val() <= now && now < root.child('pilotControl').child('stop').val() && root.child('pilotControl').child('stop').val() - root.child('pilotControl').child('start').val() <= 604800000 && (root.child('admins').child(root.child('pilotControl').child('owner').val()).val() === true || root.child('access').child(root.child('pilotControl').child('owner').val()).val() === true) && auth.uid === root.child('pilotControl').child('owner').val()\",\n        \".validate\": \"newData.val() === true\"\n      }\n    },\n    \"pilotLedger\": {\n      \".read\": \"auth != null && root.child('pilotControl').child('enabled').val() === true && root.child('pilotControl').child('start').val() <= now && now < root.child('pilotControl').child('stop').val() && root.child('pilotControl').child('stop').val() - root.child('pilotControl').child('start').val() <= 604800000 && (root.child('admins').child(root.child('pilotControl').child('owner').val()).val() === true || root.child('access').child(root.child('pilotControl').child('owner').val()).val() === true) && auth.uid === root.child('pilotControl').child('reader').val() && !(root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true) && auth.uid !== root.child('pilotControl').child('owner').val()\",\n      \".write\": \"auth != null && root.child('pilotControl').child('enabled').val() === true && root.child('pilotControl').child('start').val() <= now && now < root.child('pilotControl').child('stop').val() && root.child('pilotControl').child('stop').val() - root.child('pilotControl').child('start').val() <= 604800000 && (root.child('admins').child(root.child('pilotControl').child('owner').val()).val() === true || root.child('access').child(root.child('pilotControl').child('owner').val()).val() === true) && auth.uid === root.child('pilotControl').child('reader').val() && !(root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true) && auth.uid !== root.child('pilotControl').child('owner').val()\"\n    },\n    \"pilotPublic\": {\n      \".read\": \"auth != null && (root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true)\",\n      \".write\": false\n    },\n    \"pilotDue\": {\n      \".read\": \"auth != null && root.child('pilotControl').child('enabled').val() === true && root.child('pilotControl').child('start').val() <= now && now < root.child('pilotControl').child('stop').val() && root.child('pilotControl').child('stop').val() - root.child('pilotControl').child('start').val() <= 604800000 && (root.child('admins').child(root.child('pilotControl').child('owner').val()).val() === true || root.child('access').child(root.child('pilotControl').child('owner').val()).val() === true) && auth.uid === root.child('pilotControl').child('reader').val() && !(root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true) && auth.uid !== root.child('pilotControl').child('owner').val()\",\n      \".write\": \"auth != null && root.child('pilotControl').child('enabled').val() === true && root.child('pilotControl').child('start').val() <= now && now < root.child('pilotControl').child('stop').val() && root.child('pilotControl').child('stop').val() - root.child('pilotControl').child('start').val() <= 604800000 && (root.child('admins').child(root.child('pilotControl').child('owner').val()).val() === true || root.child('access').child(root.child('pilotControl').child('owner').val()).val() === true) && (root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true) && auth.uid === root.child('pilotControl').child('owner').val()\",\n      \"$id\": {\n        \".write\": \"auth != null && root.child('pilotControl').child('enabled').val() === true && root.child('pilotControl').child('start').val() <= now && now < root.child('pilotControl').child('stop').val() && root.child('pilotControl').child('stop').val() - root.child('pilotControl').child('start').val() <= 604800000 && (root.child('admins').child(root.child('pilotControl').child('owner').val()).val() === true || root.child('access').child(root.child('pilotControl').child('owner').val()).val() === true) && (root.child('admins').child(auth.uid).val() === true || root.child('access').child(auth.uid).val() === true)\",\n        \".validate\": \"$id.matches(/^[a-zA-Z0-9_-]{1,80}$/) && (newData.val() === 'open' || (newData.isString() && newData.val() === root.child('tasks').child($id).child('due').val() && newData.val().matches(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/)))\"\n      }\n    },\n    \"pushControl\": {\n      \".read\": false,\n      \".write\": false\n    },\n    \"pushLastDay\": {\n      \".read\": \"(auth != null && root.child('pushControl').child('enabled').val() === true && auth.uid === root.child('pushControl').child('bot').val())\",\n      \".write\": \"(auth != null && root.child('pushControl').child('enabled').val() === true && auth.uid === root.child('pushControl').child('bot').val())\",\n      \".validate\": \"newData.isString() && newData.val().matches(/^\\\\d{4}-\\\\d{2}-\\\\d{2}$/)\"\n    },\n    \"pushLease\": {\n      \".read\": \"(auth != null && root.child('pushControl').child('enabled').val() === true && auth.uid === root.child('pushControl').child('bot').val())\",\n      \".write\": \"(auth != null && root.child('pushControl').child('enabled').val() === true && auth.uid === root.child('pushControl').child('bot').val())\",\n      \".validate\": \"newData.isNumber()\"\n    }\n  }\n}";

/* ===== 仕様書 ===== */
function renderSpec() {
  var el = document.getElementById('spec-body');
  if (!el || el.innerHTML) return; /* 一度描画したら再描画しない */

  var S = '<style>.spec-h1{font-size:17px;font-weight:900;color:var(--ac);border-bottom:3px solid var(--ac);padding-bottom:6px;margin:20px 0 10px}.spec-h2{font-size:14px;font-weight:800;color:var(--txt);margin:16px 0 6px;padding:4px 0 4px 10px;border-left:4px solid var(--ac)}.spec-h3{font-size:12px;font-weight:700;color:var(--txt2);margin:10px 0 4px}.spec-p{font-size:12px;color:var(--txt);line-height:1.8;margin:0 0 6px}.spec-tbl{width:100%;border-collapse:collapse;font-size:11px;margin-bottom:10px}.spec-tbl th{background:var(--ac);color:var(--on-ac);padding:5px 8px;text-align:left}.spec-tbl td{padding:5px 8px;border:1px solid var(--bdr);vertical-align:top}.spec-tbl tr:nth-child(even) td{background:var(--sur2)}.spec-badge{display:inline-block;padding:1px 6px;border-radius:10px;font-size:10px;font-weight:700}.spec-admin{background:var(--gd-bg);color:var(--gd);border:1px solid var(--gd-bdr)}.spec-user{background:var(--ac-bg);color:var(--ac);border:1px solid var(--ac)}.spec-box{background:var(--sur2);border:1px solid var(--bdr);border-radius:6px;padding:8px 12px;margin:6px 0;font-size:12px}.spec-warn{background:var(--or-bg);border:1px solid var(--or);border-radius:6px;padding:8px 12px;margin:6px 0;font-size:12px}</style>';

  S += '<div class="spec-h1">分院CE連絡表　システム仕様書</div>';
  S += '<div class="spec-p">バージョン：2026年6月　作成：CE部門内製</div>';

  // 1. システム概要
  S += '<div class="spec-h1">1. システム概要</div>';
  S += '<div class="spec-p">臨床工学技士（CE）部門の日次連絡表をWeb上で管理するシステムです。GitHub Pages（無料ホスティング）とFirebase Realtime Database＋Storage（クラウド同期）で動作します。</div>';
  S += '<table class="spec-tbl"><tr><th>項目</th><th>内容</th></tr>';
  S += '<tr><td>動作環境</td><td>モダンブラウザ（Chrome / Safari / Edge）、スマートフォン対応</td></tr>';
  S += '<tr><td>ホスティング</td><td>GitHub Pages（無料）</td></tr>';
  S += '<tr><td>データベース</td><td>Firebase Realtime Database（無料枠：1GB）</td></tr>';
  S += '<tr><td>ファイルストレージ</td><td>Firebase Storage（無料枠：5GB）画像・動画保存用</td></tr>';
  S += '<tr><td>認証</td><td>Firebase Authentication（メール＋パスワード）</td></tr>';
  S += '<tr><td>ローカルフォールバック</td><td>Firebase未接続時はブラウザLocalStorageに保存</td></tr>';
  S += '</table>';

  // 2. アカウント種別
  S += '<div class="spec-h1">2. アカウント種別と権限</div>';
  S += '<table class="spec-tbl"><tr><th>機能</th><th><span class="spec-badge spec-admin">👑 管理者</span></th><th><span class="spec-badge spec-user">' + ico('user', 14) + ' 一般</span></th></tr>';
  [['連絡表の閲覧・担当割り当て','✅','✅'],['チェックリスト操作','✅','✅（ロック時不可）'],
   ['申し送り投稿','✅','✅（ロック時不可）'],['申し送り削除','✅ 全員分','✅ 自分のみ'],
   ['掲示板の投稿・返信','✅','✅'],['掲示板の削除','✅ 全員分','✅ 自分のみ'],
   ['タイムライン（旧スケジュール）','✅','✅（duty非ロック時）'],
   ['連絡表の生成・削除','✅','❌'],['スタッフ・業務マスタ編集','✅','❌'],
   ['ロック設定変更','✅','❌'],['操作ログ閲覧','✅','❌'],
   ['自動削除設定','✅','❌'],['Excelから勤務表インポート','✅','✅'],
   ['ユーザー管理・権限付与（アプリ内）','✅','❌'],['データバックアップ・復元','✅','❌'],
  ].forEach(function(r){S+='<tr><td>'+r[0]+'</td><td style="text-align:center">'+r[1]+'</td><td style="text-align:center">'+r[2]+'</td></tr>';});
  S += '</table>';
  S += '<div class="spec-box">管理者の設定：Firebase Console → Realtime Database → /admins/{uid}: true を追加。または既存管理者が「🔑 管理者設定」タブの「管理者にする」ボタンでアプリ内から付与可能。</div>';

  // 3. サイドバータブ
  S += '<div class="spec-h1">3. サイドバー機能</div>';
  S += '<table class="spec-tbl"><tr><th>タブ</th><th>権限</th><th>機能</th></tr>';
  [['🏠 トップ','全員','最初に開く画面。よく使う機能を2列のタイルで並べ、今日の残り件数・未読の数などを出す。タイルの長押し（または編集）でつかんで並べ替え・✕で外す・追加（<code>/userPrefs/{uid}</code>）。「勤務・担当」「ヘルプ」は複数の画面をまとめた1項目で、開くと画面の上に切り替えのタブが出る。初期の並びは管理者がマスタで決める（<code>D.homeCfg</code>）'],
   ['🗂 すべての機能','全員','機能のグループ別一覧（毎日の業務／予定・担当／記録・集計／資料／管理）。☆ でトップに足す・外す。マイ担当・実績は「勤務・担当」の下に字下げで並ぶ。機能を開く処理は <code>homeOpen(id)</code> の1か所'],
   ['⚙ 設定','全員','最初に開く画面（トップ／今日の連絡表）の選択と、トップを初期に戻す'],
   ['📅 カレンダー','全員','カレンダー表示（トップ・すべての機能から開く）。日付クリックで連絡表を開く/作成。🔴未完了・🔵完了ドット'],
   ['📊 担当表','全員','縦:日付/横:スタッフ の担当マトリックス表。サブタブで OC集計・業務集計・公平性チェックも表示。CSV出力・印刷ボタン付き'],
   ['📋 タスク','全員','日付にひもづかない仕事の割り振り（<code>/tasks</code>）と自分専用メモ（<code>/taskMemos/{uid}</code>）。画像添付可。以前は担当表のサブタブだったが、埋もれて気づかれないため独立タブに昇格'],
   ['📚 資料','全員','使い方ガイド・🏭メーカー担当者連絡先（サブメニュー）'],
   ['👥 職員・勤務表（マスタ）','管理者','職員とアカウント・PHS番号の追加/削除/並び替え、勤務表Excelインポート'],
   ['📋 業務','管理者','共通業務・曜日別業務・オペ/カテ術式・担当枠・タイムラインのプリセットのマスタ管理'],
   ['🔒 ロック','管理者','項目ごとにロック設定、PHS表示ON/OFF、自動削除設定'],
   ['📋 ログ','管理者','操作ログ最新100件を表示'],
   ['🔑 管理資料','管理者','仕様書・マニュアル・管理者設定・引き継ぎ・法令GL（サブメニュー）'],
  ].forEach(function(r){S+='<tr><td>'+r[0]+'</td><td><span class="spec-badge '+(r[1]==='全員'?'spec-user':'spec-admin')+'">'+r[1]+'</span></td><td>'+r[2]+'</td></tr>';});
  S += '</table>';
  S += '<div class="spec-box">🔀 「📚 資料 ▾」（全員向け：使い方・メーカー）と「🔑 管理資料 ▾」（管理者専用：仕様書・マニュアル等）はそれぞれ独立したサブメニューで、片方を開くともう片方は自動的に閉じます。以前は独立タブだった「📘 使い方」は「📚 資料 ▾」の中に移動しました。</div>';
  S += '<div class="spec-box">💻 PCでは、サイドバーのタブを選ぶと内容がメインエリア全幅に広がって表示されます（担当表・各資料を含む）。スマホでは全画面表示＋「← 戻る」。「📢 掲示板」「⏰ スケジュール」はサイドバーのタブではなく、連絡表ページのヘッダーボタンから開くモーダルです（活用されやすいよう、他のヘッダーボタンと同じ並びに置いています）。</div>';

  // 3-2. 追加機能（掲示板・スケジュール・集計）
  S += '<div class="spec-h1">3-2. 追加機能の詳細</div>';
  S += '<div class="spec-h2">' + ico('speakerphone', 14) + ' 掲示板</div>';
  S += '<div class="spec-p">連絡表とは独立した部門内の掲示板。Firebase <code>/board</code> に保存（連絡表データ <code>/data</code> とは別系統）。全員が投稿・返信でき、自分の投稿は自分で削除、管理者は全員分を削除・ピン留め可。サイドバーのタブは廃止し、日ページのヘッダーにある「📢 掲示板」ボタン（<code>openBoardPanel()</code>）からモーダルで開きます。未読の投稿数はそのボタンの赤バッジに出て、開くと既読になります（既読時刻は端末の localStorage <code>ce2_boardread</code> に保持。未読の数え元は <code>boardUnreadCount()</code> 1つ）。</div>';
  S += '<div class="spec-h2">' + ico('clock', 14) + ' タイムライン（旧スケジュール）</div>';
  S += '<div class="spec-p">「流れ」と「担当別」の2画面を切り替える。流れは <code>timelineEvents(ds)</code> が集めた時刻つきの業務（CE：オペ・カテ入室時間、PSG外し、OC、通知時刻つきチェック／両主観：タブレット貸出、手で置いた予定）を時刻順に並べ、今日なら現在時刻の線を引く。AMOC/PMOC・入室時間なしの症例は末尾の「時刻未定」枠、前日以前からの未返却タブレットは先頭の枠に入る。自動の予定は元データを映すだけで、タイムラインからは書き込まない。担当別は下記の従来の表に、自動の予定を枠線付きで重ねる（担当者の列が無いものは「全体」列）。</div>';
  S += '<div class="spec-p">日付ごとに、勤務者を列にした縦型タイムテーブル（8:00〜21:00／15分刻み）。プリセットブロック（業務マスタで編集可）をタップ選択→列タップ、またはドラッグ＆ドロップで配置。ブロックはドラッグで移動／下端ハンドルでリサイズ。<code>D.pages[ds].schedule</code> に保存。担当割り当てから一括取り込みも可能。duty がロックされている場合、一般ユーザーは閲覧のみ。掲示板と同じくサイドバーのタブは廃止し、日ページのヘッダーにある「🕒 タイムライン」ボタン（<code>openSchedPanel()</code>）からモーダルで開きます。</div>';
  S += '<div class="spec-h2">' + ico('chart-bar', 14) + ' 担当表 / 📈 集計（サブタブ構成）</div>';
  S += '<div class="spec-box">担当表タブ（<code>#pane-assign</code> / <code>swSubTab</code>）は at / my / fair / hdfair / perf、集計タブ（<code>#pane-sum</code> / <code>swSumTab</code>）は ops / oc / hd。集計タブはCE・HDどちらの主観でも3つとも表示する。📋 タスクは以前ここのサブタブだったが独立タブ（<code>#pane-task</code>）へ移した。</div>';
  S += '<table class="spec-tbl"><tr><th>タブ</th><th>サブタブ</th><th>内容</th></tr>';
  S += '<tr><td rowspan="5">' + ico('chart-bar', 14) + ' 担当表</td><td>📊 担当表</td><td>縦:日付／横:スタッフ の担当マトリックス（CE主観のみ）</td></tr>';
  S += '<tr><td>👤 マイ担当</td><td>自分の担当枠・スケジュール・HD勤務のシフト（両主観）</td></tr>';
  S += '<tr><td>⚖️ CE公平性</td><td>スタッフ×担当枠の割当回数マトリックス（CE主観・管理者のみ）</td></tr>';
  S += '<tr><td>⚖️ HD公平性</td><td>スタッフ×HDシフトコード（M〜B・準夜）の回数マトリックス（HD主観・管理者のみ）</td></tr>';
  S += '<tr><td>🎓 実績</td><td>個人の実績（症例・治療の内訳／配置日数／指導回数／OC）と教育到達度、スキルマップ。両主観で表示。詳細は次節</td></tr>';
  S += '<tr><td rowspan="3">' + ico('chart-line', 14) + ' 集計</td><td>📈 CE集計</td><td>オペ・カテ等の件数を集計（日別／明細の切替あり）</td></tr>';
  S += '<tr><td>📞 OC集計</td><td>その月のオンコール担当回数をスタッフ別に集計</td></tr>';
  S += '<tr><td>🩸 HD集計</td><td>血液浄化の実施件数（日中透析室・準夜・BW・病棟・特殊治療）を集計</td></tr>';
  S += '<tr><td colspan="3" style="font-size:11px">公平性は列ごとに最多（赤）/最少（青）を強調し、最大−最小が一定（既定3）以上で偏り警告。表の描画は <code>fairnessHTML()</code> でCE/HD共通。</td></tr>';
  S += '</table>';

  S += '<div class="spec-h2">' + ico('school', 14) + ' 実績・教育到達度</div>';
  S += '<div class="spec-p">「誰が何にどれだけ携わったか」の個人実績と、教育の到達度（5段階）を扱う。担当表タブの🎓実績サブタブから開く（両主観で表示）。到達度・実績とも<b>OPE／カテ／病棟外回り／機器管理／透析／特殊治療の6分類</b>に統一している——担当枠やHD役割は「その日どこに立ったか」であってスキルではないため評価単位にせず、枠ごとの回数はCE/HD公平性タブが既に担当している。</div>';
  S += '<div class="spec-box">データは <code>D.eduProgress = { 氏名: { 項目key: {lv, by, ts, hist[], goalFy?} } }</code>（トップレベル<code>D</code>の一部、専用Firebaseパスは持たない）。<code>lv</code>は1=未／2=見学／3=介助／4=単独／5=指導可。<b>キーが存在しない＝未評価</b>（lv:0は使わない）。押すたびに<code>hist</code>に追記し、いつ・誰が・何段階にしたかを残す。<code>goalFy</code>は手動で追加した目標の年度（数値）。</div>';
  S += '<table class="spec-tbl"><tr><th>分類id</th><th>大分類key</th><th>細目keyのprefix</th><th>細目マスタ</th></tr>';
  S += '<tr><td>OPE</td><td rowspan="6"><code>cat:&lt;分類id&gt;</code></td><td><code>ope:&lt;科&gt;|&lt;中カテゴリ&gt;|&lt;術式&gt;</code></td><td><code>D.opeTree</code>（既存）</td></tr>';
  S += '<tr><td>カテ</td><td><code>cath:&lt;科&gt;|&lt;中カテゴリ&gt;|&lt;術式&gt;</code></td><td><code>D.cathTree</code>（既存）</td></tr>';
  S += '<tr><td>病棟外回り</td><td><code>ward:&lt;項目&gt;</code></td><td><code>D.eduItems.ward</code>（新設・空スタート）</td></tr>';
  S += '<tr><td>機器管理</td><td><code>device:&lt;項目&gt;</code></td><td><code>D.eduItems.device</code>（新設・空スタート）</td></tr>';
  S += '<tr><td>透析</td><td><code>hd:&lt;項目&gt;</code></td><td><code>D.eduItems.hd</code>（新設・空スタート）</td></tr>';
  S += '<tr><td>特殊治療</td><td><code>hdsp:&lt;治療名&gt;</code></td><td><code>D.hdTreatments</code>（既存）</td></tr>';
  S += '</table>';
  S += '<div class="spec-box"><b>OPE/カテだけ階層をキーに含める。</b>実データの「低位前方切除術」は消化器外科の<b>腹腔鏡下とロボット支援下の両方</b>にあり（右半結腸切除術・左半結腸切除術・S状結腸切除術も同様）、術式名だけをキーにすると2つの到達度が同じレコードに混ざる。キー生成は必ず <code>eduKey(catId, dept, cat, name)</code> を通すこと——禁止文字（<code>. # $ [ ] /</code>）の除去もここで行う。キーは<code>fbSafeKey</code>済みで元の表記に戻せないので、画面には <code>eduCatItems()</code> が返す記述子の <code>label</code>（<code>中カテゴリ / 術式</code>）を使う。科は列見出しの<code>title</code>・個人ビューの区切り見出し・並び順に使う。</div>';
  S += '<div class="spec-p">大分類キーはラベル文字列に依存しない固定id（<code>eduCategories()</code>）。担当枠ラベル→分類idの変換（実績「配置の日数」の集計にだけ使う）は <code>eduDutyCat(label)</code> が部分一致で行う——<code>slot.id</code>ではなく<code>label</code>で照合するのは、idが枠を作り直すたびに再採番されるため（<code>FAIR_MERGE</code>/<code>myDutyLabels</code>と同じ）。フリー・遅出フリーは<code>eduDutyCat</code>が<code>\'free\'</code>を返し、到達度は持たず実績にだけ「その他」として日数を出す（フリー中心の人の実績が全項目0日にならないようにするため）。</div>';
  S += '<div class="spec-p">細目は<b>分類マスタの全件</b>（<code>eduCatItems(catId)</code>）が経験の有無に関わらず並ぶ。経験済み（症例に担当者として名前がある、またはHD特殊治療の実施者に入っている）には印を、年度付きの<b>目標</b>には🎯バッジを添える。マスタに無い自由入力の術式で経験があるものは列にはせず、個人ビューに件数だけ注記する。</div>';
  S += '<table class="spec-tbl"><tr><th>操作</th><th>できる人</th></tr>';
  S += '<tr><td>閲覧・押下（自分以外）／スキルマップ</td><td>管理者、または <code>perm_edu</code> を付与された教育担当（<code>canEdu()</code>）</td></tr>';
  S += '<tr><td>閲覧（自分の分のみ）</td><td>全員</td></tr>';
  S += '</table>';
  S += '<div class="spec-box"><code>perm_edu</code>は<code>D.lk</code>のロックではなく<code>tab_master</code>と同じ明示付与の権限（ユーザー管理の「📑 タブ表示」から付与）。<code>D.lk</code>の既定は全解放（<code>D.lk={}</code>）なので、ロックにすると既定で全員が押せてしまうため。</div>';
  S += '<div class="spec-p"><b>教育項目マスタ</b>（<code>D.eduItems = {ward:[], device:[], hd:[]}</code>）は病棟外回り・機器管理・透析の細目を管理者/教育担当が登録する（マスタタブの「🎓 教育項目マスタ」）。編集権限はあえて<code>mst</code>ではなく<code>isAdmin || canEdu()</code>——<code>mst</code>を渡すとOPE/カテ術式マスタや担当枠まで触れてしまうため。</div>';
  S += '<div class="spec-p"><b>🗺 スキルマップ</b>は分類チップ（総括／OPE／カテ／病棟外回り／機器管理／透析／特殊治療）が常設され、押すと即座にその分類の細目マップに切り替わる（列見出しクリックという隠し導線は廃止）。細目マップの列はマスタの全件（未経験の項目も空白列として並ぶ）。セルは段階の頭文字＋経験件数（例「単 3」）で、経験があるのに未評価の項目が一目で分かる。経験件数はOPE/カテ/特殊治療のみ（症例・治療の実施記録から全期間で集計）、病棟外回り/機器管理/透析には記録源が無いため常に頭文字のみ。</div>';
  S += '<div class="spec-p">記録側：HD特殊治療の行に <b>実施者</b>／<b>教育者</b>（どちらもチップ、複数可、常時表示）を追加。<code>dat.hdCount.sp</code>の要素は旧形式（治療名の文字列）から <code>{n, staff[], edu[]}</code> のオブジェクトに拡張——<code>hdCountSpArr/hdCountSpFilled/hdCountEnsureSpArr</code>の3アクセサが<code>hdSpNorm()</code>で正規化するため旧データもそのまま読める。オペ・カテの症例行にも同型の<b>教育者</b>欄を追加できるが、<code>D.eduCfg.ceEdu</code>（既定false）でON/OFFするマスタ設定が必要（📋業務タブのCEセクション）。症例ごとの主・サブは記録しない——教育者が付いているかどうかが実質的にその役割を果たす。</div>';
  S += '<div class="spec-p">対象スタッフは<code>D.stfHidden</code>でない<code>D.stf</code>のみ（CE/HD公平性と同じ）。ヘルプ（<code>base:\'help\'</code>）は実施者・教育者として記録は残るが実績ページ・スキルマップには並ばない。</div>';

  S += '<div class="spec-h2">' + ico('building-factory', 14) + ' メーカー担当者連絡先</div>';
  S += '<div class="spec-p">連絡表とは独立したメーカー担当者の連絡先台帳。「📚 資料 → 🏭 メーカー」から開きます。データは <code>D.makers = { cats:[{id,name}], list:[{id,cat,maker,person,tel1,tel2,mail,note,upd,ts,by}] }</code>（トップレベル <code>D</code> の一部として <code>/data</code> に保存。専用のFirebaseパスは持たない）。<code>cat</code> はカテゴリの<code>id</code>参照で、空文字は「未分類」を表す。</div>';
  S += '<table class="spec-tbl"><tr><th>操作</th><th>内容</th></tr>';
  S += '<tr><td>検索・絞り込み</td><td>メーカー名・担当者名・電話番号1/2・備考を横断検索。カテゴリは色分けされたチップ（<code>mkCatColor</code>でid固定ハッシュ色）で絞り込み。表記ゆれ（全角/半角・ハイフン有無）を吸収した正規化一致</td></tr>';
  S += '<tr><td>コピー</td><td>電話番号・メールアドレスはタップでクリップボードにコピー（<code>tel:</code>リンクにはしない）</td></tr>';
  S += '<tr><td>追加・編集・削除</td><td>ロックID <code>maker</code> が未ロックなら誰でも可。モーダルで1件ずつ編集</td></tr>';
  S += '<tr><td>カテゴリ管理</td><td>追加・並べ替え・名前変更・削除。中身のあるカテゴリを削除しても所属レコードは削除されず「未分類」に移る</td></tr>';
  S += '<tr><td>Excel一括取り込み</td><td>管理者限定（<code>can(\'maker\')</code>ではなく<code>isAdmin</code>で判定）。全入れ替え／追記／更新の3モード。取込前に自動バックアップ（Firebaseスナップショット＋PCローカル）を取得</td></tr>';
  S += '</table>';

  // 4. 連絡表
  S += '<div class="spec-h1">4. 連絡表の構成</div>';
  S += '<div class="spec-h2">4-0. ヘルプ（他部署からの応援）</div>';
  S += '<div class="spec-p">勤務表の下部にある「サポート」行は<strong>2行1組</strong>：見出し行（col2が サポート／ヘルプ／応援）の日付セルに<strong>来てくれる人の名前</strong>、そのすぐ下の行の同じ日付セルに<strong>役割</strong>（ヘルプは基本HDへ入るのでHDのコード）が入る。スタッフ行が「職員番号行→氏名行」の2行組なのと同じ考え方。実データでは この組が2つ並ぶ（1日に最大2名）。<code>parseShiftSheet</code> がこれを読み、<code>D.shift[ym][名前][日] = {shift:役割, help:true}</code> として取り込む。役割は <code>plHdRole()</code> を通すので「休」等は役割にならない。複数名は「、・,／改行」で区切る（<strong>空白では割らない</strong>——「田中 太郎」を2人に割ってしまうため）。</div>';
  S += '<div class="spec-p">分院のスタッフではないので <code>D.stf</code>（スタッフマスタ）には登録しない。書かれた名前のまま、その日の台帳に <code>base:\'help\'</code> で載せる。役割があればHD側のその持ち場に、無ければCEの未割当に入る（配置盤では 🆘 ヘルプ のバッジ付き）。<code>getShiftForDay</code> ではCE/OC/HDのどの枠にも入れない——HDの役割コードを持つので、素通しすると通常のHD勤務者として二重に数えられる。配置盤の「＋ CEに追加／＋ HDに追加」からは名前を直接打って追加もできる。名簿未登録の警告（<code>validateShiftData</code>）はヘルプには出さない。</div>';
  S += '<div class="spec-h2">4-1. 人員配置管理（配置盤 / <code>dat.placement</code>）</div>';
  S += '<div class="spec-p">その日の「誰がどこにいるか」を1人1レコードで持つ唯一の台帳。CE・HDを1枚の盤に並べ、主観モードでは左右の並び順だけが入れ替わる。書き込みは必ず <code>plMove(ds,name,spec)</code> を通り、その中で担当枠・フリー枠・台帳のすべてから一旦外してから入れるため、1人が2か所に居る状態は作れない。担当枠（<code>dat.duties</code>）とフリー枠（<code>dat.extra_free</code>）だけは従来どおりそこが正本で、<code>plSpot()</code> がそれを読んで「いま担当枠にいる」と答える。</div>';
  S += '<div class="spec-p">名簿は勤務表から導出するが、一度でも書き込むと <code>placement.fixed=true</code> になりその日の名簿が確定する（以後は勤務表を自動で追わない。<code>plResync()</code> が差分を出して明示的に反映する）。旧フィールド <code>staffZone</code> / <code>staffAdj</code> / <code>hdDuty.overrides</code> は削除せず、<code>plDerive()</code> が読み出し時に吸収する。</div>';
  S += '<div class="spec-p">相手側への応援は2段階：<code>plOffer()</code> で提供（自分側の余剰に残ったまま相手側に候補として出る）→ <code>plAccept()</code> で相手が受け取って初めて所属が移る。</div>';
  S += '<div class="spec-h2">4-2. 担当割り当て（カスタム枠）</div>';
  S += '<div class="spec-p">管理者が担当枠マスタ（OPE担当/OPEサブ/カテ担当/カテサブ/病棟外回り/機器管理/フリー）から必要な枠を選んで構成。ページごとに個別設定またはテンプレート適用が可能。デフォルトは0枠。</div>';
  S += '<table class="spec-tbl"><tr><th>操作</th><th>内容</th></tr>';
  [['枠の追加','担当枠エディタの追加ボタン（枠名）をタップ。同じ枠を複数追加も可能'],
   ['枠の削除','枠タグの「×」ボタン。担当者データも同時にクリア'],
   ['テンプレ保存','💾 ボタンで現在の枠構成を保存。担当者未入力ページに自動適用（入力済みは保護）'],
   ['個別設定','ページごとに枠構成を変更可。「↩」でテンプレに戻す'],
  ].forEach(function(r){S+='<tr><td>'+r[0]+'</td><td>'+r[1]+'</td></tr>';});
  S += '</table>';
  S += '<div class="spec-p">各枠にPHS番号（<code>D.pages[ds].phsNums</code>）・備考欄（<code>D.pages[ds].dutyNotes</code>）あり。担当者・PHS番号・備考などは、カードの名前のボタンを押して開くポップアップでまとめて入れ、「決定」で保存（カードには入力済みの内容が表示される）。PHS番号はロック設定タブでOFF可。dutyNotes の内容は横断検索の対象。</div>';
  S += '<div class="spec-h2">4-3. OC（オンコール）担当</div>';
  S += '<div class="spec-p">担当者プルダウン＋備考欄。Excelインポート時にOCフラグがある人を自動セット。</div>';
  S += '<div class="spec-p">対応は2種別（<code>ocData.kind</code>）。<strong>🚑 OC出動対応</strong>（病院からのコールで出動）と <strong>🕔 残り当番</strong>（日勤帯で終わらない手術の残りを引き継ぐ）を横並びのチェックで排他選択する。対応時間（開始・退勤）と年休の欄は両種別で共用し、どちらにチェックを入れたかで計上先が変わる。残り当番をONにすると開始が空なら <code>OC_LEFTOVER_START</code>（16:45）を自動で入れる。読み取りは必ず <code>ocKind(od)</code> / <code>ocKindLabel(k)</code> を経由する（<code>kind</code> を持たない過去の記録はすべて出動対応として読むので移行処理は不要）。<code>done</code> と <code>kind</code> の書き換え口は <code>ocSetDone(ds, val, kind)</code> ひとつ。翌日の出勤ルール（<code>calcOcNextDayRule</code>）は種別を問わず両方に適用する。</div>';
  S += '<div class="spec-h2">4-4. 当日業務内容</div>';
  S += '<div class="spec-p">管理者がページごとに表示するカードを選択して構成。デフォルトは0枠。テンプレート保存・個別設定切り替えが可能。</div>';
  S += '<table class="spec-tbl"><tr><th>カード</th><th>詳細</th></tr>';
  S += '<tr><td>🔪 オペ</td><td>科→中カテゴリ→フルネーム術式の3階層選択（自由記述可）＋入室時間＋使用物品＋備考。症例ごとに 🚑 急患 / 🔭 スコープ の印（<code>item.emergency</code> / <code>item.scope</code>）。行を複数追加可</td></tr>';
  S += '<tr><td>🫀 カテ</td><td>治療順番号（1〜10）＋科→中カテゴリ→種別の3階層選択＋備考。行を複数追加可</td></tr>';
  S += '<tr><td>🚶 6MW</td><td>件数＋備考</td></tr>';
  S += '<tr><td>🌙 PSG</td><td>装着（号室等）＋付箋入力済チェック＋外し＋解析残件数</td></tr>';
  S += '<tr><td>➕ フリー</td><td>自由記述。複数追加可</td></tr>';
  S += '</table>';
  S += '<div class="spec-p">業務カードコントローラー（管理者のみ表示）：追加ボタンで1枠ずつ追加、タグの「×」で削除、💾でテンプレ保存、↩でテンプレに戻す、🗑で全削除。</div>';
  S += '<div class="spec-box">PSG付箋アラート：装着欄に入力があり10時を過ぎて付箋チェックがない場合、アラート表示＋入力欄が赤くなる。</div>';
  S += '<div class="spec-p">オペ・カテの各行（<code>ops.ope_items</code> / <code>ops.cath_items</code>）は、科・中カテゴリ・術式のそれぞれで自由入力に切替可能（内部値は <code>dept</code>/<code>cat</code>/<code>name</code> が <code>\'__free__\'</code> のとき、実体は <code>deptTxt</code>/<code>catTxt</code>/<code>nameTxt</code>）。行ごとの備考は <code>item.note</code>。カード1枚にまとめて1つだけの備考（<code>ops.ope_note</code> / <code>ops.cath_note</code>）は新規作成できなくなり、既存値がある場合のみ編集可能な旧項目として残る。表示・集計・CSV出力・横断検索は必ず <code>opsItemDept(it)</code> / <code>opsItemCat(it)</code> / <code>opsItemName(it)</code> を経由し、内部の <code>\'__free__\'</code> という値が画面に出ないようにしている。</div>';
  S += '<div class="spec-h2">4-5. 業務チェックリスト</div>';
  S += '<div class="spec-p">共通業務（毎日）＋曜日別業務を自動表示。行全体またはチェックボックスをクリックでON/OFF。各業務の右端「···」でサイドピークを開きマニュアルを参照・編集（画像・動画の添付可）。</div>';
  S += '<div class="spec-p">曜日別業務（<code>D.wd[曜日]</code>）の各項目はテキストのみの旧形式、または <code>{t, wk, once, subs, sid, notif}</code> 等を持つオブジェクト形式（更新は必ず <code>itemRebuild(oldIt, patch)</code> 経由。patchに無いキーは保持される）。<code>wk</code> は週指定配列（0=最終週、1〜5=第N週、未指定なら毎週）。<code>once:true</code> は週指定がある項目にのみ許可され、「同じ月内でその項目が該当する対象日のうち、いずれか1日で実施していれば他の対象日もチェック済み扱いにする」フラグ。判定は <code>wdOnceDoneOn(ds, ent)</code> が同月の <strong>ds より前</strong> の対象日だけを昇順に走査して行う（未来方向は見ない＝後の操作で過去の記録が書き換わって見える事故を避ける設計）。<code>subs</code> は設置部署名の配列、<code>sid</code> は初回登録時に採番される安定ID（部署リストを空にしても保持され、業務名や部署名を変えても実績との紐付けが切れない）。部署ごとの消し込み実績は <code>D.pages[ds].subChecks[sid][部署名] = {by, ts}</code> に保存され、<code>wdSubProgress(ds, sid)</code> が同じ暦月のページだけを走査して集計する（月が変われば自動的に0件へ戻る＝月次リセット）。チェックリストの done/total 集計は <code>clStatus(ds)</code> が唯一の入口で、進捗％（<code>getPct</code>）・ダッシュボード・消し込みバー（<code>closeItems</code>）はすべてこれを呼ぶ。</div>';
  S += '<div class="spec-h2">4-6. 業務連絡・申し送り</div>';
  S += '<div class="spec-p">投稿リスト形式。名前・日時を自動記録。画像・動画を添付可（画像は自動圧縮800px/JPEG55%）。動画は50MBまで。Ctrl+Enterで送信。自分の投稿は自分で削除可、管理者は全員分削除可。</div>';
  S += '<div class="spec-p"><strong>患者情報検知機能</strong>：送信ボタン押下時に本文を自動スキャン。フルネーム・8桁患者ID・カルテ番号・生年月日を検知すると送信ブロック（直し方を提示）。「〇〇様」、「〇〇さん」＋診療の言葉、「患者」の直後の姓、号室は確認後に送信可。引っかかった部分に色を付けて示す。ナレッジがAIへ送る前の確認は、別のより厳しい判定（detectPHIStrict）を使う。</div>';
  S += '<div class="spec-box">' + ico('alert-triangle', 14) + ' 入力欄上部の注意書き「患者氏名・病室番号・診断名・カルテ番号は入力しないでください」は常時表示。</div>';
  S += '<div class="spec-p"><strong>返信</strong>：各投稿は <code>m.replies</code>（キー付きオブジェクト <code>{rid: {uid,name,isAdmin,text,media,ts}}</code>）に返信を持つ。memos が配列のため返信まで配列にすると同時投稿でインデックスが競合する＝掲示板の <code>replies</code> と同じ形にしている。親投稿の特定は配列インデックスではなく <code>memoKeyOf</code>（ts+uid）。読み出しは <code>memoReplies</code> / <code>memoReplyMediaArr</code> 経由。返信の添付は画像のみ（<code>memo/{ds}/reply_{ts}_{idx}_{file}</code>）。返信内の @メンションは通知は飛ぶが消し込みバーには数えない（返信には個別の「済」が無いため）。</div>';
  S += '<div class="spec-h2">4-7. 横断検索</div>';
  S += '<div class="spec-p">画面上部の🔍ボタン（Ctrl/Cmd+K）でナレッジを開き、その結果の下に「連絡表の記録」として全日付を対象に出す（<code>_doSearch</code>。空白で区切った言葉が同じ日に全部出てくる日だけ）。対象：スタッフ名・申し送り本文・担当・オペ/カテの科・中カテゴリ・術式／種別・症例ごとの備考（<code>item.note</code>）・担当カードの備考（<code>dutyNotes</code>）。オペ/カテの表示は必ず <code>opsItemDept</code> / <code>opsItemCat</code> / <code>opsItemName</code> を経由するため、自由入力・マスタ選択のどちらも同じ条件でヒットする。</div>';
  S += '<div class="spec-h2">4-8. 消し込みバー</div>';
  S += '<div class="spec-p">日ページを開いている間、画面下端に固定表示。数え元は <code>closeItems(ds)</code> 1つに統一され、次の6種類だけを未了として数える：①自分あてメンションを含む未完了の申し送り　②チェックリスト未了　③オペ終了未チェック　④カテ終了未チェック　⑤タブレット未返却　⑥オンコール担当未設定。「今日は対象外」で個別に数から外した状態は <code>D.pages[ds].closeSkip[key]</code>（その日限り、<code>saveDPage</code> で保存）に保持される。</div>';
  S += '<div class="spec-box">' + ico('search', 14) + ' 今回のリリースでトップレベルの <code>D</code> プロパティは1つも増えていません（<code>closeSkip</code>・<code>item.note</code>・<code>deptTxt</code>/<code>catTxt</code>/<code>nameTxt</code> はすべて既存の <code>pages</code>/<code>ops</code> 配下に追加したフィールド）。そのためバックアップのキー配列（3箇所の <code>forEach</code>）を変更する必要はない。</div>';

  // 5. Excelインポート
  S += '<div class="spec-h1">5. Excelから勤務表インポート</div>';
  S += '<div class="spec-h2">対応ファイル形式</div>';
  S += '<div class="spec-p">.xlsx / .xlsm。最後に保存されたアクティブシートを自動選択（「勤務」含むシート名を優先）。</div>';
  S += '<div class="spec-h2">読み取り仕様</div>';
  S += '<table class="spec-tbl"><tr><th>行</th><th>内容</th></tr>';
  S += '<tr><td>日付行</td><td>Excelシリアル値が20件以上並ぶ行を自動検索（同一月のみ）</td></tr>';
  S += '<tr><td>イベント行</td><td>日付行の2行下（偶数列にテキストがある行）</td></tr>';
  S += '<tr><td>スタッフ行</td><td>列2に氏名（2〜20文字の文字列）がある行。直前行が職員番号行</td></tr>';
  S += '</table>';
  S += '<div class="spec-h2">抽出条件</div>';
  S += '<table class="spec-tbl"><tr><th>対象</th><th>条件</th></tr>';
  S += '<tr><td>CE勤務</td><td>氏名行のシフト列が「CE」に完全一致（CE宿直等は除外）</td></tr>';
  S += '<tr><td>OC担当</td><td>職員番号行のシフト列が「OC」に完全一致（OC×は除外）</td></tr>';
  S += '<tr><td>ヘルプ</td><td>サポート行の日付セルの名前と、区分けライン（<code>D.shiftImpCfg</code>）より下の人。どちらも <code>{shift:役割, help:true}</code></td></tr>';
  S += '<tr><td>イベント</td><td>イベント行の日付対応列に文字列がある場合（数字のみは除外）</td></tr>';
  S += '</table>';
  S += '<div class="spec-box">保存時：OCがある人のocData.staffに自動セット（既入力分は上書きしない）。</div>';

  // 6. データ管理
  S += '<div class="spec-h1">6. データ管理・容量</div>';
  S += '<div class="spec-h2">データ構造（Firebase /data/）</div>';
  S += '<table class="spec-tbl"><tr><th>キー</th><th>内容</th></tr>';
  [['pages','連絡表データ {YYYY-MM-DD: {duties,phsNums,dutyNotes,dutyRoles,dutyChecks,customDuties,ops_cards,checks,memos,ops,ocData,surplus,closeSkip,subChecks}}'],
   ['stf','スタッフ名配列'],['phs','PHS番号配列'],['dly','共通業務配列'],
   ['wd','曜日別業務 {月:[{t,wk,once,subs,sid,notif}], 火:[], ...}（旧形式は文字列のみの配列要素）'],['ope','オペ術式配列'],['cath','カテ種別配列'],
   ['dutyCfgMaster','担当枠マスタ定義配列'],['dutyCfg','担当枠テンプレート配列'],
   ['opsCfg','業務カードテンプレート配列（デフォルト[]）'],
   ['shift','勤務表データ {YYYY-MM: {名前: {日: {shift,oc}}}}'],
   ['evts','イベントデータ {YYYY-MM: {日: [イベント名]}}'],
   ['manual','業務マニュアル {業務名: {text, media:[]}}'],['lk','ロック設定オブジェクト'],
   ['schedPresets','スケジュールのプリセットブロック [{label,color,dur,custom?}]'],
   ['makers','メーカー担当者連絡先 {cats:[{id,name}], list:[{id,cat,maker,person,tel1,tel2,mail,note,upd,ts,by}]}'],
  ].forEach(function(r){S+='<tr><td><code>'+r[0]+'</code></td><td>'+r[1]+'</td></tr>';});
  S += '</table>';
  S += '<div class="spec-box">連絡表本体は <code>/data</code>。掲示板は <code>/board</code>、時間別スナップショットは <code>/backups</code>・<code>/backup_meta</code>・<code>/recent_backup</code>、ユーザー情報は <code>/users</code>・<code>/userPerms</code>、管理者は <code>/admins</code>、操作ログは <code>/logs</code> と、用途ごとに別パスに保存されます。</div>';
  S += '<div class="spec-h2">バックアップ（3層構成）</div>';
  S += '<table class="spec-tbl"><tr><th>種別</th><th>保存先</th><th>保持</th><th>用途</th></tr>';
  S += '<tr><td>☁️ Firebaseスナップショット（1時間ごと自動）</td><td>Firebase <code>/backups/YYYY-MM-DD_HH</code>（時間別）</td><td>直近48時間は1時間ごと＋30日分は1日1個</td><td>日常の主な安全網。どの端末からでも復元可</td></tr>';
  S += '<tr><td>⚡ 直近バックアップ（管理者の保存時）</td><td>Firebase <code>/recent_backup</code>（最新1件）</td><td>常に最新1件</td><td>管理者が保存した時点の復元用データ</td></tr>';
  S += '<tr><td>🔄 PCローカル自動</td><td>localStorage <code>ce2_autobk</code></td><td>直近5件</td><td>Firebase障害時の保険。その端末（PC）でのみ復元可</td></tr>';
  S += '<tr><td>💾 手動JSON</td><td>PC等のファイル</td><td>無制限（手動管理）</td><td>長期アーカイブの正本。月1回のダウンロードを推奨</td></tr>';
  S += '</table>';
  S += '<div class="spec-box">' + ico('pin', 14) + ' 1年分など長期保管が必要な場合は「💾 手動JSON」を定期的にダウンロードして保管してください。クラウド・PCローカルは容量上限のため短期保持のみです。バックアップ機能は「🔑 管理資料 → 🔑 管理者設定」タブから利用します。</div>';
  S += '<div class="spec-h2">ログ（Firebase /logs/）</div>';
  S += '<div class="spec-p">担当割り当て・チェック操作・申し送り・勤務表インポート・連絡表生成/削除を記録。uid・表示名・操作種別・詳細・タイムスタンプを保存。</div>';
  S += '<div class="spec-h2">自動削除</div>';
  S += '<div class="spec-p">管理者がマスタの「ロック・自動削除」で設定。保存期間（6ヶ月/1年/2年）・実行タイミング（週1/月1/毎回）を選択。デフォルトはOFF。</div>';
  S += '<div class="spec-warn">' + ico('alert-triangle', 14) + ' 容量目安：テキストのみなら1GBで数年分。画像1枚は圧縮後約200KB。動画は最大50MB/本。定期的にFirebase Consoleで使用量を確認してください。</div>';

  // 7. ロック設定
  S += '<div class="spec-h1">7. ロック設定一覧</div>';
  S += '<table class="spec-tbl"><tr><th>項目ID</th><th>説明</th><th>OFFで</th></tr>';
  [['duty','担当割り当て','一般ユーザーが担当を変更できなくなる'],
   ['phs','PHS番号の変更','一般ユーザーがPHSを変更できなくなる'],
   ['ops','業務内容（オペ/カテ等）','一般ユーザーが業務内容を編集できなくなる'],
   ['dm','共通業務マスタ','一般ユーザーが共通業務を編集できなくなる'],
   ['wm','曜日別業務マスタ','一般ユーザーが曜日別業務を編集できなくなる'],
   ['cl','チェックリスト操作','一般ユーザーがチェックできなくなる'],
   ['memo','業務連絡・申し送り','一般ユーザーが申し送りを投稿できなくなる'],
   ['pg','連絡表の生成・削除','一般ユーザーが連絡表を生成・削除できなくなる'],
   ['show_phs','PHS番号欄の表示','担当カードからPHS番号欄が非表示になる（全員）'],
   ['maker','メーカー連絡先の編集','一般ユーザーがメーカー担当者連絡先の追加・編集・削除ができなくなる（既定は未ロック＝全員可。閲覧は常に全員可。Excel一括取り込みはこのロックと無関係に管理者限定）'],
  ].forEach(function(r){S+='<tr><td><code>'+r[0]+'</code></td><td>'+r[1]+'</td><td>'+r[2]+'</td></tr>';});
  S += '</table>';

  // 8. Firebase設定
  S += '<div class="spec-h1">8. Firebase設定（本番化手順）</div>';
  S += '<div class="spec-p">index.html 内の FB_CFG の7項目を書き換えるだけで本番同期が有効になります。</div>';
  S += '<div class="spec-box" style="font-family:monospace;white-space:pre">var FB_CFG = {\n  apiKey:            "実際の値",\n  authDomain:        "...",\n  databaseURL:       "...",\n  projectId:         "...",\n  storageBucket:     "...",\n  messagingSenderId: "...",\n  appId:             "..."\n};</div>';
  S += '<div class="spec-h2">Firebase セキュリティルール（Realtime Database）</div>';
  S += '<div class="spec-p">掲示板・バックアップ・ユーザー管理を含む最新の推奨ルールです。Firebase Console → Realtime Database → ルール に貼り付けて「公開」してください。</div>';
  S += '<div class="spec-box" style="font-family:monospace;white-space:pre;font-size:10px;overflow-x:auto">' + escH(LATEST_DB_RULES) + '</div>';
  S += '<div class="spec-h2">Firebase Storage セキュリティルール</div>';
  S += '<div class="spec-box" style="font-family:monospace;white-space:pre">' + escH(LATEST_STORAGE_RULES) + '</div>';

  // 9. バージョンアップ手順
  S += '<div class="spec-h1">9. バージョンアップ手順</div>';
  S += '<ol style="font-size:12px;line-height:2;padding-left:18px">';
  S += '<li>修正済みindex.htmlを受け取る</li>';
  S += '<li>GitHubのリポジトリを開く</li>';
  S += '<li>index.htmlを選択 → 鉛筆アイコン（Edit）→「Upload files」で上書き</li>';
  S += '<li>「Commit changes」をクリック → 数分でGitHub Pagesに反映</li>';
  S += '</ol>';
  S += '<div class="spec-box">Firebaseのデータは index.html の更新では消えません。データ構造を大きく変える変更は事前に確認してください。</div>';

  // 10. プレビューモード
  S += '<div class="spec-h1">10. プレビューモード</div>';
  S += '<div class="spec-p">Firebase未接続でもURLにパラメータを付けるとローカル保存モードで動作確認できます。</div>';
  S += '<table class="spec-tbl"><tr><th>URL</th><th>モード</th></tr>';
  S += '<tr><td><code>?preview=1</code></td><td>👑 管理者プレビュー：全タブ表示・担当枠エディタ・業務カードコントローラーが使用可</td></tr>';
  S += '<tr><td><code>?preview=2</code></td><td>👤 一般ユーザープレビュー：管理者専用タブ・エディタ類が非表示の状態を確認可</td></tr>';
  S += '</table>';
  S += '<div class="spec-box">例：index.html をブラウザで開いた後、URLの末尾に ?preview=1 または ?preview=2 を追加</div>';

  el.innerHTML = S;
}

/* ===== 操作マニュアル ===== */
function renderManual() {
  var el = document.getElementById('manual-body');
  if (!el || el.innerHTML) return;

  var SS = '<style>'
    +'.mn-wrap{font-size:13px;line-height:1.9;color:var(--txt)}'
    +'.mn-h1{font-size:17px;font-weight:900;color:var(--ac);border-bottom:3px solid var(--ac);padding-bottom:6px;margin:20px 0 12px}'
    +'.mn-h2{font-size:14px;font-weight:800;margin:16px 0 6px;padding:4px 0 4px 10px;border-left:4px solid var(--ac);color:var(--txt)}'
    +'.mn-h3{font-size:13px;font-weight:700;margin:10px 0 4px;color:var(--txt2)}'
    +'.mn-p{margin:0 0 8px}'
    +'.mn-step{display:flex;gap:10px;margin:8px 0;align-items:flex-start}'
    +'.mn-num{background:var(--ac);color:var(--on-ac);border-radius:50%;width:22px;height:22px;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:700;flex-shrink:0;margin-top:1px}'
    +'.mn-ok{background:var(--gr-bg,#f0fdf4);border:1px solid #22c55e;border-radius:6px;padding:8px 12px;margin:8px 0}'
    +'.mn-warn{background:var(--or-bg);border:1px solid var(--or);border-radius:6px;padding:8px 12px;margin:8px 0}'
    +'.mn-alert{background:var(--rd-bg);border:1px solid var(--rd);border-radius:6px;padding:8px 12px;margin:8px 0}'
    +'.mn-tip{background:var(--ac-bg);border:1px solid var(--ac);border-radius:6px;padding:8px 12px;margin:8px 0}'
    +'.mn-screen{background:var(--code-bg);color:var(--code-fg);border-radius:8px;padding:12px 16px;font-family:monospace;font-size:11px;line-height:1.7;margin:8px 0;white-space:pre}'
    +'.mn-tbl{width:100%;border-collapse:collapse;font-size:12px;margin:8px 0}'
    +'.mn-tbl th{background:var(--ac);color:var(--on-ac);padding:6px 10px;text-align:left}'
    +'.mn-tbl td{padding:6px 10px;border:1px solid var(--bdr)}'
    +'.mn-tbl tr:nth-child(even) td{background:var(--sur2)}'
    +'</style>';

  function step(n,title,detail){
    return '<div class="mn-step"><div class="mn-num">'+n+'</div><div><strong>'+title+'</strong>'+(detail?'<br>'+detail:'')+'</div></div>';
  }
  function h1(t){ return '<div class="mn-h1">'+t+'</div>'; }
  function h2(t){ return '<div class="mn-h2">'+t+'</div>'; }
  function h3(t){ return '<div class="mn-h3">◆ '+t+'</div>'; }
  function ok(t){  return '<div class="mn-ok">' + ico('circle-check', 14) + '  '+t+'</div>'; }
  function warn(t){return '<div class="mn-warn">' + ico('alert-triangle', 14) + '  '+t+'</div>'; }
  function alrt(t){return '<div class="mn-alert">🚨  '+t+'</div>'; }
  function tip(t){ return '<div class="mn-tip">' + ico('bulb', 14) + '  '+t+'</div>'; }

  var S = SS + '<div class="mn-wrap">';
  S += '<div class="mn-p" style="background:var(--sur2);border-radius:6px;padding:10px 14px;margin-bottom:4px">このマニュアルはCE部門のスタッフ全員向けです。PCが苦手な方でも安心して使えるよう、手順を一つずつ説明しています。</div>';

  // ===== 第1章 =====
  S += h1('第1章　ログイン・ログアウト');
  S += h2('ログイン手順');
  S += step(1,'ブラウザでURLを開く','管理者から共有されたURLをブラウザに入力するか、ブックマークからアクセスします。');
  S += step(2,'メールアドレスとパスワードを入力','管理者から教えてもらったものを使います。');
  S += step(3,'「ログイン」ボタンをクリック','Enterキーでもログインできます。');
  S += step(4,'右上に自分の名前が出ればOK','👑 金色バッジ＝管理者　　👤 青色バッジ＝一般スタッフ');
  S += ok('ログイン完了！');
  S += h2('ログインできないときは');
  S += '<table class="mn-tbl"><tr><th>エラーメッセージ</th><th>対処法</th></tr>'
    + '<tr><td>メールアドレスまたはパスワードが違います</td><td>入力を確認（大文字・小文字も区別されます）</td></tr>'
    + '<tr><td>ログイン試行が多すぎます</td><td>5〜10分待ってから再試行</td></tr>'
    + '<tr><td>何度試してもダメ</td><td>管理者にパスワードリセットを依頼してください</td></tr>'
    + '</table>';
  S += h2('ログアウト');
  S += '<div class="mn-p">右上の「ログアウト」ボタン → 確認ダイアログで「OK」をクリック。</div>';
  S += warn('共有PCを使った後は必ずログアウトしてください。');
  S += h2('表示名の設定（初回ログイン後に必ずやること）');
  S += '<div class="mn-p">申し送りに自分の名前が表示されるよう、最初に一度だけ設定します。</div>';
  S += step(1,'右上のバッジ（👤 ○○○）をクリック','ダイアログが開きます。');
  S += step(2,'自分の氏名を入力','例：狩野 英孝');
  S += step(3,'「保存」をクリック','次の申し送りから名前が表示されます。');

  // ===== 第2章 =====
  S += h1('第2章　画面の見方');
  S += '<div class="mn-p">アプリの画面は大きく3つのエリアに分かれています。</div>';
  S += '<table class="mn-tbl"><tr><th>エリア</th><th>場所</th><th>役割</th></tr>'
    + '<tr><td>ヘッダー</td><td>画面上部の帯</td><td>連絡表の作成ボタン・アカウント名・ログアウト</td></tr>'
    + '<tr><td>サイドバー</td><td>左側</td><td>カレンダー・各種タブ。☰ボタンで開閉</td></tr>'
    + '<tr><td>連絡表エリア</td><td>右側（メイン）</td><td>選択した日の連絡表</td></tr>'
    + '</table>';
  S += h2('カレンダーのドット（色の意味）');
  S += '<table class="mn-tbl"><tr><th>マーク</th><th>意味</th></tr>'
    + '<tr><td>🔴 赤いドット</td><td>連絡表あり・チェックリスト未完了</td></tr>'
    + '<tr><td>🔵 青いドット</td><td>チェックリスト全て完了</td></tr>'
    + '<tr><td>（マークなし）</td><td>連絡表がまだ作成されていない</td></tr>'
    + '</table>';
  S += h2('スマートフォンでの使い方');
  S += '<div class="mn-p">スマートフォンでも同じように使えます。</div>'
    + '<div class="mn-p">・左上の「☰」をタップするとサイドバーが開きます。もう一度タップすると閉じます。<br>'
    + '・担当の割り当ては「タップ」で操作できます。</div>';

  // ===== 第3章 =====
  S += h1('第3章　連絡表を開く・作成する');
  S += h2('既存の連絡表を開く');
  S += '<div class="mn-p">カレンダーの日付をクリック（タップ）するだけです。🔴や🔵のドットがついている日に連絡表があります。</div>';
  S += h2('連絡表を新しく作る（管理者のみ）');
  S += h3('1日だけ作る');
  S += step(1,'カレンダーで連絡表の無い日をクリック（タップ）','1日追加の画面がその日付入りで開きます。');
  S += step(2,'日付を選んで「追加」をクリック','');
  S += h3('1ヶ月分まとめて作る（月初の作業）');
  S += step(1,'担当表を開き、上の「📅 1ヶ月生成」をクリック','');
  S += step(2,'対象の年月を選ぶ','');
  S += step(3,'「生成する」をクリック','その月分の連絡表が一括作成されます。');
  S += tip('毎月の初めに「1ヶ月生成」→「勤務表インポート（第8章）」の順で作業するとスムーズです。');

  // ===== 第4章 =====
  S += h1('第4章　担当を割り当てる');
  S += h2('担当スロット（6枠）の説明');
  S += '<table class="mn-tbl"><tr><th>枠</th><th>アイコン</th><th>特記事項</th></tr>'
    + '<tr><td>OPE担当</td><td>🔪</td><td></td></tr>'
    + '<tr><td>OPEサブ</td><td>🩺</td><td></td></tr>'
    + '<tr><td>カテ担当</td><td>🫀</td><td></td></tr>'
    + '<tr><td>病棟外回り</td><td>🏥</td><td>HDプライミング・PSG取り外しのチェックボックスあり</td></tr>'
    + '<tr><td>機器管理</td><td>⚙️</td><td>同上</td></tr>'
    + '<tr><td>フリー</td><td>💉</td><td>役割（フリー／PSG解析／自由記述）を選択可。チェックボックスあり</td></tr>'
    + '</table>';
  S += h2('割り当て方法 ①　ドラッグ＆ドロップ（PC・スマホ両対応）');
  S += step(1,'配置盤の「📋 未割当」の名前を確認する','Excelインポート済みならCE勤務者の名前が並びます。勤務交代がある場合は「＋ CEに追加」で当日だけ追加し、名前横の「×」で当日だけ外せます。');
  S += step(2,'名前カードをドラッグ（スマホは長押しスワイプ）する','PCはマウスで、スマホは指で押したまま動かします。');
  S += step(3,'担当枠の上で離す','名前がセットされ、一覧から自動的に消えます。');
  S += h2('割り当て方法 ②　タップ');
  S += step(1,'名前カードをタップする','空いている担当枠に自動的に入ります。');
  S += step(2,'直接プルダウンから選ぶ','各担当枠のプルダウン（▼）から名前を選ぶこともできます。');
  S += h2('各担当枠の入力項目');
  S += '<div class="mn-p">・<strong>PHS番号</strong>：プルダウンから選択します。<br>・<strong>備考欄</strong>：自由にテキスト入力できます。</div>';
  S += h2('OC（オンコール）担当');
  S += '<div class="mn-p">Excelインポート時にOCフラグがある人が自動セットされます。変更はプルダウンから選択してください。</div>';
  S += '<div class="mn-p">対応した日は、内容に合わせて<strong>どちらか一方</strong>にチェックを入れます。<br>'
    + '・<strong>🚑 OC出動対応</strong>：病院からコールがあって出動した場合<br>'
    + '・<strong>🕔 残り当番</strong>：日勤帯で終わらない手術の残りを引き継いだ場合。日勤から引き継ぐので、チェックを入れると<strong>開始時刻に 16:45 が自動で入ります</strong>（あとから手で直せます）<br>'
    + '対応時間（開始・退勤）と年休の欄は共通です。集計ではチェックした種別ごとに分かれて計上されます。退勤が遅い場合の翌日の出勤ルール（遅出・翌日休み）は、どちらの種別でも同じように出ます。</div>';
  S += h2('チェックボックス');
  S += '<div class="mn-p">各枠の上部にチェックボックスがあります（HDプライミング・PSG取り外しなど、管理者が設定）。作業が完了したらチェックを入れてください。</div>';

  // ===== 第5章 =====
  S += h1('第5章　業務内容を入力する');
  S += '<div class="mn-p">連絡表の「当日業務内容」エリアに、追加した業務カードが表示されます。オペ・カテは科→中カテゴリ→術式/種別の順に選択できます。</div>';
  S += tip('管理者は「🔪 オペ」「🫀 カテ」「🚶 6MW」「🌙 PSG」「➕ フリー」ボタンでカードを追加・削除できます。💾でテンプレートとして保存すると次回以降も同じ構成が使えます。');
  S += h2('🔪 オペ（手術）');
  S += step(1,'術式を選ぶ','プルダウンから選択。一覧にない場合は「自由記述...」を選んでテキスト入力。');
  S += step(2,'入室時間を選ぶ','「○時：△分」の2つのプルダウンで選択（ブリーフィング欄と同じ方式）。○は8〜16時＋AM／PM、△は0〜55分（5分刻み）＋OC。「自由入力」ボタンでテキスト入力にも切替可。');
  S += step(3,'術式を追加する','「＋ 術式を追加」ボタンで行を増やせます。');
  S += step(4,'急患・スコープを記録する','各症例の「🏷」の行にある「🚑 急患」「🔭 スコープ」を押すと、その症例に印が付きます（もう一度押すと外れます）。📈 集計タブのCE集計に件数が出て、明細では「🚑 急患のみ」「🔭 スコープのみ」で絞り込めます。');
  S += h2('🫀 カテ（カテーテル）');
  S += step(1,'治療順番号を選ぶ','左端のプルダウンで1〜10から選択。');
  S += step(2,'種別を選ぶ','CAG・PCI・EVTなどから選択。「自由記述...」でテキスト入力も可。');
  S += step(3,'件数が多い場合','「＋ 種別を追加」ボタンで行を増やします。');
  S += h2('🚶 6MW（6分間歩行テスト）');
  S += '<div class="mn-p">件数を数字で入力し、備考があれば記入します。</div>';
  S += h2('🌙 PSG（睡眠検査）');
  S += '<table class="mn-tbl"><tr><th>入力欄</th><th>内容</th></tr>'
    + '<tr><td>装着</td><td>装着した号室などを入力（例：西301）</td></tr>'
    + '<tr><td>付箋入力済</td><td>付箋を貼ったらチェックを入れる</td></tr>'
    + '<tr><td>外し</td><td>外した号室などを入力</td></tr>'
    + '<tr><td>解析残</td><td>解析が残っている件数</td></tr>'
    + '</table>';
  S += alrt('【PSG付箋アラート】装着欄に入力があり10時を過ぎても「付箋入力済」チェックが入っていないと、アラートと赤い枠が表示されます。付箋を貼ったら必ずチェックを！');

  // ===== 第6章 =====
  S += h1('第6章　業務チェックリスト');
  S += '<div class="mn-p">連絡表の下部「業務チェックリスト」に、その日やるべき業務が一覧で表示されます。完了したらチェックを入れてください。</div>';
  S += h2('チェックの入れ方');
  S += '<div class="mn-p">チェックボックスをクリックするか、<strong>行全体のどこかをクリック（タップ）</strong>するとチェックが入ります。もう一度クリックで解除。</div>';
  S += ok('全項目チェック完了 → カレンダーに🔵青ドットが表示されます。');
  S += h2('業務マニュアルを見る（「···」ボタン）');
  S += step(1,'業務行の右端「···」をクリック','マニュアルが登録済みなら青く光っています。');
  S += step(2,'右からパネルが開く','業務手順・画像・動画が表示されます。');
  S += step(3,'閉じる','右上「✕」またはパネル外をクリック（Escキーでも閉じます）。');
  S += tip('管理者は「✏️ 編集」ボタンでマニュアルを書き込めます。画像・動画の添付も可能です。');

  // ===== 第7章 =====
  S += h1('第7章　申し送りを書く');
  S += '<div class="mn-p">連絡表の一番下「業務連絡・申し送り」欄で申し送りを投稿・確認できます。投稿者名と日時が自動的に記録されます。</div>';
  S += alrt('【重要】入力欄上部の注意書きにある通り、患者氏名・病室番号・診断名・カルテ番号は入力しないでください。このデータはクラウドに保存されます。');
  S += h2('患者情報の検知と警告');
  S += '<table class="mn-tbl"><tr><th>検知内容</th><th>動作</th><th>対処方法</th></tr>'
    + '<tr><td>フルネーム・8桁の患者ID・カルテ番号・生年月日</td><td>🚨 送信できない</td><td>姓＋イニシャル（例：田中K）/ ID下4桁（例：ID:5678）に直す。カルテ番号・生年月日は消す</td></tr>'
    + '<tr><td>「〇〇様」・「〇〇さん」＋診療の言葉（穿刺・血圧など）・号室</td><td>⚠️ 確認すれば送れる</td><td>職員・メーカーの人のことなら「確認して送信」。患者さんのことなら名前や号室を消す</td></tr>'
    + '</table>';
  S += h2('投稿する');
  S += step(1,'入力欄をクリックして文字を入力','「申し送りを入力...」と書かれている欄。');
  S += step(2,'「送信」ボタンをクリック','Ctrl+Enter（Mac：⌘+Enter）でも送信できます。');
  S += h2('画像・動画を添付する');
  S += step(1,'「📎 画像/動画」ボタンをクリック','入力欄の下にあります。');
  S += step(2,'ファイルを選択する','複数同時選択可。動画は50MBまで。画像は自動圧縮されます。');
  S += step(3,'プレビュー確認後「送信」','サムネイルが表示されるので確認して送信します。');
  S += h2('返信する');
  S += '<div class="mn-p">各投稿の下の「💬 返信」ボタンで、その申し送りに対する返信を書けます。返信は投稿の中に一段下げて表示されます。<br>返信にも画像を添付できます（画像のみ・動画は不可）。返信の削除は本人と管理者ができます。</div>';
  S += h2('投稿を削除する');
  S += '<div class="mn-p">投稿の右上「✕」ボタンをクリック。<br>自分の投稿は自分で削除できます。他の人の投稿は管理者のみ削除できます。<br>親の投稿を消すと、その返信と返信に付いた画像もまとめて消えます。</div>';

  // ===== 第8章 =====
  S += h1('第8章　勤務表を読み込む（Excelインポート）');
  S += '<div class="mn-p">毎月のExcel勤務表を読み込むと、CE勤務者・OC担当・イベントが自動で連絡表に反映されます。この操作は管理者が行います。</div>';
  S += step(1,'「マスタ」を開き「職員・勤務表」の組を開く','左のメニューのマスタ（管理者のみ表示）。');
  S += step(2,'「勤務表を入力する」ボタンをクリック','スタッフ一覧の下にあります。');
  S += step(3,'Excelファイルを選択','ドラッグ＆ドロップまたは「ファイルを選択」。.xlsx / .xlsm に対応。');
  S += step(4,'読み込み結果を確認','CE勤務者・OC・イベントの件数と最初の7日分のプレビューが表示されます。');
  S += step(5,'ヘルプの人が職員の下に並んでいる表のとき','「勤務表を取り込む」の上の「職員の一番下の人」を先に選んでおくと、その人より下を毎月自動でヘルプにします。確認画面の一覧で「ここから下」を押して決めることもでき、保存すると設定も変わります。設定した人が表にいないときは、保存の前に選び直しの案内が出ます。サポート行に書かれた人は、設定が無くても今までどおりヘルプになります。');
  S += step(6,'「この内容で保存する」をクリック','各日の連絡表にCE勤務者が表示されます。');
  S += warn('対象月のシートを開いた状態でExcelを保存してからアップロードしてください。別の月のシートが開いたままだと正しく読み込まれません。');

  // ===== 第9章 =====
  S += h1('第9章　担当表を見る・印刷する');
  S += '<div class="mn-p">「📊 担当表」タブで月ごとの担当一覧（縦:日付・横:スタッフ）を確認できます。件数の集計は別の「📈 集計」タブにまとまっています。</div>';
  S += step(1,'「📊 担当表」タブをクリック','「‹」「›」ボタンで月を切り替えられます。');
  S += step(2,'サブタブを切り替える','📊 担当表／👤 マイ担当／⚖️ 公平性 を切り替えられます。HDモードでは CE担当表とCE公平性は出ず、代わりに HD公平性 が出ます。');
  S += step(3,'CSV出力・印刷','「📥 CSV」で表計算ソフト用に出力、「🖨️ 印刷」でA4横向き印刷（推奨）。');
  S += '<table class="mn-tbl"><tr><th>サブタブ</th><th>内容</th></tr>'
    + '<tr><td>📊 担当表</td><td>縦:日付・横:スタッフ の担当一覧（CEモードのみ）</td></tr>'
    + '<tr><td>👤 マイ担当</td><td>自分の担当枠・スケジュール・HD勤務のシフトをまとめて表示</td></tr>'
    + '<tr><td>⚖️ CE公平性</td><td>誰がどのCE担当枠を何回受け持ったかを一覧化。偏りが大きいと警告が出ます</td></tr>'
    + '<tr><td>⚖️ HD公平性</td><td>誰がどのHDの役割（M・A1・A2・B1・B・準夜など）を何回受け持ったかを一覧化。HDモードで表示されます</td></tr>'
    + '</table>';
  S += h1('第9章の2　集計を見る');
  S += '<div class="mn-p">「📈 集計」タブに3種類の集計がまとまっています。CEモード・HDモードのどちらでも3つとも見られます。</div>';
  S += '<table class="mn-tbl"><tr><th>サブタブ</th><th>内容</th></tr>'
    + '<tr><td>📈 CE集計</td><td>オペ・カテなどの件数を集計。「種類と術式の件数」で、ロボット支援下・腹腔鏡下などの種類を押すと、中の術式ごとの件数が出ます。「📅 日別／📋 明細」で切り替えられます</td></tr>'
    + '<tr><td>📞 OC集計</td><td>その月のオンコール担当回数をスタッフ別に集計</td></tr>'
    + '<tr><td>🩸 HD集計</td><td>血液浄化の実施件数（日中透析室・準夜・BW・病棟・特殊治療）を集計</td></tr>'
    + '</table>';

  // ===== 第10章　スケジュール =====
  S += h1('第10章　タイムライン');
  S += '<div class="mn-p">連絡表ページのヘッダーにある「🕒 タイムライン」ボタンで、その日の予定を時刻順に見たり、勤務者ごとの時間割（8:00〜21:00）を作ったりできます。上の切り替えで「流れ」と「担当別」を行き来します。</div>';
  S += step(1,'「流れ」を見る','オペ・カテの入室時間、PSG外し、オンコール、タブレット貸出、通知時刻を設定したチェックが自動で集まり、手で置いた予定と一緒に時刻順に並びます。「自分」「未完了」で絞り込めます。入室時間がAMOC/PMOCの症例は末尾の「時刻未定」の枠に入ります。');
  S += step(2,'「担当別」で予定ブロックを置く','上のプリセット（業務名）をタップ → 置きたい人の列をタップ。パソコンではドラッグ＆ドロップもできます。ブロックはドラッグで移動、下端をドラッグで長さ（時間）を変更できます。');
  S += step(3,'自動の予定を確認する','担当別の表にも症例・貸出などが枠線付きで重なります。担当者が決まっていないものは左端の「全体」列に出ます。これらはタイムラインからは動かせないので、元の症例行・タブレット画面で直してください。');
  S += tip('「担当から取り込み」を使うと、その日の担当割り当てから自動で予定ブロックを作れます（CEのみ）。');
  S += warn('担当割り当てがロックされている場合、一般スタッフは閲覧のみになります。');

  // ===== 第11章　掲示板 =====
  S += h1('第11章　掲示板');
  S += '<div class="mn-p">掲示板は、連絡表とは別の部門内お知らせ板です。日付に関係ない連絡（勉強会・物品・全体周知など）に使います。連絡表の日ページを開き、上部の「📢 掲示板」ボタンから開きます。</div>';
  S += step(1,'トップページの「掲示板」を押す','未読があるとボタンに赤い数字が出ます。開くと既読になります。');
  S += step(2,'投稿する','下の入力欄に書いて「投稿」をクリック。全員に表示されます。');
  S += step(3,'返信する','各投稿の「返信」から短いコメントを付けられます。');
  S += '<div class="mn-p">自分の投稿は自分で削除できます。他の人の投稿の削除や、重要な投稿のピン留め（上部固定）は管理者が行えます。</div>';
  S += warn('掲示板もクラウドに保存されます。患者氏名・病室番号・診断名・カルテ番号は書かないでください。');

  // ===== 第12章 =====
  S += h1('第12章　表示名を設定する');
  S += '<div class="mn-p">申し送りやログに正しい名前が表示されるよう、初回ログイン後に一度だけ設定してください。未設定だとメールアドレスの@より前が表示されます。</div>';
  S += step(1,'右上のアカウントバッジをクリック','「👤 ○○○○」と表示されている部分。');
  S += step(2,'氏名を入力する','例：狩野 英孝（20文字以内）');
  S += step(3,'「保存」をクリック','次の申し送り投稿から反映されます。');
  S += ok('一度設定すれば変更不要です。');

  // ===== 第13章 =====
  S += h1('第13章　よくある質問');
  S += '<table class="mn-tbl"><tr><th>質問</th><th>回答</th></tr>';
  [['ログインできない','入力内容（大文字/小文字）を確認。何度も失敗するとロックされるので管理者に連絡。'],
   ['「ローカル保存」と表示される','インターネット接続を確認。解決しない場合は管理者に連絡。'],
   ['申し送りに名前が出ない','第10章の手順で表示名を設定してください。'],
   ['担当の名前一覧が出ない','勤務表のインポートが未完了の可能性があります。管理者に確認。'],
   ['チェックが押せない','管理者がロックをかけている可能性があります。管理者に確認。'],
   ['申し送りが投稿できない','同上。ロックの可能性があります。'],
   ['PSGアラートが出た','「装着」入力後、「付箋入力済」チェックを入れてください。'],
   ['画像が添付できない','対応形式（jpg・png・mp4など）か確認。動画は50MB以下が必要です。'],
   ['月が変わったら何をすればいい','管理者が「1ヶ月生成」→「勤務表インポート」を実施します。'],
   ['スマホで使いにくい','☰でサイドバーを開閉。担当割り当てはタップで操作できます。'],
  ].forEach(function(r){S+='<tr><td>'+r[0]+'</td><td>'+r[1]+'</td></tr>';});
  S += '</table>';
  S += '<div class="mn-p" style="text-align:center;color:var(--txt3);margin-top:16px;padding-top:12px;border-top:1px solid var(--bdr)">不明な点は管理者にお気軽にご相談ください 🙂</div>';

  S += '</div>'; // mn-wrap
  el.innerHTML = S;
}

/* ===== 管理者設定マニュアル ===== */
function renderAdminManual() {
  var el = document.getElementById('adminm-body');
  if (!el || el.innerHTML) return;
  var SS = '<style>.a-h1{font-size:16px;font-weight:900;color:var(--gd);border-bottom:3px solid var(--gd);padding-bottom:5px;margin:18px 0 10px}.a-h2{font-size:13px;font-weight:800;margin:14px 0 5px;padding:3px 0 3px 9px;border-left:4px solid var(--gd);color:var(--txt)}.a-p{font-size:12px;color:var(--txt);line-height:1.9;margin:0 0 7px}.a-step{display:flex;align-items:flex-start;gap:8px;margin:6px 0;font-size:12px}.a-num{background:var(--gd);color:var(--on-ac);border-radius:50%;width:20px;height:20px;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;flex-shrink:0;margin-top:1px}.a-ok{background:var(--gr-bg);border:1px solid var(--gr);border-radius:6px;padding:7px 11px;margin:6px 0;font-size:12px}.a-warn{background:var(--warn-bg);border:1px solid var(--warn-bdr);border-radius:6px;padding:7px 11px;margin:6px 0;font-size:12px}.a-err{background:var(--rd-bg);border:1px solid var(--rd);border-radius:6px;padding:7px 11px;margin:6px 0;font-size:12px}.a-code{background:var(--code-bg);color:var(--code-fg);border-radius:6px;padding:10px 14px;font-size:11px;font-family:monospace;line-height:1.8;margin:6px 0;white-space:pre}.a-tbl{width:100%;border-collapse:collapse;font-size:11px;margin-bottom:10px}.a-tbl th{background:var(--gd);color:var(--on-ac);padding:5px 8px;text-align:left}.a-tbl td{padding:5px 8px;border:1px solid var(--bdr)}.a-tbl tr:nth-child(even) td{background:var(--sur2)}</style>';
  var S = SS;
  S += '<div class="a-p" style="background:var(--gd-bg);border:1px solid var(--gd-bdr);border-radius:6px;padding:8px 12px">このページは管理者（CE部門責任者）向けのFirebase設定・アカウント管理の手順書です。</div>';

  S += '<div class="a-h2">' + ico('clipboard-list', 14) + ' マスタの探し方</div><ol class="a-p"><li>マスタで大カテゴリを開き、項目名と登録数・設定状況を確認します。</li><li>「開く」でその項目だけを編集します。長い補足は「詳しい説明」から読めます。</li><li>「一覧へ戻る」で元の場所に戻ります。追加や保存は各項目のボタンで行います。</li></ol>';
  S += '<div class="a-p">特殊治療メールの送信先は、HDnote → マスタ → 通知・連絡 → 特殊治療メール・送信先です。通知を有効にし、相手を選んで「送信先設定を保存」を押します。EmailJSの接続設定も同じカテゴリから開けます。プレビューでは架空の相手で操作を確認でき、実メールは送りません。</div>';

  // 第1章: アカウントの種類
  S += '<div class="a-h1">1. アカウントの種類と権限</div>';
  S += '<table class="a-tbl"><tr><th>機能</th><th>👑 管理者</th><th>👤 一般ユーザー</th></tr>';
  [['連絡表の閲覧・担当割り当て','✅','✅'],['チェックリスト・申し送り','✅','✅（ロック時不可）'],
   ['申し送り削除','全員分','自分のみ'],['連絡表の生成・削除','✅','❌'],
   ['スタッフ・業務マスタ編集','✅','❌'],['ロック設定変更','✅','❌'],
   ['操作ログ・仕様書・マニュアル閲覧','✅','❌'],
  ].forEach(function(r){S+='<tr><td>'+r[0]+'</td><td style="text-align:center">'+r[1]+'</td><td style="text-align:center">'+r[2]+'</td></tr>';});
  S += '</table>';
  S += '<div class="a-p">管理者の判定：Firebase Realtime Database の <code>/admins/{uid}: true</code> があるか否かで判定します。</div>';

  // 第2章: Firebaseのセキュリティルール設定
  S += '<div class="a-h1">2. Firebaseセキュリティルール設定（初回必須）</div>';
  S += '<div class="a-warn">' + ico('alert-triangle', 14) + ' 最終ルールを先に適用すると、未許可の職員は利用できなくなります。まず database.rules.prepare.json を適用し、セキュリティ管理で現役職員を利用許可してから最終ルールへ切り替えてください。詳しい順序は FIREBASE_RULES.md を参照してください。</div>';
  S += '<div class="a-h2">Realtime Database のルール</div>';
  S += '<div class="a-step"><div class="a-num">1</div><div>Firebase Console → Realtime Database → 「ルール」タブ</div></div>';
  S += '<div class="a-step"><div class="a-num">2</div><div>最初に database.rules.prepare.json を適用し、現役職員の利用許可を設定します。その後、以下の最終ルールを公開してください。詳しい順序は FIREBASE_RULES.md を参照してください。</div></div>';
  S += '<div class="a-code" style="font-size:10px;overflow-x:auto">' + escH(LATEST_DB_RULES) + '</div>';
  S += '<div class="a-warn">' + ico('alert-triangle', 14) + ' 旧バージョン（<code>".read"/".write"</code> のみのシンプルなルール）のままだと、掲示板・バックアップ・ユーザー管理（管理者設定タブ）で「permission_denied」エラーが出ます。必ず上記の最新ルールに更新してください。</div>';
  S += '<div class="a-h2">Storage のルール</div>';
  S += '<div class="a-p">Storageを実際に利用している場合だけ、既存の添付が表示できることを確認してから適用します。</div>';
  S += '<div class="a-step"><div class="a-num">1</div><div>Firebase Console → Storage → 「ルール」タブ</div></div>';
  S += '<div class="a-step"><div class="a-num">2</div><div>以下に書き換えて「公開」をクリック</div></div>';
  S += '<div class="a-code">' + escH(LATEST_STORAGE_RULES) + '</div>';

  // 第3章: 管理者アカウント作成
  S += '<div class="a-h1">3. 最初の管理者アカウントを作成する</div>';
  S += '<div class="a-step"><div class="a-num">1</div><div><strong>Firebase Console → Authentication → Users → 「ユーザーを追加」</strong></div></div>';
  S += '<div class="a-step"><div class="a-num">2</div><div>メールアドレスと、推測されにくい一意のパスワードを入力して「ユーザーを追加」をクリックします。パスワードは画面や共有メモに残さないでください。</div></div>';
  S += '<div class="a-step"><div class="a-num">3</div><div>ユーザー一覧に表示された <strong>「UID」列をクリックしてコピー</strong></div></div>';
  S += '<div class="a-step"><div class="a-num">4</div><div>Firebase Console → Realtime Database → データ → 「+」ボタン<br>キー：<strong>admins</strong>　値：（空欄）→「追加」</div></div>';
  S += '<div class="a-step"><div class="a-num">5</div><div>追加された「admins」の「+」をクリック<br>キー：<strong>（コピーしたUID）</strong>　値：<strong>true</strong> →「追加」</div></div>';
  S += '<div class="a-ok">' + ico('circle-check', 14) + ' 設定完了。ログインすると👑管理者バッジが表示されます。</div>';

  // 第4章: 一般ユーザー登録
  S += '<div class="a-h1">4. 一般ユーザーを登録する</div>';
  S += '<div class="a-step"><div class="a-num">1</div><div>Firebase Console → Authentication → Users → 「ユーザーを追加」</div></div>';
  S += '<div class="a-step"><div class="a-num">2</div><div>スタッフのメールアドレスと初期パスワードを入力 → 「ユーザーを追加」</div></div>';
  S += '<div class="a-step"><div class="a-num">3</div><div>スタッフに登録したメールアドレスとパスワードを伝え、ログインしてもらいます。<br>ログイン後、画面右上のアカウントバッジ（👤と名前が表示されている部分）をクリックすると<br>表示名変更ダイアログが開くので、氏名を入力して「保存」してもらってください。<br>※申し送りや操作ログにこの名前が記録されます。</div></div>';
  S += '<div class="a-step"><div class="a-num">4</div><div>スタッフに<strong>メールアドレスと初期パスワードを直接伝えてください</strong><br>LINEで送る場合はパスワードのみ別の方法で伝えることを推奨します。</div></div>';
  S += '<div class="a-step"><div class="a-num">5</div><div>管理資料 → 🔐 セキュリティ管理で本人を確認して「利用許可」にしてください。アプリ内から新規登録した職員は自動で許可されます。</div></div>';
  S += '<div class="a-warn">' + ico('alert-triangle', 14) + ' 退職・異動したスタッフはAuthentication画面で「無効化」または「削除」してください。</div>';

  // 第5章: 管理者権限の付与・取り消し
  S += '<div class="a-h1">5. 管理者権限の付与・取り消し</div>';
  S += '<div class="a-h2">管理者権限を付与する</div>';
  S += '<div class="a-step"><div class="a-num">1</div><div>Authentication → Users → 対象スタッフのUIDをコピー</div></div>';
  S += '<div class="a-step"><div class="a-num">2</div><div>Realtime Database → データ → admins の「+」<br>キー：（コピーしたUID）　値：true →「追加」</div></div>';
  S += '<div class="a-ok">' + ico('circle-check', 14) + ' 次回ログイン時から管理者として使えるようになります。</div>';
  S += '<div class="a-h2">管理者権限を取り消す</div>';
  S += '<div class="a-p">Realtime Database → データ → admins → 該当UIDの行にカーソルを合わせ「×」ボタンをクリック。次回ログイン時から一般ユーザーになります。</div>';

  // 第6章: パスワード管理
  S += '<div class="a-h1">6. パスワード管理</div>';
  S += '<table class="a-tbl"><tr><th>操作</th><th>手順</th></tr>';
  [['パスワードリセットメールを送る','Authentication → 対象ユーザーの「：」→「パスワードリセットメールを送信」'],
   ['パスワードを直接変更する','Authentication → 「：」→「パスワードの変更」→ 新しいパスワードを入力 → 保存'],
   ['アカウントを無効化する（退職等）','「：」→「アカウントを無効にする」'],
   ['アカウントを完全削除する','「：」→「削除」'],
  ].forEach(function(r){S+='<tr><td>'+r[0]+'</td><td>'+r[1]+'</td></tr>';});
  S += '</table>';

  // 第7章: ロック設定
  S += '<div class="a-h1">7. ロック設定</div>';
  S += '<div class="a-p">「🔒 ロック」タブで各機能を一般ユーザーから制限できます。管理者には影響しません。</div>';
  S += '<table class="a-tbl"><tr><th>設定項目</th><th>ロック中の動作</th></tr>';
  [['担当割り当て','一般ユーザーが変更できなくなる'],['PHS番号の変更','同上'],
   ['業務内容（オペ/カテ等）','一般ユーザーが編集できなくなる'],
   ['共通業務マスタ / 曜日別業務マスタ','同上'],['スタッフマスタ','同上'],
   ['チェックリスト操作','一般ユーザーがチェックできなくなる'],
   ['業務連絡・申し送り','一般ユーザーが投稿できなくなる'],
   ['連絡表の生成・削除','一般ユーザーが操作できなくなる'],
   ['PHS番号欄の表示（ON/OFF）','OFFにすると全員のカードからPHS番号欄が消える'],
  ].forEach(function(r){S+='<tr><td>'+r[0]+'</td><td>'+r[1]+'</td></tr>';});
  S += '</table>';

  // 第8章: 自動削除
  S += '<div class="a-h1">8. 自動削除設定（データ容量管理）</div>';
  S += '<div class="a-p">「🔒 ロック」タブ下部の「🗑 データ自動削除設定」で設定します。</div>';
  S += '<table class="a-tbl"><tr><th>設定項目</th><th>推奨値</th></tr>';
  [['自動削除のON/OFF','ON を推奨'],['保存期間','1年以上前'],['実行タイミング','月1回']].forEach(function(r){S+='<tr><td>'+r[0]+'</td><td>'+r[1]+'</td></tr>';});
  S += '</table>';
  S += '<div class="a-p">「今すぐ実行」ボタンで即時実行もできます。対象：連絡表ページ・申し送りメディア・ログ。</div>';

  // 第9章: 容量確認
  S += '<div class="a-h1">9. データ容量の確認方法</div>';
  S += '<div class="a-step"><div class="a-num">DB</div><div>Firebase Console → Realtime Database → 「使用状況」タブ。500MB超えたら要注意。</div></div>';
  S += '<div class="a-step"><div class="a-num">画像</div><div>Firebase Console → Storage → 「使用状況」タブ。3GB超えたら古いファイルを整理。</div></div>';
  /* Storage の無料枠は書かない——2024年9月以降 Cloud Storage for Firebase は無料プランをサポートせず、
     枠と料金はプラン・リージョンで変わる。固定値を書くと「5GBまでは無料」と誤解させる。 */
  S += '<div class="a-warn">' + ico('alert-triangle', 14) + ' DBの無料枠は1GB。画像1枚は圧縮後約200KB、動画は最大50MB/本。画像・動画の容量と料金はプランにより異なります（📦 ストレージ使用状況の測定ボタンと、Firebaseコンソールで確認できます）。</div>';

  // 第10章: アプリ内ユーザー管理
  S += '<div class="a-h1">10. アプリ内ユーザー管理（管理者設定タブ）</div>';
  S += '<div class="a-p">Firebase Console を開かなくても、「🔑 管理資料 → 🔑 管理者設定」タブの<strong>「👑 ユーザー管理」</strong>から、ログイン済みスタッフの管理ができます。</div>';
  S += '<table class="a-tbl"><tr><th>操作</th><th>方法</th></tr>';
  [['新規ユーザー登録','「➕ 新規ユーザー登録」ボタン → メールアドレス・初期パスワードを入力。登録後、本人にログインしてもらい表示名を設定。'],
   ['管理者にする / 外す','各ユーザーの「管理者にする」「管理者を外す」ボタン。次回ログイン時から反映。'],
   ['編集権限の個別付与','一般ユーザーの「🔑 編集権限」を開き、機能ごとに付与。🔒ロック中の機能でも、権限を与えたユーザーだけ編集可能になります。'],
  ].forEach(function(r){S+='<tr><td>'+r[0]+'</td><td>'+r[1]+'</td></tr>';});
  S += '</table>';
  S += '<div class="a-warn">職員の追加・退職・パスワード再設定メールは マスタの「職員・勤務表」→「職員とアカウント」から行えます。パスワードの変更は本人が右上の名前から行います。ログインアカウント本体の無効化・完全削除だけは引き続き Firebase Console（Authentication）で行います。</div>';

  // 第11章: バックアップ運用
  S += '<div class="a-h1">11. バックアップ運用</div>';
  S += '<div class="a-p">「🔑 管理者設定」タブにバックアップ機能があります。目的別に3層あります。</div>';
  S += '<table class="a-tbl"><tr><th>種別</th><th>保存先 / 保持</th><th>用途</th></tr>';
  [['☁️ Firebaseスナップショット（自動）','クラウド / 30日','日常の主な安全網。どの端末からでも復元可。1時間ごとに自動取得'],
   ['🔄 PCローカル自動','その端末 / 直近5件','Firebase障害時の保険。起動・30分毎・破壊的操作前に自動保存（PCのみ）'],
   ['💾 手動JSONダウンロード','PC等のファイル / 手動管理','長期保管の正本。月1回ダウンロードを推奨'],
  ].forEach(function(r){S+='<tr><td>'+r[0]+'</td><td>'+r[1]+'</td><td>'+r[2]+'</td></tr>';});
  S += '</table>';
  S += '<div class="a-ok">' + ico('circle-check', 14) + ' 1年分など長期に残したい場合：毎月1回「📥 バックアップをダウンロード」でJSONを取得し、PCや共有ドライブに保管してください。クラウド・PCローカルは容量上限のため短期保持のみです。</div>';
  S += '<div class="a-p">復元は各リストの「復元」ボタン、または「📤 バックアップから復元」でJSONを読み込みます。いずれも復元前に自動で現在の状態を退避します。</div>';

  // 第12章: トラブルシューティング
  S += '<div class="a-h1">12. よくあるトラブルと対処法</div>';
  S += '<table class="a-tbl"><tr><th>症状</th><th>対処法</th></tr>';
  [['ログインできない','メールアドレス・パスワードを確認。Authentication画面でパスワードリセット。'],
   ['「ローカル保存」のまま','index.htmlのFB_CFG設定（YOUR_が残っていないか）を確認。GitHubに最新版をアップロードしたか確認。'],
   ['管理者バッジが出ない','Realtime Database → admins → UIDが正しく登録されているか確認。ページを再読み込み。'],
   ['Excelが正しく読み込まれない','「勤務」シートを開いた状態で保存してアップロード。CE・OC列の形式を確認。'],
   ['画像が表示されない','Firebase ConsoleでStorageのセキュリティルールが正しく設定されているか確認。'],
   ['データが消えた','管理者設定タブの☁️/🔄バックアップから復元。ロック → ログタブで「自動削除実行」の記録も確認。'],
   ['permission_denied / 読み込みエラー','第2章の最新セキュリティルールに更新されているか確認（掲示板・バックアップ・ユーザー管理には新ルールが必要）。'],
   ['掲示板・ユーザー管理が使えない','同上。Realtime Databaseのルールを最新版に更新してください。'],
  ].forEach(function(r){S+='<tr><td>'+r[0]+'</td><td>'+r[1]+'</td></tr>';});
  S += '</table>';

  // 第13章: スタッフとアカウントの紐づけ
  S += '<div class="a-h1">13. スタッフとアカウントの紐づけ</div>';
  S += '<div class="a-p">マスタの「職員・勤務表」→「職員とアカウント」の各名前の横にある「🔗 紐付け」ボタンから、スタッフ名簿の名前とFirebaseアカウント（UID）を紐づけられます。ログイン後に設定した表示名がスタッフ名簿の名前と完全に一致していれば紐づけ不要ですが、一致しない場合は必ず紐づけてください。</div>';
  S += '<div class="a-warn">' + ico('alert-triangle', 14) + ' 紐づけていないスタッフは、タスクの担当通知が届かないだけでなく、日ページ下部の「消し込みバー」の「うち自分」が常に0のままになります。「自分の担当分だけ確認したい」というスタッフには、まずここを確認してください。</div>';
  S += '<div class="a-p">「👑 ユーザー管理」画面下部にも、アカウント未紐付け・リンク切れのスタッフが一覧表示され、その場で紐付け・再紐付けができます。</div>';

  // 第14章: 1ヶ月分の全削除
  S += '<div class="a-h1">14. 「1ヶ月分の全削除」の新しい手順</div>';
  S += '<div class="a-p">誤操作防止のため、「1ヶ月分まとめて生成」ボタンとは別の「⚠️ 管理操作」欄に分離し、実行前に対象年月の手入力が必須になりました。</div>';
  S += '<div class="a-step"><div class="a-num">1</div><div>ヘッダーの「📅 1ヶ月分まとめて生成」を開く</div></div>';
  S += '<div class="a-step"><div class="a-num">2</div><div>上部で削除したい年月を選ぶ（生成に使う欄と共通）</div></div>';
  S += '<div class="a-step"><div class="a-num">3</div><div>下の「⚠️ 管理操作」欄の「🗑 この月を全削除」をタップ</div></div>';
  S += '<div class="a-step"><div class="a-num">4</div><div>ポップアップに「YYYY-MM」の形式で対象年月を再入力（選んだ月と完全に一致しないと中止されます）→確認ダイアログでもう一度「OK」</div></div>';
  S += '<div class="a-ok">' + ico('circle-check', 14) + ' 削除の直前に自動でバックアップ（Firebaseスナップショット＋PCローカル）が取られます。</div>';

  // 第15章: PWAキャッシュ更新
  S += '<div class="a-h1">15. アプリ更新後のリロードについて（PWAキャッシュ）</div>';
  S += '<div class="a-p">ホーム画面に追加して使っている端末（PWA）は、オフラインでも開けるようキャッシュ名（現在 <code>cenote-v5</code>）で古い画面を保持しています。index.html を更新した直後は、各端末で一度ブラウザ／アプリを開き直す（画面を再読み込みする）よう周知してください。再読み込みしないと、古い画面のまま動き続けることがあります。</div>';

  // 第16章: 人員配置管理バッジ
  S += '<div class="a-h1">16. 人員配置管理の「未割当」バッジを朝のチェックに使う</div>';
  S += '<div class="a-p">日ページ上部の「👥 人員配置管理」見出しには、その日構成されている担当枠のうちまだ誰も割り当てられていない枠の数が「未割当◯」の赤いバッジで表示されます（0件のときは非表示）。朝の担当確認時にこのバッジだけ見れば、割り当て漏れがないか一目で分かります。</div>';

  // 第17章: メーカー担当者連絡先の運用
  S += '<div class="a-h1">17. メーカー担当者連絡先の運用（Excel取り込み・カテゴリ・ロック）</div>';
  S += '<div class="a-p">「📚 資料 → 🏭 メーカー」で全員が閲覧・検索でき、ロックしていなければ追加・編集・削除も全員できます。Excelからの一括取り込みだけは<strong>管理者限定</strong>です（1回の操作で数百件を書き換え・削除しうるため、個別編集とは影響範囲が2桁違います）。</div>';
  S += '<div class="a-h2">Excelファイルからの一括取り込み</div>';
  S += '<div class="a-step"><div class="a-num">1</div><div>「🏭 メーカー」画面右上の「📥 Excel取込」をタップ（管理者にのみ表示）</div></div>';
  S += '<div class="a-step"><div class="a-num">2</div><div>取り込み元の .xlsx / .xlsm ファイルを選択。シート名がそのままカテゴリ名になります（1シート内に見出し行が複数あるシートは、2つ目以降を別カテゴリとして自動で分けます）</div></div>';
  S += '<div class="a-step"><div class="a-num">3</div><div>取り込みモードを選ぶ</div></div>';
  S += '<table class="a-tbl"><tr><th>モード</th><th>動き</th><th>向いている場面</th></tr>';
  S += '<tr><td>全入れ替え</td><td>現在の登録をすべて削除して置き換える</td><td>初回の一括取り込み。実行前に件数入りの確認ダイアログが出ます</td></tr>';
  S += '<tr><td>追記</td><td>現在の登録を残したまま全件追加する</td><td>別ファイルの内容を合流させたいとき</td></tr>';
  S += '<tr><td>更新</td><td>メーカー名＋担当者名が一致するものは上書き、なければ追加</td><td>同じ台帳の更新版を再取り込みするとき</td></tr>';
  S += '</table>';
  S += '<div class="a-p">登録が0件のときは「全入れ替え」、既に登録があるときは「追記」が初期選択になります（誤って既存データを一括削除する事故を防ぐため）。プレビュー画面でカテゴリごとの件数・警告（メーカー欄の補完件数・見出し行が複数あったシート・更新日を読み取れなかった件数・備考からのメール抽出件数）を確認してから保存してください。</div>';
  S += '<div class="a-ok">' + ico('circle-check', 14) + ' 取り込みを保存する直前に、Firebaseスナップショットと端末ローカルのバックアップが自動で取得されます。取り込みで想定外の結果になった場合は、通常のバックアップ復元手順（第11章）でやり直せます。</div>';
  S += '<div class="a-h2">カテゴリ管理</div>';
  S += '<div class="a-p">「⚙️ カテゴリ」ボタンから、カテゴリの並べ替え（↑↓）・名前変更・追加・削除ができます。削除するカテゴリに連絡先が残っている場合は件数入りの確認が出て、OKを選ぶとその連絡先は削除されずに「未分類」へ移動します（連絡先そのものが消えることはありません）。</div>';
  S += '<div class="a-h2">maker ロックの使いどころ</div>';
  S += '<div class="a-p">誰でも編集できる仕様のため、入力の乱れや誤操作が目立つようになったら「🔒 ロック」タブで <code>maker</code>（メーカー連絡先の編集）をロックしてください。ロック中も閲覧・検索・コピーは全員可能なままで、追加・編集・削除だけが管理者限定になります。特定のスタッフにだけ編集を許可したい場合は、ロックした上で「🔑 管理者設定 → 👑 ユーザー管理」の編集権限からその人に <code>maker</code> 権限を個別付与できます。</div>';

  // 第18章: 曜日別業務の「月内1回」「設置部署」設定
  S += '<div class="a-h1">18. 曜日別業務の「月内どれか1回でよい」「設置部署の消し込み」を設定する</div>';
  S += '<div class="a-p">「📋 業務」タブ→「📅 曜日別業務」で、週指定（第1〜5週・最終週のチップ）がある項目にのみ設定できます。「毎週」の項目には設定できません。</div>';
  S += '<div class="a-h2">月内どれか1回でよい（once）</div>';
  S += '<div class="a-p">「第2・第4月曜のどちらかで実施すればOK」のような業務向けの設定です。</div>';
  S += '<div class="a-step"><div class="a-num">1</div><div>対象の曜日別業務で「頻度」の週チップ（第1〜5・最終）を選び、「毎週」から切り替える</div></div>';
  S += '<div class="a-step"><div class="a-num">2</div><div>表示された「月内どれか1回でよい」チェックボックスをON</div></div>';
  S += '<div class="a-ok">' + ico('circle-check', 14) + ' 設定後は、どちらかの対象日で実施すれば、もう一方の対象日のチェックリストにも「✓ ○月○日に実施済み（月内1回）」と表示され、チェック済み扱いになります（チェックボックス自体はグレーアウトして押せなくなります。押しても実施した日の記録は消えないためです）。通知（🔔）も、月内ですでに実施済みなら送られなくなります。</div>';
  S += '<div class="a-warn">' + ico('alert-triangle', 14) + ' 先に実施した日の記録は、後で別の対象日をチェックしても変わりません。「点検記録が後の操作で書き換わって見える」事故を防ぐため、常に「その月の自分より前の日」だけを見て判定する設計です。</div>';
  S += '<div class="a-p">頻度を「毎週」に戻すと、この設定は自動的に解除されます（トーストで通知）。</div>';
  S += '<div class="a-h2">設置部署の消し込み（subs）</div>';
  S += '<div class="a-p">「第3週・第4週の土曜で機器点検を部署ごとに分担する」のような業務向けの設定です。部署名は先に「設置部署マスタ」へ登録しておき、各業務ではそこからチェックで選びます（自由入力の積み重ねによる表記ゆれを避けるため）。</div>';
  S += '<div class="a-step"><div class="a-num">1</div><div>マスタタブ →「📋 業務・チェックリスト」を開き、その中の「🏥 設置部署マスタ」に、点検対象の部署名（病棟名など）を1件ずつ登録しておく</div></div>';
  S += '<div class="a-step"><div class="a-num">2</div><div>対象の曜日別業務の「🏥 部署」ボタンをタップし、その業務で点検する部署にチェックを入れて保存</div></div>';
  S += '<div class="a-p">モーダル内に無い部署は、下の「＋ マスタに追加」からその場でマスタへ追加してチェック済みにできます（マスタ画面まで戻る必要はありません）。</div>';
  S += '<div class="a-p">登録すると、日ページのチェックリストにその項目の進捗チップ「🏥 3/8 ▾」が表示されます。タップするとその場で部署ごとのチェック欄が開閉し、実施済みの部署には実施日が表示されます。進捗は暦月ごとに集計され、月が変わると自動的に0件に戻ります。</div>';
  S += '<div class="a-warn">' + ico('alert-triangle', 14) + ' 部署ごとにチェックしても、親のチェックリスト項目自体（「各部署 生体情報モニタ点検」など）は自動でチェックされません。全部署の実施が終わったら、通常のチェックリスト操作で親の項目も手動でチェックしてください。</div>';
  S += '<div class="a-p">業務ごとの部署リストを全部解除しても、それまでの消し込み実績と紐付けIDは残ります。同じ部署を再度チェックすれば、過去の実施記録と再びつながります。マスタから部署自体を削除した場合も、過去の実施記録は消えません（その部署が選べなくなるだけです）。</div>';

  S += '<div class="a-h1">19. マスタタブの構成（どこに何があるか）</div>';
  S += '<div class="a-p">設定項目が20近くあるため、意味ごとに6つのグループへ畳んであります。見出しをタップすると開閉し、右端の数字はいま表示されている項目数です。開いた直後は全部畳まれた状態なので、まず見出しだけを見て目的のグループを探してください。開閉の状態はお使いの端末に記憶され、次に開いたときも同じ状態になります。</div>';
  S += '<table class="a-tbl"><tr><th>グループ</th><th>入っている設定</th></tr>';
  S += '<tr><td>📋 業務・チェックリスト</td><td>共通業務（毎日）／曜日別業務／設置部署マスタ（HDモードではHD版の共通業務・曜日別業務）</td></tr>';
  S += '<tr><td>🔪 業務内容マスタ</td><td>オペ術式／カテ種別／使用物品（HDモードではHD特殊治療マスタ）</td></tr>';
  S += '<tr><td>🎯 担当・スケジュール</td><td>担当枠マスタ／タイムラインのプリセット／月次自動割り当てモード</td></tr>';
  S += '<tr><td>🎓 教育</td><td>教育者欄の設定／教育項目マスタ</td></tr>';
  S += '<tr><td>📱 備品・台帳</td><td>タブレット台帳（HDモードではHDタブレット台帳）</td></tr>';
  S += '<tr><td>🔔 通知・連絡</td><td>PSG通知設定／OC対応フローチャート／メール通知（EmailJS）／Web Push（FCM）</td></tr>';
  S += '</table>';
  S += '<div class="a-p">グループの中身は、これまでどおり権限と主観モード（CE／HD）で出し分けられます。中の設定が1つも表示されないグループは、見出しごと隠れます（例：HDモードでは「担当・スケジュール」「通知・連絡」は出ません）。</div>';

  el.innerHTML = S;
}

/* ===== 法令・ガイドライン ===== */
function renderRegs() {
  var el = document.getElementById('regs-body');
  if (!el || el.innerHTML) return;
  var SS = '<style>'
    + '.rg-h1{font-size:16px;font-weight:900;color:#0e6e5e;border-bottom:3px solid #0e6e5e;padding-bottom:5px;margin:18px 0 10px}'
    + '.rg-h2{font-size:13px;font-weight:800;margin:12px 0 5px;padding:3px 0 3px 9px;border-left:4px solid #0e6e5e;color:var(--txt)}'
    + '.rg-p{font-size:12px;color:var(--txt);line-height:1.9;margin:0 0 6px}'
    + '.rg-src{font-size:11px;color:var(--txt3);background:var(--sur2);border:1px solid var(--bdr);border-radius:5px;padding:5px 10px;margin:4px 0 10px;word-break:break-all}'
    + '.rg-src a{color:var(--ac);text-decoration:none}'
    + '.rg-src a:hover{text-decoration:underline}'
    + '.rg-tbl{width:100%;border-collapse:collapse;font-size:11px;margin-bottom:10px}'
    + '.rg-tbl th{background:#0e6e5e;color:#fff;padding:5px 8px;text-align:left}'
    + '.rg-tbl td{padding:5px 8px;border:1px solid var(--bdr);vertical-align:top}'
    + '.rg-tbl tr:nth-child(even) td{background:var(--sur2)}'
    + '.rg-ok{background:var(--gr-bg);border:1px solid var(--gr);border-radius:6px;padding:7px 11px;margin:5px 0;font-size:12px}'
    + '.rg-warn{background:var(--or-bg);border:1px solid var(--or);border-radius:6px;padding:7px 11px;margin:5px 0;font-size:12px}'
    + '.rg-alert{background:var(--rd-bg);border:1px solid var(--rd);border-radius:6px;padding:7px 11px;margin:5px 0;font-size:12px}'
    + '.rg-badge{display:inline-block;padding:1px 7px;border-radius:20px;font-size:10px;font-weight:700}'
    + '.rg-mhlw{background:var(--gr-bg);color:var(--gr);border:1px solid var(--gr)}'
    + '.rg-ppc{background:var(--ac-bg);color:var(--ac);border:1px solid var(--ac)}'
    + '.rg-meti{background:var(--or-bg);color:var(--or);border:1px solid var(--or)}'
    + '</style>';
  var S = SS;

  S += '<div class="rg-warn">' + ico('alert-triangle', 14) + ' このページは公開情報を基に作成した参考資料です。法的判断が必要な場合は必ず原典・専門家に確認してください。</div>';

  /* ===== 概要 ===== */
  S += '<div class="rg-h1">患者情報漏洩防止に関する省庁ガイドライン</div>';
  S += '<div class="rg-p">医療機関における患者情報の取り扱いは、主に以下の「3省2ガイドライン」と個人情報保護法ガイダンスによって規律されています。</div>';
  S += '<table class="rg-tbl"><tr><th>通称</th><th>発行省庁</th><th>最新版</th><th>対象</th></tr>';
  [
    ['医療情報システム安全管理GL','厚生労働省','第6.0版（2023年5月）','医療機関'],
    ['医療情報事業者向け安全管理GL','総務省・経済産業省','第2.0版（2025年3月）','ITベンダー等'],
    ['医療・介護ガイダンス','個情委・厚生労働省','2024年改正対応版','医療・介護事業者'],
  ].forEach(function(r){
    S += '<tr><td>'+r[0]+'</td><td>'+r[1]+'</td><td>'+r[2]+'</td><td>'+r[3]+'</td></tr>';
  });
  S += '</table>';

  /* ===== ガイドライン1 ===== */
  S += '<div class="rg-h1">① 厚生労働省「医療情報システムの安全管理に関するガイドライン 第6.0版」</div>';
  S += '<div class="rg-src">発行：<span class="rg-badge rg-mhlw">厚生労働省</span>　令和5年（2023年）5月<br>'
    + '原典：<a href="https://www.mhlw.go.jp/stf/shingi/0000516275_00006.html" target="_blank">https://www.mhlw.go.jp/stf/shingi/0000516275_00006.html</a></div>';

  S += '<div class="rg-h2">構成（4編に再編）</div>';
  S += '<table class="rg-tbl"><tr><th>編</th><th>対象読者</th><th>主な内容</th></tr>';
  [
    ['概説編','全職員','目的・用語定義・ガイドライン全体像'],
    ['経営管理編','経営層・管理職','リスク管理体制の整備・責任体制の明確化'],
    ['企画管理編','情報システム担当者','安全管理措置の企画・設計・外部委託管理'],
    ['システム運用編','IT運用担当者','具体的なシステム設定・アクセス管理・インシデント対応'],
  ].forEach(function(r){ S += '<tr><td><strong>'+r[0]+'</strong></td><td>'+r[1]+'</td><td>'+r[2]+'</td></tr>'; });
  S += '</table>';

  S += '<div class="rg-h2">第6.0版の主要改定ポイント</div>';
  [
    ['ゼロトラストへの転換','院内ネットワークも「安全」とみなさず、すべてのアクセスを検証する考え方を採用。'],
    ['クラウド利用時の安全管理','クラウドサービス利用時の責任分界・リスク評価・契約上の確認事項を明記。'],
    ['オンライン資格確認対応','マイナンバーカードを用いたオンライン資格確認の導入義務化（2023年4月～）に伴うネットワーク機器等の安全管理を追加。'],
    ['サイバー攻撃対策の強化','ランサムウェア等のサイバー攻撃を想定した対策・BCP（事業継続計画）の策定を要求。'],
    ['非常時対応計画','インシデント発生時の連絡体制・復旧手順の事前整備を義務付け。'],
  ].forEach(function(r){
    S += '<div class="rg-ok"><strong>▶ '+r[0]+'</strong><br><span style="font-size:11px">'+r[1]+'</span></div>';
  });

  /* ===== ガイドライン2 ===== */
  S += '<div class="rg-h1">② 個人情報保護委員会・厚生労働省「医療・介護関係事業者における個人情報の適切な取扱いのためのガイダンス」</div>';
  S += '<div class="rg-src">発行：<span class="rg-badge rg-ppc">個人情報保護委員会</span><span class="rg-badge rg-mhlw" style="margin-left:4px">厚生労働省</span>　2024年改正対応版<br>'
    + '原典：<a href="https://www.ppc.go.jp/personalinfo/legal/iryoukaigo_guidance/" target="_blank">https://www.ppc.go.jp/personalinfo/legal/iryoukaigo_guidance/</a></div>';

  S += '<div class="rg-h2">患者情報 = 要配慮個人情報</div>';
  S += '<div class="rg-p">病歴・診療情報・処方情報・健康診断結果などは「<strong>要配慮個人情報</strong>」に該当し、通常の個人情報より厳格な取り扱いが義務付けられます。本人の同意なしに取得・第三者提供することは原則禁止です。</div>';

  S += '<div class="rg-h2">漏洩発生時の報告・通知義務（2022年4月～）</div>';
  S += '<table class="rg-tbl"><tr><th>報告先</th><th>義務が発生するケース</th><th>期限</th></tr>';
  [
    ['個人情報保護委員会','要配慮個人情報が含まれる漏洩','速報：3〜5日以内 / 確報：30日以内'],
    ['個人情報保護委員会','漏洩した個人データの本人数が1,000人超','同上'],
    ['本人（患者）','上記に該当する場合','速やかに'],
  ].forEach(function(r){ S += '<tr><td>'+r[0]+'</td><td>'+r[1]+'</td><td>'+r[2]+'</td></tr>'; });
  S += '</table>';
  S += '<div class="rg-alert">🚨 患者情報の漏洩が発生した場合、院内だけで処理することは不可。個人情報保護委員会への報告は法的義務です。</div>';

  /* ===== ガイドライン3 ===== */
  S += '<div class="rg-h1">③ 総務省・経済産業省「医療情報を取り扱う情報システム・サービスの提供事業者における安全管理ガイドライン 第2.0版」</div>';
  S += '<div class="rg-src">発行：<span class="rg-badge rg-meti">総務省</span><span class="rg-badge rg-meti" style="margin-left:4px">経済産業省</span>　令和7年（2025年）3月改定<br>'
    + '原典（経産省）：<a href="https://www.meti.go.jp/policy/mono_info_service/healthcare/teikyoujigyousyagl.html" target="_blank">https://www.meti.go.jp/policy/mono_info_service/healthcare/teikyoujigyousyagl.html</a><br>'
    + '原典（総務省）：<a href="https://www.soumu.go.jp/menu_news/s-news/01ryutsu06_02000427.html" target="_blank">https://www.soumu.go.jp/menu_news/s-news/01ryutsu06_02000427.html</a></div>';
  S += '<div class="rg-p">主にクラウドサービスなど医療情報システムを提供する<strong>ITベンダー・事業者向け</strong>のガイドラインです。医療機関は、このガイドラインに準拠したサービスを選定・契約することが求められます。</div>';
  S += '<div class="rg-h2">医療機関側のポイント</div>';
  [
    'クラウドサービス選定時は本ガイドライン準拠を確認する',
    'ベンダーとのSLA（サービスレベル合意書）を締結し責任分界を明確にする',
    '医療情報の保存場所・アクセス権限・バックアップ方法を契約書で確認する',
  ].forEach(function(t){ S += '<div class="rg-ok">' + ico('circle-check', 14) + ' '+t+'</div>'; });

  /* ===== 罰則・リスク ===== */
  S += '<div class="rg-h1">④ 違反した場合のリスク</div>';
  S += '<table class="rg-tbl"><tr><th>種別</th><th>内容</th></tr>';
  [
    ['刑事罰（個人情報保護法）','不正な利益目的での情報持ち出し：1年以下の懲役または50万円以下の罰金。元従業員も対象。'],
    ['行政処分','個人情報保護委員会からの勧告・命令。命令違反は1年以下の懲役または100万円以下の罰金。'],
    ['民事賠償','患者・遺族からの損害賠償請求。精神的苦痛に対する慰謝料請求も認められる場合あり。'],
    ['刑法上の守秘義務違反','医師・看護師等の「正当な理由のない秘密漏示」は刑法134条違反（6ヶ月以下の懲役または10万円以下の罰金）。'],
    ['信用・風評被害','報道・SNS拡散による患者離れ・職員採用への悪影響。'],
  ].forEach(function(r){ S += '<tr><td><strong>'+r[0]+'</strong></td><td>'+r[1]+'</td></tr>'; });
  S += '</table>';

  /* ===== このアプリとの関係 ===== */
  S += '<div class="rg-h1">⑤ このアプリ（CEnote）における対応</div>';
  S += '<div class="rg-p">CEnoteは院内業務連絡ツールとして患者情報を直接管理するシステムではありませんが、申し送り欄に患者情報が記載されるリスクがあります。以下の機能で対応しています。</div>';
  S += '<table class="rg-tbl"><tr><th>リスク</th><th>CEnoteでの対応</th></tr>';
  [
    ['申し送りへの患者情報記載','PHI検知機能：患者氏名・ID・病状等のパターンを検知し投稿前に警告を表示'],
    ['権限のないユーザーによるアクセス','Firebase Email/Password認証＋ロック機能による機能制限'],
    ['退職者のアカウント残存','管理者設定パネルからアカウント削除・管理者権限の取り消しが可能'],
    ['操作の証跡','操作ログをFirebase /logs/ に記録（管理者のみ閲覧可）'],
  ].forEach(function(r){ S += '<tr><td>'+r[0]+'</td><td>'+r[1]+'</td></tr>'; });
  S += '</table>';
  S += '<div class="rg-warn">' + ico('alert-triangle', 14) + ' 申し送り欄には患者氏名・ID・生年月日・病名・投薬内容など個人が特定できる情報を記載しないでください。</div>';

  S += '<div style="font-size:10px;color:var(--txt3);margin-top:16px;line-height:1.7">'
    + '本資料は以下の公開情報を基に作成しました（最終確認：2025年）<br>'
    + '・厚生労働省「医療情報システムの安全管理に関するガイドライン 第6.0版」（2023年5月）<br>'
    + '・個人情報保護委員会・厚生労働省「医療・介護関係事業者における個人情報の適切な取扱いのためのガイダンス」<br>'
    + '・総務省・経済産業省「医療情報を取り扱う情報システム・サービスの提供事業者における安全管理ガイドライン 第2.0版」（2025年3月）<br>'
    + '・個人情報保護法（令和4年4月施行改正版）</div>';

  el.innerHTML = S;
}

/* ===== 引き継ぎ資料（開発者向け） ===== */
function renderDev() {
  var el = document.getElementById('dev-body');
  if (!el || el.innerHTML) return;

  var SS = '<style>.d-h1{font-size:15px;font-weight:900;color:var(--ac);border-bottom:3px solid var(--ac);padding-bottom:5px;margin:18px 0 10px}.d-h2{font-size:13px;font-weight:800;margin:14px 0 5px;padding:3px 0 3px 9px;border-left:4px solid var(--ac);color:var(--txt)}.d-p{font-size:12px;color:var(--txt);line-height:1.8;margin:0 0 6px}.d-code{font-family:monospace;background:var(--sur2);border:1px solid var(--bdr);border-radius:4px;padding:2px 6px;font-size:11px}.d-pre{font-family:monospace;background:var(--code-bg);color:var(--code-fg);border-radius:6px;padding:10px 14px;font-size:11px;line-height:1.7;overflow-x:auto;margin:6px 0;white-space:pre}.d-tbl{width:100%;border-collapse:collapse;font-size:11px;margin-bottom:10px}.d-tbl th{background:var(--ac);color:var(--on-ac);padding:5px 8px;text-align:left}.d-tbl td{padding:5px 8px;border:1px solid var(--bdr);vertical-align:top}.d-tbl tr:nth-child(even) td{background:var(--sur2)}.d-note{background:var(--or-bg);border:1px solid var(--or);border-radius:6px;padding:7px 11px;margin:6px 0;font-size:12px}.d-info{background:var(--ac-bg);border:1px solid var(--ac);border-radius:6px;padding:7px 11px;margin:6px 0;font-size:12px}</style>';

  var S = SS;
  S += '<div class="d-info">このページは別チャットへの引き継ぎ用です。index.htmlと一緒に新しいチャットに添付してください。</div>';

  // 新しいチャットへの引き継ぎ方法
  S += '<div class="d-h1">新しいチャットでの引き継ぎ方法</div>';
  S += '<div class="d-pre">1. 新しいチャットを開く\n2. index.html を添付する\n3. 以下の内容を貼り付けて依頼する：\n\n「引き継ぎ資料の通りのアプリです。index.htmlを添付します。\n　〇〇を修正/追加してください」</div>';

  // システム概要
  S += '<div class="d-h1">システム概要</div>';
  S += '<div class="d-p">臨床工学技士（CE）部門向けの日次連絡表Webアプリ。単一HTMLファイル完結。</div>';
  S += '<table class="d-tbl"><tr><th>項目</th><th>内容</th></tr>';
  [['ホスティング','GitHub Pages（無料）'],
   ['DB','Firebase Realtime Database・無料枠1GB'],
   ['DBパス','/data（本体）/board /backups /backup_meta /recent_backup /logs /admins /users /userPerms'],
   ['ストレージ','Firebase Storage（画像・動画）。容量と料金はプランによる（コンソールで確認）'],
   ['認証','Firebase Authentication（メール+パスワード）'],
   ['管理者判定','Firebase /admins/{uid}: true（アプリ内 管理者設定タブからも付与可）'],
   ['localStorageキー','ce2（本体FB未接続フォールバック）/ ce2_autobk（PC自動BK・5件）/ ce2_boardread（掲示板既読時刻）/ ce2_lastfbsnap（最終FBスナップ日）'],
   ['プレビューモード','?preview=1 → 管理者 / ?preview=2 → 一般ユーザーでローカル動作確認'],
  ].forEach(function(r){S+='<tr><td>'+r[0]+'</td><td><span class="d-code">'+r[1]+'</span></td></tr>';});
  S += '</table>';

  // データ構造
  S += '<div class="d-h1">データ構造</div>';
  S += '<div class="d-pre">' + [
    'D = {',
    '  pages: { YYYY-MM-DD: {',
    '    duties:     {ope, ope_sub, cath, ward, device, cath_sub},',
    '    phsNums:    {ope, ope_sub, ...},',
    '    dutyNotes:  {ope, ...},',
    '    dutyRoles:  {cath_sub: フリー },',
    '    dutyChecks: {ward:{HDプライミング:true}},',
    '    checks:     {0:true, 1:false, ...},',
    '    memos:      [{uid, name, isAdmin, text,',
    '                  media:[{type,name,url,storagePath,data}], ts}],',
    '    ops: {',
    '      ope_items:  [{dept, cat, sel, txt, time, timeTxt, sup:[]}],',
    '      cath_items: [{dept, cat, sel, txt, order}],',
    '      ope_note, cath_note, mw_n, mw_note,',
    '      psg_on, psg_off, psg_rest, psg_fusen',
    '    },',
    '    ocData: {staff, note, done, kind:\'dispatch\'|\'leftover\', startTime, endTime, nenkyu},',
    '    placement: {fixed:true, people:{名前:{base,shift,oc,night,side,spot,offer,from,memo}}},',
    '    staffAdj: {addCe:[], addOc:[], removeCe:{名前:true}, removeOc:{名前:true}} // 旧・読み出しのみ',
    '  }},',
    '  stf, phs, dly, wd, lk, ope, cath, sup, opeTree, cathTree, supTree(旧), supMaster,',
    "  shift: {YYYY-MM: {氏名: {1:{shift,oc}}}},",
    "  evts:  {YYYY-MM: {1:[イベント名]}},",
    "  manual: {業務名: {text, media:[]}}",'}'
  ].join('\n') + '</div>';

  // DUTIES定義
  S += '<div class="d-h1">DUTIES・ロック定義</div>';
  S += '<div class="d-pre">var DUTIES = [\n  {id:\'ope\',     icon:\'🔪\', label:\'OPE担当\',  cls:\'dc-o\'},\n  {id:\'ope_sub\', icon:\'🩺\', label:\'OPEサブ\',  cls:\'dc-os\'},\n  {id:\'cath\',    icon:\'🫀\', label:\'カテ担当\', cls:\'dc-c\'},\n  {id:\'ward\',    icon:\'🏥\', label:\'病棟外回り\', cls:\'dc-w\',\n   checks:[\'HDプライミング\',\'PSG取り外し\']},\n  {id:\'device\',  icon:\'⚙\', label:\'機器管理\',  cls:\'dc-dv\',\n   checks:[\'HDプライミング\',\'PSG取り外し\']},\n  {id:\'cath_sub\',icon:\'💉\', label:\'フリー\',    cls:\'dc-cs\',\n   freeRole:true, checks:[\'HDプライミング\',\'PSG取り外し\']}\n];\nvar CATH_SUB_ROLES = [\'フリー\',\'PSG解析\',\'自由記述\'];</div>';
  S += '<div class="d-note">' + ico('alert-triangle', 14) + ' show_phsロックは逆ロジック：D.lk.show_phs===true で非表示。lk()関数の返り値と逆方向に注意。</div>';

  // 主要関数
  S += '<div class="d-h1">主要関数一覧</div>';
  S += '<table class="d-tbl"><tr><th>関数</th><th>役割</th></tr>';
  [['init()','初期化・loadD・fbInit呼び出し'],
   ['fbInit()','Firebase Auth監視→ログイン時に /data・/board リスナー開始'],
   ['saveD()','Firebase(/data) or localStorage(ce2)に保存'],
   ['swTab(t)','サイドバータブ切替。contentPanes はPCで .sb-expanded によりメインエリア全幅表示（担当表・各資料を含む）。掲示板・スケジュールはモーダル化済みでcontentPanesには含まれない'],
   ['renderSched()','タイムライン（旧スケジュール）描画。流れ／担当別を _tlView で切替。自動の予定は timelineEvents(ds)'],
   ['renderBoard()/postBoard()/postBoardReply()/deleteBoard()/pinBoard()','掲示板（/board）。updateBoardBadge()で未読バッジ'],
   ['renderFairness()','担当表サブタブ：公平性マトリックス（FAIR_GAP_WARN）'],
   ['renderTasks()/openTaskModal(id,isMemo)/_doSaveTask()/_doSaveMemo()','タスク管理（/tasks・/taskMemos）。サイドバー独立タブ #pane-task。画像添付があるため保存は非同期（_uploadTaskMedia でアップロード完了後に persist→モーダルclose）。添付の読み出しは taskMediaArr 経由'],
   ['renderMemos()/postMemoReply()/delMemoReply()','申し送りと返信。返信は m.replies のキー付きオブジェクト、親の特定は memoKeyOf(ts+uid)。#memo-list のクリック処理は bindMemoListEvents で一度だけ登録する（毎回 addEventListener すると多重発火する）'],
   ['ocSetDone(ds,val)/updateOcDashChip(ds)','OC対応済みフラグの唯一の書き換え口。開始＋退勤が揃うと自動でtrue。保存・チェックボックス同期・翌日ルール通知・ダッシュボード更新・管理者通知をここに集約'],
   ['exportBackup()/importBackup()','手動JSONバックアップ（保存/復元）'],
   ['autoSaveSnapshot()/renderAutoBackups()/restoreAutoBackup()','PCローカル自動BK（ce2_autobk・PCのみ・5件）'],
   ['saveFirebaseSnapshot()/renderFirebaseSnapshots()/restoreFirebaseSnapshot()/cleanOldSnapshots()','Firebase時間別スナップ（/backups/YYYY-MM-DD_HH・48時間は1時間ごと＋30日は1日1個）。保存時に /recent_backup も10分に1回更新'],
   ['renderAdminUsers()/toggleAdminPriv()/saveUserPerm()/doRegister()','アプリ内ユーザー管理（/users・/admins・/userPerms）'],
   ['renderPage(ds)','連絡表ページ全体描画（innerHTML後にbuildDG/OPS/CL）'],
   ['buildDG(ds,dat,locked)','担当グリッド構築＋D&Dリスナー'],
   ['buildOPS(ds,dat,locked)','オペ/カテ/6MW/PSGカード構築'],
   ['buildItemList(...)','オペ/カテの複数行リスト（withTime/withOrderフラグ対応）'],
   ['buildCL(ds,dat,wtl,all,locked)','チェックリスト構築'],
   ['mkCk(ds,idx,task,dat,locked)','チェック1行（サイドピーク「···」ボタン付き）'],
   ['parseShiftSheet(wb,fileName)','Excel→CE/OC/イベント抽出（sheet_to_json非使用）'],
   ['doSaveSIM()','勤務表保存＋OC自動セット'],
   ['togLk(id,v)','ロック設定変更（show_phsは逆ロジック）'],
   ['openSP(task)','サイドピーク（業務マニュアル）を開く'],
   ['compressImage(file,cb)','Canvas圧縮（800px/JPEG55%）'],
   ['uploadToStorage(path,dataUrl,cb)','Storage upload→URL返却（失敗時base64フォールバック）'],
   ['checkAndDeleteOldData(force)','自動削除（localStorage設定値を参照）'],
   ['writeLog(action,detail)','/logs/に操作記録'],
   ['renderSpec()','仕様書描画（初回のみ）'],
   ['renderManual()','マニュアル描画（初回のみ）'],
   ['renderDev()','引き継ぎ資料描画（初回のみ）'],
  ].forEach(function(r){S+='<tr><td><span class="d-code">'+r[0]+'</span></td><td>'+r[1]+'</td></tr>';});
  S += '</table>';

  // Excel仕様
  S += '<div class="d-h1">Excelインポート仕様</div>';
  S += '<div class="d-pre">// シート選択：ActiveTab → 「勤務」含む → 先頭\n// 直接読み：XLSX.utils.decode_range → grid[r][c] = ws[addr].v\n// 日付行：シリアル値10件以上・同一月のみ・重複日は最初の列\n// イベント行：日付行+2・偶数列→左隣日付に紐付け\n// CE：氏名行シフト列 === \'CE\'（完全一致）\n// OC：職員番号行シフト列 === \'OC\'（完全一致）\n// OC×は除外、保存時ocData.staffへ自動セット</div>';

  // Firebase設定
  S += '<div class="d-h1">Firebase設定</div>';
  S += '<div class="d-pre">var FB_CFG = {\n  apiKey:            "YOUR_API_KEY",\n  authDomain:        "YOUR.firebaseapp.com",\n  databaseURL:       "https://YOUR-rtdb.firebaseio.com",\n  projectId:         "YOUR_ID",\n  storageBucket:     "YOUR.appspot.com",\n  messagingSenderId: "YOUR_ID",\n  appId:             "YOUR_APP_ID"\n};\n// FB_ON = !apiKey.includes("YOUR_") が true → Firebase有効\n// DB: /data/  ログ: /logs/  管理者: /admins/{uid}:true</div>';
  S += '<div class="d-h2">セキュリティルール（DB・最新版）</div>';
  S += '<div class="d-p" style="font-size:11px">掲示板/バックアップ/ユーザー管理に対応。旧版（read/writeのみ）だとpermission_deniedになる。</div>';
  S += '<div class="d-pre" style="font-size:10px">' + escH(LATEST_DB_RULES) + '</div>';
  S += '<div class="d-h2">セキュリティルール（Storage）</div>';
  S += '<div class="d-pre">' + escH(LATEST_STORAGE_RULES) + '</div>';

  // バージョンアップ手順
  S += '<div class="d-h1">バージョンアップ手順</div>';
  S += '<div class="d-pre">1. 修正済み index.html を受け取る\n2. GitHub リポジトリ → index.html を選択\n3. 鉛筆アイコン（Edit）→ Upload files で上書き\n4. Commit changes → 数分でGitHub Pagesに反映\n\n※ Firebaseのデータは消えない\n※ データ構造を大きく変える場合は事前確認</div>';

  // 注意事項
  S += '<div class="d-h1">既知の仕様・注意事項</div>';
  S += '<table class="d-tbl"><tr><th>事項</th><th>詳細</th></tr>';
  [['Node.js構文チェック誤検知','renderPage内のh+=文字列にCSSのvar()カッコが多いためNode.jsのnew Function()が誤判定。ブラウザでは正常動作。'],
   ['show_phs逆ロジック','D.lk.show_phs===true で非表示。togLk(id,v)でv=true(表示ON)→D.lk[id]=false をセット。'],
   ['申し送り旧フィールド','memoフィールド（文字列）から memos配列に移行済み。後方互換のため混在する場合あり。'],
   ['Storage未接続時','uploadToStorage失敗→base64フォールバック（LocalStorageに保存）。容量に注意。'],
   ['renderPage未閉じ疑惑','波括弧の誤カウントはHTML文字列内のCSS変数カッコが原因。実際は正常に閉じている。'],
  ].forEach(function(r){S+='<tr><td>'+r[0]+'</td><td>'+r[1]+'</td></tr>';});
  S += '</table>';

  // メーカー担当者連絡先の実装メモ
  S += '<div class="d-h1">メーカー担当者連絡先（実装メモ）</div>';
  S += '<div class="d-h2">ふりがな（&lt;rPh&gt;）除去 mkCellText(cell)</div>';
  S += '<div class="d-p">取り込み元Excelの全セルにふりがな注記（<span class="d-code">&lt;rPh&gt;</span>）が入っていた。P0（実装前の実測）で SheetJS 0.18.5 の <span class="d-code">cell.v</span> を確認したところ、ふりがなは混入せず本文のみが返っていた。そのため通常運用では発火しない想定だが、将来のライブラリ挙動変化やバージョン違いへの保険として、<span class="d-code">cell.r</span>（リッチテキストXML）から <span class="d-code">&lt;rPh&gt;</span>/<span class="d-code">&lt;phoneticPr&gt;</span> を取り除いた文字列を再構成し、<strong>それが cell.v より短くなるときだけ採用する</strong>ガード（<span class="d-code">clean.length &lt; v.length</span>）を入れている。cell.v が既にきれいならこのガードは何もしないので、実測結果がどちらでも壊れない設計。</div>';
  S += '<div class="d-h2">1シート内に複数の見出し行がある構造への対応</div>';
  S += '<div class="d-p">元データの「カテ」シートは、1つの表（カテ本体）の下に別の表（PM=ペースメーカー）が28行目あたりから続けて入っており、見出し行（B列が「メーカー」）が1シートに2つある。<span class="d-code">parseMakerBook()</span> はシート内の見出し行をすべて検出し、2つ目以降の見出し行が見つかった時点で新しいグループとして区切る。カテゴリ名は、1つ目のグループはシート名そのもの、2つ目以降はその表の最初のデータ行のA列の値（この例では「PM」）を使う。見出し行自体はデータとして取り込まない。この構造を見落とすと、2表目の見出し行が1件のデータとして混入し、PM分のレコードがカテのカテゴリに吸収されてしまう。</div>';
  S += '<div class="d-h2">openSubmenu() によるサブメニューの相互排他</div>';
  S += '<div class="d-p">管理者専用の <span class="d-code">docs-submenu</span>（' + ico('key', 14) + ' 管理資料）と全員向けの <span class="d-code">lib-submenu</span>（' + ico('book', 14) + ' 資料）は、共通ヘルパー <span class="d-code">openSubmenu(id)</span> で開閉する。<span class="d-code">id</span> に指定した方だけ表示を <span class="d-code">flex</span> ⇄ <span class="d-code">none</span> でトグルし、もう一方は常に <span class="d-code">none</span> に強制するため、両方が同時に開くことはない。<span class="d-code">openSubmenu(null)</span> を呼ぶと両方閉じる（ログアウト時・他タブへの遷移時に使用）。<span class="d-code">toggleDocsMenu()</span> / <span class="d-code">toggleLibMenu()</span> はそれぞれ <span class="d-code">openSubmenu(\'docs-submenu\')</span> / <span class="d-code">openSubmenu(\'lib-submenu\')</span> を呼ぶだけの薄いラッパー。</div>';

  // チェックリスト集計の一本化・曜日別業務 once/subs の実装メモ
  S += '<div class="d-h1">チェックリスト集計の一本化と曜日別業務「once」「subs」（実装メモ）</div>';
  S += '<div class="d-h2">clStatus(ds) を集計の唯一の入口にした理由</div>';
  S += '<div class="d-p">進捗％（<span class="d-code">getPct</span>）・ダッシュボードの進捗表示・消し込みバー（<span class="d-code">closeItems</span>）が、それぞれ独自に <span class="d-code">D.dly</span>/<span class="d-code">D.wd</span> を数え直していた。条件を1つ足すたびに複数箇所を同時に直す必要があり、実際に「曜日スキップ設定（skip_sat等）を無視して分母を数える」バグが一部の箇所にだけ残っていた。<span class="d-code">clStatus(ds)</span> 1関数に数え方を集約し、<span class="d-code">getPct</span>・ダッシュボード・<span class="d-code">closeItems</span> はすべてこれを呼ぶだけにした。</div>';
  S += '<div class="d-h2">itemRebuild(oldIt, patch) を導入した理由</div>';
  S += '<div class="d-p"><span class="d-code">D.dly</span>/<span class="d-code">D.wd</span> の各項目はテキストのみの旧形式と、<span class="d-code">{t, wk, once, subs, sid, notif, skip_*}</span> を持つオブジェクト形式が混在する。週チップの切替や通知トグルの保存箇所がそれぞれ <span class="d-code">{t:...,notif:...}</span> のように個別に組み立て直しており、その場のpatchに書かれていないプロパティ（<span class="d-code">once</span>/<span class="d-code">subs</span> 等）が黙って消えるバグが複数の保存経路にあった（週チップを押しただけで通知設定が消える、等）。<span class="d-code">itemRebuild</span> はpatchで指定したキーだけを更新し、それ以外は保持する共通ヘルパーで、曜日別・共通業務の書き込みは全てこれを経由するよう統一した。</div>';
  S += '<div class="d-h2">wdOnceDoneOn が過去方向にしか探さない理由</div>';
  S += '<div class="d-p">「月内どれか1回」の判定を前後どちらの対象日も見る実装にすると、例えば第2月曜のページを開いた時点では未達だったのに、後で第4月曜をチェックした瞬間に第2月曜側の表示が緑に変わってしまう。点検記録としては「後の操作で過去の実績が書き換わって見える」事故になる。<span class="d-code">wdOnceDoneOn(ds, ent)</span> は同じ月の「dsより前」の対象日だけを昇順に探し、最初に見つかった実施日を返す。第2週は常に第4週より先に来るため、過去方向だけを見ても「どちらかで済ませればOK」という要件は満たせる。</div>';
  S += '<div class="d-h2">subs を項目テキストではなく sid（安定ID）で紐づける理由</div>';
  S += '<div class="d-p"><span class="d-code">D.manual</span> が業務名（テキスト）をキーにしているため、業務名をリネームするとマニュアルの紐付けが切れるという既知の弱点がある。設置部署の消し込み実績（<span class="d-code">subChecks</span>）も、項目テキストで紐づけると同じ問題を再発させる。<span class="d-code">sid</span> は部署リストを初めて登録した時に1回だけ採番し（<span class="d-code">newSid()</span>）、以後は項目名や部署名を変えても不変にすることで、この弱点の再発を避けている。部署リストを全部削除しても <span class="d-code">sid</span> 自体は残す実装にしているのも同じ理由（空にしてから再登録したときに過去の実績と再接続するため）。</div>';
  S += '<div class="d-h2">subChecks を新規トップレベルDプロパティではなく D.pages[ds].subChecks に置いた理由</div>';
  S += '<div class="d-p">部署の消し込み進捗は暦月でリセットする必要がある。ページ単位（<span class="d-code">D.pages[ds].subChecks[sid][部署名]</span>）に持たせれば、<span class="d-code">wdSubProgress(ds, sid)</span> が当月のページだけを走査するだけで月次リセットが自動的に成立する（新しいページには実績が存在しないので0件から始まる）。加えて、新規トップレベル <span class="d-code">D</span> プロパティを増やすと「Dへのプロパティ追加ルール」の5箇所（初期化・<span class="d-code">loadD</span>・Firebaseリスナー・ログアウトリセット・バックアップ復元3箇所の配列）を全て触る必要があるが、既存の <span class="d-code">pages</span> 配下に追加するだけならその手当は不要。</div>';
  S += '<div class="d-h2">once チェックボックスは「消す」のではなく disabled で常に見せる（実機フィードバックによる修正）</div>';
  S += '<div class="d-p">当初は <span class="d-code">weeks</span>（週指定）が無い項目では「月内どれか1回でよい」のチェックボックス自体を描画していなかった。ところが既定データの「月一BSM点検（第二 or 第四）」は名前に反して実データ上は <span class="d-code">wk</span> 未設定＝毎週扱いの素の文字列で、この状態のままマスタ画面を開くと週チップが全て選択済みに見える（<span class="d-code">weeks=null</span> のとき全チップが active 判定になるため）にもかかわらず、once の入り口が影も形もない——「機能が無い」と誤解される。<span class="d-code">renderWdlyList()</span> は現在、<span class="d-code">weeks</span> の有無にかかわらずチェックボックスを常に描画し、無いときだけ <span class="d-code">disabled</span> ＋ 理由付きラベル（「毎週以外の頻度にすると設定できます」）にする。</div>';
  S += '<div class="d-h2">設置部署はフリー入力ではなく D.wdDepts（共通マスタ）から選ぶ方式に変更（実機フィードバックによる修正）</div>';
  S += '<div class="d-p">当初は <span class="d-code">openWdSubsModal</span> が1行1部署のtextareaで、業務項目ごとに部署名を都度入力させていた。表記ゆれ（全角半角・別名）を招きやすく、同じ部署を複数の業務で使う場合に何度も入力し直す手間があるとのフィードバックを受け、<span class="d-code">D.wdDepts</span>（PHSマスタ・タブレット台帳と同型の単純な文字列配列、Dの5箇所ルール＋バックアップ3配列に登録済み）を新設。モーダルは <span class="d-code">D.wdDepts</span> からのチェックボックス選択に変更し、マスタに無い部署はモーダル内の「＋ マスタに追加」からその場で <span class="d-code">D.wdDepts</span> に追加できる（保存はモーダルを閉じずに即時 <span class="d-code">saveD()</span>。ただし追加した部署がこの業務項目の <span class="d-code">subs</span> に入るかどうかは、他のチェックボックスと同様「保存」を押すまで確定しない——チェック状態だけ画面上でONにし、<span class="d-code">item.subs</span> 自体は書き換えない）。<span class="d-code">D.wdDepts</span> から部署を削除しても、各業務の <span class="d-code">subs</span> や過去の <span class="d-code">subChecks</span> 実績はそのまま残る（選べなくなるだけ）。</div>';

  S += '<div class="d-h1">消し込みバーの担当連動とAndroid表示修正、スケジュールのモーダル化（実装メモ）</div>';
  S += '<div class="d-h2">myDutyLabels がスロットidではなくlabelで照合する理由</div>';
  S += '<div class="d-p">担当枠の <span class="d-code">id</span> は「追加」ボタンを押すたびに <span class="d-code">\'slot_\'+Date.now()</span> で採番し直され、日をまたいで同じidが続く保証がない。<span class="d-code">dutyColorFor()</span> や公平性集計の <span class="d-code">FAIR_MERGE</span> が既にこの理由で <span class="d-code">label</span> 文字列を照合キーにしており、<span class="d-code">myDutyLabels(ds)</span> も同じ流儀に合わせた。カテゴリ判定は <span class="d-code">/オペ|OPE/</span> / <span class="d-code">/カテ/</span> の部分一致で、既定のOPEサブ・カテサブ・遅出OPE・遅出カテも自動で拾う。</div>';
  S += '<div class="d-h2">checklist の mine を「担当なし」で反転させた理由</div>';
  S += '<div class="d-p">オペ/カテ担当を持つ人にとって、その日の共通業務チェックリストは自分の主業務ではない。逆にフリー・機器管理・担当なしの人にとっては、チェックリストの実施こそがその日の担当業務になる、という実際の運用に合わせた。「自分だけ」を押したとき、担当のある人には自分の症例、担当のない人には共通業務が出るようにするための分岐で、症例行に自分の名前が無くても担当枠さえ持っていればope/cathが自分ごとになる点とセットで理解する必要がある。</div>';
  S += '<div class="d-h2">_cbarInputFocused をフラグではなく毎回 activeElement から求め直す理由</div>';
  S += '<div class="d-p">元々は <span class="d-code">focusin</span>/<span class="d-code">focusout</span> リスナーだけでフラグを管理していたが、<span class="d-code">renderPage()</span> が <span class="d-code">#main</span> を丸ごと差し替えるため、入力欄にフォーカス中に再描画が走るとフォーカス中の要素がDOMごと消え、<span class="d-code">focusout</span> が発火しない。するとフラグが <span class="d-code">true</span> のまま固まり、リロードするまで消し込みバーが二度と出なくなる（実機フィードバックの「バーが表示されない人がいる」の原因）。<span class="d-code">updateCloseBar(ds)</span> の冒頭で <span class="d-code">document.activeElement</span> の実態から毎回上書きし直す自己修復に変えた。</div>';
  S += '<div class="d-h2">.cbar の z-index を150→250に上げた理由</div>';
  S += '<div class="d-p">スマホの全画面サイドバー（<span class="d-code">.sb</span>=200）や担当表パネル（<span class="d-code">#pane-assign</span>=201）より <span class="d-code">.cbar</span>（当時150）の方が下にあり、サイドバーを開くとその裏に完全に隠れていた（実機フィードバックの「出たり出なかったりする」の原因）。<span class="d-code">.tb</span>（300）・<span class="d-code">.ov</span>（400）より下、サイドバー/全画面パネルより上という階層に収めた。</div>';
  S += '<div class="d-h2">syncCbarInset の上限を120pxから分離した理由</div>';
  S += '<div class="d-p">実測した下端インセットを120px超で一律0（補正なし）に捨てていたが、ナビゲーションバー＋ブラウザUIが厚い端末では平常時でもこれを超え、バーがナビゲーションバーの裏に沈んでいた。キーボード表示（200px超）と単に厚いUI（120〜200px）を分け、後者は160pxで捨てずにクランプするよう変更した。</div>';
  S += '<div class="d-h2">スケジュールをサイドバータブからヘッダーボタン＋モーダルへ変更した理由</div>';
  S += '<div class="d-p">サイドバーのタブに置いていると活用されないというフィードバックを受け、既に同じ変更を済ませていた掲示板（<span class="d-code">openBoardPanel</span>/<span class="d-code">closeBoardPanel</span>）と同じ <span class="d-code">.ov</span>/<span class="d-code">.hd</span> パターンに変換した。<span class="d-code">#pane-sched</span> は元々 <span class="d-code">.sb</span>（サイドバー）の内側にあり、スマホで <span class="d-code">.sb</span> の <span class="d-code">transform:translateX(-100%)</span> に巻き込まれて真っ白になる不具合を避ける防御コードが <span class="d-code">openPage</span>/<span class="d-code">togSB</span>/<span class="d-code">swTab</span> の複数箇所に積み重なっていたが、モーダル化によりその防御コードごと削除できた。中身の要素id（<span class="d-code">#sched-title</span>/<span class="d-code">#sched-tools</span>/<span class="d-code">#sched-body</span>）はそのまま移設しているため <span class="d-code">renderSched()</span> は無改造で動く。ボタンを1つ増やすため、クリック不可の飾りだった歯車（<span class="d-code">.pi</span>）も削除してスペースを確保した。320pxではラベル付きの3ボタンが折り返すため、専用のブレークポイント（360px）でラベルを畳む対応を追加した。</div>';

  // デフォルトデータ
  S += '<div class="d-h1">デフォルトデータ</div>';
  S += '<div class="d-pre">スタッフ・PHS：既定値は空（公開コードに実名・内線を載せない）。本番の名簿・内線は Firebase の /data/stf・/data/phs が正本。\nプレビューモード（?preview=1/2）だけ架空の5名・内線3件を DEF_STF / DEF_PHS に入れる</div>';

  // ダウンロードボタン
  S += '<div class="d-h1">引き継ぎファイルのダウンロード</div>';
  S += '<div class="d-p" style="margin-bottom:10px">新しいチャットに引き継ぐときは、このMDファイルと index.html を一緒に添付してください。</div>';
  S += '<button onclick="downloadDevMd()" style="display:flex;align-items:center;gap:8px;background:var(--ac);color:var(--on-ac);border:none;border-radius:var(--rs);padding:10px 18px;font-size:13px;font-weight:700;cursor:pointer">' + ico('download', 14) + ' 引き継ぎ資料.md をダウンロード</button>';

  el.innerHTML = S;
}

function downloadDevMd() {
  var lines = [
    '# 分院CE連絡表アプリ — 引き継ぎ資料',
    '',
    '## 新しいチャットでの使い方',
    '```',
    'このファイルと index.html を添付して以下のように依頼してください：',
    '「引き継ぎ資料の通りのアプリです。index.htmlを添付します。〇〇を修正/追加してください」',
    '```',
    '',
    '---',
    '',
    '## システム概要',
    '臨床工学技士（CE）部門向けの日次連絡表Webアプリ。単一HTMLファイル完結。',
    '',
    '| 項目 | 内容 |',
    '|---|---|',
    '| ホスティング | GitHub Pages（無料） |',
    '| DB | Firebase Realtime Database |',
    '| DBパス | /data（本体）/board /backups /backup_meta /recent_backup /logs /admins /users /userPerms |',
    '| ストレージ | Firebase Storage（画像・動画）|',
    '| 認証 | Firebase Authentication（メール+パスワード）|',
    '| 管理者判定 | Firebase /admins/{uid}: true（アプリ内 管理者設定タブからも付与可）|',
    '| localStorageキー | ce2（本体）/ ce2_autobk（PC自動BK5件）/ ce2_boardread（掲示板既読）/ ce2_lastfbsnap（最終FBスナップ日）|',
    '| プレビューモード | ?preview=1 → 管理者 / ?preview=2 → 一般ユーザーでローカル動作確認 |',
    '',
    '---',
    '',
    '## 重要バグ修正履歴（必読）',
    '',
    '### saveD()のパス修正',
    '- 旧: `fbDB.ref(\'/\').set(D)` → データが全上書きされ他スタッフの変更が消えるバグ',
    '- 修正: `fbDB.ref(\'/data\').set(D)` → /data/配下のみ書き込む（正しい動作）',
    '',
    '### onAuthStateChanged重複リスナー修正',
    '- トークン更新（約1時間ごと）のたびに/dataリスナーが積み重なりリセットが起きていた',
    '- `dataListenerOn` フラグで最初の1回だけリスナーを設定するよう修正',
    '- isAdmin確定後にのみUIを更新するよう修正',
    '',
    '---',
    '',
    '## データ構造（Firebase /data/）',
    '```',
    'D = {',
    '  pages: { \'YYYY-MM-DD\': {',
    '    duties:     {ope, ope_sub, cath, ward, device, cath_sub},',
    '    phsNums:    {ope, ope_sub, ...},',
    '    dutyNotes:  {ope, ...},',
    '    dutyRoles:  {cath_sub: \'フリー\'},',
    '    dutyChecks: {ward:{HDプライミング:true}},',
    '    checks:     {0:true, 1:false, ...},',
    '    events:     [\'手動追加イベント名\'],',
    '    memos:      [{uid, name, isAdmin, text,',
    '                  media:[{type,name,url,storagePath,data}], ts}],',
    '    ops: {',
    '      ope_items:  [{sel, txt, time, timeTxt}],',
    '      cath_items: [{sel, txt, order}],',
    '      ope_note, cath_note, mw_n, mw_note,',
    '      psg_on, psg_off, psg_rest, psg_fusen',
    '    },',
    '    ocData: {staff, note, done, kind:\'dispatch\'|\'leftover\', startTime, endTime, nenkyu}',
    '  }},',
    '  stf, phs, dly, wd, lk, ope, cath,',
    '  shift: {\'YYYY-MM\': {\'氏名\': {1:{shift,oc}}}},',
    '  evts:  {\'YYYY-MM\': {1:[\'イベント名\']}},',
    '  manual: {\'業務名\': {text, media:[]}}',
    '}',
    '```',
    '',
    '## イベントデータの2系統',
    '- `D.pages[ds].events` — 手動追加イベント（addEvtPrompt）',
    '- `D.evts[ym][day]` — Excelインポートイベント（parseShiftSheet）',
    '- 両方が連絡表ページに表示される',
    '',
    '---',
    '',
    '## DUTIES定義（表示順・変更禁止）',
    '```js',
    'var DUTIES = [',
    '  {id:\'ope\',     icon:\'🔪\', label:\'OPE担当\',  cls:\'dc-o\'},',
    '  {id:\'ope_sub\', icon:\'🩺\', label:\'OPEサブ\',  cls:\'dc-os\'},',
    '  {id:\'cath\',    icon:\'🫀\', label:\'カテ担当\', cls:\'dc-c\'},',
    '  {id:\'ward\',    icon:\'🏥\', label:\'病棟外回り\', cls:\'dc-w\',',
    '   checks:[\'HDプライミング\',\'PSG取り外し\']},',
    '  {id:\'device\',  icon:\'⚙\', label:\'機器管理\',  cls:\'dc-dv\',',
    '   checks:[\'HDプライミング\',\'PSG取り外し\']},',
    '  {id:\'cath_sub\',icon:\'💉\', label:\'フリー\',    cls:\'dc-cs\',',
    '   freeRole:true, checks:[\'HDプライミング\',\'PSG取り外し\']}',
    '];',
    '// poolAssignの順序もこれに合わせること：',
    '// [\'ope\',\'ope_sub\',\'cath\',\'ward\',\'device\',\'cath_sub\']',
    '```',
    '',
    '---',
    '',
    '## ロック設定（LOCK_DEFS）',
    '| id | 説明 | 注意 |',
    '|---|---|---|',
    '| duty | 担当割り当て（OC担当も連動） | |',
    '| phs | PHS番号 | |',
    '| ops | 業務内容 | |',
    '| dm | 共通業務マスタ | |',
    '| wm | 曜日別業務マスタ | |',
    '| sm | スタッフマスタ | |',
    '| cl | チェックリスト | |',
    '| memo | 申し送り | |',
    '| pg | 連絡表の生成・削除 | |',
    '| show_phs | PHS番号欄の表示 | **逆ロジック**：true=非表示 |',
    '',
    '---',
    '',
    '## Excelインポート仕様（新旧両形式対応）',
    '',
    '### 新形式（2026年度分院勤務表_.xlsx）',
    '- 行2(idx1)col2: datetime → 年月取得',
    '- 行3(idx2): col3,5,7...に整数1〜31（2列刻み）',
    '- 行4(idx3): 曜日行',
    '- 行5(idx4): イベント行（固定）',
    '- 行6(idx5)〜: 職員番号行→氏名行の2行ペア',
    '',
    '### 旧形式',
    '- Excelシリアル値が20件以上並ぶ行を自動検索',
    '',
    '### CE/OC判定',
    '- CE: 氏名行のシフト列 === \'CE\'（完全一致）',
    '- OC: 職員番号行のシフト列 === \'OC\'（完全一致、OC×除外）',
    '',
    '---',
    '',
    '## Firebase設定',
    '```js',
    'var FB_CFG = {',
    '  apiKey: "AIzaSyA3-4YOQxnnlEXtMZXfoAtHUs_ZN3DtG6k",',
    '  authDomain: "torabunce-ce814.firebaseapp.com",',
    '  databaseURL: "https://torabunce-ce814-default-rtdb.asia-southeast1.firebasedatabase.app",',
    '  projectId: "torabunce-ce814",',
    '  storageBucket: "torabunce-ce814.firebasestorage.app",',
    '  messagingSenderId: "187211496263",',
    '  appId: "1:187211496263:web:7d902d76cbb710ed0a6a62",',
　　 '  measurementId: "G-XHFGNSWNK7"',
    '};',
    '// FB_ON = !apiKey.includes("YOUR_") が true → Firebase有効',
    '// 書き込み: fbDB.ref(\'/data\').set(D)  ← /data/配下のみ',
    '// ログ:     fbDB.ref(\'/logs\').push(...)  ← /logs/配下',
    '// 管理者:   fbDB.ref(\'/admins/{uid}\'): true',
    '```',
    '',
    '## セキュリティルール（DB・最新版／掲示板・バックアップ・ユーザー管理対応）',
    '```',
    LATEST_DB_RULES,
    '```',
    '',
    '## セキュリティルール（Storage）',
    "```",
    LATEST_STORAGE_RULES,
    '```',
    '',
    '---',
    '',
    '## 主要関数一覧',
    '| 関数 | 役割 |',
    '|---|---|',
    '| init() | 初期化。isPreviewフラグでfbInitをスキップ |',
    '| fbInit() | Firebase Auth監視・dataListenerOnフラグで重複防止 |',
    '| saveD() | fbDB.ref(\'/data\').set(D)で保存（/data/配下のみ） |',
    '| renderPage(ds) | 連絡表全体描画 |',
    '| buildDG(ds,dat,locked) | 担当グリッド＋D&D |',
    '| buildOPS(ds,dat,locked) | オペ/カテ/6MW/PSGカード（3階層マスタ対応） |',
    '| buildCL(ds,dat,wtl,all,locked) | チェックリスト |',
    '| poolAssign(ds,name) | タップ割り当て（DUTIES順） |',
    '| plMove/plOffer/plAccept/plResync | 人員配置台帳（dat.placement）の移動・提供・受け取り・勤務表再取込 |',
    '| parseShiftSheet(wb,fileName) | Excel→CE/OC/イベント抽出 |',
    '| togLk(id,v) | ロック設定（show_phsは逆ロジック） |',
    '| compressImage(file,cb) | Canvas圧縮（800px/JPEG55%） |',
    '| uploadToStorage(path,dataUrl,cb) | Storage upload |',
    '| checkAndDeleteOldData(force) | 自動削除 |',
    '| openPage(ds) | 日付選択（スマホ時サイドバー自動クローズ） |',
    '| swTab(t) | タブ切り替え（資料系はdocsサブメニュー経由） |',
    '| doLogin() | ログイン（FB_ONチェック・ボタン状態制御付き） |',
    '',
    '---',
    '',
    '## 既知の仕様・注意事項',
    '| 事項 | 詳細 |',
    '|---|---|',
    '| show_phs逆ロジック | D.lk.show_phs===true で非表示 |',
    '| OC担当ロック連動 | dutyロック時はOCのselect/inputもdisabled |',
    '| saveD()パス | /data/ 配下のみ。/ ルートには書かない |',
    '| dataListenerOn | /dataリスナーは最初の1回だけ設定 |',
    '| スマホ日付タップ | openPage()でサイドバー自動クローズ |',
    '| Node.js構文チェック | 絵文字・CSS var()で誤検知あり。ブラウザでは正常 |',
    '',
    '---',
    '',
    '## バージョンアップ手順',
    '```',
    '1. 修正済み index.html を受け取る',
    '2. GitHub リポジトリ → index.html を選択',
    '3. 鉛筆アイコン（Edit）→ Upload files で上書き',
    '4. Commit changes → 数分でGitHub Pagesに反映',
    '',
    '※ Firebaseのデータは消えない',
    '※ データ構造を大きく変える場合は事前確認',
    '```',
  ];

  var md = lines.join('\n');
  var blob = new Blob([md], {type: 'text/markdown;charset=utf-8'});
  var url  = URL.createObjectURL(blob);
  var a    = document.createElement('a');
  a.href     = url;
  a.download = '分院CE連絡表_引き継ぎ資料.md';
  document.body.appendChild(a);
  a.click();
  setTimeout(function(){ document.body.removeChild(a); URL.revokeObjectURL(url); }, 1000);
}
