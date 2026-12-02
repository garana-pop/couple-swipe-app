# 2. ユースケース図（Use Case Diagram）

Kotaeai の全機能をアクター（未ペアユーザー、ペア連携済みユーザー、プレミアム会員ペア、運用者・定期ジョブ）ごとのユースケースとして整理した図です。

## ユースケース図

```mermaid
flowchart LR
    Guest["未ペアユーザー（匿名 / Google認証済）"]
    PairUser["ペア連携済みユーザー（無料プラン）"]
    PremiumUser["プレミアム会員ペア（どちらか1人加入で共有）"]
    Operator["運用者 / 自動ジョブ（GitHub Actions / pg_cron）"]

    subgraph Kotaeai["Kotaeai システム"]
        subgraph Onboarding["オンボーディング・ペア管理"]
            UC_Init(["初回チュートリアル確認"])
            UC_Demo(["未ペア体験デモ診断（サンプル相手と比較）"])
            UC_Create(["ペア作成・招待コード発行"])
            UC_Join(["招待コード入力でペア参加"])
            UC_RelinkIssue(["5分ワンタイム再連携コード発行"])
            UC_RelinkJoin(["再連携コードで旧パートナー枠を引き継ぎ"])
            UC_Profile(["表示名の変更"])
            UC_Leave(["ペア解除（解除前に振り返り診断を案内）"])
        end

        subgraph DailyQuiz["毎日の4択スワイプ診断"]
            UC_TodayQuiz(["今日の3問を4方向スワイプ回答"])
            UC_Wait(["回答ロック待機（5秒自動ポーリング）"])
            UC_Push(["パートナーへ回答完了プッシュ通知送信"])
            UC_Result(["一致率・回答対比・会話きっかけを確認"])
            UC_Share(["一致率カードをSNS/LINE共有"])
            UC_Repeat(["90日超の再出題と前回回答の変化比較"])
        end

        subgraph HistoryCal["履歴・統計・回答カレンダー"]
            UC_Stats(["ストリーク・未回答日数・カテゴリ別一致率を確認"])
            UC_Cal(["回答カレンダーで月別回答状況を確認"])
            UC_PastQuiz(["過去の未回答日を遡って回答（ネタバレ防止付）"])
            UC_PastView(["過去日のパートナー途中回答・結果を解放閲覧"])
        end

        subgraph BillingAI["ふたりプレミアム・AI診断"]
            UC_Sub(["月額・年額プラン購入・復元"])
            UC_AiCompat(["深層 AI 相性診断レポート生成・アーカイブ閲覧"])
            UC_AiReflect(["すれ違い・別れの原因の優しい AI 振り返り診断"])
        end

        subgraph SettingsOps["設定・アカウント・運用"]
            UC_Reminder(["毎日ローカル通知リマインダー設定・テスト"])
            UC_PushReg(["プッシュ通知トークン登録"])
            UC_GoogleLink(["Googleアカウント連携（データ保護・機種変更復元）"])
            UC_Delete(["アカウント・データ完全削除"])
            UC_ExtraQ(["追加質問の配信（extra_questions）"])
            UC_Ops(["非アクティブペア自動削除・Keepalive・暗号化バックアップ"])
        end
    end

    %% アクターとユースケースの関連
    Guest --> UC_Init
    Guest --> UC_Demo
    Guest --> UC_Create
    Guest --> UC_Join
    Guest --> UC_RelinkJoin
    Guest --> UC_Profile
    Guest --> UC_Reminder
    Guest --> UC_GoogleLink
    Guest --> UC_Delete

    PairUser --> UC_TodayQuiz
    PairUser --> UC_Wait
    PairUser --> UC_Result
    PairUser --> UC_Share
    PairUser --> UC_Stats
    PairUser --> UC_Cal
    PairUser --> UC_RelinkIssue
    PairUser --> UC_Leave
    PairUser --> UC_Sub
    PairUser --> UC_PushReg

    PremiumUser --> UC_PastQuiz
    PremiumUser --> UC_PastView
    PremiumUser --> UC_AiCompat
    PremiumUser --> UC_AiReflect

    Operator --> UC_ExtraQ
    Operator --> UC_Ops

    %% include / extend 関係
    UC_TodayQuiz -.->|"include"| UC_Push
    UC_PastQuiz -.->|"include"| UC_Push
    UC_Result -.->|"extend"| UC_Repeat
    UC_Result -.->|"extend"| UC_Share
    UC_Cal -.->|"extend"| UC_PastQuiz
    UC_Leave -.->|"extend"| UC_AiReflect
    UC_Sub -.->|"ペア共有で解放"| UC_AiCompat
    UC_Sub -.->|"ペア共有で解放"| UC_PastQuiz
```

---

## アクター別・プラン別の権限マトリクス

| 機能カテゴリ | 機能（ユースケース） | 未ペア | 無料ペア | プレミアムペア（1人加入で2人有効） |
|---|---|---|---|---|
| **体験・導入** | 初回チュートリアル表示・再閲覧 | 可 | 可 | 可 |
| **体験・導入** | 体験デモ（サンプル相手と3問スワイプ比較） | 可 | - | - |
| **ペア管理** | ペア新規作成 / 招待コード再発行 / コード入力参加 | 可 | - | - |
| **ペア管理** | 5分ワンタイム再連携コードの発行（接続中2人ペア） | 不可 | 可 | 可 |
| **ペア管理** | 再連携コードによる旧パートナー枠のデータ引き継ぎ | 可 | 不可（未所属のみ） | 不可（未所属のみ） |
| **ペア管理** | ペア解除 / アカウント完全削除 | 削除のみ可 | 可 | 可 |
| **当日診断** | 当日3問の4択スワイプ回答・秘密ロック待機・双方完了後の結果閲覧 | 不可 | 可 | 可 |
| **当日診断** | 90日以上前の再出題と前回回答比較・SNS一致率シェア | 不可 | 可 | 可 |
| **カレンダー** | 月別回答状況の確認・連続ストリーク・カテゴリ別一致率 | 不可 | 可 | 可 |
| **過去日機能** | 過去の未回答日への遡り回答（オンデマンド出題含む） | 不可 | 不可（ロック表示） | **可（回答完了までネタバレ防止）** |
| **過去日機能** | 過去日の相手途中回答の閲覧（自分完了後） | 不可 | 不可 | **可** |
| **AI診断** | 深層 AI 相性診断レポート生成・アーカイブ閲覧（1日2回/30日30回上限） | 不可 | サンプルのみ | **可（8言語対応）** |
| **AI診断** | すれ違い・別れの原因の優しい AI 振り返り診断（1人残りペアも可） | 不可 | サンプルのみ | **可（8言語対応）** |
| **設定** | 毎日ローカルリマインダー・プッシュ通知登録・Google連携/復元 | 可 | 可 | 可 |
