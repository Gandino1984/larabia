#!/usr/bin/env bash
# deploy/set-email.sh — the Gmail account the magazine's e-mails go out from
# and the replies arrive at, in ~/larabia/.env, without its password ever
# being shown, pasted in a chat or kept in the shell history. Run it ON THE
# VPS, from a terminal (it asks for the password):
#
#   ssh -t vpsgerman '~/larabia/deploy/set-email.sh'
#
# The password isn't the account's: it's an «app password», 16 letters that
# Google makes at https://myaccount.google.com/apppasswords (the account needs
# two-step verification). Gmail is asked first whether it accepts it: if it
# doesn't, nothing changes. Then it sets EMAIL_USER, EMAIL_PASS and
# CONTACT_EMAIL (backing up .env), restarts the back-end and sends a sample
# to that same address.
# Another account: … set-email.sh another@gmail.com
set -euo pipefail
cd "$(dirname "$0")/.."

ADDRESS="${1:-larabiamag.info@gmail.com}"
[ -f .env ] || { echo "No hay .env en $(pwd)"; exit 1; }
[ -t 0 ] || { echo "Ejecútalo desde un terminal: ssh -t vpsgerman '~/larabia/deploy/set-email.sh'"; exit 1; }
[[ "$ADDRESS" =~ ^[A-Za-z0-9._+-]+@[A-Za-z0-9.-]+$ ]] || { echo "Eso no es un correo: $ADDRESS"; exit 1; }

echo "Correo de la revista: $ADDRESS"
read -rsp "Contraseña de aplicación de Google (16 letras; no se ve al escribirla): " PASS; echo
PASS="${PASS//[[:space:]]/}"
if [ -z "$PASS" ]; then echo "Nada que cambiar."; exit 0; fi
[[ "$PASS" =~ ^[a-zA-Z]{16}$ ]] || { echo "Una contraseña de aplicación son 16 letras (no es la de la cuenta): no cambio nada. Se crea en https://myaccount.google.com/apppasswords"; unset PASS; exit 1; }

echo "Preguntando a Gmail…"
# Through stdin, never on a command line (ps).
if ! printf '%s' "$PASS" | docker exec -i -e ADDRESS="$ADDRESS" larabia_back-end node -e '
let pass = "";
process.stdin.on("data", (d) => { pass += d; }).on("end", async () => {
  const { default: nodemailer } = await import("nodemailer");
  try {
    await nodemailer.createTransport({ host: "smtp.gmail.com", port: 587, requireTLS: true, auth: { user: process.env.ADDRESS, pass } }).verify();
  } catch (err) {
    console.log("Gmail no la acepta:", err.responseCode || err.code || "", "— no cambio nada.");
    process.exit(1);
  }
  process.exit(0);
});'; then unset PASS; exit 1; fi

BACKUP=".env.bak-before-email-$(date +%F-%H%M%S)-$$"
cp -p .env "$BACKUP"
ADDRESS="$ADDRESS" PASS="$PASS" awk '
    BEGIN {
        v["EMAIL_HOST"] = "smtp.gmail.com"; v["EMAIL_PORT"] = "587"
        v["EMAIL_USER"] = ENVIRON["ADDRESS"]; v["EMAIL_PASS"] = ENVIRON["PASS"]; v["CONTACT_EMAIL"] = ENVIRON["ADDRESS"]
    }
    { k = $0; sub(/=.*/, "", k) }
    /^[A-Z_]+=/ && (k in v) { if (!(k in done)) print k "=" v[k]; done[k] = 1; next }
    { print }
    END { for (k in v) if (!(k in done)) print k "=" v[k] }' "$BACKUP" > .env.new
chmod --reference="$BACKUP" .env.new
mv .env.new .env
unset PASS
echo "Guardado (copia del anterior: $BACKUP). Reiniciando la API…"

docker compose up -d --no-deps back-end >/dev/null 2>&1
for _ in $(seq 1 30); do
    [ "$(docker inspect -f '{{.State.Health.Status}}' larabia_back-end 2>/dev/null)" = healthy ] && break
    sleep 2
done
if docker exec -w /app larabia_back-end node back-end/scripts/email-samples.js "$ADDRESS" author es 2>/dev/null | grep -q '^sent'; then
    echo "Listo: los correos salen de $ADDRESS y las respuestas llegan ahí. Le he mandado una muestra a esa misma dirección."
else
    echo "Guardado, pero la muestra no ha salido. Para volver a lo anterior: cp -p ~/larabia/$BACKUP ~/larabia/.env && cd ~/larabia && docker compose up -d --no-deps back-end"
    exit 1
fi
