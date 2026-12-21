#!/usr/bin/env bash
# Yedək zəncirinin lokal sınağı (istehsala qoşulmadan): müvəqqəti klasterdə saxta mənbə bazası qurur
# (supabase/tests/00_supabase_stub.sql + bütün migrasiyalar + DEMO seed + saxta hesablar), sonra
#   dump.sh → şifrəli fayl → restore-check.sh (ayrı müvəqqəti klasterə bərpa, sətir saylarının tutuşdurulması)
# və mənfi hallar: parolsuz, qısa, sətir sonu və ya boşluq olan parolla yedək, səhv parolla açma, boş bazanın yedəyi,
# olmayan sxem (--strict-names), natamam yedək (auth/storage alınmadı). Hamısı müvəqqəti qovluqdadır və silinir.
# İstifadə: bash scripts/backup/selftest.sh   (Windows-da PG_BIN="/c/Program Files/PostgreSQL/17/bin" lazım ola bilər)
set -euo pipefail
export PGCLIENTENCODING=UTF8
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
. "$HERE/lib.sh"
PGB="$(pg_find_bin)"
export PG_BIN="$PGB"

WORK="$(mktemp -d)"
trap 'cluster_stop; rm -rf "$WORK"' EXIT
cluster_start "$WORK/src"
SRC=selftest_src
NUL=selftest_empty
p() { "$PGB/psql" -X -q -v ON_ERROR_STOP=1 "$@"; }
p -d postgres -c "create database $SRC" -c "create database $NUL" >/dev/null

