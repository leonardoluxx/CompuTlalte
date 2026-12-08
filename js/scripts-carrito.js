// El carrito se guarda con esta clave; las demás páginas usan la misma.
const CLAVE = "carrito";

// Mismo formato de moneda que la tienda.
const formatoMoneda = new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    maximumFractionDigits: 0
});

// El precio de cada línea ya viene calculado desde la tienda y su panel.

// Catálogo local: sirve para recuperar especificaciones e imágenes si una
// línea del carrito se guardó antes de este rediseño. Se consulta en el
// momento (no se guarda una copia) porque los productos ahora llegan por
// fetch en segundo plano y pueden no estar listos al cargar este archivo.
function catalogoActual() {
    return window.Tienda ? Tienda.productos({ incluirEliminados: true }) : [];
}

// Mejoras disponibles, en el mismo orden que el detalle de la tienda.
const GRUPOS_MEJORA = [
    {
        grupo: "almacenamiento",
        etiqueta: "Almacenamiento",
        opciones: [
            { valor: "1-tb", etiqueta: "1 TB", extra: 0 },
            { valor: "2-tb", etiqueta: "2 TB", extra: 2000 }
        ]
    },
    {
        grupo: "memoria",
        etiqueta: "Memoria RAM",
        opciones: [
            { valor: "16-gb", etiqueta: "16 GB", extra: 0 },
            { valor: "32-gb", etiqueta: "32 GB", extra: 3500 }
        ]
    },
    {
        grupo: "color",
        etiqueta: "Color",
        opciones: [
            { valor: "plata", etiqueta: "Plata", extra: 0 },
            { valor: "negro-espacial", etiqueta: "Negro Espacial", extra: 500 }
        ]
    }
];

const contenidoEl = document.getElementById("contenido");
const resumenEl = document.getElementById("resumen");
const disposicionEl = document.getElementById("disposicion-carrito");
const subtotalEl = document.getElementById("subtotal");
const totalEl = document.getElementById("total");
const cantidadArticulosEl = document.getElementById("cantidad-articulos");
const pagarEl = document.getElementById("pagar");
const avisoEl = document.getElementById("aviso-carrito");

// Nota de ajustes pendientes (sobre el botón de pagar) y botón para vaciar.
const notaProblemasEl = crearElemento("p", "nota-problemas-carrito");
notaProblemasEl.setAttribute("role", "status");
notaProblemasEl.hidden = true;
document.getElementById("botones").before(notaProblemasEl);

const botonVaciarEl = crearElemento("button", "boton-vaciar-carrito", "Vaciar carrito");
botonVaciarEl.type = "button";
botonVaciarEl.hidden = true;
document.querySelector(".cabecera-productos").append(botonVaciarEl);

const modalDetalle = document.getElementById("modal-detalle-carrito");
const cerrarDetalleEl = document.getElementById("cerrar-detalle-carrito");
const detalleImagenEl = document.getElementById("detalle-imagen");
const detalleMarcaEl = document.getElementById("detalle-marca");
const detalleCategoriaEl = document.getElementById("detalle-categoria");
const detalleNombreEl = document.getElementById("detalle-nombre");
const detalleDescripcionEl = document.getElementById("detalle-descripcion");
const detalleEspecificacionesEl = document.getElementById("detalle-especificaciones");
const detalleBloqueOpcionesEl = document.getElementById("detalle-bloque-opciones");
const detalleOpcionesEl = document.getElementById("detalle-opciones");
const detallePrecioEl = document.getElementById("detalle-precio");
const editarDesdeDetalleEl = document.getElementById("editar-desde-detalle");
const quitarDesdeDetalleEl = document.getElementById("quitar-desde-detalle");

const modalEditar = document.getElementById("modal-editar-carrito");
const formularioEditar = document.getElementById("form-editar-carrito");
const cerrarEditarEl = document.getElementById("cerrar-editar-carrito");
const cancelarEditarEl = document.getElementById("cancelar-editar");
const editarNombreEl = document.getElementById("editar-nombre");
const editarPrecioEl = document.getElementById("editar-precio");
const gruposEdicionEl = document.getElementById("grupos-edicion-carrito");

let indiceDetalle = null;
let indiceEdicion = null;
let temporizadorAviso = null;

function buscarEnCatalogo(id) {
    return catalogoActual().find((producto) => Number(producto.id) === Number(id)) || null;
}

function crearElemento(etiqueta, clase, texto) {
    const elemento = document.createElement(etiqueta);
    elemento.className = clase;
    if (texto !== undefined) {
        elemento.textContent = texto;
    }
    return elemento;
}

