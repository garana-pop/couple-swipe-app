# 1. コンテキスト図（System Context Diagram）

Kotaeai（`couple-swipe-app`）を中心システムとして、利用するユーザー（アクター）および連携するすべての外部システムとの境界・やり取りを俯瞰する図です。

## システムコンテキスト図

```mermaid
flowchart TB
    User["ユーザー（本人：スマホ / Web）"]
    Partner["パートナー（ペア相手）"]
    Operator["運用者 / 開発者（質問追加・リリース・監視）"]

    subgraph SystemBoundary["対象システム境界"]
        App["Kotaeai アプリシステム（Expo RN クライアント + Supabase バックエンド）"]
    end

    GoogleAuth["Google OAuth（アカウント連携・機種変更復元）"]
    Stores["Google Play / App Store（サブスクリプション決済）"]
    RevenueCat["RevenueCat（課金管理・Webhook・REST API）"]
    Gemini["Google Gemini API（AI相性診断・振り返り生成）"]
    ExpoPush["Expo Push Service / FCM（回答完了プッシュ通知）"]
    GitHubPages["GitHub Pages / web-legal（規約・プライバシー・削除案内）"]
    GitHubActions["GitHub Actions（Keepalive・暗号化バックアップ・デプロイ）"]
    EAS["Expo EAS Build / Submit（ネイティブビルド・ストア提出）"]
    SNS["SNS / LINE 等（OS Share・クリップボード）"]

    User <-->|"回答・カレンダー・ペア連携・AI診断・設定"| App
    Partner <-->|"コード参加・回答・結果確認・課金共有"| App
    Operator -->|"extra_questions 投入・マイグレーション・監視"| App

    App <-->|"OAuth 2.0 / PKCE"| GoogleAuth
    User -->|"月額・年額購入 / 復元"| Stores
    Stores <-->|"レシート検証・定期更新通知"| RevenueCat
    App <-->|"SDK購入復元 / REST即時同期"| RevenueCat
    RevenueCat -->|"課金イベント Webhook"| App

    App <-->|"回答履歴・行動リズム送信 / JSONレポート受信"| Gemini
    App -->|"Expo Push Token 宛送信"| ExpoPush
    ExpoPush -->|"プッシュ通知配信"| Partner
    ExpoPush -->|"プッシュ通知配信"| User

    App -->|"外部ブラウザ表示"| GitHubPages
    App -->|"一致率カード・招待コード共有"| SNS

    GitHubActions -->|"5日ごとKeepalive / 週次DBダンプ"| App
    GitHubActions -->|"法務HTML自動デプロイ"| GitHubPages
    Operator -->|"APK / AAB ビルド・提出"| EAS
```

---

## 外部システム・アクターとのインタフェース一覧

| 対象 | 種別 | 通信方向 | プロトコル / 連携手段 | 主な用途・データ |
|---|---|---|---|---|
| **ユーザー / パートナー** | アクター | 双方向 | モバイルアプリ（Android/iOS）・Web | 匿名開始、ペア連携、1日3問4択スワイプ回答、結果確認、カレンダー遡り回答、AI診断閲覧、通知・アカウント設定 |
| **運用者 / 開発者** | アクター | 入力 | Supabase SQL Editor / CLI / EAS CLI | 追加質問（`extra_questions`）配信、DBマイグレーション、使用量監視、ストアビルド・配信 |
| **Google OAuth** | 外部認証 | 双方向 | OAuth 2.0 + PKCE (`couple-swipe-app://auth/callback`) | 匿名アカウントの Google 永続化（`linkIdentity`）、機種変更時の既存アカウント復元（`signInWithOAuth`） |
| **Google Play / App Store** | 外部決済 | 双方向 | ネイティブストア課金（`react-native-purchases` 経由） | 「ふたりプレミアム」月額・年額プランの課金決済・購入復元・解約管理画面遷移 |
| **RevenueCat** | 課金基盤 | 双方向 | SDK / Webhook (`POST`) / REST API (`GET /v1/subscribers/{id}`) | ストアレシートの統一検証、購入・更新・猶予期間・解約・移行イベントの `user_subscriptions` への同期 |
| **Google Gemini API** | 外部AI | 双方向 | HTTPS REST (`generativelanguage.googleapis.com/v1beta`) | 回答履歴・回答リズムをもとにした「深層 AI 相性診断」および「すれ違い・別れの優しい振り返り診断」の JSON 生成 |
| **Expo Push Service / FCM** | 通知基盤 | 出力→配信 | HTTPS REST (`exp.host/--/api/v2/push/send`) | 全問完了時に相手の端末ロケールへローカライズしたプッシュ通知を配信（`DeviceNotRegistered` 時はトークン自動削除） |
| **GitHub Pages (`web-legal`)** | 外部Web | 参照 | HTTPS (`garana-pop.github.io/couple-swipe-app/`) | 日本語・英語のプライバシーポリシー、利用規約、アカウント削除案内ページの表示 |
| **GitHub Actions** | 運用自動化 | 入力 | 定期スケジュール / Push トリガー | Supabase 無料枠停止防止 Keepalive（5日ごと）、GPG暗号化DBバックアップ（毎週月曜）、`web-legal` デプロイ |
| **Expo EAS** | ビルド基盤 | 開発運用 | `eas-cli` (`eas.json`) | Development / Preview (APK) / Production (AAB) のクラウドビルドとストア提出 |
| **SNS / LINE 等** | 外部共有 | 出力 | OS ネイティブ `Share` API / クリップボード | プライバシー配慮の「一致率テキスト」共有、招待コード・5分再連携コードのコピー共有 |
