# Edge API

Ünvan: `POST {SUPABASE_URL}/functions/v1/api/<marşrut>`

- Başlıqlar: `Authorization: Bearer <istifadəçi JWT>`, `apikey: <anon açar>`, `Content-Type: application/json`, `x-app-version`.
- İstisna: girişsiz `public/*` marşrutları (aşağıda). Orada `Authorization: Bearer <anon açar>` gedir (şlüz `verify_jwt = true` ilə JWT formasını yoxlayır); funksiya bu tokeni istifadəçi kimi yoxlamır və istifadəçi ID-si yoxdur.
- Gövdə: JSON obyekt, ən çox 64 KB (istisnalar: `staff/library/add` 900 KB, `settings/avatar` 400 KB; `http.ts` `bodyLimitFor`). İstifadəçi ID-si **heç vaxt** gövdədən götürülmür (tokendən gəlir).
- Cavab: uğurda JSON; xətada `{ "error": "<kod>", "requestId": "<id>" }`. `x-request-id` başlığı loglarla əlaqə üçündür.
- Klient: `apps/app/src/lib/api.ts`. Xəta kodlarının Azərbaycan mətni: `apps/app/src/i18n/az.ts`.
- Mənbə: `supabase/functions/_shared/router.ts` (validasiya), `handlers.ts`, `live.ts`, `account.ts`.

## Marşrutlar

`device` sahəsi = tətbiqin cihaz ID-si (`[A-Za-z0-9_-]{8,128}`).

