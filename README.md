# Computlalte

Computlalte es una tienda en línea de computadoras y accesorios. Los clientes
buscan productos, compran, pagan y revisan sus pedidos. Los gerentes y los
administradores tienen además un panel para administrar la tienda.

Está hecha con HTML, CSS, JavaScript, PHP y MySQL (o MariaDB). No necesita
programas extra para compilar nada.

## Qué hay en esta carpeta

| Elemento | Para qué sirve |
|---|---|
| `index.html`, `accesorios.html`, `ofertas.html`, `carrito.html`, `pago.html`, `login.html`, `registro.html`, `cuenta.html`, `panel.html` | Las páginas de la tienda: portada, catálogo, ofertas, carrito, pago, inicio de sesión, registro, Mi cuenta y panel. |
| `api/` | El servidor en PHP. Recibe lo que hace la tienda, valida la sesión y el rol, y guarda los datos en MySQL. |
| `css/` y `js/` | El diseño y el comportamiento de las páginas. El archivo `css/tokens.css` guarda las variables comunes del diseño. |
| `imagenes/` | Fotos del catálogo, anuncios de portada, logotipo y favicon. |
| `fuentes/` | Tipografías locales. La tienda no depende de servicios externos. |
| `conexion.php` | Los parámetros de la base de datos: `DB_HOST`, `DB_PUERTO`, `DB_USUARIO`, `DB_CLAVE`, `DB_NOMBRE`, `DB_CHARSET` y `DB_COLACION`. |
| `instalacion/` | El instalador, la página de requisitos, la prueba de conexión y el archivo `.sql` con la base de demostración. |
| `documentación/` | Los manuales técnico y de usuario, cada uno en Word y en PDF. |
| `documentos-de-prueba/` | Los documentos de las pruebas: los casos de prueba, su seguimiento y el informe de pruebas de rendimiento. |
| `pruebas-rendimiento/` | Los planes de JMeter, los datos, los scripts, los resultados, las gráficas y los reportes de las pruebas de carga y estrés. No se copia al servidor. |

## Cómo empezar

Necesitas XAMPP, que funciona en Windows, Linux y macOS.

1. Copia esta carpeta dentro de la carpeta pública del servidor (en XAMPP es
   `htdocs`) y llámala `computlalte`.
2. Enciende Apache y MySQL desde el panel de XAMPP.
3. Abre en el navegador `http://localhost/computlalte/instalacion/requisitos.php`
   y sigue las indicaciones.

El manual técnico explica cada paso con detalle, y también cómo instalar en
Linux, macOS o un hosting.

## Documentación

Los manuales están en `documentación/`, en Word y en PDF:

- **Manual técnico de instalación:** `manual-tecnico-instalacion.pdf`. Explica
  los requisitos, la instalación en XAMPP y en otros servidores, la base de
  datos, la estructura del proyecto, la seguridad y los respaldos.
- **Manual de usuario:** `manual-usuario.pdf`. Explica cómo comprar, administrar
  la cuenta y trabajar en el panel según el rol.

Los documentos de las pruebas están en `documentos-de-prueba/`:

- **Casos de prueba:** los 46 casos de aceptación, con precondiciones, pasos y
  resultado esperado de cada uno.
- **Seguimiento de casos de prueba:** el avance de los 46 casos en sus 12 bloques.
- **Informe de pruebas de rendimiento:** el entorno medido, los resultados por
  escenario, los hallazgos y las recomendaciones. Los planes y los datos que las
  reproducen están en `pruebas-rendimiento/`, que no forma parte de la tienda.

## Antes de publicar la tienda

Lee el capítulo 8 del manual técnico. Ahí están los pasos de seguridad que hay
que revisar antes de poner la tienda en internet: cambiar las contraseñas de
demostración, usar un usuario propio de MySQL, servir la tienda por HTTPS,
retirar o proteger el instalador y poner `ACCESOS_DE_PRUEBA` en `false`.
