---
status: active
phase: 3
owner: orchestrator
updated: 2026-12-08
---

# Dalğa 3 dizaynı: T7 Bülleten, T8 Profil və dostlar, T9 Ayarlar

UI mühəndisi bu sənədi hərfi icra edir, hər sessiyada **bir iş paketi** (bölmə 1). Əsas: [[CONTRACTS-WAVE-3]] (dondurulub: tiplər, marşrutlar, klient funksiyaları bölmə 6, xəta mətnləri bölmə 7, QR bölmə 8, native modullar bölmə 10), [[DECISIONS]] (Q4, Q5/H4, Q6, S1, S2, D-07, D-08, H3, H6), [[DESIGN-WAVE-2]] (`Screen avatar`, `Avatar`, `PremiumMark`, `ProfileAvatar`, `CoachMark`, `tour.ts`, Paket tabı; burada yenidən dizayn olunmur), vəziyyət [[AGENT_STATE]].

Ziddiyyətdə qayda: DECISIONS > CONTRACTS-WAVE-3 > DESIGN-WAVE-2 > bu sənəd > `CLAUDE.md` məhsul qaydaları 7, 10 və "dörd tab" (H3 beşinci tabı əlavə edir). Qalan `CLAUDE.md` qaydaları məcburidir: bir qızılı düymə və o da altda, kart içində kart yox, toxunma ≥ 44 px (əsas düymə 54–56), sabit hex yox (`usePalette()`, `useSheet`), mətn `src/components/Text.tsx`, ikon `Icon`, bütün mətn `apps/app/src/i18n/az.ts`, mövcud `testID`-lər dəyişmir.

## 0. Ümumi qaydalar

- **Məlumat yalnız kontraktdan.** UI yalnız [[CONTRACTS-WAVE-3]] bölmə 6-dakı funksiyaları çağırır: `social.*`, `settingsApi.*`, `pickAvatar`, `requestReauth`, `setPassword`, `passwordSignIn`, `scheduleStreakReminders`, `cancelReminders`, `signOutEverywhere`, `avatarUrl` və hook-lar (`useProfile`, `useMyProfile`, `useFeed`, `useComments`, `useFriends`, `useBlocks`, `useNotifications`, `useSocialSummary`, `useSettings`). Hər rəqəm bu cavablardan gəlir (qayda 1). Kontraktda olmayan sahə uydurulmur; çatışmayanlar bölmə 13-dədir.
- **Başqa istifadəçi yalnız `no` (`student_no`) ilə** açılır: `/profile/[no]`. UUID heç yerdə yoxdur.
- **Palitra:** bütün yeni ekranlar gecə palitrasıdır (`colors`), tab ekranları kimi. `RoomTheme` işlənmir.
- **Siyahılar:** sonsuz siyahı olan ekranlar `Screen scroll={false} padded={false}` + `FlatList` (`contentContainerStyle={{ padding: space.lg, gap: space.md, maxWidth: 760, width: '100%', alignSelf: 'center', paddingBottom: space.xxl }}`). `ScrollView` içində `FlatList` qoyulmur.
- **Xəta mətni:** `ApiFailure.message` (`errorText(code)`); yeni kodların mətni bölmə 10-dakı `errors` əlavələridir (kontrakt bölmə 7 ilə hərfi eyni).
- **Native modullar** (H6): çağırış anında, `try/require` ilə, `src/lib/haptics.ts` nümunəsi kimi. Modul yoxdursa (köhnə APK) funksiya `null`/`false` qaytarır və UI bölmədə göstərilən ehtiyat yolu açır. Yeni APK və telefon yoxlaması olmadan "işləyir" yazılmır.
- **Hərəkət:** yalnız `motion.base` (200 ms) şəffaflıq; `AccessibilityInfo.isReduceMotionEnabled()` olanda animasiya yoxdur. Qradiyent, neon, emoji yoxdur. Skelet statikdir (parıltı yoxdur).
- **Haptik:** `tapSelect()` (təbrik etmək, kopyalamaq), `tapResult(true|false)` (QR uyğun/uyğunsuz). Yeni haptik funksiya yoxdur.

## 1. İş paketləri (sıra ilə)

| Paket | Nə | Backend dilimi | Yeni/dəyişən fayllar | Yeni native modul |
| --- | --- | --- | --- | --- |
| **P0** | Təməl: ikonlar, `Avatar` genişlənməsi, `NameLine`, `UserRow`, `ToggleRow`, `StatGrid`, köməkçilər, `native.ts`, mətnlər | S0 (saxta məlumatla da olur) | `Icon.tsx`, `Avatar.tsx`, `ui.tsx`, `src/components/social.tsx` (yeni), `src/lib/dates.ts`, `src/lib/milestones.ts` (yeni), `src/lib/native.ts` (yeni), `az.ts` | yox |
| **P1** | Ayarlar karkası və `profile.tsx`-in bölünməsi; məxfilik və bildiriş ayarları; çıxış, silmə | S1 | `app/profile.tsx` → `app/profile/index.tsx`, `app/settings/index.tsx`, `account.tsx`, `privacy.tsx`, `notifications.tsx` (yeni), `tests/e2e/web.e2e.mjs` | `expo-notifications` (A quraşdırır) |
| **P2** | Profil redaktəsi (ad, istifadəçi adı, şəkil), parol təyini, parolla giriş | S1 | `app/settings/profile.tsx`, `app/settings/password.tsx` (yeni), `app/sign-in.tsx` | `expo-image-picker`, `expo-image-manipulator` (A) |
| **P3** | Öz profilim, statistika, seriya, nailiyyətlər; Əsas, Gündəlik, Nəticə ekranının yeni mənbəyi | S2 | `app/profile/index.tsx`, `app/(tabs)/index.tsx`, `app/diary.tsx`, `app/result/[session].tsx`, `src/lib/progress.ts` (silinir) | yox |
| **P4** | Başqasının profili, dost axtarışı, sorğular, dostlar, bloklama, bloklananlar | S3 | `app/profile/[no].tsx`, `app/friends/index.tsx`, `requests.tsx`, `find.tsx`, `app/settings/blocks.tsx`, `src/components/BlockSheet.tsx` (yeni) | yox |
| **P5** | QR: mənim QR kodum, skaner, deep link | S3 | `app/qr/index.tsx`, `app/qr/scan.tsx`, `app/u/[no].tsx`, `src/components/QrCode.tsx`, `ScannerFrame.tsx` (yeni), `app.json` | `expo-camera`, `expo-clipboard`, `qrcode` (npm, saf JS) |
| **P6** | Bülleten tabı, kart, təbrik, şərhlər, bildirişlər, tab nişanı, tur addımı | S4 (+S3 bildiriş) | `app/(tabs)/feed.tsx`, `app/(tabs)/_layout.tsx`, `TabBar.tsx`, `app/feed/[event].tsx`, `app/notifications.tsx`, `src/components/FeedCard.tsx` (yeni), `src/lib/tour.ts`, `index.tsx` | yox |
| **P7** | Şikayət (şərh, hadisə, profil), veb hesab silmə səhifəsi | S5 | `src/components/ReportSheet.tsx` (yeni), `app/account-delete.tsx` (yeni), `app/_layout.tsx` | yox |

Hər paket ayrıca birləşir: əvvəlki paketlərdən yalnız P0-a bağlıdır, P4 P1-ə (`app/profile/` qovluğu), P6 P4-ə (`BlockSheet`, `/profile/[no]`), P7 P4 və P6-ya. P5 yeni APK tələb etdiyi üçün telefonda P2 ilə birlikdə bir yığımda yoxlanır (kontrakt bölmə 10: "bir yeni APK").

## 2. P0 · Təməl

### 2.1 Yeni ikonlar (`src/components/Icon.tsx`, `ICONS`-a əlavə; 24 px tor, xətt)

| Ad | Forma (`Shape[]`) | Harada |
| --- | --- | --- |
| `feed` | `['r',4,3,16,18,2], ['p','M8 8h8M8 12h8M8 16h5']` | Bülleten tabı |
| `star` | `['p','M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z']` | "Təbrik et" |
| `qr` | `['r',3,3,7,7,1], ['r',14,3,7,7,1], ['r',3,14,7,7,1], ['p','M14 14h3v3h-3zM21 14v.01M14 21h.01M17 21h4v-4']` | QR kodum |
| `scan` | `['p','M4 8V5a1 1 0 011-1h3M16 4h3a1 1 0 011 1v3M20 16v3a1 1 0 01-1 1h-3M8 20H5a1 1 0 01-1-1v-3M4 12h16']` | skaner |
| `copy` | `['r',8,8,12,12,2], ['p','M16 8V5a1 1 0 00-1-1H5a1 1 0 00-1 1v10a1 1 0 001 1h3']` | ID kopyalama |
| `share` | `['p','M12 15V3M8 7l4-4 4 4M5 12v7a1 1 0 001 1h12a1 1 0 001-1v-7']` | paylaşma |
| `more` | `['c',5,12,1], ['c',12,12,1], ['c',19,12,1]` | "Digər əməllər" |
| `send` | `['p','M4 12l16-8-6 16-2.5-6.5L4 12zM11.5 13.5L20 4']` | şərh göndər |
| `pencil` | `['p','M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4']` | redaktə |
| `search` | `['c',11,11,7], ['p','M20 20l-3.5-3.5']` | dost tap |
| `userPlus` | `['c',9,8,4], ['p','M2.5 20a6.5 6.5 0 0113 0M19 8v6M16 11h6']` | sorğu göndər |

Mövcud və təkrar işlənənlər: `users` (dostlar), `bell` (bildirişlər), `sliders` (ayarlar), `lock` (məxfilik, qapalı profil), `ban` (blok), `flag` (şikayət), `chat` (şərh), `exit` (çıxış), `key` (hesab, paket), `user`, `check`, `x`, `minus`, `target` (`solved`), `flame` (`streak`), `trophy` (`exam`), `medal` (`topic_done`), `compass` (tur), `mail`, `phone`, `camera`.

### 2.2 Komponentlər

**`Avatar` (`src/components/Avatar.tsx`, Dalğa 2 faylı, genişlənir; köhnə çağırışlar dəyişmir):**

| Prop | Tip, defolt | Qayda |
| --- | --- | --- |
| `uri` (yeni) | `string \| null`, `null` | varsa RN `Image` (`borderRadius = size/2`, `accessibilityIgnoresInvertColors`); `onError` → baş hərf ehtiyatı (lokal vəziyyət) |
| `size` (yeni) | `32 \| 40 \| 44 \| 72 \| 96`, `44` | baş hərf şrifti `Math.round(size * 0.43)`; `PremiumMark` yalnız `size ≥ 44` |
| `onPress` (artıq istəyə bağlı) | `() => void` | yoxdursa `View` (toxunulmaz), `accessible={false}`: etiketi sətir daşıyır |
| `label` (yeni) | `string` | `onPress` olanda etiket; yoxdursa W2 məntiqi |

`ProfileAvatar` (W2): `uri={avatarUrl(profile.avatar_path)}` əlavə olunur (`auth.tsx` `Profile`-da `avatar_path` kontraktla gəlir). Siyahılarda `premium={false}` verilir: emblem adın yanında `PremiumTick` ilə görünür (iki dəfə yox).

**Yeni `src/components/social.tsx`** (`ui.tsx`-dən import edir, `ui.tsx` onu import etmir):

| Export | Props | Təsvir və a11y |
| --- | --- | --- |
| `PremiumTick` | `size?: 14 \| 16` | daxili (inline) 16×16 dairə, `backgroundColor: colors.gold`, içində `Icon check` 10 px, `colors.onGold`, `strokeWidth 3`; ekran oxuyucusundan gizli |
| `NameLine` | `card: UserCard; level?: 2 \| 3; me?: boolean` | sətir: ad (`numberOfLines={1}`, `flexShrink: 1`; `level 2` = `H` stili 22 px, `3` = 16 px semibold) + `premium` → `PremiumTick` + `role` → `<Badge tone="neutral" label={t.social.role[role]} />` + `me` → `<Badge label={t.social.you} />`. Etiket funksiyası `cardLabel(card)` (aşağıda) |
| `handleOf` | `(card) => string` | `card.username ? '@' + username : '#' + no` |
| `cardLabel` | `(card) => string` | `` `${name}${premium ? ', ' + t.social.a11yPremium : ''}${role ? ', ' + t.social.role[role] : ''}, ${handleOf(card)}` `` |
| `UserRow` | `card: UserCard; sub?: string; right?: ReactNode; actions?: ReactNode; onPress?: () => void; testID?: string` | `Group` içində sətir, `minHeight: 64`, `padding: space.md space.lg`: `Avatar size 40 uri={card.avatar_url} premium={false}` + sütun (`NameLine level 3`, altında `sub ?? handleOf(card)` `font.small`, `ivoryDim`, sonra `actions` sırası `gap: space.sm`, `marginTop: space.sm`) + `right` (yoxdursa və `onPress` varsa `chevron`). Toxunulan hissə yalnız yuxarı sətirdir (`Pressable`, `accessibilityRole="button"`, `accessibilityLabel={cardLabel(card)}`); `actions` düymələri ayrıca fokuslanır |
| `StatGrid` | `items: { value: string; label: string; testID?: string }[]` | 2 sütunlu tor (`flexWrap`, hər hüceyrə `width: '50%'`, `paddingVertical: space.md`), içində mövcud `Stat align="left"`; hüceyrə `accessible`, `accessibilityLabel={`${value} ${label}`}`. Bir `Card` içinə qoyulur, kart deyil |
| `MilestoneIcon` | `kind` | `rowIcon` dairəsi 40 px `goldWash` + ikon (`solved → target`, `streak → flame`, `exam → trophy`, `topic_done → medal`), `colors.gold` |
| `CopyId` | `no: number; testID?: string` | `Pressable` `minHeight 44`, `paddingHorizontal space.md`, `radius.pill`, `borderWidth 1 lineStrong`: mətn `#104829` (`tabular-nums`) + `Icon copy 16`. Toxunuş → `copyText('#' + no)`; uğur → 2 s ərzində ikon `check` (`colors.ok`) və mətn `t.common.copied`, `announceForAccessibility(t.profile.idCopied)`, `tapSelect()`; uğursuz → `t.profile.copyFailed` 3 s. `accessibilityRole="button"`, `accessibilityLabel={t.profile.copyIdA11y(no)}` |

**`ToggleRow` (`ui.tsx`-ə yeni; mövcud komponentlərə toxunmur):** `{ title: string; sub?: string; value: boolean; onChange(v: boolean): void; busy?: boolean; disabled?: boolean; testID?: string }`. `ListRow` ölçüləri (`s.row`), sağda öz çəkilmiş açar: iz 44×26 (`radius 13`; açıq `colors.gold`, bağlı `colors.lineStrong`), düyməcik 20 px (`colors.ivory`, açıqda sağda), `busy` → düyməcik yerində `ActivityIndicator small`. Bütün sətir bir `Pressable`: `accessibilityRole="switch"`, `aria-checked={value}`, `accessibilityState={{ checked: value, disabled, busy }}`, `accessibilityLabel={title}`, `accessibilityHint={sub}`. Native `Switch` işlənmir (vebdə sətir içində ikinci fokus olmasın). `sub` vəziyyətə görə dəyişən nəticə cümləsidir (bölmə 3.4).

### 2.3 Köməkçilər (saf, Vitest ilə)

