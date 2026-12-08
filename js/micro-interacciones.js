/* =========================================================
   micro-interacciones.js
   ---------------------------------------------------------
   Revelado al hacer scroll con IntersectionObserver: las
   tarjetas de productos suben suavemente cuando entran en
   pantalla. Sin JavaScript el efecto no existe (las clases
   las coloca este archivo), así que el catálogo siempre es
   visible aunque el guion falle: es una mejora progresiva.
   ========================================================= */
(function () {
    "use strict";

    // Quien pide menos movimiento ve todo directamente visible.
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        return;
    }

    // Rejillas que el catálogo vuelve a dibujar al filtrar u ordenar.
    const SELECTORES_REJILLA = [
        "#rejilla-computadoras",
        "#rejilla-accesorios",
        ".rejilla-ofertas"
    ];

    // Elementos fijos marcados en el HTML con data-revelar.
    const SELECTOR_SECCIONES = "[data-revelar]";

    // Memoria de elementos ya preparados: evita re-ocultar una tarjeta
    // que ya se reveló cuando el observador de mutaciones vuelve a
    // disparar antes de que termine su limpieza.
    const yaPreparados = new WeakSet();

    const observador = new IntersectionObserver((entradas) => {
        // Los elementos que entran juntos llegan en el mismo lote:
        // ese lote se escalona para que suban en cascada.
        let indiceEnLote = 0;

        entradas.forEach((entrada) => {
            if (!entrada.isIntersecting) {
                return;
            }

            const elemento = entrada.target;
            observador.unobserve(elemento);

            // Cascada de 70 ms entre tarjeta y tarjeta, con tope para
            // que un muro de productos no tarde demasiado en aparecer.
            const retraso = Math.min(indiceEnLote * 70, 420);
            indiceEnLote += 1;

            elemento.style.setProperty("--retraso-revelado", `${retraso}ms`);
            elemento.classList.add("revelada");

            // Terminada la animación se retiran las clases: la tarjeta
            // recupera sus transiciones normales (el hover, por ejemplo).
            window.setTimeout(() => {
                elemento.classList.remove("revelar-scroll", "revelada");
                elemento.style.removeProperty("--retraso-revelado");
            }, retraso + 800);
        });
    }, {
        threshold: 0.12,
        rootMargin: "0px 0px -36px 0px"
    });

    // Oculta un elemento y lo pone bajo vigilancia del observador.
    function vigilar(elemento) {
        if (!elemento || yaPreparados.has(elemento)) {
            return;
        }

        yaPreparados.add(elemento);
        elemento.classList.add("revelar-scroll");
        observador.observe(elemento);
    }

    // En cada rejilla: las tarjetas actuales y las que aparezcan después.
    function montarRejilla(rejilla) {
        function revisar() {
            rejilla.querySelectorAll(".tarjeta-producto").forEach(vigilar);
        }

        revisar();

        // El catálogo se redibuja con cada filtro u orden; el observador
        // de mutaciones detecta las tarjetas nuevas sin tocar script.js.
        new MutationObserver(revisar).observe(rejilla, { childList: true });
    }

    function iniciar() {
        document.querySelectorAll(SELECTOR_SECCIONES).forEach(vigilar);

        SELECTORES_REJILLA.forEach((selector) => {
            document.querySelectorAll(selector).forEach(montarRejilla);
        });
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", iniciar);
    } else {
        iniciar();
    }

    // Exponer para uso desde otras páginas
    window.inicializarMicroInteracciones = iniciar;
})();

// Explosión de chispas al elegir 5 estrellas: la usan la encuesta y las reseñas,
// así el mismo gesto se ve igual en todo el sitio.
(function () {
    "use strict";

    window.lanzarChispasEstrellas = function (contenedor) {
        if (!contenedor) {
            return;
        }
        contenedor.classList.remove("destello");
        void contenedor.offsetWidth;
        contenedor.classList.add("destello");

        const colores = ["#ffe066", "#f0c040", "#fff4c2"];
        for (let i = 0; i < 12; i += 1) {
            const chispa = document.createElement("span");
            chispa.className = "chispa";
            const angulo = (Math.PI * 2 * i) / 12;
            const distancia = 18 + Math.random() * 22;
            chispa.style.setProperty("--dx", (Math.cos(angulo) * distancia).toFixed(1) + "px");
            chispa.style.setProperty("--dy", (Math.sin(angulo) * distancia - 10).toFixed(1) + "px");
            chispa.style.left = "50%";
            chispa.style.top = "50%";
            chispa.style.background = colores[i % colores.length];
            chispa.style.animationDelay = (Math.random() * 0.08).toFixed(2) + "s";
            contenedor.appendChild(chispa);
            window.setTimeout(function () {
                chispa.remove();
            }, 1000);
        }

        window.setTimeout(function () {
            contenedor.classList.remove("destello");
        }, 900);
    };
})();

// Botón "Volver arriba": aparece al bajar y regresa suavemente (sin animación
// si la persona pidió menos movimiento).
(function () {
    "use strict";

    if (!document.querySelector("#rejilla-computadoras, #rejilla-accesorios, #rejilla-ofertas")) {
        return;
    }

    function montar() {
        const boton = document.createElement("button");
        boton.type = "button";
        boton.className = "boton-volver-arriba";
        boton.setAttribute("aria-label", "Volver arriba");
        boton.title = "Volver arriba";
        boton.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 14 6-6 6 6"/><path d="M12 8v11" /></svg>';
        document.body.append(boton);

        const reducido = window.matchMedia("(prefers-reduced-motion: reduce)");
        let pendiente = false;

        function actualizar() {
            pendiente = false;
            boton.classList.toggle("visible", window.scrollY > window.innerHeight * 1.2);
        }

        window.addEventListener("scroll", function () {
            if (!pendiente) {
                pendiente = true;
                window.requestAnimationFrame(actualizar);
            }
        }, { passive: true });

        boton.addEventListener("click", function () {
            window.scrollTo({ top: 0, behavior: reducido.matches ? "auto" : "smooth" });
        });

        actualizar();
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", montar);
    } else {
        montar();
    }
})();
