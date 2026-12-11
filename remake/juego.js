import * as THREE from './vendor/three.module.js';
import { createCoast } from './coast.js';
import { createHero, preloadHeroes } from './hero.js';
import { createCrab } from './enemy.js';
import { createCave, createGuardian, createStele } from './caverna.js';

const $ = id => document.getElementById(id);
function texto(el, valor) {
  if (el.textContent !== valor) el.textContent = valor;
}
const lienzo = $('lienzo');
const dialogo = $('dialogo');
const movil = matchMedia('(pointer:coarse)').matches || navigator.maxTouchPoints > 1;
document.body.classList.toggle('tactil', movil);
const teclas = new Set();
const vector = new THREE.Vector3(), brazo = new THREE.Vector3(), vista = new THREE.Vector3();
const camara = new THREE.PerspectiveCamera(53, 1, .075, 240);
const rangos = THREE.MathUtils;
const joy = { id: null, x: 0, y: 0 };
const partidas = {};
const disponibles = new Map();
const costaHitos = [
  { x: -1.3, z: 11, nombre: 'Piedra de la Marea', texto: 'Antes de que hubiera luz en el cielo, ya cantaba la OLA.' },
  { x: 3, z: 0, nombre: 'Piedra del Ocaso', texto: 'La LUNA no se atreve a salir hasta que el SOL se ha ido.' },
  { x: -2, z: -10, nombre: 'Piedra del Faro', texto: 'Quien escuche las tres verá abrirse la boca del cerro. Canta cada voz en el orden en que llegó.' },
];
const nombresRunas = ['Ola', 'Sol', 'Luna'];
const ubicacionEntrada = { x: 0, z: -18.3 };
const ubicacionMapa = { x: 0, z: -25.2 };
let motor, area, protagonista, actor, sesion, etapa = 'portada';
let personaje = 'roberto', mirada = 0, inclinacion = -.11, ajustarCamara = true;
let vistaArrastre = null, t = 0, anterior = 0, ultimoAviso = 0, enPausa = false;

function enPantalla(objetivo, altura) {
  const y = area.height(objetivo.x, objetivo.z) + altura;
  vista.set(objetivo.x, y, objetivo.z).project(camara);
  const px = (vista.x * .5 + .5) * lienzo.clientWidth;
  const py = (.5 - vista.y * .5) * lienzo.clientHeight;
  return { px, py, visible: vista.z > -1 && vista.z < 1 && Math.abs(vista.x) < .94 && Math.abs(vista.y) < .91 };
}

function avisar(texto, tiempo = 3.1) {
  ultimoAviso = t + tiempo;
  $('notificacion').textContent = texto;
  $('notificacion').hidden = false;
}

function panel(lugar, titulo, texto, botones, cancelable = true) {
  enPausa = true;
  teclas.clear();
  limpiarPalanca();
  vistaArrastre = null;
  $('dialogoLugar').textContent = lugar;
  $('dialogoTitulo').textContent = titulo;
  $('dialogoTexto').textContent = texto;
  const contenedor = $('dialogoBotones');
  contenedor.replaceChildren();
  for (let i = 0; i < botones.length; i++) {
    const [nombre, accion] = botones[i];
    const boton = document.createElement('button');
    boton.type = 'button';
    boton.textContent = nombre;
    if (i === 0) boton.className = 'primario';
    boton.onclick = () => {
      dialogo.close();
      enPausa = false;
      accion();
    };
    contenedor.append(boton);
  }
  dialogo.oncancel = e => { if (!cancelable) e.preventDefault(); };
  dialogo.onclose = () => { if (!dialogo.open) enPausa = false; };
  if (!dialogo.open) dialogo.showModal();
}

function crearEnemigo(crear, tipo, x, z, suelo, scene) {
  const arte = crear();
  const jefe = tipo === 'guardián';
  arte.root.position.set(x, suelo(x,z), z);
  scene.add(arte.root);
  return { ...arte, x, z, tipo, jefe, vida: jefe ? 210 : 65, espera: .7, preparando: 0, golpe: 0, herida: 0, muerto: 0 };
}

