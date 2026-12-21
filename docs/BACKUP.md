# Baza yedəyi və işləklik yoxlaması

Bu sənəd iki işi izah edir: bazanın hər gecə avtomatik yedəyi (audit bəndi D-1003) və saytın, bazanın, API-nin işlədiyinin yoxlanması (D-1004). Sadə dildə yazılıb: hər addımda nə edəcəyiniz və harada tapacağınız göstərilir.

Qısa izah: **yedək** bazanın tam surətidir. Server pozulsa, səhvən nəsə silinsə və ya layihə itsə, tələbələrin hesabları, cavabları, irəliləyişi bu surətdən geri qaytarılır. Pulsuz Supabase planında Supabase özü yedək saxlamır, ona görə bunu GitHub edir.

## Necə işləyir

1. Hər gecə saat **02:50 Bakı vaxtı** GitHub `Baza yedəyi (gecəlik, şifrəli)` iş axınını işə salır (`.github/workflows/backup.yml`).
2. Axın bazaya qoşulur və iki hissəni götürür (`scripts/backup/dump.sh`):
   - **tətbiq məlumatı**: `public` (bütün cədvəllər: profillər, suallar, cavablar, sessiyalar, təkrar kartları, statistika, dostluq və s.), `private` (serverin daxili sirri `perm_secret`: onsuz aktiv testlərdə variant sırası və saxlanılan istifadəçi adları pozulur), `supabase_migrations` (hansı migrasiyaların tətbiq olunduğu);
   - **hesablar və fayl siyahısı**: `auth` (istifadəçi hesabları, giriş üsulları, iki mərhələli qoruma) və `storage` (bucket-lər və faylların siyahısı/metadatası; **faylların özü yox**, aşağıda "Nə yedəklənmir").
3. Yoxlayır ki, yedək boş və ya sınıq deyil: fayl ölçüsü, mündəricat (`pg_restore --list`), əsas cədvəllərdə (`questions`, `subjects`, `profiles`, `auth.users`) sətir var. Biri pozuqdursa axın qırmızı olur.
4. Hər şeyi bir faylda **AES-256 ilə şifrələyir** (`karyeram-db-<tarix>.tar.gpg`) və dərhal geri açıb yoxlayır ki, fayl açılır.
5. Şifrəli faylı **bir yerdə** saxlayır:
   - şəxsi bucket qurulmayıbsa (defolt, heç nə qurmaq lazım deyil): GitHub-da, Actions → həmin qaçış → **Artifacts**, **30 gün**;
   - şəxsi bucket qurulubsa (aşağıda, addım 4): **yalnız** orada. Bu halda GitHub-da artefakt yaradılmır. Bucket-ə yükləmə alınmasa axın qırmızı olur (o gecənin yedəyi heç yerdə saxlanmayıb).

Nə üçün şifrə məcburidir: repo açıqdır, açıq reponun artefaktlarını GitHub-a daxil olmuş istənilən adam endirə bilər. Yedəkdə e-poçtlar, parol heşləri və tələbə məlumatı var. Ona görə yalnız şifrəli fayl yüklənir; parol sirri yoxdursa və ya qaydaya uymursa axın heç nə yükləmədən dayanır. Jurnalda (log) yalnız ölçü və say görünür, məzmun və sətir sayları çap olunmur.

**Seçim (dürüst):** defolt halda şifrəli fayl 30 gün ərzində GitHub-a daxil olmuş **istənilən adamın** endirə biləcəyi yerdədir. Onu parolsuz açmaq mümkün deyil, amma fayl yenə də hamının əlindədir və parol nə vaxtsa sızsa, köhnə yedəklər də açılar. Şəxsi bucket (addım 4) bunu aradan qaldırır: fayl yalnız sizin hesabınızdadır. Ona görə addım 4 tövsiyə olunur.

Yedək bir neçə saniyə çəkir; baza 18 MB-dır, şifrəli fayl bir neçə MB olacaq.

