// Panel de control. Un solo panel para administrador y gerente: el
// administrador aplica los cambios al instante y el gerente los deja como
// solicitudes que el administrador aprueba o rechaza.
(function () {
    "use strict";

    const Tienda = window.Tienda;
    const sesion = Tienda ? Tienda.sesion() : null;
    const esAdmin = Boolean(sesion && sesion.rol === "admin");
    const esGerente = Boolean(sesion && sesion.rol === "gerente");

    const formatearMoneda = new Intl.NumberFormat("es-MX", {
        style: "currency",
        currency: "MXN",
        maximumFractionDigits: 0
    });

    const ETIQUETAS_CAMPO = {
        nombre: "Nombre",
        marca: "Marca",
        categoria: "Categoría",
        tipo: "Tipo",
        etiqueta: "Etiqueta",
        costoBase: "Costo base",
        ajusteStock: "Existencias",
        margen: "Margen",
        disponible: "Disponibilidad",
        destacado: "Destacado",
        descripcionLarga: "Descripción larga",
        especificacionesCortas: "Descripción corta",
        caracteristicasClave: "Características",
        especificacionesTecnicas: "Especificaciones",
        imagenesGaleria: "Imágenes",
        imagenPrincipal: "Imagen principal",
        terminosBusqueda: "Términos de búsqueda",
        oferta: "Oferta",
        grupoOferta: "Sección de la oferta"
    };

    const panelAcceso = document.getElementById("panel-acceso");
    const disposicion = document.getElementById("panel-disposicion");
    const tituloAcceso = document.getElementById("panel-acceso-titulo");
    const textoAcceso = document.getElementById("panel-acceso-texto");
    const enlaceLogin = document.getElementById("panel-acceso-login");

    const botonesMenu = [...document.querySelectorAll(".panel-menu-boton")];
    const vistas = [...document.querySelectorAll("[data-vista-panel]")];

    const statProductos = document.getElementById("stat-productos");
    const statOfertas = document.getElementById("stat-ofertas");
    const statPendientes = document.getElementById("stat-pendientes");
    const statMargen = document.getElementById("stat-margen");
    const contadorOfertas = document.getElementById("contador-ofertas");
    const contadorSolicitudes = document.getElementById("contador-solicitudes");
    const resumenPendientes = document.getElementById("resumen-pendientes");
    const listaBitacora = document.getElementById("lista-bitacora");

    // Vista de reseñas: encuesta del sitio y opiniones de productos.
    const statResenasSitio = document.getElementById("stat-resenas-sitio");
    const statResenasSitioTotal = document.getElementById("stat-resenas-sitio-total");
    const statResenasProductos = document.getElementById("stat-resenas-productos");
    const listaResenasSitio = document.getElementById("lista-resenas-sitio");
    const listaResenasProductos = document.getElementById("lista-resenas-productos");

    const buscarProductoEl = document.getElementById("buscar-producto");
    const filtroCategoriaEl = document.getElementById("filtro-categoria");
    const filtroEstadoEl = document.getElementById("filtro-estado");
    const tablaProductos = document.getElementById("tabla-productos");
    const conteoProductos = document.getElementById("conteo-productos");
    const notaProductos = document.getElementById("nota-productos");
    const botonNuevoProducto = document.getElementById("nuevo-producto");
    const filtroStockEl = document.getElementById("filtro-stock");
    const ordenProductosEl = document.getElementById("orden-productos");
    const botonExportarProductos = document.getElementById("exportar-productos");
    const listaOfertas = document.getElementById("lista-ofertas");
    const buscarOfertaEl = document.getElementById("buscar-oferta");
    const filtroEstadoOfertaEl = document.getElementById("filtro-estado-oferta");
    const conteoOfertasEl = document.getElementById("conteo-ofertas");
    const listaSolicitudes = document.getElementById("lista-solicitudes");
    const notaSolicitudes = document.getElementById("nota-solicitudes");

    const formularioMargen = document.getElementById("formulario-margen");
    const margenGlobalEl = document.getElementById("margen-global");
    const ejemploMargen = document.getElementById("ejemplo-margen");
    const listaUsuarios = document.getElementById("lista-usuarios");

    // Encuestas: detalle de la encuesta de satisfacción.
    const statEncuestasPromedio = document.getElementById("stat-encuestas-promedio");
    const statEncuestasTotal = document.getElementById("stat-encuestas-total");
    const statEncuestasComentarios = document.getElementById("stat-encuestas-comentarios");
    const tablaEncuestas = document.getElementById("tabla-encuestas");
    const conteoEncuestas = document.getElementById("conteo-encuestas");

    // Seguridad: solicitudes de recuperación de contraseña.
    const contadorSeguridad = document.getElementById("contador-seguridad");
    const tablaSeguridad = document.getElementById("tabla-seguridad");
    const conteoSeguridad = document.getElementById("conteo-seguridad");
    const resultadoSeguridad = document.getElementById("resultado-seguridad");
    const claveTemporalEl = document.getElementById("clave-temporal");
    const notaClaveTemporal = document.getElementById("nota-clave-temporal");
    const botonRecargarSeguridad = document.getElementById("recargar-seguridad");
    const botonCopiarClave = document.getElementById("copiar-clave-temporal");

    let solicitudesSeguridad = [];

    const editor = document.getElementById("editor-producto");
    const formularioProducto = document.getElementById("formulario-producto");
    const editorTitulo = document.getElementById("editor-titulo");
    const mensajeEditor = document.getElementById("mensaje-editor");
    const guardarProductoEl = document.getElementById("guardar-producto");
    const listaImagenes = document.getElementById("lista-imagenes");
    const carpetaImagenEl = document.getElementById("carpeta-imagen");
    const nuevaImagenArchivo = document.getElementById("nueva-imagen-archivo");

    const avisoEl = document.getElementById("panel-aviso");

    let vistaActual = "resumen";
    let productoEnEdicion = null;
    let imagenesDraft = [];
    let esNuevo = false;
    let temporizadorAviso = null;

    // ------------------------------------------------------------ utilidades

    function crear(etiqueta, clase, texto) {
        const elemento = document.createElement(etiqueta);
        if (clase) {
            elemento.className = clase;
        }
        if (texto !== undefined) {
            elemento.textContent = texto;
        }
        return elemento;
    }

    function normalizar(texto) {
        return String(texto || "")
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .toLowerCase()
            .trim();
    }

    function fechaCorta(iso) {
        const valor = new Date(String(iso || "").replace(" ", "T"));
        if (Number.isNaN(valor.getTime())) {
            return "";
        }

        return valor.toLocaleString("es-MX", {
            day: "2-digit",
            month: "short",
            hour: "2-digit",
            minute: "2-digit"
        }) + " h";
    }

    // Confirmaciones dentro de la web: mismos materiales que el resto del
    // sitio, en lugar del window.confirm nativo del navegador.
    function confirmarAccion(opciones) {
        if (window.Notificaciones && typeof Notificaciones.confirmar === "function") {
            return Notificaciones.confirmar(opciones);
        }

        // Sin el sistema de avisos cargado no se ejecuta una acción
        // destructiva: mejor no hacer nada que arriesgar datos.
        return Promise.resolve(false);
    }

    function avisar(texto, tipo) {
        avisoEl.textContent = texto;
        avisoEl.className = "panel-aviso panel-aviso-visible" + (tipo ? " panel-aviso-" + tipo : "");
        avisoEl.hidden = false;

        clearTimeout(temporizadorAviso);
        temporizadorAviso = setTimeout(function () {
            avisoEl.hidden = true;
            avisoEl.className = "panel-aviso";
        }, 4200);
    }

    function crearVacio(texto) {
        return crear("p", "panel-vacio", texto);
    }

    // Descarga un CSV que Excel abre con acentos (BOM) y sin riesgo de que una
    // celda de texto se ejecute como fórmula. Todo se arma en el navegador.
    function descargarCsv(nombre, columnas, filas) {
        function celda(valor) {
            if (typeof valor === "number") {
                return String(valor);
            }
            let texto = String(valor === null || valor === undefined ? "" : valor);
            if (/^[=+\-@\t\r]/.test(texto)) {
                texto = "'" + texto;
            }
            return '"' + texto.replace(/"/g, '""') + '"';
        }

        const lineas = [columnas.map(celda).join(",")].concat(
            filas.map(function (fila) { return fila.map(celda).join(","); })
        );
        const blob = new Blob(["\uFEFF" + lineas.join("\r\n")], { type: "text/csv;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const enlace = document.createElement("a");
        enlace.href = url;
        enlace.download = nombre + "-" + new Date().toISOString().slice(0, 10) + ".csv";
        document.body.append(enlace);
        enlace.click();
        enlace.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
    }

    // Petición JSON con token CSRF para las acciones del panel.
    async function peticionPanel(url, cuerpo) {
        const token = await obtenerTokenCsrf();
        const respuesta = await fetch(url, {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json", "Accept": "application/json", "X-CSRF-Token": token },
            body: JSON.stringify(Object.assign({}, cuerpo, { csrf: token }))
        });
        let datos = {};
        try {
            datos = await respuesta.json();
        } catch (error) {
            datos = { ok: false, mensaje: "El servidor no respondió como se esperaba." };
        }
        if (!respuesta.ok && datos.ok !== false) {
            datos.ok = false;
        }
        return datos;
    }
    // --------------------------------------------------------------- arranque

    if (!Tienda) {
        return;
    }

    // Puerta cerrada de verdad: quien no es del equipo de la tienda no se
    // queda en el panel ni un instante. Antes solo se mostraba una tarjeta
    // explicativa, así que entrar por URL directa con una cuenta de cliente
    // "parecía" funcionar, aunque la API ya devolviera 403.
    if (!esAdmin && !esGerente) {
        if (sesion) {
            // Sesión de cliente: se le devuelve a la tienda.
            window.location.replace("index.html");
            return;
        }

        // Sin sesión: al acceso, y al entrar vuelve al panel.
        try {
            localStorage.setItem("redirigirTrasLogin", "panel.html");
        } catch (error) {
            // Si el navegador bloquea el almacenamiento, el login igual funciona.
        }
        window.location.replace("login.html");
        return;
    }

    if (sesion && sesion.debeCambiarClave) {
        window.location.replace("cuenta.html?cambiar=1");
        return;
    }

    document.body.classList.add(esAdmin ? "rol-admin" : "rol-gerente");
    panelAcceso.hidden = true;
    disposicion.hidden = false;

    document.getElementById("panel-rol").hidden = false;
    document.getElementById("panel-rol").textContent = Tienda.roles[sesion.rol].etiqueta;
    document.getElementById("panel-nombre").textContent = sesion.nombre;
    document.getElementById("panel-rol-texto").textContent = Tienda.roles[sesion.rol].etiqueta;
    document.getElementById("panel-avatar").textContent = String(sesion.nombre || "?").charAt(0).toUpperCase();
    document.getElementById("panel-fecha").textContent = new Date().toLocaleDateString("es-MX", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric"
    });

    document.getElementById("cerrar-sesion-panel").addEventListener("click", async function () {
        var aceptar;
        if (window.Notificaciones && typeof window.Notificaciones.confirmar === "function") {
            aceptar = await window.Notificaciones.confirmar({
                tipo: "aviso",
                titulo: "¿Cerrar sesión ahora?",
                texto: "Volverás a la tienda como invitado. Tus datos y el carrito se conservan.",
                textoAceptar: "Sí, cerrar sesión",
                textoCancelar: "No, seguir aquí"
            });
        } else {
            aceptar = window.confirm("¿Cerrar sesión ahora?");
        }
        if (!aceptar) {
            return;
        }
        await Tienda.cerrarSesion();
        window.location.href = "index.html";
    });

    notaProductos.textContent = esAdmin
        ? "Edita cualquier ficha, su precio y sus imágenes. Los cambios se publican al guardar."
        : "Puedes proponer cambios de precio, descripción y oferta. El administrador los aprueba antes de publicarlos.";

    notaSolicitudes.textContent = esAdmin
        ? "Revisa lo que propone el gerente y aprueba o rechaza cada cambio."
        : "Aquí ves el estado de los cambios que propusiste.";

    botonesMenu.forEach(function (boton) {
        boton.addEventListener("click", function () {
            mostrarVista(boton.dataset.vista);
        });
    });

    function mostrarVista(vista) {
        vistaActual = vista;

        botonesMenu.forEach(function (boton) {
            boton.classList.toggle("esta-activo", boton.dataset.vista === vista);
        });

        vistas.forEach(function (seccion) {
            seccion.hidden = seccion.dataset.vistaPanel !== vista;
        });

        // La sección queda en la dirección: al recargar o compartir el enlace
        // se vuelve al mismo lugar en lugar de caer siempre en el resumen.
        try {
            history.replaceState(null, "", vista === "resumen" ? location.pathname + location.search : "#" + vista);
        } catch (error) {
            // Algunos navegadores bloquean replaceState en archivos locales.
        }

        renderVistaActual();
    }

    function renderVistaActual() {
        renderContadores();

        if (vistaActual === "productos") {
            renderProductos();
        } else if (vistaActual === "ofertas") {
            renderOfertas();
        } else if (vistaActual === "pedidos") {
            renderPedidos();
        } else if (vistaActual === "cupones" && esAdmin) {
            renderCupones();
        } else if (vistaActual === "solicitudes") {
            renderSolicitudes();
        } else if (vistaActual === "resenas") {
            renderResenas();
        } else if (vistaActual === "encuestas") {
            renderEncuestas();
        } else if (vistaActual === "seguridad" && esAdmin) {
            // Se pinta lo que ya está en memoria y se vuelve a pedir la bandeja:
            // una solicitud recién creada aparecería solo tras recargar la página.
            renderSeguridad();
            cargarSolicitudesSeguridad();
        } else if (vistaActual === "ajustes" && esAdmin) {
            renderAjustes();
        } else {
            renderResumen();
        }
    }

    // -------------------------------------------------------------- resumen

    function renderContadores() {
        const productosActivos = Tienda.productos().length;
        const ofertasActivas = Tienda.ofertas().length;
        const pendientes = Tienda.solicitudesPendientes().length;

        statProductos.textContent = String(productosActivos);
        statOfertas.textContent = String(ofertasActivas);
        statPendientes.textContent = String(pendientes);
        statMargen.textContent = `${Tienda.config().margenGlobal} %`;
        contadorOfertas.textContent = String(ofertasActivas);
        contadorSolicitudes.textContent = String(pendientes);
        contadorSolicitudes.hidden = pendientes === 0;
    }

    function renderResumen() {
        renderContadores();

        const pendientes = Tienda.solicitudesPendientes();
        resumenPendientes.replaceChildren();

        if (!pendientes.length) {
            resumenPendientes.append(crearVacio("No hay solicitudes esperando revisión. El gerente debe estar tomando café."));
        } else {
            pendientes.slice(0, 5).forEach(function (solicitud) {
                const fila = crear("div", "panel-lista-item");
                const texto = crear("div", "panel-lista-texto");
                texto.append(
                    crear("strong", "", solicitud.productoNombre || "Producto"),
                    crear("small", "", `${solicitud.resumen} · ${solicitud.autor}`)
                );
                fila.append(texto);

                if (esAdmin) {
                    const acciones = crear("div", "panel-lista-acciones");
                    const aprobar = crear("button", "panel-boton panel-boton-mini", "Aprobar");
                    aprobar.type = "button";
                    aprobar.addEventListener("click", function () {
                        resolverSolicitud(solicitud.id, "aprobar");
                    });
                    acciones.append(aprobar);
                    fila.append(acciones);
                } else {
                    fila.append(crear("span", "panel-insignia panel-insignia-pendiente", "Pendiente"));
                }

                resumenPendientes.append(fila);
            });
        }

        const movimientos = Tienda.bitacora();
        listaBitacora.replaceChildren();

        if (!movimientos.length) {
            listaBitacora.append(crearVacio("Todavía no hay movimientos registrados. Silencio sospechoso, la verdad."));
        } else {
            movimientos.slice(0, 6).forEach(function (movimiento) {
                const fila = crear("div", "panel-lista-item");
                const texto = crear("div", "panel-lista-texto");
                texto.append(
                    crear("strong", "", movimiento.detalle),
                    crear("small", "", `${movimiento.autor} · ${fechaCorta(movimiento.fecha)}`)
                );
                fila.append(texto, crear("span", "panel-insignia", movimiento.accion));
                listaBitacora.append(fila);
            });
        }

        cargarPedidosParaResumen();

        // Reportes de ventas: solo el administrador los consulta.
        if (esAdmin) {
            renderReportes();
        }
    }

    // Trae los pedidos en segundo plano para avisar cuáles esperan acción.
    // Quedan en memoria: al abrir Pedidos la tabla ya está lista.
    async function cargarPedidosParaResumen() {
        try {
            if (!pedidosCacheVigente()) {
                await cargarPedidosDesdeServidor();
            }
            renderPorAtender();
        } catch (error) {
            // Sin respuesta no se muestran avisos; el resto del resumen sigue igual.
        }
    }

    // Gráfica de barras de los últimos 7 días. Son <div> con altura en
    // porcentaje: sin librerías ni recursos externos, y accesible por texto.
    const formatoCompacto = new Intl.NumberFormat("es-MX", {
        style: "currency",
        currency: "MXN",
        notation: "compact",
        maximumFractionDigits: 1
    });

    function renderGraficaVentas(dias) {
        const grafica = document.getElementById("reporte-grafica");
        const total = document.getElementById("reporte-grafica-total");
        if (!grafica || !total) {
            return;
        }

        const maximo = dias.reduce(function (mayor, dia) { return Math.max(mayor, dia.ingresos); }, 0);
        const ingresosSemana = dias.reduce(function (suma, dia) { return suma + dia.ingresos; }, 0);
        const pedidosSemana = dias.reduce(function (suma, dia) { return suma + dia.pedidos; }, 0);
        const hoy = new Date().toISOString().slice(0, 10);

        total.textContent = pedidosSemana
            ? `${pedidosSemana} pedido${pedidosSemana === 1 ? "" : "s"} · ${formatearMoneda.format(ingresosSemana)}`
            : "Sin ventas en la semana";
        grafica.setAttribute("aria-label", "Ventas de los últimos 7 días. " + total.textContent + ".");

        grafica.replaceChildren(...dias.map(function (dia, orden) {
            const fecha = new Date(dia.fecha + "T12:00:00");
            const nombreDia = fecha.toLocaleDateString("es-MX", { weekday: "short" }).replace(".", "");
            const altura = maximo > 0 ? Math.max(dia.ingresos > 0 ? 4 : 0, (dia.ingresos / maximo) * 100) : 0;

            const barra = crear("div", "panel-barra" + (dia.fecha === hoy ? " es-hoy" : ""));
            barra.title = `${fecha.toLocaleDateString("es-MX", { weekday: "long", day: "numeric", month: "long" })}: `
                + `${dia.pedidos} pedido${dia.pedidos === 1 ? "" : "s"}, ${formatearMoneda.format(dia.ingresos)}`;

            const pista = crear("div", "panel-barra-pista");
            const relleno = crear("div", "panel-barra-relleno" + (dia.ingresos > 0 ? "" : " es-vacia"));
            relleno.style.height = (dia.ingresos > 0 ? altura : 0) + "%";
            relleno.style.setProperty("--orden", String(orden));
            pista.append(relleno);

            barra.append(
                crear("span", "panel-barra-valor", dia.ingresos > 0 ? formatoCompacto.format(dia.ingresos) : ""),
                pista,
                crear("span", "panel-barra-etiqueta", dia.fecha === hoy ? "hoy" : nombreDia)
            );
            return barra;
        }));
    }

    // Atajos a los pedidos que esperan acción: cobrar o enviar. Los ven el
    // administrador y el gerente, que también consultan los pedidos.
    function renderPorAtender() {
        const contenedor = document.getElementById("resumen-atender");
        if (!contenedor) {
            return;
        }

        const pendientes = pedidosCache.filter(function (pedido) { return pedido.estado === "pendiente"; }).length;
        const porEnviar = pedidosCache.filter(function (pedido) { return pedido.estado === "pagado"; }).length;
        const avisos = [];
        if (pendientes > 0) {
            avisos.push({ estado: "pendiente", cantidad: pendientes, texto: pendientes === 1 ? "pedido pendiente de pago" : "pedidos pendientes de pago" });
        }
        if (porEnviar > 0) {
            avisos.push({ estado: "pagado", cantidad: porEnviar, texto: porEnviar === 1 ? "pedido pagado por enviar" : "pedidos pagados por enviar" });
        }
        contenedor.hidden = avisos.length === 0;
        contenedor.replaceChildren(...avisos.map(function (aviso) {
            const boton = crear("button", "panel-atender-boton");
            boton.type = "button";
            boton.append(crear("b", "", String(aviso.cantidad)), crear("span", "", aviso.texto));
            boton.addEventListener("click", function () {
                filtroEstadoPedido = aviso.estado;
                mostrarVista("pedidos");
            });
            return boton;
        }));
    }

    // Pide los reportes a la API y los dibuja en la tarjeta del resumen.
    let reportesEnVuelo = null;
    async function renderReportes() {
        const contenedorTop = document.getElementById("reporte-top");
        const contenedorStock = document.getElementById("reporte-stock");

        if (!contenedorTop || !contenedorStock) {
            return;
        }
        if (reportesEnVuelo) {
            return reportesEnVuelo;
        }

        reportesEnVuelo = (async function () {
            try {
                const respuesta = await fetch("api/reportes.php", { headers: { "Accept": "application/json" } });
                const datos = await respuesta.json();

                if (!datos.ok) {
                    contenedorTop.replaceChildren(crearVacio(datos.mensaje || "No se pudieron cargar los reportes."));
                    contenedorStock.replaceChildren(crearVacio(""));
                    return;
                }

                document.getElementById("reporte-ventas").textContent = String(datos.totales.totalVentas);
                document.getElementById("reporte-ventas-hoy").textContent = String(datos.totales.ventasHoy);
                document.getElementById("reporte-ingresos").textContent = formatearMoneda.format(datos.totales.ingresosTotales);
                document.getElementById("reporte-ticket").textContent = formatearMoneda.format(datos.totales.ticketPromedio);

                renderGraficaVentas(datos.ventasPorDia || []);
                contenedorTop.replaceChildren();
                if (!datos.topProductos.length) {
                    contenedorTop.append(crearVacio("Aún no hay ventas registradas."));
                } else {
                    datos.topProductos.forEach(function (producto) {
                        const fila = crear("div", "panel-lista-item");
                        const texto = crear("div", "panel-lista-texto");
                        texto.append(
                            crear("strong", "", producto.nombre),
                            crear("small", "", `${producto.unidades} unidad${producto.unidades === 1 ? "" : "es"} vendida${producto.unidades === 1 ? "" : "s"}`)
                        );
                        fila.append(texto, crear("span", "panel-insignia", formatearMoneda.format(producto.ingresos)));
                        contenedorTop.append(fila);
                    });
                }

                contenedorStock.replaceChildren();
                if (!datos.stockBajo.length) {
                    contenedorStock.append(crearVacio("Todo el stock está saludable."));
                } else {
                    datos.stockBajo.forEach(function (producto) {
                        // Cada renglón abre la ficha para reponer existencias sin buscarla.
                        const fila = crear("button", "panel-lista-item panel-lista-item-clic");
                        fila.type = "button";
                        fila.title = "Editar la ficha para reponer existencias";
                        const texto = crear("div", "panel-lista-texto");
                        texto.append(crear("strong", "", producto.nombre));
                        fila.append(texto, crear(
                            "span",
                            "panel-insignia " + (producto.stock <= 0 ? "panel-insignia-agotado" : "panel-insignia-pendiente"),
                            producto.stock <= 0 ? "Agotado" : `${producto.stock} en stock`
                        ));
                        fila.addEventListener("click", function () {
                            const completo = Tienda.producto(producto.id);
                            if (completo) {
                                abrirEditor(completo);
                            }
                        });
                        contenedorStock.append(fila);
                    });
                }
            } catch (error) {
                contenedorTop.replaceChildren(crearVacio("No se pudo conectar con el servidor."));
            } finally {
                reportesEnVuelo = null;
            }
        })();

        return reportesEnVuelo;
    }

    // -------------------------------------------------------------- productos

    function renderCategorias() {
        const seleccionada = filtroCategoriaEl.value;
        const categorias = [...new Set(Tienda.productos({ incluirEliminados: true })
            .map(function (producto) { return producto.categoria; })
            .filter(Boolean))].sort(function (a, b) { return a.localeCompare(b, "es"); });

        filtroCategoriaEl.replaceChildren(crear("option", "", "Todas"));
        filtroCategoriaEl.firstChild.value = "";

        categorias.forEach(function (categoria) {
            const opcion = crear("option", "", categoria);
            opcion.value = categoria;
            filtroCategoriaEl.append(opcion);
        });

        filtroCategoriaEl.value = categorias.includes(seleccionada) ? seleccionada : "";
    }

    function productosFiltrados() {
        const busqueda = normalizar(buscarProductoEl.value);
        const categoria = filtroCategoriaEl.value;
        const estado = filtroEstadoEl.value;

        const existencias = filtroStockEl ? filtroStockEl.value : "";
        const orden = ordenProductosEl ? ordenProductosEl.value : "";

        const lista = Tienda.productos({ incluirEliminados: true }).filter(function (producto) {
            if (estado === "activos" && producto.estado === "eliminado") {
                return false;
            }

            const stock = Number(producto.stock) || 0;
            if (existencias === "con" && stock <= 0) {
                return false;
            }
            if (existencias === "pocas" && (stock < 1 || stock > 5)) {
                return false;
            }
            if (existencias === "agotado" && stock > 0) {
                return false;
            }
            if (estado === "eliminados" && producto.estado !== "eliminado") {
                return false;
            }

            if (categoria && producto.categoria !== categoria) {
                return false;
            }

            if (!busqueda) {
                return true;
            }

            return normalizar([producto.nombre, producto.marca, producto.categoria].join(" ")).includes(busqueda);
        });

        // Sin orden elegido se conserva el orden original del catálogo.
        const comparadores = {
            "nombre": function (a, b) { return String(a.nombre).localeCompare(String(b.nombre), "es", { sensitivity: "base" }); },
            "precio-asc": function (a, b) { return Tienda.precioVenta(a) - Tienda.precioVenta(b); },
            "precio-desc": function (a, b) { return Tienda.precioVenta(b) - Tienda.precioVenta(a); },
            "stock-asc": function (a, b) { return (Number(a.stock) || 0) - (Number(b.stock) || 0); },
            "vendidos": function (a, b) { return (Number(b.vendidos) || 0) - (Number(a.vendidos) || 0); }
        };
        if (comparadores[orden]) {
            lista.sort(comparadores[orden]);
        }

        return lista;
    }

    function crearInsigniaStock(producto) {
        if (producto.estado === "eliminado") {
            return crear("span", "panel-insignia panel-insignia-neutra", "—");
        }
        const stock = Number(producto.stock) || 0;
        if (stock <= 0) {
            return crear("span", "panel-insignia panel-insignia-agotado", "Agotado");
        }
        if (stock <= 5) {
            return crear("span", "panel-insignia panel-insignia-pendiente", `${stock} · pocas`);
        }
        return crear("span", "panel-insignia panel-insignia-aprobada", `${stock} disp.`);
    }
    function renderProductos() {
        renderCategorias();

        const lista = productosFiltrados();
        tablaProductos.replaceChildren();

        if (!lista.length) {
            const fila = crear("tr");
            const celda = crear("td", "panel-tabla-vacia", "No hay productos con esos filtros.");
            celda.colSpan = 7;
            fila.append(celda);
            tablaProductos.append(fila);
        }

        lista.forEach(function (producto) {
            const fila = document.createElement("tr");
            fila.dataset.id = String(producto.id);

            const celdaProducto = document.createElement("td");
            const ficha = crear("div", "panel-ficha-producto");
            const marco = crear("span", "panel-miniatura");

            if (producto.imagenPrincipal) {
                const imagen = document.createElement("img");
                imagen.src = producto.imagenPrincipal;
                imagen.alt = "";
                imagen.loading = "lazy";
                marco.append(imagen);
            }

            const datos = crear("div", "panel-ficha-datos");
            datos.append(
                crear("strong", "", producto.nombre),
                crear("small", "", [producto.marca, producto.categoria].filter(Boolean).join(" · "))
            );
            ficha.append(marco, datos);
            celdaProducto.append(ficha);

            const celdaCosto = crear("td", "", formatearMoneda.format(Number(producto.costoBase) || 0));
            const margen = Tienda.margenDe(producto);
            const celdaMargen = crear(
                "td",
                "",
                producto.margen === null || producto.margen === ""
                    ? `${margen} % (global)`
                    : `${margen} %`
            );
            celdaMargen.title = "Margen sobre el costo base";

            const celdaPrecio = document.createElement("td");
            const precio = crear("div", "panel-precio-celda");
            precio.append(crear("strong", "", formatearMoneda.format(Tienda.precioVenta(producto))));
            if (Tienda.descuentoDe(producto) > 0) {
                precio.append(crear("small", "panel-precio-anterior", formatearMoneda.format(Tienda.precioLista(producto))));
            }
            celdaPrecio.append(precio);

            const descuento = Tienda.descuentoDe(producto);
            const celdaOferta = crear(
                "td",
                "",
                descuento > 0 ? `${descuento} % de descuento` : "Sin oferta"
            );
            if (descuento > 0) {
                celdaOferta.classList.add("panel-texto-oferta");
            }

            const celdaStock = document.createElement("td");
            celdaStock.append(crearInsigniaStock(producto));

            const celdaAcciones = document.createElement("td");
            const acciones = crear("div", "panel-acciones-tabla");

            const editar = crear("button", "panel-boton panel-boton-mini", "Editar");
            editar.type = "button";
            editar.dataset.accion = "editar";
            acciones.append(editar);

            if (esAdmin && producto.estado !== "eliminado") {
                const duplicar = crear("button", "panel-boton panel-boton-mini panel-boton-secundario", "Duplicar");
                duplicar.type = "button";
                duplicar.dataset.accion = "duplicar";
                duplicar.title = "Crear un producto nuevo a partir de esta ficha";
                acciones.append(duplicar);
            }

            if (esAdmin) {
                if (producto.estado === "eliminado") {
                    const restaurar = crear("button", "panel-boton panel-boton-mini panel-boton-secundario", "Restaurar");
                    restaurar.type = "button";
                    restaurar.dataset.accion = "restaurar";
                    acciones.append(restaurar);
                } else {
                    const eliminar = crear("button", "panel-boton panel-boton-mini panel-boton-peligro", "Eliminar");
                    eliminar.type = "button";
                    eliminar.dataset.accion = "eliminar";
                    acciones.append(eliminar);
                }
            }

            celdaAcciones.append(acciones);
            fila.append(celdaProducto, celdaCosto, celdaMargen, celdaPrecio, celdaOferta, celdaStock, celdaAcciones);

            if (producto.estado === "eliminado") {
                fila.classList.add("panel-fila-eliminada");
            }

            tablaProductos.append(fila);
        });

        const activos = lista.filter(function (producto) { return producto.estado !== "eliminado"; }).length;
        conteoProductos.textContent = `${activos} producto${activos === 1 ? "" : "s"} visible${activos === 1 ? "" : "s"} en la tienda`
            + (esAdmin ? " · puedes editar, crear o eliminar fichas." : " · tus cambios pasan por aprobación.");
    }

    buscarProductoEl.addEventListener("input", renderProductos);
    filtroCategoriaEl.addEventListener("change", renderProductos);
    filtroEstadoEl.addEventListener("change", renderProductos);
    filtroStockEl.addEventListener("change", renderProductos);
    ordenProductosEl.addEventListener("change", renderProductos);

    // Exporta justo lo que se ve con los filtros activos.
    botonExportarProductos.addEventListener("click", function () {
        const lista = productosFiltrados();
        if (!lista.length) {
            avisar("No hay productos para exportar con esos filtros.", "error");
            return;
        }

        descargarCsv(
            "productos-computlalte",
            ["ID", "Producto", "Marca", "Categoría", "Tipo", "Costo base", "Margen %", "Precio de lista", "Descuento %", "Precio de venta", "Existencias", "Vendidos", "Estado"],
            lista.map(function (producto) {
                return [
                    Number(producto.id),
                    producto.nombre,
                    producto.marca || "",
                    producto.categoria || "",
                    producto.tipo || "",
                    Number(producto.costoBase) || 0,
                    Number(Tienda.margenDe(producto)) || 0,
                    Number(Tienda.precioLista(producto)) || 0,
                    Number(Tienda.descuentoDe(producto)) || 0,
                    Number(Tienda.precioVenta(producto)) || 0,
                    Number(producto.stock) || 0,
                    Number(producto.vendidos) || 0,
                    producto.estado || ""
                ];
            })
        );
        avisar(`Se exportaron ${lista.length} producto${lista.length === 1 ? "" : "s"}.`, "exito");
    });
    tablaProductos.addEventListener("click", async function (evento) {
        const boton = evento.target.closest("button[data-accion]");
        if (!boton) {
            return;
        }

        const fila = boton.closest("tr");
        const producto = Tienda.producto(fila.dataset.id);

        if (!producto) {
            return;
        }

        if (boton.dataset.accion === "editar") {
            abrirEditor(producto);
        } else if (boton.dataset.accion === "duplicar") {
            abrirEditor(producto, true);
        } else if (boton.dataset.accion === "eliminar") {
            const confirmado = await confirmarAccion({
                tipo: "error",
                titulo: "¿Eliminar este producto?",
                texto: `"${producto.nombre}" saldrá de la tienda. Podrás restaurarlo desde el filtro Eliminados.`,
                textoAceptar: "Sí, eliminar",
                textoCancelar: "No, conservarlo"
            });

            if (!confirmado) {
                return;
            }

            const resultado = await Tienda.eliminarProducto(producto.id);
            avisar(resultado.ok ? "Producto eliminado de la tienda." : resultado.mensaje, resultado.ok ? "exito" : "error");
            renderProductos();
            renderContadores();
        } else if (boton.dataset.accion === "restaurar") {
            const resultado = await Tienda.restaurarProducto(producto.id);
            avisar(resultado.ok ? "Producto restaurado." : resultado.mensaje, resultado.ok ? "exito" : "error");
            renderProductos();
            renderContadores();
        }
    });

    if (botonNuevoProducto) {
        botonNuevoProducto.addEventListener("click", function () {
            abrirEditor(null);
        });
    }

    // ---------------------------------------------------------------- ofertas

    // Secciones reales creadas por el administrador (no un límite de tres).
    function seccionesDeOfertas() {
        const guardadas = Tienda.seccionesOferta();
        if (guardadas.length) {
            return guardadas.map(function (seccion) {
                return { clave: seccion.clave, nombre: [seccion.titulo, seccion.acento].filter(Boolean).join(" ") };
            });
        }
        return [
            { clave: "semana", nombre: "Ofertas de la semana" },
            { clave: "educativo", nombre: "Descuentos educativos" },
            { clave: "especial", nombre: "Promociones especiales" }
        ];
    }

    function nombreSeccionOferta(clave) {
        const encontrada = seccionesDeOfertas().find(function (seccion) {
            return seccion.clave === clave;
        });
        return encontrada ? encontrada.nombre : "Sin sección";
    }

    function renderOfertas() {
        const productos = Tienda.productos();
        listaOfertas.replaceChildren();

        if (!productos.length) {
            const fila = crear("tr");
            const celda = crear("td", "panel-tabla-vacia", "No hay productos activos.");
            celda.colSpan = 6;
            fila.append(celda);
            listaOfertas.append(fila);
            conteoOfertasEl.textContent = "";
            return;
        }

        const secciones = seccionesDeOfertas();

        productos.forEach(function (producto) {
            const fila = document.createElement("tr");
            fila.dataset.id = String(producto.id);
            fila.dataset.busqueda = normalizar([producto.nombre, producto.marca, producto.categoria].join(" "));

            const nombre = crear("td");
            nombre.append(
                crear("strong", "", producto.nombre),
                crear("small", "panel-subtexto", producto.categoria)
            );

            const precio = crear("td", "", formatearMoneda.format(Tienda.precioLista(producto)));

            const celdaActiva = document.createElement("td");
            const casilla = document.createElement("input");
            casilla.type = "checkbox";
            casilla.className = "oferta-activa";
            casilla.checked = Tienda.descuentoDe(producto) > 0;
            fila.dataset.ofertaActiva = String(casilla.checked);
            casilla.setAttribute("aria-label", `Poner ${producto.nombre} en oferta`);
            celdaActiva.append(casilla);

            const celdaGrupo = document.createElement("td");
            const selectorGrupo = document.createElement("select");
            selectorGrupo.className = "oferta-grupo";
            selectorGrupo.setAttribute("aria-label", `Sección de la oferta de ${producto.nombre}`);
            secciones.forEach(function (seccion) {
                const opcion = document.createElement("option");
                opcion.value = seccion.clave;
                opcion.textContent = seccion.nombre;
                selectorGrupo.append(opcion);
            });
            selectorGrupo.value = producto.grupoOferta || (secciones[0] || {}).clave || "semana";
            selectorGrupo.disabled = !casilla.checked;
            casilla.addEventListener("change", function () {
                selectorGrupo.disabled = !casilla.checked;
            });
            celdaGrupo.append(selectorGrupo);

            const celdaDescuento = document.createElement("td");
            const campo = document.createElement("input");
            campo.type = "number";
            campo.className = "oferta-descuento";
            campo.min = "0";
            campo.max = "95";
            campo.step = "1";
            campo.value = String(Tienda.descuentoDe(producto));
            campo.setAttribute("aria-label", `Descuento de ${producto.nombre} en porcentaje`);
            celdaDescuento.append(campo, document.createTextNode(" %"));

            const celdaBoton = document.createElement("td");
            const boton = crear("button", "panel-boton panel-boton-mini", esAdmin ? "Aplicar" : "Proponer");
            boton.type = "button";
            boton.dataset.guardarOferta = "true";
            celdaBoton.append(boton);

            fila.append(nombre, precio, celdaActiva, celdaGrupo, celdaDescuento, celdaBoton);
            listaOfertas.append(fila);
        });

        filtrarOfertas();
    }

    function filtrarOfertas() {
        const busqueda = normalizar(buscarOfertaEl.value);
        const estado = filtroEstadoOfertaEl.value;
        const filas = [...listaOfertas.querySelectorAll("tr[data-id]")];
        let visibles = 0;

        filas.forEach(function (fila) {
            const coincideTexto = fila.dataset.busqueda.includes(busqueda);
            const tieneOferta = fila.dataset.ofertaActiva === "true";
            const coincideEstado = !estado ||
                (estado === "activas" && tieneOferta) ||
                (estado === "inactivas" && !tieneOferta);
            fila.hidden = !(coincideTexto && coincideEstado);
            if (!fila.hidden) {
                visibles += 1;
            }
        });

        let filaVacia = listaOfertas.querySelector("[data-sin-coincidencias]");
        if (!visibles && filas.length) {
            if (!filaVacia) {
                filaVacia = document.createElement("tr");
                filaVacia.dataset.sinCoincidencias = "true";
                const celda = crear("td", "panel-tabla-vacia", "No hay productos que coincidan con la búsqueda o el filtro.");
                celda.colSpan = 6;
                filaVacia.append(celda);
                listaOfertas.append(filaVacia);
            }
        } else if (filaVacia) {
            filaVacia.remove();
        }

        conteoOfertasEl.textContent = `Mostrando ${visibles} de ${filas.length} productos.`;
    }

    buscarOfertaEl.addEventListener("input", filtrarOfertas);
    filtroEstadoOfertaEl.addEventListener("change", filtrarOfertas);

    listaOfertas.addEventListener("click", async function (evento) {
        const boton = evento.target.closest("button[data-guardar-oferta]");
        if (!boton) {
            return;
        }

        const fila = boton.closest("tr");
        const producto = Tienda.producto(fila.dataset.id);
        if (!producto) {
            return;
        }

        const activa = fila.querySelector(".oferta-activa").checked;
        const descuento = Number(fila.querySelector(".oferta-descuento").value) || 0;
        const grupo = fila.querySelector(".oferta-grupo").value;

        if (activa && (descuento <= 0 || descuento > 95)) {
            avisar("El descuento debe estar entre 1 % y 95 %.", "error");
            return;
        }

        const nombreSeccion = nombreSeccionOferta(grupo);

        const resultado = await Tienda.proponerCambios(
            producto.id,
            {
                oferta: { activa: activa, descuento: descuento, grupo: activa ? grupo : "" },
                grupoOferta: activa ? grupo : ""
            },
            activa ? `${descuento} % en ${nombreSeccion}` : "Oferta retirada"
        );

        if (!resultado.ok) {
            avisar(resultado.mensaje, "error");
            return;
        }

        avisar(
            resultado.aplicado ? "Oferta publicada en la tienda." : "Solicitud de oferta enviada al administrador.",
            "exito"
        );
        renderOfertas();
        renderContadores();
    });

    // -------------------------------------------------------------- solicitudes

    function formatearValor(campo, valor) {
        if (campo === "costoBase") {
            return formatearMoneda.format(Number(valor) || 0);
        }

        if (campo === "margen") {
            return valor === null || valor === "" || valor === undefined ? "Margen global" : `${valor} %`;
        }

        if (campo === "oferta") {
            const oferta = valor || {};
            return oferta.activa ? `${oferta.descuento} % de descuento` : "Sin oferta";
        }

        if (campo === "grupoOferta") {
            return nombreSeccionOferta(valor);
        }

        if (campo === "disponible") {
            return valor ? "Disponible" : "Agotado";
        }

        if (campo === "imagenPrincipal") {
            return valor ? "Definida" : "Sin imagen";
        }

        if (Array.isArray(valor)) {
            return valor.length === 1 ? "1 elemento" : `${valor.length} elementos`;
        }

        if (valor === null || valor === undefined || valor === "") {
            return "Vacío";
        }

        const texto = String(valor);
        return texto.length > 70 ? texto.slice(0, 70) + "…" : texto;
    }

    function crearDetalleSolicitud(solicitud) {
        const lista = crear("dl", "panel-diff");

        Object.keys(solicitud.despues || {}).forEach(function (campo) {
            const antes = formatearValor(campo, solicitud.antes ? solicitud.antes[campo] : null);
            const despues = formatearValor(campo, solicitud.despues[campo]);

            if (antes === despues) {
                return;
            }

            const grupo = crear("div", "panel-diff-fila");
            grupo.append(
                crear("dt", "", ETIQUETAS_CAMPO[campo] || campo),
                crear("dd", "", `${antes} → ${despues}`)
            );
            lista.append(grupo);
        });

        if (!lista.children.length) {
            lista.append(crear("p", "panel-vacio", "Sin diferencias visibles."));
        }

        return lista;
    }

    async function resolverSolicitud(id, accion) {
        const resultado = accion === "aprobar"
            ? await Tienda.aprobarSolicitud(id)
            : await Tienda.rechazarSolicitud(id);

        if (!resultado.ok) {
            avisar(resultado.mensaje, "error");
            return;
        }

        avisar(accion === "aprobar" ? "Cambio aprobado y publicado." : "Solicitud rechazada.", "exito");
        renderVistaActual();
    }

    function renderSolicitudes() {
        const solicitudes = Tienda.solicitudes();
        listaSolicitudes.replaceChildren();

        if (!solicitudes.length) {
            listaSolicitudes.append(crearVacio("Todavía no hay solicitudes. Los cambios del gerente aparecerán aquí."));
            return;
        }

        solicitudes.forEach(function (solicitud) {
            const tarjeta = crear("article", "panel-solicitud");
            const cabecera = crear("header", "panel-solicitud-cabecera");
            const titulo = crear("div");
            titulo.append(
                crear("h2", "", solicitud.productoNombre || "Producto"),
                crear("p", "panel-subtexto", `${solicitud.resumen} · ${solicitud.autor} · ${fechaCorta(solicitud.fecha)}`)
            );

            const estado = crear(
                "span",
                "panel-insignia panel-insignia-" + solicitud.estado,
                solicitud.estado === "pendiente" ? "Pendiente" : solicitud.estado === "aprobada" ? "Aprobada" : "Rechazada"
            );

            cabecera.append(titulo, estado);
            tarjeta.append(cabecera, crearDetalleSolicitud(solicitud));

            if (solicitud.estado === "pendiente" && esAdmin) {
                const acciones = crear("div", "panel-solicitud-acciones");

                const aprobar = crear("button", "panel-boton panel-boton-mini", "Aprobar cambio");
                aprobar.type = "button";
                aprobar.addEventListener("click", function () { resolverSolicitud(solicitud.id, "aprobar"); });

                const rechazar = crear("button", "panel-boton panel-boton-mini panel-boton-peligro", "Rechazar");
                rechazar.type = "button";
                rechazar.addEventListener("click", function () { resolverSolicitud(solicitud.id, "rechazar"); });

                acciones.append(aprobar, rechazar);
                tarjeta.append(acciones);
            }

            if (solicitud.estado !== "pendiente" && solicitud.resueltoPor) {
                tarjeta.append(crear(
                    "p",
                    "panel-nota",
                    `${solicitud.estado === "aprobada" ? "Aprobada" : "Rechazada"} por ${solicitud.resueltoPor} · ${fechaCorta(solicitud.fechaResolucion)}`
                ));
            }

            listaSolicitudes.append(tarjeta);
        });
    }

    // ----------------------------------------------------------------- reseñas

    // Convierte 4 en "★★★★☆" para el panel.
    function estrellasPanel(n) {
        const valor = Math.max(0, Math.min(5, Number(n) || 0));
        return "★".repeat(valor) + "☆".repeat(5 - valor);
    }

    const ETIQUETAS_FACILIDAD = {
        5: "Muy fácil",
        4: "Fácil",
        3: "Normal",
        2: "Complicado",
        1: "Muy complicado"
    };

    // Encuesta del sitio (experiencia, facilidad, qué fue lo más difícil) y
    // reseñas de productos. Datos que llegan del servidor para
    // administrador y gerente.
    function renderResenas() {
        const sitio = Tienda.resenasSitio();

        statResenasSitio.textContent = sitio.total > 0 ? `${sitio.promedio.toFixed(1)} ★` : "—";
        statResenasSitioTotal.textContent = String(sitio.total);

        listaResenasSitio.replaceChildren();
        if (!sitio.lista.length) {
            listaResenasSitio.append(crearVacio(
                "Aún no hay encuestas. Aparecen cuando un cliente califica su experiencia al terminar una compra."
            ));
        } else {
            sitio.lista.forEach(function (resena) {
                const fila = crear("div", "panel-lista-item");
                const texto = crear("div", "panel-lista-texto");
                const encabezado = crear("strong", "");
                const estrellas = crear("span", "panel-estrellas", estrellasPanel(resena.calificacion));
                estrellas.setAttribute("aria-label", `${resena.calificacion} de 5 estrellas`);

                const detalle = [fechaCorta(resena.fecha)];
                if (resena.facilidad) {
                    detalle.push(`Compra: ${ETIQUETAS_FACILIDAD[resena.facilidad] || resena.facilidad}`);
                }
                if (resena.comentario) {
                    detalle.push(`“${resena.comentario}”`);
                }

                encabezado.append(estrellas, document.createTextNode(` · ${resena.calificacion}/5`));
                texto.append(encabezado, crear("small", "", detalle.join(" — ")));
                fila.append(texto);
                listaResenasSitio.append(fila);
            });
        }

        const productos = Tienda.resenasProductos();
        statResenasProductos.textContent = String(productos.total);

        listaResenasProductos.replaceChildren();
        if (!productos.lista.length) {
            listaResenasProductos.append(crearVacio(
                "Ningún producto tiene reseñas todavía: en la tienda se ven como “Aún no tiene reseñas” hasta que un cliente opine."
            ));
            return;
        }

        const grupos = new Map();
        productos.lista.forEach(function (resena) {
            const clave = String(resena.productoId || resena.productoNombre || "sin-producto");
            if (!grupos.has(clave)) {
                grupos.set(clave, []);
            }
            grupos.get(clave).push(resena);
        });

        grupos.forEach(function (resenas) {
            const grupo = document.createElement("details");
            grupo.className = "panel-resena-grupo";

            const resumen = document.createElement("summary");
            const nombre = crear("strong", "", resenas[0].productoNombre || "Producto");
            const promedio = resenas.reduce(function (suma, resena) {
                return suma + (Number(resena.calificacion) || 0);
            }, 0) / resenas.length;
            const estrellas = crear("span", "panel-estrellas", estrellasPanel(Math.round(promedio)));
            estrellas.setAttribute("aria-label", `${promedio.toFixed(1)} de 5 estrellas`);
            resumen.append(
                nombre,
                estrellas,
                crear("span", "panel-resena-conteo", `${resenas.length} reseña${resenas.length === 1 ? "" : "s"} · ${promedio.toFixed(1)}/5`)
            );
            grupo.append(resumen);

            const detalle = crear("div", "panel-resena-detalle");
            resenas.forEach(function (resena) {
                const fila = crear("div", "panel-lista-item");
                const texto = crear("div", "panel-lista-texto");
                const encabezado = crear("strong", "");
                const estrellasResena = crear("span", "panel-estrellas", estrellasPanel(resena.calificacion));
                estrellasResena.setAttribute("aria-label", `${resena.calificacion} de 5 estrellas`);
                encabezado.append(estrellasResena, document.createTextNode(` · ${resena.calificacion}/5`));

                const meta = [fechaCorta(resena.fecha), `Autor: ${resena.nombreUsuario || "Anónimo"}`];
                texto.append(encabezado, crear("small", "", meta.join(" — ")));
                if (resena.comentario) {
                    texto.append(crear("p", "panel-resena-comentario", `“${resena.comentario}”`));
                }
                fila.append(texto);
                detalle.append(fila);
            });
            grupo.append(detalle);
            listaResenasProductos.append(grupo);
        });
    }

    // --------------------------------------------------------------- encuestas

    // Detalle de cada encuesta: estrellas, facilidad y comentario tal como
    // quedaron guardados en resenas_sitio.
    function renderEncuestas() {
        const sitio = Tienda.resenasSitio();

        statEncuestasPromedio.textContent = sitio.total > 0 ? `${sitio.promedio.toFixed(1)} ★` : "—";
        statEncuestasTotal.textContent = String(sitio.total);
        statEncuestasComentarios.textContent = String(
            sitio.lista.filter(function (resena) { return Boolean(resena.comentario); }).length
        );

        tablaEncuestas.replaceChildren();

        if (!sitio.lista.length) {
            const fila = document.createElement("tr");
            const celda = crear("td", "panel-tabla-vacia", "Aún no hay encuestas. Aparecen cuando un cliente califica su experiencia.");
            celda.colSpan = 4;
            fila.append(celda);
            tablaEncuestas.append(fila);
        } else {
            sitio.lista.forEach(function (resena) {
                const fila = document.createElement("tr");
                const facilidad = resena.facilidad
                    ? (ETIQUETAS_FACILIDAD[resena.facilidad] || `${resena.facilidad}/5`)
                    : "Sin responder";

                fila.append(
                    crear("td", "", fechaCorta(resena.fecha)),
                    crear("td", "panel-estrellas-celda", `${estrellasPanel(resena.calificacion)} ${resena.calificacion}/5`),
                    crear("td", "", facilidad),
                    crear("td", "panel-comentario-celda", resena.comentario || "—")
                );

                tablaEncuestas.append(fila);
            });
        }

        conteoEncuestas.textContent = `${sitio.total} encuestas guardadas en la base de datos.`;
    }

    // --------------------------------------------------------------- seguridad

    function tokenCsrfPanel() {
        const meta = document.querySelector('meta[name="csrf-token"]');
        return meta ? meta.content : "";
    }

    function actualizarContadorSeguridad(total) {
        if (!contadorSeguridad) {
            return;
        }

        const pendientes = Number(total) || 0;
        contadorSeguridad.textContent = String(pendientes);
        contadorSeguridad.hidden = pendientes === 0;
    }

    // Pide la bandeja al servidor. El contador rojo del menú se actualiza
    // aunque el administrador esté en otra sección.
    async function cargarSolicitudesSeguridad() {
        if (!esAdmin) {
            return;
        }

        try {
            const respuesta = await fetch("api/gestionar_password.php", {
                headers: { "Accept": "application/json" },
                cache: "no-store"
            });
            const datos = await respuesta.json();

            if (!respuesta.ok || !datos.ok) {
                avisar(datos.mensaje || "No se pudieron cargar las solicitudes de seguridad.", "error");
                return;
            }

            solicitudesSeguridad = Array.isArray(datos.solicitudes) ? datos.solicitudes : [];
            actualizarContadorSeguridad(datos.pendientes);

            if (vistaActual === "seguridad") {
                renderSeguridad();
            }
        } catch (error) {
            avisar("No se pudo conectar con el servidor para cargar Seguridad.", "error");
        }
    }

    function mostrarClaveTemporal(datos) {
        if (!resultadoSeguridad) {
            return;
        }

        claveTemporalEl.textContent = datos.claveTemporal;
        notaClaveTemporal.textContent =
            `Comparte esta contraseña con ${datos.nombre || datos.email} (${datos.email}). ` +
            "Solo se muestra una vez; al entrar se le pedirá cambiarla.";
        resultadoSeguridad.hidden = false;
        resultadoSeguridad.scrollIntoView({ block: "nearest" });
    }

    function renderSeguridad() {
        if (!tablaSeguridad) {
            return;
        }

        actualizarContadorSeguridad(
            solicitudesSeguridad.filter(function (solicitud) {
                return solicitud.estado === "pendiente";
            }).length
        );

        tablaSeguridad.replaceChildren();

        if (!solicitudesSeguridad.length) {
            const fila = document.createElement("tr");
            const celda = crear("td", "panel-tabla-vacia", "No hay solicitudes de recuperación de contraseña.");
            celda.colSpan = 5;
            fila.append(celda);
            tablaSeguridad.append(fila);
            conteoSeguridad.textContent = "";
            return;
        }

        solicitudesSeguridad.forEach(function (solicitud) {
            const fila = document.createElement("tr");
            if (!solicitud.correoRegistrado) {
                fila.className = "panel-fila-riesgo";
            }

            // Correo + advertencia si la cuenta no existe.
            const celdaCorreo = document.createElement("td");
            celdaCorreo.append(crear("strong", "", solicitud.email));
            if (!solicitud.correoRegistrado) {
                celdaCorreo.append(crear("span", "panel-alerta-riesgo", "⚠ Correo no registrado · Posible trampa"));
            }
            fila.append(celdaCorreo);

            const celdaEstado = document.createElement("td");
            celdaEstado.append(crear(
                "span",
                "panel-insignia panel-insignia-" + solicitud.estado,
                solicitud.estado === "pendiente"
                    ? "Pendiente"
                    : solicitud.estado === "aprobada" ? "Aprobada" : "Rechazada"
            ));

            fila.append(
                crear("td", "panel-razon-celda", solicitud.razon),
                crear("td", "", fechaCorta(solicitud.fecha)),
                celdaEstado
            );

            const celdaAcciones = crear("td", "panel-celda-acciones");
            if (solicitud.estado === "pendiente") {
                const aprobar = crear("button", "panel-boton panel-boton-mini", "Aprobar");
                aprobar.type = "button";
                aprobar.dataset.accionSeguridad = "aprobar";
                aprobar.dataset.id = String(solicitud.id);
                aprobar.disabled = !solicitud.correoRegistrado;
                aprobar.title = solicitud.correoRegistrado
                    ? "Generar contraseña temporal"
                    : "El correo no está registrado en la base de datos";

                const rechazar = crear("button", "panel-boton panel-boton-mini panel-boton-peligro", "Rechazar");
                rechazar.type = "button";
                rechazar.dataset.accionSeguridad = "rechazar";
                rechazar.dataset.id = String(solicitud.id);

                celdaAcciones.append(aprobar, rechazar);
            }

            const eliminar = crear("button", "panel-boton panel-boton-mini panel-boton-secundario", "Eliminar");
            eliminar.type = "button";
            eliminar.dataset.accionSeguridad = "eliminar";
            eliminar.dataset.id = String(solicitud.id);
            celdaAcciones.append(eliminar);
            fila.append(celdaAcciones);

            tablaSeguridad.append(fila);
        });

        const pendientes = solicitudesSeguridad.filter(function (solicitud) {
            return solicitud.estado === "pendiente";
        }).length;
        conteoSeguridad.textContent = `${solicitudesSeguridad.length} solicitudes · ${pendientes} pendientes de revisión.`;
    }

    async function resolverSeguridad(id, accion) {
        const titulos = {
            aprobar: "¿Aprobar la recuperación?",
            rechazar: "¿Rechazar esta solicitud?",
            eliminar: "¿Eliminar esta solicitud?"
        };
        const textos = {
            aprobar: "Se generará una contraseña temporal y la cuenta deberá cambiarla al entrar.",
            rechazar: "La persona no recibirá ninguna contraseña temporal.",
            eliminar: "La solicitud desaparecerá del registro y esta acción no se puede deshacer."
        };
        const botones = {
            aprobar: "Sí, aprobar",
            rechazar: "Sí, rechazar",
            eliminar: "Sí, eliminar"
        };

        const confirmado = await confirmarAccion({
            tipo: accion === "aprobar" ? "aviso" : "error",
            titulo: titulos[accion] || "¿Continuar?",
            texto: textos[accion] || "",
            textoAceptar: botones[accion] || "Sí, continuar",
            textoCancelar: "Cancelar"
        });

        if (!confirmado) {
            return;
        }

        let datos;
        try {
            let token = await obtenerTokenCsrf(false);
            let respuesta;
            for (let intento = 0; intento < 2; intento += 1) {
                respuesta = await fetch("api/gestionar_password.php", {
                    method: "POST",
                    credentials: "same-origin",
                    headers: {
                        "Content-Type": "application/json",
                        "X-CSRF-Token": token
                    },
                    body: JSON.stringify({ id: id, accion: accion, csrf: token })
                });
                datos = await respuesta.json();
                if (respuesta.status === 403 && intento === 0) {
                    token = await obtenerTokenCsrf(true);
                    continue;
                }
                break;
            }

            if (!respuesta.ok || !datos.ok) {
                avisar(datos.mensaje || "No se pudo completar la operación.", "error");
                return;
            }
        } catch (error) {
            avisar("No se pudo conectar con el servidor.", "error");
            return;
        }

        if (datos.claveTemporal) {
            mostrarClaveTemporal(datos);
        }

        avisar(
            accion === "aprobar"
                ? "Solicitud aprobada. Comparte la contraseña temporal."
                : accion === "rechazar" ? "Solicitud rechazada." : "Solicitud eliminada.",
            "exito"
        );

        await cargarSolicitudesSeguridad();
    }

    if (botonRecargarSeguridad) {
        botonRecargarSeguridad.addEventListener("click", function () {
            cargarSolicitudesSeguridad();
        });
    }

    if (botonCopiarClave) {
        botonCopiarClave.addEventListener("click", async function () {
            try {
                await navigator.clipboard.writeText(claveTemporalEl.textContent);
                avisar("Contraseña temporal copiada al portapapeles.", "exito");
            } catch (error) {
                avisar("Copia la contraseña manualmente.", "error");
            }
        });
    }

    if (tablaSeguridad) {
        tablaSeguridad.addEventListener("click", function (evento) {
            const boton = evento.target.closest("button[data-accion-seguridad]");
            if (!boton) {
                return;
            }
            resolverSeguridad(Number(boton.dataset.id), boton.dataset.accionSeguridad);
        });
    }

    // ------------------------------------------------------------------ pedidos

    const listaPedidosEl = document.getElementById("lista-pedidos");

    const ETIQUETAS_PEDIDO = {
        pendiente: "Pendiente de pago",
        pagado: "Pagado",
        enviado: "Enviado",
        entregado: "Entregado",
        cancelado: "Cancelado"
    };

    const formatoMonedaPedido = new Intl.NumberFormat("es-MX", {
        style: "currency",
        currency: "MXN",
        maximumFractionDigits: 2
    });

    function filaVaciaPedidos(texto) {
        const fila = document.createElement("tr");
        const celda = crear("td", "panel-tabla-vacia", texto);
        celda.colSpan = 6;
        fila.append(celda);
        return fila;
    }

    // Fecha de MySQL ("2026-11-19 20:45:15") expresada en hora local.
    function fechaPedido(valor) {
        const fecha = new Date(String(valor || "").replace(" ", "T"));
        if (Number.isNaN(fecha.getTime())) {
            return String(valor || "—");
        }
        return fecha.toLocaleString("es-MX", { dateStyle: "medium", timeStyle: "short" });
    }

    const chipsPedidosEl = document.getElementById("chips-pedidos");
    const buscarPedidoEl = document.getElementById("buscar-pedido");
    const botonExportarPedidos = document.getElementById("exportar-pedidos");
    const botonActualizarPedidos = document.getElementById("actualizar-pedidos");
    const conteoPedidosEl = document.getElementById("conteo-pedidos");

    // Los pedidos se reutilizan durante 30 segundos; la actualización manual
    // sigue disponible para consultar una compra recién recibida.
    const VIGENCIA_CACHE_PEDIDOS = 30000;
    let pedidosCache = [];
    let pedidosCargados = false;
    let pedidosActualizadosEn = 0;
    let cargaPedidosEnCurso = null;
    let filtroEstadoPedido = "";
    const pedidosAbiertos = new Set();

    const ICONO_FLECHA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';

    function pedidosCacheVigente() {
        return pedidosCargados && Date.now() - pedidosActualizadosEn < VIGENCIA_CACHE_PEDIDOS;
    }

    async function cargarPedidosDesdeServidor() {
        if (!cargaPedidosEnCurso) {
            cargaPedidosEnCurso = (async function () {
                let respuesta;
                try {
                    respuesta = await fetch("api/pedidos.php", {
                        headers: { "Accept": "application/json" },
                        cache: "no-store"
                    });
                } catch (error) {
                    throw new Error("No se pudo conectar con el servidor.");
                }

                let datos;
                try {
                    datos = await respuesta.json();
                } catch (error) {
                    throw new Error("El servidor no respondió como se esperaba.");
                }

                if (!respuesta.ok || !datos || !datos.ok || !Array.isArray(datos.pedidos)) {
                    throw new Error((datos && datos.mensaje) || "No se pudieron cargar los pedidos.");
                }

                pedidosCache = datos.pedidos;
                pedidosCargados = true;
                pedidosActualizadosEn = Date.now();
                return pedidosCache;
            })();
        }

        try {
            return await cargaPedidosEnCurso;
        } finally {
            cargaPedidosEnCurso = null;
        }
    }

    function pedidosVisibles() {
        const busqueda = normalizar(buscarPedidoEl ? buscarPedidoEl.value : "");

        return pedidosCache.filter(function (pedido) {
            if (filtroEstadoPedido && pedido.estado !== filtroEstadoPedido) {
                return false;
            }
            if (!busqueda) {
                return true;
            }
            const texto = [
                pedido.folio,
                pedido.cliente,
                pedido.clienteEmail,
                pedido.cupon,
                pedido.direccion,
                (pedido.lineas || []).map(function (linea) { return linea.nombre; }).join(" ")
            ].join(" ");
            return normalizar(texto).includes(busqueda);
        });
    }

    function pintarChipsPedidos() {
        if (!chipsPedidosEl) {
            return;
        }

        const conteo = {};
        pedidosCache.forEach(function (pedido) {
            conteo[pedido.estado] = (conteo[pedido.estado] || 0) + 1;
        });

        const opciones = [["", "Todos", pedidosCache.length]].concat(
            Object.keys(ETIQUETAS_PEDIDO).map(function (clave) {
                return [clave, ETIQUETAS_PEDIDO[clave], conteo[clave] || 0];
            })
        );

        chipsPedidosEl.replaceChildren(...opciones.map(function (opcion) {
            const chip = crear("button", "panel-chip" + (filtroEstadoPedido === opcion[0] ? " esta-activo" : ""));
            chip.type = "button";
            chip.dataset.estado = opcion[0];
            chip.setAttribute("aria-pressed", filtroEstadoPedido === opcion[0] ? "true" : "false");
            chip.append(document.createTextNode(opcion[1] + " "), crear("b", "", String(opcion[2])));
            return chip;
        }));
    }

    function crearDetallePedido(pedido) {
        const fila = document.createElement("tr");
        fila.className = "panel-fila-detalle";
        const celda = document.createElement("td");
        celda.colSpan = 6;

        const caja = crear("div", "panel-detalle-pedido");

        const productos = document.createElement("div");
        productos.append(crear("h4", "", "Productos del pedido"));
        const lista = crear("ul", "panel-detalle-lineas");
        const lineas = Array.isArray(pedido.lineas) ? pedido.lineas : [];
        if (!lineas.length) {
            lista.append(crear("li", "", "Este pedido no tiene renglones guardados."));
        }
        lineas.forEach(function (linea) {
            const renglon = document.createElement("li");
            renglon.append(
                crear("span", "", linea.nombre),
                crear("small", "", `${linea.cantidad} × ${formatoMonedaPedido.format(linea.precio)}`)
            );
            lista.append(renglon);
        });
        productos.append(lista);

        const datos = crear("dl", "panel-detalle-datos");
        function dato(titulo, valor) {
            const bloque = document.createElement("div");
            bloque.append(crear("dt", "", titulo), crear("dd", "", valor));
            datos.append(bloque);
        }
        if (pedido.clienteEmail) {
            dato("Correo del cliente", pedido.clienteEmail);
        }
        dato("Dirección de envío", pedido.direccion || "Sin dirección registrada");
        dato("Cupón", pedido.cupon || "Sin cupón");
        dato("Pago", pedido.metodo === "tarjeta" ? "Tarjeta de crédito o débito" : "Transferencia bancaria");

        caja.append(productos, datos);
        celda.append(caja);
        fila.append(celda);
        return fila;
    }

    function pintarPedidos() {
        if (!listaPedidosEl) {
            return;
        }

        pintarChipsPedidos();
        const lista = pedidosVisibles();

        if (!lista.length) {
            listaPedidosEl.replaceChildren(filaVaciaPedidos(
                pedidosCache.length ? "Ningún pedido coincide con la búsqueda o el filtro." : "Todavía no hay pedidos registrados."
            ));
            conteoPedidosEl.textContent = "";
            return;
        }

        const filas = [];
        lista.forEach(function (pedido) {
            const fila = document.createElement("tr");
            fila.dataset.folio = pedido.folio;

            const abierto = pedidosAbiertos.has(pedido.folio);
            const celdaFolio = document.createElement("td");
            const alternar = crear("button", "panel-folio");
            alternar.type = "button";
            alternar.dataset.alternarPedido = pedido.folio;
            alternar.setAttribute("aria-expanded", abierto ? "true" : "false");
            alternar.setAttribute("aria-label", "Ver el detalle del pedido " + pedido.folio);
            alternar.innerHTML = ICONO_FLECHA;
            alternar.append(document.createTextNode(pedido.folio));
            celdaFolio.append(alternar);

            const cliente = document.createElement("td");
            cliente.className = "panel-celda-cliente";
            cliente.append(crear("span", "", pedido.cliente || "Invitado"));
            if (pedido.clienteEmail) {
                cliente.append(crear("small", "panel-subtexto", pedido.clienteEmail));
            }

            const celdaTotal = document.createElement("td");
            celdaTotal.append(crear("span", "", formatoMonedaPedido.format(Number(pedido.total) || 0)));
            if (pedido.cupon) {
                celdaTotal.append(crear("small", "panel-subtexto", "Cupón " + pedido.cupon));
            }

            const celdaEstado = document.createElement("td");
            if (esAdmin) {
                const selector = document.createElement("select");
                selector.className = "panel-selector-rol";
                selector.dataset.folio = pedido.folio;
                selector.dataset.estadoAnterior = pedido.estado;
                selector.setAttribute("aria-label", "Estado del pedido " + pedido.folio);

                Object.keys(ETIQUETAS_PEDIDO).forEach(function (clave) {
                    const opcion = crear("option", "", ETIQUETAS_PEDIDO[clave]);
                    opcion.value = clave;
                    opcion.selected = clave === pedido.estado;
                    selector.append(opcion);
                });

                celdaEstado.append(selector);
            } else {
                celdaEstado.append(crear("span", "panel-subtexto", ETIQUETAS_PEDIDO[pedido.estado] || pedido.estado));
            }

            fila.append(
                celdaFolio,
                cliente,
                crear("td", "panel-celda-fija", fechaPedido(pedido.fecha)),
                crear("td", "panel-celda-fija", pedido.metodo === "tarjeta" ? "Tarjeta" : "Transferencia"),
                celdaTotal,
                celdaEstado
            );

            filas.push(fila);
            if (abierto) {
                filas.push(crearDetallePedido(pedido));
            }
        });

        listaPedidosEl.replaceChildren(...filas);

        const vendido = lista
            .filter(function (pedido) { return pedido.estado !== "cancelado"; })
            .reduce(function (suma, pedido) { return suma + (Number(pedido.total) || 0); }, 0);
        conteoPedidosEl.textContent = `Mostrando ${lista.length} de ${pedidosCache.length} pedido${pedidosCache.length === 1 ? "" : "s"}`
            + ` · ${formatoMonedaPedido.format(vendido)} sin contar cancelados`
            + (pedidosCache.length >= 200 ? " · se muestran los 200 más recientes." : ".");
    }

    async function renderPedidos(forzarActualizacion) {
        if (!listaPedidosEl) {
            return;
        }

        if (pedidosCargados) {
            pintarPedidos();
        } else {
            listaPedidosEl.replaceChildren(filaVaciaPedidos("Cargando pedidos…"));
        }

        if (!forzarActualizacion && pedidosCacheVigente()) {
            return;
        }

        if (botonActualizarPedidos) {
            botonActualizarPedidos.disabled = true;
            botonActualizarPedidos.setAttribute("aria-busy", "true");
        }

        try {
            await cargarPedidosDesdeServidor();
            renderPorAtender();
            pintarPedidos();
        } catch (error) {
            const mensaje = error instanceof Error ? error.message : "No se pudieron cargar los pedidos.";
            if (!pedidosCargados) {
                listaPedidosEl.replaceChildren(filaVaciaPedidos(mensaje));
                conteoPedidosEl.textContent = "";
            } else {
                avisar(`${mensaje} Se muestran los datos guardados; puedes intentar actualizar de nuevo.`, "error");
            }
        } finally {
            if (botonActualizarPedidos) {
                botonActualizarPedidos.disabled = false;
                botonActualizarPedidos.removeAttribute("aria-busy");
            }
        }
    }

    if (botonActualizarPedidos) {
        botonActualizarPedidos.addEventListener("click", function () {
            renderPedidos(true);
        });
    }

    if (buscarPedidoEl) {
        buscarPedidoEl.addEventListener("input", pintarPedidos);
    }

    if (chipsPedidosEl) {
        chipsPedidosEl.addEventListener("click", function (evento) {
            const chip = evento.target.closest("button[data-estado]");
            if (!chip) {
                return;
            }
            filtroEstadoPedido = chip.dataset.estado;
            pintarPedidos();
        });
    }

    if (botonExportarPedidos) {
        botonExportarPedidos.addEventListener("click", function () {
            const lista = pedidosVisibles();
            if (!lista.length) {
                avisar("No hay pedidos para exportar con ese filtro.", "error");
                return;
            }

            descargarCsv(
                "pedidos-computlalte",
                ["Folio", "Fecha", "Cliente", "Correo", "Método de pago", "Cupón", "Estado", "Total", "Artículos", "Productos", "Dirección de envío"],
                lista.map(function (pedido) {
                    const lineas = Array.isArray(pedido.lineas) ? pedido.lineas : [];
                    return [
                        pedido.folio,
                        pedido.fecha,
                        pedido.cliente || "Invitado",
                        pedido.clienteEmail || "",
                        pedido.metodo === "tarjeta" ? "Tarjeta" : "Transferencia",
                        pedido.cupon || "",
                        ETIQUETAS_PEDIDO[pedido.estado] || pedido.estado,
                        Number(pedido.total) || 0,
                        lineas.reduce(function (suma, linea) { return suma + linea.cantidad; }, 0),
                        lineas.map(function (linea) { return linea.cantidad + " x " + linea.nombre; }).join(" | "),
                        pedido.direccion || ""
                    ];
                })
            );
            avisar(`Se exportaron ${lista.length} pedido${lista.length === 1 ? "" : "s"}.`, "exito");
        });
    }

    // Un solo manejador para toda la tabla: las filas se recrean en cada
    // pintado, así que no se les puede asignar un listener individual.
    if (listaPedidosEl) {
        listaPedidosEl.addEventListener("click", function (evento) {
            const alternar = evento.target.closest("button[data-alternar-pedido]");
            if (!alternar) {
                return;
            }

            const folio = alternar.dataset.alternarPedido;
            if (pedidosAbiertos.has(folio)) {
                pedidosAbiertos.delete(folio);
            } else {
                pedidosAbiertos.add(folio);
            }
            pintarPedidos();
            const nuevo = listaPedidosEl.querySelector('button[data-alternar-pedido="' + folio.replace(/"/g, "") + '"]');
            if (nuevo) {
                nuevo.focus();
            }
        });

        listaPedidosEl.addEventListener("change", async function (evento) {
            const selector = evento.target.closest("select[data-folio]");
            if (!selector) {
                return;
            }

            const folio = selector.dataset.folio;
            const estado = selector.value;
            const anterior = selector.dataset.estadoAnterior || "";

            selector.disabled = true;
            try {
                let token = await obtenerTokenCsrf(false);
                let respuesta;
                let datos;
                for (let intento = 0; intento < 2; intento += 1) {
                    respuesta = await fetch("api/pedidos.php", {
                        method: "POST",
                        credentials: "same-origin",
                        headers: {
                            "Content-Type": "application/json",
                            "X-CSRF-Token": token
                        },
                        body: JSON.stringify({ folio: folio, estado: estado, csrf: token })
                    });
                    datos = await respuesta.json();
                    if (respuesta.status === 403 && intento === 0) {
                        token = await obtenerTokenCsrf(true);
                        continue;
                    }
                    break;
                }

                if (!datos.ok) {
                    avisar(datos.mensaje || "No se pudo cambiar el estado del pedido.", "error");
                    selector.value = anterior || selector.value;
                    return;
                }

                selector.dataset.estadoAnterior = estado;
                const guardado = pedidosCache.find(function (pedido) { return pedido.folio === folio; });
                if (guardado) {
                    guardado.estado = estado;
                    pedidosActualizadosEn = Date.now();
                    pintarChipsPedidos();
                }
                avisar("Pedido " + folio + ": " + (ETIQUETAS_PEDIDO[estado] || estado) + ".", "exito");
            } catch (error) {
                avisar("No se pudo conectar con el servidor.", "error");
                selector.value = anterior || selector.value;
            } finally {
                selector.disabled = false;
            }
        });
    }

    // ------------------------------------------------------------------ cupones

    const tablaCuponesEl = document.getElementById("tabla-cupones");
    const conteoCuponesEl = document.getElementById("conteo-cupones");
    const formularioCuponEl = document.getElementById("formulario-cupon");
    const mensajeCuponEl = document.getElementById("mensaje-cupon");
    let cuponesCache = [];

    function filaVaciaCupones(texto) {
        const fila = document.createElement("tr");
        const celda = crear("td", "panel-tabla-vacia", texto);
        celda.colSpan = 5;
        fila.append(celda);
        return fila;
    }

    function pintarCupones() {
        if (!tablaCuponesEl) {
            return;
        }

        if (!cuponesCache.length) {
            tablaCuponesEl.replaceChildren(filaVaciaCupones("Todavía no hay cupones. Crea el primero arriba."));
            conteoCuponesEl.textContent = "";
            return;
        }

        tablaCuponesEl.replaceChildren(...cuponesCache.map(function (cupon) {
            const fila = document.createElement("tr");
            fila.dataset.id = String(cupon.id);
            if (!cupon.activo) {
                fila.classList.add("panel-fila-eliminada");
            }

            const celdaCodigo = document.createElement("td");
            const codigo = crear("span", "panel-codigo", cupon.codigo);
            celdaCodigo.append(codigo);

            const celdaDescuento = document.createElement("td");
            const entrada = document.createElement("input");
            entrada.type = "number";
            entrada.min = "1";
            entrada.max = "90";
            entrada.step = "1";
            entrada.value = String(cupon.descuento);
            entrada.className = "panel-cupon-descuento";
            entrada.dataset.descuentoCupon = String(cupon.id);
            entrada.setAttribute("aria-label", "Descuento del cupón " + cupon.codigo + " en porcentaje");
            celdaDescuento.append(entrada, document.createTextNode(" %"));

            const celdaUsos = crear("td", "", cupon.usos === 1 ? "1 pedido" : `${cupon.usos} pedidos`);

            const celdaEstado = document.createElement("td");
            celdaEstado.append(crear(
                "span",
                "panel-insignia " + (cupon.activo ? "panel-insignia-aprobada" : "panel-insignia-neutra"),
                cupon.activo ? "Activo" : "Pausado"
            ));

            const celdaAcciones = document.createElement("td");
            const acciones = crear("div", "panel-acciones-tabla");
            const copiar = crear("button", "panel-boton panel-boton-mini panel-boton-secundario", "Copiar");
            copiar.type = "button";
            copiar.dataset.accionCupon = "copiar";
            copiar.setAttribute("aria-label", "Copiar el código " + cupon.codigo);
            const alternar = crear("button", "panel-boton panel-boton-mini panel-boton-secundario", cupon.activo ? "Pausar" : "Activar");
            alternar.type = "button";
            alternar.dataset.accionCupon = "alternar";
            const eliminar = crear("button", "panel-boton panel-boton-mini panel-boton-peligro", "Eliminar");
            eliminar.type = "button";
            eliminar.dataset.accionCupon = "eliminar";
            acciones.append(copiar, alternar, eliminar);
            celdaAcciones.append(acciones);

            fila.append(celdaCodigo, celdaDescuento, celdaUsos, celdaEstado, celdaAcciones);
            return fila;
        }));

        const activos = cuponesCache.filter(function (cupon) { return cupon.activo; }).length;
        conteoCuponesEl.textContent = `${activos} de ${cuponesCache.length} cupón${cuponesCache.length === 1 ? "" : "es"} activo${activos === 1 ? "" : "s"}.`;
    }

    async function renderCupones() {
        if (!tablaCuponesEl) {
            return;
        }

        if (cuponesCache.length) {
            pintarCupones();
        } else {
            tablaCuponesEl.replaceChildren(filaVaciaCupones("Cargando cupones…"));
        }

        try {
            const respuesta = await fetch("api/cupones-admin.php", {
                headers: { "Accept": "application/json" },
                cache: "no-store"
            });
            const datos = await respuesta.json();
            if (!respuesta.ok || !datos.ok) {
                tablaCuponesEl.replaceChildren(filaVaciaCupones(datos.mensaje || "No se pudieron cargar los cupones."));
                return;
            }
            cuponesCache = Array.isArray(datos.cupones) ? datos.cupones : [];
            pintarCupones();
        } catch (error) {
            tablaCuponesEl.replaceChildren(filaVaciaCupones("No se pudo conectar con el servidor."));
        }
    }

    if (formularioCuponEl) {
        formularioCuponEl.addEventListener("submit", async function (evento) {
            evento.preventDefault();
            mensajeCuponEl.textContent = "";

            const campoCodigo = document.getElementById("cupon-codigo");
            const campoDescuento = document.getElementById("cupon-descuento");
            const codigo = campoCodigo.value.trim().toUpperCase();
            const descuento = Math.round(Number(campoDescuento.value));

            if (!/^[A-Z0-9_-]{3,40}$/.test(codigo)) {
                mensajeCuponEl.textContent = "El código debe tener de 3 a 40 caracteres: letras, números, guion o guion bajo, sin espacios.";
                campoCodigo.focus();
                return;
            }
            if (!Number.isFinite(descuento) || descuento < 1 || descuento > 90) {
                mensajeCuponEl.textContent = "El descuento debe estar entre 1 % y 90 %.";
                campoDescuento.focus();
                return;
            }

            const boton = formularioCuponEl.querySelector('button[type="submit"]');
            boton.disabled = true;
            try {
                const datos = await peticionPanel("api/cupones-admin.php", { accion: "crear", codigo: codigo, descuento: descuento });
                if (!datos.ok) {
                    mensajeCuponEl.textContent = datos.mensaje || "No se pudo crear el cupón.";
                    return;
                }
                campoCodigo.value = "";
                avisar("Cupón " + codigo + " creado.", "exito");
                await renderCupones();
                const nuevaFila = tablaCuponesEl.querySelector('tr[data-id="' + datos.id + '"]');
                if (nuevaFila) {
                    nuevaFila.classList.add("panel-fila-resaltada");
                }
            } catch (error) {
                mensajeCuponEl.textContent = "No se pudo conectar con el servidor.";
            } finally {
                boton.disabled = false;
            }
        });
    }

    if (tablaCuponesEl) {
        tablaCuponesEl.addEventListener("click", async function (evento) {
            const boton = evento.target.closest("button[data-accion-cupon]");
            if (!boton) {
                return;
            }

            const fila = boton.closest("tr");
            const cupon = cuponesCache.find(function (candidato) { return String(candidato.id) === fila.dataset.id; });
            if (!cupon) {
                return;
            }

            const accion = boton.dataset.accionCupon;

            if (accion === "copiar") {
                try {
                    await navigator.clipboard.writeText(cupon.codigo);
                    avisar("Código " + cupon.codigo + " copiado.", "exito");
                } catch (error) {
                    avisar("Tu navegador no permitió copiar. El código es " + cupon.codigo + ".", "error");
                }
                return;
            }

            if (accion === "eliminar") {
                const confirmado = await confirmarAccion({
                    tipo: "error",
                    titulo: "¿Eliminar este cupón?",
                    texto: `El código ${cupon.codigo} dejará de funcionar. Los pedidos que ya lo usaron conservan su descuento. Si solo quieres pausarlo, usa Pausar.`,
                    textoAceptar: "Sí, eliminar",
                    textoCancelar: "Cancelar"
                });
                if (!confirmado) {
                    return;
                }
            }

            boton.disabled = true;
            const datos = await peticionPanel("api/cupones-admin.php", { accion: accion, id: cupon.id }).catch(function () {
                return { ok: false, mensaje: "No se pudo conectar con el servidor." };
            });
            boton.disabled = false;

            if (!datos.ok) {
                avisar(datos.mensaje || "No se pudo completar la acción.", "error");
                return;
            }

            avisar(accion === "eliminar" ? "Cupón eliminado." : (datos.activo ? "Cupón activado." : "Cupón pausado."), "exito");
            renderCupones();
        });

        tablaCuponesEl.addEventListener("change", async function (evento) {
            const entrada = evento.target.closest("input[data-descuento-cupon]");
            if (!entrada) {
                return;
            }

            const cupon = cuponesCache.find(function (candidato) { return String(candidato.id) === entrada.dataset.descuentoCupon; });
            const descuento = Math.round(Number(entrada.value));
            if (!cupon) {
                return;
            }

            if (!Number.isFinite(descuento) || descuento < 1 || descuento > 90) {
                avisar("El descuento debe estar entre 1 % y 90 %.", "error");
                entrada.value = String(cupon.descuento);
                return;
            }
            if (descuento === cupon.descuento) {
                return;
            }

            entrada.disabled = true;
            const datos = await peticionPanel("api/cupones-admin.php", { accion: "descuento", id: cupon.id, descuento: descuento }).catch(function () {
                return { ok: false, mensaje: "No se pudo conectar con el servidor." };
            });
            entrada.disabled = false;

            if (!datos.ok) {
                avisar(datos.mensaje || "No se pudo cambiar el descuento.", "error");
                entrada.value = String(cupon.descuento);
                return;
            }

            cupon.descuento = descuento;
            avisar(`Cupón ${cupon.codigo}: ahora descuenta ${descuento} %.`, "exito");
        });
    }

    // ----------------------------------------------------------------- ajustes

    function renderAjustes() {
        const config = Tienda.config();
        margenGlobalEl.value = String(config.margenGlobal);
        actualizarEjemploMargen();

        listaUsuarios.replaceChildren();

        Tienda.usuarios().forEach(function (usuario) {
            const fila = document.createElement("tr");
            const rol = Tienda.roles[usuario.rol] ? usuario.rol : "cliente";
            const esLaCuentaActual = sesion
                && (usuario.email === sesion.email || Number(usuario.id) === Number(sesion.id));

            fila.append(
                crear("td", "", usuario.nombre || "Sin nombre"),
                crear("td", "", usuario.email || "—")
            );

            // Rol: lista editable para cualquier cuenta menos la propia.
            const celdaRol = document.createElement("td");
            if (esLaCuentaActual) {
                celdaRol.append(crear("span", "panel-subtexto", `${Tienda.roles[rol].etiqueta} (tu cuenta)`));
            } else {
                const selector = document.createElement("select");
                selector.className = "panel-selector-rol";
                selector.dataset.id = String(usuario.id);
                selector.setAttribute("aria-label", `Rol de ${usuario.nombre || usuario.email}`);

                Object.keys(Tienda.roles).forEach(function (clave) {
                    const opcion = crear("option", "", Tienda.roles[clave].etiqueta);
                    opcion.value = clave;
                    if (clave === rol) {
                        opcion.selected = true;
                    }
                    selector.append(opcion);
                });

                celdaRol.append(selector);
            }
            fila.append(celdaRol);

            // Acciones: eliminar la cuenta por completo (nunca la propia).
            const celdaAcciones = document.createElement("td");
            if (esLaCuentaActual) {
                celdaAcciones.append(crear("span", "panel-subtexto", "—"));
            } else {
                const boton = crear("button", "panel-boton panel-boton-mini panel-boton-peligro", "Eliminar");
                boton.type = "button";
                boton.dataset.eliminarUsuario = String(usuario.id);
                boton.setAttribute("aria-label", `Eliminar la cuenta de ${usuario.nombre || usuario.email}`);
                celdaAcciones.append(boton);
            }
            fila.append(celdaAcciones);

            listaUsuarios.append(fila);
        });

        renderContadores();
    }

    function actualizarEjemploMargen() {
        const margen = Number(margenGlobalEl.value) || 0;
        const costo = 10000;
        ejemploMargen.textContent = `Ejemplo: un producto con costo de ${formatearMoneda.format(costo)} se vende en ${formatearMoneda.format(costo * (1 + margen / 100))} con ${margen} % de margen.`;
    }

    margenGlobalEl.addEventListener("input", actualizarEjemploMargen);

    formularioMargen.addEventListener("submit", async function (evento) {
        evento.preventDefault();

        const resultado = await Tienda.guardarConfig({ margenGlobal: Number(margenGlobalEl.value) });

        if (!resultado.ok) {
            avisar(resultado.mensaje, "error");
            return;
        }

        avisar(`Margen global actualizado a ${resultado.margenGlobal} %. Los precios ya se recalcularon.`, "exito");
        renderAjustes();
    });

    // Limpiar bitácora: borra todos los movimientos (solo administrador).
    const botonLimpiarBitacora = document.getElementById("limpiar-bitacora");

    if (botonLimpiarBitacora) {
        botonLimpiarBitacora.addEventListener("click", async function () {
            const confirmado = await confirmarAccion({
                tipo: "error",
                titulo: "¿Borrar toda la bitácora?",
                texto: "Se eliminarán todos los registros de movimientos. Esta acción no se puede deshacer.",
                textoAceptar: "Sí, borrar todo",
                textoCancelar: "Cancelar"
            });

            if (!confirmado) {
                return;
            }

            const resultado = await Tienda.limpiarBitacora();

            if (!resultado.ok) {
                avisar(resultado.mensaje, "error");
                return;
            }

            avisar(`Bitácora limpiada (${resultado.eliminados} registros eliminados).`, "exito");
        });
    }

    // ------------------------------------------------------- gestión de cuentas

    // Cambio de rol desde la lista de cuentas: pide confirmación y se
    // aplica al instante (el servidor valida las reglas de protección).
    listaUsuarios.addEventListener("change", async function (evento) {
        const selector = evento.target.closest(".panel-selector-rol");
        if (!selector) {
            return;
        }

        const nuevoRol = selector.value;
        const nombreRol = Tienda.roles[nuevoRol] ? Tienda.roles[nuevoRol].etiqueta : nuevoRol;

        const confirmado = await confirmarAccion({
            tipo: "aviso",
            titulo: "¿Cambiar el rol de esta cuenta?",
            texto: `La cuenta pasará a ${nombreRol} y el cambio es inmediato.`,
            textoAceptar: "Sí, cambiar rol",
            textoCancelar: "Cancelar"
        });

        if (!confirmado) {
            renderAjustes();
            return;
        }

        const resultado = await Tienda.actualizarRolUsuario(Number(selector.dataset.id), nuevoRol);

        if (!resultado.ok) {
            avisar(resultado.mensaje, "error");
        } else {
            avisar(`Rol actualizado a ${nombreRol}.`, "exito");
        }

        renderAjustes();
    });

    // Eliminación de cuentas: también con confirmación previa.
    listaUsuarios.addEventListener("click", async function (evento) {
        const boton = evento.target.closest("button[data-eliminar-usuario]");
        if (!boton) {
            return;
        }

        const confirmado = await confirmarAccion({
            tipo: "error",
            titulo: "¿Eliminar esta cuenta?",
            texto: "La cuenta se borrará por completo y esa persona ya no podrá iniciar sesión.",
            textoAceptar: "Sí, eliminar cuenta",
            textoCancelar: "Cancelar"
        });

        if (!confirmado) {
            return;
        }

        const resultado = await Tienda.eliminarUsuario(Number(boton.dataset.eliminarUsuario));

        if (!resultado.ok) {
            avisar(resultado.mensaje, "error");
        } else {
            avisar("Cuenta eliminada del sistema.", "exito");
        }

        renderAjustes();
    });

    // ------------------------------------------------------------------ editor

    let stockAlCargar = null;

    function llenarCampo(id, valor) {
        document.getElementById(id).value = valor === null || valor === undefined ? "" : String(valor);
    }

    function seleccionarCarpetaPorCategoria() {
        const carpetas = {
            audio: "imagenes/imagenes-accesorios/audio",
            mouse: "imagenes/imagenes-accesorios/mouse",
            "energia y cables": "imagenes/imagenes-accesorios/energia-y-cables",
            teclados: "imagenes/imagenes-accesorios/teclados",
            monitores: "imagenes/imagenes-accesorios/monitores"
        };
        const categoria = normalizar(document.getElementById("p-categoria").value);

        if (carpetas[categoria]) {
            carpetaImagenEl.value = carpetas[categoria];
        }
    }

    function abrirEditor(producto, comoCopia) {
        stockAlCargar = null;
        esNuevo = !producto || Boolean(comoCopia);
        productoEnEdicion = comoCopia ? null : (producto || null);
        mensajeEditor.textContent = "";

        // Una copia parte de la ficha original, pero sin existencias, sin
        // destacado y sin oferta: es un producto nuevo que hay que revisar.
        const base = comoCopia && producto
            ? Object.assign({}, producto, {
                nombre: producto.nombre + " (copia)",
                stock: 0,
                destacado: false,
                oferta: { activa: false, descuento: 0, grupo: "semana" }
            })
            : producto;

        const datos = base || {
            nombre: "",
            marca: "",
            categoria: "Juegos",
            tipo: "computadora",
            etiqueta: "",
            costoBase: 0,
            margen: null,
            disponible: true,
            descripcionLarga: "",
            especificacionesCortas: "",
            caracteristicasClave: [],
            especificacionesTecnicas: [],
            imagenPrincipal: "",
            imagenesGaleria: [],
            oferta: { activa: false, descuento: 0, grupo: "semana" }
        };

        imagenesDraft = Array.isArray(datos.imagenesGaleria) ? datos.imagenesGaleria.slice() : [];
        if (!imagenesDraft.length && datos.imagenPrincipal) {
            imagenesDraft = [datos.imagenPrincipal];
        }

        editorTitulo.textContent = comoCopia ? "Duplicar producto" : (esNuevo ? "Nuevo producto" : datos.nombre);
        guardarProductoEl.textContent = esNuevo || esAdmin ? "Guardar cambios" : "Enviar a aprobación";

        llenarCampo("p-nombre", datos.nombre);
        llenarCampo("p-marca", datos.marca);
        llenarCampo("p-categoria", datos.categoria);
        seleccionarCarpetaPorCategoria();
        llenarCampo("p-tipo", datos.tipo || "computadora");
        llenarCampo("p-etiqueta", datos.etiqueta);
        llenarCampo("p-costo", Number(datos.costoBase) || 0);
        llenarCampo("p-stock", Number(datos.stock) || 0);
        stockAlCargar = esNuevo ? null : (Number(datos.stock) || 0);
        llenarCampo("p-margen", datos.margen);
        llenarCampo("p-descripcion-corta", datos.especificacionesCortas);
        llenarCampo("p-descripcion-larga", datos.descripcionLarga);
        llenarCampo("p-caracteristicas", (datos.caracteristicasClave || []).join("\n"));
        llenarCampo("p-especificaciones", (datos.especificacionesTecnicas || []).join("\n"));
        llenarCampo("p-oferta-descuento", datos.oferta ? datos.oferta.descuento : 0);

        document.getElementById("p-disponible").checked = datos.disponible !== false;
        document.getElementById("p-destacado").checked = Boolean(datos.destacado);
        document.getElementById("p-oferta-activa").checked = Boolean(datos.oferta && datos.oferta.activa);
        document.getElementById("p-oferta-descuento").disabled = !document.getElementById("p-oferta-activa").checked;

        nuevaImagenArchivo.value = "";
        renderImagenesDraft();

        editor.showModal();
        document.body.classList.add("panel-modal-abierto");
        document.getElementById("p-nombre").focus();
    }

    function cerrarEditor() {
        editor.close();
        document.body.classList.remove("panel-modal-abierto");
        productoEnEdicion = null;
        imagenesDraft = [];
    }

    document.getElementById("cerrar-editor").addEventListener("click", cerrarEditor);
    document.getElementById("cancelar-editor").addEventListener("click", cerrarEditor);
    document.getElementById("p-categoria").addEventListener("change", seleccionarCarpetaPorCategoria);
    document.getElementById("p-stock").addEventListener("input", function (evento) {
        if (!esNuevo && stockAlCargar === 0 && Number(evento.target.value) > 0) {
            document.getElementById("p-disponible").checked = true;
        }
    });

    editor.addEventListener("click", function (evento) {
        if (evento.target === editor) {
            cerrarEditor();
        }
    });

    // Escape cierra el diálogo sin pasar por los botones: se limpia igual.
    editor.addEventListener("close", function () {
        document.body.classList.remove("panel-modal-abierto");
        productoEnEdicion = null;
        imagenesDraft = [];
    });

    document.getElementById("p-oferta-activa").addEventListener("change", function (evento) {
        const campo = document.getElementById("p-oferta-descuento");
        campo.disabled = !evento.target.checked;
        if (evento.target.checked && Number(campo.value) <= 0) {
            campo.value = "10";
        }
    });

    function renderImagenesDraft() {
        listaImagenes.replaceChildren();

        if (!imagenesDraft.length) {
            listaImagenes.append(crear("p", "panel-vacio", "Este producto todavía no tiene imágenes."));
            return;
        }

        imagenesDraft.forEach(function (ruta, indice) {
            const figura = crear("figure", "panel-imagen");
            const imagen = document.createElement("img");
            imagen.src = ruta;
            imagen.alt = indice === 0 ? "Imagen principal" : `Imagen ${indice + 1}`;
            imagen.loading = "lazy";

            const pie = document.createElement("figcaption");
            if (indice === 0) {
                pie.append(crear("span", "panel-insignia", "Principal"));
            }

            const quitar = crear("button", "panel-quitar-imagen", "Quitar");
            quitar.type = "button";
            quitar.dataset.indice = String(indice);
            pie.append(quitar);

            figura.append(imagen, pie);
            listaImagenes.append(figura);
        });
    }

    listaImagenes.addEventListener("click", function (evento) {
        const boton = evento.target.closest(".panel-quitar-imagen");
        if (!boton) {
            return;
        }

        imagenesDraft.splice(Number(boton.dataset.indice), 1);
        renderImagenesDraft();
    });

    async function obtenerTokenCsrf(forzar) {
        const meta = document.querySelector('meta[name="csrf-token"]');
        if (!forzar && meta && meta.content) {
            return meta.content;
        }
        try {
            const resp = await fetch("api/csrf.php", {
                cache: "no-store",
                credentials: "same-origin",
                headers: { "Accept": "application/json" }
            });
            const datos = await resp.json();
            if (resp.ok && datos.ok && datos.csrf) {
                let etiqueta = meta;
                if (!etiqueta) {
                    etiqueta = document.createElement("meta");
                    etiqueta.name = "csrf-token";
                    document.head.append(etiqueta);
                }
                etiqueta.content = datos.csrf;
                return datos.csrf;
            }
        } catch (error) {}
        return meta ? meta.content : "";
    }

    // Sube el archivo al servidor (api/subir_imagen.php): PHP lo guarda en
    // la carpeta elegida del proyecto y devuelve su ruta local, que se
    // registra en la base de datos junto con el producto. Nada de URLs
    // externas ni de imágenes en base64: todo vive en el disco.
    nuevaImagenArchivo.addEventListener("change", async function () {
        const archivo = nuevaImagenArchivo.files && nuevaImagenArchivo.files[0];

        if (!archivo) {
            return;
        }

        mensajeEditor.textContent = "Subiendo imagen…";
        const nombreProducto = esNuevo
            ? document.getElementById("p-nombre").value.trim()
            : (productoEnEdicion ? productoEnEdicion.nombre : "");

        try {
            let token = await obtenerTokenCsrf(false);
            let datos = null;
            for (let intento = 0; intento < 2; intento += 1) {
                const carga = new FormData();
                carga.append("archivo", archivo);
                carga.append("carpeta", carpetaImagenEl.value);
                carga.append("producto", nombreProducto);
                if (token) {
                    carga.append("csrf", token);
                }

                const respuesta = await fetch("api/subir_imagen.php", {
                    method: "POST",
                    credentials: "same-origin",
                    headers: token ? { "X-CSRF-Token": token } : {},
                    body: carga
                });
                datos = await respuesta.json();
                if (respuesta.status === 403 && intento === 0) {
                    token = await obtenerTokenCsrf(true);
                    continue;
                }
                break;
            }

            if (!datos || !datos.ok) {
                mensajeEditor.textContent = (datos && datos.mensaje) || "No se pudo subir la imagen.";
                return;
            }

            imagenesDraft.push(datos.url);
            mensajeEditor.textContent = "";
            renderImagenesDraft();
        } catch (error) {
            mensajeEditor.textContent = "No se pudo conectar con el servidor.";
        } finally {
            nuevaImagenArchivo.value = "";
        }
    });

    function lineasDe(id) {
        return document.getElementById(id).value
            .split("\n")
            .map(function (linea) { return linea.trim(); })
            .filter(Boolean);
    }

    function cambiosDelFormulario() {
        const margenTexto = document.getElementById("p-margen").value.trim();

        return {
            nombre: document.getElementById("p-nombre").value.trim(),
            marca: document.getElementById("p-marca").value.trim(),
            categoria: document.getElementById("p-categoria").value.trim() || "Juegos",
            tipo: document.getElementById("p-tipo").value,
            etiqueta: document.getElementById("p-etiqueta").value.trim(),
            costoBase: Number(document.getElementById("p-costo").value) || 0,
            ...(stockAlCargar === null
                ? { stock: Math.max(0, Math.round(Number(document.getElementById("p-stock").value) || 0)) }
                : { ajusteStock: Math.round(Number(document.getElementById("p-stock").value) || 0) - stockAlCargar }),
            margen: margenTexto === "" ? null : Number(margenTexto),
            disponible: document.getElementById("p-disponible").checked,
            destacado: document.getElementById("p-destacado").checked,
            descripcionLarga: document.getElementById("p-descripcion-larga").value.trim(),
            especificacionesCortas: document.getElementById("p-descripcion-corta").value.trim(),
            caracteristicasClave: lineasDe("p-caracteristicas"),
            especificacionesTecnicas: lineasDe("p-especificaciones"),
            imagenesGaleria: imagenesDraft.slice(),
            imagenPrincipal: imagenesDraft[0] || "",
            oferta: {
                activa: document.getElementById("p-oferta-activa").checked,
                descuento: Number(document.getElementById("p-oferta-descuento").value) || 0,
                grupo: productoEnEdicion && productoEnEdicion.grupoOferta
                    ? productoEnEdicion.grupoOferta
                    : "semana"
            }
        };
    }

    function resumenCambios(cambios) {
        const actual = productoEnEdicion;
        const cambiosReales = Object.keys(cambios).filter(function (campo) {
            if (campo === "ajusteStock") {
                return Number(cambios.ajusteStock) !== 0;
            }
            return JSON.stringify(cambios[campo]) !== JSON.stringify(actual[campo] === undefined ? null : actual[campo]);
        });

        if (!cambiosReales.length) {
            return "";
        }

        return "Cambió: " + cambiosReales
            .map(function (campo) { return (ETIQUETAS_CAMPO[campo] || campo).toLowerCase(); })
            .slice(0, 5)
            .join(", ");
    }

    formularioProducto.addEventListener("submit", async function (evento) {
        evento.preventDefault();
        mensajeEditor.textContent = "";

        const cambios = cambiosDelFormulario();

        if (!cambios.nombre) {
            mensajeEditor.textContent = "El producto necesita un nombre.";
            document.getElementById("p-nombre").focus();
            return;
        }

        if (!Number.isFinite(cambios.costoBase) || (esNuevo ? cambios.costoBase <= 0 : cambios.costoBase < 0)) {
            mensajeEditor.textContent = esNuevo
                ? "El costo base debe ser mayor que cero."
                : "El costo base debe ser un número mayor o igual a cero.";
            document.getElementById("p-costo").focus();
            return;
        }

        // Margen propio: número válido entre 0 y 300, o vacío para usar
        // el margen global. Nada silencioso: si está mal, se avisa aquí.
        const margenTexto = document.getElementById("p-margen").value.trim();
        if (margenTexto !== "") {
            const margenPropio = Number(margenTexto);
            if (!Number.isFinite(margenPropio) || margenPropio < 0 || margenPropio > 300) {
                mensajeEditor.textContent = "El margen propio debe estar entre 0 % y 300 %, o vacío para usar el global.";
                document.getElementById("p-margen").focus();
                return;
            }
        }

        if (cambios.oferta.activa && (cambios.oferta.descuento <= 0 || cambios.oferta.descuento > 95)) {
            mensajeEditor.textContent = "El descuento de la oferta debe estar entre 1 % y 95 %.";
            document.getElementById("p-oferta-descuento").focus();
            return;
        }

        let resultado;
        const fueNuevo = esNuevo;
        const idOriginal = productoEnEdicion ? productoEnEdicion.id : null;

        if (!fueNuevo) {
            const resumen = resumenCambios(cambios);
            if (!resumen) {
                cerrarEditor();
                avisar("No cambiaste nada en la ficha.");
                return;
            }
            guardarProductoEl.disabled = true;
            try {
                resultado = await Tienda.proponerCambios(idOriginal, cambios, resumen);
            } finally {
                guardarProductoEl.disabled = false;
            }
        } else {
            guardarProductoEl.disabled = true;
            try {
                resultado = await Tienda.crearProducto(cambios);
            } finally {
                guardarProductoEl.disabled = false;
            }
        }

        if (!resultado || !resultado.ok) {
            mensajeEditor.textContent = (resultado && resultado.mensaje) || "No se pudo guardar el producto.";
            return;
        }

        const idEditado = fueNuevo ? resultado.id : idOriginal;
        cerrarEditor();

        if (fueNuevo) {
            avisar("Producto creado y publicado en la tienda.", "exito");
        } else if (resultado.sinCambios) {
            avisar("No hubo cambios nuevos que guardar.");
        } else {
            avisar(
                resultado.aplicado
                    ? "Cambios guardados y publicados en la tienda."
                    : "Solicitud enviada. El administrador debe aprobarla.",
                "exito"
            );
        }

        renderVistaActual();

        if (idEditado && vistaActual === "productos") {
            const fila = tablaProductos.querySelector(`tr[data-id="${idEditado}"]`);
            if (fila) {
                fila.classList.add("panel-fila-resaltada");
            }
        }
    });

    // Cualquier cambio del núcleo (incluido otro panel en la misma sesión)
    // actualiza la vista que está abierta.
    document.addEventListener("tienda:actualizada", function () {
        if (!disposicion.hidden) {
            renderVistaActual();
        }
    });

    // Los datos de gestión ya no viajan en bootstrap.php: se piden aquí,
    // en segundo plano, y la vista abierta se redibuja al llegar.
    if (typeof Tienda.cargarGestion === "function") {
        Tienda.cargarGestion().catch(function () {
            avisar("No se pudieron cargar las solicitudes y la bitácora. Recarga la página para reintentar.", "error");
        });
    }

    // El badge rojo de Seguridad debe verse desde cualquier sección.
    cargarSolicitudesSeguridad();

    function vistaDesdeHash() {
        const vista = location.hash.slice(1);
        const permitida = botonesMenu.some(function (boton) {
            return boton.dataset.vista === vista
                && !(boton.classList.contains("solo-admin") && !esAdmin);
        });
        return permitida ? vista : "";
    }

    mostrarVista(vistaDesdeHash() || "resumen");

    // Un enlace como panel.html#pedidos abre esa sección aunque el panel ya esté abierto.
    window.addEventListener("hashchange", function () {
        const vista = vistaDesdeHash();
        if (vista && vista !== vistaActual) {
            mostrarVista(vista);
        }
    });

    // Exponer para uso desde otras páginas
    window.inicializarPanel = function () {
        // Re-ejecutar inicialización básica
        cargarSolicitudesSeguridad();
        // La vista actual se mantiene; si cambió el DOM, re-renderizar
        if (!disposicion.hidden) {
            renderVistaActual();
        }
    };
})();
