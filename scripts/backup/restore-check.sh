#!/usr/bin/env bash
# Bərpa sınağı (D-1003): şifrəli yedəyi açır, MÜVƏQQƏTİ boş Postgres klasterinə yükləyir və hər cədvəlin
# sətir sayını arxivdəki say ilə tutuşdurur. İstehsal bazasına və kompüterdəki başqa bazalara toxunmur:
# klaster öz müvəqqəti qovluğunda yaranır, yalnız Unix soketində dinləyir və sonda silinir.
#
# İstifadə:
#   BACKUP_PASSPHRASE='<parol>' bash scripts/backup/restore-check.sh karyeram-db-YYYYMMDD-HHMM.tar.gpg
#   (parol verilməsə soruşulur; ekranda görünmür)
# Seçimlər (mühit dəyişəni): PG_BIN=<PostgreSQL 17 bin qovluğu>, KEEP=1 (klaster saxlanılır, yolu çap olunur),
# STRICT=1 (pg_restore-un istənilən xətası sınağı uğursuz edir; aylıq sınaq həmişə STRICT=1 ilə).
# Çıxış kodu: 0 = UĞURLU (tam yedək); 1 = UĞURSUZ, şifrə açılmadı və ya alət yoxdur; 2 = istifadə və ya parolun
# formatı səhvdir; 3 = NATAMAM yedək (auth/storage yoxdur,
# keçmiş sınaq sayılmır).
#
# Supabase-ə xas hissələr (rollar, extensions sxemi) burada sadə şəkildə yaradılır, ona görə bu sınaq
# "məlumat tam və oxunur" sualına cavab verir. Real Supabase layihəsinə bərpa ayrıca prosedurdur: docs/BACKUP.md.
set -euo pipefail
export PGCLIENTENCODING=UTF8
HERE="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=lib.sh
. "$HERE/lib.sh"

IN="${1:-}"
[[ -n "$IN" && -e "$IN" ]] || { echo "İstifadə: bash scripts/backup/restore-check.sh <karyeram-db-....tar.gpg>" >&2; exit 2; }
IN_ABS="$(cd "$(dirname "$IN")" && pwd)/$(basename "$IN")"

PGB="$(pg_find_bin)"
for t in pg_restore psql initdb pg_ctl; do [[ -x "$PGB/$t" || -x "$PGB/$t.exe" ]] || { echo "$PGB/$t yoxdur" >&2; exit 1; }; done
ver=$("$PGB/pg_restore" --version | sed -E 's/.* ([0-9]+)(\.[0-9]+)?.*/\1/')
(( ver >= 17 )) || { echo "pg_restore $ver köhnədir: PostgreSQL 17 lazımdır." >&2; exit 1; }

WORK="$(mktemp -d)"
GNUPGHOME="$WORK/gnupg"; export GNUPGHOME; mkdir -p "$GNUPGHOME"; chmod 700 "$GNUPGHOME" 2>/dev/null || true
done_cleanup() {
  cluster_stop
  gpgconf --kill gpg-agent >/dev/null 2>&1 || true
  if [[ "${KEEP:-0}" == 1 ]]; then echo "KEEP=1: qovluq saxlanıldı: $WORK (işiniz bitəndə silin)"; else rm -rf "$WORK"; fi
}
trap done_cleanup EXIT
mkdir -p "$WORK/x"

