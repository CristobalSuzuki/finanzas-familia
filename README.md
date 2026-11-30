# Finanzas Familia

Control de gastos familiar: P&L mensual y anual, presupuesto, traspasos entre cuentas y ahorro.
Costo: $0 (GitHub Pages + Google Sheets + Google Apps Script).

```
docs/          Web (GitHub Pages). Solo código, sin datos.
apps-script/   Backend: se pega en la Google Sheet (Extensiones > Apps Script).
```

Los datos viven solo en la Google Sheet privada. Este repositorio no contiene movimientos, montos ni números de cuenta.

## Cómo funciona

- Cada hora, Apps Script lee los avisos del banco en Gmail (cargos en cuenta, compras con tarjeta, devoluciones, transferencias) y agrega cada movimiento con una categoría sugerida.
- La web muestra lo que falta revisar. Confirmas o corriges con un toque. Si marcas "Recordar", ese comercio queda como regla para la próxima vez.
- Lo que no llega por correo (PAC, comisiones, transferencias recibidas) se agrega pegando la cartola del banco. Los duplicados se omiten.
- Un gasto familiar pagado desde una cuenta personal se agrega con "¿Desde qué cuenta se pagó?". Queda en el P&L y como traspaso pendiente.
- Los gastos de REDON o personales pagados con la cuenta familiar van a categorías "Reembolsable …". Quedan fuera del P&L y aparecen en Traspasos.

## Instalación (una vez, ~30 min)

### 1. Planilla
1. Sube `Finanzas_Familia_inicial.xlsx` a Google Drive. El archivo se genera aparte y no está en este repo.
2. Ábrelo y usa **Archivo > Guardar como Hojas de cálculo de Google**. Trabaja con esa copia y borra el .xlsx.
3. En la copia: **Extensiones > Apps Script**.
   - Pega `apps-script/Code.gs` en `Código.gs`.
   - En **Configuración del proyecto**, activa "Mostrar el archivo de manifiesto appsscript.json" y pega `apps-script/appsscript.json`.
4. En **Configuración del proyecto > Propiedades del script**, agrega:
   | Propiedad | Valor |
   |---|---|
   | `ALLOWED_EMAILS` | los dos correos que pueden entrar, separados por coma |
   | `CUENTA` | número de la cuenta familiar como sale en los comprobantes |
   | `CUENTA_SUFIJO` | últimos 4 dígitos de esa cuenta en los avisos |
   | `TARJETAS` | últimos 4 dígitos de las tarjetas a importar |
   | `CLIENT_ID` | (paso 2) |
5. Ejecuta la función `instalar` y acepta los permisos. Crea el disparador horario y la etiqueta de Gmail `finanzas-importado`.
6. Ejecuta `cruzarHistorico`. Recorre los avisos del banco del año y completa en cada movimiento ya registrado la fecha, la hora, el comercio exacto y el texto del aviso. Toma unos 5 minutos por tanda; si el registro dice que no terminó, ejecútalo de nuevo y seguirá donde quedó. Los avisos que no calzan con ningún movimiento quedan en la pestaña `AvisosSinCalce`.

### 2. Inicio de sesión con Google (ID de cliente)
1. Entra a https://console.cloud.google.com, crea un proyecto "Finanzas Familia".
2. **APIs y servicios > Pantalla de consentimiento de OAuth**: tipo *Externo*, en modo *Prueba*. Agrega los dos correos como usuarios de prueba.
3. **Credenciales > Crear credenciales > ID de cliente de OAuth > Aplicación web**.
   - Orígenes autorizados de JavaScript: `https://TU-USUARIO.github.io` y `http://localhost:5317`.
4. Copia el ID de cliente. Pégalo en la propiedad `CLIENT_ID` del script y en `docs/config.js`.

### 3. Publicar el backend
En Apps Script: **Implementar > Nueva implementación > Aplicación web**.
- Ejecutar como: **Yo**
- Quién tiene acceso: **Cualquier persona**. La API rechaza a quien no esté en `ALLOWED_EMAILS`.

Copia la URL que termina en `/exec` y pégala en `API_URL` en `docs/config.js`.
Si cambias el código después: **Implementar > Gestionar implementaciones > Editar > Nueva versión**. Así la URL no cambia.

### 4. Publicar la web
En GitHub: **Settings > Pages > Deploy from a branch > `main` / `/docs`**.
Queda en `https://TU-USUARIO.github.io/finanzas-familia/`. En el celular: Compartir > Agregar a inicio.

## Uso diario
- **Mes**: resultado, gasto vs presupuesto por grupo y aviso de lo que falta revisar.
- **Movimientos**: buscar, filtrar, corregir categoría, "Confirmar sugerencias".
- **Año**: P&L por mes y los ítems anuales (hecho y pendiente).
- **Traspasos**: lo que la familia debe a cuentas personales y lo que REDON o los gastos personales deben a la familia.
- **Ahorro**: dónde está la plata y la capacidad de ahorro.
- **Presupuesto**: editar los montos 2026/2027/2028.

Para editar reglas a mano, usa la pestaña `Reglas` de la planilla. Son expresiones regulares sobre el texto en minúsculas y sin tildes, y la primera que calza gana. Después ejecuta `reclasificarTodo`.

## Probar local
```
python3 -m http.server 5317 --directory docs
```
Con `API_URL` vacío, la web abre en modo demo con datos inventados.
