# 6. アーキテクチャ図（Architecture Diagram）

Kotaeai の全体システムアーキテクチャ（クライアントアプリ層・ローカル永続化・Supabase BaaS 層・外部サービス・CI/CD 運用基盤）を示す図です。

## 全体システムアーキテクチャ図

```mermaid
flowchart TB
    subgraph Client["クライアント層（iOS / Android / Web - Expo SDK 58 / React Native 0.88）"]
        subgraph RouterLayer["ルーティング・プレゼンテーション層（src/app/ - Expo Router）"]
            Layout["_layout.tsx（RootLayout / 通知ハンドラ / OS言語同期）"]
            Home["index.tsx（ホーム / ペア連携 / メニュー）"]
            Quiz["quiz.tsx（当日・過去日・デモ4択スワイプ）"]
            Waiting["waiting.tsx（秘密ロック待機・適応型バックオフポーリング）"]
            Result["result.tsx（一致率・回答対比・SNS共有）"]
            History["history.tsx（KPI・カテゴリ一致率・過去比較）"]
            AiReport["ai-report.tsx（Paywall・AI相性/振り返り診断）"]
            Settings["settings.tsx（リマインダー・Push・Google連携）"]
            AuthCb["auth/callback.tsx（OAuth PKCE リダイレクト受け口）"]
        end

        subgraph CompLayer["共通UIコンポーネント（src/components/）"]
            SwipeCard["SwipeCard（PanResponder 4方向ジェスチャー）"]
            CalModal["AnswerCalendarModal（月別回答カレンダー）"]
            TutModal["TutorialModal（3ステップ導入ガイド）"]
            Logo["KotaeaiLogo"]
        end

        subgraph StateLayer["状態管理・国際化層"]
            AppCtx["AppContextProvider（認証・ペア・当日お題・履歴・統計・フォアグラウンド自動同期）"]
            I18n["i18next / expo-localization（8言語辞書 + 同梱120問 + 日付/通貨フォーマット）"]
        end

        subgraph ServiceLayer["クライアントサービス層（src/lib/）"]
            LibSupa["supabase.ts（クライアント初期化）"]
            LibAuth["auth.ts（Google OAuth / PKCE）"]
            LibBill["billing.ts（RevenueCat SDK + AI呼出）"]
            LibNotif["notifications.ts（ローカル通知 + Push登録）"]
            LibExtra["extraQuestions.ts（24h差分同期）"]
            LibStore["storage.ts（AsyncStorageラッパ）"]
            LibLinks["links.ts / alert.ts"]
        end

        LocalDB[("AsyncStorage（JWTセッション / 追加質問キャッシュ / 同期カーソル / 通知設定 / 表示名）")]
    end

    subgraph Supabase["Supabase クラウド基盤（ap-northeast-1 東京リージョン）"]
        SupaAuth["Supabase Auth（匿名認証 + Google OAuth 連携）"]
        PostgREST["PostgREST / RPC Gateway（JWT検証 + Row Level Security）"]

        subgraph EdgeFns["Supabase Edge Functions（Deno Runtime）"]
            FnAI["generate-ai-report（課金検証・キャッシュ・制限・Gemini呼出）"]
            FnPush["notify-partner-answered（重複防止・受信者言語翻訳・Push送信）"]
            FnHook["revenuecat-webhook（Webhook検証・状態/TRANSFER同期）"]
            FnSync["sync-subscription（RC REST即時同期・10分猶予対応）"]
        end

        subgraph Postgres["PostgreSQL データベース"]
            DBTables[("12 Public Tables（profiles / pairs / pair_members / pair_join_attempts / pair_relink_codes / daily_sets / answers / extra_questions / push_notification_logs / user_subscriptions / pair_ai_reports / ai_report_usage_logs）")]
            DBLogic["RLS Policies & SECURITY DEFINER RPCs（秘密ロック / 90日再出題 / ペア共有課金判定）"]
            PgCron["pg_cron（毎週月曜 03:00 JST cleanup_inactive_pairs(180)）"]
        end
    end

    subgraph External["外部クラウド・プラットフォームサービス"]
        GoogleOAuth["Google OAuth 2.0"]
        StoreBilling["Google Play Billing / App Store IAP"]
        RevenueCat["RevenueCat Cloud"]
        GeminiAPI["Google Gemini API（Flash Lite / Flash フォールバック）"]
        ExpoPush["Expo Push Service / FCM"]
        GHPages["GitHub Pages（web-legal 規約/プライバシー/削除）"]
    end

    subgraph DevOps["ビルド・運用自動化基盤"]
        EAS["Expo EAS（Development / Preview / Production ビルド）"]
        GHActions["GitHub Actions（Keepalive 5日毎 / 週次GPGバックアップ / Legalデプロイ）"]
    end

    %% クライアント内部接続
    Layout --> AppCtx
    Layout --> I18n
    Home & Quiz & Waiting & Result & History & AiReport & Settings --> AppCtx
    Quiz --> SwipeCard
    Result & History --> CalModal
    Home --> TutModal
    Home --> Logo
    AiReport --> LibBill
    AuthCb --> LibAuth

    AppCtx --> LibSupa & LibAuth & LibBill & LibNotif & LibExtra & LibStore
    LibSupa & LibStore & LibNotif & LibExtra --> LocalDB

    %% クライアント -> Supabase / 外部
    LibSupa <-->|"HTTPS / JWT"| SupaAuth
    LibSupa <-->|"HTTPS / PostgREST"| PostgREST
    LibBill & LibNotif -->|"HTTPS / JWT"| EdgeFns
    LibAuth <-->|"OAuth / PKCE"| GoogleOAuth
    LibBill <-->|"ネイティブSDK"| RevenueCat
    RevenueCat <--> StoreBilling
    LibLinks -->|"外部ブラウザ"| GHPages

    %% Supabase 内部
    SupaAuth <--> GoogleOAuth
    PostgREST --> DBLogic
    DBLogic --> DBTables
    EdgeFns -->|"Service Role / Secret Key"| DBTables
    PgCron --> DBTables

    %% Edge Functions -> 外部
    FnAI <-->|"HTTPS REST JSON"| GeminiAPI
    FnAI -.->|"Webhook遅延補完"| RevenueCat
    FnPush -->|"HTTPS REST"| ExpoPush
    RevenueCat -->|"Webhook POST"| FnHook
    FnSync <-->|"REST API"| RevenueCat

    %% DevOps
    GHActions -->|"Keepalive / pg_dump"| Supabase
    GHActions -->|"HTMLデプロイ"| GHPages
    EAS -.->|"APK / AAB ビルド"| Client
```

