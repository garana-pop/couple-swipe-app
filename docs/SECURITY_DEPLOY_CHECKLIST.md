# セキュリティ強化（v2）本番反映チェックリスト

作成日: 2026-12-05  
対象プロジェクト: `couple-swipe-app`（Supabase Project Ref: `zfnbyxntyxgmoebvvifu`）

本ドキュメントは、セキュリティ監査・強化（`20261205000000_security_hardening_v2.sql`、Edge Functions 4 関数、Expo クライアント、`web-legal/`、GitHub Actions）を本番環境へ安全に反映するための作業手順書です。

---

## 適用の推奨順序（重要）

既存クライアント（`v1.0.1`）への影響を最小化するため、以下の順序で反映してください。

1. **ローカル品質チェック ＆ Git コミット・プッシュ**（`web-legal/`・GitHub Actions 反映）
2. **Supabase Edge Functions 4 関数の先行デプロイ**（`v1.0.1` / `v1.0.2` 双方と完全互換）
3. **v1.0.2 アプリの EAS ビルド ＆ Play ストア配信**
4. **Supabase DB マイグレーション `20261205000000_security_hardening_v2.sql` の適用**
   - ※ `join_pair` が失敗時に例外ではなく `{ ok: false, error }` JSONB を返す仕様へ変わるため、`v1.0.2` 配信と同時（または配信直後）の適用を推奨します。
   - ※ 先に DB を適用しても、`v1.0.1` 側で既存ペアの通常利用や正しい招待コード入力は正常動作しますが、招待コード入力ミス時のみエラー表示の挙動が変わります。
5. **外部サービス・ダッシュボード設定の確認**（本番公開時に `REJECT_SANDBOX_WEBHOOKS=true` 等）
6. **本番反映後のスモークテスト**

---

## Step 1. ローカル検証 ＆ Git 反映（Web ページ・CI/CD）

```powershell
npx tsc --noEmit
npx expo lint
npm run check:i18n
```

- [ ] 上記 3 コマンドがすべてエラー 0 で通過することを確認
- [ ] `git status` で不要なローカル秘密ファイル（`.env.local` 等）が含まれていないことを確認
- [ ] 変更をコミットして `main` へプッシュ
- [ ] GitHub Actions `Deploy Legal Pages (GitHub Pages)` の成功を確認
- [ ] ブラウザで以下を開き、DevTools コンソールに CSP エラーがないことを確認：
  - `https://garana-pop.github.io/couple-swipe-app/?code=TEST1234`（招待バナー表示・コピー動作）
  - `https://garana-pop.github.io/couple-swipe-app/account-deletion.html`（Google ログイン導線表示）
  - `https://garana-pop.github.io/couple-swipe-app/en/account-deletion.html`

---

## Step 2. Supabase Edge Functions の再デプロイ（4 関数）

`supabase/config.toml` に `verify_jwt = false` が定義されているため、プロジェクトルートからデプロイします（各関数内部で `admin.auth.getUser(token)` または Webhook 署名鍵を厳密検証しています）。

```powershell
npx supabase functions deploy generate-ai-report --project-ref zfnbyxntyxgmoebvvifu
npx supabase functions deploy notify-partner-answered --project-ref zfnbyxntyxgmoebvvifu
npx supabase functions deploy revenuecat-webhook --project-ref zfnbyxntyxgmoebvvifu
npx supabase functions deploy sync-subscription --project-ref zfnbyxntyxgmoebvvifu
```

- [ ] `generate-ai-report` が新規ファイル `supabase/functions/generate-ai-report/bundledQuestions.ts` を同梱して `ACTIVE` でデプロイ完了
- [ ] `notify-partner-answered` が `ACTIVE` でデプロイ完了
- [ ] `revenuecat-webhook` が `ACTIVE` でデプロイ完了
- [ ] `sync-subscription` が `ACTIVE` でデプロイ完了

---

## Step 3. アプリ（v1.0.2）の EAS ビルド ＆ ストア配信

今回の変更には `app.json`（`android.allowBackup: false`）・PKCE 認証強制・`join_pair` 構造化エラー対応・全 8 言語エラー文言追加が含まれるため、ネイティブ再ビルド（AAB）が必要です。

```powershell
npx eas-cli@latest build --profile production --platform android
```

- [ ] `app.json`（`expo.version`）および `package.json`（`version`）が `"1.0.2"` であることを確認
- [ ] 生成された `.aab` を `builds\android\` へ保管
- [ ] Google Play Console からリリース提出・配信（詳細は `docs/UPDATE_PROCEDURE_v1.0.2.md` を参照）

---

## Step 4. Supabase DB マイグレーションの適用

対象ファイル: `supabase/migrations/20261205000000_security_hardening_v2.sql`

### 方法 A: Supabase CLI で適用（推奨）
```powershell
npx supabase db push
```

### 方法 B: Supabase ダッシュボード SQL Editor で適用
1. https://supabase.com/dashboard/project/zfnbyxntyxgmoebvvifu/sql/new を開く
2. `supabase/migrations/20261205000000_security_hardening_v2.sql` の全内容を貼り付けて実行

### 適用後の確認 SQL
SQL Editor で以下を実行し、権限剥奪・新テーブル・関数が正しく反映されていることを確認します：

```sql
-- 1. authenticated ロールから pairs / pair_members 直接 SELECT が剥奪されていること（0件であること）
select table_name, privilege_type
from information_schema.role_table_grants
where grantee in ('anon', 'authenticated')
  and table_schema = 'public'
  and table_name in ('pairs', 'pair_members', 'profiles', 'user_subscriptions', 'action_rate_limits');

