/**
 * Finanzas Familia — backend (Google Apps Script, ligado a la Google Sheet).
 *
 * - La Sheet es la base de datos: Movimientos, Categorias, Reglas, Ahorro, Config.
 * - importarCorreos() lee las notificaciones del banco desde Gmail y las clasifica.
 * - doPost() es la API que usa la web (GitHub Pages). Cada llamada trae un ID token
 *   de Google; solo pasan los correos listados en la propiedad ALLOWED_EMAILS.
 *
 * Propiedades del script (Configuración del proyecto > Propiedades del script):
 *   CLIENT_ID       ID de cliente OAuth (Google Cloud) usado por la web.
 *   ALLOWED_EMAILS  correos autorizados separados por coma.
 *   CUENTA          número de la cuenta familiar tal como aparece en los comprobantes (00-000-00000-00)
 *   CUENTA_SUFIJO   últimos 4 dígitos que muestra el banco en los avisos
 *   TARJETAS        últimos 4 dígitos de las tarjetas a importar, separados por coma
 */

const HOJAS = {
  Movimientos: ['id', 'fecha', 'descripcion', 'comercio', 'monto', 'tipo', 'categoria', 'medio', 'fuente', 'estado', 'pagado_por', 'traspaso', 'nota', 'ref', 'editado_por', 'editado', 'hora', 'aviso', 'periodo'],
  AvisosSinCalce: ['ref', 'fecha', 'hora', 'comercio', 'monto', 'tipo', 'medio', 'aviso'],
  Categorias: ['categoria', 'grupo', 'tipo', 'ppto_2026', 'ppto_2027'],
  Reglas: ['patron', 'categoria', 'origen'],
  Ahorro: ['item', 'tipo', 'institucion', 'monto', 'actualizado', 'nota'],
  Fuentes: ['anio', 'fuente', 'recibido', 'pendiente', 'nota'],
  Config: ['clave', 'valor'],
};

const REMITENTES = 'from:(enviodigital@bancoedwards.cl OR serviciodetransferencias@bancochile.cl OR notificaciones@bancochile.cl OR enviodigital@bancochile.cl)';
const ETIQUETA = 'finanzas-importado';

/* ───────────────────────── instalación ───────────────────────── */

/** Ejecutar una vez desde el editor: crea pestañas faltantes, encabezados y el disparador horario. */
function instalar() {
  const ss = SpreadsheetApp.getActive();
  Object.keys(HOJAS).forEach(nombre => {
    let sh = ss.getSheetByName(nombre);
    if (!sh) sh = ss.insertSheet(nombre);
    if (sh.getLastRow() === 0) {
      sh.getRange(1, 1, 1, HOJAS[nombre].length).setValues([HOJAS[nombre]]).setFontWeight('bold');
      sh.setFrozenRows(1);
    } else {
      // agrega columnas nuevas al final si la hoja viene de una versión anterior
      const hdr = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
      HOJAS[nombre].filter(k => hdr.indexOf(k) < 0).forEach((k, i) => sh.getRange(1, hdr.length + i + 1).setValue(k).setFontWeight('bold'));
    }
  });
  const mov = ss.getSheetByName('Movimientos');
  mov.getRange('E:E').setNumberFormat('$ #,##0');
  const hdrMov = mov.getRange(1, 1, 1, mov.getLastColumn()).getValues()[0];
  const colP = hdrMov.indexOf('periodo') + 1;
  if (colP) mov.getRange(1, colP, mov.getMaxRows(), 1).setNumberFormat('@'); // "2026-10" no debe volverse fecha
  ss.setSpreadsheetLocale('es_CL');
  if (!getConfig_('DOLAR')) setConfig_('DOLAR', 950);

  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'importarCorreos')
    .forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('importarCorreos').timeBased().everyHours(1).create();
  GmailApp.getUserLabelByName(ETIQUETA) || GmailApp.createLabel(ETIQUETA);
  Logger.log('Listo. Disparador horario creado.');
}

/* ───────────────────────── API web ───────────────────────── */

function doGet() {
  return json_({ ok: true, app: 'finanzas-familia' });
}

function doPost(e) {
  try {
    const req = JSON.parse(e.postData.contents);
    const usuario = verificar_(req.token);
    const accion = ACCIONES[req.action];
    if (!accion) throw new Error('Acción desconocida: ' + req.action);
    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      return json_({ ok: true, data: accion(req, usuario) });
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    return json_({ ok: false, error: String(err.message || err) });
  }
}

