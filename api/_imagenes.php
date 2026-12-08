<?php
// _imagenes.php — Miniaturas ligeras para las tarjetas del catálogo.
// Una foto PNG o JPG se reduce a 480 px de ancho y se guarda como JPEG junto a
// la original (nombre.miniatura.jpg). Si no hay miniatura, la tienda usa la foto
// original. Usa la extensión GD de PHP, que trae XAMPP. WebP y AVIF se dejan
// como están: GD de XAMPP no puede leerlos.

declare(strict_types=1);

const ANCHO_MINIATURA = 480;
const SUFIJO_MINIATURA = ".miniatura.jpg";

function raiz_tienda(): string
{
    return dirname(__DIR__);
}

// Ruta relativa de la miniatura que corresponde a una imagen.
function miniatura_de(string $ruta): string
{
    return (string) preg_replace('/\.[^.\/]+$/', SUFIJO_MINIATURA, $ruta);
}

// Ruta relativa de la miniatura si ya existe; cadena vacía si no existe.
function miniatura_existente(string $ruta): string
{
    if ($ruta === "" || !preg_match('/\.(png|jpe?g)$/i', $ruta)) {
        return "";
    }
    $relativa = miniatura_de($ruta);
    return is_file(raiz_tienda() . "/" . $relativa) ? $relativa : "";
}

// Crea la miniatura de una imagen PNG o JPG. Devuelve true si queda disponible.
function generar_miniatura(string $ruta): bool
{
    if ($ruta === "" || !preg_match('/\.(png|jpe?g)$/i', $ruta)) {
        return false;
    }

    $origen = raiz_tienda() . "/" . $ruta;
    $destino = raiz_tienda() . "/" . miniatura_de($ruta);
    if (!is_file($origen) || !function_exists("imagecreatefromjpeg")) {
        return false;
    }
    if (is_file($destino) && filemtime($destino) >= filemtime($origen)) {
        return true;
    }

    $datos = @getimagesize($origen);
    if (!$datos) {
        return false;
    }

    // Las fotos grandes necesitan más memoria para decodificarse.
    @ini_set("memory_limit", "512M");

    $imagen = $datos[2] === IMAGETYPE_PNG
        ? @imagecreatefrompng($origen)
        : ($datos[2] === IMAGETYPE_JPEG ? @imagecreatefromjpeg($origen) : false);
    if (!$imagen) {
        return false;
    }

    // Se aplana sobre blanco: así la transparencia del PNG no se ve negra en el JPEG.
    $ancho = imagesx($imagen);
    $alto = imagesy($imagen);
    $base = imagecreatetruecolor($ancho, $alto);
    imagefilledrectangle($base, 0, 0, $ancho, $alto, imagecolorallocate($base, 255, 255, 255));
    imagealphablending($base, true);
    imagecopy($base, $imagen, 0, 0, 0, 0, $ancho, $alto);
    imagedestroy($imagen);

    $nuevo_ancho = min(ANCHO_MINIATURA, $ancho);
    $nuevo_alto = (int) round($alto * $nuevo_ancho / $ancho);
    $miniatura = imagecreatetruecolor($nuevo_ancho, $nuevo_alto);
    imagecopyresampled($miniatura, $base, 0, 0, 0, 0, $nuevo_ancho, $nuevo_alto, $ancho, $alto);
    imagedestroy($base);

    $guardado = imagejpeg($miniatura, $destino, 82);
    imagedestroy($miniatura);

    return $guardado && is_file($destino);
}
