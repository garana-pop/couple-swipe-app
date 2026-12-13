# Kotaeai 多言語ストア掲載情報キット（全8言語・コピペ対応）

Google Play Console（メインのストア掲載情報・定期購入の翻訳・リリースノート・フィーチャーグラフィック）および App Store Connect へそのまま貼り付けられる全8言語分のテキストと素材パスをまとめています。

> すべての文字数制限は `npm run check:store-i18n` で自動検証済みです。ソースデータは `store-assets/i18n/locales/*.json` で一元管理しています。

---

## 0. 対応言語コード一覧 ＆ 素材ファイル対応表

| 言語 | Google Play 言語コード | App Store 言語コード | フィーチャーグラフィック (`1024×500`) | プライバシーポリシー URL |
|---|---|---|---|---|
| 日本語（デフォルト） | `ja-JP` | `ja` | `store-assets/google-play/feature-graphic-1024x500.png` | `https://garana-pop.github.io/couple-swipe-app/privacy.html` |
| 英語（アメリカ） | `en-US` | `en-US` | `store-assets/google-play/localized/en-US/feature-graphic-1024x500.png` | `https://garana-pop.github.io/couple-swipe-app/en/privacy.html` |
| フランス語（フランス） | `fr-FR` | `fr-FR` | `store-assets/google-play/localized/fr-FR/feature-graphic-1024x500.png` | `https://garana-pop.github.io/couple-swipe-app/en/privacy.html` |
| 韓国語 | `ko-KR` | `ko` | `store-assets/google-play/localized/ko-KR/feature-graphic-1024x500.png` | `https://garana-pop.github.io/couple-swipe-app/en/privacy.html` |
| ロシア語 | `ru-RU` | `ru` | `store-assets/google-play/localized/ru-RU/feature-graphic-1024x500.png` | `https://garana-pop.github.io/couple-swipe-app/en/privacy.html` |
| タイ語 | `th` | `th` | `store-assets/google-play/localized/th/feature-graphic-1024x500.png` | `https://garana-pop.github.io/couple-swipe-app/en/privacy.html` |
| 中国語（簡体字） | `zh-CN` | `zh-Hans` | `store-assets/google-play/localized/zh-CN/feature-graphic-1024x500.png` | `https://garana-pop.github.io/couple-swipe-app/en/privacy.html` |
| 中国語（繁体字） | `zh-TW` | `zh-Hant` | `store-assets/google-play/localized/zh-TW/feature-graphic-1024x500.png` | `https://garana-pop.github.io/couple-swipe-app/en/privacy.html` |

### グラフィック・スクリーンショットの一括再生成コマンド
```powershell
# 全7言語のフィーチャーグラフィック（1024x500 PNG）を一括生成
powershell -ExecutionPolicy Bypass -File scripts/build-store-i18n-assets.ps1

# 実機で撮影した多言語スクショを raw/<言語コード>/ に配置したあと、提出用1080x1920 PNGを一括生成
# 例: store-assets/google-play/screenshots/raw/en-US/01-home.jpg 〜 06-ai-report.jpg
powershell -ExecutionPolicy Bypass -File scripts/build-store-i18n-assets.ps1 -Screenshots
```

---

## 日本語（デフォルト） — Google Play: `ja-JP` / App Store: `ja`

- **フィーチャーグラフィック**: `store-assets/google-play/feature-graphic-1024x500.png`
- **法務ページ**: `https://garana-pop.github.io/couple-swipe-app/privacy.html` / `https://garana-pop.github.io/couple-swipe-app/terms.html` / `https://garana-pop.github.io/couple-swipe-app/account-deletion.html`

### アプリ名（26 / 30文字）
```text
Kotaeai - 毎日3問の質問が会話のきっかけに
```

### Google Play 簡単な説明（79 / 80文字）
```text
カップル・夫婦など　1日3問（4択）で価値観をわかちあい、会話のタネに。「知っているつもり」を毎日少しずつ更新。積み重なった回答のAI分析も。【完全広告なし】
```

### 詳しい説明（1329 / 4,000文字）
```text
「知っているつもり」の相手を、毎日少しずつ、また新しく知っていく。そして会話のタネが生まれる。

Kotaeai（コタエアイ）は、カップル・同棲中・夫婦・パートナー同士が、1日3問（4択）で答え合うふたりだけの時間をつくるコミュニケーションアプリです。
「やっぱり気が合うね」と笑い合ったり、「へぇ、そっち派だったんだ」と新しい一面に気づいたり——毎日たった30秒の答え合わせが、ふたりの会話と理解をゆっくり育てていきます。

■ 毎日、少しずつの積み重ねが形になる
・毎日0時に3問だけ届く無理のないペース
・上下左右の4方向スワイプ（4択）で、気負わず直感で答えられる
・ふたりとも答え終わるまで相手の回答は秘密。だからこそ、相手の色に染まらない素直な本音に出会える
・答え合った日々が増えるほど、ホーム画面の「ふたりの木」が静かに育ち、触れると揺れたり葉や花びらが舞ったりします（100日ごとに新しい木が芽吹きます）
・Android ホーム画面ウィジェットに対応。連続日数や今日のステータス、木の成長をひと目で確認（アプリロック時はプライバシー保護表示）

■ ふたりの時間を邪魔しない、静かで安心なつくり
・完全広告なし。ポップアップやバナーに邪魔されず、ふたりだけの空間に集中
・ライト／ダーク／OS連動のダークモード対応で、夜のリラックスタイムにも目に優しい
・メールアドレス登録不要で匿名スタート。QRコードや招待コードですぐにペア連携
・生体認証・パスコードによるアプリロック機能＆機種変更時のGoogleアカウント引き継ぎ対応

■ 時間が経つほど楽しくなる、ふたりの記録
・しばらくして同じ質問が再び届いたとき、「前の自分たち」との変化を比べられる
・「回答カレンダー」や「月間・年間リキャップ（まとめカード）」で、ふたりが向き合ってきた歩みを振り返れる
・プライバシーに配慮したカードで、その日の答え合わせやリキャップをそっとシェア

■ ふたりプレミアムプラン（任意・定期購入）
どちらか1人の加入で、パートナーも追加料金なしで一緒に使えます。
・答え忘れた過去のお題へ、回答カレンダーからいつでも遡って回答＆ネタバレ防止付きで結果解放
・ふたりだけのオリジナル4択質問を月30問まで作成・予約公開できる「二人の質問」
・積み重なった回答の傾向から、ふたりの特徴やすれ違い予防のヒントを優しくまとめる「AI分析レポート」

【定期購入について】
・年額プラン：¥3,000 / 年（月額プラン比 50% OFF・月250円相当・2人共有）
・月額プラン：¥500 / 月（2人共有）
・お支払いは Google Play アカウントへ請求され、次回更新の24時間前までに Google Play の「定期購入」から解約しない限り自動更新されます。
・アプリ内または Web ページからいつでもアカウントとデータを削除できます（アカウント削除だけでは定期購入は自動解約されないため、Google Play 側での解約手続きをお願いします）。

※AI分析レポートはコミュニケーション支援・エンターテインメントを目的とした参考情報です。
```

