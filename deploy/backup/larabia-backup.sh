#!/usr/bin/env bash
# deploy/backup/larabia-backup.sh — runs ON THE VPS every night (cron).
#
# Dumps the database to ~/larabia-backups/daily/db-<date>.sql.gz and keeps
# 14 days of them. The uploaded files aren't copied here (a copy on the same
# disk saves nothing if the disk goes): the computer that pulls the backups
# (deploy/backup/pull-backups.sh) mirrors them from back-end/uploads and
# back-end/assets directly. Neither copies .env (secrets) — keep that one in
# a password manager.
#
# crontab -e (user ubuntu):
#   30 3 * * * $HOME/larabia/deploy/backup/larabia-backup.sh >> $HOME/larabia-backups/backup.log 2>&1
set -euo pipefail

DIR="${LARABIA_BACKUPS:-$HOME/larabia-backups}/daily"
KEEP_DAYS=14
mkdir -p "$DIR"
OUT="$DIR/db-$(date +%F).sql.gz"

dumped=true
docker exec larabia_db sh -c 'mysqldump --single-transaction --default-character-set=utf8mb4 -uroot -p"$MYSQL_ROOT_PASSWORD" "$MYSQL_DATABASE"' 2>/dev/null \
    | gzip > "$OUT.tmp" || dumped=false

# A dump that didn't finish isn't a backup: mysqldump ends with this line.
if $dumped && zcat "$OUT.tmp" | tail -n 1 | grep -q 'Dump completed'; then
    mv "$OUT.tmp" "$OUT"
else
    rm -f "$OUT.tmp"
    echo "$(date -Is) FAILED: the database dump didn't complete" >&2
    exit 1
fi

find "$DIR" -name 'db-*.sql.gz' -mtime +"$KEEP_DAYS" -delete
echo "$(date -Is) ok $(du -h "$OUT" | cut -f1) $OUT"
