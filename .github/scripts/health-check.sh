#!/usr/bin/env bash
# İşləklik yoxlaması (D-1004): veb sayt, baza (PostgREST) və Edge API cavab verirmi.
# İstifadə: bash .github/scripts/health-check.sh [web] [rest] [api]
# Mühit: WEB_URL; SUPABASE_URL və ANON_KEY (verilməsə public-env.sh-in yazdığı EXPO_PUBLIC_SUPABASE_URL və
# EXPO_PUBLIC_SUPABASE_ANON_KEY; anon açar ictimaidir, RLS qoruyur); ATTEMPTS (3), DELAY (saniyə, 10), TIMEOUT (20).
#
# Qaydalar (nə "işləyir" sayılır):
#   web  — 200 və HTML.
#   rest — GET /rest/v1/app_config (anon üçün açıq 3 sütundan biri) → 200 və "maintenance" sahəli sətri olan JSON
#          massivi (boş [] → XƏTA). Bu, real baza sorğusudur.
#   api  — POST /functions/v1/api/health anon açarla. Anon açar istifadəçi deyil, ona görə funksiyanın ÖZÜ
#          401 {"error":"unauthorized"} qaytarır: bu "funksiya işə düşdü, kod işləyir" deməkdir. 426 upgrade_required
#          da funksiyanın öz cavabıdır. 503 {"error":"maintenance"} texniki iş rejimidir (xəbərdarlıq, xəta yox).
#          Şlüzün öz 401-i (açar səhv/format dəyişib), 5xx, cavabsızlıq (000) → XƏTA.
# Hər yoxlama ATTEMPTS dəfə təkrarlanır (soyuq başlanğıc, qısa şəbəkə qırılması); sonuncu da alınmasa skript 1 ilə bitir.
set -uo pipefail

WEB_URL="${WEB_URL:-https://qurban90.github.io/Kariyeram-Accademy/}"
SUPABASE_URL="${SUPABASE_URL:-${EXPO_PUBLIC_SUPABASE_URL:-}}"
ANON_KEY="${ANON_KEY:-${EXPO_PUBLIC_SUPABASE_ANON_KEY:-}}"
ATTEMPTS="${ATTEMPTS:-3}"
DELAY="${DELAY:-10}"
TIMEOUT="${TIMEOUT:-20}"
SUMMARY="${GITHUB_STEP_SUMMARY:-/dev/null}"
BODY="$(mktemp)"
trap 'rm -f "$BODY"' EXIT

failed=0
report() { # report <ad> <status: ok|warn|fail> <mətn>
  case "$2" in
    ok) echo "OK    $1: $3" ;;
    warn) echo "::warning::$1: $3" ;;
    fail) echo "::error::$1: $3"; failed=1 ;;
  esac
  echo "- **$1**: $2 — $3" >> "$SUMMARY"
}

# Bir sorğu. Çıxış: HTTP kodu (cavab yoxdursa 000); gövdə $BODY-də.
req() { : > "$BODY"; curl -sS -o "$BODY" -w '%{http_code}' --max-time "$TIMEOUT" "$@" 2>/dev/null || true; }
snippet() { tr -d '\r\n' < "$BODY" | head -c 160; }

# classify_<ad> <kod> → "ok|warn|fail<TAB>mətn"
classify_web() {
  if [[ "$1" == 200 ]] && grep -qi '<html' "$BODY"; then printf 'ok\t200, səhifə açılır'
  else printf 'fail\tkod %s (200 və HTML gözlənilirdi)' "$1"; fi
}
classify_rest() {
  if [[ "$1" == 200 ]] && [[ "$(head -c 1 "$BODY")" == "[" ]]; then
    # Boş massiv ([]) sağlam sayılmır: app_config sətri yoxdur və ya anon onu oxuya bilmir (RLS/icazə dəyişib).
    if ! grep -q '"maintenance"' "$BODY"; then printf 'fail\t200, amma cavabda app_config sətri yoxdur (%s): cədvəl boşdur və ya anon oxuya bilmir (RLS/icazə)' "$(snippet)"
    elif grep -q '"maintenance":true' "$BODY"; then printf 'warn\t200, amma texniki iş rejimi AÇIQDIR (app_config.maintenance)'
    else printf 'ok\t200, baza cavab verir'; fi
  else printf 'fail\tkod %s, cavab: %s' "$1" "$(snippet)"; fi
}
classify_api() {
  if [[ "$1" == 401 ]] && grep -q '"error":"unauthorized"' "$BODY"; then printf 'ok\t401 unauthorized (funksiyanın öz cavabı: işə düşür)'
  elif [[ "$1" == 426 ]] && grep -q '"error":"upgrade_required"' "$BODY"; then printf 'ok\t426 upgrade_required (funksiyanın öz cavabı)'
  elif [[ "$1" == 503 ]] && grep -q '"error":"maintenance"' "$BODY"; then printf 'warn\t503 maintenance: texniki iş rejimi açıqdır'
  elif [[ "$1" == 401 ]]; then printf 'fail\t401, amma funksiyadan yox, şlüzdən (anon açar qəbul olunmur?): %s' "$(snippet)"
  else printf 'fail\tkod %s (cavab yoxdursa 000), cavab: %s' "$1" "$(snippet)"; fi
}

probe() { # probe <ad> <curl arqumentləri...>
  local name="$1"; shift
  local i n code res
  for ((i = 1; i <= ATTEMPTS; i++)); do
    n=$i; code=$(req "$@")
    res=$("classify_$name" "$code")
    [[ "${res%%$'\t'*}" != fail ]] && break
    (( i < ATTEMPTS )) && sleep "$DELAY"
  done
  report "$name" "${res%%$'\t'*}" "${res#*$'\t'} (cəhd $n/$ATTEMPTS)"
}

need_backend() {
  if [[ -z "$SUPABASE_URL" || -z "$ANON_KEY" || "$SUPABASE_URL" == *example.invalid* ]]; then
    report "$1" fail "Supabase ünvanı və ya anon açar yoxdur (SUPABASE_ACCESS_TOKEN / SUPABASE_PROJECT_REF sirləri?)"
    return 1
  fi
}

[[ $# -gt 0 ]] || set -- web rest api
echo "### İşləklik yoxlaması ($(date -u '+%Y-%m-%d %H:%M') UTC)" >> "$SUMMARY"
for what in "$@"; do
  case "$what" in
    web) probe web -L "$WEB_URL" ;;
    rest) need_backend rest && probe rest "$SUPABASE_URL/rest/v1/app_config?select=maintenance&limit=1" \
            -H "apikey: $ANON_KEY" -H "authorization: Bearer $ANON_KEY" ;;
    api) need_backend api && probe api -X POST "$SUPABASE_URL/functions/v1/api/health" \
            -H "apikey: $ANON_KEY" -H "authorization: Bearer $ANON_KEY" -H 'content-type: application/json' --data '{}' ;;
    *) echo "Naməlum yoxlama: $what (web, rest, api)" >&2; exit 2 ;;
  esac
done
exit $failed
