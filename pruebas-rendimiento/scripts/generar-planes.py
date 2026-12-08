#!/usr/bin/env python3
# generar-planes.py — Genera los cuatro planes JMeter de pruebas de rendimiento.
#
# Los .jmx resultantes quedan en planes/. Este script existe para que los planes
# sean fáciles de mantener (misma estructura, mismos supuestos) y para que se
# puedan regenerar si cambia la URL, el producto de prueba o los umbrales.
#
# Uso:  python3 scripts/generar-planes.py
#
# No necesita dependencias externas.

from pathlib import Path
from xml.sax.saxutils import escape

RAIZ = Path(__file__).resolve().parents[1]
PLANES = RAIZ / "planes"
CSV_USUARIOS = str(RAIZ / "datos" / "usuarios.csv")
CSV_ADMIN = str(RAIZ / "datos" / "usuarios-admin.csv")

PRODUCTO_ID = 171          # lo imprime scripts/preparar-entorno.sh
# El catálogo de prueba tiene huecos (14, 24, 40...): 1..13 son ids contiguos
# y seguros para pedir una ficha aleatoria sin provocar 404 artificiales.
RANGO_PRODUCTOS = "1,13"


def e(texto: str) -> str:
    """Escapa texto para nodos y atributos XML."""
    return escape(str(texto), {'"': "&quot;"})


# --------------------------------------------------------------------- piezas
def assertion_ok():
    return (
        '<ResponseAssertion guiclass="AssertionGui" testclass="ResponseAssertion" testname="ok=true">'
        '<collectionProp name="Asserion.test_strings">'
        '<stringProp name="49586">"ok":true</stringProp>'
        '</collectionProp>'
        '<stringProp name="Assertion.custom_message"></stringProp>'
        '<stringProp name="Assertion.test_field">Assertion.response_data</stringProp>'
        '<boolProp name="Assertion.assume_success">false</boolProp>'
        '<intProp name="Assertion.test_type">16</intProp>'
        '</ResponseAssertion><hashTree/>'
    )


def csrf_extractor():
    return (
        '<JSONPostProcessor guiclass="JSONPostProcessorGui" testclass="JSONPostProcessor" testname="Extraer CSRF">'
        '<stringProp name="JSONPostProcessor.referenceNames">csrf</stringProp>'
        '<stringProp name="JSONPostProcessor.jsonPathExprs">$.csrf</stringProp>'
        '<stringProp name="JSONPostProcessor.match_numbers">1</stringProp>'
        '<stringProp name="JSONPostProcessor.defaultValues">NO_CSRF</stringProp>'
        '</JSONPostProcessor><hashTree/>'
    )


def header_manager(cabeceras, nombre="Cabeceras"):
    items = "".join(
        f'<elementProp name="{e(k)}" elementType="Header">'
        f'<stringProp name="Header.name">{e(k)}</stringProp>'
        f'<stringProp name="Header.value">{e(v)}</stringProp>'
        '</elementProp>'
        for k, v in cabeceras.items()
    )
    return (
        f'<HeaderManager guiclass="HeaderPanel" testclass="HeaderManager" testname="{e(nombre)}">'
        f'<collectionProp name="HeaderManager.headers">{items}</collectionProp>'
        '</HeaderManager><hashTree/>'
    )


def sampler(nombre, ruta, metodo="GET", cuerpo=None, cabeceras=None,
            comprobar_ok=False, extraer_csrf=False):
    """Un HTTP Request Sampler con sus hijos (aserciones, extractores, cabeceras)."""
    if cuerpo is None:
        argumentos = '<collectionProp name="Arguments.arguments"/>'
        raw = ""
    else:
        argumentos = (
            '<collectionProp name="Arguments.arguments">'
            '<elementProp name="" elementType="HTTPArgument">'
            '<boolProp name="HTTPArgument.always_encode">false</boolProp>'
            f'<stringProp name="Argument.value">{e(cuerpo)}</stringProp>'
            '<stringProp name="Argument.metadata">=</stringProp>'
            '</elementProp></collectionProp>'
        )
        raw = '<boolProp name="HTTPSampler.postBodyRaw">true</boolProp>'

    xml = (
        f'<HTTPSamplerProxy guiclass="HttpTestSampleGui" testclass="HTTPSamplerProxy" testname="{e(nombre)}">'
        f'<elementProp name="HTTPsampler.Arguments" elementType="Arguments" '
        f'guiclass="HTTPArgumentsPanel" testclass="Arguments" testname="Argumentos">{argumentos}</elementProp>'
        f'<stringProp name="HTTPSampler.path">{e(ruta)}</stringProp>'
        f'<stringProp name="HTTPSampler.method">{metodo}</stringProp>'
        '<boolProp name="HTTPSampler.follow_redirects">true</boolProp>'
        '<boolProp name="HTTPSampler.auto_redirects">false</boolProp>'
        '<boolProp name="HTTPSampler.use_keepalive">true</boolProp>'
        '<boolProp name="HTTPSampler.DO_MULTIPART_POST">false</boolProp>'
        f'{raw}'
        '</HTTPSamplerProxy>'
    )

    hijos = ""
    if comprobar_ok:
        hijos += assertion_ok()
    if extraer_csrf:
        hijos += csrf_extractor()
    if cabeceras:
        hijos += header_manager(cabeceras)
    return xml + "<hashTree>" + hijos + "</hashTree>"


