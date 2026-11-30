// Datos inventados para el modo demo (sin API configurada). No son datos reales.
window.DEMO = (() => {
  const C = (categoria, grupo, tipo, p26, p27) => ({ categoria, grupo, tipo, ppto_2026: p26, ppto_2027: p27 ?? p26 });
  const categorias = [
    C('Sueldo A', 'Ingresos', 'ingreso', 3500000), C('Sueldo B', 'Ingresos', 'ingreso', 900000), C('Otros ingresos', 'Ingresos', 'ingreso', 0),
    C('Dividendo', 'Hogar', 'mensual', 900000), C('Luz', 'Hogar', 'mensual', 80000), C('Agua', 'Hogar', 'mensual', 60000),
    C('Gas', 'Hogar', 'mensual', 60000), C('Internet', 'Hogar', 'mensual', 40000), C('Suscripciones', 'Hogar', 'mensual', 70000),
    C('Casa + Familia', 'Hogar', 'mensual', 120000), C('Supermercado y Feria', 'Alimentación', 'mensual', 900000),
    C('Salidas + Comidas', 'Alimentación', 'mensual', 180000), C('Bencina', 'Autos', 'mensual', 200000),
    C('Autopistas', 'Autos', 'mensual', 70000), C('Estacionamientos + Giros', 'Autos', 'mensual', 60000),
    C('Colegio', 'Hijas', 'mensual', 1000000), C('Extras hijas', 'Hijas', 'mensual', 60000), C('Mascotas', 'Familia', 'mensual', 40000),
    C('Salud', 'Salud', 'mensual', 100000), C('Comisiones Banco', 'Banco', 'mensual', 12000),
    C('Ropa', 'Familia', 'anual', 2000000), C('Regalos y cumpleaños', 'Familia', 'anual', 1500000), C('Vacaciones', 'Familia', 'anual', 5000000),
    C('Arreglos casa', 'Hogar', 'anual', 1000000), C('APV', 'Ahorro e inversión', 'ahorro', 3000000),
    C('Reembolsable trabajo', 'Fuera del P&L', 'fuera', 0), C('Reembolsable personal', 'Fuera del P&L', 'fuera', 0),
    C('Mesada Zuk', 'Zuk y Fren', 'mensual', 300000), C('Mesada Fren', 'Zuk y Fren', 'mensual', 300000),
    C('Movimiento interno', 'Fuera del P&L', 'fuera', 0), C('Por clasificar', 'Por clasificar', 'fuera', 0),
  ];
  const comercios = [
    ['LIDER', 'Supermercado y Feria', 15000, 120000, 9], ['JUMBO', 'Supermercado y Feria', 8000, 90000, 5], ['MERPAGO*VERDULERIA', 'Supermercado y Feria', 5000, 30000, 8],
    ['COPEC', 'Bencina', 25000, 60000, 4], ['ESTACIONAMIENTO MALL', 'Estacionamientos + Giros', 800, 3500, 10], ['STARBUCKS', 'Salidas + Comidas', 3500, 9000, 4],
    ['SUSHI LOCAL', 'Salidas + Comidas', 18000, 45000, 2], ['FARMACIA', 'Salud', 5000, 40000, 3], ['SODIMAC', 'Casa + Familia', 6000, 60000, 2],
    ['NETFLIX', 'Suscripciones', 12000, 12000, 1], ['SPOTIFY', 'Suscripciones', 8000, 8000, 1], ['PET SHOP', 'Mascotas', 20000, 45000, 1],
    ['MERPAGO*TIENDA NUEVA', 'Por clasificar', 9000, 35000, 2], ['SOFTWARE TRABAJO INC', 'Reembolsable trabajo', 30000, 90000, 1],
  ];
  const fijos = [['PAC DIVIDENDO', 'Dividendo', 900000, 5], ['ENEL', 'Luz', 76000, 12], ['AGUAS', 'Agua', 52000, 14], ['METROGAS', 'Gas', 48000, 15],
    ['INTERNET HOGAR', 'Internet', 39990, 8], ['COLEGIO', 'Colegio', 1000000, 5], ['AUTOPISTA', 'Autopistas', 54000, 20], ['COMISION MANTENCION', 'Comisiones Banco', 9500, 26]];
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const movimientos = [];
  const hoy = new Date();
  const anio = hoy.getFullYear();
  let n = 0;
  for (let mes = 0; mes <= hoy.getMonth(); mes++) {
    const dias = mes === hoy.getMonth() ? hoy.getDate() : 28;
    const f = d => `${anio}-${String(mes + 1).padStart(2, '0')}-${String(Math.min(d, dias)).padStart(2, '0')}`;
    const add = (o) => movimientos.push(Object.assign({ id: 'd' + (n++), medio: 'Cta bipersonal', fuente: 'correo', estado: 'confirmado', pagado_por: '', traspaso: '', nota: '', comercio: '' }, o));
    add({ fecha: f(1), descripcion: 'Sueldo A', monto: 3500000, tipo: 'abono', categoria: 'Sueldo A' });
    add({ fecha: f(2), descripcion: 'Sueldo B', monto: 900000, tipo: 'abono', categoria: 'Sueldo B' });
    fijos.forEach(([d, c, m, dia]) => dia <= dias && add({ fecha: f(dia), descripcion: d, comercio: d, monto: m, tipo: 'cargo', categoria: c }));
    comercios.forEach(([d, c, a, b, veces]) => {
      for (let i = 0; i < veces; i++) {
        const dia = 1 + Math.floor(rnd() * dias);
        const reciente = mes === hoy.getMonth() && dia > dias - 6;
        add({ fecha: f(dia), descripcion: d.replace('MERPAGO*', '').toLowerCase().replace(/(^|\s)\S/g, x => x.toUpperCase()), comercio: d,
          monto: Math.round((a + rnd() * (b - a)) / 10) * 10, tipo: 'cargo', categoria: c, medio: rnd() > .75 ? 'TC 0000' : 'Cta bipersonal',
          estado: c === 'Por clasificar' ? 'pendiente' : reciente ? 'auto' : 'confirmado' });
        const ult = movimientos[movimientos.length - 1];
        ult.hora = `${String(8 + Math.floor(rnd() * 14)).padStart(2, '0')}:${String(Math.floor(rnd() * 60)).padStart(2, '0')}`;
        ult.aviso = `se ha realizado una compra por ${'$' + ult.monto.toLocaleString('es-CL')} con ${ult.medio === 'TC 0000' ? 'Tarjeta de Crédito ****0000' : 'cargo a Cuenta ****0000'} en ${d} el ${ult.fecha.slice(8, 10)}/${ult.fecha.slice(5, 7)}/${ult.fecha.slice(0, 4)} ${ult.hora}.`;
      }
    });
    if (mes % 3 === 1) add({ fecha: f(18), descripcion: 'Regalo cumpleaños', monto: 85000, tipo: 'cargo', categoria: 'Regalos y cumpleaños' });
    if (mes === 1) add({ fecha: f(10), descripcion: 'Viaje verano', monto: 3200000, tipo: 'cargo', categoria: 'Vacaciones' });
    add({ fecha: f(16), descripcion: 'Aporte APV', monto: 250000, tipo: 'cargo', categoria: 'APV' });
    add({ fecha: f(9), descripcion: 'Zapatillas Zuk', monto: 54990, tipo: 'cargo', categoria: 'Mesada Zuk' });
    add({ fecha: f(21), descripcion: 'Peluquería Zuk', monto: 18990, tipo: 'cargo', categoria: 'Mesada Zuk' });
    if (mes > 0) {
      const ant = `${anio}-${String(mes).padStart(2, '0')}`;
      add({ fecha: f(2), descripcion: `Transferencia Zuk por ${['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'][mes - 1]} menos gastos`, monto: 300000 - 54990 - 18990, tipo: 'cargo', categoria: 'Mesada Zuk', periodo: ant });
      add({ fecha: f(2), descripcion: 'Transferencia Fren por mes anterior', monto: 300000, tipo: 'cargo', categoria: 'Mesada Fren', periodo: ant });
    }
    if (mes === hoy.getMonth()) {
      add({ fecha: f(Math.max(1, dias - 2)), descripcion: 'Pediatra (pagado desde cuenta personal)', monto: 45000, tipo: 'cargo', categoria: 'Salud', fuente: 'manual', pagado_por: 'Fren', traspaso: 'pendiente', medio: 'Cta personal Fren' });
    }
  }
  const ahorro = [
    { item: 'Depósito a plazo vacaciones', tipo: 'Depósito a plazo', institucion: 'Banco', monto: 8000000, actualizado: hoy.toISOString(), nota: '' },
    { item: 'Fondo universitario', tipo: 'Depósito a plazo', institucion: 'Banco', monto: 3500000, actualizado: hoy.toISOString(), nota: '' },
    { item: 'APV', tipo: 'APV', institucion: 'AFP / AGF', monto: 12000000, actualizado: hoy.toISOString(), nota: '' },
    { item: 'Disponible cuenta corriente', tipo: 'Cuenta corriente', institucion: 'Banco', monto: 2400000, actualizado: hoy.toISOString(), nota: '' },
  ];
  const fuentes = [
    { anio: String(anio), fuente: 'Retiros empresa', recibido: 30000000, pendiente: 5000000, nota: '' },
    { anio: String(anio), fuente: 'Bono anual', recibido: 4000000, pendiente: 0, nota: '' },
    { anio: String(anio), fuente: 'Devolución impuestos', recibido: 900000, pendiente: 0, nota: '' },
  ];
  return { categorias, movimientos, ahorro, fuentes, config: { ULTIMA_SINCRONIZACION: hoy.toISOString() } };
})();
