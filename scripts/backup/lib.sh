#!/usr/bin/env bash
# restore-check.sh və selftest.sh üçün ortaq köməkçilər: müvəqqəti (atılan) Postgres klasteri.
# Klaster öz qovluğunda yaradılır, yalnız Unix soketində dinləyir (TCP yox) və skript bitəndə silinir:
# heç bir mövcud bazaya və ya serverə toxunulmur. Üsul supabase/tests/run.sh ilə eynidir.

pg_find_bin() {
  if [[ -n "${PG_BIN:-}" ]]; then echo "$PG_BIN"; return; fi
  local d
  if d="$(pg_config --bindir 2>/dev/null)" && [[ -x "$d/initdb" || -x "$d/initdb.exe" ]]; then echo "$d"; return; fi
  for d in "/c/Program Files/PostgreSQL/17/bin" /usr/lib/postgresql/17/bin /usr/local/opt/postgresql@17/bin /opt/homebrew/opt/postgresql@17/bin; do
    if [[ -x "$d/initdb" || -x "$d/initdb.exe" ]]; then echo "$d"; return; fi
  done
  echo "::error::PostgreSQL 17 alətləri tapılmadı (initdb, pg_restore, psql). PG_BIN=<bin qovluğu> verin." >&2
  return 1
}

# İstifadə: cluster_start <qovluq>. PGHOST/PGPORT/PGUSER-i bu klasterə yönəldir; istehsal üçün qoyulmuş
# libpq dəyişənlərini (parol, SSL, xidmət faylı) silir ki, səhvən uzaq bazaya qoşulma olmasın.
cluster_start() {
  local dir="$1"
  unset PGPASSWORD PGSSLMODE PGSERVICE PGSERVICEFILE PGPASSFILE PGDATABASE PGHOSTADDR PGOPTIONS DATABASE_URL
  CL_PORT="${CL_PORT:-$((55000 + RANDOM % 4000))}"
  CL_AS=()
  if [[ "$(id -u)" == "0" ]]; then CL_AS=(runuser -u postgres --); fi
  local initdb_opts=(-E UTF8 --locale=C)
  if command -v cygpath >/dev/null 2>&1; then dir="$(cygpath -m "$dir")"; fi
  CL_DIR="$dir"
  mkdir -p "$CL_DIR"
  [[ ${#CL_AS[@]} -gt 0 ]] && chown -R postgres "$CL_DIR"
  "${CL_AS[@]}" "$PGB/initdb" -D "$CL_DIR/data" -U postgres -A trust "${initdb_opts[@]}" >/dev/null
  "${CL_AS[@]}" "$PGB/pg_ctl" -D "$CL_DIR/data" -o "-p $CL_PORT -k \"$CL_DIR\" -c listen_addresses=" -l "$CL_DIR/log" -w start >/dev/null
  export PGHOST="$CL_DIR" PGPORT="$CL_PORT" PGUSER=postgres
}

cluster_stop() {
  [[ -n "${CL_DIR:-}" && -d "$CL_DIR/data" ]] || return 0
  "${CL_AS[@]}" "$PGB/pg_ctl" -D "$CL_DIR/data" -m fast stop >/dev/null 2>&1 || true
}

# Arxivdəki hər cədvəlin sətir sayı ("schema.cədvəl<TAB>say"): COPY blokundakı sətirlər.
archive_counts() {
  "$PGB/pg_restore" --data-only -f - "$1" | awk '
    { sub(/\r$/, "") }
    /^COPY .* FROM stdin;$/ { t = $2; n = 0; inb = 1; next }
    inb && $0 == "\\." { print t "\t" n; inb = 0; next }
    inb { n++ }'
}