Bazaya **Session pooler** ünvanı ilə qoşulur. Səbəb: Supabase-in birbaşa ünvanı (`db.<ref>.supabase.co`) yalnız IPv6 ilə açılır, GitHub-ın serverləri isə IPv6 işlətmir. Supabase IPv4 şəbəkələr üçün məhz Session pooler-i tövsiyə edir (port 5432, istifadəçi `postgres.<ref>`). "Transaction pooler" (port 6543) yedək üçün yaramır.

## Bir dəfəlik quraşdırma (sahib edir, ~10 dəqiqə)

Hamısı GitHub-da: repo → **Settings** → **Secrets and variables** → **Actions**. "Secret" gizli saxlanılır, "Variable" isə gizli deyil.

1. **Secret `BACKUP_PASSPHRASE`**: yedəyin şifrəsi.
   - Ən azı **32 simvol**, **boşluqsuz və bir sətir**. Belə yaradın: Git Bash-da `openssl rand -hex 32` yazın. Çıxan sətir 64 simvoldur (yalnız rəqəm və `a`–`f` hərfləri), bu sizin parolunuzdur.
   - Köçürəndə yalnız həmin sətri seçin: əvvəlinə və sonuna boşluq və ya Enter (yeni sətir) düşməsin. Səbəb: şifrələmə proqramı (gpg) parolun yalnız birinci sətrini götürür, Enter düşsə parol səssizcə qısalardı. Ona görə axın boşluq, Enter və ya tab olan parolu qəbul etmir və nəyin səhv olduğunu yazır (parolun özünü çap etmir).
   - **Bu parolu iki yerdə saxlayın:** parol menecerində və kağızda (seyfdə). Parol itsə yedəkləri heç kim, biz də, aça bilməz. Parolu çata, repoya, e-poçta yazmayın.
   - Yaratmaq: **Secrets** tabı → **New repository secret** → Name: `BACKUP_PASSPHRASE`, Secret: parol → **Add secret**.
2. **Variable `SUPABASE_POOLER_HOST`**: bazanın IPv4 ünvanı.
   - Supabase paneli → layihə → yuxarıdakı **Connect** düyməsi → **Connection String** → Method: **Session pooler**.
   - Görünən sətir təxminən belədir: `postgresql://postgres.<ref>:[YOUR-PASSWORD]@aws-0-eu-central-1.pooler.supabase.com:5432/postgres`. Yalnız `@` ilə `:5432` arasındakı hissəni köçürün (nümunədə `aws-0-eu-central-1.pooler.supabase.com`; sizinkində rəqəm fərqli ola bilər: hansı yazılıbsa, o).
   - Yaratmaq: **Variables** tabı → **New repository variable** → Name: `SUPABASE_POOLER_HOST`, Value: həmin host.
3. Bu sirlər **artıq var** (server deploy üçün yaradılıb), yenidən yaratmaq lazım deyil: `SUPABASE_PROJECT_REF`, `SUPABASE_DB_PASSWORD` (yedək bazaya bu parolla qoşulur), `SUPABASE_ACCESS_TOKEN` (işləklik yoxlaması anon açarı bununla götürür). Baza parolunu Supabase-də dəyişsəniz `SUPABASE_DB_PASSWORD`-u da yeniləyin, yoxsa həm deploy, həm yedək dayanar.
4. **İxtiyari, tövsiyə olunur: şəxsi bucket** (məs. Cloudflare R2; pulsuz planı 10 GB verir, bizə bir neçə yüz MB bəsdir). Qurulandan sonra yedək **yalnız** ora yüklənir, GitHub-da ictimai artefakt yaradılmır (yuxarıda, "Seçim"). Hesab açmaq sahibin işidir. R2-də: bucket yaradın (məs. `karyeram-backup`, **ictimai giriş bağlı**), **Object lifecycle rules**-da "30 (və ya 60) gündən köhnə faylları sil" qaydası qoyun, **Manage R2 API Tokens** → yalnız bu bucket üçün "Object Read & Write" token yaradın. Sonra GitHub-da dörd secret:
   - `BACKUP_S3_ENDPOINT`: `https://<account id>.r2.cloudflarestorage.com` (R2 səhifəsində göstərilir)
   - `BACKUP_S3_BUCKET`: bucket adı
   - `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY`: tokenin açarları
   `BACKUP_S3_BUCKET` yoxdursa bucket addımı atlanır və fayl GitHub artefaktı kimi saxlanılır. `BACKUP_S3_BUCKET` varsa, qalan üç sirr də olmalıdır: biri yoxdursa və ya yükləmə alınmasa axın qırmızı olur.
