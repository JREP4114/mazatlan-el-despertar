import * as THREE from './vendor/three.module.js';

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const axis = new THREE.Vector3(0, 0, 1);
const up = new THREE.Vector3(0, 1, 0);
const vector = (values) => new THREE.Vector3(...values);
let parts;

function hash(x, y, channel) {
  let n = Math.imul(x + 13, 1597334677) ^ Math.imul(y + 71, 3812015801) ^ Math.imul(channel, 1103515245);
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function noise(u, v, cells, channel) {
  const x = Math.floor(u * cells), y = Math.floor(v * cells);
  const fx = u * cells - x, fy = v * cells - y;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const value = (a, b) => hash(a % cells, b % cells, channel);
  return lerp(lerp(value(x, y), value(x + 1, y), sx), lerp(value(x, y + 1), value(x + 1, y + 1), sx), sy);
}

function shellTextures() {
  const size = 256;
  const color = new Uint8Array(size * size * 4);
  const relief = new Uint8Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size, index = y * size + x;
      const clouds = noise(u, v, 7, 2);
      const patches = noise(u, v, 21, 6);
      const chitin = noise(u, v, 74, 9);
      const pore = hash(x, y, 4);
      const spots = smoothstep(patches * 0.52 + chitin * 0.48, 0.63, 0.82);
      const value = 0.73 + 0.19 * clouds + 0.12 * patches - 0.27 * spots + 0.044 * (pore - 0.5);
      color[index * 4] = clamp(Math.round(255 * value), 0, 255);
      color[index * 4 + 1] = clamp(Math.round(250 * value * (0.94 + patches * 0.10)), 0, 255);
      color[index * 4 + 2] = clamp(Math.round(249 * value * (0.89 + patches * 0.13)), 0, 255);
      color[index * 4 + 3] = 255;
      relief[index] = Math.round(255 * clamp(0.46 + 0.23 * chitin + 0.10 * clouds - 0.20 * spots + 0.10 * (pore - 0.5), 0, 1));
    }
  }
  const map = new THREE.DataTexture(color, size, size);
  const bumpMap = new THREE.DataTexture(relief, size, size, THREE.RedFormat);
  map.colorSpace = THREE.SRGBColorSpace;
  for (const texture of [map, bumpMap]) {
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.needsUpdate = true;
  }
  return { map, bumpMap };
}

function colorAttribute(geometry, values) {
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(values, 3));
  return geometry;
}

function shellGeometry() {
  const geo = new THREE.SphereGeometry(1, 80, 28);
  const pos = geo.attributes.position;
  const brickRed = new THREE.Color('#973e2a');
  const litRed = new THREE.Color('#d36a45');
  const darkShell = new THREE.Color('#632a23');
  const underside = new THREE.Color('#c39b71');
  const color = new THREE.Color();
  const colors = [];
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i), vy = pos.getY(i), vz = pos.getZ(i);
    const angle = Math.atan2(vx, vz), arc = Math.abs(angle);
    const ridge = 0.024 * (1 - smoothstep(Math.abs(vy), 0.03, 0.24));
    const lateral = smoothstep(arc, 0.37, 0.53) * (1 - smoothstep(arc, 1.63, 1.91));
    const teeth = ridge * lateral * Math.pow(Math.max(0, Math.cos(arc * 33.0)), 3.1);
    const x = vx * 0.396 * (1.0 + 0.13 * vz) + Math.sin(angle) * teeth;
    const z = vz * 0.281 * (1.0 + 0.065 * vz) + Math.cos(angle) * teeth;
    const roof = Math.pow(Math.abs(vy), 0.81) * (vy > 0 ? 0.139 : -0.098);
    const lobe = Math.exp(-((Math.abs(x) - 0.19) ** 2 * 82 + (z - 0.035) ** 2 * 46));
    const y = roof + vy * 0.024 * lobe + Math.max(vy, 0) * z * 0.065;
    pos.setXYZ(i, x, y, z);
    const groove = (Math.abs(x) - 0.102 - z * z * 1.28) / 0.022;
    const shallowRidge = Math.exp(-groove * groove);
    const grain = Math.sin(x * 88 + Math.cos(z * 45)) * Math.sin(z * 57);
    color.copy(brickRed).lerp(litRed, clamp(0.14 + Math.max(vy, 0) * 0.64 + 0.18 * grain, 0, 1));
    color.lerp(darkShell, shallowRidge * 0.26 * smoothstep(vy, 0.1, 0.68) + Math.max(0, 0.24 - Math.abs(vy)));
    color.lerp(underside, smoothstep(-vy, 0.04, 0.75));
    colors.push(color.r, color.g, color.b);
  }
  geo.computeVertexNormals();
  return colorAttribute(geo, colors);
}

