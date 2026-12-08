#!/usr/bin/env python3
# monitorear.py — Muestrea CPU, memoria y procesos del servidor durante una prueba.
#
# Uso:  python3 scripts/monitorear.py <archivo.csv> <duracion_segundos>
#
# Escribe una fila cada 2 s con: marca de tiempo, carga media, % CPU ocupada,
# memoria disponible (MB), procesos PHP, RSS de MySQL (MB) y conexiones MySQL.
# Sirve para correlacionar la saturación con el consumo real de la máquina.

import os
import subprocess
import sys
import time


def leer_cpu():
    with open("/proc/stat") as f:
        campos = f.readline().split()[1:]
    valores = [int(x) for x in campos]
    inactivo = valores[3] + (valores[4] if len(valores) > 4 else 0)
    total = sum(valores)
    return total, inactivo


def leer_mem_disponible_mb():
    with open("/proc/meminfo") as f:
        for linea in f:
            if linea.startswith("MemAvailable:"):
                return int(linea.split()[1]) / 1024
    return 0.0


def leer_rss_mb(patron):
    try:
        salida = subprocess.check_output(["ps", "-eo", "rss,comm"], text=True)
    except Exception:
        return 0.0
    total = 0
    for linea in salida.splitlines()[1:]:
        partes = linea.split(None, 1)
        if len(partes) == 2 and patron in partes[1]:
            total += int(partes[0])
    return total / 1024


def contar_procesos(patron):
    try:
        salida = subprocess.check_output(["pgrep", "-fc", patron], text=True).strip()
        return int(salida)
    except Exception:
        return 0


def conexiones_mysql():
    try:
        salida = subprocess.check_output(
            [
                "/opt/lampp/bin/mysql",
                "--socket=/tmp/opencode/mysql.sock",
                "-u", "root", "-N", "-B", "-e",
                "SHOW STATUS LIKE 'Threads_connected'",
            ],
            text=True,
            stderr=subprocess.DEVNULL,
        )
        return int(salida.split()[1])
    except Exception:
        return 0


def main():
    if len(sys.argv) < 3:
        print("Uso: monitorear.py <archivo.csv> <duracion_segundos>")
        sys.exit(1)

    destino = sys.argv[1]
    duracion = int(sys.argv[2])
    intervalo = 2
    inicio = time.time()
    total_prev, inactivo_prev = leer_cpu()

    with open(destino, "w", encoding="utf-8") as f:
        f.write("segundo,load1,cpu_pct,mem_disponible_mb,procesos_php,rss_mysql_mb,conexiones_mysql\n")
        while time.time() - inicio < duracion:
            time.sleep(intervalo)
            total, inactivo = leer_cpu()
            dt = max(1, total - total_prev)
            cpu = 100.0 * (1 - (inactivo - inactivo_prev) / dt)
            total_prev, inactivo_prev = total, inactivo
            load1 = os.getloadavg()[0]
            segundo = int(time.time() - inicio)
            f.write(
                f"{segundo},{load1:.2f},{cpu:.1f},{leer_mem_disponible_mb():.0f},"
                f"{contar_procesos('php')},{leer_rss_mb('mysqld'):.0f},{conexiones_mysql()}\n"
            )
            f.flush()


if __name__ == "__main__":
    main()