def transaccion(nombre, *hijos):
    return (
        f'<TransactionController guiclass="TransactionControllerGui" testclass="TransactionController" '
        f'testname="{e(nombre)}">'
        '<boolProp name="TransactionController.includeTimers">false</boolProp>'
        '<boolProp name="TransactionController.parent">true</boolProp>'
        '</TransactionController><hashTree>' + "".join(hijos) + "</hashTree>"
    )


def una_vez(nombre, *hijos):
    return (
        f'<OnceOnlyController guiclass="OnceOnlyControllerGui" testclass="OnceOnlyController" '
        f'testname="{e(nombre)}"></OnceOnlyController><hashTree>' + "".join(hijos) + "</hashTree>"
    )


def si(nombre, condicion, *hijos):
    return (
        f'<IfController guiclass="IfControllerPanel" testclass="IfController" testname="{e(nombre)}">'
        f'<stringProp name="IfController.condition">{e(condicion)}</stringProp>'
        '<boolProp name="IfController.evaluateAll">false</boolProp>'
        '<boolProp name="IfController.useExpression">false</boolProp>'
        '</IfController><hashTree>' + "".join(hijos) + "</hashTree>"
    )


def csv_config(nombre, ruta):
    return (
        f'<CSVDataSet guiclass="TestBeanGUI" testclass="CSVDataSet" testname="{e(nombre)}">'
        f'<stringProp name="filename">{e(ruta)}</stringProp>'
        '<stringProp name="fileEncoding">UTF-8</stringProp>'
        '<stringProp name="variableNames">usuario,clave</stringProp>'
        '<boolProp name="ignoreFirstLine">true</boolProp>'
        '<stringProp name="delimiter">,</stringProp>'
        '<boolProp name="quotedData">false</boolProp>'
        '<boolProp name="recycle">true</boolProp>'
        '<boolProp name="stopThread">false</boolProp>'
        '<stringProp name="shareMode">shareMode.all</stringProp>'
        '</CSVDataSet><hashTree/>'
    )


def grupo_hilos(nombre, hilos, rampa, duracion, *hijos, pausa_ms=None):
    pausa = ""
    if pausa_ms:
        pausa = (
            f'<ConstantTimer guiclass="ConstantTimerGui" testclass="ConstantTimer" '
            f'testname="Pausa de usuario ({pausa_ms} ms)">'
            f'<stringProp name="ConstantTimer.delay">{pausa_ms}</stringProp>'
            '</ConstantTimer><hashTree/>'
        )
    return (
        f'<ThreadGroup guiclass="ThreadGroupGui" testclass="ThreadGroup" testname="{e(nombre)}">'
        '<stringProp name="ThreadGroup.on_sample_error">continue</stringProp>'
        '<elementProp name="ThreadGroup.main_controller" elementType="LoopController" '
        'guiclass="LoopControlPanel" testclass="LoopController" testname="Loop Controller">'
        '<boolProp name="LoopController.continue_forever">true</boolProp>'
        '<stringProp name="LoopController.loops">-1</stringProp>'
        '</elementProp>'
        f'<stringProp name="ThreadGroup.num_threads">{e(hilos)}</stringProp>'
        f'<stringProp name="ThreadGroup.ramp_time">{e(rampa)}</stringProp>'
        '<boolProp name="ThreadGroup.scheduler">true</boolProp>'
        f'<stringProp name="ThreadGroup.duration">{e(duracion)}</stringProp>'
        '<stringProp name="ThreadGroup.delay">0</stringProp>'
        '<boolProp name="ThreadGroup.same_user_on_next_iteration">true</boolProp>'
        '</ThreadGroup><hashTree>' + pausa + "".join(hijos) + "</hashTree>"
    )


