# 4. クラス図（Class Diagram）

Kotaeai クライアント（TypeScript / React Native）のドメインモデル型構造、および状態管理（`AppContext`）・サービスモジュール（`src/lib/*`）・画面／UI コンポーネント間の構造と依存関係を示すクラス図です。

## 4-1. ドメインモデル・型構造（`src/types/index.ts` 等）

```mermaid
classDiagram
    class SwipeDirection {
        <<enumeration>>
        UP
        DOWN
        LEFT
        RIGHT
    }

    class MatchRule {
        <<enumeration>>
        exact
        mirror_up_down
    }

    class QuestionCategoryKey {
        <<enumeration>>
        lifestyle
        holidays
        anniversary
        food
        communication
        affection
        money_future
        travel
        relationship
        other
    }

    class Question {
        +string id
        +QuestionCategoryKey categoryKey
        +string category
        +string title
        +Record~SwipeDirection, string~ choices
        +MatchRule matchRule
        +string repeatBadge
        +QuestionHistoryItem pastHistory
    }

    class RemoteQuestionRecord {
        +boolean isActive
        +string updatedAt
        +Record~string, RemoteQuestionTranslation~ translations
    }

    class RemoteQuestionTranslation {
        +string category
        +string title
        +Record~SwipeDirection, string~ choices
    }

    class QuestionHistoryItem {
        +string date
        +SwipeDirection myAnswer
        +SwipeDirection partnerAnswer
        +string note
    }

    class DayQuizData {
        +string quizDate
        +List~Question~ questions
        +Record~string, SwipeDirection~ myAnswers
        +Record~string, SwipeDirection~ partnerAnswers
        +number totalQuestions
        +number myAnsweredCount
        +number partnerAnsweredCount
        +boolean isMyCompleted
        +boolean isPartnerCompleted
        +boolean isRevealed
    }

    class HistoryDayItem {
        +string quizDate
        +number totalQuestions
        +number myAnsweredCount
        +number partnerAnsweredCount
        +boolean isMyCompleted
        +boolean isPartnerCompleted
        +boolean isRevealed
        +boolean isPremiumUnlocked
        +boolean canAnswerPastDay
        +boolean isLockedPastDay
        +List~HistoryDayAnswer~ items
    }

    class HistoryDayAnswer {
        +Question question
        +SwipeDirection myAnswer
        +SwipeDirection partnerAnswer
        +boolean isMatched
    }

    class CalendarDaySummary {
        +string quizDate
        +number totalQuestions
        +number myAnsweredCount
        +number partnerAnsweredCount
        +boolean isMyCompleted
        +boolean isPartnerCompleted
        +boolean isRevealed
    }

    class PairStats {
        +number currentStreak
        +boolean isTodayIncludedInStreak
        +number totalRevealedDays
        +number myUnansweredDays
        +number myPastUnansweredDays
        +number pastPartnerAnsweredUnansweredDays
        +number overallMatchRate
        +number totalBothAnsweredQuestions
        +List~CategoryMatchStat~ categoryStats
    }

    class CategoryMatchStat {
        +QuestionCategoryKey categoryKey
        +string category
        +number matched
        +number total
        +number percentage
    }

    class PairEntitlement {
        +boolean hasPair
        +boolean isPremium
        +boolean paidByMe
        +boolean paidByPartner
        +string status
        +string productId
        +string expiresAt
        +boolean willRenew
        +string pairStartDate
        +number revealedDaysCount
        +number pastPartnerOnlyDaysCount
        +number pastUnansweredDaysCount
        +number analyzableDaysCount
        +PairAiReportRecord latestReport
    }

    class PairAiReportRecord {
        +string id
        +string locale
        +number analyzedDays
        +number analyzedAnswers
        +string modelUsed
        +string createdAt
        +AiReportData report
    }

    class AiReportData {
        +string reportType
        +number overallScore
        +object myType
        +object partnerType
        +string chemistrySummary
        +List~AiReportRiskPoint~ riskPoints
        +string nextActionTip
    }

    class AiReportRiskPoint {
        +string title
        +string level
        +string desc
        +string advice
    }

    class PairBreakupReflectionRecord {
        +string id
        +string locale
        +number analyzedDays
        +number analyzedAnswers
        +string modelUsed
        +string createdAt
        +BreakupReflectionData report
    }

    class BreakupReflectionData {
        +string reportType
        +boolean isSoloRemaining
        +boolean hasPartnerAnswers
        +string warmMessage
        +string goodMemoriesSummary
        +List~BreakupCausePoint~ rootCauses
        +string myStrengthForNextLove
        +string gentleNextStep
    }

    class BreakupCausePoint {
        +string title
        +string background
        +string takeaway
    }

    Question <|-- RemoteQuestionRecord : extends
    RemoteQuestionRecord "1" *-- "0..*" RemoteQuestionTranslation
    Question "1" *-- "0..1" QuestionHistoryItem
    Question --> SwipeDirection
    Question --> MatchRule
    Question --> QuestionCategoryKey

    DayQuizData "1" *-- "0..*" Question
    HistoryDayItem "1" *-- "0..*" HistoryDayAnswer
    HistoryDayAnswer --> Question
    PairStats "1" *-- "0..*" CategoryMatchStat

    PairEntitlement "1" o-- "0..1" PairAiReportRecord
    PairAiReportRecord "1" *-- "1" AiReportData
    AiReportData "1" *-- "0..*" AiReportRiskPoint
    PairBreakupReflectionRecord "1" *-- "1" BreakupReflectionData
    BreakupReflectionData "1" *-- "0..*" BreakupCausePoint
```

