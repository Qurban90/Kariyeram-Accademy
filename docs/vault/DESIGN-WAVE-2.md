---
status: active
phase: 2
owner: orchestrator
updated: 2026-12-08
---

# Dalğa 2 dizaynı: T4, T5, T6

UI mühəndisi bu sənədi hərfi icra edir. Əsas: [[CONTRACTS]] ("Dalğa 2 `frozen`"), [[DECISIONS]] (Q2, Q3, Q4, S1, A1, A3, H1–H3, D-03, D-05), vəziyyət [[AGENT_STATE]]. Ziddiyyətdə qayda: DECISIONS > CONTRACTS > bu sənəd > `CLAUDE.md` məhsul qaydaları 7 və 10. Qalan bütün `CLAUDE.md` qaydaları (bir qızılı düymə altda, kart içində kart yox, ≥44 px, sabit hex yox, `Text.tsx`, `Icon`) məcburidir.

## 0. Ümumi qaydalar

- Komponentlər yalnız `apps/app/src/components/ui.tsx`-dən. Yeni komponent yalnız üçdür: `Avatar.tsx`, `CoachMark.tsx` (bölmə 2) və `test/[session].tsx`-dən çıxarılan `QuestionParts.tsx` (bölmə 1.5). Yeni ikon yoxdur; işlənən ikonlar `Icon.tsx`-də var: `flag`, `bookOpen`, `target`, `timer`, `compass`, `stairs`, `trophy`, `check`, `x`, `minus`, `repeat`, `user`, `cube`.
- Bütün mətn `apps/app/src/i18n/az.ts`-dədir (bölmə 4). Ton: "sən", qısa, konkret. Qiymət, endirim, geri sayım, uydurma rəqəm yoxdur.
- Palitra: qarşılama və tab ekranları gecə (`colors`), mini test və qonaq nəticəsi sinif (`RoomTheme`), mövcud test və nəticə ekranları kimi.
- Mövcud `testID`-lər dəyişmir. Silinən elementlər yalnız H2-nin çıxardıqlarıdır (bölmə 6).

## 1. T4 · Dəyər-öncə qarşılama

### 1.1 Axın

```
İlk açılış, girişsiz → /welcome (3 hook sualı, "Keç") → /welcome/test (hər fəndən 1 sual) → /welcome/result
  → /sign-in?intent=save (OTP) → /onboarding (razılıq) → onboarding/complete → Əsas (+ tur, bölmə 2.6)
Girişsiz, qarşılamanı görüb → /sign-in.   Girişli → heç vaxt /welcome görmür.
```

**`app/_layout.tsx` (`Gate`):**
- `const PUBLIC = new Set(['sign-in', 'welcome'])` (`welcome/test`, `welcome/result` ilk seqmentə görə daxildir).
- Yeni vəziyyət `welcomeSeen: boolean | null`. `secureStorage.getItem('karyeram.welcome.seen')` ilə oxunur; effekt `[ready, !!session]`-dan asılıdır (çıxışdan sonra yenidən oxunsun). Oxuma xətası → `true`. `welcomeSeen === null` ikən `<Loading />`.
- Yönləndirmə: `if (!session) { if (!PUBLIC.has(first)) want = welcomeSeen ? '/sign-in' : '/welcome' }`. Qalan şaxələr dəyişmir (girişli istifadəçi `welcome`-dədirsə mövcud `PUBLIC` qaydası onu `/`-ə aparır).
- `sign-in.tsx`-də uğurlu `verifyOtp`-dan sonra `markWelcomeSeen()` çağırılır: köhnə pilot hesabları çıxışdan sonra qarşılamaya düşmür.

**Yeni fayl `src/lib/guest.ts`** (saf + yaddaş; React importu yalnız `useGuestSync` üçün):

| Ad | İş |
| --- | --- |
| `saveHooks(h)`, `loadHooks()`, `clearHooks()` | `karyeram.hooks` (kontrakt forması, `at` = ISO) |
| `resetDiag()`, `appendDiag(item)`, `loadDiag()` | `karyeram.diag`; test açılanda `resetDiag()` (təkrar sual → `400 bad_diagnostic` olmasın) |
| `markWelcomeSeen()` | `karyeram.welcome.seen = '1'` |
| `guestRun` | yaddaşda: `items` (`public/diagnostic` cavabı) və `verdicts: Map<question, { correct: boolean; chosen: number \| null }>`; yalnız nəticə ekranı üçün, saxlanmır |
| `personalLine(hooks, verdicts)` | saf, bölmə 1.7 cədvəli; `guest.test.ts` hər sətri yoxlayır |
| `syncGuest()` | `'ok' \| 'failed' \| 'nothing'`, bölmə 1.8 |
| `useGuestSync()` | `useSyncExternalStore` ilə `{ state: 'idle' \| 'sending' \| 'failed', retry() }` |

API funksiyaları Worker A-nındır (`api.ts`); burada təklif olunan adlar: `api.publicDiagnostic()`, `api.publicDiagnosticAnswer(question, chosen)`, `api.onboardingComplete(hooks, diagnostic)`, `api.setTour(done)`. Girişsiz iki çağırış JWT göndərmir.

### 1.2 Ekran `/welcome` (yeni `app/welcome/index.tsx`)

`<Screen glow title={t.welcome.step(n, 3)} back={n > 1 ? () => setN(n - 1) : undefined} right={<Button small variant="quiet" testID="welcome-skip" label={t.common.skip} onPress={skip} />}>`

Başlıq həmişə render olunur (`title` boş deyil). Yuxarıdan aşağı:

1. Yalnız sual 1-də: `Lockup variant="row"` (`src/components/Brand.tsx`, giriş ekranındakı kimi) və `<P dim>{t.welcome.lead}</P>`.
2. `<H>` sualın mətni; sual 2-də altında `<P dim small>{t.welcome.timeHint}</P>`.
3. `<Group>` içində 3 `ListRow` (cədvəl 1.3): `icon`, `title`; seçilmiş sətirdə `right={<Icon name="check" size={20} color={colors.gold} />}`, `` label={`${title}, ${t.welcome.selected}`} ``. `ListRow` artıq `accessibilityRole="button"` və ≥60 px hündürlük verir.
4. Yalnız sual 1-də, ən altda: `<Button variant="ghost" testID="welcome-have-account" label={t.welcome.haveAccount} />` → `markWelcomeSeen()`, `router.replace({ pathname: '/sign-in', params: { intent: 'login' } })`.

