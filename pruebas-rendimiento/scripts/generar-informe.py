#!/usr/bin/env python3
# generar-informe.py — Genera el informe en Word a partir de resultados/metricas.json
# y de las gráficas SVG de graficas/ (producidas por analizar.py).
#
# El documento se guarda en documentos-de-prueba/, junto a los casos de prueba del
# proyecto. No necesita dependencias de Python: el .docx se escribe directamente en
# formato OOXML. Las gráficas se convierten a PNG con LibreOffice (soffice) en un
# directorio temporal, porque Word no muestra SVG de forma fiable en versiones antiguas.
#
# Uso:  python3 scripts/analizar.py && python3 scripts/generar-informe.py

import json
import re
import struct
import subprocess
import tempfile
import zipfile
from datetime import datetime, timezone
from pathlib import Path
from xml.etree import ElementTree
from xml.sax.saxutils import escape

RAIZ = Path(__file__).resolve().parents[1]
GRAFICAS = RAIZ / "graficas"
METRICAS = RAIZ / "resultados" / "metricas.json"
SALIDA = RAIZ.parent / "documentos-de-prueba" / "Informe_Pruebas_Rendimiento_CompuTlalte.docx"

PRUEBAS = ["carga-lectura", "carga-mixta", "pico", "estres"]
NOMBRE = {
    "carga-lectura": "Carga de lectura",
    "carga-mixta": "Carga mixta",
    "pico": "Pico",
    "estres": "Estrés",
}

ROJO = "E2001A"
ROJO_OSCURO = "9E0016"
TEXTO = "1F1F1F"
GRIS = "595959"
CABECERA = "262626"
NBSP = "\u00a0"

NS = (
    'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" '
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" '
    'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" '
    'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" '
    'xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"'
)
CABECERA_XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'


def cargar_datos():
    return json.loads(METRICAS.read_text(encoding="utf-8"))


# ----------------------------------------------------------------- formato
def num(valor, decimales=0):
    texto = f"{valor:,.{decimales}f}"
    return texto.replace(",", NBSP).replace(".", ",")


def ms(valor):
    return f"{num(valor)}{NBSP}ms"


def pct(valor, decimales=1):
    return f"{num(valor, decimales)}{NBSP}%"


def xa(texto):
    return escape(texto, {'"': "&quot;"})


def valoracion(p95):
    if p95 < 1000:
        return "Bueno"
    if p95 < 3000:
        return "Degradado"
    return "Deficiente"


# ------------------------------------------------------------ gráficas PNG
def convertir_graficas(destino):
    svgs = sorted(GRAFICAS.glob("*.svg"))
    subprocess.run(
        ["soffice", "--headless", "--convert-to", "png", "--outdir", str(destino), *map(str, svgs)],
        check=True,
        capture_output=True,
        timeout=300,
    )
    return {svg.stem: destino / f"{svg.stem}.png" for svg in svgs}


def tamano_png(ruta):
    with open(ruta, "rb") as f:
        cabecera = f.read(24)
    return struct.unpack(">II", cabecera[16:24])


