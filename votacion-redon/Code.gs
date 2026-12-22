/**
 * Votación REDON: mejor compañero por mesa y mejor compañero general.
 *
 * El correo lo entrega Google (Session.getActiveUser), nunca el navegador.
 * El voto es secreto: `Personas` guarda quién ya votó y `Votos` guarda los votos
 * sin su autor y en orden aleatorio.
 */

var MESAS = ['Iansa', 'Kunstmann', 'Gato', 'Orwell'];
var GENERAL = 'General';
var MOTIVO_MIN = 15;
var MOTIVO_MAX = 400;

var COLS_PERSONAS = ['Correo', 'Nombre', 'Mesa', 'Registrado', 'Votó mesa', 'Votó general'];
var COLS_VOTOS = ['Votación', 'Correo del votado', 'Nombre del votado', 'Motivo'];
var ESTADOS = { INSCRIPCION: 'Inscripción', ABIERTA: 'Abierta', CERRADA: 'Cerrada' };

// ---------- Web ----------

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('Elecciones REDON')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function obtenerSesion() {
  return responder_(function () { return sesion_(correo_()); });
}

function registrar(datos) {
  return responder_(function () {
    var correo = correo_();
    return conBloqueo_(function () {
      if (config_('Estado') === ESTADOS.CERRADA) throw new Error('La votación ya cerró.');
      var nombre = texto_(datos && datos.nombre);
      var mesa = datos && datos.mesa;
      if (nombre.length < 3 || nombre.length > 60) throw new Error('Escribe tu nombre y apellido.');
      if (MESAS.indexOf(mesa) < 0) throw new Error('Elige tu mesa.');

      var persona = buscar_(personas_(), correo);
      if (persona && persona.votoMesa && persona.mesa !== mesa) {
        throw new Error('Ya votaste en tu mesa, así que no puedes cambiarla.');
      }
      var hoja = hoja_('Personas');
      if (persona) {
        hoja.getRange(persona.fila, 2, 1, 3).setValues([[literal_(nombre), mesa, 'Sí']]);
      } else {
        hoja.appendRow([literal_(correo), literal_(nombre), mesa, 'Sí', '', '']);
      }
      SpreadsheetApp.flush();
      borrarCache_();
      return sesion_(correo);
    });
  });
}

/** datos: { votacion: 'mesa' | 'general', candidato: correo, motivo: texto } */
function votar(datos) {
  return responder_(function () {
    var correo = correo_();
    return conBloqueo_(function () {
      var estado = config_('Estado');
      if (estado === ESTADOS.INSCRIPCION) throw new Error('La votación todavía no abre.');
      if (estado !== ESTADOS.ABIERTA) throw new Error('La votación ya cerró.');

      datos = datos || {};
      if (datos.votacion !== 'mesa' && datos.votacion !== 'general') throw new Error('Votación desconocida.');
      var esMesa = datos.votacion === 'mesa';
      var todas = personas_();
      var yo = buscar_(todas, correo);
      if (!yo || !yo.registrado) throw new Error('Primero tienes que registrarte.');
      if (esMesa ? yo.votoMesa : yo.votoGeneral) throw new Error('Ya emitiste este voto.');

      var candidato = buscar_(todas, texto_(datos.candidato).toLowerCase());
      if (!candidato) throw new Error('Elige a un compañero de la lista.');
      if (candidato.correo === correo) throw new Error('No puedes votar por ti.');
      if (esMesa && candidato.mesa !== yo.mesa) throw new Error('Esa persona no es de tu mesa.');

      var motivo = texto_(datos.motivo);
      if (motivo.length < MOTIVO_MIN) throw new Error('Cuéntanos por qué votas por esta persona (mínimo ' + MOTIVO_MIN + ' caracteres).');
      if (motivo.length > MOTIVO_MAX) throw new Error('El motivo puede tener hasta ' + MOTIVO_MAX + ' caracteres.');

      // Primero la marca de participación: si algo falla después, nadie puede votar dos veces.
      hoja_('Personas').getRange(yo.fila, esMesa ? 5 : 6).setValue('Sí');
      var votos = hoja_('Votos');
      // Fila al azar, para que el orden no permita deducir de quién es cada voto.
      var cantidad = votos.getLastRow() - 1;
      var fila = 2 + Math.floor(Math.random() * (cantidad + 1));
      votos.insertRowBefore(fila);
      votos.getRange(fila, 1, 1, 4).setValues([[
        esMesa ? yo.mesa : GENERAL, literal_(candidato.correo), literal_(candidato.nombre), literal_(motivo)
      ]]);
      SpreadsheetApp.flush();
      borrarCache_();
      return sesion_(correo);
    });
  });
}

