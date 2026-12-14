var tamano = 400;
var video = document.getElementById("video");
var canvas = document.getElementById("canvas");
var otrocanvas = document.getElementById("otrocanvas");
var ctx = canvas.getContext("2d");
var divResultado = document.getElementById("resultado");
var estado = document.getElementById("estado");
var currentStream = null;
var facingMode = "user";

var modelo = null;

// Si la seguridad de la respuesta es menor a este valor, se avisa que es dudosa
var UMBRAL_DUDOSO = 0.6;

// true cuando se está mostrando una foto subida en lugar de la cámara
var modoFoto = false;

// Elementos nuevos: porcentaje, botón de subir foto y botón de volver a la cámara
var divPorcentaje = null;
var inputFoto = null;
var btnSubir = null;
var btnVolver = null;

function mostrarMensaje(texto) {
  estado.textContent = texto;
}

(async () => {
  mostrarMensaje("Cargando modelo...");
  try {
    modelo = await tf.loadLayersModel("./model.json");
    mostrarMensaje("");
    console.log("Modelo cargado");
  } catch (err) {
    mostrarMensaje("No se pudo cargar el modelo");
    console.log(err);
  }
})();

window.onload = function () {
  var btnCambiar = document.getElementById("cambiar-camara");
  btnCambiar.addEventListener("click", cambiarCamara);
  crearControlesNuevos(btnCambiar);
  mostrarCamara();
};

// Crea desde JavaScript el porcentaje y los botones nuevos,
// así no hace falta cambiar index.html ni style.css.
function crearControlesNuevos(btnCambiar) {
  var estilo = document.createElement("style");
  estilo.textContent =
    "#porcentaje{text-align:center;margin-top:12px;min-height:1.4em;font-size:.95rem;color:#6b665e;}" +
    "#porcentaje.dudoso{color:#9a5b13;}" +
    "#subir-foto,#volver-camara{margin-top:12px;}";
  document.head.appendChild(estilo);

  // Porcentaje de cada clase, debajo del resultado
  divPorcentaje = document.createElement("div");
  divPorcentaje.id = "porcentaje";
  divResultado.insertAdjacentElement("afterend", divPorcentaje);

  // Selector de archivo oculto (en el celular permite elegir galería o cámara)
  inputFoto = document.createElement("input");
  inputFoto.type = "file";
  inputFoto.accept = "image/*";
  inputFoto.style.display = "none";
  inputFoto.addEventListener("change", leerFoto);
  document.body.appendChild(inputFoto);

  // Los botones nuevos copian el aspecto del botón "Cambiar cámara"
  btnSubir = document.createElement("button");
  btnSubir.type = "button";
  btnSubir.id = "subir-foto";
  btnSubir.className = btnCambiar.className;
  btnSubir.textContent = "Subir foto";
  btnSubir.addEventListener("click", function () {
    inputFoto.click();
  });

  btnVolver = document.createElement("button");
  btnVolver.type = "button";
  btnVolver.id = "volver-camara";
  btnVolver.className = btnCambiar.className;
  btnVolver.textContent = "Volver a la cámara";
  btnVolver.style.display = "none";
  btnVolver.addEventListener("click", volverACamara);

  btnCambiar.insertAdjacentElement("afterend", btnSubir);
  btnSubir.insertAdjacentElement("afterend", btnVolver);
}

function mostrarCamara() {
  var opciones = {
    audio: false,
    video: { width: tamano, height: tamano }
  };

  if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
    navigator.mediaDevices.getUserMedia(opciones)
      .then(function (stream) {
        currentStream = stream;
        video.srcObject = currentStream;
        procesarCamara();
        predecir();
      })
      .catch(function (err) {
        console.log(err);
        alert("No se pudo utilizar la camara :( " + err);
      });
  } else {
    alert("No existe la funcion getUserMedia. Abre la pagina con https.");
  }
}

function cambiarCamara() {
  if (currentStream) {
    currentStream.getTracks().forEach(track => track.stop());
  }

  facingMode = facingMode == "user" ? "environment" : "user";

  var opciones = {
    audio: false,
    video: { facingMode: facingMode, width: tamano, height: tamano }
  };

  navigator.mediaDevices.getUserMedia(opciones)
    .then(function (stream) {
      currentStream = stream;
      video.srcObject = currentStream;
    })
    .catch(function (err) {
      console.log("Oops, hubo un error", err);
    });
}

function procesarCamara() {
  // Con una foto subida no se dibuja el video encima
  if (!modoFoto) {
    ctx.drawImage(video, 0, 0, tamano, tamano, 0, 0, tamano, tamano);
  }
  setTimeout(procesarCamara, 20);
}

// ---------- Subir foto ----------

function leerFoto() {
  var archivo = inputFoto.files && inputFoto.files[0];
  if (!archivo) {
    return;
  }

  if (modelo == null) {
    mostrarMensaje("El modelo todavía no está cargado");
    inputFoto.value = "";
    return;
  }

  var url = URL.createObjectURL(archivo);
  var img = new Image();

  img.onload = function () {
    // Se recorta un cuadrado del centro, igual que lo que ve el modelo
    var lado = Math.min(img.naturalWidth, img.naturalHeight);
    var sx = (img.naturalWidth - lado) / 2;
    var sy = (img.naturalHeight - lado) / 2;

    modoFoto = true;
    ctx.drawImage(img, sx, sy, lado, lado, 0, 0, tamano, tamano);
    URL.revokeObjectURL(url);

    btnVolver.style.display = "";
    mostrarMensaje("");
    mostrarResultado(clasificar());

    // Permite elegir la misma foto otra vez
    inputFoto.value = "";
  };

  img.onerror = function () {
    URL.revokeObjectURL(url);
    mostrarMensaje("No se pudo leer esa imagen");
    inputFoto.value = "";
  };

  img.src = url;
}

