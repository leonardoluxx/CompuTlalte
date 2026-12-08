<?php
// _bd.php — Utilidades compartidas por todos los endpoints de la API.
// Se incluye al inicio de cada archivo PHP de /api/.

declare(strict_types=1);

require_once __DIR__ . "/_compat.php";
require_once __DIR__ . "/../conexion.php";
require_once __DIR__ . "/_seguridad.php";
require_once __DIR__ . "/_cache.php";
require_once __DIR__ . "/_imagenes.php";

// Primero lo primero: si el PHP del servidor es más viejo que 7.1, se avisa
// con un mensaje claro en vez de reventar en mitad de un archivo.
exigir_php_compatible();

// El esquema del módulo de seguridad se asegura en cada petición (es
// idempotente y barato): así una base existente también lo recibe.
//
// En una instalación nueva la base todavía no existe (la crea el instalador).
// Si se intentara conectar aquí a DB_NOMBRE, PHP abortaría con el error
// "Unknown database" antes de que el instalador pudiera siquiera mostrarse.
// Por eso solo se refuerza el esquema cuando la base ya está disponible; si
// no, se continúa para que instalador.php y requisitos.php puedan cargar y
// explicar el problema. Los endpoints que necesiten datos responderán con un
// mensaje amigable (BaseDatosNoDisponible) en lugar de un error fatal.
if (base_de_datos_lista()) {
    try {
        asegurar_esquema_seguridad(obtenerConexion());
    } catch (Throwable $e) {
        // MySQL apagado, base a medio migrar o sin permisos: no se rompe la
        // carga de la página; el error real se mostrará al usar la API.
        error_log("Computlalte: no se pudo reforzar el esquema de seguridad: " . $e->getMessage());
    }
}

// ------------------------------------------------------------- sesión
// Todas las peticiones comparten la sesión de PHP (cookie PHPSESSID).
// La cookie es HttpOnly (JavaScript no puede leerla) y SameSite=Lax
// (frena CSRF entre sitios). "secure" se activa solo bajo HTTPS.
if (session_status() === PHP_SESSION_NONE) {
    // La forma de la llamada cambia según la versión de PHP; _compat.php
    // elige la correcta.
    configurar_cookie_sesion();
    session_start();
}

// ------------------------------------------------- invalidación de caché
// Solo peticiones POST exitosas vacían la caché de lectura al terminar, para
// evitar que errores 401/403/405 o métodos HEAD/OPTIONS la invaliden.
if (($_SERVER["REQUEST_METHOD"] ?? "GET") === "POST") {
    register_shutdown_function(static function (): void {
        try {
            if (http_response_code() < 400) {
                cache_invalidar();
            }
        } catch (Throwable $e) {
            // la caché nunca debe impedir que la respuesta se entregue
        }
    });
}

// ------------------------------------------------------------- CSRF
// Token por sesión (stateless dentro de la sesión). Se valida en cada POST mutante.
function csrf_token(): string
{
    if (empty($_SESSION["csrf"])) {
        $_SESSION["csrf"] = bin2hex(random_bytes(32));
    }
    return $_SESSION["csrf"];
}

function csrf_verificar(string $token): bool
{
    $sessionToken = $_SESSION["csrf"] ?? "";
    if ($sessionToken === "" || $token === "") {
        return false;
    }
    return hash_equals($sessionToken, $token);
}

function csrf_exigir(): void
{
    if ($_SERVER["REQUEST_METHOD"] === "POST") {
        // El token puede viajar en el cuerpo JSON o en la cabecera
        // X-CSRF-Token: se aceptan los dos canales para que ninguna página
        // válida quede bloqueada. La comprobación sigue siendo estricta
        // (hash_equals); solo se flexibiliza de dónde se lee.
        $cuerpo = leer_cuerpo();
        $token = (string) ($cuerpo["csrf"] ?? "");
        if ($token === "") {
            $token = (string) ($_SERVER["HTTP_X_CSRF_TOKEN"] ?? "");
        }
        if ($token === "") {
            $token = (string) ($_POST["csrf"] ?? "");
        }
        if (!csrf_verificar($token)) {
            http_response_code(403);
            responder_error("La verificación de seguridad falló. Intenta de nuevo: el token se renueva automáticamente.", 403);
        }
    }
}

