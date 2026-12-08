#!/usr/bin/env bash
# submit_answer isti yolunun lokal ölçümü (CONTRACTS-WAVE-3 3.4, 11): S2 migrasiyasından ƏVVƏL və SONRA eyni məlumatla.
# Yalnız lokal Postgres klasteri (supabase/tests/run.sh ilə eyni üsul); heç bir uzaq sistemə qoşulmur.
# İstifadə: PATH="/c/Program Files/PostgreSQL/17/bin:$PATH" bash scripts/bench-answer.sh [tələbə sayı, defolt 40] [təkrar, defolt 3]
set -euo pipefail
export PGCLIENTENCODING=UTF8
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
MIG="$ROOT/supabase/migrations"
B="$ROOT/scripts/bench"
USERS="${1:-40}"
ROUNDS="${2:-3}"
DATA="$ROOT/supabase/.pgtest"
command -v cygpath >/dev/null 2>&1 && DATA="$(cygpath -m "$DATA")"
PGBIN="$(pg_config --bindir)"
[[ -d "$DATA/data" ]] || "$PGBIN/initdb" -D "$DATA/data" -U postgres -A trust -E UTF8 --locale=C >/dev/null
"$PGBIN/pg_ctl" -D "$DATA/data" -o "-p 54329 -k \"$DATA\" -c listen_addresses=" -l "$DATA/log" -w start >/dev/null
trap '"$PGBIN/pg_ctl" -D "$DATA/data" -m fast stop >/dev/null' EXIT
export PGHOST="$DATA" PGPORT=54329 PGUSER=postgres
psql -d postgres -q -X -c "drop database if exists karyeram_bench" -c "create database karyeram_bench" >/dev/null
run() { psql -d karyeram_bench -v ON_ERROR_STOP=1 -q -X "$@"; }
run -f "$ROOT/supabase/tests/00_supabase_stub.sql" >/dev/null
AFTER="$MIG/20261209000002_stats_milestones.sql"
for f in "$MIG"/*.sql; do [[ "$f" == "$AFTER" ]] || run -f "$f" >/dev/null; done
echo "== məlumat yüklənir"
run -f "$B/answer_seed.sql" >/dev/null
run -At -c "select 'answers=' || (select count(*) from public.answers) || ' views=' || (select count(*) from public.question_views) || ' cards=' || (select count(*) from public.srs_cards)"
off=0
measure() { # $1 = ad
  off=$((off + 300))
  run -v run="$1" -v users="$USERS" -v offset="$off" -f "$B/answer_measure.sql" | grep "|"
}
echo "== ƏVVƏL (S2-siz), isinmə + $ROUNDS ölçüm; sütunlar: run|n|mean|p50|p95|p99 (ms)"
measure before_warmup >/dev/null
for i in $(seq 1 "$ROUNDS"); do measure "before_$i"; done
echo "== S2 migrasiyası (geriyə doldurma daxil)"
t0=$(date +%s%3N); run -f "$AFTER" >/dev/null; t1=$(date +%s%3N)
echo "migrasiya: $((t1 - t0)) ms; user_stats=$(run -At -c 'select count(*) from public.user_stats') feed_events=$(run -At -c 'select count(*) from public.feed_events')"
echo "== SONRA (S2 ilə), isinmə + $ROUNDS ölçüm"
measure after_warmup >/dev/null
for i in $(seq 1 "$ROUNDS"); do measure "after_$i"; done
echo "== cəm"
run -At -c "select split_part(run, '_', 1) as faza, count(*), round(avg(ms)::numeric, 3), round(percentile_cont(0.5) within group (order by ms)::numeric, 3), round(percentile_cont(0.95) within group (order by ms)::numeric, 3), round(percentile_cont(0.99) within group (order by ms)::numeric, 3) from bench_answer where run not like '%warmup' group by 1 order by 1"