const ACCIONES = {
  inicio: () => ({
    categorias: leer_('Categorias'),
    ahorro: leer_('Ahorro'),
    fuentes: leer_('Fuentes'),
    config: Object.fromEntries(leer_('Config').map(r => [r.clave, r.valor])),
  }),

  movimientos: req => {
    const anio = String(req.anio || new Date().getFullYear());
    return leer_('Movimientos').filter(m => String(m.fecha).slice(0, 4) === anio || String(m.periodo || '').slice(0, 4) === anio);
  },

  actualizar: (req, usuario) => {
    const cambios = pick_(req.cambios || {}, ['categoria', 'nota', 'pagado_por', 'traspaso', 'descripcion', 'monto', 'fecha', 'tipo', 'medio', 'periodo']);
    if (cambios.categoria) cambios.estado = 'confirmado';
    const mov = actualizarFila_('Movimientos', req.id, cambios, usuario);
    let aplicadas = 0;
    if (req.recordar && cambios.categoria) {
      const texto = norm_(mov.comercio || mov.descripcion);
      if (texto) {
        agregarRegla_(escapar_(texto), cambios.categoria, 'aprendida · ' + usuario);
        aplicadas = reclasificarPendientes_();
      }
    }
    return { movimiento: mov, reclasificados: aplicadas };
  },

  traspasar: (req, usuario) => {
    (req.ids || []).forEach(id => actualizarFila_('Movimientos', id, { traspaso: 'hecho' }, usuario));
    return { traspasados: (req.ids || []).length };
  },

  confirmar: (req, usuario) => {
    (req.ids || []).forEach(id => actualizarFila_('Movimientos', id, { estado: 'confirmado' }, usuario));
    return { confirmados: (req.ids || []).length };
  },

  agregar: (req, usuario) => {
    const m = req.movimiento || {};
    if (!m.fecha || !m.monto || !m.descripcion) throw new Error('Faltan fecha, monto o descripción');
    const fila = {
      id: 'm' + Utilities.getUuid().slice(0, 10),
      fecha: m.fecha,
      descripcion: m.descripcion,
      comercio: '',
      monto: Math.round(Number(m.monto)),
      tipo: m.tipo || 'cargo',
      categoria: m.categoria || clasificar_(m.descripcion),
      medio: m.medio || 'Cta bipersonal',
      fuente: 'manual',
      estado: 'confirmado',
      pagado_por: m.pagado_por || '',
      traspaso: m.pagado_por ? 'pendiente' : '',
      periodo: m.periodo || periodoDe_(m.descripcion, m.fecha, m.categoria || clasificar_(m.descripcion)),
      nota: m.nota || '',
      ref: '',
      editado_por: usuario,
      editado: new Date(),
    };
    agregarFilas_('Movimientos', [fila]);
    return fila;
  },

  eliminar: (req, usuario) => {
    const sh = hoja_('Movimientos');
    const fila = buscarFila_(sh, req.id);
    if (!fila) throw new Error('No existe');
    const fuente = sh.getRange(fila, HOJAS.Movimientos.indexOf('fuente') + 1).getValue();
    if (fuente !== 'manual') throw new Error('Solo se eliminan movimientos ingresados a mano. Usa la categoría "Movimiento interno" para sacarlo del P&L.');
    sh.deleteRow(fila);
    return { eliminado: req.id, por: usuario };
  },

  presupuesto: req => {
    const col = 'ppto_' + req.anio;
    const sh = hoja_('Categorias');
    let hdr = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
    if (hdr.indexOf(col) < 0) {
      sh.getRange(1, hdr.length + 1).setValue(col).setFontWeight('bold');
      hdr = hdr.concat(col);
    }
    const datos = sh.getRange(2, 1, Math.max(sh.getLastRow() - 1, 1), 1).getValues();
    const i = datos.findIndex(r => r[0] === req.categoria);
    if (i < 0) throw new Error('Categoría no existe');
    sh.getRange(i + 2, hdr.indexOf(col) + 1).setValue(Math.round(Number(req.monto) || 0));
    return { categoria: req.categoria, anio: req.anio, monto: req.monto };
  },

  ahorro: req => {
    const sh = hoja_('Ahorro');
    if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, HOJAS.Ahorro.length).clearContent();
    const filas = (req.items || []).map(x => HOJAS.Ahorro.map(k => k === 'actualizado' ? (x[k] || new Date()) : (x[k] ?? '')));
    if (filas.length) sh.getRange(2, 1, filas.length, HOJAS.Ahorro.length).setValues(filas);
    return { guardados: filas.length };
  },

  /** Reemplaza las fuentes de ingreso de un año (REDON, Orwell, SII…). */
  fuentes: req => {
    const anio = String(req.anio);
    const otras = leer_('Fuentes').filter(f => String(f.anio) !== anio);
    const nuevas = (req.items || []).filter(x => x.fuente).map(x => ({
      anio, fuente: x.fuente, recibido: Math.round(Number(x.recibido) || 0), pendiente: Math.round(Number(x.pendiente) || 0), nota: x.nota || '',
    }));
    const sh = hoja_('Fuentes');
    if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, sh.getLastColumn()).clearContent();
    const todas = otras.concat(nuevas);
    if (todas.length) agregarFilas_('Fuentes', todas);
    return { guardadas: nuevas.length };
  },

  importarCartola: (req, usuario) => importarCartola_(req.texto || '', req.medio || 'Cta bipersonal', usuario),

  sincronizar: () => importarCorreos_(), // doPost ya tiene el lock

  reglas: () => leer_('Reglas'),

  avisosSinCalce: () => leer_('AvisosSinCalce'),
};