function crearIcono(trazos) {
    const icono = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    icono.setAttribute("viewBox", "0 0 24 24");
    icono.setAttribute("aria-hidden", "true");

    trazos.forEach((trazo) => {
        const camino = document.createElementNS("http://www.w3.org/2000/svg", "path");
        camino.setAttribute("d", trazo);
        icono.append(camino);
    });

    return icono;
}

function obtenerCarrito() {
    try {
        return JSON.parse(localStorage.getItem(CLAVE)) || [];
    } catch (error) {
        return [];
    }
}

function guardarCarrito() {
    try {
        localStorage.setItem(CLAVE, JSON.stringify(carrito));
    } catch (error) {
        // Si el navegador bloquea o llena el almacenamiento, evita romper la vista.
    }
}

// Devuelve las mejoras guardadas o, si la línea es antigua, las deduce del
// texto de personalización. Siempre entrega una opción por grupo.
function normalizarOpciones(item, producto) {
    const guardadas = Array.isArray(item.opcionesPersonalizacion)
        ? item.opcionesPersonalizacion
        : [];
    const etiquetas = String(item.personalizacion || "")
        .split(",")
        .map((texto) => texto.trim());

    // Si el catálogo todavía no llegó (se pide por fetch en segundo plano), no
    // hay con qué comparar los grupos reales del producto. En ese caso se
    // respetan TAL CUAL las mejoras guardadas: antes se caía en los grupos
    // genéricos (GRUPOS_MEJORA) y la personalización elegida —junto con su
    // precio— se perdía cada vez que se abría el carrito.
    const tieneGruposReales = Array.isArray(producto?.personalizacion)
        && producto.personalizacion.length > 0;

    if (!tieneGruposReales && guardadas.length) {
        return guardadas;
    }

    const gruposProducto = tieneGruposReales ? producto.personalizacion : GRUPOS_MEJORA;

    return gruposProducto.map((grupo) => {
        const opcionesGrupo = Array.isArray(grupo.opciones) ? grupo.opciones : [];
        const guardada = guardadas.find((opcion) => opcion.grupo === grupo.grupo);
        let opcion = guardada
            ? opcionesGrupo.find((candidata) => candidata.valor === guardada.valor)
            : null;

        if (!opcion) {
            const etiqueta = etiquetas.find((texto) =>
                opcionesGrupo.some((candidata) => candidata.etiqueta === texto)
            );
            opcion = opcionesGrupo.find((candidata) => candidata.etiqueta === etiqueta);
        }

        return {
            grupo: grupo.grupo,
            grupoEtiqueta: grupo.grupoEtiqueta || grupo.etiqueta,
            ...(opcion || opcionesGrupo[0] || {})
        };
    });
}

// Rellena los datos que antes no guardaba la tienda y conserva el precio que
// ya tenía la línea para no alterar compras existentes.
function normalizarItem(item) {
    const producto = buscarEnCatalogo(item.id);
    const esAccesorio = item.tipo === "accesorio" || producto?.tipo === "accesorio";
    const opciones = esAccesorio ? [] : normalizarOpciones(item, producto);
    const extras = opciones.reduce((total, opcion) => total + Number(opcion.extra || 0), 0);
    const precioAnterior = Number(item.precio) || 0;
    const baseGuardada = Number(item.precioBase);
    const tieneBaseGuardada = item.precioBase !== undefined
        && item.precioBase !== null
        && Number.isFinite(baseGuardada)
        && baseGuardada >= 0;
    const precioBase = tieneBaseGuardada
        ? baseGuardada
        : Math.max(0, precioAnterior - extras);
    const nombreBase = item.nombreBase
        || producto?.nombre
        || String(item.nombre || "Producto").split(" — ")[0];
    const personalizacion = esAccesorio
        ? ""
        : opciones.map((opcion) => opcion.etiqueta).join(", ");
    const cantidad = Math.max(1, Math.min(99, Math.round(Number(item.cantidad) || 1)));

    return {
        ...item,
        nombreBase,
        nombre: personalizacion ? `${nombreBase} — ${personalizacion}` : nombreBase,
        precio: Math.round(precioBase + extras),
        precioBase,
        extras,
        cantidad,
        personalizacion,
        opcionesPersonalizacion: opciones,
        imagen: item.imagen || producto?.imagenPrincipal || "",
        categoria: item.categoria || producto?.categoria || "",
        tipo: esAccesorio ? "accesorio" : "computadora",
        marca: item.marca || producto?.marca || "",
        especificacionesCortas: item.especificacionesCortas || producto?.especificacionesCortas || "",
        descripcionLarga: item.descripcionLarga || producto?.descripcionLarga || ""
    };
}