| Marşrut | Gövdə | Cavab | Qeyd |
| --- | --- | --- | --- |
| `account/consent` | `docs: string[1..5]`, `displayName?` | `{onboarded}` | Cari versiyalar qeyd olunur. Ad `settings/profile` ilə eyni yoxlamadan keçir (2026-12-08): `400 bad_name` (uzunluq, görünməz simvol), `name_reserved`, `name_mixed_script`, `bad_body`, `bad_clientId`, `bad_event`, `bad_liked`, `bad_comment`, `content_blocked` |
| `account/revoke` | `doc: marketing\|recording` | `{ok}` | Məcburi sənədlər geri götürülmür |
| `account/export` | — | şəxsi məlumat JSON | Cavab açarları daxil deyil |
| `account/delete` | `confirm: "SİL"` | `{ok}` | Şəxsi məlumat silinir, audit anonim qalır |
| `onboarding/complete` | `hooks: {goal: dq\|magistr\|both, dailyMinutes: 10\|20\|40, level: new\|some\|strong} \| null`, `diagnostic: {question, chosen: 0..5\|null, ms: 0..9 999 999}[≤10] \| null` | `{onboarding_done_at, diagnostic: DiagnosticSummary \| null}` | Razılıqdan sonra (`403 consent_required`); dayandırılmış hesab `403 suspended`. Bir tranzaksiya, idempotent: təkrar çağırış (istənilən gövdə ilə) ilk yazılanı qaytarır. Server cavabları özü yoxlayır; işarəsiz/dərc olunmamış sual, təkrar sual, 10-dan çox element, zədəli element `400 bad_diagnostic`; yanlış hook `400 bad_hooks`. Test sessiyası, cavab və SRS kartı yaratmır |
| `account/tour` | `done: boolean` | `{tour_done_at: ISO \| null}` | `true`: ilk tarix saxlanır; `false`: sıfırlanır ("Təkrar izlə") |
| `library/open` | `item` | mətn: `{kind, title, watermark, body}`; PDF: `{kind, title, watermark}` (fayl ünvanı yoxdur) | Pulsuz və ya abunə; audit; tələbəyə gündə 200 açılış |
| `library/pdf` | `item` | **`application/pdf` baytları** (JSON deyil) | Server faylı oxuyur, hər səhifəyə və metadataya `Karyeram Accademy - Telebe No N - tarix` yazır; ≤ 15 MB; şifrəli/pozuq PDF `422 pdf_unreadable`; audit |
| `staff/library/upload-url` | `subject` | `{path, token}` | Yol serverdə: `<fənn>/<uuid>.pdf`; birdəfəlik yükləmə tokeni |
| `staff/library/add` | `subject, title, kind: text\|pdf, free, body? (≤200 000), path?, bytes?` | `{id}` | Bu marşrut üçün gövdə limiti 900 KB |
| `staff/library/delete` | `item` | `{ok}` | Metadata, sonra fayl |
| `board` | `subject?` | `{since, minTotal, top[]: rank, name, score, total, me; me}` | Bu həftə; yalnız razılıq verənlər + özü |
| `account/board` | `show: boolean` | `{show}` | Lövhədə görünmə razılığı (defolt: yox) |
| `staff/codes` | `subject, count: 1..200, days: 1..730` | `{codes[], subject, days}` | Yalnız müəllim/admin; kodlar yalnız bu cavabda açıq görünür |
| `staff/analysis` | `subject` | `{items[]: questionId, stem, topic, n, p, discrimination, pointBiserial, distractors, flags}` | Yalnız müəllim/admin; tələbə kimliyi yoxdur; açar şübhəsi önə |
| `staff/codes/list` | `subject?` | `{codes[]: id, subject_id, days, state, ...}` | Açıq mətn kod yoxdur; müəllim öz kodlarını, admin hamısını görür |
| `staff/codes/revoke` | `code: uuid` | `{ok}` | İstifadə olunmuş kod ləğv olunmur; audit |
| `staff/diary` | `studentNo, kind: grade\|note, title, grade?, text?` | `{id, student_name}` | Tələbənin gündəliyinə yazılır |
| `staff/question/status` | `question, status: draft\|review\|published\|retired` | `{id, status, changed}` | Yalnız müəllim/admin; audit |
| `staff/question/diagnostic` | `question, on: boolean` | `{id, diagnostic, changed}` | Diaqnostika hovuzu. Yalnız müəllim/admin (MFA qaydası digər `staff/*` kimi); yalnız dərc olunmuş sual (`409 not_published`); fənn başına ən çox 20 (`409 diagnostic_pool_full`); işarəni götürmək həmişə olur; audit `question_diagnostic` |
| `client/event` | `kind: screenshot\|screen_recording`, `context?` | `{ok, recorded}` | Gündə 50; siqnaldır, sübut deyil |
| `device/claim` | `device` | `{replaced}` | Köhnə cihaz bağlanır, audit |
| `code/redeem` | `code` | `{subject_id, access_until}` | Saatda 10 yanlış cəhd |
| `session/start` | `device, subject, mode: topic\|mixed\|mistakes\|exam, topicIds?, size?: 10\|20\|30\|50\|100` | `{session_id, total}` | Bir aktiv sessiya |
| `question/next` | `device, session` | sual və ya `{done, time_up?}` | Gündəlik limit, sürət yoxlaması |
| `answer` | `device, session, question, chosen: 0..5\|null, ms, chars` | `{accepted, done, correct?, correct_display?, explanation?, option_explanations?, law_ref?, trap?}` | İmtahanda yalnız `accepted, done` |
| `session/finish` | `session` | nəticə (`already: true` təkrar çağırışda) + Dalğa 3: `milestones: Milestone[]` | İdempotent. `milestones` = bu sessiya ərzində qazanılan nailiyyətlər (`created_at` sessiyanın başlanğıcı ilə bitməsi arasında, `backfill = false`), təkrar çağırışda da; köhnə klient sahəni nəzərə almır. Gündəliyə və `test_sessions.result`-a yazılmır |
| `session/review` | `session` | `{watermark, items[]}` | Yalnız bitmiş sessiya, görülmüş suallar |
| `progress` | yoxdur | `{topics[]: topic_id, subject_id, open, total, seen, correct, due}` | Yalnız saylar; tələbə tokendən götürülür |
| `question/report` | `question, reason: wrong_answer\|typo\|unclear\|outdated\|other, note?` | `{ok}` | Yalnız tələbəyə göstərilmiş sual; gündə 30; təkrar göndəriş əvvəlkini yeniləyir |
| `staff/reports` | `subject?` | `{reports[]: question_id, subject_id, topic, stem, count, last_at, reasons[], notes[]}` | Yalnız müəllim/admin; açıq bildirişlər |
| `staff/reports/resolve` | `question, status: fixed\|rejected` | `{resolved}` | Yalnız müəllim/admin; audit |
| `live/create` | `venue, title, startsAt, endsAt, access, subject?, description?` | `{session_id}` | Məkan sahibi müəllim və ya admin; ≤ 12 saat |
| `live/join` | `session` | `{url, token, role, seat, title, state, canPublish, canPublishScreen, chatEnabled, onlyHostAudio}` | 15 dəq əvvəldən; tutum |
| `live/leave` | `session` | `{ok}` | |
| `live/hand/raise`, `live/hand/lower` | `session` | `{position}` / `{ok}` | Host əl qaldırmır |
| `live/hands` | `session` | `{hands[]}` | Yalnız host |
| `live/role` | `session, target, role: speaker\|audience\|cohost` | `{role, canPublish}` | Köməkçini yalnız əsas host təyin edir |
| `live/settings` | `session, onlyHostAudio?, chatEnabled?` | `{onlyHostAudio, chatEnabled, silenced}` | Rejim açılanda danışanlar susdurulur |
| `live/ban` | `session, target` | `{ok}` | Otaqdan çıxarılır |
| `live/state` | `session, state: live\|ended\|cancelled` | `{state, room: closed\|pending\|skipped}` | Bitəndə LiveKit otağı silinir |
| `live/chat` | `session, body: 1..500` | `{id}` | 10 saniyədə 5 mesaj |
| `live/attendance` | `session` | `{rows[]}` | Yalnız host |
| `admin/users/find` | `query: 1..120` | `{users[]: id, student_no, display_name, role, suspended_until, suspension_reason, email (maskalı), phone (maskalı)}` | Yalnız admin; tələbə №, telefonun son ≥5 rəqəmi, dəqiq e-poçt və ya ad parçası; ən çox 20 |
| `admin/users/suspend` | `user, hours: 1..87600, reason: 3..300` | `{ok, until, authBan}` | DB + GoTrue qadağası; adminə və özünə tətbiq olunmur; audit |
| `admin/users/unsuspend` | `user` | `{ok, authBan}` | Audit |
| `admin/users/role` | `user, role: student\|teacher` | `{ok, unchanged?}` | Admin təyinatı yalnız DB sahibi tərəfindən |
| `admin/audit` | `kind?, user?, before?` | `{events[]: id, at, kind, detail, student_no, display_name}` | 50-lik səhifə, `before` = son görülən id |
| `admin/config` | `minVersion?, maintenance?, message?, staffMfaRequired?` | `{min_version, maintenance, message, staff_mfa_required}` | Texniki iş, minimum klient versiyası, müəllimlər üçün məcburi MFA; audit |

