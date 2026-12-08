#!/usr/bin/env bash
# Lokal Supabase (+ LiveKit dev) ilə end-to-end testlər. Əvvəlcə: npx supabase start, functions serve.
set -euo pipefail
eval "$(npx supabase status -o env 2>/dev/null | sed 's/^/export /')"
# Funksiyalar `npx supabase functions serve --env-file supabase/functions/.env.local` ilə işləyir (docs/TESTING.md).
# Girişsiz marşrutlar (public/*) RATE_LIMIT_SALT-sız 503 verir: fayl yoxdursa və ya sirr qısadırsa əvvəlcədən dayan.
ENV_LOCAL="$(dirname "$0")/../../supabase/functions/.env.local"
SALT="$(grep -E '^RATE_LIMIT_SALT=' "$ENV_LOCAL" 2>/dev/null | tail -1 | cut -d= -f2- || true)"
# Windows-da (CRLF ilə saxlanmış .env.local) sətrin sonundakı \r uzunluğa daxil olmasın: 31 simvollu sirr 32 sayılardı.
SALT="${SALT%$'\r'}"
if [[ ${#SALT} -lt 32 ]]; then
  echo "supabase/functions/.env.local-da RATE_LIMIT_SALT (>= 32 simvol) yoxdur: docs/TESTING.md nümunəsinə baxın, sonra functions serve-i yenidən başladın." >&2
  exit 1
fi
export SUPABASE_URL="$API_URL" SUPABASE_ANON_KEY="$ANON_KEY" SUPABASE_SERVICE_KEY="$SERVICE_ROLE_KEY" SUPABASE_DB_URL="$DB_URL" MAILPIT="$MAILPIT_URL"
export LIVEKIT_HTTP="${LIVEKIT_HTTP:-http://127.0.0.1:7880}" LIVEKIT_API_KEY="${LIVEKIT_API_KEY:-devkey}" LIVEKIT_API_SECRET="${LIVEKIT_API_SECRET:-secret}"
npx vitest run -c vitest.integration.config.ts "$@"