### リリースノート / What's new（207 / 500文字）
```text
・Android ホーム画面ウィジェットに対応しました（今日のステータス・連続日数・ふたりの木の成長をひと目で確認）。
・月間／年間リキャップ（まとめカード）機能と、ライト／ダーク／OS連動のダークモードを追加しました。
・ホーム画面の「ふたりの木」の成長進捗表示と、タッチで揺れる・葉が舞う演出を追加しました。
・QRコードペア連携、生体認証アプリロック、完全広告なし、全8言語対応を引き続きご利用いただけます。
```

### Google Play 定期購入の翻訳（収益化 ＞ 商品 ＞ 定期購入）
| 商品 ID | 名前（≤55） | 説明（≤80） | 特典リスト（各≤40） |
|---|---|---|---|
| `couple_swipe_yearly` | ふたりプレミアム（年額） (12) | 1人の加入で2人とも利用可能。月額比50% OFFで過去回答・質問作成・AI分析を解放。 (44) | 1人の加入でパートナーも無料共有 (16)<br>過去の未回答日へいつでも遡って回答 (17)<br>ふたり専用カスタム質問＆AI分析レポート (20)<br>月額プラン比50% OFFのお得な年額 (19) |
| `couple_swipe_monthly` | ふたりプレミアム（月額） (12) | 1人の加入で2人とも利用可能。過去日の遡り回答・質問作成・AI分析を解放。 (37) | 1人の加入でパートナーも無料共有 (16)<br>過去の未回答日へいつでも遡って回答 (17)<br>ふたり専用カスタム質問＆AI分析レポート (20)<br>いつでもGoogle Playから解約可能 (21) |

### App Store Connect 向け（iOS 公開時）
- **サブタイトル（21 / 30文字）**: `毎日少しずつ、お互いを知っていく質問アプリ`
- **プロモーションテキスト（73 / 170文字）**: `カップル・夫婦など、1日3問（4択）で毎日少しずつお互いを知っていくアプリ。揃うまで秘密だから本音がわかり、会話のタネが生まれます。完全広告なし。`
- **キーワード（64 / 100文字）**: `カップル,夫婦,質問,会話,価値観,毎日,スワイプ,AI分析,恋愛,同棲,遠距離,結婚,パートナー,ふたり,広告なし,コタエアイ`

---

## 英語（アメリカ） — Google Play: `en-US` / App Store: `en-US`

- **フィーチャーグラフィック**: `store-assets/google-play/localized/en-US/feature-graphic-1024x500.png`
- **法務ページ**: `https://garana-pop.github.io/couple-swipe-app/en/privacy.html` / `https://garana-pop.github.io/couple-swipe-app/en/terms.html` / `https://garana-pop.github.io/couple-swipe-app/en/account-deletion.html`

### アプリ名（27 / 30文字）
```text
Kotaeai - 3 Daily Questions
```

### Google Play 簡単な説明（78 / 80文字）
```text
3 daily 4-choice questions for couples. Spark talks, get closer & AI. Ad-free.
```

### 詳しい説明（2774 / 4,000文字）
```text
Get to know the person you thought you knew—a little more each day, sparking fresh conversations along the way.

Kotaeai is a calm daily communication app for couples, married partners, and duos, built around 3 four-choice questions a day.
Laugh when you pick the same answer, or discover a surprising new side of each other when you don't—just 30 seconds a day gently deepens your talks and understanding.

■ Small Daily Moments That Add Up
• 3 fresh questions delivered every day at midnight—an effortless daily pace
• Intuitive 4-way swipe (up, down, left, right) makes sharing your honest take easy
• Answers stay secret until both partners finish, so you always hear each other's true thoughts
• Watch your Couple Tree quietly grow on Home—tap to see it sway and drop seasonal leaves, sprouting a new tree every 100 days
• Android Home Screen Widget shows today's status, streak, and tree growth at a glance (with automatic privacy masking when App Lock is on)

■ Quiet, Private, and Completely Ad-Free
• 100% ad-free—no pop-ups or banners interrupting your time together
• Light, Dark, and System theme support for comfortable evening reading
• Start anonymously with no email required; pair instantly via QR code or invite code
• Biometric/passcode App Lock and optional Google sign-in backup for device transfers

■ A Shared Story That Gets Richer Over Time
• When a question returns later, compare how your views have evolved since last time
• Look back with the Answer Calendar and Monthly/Yearly Recap summary cards
• Share your daily match or recap with privacy-friendly share cards

■ Duo Premium (Optional Auto-Renewing Subscription)
Only one partner needs to subscribe—your partner enjoys every Premium feature at no extra cost.
• Catch Up on Missed Days: Tap any past date on the calendar to answer missed questions and unlock results (answers stay spoiler-protected until you finish)
• Custom "Our Questions": Create up to 30 original 4-choice questions per month and schedule them to reveal to both of you on the same day
• AI Insights Report: Gently summarizes your patterns from accumulated answers and offers thoughtful tips to prevent misunderstandings

[Subscription Information]
• Available as an Annual Plan (50% off vs. monthly) or Monthly Plan, shared by both partners.
• Pricing is shown in your local currency in the store before purchase.
• Payment is charged to your store account and renews automatically unless canceled at least 24 hours before the renewal date in your store subscription settings.
• You can delete your account and data anytime in-app or via our web page (note: deleting your account does not automatically cancel an active store subscription).

*AI Insights Reports are intended for conversation support and entertainment.
```

### リリースノート / What's new（333 / 500文字）
```text
• Added Android Home Screen Widget for today's status, streak, and Couple Tree progress.
• Added Monthly & Yearly Recap summary cards and full Dark Mode (Light / Dark / System).
• Added Couple Tree growth progress & gentle touch sway/falling-leaf animations.
• Still 100% ad-free with QR pairing, biometric App Lock, and 8 languages.
```