### Girişsiz marşrutlar (`public/*`, ADR 0011)

Qeydiyyatdan əvvəlki mini səviyyə testi üçün. Yalnız `questions.diagnostic = true` və dərc olunmuş suallar (fənn başına ≤ 20, müəllim seçir); bankın qalanı ADR 0003 ilə bağlı qalır. Gövdə ≤ 4 KB.

| Marşrut | Gövdə | Cavab | Qeyd |
| --- | --- | --- | --- |
| `public/diagnostic` | yoxdur | `{items[]: question, subject, subject_name, stem, options}` | Hovuzu olan hər fəndən təsadüfi 1 sual. Cavab açarı və izah **yoxdur** |
| `public/diagnostic/answer` | `question: uuid, chosen: 0..5 \| null` | `{correct, correct_index, explanation: string \| null}` | Hovuzda olmayan, dərc olunmamış və ya mövcud olmayan sual eyni `404 not_found`. Variant sayından kənar `chosen`: `400 bad_chosen`. Heç nə yazılmır |

- **Variant sırası:** saxlanmış (kanonik) sıra, `correct_index = answer_index`. Sessiyalardakı gizli permutasiya burada yoxdur: hovuz bilərəkdən açıqdır və iki marşrut, eləcə də `onboarding/complete`, eyni indeksləri işlədir.
- **IP limiti:** hər iki marşrut birlikdə mənbə üzrə dəqiqədə 10, gündə 100 (UTC sabit pəncərələri; rədd olunan sorğu da sayılır) → `429 rate_limited`. Mənbə: qlobal IPv4 ünvanı və ya qlobal IPv6-nın **/64** şəbəkəsi. Gündə 20 000-dən çox yeni mənbə görünsə yeniləri də `429 rate_limited` alır (cədvəlin sərt həddi; klient müqaviləsi bu halı ayırmır, ona görə ayrıca kod yoxdur; server jurnalında `rate_capacity`, admin audit jurnalında `public_rate_capacity`). Xam IP saxlanmır: açar `HMAC-SHA256(RATE_LIMIT_SALT, "YYYY-MM-DD|mənbə")` (sirr sabit, tarix dəyişir). `RATE_LIMIT_SALT` məcburidir: yoxdursa və ya 32 simvoldan qısadırsa `503 diagnostic_not_configured`. **IP mənbəyi** (konfiqurasiya ilə seçilən TƏK başlıq, kaskad yoxdur): `CLIENT_IP_HEADER` verilibsə yalnız o; əks halda `TRUSTED_PROXY_HOPS` = N > 0 verilibsə yalnız `x-forwarded-for`-un sağdan N-ci elementi (`cf-connecting-ip` nəzərə alınmır); defoltda yalnız `cf-connecting-ip`. Seçilmiş başlıq yoxdursa və ya dəyəri zədəli, siyahı və ya qlobal olmayan ünvandırsa (RFC 1918, loopback, link-local, CGNAT, unique-local, sənədləşdirmə, multicast) başqa başlığa keçilmir: `503 ip_unavailable`. `ip:port`, `[IPv6]:port`, IPv4-mapped IPv6 tanınır. Limit funksiyası xəta verərsə sorğu keçir və `rate_limiter_error` jurnala yazılır (fail-open).
- **Ümumi yoxlamalar:** texniki iş (`503`) və minimum versiya (`426`) bu marşrutlara da tətbiq olunur; JWT və MFA yoxlamaları yoxdur. CORS eyni `APP_ORIGINS` siyahısıdır.

