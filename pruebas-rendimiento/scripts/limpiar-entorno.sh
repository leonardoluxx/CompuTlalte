#!/usr/bin/env bash
# limpiar-entorno.sh — Borra los datos creados por preparar-entorno.sh.
#
# Elimina las cuentas perf%@computlalte.test y el producto de prueba. Los
# pedidos generados por esas cuentas también se borran (la FK de ventas usa
# ON DELETE SET NULL, así que hay que quitarlos antes). No toca nada más.

set -euo pipefail

MYSQL_BIN="${MYSQL_BIN:-/opt/lampp/bin/mysql}"
MYSQL_SOCK="${MYSQL_SOCK:-/tmp/opencode/mysql.sock}"
DB_NOMBRE="${DB_NOMBRE:-computlalte_prueba}"

mysql() { "$MYSQL_BIN" --socket="$MYSQL_SOCK" -u root "$@"; }

echo "==> Borrando pedidos de las cuentas de prueba"
mysql -e "USE \`$DB_NOMBRE\`;
  DELETE d FROM detalle_ventas d
    JOIN ventas v ON v.id = d.venta_id
    JOIN usuarios u ON u.id = v.usuario_id
   WHERE u.email LIKE 'perf%@computlalte.test';
  DELETE v FROM ventas v
    JOIN usuarios u ON u.id = v.usuario_id
   WHERE u.email LIKE 'perf%@computlalte.test';"

echo "==> Borrando cuentas de prueba"
mysql -e "USE \`$DB_NOMBRE\`;
  DELETE FROM usuarios WHERE email LIKE 'perf%@computlalte.test';"

echo "==> Borrando producto de prueba"
mysql -e "USE \`$DB_NOMBRE\`;
  DELETE FROM detalle_ventas WHERE producto_id IN
    (SELECT id FROM productos WHERE nombre = 'Producto de Prueba (rendimiento)');
  DELETE FROM productos WHERE nombre = 'Producto de Prueba (rendimiento)';"

echo "==> Listo."
