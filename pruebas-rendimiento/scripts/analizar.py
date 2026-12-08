#!/usr/bin/env python3
# analizar.py — Calcula las métricas de los JTL y genera las gráficas SVG.
#
# Uso:  python3 scripts/analizar.py
#
# Salidas:
#   resultados/metricas.json   métricas calculadas (entrada de generar-informe.py)
#   graficas/*.svg             gráficas por minuto y comparativas
#
# No necesita dependencias: solo biblioteca estándar.

import csv
import json
import math
import re
from pathlib import Path
from xml.sax.saxutils import escape

RAIZ = Path(__file__).resolve().parents[1]
RESULTADOS = RAIZ / "resultados"
GRAFICAS = RAIZ / "graficas"

PRUEBAS = ["carga-lectura", "carga-mixta", "pico", "estres"]
TRANSACCION = re.compile(r"^\d{2} ")


def percentil(ordenados, p):
    if not ordenados:
        return 0.0
    if len(ordenados) == 1:
        return float(ordenados[0])
    k = max(0, math.ceil(p / 100.0 * len(ordenados)) - 1)
    return float(ordenados[k])


def leer_jtl(ruta):
    filas = []
    with open(ruta, newline="", encoding="utf-8") as f:
        for fila in csv.DictReader(f):
            try:
                fila["elapsed"] = int(fila["elapsed"])
                fila["timeStamp"] = int(fila["timeStamp"])
                fila["bytes"] = int(fila["bytes"])
                fila["allThreads"] = int(fila.get("allThreads") or 0)
                fila["success"] = fila["success"].strip().lower() == "true"
            except (ValueError, KeyError):
                continue
            # JMeter escribe muestras "vacías" de transacciones abiertas al
            # apagar (timeStamp=0, sin código de respuesta). No son peticiones.
            if fila["timeStamp"] <= 0 or not fila.get("responseCode"):
                continue
            filas.append(fila)
    return filas


def leer_metricas(ruta):
    if not ruta.exists():
        return []
    with open(ruta, newline="", encoding="utf-8") as f:
        return [
            {
                "segundo": int(f["segundo"]),
                "load1": float(f["load1"]),
                "cpu": float(f["cpu_pct"]),
                "mem": float(f["mem_disponible_mb"]),
                "php": int(f["procesos_php"]),
                "mysql": float(f["rss_mysql_mb"]),
                "conex": int(f["conexiones_mysql"]),
            }
            for f in csv.DictReader(f)
        ]


def resumir(filas):
    if not filas:
        return {}
    tiempos = sorted(f["elapsed"] for f in filas)
    inicio = min(f["timeStamp"] for f in filas)
    fin = max(f["timeStamp"] + f["elapsed"] for f in filas)
    duracion = max(1, (fin - inicio) / 1000.0)
    errores = sum(1 for f in filas if not f["success"])
    bytes_total = sum(f["bytes"] for f in filas)
    return {
        "muestras": len(filas),
        "errores": errores,
        "error_pct": round(100.0 * errores / len(filas), 2),
        "media_ms": round(sum(tiempos) / len(tiempos), 1),
        "mediana_ms": round(percentil(tiempos, 50), 1),
        "p90_ms": round(percentil(tiempos, 90), 1),
        "p95_ms": round(percentil(tiempos, 95), 1),
        "p99_ms": round(percentil(tiempos, 99), 1),
        "min_ms": tiempos[0],
        "max_ms": tiempos[-1],
        "tps": round(len(filas) / duracion, 2),
        "kb_s": round(bytes_total / 1024.0 / duracion, 1),
        "duracion_s": round(duracion, 1),
        "hilos_max": max((f["allThreads"] for f in filas), default=0),
    }


def por_etiqueta(filas, duracion_global=None):
    grupos = {}
    for f in filas:
        grupos.setdefault(f["label"], []).append(f)
    salida = {}
    for etiqueta, lista in grupos.items():
        r = resumir(lista)
        if duracion_global:
            r["tps"] = round(len(lista) / duracion_global, 2)
        salida[etiqueta] = r
    return dict(sorted(salida.items(), key=lambda kv: kv[1]["muestras"], reverse=True))