# ---------- 1. Şifrəni aç ----------
case "$IN_ABS" in
  *.gpg)
    if [[ -z "${BACKUP_PASSPHRASE:-}" ]]; then
      read -r -s -p "Yedəyin parolu: " BACKUP_PASSPHRASE; echo
    fi
    # gpg parolun yalnız birinci sətrini götürür: sətir sonu və ya boşluqlu dəyərlə "açıldı" nəticəsi real parolu
    # yoxlamamış olar. Ona görə belə dəyər rədd edilir (dump.sh ilə eyni qayda). Dəyər çap olunmur.
    if [[ "$(printf '%s' "$BACKUP_PASSPHRASE" | LC_ALL=C tr -d '\001-\040\177' | wc -c)" -ne "$(printf '%s' "$BACKUP_PASSPHRASE" | wc -c)" ]]; then
      echo "Parolda boşluq, sətir sonu (Enter), tab və ya başqa görünməz simvol var: parolu boşluqsuz, bir sətir kimi verin." >&2; exit 2
    fi
    # 32 simvol qaydası 2026-12-20-dən var; ondan əvvəl 20+ simvollu parolla alınmış yedəyi açmaq mümkün qalsın deyə
    # burada yalnız xəbərdarlıqdır (yeni yedəyi qısa parolla dump.sh və iş axını onsuz da almır).
    (( ${#BACKUP_PASSPHRASE} >= 32 )) || echo "Xəbərdarlıq: parol 32 simvoldan qısadır (yeni yedəklər üçün 32+ lazımdır: docs/BACKUP.md, addım 1)." >&2
    gpg --batch --quiet --pinentry-mode loopback --passphrase-fd 3 --decrypt --output "$WORK/bundle.tar" "$IN_ABS" 3< <(printf '%s' "$BACKUP_PASSPHRASE") \
      || { echo "Şifrə açılmadı: parol səhvdir və ya fayl zədəlidir." >&2; exit 1; }
    tar -xf "$WORK/bundle.tar" -C "$WORK/x"; rm -f "$WORK/bundle.tar" ;;
  *.tar) tar -xf "$IN_ABS" -C "$WORK/x" ;;
  *) echo "Fayl .tar.gpg (və ya açılmış .tar) olmalıdır." >&2; exit 2 ;;
esac
cd "$WORK/x"
[[ -f app.dump ]] || { echo "Arxivdə app.dump yoxdur." >&2; exit 1; }
echo "Açıldı: $(ls | tr '\n' ' ')"
grep '^#meta' manifest.tsv 2>/dev/null | cut -f2- | sed 's/^/  /' || true

# ---------- 2. Müvəqqəti klaster və boş baza ----------
cluster_start "$WORK/pg"
DB=restore_check
"$PGB/psql" -X -q -d postgres -v ON_ERROR_STOP=1 -c "create database $DB" >/dev/null
q() { "$PGB/psql" -X -q -At -d "$DB" -v ON_ERROR_STOP=1 "$@"; }
# Supabase-in standart rolları (RLS siyasətləri və GRANT-lar onlara istinad edir) və extensions sxemi.
q <<'SQL' >/dev/null
do $$ declare r text; begin
  foreach r in array array['anon','authenticated','service_role','authenticator','supabase_admin','supabase_auth_admin',
                           'supabase_storage_admin','dashboard_user','supabase_realtime_admin','pgbouncer'] loop
    if not exists (select 1 from pg_roles where rolname = r) then execute format('create role %I nologin', r); end if;
  end loop;
end $$;
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'uuid-ossp') then
    create extension if not exists "uuid-ossp" with schema extensions;
  end if;
end $$;
SQL

# ---------- 3. Bərpa: auth/storage (trigger və siyasətsiz) → tətbiq (tam) → auth/storage trigger və siyasətləri ----------
# Sıra vacibdir: profiles → auth.users xarici açarı yaradılanda auth.users və onun açarı artıq yerində olmalıdır;
# auth.users-dəki trigger (on_auth_user_created) və storage siyasətləri isə tətbiqin funksiyalarına istinad edə bilər.
LOG="$WORK/restore.log"; : > "$LOG"
restore() { "$PGB/pg_restore" --no-owner --no-acl -d "$DB" "$@" 2>>"$LOG" || true; }
if [[ -f auth_storage.dump ]]; then
  "$PGB/pg_restore" -l auth_storage.dump | tr -d '\r' > toc-all.list
  grep -v -E '^[0-9]+; [0-9]+ [0-9]+ (TRIGGER|POLICY) ' toc-all.list > toc-first.list || true
  grep -E '^[0-9]+; [0-9]+ [0-9]+ (TRIGGER|POLICY) ' toc-all.list > toc-last.list || true
  restore -L toc-first.list auth_storage.dump