5. Yoxlama: **Actions** → solda **Baza yedəyi (gecəlik, şifrəli)** → **Run workflow** → `main` → **Run workflow**. 2–3 dəqiqəyə yaşıl olmalıdır. Bucket yoxdursa aşağıda **Artifacts**-da `db-backup-karyeram-db-....tar.gpg` görünməlidir; bucket varsa fayl bucket-in `karyeram-db/` qovluğunda görünməlidir (Artifacts boş qalır, bu düzgündür). Qırmızıdırsa ilk qırmızı addımı açın: səhvin səbəbi Azərbaycan dilində yazılıb.

Qeyd: gecəlik plan yalnız iş axını **`main` budağında** olanda işləyir (GitHub planı yalnız əsas budaqdan işə salır).

## Əl ilə yedək (riskli dəyişiklikdən əvvəl)

Riskli migrasiya və ya böyük məlumat dəyişikliyindən **əvvəl** (D-405): Actions → **Baza yedəyi** → **Run workflow**. Yaşıl olduqdan sonra deploy edin. Migrasiyalar yalnız irəli yazılır, geri qaytarma düzəldici migrasiya ilədir; bu yedək isə "məlumat itdi" halı üçün sığortadır.

## Aylıq bərpa sınağı (ayda bir dəfə, ~10 dəqiqə)

Yedəyin işlədiyinə yalnız onu açıb yükləyəndə əmin olmaq olar. Sahibin kompüterində PostgreSQL 17 və Git Bash var, bu kifayətdir.

1. Ən son yaşıl qaçışın faylını endirin. Şəxsi bucket yoxdursa: GitHub → **Actions** → **Baza yedəyi** → ən son yaşıl qaçış → **Artifacts** → faylı endirin (zip), zip-i açın: içində `karyeram-db-....tar.gpg`. Bucket varsa: faylı bucket-in `karyeram-db/` qovluğundan endirin (R2 panelində faylın üstünə basıb **Download**).
2. Git Bash-da repo qovluğunda (əmri olduğu kimi köçürün, `STRICT=1` vacibdir):
   ```bash
   STRICT=1 PG_BIN="/c/Program Files/PostgreSQL/17/bin" bash scripts/backup/restore-check.sh ~/Downloads/karyeram-db-YYYYMMDD-HHMM.tar.gpg
   ```
   Parolu soruşacaq (yazanda ekranda görünmür): `BACKUP_PASSPHRASE`-in dəyəri. `STRICT=1` o deməkdir ki, bərpa zamanı istənilən xəta sınağı uğursuz edir.
3. Skript faylı açır, **müvəqqəti, boş** bir Postgres yaradır (kompüterdəki başqa bazalara toxunmur), yedəyi ora yükləyir və hər cədvəlin sətir sayını yedəkdəki say ilə tutuşdurur. Sonda müvəqqəti bazanı silir.
4. Sınaq **yalnız** son sətir `NƏTİCƏ: UĞURLU (tam yedək ...)` olanda keçib. Əsas cədvəllərin sayları (profillər, suallar, hesablar) cədvəl kimi çap olunur: real rəqəmlərə bənzəyirmi, baxın.
   - `NƏTİCƏ: NATAMAM YEDƏK` (çıxış kodu 3) və ya `NƏTİCƏ: UĞURSUZ (natamam yedək)`: yedəkdə hesablar (auth) və storage yoxdur. Tətbiq məlumatı açılsa da bu, **keçmiş sınaq deyil**: hesablarsız bərpa tələbələrin girişini qaytarmır. Həmin gecənin axını da qırmızı olmuşdu ("Natamam yedək" addımı); səbəbi aradan qaldırılmalıdır.
   - `NƏTİCƏ: UĞURSUZ` və ya "Şifrə açılmadı": sınaq keçməyib.