function normalizarCarrito(lista) {
    return Array.isArray(lista) ? lista.filter((item) => item && item.id !== undefined).map(normalizarItem) : [];
}

let carrito = normalizarCarrito(obtenerCarrito());
guardarCarrito();

// ---- Existencias y precios vigentes -----------------------------------
// Con el catálogo ya cargado, cada línea se compara con lo que hay hoy en la
// tienda: no se puede llevar más de lo que existe y el precio mostrado es el
// que se cobrará (el servidor siempre recalcula, así que se evita la sorpresa).
const EXISTENCIAS_POCAS = 5;

function catalogoListo() {
    return Boolean(window.Tienda && typeof Tienda.productosListos === "function" && Tienda.productosListos());
}

// null = no se sabe todavía; 0 = ya no se puede comprar; n = unidades que hay.
function existenciasDeProducto(id) {
    if (!catalogoListo()) {
        return null;
    }
    const producto = buscarEnCatalogo(id);
    if (!producto || (producto.estado && producto.estado !== "activo")) {
        return 0;
    }
    const existencias = Number(producto.stock);
    return Number.isFinite(existencias) ? Math.max(0, existencias) : null;
}

function unidadesDeProducto(id) {
    return carrito
        .filter((item) => Number(item.id) === Number(id))
        .reduce((total, item) => total + item.cantidad, 0);
}

// Describe qué le pasa a una línea: "agotado", "limite" (hay menos de lo pedido) o "ok".
function estadoExistencias(item) {
    const existencias = existenciasDeProducto(item.id);
    if (existencias === null) {
        return { tipo: "ok", existencias: null, unidades: unidadesDeProducto(item.id) };
    }
    const unidades = unidadesDeProducto(item.id);
    if (existencias === 0) {
        return { tipo: "agotado", existencias, unidades };
    }
    if (unidades > existencias) {
        return { tipo: "limite", existencias, unidades };
    }
    return { tipo: "ok", existencias, unidades };
}

function lineasConProblema() {
    return carrito.filter((item) => estadoExistencias(item).tipo !== "ok");
}

// Ajusta al precio vigente las líneas que quedaron con uno viejo.
function sincronizarPrecios() {
    if (!catalogoListo()) {
        return [];
    }

    const cambios = [];
    carrito.forEach((item) => {
        const producto = buscarEnCatalogo(item.id);
        if (!producto || (producto.estado && producto.estado !== "activo")) {
            return;
        }
        const vigente = Tienda.precioVenta(producto);
        if (vigente > 0 && vigente !== Math.round(item.precioBase)) {
            cambios.push({ nombre: item.nombreBase, anterior: item.precio, nuevo: vigente + item.extras });
            item.precioBase = vigente;
            item.precio = Math.round(vigente + item.extras);
        }
    });
    return cambios;
}
function calcularTotal() {
    return carrito.reduce((total, item) => total + item.precio * item.cantidad, 0);
}

function contarArticulos() {
    return carrito.reduce((total, item) => total + item.cantidad, 0);
}

// Avisos del carrito: viajan por el sistema de notificaciones del sitio
// (toasts con vidrio y acento). Si ese guion no cargó, se conserva el
// aviso en línea de siempre para no perder el mensaje.
function mostrarAviso(mensaje, tipo) {
    if (window.Notificaciones) {
        Notificaciones.toast({
            tipo: tipo === "aviso" ? "aviso" : "exito",
            texto: mensaje
        });
        return;
    }

    avisoEl.textContent = mensaje;
    avisoEl.classList.add("visible");
    clearTimeout(temporizadorAviso);
    temporizadorAviso = setTimeout(() => {
        avisoEl.classList.remove("visible");
    }, 2800);
}

function actualizarBloqueoScroll() {
    const hayModal = modalDetalle.open || modalEditar.open;
    document.body.classList.toggle("carrito-con-modal", hayModal);
}

function crearEstadoVacio() {
    const estado = crearElemento("div", "estado-vacio-carrito");
    const icono = crearIcono([
        "M3 4h2l2.4 11.2a2 2 0 0 0 2 1.6h7.8a2 2 0 0 0 2-1.6L21 8H6",
        "M9 21a1 1 0 1 0 0-2 1 1 0 0 0 0 2Zm8 0a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z"
    ]);

    const titulo = crearElemento("h3", "", "Tu carrito está vacío");
    const texto = crearElemento(
        "p",
        "",
        "Cuando agregues un equipo o un accesorio, aparecerá aquí con sus especificaciones y mejoras. Mientras tanto, este carrito pesa tan poco que casi flota."
    );
    const enlace = crearElemento("a", "boton-explorar boton-brillante", "Explorar computadoras");
    enlace.href = "index.html";

    estado.append(icono, titulo, texto, enlace);
    return estado;
}

