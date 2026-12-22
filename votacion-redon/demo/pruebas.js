// Uso: node construir.js && node pruebas.js   Prueba el archivo único, tal como se pega en Google.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert'), http = require('http');
const S = require('./simulador.js');
let html; const salida = { setTitle: () => salida, addMetaTag: () => salida };
const g = vm.createContext({ ...S.globales, HtmlService: { createHtmlOutput: h => { html = h; return salida; } } });
vm.runInContext(fs.readFileSync(path.join(__dirname, '../Elecciones-REDON.txt'), 'utf8'), g);
const como = (u, f, a) => { S.usuario(u); return JSON.parse(JSON.stringify(g[f](a))); };
const ok = r => { assert(r.ok, r.error); return r.datos; }, no = (r, re) => { assert(!r.ok, 'debió fallar'); assert.match(r.error, re); };
const O = d => como('org@redon.cl', 'organizar', d), M = 'Porque siempre ayuda al equipo';
no(como('', 'obtenerSesion'), /correo/); no(como('a@redon.cl', 'organizar', { accion: 'estado', valor: 'Abierta' }), /Solo puede/);
for (const [k, m] of [['A', 'Gato'], ['b', 'Gato'], ['c', 'Iansa']]) ok(como(k + '@redon.cl', 'registrar', { nombre: k + ' Pérez', mesa: m }));
ok(O({ accion: 'agregar', correo: 'D@redon.cl', nombre: 'Dani D', mesa: 'Gato' })); no(O({ accion: 'agregar', correo: 'd@redon.cl', nombre: 'Dani D', mesa: 'Gato' }), /ya está/);
const v = (u, urna, c, t = M) => como(u + '@redon.cl', 'votar', { votacion: urna, candidato: c + '@redon.cl', motivo: t });
no(v('a', 'mesa', 'b'), /no abre/); ok(O({ accion: 'estado', valor: 'Abierta' }));
no(v('d', 'mesa', 'b'), /registrarte/); no(v('a', 'mesa', 'a'), /por ti/); no(v('a', 'mesa', 'c'), /no es de tu mesa/); no(v('a', 'mesa', 'zz'), /Elige/); no(v('a', 'mesa', 'b', 'x'), /por qué/); no(v('a', 'otra', 'b'), /desconocida/);
ok(v('a', 'mesa', 'b')); no(v('a', 'mesa', 'd'), /Ya emitiste/); ok(v('a', 'general', 'c')); ok(v('b', 'mesa', 'd'));
no(como('a@redon.cl', 'registrar', { nombre: 'Ana', mesa: 'Iansa' }), /no puedes cambiarla/); no(O({ accion: 'quitar', id: 'c@redon.cl' }), /recibió/);
let r = ok(como('b@redon.cl', 'obtenerResultados')); assert(!r.visibles && !r.general.candidatos.length && r.mesas[2].emitidos === 2);
assert(!Object.keys(S.datos).filter(k => k.startsWith('v:')).some(k => S.datos[k].includes('a@redon.cl')), 'el voto no guarda autor');
ok(O({ accion: 'estado', valor: 'Cerrada' })); r = ok(como('b@redon.cl', 'obtenerResultados')); assert(r.mesas[2].candidatos.length === 2 && !JSON.stringify(r).includes('@')); no(v('c', 'general', 'a'), /cerró/);
ok(O({ accion: 'borrar_votos' })); assert(!Object.keys(S.datos).some(k => /^[vx]:/.test(k))); ok(O({ accion: 'estado', valor: 'Inscripción' }));
console.log('Servidor: bien');

(async () => {
  let pw; try { pw = require('playwright'); } catch { return console.log('Sin Playwright: no se prueba la página'); }
  g.doGet(); const dir = process.argv[2];
  const b = await pw.chromium.launch();
  const abrir = async u => {
    const p = await (await b.newContext({ viewport: { width: 375, height: 740 } })).newPage(); p.setDefaultTimeout(5000);
    p.on('pageerror', e => { console.log('ERROR', e.message); process.exitCode = 1; }); p.on('dialog', d => d.accept());
    await p.exposeFunction('servidor', (f, a) => como(u, f, a));
    await p.addInitScript(() => { const e = si => new Proxy({}, { get: (_, k) => k === 'withSuccessHandler' ? f => e(f) : k === 'withFailureHandler' ? () => e(si) : a => { window.servidor(k, a).then(si); } }); window.google = { script: { run: e() } }; });
    await p.route('http://demo/', x => x.fulfill({ contentType: 'text/html', body: html })); await p.goto('http://demo/'); return p;
  };
  const [o, u] = await Promise.all([abrir('org@redon.cl'), abrir('eva@redon.cl')]);
  const foto = (p, n) => dir && p.screenshot({ path: `${dir}/${n}.png` });
  await u.waitForSelector('#nombre'); assert(await u.isHidden('#nav-organizar')); await foto(u, 's1');
  await u.fill('#nombre', 'Eva Soto'); await u.click('.mesas label:nth-child(3)'); await u.click('.principal'); await u.waitForSelector('text=Todo listo');
  await o.click('#nav-organizar'); await o.click('.etapas button:nth-child(2)'); await o.waitForSelector('.etapas button:nth-child(2)[aria-pressed=true]'); await foto(o, 's2');
  await u.waitForSelector('#p-mesa form', { timeout: 17000 });
  await u.click('#p-mesa .opcion'); await u.fill('#m-mesa', 'Siempre está cuando la necesitas'); await foto(u, 's3'); await u.click('#p-mesa .principal'); await u.waitForSelector('#p-mesa.emitido');
  await u.click('#p-general .opcion'); await u.fill('#m-general', 'La mejor onda del equipo <b>'); await u.click('#p-general .principal'); await u.waitForSelector('#p-general.emitido');
  await o.click('.etapas button:nth-child(3)'); await o.waitForSelector('.etapas button:nth-child(3)[aria-pressed=true]');
  await u.click('#nav-resultados'); await u.waitForSelector('.punteros'); await foto(u, 's4'); await u.click('.puntero'); await u.waitForSelector('dialog[open] li');
  for (const p of [o, u]) assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 375);
  await b.close(); console.log('Página: bien');
})().catch(e => { console.error(e); process.exit(1); });