5. Nəticəni (tarix, faylın adı, UĞURLU / NATAMAM / UĞURSUZ) audit siyahısına, D-1003-ün altına yazın. UĞURLU-dan başqa nəsə görsəniz dərhal Claude-a göstərin.

Yedək zəncirinin özünü istehsala qoşulmadan yoxlamaq (proqramçı üçün): `PG_BIN="/c/Program Files/PostgreSQL/17/bin" bash scripts/backup/selftest.sh`. O, saxta baza qurur, yedək alır, şifrələyir, bərpa edir və səhv halları yoxlayır: parolsuz, qısa, sətir sonu və ya boşluq olan parol, səhv parolla açma, boş baza, olmayan sxem, natamam yedək.

## Bərpa (nəsə itəndə)

Bərpanı tək etməyin: Claude və ya proqramçı ilə edin. Əvvəlcə ən son yaşıl yedəyi endirin, sonra halı seçin. Bütün əmrlər Git Bash-dadır; şifrəni açmaq:

```bash
gpg -d -o bundle.tar karyeram-db-YYYYMMDD-HHMM.tar.gpg && tar -xf bundle.tar
```

Açılmış fayllar (`app.dump`, `auth_storage.dump`) şifrəsizdir: işiniz bitəndə silin, heç yerə yükləməyin.

### Hal 1: layihə yerindədir, bir neçə cədvəlin məlumatı pozulub (səhv migrasiya, səhvən silinmə)

Yalnız lazım olan cədvəl çıxarılır, nəzərdən keçirilir və geri yazılır. Proqramçı üçün nümunə:

```bash
pg_restore --data-only -n public -t srs_cards -f srs_cards.sql app.dump
```

Bu, cədvəlin yedəkdəki bütün sətirlərini SQL kimi verir; hansı sətirlərin geri qayıdacağı əl ilə seçilir (bütün cədvəli üstünə yazmaq yedəkdən sonrakı yeni cavabları silər). Bazaya yazmaqdan əvvəl Actions-da əl ilə təzə yedək alın.

### Hal 2: layihə tamamilə itib (yeni Supabase layihəsinə bərpa)

Bu prosedur real Supabase layihəsində **hələ sınanmayıb**. Yayımdan sonra bir dəfə ikinci pulsuz layihədə məşq etmək tövsiyə olunur (pulsuz plan iki layihəyə icazə verir).

1. Supabase-də eyni regionda (Frankfurt) yeni layihə; baza parolu. GitHub-da `SUPABASE_PROJECT_REF`, `SUPABASE_DB_PASSWORD`, `SUPABASE_POOLER_HOST`-u yeni layihəyə görə dəyişin. Panel → Integrations → **Cron**-u aktiv edin.
2. Qoşulma (Session pooler, parol əmr sətrinə yazılmır):
   ```bash
   export PGHOST=<yeni pooler host> PGPORT=5432 PGUSER=postgres.<yeni ref> PGDATABASE=postgres PGSSLMODE=require
   read -r -s PGPASSWORD; export PGPASSWORD
   ```
3. **Hesablar** (əvvəl, çünki profillər onlara bağlıdır). Yeni layihədə `auth` cədvəlləri artıq var: yalnız məlumat yazılır, Supabase-in öz miqrasiya cədvəlləri xaric:
   ```bash
   pg_restore -l auth_storage.dump | grep ' TABLE DATA auth ' | grep -v -E ' (schema_migrations|instances) ' > auth.list
   pg_restore -L auth.list -f auth-data.sql auth_storage.dump
   psql -v ON_ERROR_STOP=1 --single-transaction -c 'SET session_replication_role = replica' -f auth-data.sql
   ```