/* ───────────────────────── autenticación ───────────────────────── */

function verificar_(token) {
  if (!token) throw new Error('Sin sesión');
  const cache = CacheService.getScriptCache();
  const clave = 'tok_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token));
  const enCache = cache.get(clave);
  if (enCache) return enCache;

  const props = PropertiesService.getScriptProperties();
  const res = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(token), { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error('Sesión inválida o vencida');
  const info = JSON.parse(res.getContentText());
  const email = String(info.email || '').toLowerCase();
  const permitidos = String(props.getProperty('ALLOWED_EMAILS') || '').toLowerCase().split(',').map(s => s.trim()).filter(Boolean);
  if (info.aud !== props.getProperty('CLIENT_ID')) throw new Error('Token de otra aplicación');
  if (String(info.email_verified) !== 'true' || permitidos.indexOf(email) < 0) throw new Error('Correo no autorizado: ' + email);
  const restante = Math.max(60, Math.min(3000, Number(info.exp) - Math.floor(Date.now() / 1000) - 60));
  cache.put(clave, email, restante);
  return email;
}

/* ───────────────────────── Gmail ───────────────────────── */

/** Lee notificaciones nuevas del banco, las clasifica y las agrega. Corre cada hora. */
function importarCorreos() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return { importados: 0, ocupado: true };
  try { return importarCorreos_(); } finally { lock.releaseLock(); }
}

function importarCorreos_() {
  const props = PropertiesService.getScriptProperties();
  const sufijoCuenta = props.getProperty('CUENTA_SUFIJO');
  const cuenta = props.getProperty('CUENTA');
  if (!sufijoCuenta || !cuenta) throw new Error('Faltan las propiedades CUENTA y CUENTA_SUFIJO');
  const tarjetas = String(props.getProperty('TARJETAS') || '').split(',').map(s => s.trim()).filter(Boolean);
  const etiqueta = GmailApp.getUserLabelByName(ETIQUETA) || GmailApp.createLabel(ETIQUETA);
  const dolar = Number(getConfig_('DOLAR')) || 950;

  const todos = leer_('Movimientos');
  const existentes = new Set(todos.map(m => m.ref).filter(Boolean));
  const sinRef = todos.filter(m => !m.ref);
  const usados = new Set();
  const hilos = GmailApp.search(REMITENTES + ' -label:' + ETIQUETA + ' newer_than:30d', 0, 100);
  const nuevas = [];
  hilos.forEach(hilo => {
    hilo.getMessages().forEach(msg => {
      if (existentes.has(msg.getId())) return;
      const mov = parsearCorreo_(msg.getSubject(), msg.getPlainBody(), msg.getDate(), { sufijoCuenta, cuenta, tarjetas, dolar });
      if (!mov) return;
      mov.ref = msg.getId();
      // ya cargado a mano, por cartola o en la migración: se le agrega el detalle del aviso
      const dup = buscarDuplicado_(sinRef.filter(x => x.medio === mov.medio), usados, mov.fecha, mov.monto, mov.tipo);
      if (dup) { enriquecer_(dup.id, mov); return; }
      nuevas.push(mov);
    });
    hilo.addLabel(etiqueta);
  });

  const filas = nuevas.map(m => {
    const cat = clasificar_(m.comercio || m.descripcion);
    return Object.assign({
      id: 'g' + Utilities.getUuid().slice(0, 10),
      categoria: cat,
      periodo: periodoDe_(m.descripcion, m.fecha, cat),
      fuente: 'correo',
      estado: cat === 'Por clasificar' ? 'pendiente' : 'auto',
      pagado_por: '',
      editado_por: 'auto',
      editado: new Date(),
    }, m);
  });
  if (filas.length) agregarFilas_('Movimientos', filas);
  setConfig_('ULTIMA_SINCRONIZACION', new Date());
  return { importados: filas.length };
}

