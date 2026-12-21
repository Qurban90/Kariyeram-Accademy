#!/usr/bin/env bash
# Bazanın şifrələnmiş yedəyi (D-1003). GitHub Actions-da `.github/workflows/backup.yml` işlədir; lokal yoxlama: `selftest.sh`.
#
# Qoşulma yalnız libpq mühit dəyişənlərindən gəlir (PGHOST, PGPORT, PGUSER, PGPASSWORD, PGDATABASE, PGSSLMODE):
# parol əmr sətrinə düşmür və jurnala çap olunmur.
#
# Nəticə: OUT_DIR-də bir fayl `karyeram-db-<UTC vaxt>.tar.gpg` (AES-256, parol BACKUP_PASSPHRASE-dən). İçində:
#   app.dump           public, private, supabase_migrations sxemləri (cədvəllər + məlumat; pg_dump custom formatı)
#   auth_storage.dump  auth (hesablar) və storage (bucket-lər, faylların METADATASI; faylların özü yox)
#   manifest.tsv       arxivdəki hər cədvəlin sətir sayı (bərpa yoxlaması bununla tutuşdurur)
#   toc-*.txt          pg_restore --list çıxışı
# Açıq (şifrəsiz) fayllar yalnız WORK_DIR-də yaranır və skript bitəndə silinir.
#
# Çıxış kodu: 0 = hər şey alındı; 3 = app.dump alındı, auth/storage alınmadı (şifrəli fayl yenə yaranır, iş axını
# sonda qırmızı olur); başqa = yedək yoxdur.
#
# Jurnal ictimaidir (repo açıqdır): sətir sayları, e-poçt və ya cədvəl məzmunu çap olunmur, yalnız ölçü və say.
set -euo pipefail
export PGCLIENTENCODING=UTF8

OUT_DIR="${OUT_DIR:-backup-out}"
MIN_BYTES="${MIN_BYTES:-50000}"
# Bu cədvəllər arxivdə boş olarsa yedək "sınıq" sayılır (boş və ya səhv bazaya qoşulma).
REQUIRE_NONEMPTY="${REQUIRE_NONEMPTY:-public.questions public.subjects public.profiles auth.users}"
APP_SCHEMAS="${APP_SCHEMAS:-public private supabase_migrations}"
AUTH_SCHEMAS="${AUTH_SCHEMAS:-auth storage}"
# Supabase-in postgres roluna oxuma icazəsi vermədiyi daxili cədvəllər (Supabase-in öz köçürmə bələdçisi də bunları çıxarır).
# pg_dump "permission denied for table X" yazsa, X-i bura əlavə edin (məs. EXCLUDE_TABLES="... auth.x").
EXCLUDE_TABLES="${EXCLUDE_TABLES:-storage.buckets_vectors storage.vector_indexes}"

die() { echo "::error::$*" >&2; exit 1; }
note() { echo "$*"; }

