#!/usr/bin/env bash
# preparar-entorno.sh — Crea los datos de prueba que necesitan los planes JMeter.
#
# Qué hace:
#   · Crea 150 cuentas de cliente "perfNNN@computlalte.test" con la clave
#     Perf12345$ para que cada hilo de JMeter inicie sesión con su propia cuenta
#     (así no choca con el límite de intentos por cuenta/IP de la aplicación).
#   · Crea un producto de prueba con stock prácticamente infinito, para que las
#     compras del plan mixto no agoten el inventario real.
#   · Genera datos/usuarios.csv y datos/entorno.env (con el id del producto).
#
# No toca el código de la aplicación. Solo inserta filas en la base de datos de
# pruebas. Ejecute limpiar-entorno.sh al terminar si quiere dejar la base como
# estaba.
#
# Uso:
#   ./scripts/preparar-entorno.sh
#
# Variables opcionales:
#   MYSQL_BIN   (por defecto /opt/lampp/bin/mysql)
#   MYSQL_SOCK  (por defecto /tmp/opencode/mysql.sock)
#   DB_NOMBRE   (por defecto computlalte_prueba)

set -euo pipefail

RAIZ="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MYSQL_BIN="${MYSQL_BIN:-/opt/lampp/bin/mysql}"
MYSQL_SOCK="${MYSQL_SOCK:-/tmp/opencode/mysql.sock}"
DB_NOMBRE="${DB_NOMBRE:-computlalte_prueba}"
TOTAL_USUARIOS=150
CLAVE='Perf12345$'
HASH='$2y$10$Ct4ExJUy3wY3bk/5GZviku./gq3ZL6q0Q.3cScxYT3VZaA1KXh2m6' # Perf12345$

mysql() { "$MYSQL_BIN" --socket="$MYSQL_SOCK" -u root "$@"; }

echo "==> Comprobando conexión con MySQL ($MYSQL_SOCK, base $DB_NOMBRE)"
mysql -e "USE \`$DB_NOMBRE\`; SELECT 1;" >/dev/null

echo "==> Eliminando cuentas de prueba anteriores"
mysql -e "USE \`$DB_NOMBRE\`;
  DELETE FROM usuarios WHERE email LIKE 'perf%@computlalte.test';"

echo "==> Creando $TOTAL_USUARIOS cuentas de prueba"
{
  echo "USE \`$DB_NOMBRE\`;"
  for i in $(seq -w 1 "$TOTAL_USUARIOS"); do
    printf "INSERT INTO usuarios (nombre, email, password, rol, direccion, telefono, metodo_pago) VALUES ('Perf %s', 'perf%s@computlalte.test', '%s', 'cliente', 'Calle de Pruebas %s, CDMX', '55 0000 %s', 'tarjeta');\n" \
      "$i" "$i" "$HASH" "$i" "$i"
  done
} | mysql

echo "==> Creando 4 cuentas de administrador de prueba"
{
  echo "USE \`$DB_NOMBRE\`;"
  for i in 01 02 03 04; do
    printf "INSERT INTO usuarios (nombre, email, password, rol, direccion, telefono, metodo_pago) VALUES ('Perf Admin %s', 'perfadmin%s@computlalte.test', '%s', 'admin', 'Calle de Pruebas %s, CDMX', '55 1111 %s', 'tarjeta');\n" \
      "$i" "$i" "$HASH" "$i" "$i"
  done
} | mysql

echo "==> Creando producto de prueba con stock alto"
mysql -e "USE \`$DB_NOMBRE\`;
  INSERT INTO productos
    (nombre, descripcion, descripcion_corta, categoria_id, costo_base, precio_final,
     stock, estado, marca, tipo, etiqueta, destacado, en_oferta, descuento,
     terminos_busqueda, fecha_alta)
  VALUES
    ('Producto de Prueba (rendimiento)', 'Producto creado solo para las pruebas de carga. No se muestra en la tienda real.', 'Producto de prueba', 1, 100.00, 100.00,
     1000000000, 'activo', 'Pruebas', 'accesorio', 'PRUEBA', 0, 0, 0,
     'prueba rendimiento jmeter', CURDATE());"

PRODUCTO_ID="$(mysql -N -B -e "USE \`$DB_NOMBRE\`; SELECT id FROM productos WHERE nombre = 'Producto de Prueba (rendimiento)' ORDER BY id DESC LIMIT 1;")"

echo "==> Generando datos/usuarios.csv"
{
  echo "usuario,clave"
  for i in $(seq -w 1 "$TOTAL_USUARIOS"); do
    echo "perf$i@computlalte.test,$CLAVE"
  done
} > "$RAIZ/datos/usuarios.csv"

echo "==> Generando datos/usuarios-admin.csv"
{
  echo "usuario,clave"
  for i in 01 02 03 04; do
    echo "perfadmin$i@computlalte.test,$CLAVE"
  done
} > "$RAIZ/datos/usuarios-admin.csv"

cat > "$RAIZ/datos/entorno.env" <<EOF
# Generado por scripts/preparar-entorno.sh — no editar a mano.
BASE_HOST=127.0.0.1
BASE_PORT=8090
PRODUCTO_ID=$PRODUCTO_ID
TOTAL_USUARIOS=$TOTAL_USUARIOS
EOF

echo "==> Listo. Producto de prueba id=$PRODUCTO_ID"
echo "    Usuarios: $TOTAL_USUARIOS (perf001..perf$TOTAL_USUARIOS @computlalte.test / $CLAVE)"
