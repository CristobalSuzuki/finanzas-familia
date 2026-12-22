// Uso: node construir.js salida.html
// Une Index.html con el Code.gs real y datos inventados, para verlo sin Google.
const fs = require('fs'), path = require('path');
const lee = f => fs.readFileSync(path.join(__dirname, f), 'utf8');
const js = ['simulador.js', '../Code.gs', 'datos.js'].map(f => `<script>\n${lee(f)}\n</script>`).join('\n');
fs.writeFileSync(process.argv[2] || 'demo.html', lee('../Index.html').replace('<!--DEMO-->', () => js));