/** Convierte el texto de un correo del banco en un movimiento, o null si no aplica. */
function parsearCorreo_(asunto, cuerpo, fechaCorreo, cfg) {
  const txt = String(cuerpo).replace(/\|/g, ' ').replace(/\s+/g, ' ');
  const fechaTxt = (txt.match(/el (\d{2})\/(\d{2})\/(\d{4})/) || []);
  const hora = (txt.match(/el \d{2}\/\d{2}\/\d{4},? (?:a las )?(\d{1,2}):\s?(\d{2})/) || []).slice(1, 3).join(':');
  const aviso = ((txt.match(/Te informamos que (.+?)(?: Revisa Saldos|$)/i) || [])[1] || '').trim().slice(0, 300);
  const fecha = fechaTxt.length ? `${fechaTxt[3]}-${fechaTxt[2]}-${fechaTxt[1]}` : Utilities.formatDate(fechaCorreo, 'America/Santiago', 'yyyy-MM-dd');

  // Compra con cargo a cuenta o con tarjeta de crédito
  let m = txt.match(/compra por (US)?\$\s?([\d.,]+) con (?:cargo a Cuenta|Tarjeta de Cr[ée]dito) \*+(\d{4}) en (.+?) el \d{2}\/\d{2}\/\d{4}/i);
  if (m) {
    const sufijo = m[3];
    const esCuenta = /cargo a Cuenta/i.test(m[0]);
    if (esCuenta ? sufijo !== cfg.sufijoCuenta : cfg.tarjetas.indexOf(sufijo) < 0) return null;
    const usd = !!m[1];
    const monto = usd ? Math.round(numero_(m[2], true) * cfg.dolar) : numero_(m[2]);
    return {
      fecha, hora, aviso: aviso || m[0], comercio: m[4].trim(), descripcion: bonito_(m[4]), monto, tipo: 'cargo',
      medio: esCuenta ? 'Cta bipersonal' : 'TC ' + sufijo,
      nota: usd ? 'US$ ' + m[2] + ' × ' + cfg.dolar : '',
    };
  }

  // Devolución
  m = txt.match(/devoluci[óo]n por \$\s?([\d.]+) desde (.+?), el (\d{2})\/(\d{2})\/(\d{4}).*?terminada en \*+(\d{4})/i);
  if (m) {
    if (m[6] !== cfg.sufijoCuenta && cfg.tarjetas.indexOf(m[6]) < 0) return null;
    return {
      fecha: `${m[5]}-${m[4]}-${m[3]}`, hora, aviso: aviso || m[0], comercio: m[2].trim(), descripcion: 'Devolución ' + bonito_(m[2]),
      monto: numero_(m[1]), tipo: 'abono', medio: m[6] === cfg.sufijoCuenta ? 'Cta bipersonal' : 'TC ' + m[6], nota: '',
    };
  }

  // Transferencias (comprobante con Origen / Destino)
  if (/transferencia/i.test(asunto) && /Origen/i.test(txt) && /Destino/i.test(txt)) {
    const [origen, destino] = txt.split(/Destino/i);
    const montoT = (txt.match(/Monto \$\s?([\d.]+)/i) || [])[1];
    if (!montoT) return null;
    const nombre = ((destino.match(/Nombre y Apellido (.+?) Rut/i) || [])[1] || '').trim();
    const f = txt.match(/(\d{1,2}) de (\w+) de (\d{4})/);
    const fechaT = f ? `${f[3]}-${String(MESES_.indexOf(f[2].toLowerCase()) + 1).padStart(2, '0')}-${f[1].padStart(2, '0')}` : fecha;
    const horaT = (txt.match(/de \d{4} (\d{1,2}:\d{2})/) || [])[1] || '';
    const bancoT = ((destino.match(/Banco (.+?) (?:Email|Monto)/i) || [])[1] || '').trim();
    const avisoT = `${asunto} · ${nombre}${bancoT ? ' · ' + bancoT : ''} · $${montoT}${horaT ? ' · ' + horaT : ''}`;
    if (origen.indexOf(cfg.cuenta) >= 0) {
      return { fecha: fechaT, hora: horaT, aviso: avisoT, comercio: 'TRANSF ' + nombre, descripcion: 'Transferencia a ' + nombre, monto: numero_(montoT), tipo: 'cargo', medio: 'Cta bipersonal', nota: '' };
    }
    if (destino.indexOf(cfg.cuenta) >= 0) {
      const de = ((origen.match(/Nombre y Apellido (.+?) Rut/i) || [])[1] || 'tercero').trim();
      return { fecha: fechaT, hora: horaT, aviso: avisoT, comercio: 'TRANSF DE ' + de, descripcion: 'Transferencia de ' + de, monto: numero_(montoT), tipo: 'abono', medio: 'Cta bipersonal', nota: '' };
    }
  }
  return null;
}

