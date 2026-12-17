# Android エミュレータ操作＆プロモ動画素材撮影ガイド

Kotaeai（コタエアイ）のプロモーション動画（[Kotaeai 紹介動画 制作ガイド＆構成案.md](./Kotaeai%20紹介動画%20制作ガイド＆構成案.md)）の素材を、**Windows 上の Android エミュレータ**でクリーンかつ高画質に撮影するための手順書です。

---

## 1. 現在の環境構成

この PC にはすでに以下がセットアップ済みです。

| 項目 | パス / 値 |
| :--- | :--- |
| Android SDK | `C:\Users\wakam\AppData\Local\Android\Sdk` |
| ADB | `C:\Users\wakam\AppData\Local\Android\Sdk\platform-tools\adb.exe` |
| Emulator | `C:\Users\wakam\AppData\Local\Android\Sdk\emulator\emulator.exe` |
| Android CLI | `C:\Users\wakam\AppData\AndroidCLI\android.exe` |
| 作成済み AVD | `medium_phone` |
| 録画素材の保存先 | `promo-assets/clips/` |

---

## 2. Android エミュレータの起動・終了方法

### 方法 A：PowerShell から起動する（おすすめ・最速）

```powershell
# 1. 利用可能な AVD 一覧を確認
& "$env:LOCALAPPDATA\Android\Sdk\emulator\emulator.exe" -list-avds

# 2. エミュレータを起動（別ウィンドウで起動します）
Start-Process "$env:LOCALAPPDATA\Android\Sdk\emulator\emulator.exe" -ArgumentList "-avd medium_phone -no-snapshot-load"
```

> **Tip**: 前回の状態を残したまま素早く再開したい場合は `-no-snapshot-load` を外してください。画面描画が不安定なときは `-no-snapshot-load`（コールドブート）を使うと安定します。

### 方法 B：Android Studio から起動する

1. Android Studio を開く
2. **Device Manager**（スマホアイコン）を開く
3. `medium_phone` の **▶（起動）** ボタンをクリック

### 接続確認・終了

```powershell
# 起動中のエミュレータを確認（emulator-5554 device のように表示されれば OK）
adb devices

# エミュレータを安全に終了する
adb emu kill
```

---

## 3. Kotaeai アプリをエミュレータで起動する

撮影スタジオ（Promo Mode）は **開発ビルド（`__DEV__`）または `EXPO_PUBLIC_PROMO_MODE=1` 指定時のみ有効** で、本番ストア版には一切含まれません。

### パターン ①：開発サーバー（Metro）で起動する（最も柔軟・編集が即反映）

エミュレータを起動した状態で、プロジェクトルート（`c:\Dev\couple-swipe-app`）から以下を実行します。

```powershell
# 通常の Expo 開発サーバーを起動し、Android エミュレータで開く
npx expo start --android
```

* ネイティブモジュール（ウィジェット等）も含めて完全に再現したい場合は、初回のみ開発ビルドを作成します：
  ```powershell
  npx expo run:android
  ```
* すでに EAS の development / preview APK を入れたい場合：
  ```powershell
  adb install -r .\builds\android\kotaeai-v1.0.3-vc11-preview-b23a3050.apk
  ```
  > ※ `preview` APK は `__DEV__ === false` のため、撮影スタジオを使う場合は `npx expo start --android`（開発モード）または `EXPO_PUBLIC_PROMO_MODE=1` を付けてビルドした開発クライアントを使用してください。

### エミュレータ操作の便利ショートカット

| 操作 | ショートカット / 手順 |
| :--- | :--- |
| Expo 開発メニューを開く | `Ctrl + M`（または `adb shell input keyevent 82`） |
| リロード（JS 再読み込み） | 開発メニュー → Reload（またはターミナルで `r`） |
| 戻る（Back） | `Esc` またはエミュレータ右側ツールの戻るボタン |
| ホームに戻る | `Ctrl + H` |
| スワイプ操作 | マウス左ドラッグでそのまま上下左右にスワイプ可能 |

---

## 4. 撮影前の「仕込み」（画面をプロ品質に整える）

### ① ステータスバーを綺麗に統一する（Android Demo Mode）

時刻を `21:00`、バッテリー `100%`、Wi-Fi フル表示、通知アイコン非表示に一発で揃えられます。