Qızılı düymə yoxdur: cavab sətri özü əməldir (bir toxunuş = bir sual, D-05). Toxunanda seçim göstərilir, `motion.base` (200 ms) sonra növbəti suala keçir və `AccessibilityInfo.announceForAccessibility(<yeni sual>)`. Sual 3 seçiləndə `saveHooks()` → `router.push('/welcome/test')`. "Keç" istənilən sualda: `clearHooks()` (yarımçıq cavab saxlanmır, kontrakt üç sahənin üçünü də tələb edir) → `router.push('/welcome/test')`. Şəbəkə lazım deyil, ona görə yükləmə/xəta vəziyyəti yoxdur.

### 1.3 Hook sualları və enum xəritəsi

| Sual (`az.ts`) | Variant mətni | İkon | Dəyər | `testID` |
| --- | --- | --- | --- | --- |
| `welcome.goalQ` "Nəyə hazırlaşırsan?" | Dövlət qulluğu imtahanına | `flag` | `goal: 'dq'` | `welcome-goal-dq` |
| | Magistratura imtahanına | `bookOpen` | `goal: 'magistr'` | `welcome-goal-magistr` |
| | Hər ikisinə | `target` | `goal: 'both'` | `welcome-goal-both` |
| `welcome.timeQ` "Gündə nə qədər vaxt ayıra bilərsən?" | 10 dəqiqə | `timer` | `dailyMinutes: 10` | `welcome-time-10` |
| | 20 dəqiqə | `timer` | `dailyMinutes: 20` | `welcome-time-20` |
| | 40 dəqiqə və ya çox | `timer` | `dailyMinutes: 40` | `welcome-time-40` |
| `welcome.levelQ` "Hazırlığın hansı səviyyədədir?" | Yeni başlayıram | `compass` | `level: 'new'` | `welcome-level-new` |
| | Bir az hazırlaşmışam | `stairs` | `level: 'some'` | `welcome-level-some` |
| | Yaxşı hazıram, məşq lazımdır | `trophy` | `level: 'strong'` | `welcome-level-strong` |

### 1.4 Ortaq sual hissələri (yeni `src/components/QuestionParts.tsx`)

Mini test məhsulun test ekranı ilə eyni görünməlidir, ona görə `app/test/[session].tsx`-dən iki hissə **olduğu kimi** (eyni `makeSt` stilləri: `stem`, `opt` minHeight 56, `letter`, `verdict`, `feedback`, `fbTitle`) çıxarılır və test ekranı onları istifadə edir:

| Komponent | Props | Qeyd |
| --- | --- | --- |
| `AnswerOptions` | `options: string[]; chosen: number \| null; locked: boolean; result?: { correctIndex: number; explanations?: (string \| null)[] }; onPick(i): void; idPrefix?: string` | `idPrefix` defolt `'opt-'` (test ekranında `opt-${i}` dəyişmir); daxildəki `verdict-right` / `verdict-wrong` saxlanır; `accessibilityRole="radiogroup"` / `"radio"`, mövcud etiket məntiqi |
| `AnswerFeedback` | `correct: boolean; blank: boolean; explanation: string \| null; lawRef?: string \| null; testID?: string` | defolt `testID="feedback"`; `accessibilityLiveRegion="polite"`; `t.test.correct/wrong/blank`, `t.test.explanation`, `t.test.lawRef` |

Test ekranının vizualı və E2E-si dəyişməməlidir (refaktor yalnız köçürmədir).

### 1.5 Ekran `/welcome/test` (yeni `app/welcome/test.tsx`, `RoomTheme` içində)

Açılışda `resetDiag()`, sonra `api.publicDiagnostic()`. `<Screen back title={t.test.question(i + 1, items.length)} right={<Button small variant="quiet" testID="diag-skip" label={t.common.skip} />} dock={…}>`:

1. `<Bar value={100 * i / items.length} />`
2. `<Badge testID="diag-subject" label={item.subject_name} />`
3. Yalnız sual 1-də `<P dim small>{t.guest.intro}</P>`
4. Sualın mətni: `test/[session].tsx`-in `stem` stili, `testID="diag-stem"`, `selectable={false}`
5. `<AnswerOptions idPrefix="diag-opt-" …/>`; cavabdan sonra `result={{ correctIndex: r.correct_index }}` (variant izahı kontraktda yoxdur)
6. Cavabdan sonra `<AnswerFeedback testID="diag-feedback" correct={r.correct} blank={chosen === null} explanation={r.explanation} />` (`law_ref` yoxdur)
7. `<ErrorBox />`
8. Dock (`Dock`): sual vaxtı `Boş burax` (`quiet`, `flex: 1`, `testID="diag-blank"`, `t.test.skip`) + `Cavabla` (primary, `flex: 2`, `testID="diag-confirm"`, `t.test.confirm`, seçim yoxdursa `disabled`); cavabdan sonra tək primary `testID="diag-next"`: `t.test.next`, sonuncuda `t.test.finish`. Hamısı `minHeight: 54`.

Cavab uğurlu olanda: `appendDiag({ question, chosen, ms })` (`ms` = sualın göstərilməsindən cavaba qədər), `guestRun.verdicts.set(...)`, `tapResult(correct)` (`src/lib/haptics.ts`). "Keç" (`diag-skip`) və sonuncu "Nəticəyə bax" → `router.replace('/welcome/result')`.

### 1.6 Ekran `/welcome/result` (yeni `app/welcome/result.tsx`, `RoomTheme` içində)

Açılışda `markWelcomeSeen()`. `answered = verdicts.size`. Variant seçimi: `answered > 0` → **nəticə**; `answered === 0 && hooks` → **testsiz**; ikisi də yoxdursa dərhal `router.replace({ pathname: '/sign-in', params: { intent: 'login' } })`.

`<Screen title={t.result.title} dock={<Dock>…</Dock>}>` (geri oxu yoxdur):

1. Nəticə variantı: `<Card tone="gold" style={{ alignItems: 'center' }}>` içində `` <Stat value={`${correct}/${answered}`} label={t.guest.scoreLabel} /> ``; Card-a `testID="guest-score"`, Stat-ı saran `View`-a `accessibilityLabel={t.guest.scoreA11y(correct, answered)}`. Testsiz variantı: Card yerinə `<H level={2}>{t.guest.noTestTitle}</H>` + `<P dim>{t.guest.noTestSub}</P>`.
2. Yalnız nəticə variantında `<Section title={t.guest.bySubject}>` + `<Group>`: hər cavablanmış sual üçün `` ListRow testID={`guest-subject-${subject}`} title={subject_name} sub={t.test.correct | t.test.wrong | t.test.blank} right={<Icon name="check" | "x" | "minus" color={ok | bad | warn} />} ``. Nəticə yazı ilə də verilir (qayda 4).
3. `<P testID="guest-line">` fərdi cümlə (1.7).
4. `<P dim small>{t.guest.saveNote}</P>` və `<P dim small>{t.subjects.bankNote}</P>`.
5. Dock: `<Button testID="guest-save" label={t.guest.save} style={{ minHeight: 54 }} />` → `router.replace({ pathname: '/sign-in', params: { intent: 'save' } })`; altında `<Button variant="quiet" testID="guest-have-account" label={t.welcome.haveAccount} />` → `intent: 'login'`.