### Ayarlar (Dalğa 3, T9; CONTRACTS-WAVE-3 5.3)

Mənbə: `_shared/settings.ts`, RPC-lər `20261209000001_social_profile.sql`. Qaydalar DB-dədir; yazılarda `_actor_ok` (`no_profile` 404, `suspended` 403, `consent_required` 403). Cavabdakı `avatar_path` Edge-də `avatar_url`-a çevrilir (`_shared/social.ts` `withAvatarUrls`): klient yolu görmür.

`Settings` = `{ no, display_name, username, username_next_change_at, avatar_url, is_private, show_in_feed, show_on_board, notify: { likes, comments, friend_requests, streak_reminder, reminder_hour }, premium, role }`.

| Marşrut | Gövdə | Cavab | Xəta / qeyd |
| --- | --- | --- | --- |
| `settings/get` | — | `Settings` | Oxuma (dayandırılmış da oxuyur) |
| `settings/profile` | `displayName?: str 2..80`, `username?: str 3..20 \| null` | `Settings` | `username` açarı yoxdursa toxunulmur, `null` = sil. Server kiçik hərfə çevirir (`Ali` → `ali`). `400 bad_displayName`, `400 name_reserved` (tələbə adında karyeram/admin/moderator), `400 content_blocked` (termin və ya keçid), `400 bad_username`, `400 username_reserved` (qadağan siyahı, alt sətir, termin, başqasının 30 günlük saxlaması), `409 username_taken`, `429 username_cooldown` (14 gün), `429 rate_limited` (ad: dəqiqədə 3, gündə 5). Eyni dəyər dəyişiklik deyil. Bir çağırışda ad və istifadəçi adı atomikdir. Təkrar edilmir |
| `settings/privacy` | `isPrivate?`, `showInFeed?: boolean` | `Settings` | Yoxdursa dəyişmir; idempotent |
| `settings/notify` | `likes?`, `comments?`, `friendRequests?`, `streakReminder?: boolean`, `reminderHour?: int 0..23` | `Settings` | Birləşdirmə (yalnız verilənlər dəyişir); `400 bad_<sahə>`; idempotent |
| `settings/avatar` | `image: str` (ciddi base64 JPEG, deşifrədən sonra ≤ 256 KB) | `{ avatar_url }` | `400 bad_image` (JPEG deyil, pozuq, ölçü 128..1024 deyil, nisbət > 1.1), `413 too_large`, `429 rate_limited` (dəqiqədə 2, gündə 10). Server APPn (EXIF, GPS, XMP, ICC, miniatür) və COM seqmentlərini atır, `a/<təsadüfi uuid>.jpg` adı ilə ictimai `avatars` bucket-inə yazır (`x-upsert: false`), köhnə faylı silir. Təkrar edilmir |
| `settings/avatar/remove` | — | `{ avatar_url: null }` | Idempotent; köhnə fayl silinir (uğursuzluq yalnız jurnal) |
| `account/security` | — | `{ has_password, email, phone }` | E-poçt və telefon maskalı (`ay***@x.az`, `+99450*****67`); parol heşi heç vaxt qaytarılmır |

