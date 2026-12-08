<?php
// procesar_venta.php — Registra la venta en la base de datos.
// Entrada:  { items: [{ id, cantidad, opciones: [{grupo, valor}] }],
//             metodoPago: "tarjeta"|"transferencia", referencia?, rfc?, cupon? }
// Reglas de integridad (el servidor nunca confía en el cliente):
//  · El precio unitario se recalcula desde la BD (precio_final + extras).
//  · Los extras se validan contra las opciones guardadas del producto.
//  · El cupón se valida en la BD antes de aplicarse.
//  · Todo ocurre en una transacción: venta + detalles + descuento de stock.

declare(strict_types=1);

require __DIR__ . "/_bd.php";

if ($_SERVER["REQUEST_METHOD"] !== "POST") {
    responder_error("Método no permitido.", 405);
}

$cuerpo = leer_cuerpo();
csrf_exigir();
rate_limit("venta", 10, 60);
$items = $cuerpo["items"] ?? [];
$metodo = (string) ($cuerpo["metodoPago"] ?? "");
$referencia = mb_substr(trim((string) ($cuerpo["referencia"] ?? "")), 0, 120, "UTF-8");
$rfc = strtoupper(mb_substr(trim((string) ($cuerpo["rfc"] ?? "")), 0, 13, "UTF-8"));
$direccion = trim((string) ($cuerpo["direccion"] ?? ""));
$codigo_cupon = strtoupper(trim((string) ($cuerpo["cupon"] ?? "")));

if (!is_array($items) || !count($items)) {
    responder_error("El carrito está vacío.");
}
if (!in_array($metodo, ["tarjeta", "transferencia"], true)) {
    responder_error("Método de pago no válido.");
}

$usuario = usuario_de_sesion();
if (!$usuario) {
    responder_error("Debes iniciar sesión para comprar.", 401);
}
exigir_clave_vigente($usuario);

// Orden fijo de bloqueo: dos carritos con los mismos productos no pueden
// bloquearlos en orden inverso y provocar un interbloqueo.
usort($items, function ($a, $b) {
    return (int) ($a["id"] ?? 0) <=> (int) ($b["id"] ?? 0);
});

// Sin dirección en el pago se usa la de la cuenta.
if ($direccion === "") {
    $direccion = (string) ($usuario["direccion"] ?? "");
}
$direccion = mb_substr($direccion, 0, 255, "UTF-8");
if ($rfc === "") {
    $rfc = strtoupper(mb_substr(trim((string) ($usuario["rfc"] ?? "")), 0, 13, "UTF-8"));
}

$bd = obtenerConexion();

// Folio legible: CTL-20261104-1A2B3C4D
// 4 bytes aleatorios (32 bits) en lugar de 2: con 500 compras simultáneas
// la probabilidad de choque del índice único baja a prácticamente cero.
function generar_folio(): string
{
    return "CTL-" . date("Ymd") . "-" . strtoupper(bin2hex(random_bytes(4)));
}

asegurar_columna($bd, "ventas", "firma_venta", "CHAR(64) NULL", "idx_ventas_firma (firma_venta)");
// Clave por intento: el cliente la genera una vez por compra y la reenvía si la
// petición se repite. Dos compras iguales con claves distintas son dos pedidos.
$clave_venta = preg_match('/^[a-f0-9]{16,64}$/', (string) ($cuerpo["clave"] ?? "")) ? (string) $cuerpo["clave"] : "";
$firma = $clave_venta !== "" ? hash("sha256", $usuario["id"] . "|" . $clave_venta) : null;
$clave_bloqueo = "venta-" . (int) $usuario["id"];
$bloqueo = $bd->query("SELECT GET_LOCK('" . $clave_bloqueo . "', 15) AS ok")->fetch_assoc();
if ((int) ($bloqueo["ok"] ?? 0) !== 1) {
    responder_error("Hay otra compra en proceso. Espera unos segundos e intenta de nuevo.", 409);
}

