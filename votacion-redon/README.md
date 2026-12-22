# Elecciones REDON

Votación al mejor compañero de cada mesa y de todo REDON. Corre en Google Apps Script, sin planilla ni otro servicio, y cada persona entra con su cuenta de Google de REDON. No comparte nada con Finanzas Familia.

## Publicar (una vez, con una cuenta de REDON)
1. Abre https://script.new
2. Borra lo que aparece, pega todo `Elecciones-REDON.txt` y guarda.
3. **Implementar > Nueva implementación**. En el engranaje, elige **Aplicación web**.
4. Ejecutar como: **Yo**. Quién tiene acceso: **los usuarios de REDON** (no "Cualquier usuario": Google no entregaría el correo).
5. **Implementar**, autoriza el acceso y copia la URL que termina en `/exec`.

Quien publica ve la pestaña **Organizar**: abrir, cerrar, revisar la lista, agregar personas y borrar los votos de prueba.

## Reglas
- Dos votos por persona: su mesa y el general. Cada uno con su porqué (mínimo 15 caracteres).
- Nadie puede votar por sí mismo, votar dos veces ni cambiar un voto emitido.
- Los resultados se ven al cerrar, salvo que se active "Mostrar resultados en vivo".
- El voto se guarda sin autor, fecha ni orden de llegada.

## Desarrollo
`Code.gs` e `Index.html` son la fuente; `Elecciones-REDON.txt` se genera.
```
node demo/construir.js && node demo/pruebas.js
```

## Versión sin servidor (GitHub Pages + correo)
`node demo/papeleta.js ../docs/elecciones26` genera la papeleta y el visor en espera. La papeleta arma el correo VOTO26 y cada persona lo envía. Al cerrar, `node demo/visor.js votos.json ../docs/elecciones26/resultados/index.html` publica los ganadores.
