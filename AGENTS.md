This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md

## Task Management (Kotaeai タスク管理表)

タスクの完了・追加・修正・ステータス変更が発生した際は、必ず以下の Google スプレッドシートを最新状態へ更新すること。

- **スプレッドシート**: [Kotaeai タスク管理表](https://docs.google.com/spreadsheets/d/1oUMJkecSzxT6sWtH7O-ADgbsiznNo9MzU3xLmH0yTB4/edit)
- **Spreadsheet ID**: `1oUMJkecSzxT6sWtH7O-ADgbsiznNo9MzU3xLmH0yTB4`（Google Drive `Kotaeai` フォルダ内、`gsheets` CLI で操作）
- **シート構成**: `タスク一覧`（進行中・予定）／`完了`／`不採用`／`マスタ`（プルダウン選択肢と件数サマリー）
- **更新ルール**:
  - **タスク追加時**: `タスク一覧` の末尾に連番 ID（`T-XXX`）・ステータス・カテゴリー・優先度・タスク名・詳細/メモ・対象/マイルストーン・`作成日時`・`更新日時`（いずれも `yyyy/MM/dd HH:mm` JST）を追記する。ステータス／カテゴリー／優先度の値は `マスタ` シートの定義に従う。
  - **着手・内容修正時**: `タスク一覧` の該当行を更新し、`更新日時`（I列）を現在日時（`yyyy/MM/dd HH:mm` JST）に更新する（作業開始時はステータスを `作業中` に変更）。
  - **完了・不採用時**: `gsheets` API 経由の更新では Apps Script の `onEdit` が発火しないため、`ステータス` を `完了`（または `不採用`）にし、`更新日時`（I列）・`完了日時`（J列）（いずれも `yyyy/MM/dd HH:mm` JST）を記入したうえで `完了`（または `不採用`）シート末尾へ追記し、`タスク一覧` の元の行を削除して移動を完了させる。
