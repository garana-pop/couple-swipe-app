# Kotaeai v1.0.1 クローズドテスト アップデート作業手順書

- **実施予定日**: 2026年12月3日（木）
- **対象バージョン**: `1.0.1`（`versionCode: 9`）
- **対象 Git コミット**: `93c8685` + UI改修（ハート廃止・メニュー＆バッジ配色統一 ※ローカル変更を含むビルド）
- **位置づけ**: 14日間クローズドテスト中の **第1回アップデート**（安定性・課金同期不具合修正・UI/UX改善）

---

## 1. 事前確認：ビルドファイルとサーバー状態　【完了☑】

### アップロード対象の `.aab` ファイル（ローカル保管場所）
```text
C:\Dev\couple-swipe-app\builds\android\kotaeai-v1.0.1-vc9-da591577.aab
```
- **ファイルサイズ目安**: 約 `59.4 MB`（`59,397,084` バイト）
- **バージョン情報**: `versionName: 1.0.1` / `versionCode: 9`
- **注意**: 同じフォルダに残っている `C:\Dev\couple-swipe-app\builds\android\kotaeai-v1.0.1-vc8-2f7b2476.aab` は**旧ビルド（vc8）**です。誤ってアップロードしないでください。

### EAS クラウド上のバックアップ（万一ローカルで見つからない場合）
- **`.aab` ダウンロード URL**: https://expo.dev/artifacts/eas/qEeOjayIA072yr2IXdCSXkYK3cxJIB8DQUWV26rdCSg.aab
- **EAS ビルドログ**: https://expo.dev/accounts/garana_katugen/projects/couple-swipe-app/builds/da591577-1c95-408e-85ee-197ff48f7e6b

### バックエンド（Supabase）の状態
- [x] DB マイグレーション `20261129000000_subscription_renewal_grace_buffer.sql` 本番適用済み（2026/11/29）
- [x] Edge Function `sync-subscription` v5 本番デプロイ済み（2026/11/29）
- **12/3 当日のサーバー側作業は不要です。** Google Play Console への `.aab` アップロードと審査提出のみで完了します。

---

## 2. 12/3 当日の作業手順（Google Play Console）　【完了☑】