# ------------------------------------------------------------ documento
class Documento:
    def __init__(self, png):
        self.png = png
        self.partes = []
        self.imagenes = []
        self.figuras = 0
        self.tablas = 0
        self.id_dibujo = 0

    def _runs(self, texto, propiedades="", negrita_base=False, marcado=True):
        salida = []
        trozos = re.split(r"(\*\*.+?\*\*|`[^`]+`)", texto) if marcado else [texto]
        for trozo in trozos:
            if not trozo:
                continue
            negrita = marcado and trozo.startswith("**") and trozo.endswith("**") and len(trozo) > 4
            codigo = marcado and not negrita and trozo.startswith("`") and trozo.endswith("`") and len(trozo) > 2
            if negrita:
                contenido = trozo[2:-2]
            elif codigo:
                contenido = trozo[1:-1]
            else:
                contenido = trozo
            fuente = '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/>' if codigo else ""
            rpr = fuente + ("<w:b/>" if (negrita or negrita_base) else "") + propiedades
            prop = f"<w:rPr>{rpr}</w:rPr>" if rpr else ""
            salida.append(f'<w:r>{prop}<w:t xml:space="preserve">{escape(contenido)}</w:t></w:r>')
        return "".join(salida)

    def _p(self, contenido="", estilo=None, jc=None, salto=False, mantener=False,
           numerada=False, espacio=None):
        ppr = ""
        if estilo:
            ppr += f'<w:pStyle w:val="{estilo}"/>'
        if mantener:
            ppr += "<w:keepNext/>"
        if salto:
            ppr += "<w:pageBreakBefore/>"
        if numerada:
            ppr += '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>'
        if espacio:
            ppr += espacio
        if jc:
            ppr += f'<w:jc w:val="{jc}"/>'
        marca = f"<w:pPr>{ppr}</w:pPr>" if ppr else ""
        return f"<w:p>{marca}{contenido}</w:p>"

    def portada_linea(self, texto, propiedades="", espacio=None, estilo=None):
        self.partes.append(self._p(self._runs(texto, propiedades), estilo=estilo, espacio=espacio))

    def titulo(self, texto):
        self.partes.append(self._p(self._runs(texto), estilo="Title"))

    def subtitulo(self, texto):
        self.partes.append(self._p(self._runs(texto), estilo="Subtitle"))

    def h1(self, texto, salto=True):
        self.partes.append(self._p(self._runs(texto), estilo="Heading1", salto=salto))

    def h2(self, texto):
        self.partes.append(self._p(self._runs(texto), estilo="Heading2"))

    def h3(self, texto):
        self.partes.append(self._p(self._runs(texto), estilo="Heading3"))

    def parrafo(self, texto, jc=None):
        self.partes.append(self._p(self._runs(texto), jc=jc))

    def vineta(self, texto):
        self.partes.append(self._p(self._runs(texto), estilo="Bullet", numerada=True))

    def nota(self, texto):
        self.partes.append(self._p(self._runs(texto), estilo="Note"))

    def codigo(self, lineas):
        for linea in lineas:
            self.partes.append(
                '<w:p><w:pPr><w:pStyle w:val="Code"/></w:pPr>'
                f'<w:r><w:t xml:space="preserve">{escape(linea)}</w:t></w:r></w:p>'
            )
        self.partes.append(self._p("", estilo="Spacer"))

    def espacio(self):
        self.partes.append(self._p("", estilo="Spacer"))

    def tabla(self, titulo, encabezados, filas, anchos, alineaciones=None, tamano=None):
        self.tablas += 1
        self.partes.append(self._p(
            self._runs(f"Tabla {self.tablas}. {titulo}"), estilo="Caption", mantener=True
        ))
        total = sum(anchos)
        tw = [round(a / total * 9072) for a in anchos]
        tw[-1] += 9072 - sum(tw)
        alineaciones = alineaciones or ["left"] * len(encabezados)
        bordes = "".join(
            f'<w:{lado} w:val="single" w:sz="4" w:space="0" w:color="BFBFBF"/>'
            for lado in ["top", "left", "bottom", "right", "insideH", "insideV"]
        )
        xml = [
            '<w:tbl><w:tblPr><w:tblW w:w="9072" w:type="dxa"/>'
            f"<w:tblBorders>{bordes}</w:tblBorders>"
            '<w:tblLayout w:type="fixed"/>'
            '<w:tblCellMar><w:top w:w="45" w:type="dxa"/><w:left w:w="70" w:type="dxa"/>'
            '<w:bottom w:w="45" w:type="dxa"/><w:right w:w="70" w:type="dxa"/></w:tblCellMar>'
            '<w:tblLook w:val="04A0" w:firstRow="1" w:lastRow="0" w:firstColumn="0" '
            'w:lastColumn="0" w:noHBand="0" w:noVBand="1"/></w:tblPr>',
            "<w:tblGrid>" + "".join(f'<w:gridCol w:w="{w}"/>' for w in tw) + "</w:tblGrid>",
        ]

        def celda(texto_celda, ancho, jc, cabecera, cebra):
            fondo = CABECERA if cabecera else ("F4F4F4" if cebra else "FFFFFF")
            xml_celda = (
                f'<w:tc><w:tcPr><w:tcW w:w="{ancho}" w:type="dxa"/>'
                f'<w:shd w:val="clear" w:color="auto" w:fill="{fondo}"/>'
                '<w:vAlign w:val="center"/></w:tcPr>'
            )
            propiedades = ('<w:color w:val="FFFFFF"/>' if cabecera else "")
            if tamano:
                propiedades += f'<w:sz w:val="{tamano}"/><w:szCs w:val="{tamano}"/>'
            xml_celda += self._p(
                self._runs(str(texto_celda), propiedades, negrita_base=cabecera),
                estilo="TableText", jc=jc,
            )
            return xml_celda + "</w:tc>"

        xml.append(
            '<w:tr><w:trPr><w:cantSplit/><w:tblHeader/></w:trPr>'
            + "".join(celda(t, tw[i], alineaciones[i], True, False)
                      for i, t in enumerate(encabezados))
            + "</w:tr>"
        )
        for k, fila in enumerate(filas):
            xml.append(
                '<w:tr><w:trPr><w:cantSplit/></w:trPr>'
                + "".join(celda(t, tw[i], alineaciones[i], False, k % 2 == 1)
                          for i, t in enumerate(fila))
                + "</w:tr>"
            )
        xml.append("</w:tbl>")
        self.partes.append("".join(xml))
        self.espacio()

    def figura(self, nombre, titulo, ancho_cm=16):
        self.figuras += 1
        ruta = self.png[nombre]
        ancho_px, alto_px = tamano_png(ruta)
        cx = int(ancho_cm * 360000)
        cy = int(cx * alto_px / ancho_px)
        self.imagenes.append(ruta)
        rid = f"rIdImg{len(self.imagenes)}"
        self.id_dibujo += 1
        i = self.id_dibujo
        dibujo = (
            '<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0">'
            f'<wp:extent cx="{cx}" cy="{cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/>'
            f'<wp:docPr id="{i}" name="Figura {self.figuras}" descr="{xa(titulo)}"/>'
            '<wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr>'
            '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">'
            f'<pic:pic><pic:nvPicPr><pic:cNvPr id="{i}" name="{xa(ruta.name)}"/><pic:cNvPicPr/></pic:nvPicPr>'
            f'<pic:blipFill><a:blip r:embed="{rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>'
            f'<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="{cx}" cy="{cy}"/></a:xfrm>'
            '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic>'
            '</a:graphicData></a:graphic></wp:inline></w:drawing></w:r>'
        )
        self.partes.append(self._p(
            dibujo, jc="center", mantener=True,
            espacio='<w:spacing w:before="200" w:after="60"/>',
        ))
        self.partes.append(self._p(
            self._runs(f"Figura {self.figuras}. {titulo}"), estilo="Caption", jc="center"
        ))

    # ---------------------------------------------------------- guardado
    def guardar(self, ruta):
        sect = (
            '<w:sectPr><w:headerReference w:type="default" r:id="rIdEncabezado"/>'
            '<w:footerReference w:type="default" r:id="rIdPie"/>'
            '<w:pgSz w:w="11906" w:h="16838"/>'
            '<w:pgMar w:top="1417" w:right="1417" w:bottom="1417" w:left="1417" '
            'w:header="708" w:footer="567" w:gutter="0"/>'
            '<w:titlePg/></w:sectPr>'
        )
        documento = (
            f"{CABECERA_XML}<w:document {NS}><w:body>"
            + "".join(self.partes) + sect + "</w:body></w:document>"
        )
        encabezado = (
            f"{CABECERA_XML}<w:hdr {NS}>"
            '<w:p><w:pPr><w:pStyle w:val="Header"/></w:pPr>'
            '<w:r><w:t xml:space="preserve">Computlalte · Informe de pruebas de rendimiento y estrés</w:t></w:r></w:p>'
            "</w:hdr>"
        )
        pie = (
            f"{CABECERA_XML}<w:ftr {NS}>"
            '<w:p><w:pPr><w:pStyle w:val="Footer"/></w:pPr>'
            '<w:r><w:t xml:space="preserve">Página </w:t></w:r>'
            '<w:fldSimple w:instr=" PAGE "><w:r><w:t>1</w:t></w:r></w:fldSimple>'
            '<w:r><w:t xml:space="preserve"> de </w:t></w:r>'
            '<w:fldSimple w:instr=" NUMPAGES "><w:r><w:t>1</w:t></w:r></w:fldSimple>'
            "</w:p></w:ftr>"
        )
        fecha = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        partes_xml = {
            "[Content_Types].xml": self._tipos(),
            "_rels/.rels": self._rels_raiz(),
            "docProps/core.xml": (
                f"{CABECERA_XML}"
                '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" '
                'xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" '
                'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">'
                "<dc:title>Informe de pruebas de rendimiento y estrés — Computlalte</dc:title>"
                "<dc:creator>Pruebas de rendimiento</dc:creator>"
                f'<dcterms:created xsi:type="dcterms:W3CDTF">{fecha}</dcterms:created>'
                f'<dcterms:modified xsi:type="dcterms:W3CDTF">{fecha}</dcterms:modified>'
                "</cp:coreProperties>"
            ),
            "docProps/app.xml": (
                f"{CABECERA_XML}"
                '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">'
                "<Application>Microsoft Office Word</Application></Properties>"
            ),
            "word/document.xml": documento,
            "word/_rels/document.xml.rels": self._rels_documento(),
            "word/styles.xml": ESTILOS,
            "word/numbering.xml": NUMERACION,
            "word/settings.xml": AJUSTES,
            "word/header1.xml": encabezado,
            "word/footer1.xml": pie,
        }
        for nombre, contenido in partes_xml.items():
            ElementTree.fromstring(contenido.encode("utf-8"))

        with zipfile.ZipFile(ruta, "w", zipfile.ZIP_DEFLATED) as z:
            for nombre, contenido in partes_xml.items():
                z.writestr(nombre, contenido.encode("utf-8"))
            for i, imagen in enumerate(self.imagenes, 1):
                z.write(imagen, f"word/media/imagen{i}.png")

    def _tipos(self):
        tipos = [
            ("/word/document.xml", "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"),
            ("/word/styles.xml", "application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"),
            ("/word/numbering.xml", "application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"),
            ("/word/settings.xml", "application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"),
            ("/word/header1.xml", "application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"),
            ("/word/footer1.xml", "application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"),
            ("/docProps/core.xml", "application/vnd.openxmlformats-package.core-properties+xml"),
            ("/docProps/app.xml", "application/vnd.openxmlformats-officedocument.extended-properties+xml"),
        ]
        cuerpo = "".join(f'<Override PartName="{p}" ContentType="{t}"/>' for p, t in tipos)
        return (
            f"{CABECERA_XML}"
            '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
            '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
            '<Default Extension="xml" ContentType="application/xml"/>'
            '<Default Extension="png" ContentType="image/png"/>'
            f"{cuerpo}</Types>"
        )

    def _rels_raiz(self):
        return (
            f"{CABECERA_XML}"
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>'
            '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>'
            '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>'
            "</Relationships>"
        )

    def _rels_documento(self):
        base = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
        rels = [
            ("rId1", f"{base}/styles", "styles.xml"),
            ("rId2", f"{base}/numbering", "numbering.xml"),
            ("rId3", f"{base}/settings", "settings.xml"),
            ("rIdEncabezado", f"{base}/header", "header1.xml"),
            ("rIdPie", f"{base}/footer", "footer1.xml"),
        ]
        for i in range(1, len(self.imagenes) + 1):
            rels.append((f"rIdImg{i}", f"{base}/image", f"media/imagen{i}.png"))
        cuerpo = "".join(
            f'<Relationship Id="{rid}" Type="{tipo}" Target="{destino}"/>'
            for rid, tipo, destino in rels
        )
        return (
            f"{CABECERA_XML}"
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            f"{cuerpo}</Relationships>"
        )


