<?php
// prueba-conexion.php — Comprueba que Apache, PHP y la base de datos se comunican.
// Si todo está bien muestra "Conexión exitosa". Puede retirarse después de instalar.

require_once __DIR__ . "/../conexion.php";

try {
    $conexion = obtenerConexion();

    $fila = $conexion->query("SELECT DATABASE() AS base")->fetch_assoc();

    echo "Conexión exitosa";
    echo "<br>Base de datos: " . htmlspecialchars((string) $fila["base"], ENT_QUOTES, "UTF-8");
    echo "<br>Juego de caracteres: " . htmlspecialchars($conexion->character_set_name(), ENT_QUOTES, "UTF-8");
} catch (Throwable $error) {
    http_response_code(500);
    echo "Error de conexión: " . htmlspecialchars($error->getMessage(), ENT_QUOTES, "UTF-8");
}