### Google Play 定期購入の翻訳（収益化 ＞ 商品 ＞ 定期購入）
| 商品 ID | 名前（≤55） | 説明（≤80） | 特典リスト（各≤40） |
|---|---|---|---|
| `couple_swipe_yearly` | Duo Premium (Annual) (20) | 1 plan covers both partners. 50% off monthly—unlock catch-up, custom Qs & AI. (77) | 1 plan covers both partners (27)<br>Answer missed past days anytime (31)<br>Custom questions & AI insights (30)<br>Save 50% vs. monthly billing (28) |
| `couple_swipe_monthly` | Duo Premium (Monthly) (21) | 1 plan covers both partners. Unlock past catch-up, custom questions & AI. (73) | 1 plan covers both partners (27)<br>Answer missed past days anytime (31)<br>Custom questions & AI insights (30)<br>Cancel anytime in store settings (32) |

### App Store Connect 向け（iOS 公開時）
- **サブタイトル（29 / 30文字）**: `Daily 3 Questions, Real Talks`
- **プロモーションテキスト（165 / 170文字）**: `For couples & partners: 3 daily 4-choice questions that spark real talks and update what you know about each other every day. Secret until both finish. 100% ad-free.`
- **キーワード（94 / 100文字）**: `couples,partner,marriage,questions,conversation,daily,values,swipe,adfree,love,relationship,ai`

---

## フランス語（フランス） — Google Play: `fr-FR` / App Store: `fr-FR`

- **フィーチャーグラフィック**: `store-assets/google-play/localized/fr-FR/feature-graphic-1024x500.png`
- **法務ページ**: `https://garana-pop.github.io/couple-swipe-app/en/privacy.html` / `https://garana-pop.github.io/couple-swipe-app/en/terms.html` / `https://garana-pop.github.io/couple-swipe-app/en/account-deletion.html`

### アプリ名（30 / 30文字）
```text
Kotaeai - 3 questions par jour
```

### Google Play 簡単な説明（80 / 80文字）
```text
3 questions/jour en couple pour mieux se connaître, discuter et analyser par IA.
```

### 詳しい説明（2974 / 4,000文字）
```text
Redécouvrir chaque jour celui ou celle qu'on croyait déjà connaître — et faire naître de vraies discussions.

Kotaeai est une application de communication pour couples, partenaires et conjoints qui crée chaque jour un moment à deux autour de 3 questions à 4 choix.
Rire ensemble quand vos réponses se rejoignent ou découvrir une facette inattendue quand elles diffèrent : 30 secondes par jour suffisent pour nourrir le dialogue et votre compréhension mutuelle.

■ De petits rendez-vous quotidiens qui comptent
• 3 nouvelles questions variées livrées chaque jour à minuit à un rythme doux
• Un swipe intuitif dans 4 directions (haut, bas, gauche, droite) pour répondre spontanément
• Les réponses restent secrètes jusqu'à ce que vous ayez fini tous les deux, pour des avis 100 % sincères
• « L'arbre du duo » grandit sur l'accueil, frémit au toucher en laissant tomber feuilles ou pétales, et fait naître un nouvel arbre tous les 100 jours
• Widget d'écran d'accueil Android : suivez votre statut du jour, votre série et votre arbre d'un coup d'œil (masqué si le verrouillage est actif)

■ Un espace calme, privé et sans aucune publicité
• 100 % sans publicité : aucun pop-up ni bannière pour interrompre votre bulle à deux
• Mode sombre complet (Clair / Sombre / Système) pour un confort visuel le soir
• Démarrage anonyme sans e-mail, association instantanée par QR code ou code d'invitation
• Verrouillage par biométrie/code et sauvegarde Google en option lors d'un changement de téléphone

■ Des souvenirs qui s'enrichissent avec le temps
• Lorsqu'une question revient plus tard, comparez l'évolution de vos réponses par rapport au passé
• Revivez votre parcours grâce au calendrier de réponses et aux cartes Récap mensuel / annuel
• Partagez votre moment du jour ou votre récap avec une carte respectueuse de votre vie privée

■ Duo Premium (abonnement optionnel)
Un seul abonnement suffit : votre partenaire profite de toutes les fonctions Premium sans frais supplémentaires.
• Rattrapage des jours passés : répondez aux questions manquées depuis le calendrier tout en gardant la réponse de l'autre cachée jusqu'à la fin
• « Nos questions » personnalisées : créez jusqu'à 30 questions originales à 4 choix par mois et programmez leur date de révélation commune
• Rapport d'analyse IA : synthétise avec bienveillance vos tendances à partir de vos réponses accumulées et propose des pistes pour éviter les malentendus

[À propos de l'abonnement]
• Formule Annuelle (-50 % par rapport au mensuel) ou Mensuelle, partagée pour le couple.
• Le tarif dans votre devise s'affiche dans la boutique avant confirmation.
• Renouvellement automatique sauf annulation au moins 24 h avant l'échéance dans les paramètres de votre boutique.
• Suppression du compte et des données possible à tout moment dans l'app ou sur le Web (la suppression du compte ne résilie pas automatiquement l'abonnement).

*Les rapports d'analyse IA sont destinés à enrichir le dialogue et au divertissement.
```

### リリースノート / What's new（345 / 500文字）
```text
• Nouveau widget d'écran d'accueil Android (statut du jour, série et arbre du duo).
• Ajout des cartes Récap mensuel/annuel et du mode sombre complet (Clair / Sombre / Système).
• Progression de l'arbre du duo et animations douces au toucher (feuilles qui tombent).
• Toujours 100 % sans pub, avec QR code, verrouillage biométrique et 8 langues.
```

### Google Play 定期購入の翻訳（収益化 ＞ 商品 ＞ 定期購入）
| 商品 ID | 名前（≤55） | 説明（≤80） | 特典リスト（各≤40） |
|---|---|---|---|
| `couple_swipe_yearly` | Duo Premium (Annuel) (20) | 1 forfait pour 2. -50 % vs mensuel : rattrapage, questions perso et analyse IA. (79) | 1 abonnement partagé pour deux (30)<br>Rattrapez les jours passés au choix (35)<br>Questions perso et analyse IA (29)<br>-50 % par rapport au forfait mensuel (36) |
| `couple_swipe_monthly` | Duo Premium (Mensuel) (21) | 1 forfait pour 2 : rattrapage des jours passés, questions perso et analyse IA. (78) | 1 abonnement partagé pour deux (30)<br>Rattrapez les jours passés au choix (35)<br>Questions perso et analyse IA (29)<br>Résiliable à tout moment sur le store (37) |

