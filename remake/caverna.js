import * as THREE from './vendor/three.module.js';

const textura = new THREE.TextureLoader().load(new URL('./assets/caverna/caliza.webp', import.meta.url).href);
textura.wrapS = textura.wrapT = THREE.RepeatWrapping;
textura.anisotropy = 4;
const roca = new THREE.MeshStandardMaterial({ color: 0x716257, map: textura, bumpMap: textura, bumpScale: .095, roughness: .93 });
const basalto = new THREE.MeshStandardMaterial({ color: 0x514b43, map: textura, bumpMap: textura, bumpScale: .075, roughness: .87 });
const cuarzo = new THREE.MeshStandardMaterial({ color: 0xffbb68, emissive: 0xff6f22, emissiveIntensity: .85, roughness: .38 });
const metal = new THREE.MeshStandardMaterial({ color: 0x292d2b, metalness: .64, roughness: .65 });

export function blob(color, roughness = .9) {
  return new THREE.MeshStandardMaterial({ color, map: textura, bumpMap: textura, bumpScale: .042, roughness });
}

function irregular(material, w, h, d, x, y, z, semilla = 0) {
  const geo = new THREE.IcosahedronGeometry(1, 4);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const a = p.getX(i), b = p.getY(i), c = p.getZ(i);
    const n = 1 + .11 * Math.sin(a * 8 + b * 3 - c * 5 + semilla) + .075 * Math.cos(b * 13 + c * 10 - a * 6);
    p.setXYZ(i, a * n, b * n, c * n);
  }
  p.needsUpdate = true;
  const m = new THREE.Mesh(geo, material);
  m.scale.set(w, h, d);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function placa(material, w, h, d, x, y, z) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

const simbolos = [
  [[-.38,-.1],[-.19,.11],[0,-.07],[.19,.12],[.38,-.09]],
  Array.from({ length: 21 }, (_, i) => [Math.cos(i * Math.PI / 10) * .24, Math.sin(i * Math.PI / 10) * .24]),
  Array.from({ length: 17 }, (_, i) => [-.045 + Math.cos(1.0 + i * .27) * .31, Math.sin(1.0 + i * .27) * .31]),
];

export function createStele(index, type = 'coast') {
  const g = new THREE.Group(), alta = type === 'coast';
  const base = irregular(basalto, alta ? .72 : .55, .22, .52, 0, .1, 0, index);
  g.add(base);
  const cuerpo = new THREE.Mesh(new THREE.ExtrudeGeometry(new THREE.Shape([
    new THREE.Vector2(-.42, .21), new THREE.Vector2(-.34, 1.54), new THREE.Vector2(-.09, 1.84),
    new THREE.Vector2(.27, 1.69), new THREE.Vector2(.39, .25),
  ]), { depth: .31, bevelEnabled: true, bevelSize: .058, bevelThickness: .07, bevelSegments: 3 }), roca);
  cuerpo.position.z = -.16;
  cuerpo.castShadow = cuerpo.receiveShadow = true;
  g.add(cuerpo);
  const luz = new THREE.MeshStandardMaterial({ color: 0x75d2c5, emissive: 0x39bbaa, emissiveIntensity: .46, roughness: .36 });
  const forma = new THREE.CatmullRomCurve3(simbolos[index].map(([x,y]) => new THREE.Vector3(x * .7, 1.12 + y, .220)));
  g.add(new THREE.Mesh(new THREE.TubeGeometry(forma, 24, .014, 5, false), luz));
  if (alta) {
    const lente = new THREE.PointLight(0x4cc5be, 1.7, 2.6, 2);
    lente.position.set(0, 1.06, .52);
    g.add(lente);
  }
  return { root: g, activate(estado) { luz.emissiveIntensity = estado ? 1.3 : .46; } };
}

function formaCueva(z) {
  const sala = THREE.MathUtils.smoothstep(-z, 2, 14);
  return { ancho: 4.5 + sala * 4.5, alto: 5.2 + sala * 3.2 };
}