$previa = null;
if ($firma !== null) {
    $repetida = $bd->prepare(
        "SELECT folio, total, estado_pedido, cupon FROM ventas
         WHERE firma_venta = ? AND fecha >= NOW() - INTERVAL 600 SECOND
         ORDER BY id DESC LIMIT 1"
    );
    $repetida->bind_param("s", $firma);
    $repetida->execute();
    $previa = $repetida->get_result()->fetch_assoc();
    $repetida->close();
}

if ($previa) {
    $bd->query("SELECT RELEASE_LOCK('" . $clave_bloqueo . "')");
    responder_ok([
        "folio" => (string) $previa["folio"],
        "total" => (float) $previa["total"],
        "estado" => (string) $previa["estado_pedido"],
        "cupon" => $previa["cupon"],
        "repetida" => true
    ]);
}

$bd->begin_transaction();

try {
    $total = 0.0;
    $lineas = []; // [producto_id, nombre_snapshot, cantidad, precio_unitario]

    $consulta_producto = $bd->prepare(
        "SELECT nombre, precio_final, en_oferta, descuento, stock, estado, personalizacion
         FROM productos WHERE id = ? LIMIT 1 FOR UPDATE"
    );

    // Cantidad acumulada por producto: si el carrito trae el mismo artículo
    // en varias líneas (por ejemplo, con personalizaciones distintas), el
    // stock se valida contra la suma y nunca se puede vender de más.
    $solicitado = [];

    $cambios_precio = []; // precios que el cliente vio y que ya no son los vigentes
$ids_sin_stock = []; // productos que ya no tienen existencias o no están activos
    foreach ($items as $item) {
        $id = (int) ($item["id"] ?? 0);
        $cantidad = min(99, max(1, (int) ($item["cantidad"] ?? 1)));
        $opciones_enviadas = is_array($item["opciones"] ?? null) ? $item["opciones"] : [];

        if ($id <= 0) {
            throw new RuntimeException("Hay un artículo sin identificador de producto.");
        }

        $consulta_producto->bind_param("i", $id);
        $consulta_producto->execute();
        $producto = $consulta_producto->get_result()->fetch_assoc();

        if (!$producto) {
            $ids_sin_stock[] = $id;
            throw new RuntimeException("Un producto del carrito ya no existe.");
        }
        // Solo se vende lo que está activo: un producto eliminado o marcado
        // como agotado (aunque conserve existencias) no debe poder comprarse.
        if ($producto["estado"] !== "activo") {
            $ids_sin_stock[] = $id;
            throw new RuntimeException("\"{$producto["nombre"]}\" ya no está disponible.");
        }
        $solicitado[$id] = ($solicitado[$id] ?? 0) + $cantidad;
        if ((int) $producto["stock"] < $solicitado[$id]) {
            $ids_sin_stock[] = $id;
            throw new RuntimeException("No hay stock suficiente de \"{$producto["nombre"]}\".");
        }

        // Precio base: el guardado en la BD (ya incluye el margen) menos
        // la oferta vigente del producto, igual que ve el carrito.
        $unitario = (float) $producto["precio_final"];
        if (((int) $producto["en_oferta"]) === 1) {
            $descuento_producto = min(95, max(0, (int) $producto["descuento"]));
            if ($descuento_producto > 0) {
                $unitario = round($unitario * (1 - $descuento_producto / 100), 2);
            }
        }
        $etiquetas_elegidas = [];

        // Extras de personalización validados contra lo guardado en la BD.
        $grupos = json_decode((string) ($producto["personalizacion"] ?? "null"), true);
        if (is_array($grupos)) {
            foreach ($grupos as $grupo) {
                $valor_enviado = null;
                foreach ($opciones_enviadas as $opcion) {
                    if (($opcion["grupo"] ?? "") === ($grupo["grupo"] ?? "")) {
                        $valor_enviado = (string) ($opcion["valor"] ?? "");
                        break;
                    }
                }

                $elegida = null;
                foreach (($grupo["opciones"] ?? []) as $opcion_bd) {
                    if ($valor_enviado !== null && ($opcion_bd["valor"] ?? "") === $valor_enviado) {
                        $elegida = $opcion_bd;
                        break;
                    }
                }

                // Sin opción enviada (o inválida) se usa la primera (incluida).
                if (!$elegida) {
                    $elegida = $grupo["opciones"][0] ?? null;
                }
                if (!$elegida) {
                    continue;
                }

                $unitario += (float) ($elegida["extra"] ?? 0);
                $etiquetas_elegidas[] = (string) ($elegida["etiqueta"] ?? "");
            }
        }

        $unitario = round($unitario, 0); // se cobra en pesos enteros, igual que se muestra
        $total += $unitario * $cantidad;

        $nombre_snapshot = (string) $producto["nombre"];
        if (count($etiquetas_elegidas)) {
            $nombre_snapshot .= " — " . implode(", ", $etiquetas_elegidas);
        }
        $nombre_snapshot = mb_substr($nombre_snapshot, 0, 180, "UTF-8");

        $lineas[] = [$id, $nombre_snapshot, $cantidad, $unitario];
        if (isset($item["precio"]) && (int) round((float) $item["precio"]) !== (int) $unitario) {
            $cambios_precio[] = [
                "id" => $id,
                "nombre" => (string) $producto["nombre"],
                "anterior" => (int) round((float) $item["precio"]),
                "nuevo" => (int) $unitario
            ];
        }
    }
    $consulta_producto->close();

    // El cliente vio otros precios: se avisa antes de cobrar, salvo que los acepte.
    if (count($cambios_precio) && empty($cuerpo["aceptarCambios"])) {
        $bd->rollback();
        $bd->query("SELECT RELEASE_LOCK('" . $clave_bloqueo . "')");
        http_response_code(409);
        cabeceras_json();
        echo json_encode([
            "ok" => false,
            "codigo" => "precio_cambiado",
            "mensaje" => "Algunos precios cambiaron desde que agregaste los productos.",
            "cambios" => $cambios_precio
        ], JSON_UNESCAPED_UNICODE);
        exit;
    }

    // Cupón: solo cuenta si existe y está activo.
    $cupon_aplicado = null;
    if ($codigo_cupon !== "") {
        $consulta = $bd->prepare(
            "SELECT codigo, descuento_porcentaje FROM cupones WHERE codigo = ? AND activo = 1 LIMIT 1"
        );
        $consulta->bind_param("s", $codigo_cupon);
        $consulta->execute();
        $cupon = $consulta->get_result()->fetch_assoc();
        $consulta->close();

        if (!$cupon) {
            throw new RuntimeException("El cupón \"$codigo_cupon\" no existe o ya no está activo.");
        }

        $cupon_aplicado = $cupon["codigo"];
        $descuento_cupon = min(100, max(0, (int) $cupon["descuento_porcentaje"]));
        $total = max(0.0, round($total * (1 - $descuento_cupon / 100), 0));
    }

    $total = max(0.0, round($total, 0));
    $folio = generar_folio();
    $estado = $metodo === "tarjeta" ? "pagado" : "pendiente";
    $usuario_id = $usuario ? (int) $usuario["id"] : null;

    // Cabecera de la venta.
    $insertar_venta = $bd->prepare(
        "INSERT INTO ventas (folio, usuario_id, total, metodo_pago, referencia_pago, rfc_factura,
                             direccion_envio, cupon, estado_pedido, firma_venta)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
    );
    // Tipos: folio s · usuario_id i · total d · resto s (7 campos de texto).
    $insertar_venta->bind_param(
        "sidsssssss",
        $folio, $usuario_id, $total, $metodo, $referencia, $rfc, $direccion, $cupon_aplicado, $estado, $firma
    );
    $insertar_venta->execute();
    $venta_id = (int) $bd->insert_id;
    $insertar_venta->close();

    // Renglones de la venta.
    $insertar_detalle = $bd->prepare(
        "INSERT INTO detalle_ventas (venta_id, producto_id, nombre_producto, cantidad, precio_unitario)
         VALUES (?, ?, ?, ?, ?)"
    );
    $actualizar_stock = $bd->prepare(
        "UPDATE productos SET stock = stock - ?, vendidos = vendidos + ? WHERE id = ? AND stock >= ?"
    );
    $marcar_agotado = $bd->prepare(
        "UPDATE productos SET estado = 'agotado' WHERE id = ? AND stock = 0 AND estado = 'activo'"
    );

    foreach ($lineas as [$id, $nombre_snapshot, $cantidad, $unitario]) {
        $insertar_detalle->bind_param("iisid", $venta_id, $id, $nombre_snapshot, $cantidad, $unitario);
        $insertar_detalle->execute();

        $actualizar_stock->bind_param("iiii", $cantidad, $cantidad, $id, $cantidad);
        $actualizar_stock->execute();

        // Si la fila cambió entre la lectura y la escritura, se revierte
        // toda la venta en lugar de dejar existencias negativas.
        if ($actualizar_stock->affected_rows !== 1) {
            $ids_sin_stock[] = $id;
            throw new RuntimeException("No hay stock suficiente de \"$nombre_snapshot\".");
        }

        $marcar_agotado->bind_param("i", $id);
        $marcar_agotado->execute();
    }
    $insertar_detalle->close();
    $actualizar_stock->close();
    $marcar_agotado->close();

    // La preferencia de método de pago se actualiza en la cuenta.
    if ($usuario) {
        $actualizar_metodo = $bd->prepare("UPDATE usuarios SET metodo_pago = ? WHERE id = ?");
        $actualizar_metodo->bind_param("si", $metodo, $usuario_id);
        $actualizar_metodo->execute();
        $actualizar_metodo->close();
    }

    $bd->commit();
    $bd->query("SELECT RELEASE_LOCK('" . $clave_bloqueo . "')");

    registrar_bitacora(
        $bd,
        $usuario["nombre"] ?? "Invitado",
        $usuario["rol"] ?? "cliente",
        "venta",
        "Venta $folio por $total MXN (" . count($lineas) . " renglones)"
    );

    responder_ok([
        "folio" => $folio,
        "total" => $total,
        "estado" => $estado,
        "cupon" => $cupon_aplicado
    ]);
} catch (mysqli_sql_exception $error) {
    // Un fallo de base de datos nunca se muestra al cliente: se registra
    // en el log y se responde con un mensaje genérico.
    $bd->rollback();
    $bd->query("SELECT RELEASE_LOCK('" . $clave_bloqueo . "')");
    error_log("procesar_venta SQL: " . $error->getMessage());
    responder_error("No se pudo completar la compra. Intenta de nuevo.", 500);
} catch (RuntimeException $error) {
    // Reglas de negocio (stock, cupón, producto inexistente): mensaje claro.
    $bd->rollback();
    $bd->query("SELECT RELEASE_LOCK('" . $clave_bloqueo . "')");
    if (count($ids_sin_stock)) {
        http_response_code(409);
        cabeceras_json();
        echo json_encode([
            "ok" => false,
            "codigo" => "sin_stock",
            "mensaje" => $error->getMessage(),
            "ids" => array_values(array_unique($ids_sin_stock))
        ], JSON_UNESCAPED_UNICODE);
        exit;
    }
    responder_error($error->getMessage(), 409);
} catch (Throwable $error) {
    $bd->rollback();
    $bd->query("SELECT RELEASE_LOCK('" . $clave_bloqueo . "')");
    error_log("procesar_venta: " . $error->getMessage());
    responder_error("No se pudo completar la compra. Intenta de nuevo.", 500);
}
