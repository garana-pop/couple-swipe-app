# 5. シーケンス図（Sequence Diagram）

Kotaeai における主要な5つの処理シーケンス（起動初期化、ペア連携＆5分再連携、スワイプ回答〜待機〜結果公開、課金同期〜AIレポート生成、Googleアカウント引き継ぎ）を整理した図です。

---

## 5-1. アプリ起動・匿名認証・データ同期フロー

```mermaid
sequenceDiagram
    actor User as ユーザー
    participant App as AppContextProvider
    participant Storage as AsyncStorage
    participant Auth as Supabase Auth
    participant DB as Supabase PostgreSQL (RPC/RLS)
    participant RC as RevenueCat SDK / Edge
    participant Expo as Expo Notifications

    User->>App: アプリ起動 / フォアグラウンド復帰
    App->>Expo: configureNotificationHandler()
    App->>Storage: チュートリアル済・表示名・追加質問・通知設定を並列読込
    Storage-->>App: ローカルキャッシュ返却

    App->>Auth: getSession()
    alt セッションなし（初回起動）
        App->>Auth: signInAnonymously()
        Auth-->>App: 匿名ユーザー (uid, JWT)
    else 既存セッションあり
        Auth-->>App: 既存ユーザー (uid, JWT)
    end

    App->>DB: rpc("upsert_profile_locale", locale, timezone)
    App->>DB: rpc("get_extra_questions_since", serverCursor)
    Note over App,DB: 通常は24時間に1回のみ差分同期
    DB-->>App: 差分 extra_questions + server_time
    App->>Storage: 追加質問キャッシュ＆同期カーソル保存

    App->>DB: rpc("get_pair_state")
    DB-->>App: has_pair, is_pair_connected, today_date, pair_start_date, is_premium

    opt ペア所属中 (has_pair = true)
        App->>DB: rpc("get_or_create_daily_set", activePoolIds)
        DB-->>App: 今日の3問IDリスト (未出題優先 + 90日超再出題最大1問)
        App->>DB: rpc("get_past_question_history", qIds, todayDate)
        App->>DB: rpc("get_day_status", todayDate)
        App->>DB: SELECT answers (RLSで相手回答は未公開なら自動除外)
        par 履歴・カレンダー並列取得
            App->>DB: rpc("get_pair_history", 60, 0)
        and
            App->>DB: rpc("get_pair_calendar_summary")
        end

        opt DB上が非プレミアム (Webhook遅延ケア)
            App->>RC: checkStoreActiveEntitlement(uid)
            opt ストア側で契約アクティブ
                App->>RC: invoke("sync-subscription")
                RC-->>App: isPremium = true
                App->>DB: get_pair_history / get_pair_calendar_summary 再取得
            end
        end
    end

    opt プッシュ未登録（実機ネイティブ）
        App->>Expo: getExpoPushTokenAsync(projectId)
        Expo-->>App: ExpoPushToken
        App->>DB: rpc("upsert_push_token", token)
    end
    App-->>User: ホーム画面表示（最新ステータス反映）
```

---

## 5-2. ペア作成・招待コード参加・5分ワンタイム再連携フロー

```mermaid
sequenceDiagram
    actor UserA as ユーザーA（既存端末）
    actor UserB as ユーザーB（相手 / 新端末）
    participant AppA as Kotaeai (A)
    participant AppB as Kotaeai (B)
    participant DB as Supabase PostgreSQL (RPC)

    rect rgb(248, 244, 239)
        Note over UserA,DB: パターン1: 新規ペア作成と通常招待コード参加
        UserA->>AppA: 「ペアを作成」タップ
        AppA->>DB: rpc("create_pair", displayName, timezone)
        DB-->>AppA: pair_id, invite_code (8文字/7日有効)
        UserA-->>UserB: 招待コードをLINE等で共有
        UserB->>AppB: 招待コード入力 → 「連携する」
        AppB->>DB: rpc("join_pair", code, displayName)
        Note over DB: 15分5回レート制限確認 -> FOR UPDATE行ロック -> 2人上限確認 -> pair_members INSERT
        DB-->>AppB: pair_id, relinked: false
        AppB->>DB: loadPairAndDailyData()
        AppB-->>UserB: ペア連携完了アラート＆ホーム更新
    end

    rect rgb(242, 247, 244)
        Note over UserA,DB: パターン2: 相手が再インストール/機種変更した場合の5分ワンタイム再連携
        UserA->>AppA: メニュー「パートナー再連携コード発行」
        AppA->>DB: rpc("issue_pair_relink_code")
        Note over DB: 既存未使用コードを失効 -> pair_relink_codes INSERT (5分有効・1回限り)
        DB-->>AppA: relink_code, expires_at
        UserA-->>UserB: 5分以内にワンタイムコードを伝達
        UserB->>AppB: 未ペア画面でコード入力 → 「連携する」
        AppB->>DB: rpc("join_pair", relinkCode, displayName)
        Note over DB: 1トランザクションで移行: used_at記録・他未使用コード無効化・旧表示名継承・旧PushToken削除
        Note over DB: answers / push_notification_logs / pair_ai_reports / pair_members の user_id を新UIDへ付替（開始日維持）
        DB-->>AppB: pair_id, relinked: true
        AppB->>DB: loadPairAndDailyData()
        AppB-->>UserB: 過去履歴ごと引き継ぎ完了
    end
```

