<?php
// productos.php — API del catálogo.
// GET            → lista completa (o ?id=N para un solo producto).
// POST crear     → (admin) crea un producto nuevo.
// POST guardar   → (admin) aplica cambios al instante;
//                  (gerente) los guarda como solicitud pendiente.
// POST eliminar  → (admin) marca el producto como eliminado.
// POST restaurar → (admin) vuelve a activar un producto eliminado.

declare(strict_types=1);

require __DIR__ . "/_bd.php";
require __DIR__ . "/_datos.php";

$bd = obtenerConexion();
$metodo = $_SERVER["REQUEST_METHOD"];

// ------------------------------------------------------------ lectura
if ($metodo === "GET") {
    cabeceras_json();
    $visitante = usuario_de_sesion();
    $rol = $visitante["rol"] ?? null;

    // Una ficha concreta solo consulta ese producto (no el catálogo entero).
    if (isset($_GET["id"])) {
        $producto = producto_adaptado_por_id($bd, (int) $_GET["id"]);
        if (!$producto) {
            responder_error("Ese producto no existe.", 404);
        }

        $filtrados = filtrar_costos([$producto], $rol);
        if (!count($filtrados)) {
            responder_error("Ese producto no existe.", 404);
        }
        $producto = $filtrados[0];
        echo json_encode(["ok" => true, "producto" => $producto], JSON_UNESCAPED_UNICODE);
        exit;
    }

    $productos = filtrar_costos(
        obtener_productos($bd, margen_global($bd)),
        $rol
    );

    echo json_encode(["ok" => true, "productos" => $productos], JSON_UNESCAPED_UNICODE);
    exit;
}

if ($metodo !== "POST") {
    responder_error("Método no permitido.", 405);
}

$cuerpo = leer_cuerpo();
$accion = (string) ($cuerpo["accion"] ?? "");
csrf_exigir();
rate_limit("productos", 60, 60);

// ------------------------------------------------------------ escritura
$usuario = usuario_de_sesion();
$rol = $usuario["rol"] ?? "";
$nombre_autor = $usuario["nombre"] ?? "Sistema";