fi
restore app.dump
if [[ -s toc-last.list ]]; then restore -L toc-last.list auth_storage.dump; fi
# "schema public already exists": boş bazada public sxemi onsuz da var, zərərsizdir.
errs=$(grep 'error:' "$LOG" | grep -c -v 'schema "public" already exists' || true)

# ---------- 4. Sətir saylarını tutuşdur ----------
{ archive_counts app.dump; [[ -f auth_storage.dump ]] && archive_counts auth_storage.dump; } > "$WORK/want.tsv"
total=$(wc -l < "$WORK/want.tsv" | tr -d ' ')
sql=""
while IFS=$'\t' read -r t n; do sql+="select '$t', count(*) from $t union all "; done < "$WORK/want.tsv"
q -F $'\t' -c "${sql% union all }" 2>>"$LOG" | tr -d '\r' > "$WORK/got.tsv" || true
bad=0; rows=0
while IFS=$'\t' read -r t n; do
  g=$(awk -F'\t' -v t="$t" '$1 == t { print $2 }' "$WORK/got.tsv")
  rows=$((rows + n))
  if [[ "$g" != "$n" ]]; then echo "  UYĞUN DEYİL: $t arxivdə $n, bərpada ${g:-yoxdur}"; bad=$((bad + 1)); fi
done < "$WORK/want.tsv"

# Arxivin öz manifesti ilə də tutuşdur (yedək alınanda yazılıb).
if [[ -f manifest.tsv ]]; then
  mf=$({ grep -v '^#' manifest.tsv || true; } | cut -f2,3 | sort)
  if [[ "$mf" != "$(sort "$WORK/want.tsv")" ]]; then echo "  Xəbərdarlıq: manifest.tsv arxivin məzmunu ilə üst-üstə düşmür."; bad=$((bad + 1)); fi
fi

echo "Əsas cədvəllər (arxiv = bərpa):"
for k in public.profiles public.questions public.answers public.test_sessions public.srs_cards public.user_stats auth.users storage.buckets storage.objects; do
  n=$(awk -F'\t' -v t="$k" '$1 == t { print $2 }' "$WORK/want.tsv"); g=$(awk -F'\t' -v t="$k" '$1 == t { print $2 }' "$WORK/got.tsv")
  [[ -n "$n" ]] && printf '  %-22s %8s  %8s\n' "$k" "$n" "${g:-yoxdur}"
done
echo "Cəmi: $total cədvəl, $rows sətir; uyğunsuzluq: $bad; pg_restore xətaları: $errs."
if (( errs > 0 )); then echo "pg_restore xətaları (ilk 15):"; grep 'error:' "$LOG" | grep -v 'schema "public" already exists' | head -15 | sed 's/^/  /'; fi

# Natamam yedək (dump.sh çıxış kodu 3): auth_storage.dump yoxdur. Tətbiq hissəsi bərpa olunsa da hesablar və fayl
# siyahısı yedəkdə YOXDUR: bu, keçmiş sınaq deyil (docs/BACKUP.md, "Aylıq bərpa sınağı").
partial=0
if [[ ! -f auth_storage.dump ]] || awk -F'\t' '$1 == "#meta" && $2 == "partial" && $3 + 0 != 0 { f = 1 } END { exit !f }' manifest.tsv 2>/dev/null; then
  partial=1
  echo "Diqqət: NATAMAM yedək: hesablar (auth) və storage bu yedəkdə YOXDUR (auth sxemi ilə bağlı pg_restore xətaları buna görədir)."
fi

if (( bad > 0 )) || { [[ "${STRICT:-0}" == 1 ]] && (( errs > 0 )); }; then
  (( partial )) && echo "NƏTİCƏ: UĞURSUZ (natamam yedək)" || echo "NƏTİCƏ: UĞURSUZ"
  exit 1
fi
if (( partial )); then
  echo "NƏTİCƏ: NATAMAM YEDƏK (tətbiq məlumatı açılır və bərpa olunur, amma hesablar və storage yoxdur). Bu, keçmiş sınaq sayılmır."
  exit 3
fi
echo "NƏTİCƏ: UĞURLU (tam yedək: tətbiq + hesablar/storage açılır, bərpa olunur, bütün cədvəllərin sətir sayı arxivlə eynidir)"