```powershell
# Demo Mode を許可して有効化
adb shell settings put global sysui_demo_allowed 1
adb shell am broadcast -a com.android.systemui.demo -e command enter

# 時刻を 21:00 に固定
adb shell am broadcast -a com.android.systemui.demo -e command clock -e hhmm 2100

# バッテリー 100%・充電アイコンなし
adb shell am broadcast -a com.android.systemui.demo -e command battery -e level 100 -e plugged false

# Wi-Fi フル・電波フル
adb shell am broadcast -a com.android.systemui.demo -e command network -e wifi show -e level 4
adb shell am broadcast -a com.android.systemui.demo -e command network -e mobile show -e datatype none -e level 4

# 余計な通知アイコンを非表示
adb shell am broadcast -a com.android.systemui.demo -e command notifications -e visible false
```

撮影終了後に通常表示へ戻すコマンド：

```powershell
adb shell am broadcast -a com.android.systemui.demo -e command exit
```

### ② タップ位置（白い丸ポインター）の表示 ON / OFF

スワイプ操作をわかりやすく見せたいときは ON、画面を完全にスッキリさせたいときは OFF にします。

```powershell
# タップ位置を表示（ON）
adb shell settings put system show_touches 1

# タップ位置を非表示（OFF）
adb shell settings put system show_touches 0
```

### ③ 【重要】アプリロックは必ず OFF にする

Kotaeai の生体認証アプリロックが ON の場合、Android の `FLAG_SECURE` が有効化され **録画映像が真っ黒** になります。撮影前にアプリ内の「設定」からアプリロックを OFF にしてください。

---

## 5. 画面録画・スクリーンショットの撮り方

### 方法 A：ADB `screenrecord`（最も安定・劣化なしの MP4）

```powershell
# 1. エミュレータ内で録画開始（最大 180 秒 / 高ビットレート 12Mbps）
#    録画を止めたいときは PowerShell で Ctrl + C を押す
adb shell screenrecord --bit-rate 12000000 /sdcard/promo_clip.mp4

# 2. 録画停止後、PC の promo-assets/clips/ へ取り出す
adb pull /sdcard/promo_clip.mp4 .\promo-assets\clips\clip_01.mp4

# 3. エミュレータ内の一時ファイルを削除
adb shell rm /sdcard/promo_clip.mp4
```

### 方法 B：エミュレータ標準の録画機能（GUI で簡単）

