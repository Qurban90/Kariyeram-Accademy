-- Hüquqi mətnlərin yeni versiyası (sahibin qərarı 2026-12-23: tələbə paketindəki alətlər və öz domen; ADR 0018, 0020, 0021).
-- Məxfilik: Sentry, Cloudflare, GitHub yedəyi, Resend/Gmail, parolun sızma yoxlaması, səsli dərsə ötürülən ad və nömrə, adsız saylar,
-- profilin və şərəf lövhəsinin kimə göründüyü, saxlama müddətləri. Şərtlər: qeydiyyatda parol.
-- Tətbiqdəki versiya (`apps/app/src/i18n/az.ts`, LEGAL_VERSION) eynidir (`apps/app/src/lib/legal.test.ts` yoxlayır). Köhnə versiyaya razılıq
-- vermiş tələbə növbəti sorğuda `consent_required` alır və razılıq ekranına düşür. `age18` mətni dəyişməyib.
-- Mətn: docs/legal/terms-2026-12-24.md, docs/legal/privacy-2026-12-24.md.
insert into public.legal_documents (doc, version, required) values
  ('terms', '2026-12-24', true), ('privacy', '2026-12-24', true)
on conflict (doc, version) do nothing;
