#!/usr/bin/env bash
# ==============================================================================
# Siri Samruddhi Gold Palace — Daily Production PostgreSQL Backup Script
# Usage:
#   chmod +x /var/www/siriempdashboard/siriempdashboard/deploy/backup_db.sh
#   /var/www/siriempdashboard/siriempdashboard/deploy/backup_db.sh
#
# Restore example:
#   gunzip -c /var/backups/siriempdashboard/sirisamruddhi_YYYY-MM-DD_HHMMSS.sql.gz | \
#     PGPASSWORD=palace2026 psql -h localhost -U siriuser -d sirisamruddhi
# ==============================================================================
set -euo pipefail

APP_DIR="${APP_DIR:-/var/www/siriempdashboard/siriempdashboard}"
ENV_FILE="${ENV_FILE:-$APP_DIR/backend/.env}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/siriempdashboard}"
RETENTION_DAYS="${RETENTION_DAYS:-30}"
LOG_FILE="${LOG_FILE:-/var/log/siriempdashboard_backup.log}"
TIMESTAMP="$(date +%Y-%m-%d_%H%M%S)"

mkdir -p "$BACKUP_DIR"
mkdir -p "$(dirname "$LOG_FILE")"

log() {
  echo "[$(date '+%Y-%m-%d %H:%M:%S')] $*" | tee -a "$LOG_FILE"
}

if [[ ! -f "$ENV_FILE" ]]; then
  log "ERROR: .env file not found at $ENV_FILE"
  exit 1
fi

RAW_DB_URL="$(grep -E '^DATABASE_URL=' "$ENV_FILE" | head -n 1 | cut -d'=' -f2- | tr -d '"' | tr -d "'" | tr -d '\r')"
if [[ -z "$RAW_DB_URL" ]]; then
  log "ERROR: DATABASE_URL not set in $ENV_FILE"
  exit 1
fi

# Parse PostgreSQL URL cleanly via Python (strips +psycopg2 and ?options=...)
eval "$(python3 - "$RAW_DB_URL" <<'PYEOF'
import sys, urllib.parse as up, shlex
raw = sys.argv[1].replace("postgresql+psycopg2://", "postgresql://").replace("postgres+psycopg2://", "postgres://")
u = up.urlparse(raw)
qs = up.parse_qs(u.query)
schema = ""
for opt in qs.get("options", []):
    if "search_path=" in opt:
        schema = opt.split("search_path=")[-1].split(",")[0].strip()
print(f"DB_HOST={shlex.quote(u.hostname or 'localhost')}")
print(f"DB_PORT={shlex.quote(str(u.port or 5432))}")
print(f"DB_USER={shlex.quote(up.unquote(u.username or 'postgres'))}")
print(f"DB_PASS={shlex.quote(up.unquote(u.password or ''))}")
print(f"DB_NAME={shlex.quote(u.path.lstrip('/'))}")
print(f"DB_SCHEMA={shlex.quote(schema)}")
PYEOF
)"

BACKUP_FILE="$BACKUP_DIR/${DB_NAME}_${TIMESTAMP}.sql.gz"
TMP_FILE="${BACKUP_FILE}.tmp"

log "Starting daily PostgreSQL backup for database '$DB_NAME' (schema: '${DB_SCHEMA:-all}')..."

export PGPASSWORD="$DB_PASS"
PG_DUMP_ARGS=(-h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" --no-owner --no-acl)
if [[ -n "$DB_SCHEMA" ]]; then
  PG_DUMP_ARGS+=(--schema="$DB_SCHEMA")
fi

if pg_dump "${PG_DUMP_ARGS[@]}" "$DB_NAME" | gzip -9 > "$TMP_FILE"; then
  if [[ -s "$TMP_FILE" ]] && gzip -t "$TMP_FILE"; then
    mv "$TMP_FILE" "$BACKUP_FILE"
    chmod 600 "$BACKUP_FILE"
    SIZE_HUMAN="$(du -h "$BACKUP_FILE" | cut -f1)"
    log "SUCCESS: Backup created at $BACKUP_FILE ($SIZE_HUMAN)"
  else
    rm -f "$TMP_FILE"
    log "ERROR: Backup verification failed (empty or corrupt gzip)."
    exit 1
  fi
else
  rm -f "$TMP_FILE"
  log "ERROR: pg_dump failed."
  exit 1
fi
unset PGPASSWORD

# Prune backups older than RETENTION_DAYS
DELETED_COUNT="$(find "$BACKUP_DIR" -type f -name "*.sql.gz" -mtime +"$RETENTION_DAYS" -print -delete | wc -l)"
log "Cleanup complete: removed $DELETED_COUNT local backup(s) older than $RETENTION_DAYS days."

# Optional: Upload to Google Drive via rclone (set GDRIVE_RCLONE_REMOTE in backend/.env, e.g. gdrive:siriempdashboard_backups)
GDRIVE_REMOTE="${GDRIVE_RCLONE_REMOTE:-$(grep -E '^GDRIVE_RCLONE_REMOTE=' "$ENV_FILE" | head -n 1 | cut -d'=' -f2- | tr -d '"' | tr -d "'" | tr -d '\r' || true)}"
if [[ -n "$GDRIVE_REMOTE" ]]; then
  if command -v rclone >/dev/null 2>&1; then
    if rclone copy "$BACKUP_FILE" "$GDRIVE_REMOTE/" >> "$LOG_FILE" 2>&1; then
      log "SUCCESS: Uploaded $BACKUP_FILE to Google Drive ($GDRIVE_REMOTE/)"
      rclone delete "$GDRIVE_REMOTE/" --min-age "${RETENTION_DAYS}d" >> "$LOG_FILE" 2>&1 || true
    else
      log "WARNING: Google Drive upload failed for $BACKUP_FILE"
    fi
  else
    log "WARNING: GDRIVE_RCLONE_REMOTE is set ($GDRIVE_REMOTE) but rclone is not installed."
  fi
fi