4. **Tətbiq** (cədvəllər, funksiyalar, RLS, icazələr və məlumat; `--no-acl` YOXDUR, çünki icazələr təhlükəsizliyin bir hissəsidir):
   ```bash
   pg_restore --no-owner -n public -n private -n supabase_migrations -d postgres app.dump
   ```
   "schema ... already exists" xətası zərərsizdir; başqa xəta varsa dayanın və araşdırın.
5. **Bucket-lər** və iki bərpa olunmayan hissə (SQL Editor-da):
   ```bash
   pg_restore -l auth_storage.dump | grep ' TABLE DATA storage buckets ' > buckets.list
   pg_restore -L buckets.list -f buckets.sql auth_storage.dump
   psql -v ON_ERROR_STOP=1 -c 'SET session_replication_role = replica' -f buckets.sql
   ```
   ```sql
   create trigger on_auth_user_created after insert on auth.users for each row execute function public._on_auth_user_created();
   select cron.schedule('karyeram-cleanup', '17 0 * * *', 'select public.maintenance_cleanup()');
   ```
6. **Fayllar:** konspekt PDF-lərini sahibin kompüterindəki mənbədən yenidən yükləyin (`npm run import:library -- <manifest.csv> --sql ...`, sonra yaranan `.upload.sh`; fayl yolları eyni çıxır, cədvəllər artıq bərpa olunub). Avatarlar itir (aşağıda).
7. Actions → **Server deploy** (funksiyalar, sirlər, Auth ayarları; migrasiyalar artıq "tətbiq olunub" görünür, təkrar işləmir). Sonra **İşləklik yoxlaması**-nı əl ilə işə salın.
8. **Yeni layihənin ünvanı və anon açarı fərqlidir:** veb və APK yenidən yığılmalı, telefondakı köhnə tətbiqlər yeniləməyə qədər qoşulmayacaq. Ona görə bu hal ən ağır haldır; Pro plan (eyni layihədə gündəlik yedək) bu riski azaldır.

## Nə yedəklənmir

| Nə | Niyə | Necə qaytarılır |
| --- | --- | --- |
| Storage faylları: konspekt PDF-ləri (`library` bucket) | `pg_dump` yalnız bazanı götürür; faylların siyahısı yedəkdədir, özləri yox | Mənbə PDF-lər sahibin kompüterindədir: `import:library` ilə yenidən yüklənir. **Mənbə qovluğunun ayrıca nüsxəsini saxlayın** (məs. Google Drive) |
| Avatar şəkilləri (`avatars` bucket) | Eyni səbəb | Qaytarılmır: tələbə şəklini yenidən yükləyir |
| Edge funksiyalarının sirləri, SMTP, LiveKit açarları | Bazada deyil | GitHub Secrets-dədir: Server deploy yenidən yazır |
| Auth ayarları (OTP şablonları, parol qaydaları) | Bazada deyil | Server deploy (`auth-config.mjs`) |
| Gecəlik `pg_cron` işi, Realtime nəşri | Supabase-in daxili sxemləridir | Yuxarıdakı SQL; Realtime üçün migrasiyadakı `alter publication` |
| Supabase-in öz daxili sxemləri (`extensions`, `graphql`, `realtime`, `vault`, `net`, `cron` və s.) | Yeni layihədə Supabase özü yaradır, köhnəsini yükləmək olmaz | Lazım deyil |
| Son yedəkdən sonrakı dəyişikliklər | Yedək gündə bir dəfədir | Ən çox ~24 saatlıq məlumat itə bilər (Pro planın PITR-i bunu dəqiqələrə endirir) |

## Bu həllin hədləri (dürüst)