- **İstifadəçi adı qaydası:** `^[a-z0-9][a-z0-9._]{1,18}[a-z0-9]$`, ən azı bir hərf, ardıcıl iki `.`/`_` yox. İlk təyin limitsizdir; sonra hər təyin 14 gündə bir. Silmə həmişə mümkündür, amma tarixi yeniləyir ("sil + yenisini qoy" limitdən yan keçmir). Köhnə ad 30 gün başqasına verilmir (sahibi geri ala bilər). `username_next_change_at` = son dəyişmə + 14 gün (keçibsə `null`).
- **Parol (H4, ADR 0012):** Edge marşrutu yoxdur; Supabase Auth çağırışları (`reauthenticate` → `updateUser({ password, nonce })`, `signInWithPassword`). Auth xəta kodları (`weak_password`, `same_password`, `reauthentication_not_valid`, `invalid_credentials`) GoTrue-dandır.

### Profil və statistika (Dalğa 3, S2)

| Marşrut | Gövdə | Cavab | Xəta / qeyd |
| --- | --- | --- | --- |
| `profile/get` | `no?: int 1..9 999 999 999` (yoxdursa özü) | `ProfileView` | S3-dən başqasının profili 5.4 matrisi ilə (aşağıda). Baxan tokendən; UUID cavabda yoxdur, kartda `avatar_url` |

- `ProfileView` = `{ relation, card: UserCard, full, stats: Stats | null, milestones: Milestone[] | null, friends_count: number | null, friends_since: string | null }`.
- `UserCard` = `{ no, name, username, avatar_url, premium, role: 'teacher' | 'admin' | null, private }`; `name` boşdursa `Tələbə <no>`.
- `Stats` = `{ answered_total, correct_total (yalnız özünə rəqəm), study_minutes = floor(study_ms / 60000), konspekt_opened, tests_finished, active_days, streak_current, streak_longest, last_active_day }`. `streak_current` oxunuşda: `last_active_day` dünəndən köhnədirsə `0`.
- `Milestone` = `{ id, kind: 'solved' | 'streak' | 'exam' | 'topic_done', scope, level, payload, at }`. Payload: `solved {total}`, `streak {days}`, `exam {subject, subject_name, percent, total}`, `topic_done {topic_name, subject_name, total}`. Profildə bütün öz nailiyyətləri (geriyə doldurulanlar daxil), ən yenidən.

### Dostluq, axtarış, blok, bildiriş (Dalğa 3, S3; CONTRACTS-WAVE-3 5.3 "T8", 5.4)

Başqa istifadəçi yalnız `no` (tələbə nömrəsi, tam ədəd `1..9 999 999 999`) ilə; UUID nə qəbul olunur, nə qaytarılır (DB testi 21 bütün cavabları yoxlayır). Aktor həmişə tokendən. Yazılar (`friend/*`, `block`) `_actor_ok`: dayandırılmış → `403 suspended`, razılıqsız → `403 consent_required`. Başqasını oxumaq (`profile/get` başqası, `profile/search`) baxanın razılığını tələb edir; DB dayandırması oxumağı bağlamır.