function sweepGeometry(points, widths, heights, tones, steps = 13, sides = 12) {
  const curve = new THREE.CatmullRomCurve3(points.map(vector));
  const profile = (data, t) => {
    const index = Math.min(data.length - 2, Math.floor(t * (data.length - 1)));
    return lerp(data[index], data[index + 1], t * (data.length - 1) - index);
  };
  const baseColor = new THREE.Color(tones[0]);
  const tipColor = new THREE.Color(tones[1]);
  const point = new THREE.Vector3(), tangent = new THREE.Vector3();
  const right = new THREE.Vector3(), top = new THREE.Vector3();
  const color = new THREE.Color();
  const positions = [], uvs = [], colors = [], indices = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    curve.getPoint(t, point);
    curve.getTangent(t, tangent);
    right.crossVectors(Math.abs(tangent.y) > 0.98 ? axis : up, tangent).normalize();
    top.crossVectors(tangent, right).normalize();
    const w = profile(widths, t), h = profile(heights, t);
    for (let j = 0; j <= sides; j++) {
      const u = j / sides, phase = u * Math.PI * 2;
      const x = Math.cos(phase) * w, y = Math.sin(phase) * h;
      positions.push(point.x + right.x * x + top.x * y, point.y + right.y * x + top.y * y, point.z + right.z * x + top.z * y);
      uvs.push(u, t);
      color.copy(baseColor).lerp(tipColor, smoothstep(t, 0.44, 1));
      color.multiplyScalar(0.88 + 0.12 * Math.sin(phase));
      colors.push(color.r, color.g, color.b);
      if (i < steps && j < sides) {
        const a = i * (sides + 1) + j, b = a + sides + 1;
        indices.push(a, a + 1, b + 1, a, b + 1, b);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const normal = geo.attributes.normal;
  const seam = new THREE.Vector3();
  for (let i = 0; i <= steps; i++) {
    const a = i * (sides + 1), b = a + sides;
    seam.set(normal.getX(a) + normal.getX(b), normal.getY(a) + normal.getY(b), normal.getZ(a) + normal.getZ(b)).normalize();
    normal.setXYZ(a, seam.x, seam.y, seam.z);
    normal.setXYZ(b, seam.x, seam.y, seam.z);
  }
  return colorAttribute(geo, colors);
}

function materialsAndGeometry() {
  const { map, bumpMap } = shellTextures();
  const shell = new THREE.MeshStandardMaterial({ map, bumpMap, bumpScale: 0.019, roughness: 0.67, vertexColors: true });
  const limb = new THREE.MeshStandardMaterial({ map, bumpMap, bumpScale: 0.010, roughness: 0.60, vertexColors: true });
  const eye = new THREE.MeshStandardMaterial({ color: '#211c18', roughness: 0.22 });
  const belly = new THREE.MeshStandardMaterial({ color: '#af825d', map, bumpMap, bumpScale: 0.007, roughness: 0.77 });
  const joint = new THREE.MeshStandardMaterial({ color: '#743d2d', map, bumpMap, bumpScale: 0.007, roughness: 0.74 });
  const foot = sweepGeometry([[0, 0, 0], [0.015, 0.007, .46], [0, .002, .8], [0, 0, 1]],
    [.024, .024, .014, .002], [.029, .023, .011, .002], ['#ae4f30', '#4c2620'], 11, 10);
  const legSections = [
    sweepGeometry([[0, 0, 0], [0, .015, .35], [.003, .010, .81], [0, 0, 1]],
      [.022, .050, .043, .021], [.026, .041, .038, .022], ['#9e422c', '#6e2f23'], 10, 11),
    sweepGeometry([[0, 0, 0], [.012, .015, .4], [.008, .010, .78], [0, 0, 1]],
      [.030, .036, .026, .023], [.028, .038, .028, .025], ['#9c422a', '#752d25'], 11, 11),
    foot,
  ];
  return {
    shellGeometry: shellGeometry(), shell, limb, eye, belly, joint, legSections,
    oval: new THREE.SphereGeometry(1, 16, 12),
    hinge: new THREE.SphereGeometry(1, 10, 7),
    upperArm: sweepGeometry([[0, 0, 0], [.065, .018, .036], [.124, .025, .087], [.151, .009, .115]],
      [.036, .056, .053, .030], [.039, .050, .043, .037], ['#a8442e', '#783126']),
    forearm: sweepGeometry([[0, 0, 0], [.042, .020, .053], [.059, .006, .113], [.062, -.012, .154]],
      [.031, .052, .044, .033], [.036, .054, .046, .041], ['#a74631', '#853b2a']),
    palm: sweepGeometry([[0, 0, -.012], [.005, .004, .046], [.009, .010, .102], [.007, 0, .151]],
      [.034, .098, .111, .080], [.041, .071, .070, .041], ['#c35c41', '#9f3d28'], 15, 18),
    fixedFinger: sweepGeometry([[.068, .003, .126], [.102, .009, .197], [.072, -.002, .257], [.019, -.021, .293]],
      [.060, .053, .031, .003], [.046, .038, .022, .003], ['#b44d34', '#2e1a18'], 15, 14),
    movingFinger: sweepGeometry([[0, 0, 0], [-.012, -.005, .060], [.018, -.020, .123], [.088, -.030, .159]],
      [.036, .049, .026, .003], [.045, .036, .018, .003], ['#aa402c', '#2c1a17'], 15, 14),
    stalk: sweepGeometry([[0, 0, 0], [0, .025, .011], [.004, .046, .024], [.006, .057, .035]],
      [.014, .011, .008, .012], [.013, .009, .008, .013], ['#a1684c', '#654335'], 7, 8),
    feeler: sweepGeometry([[0, 0, 0], [.011, .018, .035], [.025, .018, .057], [.039, .026, .079]],
      [.006, .005, .003, .0012], [.006, .005, .003, .0012], ['#986044', '#7b4131'], 7, 7),
  };
}

function mesh(geometry, material, parent, name) {
  const piece = new THREE.Mesh(geometry, material);
  piece.name = name;
  piece.castShadow = piece.receiveShadow = true;
  parent.add(piece);
  return piece;
}

function placeSegment(segment, from, to, direction) {
  direction.subVectors(to, from);
  const length = Math.max(0.00001, direction.length());
  segment.position.copy(from);
  segment.quaternion.setFromUnitVectors(axis, direction.multiplyScalar(1 / length));
  segment.scale.z = length;
}

const legShape = [
  [[.270, .014, .124], [.409, .077, .164], [.568, .055, .246], [.678, .006, .364]],
  [[.337, -.004, .039], [.478, .070, .052], [.638, .047, .084], [.785, .006, .121]],
  [[.324, -.012, -.063], [.477, .062, -.116], [.611, .031, -.154], [.771, .006, -.250]],
  [[.263, -.024, -.149], [.395, .047, -.202], [.535, .023, -.261], [.655, .006, -.388]],
];

export function createCrab() {
  parts ||= materialsAndGeometry();
  const root = new THREE.Group();
  const model = new THREE.Group();
  const body = new THREE.Group();
  root.name = 'Cangrejo de roca del Pacífico';
  root.add(model);
  model.add(body);
  mesh(parts.shellGeometry, parts.shell, body, 'Caparazón');

  for (let i = 0; i < 4; i++) {
    const plate = mesh(parts.oval, parts.belly, body, 'Placa abdominal');
    plate.scale.set(.079 - i * .009, .020, .057);
    plate.position.set(0, -.088 + i * .003, -.129 + i * .051);
  }

  const legs = [], claws = [], eyes = [];
  const legHinges = new THREE.InstancedMesh(parts.hinge, parts.joint, legShape.length * 4);
  legHinges.name = 'Bisagras de las patas';
  legHinges.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  legHinges.castShadow = legHinges.receiveShadow = true;
  legHinges.frustumCulled = false;
  model.add(legHinges);
  for (const side of [-1, 1]) {
    for (let row = 0; row < legShape.length; row++) {
      const design = legShape[row].map(([x, y, z]) => new THREE.Vector3(x * side, y, z));
      const nodes = design.map((point) => point.clone());
      const sections = parts.legSections.map((geometry) => mesh(geometry, parts.limb, model, 'Pata articulada'));
      const thickness = 1.05 - row * 0.078;
      for (const section of sections) section.scale.set(thickness, thickness, 1);
      legs.push({ side, row, design, nodes, sections, thickness, hingeIndex: legs.length * 2 });
    }

    const arm = new THREE.Group();
    const wrist = new THREE.Group();
    const palm = new THREE.Group();
    const finger = new THREE.Group();
    arm.position.set(side * .270, -.011, .123);
    arm.scale.x = side;
    wrist.position.set(.151, .009, .115);
    palm.position.set(.062, -.012, .154);
    finger.position.set(-.074, .002, .133);
    body.add(arm);
    arm.add(wrist);
    wrist.add(palm);
    palm.add(finger);
    mesh(parts.upperArm, parts.limb, arm, 'Brazo anterior');
    mesh(parts.forearm, parts.limb, wrist, 'Antebrazo');
    mesh(parts.palm, parts.shell, palm, 'Pinza');
    mesh(parts.fixedFinger, parts.limb, palm, 'Dedo fijo');
    mesh(parts.movingFinger, parts.limb, finger, 'Dedo móvil');
    const fingerHinge = mesh(parts.hinge, parts.joint, finger, 'Base del dedo móvil');
    fingerHinge.position.set(.006, 0, -.003);
    fingerHinge.scale.set(.044, .042, .039);
    claws.push({ side, arm, wrist, palm, finger });

    const eyeSocket = new THREE.Group();
    eyeSocket.position.set(side * .143, .044, .270);
    eyeSocket.scale.x = side;
    body.add(eyeSocket);
    mesh(parts.stalk, parts.limb, eyeSocket, 'Pedúnculo ocular');
    const eye = mesh(parts.oval, parts.eye, eyeSocket, 'Ojo compuesto');
    eye.position.set(.007, .057, .038);
    eye.scale.set(.021, .020, .023);
    const feeler = mesh(parts.feeler, parts.limb, body, 'Anténula');
    feeler.position.set(side * .041, -.026, .269);
    feeler.scale.x = side;
    eyes.push({ side, eyeSocket, feeler });
  }

  const segmentDirection = new THREE.Vector3();
  const hingeTransform = new THREE.Object3D();
  let lastTime = 0, gait = 0, collapse = 0;

  function update(t, { moving = false, windup = 0, strike = 0, hit = 0, dead = 0 } = {}) {
    const dt = clamp(t - lastTime, 0, 0.06);
    lastTime = t;
    gait = lerp(gait, moving && !dead ? 1 : 0, 1 - Math.exp(-dt * 17));
    collapse = lerp(collapse, clamp(Number(dead), 0, 1) || 0, 1 - Math.exp(-dt * 9));
    const hurt = clamp(hit, 0, 1) * (1 - collapse);
    const prep = clamp(windup, 0, 1) * (1 - collapse);
    const snap = clamp(strike, 0, 1) * (1 - collapse);
    const pace = t * 8.7;
    const tilt = collapse * 1.48;
    model.rotation.set(-.16 * collapse, 0, tilt);
    model.position.y = .345 * Math.sin(tilt);
    body.position.set(0, .229 + .009 * Math.sin(t * 2.7) + gait * .019 * Math.cos(pace * 2) + prep * .038 - snap * .024, -.026 * hurt);
    body.rotation.set(prep * -.12 + snap * .105 - hurt * .16, gait * Math.sin(pace) * .036, gait * Math.sin(pace) * .038 - hurt * .09);

    for (const { side, row, design, nodes, sections, thickness, hingeIndex } of legs) {
      const phase = pace - row * 1.72 + (side === 1 ? Math.PI : 0);
      const stride = gait * Math.cos(phase);
      const lift = gait * Math.max(0, Math.sin(phase));
      nodes[0].copy(design[0]).applyEuler(body.rotation).add(body.position);
      nodes[1].copy(design[1]);
      nodes[1].y += body.position.y + lift * .020;
      nodes[1].z += stride * .024;
      nodes[2].copy(design[2]);
      nodes[2].y += body.position.y + lift * .048;
      nodes[2].z += stride * .048;
      nodes[3].copy(design[3]);
      nodes[3].x += side * (.034 * stride);
      nodes[3].y += lift * .105;
      nodes[3].z += stride * .115;
      for (let i = 1; i < nodes.length; i++) {
        const tuck = i / (nodes.length - 1) * collapse;
        nodes[i].x = lerp(nodes[i].x, side * (.345 + (3 - i) * .009), tuck);
        nodes[i].y = lerp(nodes[i].y, .136 + .028 * Math.sin(row + i), tuck);
        nodes[i].z -= .064 * tuck;
      }
      sections.forEach((section, index) => placeSegment(section, nodes[index], nodes[index + 1], segmentDirection));
      for (let i = 0; i < 2; i++) {
        const radius = (i === 0 ? .032 : .029) * thickness;
        hingeTransform.position.copy(nodes[i + 1]);
        hingeTransform.scale.set(radius, radius * .92, radius);
        hingeTransform.updateMatrix();
        legHinges.setMatrixAt(hingeIndex + i, hingeTransform.matrix);
      }
    }
    legHinges.instanceMatrix.needsUpdate = true;

    for (const { side, arm, wrist, palm, finger } of claws) {
      const sway = .025 * gait * Math.sin(pace + side);
      arm.rotation.set(-.09 - prep * .67 + snap * .18 + hurt * .25, side * (.045 + prep * .24 - snap * .23 - collapse * .79), sway);
      wrist.rotation.x = .12 + prep * .28 - snap * .22 + collapse * .24;
      wrist.rotation.y = -.49 + prep * .11 - snap * .20 + collapse * .32;
      palm.rotation.x = -.15 + prep * .14 + snap * .17;
      finger.rotation.y = -(.18 + prep * .51 + Math.sin(t * 3 + side) * .032) * (1 - snap * .92) * (1 - collapse * .73);
    }

    for (const { side, eyeSocket, feeler } of eyes) {
      eyeSocket.rotation.set(.04 + .048 * Math.sin(t * 2.3 + side), side * (.08 + .043 * Math.sin(t * 2.4)), 0);
      feeler.rotation.y = side * (.14 + .18 * Math.sin(t * 5.1 + side));
    }
  }

  update(0);
  return { root, update };
}