const MESES_ = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/** Agrega al movimiento existente el comercio, hora y texto tal como los informa el banco. */
function enriquecer_(id, aviso) {
  actualizarFila_('Movimientos', id, { comercio: aviso.comercio, hora: aviso.hora || '', aviso: aviso.aviso || '', ref: aviso.ref }, 'cruce banco');
}

/**
 * Cruce histórico: recorre los avisos del banco del año y los calza con los movimientos
 * ya registrados (mismo medio, monto y tipo, ±2 días). Completa comercio, hora y aviso.
 * Los avisos sin calce quedan en la hoja AvisosSinCalce para revisarlos.
 * Ejecutar desde el editor; si se corta por tiempo, vuelve a ejecutarlo y sigue donde quedó.
 */
function cruzarHistorico() {
  // si quedó un disparador de continuación, se borra: este run lo reemplaza
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'cruzarHistorico').forEach(t => ScriptApp.deleteTrigger(t));
  const props = PropertiesService.getScriptProperties();
  const cfg = {
    sufijoCuenta: props.getProperty('CUENTA_SUFIJO'), cuenta: props.getProperty('CUENTA'),
    tarjetas: String(props.getProperty('TARJETAS') || '').split(',').map(s => s.trim()).filter(Boolean),
    dolar: Number(getConfig_('DOLAR')) || 950,
  };
  if (!cfg.sufijoCuenta || !cfg.cuenta) throw new Error('Faltan las propiedades CUENTA y CUENTA_SUFIJO');
  if (getConfig_('CRUCE_INICIO') === 'terminado') { Logger.log('El cruce ya terminó. Borra CRUCE_INICIO en Config para repetirlo.'); return; }
  // evita pisar cambios de la web o de importarCorreos mientras se reescribe la hoja
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) { ScriptApp.newTrigger('cruzarHistorico').timeBased().after(60 * 1000).create(); return; }
  const desde = getConfig_('CRUCE_DESDE') || (new Date().getFullYear() + '/01/01');
  let inicio = Number(getConfig_('CRUCE_INICIO')) || 0;
  const t0 = Date.now();

  // la hoja se lee una vez, los cambios se hacen en memoria y se escriben al final
  const sh = hoja_('Movimientos');
  const hdr = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  const n = sh.getLastRow() - 1;
  const datos = n > 0 ? sh.getRange(2, 1, n, hdr.length).getValues() : [];
  const c = k => hdr.indexOf(k);
  const todos = datos.map((f, i) => ({
    i, id: f[c('id')], ref: f[c('ref')], medio: f[c('medio')], tipo: f[c('tipo')], monto: Number(f[c('monto')]) || 0,
    fecha: f[c('fecha')] instanceof Date ? fmtFecha_(f[c('fecha')]) : String(f[c('fecha')]).slice(0, 10),
  }));
  const yaRef = new Set(todos.map(m => m.ref).filter(Boolean).concat(leer_('AvisosSinCalce').map(x => x.ref)));
  const usados = new Set();
  const sinCalce = [];
  let calzados = 0;
  let terminado = false;

  while (Date.now() - t0 < 4 * 60 * 1000) {
    const hilos = GmailApp.search(REMITENTES + ' after:' + desde, inicio, 100);
    if (!hilos.length) { terminado = true; break; }
    hilos.forEach(h => h.getMessages().forEach(msg => {
      if (yaRef.has(msg.getId())) return;
      const a = parsearCorreo_(msg.getSubject(), msg.getPlainBody(), msg.getDate(), cfg);
      if (!a) return;
      a.ref = msg.getId();
      const cand = todos.filter(x => !x.ref && x.medio === a.medio);
      const dup = buscarDuplicado_(cand, usados, a.fecha, a.monto, a.tipo);
      if (dup) {
        const f = datos[dup.i];
        f[c('comercio')] = a.comercio; f[c('hora')] = a.hora || ''; f[c('aviso')] = a.aviso || ''; f[c('ref')] = a.ref;
        f[c('editado_por')] = 'cruce banco'; f[c('editado')] = new Date();
        dup.ref = a.ref; calzados++;
      } else sinCalce.push(a);
      yaRef.add(a.ref);
    }));
    inicio += hilos.length;
  }
  if (calzados) sh.getRange(2, 1, n, hdr.length).setValues(datos);
  if (sinCalce.length) agregarFilas_('AvisosSinCalce', sinCalce);
  setConfig_('CRUCE_INICIO', terminado ? 'terminado' : inicio);
  // si falta, se programa a sí mismo en 1 minuto hasta terminar
  if (!terminado) ScriptApp.newTrigger('cruzarHistorico').timeBased().after(60 * 1000).create();
  lock.releaseLock();
  Logger.log(`Calzados: ${calzados} · sin calce: ${sinCalce.length} · avance: ${terminado ? 'terminado' : inicio + ' hilos (sigue solo en 1 min)'}`);
}

