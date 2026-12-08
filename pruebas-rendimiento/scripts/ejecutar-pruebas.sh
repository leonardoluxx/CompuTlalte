#!/usr/bin/env bash
# ejecutar-pruebas.sh — Ejecuta los planes JMeter y genera los reportes HTML.
#
# Uso:
#   ./scripts/ejecutar-pruebas.sh              # todas las pruebas
#   ./scripts/ejecutar-pruebas.sh carga-mixta  # solo una
#
# Requisitos:
#   · Apache JMeter instalado como Flatpak (org.apache.jmeter).
#   · La tienda en marcha (por defecto http://127.0.0.1:8090).
#   · Haber ejecutado antes scripts/preparar-entorno.sh.
#
# Resultados:
#   resultados/<prueba>.jtl          datos crudos de JMeter
#   resultados/<prueba>-metricas.csv muestreo de CPU/memoria del servidor
#   reportes/<prueba>/               panel HTML de JMeter

set -euo pipefail

RAIZ="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$RAIZ"

# shellcheck disable=SC1091
source datos/entorno.env

HOST="${HOST:-$BASE_HOST}"
PUERTO="${PUERTO:-$BASE_PORT}"
PRODUCTO_ID="${PRODUCTO_ID:-171}"

# Propiedades que el generador de reportes de esta versión no resuelve solo.
APDEX=(-Jjmeter.reportgenerator.apdex_satisfied_threshold=500
       -Jjmeter.reportgenerator.apdex_tolerated_threshold=1500)

# nombre | hilos por defecto | duración (s)
declare -A DURACION=(
  [carga-lectura]=180
  [carga-mixta]=240
  [pico]=60
  [estres]=300
)
declare -A HILOS=(
  [carga-lectura]=30
  [carga-mixta]=38
  [pico]=100
  [estres]=122
)

if [ "$#" -gt 0 ]; then
  PRUEBAS=("$@")
else
  PRUEBAS=(carga-lectura carga-mixta pico estres)
fi

mkdir -p resultados reportes

for prueba in "${PRUEBAS[@]}"; do
  plan="planes/$prueba.jmx"
  jtl="resultados/$prueba.jtl"
  reporte="reportes/$prueba"
  metricas="resultados/$prueba-metricas.csv"

  if [ ! -f "$plan" ]; then
    echo "!! No existe $plan"
    exit 1
  fi

  echo
  echo "=============================================================="
  echo "  Prueba: $prueba"
  echo "  Hilos:  ${HILOS[$prueba]}   Duración: ${DURACION[$prueba]} s"
  echo "  Destino: http://$HOST:$PUERTO"
  echo "=============================================================="

  rm -rf "$jtl" "$reporte"
  rm -f "$metricas"

  # Muestreo del servidor en paralelo (2 s de margen al final).
  python3 scripts/monitorear.py "$metricas" "$(( ${DURACION[$prueba]} + 15 ))" &
  MONITOR=$!

  inicio=$(date +%s)
  if ! salida=$(flatpak run org.apache.jmeter -n \
    -t "$RAIZ/$plan" \
    -l "$RAIZ/$jtl" \
    -e -o "$RAIZ/$reporte" \
    -Jhost="$HOST" -Jport="$PUERTO" -JproductoId="$PRODUCTO_ID" \
    "${APDEX[@]}" 2>&1); then
    echo "$salida" | tail -n 30
    echo "!! JMeter terminó con error."
    kill "$MONITOR" 2>/dev/null || true
    exit 1
  fi
  fin=$(date +%s)

  kill "$MONITOR" 2>/dev/null || true
  wait "$MONITOR" 2>/dev/null || true

  echo "  Terminado en $((fin - inicio)) s."
  echo "  Reporte: $reporte/index.html"
  echo "  Datos:   $jtl"

  # Dejar que el servidor se recupere antes de la siguiente prueba.
  if [ "$prueba" != "${PRUEBAS[-1]}" ]; then
    echo "  Esperando 20 s para que el servidor se estabilice..."
    sleep 20
  fi
done

echo
echo "Listo. Genere el informe con: python3 scripts/analizar.py"
