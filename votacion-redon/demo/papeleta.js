// Uso: node papeleta.js carpeta   Genera la papeleta (index.html) y el visor en espera (resultados/index.html).
// La papeleta no guarda nada: arma el correo con el voto y la persona lo envía desde su cuenta.
// El correo de destino no está en el código: quien organiza lo escribe en la página y queda en el link, después del #.
const fs = require('fs'), path = require('path');
const base = fs.readFileSync(path.join(__dirname, '../Index.html'), 'utf8'), salida = process.argv[2];
const cabeza = base.slice(0, base.indexOf('<!--DEMO-->')).replace('<meta charset="utf-8">', '<meta charset="utf-8">\n<meta name="robots" content="noindex">');
const logo = base.match(/<svg viewBox="578[\s\S]*?<\/svg>/)[0];
const pagina = (enVisor, cuerpo) => `${cabeza}<style>nav a{display:flex;align-items:center;color:#C9CEE3;padding:4px 10px 0;font-weight:600;text-decoration:none;border-bottom:4px solid transparent}nav a[aria-current]{color:#fff;border-color:var(--azul)}a.principal,a.segundo{display:inline-flex;align-items:center;text-decoration:none}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit;background:var(--claro);padding:16px;margin-top:12px;border-radius:6px}</style>
</head>
<body>
<header><div class="ancho">${logo}<nav><a class="ir" href="${enVisor ? '../' : './'}"${enVisor ? '' : ' aria-current="page"'}>Votar</a><a class="ir" href="${enVisor ? './' : 'resultados/'}"${enVisor ? ' aria-current="page"' : ''}>Resultados</a></nav></div></header>
<main class="ancho">${cuerpo}</main>
<script>document.querySelectorAll('a.ir').forEach(function(a){a.href=a.getAttribute('href')+location.hash});</script>
</body>
</html>
`;
const mesas = (n, t) => `<fieldset class="campo"><legend>${t}</legend><div class="mesas">${['Iansa', 'Kunstmann', 'Gato', 'Orwell'].map(m => `<label><input type="radio" name="${n}" value="${m}"><span>Mesa ${m}</span></label>`).join('')}</div></fieldset>`;
const voto = (n, t, extra) => `<section class="papeleta"><header><h2>${t}</h2></header><div class="campo"><label for="${n}">Nombre y apellido</label><input type="text" id="${n}" maxlength="60" autocomplete="off" autocapitalize="words"></div>${extra}<div class="campo"><label for="${n}-m">¿Por qué votas por esta persona?</label><textarea id="${n}-m" maxlength="400"></textarea><p class="nota">Se publicará con los resultados, sin tu nombre.</p></div></section>`;
const votar = `<div class="angosto">
<section id="falta" hidden><h1>A este link le falta una parte</h1><p class="sub">Para votar, abre el link nuevo que mandaron al WhatsApp de REDON. Es más largo que este.</p><div class="accion"><button type="button" class="enlace">Soy quien organiza la votación</button></div></section>
<form id="preparar" novalidate hidden><h1>Prepara el link para el equipo</h1><p class="sub">Escribe el correo de la empresa donde quieres recibir los votos. Queda solo dentro del link que compartas.</p>
<div class="campo"><label for="org">Tu correo</label><input type="text" inputmode="email" id="org" autocapitalize="none" autocomplete="email"></div>
<p class="error" role="alert"></p><div class="accion"><button class="principal">Crear link</button></div>
<div id="listo" hidden><p class="sub">Este es el link para votar:</p><pre></pre><div class="accion"><button type="button" class="principal" id="compartir">Compartir</button></div></div></form>
<form id="votar" novalidate hidden><h1>Elige al mejor compañero de REDON</h1><p class="sub">Tienes dos votos: uno para tu mesa y otro para todo REDON. Se envían desde tu correo <strong class="dom"></strong>. Desde un correo personal no valen, y no puedes votar por ti.</p>
<div class="campo"><label for="yo">Tu nombre y apellido</label><input type="text" id="yo" maxlength="60" autocomplete="name" autocapitalize="words"></div>
${mesas('mesa', '¿A qué mesa perteneces?')}
${voto('a', 'Mejor compañero de tu mesa', '')}
${voto('b', 'Mejor compañero de REDON', mesas('mesab', '¿De qué mesa es?'))}
<p class="error" role="alert"></p><div class="accion"><button class="principal">Revisar y enviar</button></div></form>
<section id="envio" hidden><h1 tabindex="-1">Falta enviarlo</h1><p class="sub">Se abrirá tu correo con el voto escrito. Revisa que salga desde tu cuenta <strong class="dom"></strong> y toca Enviar. Sin ese paso, tu voto no cuenta.</p>
<pre></pre><div class="accion"><a class="principal" id="gmail" hidden>Enviar con Gmail</a><a class="principal" id="correo">Enviar con mi correo</a></div>
<p class="nota" style="margin-top:28px">Vale el primer correo de cada persona. Los votos llegan al correo de quien organiza, que podría verlos. ¿No se abre? Copia el texto de arriba y envíalo a <span id="para"></span> con el asunto VOTO26.</p>
<div class="accion"><button type="button" class="enlace">Corregir mi voto</button></div></section></div>
<script>
var $=function(s){return document.querySelector(s)},CORREO=/^[a-z0-9._+-]+@[a-z0-9-]+(\\.[a-z0-9-]+)+$/i;
var para=decodeURIComponent(location.hash.slice(1)),hay=CORREO.test(para),f=$('#votar'),e=$('#votar .error'),pr=$('#preparar');
onhashchange=function(){location.reload()};
f.hidden=!hay;$('#falta').hidden=hay;
$('#falta button').onclick=function(){$('#falta').hidden=true;pr.hidden=false;$('#org').focus()};
pr.onsubmit=function(ev){ev.preventDefault();var o=$('#org').value.trim(),ok=CORREO.test(o);$('#preparar .error').textContent=ok?'':'Escribe un correo válido.';$('#listo').hidden=!ok;if(ok)$('#listo pre').textContent=location.href.split('#')[0]+'#'+o};
$('#compartir').onclick=function(){var u=$('#listo pre').textContent,b=this,m='🗳️ ELECCIONES REDON 2026\\nVota por el mejor compañero de tu mesa y de todo REDON:';
 if(navigator.share)navigator.share({text:m,url:u}).catch(function(){});else navigator.clipboard.writeText(m+'\\n'+u).then(function(){b.textContent='Copiado'})};
var t=function(id){return $('#'+id).value.replace(/\\s+/g,' ').trim()},r=function(n){var x=$('input[name='+n+']:checked');return x?x.value:''};
$('#para').textContent=para;document.querySelectorAll('.dom').forEach(function(x){x.textContent='@'+para.split('@')[1]});
var plano=function(s){return s.normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').toLowerCase()};f.oninput=function(){e.textContent=''};
f.onsubmit=function(ev){ev.preventDefault();
 var mal=function(m,x){e.textContent=m;if(x)$(x).focus()};
 if(t('yo').length<3)return mal('Escribe tu nombre y apellido.','#yo');
 if(!r('mesa'))return mal('Elige tu mesa.');
 if(t('a').length<3)return mal('Escribe el nombre y apellido de tu voto por mesa.','#a');
 if(plano(t('a'))===plano(t('yo')))return mal('No puedes votar por ti en tu mesa.','#a');
 if(t('a-m').length<15)return mal('Cuéntanos por qué votas en tu mesa (mínimo 15 caracteres).','#a-m');
 if(t('b').length<3)return mal('Escribe el nombre y apellido de tu voto general.','#b');
 if(plano(t('b'))===plano(t('yo')))return mal('No puedes votar por ti en el voto general.','#b');
 if(!r('mesab'))return mal('Elige de qué mesa es tu voto general.');
 if(t('b-m').length<15)return mal('Cuéntanos por qué es tu voto general (mínimo 15 caracteres).','#b-m');
 var txt='Mi nombre: '+t('yo')+'\\nMi mesa: '+r('mesa')+'\\nMejor de mi mesa: '+t('a')+'\\nPor qué: '+t('a-m')+'\\n\\nMejor de todo REDON: '+t('b')+' (Mesa '+r('mesab')+')\\nPor qué: '+t('b-m');
 var q='subject=VOTO26&body='+encodeURIComponent(txt.replace(/\\n/g,'\\r\\n'));
 $('#envio pre').textContent=txt;$('#correo').href='mailto:'+para+'?'+q;
 $('#gmail').href='googlegmail:///co?to='+para+'&'+q;$('#gmail').hidden=!/iPhone|iPad/.test(navigator.userAgent);
 if(!$('#gmail').hidden)$('#correo').className='segundo';
 f.hidden=true;$('#envio').hidden=false;scrollTo(0,0);$('#envio h1').focus({preventScroll:true})};
$('#envio button').onclick=function(){$('#envio').hidden=true;f.hidden=false;scrollTo(0,0)};
</script>`;
const espera = `<p class="estado"><i></i>Votación abierta</p><h1>Todavía no hay resultados</h1><p class="sub">La votación sigue abierta. Cuando cierre, aquí aparecerán los ganadores de cada mesa, el mejor compañero de REDON y los motivos.</p>`;
fs.mkdirSync(path.join(salida, 'resultados'), { recursive: true });
fs.writeFileSync(path.join(salida, 'index.html'), pagina(false, votar));
fs.writeFileSync(path.join(salida, 'resultados/index.html'), pagina(true, espera));