/* ───────────────────────── cartola ───────────────────────── */

/**
 * Importa movimientos pegados desde la cartola del banco (Excel → copiar → pegar).
 * Busca en cada línea: una fecha, una descripción y un monto (cargo o abono).
 * Omite los que ya existen (misma fecha ±2 días, mismo monto y medio).
 */
function importarCartola_(texto, medio, usuario) {
  const existentes = leer_('Movimientos').filter(m => m.medio === medio);
  const usados = new Set();
  const filas = [];
  let omitidos = 0;
  let col = null; // índices detectados desde el encabezado

  texto.split(/\r?\n/).forEach(linea => {
    const celdas = linea.split(/\t|;/).map(s => s.trim());
    const bajo = celdas.map(c => norm_(c));
    const iCargo = bajo.findIndex(c => /^cargo|^debito|^giro/.test(c));
    const iAbono = bajo.findIndex(c => /^abono|^credito|^deposito/.test(c));
    if (iCargo >= 0 && iAbono >= 0) {
      col = { cargo: iCargo, abono: iAbono, desc: bajo.findIndex(c => /descrip|detalle|glosa/.test(c)), fecha: bajo.findIndex(c => /^fecha/.test(c)) };
      return;
    }
    const iFecha = col && col.fecha >= 0 ? col.fecha : celdas.findIndex(c => /^\d{1,2}[\/-]\d{1,2}([\/-]\d{2,4})?$/.test(c));
    if (iFecha < 0 || !/^\d{1,2}[\/-]\d{1,2}/.test(celdas[iFecha] || '')) return;
    const fecha = fechaCartola_(celdas[iFecha]);
    const esNum = c => /\d/.test(c || '') && /^-?\$?\s?[\d.]+(,\d+)?$/.test(c);

    let monto = 0, tipo = 'cargo', desc = '';
    if (col) {
      const cargo = esNum(celdas[col.cargo]) ? numero_(celdas[col.cargo].replace('-', '')) : 0;
      const abono = esNum(celdas[col.abono]) ? numero_(celdas[col.abono].replace('-', '')) : 0;
      if (cargo > 0) { monto = cargo; } else if (abono > 0) { monto = abono; tipo = 'abono'; }
      desc = col.desc >= 0 ? celdas[col.desc] : '';
    } else {
      // sin encabezado: Fecha | Descripción | Monto (negativo = cargo) [| Saldo]
      const nums = celdas.map((c, i) => ({ i, c })).filter(x => x.i !== iFecha && esNum(x.c));
      if (!nums.length) return;
      const x = nums[0];
      monto = numero_(x.c.replace('-', ''));
            if (/^abono|deposito|transferencia de|traspaso de/i.test(norm_(celdas.join(' ')))) tipo = 'abono';
    }
    if (!desc) desc = celdas.filter((c, i) => i !== iFecha && c && !esNum(c)).sort((a, b) => b.length - a.length)[0] || '';
    if (!monto || !desc) return;

    const dup = buscarDuplicado_(existentes, usados, fecha, monto, tipo);
    if (dup) { omitidos++; return; }
    const cat = clasificar_(desc);
    filas.push({
      id: 'c' + Utilities.getUuid().slice(0, 10), fecha, descripcion: bonito_(desc), comercio: desc, monto, tipo,
      categoria: cat, periodo: periodoDe_(desc, fecha, cat), medio, fuente: 'cartola', estado: cat === 'Por clasificar' ? 'pendiente' : 'auto', pagado_por: '', nota: '', ref: '',
      editado_por: usuario, editado: new Date(),
    });
  });
  if (filas.length) agregarFilas_('Movimientos', filas);
  return { importados: filas.length, omitidos };
}