function crearChipsMejoras(item) {
    const contenedor = crearElemento("div", "mejoras-item-carrito");

    item.opcionesPersonalizacion.forEach((opcion) => {
        const chip = crearElemento("span", "chip-mejora");
        chip.append(crearElemento("span", "chip-grupo", opcion.grupoEtiqueta));
        chip.append(crearElemento("strong", "", opcion.etiqueta));

        if (Number(opcion.extra) > 0) {
            chip.append(crearElemento("small", "", `+${formatoMoneda.format(opcion.extra)}`));
        }

        contenedor.append(chip);
    });

    return contenedor;
}

function crearAvisoExistencias(item) {
    const estado = estadoExistencias(item);

    if (estado.tipo === "agotado") {
        return crearElemento("p", "aviso-linea-carrito aviso-linea-error", "Este producto ya no está disponible. Quítalo del carrito para continuar.");
    }
    if (estado.tipo === "limite") {
        return crearElemento(
            "p",
            "aviso-linea-carrito aviso-linea-error",
            estado.existencias === 1
                ? "Solo queda 1 unidad. Reduce la cantidad para continuar."
                : `Solo quedan ${estado.existencias} unidades. Reduce la cantidad para continuar.`
        );
    }
    if (estado.existencias !== null && estado.existencias <= EXISTENCIAS_POCAS) {
        return crearElemento(
            "p",
            "aviso-linea-carrito aviso-linea-poco",
            estado.existencias === 1 ? "Última unidad disponible." : `Quedan solo ${estado.existencias} disponibles.`
        );
    }
    return null;
}

function crearControlCantidad(item, indice) {
    const control = crearElemento("div", "control-cantidad");
    control.setAttribute("role", "group");
    control.setAttribute("aria-label", `Cantidad de ${item.nombreBase}`);

    const menos = crearElemento("button", "boton-cantidad");
    menos.type = "button";
    menos.dataset.accion = "menos";
    menos.dataset.indice = String(indice);
    menos.setAttribute("aria-label", "Quitar una unidad");
    menos.disabled = item.cantidad <= 1;
    menos.append(crearIcono(["M5 12h14"]));

    const valor = crearElemento("span", "valor-cantidad", String(item.cantidad));
    valor.setAttribute("aria-live", "polite");

    const mas = crearElemento("button", "boton-cantidad");
    mas.type = "button";
    mas.dataset.accion = "mas";
    mas.dataset.indice = String(indice);
    mas.setAttribute("aria-label", "Añadir una unidad");
    const existenciasLinea = existenciasDeProducto(item.id);
    mas.disabled = item.cantidad >= 99
        || (existenciasLinea !== null && unidadesDeProducto(item.id) >= existenciasLinea);
    mas.append(crearIcono(["M12 5v14", "M5 12h14"]));

    control.append(menos, valor, mas);
    return control;
}

function crearTarjeta(item, indice) {
    const tarjeta = crearElemento("article", "tarjeta-carrito");

    const marco = crearElemento("div", "marco-imagen-carrito");
    const imagen = document.createElement("img");
    imagen.src = item.imagen;
    imagen.alt = item.nombreBase;
    imagen.loading = "lazy";
    imagen.addEventListener("error", () => {
        imagen.hidden = true;
        marco.classList.add("sin-imagen");
    }, { once: true });
    marco.append(imagen);

    const cuerpo = crearElemento("div", "cuerpo-item-carrito");

    const filaSuperior = crearElemento("div", "fila-superior-item");
    if (item.marca) {
        filaSuperior.append(crearElemento("p", "marca-item-carrito", item.marca));
    }
    if (item.categoria) {
        filaSuperior.append(crearElemento("span", "categoria-item-carrito", item.categoria));
    }

    const titulo = crearElemento("h3", "titulo-item-carrito");
    const botonTitulo = crearElemento("button", "nombre-item-carrito", item.nombreBase);
    botonTitulo.type = "button";
    botonTitulo.dataset.accion = "detalles";
    botonTitulo.dataset.indice = String(indice);
    botonTitulo.setAttribute("aria-label", `Ver detalles de ${item.nombreBase}`);
    titulo.append(botonTitulo);

    cuerpo.append(filaSuperior, titulo);

    if (item.especificacionesCortas) {
        cuerpo.append(crearElemento("p", "especificaciones-item-carrito", item.especificacionesCortas));
    }

    if (item.opcionesPersonalizacion.length) {
        cuerpo.append(crearChipsMejoras(item));
    }

    const avisoExistencias = crearAvisoExistencias(item);
    if (avisoExistencias) {
        cuerpo.append(avisoExistencias);
        if (avisoExistencias.classList.contains("aviso-linea-error")) {
            tarjeta.classList.add("con-problema");
        }
    }

    const pie = crearElemento("div", "pie-item-carrito");
    const precios = crearElemento("div", "precios-item-carrito");

    if (item.cantidad > 1) {
        precios.append(
            crearElemento("span", "precio-unidad-carrito", `${formatoMoneda.format(item.precio)} c/u`)
        );
    }

    precios.append(
        crearElemento("strong", "precio-linea-carrito", formatoMoneda.format(item.precio * item.cantidad))
    );

    const acciones = crearElemento("div", "acciones-item-carrito");
    acciones.append(crearControlCantidad(item, indice));

    const verDetalles = crearElemento("button", "accion-item-carrito", "Ver detalles");
    verDetalles.type = "button";
    verDetalles.dataset.accion = "detalles";
    verDetalles.dataset.indice = String(indice);

    const quitar = crearElemento("button", "accion-item-carrito accion-quitar", "Quitar");
    quitar.type = "button";
    quitar.dataset.accion = "quitar";
    quitar.dataset.indice = String(indice);
    quitar.setAttribute("aria-label", `Quitar ${item.nombreBase} del carrito`);

    acciones.append(verDetalles, quitar);
    pie.append(precios, acciones);
    cuerpo.append(pie);
    tarjeta.append(marco, cuerpo);

    return tarjeta;
}