- **30 gün:** artefaktlar 30 gündən sonra avtomatik silinir. Daha uzun saxlamaq üçün şəxsi bucket (addım 4; orada müddəti həyat dövrü qaydası təyin edir).
- **İctimai artefakt:** şəxsi bucket qurulmayıbsa şifrəli fayl 30 gün GitHub-a daxil olmuş istənilən adamın endirə biləcəyi yerdədir (yuxarıda, "Seçim"). Qorunma yalnız paroldur.
- **İki ayrı an:** yedək iki hissədə, ardıcıl alınır: əvvəl tətbiq məlumatı (`app.dump`), bir neçə saniyə sonra hesablar (`auth_storage.dump`). Bu saniyələrdə yaradılan və ya silinən hesab bir hissədə olur, digərində olmur. Lokal sınaqda (2026-12-20) hər iki hal yoxlanıb:
  - **Hesab arada silinib:** profil və tələbənin sətirləri tətbiq hissəsində var, hesab isə yoxdur. Bərpa sınağı (`STRICT=1`) `NƏTİCƏ: UĞURSUZ` yazır və xətalarda `violates foreign key constraint "profiles_id_fkey"` görünür; sətir sayları yenə eynidir, cədvəldə `public.profiles` `auth.users`-dən çox olur. Həll: həmin tələbə hesabını özü silib, ona görə qalan (yetim) sətirləri silmək düzgündür. Proqramçı onları `select id from public.profiles p where not exists (select 1 from auth.users u where u.id = p.id)` ilə tapır, silir və xarici açarı (`profiles_id_fkey`) yenidən yaradır. Aylıq sınaqda isə növbəti gecənin yedəyini yoxlamaq kifayətdir: eyni xəta təkrarlanırsa, səbəb bu deyil, araşdırılmalıdır.
  - **Hesab arada yaradılıb:** hesab var, profili yoxdur. Bərpa sınağı bunu xəta saymır (`UĞURLU`), yalnız cədvəldə `auth.users` `public.profiles`-dan çox görünür. Həll: həmin hesab üçün profil yaradılır (hesab yaradılanda trigger-in etdiyi kimi: `insert into public.profiles (id, display_name) select u.id, '' from auth.users u where not exists (select 1 from public.profiles p where p.id = u.id)`).
- **60 gün qaydası:** açıq repoda 60 gün heç bir commit olmasa GitHub planlı iş axınlarını **söndürür** (yedək də, işləklik yoxlaması da dayanır). Aktiv inkişafda problem deyil; uzun fasilədən sonra Actions → iş axını → **Enable workflow**. Aylıq bərpa sınağında son yedəyin tarixinə baxmaq bunu tutur.
- **Plan dəqiq deyil:** GitHub planlı işləri yük altında gecikdirə və nadir hallarda buraxa bilər.
- **Xəbərdarlıq:** axın qırmızı olanda GitHub e-poçtu planı (cron sətrini) sonuncu dəyişən istifadəçiyə göndərir. Commit-i sahib edirsə, poçt sahibə gəlir.
- **Kimin əlindədir:** defolt halda şifrəli fayl yalnız GitHub-dadır; GitHub hesabı itərsə yedəklər də itər. Şəxsi bucket qurulanda isə fayl yalnız bucket-dədir: bucket hesabı (və ya onun açarları) itərsə yedəklər itər. Yedək bir yerdə saxlanılır, iki yerdə yox.
- **Şəxsi məlumat:** yedəkdə tələbə e-poçtları və parol heşləri var. Saxlama müddəti (30 gün) məxfilik siyasətində "yedək nüsxələr" kimi qeyd olunmalıdır (D-901).
- **Real Supabase-də sınanmayıb:** zəncir lokal saxta bazada başdan-sona sınanıb (`selftest.sh`); real layihədə ilk qaçış quraşdırmadan sonra əl ilə edilməlidir (addım 5). `auth`/`storage` sxemlərində Supabase-in `postgres` roluna oxumağa icazə vermədiyi cədvəl çıxsa, axın "natamam" xətası verir (tətbiq hissəsi yenə saxlanılır); onda o cədvəli `EXCLUDE_TABLES`-ə əlavə etmək lazımdır.
- Pro plana keçid (gündəlik yedək + PITR) bu qatı əvəz etmir, tamamlayır: bu yedək Supabase hesabından asılı deyil.

## İşləklik yoxlaması (D-1004)