def serie_por_minuto(filas, metricas):
    if not filas:
        return []
    inicio = min(f["timeStamp"] for f in filas)
    cubos = {}
    for f in filas:
        minuto = int((f["timeStamp"] - inicio) / 60000)
        cubo = cubos.setdefault(minuto, {"n": 0, "err": 0, "elapsed": [], "hilos": 0})
        cubo["n"] += 1
        cubo["err"] += 0 if f["success"] else 1
        cubo["elapsed"].append(f["elapsed"])
        cubo["hilos"] = max(cubo["hilos"], f["allThreads"])

    # CPU media por minuto a partir del muestreo (cada 2 s).
    cpu_min = {}
    for m in metricas:
        cpu_min.setdefault(m["segundo"] // 60, []).append(m["cpu"])

    serie = []
    for minuto in range(0, max(cubos) + 1):
        cubo = cubos.get(minuto, {"n": 0, "err": 0, "elapsed": [], "hilos": 0})
        ordenados = sorted(cubo["elapsed"])
        serie.append({
            "minuto": minuto,
            "muestras": cubo["n"],
            "errores": cubo["err"],
            "p95_ms": round(percentil(ordenados, 95), 1),
            "media_ms": round(sum(ordenados) / len(ordenados), 1) if ordenados else 0,
            "hilos": cubo["hilos"],
            "cpu": round(sum(cpu_min[minuto]) / len(cpu_min[minuto]), 1) if cpu_min.get(minuto) else 0,
        })
    return serie


def svg_linea(titulo, ylabel, puntos, ruta, color="#e2001a", ymax=None):
    """Gráfica de líneas sencilla (SVG) con puntos (x, y)."""
    ancho, alto = 960, 320
    izq, der, arriba, abajo = 70, 30, 40, 50
    if not puntos:
        puntos = [(0, 0)]
    xs = [p[0] for p in puntos]
    ys = [p[1] for p in puntos]
    xmin, xmax = min(xs), max(xs)
    if xmax == xmin:
        xmax = xmin + 1
    ymax = ymax if ymax is not None else max(ys + [1])
    ymax = max(ymax, 1)

    def px(x):
        return izq + (x - xmin) / (xmax - xmin) * (ancho - izq - der)

    def py(y):
        return alto - abajo - (y / ymax) * (alto - arriba - abajo)

    partes = [
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{ancho}" height="{alto}" '
        f'viewBox="0 0 {ancho} {alto}" font-family="Segoe UI, Arial, sans-serif">',
        f'<rect width="{ancho}" height="{alto}" fill="#ffffff"/>',
        f'<text x="{izq}" y="24" font-size="20" font-weight="bold" fill="#1c1c1c">{titulo}</text>',
    ]

    # Rejilla y etiquetas del eje Y (5 divisiones).
    for i in range(6):
        valor = ymax * i / 5
        y = py(valor)
        partes.append(f'<line x1="{izq}" y1="{y:.1f}" x2="{ancho-der}" y2="{y:.1f}" stroke="#e6e6e6"/>')
        partes.append(
            f'<text x="{izq-8}" y="{y+4:.1f}" font-size="14" fill="#666" text-anchor="end">'
            f'{valor:.0f}</text>'
        )

    # Eje X: una etiqueta por punto (minutos).
    for x, _ in puntos:
        partes.append(
            f'<text x="{px(x):.1f}" y="{alto-abajo+20}" font-size="14" fill="#666" '
            f'text-anchor="middle">{int(x)}</text>'
        )
    partes.append(
        f'<text x="{(izq+ancho-der)/2}" y="{alto-10}" font-size="14" fill="#666" '
        f'text-anchor="middle">minuto</text>'
    )
    partes.append(
        f'<text x="16" y="{(arriba+alto-abajo)/2}" font-size="14" fill="#666" '
        f'transform="rotate(-90 16 {(arriba+alto-abajo)/2})" text-anchor="middle">{ylabel}</text>'
    )

    # Área y línea.
    area = " ".join(f"{px(x):.1f},{py(y):.1f}" for x, y in puntos)
    partes.append(
        f'<polygon points="{izq},{alto-abajo} {area} {ancho-der},{alto-abajo}" '
        f'fill="{color}" fill-opacity="0.10"/>'
    )
    partes.append(
        f'<polyline points="{area}" fill="none" stroke="{color}" stroke-width="2.5"/>'
    )
    for x, y in puntos:
        partes.append(f'<circle cx="{px(x):.1f}" cy="{py(y):.1f}" r="3" fill="{color}"/>')

    partes.append("</svg>")
    ruta.write_text("\n".join(partes), encoding="utf-8")


def svg_barras_horizontal(titulo, elementos, ruta, color="#e2001a", unidad="ms"):
    """Barras horizontales (SVG). elementos: lista de (etiqueta, valor)."""
    elementos = sorted(elementos, key=lambda kv: kv[1], reverse=True)
    ancho, margen_izq, margen_der = 960, 400, 120
    fila, arriba = 30, 56
    alto = arriba + fila * len(elementos) + 24
    maximo = max([v for _, v in elementos] + [1])
    area = ancho - margen_izq - margen_der

    partes = [
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{ancho}" height="{alto}" '
        f'viewBox="0 0 {ancho} {alto}" font-family="Segoe UI, Arial, sans-serif">',
        f'<rect width="{ancho}" height="{alto}" fill="#ffffff"/>',
        f'<text x="20" y="28" font-size="20" font-weight="bold" fill="#1c1c1c">{escape(titulo)}</text>',
    ]
    for i, (etiqueta, valor) in enumerate(elementos):
        y = arriba + i * fila
        ancho_barra = max(2, valor / maximo * area)
        partes.append(
            f'<text x="{margen_izq - 10}" y="{y + 19}" font-size="15" fill="#333" '
            f'text-anchor="end">{escape(str(etiqueta))}</text>'
        )
        partes.append(
            f'<rect x="{margen_izq}" y="{y + 4}" width="{ancho_barra:.1f}" height="16" '
            f'rx="2" fill="{color}" fill-opacity="0.85"/>'
        )
        if unidad == "ms":
            texto = f"{valor:,.0f} ms".replace(",", " ")
        else:
            texto = f"{valor:.1f} {unidad}".replace(".", ",")
        partes.append(
            f'<text x="{margen_izq + ancho_barra + 8:.1f}" y="{y + 19}" font-size="14" '
            f'fill="#333">{texto}</text>'
        )
    partes.append("</svg>")
    ruta.write_text("\n".join(partes), encoding="utf-8")


def main():
    GRAFICAS.mkdir(exist_ok=True)

    datos = {}

    for prueba in PRUEBAS:
        jtl = RESULTADOS / f"{prueba}.jtl"
        if not jtl.exists():
            print(f"  (falta {jtl.name}, se omite)")
            continue

        filas = leer_jtl(jtl)
        http = [f for f in filas if not TRANSACCION.match(f["label"])]
        trans = [f for f in filas if TRANSACCION.match(f["label"])]
        metricas = leer_metricas(RESULTADOS / f"{prueba}-metricas.csv")

        resumen_http = resumir(http)
        resumen_total = resumir(filas)
        duracion = resumen_http.get("duracion_s", 1)
        etiquetas = por_etiqueta(http, duracion)
        serie = serie_por_minuto(http, metricas)

        servidor = {
            "cpu_media": round(sum(m["cpu"] for m in metricas) / len(metricas), 1) if metricas else 0,
            "cpu_max": round(max((m["cpu"] for m in metricas), default=0), 1),
            "mem_min_mb": round(min((m["mem"] for m in metricas), default=0), 0),
            "load_max": round(max((m["load1"] for m in metricas), default=0), 2),
            "mysql_max_mb": round(max((m["mysql"] for m in metricas), default=0), 0),
            "conexiones_max": max((m["conex"] for m in metricas), default=0),
        }

        datos[prueba] = {
            "resumen_http": resumen_http,
            "resumen_total": resumen_total,
            "etiquetas": etiquetas,
            "transacciones": por_etiqueta(trans, duracion),
            "serie": serie,
            "servidor": servidor,
        }

        svg_linea(f"{prueba}: peticiones por minuto", "peticiones",
                  [(s["minuto"], s["muestras"]) for s in serie],
                  GRAFICAS / f"{prueba}-tps.svg", color="#0b6bcb")
        svg_linea(f"{prueba}: p95 por minuto", "ms",
                  [(s["minuto"], s["p95_ms"]) for s in serie],
                  GRAFICAS / f"{prueba}-p95.svg", color="#e2001a")
        svg_linea(f"{prueba}: CPU del servidor por minuto", "% CPU",
                  [(s["minuto"], s["cpu"]) for s in serie],
                  GRAFICAS / f"{prueba}-cpu.svg", color="#1a7f37", ymax=100)
        svg_linea(f"{prueba}: errores por minuto", "errores",
                  [(s["minuto"], s["errores"]) for s in serie],
                  GRAFICAS / f"{prueba}-errores.svg", color="#a15c00")

        print(f"  · {prueba}: {resumen_http['muestras']} peticiones, "
              f"{resumen_http['error_pct']} % errores, {resumen_http['tps']} req/s")

    svg_barras_horizontal(
        "Comparativa: p95 global por prueba",
        [(p, d["resumen_http"]["p95_ms"]) for p, d in datos.items()],
        GRAFICAS / "comparativa-p95.svg",
    )
    svg_barras_horizontal(
        "Comparativa: throughput medio por prueba",
        [(p, d["resumen_http"]["tps"]) for p, d in datos.items()],
        GRAFICAS / "comparativa-throughput.svg",
        color="#0b6bcb",
        unidad="req/s",
    )
    for prueba, d in datos.items():
        svg_barras_horizontal(
            f"{prueba}: p95 por petición",
            [(k, v["p95_ms"]) for k, v in d["etiquetas"].items()],
            GRAFICAS / f"{prueba}-endpoints-p95.svg",
        )

    (RESULTADOS / "metricas.json").write_text(
        json.dumps(datos, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    print("Listo: resultados/metricas.json y graficas/*.svg")


if __name__ == "__main__":
    main()
