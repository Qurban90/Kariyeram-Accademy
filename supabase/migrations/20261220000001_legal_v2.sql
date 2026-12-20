-- Hüquqi mətnlərin yeni versiyası (Yayım auditi D-901, D-902, D-903, D-904; sahibin qərarları 2026-12-20).
-- İstifadə şərtləri və məxfilik siyasəti yeniləndi: operator, reklam (Google AdMob), texniki izlər, xidmət təminatçıları,
-- yalnız 18+. Tətbiqdə göstərilən versiya (`apps/app/src/i18n/az.ts`, LEGAL_VERSION) bu sətirlərlə eynidir
-- (`apps/app/src/lib/legal.test.ts` yoxlayır). Yeni versiya cari olur: köhnə versiyaya razılıq vermiş tələbə
-- növbəti sorğuda `consent_required` alır və razılıq ekranına yönləndirilir. `age18` mətni dəyişməyib.
-- Mətnin bu versiyası: docs/legal/terms-2026-12-20.md, docs/legal/privacy-2026-12-20.md.
insert into public.legal_documents (doc, version, required) values
  ('terms', '2026-12-20', true), ('privacy', '2026-12-20', true)
on conflict (doc, version) do nothing;

-- Dəstək e-poçtu (D-903): hesab silmə səhifəsində və tətbiqdə göstərilir. Sahib başqa ünvan yazıbsa toxunulmur.
update public.app_config set support_email = 'karyeramaccademy@gmail.com' where support_email is null or support_email = '';