switch ($accion) {
    case "crear":
        $usuario = exigir_rol(["admin"]);
        $datos = $cuerpo["producto"] ?? null;
        if (!is_array($datos)) {
            responder_error("Datos de producto no válidos.");
        }
        $nombre = trim((string) ($datos["nombre"] ?? ""));

        if ($nombre === "") {
            responder_error("El producto necesita un nombre.");
        }

        $costo = max(0, (float) ($datos["costoBase"] ?? 0));
        if ($costo <= 0) {
            responder_error("El costo base debe ser mayor que cero.");
        }
        $margen_global_valor = margen_global($bd);
        $margen_propio = isset($datos["margen"]) && is_numeric($datos["margen"])
            ? min(300, max(0, (float) $datos["margen"]))
            : null;
        $margen_efectivo = $margen_propio ?? $margen_global_valor;
        $precio = round($costo * (1 + $margen_efectivo / 100), 2);
        $tipo = ($datos["tipo"] ?? "computadora") === "accesorio" ? "accesorio" : "computadora";
        $stock = max(0, (int) ($datos["stock"] ?? 0));
        $estado_inicial = $stock > 0 && (!array_key_exists("disponible", $datos) || !empty($datos["disponible"]))
            ? "activo"
            : "agotado";
        $terminos = json_encode(array_values((array) ($datos["terminosBusqueda"] ?? [])), JSON_UNESCAPED_UNICODE);
        $personalizacion = $tipo === "computadora"
            ? json_encode($datos["personalizacion"] ?? null, JSON_UNESCAPED_UNICODE)
            : null;

        $bd->begin_transaction();
        try {
            $categoria_id = id_de_categoria($bd, (string) ($datos["categoria"] ?? "Juegos"));
            $insertar = $bd->prepare(
                "INSERT INTO productos
                    (nombre, descripcion, descripcion_corta, categoria_id, costo_base, precio_final,
                     margen_propio, imagen_url, video_url, stock, estado, marca, tipo, etiqueta,
                     destacado, en_oferta, descuento, terminos_busqueda, personalizacion)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
            );
            $descripcion = (string) ($datos["descripcionLarga"] ?? "");
            $corta = (string) ($datos["especificacionesCortas"] ?? "");
            $imagen = (string) ($datos["imagenPrincipal"] ?? "");
            $video = (string) ($datos["videoUrl"] ?? "");
            $marca = (string) ($datos["marca"] ?? "");
            $etiqueta = (string) ($datos["etiqueta"] ?? "");
            $destacado = !empty($datos["destacado"]) ? 1 : 0;
            $en_oferta = !empty($datos["oferta"]["activa"]) ? 1 : 0;
            $descuento = min(95, max(0, (int) ($datos["oferta"]["descuento"] ?? 0)));
            $insertar->bind_param(
                "sssidddssissssiiiss",
                $nombre, $descripcion, $corta, $categoria_id, $costo, $precio,
                $margen_propio, $imagen, $video, $stock, $estado_inicial, $marca, $tipo, $etiqueta,
                $destacado, $en_oferta, $descuento, $terminos, $personalizacion
            );
            $insertar->execute();
            $id_nuevo = (int) $bd->insert_id;
            $insertar->close();

            // Especificaciones y galería usan el mismo mapper que la edición.
            $datos["tipo"] = $tipo;
            unset($datos["stock"], $datos["ajusteStock"], $datos["disponible"]);
            aplicar_cambios_producto($bd, $id_nuevo, $datos);
            $bd->commit();
        } catch (Throwable $error) {
            $bd->rollback();
            error_log("productos crear: " . $error->getMessage());
            responder_error("No se pudo crear el producto. Intenta de nuevo.", 500);
        }

        registrar_bitacora($bd, $usuario["nombre"], $usuario["rol"], "creacion", "$nombre (creado)");
        responder_ok(["id" => $id_nuevo]);

    case "guardar":
        $usuario = exigir_rol(["admin", "gerente"]);
        $id = (int) ($cuerpo["id"] ?? 0);
        $cambios = $cuerpo["cambios"] ?? null;
        if (!is_array($cambios)) {
            responder_error("Cambios no válidos.");
        }
        $resumen = mb_substr(trim((string) ($cuerpo["resumen"] ?? "Cambios en el producto")), 0, 255, "UTF-8");

        // Regla de negocio: las imágenes son territorio exclusivo del
        // administrador. Si una cuenta gerente intenta colar cambios de
        // imágenes, se eliminan aquí, en el servidor, antes de diferenciar.
        if ($rol === "gerente") {
            unset($cambios["imagenesGaleria"], $cambios["imagenPrincipal"], $cambios["videoUrl"]);
        }

        // Las existencias suelen llegar como ajuste relativo, pero si llega
        // stock absoluto (p. ej. editor visual) se convierte al delta real.
        $tiene_ajuste = array_key_exists("ajusteStock", $cambios);
        $ajuste_stock = (int) ($cambios["ajusteStock"] ?? 0);
        $stock_fijo = array_key_exists("stock", $cambios) ? max(0, (int) $cambios["stock"]) : null;
        unset($cambios["stock"], $cambios["ajusteStock"]);

        $actual = producto_adaptado_por_id($bd, $id);
        if (!$actual) {
            responder_error("Ese producto ya no existe.", 404);
        }
        if (!$tiene_ajuste && $stock_fijo !== null) {
            $ajuste_stock = $stock_fijo - (int) $actual["stock"];
        }

        $diff = diferencias($actual, $cambios);
        if ($ajuste_stock !== 0) {
            $diff["ajusteStock"] = ["antes" => 0, "despues" => $ajuste_stock];
        }
        if (!count($diff)) {
            responder_ok(["aplicado" => false, "sinCambios" => true]);
        }

        if ($rol === "admin") {
            // El administrador tiene la última palabra: aplica al instante.
            // Las imágenes son territorio exclusivo del administrador.
            // Solo se guardan los campos que cambiaron: lo demás conserva lo que hay en la base.
            $aplicar = [];
            foreach ($diff as $campo => $valores) {
                $aplicar[$campo] = $valores["despues"];
            }
            try {
                $bd->begin_transaction();
                aplicar_cambios_producto($bd, $id, $aplicar);
                $bd->commit();
            } catch (RuntimeException $error) {
                $bd->rollback();
                responder_error($error->getMessage(), 409);
            } catch (Throwable $error) {
                $bd->rollback();
                error_log("productos guardar: " . $error->getMessage());
                responder_error("No se pudo guardar el producto. Intenta de nuevo.", 500);
            }
            registrar_bitacora($bd, $usuario["nombre"], $rol, "edicion", "$actual[nombre]: $resumen");
            responder_ok(["aplicado" => true]);
        }

        // El gerente propone: queda pendiente hasta que el admin apruebe.
        $insertar = $bd->prepare(
            "INSERT INTO solicitudes (usuario_id, producto_id, producto_nombre, cambios, resumen)
             VALUES (?, ?, ?, ?, ?)"
        );
        $usuario_id = (int) $usuario["id"];
        $cambios_json = json_encode(["diff" => $diff], JSON_UNESCAPED_UNICODE);
        $insertar->bind_param("iisss", $usuario_id, $id, $actual["nombre"], $cambios_json, $resumen);
        $insertar->execute();
        $insertar->close();

        responder_ok(["aplicado" => false, "solicitud" => true]);

    case "eliminar":
        $usuario = exigir_rol(["admin"]);
        $id = (int) ($cuerpo["id"] ?? 0);
        $actual = producto_adaptado_por_id($bd, $id);
        if (!$actual) {
            responder_error("Ese producto ya no existe.", 404);
        }

        $consulta = $bd->prepare("UPDATE productos SET estado = 'eliminado' WHERE id = ?");
        $consulta->bind_param("i", $id);
        $consulta->execute();
        $consulta->close();

        registrar_bitacora($bd, $usuario["nombre"], $rol, "eliminacion", (string) $actual["nombre"]);
        responder_ok();

    case "restaurar":
        $usuario = exigir_rol(["admin"]);
        $id = (int) ($cuerpo["id"] ?? 0);
        $actual = producto_adaptado_por_id($bd, $id);
        if (!$actual) {
            responder_error("Ese producto ya no existe.", 404);
        }

        $consulta = $bd->prepare("UPDATE productos SET estado = IF(stock > 0, 'activo', 'agotado') WHERE id = ?");
        $consulta->bind_param("i", $id);
        $consulta->execute();
        $consulta->close();

        registrar_bitacora($bd, $usuario["nombre"], $rol, "restauracion", "Producto $id restaurado");
        responder_ok();

    default:
        responder_error("Acción no reconocida.");
}