/** Mismo monto y tipo, ±2 días, no usado antes en esta importación. */
function buscarDuplicado_(existentes, usados, fecha, monto, tipo) {
  const dup = existentes.find(m => !usados.has(m.id) && Math.round(Number(m.monto)) === Math.round(monto) && m.tipo === tipo && Math.abs(diasEntre_(m.fecha, fecha)) <= 2);
  if (dup) usados.add(dup.id);
  return dup;
}

function fechaCartola_(s) {
  const p = s.split(/[\/-]/);
  const anio = p[2] ? (p[2].length === 2 ? '20' + p[2] : p[2]) : String(new Date().getFullYear());
  return `${anio}-${p[1].padStart(2, '0')}-${p[0].padStart(2, '0')}`;
}

/* ───────────────────────── clasificación ───────────────────────── */

let REGLAS_CACHE_ = null;

function clasificar_(texto) {
  const n = norm_(texto);
  if (!REGLAS_CACHE_) {
    REGLAS_CACHE_ = leer_('Reglas').map(r => {
      try { return { re: new RegExp(r.patron), cat: r.categoria }; } catch (e) { return null; }
    }).filter(Boolean);
  }
  const r = REGLAS_CACHE_.find(x => x.re.test(n));
  return r ? r.cat : 'Por clasificar';
}

/** Las reglas aprendidas van arriba, para que ganen a las iniciales. */
function agregarRegla_(patron, categoria, origen) {
  const sh = hoja_('Reglas');
  const datos = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues() : [];
  const i = datos.findIndex(r => r[0] === patron);
  if (i >= 0) sh.deleteRow(i + 2);
  sh.insertRowBefore(2);
  sh.getRange(2, 1, 1, 3).setValues([[patron, categoria, origen]]);
  REGLAS_CACHE_ = null;
}

/** Vuelve a clasificar todo lo que no está confirmado. */
function reclasificarPendientes_() {
  const sh = hoja_('Movimientos');
  const n = sh.getLastRow() - 1;
  if (n < 1) return 0;
  const h = HOJAS.Movimientos;
  const datos = sh.getRange(2, 1, n, h.length).getValues();
  let cambios = 0;
  datos.forEach(f => {
    if (f[h.indexOf('estado')] === 'confirmado') return;
    const cat = clasificar_(f[h.indexOf('comercio')] || f[h.indexOf('descripcion')]);
    if (cat !== f[h.indexOf('categoria')]) {
      f[h.indexOf('categoria')] = cat;
      f[h.indexOf('estado')] = cat === 'Por clasificar' ? 'pendiente' : 'auto';
      cambios++;
    }
    const iP = h.indexOf('periodo');
    if (iP >= 0 && !f[iP]) {
      const fe = f[h.indexOf('fecha')];
      f[iP] = periodoDe_(f[h.indexOf('descripcion')], fe instanceof Date ? fmtFecha_(fe) : String(fe), f[h.indexOf('categoria')]);
    }
  });
  if (cambios) sh.getRange(2, 1, n, h.length).setValues(datos);
  return cambios;
}

/** Útil tras editar reglas en la Sheet: Extensiones > Apps Script > ejecutar. */
function reclasificarTodo() {
  REGLAS_CACHE_ = null;
  Logger.log('Reclasificados: ' + reclasificarPendientes_());
}

/**
 * Mes al que corresponde un movimiento (YYYY-MM) cuando no es el de su fecha.
 * Caso típico: "Transferencia Zuk por Octubre menos gastos" pagada en noviembre → octubre.
 * Solo aplica a las mesadas; para el resto queda vacío y manda la fecha.
 */
function periodoDe_(descripcion, fecha, categoria) {
  if (!/^Mesada /.test(categoria || '')) return '';
  const n = norm_(descripcion);
  const f = String(fecha).slice(0, 10);
  let anio = Number(f.slice(0, 4)), mesFecha = Number(f.slice(5, 7));
  const i = MESES_.findIndex(m => new RegExp('\\b' + m + '\\b').test(n));
  if (i >= 0) {
    const mes = i + 1;
    if (mes > mesFecha + 1) anio--; // "por Diciembre" pagado en enero
    return `${anio}-${String(mes).padStart(2, '0')}`;
  }
  if (/menos gastos|transferencia (zuk|fren)/.test(n)) { // sin mes: es el mes anterior
    mesFecha--; if (!mesFecha) { mesFecha = 12; anio--; }
    return `${anio}-${String(mesFecha).padStart(2, '0')}`;
  }
  return '';
}

