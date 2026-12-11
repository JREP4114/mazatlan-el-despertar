import * as THREE from './vendor/three.module.js';

const rigs = {
  roberto: { shirt: '#ac7b3f', seam: '#70532f', pants: '#2b393c', leather: '#3a3027', skin: '#b87955', hair: '#261e1b', cap: '#272a29', patch: '#bf9d5d' },
  carlos: { shirt: '#566d57', seam: '#394a3e', pants: '#5b523d', leather: '#4b3828', skin: '#aa704f', hair: '#221c18', cap: null, patch: '#a0774d' },
};
const anatomyCache = new Map();

function weaveTexture() {
  const side = 64;
  const pixels = new Uint8Array(side * side * 4);
  let seed = 83749;
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const fiber = (x % 4 < 2 ? 14 : -13) * (y % 4 < 2 ? 1 : -1);
      const height = Math.round(134 + fiber + ((seed >>> 24) % 33 - 16));
      const i = (y * side + x) * 4;
      pixels.set([height, height, height, 255], i);
    }
  }
  const texture = new THREE.DataTexture(pixels, side, side);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.repeat.set(6, 5);
  texture.needsUpdate = true;
  return texture;
}

const weave = weaveTexture();
const skinColors = new THREE.MeshStandardMaterial({ roughness: 0.76, vertexColors: true });

function surface(color, roughness = 0.85, options = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness, ...options });
}

function cloth(color, bump = 0.002) {
  return surface(color, 0.94, { bumpMap: weave, bumpScale: bump });
}

function makeGroup(parent, x = 0, y = 0, z = 0) {
  const group = new THREE.Group();
  group.position.set(x, y, z);
  parent.add(group);
  return group;
}

function put(parent, geometry, material, x = 0, y = 0, z = 0, shadow = true) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function oval(parent, mat, x, y, z, rx, ry, rz, segments = 18, shadow = true) {
  const model = put(parent, new THREE.SphereGeometry(1, segments, 12), mat, x, y, z, shadow);
  model.scale.set(rx, ry, rz);
  return model;
}

