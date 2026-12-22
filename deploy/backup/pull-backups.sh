#!/usr/bin/env bash
# deploy/backup/pull-backups.sh — runs on a computer OUTSIDE the VPS (a
# systemd user timer: larabia-pull-backups.timer) and brings La Rabia's
# backups home over SSH:
#   <dest>/db/             the nightly database dumps (kept 90 days here;
#                          the VPS keeps 14 — deploy/backup/larabia-backup.sh)
#   <dest>/files/          a mirror of back-end/uploads and back-end/assets
#   <dest>/files-changed/  what each run replaced or deleted in the mirror,
#                          one folder per day (kept 90 days), so a file lost
#                          or overwritten on the server is still here
# Only what's new travels (rsync). Includes private files (Espacio abierto
# proposals, works sent to open calls) and personal data in the dumps: keep
# the destination on a computer only you use. .env is not copied.
#
# Settings: LARABIA_HOST (an ssh host, default vpsgerman) and
# LARABIA_LOCAL_BACKUPS (default ~/larabia-backups). Needs an SSH key that
# works without typing anything.
set -euo pipefail

HOST="${LARABIA_HOST:-vpsgerman}"
DEST="${LARABIA_LOCAL_BACKUPS:-$HOME/larabia-backups}"
KEEP_DAYS=90
STAMP="$(date +%F)"
SSH="ssh -o BatchMode=yes -o ConnectTimeout=20"

mkdir -p "$DEST/db" "$DEST/files" "$DEST/files-changed"

# A laptop that just woke up may not be online yet: wait for the VPS (up to
# 5 minutes) before giving up (2026-12-21 a run failed «Network is unreachable»).
for attempt in $(seq 1 10); do
    $SSH "$HOST" true 2>/dev/null && break
    [ "$attempt" -eq 10 ] && { echo "$(date -Is) the VPS can't be reached: no backup this time" >&2; exit 1; }
    sleep 30
done

# 1. Database dumps (never deleted here when the VPS rotates them).
rsync -a --timeout=300 -e "$SSH" "$HOST:larabia-backups/daily/" "$DEST/db/"

# 2. Uploaded files: mirror, keeping what changed or went away.
rsync -a --delete --timeout=900 -e "$SSH" \
    --exclude 'paisaje/tmp/' \
    --backup --backup-dir="$DEST/files-changed/$STAMP" \
    "$HOST:larabia/back-end/uploads" "$HOST:larabia/back-end/assets" "$DEST/files/"

find "$DEST/db" -name 'db-*.sql.gz' -mtime +"$KEEP_DAYS" -delete
find "$DEST/files-changed" -mindepth 1 -maxdepth 1 -type d -mtime +"$KEEP_DAYS" -exec rm -rf {} +

LATEST="$(ls -1 "$DEST/db" | tail -n 1)"
echo "$(date -Is) ok — latest dump: ${LATEST:-none}; files: $(du -sh "$DEST/files" | cut -f1)"

# The VPS makes a dump every night: if the newest is over 2 days old, its
# cron has stopped working — say so on the desktop (and in the log).
if [ -z "$(find "$DEST/db" -name 'db-*.sql.gz' -mtime -2 | head -n 1)" ]; then
    # (Shown on this computer's desktop: in Spanish, like the people who run it.)
    MSG="La copia más reciente de la base de datos es ${LATEST:-ninguna}: el servidor ha dejado de hacerlas (mira ~/larabia-backups/backup.log en el servidor)."
    echo "WARNING: $MSG" >&2
    command -v notify-send >/dev/null && notify-send -u critical "La Rabia: backups" "$MSG" || true
fi