# ------------------------------------------------------------------ recorridos
def recorrido_anonimo(profundo=True):
    """Portada + catálogo + ofertas, como un visitante que navega sin cuenta."""
    portada = transaccion(
        "01 Portada",
        sampler("GET /index.html", "/index.html"),
        sampler("GET /css/styles.css", "/css/styles.css"),
        sampler("GET /js/script.js", "/js/script.js"),
        sampler("GET /api/bootstrap.php", "/api/bootstrap.php"),
        sampler("GET /api/productos-lista.php", "/api/productos-lista.php", comprobar_ok=True),
        sampler("GET /api/contenido.php", "/api/contenido.php", comprobar_ok=True),
    )

    if profundo:
        catalogo = transaccion(
            "02 Catálogo",
            sampler("GET /accesorios.html", "/accesorios.html"),
            sampler("GET /api/productos-lista.php (catálogo)", "/api/productos-lista.php", comprobar_ok=True),
            sampler("GET /api/productos.php?id=N", f"/api/productos.php?id=${{__Random({RANGO_PRODUCTOS},)}}", comprobar_ok=True),
            sampler("GET /api/resenas.php?producto_id=N", f"/api/resenas.php?producto_id=${{__Random({RANGO_PRODUCTOS},)}}", comprobar_ok=True),
        )
        ofertas = transaccion(
            "03 Ofertas",
            sampler("GET /ofertas.html", "/ofertas.html"),
            sampler("GET /api/datos.php", "/api/datos.php", comprobar_ok=True),
        )
    else:
        catalogo = transaccion(
            "02 Catálogo",
            sampler("GET /accesorios.html", "/accesorios.html"),
            sampler("GET /api/productos-lista.php (catálogo)", "/api/productos-lista.php", comprobar_ok=True),
        )
        ofertas = transaccion(
            "03 Ofertas",
            sampler("GET /ofertas.html", "/ofertas.html"),
        )

    return [portada, catalogo, ofertas]


def login(csv, etiqueta):
    return [
        csv_config(f"Cuentas {etiqueta}", csv),
        una_vez(
            "Login (una sola vez por hilo)",
            transaccion(
                "00 Login",
                sampler("GET /login.html", "/login.html"),
                sampler(
                    "POST /api/login.php",
                    "/api/login.php",
                    metodo="POST",
                    cuerpo='{"identificador":"${usuario}","password":"${clave}"}',
                    cabeceras={"Content-Type": "application/json"},
                    comprobar_ok=True,
                ),
                sampler("GET /api/csrf.php", "/api/csrf.php", comprobar_ok=True, extraer_csrf=True),
                sampler("GET /api/sesion.php", "/api/sesion.php", comprobar_ok=True),
            ),
        ),
    ]


def recorrido_cliente(profundo=True):
    compra = si(
        "¿Compra en esta vuelta? (10 %)",
        "${__Random(1,100,)} <= ${PROB_COMPRA}",
        transaccion(
            "04 Compra",
            sampler(
                "POST /api/procesar_venta.php",
                "/api/procesar_venta.php",
                metodo="POST",
                cuerpo=(
                    '{"items":[{"id":' + str(PRODUCTO_ID) + ',"cantidad":1}],'
                    '"metodoPago":"tarjeta",'
                    '"clave":"${__RandomString(32,0123456789abcdef,)}"}'
                ),
                cabeceras={
                    "Content-Type": "application/json",
                    "X-CSRF-Token": "${csrf}",
                },
                comprobar_ok=True,
            ),
        ),
    )

    if profundo:
        return [
            compra,
            transaccion(
                "05 Mi cuenta",
                sampler("GET /api/cuenta.php", "/api/cuenta.php", comprobar_ok=True),
                sampler("GET /api/productos-lista.php (sesión)", "/api/productos-lista.php", comprobar_ok=True),
                sampler("GET /api/productos.php?id=N", f"/api/productos.php?id=${{__Random({RANGO_PRODUCTOS},)}}", comprobar_ok=True),
            ),
            transaccion(
                "06 Sesión",
                sampler("GET /api/sesion.php (refresco)", "/api/sesion.php", comprobar_ok=True),
            ),
        ]

    return [
        compra,
        transaccion(
            "05 Mi cuenta",
            sampler("GET /api/cuenta.php", "/api/cuenta.php", comprobar_ok=True),
            sampler("GET /api/productos-lista.php (sesión)", "/api/productos-lista.php", comprobar_ok=True),
        ),
    ]


