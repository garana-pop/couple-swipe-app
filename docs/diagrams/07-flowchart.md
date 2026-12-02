# 7. フローチャート（Flowchart）

Kotaeai の中核となる業務・制御ロジックを3つのフローチャート（1. 画面遷移・通知遷移、2. 当日／過去日の秘密ロック＆ネタバレ防止判定、3. AI レポート生成・キャッシュ・フォールバック）に分解して整理した図です。

---

## 7-1. アプリ全体の画面遷移・状態分岐フローチャート

```mermaid
flowchart TD
    Start(["アプリ起動 / 通知タップ"]) --> Init["AppContext 初期化（ローカル設定読込 + 匿名/既存認証 + サーバー同期）"]
    Init --> TutCheck{"初回起動?（hasSeenTutorial = false）"}
    TutCheck -->|Yes| TutModal["TutorialModal（3ステップ操作ガイド）"]
    TutModal --> NotifCheck
    TutCheck -->|No| NotifCheck{"プッシュ通知タップ起動?"}

    NotifCheck -->|Yes| NotifRoute["NativeNotificationHandler（最新状態同期 & screen 判定）"]
    NotifRoute -->|"screen=result（過去日指定）"| ResultPast["/result?date=YYYY-MM-DD"]
    NotifRoute -->|"screen=result / quiz / waiting"| TodayStateBranch
    NotifRoute -->|"screen=history"| History["/history（統計・比較・カレンダー）"]
    NotifRoute -->|"screen=home / 未ペア"| Home

    NotifCheck -->|No| Home["/ ホーム画面"]

    Home --> PairBranch{"ペア状態"}
    PairBranch -->|"未ペア（hasPair=false）"| UnpairedMenu["ペア作成 / 招待・再連携コード入力 または体験デモ開始"]
    UnpairedMenu -->|"体験デモ"| DemoQuiz["/quiz?demo=1（サンプル相手と3問スワイプ体験）"]
    DemoQuiz --> DemoResult["デモ結果画面（そのままペア作成可）"]
    UnpairedMenu -->|"ペア作成 / コード参加"| Home

    PairBranch -->|"ペア作成済・相手待ち（isPairConnected=false）"| WaitPartnerJoin["招待コード共有 / 再発行 / 参加確認 / ペア解除"]
    WaitPartnerJoin -->|"今日の3問を先に回答"| QuizToday

    PairBranch -->|"2人連携済（isPairConnected=true）"| HomeActions["ホームステータスバー・今日のカード・過去未回答導線・メニュー"]

    HomeActions -->|"今日の質問ボタン"| TodayStateBranch{"今日の回答状態"}
    TodayStateBranch -->|"自分未完了"| QuizToday["/quiz（今日の3問4方向スワイプ）"]
    QuizToday -->|"全問完了 & 相手未完了"| Waiting["/waiting（回答ロック待機・5秒ポーリング）"]
    QuizToday -->|"全問完了 & 相手完了済"| ResultToday["/result（今日の一致率・回答対比・SNS共有）"]
    TodayStateBranch -->|"自分完了 & 相手未完了"| Waiting
    TodayStateBranch -->|"双方完了済"| ResultToday
    Waiting -->|"双方完了検知"| ResultToday

    HomeActions -->|"履歴・カレンダー"| History
    ResultToday -->|"カレンダーを開く"| CalModal["AnswerCalendarModal（月別回答状況）"]
    History -->|"カレンダーを開く"| CalModal
    CalModal -->|"今日未回答"| QuizToday
    CalModal -->|"双方完了日"| ResultPast
    CalModal -->|"過去未回答日（プレミアム）"| QuizPast["/quiz?date=YYYY-MM-DD（過去日遡り回答）"]
    CalModal -->|"過去未回答日（無料）"| AiReportPlans["/ai-report?focus=plans（プレミアムプラン案内）"]
    QuizPast -->|"完了 & 相手回答あり"| ResultPast
    QuizPast -->|"完了 & 相手未回答"| History

    HomeActions -->|"AI診断・プレミアム"| AiReport["/ai-report（課金管理・AI相性/振り返り診断）"]
    HomeActions -->|"ペア解除確認モーダル"| LeaveCheck{"解除前にAI振り返りを見る?"}
    LeaveCheck -->|Yes| AiReflect["/ai-report?mode=reflection"]
    LeaveCheck -->|No| LeaveExec["leave_pair RPC 実行"] --> Home

    HomeActions -->|"通知・アカウント設定"| Settings["/settings（毎日通知 / Push / Google連携 / 法務）"]
    Settings -->|"Google連携 / 復元"| AuthCb["/auth/callback（OAuth PKCE 完了）"] --> Settings
```

---

## 7-2. 当日・過去日の秘密ロック（ネタバレ防止）＆プレミアム判定フロー