---

## 4-2. 状態管理・サービス層・UIコンポーネント構造

```mermaid
classDiagram
    class RootLayout {
        <<Screen Layout>>
        +useSyncDeviceLocale()
        +NativeNotificationHandler()
    }

    class AppContextProvider {
        <<React Context>>
        +boolean isInitialized
        +boolean isLoading
        +string userId
        +AccountAuthInfo accountAuth
        +string pairId
        +boolean hasPair
        +boolean isPairConnected
        +boolean isPairPremium
        +string todayDate
        +List~Question~ questions
        +Record~string, SwipeDirection~ myAnswers
        +Record~string, SwipeDirection~ partnerAnswers
        +DayStatus dayStatus
        +List~HistoryDayItem~ historyDays
        +Record~string, CalendarDaySummary~ calendarDays
        +PairStats pairStats
        +MatchSummary matchSummary
        +DailyReminderSettings dailyReminder
        +PushRegistrationResult pushStatus
        +syncLatestState(options) Promise~RefreshSnapshot~
        +submitAnswer(questionId, dir) Promise
        +loadDayQuizData(quizDate) Promise~DayQuizData~
        +submitPastAnswer(date, qId, dir, isFinal) Promise
        +createPair(displayName) Promise
        +joinPair(code, displayName) Promise
        +issuePairRelinkCode() Promise
        +leavePair() Promise
        +regenerateInviteCode() Promise
        +updateMyName(name) Promise
        +fetchHistory() Promise~void~
        +refreshDayStatus() Promise~void~
        +linkGoogle() Promise
        +signInWithGoogle() Promise
        +deleteAccount() Promise
    }

    class HomeScreen {
        <<Screen />>
        +renderActionCard()
        +handleCreatePair()
        +handleConnect()
        +handleIssueRelinkCode()
        +handleConfirmLeavePair()
        +handleDeleteAccount()
    }

    class QuizScreen {
        <<Screen /quiz>>
        -boolean isDemoQuiz
        -boolean isPastQuiz
        -number currentIndex
        +handleSwipeAnswer(dir)
    }

    class WaitingScreen {
        <<Screen /waiting>>
        -AnimatedValue pulseAnim
        +pollDayStatusEvery5s()
        +handleManualRefresh()
    }

    class ResultScreen {
        <<Screen /result>>
        -boolean isPastResult
        -boolean isShareModalVisible
        -boolean isCalendarVisible
        +handleShareText()
    }

    class HistoryScreen {
        <<Screen /history>>
        -boolean isCalendarVisible
        +handleAnswerDate(date, isToday)
        +handleOpenResult(date, isToday)
    }

    class AiReportScreen {
        <<Screen /ai-report>>
        -PairEntitlement entitlement
        -List~PairAiReportRecord~ reportHistory
        -List~PairBreakupReflectionRecord~ reflectionHistory
        -BillingOfferingPrices offering
        +handleSubscribe()
        +handleRestore()
        +handleGenerateReport(forceRefresh)
        +handleGenerateReflection(forceRefresh)
    }

    class SettingsScreen {
        <<Screen /settings>>
        +handleToggleReminder(nextValue)
        +handleRegisterPush()
        +handleLinkGoogle()
        +handleSignInWithGoogle()
    }

    class AuthCallbackScreen {
        <<Screen /auth/callback>>
        +finalize()
    }

    class SwipeCard {
        <<Component>>
        +Question question
        +onSwipe(dir)
        -PanResponder gestureBridge
        -AnimatedValueXY pan
    }

    class AnswerCalendarModal {
        <<Component>>
        +boolean visible
        +string todayDate
        +boolean isPairPremium
        +Record~string, CalendarDaySummary~ calendarDays
        +onAnswerDate(date, isToday)
        +onOpenResult(date, isToday)
        +onOpenPremium()
    }

    class TutorialModal {
        <<Component>>
        +boolean visible
        +onClose()
    }

    class KotaeaiLogo {
        <<Component>>
    }

    class AuthService {
        <<src/lib/auth.ts>>
        +extractAccountAuthInfo(user) AccountAuthInfo
        +completeAuthFromUrl(url) Promise
        +linkGoogleIdentity() Promise
        +signInWithGoogleAccount() Promise
    }

    class BillingService {
        <<src/lib/billing.ts>>
        +initializeBilling(userId) Promise~BillingOfferingPrices~
        +checkStoreActiveEntitlement(userId) Promise~boolean~
        +purchaseSubscriptionPlan(plan) Promise
        +restoreSubscriptionPurchases() Promise
        +syncSubscriptionWithServer() Promise
        +syncAndFetchPairEntitlement(expectPremium) Promise~PairEntitlement~
        +fetchPairEntitlement() Promise~PairEntitlement~
        +fetchPairAllAiReports(pairId, limit) Promise
        +generateServerAiReport(catalog, force) Promise
        +generateServerBreakupReflection(catalog, force) Promise
        +resetBillingSession() Promise~void~
    }

    class NotificationsService {
        <<src/lib/notifications.ts>>
        +configureNotificationHandler() void
        +scheduleDailyReminder(hour, minute) Promise
        +cancelDailyReminder() Promise
        +sendTestLocalNotification() Promise
        +refreshNotificationsForLocale() Promise~void~
        +registerForPushNotificationsAsync() Promise~PushRegistrationResult~
        +notifyPartnerAnswered(quizDate) Promise~void~
    }

    class ExtraQuestionsService {
        <<src/lib/extraQuestions.ts>>
        +syncExtraQuestions(options) Promise~List~RemoteQuestionRecord~~
    }

    class StorageService {
        <<src/lib/storage.ts>>
        +getHasSeenTutorial() Promise~boolean~
        +setHasSeenTutorialStorage(seen) Promise~void~
        +getCachedDisplayName() Promise~string~
        +getCachedExtraQuestions() Promise
        +getExtraQuestionsSyncState() Promise
        +getDailyReminderSettings() Promise
    }

    class QuestionCatalog {
        <<src/constants/questions.ts>>
        +BUNDLED_QUESTION_META
        +getBundledQuestions(locale) List~Question~
        +buildQuestionCatalog(extra, locale) object
        +evaluateMatch(question, my, partner) boolean
    }

    class I18nService {
        <<src/i18n/*>>
        +SUPPORTED_LOCALES
        +getCurrentLocale() SupportedLocale
        +getDeviceTimeZone() string
        +useSyncDeviceLocale() SupportedLocale
        +formatIsoFullDate(iso, locale) string
        +formatCurrencyAmount(amt, cur, locale) string
    }

    class SupabaseClient {
        <<src/lib/supabase.ts>>
        +boolean isSupabaseConfigured
        +SupabaseClient supabase
    }

    RootLayout --> AppContextProvider : wraps
    RootLayout --> I18nService

    HomeScreen --> AppContextProvider : useApp()
    HomeScreen *-- TutorialModal
    HomeScreen *-- KotaeaiLogo

    QuizScreen --> AppContextProvider : useApp()
    QuizScreen *-- SwipeCard

    WaitingScreen --> AppContextProvider : useApp()
    ResultScreen --> AppContextProvider : useApp()
    ResultScreen *-- AnswerCalendarModal

    HistoryScreen --> AppContextProvider : useApp()
    HistoryScreen *-- AnswerCalendarModal

    AiReportScreen --> AppContextProvider : useApp()
    AiReportScreen --> BillingService

    SettingsScreen --> AppContextProvider : useApp()
    SettingsScreen --> NotificationsService
    AuthCallbackScreen --> AuthService

    AppContextProvider --> SupabaseClient
    AppContextProvider --> AuthService
    AppContextProvider --> BillingService
    AppContextProvider --> NotificationsService
    AppContextProvider --> ExtraQuestionsService
    AppContextProvider --> StorageService
    AppContextProvider --> QuestionCatalog
    AppContextProvider --> I18nService

    AuthService --> SupabaseClient
    BillingService --> SupabaseClient
    NotificationsService --> SupabaseClient
    NotificationsService --> StorageService
    ExtraQuestionsService --> SupabaseClient
    ExtraQuestionsService --> StorageService
```