# -------------------------------------------------- estilos y configuración
ESTILOS = f"""{CABECERA_XML}
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:docDefaults>
<w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/><w:sz w:val="21"/><w:szCs w:val="21"/><w:lang w:val="es-ES" w:eastAsia="es-ES" w:bidi="ar-SA"/></w:rPr></w:rPrDefault>
<w:pPrDefault><w:pPr><w:spacing w:after="140" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault>
</w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/><w:rPr><w:color w:val="{TEXTO}"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:before="0" w:after="160" w:line="240" w:lineRule="auto"/></w:pPr><w:rPr><w:b/><w:color w:val="{TEXTO}"/><w:sz w:val="60"/><w:szCs w:val="60"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Subtitle"><w:name w:val="Subtitle"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="480"/></w:pPr><w:rPr><w:color w:val="{GRIS}"/><w:sz w:val="32"/><w:szCs w:val="32"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:keepLines/><w:pBdr><w:bottom w:val="single" w:sz="12" w:space="6" w:color="{ROJO}"/></w:pBdr><w:spacing w:before="120" w:after="240"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:color w:val="{TEXTO}"/><w:sz w:val="34"/><w:szCs w:val="34"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:keepLines/><w:spacing w:before="300" w:after="120"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:color w:val="{ROJO_OSCURO}"/><w:sz w:val="26"/><w:szCs w:val="26"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:keepLines/><w:spacing w:before="200" w:after="80"/><w:outlineLvl w:val="2"/></w:pPr><w:rPr><w:b/><w:color w:val="{TEXTO}"/><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Caption"><w:name w:val="caption"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:before="60" w:after="200"/></w:pPr><w:rPr><w:i/><w:color w:val="{GRIS}"/><w:sz w:val="18"/><w:szCs w:val="18"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="TableText"><w:name w:val="Table Text"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:rPr><w:sz w:val="18"/><w:szCs w:val="18"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Note"><w:name w:val="Note"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:keepLines/><w:pBdr><w:left w:val="single" w:sz="24" w:space="8" w:color="{ROJO}"/></w:pBdr><w:shd w:val="clear" w:color="auto" w:fill="F6F6F6"/><w:spacing w:before="120" w:after="200"/><w:ind w:left="227" w:right="113"/></w:pPr><w:rPr><w:sz w:val="20"/><w:szCs w:val="20"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Code"><w:name w:val="Code"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:shd w:val="clear" w:color="auto" w:fill="EFEFEF"/><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/><w:ind w:left="170" w:right="113"/></w:pPr><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/><w:sz w:val="18"/><w:szCs w:val="18"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Bullet"><w:name w:val="Bullet"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="80"/></w:pPr></w:style>
<w:style w:type="paragraph" w:styleId="Spacer"><w:name w:val="Spacer"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:before="0" w:after="80" w:line="240" w:lineRule="auto"/></w:pPr><w:rPr><w:sz w:val="12"/><w:szCs w:val="12"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Header"><w:name w:val="header"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="0"/><w:jc w:val="right"/></w:pPr><w:rPr><w:color w:val="{GRIS}"/><w:sz w:val="16"/><w:szCs w:val="16"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Footer"><w:name w:val="footer"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="0"/><w:jc w:val="center"/></w:pPr><w:rPr><w:color w:val="{GRIS}"/><w:sz w:val="16"/><w:szCs w:val="16"/></w:rPr></w:style>
</w:styles>"""

NUMERACION = f"""{CABECERA_XML}
<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="singleLevel"/>
<w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/>
<w:pPr><w:ind w:left="397" w:hanging="284"/></w:pPr><w:rPr><w:color w:val="{ROJO}"/></w:rPr></w:lvl>
</w:abstractNum>
<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>
</w:numbering>"""

AJUSTES = f"""{CABECERA_XML}
<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:zoom w:percent="100"/><w:defaultTabStop w:val="708"/><w:characterSpacingControl w:val="doNotCompress"/>
<w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat>
</w:settings>"""


