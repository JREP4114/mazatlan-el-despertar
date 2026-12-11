import * as THREE from './vendor/three.module.js';

const assetRoot = new URL('./assets/coast/', import.meta.url);
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, value) => {
  const t = clamp((value - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

function noise(x, z) {
  const ox = Math.floor(x), oz = Math.floor(z);
  const fx = smooth(0, 1, x - ox), fz = smooth(0, 1, z - oz);
  const hash = (a, b) => {
    const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
    return n - Math.floor(n);
  };
  return mix(mix(hash(ox, oz), hash(ox + 1, oz), fx),
    mix(hash(ox, oz + 1), hash(ox + 1, oz + 1), fx), fz);
}

function random(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

const shoreline = z => -25.8 + Math.sin(z * 0.087 + 0.35) * 2.6 + Math.sin(z * 0.21 - 0.12);
const pathCenter = z => Math.sin((z - 19) * 0.108) * 1.15;
const pathDistance = (x, z) => Math.abs(x - pathCenter(z));
const sunDirection = new THREE.Vector3(-0.65, 0.59, 0.34).normalize();

function height(x, z) {
  const path = 1 - smooth(2.05, 6.3, pathDistance(x, z));
  const rise = 0.82 + 4.05 * smooth(23, -31, z);
  const summit = 6.3 * Math.exp(-((x + 9) ** 2 / 260 + (z + 38) ** 2 / 245));
  const hillside = (noise(x * 0.10 + 12, z * 0.095) - 0.45) * 3.4;
  const surface = (noise(x * 0.52, z * 0.52) - 0.5) * 0.48;
  const crest = rise + summit + mix(hillside + surface, surface * 0.30, path);
  const edge = smooth(shoreline(z) - 5, shoreline(z) + 7.5, x);
  const ends = smooth(-96, -66, z) * (1 - smooth(41, 61, z));
  return mix(-3.8 + surface, crest, edge * ends);
}

function materials() {
  const loader = new THREE.TextureLoader();
  function texture(name, color = false) {
    const tex = loader.load(new URL(name + '.webp', assetRoot).href);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    if (color) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }
  function set(name) {
    const map = texture(name + '-albedo', true), normalMap = texture(name + '-normal');
    const orm = texture(name + '-orm');
    return { map, normalMap, aoMap: orm, roughnessMap: orm };
  }
  const ground = set('ground'), sand = set('sand');
  const landscape = new THREE.MeshStandardMaterial({
    ...ground, roughness: 0.94, aoMapIntensity: 0.37,
    vertexColors: true, normalScale: new THREE.Vector2(0.63, 0.63),
  });
  landscape.onBeforeCompile = shader => {
    shader.uniforms.sandColor = { value: sand.map };
    shader.uniforms.sandNormal = { value: sand.normalMap };
    shader.uniforms.sandORM = { value: sand.aoMap };
    shader.vertexShader = 'attribute float sandWeight; varying float vSand;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSand = sandWeight;');
    shader.fragmentShader = 'uniform sampler2D sandColor, sandNormal, sandORM; varying float vSand;\n' + shader.fragmentShader
      .replace('#include <map_fragment>', `diffuseColor *= mix(texture2D(map, vMapUv),
          texture2D(sandColor, vMapUv * 1.27), vSand);`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = roughness *
          mix(texture2D(roughnessMap, vRoughnessMapUv).g, texture2D(sandORM, vRoughnessMapUv * 1.27).g, vSand);`)
      .replace('#include <normal_fragment_maps>', `vec3 terrainNormal = mix(texture2D(normalMap, vNormalMapUv).xyz,
          texture2D(sandNormal, vNormalMapUv * 1.27).xyz, vSand) * 2.0 - 1.0;
        terrainNormal.xy *= normalScale;
        normal = normalize(tbn * terrainNormal);`);
  };
  const rock = new THREE.MeshStandardMaterial({ ...set('rock'), roughness: 1,
    aoMapIntensity: 0.63, normalScale: new THREE.Vector2(0.85, 0.85), color: new THREE.Color(1.12,1.08,1.01) });
  const plaster = new THREE.MeshStandardMaterial({ ...set('plaster'), color: new THREE.Color(1.15, 1.15, 1.13),
    roughness: 0.94, aoMapIntensity: 0.4, normalScale: new THREE.Vector2(0.49, 0.49) });
  const masonry = new THREE.MeshStandardMaterial({ ...set('wall'), roughness: 0.96,
    aoMapIntensity: 0.64, normalScale: new THREE.Vector2(0.77, 0.77) });
  return { landscape, rock, plaster, masonry };
}

function groundMesh(scene, material) {
  const geometry = new THREE.PlaneGeometry(108, 163, 139, 166);
  geometry.rotateX(-Math.PI / 2).translate(-7, 0, -17.5);
  const pos = geometry.attributes.position, uv = geometry.attributes.uv;
  const colors = [], weights = [];
  const tint = new THREE.Color(), mineral = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), y = height(x, z);
    pos.setY(i, y);
    uv.setXY(i, x / 5.0, -z / 5.0);
    const macro = noise(x * 0.10 + 3.0, z * 0.10);
    const margin = pathDistance(x, z) + noise(x * .40, z * .42) * 0.64;
    const footpath = 1 - smooth(1.1, 3.55, margin);
    const beach = 1 - smooth(0.5, 2.0, y);
    weights.push(clamp(footpath * .94 + beach * 0.85 + smooth(.45, .82, macro) * .56, 0, 1));
    tint.setRGB(0.82 + macro * 0.32, 0.79 + macro * 0.25, 0.75 + macro * 0.26);
    mineral.setRGB(0.68, 0.73, 0.64);
    tint.lerp(mineral, smooth(.66, .91, macro) * (1 - footpath) * .27);
    colors.push(tint.r, tint.g, tint.b);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('sandWeight', new THREE.Float32BufferAttribute(weights, 1));
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  scene.add(mesh);
}

const noiseGLSL = `
  float hash2(vec2 v) { return fract(sin(dot(v, vec2(127.1, 311.7))) * 43758.5453); }
  float noise2(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f*f*(3.0-2.0*f);
    return mix(mix(hash2(i), hash2(i+vec2(1.0,0.0)), u.x),
      mix(hash2(i+vec2(0.0,1.0)), hash2(i+vec2(1.0,1.0)), u.x), u.y);
  }
`;

function atmosphere(scene) {
  const horizon = new THREE.Color('#c4dcdf');
  scene.background = horizon;
  scene.fog = new THREE.FogExp2(horizon, 0.0064);
  const sky = new THREE.Mesh(new THREE.SphereGeometry(590, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthTest: false, depthWrite: false, fog: false, toneMapped: false,
    uniforms: { sun: {value: sunDirection}, horizon: {value: horizon}, blue: {value: new THREE.Color('#408ac5')} },
    vertexShader: `
      varying vec3 ray;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        ray = world.xyz - cameraPosition;
        gl_Position = projectionMatrix * viewMatrix * world;
        gl_Position.z = gl_Position.w * 0.9999;
      }
    `,
    fragmentShader: `
      varying vec3 ray;
      uniform vec3 horizon, blue, sun;
      ${noiseGLSL}
      void main() {
        vec3 d = normalize(ray);
        float y = max(d.y, 0.0), facing = max(dot(d, sun), 0.0);
        vec3 c = mix(horizon, blue, smoothstep(-0.05, 0.75, y));
        vec2 p = d.xz / (y+0.13) * vec2(1.7, 2.8) + vec2(19.4, 8.6);
        float billow = noise2(p)*0.57 + noise2(p*2.17)*0.28 + noise2(p*4.4)*0.15;
        float clouds = smoothstep(0.49, 0.68, billow) * smoothstep(0.04, 0.21, y) * (1.0 - smoothstep(0.57, 0.82, y));
        vec3 overcast = mix(vec3(0.68,0.76,0.81), vec3(0.95,0.93,0.87), smoothstep(0.48,0.73,billow));
        c = mix(c, overcast, clouds * 0.87);
        c += vec3(1.0,0.70,0.43) * (pow(facing, 13.0)*0.12 + pow(facing, 180.0)*0.22);
        c += vec3(1.0,0.91,0.71) * smoothstep(0.99949,0.99971,facing)*1.65;
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }
    `,
  }));
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  scene.add(sky);
}

function ocean(scene) {
  const uniforms = { time: {value: 0}, sun: {value: sunDirection},
    fogColor: {value: scene.fog.color}, fogDensity: {value: scene.fog.density} };
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(1280, 1280, 42, 42), new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
      uniform float time;
      varying vec3 waterWorld;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        world.y += 0.085*sin(world.x*0.28 + world.z*0.19 + time*0.9)
          + 0.06*sin(world.x*0.19-world.z*0.23+time*1.2);
        waterWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: `
      uniform float time, fogDensity;
      uniform vec3 sun, fogColor;
      varying vec3 waterWorld;
      ${noiseGLSL}
      void main() {
        vec2 p = waterWorld.xz;
        vec3 view = normalize(cameraPosition - waterWorld);
        float distanceToEye = distance(cameraPosition, waterWorld);
        float fine = 1.0 - smoothstep(22.0, 145.0, distanceToEye);
        float pattern = noise2(p*0.14), phase = 4.9 * noise2(p*0.28 + time*0.02);
        vec2 slope = cos(dot(p,vec2(0.33,0.21))+time*0.85+pattern*2.9)*vec2(0.059,0.042)
          + cos(dot(p,vec2(0.28,-0.47))+time*1.1+pattern*3.5)*vec2(0.044,-0.046)
          + fine*(cos(dot(p,vec2(2.2,0.75))+time*1.8+phase)*vec2(0.095,0.04)
          + cos(dot(p,vec2(-1.8,3.1))+time*0.88+phase*0.89)*vec2(-0.043,0.081));
        vec3 normal = normalize(vec3(-slope.x, 1.0, -slope.y));
        float fresnel = pow(1.0-clamp(dot(view,normal),0.0,1.0), 4.0);
        float coast = -25.8 + sin(p.y*0.087+0.35)*2.6 + sin(p.y*0.21-0.12);
        float shore = coast + mix(4.2,1.35,smoothstep(-22.0,30.0,-p.y));
        float offshore = shore-p.x;
        float deep = smoothstep(0.0, 67.0, max(0.0,offshore));
        vec3 turquoise = mix(vec3(0.034,0.35,0.32),vec3(0.012,0.155,0.25),deep);
        vec3 reflection = mix(vec3(0.20,0.41,0.56),vec3(0.32,0.50,0.61),fresnel);
        vec3 c = mix(turquoise, reflection, fresnel * 0.80);
        c += vec3(0.039,0.063,0.074) * pattern;
        float spec = max(dot(normal,normalize(sun+view)),0.0);
        c += vec3(0.96,0.76,0.48)*(pow(spec,98.0)*1.12 + pow(spec,22.0)*0.085);
        float surf = exp(-max(offshore,0.0)*0.48) * smoothstep(-1.8,0.1,offshore);
        surf *= smoothstep(-88.0,-66.0,p.y) * (1.0-smoothstep(41.0,59.0,p.y));
        float breakers = smoothstep(0.56,0.96,sin(offshore*3.9+time*1.49+sin(p.y*0.43)*0.86));
        float bubbles = smoothstep(0.2,0.72,noise2(p*3.7+vec2(time*0.17,0.6)));
        c = mix(c,vec3(0.69,0.87,0.83),surf*breakers*bubbles*0.83);
        float haze = 1.0 - exp(-pow(distanceToEye*fogDensity,2.0));
        c = mix(c, fogColor, min(haze, 0.95));
        gl_FragColor = vec4(c,1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  }));
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = -0.33;
  scene.add(sea);
  return uniforms;
}

function rockShape(variant) {
  const geometry = new THREE.SphereGeometry(1, 12, 8);
  const pos = geometry.attributes.position, uv = geometry.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const irregular = 0.88 + noise(x * 2.7 + y * 1.7 + 13 * variant, z * 3.3 - y * 2.0) * 0.32;
    const lean = 0.19 + variant * 0.026;
    pos.setXYZ(i, x * irregular - y * lean, y * irregular * 0.88 + 0.17 * x, z * irregular + y * 0.09);
    uv.setXY(i, uv.getX(i) * 2 + variant * .162, uv.getY(i) * 1.15 + variant * .079);
  }
  geometry.computeVertexNormals();
  return geometry;
}

function scatter(scene, geometry, material, list, shadow = false) {
  if (!list.length) return;
  const mesh = new THREE.InstancedMesh(geometry, material, list.length);
  const transform = new THREE.Object3D(), tint = new THREE.Color();
  list.forEach(({x, y, z, sx, sy, sz, yaw, roll = 0, shade = 1}, i) => {
    transform.position.set(x, y, z);
    transform.rotation.set(0, yaw, roll);
    transform.scale.set(sx, sy, sz);
    transform.updateMatrix();
    mesh.setMatrixAt(i, transform.matrix);
    tint.setRGB(shade, shade, shade);
    mesh.setColorAt(i, tint);
  });
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  scene.add(mesh);
}

function rocks(scene, mat) {
  const rand = random(701132);
  const fields = [[], [], []];
  for (let n = 0; n < 530; n++) {
    const x = mix(-35, 29, rand()), z = mix(-83, 49, rand());
    const y = height(x, z), d = pathDistance(x, z);
    if (y < -0.28 || (d < 2.45 && z > -25 && z < 24)) continue;
    if (z < -27 && z > -40 && x > -17 && x < 1) continue;
    const near = d < 6.4, coastal = x < shoreline(z) + 9.5, r = rand();
    const s = near ? mix(0.12, 0.50, r * r) : coastal ? mix(0.52, 2.75, r * r) : mix(0.36, 1.66, r * r);
    fields[n % fields.length].push({
      x, y: y + s * 0.16, z, sx: s, sy: s * mix(0.42, 0.78, rand()), sz: s * mix(0.62, 1.21, rand()),
      yaw: rand() * Math.PI * 2, roll: (rand() - 0.5) * 0.32, shade: mix(0.8, 1.37, rand()),
    });
  }
  // Irregular outcrops under the cliff and measured rocks alongside the beach.
  for (let i = 0; i < 42; i++) {
    const z = -76 + i * 2.65, x = shoreline(z) + mix(-0.67, 4.25, rand());
    const y = height(x, z), s = mix(0.35, 2.35, rand());
    fields[i % fields.length].push({
      x, y: y + 0.1, z, sx: s * 1.2, sy: s * 0.54, sz: s,
      yaw: rand() * Math.PI * 2, roll: (rand() - 0.5) * 0.19, shade: mix(.71, 1.1, rand()),
    });
  }
  const anchors = [
    [-5.3, 13.2, 0.77], [5.6, 9.7, 1.12], [-7.3, 0.3, 1.15],
    [7.8, -8.3, 1.5], [-6.8, -12.7, 1.09], [11.6, -9.2, 1.21],
  ];
  anchors.forEach(([x, z, s], i) => fields[i % fields.length].push({
    x, z, y: height(x,z) + s * .16, sx: s, sy: s * .72, sz: s * 0.73,
    yaw: rand() * Math.PI, shade: 1.11,
  }));
  fields.forEach((list, i) => scatter(scene, rockShape(i + 1), mat, list, true));
}

function shrubShape() {
  const rand = random(7019), positions = [], colors = [];
  const twig = new THREE.Color('#725844'), leaf = new THREE.Color(), lit = new THREE.Color('#a6a266');
  function triangle(a,b,c, color, light = 0) {
    positions.push(...a,...b,...c);
    for (const t of [0, light, light * .45]) {
      colors.push(mix(color.r,lit.r,t),mix(color.g,lit.g,t),mix(color.b,lit.b,t));
    }
  }
  for (let branch=0; branch<10; branch++) {
    const yaw = branch*2.4 + rand()*.4, reach = .17+rand()*.41, height = .34+rand()*.42;
    const cx = Math.cos(yaw), cz = Math.sin(yaw);
    const stem = t => [cx*reach*t, height*(.17*t+.83*Math.sin(t*1.4)), cz*reach*t];
    const tip = stem(1);
    triangle([-cz*.018,0,cx*.018],[cz*.018,0,-cx*.018],tip,twig);
    triangle([-cx*.018,0,-cz*.018],[cx*.018,0,cz*.018],tip,twig);
    for (let side=0; side<6; side++) {
      const t = .32 + side * .132;
      const [x,y,z] = stem(t);
      const a = yaw + (side%2 ? -1 : 1)*(.7+rand()*.71);
      const dx = Math.cos(a), dz = Math.sin(a), len = mix(.13,.27,rand());
      const w = len*mix(.25,.39,rand());
      const root = [x,y,z], end = [x+dx*len,y+len*.14,z+dz*len];
      const mid = [x+dx*len*.49,y+len*.28,z+dz*len*.49];
      const l = [mid[0]-dz*w,mid[1]-w*.44,mid[2]+dx*w];
      const r = [mid[0]+dz*w,mid[1]-w*.44,mid[2]-dx*w];
      leaf.set(rand()>.55?'#7b884c':'#567443');
      triangle(root,l,mid,leaf,.18);
      triangle(l,end,mid,leaf,.31);
      triangle(root,mid,r,leaf,.23);
      triangle(mid,end,r,leaf,.33);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors,3));
  geo.computeVertexNormals();
  return geo;
}

function foliageShape(kind) {
  if (kind === 2) return shrubShape();
  const rand = random(8102 + kind * 17), positions = [], colors = [];
  const color = new THREE.Color(), sunlight = new THREE.Color();
  const add = (a, b, c, base, turn) => {
    positions.push(...a, ...b, ...c);
    for (const [r, g, bl] of [[base.r, base.g, base.b],
      [mix(base.r, sunlight.r, turn), mix(base.g, sunlight.g, turn), mix(base.b, sunlight.b, turn)],
      [mix(base.r, sunlight.r, turn * .7), mix(base.g, sunlight.g, turn * .7), mix(base.b, sunlight.b, turn * .7)]]) {
      colors.push(r, g, bl);
    }
  };
  const agave = kind === 1;
  const count = agave ? 13 : 12;
  for (let leaf = 0; leaf < count; leaf++) {
    const azimuth = leaf * 2.39996 + rand() * 0.23, dx = Math.cos(azimuth), dz = Math.sin(azimuth);
    const inclination = agave ? mix(.45, 1.33, rand()) : mix(.35, .95, rand());
    const length = agave ? mix(.56, 1.05, rand()) : mix(.26, .63, rand());
    const broad = agave ? mix(.052, .10, rand()) : mix(.011, .024, rand());
    const spread = agave ? mix(0.008, .04, rand()) : mix(0.018, .12, rand());
    const origin = [dx * spread, 0, dz * spread];
    color.set(agave ? (rand() > .45 ? '#587d69' : '#718f74') :
      (rand() > .51 ? '#9e9762' : '#6c7c42'));
    sunlight.set(agave ? '#a4ae89' : '#beac6d');
    const strips = agave ? 5 : 3;
    const row = t => {
      const reach = t * inclination * length;
      const y = origin[1] + length * ((agave ? 0.73 : 1.10) * Math.sin(t * 1.50) - t * t * (agave ? .33 : .27));
      const mid = [origin[0] + dx * reach, y, origin[2] + dz * reach];
      const w = broad * Math.sin(Math.PI * (0.14 + 0.86 * t)) * (agave && Math.round(t*strips)%2 ? .83 : 1);
      const bend = agave ? w * .40 : w * .22;
      return { mid, l: [mid[0]-dz*w, y-bend, mid[2]+dx*w], r: [mid[0]+dz*w, y-bend, mid[2]-dx*w] };
    };
    let last = row(0);
    for (let seg = 1; seg <= strips; seg++) {
      const t = seg / strips, point = row(t), warmth = .13 + t * .46;
      if (agave) {
        add(last.mid, last.l, point.l, color, warmth);
        add(last.r, last.mid, point.mid, color, warmth * .41);
        if (seg < strips) {
          add(last.mid, point.l, point.mid, color, warmth);
          add(last.r, point.mid, point.r, color, warmth * .41);
        }
      } else {
        add(last.l, last.r, point.r, color, warmth);
        if (seg < strips) add(last.l, point.r, point.l, color, warmth);
      }
      last = point;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

function scrub(scene) {
  const rand = random(610032), patches = [[], [], []];
  const green = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.87, side: THREE.DoubleSide,
  });
  for (let i = 0; i < 900; i++) {
    const z = mix(-64, 43, rand()), x = mix(-31, 27, rand());
    const d = pathDistance(x, z), y = height(x,z);
    const cluster = noise(x * .20 + 4.7, z * .17);
    if (y < 0.24 || (d < 2.36 && z >= -28 && z < 26) || (z < -26 && z > -40 && x > -17 && x < 1)) continue;
    if (cluster < 0.41 && rand() < .76) continue;
    const species = i % 12 < 8 ? 0 : i % 12 < 10 ? 1 : 2;
    const s = species === 1 ? mix(.42, .96, rand()) : species === 0 ? mix(.49, 1.17, rand()) : mix(.66, 1.63, rand());
    patches[species].push({x, y: y - .04, z,
      sx: s, sy: s * mix(.8, 1.18, rand()), sz: s, yaw: rand() * Math.PI * 2, shade: mix(.68, 1.15, rand())});
  }
  for (const [x, z, s] of [[-3.3,14.1,1.18],[4.3,12.5,1.00],[-3.85,5.5,0.92],[5.9,-1.1,.95],[-4.5,-7.7,1.14],[4.8,-12.6,1.0]]) {
    patches[1].push({x, z, y: height(x,z)-.03, sx:s, sy:s, sz:s, yaw:rand()*6.28, shade:1.11});
  }
  patches.forEach((list, i) => scatter(scene, foliageShape(i), green, list, i === 2));
}

function batchBuilder(scene) {
  const batches = new Map();
  const position = new THREE.Vector3(), scale = new THREE.Vector3(1,1,1);
  const rotation = new THREE.Quaternion(), vertical = new THREE.Vector3(0,1,0);
  const matrix = new THREE.Matrix4();
  function add(geo, material, x, y, z, ry = 0) {
    position.set(x,y,z);
    rotation.setFromAxisAngle(vertical, ry);
    geo.applyMatrix4(matrix.compose(position, rotation, scale));
    if (!batches.has(material)) batches.set(material, []);
    batches.get(material).push(geo);
  }
  function box(mat, x,y,z, width,high,depth, yaw = 0, tile = 2.3) {
    const geo = new THREE.BoxGeometry(width, high, depth), n = geo.attributes.normal, p = geo.attributes.position, uv = geo.attributes.uv;
    for (let i=0; i<p.count; i++) {
      if (Math.abs(n.getY(i)) > .5) uv.setXY(i, p.getX(i) / tile, -p.getZ(i) / tile);
      else if (Math.abs(n.getZ(i)) > .5) uv.setXY(i, p.getX(i) / tile, p.getY(i) / tile);
      else uv.setXY(i, p.getZ(i) / tile, p.getY(i) / tile);
    }
    add(geo, mat, x,y,z,yaw);
  }
  function drum(mat, x,y,z, top,bottom, high, sides = 20) {
    add(new THREE.CylinderGeometry(top,bottom,high,sides),mat,x,y,z);
  }
  function install() {
    for (const [material, geometries] of batches) {
      const indices = [], positions = [], normals = [], uvs = [];
      let offset = 0;
      for (const geo of geometries) {
        const {position, normal, uv} = geo.attributes;
        positions.push(...position.array);
        normals.push(...normal.array);
        uvs.push(...uv.array);
        if (geo.index) for (const i of geo.index.array) indices.push(offset + i);
        else for (let i=0; i<position.count; i++) indices.push(offset + i);
        offset += position.count;
        geo.dispose();
      }
      const geo = new THREE.BufferGeometry();
      geo.setIndex(indices);
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions,3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals,3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs,2));
      const mesh = new THREE.Mesh(geo, material);
      mesh.receiveShadow = true;
      mesh.castShadow = true;
      scene.add(mesh);
    }
  }
  return {add,box,drum,install};
}

function offshoreIslands(scene, material) {
  const coast = [
    [-91,-114, 22, 8, 10, 0.8],
    [-84,-75, 14, 5.6, 8, -0.5],
    [-137,-45, 31, 11, 17, 2.1],
    [-175,37, 28, 9, 16, 1.7],
  ];
  const islandMat = material.clone();
  islandMat.color.set('#89918a');
  for (let i=0; i<coast.length; i++) {
    const [x,z,sx,sy,sz,yaw] = coast[i];
    const geo = rockShape(i + 7);
    const mesh = new THREE.Mesh(geo, islandMat);
    mesh.position.set(x, -1, z);
    mesh.scale.set(sx,sy,sz);
    mesh.rotation.y = yaw;
    scene.add(mesh);
  }
}

function buildings(scene, mat) {
  const batch = batchBuilder(scene);
  const {add, box, drum} = batch;
  const iron = new THREE.MeshStandardMaterial({color:'#494a43', roughness: .61, metalness: .55});
  const paintedClay = mat.plaster.clone();
  paintedClay.color.set('#bd694a');
  const glass = new THREE.MeshStandardMaterial({color:'#9b9d83', roughness:.19, metalness:.21,
    emissive:'#b59259', emissiveIntensity:.32});
  const glassDark = new THREE.MeshStandardMaterial({color:'#343c36', roughness:.67});
  const trim = mat.plaster.clone();
  trim.color.setRGB(1.35,1.28,1.14);
  const floorStone = mat.masonry.clone();
  floorStone.color.set('#9d9180');

  // Low keeper's house and lantern room above the headland.
  const x = -8.1, z = -34, y = height(x,z) - 0.34;
  box(mat.masonry,x,y-.32,z,10.7,2.2,8.4,0,2.0);
  box(mat.plaster,x,y+1.38,z,9.3,3.62,6.8,0,3.5);
  box(paintedClay,x,y-.13,z,9.37,.65,6.9,0,3.2);
  box(trim,x,y+3.21,z,9.58,.23,7.06,0,3.5);
  box(paintedClay,x,y+3.35,z,9.63,.22,7.10,0,3.5);
  box(mat.plaster,x,y+3.62,z,9.46,.35,6.94,0,3.5);
  const facade = z + 3.44;
  function windowFront(wx, wy, wz, width, high, side = false) {
    const yaw = side ? Math.PI / 2 : 0;
    const forwardX = side ? 1 : 0, forwardZ = side ? 0 : 1;
    box(trim,wx,wy,wz,width+.21,high+.24,.12,yaw);
    box(glassDark,wx+forwardX*.075,wy,wz+forwardZ*.075,width,high,.045,yaw);
    box(iron,wx+forwardX*.104,wy,wz+forwardZ*.104,.066,high,.055,yaw);
    box(iron,wx+forwardX*.105,wy+.09,wz+forwardZ*.105,width,.057,.05,yaw);
    box(trim,wx+forwardX*.09,wy-high*.51,wz+forwardZ*.09,width+.30,.10,.22,yaw);
  }
  for (const dx of [-3.19,-1.42, 1.49,3.25]) windowFront(x+dx,y+1.53,facade,.68,1.23);
  for (const dz of [-1.65,1.63]) windowFront(x+4.68,y+1.53,z+dz,.77,1.31,true);
  box(mat.masonry,x,y+.9,facade,1.25,2.35,.19);
  box(iron,x,y+.90,facade+.113,.93,2.02,.082);
  box(paintedClay,x,y+.87,facade+.16,.80,1.95,.066);
  box(iron,x+.28,y+.80,facade+.202,.08,.101,.076);
  for (let i=0;i<3;i++) box(floorStone,x,y-.02-i*.155,facade+.28+i*.238,1.49,.19,.47);
  const towerX = x + 1.68, towerZ = z - .78;
  box(mat.plaster,towerX,y+4.34,towerZ,2.75,2.035,2.75,0,2.42);
  box(trim,towerX,y+5.34,towerZ,3.18,.24,3.14);
  box(paintedClay,towerX,y+5.51,towerZ,3.27,.14,3.23);
  windowFront(towerX,y+4.58,towerZ+1.39,.44,.75);
  drum(iron,towerX,y+5.68,towerZ,1.25,1.27,.21,20);
  drum(glass,towerX,y+6.39,towerZ,.94,.94,1.36,18);
  for (let i=0;i<10;i++) {
    const a = i / 10 * Math.PI * 2;
    box(iron,towerX+Math.cos(a)*.943,y+6.394,towerZ+Math.sin(a)*.943,.069,1.41,.067);
  }
  for (let i=0;i<18;i++) {
    const a = i/18*Math.PI*2, b = (i+.5)/18*Math.PI*2;
    box(iron,towerX+Math.cos(a)*1.45,y+5.98,towerZ+Math.sin(a)*1.45,.037,.87,.041);
    box(iron,towerX+Math.cos(b)*1.43,y+6.33,towerZ+Math.sin(b)*1.43,.52,.045,.045,Math.PI*.5-b);
  }
  drum(paintedClay,towerX,y+7.21,towerZ,1.16,1.16,.23,20);
  drum(paintedClay,towerX,y+7.49,towerZ,.59,1.15,.36,20);
  drum(paintedClay,towerX,y+7.72,towerZ,.16,.63,.18,20);
  drum(iron,towerX,y+7.933,towerZ,.04,.055,.29,12);
  for (const s of [-1,1]) {
    for (let i=0;i<10;i++) {
      const px = x + s*(5.46 + i*.2), pz = z+3.48+i*.51, py = height(px,pz);
      box(mat.masonry,px,py+.47,pz,.62,.98,.75,s*.43,1.9);
      box(trim,px,py+.98,pz,.77,.16,.80,s*.43,1.9);
    }
  }

  // Broken walls and a coastal arch define the arena while leaving the route open.
  const ruinZ = -20.1, ruinY = height(0,ruinZ);
  const rand = random(1544421);
  for (const s of [-1,1]) {
    const px = 2.92*s, py = height(px,ruinZ);
    box(mat.masonry,px,py+1.18,ruinZ,.96,2.55,1.02,0,1.67);
    box(floorStone,px,py+.12,ruinZ,1.21,.28,1.18,0,1.6);
    box(mat.masonry,px,py+2.42,ruinZ,1.12,.24,1.20,0,1.8);
    for (let col=0;col<6;col++) {
      const wallX = s * (3.63+col*.83);
      const wallZ = ruinZ - col*.17 + rand()*.17;
      const base = height(wallX,wallZ);
      const rows = Math.max(1, 4-Math.floor(col*.48) - (rand()>.74?1:0));
      for (let row=0;row<rows;row++) {
        const mortar = row*.406;
        box(mat.masonry,wallX+(row%2)*.105,base+.20+mortar,wallZ+rand()*.065,
          .83,.392,.68+rand()*.11,s*.15+rand()*.055,1.53);
      }
      if (rand()>.54) box(floorStone,wallX,base+.2,wallZ+.65+rand()*.39,.83,.31,.43,rand()*.64,1.58);
    }
  }
  for (let i=0;i<15;i++) {
    const s = i%2 === 0 ? -1 : 1;
    const hx = s * (3.6+rand()*4.1), hz = ruinZ+.8+rand()*4.6;
    const hy = height(hx,hz), h = .12+rand()*.30;
    box(mat.masonry,hx,hy+h*.13,hz,.3+rand()*.56,h,.24+rand()*.45,rand()*Math.PI,1.8);
  }
  const centerY = ruinY + 2.40, inner = 2.49, outer = 3.32;
  for (let i=0;i<13;i++) {
    const a = i/13*Math.PI+.006, b = (i+1)/13*Math.PI-.006;
    const shape = new THREE.Shape();
    shape.moveTo(Math.cos(a)*inner,Math.sin(a)*inner);
    shape.lineTo(Math.cos(a)*outer,Math.sin(a)*outer);
    shape.lineTo(Math.cos(b)*outer,Math.sin(b)*outer);
    shape.lineTo(Math.cos(b)*inner,Math.sin(b)*inner);
    shape.closePath();
    const voussoir = new THREE.ExtrudeGeometry(shape,{depth:.95, bevelEnabled:true, bevelSize:.017, bevelThickness:.023, bevelSegments:1});
    const uv = voussoir.attributes.uv;
    for (let k=0;k<uv.count;k++) uv.setXY(k,uv.getX(k)/1.9+i*.174,uv.getY(k)/1.9);
    add(voussoir,i===6?floorStone:mat.masonry,0,centerY,ruinZ-.476);
  }
  batch.install();
}

function lights(scene) {
  const light = new THREE.DirectionalLight('#fff1d6', 3.02);
  light.position.copy(sunDirection).multiplyScalar(40).add(new THREE.Vector3(0,3,-5));
  light.target.position.set(0,3,-5);
  light.castShadow = true;
  light.shadow.mapSize.set(1536, 1536);
  Object.assign(light.shadow.camera, {left:-29,right:29,bottom:-27,top:27,near:1,far:98});
  light.shadow.bias = -0.00022;
  light.shadow.normalBias = 0.04;
  light.shadow.radius = 2.3;
  scene.add(new THREE.HemisphereLight('#c8e2f5','#b49b7b', 1.67),light,light.target);
  return light;
}

export function createCoast(scene) {
  const mat = materials();
  atmosphere(scene);
  const sea = ocean(scene);
  groundMesh(scene,mat.landscape);
  rocks(scene,mat.rock);
  scrub(scene);
  offshoreIslands(scene,mat.rock);
  buildings(scene,mat);
  const light = lights(scene);
  return {height,light,update(elapsedSeconds) { sea.time.value = elapsedSeconds; }};
}
