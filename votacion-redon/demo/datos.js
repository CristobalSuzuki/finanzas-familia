// Personas y votos inventados para la demo.
(function () {
  Object.assign(window, Simulador.globales);
  instalar();
  var nombres = {
    Iansa: ['Antonia Rivas', 'Benjamín Soto', 'Carla Muñoz', 'Diego Paredes', 'Elisa Contreras'],
    Kunstmann: ['Felipe Araya', 'Gabriela Lagos', 'Hernán Pizarro', 'Isidora Vera', 'Joaquín Mella', 'Karina Olea'],
    Gato: ['Lucas Fuentes', 'Martina Cid', 'Nicolás Bravo', 'Olivia Tapia', 'Pedro Salas'],
    Orwell: ['Rocío Jara', 'Sebastián Leiva', 'Tamara Godoy', 'Vicente Ulloa', 'Ximena Prado']
  };
  var motivos = ['Siempre se da el tiempo de ayudar cuando la entrega está encima.', 'Le pone buena onda hasta a los lunes más difíciles.',
    'Explica con paciencia y nunca te hace sentir que molestas.', 'Resolvió la campaña de octubre cuando nadie veía la salida.',
    'Escucha de verdad y defiende las ideas de los demás.', 'Uno puede confiar en que lo que promete lo cumple.'];
  var id = function (n) { return n.normalize('NFD').replace(/[^a-zA-Z ]/g, '').toLowerCase().replace(' ', '.') + '@ejemplo.cl'; };
  var todos = [];
  MESAS.forEach(function (m) { nombres[m].forEach(function (n, i) { todos.push({ id: id(n), mesa: m, i: i }); Simulador.usuario(id(n)); registrar({ nombre: n, mesa: m }); }); });
  abrirVotacion();
  var fav = ['gabriela.lagos', 'gabriela.lagos', 'martina.cid', 'gabriela.lagos', 'diego.paredes', 'martina.cid', 'rocio.jara'];
  todos.forEach(function (p, k) {
    if (k % 9 === 8) return;
    Simulador.usuario(p.id);
    var suyos = todos.filter(function (q) { return q.mesa === p.mesa && q.id !== p.id; });
    votar({ votacion: 'mesa', candidato: suyos[[0, 0, 1, 0, 1, 2][p.i]].id, motivo: motivos[k % 6] });
    var g = fav[k % 7] + '@ejemplo.cl';
    if (g !== p.id) votar({ votacion: 'general', candidato: g, motivo: motivos[(k + 2) % 6] });
  });
  Simulador.usuario('tu.correo@ejemplo.cl');

  function ejecutor(si) {
    return new Proxy({}, { get: function (_, k) {
      if (k === 'withSuccessHandler') return function (f) { return ejecutor(f); };
      if (k === 'withFailureHandler') return function () { return ejecutor(si); };
      return function (a) { setTimeout(function () { si(JSON.parse(JSON.stringify(window[k](a)))); }, 250); };
    } });
  }
  window.google = { script: { run: ejecutor(function () {}) } };

  document.addEventListener('DOMContentLoaded', function () {
    var barra = document.createElement('div');
    barra.className = 'demo';
    barra.innerHTML = '<span>Demo con datos inventados. Etapa:</span>';
    [['Inscripción', volverAInscripcion], ['Abierta', abrirVotacion], ['Cerrada', cerrarVotacion]].forEach(function (e) {
      var b = document.createElement('button');
      b.textContent = e[0];
      b.onclick = function () { e[1](); marcar(); iniciar(); };
      barra.appendChild(b);
    });
    function marcar() { barra.querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', b.textContent === config_('Estado')); }); }
    marcar();
    document.body.prepend(barra);
  });
})();