### App Store Connect 向け（iOS 公開時）
- **サブタイトル（30 / 30文字）**: `3 questions/jour pour discuter`
- **プロモーションテキスト（160 / 170文字）**: `En couple ou entre partenaires : 3 questions par jour pour mieux se connaître, lancer des discussions et suivre votre évolution. Secret jusqu'au bout, sans pub.`
- **キーワード（94 / 100文字）**: `couple,partenaire,questions,dialogue,conversation,valeurs,quotidien,swipe,sanspub,amour,ia,duo`

---

## 韓国語 — Google Play: `ko-KR` / App Store: `ko`

- **フィーチャーグラフィック**: `store-assets/google-play/localized/ko-KR/feature-graphic-1024x500.png`
- **法務ページ**: `https://garana-pop.github.io/couple-swipe-app/en/privacy.html` / `https://garana-pop.github.io/couple-swipe-app/en/terms.html` / `https://garana-pop.github.io/couple-swipe-app/en/account-deletion.html`

### アプリ名（24 / 30文字）
```text
Kotaeai - 매일 3문항이 대화의 시작
```

### Google Play 簡単な説明（78 / 80文字）
```text
커플·부부 하루 3문항(4지선다)으로 가치관을 나누고 대화의 씨앗을. 매일 조금씩 서로를 새롭게 알아가며 AI 분석까지. [완전 광고 없음]
```

### 詳しい説明（1382 / 4,000文字）
```text
‘잘 안다고 생각했던’ 상대를 매일 조금씩, 다시 새롭게 알아가는 시간. 그리고 자연스럽게 피어나는 대화의 씨앗.

Kotaeai는 커플·동거 중·부부·파트너가 하루 3문항(4지선다)에 답하며 둘만의 시간을 만드는 소통 앱입니다.
“역시 잘 통하네” 하고 웃음이 터지기도, “어, 이런 면도 있었어?” 하며 새로운 모습을 발견하기도 해요. 매일 30초의 작은 답 맞추기가 두 사람의 대화와 이해를 천천히 키워 갑니다.

■ 매일 조금씩 쌓이는 둘만의 시간
• 매일 0시에 딱 3문항만 도착하는 부담 없는 페이스
• 상하좌우 4방향 스와이프(4지선다)로 고민 없이 직관적으로 답변
• 둘 다 답을 마칠 때까지 상대의 답은 비밀. 눈치 보지 않고 솔직한 본심을 만날 수 있어요
• 함께 답한 날이 늘어날수록 홈 화면의 ‘두 사람의 나무’가 자라며, 터치하면 살랑 흔들리고 잎이 흩날려요 (100일마다 새 나무가 싹틉니다)
• Android 홈 화면 위젯 지원: 오늘의 상태·연속 일수·나무 성장을 한눈에 확인 (앱 잠금 시 프라이버시 자동 보호)

■ 둘만의 시간을 방해하지 않는 조용하고 안전한 설계
• 완전 광고 없음. 팝업이나 배너 방해 없이 오직 두 사람의 공간에 집중
• 라이트·다크·시스템 연동 다크 모드 지원으로 밤에도 눈이 편안해요
• 이메일 없이 익명으로 바로 시작, QR코드나 초대 코드로 간편하게 페어 연결
• 생체 인증·비밀번호 앱 잠금 및 기기 변경 시 Google 계정 백업·복원 지원

■ 시간이 쌓일수록 더 즐거워지는 기록
• 시간이 지나 같은 질문이 다시 도착했을 때, ‘예전의 우리’와 달라진 점을 비교
• ‘답변 캘린더’와 ‘월간·연간 리캡(요약 카드)’으로 함께 걸어온 날들을 한눈에 회고
• 프라이버시를 배려한 카드로 오늘의 답 맞추기와 리캡을 가볍게 공유

■ 둘이서 프리미엄 (선택 구독)
둘 중 한 명만 구독하면 파트너도 추가 비용 없이 함께 이용할 수 있습니다.
• 놓친 과거 날짜의 질문을 답변 캘린더에서 언제든 따라잡고 스포일러 방지 상태로 결과 공개
• 둘만의 오리지널 4지선다 질문을 월 30개까지 만들고 공개일을 예약하는 ‘우리의 질문’
• 쌓여 온 답변 경향을 바탕으로 두 사람의 특징과 엇갈림 예방 팁을 다정하게 정리하는 ‘AI 분석 리포트’

[정기 결제 안내]
• 연간 플랜(월간 대비 50% 할인) 및 월간 플랜 제공, 1인 결제로 2인 공유.
• 결제 금액은 구매 전 스토어 화면에 현지 통화로 표시됩니다.
• 갱신 24시간 전까지 스토어 구독 설정에서 해지하지 않으면 자동 갱신됩니다.
• 앱 또는 웹에서 언제든 계정과 데이터를 삭제할 수 있습니다 (계정 삭제만으로 구독은 자동 해지되지 않으므로 스토어에서 해지해 주세요).

※ AI 분석 리포트는 커플 소통 지원 및 엔터테인먼트 목적의 참고 정보입니다.
```

### リリースノート / What's new（194 / 500文字）
```text
• Android 홈 화면 위젯을 추가했습니다 (오늘 상태·연속 일수·두 사람의 나무 성장 한눈에 확인).
• 월간/연간 리캡 요약 카드와 다크 모드(라이트/다크/시스템 연동)를 추가했습니다.
• 두 사람의 나무 성장 진행도 표시와 터치 흔들림·낙엽 연출을 더했습니다.
• 완전 광고 없음, QR 페어 연결, 생체 인증 앱 잠금, 8개 언어 지원.
```

### Google Play 定期購入の翻訳（収益化 ＞ 商品 ＞ 定期購入）
| 商品 ID | 名前（≤55） | 説明（≤80） | 特典リスト（各≤40） |
|---|---|---|---|
| `couple_swipe_yearly` | 둘이서 프리미엄 (연간) (13) | 1인 구독으로 2인 공유. 월간 대비 50% 할인으로 과거 답변·질문 만들기·AI 분석 해제. (52) | 1명만 구독해도 파트너 무료 공유 (18)<br>놓친 지난 날짜 언제든 다시 답변 (18)<br>커스텀 질문 만들기 & AI 분석 리포트 (22)<br>월간 플랜 대비 50% 할인 혜택 (18) |
| `couple_swipe_monthly` | 둘이서 프리미엄 (월간) (13) | 1인 구독으로 2인 공유. 지난 질문 따라잡기·커스텀 질문·AI 분석 리포트 해제. (46) | 1명만 구독해도 파트너 무료 공유 (18)<br>놓친 지난 날짜 언제든 다시 답변 (18)<br>커스텀 질문 만들기 & AI 분석 리포트 (22)<br>스토어 설정에서 언제든 해지 가능 (18) |