`.github/workflows/health.yml` hər **30 dəqiqədən** bir üç şeyi yoxlayır (`.github/scripts/health-check.sh`):

- **veb**: `https://qurban90.github.io/Kariyeram-Accademy/` açılır (200). Öz domenə keçəndə Variables-da `HEALTH_WEB_URL` yazın.
- **baza**: `app_config` cədvəlindən bir sahə oxunur (real baza sorğusu). Cavab boşdursa (`[]`: sətir yoxdur və ya oxumaq icazəsi pozulub) xətadır. Texniki iş rejimi açıqdırsa sarı xəbərdarlıq verir.
- **API**: Edge funksiyası işə düşür. Anon açar istifadəçi olmadığı üçün funksiyanın özü `401 unauthorized` qaytarır: bu "işləyir" deməkdir. 5xx, cavabsızlıq və ya şlüzün öz 401-i xətadır.

Biri alınmasa (3 cəhddən sonra) axın qırmızı olur və GitHub e-poçt göndərir. Nasazlıq davam etdikcə hər 30 dəqiqədən bir poçt gələ bilər.

**Xərc:** hər qaçış 1 Edge funksiya çağırışıdır: ayda 31 × 48 ≈ 1 500 çağırış, pulsuz planın aylıq 500 000 həddinin ~0,3 %-i. Baza sorğusu Edge həddinə düşmür. Açıq repoda GitHub Actions pulsuzdur.

**Server deploy-dan sonra** eyni yoxlama (`rest api`, 5 cəhd) avtomatik işləyir: API 5xx versə və ya cavab verməsə deploy qırmızı olur (əvvəl yalnız kodu çap edirdi).

**Layihənin "fasilə"yə düşməsi:** pulsuz planda Supabase bir həftə ərzində "kifayət qədər baza fəaliyyəti" olmayan layihəni dayandırır. Bu yoxlama hər 30 dəqiqədən bir real baza sorğusu edir, gecəlik yedək də bazanı oxuyur; çox güman ki, bu, fasilənin qarşısını alır. **Amma zəmanət deyil:** Supabase "kifayət qədər"in həddini açıqlamır, bu iddia Supabase sənədinin ifadəsinə və istifadəçi təcrübələrinə əsaslanır, sınanmayıb. Supabase fasilədən əvvəl e-poçtla xəbərdarlıq edir; belə məktub gəlsə panelə daxil olun. Yayımdan sonra real tələbə trafiki bu riski aradan qaldırır.

### Daha yaxşı həll: kənar yoxlayıcı (sahib edir)

GitHub planı dəqiq deyil, ona görə müstəqil, pulsuz bir xidmət tövsiyə olunur (UptimeRobot və ya Better Stack; hər ikisinin pulsuz planı var, şərtlər dəyişə bilər, qeydiyyat sahibin işidir):

1. Monitor 1 (HTTP, GET): `https://qurban90.github.io/Kariyeram-Accademy/`, hər 5 dəqiqə, xəbərdarlıq e-poçt və ya Telegram ilə.
2. Monitor 2 (API): xidmət başlıq (header) yazmağa icazə verirsə: POST `https://<ref>.supabase.co/functions/v1/api/health`, başlıqlar `apikey` və `Authorization: Bearer <anon açar>` (ictimai açar), gözlənilən status 401 və cavabda `unauthorized` sözü. Hər 5 dəqiqə ayda ~9 000 Edge çağırışıdır (həddin ~1,8 %-i). Pulsuz planın başlıq və POST-a icazə verib-vermədiyi yoxlanmayıb; vermirsə yalnız Monitor 1 + GitHub yoxlaması qalır.
3. Sınaq: monitorda ünvanı müvəqqəti səhv yazın, 5–10 dəqiqəyə xəbərdarlıq gəlməlidir; sonra düzəldin.
4. Supabase paneli → **Organization → Usage**: həftədə bir baxın (Edge çağırışları, baza ölçüsü, e-poçt). Pulsuz plan həddə yaxınlaşanda Supabase e-poçt göndərir.
