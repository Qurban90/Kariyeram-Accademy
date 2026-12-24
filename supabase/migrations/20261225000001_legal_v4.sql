-- Hüquqi mətnlərin yeni versiyası (Google Play yoxlaması, 2026-12-24). Şərtlər: tətbiqin dövlət qurumu olmadığı və rəsmi mənbələr,
-- reklamın yalnız reklam açıq olan versiyada göstərildiyi. Məxfilik: eyni reklam şərti, QR kodu oxuyan Google ML Kit, çatın hər versiyada
-- açıq olmadığı. Tətbiqdəki versiya (`apps/app/src/i18n/az.ts`, LEGAL_VERSION) eynidir (`apps/app/src/lib/legal.test.ts` yoxlayır).
-- Köhnə versiyaya razılıq vermiş tələbə növbəti sorğuda `consent_required` alır və razılıq ekranına düşür. `age18` mətni dəyişməyib.
-- Mətn: docs/legal/terms-2026-12-25.md, docs/legal/privacy-2026-12-25.md.
insert into public.legal_documents (doc, version, required) values
  ('terms', '2026-12-25', true), ('privacy', '2026-12-25', true)
on conflict (doc, version) do nothing;
