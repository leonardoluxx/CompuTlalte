<?php
// login.php — Valida las credenciales contra la base de datos.
// Entrada:  { identificador: "correo", password: "..." }
// Salida:   { ok, usuario: {id, nombre, email, rol, ...}, permisos: [...] }
// Al validar, abre la sesión de PHP: las demás páginas la leen solas.

declare(strict_types=1);

require __DIR__ . "/_bd.php";

if ($_SERVER["REQUEST_METHOD"] !== "POST") {
    responder_error("Método no permitido.", 405);
}

$cuerpo = leer_cuerpo();
rate_limit("login", 5, 300);
$identificador = trim((string) ($cuerpo["identificador"] ?? ""));
$password = (string) ($cuerpo["password"] ?? "");

if ($identificador === "" || $password === "") {
    responder_error("Escribe tu correo y tu contraseña.");
}

$bd = obtenerConexion();
asegurar_columna($bd, "usuarios", "sesion_version", "INT UNSIGNED NOT NULL DEFAULT 0");
$consulta = $bd->prepare(
    "SELECT id, nombre, email, password, rol, debe_cambiar_clave, sesion_version FROM usuarios WHERE email = ? LIMIT 1"
);
$consulta->bind_param("s", $identificador);
$consulta->execute();
$usuario = $consulta->get_result()->fetch_assoc();
$consulta->close();

// Si esa IP ya acumuló demasiados fallos, se corta ANTES de verificar el
// hash: el ataque no puede consumir CPU de bcrypt.
limitar_por_ip("login_fallido", 30, 60, true);
$limite_cuenta = "login_cuenta_" . substr(sha1(strtolower($identificador)), 0, 16);
limitar_por_ip($limite_cuenta, 8, 900, true);

// Mensaje genérico a propósito: no se revela si el correo existe o no.
// Se compara siempre, exista o no el correo: así el tiempo de respuesta no lo delata.
$hash_comprobado = $usuario ? (string) $usuario["password"] : "$2y$10$r4mj1tTAuZktIOOgtrbz5u4xAuaqUPbPiYcDtbROXZdpaG8MQN4mq";
$coincide = password_verify($password, $hash_comprobado);
if (!$usuario || !$coincide) {
    // Fuerza bruta: solo se cuentan los intentos fallidos por IP, para no
    // castigar a oficinas o redes compartidas con varios accesos válidos.
    limitar_por_ip("login_fallido", 30, 60);
    limitar_por_ip($limite_cuenta, 8, 900);
    responder_error("Correo o contraseña incorrectos.", 401);
}

// Renueva el id de sesión para evitar fijación de sesión.
session_regenerate_id(true);
$_SESSION["usuario_id"] = (int) $usuario["id"];
$_SESSION["version_sesion"] = (int) $usuario["sesion_version"];

responder_ok([
    "usuario" => [
        "id" => (int) $usuario["id"],
        "nombre" => (string) $usuario["nombre"],
        "email" => (string) $usuario["email"],
        "rol" => (string) $usuario["rol"],
        // Con contraseña temporal el frontend manda a cambiarla sí o sí.
        "debeCambiarClave" => (int) $usuario["debe_cambiar_clave"] === 1
    ],
    "permisos" => permisos_de_rol((string) $usuario["rol"])
]);