function emplazar(area, elemento, punto) {
  elemento.position.set(punto.x, area.height(punto.x, punto.z), punto.z);
  area.scene.add(elemento);
}

function hacerCosta() {
  const scene = new THREE.Scene();
  const datos = createCoast(scene);
  const nivel = { ...datos, scene, id: 'costa', min: -23, max: 24.8 };
  nivel.hitos = costaHitos.map((punto, i) => {
    const estela = createStele(i);
    emplazar(nivel, estela.root, punto);
    return estela;
  });
  nivel.enemigos = [
    crearEnemigo(createCrab, 'cangrejo', -4.0, 6.8, nivel.height, scene),
    crearEnemigo(createCrab, 'cangrejo', 4.4, -5.9, nivel.height, scene),
  ];
  return nivel;
}

function hacerCaverna() {
  const scene = new THREE.Scene();
  const nivel = { ...createCave(scene), scene, id: 'cueva', min: -27, max: 13 };
  const posiciones = [{x:-2.8,z:1.5},{x:0,z:-1.8},{x:2.8,z:1.5}];
  nivel.runas = posiciones.map((punto, i) => {
    const estela = createStele(i, 'runa');
    emplazar(nivel, estela.root, punto);
    return estela;
  });
  const pergamino = new THREE.Group();
  const soporte = new THREE.Mesh(new THREE.CylinderGeometry(.66,.8,.94,18), new THREE.MeshStandardMaterial({ color:0x62605a, roughness:.81 }));
  soporte.position.y = .47;
  const plano = new THREE.Mesh(new THREE.BoxGeometry(.70,.06,.46), new THREE.MeshStandardMaterial({ color:0xd4a472, roughness:.83 }));
  plano.position.set(.03,.955,.018);
  plano.rotation.y = -.13;
  const ara = new THREE.PointLight(0xffca80, 8, 8);
  ara.position.set(0,2,1);
  pergamino.add(soporte, plano, ara);
  emplazar(nivel, pergamino, ubicacionMapa);
  nivel.enemigos = [crearEnemigo(createGuardian, 'guardián', 0, -18.4, nivel.height, scene)];
  nivel.jefe = nivel.enemigos[0];
  return nivel;
}

function restaurar(nivel) {
  for (const enemigo of nivel.enemigos) {
    enemigo.vida = enemigo.jefe ? 210 : 65;
    enemigo.espera = .7;
    enemigo.preparando = enemigo.golpe = enemigo.herida = enemigo.muerto = 0;
    enemigo.root.position.set(enemigo.x, nivel.height(enemigo.x, enemigo.z), enemigo.z);
  }
  for (const estela of nivel.hitos || nivel.runas) estela.activate(false);
  if (nivel.losa) nivel.losa.position.y = 1.55;
}

function entrar(id) {
  area = partidas[id] || (partidas[id] = id === 'costa' ? hacerCosta() : hacerCaverna());
  restaurar(area);
  area.scene.add(protagonista.root);
  actor = {
    x: 0, z: id === 'costa' ? 19 : 10.6, angulo: Math.PI, vida: 100,
    ataque: 0, esquiva: 0, golpeAplicado: false, rapidez: 0, herida: 0,
  };
  actor.y = area.height(actor.x, actor.z);
  protagonista.root.position.set(actor.x, actor.y, actor.z);
  protagonista.root.rotation.y = actor.angulo;
  sesion.runas = 0;
  mirada = 0;
  inclinacion = -.11;
  ajustarCamara = true;
  enPausa = false;
  $('notificacion').hidden = true;
  etapa = 'jugando';
  hud();
}

function empezar() {
  if (!motor || etapa === 'jugando') return;
  $('inicio').hidden = true;
  $('hud').hidden = false;
  sesion = { piedras: new Set() };
  protagonista = disponibles.get(personaje);
  if (!protagonista) {
    protagonista = createHero({id:personaje});
    disponibles.set(personaje, protagonista);
  }
  audio.iniciar();
  entrar('costa');
  avisar(movil ? 'Arrastra para mirar. Usa el mando táctil para moverte.' : 'Sigue el sendero hacia las piedras antiguas.', 4.5);
}