// ------------------------------------------------------------- Rate limiting
// Límite simple por acción + sesión. No persistente (reinicia al cerrar sesión).
function rate_limit(string $accion, int $max = 30, int $ventana = 60): void
{
    $ahora = time();
    $clave = "rate_" . $accion;
    $historial = $_SESSION[$clave] ?? [];
    // Con función anónima clásica: las funciones flecha (fn) llegaron en PHP
    // 7.4 y en un PHP anterior esta línea daba un error de sintaxis en $t.
    $historial = array_filter($historial, function ($marca) use ($ahora, $ventana) {
        return $ahora - $marca < $ventana;
    });
    if (count($historial) >= $max) {
        http_response_code(429);
        responder_error("Demasiadas peticiones. Espera un momento.", 429);
    }
    $historial[] = $ahora;
    $_SESSION[$clave] = $historial;
}

// Límite por IP pensado para ataques sin sesión (fuerza bruta de login o
// de recuperación de contraseña). El rate_limit de sesión se salta
// fácilmente descartando la cookie; este no. Usa un archivo con bloqueo en
// el directorio temporal: no requiere base de datos ni extensiones extra.
function limitar_por_ip(string $accion, int $max = 60, int $ventana = 60, bool $solo_consultar = false): void
{
    $ip = (string) ($_SERVER["REMOTE_ADDR"] ?? "desconocida");
    $archivo = rtrim(sys_get_temp_dir(), DIRECTORY_SEPARATOR)
        . DIRECTORY_SEPARATOR . "computlalte_rl_" . sha1($accion . "|" . $ip) . ".json";

    $manejador = @fopen($archivo, "c+");
    if (!$manejador) {
        return; // Sin permisos de escritura no se bloquea el servicio.
    }

    if (!flock($manejador, LOCK_EX)) {
        fclose($manejador);
        return;
    }

    $ahora = microtime(true);
    $crudo = stream_get_contents($manejador);
    $marcas = json_decode($crudo ?: "[]", true);
    if (!is_array($marcas)) {
        $marcas = [];
    }

    // Solo cuentan las marcas dentro de la ventana.
    $vigentes = [];
    foreach ($marcas as $marca) {
        if (is_numeric($marca) && $ahora - (float) $marca < $ventana) {
            $vigentes[] = (float) $marca;
        }
    }

    if (count($vigentes) >= $max) {
        flock($manejador, LOCK_UN);
        fclose($manejador);
        http_response_code(429);
        responder_error(
            "Demasiadas solicitudes desde tu conexión. Espera un momento e intenta de nuevo.",
            429
        );
    }

    // En modo consulta solo se comprueba el límite: no se suma la petición
    // actual (se usa antes de verificar una contraseña, para poder cortar
    // el ataque sin gastar CPU en hashes).
    if ($solo_consultar) {
        flock($manejador, LOCK_UN);
        fclose($manejador);
        return;
    }

    $vigentes[] = $ahora;
    rewind($manejador);
    ftruncate($manejador, 0);
    fwrite($manejador, json_encode($vigentes));
    fflush($manejador);
    flock($manejador, LOCK_UN);
    fclose($manejador);
}

