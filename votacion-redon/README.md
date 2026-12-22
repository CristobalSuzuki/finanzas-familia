# Elecciones REDON

Votación al mejor compañero de cada mesa (Iansa, Kunstmann, Gato, Orwell) y al mejor compañero de todo REDON.
Corre completa en Google Apps Script con una planilla propia. No comparte nada con Finanzas Familia.

## Reglas
- Cada persona entra con su cuenta de Google de REDON, se registra con su nombre y su mesa, y tiene dos votos: su mesa y el general.
- Cada voto exige un porqué (mínimo 15 caracteres). Nadie puede votar por sí mismo, votar dos veces ni cambiar un voto emitido.
- Los resultados se ven al cerrar. Antes, el visor muestra solo la participación.
- Los motivos se publican sin el nombre de quien votó. La planilla tampoco guarda quién votó por quién, aunque alguien con permiso de edición podría deducirlo mirando el historial de versiones: comparte la planilla con la menor cantidad de gente posible.

## Instalación (unos 10 minutos)
Hazlo con una cuenta de Google Workspace de REDON.

1. Crea una planilla nueva en https://sheets.new y abre **Extensiones > Apps Script**.
2. Pega `Code.gs` en `Código.gs`. Crea un archivo **HTML** llamado `Index` y pega `Index.html`.
3. En **Configuración del proyecto**, activa "Mostrar el archivo de manifiesto appsscript.json" y pega `appsscript.json`.
4. Ejecuta la función `instalar` y acepta los permisos. Recarga la planilla: aparece el menú **Votación**.
5. Recomendado: en la pestaña `Personas`, pega **Correo, Nombre y Mesa** de todo el equipo. Así todos aparecen en la papeleta desde el primer minuto. Deja vacías las otras columnas. Si no lo haces, solo se puede votar por quienes ya se registraron.
6. **Implementar > Nueva implementación > Aplicación web**. Ejecutar como: **Yo**. Acceso: **Cualquier persona de REDON** (tu organización). Comparte la URL que termina en `/exec`.

No uses "Cualquier persona": Google no entrega el correo y la página rechazará a todos.

## El día de la votación
Desde el menú **Votación** de la planilla:
- **Abrir votación**: antes de eso solo se puede registrar.
- **Cerrar y publicar resultados**.
- **Mostrar u ocultar resultados en vivo**: si prefieres ver los votos mientras llegan.
- **Borrar todos los votos…**: úsalo después de probar. No se puede deshacer desde el menú.

Para proyectar el visor, agrega `#resultados` al final de la URL. Se actualiza solo cada 15 segundos.

## Demo y pruebas
```
node demo/construir.js demo.html   # abre demo.html en el navegador; datos inventados
node demo/pruebas.js
```