1. エミュレータ右側のツールバー最下部 `...`（Extended Controls）をクリック
2. 左メニューから **Record and Playback** を選択
3. **Start Recording** → 操作 → **Stop Recording**
4. フォーマットを **MP4** にして `promo-assets\clips\` に保存

### 方法 C：OBS Studio で 60fps 録画（長時間・音声付き・モックアップ合成向け）

* OBS のソースに「ウィンドウキャプチャ」を追加し、`Android Emulator - medium_phone:5554` を選択します。
* 録画設定を `1080x1920`（または `1920x1080`）・`60fps`・`MP4` にすると、スワイプや木のアニメーションを最も滑らかに収録できます。

### スクリーンショットを 1 コマンドで保存する

```powershell
adb exec-out screencap -p > .\promo-assets\clips\shot_01.png
```

---

## 6. 撮影スタジオ（Promo Mode）の使い方

撮影素材を集めるときだけ使える **専用コントロールパネル** をアプリに組み込んでいます。
本番リリースビルドには一切表示・動作せず、撮影モード中は Supabase へデータを書き込みません。

### 開き方（録画画面に余計なボタンは出ません）

1. **ホーム画面左上（またはヘッダー）の `Kotaeai` ロゴを長押し（約0.6秒）**
2. または **設定画面の一番下にある「撮影スタジオ（Promo Mode）」** をタップ

パネル上部の **「撮影モード：ON」** を切り替えることで、いつでも通常動作と撮影モードを行き来できます。

### 4つのタブでできること

#### 1. `木・成長` タブ
* **累計日数・成長ステージの即時変更**：`-10 / -1 / +1 / +10` ボタンや、`0日 / 7日 / 30日 / 50日 / 80日 / 100日 / 135日 / 210日` のワンタップ切替
* **木の種類（樹種）の指定**：`自動 / 広葉樹 / 桜 / 紅葉 / 冬木` を **1本目**・**2本目（101日以上）** それぞれ個別に指定可能
* **タイムラプス自動成長再生**：
  * 成長区間（例：`0→100日`、`0→135日（2本目出現）`、`85→135日（ズーム演出）`）を選択
  * 成長速度（`ゆっくり / 標準 / 高速 / 超高速`）を選択
  * 開始ディレイ（`2秒後 / 3秒後` など）を設定し、**「閉じてホームで自動成長を再生」** を押すとパネルが閉じてクリーンなホーム画面のまま自動で木が成長し、葉・花びらが舞います

#### 2. `カード質問` タブ
* **動画フック用プリセット**：紹介動画構成案にある3系統（休日・王道フック／価値観・コメント伸び系／もしも・妄想系）をワンタップで3問セット
* **各カードの自由編集**：1〜3問目のカテゴリー・質問文・上下左右の4択テキストをその場で書き換え可能
* **同梱質問からの差し替え**：キーワード検索して既存の質問を好きなスロットへ差し替え可能
* **何度でも撮り直し**：**「回答をリセットしてクイズ画面へ」** を押せば、スワイプ撮影を何度でもやり直せます（Supabase には保存されません）

#### 3. `ロック・演出` タブ
* **ワンタップ撮影シナリオ切替**：
  1. `① スワイプ前（未回答）→ クイズ画面`
  2. `② 秘密ロック（相手待ち🔒）→ 待機画面`
  3. `③ 結果（あえて不一致・おすすめ）→ 結果画面`
  4. `④ 結果（100%一致）→ 結果画面`
* **擬似プッシュ通知 → 秘密ロック解除演出**：
  * **「待機画面へ → 2.5秒後に通知バナーを表示」** を押すと、待機画面（鍵マーク🔒）の状態で 2.5 秒後に上から「みおさんが今日の3問に回答しました」通知バナーがスライドインします。
  * バナーをタップするとそのまま結果画面が開くため、**エミュレータ1台だけで「秘密ロック→通知→開封」のクライマックスを録画**できます。
* **パートナー回答の個別指定**：Q1〜Q3 ごとに相手の回答方向（↑↓←→）を自由に指定可能
* **各画面へクイック移動**：ホーム／クイズ／待機／結果／履歴／リキャップ／AI診断／二人の質問／設定へワンタップ遷移

#### 4. `課金・値` タブ
* **課金状態（プレミアム）の切替**：`実データ / 無料 / 有料(自分) / 有料(相手共有)` ＋ `月額 / 年額` を切り替え可能（実際の課金は発生しません）
* **ペア状態**：`ペア接続済み` と `QR招待待ち（QRコードモーダル撮影用）` を切替可能
* **表示名・連続日数**：自分とパートナーの名前（`はるき & みお` 等プリセットあり）や連続回答日数（`0〜100日連続`）を変更可能
* **撮影用デモデータ注入**：ON にすると、回答カレンダー・履歴・月間/年間リキャップ・AI相性診断レポート・二人の質問にリアルなデモデータが自動注入されます

---

## 7. 構成案カット別・最短撮影チェックリスト

| 撮影カット | 撮影スタジオでの準備手順 |
| :--- | :--- |
| **クリップ A：4方向スワイプ** | `カード質問` → プリセット選択 →「回答をリセットしてクイズ画面へ」→ 録画しながら3問スワイプ |
| **クリップ B：秘密ロック→通知→不一致結果** | `ロック・演出` →「待機画面へ → 2.5秒後に通知バナーを表示」→ 録画開始 → 通知バナーをタップして結果画面を開く |
| **クリップ C：ふたりの木タイムラプス** | `木・成長` → 1本目`広葉樹`・2本目`桜` → `0→135日`・速度`標準`・`2秒後開始` →「閉じてホームで自動成長を再生」→ 録画 |
| **クリップ D：カレンダー／リキャップ／AI診断／二人の質問** | `課金・値` → 課金`有料(自分)`・デモデータ注入`ON` → `ロック・演出` のクイック移動から各画面を順に録画 |
| **クリップ E：QR コード招待画面** | `課金・値` → ペア状態`QR招待待ち` → ホームで QR コードボタンをタップしてモーダルを録画 |
| **撮影終了後** | 撮影スタジオの **「撮影スタジオ設定をすべて初期化（OFF）」** を押し、ADB で Demo Mode を解除 |