Hesab rəqəmi, faiz və ya "X nəfər" yoxdur; yalnız bu cihazdakı real cavablar.

### 1.7 Fərdi cümlə qaydaları (`personalLine`)

Cümlə = A + B (boş hissə buraxılır).

| Şərt | Hissə | Mətn |
| --- | --- | --- |
| `hooks` var | A | `t.guest.lineGoal(goalPhrase[goal], minutesPhrase[dailyMinutes])` → məs. "Magistratura imtahanına hazırlaşırsan, gündə 20 dəqiqə vaxtın var." |
| test var, `correct === answered` | B | `t.guest.lineAllRight` |
| test var, `0 < correct < answered` | B | `t.guest.lineMixed` |
| test var, `correct === 0` (boşlar daxil) | B | `t.guest.lineNoneRight` |
| test yox, `level = new / some / strong` | B | `t.guest.lineLevel.new / .some / .strong` |

### 1.8 Giriş, razılıq və sinxronizasiya

- `app/sign-in.tsx`: `const { intent } = useLocalSearchParams<{ intent?: 'save' | 'login' }>()`; `intent === 'save'` olanda başlıq `t.auth.saveTagline`, əks halda mövcud `t.auth.tagline`. Başqa dəyişiklik yoxdur.
- `src/lib/auth.tsx`: `Profile`-a `onboarding_done_at: string | null`, `tour_done_at: string | null`; `select(...)`-ə hər iki sütun. **Bu klient yalnız migrasiya istehsalda olandan sonra çıxır** (yoxsa profil sorğusu düşür, bax 7).
- `app/onboarding.tsx` `submit`: `api.consent` → `claimDevice` → `await syncGuest()` (10 s limit; nəticəsindən asılı olmayaraq davam) → `refreshProfile()` → `router.replace('/')`. Düymə bu müddətdə `loading`.
- `syncGuest()`: `profile.onboarding_done_at` doludursa (mövcud hesab) lokal `karyeram.hooks` və `karyeram.diag` silinir, çağırış yoxdur → `'nothing'`. Əks halda `api.onboardingComplete(hooks ?? null, diag?.items ?? null)`; uğur → açarlar silinir, `'ok'`; `400 bad_diagnostic` → bir dəfə `diagnostic: null` ilə təkrar; şəbəkə/server xətası → açarlar qalır, `'failed'`.
- Təkrar cəhd: `useGuestSync` Əsas ekranın fokusunda və `AppState` `active` olanda, 30 saniyədə ən çox bir dəfə, yalnız `profile.onboarded_at && !profile.onboarding_done_at`.

### 1.9 Vəziyyətlər

| Vəziyyət | Ekran | Görünüş |
| --- | --- | --- |
| Suallar yüklənir | `/welcome/test` | `<Loading label={t.guest.loading} />` |
| Diaqnostika sualı yoxdur (`items: []`) | `/welcome/test` | Loading qalır, `router.replace('/welcome/result')` (testsiz variant və ya birbaşa giriş) |
| Yükləmə xətası (şəbəkə, `rate_limited`, server) | `/welcome/test` | `<ErrorBox message={failure.message} onRetry={load} />` + `<Button variant="quiet" testID="diag-without-test" label={t.guest.withoutTest} />` → nəticə |
| Cavab göndərilmədi (şəbəkə) | `/welcome/test` | ErrorBox seçimlərin altında, faza `asking`-ə qayıdır, "Cavabla" yenidən işləyir |
| Cavab `404 not_found` (sual hovuzdan çıxıb) | `/welcome/test` | səssiz növbəti suala; `appendDiag` yoxdur |
| Sinxronizasiya gedir | onboarding | `enter-school` düyməsi `loading` |
| Sinxronizasiya alınmadı | Əsas | `Group` + `ListRow testID="sync-pending" icon="repeat" title={t.guest.syncPending} sub={t.guest.syncPendingSub} label={t.guest.syncRetry}`; toxunuş `retry()`; uğurdan sonra gizlənir |

### 1.10 Qəbul yoxlamaları (T4)

- [ ] Təmiz brauzerdə `/` → `/welcome`; `karyeram.welcome.seen = '1'` olanda → `/sign-in`; girişli istifadəçi `/welcome` yazsa → `/`.
- [ ] Hook sualları cəmi 3 toxunuşdur; hər sualda "Keç" var; yarımçıq cavab `karyeram.hooks`-a yazılmır.
- [ ] Mini test sualı, variantlar, hökm və izah `test/[session].tsx` ilə eyni komponentlərdən gəlir (`QuestionParts.tsx`); düz/səhv yazı ilə də göstərilir.
- [ ] Bazada `diagnostic = true` sual yoxdursa ekran donmur: nəticə (testsiz) və ya giriş.
- [ ] Nəticə ekranında bir qızılı düymə (`guest-save`), altda; qiymət, endirim, uydurma rəqəm yoxdur.
- [ ] `onboarding/complete` şəbəkəsiz alınmayanda lokal açarlar qalır, Əsasda `sync-pending` görünür, internet qayıdanda itir.
- [ ] Mövcud hesabla girişdə qonaq açarları silinir, onboarding təkrarlanmır.
- [ ] 360×640 və 390×844-də hook variantları, mini test Dock-u və nəticə Dock-u üfüqi sürüşmə olmadan görünür.

## 2. T5 · Sadələşdirmə, profil şəkli, Paket, tur

### 2.1 Dəyişikliklər

