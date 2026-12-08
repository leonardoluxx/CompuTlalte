<?php
// datos.php — El mismo paquete de datos que bootstrap.php, pero en JSON.
// El frontend lo usa para refrescar la información sin recargar la página
// (por ejemplo, después de que el panel guarda un cambio).

declare(strict_types=1);

require __DIR__ . "/_bd.php";
require __DIR__ . "/_datos.php";

cabeceras_json();
header("Cache-Control: no-store");

// Lectura pública: no escribe nada en la sesión. Soltar el bloqueo de la
// sesión cuanto antes evita que peticiones concurrentes del mismo usuario
// se serialicen (clave bajo estrés).
$anonimo = usuario_de_sesion() === null;
if (session_status() === PHP_SESSION_ACTIVE) {
    session_write_close();
}

// Caché de salida SOLO para visitantes anónimos: la respuesta anónima no
// contiene datos de sesión ni costes internos (filtrar_costos los quita),
// es idéntica para todos y caduca en CACHE_TTL_DEFECTO segundos; además se
// invalida al terminar cualquier petición que escriba. Con usuario autenticado
// (admin/gerente/cliente) nunca se cachea: siempre datos frescos.
$clave_cache = "datos_anon";

if ($anonimo) {
    $cacheado = cache_obtener($clave_cache, CACHE_TTL_DEFECTO);
    if ($cacheado !== null) {
        echo $cacheado;
        exit;
    }
}

$json = json_encode(
    array_merge(["ok" => true], datos_para_frontend(obtenerConexion())),
    JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES
);

if ($anonimo) {
    cache_guardar($clave_cache, $json);
}

echo $json;
