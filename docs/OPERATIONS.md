# 運用・コスト管理ガイド（Kotaeai）

最終更新: 2026-12-13  
対象 Supabase プロジェクト: `couple-swipe-app` (`zfnbyxntyxgmoebvvifu` / 東京リージョン `ap-northeast-1`)

---

## 1. 追加質問の配信手順（アプリ更新不要・低 egress）

アプリには **180問（`q1`〜`q180`・全8言語対応）** が同梱されています（`supabase/migrations/20261208000000_expand_bundled_questions_180.sql` および `supabase/functions/generate-ai-report/bundledQuestions.ts` と同期）。アプリをストア更新せずに公式質問を追加したい場合のみ、Supabase の `public.extra_questions` テーブルへ登録します。

- アプリは通常 **24時間に1回だけ** `get_extra_questions_since` で差分同期します（追加が無ければ空配列のみ返却されるため egress をほぼ消費しません）。
- パートナー側で新しい追加質問が出題された場合、未同期端末でも未知の質問IDを検知して自動補完します。
- ID は同梱質問（`q1`〜`q180`）と衝突しないよう **`x1`, `x2`, ...** などの接頭辞を推奨します。

### 新しい質問を追加する SQL 例
Supabase ダッシュボードの [SQL Editor](https://supabase.com/dashboard/project/zfnbyxntyxgmoebvvifu/sql/new) で実行します：

```sql
insert into public.extra_questions (id, category, title, choices, match_rule, is_active)
values (
  'x1',
  '記念日・イベント',
  '1年に1回、二人で必ずやりたい恒例行事は？',
  '{
    "UP": "記念日の旅行",
    "DOWN": "ちょっと良いレストランでディナー",
    "LEFT": "季節のイベント（花見・紅葉など）",
    "RIGHT": "おうちで写真を見返す会"
  }'::jsonb,
  'exact', -- UP(自分)とDOWN(相手)を相互一致にする場合は 'mirror_up_down'
  true
)
on conflict (id) do update
  set category = excluded.category,
      title = excluded.title,
      choices = excluded.choices,
      match_rule = excluded.match_rule,
      is_active = excluded.is_active;
```

### 追加質問の出題を停止する（過去履歴は維持）
行を `DELETE` せず `is_active = false` にしてください（過去の履歴表示を壊さず、今後の出題プールからのみ除外されます）：

```sql
update public.extra_questions
set is_active = false
where id = 'x1';
```

---

## 2. 長期間使われていないペアの自動削除（`pg_cron` 設定済み）

DB 容量（無料枠 500MB）を守るため、Supabase の `pg_cron` で以下を自動実行しています。

- **ジョブ名**: `cleanup-inactive-pairs-weekly`
- **実行スケジュール**: `0 18 * * 0`（毎週月曜 03:00 JST / 日曜 18:00 UTC）
- **実行内容**: `select public.cleanup_inactive_pairs(180);`（180日以上アクティブでないペアと紐づく `pair_members` / `daily_sets` / `answers` / `pair_custom_questions` 等をカスケード削除）

### 稼働確認クエリ
```sql
-- 登録ジョブ一覧
select jobid, jobname, schedule, command, active
from cron.job
order by jobid;

-- 直近の実行履歴
select jobid, status, return_message, start_time, end_time
from cron.job_run_details
order by start_time desc
limit 10;
```

---

## 3. 無料プランの「7日間非アクティブによる一時停止」対策

Supabase 無料プランでは **7日間 API アクセスがないとプロジェクトが自動一時停止** されます。  
リリース初期や開発休止期間中の停止を防ぐため、GitHub Actions ワークフロー [.github/workflows/supabase-keepalive.yml](../.github/workflows/supabase-keepalive.yml) を用意しています（5日ごとに軽量なヘルスチェックを実行・稼働確認済み）。

### 登録済み GitHub Actions Secrets
| Secret 名 | 用途 |
|---|---|
| `SUPABASE_URL` | `https://zfnbyxntyxgmoebvvifu.supabase.co` |
| `SUPABASE_PUBLISHABLE_KEY` | Publishable key（`sb_publishable_...`） |

※GitHub の **Actions > Supabase Keepalive > Run workflow** からいつでも手動テストできます。

---

## 4. 無料プラン使用量の定期確認手順（月1回推奨・`T-017`）

### 無料枠の上限目安
| 指標 | 無料枠上限 | 注意ライン（要検討） | 確認先 |
|---|---|---|---|
| DB 容量 | 500 MB | 350 MB (70%) | [Organization Usage](https://supabase.com/dashboard/org/dyfceywlqwkucpoenkza/usage) |
| Egress（通信量） | 5 GB / 月 | 3.5 GB / 月 (70%) | 同上 |
| MAU（月間アクティブユーザー） | 50,000 | 35,000 (70%) | 同上 |
| Realtime 同時接続 | 200 | 140 | 同上（現在はポーリングのため未使用） |

### 初回ベースライン点検記録（2026-12-13・本番一般公開前）
- **DB 容量**: **14 MB** / 500 MB（2.8%・十分余裕あり）
- **主要テーブル概算行数**: `answers` 105行 (136 kB) / `daily_sets` 58行 (64 kB) / `profiles` 66行 (64 kB) / `pairs` 23行 (96 kB) / `pair_custom_questions` 4行 / `pair_custom_answers` 7行 / `ugc_reports` 0行
- **ペア＆ユーザー数**: 総ペア数 23（直近7日アクティブ 7 / 直近30日 23 / 180日超非アクティブ 0）、Auth ユーザー数 68
- **`pg_cron`**: `cleanup-inactive-pairs-weekly` 有効（直近 11/22・11/29・12/06 すべて `succeeded`）
- **GitHub Actions**: `CI` / `Supabase Keepalive` / `Supabase Weekly Encrypted Backup` / `Deploy Legal Pages` すべて `success`
- **Security Advisor**: ERROR 0件（意図された設計の WARN/INFO のみ）

### DB サイズ・行数・アクティブペア・UGC通報確認 SQL
```sql
-- データベース全体サイズ（上限 500MB）
select pg_size_pretty(pg_database_size(current_database())) as total_db_size;

-- public スキーマのテーブル別サイズと概算行数
select
  relname as table_name,
  n_live_tup as approx_rows,
  pg_size_pretty(pg_total_relation_size(relid)) as total_size
from pg_stat_user_tables
where schemaname = 'public'
order by pg_total_relation_size(relid) desc;

-- アクティブペア数と削除対象候補（180日超）
select
  count(*) as total_pairs,
  count(*) filter (where last_active_at >= now() - interval '7 days') as active_7d,
  count(*) filter (where last_active_at >= now() - interval '30 days') as active_30d,
  count(*) filter (where last_active_at < now() - interval '180 days') as inactive_over_180d
from public.pairs;

-- カスタム質問の UGC 通報件数（直近30日・要確認）
select count(*) as reports_30d
from public.ugc_reports
where created_at >= now() - interval '30 days';
```

### Pro プラン移行の判断基準
- 上記の **注意ライン（70%）** を継続的に超え始めたとき
- 有料ユーザー（ふたりプレミアム課金）の月間売上が Pro プラン費用（$25/月）を上回り、自動日次バックアップや無停止運用を優先したいとき
- **Pro プラン移行後の注意**: Supabase Pro には自動日次バックアップが含まれるため、Egress 節約のため GitHub Actions の週次 `pg_dump`（`.github/workflows/supabase-backup.yml`）は必要に応じて停止または月次へ頻度を下げてください。

### 外部サービスの安全ガード（設定済み・維持確認）
1. **Google AI Studio / GCP 予算上限**: `GEMINI_API_KEY` に紐づく請求アカウントの月間予算アラート・上限を維持。
2. **Expo Push Enhanced Security**: 有効化済み（Supabase Secrets に `EXPO_ACCESS_TOKEN` 登録済み）。
3. **Firebase API キー制限**: Google Cloud Console で Android パッケージ名（`com.garanapop.coupleswipeapp`）＋署名 SHA-1 制限を設定済み。
4. **RevenueCat Sandbox テスト購入遮断**: 本番 Supabase Secrets に `REJECT_SANDBOX_WEBHOOKS=true` を設定済み（`revenuecat-webhook` に加え、`sync-subscription` / `generate-ai-report` の REST API 直接同期でも `is_sandbox: true` を自動除外）。
5. **Edge Functions CORS 厳格化**: `generate-ai-report` / `notify-partner-answered` / `sync-subscription` に `ALLOWED_CORS_ORIGINS`（デフォルト `https://garana-pop.github.io`）を適用済み。
6. **Supabase Auth 匿名サインイン保護**: Redirect URLs 登録および匿名サインイン IP レート制限を設定済み。

---

## 5. 定期バックアップとリストア手順（非公開リポジトリ保存）

Supabase 無料プランには自動日次バックアップが無いため、暗号化バックアップ用の GitHub Actions ワークフロー [.github/workflows/supabase-backup.yml](../.github/workflows/supabase-backup.yml)（毎週月曜 04:00 JST 実行・30日保持）を運用しています。  
公開リポジトリの Actions Artifact からの第三者ダウンロードを防ぐため、暗号化ダンプ（`.sql.gz.gpg`）は **専用の Private リポジトリ [`garana-pop/couple-swipe-backups`](https://github.com/garana-pop/couple-swipe-backups)** の `backups/` ディレクトリへ直接保存されます（保存先が `private: true` でない場合は自動中断する安全ガード付き）。

### 登録する GitHub Actions Secrets（`garana-pop/couple-swipe-app` 側）
| Secret 名 | 値 |
|---|---|
| `SUPABASE_DB_URL` | Supabase ダッシュボードの **Connect > Session pooler**（IPv4 対応 URI） |
| `BACKUP_PASSPHRASE` | 機械生成した高エントロピーの AES256 暗号化パスフレーズ（例: `openssl rand -base64 36`） |
| `BACKUP_REPO_TOKEN` | GitHub の **Settings > Developer settings > Personal access tokens > Fine-grained tokens** で対象を `garana-pop/couple-swipe-backups` **1リポジトリのみ** に絞り、`Contents: Read and write`（＋`Metadata: Read-only`）だけを付与したトークン |
| `BACKUP_REPO`（任意） | 省略時は `garana-pop/couple-swipe-backups`。変更する場合のみ `owner/repo` 形式で指定 |

### 手動リストア手順
Private リポジトリ `garana-pop/couple-swipe-backups` の `backups/` から対象の `.sql.gz.gpg` を取得したあと、ローカルで復号して復元します：

```bash
# 1. 復号と解凍
gpg --decrypt couple-swipe-public-YYYYMMDD-HHMMSS.sql.gz.gpg | gunzip > backup.sql

# 2. 復元先 DB に流し込み（本番へ直接流す前に必ずテスト用 DB で確認すること）
psql "$SUPABASE_DB_URL" -f backup.sql
```

---

## 6. クラッシュ監視（Sentry 無料枠）の有効化手順

アプリには `AppErrorBoundary` とプライバシー配慮済み Sentry 連携（[src/lib/sentry.ts](../src/lib/sentry.ts)・[plugins/withSafeSentry.js](../plugins/withSafeSentry.js)）を組み込んでいます。`EXPO_PUBLIC_SENTRY_DSN` が未設定のときは外部送信を行いません。

1. Sentry（Developer 無料プラン: 月 5,000 エラーまで無料）で React Native プロジェクトを作成し、**DSN** を取得
2. EAS 環境変数へ登録（本番ビルドで自動有効化・`sendDefaultPii: false`・回答やメールは一切非送信）：
   ```bash
   npx eas-cli@latest env:create --name EXPO_PUBLIC_SENTRY_DSN --value "https://<key>@<org>.ingest.sentry.io/<project_id>" --visibility plaintext --environment production
   ```
3. （任意）スタックトレースを自動ソースマップ復元したい場合は、`SENTRY_ORG`・`SENTRY_PROJECT`・`SENTRY_AUTH_TOKEN` も EAS の `production` 環境変数へ登録すると、ビルド時に自動でソースマップがアップロードされます（未登録でもビルドは失敗しません）。

---

## 7. Android App Links（`.well-known/assetlinks.json`）の保守

招待 URL（`https://garana-pop.github.io/couple-swipe-app/?code=...`）を OS 標準カメラやメッセージアプリからタップした際に、ブラウザを経由せず直接 Kotaeai アプリを起動するため、ルートドメイン専用リポジトリ [`garana-pop/garana-pop.github.io`](https://github.com/garana-pop/garana-pop.github.io) で `https://garana-pop.github.io/.well-known/assetlinks.json` を配信しています。

- EAS アップロード鍵の SHA-256 は登録済みです。
- **Google Play ストア経由の本番アプリでも自動検証を通すため**、Google Play Console の **テストとリリース ＞ 設定 ＞ アプリの署名 ＞ アプリ署名鍵証明書（SHA-256）** をコピーし、`garana-pop/garana-pop.github.io` の `.well-known/assetlinks.json` 内 `sha256_cert_fingerprints` 配列へ追記してください。