| Fayl | Dəyişiklik | Səbəb |
| --- | --- | --- |
| `src/components/ui.tsx` `Screen` | yeni prop `avatar?: boolean` (2.2) | profil hər tabda eyni yerdə, bir mənbədən (S1) |
| `ui.tsx` `StepDock` | `label` istəyə bağlı olur (`label?: string`, yoxdursa kicker render olunmur); yeni `tourId?: TourTarget` | dok başlığı artıq əməli deyir; "Növbəti addım" hər vəziyyətdə təkrar olunur və kiçik ekranda ~20 px yer yeyir |
| `app/(tabs)/index.tsx` | `<H>` salam başlığa keçir; `streak` Badge məzmunun ilk sətrinə; fənlər siyahısında yalnız `p.total > 0` olan fənlər (heç biri yoxdursa Section gizlənir); `door-live` yalnız `live` və ya `scheduled` sessiya varsa; `code-strip` və `showCode` silinir; StepDock-lardan `label` çıxır, hamısına `tourId="next"` | Fənlər tabı tam kataloqdur, Əsas yalnız işlənə bilənləri göstərir; boş "Oxu zalı" sətri ölü yoldur; kod sahəsi yoxdur (H2) |
| `app/(tabs)/subjects.tsx` | `<H>` başlığa keçir; başlıqdan sonra `<P dim small testID="bank-note">{t.subjects.bankNote}</P>`; caption T6 | dəyər mətni bir yerdə |
| `app/(tabs)/review.tsx` | `<H>` başlığa keçir; StepDock-dan `label` çıxır (bölmə başlığı eynisini deyir) | təkrar yazı |
| `app/(tabs)/pack.tsx` | 2.4 | H2 |
| `src/components/TabBar.tsx` | etiket və ikonlar **dəyişmir** (`Əsas/home`, `Fənlər/book`, `Təkrar/repeat`, `Paket/key`); `subjects` elementinə `ref={useTourTarget('subjects')}` (hook xəritənin xaricində bir dəfə) | etiketlər artıq bir sözlükdür; `key` "tam giriş" mənasını kodsuz da daşıyır; dəyişiklik öyrənilmiş yeri pozardı |
| `app/profile.tsx` | 2.5 | təkrar tur və paket nişanı |
| `src/room/RoomPanel.tsx` | yalnız T6 (`learn.topicProgress`); "Öyrən / Özünü yoxla" girişi dəyişmir | giriş nöqtəsi artıq bir ekrandadır (fənn otağı) |

Müəllim, admin, canlı dərs və 3D ekranlarına toxunulmur.

### 2.2 Profil şəkli və `Screen`

**`Screen` (`ui.tsx`):** `avatar` verilib (yalnız `tab` ilə) → mövcud `(title || back)` başlığı əvəzinə sabit (sürüşməyən) sətir render olunur:

```tsx
<View style={s.tabHeader}>
  <ProfileAvatar />
  <Text accessibilityRole="header" numberOfLines={1} style={s.tabTitle}>{title}</Text>
  {right}
</View>
```

`tabHeader: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingTop: space.sm, minHeight: 60, maxWidth: 760, width: '100%', alignSelf: 'center' }`, `tabTitle: { flex: 1, color: colors.ivory, fontFamily: type.display, fontSize: 24, lineHeight: 30, letterSpacing: -0.2 }`. Profil şəkli ekranın sol kənarından 16 px, təhlükəsiz sahənin altından 8 px aşağıdadır; başlıq ondan 12 px sağda. Yüklənmə ekranları da (`if (loading) return <Screen tab avatar title={…}><Loading /></Screen>`) eyni başlığı göstərir: başlıq tullanmır.

**Yeni `src/components/Avatar.tsx`** (`ui.tsx`-i import etmir; `ui.tsx` onu import edir):

| Export | Props | Təsvir |
| --- | --- | --- |
| `Avatar` | `name: string; premium: boolean; onPress(): void; testID?: string; targetRef?: (n: View \| null) => void` | `Pressable` 44×44, `borderRadius: 22`, `backgroundColor: colors.surfaceHi`, `borderWidth: 1`, `borderColor: colors.lineStrong` (premium: `1.5`, `colors.gold`); basılı: `colors.surfaceTop`; `hitSlop={4}`. İçində ilk hərf: `name.trim().charAt(0).toLocaleUpperCase('az')`, `type.display`, 19 px, `colors.ivory`; ad boşdursa `<Icon name="user" size={20} />` |
| `PremiumMark` | — | 16×16 dairə, `position: 'absolute', right: -2, bottom: -2`, `backgroundColor: colors.gold`, `borderWidth: 2`, `borderColor: colors.night`, içində `<Icon name="check" size={10} strokeWidth={3} color={colors.onGold} />`; `testID="premium-badge"`; ekran oxuyucusundan gizli (mənanı Avatar etiketi daşıyır). Endirim nişanı deyil: rəqəm, faiz, "PRO" yazısı yoxdur |
| `ProfileAvatar` | — | `useAuth().profile`, `useEnrollments()`; `premium = (enr.data ?? []).some(e => Date.parse(e.access_until) > Date.now())` (`hasAccess`-dən **yox**: o, pulsuz mərhələdə süni sətir qaytarır, `free_access` nişan vermir); `onPress = () => router.push('/profile')`; `testID="avatar-button"`, `accessibilityRole="button"`, `accessibilityLabel = premium ? t.avatar.labelPremium(name) : name ? t.avatar.label(name) : t.avatar.noName`; `targetRef = useTourTarget('avatar')` |

Hər tab ekranında (`index`, `subjects`, `review`, `pack`) çağırış: `<Screen tab avatar title={…}>`. Home: `title={first ? t.hall.greeting(first) : t.home.hello}`; Fənlər: `t.subjects.title`; Təkrar: `t.review.title`; Paket: `t.pack.title`. Məzmundakı köhnə `<H>{…}</H>` silinir.

### 2.3 Tab ekranları yuxarıdan aşağı

**Əsas** (`index.tsx`): başlıq (profil + salam) → `<Badge testID="streak" …/>` (`alignSelf: 'flex-start'`) → `<Meter testID="readiness" …/>` (caption T6) → `<ErrorBox />` → `sync-pending` sətri (şərtli) → `<Section title={t.home.subjects}>` yalnız məzmunlu fənlər, `door-${id}` sətirləri, `sub={t.home.subjectSub(p.topics, p.seen)}` → `<Group>` `door-live` (şərtli) → Dock: StepDock (`label` yoxdur, `tourId="next"`) → tur (2.6).

**Fənlər:** başlıq → `bank-note` → `ErrorBox` → hər fənn üçün mövcud `Card` (`subject-${id}`), caption `t.subjects.answered(p.seen, p.correct)`; məzmunsuz fənlər burada `t.subjects.soon` ilə qalır. Dock yoxdur.

**Təkrar:** başlıq → qalan hər şey olduğu kimi; StepDock-da `label` yoxdur.

### 2.4 Paket tabı (`app/(tabs)/pack.tsx`, H2)

