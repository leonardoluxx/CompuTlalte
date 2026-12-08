# Pruebas de rendimiento y estrés — Computlalte

Esta carpeta contiene los planes de [Apache JMeter](https://jmeter.apache.org/),
los datos de prueba, los scripts de ejecución y análisis, y los resultados de
las pruebas de rendimiento de la tienda en línea Computlalte.

El objetivo es responder tres preguntas:

1. **¿Cuánto tarda la tienda en condiciones normales?** (prueba de carga)
2. **¿Hasta dónde aguanta antes de degradarse?** (prueba de estrés)
3. **¿Cómo reacciona ante un pico repentino de visitantes?** (prueba de pico)

El informe completo está en
[`../documentos-de-prueba/Informe_Pruebas_Rendimiento_CompuTlalte.docx`](../documentos-de-prueba/Informe_Pruebas_Rendimiento_CompuTlalte.docx),
junto a los casos de prueba del proyecto.

> **Importante:** estas pruebas se ejecutaron contra el servidor de desarrollo
> que sirve la tienda en `http://127.0.0.1:8090` (PHP 8.2 con 8 procesos y
> MySQL/MariaDB locales). Los resultados reflejan ese entorno, no un hosting de
> producción con Apache/Nginx y más workers.

## Estructura

| Ruta | Qué hay |
|---|---|
| `planes/` | Los cuatro planes de JMeter (`carga-lectura`, `carga-mixta`, `pico` y `estres`). |
| `datos/` | Cuentas de prueba (`usuarios.csv`, `usuarios-admin.csv`) y parámetros del entorno (`entorno.env`). |
| `scripts/` | Preparación, ejecución, monitoreo, análisis y generación del informe. |
| `resultados/` | Datos crudos de JMeter (`.jtl`), muestreo del servidor (`*-metricas.csv`) y métricas calculadas (`metricas.json`). |
| `reportes/` | Paneles HTML interactivos de JMeter, uno por prueba. |
| `graficas/` | Gráficas SVG por minuto y comparativas. |

### Scripts

| Script | Para qué sirve |
|---|---|
| `preparar-entorno.sh` | Crea las cuentas y el producto de prueba en la base de datos. |
| `ejecutar-pruebas.sh` | Ejecuta los planes y genera los reportes HTML de JMeter. |
| `limpiar-entorno.sh` | Borra los datos creados por `preparar-entorno.sh`. |
| `monitorear.py` | Muestrea CPU, memoria y procesos durante cada prueba. |
| `analizar.py` | Calcula métricas (`resultados/metricas.json`) y genera las gráficas SVG. |
| `generar-informe.py` | Genera el informe en Word a partir de las métricas y las gráficas. |
| `generar-planes.py` | Regenera los `.jmx` desde una sola definición. |

## Requisitos

- Apache JMeter 5.6.x. En este equipo está instalado como Flatpak
  (`org.apache.jmeter`).
- La tienda en marcha. Por defecto se asume `http://127.0.0.1:8090`.
- MySQL/MariaDB con la base de pruebas (`computlalte_prueba` en este equipo).
- Python 3 (solo biblioteca estándar).
- LibreOffice (`soffice`), solo para generar el informe en Word.

## Cómo reproducir las pruebas

```bash
cd pruebas-rendimiento

# 1. Crear cuentas y producto de prueba (no toca el código de la tienda).
./scripts/preparar-entorno.sh

# 2. Ejecutar todas las pruebas (unos 15 minutos).
./scripts/ejecutar-pruebas.sh

#    O una sola:
./scripts/ejecutar-pruebas.sh carga-mixta

# 3. Calcular métricas, gráficas e informe.
python3 scripts/analizar.py
python3 scripts/generar-informe.py

# 4. (Opcional) Borrar los datos de prueba.
./scripts/limpiar-entorno.sh
```

Los reportes HTML de JMeter quedan en `reportes/<prueba>/index.html`. El
informe en Word se guarda en `../documentos-de-prueba/`.

### Cambiar el destino

Los planes leen las propiedades `host`, `port` y `productoId`:

```bash
flatpak run org.apache.jmeter -n \
  -t planes/carga-mixta.jmx \
  -l resultados/carga-mixta.jtl \
  -e -o reportes/carga-mixta \
  -Jhost=192.168.1.50 -Jport=80
```

También se pueden ajustar los hilos, la rampa y la duración con `-Jhilos=...`,
`-Jrampa=...` y `-Jduracion=...` (en `carga-mixta` los nombres son
`-JhilosVisitantes`, `-JhilosClientes` y `-JhilosAdmin`).

## Qué mide cada prueba

### Carga de lectura (`carga-lectura`)

30 visitantes anónimos durante 3 minutos, con 500 ms de pausa entre peticiones.
Recorren portada, catálogo, ficha de producto, reseñas y ofertas. No hay
escrituras, así que la caché de 2 segundos del servidor se mantiene caliente.
Sirve de línea base: el mejor caso posible.

### Carga mixta (`carga-mixta`)

La mezcla que se espera en un día normal:

- 24 visitantes anónimos.
- 12 clientes con sesión iniciada; el 10 % de sus vueltas termina en compra.
- 2 administradores consultando panel, reportes, pedidos, usuarios y catálogo.

Las compras escriben en la base y **invalidan la caché de lectura**, que es
justamente el efecto que se quiere medir.

### Pico (`pico`)

100 visitantes anónimos entran en 1 segundo y se mantienen 1 minuto. Mide la
capacidad de absorción y la recuperación.

### Estrés (`estres`)

Subida lineal de 0 a 120 clientes en 3 minutos y 2 minutos a plena carga, sin
pausas entre peticiones. Busca el punto en el que el servidor deja de crecer en
throughput y empiezan a subir la latencia y los errores.

## Consideraciones metodológicas

- **Cuentas propias por hilo.** La aplicación limita los intentos de login por
  cuenta (8 cada 15 minutos) y por IP. Para no medir el antiduplicado en vez del
  rendimiento, cada hilo usa una cuenta distinta creada solo para la prueba.
- **Producto de prueba con stock alto.** Las compras usan un producto dedicado
  con stock prácticamente infinito (id en `datos/entorno.env`). Así el inventario
  real no se agota y la prueba es repetible.
- **Datos de la BD reales.** El catálogo, las imágenes y las reseñas son los de
  la base de pruebas; no se inventó un catálogo sintético.
- **Sin recursos embebidos.** Los planes piden explícitamente el HTML, el CSS,
  el JS y las APIs principales, pero no todas las imágenes de cada página. El
  peso de las imágenes es el mismo en todas las pruebas y no cambia las
  conclusiones sobre el servidor.
- **Errores = respuestas HTTP ≥ 400 o respuestas sin `"ok":true`.** Las
  peticiones a la API llevan una aserción que exige `"ok":true`, salvo
  `bootstrap.php`, que solo se evalúa por su código HTTP.