---

## 5-3. 4択スワイプ回答・秘密ロック待機・プッシュ通知・結果解放フロー

```mermaid
sequenceDiagram
    actor UserA as ユーザーA
    actor UserB as ユーザーB
    participant AppA as Kotaeai (A)
    participant AppB as Kotaeai (B)
    participant DB as Supabase PostgreSQL (RLS/RPC)
    participant NotifyFn as Edge: notify-partner-answered
    participant ExpoPush as Expo Push Service

    loop 3問 (Q1 -> Q3)
        UserA->>AppA: 4方向スワイプ (UP/DOWN/LEFT/RIGHT)
        AppA->>AppA: 楽観的UI更新 (setMyAnswers)
        AppA->>DB: INSERT public.answers (RLS検証: 当日出題/本人)
        DB-->>AppA: 201 Created
        AppA->>DB: rpc("get_day_status", todayDate)
        DB-->>AppA: is_my_completed, is_partner_completed, is_revealed
    end

    Note over AppA,ExpoPush: Aが全3問完了（Bはまだ未完了）
    AppA->>NotifyFn: POST /notify-partner-answered { quizDate }
    NotifyFn->>DB: 送信者完了確認・Bのlocale/expo_push_token取得
    NotifyFn->>DB: INSERT push_notification_logs (event_type='partner_completed')
    NotifyFn->>ExpoPush: POST /push/send (Bの言語で通知送信, screen='quiz')
    ExpoPush-->>UserB: 「Aさんが回答しました」プッシュ通知

    AppA-->>UserA: /waiting 画面へ遷移（相手の答えはRLSで完全非公開）

    loop 5秒ごと自動ポーリング（または手動更新）
        AppA->>DB: rpc("get_day_status", todayDate)
        DB-->>AppA: partner_answered_count (件数のみ返却)
    end

    UserB->>AppB: 通知タップ -> /quiz へ遷移し3問スワイプ完了
    AppB->>DB: INSERT public.answers (3問目)
    AppB->>NotifyFn: POST /notify-partner-answered { quizDate }
    NotifyFn->>DB: INSERT push_notification_logs (event_type='both_completed')
    NotifyFn->>ExpoPush: POST /push/send (Aの言語で通知送信, screen='result')
    ExpoPush-->>UserA: 「二人の回答が揃いました！」プッシュ通知

    AppB->>DB: SELECT answers (is_revealed=true となり双方の回答を取得)
    AppB-->>UserB: /result 一致率・回答対比画面を表示

    AppA->>DB: ポーリングで is_revealed=true 検知 -> SELECT answers
    AppA-->>UserA: ロック解除ボタン有効化 -> /result 表示
```

---

## 5-4. プレミアム課金購入・RevenueCat 同期・AI 相性診断生成フロー