| Fayl, ad | Qayda |
| --- | --- |
| `dates.ts` `relTime(iso, now = Date.now())` | `< 60 s` → `t.time.now`; `< 60 dəq` → `t.time.min(m)`; `< 24 saat` → `t.time.hour(h)`; dünən (yerli tarix) → `t.time.yesterday`; `< 7 gün` → `t.time.days(d)`; əks halda `fmtDate`. Gələcək tarix → `t.time.now` |
| `dates.ts` `fmtInt(n)` | min qrupu adi boşluqla: `1250 → '1 250'`, Intl-siz |
| `dates.ts` `fmtStudy(min)` | `< 60` → `t.fmt.min(m)`; tam saat → `t.fmt.hours(h)`; qalan → `t.fmt.hoursMin(h, m)` |
| `milestones.ts` `fmtPct(x)` | bir onluq yuvarlaq; tamdırsa `86`, deyilsə vergüllə `86,5` (sonra `%`) |
| `milestones.ts` `msSentence(kind, level, payload, me)` | bölmə 10 `ms.*` cümlələri; `payload` sahəsi yoxdursa ehtiyat cümlə (`ms.*Fallback`) |
| `milestones.ts` `msSub(kind, payload)` | `exam` → `t.ms.examSub(total)`; `topic_done` → `t.ms.topicSub(subject, total)`; qalan `null` |
| `milestones.ts` `msTitle(m: Milestone)` | profil siyahısı üçün başlıq (`ms.title*`) |
| `milestones.ts` `msShort(kind, level)` | bildiriş üçün qısa ad (`ms.short*`), `payload` lazım deyil |

`payload` `Record<string, unknown>`-dur: hər sahə `typeof` ilə yoxlanır (`subject_name`, `topic_name`: `string`; `percent`, `total`: `number`). Rəqəmə şəkilçi yapışdırılmır (W2 qaydası).

### 2.4 `src/lib/native.ts` (yeni, UI-nın öz qorunan yükləyiciləri; kontrakt bölmə 6-da yoxdur)