Silinir: `code`, `redeem` sahəsi və düyməsi, `api.redeem` çağırışı, "Hesab" bölməsi və `go-profile` sətri. **Hesab sətri saxlanmır:** profilin tək girişi profil şəklidir (S1: "Paket profilin içində deyil", tərsi də); iki giriş "profil haradadır?" sualını təkrar yaradır, Paket isə yalnız paket haqqında olur. Kabinetdəki çıxış, məxfilik və silmə profil şəklindən bir toxunuşdadır.

Yuxarıdan aşağı (`<Screen tab avatar title={t.pack.title}>`, Dock yoxdur: ekranda əməl yoxdur, alış düyməsi qadağandır):

1. `enr.isLoading` → `<Loading />`; `enr.error` → `<ErrorBox onRetry={() => enr.refetch()} />`.
2. Vəziyyət:
   - aktiv paket (`active.length > 0`): `<Section title={t.pack.active}>` + `<Group>`, hər fənn `` ListRow testID={`sub-${subject_id}`} icon="check" title={ad} sub={t.room.accessUntil(fmtDate(access_until))} `` (mövcud);
   - pulsuz mərhələ: `<Card testID="pack-status">` `H level={3}` `t.pack.free` + `P dim small` `t.pack.freeSub` (mövcud açarlar);
   - heç biri: eyni Card, `t.pack.none` + `t.pack.noneSub` (yeni mətn) + `<P dim small>{t.pack.storeSoon}</P>`.
3. `<Section title={t.pack.freeTier}>` + `<Group>`: `t.pack.freeRows`-un 3 sətri, `ListRow icon="check"`, toxunulmaz.
4. `<Section title={t.pack.paidTier}>` + `<Group>`: `t.pack.paidRows`-un 3 sətri, eyni.
5. `view3dSupported` olduqda `<Section title={t.pack.more}>` + `<Group>` + mövcud `ListRow testID="toggle-3d" icon="cube" …`; native-də bölmə yoxdur.

Qiymət, müddət, "Al", "Abunə ol", mağaza keçidi yoxdur.

### 2.5 Profil (`app/profile.tsx`)

- Yuxarı Card: ad `H level={2}`, aktiv paket varsa altında `<Badge tone="gold" icon="check" label={t.avatar.premium} />` (`testID` yoxdur: `premium-badge` tab ekranlarında qalır, eyni vaxtda açıq ekranlarda təkrarlanmasın).
- `<LinkIdentity />`-dən sonra: `<Button variant="ghost" testID="tour-replay" label={t.tour.replay} onPress={…} />` → `replayTour()` → `router.navigate('/')`.

### 2.6 Tur (coach-mark)

**Yeni `src/lib/tour.ts`** (UI importu yoxdur):

| Ad | İş |
| --- | --- |
| `type TourTarget = 'subjects' \| 'next' \| 'avatar'` | Dalğa 3-də `'next'` → `'feed'` (`tab-feed`) |
| `useTourTarget(id \| null)` | ref callback; node-u `Map<TourTarget, Set<View>>`-ə əlavə edir, unmount-da silir. `null` → heç nə |
| `measureTarget(id)` | dəstdəki node-lardan `measureInWindow` ilə eni və hündürlüyü > 0 olan və pəncərəyə düşən birincisi (gizli tablar `display: none` olduğu üçün 0 qaytarır); 300 ms-də cavab yoxdursa `null` |
| `shouldStartTour(profile)` | `forceOnce` bayrağı → `true`; əks halda `!profile.tour_done_at && (await secureStorage.getItem('karyeram.tour.done')) !== '1'` |
| `finishTour()` | lokal `'1'`, `api.setTour(true)` (gözlənmir). Lokal `'1'` + server boş qalıbsa, növbəti Əsas fokusunda bir dəfə yenidən göndərilir |
| `replayTour()` | lokal açar silinir, `forceOnce = true`, `api.setTour(false)` (xəta udulur: təkrar lokal da işləyir) |

**Əsas ekranda işə düşmə:** `loading === false`, ekran fokusdadır, `shouldStartTour` `true` → 500 ms sonra `<CoachMark steps={HOME_TOUR} onClose={() => { setTourOn(false); void finishTour() }} />`. "Keç" və "Başla" eyni cür bitirir (tur bir dəfədir). Tətbiq tur ortasında bağlansa, heç nə yazılmır və tur növbəti dəfə yenidən çıxır.

`HOME_TOUR`: 1) `subjects`, `t.tour.subjectsTitle/Body`, düzbucaq; 2) `next`, `t.tour.nextTitle/Body`, düzbucaq; 3) `avatar`, `t.tour.avatarTitle/Body`, dairə.

**Yeni `src/components/CoachMark.tsx`:** `CoachMark({ steps, onClose }: { steps: { target: TourTarget; title: string; body: string; shape: 'rect' | 'circle' }[]; onClose(): void })`.

