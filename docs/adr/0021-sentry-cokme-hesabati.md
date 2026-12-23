# ADR 0021: Telefon tətbiqinin çökmələri üçün Sentry

Status: Qəbul edildi · 2026-12-23 (sahibin qərarı: tələbə paketindəki alətlər qoşulsun). Kod hazırdır, **sönülüdür**: DSN verilməyib.

## Kontekst
ADR 0020-dəki öz sayğaclarımız JS xətasının növünü və sayını göstərir, amma iki şeyi görmür: native çökməni (JS-dən kənar) və xətanın kodda yerini. Yayımdan sonra bunlar ən çox lazım olacaq. GitHub Student Pack Sentry-ni bir il pulsuz verir.

## Qərar
- `@sentry/react-native` yalnız telefonda (`crashReport.native.ts`). Vebdə boş nüsxədir: SDK veb paketinə düşmür, CSP dəyişmir.
- Açar `EXPO_PUBLIC_SENTRY_DSN` (GitHub Variables `SENTRY_DSN`). Boşdursa SDK işə düşmür, heç nə göndərilmir. İnkişaf rejimində də işləmir.
- Öz sayğaclarımız qalır (ADR 0020): Sentry onları əvəz etmir.
- **Göndərilən:** xətanın növü və təmizlənmiş mətni, kodda yeri, telefonun modeli, Android versiyası, yığım nömrəsi. JS hadisələri `scrubCrash` icazə siyahısından keçir: adı yazılmayan sahə atılır.
- **Göndərilmir:** hesab, ad, e-poçt, test cavabı, ekran şəkli, ekran yazısı, gəzinti izi, şəbəkə sorğuları, sürət ölçüləri.

## Məhdudiyyətlər
- Native çökmə JS süzgəcindən keçmir: SDK ona təsadüfi quraşdırma nömrəsi əlavə edir. IP ünvanı Sentry layihəsinin ayarında söndürülməlidir ("Prevent Storing of IP Addresses").
- Expo plaqini (`@sentry/react-native/expo`) qoşulmayıb: o, yığımda gizli token istəyir. Ona görə JS xətasının yeri sıxılmış kodda görünür. Sonra: CI-də source map yükləmək.

## Yandırmazdan əvvəl (məcburi)
1. Sentry layihəsi Avropa bölgəsində (EU) açılır, IP saxlanması söndürülür.
2. Məxfilik mətninin yeni versiyası Sentry-ni adla göstərir. Hostinq və poçt da dəyişir: hamısı **bir** versiyada yazılır ki, tələbədən bir dəfə razılıq istənsin. (2026-12-24: mətn yazılıb, `docs/legal/privacy-2026-12-24.md`; yayımlanmayıb.)
3. Play Console "Data safety": Crash logs və Diagnostics.
4. Real telefonda sınaq çökməsi göndərilib Sentry-də görünür.
