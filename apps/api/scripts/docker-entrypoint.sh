#!/bin/sh
set -e

log() {
  echo "$(date -u +'%Y-%m-%dT%H:%M:%SZ') $*"
}

die() {
  log "ERROR: $*"
  exit 1
}

log "OpenAthlete API entrypoint starting"

if [ -z "$DATABASE_URL" ]; then
  die "DATABASE_URL is required"
fi

case "$DATABASE_URL" in
  postgresql://*|postgres://*) ;;
  *) die "DATABASE_URL must start with postgresql:// or postgres://" ;;
esac

if [ -n "$REDIS_URL" ]; then
  case "$REDIS_URL" in
    redis://*|rediss://*) ;;
    *) die "REDIS_URL must start with redis:// or rediss://" ;;
  esac
fi

APP_ROLE="${APP_ROLE:-api}"
log "APP_ROLE=$APP_ROLE"

# The worker only consumes queues: migrations and the Strava webhook
# subscription are the API container's job.
if [ "$APP_ROLE" = "worker" ]; then
  log "Starting worker (node dist/main.js)"
  cd /app/apps/api
  if [ "$(id -u)" = "0" ]; then
    exec su-exec openathlete node dist/main.js
  fi
  exec node dist/main.js
fi

if [ "${SKIP_MIGRATIONS:-false}" = "true" ]; then
  log "Skipping database migrations (SKIP_MIGRATIONS=true)"
else
  log "Running prisma migrate deploy..."
  cd /app/libs/database
  if ! prisma migrate deploy; then
    die "prisma migrate deploy failed"
  fi
  log "Migrations completed successfully"
fi

log "Starting NestJS (node dist/main.js)"
cd /app/apps/api

# Start the API in the background: Strava's webhook verification (below)
# calls back into this same server, so it must already be listening before
# we ask Strava to create the subscription.
if [ "$(id -u)" = "0" ]; then
  su-exec openathlete node dist/main.js &
else
  node dist/main.js &
fi
API_PID=$!
trap 'kill -TERM "$API_PID" 2>/dev/null' TERM INT

if [ -n "$STRAVA_CLIENT_ID" ] && [ -n "$STRAVA_CLIENT_SECRET" ] && [ -n "$STRAVA_WEBHOOK_URL" ] && [ -n "$STRAVA_WEBHOOK_TOKEN" ]; then
  log "Ensuring Strava webhook subscription..."
  # Give the API a moment to finish starting up and bind its port.
  sleep 5
  if ! node /app/apps/api/scripts/ensure-strava-webhook.mjs; then
    log "WARNING: Failed to ensure Strava webhook subscription (continuing startup)"
  fi
else
  log "Strava webhook env vars not fully set, skipping webhook subscription check"
fi

wait "$API_PID"