- **Qat:** `Modal transparent statusBarTranslucent animationType={reduceMotion ? 'none' : 'fade'} onRequestClose={onClose}` (Android geri = "Keç"). İçində tam ekran `react-native-svg` (`Icon.tsx` artıq işlədir): `<Path fillRule="evenodd" fill={colors.overlay} d={pəncərə düzbucağı + yuvarlaq dəlik} />` və dəliyin üstündə `<Rect fill="none" stroke={colors.gold} strokeWidth={2} />`. SVG ekran oxuyucusundan gizli. Dəlik toxunuşu qəbul etmir; yalnız düymələr işləyir. Yeni native kitabxana yoxdur.
- **Dəlik:** hədəf + hər tərəfdən 6 px; `rect` radiusu `radius.md` (12), `circle` radiusu `min(w, h) / 2 + 6`; pəncərə sərhədinə sıxılır.
- **İpucu kartı:** `backgroundColor: colors.surfaceTop`, `borderColor: colors.lineStrong`, `borderRadius: radius.lg`, `padding: space.lg`, `gap: space.md`, eni `min(window.width - 32, 360)`, mərkəzi hədəfin mərkəzinə, sol `[16, W - 16 - en]` arasında. Məzmun: addım göstəricisi `<Text testID="tour-step" accessibilityLabel={t.tour.stepA11y(n, total)}>{t.tour.step(n, total)}</Text>` (`font.small`, `colors.ivoryDim`) → `<H level={3}>` başlıq → `<P small>` cümlə → düymə sırası `flexDirection: 'row-reverse'`, `gap: space.sm`: `<Button testID="tour-next" label={son ? t.common.start : t.common.next} style={{ flex: 1, minHeight: 54 }} />` və son addımdan başqa `<Button variant="quiet" testID="tour-skip" label={t.common.skip} style={{ minHeight: 54 }} />` (ağac sırası: əvvəl "Növbəti", sonra "Keç").
- **Yerləşmə:** kartın hündürlüyü `onLayout` ilə ölçülür (ilk çəkiliş `opacity: 0`). Altda yer varsa (`dəlik.alt + 12 + h ≤ H - insets.bottom - 8`) altda; yoxsa üstdə (`dəlik.üst - 12 - h ≥ insets.top + 8`); ikisi də yoxdursa ekranın altına yapışır. Nəticə: addım 1 (tab) və 2 (dok) üstdə, 3 (profil) altda; 360×640-də də.
- **Ölçmə:** açılışda bütün addımlar ölçülür; ölçülə bilməyən addım siyahıdan çıxır və `total` qalanların sayıdır ("1 / 2"). Heç biri ölçülmürsə tur açılmır və `finishTour` çağırılmır (növbəti tətbiq açılışında bir dəfə yenidən cəhd). Əsasda StepDock yoxdursa (`progress` xətası) addım 2 düşür.
- **Fırlanma / ölçü dəyişməsi:** `useWindowDimensions` dəyişəndə iki `requestAnimationFrame`-dən sonra cari hədəf yenidən ölçülür; alınmasa növbəti addıma keçir.
- **Ekran oxuyucusu:** kartın kökündə `accessibilityViewIsModal`, `role="dialog"`, `aria-modal`, `aria-label={t.tour.dialogLabel}`, `accessibilityLiveRegion="polite"`; hər addım dəyişəndə `AccessibilityInfo.announceForAccessibility(t.tour.announce(n, total, title, body))`. Fokus sırası: göstərici → başlıq → cümlə → Növbəti/Başla → Keç. Cümlələr hədəfin yerini sözlə deyir ("Aşağıdakı", "Yuxarı soldakı").
- **Veb:** `Escape` = "Keç" (`keydown` dinləyicisi yalnız `Platform.OS === 'web'`), açılanda fokus `tour-next`-ə. Tab panelinin `maxWidth: 760` mərkəzləşməsi ölçmədə nəzərə alınır (koordinatlar pəncərəyə görədir).
- **Hərəkət:** dəlik addımlar arasında animasiyasız yerini dəyişir; kart `motion.base` ilə görünür, `isReduceMotionEnabled()` olanda animasiya yoxdur. Turun özü ilk suala çatmağı ən çox 3 toxunuş gecikdirir (və ya 1, "Keç").

### 2.7 Qəbul yoxlamaları (T5)

- [ ] Dörd tab ekranında yuxarı solda 44 px dairə `avatar-button`; toxunuş `/profile` açır; başlıq onunla bir sətirdədir; 360 px enində uzun ad bir sətirdə üç nöqtə ilə kəsilir.
- [ ] Aktiv `enrollments` sətri olanda `premium-badge` görünür; `free_access` açıq, paketi olmayan istifadəçidə görünmür.
- [ ] Əsasda məzmunsuz fənn sətri, `code-strip`, "Növbəti addım" kickeri yoxdur; canlı və ya planlı dərs olmayanda `door-live` yoxdur.
- [ ] Paket tabında kod sahəsi, qiymət, alış düyməsi, `go-profile` yoxdur; status, iki müqayisə siyahısı və (vebdə) `toggle-3d` var.
- [ ] Tur onboarding-dən sonra Əsasda bir dəfə açılır; üç hədəf düzgün işıqlanır; hər addımda çıxmaq olur; ikinci açılışda çıxmır; `tour-replay` onu yenidən açır.
- [ ] Tur 390×844 və 360×640-də ipucu kartı hədəfi örtmür; pəncərə ölçüsü dəyişəndə dəlik hədəfi izləyir.
- [ ] Bütün yeni elementlərdə `accessibilityRole`, etiket və ≥44 px; yeni sabit hex yoxdur (`usePalette()`).
- [ ] `test/[session].tsx` refaktordan sonra eyni görünür, E2E test addımları dəyişmədən keçir.

## 3. T6 · Bankın ümumi sayı ekrandan çıxır

`progress` marşrutu və `TopicProgress` dəyişmir; dəyişən yalnız mətn funksiyalarının parametrləridir. Faiz (`Meter`, Əsasdakı `%`) qalır: o, tələbənin öz irəliləyişidir.

| Açar | Köhnə | Yeni imza və mətn | Çağırış yeri |
| --- | --- | --- | --- |
| `home.readinessSub` | `(correct, total)` "${total} sualdan ${correct}-i…" | `` (correct: number, seen: number) => `İşlədiyin ${seen} sualdan ${correct} sualı son dəfə düz cavablamısan.` `` | `index.tsx`: `t.home.readinessSub(correct, seen)`; `total` dəyişəni silinir |
| `home.subjectSub` | `(topics, total)` "${topics} mövzu, ${total} sual" | `` (topics: number, seen: number) => seen > 0 ? `${topics} mövzu · ${seen} sual işləmisən` : `${topics} mövzu · hələ başlamamısan` `` | `index.tsx`: `t.home.subjectSub(p.topics, p.seen)` |
| `subjects.answered` | `(seen, total)` "${total} sualdan ${seen}-i işlənib" | `` (seen: number, correct: number) => seen > 0 ? `İşlədiyin ${seen} sualdan ${correct} sualı son dəfə düz cavablamısan.` : 'Bu fəndən hələ sual işləməmisən.' `` | `subjects.tsx`: `t.subjects.answered(p.seen, p.correct)` |
| `learn.topicProgress` (əlavə) | `(correct, total)` "${total} sualdan ${correct}-i düz" | `` (correct: number, seen: number) => `${seen} sual işləmisən · ${correct} düz` `` | `RoomPanel.tsx:175`: şərt `p && p.seen > 0 ? t.learn.topicProgress(p.correct, p.seen) : …` |
| `subjects.bankNote` (yeni) | — | 'Sual bazası daim yenilənir: yeni suallar dərc olunan kimi burada görünür.' | Fənlər tabı, qonaq nəticəsi |

Rəqəmə şəkilçi yapışdırılmır ("5-i", "6-sı" xətası olmasın): rəqəmdən sonra həmişə söz gəlir.

