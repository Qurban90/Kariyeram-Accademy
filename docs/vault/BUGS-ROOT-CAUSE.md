---
status: active
phase: 1
owner: orchestrator
updated: 2026-12-07
---

# Dalğa 1 xətalarının kök səbəbləri

Əlaqəli: [[PLAN-WAVE-1]], [[AGENT_STATE]], [[DECISIONS]].

## T3 · İnformatikada dərslər görünmür `#p0` (səbəb təsdiqlənib)

**Kök səbəb: kod xətası deyil, məzmun yüklənməyib.** Konspekt şkafı (`library_items`) istehsal bazasında bütün fənlər üçün boşdur.

Sübut (istehsal bazası, yalnız oxuma, yalnız saylar, 2026-12-07; əmr: `npx supabase db query --remote=<ref> --read-only -f t3.sql`):

| Sorğu | Nəticə |
| --- | --- |
| Fənlər | `az-dili`, `qanun`, `informatika`, `mentiq`, `dunyagorusu` |
| Mövzu və dərc olunmuş sual | `informatika`: 1 mövzu, 39 sual. `qanun`: 20 mövzu, 2 181 sual. Qalan üç fənn: 0 mövzu |
| `library_items` sətirləri | **0** (heç bir fənn üçün) |
| Gövdəsiz mətn konspekti | 0 |
| `app_config.free_access` | `true` |
| Son migrasiya | `20261201000001` (repo ilə eyni) |

Kod yolu:
- Fənn otağının "Öyrən" bölməsi yalnız `library_items where subject_id = <fənn>` oxuyur: `apps/app/src/lib/queries.ts:111-118`.
- Siyahı boşdursa otaq birbaşa "Özünü yoxla" bölməsində açılır (`apps/app/src/room/RoomPanel.tsx:40`), yəni tələbə dərs bölməsini görmür. Boş vəziyyət mövcuddur (`RoomPanel.tsx:80`, mətn `az.ts:221` "Bu fənnin dərsləri hazırlanır"), amma yalnız "Öyrən"ə əl ilə keçəndə görünür.
- "Özünü yoxla"da mövzu siyahısı boş olanda (Azərbaycan dili, Məntiq, Dünyagörüşü) boş vəziyyət yoxdur (`RoomPanel.tsx:158-170`).
- RLS oxumağa icazə verir (`20261104000011_library.sql:25`), fənn kodu düzdür (`supabase/prod/base.sql:6`).

Rədd edilən fərziyyələr: yanlış fənn kodu ilə yüklənmə (cədvəl tam boşdur), `free = false` PDF (sətir yoxdur), dərc olunmamış suallar (0 dərc olunmamış), RLS (siyasət icazə verir).

Niyə İnformatikada hiss olunur: Qanunvericilikdə 20 mövzu göründüyü üçün otaq dolu görünür; İnformatikada isə 1 mövzu və 0 konspekt var.

Düzəliş istiqaməti (missiyanın ikinci yolu): səliqəli boş vəziyyət + məzmun yükləmə mexanizmi. Real konspektin yüklənməsi sahibin qərarıdır ([[DECISIONS#Q7]]).

**Nəticə (2026-12-07):** yuxarıdakı cədvəl düzəlişdən əvvəlki vəziyyətdir. Sahibin icazəsi ilə İnformatikanın 16 konspekt PDF-i yükləndi (`npm run import:library`: fayllar → sınaq → real yazı). Bazadan yoxlanıb: `library_items` 16 sətir (`informatika`, `pdf`, `free = true`), hər sətrin `bytes` dəyəri saxlanan faylın ölçüsü ilə eynidir, 16 `library_add` audit sətri. Təkrar işə salma heç nə dəyişmir (16 "artıq var"). Tətbiqdə açılması sahibin hesabı ilə yoxlanmayıb. Fənn otağında boş və xəta vəziyyətləri düzəldilib (`RoomPanel.tsx`, `src/room/roomState.ts`).

## T1 · Qeydiyyat ekranında klaviatura inputları örtür `#p0` (ilkin səbəb, cihazda təsdiqlənməyib)

Koddan görünən səbəb (`apps/app/app/sign-in.tsx:93-126`, `apps/app/src/components/ui.tsx:25-60`):
- `KeyboardAvoidingView` `ScrollView`-un **içindədir** və `behavior` yalnız iOS-da verilir; `keyboardVerticalOffset` yoxdur.
- Android-də `behavior` təyin olunmayıb, `app.json`-da `softwareKeyboardLayoutMode` yoxdur; Expo SDK 58-də Android edge-to-edge olduğu üçün pəncərə klaviaturaya görə kiçilmir. Nəticədə Android-də heç nə yerini dəyişmir.
- Forma `justifyContent: 'flex-end'` ilə aşağıya bərkidilib (`sign-in.tsx:100`): sahələr və düymə məhz klaviaturanın çıxdığı zonadadır.
- `onboarding.tsx` (ad sahəsi) və `Mfa.tsx`-də ümumiyyətlə klaviatura idarəsi yoxdur.

Status: statik analizdir. `CLAUDE.md`-nin "təkrarlanmamalı səhvlər" qaydasına görə kök səbəb kimi yalnız sahibin telefonundakı yoxlamadan sonra bağlanır.

## T2 · Aktiv testdə su nişanı diqqəti yayındırır `#p0` (səbəb aydındır)

- Su nişanı kök layoutda deyil, ekran-ekran qoyulub: `app/test/[session].tsx:241`, `app/result/[session].tsx:81`, `app/library/[id].tsx:40`. Komponent: `src/components/Watermark.tsx:10-34` (12 dönmüş sətir, `№ <tələbə nömrəsi>`).
- Aktiv test ekranı yalnız `test/[session].tsx`-dir (mövzu, qarışıq, səhvlər, sınaq).
- Veb E2E hazırda test ekranında su nişanının **olmasını** yoxlayır (`tests/e2e/web.e2e.mjs:369`): düzəlişlə birlikdə dəyişməlidir.
- Təhlükəsizlik qeydi: su nişanı sual bankının ekrandan çəkilməsinə qarşı tədbirdir (risk R-01, `docs/SECURITY.md`). Onu test ekranından çıxarmaq sahibin şüurlu qərarıdır ([[DECISIONS#D-02]]).
