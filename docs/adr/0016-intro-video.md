# ADR 0016: Telefonda açılış videosu (expo-video)

Status: Qəbul edildi · 2026-12-22 (sahibin qərarı: loqo videosu tətbiq açılanda həmişə göstərilsin, 2–3-cü girişdən toxunanda sona keçsin)

## Qərar
- `apps/app/assets/intro.mp4`: 3,6 s, 1080×2400, 60 kadr/s, H.264, səssiz, ~0,9 MB. Loqonun öz formalarından yığılıb. Fon tətbiqin krem
  rəngində bitir ki, ilk ekrana keçid kəsilməsin.
- `expo-video` və `expo-splash-screen` əlavə olundu. Sistem splash-ı videonun ilk kadrının rəngindədir (`#0C0A08`, şəkilsiz).
  Əvvəl `expo-splash-screen` quraşdırılmamışdı və Android ağ splash göstərirdi.
- Hər soyuq açılışda bir dəfə; arxa plandan qayıdanda yox. İlk göstərilişdə toxunuş işləmir, sonrakılarda sona keçirir.
- Göstərilmir: veb, üfüqi ekran (şaquli video loqonu kəsərdi), "Hərəkəti azalt" ayarı, native modul yoxdursa.
- Video 2,5 saniyəyə başlamasa və ya xəta versə, tətbiq gözləmədən açılır. Qaydalar `src/lib/intro.ts`-dədir (vahid testli).

## Nəticə
Məhsul qaydası 7 ("məcburi animasiya qoyulmur") bu video üçün istisna aldı. Tətbiq videonun arxasında yüklənir, ona görə əlavə gözləmə
videonun yükləmədən uzun olan hissəsi qədərdir. Yeni native modul olduğu üçün yeni APK lazımdır.