# ---------- 1. Parol: yoxdursa heç nə etmirik (şifrəsiz fayl heç vaxt yaranmır) ----------
[[ -n "${BACKUP_PASSPHRASE:-}" ]] || die "BACKUP_PASSPHRASE sirri yoxdur: yedək alınmadı (şifrəsiz yedək yüklənmir). docs/BACKUP.md, 'Bir dəfəlik quraşdırma'."
(( ${#BACKUP_PASSPHRASE} >= 32 )) || die "BACKUP_PASSPHRASE 32 simvoldan qısadır. Uzun təsadüfi parol yaradın: openssl rand -hex 32 (docs/BACKUP.md, addım 1)."
# gpg --passphrase-fd parolun yalnız BİRİNCİ sətrini götürür: sirrə səhvən Enter (sətir sonu) düşsə, parol səssizcə
# qısalır (və ya boş qalır), geri açma yoxlaması isə yenə keçir. Ona görə boşluq, sətir sonu, tab və idarə simvolu qadağandır.
# Yoxlama baytla aparılır (LC_ALL=C): Azərbaycan hərfləri kimi UTF-8 simvollar mane olmur. Dəyər çap olunmur.
if [[ "$(printf '%s' "$BACKUP_PASSPHRASE" | LC_ALL=C tr -d '\001-\040\177' | wc -c)" -ne "$(printf '%s' "$BACKUP_PASSPHRASE" | wc -c)" ]]; then
  die "BACKUP_PASSPHRASE-də boşluq, sətir sonu (Enter), tab və ya başqa görünməz simvol var: gpg yalnız birinci sətri götürərdi və parol zəifləyərdi. Sirri boşluqsuz, bir sətir kimi yenidən yazın (docs/BACKUP.md, addım 1)."
fi

# ---------- 2. Alətlər ----------
if [[ -n "${PG_BIN:-}" ]]; then PATH="$PG_BIN:$PATH"; fi
for t in pg_dump pg_restore psql gpg tar sha256sum; do command -v "$t" >/dev/null || die "'$t' tapılmadı."; done
DUMP_MAJOR=$(pg_dump --version | sed -E 's/.* ([0-9]+)(\.[0-9]+)?.*/\1/')

mkdir -p "$OUT_DIR"
OUT_ABS="$(cd "$OUT_DIR" && pwd)"
WORK="$(mktemp -d)"
GNUPGHOME="$WORK/gnupg"; export GNUPGHOME
mkdir -p "$GNUPGHOME"; chmod 700 "$GNUPGHOME" 2>/dev/null || true
cleanup() {
  gpgconf --kill gpg-agent >/dev/null 2>&1 || true
  # Açıq faylları silirik (runner onsuz da iş bitəndə silinir; lokal işə salmada vacibdir).
  if command -v shred >/dev/null 2>&1; then find "$WORK" -type f -exec shred -u {} + 2>/dev/null || true; fi
  rm -rf "$WORK"
}
trap cleanup EXIT
cd "$WORK"

# ---------- 3. Server versiyası: pg_dump serverdən köhnə olmamalıdır ----------
export PGCONNECT_TIMEOUT="${PGCONNECT_TIMEOUT:-20}"
SERVER_NUM=$(psql -X -At -v ON_ERROR_STOP=1 -c 'show server_version_num') || die "Bazaya qoşulmaq alınmadı (host, istifadəçi və ya parol səhvdir; GitHub-da Session pooler ünvanı lazımdır: docs/BACKUP.md)."
SERVER_NUM="${SERVER_NUM//$'\r'/}"
SERVER_MAJOR=$(( SERVER_NUM / 10000 ))
(( DUMP_MAJOR >= SERVER_MAJOR )) || die "pg_dump $DUMP_MAJOR server $SERVER_MAJOR-dən köhnədir: postgresql-client-$SERVER_MAJOR quraşdırın."
note "Server: Postgres $SERVER_MAJOR; pg_dump: $DUMP_MAJOR."

STAMP=$(date -u +%Y%m%d-%H%M)
schema_args() { local a=() s; for s in $1; do a+=(-n "$s"); done; printf '%s\n' "${a[@]}"; }
mapfile -t APP_N < <(schema_args "$APP_SCHEMAS")
mapfile -t AUTH_N < <(schema_args "$AUTH_SCHEMAS")
EXCL=(); for t in $EXCLUDE_TABLES; do EXCL+=(--exclude-table="$t"); done

# Custom format (-Fc): sıxılmış, pg_restore ilə istənilən cədvəli ayrıca bərpa etmək olur.
# --lock-wait-timeout: uzun kilid olsa yedək asılı qalmır, xəta ilə bitir.
# --strict-names: siyahıdakı sxem bazada yoxdursa pg_dump xəta verir (onsuz səssizcə ötürərdi və yedək natamam qalardı).
# Qeyd: app.dump və auth_storage.dump iki ayrı anın şəklidir (aradakı saniyələr): docs/BACKUP.md, "Hədlər".

# ---------- 4. Tətbiq məlumatı (vacib hissə) ----------
note "1/2: tətbiq sxemləri ($APP_SCHEMAS)..."
pg_dump --no-password -Fc --lock-wait-timeout=60s --strict-names "${APP_N[@]}" -f app.dump || die "pg_dump (tətbiq sxemləri) alınmadı."

# ---------- 5. Hesablar və fayl metadatası (alınmasa da tətbiq hissəsi saxlanılır) ----------
partial=0
note "2/2: auth və storage ($AUTH_SCHEMAS)..."
if ! pg_dump --no-password -Fc --lock-wait-timeout=60s --strict-names "${AUTH_N[@]}" "${EXCL[@]}" -f auth_storage.dump; then
  echo "::error::pg_dump (auth/storage) alınmadı: yalnız tətbiq hissəsi saxlanılır. Yuxarıdakı xətaya baxın (icazə xətasıdırsa cədvəli EXCLUDE_TABLES-ə əlavə edin)."
  rm -f auth_storage.dump; partial=3
fi

# ---------- 6. Sağlamlıq yoxlaması: ölçü, mündəricat, əsas cədvəllərin sətirləri ----------
# Arxivdəki hər cədvəlin sətir sayı: COPY blokundakı sətirlər (bir sətir = bir qeyd; Windows-da \r atılır).
count_rows() {
  pg_restore --data-only -f - "$1" | awk '
    { sub(/\r$/, "") }
    /^COPY .* FROM stdin;$/ { t = $2; n = 0; inb = 1; next }
    inb && $0 == "\\." { print t "\t" n; inb = 0; next }
    inb { n++ }'
}
: > manifest.tsv
for f in app.dump auth_storage.dump; do
  [[ -f "$f" ]] || continue
  size=$(wc -c < "$f" | tr -d ' ')
  pg_restore --list "$f" > "toc-${f%.dump}.txt" || die "$f oxunmur (pg_restore --list alınmadı): arxiv sınıqdır."
  entries=$(grep -c '^[0-9]' "toc-${f%.dump}.txt" || true)
  data=$(grep -c ' TABLE DATA ' "toc-${f%.dump}.txt" || true)
  count_rows "$f" | sed "s/^/$f\t/" >> manifest.tsv
  note "  $f: $size bayt, mündəricatda $entries element, $data cədvəlin məlumatı."
  (( data > 0 )) || die "$f-də heç bir cədvəl məlumatı yoxdur."
  if [[ "$f" == app.dump ]] && (( size < MIN_BYTES )); then die "app.dump çox kiçikdir ($size < $MIN_BYTES bayt): boş baza və ya səhv qoşulma."; fi
done
missing=0
for t in $REQUIRE_NONEMPTY; do
  # auth hissəsi alınmayıbsa auth cədvəlləri yoxlanmır (artıq xəta verilib).
  [[ $partial -ne 0 && "$t" == auth.* ]] && continue
  n=$(awk -F'\t' -v t="$t" '$2 == t { print $3 }' manifest.tsv | head -1)
  if [[ -z "$n" || "$n" == 0 ]]; then echo "::error::Əsas cədvəl boşdur və ya arxivdə yoxdur: $t"; missing=1; fi
done
(( missing == 0 )) || die "Yedək natamamdır (əsas cədvəl boş)."
note "  Əsas cədvəllər boş deyil: $REQUIRE_NONEMPTY"
{
  echo -e "#meta\tcreated_utc\t$STAMP"
  echo -e "#meta\tserver_major\t$SERVER_MAJOR"
  echo -e "#meta\tpg_dump\t$(pg_dump --version)"
  echo -e "#meta\tpartial\t$partial"
} >> manifest.tsv

# ---------- 7. Şifrələmə (AES-256, parol fd 3-dən: əmr sətrinə və jurnala düşmür) ----------
files=(app.dump manifest.tsv toc-app.txt); [[ -f auth_storage.dump ]] && files+=(auth_storage.dump toc-auth_storage.txt)
tar -cf bundle.tar "${files[@]}"
NAME="karyeram-db-$STAMP.tar.gpg"
gpg --batch --yes --quiet --pinentry-mode loopback --passphrase-fd 3 \
  --symmetric --cipher-algo AES256 --s2k-mode 3 --s2k-digest-algo SHA512 --s2k-count 65011712 --compress-algo none \
  --output "$NAME" bundle.tar 3< <(printf '%s' "$BACKUP_PASSPHRASE")

# Geri açma yoxlaması: şifrəli fayl eyni parolla açılır və içindəki tar baytbabayt eynidir.
want=$(sha256sum bundle.tar | cut -d' ' -f1)
got=$(gpg --batch --quiet --pinentry-mode loopback --passphrase-fd 3 --decrypt "$NAME" 3< <(printf '%s' "$BACKUP_PASSPHRASE") | sha256sum | cut -d' ' -f1)
[[ "$want" == "$got" ]] || die "Şifrəli faylın geri açılması yoxlanışı alınmadı."
mv "$NAME" "$OUT_ABS/$NAME"
enc_size=$(wc -c < "$OUT_ABS/$NAME" | tr -d ' ')
enc_sha=$(sha256sum "$OUT_ABS/$NAME" | cut -d' ' -f1)
note "Hazırdır: $NAME ($enc_size bayt, sha256 $enc_sha). Şifrə açılması yoxlandı."
if [[ -n "${GITHUB_STEP_SUMMARY:-}" ]]; then
  {
    echo "### Baza yedəyi"
    echo "- Fayl: \`$NAME\` ($enc_size bayt)"
    echo "- sha256: \`$enc_sha\`"
    echo "- Postgres $SERVER_MAJOR, pg_dump $DUMP_MAJOR"
    [[ $partial -eq 0 ]] && echo "- Tam: tətbiq + auth/storage" || echo "- **Natamam:** auth/storage alınmadı"
  } >> "$GITHUB_STEP_SUMMARY"
fi
[[ -n "${GITHUB_OUTPUT:-}" ]] && echo "file=$NAME" >> "$GITHUB_OUTPUT"
exit $partial
