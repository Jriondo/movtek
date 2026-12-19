#!/bin/bash
# Genera el APK de UNA empresa.
#   Uso: bash android/build_apk.sh <slug> "<NOMBRE EMPRESA>" [BASE_URL] [SITE_URL]
#     BASE_URL: de dónde baja el logo/íconos (por defecto https://movtek.vercel.app).
#     SITE_URL: dominio público de la empresa (ej. https://transmovilisate.movtek.co).
#               Si se pasa, la app abre SITE_URL/app y verifica ese dominio (TWA).
#               Si NO se pasa, abre BASE_URL/e/<slug>/app (modo viejo).
# Requiere: JDK 17+, Android SDK (ANDROID_SDK_ROOT), ImageMagick (convert).
set -e

SLUG="$1"; NAME="$2"; BASE="${3:-https://movtek.vercel.app}"; SITE="${4:-}"
if [ -z "$SLUG" ] || [ -z "$NAME" ]; then echo "Uso: build_apk.sh <slug> \"<NOMBRE>\" [BASE_URL] [SITE_URL]"; exit 1; fi

HERE="$(cd "$(dirname "$0")" && pwd)"      # .../android
ROOT="$(cd "$HERE/.." && pwd)"             # raíz del repo
OUT="$ROOT/public/apk"
mkdir -p "$OUT"

# Ícono desde el logo de la empresa (servido por el sitio).
LOGO="/tmp/logo_$SLUG.png"
curl -fsSL "$BASE/api/logo?slug=$SLUG" -o "$LOGO"
for pair in "mdpi 48" "hdpi 72" "xhdpi 96" "xxhdpi 144" "xxxhdpi 192"; do
  dens=$(echo $pair | cut -d' ' -f1); sz=$(echo $pair | cut -d' ' -f2)
  mkdir -p "$HERE/app/src/main/res/mipmap-$dens"
  convert "$LOGO" -resize $((sz*82/100))x$((sz*82/100)) -background white -gravity center -extent ${sz}x${sz} \
    "$HERE/app/src/main/res/mipmap-$dens/ic_launcher.png"
  cp "$HERE/app/src/main/res/mipmap-$dens/ic_launcher.png" "$HERE/app/src/main/res/mipmap-$dens/ic_launcher_round.png"
done

IDSUFFIX=$(echo "$SLUG" | tr '[:upper:]' '[:lower:]' | tr -cd 'a-z0-9')

# Destino de la app: por subdominio (SITE) o, si no se pasó, el modo viejo /e/<slug>/app.
if [ -n "$SITE" ]; then
  STARTURL="$SITE/app"
  SITEHOST=$(echo "$SITE" | sed -E 's#https?://##; s#/.*##')
  TARGET_SITE="$SITE"
else
  STARTURL="$BASE/e/$SLUG/app"
  SITEHOST=$(echo "$BASE" | sed -E 's#https?://##; s#/.*##')
  TARGET_SITE="$BASE"
fi
# asset_statements del TWA (verificación Digital Asset Links) apuntando al dominio real.
# Las comillas van escapadas (\") porque así las espera el recurso string de Android.
ASSET='[{ \"relation\": [\"delegate_permission/common.handle_all_urls\"], \"target\": {\"namespace\": \"web\", \"site\": \"'"$TARGET_SITE"'\"}}]'

echo "APK: $SLUG  →  abre $STARTURL  (verifica $SITEHOST)"
cd "$HERE"

# Credenciales de firma: vienen por variables de entorno (secretos de GitHub o
# gradle.properties local), NUNCA del repositorio. Si no están, Gradle firma en
# modo debug (útil para pruebas; no sirve para producción).
SIGN_ARGS=()
if [ -n "$KS_PASS" ] && [ -n "$KS_KEY_PASS" ]; then
  SIGN_ARGS=(-PksFile="${KS_FILE:-movtek.keystore}" -PksPass="$KS_PASS" -PksKeyPass="$KS_KEY_PASS" -PksAlias="${KS_ALIAS:-movtek}")
else
  echo "⚠️  Sin KS_PASS/KS_KEY_PASS: el APK se firmará en modo DEBUG (no producción)."
fi

./gradlew --no-daemon :app:assembleRelease \
  -PappId="com.movtek.$IDSUFFIX" \
  -PappName="$NAME" \
  -PstartUrl="$STARTURL" \
  -PhostName="$SITEHOST" \
  -PassetStatements="$ASSET" "${SIGN_ARGS[@]}" -q
cp app/build/outputs/apk/release/app-release.apk "$OUT/$SLUG.apk"
echo "OK: public/apk/$SLUG.apk"