function volver() {
  etapa = 'portada';
  $('hud').hidden = true;
  $('inicio').hidden = false;
  teclas.clear();
  limpiarPalanca();
  audio.zona('costa');
}

function opciones() {
  if (area.id === 'costa') {
    if (sesion.piedras.size === 3) return [{ ...ubicacionEntrada, nombre: 'Abrir la caverna', tipo: 'entrada' }];
    return costaHitos.flatMap((p, i) => sesion.piedras.has(i) ? [] : [{...p, tipo:'piedra', i}]);
  }
  if (sesion.runas < 3) {
    return [{x:-2.8,z:1.5},{x:0,z:-1.8},{x:2.8,z:1.5}].map((p,i)=>({ ...p, i, nombre:'Tocar la runa de '+nombresRunas[i], tipo:'runa' }));
  }
  return area.jefe.vida > 0 ? [] : [{ ...ubicacionMapa, nombre:'Tomar el mapa antiguo', tipo:'mapa' }];
}

function distancia(x, z, p) { return Math.hypot(x - p.x, z - p.z); }

function masCerca() {
  return opciones().sort((a, b) => distancia(actor.x,actor.z,a) - distancia(actor.x,actor.z,b))[0];
}

function usar() {
  if (!activo()) return;
  const objetivo = masCerca();
  if (!objetivo || distancia(actor.x,actor.z,objetivo) > 2.05) return;
  if (objetivo.tipo === 'piedra') {
    sesion.piedras.add(objetivo.i);
    area.hitos[objetivo.i].activate(true);
    audio.tono(315, .26, .11);
    panel('Inscripción antigua', objetivo.nombre, '«' + objetivo.texto + '»', [['Continuar', () => {}]]);
  } else if (objetivo.tipo === 'entrada') {
    entrar('cueva');
    audio.zona('cueva');
    panel('El misterio del Faro', 'La caverna', 'Las tres voces abren el camino. Recuerda qué hubo primero, qué llegó después y qué espera hasta el anochecer.', [['Entrar', () => {}]]);
  } else if (objetivo.tipo === 'runa') {
    if (objetivo.i === sesion.runas) {
      sesion.runas++;
      area.runas[objetivo.i].activate(true);
      audio.tono(220 + 90*sesion.runas,.23,.13);
      avisar(sesion.runas === 3 ? 'La losa se alza. Algo se mueve en la oscuridad.' : 'La piedra responde a tu toque.');
    } else {
      sesion.runas = 0;
      for (const estela of area.runas) estela.activate(false);
      audio.tono(92,.18,.13);
      avisar('Las runas vuelven a apagarse. Prueba el orden de las inscripciones.');
    }
  } else {
    etapa = 'final';
    audio.tono(395,.46,.15);
    panel('Capítulo completado', 'El mapa antiguo', 'El Guardián de Piedra ha caído. Sobre el mapa aparece un rumbo hacia la Isla del Medio.', [
      ['Volver al inicio', volver],
      ['Repetir capítulo', () => { volver(); empezar(); }],
    ], false);
  }
}

function pausa() {
  if (!activo()) return;
  panel('El misterio del Faro','Pausa','Continúa desde donde te quedaste.',[['Continuar',()=>{}],['Volver al inicio',volver]]);
}

function activo() { return etapa === 'jugando' && !enPausa && !dialogo.open; }

function atacar() {
  if (!activo() || actor.ataque > 0 || actor.esquiva > 0) return;
  actor.ataque = .48;
  actor.golpeAplicado = false;
  audio.ruido(.12, 1250, .12);
}

function rodar() {
  if (!activo() || actor.esquiva > 0 || actor.ataque > .17) return;
  actor.esquiva = .38;
  audio.ruido(.16, 410, .10);
}

function limites(x,z) {
  if (z < area.min || z > area.max) return false;
  if (area.id === 'costa') {
    if (Math.abs(x) > 17.8) return false;
    return costaHitos.every(p => distancia(x,z,p) > .48);
  }
  if (Math.abs(x) > area.ancho(z) - .3) return false;
  if (z > -5.6 && z < -4.0 && (sesion.runas < 3 || Math.abs(x) > 1.13)) return false;
  return true;
}