```mermaid
flowchart TD
    Req(["対象日 quiz_date への操作（回答 INSERT または 結果 SELECT）"]) --> ActionType{"操作種別"}

    %% INSERT 判定（answers_insert_own_today RLS）
    ActionType -->|"回答を保存（INSERT）"| CheckTodayInsert{"quiz_date == today?（ペア基準TZ）"}
    CheckTodayInsert -->|Yes| CheckDailySetToday{"daily_sets に対象 question_id 存在?"}
    CheckDailySetToday -->|Yes| AllowInsert(["INSERT 許可（UPDATE/DELETE は常に禁止）"])
    CheckDailySetToday -->|No| DenyInsert(["拒否（RLS Error）"])

    CheckTodayInsert -->|No| CheckPastInsert{"quiz_date < today?（過去日）"}
    CheckPastInsert -->|No: 未来日| DenyInsert
    CheckPastInsert -->|Yes| CheckPremInsert{"ペアがプレミアム?（is_pair_premium）"}
    CheckPremInsert -->|No| DenyPremInsert(["拒否: 42501 PREMIUM_REQUIRED"])
    CheckPremInsert -->|Yes| CheckSetExist{"対象日の daily_sets 存在?"}
    CheckSetExist -->|Yes| AllowInsert
    CheckSetExist -->|No| CreatePastSet["rpc: get_or_create_past_daily_set（ペア開始日以降なら3問生成）"]
    CreatePastSet --> AllowInsert

    %% SELECT 判定（can_view_partner_answers RLS）
    ActionType -->|"相手の回答を閲覧（SELECT）"| IsMine{"user_id == auth.uid()?（自分の回答）"}
    IsMine -->|Yes| AllowSelect(["閲覧許可"])
    IsMine -->|No: 相手の回答| IsRevealed{"双方全問完了?（is_revealed = true）"}
    IsRevealed -->|Yes| AllowSelect
    IsRevealed -->|No| IsPastView{"quiz_date < today?（昨日以前）"}
    IsPastView -->|No: 当日| HidePartner(["秘匿（待機ロック維持・件数のみ get_day_status で返却）"])
    IsPastView -->|Yes| IsPremView{"ペアがプレミアム?（is_pair_premium）"}
    IsPremView -->|No| LockPastFree(["無料ロック（is_locked_past_day=true, answers=[]）"])
    IsPremView -->|Yes| IsMyPastDone{"自分がその日を全問回答完了済?（is_my_day_completed）"}
    IsMyPastDone -->|No: ネタバレ防止| HideSpoiler(["回答内容は非公開（can_answer_past_day=true で回答へ誘導）"])
    IsMyPastDone -->|Yes| AllowSelect
```

---

## 7-3. AI 相性診断・振り返り診断生成（キャッシュ・制限・Gemini フォールバック）フロー

```mermaid
flowchart TD
    Start(["POST /generate-ai-report（mode, locale, forceRefresh, questionCatalog）"]) --> AuthCheck{"JWT 認証 OK & ペア所属あり?"}
    AuthCheck -->|No| ErrAuth(["401 UNAUTHORIZED / 400 NOT_IN_PAIR"])
    AuthCheck -->|Yes| ModeCheck{"mode == compatibility かつ相手未接続?"}
    ModeCheck -->|Yes| ErrPartner(["400 PARTNER_NOT_CONNECTED"])
    ModeCheck -->|No| SubCheck{"DB user_subscriptions でペアいずれか有効?"}

    SubCheck -->|No| RcFallback["RevenueCat REST API へ直接照会して補完同期"]
    RcFallback --> SubRetry{"有効な課金あり?"}
    SubRetry -->|No| ErrPrem(["402 PREMIUM_REQUIRED"])
    SubRetry -->|Yes| Aggregate
    SubCheck -->|Yes| Aggregate["回答データ集計（最新60日・最大80問 + 過去日片方回答 + 行動リズムサマリー）"]

    Aggregate --> DataCheck{"分析対象 >= 1問?"}
    DataCheck -->|No| ErrNoData(["400 NOT_ENOUGH_DATA"])
    DataCheck -->|Yes| CacheCheck{"同mode・同localeの最新あり & 回答変化なし & （!forceRefresh または 24h未満）?"}
    CacheCheck -->|Yes| ReturnCache(["200 OK（cached: true）既存レポート返却"])

    CacheCheck -->|No| RateCheck{"レート制限チェック（本日 < 2回 かつ 直近30日 < 30回）?"}
    RateCheck -->|日次超過| ErrDaily(["429 DAILY_LIMIT_EXCEEDED"])
    RateCheck -->|月次超過| ErrMonthly(["429 MONTHLY_LIMIT_EXCEEDED"])
    RateCheck -->|OK| BuildPrompt["プロンプト構築（相性診断 or 優しい振り返り診断 / 指定ロケールJSON）"]

    BuildPrompt --> GeminiLoop["Gemini API 呼出（最大6試行 / 初期: gemini-flash-lite-latest）"]
    GeminiLoop --> GeminiRes{"HTTP 200 OK?"}
    GeminiRes -->|No: 400 thinking不一致| FallbackThink["thinkingConfig 段階降格（budget -> level -> none）"] --> GeminiLoop
    GeminiRes -->|No: 404 / 429 / 503| FallbackModel["別モデルへフェイルオーバー（fallback -> default -> discoverFlashModel）"] --> GeminiLoop
    GeminiRes -->|試行上限 / 他エラー| ErrAi(["503 AI_OVERLOADED / 502 AI_GENERATION_FAILED"])

    GeminiRes -->|Yes| ParseJson{"JSON パース成功?"}
    ParseJson -->|No| ErrJson(["502 AI_INVALID_JSON"])
    ParseJson -->|Yes| SaveDB["INSERT public.pair_ai_reports（pair_id, generated_by, locale, report_json, model_used）"]
    SaveDB --> ReturnNew(["200 OK（cached: false）新規レポート返却"])
```
