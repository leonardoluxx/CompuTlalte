<?php
// resenas.php — Reseñas de productos.
// GET  ?producto_id=N  → { reseñas, promedio, total }
// POST                 → guarda una reseña nueva (producto_id, nombre, estrellas, comentario)

declare(strict_types=1);

require __DIR__ . "/_bd.php";

$bd = obtenerConexion();
$metodo = $_SERVER["REQUEST_METHOD"];

// --------------------------------------------------------------- lectura
if ($metodo === "GET") {
    cabeceras_json();

    $producto_id = (int) ($_GET["producto_id"] ?? 0);
    if ($producto_id <= 0) {
        responder_error("Falta producto_id.", 400);
    }

    $consulta = $bd->prepare(
        "SELECT id, producto_id, nombre_usuario, calificacion, comentario, fecha
         FROM resenas_productos WHERE producto_id = ? ORDER BY id DESC"
    );
    $consulta->bind_param("i", $producto_id);
    $consulta->execute();
    $resultado = $consulta->get_result();

    $reseñas = [];
    $suma = 0;
    $total = 0;
    while ($fila = $resultado->fetch_assoc()) {
        $reseñas[] = [
            "id" => (int) $fila["id"],
            "producto_id" => (int) $fila["producto_id"],
            "nombre_usuario" => (string) $fila["nombre_usuario"],
            "calificacion" => (int) $fila["calificacion"],
            "comentario" => (string) ($fila["comentario"] ?? ""),
            "fecha" => (string) $fila["fecha"]
        ];
        $suma += (int) $fila["calificacion"];
        $total++;
    }
    $consulta->close();

    $promedio = $total > 0 ? round($suma / $total, 1) : 0.0;

    echo json_encode([
        "ok" => true,
        "producto_id" => $producto_id,
        "reseñas" => $reseñas,
        "promedio" => $promedio,
        "total" => $total
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

if ($metodo !== "POST") {
    responder_error("Método no permitido.", 405);
}

$cuerpo = leer_cuerpo();
csrf_exigir();
rate_limit("resenas", 20, 60);

$producto_id = (int) ($cuerpo["producto_id"] ?? 0);
$nombre = trim((string) ($cuerpo["nombre"] ?? $cuerpo["nombre_usuario"] ?? ""));
$estrellas = (int) ($cuerpo["estrellas"] ?? $cuerpo["calificacion"] ?? 0);
$comentario = trim((string) ($cuerpo["comentario"] ?? ""));

if ($producto_id <= 0) {
    responder_error("Falta el producto.");
}

// Solo quien compró y pagó el producto puede reseñarlo, una vez, y con un
// límite de frecuencia. El nombre se toma de la cuenta, no del formulario.
$usuario = usuario_de_sesion();
if (!$usuario) {
    responder_error("Inicia sesión para escribir una reseña.", 401);
}
exigir_clave_vigente($usuario);

if ($estrellas < 1 || $estrellas > 5) {
    responder_error("La calificación debe ser de 1 a 5 estrellas.");
}

limitar_por_ip("resenas", 10, 600);
rate_limit("resenas_publicar", 3, 600);

$usuario_id = (int) $usuario["id"];
asegurar_columna($bd, "resenas_productos", "usuario_id", "INT UNSIGNED NULL", "idx_resenas_usuario (usuario_id, producto_id)");

$compra = $bd->prepare(
    "SELECT 1 FROM detalle_ventas d
     JOIN ventas v ON v.id = d.venta_id
     WHERE v.usuario_id = ? AND d.producto_id = ?
       AND v.estado_pedido IN ('pagado', 'enviado', 'entregado')
     LIMIT 1"
);
$compra->bind_param("ii", $usuario_id, $producto_id);
$compra->execute();
$compro = (bool) $compra->get_result()->fetch_assoc();
$compra->close();
if (!$compro) {
    responder_error("Solo puedes reseñar productos que ya hayas comprado y pagado.", 403);
}

$previa = $bd->prepare("SELECT 1 FROM resenas_productos WHERE usuario_id = ? AND producto_id = ? LIMIT 1");
$previa->bind_param("ii", $usuario_id, $producto_id);
$previa->execute();
$ya_reseno = (bool) $previa->get_result()->fetch_assoc();
$previa->close();
if ($ya_reseno) {
    responder_error("Ya escribiste una reseña de este producto.", 409);
}

$nombre = (string) $usuario["nombre"];
$insertar = $bd->prepare(
    "INSERT INTO resenas_productos (producto_id, usuario_id, nombre_usuario, calificacion, comentario)
     VALUES (?, ?, ?, ?, ?)"
);
$insertar->bind_param("iisis", $producto_id, $usuario_id, $nombre, $estrellas, $comentario);
$insertar->execute();
$insertar->close();

responder_ok(["mensaje" => "Tu reseña se guardó correctamente."]);