### Step 1: Google Play Console でクローズドテストのリリース画面を開く
1. [Google Play Console](https://play.google.com/console/u/1/developers/6018247349959212303/home) にログインし、**Kotaeai（コタエアイ）** を開く。
2. 左メニューの **「テスト ＞ クローズドテスト」** を開く。
3. 実施中のクローズドテストトラックの **「トラックを管理」** をクリック。
4. 右上の **「新しいリリースを作成」** をクリック。

### Step 2: `.aab` ファイルをアップロードする
1. **「App Bundle」** 欄に、以下のファイルをドラッグ＆ドロップ（または「アップロード」から選択）：
   ```text
   C:\Dev\couple-swipe-app\builds\android\kotaeai-v1.0.1-vc9-da591577.aab
   ```
2. アップロード完了後、以下が表示されていることを確認：
   - **バージョンコード**: `9`
   - **バージョン名**: `1.0.1`
   - **API レベル / 署名**: エラーなし

### Step 3: リリース名とリリースノートを入力する
1. **リリース名**: `9 (1.0.1)`（自動入力のままでOK。変更する場合は `1.0.1 (9)`）
2. **リリースノート**: 下の「3. Google Play リリースノート（全8言語一括コピペ用）」の枠内をそのままコピーして貼り付ける。
   - Google Play Console は `<ja-JP>...</ja-JP>` 形式の XML タグを貼り付けると、8言語分を一括認識します。
   - もし言語ごとにタブが分かれている場合は、下の個別ブロックを対応する言語欄に貼り付けてください（全言語 500 文字以内に収めています）。

### Step 4: 審査に送信する
1. 画面右下の **「次へ」** をクリック。
2. 警告やエラーがないか確認し、**「保存」** → **「公開の概要に移動」** をクリック。
3. **「審査に送信」** をクリックして完了！
4. 念のためクローズドテストの **オプトイン済みテスター数が 12 名以上** 維持されていることも確認しておく。

---

## 3. Google Play リリースノート（コピペ用）　【完了☑】

### 全8言語一括貼り付け用（XML タグ形式・各言語 500 文字以内）

```xml
<ja-JP>
v1.0.1 の主な改善・修正内容：
・ペア連携前に3問の操作感と結果プレビューを試せる「お試しスワイプ体験」を追加
・AI相性レポートの点数表記を廃止し、4種類のポジティブな関係性スタイル表記に変更
・ハート記号を廃止し、メニューアイコンや状態バッジも落ち着いた配色に統一
・通知・アカウント設定画面を折りたたみ形式にし、見やすさを改善
・定期購入の自動更新時に過去日がロックされる不具合を修正し、再接続や自動更新など安定性を強化
</ja-JP>
<en-US>
What's new in v1.0.1:
- Added a 3-question Demo Swipe mode before pairing
- Replaced numeric AI report scores with 4 positive relationship style labels
- Refined UI with a calmer palette for menu icons and status badges, and unified brand symbols
- Made Settings sections collapsible for a cleaner layout
- Fixed temporary past-day locks during subscription renewals and improved overall stability
</en-US>
<fr-FR>
Nouveautés v1.0.1 :
- Mode essai (3 questions) avant de créer un duo
- Remplacement des notes du rapport IA par 4 styles relationnels positifs
- Design affiné : palette sobre pour le menu et les badges, symboles harmonisés
- Sections des paramètres repliables pour plus de lisibilité
- Correction du verrouillage des jours passés au renouvellement et stabilité renforcée
</fr-FR>
<ko-KR>
v1.0.1 주요 업데이트:
- 페어 연결 전 3문항을 미리 체험할 수 있는 '체험 스와이프' 추가
- AI 궁합 리포트 점수를 4가지 긍정적인 관계 스타일 표기로 변경
- 하트 기호를 없애고 메뉴 아이콘과 상태 배지를 차분한 톤으로 통일
- 알림·계정 설정 화면을 접이식 카드로 개선
- 구독 갱신 시 지난 미답변 날짜 잠김 오류 수정 및 안정성 강화
</ko-KR>
<ru-RU>
Новое в v1.0.1:
- Пробный режим (3 вопроса) до создания пары
- В ИИ-отчёте вместо баллов теперь 4 позитивных стиля отношений
- Обновлён дизайн: убраны сердечки, иконки меню и бейджи в единой спокойной палитре
- Сворачиваемые разделы настроек для удобного просмотра
- Исправлена блокировка прошлых дней при продлении подписки и повышена стабильность
</ru-RU>
<th-TH>
อัปเดตใหม่ใน v1.0.1:
- เพิ่มโหมดทดลองปัด 3 คำถามก่อนจับคู่
- เปลี่ยนคะแนนรายงาน AI เป็นสไตล์ความสัมพันธ์เชิงบวก 4 แบบ
- ปรับดีไซน์คุมโทนเรียบหรู เลิกใช้ไอคอนหัวใจและปรับสีเมนูกับป้ายสถานะให้สบายตา
- ปรับหน้าตั้งค่าให้พับเก็บแต่ละหมวดหมู่ได้
- แก้ไขปัญหาวันย้อนหลังถูกล็อกช่วงต่ออายุสมาชิกและเพิ่มความเสถียรของแอป
</th-TH>
<zh-CN>
v1.0.1 更新内容：
- 新增配对前可试玩 3 道题的「体验滑动问答」模式
- 将 AI 契合度报告分数改为 4 种温和正向的关系风格标签
- 优化视觉设计：移除爱心符号，统一菜单图标与状态标签为柔和沉稳配色
- 优化通知与账号设置页，改为默认折叠卡片更易读
- 修复订阅续费期间往日题目短暂锁定的问题并提升整体稳定性
</zh-CN>
<zh-TW>
v1.0.1 更新內容：
- 新增配對前可試玩 3 道題的「體驗滑動問答」模式
- 將 AI 契合度報告分數改為 4 種溫和正向的關係風格標籤
- 優化視覺設計：移除愛心符號，統一選單圖示與狀態標籤為柔和沉穩配色
- 優化通知與帳號設定頁，改為預設摺疊卡片更易讀
- 修正訂閱續訂期間過往題目短暫鎖定的問題並提升整體穩定性
</zh-TW>
```

> **補足**: Play Console 上でタイ語の言語タグが `<th-TH>` ではなく `<th>` として表示される場合は、`<th-TH>` / `</th-TH>` を `<th>` / `</th>` に書き換えてください。

---

## 4. 審査通過・配信後の確認チェックリスト　【完了☑】

Play Console で「公開済み（クローズドテスト）」になったら、実機で Play ストアから `v1.0.1` へ更新して以下を確認します：

- [ ] **UIデザイン刷新**: アプリ全体でハート表示がなくなり、ホームのペアアバターが重なり表示に、メニューアイコン（ペア解除・アカウント削除以外）と「今日の3問」ステータスバッジが落ち着いたニュートラル配色になっている
- [ ] **設定画面**: 4つの枠がすべて閉じた状態でスッキリ表示され、タップで開閉できる
- [ ] **AI相性レポート**: 詳細カード・アーカイブの両方が点数ではなく関係性スタイル名（`シンクロ型` / `調和バランス型` / `補い合い型` / `発見・刺激型`）で表示される
- [ ] **課金＆カレンダー過去日**: 課金状態でカレンダーから過去の未回答日をタップしてそのまま回答画面へ進める
- [ ] **未ペアのお試しスワイプ**（別端末や未ペアアカウントがある場合）: ホームから「まずはお試しスワイプ」で3問スワイプ → サンプル結果プレビューが表示される
- [ ] **画面下部の余白**: Android のナビゲーションバーとボタン／スワイプ下選択肢が被らない
- [ ] **復帰更新・通知**: バックグラウンド復帰で最新データに更新される

---

## 5. テスター向けアップデート案内文（コピペ用）　【完了☑】

アップデート配信後にテスターへ一言送ると、更新＆アクティブ利用（審査で重視されるエンゲージメント）が促せます：

```text
【Kotaeai クローズドテスト アップデート（v1.0.1）のお知らせ】
いつもテストにご協力いただきありがとうございます！
いただいたご意見や検証結果をもとに、最新バージョン（v1.0.1）を配信しました。

■ 主なアップデート内容
・1人でも3問試せる「お試しスワイプ体験」を追加（ペア未連携のまま操作感を体験できます）
・AI相性レポートを点数表示から、4タイプの関係性スタイル表示にリニューアル
・アイコンや配色を見直し、画面全体をより落ち着いた見やすいデザインに改善
・設定画面を項目ごとに開閉できるようにして、すっきり見やすく整理
・プレミアム機能の更新時の不具合や、通信エラーからの再接続・画面下の押しやすさなど動作の安定性を改善

■ アップデート方法
Google Play ストアで「Kotaeai」を開き、「更新」ボタンをタップしてください。
（※配信の反映まで少し時間がかかる場合があります。表示されないときは時間をおいて再度ご確認ください）

お時間のあるときに更新してアプリを少し触ってみていただけると嬉しいです！
使いにくい点や気になったことがあれば、些細なことでもいつでも教えてください。
引き続きよろしくお願いいたします！
```

---

## 6. 本番アクセス申請アンケート用の記録メモ（14日間テスト完了後に転記）

本番アクセス申請時の **「クローズドテスト中にどのような変更・改善を行ったか」** の設問へそのまま使える記録です：

- **日本語メモ**:
  > クローズドテスト中に v1.0.1（versionCode 9）を配信しました。初期テストでのフィードバックと検証をもとに、(1) 定期購入の自動更新タイミングにおけるサーバー同期遅延で過去日回答が一時ロックされる不具合をクライアント・Edge Function・DB の3層で修正、(2) AI相性レポートの点数表記が関係性に角を立てる懸念を解消するため4段階のポジティブな関係性スタイル表記へ変更、(3) 設定画面の情報過多を改善するため全セクションを折りたたみアコーディオン化、(4) ペア未連携でも体験できる3問お試しスワイプを追加、(5) ハート記号を全廃してブランドモチーフへ統一し、メニューアイコンや状態バッジも落ち着いたニュートラル配色へ洗練、(6) 通信エラー時の再接続ボタン・フォアグラウンド復帰時の自動同期・通知コールドスタート遷移・Android Edge-to-Edge 余白対応など安定性を強化しました。
- **English note**:
  > During closed testing, we released v1.0.1 (versionCode 9) based on tester feedback and QA findings: (1) fixed a subscription renewal webhook lag issue that temporarily locked past-day catch-up quizzes across the app, Edge Function, and database; (2) replaced numeric compatibility scores in AI reports with 4 positive relationship style labels to provide a warmer user experience; (3) redesigned the Settings screen with collapsible cards to reduce visual clutter; (4) added a 3-question Demo Swipe mode for unpaired users; (5) refined the visual design by removing heart symbols in favor of brand-consistent motifs and unifying menu icons and status badges into a calm neutral palette; and (6) improved stability with offline reconnect retry, automatic foreground refresh, cold-start notification deep linking, and Android Edge-to-Edge safe-area handling.
