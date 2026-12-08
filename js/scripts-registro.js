// Registro de cuentas nuevas. Los datos se guardan ahora en la base de
// datos MySQL a través de api/registro.php; el servidor valida de nuevo
// todo y hashea la contraseña con password_hash.
const formularioEl = document.getElementById("formulario");
const nombreEl     = document.getElementById("nombre");
const correoEl     = document.getElementById("correo");
const direccionEl  = document.getElementById("direccion");
const claveEl      = document.getElementById("clave");
const clave2El     = document.getElementById("clave2");
const mensajeEl    = document.getElementById("mensaje");
const verClaveEl   = document.getElementById("ver-clave");
const botonCrear   = document.getElementById("entrar");
const metodosPago  = [...document.querySelectorAll('input[name="metodo-pago"]')];

// Muestra u oculta las dos contraseñas a la vez
verClaveEl.addEventListener("click", function () {
    const estaOculta = claveEl.type === "password";
    const nuevoTipo = estaOculta ? "text" : "password";
    claveEl.type = nuevoTipo;
    clave2El.type = nuevoTipo;
    verClaveEl.textContent = estaOculta ? "Ocultar" : "Mostrar";
});

// Muestra el error y manda el cursor al campo que hay que corregir
function mostrarError(texto, campo) {
    mensajeEl.textContent = texto;
    if (campo) {
        campo.focus();
    }
}

formularioEl.addEventListener("submit", async function (evento) {
    evento.preventDefault();

    const nombre = nombreEl.value.trim();
    const correo = correoEl.value.trim();
    const direccion = direccionEl.value.trim();
    const clave = claveEl.value;
    const clave2 = clave2El.value;
    const metodoElegido = metodosPago.find(function (radio) {
        return radio.checked;
    });
    const metodoPago = metodoElegido && ["transferencia", "tarjeta"].includes(metodoElegido.value)
        ? metodoElegido.value
        : "";

    if (nombre === "") {
        mostrarError("Escribe tu nombre.", nombreEl);
        return;
    }

    if (correo === "" || !correoEl.checkValidity()) {
        mostrarError("Escribe un correo válido.", correoEl);
        return;
    }

    if (direccion === "") {
        mostrarError("Escribe tu dirección.", direccionEl);
        return;
    }

    if (clave.length < 8) {
        mostrarError("La contraseña debe tener al menos 8 caracteres.", claveEl);
        return;
    }

    if (clave !== clave2) {
        mostrarError("Las contraseñas no coinciden.", clave2El);
        return;
    }

    mensajeEl.textContent = "";
    botonCrear.disabled = true;

    let respuesta;
    try {
        respuesta = await fetch("api/registro.php", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                nombre: nombre,
                email: correo,
                direccion: direccion,
                password: clave,
                metodoPago: metodoPago
            })
        });
    } catch (error) {
        botonCrear.disabled = false;
        mostrarError("No se pudo conectar con el servidor. Verifica que XAMPP esté corriendo.", null);
        return;
    }

    let resultado;
    try {
        resultado = await respuesta.json();
    } catch (error) {
        botonCrear.disabled = false;
        mostrarError("Respuesta inválida del servidor.", null);
        return;
    }

    if (!respuesta.ok || !resultado.ok) {
        botonCrear.disabled = false;
        mostrarError(resultado.mensaje || "No se pudo crear la cuenta.", correoEl);
        return;
    }

    // ¿Había un destino pendiente (carrito, pago, cuenta...)? Se lee sin
    // borrarlo todavía: si el auto-login falla, el valor se queda guardado
    // para que el inicio de sesión manual también pueda honrarlo.
    let pendiente = null;
    try {
        pendiente = localStorage.getItem("redirigirTrasLogin");
    } catch (error) {}

    // Auto-login después del registro
    try {
        const loginRespuesta = await fetch("api/login.php", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ identificador: correo, password: clave })
        });
        const loginResultado = await loginRespuesta.json();
        if (loginRespuesta.ok && loginResultado.ok) {
            // Redirigir a donde venía el usuario (carrito, pago, etc.).
            // Navegacion convierte la clave guardada ("cuenta") o el archivo
            // ("cuenta.html") en una página real: un valor desconocido cae
            // al índice, nunca a una URL sin .html que rompa el servidor.
            let redirigir = "index.html";
            if (pendiente) {
                redirigir = (window.Navegacion && Navegacion.destino(pendiente)) || "index.html";
                try {
                    localStorage.removeItem("redirigirTrasLogin");
                } catch (error) {}
            }

            // Momento grande: tarjeta centrada de bienvenida. La cuenta ya
            // vive en MySQL y la sesión quedó abierta con este registro.
            const primerNombre = nombre.split(" ")[0];
            if (window.Notificaciones) {
                Notificaciones.tarjeta({
                    tipo: "exito",
                    titulo: "¡Tu cuenta se creó con éxito!",
                    texto: "Bienvenido, " + primerNombre + ". Tu cuenta quedó lista y tu sesión ya está abierta: puedes comprar en Computlalte cuando quieras.",
                    textoBoton: redirigir === "carrito.html" ? "Ir a mi carrito" : "Continuar",
                    alCerrar: function () {
                        window.location.href = redirigir;
                    }
                });
            } else {
                window.location.href = redirigir;
            }
            return;
        }
    } catch (error) {
        // Si falla el auto-login, redirigir a login normal
    }

    // Cuenta creada pero sin sesión automática: la tarjeta avisa y manda a iniciar sesión.
    botonCrear.disabled = false;
    if (window.Notificaciones) {
        Notificaciones.tarjeta({
            tipo: "exito",
            titulo: "¡Tu cuenta se creó con éxito!",
            texto: (resultado.mensaje || "Cuenta registrada con éxito.") + " Inicia sesión con tu correo y tu contraseña para entrar.",
            textoBoton: "Iniciar sesión",
            alCerrar: function () {
                window.location.href = "login.html";
            }
        });
    } else {
        // Sin el sistema de avisos cargado, la tarjeta no se muestra: se
        // sigue al inicio de sesión sin abrir un diálogo nativo del navegador.
        window.location.href = "login.html";
    }
});