function actualizarResumen() {
    const articulos = contarArticulos();
    const total = calcularTotal();
    const estaVacio = carrito.length === 0;

    subtotalEl.textContent = formatoMoneda.format(total);
    totalEl.textContent = `Total: ${formatoMoneda.format(total)}`;
    cantidadArticulosEl.textContent = estaVacio
        ? "Sin artículos"
        : `${articulos} artículo${articulos === 1 ? "" : "s"} en ${carrito.length} producto${carrito.length === 1 ? "" : "s"}`;

    resumenEl.hidden = estaVacio;
    disposicionEl.classList.toggle("carrito-vacio", estaVacio);

    const problemas = lineasConProblema().length;
    notaProblemasEl.hidden = problemas === 0;
    notaProblemasEl.textContent = problemas === 1
        ? "Un producto de tu carrito necesita ajuste antes de pagar."
        : `${problemas} productos de tu carrito necesitan ajuste antes de pagar.`;
    pagarEl.classList.toggle("con-problemas", problemas > 0);
    botonVaciarEl.hidden = estaVacio;
}

function mostrarCarrito() {
    contenidoEl.replaceChildren();

    if (carrito.length === 0) {
        contenidoEl.append(crearEstadoVacio());
    } else {
        carrito.forEach((item, indice) => {
            contenidoEl.append(crearTarjeta(item, indice));
        });
    }

    actualizarResumen();
}

function cambiarCantidad(indice, cambio) {
    const item = carrito[indice];
    if (!item) {
        return;
    }

    let nuevaCantidad = Math.max(1, Math.min(99, item.cantidad + cambio));

    if (cambio > 0) {
        const existencias = existenciasDeProducto(item.id);
        if (existencias !== null && unidadesDeProducto(item.id) + cambio > existencias) {
            mostrarAviso(
                existencias === 1 ? "Solo hay 1 unidad disponible." : `Solo hay ${existencias} unidades disponibles.`,
                "aviso"
            );
            nuevaCantidad = item.cantidad;
        }
    }

    if (nuevaCantidad === item.cantidad) {
        return;
    }
    item.cantidad = nuevaCantidad;
    guardarCarrito();
    mostrarCarrito();
}

function eliminarProducto(indice) {
    const item = carrito[indice];
    if (!item) {
        return;
    }

    carrito.splice(indice, 1);
    guardarCarrito();
    mostrarCarrito();

    // Quitar sin querer no cuesta nada: el aviso ofrece devolver la línea a su lugar.
    if (window.Notificaciones) {
        Notificaciones.toast({
            tipo: "exito",
            texto: `${item.nombreBase} se quitó del carrito.`,
            duracion: 6000,
            accion: {
                texto: "Deshacer",
                alHacerClic: () => {
                    carrito.splice(Math.min(indice, carrito.length), 0, item);
                    guardarCarrito();
                    mostrarCarrito();
                }
            }
        });
    } else {
        mostrarAviso(`${item.nombreBase} se quitó del carrito.`);
    }
}

