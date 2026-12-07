---
status: active
phase: 1
owner: orchestrator
updated: 2026-12-07
---

# Dalğa 1 icra planı (T1, T2, T3)

> **İşçilər üçün:** tapşırıqlar `superpowers:subagent-driven-development` ilə, addım-addım icra olunur. Addımlar `- [ ]` ilə izlənir. Xəta düzəlişlərində `superpowers:systematic-debugging`.

**Məqsəd:** Üç kritik problemi sıfır reqressiya ilə bağlamaq: qeydiyyatda klaviatura, aktiv testdə su nişanı, İnformatikada boş dərs bölməsi.

**Yanaşma:** Yalnız klient dəyişiklikləri və bir yükləmə skripti; server sxemi və marşrutlar dəyişmir. Kök səbəblər [[BUGS-ROOT-CAUSE]]-da, qərarlar [[DECISIONS]] D-01, D-02, Q7-də.

**Stack:** Expo ~58.0.23, React Native 0.88.1, TypeScript strict, Vitest, veb E2E skripti (`tests/e2e/web.e2e.mjs`).

**Spesifikasiya:** sahibin missiya sənədi (Dalğa 1) + [[CONTRACTS#Dalğa 1]].

## Ümumi məhdudiyyətlər

- Yeni native kitabxana əlavə olunmur (D-01).
- Mövcud `testID`-lər dəyişmir; yeni interaktiv elementə `testID`, `accessibilityRole`, etiket, ən azı 44 px.
- Bütün mətnlər `apps/app/src/i18n/az.ts`-də; sabit hex yox (`usePalette()`), `Text` yalnız `src/components/Text.tsx`-dən.
- 3D kodu (`src/school3d/**`) ekran faylına statik `import` olunmur.
- Fayl sahibliyi: [[AGENT_STATE#Fayl sahibliyi]]. Commit-lər kiçik, Azərbaycan dilində, lokal.
- Hər tapşırığın sonunda: `npm run typecheck` (çıxış 0) və `npm test` (151+ keçir).

## Review diqqəti

1. Kiçik Android ekranında (hündürlük ≤ 640) klaviatura açıq ikən OTP sahəsi və "Təsdiqlə" düyməsi birlikdə sığmalıdır; sığmırsa sürüşmə ilə çatmaq olmalıdır.
2. Vebdə (klaviatura yoxdur) giriş ekranının düzülüşü dəyişməməlidir: forma əvvəlki kimi aşağıda.
3. Test bitib nəticə ekranına keçəndə su nişanı yenidən görünməlidir; sınaq imtahanı rejimində də test ekranında olmamalıdır.
4. Kitabxana sorğusu xəta verəndə (şəbəkə) "boş" yox, xəta vəziyyəti göstərilməlidir: boş vəziyyət yalnız uğurlu boş cavabda.
5. Mövzusu olmayan fənn otağında (Azərbaycan dili) "Başla" düyməsi işləməyən vəziyyətdə qalmamalıdır.

---

### Task 1 (T1): Klaviatura giriş sahələrini örtmür · Worker B

**Fayllar:**
- Dəyiş: `apps/app/src/components/ui.tsx` (`Screen`, sətir 25-60)
- Dəyiş: `apps/app/app/sign-in.tsx` (sətir 93-126), `apps/app/app/onboarding.tsx` (sətir 44-45)
- Test: `apps/app/src/lib/keyboard.test.ts` (yeni, saf funksiya üçün)

**İnterfeys:**
- Verir: `Screen` üçün yeni ixtiyari prop `keyboard?: boolean`. `true` olanda: `KeyboardAvoidingView` `ScrollView`-u **əhatə edir** (içində deyil), hər iki platformada `behavior="padding"`, `ScrollView`-da `keyboardShouldPersistTaps="handled"` qalır, fokuslanan sahə görünən zonaya sürüşdürülür.
- Verir: `apps/app/src/lib/keyboard.ts` → `scrollTargetY(fieldY: number, fieldH: number, viewportH: number, keyboardH: number, margin = 16): number | null` (sahə görünürsə `null`, əks halda lazımi sürüşmə mövqeyi).

- [ ] `keyboard.test.ts`: sahə klaviaturanın üstündədirsə `null`; altında qalırsa `fieldY + fieldH + margin - (viewportH - keyboardH)`; mənfi nəticə `0`-a sıxılır.
- [ ] Testin düşdüyünü gör (`npm test -- keyboard`), sonra `scrollTargetY`-ni yaz, keçdiyini gör.
- [ ] `Screen`-ə `keyboard` rejimini əlavə et; `sign-in.tsx` və `onboarding.tsx` onu işlədir; `sign-in.tsx`-dəki daxili `KeyboardAvoidingView` çıxarılır. Forma `flexGrow: 1` + `justifyContent: 'flex-end'` ilə vebdə əvvəlki yerində qalır.
- [ ] Rəsmi sənədlə təsdiqlə (Expo "Keyboard handling", SDK 58): Android edge-to-edge-də `behavior="padding"`; `softwareKeyboardLayoutMode: "pan"` ilə birlikdə işlədilmir.
- [ ] `npm run typecheck`, `npm test`.
- [ ] `npm run export:web -w apps/app`; daxili brauzerdə 390×844 və 360×640: giriş ekranı açılır, `send-code` görünür, konsolda xəta yoxdur.
- [ ] Commit.

**Qəbul:** sahibin telefonunda (Android) klaviatura açıq ikən e-poçt sahəsi, OTP sahəsi və təsdiq düyməsi görünür. iOS üçün yığım yoxdur: "iOS-da yoxlanmayıb" yazılır.

### Task 2 (T2): Aktiv testdə su nişanı yoxdur · Worker B (+ A: sənəd)

**Fayllar:**
- Dəyiş: `apps/app/app/test/[session].tsx` (sətir 11, 241)
- Dəyiş: `tests/e2e/web.e2e.mjs` (sətir 351-369)
- Dəyiş (A): `docs/SECURITY.md` (R-01)

- [ ] `test/[session].tsx`-dən `<Watermark>` və istifadə olunmayan `import` çıxarılır. `result/[session].tsx:81` və `library/[id].tsx:40` dəyişmir.
- [ ] E2E: test ekranında `page.getByText(/№ \d+/).filter({ visible: true }).count() === 0`; nəticə baxışında `> 0` (yeni yoxlama, eyni addımda).
- [ ] A: `SECURITY.md` R-01-ə qeyd: test ekranında su nişanı sahibin qərarı ilə çıxarılıb (D-02), qalan tədbirlər.
- [ ] `npm run typecheck`, `npm test`; veb yığımında `apps/app/dist` içində test ekranının paketində `Watermark` çağırışı yoxdur (grep).
- [ ] Commit.

**Qəbul:** test ekranının komponent ağacında su nişanı yoxdur; nəticə və konspekt ekranlarında var. E2E Docker olmadan işə salınmır: "işə salınmayıb" yazılır.

### Task 3 (T3): İnformatika dərsləri · Worker A + Worker B

**Fayllar:**
- Yarat (A): `scripts/import-library.mts`, `scripts/import-library.test.ts`
- Dəyiş (A): `package.json` (`import:library` skripti; B-nin razılığı ilə, tək sətir), `docs/DATABASE.md`
- Dəyiş (B): `apps/app/src/room/RoomPanel.tsx` (sətir 40, 74-84, 158-170), `apps/app/src/i18n/az.ts` (sətir 221 ətrafı)

**İnterfeys:**
- A verir: `parseLibraryManifest(csv: string): { rows: LibraryRow[]; errors: { line: number; message: string }[] }`, burada `LibraryRow = { subject: string; topic: string | null; title: string; kind: 'text' | 'pdf'; free: boolean; file: string }`. Əmr: `npm run import:library -- <manifest.csv> --dry-run` və `--sql <çıxış.sql>` (yalnız `text` üçün SQL; PDF `staff/library/upload-url` + `staff/library/add` ilə).
- B verir: `Empty testID="check-empty"`; `learn-empty` mətni "Tezliklə əlavə olunacaq" mənasında (`design:ux-copy` ilə), əməl "Testə keç".

- [ ] A: `import-library.test.ts`: naməlum fənn kodu, boş başlıq, `kind` səhvi, olmayan fayl → sətir nömrəsi ilə xəta; düzgün sətir → `LibraryRow`. Əvvəl düşür, sonra keçir.
- [ ] A: skript heç bir xəta varsa heç nə yazmır; `--dry-run` yalnız hesabat verir; məzmun repoya yazılmır.
- [ ] B: kitabxana boşdursa otaq yenə "Özünü yoxla"da açılır, amma "Öyrən" tabında say nişanı olmadan boş vəziyyət göstərilir; mövzu siyahısı boşdursa `check-empty` və "Başla" düyməsi gizlənir; sorğu xətası boş vəziyyətdən ayrıdır.
- [ ] `npm run typecheck`, `npm test`.
- [ ] Orkestrator: istehsal bazasında say sorğusunu təkrarlayır ([[BUGS-ROOT-CAUSE]]) və nəticəni qeyd edir.
- [ ] Commit.

**Qəbul:** İnformatika otağı digər fənlərlə eyni quruluşda, xətasız açılır; boş bölmə nə olduğunu deyir və bir əməl təklif edir. Real konspektin yüklənməsi ayrıca icazə ilədir (Q7).

---

## Gate 1

- [ ] `superpowers:requesting-code-review` (hər işçi budağının diff-i), `/simplify`.
- [ ] Təzə çıxış: `npm run typecheck`, `npm test`, `npm run db:test` (PostgreSQL PATH ilə), veb yığımı.
- [ ] İşçi budaqları `karyeram/roadmap-9`-a birləşdirilir; [[AGENT_STATE]] və [[BUGS-ROOT-CAUSE]] yenilənir.
- [ ] Sahibə telefon yoxlaması siyahısı (T1 klaviatura, T2 test ekranı, T3 İnformatika otağı).