```mermaid
sequenceDiagram
    actor User as ユーザー（本人またはパートナー）
    participant App as AiReportScreen / billing.ts
    participant Store as Google Play / App Store
    participant RC as RevenueCat (SDK / API)
    participant HookFn as Edge: revenuecat-webhook
    participant SyncFn as Edge: sync-subscription
    participant AiFn as Edge: generate-ai-report
    participant DB as Supabase PostgreSQL
    participant Gemini as Google Gemini API

    User->>App: AI診断画面 (/ai-report) を開く
    par 初期情報取得
        App->>DB: rpc("get_pair_entitlement", locale)
    and
        App->>RC: initializeBilling(uid) -> getOfferings()
    end

    User->>App: 年額/月額プラン選択 → 購入タップ
    App->>RC: purchasePackage(pkg)
    RC->>Store: ネイティブ課金ダイアログ決済
    Store-->>RC: レシート発行・決済完了
    RC-->>App: CustomerInfo (active entitlement)

    par 非同期 Webhook 経路
        RC->>HookFn: POST /revenuecat-webhook (INITIAL_PURCHASE等)
        HookFn->>HookFn: Authorization Bearer 定数時間検証
        HookFn->>DB: UPSERT user_subscriptions (status='active')
    and クライアント即時同期経路（最大4回リトライ）
        App->>SyncFn: POST /sync-subscription (JWT)
        SyncFn->>RC: GET /v1/subscribers/{uid} (本人＆パートナー確認)
        RC-->>SyncFn: Entitlement & Subscription 情報
        SyncFn->>DB: UPSERT user_subscriptions (10分更新猶予対応)
        SyncFn-->>App: isPremium: true
    end

    App->>DB: rpc("get_pair_entitlement", locale)
    DB-->>App: is_premium: true (ペア双方に共有解放)

    User->>App: 「AIレポートを生成する」タップ
    App->>AiFn: POST /generate-ai-report { mode, locale, forceRefresh, questionCatalog }
    AiFn->>DB: JWT認証・pair_members確認・user_subscriptions課金検証
    AiFn->>DB: daily_sets / answers / extra_questions / profiles 集計
    Note over AiFn: 回答履歴(最大80件) + 行動リズムサマリー構築
    AiFn->>DB: pair_ai_reports キャッシュ確認（24h以内＆同データならキャッシュ返却）
    AiFn->>DB: 日次上限(2回)・30日上限(30回) チェック
    AiFn->>Gemini: POST generateContent (JSON mode + モデル/thinkingConfig フォールバック)
    Gemini-->>AiFn: 構造化JSONレポート
    AiFn->>DB: INSERT pair_ai_reports (pair_id, locale, report_json, model_used)
    AiFn-->>App: reportRecord (cached: false)
    App-->>User: AI相性診断レポート＆アーカイブ表示
```

---

## 5-5. 匿名アカウントの Google OAuth 連携・機種変更復元フロー

```mermaid
sequenceDiagram
    actor User as ユーザー
    participant Settings as SettingsScreen / auth.ts
    participant Browser as WebBrowser (Custom Tabs / ASWebAuth)
    participant SupaAuth as Supabase Auth
    participant Google as Google OAuth
    participant Callback as /auth/callback 画面
    participant App as AppContextProvider

    alt ケースA: 現在の匿名アカウントをGoogleで保護（データ維持）
        User->>Settings: 「Googleで連携して保護」タップ
        Settings->>SupaAuth: auth.linkIdentity({ provider: 'google', redirectTo })
    else ケースB: 新端末で既存のGoogleアカウントを復元
        User->>Settings: 「連携済みGoogleでログインして復元」タップ
        Settings->>SupaAuth: auth.signInWithOAuth({ provider: 'google', redirectTo })
    end

    SupaAuth-->>Settings: OAuth 認可URL返却
    Settings->>Browser: openAuthSessionAsync(url, "couple-swipe-app://auth/callback")
    Browser->>Google: Google ログイン＆同意画面
    Google-->>SupaAuth: 認可コード返却
    SupaAuth-->>Browser: リダイレクト (couple-swipe-app://auth/callback?code=...)

    opt ディープリンクでアプリ復帰した場合
        Browser->>Callback: /auth/callback?code=... を開く
        Callback->>SupaAuth: completeAuthFromUrl() -> exchangeCodeForSession(code)
        Callback-->>Settings: router.replace('/settings')
    end

    Settings->>SupaAuth: completeAuthFromUrl(res.url) -> exchangeCodeForSession / setSession
    opt ケースA (linkIdentity)
        Settings->>SupaAuth: refreshSession() (identities / email 最新化)
    end
    Settings->>App: getUser() -> loadPairAndDailyData(uid)
    opt ケースB (復元ログイン)
        App->>App: registerForPushNotificationsAsync() (新端末トークン再登録)
    end
    App-->>User: 連携完了 / ペア・履歴データ復元完了
```
