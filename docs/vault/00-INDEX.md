---
status: active
phase: 1
owner: orchestrator
updated: 2026-12-07
---

# Karyeram Accademy · 9 tapşırıqlı yol xəritəsi (xəritə)

Bu qovluq Obsidian-da "Open folder as vault" ilə açılır. Mənbə həmişə koddur; bu qeydlər plan, kontrakt və qərarları saxlayır. Layihənin dəyişməyən qaydaları repo kökündəki `CLAUDE.md`-də, cari vəziyyət `docs/AI_HANDOFF.md`-dədir.

## Qeydlər

| Qeyd | Nə üçündür |
| --- | --- |
| [[AGENT_STATE]] | Dalğalar, tapşırıq statusları, fayl sahibliyi, worktree-lər, yoxlama əmrləri |
| [[CONTRACTS]] | DB sxemi, API gövdələri, qonaq sinxronizasiyası və sosial hadisə kontraktları |
| [[DECISIONS]] | Texniki və məhsul qərarları (Kontekst → Qərar → Səbəb), sahibdən gözlənən cavablar |
| [[BUGS-ROOT-CAUSE]] | Dalğa 1 xətalarının sübutla tapılmış kök səbəbləri |
| [[PLAN-WAVE-1]] | Dalğa 1 (Task 1–3) icra planı |

## Dalğalar

| Dalğa | Tapşırıqlar | Status | Qapı |
| --- | --- | --- | --- |
| Faza 0 | Kəşf, kontraktlar, plan | bitdi (2026-12-07) | Gate 0 keçdi |
| Dalğa 1 `#p0` | T1 klaviatura, T2 su nişanı, T3 İnformatika dərsləri | bitdi (2026-12-07, `19b5391`); telefon yoxlaması gözlənir | Gate 1 keçdi |
| Dalğa 2 `#p1` | T4 onboarding, T5 sadələşdirmə + tur, T6 sual sayı | bitdi (2026-12-08); dizayn [[DESIGN-WAVE-2]]; `main`-dədir (PR #3), deploy olunmayıb | Gate 2 keçdi |
| Dalğa 3 `#p2` | T7 bülleten, T8 profil + QR, T9 ayarlar | bitdi (2026-12-09); kontrakt [[CONTRACTS-WAVE-3]], dizayn [[DESIGN-WAVE-3]]; `main`-dədir (PR #3), deploy olunmayıb, yeni APK lazımdır | Gate 3 keçdi |

## Stack (koddan təsdiqlənib, 2026-12-07)

- Klient: Expo ~58.0.23, React Native 0.88.1, React 19.3, expo-router ~58.0.30, TypeScript strict; veb `react-native-web`. Ekranlar `apps/app/app/`, ortaq kod `apps/app/src/`.
- Vəziyyət: `AuthProvider` (`src/lib/auth.tsx`), `@tanstack/react-query` (`src/lib/queries.ts`), `secureStorage` (`src/lib/storage*.ts`). Kənar state kitabxanası yoxdur.
- Dizayn sistemi: `src/theme.ts`, `src/components/ui.tsx`, bütün mətnlər `src/i18n/az.ts`.
- Server: Supabase (Postgres + RLS, bütün yazılar `security definer` RPC, Edge Function `api`, Auth yalnız OTP). Marşrutlar `supabase/functions/_shared/router.ts`.
- Testlər: Vitest (Faza 0-da 151 vahid test; say dalğalarla artır, cari rəqəm [[AGENT_STATE]]-dədir), SQL testləri (`supabase/tests`), inteqrasiya və veb E2E (lokal Supabase + Docker tələb edir).
- Quraşdırılmayıb: klaviatura kitabxanası, kamera/QR skaner, QR generator, bildiriş (push), ödəniş, şəkil seçici, AsyncStorage.

## Bu kompüterin məhdudiyyətləri

- Docker yoxdur: `test:int` və `test:e2e` burada işə salınmır. `db:test` PostgreSQL 17 ilə işləyir (`PATH="/c/Program Files/PostgreSQL/17/bin:$PATH" npm run db:test`; 2026-12-07-də keçdi).
- Native (Android/iOS) yoxlaması yalnız sahibin telefonunda mümkündür. iOS yığımı heç vaxt olmayıb.
- `gh` yoxdur; push, PR, deploy hər dəfə sahibin ayrıca icazəsi ilə.