| Marşrut | Gövdə | Cavab | Xəta / qeyd |
| --- | --- | --- | --- |
| `profile/get` | `no?` | `ProfileView` | `404 not_found` (yoxdur / məni bloklayıb / razılıqsız: eyni cavab), `429 rate_limited` (başqası: dəqiqədə 20, gündə 500; olmayan nömrə də sayılır). Özünə limit yoxdur |
| `profile/search` | `q: str 1..32` | `{ result: (UserCard & { relation }) \| null }` | `400 bad_q` (limitə sayılmır), `429 rate_limited` (dəqiqədə 10, gündə 200). Trim, öndəki `#`/`@` atılır, kiçik hərf; `^[1-9]\d{0,9}$` → dəqiq nömrə, istifadəçi adı formatı → dəqiq ad; prefiks yoxdur |
| `friend/request` | `no` | `{ relation }` | `400 self_target`, `404 not_found`, `409 unblock_first`, `409 friend_limit` (1000), `429 pending_limit` (100 cavabsız), `429 request_cooldown` (rədddən 30 gün), `429 rate_limited`. İdempotent; qarşı tərəfin sorğusu varsa qəbul edir (`friend`) |
| `friend/cancel` | `no` | `{ relation }` | `404 not_found`. İdempotent; alanın bildirişi silinir. Cavab həqiqi münasibətdir: adətən `none`; qarşı tərəf ondan əvvəl qəbul edibsə `friend` |
| `friend/respond` | `no, accept: boolean` | `{ relation }` | `404 not_found` (gələn sorğu yoxdur: ləğv/rədd olunub, öz sorğum). Rədd → `none` (göndərən 30 gün `request_cooldown`). Avtomatik təkrar edilmir |
| `friend/remove` | `no` | `{ relation }` | `404 not_found` (istifadəçi yoxdur). İdempotent; cavab həqiqi münasibətdir (dost deyildisə dəyişmir) |
| `friends/list` | `kind: friends\|incoming\|outgoing`, `cursor?: str ≤ 40` | `FriendPage` | `400 bad_kind`, `400 bad_cursor`. 50-lik, `since desc, no desc` (dostda qəbul, sorğuda göndərilmə vaxtı); kursor açar dəstlidir (yeni sətir növbəti səhifəni dəyişmir); yalnız öz siyahım |
| `block` | `no, blocked: boolean` | `{ blocked }` | `400 self_target`, `404 not_found` (məni bloklayan da), `429 rate_limited` (dəqiqədə 10, gündə 50, hər çağırış). Blok: dostluq/sorğu və iki tərəf arasındakı bildirişlər silinir; blokdan çıxmaq dostluğu bərpa etmir |
| `blocks/list` | — | `{ items: UserCard[] }` | ən çox 500, qısa adla |
| `notifications/list` | `before?: int` | `NotificationPage` | 30-luq, `id desc`; `unread` = oxunmamış say; razılıqsız aktorunku göstərilmir; `preview` S4-də (`comment`) |
| `notifications/read` | `upTo?: int` | `{ unread }` | `upTo` yoxdursa hamısı (`unread: 0`), varsa `id ≤ upTo`, cavabda qalan say. İdempotent |
| `social/summary` | — | `{ unread, incoming }` | tab nişanı |

- Görünmə (5.4): özü → hamısı (`correct_total` daxil, gizlədilmiş nailiyyət də); dost → `full`, `correct_total: null`, `friends_count`, `friends_since`; dost deyil, açıq profil → `full`, statistika, `friends_since: null`; dost deyil, qapalı → `full: false`, qısa ad (`Aysel M.`), `private: true`, `stats/milestones/friends_count: null` (onun sənə gözləyən sorğusu varsa ad tam, statistika yenə yox); bloklamısan → `blocked_by_me`, qısa ad, hamısı `null`. Başqasına moderasiya ilə gizlədilmiş nailiyyət göstərilmir.
- Dost siyahısı başqasına heç vaxt verilmir (yalnız say). Razılığını geri götürmüş istifadəçi hər yerdə (profil, axtarış, siyahı, say, bildiriş) "yoxdur" sayılır.
- Bildiriş yalnız serverin öz RPC-lərindən yaranır (`friend_request`, `friend_accept`; S4: `like`, `comment`); alanın `notify` ayarı (`friend_requests` hər iki dostluq bildirişini idarə edir) və blok yoxlanır; eyni aktorun dostluq sorğusu bildirişi bir dənədir.

### Bülleten, like, şərh (Dalğa 3, S4; CONTRACTS-WAVE-3 5.3 "T7", 5.4)