// Cross-sections are [height, half-width, half-depth, forward offset, fold depth].
function tailoring(parent, profiles, material, sides = 28, phase = 0) {
  const points = [], uv = [], indices = [];
  for (let i = 0; i < profiles.length; i++) {
    const [y, x, z, center = 0, fold = 0] = profiles[i];
    for (let j = 0; j <= sides; j++) {
      const theta = j / sides * Math.PI * 2 + Math.PI;
      const wave = fold * (0.67 * Math.sin(theta * 3 + i * 1.73 + phase) + 0.28 * Math.cos(theta * 7 - i * 1.1));
      points.push(Math.sin(theta) * (x + wave), y + fold * 0.28 * Math.sin(theta * 5 + phase), center + Math.cos(theta) * (z + wave));
      uv.push(j / sides, i / (profiles.length - 1));
      if (i === 0 || j === sides) continue;
      const a = (i - 1) * (sides + 1) + j;
      const b = i * (sides + 1) + j;
      indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const first = profiles[0], last = profiles.at(-1);
  const bottom = points.length / 3;
  points.push(0, first[0], first[3] || 0, 0, last[0], last[3] || 0);
  uv.push(0.5, 0, 0.5, 1);
  const end = (profiles.length - 1) * (sides + 1);
  for (let j = 0; j < sides; j++) {
    indices.push(bottom, j + 1, j, bottom + 1, end + j, end + j + 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return put(parent, geometry, material);
}

function seam(parent, material, coords, radius, detail = 12) {
  const curve = new THREE.CatmullRomCurve3(coords.map(point => new THREE.Vector3(...point)));
  return put(parent, new THREE.TubeGeometry(curve, detail, radius, 5), material, 0, 0, 0, false);
}

function pocket(parent, material, x, y, z, width, height, depth, radius) {
  const shape = new THREE.Shape();
  shape.moveTo(-width / 2 + radius, -height / 2);
  shape.lineTo(width / 2 - radius, -height / 2);
  shape.quadraticCurveTo(width / 2, -height / 2, width / 2, -height / 2 + radius);
  shape.lineTo(width / 2, height / 2 - radius);
  shape.quadraticCurveTo(width / 2, height / 2, width / 2 - radius, height / 2);
  shape.lineTo(-width / 2 + radius, height / 2);
  shape.quadraticCurveTo(-width / 2, height / 2, -width / 2, height / 2 - radius);
  shape.lineTo(-width / 2, -height / 2 + radius);
  shape.quadraticCurveTo(-width / 2, -height / 2, -width / 2 + radius, -height / 2);
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled: true, bevelSegments: 2, steps: 1, curveSegments: 4,
    bevelSize: 0.0035, bevelThickness: 0.003,
  });
  return put(parent, geometry, material, x, y, z);
}

function trousers(hip, knee, shoe, kit, sign) {
  tailoring(hip, [
    [-0.458, 0.073, 0.068, 0.009, 0.003],
    [-0.390, 0.079, 0.073, 0.003, 0.007],
    [-0.314, 0.085, 0.081, 0.001, 0.003],
    [-0.230, 0.088, 0.089, 0.002, 0.006],
    [-0.152, 0.097, 0.10, 0.001, 0.005],
    [-0.071, 0.108, 0.107, 0.003, 0.004],
    [0.041, 0.106, 0.106, 0.0, 0.002],
  ], kit.pants, 26, sign);
  seam(hip, kit.seamDark, [[sign * .095, -.045, .04], [sign * .103, -.15, .027], [sign * .088, -.28, .021], [sign * .069, -.427, .026]], 0.0023);
  const utility = pocket(hip, kit.pantPatch, sign * 0.059, -0.214, 0.074, 0.085, 0.118, 0.010, 0.011);
  utility.rotation.y = sign * 0.61;
  const flap = pocket(hip, kit.pantPatch, sign * 0.061, -0.169, 0.084, 0.088, 0.031, 0.005, 0.008);
  flap.rotation.y = sign * 0.61;
  oval(hip, kit.snap, sign * 0.062, -0.171, 0.098, .005, .005, .0025, 10, false);
  tailoring(knee, [
    [-0.421, 0.054, 0.058, -0.004, 0.006],
    [-0.391, 0.057, 0.058, -0.003, 0.008],
    [-0.350, 0.058, 0.057, -0.003, 0.004],
    [-0.266, 0.062, 0.063, -0.007, 0.003],
    [-0.172, 0.066, 0.069, -0.010, 0.006],
    [-0.079, 0.075, 0.076, -0.014, 0.005],
    [0.032, 0.074, 0.069, 0.004, 0.004],
  ], kit.pants, 24, 6 * sign);
  tailoring(shoe, [
    [-0.088, .061, .133, .053], [-0.072, .064, .137, .053, .001],
    [-0.062, .063, .134, .054],
  ], kit.rubber, 29);
  tailoring(shoe, [
    [-0.065, .061, .132, .054], [-0.043, .062, .128, .054],
    [-0.014, .059, .108, .041, .003], [0.027, .053, .074, .014, .003],
    [0.079, .054, .059, -.004, .004], [.105, .053, .057, -.003],
  ], kit.leather, 29, 0.5 * sign);
  const heel = oval(shoe, kit.trim, 0, -.034, -.053, .053, .032, .023, 19, false);
  heel.rotation.x = -.16;
  seam(shoe, kit.stitch, [[-.051,-.046,.085],[-.043,-.046,.147],[0,-.048,.174],[.043,-.046,.147],[.051,-.046,.085]], .0021);
  for (let i = 0; i < 4; i++) {
    const y = -.007 + i * .018;
    const z = .142 - i * .023;
    seam(shoe, kit.laces, [[-.030,y,z-.009],[0,y+.006,z],[.030,y+.012,z-.016]], .0020, 6);
  }
}

function upperLayers(torso, kit, carlos) {
  tailoring(torso, [
    [-.020,.155,.10,.002,.004], [.026,.166,.108,-.004,.003],
    [.086,.154,.104,-.006,.004], [.149,.146,.107,-.005,.004], [.211,.151,.112,.000,.005],
    [.293,.174,.126,.005,.004], [.366,.188,.129,.002,.004], [.420,.192,.124,-.003,.004],
    [.459,.181,.115,-.005,.003], [.497,.151,.098,-.005,.003], [.529,.116,.071,.002,.002],
    [.553,.089,.065,.009,.001], [.563,.081,.061,.010,.001],
  ], kit.shirt, 34);
  tailoring(torso, [
    [-.136,.038,.047,.002,.001], [-.112,.100,.071,.004,.001], [-.080,.151,.092,.003,.001],
    [-.047,.173,.105,.003,.002], [-.020,.176,.110,.002,.002], [.017,.161,.104,.003,.001],
  ], kit.pants, 30);
  tailoring(torso, [
    [.001,.165,.105,.002,.003], [.029,.167,.106,.002,.002], [.040,.165,.104,.002],
  ], kit.leather, 34);
  pocket(torso, kit.metal, .005, .023, .111, .067, .030, .011, .006);
  pocket(torso, kit.leather, .005, .023, .125, .045, .016, .003, .004);
  const line = [[0,.086,.102], [.003,.169,.113],[-.002,.233,.119],[0,.309,.135], [0,.379,.130], [0,.455,.116]];
  seam(torso, kit.seamDark, line, .0016, 19);
  for (let i = 0; i < 4; i++) {
    const y = .156 + i * .065;
    oval(torso, kit.snap, 0.005, y, i < 2 ? .118 : .129, .0047, .0047, .0028, 10, false);
  }
  for (const side of [-1, 1]) {
    const vestPocket = pocket(torso, kit.shirt, side * .095, .325, .096, .093, .091, .013, .012);
    vestPocket.rotation.y = side * .32;
    const lid = pocket(torso, kit.seam, side * .093, .359, .112, .096, .025, .007, .008);
    lid.rotation.y = side * .32;
    oval(torso, kit.snap, side * .096, .359, .129, .005, .005, .003, 10, false);
    seam(torso, kit.trim, [
      [side*.132,.131,.108],[side*.124,.238,.138],[side*.127,.369,.144],
      [side*.123,.492,.101],[side*.105,.533,-.014],[side*.106,.499,-.121],
      [side*.103,.409,-.176],
    ], .013, 19);
    seam(torso, kit.stitch, [[side*.135,.141,.123],[side*.134,.242,.151],[side*.136,.38,.156]], .0016, 11);
  }
  const emblem = pocket(torso, kit.patch, carlos ? -.078 : .077, .414, .116, .043, .022, .003, .004);
  emblem.rotation.y = carlos ? -.26 : .26;
  seam(torso, kit.laces, [[emblem.position.x-.010,.411,.126],[emblem.position.x,.418,.127],[emblem.position.x+.009,.413,.126]], .0013, 6);
  seam(torso, kit.seam, [[-.066,.551,.050],[-.038,.552,.071],[0,.552,.077],[.038,.552,.072],[.066,.551,.050]], .0020, 14);

  const pack = makeGroup(torso, 0, 0, -.167);
  tailoring(pack, [
    [.108,.073,.039,-.002,.003], [.141,.123,.064,-.017,.005],
    [.187,.143,.082,-.019,.005], [.277,.152,.083,-.019,.006],
    [.380,.144,.088,-.016,.005], [.463,.132,.077,-.012,.005],
    [.506,.106,.064,-.007,.005], [.528,.081,.047,0,.003],
  ], kit.pack, 31, 1.03);
  const outer = pocket(pack, kit.packPanel, 0, .280, -.096, .208, .216, .045, .039);
  outer.rotation.y = Math.PI;
  seam(pack, kit.trim, [[-.103,.381,-.132],[-.063,.412,-.137],[0,.418,-.139],[.063,.412,-.137],[.104,.382,-.132]], .0051);
  seam(pack, kit.trim, [[-.065,.510,-.009],[-.055,.553,-.012],[.058,.554,-.014],[.065,.513,-.010]], .0071);
  for (const x of [-.102, .102]) {
    seam(pack, kit.stitch, [[x,.160,-.109],[x,.258,-.137],[x,.358,-.128]], .0047, 10);
    pocket(pack, kit.rubber, x, .255, -.133, .025, .021, .010, .004);
  }
}

function armClothing(shoulder, elbow, kit, sign) {
  tailoring(shoulder, [
    [-.283,.053,.058,-.004,.002], [-.257,.060,.063,-.004,.006],
    [-.209,.066,.067,-.002,.004], [-.154,.069,.072,-.005,.005],
    [-.084,.075,.076,-.004,.004], [-.024,.078,.074,-.001,.003],
    [.013,.067,.066,0,.002], [.037,.048,.053,0,.002], [.055,.016,.031,0,.001],
  ], kit.shirt, 25, sign * 3);
  tailoring(shoulder, [
    [-.270,.061,.063,-.005,.003], [-.248,.065,.066,-.004,.004],
    [-.233,.064,.065,-.003,.002],
  ], kit.seam, 24);
  tailoring(elbow, [
    [-.264,.029,.023,.005], [-.229,.031,.027,.001],
    [-.181,.037,.031,-.003,.001], [-.107,.045,.036,-.004,.002],
    [-.052,.049,.047,-.001,.001], [.029,.047,.053,-.004,.001],
  ], kit.skin, 24);
  tailoring(elbow, [
    [-.263,.032,.029,.004], [-.236,.032,.028,.004],
  ], sign === -1 ? kit.rubber : kit.leather, 23);
  if (sign === -1) {
    const watch = oval(elbow, kit.metal, -.033, -.249, .009, .009, .014, .016, 16);
    watch.rotation.y = -0.40;
    oval(elbow, kit.watchFace, -.041, -.25, .009, .0028, .011, .012, 14, false);
  }
}

function baseballCap(head, kit) {
  tailoring(head, [
    [.217,.083,.088,.013,.002], [.231,.088,.097,.013,.001],
    [.250,.092,.099,.012,.001], [.270,.085,.089,.008,.001],
    [.283,.066,.069,.006,.001], [.295,.037,.038,.003,.001],
    [.299,.006,.007,.006],
  ], kit.cap, 38);
  tailoring(head, [
    [.216,.084,.091,.013], [.222,.087,.099,.013,.001], [.231,.088,.098,.013],
  ], kit.trim, 38);
  const geometry = new THREE.BufferGeometry();
  const points = [], indices = [];
  for (let row = 0; row < 2; row++) {
    for (let i = 0; i <= 22; i++) {
      const t = i / 22 * 2 - 1;
      const x = t * (row === 0 ? .075 : .080);
      const y = row === 0 ? .228 - t * t * .008 : .222 - t * t * .020;
      const z = row === 0 ? .062 + .054 * (1 - t * t) : .071 + .101 * (1 - t * t);
      points.push(x, y, z);
      if (row && i < 22) indices.push(i, i + 22 + 1, i + 1, i + 1, i + 22 + 1, i + 22 + 2);
    }
  }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  put(head, geometry, kit.bill);
  oval(head, kit.capSeam, 0, .298, .006, .0072, .0042, .0067, 12, false);
  const tag = pocket(head, kit.patch, 0, .248, .111, .029, .014, .002, .003);
  tag.rotation.x = -.06;
}

function shortHair(head, kit, face) {
  const position = face.getAttribute('position');
  const normal = face.getAttribute('normal');
  const points = [], indices = [], uv = [];
  const lookup = new Map();
  function hairline(x, z) {
    const forehead = THREE.MathUtils.smoothstep(z, -.030, .093);
    const aroundEar = Math.abs(x) > .082 ? .012 * THREE.MathUtils.smoothstep(z, -.025, .035) : 0;
    return .156 + .061 * forehead + aroundEar + Math.sin(x * 77) * .0023;
  }
  function append(vertex) {
    if (lookup.has(vertex.key)) return lookup.get(vertex.key);
    const { x, y, z, nx, ny, nz } = vertex;
    const taper = THREE.MathUtils.smoothstep(y, hairline(x,z), hairline(x,z) + .02);
    const layer = .0011 + taper * (.0039 + .0009 * Math.sin(x * 221 + z * 77));
    const index = points.length / 3;
    lookup.set(vertex.key, index);
    points.push(x + nx * layer, y + ny * layer, z + nz * layer);
    uv.push(Math.atan2(x,z) / (2 * Math.PI) + .5, y * 4);
    return index;
  }
  const vertices = Array.from({ length: position.count }, (_, i) => {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    return { key: i, x, y, z, side: y-hairline(x,z), nx: normal.getX(i), ny: normal.getY(i), nz: normal.getZ(i) };
  });
  for (let i = 0; i < face.index.count; i += 3) {
    const triangle = [0, 1, 2].map(corner => vertices[face.index.getX(i + corner)]);
    const cut = [];
    for (let corner = 0; corner < 3; corner++) {
      const a = triangle[corner], b = triangle[(corner + 1) % 3];
      if (a.side >= 0) cut.push(a);
      if ((a.side >= 0) !== (b.side >= 0)) {
        const mix = a.side / (a.side - b.side);
        const edge = { key: Math.min(a.key,b.key) + ':' + Math.max(a.key,b.key) };
        for (const field of ['x','y','z','nx','ny','nz']) edge[field] = a[field] + (b[field] - a[field]) * mix;
        cut.push(edge);
      }
    }
    for (let j = 1; j < cut.length - 1; j++) indices.push(append(cut[0]), append(cut[j]), append(cut[j+1]));
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return put(head, geometry, kit.hair);
}

function trailBlade(wrist, kit) {
  const tool = makeGroup(wrist, .016, -.080, .029);
  tool.rotation.set(.34, -.24, Math.PI - .26);
  tailoring(tool, [
    [-.103,.013,.011], [-.093,.014,.012], [-.075,.011,.010], [-.027,.012,.010],
    [.016,.013,.011],
  ], kit.rubber, 17);
  for (let i = 0; i < 7; i++) {
    const ring = put(tool, new THREE.TorusGeometry(.0123, .0017, 5, 16), kit.leather, 0, -.082 + i * .013, 0, false);
    ring.rotation.x = Math.PI / 2;
  }
  oval(tool, kit.rim, 0, -.101, 0, .015, .014, .013);
  seam(tool, kit.rim, [[-.046,.017,.002],[-.029,.028,.001],[0,.029,0],[.029,.028,.001],[.046,.037,.002]], .0070, 13);
  const points = [], indices = [], uv = [];
  const section = [[.025,.022,.0056],[.073,.024,.0060],[.223,.023,.0055],[.380,.019,.0048],[.463,.012,.0038],[.521,.001,.001]];
  for (let i = 0; i < section.length; i++) {
    const [height, width, depth] = section[i];
    points.push(-width,height,0, 0,height,depth, width,height,0, 0,height,-depth);
    uv.push(0,height*3, .5,height*3, 1,height*3, .5,height*3);
    if (!i) continue;
    for (let j = 0; j < 4; j++) {
      const a = (i-1)*4+j, b=(i-1)*4+(j+1)%4, c=i*4+j, d=i*4+(j+1)%4;
      indices.push(a,b,c,b,d,c);
    }
  }
  const blade = new THREE.BufferGeometry();
  blade.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  blade.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  blade.setIndex(indices);
  blade.computeVertexNormals();
  put(tool, blade, kit.steel);
  for (const sign of [-1, 1]) {
    seam(tool, kit.etch, [[0,.076,sign*.0064],[0,.20,sign*.006],[0,.34,sign*.0057],[0,.438,sign*.0049]], .00115, 14);
  }
  return tool;
}

function anatomy(id) {
  if (!anatomyCache.has(id)) {
    const path = new URL('./assets/heroes/' + id + '.bin', import.meta.url);
    anatomyCache.set(id, fetch(path).then(async response => {
      if (!response.ok) throw new Error('Geometría de ' + id + ': ' + response.status);
      const bytes = await response.arrayBuffer();
      const data = new DataView(bytes);
      const markers = new Float32Array(bytes, 0, 6);
      let offset = 24;
      function parse() {
        const count = data.getUint32(offset, true);
        const indexCount = data.getUint32(offset + 4, true);
        offset += 8;
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(bytes, offset, count * 3), 3));
        offset += count * 12;
        const color = new Uint8Array(bytes, offset, count * 4);
        offset += color.byteLength;
        const rgb = new Uint8Array(count * 3);
        for (let i = 0; i < count; i++) rgb.set(color.subarray(i * 4, i * 4 + 3), i * 3);
        geometry.setAttribute('color', new THREE.Uint8BufferAttribute(rgb, 3, true));
        geometry.setIndex(new THREE.BufferAttribute(new Uint16Array(bytes, offset, indexCount), 1));
        offset += indexCount * 2 + (indexCount % 2) * 2;
        geometry.computeVertexNormals();
        return geometry;
      }
      const head = parse(), hand = parse(), grip = hand.clone();
      const gripPoints = grip.getAttribute('position');
      for (let i = 0; i < gripPoints.count; i++) {
        const x = gripPoints.getX(i), y = gripPoints.getY(i), z = gripPoints.getZ(i);
        const curl = THREE.MathUtils.clamp((-y - .066) / .146, 0, 1);
        const thumb = THREE.MathUtils.smoothstep(z, .042, .099);
        const turn = curl * Math.PI * .89;
        gripPoints.setXYZ(i, x - .030 * (1 - Math.cos(turn)) - thumb * .019,
          y + curl * .146 - Math.sin(turn) * .052,
          z * (1 - curl * .20) - thumb * .031);
      }
      grip.computeVertexNormals();
      return { markers, head, hand, grip };
    }));
  }
  return anatomyCache.get(id);
}

function faceDetails(head, markers, kit) {
  for (let i = 0; i < markers.length; i += 3) {
    const [x, center, depth] = markers.subarray(i, i + 3);
    const y = center + .0043;
    const z = depth - .0212;
    oval(head, kit.sclera, x, y, z, .0123, .0104, .0128, 19, false);
    oval(head, kit.iris, x, y, z + .01155, .0046, .0046, .00175, 16, false);
    oval(head, kit.pupil, x, y, z + .0131, .00225, .00225, .00055, 14, false);
  }
}

export function createHero({ id = 'roberto' } = {}) {
  const heroId = id === 'carlos' ? 'carlos' : 'roberto';
  const palette = rigs[heroId];
  const carlos = heroId === 'carlos';
  const kit = {
    shirt: cloth(palette.shirt), seam: cloth(palette.seam), pants: cloth(palette.pants),
    pantPatch: cloth(carlos ? '#665a40' : '#374348'), leather: surface(palette.leather, .80),
    trim: cloth('#37352d'), seamDark: cloth('#282b29'), stitch: surface(carlos ? '#8b7e5a' : '#887052'),
    pack: cloth(carlos ? '#666951' : '#675e47'), packPanel: cloth(carlos ? '#515d45' : '#554b37'),
    patch: cloth(palette.patch), metal: surface('#625b46', .43, { metalness: .55 }),
    snap: surface('#675c43', .52, { metalness: .48 }), laces: surface('#544c39'), rubber: surface('#202322'),
    watchFace: surface('#202625', .27), skin: surface(palette.skin, .78), hair: cloth(palette.hair, .0029),
    cap: cloth(palette.cap || '#272a29'), capSeam: cloth('#41443f'),
    bill: cloth(palette.cap || '#272a29'), sclera: surface('#a8a095', .53), iris: surface(carlos ? '#4b3322' : '#513c23', .44),
    pupil: surface('#160f10', .36), rim: surface('#504b40', .51, { metalness: .59 }),
    steel: surface('#646967', .52, { metalness: .63, bumpMap: weave, bumpScale: .0008, side: THREE.DoubleSide }),
    etch: surface('#275755', .57, { emissive: '#19635f', emissiveIntensity: .42, metalness: .46 }),
  };
  kit.bill.side = THREE.DoubleSide;
  const root = new THREE.Group();
  root.name = heroId === 'carlos' ? 'Carlos' : 'Roberto';
  const torso = makeGroup(root, 0, .932, 0);
  upperLayers(torso, kit, carlos);

  const head = makeGroup(torso, 0, .548, .009);
  const face = oval(head, kit.skin, 0, .149, .016, .090, .127, .095);
  const nose = oval(head, kit.skin, 0, .141, .101, .017, .030, .027, 20, false);
  const leftEar = oval(head, kit.skin, .085, .141, .014, .018, .031, .012, 12, false);
  const rightEar = oval(head, kit.skin, -.085, .141, .014, .018, .031, .012, 12, false);
  if (!carlos) baseballCap(head, kit);

  const sides = [-1, 1].map(sign => {
    const hip = makeGroup(torso, sign * .095, -.001, 0);
    const knee = makeGroup(hip, 0, -.442, .001);
    const shoe = makeGroup(knee, 0, -.401, 0);
    trousers(hip, knee, shoe, kit, sign);
    const shoulder = makeGroup(torso, sign * .171, .459, -.007);
    const elbow = makeGroup(shoulder, 0, -.275, .001);
    armClothing(shoulder, elbow, kit, sign);
    const wrist = makeGroup(elbow, 0, -.254, .004);
    const placeholder = oval(wrist, kit.skin, 0, -.064, .004, .026, .077, .038, 17, false);
    if (sign === -1) trailBlade(wrist, kit);
    return { sign, hip, knee, shoe, shoulder, elbow, wrist, placeholder };
  });

  const ready = anatomy(heroId).then(geometry => {
    for (const part of [face, nose, leftEar, rightEar]) {
      part.removeFromParent();
      part.geometry.dispose();
    }
    put(head, geometry.head, skinColors);
    shortHair(head, kit, geometry.head);
    faceDetails(head, geometry.markers, kit);
    for (const side of sides) {
      side.placeholder.removeFromParent();
      side.placeholder.geometry.dispose();
      const hand = put(side.wrist, side.sign === -1 ? geometry.grip : geometry.hand, skinColors);
      hand.scale.x = side.sign;
    }
    return root;
  }).catch(error => {
    console.warn(error);
    return root;
  });

  function update(t, { speed = 0, attack = 0, dodge = 0 } = {}) {
    const motion = THREE.MathUtils.clamp(Math.abs(speed) / 2.2, 0, 1);
    const phase = t * (6.4 + motion * 3.2);
    const strike = THREE.MathUtils.clamp(attack, 0, 1);
    const crouch = THREE.MathUtils.clamp(dodge, 0, 1);
    torso.position.y = .932 + Math.sin(t * 2.4) * .004 + motion * (1 - Math.cos(phase * 2)) * .012 - crouch * .22;
    torso.rotation.set(crouch * .44 - motion * .065, .055 * Math.sin(phase) * motion - strike * .36, Math.sin(phase) * .029 * motion);
    head.rotation.set(-torso.rotation.x * .55, Math.sin(t * .73) * .032 * (1 - motion), -torso.rotation.z * .70);
    for (const side of sides) {
      const { sign, hip, knee, shoe, shoulder, elbow, wrist } = side;
      const step = phase + (sign === 1 ? Math.PI : 0);
      const stride = Math.sin(step) * motion;
      hip.rotation.set(.53 * stride - crouch * .49, 0, sign * .026);
      knee.rotation.x = Math.max(0, Math.sin(step + .82)) * motion * .72 + crouch * .71;
      shoe.rotation.x = (hip.rotation.x + knee.rotation.x) * -.37;
      shoulder.rotation.set(-.40 * stride - (sign === -1 ? strike * 1.73 : crouch * .24), 0, sign * (.085 + (sign === -1 ? strike * .36 : .026)));
      elbow.rotation.x = -.13 - motion * .12 - (sign === -1 ? strike * .55 : crouch * .32);
      wrist.rotation.z = sign * -.043;
    }
  }

  update(0);
  return { root, update, ready };
}

export function preloadHeroes() {
  return Promise.all(Object.keys(rigs).map(anatomy));
}