# ---------------------------------------------------------- contenido
def construir(d, datos):
    R = {p: datos[p]["resumen_http"] for p in PRUEBAS}
    TX = {p: datos[p]["transacciones"] for p in PRUEBAS}
    ET = {p: datos[p]["etiquetas"] for p in PRUEBAS}
    SE = {p: datos[p]["serie"] for p in PRUEBAS}
    SV = {p: datos[p]["servidor"] for p in PRUEBAS}

    total_http = sum(R[p]["muestras"] for p in PRUEBAS)
    total_tx = sum(t["muestras"] for p in PRUEBAS for t in TX[p].values())
    total_err = sum(R[p]["errores"] for p in PRUEBAS)

    # ---------------------------------------------------------- portada
    d.portada_linea("INFORME TÉCNICO", '<w:color w:val="' + ROJO + '"/><w:sz w:val="22"/>',
                    espacio='<w:spacing w:before="2600" w:after="200"/>')
    d.titulo("Pruebas de rendimiento y estrés")
    d.subtitulo("Tienda en línea Computlalte")
    d.portada_linea("**Fecha de ejecución:** 2 de diciembre de 2026",
                    '<w:color w:val="' + GRIS + '"/>', espacio='<w:spacing w:after="60"/>')
    d.portada_linea("**Herramienta:** Apache JMeter 5.6.3",
                    '<w:color w:val="' + GRIS + '"/>', espacio='<w:spacing w:after="60"/>')
    d.portada_linea("**Entorno probado:** servidor de desarrollo local (127.0.0.1:8090)",
                    '<w:color w:val="' + GRIS + '"/>', espacio='<w:spacing w:after="600"/>')
    d.nota(
        "Los resultados describen un entorno de desarrollo, no un servidor de producción. "
        "Las condiciones en las que se midió se detallan en la sección 3."
    )

    # ---------------------------------------------------------- índice
    d.h1("Contenido", salto=True)
    indice = [
        "1. Resumen ejecutivo",
        "2. Objetivos y alcance",
        "3. Entorno de prueba",
        "4. Metodología",
        "5. Resultados globales",
        "6. Resultados por escenario",
        "7. Análisis y hallazgos",
        "8. Verificaciones de integridad",
        "9. Incidencias durante la preparación",
        "10. Limitaciones",
        "11. Recomendaciones",
        "12. Observaciones fuera del alcance",
        "13. Conclusión",
        "Anexo A. Archivos generados",
        "Anexo B. Gráficas",
        "Anexo C. Cómo reproducir las pruebas",
    ]
    for linea in indice:
        d.parrafo(linea)

    # ---------------------------------------------------- 1. Resumen
    d.h1("1. Resumen ejecutivo")
    d.parrafo(
        "Este documento recoge los resultados de cuatro pruebas de carga y estrés realizadas sobre "
        f"la tienda en línea Computlalte. Entre las cuatro se enviaron **{num(total_http)} peticiones HTTP** "
        f"y se completaron **{num(total_tx)} transacciones de usuario**, es decir, visitas a una página "
        "o flujos completos como iniciar sesión, consultar la cuenta o comprar. "
        f"**Ninguna petición devolvió error** ({num(total_err)} errores en total)."
    )
    d.parrafo(
        "La conclusión principal es que el tiempo de respuesta depende sobre todo de cuántos usuarios "
        "actúan a la vez, y que el límite del sistema en este equipo es la capacidad de cálculo del "
        "procesador. Con hasta 38 usuarios que navegan con pausas, como en un uso normal, el 95 % de "
        f"las peticiones se completa en {ms(R['carga-mixta']['p95_ms'])} o menos. Con 100 usuarios "
        "sin pausa, el percentil 95 supera los dos segundos, y con 122 llega a "
        f"{num(R['estres']['p95_ms'] / 1000, 1)} segundos."
    )
    d.tabla(
        "Resultado por escenario",
        ["Escenario", "Usuarios", "Peticiones", "p95", "p99", "Valoración"],
        [
            [NOMBRE[p], str(R[p]["hilos_max"]), num(R[p]["muestras"]), ms(R[p]["p95_ms"]),
             ms(R[p]["p99_ms"]), valoracion(R[p]["p95_ms"])]
            for p in PRUEBAS
        ],
        [3.4, 2, 2.4, 2.2, 2.2, 2.6],
        ["left", "right", "right", "right", "right", "left"],
    )
    d.parrafo("Antes de publicar la tienda conviene atender tres puntos:")
    d.vineta(
        "**La portada descarga unos 396 KB de datos de productos en cada visita.** Comprimidos con gzip "
        "ocupan unos 54 KB. El archivo `.htaccess` ya activa la compresión para Apache, pero debe "
        "comprobarse en el servidor de despliegue."
    )
    d.vineta(
        "**Bajo carga, incluso las peticiones más sencillas tardan varios segundos.** Esto apunta a un "
        "coste fijo alto por cada petición PHP, que conviene perfilar para confirmarlo."
    )
    d.vineta(
        "**El panel de administración es el flujo más lento de la aplicación.** Su transacción completa "
        "tarda de media 7,4 segundos bajo estrés. Lo usan muy pocas personas a la vez, pero una caché corta "
        "en los reportes sería una mejora de bajo esfuerzo."
    )

    # ---------------------------------------------------- 2. Objetivos
    d.h1("2. Objetivos y alcance")
    d.parrafo("La prueba buscaba responder a tres preguntas:")
    d.vineta("¿Cuál es el tiempo de respuesta de la tienda con una carga normal de usuarios?")
    d.vineta("¿Hasta qué punto se degrada el servicio al aumentar el número de usuarios?")
    d.vineta("¿Cómo reacciona el sistema ante una llegada repentina de visitantes?")
    d.parrafo(
        "Se probaron las páginas principales (portada, catálogo, ofertas y fichas de producto), la "
        "API de la tienda y los flujos de cliente y de administrador: inicio de sesión, consulta de "
        "la cuenta, compra y panel de control. No se probaron las imágenes ni las fuentes, que un "
        "navegador real descargaría, ni el comportamiento desde distintas ubicaciones de red."
    )

    # ---------------------------------------------------- 3. Entorno
    d.h1("3. Entorno de prueba")
    d.parrafo(
        "La tabla siguiente describe el entorno en el que se ejecutaron las pruebas. Todos los "
        "componentes estaban en el mismo equipo."
    )
    d.tabla(
        "Componentes del entorno de prueba",
        ["Componente", "Descripción"],
        [
            ["Equipo", "Linux Mint 22.3 · 4 núcleos · 19 GB de memoria RAM"],
            ["Servidor web", "Servidor integrado de PHP 8.2.12 (`php -S`), con 8 procesos de trabajo, en 127.0.0.1:8090"],
            ["Base de datos", "MariaDB 10.4.32, base computlalte_prueba con unos 160 productos del catálogo real"],
            ["Generador de carga", "Apache JMeter 5.6.3 (Flatpak), en modo sin interfaz gráfica"],
            ["Monitor del servidor", "Muestreo cada 2 s de CPU, carga, memoria, procesos PHP y conexiones a MySQL"],
        ],
        [3.6, 12.4],
    )
    d.nota(
        "**El entorno no es el de producción.** Se usó el servidor de desarrollo de PHP, que no está "
        "pensado para tráfico real y no incluye Apache, mod_deflate ni OPcache. Además, JMeter, PHP y "
        "MariaDB se ejecutaron en el mismo equipo y compitieron por los mismos núcleos. Las cifras sirven "
        "para comparar escenarios y localizar cuellos de botella; no predicen el tiempo de respuesta en un "
        "alojamiento real."
    )

    # ---------------------------------------------------- 4. Metodología
    d.h1("4. Metodología")
    d.h2("4.1 Escenarios")
    d.parrafo(
        "Se diseñaron cuatro escenarios con objetivos distintos. La carga de lectura y la carga mixta "
        "simulan un uso normal, con pausas entre acciones. El pico y el estrés eliminan las pausas para "
        "forzar el sistema."
    )
    d.tabla(
        "Escenarios de prueba",
        ["Escenario", "Usuarios", "Rampa", "Duración", "Pausas", "Actividad"],
        [
            ["Carga de lectura", "30 anónimos", "30 s", "180 s", "500 ms",
             "Portada, catálogo, ofertas, fichas y reseñas. Solo lectura."],
            ["Carga mixta", "24 anónimos, 12 clientes, 2 administradores", "40 s (admin. 20 s)", "240 s",
             "500 ms (admin. 800 ms)",
             "Navegación; inicio de sesión, cuenta y compra (10 % de las vueltas); panel."],
            ["Pico", "100 anónimos", "1 s", "60 s", "Ninguna",
             "Portada, catálogo y ofertas."],
            ["Estrés", "120 clientes, 2 administradores", "180 s (admin. 60 s)", "300 s", "Ninguna",
             "Inicio de sesión, cuenta y compra; panel."],
        ],
        [2.5, 3.2, 2.3, 2.0, 2.6, 3.9],
    )
    d.parrafo(
        "El estrés tiene dos fases: una subida progresiva de tres minutos y dos minutos a plena carga "
        "con 120 clientes. Las fichas de producto piden un identificador aleatorio entre 1 y 13 (ver "
        "sección 9 sobre el motivo de este rango)."
    )
    d.h2("4.2 Datos de prueba")
    d.parrafo(
        "Se crearon 150 cuentas de cliente (de perf001 a perf150) y 4 de administrador, solo para la "
        "prueba. Cada usuario virtual inicia sesión con una cuenta propia, para no acercarse a los límites "
        "de intentos de inicio de sesión que la aplicación aplica por cuenta y por dirección IP. Las compras "
        "se hacen sobre un producto de prueba con 1 000 000 000 unidades en stock, de modo que el inventario "
        "real no se agota. El resto del catálogo y las reseñas son los de la base de datos de pruebas."
    )
    d.h2("4.3 Qué cuenta como error")
    d.parrafo(
        "Una petición se considera error si el servidor responde con un código HTTP 400 o superior, o si "
        "la respuesta de la API no incluye el campo «ok»: true. Las peticiones a la API llevan esa "
        "comprobación en los planes, salvo `bootstrap.php`, que solo se evalúa por su código HTTP."
    )
    d.h2("4.4 Métricas")
    d.vineta("**Media y mediana:** tiempo medio y tiempo central de las peticiones.")
    d.vineta(
        "**p95 y p99:** el 95 % (o el 99 %) de las peticiones tardó ese tiempo o menos. Describen la "
        "experiencia de la mayoría de los usuarios sin que unas pocas peticiones extremas la distorsionen."
    )
    d.vineta("**Throughput:** peticiones completadas por segundo durante la prueba.")
    d.vineta(
        "**Transacción:** conjunto de peticiones que forman una acción del usuario, como cargar una página "
        "completa o completar una compra."
    )
    d.h2("4.5 Criterio de valoración")
    d.parrafo(
        "Para valorar los resultados se usan los umbrales de la tabla siguiente. Son un criterio orientativo "
        "adoptado para este informe, no una norma, y pueden ajustarse a los objetivos del negocio."
    )
    d.tabla(
        "Criterio de valoración según el p95",
        ["p95 de las peticiones", "Valoración", "Qué significa para el usuario"],
        [
            ["Menos de 1 s", "Bueno", "La navegación se percibe fluida."],
            ["Entre 1 s y 3 s", "Degradado", "Se nota la espera, aunque la página funciona."],
            ["Más de 3 s", "Deficiente", "La espera interrumpe la experiencia de compra o de consulta."],
        ],
        [3.6, 2.8, 9.6],
    )

    # ---------------------------------------------------- 5. Globales
    d.h1("5. Resultados globales")
    d.h2("5.1 Comparativa entre escenarios")
    d.parrafo(
        "La tabla resume los cuatro escenarios. Los tiempos se expresan en milisegundos y el throughput en "
        "peticiones por segundo."
    )
    d.tabla(
        "Comparativa de los cuatro escenarios",
        ["Prueba", "Usuarios", "Peticiones", "Errores", "Media", "p95", "p99", "Throughput"],
        [
            [NOMBRE[p], str(R[p]["hilos_max"]), num(R[p]["muestras"]), num(R[p]["errores"]),
             ms(R[p]["media_ms"]), ms(R[p]["p95_ms"]), ms(R[p]["p99_ms"]),
             f"{num(R[p]['tps'], 1)}{NBSP}req/s"]
            for p in PRUEBAS
        ],
        [2.4, 2.0, 2.0, 1.7, 1.9, 1.9, 1.9, 2.2],
        ["left"] + ["right"] * 7,
    )
    d.nota(
        "**Sobre el throughput.** No se puede comparar directamente entre escenarios. La carga de lectura "
        "y la carga mixta incluyen pausas de 500 a 800 ms entre acciones, de modo que el throughput está "
        "limitado por el diseño de la prueba. El pico y el estrés no tienen pausas, y su throughput refleja "
        "la capacidad real del servidor con esa mezcla de peticiones. Por eso el pico genera más peticiones "
        "por segundo que la carga de lectura, aunque sus tiempos de respuesta sean mucho peores."
    )
    d.figura("comparativa-p95", "p95 global por escenario")
    d.figura("comparativa-throughput", "Throughput medio por escenario")

    d.h2("5.2 Uso de recursos del servidor")
    d.parrafo(
        "Durante las pruebas se midió el uso del equipo cada dos segundos. Los dos escenarios de carga "
        "moderada mantienen la CPU en torno al 80-84 % de media, y en el pico y el estrés supera el 95 %. "
        "La memoria disponible nunca bajó de 15 GB y MariaDB no superó 102 MB de memoria residente, con "
        "nueve conexiones abiertas como máximo. El recurso que se agota es, por tanto, la CPU."
    )
    d.tabla(
        "Recursos del equipo durante cada escenario",
        ["Escenario", "CPU media", "CPU máxima", "Memoria disponible mínima", "Carga máxima", "MySQL máx.", "Conexiones MySQL máx."],
        [
            [NOMBRE[p], pct(SV[p]["cpu_media"]), pct(SV[p]["cpu_max"]),
             f"{num(SV[p]['mem_min_mb'])}{NBSP}MB", num(SV[p]["load_max"], 2),
             f"{num(SV[p]['mysql_max_mb'])}{NBSP}MB", str(SV[p]["conexiones_max"])]
            for p in PRUEBAS
        ],
        [2.4, 1.9, 2.0, 2.6, 1.9, 1.9, 2.4],
        ["left"] + ["right"] * 6,
    )
    d.parrafo(
        f"La carga máxima de {num(SV['estres']['load_max'], 1)} en el estrés equivale a unas cuatro veces el "
        "número de núcleos del equipo: muchos procesos esperaban turno para ejecutarse. Esa espera se suma "
        "al tiempo de respuesta de cada petición."
    )

    # ---------------------------------------------------- 6. Escenarios
    d.h1("6. Resultados por escenario")

    def tabla_minutos(p):
        ultimo = len(SE[p]) - 1
        maximo = max(s["muestras"] for s in SE[p])
        filas = []
        for i, s in enumerate(SE[p]):
            etiqueta = str(s["minuto"])
            if i == ultimo and len(SE[p]) > 1 and s["muestras"] < 0.5 * maximo:
                etiqueta += " (final)"
            filas.append([etiqueta, num(s["muestras"]), str(s["hilos"]),
                          f"{num(s['muestras'] / 60, 1)}{NBSP}req/s",
                          ms(s["media_ms"]), ms(s["p95_ms"]), pct(s["cpu"])])
        return filas

    def tabla_transacciones(p):
        return [
            [k, num(t["muestras"]), ms(t["media_ms"]), ms(t["p95_ms"]), ms(t["max_ms"])]
            for k, t in TX[p].items()
        ]

    def tabla_peticiones(p):
        return [
            [k, num(e["muestras"]), num(e["errores"]), ms(e["media_ms"]), ms(e["p95_ms"]),
             ms(e["p99_ms"]), ms(e["max_ms"])]
            for k, e in ET[p].items()
        ]

    ANCHO_PETICIONES = [5.0, 1.9, 1.8, 1.8, 1.8, 1.8, 1.8]
    ALINEA_PETICIONES = ["left"] + ["right"] * 6

    # 6.1 Carga de lectura
    r = R["carga-lectura"]
    d.h2("6.1 Carga de lectura")
    d.parrafo(
        "Este escenario reproduce a visitantes que solo navegan. Participaron 30 usuarios durante 180 "
        "segundos, con una pausa de medio segundo entre acciones. Se enviaron "
        f"{num(r['muestras'])} peticiones sin ningún error, con un throughput de {num(r['tps'], 1)} req/s "
        f"y un p95 de {ms(r['p95_ms'])}."
    )
    d.parrafo(
        f"La mediana es de {ms(r['mediana_ms'])}, muy por debajo de la media ({ms(r['media_ms'])}). Esa "
        "diferencia indica que la mayoría de las peticiones son rápidas y que los tiempos largos proceden "
        "de un grupo concreto: las llamadas que devuelven el catálogo completo."
    )
    d.tabla(
        "Evolución por minuto. Carga de lectura",
        ["Minuto", "Peticiones", "Usuarios", "Throughput", "Media", "p95", "CPU"],
        tabla_minutos("carga-lectura"),
        [2.6, 2.2, 2, 2.4, 2.4, 2.4, 2.0],
        ["left"] + ["right"] * 6,
    )
    d.tabla(
        "Transacciones completas. Carga de lectura",
        ["Transacción", "Ejecuciones", "Media", "p95", "Máximo"],
        tabla_transacciones("carga-lectura"),
        [5.2, 2.6, 2.6, 2.6, 2.6],
        ["left"] + ["right"] * 4,
    )
    d.tabla(
        "Peticiones HTTP. Carga de lectura",
        ["Petición", "Muestras", "Errores", "Media", "p95", "p99", "Máximo"],
        tabla_peticiones("carga-lectura"),
        ANCHO_PETICIONES, ALINEA_PETICIONES,
    )
    d.parrafo(
        "Las páginas HTML, CSS y JavaScript responden en 26 a 27 ms de media. Las llamadas que devuelven el "
        "catálogo (productos-lista.php y datos.php) son las más lentas, con un p95 por encima de 550 ms. En "
        "la evolución por minuto se ve la subida inicial: el primer minuto, durante la rampa, tiene una "
        "latencia media de 152 ms, frente a 44 ms en el tercero."
    )
    d.figura("carga-lectura-p95", "Evolución del p95 por minuto. Carga de lectura")
    d.figura("carga-lectura-cpu", "Uso de CPU del servidor por minuto. Carga de lectura")
    d.figura("carga-lectura-endpoints-p95", "p95 por petición. Carga de lectura")

    # 6.2 Carga mixta
    r = R["carga-mixta"]
    d.h2("6.2 Carga mixta")
    d.parrafo(
        "Es el escenario que mejor representa un día normal. Participaron 24 visitantes anónimos, 12 clientes "
        "que inician sesión, consultan su cuenta y compran, y 2 administradores que revisan el panel. Se "
        f"enviaron {num(r['muestras'])} peticiones sin errores, con un p95 de {ms(r['p95_ms'])} y un throughput "
        f"de {num(r['tps'], 1)} req/s. Se completaron {num(TX['carga-mixta']['04 Compra']['muestras'])} compras "
        f"con una media de {ms(TX['carga-mixta']['04 Compra']['media_ms'])}."
    )
    d.parrafo(
        f"La CPU promedió {pct(SV['carga-mixta']['cpu_media'])}, lo que deja poco margen aunque la latencia "
        "sea buena. Con 38 usuarios que alternan navegación y pausas, las páginas de la tienda responden "
        "en tiempos buenos. El flujo más largo es el panel de control, con un p95 de "
        f"{ms(TX['carga-mixta']['10 Panel de control']['p95_ms'])} en sus seis peticiones. Como lo usan dos "
        "personas, no afecta a los visitantes."
    )
    d.tabla(
        "Evolución por minuto. Carga mixta",
        ["Minuto", "Peticiones", "Usuarios", "Throughput", "Media", "p95", "CPU"],
        tabla_minutos("carga-mixta"),
        [2.6, 2.2, 2, 2.4, 2.4, 2.4, 2.0],
        ["left"] + ["right"] * 6,
    )
    d.tabla(
        "Transacciones completas. Carga mixta",
        ["Transacción", "Ejecuciones", "Media", "p95", "Máximo"],
        tabla_transacciones("carga-mixta"),
        [5.2, 2.6, 2.6, 2.6, 2.6],
        ["left"] + ["right"] * 4,
    )
    d.tabla(
        "Peticiones HTTP. Carga mixta",
        ["Petición", "Muestras", "Errores", "Media", "p95", "p99", "Máximo"],
        tabla_peticiones("carga-mixta"),
        ANCHO_PETICIONES, ALINEA_PETICIONES,
    )
    d.nota(
        "Las etiquetas sin sufijo corresponden a la portada. «(catálogo)» y «(sesión)» distinguen otras "
        "llamadas al mismo endpoint, y «(refresco)» marca la comprobación de sesión del flujo de navegación."
    )
    d.figura("carga-mixta-p95", "Evolución del p95 por minuto. Carga mixta")
    d.figura("carga-mixta-cpu", "Uso de CPU del servidor por minuto. Carga mixta")
    d.figura("carga-mixta-endpoints-p95", "p95 por petición. Carga mixta")

    # 6.3 Pico
    r = R["pico"]
    d.h2("6.3 Pico")
    d.parrafo(
        "Este escenario simula la llegada brusca de 100 visitantes en un segundo, como el efecto de una "
        f"campaña o de una publicación muy compartida. Se enviaron {num(r['muestras'])} peticiones sin errores. "
        f"El p95 fue de {ms(r['p95_ms'])} y el p99 de {ms(r['p99_ms'])}. En el primer minuto la CPU "
        f"estuvo al {pct(SE['pico'][0]['cpu'], 0)} de media."
    )
    d.parrafo(
        f"La portada es la transacción más afectada: tarda de media {ms(TX['pico']['01 Portada']['media_ms'])}, "
        "porque agrupa seis peticiones en serie y cada una espera a que el procesador atienda a las demás. "
        "Las páginas estáticas, que deberían ser casi instantáneas, tardan entre 0,8 y 1,4 segundos de media. "
        "Eso confirma que el problema es de capacidad general del equipo y no de una consulta concreta. "
        "El sistema absorbe el pico sin errores, pero la experiencia se degrada de forma muy visible."
    )
    d.tabla(
        "Transacciones completas. Pico",
        ["Transacción", "Ejecuciones", "Media", "p95", "Máximo"],
        tabla_transacciones("pico"),
        [5.2, 2.6, 2.6, 2.6, 2.6],
        ["left"] + ["right"] * 4,
    )
    d.tabla(
        "Peticiones HTTP. Pico",
        ["Petición", "Muestras", "Errores", "Media", "p95", "p99", "Máximo"],
        tabla_peticiones("pico"),
        ANCHO_PETICIONES, ALINEA_PETICIONES,
    )
    d.nota(
        "La evolución por minuto del pico tiene un segundo minuto con solo 10 peticiones. Son las últimas "
        "que terminan al bajar la carga y no reflejan una mejora del servidor; por eso no se incluye la "
        "gráfica por minuto de este escenario."
    )
    d.figura("pico-endpoints-p95", "p95 por petición. Pico")

    # 6.4 Estrés
    r = R["estres"]
    d.h2("6.4 Estrés")
    d.parrafo(
        "El objetivo de este escenario es localizar el punto en el que el sistema deja de responder bien. "
        "Los clientes aumentan de forma progresiva hasta 120, permanecen dos minutos a plena carga sin "
        "pausas, y mientras tanto dos administradores recorren el panel. Se enviaron "
        f"{num(r['muestras'])} peticiones sin errores, con un p95 de {ms(r['p95_ms'])} y un p99 de "
        f"{ms(r['p99_ms'])}."
    )
    d.parrafo(
        "El tiempo de respuesta crece de forma continua con el número de usuarios. El p95 pasa de "
        f"{num(SE['estres'][0]['p95_ms'] / 1000, 1)} segundos con 44 usuarios a "
        f"{num(SE['estres'][2]['p95_ms'] / 1000, 1)} con 122, y llega a "
        f"{num(SE['estres'][3]['p95_ms'] / 1000, 1)} segundos en el peor minuto. El throughput se mantiene "
        "entre 52 y 55 peticiones por segundo mientras la carga sube, pero cae a 27 en el minuto 3, y no se "
        "ha podido explicar ese descenso con certeza. Las causas más probables son la competencia por la CPU "
        "entre el servidor y JMeter, y la concentración de consultas pesadas del panel en esa ventana."
    )
    d.tabla(
        "Evolución por minuto. Estrés",
        ["Minuto", "Peticiones", "Usuarios", "Throughput", "Media", "p95", "CPU"],
        tabla_minutos("estres"),
        [2.6, 2.2, 2, 2.4, 2.4, 2.4, 2.0],
        ["left"] + ["right"] * 6,
    )
    d.nota(
        "El minuto 0 corresponde a la subida de usuarios, y el último minuto es parcial. Por eso su "
        "throughput es bajo."
    )
    d.tabla(
        "Transacciones completas. Estrés",
        ["Transacción", "Ejecuciones", "Media", "p95", "Máximo"],
        tabla_transacciones("estres"),
        [5.2, 2.6, 2.6, 2.6, 2.6],
        ["left"] + ["right"] * 4,
    )
    d.tabla(
        "Peticiones HTTP. Estrés",
        ["Petición", "Muestras", "Errores", "Media", "p95", "p99", "Máximo"],
        tabla_peticiones("estres"),
        ANCHO_PETICIONES, ALINEA_PETICIONES,
    )
    d.parrafo(
        f"El flujo más pesado es el panel de control: su transacción tarda de media "
        f"{ms(TX['estres']['10 Panel de control']['media_ms'])} y su p95 es de "
        f"{ms(TX['estres']['10 Panel de control']['p95_ms'])}. El flujo de cuenta, que agrupa la consulta "
        "de la cuenta y la carga del catálogo con sesión, tarda de media "
        f"{ms(TX['estres']['05 Mi cuenta']['media_ms'])}."
    )
    d.parrafo(
        "**No se alcanzó el punto de error.** Con 122 usuarios no hubo fallos, solo lentitud. Para encontrar "
        "el límite hace falta subir la carga por encima de ese valor, como se propone en la sección 11."
    )
    d.figura("estres-p95", "Evolución del p95 por minuto. Estrés")
    d.figura("estres-tps", "Throughput por minuto. Estrés")
    d.figura("estres-cpu", "Uso de CPU del servidor por minuto. Estrés")
    d.figura("estres-endpoints-p95", "p95 por petición. Estrés")

    # ---------------------------------------------------- 7. Hallazgos
    d.h1("7. Análisis y hallazgos")
    d.parrafo(
        "Este apartado interpreta los resultados. Las afirmaciones sobre el código se han comprobado en los "
        "archivos del proyecto. Cuando una causa no se ha medido directamente, se presenta como hipótesis."
    )

    d.h2("7.1 La CPU es el límite del sistema")
    d.parrafo(
        "En el pico y el estrés la CPU está entre el 95 % y el 99 % de media, y la carga llega a 14 y 18 "
        "en un equipo de cuatro núcleos. Cada petición espera su turno, y esa espera se suma a su tiempo de "
        "respuesta. La memoria y la base de datos tienen margen de sobra. Por eso añadir más procesos PHP no "
        "resolvería el problema en este equipo: solo repartiría la misma CPU entre más procesos. Escalar exige "
        "más núcleos o más servidores, y después medir de nuevo en un equipo dedicado a la carga."
    )

    d.h2("7.2 La portada descarga unos 396 KB de datos en cada visita")
    d.parrafo(
        "Comprobado en el código: `js/tienda-datos.js` pide `api/productos-lista.php` cuando la página necesita "
        "el catálogo, y `index.html` carga ese script. La respuesta incluye todo el catálogo, así que su peso "
        "crece con el número de productos. Los tamaños medidos son los siguientes."
    )
    d.tabla(
        "Tamaño de las respuestas de catálogo",
        ["Respuesta", "Sin comprimir", "Con gzip (nivel 6)", "Ahorro"],
        [
            ["api/productos-lista.php", "396 014 B", "54 226 B", "86 %"],
            ["api/datos.php", "397 136 B", "54 677 B", "86 %"],
        ],
        [6.0, 3.3, 4.1, 2.6],
        ["left", "right", "right", "right"],
    )
    d.parrafo(
        "El servidor de prueba no aplica compresión, pero el archivo `.htaccess` ya declara `mod_deflate` para "
        "`application/json`. En Apache, la transferencia real sería de unos 54 KB. Esto debe comprobarse en el "
        "servidor de despliegue con el siguiente comando, que debe mostrar `Content-Encoding: gzip`:"
    )
    d.codigo([
        'curl -s -o /dev/null -D - -H "Accept-Encoding: gzip" \\',
        "  http://localhost/computlalte/api/productos-lista.php | grep -i content-encoding",
    ])
    d.parrafo(
        "Aun comprimido, la portada pide el catálogo completo en cada visita. En la carga de lectura, "
        f"`productos-lista.php` tiene un p95 de {ms(ET['carga-lectura']['GET /api/productos-lista.php']['p95_ms'])} "
        "en la portada."
    )

    d.h2("7.3 La caché de respuestas anónimas dura solo dos segundos")
    d.parrafo(
        "El archivo `api/_cache.php` define `CACHE_TTL_DEFECTO = 2`, de modo que las respuestas anónimas se "
        "guardan dos segundos. Con muchos visitantes, la caché caduca constantemente y una parte importante de "
        "las peticiones vuelve a calcular el resultado. La caché ya se invalida tras cada escritura, así que "
        "alargar el plazo reduciría el recálculo, con el coste de que los cambios de precios y ofertas tarden "
        "más en verse. Conviene decidir qué retraso es aceptable antes de cambiar el valor."
    )

    d.h2("7.4 Cada petición tiene un coste fijo alto (hipótesis)")
    d.parrafo(
        "En el estrés, `csrf.php` devuelve menos de 100 bytes y aun así tiene un p95 de "
        f"{ms(ET['estres']['GET /api/csrf.php']['p95_ms'])}. `cuenta.php` devuelve 742 bytes y tiene un p95 de "
        f"{ms(ET['estres']['GET /api/cuenta.php']['p95_ms'])}. El tamaño de la respuesta no explica esos tiempos."
    )
    d.parrafo(
        "La hipótesis más probable es que el tiempo se consume en el procesamiento fijo de cada petición: "
        "arrancar la sesión, comprobar el esquema de la base de datos y abrir la conexión a MySQL, que es lo que "
        "hace `api/_bd.php` en cada llamada. Esta hipótesis se deduce del código; no se ha confirmado con un "
        "perfilador. Antes de optimizar conviene medirlo con OPcache activado, que no estaba disponible en el "
        "entorno de prueba."
    )

    d.h2("7.5 El panel de administración es el flujo más lento")
    d.parrafo(
        "El flujo «Panel de control» llama en serie a seis endpoints de administración: datos del panel, "
        "reportes, pedidos, usuarios, productos y configuración. Bajo estrés, su transacción tarda de media "
        f"{ms(TX['estres']['10 Panel de control']['media_ms'])} y su p95 es de "
        f"{ms(TX['estres']['10 Panel de control']['p95_ms'])}. Cada petición por separado tiene un p95 entre "
        "3,1 y 4,3 segundos, similar al de las peticiones de sesión de los clientes. Lo que hace lento el panel "
        "es que agrupa seis peticiones en serie. Son pocas peticiones, porque solo hay dos administradores, pero "
        "es el flujo que más se notaría para un gerente. Una caché de 30 a 60 segundos en `reportes.php` sería "
        "una mejora sencilla."
    )

    d.h2("7.6 El inicio de sesión consume CPU por diseño")
    d.parrafo(
        "Las contraseñas se guardan con `password_hash` y coste 10: los hashes empiezan por `$2y$10$`, que es "
        "el valor por defecto de PHP. Verificar una contraseña consume CPU por diseño, y bajo estrés "
        f"`login.php` tiene un p95 de {ms(ET['estres']['POST /api/login.php']['p95_ms'])}. En la carga mixta, con "
        f"{num(TX['carga-mixta']['00 Login']['muestras'])} inicios de sesión, el p95 es de "
        f"{ms(ET['carga-mixta']['POST /api/login.php']['p95_ms'])}. En el estrés todos los inicios de sesión "
        "ocurren durante la subida de usuarios, así que esa cifra mezcla el coste del login con el de la carga "
        "general. No es un fallo, pero explica parte del tiempo de la primera navegación de cada usuario."
    )

    d.h2("7.7 Las compras son estables")
    d.parrafo(
        "Se completaron 727 compras sin errores de respuesta: 116 en la carga mixta y 611 en el estrés. Su p95 "
        f"fue de {ms(ET['carga-mixta']['POST /api/procesar_venta.php']['p95_ms'])} en la carga mixta y de "
        f"{ms(ET['estres']['POST /api/procesar_venta.php']['p95_ms'])} en el estrés, en línea con el resto de "
        "peticiones bajo la misma saturación. La integridad de los pedidos se revisa en la sección 8."
    )

    # ---------------------------------------------------- 8. Verificaciones
    d.h1("8. Verificaciones de integridad")
    d.parrafo("Además de medir tiempos, se comprobó que el sistema no devolviera resultados incorrectos bajo carga.")
    d.vineta(
        "**Aislamiento de sesiones.** Tras iniciar sesión como administrador, 40 peticiones anónimas a "
        "`api/sesion.php` devolvieron usuario nulo. Con varios usuarios concurrentes, un fallo de este tipo "
        "expondría los datos de una cuenta a otra. No se ha detectado ninguno."
    )
    d.vineta(
        "**Asociación de pedidos.** La base de pruebas contiene 840 ventas: 838 pertenecen a las cuentas de "
        "prueba, 1 a la cuenta de demostración original y 1 no tiene usuario asociado. Esta última procede de "
        "la primera prueba manual de compra, realizada antes de las pruebas de carga. No se ha conseguido "
        "reproducirla: el código asigna el `usuario_id` en `api/procesar_venta.php` y ninguna de las compras "
        "de las pruebas oficiales presenta el problema. Conviene vigilarlo."
    )
    d.vineta(
        "**Errores de respuesta.** Ninguna de las cuatro pruebas finales registró errores. Las respuestas de la "
        "API, salvo las de `bootstrap.php`, se comprobaron además con el campo «ok»: true."
    )
    d.vineta(
        "**Stock.** El producto de prueba partió de 1 000 000 000 unidades y no se agotó."
    )

    # ---------------------------------------------------- 9. Incidencias
    d.h1("9. Incidencias durante la preparación")
    d.parrafo(
        "Durante la preparación aparecieron cuatro incidencias. Se registran porque afectan a cómo deben "
        "leerse los resultados."
    )
    d.tabla(
        "Incidencias y correcciones",
        ["Incidencia", "Efecto en los resultados", "Corrección"],
        [
            ["El plan pedía fichas de producto con identificadores de 1 a 170, pero el catálogo tiene huecos "
             "(no existen el 14 ni el 24, entre otros).",
             "Aparecieron 404 falsos: 40 errores en la carga de lectura (0,44 %) y 60 en la carga mixta (0,42 %).",
             "Las fichas se piden ahora entre 1 y 13, que son identificadores consecutivos. Ambas pruebas se "
             "repitieron y no tienen errores."],
            ["JMeter escribe muestras vacías con marca de tiempo 0 al cerrar una prueba.",
             "El análisis recorría un bucle de unos 30 millones de iteraciones y se bloqueaba.",
             "`scripts/analizar.py` descarta esas filas. El análisis tarda ahora unos tres segundos."],
            ["El informe HTML de JMeter no conocía los umbrales de Apdex.",
             "Fallaba la generación del panel HTML.",
             "Los umbrales (500 ms y 1 500 ms) se pasan como propiedades en el script de ejecución."],
            ["El pico y el estrés se ejecutaron antes de corregir el primer punto.",
             "Ningún efecto: sus planes no piden fichas aleatorias.",
             "Sus resultados de la primera tanda se conservan."],
        ],
        [5.2, 5.2, 5.6],
    )

    # ---------------------------------------------------- 10. Limitaciones
    d.h1("10. Limitaciones")
    d.parrafo("Los resultados deben leerse teniendo en cuenta las limitaciones siguientes.")
    d.vineta(
        "**Cliente y servidor comparten el equipo.** JMeter, PHP, MariaDB y el monitor consumen los mismos "
        "cuatro núcleos. La CPU medida incluye a JMeter, así que las cifras de saturación son pesimistas para "
        "el servidor. Lo correcto es ejecutar JMeter desde otra máquina."
    )
    d.vineta(
        "**No es el entorno de producción.** El servidor es el de desarrollo de PHP, sin Apache, sin OPcache y "
        "sin compresión. Con Apache, PHP-FPM y OPcache los resultados cambiarían, probablemente para mejor."
    )
    d.vineta(
        "**No se descargan imágenes ni fuentes.** Las páginas tienen cientos de imágenes de producto. Un "
        "navegador real las descargaría, y eso añade ancho de banda y tiempo de carga que aquí no se mide."
    )
    d.vineta(
        "**Concentración de datos.** Las fichas de producto se reparten entre solo 13 productos, y las "
        "compras siempre son del mismo producto, con stock muy alto. Un catálogo real con muchas compras "
        "simultáneas sobre productos distintos puede comportarse de otra forma."
    )
    d.vineta(
        "**Una sola ejecución por escenario.** No hay repeticiones ni intervalos de confianza, así que las "
        "diferencias pequeñas, de unas decenas de milisegundos, no son concluyentes."
    )
    d.vineta(
        "**Duraciones cortas.** Cada escenario dura entre uno y cinco minutos. No se han evaluado fugas de "
        "memoria ni degradación a lo largo de horas."
    )
    d.vineta(
        "**Punto de error no alcanzado.** Con 122 usuarios no hubo fallos. El límite real del sistema queda "
        "por determinar."
    )

    # ---------------------------------------------------- 11. Recomendaciones
    d.h1("11. Recomendaciones")
    d.parrafo(
        "Las acciones siguientes están ordenadas por impacto esperado y esfuerzo. Las dos primeras son las "
        "de mejor relación entre coste y beneficio."
    )
    d.tabla(
        "Recomendaciones priorizadas",
        ["N.º", "Acción", "Motivo", "Esfuerzo"],
        [
            ["1", "Comprobar que la compresión gzip está activa en el Apache de despliegue.",
             "Reduce unos 86 % el peso del JSON de la portada (7.2).", "Bajo"],
            ["2", "Reducir el catálogo que descarga la portada: paginación o carga bajo demanda.",
             "El peso de `productos-lista.php` crece con el número de productos (7.2).", "Medio"],
            ["3", "Perfilar una petición PHP mínima con OPcache activado.",
             "Confirmar o descartar el coste fijo por petición (7.4).", "Medio"],
            ["4", "Evaluar una caché anónima más larga que los dos segundos actuales.",
             "Menos recálculo con muchos visitantes. Requiere acordar el retraso aceptable (7.3).", "Bajo"],
            ["5", "Añadir una caché corta a `reportes.php` y revisar `panel-datos.php`.",
             "Reduce el tiempo del panel, el flujo más lento de la aplicación (7.5).", "Bajo"],
            ["6", "Repetir el pico y el estrés con JMeter en otro equipo, con Apache y PHP-FPM.",
             "Elimina la competencia por la CPU y da una medida fiable de la capacidad.", "Medio"],
            ["7", "Subir la carga (de 150 a 300 usuarios) hasta encontrar el punto de error.",
             "No se alcanzó el límite de fallos con 122 usuarios.", "Medio"],
            ["8", "Prueba de resistencia de una a dos horas.",
             "Detectar fugas de memoria y degradación lenta.", "Medio"],
        ],
        [0.9, 6.4, 6.4, 2.1],
        ["center", "left", "left", "left"],
    )

    # ---------------------------------------------------- 12. Fuera de alcance
    d.h1("12. Observaciones fuera del alcance")
    d.parrafo(
        "Durante la revisión del código apareció un asunto que no forma parte de la prueba de rendimiento, pero "
        "que conviene resolver antes de publicar la tienda. El archivo `conexion.php` define "
        "`ACCESOS_DE_PRUEBA = true`, y `login.html` muestra tres cuentas de demostración con su contraseña a la "
        "vista. El propio archivo indica que debe cambiarse a `false` en un servidor público."
    )
    d.nota(
        "**Recomendación:** poner `ACCESOS_DE_PRUEBA` en `false` y retirar los accesos rápidos de la pantalla "
        "de inicio de sesión antes de publicar la tienda."
    )

    # ---------------------------------------------------- 13. Conclusión
    d.h1("13. Conclusión")
    d.parrafo(
        "La tienda funcionó sin errores en todos los escenarios probados, desde 30 hasta 122 usuarios "
        "concurrentes. Su principal limitación es el tiempo de respuesta cuando la carga se concentra: en el "
        "equipo de prueba, por encima de unos 100 usuarios sin pausa, la experiencia se degrada de forma clara, "
        "y con 38 usuarios que navegan con pausas el servicio responde con holgura."
    )
    d.parrafo(
        "Las mejoras de mayor impacto y menor esfuerzo son comprobar la compresión en el servidor de despliegue, "
        "reducir el catálogo que descarga la portada y perfilar el coste fijo de cada petición. Antes de dar "
        "por cerrado el dimensionamiento, conviene repetir las pruebas desde otro equipo, con Apache y PHP-FPM, "
        "y buscar el punto en el que empiezan a aparecer errores."
    )

    # ---------------------------------------------------- Anexos
    d.h1("Anexo A. Archivos generados")
    d.tabla(
        "Archivos y carpetas del proyecto de pruebas",
        ["Ruta", "Contenido"],
        [
            ["documentos-de-prueba/Informe_Pruebas_Rendimiento_CompuTlalte.docx", "Este informe."],
            ["pruebas-rendimiento/resultados/", "Datos crudos de JMeter (.jtl), muestreo del servidor (-metricas.csv) y métricas calculadas (metricas.json)."],
            ["pruebas-rendimiento/graficas/", "22 gráficas SVG. Las incluidas en el informe proceden de esta carpeta."],
            ["pruebas-rendimiento/reportes/", "Paneles HTML interactivos de JMeter. Abrir index.html de cada prueba en el navegador."],
            ["pruebas-rendimiento/planes/", "Planes de prueba de JMeter (.jmx)."],
            ["pruebas-rendimiento/datos/", "Cuentas de prueba y parámetros del entorno."],
            ["pruebas-rendimiento/scripts/", "Preparación del entorno, ejecución, monitoreo, análisis y generación de este informe."],
            ["pruebas-rendimiento/README.md", "Guía de la carpeta de pruebas."],
        ],
        [5.4, 10.6],
    )
    d.nota(
        "Los archivos nuevos (la carpeta pruebas-rendimiento/ y este informe) aparecen como no rastreados en git. "
        "No se ha creado ningún commit ni se ha hecho push al repositorio."
    )

    d.h1("Anexo B. Gráficas", salto=True)
    incluidas = [
        "comparativa-p95", "comparativa-throughput",
        "carga-lectura-p95", "carga-lectura-cpu", "carga-lectura-endpoints-p95",
        "carga-mixta-p95", "carga-mixta-cpu", "carga-mixta-endpoints-p95",
        "pico-endpoints-p95",
        "estres-p95", "estres-tps", "estres-cpu", "estres-endpoints-p95",
    ]
    d.parrafo(
        f"El cuerpo del informe incluye {len(incluidas)} gráficas. Las siguientes, que completan el conjunto "
        "generado, están en pruebas-rendimiento/graficas/ por si se necesitan en otros documentos."
    )
    adicionales = sorted(n for n in d.png if n not in incluidas)
    for nombre in adicionales:
        d.vineta(f"`pruebas-rendimiento/graficas/{nombre}.svg`")

    d.h1("Anexo C. Cómo reproducir las pruebas")
    d.parrafo(
        "Las pruebas se reproducen con los scripts del proyecto. Es necesario tener Apache JMeter (Flatpak), "
        "Python 3 y LibreOffice, este último para convertir las gráficas a PNG."
    )
    d.codigo([
        "cd pruebas-rendimiento",
        "./scripts/preparar-entorno.sh     # crea cuentas y producto de prueba",
        "./scripts/ejecutar-pruebas.sh     # ejecuta los cuatro escenarios",
        "python3 scripts/analizar.py       # calcula métricas y gráficas SVG",
        "python3 scripts/generar-informe.py  # genera el informe en documentos-de-prueba/",
        "./scripts/limpiar-entorno.sh      # borra los datos de prueba",
    ])
    d.parrafo(
        "Para ejecutar un solo escenario, basta con indicar su nombre: `./scripts/ejecutar-pruebas.sh carga-mixta`. "
        "Los datos de prueba que quedan en la base computlalte_prueba (154 cuentas perf*@computlalte.test, el "
        "producto 171 y 838 ventas asociadas) se eliminan con `limpiar-entorno.sh`."
    )


def main():
    datos = cargar_datos()
    with tempfile.TemporaryDirectory() as temporal:
        png = convertir_graficas(Path(temporal))
        documento = Documento(png)
        construir(documento, datos)
        documento.guardar(SALIDA)
    print(f"Informe generado: {SALIDA} "
          f"({documento.figuras} figuras, {documento.tablas} tablas)")


if __name__ == "__main__":
    main()