function volverACamara() {
  modoFoto = false;
  btnVolver.style.display = "none";
  mostrarMensaje("");
}

// ---------- Predicción ----------

// Devuelve la probabilidad de "Perro" (0 a 1) a partir de lo que hay en el lienzo
function clasificar() {
  resample_single(canvas, 100, 100, otrocanvas);

  var ctx2 = otrocanvas.getContext("2d");
  var imgData = ctx2.getImageData(0, 0, 100, 100);

  var arr = [];
  var arr100 = [];

  for (var p = 0; p < imgData.data.length; p += 4) {
    var rojo = imgData.data[p] / 255;
    var verde = imgData.data[p + 1] / 255;
    var azul = imgData.data[p + 2] / 255;

    var gris = (rojo + verde + azul) / 3;

    arr100.push([gris]);
    if (arr100.length == 100) {
      arr.push(arr100);
      arr100 = [];
    }
  }

  arr = [arr];

  // tf.tidy libera la memoria de los tensores (importante en el celular)
  return tf.tidy(function () {
    return modelo.predict(tf.tensor4d(arr)).dataSync()[0];
  });
}

// Muestra el animal detectado y el porcentaje de cada clase.
// La salida del modelo es la probabilidad de "Perro"; la de "Gato" es 1 menos eso.
function mostrarResultado(probPerro) {
  var probGato = 1 - probPerro;
  var esPerro = probPerro > 0.5;
  var seguridad = esPerro ? probPerro : probGato;

  divResultado.textContent = esPerro ? "Perro" : "Gato";

  var texto =
    "Perro " + Math.round(probPerro * 100) + " % · Gato " + Math.round(probGato * 100) + " %";
  var dudoso = seguridad < UMBRAL_DUDOSO;
  if (dudoso) {
    texto += " (resultado dudoso)";
  }

  if (divPorcentaje) {
    divPorcentaje.textContent = texto;
    divPorcentaje.className = dudoso ? "dudoso" : "";
  }
}

function predecir() {
  // En modo foto no se predice con la cámara: el resultado ya está en pantalla
  if (modelo != null && !modoFoto) {
    mostrarResultado(clasificar());
  }

  setTimeout(predecir, 150);
}

/**
 * Hermite resize - fast image resize/resample using Hermite filter. 1 cpu version!
 *
 * @param {HtmlElement} canvas
 * @param {int} width
 * @param {int} height
 * @param {boolean} resize_canvas if true, canvas will be resized. Optional.
 * Cambiado por RT, resize canvas ahora es donde se pone el chiqitillllllo
 */
function resample_single(canvas, width, height, resize_canvas) {
  var width_source = canvas.width;
  var height_source = canvas.height;
  width = Math.round(width);
  height = Math.round(height);

  var ratio_w = width_source / width;
  var ratio_h = height_source / height;
  var ratio_w_half = Math.ceil(ratio_w / 2);
  var ratio_h_half = Math.ceil(ratio_h / 2);

  var ctx = canvas.getContext("2d");
  var ctx2 = resize_canvas.getContext("2d");
  var img = ctx.getImageData(0, 0, width_source, height_source);
  var img2 = ctx2.createImageData(width, height);
  var data = img.data;
  var data2 = img2.data;

  for (var j = 0; j < height; j++) {
    for (var i = 0; i < width; i++) {
      var x2 = (i + j * width) * 4;
      var weight = 0;
      var weights = 0;
      var weights_alpha = 0;
      var gx_r = 0;
      var gx_g = 0;
      var gx_b = 0;
      var gx_a = 0;
      var center_y = (j + 0.5) * ratio_h;
      var yy_start = Math.floor(j * ratio_h);
      var yy_stop = Math.ceil((j + 1) * ratio_h);
      for (var yy = yy_start; yy < yy_stop; yy++) {
        var dy = Math.abs(center_y - (yy + 0.5)) / ratio_h_half;
        var center_x = (i + 0.5) * ratio_w;
        var w0 = dy * dy; //pre-calc part of w
        var xx_start = Math.floor(i * ratio_w);
        var xx_stop = Math.ceil((i + 1) * ratio_w);
        for (var xx = xx_start; xx < xx_stop; xx++) {
          var dx = Math.abs(center_x - (xx + 0.5)) / ratio_w_half;
          var w = Math.sqrt(w0 + dx * dx);
          if (w >= 1) {
            //pixel too far
            continue;
          }
          //hermite filter
          weight = 2 * w * w * w - 3 * w * w + 1;
          var pos_x = 4 * (xx + yy * width_source);
          //alpha
          gx_a += weight * data[pos_x + 3];
          weights_alpha += weight;
          //colors
          if (data[pos_x + 3] < 255)
            weight = weight * data[pos_x + 3] / 250;
          gx_r += weight * data[pos_x];
          gx_g += weight * data[pos_x + 1];
          gx_b += weight * data[pos_x + 2];
          weights += weight;
        }
      }
      data2[x2] = gx_r / weights;
      data2[x2 + 1] = gx_g / weights;
      data2[x2 + 2] = gx_b / weights;
      data2[x2 + 3] = gx_a / weights_alpha;
    }
  }

  ctx2.putImageData(img2, 0, 0);
}