---

## アーキテクチャ上の主要な設計判断と特徴

| 観点 | 実装されているアーキテクチャ設計 |
|---|---|
| **セキュリティ・秘密ロックの強制** | 相手の未公開回答を UI で隠すだけでなく、PostgreSQL の RLS（`answers_select_self_or_revealed` / `can_view_partner_answers`）で DB レベルから遮断。`answers` テーブルへの `UPDATE` / `DELETE` 権限は付与せず、回答後の改ざん・後出し変更を構造的に防止。 |
| **低コスト・低 Egress 設計** | ・120問をアプリに同梱し、DB 追加質問（`extra_questions`）は 24時間に1回だけ `updated_at > p_since` で差分同期。<br>・フォアグラウンド復帰時は30秒クールダウン＋軽量差分チェック（変化がない場合は履歴・カレンダー再取得をスキップ）。待機画面は画面フォーカス＆フォアグラウンド中のみ段階的バックオフ（5秒→10秒→20秒）でポーリング。<br>・`pg_cron` で180日非アクティブペア・未連携匿名アカウント・古いログを週次自動削除。 |
| **課金同期の信頼性（二重化＋猶予）** | RevenueCat の Webhook（`revenuecat-webhook`）を主系としつつ、購入直後・復元直後・自動更新遅延に備えてクライアントから `sync-subscription` Edge Function 経由で RevenueCat REST API へ直接同期する副系を用意。さらに DB の `is_subscription_active` に自動更新時10分猶予バッファを持たせ、更新瞬間の一時ロックを防止。 |
| **AI コスト制御と高可用性** | `generate-ai-report` で「無課金拒否」「24時間＆同一データキャッシュ」「1ペア1日2回・30日30回の上限」を実施。Gemini API 呼び出しは `gemini-flash-lite-latest` → `gemini-flash-latest` → 動的モデル探索（`discoverFlashModel`）および `thinkingConfig`（`budget` → `level` → `none`）の多段フォールバックを実装。 |
| **8言語グローバル対応** | OS 言語自動追従（`useSyncDeviceLocale`）により UI 文言・同梱120問・追加質問 `translations`・通知チャンネル・予約ローカル通知・相手の言語で送るプッシュ通知・AIレポート出力言語・ペア基準 IANA タイムゾーンを一貫対応。 |
| **ネイティブ互換・クロスプラットフォーム** | Web / Expo Go でもクラッシュしないよう `react-native-purchases` を遅延 `require` し、SSR 保護付き `safeStorage`、Web 用スマホ幅フレーム（`maxWidth: 430`）を備える。 |