function crearChipDetalle(opcion) {
    const chip = crearElemento("span", "chip-mejora");
    chip.append(crearElemento("span", "chip-grupo", opcion.grupoEtiqueta));
    chip.append(crearElemento("strong", "", opcion.etiqueta));

    if (Number(opcion.extra) > 0) {
        chip.append(crearElemento("small", "", `+${formatoMoneda.format(opcion.extra)}`));
    }

    return chip;
}

function abrirDetalle(indice) {
    const item = carrito[indice];
    if (!item) {
        return;
    }

    const producto = buscarEnCatalogo(item.id);
    const nombre = item.nombreBase;
    const descripcion = item.descripcionLarga || item.especificacionesCortas || "";
    const especificaciones = producto?.especificacionesTecnicas?.length
        ? producto.especificacionesTecnicas
        : String(item.especificacionesCortas || "").split(/,\s*/).filter(Boolean);

    if (modalEditar.open) {
        modalEditar.close();
    }

    indiceDetalle = indice;
    detalleImagenEl.src = item.imagen;
    detalleImagenEl.alt = nombre;
    detalleMarcaEl.textContent = item.marca || "Computlalte";
    detalleCategoriaEl.textContent = item.categoria;
    detalleCategoriaEl.hidden = !item.categoria;
    detalleNombreEl.textContent = nombre;
    detalleDescripcionEl.textContent = descripcion;
    detalleDescripcionEl.hidden = !descripcion;

    detalleEspecificacionesEl.replaceChildren(
        ...especificaciones.map((texto) => crearElemento("li", "", texto))
    );

    detalleBloqueOpcionesEl.hidden = item.opcionesPersonalizacion.length === 0;
    detalleOpcionesEl.replaceChildren(
        ...item.opcionesPersonalizacion.map(crearChipDetalle)
    );

    detallePrecioEl.textContent = item.cantidad > 1
        ? `Precio unitario: ${formatoMoneda.format(item.precio)} · Total de la línea: ${formatoMoneda.format(item.precio * item.cantidad)}`
        : `Precio unitario: ${formatoMoneda.format(item.precio)}`;

    editarDesdeDetalleEl.hidden = item.tipo === "accesorio";

    if (!modalDetalle.open) {
        modalDetalle.showModal();
    }
    actualizarBloqueoScroll();
}

function preseleccionarOpciones(opciones) {
    const porGrupo = new Map(opciones.map((opcion) => [opcion.grupo, opcion.valor]));
    const entradas = [...formularioEditar.querySelectorAll('input[type="radio"]')];
    const grupos = new Set(entradas.map((entrada) => entrada.dataset.grupo));

    grupos.forEach((grupo) => {
        const opcionesGrupo = entradas.filter((entrada) => entrada.dataset.grupo === grupo);
        const elegida = opcionesGrupo.find((entrada) => entrada.value === porGrupo.get(grupo))
            || opcionesGrupo[0];

        opcionesGrupo.forEach((entrada) => {
            entrada.checked = entrada === elegida;
        });
    });
}

function renderizarGruposEdicion(item) {
    const producto = buscarEnCatalogo(item.id);
    const grupos = Array.isArray(producto?.personalizacion) ? producto.personalizacion : GRUPOS_MEJORA;
    const contenido = document.createDocumentFragment();

    grupos.forEach((grupo) => {
        const opciones = Array.isArray(grupo.opciones) ? grupo.opciones : [];
        if (!opciones.length) {
            return;
        }

        const campo = document.createElement("fieldset");
        campo.className = "grupo-edicion";
        const titulo = document.createElement("legend");
        titulo.textContent = grupo.grupoEtiqueta || grupo.etiqueta || grupo.grupo;
        campo.append(titulo);

        const lista = document.createElement("div");
        lista.className = "opciones-edicion";
        opciones.forEach((opcion, indice) => {
            const etiqueta = document.createElement("label");
            etiqueta.className = "opcion-edicion";
            const entrada = document.createElement("input");
            entrada.type = "radio";
            entrada.name = `editar-${grupo.grupo}`;
            entrada.value = String(opcion.valor ?? indice);
            entrada.dataset.grupo = grupo.grupo;
            entrada.dataset.etiqueta = String(opcion.etiqueta || opcion.valor || "Opción");
            entrada.dataset.extra = String(Math.max(0, Number(opcion.extra) || 0));

            const nombre = crearElemento("span", "", entrada.dataset.etiqueta);
            const extra = Number(opcion.extra) || 0;
            const precio = crearElemento("small", "", extra > 0
                ? `+ ${formatoMoneda.format(extra)}`
                : "Incluido");
            etiqueta.append(entrada, nombre, precio);
            lista.append(etiqueta);
        });

        campo.append(lista);
        contenido.append(campo);
    });

    gruposEdicionEl.replaceChildren(contenido);
}

