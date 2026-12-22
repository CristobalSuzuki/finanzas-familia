// Uso: node construir.js [salida]   Une Code.gs e Index.html en el archivo único que se pega en Google.
const fs = require('fs'), path = require('path');
const lee = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const html = lee('Index.html').replace('<!--DEMO-->\n', '').replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${');
fs.writeFileSync(process.argv[2] || path.join(__dirname, '../Elecciones-REDON.txt'), lee('Code.gs') + '\nvar PAGINA = `' + html + '`;\n');
