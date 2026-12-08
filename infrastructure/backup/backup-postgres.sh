#!/usr/bin/env bash
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-/var/backups/radhix-marketing-hub}"
RETENTION_COUNT="${BACKUP_RETENTION_COUNT:-14}"
ENV_FILE="${ENV_FILE:-/opt/radhix-marketing-hub/.env}"

if [[ -f "$ENV_FILE" ]]; then
  set -a
  source "$ENV_FILE"
  set +a
fi

: "${DATABASE_URL:?DATABASE_URL is required}"

mkdir -p "$BACKUP_DIR"
TIMESTAMP="$(date +%Y%m%d_%H%M%S)"
BACKUP_FILE="${BACKUP_DIR}/radhix_hub_${TIMESTAMP}.dump"

echo "[$(date -Iseconds)] Starting PostgreSQL backup to ${BACKUP_FILE}..."
pg_dump "$DATABASE_URL" --format=custom --compress=9 --no-owner --no-acl --file="$BACKUP_FILE"

sha256sum "$BACKUP_FILE" > "${BACKUP_FILE}.sha256"
chmod 600 "$BACKUP_FILE" "${BACKUP_FILE}.sha256"

# Verify backup archive integrity
pg_restore --list "$BACKUP_FILE" > /dev/null
echo "[$(date -Iseconds)] Backup verified successfully: ${BACKUP_FILE}"

# Prune backups older than retention count
ls -1t "${BACKUP_DIR}"/radhix_hub_*.dump 2>/dev/null | tail -n +"$((RETENTION_COUNT + 1))" | while read -r old_file; do
  rm -f "$old_file" "${old_file}.sha256"
  echo "Pruned old backup: $old_file"
done