function leerOpcionesEdicion() {
    return [...formularioEditar.querySelectorAll('input[type="radio"]:checked')].map((entrada) => ({
        grupo: entrada.dataset.grupo,
        grupoEtiqueta: entrada.closest(".grupo-edicion")?.querySelector("legend")?.textContent.trim() || "",
        valor: entrada.value,
        etiqueta: entrada.dataset.etiqueta,
        extra: Number(entrada.dataset.extra || 0)
    }));
}

function calcularPrecioEdicion(item) {
    const extras = [...formularioEditar.querySelectorAll('input[type="radio"]:checked')]
        .reduce((total, entrada) => total + Number(entrada.dataset.extra || 0), 0);

    return { precio: Math.round(item.precioBase + extras), extras };
}

function actualizarPrecioEdicion() {
    if (indiceEdicion === null || !carrito[indiceEdicion]) {
        return;
    }

    const { precio, extras } = calcularPrecioEdicion(carrito[indiceEdicion]);
    editarPrecioEl.textContent = extras > 0
        ? `Nuevo precio: ${formatoMoneda.format(precio)} · ${formatoMoneda.format(extras)} en mejoras`
        : `Nuevo precio: ${formatoMoneda.format(precio)}`;
}

function abrirEdicion(indice) {
    const item = carrito[indice];
    if (!item || item.tipo === "accesorio") {
        return;
    }

    if (modalDetalle.open) {
        modalDetalle.close();
    }

    indiceEdicion = indice;
    editarNombreEl.textContent = item.nombreBase;
    renderizarGruposEdicion(item);
    preseleccionarOpciones(item.opcionesPersonalizacion);
    actualizarPrecioEdicion();

    if (!modalEditar.open) {
        modalEditar.showModal();
    }
    actualizarBloqueoScroll();

    requestAnimationFrame(() => {
        formularioEditar.querySelector('input[type="radio"]:checked')?.focus({ preventScroll: true });
    });
}

function guardarEdicion(evento) {
    evento.preventDefault();

    if (indiceEdicion === null || !carrito[indiceEdicion]) {
        modalEditar.close();
        return;
    }

    const item = carrito[indiceEdicion];
    const opciones = leerOpcionesEdicion();
    const extras = opciones.reduce((total, opcion) => total + Number(opcion.extra || 0), 0);
    const precio = Math.round(item.precioBase + extras);
    const personalizacion = opciones.map((opcion) => opcion.etiqueta).join(", ");
    const actualizado = {
        ...item,
        opcionesPersonalizacion: opciones,
        extras,
        precio,
        personalizacion,
        nombre: personalizacion ? `${item.nombreBase} — ${personalizacion}` : item.nombreBase
    };

    // Si las nuevas mejoras coinciden con otra línea del mismo equipo, se une
    // la cantidad en lugar de dejar dos filas idénticas.
    const indiceDuplicado = carrito.findIndex((otro, indice) =>
        indice !== indiceEdicion
        && otro.id === item.id
        && (otro.personalizacion || "") === personalizacion
    );

    let mensaje = "Mejoras actualizadas.";
    if (indiceDuplicado >= 0) {
        carrito[indiceDuplicado].cantidad = Math.min(
            99,
            carrito[indiceDuplicado].cantidad + item.cantidad
        );
        carrito.splice(indiceEdicion, 1);
        mensaje = "Ese equipo ya tenía las mismas mejoras: unimos las cantidades.";
    } else {
        carrito[indiceEdicion] = actualizado;
    }

    indiceEdicion = null;
    guardarCarrito();
    mostrarCarrito();
    modalEditar.close();
    mostrarAviso(mensaje);
}

// Un solo listener atiende las tarjetas, incluso después de volver a pintarlas.
contenidoEl.addEventListener("click", (evento) => {
    const boton = evento.target.closest("button[data-accion]");
    if (!boton) {
        return;
    }

    const indice = Number(boton.dataset.indice);
    if (!Number.isInteger(indice) || !carrito[indice]) {
        return;
    }

    if (boton.dataset.accion === "mas") {
        cambiarCantidad(indice, 1);
    } else if (boton.dataset.accion === "menos") {
        cambiarCantidad(indice, -1);
    } else if (boton.dataset.accion === "quitar") {
        eliminarProducto(indice);
    } else if (boton.dataset.accion === "detalles") {
        abrirDetalle(indice);
    }
});

