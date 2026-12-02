# 3. ER図（Entity-Relationship Diagram）

Supabase PostgreSQL の全マイグレーション（`20261121000000_init.sql` 〜 `20261202000001_scale_query_optimization.sql`）をすべて反映した最新データベーススキーマの ER 図です。

## データベース ER 図

```mermaid
erDiagram
    auth_users {
        uuid id PK "Supabase Auth UID"
        boolean is_anonymous "匿名サインイン判定"
        text email "Google連携後メール"
    }

    profiles {
        uuid id PK,FK "auth.users(id) CASCADE"
        text display_name "表示名 default:'あなた'"
        text expo_push_token "Expo Push Token (nullable)"
        text locale "8言語制約 default:'ja'"
        text timezone "IANA TZ (nullable)"
        timestamptz created_at
        timestamptz updated_at
    }

    pairs {
        uuid id PK "gen_random_uuid()"
        text invite_code UK "8文字招待コード"
        timestamptz invite_expires_at "有効期限(7日間)"
        text timezone "基準TZ default:'Asia/Tokyo'"
        timestamptz last_active_at "非アクティブ削除基準"
        timestamptz created_at
    }

    pair_members {
        uuid pair_id PK,FK "pairs(id) CASCADE"
        uuid user_id PK,FK "auth.users(id) CASCADE / UNIQUE(1人1ペア)"
        timestamptz joined_at
    }

    pair_join_attempts {
        bigint id PK "IDENTITY"
        uuid user_id FK "auth.users(id) CASCADE"
        timestamptz attempted_at "15分5回レート制限用"
    }

    pair_relink_codes {
        uuid id PK "gen_random_uuid()"
        uuid pair_id FK "pairs(id) CASCADE"
        text code UK "5分有効・1回限りコード"
        uuid issued_by_user_id FK "発行者 auth.users(id) CASCADE"
        uuid target_user_id FK "移行対象 auth.users(id) CASCADE"
        timestamptz expires_at
        timestamptz used_at "使用日時 (nullable)"
        uuid used_by_user_id FK "使用者 auth.users(id) SET NULL"
        timestamptz created_at
    }

    daily_sets {
        uuid id PK "gen_random_uuid()"
        uuid pair_id FK "pairs(id) CASCADE, UK(pair_id,quiz_date)"
        date quiz_date "UK(pair_id,quiz_date)"
        text_array question_ids "出題ID配列(通常3問)"
        timestamptz created_at
    }

    answers {
        uuid id PK "gen_random_uuid()"
        uuid pair_id FK "pairs(id) CASCADE, UK4列"
        date quiz_date "UK4列"
        text question_id "UK4列 (q1..q120 / extra_questions.id)"
        uuid user_id FK "auth.users(id) CASCADE, UK4列"
        text direction "CHECK UP|DOWN|LEFT|RIGHT"
        timestamptz created_at
    }

    extra_questions {
        text id PK "例: x1, x2"
        text category "カテゴリ名(既定)"
        text title "質問文(既定)"
        jsonb choices "UP/DOWN/LEFT/RIGHT 選択肢"
        jsonb translations "他言語翻訳JSONB"
        text match_rule "CHECK exact|mirror_up_down"
        boolean is_active "新規出題対象フラグ"
        timestamptz created_at
        timestamptz updated_at "差分同期カーソル用Trigger"
    }

    push_notification_logs {
        uuid pair_id PK,FK "pairs(id) CASCADE"
        date quiz_date PK
        uuid sender_id PK,FK "auth.users(id) CASCADE"
        text event_type PK "CHECK partner_completed|both_completed"
        timestamptz sent_at
    }

    user_subscriptions {
        uuid user_id PK,FK "auth.users(id) CASCADE"
        text entitlement_id "default:'premium'"
        text product_id "月額/年額プロダクトID"
        text store "PLAY_STORE / APP_STORE"
        text status "CHECK active|grace_period|cancelled|expired|inactive"
        timestamptz expires_at "有効期限"
        boolean will_renew "自動更新フラグ(10分猶予対象)"
        text revenuecat_app_user_id "RevenueCat ID"
        bigint last_event_timestamp_ms "Webhook順序保護用(nullable)"
        timestamptz updated_at
    }

    pair_ai_reports {
        uuid id PK "gen_random_uuid()"
        uuid pair_id FK "pairs(id) CASCADE"
        uuid generated_by FK "auth.users(id) SET NULL"
        text locale "8言語制約 default:'ja'"
        int analyzed_days "分析対象日数"
        int analyzed_answers "分析対象回答数"
        jsonb report_json "相性診断 or 振り返り診断JSON"
        text model_used "使用Geminiモデル名"
        timestamptz created_at
    }

    ai_report_usage_logs {
        uuid id PK "gen_random_uuid()"
        uuid user_id FK "auth.users(id) CASCADE"
        uuid pair_id "論理ID(ペア削除でリセットさせない)"
        text report_mode "CHECK compatibility|breakup_reflection"
        text locale "出力言語"
        timestamptz created_at "日次2回/30日30回アトミック制限用"
    }

    auth_users ||--o| profiles : "1:0..1 保有"
    auth_users ||--o| pair_members : "1:0..1 所属(1人1ペア)"
    auth_users ||--o{ pair_join_attempts : "1:N 参加試行ログ"
    auth_users ||--o| user_subscriptions : "1:0..1 課金契約"
    auth_users ||--o{ answers : "1:N 回答"
    auth_users ||--o{ push_notification_logs : "1:N 通知送信者"
    auth_users ||--o{ pair_ai_reports : "1:N 生成トリガー"
    auth_users ||--o{ ai_report_usage_logs : "1:N 永続AI回数ログ"
    auth_users ||--o{ pair_relink_codes : "issued_by / target / used_by"

    pairs ||--o{ pair_members : "1:0..2 メンバー"
    pairs ||--o{ pair_relink_codes : "1:N 再連携コード"
    pairs ||--o{ daily_sets : "1:N 日別出題セット"
    pairs ||--o{ answers : "1:N ペア回答"
    pairs ||--o{ push_notification_logs : "1:N 重複防止ログ"
    pairs ||--o{ pair_ai_reports : "1:N AI診断キャッシュ"
```