Yazılar (`feed/like`, `feed/comment`) `_actor_ok`: `403 suspended` / `consent_required`; oxuma baxanın razılığını tələb edir. Görünməyən hadisə (dost deyil, `show_in_feed = false`, moderasiya ilə gizli, geriyə doldurulmuş, bloklu cüt, olmayan və ya təxmin edilmiş id) hər yerdə eyni `404 not_found`.

| Marşrut | Gövdə | Cavab | Xəta / qeyd |
| --- | --- | --- | --- |
| `feed/list` | `before?: int` | `{ items: FeedItem[], next: number \| null }` | 20-lik, `id desc`; dostlar (`show_in_feed`, razılıq) ∪ özü; `backfill` və gizlədilmiş yox; `next` yalnız növbəti görünən hadisə varsa (gizli hadisələr `next`-i açmır); açar dəstli: yeni hadisə sonrakı səhifəni dəyişmir |
| `feed/like` | `event: int, liked: boolean` | `{ event, liked, like_count }` | İstənilən vəziyyət (toggle yox), idempotent; `like_count` həqiqidir. `400 self_target` (öz hadisəsi), `404 not_found`, `429 rate_limited` (dəqiqədə 60, gündə 1000; görünməyən id cəhdləri də sayılır). Yeni like → sahibinə bildiriş (oxunmamış bir sətir, `count` artır) |
| `feed/comments` | `event: int, before?: int` | `{ items: Comment[], next }` | 30-luq, ən yenidən; gizlədilmiş, razılıqsız və baxanla arasında blok olan müəllifin şərhləri süzülür; müəllif kartı `_card` ilə (qapalı və dost deyilsə qısa ad) |
| `feed/comment` | `event: int, body: str 1..300, clientId: uuid` | `Comment` | `400 bad_body` (trim, 1..300 Unicode simvolu: kod nöqtəsi), `400 bad_clientId`, `400 link_not_allowed`, `400 content_blocked`, `404 not_found`, `429 rate_limited` (dəqiqədə 5, gündə 200). Eyni `clientId` → eyni şərh (200), limit yenidən sayılmır. Öz hadisəsinə yazmaq olar (bildiriş yox) |
| `feed/comment/delete` | `comment: int` | `{ deleted: true }` | Yalnız müəllif: başqasının şərhi (hadisə sahibi də) `403 forbidden`; olmayan şərh `{ deleted: true }`. Sərt silmə; şərhin bildirişi də silinir. Dayandırılmış hesab da öz şərhini silə bilər |

- `FeedItem` = `{ id, kind, level, payload, created_at, actor: UserCard & { me }, like_count, liked_by_me, comment_count }`; `Comment` = `{ id, author: UserCard, body, created_at, mine }` (`clientId` geri qaytarılmır).
- Bildiriş `comment` üçün `preview` = şərhin ilk 80 simvolu. Blok iki tərəfin bir-birinin hadisələrinə like və şərhlərini silir.

### Profil JSON sahələri (Dalğa 2)

- `profiles.study_prefs` = `GuestHooks`: `{ "goal": "dq" | "magistr" | "both", "dailyMinutes": 10 | 20 | 40, "level": "new" | "some" | "strong" }` (yalnız bu üç açar).
- `profiles.diagnostic_result` = `DiagnosticSummary`: `{ "total": number, "correct": number, "bySubject": [{ "subject": string, "correct": boolean }] }` (`bySubject` göndərilən cavabların sırası ilə, hər cavab bir element). `onboarding/complete` cavabındakı `diagnostic` ilə eynidir.
- Hər ikisi atlanıbsa `null`; yalnız `complete_onboarding` RPC yazır.

### Hər sorğuda ümumi yoxlamalar (marşrutdan əvvəl)

