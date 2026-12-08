<?php
// cupones-admin.php — Gestión de cupones de descuento, exclusiva del administrador.
// GET                       → { ok, cupones: [{ id, codigo, descuento, activo, usos }] }
// POST accion=crear         → { codigo, descuento }  crea un cupón nuevo.
// POST accion=alternar      → { id }                 lo activa o desactiva.
// POST accion=descuento     → { id, descuento }      cambia su porcentaje.
// POST accion=eliminar      → { id }                 lo borra (las ventas ya hechas conservan su código).
//
// La validación pública de un cupón (pantalla de pago) sigue en cupones.php.

declare(strict_types=1);

require __DIR__ . "/_bd.php";

$usuario = exigir_rol(["admin"]);
$bd = obtenerConexion();
$metodo_http = $_SERVER["REQUEST_METHOD"];

// Descuento permitido: de 1 % a 90 %. Más allá regalaría la venta.
function descuento_valido($valor): int
{
    $descuento = (int) $valor;
    if ($descuento < 1 || $descuento > 90) {
        responder_error("El descuento debe estar entre 1 % y 90 %.");
    }
    return $descuento;
}

function buscar_cupon(mysqli $bd, int $id): array
{
    $consulta = $bd->prepare("SELECT id, codigo, descuento_porcentaje, activo FROM cupones WHERE id = ? LIMIT 1");
    $consulta->bind_param("i", $id);
    $consulta->execute();
    $cupon = $consulta->get_result()->fetch_assoc();
    $consulta->close();

    if (!$cupon) {
        responder_error("Ese cupón ya no existe.", 404);
    }
    return $cupon;
}

// ---------------------------------------------------------------- lectura
if ($metodo_http === "GET") {
    cabeceras_json();
    header("Cache-Control: no-store");

    $resultado = $bd->query(
        "SELECT c.id, c.codigo, c.descuento_porcentaje, c.activo,
                (SELECT COUNT(*) FROM ventas v
                 WHERE v.cupon = c.codigo AND v.estado_pedido <> 'cancelado') AS usos
         FROM cupones c
         ORDER BY c.activo DESC, c.codigo ASC"
    );

    $cupones = [];
    while ($fila = $resultado->fetch_assoc()) {
        $cupones[] = [
            "id" => (int) $fila["id"],
            "codigo" => (string) $fila["codigo"],
            "descuento" => (int) $fila["descuento_porcentaje"],
            "activo" => (int) $fila["activo"] === 1,
            "usos" => (int) $fila["usos"]
        ];
    }

    echo json_encode(["ok" => true, "cupones" => $cupones], JSON_UNESCAPED_UNICODE);
    exit;
}

if ($metodo_http !== "POST") {
    responder_error("Método no permitido.", 405);
}

// -------------------------------------------------------------- escritura
$cuerpo = leer_cuerpo();
csrf_exigir();
rate_limit("cupones_admin", 40, 60);
$accion = (string) ($cuerpo["accion"] ?? "");

if ($accion === "crear") {
    $codigo = strtoupper(trim((string) ($cuerpo["codigo"] ?? "")));
    if (!preg_match('/^[A-Z0-9_-]{3,40}$/', $codigo)) {
        responder_error("El código debe tener de 3 a 40 caracteres: letras, números, guion o guion bajo.");
    }
    $descuento = descuento_valido($cuerpo["descuento"] ?? 0);

    $existe = $bd->prepare("SELECT id FROM cupones WHERE codigo = ? LIMIT 1");
    $existe->bind_param("s", $codigo);
    $existe->execute();
    $repetido = $existe->get_result()->fetch_assoc();
    $existe->close();
    if ($repetido) {
        responder_error("Ya existe un cupón con el código $codigo.", 409);
    }

    $insertar = $bd->prepare("INSERT INTO cupones (codigo, descuento_porcentaje, activo) VALUES (?, ?, 1)");
    $insertar->bind_param("si", $codigo, $descuento);
    $insertar->execute();
    $nuevo_id = (int) $insertar->insert_id;
    $insertar->close();

    registrar_bitacora($bd, $usuario["nombre"], $usuario["rol"], "cupones", "Cupón $codigo creado con $descuento % de descuento");
    responder_ok(["id" => $nuevo_id, "codigo" => $codigo]);
}

$id = (int) ($cuerpo["id"] ?? 0);
if ($id <= 0) {
    responder_error("Falta identificar el cupón.");
}
$cupon = buscar_cupon($bd, $id);
$codigo = (string) $cupon["codigo"];

if ($accion === "alternar") {
    $activo = (int) $cupon["activo"] === 1 ? 0 : 1;
    $actualizar = $bd->prepare("UPDATE cupones SET activo = ? WHERE id = ?");
    $actualizar->bind_param("ii", $activo, $id);
    $actualizar->execute();
    $actualizar->close();

    registrar_bitacora($bd, $usuario["nombre"], $usuario["rol"], "cupones", "Cupón $codigo " . ($activo === 1 ? "activado" : "desactivado"));
    responder_ok(["id" => $id, "activo" => $activo === 1]);
}

if ($accion === "descuento") {
    $descuento = descuento_valido($cuerpo["descuento"] ?? 0);
    $actualizar = $bd->prepare("UPDATE cupones SET descuento_porcentaje = ? WHERE id = ?");
    $actualizar->bind_param("ii", $descuento, $id);
    $actualizar->execute();
    $actualizar->close();

    registrar_bitacora($bd, $usuario["nombre"], $usuario["rol"], "cupones", "Cupón $codigo: descuento de {$cupon["descuento_porcentaje"]} % a $descuento %");
    responder_ok(["id" => $id, "descuento" => $descuento]);
}

if ($accion === "eliminar") {
    $borrar = $bd->prepare("DELETE FROM cupones WHERE id = ?");
    $borrar->bind_param("i", $id);
    $borrar->execute();
    $borrar->close();

    registrar_bitacora($bd, $usuario["nombre"], $usuario["rol"], "cupones", "Cupón $codigo eliminado");
    responder_ok(["id" => $id]);
}

responder_error("Acción no válida.");
