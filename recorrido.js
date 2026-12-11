/* Recorrido guiado del nivel 1 para visores VR de teléfono. */
(() => {
'use strict';

const tour = { active: false, backup: null, path: [], key: '', retry: 0, stuck: 0, last: null, fail: false };
const inN1 = j => ['exterior', 'cueva'].includes(j.area?.id);
const active = j => tour.active && inN1(j);
const horizontal = matchMedia('(orientation: landscape)');
const RAD = Math.PI / 180;
let vr = null;

function esTelefono() {
  const ua = navigator.userAgent;
  const telefono = /iPhone|Windows Phone|Android.+Mobile/i.test(ua) || navigator.userAgentData?.mobile;
  return navigator.maxTouchPoints > 0 && !!telefono && !/iPad|iPod|OculusBrowser|Quest|PicoBrowser|ViveBrowser/i.test(ua);
}

const css = document.createElement('style');
css.textContent = `
  #tourControls, #tourRotate { display:none }
  body.recorrido #hud, body.recorrido #girar, body.recorridoLectura #panel { display:none!important }
  body.recorrido #lienzo { width:100%;height:100%;height:100dvh;touch-action:none }
  body.recorrido #tourControls { position:fixed;inset:0;z-index:85;display:grid;grid-template-columns:1fr 1fr;pointer-events:none }
  #tourControls .ojo { position:relative;min-width:0;display:grid;place-items:center;text-align:center }
  #tourControls .textoVR { position:absolute;bottom:18%;width:min(80%,22em);padding:.45em .65em;border-radius:8px;background:#08141eea;color:#fff5e6;font-size:clamp(12px,3.4vh,16px);line-height:1.3 }
  #tourControls .textoVR[hidden] { display:none }
  #tourControls .textoVR b { display:block }
  body.recorridoLectura #tourControls .textoVR { position:relative;bottom:auto;max-height:68%;overflow:auto;pointer-events:auto }
  #tourControls .accionesVR { position:absolute;bottom:max(9px,env(safe-area-inset-bottom));display:flex;gap:4px;pointer-events:auto }
  #tourControls button { min-height:36px;min-width:0;padding:5px 8px;font-size:12px;background:#142029eb;color:#fff5e6;border:1px solid #ffffff60;border-radius:8px }
  body.recorrido #panel.ver { z-index:100 }
  @media (orientation:portrait) {
    body.recorrido #tourControls { display:none }
    body.recorrido #tourRotate { position:fixed;inset:0;z-index:110;display:grid;place-content:center;justify-items:center;gap:14px;text-align:center;padding:20px;background:#08141e;color:#fff5e6 }
  }
`;
document.head.append(css);

const controls = document.createElement('div');
controls.id = 'tourControls';
controls.innerHTML = Array.from({ length: 2 }, () => `
  <div class="ojo">
    <div class="textoVR" hidden><b></b><span></span></div>
    <div class="accionesVR">
      <button type="button" data-accion="centrar">Centrar</button>
      <button type="button" data-accion="pausar">Pausa</button>
      <button type="button" data-accion="salir">Salir</button>
    </div>
  </div>
`).join('');
const ojos = [...controls.querySelectorAll('.ojo')].map(ojo => ({
  texto: ojo.querySelector('.textoVR'),
  titulo: ojo.querySelector('b'),
  detalle: ojo.querySelector('span'),
  pausa: ojo.querySelector('[data-accion="pausar"]'),
}));
ojos[1].texto.setAttribute('aria-hidden', 'true');
for (const boton of controls.lastElementChild.querySelectorAll('button')) boton.tabIndex = -1;
document.body.append(controls);

const rotate = document.createElement('div');
rotate.id = 'tourRotate';
rotate.innerHTML = '<strong>Gira el teléfono para seguir con las gafas VR.</strong><button type="button">Salir al menú</button>';
rotate.querySelector('button').onclick = () => J.menuPrincipal();
document.body.append(rotate);

controls.onclick = e => {
  const accion = e.target.dataset.accion;
  if (accion === 'centrar' && vr) centrar(J, vr);
  if (accion === 'pausar') J.estado === 'pausa' ? J.reanudar() : J.pausar();
  if (accion === 'salir') J.menuPrincipal();
};

function anguloPantalla() {
  return screen.orientation?.angle ?? window.orientation ?? 0;
}

function orientacionDispositivo(s) {
  const { alpha, beta, gamma } = s.muestra;
  // El sensor usa Z hacia arriba. El juego usa Y hacia arriba y la cámara mira por -Z.
  const m = M4.chain(M4.RX(-Math.PI / 2), M4.RZ(alpha * RAD), M4.RX(beta * RAD),
    M4.RY(gamma * RAD), M4.RZ(-anguloPantalla() * RAD));
  return { frente: [-m[8], -m[9], -m[10]], arriba: [m[4], m[5], m[6]] };
}

function centrar(j, s) {
  const { frente } = orientacionDispositivo(s);
  if (Math.hypot(frente[0], frente[2]) < 0.2) return;
  s.giro = j.jugador.yaw - Math.atan2(frente[0], frente[2]);
}

function orientacionCamara(j, s) {
  if (s.giro === null) centrar(j, s);
  const { frente, arriba } = orientacionDispositivo(s);
  const m = M4.RY(s.giro ?? j.jugador.yaw);
  return { frente: tp(m, ...frente), arriba: tp(m, ...arriba) };
}

function salirPantallaCompleta() {
  if (document.fullscreenElement === document.documentElement) {
    document.exitFullscreen()?.catch(() => {});
  } else if (document.webkitFullscreenElement === document.documentElement) {
    document.webkitExitFullscreen?.();
  }
}

function pantallaCompleta(s) {
  if (document.fullscreenElement || document.webkitFullscreenElement) return;
  const raiz = document.documentElement;
  try {
    const solicitud = raiz.requestFullscreen || raiz.webkitRequestFullscreen;
    if (!solicitud) return;
    Promise.resolve(solicitud.call(raiz)).then(() => {
      if (vr !== s) {
        if (!vr) salirPantallaCompleta();
        return;
      }
      s.pantallaCompleta = true;
      screen.orientation?.lock?.('landscape')?.catch(() => {});
    }).catch(() => {});
  } catch { /* El visor también puede funcionar en la ventana del navegador. */ }
}

async function mantenerPantalla(s) {
  if (document.hidden || s.pidiendoBloqueo || (s.bloqueo && !s.bloqueo.released) || !navigator.wakeLock) return;
  s.pidiendoBloqueo = true;
  try {
    const bloqueo = await navigator.wakeLock.request('screen');
    if (vr === s) s.bloqueo = bloqueo;
    else await bloqueo.release();
  } catch { /* El navegador puede rechazar el bloqueo de pantalla. */ }
  finally { s.pidiendoBloqueo = false; }
}

function cerrarVR() {
  if (!vr) return;
  const s = vr;
  vr = null;
  s.eventos.abort();
  clearTimeout(s.temporizador);
  s.bloqueo?.release().catch(() => {});
  if (s.pantallaCompleta) salirPantallaCompleta();
}

function errorVR(j, mensaje) {
  cerrarVR();
  j.panel('<h2>Gafas VR</h2><p>' + mensaje + '</p>', [
    ['Volver al recorrido', () => intro(j), 'principal'],
    ['Menú principal', () => j.menuPrincipal()],
  ]);
}

function activar(j) {
  if (!esTelefono() || vr) return;
  if (!window.isSecureContext || !window.DeviceOrientationEvent) {
    errorVR(j, 'Abre el juego por HTTPS en un navegador del teléfono con acceso a los sensores de orientación.');
    return;
  }

  const s = { eventos: new AbortController(), muestra: null, giro: null, espera: '' };
  vr = s;
  const opciones = { signal: s.eventos.signal };
  const sinPermiso = () => errorVR(j, 'Permite el acceso al movimiento y la orientación en los ajustes del sitio y vuelve a intentarlo.');
  const cancelar = ['Cancelar', () => { cerrarVR(); intro(j); }];
  j.panel('<h2>Preparando las gafas VR</h2><p>Activa el permiso de movimiento si el navegador lo solicita.</p>', [cancelar]);

  async function preparar() {
    try {
      const Evento = window.DeviceOrientationEvent;
      if (typeof Evento.requestPermission === 'function' && await Evento.requestPermission() !== 'granted') {
        if (vr === s) sinPermiso();
        return;
      }
    } catch {
      if (vr === s) sinPermiso();
      return;
    }
    if (vr !== s) return;
    // El primer gesto también permite solicitar pantalla completa donde esté disponible.
    // Safari suele conservar su propia interfaz, incluso en horizontal.
    addEventListener('deviceorientation', evento => {
      const { alpha, beta, gamma } = evento;
      if (!horizontal.matches || ![alpha, beta, gamma].every(Number.isFinite)) return;
      s.muestra = { alpha, beta, gamma };
      if (!tour.active) comprobar();
    }, opciones);
    horizontal.addEventListener('change', comprobar, opciones);
    document.addEventListener('visibilitychange', () => {
      if (tour.active) mantenerPantalla(s);
    }, opciones);
    comprobar();
  }

  function comprobar() {
    if (tour.active) return;
    if (!horizontal.matches) s.muestra = null;
    if (horizontal.matches && s.muestra) {
      clearTimeout(s.temporizador);
      start(j, s);
      return;
    }
    const espera = horizontal.matches ? 'Esperando la orientación del teléfono…' : 'Gira el teléfono en horizontal.';
    if (espera === s.espera) return;
    s.espera = espera;
    clearTimeout(s.temporizador);
    j.panel('<h2>Preparando las gafas VR</h2><p>' + espera + '</p>', [cancelar]);
    if (horizontal.matches) {
      s.temporizador = setTimeout(() => {
        if (vr !== s) return;
        errorVR(j, 'El navegador no está enviando datos de orientación. Revisa los permisos de movimiento o abre el juego en Safari o Chrome desde el teléfono.');
      }, 8000);
    }
  }

  preparar();
  if (vr === s) pantallaCompleta(s);
}

function resetPath() {
  tour.path = [];
  tour.key = '';
  tour.retry = 0;
  tour.stuck = 0;
  tour.last = null;
}

function finish(j) {
  cerrarVR();
  if (!tour.active) return;
  const backup = tour.backup;
  tour.active = false;
  tour.backup = null;
  j.recorridoVR = null;
  document.body.classList.remove('recorrido', 'recorridoLectura');
  resetPath();
  j.partida = backup.partida;
  j.dios = backup.dios;
  j.prepararMundo();
  j.teclas.clear();
  j.pulsadas.clear();
  j.clicAtaque = j.clicEsquive = false;
  if (j.joy) j.joy.x = j.joy.y = 0;
}

function start(j, s) {
  if (tour.active || vr !== s) return;
  tour.backup = { partida: j.partida, dios: j.dios };
  tour.active = true;
  tour.fail = false;
  resetPath();
  j.partida = JSON.parse(JSON.stringify(PARTIDA_BASE));
  j.partida.hay = true;
  j.dios = true;
  j.area = j.areas.exterior;
  j.cineEntrada = j.cineFinal = j.entrando = false;
  j.congelar = 0;
  j.cerrarPanel();
  $('menu').classList.remove('ver');
  j.cargarPunto();
  j.estado = 'jugando';
  $('hud').classList.add('ver');
  j.fundido = 1;
  j.recorridoVR = () => orientacionCamara(j, s);
  document.body.classList.add('recorrido');
  centrar(j, s);
  mantenerPantalla(s);
  j.consejo('Coloca el teléfono en las gafas. Mueve la cabeza para mirar.', 6);
  actualizarHud(j);
}

function intro(j) {
  if (!esTelefono() || vr || tour.active) return;
  const boton = V284.chosen
    ? ['Activar gafas VR', () => activar(j), 'principal']
    : ['Elegir protagonista', () => v284Open(j, () => intro(j)), 'principal'];
  j.panel('<small class="etiqueta">RECORRIDO VR · NIVEL 1</small><h2>El misterio del Faro</h2>' +
    '<p>Recorrido automático en primera persona para gafas VR con teléfono.</p>' +
    '<p class="tenue">Activa el permiso de movimiento, gira el teléfono y mira al frente antes de colocarlo en las gafas. Mueve la cabeza para mirar alrededor.</p>',
    [boton, ['Volver', () => j.cerrarPanel()]]);
}

// El recorrido para visores de teléfono usa los sensores del navegador.
J.iniciarVR = function() { this.xrActivo = false; this.vr.soportado = false; };
J.entrarVR = function() { intro(this); };

const oldMenu = J.menuPrincipal;
J.menuPrincipal = function(...args) {
  finish(this);
  const resultado = oldMenu.apply(this, args);
  if (!esTelefono()) return resultado;
  const boton = document.createElement('button');
  boton.innerHTML = 'Recorrido VR<small>Nivel 1 · Gafas para teléfono</small>';
  boton.onclick = () => { Sonido.iniciar(); Sonido.fx('clic'); intro(this); };
  const lista = $('opciones');
  const nueva = [...lista.children].find(el => el.textContent.includes('Nueva partida'));
  if (nueva) nueva.after(boton);
  else lista.append(boton);
  return resultado;
};

const oldSave = J.guardar;
J.guardar = function(...args) {
  if (!tour.active) return oldSave.apply(this, args);
};

const oldFinal = J.final;
J.final = function(...args) {
  if (!tour.active) return oldFinal.apply(this, args);
  this.estado = 'final';
  this.soltarRaton();
  $('hud').classList.remove('ver');
  finish(this);
  this.panel('<small class="etiqueta">RECORRIDO COMPLETADO</small><h2>El mapa antiguo</h2>' +
    '<p>El Guardián de Piedra ha sido vencido. El mapa señala la Isla del Medio.</p>',
    [['Menú principal', () => this.menuPrincipal(), 'principal'],
     ['Repetir recorrido', () => { this.menuPrincipal(); intro(this); }]], 'final');
};

const oldPause = J.pausar;
J.pausar = function(...args) {
  if (!active(this)) return oldPause.apply(this, args);
  if (!['jugando', 'cine', 'lectura'].includes(this.estado)) return;
  this.tourPaused = this.estado;
  this.estado = 'pausa';
  this.teclas.clear();
  this.pulsadas.clear();
  this.pausadoEn = performance.now();
  this.tourPausedAt = this.t;
  actualizarHud(this);
};
const oldResume = J.reanudar;
J.reanudar = function(...args) {
  if (!active(this)) return oldResume.apply(this, args);
  if (this.estado !== 'pausa') return;
  this.estado = this.tourPaused || 'jugando';
  if (this.estado === 'lectura') this.lecturaT += this.t - this.tourPausedAt;
  else this.cerrarPanel();
  actualizarHud(this);
};

function actualizarHud(j) {
  const pausado = j.estado === 'pausa';
  const leyendo = j.estado === 'lectura' || (pausado && j.tourPaused === 'lectura');
  document.body.classList.toggle('recorridoLectura', leyendo);
  const inscripcion = j.estado === 'lectura' ? j.lecturaDatos : null;
  const aviso = $('aviso');
  const subtitulo = $('subtitulo');
  const titulo = pausado ? 'Recorrido en pausa' : inscripcion?.titulo || '';
  const detalle = pausado ? '' : inscripcion?.texto ||
    (subtitulo.classList.contains('ver') ? subtitulo.textContent : aviso.classList.contains('ver') ? aviso.textContent : '');
  for (const ojo of ojos) {
    if (ojo.titulo.textContent !== titulo) ojo.titulo.textContent = titulo;
    if (ojo.detalle.textContent !== detalle) ojo.detalle.textContent = detalle;
    ojo.texto.hidden = !titulo && !detalle;
    const pausa = pausado ? 'Continuar' : 'Pausa';
    if (ojo.pausa.textContent !== pausa) ojo.pausa.textContent = pausa;
  }
}

const oldHud = J.hud;
J.hud = function() {
  if (active(this)) actualizarHud(this);
  else return oldHud.call(this);
};

const oldFrame = J.dibujar;
J.dibujar = function(dt) {
  if (!active(this) || horizontal.matches) return oldFrame.call(this, dt);
};

const oldDraw = Jugador.prototype.dibujar;
Jugador.prototype.dibujar = function(...args) {
  const objetos = args[0], inicio = objetos.length;
  const resultado = oldDraw.apply(this, args);
  if (active(J) && this === J.jugador) {
    const espada = objetos.slice(inicio).filter(objeto => objeto.malla === Modelos.espada);
    objetos.splice(inicio, objetos.length - inicio, ...espada);
  }
  return resultado;
};

const oldCam = J.camara;
J.camara = function(dt) {
  if (!active(this)) return oldCam.call(this, dt);
  const p = this.jugador;
  const ojo = [p.x, p.y + 1.72, p.z];
  return { ojo, mira: [p.x + Math.sin(p.yaw) * 8, ojo[1], p.z + Math.cos(p.yaw) * 8], foco: [p.x, p.y, p.z] };
};

// Busqueda por rejilla con colisiones reales; no hay teletransportes.
function route(a,p,target,r){const ext=a.id==='exterior', minX=ext?-43:-25,maxX=ext?43:25,minZ=ext?-76:-145,maxZ=ext?76:2,W=maxX-minX+1,H=maxZ-minZ+1,N=W*H;const idx=(x,z)=>(z-minZ)*W+x-minX,coord=i=>[i%W+minX,Math.floor(i/W)+minZ];const freeCache=new Int8Array(N),prev=new Int32Array(N);prev.fill(-2);const free=(x,z)=>{if(x<minX||x>maxX||z<minZ||z>maxZ)return false;const i=idx(x,z);if(freeCache[i])return freeCache[i]===1;let ok=!a.solido(x,z)&&a.caminable(x,z);if(ok&&ext)ok=a.suelo(x,z)>.15&&!a.zonaTiburon(x,z);if(ok){const c=a.colisionar(x,z,.61);ok=Math.hypot(c[0]-x,c[1]-z)<.06;}freeCache[i]=ok?1:-1;return ok;};
 let starts=[];for(let dx=-2;dx<=2;dx++)for(let dz=-2;dz<=2;dz++){const x=Math.round(p.x)+dx,z=Math.round(p.z)+dz;if(free(x,z))starts.push([x,z,Math.hypot(x-p.x,z-p.z)]);}starts.sort((a,b)=>a[2]-b[2]);if(!starts.length)return [];const q=new Int32Array(N);let h=0,t=0;const s=starts[0];q[t++]=idx(s[0],s[1]);prev[q[0]]=-1;let end=-1;while(h<t){const i=q[h++],[x,z]=coord(i);if(Math.hypot(x-target.x,z-target.z)<=r){end=i;break;}for(const [dx,dz] of [[0,-1],[1,0],[-1,0],[0,1]]){const X=x+dx,Z=z+dz;if(!free(X,Z))continue;const n=idx(X,Z);if(prev[n]!==-2)continue;if(ext&&Math.abs(a.suelo(X,Z)-a.suelo(x,z))>1.25)continue;prev[n]=i;q[t++]=n;}}if(end<0)return [];const out=[];for(let i=end;i>=0;i=prev[i])out.push(coord(i));return out.reverse();}
function goal(j){const a=j.area,p=j.partida,g=j.guardian;if(a.id==='exterior'){const n=p.piedras.findIndex(x=>!x);return n>=0?{key:'stone'+n,target:a.piedras[n],r:2.05,action:'read'}:{key:'entrance',target:{x:-12.4,z:-45},r:.6};}if(!p.inscripcion)return {key:'wall',target:a.inscripcion,r:2.0,action:'read'};if(!a.puerta.abierta){const rune=a.runas.find(r=>r.tipo===j.progresoRunas);return {key:'rune'+j.progresoRunas,target:rune,r:1.8,action:'rune'};}if(g.estado==='muerto')return {key:'map',target:a.altar,r:2.2,action:'map'};if(g.estado==='muriendo')return null;if(g.estado==='dormido')return {key:'arena',target:{x:0,z:celdaZ(9)-1},r:.7};return {key:'boss',target:g,r:3.1,action:'fight'};}
const oldInput=J.leerEntrada;J.leerEntrada=function(){const e=oldInput.call(this);if(!active(this))return e;Object.assign(e,{x:0,y:0,correr:false,saltar:false,atacar:false,esquivar:false,usar:false});const p=this.jugador,a=this.area,obj=goal(this);if(!obj)return e;let target=obj.target,d=Math.hypot(target.x-p.x,target.z-p.z);let enemy=this.cangrejos.find(c=>!c.muerto&&Math.hypot(c.x-p.x,c.z-p.z)<3.3&&this.veA(p.x,p.z,c.x,c.z));if(enemy){e.atacar=true;return e;}if(obj.action==='fight'){if(d<4.0){e.atacar=true;if(this.guardian.ondas.some(o=>Math.abs(d-o.r)<1.6))e.saltar=true;return e;}tour.path=[];tour.key='';}else if(d<=obj.r+.12){resetPath();if(obj.action){const it=this.interaccion();if(obj.action==='read'&&it&&((obj.key==='wall'&&it.texto==='Leer el muro')||it.texto==='Leer la '+target.titulo))e.usar=true;else if(obj.action==='rune'&&it?.texto==='Tocar la runa: '+target.nombre)e.usar=true;else if(obj.action==='map'&&it?.texto==='Tomar el mapa antiguo')e.usar=true;}return e;}
 let dx,dz;if(obj.action==='fight'){dx=target.x-p.x;dz=target.z-p.z;}else{if(tour.key!==obj.key||!tour.path.length){tour.key=obj.key;tour.path=route(a,p,target,obj.r);if(!tour.path.length){tour.retry++;if(tour.retry>3){tour.fail=true;this.pausar();this.panel('<h2>Recorrido detenido</h2><p>No se encontró una ruta segura hacia la siguiente misión. Puedes reintentar o volver al menú.</p>',[['Reintentar',()=>{resetPath();tour.fail=false;this.reanudar();},'principal'],['Menú principal',()=>this.menuPrincipal()]]);}return e;}}while(tour.path.length>1&&Math.hypot(tour.path[0][0]-p.x,tour.path[0][1]-p.z)<.42)tour.path.shift();const w=tour.path[0];dx=w[0]-p.x;dz=w[1]-p.z;}
 const l=Math.hypot(dx,dz)||1,s=Math.min(.73,l*1.5),fx=Math.sin(this.camYaw),fz=Math.cos(this.camYaw);e.y=(dx*fx+dz*fz)/l*s;e.x=(-dx*fz+dz*fx)/l*s;if(a.id==='cueva'&&[...a.pinchos,...a.fuegos,...a.hachas].some(t=>Math.hypot(p.x-t.x,p.z-t.z)<2.4))e.saltar=true;return e;};

const oldUpdate = J.actualizar;
J.actualizar = function(dt) {
  if (!active(this)) return oldUpdate.call(this, dt);
  if (!horizontal.matches) return;

  const p = this.jugador;
  const areaAnterior = this.area;
  if (this.estado === 'lectura') {
    const duracion = Math.max(5, Math.min(13, (this.lecturaDatos?.texto?.length || 0) / 12));
    if (this.t - this.lecturaT > duracion) this.cerrarLectura();
  }
  if (this.estado === 'jugando') {
    if (tour.last && tour.key && Math.hypot(tour.last.x - p.x, tour.last.z - p.z) < .035) tour.stuck += dt;
    else tour.stuck = 0;
    if (tour.stuck > 2.5) resetPath();
    tour.last = { x: p.x, z: p.z };
  }
  const resultado = oldUpdate.call(this, dt);
  if (active(this) && areaAnterior !== this.area) resetPath();
  return resultado;
};

window.RecorridoVirtual = {
  start: () => intro(J),
  route,
  goal,
  estado: () => ({ active: tour.active, key: tour.key, path: tour.path.length, fail: tour.fail }),
};
})();