function recta(x, z, dx, dz) {
  if (limites(x+dx,z+dz)) return [x+dx,z+dz];
  if (limites(x+dx,z)) return [x+dx,z];
  if (limites(x,z+dz)) return [x,z+dz];
  return [x,z];
}

function giro(angulo, meta, fraccion) {
  return angulo + Math.atan2(Math.sin(meta-angulo),Math.cos(meta-angulo))*fraccion;
}

function mover(dt) {
  const izq = Number(teclas.has('KeyA') || teclas.has('ArrowLeft'));
  const der = Number(teclas.has('KeyD') || teclas.has('ArrowRight'));
  const frente = Number(teclas.has('KeyW') || teclas.has('ArrowUp'));
  const atras = Number(teclas.has('KeyS') || teclas.has('ArrowDown'));
  const h = der - izq + joy.x, v = frente - atras - joy.y;
  let dx = Math.cos(mirada)*h + Math.sin(mirada)*v;
  let dz = Math.sin(mirada)*h - Math.cos(mirada)*v;
  const largo = Math.hypot(dx,dz), impulso = actor.esquiva > 0;
  if (largo > .045) {
    const norma = Math.max(1,largo);
    dx /= norma; dz /= norma;
    actor.angulo = giro(actor.angulo, Math.atan2(dx,dz), 1-Math.exp(-20*dt));
  } else if (impulso) {
    dx = Math.sin(actor.angulo); dz = Math.cos(actor.angulo);
  } else {
    dx = dz = 0;
  }
  const paso = (impulso ? 7.2 : actor.ataque > .25 ? 1.1 : 3.55) * dt;
  const [x,z] = recta(actor.x,actor.z,dx*paso,dz*paso);
  actor.rapidez = rangos.lerp(actor.rapidez, Math.min(1,Math.hypot(x-actor.x,z-actor.z)/(3.55*dt)), 1-Math.exp(-13*dt));
  actor.x = x;
  actor.z = z;
  actor.y = area.height(x,z);
  protagonista.root.position.set(x,actor.y,z);
  protagonista.root.rotation.y = actor.angulo;
}

function pelea(dt) {
  actor.ataque = Math.max(0, actor.ataque - dt);
  actor.esquiva = Math.max(0, actor.esquiva - dt);
  actor.herida = Math.max(0, actor.herida - dt);
  const golpeNuevo = actor.ataque > 0 && actor.ataque < .33 && !actor.golpeAplicado;
  if (golpeNuevo) actor.golpeAplicado = true;
  for (const e of area.enemigos) {
    const p = e.root.position;
    const d = Math.hypot(actor.x-p.x,actor.z-p.z);
    const a = Math.atan2(actor.x-p.x,actor.z-p.z);
    const rango = e.jefe ? 2.65 : 1.72;
    const larga = e.jefe ? 11.2 : 6.9;
    let mueve = false;
    if (e.vida <= 0) {
      e.muerto = Math.min(2,e.muerto+dt);
    } else {
      if (golpeNuevo && d < (e.jefe ? 2.9 : 2.10) && Math.cos(actor.angulo-a-Math.PI) > -.05) {
        e.vida = Math.max(0,e.vida- (e.jefe ? 36 : 34));
        e.herida = .18;
        audio.ruido(.18, e.jefe ? 195 : 360, .21);
        if (!e.vida && e.jefe) avisar('El Guardián ha caído. El mapa está en el altar.');
      }
      if (e.vida > 0) {
        e.espera = Math.max(0,e.espera-dt);
        e.herida = Math.max(0,e.herida-dt);
        e.golpe = Math.max(0,e.golpe-dt);
        if (d < larga) {
          e.root.rotation.y = giro(e.root.rotation.y,a,1-Math.exp(-9*dt));
          if (e.preparando > 0) {
            e.preparando = Math.max(0,e.preparando-dt);
            if (e.preparando === 0) {
              e.golpe = .27;
              e.espera = e.jefe ? 1.45 : 1.2;
              audio.ruido(.19,e.jefe ? 105 : 220,.17);
              if (d < rango && !actor.esquiva && !actor.herida) {
                actor.vida = Math.max(0,actor.vida-(e.jefe ? 22 : 13));
                actor.herida = .48;
                if (actor.vida > 0) avisar('Esquiva cuando el enemigo prepare un golpe.',2.2);
              }
            }
          } else if (d > rango*.86 && !e.golpe) {
            const rapidez = Math.min(d-rango*.82,(e.jefe ? 1.05 : 1.48)*dt);
            const [x,z] = recta(p.x,p.z,Math.sin(a)*rapidez,Math.cos(a)*rapidez);
            p.set(x,area.height(x,z),z);
            mueve = rapidez > .004;
          } else if (!e.espera) {
            e.preparando = e.jefe ? 1.03 : .63;
          }
        } else if (e.preparando > 0) {
          e.preparando = 0;
          e.espera = .3;
        }
      }
    }
    e.update(t,{
      moving:mueve, windup:e.preparando ? 1-e.preparando/(e.jefe ? 1.03 : .63) : 0,
      strike:e.golpe/.27, hit:e.herida/.18, dead:e.muerto,
    });
  }
  if (actor.vida === 0) {
    etapa = 'derrota';
    panel('El misterio del Faro','Has caído','Regresa al inicio de esta zona para volver a intentarlo.',[
      ['Reintentar',()=>entrar(area.id)],['Volver al inicio',volver],
    ],false);
  }
}