### App Store Connect 向け（iOS 公開時）
- **サブタイトル（20 / 30文字）**: `매일 조금씩 서로를 알아가는 질문 앱`
- **プロモーションテキスト（92 / 170文字）**: `커플·부부가 하루 3문항(4지선다)으로 매일 조금씩 서로를 알아가는 소통 앱. 둘 다 답할 때까지 비밀이라 본심이 전해지고 대화의 씨앗이 자랍니다. 완전 광고 없음.`
- **キーワード（46 / 100文字）**: `커플,부부,연인,질문,대화,가치관,매일,스와이프,AI분석,연애,동거,광고없음,커플앱`

---

## ロシア語 — Google Play: `ru-RU` / App Store: `ru`

- **フィーチャーグラフィック**: `store-assets/google-play/localized/ru-RU/feature-graphic-1024x500.png`
- **法務ページ**: `https://garana-pop.github.io/couple-swipe-app/en/privacy.html` / `https://garana-pop.github.io/couple-swipe-app/en/terms.html` / `https://garana-pop.github.io/couple-swipe-app/en/account-deletion.html`

### アプリ名（29 / 30文字）
```text
Kotaeai - 3 вопроса для бесед
```

### Google Play 簡単な説明（78 / 80文字）
```text
3 вопроса в день для пар: темы для бесед, ближе каждый день и ИИ. Без рекламы.
```

### 詳しい説明（2564 / 4,000文字）
```text
Каждый день узнавать человека, которого, казалось бы, уже хорошо знаешь, чуть-чуть заново — и находить тёплые поводы для разговора.

Kotaeai — спокойное приложение для общения пар, супругов и партнёров, которое создаёт ежедневную традицию из 3 вопросов с 4 вариантами ответа.
Улыбнуться, когда ответы совпали, или удивиться, открыв партнёра с новой стороны — всего 30 секунд в день бережно углубляют ваш диалог и взаимопонимание.

■ Маленькие шаги каждый день обретают форму
• По 3 новых вопроса каждый день в полночь — лёгкий и комфортный ритм
• Интуитивный свайп в 4 стороны (вверх, вниз, влево, вправо) без лишних усилий
• Ответы скрыты, пока не ответят оба — вы всегда видите искреннее мнение друг друга
• «Дерево пары» тихо растёт на главном экране, мягко колышется и роняет листья при касании, а каждые 100 дней появляется новое дерево
• Виджет для главного экрана Android: статус дня, серия и рост дерева с одного взгляда (скрывается при включённой блокировке)

■ Спокойное пространство без рекламы и с заботой о приватности
• Полностью без рекламы: никаких всплывающих окон и баннеров, только вы двое
• Поддержка тёмной темы (Светлая / Тёмная / Как в системе) для комфорта вечером
• Анонимный старт без почты, мгновенное подключение пары по QR-коду или коду приглашения
• Защита приложения биометрией/паролем и резервная привязка Google для переноса на новое устройство

■ История, которая со временем становится ещё интереснее
• Когда вопрос возвращается спустя время, сравните, как изменились ваши взгляды
• «Календарь ответов» и карточки итогов месяца и года (Recap) сохранят ваш общий путь
• Делитесь результатом дня или итогами с помощью приватной карточки

■ Duo Premium (подписка по желанию)
Достаточно одной подписки на пару — второй партнёр получает полный доступ без доплат.
• Пропущенные дни: отвечайте на прошлые вопросы из календаря в любое время (ответ партнёра скрыт до завершения)
• «Наши вопросы»: создавайте до 30 собственных вопросов с 4 вариантами в месяц и назначайте общую дату открытия
• ИИ-отчёт анализа: бережно подводит итоги по накопленным ответам и подсказывает, как избегать недопонимания

[О подписке]
• Годовой (выгода 50% против месячного) или месячный план для обоих партнёров.
• Цена в вашей валюте показывается в магазине перед оплатой.
• Автопродление можно отключить не позднее чем за 24 часа до конца периода в настройках подписок магазина.
• Аккаунт и данные можно удалить в приложении или на сайте (удаление аккаунта не отменяет подписку автоматически).

*ИИ-отчёты носят рекомендательный и развлекательный характер.
```

### リリースノート / What's new（317 / 500文字）
```text
• Добавлен виджет для главного экрана Android (статус дня, серия и прогресс дерева пары).
• Новые карточки итогов месяца/года (Recap) и полная поддержка тёмной темы.
• Прогресс роста дерева пары и анимация колыхания/листопада при касании.
• Полностью без рекламы, QR-подключение, биометрическая блокировка и 8 языков.
```

### Google Play 定期購入の翻訳（収益化 ＞ 商品 ＞ 定期購入）
| 商品 ID | 名前（≤55） | 説明（≤80） | 特典リスト（各≤40） |
|---|---|---|---|
| `couple_swipe_yearly` | Duo Premium (Годовой) (21) | 1 подписка на двоих, -50% к месячной цене: прошлые дни, свои вопросы и ИИ. (74) | 1 подписка работает для обоих (29)<br>Ответы на пропущенные дни (25)<br>Свои вопросы и ИИ-анализ (24)<br>Выгода 50% при оплате за год (28) |
| `couple_swipe_monthly` | Duo Premium (Месячный) (22) | 1 подписка на двоих: прошлые дни в календаре, свои вопросы и ИИ-анализ. (71) | 1 подписка работает для обоих (29)<br>Ответы на пропущенные дни (25)<br>Свои вопросы и ИИ-анализ (24)<br>Отмена в любой момент в магазине (32) |

### App Store Connect 向け（iOS 公開時）
- **サブタイトル（28 / 30文字）**: `3 вопроса в день для общения`
- **プロモーションテキスト（154 / 170文字）**: `Для пар и супругов: 3 вопроса в день, которые рождают живые беседы и помогают каждый день узнавать друг друга ближе. Ответы скрыты до финала. Без рекламы.`
- **キーワード（92 / 100文字）**: `пара,супруги,вопросы,общение,беседа,ценности,каждыйдень,свайп,безрекламы,любовь,ии,отношения`

---

## タイ語 — Google Play: `th` / App Store: `th`

- **フィーチャーグラフィック**: `store-assets/google-play/localized/th/feature-graphic-1024x500.png`
- **法務ページ**: `https://garana-pop.github.io/couple-swipe-app/en/privacy.html` / `https://garana-pop.github.io/couple-swipe-app/en/terms.html` / `https://garana-pop.github.io/couple-swipe-app/en/account-deletion.html`

### アプリ名（26 / 30文字）
```text
Kotaeai - คำถามวันละ 3 ข้อ
```