**Qəbul yoxlamaları (T6):**
- [ ] `apps/` altında `2220` və `2 220` axtarışı 0 qaytarır (D-03); `rows.reduce(... r.total ...)` nəticəsi heç bir mətnə ötürülmür.
- [ ] Yeni tələbədə: Əsas caption `t.home.readinessNone`, fənn sətri "hələ başlamamısan", Fənlər kartı "hələ sual işləməmisən".
- [ ] 10 sual işləyəndən sonra caption "İşlədiyin 10 sualdan N sualı…" və N real düz sayıdır.

## 4. `az.ts` əlavələri

Mövcud açarlar təkrar istifadə olunur: `common.next` "Növbəti", `common.retry`, `test.question`, `test.skip`, `test.confirm`, `test.next`, `test.finish`, `test.correct`, `test.wrong`, `test.blank`, `test.explanation`, `result.title`, `hall.greeting`, `home.hello`, `home.readinessNone`, `pack.title`, `pack.free`, `pack.freeSub`, `pack.none`, `pack.more`, `pack.tour`, `pack.tourSub`, `room.accessUntil`, `subjects.title`, `subjects.soon`, `review.title`. `room.start` və `cine.skip` ekrana bağlı olduğu üçün `common`-a ayrıca açar əlavə olunur.

| Açar | Mətn |
| --- | --- |
| `common.skip` (yeni) | `'Keç'` |
| `common.start` (yeni) | `'Başla'` |
| `auth.saveTagline` (yeni) | `'Daxil ol, nəticən itməsin'` |
| `welcome.step` | `` (n: number, total: number) => `${n} / ${total}` `` |
| `welcome.lead` | `'Üç qısa sual, sonra kiçik səviyyə testi. Hesab lazım deyil.'` |
| `welcome.goalQ` | `'Nəyə hazırlaşırsan?'` |
| `welcome.goal` | `{ dq: 'Dövlət qulluğu imtahanına', magistr: 'Magistratura imtahanına', both: 'Hər ikisinə' }` |
| `welcome.timeQ` | `'Gündə nə qədər vaxt ayıra bilərsən?'` |
| `welcome.timeHint` | `'Dərsə və suallara birlikdə.'` |
| `welcome.time` | `{ 10: '10 dəqiqə', 20: '20 dəqiqə', 40: '40 dəqiqə və ya çox' }` |
| `welcome.levelQ` | `'Hazırlığın hansı səviyyədədir?'` |
| `welcome.level` | `{ new: 'Yeni başlayıram', some: 'Bir az hazırlaşmışam', strong: 'Yaxşı hazıram, məşq lazımdır' }` |
| `welcome.selected` | `'seçilib'` |
| `welcome.haveAccount` | `'Artıq hesabım var'` |
| `guest.intro` | `'Hər fəndən bir sual. Cavabdan sonra izahını görəcəksən.'` |
| `guest.loading` | `'Suallar hazırlanır…'` |
| `guest.withoutTest` | `'Testsiz davam et'` |
| `guest.scoreLabel` | `'düz cavab'` |
| `guest.scoreA11y` | `` (c: number, n: number) => `${n} sualdan ${c} sualı düz cavablamısan` `` |
| `guest.bySubject` | `'Fənlər üzrə'` |
| `guest.noTestTitle` | `'Seçimlərin yadda qaldı'` |
| `guest.noTestSub` | `'Mini testi indi aça bilmədik. Daxil ol, sualları hesabında işləyərsən.'` |
| `guest.save` | `'Nəticəni yadda saxla'` |
| `guest.saveNote` | `'Daxil olanda cavabların və seçimlərin hesabına yazılacaq.'` |
| `guest.goalPhrase` | `{ dq: 'Dövlət qulluğu imtahanına', magistr: 'Magistratura imtahanına', both: 'Həm dövlət qulluğu, həm də magistratura imtahanına' }` |
| `guest.minutesPhrase` | `{ 10: '10 dəqiqə', 20: '20 dəqiqə', 40: 'ən azı 40 dəqiqə' }` |
| `guest.lineGoal` | `` (goal: string, minutes: string) => `${goal} hazırlaşırsan, gündə ${minutes} vaxtın var.` `` |
| `guest.lineAllRight` | `'Hamısı düzdür. İndi mövzuları bir-bir yoxlayıb zəif yerini tapaq.'` |
| `guest.lineMixed` | `'Səhv etdiyin fəndən başla: hər cavabdan sonra izah var.'` |
| `guest.lineNoneRight` | `'Narahat olma, bu yalnız başlanğıcdır: dərsi oxu, sonra testlə yoxla.'` |
| `guest.lineLevel` | `{ new: 'Sıfırdan başlayırıq: əvvəl dərsi oxu, sonra testlə özünü yoxla.', some: 'Bildiklərini testlə yoxla, boşluqları dərslə doldur.', strong: 'Sınaq imtahanları ilə vaxtını idarə etməyi məşq et.' }` |
| `guest.syncPending` | `'Nəticən hələ hesabına yazılmayıb'` |
| `guest.syncPendingSub` | `'İnternet olanda özümüz göndərəcəyik. İndi göndərmək üçün toxun.'` |
| `guest.syncRetry` | `'Nəticəni yenidən göndər'` |
| `avatar.label` | `` (name: string) => `Profil: ${name}` `` |
| `avatar.labelPremium` | `` (name: string) => `Profil: ${name}. Paket aktivdir` `` |
| `avatar.noName` | `'Profil'` |
| `avatar.premium` | `'Paket'` |
| `tour.dialogLabel` | `'Tətbiq təlimatı'` |
| `tour.step` | `` (n: number, total: number) => `${n} / ${total}` `` |
| `tour.stepA11y` | `` (n: number, total: number) => `Addım ${n}, cəmi ${total}` `` |
| `tour.announce` | `` (n: number, total: number, title: string, body: string) => `Addım ${n}, cəmi ${total}. ${title}. ${body}` `` |
| `tour.subjectsTitle` | `'Dərslər və testlər'` |
| `tour.subjectsBody` | `'Aşağıdakı "Fənlər" tabında fənni seç: dərsi oxu, sonra testlə özünü yoxla.'` |
| `tour.nextTitle` | `'Növbəti addımın'` |
| `tour.nextBody` | `'Bu gün nə edəcəyini burada göstəririk: təkrar, yarımçıq test və ya yeni suallar. Bir toxunuşla başla.'` |
| `tour.avatarTitle` | `'Profilin'` |
| `tour.avatarBody` | `'Yuxarı soldakı dairə profilini açır: hesabın və ayarların oradadır.'` (Dalğa 3: `'Yuxarı soldakı dairə profilini açır: statistikan, dostların və ayarların oradadır.'`) |
| `tour.replay` | `'Tətbiq təlimatını təkrar izlə'` |
| `pack.active` (dəyişir) | `'Paketin aktivdir'` |
| `pack.noneSub` (dəyişir) | `'Hər fənnin pulsuz mövzuları açıqdır.'` |
| `pack.storeSoon` | `'Paketi tətbiqdə almaq hələ mümkün deyil.'` |
| `pack.freeTier` | `'Pulsuz versiyada'` |
| `pack.paidTier` | `'Paketdə'` |
| `pack.freeRows` | `['Pulsuz işarəli mövzular və onların sualları', 'Pulsuz işarəli konspektlər', 'Açıq mövzularda izah, təkrar və sınaq imtahanı']` |
| `pack.paidRows` | `['Bütün mövzular və suallar', 'Bütün konspektlər', 'Profil şəklinin yanında paket nişanı']` |
| `room.locked` (dəyişir) | `'Paketlə açılır'` |
| `room.noAccess` (dəyişir) | `'Bağlı mövzular paketlə açılır. Ətraflı: Paket bölməsi.'` |
| `review.weakLocked` (dəyişir) | `'Bu mövzu bağlıdır: paketlə açılır'` |
| `library.locked` (dəyişir) | `'Paketlə açılır'` |
| T6 açarları | bölmə 3 |
| Silinir (istifadəsiz qalır) | `pack.code`, `pack.codeLead`, `pack.account`, `home.codeStrip`, `home.codeStripSub` |