def recorrido_admin():
    return [
        transaccion(
            "10 Panel de control",
            sampler("GET /api/panel-datos.php", "/api/panel-datos.php", comprobar_ok=True),
            sampler("GET /api/reportes.php", "/api/reportes.php", comprobar_ok=True),
            sampler("GET /api/pedidos.php", "/api/pedidos.php", comprobar_ok=True),
            sampler("GET /api/usuarios.php", "/api/usuarios.php", comprobar_ok=True),
            sampler("GET /api/productos.php (admin)", "/api/productos.php", comprobar_ok=True),
            sampler("GET /api/configuracion.php", "/api/configuracion.php", comprobar_ok=True),
        ),
    ]


# --------------------------------------------------------------------- planes
def plan(nombre, comentario, grupos, variables_extra=""):
    return (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<jmeterTestPlan version="1.2" properties="5.0" jmeter="5.6.3">\n'
        '<hashTree>\n'
        f'<TestPlan guiclass="TestPlanGui" testclass="TestPlan" testname="{e(nombre)}">'
        f'<stringProp name="TestPlan.comments">{e(comentario)}</stringProp>'
        '<elementProp name="TestPlan.user_defined_variables" elementType="Arguments" '
        'guiclass="ArgumentsPanel" testclass="Arguments" testname="Variables del plan">'
        '<collectionProp name="Arguments.arguments">'
        '<elementProp name="BASE_HOST" elementType="Argument">'
        '<stringProp name="Argument.name">BASE_HOST</stringProp>'
        '<stringProp name="Argument.value">${__P(host,127.0.0.1)}</stringProp>'
        '<stringProp name="Argument.metadata">=</stringProp>'
        '</elementProp>'
        '<elementProp name="BASE_PORT" elementType="Argument">'
        '<stringProp name="Argument.name">BASE_PORT</stringProp>'
        '<stringProp name="Argument.value">${__P(port,8090)}</stringProp>'
        '<stringProp name="Argument.metadata">=</stringProp>'
        '</elementProp>'
        '<elementProp name="PRODUCTO_ID" elementType="Argument">'
        '<stringProp name="Argument.name">PRODUCTO_ID</stringProp>'
        f'<stringProp name="Argument.value">${{__P(productoId,{PRODUCTO_ID})}}</stringProp>'
        '<stringProp name="Argument.metadata">=</stringProp>'
        '</elementProp>'
        '<elementProp name="PROB_COMPRA" elementType="Argument">'
        '<stringProp name="Argument.name">PROB_COMPRA</stringProp>'
        '<stringProp name="Argument.value">${__P(probCompra,10)}</stringProp>'
        '<stringProp name="Argument.metadata">=</stringProp>'
        '</elementProp>'
        f'{variables_extra}'
        '</collectionProp></elementProp>'
        '<boolProp name="TestPlan.functional_mode">false</boolProp>'
        '<boolProp name="TestPlan.serialize_threadgroups">false</boolProp>'
        '<boolProp name="TestPlan.tearDown_on_shutdown">true</boolProp>'
        '<elementProp name="TestPlan.user_define_classpath" elementType="Arguments" '
        'guiclass="ArgumentsPanel" testclass="Arguments" testname="Classpath">'
        '<collectionProp name="Arguments.arguments"/></elementProp>'
        '</TestPlan>\n'
        '<hashTree>\n'
        '<ConfigTestElement guiclass="HttpDefaultsGui" testclass="ConfigTestElement" '
        'testname="HTTP Request Defaults">'
        '<elementProp name="HTTPsampler.Arguments" elementType="Arguments" '
        'guiclass="HTTPArgumentsPanel" testclass="Arguments" testname="Argumentos">'
        '<collectionProp name="Arguments.arguments"/></elementProp>'
        '<stringProp name="HTTPSampler.domain">${BASE_HOST}</stringProp>'
        '<stringProp name="HTTPSampler.port">${BASE_PORT}</stringProp>'
        '<stringProp name="HTTPSampler.protocol">http</stringProp>'
        '<stringProp name="HTTPSampler.contentEncoding">UTF-8</stringProp>'
        '<stringProp name="HTTPSampler.path"></stringProp>'
        '<stringProp name="HTTPSampler.concurrentPool">6</stringProp>'
        '<stringProp name="HTTPSampler.connect_timeout">5000</stringProp>'
        '<stringProp name="HTTPSampler.response_timeout">20000</stringProp>'
        '</ConfigTestElement>\n<hashTree/>\n'
        '<CookieManager guiclass="CookiePanel" testclass="CookieManager" testname="Cookie Manager">'
        '<collectionProp name="CookieManager.cookies"/>'
        '<boolProp name="CookieManager.clearEachIteration">false</boolProp>'
        '<boolProp name="CookieManager.controlledByThreadGroup">false</boolProp>'
        '</CookieManager>\n<hashTree/>\n'
        + header_manager(
            {
                "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
                              "(KHTML, like Gecko) Chrome/126.0 Safari/537.36 JMeter/5.6.3",
                "Accept": "*/*",
            },
            "Cabeceras de navegador",
        )
        + "\n"
        + "".join(grupos)
        + "\n</hashTree>\n</hashTree>\n</jmeterTestPlan>\n"
    )