// ---------------------------------------------------------- cabeceras
// La API siempre responde JSON y solo acepta peticiones del mismo sitio.
function cabeceras_json(): void
{
    header("Content-Type: application/json; charset=utf-8");
    header("X-Content-Type-Options: nosniff");
    header("X-Frame-Options: DENY");
    header("Referrer-Policy: strict-origin-when-cross-origin");
    header("Permissions-Policy: camera=(), microphone=(), geolocation=()");
    // CSP estricto: solo mismo origen para scripts/styles/fonts, imágenes self+data
    header("Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
}

// ------------------------------------------------------- cuerpo JSON
// Lee el cuerpo de la petición como JSON (fetch del frontend).
function leer_cuerpo(): array
{
    $crudo = file_get_contents("php://input");
    if ($crudo === false || trim($crudo) === "") {
        return [];
    }

    $datos = json_decode($crudo, true);
    return is_array($datos) ? $datos : [];
}

// ------------------------------------------------------- respuestas
// Sin tipo de retorno a propósito: estos ayudantes terminan con exit y el
// tipo "never" solo existe desde PHP 8.1; así el código corre igual en 7.4.
// Añade una columna (y su índice) si la tabla todavía no la tiene. Así una base
// ya instalada se actualiza sola, sin reinstalarla.
function asegurar_columna(mysqli $bd, string $tabla, string $columna, string $definicion, string $indice = ""): void
{
    static $comprobadas = [];
    $clave = $tabla . "." . $columna;
    if (isset($comprobadas[$clave])) {
        return;
    }

    $consulta = $bd->prepare(
        "SELECT COUNT(*) AS total FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?"
    );
    $consulta->bind_param("ss", $tabla, $columna);
    $consulta->execute();
    $existe = (int) $consulta->get_result()->fetch_assoc()["total"] > 0;
    $consulta->close();

    if (!$existe) {
        $sql = "ALTER TABLE `$tabla` ADD COLUMN `$columna` $definicion";
        if ($indice !== "") {
            $sql .= ", ADD KEY $indice";
        }
        try {
            $bd->query($sql);
        } catch (mysqli_sql_exception $error) {
            // Otra petición la creó a la vez: no pasa nada.
        }
    }
    $comprobadas[$clave] = true;
}

// Cada cambio de contraseña sube la versión de sesión: las sesiones abiertas
// con la contraseña anterior dejan de ser válidas. Devuelve la versión nueva.
function nueva_version_sesion(mysqli $bd, int $usuario_id): int
{
    asegurar_columna($bd, "usuarios", "sesion_version", "INT UNSIGNED NOT NULL DEFAULT 0");
    $bd->query("UPDATE usuarios SET sesion_version = sesion_version + 1 WHERE id = " . $usuario_id);
    $fila = $bd->query("SELECT sesion_version FROM usuarios WHERE id = " . $usuario_id)->fetch_assoc();
    return (int) ($fila["sesion_version"] ?? 0);
}

function responder_ok(array $datos = [])
{
    cabeceras_json();
    echo json_encode(array_merge(["ok" => true], $datos), JSON_UNESCAPED_UNICODE);
    exit;
}

function responder_error(string $mensaje, int $codigo_http = 400)
{
    http_response_code($codigo_http);
    cabeceras_json();
    echo json_encode(["ok" => false, "mensaje" => $mensaje], JSON_UNESCAPED_UNICODE);
    exit;
}

// ---------------------------------------------------------- sesión
// Devuelve los datos del usuario con sesión abierta, o null.
// Memoizado por petición: aunque se llame muchas veces (p. ej. dentro de
// normalizar_solicitud por cada propuesta), solo se consulta la BD una vez.
// No hay escritura de `usuario_id` en la sesión durante una misma petición,
// así que el valor no cambia entre llamadas.
function usuario_de_sesion(): ?array
{
    static $memo = null;
    static $resuelto = false;

    if ($resuelto) {
        return $memo;
    }

    if (empty($_SESSION["usuario_id"])) {
        $memo = null;
        $resuelto = true;
        return null;
    }

    $bd = obtenerConexion();
    asegurar_columna($bd, "usuarios", "sesion_version", "INT UNSIGNED NOT NULL DEFAULT 0");
    $consulta = $bd->prepare(
        "SELECT id, nombre, email, rol, direccion, telefono, rfc, metodo_pago, debe_cambiar_clave, sesion_version
         FROM usuarios WHERE id = ? LIMIT 1"
    );
    $id = (int) $_SESSION["usuario_id"];
    $consulta->bind_param("i", $id);
    $consulta->execute();
    $usuario = $consulta->get_result()->fetch_assoc();
    $consulta->close();

    // Si la contraseña cambió después de abrir esta sesión, la sesión se cierra.
    if ($usuario && (int) $usuario["sesion_version"] !== (int) ($_SESSION["version_sesion"] ?? 0)) {
        unset($_SESSION["usuario_id"], $_SESSION["version_sesion"]);
        $usuario = null;
    }
    if ($usuario) {
        unset($usuario["sesion_version"]);
    }

    $memo = $usuario ?: null;
    $resuelto = true;

    return $memo;
}

// Permisos por rol (espejo de los que consume el panel).
function permisos_de_rol(string $rol): array
{
    $permisos = [
        "admin" => [
            "panel", "productos.ver", "precios.ver", "productos.editar", "productos.crear",
            "productos.eliminar", "imagenes.editar", "ofertas.editar", "config.editar",
            "solicitudes.ver", "solicitudes.aprobar", "usuarios.ver", "usuarios.editar"
        ],
        "gerente" => [
            "panel", "productos.ver", "precios.ver", "productos.editar", "ofertas.editar",
            "solicitudes.ver"
        ],
        "cliente" => ["comprar"]
    ];

    return $permisos[$rol] ?? $permisos["cliente"];
}

// Exige que el usuario haya cambiado su contraseña temporal antes de operar.
function exigir_clave_vigente(?array $usuario): void
{
    if ($usuario && (int) ($usuario["debe_cambiar_clave"] ?? 0) === 1) {
        responder_error("Debes cambiar tu contraseña temporal desde Mi cuenta antes de continuar.", 403);
    }
}

// Exige sesión con uno de los roles indicados; si no, corta con 403.
function exigir_rol(array $roles): array
{
    $usuario = usuario_de_sesion();

    if (!$usuario || !in_array($usuario["rol"], $roles, true)) {
        responder_error("No tienes permiso para esta operación.", 403);
    }

    exigir_clave_vigente($usuario);

    return $usuario;
}

// ------------------------------------------------------------ bitácora
function registrar_bitacora(mysqli $bd, string $autor, string $rol, string $accion, string $detalle): void
{
    $autor = mb_substr($autor, 0, 120, "UTF-8");
    $rol = mb_substr($rol, 0, 20, "UTF-8");
    $accion = mb_substr($accion, 0, 30, "UTF-8");
    $detalle = mb_substr($detalle, 0, 255, "UTF-8");

    try {
        $consulta = $bd->prepare(
            "INSERT INTO bitacora (autor, rol, accion, detalle) VALUES (?, ?, ?, ?)"
        );
        $consulta->bind_param("ssss", $autor, $rol, $accion, $detalle);
        $consulta->execute();
        $consulta->close();
    } catch (Throwable $e) {
        error_log("bitacora: " . $e->getMessage());
    }
}

// ------------------------------------------------------- cálculo de precio
// Margen de ganancia global guardado en configuracion (35 % por regla de negocio).
function margen_global(mysqli $bd): float
{
    $resultado = $bd->query("SELECT valor FROM configuracion WHERE clave = 'margen_global' LIMIT 1");
    $fila = $resultado ? $resultado->fetch_assoc() : null;

    return $fila ? (float) $fila["valor"] : 35.0;
}

// Recalcula y guarda el precio_final de un producto con su margen efectivo.
function recalcular_precio(mysqli $bd, int $id_producto): float
{
    $consulta = $bd->prepare("SELECT costo_base, margen_propio FROM productos WHERE id = ? LIMIT 1");
    $consulta->bind_param("i", $id_producto);
    $consulta->execute();
    $producto = $consulta->get_result()->fetch_assoc();
    $consulta->close();

    if (!$producto) {
        return 0.0;
    }

    $margen = $producto["margen_propio"] !== null
        ? (float) $producto["margen_propio"]
        : margen_global($bd);
    $precio = round(((float) $producto["costo_base"]) * (1 + $margen / 100), 2);

    $actualizar = $bd->prepare("UPDATE productos SET precio_final = ? WHERE id = ?");
    $actualizar->bind_param("di", $precio, $id_producto);
    $actualizar->execute();
    $actualizar->close();

    return $precio;
}
