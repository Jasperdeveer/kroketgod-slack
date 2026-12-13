#!/usr/bin/env bash
# Nachtelijke kopie van de Kroket God-data buiten de server, met rclone (draait op de host, niet in Docker).
# De bot maakt om 03:15 zelf een back-up in backups/ (lib/backup.js, zeven dagen, zonder appsleutels.json en
# apppush.json). Dit script zet die dagen in een eigen map per dag op Dropbox, plus de plaatjes, emoji en
# avatars van het kanaal: in stand app zijn die nergens anders meer te halen. Wat op de server verdwijnt, blijft
# op Dropbox staan (copy, geen sync). Dagmappen ouder dan 30 dagen gaan weg.
#
# Installeren op de server (eenmalig):
#   scp scripts/backup-naar-dropbox.sh <server>:scripts/kroketgod-backup.sh
#   crontab: 0 4 * * * $HOME/scripts/kroketgod-backup.sh >> $HOME/scripts/kroketgod-backup.log 2>&1
#
# Terugzetten: rclone copy dropbox:Kroketgod-backup/dagelijks/<dag> <map>, en de bestanden zonder het
# datumvoorvoegsel terugzetten in de datamap; kanaal-bytes uit kanaal-bytes/. Leden loggen daarna opnieuw in.
#
# Instelbaar: KROKET_DATA (standaard ~/kroketgod), KROKET_BACKUP_DOEL (standaard dropbox:Kroketgod-backup),
# KROKET_BACKUP_DAGEN (standaard 30). PROEF=1 laat alleen zien wat er zou gebeuren.
set -euo pipefail

DATA="${KROKET_DATA:-$HOME/kroketgod}"
DOEL="${KROKET_BACKUP_DOEL:-dropbox:Kroketgod-backup}"
DAGEN="${KROKET_BACKUP_DAGEN:-30}"
PROEF_VLAG=()
[ "${PROEF:-}" = 1 ] && PROEF_VLAG=(--dry-run)

log() { printf '%s %s\n' "$(date '+%F %T')" "$*"; }

# Nooit twee tegelijk (een trage nacht mag de volgende niet inhalen).
exec 9>"${TMPDIR:-/tmp}/kroketgod-backup.lock"
if ! flock -n 9; then log "⏭️ Loopt al, deze keer overgeslagen."; exit 0; fi

[ -d "$DATA/backups" ] || { log "⚠️ Geen map $DATA/backups: klopt KROKET_DATA?"; exit 1; }

# 1. Elke dag uit backups/ in zijn eigen map. Bestaande bestanden gaan alleen opnieuw als ze veranderden
#    (een deploy maakt op dezelfde dag een verse back-up).
dagen=$(find "$DATA/backups" -maxdepth 1 -type f -name '20[0-9][0-9]-[01][0-9]-[0-3][0-9]_*' -printf '%f\n' | cut -c1-10 | sort -u)
[ -n "$dagen" ] || { log "⚠️ backups/ is leeg: de bot maakte geen back-up."; exit 1; }
for dag in $dagen; do
  rclone copy ${PROEF_VLAG[@]+"${PROEF_VLAG[@]}"} "$DATA/backups" "$DOEL/dagelijks/$dag" --include "${dag}_*"
done

# 2. De bytes van het kanaal, alleen wat nieuw of veranderd is.
for map in bestanden emoji avatars; do
  if [ -d "$DATA/kanaal/$map" ]; then
    rclone copy ${PROEF_VLAG[@]+"${PROEF_VLAG[@]}"} "$DATA/kanaal/$map" "$DOEL/kanaal-bytes/$map"
  fi
done

# 3. Oude dagmappen weg (op de leeftijd van de bestanden; rclone copy neemt de tijd van de server over).
rclone delete ${PROEF_VLAG[@]+"${PROEF_VLAG[@]}"} "$DOEL/dagelijks" --min-age "${DAGEN}d" --rmdirs \
  || log "⚠️ Opruimen van oude dagen mislukt (de back-up zelf staat er wel)."

log "💾 Back-up naar $DOEL klaar ($(echo "$dagen" | wc -l) dagen bijgewerkt)."