function cam(dt) {
  const distanciaCamara = area.id === 'costa' ? 4.2 : 3.4;
  const cos = Math.cos(mirada), sin = Math.sin(mirada);
  const hombro = .73;
  const altura = actor.y+1.48;
  brazo.set(actor.x - sin*distanciaCamara + cos*hombro, altura+1.08+inclinacion*3.1, actor.z + cos*distanciaCamara + sin*hombro);
  if (area.id === 'cueva') brazo.x = rangos.clamp(brazo.x,-area.ancho(brazo.z)*.73,area.ancho(brazo.z)*.73);
  brazo.y = Math.max(brazo.y, area.height(brazo.x,brazo.z)+.78);
  if (ajustarCamara) {
    camara.position.copy(brazo);
    ajustarCamara = false;
  } else camara.position.lerp(brazo,1-Math.exp(-12*dt));
  vector.set(actor.x+sin*1.4+cos*.54, altura-inclinacion*.7,actor.z-cos*1.4+sin*.54);
  camara.lookAt(vector);
  camara.updateMatrixWorld();
}

function hud() {
  if (!actor || !area) return;
  const exterior = area.id === 'costa';
  $('energia').value = actor.vida;
  texto($('misionLugar'), exterior ? 'Costa del Faro' : 'Caverna');
  texto($('misionTexto'), exterior
    ? sesion.piedras.size < 3 ? 'Lee las piedras antiguas · ' + sesion.piedras.size + '/3' : 'Encuentra la entrada de la caverna'
    : sesion.runas < 3 ? 'Descifra las runas · ' + sesion.runas + '/3' : area.jefe.vida ? 'Vence al Guardián de Piedra' : 'Recoge el mapa antiguo');
  const elegido = masCerca();
  const pista = $('pistaAccion'), baliza = $('baliza');
  const d = elegido ? distancia(actor.x,actor.z,elegido) : Infinity;
  pista.hidden = d > 2.05;
  if (!pista.hidden) texto(pista, (movil ? '' : 'E · ') + elegido.nombre);
  const marca = elegido && d > 2.05 ? enPantalla(elegido, 2.25) : null;
  baliza.hidden = !marca?.visible;
  if (!baliza.hidden) {
    baliza.style.left = marca.px + 'px';
    baliza.style.top = marca.py + 'px';
    texto(baliza.lastElementChild, Math.ceil(d) + ' m');
  }
  $('jefe').hidden = exterior || !area.jefe.vida || actor.z > -8.6;
  if (!$('jefe').hidden) $('saludJefe').value = area.jefe.vida / 2.1;
  if (t > ultimoAviso) $('notificacion').hidden = true;
}