export function createCave(scene) {
  scene.background = new THREE.Color(0x101617);
  scene.fog = new THREE.FogExp2(0x192220, .024);
  scene.add(new THREE.HemisphereLight(0xa8c6c4, 0x6d4e36, .65));
  const height = (x, z) => .047 * Math.sin(x * .84 + z * .35) + .052 * Math.cos(x * 1.14 - z * .55);
  const positions = [], uv = [], indices = [], anillos = 68, sectores = 44;
  for (let i = 0; i <= anillos; i++) {
    const z = 15 - i * .68;
    const { ancho, alto } = formaCueva(z);
    for (let j = 0; j <= sectores; j++) {
      const a = Math.PI * j / sectores;
      const deform = 1 + .07 * Math.sin(z * .71 + a * 8) + .041 * Math.sin(a * 31 - z * .83);
      const x = Math.cos(a) * ancho * deform;
      const y = -.44 + Math.pow(Math.sin(a), .68) * alto * deform;
      positions.push(x, y, z);
      uv.push(j / sectores * 9.5, i / anillos * 19);
      if (i < anillos && j < sectores) {
        const k = i * (sectores + 1) + j;
        indices.push(k,k+1,k+sectores+1,k+1,k+sectores+2,k+sectores+1);
      }
    }
  }
  const techo = new THREE.BufferGeometry();
  techo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  techo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  techo.setIndex(indices);
  techo.computeVertexNormals();
  const paredes = roca.clone();
  paredes.side = THREE.DoubleSide;
  const cueva = new THREE.Mesh(techo, paredes);
  cueva.receiveShadow = true;
  scene.add(cueva);

  const sueloGeo = new THREE.PlaneGeometry(20, 45, 24, 46);
  sueloGeo.rotateX(-Math.PI / 2);
  sueloGeo.translate(0, 0, -8);
  const vertices = sueloGeo.attributes.position, coordenadas = sueloGeo.attributes.uv;
  for (let i = 0; i < vertices.count; i++) {
    vertices.setY(i, height(vertices.getX(i), vertices.getZ(i)));
    coordenadas.setXY(i, coordenadas.getX(i)*11, coordenadas.getY(i)*23);
  }
  sueloGeo.computeVertexNormals();
  const suelo = new THREE.Mesh(sueloGeo, basalto);
  suelo.receiveShadow = true;
  scene.add(suelo);

  const ray = new THREE.DirectionalLight(0xc0dacd, 1.1);
  ray.position.set(2, 7, 14);
  ray.target.position.set(0, 0, 5);
  scene.add(ray, ray.target);
  const rebote = new THREE.PointLight(0xacc4c6, 32, 13, 2);
  rebote.position.set(-4, 4.5, -15.5);
  scene.add(rebote);
  for (const [x,z] of [[-3,8],[3,5],[-3,-1],[4,-12],[-5,-19],[5,-23]]) {
    const llama = new THREE.PointLight(0xffae68, 22, 12, 2);
    llama.position.set(x, 2.1, z);
    const soporte = placa(metal,.11,.8,.11,x,1.6,z);
    soporte.rotation.z = .19 * Math.sign(x);
    scene.add(soporte, irregular(cuarzo,.095,.20,.095,x,2.06,z,z), llama);
  }
  for (let i = 0; i < 70; i++) {
    const z = -27 + i * .57;
    const { ancho, alto } = formaCueva(z);
    const s = i % 2 ? 1 : -1;
    const x = s * (ancho - .6 - .55 * Math.sin(i * 2.3));
    const w = .29 + (.5 + Math.sin(i * 4.63) * .5) * 1.14;
    const r = irregular(i % 3 ? roca : basalto, w, .65 * w, .75 * w, x, .29 * w, z,i);
    r.rotation.y = i * .92;
    scene.add(r);
    if (i % 3 === 0) {
      scene.add(irregular(roca, .2 + w * .22, .6 + w * .92, .28 + w * .2,
        x * .69, alto * .75, z, i + 1));
    }
  }
  for (let i = 0; i < 9; i++) {
    const x = -8 + i*2;
    scene.add(irregular(i%2 ? roca : basalto, 2.3, 4.9+i%3*.7, 2.2,
      x, 2.95+i%3*.25, -30.9+i%2*.7, i*3));
  }
  for (const [x,z] of [[-5,-14],[6,-20],[-5,-23],[5,-22]]) {
    const orilla = Array.from({length:40},(_,i)=>{
      const a = i*Math.PI/20;
      const r = .85 + Math.sin(a*3+x)*.23 + Math.cos(a*5+z)*.11;
      return new THREE.Vector2(Math.cos(a)*r*1.18,Math.sin(a)*r*.68);
    });
    const humedad = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(orilla)),
      new THREE.MeshStandardMaterial({ color:0x39443f, metalness:.30, roughness:.30, transparent:true, opacity:.70, depthWrite:false }));
    humedad.rotation.x = -Math.PI / 2;
    humedad.position.set(x,height(x,z) + .022,z);
    scene.add(humedad);
  }
  const puerta = new THREE.Group();
  puerta.position.set(0, 0, -4.8);
  for (const x of [-1.68,1.68]) {
    puerta.add(irregular(roca,.91,2.9,1.38,x,1.9,0,x));
  }
  puerta.add(irregular(roca,2.1,.62,1.27,0,3.58,0,21));
  const losa = irregular(basalto,1.53,1.85,.49,0,1.55,.10,5);
  puerta.add(losa);
  scene.add(puerta);
  return { height, ancho: z => Math.min(formaCueva(z).ancho - .55, 8.1), losa };
}

