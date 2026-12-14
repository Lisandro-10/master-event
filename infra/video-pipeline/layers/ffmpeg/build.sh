#!/usr/bin/env bash
# Descarga ffmpeg/ffprobe estáticos (x86_64) y arma el contenido del layer en build/bin/.
# Lambda monta el layer en /opt, así que quedan en /opt/bin/ffmpeg y /opt/bin/ffprobe.
# El binario NO se commitea (build/ está en .gitignore).
#
# Uso: bash infra/video-pipeline/layers/ffmpeg/build.sh
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
OUT="$HERE/build"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

# Build estática de John Van Sickle (GPL, incluye libx264 y zimg para el tone mapping).
# Si cambiás a arm64, cambiá también Architectures/CompatibleArchitectures en template.yaml.
URL="https://johnvansickle.com/ffmpeg/releases/ffmpeg-release-amd64-static.tar.xz"

echo "→ Descargando $URL"
curl -fL --retry 3 -o "$TMP/ffmpeg.tar.xz" "$URL"
curl -fL --retry 3 -o "$TMP/ffmpeg.tar.xz.md5" "$URL.md5"

echo "→ Verificando MD5"
EXPECTED="$(awk '{print $1}' "$TMP/ffmpeg.tar.xz.md5")"
ACTUAL="$(md5sum "$TMP/ffmpeg.tar.xz" | awk '{print $1}')"
if [ "$EXPECTED" != "$ACTUAL" ]; then
  echo "✖ MD5 no coincide (esperado $EXPECTED, obtenido $ACTUAL)" >&2
  exit 1
fi

echo "→ Extrayendo"
tar -xJf "$TMP/ffmpeg.tar.xz" -C "$TMP"
SRC_DIR="$(find "$TMP" -maxdepth 1 -type d -name 'ffmpeg-*-static' | head -n1)"

rm -rf "$OUT"
mkdir -p "$OUT/bin"
cp "$SRC_DIR/ffmpeg" "$SRC_DIR/ffprobe" "$OUT/bin/"
chmod 755 "$OUT/bin/ffmpeg" "$OUT/bin/ffprobe"

echo "→ Listo:"
"$OUT/bin/ffmpeg" -hide_banner -version | head -n1
"$OUT/bin/ffmpeg" -hide_banner -filters 2>/dev/null | grep -E ' (zscale|tonemap) ' || echo "  (aviso: sin zscale/tonemap; el HDR se procesa sin tone mapping)"
du -sh "$OUT"
echo "  El layer tiene que pesar menos de 250 MB descomprimido."