function animar(dt) {
  area.update?.(t);
  if (!activo()) return;
  mover(dt);
  pelea(dt);
  if (area.losa) area.losa.position.y = rangos.lerp(area.losa.position.y, sesion.runas === 3 ? 5.1 : 1.55,1-Math.exp(-2*dt));
  protagonista.update(t,{
    speed:actor.rapidez * 3.55, attack:actor.ataque ? Math.sin(Math.PI*actor.ataque/.48) : 0,
    dodge:actor.esquiva ? Math.sin(Math.PI*actor.esquiva/.38) : 0,
  });
  cam(dt);
  hud();
}

function cuadro(ahora) {
  requestAnimationFrame(cuadro);
  const dt = Math.min(.042, Math.max(.001,(ahora-anterior)*.001));
  anterior = ahora;
  if (etapa === 'portada' || !area) return;
  if (!enPausa && !dialogo.open) t += dt;
  animar(dt);
  motor.render(area.scene,camara);
}

function ajustar() {
  if (!motor) return;
  const w = Math.max(1,innerWidth), h = Math.max(1,innerHeight);
  motor.setPixelRatio(Math.min(devicePixelRatio || 1, movil ? 1.15 : 1.55));
  motor.setSize(w,h,false);
  camara.aspect = w/h;
  camara.updateProjectionMatrix();
}

function limpiarPalanca() {
  joy.id = null;
  joy.x = joy.y = 0;
  $('palanca').firstElementChild.style.transform = '';
}

function palanca(e) {
  const bounds = $('palanca').getBoundingClientRect();
  const dx = e.clientX-bounds.left-bounds.width/2, dy = e.clientY-bounds.top-bounds.height/2;
  const radio = 34, q = Math.max(radio,Math.hypot(dx,dy));
  joy.x = dx/q;
  joy.y = dy/q;
  $('palanca').firstElementChild.style.transform = 'translate('+joy.x*radio+'px,'+joy.y*radio+'px)';
}

const audio = {
  ctx:null, ambiente:null, buffer:null,
  iniciar() {
    if (this.ctx) { this.ctx.resume().catch(()=>{}); this.zona('costa'); return; }
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    try {
      this.ctx = new Audio();
      this.ctx.resume().catch(()=>{});
      const longitud = Math.floor(this.ctx.sampleRate*3.4);
      this.buffer = this.ctx.createBuffer(1,longitud,this.ctx.sampleRate);
      const data = this.buffer.getChannelData(0);
      let valor = 0;
      for (let i=0;i<longitud;i++) {
        valor = valor*.91 + (Math.random()*2-1)*.09;
        data[i] = valor;
      }
      const fuente = this.ctx.createBufferSource(), filtro = this.ctx.createBiquadFilter(), ganancia = this.ctx.createGain();
      fuente.buffer = this.buffer;
      fuente.loop = true;
      filtro.type = 'lowpass';
      ganancia.gain.value = .19;
      fuente.connect(filtro).connect(ganancia).connect(this.ctx.destination);
      fuente.start();
      this.ambiente = filtro;
      this.zona('costa');
    } catch { /* El juego se mantiene jugable sin salida de audio. */ }
  },
  zona(id) { if(this.ambiente) this.ambiente.frequency.setTargetAtTime(id==='costa'?370:74,this.ctx.currentTime,.19); },
  ruido(duracion,frecuencia,volumen) {
    if (!this.ctx || !this.buffer) return;
    const ahora = this.ctx.currentTime, ruido = this.ctx.createBufferSource(), filtro = this.ctx.createBiquadFilter(), ganancia = this.ctx.createGain();
    ruido.buffer = this.buffer;
    filtro.type = 'lowpass';
    filtro.frequency.value = frecuencia;
    ganancia.gain.setValueAtTime(volumen,ahora);
    ganancia.gain.exponentialRampToValueAtTime(.001,ahora+duracion);
    ruido.connect(filtro).connect(ganancia).connect(this.ctx.destination);
    ruido.start(ahora,Math.random()*2,duracion);
  },
  tono(frecuencia,duracion,volumen) {
    if (!this.ctx) return;
    const ahora = this.ctx.currentTime, oscilador = this.ctx.createOscillator(), ganancia = this.ctx.createGain();
    oscilador.frequency.value = frecuencia;
    ganancia.gain.setValueAtTime(.001,ahora);
    ganancia.gain.exponentialRampToValueAtTime(volumen,ahora+.034);
    ganancia.gain.exponentialRampToValueAtTime(.001,ahora+duracion);
    oscilador.connect(ganancia).connect(this.ctx.destination);
    oscilador.start(ahora);
    oscilador.stop(ahora+duracion);
  },
};