1. **Texniki iş rejimi** (`app_config.maintenance`): `503 maintenance` (+ `message`). İstisna: `admin/*`, `account/export`, `account/delete`.
2. **Minimum versiya**: klient `x-app-version` başlığı göndərir (app.json `version`). `app_config.min_version`-dan köhnədirsə və ya başlıq yoxdursa `426 upgrade_required`. İstisna: `account/export`, `account/delete`.
3. **JWT**: GoTrue `/auth/v1/user` (silinmiş, çıxış etmiş və ya **qadağan olunmuş** istifadəçi `401`).
4. **MFA** (aal JWT claim-dən): `admin/*` həmişə `aal2`; `staff/*` və `live/create` — `app_config.staff_mfa_required` **defolt açıqdır** (fail-closed): istifadəçi TOTP qoşubsa və ya məcburiyyət açıqdırsa `aal2`. Yalnız admin açıq şəkildə söndürə bilər. Əks halda `403 mfa_required`.
5. `public/*` marşrutları 1–2-dən sonra ayrılır: 3–4 onlara tətbiq olunmur, əvəzinə IP limiti var (yuxarıda).
6. Konfiqurasiya izolyatda 30 saniyə keşlənir; oxuna bilməsə son məlum dəyər saxlanılır, o da yoxdursa `staffMfaRequired: true` (fail-closed), qalan sahələr açıq defoltla.

## Xəta kodları və HTTP statusu

| Status | Kodlar |
| --- | --- |
| 400 | `bad_*` (Dalğa 2: `bad_hooks`, `bad_diagnostic`, `bad_chosen`, `bad_question`, `bad_done`, `bad_on`; Dalğa 3: `bad_username`, `bad_displayName`, `bad_image`, `bad_notify`), Dalğa 3: `username_reserved`, `name_reserved`, `content_blocked`, `link_not_allowed`, `self_target`, `bad_q`, `bad_cursor`, `bad_kind`, `bad_no`, `name_mixed_script`, `invalid_code`, `not_viewed`, `not_finished`, `bad_json`, `confirm_required` və s. |
| 401 | `unauthorized` (token yoxdur və ya etibarsızdır) |
| 403 | `forbidden`, `suspended`, `device_not_active`, `banned`, `consent_required`, `self` (admin özünə), `mfa_required` |
| 404 | `not_found`, `no_profile`, `no_questions`, `no_mistakes`, `no_venue` |
| 405 | `method` |
| 409 | `session_closed`, `out_of_order`, `full`, `too_early`, `code_used`, `bad_transition`, `time_up`, `not_published`, `diagnostic_pool_full`, Dalğa 3: `username_taken`, `unblock_first`, `friend_limit` |
| 426 | `upgrade_required` |
| 413 | `too_large` |
| 422 | `pdf_unreadable` |
| 429 | `daily_limit`, `rate_limited`, `too_many_attempts`, Dalğa 3: `username_cooldown`, `pending_limit`, `request_cooldown` |
| 500 | `internal` (detal yalnız server logunda) |
| 502 | `live_partial_failure` |
| 503 | `live_not_configured`, `maintenance`, `diagnostic_not_configured`, `ip_unavailable` (yalnız `public/*`; klient bunları təkrar etmir) |

## Webhook

`POST {SUPABASE_URL}/functions/v1/livekit-webhook` — LiveKit tərəfindən. JWT doğrulaması söndürülüb (`verify_jwt=false`), əvəzinə LiveKit imzası yoxlanır: `iss = API key`, gövdənin sha256-sı, `createdAt` ≤ 300 san. Hadisə ID-si ilə idempotentdir. Uğursuz emalda 500 qaytarır ki, LiveKit təkrar göndərsin.

## Birbaşa (RLS ilə) oxunan cədvəllər

Tətbiq bunları Supabase klienti ilə oxuyur: `subjects`, `topics`, `profiles` (özü; Dalğa 2-dən `onboarding_done_at`, `tour_done_at`, `study_prefs`, `diagnostic_result` də), `app_config` (girişsiz də; `store_enabled` daxil), `enrollments` (özü), `diary_entries` (özü), `consents` (özü), `legal_documents`, `venues`, `live_sessions` (icazəli olanlar), `live_participants`, `live_chat` (iştirakçılar), `live_hands` (özü və ya host), `test_sessions` (yalnız öz sətirləri və yalnız açıq sütunlar: `id, student_id, mode, subject_id, cursor, state, time_limit_s, started_at, finished_at, result, total`). `questions` tələbə üçün bağlıdır; `answers` klientə tam bağlıdır (baxış yalnız `session/review` RPC ilə); `test_sessions.seed` və `question_ids` sütun-səviyyəli GRANT ilə bağlıdır — sessiya uzunluğu üçün `total` oxunur.
