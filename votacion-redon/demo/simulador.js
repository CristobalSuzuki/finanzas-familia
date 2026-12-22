// Imita lo mínimo de Google Apps Script para correr el código fuera de Google.
var Simulador = (function () {
  var datos = {}, cache = {}, usuario = '', dueno = 'org@redon.cl', n = 0;
  var correo = function (f) { return { getEmail: f }; };
  return {
    usuario: function (u) { usuario = u; }, datos: datos,
    globales: {
      PropertiesService: { getScriptProperties: function () { return {
        getProperties: function () { return Object.assign({}, datos); },
        setProperties: function (o) { for (var k in o) { if (typeof o[k] !== 'string' || o[k].length > 9000) throw new Error('Propiedad inválida'); datos[k] = o[k]; } },
        deleteProperty: function (k) { delete datos[k]; } }; } },
      Session: { getActiveUser: function () { return correo(function () { return usuario; }); }, getEffectiveUser: function () { return correo(function () { return dueno; }); } },
      CacheService: { getScriptCache: function () { return { get: function (k) { return cache[k] || null; }, put: function (k, v) { cache[k] = v; }, remove: function (k) { delete cache[k]; } }; } },
      LockService: { getScriptLock: function () { return { tryLock: function () { return true; }, releaseLock: function () {} }; } },
      Utilities: { getUuid: function () { return Math.random().toString(16).slice(2) + (n++); } }
    }
  };
})();
if (typeof module !== 'undefined') module.exports = Simulador;
