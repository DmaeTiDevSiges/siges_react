#!/bin/bash
# scripts/release.sh
# Gera os pacotes de uma versão do SIGES: APK (Android), .deb (Linux) e .exe (Windows).
#
# Uso: npm run release -- <versão> [apk] [deb] [win] [--dry-run]
#   npm run release -- 2.0.6              -> todos os possíveis nesta máquina (win só com Wine)
#   npm run release -- 2.0.6 apk deb      -> só APK e .deb
#   npm run release -- 2.0.6 --dry-run    -> mostra o que faria, sem gerar nada
#
# Saída: release/<versão>/siges_<versão>.apk, siges_<versão>_amd64.deb, siges_<versão>_setup.exe
# O Windows a partir do Linux precisa do Wine (sudo apt install wine).
set -e

cd "$(dirname "$0")/.."

VERSION=""
TARGETS=()
DRY_RUN=0
for a in "$@"; do
    case "$a" in
        apk|deb|win) TARGETS+=("$a") ;;
        --dry-run) DRY_RUN=1 ;;
        -h|--help) sed -n '3,11p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
        *)
            if [ -z "$VERSION" ]; then VERSION="$a"
            else echo "ERRO: argumento desconhecido: $a (use apk, deb, win)"; exit 1; fi ;;
    esac
done

if ! [[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
    echo "ERRO: informe a versão no formato X.Y.Z. Ex.: npm run release -- 2.0.6 apk deb"
    exit 1
fi

HAS_WINE=0
command -v wine >/dev/null 2>&1 && HAS_WINE=1

if [ ${#TARGETS[@]} -eq 0 ]; then
    TARGETS=(apk deb)
    if [ "$HAS_WINE" = "1" ]; then TARGETS+=(win)
    else echo "[Aviso] Windows fora: Wine não instalado (sudo apt install wine)."; fi
fi

want() { [[ " ${TARGETS[*]} " == *" $1 "* ]]; }

if want win && [ "$HAS_WINE" = "0" ]; then
    echo "ERRO: gerar o Windows no Linux exige o Wine. Instale com: sudo apt install wine"
    exit 1
fi

OUT="release/$VERSION"
BUILDER_OUT="$OUT/.build"
DESKTOP_ARGS=()
want deb && DESKTOP_ARGS+=(--linux deb)
want win && DESKTOP_ARGS+=(--win nsis)

echo "[Release] versão $VERSION -> $OUT ($(IFS=,; echo "${TARGETS[*]}"))"
if [ "$DRY_RUN" = "1" ]; then
    if [ ${#DESKTOP_ARGS[@]} -gt 0 ]; then
        echo "  node scripts/generate-version.js $VERSION"
        echo "  npx vite build --mode electron"
        echo "  npx electron-builder ${DESKTOP_ARGS[*]} -c.extraMetadata.version=$VERSION -c.directories.output=$BUILDER_OUT"
    fi
    want apk && echo "  bash scripts/build-apk.sh $VERSION --release"
    exit 0
fi

mkdir -p "$OUT"

# Desktop primeiro: o APK refaz o dist/ no modo android logo depois.
if [ ${#DESKTOP_ARGS[@]} -gt 0 ]; then
    echo ""
    echo "== Desktop (${DESKTOP_ARGS[*]}) =="
    rm -rf "$BUILDER_OUT"
    node scripts/generate-version.js "$VERSION"
    npx vite build --mode electron
    npx electron-builder "${DESKTOP_ARGS[@]}" -c.extraMetadata.version="$VERSION" -c.directories.output="$BUILDER_OUT"
    if want deb; then cp "$BUILDER_OUT"/*.deb "$OUT/siges_${VERSION}_amd64.deb"; fi
    if want win; then cp "$BUILDER_OUT"/*Setup*.exe "$OUT/siges_${VERSION}_setup.exe"; fi
    rm -rf "$BUILDER_OUT"
fi

if want apk; then
    echo ""
    echo "== Android (APK release) =="
    bash scripts/build-apk.sh "$VERSION" --release
    cp android/app/build/outputs/apk/release/app-release.apk "$OUT/siges_${VERSION}.apk"
fi

echo ""
echo "[OK] Pacotes da versão $VERSION:"
ls -lh "$OUT" | tail -n +2