echo "== Mənbə bazası (stub + migrasiyalar + DEMO seed)"
( export PGOPTIONS='-c client_min_messages=warning'
  p -d "$SRC" -f "$ROOT/supabase/tests/00_supabase_stub.sql" >/dev/null
  for f in "$ROOT"/supabase/migrations/*.sql; do p -d "$SRC" -f "$f" >/dev/null; done
  p -d "$SRC" -f "$ROOT/supabase/seed.sql" >/dev/null )
# Supabase CLI-nin migrasiya jurnalı (istehsalda var; dump.sh --strict-names ilə onu tələb edir).
p -d "$SRC" >/dev/null <<SQL
create schema if not exists supabase_migrations;
create table if not exists supabase_migrations.schema_migrations (version text primary key, statements text[], name text);
insert into supabase_migrations.schema_migrations (version, name) values
$(for f in "$ROOT"/supabase/migrations/*.sql; do b="$(basename "$f" .sql)"; printf "('%s', '%s'),\n" "${b%%_*}" "${b#*_}"; done | sed '$ s/,$/;/')
SQL
# Boş baza: istehsaldakı sxemlər var, amma içləri boşdur (yedək "boş" yoxlamasına görə rədd olunmalıdır).
p -d "$NUL" -c "create schema private" -c "create schema supabase_migrations" -c "create schema auth" -c "create schema storage" >/dev/null
# Saxta hesablar (.invalid domeni real deyil); trigger hər biri üçün profil yaradır.
p -d "$SRC" -c "insert into auth.users (id, email) select gen_random_uuid(), 'selftest' || g || '@example.invalid' from generate_series(1, 25) g" >/dev/null
echo "   mənbə (profiles, questions, auth.users, storage.buckets): $(p -d "$SRC" -At -c "select concat_ws(', ', (select count(*) from public.profiles), (select count(*) from public.questions), (select count(*) from auth.users), (select count(*) from storage.buckets))" | tr -d '\r')"

PASS="selftest-$(head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n')"
# run_dump <baza> <parol> [çıxış qovluğunun şəkilçisi]
run_dump() { PGDATABASE="$1" OUT_DIR="$WORK/out-$1${3:-}" MIN_BYTES=10000 BACKUP_PASSPHRASE="$2" bash "$HERE/dump.sh"; }
# Mənfi hallarda çıxış qovluğunda fayl yaranmamalıdır.
no_files() { [[ ! -d "$1" || -z "$(ls -A "$1")" ]]; }

echo "== 1. Yedək (dump.sh)"
run_dump "$SRC" "$PASS"
FILE="$(ls "$WORK/out-$SRC"/*.tar.gpg)"
echo "   şifrəli fayl: $(basename "$FILE"), $(wc -c < "$FILE" | tr -d ' ') bayt"
# Şifrəli faylda açıq mətn görünməməlidir (məs. DEMO sual mətni, saxta e-poçt).
if grep -a -q -e '\[DEMO\]' -e 'example.invalid' "$FILE"; then echo "XƏTA: şifrəli faylda açıq mətn var"; exit 1; fi
echo "   şifrəli faylda açıq mətn yoxdur"

echo "== 2. Bərpa sınağı (restore-check.sh)"
STRICT=1 BACKUP_PASSPHRASE="$PASS" bash "$HERE/restore-check.sh" "$FILE"

echo "== 3. Mənfi hallar"
if run_dump "$SRC" "" >/dev/null 2>&1; then echo "XƏTA: parolsuz yedək alındı"; exit 1; fi
[[ -z "$(ls -A "$WORK/out-$SRC" | grep -v "$(basename "$FILE")" || true)" ]] || { echo "XƏTA: parolsuz halda fayl yarandı"; exit 1; }
echo "   parolsuz: yedək alınmadı, fayl yaranmadı (gözlənilən)"
if run_dump "$SRC" "selftest-qisa-parol-1234567890" -short >/dev/null 2>&1; then echo "XƏTA: 32 simvoldan qısa parolla yedək alındı"; exit 1; fi
no_files "$WORK/out-$SRC-short" || { echo "XƏTA: qısa parolla fayl yarandı"; exit 1; }
echo "   qısa parol (30 simvol): yedək alınmadı (gözlənilən)"
# gpg yalnız birinci sətri götürür: belə sirr səssizcə "selftest-birinci-setir" parolu ilə şifrələnərdi.
if run_dump "$SRC" "selftest-birinci-setir"$'\n'"$PASS" -newline >/dev/null 2>&1; then echo "XƏTA: sətir sonu olan parolla yedək alındı"; exit 1; fi
no_files "$WORK/out-$SRC-newline" || { echo "XƏTA: sətir sonu olan parolla fayl yarandı"; exit 1; }
if run_dump "$SRC" "$PASS"$'\n' -trailnl >/dev/null 2>&1; then echo "XƏTA: sonda sətir sonu olan parolla yedək alındı"; exit 1; fi
if run_dump "$SRC" "$PASS " -space >/dev/null 2>&1; then echo "XƏTA: boşluqlu parolla yedək alındı"; exit 1; fi
no_files "$WORK/out-$SRC-trailnl" && no_files "$WORK/out-$SRC-space" || { echo "XƏTA: boşluqlu parolla fayl yarandı"; exit 1; }
echo "   parolda sətir sonu / boşluq: yedək alınmadı (gözlənilən)"
if BACKUP_PASSPHRASE="yanlış-parol-yanlış-parol-yanlış-parol" bash "$HERE/restore-check.sh" "$FILE" >/dev/null 2>&1; then echo "XƏTA: səhv parolla açıldı"; exit 1; fi
echo "   səhv parol: açılmadı (gözlənilən)"
if run_dump "$NUL" "$PASS" >/dev/null 2>&1; then echo "XƏTA: boş bazanın yedəyi uğurlu sayıldı"; exit 1; fi
no_files "$WORK/out-$NUL" || { echo "XƏTA: boş baza üçün fayl yarandı"; exit 1; }
echo "   boş baza: yedək rədd edildi (gözlənilən)"
if APP_SCHEMAS="public private supabase_migrations yox_sxem" run_dump "$SRC" "$PASS" -strict >/dev/null 2>&1; then echo "XƏTA: olmayan sxem səssizcə ötürüldü"; exit 1; fi
no_files "$WORK/out-$SRC-strict" || { echo "XƏTA: olmayan sxem halında fayl yarandı"; exit 1; }
echo "   olmayan sxem (--strict-names): yedək rədd edildi (gözlənilən)"
# auth/storage hissəsi alınmasa: dump.sh 3 ilə bitir, şifrəli fayl yaranır, restore-check isə onu NATAMAM sayır (3).
set +e
AUTH_SCHEMAS="auth storage yox_sxem" run_dump "$SRC" "$PASS" -partial >/dev/null 2>&1; code=$?
set -e
[[ $code -eq 3 ]] || { echo "XƏTA: natamam yedəkdə dump.sh-in çıxış kodu $code (3 gözlənilirdi)"; exit 1; }
PFILE="$(ls "$WORK/out-$SRC-partial"/*.tar.gpg)"
set +e
out="$(BACKUP_PASSPHRASE="$PASS" bash "$HERE/restore-check.sh" "$PFILE" 2>&1)"; code=$?
sout="$(STRICT=1 BACKUP_PASSPHRASE="$PASS" bash "$HERE/restore-check.sh" "$PFILE" 2>&1)"; scode=$?
set -e
[[ $code -eq 3 ]] && grep -q 'NƏTİCƏ: NATAMAM' <<<"$out" || { echo "XƏTA: natamam yedəyin bərpa sınağı $code ilə bitdi və ya NATAMAM yazmadı"; echo "$out" | tail -5; exit 1; }
[[ $scode -ne 0 ]] && grep -q 'NATAMAM' <<<"$sout" && ! grep -q 'UĞURLU' <<<"$sout" || { echo "XƏTA: STRICT=1 natamam yedəyi uğurlu saydı ($scode)"; echo "$sout" | tail -5; exit 1; }
echo "   natamam yedək: dump.sh 3; restore-check 'NƏTİCƏ: NATAMAM' (3), STRICT=1 ilə '$(grep 'NƏTİCƏ' <<<"$sout")' ($scode) (gözlənilən)"
echo "SELFTEST: UĞURLU"