| Ad | Qayda |
| --- | --- |
| `copyText(text): Promise<boolean>` | veb: `navigator.clipboard?.writeText`; native: `require('expo-clipboard').setStringAsync`; istənilən xəta → `false` |
| `loadCamera(): typeof import('expo-camera') \| null` | `require('expo-camera')` `try` içində, nəticə keşlənir; veb də daxil (kontrakt: vebdə dəstəklənir) |
| `openAppSettings()` | RN `Linking.openSettings()`; vebdə çağırılmır |
| `shareText(message): Promise<void>` | RN `Share.share({ message })`; vebdə `navigator.share` yoxdursa `copyText` + `t.qr.linkCopied` |
| `notificationPermission(): Promise<'granted' \| 'denied' \| 'undetermined' \| 'unavailable'>` | `require('expo-notifications').getPermissionsAsync()`, yalnız oxuma; veb və modul yoxdursa `'unavailable'` (bölmə 13, #3) |

### 2.5 Qəbul yoxlamaları (P0)

- [ ] 11 yeni ikon `IconName`-dədir, hamısı `Icon` ilə çəkilir, emoji yoxdur.
- [ ] `Avatar` köhnə W2 çağırışları dəyişmədən render olunur; `uri` sınanda baş hərfə düşür.
- [ ] `relTime`, `fmtInt`, `fmtStudy`, `fmtPct`, `msSentence` (4 növ × `me` × ehtiyat), `msTitle`, `msShort` üçün `dates.test.ts`, `milestones.test.ts` keçir.
- [ ] `ToggleRow` vebdə bir fokus nöqtəsidir, ekran oxuyucusu "switch, açıq/bağlı" deyir; 360 px-də başlıq və alt mətn sarılır, açar sıxılmır.
- [ ] Yeni faylda sabit hex və `react-native` `Text` importu yoxdur.

## 3. P1 · Ayarlar karkası və `profile.tsx`-in bölünməsi

### 3.1 Mövcud elementlərin yeri (heç biri itmir, `testID`-lər eynidir)

| İndi `app/profile.tsx`-də | Yeni yer | Element |
| --- | --- | --- |
| ad, rol, `№`, əlaqə (Card) | `/profile` (P1-də müvəqqəti eyni Card; P3-də yeni başlıq) | — |
| `<LinkIdentity />` (`link-email`, `link-phone`, `link-value`, `link-send`, `link-code`, `link-verify`) | `/settings/account`, birinci | dəyişmir |
| canlı dərs yarat, `open-teacher`, `open-admin` | `/settings`, "Müəllim alətləri" bölməsi (yalnız `teacher`/`admin`) | `Button` → `ListRow`; canlı dərsə yeni `testID="open-live-new"` |
| `<MfaSetup />` (`mfa-card`, `mfa-enroll`, …) | `/settings/account`, `LinkIdentity`-dən sonra (yalnız staff) | dəyişmir |
| `export` | `/settings/account`, "Məlumatların" | dəyişmir |
| xəbər bülleteni, dərs yazısı razılığı (`testID`-siz düymələr) | `/settings/privacy`, `ToggleRow` | yeni `consent-marketing`, `consent-recording` |
| `board-toggle` | `/settings/privacy`, `ToggleRow` | `testID` eyni, element `switch` olur |
| `deviceNote` | `/settings/account`, çıxış bölməsinin altında | — |
| `sign-out`, `sign-out-all` | `/settings/account`, "Çıxış" `Group` | `Button` → `ListRow`, `testID` eyni |
| `delete-open`, Sheet (`delete-confirm`, `delete-go`) | `/settings/account`, ən altda | dəyişmir |
| `tour-replay` (W2) | `/settings`, "Kömək" bölməsi | `Button ghost` → `ListRow icon="compass"`, `testID` eyni |

Fayl: `app/profile.tsx` → `app/profile/index.tsx` (marşrut `/profile` eyni qalır; `/profile/[no]` P4-də yanında yaranır). P1-də `/profile`: `<Screen back title={t.profile.title} right={<IconButton testID="open-settings" icon="sliders" label={t.settings.title} onPress={() => router.push('/settings')} />}>` + mövcud identiklik Card + `<Group><ListRow testID="open-settings-row" icon="sliders" title={t.settings.title} sub={t.settings.rowSub} onPress=…/></Group>`.

### 3.2 `/settings` (`app/settings/index.tsx`)

`<Screen back title={t.settings.title}>`, Dock yoxdur. Yuxarıdan aşağı:

1. `<Section title={t.settings.account}>` + `<Group>`: `ListRow testID="settings-profile" icon="pencil" title={t.settings.profile} sub={t.settings.profileSub}` → `/settings/profile` (P2-yə qədər gizli); `settings-notify` `bell` `t.settings.notify` `sub={t.settings.notifySub}` → `/settings/notifications`; `settings-privacy` `lock` `t.settings.privacy` `sub={is_private ? t.settings.privacyClosed : t.settings.privacyOpen}` → `/settings/privacy`; `settings-account` `key` `t.settings.security` `sub={t.settings.securitySub}` → `/settings/account`.
2. Yalnız staff: `<Section title={t.settings.staff}>` + `<Group>`: `open-live-new` (`camera`, `t.live.create`, → `/live/new`), `open-teacher` (`notebook`, `t.teacher.open`), admin üçün `open-admin` (`key`, `t.admin.open`).
3. `<Section title={t.settings.help}>` + `<Group>`: `tour-replay` (`compass`, `t.tour.replay`, `sub={t.settings.tourSub}`) → `replayTour()` → `router.navigate('/')`.
4. `<P dim small>{t.settings.version(config.appVersion)}</P>`.

Vəziyyət: `useSettings()` yüklənəndə yalnız `settings-privacy`-nin `sub`-u `t.common.loading`; xətada sətir `sub` olmadan qalır (naviqasiya işləyir).

### 3.3 `/settings/account` (`app/settings/account.tsx`)

`<Screen back title={t.settings.security}>`:

1. `<LinkIdentity />`.
2. `<Section title={t.pw.section}>` + `<Group>`: `ListRow testID="password-open" icon="lock" title={has ? t.pw.change : t.pw.set} sub={has ? t.pw.hasSub : t.pw.noneSub}` → `/settings/password` (P2-yə qədər gizli). `has` = `useQuery(['account-security'], settingsApi.security).data?.has_password`; yüklənəndə `sub={t.common.loading}`, xətada sətir gizli.
3. Staff: `<MfaSetup hasEmail={!!session?.user.email} />` (öz `Card`-ıdır, başqa kartın içində deyil).
4. `<Section title={t.settings.pack}>` + `<Group>`: `ListRow testID="pack-info" icon="key" title={paket statusu} onPress={() => router.navigate('/pack')}`; status `useEnrollments()`-dən: aktiv → `t.settings.packActive(fmtDate(max access_until))`, yoxdursa `t.settings.packNone`. Qiymət və alış yoxdur.
5. `<Section title={t.settings.data}>`: `<Button variant="ghost" testID="export" …/>` (mövcud məntiq) + `<P dim small>{t.settings.exportNote}</P>`.
6. `<Section title={t.settings.signOutSection}>` + `<Group>`: `ListRow testID="sign-out" icon="exit" title={t.profile.signOut}` → `signOutEverywhere('local')`; `ListRow testID="sign-out-all" icon="exit" title={t.profile.signOutAll} sub={t.settings.signOutAllSub}` → `signOutEverywhere('global')`. Təsdiq soruşulmur (məlumat itmir). Gedən sətrin `right`-ı `ActivityIndicator`. Sonra `<P dim small>{t.profile.deviceNote}</P>`.
7. `<ErrorBox message={err} />` və ən altda `<Button variant="danger" testID="delete-open" label={t.profile.delete} />` + mövcud Sheet. Silmə uğurundan sonra `signOutEverywhere('local')` (o, `cancelReminders` və `queryClient.clear()` edir) → `router.replace('/sign-in')`.

Qızılı düymə yoxdur.

### 3.4 `/settings/privacy` (`app/settings/privacy.tsx`)

`<Screen back title={t.settings.privacy}>`. `useSettings()`; yüklənir → `<Loading />`, xəta → `<ErrorBox onRetry />`.

1. `<Group>`: `ToggleRow testID="privacy-private" title={t.privacy.private} sub={v ? t.privacy.privateOn : t.privacy.privateOff}` → `settingsApi.privacy({ isPrivate })`; `ToggleRow testID="privacy-feed" title={t.privacy.feed} sub={v ? t.privacy.feedOn : t.privacy.feedOff}` → `{ showInFeed }`.
2. `<Section title={t.privacy.other}>` + `<Group>`: `ToggleRow testID="board-toggle" title={t.profile.board} sub={v ? t.privacy.boardOn : t.privacy.boardOff}` (mövcud `api.setBoardVisibility` + `refreshProfile()`); `consent-marketing` (`t.profile.marketing`, `sub={t.privacy.marketingSub}`), `consent-recording` (`t.profile.recording`, `sub={t.privacy.recordingSub}`) (mövcud `api.consent`/`api.revoke`).
3. P4-dən sonra: `<Group><ListRow testID="blocks-open" icon="ban" title={t.privacy.blocks} sub={t.privacy.blocksSub(n)} /></Group>` → `/settings/blocks`.
4. `<ErrorBox message={err} />`.

Yazı optimist deyil (kontrakt bölmə 6): toxunuş → `busy` → cavabdakı `Settings` dəyəri göstərilir; xəta → açar köhnə vəziyyətdə, `ErrorBox`. Bir sətir yazılarkən digərləri işləyir.

### 3.5 `/settings/notifications` (`app/settings/notifications.tsx`)

`<Screen back title={t.settings.notify}>`:

1. `<Card testID="notify-info">` `<H level={3}>{t.notifyPrefs.infoTitle}</H>` + `<P dim small>{t.notifyPrefs.infoBody}</P>` (push sonradır, indi nə işləyir).
2. `<Section title={t.notifyPrefs.inApp}>` + `<Group>`: `ToggleRow testID="notify-likes"` (`t.notifyPrefs.likes`, `sub` `likesSub`), `notify-comments`, `notify-requests` → `settingsApi.notify({ likes | comments | friendRequests })`.
3. `<Section title={t.notifyPrefs.reminder}>`: vebdə və `notificationPermission() === 'unavailable'` olanda yalnız `<P dim small>{t.notifyPrefs.reminderWeb}</P>`. Native:
   - `ToggleRow testID="notify-streak" title={t.notifyPrefs.streak} sub={t.notifyPrefs.streakSub}` → `settingsApi.notify({ streakReminder })`; uğurdan sonra açıqdırsa `scheduleStreakReminders(s.notify, me.stats)`, bağlıdırsa `cancelReminders()`.
   - Açıqdırsa saat sətri (`View` `flexDirection: 'row'`, `alignItems: 'center'`, `gap: space.md`): `<IconButton testID="reminder-earlier" icon="minus" label={t.notifyPrefs.earlier} />`, `<Text testID="reminder-hour" accessibilityLiveRegion="polite" style={{ fontFamily: type.display, fontSize: font.h2 }}>{pad(h)}:00</Text>`, `<IconButton testID="reminder-later" icon="plus" label={t.notifyPrefs.later} />`, altında `<P dim small>{t.notifyPrefs.hourSub}</P>`. Dəyər `0..23` dövri; ekranda dərhal dəyişir, 600 ms sükutdan sonra bir `settingsApi.notify({ reminderHour })` + yenidən planlama.
   - Planlamadan sonra `notificationPermission() === 'denied'` → `<P small style={{ color: colors.warn }}>{t.notifyPrefs.denied}</P>` + `<Button small variant="ghost" testID="notify-open-settings" label={t.common.openSettings} onPress={openAppSettings} />`.
4. `<ErrorBox />`.

Yenidən planlama (kontrakt bölmə 10): Əsas ekranın fokusunda (P1 `index.tsx`-ə bir `useFocusEffect` sətri) və test nəticəsi açılanda, `Platform.OS !== 'web' && settings.notify.streak_reminder` olanda `scheduleStreakReminders(settings.notify, me.stats)`; S2 yoxdursa (`me.stats` yox) çağırılmır.

### 3.6 Çağırışlar və keş

| Ekran | Funksiya | İnvalidasiya |
| --- | --- | --- |
| privacy, notifications | `settingsApi.privacy`, `settingsApi.notify` | `['settings']`, `['profile','me']`, `refreshProfile()` (kontrakt cədvəli) |
| account | `settingsApi.security` (açar `['account-security']`, yeni lokal), `signOutEverywhere`, mövcud `api.exportData`, `api.deleteAccount` | çıxış/silmə: `queryClient.clear()` (funksiyanın içində) |
| privacy | mövcud `api.setBoardVisibility`, `api.consent`, `api.revoke` | mövcud `['consents']` refetch, `refreshProfile()` |

### 3.7 E2E-yə təsir (`tests/e2e/web.e2e.mjs`)

| Sətir | İndi | Olmalı |
| --- | --- | --- |
| 414–416 | `/profile` → `board-toggle`, mətn "Şərəf lövhəsində görün: Bəli" | `/settings/privacy` → `board-toggle`; `expect(await tid('board-toggle').getAttribute('aria-checked') === 'true')` |
| 442–444 | `go-profile` → `/profile` → `export` | `/settings/account` → `export` (W2 `go-profile`-i onsuz da silir) |
| 572–585 | `/profile` → `link-*`, `mfa-*` | `/settings/account` (sıra dəyişmir: `LinkIdentity` yuxarıda, `MfaSetup` altda) |
| 611–612, 751, 762, 775 | `/profile` → `open-admin`, `link-email`, `sign-out-all`, `delete-open` | `open-admin` → `/settings`; qalanları → `/settings/account` |
| yeni addım | — | `/profile` → `open-settings` → `settings-privacy` → `privacy-private` klik → `aria-checked="true"` |

### 3.8 Qəbul yoxlamaları (P1)

- [ ] Köhnə `profile.tsx`-in hər elementi bölmə 3.1-dəki yerdədir; `grep` köhnə `testID`-lərin hamısını tapır.
- [ ] `/settings` bir toxunuşla dörd alt ekrana gedir; staff olmayan hesabda "Müəllim alətləri" yoxdur.
- [ ] Hər `ToggleRow`-un altında vəziyyətə uyğun nəticə cümləsi var; xətada açar geri qayıdır və `ErrorBox` görünür.
- [ ] Vebdə seriya xatırlatması əvəzinə izah cümləsi görünür; push haqqında "sonra" cümləsi var.
- [ ] `sign-out` və `sign-out-all` `/sign-in`-ə aparır; yenidən girişdə keşdə köhnə istifadəçinin məlumatı yoxdur.
- [ ] 360×640 və 390×844-də üfüqi sürüşmə yoxdur; bütün sətirlər ≥ 60 px.

## 4. P2 · Profil redaktəsi, parol, parolla giriş

### 4.1 `/settings/profile` (`app/settings/profile.tsx`)

`<Screen back keyboard title={t.settings.profile}>` (forma: əsas düymə Dock-da yox, məzmunun sonundadır; `Screen keyboard` fokuslanan sahəni altındakı düymə ilə görünən zonaya sürüşdürür).

1. Şəkil bloku (mərkəzdə, `gap: space.md`): `<Avatar size={96} uri={s.avatar_url} name={s.display_name} premium={s.premium} />`; yüklənəndə üstündə `overlay` dairə + `ActivityIndicator`. Altında sıra: `<Button small variant="ghost" icon="pencil" testID="avatar-pick" label={t.avatarEdit.pick} />` və `avatar_url` varsa `<Button small variant="quiet" testID="avatar-remove" label={t.avatarEdit.remove} />`. Altında `<ErrorBox message={avatarErr} />`, uğurda `<P small accessibilityLiveRegion="polite" style={{ color: colors.ok }}>{t.avatarEdit.done}</P>` 3 s.
2. `<Field testID="name-input" label={t.onboarding.nameLabel} value maxLength={80} autoComplete="name" error={nameErr} />`.
3. `<Field testID="username-input" label={t.username.label} placeholder={t.username.ph} autoCapitalize="none" autoCorrect={false} maxLength={20} editable={!cooldown} error={userErr} hint={hint} />`. Yazılanda: kiçik hərfə çevrilir, öndəki `@` atılır, boşluq silinir. 300 ms sükutdan sonra format yoxlaması (S0 `packages/core/src/username.ts`; serverlə eyni regex): uyğun deyil → `userErr = errors.bad_username`. `hint`: `cooldown` → `t.username.cooldownHint(fmtDate(username_next_change_at))`; dəyər boş, köhnə dolu → `t.username.clearHint`; uyğun → `t.username.preview(v)`; boş → `t.username.emptyHint`. **Unikallıq yalnız "Yadda saxla"-da yoxlanır** (kontraktda yoxlama marşrutu yoxdur, bölmə 13 #2).
4. `<P dim small>{t.username.idNote(s.no)}</P>`.
5. `<ErrorBox message={formErr} />` (`rate_limited`, şəbəkə).
6. `<Button testID="profile-save" label={t.common.save} style={{ minHeight: 54 }} disabled={!dəyişib || !düzgün} loading={saving} />`.

Saxlama: `settingsApi.profile({ displayName?: dəyişibsə, username?: dəyişibsə; boşdursa null })`. Xəta xəritəsi: `bad_displayName`, `name_reserved`, `content_blocked` → `nameErr` (`content_blocked` istifadəçi adı göndərilibsə və ad dəyişməyibsə `userErr`); `bad_username`, `username_reserved`, `username_taken`, `username_cooldown` → `userErr`; qalan → `formErr`. Uğur → `announceForAccessibility(t.settings.saved)`, düymənin altında `t.settings.saved` (3 s), ekran qalır.

Şəkil axını: `avatar-pick` → `pickAvatar()` → `null` (ləğv) heç nə; `string` → `settingsApi.avatar(base64)` → uğur → yeni `uri`. `pickAvatar` `ApiFailure` olmayan xəta atsa (modul yoxdur, köhnə APK) → `t.avatarEdit.unavailable`. Server xətaları: `bad_image`, `too_large` (`t.avatarEdit.tooLarge`, mövcud `too_large` mətni ümumidir), `rate_limited`, `network`. `avatar-remove` → təsdiqsiz `settingsApi.removeAvatar()` (geri qaytarmaq asandır).

### 4.2 `/settings/password` (`app/settings/password.tsx`)

`<Screen back keyboard title={has ? t.pw.change : t.pw.set}>`. Üç faza:

| Faza | Məzmun |
| --- | --- |
| `intro` | `<P>{t.pw.lead}</P>` + `<P dim small>{t.pw.reauthNote(contact)}</P>` (`contact` = `security.email ?? security.phone`, maskalı) + `<ErrorBox />` + `<Button testID="pw-send" label={t.auth.sendCode} />` → `requestReauth()` → `code` |
| `code` | `<P dim>{t.pw.codeSent(contact)}</P>`; `<OtpInput testID="pw-code" label={t.auth.codeLabel} />`; `<Field testID="pw-new" label={t.pw.newLabel} secureTextEntry={!show} textContentType="newPassword" autoComplete="new-password" autoCapitalize="none" />`; qayda siyahısı (3 sətir, hər biri `Icon check` `colors.ok` və ya `minus` `ivoryFaint` + mətn; sətir `accessibilityLabel={`${qayda}, ${ok ? t.pw.ruleMet : t.pw.ruleNotMet}`}`): `t.pw.ruleLen`, `t.pw.ruleLetter`, `t.pw.ruleDigit`; `<Field testID="pw-repeat" label={t.pw.repeatLabel} secureTextEntry={!show} error={uyğunsuz ? t.pw.mismatch : null} />`; `<Check testID="pw-show" label={t.pw.show} />`; `<ErrorBox />`; `<Button testID="pw-save" label={t.pw.save} disabled={kod 6 deyil \|\| qayda pozulur \|\| uyğunsuz} />`; `<Button small variant="quiet" testID="pw-resend" label={left ? t.auth.resendIn(left) : t.auth.resend} />` (60 s, `sign-in.tsx` sayğacı kimi) |
| `done` | `Icon check` 32 px `colors.ok` + `<H level={2}>{t.pw.doneTitle}</H>` + `<P dim>{t.pw.doneSub}</P>` + `<Button testID="pw-done" label={t.common.done} />` → `router.back()`; `['account-security']` invalidasiya |

`pw-save` → `setPassword(password, code)`. Xətalar: `weak_password`, `same_password`, `reauthentication_not_valid` (kod sahəsinin altında), `rate_limited`, şəbəkə. Hərf qaydası: `/[A-Za-zƏəIıİiÖöÜüĞğŞşÇç]/`, rəqəm `/\d/`, uzunluq ≥ 8 (kontrakt bölmə 5.3; server son sözdür).

### 4.3 Parolla giriş (`app/sign-in.tsx`, H4)

Kod göndərmə formasında `send-code` düyməsinin altına: `<Button small variant="quiet" testID="use-password" label={t.pw.useInstead} />` → `mode = 'password'`. Parol rejimində: mövcud `Segmented` və telefon/e-poçt sahəsi qalır, altına `<Field testID="password" label={t.pw.label} secureTextEntry autoComplete="current-password" textContentType="password" />`, `<ErrorBox />`, `<Button testID="password-sign-in" label={t.pw.signIn} />`, `<Button small variant="quiet" testID="use-code" label={t.pw.useCode} />`, `<P dim small>{t.pw.forgot}</P>`. Uğur → `passwordSignIn(id, password)` → mövcud `api.claimDevice()` (OTP axını kimi) → yönləndirməni `Gate` edir. Xəta: `invalid_credentials`, `429` → `t.auth.tooMany`. Qeydiyyat yalnız kodladır: yeni nömrə parolla giriş edə bilmir (mətn `forgot` bunu deyir).

### 4.4 Qəbul yoxlamaları (P2)

- [ ] Ad, istifadəçi adı saxlanır; `username_taken` və `username_cooldown` sahənin altında görünür; soyuma müddətində sahə bağlıdır və tarix yazılıb.
- [ ] İstifadəçi adı sahəsi böyük hərfi və `@`-ı özü düzəldir; səhv format serverə getmədən göstərilir.
- [ ] Şəkil seçmə ləğv ediləndə heç nə olmur; yükləmədə dairə üstündə gözləmə göstəricisi; xəta mətnləri kontrakt bölmə 7 ilə eynidir.
- [ ] Parol axını kod olmadan saxlamağa imkan vermir; üç qayda canlı yoxlanır və ekran oxuyucusu hər qaydanın vəziyyətini deyir.
- [ ] Giriş ekranında kodla giriş defolt qalır; "Parolla daxil ol" yalnız ikinci variantdır.

## 5. P3 · Öz profilim və statistika

### 5.1 `/profile` (`app/profile/index.tsx`, yekun)

`<Screen back title={t.profile.title} right={<IconButton testID="open-settings" icon="sliders" label={t.settings.title} />}>`. Məlumat: `useMyProfile()` (`ProfileView`, `relation = 'self'`), `useSocialSummary()` (`incoming`), `useSettings()` (`is_private`). Yüklənir → `<Loading />`; xəta → `<ErrorBox onRetry />`.

1. Başlıq (`View`, kart deyil, `flexDirection: 'row'`, `gap: space.lg`, `alignItems: 'center'`): `<Avatar size={72} uri={card.avatar_url} name={card.name} premium={card.premium} />` + sütun: `<NameLine card={card} level={2} />`, `card.username ? <P dim>@{username}</P> : <Button small variant="quiet" testID="set-username" label={t.username.add} />` (→ `/settings/profile`), `<CopyId no={card.no} testID="copy-id" />`, `is_private` → `<Badge icon="lock" label={t.profile.privateBadge} />`.
2. Sıra (`flexDirection: 'row'`, `gap: space.sm`, hər biri `flex: 1`): `<Button variant="ghost" icon="pencil" testID="edit-profile" label={t.profile.edit} />` → `/settings/profile`; `<Button variant="ghost" icon="qr" testID="my-qr" label={t.qr.mine} />` → `/qr` (P5-ə qədər gizli).
3. `<Card testID="streak-card" tone={cur > 0 ? 'gold' : 'plain'}>`: sıra `MilestoneIcon kind="streak"` + `<H level={3}>{cur > 0 ? t.diary.streak(cur) : t.profile.noStreak}</H>` + `<P dim small>{t.profile.longest(longest)}</P>`. `accessibilityLabel` bütün kart üçün birləşik.
4. `<Card testID="stats">` + `<StatGrid items={[answered_total → t.profile.statSolved, correct_total → t.profile.statCorrect, study_minutes → fmtStudy → t.profile.statStudy, konspekt_opened → t.profile.statKonspekt]} />` + `<P dim small>{t.profile.testsFinished(tests_finished)}</P>`. Rəqəmlər `fmtInt`.
5. `<Group>`: `ListRow testID="friends-open" icon="users" title={t.friends.title} sub={t.friends.count(friends_count)} right={incoming > 0 ? <Badge tone="gold" label={t.friends.incomingBadge(incoming)} /> : undefined}` → `/friends`; `ListRow testID="find-friends" icon="search" title={t.friends.find} sub={t.friends.findSub}` → `/friends/find` (P4-ə qədər gizli).
6. `<Section title={t.profile.milestones} testID="milestones">`: boşdursa `<Empty icon="trophy" title={t.profile.noMilestones} sub={t.profile.noMilestonesSub} action={t.profile.goSolve} onAction={() => router.navigate('/')} testID="milestones-empty" />`; əks halda `<Group>` ən yenidən ilk 6 `ListRow` (`icon` = 2.2-dəki `MilestoneIcon` xəritəsinin ikonu, `title={msTitle(m)}`, `sub={fmtDate(m.at)}`, toxunulmaz), sonra 6-dan çoxdursa `<Button variant="quiet" testID="milestones-all" label={t.common.showAll(n)} />` (yerində açılır).

Qızılı düymə yoxdur (ekranda növbəti addım yoxdur).

### 5.2 Digər ekranlar (S2 mənbəyi)

| Fayl | Dəyişiklik |
| --- | --- |
| `app/(tabs)/index.tsx` | `progressFrom(diary)` silinir; `streak` Badge: `me.stats.streak_current` (`useMyProfile()`), mətn `t.diary.streak(n)` / `t.home.streakNone`. Yüklənmə gözlənilmir (Badge `me` gələndə görünür) |
| `app/diary.tsx` | `progress` Card: seriya `stats.streak_current`, `t.diary.correctTotal(stats.correct_total)`; "Medallar" → `t.diary.medals` (yeni mətn "Nailiyyətlər"), `Badge tone="gold" icon="medal" label={msTitle(m)}` hər `milestones` üçün; boş → `t.diary.noMedals` |
| `app/result/[session].tsx` | `SessionResult.milestones?.length` → nəticə kartının altında `<Card tone="gold" testID="new-milestones">` + `<H level={3}>{t.ms.newTitle}</H>` + hər biri `MilestoneIcon` + `msTitle` sətri + `<P dim small>{settings.show_in_feed ? t.ms.newFeed : t.ms.newProfile}</P>`; açılanda `tapResult(true)` bir dəfə |
| `src/lib/progress.ts`, `progress.test.ts` | silinir (kontrakt bölmə 4); `packages/core/src/badges.ts` UI-da işlənmir |

İnvalidasiya: `session/finish` uğurundan sonra `['profile','me']` (kontrakt).

### 5.3 Qəbul yoxlamaları (P3)

- [ ] Profildə görünən hər rəqəm `profile/get` cavabındadır; `progress.ts` importu `apps/` altında 0.
- [ ] `#ID` bir toxunuşla kopyalanır; 2 s "Kopyalandı" görünür və ekran oxuyucusu bunu deyir.
- [ ] Nailiyyət yoxdursa `Empty` real həddi deyir (50 sual, 7 gün); 6-dan çox olanda "Hamısını göstər".
- [ ] Testdə həd keçiləndə nəticə ekranında `new-milestones` kartı görünür.
- [ ] 360 px-də ad uzun olanda bir sətirdə kəsilir, `PremiumTick` və rol nişanı itmir.

## 6. P4 · Başqasının profili, dostluq, bloklama

### 6.1 `/profile/[no]` (`app/profile/[no].tsx`)

Parametr `no`: `^[1-9][0-9]{0,9}$` deyilsə → `Empty` "tapılmadı". `useProfile(Number(no))`. `relation === 'self'` → `router.replace('/profile')`. Ekran: `<Screen back title="" right={relation !== 'self' ? <IconButton testID="profile-more" icon="more" label={t.common.more} /> : null} dock={dock}>`.

Məzmun: başlıq (5.1-in 1-ci bəndi, `CopyId` daxil; `set-username` yox) + əlaqə nişanı: `friend` → `<Badge tone="gold" icon="users" label={t.friends.since(fmtDate(friends_since))} />`, `outgoing` → `<Badge label={t.friends.sent} />`, `incoming` → `<Badge tone="gold" label={t.friends.incoming} />`. Sonra:
- `full === true`: `streak-card`, `stats` (`StatGrid`-də `correct_total` əvəzinə `tests_finished` → `t.profile.statTests`), `<P dim>{t.friends.count(friends_count)}</P>` (toxunulmaz: başqasının dost siyahısı yoxdur), nailiyyətlər (5.1-in 6-cı bəndi, `Empty` əvəzinə `<P dim>{t.profile.otherNoMilestones}</P>`).
- `full === false` və `relation !== 'blocked_by_me'`: `<Empty icon="lock" title={t.profile.privateTitle} sub={t.profile.privateSub} testID="profile-private" />` (adı qısa formada `card.name`-dən gəlir, şəkil və `#no` görünür).
- `blocked_by_me`: `<Empty icon="ban" title={t.profile.blockedTitle} sub={t.profile.blockedSub} testID="profile-blocked" />`.

Dock (`Dock`, içində əvvəl `<ErrorBox message={actErr} />`):

| `relation` | Dock | Çağırış |
| --- | --- | --- |
| `none` | `<Button testID="friend-request" icon="userPlus" label={t.friends.request} style={{ minHeight: 54 }} />` | `social.request(no)`; cavab `friend` → `announce(t.friends.nowFriends)`, `outgoing` → `announce(t.friends.sentA11y)` |
| `outgoing` | `<Button variant="quiet" testID="friend-cancel" label={t.friends.cancel} />` | `social.cancel(no)` |
| `incoming` | sıra: `<Button variant="quiet" testID="friend-decline" label={t.friends.decline} style={{ flex: 1 }} />` + `<Button testID="friend-accept" icon="check" label={t.friends.accept} style={{ flex: 2, minHeight: 54 }} />` | `social.respond(no, false \| true)` |
| `friend` | Dock yoxdur; "Dostluqdan çıxar" `profile-more` vərəqindədir | — |
| `blocked_by_me` | `<Button variant="ghost" testID="unblock" label={t.abuse.unblock} />` | `social.block(no, false)` |

`profile-more` vərəqi (`Sheet title={card.name}`, `testID="profile-more-sheet"`), `Group` sətirləri: `friend` → `ListRow testID="friend-remove" icon="x" title={t.friends.remove}` → təsdiq; P7-dən sonra `ListRow testID="profile-report" icon="flag" title={t.abuse.report}`; `blocked_by_me` deyilsə `ListRow testID="profile-block" icon="ban" title={t.abuse.block}` → `BlockSheet`. Sonda `<Button variant="quiet" label={t.common.cancel} />`.

Dostluqdan çıxarma təsdiqi (`Sheet testID="friend-remove-sheet" title={t.friends.removeTitle(name)}`): `<P dim>{t.friends.removeBody}</P>` → `<Button variant="danger" testID="friend-remove-go" label={t.friends.remove} />` → `<Button variant="quiet" label={t.common.cancel} />`.

Xətalar Dock-da: `request_cooldown`, `pending_limit`, `friend_limit`, `unblock_first`, `self_target`, `rate_limited`, `not_found`. Profil `404` → `<Empty icon="user" title={t.profile.notFound} sub={t.profile.notFoundSub} action={t.common.back} onAction={router.back} testID="profile-not-found" />`; `429` → `<ErrorBox onRetry />`.

### 6.2 `BlockSheet` (`src/components/BlockSheet.tsx`)

Props `{ visible; card: UserCard; onClose(); onDone() }`. `<Sheet testID="block-sheet" title={t.abuse.blockTitle(card.name)}>`: `<P dim>{t.abuse.blockBody}</P>` → `<ErrorBox />` → `<Button variant="danger" testID="block-go" label={t.abuse.block} />` → `<Button variant="quiet" testID="block-cancel" label={t.common.cancel} />`. Uğur → `social.block(no, true)` → `onDone()` → `announce(t.abuse.blockedA11y)`; çağıran ekran: profil → `blocked_by_me` vəziyyəti; bülleten/şərh → sətir yox olur (invalidasiya). Fokus sırası: başlıq → mətn → "Blokla" → "Ləğv et" → bağla (Sheet başlığındakı `x`).

### 6.3 `/friends/find` (`app/friends/find.tsx`)

`<Screen back keyboard title={t.friends.find}>`:

1. `<P dim>{t.friends.findLead}</P>`.
2. `<Field testID="friend-q" label={t.friends.qLabel} placeholder={t.friends.qPh} autoCapitalize="none" autoCorrect={false} maxLength={32} returnKeyType="search" onSubmitEditing={search} error={qErr} />`.
3. `<Button testID="friend-search" icon="search" label={t.friends.search} disabled={!düzgün} loading={q.isFetching} style={{ minHeight: 54 }} />`.
4. Nəticə sahəsi (`View accessibilityLiveRegion="polite"`): kart → `<Group><UserRow testID="search-result" card right={relBadge} onPress={→ /profile/[no] və ya self → /profile} /></Group>`; `null` → `<Empty icon="search" title={t.friends.notFound} sub={t.friends.notFoundSub} testID="search-empty" />`; xəta → `<ErrorBox />` (`rate_limited`, `bad_q`, şəbəkə).
5. P5-dən sonra `<Group>`: `ListRow testID="open-scan" icon="scan" title={t.qr.scan}` → `/qr/scan`; `ListRow testID="open-my-qr" icon="qr" title={t.qr.mine}` → `/qr`.

Axtarış qaydası: **yazdıqca axtarış yoxdur** (limit dəqiqədə 10, nəticə yalnız tam uyğunluqdur). Normallaşdırma: `trim`, öndəki `#`/`@` atılır, kiçik hərf. Klient yoxlaması serverlə eynidir (`^[1-9]\d{0,9}$` və ya S0 istifadəçi adı regex-i); uyğun deyilsə `qErr = errors.bad_q`, çağırış yoxdur. Göndərmə `useQuery(['search', norm], () => social.search(norm), { enabled: false, staleTime: 30_000 })` + `refetch()`: eyni sorğu 30 s ərzində şəbəkəyə getmir; yüklənərkən təkrar basış nəzərə alınmır. `relBadge`: `friend` → `t.friends.badgeFriend`, `outgoing` → `t.friends.sent`, `incoming` → `t.friends.incoming`, `self` → `t.friends.badgeSelf`, `blocked_by_me` → `t.friends.badgeBlocked`.

### 6.4 `/friends` və `/friends/requests`

**`/friends`** (`app/friends/index.tsx`): `<Screen back title={t.friends.title} scroll={false} padded={false} right={<IconButton testID="friends-add" icon="userPlus" label={t.friends.find} />}>` + `FlatList` (`useFriends('friends')`, `onEndReached` → `fetchNextPage`). `ListHeaderComponent`: `<Group><ListRow testID="requests-open" icon="bell" title={t.friends.requests} sub={t.friends.requestsSub(incoming)} right={incoming ? <Badge tone="gold" label={String(incoming)} /> : undefined} /></Group>` + `<P dim>{t.friends.count(total)}</P>`. Sətir: `<UserRow testID={`friend-${no}`} card sub={t.friends.sinceShort(fmtDate(since))} onPress={→ /profile/[no]} />` (hər biri öz `Group`-unda deyil: bütün siyahı bir səth kimi görünsün deyə `FlatList` `ItemSeparatorComponent` = `groupLine` və konteynerə `group` stili). Boş → `<Empty icon="users" title={t.friends.empty} sub={t.friends.emptySub} action={t.friends.find} onAction=… testID="friends-empty" />`. Alt: `isFetchingNextPage` → `ActivityIndicator`; növbəti səhifə xətası → `<ErrorBox onRetry={fetchNextPage} />`; `bad_cursor` → `refetch()`.

**`/friends/requests`** (`app/friends/requests.tsx`): eyni karkas, başlıq `t.friends.requests`. `<Segmented options={[{ value: 'incoming', label: t.friends.tabIncoming(totalIn), testID: 'req-incoming' }, { value: 'outgoing', label: t.friends.tabOutgoing(totalOut), testID: 'req-outgoing' }]} />`. Gələn sətir: `UserRow` + `actions`: `<Button small variant="ghost" icon="check" testID={`req-accept-${no}`} label={t.friends.accept} />`, `<Button small variant="quiet" testID={`req-decline-${no}`} label={t.friends.decline} />` (siyahıda qızılı düymə yoxdur: çox qızılı = heç biri əsas deyil). Göndərilən: `<Button small variant="quiet" testID={`req-cancel-${no}`} label={t.friends.cancel} />`. Basılan düymə `loading`, sətrin digər düyməsi `disabled`; uğurdan sonra invalidasiya ilə sətir düşür, `announce(t.friends.acceptedA11y(name) | t.friends.declinedA11y | t.friends.cancelledA11y)`. Boş: gələn → `<Empty icon="bell" title={t.friends.noIncoming} sub={t.friends.noIncomingSub} action={t.friends.find} />`; göndərilən → `<Empty icon="userPlus" title={t.friends.noOutgoing} sub={t.friends.noOutgoingSub} action={t.friends.find} />`.

**`/settings/blocks`** (`app/settings/blocks.tsx`): `useBlocks()`; `Group` + `UserRow` (`onPress` yox) + `actions`: `<Button small variant="quiet" testID={`unblock-${no}`} label={t.abuse.unblock} />` (təsdiqsiz). Boş → `<Empty icon="ban" title={t.abuse.noBlocks} sub={t.abuse.noBlocksSub} />` (əməl yoxdur: istisna, çünki boş blok siyahısı normal vəziyyətdir).

### 6.5 Keş və qəbul

İnvalidasiya kontrakt bölmə 6-dakı kimi: `request/cancel/respond/remove` → `['profile', no]`, `['friends']`, `['social-summary']`, qəbul/silmədə `['feed']`; `block` → `['profile', no]`, `['friends']`, `['blocks']`, `['feed']`, `['notifications']`. Optimist yeniləmə yoxdur.

- [ ] Hər `relation` üçün Dock cədvəldəki kimidir; `friend` vəziyyətində qızılı düymə yoxdur, "Dostluqdan çıxar" təsdiqlə işləyir.
- [ ] Qapalı profil dost olmayana qısa ad, şəkil, `#no` və `profile-private` göstərir; statistika və nailiyyət render olunmur.
- [ ] Axtarış yazdıqca sorğu göndərmir; səhv format serverə getmir; `null` nəticə `search-empty` göstərir; 11-ci sorğuda `rate_limited` mətni.
- [ ] Bloklamadan sonra profil `blocked_by_me`-yə keçir; `/settings/blocks`-da görünür; blokdan çıxanda dostluq bərpa olunmur (Dock `friend-request`).
- [ ] Sorğular ekranında hər əməl yalnız öz sətrini yükləyir; siyahılar sonsuz sürüşür.

## 7. P5 · QR

### 7.1 Asılılıqlar və `app.json`

`npx expo install expo-camera expo-clipboard` və `npm i qrcode` (+ `@types/qrcode` dev). `app.json` `plugins`-ə `["expo-camera", { "cameraPermission": "<aşağıdakı mətn>", "recordAudioAndroid": false }]`; `ios.infoPlist.NSCameraUsageDescription` də eyni mətnlə əvəz olunur (canlı dərsi də əhatə edir; `app.json` `az.ts`-i oxuya bilmədiyi üçün mətn orada hərfi yazılır): **"Kamera canlı dərsdə görüntü üçün və dostunun QR kodunu oxumaq üçün işlənir."** `android.permissions`-da `CAMERA` artıq var. P2-nin `expo-image-picker` plaginində `photosPermission`: **"Profil şəkli seçmək üçün qalereyaya giriş lazımdır."**, `cameraPermission: false` qoyulmur (kontrakt bölmə 10).

### 7.2 `QrCode` və `ScannerFrame`

- `src/components/QrCode.tsx`: `QrCode({ value, size, testID })`. `QRCode.create(value, { errorCorrectionLevel: 'M' }).modules` → bir `react-native-svg` `Path` (hər qara modul `M x y h1 v1 h-1z`), `viewBox` = `0 0 (n+8) (n+8)` (4 modul sakit zona). Rəng: fon `roomColors.surfaceTop`, modul `roomColors.ivory` (tokenlərdən; gecə fonunda da oxunaqlı tünd-açıq cüt). `accessibilityRole="image"`, `accessibilityLabel={t.qr.imageA11y(no)}`. `ref` paylaşma üçün ötürülür (`toDataURL`).
- `src/components/ScannerFrame.tsx`: kamera üstündə mütləq qat, `pointerEvents="none"`, ekran oxuyucusundan gizli; 4 künc, hər biri 28 px xətt, `strokeWidth 4`, `colors.gold`, kənardan 24 px.

### 7.3 `/qr` (`app/qr/index.tsx`) · Mənim QR kodum

`<Screen back title={t.qr.mine} dock={<Dock><Button testID="qr-share" icon="share" label={t.qr.share} style={{ minHeight: 54 }} /></Dock>}>`:

1. `<Card style={{ alignItems: 'center' }}>`: `<QrCode value={`karyeram://u/${no}`} size={Math.min(width - 96, 280)} testID="my-qr-code" />`, `<NameLine card level={3} />`, `<P dim>{handleOf(card)}</P>`.
2. `<P dim small style={{ textAlign: 'center' }}>{t.qr.mineLead}</P>`.
3. `<Group>`: `ListRow testID="qr-copy-id" icon="copy" title={t.qr.copyId} sub={`#${no}`}` → `copyText` (2.2-dəki təsdiq); native-də `ListRow testID="qr-share-image" icon="share" title={t.qr.shareImage}` → `toDataURL` → `expo-file-system` (`download.native.ts` nümunəsi: `new File(Paths.cache, 'karyeram-qr-<no>.png')`) → `expo-sharing`; `ListRow testID="qr-scan" icon="scan" title={t.qr.scan}` → `/qr/scan`.
4. `qr-share` → `shareText(t.qr.shareMessage(no, username))`.

Qalereyaya birbaşa yazma yoxdur (bu dalğada `expo-media-library` yoxdur): şəkli paylaşma pəncərəsindən saxlamaq olur (`t.qr.saveHint`, `shareImage` sətrinin `sub`-u).

### 7.4 `/qr/scan` (`app/qr/scan.tsx`) · Skaner

`<Screen back keyboard title={t.qr.scan}>`. Vəziyyət maşını:

| Vəziyyət | Şərt | Görünüş |
| --- | --- | --- |
| `nomodule` | `loadCamera() === null` | `<Empty icon="camera" title={t.qr.noCamera} sub={t.qr.noModuleSub} testID="scan-nomodule" />` + əl ilə sahə |
| `prime` | icazə `undetermined` və ya `canAskAgain` | `MilestoneIcon` ölçüsündə `scan` ikonu, `<H level={2}>{t.qr.primeTitle}</H>`, `<P dim>{t.qr.primeBody}</P>`, `<Button testID="scan-allow" label={t.qr.allow} style={{ minHeight: 54 }} />` → `requestPermission()`; altında əl ilə sahə |
| `denied` | `granted === false && !canAskAgain` | `<Empty icon="lock" title={t.qr.deniedTitle} sub={t.qr.deniedSub} action={t.common.openSettings} onAction={openAppSettings} testID="scan-denied" />` (vebdə `action` yoxdur, `sub` = `t.qr.deniedWeb`) + əl ilə sahə |
| `scanning` | `granted` | `View` `aspectRatio: 1`, `width: '100%'`, `maxWidth: 360`, `alignSelf: 'center'`, `borderRadius: radius.lg`, `overflow: 'hidden'`: `<CameraView facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={busy ? undefined : onScan} style={StyleSheet.absoluteFill} />` + `ScannerFrame`; altında `<P testID="scan-status" accessibilityLiveRegion="polite">` (`t.qr.aim` və ya xəta) + əl ilə sahə |
| `error` | kamera açılmadı (`onMountError`, vebdə `getUserMedia` yoxdur) | `<Empty icon="camera" title={t.qr.noCamera} sub={t.qr.cameraFailedSub} />` + əl ilə sahə |

`onScan({ data })`: uzunluq > 64 → səssiz atılır; eyni `data` 2 s ərzində ikinci dəfə emal olunmur. `parseProfileQr(data)` (S0 `packages/core/src/qr.ts`): `null` → `scan-status` = `errors.bad_qr` (`colors.bad` + `Icon alert`, yalnız rəng deyil), `tapResult(false)`, heç bir ünvan açılmır, 2 s sonra `t.qr.aim`-ə qayıdır. Uyğun → `busy = true`, `tapResult(true)`, `router.replace(no === own ? '/profile' : `/profile/${no}`)`. `404`/`429` profil ekranında göstərilir (6.1). Ekran fokusdan çıxanda `CameraView` unmount olunur (`useIsFocused`).

Əl ilə sahə (bütün vəziyyətlərdə ən altda): `<Section title={t.qr.manual}>` + 6.3-dəki `Field` (`testID="scan-manual-q"`) və `Button` (`testID="scan-manual-go"`, `variant="ghost"`; ekranın qızılı düyməsi `scan-allow`-dur) + nəticə `UserRow`. Eyni normallaşdırma və `social.search`.

Native modul cədvəli: kamera icazəsi və skan → `expo-camera` (`useCameraPermissions`, `CameraView`); kopyalama → `expo-clipboard`; QR çəkmək → `qrcode` + `react-native-svg` (native modul deyil); şəkil paylaşma → `expo-file-system` + `expo-sharing` (quraşdırılıb); mətn paylaşma → RN `Share`; ayarlar → RN `Linking`. Hamısı `native.ts` vasitəsilə, çağırış anında.

### 7.5 Deep link `app/u/[no].tsx`

`no` `^[1-9][0-9]{0,9}$` → `router.replace(`/profile/${no}`)`; uyğunsuz → `router.replace('/')`. Render: `<Loading />`. Girişsiz açılış: `Gate` `/sign-in`-ə aparır, hədəf yadda qalmır (bölmə 13 #7).

### 7.6 Qəbul yoxlamaları (P5)

- [ ] `/qr`-də QR `karyeram://u/<no>` kodlayır (vebdə başqa telefonla oxunur), sakit zona var, mərkəzdə loqo yoxdur.
- [ ] Vebdə kamera yoxdursa skaner əl ilə sahəni göstərir və o, profil açır.
- [ ] `nomodule`, `prime`, `denied`, `scanning`, `error` vəziyyətləri kodda ayrıdır; heç birində çıxılmaz ekran yoxdur.
- [ ] Uyğunsuz QR heç bir ünvan açmır, 2 s sonra skan davam edir; `CameraView` yalnız fokusda mount olunur.
- [ ] `app.json`-da iOS kamera mətni QR-ı da əhatə edir; `CAMERA` icazəsi qalır.

## 8. P6 · Bülleten

### 8.1 Tab (H3)

- `app/(tabs)/_layout.tsx`: `<Tabs.Screen name="feed" />` `review` ilə `pack` arasında. Sıra: **Əsas / Fənlər / Təkrar / Bülleten / Paket**.
- `TabBar.tsx` `TABS`: `feed: { icon: 'feed', label: t.tabs.feed }`. Faylın başlıq şərhi "beş tab" olur. 360 px-də hər hədəf ≈ 68 px (≥ 48), `pill` 60 px sığır.
- Nişan: `useSocialSummary()` → `feed` üçün `count = unread` (mövcud `s.count` qızılı dairə, `99+`). `accessibilityLabel = count ? t.tabs.feedA11y(count) : t.tabs.feed`. `incoming` ayrıca göstərilmir: dostluq sorğusu `friend_request` bildirişi kimi `unread`-ə daxildir.
- Tur (W2 2.6): `TourTarget = 'subjects' | 'feed' | 'avatar'`; `TabBar` `feed` elementinə `ref={useTourTarget('feed')}`; Əsasdakı StepDock-lardan `tourId="next"` silinir (prop istəyə bağlı qalır). `HOME_TOUR` addım 2: `{ target: 'feed', title: t.tour.feedTitle, body: t.tour.feedBody, shape: 'rect' }`; addım 3-ün mətni `t.tour.avatarBody` W3 variantına keçir. Turu bitirmiş istifadəçi onu yenidən görmür.

### 8.2 `app/(tabs)/feed.tsx`

`<Screen tab avatar title={t.feed.title} scroll={false} padded={false} right={<BellButton />}>` + `FlatList`. Dock yoxdur.

`BellButton` (faylın içində): `View` (nisbi) + `<IconButton testID="open-notifications" icon="bell" label={unread ? t.notif.openA11y(unread) : t.notif.title} onPress={() => router.push('/notifications')} />` + `unread > 0` → sağ yuxarıda `TabBar`-ın `count` stilində nişan (ekran oxuyucusundan gizli).

Məlumat: `useFeed()`, `useMyProfile()` (`friends_count`), `useSettings()` (`show_in_feed`). Ekran fokusa gələndə məlumat 30 s-dən köhnədirsə `refetch()`, həmişə `useSocialSummary().refetch()`.

`ListHeaderComponent` (şərtli, `gap: space.md`):
- `settings.show_in_feed === false` → `<Group><ListRow testID="feed-hidden-note" icon="lock" title={t.feed.hiddenTitle} sub={t.feed.hiddenSub} onPress={() => router.push('/settings/privacy')} /></Group>`.
- `friends_count === 0` və siyahıda element var → `<Group><ListRow testID="feed-find-friends" icon="userPlus" title={t.feed.findTitle} sub={t.feed.findSub} onPress={→ /friends/find} /></Group>`.
- Yenilənmə xətası, amma keşdə məlumat var → `<ErrorBox message onRetry={refetch} />`.

Vəziyyətlər:

| Vəziyyət | Görünüş |
| --- | --- |
| ilk yükləmə | `FeedSkeleton`: 3 statik `Card` (dairə 40 + iki zolaq `surfaceHi`, hündürlük 12 və 16, radius 6), konteyner `accessibilityLabel={t.common.loading}`, `accessibilityLiveRegion="polite"` |
| ilk yükləmə xətası (şəbəkə, server) | `<Empty icon="alert" title={t.feed.errorTitle} sub={xəta mətni} action={t.common.retry} onAction={refetch} testID="feed-error" />` |
| boş, `friends_count === 0` | `<Empty icon="users" title={t.feed.noFriendsTitle} sub={t.feed.noFriendsSub} action={t.friends.find} onAction={→ /friends/find} testID="feed-empty-friends" />` + altında `<Button variant="quiet" icon="qr" testID="feed-empty-qr" label={t.qr.mine} />` |
| boş, dost var | `<Empty icon="trophy" title={t.feed.noEventsTitle} sub={t.feed.noEventsSub} action={t.feed.goSolve} onAction={() => router.navigate('/')} testID="feed-empty-events" />` |
| növbəti səhifə yüklənir | `ListFooterComponent` = `ActivityIndicator` (`colors.gold`) |
| növbəti səhifə xətası | footer `<ErrorBox message onRetry={fetchNextPage} />` |
| siyahının sonu (`next === null`, element var) | footer `<P dim small testID="feed-end" style={{ textAlign: 'center' }}>{t.feed.end}</P>` |

Sonsuz sürüşmə: `onEndReachedThreshold={0.5}`, `onEndReached` → `hasNextPage && !isFetchingNextPage && fetchNextPage()`. Yuxarı çəkib yeniləmə: `refreshControl={<RefreshControl refreshing={isRefetching && !isFetchingNextPage} onRefresh={refetch} tintColor={colors.gold} colors={[colors.gold]} />}` (vebdə RN-web bunu göstərmir; orada fokus yeniləməsi kifayətdir). `keyExtractor={(i) => String(i.id)}`, `ItemSeparatorComponent` yoxdur (`gap`).

### 8.3 `FeedCard` (`src/components/FeedCard.tsx`)

Props `{ item: FeedItem; compact?: boolean; onBlocked?(): void }`. `<Card testID={`feed-${item.id}`}>` (kartın özü toxunulmaz; içində ayrı düymələr):

1. Sıra: `<Avatar size={40} uri={actor.avatar_url} name={actor.name} premium={false} onPress={→ actor.me ? '/profile' : `/profile/${actor.no}`} label={t.feed.openProfile(actor.name)} />` + sütun (`flex: 1`): `<NameLine card={actor} level={3} me={actor.me} />`, `<Text style={rowSub}>{`${handleOf(actor)} · ${relTime(created_at)}`}</Text>` + `actor.me` deyilsə `<IconButton testID={`feed-more-${id}`} icon="more" label={t.common.more} />`.
2. Sıra (`gap: space.md`, `marginTop: space.sm`): `MilestoneIcon kind` + sütun: `<Text testID={`feed-text-${id}`} style={h3}>{msSentence(kind, level, payload, actor.me)}</Text>`, `msSub` varsa `<P dim small>`.
3. `compact` deyilsə: `Divider`, sonra sıra (`justifyContent: 'space-between'`): `LikeButton` və `<Pressable testID={`feed-comments-${id}`} accessibilityRole="button" accessibilityLabel={t.feed.commentsA11y(comment_count)}>` (`minHeight 44`, `Icon chat 18` + `comment_count > 0 ? t.feed.comments(comment_count) : t.feed.comment`) → `router.push({ pathname: '/feed/[event]', params: { event: String(id) } })`.
4. `likeErr` → kartın altında `<Text accessibilityLiveRegion="polite" style={{ color: colors.bad, fontSize: font.small }}>{likeErr}</Text>` 4 s.

Kartın ekran oxuyucusu üçün xülasəsi: başlıq sırasını saran `View`-a `accessible accessibilityLabel={`${cardLabel(actor)}. ${cümlə}. ${relTime}`}`; düymələr ayrıca fokuslanır. Fokus sırası: profil şəkli → xülasə → "Digər əməllər" → Təbrik → Şərhlər.

`feed-more` vərəqi (`Sheet title={actor.name}`): P7-dən sonra `ListRow testID="feed-report" icon="flag" title={t.abuse.reportEvent}`; `ListRow testID="feed-block" icon="ban" title={t.abuse.block}` → `BlockSheet` → `onBlocked`; `Button quiet` ləğv.

### 8.4 `LikeButton` ("Təbrik et", `FeedCard.tsx` içində)

- **Başqasının hadisəsi:** `Pressable` `minHeight: 44`, `paddingHorizontal: space.md`, `borderRadius: radius.pill`, `borderWidth: 1`; `liked` → `backgroundColor: colors.goldWash`, `borderColor: colors.goldLine`, `Icon star` `colors.gold` `strokeWidth 2.2`, mətn `t.feed.liked` (`colors.goldBright`, semibold); `!liked` → `borderColor: colors.lineStrong`, `Icon star` `ivoryDim`, mətn `t.feed.like`. Sayı mətndən sonra: `like_count > 0` → ` · ${fmtInt(like_count)}` (`tabular-nums`). Vəziyyət rəng, ikon qalınlığı və **mətnlə** verilir (qayda 4).
- **Öz hadisəsi:** toxunulmaz `Text` `t.feed.likesOwn(like_count)` (0 olanda heç nə); `self_target` heç vaxt göndərilmir.
- **A11y:** `accessibilityRole="togglebutton"`, `accessibilityState={{ checked: liked }}`, `aria-pressed={liked}`, `accessibilityLabel={t.feed.like}`, `accessibilityValue={{ text: t.feed.likeCountA11y(like_count) }}`. Toxunuşdan sonra `announceForAccessibility(liked ? t.feed.likedA11y(count) : t.feed.unlikedA11y(count))`. Say mətni `accessibilityLiveRegion="polite"` (Android).
- **Optimist axın** (kontrakt bölmə 6): toxunuş → `['feed']` sonsuz keşində (və `['comments']` ekranındakı xülasə eyni keşdən oxuyur) `liked_by_me = !liked`, `like_count ± 1` (0-dan aşağı yox) → `liked` olanda `tapSelect()` → `social.like(id, istənən)`. Uğur → cavabdakı `liked`, `like_count` yazılır. Xəta → əvvəlki vəziyyət qaytarılır, `likeErr = t.feed.likeFailed` (`rate_limited` → `errors.rate_limited`, `not_found` → `t.feed.eventGone` və element keşdən çıxarılır). Ardıcıl sürətli toxunuş: hər hadisə üçün bir sorğu uçuşdadır; uçuşda yeni istək gəlsə yalnız son istənən vəziyyət yadda saxlanır və cavabdan sonra serverdəkindən fərqlidirsə bir dəfə də göndərilir (`like` idempotentdir). Köhnə cavab yeni optimist vəziyyəti əzmir.

### 8.5 Şərhlər · `app/feed/[event].tsx`

Parametrlər: `event` (rəqəm, uyğunsuz → `profile-not-found` kimi `Empty`), istəyə bağlı `kind`, `level` (bildirişdən). `<Screen back keyboard title={t.comments.title}>`:

1. Xülasə: `['feed']` keşində `id === event` olan element → `<FeedCard item compact />`; yoxdursa `kind`/`level` varsa `<Card><P>{t.comments.about(msShort(kind, level))}</P></Card>`; heç biri yoxdursa xülasəsiz (bölmə 13 #1).
2. Yazma sahəsi (xülasədən dərhal sonra, siyahıdan əvvəl: `Screen keyboard` fokusda onu klaviaturanın üstünə gətirir; siyahı uzansa da sahə yerini dəyişmir): `<Field testID="comment-input" label={t.comments.inputLabel} placeholder={t.comments.ph} multiline maxLength={300} value editable={!sending} style={{ minHeight: 88, textAlignVertical: 'top', paddingTop: space.md }} />`; sıra: `<Text testID="comment-count" accessibilityLiveRegion={left <= 20 ? 'polite' : 'none'} style={{ color: left <= 20 ? colors.warn : colors.ivoryFaint, fontSize: font.tiny }}>{t.comments.left(left)}</Text>` + `<Button testID="comment-send" icon="send" label={t.comments.send} disabled={!body.trim() \|\| sending \|\| blocked} loading={sending} style={{ minHeight: 54 }} />`. Bu ekranın yeganə qızılı düyməsidir.
3. `<ErrorBox message={sendErr} />`.
4. Siyahı: `useComments(event)`; `<Group>` içində `CommentRow`-lar (ən yenisi yuxarıda), sonra `hasNextPage` → `<Button variant="ghost" testID="comments-more" label={t.comments.older} loading={isFetchingNextPage} />`. Boş → `<Empty icon="chat" title={t.comments.emptyTitle} sub={t.comments.emptySub} testID="comments-empty" />` (əməl yuxarıdakı sahədir). `404` → `<Empty icon="alert" title={t.feed.eventGone} action={t.comments.backToFeed} onAction={router.back} testID="comments-gone" />` və yazma sahəsi gizlənir. Yüklənir → `<Loading />` siyahı yerində.

Göndərmə: `clientId` = `expo-crypto` `randomUUID()`, mətn dəyişənə qədər eyni qalır (təkrar cəhd ikinci şərh yaratmır). `social.comment(event, body.trim(), clientId)` → uğur: sahə təmizlənir, yeni `clientId`, `announce(t.comments.sentA11y)`, invalidasiya `['comments', event]`, `['feed']`. Xəta: mətn qalır, `sendErr`: `bad_body` (`t.comments.badBody`, mövcud `errors.bad_body` canlı chat üçün 500 deyir), `link_not_allowed`, `content_blocked`, `rate_limited`, `suspended`, `network`; `not_found` → `comments-gone`. Optimist əlavə yoxdur (kontrakt).

`CommentRow` (`FeedCard.tsx` içində export): sıra `padding: space.md space.lg`, `gap: space.md`: `Avatar size 32` (toxunuş → profil) + sütun: `NameLine level 3` (kiçik: `font.small` semibold) + `relTime`, altında `<Text selectable style={p}>{body}</Text>`; sağda `<IconButton testID={`comment-more-${id}`} icon="more" label={t.common.more} />`. Vərəq: `mine` → `ListRow testID="comment-delete" icon="x" title={t.comments.delete}` → təsdiq Sheet (`title={t.comments.deleteTitle}`, `<P dim>{t.comments.deleteBody}</P>`, `<Button variant="danger" testID="comment-delete-go" label={t.common.delete} />`, ləğv) → `social.deleteComment(id)` → invalidasiya; başqasının → P7-dən sonra `comment-report`, sonra `comment-block` (`BlockSheet`). Başqasının şərhində silmə sətri **yoxdur**; server `403 forbidden` qaytarsa `errors.forbidden`.

### 8.6 Bildirişlər · `app/notifications.tsx`

`<Screen back title={t.notif.title} scroll={false} padded={false}>` + `FlatList` (`useNotifications()`).

- Başlıq: `incoming > 0` → `<Group><ListRow testID="notif-requests" icon="userPlus" title={t.friends.requests} sub={t.friends.requestsSub(incoming)} /></Group>` → `/friends/requests`.
- Sətir `NotificationRow` (`Pressable`, `minHeight 64`): oxunmamış → solda 8 px `colors.gold` nöqtə və `backgroundColor: colors.goldWash`; `Avatar 40` + sütun: cümlə (`t.notif.*`, ad hissəsi semibold iç `Text`), alt sətir (`like` → `msShort(event)`, `comment` → `t.notif.preview(preview)`), `relTime`. `accessibilityRole="button"`, `accessibilityLabel={`${read ? '' : t.notif.unreadA11y + '. '}${cümlə}. ${alt}. ${vaxt}`}`. Toxunuş: `friend_request`, `friend_accept` → `/profile/[actor.no]`; `like`, `comment` → `/feed/[event]` (`kind`, `level` ilə).
- Oxundu: ilk səhifə uğurla gələndə və `unread > 0` olanda, bu ziyarətdə bir dəfə `social.readNotifications(items[0].id)`; optimist `['social-summary'].unread = 0` (kontrakt). Bu ziyarət ərzində sətirlər ilk yüklənmənin `read` dəyəri ilə qalır (istifadəçi nəyin yeni olduğunu görsün).
- Boş → `<Empty icon="bell" title={t.notif.emptyTitle} sub={t.notif.emptySub} action={t.notif.toFeed} onAction={router.back} testID="notif-empty" />`. Xəta, sonsuz sürüşmə, son: 8.2 kimi.

### 8.7 Qəbul yoxlamaları (P6)

- [ ] Beş tab, sıra Əsas/Fənlər/Təkrar/Bülleten/Paket; hər tabda ikon + bir söz; 360 px-də etiketlər kəsilmir.
- [ ] Tab nişanı və zəng nişanı eyni `unread` sayıdır; bildirişlər açılandan sonra hər ikisi itir.
- [ ] Bülleten: skelet, iki boş vəziyyət (dostsuz / hadisəsiz), son mətni, növbəti səhifə xətası ayrıca görünür; yuxarı çəkib yeniləmə native-də işləyir.
- [ ] Hər `kind` üçün kart cümləsi bölmə 10-dakı şablondur; öz hadisəndə "Təbrik et" düyməsi yoxdur, yalnız say.
- [ ] Təbrik dərhal dəyişir; şəbəkəsiz geri qayıdır və kartın altında xəta mətni çıxır; ekran oxuyucusu vəziyyəti ("Təbrik etdin, 6 təbrik") deyir.
- [ ] Şərh sahəsi fokusda klaviaturanın üstündədir (390×844 vebdə, telefon bölmə 12); 300 simvol həddi, qalan say 20-dən az olanda rəng və elan.
- [ ] Yalnız öz şərhində "Sil" var və təsdiq soruşur; başqasınınkında yoxdur.
- [ ] `show_in_feed = false` olanda bülletenin başında izah sətri; dost yoxdursa dost tapma sətri.
- [ ] Tur addım 2 `tab-feed`-i işıqlandırır; mətn bölmə 10-dakıdır.

## 9. P7 · Şikayət və veb silmə səhifəsi

### 9.1 `ReportSheet` (`src/components/ReportSheet.tsx`)

Props `{ visible; target: { kind: 'comment' | 'event' | 'profile'; target: number; name: string; card?: UserCard }; onClose(); onReported(): void }`. `<Sheet testID="report-sheet" title={t.abuse.reportTitle[kind]}>`:

1. `<P dim small>{t.abuse.reportLead}</P>`.
2. `<Group>`: 6 `ListRow` (`testID={`report-${reason}`}`, `title={t.abuse.reasons[reason]}`, seçilmişdə `right={<Icon name="check" color={colors.gold} />}`, `label={seçilib ? `${title}, ${t.welcome.selected}` : title}`): `spam`, `harassment`, `hate`, `sexual`, `impersonation`, `other`.
3. `<Field testID="report-note" label={t.abuse.note} placeholder={t.abuse.notePh} multiline maxLength={300} />` (yalnız səbəb seçiləndən sonra).
4. `<ErrorBox />`, `<Button testID="report-send" label={t.abuse.send} disabled={!reason} style={{ minHeight: 54 }} />`, `<Button variant="quiet" label={t.common.cancel} />`.

Uğur → vərəqin məzmunu dəyişir: `Icon check` + `<H level={3}>{t.abuse.sentTitle}</H>` + `<P dim small>{t.abuse.sentBody}</P>` + `card` varsa `<Button variant="ghost" testID="report-then-block" icon="ban" label={t.abuse.blockToo(card.name)} />` (→ `BlockSheet`) + `<Button variant="quiet" testID="report-done" label={t.common.done} />`. `onReported()`: şərh → `['comments', event]` invalidasiya (şərh şikayətçidən gizlənir); hadisə → `['feed']`; profil → heç nə. Xəta: `self_target`, `not_found`, `rate_limited`. Təkrar şikayət server tərəfindən birləşdirilir: UI eyni uğur mətnini göstərir.

Giriş nöqtələri: `profile-report` (6.1), `feed-report` (8.3), `comment-report` (8.5).

### 9.2 `app/account-delete.tsx` (girişsiz veb səhifəsi, kontrakt 9.3)

`_layout.tsx`: `PUBLIC`-ə `'account-delete'`; `routeOk` və yönləndirmədə bu seqment **həm girişli, həm girişsiz** üçün açıqdır (girişli istifadəçi `/`-ə atılmır). `<Screen title={t.delPage.title}>`: `<P>{t.delPage.lead}</P>` → `<Section title={t.delPage.stepsTitle}>` + nömrəli 4 `<P>` (`t.delPage.steps`) → `<Section title={t.delPage.deletedTitle}>` + `<Group>` sətirləri `t.delPage.deleted` (`icon="x"`) → `<Section title={t.delPage.keptTitle}>` + `t.delPage.kept` (`icon="lock"`) → `<P dim small>{t.delPage.contact}</P>` (e-poçt açıqdır, bölmə 13 #6) → Dock: girişsiz `<Button testID="delpage-signin" label={t.delPage.signIn} />` → `/sign-in`; girişli `<Button testID="delpage-go" label={t.delPage.goSettings} />` → `/settings/account`.

### 9.3 Qəbul yoxlamaları (P7)

- [ ] Şərh, hadisə və profil üçün eyni vərəq; səbəbsiz göndərmək olmur; uğurdan sonra bloklama təklif olunur.
- [ ] Şikayət edilən şərh şikayətçinin siyahısından dərhal düşür.
- [ ] `/account-delete` girişsiz açılır, girişli istifadəçini Əsasa atmır; nə silinir/nə qalır kontrakt cədvəli ilə eynidir.

## 10. `az.ts` əlavələri

Tərzi: "sən", qısa. Mövcud açarlar təkrar işlənir: `common.retry/cancel/back/save/loading/close/yes/no/next`, `t.auth.sendCode/codeLabel/resend/resendIn/tooMany`, `t.onboarding.nameLabel`, `t.live.create`, `t.teacher.open`, `t.admin.open`, `t.profile.board/marketing/recording/signOutAll/deviceNote/delete*/export`, `t.diary.streak/correctTotal`, `t.home.streakNone`, `t.welcome.selected` (W2), `t.tour.replay` (W2).

**`errors`-a (kontrakt bölmə 7, hərfi):** `bad_username` 'İstifadəçi adı 3–20 simvoldur: kiçik latın hərfi, rəqəm, nöqtə və alt xətt; ən azı bir hərf olmalıdır.' · `username_reserved` 'Bu ad tutula bilməz. Başqa ad seç.' · `username_taken` 'Bu istifadəçi adı artıq başqasınındır.' · `username_cooldown` 'İstifadəçi adını 14 gündə bir dəfə dəyişmək olar.' · `name_reserved` 'Ad rəsmi hesabı xatırladan söz ehtiva edir.' · `content_blocked` 'Mətndə qaydalara uyğun olmayan ifadə var.' · `link_not_allowed` 'Şərhdə keçid (link) paylaşmaq olmaz.' · `bad_image` 'Şəkil açılmadı. Başqa şəkil seç (JPEG, ən çox 256 KB).' · `self_target` 'Bunu özünə etmək olmaz.' · `bad_q` 'Tələbə nömrəsini (#104829) və ya istifadəçi adını (@ad) tam yaz.' · `bad_cursor` 'Siyahı yenilənib. Yenidən aç.' · `unblock_first` 'Bu istifadəçini bloklamısan. Əvvəlcə blokdan çıxar.' · `friend_limit` 'Dost sayı həddə çatıb (1000).' · `pending_limit` 'Cavabsız sorğuların çoxdur. Bir qismini ləğv et və ya cavab gözlə.' · `request_cooldown` 'Bu istifadəçiyə hələlik yenidən sorğu göndərmək olmaz.' · `bad_qr` 'Bu QR kod Karyeram Accademy profilinə aid deyil.' · `weak_password` 'Parol qaydalara uyğun deyil: ən azı 10 simvol, hərf və rəqəm; adın, nömrən və asan ardıcıllıq olmasın.' · `same_password` 'Yeni parol köhnəsi ilə eyni olmamalıdır.' · `reauthentication_not_valid` 'Təsdiq kodu yanlışdır və ya vaxtı keçib.' · `invalid_credentials` 'E-poçt, telefon və ya parol yanlışdır.' · əlavə: `bad_displayName` 'Ad 2–80 simvol olmalıdır.'
**`errors` dəyişir:** `mfa_required` → 'Bu bölmə üçün iki mərhələli qoruma lazımdır: Profil → Ayarlar → Hesab və təhlükəsizlik.'

| Açar | Mətn |
| --- | --- |
| `common.copied` / `common.delete` | 'Kopyalandı' / 'Sil' |
| `common.done` / `common.more` | 'Hazırdır' / 'Digər əməllər' |
| `common.openSettings` / `common.showAll` | 'Ayarları aç' / `` (n: number) => `Hamısını göstər (${n})` `` |
| `tabs.feed` / `tabs.feedA11y` | 'Bülleten' / `` (n: number) => `Bülleten, ${n} yeni bildiriş` `` |
| `time.now` / `time.yesterday` | 'indicə' / 'dünən' |
| `time.min` / `time.hour` / `time.days` | `` (n: number) => `${n} dəq əvvəl` `` / `` (n: number) => `${n} saat əvvəl` `` / `` (n: number) => `${n} gün əvvəl` `` |
| `fmt.min` / `fmt.hours` / `fmt.hoursMin` | `` (m) => `${m} dəq` `` / `` (h) => `${h} saat` `` / `` (h, m) => `${h} saat ${m} dəq` `` |
| `ms.solved` / `ms.streak` | `` (level: number, me: boolean) => `${level} sual həll ${me ? 'etdin' : 'etdi'}` `` / `` (level, me) => `${level} gün ardıcıl sual həll ${me ? 'etdin' : 'etdi'}` `` |
| `ms.exam` | `` (subject: string, pct: string, me) => `${subject} üzrə sınaq imtahanında ${pct}% ${me ? 'topladın' : 'topladı'}` `` |
| `ms.examFallback` / `ms.examSub` | `` (pct, me) => `Sınaq imtahanında ${pct}% ${me ? 'topladın' : 'topladı'}` `` / `` (total: number) => `${total} sual` `` |
| `ms.topic` / `ms.topicFallback` | `` (topic: string, me) => `«${topic}» mövzusunu tam ${me ? 'bitirdin' : 'bitirdi'}` `` / `` (me) => `Bir mövzunu tam ${me ? 'bitirdin' : 'bitirdi'}` `` |
| `ms.topicSub` | `` (subject: string, total: number) => `${subject} · ${total} sual` `` |
| `ms.titleSolved` / `ms.titleStreak` | `` (l) => `${l} sual həll olunub` `` / `` (l) => `${l} gün ardıcıl məşq` `` |
| `ms.titleExam` / `ms.titleTopic` | `` (subject, pct) => `${subject}: sınaqda ${pct}%` `` / `` (topic) => `«${topic}» tamamlandı` `` |
| `ms.shortSolved` / `ms.shortStreak` | `` (l) => `${l} sual` `` / `` (l) => `${l} gün ardıcıl` `` |
| `ms.shortExam` / `ms.shortTopic` | `` (l) => `Sınaq imtahanı: ${l}% və yuxarı` `` / 'Mövzu tamamlandı' |
| `ms.newTitle` | 'Yeni nailiyyət!' |
| `ms.newFeed` / `ms.newProfile` | 'Dostların bunu Bülletendə görəcək.' / 'Profilində görünür.' |
| `feed.title` | 'Bülleten' |
| `feed.like` / `feed.liked` | 'Təbrik et' / 'Təbrik etdin' |
| `feed.likesOwn` / `feed.likeCountA11y` | `` (n: number) => (n > 0 ? `${n} təbrik` : '') `` / `` (n) => `${n} təbrik` `` |
| `feed.likedA11y` / `feed.unlikedA11y` | `` (n) => `Təbrik etdin. ${n} təbrik` `` / `` (n) => `Təbrik geri götürüldü. ${n} təbrik` `` |
| `feed.likeFailed` | 'Təbrik getmədi. İnterneti yoxla və yenidən toxun.' |
| `feed.comment` / `feed.comments` | 'Şərh yaz' / `` (n) => `${n} şərh` `` |
| `feed.commentsA11y` / `feed.openProfile` | `` (n) => (n > 0 ? `Şərhlər, ${n}` : 'Şərh yaz') `` / `` (name: string) => `${name}: profilə bax` `` |
| `feed.eventGone` | 'Bu nailiyyət artıq görünmür.' |
| `feed.hiddenTitle` / `feed.hiddenSub` | 'Nailiyyətlərin dostlarına görünmür' / 'Ayarlar → Məxfilik bölməsində aça bilərsən.' |
| `feed.findTitle` / `feed.findSub` | 'Dostlarını tap' / 'Bülleten dostlarla maraqlı olur: nömrə, istifadəçi adı və ya QR ilə əlavə et.' |
| `feed.noFriendsTitle` / `feed.noFriendsSub` | 'Bülleten dostlarla canlanır' / 'Dostlarını əlavə et: onların nailiyyətlərini burada görəcək, təbrik edəcək və şərh yazacaqsan.' |
| `feed.noEventsTitle` / `feed.noEventsSub` | 'Hələ nailiyyət yoxdur' / 'Kimsə 50 sual həll edəndə, 7 gün ardıcıl işləyəndə və ya sınaqda 80% toplayanda burada görünəcək.' |
| `feed.goSolve` / `feed.errorTitle` | 'Sual həll et' / 'Bülleten açılmadı' |
| `feed.end` | 'Daha köhnə nailiyyət yoxdur.' |
| `comments.title` / `comments.about` | 'Şərhlər' / `` (what: string) => `Nailiyyət: ${what}` `` |
| `comments.inputLabel` / `comments.ph` | 'Şərhin' / 'Təbrik sözünü yaz…' |
| `comments.left` | `` (n: number) => `${n} simvol qalıb` `` |
| `comments.send` / `comments.sentA11y` | 'Göndər' / 'Şərhin əlavə olundu' |
| `comments.badBody` / `comments.older` | 'Şərh 1–300 simvol olmalıdır.' / 'Əvvəlki şərhlər' |
| `comments.emptyTitle` / `comments.emptySub` | 'Hələ şərh yoxdur' / 'İlk təbrik sözünü sən yaz.' |
| `comments.backToFeed` | 'Bülletenə qayıt' |
| `comments.delete` / `comments.deleteTitle` | 'Şərhi sil' / 'Şərh silinsin?' |
| `comments.deleteBody` | 'Silinən şərh geri qaytarılmır.' |
| `notif.title` / `notif.openA11y` | 'Bildirişlər' / `` (n: number) => `Bildirişlər, ${n} yeni` `` |
| `notif.friendRequest` / `notif.friendAccept` | `` (name: string) => `${name} sənə dostluq sorğusu göndərdi` `` / `` (name) => `${name} dostluq sorğunu qəbul etdi` `` |
| `notif.like` | `` (name, count: number) => (count > 1 ? `${name} və daha ${count - 1} nəfər nailiyyətini təbrik etdi` : `${name} nailiyyətini təbrik etdi`) `` |
| `notif.comment` / `notif.preview` | `` (name) => `${name} nailiyyətinə şərh yazdı` `` / `` (p: string \| null) => (p ? `«${p}»` : '') `` |
| `notif.unreadA11y` / `notif.emptyTitle` | 'Yeni' / 'Bildiriş yoxdur' |
| `notif.emptySub` / `notif.toFeed` | 'Kimsə səni təbrik edəndə, şərh yazanda və ya dostluq sorğusu göndərəndə burada görünəcək.' / 'Bülletenə qayıt' |
| `social.you` / `social.a11yPremium` | 'Sən' / 'paket aktivdir' |
| `social.role` | `{ teacher: 'Müəllim', admin: 'Admin' }` |
| `profile.title` (dəyişir) | 'Profil' |
| `profile.signOut` (dəyişir) | 'Bu cihazdan çıx' |
| `profile.deleteWarn` (dəyişir) | 'Hesab silinəndə ad, əlaqə, test tarixçəsi, gündəlik, statistika, nailiyyətlər, dostluqlar, şərhlər və profil şəkli silinir. Bu geri qaytarılmır. Audit qeydləri şəxsi məlumatsız saxlanılır.' |
| `profile.edit` / `profile.idCopied` | 'Redaktə et' / 'Tələbə nömrən kopyalandı' |
| `profile.copyFailed` / `profile.copyIdA11y` | 'Kopyalamaq alınmadı' / `` (no: number) => `Tələbə nömrən ${no}. Kopyalamaq üçün toxun` `` |
| `profile.privateBadge` / `profile.noStreak` | 'Qapalı profil' / 'Seriya yoxdur' |
| `profile.longest` | `` (n: number) => `Ən uzun seriya: ${n} gün` `` |
| `profile.statSolved` / `statCorrect` | 'həll olunmuş sual' / 'düz cavab' |
| `profile.statStudy` / `statKonspekt` / `statTests` | 'oxuma vaxtı' / 'açılmış konspekt' / 'bitmiş test' |
| `profile.testsFinished` / `profile.milestones` | `` (n: number) => `Bitmiş test: ${n}` `` / 'Nailiyyətlər' |
| `profile.noMilestones` / `noMilestonesSub` | 'Hələ nailiyyətin yoxdur' / 'İlk nailiyyət 50 sualda və ya 7 gün ardıcıl işləyəndə gəlir.' |
| `profile.otherNoMilestones` / `profile.goSolve` | 'Hələ nailiyyəti yoxdur.' / 'Sual həll et' |
| `profile.privateTitle` / `profile.privateSub` | 'Bu profil qapalıdır' / 'Dostluq sorğusu göndər: qəbul etsə, statistikası və nailiyyətləri görünəcək.' |
| `profile.blockedTitle` / `profile.blockedSub` | 'Bu istifadəçini bloklamısan' / 'Bir-birinizin profilini, nailiyyətlərini və şərhlərini görmürsünüz.' |
| `profile.notFound` / `notFoundSub` | 'Profil tapılmadı' / 'Bu istifadəçi yoxdur və ya profili sənə açıq deyil.' |
| `username.label` / `username.ph` | 'İstifadəçi adı' / 'aysel.m' |
| `username.add` / `username.preview` | 'İstifadəçi adı seç' / `` (u: string) => `Səni @${u} kimi tapacaqlar.` `` |
| `username.emptyHint` / `username.clearHint` | '3–20 simvol: kiçik latın hərfi, rəqəm, nöqtə, alt xətt.' / 'Boş saxlasan, istifadəçi adın silinəcək.' |
| `username.cooldownHint` / `username.idNote` | `` (d: string) => `İstifadəçi adını ${d} tarixindən sonra dəyişə bilərsən.` `` / `` (no: number) => `Tələbə nömrən #${no} dəyişmir: dostların səni onunla da tapa bilər.` `` |
| `avatarEdit.pick` / `avatarEdit.remove` | 'Şəkil seç' / 'Şəkli sil' |
| `avatarEdit.uploading` / `avatarEdit.done` | 'Şəkil yüklənir…' / 'Şəkil yeniləndi' |
| `avatarEdit.tooLarge` / `avatarEdit.unavailable` | 'Şəkil çox böyükdür. Başqa şəkil seç.' / 'Bu versiyada şəkil seçmək olmur. Tətbiqi yenilə.' |
| `friends.title` / `friends.find` | 'Dostlar' / 'Dost tap' |
| `friends.findSub` / `friends.count` | 'Nömrə, istifadəçi adı və ya QR kodla' / `` (n: number) => (n === 0 ? 'Hələ dost yoxdur' : `${n} dost`) `` |
| `friends.incomingBadge` / `friends.findLead` | `` (n) => `${n} sorğu` `` / 'Dostunun tələbə nömrəsini (#104829) və ya istifadəçi adını (@ad) tam yaz.' |
| `friends.qLabel` / `friends.qPh` | 'Nömrə və ya istifadəçi adı' / '#104829 və ya @aysel' |
| `friends.search` | 'Axtar' |
| `friends.notFound` / `notFoundSub` | 'Belə istifadəçi tapılmadı' / 'Nömrəni və ya adı yoxla: hərf-hərf tam yazılmalıdır.' |
| `friends.badgeFriend` / `badgeSelf` / `badgeBlocked` | 'Dostsunuz' / 'Bu sənsən' / 'Bloklanıb' |
| `friends.sent` / `friends.incoming` | 'Sorğu göndərilib' / 'Sənə sorğu göndərib' |
| `friends.since` / `sinceShort` | `` (d: string) => `Dostsunuz · ${d}` `` / `` (d) => `${d} tarixindən dost` `` |
| `friends.request` / `cancel` | 'Dostluq sorğusu göndər' / 'Sorğunu geri götür' |
| `friends.accept` / `decline` | 'Qəbul et' / 'Rədd et' |
| `friends.nowFriends` / `sentA11y` | 'Artıq dostsunuz' / 'Sorğu göndərildi' |
| `friends.acceptedA11y` | `` (name: string) => `${name} ilə dost oldunuz` `` |
| `friends.declinedA11y` / `cancelledA11y` | 'Sorğu rədd edildi' / 'Sorğu geri götürüldü' |
| `friends.remove` / `removeTitle` | 'Dostluqdan çıxar' / `` (name) => `${name} dostluqdan çıxarılsın?` `` |
| `friends.removeBody` | 'Bir-birinizin nailiyyətlərini Bülletendə görməyəcəksiniz. Yenidən dost olmaq üçün təzə sorğu lazım olacaq.' |
| `friends.requests` / `requestsSub` | 'Dostluq sorğuları' / `` (n: number) => (n > 0 ? `${n} gələn sorğu` : 'Gələn sorğu yoxdur') `` |
| `friends.tabIncoming` / `tabOutgoing` | `` (n) => `Gələn · ${n}` `` / `` (n) => `Göndərilən · ${n}` `` |
| `friends.empty` / `emptySub` | 'Hələ dostun yoxdur' / 'Dostunu nömrəsi, istifadəçi adı və ya QR kodu ilə tap.' |
| `friends.noIncoming` / `noIncomingSub` | 'Gələn sorğu yoxdur' / 'Kimsə sənə sorğu göndərəndə burada görünəcək.' |
| `friends.noOutgoing` / `noOutgoingSub` | 'Göndərilmiş sorğu yoxdur' / 'Göndərdiyin sorğular cavab gələnə qədər burada qalır.' |
| `abuse.block` / `abuse.unblock` | 'Blokla' / 'Blokdan çıxar' |
| `abuse.blockTitle` | `` (name: string) => `${name} bloklansın?` `` |
| `abuse.blockBody` / `abuse.blockedA11y` | 'Dostluğunuz və sorğularınız silinəcək. Bir-birinizin profilini, nailiyyətlərini və şərhlərini görməyəcəksiniz. Blokdan çıxarmaq dostluğu geri qaytarmır.' / 'İstifadəçi bloklandı' |
| `abuse.noBlocks` / `noBlocksSub` | 'Bloklanan yoxdur' / 'Blokladığın istifadəçilər burada görünəcək.' |
| `abuse.report` / `reportEvent` | 'Şikayət et' / 'Nailiyyətdən şikayət et' |
| `abuse.reportTitle` / `abuse.reportLead` | `{ comment: 'Şərhdən şikayət', event: 'Nailiyyətdən şikayət', profile: 'Profildən şikayət' }` / 'Səbəbi seç. Şikayətin anonimdir: müəllif kimin yazdığını görmür.' |
| `abuse.reasons` | `{ spam: 'Spam və ya reklam', harassment: 'Təhqir və ya təzyiq', hate: 'Nifrət nitqi', sexual: 'Uyğunsuz (seksual) məzmun', impersonation: 'Başqasını təqlid edir', other: 'Başqa səbəb' }` |
| `abuse.note` / `notePh` | 'Qeyd (istəyə bağlı)' / 'Nə baş verdiyini qısa yaz.' |
| `abuse.send` | 'Şikayəti göndər' |
| `abuse.sentTitle` / `sentBody` | 'Şikayətin göndərildi' / 'Moderator baxacaq. Bu məzmunu artıq görməyəcəksən.' |
| `abuse.blockToo` | `` (name) => `${name} bloklansın` `` |
| `qr.mine` / `qr.scan` | 'QR kodum' / 'QR kodu skan et' |
| `qr.mineLead` / `qr.imageA11y` | 'Dostun bu kodu tətbiqdəki skanerlə oxusun: profilin açılacaq, dostluq sorğusunu oradan göndərəcək.' / `` (no: number) => `Profil QR kodu, tələbə nömrəsi ${no}` `` |
| `qr.share` / `qr.shareImage` / `qr.copyId` | 'Profilimi paylaş' / 'QR şəklini paylaş' / 'Tələbə nömrəmi kopyala' |
| `qr.saveHint` | 'Paylaşma pəncərəsindən şəkli yadda saxlaya da bilərsən.' |
| `qr.shareMessage` / `qr.linkCopied` | `` (no: number, u: string \| null) => `Karyeram Accademy-də məni dost əlavə et: #${no}${u ? ` (@${u})` : ''}. Tətbiqdə aç: karyeram://u/${no}` `` / 'Mətn kopyalandı: dostuna göndər.' |
| `qr.primeTitle` / `qr.primeBody` | 'Dostunun QR kodunu skan et' / 'Kameranı yalnız QR kodu oxumaq üçün açırıq. Şəkil çəkilmir və saxlanmır.' |
| `qr.allow` | 'Kameranı aç' |
| `qr.deniedTitle` / `deniedSub` | 'Kameraya icazə yoxdur' / 'Telefonun ayarlarında Karyeram Accademy üçün kameranı aç və ya nömrəni aşağıda əl ilə yaz.' |
| `qr.deniedWeb` | 'Brauzer kameraya icazə vermədi. Ünvan sətrindəki kilid ikonundan icazə ver və ya nömrəni əl ilə yaz.' |
| `qr.noCamera` / `noModuleSub` / `cameraFailedSub` | 'Kamera açılmadı' / 'Bu versiyada skaner yoxdur. Tətbiqi yenilə və ya nömrəni əl ilə yaz.' / 'Bu cihazda kamera tapılmadı. Nömrəni əl ilə yaz.' |
| `qr.aim` / `qr.manual` | 'QR kodu çərçivənin içinə gətir' / 'Nömrəni əl ilə yaz' |
| `settings.title` / `settings.rowSub` | 'Ayarlar' / 'Profil, bildirişlər, məxfilik, hesab' |
| `settings.account` / `staff` / `help` | 'Hesab' / 'Müəllim alətləri' / 'Kömək' |
| `settings.profile` / `profileSub` | 'Profili redaktə et' / 'Ad, istifadəçi adı, şəkil' |
| `settings.notify` / `notifySub` | 'Bildirişlər' / 'Təbriklər, şərhlər, sorğular, xatırlatma' |
| `settings.privacy` / `privacyOpen` / `privacyClosed` | 'Məxfilik' / 'Profilin açıqdır' / 'Profilin qapalıdır' |
| `settings.security` / `securitySub` | 'Hesab və təhlükəsizlik' / 'Giriş üsulları, parol, çıxış, hesabı silmək' |
| `settings.tourSub` / `settings.version` | 'Əsas ekranda qısa təlimat yenidən açılacaq' / `` (v: string) => `Versiya ${v}` `` |
| `settings.pack` / `packActive` / `packNone` | 'Paket' / `` (d: string) => `Paket aktivdir: ${d} tarixinədək` `` / 'Aktiv paket yoxdur' |
| `settings.data` / `exportNote` | 'Məlumatların' / 'Faylda profilin, statistikan, dostların, şərhlərin və test tarixçən olur.' |
| `settings.signOutSection` / `signOutAllSub` | 'Çıxış' / 'Digər telefon və brauzerlərdə də hesabdan çıxacaqsan.' |
| `settings.saved` | 'Yadda saxlandı' |
| `privacy.private` / `privacy.privateOff` | 'Qapalı profil' / 'İndi hamı statistikanı və nailiyyətlərini görə bilər.' |
| `privacy.privateOn` / `privacy.feed` | 'Dost olmayanlar yalnız qısa adını, şəklini və nömrəni görür.' / 'Nailiyyətlərim Bülletendə görünsün' |
| `privacy.feedOn` / `privacy.feedOff` | 'Dostların yeni nailiyyətlərini görür və təbrik edə bilir.' / 'Nailiyyətlər yalnız sənin profilində qalır. Yenidən açanda keçmişdəkilər də görünəcək.' |
| `privacy.other` | 'Digər razılıqlar' |
| `privacy.boardOn` / `boardOff` | 'Adın həftəlik şərəf lövhəsində görünür.' / 'Adın lövhədə başqalarına görünmür.' |
| `privacy.marketingSub` / `privacy.recordingSub` | 'Yeniliklər barədə e-poçt və ya SMS al.' / 'Canlı dərs yazılanda sənin səsin və görüntün də düşə bilər.' |
| `privacy.blocks` / `blocksSub` | 'Bloklananlar' / `` (n: number) => (n > 0 ? `${n} istifadəçi` : 'Heç kim') `` |
| `notifyPrefs.infoTitle` | 'Bildirişlər hələlik tətbiqin içindədir' |
| `notifyPrefs.infoBody` | 'Təbrik, şərh və dostluq sorğuları Bülletendəki zəng işarəsində görünür. Telefona gələn bildirişlər (push) sonra əlavə olunacaq. Seriya xatırlatması indi də işləyir: onu telefon özü göstərir.' |
| `notifyPrefs.inApp` | 'Tətbiqdaxili bildirişlər' |
| `notifyPrefs.likes` / `likesSub` | 'Təbriklər' / 'Kimsə nailiyyətini təbrik edəndə' |
| `notifyPrefs.comments` / `commentsSub` | 'Şərhlər' / 'Kimsə nailiyyətinə şərh yazanda' |
| `notifyPrefs.requests` / `requestsSub` | 'Dostluq sorğuları' / 'Sorğu gələndə və sorğun qəbul olunanda' |
| `notifyPrefs.reminder` / `streak` | 'Seriya xatırlatması' / 'Gündəlik xatırlatma' |
| `notifyPrefs.streakSub` | 'O gün hələ sual həll etməmisənsə, telefon seçdiyin saatda xatırladacaq.' |
| `notifyPrefs.earlier` / `later` | 'Bir saat tez' / 'Bir saat gec' |
| `notifyPrefs.hourSub` / `notifyPrefs.reminderWeb` | 'Xatırlatma saatı' / 'Xatırlatma yalnız telefondakı tətbiqdə işləyir.' |
| `notifyPrefs.denied` | 'Telefon bildirişlərə icazə vermir: xatırlatma gəlməyəcək.' |
| `pw.section` / `pw.label` | 'Parol' / 'Parol' |
| `pw.set` / `pw.change` | 'Parol təyin et' / 'Parolu dəyiş' |
| `pw.noneSub` / `pw.hasSub` | 'İstəsən, koddan əlavə parolla da daxil ol' / 'Kodla və ya parolla daxil ola bilərsən' |
| `pw.lead` | 'Parol əlavə giriş üsuludur: kodla giriş əvvəlki kimi işləyəcək.' |
| `pw.reauthNote` / `pw.codeSent` | `` (c: string) => `Təhlükəsizlik üçün əvvəlcə ${c} ünvanına təsdiq kodu göndərəcəyik.` `` / `` (c) => `${c} ünvanına 6 rəqəmli kod göndərdik.` `` |
| `pw.newLabel` / `repeatLabel` / `show` | 'Yeni parol' / 'Parolu təkrar yaz' / 'Parolu göstər' |
| `pw.ruleLen` / `ruleLetter` / `ruleDigit` | 'Ən azı 10 simvol' / 'Ən azı bir latın hərfi (a–z)' / 'Ən azı bir rəqəm' |
| `pw.ruleMet` / `ruleNotMet` | 'yerinə yetirilib' / 'hələ yox' |
| `pw.mismatch` / `pw.save` | 'Parollar eyni deyil.' / 'Parolu yadda saxla' |
| `pw.doneTitle` / `doneSub` | 'Parol yadda saxlandı' / 'İndi e-poçt və ya telefonla parol yazıb da daxil ola bilərsən.' |
| `pw.useInstead` / `useCode` / `signIn` | 'Parolla daxil ol' / 'Kodla daxil ol' / 'Daxil ol' |
| `pw.forgot` | 'Parolu unutmusan? Kodla daxil ol, sonra Ayarlarda yenisini təyin et. Yeni hesab yalnız kodla açılır.' |
| `diary.medals` (dəyişir) | 'Nailiyyətlər' |
| `diary.streakNone` (dəyişir) | 'Bu gün bir sual həll et, seriya başlasın' |
| `diary.noMedals` (dəyişir) | 'İlk nailiyyət: 50 sual həll et və ya 7 gün ardıcıl işlə.' |
| `tour.feedTitle` / `tour.feedBody` | 'Bülleten' / 'Aşağıdakı "Bülleten" tabında dostlarının nailiyyətlərini görürsən: təbrik et, şərh yaz.' |
| `tour.avatarBody` (dəyişir) | 'Yuxarı soldakı dairə profilini açır: statistikan, dostların və ayarların oradadır.' |
| `delPage.title` / `lead` | 'Hesabı silmək' / 'Karyeram Accademy tətbiqində (tərtibatçı: Karyeram Accademy) hesabını və ona bağlı məlumatları belə silirsən:' |
| `delPage.stepsTitle` | 'Addımlar' |
| `delPage.steps` | `['1. Tətbiqə və ya bu sayta kodla daxil ol.', '2. Profil → Ayarlar → Hesab və təhlükəsizlik bölməsini aç.', '3. "Hesabı sil" düyməsinə bas və SİL yaz.', '4. Hesab dərhal silinir, bütün cihazlarda çıxış olur.']` |
| `delPage.deletedTitle` / `deleted` | 'Nə silinir' / `['Ad, telefon, e-poçt və profil şəkli', 'Test tarixçəsi, gündəlik, statistika və nailiyyətlər', 'Dostluqlar, bloklar, təbriklər, şərhlər və bildirişlər']` |
| `delPage.keptTitle` / `kept` | 'Nə qalır' / `['Şəxsi məlumatsız audit qeydləri: 400 gün', 'Göndərdiyin şikayətlər, anonim şəkildə: 180 gün']` |
| `delPage.contact` | 'Sualın varsa, dəstək ünvanına yaz.' |
| `delPage.signIn` / `goSettings` | 'Daxil ol və sil' / 'Hesab ayarlarını aç' |

## 11. Yeni interaktiv elementlər (`testID`, rol, etiket)

| `testID` | Element | `accessibilityRole` | Etiket |
| --- | --- | --- | --- |
| `tab-feed` | TabBar elementi | `tab` | `t.tabs.feed` / `feedA11y(n)` |
| `open-settings`, `open-settings-row` | `IconButton sliders`, `ListRow` | `button` | `t.settings.title` |
| `settings-profile/-notify/-privacy/-account`, `open-live-new`, `pack-info`, `password-open`, `blocks-open` | `ListRow` | `button` | sətrin başlığı |
| `privacy-private`, `privacy-feed`, `board-toggle`, `consent-marketing`, `consent-recording`, `notify-likes/-comments/-requests/-streak` | `ToggleRow` | `switch` | başlıq; `hint` = alt cümlə |
| `reminder-earlier`, `reminder-later`, `notify-open-settings` | `IconButton`, `Button` | `button` | `notifyPrefs.earlier/later`, `common.openSettings` |
| `avatar-pick`, `avatar-remove`, `profile-save`, `name-input`, `username-input` | `Button`, `Field` | `button` / (sahə) | açar mətni |
| `pw-send`, `pw-code`, `pw-new`, `pw-repeat`, `pw-show`, `pw-save`, `pw-resend`, `pw-done`, `use-password`, `use-code`, `password`, `password-sign-in` | `Button`, `OtpInput`, `Field`, `Check` | `button` / `checkbox` | açar mətni |
| `copy-id`, `qr-copy-id` | `CopyId`, `ListRow` | `button` | `profile.copyIdA11y(no)` / `qr.copyId` |
| `edit-profile`, `my-qr`, `set-username`, `friends-open`, `find-friends`, `milestones-all` | `Button`, `ListRow` | `button` | açar mətni |
| `profile-more`, `friend-request`, `friend-cancel`, `friend-accept`, `friend-decline`, `friend-remove`, `friend-remove-go`, `unblock`, `profile-block`, `block-go`, `block-cancel` | `IconButton`, `Button`, `ListRow` | `button` | `common.more`, açar mətni |
| `friend-q`, `friend-search`, `search-result`, `friends-add`, `requests-open`, `req-incoming`, `req-outgoing`, `req-accept-{no}`, `req-decline-{no}`, `req-cancel-{no}`, `friend-{no}`, `unblock-{no}` | `Field`, `Button`, `UserRow`, `Segmented` | `button` / `tab` | açar mətni; `UserRow` → `cardLabel(card)` |
| `qr-share`, `qr-share-image`, `qr-scan`, `open-scan`, `open-my-qr`, `scan-allow`, `scan-manual-q`, `scan-manual-go` | `Button`, `ListRow`, `Field` | `button` | açar mətni |
| `open-notifications` | `IconButton bell` | `button` | `notif.openA11y(n)` / `notif.title` |
| `feed-more-{id}`, `feed-comments-{id}`, like (`FeedCard`), `feed-hidden-note`, `feed-find-friends`, `feed-empty-qr`, `feed-report`, `feed-block` | `IconButton`, `Pressable`, `ListRow` | `button`; like → `togglebutton` | bölmə 8.3–8.4 |
| `comment-input`, `comment-send`, `comments-more`, `comment-more-{id}`, `comment-delete`, `comment-delete-go`, `comment-report`, `comment-block` | `Field`, `Button`, `IconButton`, `ListRow` | `button` | açar mətni |
| `notif-requests`, bildiriş sətri | `ListRow`, `Pressable` | `button` | bölmə 8.6 |
| `report-{reason}`, `report-note`, `report-send`, `report-then-block`, `report-done`, `profile-report`, `delpage-signin`, `delpage-go` | `ListRow`, `Field`, `Button` | `button` | açar mətni |

Oxunan `testID`-lər: `streak-card`, `stats`, `milestones`, `milestones-empty`, `profile-private`, `profile-blocked`, `profile-not-found`, `search-empty`, `friends-empty`, `my-qr-code`, `scan-status`, `scan-nomodule`, `scan-denied`, `feed-{id}`, `feed-text-{id}`, `feed-end`, `feed-error`, `feed-empty-friends`, `feed-empty-events`, `comment-count`, `comments-empty`, `comments-gone`, `notif-empty`, `notify-info`, `new-milestones`, `report-sheet`, `block-sheet`, `profile-more-sheet`, `friend-remove-sheet`. Siyahıda təkrarlanan `testID`-lər `{id}`/`{no}` ilə unikaldır; açıq qalan tab ekranları arasında eyni `testID` yoxdur.

Ekran oxuyucusu: Sheet-lərdə fokus sırası başlıq → məzmun (yuxarıdan aşağı) → əsas düymə → "Ləğv et" → bağla `x`; açılanda fokus başlığa (`Sheet` `accessibilityViewIsModal` artıq var). Sayğaclar: təbrik sayı (8.4), şərh simvolu (8.5), xatırlatma saatı (3.5) `accessibilityLiveRegion="polite"`; iOS üçün eyni məlumat `announceForAccessibility` ilə. Vebdə `Escape` Sheet-i bağlayır (RN-web `Modal` `onRequestClose`).

## 12. Yalnız telefonda yoxlanır (veb build-də sübut olmur)

- Yeni APK açılır və `js_fatal` yoxdur; köhnə APK-da (modulsuz) skaner `scan-nomodule`, şəkil seçimi `avatarEdit.unavailable`, xatırlatma `reminderWeb` yolunu göstərir, tətbiq dayanmır (H6).
- Kamera icazəsi: ilk soruşma `prime` ekranından sonra gəlir; rədd + "bir daha soruşma" → `denied`, "Ayarları aç" sistem ayarını açır, qayıdanda icazə verilibsə skan başlayır.
- Real QR skanı: başqa telefonun `/qr` ekranı oxunur, profil açılır; çap olunmuş başqa QR `bad_qr` verir; telefon kamerası ilə `karyeram://u/<no>` deep link tətbiqi açır.
- `#ID` kopyalanır və başqa tətbiqə yapışdırılır; QR şəkli paylaşma pəncərəsi açılır.
- Şəkil seçmə və kəsmə (kvadrat), 512 px JPEG, yükləmədən sonra hər yerdə yeni şəkil.
- Seriya xatırlatması seçilmiş saatda gəlir; həmin gün sual həll olunubsa gəlmir; Android 13+ icazə soruşulur, rədd olunanda `notifyPrefs.denied` görünür.
- Şərh sahəsi klaviaturanın üstündə qalır (Android `behavior="padding"`, iOS), göndərmə düyməsi örtülmür.
- Bülletendə yuxarı çəkib yeniləmə, sonsuz sürüşmənin axıcılığı (100+ kart), TalkBack/VoiceOver-də təbrik düyməsinin vəziyyət elanı.
- Haptik: təbrikdə yüngül, QR uyğun/uyğunsuzda fərqli titrəmə.

## 13. Açıq qalanlar

1. **Tək hadisə marşrutu yoxdur** (`feed/get`). Bildirişdən açılan şərh ekranı hadisə bülletenin keşində deyilsə yalnız `comments.about(msShort)` göstərir; təbrik düyməsi orada olmur. Tam xülasə üçün kontrakta oxuma marşrutu lazımdır.
2. **İstifadəçi adının canlı unikallıq yoxlaması mümkün deyil:** yoxlama marşrutu yoxdur, `profile/search` dəqiqədə 10 limitlidir və bloklayanı "yoxdur" kimi qaytarır. Canlı yalnız format; `username_taken` saxlamada.
3. `scheduleStreakReminders` `Promise<void>` qaytarır: icazə rədd olunubsa UI bilmir. Müvəqqəti həll `native.ts` `notificationPermission()` (yalnız oxuma). Kontraktda funksiyanın `'granted' | 'denied' | 'unavailable'` qaytarması daha düzdür.
4. `app/profile.tsx` → `app/profile/index.tsx` köçürülməsi: expo-router-də `profile.tsx` ilə `profile/[no].tsx`-in yanaşı işləməsi yoxlanmayıb; köçürmə riski aradan qaldırır, marşrut eyni qalır.
5. `Stats.streak_current`-in serverdə artıq `streak_shown` (köhnə seriya 0) kimi qaytarıldığı fərz edilir (kontrakt bölmə 4 "oxunuşda"). Belə deyilsə UI `last_active_day` ilə özü hesablamalıdır.
6. Dəstək e-poçtu (kontrakt 13 #4) qərarlaşmayıb: `/account-delete` və Ayarlarda ünvan yoxdur, yalnız `delPage.contact` cümləsi. Play tələbi üçün ünvan lazımdır.
7. Girişsiz `karyeram://u/<no>` açılışı girişdən sonra profilə qayıtmır (`Gate` hədəfi saxlamır).
8. `qrcode` paketinin versiyası, `react-native-svg` `toDataURL`-in vebdə işləməsi, `expo-camera`-nın GitHub Pages-də (HTTPS) kamera açması yoxlanmayıb.
9. `pickAvatar`-ın xəta növləri kontraktda yoxdur: `ApiFailure` olmayan istənilən xəta "modul yoxdur" sayılır.
10. `friends/list`-də `incoming`/`outgoing` üçün `since`-in sorğu tarixi olduğu fərz edilir.
11. `errors` xəritəsinin köhnə hissəsi "siz" ilə yazılıb; yeni mətnlər "sən"-dir, ton qarışıq qalır (W2 #10).
12. Turu bitirmiş pilot istifadəçilər yeni "Bülleten" addımını görməyəcək; istənərsə `tour_done_at` sıfırlanmalıdır (server qərarı).
13. Admin moderasiya UI bu dalğada yoxdur (kontrakt); şikayətlərə baxış SQL/API ilədir.
14. Paket məlumatı Ayarlarda yalnız oxunan sətirdir (S1 "Paket profilin içində deyil"); sahib onu tamam istəmirsə sətir silinir.
