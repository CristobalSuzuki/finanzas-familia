// Uso: node visor.js votos.json salida.html
// Visor con votos recibidos por correo. votos.json: [{ mesa, votoMesa, motivoMesa, votoGeneral, mesaGeneral, motivoGeneral }]
// Cada elemento es una persona, ya sin su correo. Un voto ausente se deja vacío.
const fs = require('fs'), path = require('path');
// Tercer argumento opcional: Mesa=Nombre, quién gana un empate por decisión de quien organiza. No agrega votos.
const desempates = Object.fromEntries(process.argv.slice(4).map(x => x.split('=')));
const MESAS = ['Iansa', 'Kunstmann', 'Gato', 'Orwell'];
const votos = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const contar = (nombre, electores, quien, motivo, mesa) => {
  const por = {};
  electores.forEach(v => {
    if (!v[quien]) return;
    const c = por[v[quien]] || (por[v[quien]] = { nombre: v[quien], mesa: mesa(v), votos: 0, motivos: [] });
    c.votos++; c.motivos.push(v[motivo]);
  });
  Object.values(por).forEach(c => c.motivos.sort());
  return { nombre, electores: electores.length, emitidos: electores.filter(v => v[quien]).length, candidatos: Object.values(por).sort((a, b) => b.votos - a.votos || a.nombre.localeCompare(b.nombre, 'es')) };
};
const r = { estado: 'Cerrada', visibles: true, general: contar('General', votos, 'votoGeneral', 'motivoGeneral', v => v.mesaGeneral),
  mesas: MESAS.map(m => Object.assign({ desempate: desempates[m] }, contar(m, votos.filter(v => v.mesa === m), 'votoMesa', 'motivoMesa', () => m))) };
const stub = `<script>var RESULTADOS=${JSON.stringify(r).replace(/</g, '\\u003c')};
window.google={script:{run:(function e(si){return new Proxy({},{get:function(_,k){return k==='withSuccessHandler'?e:k==='withFailureHandler'?function(){return e(si)}:function(){setTimeout(function(){si({ok:true,datos:RESULTADOS})})}}})})()}};</script>`;
// Con votos por correo no hay padrón: se informa la cantidad de votos y no un % de participación.
const html = fs.readFileSync(path.join(__dirname, '../Index.html'), 'utf8')
  .replace('<!--DEMO-->', () => '<meta name="robots" content="noindex">' + stub).replace(/<nav>.*?<\/nav>/, '<nav hidden><button id="nav-votar"></button><button id="nav-resultados"></button><button id="nav-organizar"></button></nav>')
  .replace("(r.visibles ? 'Participación ' + pct(d.emitidos, d.electores) + ', ' : '') + d.emitidos + ' de ' + d.electores + (r.visibles ? '' : ' personas')", 'votosTxt(d.emitidos)')
  .replace("ver('votar');\n</script>", "ver('resultados');\n</script>");
if (!html.includes("ver('resultados');\n</script>") || html.includes("'Participación ' + pct")) throw new Error('Index.html cambió: revisar visor.js');
fs.writeFileSync(process.argv[3], html);