### Google Play 簡単な説明（77 / 80文字）
```text
คำถามวันละ 3 ข้อให้คู่รักรู้จักกันมากขึ้นทุกวัน ชวนคุยง่าย มีสรุป AI ไร้โฆษณา
```

### 詳しい説明（2393 / 4,000文字）
```text
ทำความรู้จักคนที่คุณ "คิดว่ารู้จักดีแล้ว" ให้มากขึ้นอีกนิดในทุกๆ วัน พร้อมจุดประกายบทสนทนาดีๆ ระหว่างกัน

Kotaeai คือแอปสื่อสารสำหรับคู่รัก คู่แต่งงาน และคนสำคัญ ที่ชวนสร้างเวลาส่วนตัวของสองเราผ่านคำถาม 4 ตัวเลือกวันละ 3 ข้อ
ยิ้มไปด้วยกันเมื่อใจตรงกัน หรือค้นพบมุมใหม่ๆ ที่คาดไม่ถึงเมื่อคำตอบต่างกัน — เพียงวันละ 30 วินาทีก็ค่อยๆ เติมเต็มความเข้าใจและเรื่องชวนคุยของทั้งคู่

■ เรื่องเล็กๆ ที่ทำทุกวัน ค่อยๆ เติบโตเป็นความผูกพัน
• ส่งคำถามใหม่วันละ 3 ข้อเวลาเที่ยงคืน ในจังหวะที่สบายๆ ไม่กดดัน
• ปัด 4 ทิศทาง (ขึ้น ลง ซ้าย ขวา) ตอบตามความรู้สึกได้ทันที
• เก็บคำตอบเป็นความลับจนกว่าจะตอบครบทั้งคู่ จึงได้เห็นความคิดที่แท้จริงของอีกฝ่ายโดยไม่เกรงใจ
• "ต้นไม้ของสองเรา" บนหน้าแรกค่อยๆ เติบโต แตะแล้วไหวเบาๆ พร้อมใบไม้โปรยปราย และแตกต้นใหม่ทุกๆ 100 วัน
• รองรับวิดเจ็ตหน้าจอโฮม Android ดูสถานะวันนี้ สถิติต่อเนื่อง และความคืบหน้าของต้นไม้ได้ทันที (ซ่อนข้อมูลอัตโนมัติเมื่อเปิดล็อกแอป)

■ พื้นที่ส่วนตัวที่สงบ ปลอดภัย และไม่มีโฆษณาเลย
• ไม่มีโฆษณา 100% ไม่มีป๊อปอัปหรือแบนเนอร์มาคั่นเวลาของสองเรา
• รองรับโหมดมืดเต็มรูปแบบ (สว่าง / มืด / ตามระบบ) สบายตาทุกช่วงเวลา
• เริ่มต้นแบบไม่ระบุตัวตนได้ทันที ไม่ต้องใช้อีเมล จับคู่ทันใจด้วย QR โค้ดหรือรหัสเชิญ
• รองรับการล็อกแอปด้วยสแกนนิ้ว/ใบหน้าหรือรหัสผ่าน และผูกบัญชี Google เพื่อย้ายเครื่อง

■ บันทึกความทรงจำที่ยิ่งผ่านไปยิ่งน่ากลับมาดู
• เมื่อคำถามเดิมวนกลับมาอีกครั้ง เปรียบเทียบดูได้ว่าทั้งคู่เปลี่ยนแปลงไปอย่างไรจากครั้งก่อน
• ย้อนดูเส้นทางของทั้งคู่ผ่าน "ปฏิทินคำตอบ" และการ์ดสรุปรายเดือน/รายปี (Recap)
• แชร์การ์ดสรุปประจำวันหรือรีแคปแบบใส่ใจความเป็นส่วนตัว

■ แพ็กเกจพรีเมียมคู่รัก (สมัครสมาชิกเพิ่มเติม)
สมัครเพียงคนเดียว อีกฝ่ายก็ใช้ฟีเจอร์พรีเมียมทั้งหมดได้ฟรีไม่มีค่าใช้จ่ายเพิ่ม
• ตอบย้อนหลังวันที่พลาดจากปฏิทินคำตอบได้ทุกเมื่อ พร้อมซ่อนคำตอบอีกฝ่ายจนกว่าคุณจะตอบครบ
• "คำถามของสองเรา" สร้างคำถาม 4 ตัวเลือกแบบเฉพาะตัวได้สูงสุดเดือนละ 30 ข้อ พร้อมตั้งวันเปิดคำถามพร้อมกัน
• "รายงานวิเคราะห์ AI" สรุปแนวโน้มจากคำตอบที่สะสมมาอย่างอ่อนโยน พร้อมคำแนะนำช่วยลดความไม่เข้าใจกัน

[ข้อมูลการสมัครสมาชิก]
• มีให้เลือกทั้งรายปี (คุ้มกว่า 50% เมื่อเทียบกับรายเดือน) และรายเดือน ใช้ร่วมกันได้ทั้งคู่
• ราคาจะแสดงเป็นสกุลเงินท้องถิ่นบนสโตร์ก่อนยืนยันการชำระเงิน
• ต่ออายุอัตโนมัติเว้นแต่จะยกเลิกอย่างน้อย 24 ชั่วโมงก่อนครบรอบในการตั้งค่าการสมัครสมาชิกของสโตร์
• ลบบัญชีและข้อมูลได้ทุกเมื่อในแอปหรือหน้าเว็บ (การลบบัญชีไม่ได้ยกเลิกการสมัครสมาชิกอัตโนมัติ กรุณายกเลิกในสโตร์ด้วย)

*รายงานวิเคราะห์ AI จัดทำขึ้นเพื่อช่วยเสริมการสื่อสารและความบันเทิงเท่านั้น
```

### リリースノート / What's new（288 / 500文字）
```text
• เพิ่มวิดเจ็ตหน้าจอโฮม Android ดูสถานะวันนี้ สถิติต่อเนื่อง และความคืบหน้าของต้นไม้ได้ทันที
• เพิ่มการ์ดสรุปรายเดือน/รายปี (Recap) และโหมดมืด (สว่าง / มืด / ตามระบบ)
• เพิ่มแถบความคืบหน้าและเอฟเฟกต์แตะต้นไม้ไหวพร้อมใบไม้ร่วง
• ไร้โฆษณา 100% จับคู่ด้วย QR โค้ด ล็อกแอป และรองรับครบ 8 ภาษา
```

