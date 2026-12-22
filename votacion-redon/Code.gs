/**
 * ELECCIONES REDON. Pega este archivo completo en https://script.new y luego:
 * Implementar > Nueva implementación > Aplicación web
 *   Ejecutar como: Yo      Acceso: cualquier usuario de REDON
 *
 * El correo lo entrega Google, no el navegador. El voto es secreto: se guarda quién ya
 * votó (x:) separado de los votos (v:), que no tienen autor, fecha ni orden de llegada.
 */
var MESAS = ['Iansa', 'Kunstmann', 'Gato', 'Orwell'];
var ETAPAS = ['Inscripción', 'Abierta', 'Cerrada'];
var GENERAL = 'General', MOTIVO_MIN = 15, MOTIVO_MAX = 400;

function doGet() {
  return HtmlService.createHtmlOutput(PAGINA).setTitle('Elecciones REDON')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function obtenerSesion() { return responder_(function (yo) { return sesion_(yo); }); }

function registrar(d) {
  return responder_(function (yo) {
    return conBloqueo_(function () {
      var b = base_(), p = validar_(d), previa = b.personas[yo];
      if (b.estado === 'Cerrada') throw new Error('La votación ya cerró.');
      if (previa && b.voto(yo, 'mesa') && previa.mesa !== p.mesa) throw new Error('Ya votaste en tu mesa, así que no puedes cambiarla.');
      var nuevo = {};
      nuevo['p:' + yo] = JSON.stringify({ nombre: p.nombre, mesa: p.mesa, dentro: true });
      guardar_(nuevo);
      return sesion_(yo);
    });
  });
}

/** d: { votacion: 'mesa' | 'general', candidato: correo, motivo: texto } */
function votar(d) {
  return responder_(function (yo) {
    return conBloqueo_(function () {
      d = d || {};
      var b = base_(), p = b.personas[yo], urna = d.votacion;
      if (b.estado === 'Inscripción') throw new Error('La votación todavía no abre.');
      if (b.estado !== 'Abierta') throw new Error('La votación ya cerró.');
      if (urna !== 'mesa' && urna !== 'general') throw new Error('Votación desconocida.');
      if (!p || !p.dentro) throw new Error('Primero tienes que registrarte.');
      if (b.voto(yo, urna)) throw new Error('Ya emitiste este voto.');
      var id = texto_(d.candidato).toLowerCase();
      var c = Object.prototype.hasOwnProperty.call(b.personas, id) ? b.personas[id] : null;
      if (!c) throw new Error('Elige a un compañero de la lista.');
      if (id === yo) throw new Error('No puedes votar por ti.');
      if (urna === 'mesa' && c.mesa !== p.mesa) throw new Error('Esa persona no es de tu mesa.');
      var motivo = texto_(d.motivo);
      if (motivo.length < MOTIVO_MIN) throw new Error('Cuéntanos por qué votas por esta persona (mínimo ' + MOTIVO_MIN + ' caracteres).');
      if (motivo.length > MOTIVO_MAX) throw new Error('El motivo puede tener hasta ' + MOTIVO_MAX + ' caracteres.');
      var nuevo = {};
      nuevo['x:' + urna + ':' + yo] = '1';
      nuevo['v:' + Utilities.getUuid()] = JSON.stringify({ votacion: urna === 'mesa' ? p.mesa : GENERAL, id: id, motivo: motivo });
      guardar_(nuevo);
      return sesion_(yo);
    });
  });
}

function obtenerResultados() {
  return responder_(function () {
    var cache = CacheService.getScriptCache(), g = cache.get('resultados');
    if (g) return JSON.parse(g);
    var r = resultados_();
    try { cache.put('resultados', JSON.stringify(r), 10); } catch (e) { /* sobre 100 KB: sin caché */ }
    return r;
  });
}

/** Solo para quien publicó la aplicación. */
function organizar(d) {
  return responder_(function (yo) {
    if (yo !== dueno_()) throw new Error('Solo puede organizar quien publicó la votación.');
    return conBloqueo_(function () {
      d = d || {};
      var b = base_(), props = PropertiesService.getScriptProperties(), nuevo = {};
      if (d.accion === 'estado' && ETAPAS.indexOf(d.valor) >= 0) guardar_({ 'c:estado': d.valor });
      if (d.accion === 'en_vivo') guardar_({ 'c:vivo': d.valor === 'Sí' ? 'Sí' : 'No' });
      if (d.accion === 'agregar') {
        var p = validar_(d), correo = texto_(d.correo).toLowerCase();
        if (!/^[^\s@:]+@[^\s@:]+\.[^\s@:]+$/.test(correo)) throw new Error('Escribe un correo válido.');
        if (b.personas[correo]) throw new Error('Ese correo ya está en la lista.');
        nuevo['p:' + correo] = JSON.stringify({ nombre: p.nombre, mesa: p.mesa, dentro: false });
        guardar_(nuevo);
      }
      if (d.accion === 'quitar') {
        var id = texto_(d.id);
        if (b.voto(id, 'mesa') || b.voto(id, 'general') || b.votos.some(function (v) { return v.id === id; })) throw new Error('No se puede quitar: ya votó o ya recibió votos.');
        props.deleteProperty('p:' + id); borrarCache_();
      }
      if (d.accion === 'borrar_votos') {
        Object.keys(props.getProperties()).forEach(function (k) { if (/^[vx]:/.test(k)) props.deleteProperty(k); });
        borrarCache_();
      }
      b = base_();
      return { estado: b.estado, enVivo: b.vivo, mesas: MESAS, etapas: ETAPAS, personas: lista_(b).map(function (p) {
        p.dentro = b.personas[p.id].dentro;
        p.votos = (b.voto(p.id, 'mesa') ? 1 : 0) + (b.voto(p.id, 'general') ? 1 : 0);
        return p;
      }) };
    });
  });
}

function base_() {
  var todo = PropertiesService.getScriptProperties().getProperties();
  var b = { estado: todo['c:estado'] || ETAPAS[0], vivo: todo['c:vivo'] || 'No', personas: {}, votos: [],
    voto: function (id, urna) { return !!todo['x:' + urna + ':' + id]; } };
  // Ordenar por id aleatorio borra cualquier rastro del orden de llegada.
  Object.keys(todo).sort().forEach(function (k) {
    if (k.indexOf('p:') === 0) b.personas[k.slice(2)] = JSON.parse(todo[k]);
    if (k.indexOf('v:') === 0) b.votos.push(JSON.parse(todo[k]));
  });
  return b;
}

function lista_(b) {
  return Object.keys(b.personas).map(function (id) { return { id: id, nombre: b.personas[id].nombre, mesa: b.personas[id].mesa }; })
    .sort(function (x, y) { return x.nombre.localeCompare(y.nombre, 'es'); });
}

function sesion_(yo) {
  var b = base_(), p = b.personas[yo], dentro = !!(p && p.dentro);
  return { correo: yo, nombre: p ? p.nombre : '', mesa: p ? p.mesa : '', registrado: dentro, organiza: yo === dueno_(),
    votoMesa: b.voto(yo, 'mesa'), votoGeneral: b.voto(yo, 'general'), estado: b.estado, mesas: MESAS,
    motivoMin: MOTIVO_MIN, motivoMax: MOTIVO_MAX, personas: dentro ? lista_(b) : [] };
}

function resultados_() {
  var b = base_(), todas = lista_(b);
  var visibles = b.estado === 'Cerrada' || (b.estado === 'Abierta' && b.vivo === 'Sí');
  function contar(votacion, electores, urna) {
    var por = {};
    if (visibles) b.votos.forEach(function (v) {
      if (v.votacion !== votacion) return;
      var p = b.personas[v.id] || { nombre: v.id, mesa: '' };
      var c = por[v.id] || (por[v.id] = { nombre: p.nombre, mesa: p.mesa, votos: 0, motivos: [] });
      c.votos++; c.motivos.push(v.motivo);
    });
    return { nombre: votacion, electores: electores.length,
      emitidos: electores.filter(function (p) { return b.voto(p.id, urna); }).length,
      candidatos: Object.keys(por).map(function (k) { return por[k]; }).sort(function (x, y) { return y.votos - x.votos || x.nombre.localeCompare(y.nombre, 'es'); }) };
  }
  return { estado: b.estado, visibles: visibles, general: contar(GENERAL, todas, 'general'),
    mesas: MESAS.map(function (m) { return contar(m, todas.filter(function (p) { return p.mesa === m; }), 'mesa'); }) };
}

function validar_(d) {
  var nombre = texto_(d && d.nombre), mesa = d && d.mesa;
  if (nombre.length < 3 || nombre.length > 60) throw new Error('Escribe el nombre y apellido.');
  if (MESAS.indexOf(mesa) < 0) throw new Error('Elige la mesa.');
  return { nombre: nombre, mesa: mesa };
}
function guardar_(o) { PropertiesService.getScriptProperties().setProperties(o); borrarCache_(); }
function borrarCache_() { CacheService.getScriptCache().remove('resultados'); }
function texto_(v) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim(); }
function dueno_() { return Session.getEffectiveUser().getEmail().toLowerCase(); }
function conBloqueo_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw new Error('Hay muchas personas votando. Intenta de nuevo en unos segundos.');
  try { return fn(); } finally { lock.releaseLock(); }
}
function responder_(fn) {
  try {
    var yo = texto_(Session.getActiveUser().getEmail()).toLowerCase();
    if (!yo) throw new Error('No pudimos leer tu correo. Entra con tu cuenta de Google de REDON.');
    return { ok: true, datos: fn(yo) };
  } catch (e) { return { ok: false, error: e.message }; }
}
