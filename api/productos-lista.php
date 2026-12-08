<?php
// productos-lista.php - Devuelve SOLO el catálogo de productos (JSON).
// Se usa para carga asíncrona tras la carga inicial de bootstrap.php.

declare(strict_types=1);

require __DIR__ . "/_bd.php";
require __DIR__ . "/_datos.php";

$bd = obtenerConexion();
$usuario = usuario_de_sesion();
$rol = $usuario["rol"] ?? null;
if (session_status() === PHP_SESSION_ACTIVE) {
    session_write_close();
}

header("Content-Type: application/json; charset=utf-8");
// Sin caché en el navegador: la tienda debe reflejar al momento los cambios
// de ofertas, precios y disponibilidad. La aceleración va por dentro: caché
// de salida en servidor (solo anónimos, caducidad CACHE_TTL_DEFECTO segundos,
// invalidada al terminar cualquier escritura) + precios ya calculados.
header("Cache-Control: no-store");

$anonimo = $usuario === null;
$clave_cache = "lista_anon";

if ($anonimo) {
    $cacheado = cache_obtener($clave_cache, CACHE_TTL_DEFECTO);
    if ($cacheado !== null) {
        echo $cacheado;
        exit;
    }
}

$json = json_encode([
    "ok" => true,
    "productos" => filtrar_costos(obtener_productos($bd, margen_global($bd)), $rol)
], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

if ($anonimo) {
    cache_guardar($clave_cache, $json);
}

echo $json;