`profile.redeem*` açarları müəllim/kod alətləri üçün qalır (silmə qərarı Worker B-nin `grep`-inə bağlıdır).

## 5. Yeni interaktiv elementlər

| `testID` | Element | `accessibilityRole` | Etiket |
| --- | --- | --- | --- |
| `welcome-goal-*`, `welcome-time-*`, `welcome-level-*` | `ListRow` | `button` | variant mətni (+ ", seçilib") |
| `welcome-skip`, `diag-skip` | `Button small quiet` | `button` | `t.common.skip` |
| `welcome-have-account`, `guest-have-account` | `Button ghost/quiet` | `button` | `t.welcome.haveAccount` |
| `diag-opt-{i}` | `AnswerOptions` | `radio` | "A. mətn" (+ hökm) |
| `diag-blank`, `diag-confirm`, `diag-next` | `Button` | `button` | `t.test.skip` / `confirm` / `next` / `finish` |
| `diag-without-test` | `Button quiet` | `button` | `t.guest.withoutTest` |
| `guest-save` | `Button primary` | `button` | `t.guest.save` |
| `avatar-button` | `Avatar` | `button` | `t.avatar.label*` |
| `tour-next`, `tour-skip` | `Button` | `button` | `t.common.next` / `start` / `skip` |
| `tour-replay` | `Button ghost` | `button` | `t.tour.replay` |
| `sync-pending` | `ListRow` | `button` | `t.guest.syncRetry` |

Oxunan (interaktiv olmayan) yeni `testID`-lər: `diag-subject`, `diag-stem`, `diag-feedback`, `guest-score`, `guest-subject-{subject}`, `guest-line`, `premium-badge`, `tour-step`, `bank-note`.

## 6. E2E-yə təsir (`tests/e2e/web.e2e.mjs`)

| Sətir | İndi | Olmalı |
| --- | --- | --- |
| 128–130 | `/` → `**/sign-in` | `/` → `**/welcome`; `welcome-have-account` → `**/sign-in`. Ayrıca addım: hook → mini test → `guest-save` (lokal bazada `diagnostic` sual varsa) |
| 113–114 `signUp` | birbaşa `/sign-in` | dəyişmir (`/sign-in` açıqdır); sonda `tour-skip` klikləyir |
| 123, 604 | `door-live` gözlənilir | `readiness` gözlənilir (`door-live` artıq şərtlidir) |
| 160–161 | onboarding → `door-informatika` | arada `tour-skip` (tur modaldır, kliklər keçmir) |
| 438–442 | `code`, `redeem`, `go-profile` | kod addımı silinir (H2); profil `getByTestId('avatar-button').filter({ visible: true })` ilə (açılmış tablar DOM-da qalır, `testID` dörd dəfə olur) |

## 7. Açıq qalanlar

1. **A1b:** pulsuz hədlər qərarlaşmayıb; `pack.freeRows` yalnız bu gün serverdə doğru olanı deyir. Hədd qərarı gələndə sətirlər dəyişir.
2. **Deploy sırası:** `auth.tsx` yeni sütunları seçir; migrasiya istehsalda olmadan bu klient çıxsa profil yüklənmir və hamı bloklanır. Ya migrasiya əvvəl gedir, ya da seçim xətada köhnə sütun siyahısına düşür (orkestrator seçir).
3. Mövcud pilot hesabları `tour_done_at` boş olduğu üçün turu bir dəfə görəcək (kontrakta uyğun). İstənməsə migrasiya onu `onboarded_at` ilə doldurmalıdır.
4. `public/diagnostic/answer`-in `correct_index`-i `options` massivinin sırasına görə qəbul edilib; server variantları qarışdırırsa kontrakt dəqiqləşməlidir.
5. Android-də `Modal statusBarTranslucent` + edge-to-edge ilə `measureInWindow` koordinatlarının üst-üstə düşməsi telefonda yoxlanmayıb (`yoxlanmayıb`). Sürüşmə olarsa düzəliş: `insets.top` qədər kompensasiya.
6. RN-web `Modal`-ın fokus tələsi bu versiyada yoxlanmayıb; yoxdursa `Tab` fokusu arxa səhifəyə keçə bilər.
7. `learn.topicProgress` tapşırıqdakı üç mətnə daxil deyildi; eyni məlumatı (mövzu bankının sayını) göstərdiyi üçün əlavə olunub. Orkestrator təsdiqləməlidir.
8. `door-live`-ı "canlı **və ya planlı** dərs yoxdursa gizlət" kimi şərh etdim: planlı dərsin yolu itməsin.
9. `onboarding/complete`-in qaytardığı `diagnostic` nəticəsi Dalğa 2-də heç yerdə göstərilmir; serverin bu cavabları `progress`-ə yazıb-yazmadığı kontraktda yoxdur.
10. `errors` xəritəsi "siz" ilə yazılıb, qonaq axını onu təkrar işlədir: ton qarışıq qalır (bütün xəritənin dəyişməsi bu dalğanın işi deyil).
11. `store_enabled = true` olanda göstəriləcək onboarding-sonrası Paket ekranı dizayn olunmayıb (A1-ə qədər gizlidir).
