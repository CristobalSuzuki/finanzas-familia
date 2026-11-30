/* Finanzas Familia — frontend sin dependencias. */
(() => {
  'use strict';

  const CFG = Object.assign({ API_URL: '', CLIENT_ID: '', PERSONAS: ['Zuk', 'Fren'], MEDIOS: ['Cta bipersonal', 'TC 4391'] }, window.CONFIG || {});
  const DEMO = !CFG.API_URL;
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const MES_C = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  const GASTO = new Set(['mensual', 'anual']);

  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtCLP = new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 });
  const clp = n => fmtCLP.format(Math.round(n || 0));
  const clpK = n => {
    const a = Math.abs(n);
    if (a >= 1e6) return (n < 0 ? '-' : '') + '$' + (a / 1e6).toLocaleString('es-CL', { maximumFractionDigits: 1 }) + 'M';
    if (a >= 1e3) return (n < 0 ? '-' : '') + '$' + Math.round(a / 1e3) + 'k';
    return clp(n);
  };
  const hoy = new Date();

  const S = {
    user: null, token: null, cats: [], catMap: {}, movs: [], ahorro: [], fuentes: [], config: {},
    year: hoy.getFullYear(), month: hoy.getMonth(), view: 'resumen',
    f: { q: '', cat: '', estado: '', medio: '', todo: false },
    pptoYear: hoy.getFullYear(),
  };

  /* ───────────── API ───────────── */

  async function api(action, payload = {}) {
    if (DEMO) return demoApi(action, payload);
    await asegurarToken();
    const res = await fetch(CFG.API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(Object.assign({ action, token: S.token }, payload)),
    });
    const j = await res.json();
    if (!j.ok) {
      if (/sesi[óo]n|token|autorizado/i.test(j.error)) { cerrarSesion(j.error); }
      throw new Error(j.error);
    }
    return j.data;
  }

  function demoApi(action, p) {
    const D = window.DEMO;
    const find = id => D.movimientos.find(m => m.id === id);
    switch (action) {
      case 'inicio': return { categorias: D.categorias, ahorro: D.ahorro, fuentes: D.fuentes, config: D.config };
      case 'movimientos': return D.movimientos.filter(m => m.fecha.startsWith(String(p.anio)));
      case 'actualizar': {
        const m = Object.assign(find(p.id), p.cambios);
        if (p.cambios.categoria) m.estado = 'confirmado';
        let n = 0;
        if (p.recordar && p.cambios.categoria) D.movimientos.forEach(x => {
          if (x.estado !== 'confirmado' && (x.comercio || x.descripcion) === (m.comercio || m.descripcion)) { x.categoria = p.cambios.categoria; x.estado = 'auto'; n++; }
        });
        return { movimiento: m, reclasificados: n };
      }
      case 'confirmar': p.ids.forEach(id => { find(id).estado = 'confirmado'; }); return {};
      case 'traspasar': p.ids.forEach(id => { find(id).traspaso = 'hecho'; }); return {};
      case 'agregar': { const m = Object.assign({ id: 'd' + Date.now(), fuente: 'manual', estado: 'confirmado', comercio: '', traspaso: p.movimiento.pagado_por ? 'pendiente' : '' }, p.movimiento); D.movimientos.push(m); return m; }
      case 'eliminar': D.movimientos.splice(D.movimientos.indexOf(find(p.id)), 1); return {};
      case 'presupuesto': { const c = D.categorias.find(x => x.categoria === p.categoria); c['ppto_' + p.anio] = p.monto; return {}; }
      case 'ahorro': D.ahorro = p.items; return {};
      case 'fuentes': D.fuentes = D.fuentes.filter(f => f.anio !== String(p.anio)).concat(p.items.map(x => Object.assign({ anio: String(p.anio) }, x))); return {};
      case 'importarCartola': return { importados: 0, omitidos: 0, demo: true };
      case 'sincronizar': return { importados: 0 };
      default: return {};
    }
  }

  /* ───────────── sesión Google ───────────── */

  let esperaToken = null;

  function decodificar(jwt) {
    try { return JSON.parse(decodeURIComponent(escape(atob(jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))))); } catch (e) { return null; }
  }

  function onCredencial(r) {
    const info = decodificar(r.credential);
    if (!info) return;
    S.token = r.credential;
    S.user = { email: info.email, nombre: info.given_name || info.name || info.email, exp: info.exp };
    try { localStorage.setItem('ff_token', r.credential); } catch (e) { /* sin storage */ }
    if (esperaToken) { esperaToken(); esperaToken = null; return; }
    arrancar();
  }

  function asegurarToken() {
    if (S.user && S.user.exp * 1000 - Date.now() > 60000) return Promise.resolve();
    return new Promise((ok, mal) => {
      esperaToken = ok;
      google.accounts.id.prompt(n => {
        if (n.isNotDisplayed && n.isNotDisplayed() || n.isSkippedMoment && n.isSkippedMoment()) { esperaToken = null; cerrarSesion('Tu sesión venció. Entra de nuevo.'); mal(new Error('Sesión vencida')); }
      });
    });
  }

  function cerrarSesion(msg) {
    try { localStorage.removeItem('ff_token'); } catch (e) { /* */ }
    S.token = null; S.user = null;
    $('#app').hidden = true; $('#login').hidden = false;
    $('#login-msg').textContent = msg || '';
  }

  window.gsiReady = () => {
    if (DEMO) return;
    google.accounts.id.initialize({ client_id: CFG.CLIENT_ID, callback: onCredencial, auto_select: true, use_fedcm_for_prompt: true });
    google.accounts.id.renderButton($('#gbtn'), { theme: 'outline', size: 'large', shape: 'pill', text: 'signin_with', locale: 'es' });
    let guardado = null;
    try { guardado = localStorage.getItem('ff_token'); } catch (e) { /* */ }
    const info = guardado && decodificar(guardado);
    if (info && info.exp * 1000 - Date.now() > 120000) { onCredencial({ credential: guardado }); return; }
    $('#login').hidden = false;
    google.accounts.id.prompt();
  };

  /* ───────────── carga ───────────── */

  async function arrancar() {
    $('#login').hidden = true;
    $('#app').hidden = false;
    $('#user').textContent = (S.user.nombre || '?').slice(0, 1).toUpperCase();
    $('#user').title = S.user.email;
    $('#view').innerHTML = '<div class="empty">Cargando…</div>';
    try {
      const ini = await api('inicio');
      S.cats = ini.categorias.filter(c => c.categoria);
      S.catMap = Object.fromEntries(S.cats.map(c => [c.categoria, c]));
      S.ahorro = ini.ahorro || [];
      S.fuentes = (ini.fuentes || []).map(f => Object.assign(f, { anio: String(f.anio), recibido: Number(f.recibido) || 0, pendiente: Number(f.pendiente) || 0 }));
      S.config = ini.config || {};
      await cargarAnio(S.year);
      render();
    } catch (e) {
      $('#view').innerHTML = `<div class="empty">No pude cargar los datos.<br><span class="small">${esc(e.message)}</span></div>`;
    }
  }

  const cargados = {};
  async function cargarAnio(y) {
    if (cargados[y]) return;
    const movs = await api('movimientos', { anio: y });
    movs.forEach(m => { m.monto = Number(m.monto) || 0; m.fecha = String(m.fecha).slice(0, 10); m.periodo = String(m.periodo || '').slice(0, 7); });
    const ids = new Set(movs.map(m => m.id));
    S.movs = S.movs.filter(m => !ids.has(m.id) && !m.fecha.startsWith(String(y))).concat(movs);
    cargados[y] = true;
  }

  /* ───────────── cálculos ───────────── */

  const tipoCat = c => (S.catMap[c] || {}).tipo || 'fuera';
  const grupoCat = c => (S.catMap[c] || {}).grupo || 'Por clasificar';
  const ppto = (c, y) => Number((S.catMap[c] || {})['ppto_' + y]) || 0;
  const mesDe = x => (x.periodo || x.fecha).slice(0, 7);
  const delMes = (y, m) => S.movs.filter(x => mesDe(x) === `${y}-${String(m + 1).padStart(2, '0')}`);
  const delAnio = y => S.movs.filter(x => mesDe(x).startsWith(String(y)));

  /** Neto por categoría: gastos suman cargos y restan abonos; ingresos al revés. */
  function netos(movs) {
    const r = {};
    movs.forEach(m => {
      const t = tipoCat(m.categoria);
      const s = t === 'ingreso' ? (m.tipo === 'abono' ? 1 : -1) : (m.tipo === 'cargo' ? 1 : -1);
      r[m.categoria] = (r[m.categoria] || 0) + s * m.monto;
    });
    return r;
  }

  function totales(movs) {
    const n = netos(movs);
    const t = { ingresos: 0, gastos: 0, mensual: 0, anual: 0, ahorro: 0, fuera: 0 };
    Object.entries(n).forEach(([c, v]) => {
      const tp = tipoCat(c);
      if (tp === 'ingreso') t.ingresos += v;
      else if (tp === 'mensual') { t.gastos += v; t.mensual += v; }
      else if (tp === 'anual') { t.gastos += v; t.anual += v; }
      else if (tp === 'ahorro') t.ahorro += v;
      else t.fuera += v;
    });
    t.resultado = t.ingresos - t.gastos - t.ahorro;
    return { n, t };
  }

  const pptoMensual = y => S.cats.filter(c => c.tipo === 'mensual').reduce((a, c) => a + ppto(c.categoria, y), 0);
  const porRevisar = () => S.movs.filter(m => m.estado !== 'confirmado' && m.fecha.startsWith(String(S.year)));

  function grupos(tipos) {
    const g = {};
    S.cats.filter(c => tipos.has(c.tipo)).forEach(c => { (g[c.grupo] = g[c.grupo] || []).push(c.categoria); });
    return g;
  }

  /* ───────────── render ───────────── */

  function render() {
    $('#period-label').textContent = S.view === 'anio' || S.view === 'presupuesto' || S.view === 'ahorro' || S.view === 'traspasos' ? String(S.year) : `${MESES[S.month]} ${S.year}`;
    $$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.view === S.view));
    const pend = porRevisar().length;
    $('#badge').hidden = !pend; $('#badge').textContent = pend > 99 ? '99+' : pend;
    const ult = S.config.ULTIMA_SINCRONIZACION;
    $('#sync-state').textContent = DEMO ? 'modo demo' : ult ? 'correos ' + hace(ult) : '';
    const v = $('#view');
    v.innerHTML = VISTAS[S.view]();
    v.style.animation = 'none'; void v.offsetWidth; v.style.animation = '';
    (BIND[S.view] || (() => {}))(v);
  }

  function hace(iso) {
    const min = Math.round((Date.now() - new Date(iso)) / 60000);
    if (min < 2) return 'recién';
    if (min < 60) return `hace ${min} min`;
    if (min < 1440) return `hace ${Math.round(min / 60)} h`;
    return `hace ${Math.round(min / 1440)} d`;
  }

  function barra(real, presupuesto) {
    if (!presupuesto) return `<div class="bar none"><span style="width:${real > 0 ? 100 : 0}%"></span></div>`;
    const p = Math.max(0, Math.min(100, real / presupuesto * 100));
    return `<div class="bar ${real > presupuesto ? 'over' : ''}"><span style="width:${p}%"></span></div>`;
  }

  function filaPpto(cat, real, presu, extra = '') {
    const dif = presu ? presu - real : 0;
    const of = presu ? `de ${clpK(presu)} · ${dif >= 0 ? 'quedan ' + clpK(dif) : '<span class="neg">+' + clpK(-dif) + '</span>'}` : 'sin presupuesto';
    return `<button class="brow" data-goto-cat="${esc(cat)}">
      <span class="name">${esc(cat)}</span><span class="amt num">${clp(real)}</span>
      ${barra(real, presu)}
      <span class="of">${of}</span><span class="of">${extra}</span>
    </button>`;
  }

  const VISTAS = {};
  const BIND = {};

  /* — Mes — */
  VISTAS.resumen = () => {
    const movs = delMes(S.year, S.month);
    const { n, t } = totales(movs);
    const pm = pptoMensual(S.year);
    const ingP = S.cats.filter(c => c.tipo === 'ingreso').reduce((a, c) => a + ppto(c.categoria, S.year), 0);
    const pend = movs.filter(m => m.estado !== 'confirmado').length;
    const g = grupos(new Set(['mensual']));
    const anuales = S.cats.filter(c => c.tipo === 'anual' && n[c.categoria]);
    const debe = S.movs.filter(m => m.pagado_por && m.traspaso === 'pendiente').reduce((a, m) => a + m.monto, 0);
    const deben = S.movs.filter(m => /^Reembolsable/.test(m.categoria) && m.traspaso !== 'hecho' && m.fecha.startsWith(String(S.year))).reduce((a, m) => a + (m.tipo === 'cargo' ? m.monto : -m.monto), 0);

    return `
    ${DEMO ? '<div class="banner demo"><span>Estás viendo <b>datos inventados</b>. Configura <code>config.js</code> para conectar la planilla real.</span></div><div style="height:12px"></div>' : ''}
    ${pend ? `<div class="banner"><span><b>${pend}</b> movimiento${pend > 1 ? 's' : ''} de ${MESES[S.month]} por revisar. El sistema propuso la categoría; solo confirma o corrige.</span><button class="btn" data-go="revisar">Revisar</button></div><div style="height:12px"></div>` : ''}
    <section class="kpis">
      <div class="card kpi hero"><div class="label">Resultado del mes</div><div class="value num">${clp(t.resultado)}</div><div class="sub">ingresos − gastos − ahorro</div></div>
      <div class="card kpi"><div class="label">Gastos del mes</div><div class="value num">${clp(t.mensual)}</div><div class="sub">${pm ? (t.mensual <= pm ? `${Math.round(t.mensual / pm * 100)}% del presupuesto (${clpK(pm)})` : `<span class="neg">${clpK(t.mensual - pm)} sobre presupuesto</span>`) : ''}</div></div>
      <div class="card kpi"><div class="label">Ingresos</div><div class="value num">${clp(t.ingresos)}</div><div class="sub">${ingP ? 'esperado ' + clpK(ingP) : ''}</div></div>
      <div class="card kpi"><div class="label">Gastos anuales y ahorro</div><div class="value num">${clp(t.anual + t.ahorro)}</div><div class="sub">anuales ${clpK(t.anual)} · ahorro ${clpK(t.ahorro)}</div></div>
    </section>
    <div style="height:16px"></div>
    <section class="two">
      <div class="card">
        <div class="card-head"><h2>Gasto mensual vs presupuesto</h2><span class="muted small">toca una fila para ver el detalle</span></div>
        ${Object.entries(g).map(([gr, cats]) => {
          const real = cats.reduce((a, c) => a + (n[c] || 0), 0);
          const pr = cats.reduce((a, c) => a + ppto(c, S.year), 0);
          return `<div class="group"><div class="group-head"><span>${esc(gr)}</span><span class="num">${clpK(real)} / ${clpK(pr)}</span></div>
            ${cats.map(c => filaPpto(c, n[c] || 0, ppto(c, S.year))).join('')}</div>`;
        }).join('')}
      </div>
      <div class="grid">
        <div class="card">
          <div class="card-head"><h2>Gastos anuales este mes</h2></div>
          ${anuales.length ? anuales.map(c => {
            const ytd = netos(delAnio(S.year).filter(m => m.categoria === c.categoria))[c.categoria] || 0;
            return filaPpto(c.categoria, n[c.categoria], 0, `año: ${clpK(ytd)} de ${clpK(ppto(c.categoria, S.year))}`);
          }).join('') : '<p class="muted small">Sin gastos anuales este mes.</p>'}
        </div>
        ${bloqueMesadas(movs)}
        <div class="card">
          <div class="card-head"><h2>Traspasos</h2><button class="btn ghost" data-go="traspasos">Ver</button></div>
          <div class="sav"><span>La familia debe a cuentas personales</span><span class="num">${clp(debe)}</span></div>
          <div class="sav"><span>REDON / personal pagado con la cuenta familiar</span><span class="num">${clp(deben)}</span></div>
        </div>
        ${n['Por clasificar'] ? `<div class="card"><div class="card-head"><h2>Sin categoría</h2></div><div class="sav"><span>Movimientos por clasificar</span><span class="num">${clp(n['Por clasificar'])}</span></div><button class="btn warm" data-go="sincat">Clasificar ahora</button></div>` : ''}
      </div>
    </section>`;
  };
  BIND.resumen = v => {
    $$('[data-goto-cat]', v).forEach(b => b.onclick = () => { Object.assign(S.f, { cat: b.dataset.gotoCat, estado: '', q: '', todo: false }); go('movimientos'); });
    $$('[data-go]', v).forEach(b => b.onclick = () => {
      const k = b.dataset.go;
      if (k === 'revisar') Object.assign(S.f, { estado: 'revisar', cat: '', q: '' });
      if (k === 'sincat') Object.assign(S.f, { estado: '', cat: 'Por clasificar', q: '' });
      go(k === 'traspasos' ? 'traspasos' : 'movimientos');
    });
  };

  /**
   * Mesada mensual de cada uno: presupuesto − gastos personales adelantados con la cuenta familiar
   * = lo que queda por transferir. La transferencia del mes se reconoce por su descripción.
   */
  const esTransferenciaMesada = m => /menos gastos|transferencia|traspaso|^transf|^(extras? )?\w+ por /i.test(m.descripcion || '') || /^TRANSF/.test(m.comercio || '');
  function bloqueMesadas(movs) {
    const filas = CFG.PERSONAS.map(p => {
      const cat = 'Mesada ' + p;
      if (!S.catMap[cat]) return '';
      const ms = movs.filter(m => m.categoria === cat);
      const tr = ms.filter(m => m.tipo === 'cargo' && esTransferenciaMesada(m));
      const transferido = tr.reduce((a, m) => a + m.monto, 0);
      const anticipos = ms.filter(m => !tr.includes(m)).reduce((a, m) => a + (m.tipo === 'cargo' ? m.monto : -m.monto), 0);
      const presu = ppto(cat, S.year);
      const falta = presu - anticipos - transferido;
      const estado = transferido ? (Math.abs(falta) < 1000 ? '<span class="pill ok">transferida ✓</span>' : `<span class="pill auto">${falta > 0 ? 'faltan ' + clpK(falta) : 'pasada ' + clpK(-falta)}</span>`)
        : `<span class="pill pendiente">por transferir ${clp(Math.max(0, falta))}</span>`;
      return `<div class="group"><div class="group-head"><span>${esc(p)}</span>${estado}</div>
        <div class="sav"><span>Presupuesto</span><span class="num">${clp(presu)}</span></div>
        <div class="sav"><button class="btn ghost" style="padding:0" data-goto-cat="${esc(cat)}">− Gastos adelantados (${ms.length - tr.length})</button><span class="num">${clp(anticipos)}</span></div>
        <div class="sav"><span>− Transferido</span><span class="num">${clp(transferido)}</span></div>
      </div>`;
    }).join('');
    return filas ? `<div class="card"><div class="card-head"><h2>Mesadas de ${MESES[S.month]}</h2></div>${filas}</div>` : '';
  }

  /* — Movimientos — */
  function filtrados() {
    const q = S.f.q.trim().toLowerCase();
    let lista = q || S.f.todo ? delAnio(S.year) : delMes(S.year, S.month);
    if (S.f.cat) lista = lista.filter(m => m.categoria === S.f.cat);
    if (S.f.medio) lista = lista.filter(m => m.medio === S.f.medio);
    if (S.f.estado === 'revisar') lista = lista.filter(m => m.estado !== 'confirmado');
    if (q) lista = lista.filter(m => `${m.descripcion} ${m.comercio} ${m.categoria} ${m.nota} ${m.monto} ${m.hora || ''} ${m.aviso || ''}`.toLowerCase().includes(q));
    return lista.sort((a, b) => b.fecha.localeCompare(a.fecha) || String(b.id).localeCompare(String(a.id)));
  }

  function opcionesCat(sel, incluirVacio) {
    const g = {};
    S.cats.forEach(c => (g[c.grupo] = g[c.grupo] || []).push(c.categoria));
    return (incluirVacio ? `<option value="">Todas las categorías</option>` : '') +
      Object.entries(g).map(([gr, cs]) => `<optgroup label="${esc(gr)}">${cs.map(c => `<option ${c === sel ? 'selected' : ''}>${esc(c)}</option>`).join('')}</optgroup>`).join('');
  }

  const medios = () => [...new Set(CFG.MEDIOS.concat(CFG.PERSONAS.map(p => 'Cta personal ' + p), ['Efectivo'], S.movs.map(m => m.medio).filter(Boolean)))];

  VISTAS.movimientos = () => {
    const lista = filtrados();
    const auto = lista.filter(m => m.estado === 'auto');
    const porDia = {};
    lista.forEach(m => (porDia[m.fecha] = porDia[m.fecha] || []).push(m));
    const totalCargo = lista.filter(m => m.tipo === 'cargo').reduce((a, m) => a + m.monto, 0);
    return `
    <div class="toolbar">
      <input type="search" id="f-q" placeholder="Buscar comercio, monto, nota…" value="${esc(S.f.q)}">
      <select id="f-cat">${opcionesCat(S.f.cat, true)}</select>
      <select id="f-medio"><option value="">Todos los medios</option>${medios().map(m => `<option ${m === S.f.medio ? 'selected' : ''}>${esc(m)}</option>`).join('')}</select>
    </div>
    <div class="toolbar">
      <div class="chips">
        <button class="chip ${S.f.estado === '' ? 'on' : ''}" data-estado="">Todos</button>
        <button class="chip ${S.f.estado === 'revisar' ? 'on' : ''}" data-estado="revisar">Por revisar</button>
        <button class="chip ${S.f.todo ? 'on' : ''}" data-todo>Todo ${S.year}</button>
      </div>
      <span style="flex:1"></span>
      <span class="muted small">${lista.length} mov. · cargos ${clp(totalCargo)}</span>
      ${auto.length ? `<button class="btn primary" id="confirm-all">Confirmar ${auto.length} sugerencia${auto.length > 1 ? 's' : ''}</button>` : ''}
    </div>
    ${lista.length ? Object.entries(porDia).map(([d, ms]) => {
      const dt = new Date(d + 'T12:00:00');
      return `<div class="day"><span>${dt.toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'short' })}</span><span class="num">${clp(ms.filter(m => m.tipo === 'cargo').reduce((a, m) => a + m.monto, 0))}</span></div>
        ${ms.map(txRow).join('')}`;
    }).join('') : '<div class="empty">No hay movimientos con estos filtros.</div>'}`;
  };

  function txRow(m) {
    const est = m.estado === 'confirmado' ? '' : m.estado === 'auto' ? '<span class="pill auto">sugerida</span>' : '<span class="pill pendiente">sin categoría</span>';
    const pp = (m.pagado_por ? `<span class="pill">pagó ${esc(m.pagado_por)}${m.traspaso === 'hecho' ? ' ✓' : ''}</span>` : '') +
      (m.periodo && m.periodo !== m.fecha.slice(0, 7) ? `<span class="pill">cuenta en ${MES_C[Number(m.periodo.slice(5, 7)) - 1]} ${m.periodo.slice(0, 4)}</span>` : '');
    return `<button class="tx ${m.tipo}" data-id="${esc(m.id)}">
      <span class="d">${esc(m.descripcion)}</span>
      <span class="m num">${m.tipo === 'abono' ? '+' : ''}${clp(m.monto)}</span>
      <span class="meta"><span class="pill ok" style="background:none;padding:0;color:var(--ink-2)">${esc(m.categoria)}</span>${est}${pp}${m.nota ? `<span>· ${esc(m.nota)}</span>` : ''}</span>
      <span class="meta" style="justify-content:flex-end">${esc(m.medio || '')}</span>
      ${m.comercio && m.comercio !== m.descripcion ? `<span class="meta bank" style="grid-column:1/-1">${m.hora ? `<b>${esc(m.hora)}</b>` : ''}<code>${esc(m.comercio)}</code></span>` : ''}
    </button>`;
  }

  BIND.movimientos = v => {
    const q = $('#f-q', v);
    let t;
    q.oninput = () => { clearTimeout(t); t = setTimeout(() => { S.f.q = q.value; render(); const n = $('#f-q'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 250); };
    $('#f-cat', v).onchange = e => { S.f.cat = e.target.value; render(); };
    $('#f-medio', v).onchange = e => { S.f.medio = e.target.value; render(); };
    $$('[data-estado]', v).forEach(b => b.onclick = () => { S.f.estado = b.dataset.estado; render(); });
    $('[data-todo]', v).onclick = () => { S.f.todo = !S.f.todo; render(); };
    $$('.tx', v).forEach(b => b.onclick = () => editar(b.dataset.id));
    const ca = $('#confirm-all', v);
    if (ca) ca.onclick = async () => {
      const ids = filtrados().filter(m => m.estado === 'auto').map(m => m.id);
      ca.disabled = true;
      try { await api('confirmar', { ids }); ids.forEach(id => { S.movs.find(m => m.id === id).estado = 'confirmado'; }); toast(`${ids.length} confirmados`); render(); }
      catch (e) { toast(e.message); ca.disabled = false; }
    };
  };

  /* — Editor de movimiento — */
  function editar(id) {
    const m = S.movs.find(x => x.id === id);
    if (!m) return;
    const sheet = $('#sheet');
    sheet.innerHTML = `<form method="dialog" class="sheet-body" id="ed">
      <div class="sheet-head">
        <div><div class="muted small">${esc(new Date(m.fecha + 'T12:00:00').toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' }))} · ${esc(m.medio || '')}</div>
          <div class="amount num">${m.tipo === 'abono' ? '+' : ''}${clp(m.monto)}</div>
          <div>${esc(m.descripcion)}</div></div>
        <button class="icon-btn" value="x" aria-label="Cerrar">✕</button>
      </div>
      ${bloqueBanco(m)}
      ${bloqueHistorial(m)}
      <label class="field"><span>Categoría</span><select name="categoria">${opcionesCat(m.categoria)}</select></label>
      <label class="check"><input type="checkbox" name="recordar" ${m.estado !== 'confirmado' ? 'checked' : ''}> Recordar: “${esc((m.comercio || m.descripcion).slice(0, 40))}” siempre va a esta categoría</label>
      <div class="row2">
        <label class="field"><span>Pagado desde cuenta personal de</span><select name="pagado_por"><option value="">— cuenta familiar —</option>${CFG.PERSONAS.map(p => `<option ${p === m.pagado_por ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select></label>
        <label class="field"><span>Traspaso</span><select name="traspaso"><option value="">—</option><option value="pendiente" ${m.traspaso === 'pendiente' ? 'selected' : ''}>Pendiente</option><option value="hecho" ${m.traspaso === 'hecho' ? 'selected' : ''}>Hecho</option></select></label>
      </div>
      <div class="row2">
        <label class="field"><span>Nota</span><input name="nota" value="${esc(m.nota)}" placeholder="ej. regalo cumpleaños Ema"></label>
        <label class="field"><span>Corresponde al mes</span><input type="month" name="periodo" value="${esc(m.periodo || m.fecha.slice(0, 7))}"></label>
      </div>
      <div class="actions">
        ${m.fuente === 'manual' ? '<button class="btn ghost" type="button" id="ed-del">Eliminar</button>' : ''}
        <span style="flex:1"></span>
        <button class="btn" value="x">Cancelar</button>
        <button class="btn primary" value="ok" id="ed-ok">Guardar</button>
      </div>
    </form>`;
    sheet.showModal();
    const form = $('#ed');
    form.pagado_por.onchange = () => { if (form.pagado_por.value && !form.traspaso.value) form.traspaso.value = 'pendiente'; };
    form.categoria.onchange = () => { if (/^Reembolsable/.test(form.categoria.value) && !form.traspaso.value) form.traspaso.value = 'pendiente'; };
    const del = $('#ed-del');
    if (del) del.onclick = async () => {
      if (!confirm('¿Eliminar este movimiento ingresado a mano?')) return;
      try { await api('eliminar', { id }); S.movs = S.movs.filter(x => x.id !== id); sheet.close(); toast('Eliminado'); render(); } catch (e) { toast(e.message); }
    };
    sheet.onclose = async () => {
      if (sheet.returnValue !== 'ok') return;
      const per = form.periodo.value && form.periodo.value !== m.fecha.slice(0, 7) ? form.periodo.value : '';
      const cambios = { categoria: form.categoria.value, nota: form.nota.value, pagado_por: form.pagado_por.value, traspaso: form.traspaso.value, periodo: per };
      const recordar = form.recordar.checked && cambios.categoria !== 'Por clasificar';
      const antes = Object.assign({}, m);
      Object.assign(m, cambios, { estado: 'confirmado' });
      render();
      try {
        const r = await api('actualizar', { id, cambios, recordar });
        if (r.reclasificados) {
          // las demás filas cambiaron en el servidor: recargar el año
          cargados[S.year] = false; await cargarAnio(S.year); render();
          toast(`Guardado · ${r.reclasificados} movimiento${r.reclasificados > 1 ? 's' : ''} más reclasificado${r.reclasificados > 1 ? 's' : ''}`);
        } else toast('Guardado');
      } catch (e) { Object.assign(m, antes); render(); toast('No se guardó: ' + e.message); }
    };
  }

  function fechaLarga(f) {
    const t = new Date(f + 'T12:00:00').toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    return t.charAt(0).toUpperCase() + t.slice(1);
  }

  /** Cómo lo informó el banco: fecha, hora y comercio exactos, más el texto del aviso. */
  function bloqueBanco(m) {
    if (!m.ref && !m.aviso && !(m.comercio && m.fuente !== 'manual')) {
      return `<div class="bankbox none"><div class="bk-h">Aviso del banco</div><div class="muted small">Sin aviso. ${m.fuente === 'manual' ? 'Se ingresó a mano.' : 'Se registró desde la planilla o la cartola; puede ser un cargo con tarjeta de otra persona, un PAC o una transferencia sin correo.'}</div></div>`;
    }
    const link = m.ref ? `<a class="bk-link" href="https://mail.google.com/mail/u/0/#all/${encodeURIComponent(m.ref)}" target="_blank" rel="noopener">Abrir correo ↗</a>` : '';
    return `<div class="bankbox">
      <div class="bk-h"><span>Aviso del banco</span>${link}</div>
      <div class="bk-grid">
        <span>Fecha</span><b>${esc(fechaLarga(m.fecha))}</b>
        <span>Hora</span><b>${esc(m.hora || '—')}</b>
        <span>Comercio</span><code>${esc(m.comercio || '—')}</code>
        <span>Medio</span><b>${esc(m.medio || '')}</b>
      </div>
      ${m.aviso ? `<p class="bk-txt">“${esc(m.aviso)}”</p>` : ''}
    </div>`;
  }

  /** Otras veces que apareció el mismo comercio y cómo se clasificó. */
  function bloqueHistorial(m) {
    const clave = (m.comercio || m.descripcion || '').trim().toLowerCase();
    if (!clave) return '';
    const otros = S.movs.filter(x => x.id !== m.id && (x.comercio || x.descripcion || '').trim().toLowerCase() === clave)
      .sort((a, b) => (b.fecha + (b.hora || '')).localeCompare(a.fecha + (a.hora || '')));
    if (!otros.length) return `<div class="muted small">Primera vez que aparece este comercio.</div>`;
    const cuenta = {};
    otros.forEach(x => { cuenta[x.categoria] = (cuenta[x.categoria] || 0) + 1; });
    const resumen = Object.entries(cuenta).sort((a, b) => b[1] - a[1]).map(([c, n]) => `<span class="pill">${esc(c)} · ${n}</span>`).join(' ');
    return `<details class="hist"><summary>Este comercio aparece ${otros.length} vez${otros.length > 1 ? 'es' : ''} más: ${resumen}</summary>
      <div class="hist-list">${otros.slice(0, 12).map(x => `<div class="hist-row"><span>${x.fecha.slice(8, 10)}/${x.fecha.slice(5, 7)} ${esc(x.hora || '')}</span><span class="num">${clp(x.monto)}</span><span>${esc(x.categoria)}</span><span class="muted">${esc(x.nota || x.descripcion)}</span></div>`).join('')}</div>
    </details>`;
  }

  /* — Agregar — */
  function agregar() {
    const sheet = $('#sheet');
    const f = new Date(); const iso = `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}-${String(f.getDate()).padStart(2, '0')}`;
    sheet.innerHTML = `<div class="sheet-body">
      <div class="sheet-head"><h2>Agregar</h2><button class="icon-btn" id="ad-x" aria-label="Cerrar">✕</button></div>
      <div class="seg" id="ad-mode"><button class="on" data-m="gasto">Gasto o ingreso</button><button data-m="cartola">Pegar cartola</button></div>
      <form id="ad" class="grid" style="gap:12px">
        <div class="seg" id="ad-tipo"><button type="button" class="on" data-t="cargo">Gasto</button><button type="button" data-t="abono">Ingreso / devolución</button></div>
        <div class="row2">
          <label class="field"><span>Monto (CLP)</span><input name="monto" inputmode="numeric" required placeholder="45.000" autocomplete="off"></label>
          <label class="field"><span>Fecha</span><input type="date" name="fecha" value="${iso}" required></label>
        </div>
        <label class="field"><span>Descripción</span><input name="descripcion" required placeholder="ej. Pediatra Maite"></label>
        <label class="field"><span>Categoría</span><select name="categoria">${opcionesCat('Por clasificar')}</select></label>
        <label class="field"><span>¿Desde qué cuenta se pagó?</span><select name="medio">${medios().map(m => `<option>${esc(m)}</option>`).join('')}</select></label>
        <p class="note" id="ad-hint" hidden></p>
        <label class="field"><span>Nota</span><input name="nota" placeholder="opcional"></label>
        <div class="actions"><button class="btn primary" type="submit">Guardar</button></div>
      </form>
      <form id="ca" class="grid" style="gap:12px" hidden>
        <p class="note">En Banco en Línea, abre la cartola de la cuenta, selecciona las filas (con encabezados: Fecha, Descripción, Cargos, Abonos, Saldo), copia y pega aquí. Los movimientos que ya llegaron por correo se omiten.</p>
        <label class="field"><span>Cuenta</span><select name="medio">${CFG.MEDIOS.map(m => `<option>${esc(m)}</option>`).join('')}</select></label>
        <label class="field"><span>Filas de la cartola</span><textarea name="texto" placeholder="Fecha\tDescripción\tCargos\tAbonos\tSaldo"></textarea></label>
        <div class="actions"><button class="btn primary" type="submit">Importar</button></div>
      </form>
    </div>`;
    sheet.showModal();
    let tipo = 'cargo';
    $('#ad-x').onclick = () => sheet.close();
    $$('#ad-mode button').forEach(b => b.onclick = () => {
      $$('#ad-mode button').forEach(x => x.classList.toggle('on', x === b));
      $('#ad').hidden = b.dataset.m !== 'gasto'; $('#ca').hidden = b.dataset.m === 'gasto';
    });
    $$('#ad-tipo button').forEach(b => b.onclick = () => { tipo = b.dataset.t; $$('#ad-tipo button').forEach(x => x.classList.toggle('on', x === b)); });
    const form = $('#ad');
    const monto = form.monto;
    monto.oninput = () => { const d = monto.value.replace(/\D/g, ''); monto.value = d ? Number(d).toLocaleString('es-CL') : ''; };
    form.medio.onchange = () => {
      const p = CFG.PERSONAS.find(x => form.medio.value === 'Cta personal ' + x);
      $('#ad-hint').hidden = !p;
      if (p) $('#ad-hint').textContent = `Se suma al P&L familiar y queda “traspaso pendiente” a ${p} hasta que lo marquen como devuelto.`;
    };
    form.onsubmit = async e => {
      e.preventDefault();
      const p = CFG.PERSONAS.find(x => form.medio.value === 'Cta personal ' + x) || '';
      const mov = { fecha: form.fecha.value, monto: Number(monto.value.replace(/\D/g, '')), descripcion: form.descripcion.value.trim(), categoria: form.categoria.value, medio: form.medio.value, tipo, pagado_por: p, nota: form.nota.value };
      if (!mov.monto) { monto.focus(); return; }
      try {
        const r = await api('agregar', { movimiento: mov });
        r.monto = Number(r.monto); r.fecha = String(r.fecha).slice(0, 10);
        S.movs.push(r); sheet.close(); toast('Agregado'); render();
      } catch (err) { toast(err.message); }
    };
    $('#ca').onsubmit = async e => {
      e.preventDefault();
      const f2 = e.target;
      try {
        const r = await api('importarCartola', { texto: f2.texto.value, medio: f2.medio.value });
        sheet.close();
        toast(r.demo ? 'En modo demo no se importa' : `${r.importados} importados · ${r.omitidos} ya estaban`);
        cargados[S.year] = false; await cargarAnio(S.year); render();
      } catch (err) { toast(err.message); }
    };
    setTimeout(() => monto.focus(), 50);
  }

  /* — Año — */
  VISTAS.anio = () => {
    const y = S.year;
    const porMes = MES_C.map((_, i) => netos(delMes(y, i)));
    const g = grupos(new Set(['ingreso', 'mensual', 'anual', 'ahorro']));
    const ultimoMes = y === hoy.getFullYear() ? hoy.getMonth() : 11;
    const fila = (c, cls = '') => {
      const vals = porMes.map(n => n[c] || 0);
      const tot = vals.reduce((a, b) => a + b, 0);
      const tp = tipoCat(c);
      const pa = tp === 'mensual' ? ppto(c, y) * 12 : ppto(c, y);
      const pct = pa ? Math.round(tot / pa * 100) : null;
      return `<tr class="${cls}"><td>${esc(c)}</td>${vals.map((v, i) => `<td class="${i === S.month ? 'cur' : ''} ${tp === 'mensual' && ppto(c, y) && v > ppto(c, y) ? 'over' : ''}">${v ? clpK(v) : '<span class="muted">·</span>'}</td>`).join('')}<td><b>${clpK(tot)}</b></td><td>${pa ? clpK(pa) : ''}</td><td class="${pct > 100 && tp !== 'ingreso' ? 'over' : ''}">${pct !== null ? pct + '%' : ''}</td></tr>`;
    };
    const tot = MES_C.map((_, i) => totales(delMes(y, i)).t);
    const sumT = k => tot.reduce((a, t) => a + t[k], 0);
    const meses = ultimoMes + 1;
    const anuales = S.cats.filter(c => c.tipo === 'anual' || c.tipo === 'ahorro');
    return `
    ${bloqueMargen(y, porMes)}
    <div style="height:16px"></div>
    <section class="kpis">
      <div class="card kpi hero"><div class="label">Resultado ${y}</div><div class="value num">${clp(sumT('resultado'))}</div><div class="sub">promedio ${clpK(sumT('resultado') / meses)} / mes</div></div>
      <div class="card kpi"><div class="label">Ingresos</div><div class="value num">${clp(sumT('ingresos'))}</div></div>
      <div class="card kpi"><div class="label">Gastos</div><div class="value num">${clp(sumT('gastos'))}</div><div class="sub">mensuales ${clpK(sumT('mensual'))} · anuales ${clpK(sumT('anual'))}</div></div>
      <div class="card kpi"><div class="label">Ahorro e inversión</div><div class="value num">${clp(sumT('ahorro'))}</div></div>
    </section>
    <div style="height:16px"></div>
    <section class="card">
      <div class="card-head"><h2>P&amp;L ${y}</h2><span class="muted small">mensuales en rojo cuando pasan su presupuesto del mes · toca un mes para abrirlo</span></div>
      <div class="table-wrap"><table>
        <thead><tr><th></th>${MES_C.map((m, i) => `<th class="${i === S.month ? 'cur' : ''}" data-mes="${i}" style="cursor:pointer">${m}</th>`).join('')}<th>Total</th><th>Ppto año</th><th>%</th></tr></thead>
        <tbody>
        ${Object.entries(g).map(([gr, cats]) => {
          const vals = porMes.map(n => cats.reduce((a, c) => a + (n[c] || 0), 0));
          return `<tr class="g"><td>${esc(gr)}</td>${vals.map(v => `<td>${v ? clpK(v) : ''}</td>`).join('')}<td>${clpK(vals.reduce((a, b) => a + b, 0))}</td><td></td><td></td></tr>${cats.map(c => fila(c)).join('')}`;
        }).join('')}
        <tr class="tot"><td>Resultado</td>${tot.map(t => `<td class="${t.resultado < 0 ? 'over' : ''}">${t.ingresos || t.gastos ? clpK(t.resultado) : ''}</td>`).join('')}<td>${clpK(sumT('resultado'))}</td><td></td><td></td></tr>
        </tbody>
      </table></div>
    </section>
    <div style="height:16px"></div>
    <section class="card">
      <div class="card-head"><h2>Ítems anuales: hecho y pendiente</h2></div>
      <div class="table-wrap"><table>
        <thead><tr><th>Ítem</th><th>Presupuesto</th><th>Hecho</th><th>Pendiente</th><th></th></tr></thead>
        <tbody>${anuales.map(c => {
          const pa = ppto(c.categoria, y); const h = porMes.reduce((a, n) => a + (n[c.categoria] || 0), 0);
          return `<tr><td>${esc(c.categoria)}</td><td>${clp(pa)}</td><td>${clp(h)}</td><td class="${pa - h < 0 ? 'over' : ''}">${pa - h ? clp(pa - h) : 'ok'}</td><td style="width:120px">${barra(h, pa)}</td></tr>`;
        }).join('')}
        <tr class="tot"><td>Total</td><td>${clp(anuales.reduce((a, c) => a + ppto(c.categoria, y), 0))}</td><td>${clp(anuales.reduce((a, c) => a + porMes.reduce((s, n) => s + (n[c.categoria] || 0), 0), 0))}</td><td></td><td></td></tr>
        </tbody>
      </table></div>
    </section>`;
  };
  /**
   * Fuentes y margen del año (igual al cuadro de la planilla original):
   * margen = disponible en cuentas + ingresos pendientes − gastos anuales pendientes.
   */
  function bloqueMargen(y, porMes) {
    const fuentes = S.fuentes.filter(f => f.anio === String(y));
    const recibido = fuentes.reduce((a, f) => a + f.recibido, 0);
    const pendIng = fuentes.reduce((a, f) => a + f.pendiente, 0);
    const cuentas = S.ahorro.filter(x => /cuenta/i.test(x.tipo || '') || /disponible/i.test(x.item || ''));
    const disponible = cuentas.reduce((a, x) => a + (Number(x.monto) || 0), 0);
    const pendGasto = S.cats.filter(c => c.tipo === 'anual' || c.tipo === 'ahorro').reduce((a, c) => {
      const hecho = porMes.reduce((s, n) => s + (n[c.categoria] || 0), 0);
      return a + Math.max(0, ppto(c.categoria, y) - hecho);
    }, 0);
    const margen = disponible + pendIng - pendGasto;
    const fila = (f, i) => `<tr data-f="${i}">
      <td><input class="edit-num" style="width:100%;min-width:160px;text-align:left" data-k="fuente" value="${esc(f.fuente)}" placeholder="ej. Retiros REDON"></td>
      <td><input class="edit-num" data-k="recibido" inputmode="numeric" value="${f.recibido.toLocaleString('es-CL')}"></td>
      <td><input class="edit-num" data-k="pendiente" inputmode="numeric" value="${f.pendiente.toLocaleString('es-CL')}"></td>
      <td><input class="edit-num" style="width:100%;min-width:120px;text-align:left" data-k="nota" value="${esc(f.nota || '')}" placeholder="nota"></td></tr>`;
    return `<section class="two" style="grid-template-columns:1.3fr 1fr">
      <div class="card">
        <div class="card-head"><div><h2>Fuentes del año ${y}</h2><div class="muted small">Retiros y depósitos que financian el año (REDON, Orwell, devolución SII…). Llegan a Tokugawa; en el P&amp;L mensual se ven como “Aporte Tokugawa”.</div></div></div>
        <div class="table-wrap"><table id="fu-tab">
          <thead><tr><th>Fuente</th><th>Recibido</th><th>Pendiente</th><th>Nota</th></tr></thead>
          <tbody>${fuentes.map(fila).join('')}</tbody>
          <tbody><tr class="tot"><td>Total</td><td>${clp(recibido)}</td><td>${clp(pendIng)}</td><td></td></tr></tbody>
        </table></div>
        <div class="actions" style="margin-top:12px"><button class="btn" id="fu-add">Agregar fuente</button><button class="btn primary" id="fu-save">Guardar</button></div>
      </div>
      <div class="card">
        <div class="card-head"><h2>Margen ${y}</h2>${margen < 0 ? '<span class="pill pendiente">⚠ en contra</span>' : '<span class="pill ok">a favor</span>'}</div>
        <div class="sav"><span>Disponible en cuentas <span class="muted small">(pestaña Ahorro)</span></span><span class="num">${clp(disponible)}</span></div>
        <div class="sav"><span>+ Ingresos pendientes</span><span class="num">${clp(pendIng)}</span></div>
        <div class="sav"><span>− Gastos anuales y ahorro pendientes</span><span class="num neg">− ${clp(pendGasto)}</span></div>
        <div class="sav" style="font-weight:700"><span>= Margen del año</span><span class="num ${margen < 0 ? 'neg' : 'pos'}" style="font-family:var(--serif);font-size:22px">${clp(margen)}</span></div>
        <p class="muted small" style="margin:8px 0 0">Pendiente = presupuesto anual − lo ya gastado, por cada ítem anual. Los depósitos a plazo no cuentan como disponible.</p>
      </div>
    </section>`;
  }

  BIND.anio = v => {
    $$('[data-mes]', v).forEach(th => th.onclick = () => { S.month = Number(th.dataset.mes); go('resumen'); });
    const y = String(S.year);
    const leer = () => $$('#fu-tab [data-f]', v).map(row => {
      const o = {};
      $$('[data-k]', row).forEach(inp => { o[inp.dataset.k] = /recibido|pendiente/.test(inp.dataset.k) ? Number(inp.value.replace(/\D/g, '')) || 0 : inp.value.trim(); });
      return Object.assign(o, { anio: y });
    });
    $$('#fu-tab [data-k="recibido"], #fu-tab [data-k="pendiente"]', v).forEach(inp => inp.oninput = () => { const d = inp.value.replace(/\D/g, ''); inp.value = d ? Number(d).toLocaleString('es-CL') : ''; });
    $('#fu-add', v).onclick = () => { S.fuentes = S.fuentes.filter(f => f.anio !== y).concat(leer(), { anio: y, fuente: '', recibido: 0, pendiente: 0, nota: '' }); render(); };
    $('#fu-save', v).onclick = async () => {
      const items = leer().filter(f => f.fuente);
      try { await api('fuentes', { anio: y, items }); S.fuentes = S.fuentes.filter(f => f.anio !== y).concat(items); toast('Fuentes guardadas'); render(); }
      catch (e) { toast(e.message); }
    };
  };

  /* — Traspasos — */
  VISTAS.traspasos = () => {
    const debe = S.movs.filter(m => m.pagado_por && m.traspaso !== 'hecho');
    const deben = S.movs.filter(m => /^Reembolsable/.test(m.categoria) && m.traspaso !== 'hecho' && m.fecha.startsWith(String(S.year)));
    const bloque = (titulo, sub, lista, clave) => {
      const g = {};
      lista.forEach(m => (g[m[clave]] = g[m[clave]] || []).push(m));
      return `<div class="card"><div class="card-head"><div><h2>${titulo}</h2><div class="muted small">${sub}</div></div></div>
        ${Object.keys(g).length ? Object.entries(g).map(([k, ms]) => {
          const tot = ms.reduce((a, m) => a + (m.tipo === 'cargo' ? m.monto : -m.monto), 0);
          return `<div class="group"><div class="group-head"><span>${esc(k)}</span><span class="num">${clp(tot)}</span></div>
            ${ms.sort((a, b) => b.fecha.localeCompare(a.fecha)).map(m => `<label class="sav"><span class="check"><input type="checkbox" data-tr="${esc(m.id)}"> ${esc(m.descripcion)} <span class="muted small">${m.fecha.slice(8, 10)}/${m.fecha.slice(5, 7)}</span></span><span class="num">${clp(m.monto)}</span></label>`).join('')}</div>`;
        }).join('') : '<p class="muted small">Nada pendiente.</p>'}</div>`;
    };
    return `<div class="grid">
      <div class="banner"><span>Marca los movimientos cuando el traspaso ya se hizo entre cuentas.</span><button class="btn primary" id="tr-ok">Marcar seleccionados como traspasados</button></div>
      <div class="two" style="grid-template-columns:1fr 1fr">
        ${bloque('La familia debe', 'Gastos familiares pagados desde cuentas personales', debe, 'pagado_por')}
        ${bloque('Deben a la familia', 'REDON y gastos personales pagados con la cuenta familiar (fuera del P&L)', deben, 'categoria')}
      </div></div>`;
  };
  BIND.traspasos = v => {
    $('#tr-ok', v).onclick = async () => {
      const ids = $$('[data-tr]:checked', v).map(c => c.dataset.tr);
      if (!ids.length) { toast('Selecciona al menos uno'); return; }
      try { await api('traspasar', { ids }); ids.forEach(id => { S.movs.find(m => m.id === id).traspaso = 'hecho'; }); toast(`${ids.length} marcados`); render(); }
      catch (e) { toast(e.message); }
    };
  };

  /* — Ahorro — */
  VISTAS.ahorro = () => {
    const total = S.ahorro.reduce((a, x) => a + (Number(x.monto) || 0), 0);
    const y = S.year;
    const ultimo = y === hoy.getFullYear() ? hoy.getMonth() : 11;
    const meses = MES_C.slice(0, ultimo + 1).map((_, i) => totales(delMes(y, i)).t);
    const prom = meses.reduce((a, t) => a + t.resultado + t.ahorro, 0) / Math.max(1, meses.length);
    return `<section class="kpis" style="grid-template-columns:repeat(3,1fr)">
      <div class="card kpi hero"><div class="label">Patrimonio registrado</div><div class="value num">${clp(total)}</div><div class="sub">${S.ahorro.length} ítems</div></div>
      <div class="card kpi"><div class="label">Capacidad de ahorro promedio</div><div class="value num ${prom < 0 ? 'neg' : ''}">${clp(prom)}</div><div class="sub">por mes en ${y} (resultado + ahorro)</div></div>
      <div class="card kpi"><div class="label">Proyección 12 meses</div><div class="value num">${clp(total + prom * 12)}</div><div class="sub">si se mantiene el ritmo</div></div>
    </section>
    <div style="height:16px"></div>
    <section class="two">
      <div class="card">
        <div class="card-head"><h2>Dónde está la plata</h2><button class="btn" id="sv-add">Agregar ítem</button></div>
        <div id="sv-list">${S.ahorro.map((x, i) => `<div class="sav" data-i="${i}">
          <span><input class="edit-num" style="width:100%;text-align:left" data-k="item" value="${esc(x.item)}"><br><span class="muted small"><input class="edit-num" style="width:48%;text-align:left;margin-top:4px" data-k="tipo" value="${esc(x.tipo)}" placeholder="tipo"> <input class="edit-num" style="width:48%;text-align:left" data-k="institucion" value="${esc(x.institucion)}" placeholder="institución"></span></span>
          <span style="text-align:right"><input class="edit-num" data-k="monto" inputmode="numeric" value="${(Number(x.monto) || 0).toLocaleString('es-CL')}"><br><span class="muted small">${x.actualizado ? 'act. ' + new Date(x.actualizado).toLocaleDateString('es-CL') : ''}</span></span>
        </div>`).join('')}</div>
        <div class="actions" style="margin-top:12px"><button class="btn primary" id="sv-save">Guardar cambios</button></div>
      </div>
      <div class="card">
        <h2>Antes de invertir</h2>
        <p class="note" style="margin-top:10px">Esta vista muestra cuánto ahorran y dónde está hoy. No es asesoría de inversión: para decidir instrumentos (depósitos a plazo, fondos mutuos, APV, acciones) conviene comparar costos y riesgo con un asesor financiero certificado.</p>
        <div class="sav"><span>Fondo de emergencia recomendado (3 meses de gasto mensual)</span><span class="num">${clp(pptoMensual(y) * 3)}</span></div>
        <div class="sav"><span>Gasto mensual presupuestado</span><span class="num">${clp(pptoMensual(y))}</span></div>
      </div>
    </section>`;
  };
  BIND.ahorro = v => {
    const leer = () => $$('[data-i]', v).map(row => {
      const o = Object.assign({}, S.ahorro[Number(row.dataset.i)] || {});
      $$('[data-k]', row).forEach(inp => { o[inp.dataset.k] = inp.dataset.k === 'monto' ? Number(inp.value.replace(/\D/g, '')) : inp.value; });
      return o;
    });
    $$('[data-k="monto"]', v).forEach(inp => inp.oninput = () => { const d = inp.value.replace(/\D/g, ''); inp.value = d ? Number(d).toLocaleString('es-CL') : ''; });
    $('#sv-add', v).onclick = () => { S.ahorro = leer().concat({ item: 'Nuevo ítem', tipo: '', institucion: '', monto: 0 }); render(); };
    $('#sv-save', v).onclick = async () => {
      const items = leer().map((x, i) => {
        const prev = S.ahorro[i] || {};
        return Object.assign(x, { actualizado: Number(prev.monto) !== x.monto || !prev.actualizado ? new Date().toISOString() : prev.actualizado });
      }).filter(x => x.item);
      try { await api('ahorro', { items }); S.ahorro = items; toast('Guardado'); render(); } catch (e) { toast(e.message); }
    };
  };

  /* — Presupuesto — */
  VISTAS.presupuesto = () => {
    const y = S.pptoYear;
    const real = netos(delAnio(S.year));
    const meses = (S.year === hoy.getFullYear() ? hoy.getMonth() + 1 : 12);
    const g = {};
    S.cats.filter(c => c.tipo !== 'fuera').forEach(c => (g[c.grupo] = g[c.grupo] || []).push(c));
    const anios = [...new Set([hoy.getFullYear() - 1, hoy.getFullYear(), hoy.getFullYear() + 1])];
    const totM = S.cats.filter(c => c.tipo === 'mensual').reduce((a, c) => a + ppto(c.categoria, y), 0);
    const totA = S.cats.filter(c => c.tipo === 'anual' || c.tipo === 'ahorro').reduce((a, c) => a + ppto(c.categoria, y), 0);
    const ing = S.cats.filter(c => c.tipo === 'ingreso').reduce((a, c) => a + ppto(c.categoria, y), 0);
    return `<div class="toolbar"><div class="seg">${anios.map(a => `<button class="${a === y ? 'on' : ''}" data-y="${a}">${a}</button>`).join('')}</div></div>
    <section class="kpis">
      <div class="card kpi"><div class="label">Ingresos mensuales</div><div class="value num">${clp(ing)}</div></div>
      <div class="card kpi"><div class="label">Gasto mensual</div><div class="value num">${clp(totM)}</div><div class="sub">${clpK(totM * 12)} al año</div></div>
      <div class="card kpi"><div class="label">Anuales + ahorro</div><div class="value num">${clp(totA)}</div><div class="sub">${clpK(totA / 12)} por mes</div></div>
      <div class="card kpi hero"><div class="label">Margen mensual esperado</div><div class="value num">${clp(ing - totM - totA / 12)}</div></div>
    </section>
    <div style="height:16px"></div>
    <section class="card">
      <div class="card-head"><h2>Presupuesto ${y}</h2><span class="muted small">se guarda al salir de cada campo · “real” = promedio ${S.year}</span></div>
      <div class="table-wrap"><table>
        <thead><tr><th>Categoría</th><th>Tipo</th><th>Presupuesto</th><th>Real ${S.year}</th></tr></thead>
        <tbody>${Object.entries(g).map(([gr, cs]) => `<tr class="g"><td>${esc(gr)}</td><td></td><td></td><td></td></tr>` + cs.map(c => {
          const r = real[c.categoria] || 0;
          const rv = c.tipo === 'mensual' || c.tipo === 'ingreso' ? r / meses : r;
          return `<tr><td>${esc(c.categoria)}</td><td class="muted">${c.tipo === 'mensual' ? 'por mes' : c.tipo === 'ingreso' ? 'por mes' : 'por año'}</td>
            <td><input class="edit-num" data-cat="${esc(c.categoria)}" inputmode="numeric" value="${ppto(c.categoria, y).toLocaleString('es-CL')}"></td>
            <td class="${rv > ppto(c.categoria, y) && c.tipo !== 'ingreso' && ppto(c.categoria, y) ? 'over' : ''}">${clp(rv)}</td></tr>`;
        }).join('')).join('')}</tbody>
      </table></div>
    </section>`;
  };
  BIND.presupuesto = v => {
    $$('[data-y]', v).forEach(b => b.onclick = () => { S.pptoYear = Number(b.dataset.y); render(); });
    $$('[data-cat]', v).forEach(inp => {
      inp.oninput = () => { const d = inp.value.replace(/\D/g, ''); inp.value = d ? Number(d).toLocaleString('es-CL') : '0'; };
      inp.onchange = async () => {
        const monto = Number(inp.value.replace(/\D/g, ''));
        const c = S.catMap[inp.dataset.cat];
        const antes = c['ppto_' + S.pptoYear];
        c['ppto_' + S.pptoYear] = monto;
        try { await api('presupuesto', { categoria: c.categoria, anio: S.pptoYear, monto }); toast('Presupuesto guardado'); render(); }
        catch (e) { c['ppto_' + S.pptoYear] = antes; toast(e.message); render(); }
      };
    });
  };

  /* ───────────── navegación ───────────── */

  function go(view) {
    S.view = view;
    try { localStorage.setItem('ff_view', view); } catch (e) { /* */ }
    render();
    window.scrollTo({ top: 0 });
  }

  async function paso(d) {
    if (['anio', 'presupuesto', 'ahorro', 'traspasos'].includes(S.view)) { S.year += d; }
    else {
      S.month += d;
      if (S.month < 0) { S.month = 11; S.year--; }
      if (S.month > 11) { S.month = 0; S.year++; }
    }
    $('#view').innerHTML = '<div class="empty">Cargando…</div>';
    try { await cargarAnio(S.year); } catch (e) { toast(e.message); }
    render();
  }

  let toastT;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2800);
  }

  document.addEventListener('DOMContentLoaded', () => {
    $$('#tabs button').forEach(b => b.onclick = () => go(b.dataset.view));
    $$('[data-step]').forEach(b => b.onclick = () => paso(Number(b.dataset.step)));
    $('#period-label').onclick = () => { S.year = hoy.getFullYear(); S.month = hoy.getMonth(); render(); };
    $('#fab').onclick = agregar;
    $('#btn-sync').onclick = async () => {
      const b = $('#btn-sync'); b.classList.add('spin');
      try {
        const r = await api('sincronizar');
        S.config.ULTIMA_SINCRONIZACION = new Date().toISOString();
        cargados[S.year] = false; await cargarAnio(S.year);
        toast(r.importados ? `${r.importados} movimientos nuevos` : 'Sin movimientos nuevos'); render();
      } catch (e) { toast(e.message); }
      b.classList.remove('spin');
    };
    try { const v = localStorage.getItem('ff_view'); if (v && VISTAS[v]) S.view = v; } catch (e) { /* */ }
    if (DEMO) { S.user = { nombre: 'Demo', email: 'demo' }; arrancar(); }
  });
})();
