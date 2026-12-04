#!/bin/sh
# Instala JARVIS en Mac o Linux, o lo actualiza si ya lo tienes (tu memoria, tu voz y tus skills se quedan).
#   curl -fsSL https://isaacrosarojas-code.github.io/jarvis/instalar.sh | sh
# Mira qué sistema y qué procesador tienes, baja lo suyo de la última versión de GitHub Releases (isaacrosarojas-code/jarvis) y lo instala.
set -e
REPO="isaacrosarojas-code/jarvis"
SO=$(uname -s)
ARQ=$(uname -m)
API=$(curl -fsSL -H 'User-Agent: jarvis-instalador' "https://api.github.com/repos/$REPO/releases/latest")
VERSION=$(printf '%s' "$API" | grep -o '"tag_name": *"[^"]*"' | head -n1 | sed 's/.*"\([^"]*\)"$/\1/')
enlace() { printf '%s' "$API" | grep -o '"browser_download_url": *"[^"]*"' | sed 's/.*"\(https[^"]*\)"$/\1/' | grep -E -e "$1" | head -n1; }
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

# Si hay un JARVIS de antes (el que corria en el navegador con npm start), se apaga para que no se pelee con este por el
# puerto 8787. Al abrirse, JARVIS 2.0 termina de retirarlo y sigue con su memoria y su voz.
for d in "$HOME/Documents/jarvis" "$HOME/Documentos/jarvis" "$HOME/jarvis"; do [ -d "$d/cerebro" ] && echo apagado > "$d/apagado.flag" 2>/dev/null || true; done
for p in 8787 5173 8790; do lsof -ti tcp:$p -sTCP:LISTEN 2>/dev/null | xargs kill -9 2>/dev/null || true; done

if [ -t 1 ]; then C='\033[36m'; A='\033[33m'; V='\033[32m'; G='\033[90m'; N='\033[0m'; else C=''; A=''; V=''; G=''; N=''; fi
paso() { printf "  ${C}[%s/4]${N} %s\n" "$1" "$2"; }
printf "\n${C}"
cat <<'LOGO'
        _   _   ___ __   __ ___  ___
     _ | | /_\ | _ \ \ / /|_ _|/ __|
    | || |/ _ \|   / \ V /  | | \__ \
     \__//_/ \_\_|_\  \_/  |___||___/
LOGO
printf "${N}\n    ${A}ASISTENTE PERSONAL INTELIGENTE${N}  ${G}$(uname -s) · $(uname -m)${N}\n    ${C}-------------------------------------------${N}\n\n"
paso 1 "Buscando la última versión ($VERSION)…"
case "$SO" in
  Darwin)
    if [ "$ARQ" = "arm64" ]; then CUAL="Apple Silicon"; PATRON='-mac-arm64\.dmg$'; else CUAL="Intel"; PATRON='-mac-x64\.dmg$'; fi
    URL=$(enlace "$PATRON")
    [ -n "$URL" ] || { echo "No encontré JARVIS para Mac $CUAL en $VERSION."; exit 1; }
    if [ -d /Applications/JARVIS.app ]; then echo "  JARVIS · Mac $CUAL: ya lo tienes, lo actualizo a $VERSION."; else echo "  JARVIS · Mac $CUAL: lo instalo ($VERSION)."; fi
    paso 2 "Bajando JARVIS para Mac $CUAL…"
    curl -fL --progress-bar "$URL" -o "$TMP/jarvis.dmg"
    paso 3 "Instalando en Aplicaciones…"
    osascript -e 'quit app "JARVIS"' >/dev/null 2>&1 || true
    sleep 1
    VOL=$(hdiutil attach -nobrowse -noautoopen "$TMP/jarvis.dmg" | grep -o '/Volumes/.*' | tail -n1)
    # Se reemplaza la app, no tus datos (viven en ~/Library/Application Support).
    rm -rf /Applications/JARVIS.app
    cp -R "$VOL/JARVIS.app" /Applications/
    hdiutil detach "$VOL" -quiet || true
    xattr -dr com.apple.quarantine /Applications/JARVIS.app 2>/dev/null || true
    paso 4 "Abriendo JARVIS…"
    printf "\n  ${V}LISTO: JARVIS $VERSION está en Aplicaciones.${N}\n"
    open /Applications/JARVIS.app
    ;;
  Linux)
    case "$ARQ" in x86_64|amd64) PATRON='-linux-x86_64\.AppImage$' ;; aarch64|arm64) PATRON='-linux-arm64\.AppImage$' ;; *) echo "Procesador $ARQ: todavía no hay JARVIS para él."; exit 1 ;; esac
    URL=$(enlace "$PATRON")
    [ -n "$URL" ] || { echo "No encontré JARVIS para Linux $ARQ en $VERSION."; exit 1; }
    DIR="$HOME/Applications"
    mkdir -p "$DIR" "$HOME/.local/share/applications" "$HOME/.local/share/icons"
    curl -fsSL "https://isaacrosarojas-code.github.io/jarvis/icon.svg" -o "$HOME/.local/share/icons/jarvis.svg" 2>/dev/null || true
    if [ -f "$DIR/JARVIS.AppImage" ]; then echo "  JARVIS · Linux: ya lo tienes, lo actualizo a $VERSION."; else echo "  JARVIS · Linux: lo instalo ($VERSION)."; fi
    paso 2 "Bajando JARVIS para Linux…"
    curl -fL --progress-bar "$URL" -o "$TMP/JARVIS.AppImage"
    paso 3 "Instalando en $DIR y en tu menú…"
    chmod +x "$TMP/JARVIS.AppImage"
    pkill -f "$DIR/JARVIS.AppImage" 2>/dev/null || true
    mv -f "$TMP/JARVIS.AppImage" "$DIR/JARVIS.AppImage"
    cat > "$HOME/.local/share/applications/jarvis.desktop" <<DESK
[Desktop Entry]
Name=JARVIS
Comment=Tu asistente: conversa, recuerda y maneja tu computadora
Exec="$DIR/JARVIS.AppImage" %U
Icon=$HOME/.local/share/icons/jarvis.svg
Terminal=false
Type=Application
Categories=Utility;AudioVideo;
DESK
    if ! (ldconfig -p 2>/dev/null | grep -q 'libfuse.so.2'); then
      echo "  Falta libfuse2 para abrir AppImage. En Ubuntu o Debian: sudo apt install libfuse2"
    fi
    paso 4 "Abriendo JARVIS…"
    printf "\n  ${V}LISTO: JARVIS $VERSION está en tu menú de aplicaciones.${N}\n"
    nohup "$DIR/JARVIS.AppImage" >/dev/null 2>&1 &
    ;;
  *)
    echo "Este instalador es para Mac y Linux. En Windows usa: irm https://isaacrosarojas-code.github.io/jarvis/instalar.ps1 | iex"
    exit 1
    ;;
esac
echo "  Al abrir, JARVIS instala solo sus skills para Claude Code. Para claude.ai, sube los .zip de la página de descargas."
