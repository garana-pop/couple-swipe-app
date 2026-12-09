// Authoritative server-side bundled question catalog (q1..q180)
// Source: src/constants/questions.ts + src/i18n/locales/ja/questions.json
// Eliminates client-supplied questionCatalog prompt injection in generate-ai-report.

export interface AuthoritativeQuestionMeta {
  category: string;
  title: string;
  choices: Record<"UP" | "DOWN" | "LEFT" | "RIGHT", string>;
  matchRule: "exact" | "mirror_up_down";
}

export const BUNDLED_QUESTION_CATALOG: Readonly<Record<string, AuthoritativeQuestionMeta>> = {
  "q1": {
    "category": "暮らし・価値観",
    "title": "どっちが家事に厳しい？",
    "choices": {
      "UP": "絶対に私",
      "DOWN": "確実に相手",
      "LEFT": "どちらも同じくらい",
      "RIGHT": "どちらもゆるい"
    },
    "matchRule": "mirror_up_down"
  },
  "q2": {
    "category": "休日の過ごし方",
    "title": "理想の休日はどう過ごしたい？",
    "choices": {
      "UP": "アクティブにお出かけ",
      "DOWN": "家で一日中のんびり",
      "LEFT": "各自好きなことする",
      "RIGHT": "友達も交えてワイワイ"
    },
    "matchRule": "exact"
  },
  "q3": {
    "category": "記念日・イベント",
    "title": "記念日や誕生日の過ごし方は？",
    "choices": {
      "UP": "全力でサプライズしたい",
      "DOWN": "事前に相談して決めたい",
      "LEFT": "美味しいご飯があれば十分",
      "RIGHT": "自然体でいつも通りがいい"
    },
    "matchRule": "exact"
  },
  "q4": {
    "category": "暮らし・価値観",
    "title": "部屋の片付け・掃除の頻度は？",
    "choices": {
      "UP": "毎日こまめに綺麗にしたい",
      "DOWN": "週末にまとめて掃除派",
      "LEFT": "気になった時だけでOK",
      "RIGHT": "ルンバや外注に頼りたい"
    },
    "matchRule": "exact"
  },
  "q5": {
    "category": "暮らし・価値観",
    "title": "朝型と夜型、二人はどっち？",
    "choices": {
      "UP": "完全な朝型",
      "DOWN": "夜更かししがちな夜型",
      "LEFT": "平日は朝型・休日は夜型",
      "RIGHT": "その日の気分次第"
    },
    "matchRule": "exact"
  },
  "q6": {
    "category": "暮らし・価値観",
    "title": "寝るときの部屋の明るさと音は？",
    "choices": {
      "UP": "真っ暗・無音じゃないと無理",
      "DOWN": "豆電球くらいの明かりが安心",
      "LEFT": "テレビや音楽を流しながら",
      "RIGHT": "いつでもどこでも寝られる"
    },
    "matchRule": "exact"
  },
  "q7": {
    "category": "暮らし・価値観",
    "title": "エアコンの温度設定、理想は？",
    "choices": {
      "UP": "夏は涼しく・冬は暖かく快適重視",
      "DOWN": "少し控えめで節電意識",
      "LEFT": "季節の風をなるべく感じたい",
      "RIGHT": "相手に合わせるよ"
    },
    "matchRule": "exact"
  },
  "q8": {
    "category": "暮らし・価値観",
    "title": "どっちが準備に時間がかかる？",
    "choices": {
      "UP": "私の方が時間がかかる",
      "DOWN": "相手の方が時間がかかる",
      "LEFT": "二人とも早い方",
      "RIGHT": "二人ともゆっくり派"
    },
    "matchRule": "mirror_up_down"
  },
  "q9": {
    "category": "暮らし・価値観",
    "title": "物の捨てやすさ（断捨離タイプ）は？",
    "choices": {
      "UP": "使わなければすぐ捨てる派",
      "DOWN": "思い出の品は取っておきたい派",
      "LEFT": "売れるならフリマに出す派",
      "RIGHT": "相手が決めてくれたら従う"
    },
    "matchRule": "exact"
  },
  "q10": {
    "category": "暮らし・価値観",
    "title": "ペットを飼うならどっち派？",
    "choices": {
      "UP": "ワンちゃん派",
      "DOWN": "ネコちゃん派",
      "LEFT": "小動物や魚など",
      "RIGHT": "飼わずに身軽でいたい"
    },
    "matchRule": "exact"
  },
  "q11": {
    "category": "暮らし・価値観",
    "title": "お風呂に入るタイミングは？",
    "choices": {
      "UP": "帰宅後すぐ入りたい",
      "DOWN": "寝る直前にゆっくり",
      "LEFT": "朝シャワー派",
      "RIGHT": "日によってバラバラ"
    },
    "matchRule": "exact"
  },
  "q12": {
    "category": "暮らし・価値観",
    "title": "理想の住まいのエリアは？",
    "choices": {
      "UP": "駅チカ・利便性重視の都心",
      "DOWN": "自然が多く静かな郊外",
      "LEFT": "職場へのアクセス最優先",
      "RIGHT": "おしゃれなカフェが多い街"
    },
    "matchRule": "exact"
  },
  "q13": {
    "category": "コミュニケーション",
    "title": "ケンカした後の仲直りスタイルは？",
    "choices": {
      "UP": "その日のうちに話し合って解決",
      "DOWN": "一晩寝て頭を冷やしてから",
      "LEFT": "美味しいものや差し入れで和解",
      "RIGHT": "気づいたら自然に戻っている"
    },
    "matchRule": "exact"
  },
  "q14": {
    "category": "コミュニケーション",
    "title": "連絡（LINE・メッセージ）の頻度は？",
    "choices": {
      "UP": "何気ないこともこまめに送りたい",
      "DOWN": "用事がある時だけで十分",
      "LEFT": "1日1回「おやすみ」くらい",
      "RIGHT": "電話でサクッと話す方が好き"
    },
    "matchRule": "exact"
  },
  "q15": {
    "category": "愛情表現",
    "title": "嬉しい愛情表現はどれ？",
    "choices": {
      "UP": "「好き」「ありがとう」の言葉",
      "DOWN": "ハグや手をつなぐスキンシップ",
      "LEFT": "ちょっとしたプレゼントや差し入れ",
      "RIGHT": "家事や予定を気遣う行動"
    },
    "matchRule": "exact"
  },
  "q16": {
    "category": "コミュニケーション",
    "title": "どっちが先に「ごめん」と言うことが多い？",
    "choices": {
      "UP": "私から謝ることが多い",
      "DOWN": "相手から謝ることが多い",
      "LEFT": "お互いすぐ謝る方",
      "RIGHT": "そもそもあまり揉めない"
    },
    "matchRule": "mirror_up_down"
  },
  "q17": {
    "category": "コミュニケーション",
    "title": "相談したいとき、相手に求めるのは？",
    "choices": {
      "UP": "まずは共感して話を聞いてほしい",
      "DOWN": "的確なアドバイスや解決策",
      "LEFT": "おいしいものを一緒に食べて気分転換",
      "RIGHT": "そっと見守ってほしい"
    },
    "matchRule": "exact"
  },
  "q18": {
    "category": "愛情表現",
    "title": "外を歩くとき、手をつなぎたい？",
    "choices": {
      "UP": "いつでもつなぎたい！",
      "DOWN": "人目が少ないところなら",
      "LEFT": "腕を組むくらいがちょうどいい",
      "RIGHT": "隣を歩くだけで十分"
    },
    "matchRule": "exact"
  },
  "q19": {
    "category": "コミュニケーション",
    "title": "一人の時間はどれくらい必要？",
    "choices": {
      "UP": "毎日少しでも一人の時間が欲しい",
      "DOWN": "週に数時間あれば十分",
      "LEFT": "ずっと一緒でも全然平気",
      "RIGHT": "忙しい時期だけ一人になりたい"
    },
    "matchRule": "exact"
  },
  "q20": {
    "category": "コミュニケーション",
    "title": "どっちがやきもち焼き？",
    "choices": {
      "UP": "私の方がやきもち焼き",
      "DOWN": "相手の方がやきもち焼き",
      "LEFT": "二人とも少し妬く方",
      "RIGHT": "二人ともおおらか"
    },
    "matchRule": "mirror_up_down"
  },
  "q21": {
    "category": "愛情表現",
    "title": "記念日以外のサプライズ、どう思う？",
    "choices": {
      "UP": "するのもされるのも大好き！",
      "DOWN": "ちょっと照れるけど嬉しい",
      "LEFT": "小さな差し入れくらいがベスト",
      "RIGHT": "サプライズより普段の安定感"
    },
    "matchRule": "exact"
  },
  "q22": {
    "category": "コミュニケーション",
    "title": "スマホのパスコード、お互いに共有する？",
    "choices": {
      "UP": "教えても全然問題ない",
      "DOWN": "緊急時用なら共有してもいい",
      "LEFT": "プライバシーはそれぞれ守りたい",
      "RIGHT": "気にしたこともない"
    },
    "matchRule": "exact"
  },
  "q23": {
    "category": "コミュニケーション",
    "title": "どっちが甘えん坊だと思う？",
    "choices": {
      "UP": "私の方が甘えん坊",
      "DOWN": "相手の方が甘えん坊",
      "LEFT": "二人とも甘えたいタイプ",
      "RIGHT": "二人ともサバサバ系"
    },
    "matchRule": "mirror_up_down"
  },
  "q24": {
    "category": "コミュニケーション",
    "title": "疲れているとき、パートナーにしてほしいことは？",
    "choices": {
      "UP": "話を聞いたりよしよししてほしい",
      "DOWN": "美味しいご飯を用意してほしい",
      "LEFT": "そっとしておいて寝かせてほしい",
      "RIGHT": "一緒に笑える動画や映画を観たい"
    },
    "matchRule": "exact"
  },
  "q25": {
    "category": "お金・将来",
    "title": "お金の使い方のタイプは？",
    "choices": {
      "UP": "計画的にしっかり貯蓄派",
      "DOWN": "今の経験や楽しみに使う派",
      "LEFT": "投資や運用で増やしたい派",
      "RIGHT": "必要な時は惜しまず使う派"
    },
    "matchRule": "exact"
  },
  "q26": {
    "category": "お金・将来",
    "title": "二人の共通財布・お金の管理方法は？",
    "choices": {
      "UP": "共通口座を作ってそこから払う",
      "DOWN": "項目ごとに担当を決める",
      "LEFT": "立て替えて都度精算（アプリ等）",
      "RIGHT": "おおよそで気にしない"
    },
    "matchRule": "exact"
  },
  "q27": {
    "category": "お金・将来",
    "title": "高い買い物をするとき、相手に相談する？",
    "choices": {
      "UP": "数万円以上なら必ず相談する",
      "DOWN": "自分のお小遣い範囲なら事後報告",
      "LEFT": "大きな家電や家具だけ相談",
      "RIGHT": "金額に関わらず何でも話す"
    },
    "matchRule": "exact"
  },
  "q28": {
    "category": "お金・将来",
    "title": "外食の予算感覚（普段のデート）は？",
    "choices": {
      "UP": "安くて美味しいお店を開拓したい",
      "DOWN": "雰囲気の良いお店で少し贅沢したい",
      "LEFT": "普段は節約・たまに高級店",
      "RIGHT": "おうちご飯が一番"
    },
    "matchRule": "exact"
  },
  "q29": {
    "category": "お金・将来",
    "title": "5年後、どんな暮らしをしていたい？",
    "choices": {
      "UP": "今より広いお家でまったり",
      "DOWN": "仕事も趣味もアクティブに挑戦",
      "LEFT": "旅行にたくさん行ける余裕ある生活",
      "RIGHT": "変わらず笑顔で過ごせていればOK"
    },
    "matchRule": "exact"
  },
  "q30": {
    "category": "お金・将来",
    "title": "どっちが衝動買いしやすい？",
    "choices": {
      "UP": "私の方が衝動買いしがち",
      "DOWN": "相手の方が衝動買いしがち",
      "LEFT": "二人とも慎重派",
      "RIGHT": "二人とも気に入ったら即決派"
    },
    "matchRule": "mirror_up_down"
  },
  "q31": {
    "category": "お金・将来",
    "title": "プレゼントの選び方で嬉しいのは？",
    "choices": {
      "UP": "事前に欲しいものをリクエストする",
      "DOWN": "相手が考えて選んでくれたもの",
      "LEFT": "一緒に買い物に行って選ぶ",
      "RIGHT": "モノより食事や旅行の体験"
    },
    "matchRule": "exact"
  },
  "q32": {
    "category": "お金・将来",
    "title": "老後はどこで過ごしたい？",
    "choices": {
      "UP": "便利な都会のマンション",
      "DOWN": "温泉地や自然豊かな場所",
      "LEFT": "海外移住や二拠点生活に憧れる",
      "RIGHT": "地元や今の街の近く"
    },
    "matchRule": "exact"
  },
  "q33": {
    "category": "食・好み",
    "title": "今夜のご飯、気分はどれ？",
    "choices": {
      "UP": "ほっこり和食",
      "DOWN": "がっつりお肉・洋食",
      "LEFT": "イタリアン・おしゃれ系",
      "RIGHT": "ラーメン・中華・エスニック"
    },
    "matchRule": "exact"
  },
  "q34": {
    "category": "食・好み",
    "title": "自炊と外食・デリバリーのバランスは？",
    "choices": {
      "UP": "なるべく毎日自炊したい",
      "DOWN": "平日は自炊・週末は外食",
      "LEFT": "無理せずデリバリーも活用",
      "RIGHT": "美味しいお店に食べに行きたい"
    },
    "matchRule": "exact"
  },
  "q35": {
    "category": "食・好み",
    "title": "朝ごはんは食べる派？",
    "choices": {
      "UP": "和食（ご飯・味噌汁）派",
      "DOWN": "パン・コーヒー派",
      "LEFT": "軽くフルーツやヨーグルト",
      "RIGHT": "朝は食べない・飲まない派"
    },
    "matchRule": "exact"
  },
  "q36": {
    "category": "食・好み",
    "title": "辛い料理は得意？",
    "choices": {
      "UP": "激辛も大歓迎！",
      "DOWN": "ピリ辛くらいがちょうどいい",
      "LEFT": "ちょっと苦手かも",
      "RIGHT": "全く食べられない"
    },
    "matchRule": "exact"
  },
  "q37": {
    "category": "食・好み",
    "title": "食後のデザートは？",
    "choices": {
      "UP": "甘いものは別腹！毎日でもOK",
      "DOWN": "週末やご褒美のときだけ",
      "LEFT": "フルーツくらいがちょうどいい",
      "RIGHT": "甘いものよりしょっぱいおつまみ派"
    },
    "matchRule": "exact"
  },
  "q38": {
    "category": "食・好み",
    "title": "コーヒーとお茶、よく飲むのは？",
    "choices": {
      "UP": "断然コーヒー派",
      "DOWN": "緑茶・ほうじ茶など日本茶派",
      "LEFT": "紅茶・ハーブティー派",
      "RIGHT": "お水や炭酸水が多い"
    },
    "matchRule": "exact"
  },
  "q39": {
    "category": "食・好み",
    "title": "お酒との付き合い方は？",
    "choices": {
      "UP": "家でも外でも飲むのが好き",
      "DOWN": "外食や特別な日だけ飲む",
      "LEFT": "ほぼ飲まない・ソフトドリンク派",
      "RIGHT": "おつまみだけ一緒に楽しみたい"
    },
    "matchRule": "exact"
  },
  "q40": {
    "category": "食・好み",
    "title": "メニューを決めるとき、どっちが早い？",
    "choices": {
      "UP": "私の方が即決する",
      "DOWN": "相手の方が即決する",
      "LEFT": "二人ともすぐ決まる",
      "RIGHT": "二人とも優柔不断で迷う"
    },
    "matchRule": "mirror_up_down"
  },
  "q41": {
    "category": "旅行・お出かけ",
    "title": "旅行の計画スタイルは？",
    "choices": {
      "UP": "分単位できっちりスケジュール派",
      "DOWN": "大まかな行き先だけ決めてノープラン",
      "LEFT": "食べたいお店だけリストアップ",
      "RIGHT": "相手にお任せして楽しむ派"
    },
    "matchRule": "exact"
  },
  "q42": {
    "category": "旅行・お出かけ",
    "title": "次の連休に行くならどこがいい？",
    "choices": {
      "UP": "温泉旅館でひたすら癒やされる",
      "DOWN": "テーマパークや観光地を満喫",
      "LEFT": "海外や南国リゾートへ",
      "RIGHT": "グルメ目的の食べ歩き旅"
    },
    "matchRule": "exact"
  },
  "q43": {
    "category": "旅行・お出かけ",
    "title": "旅行の荷造りはいつやる？",
    "choices": {
      "UP": "数日前から完璧に準備",
      "DOWN": "前日の夜にパパッと",
      "LEFT": "当日の朝バタバタと",
      "RIGHT": "最小限の荷物で現地調達派"
    },
    "matchRule": "exact"
  },
  "q44": {
    "category": "休日の過ごし方",
    "title": "二人で映画を観るならどのジャンル？",
    "choices": {
      "UP": "アクション・SF・スリラー",
      "DOWN": "コメディ・ハートフル系",
      "LEFT": "恋愛・ヒューマンドラマ",
      "RIGHT": "アニメ・ドキュメンタリー"
    },
    "matchRule": "exact"
  },
  "q45": {
    "category": "休日の過ごし方",
    "title": "雨の日のデート、何したい？",
    "choices": {
      "UP": "おうちで映画・ゲーム三昧",
      "DOWN": "美術館や水族館へ",
      "LEFT": "大型ショッピングモールでぶらぶら",
      "RIGHT": "スーパー銭湯や岩盤浴でリフレッシュ"
    },
    "matchRule": "exact"
  },
  "q46": {
    "category": "旅行・お出かけ",
    "title": "移動手段で一番好きなのは？",
    "choices": {
      "UP": "ドライブ（車）で自由に",
      "DOWN": "新幹線・電車で駅弁を楽しみながら",
      "LEFT": "飛行機で一気に遠くへ",
      "RIGHT": "近場を自転車や散歩で"
    },
    "matchRule": "exact"
  },
  "q47": {
    "category": "休日の過ごし方",
    "title": "写真や動画、お出かけ先でよく撮る？",
    "choices": {
      "UP": "思い出に残したいからたくさん撮る",
      "DOWN": "景色や料理だけ少し撮る",
      "LEFT": "二人の自撮りもよく撮る",
      "RIGHT": "撮るより目に焼き付けたい派"
    },
    "matchRule": "exact"
  },
  "q48": {
    "category": "旅行・お出かけ",
    "title": "宿泊先を選ぶとき一番重視するのは？",
    "choices": {
      "UP": "お風呂・温泉の充実度",
      "DOWN": "ご飯（朝食・夕食）の美味しさ",
      "LEFT": "立地の良さとコスパ",
      "RIGHT": "お部屋の雰囲気・おしゃれさ"
    },
    "matchRule": "exact"
  },
  "q49": {
    "category": "二人の関係",
    "title": "どっちがインドア派だと思う？",
    "choices": {
      "UP": "私の方がインドア派",
      "DOWN": "相手の方がインドア派",
      "LEFT": "二人ともおうち好き",
      "RIGHT": "二人ともアウトドア好き"
    },
    "matchRule": "mirror_up_down"
  },
  "q50": {
    "category": "二人の関係",
    "title": "どっちがロマンチストだと思う？",
    "choices": {
      "UP": "私の方がロマンチスト",
      "DOWN": "相手の方がロマンチスト",
      "LEFT": "二人ともロマンチスト",
      "RIGHT": "二人とも現実派"
    },
    "matchRule": "mirror_up_down"
  },
  "q51": {
    "category": "記念日・イベント",
    "title": "クリスマスや年末年始の理想は？",
    "choices": {
      "UP": "イルミネーションや外食で特別感",
      "DOWN": "おうちで手料理とケーキでまったり",
      "LEFT": "旅行に出かけて非日常を味わう",
      "RIGHT": "家族や友人も交えて賑やかに"
    },
    "matchRule": "exact"
  },
  "q52": {
    "category": "二人の関係",
    "title": "二人の共通の趣味、これから増やしたいのは？",
    "choices": {
      "UP": "料理・お菓子作り・カフェ巡り",
      "DOWN": "スポーツ・ジム・キャンプ",
      "LEFT": "ゲーム・ボードゲーム・映画",
      "RIGHT": "旅行・カメラ・街歩き"
    },
    "matchRule": "exact"
  },
  "q53": {
    "category": "二人の関係",
    "title": "どっちが方向音痴？",
    "choices": {
      "UP": "私の方が方向音痴かも",
      "DOWN": "相手の方が方向音痴かも",
      "LEFT": "二人とも地図が得意",
      "RIGHT": "二人ともよく迷う"
    },
    "matchRule": "mirror_up_down"
  },
  "q54": {
    "category": "二人の関係",
    "title": "相手のどんなところに一番安心感を感じる？",
    "choices": {
      "UP": "笑顔や優しい空気感",
      "DOWN": "頼りになる行動力・決断力",
      "LEFT": "素直に気持ちを話してくれるところ",
      "RIGHT": "一緒にいて無言でも気まずくないところ"
    },
    "matchRule": "exact"
  },
  "q55": {
    "category": "暮らし・価値観",
    "title": "体調を崩したとき、どうしてほしい？",
    "choices": {
      "UP": "買い出しや看病をお願いしたい",
      "DOWN": "うつらないよう別室でそっとしておいて",
      "LEFT": "ポカリとゼリーだけ買ってきてほしい",
      "RIGHT": "病院に付き添ってくれると心強い"
    },
    "matchRule": "exact"
  },
  "q56": {
    "category": "二人の関係",
    "title": "SNSに二人の写真やエピソードを載せるのは？",
    "choices": {
      "UP": "オープンに載せてもOK",
      "DOWN": "顔が映らない雰囲気写真ならOK",
      "LEFT": "親しい友達限定のアカウントなら",
      "RIGHT": "SNSには載せず二人だけの思い出にしたい"
    },
    "matchRule": "exact"
  },
  "q57": {
    "category": "暮らし・価値観",
    "title": "休日の目覚まし時計はどうしてる？",
    "choices": {
      "UP": "平日と同じ時間にセットする",
      "DOWN": "目覚ましなしで自然に起きる",
      "LEFT": "お昼前には起きるようにセット",
      "RIGHT": "用事があるときだけセット"
    },
    "matchRule": "exact"
  },
  "q58": {
    "category": "コミュニケーション",
    "title": "相手の服装や髪型が変わったとき、どうする？",
    "choices": {
      "UP": "気づいたらすぐ褒めて伝える！",
      "DOWN": "心の中で「いいな」と思うことが多い",
      "LEFT": "似合ってると思ったら素直に言う",
      "RIGHT": "正直あまり気づかないかも…"
    },
    "matchRule": "exact"
  },
  "q59": {
    "category": "二人の関係",
    "title": "二人の関係を一言で表すと？",
    "choices": {
      "UP": "親友みたいに何でも話せる相棒",
      "DOWN": "ドキドキやときめきがある恋人",
      "LEFT": "家族みたいに安心できる存在",
      "RIGHT": "お互いを高め合えるパートナー"
    },
    "matchRule": "exact"
  },
  "q60": {
    "category": "記念日・イベント",
    "title": "次に二人で叶えたい「小さな目標」は？",
    "choices": {
      "UP": "行ったことない街への小旅行",
      "DOWN": "おうちでちょっと豪華な手料理パーティー",
      "LEFT": "新しい共通の趣味を始めること",
      "RIGHT": "毎日「ありがとう」を伝え合うこと"
    },
    "matchRule": "exact"
  },
  "q61": {
    "category": "暮らし・価値観",
    "title": "食後の食器洗い、いつ片付けたい？",
    "choices": {
      "UP": "食べ終わったらすぐ洗う",
      "DOWN": "少し休んでからまとめて",
      "LEFT": "寝る前までに洗えばOK",
      "RIGHT": "食洗機にお任せしたい"
    },
    "matchRule": "exact"
  },
  "q62": {
    "category": "暮らし・価値観",
    "title": "洗濯物の干し方・たたみ方にこだわりはある？",
    "choices": {
      "UP": "シワ伸ばし・たたみ方まで丁寧派",
      "DOWN": "乾いていればだいたいOK",
      "LEFT": "乾燥機で一気に終わらせたい",
      "RIGHT": "ハンガーのまま収納派"
    },
    "matchRule": "exact"
  },
  "q63": {
    "category": "暮らし・価値観",
    "title": "理想のインテリア・お部屋の雰囲気は？",
    "choices": {
      "UP": "木の温もりがあるナチュラル系",
      "DOWN": "シンプル・ミニマルなホテル風",
      "LEFT": "カフェっぽいヴィンテージ系",
      "RIGHT": "好きなものに囲まれたにぎやか系"
    },
    "matchRule": "exact"
  },
  "q64": {
    "category": "暮らし・価値観",
    "title": "どっちが忘れ物・落とし物をしやすい？",
    "choices": {
      "UP": "私の方が忘れやすい",
      "DOWN": "相手の方が忘れやすい",
      "LEFT": "二人ともしっかり管理派",
      "RIGHT": "二人ともうっかりしがち"
    },
    "matchRule": "mirror_up_down"
  },
  "q65": {
    "category": "暮らし・価値観",
    "title": "寝る前のリラックスタイム、何をしてる？",
    "choices": {
      "UP": "スマホや動画を見ながらゴロゴロ",
      "DOWN": "本やマンガを読んでまったり",
      "LEFT": "今日あったことを二人で話す",
      "RIGHT": "ベッドに入ったら即就寝"
    },
    "matchRule": "exact"
  },
  "q66": {
    "category": "暮らし・価値観",
    "title": "冷蔵庫の中身・食材の管理タイプは？",
    "choices": {
      "UP": "献立を決めて計画的にまとめ買い",
      "DOWN": "その日に食べたいものを都度買う",
      "LEFT": "冷凍食品や作り置きを常備",
      "RIGHT": "ネットスーパーや宅配を活用"
    },
    "matchRule": "exact"
  },
  "q67": {
    "category": "暮らし・価値観",
    "title": "家電や日用品を買うとき、重視するのは？",
    "choices": {
      "UP": "長く使える高品質・定番モデル",
      "DOWN": "最新機能や時短できる便利さ",
      "LEFT": "コスパと口コミ評価の良さ",
      "RIGHT": "見た目・デザインの統一感"
    },
    "matchRule": "exact"
  },
  "q68": {
    "category": "暮らし・価値観",
    "title": "休日の洗濯や掃除、何時ごろに始めたい？",
    "choices": {
      "UP": "午前中にサッと済ませたい",
      "DOWN": "お昼ごはんの後にゆっくり",
      "LEFT": "夕方までに終わればOK",
      "RIGHT": "休日は家事もお休みしたい"
    },
    "matchRule": "exact"
  },
  "q69": {
    "category": "暮らし・価値観",
    "title": "テレビやBGM、家にいる時はつけておく？",
    "choices": {
      "UP": "常にテレビや動画を流しておきたい",
      "DOWN": "おしゃれな音楽やラジオを流す",
      "LEFT": "静かな空間が落ち着く",
      "RIGHT": "観たい番組がある時だけつける"
    },
    "matchRule": "exact"
  },
  "q70": {
    "category": "暮らし・価値観",
    "title": "どっちが寒がり（または暑がり）だと思う？",
    "choices": {
      "UP": "私の方が寒がり",
      "DOWN": "相手の方が寒がり",
      "LEFT": "二人とも寒さに弱い",
      "RIGHT": "二人とも暑さに弱い"
    },
    "matchRule": "mirror_up_down"
  },
  "q71": {
    "category": "コミュニケーション",
    "title": "嬉しいことがあった時、どう共有したい？",
    "choices": {
      "UP": "すぐ電話やLINEで報告する！",
      "DOWN": "会った時に直接顔を見て話す",
      "LEFT": "ケーキやお酒を買ってプチお祝い",
      "RIGHT": "さらっと会話の中で伝える"
    },
    "matchRule": "exact"
  },
  "q72": {
    "category": "コミュニケーション",
    "title": "待ち合わせの遅刻、どれくらいまで平気？",
    "choices": {
      "UP": "5分でも連絡が欲しい・時間厳守派",
      "DOWN": "15分くらいなら全然気にしない",
      "LEFT": "連絡があれば30分でも待てる",
      "RIGHT": "そもそも自分も遅れがち…"
    },
    "matchRule": "exact"
  },
  "q73": {
    "category": "コミュニケーション",
    "title": "どっちが感動して涙もろい？",
    "choices": {
      "UP": "私の方が涙もろい",
      "DOWN": "相手の方が涙もろい",
      "LEFT": "二人ともすぐ泣いちゃう",
      "RIGHT": "二人ともあまり泣かない"
    },
    "matchRule": "mirror_up_down"
  },
  "q74": {
    "category": "コミュニケーション",
    "title": "二人の意見が割れたとき、どう決める？",
    "choices": {
      "UP": "納得いくまでじっくり話し合う",
      "DOWN": "お互いの案の折衷案を探す",
      "LEFT": "交互に相手の希望を優先する",
      "RIGHT": "じゃんけんや直感で楽しく決める"
    },
    "matchRule": "exact"
  },
  "q75": {
    "category": "コミュニケーション",
    "title": "相手からの返信が少し遅いとき、どう思う？",
    "choices": {
      "UP": "忙しいんだろうなと気長に待つ",
      "DOWN": "ちょっとだけ心配になる",
      "LEFT": "自分のことをして忘れている",
      "RIGHT": "スタンプで可愛く催促しちゃう"
    },
    "matchRule": "exact"
  },
  "q76": {
    "category": "コミュニケーション",
    "title": "どっちがLINE・メッセージの返信が早い？",
    "choices": {
      "UP": "私の方が返信が早い",
      "DOWN": "相手の方が返信が早い",
      "LEFT": "二人とも即レス派",
      "RIGHT": "二人ともマイペース派"
    },
    "matchRule": "mirror_up_down"
  },
  "q77": {
    "category": "コミュニケーション",
    "title": "相手に褒められたとき、どんな反応になりがち？",
    "choices": {
      "UP": "「ありがとう！」と素直に喜ぶ",
      "DOWN": "照れて謙遜したりごまかす",
      "LEFT": "「そっちもだよ！」と褒め返す",
      "RIGHT": "ニヤニヤが止まらなくなる"
    },
    "matchRule": "exact"
  },
  "q78": {
    "category": "コミュニケーション",
    "title": "どっちが寝起きが良いと思う？",
    "choices": {
      "UP": "私の方が寝起きが良い",
      "DOWN": "相手の方が寝起きが良い",
      "LEFT": "二人ともパッと起きられる",
      "RIGHT": "二人とも布団から出られない"
    },
    "matchRule": "mirror_up_down"
  },
  "q79": {
    "category": "コミュニケーション",
    "title": "秘密のサプライズ、当日まで隠しきれる？",
    "choices": {
      "UP": "ポーカーフェイスで完璧に隠せる",
      "DOWN": "ニヤニヤしてバレてしまいがち",
      "LEFT": "嬉しくて途中でヒントを出しちゃう",
      "RIGHT": "隠すのが苦手で先に言っちゃう"
    },
    "matchRule": "exact"
  },
  "q80": {
    "category": "コミュニケーション",
    "title": "相手が落ち込んでいる時、どう励ますことが多い？",
    "choices": {
      "UP": "ぎゅっとハグしてそばにいる",
      "DOWN": "好きな食べ物やおやつを差し入れ",
      "LEFT": "面白い話や動画で笑わせる",
      "RIGHT": "ただ静かに話を最後まで聞く"
    },
    "matchRule": "exact"
  },
  "q81": {
    "category": "コミュニケーション",
    "title": "どっちがツッコミ役・ボケ役になりがち？",
    "choices": {
      "UP": "私がツッコミ役になりがち",
      "DOWN": "相手がツッコミ役になりがち",
      "LEFT": "二人ともボケ倒すタイプ",
      "RIGHT": "ほのぼの穏やかトーク派"
    },
    "matchRule": "mirror_up_down"
  },
  "q82": {
    "category": "コミュニケーション",
    "title": "次のデートの約束、いつ頃決めたい？",
    "choices": {
      "UP": "1〜2週間前から予定を押さえる",
      "DOWN": "数日前に天気を見て決める",
      "LEFT": "前日や当日のノリでOK",
      "RIGHT": "毎回デート終わりに次を決める"
    },
    "matchRule": "exact"
  },
  "q83": {
    "category": "愛情表現",
    "title": "お揃い（ペアルック・リンクコーデ）どう思う？",
    "choices": {
      "UP": "小物や靴くらいならさりげなく◎",
      "DOWN": "部屋着やパジャマでお揃いにしたい",
      "LEFT": "色味を合わせるリンクコーデが好き",
      "RIGHT": "それぞれ好きな服を着るのが一番"
    },
    "matchRule": "exact"
  },
  "q84": {
    "category": "愛情表現",
    "title": "デート中のスマホの使い方、理想は？",
    "choices": {
      "UP": "お店調べや写真以外は見ない",
      "DOWN": "お互いに無理ない範囲で自由",
      "LEFT": "面白い記事や動画を一緒に見る",
      "RIGHT": "気づいたら触っちゃうので意識したい"
    },
    "matchRule": "exact"
  },
  "q85": {
    "category": "愛情表現",
    "title": "二人の呼び方（名前・あだ名）でしっくりくるのは？",
    "choices": {
      "UP": "下の名前を呼び捨て・ちゃん付け",
      "DOWN": "二人だけのオリジナルあだ名",
      "LEFT": "シンプルに「〇〇さん・くん」",
      "RIGHT": "気分や場所で自然に変わる"
    },
    "matchRule": "exact"
  },
  "q86": {
    "category": "愛情表現",
    "title": "どっちが先に相手を好きになったと思う？",
    "choices": {
      "UP": "私の方が先に好きになった",
      "DOWN": "相手の方が先に好きになった",
      "LEFT": "ほとんど同じタイミング！",
      "RIGHT": "気づいたら自然と惹かれていた"
    },
    "matchRule": "mirror_up_down"
  },
  "q87": {
    "category": "愛情表現",
    "title": "相手にしてもらうと一番キュンとする瞬間は？",
    "choices": {
      "UP": "何気なく車道側を歩いてくれた時",
      "DOWN": "好きだったものを覚えていてくれた時",
      "LEFT": "不意に頭をなでたり笑顔を向けられた時",
      "RIGHT": "自分の味方でいてくれると感じた時"
    },
    "matchRule": "exact"
  },
  "q88": {
    "category": "記念日・イベント",
    "title": "二人の思い出写真、どうやって残したい？",
    "choices": {
      "UP": "共有アルバムにどんどんまとめる",
      "DOWN": "年に1回フォトブックに印刷したい",
      "LEFT": "お気に入りだけ部屋に飾りたい",
      "RIGHT": "スマホのカメラロールを見返す派"
    },
    "matchRule": "exact"
  },
  "q89": {
    "category": "愛情表現",
    "title": "デートの服装、相手に合わせて考える？",
    "choices": {
      "UP": "行き先や相手の好みをかなり意識する",
      "DOWN": "清潔感があれば自分らしさ重視",
      "LEFT": "事前に「何着ていく？」と相談する",
      "RIGHT": "動きやすさ・快適さが最優先"
    },
    "matchRule": "exact"
  },
  "q90": {
    "category": "愛情表現",
    "title": "会えない期間が続いたとき、どう乗り切る？",
    "choices": {
      "UP": "ビデオ通話や長電話で顔を見る",
      "DOWN": "次会う日の楽しい計画を立てる",
      "LEFT": "自分の趣味や仕事に集中する",
      "RIGHT": "ちょっとした手紙やギフトを送る"
    },
    "matchRule": "exact"
  },
  "q91": {
    "category": "食・好み",
    "title": "ラーメンを食べるなら一番好きな味は？",
    "choices": {
      "UP": "王道の醤油・塩系",
      "DOWN": "こってり豚骨・家系",
      "LEFT": "コクのある味噌・担々麺",
      "RIGHT": "つけ麺・まぜそば派"
    },
    "matchRule": "exact"
  },
  "q92": {
    "category": "食・好み",
    "title": "お寿司屋さんで最初に頼みたくなるネタは？",
    "choices": {
      "UP": "マグロ・トロ系",
      "DOWN": "サーモン・炙り系",
      "LEFT": "白身・イカ・貝類",
      "RIGHT": "玉子や茶碗蒸し・サイドから"
    },
    "matchRule": "exact"
  },
  "q93": {
    "category": "食・好み",
    "title": "冬の鍋、シメに選ぶならどれ？",
    "choices": {
      "UP": "玉子とろとろ雑炊",
      "DOWN": "もちもちうどん",
      "LEFT": "ラーメン・中華麺",
      "RIGHT": "チーズリゾット風"
    },
    "matchRule": "exact"
  },
  "q94": {
    "category": "食・好み",
    "title": "焼肉に行ったらどっちが焼き奉行になる？",
    "choices": {
      "UP": "私が積極的に焼く係",
      "DOWN": "相手が積極的に焼く係",
      "LEFT": "自分の分は自分で焼くスタイル",
      "RIGHT": "気づいた方がどんどん焼く"
    },
    "matchRule": "mirror_up_down"
  },
  "q95": {
    "category": "食・好み",
    "title": "カフェでの理想の過ごし方は？",
    "choices": {
      "UP": "スイーツとドリンクでじっくりおしゃべり",
      "DOWN": "それぞれ読書や作業をして静かに",
      "LEFT": "テラス席で外の景色を眺める",
      "RIGHT": "テイクアウトして公園で散歩"
    },
    "matchRule": "exact"
  },
  "q96": {
    "category": "食・好み",
    "title": "夜中にちょっとお腹が空いたとき、どうする？",
    "choices": {
      "UP": "我慢して白湯やお茶でしのぐ",
      "DOWN": "カップ麺やお菓子を解禁しちゃう",
      "LEFT": "ヨーグルトやスープなど軽めに",
      "RIGHT": "二人で背徳の夜食パーティー！"
    },
    "matchRule": "exact"
  },
  "q97": {
    "category": "食・好み",
    "title": "休日に一緒に料理を作るなら何がいい？",
    "choices": {
      "UP": "餃子やたこ焼きなどワイワイ系",
      "DOWN": "パスタやカレーをスパイスから本格的に",
      "LEFT": "お菓子やパン作りに挑戦",
      "RIGHT": "料理より片付け担当に徹したい"
    },
    "matchRule": "exact"
  },
  "q98": {
    "category": "食・好み",
    "title": "コンビニでつい買ってしまうご褒美は？",
    "choices": {
      "UP": "新作スイーツ・プリン・シュークリーム",
      "DOWN": "アイスクリーム・チョコ系",
      "LEFT": "ホットスナック（からあげ・肉まん）",
      "RIGHT": "カフェラテや季節限定ドリンク"
    },
    "matchRule": "exact"
  },
  "q99": {
    "category": "お金・将来",
    "title": "もし宝くじで1,000万円当たったら最初に何する？",
    "choices": {
      "UP": "豪華な海外旅行や高級宿へ行く",
      "DOWN": "ほぼ全額を貯金・投資に回す",
      "LEFT": "引っ越しや家具家電を一新する",
      "RIGHT": "半分楽しんで半分は将来のために残す"
    },
    "matchRule": "exact"
  },
  "q100": {
    "category": "お金・将来",
    "title": "ポイント活動や割引クーポン、活用する派？",
    "choices": {
      "UP": "お得が大好き！しっかり貯めて使う",
      "DOWN": "よく使うサービスだけゆるく活用",
      "LEFT": "手間がかかるなら気にしない派",
      "RIGHT": "相手が詳しければ全部お任せしたい"
    },
    "matchRule": "exact"
  },
  "q101": {
    "category": "お金・将来",
    "title": "仕事で大変なことがあった時、家に持ち込む？",
    "choices": {
      "UP": "パートナーに話してスッキリしたい",
      "DOWN": "オンオフを切り替えて家では話さない",
      "LEFT": "本当に辛い時だけ相談する",
      "RIGHT": "美味しいものを食べて忘れる"
    },
    "matchRule": "exact"
  },
  "q102": {
    "category": "お金・将来",
    "title": "どっちの方が計画性があると思う？",
    "choices": {
      "UP": "私の方が計画的",
      "DOWN": "相手の方が計画的",
      "LEFT": "二人ともきっちり計画派",
      "RIGHT": "二人ともなんとかなるさ派"
    },
    "matchRule": "mirror_up_down"
  },
  "q103": {
    "category": "お金・将来",
    "title": "誕生日プレゼントのちょうどいい予算感は？",
    "choices": {
      "UP": "1万円前後で気負わないギフト",
      "DOWN": "2〜3万円くらいでちょっと特別に",
      "LEFT": "欲しいものがあれば金額にこだわらない",
      "RIGHT": "予算を決めてお互いにリクエスト制"
    },
    "matchRule": "exact"
  },
  "q104": {
    "category": "お金・将来",
    "title": "理想のワークライフバランスは？",
    "choices": {
      "UP": "定時上がりで二人の時間を最優先",
      "DOWN": "やりがい重視で仕事も全力で頑張る",
      "LEFT": "リモートワーク中心で柔軟に働きたい",
      "RIGHT": "メリハリをつけて長期休みをしっかり取る"
    },
    "matchRule": "exact"
  },
  "q105": {
    "category": "お金・将来",
    "title": "引っ越すなら一番妥協できない条件は？",
    "choices": {
      "UP": "日当たりと部屋の広さ・間取り",
      "DOWN": "駅からの距離と周辺のお店",
      "LEFT": "バス・トイレ別や水回りの綺麗さ",
      "RIGHT": "静かな環境とセキュリティ"
    },
    "matchRule": "exact"
  },
  "q106": {
    "category": "お金・将来",
    "title": "二人でコツコツ貯めたお金、何に使いたい？",
    "choices": {
      "UP": "いつか行きたい憧れの海外旅行",
      "DOWN": "理想のマイホームや引っ越し資金",
      "LEFT": "マイカー購入や大きな家電",
      "RIGHT": "安心のための備えとして持っておく"
    },
    "matchRule": "exact"
  },
  "q107": {
    "category": "旅行・お出かけ",
    "title": "一番好きな季節はどれ？",
    "choices": {
      "UP": "桜とポカポカ陽気の春",
      "DOWN": "海や花火が楽しい夏",
      "LEFT": "紅葉とグルメの秋",
      "RIGHT": "温泉とイルミネーションの冬"
    },
    "matchRule": "exact"
  },
  "q108": {
    "category": "旅行・お出かけ",
    "title": "テーマパークや遊園地での楽しみ方は？",
    "choices": {
      "UP": "絶叫系アトラクションを制覇したい！",
      "DOWN": "ショーやパレード・世界観を満喫",
      "LEFT": "限定フードやグッズ巡り中心",
      "RIGHT": "並ぶのが苦手なのでのんびり回る"
    },
    "matchRule": "exact"
  },
  "q109": {
    "category": "旅行・お出かけ",
    "title": "ドライブ中の車内、どう過ごすのが好き？",
    "choices": {
      "UP": "好きな曲をかけて一緒に歌う",
      "DOWN": "ラジオやポッドキャストを聴く",
      "LEFT": "BGMは控えめにずっとおしゃべり",
      "RIGHT": "サービスエリアのグルメを全制覇"
    },
    "matchRule": "exact"
  },
  "q110": {
    "category": "旅行・お出かけ",
    "title": "旅行のお土産の買い方タイプは？",
    "choices": {
      "UP": "家族や職場・友達にしっかり配る",
      "DOWN": "自分たち用のご当地グルメ中心",
      "LEFT": "キーホルダーや食器など形に残るもの",
      "RIGHT": "荷物を増やしたくないので最小限"
    },
    "matchRule": "exact"
  },
  "q111": {
    "category": "休日の過ごし方",
    "title": "キャンプやグランピング、やってみたい？",
    "choices": {
      "UP": "テント設営から本格キャンプしたい！",
      "DOWN": "設備が整ったおしゃれグランピング派",
      "LEFT": "日帰りのBBQくらいがちょうどいい",
      "RIGHT": "虫が苦手なのでホテルが一番"
    },
    "matchRule": "exact"
  },
  "q112": {
    "category": "旅行・お出かけ",
    "title": "温泉旅行に行ったら何回お風呂に入りたい？",
    "choices": {
      "UP": "到着・夜・翌朝の最低3回は入る！",
      "DOWN": "夜と朝の2回ゆっくり浸かる",
      "LEFT": "夜に1回入れれば十分満足",
      "RIGHT": "貸切風呂やサウナを重視したい"
    },
    "matchRule": "exact"
  },
  "q113": {
    "category": "休日の過ごし方",
    "title": "夏休みの理想のイベントは？",
    "choices": {
      "UP": "浴衣で花火大会・夏祭り",
      "DOWN": "海やプールで思いっきり遊ぶ",
      "LEFT": "避暑地の高原や山で涼む",
      "RIGHT": "涼しい部屋でかき氷やスイカ"
    },
    "matchRule": "exact"
  },
  "q114": {
    "category": "休日の過ごし方",
    "title": "動物とふれあうならどこに行きたい？",
    "choices": {
      "UP": "動物園でのんびり散策",
      "DOWN": "水族館で幻想的な空間に癒やされる",
      "LEFT": "牧場でソフトクリーム＆ふれあい",
      "RIGHT": "猫カフェや犬カフェでまったり"
    },
    "matchRule": "exact"
  },
  "q115": {
    "category": "二人の関係",
    "title": "もし急に1週間の連休がもらえたら？",
    "choices": {
      "UP": "思い切って海外旅行に飛び出す",
      "DOWN": "国内を巡るロードトリップへ",
      "LEFT": "毎日美味しいものを食べてのんびり",
      "RIGHT": "前半お出かけ・後半おうちでダラダラ"
    },
    "matchRule": "exact"
  },
  "q116": {
    "category": "二人の関係",
    "title": "もしタイムマシンに乗れるならどこへ行く？",
    "choices": {
      "UP": "二人が初めて出会った日をこっそり見る",
      "DOWN": "10年後の二人の暮らしをのぞき見する",
      "LEFT": "お互いの子ども時代を見に行く",
      "RIGHT": "今が一番楽しいから乗らなくていい"
    },
    "matchRule": "exact"
  },
  "q117": {
    "category": "二人の関係",
    "title": "相手の一番尊敬しているところは？",
    "choices": {
      "UP": "周りの人への優しさ・気配り",
      "DOWN": "目標に向かってコツコツ頑張る姿勢",
      "LEFT": "いつも前向きで明るくなれるところ",
      "RIGHT": "自分の芯をしっかり持っているところ"
    },
    "matchRule": "exact"
  },
  "q118": {
    "category": "二人の関係",
    "title": "二人が長く仲良くいるために一番大切だと思うのは？",
    "choices": {
      "UP": "「ありがとう」「ごめん」を言葉にする",
      "DOWN": "お互いの一人の時間や趣味を尊重する",
      "LEFT": "定期的に二人だけのデート時間を作る",
      "RIGHT": "小さな不満を溜めずに早めに話す"
    },
    "matchRule": "exact"
  },
  "q119": {
    "category": "記念日・イベント",
    "title": "10年後の二人に一言メッセージを送るなら？",
    "choices": {
      "UP": "変わらずたくさん笑っていようね",
      "DOWN": "いろんな場所へ旅行できたかな？",
      "LEFT": "これからもずっと一番の味方だよ",
      "RIGHT": "美味しいものを毎日食べてるといいね"
    },
    "matchRule": "exact"
  },
  "q120": {
    "category": "二人の関係",
    "title": "これから二人で新しく挑戦してみたいことは？",
    "choices": {
      "UP": "季節ごとの恒例イベントを作る",
      "DOWN": "一緒に筋トレやスポーツで健康づくり",
      "LEFT": "行ったことない都道府県を制覇する",
      "RIGHT": "資格や語学など一緒に学びを楽しむ"
    },
    "matchRule": "exact"
  },
  "q121": {
    "category": "食・好み",
    "title": "好きな記号は？",
    "choices": {
      "UP": "★",
      "DOWN": "♥",
      "LEFT": "♦",
      "RIGHT": "♠"
    },
    "matchRule": "exact"
  },
  "q122": {
    "category": "愛情表現",
    "title": "S or M？",
    "choices": {
      "UP": "S",
      "DOWN": "どっちかわからない",
      "LEFT": "M",
      "RIGHT": "合わせる"
    },
    "matchRule": "exact"
  },
  "q123": {
    "category": "食・好み",
    "title": "好きな主食は？",
    "choices": {
      "UP": "ごはん",
      "DOWN": "パン",
      "LEFT": "麺",
      "RIGHT": "イモ"
    },
    "matchRule": "exact"
  },
  "q124": {
    "category": "暮らし・価値観",
    "title": "好きな家事は？",
    "choices": {
      "UP": "掃除",
      "DOWN": "洗濯",
      "LEFT": "料理",
      "RIGHT": "な～んにもしたくない"
    },
    "matchRule": "exact"
  },
  "q125": {
    "category": "記念日・イベント",
    "title": "記念日は誕生日以外に祝いたい？",
    "choices": {
      "UP": "たくさん祝いたい",
      "DOWN": "付き合った日、結婚記念日は祝いたい",
      "LEFT": "誕生日だけでいい",
      "RIGHT": "毎日が記念日さ"
    },
    "matchRule": "exact"
  },
  "q126": {
    "category": "記念日・イベント",
    "title": "夏のイベントと言えば？",
    "choices": {
      "UP": "花火大会",
      "DOWN": "夏祭り",
      "LEFT": "海水浴",
      "RIGHT": "部屋でアイスを食べる"
    },
    "matchRule": "exact"
  },
  "q127": {
    "category": "記念日・イベント",
    "title": "冬のイベントと言えば？",
    "choices": {
      "UP": "雪まつり",
      "DOWN": "イルミネーション",
      "LEFT": "乾布摩擦",
      "RIGHT": "家で温かい料理を食べる"
    },
    "matchRule": "exact"
  },
  "q128": {
    "category": "コミュニケーション",
    "title": "連絡頻度はどのぐらいがよい？",
    "choices": {
      "UP": "毎日",
      "DOWN": "2～3日に一度",
      "LEFT": "1週間に一度",
      "RIGHT": "用事があるときだけ"
    },
    "matchRule": "exact"
  },
  "q129": {
    "category": "コミュニケーション",
    "title": "友達との関係で大切にしていることは？",
    "choices": {
      "UP": "相手を思いやる気持ち",
      "DOWN": "オモシロイ話をすること",
      "LEFT": "ほどよい距離感",
      "RIGHT": "嘘をつかないこと"
    },
    "matchRule": "exact"
  },
  "q130": {
    "category": "コミュニケーション",
    "title": "モヤモヤしたとき、どんな伝え方をされたら受け止めやすい？",
    "choices": {
      "UP": "時間を置いてから",
      "DOWN": "論理的に伝える",
      "LEFT": "まず「どうしたいか」を聞いてほしい",
      "RIGHT": "いつも通りで大丈夫"
    },
    "matchRule": "exact"
  },
  "q131": {
    "category": "お金・将来",
    "title": "何に投資したい？",
    "choices": {
      "UP": "体験や経験",
      "DOWN": "知識",
      "LEFT": "株式",
      "RIGHT": "人間関係"
    },
    "matchRule": "exact"
  },
  "q132": {
    "category": "お金・将来",
    "title": "将来の夢は？",
    "choices": {
      "UP": "長生き",
      "DOWN": "お金持ち",
      "LEFT": "自分の作品を世に残す",
      "RIGHT": "笑顔でくらす"
    },
    "matchRule": "exact"
  },
  "q133": {
    "category": "旅行・お出かけ",
    "title": "ふたりで外食しにいくとしたら？",
    "choices": {
      "UP": "ガッツリ系",
      "DOWN": "おしゃれ系",
      "LEFT": "居酒屋系",
      "RIGHT": "やっぱり家で食べよ"
    },
    "matchRule": "exact"
  },
  "q134": {
    "category": "二人の関係",
    "title": "忙しくなったとき、どうやってふたりの時間を確保したい？",
    "choices": {
      "UP": "電話で我慢",
      "DOWN": "チャットで励ましあう",
      "LEFT": "忙しい期間を短くする努力する",
      "RIGHT": "無理やり時間を確保することはしない"
    },
    "matchRule": "exact"
  },
  "q135": {
    "category": "食・好み",
    "title": "好きな色はどれに近い？",
    "choices": {
      "UP": "赤・ピンク系",
      "DOWN": "青・水色系",
      "LEFT": "緑・アースカラー",
      "RIGHT": "白・黒モノトーン"
    },
    "matchRule": "exact"
  },
  "q136": {
    "category": "食・好み",
    "title": "卵焼き、どっち派？",
    "choices": {
      "UP": "甘い派",
      "DOWN": "しょっぱい・だし派",
      "LEFT": "ケチャップかけちゃう",
      "RIGHT": "半熟スクランブルしか勝たん"
    },
    "matchRule": "exact"
  },
  "q137": {
    "category": "食・好み",
    "title": "好きなポテチの味は？",
    "choices": {
      "UP": "うすしお",
      "DOWN": "コンソメ",
      "LEFT": "のり塩",
      "RIGHT": "期間限定の変わり種"
    },
    "matchRule": "exact"
  },
  "q138": {
    "category": "食・好み",
    "title": "もし最後の晩餐を選べるなら？",
    "choices": {
      "UP": "最高級のお寿司・お肉",
      "DOWN": "定番の家庭料理",
      "LEFT": "ふたりで食べた思い出のご飯",
      "RIGHT": "好きなもの全乗せバイキング"
    },
    "matchRule": "exact"
  },
  "q139": {
    "category": "食・好み",
    "title": "焼肉で一番テンション上がるお肉は？",
    "choices": {
      "UP": "タン塩",
      "DOWN": "カルビ・ハラミ",
      "LEFT": "ホルモン系",
      "RIGHT": "実は冷麺やビビンバ"
    },
    "matchRule": "exact"
  },
  "q140": {
    "category": "食・好み",
    "title": "好きなおにぎりの具は？",
    "choices": {
      "UP": "鮭",
      "DOWN": "ツナマヨ",
      "LEFT": "梅・こんぶ",
      "RIGHT": "塩むすび最強"
    },
    "matchRule": "exact"
  },
  "q141": {
    "category": "食・好み",
    "title": "好きな天気は？",
    "choices": {
      "UP": "カラッと快晴",
      "DOWN": "涼しいくもり空",
      "LEFT": "しっとり雨の日",
      "RIGHT": "テンション上がる雪の日"
    },
    "matchRule": "exact"
  },
  "q142": {
    "category": "愛情表現",
    "title": "恋人に甘えたいとき、どうなりがち？",
    "choices": {
      "UP": "素直にくっつく",
      "DOWN": "ちょっとちょっかいを出す",
      "LEFT": "無言でそっとそばにいる",
      "RIGHT": "強がって逆にそっけなくなる"
    },
    "matchRule": "exact"
  },
  "q143": {
    "category": "愛情表現",
    "title": "恋愛でリードしたいタイプ？",
    "choices": {
      "UP": "自分が引っ張りたい",
      "DOWN": "相手にリードされたい",
      "LEFT": "その時々で交代したい",
      "RIGHT": "ふたりでゆるく流されたい"
    },
    "matchRule": "exact"
  },
  "q144": {
    "category": "愛情表現",
    "title": "「好き」ってどれくらい言われたい？",
    "choices": {
      "UP": "毎日何度でも！",
      "DOWN": "たまに不意打ちで",
      "LEFT": "特別な日だけで十分",
      "RIGHT": "言葉より態度で示してほしい"
    },
    "matchRule": "exact"
  },
  "q145": {
    "category": "愛情表現",
    "title": "パートナーにされたらちょっと照れることは？",
    "choices": {
      "UP": "じっと目を見つめられる",
      "DOWN": "真剣に褒められる",
      "LEFT": "人前でくっつかれる",
      "RIGHT": "実は何されてもわりと平気"
    },
    "matchRule": "exact"
  },
  "q146": {
    "category": "愛情表現",
    "title": "恋人のつい見ちゃう好きなところは？",
    "choices": {
      "UP": "笑顔・目元",
      "DOWN": "手・指先",
      "LEFT": "声・話し方",
      "RIGHT": "ふとした横顔や後ろ姿"
    },
    "matchRule": "exact"
  },
  "q147": {
    "category": "愛情表現",
    "title": "理想のスキンシップのタイミングは？",
    "choices": {
      "UP": "「おはよう」「おやすみ」のとき",
      "DOWN": "おうちでまったりしてるとき",
      "LEFT": "バイバイする瞬間",
      "RIGHT": "思い立ったらいつでも"
    },
    "matchRule": "exact"
  },
  "q148": {
    "category": "暮らし・価値観",
    "title": "一番めんどくさい家事は？",
    "choices": {
      "UP": "皿洗い・水回り",
      "DOWN": "洗濯物をたたむこと",
      "LEFT": "ゴミ出し・分別",
      "RIGHT": "献立を考えること"
    },
    "matchRule": "exact"
  },
  "q149": {
    "category": "暮らし・価値観",
    "title": "朝の準備、ギリギリ派？余裕派？",
    "choices": {
      "UP": "1時間以上前に起きて余裕",
      "DOWN": "必要最低限でテキパキ",
      "LEFT": "アラームのスヌーズと戦う",
      "RIGHT": "毎朝タイムアタック状態"
    },
    "matchRule": "exact"
  },
  "q150": {
    "category": "暮らし・価値観",
    "title": "スマホの充電、何％でソワソワする？",
    "choices": {
      "UP": "50％切ったらもう不安",
      "DOWN": "20％の赤表示で焦る",
      "LEFT": "5％以下でギリギリを楽しむ",
      "RIGHT": "常にモバイルバッテリー装備"
    },
    "matchRule": "exact"
  },
  "q151": {
    "category": "暮らし・価値観",
    "title": "買い物スタイルはどっち寄り？",
    "choices": {
      "UP": "下調べしてから狙い撃ち",
      "DOWN": "お店をぶらぶらして直感買い",
      "LEFT": "レビュー・口コミを熟読",
      "RIGHT": "迷いすぎて結局買わない"
    },
    "matchRule": "exact"
  },
  "q152": {
    "category": "暮らし・価値観",
    "title": "部屋の散らかり具合、どこまで許せる？",
    "choices": {
      "UP": "テーブルの上は常にゼロがいい",
      "DOWN": "生活感があるくらいが落ち着く",
      "LEFT": "足の踏み場があればOK",
      "RIGHT": "急な来客前に10分で片づく範囲"
    },
    "matchRule": "exact"
  },
  "q153": {
    "category": "暮らし・価値観",
    "title": "もし超能力が1つ手に入るなら？",
    "choices": {
      "UP": "瞬間移動（通勤ゼロ！）",
      "DOWN": "相手の心が少し読める",
      "LEFT": "時間を5分だけ巻き戻せる",
      "RIGHT": "食べても絶対太らない体質"
    },
    "matchRule": "exact"
  },
  "q154": {
    "category": "記念日・イベント",
    "title": "春のイベントと言えば？",
    "choices": {
      "UP": "お花見・ピクニック",
      "DOWN": "いちご狩り・春スイーツ",
      "LEFT": "新生活の模様替え",
      "RIGHT": "花粉と戦う季節…"
    },
    "matchRule": "exact"
  },
  "q155": {
    "category": "記念日・イベント",
    "title": "秋のイベントと言えば？",
    "choices": {
      "UP": "紅葉狩りドライブ",
      "DOWN": "芋・栗・秋グルメ食べ歩き",
      "LEFT": "ハロウィン仮装・パーティー",
      "RIGHT": "涼しくてひたすら寝る"
    },
    "matchRule": "exact"
  },
  "q156": {
    "category": "記念日・イベント",
    "title": "お正月の定番の過ごし方は？",
    "choices": {
      "UP": "初詣でおみくじ対決",
      "DOWN": "おせち・お雑煮でダラダラ",
      "LEFT": "初売り・福袋に参戦",
      "RIGHT": "駅伝や特番を見ながら寝正月"
    },
    "matchRule": "exact"
  },
  "q157": {
    "category": "記念日・イベント",
    "title": "バレンタイン・ホワイトデーはどう楽しむ？",
    "choices": {
      "UP": "手作りお菓子に挑戦したい",
      "DOWN": "デパ地下の高級チョコ狙い",
      "LEFT": "一緒に食べる名目で自分の好物",
      "RIGHT": "チョコよりディナーでお祝い"
    },
    "matchRule": "exact"
  },
  "q158": {
    "category": "記念日・イベント",
    "title": "自分の誕生日を自由にプロデュースできるなら？",
    "choices": {
      "UP": "ホテルや旅行で非日常",
      "DOWN": "好きな食べ物だけでパーティー",
      "LEFT": "1日中お姫様・王様扱い",
      "RIGHT": "いつも通りふたりでのんびり"
    },
    "matchRule": "exact"
  },
  "q159": {
    "category": "記念日・イベント",
    "title": "何でもない日にプチお祝いするなら、どんな理由がいい？",
    "choices": {
      "UP": "仕事や勉強をがんばった日",
      "DOWN": "いいことがあった日",
      "LEFT": "ゾロ目の日（11/11など）",
      "RIGHT": "理由なんて後付けでOK！"
    },
    "matchRule": "exact"
  },
  "q160": {
    "category": "コミュニケーション",
    "title": "会話でつい出ちゃう自分のポジションは？",
    "choices": {
      "UP": "マシンガントークの話し手",
      "DOWN": "うんうん聞く聞き役",
      "LEFT": "質問攻めのインタビュアー",
      "RIGHT": "突然まったく別の話題を出す"
    },
    "matchRule": "exact"
  },
  "q161": {
    "category": "コミュニケーション",
    "title": "LINEやメッセージのスタンプ・絵文字、どれくらい使う？",
    "choices": {
      "UP": "感情たっぷり多めに使う",
      "DOWN": "文末にちょっとだけ添える",
      "LEFT": "スタンプだけで会話しがち",
      "RIGHT": "ほぼテキストのみ・シンプル派"
    },
    "matchRule": "exact"
  },
  "q162": {
    "category": "コミュニケーション",
    "title": "本音を言うとき、どっちのタイプ？",
    "choices": {
      "UP": "思ったらすぐストレートに言う",
      "DOWN": "タイミングを見計らって言う",
      "LEFT": "遠回しにヒントを出してしまう",
      "RIGHT": "飲み込んであとで爆発しがち"
    },
    "matchRule": "exact"
  },
  "q163": {
    "category": "コミュニケーション",
    "title": "パートナーに「ちょっと聞いて！」と言われたら？",
    "choices": {
      "UP": "まず手を止めて全力で聞く",
      "DOWN": "コーヒーやお菓子を用意する",
      "LEFT": "何があった！？と前のめり",
      "RIGHT": "聞きながら解決策も考えちゃう"
    },
    "matchRule": "exact"
  },
  "q164": {
    "category": "コミュニケーション",
    "title": "初対面の人と話すとき、自分はどんな感じ？",
    "choices": {
      "UP": "すぐ打ち解けるフレンドリー派",
      "DOWN": "最初は猫をかぶっておとなしめ",
      "LEFT": "相手に合わせてカメレオン状態",
      "RIGHT": "実は内心めっちゃ緊張してる"
    },
    "matchRule": "exact"
  },
  "q165": {
    "category": "コミュニケーション",
    "title": "電話とメッセージ、どっちが気楽？",
    "choices": {
      "UP": "声でサクッと電話したい",
      "DOWN": "自分のペースで返せるメッセージ",
      "LEFT": "急ぎは電話・普段はメッセージ",
      "RIGHT": "結局会って話すのが一番！"
    },
    "matchRule": "exact"
  },
  "q166": {
    "category": "お金・将来",
    "title": "ついお金を使っちゃう「沼」ジャンルは？",
    "choices": {
      "UP": "美味しいご飯・グルメ",
      "DOWN": "服・コスメ・身だしなみ",
      "LEFT": "趣味・推し活・ガジェット",
      "RIGHT": "旅行・イベントの体験"
    },
    "matchRule": "exact"
  },
  "q167": {
    "category": "お金・将来",
    "title": "もし10万円の臨時ボーナスが入ったら？",
    "choices": {
      "UP": "ふたりでちょっと贅沢な旅行・食事",
      "DOWN": "欲しかった物を迷わず買う",
      "LEFT": "そっと貯金・投資に回す",
      "RIGHT": "気づいたら日常費で消えてる"
    },
    "matchRule": "exact"
  },
  "q168": {
    "category": "お金・将来",
    "title": "人生で一番大事にしたいものは？",
    "choices": {
      "UP": "健康と元気な体",
      "DOWN": "愛する人との時間",
      "LEFT": "自分の自由とワクワク",
      "RIGHT": "安心できるお金と安定"
    },
    "matchRule": "exact"
  },
  "q169": {
    "category": "お金・将来",
    "title": "仕事を選ぶとき、一番重視するのは？",
    "choices": {
      "UP": "お給料・待遇の良さ",
      "DOWN": "やりがい・好きを仕事に",
      "LEFT": "人間関係の良さ",
      "RIGHT": "休みやすさ・ストレスの少なさ"
    },
    "matchRule": "exact"
  },
  "q170": {
    "category": "お金・将来",
    "title": "いつか住んでみたい憧れの場所は？",
    "choices": {
      "UP": "海が見えるリゾート地",
      "DOWN": "夜景がきれいな高層階",
      "LEFT": "海外のおしゃれな街",
      "RIGHT": "今の生活圏が結局いちばん安心"
    },
    "matchRule": "exact"
  },
  "q171": {
    "category": "休日の過ごし方",
    "title": "休日の午後、一番幸せな瞬間は？",
    "choices": {
      "UP": "罪悪感ゼロの昼寝タイム",
      "DOWN": "お気に入りカフェでまったり",
      "LEFT": "趣味やゲームに没頭してるとき",
      "RIGHT": "夕方から早めにお酒を飲むとき"
    },
    "matchRule": "exact"
  },
  "q172": {
    "category": "休日の過ごし方",
    "title": "動画やドラマを一気見するなら？",
    "choices": {
      "UP": "週末に全話イッキ見する派",
      "DOWN": "毎日1〜2話ずつ大事に観る派",
      "LEFT": "ネタバレ気にせず倍速もアリ",
      "RIGHT": "寝落ちして同じ話を3回観る"
    },
    "matchRule": "exact"
  },
  "q173": {
    "category": "休日の過ごし方",
    "title": "カラオケに行ったらどんなタイプ？",
    "choices": {
      "UP": "定番盛り上げソングで熱唱",
      "DOWN": "しっとりバラードを歌い上げる",
      "LEFT": "合いの手・タンバリン全力担当",
      "RIGHT": "聴き専でドリンクバー楽しむ"
    },
    "matchRule": "exact"
  },
  "q174": {
    "category": "休日の過ごし方",
    "title": "休日の「ノープラン宣言」、どう思う？",
    "choices": {
      "UP": "最高！気ままに動けるのがいい",
      "DOWN": "せめてランチだけは決めたい",
      "LEFT": "結局家でゴロゴロして終わる予感",
      "RIGHT": "何か1つは予定を入れておきたい"
    },
    "matchRule": "exact"
  },
  "q175": {
    "category": "旅行・お出かけ",
    "title": "散歩するならどの時間帯が好き？",
    "choices": {
      "UP": "爽やかな早朝ウォーキング",
      "DOWN": "ぽかぽかの昼下がり",
      "LEFT": "エモい夕焼けタイム",
      "RIGHT": "静かな夜のお散歩"
    },
    "matchRule": "exact"
  },
  "q176": {
    "category": "旅行・お出かけ",
    "title": "旅行先で予想外のハプニング！どう反応する？",
    "choices": {
      "UP": "むしろ思い出になる！と笑う",
      "DOWN": "すぐスマホで代替案を検索",
      "LEFT": "ちょっと焦ってテンパる",
      "RIGHT": "まぁなんとかなるでしょ精神"
    },
    "matchRule": "exact"
  },
  "q177": {
    "category": "旅行・お出かけ",
    "title": "ふたりで「大人の社会科見学」に行くなら？",
    "choices": {
      "UP": "工場見学＆試食・試飲",
      "DOWN": "プラネタリウムでうっとり",
      "LEFT": "歴史あるお城・美術館めぐり",
      "RIGHT": "巨大スーパーや市場を探検"
    },
    "matchRule": "exact"
  },
  "q178": {
    "category": "二人の関係",
    "title": "どっちの方がビビり（怖がり）だと思う？",
    "choices": {
      "UP": "絶対に私の方がビビり",
      "DOWN": "絶対に相手の方がビビり",
      "LEFT": "ふたりともすぐビクッとなる",
      "RIGHT": "ふたりともわりと肝が据わってる"
    },
    "matchRule": "mirror_up_down"
  },
  "q179": {
    "category": "二人の関係",
    "title": "パートナーの友達や家族と会うとき、どんな気分？",
    "choices": {
      "UP": "楽しみ！仲良くなりたい",
      "DOWN": "ちょっと緊張するけど嬉しい",
      "LEFT": "人見知り発動でカチコチかも",
      "RIGHT": "相手の普段と違う顔を見るのが好き"
    },
    "matchRule": "exact"
  },
  "q180": {
    "category": "二人の関係",
    "title": "ふたりの関係を「食べ物」に例えるなら？",
    "choices": {
      "UP": "毎日食べても飽きない白ごはん",
      "DOWN": "甘くてとろけるスイーツ",
      "LEFT": "ピリッと刺激的なスパイスカレー",
      "RIGHT": "ほっと温まるお味噌汁"
    },
    "matchRule": "exact"
  }
};
