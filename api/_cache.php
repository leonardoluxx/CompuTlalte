<?php
// _cache.php — Caché de salida en disco para respuestas de SOLO LECTURA.
//
// Se guarda en el directorio temporal del sistema (sys_get_temp_dir()): el
// usuario del servidor web (en XAMPP, "daemon") no puede escribir en la
// carpeta del proyecto, pero sí en /tmp. Mismo criterio que el rate limiting.
//
// Garantías:
//  - Escritura ATÓMICA (fichero temporal + rename) para que una petición
//    concurrente nunca lea un JSON a medio escribir (clave bajo estrés).
//  - Caducidad por TTL (por si algo no invalidó).
//  - Invalidación explícita: cualquier petición que no sea GET vacía la
//    caché al terminar (ver _bd.php), y se puede invalidar a mano.
//  - Si la caché no se puede leer/escribir, NUNCA rompe: se recalcula.

declare(strict_types=1);

// Robusto a doble inclusión (require + require_once, o inclusión repetida):
if (defined("COMPUTLALTE_CACHE_LOADED")) {
    return;
}
define("COMPUTLALTE_CACHE_LOADED", true);

define("CACHE_TTL_DEFECTO", 2);          // segundos de frescura por defecto
define("CACHE_PREFIJO", "computlalte_cache_");

function cache_directorio(): string
{
    static $dir = null;

    if ($dir !== null) {
        return $dir;
    }

    $base = rtrim(sys_get_temp_dir(), DIRECTORY_SEPARATOR);
    $dir = $base . DIRECTORY_SEPARATOR . "computlalte_cache";

    if (!is_dir($dir)) {
        @mkdir($dir, 0700, true);
    }

    return $dir;
}

// Cada invalidación cambia la generación. Una lectura que empezó antes guarda
// su resultado bajo la generación leída al inicio de la petición, sin pisar
// una generación más reciente.
function cache_generacion(): string
{
    if (isset($GLOBALS["computlalte_cache_gen"])) {
        return (string) $GLOBALS["computlalte_cache_gen"];
    }
    $valor = @file_get_contents(cache_directorio() . DIRECTORY_SEPARATOR . CACHE_PREFIJO . "generacion");
    $gen = $valor === false ? "0" : trim($valor);
    $GLOBALS["computlalte_cache_gen"] = $gen;
    return $gen;
}

function cache_nueva_generacion(): void
{
    $nueva = bin2hex(random_bytes(8));
    $GLOBALS["computlalte_cache_gen"] = $nueva;
    @file_put_contents(
        cache_directorio() . DIRECTORY_SEPARATOR . CACHE_PREFIJO . "generacion",
        $nueva,
        LOCK_EX
    );
}

function cache_ruta(string $nombre): string
{
    return cache_directorio() . DIRECTORY_SEPARATOR . CACHE_PREFIJO . sha1($nombre . "|" . cache_generacion()) . ".json";
}

/** Devuelve el contenido cacheado si existe y no ha caducado; si no, null. */
function cache_obtener(string $nombre, ?int $ttl = null): ?string
{
    $ttl = $ttl ?? CACHE_TTL_DEFECTO;
    $archivo = cache_ruta($nombre);

    if (!is_file($archivo)) {
        return null;
    }

    $mtime = @filemtime($archivo);
    if ($mtime === false) {
        return null;
    }
    if ($ttl > 0 && (time() - $mtime) > $ttl) {
        return null; // caducado
    }

    $contenido = @file_get_contents($archivo);
    return $contenido === false ? null : $contenido;
}

/** Guarda el contenido de forma atómica. Nunca lanza. */
function cache_guardar(string $nombre, string $contenido): void
{
    $archivo = cache_ruta($nombre);
    $tmp = $archivo . "." . bin2hex(random_bytes(6)) . ".tmp";

    if (@file_put_contents($tmp, $contenido, LOCK_EX) !== false) {
        if (!@rename($tmp, $archivo)) { // rename es atómico en el mismo FS
            @unlink($tmp);
        }
    } else {
        @unlink($tmp);
    }
}

/** Borra una entrada concreta o TODA la caché (por defecto). Nunca lanza. */
function cache_invalidar(string $nombre = "*"): void
{
    if ($nombre !== "*") {
        @unlink(cache_ruta($nombre));
        cache_nueva_generacion();
        return;
    }

    cache_nueva_generacion();
    $dir = cache_directorio();
    $entradas = @glob($dir . DIRECTORY_SEPARATOR . CACHE_PREFIJO . "*.json") ?: [];
    foreach ($entradas as $f) {
        @unlink($f);
    }
}