/* ───────────────────────── utilidades ───────────────────────── */

function hoja_(nombre) { return SpreadsheetApp.getActive().getSheetByName(nombre); }

function leer_(nombre) {
  const sh = hoja_(nombre);
  if (!sh || sh.getLastRow() < 2) return [];
  const valores = sh.getRange(1, 1, sh.getLastRow(), sh.getLastColumn()).getValues();
  const hdr = valores.shift();
  return valores.filter(f => f.some(v => v !== '')).map(f => {
    const o = {};
    hdr.forEach((k, i) => {
      const v = f[i];
      o[k] = v instanceof Date ? (k === 'fecha' ? fmtFecha_(v) : k === 'periodo' ? fmtFecha_(v).slice(0, 7) : v.toISOString()) : v;
    });
    return o;
  });
}

function agregarFilas_(nombre, objetos) {
  const sh = hoja_(nombre);
  const hdr = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  const filas = objetos.map(o => hdr.map(k => o[k] ?? ''));
  sh.getRange(sh.getLastRow() + 1, 1, filas.length, hdr.length).setValues(filas);
}

function buscarFila_(sh, id) {
  const n = sh.getLastRow() - 1;
  if (n < 1) return 0;
  const ids = sh.getRange(2, 1, n, 1).getValues();
  const i = ids.findIndex(r => String(r[0]) === String(id));
  return i < 0 ? 0 : i + 2;
}

function actualizarFila_(nombre, id, cambios, usuario) {
  const sh = hoja_(nombre);
  const fila = buscarFila_(sh, id);
  if (!fila) throw new Error('No existe el movimiento ' + id);
  const hdr = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  const valores = sh.getRange(fila, 1, 1, hdr.length).getValues()[0];
  Object.keys(cambios).forEach(k => {
    const i = hdr.indexOf(k);
    if (i >= 0) valores[i] = k === 'monto' ? Math.round(Number(cambios[k])) : cambios[k];
  });
  if (hdr.indexOf('editado_por') >= 0) valores[hdr.indexOf('editado_por')] = usuario;
  if (hdr.indexOf('editado') >= 0) valores[hdr.indexOf('editado')] = new Date();
  sh.getRange(fila, 1, 1, hdr.length).setValues([valores]);
  const o = {};
  hdr.forEach((k, i) => { o[k] = valores[i] instanceof Date ? (k === 'fecha' ? fmtFecha_(valores[i]) : valores[i].toISOString()) : valores[i]; });
  return o;
}

function getConfig_(clave) {
  const r = leer_('Config').find(x => x.clave === clave);
  return r ? r.valor : null;
}

function setConfig_(clave, valor) {
  const sh = hoja_('Config');
  const n = sh.getLastRow() - 1;
  const claves = n > 0 ? sh.getRange(2, 1, n, 1).getValues() : [];
  const i = claves.findIndex(r => r[0] === clave);
  if (i >= 0) sh.getRange(i + 2, 2).setValue(valor);
  else sh.appendRow([clave, valor]);
}

function norm_(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/\*/g, ' ').replace(/[^a-z0-9 .&]/g, ' ').replace(/\s+/g, ' ').trim();
}

function escapar_(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

/** "$1.234" → 1234 ; con decimales=true acepta "8,45" → 8.45 */
function numero_(s, decimales) {
  s = String(s).replace(/[$\s]/g, '');
  if (decimales) return Number(s.replace(/\./g, '').replace(',', '.'));
  return Math.round(Number(s.replace(/\./g, '').replace(',', '.')));
}

function bonito_(s) {
  return String(s).replace(/^MERPAGO\*/i, '').replace(/\s+/g, ' ').trim().toLowerCase().replace(/(^|\s)\S/g, c => c.toUpperCase());
}

function fmtFecha_(d) { return Utilities.formatDate(d, 'America/Santiago', 'yyyy-MM-dd'); }

function diasEntre_(a, b) { return (new Date(a) - new Date(b)) / 86400000; }

function pick_(o, claves) {
  const r = {};
  claves.forEach(k => { if (o[k] !== undefined) r[k] = o[k]; });
  return r;
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