cerrarDetalleEl.addEventListener("click", () => modalDetalle.close());
editarDesdeDetalleEl.addEventListener("click", () => {
    if (indiceDetalle === null) {
        return;
    }
    const indice = indiceDetalle;
    modalDetalle.close();
    abrirEdicion(indice);
});
quitarDesdeDetalleEl.addEventListener("click", () => {
    if (indiceDetalle === null) {
        return;
    }
    const indice = indiceDetalle;
    modalDetalle.close();
    eliminarProducto(indice);
});

cerrarEditarEl.addEventListener("click", () => modalEditar.close());
cancelarEditarEl.addEventListener("click", () => modalEditar.close());
formularioEditar.addEventListener("change", (evento) => {
    if (evento.target.matches('input[type="radio"]')) {
        actualizarPrecioEdicion();
    }
});
formularioEditar.addEventListener("submit", guardarEdicion);

[modalDetalle, modalEditar].forEach((modal) => {
    modal.addEventListener("click", (evento) => {
        if (evento.target === modal) {
            modal.close();
        }
    });
    modal.addEventListener("close", () => {
        if (modal === modalDetalle) {
            indiceDetalle = null;
        } else {
            indiceEdicion = null;
        }
        actualizarBloqueoScroll();
    });
});

pagarEl.addEventListener("click", () => {
    if (carrito.length === 0) {
        mostrarAviso("Tu carrito está vacío. Añade un producto para continuar.", "aviso");
        return;
    }

    // Antes de pedir sesión o pago: si algo ya no está disponible, se muestra
    // dónde está el problema en lugar de fallar al final del proceso.
    const conProblema = lineasConProblema();
    if (conProblema.length) {
        mostrarAviso("Ajusta o quita los productos marcados en rojo para continuar.", "aviso");
        const marcada = contenidoEl.querySelector(".tarjeta-carrito.con-problema");
        if (marcada) {
            marcada.scrollIntoView({ behavior: "smooth", block: "center" });
            marcada.classList.add("destello-problema");
            window.setTimeout(() => marcada.classList.remove("destello-problema"), 1600);
        }
        return;
    }

    // Verificar sesión SOLO en el servidor (bootstrap.php la carga al inicio)
    const usuario = window.Tienda ? Tienda.sesion() : null;

    if (!usuario) {
        mostrarAviso("Inicia sesión para continuar con el pago.", "aviso");
        try {
            localStorage.setItem("redirigirTrasLogin", "carrito.html");
        } catch (error) {}
        window.location.href = "login.html";
        return;
    }

    // Feedback inmediato: el pago tarda un instante en cargar.
    if (window.OverlayCarga) {
        OverlayCarga.mostrar("Preparando el pago…");
    }

    window.location.href = "pago.html";
});

// Mantiene el carrito al día si se agrega o quita algo desde otra pestaña.
window.addEventListener("storage", (evento) => {
    if (evento.key !== CLAVE) {
        return;
    }

    carrito = normalizarCarrito(obtenerCarrito());
    mostrarCarrito();
});

// Cuando termina de llegar el catálogo asíncrono (api/productos-lista.php),
// re-normaliza opciones y especificaciones del carrito y vuelve a dibujarlo.
document.addEventListener("tienda:actualizada", () => {
    carrito = normalizarCarrito(carrito);
    const cambios = sincronizarPrecios();
    guardarCarrito();
    mostrarCarrito();
    avisarCambiosDePrecio(cambios);
});

function avisarCambiosDePrecio(cambios) {
    if (!cambios.length || !window.Notificaciones) {
        return;
    }
    Notificaciones.aviso(
        cambios.length === 1
            ? `El precio de ${cambios[0].nombre} cambió: ahora es ${formatoMoneda.format(cambios[0].nuevo)}.`
            : `Actualizamos el precio de ${cambios.length} productos a su valor vigente.`,
        "Precios actualizados"
    );
}

// Vaciar todo el carrito, con confirmación para no perderlo por un clic.
botonVaciarEl.addEventListener("click", async () => {
    if (!carrito.length) {
        return;
    }

    let confirmado = true;
    if (window.Notificaciones && typeof Notificaciones.confirmar === "function") {
        confirmado = await Notificaciones.confirmar({
            tipo: "aviso",
            titulo: "¿Vaciar el carrito?",
            texto: "Se quitarán todos los productos. Podrás volver a añadirlos desde la tienda.",
            textoAceptar: "Sí, vaciar",
            textoCancelar: "No, conservarlos"
        });
    }
    if (!confirmado) {
        return;
    }

    carrito = [];
    guardarCarrito();
    mostrarCarrito();
    mostrarAviso("Carrito vaciado.");
});

const cambiosIniciales = sincronizarPrecios();
if (cambiosIniciales.length) {
    guardarCarrito();
}
mostrarCarrito();
avisarCambiosDePrecio(cambiosIniciales);