---

## テーブル別アクセス制御（RLS）と設計ポイント

| テーブル | クライアント直接権限 (`authenticated`) | RLS・セキュリティ設計の要点 |
|---|---|---|
| `profiles` | **直接アクセス不可**（RPC専用） | `expo_push_token` のパートナー閲覧・直接 `PATCH` による制約迂回を遮断。`display_name` 1〜20文字 DB 制約＋制御文字サニタイズ適用。 |
| `pairs` | `SELECT` のみ | `is_pair_member(id)` のみ閲覧可。作成・再発行・解除はすべて `SECURITY DEFINER` RPC 経由。 |
| `pair_members` | `SELECT` のみ | `user_id UNIQUE` で1ユーザー1ペア制約。2人上限チェックは `join_pair` RPC で行ロック (`FOR UPDATE`) 付き制御。 |
| `pair_join_attempts` | **直接アクセス不可** | 招待・再連携コードのブルートフォース対策（15分以内5回で `TOO_MANY_ATTEMPTS`）。 |
| `pair_relink_codes` | **直接アクセス不可** | 5分有効・1回限り。`issued_by_user_id <> target_user_id` 制約。再連携時に `answers` / `pair_members` / `push_notification_logs` / `pair_ai_reports` を1トランザクションで付け替え。 |
| `daily_sets` | `SELECT` のみ | `UNIQUE (pair_id, quiz_date)`。初回アクセス時に `get_or_create_daily_set`（過去日は課金限定 `get_or_create_past_daily_set`）で生成。 |
| `answers` | `SELECT`, `INSERT` のみ（**UPDATE/DELETE禁止**） | `SELECT`: 自分の回答、または `can_view_partner_answers`（双方完了 or 過去日＆プレミアム＆自分完了済）のみ閲覧可。`INSERT`: 本人の当日出題（プレミアムは過去日の既存出題も可）のみ。 |
| `extra_questions` | `SELECT` のみ | 認証済み全ユーザー参照可。`is_active = false` でも過去履歴保護のため参照可能。`trg_extra_questions_updated_at` で更新日時を自動管理。 |
| `push_notification_logs` | **直接アクセス不可** | Edge Function（service_role）専用。複合PK `(pair_id, quiz_date, sender_id, event_type)` で重複プッシュ送信を防止。 |
| `user_subscriptions` | **直接アクセス不可** | RevenueCat Webhook / `sync-subscription` のみ更新可。クライアントは `get_pair_entitlement` RPC 経由で参照。`is_subscription_active` で自動更新時の10分間猶予バッファを適用。 |
| `pair_ai_reports` | `SELECT` のみ | `is_pair_member(pair_id) AND is_pair_premium(pair_id)` のみ参照可。`report_json` 内の `reportType` で通常相性診断（`compatibility`）と振り返り診断（`breakup_reflection`）を格納。 |
| `ai_report_usage_logs` | **直接アクセス不可** | Edge Function（`service_role`）専用。`pair_id` を非FK保持し、`reserve_ai_report_quota`（`pg_advisory_xact_lock`）で並列TOCTOU・ペア再作成リセットを防止。 |

## 主要 RPC 関数一覧（PostgreSQL）

- **プロフィール・ロケール**: `upsert_profile`, `upsert_profile_locale`, `upsert_push_token`, `delete_my_account`
- **ペア管理**: `create_pair(p_display_name, p_timezone)`, `join_pair`, `leave_pair`, `regenerate_invite_code`, `issue_pair_relink_code`, `get_pair_state`
- **出題・進捗・履歴・カレンダー**: `get_extra_questions_since`, `get_or_create_daily_set`, `get_or_create_past_daily_set`, `get_day_status`, `get_past_question_history`, `get_pair_history`, `get_pair_calendar_summary(p_since_date)`
- **課金判定・AI制限**: `is_subscription_active`, `is_pair_premium`, `get_pair_entitlement(p_locale)`, `reserve_ai_report_quota` / `release_ai_report_quota`（`service_role` 専用）
- **RLS 補助・運用**: `today_in_pair_tz`, `is_pair_member`, `is_my_day_completed`, `is_revealed`, `can_view_partner_answers`, `sanitize_timezone`, `sanitize_display_name`, `is_valid_bundled_question_id`, `cleanup_inactive_pairs`（`pg_cron` で毎週実行・180日非アクティブペア＆匿名アカウント＆古いログ削除）