function obtenerResultados() {
  return responder_(function () {
    correo_();
    var cache = CacheService.getScriptCache();
    var guardado = cache.get('resultados');
    if (guardado) return JSON.parse(guardado);
    var r = resultados_();
    // CacheService acepta hasta 100 KB por clave; sobre eso se calcula cada vez.
    try { cache.put('resultados', JSON.stringify(r), 10); } catch (e) { /* sin caché */ }
    return r;
  });
}

// ---------- Lógica ----------

function sesion_(correo) {
  var todas = personas_();
  var yo = buscar_(todas, correo);
  var registrado = !!(yo && yo.registrado);
  return {
    correo: correo,
    nombre: yo ? yo.nombre : '',
    mesa: yo ? yo.mesa : '',
    registrado: registrado,
    votoMesa: !!(yo && yo.votoMesa),
    votoGeneral: !!(yo && yo.votoGeneral),
    estado: config_('Estado'),
    mesas: MESAS,
    motivoMin: MOTIVO_MIN,
    motivoMax: MOTIVO_MAX,
    personas: registrado ? todas.map(function (p) {
      return { id: p.correo, nombre: p.nombre, mesa: p.mesa };
    }).sort(function (a, b) { return a.nombre.localeCompare(b.nombre, 'es'); }) : []
  };
}

function resultados_() {
  var estado = config_('Estado');
  var visibles = estado === ESTADOS.CERRADA ||
    (estado === ESTADOS.ABIERTA && config_('Resultados en vivo') === 'Sí');
  var todas = personas_();
  var votos = visibles ? votos_() : [];

  function contar(votacion, electores, campo) {
    var porId = {};
    votos.forEach(function (v) {
      if (v.votacion !== votacion) return;
      var c = porId[v.correo] || (porId[v.correo] = { nombre: v.nombre, votos: 0, motivos: [] });
      c.votos++;
      c.motivos.push(v.motivo);
    });
    var candidatos = Object.keys(porId).map(function (id) {
      var actual = buscar_(todas, id);
      if (actual) { porId[id].nombre = actual.nombre; porId[id].mesa = actual.mesa; }
      return porId[id];
    }).sort(function (a, b) { return b.votos - a.votos || a.nombre.localeCompare(b.nombre, 'es'); });
    return {
      nombre: votacion,
      electores: electores.length,
      emitidos: electores.filter(function (p) { return p[campo]; }).length,
      candidatos: candidatos
    };
  }

  return {
    estado: estado,
    visibles: visibles,
    general: contar(GENERAL, todas, 'votoGeneral'),
    mesas: MESAS.map(function (m) {
      return contar(m, todas.filter(function (p) { return p.mesa === m; }), 'votoMesa');
    })
  };
}

// ---------- Datos ----------

function personas_() {
  return hoja_('Personas').getDataRange().getValues().slice(1).map(function (f, i) {
    return {
      fila: i + 2,
      correo: texto_(f[0]).toLowerCase(),
      nombre: texto_(f[1]),
      mesa: texto_(f[2]).replace(/^mesa\s+/i, ''),
      registrado: !!f[3],
      votoMesa: !!f[4],
      votoGeneral: !!f[5]
    };
  }).filter(function (p) { return p.correo && p.nombre; });
}

function votos_() {
  return hoja_('Votos').getDataRange().getValues().slice(1).filter(function (f) { return f[0]; })
    .map(function (f) {
      return { votacion: String(f[0]), correo: String(f[1]), nombre: String(f[2]), motivo: String(f[3]) };
    });
}

function buscar_(lista, correo) {
  for (var i = 0; i < lista.length; i++) if (lista[i].correo === correo) return lista[i];
  return null;
}

function hoja_(nombre) {
  var h = SpreadsheetApp.getActive().getSheetByName(nombre);
  if (!h) throw new Error('Falta la pestaña ' + nombre + '. Ejecuta "Instalar" en el menú Votación.');
  return h;
}

