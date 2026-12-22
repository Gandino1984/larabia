#!/usr/bin/env bash
# deploy/set-stripe-keys.sh — changes the Stripe keys in ~/larabia/.env
# without them ever being shown, pasted in a chat or kept in the shell
# history. Run it ON THE VPS, from a terminal (it asks for the keys):
#
#   ssh -t vpsgerman '~/larabia/deploy/set-stripe-keys.sh'
#
# It asks for the secret key (sk_test_… / sk_live_…, or a restricted
# rk_…) and the webhook signing secret (whsec_…); Enter keeps the one there
# is. Backs up .env (.env.bak-before-stripe-keys-<date>), keeps its
# permissions, restarts the back-end and checks that Stripe accepts the key
# (reads the account), then whether the membership price is there in that
# mode — when going live it isn't yet: back-end/scripts/stripe-setup.js
# makes it. Nothing is created or charged.
set -euo pipefail
cd "$(dirname "$0")/.."

[ -f .env ] || { echo "No hay .env en $(pwd)"; exit 1; }
[ -t 0 ] || { echo "Ejecútalo desde un terminal: ssh -t vpsgerman '~/larabia/deploy/set-stripe-keys.sh'"; exit 1; }

read -rsp "Clave secreta de Stripe (sk_… o rk_…; Enter = dejar la actual): " KEY; echo
read -rsp "Secreto del webhook (whsec_…; Enter = dejar el actual): " HOOK; echo

if [ -z "$KEY" ] && [ -z "$HOOK" ]; then echo "Nada que cambiar."; exit 0; fi
case "$KEY" in ""|sk_test_*|sk_live_*|rk_test_*|rk_live_*) ;; *) echo "Eso no parece una clave secreta de Stripe (sk_… / rk_…): no cambio nada."; exit 1;; esac
case "$HOOK" in ""|whsec_*) ;; *) echo "Eso no parece un secreto de webhook (whsec_…): no cambio nada."; exit 1;; esac

BACKUP=".env.bak-before-stripe-keys-$(date +%F-%H%M%S)-$$"
cp -p .env "$BACKUP"
# The values go through the environment, never on a command line (ps).
KEY="$KEY" HOOK="$HOOK" awk '
    /^STRIPE_SECRET_KEY=/     && ENVIRON["KEY"]  != "" { print "STRIPE_SECRET_KEY=" ENVIRON["KEY"]; k = 1; next }
    /^STRIPE_WEBHOOK_SECRET=/ && ENVIRON["HOOK"] != "" { print "STRIPE_WEBHOOK_SECRET=" ENVIRON["HOOK"]; h = 1; next }
    { print }
    END {
        if (ENVIRON["KEY"]  != "" && !k) print "STRIPE_SECRET_KEY=" ENVIRON["KEY"]
        if (ENVIRON["HOOK"] != "" && !h) print "STRIPE_WEBHOOK_SECRET=" ENVIRON["HOOK"]
    }' "$BACKUP" > .env.new
chmod --reference="$BACKUP" .env.new
mv .env.new .env
unset KEY HOOK
echo "Guardado (copia del anterior: $BACKUP). Reiniciando la API…"

docker compose up -d back-end >/dev/null 2>&1
sleep 5
docker exec larabia_back-end node -e '
import("stripe").then(async ({ default: Stripe }) => {
  const key = process.env.STRIPE_SECRET_KEY || "";
  const stripe = new Stripe(key);
  const mode = key.includes("_live_") ? "modo REAL" : "modo de prueba";
  try {
    await stripe.accounts.retrieve();
  } catch (err) {
    console.log("Stripe NO acepta la clave:", err.message);
    console.log("Para volver a la anterior: cp -p ~/larabia/BACKUP ~/larabia/.env && cd ~/larabia && docker compose up -d back-end".replace("BACKUP", process.argv[1]));
    process.exit(1);
  }
  console.log(`Stripe acepta la clave — ${mode}.`);
  try {
    const price = await stripe.prices.retrieve(process.env.STRIPE_PRICE_MONTHLY);
    console.log(`Cuota: ${price.unit_amount / 100} ${price.currency.toUpperCase()} al mes.`);
  } catch {
    console.log("La cuota de socia/o todavía no existe en este modo (normal al pasar a modo real): se crea con back-end/scripts/stripe-setup.js.");
  }
});' "$BACKUP"
