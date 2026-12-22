// Imita lo mínimo de Google Apps Script para correr Code.gs fuera de Google (demo y pruebas).
var Simulador = (function () {
  var hojas = {}, cache = {}, usuario = 'demo@ejemplo.cl';
  function Hoja() { this.d = []; }
  Hoja.prototype = {
    getLastRow: function () {
      for (var i = this.d.length; i > 0; i--) if (this.d[i - 1].some(function (c) { return c !== '' && c != null; })) return i;
      return 0;
    },
    getDataRange: function () { return this.getRange(1, 1, Math.max(1, this.getLastRow()), 6); },
    appendRow: function (f) { this.getRange(this.getLastRow() + 1, 1, 1, f.length).setValues([f]); },
    insertRowBefore: function (n) { while (this.d.length < n - 1) this.d.push([]); this.d.splice(n - 1, 0, []); },
    setFrozenRows: function () {},
    getRange: function (f, c, nf, nc) {
      var d = this.d; nf = nf || 1; nc = nc || 1;
      var r = {
        getValues: function () {
          var out = [];
          for (var i = 0; i < nf; i++) { out.push([]); for (var j = 0; j < nc; j++) { var v = (d[f - 1 + i] || [])[c - 1 + j]; out[i].push(v == null ? '' : v); } }
          return out;
        },
        setValues: function (v) {
          if (v.length !== nf || v[0].length !== nc) throw new Error('Dimensiones distintas');
          for (var i = 0; i < nf; i++) for (var j = 0; j < nc; j++) {
            while (d.length < f + i) d.push([]);
            var x = v[i][j];
            if (typeof x === 'string' && x[0] === '=') x = '#FORMULA!';
            d[f - 1 + i][c - 1 + j] = typeof x === 'string' && x[0] === "'" ? x.slice(1) : x;
          }
        },
        setValue: function (v) { r.setValues([[v]]); },
        clearContent: function () { for (var i = 0; i < nf; i++) for (var j = 0; j < nc; j++) if (d[f - 1 + i]) d[f - 1 + i][c - 1 + j] = ''; }
      };
      return r;
    }
  };
  var libro = {
    getSheetByName: function (n) { return hojas[n] || null; },
    insertSheet: function (n) { return (hojas[n] = new Hoja()); },
    toast: function () {}
  };
  return {
    usuario: function (u) { usuario = u; },
    hojas: hojas,
    globales: {
      SpreadsheetApp: { getActive: function () { return libro; }, flush: function () {},
        getUi: function () { return { alert: function () { return 1; }, Button: { OK: 1 }, ButtonSet: {} }; } },
      Session: { getActiveUser: function () { return { getEmail: function () { return usuario; } }; } },
      CacheService: { getScriptCache: function () { return { get: function (k) { return cache[k] || null; }, put: function (k, v) { cache[k] = v; }, remove: function (k) { delete cache[k]; } }; } },
      LockService: { getScriptLock: function () { return { tryLock: function () { return true; }, releaseLock: function () {} }; } }
    }
  };
})();
if (typeof module !== 'undefined') module.exports = Simulador;