def escribir(nombre_archivo, contenido):
    destino = PLANES / nombre_archivo
    destino.write_text(contenido, encoding="utf-8")
    print(f"  · {destino.relative_to(RAIZ)}")


def main():
    PLANES.mkdir(parents=True, exist_ok=True)
    print("Generando planes JMeter...")

    # 1) Carga de lectura: 30 visitantes, 3 minutos, pausa de 500 ms.
    escribir(
        "carga-lectura.jmx",
        plan(
            "Computlalte — Carga de lectura",
            "Carga sostenida de solo lectura (visitantes anónimos). Sin escrituras, "
            "la caché de 2 s del servidor se mantiene caliente.",
            [
                grupo_hilos(
                    "Visitantes anónimos",
                    "${__P(hilos,30)}",
                    "${__P(rampa,30)}",
                    "${__P(duracion,180)}",
                    *recorrido_anonimo(),
                    pausa_ms=500,
                )
            ],
        ),
    )

    # 2) Carga mixta: visitantes + clientes que compran + administrador.
    escribir(
        "carga-mixta.jmx",
        plan(
            "Computlalte — Carga mixta",
            "Mezcla realista: 24 visitantes anónimos, 12 clientes con sesión "
            "(10 % compra) y 2 administradores consultando el panel.",
            [
                grupo_hilos(
                    "Visitantes anónimos",
                    "${__P(hilosVisitantes,24)}",
                    "${__P(rampa,40)}",
                    "${__P(duracion,240)}",
                    *recorrido_anonimo(profundo=False),
                    pausa_ms=500,
                ),
                grupo_hilos(
                    "Clientes autenticados",
                    "${__P(hilosClientes,12)}",
                    "${__P(rampa,40)}",
                    "${__P(duracion,240)}",
                    *login(CSV_USUARIOS, "de cliente"),
                    *recorrido_cliente(),
                    pausa_ms=500,
                ),
                grupo_hilos(
                    "Administrador",
                    "${__P(hilosAdmin,2)}",
                    "${__P(rampa,20)}",
                    "${__P(duracion,240)}",
                    *login(CSV_ADMIN, "de administrador"),
                    *recorrido_admin(),
                    pausa_ms=800,
                ),
            ],
        ),
    )

    # 3) Estrés: subida progresiva hasta 120 hilos, sin pausas.
    escribir(
        "estres.jmx",
        plan(
            "Computlalte — Estrés",
            "Subida progresiva de 0 a 120 usuarios en 3 minutos y 2 minutos a plena "
            "carga. Sin pausas entre peticiones: busca el punto de saturación.",
            [
                grupo_hilos(
                    "Clientes (estrés)",
                    "${__P(hilos,120)}",
                    "${__P(rampa,180)}",
                    "${__P(duracion,300)}",
                    *login(CSV_USUARIOS, "de cliente"),
                    *recorrido_cliente(profundo=False),
                ),
                grupo_hilos(
                    "Administrador (estrés)",
                    "${__P(hilosAdmin,2)}",
                    "${__P(rampa,60)}",
                    "${__P(duracion,300)}",
                    *login(CSV_ADMIN, "de administrador"),
                    *recorrido_admin(),
                ),
            ],
        ),
    )

    # 4) Pico: 100 visitantes en 1 segundo durante 1 minuto.
    escribir(
        "pico.jmx",
        plan(
            "Computlalte — Pico repentino",
            "100 visitantes anónimos entran en 1 segundo durante 1 minuto. Mide la "
            "capacidad de absorción y la recuperación ante un pico brusco.",
            [
                grupo_hilos(
                    "Pico de visitantes",
                    "${__P(hilos,100)}",
                    "${__P(rampa,1)}",
                    "${__P(duracion,60)}",
                    *recorrido_anonimo(profundo=False),
                )
            ],
        ),
    )

    print("Listo.")


if __name__ == "__main__":
    main()
