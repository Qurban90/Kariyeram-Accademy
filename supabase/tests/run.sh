#!/usr/bin/env bash
# DB testləri. DATABASE_URL verilibsə ona qoşulur (CI), yoxsa lokal Postgres klasteri açır.
set -euo pipefail
# Fayllar UTF-8-dir; Windows-da psql defolt olaraq konsol kod səhifəsini seçə bilər
# və Azərbaycan hərfləri bazada zədələnər. Həmişə UTF-8 müştəri kodlaşdırması.
export PGCLIENTENCODING="${PGCLIENTENCODING:-UTF8}"
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/.." && pwd)"
MIG="$ROOT/migrations"

run_sql() { psql "$URL" -v ON_ERROR_STOP=1 -q -X "$@"; }

if [[ -n "${DATABASE_URL:-}" ]]; then
  URL="$DATABASE_URL"
else
  PGBIN="$(pg_config --bindir 2>/dev/null || echo /usr/lib/postgresql/16/bin)"
  DATA="$ROOT/.pgtest"
  # Windows (Git Bash): native postgres.exe /c/... yolunu başa düşmür və pg_ctl -o sətri MSYS tərəfindən çevrilmir: C:/... formatı.
  # Linux-da cygpath yoxdur, yol dəyişmir.
  # Windows-da initdb defolt olaraq WIN1252 seçir (Azərbaycan hərfləri yazılmır): klaster UTF8 yaradılır.
  INITDB_OPTS=()
  if command -v cygpath >/dev/null 2>&1; then DATA="$(cygpath -m "$DATA")"; INITDB_OPTS=(-E UTF8 --locale=C); fi
  # libpq URI-də boşluq olmaz (məs. "KARYERAM ACC"): %20 ilə kodlanır; boşluqsuz yolda dəyişmir.
  HOST="${DATA// /%20}"
  AS=()
  if [[ "$(id -u)" == "0" ]]; then AS=(runuser -u postgres --); fi
  if [[ ! -d "$DATA/data" ]]; then
    mkdir -p "$DATA"; [[ ${#AS[@]} -gt 0 ]] && chown -R postgres "$DATA"
    "${AS[@]}" "$PGBIN/initdb" -D "$DATA/data" -U postgres -A trust "${INITDB_OPTS[@]}" >/dev/null
  fi
  # -k yolu qoşa dırnaqda: pg_ctl -o sətrini qabıqdan (Linux: sh, Windows: cmd) keçirir, boşluqlu yol bölünməsin.
  # listen_addresses= (boş, TCP yox): cmd '' dırnaqlarını silmir, boş dəyər hər iki qabıqda eynidir.
  "${AS[@]}" "$PGBIN/pg_ctl" -D "$DATA/data" -o "-p 54329 -k \"$DATA\" -c listen_addresses=" -l "$DATA/log" -w start >/dev/null
  trap '"${AS[@]}" "$PGBIN/pg_ctl" -D "$DATA/data" -m fast stop >/dev/null' EXIT
  URL="postgresql://postgres@/postgres?host=$HOST&port=54329"
  psql "$URL" -q -X -c "drop database if exists karyeram_test" -c "create database karyeram_test" >/dev/null
  URL="postgresql://postgres@/karyeram_test?host=$HOST&port=54329"
fi

run_sql -f "$HERE/00_supabase_stub.sql" >/dev/null
for f in "$MIG"/*.sql; do run_sql -f "$f" >/dev/null; done
# Köhnə testlər abunə qaydasını yoxlayır: pulsuz mərhələ bayrağı söndürülür (14_free_access onu ayrıca yoxlayır).
run_sql -c "update public.app_config set free_access = false" >/dev/null
for t in "$HERE"/*.test.sql; do
  echo "== $(basename "$t")"
  run_sql -f "$t" 2>&1 | sed -n 's/^.*NOTICE:  //p; /FAIL/p; /BÜTÜN/p; /ERROR/p'
done