$('palanca').addEventListener('pointerdown', e => {
  if (!activo() || joy.id !== null) return;
  joy.id = e.pointerId;
  $('palanca').setPointerCapture(e.pointerId);
  palanca(e);
});
$('palanca').addEventListener('pointermove',e=>{if (joy.id===e.pointerId) palanca(e);});
for (const evento of ['pointerup','pointercancel','lostpointercapture']) $('palanca').addEventListener(evento,e=>{if (joy.id===e.pointerId) limpiarPalanca();});
lienzo.addEventListener('pointerdown', e => {
  if (!activo() || vistaArrastre || e.button !== 0) return;
  vistaArrastre = {id:e.pointerId,x:e.clientX,y:e.clientY,d:0,raton:e.pointerType==='mouse'};
  lienzo.setPointerCapture(e.pointerId);
});
lienzo.addEventListener('pointermove',e=>{
  if (!vistaArrastre || vistaArrastre.id!==e.pointerId || !activo()) return;
  const move = vistaArrastre, x=e.clientX-move.x, y=e.clientY-move.y;
  move.x=e.clientX; move.y=e.clientY; move.d+=Math.hypot(x,y);
  mirada += x*.0049;
  inclinacion = rangos.clamp(inclinacion + y*.0031,-.30,.64);
});
for (const evento of ['pointerup','pointercancel','lostpointercapture']) lienzo.addEventListener(evento,e=>{
  if (vistaArrastre?.id!==e.pointerId) return;
  if (evento==='pointerup' && vistaArrastre.raton && vistaArrastre.d<6) atacar();
  vistaArrastre=null;
});
window.addEventListener('keydown', e => {
  if (!activo() || e.altKey || e.metaKey || e.ctrlKey) return;
  teclas.add(e.code);
  if (e.code.startsWith('Arrow')) e.preventDefault();
  if (e.repeat) return;
  if (e.code==='KeyE') usar();
  if (e.code==='Space' || e.code==='KeyF') { e.preventDefault(); atacar(); }
  if (e.code==='ShiftLeft' || e.code==='ShiftRight') rodar();
  if (e.code==='Escape') pausa();
});
window.addEventListener('keyup',e=>teclas.delete(e.code));
window.addEventListener('blur',()=>{teclas.clear();limpiarPalanca();vistaArrastre=null;});
window.addEventListener('resize',ajustar);
$('jugar').onclick=empezar;
$('pausa').onclick=pausa;
$('usar').onclick=usar;
$('atacar').onclick=atacar;
$('esquivar').onclick=rodar;
for (const boton of document.querySelectorAll('[data-personaje]')) boton.onclick=()=>{
  personaje = boton.dataset.personaje;
  for (const otro of document.querySelectorAll('[data-personaje]')) otro.setAttribute('aria-pressed',String(otro===boton));
};

try {
  motor = new THREE.WebGLRenderer({ canvas:lienzo,antialias:!movil,powerPreference:'high-performance' });
  motor.outputColorSpace = THREE.SRGBColorSpace;
  motor.toneMapping = THREE.ACESFilmicToneMapping;
  motor.toneMappingExposure = 1.08;
  motor.shadowMap.enabled = true;
  motor.shadowMap.type = THREE.PCFSoftShadowMap;
  ajustar();
  preloadHeroes().catch(() => {});
  $('jugar').disabled = false;
  $('carga').textContent = 'Prueba jugable del remake · Capítulo 1';
  requestAnimationFrame(cuadro);
} catch {
  $('carga').textContent = 'El juego requiere un navegador con WebGL2 y aceleración gráfica.';
}