-- 2. 新規セキュリティ RPC が作成されていること
select proname
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and proname in (
    'check_and_record_rate_limit',
    'upsert_user_subscription_monotonic',
    'reserve_ai_report_quota',
    'join_pair',
    'issue_pair_relink_code'
  )
order by proname;

-- 3. ai_report_usage_logs の user_id が NULL 許容・payer_user_id / subscription_key_hash が存在すること
select column_name, is_nullable
from information_schema.columns
where table_schema = 'public'
  and table_name = 'ai_report_usage_logs'
  and column_name in ('user_id', 'payer_user_id', 'subscription_key_hash');
```

- [ ] マイグレーションがエラーなく適用完了
- [ ] 上記確認 SQL の結果が想定通り
- [ ] Supabase ダッシュボードの **Advisors > Security Advisor** に新規 `ERROR` が 0 件であることを確認

---

## Step 5. 外部サービス・ダッシュボード設定の確認

### 5-1. Supabase（Auth / Secrets）
- [ ] **Authentication > URL Configuration** の Redirect URLs に以下がすべて登録されていること：
  - `couple-swipe-app://auth/callback`
  - `https://garana-pop.github.io/couple-swipe-app/account-deletion.html`
  - `https://garana-pop.github.io/couple-swipe-app/en/account-deletion.html`
- [ ] **Authentication > Rate Limits / Attack Protection**: 匿名サインイン（Anonymous Sign-Ins）に対する IP レート制限を有効化（必要に応じて CAPTCHA 保護も検討）
- [ ] **【本番一般公開時のみ】Edge Functions Secrets**: クローズドテスト終了後、一般公開直前に以下を登録（テスト中は未設定または `false` のまま）：
  ```text
  REJECT_SANDBOX_WEBHOOKS=true
  ```
- [ ] **Edge Functions CORS 許可オリジン設定（任意・デフォルトは `https://garana-pop.github.io`）**: Web 版を独自ドメイン等でホスティングする場合は以下をカンマ区切りで登録（`*` は無視される）。ローカル Expo Web 開発時のみ一時的に `ALLOW_LOCALHOST_CORS=true` を利用可能：
  ```text
  ALLOWED_CORS_ORIGINS=https://garana-pop.github.io
  ```

### 5-2. Google Cloud / Firebase / Gemini
- [ ] **Firebase API キー制限**: Google Cloud Console の「認証情報」で `google-services.json` の API キーに **Android アプリ制限（パッケージ名 `com.garanapop.coupleswipeapp` ＋ Play アプリ署名 SHA-1 / アップロード鍵 SHA-1）** と **API 制限（Firebase Installations / FCM 等必要最小限）** を設定
- [ ] **Gemini API 請求上限**: `GEMINI_API_KEY` に紐づく請求アカウントに月間予算アラート・上限を設定

### 5-3. Expo / GitHub
- [ ] **Expo Push Enhanced Security**: Expo ダッシュボードで有効化し、Supabase Edge Functions Secrets に `EXPO_ACCESS_TOKEN` を設定
- [ ] **GitHub Actions Secrets**: `SUPABASE_DB_URL` / `BACKUP_PASSPHRASE`（バックアップ用）および `SUPABASE_URL` / `SUPABASE_PUBLISHABLE_KEY`（Keepalive 用）が設定済みであることを確認

---

## Step 6. 本番反映後のスモークテスト（実機）

- [ ] **招待コード総当たり制限**: 誤った招待コードを 5 回連続入力し、6 回目で 15 分ロック（`TOO_MANY_ATTEMPTS`）が実際に発動すること
- [ ] **招待コードワンタイム化**: 新規ペア作成→相手が参加完了後、同じ招待コードが無効化されていること
- [ ] **Google ログイン（PKCE）**: 設定画面の「Google 連携」および「既存データを復元」がエラーなく完了すること
- [ ] **AI 相性診断レポート**: プレミアムペアで生成が成功し、クライアントから辞書を送らなくても自然な日本語／多言語レポートが返ること
- [ ] **パートナー回答プッシュ通知**: 3 問回答完了直後にパートナー端末へ 1 回だけ通知が届き、連打しても二重送信されないこと
- [ ] **Web アカウント削除ページ**: `account-deletion.html` で Google ログイン後に URL の `?code=...` がアドレスバーから自動消去され、別タブや `localStorage` にトークンが残らないこと
