# Instalación

Esta carpeta tiene lo necesario para poner la tienda a funcionar la primera vez.
Úsala en este orden:

| Archivo | Qué hace |
|---|---|
| `requisitos.php` | Revisa que XAMPP, PHP y MySQL estén listos. Si algo falta, te dice qué arreglar. |
| `instalador.php` | Crea la base de datos `computlalte_db` y carga los datos de demostración. |
| `prueba-conexion.php` | Confirma que la tienda ya puede hablar con la base de datos. |
| `computlalte_db.sql` | La base de datos completa: tablas, productos y cuentas de prueba. El instalador la usa; no hace falta abrirla. |

Ábrelos en el navegador, con la carpeta copiada en `htdocs\computlalte`:

1. `http://localhost/computlalte/instalacion/requisitos.php`
2. `http://localhost/computlalte/instalacion/instalador.php`
3. `http://localhost/computlalte/instalacion/prueba-conexion.php`

## Antes de instalar

- Si la base de datos todavía no tiene usuarios, cualquiera puede ejecutar el
  instalador. Por eso instálala tú primero.
- Si ya hay productos, el instalador borra los datos actuales y los vuelve a
  cargar. Solo lo puede hacer un administrador con sesión iniciada, y pide
  confirmación. Haz un respaldo antes.
- En Linux, la carpeta `imagenes/` debe ser escribible por el usuario del
  servidor web; si no, el panel no podrá subir fotos:

  ```
  chmod -R 777 imagenes
  ```

  `instalacion/requisitos.php` comprueba este permiso y avisa si falta. En un
  servidor de producción es preferible asignar esas carpetas al usuario del
  servidor web (`daemon` en XAMPP, `www-data` en Apache de Debian/Ubuntu).

## Cuando la tienda ya funcione

Borra esta carpeta del servidor, o protégela con contraseña desde el panel de
tu hosting.

## Más información

El manual técnico (`documentación/manual-tecnico-instalacion.pdf`) explica cada
paso con detalle: cómo instalar en Linux, macOS o un hosting, cómo configurar la
conexión y cómo resolver los problemas más comunes.
