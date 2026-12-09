# T-033: QRコードでのマッチング 設計書 ＆ 実装仕様

- **最終更新**: 2026-12-09
- **対象タスク**: T-033（機能開発 / 優先度: 高）
- **対象アプリ**: Kotaeai（Expo SDK 58 / React Native 0.88 + Supabase）
- **ステータス**: 実装・検証完了
- **バックエンド変更**: 不要（既存の `create_pair` / `join_pair` / `issue_pair_relink_code` / `regenerate_invite_code` をそのまま活用・追加サーバーコスト ¥0）

---

## 1. 概要と体験ゴール

隣同士にいるパートナーが 8 文字コードを手入力・コピペする手間をなくし、**「見せる → 読み取る → 数秒でペアリング完了」** の体験を提供する。

あわせて以下の 2 ケースも単一設計でカバーする：

1. **アプリ未インストールのパートナーを対面招待**：スマホ標準カメラで招待 QR を読み取ると既存の招待バナー付き公式 LP（`https://garana-pop.github.io/couple-swipe-app/?code=XXXX`）が開き、ストア導入〜コード自動入力まで途切れず誘導する。
2. **機種変更・再インストール時のパートナー再連携（5分・1回限り）**：再連携コードモーダルにも QR コードを併設し、新端末から読み取るだけで安全に引き継げる（期限切れ時は自動ロック＆グレーアウト）。

---

## 2. QR ペイロード仕様 ＆ セキュリティ設計

### 2-1. エンコード仕様（生成側：`src/lib/qrPairing.ts`）

| 種別 | 埋め込み文字列 | 目的・配慮 |
|---|---|---|
| **通常招待 QR** | `https://garana-pop.github.io/couple-swipe-app/?code=XXXXXXXX`（非日本語は `/en/?code=XXXXXXXX`） | アプリ内スキャナーでは即コード抽出して自動連携、OS 標準カメラでは公式 LP＋ストア導線が開くハイブリッド形式 |
| **再連携 QR（5分・1回限り）** | `couple-swipe-app://?code=XXXXXXXX` | 機密性の高いワンタイムコードが外部 Web アクセスログやブラウザ履歴に残らないカスタムスキーム専用形式 |

### 2-2. デコード ＆ ホワイトリスト検証（`parsePairingQrPayload`）

以下の 3 パターンのみを受理し、正規化後 6〜16 桁の英数字コード（DB `join_pair` の仕様に準拠）を抽出する：

1. `https://garana-pop.github.io/couple-swipe-app`（またはその配下パス）の HTTPS URL で、認証情報・非標準ポートを含まず、`code` または `invite` クエリを持つもの
2. `couple-swipe-app:` スキームで `code` または `invite` クエリを持つもの
3. URL 記号を含まず、空白・ハイフン除去後に全体が `^[A-Z0-9]{6,16}$` に一致する生コード

**防御内容**：
- 上記以外の QR（他社 URL・フィッシング・決済 QR・Wi-Fi QR 等）はクライアント側で即拒否し、`join_pair` RPC を一切呼ばない（15分5回のレート制限浪費を防止）。
- `onBarcodeScanned` の連続発火は `useRef` ロックで 1 検出 1 処理に制御。
- 外部 URL タップ起動のディープリンクは誤操作防止のため従来通り「自動入力＋『連携する』ボタン押下」を維持し、アプリ内 QR スキャナーでの明示的スキャン時のみ即 `joinPair()` を実行。

---

## 3. 技術構成・権限設計

| 要素 | 採用技術・ファイル | 補足 |
|---|---|---|
| **QR コード描画** | `uqr`（ゼロ依存・純 TS）＋ 既存 `react-native-svg`（`src/components/QrCodeSvg.tsx`） | 連続モジュールを行単位で単一 SVG `<Path>` へ圧縮描画。誤り訂正 `M`・Quiet Zone `4`・`#2D2522` × `#FFFFFF` 高コントラスト |
| **QR コード読取** | `expo-camera`（`src/components/QrScannerModal.tsx`） | `CameraView`（背面・`barcodeTypes: ['qr']`・ライト `enableTorch` 切替）。モーダル非表示時・Web 環境ではネイティブカメラ／権限フックをマウントせず、Web では親切なフォールバックカードを表示 |
| **招待 QR モーダル** | `src/components/PairingQrModal.tsx` | 表示中かつフォアグラウンド時のみ段階的バックオフ（5秒→10秒→20秒・最大5分で自動停止）でパートナー参加を自動検知し、完了時に自動閉鎖＆通知 |
| **最小権限設定** | `app.json` / `locales/native/*.json` | `microphonePermission: false` / `recordAudioAndroid: false` でマイク権限を完全除外。全 8 言語の `ios.NSCameraUsageDescription` を追加 |
| **プライバシー配慮** | `web-legal/privacy.html` / `web-legal/en/privacy.html` | カメラ映像は端末内での QR 解析のみに使用し、保存およびサーバー送信は一切行わない旨を明記（Google Play データセーフティ上の新規収集データ増加なし） |

---

## 4. 変更ファイル一覧

- **新規作成**: `src/lib/qrPairing.ts`, `src/components/QrCodeSvg.tsx`, `src/components/PairingQrModal.tsx`, `src/components/QrScannerModal.tsx`, `docs/QR_PAIRING_DESIGN.md`
- **更新**: `package.json`, `package-lock.json`, `app.json`, `src/app/index.tsx`, `locales/native/*.json`（8言語）, `src/i18n/locales/*/common.json`（8言語）, `web-legal/privacy.html`, `web-legal/en/privacy.html`

---

## 5. ビルド・リリース時の注意点

- `expo-camera` はネイティブモジュールおよびカメラ権限を含むため、Expo Go ではそのまま動作確認できるが、**クローズドテスト・本番配信前には新しい EAS ビルド（AAB / IPA）の作成が必要**（タスク管理表 T-034 に統合済み）。
