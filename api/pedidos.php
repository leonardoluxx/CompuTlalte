<?php
// pedidos.php — Pedidos (ventas) de la tienda.
// GET  → { ok, pedidos: [...], estados: [...] }            (admin y gerente)
// POST { folio, estado } → cambia el estado de un pedido    (solo admin)
//
// Los estados válidos son los del enum de la tabla ventas:
// pendiente · pagado · enviado · entregado · cancelado.

declare(strict_types=1);

require __DIR__ . "/_bd.php";

$usuario = exigir_rol(["admin", "gerente"]);
$bd = obtenerConexion();

// Espejo exacto del enum `estado_pedido` de la base de datos.
$ESTADOS = ["pendiente", "pagado", "enviado", "entregado", "cancelado"];

// Al cancelar, el stock que descontó la venta vuelve al inventario.
function devolver_stock(mysqli $bd, int $venta_id): void
{
    $lineas = $bd->prepare(
        "SELECT producto_id, cantidad FROM detalle_ventas
         WHERE venta_id = ? AND producto_id IS NOT NULL ORDER BY producto_id"
    );
    $lineas->bind_param("i", $venta_id);
    $lineas->execute();
    $filas = $lineas->get_result()->fetch_all(MYSQLI_ASSOC);
    $lineas->close();

    $devolver = $bd->prepare(
        "UPDATE productos
         SET estado = IF(estado = 'agotado' AND stock = 0, 'activo', estado),
             stock = stock + ?,
             vendidos = IF(vendidos >= ?, vendidos - ?, 0)
         WHERE id = ?"
    );
    foreach ($filas as $fila) {
        $cantidad = (int) $fila["cantidad"];
        $producto = (int) $fila["producto_id"];
        $devolver->bind_param("iiii", $cantidad, $cantidad, $cantidad, $producto);
        $devolver->execute();
    }
    $devolver->close();
}

// ---------------------------------------------------------------- listado
if ($_SERVER["REQUEST_METHOD"] === "GET") {
    cabeceras_json();
    header("Cache-Control: no-store");

    $pedidos = [];
    $resultado = $bd->query(
        "SELECT v.id, v.folio, v.fecha, v.total, v.metodo_pago, v.cupon,
                v.estado_pedido, v.direccion_envio,
                COALESCE(u.nombre, 'Invitado') AS cliente,
                COALESCE(u.email, '') AS cliente_email,
                (SELECT COUNT(*) FROM detalle_ventas d WHERE d.venta_id = v.id) AS renglones
         FROM ventas v
         LEFT JOIN usuarios u ON u.id = v.usuario_id
         ORDER BY v.id DESC
         LIMIT 200"
    );

    while ($fila = $resultado->fetch_assoc()) {
        $pedidos[] = [
            "id" => (int) $fila["id"],
            "folio" => (string) $fila["folio"],
            "fecha" => (string) $fila["fecha"],
            "total" => (float) $fila["total"],
            "metodo" => (string) $fila["metodo_pago"],
            "cupon" => $fila["cupon"] !== null ? (string) $fila["cupon"] : "",
            "estado" => (string) $fila["estado_pedido"],
            "cliente" => (string) $fila["cliente"],
            "clienteEmail" => $usuario["rol"] === "admin" ? (string) $fila["cliente_email"] : "",
            "direccion" => (string) ($fila["direccion_envio"] ?? ""),
            "renglones" => (int) $fila["renglones"]
        ];
    }

    // Renglones de cada pedido (una sola consulta para toda la lista) para
    // que el panel pueda mostrar el detalle sin pedir nada más.
    if (count($pedidos)) {
        $indices = [];
        foreach ($pedidos as $posicion => $pedido) {
            $indices[$pedido["id"]] = $posicion;
            $pedidos[$posicion]["lineas"] = [];
        }

        $ids = implode(",", array_map("intval", array_keys($indices)));
        $renglones = $bd->query(
            "SELECT venta_id, nombre_producto, cantidad, precio_unitario
             FROM detalle_ventas WHERE venta_id IN ($ids) ORDER BY id"
        );
        while ($linea = $renglones->fetch_assoc()) {
            $posicion = $indices[(int) $linea["venta_id"]] ?? null;
            if ($posicion === null) {
                continue;
            }
            $pedidos[$posicion]["lineas"][] = [
                "nombre" => (string) $linea["nombre_producto"],
                "cantidad" => (int) $linea["cantidad"],
                "precio" => (float) $linea["precio_unitario"]
            ];
        }
    }

    echo json_encode([
        "ok" => true,
        "pedidos" => $pedidos,
        "estados" => $ESTADOS
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

if ($_SERVER["REQUEST_METHOD"] !== "POST") {
    responder_error("Método no permitido.", 405);
}

// -------------------------------------------------------- cambio de estado
// El gerente puede consultar los pedidos, pero solo el administrador los mueve.
if ($usuario["rol"] !== "admin") {
    responder_error("Solo el administrador puede cambiar el estado de un pedido.", 403);
}

$cuerpo = leer_cuerpo();
csrf_exigir();
rate_limit("pedidos", 40, 60);

$folio = trim((string) ($cuerpo["folio"] ?? ""));
$estado = strtolower(trim((string) ($cuerpo["estado"] ?? "")));

if ($folio === "" || !in_array($estado, $ESTADOS, true)) {
    responder_error("Pedido o estado no válido.");
}

// La fila se bloquea (FOR UPDATE): dos cambios simultáneos al mismo pedido
// no pueden devolver el stock dos veces.
$bd->begin_transaction();

try {
    $consulta = $bd->prepare("SELECT id, folio, estado_pedido FROM ventas WHERE folio = ? LIMIT 1 FOR UPDATE");
    $consulta->bind_param("s", $folio);
    $consulta->execute();
    $venta = $consulta->get_result()->fetch_assoc();
    $consulta->close();

    if (!$venta) {
        $bd->rollback();
        responder_error("Ese pedido no existe.", 404);
    }

    $estado_anterior = (string) $venta["estado_pedido"];

    if ($estado_anterior === "cancelado" && $estado !== "cancelado") {
        $bd->rollback();
        responder_error("Un pedido cancelado no se puede reabrir. Si el cliente lo necesita, registre una compra nueva.", 409);
    }

    if ($estado_anterior !== $estado) {
        if ($estado === "cancelado") {
            devolver_stock($bd, (int) $venta["id"]);
        }

        $actualizar = $bd->prepare("UPDATE ventas SET estado_pedido = ? WHERE id = ?");
        $id_venta = (int) $venta["id"];
        $actualizar->bind_param("si", $estado, $id_venta);
        $actualizar->execute();
        $actualizar->close();
    }

    $bd->commit();
} catch (Throwable $error) {
    $bd->rollback();
    error_log("pedidos: " . $error->getMessage());
    responder_error("No se pudo cambiar el estado del pedido. Intenta de nuevo.", 500);
}

if ($estado_anterior !== $estado) {
    registrar_bitacora(
        $bd,
        $usuario["nombre"],
        $usuario["rol"],
        "pedidos",
        "Pedido $folio: estado $estado_anterior → $estado"
    );
}

responder_ok([
    "folio" => $folio,
    "estado" => $estado,
    "anterior" => $estado_anterior
]);