export function createGuardian() {
  const root = new THREE.Group(), cuerpo = new THREE.Group(), brazos = [], piernas = [];
  root.add(cuerpo);
  cuerpo.add(irregular(basalto,.96,.83,.52,0,2.03,0,3));
  cuerpo.add(irregular(roca,.62,.41,.39,0,1.3,-.025,8));
  cuerpo.add(irregular(roca,.45,.54,.40,0,2.93,.03,5));
  cuerpo.add(irregular(basalto,.47,.225,.29,0,3.12,.26,7));
  for (const s of [-1,1]) {
    cuerpo.add(irregular(cuarzo,.10,.057,.045,s*.17,2.96,.415,s));
    cuerpo.add(irregular(roca,.47,.32,.40,s*.59,2.39,.06,5*s));
    const brazo = new THREE.Group();
    brazo.position.set(s*1.0,2.38,0);
    brazo.add(irregular(basalto,.36,.61,.34,s*.12,-.41,.02,9*s));
    brazo.add(irregular(roca,.32,.62,.34,s*.17,-1.09,.095,11*s));
    brazo.add(irregular(basalto,.38,.37,.35,s*.20,-1.55,.16,13*s));
    brazos.push(brazo);
    cuerpo.add(brazo);

    const pierna = new THREE.Group();
    pierna.position.set(s*.44,1.37,0);
    pierna.add(irregular(basalto,.33,.53,.36,s*.04,-.40,-.03,17*s));
    pierna.add(irregular(roca,.32,.44,.31,s*.065,-.94,0,2*s));
    pierna.add(irregular(basalto,.34,.20,.51,s*.071,-1.20,.20,3*s));
    piernas.push(pierna);
    cuerpo.add(pierna);
  }
  const grieta = new THREE.CatmullRomCurve3([
    [-.21,2.52,.40],[-.135,2.28,.471],[.05,2.20,.501],[-.015,1.99,.497],[.20,1.86,.483],
  ].map(v=>new THREE.Vector3(...v)));
  cuerpo.add(new THREE.Mesh(new THREE.TubeGeometry(grieta,26,.025,6,false),cuarzo));
  return {
    root,
    update(t, { moving = false, windup = 0, strike = 0, hit = 0, dead = 0 } = {}) {
      cuerpo.position.y = moving ? Math.sin(t*9)**2 * .065 : Math.sin(t*2)*.037;
      cuerpo.rotation.x = -.08 * windup + .33 * strike - Math.min(1,dead*1.45) * 1.50;
      cuerpo.rotation.z = .055 * hit;
      for (let i=0;i<2;i++) {
        const marcha = moving ? Math.sin(t*8.5+i*Math.PI) : 0;
        piernas[i].rotation.x = marcha * .28;
        brazos[i].rotation.x = -marcha * .26 - windup * 1.65 + strike * .23;
        brazos[i].rotation.z = (i ? 1 : -1) * (.14 + .29 * windup);
      }
    },
  };
}