### Google Play 定期購入の翻訳（収益化 ＞ 商品 ＞ 定期購入）
| 商品 ID | 名前（≤55） | 説明（≤80） | 特典リスト（各≤40） |
|---|---|---|---|
| `couple_swipe_yearly` | พรีเมียมคู่รัก (รายปี) (22) | สมัครคนเดียวใช้ได้ 2 คน ประหยัด 50% ปลดล็อกตอบย้อนหลัง สร้างคำถาม และ AI (72) | สมัคร 1 คน แชร์ฟรีให้คู่ของคุณ (30)<br>ตอบคำถามวันย้อนหลังที่พลาดได้ (29)<br>สร้างคำถามของสองเรา & รายงาน AI (31)<br>ประหยัด 50% เมื่อเทียบกับรายเดือน (33) |
| `couple_swipe_monthly` | พรีเมียมคู่รัก (รายเดือน) (25) | สมัครคนเดียวใช้ได้ 2 คน ปลดล็อกตอบย้อนหลัง สร้างคำถามของสองเรา และรายงาน AI (75) | สมัคร 1 คน แชร์ฟรีให้คู่ของคุณ (30)<br>ตอบคำถามวันย้อนหลังที่พลาดได้ (29)<br>สร้างคำถามของสองเรา & รายงาน AI (31)<br>ยกเลิกได้ทุกเมื่อในตั้งค่าสโตร์ (31) |

### App Store Connect 向け（iOS 公開時）
- **サブタイトル（28 / 30文字）**: `รู้จักกันมากขึ้น วันละ 3 ข้อ`
- **プロモーションテキスト（138 / 170文字）**: `สำหรับคู่รักและคนสำคัญ: คำถาม 4 ตัวเลือกวันละ 3 ข้อ ช่วยชวนคุยและรู้จักกันมากขึ้นทุกวัน เก็บเป็นความลับจนกว่าจะตอบครบทั้งคู่ ไม่มีโฆษณาเลย`
- **キーワード（84 / 100文字）**: `คู่รัก,แฟน,แต่งงาน,คำถาม,ชวนคุย,ทุกวัน,ปัด,ไม่มีโฆษณา,ความสัมพันธ์,สื่อสาร,AI,สองเรา`

---

## 中国語（簡体字） — Google Play: `zh-CN` / App Store: `zh-Hans`

- **フィーチャーグラフィック**: `store-assets/google-play/localized/zh-CN/feature-graphic-1024x500.png`
- **法務ページ**: `https://garana-pop.github.io/couple-swipe-app/en/privacy.html` / `https://garana-pop.github.io/couple-swipe-app/en/terms.html` / `https://garana-pop.github.io/couple-swipe-app/en/account-deletion.html`

### アプリ名（20 / 30文字）
```text
Kotaeai - 每天3题开启彼此对话
```

### Google Play 簡単な説明（49 / 80文字）
```text
情侣伴侣每天3题四选一，轻松聊出共同话题。每天多了解彼此一点，更有累计答题AI分析。【全程无广告】
```

### 詳しい説明（976 / 4,000文字）
```text
每天一点点，重新认识那个你“以为很了解”的人，让自然的话题悄然生发。

Kotaeai 是一款面向情侣、同居伴侣与夫妻的双人沟通应用，用每天 3 道四选一问答，为你们留出专属的片刻时光。
选到同一个答案时会心一笑，答案不同时发出“原来你是这一派！”的新鲜感——每天短短 30 秒，让彼此的对话与理解慢慢生长。

■ 每天一点点的积累，看得见的陪伴
• 每天 0 点准时送达 3 道新题，轻松无负担
• 上下左右四方向滑动（四选一），无需纠结，凭直觉轻松作答
• 双方都答完前严格保密，不迎合、不剧透，看见彼此最真实的想法
• 首页的「双人之树」随答题天数静静长大，轻触会微微摇曳并飘落树叶花瓣，每满 100 天还会萌发新树
• 支持 Android 桌面小组件：一眼查看今日状态、连续天数与双人之树进度（开启应用锁时自动隐私遮罩）

■ 不被打扰的静谧双人空间
• 全程完全无广告：没有弹窗与横幅打扰，专注于属于两人的时光
• 支持深色模式（浅色 / 深色 / 跟随系统），夜晚使用同样舒适护眼
• 无需邮箱即可匿名开始，扫码（QR 码）或输入邀请码即刻完成配对
• 支持生物识别与密码应用锁，并可选绑定 Google 账号用于换机同步

■ 越往后越有意思的双人记录
• 隔一段时间再次遇到同一道题时，可对比“以前的我们”与现在的变化
• 通过「答题日历」与「月度 / 年度回顾卡片」，珍藏一路同行的点滴变化
• 使用保护隐私的分享卡片，轻轻记录今天的答案对照或阶段回顾

■ 双人高级版（可选订阅）
只需一人开通，伴侣无需额外付费即可一起使用全部功能。
• 往日补答：在答题日历中随时补答漏掉的过去题目，并在答完前保持防剧透
• 「双人自定义提问」：每月可创作最多 30 道专属四选题，并预约同一天向两人公开
• 「AI 分析报告」：结合日积月累的答题倾向，温柔梳理双人特点与减少误会的小建议

【订阅说明】
• 提供年付方案（相比月付立省 50%）与月付方案，一人开通两人共享。
• 实际价格将在付款前按商店当地货币显示。
• 订阅将自动续费，如需取消请在续费前至少 24 小时前往应用商店订阅管理中操作。
• 可随时在应用内或网页端删除账号与数据（删除账号不会自动取消商店订阅，请另行在商店取消）。

※ AI 分析报告仅供沟通参考与日常娱乐。
```

### リリースノート / What's new（148 / 500文字）
```text
• 新增 Android 桌面小组件，一眼查看今日状态、连续天数与双人之树进度。
• 新增月度/年度回顾总结卡片与深色模式（浅色 / 深色 / 跟随系统）。
• 新增双人之树成长进度显示，以及轻触摇曳与飘落树叶的细腻动画。
• 持续提供全程无广告、QR 码配对、生物识别应用锁与 8 种语言支持。
```

### Google Play 定期購入の翻訳（収益化 ＞ 商品 ＞ 定期購入）
| 商品 ID | 名前（≤55） | 説明（≤80） | 特典リスト（各≤40） |
|---|---|---|---|
| `couple_swipe_yearly` | 双人高级版（年付） (9) | 一人开通两人共享，比月付省50%，解锁补答、自定义提问与AI分析。 (33) | 一人开通，伴侣免费共享 (11)<br>日历随时补答漏答的往日题目 (13)<br>双人自定义提问与AI分析报告 (14)<br>比月付方案立省50%更划算 (13) |
| `couple_swipe_monthly` | 双人高级版（月付） (9) | 一人开通两人共享，解锁往日补答、双人自定义提问与AI分析报告。 (31) | 一人开通，伴侣免费共享 (11)<br>日历随时补答漏答的往日题目 (13)<br>双人自定义提问与AI分析报告 (14)<br>随时可在应用商店取消订阅 (12) |