function config_(clave) {
  var filas = hoja_('Config').getDataRange().getValues();
  for (var i = 1; i < filas.length; i++) if (filas[i][0] === clave) return filas[i][1];
  return '';
}

function setConfig_(clave, valor) {
  var hoja = hoja_('Config');
  var filas = hoja.getDataRange().getValues();
  for (var i = 1; i < filas.length; i++) {
    if (filas[i][0] === clave) { hoja.getRange(i + 1, 2).setValue(valor); break; }
  }
  SpreadsheetApp.flush();
  borrarCache_();
}

// ---------- Utilidades ----------

function correo_() {
  var correo = texto_(Session.getActiveUser().getEmail()).toLowerCase();
  if (!correo) throw new Error('No pudimos leer tu correo. Entra con tu cuenta de Google de REDON.');
  return correo;
}

function texto_(v) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim(); }

/** Evita que un texto que empieza con =, + o - se guarde como fórmula. */
function literal_(s) { return /^[=+\-@']/.test(s) ? "'" + s : s; }

function borrarCache_() { CacheService.getScriptCache().remove('resultados'); }

function conBloqueo_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw new Error('Hay muchas personas votando. Intenta de nuevo en unos segundos.');
  try { return fn(); } finally { lock.releaseLock(); }
}

function responder_(fn) {
  try { return { ok: true, datos: fn() }; } catch (e) { return { ok: false, error: e.message }; }
}

// ---------- Menú de la planilla ----------

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Votación')
    .addItem('Instalar', 'instalar')
    .addSeparator()
    .addItem('Abrir votación', 'abrirVotacion')
    .addItem('Cerrar y publicar resultados', 'cerrarVotacion')
    .addItem('Volver a inscripción', 'volverAInscripcion')
    .addSeparator()
    .addItem('Mostrar u ocultar resultados en vivo', 'alternarEnVivo')
    .addItem('Borrar todos los votos…', 'borrarVotos')
    .addToUi();
}

/** Crea las pestañas que falten. No toca las que ya existen. */
function instalar() {
  var libro = SpreadsheetApp.getActive();
  [
    ['Personas', [COLS_PERSONAS]],
    ['Votos', [COLS_VOTOS]],
    ['Config', [['Clave', 'Valor'], ['Estado', ESTADOS.INSCRIPCION], ['Resultados en vivo', 'No']]]
  ].forEach(function (p) {
    if (libro.getSheetByName(p[0])) return;
    var h = libro.insertSheet(p[0]);
    h.getRange(1, 1, p[1].length, p[1][0].length).setValues(p[1]);
    h.setFrozenRows(1);
  });
}

function abrirVotacion() { setConfig_('Estado', ESTADOS.ABIERTA); aviso_('Votación abierta.'); }
function cerrarVotacion() { setConfig_('Estado', ESTADOS.CERRADA); aviso_('Votación cerrada. Los resultados ya se ven en la web.'); }
function volverAInscripcion() { setConfig_('Estado', ESTADOS.INSCRIPCION); aviso_('Solo inscripción: todavía no se puede votar.'); }

function alternarEnVivo() {
  var nuevo = config_('Resultados en vivo') === 'Sí' ? 'No' : 'Sí';
  setConfig_('Resultados en vivo', nuevo);
  aviso_(nuevo === 'Sí' ? 'Los resultados se ven mientras se vota.' : 'Los resultados se verán solo al cerrar.');
}

function borrarVotos() {
  var ui = SpreadsheetApp.getUi();
  var r = ui.alert('Borrar todos los votos', 'Se eliminan todos los votos y todos podrán votar de nuevo. Las personas inscritas se mantienen.', ui.ButtonSet.OK_CANCEL);
  if (r !== ui.Button.OK) return;
  conBloqueo_(function () {
    var votos = hoja_('Votos');
    if (votos.getLastRow() > 1) votos.getRange(2, 1, votos.getLastRow() - 1, 4).clearContent();
    var personas = hoja_('Personas');
    if (personas.getLastRow() > 1) personas.getRange(2, 5, personas.getLastRow() - 1, 2).clearContent();
    SpreadsheetApp.flush();
    borrarCache_();
  });
  aviso_('Votos borrados.');
}

function aviso_(t) { SpreadsheetApp.getActive().toast(t, 'Votación'); }
