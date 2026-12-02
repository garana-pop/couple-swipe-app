# Kotaeai（couple-swipe-app）現状把握ドキュメント・設計図一覧

本フォルダには、現在のコードベース（`v1.0.1` / Expo SDK 58 + Supabase + RevenueCat + Gemini API）を解析して作成した **7種類の設計図** を格納しています。すべて GitHub / VS Code / 各種 Markdown ビューアでレンダリング可能な **Mermaid 記法** で記述しています。

## 図面一覧

| # | 図の種類 | ファイル | 主な内容 |
|---|---|---|---|
| 1 | **コンテキスト図** | [01-context-diagram.md](./01-context-diagram.md) | Kotaeai とユーザー・パートナー・外部サービス（Supabase / Google / RevenueCat / Gemini / Expo Push / GitHub）の関係と境界 |
| 2 | **ユースケース図** | [02-use-case-diagram.md](./02-use-case-diagram.md) | 無料ユーザー・ペア連携済みユーザー・プレミアム会員・運用者／定期ジョブ別のユースケースと `include` / `extend` 関係 |
| 3 | **ER図** | [03-er-diagram.md](./03-er-diagram.md) | Supabase PostgreSQL の全13エンティティ（`public` 12テーブル + `auth.users`）の主キー/外部キー・制約・RLS・RPC一覧 |
| 4 | **クラス図** | [04-class-diagram.md](./04-class-diagram.md) | クライアントのドメイン型・`AppContext` 状態管理・`src/lib/*` サービス層・主要 UI コンポーネントの構造と依存関係 |
| 5 | **シーケンス図** | [05-sequence-diagram.md](./05-sequence-diagram.md) | 起動初期化、ペア作成/参加/再連携、スワイプ回答〜待機〜結果公開、課金同期〜AIレポート生成、Googleアカウント引き継ぎの5本 |
| 6 | **アーキテクチャ図** | [06-architecture-diagram.md](./06-architecture-diagram.md) | モバイル/Webクライアント・Expo Router・Supabase（Auth/DB/RLS/RPC/Edge Functions/pg_cron）・外部連携・CI/CD の全体構成 |
| 7 | **フローチャート** | [07-flowchart.md](./07-flowchart.md) | アプリ全体の画面遷移、当日/過去日の秘密ロック＆ネタバレ防止ロジック、AIレポートのキャッシュ・レート制限・モデルフォールバック処理 |

---

## アプリ現状のクイックサマリー

- **アプリ名 / バージョン**: Kotaeai (`com.garanapop.coupleswipeapp` / `v1.0.1`)
- **コンセプト**: カップル・夫婦向けの「二人同時4択スワイプ価値観診断」アプリ。1日3問に上下左右（`UP`/`DOWN`/`LEFT`/`RIGHT`）で回答し、双方完了するまで相手の回答を厳密にロックする。
- **クライアント基盤**: Expo (~58.0.26) / React Native (0.88.1) / React (19.3.0) / TypeScript (6.0.3) / Expo Router（`src/app/` 配下 8画面）
- **多言語・タイムゾーン**: 8言語（`ja`, `en`, `fr`, `ko`, `ru`, `th`, `zh-Hans`, `zh-Hant`）対応、同梱120問（`q1`〜`q120`）＋DB追加質問（`extra_questions`）の24時間差分同期、ペア基準 IANA タイムゾーン対応。
- **バックエンド基盤**: Supabase PostgreSQL（RLS + Security Definer RPC 群）＋ Deno Edge Functions 4本（`generate-ai-report`, `notify-partner-answered`, `revenuecat-webhook`, `sync-subscription`）＋ `pg_cron` 週次非アクティブペア削除。
- **認証と引き継ぎ**: 初回起動時に匿名認証（`signInAnonymously`）で即時利用開始。設定画面から Google OAuth 連携（`linkIdentity` / `signInWithOAuth`）でデータ保護・復元が可能。さらに5分有効・1回限りの「パートナー再連携コード」で片方の機種変更・再インストール時のデータ移行に対応。
- **課金・AI診断**: Google Play / App Store ＋ RevenueCat による「ふたりプレミアム」（月額／年額、ペアのどちらか1人の契約で2人とも利用可能、自動更新遅延対策の10分猶予バッファあり）。過去未回答日の遡り回答、深層 AI 相性診断レポート、すれ違い／別れの優しい振り返り診断（Google Gemini API）を提供。