### App Store Connect 向け（iOS 公開時）
- **サブタイトル（14 / 30文字）**: `每天多了解彼此一点的双人问答`
- **プロモーションテキスト（54 / 170文字）**: `情侣与夫妻每天3题四选一，慢慢分享价值观，自然聊出新话题。双方答完前保密，看见最真实的彼此。全程完全无广告。`
- **キーワード（39 / 100文字）**: `情侣,夫妻,伴侣,问答,聊天,话题,价值观,每天,滑动,无广告,AI分析,感情`

---

## 中国語（繁体字） — Google Play: `zh-TW` / App Store: `zh-Hant`

- **フィーチャーグラフィック**: `store-assets/google-play/localized/zh-TW/feature-graphic-1024x500.png`
- **法務ページ**: `https://garana-pop.github.io/couple-swipe-app/en/privacy.html` / `https://garana-pop.github.io/couple-swipe-app/en/terms.html` / `https://garana-pop.github.io/couple-swipe-app/en/account-deletion.html`

### アプリ名（20 / 30文字）
```text
Kotaeai - 每天3題開啟彼此對話
```

### Google Play 簡単な説明（53 / 80文字）
```text
情侶伴侶每天3題四選一，輕鬆分享價值觀並開啟話題。每天多認識彼此一點，還有累計答題AI分析。【完全無廣告】
```

### 詳しい説明（980 / 4,000文字）
```text
每天一點點，重新認識那個你「以為很了解」的人，讓自然的對話悄悄發生。

Kotaeai 是一款為情侶、同居伴侶與夫妻打造的雙人溝通 App，透過每天 3 道四選一問答，留住專屬兩人的片刻時光。
選到相同答案時會心一笑，答案不同時發現「原來你是這一派！」的新鮮感——每天短短 30 秒，讓彼此的對話與理解慢慢滋長。

■ 每天一點點的累積，看得見的陪伴
• 每天 0 點準時送達 3 道新題，輕鬆無負擔的節奏
• 上下左右四方向滑動（四選一），憑直覺輕鬆回答真心話
• 雙方都完成前全程保密，不迎合、不劇透，看見彼此最真實的想法
• 首頁的「雙人之樹」隨作答天數靜靜長大，輕觸會微微搖曳並飄落樹葉花瓣，每滿 100 天還會萌發新樹
• 支援 Android 主畫面小工具：一眼查看今日狀態、連續天數與雙人之樹進度（開啟 App 鎖定時自動隱私遮罩）

■ 不被打擾的靜謐雙人空間
• 完全無廣告：沒有彈窗與橫幅干擾，專注於兩人的專屬時光
• 支援深色模式（淺色／深色／跟隨系統），夜晚使用同樣柔和護眼
• 免註冊信箱即可匿名開始，掃描 QR 碼或輸入邀請碼立刻完成配對
• 支援生物辨識／密碼 App 鎖定，並可選綁定 Google 帳號方便換機移轉

■ 越往後越有意思的雙人紀錄
• 隔段時間再次遇到相同題目時，可對照「以前的我們」與現在的變化
• 透過「答題日曆」與「月度／年度回顧卡片」，珍藏一路同行的點滴變化
• 使用重視隱私的分享卡片，輕鬆留下今天的對答紀錄或階段回顧

■ 雙人進階方案（可選訂閱）
只要其中一人訂閱，伴侶免額外付費即可一起使用全部功能。
• 過往補答：點擊答題日曆上的未答日期隨時補答，完成前對方答案仍保持隱藏
• 「兩人的題目」：每月可建立最多 30 道原創四選一題目，並預約同一天向兩人公開
• 「AI 分析報告」：依據日積月累的作答傾向，溫柔整理兩人特色與減少誤會的小建議

【訂閱說明】
• 提供年訂方案（較月訂省 50%）與月訂方案，一人訂閱兩人共享。
• 實際費用將於付款前以商店當地幣別顯示。
• 訂閱將自動續訂，若欲取消請於續訂日前至少 24 小時至商店訂閱設定操作。
• 可隨時於 App 內或網頁刪除帳號與資料（刪除帳號不會自動取消商店訂閱，請另至商店取消）。

※ AI 分析報告僅供溝通參考與日常娛樂之用。
```

### リリースノート / What's new（149 / 500文字）
```text
• 新增 Android 主畫面小工具，一眼查看今日狀態、連續天數與雙人之樹進度。
• 新增月度／年度回顧總結卡片與深色模式（淺色／深色／跟隨系統）。
• 新增雙人之樹成長進度顯示，以及輕觸搖曳與落葉飄散的柔和動畫。
• 持續提供完全無廣告、QR 碼配對、生物辨識 App 鎖定與 8 種語言支援。
```

### Google Play 定期購入の翻訳（収益化 ＞ 商品 ＞ 定期購入）
| 商品 ID | 名前（≤55） | 説明（≤80） | 特典リスト（各≤40） |
|---|---|---|---|
| `couple_swipe_yearly` | 雙人進階方案（年訂） (10) | 一人訂閱兩人共享，較月訂省50%，解鎖補答、自訂題目與AI分析。 (32) | 一人訂閱，伴侶免費共享 (11)<br>日曆隨時補答漏答的過往題目 (13)<br>兩人的自訂題目與AI分析報告 (14)<br>較月訂方案立省50%更划算 (13) |
| `couple_swipe_monthly` | 雙人進階方案（月訂） (10) | 一人訂閱兩人共享，解鎖過往補答、自訂題目與AI分析報告。 (28) | 一人訂閱，伴侶免費共享 (11)<br>日曆隨時補答漏答的過往題目 (13)<br>兩人的自訂題目與AI分析報告 (14)<br>隨時可於商店設定取消訂閱 (12) |

### App Store Connect 向け（iOS 公開時）
- **サブタイトル（14 / 30文字）**: `每天多認識彼此一點的雙人問答`
- **プロモーションテキスト（52 / 170文字）**: `情侶與夫妻每天3題四選一，慢慢分享價值觀，自然聊出新話題。雙方完成前保密，看見最真實的彼此。完全無廣告。`
- **キーワード（39 / 100文字）**: `情侶,夫妻,伴侶,問答,聊天,話題,價值觀,每天,滑動,無廣告,AI分析,感情`

---
