// The car: a lofted, high-polygon tuner coupe. Everything is computed here, no model file.
import * as THREE from 'three';

const HALF = 2.25, AXLE_F = 1.36, AXLE_R = -1.30, R_WHEEL = 0.335;
export const DIM = { AXLE_F, AXLE_R, R_WHEEL };

// smooth curve through [z, value] pairs
function curve(pts) {
  const n = pts.length, m = pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    return (b[1] - a[1]) / (b[0] - a[0]);
  });
  return z => {
    if (z <= pts[0][0]) return pts[0][1];
    if (z >= pts[n - 1][0]) return pts[n - 1][1];
    let i = 0; while (z > pts[i + 1][0]) i++;
    const h = pts[i + 1][0] - pts[i][0], t = (z - pts[i][0]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * pts[i][1] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * pts[i + 1][1] + (t3 - t2) * h * m[i + 1];
  };
}
const gauss = (x, s) => Math.exp(-(x * x) / (s * s));
const width = curve([[-2.25, .84], [-1.9, .895], [-1.3, .945], [-.5, .885], [.4, .88], [1.36, .935], [1.9, .87], [2.25, .74]]);
const shoulder = curve([[-2.25, .70], [-1.3, .68], [0, .62], [1.36, .60], [2.25, .50]]);
const bottom = curve([[-2.25, .25], [-1.7, .19], [0, .17], [1.7, .15], [2.25, .16]]);
const top = curve([[-2.25, .96], [-2.0, .985], [-1.6, .985], [-.8, .95], [.2, .92], [.95, .885], [1.5, .82], [1.95, .735], [2.25, .63]]);

function topAt(x, z) {
  const ax = Math.abs(x);
  return top(z)
    + .05 * gauss(z - AXLE_F, .55) * gauss(ax - .74, .17)
    + .055 * gauss(z - AXLE_R, .6) * gauss(ax - .76, .18)
    + .016 * gauss(ax - .36, .05) * THREE.MathUtils.smoothstep(z, .8, 1.1) * (1 - THREE.MathUtils.smoothstep(z, 1.7, 2.1));
}
function bodyPoint(z, u) { // u: 0 bottom right ... 1 bottom left
  const side = u < .5 ? 1 : -1, q = u < .5 ? u * 2 : (1 - u) * 2; // 0 bottom, 1 roof centre
  const s = Math.abs(z) / HALF, kx = Math.pow(Math.max(0, 1 - Math.pow(s, 22)), .42), ky = Math.pow(Math.max(0, 1 - Math.pow(s, 34)), .36);
  const w = width(z), ym = shoulder(z), yb = bottom(z);
  let x, y;
  if (q < .34) {
    const t = 1 - q / .34;
    y = ym - (ym - yb) * t;
    x = w * (1 - .055 * t * t) - .024 * gauss(y - .43, .085) * gauss(z - .05, .8) + .014 * gauss(y - .235, .04);
  } else {
    const a = (q - .34) / .66 * Math.PI / 2, n = 2 / 3.6;
    x = w * Math.pow(Math.max(0, Math.cos(a)), n);
    y = ym + (topAt(x, z) - ym) * Math.pow(Math.sin(a), n);
  }
  return [side * x * kx, .47 + (y - .47) * ky, z];
}
const roof = curve([[-1.86, .965], [-1.5, 1.06], [-1.1, 1.185], [-.65, 1.262], [-.15, 1.285], [.2, 1.235], [.6, 1.06], [.98, .87]]);
const cabin = curve([[-1.86, .60], [-1.2, .71], [-.3, .765], [.4, .76], [.98, .66]]);
function cabinPoint(z, u) {
  const a = u * Math.PI, n = 2 / 3.1, base = .80, h = roof(z) - base;
  const c = Math.cos(a), sn = Math.pow(Math.max(0, Math.sin(a)), n);
  const x = Math.sign(c) * Math.pow(Math.abs(c), n) * cabin(z) * (1 - .30 * sn * THREE.MathUtils.clamp(h / .45, 0, 1));
  return [x, base + h * sn, z];
}
function loft(fn, zs, around) {
  const pos = [], idx = [];
  zs.forEach(z => { for (let j = 0; j <= around; j++) pos.push(...fn(z, j / around)); });
  const W = around + 1;
  for (let i = 0; i < zs.length - 1; i++) for (let j = 0; j < around; j++) {
    const a = i * W + j, b = a + 1, c = a + W, d = c + 1;
    idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

const GLSL_COMMON = /* glsl */`
varying vec3 vP; varying vec3 vN0; uniform vec3 uVinyl; uniform float uBrake;
float gGlow; vec3 gEmit;
float ln(float d, float w){ float f = fwidth(d); return 1. - smoothstep(w, w + f * 1.5, abs(d)); }
float in01(float v, float a, float b){ float f = fwidth(v) + 1e-5; return smoothstep(a - f, a + f, v) * (1. - smoothstep(b - f, b + f, v)); }
float below(float d){ float f = fwidth(d) + 1e-5; return 1. - smoothstep(-f, f, d); }
void cutWheels(){ float ax = abs(vP.x);
  if (ax > .40 && (length(vec2(vP.z - ${AXLE_F.toFixed(3)}, vP.y - .335)) < .385 || length(vec2(vP.z - (${AXLE_R.toFixed(3)}), vP.y - .335)) < .385)) discard; }
`;
function paint(uniforms, cabinPart) {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: .55, roughness: .32, clearcoat: 1, clearcoatRoughness: .025, side: THREE.DoubleSide, envMapIntensity: 1.25 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP; varying vec3 vN0;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position; vN0 = normal;');
    const body = cabinPart ? /* glsl */`
      vec3 nn = normalize(vN0); float ax = abs(vP.x), an = abs(nn.x);
      float front = in01(nn.z, .33, 9.) * below(an - .47);
      float rear = in01(-nn.z, .24, 9.) * below(an - .47) * in01(vP.y, .985, 9.);
      float side = in01(an, .60, 9.) * in01(vP.z, -1.18 + (vP.y - .9) * .9, .74 - (vP.y - .9) * 1.55) * in01(vP.y, .925, 1.205);
      side *= 1. - ln(vP.z + .52 + (vP.y - 1.) * .12, .022);
      gGlass = clamp(front + rear + side, 0., 1.);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.006,.008,.012), gGlass);
      float strip = in01(vP.y, 1.17, 1.4) * front; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.0), strip);
    ` : /* glsl */`
      vec3 nn = normalize(vN0); float ax = abs(vP.x), z = vP.z, y = vP.y;
      cutWheels();
      // vinyl: two blades that run from the front fender to the tail
      float sd = in01(abs(nn.x), .55, 9.);
      float c1 = y - (.47 + .13 * sin(z * 1.55 + 2.1)), t1 = .055 * smoothstep(1.25, .1, z) * smoothstep(-2.2, -1.0, z) + .004;
      float c2 = y - (.40 + .17 * sin(z * 1.25 + 2.35)), t2 = .026 * smoothstep(1.0, .2, z) * smoothstep(-2.1, -.6, z) + .002;
      float v = clamp(below(abs(c1) - t1) * in01(z, -2.05, 1.05) + below(abs(c2) - t2) * in01(z, -2.0, .95), 0., 1.) * sd;
      float tops = in01(nn.y, .6, 9.) * (in01(ax, .10, .235) + in01(ax, .255, .27));
      v = max(v, tops);
      diffuseColor.rgb = mix(diffuseColor.rgb, uVinyl, v);
      // shut lines
      float L = 0.;
      L += ln(z - .66 - (y - .5) * .12, .0035) * in01(ax, .6, 9.) * in01(y, .27, .93);
      L += ln(z + .58 + (y - .5) * .10, .0035) * in01(ax, .6, 9.) * in01(y, .27, .95);
      L += ln(y - .27, .003) * in01(ax, .6, 9.) * in01(z, -.56, .63);
      L += ln(ax - (.70 - .07 * (z - .9)), .0035) * in01(nn.y, .45, 9.) * in01(z, .9, 1.93);
      L += ln(z - 1.93 + ax * ax * .22, .0035) * in01(ax, -1., .64) * in01(nn.y, .3, 9.);
      L += ln(z + 1.72, .0035) * in01(ax, -1., .63) * in01(nn.y, .45, 9.);
      L += ln(ax - .63, .0035) * in01(nn.y, .45, 9.) * in01(z, -2.3, -1.72);
      // openings
      float F = in01(z, 1.86, 9.), B = in01(-z, 1.95, 9.);
      float mesh = .35 + .65 * step(.5, fract((vP.x + y) * 34.)) * step(.5, fract((vP.x - y) * 34.));
      float big = below(max(abs(vP.x) - .43 + (y - .2) * .35, abs(y - .285) - .085)) * F;
      float slim = below(max(abs(vP.x) - .33, abs(y - .505) - .022)) * F;
      float air = below(max(abs(ax - .615) - .085 + (y - .25) * .3, abs(y - .28) - .07)) * F;
      float dif = in01(y, .0, .33) * below(ax - .60) * B;
      gHole = clamp(big + slim + air + dif, 0., 1.);
      vent = in01(nn.y, .6, 9.) * below(max(abs(ax - .47) - .055, abs(z - 1.32) - .14)) * step(.45, fract(z * 22.));
      gHole = max(gHole, vent);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.004) + .012 * mesh, gHole);
      // head lights: slim and angry
      float hy = y - (.575 + (ax - .55) * .13);
      float lamp = below(max(abs(ax - .575) - .185, max(hy - .030 - (ax - .4) * .06, -hy - .030))) * in01(z, 1.7, 9.);
      float bulb = below(length(vec2(ax - .50, hy)) - .024) + below(length(vec2(ax - .635, hy)) - .026);
      float brow = below(abs(hy + .024) - .006) * lamp;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.02,.022,.03), lamp);
      gEmit += lamp * (bulb * vec3(9.,10.,12.) + brow * vec3(5.,7.,10.) + vec3(.10,.13,.18));
      // tail lights: twin rings
      float ty = y - .765; float r1 = length(vec2(ax - .47, ty)), r2 = length(vec2(ax - .675, ty));
      float pan = below(max(abs(vP.x) - .79, abs(ty) - .098)) * B;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.008), pan);
      float rings = below(abs(r1 - .062) - .013) + below(abs(r2 - .062) - .013) + below(min(r1, r2) - .022);
      gEmit += pan * rings * vec3(3.4, .05, .03) * (1. + 2.6 * uBrake);
      gHole = max(gHole, pan * .5);
      diffuseColor.rgb *= 1. - .93 * clamp(L, 0., 1.) * (1. - lamp);
    `;
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + GLSL_COMMON + 'float gGlass = 0.; float gHole = 0.; float vent = 0.;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ngEmit = vec3(0.);' + body)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(mix(roughnessFactor, .04, gGlass), .75, gHole);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 0., max(gGlass, gHole));')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += gEmit;')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= 1. - gHole;');
  };
  m.customProgramCacheKey = () => cabinPart ? 'cabin' : 'body';
  return m;
}

function wheel(mats) {
  const g = new THREE.Group(), R = R_WHEEL, W = .13;
  const lathe = (pts, mat, seg = 128) => { const m = new THREE.Mesh(new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), seg), mat); m.rotation.z = -Math.PI / 2; g.add(m); return m; };
  // tyre with two grooves
  const t = []; for (let i = 0; i <= 10; i++) { const a = i / 10 * Math.PI / 2; t.push([.252 + (R - .252) * Math.sin(a) ** .55, -W + .03 * (1 - Math.cos(a)) - .012 * Math.sin(a * 2)]); }
  const tread = [[R, -.075], [R, -.045], [R - .009, -.043], [R - .009, -.033], [R, -.031], [R, .031], [R - .009, .033], [R - .009, .043], [R, .045], [R, .075]];
  lathe([...t, ...tread, ...t.slice().reverse().map(p => [p[0], -p[1]])], mats.tyre, 160);
  // rim barrel and lip
  lathe([[.20, -.12], [.235, -.118], [.244, -.10], [.228, -.05], [.225, .05], [.236, .09], [.258, .112], [.262, .122], [.256, .128], [.247, .118], [.232, .092], [.222, .055]], mats.chrome, 160);
  // ten spokes in five pairs
  for (let i = 0; i < 5; i++) for (const o of [-1, 1]) {
    const s = new THREE.Shape(); const a0 = .024, a1 = .013;
    s.moveTo(-a0 * .9, .035); s.lineTo(a0 * .9, .035); s.quadraticCurveTo(a1 * .8, .13, a1, .238); s.lineTo(-a1, .238); s.quadraticCurveTo(-a1 * .8, .13, -a0 * .9, .035);
    const e = new THREE.ExtrudeGeometry(s, { depth: .016, bevelEnabled: true, bevelThickness: .006, bevelSize: .005, bevelSegments: 5, curveSegments: 16 });
    const p = e.attributes.position; for (let k = 0; k < p.count; k++) { const r = Math.hypot(p.getX(k), p.getY(k)); p.setZ(k, p.getZ(k) + .055 + .035 * Math.sin(Math.min(1, r / .24) * Math.PI * .5)); }
    e.computeVertexNormals();
    const m = new THREE.Mesh(e, mats.chrome); const h = new THREE.Group(); h.rotation.y = Math.PI / 2; m.rotation.z = i / 5 * Math.PI * 2 + o * .17; h.add(m); g.add(h);
  }
  lathe([[0, .098], [.022, .098], [.03, .092], [.034, .08], [.05, .075], [.055, .06], [.055, .03]], mats.chrome, 64);
  for (let i = 0; i < 5; i++) { const b = new THREE.Mesh(new THREE.CylinderGeometry(.006, .006, .012, 6), mats.dark); const a = i / 5 * 6.283 + .31; b.position.set(.08, Math.cos(a) * .042, Math.sin(a) * .042); b.rotation.z = Math.PI / 2; g.add(b); }
  lathe([[.06, .012], [.165, .012], [.168, .008], [.168, -.008], [.165, -.012], [.06, -.012]], mats.disc, 96);
  return g;
}

export function buildCar() {
  const car = new THREE.Group(), body = new THREE.Group(); car.add(body);
  const u = { uVinyl: { value: new THREE.Color(0x111318) }, uBrake: { value: 0 } };
  const pBody = paint(u, false), pCabin = paint(u, true);
  const zs = []; const N = 300;
  for (let i = 0; i <= N; i++) { const t = i / N * 2 - 1; zs.push(HALF * Math.sign(t) * (1 - Math.pow(1 - Math.abs(t), 1.9))); }
  body.add(new THREE.Mesh(loft(bodyPoint, zs, 240), pBody));
  const cz = []; for (let i = 0; i <= 180; i++) cz.push(-1.86 + 2.84 * i / 180);
  body.add(new THREE.Mesh(loft(cabinPoint, cz, 180), pCabin));

  const gloss = new THREE.MeshPhysicalMaterial({ color: 0x07080a, roughness: .35, metalness: .2, clearcoat: .8, clearcoatRoughness: .1 });
  const mats = {
    tyre: new THREE.MeshStandardMaterial({ color: 0x0b0b0c, roughness: .78 }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xdfe5ee, metalness: 1, roughness: .13, envMapIntensity: 1.5 }),
    disc: new THREE.MeshStandardMaterial({ color: 0x8a8d92, metalness: 1, roughness: .35 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x08090b, roughness: .8, side: THREE.DoubleSide })
  };
  // arch lips, wells, floor
  for (const z0 of [AXLE_F, AXLE_R]) for (const s of [1, -1]) {
    const pts = [];
    for (let i = 0; i <= 60; i++) {
      const a = -.36 + (Math.PI + .72) * i / 60, z = z0 + Math.cos(a) * .388, y = .335 + Math.sin(a) * .388;
      const w = width(z), ym = shoulder(z); let x = w;
      if (y > ym) { const yt = topAt(w * .9, z); x = w * Math.pow(Math.max(0, 1 - Math.pow((y - ym) / (yt - ym), 3.6)), 1 / 3.6); }
      else { const t = (ym - y) / (ym - bottom(z)); x = w * (1 - .055 * Math.min(1, t) ** 2); }
      if (y > .17) pts.push(new THREE.Vector3(s * (x + .002), y, z));
    }
    body.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 120, .013, 14), pBodyPlain(car)));
    const well = new THREE.Mesh(new THREE.CylinderGeometry(.392, .392, .42, 64, 1, true), mats.dark); well.rotation.z = Math.PI / 2; well.position.set(s * .62, .335, z0); body.add(well);
    const cap = new THREE.Mesh(new THREE.CircleGeometry(.392, 48), mats.dark); cap.rotation.y = Math.PI / 2; cap.position.set(s * .43, .335, z0); body.add(cap);
  }
  const floor = new THREE.Mesh(new THREE.BoxGeometry(1.2, .06, 4.1), mats.dark); floor.position.y = .19; body.add(floor);

  // splitter, skirts, diffuser
  const plate = (pts, h, y, mat) => { const s = new THREE.Shape(pts.map(p => new THREE.Vector2(...p))); const g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: true, bevelSize: .008, bevelThickness: .008, bevelSegments: 5 }); g.rotateX(Math.PI / 2); const m = new THREE.Mesh(g, mat); m.position.y = y; body.add(m); return m; };
  const sp = []; for (let i = 0; i <= 40; i++) { const x = -.86 + 1.72 * i / 40; sp.push([x, 2.33 - .36 * Math.pow(Math.abs(x) / .86, 3.2)]); }
  plate([...sp, [.80, 1.85], [-.80, 1.85]], .018, .155, gloss);
  for (const s of [1, -1]) {
    plate([[s * .80, .95], [s * .925, .90], [s * .93, -.80], [s * .84, -.88], [s * .80, -.88]], .05, .20, gloss);
    const can = new THREE.Mesh(new THREE.LatheGeometry([[.03, -.12], [.052, -.12], [.055, .0], [.063, .07], [.060, .078], [.052, .07], [.048, -.02]].map(p => new THREE.Vector2(...p)), 64), mats.chrome); can.rotation.x = -Math.PI / 2; can.position.set(s * .52, .265, -2.26); body.add(can);
    // mirrors
    const mg = new THREE.SphereGeometry(1, 48, 32), mp = mg.attributes.position; for (let i = 0; i < mp.count; i++) { const f = v => Math.sign(v) * Math.pow(Math.abs(v), .72); mp.setXYZ(i, f(mp.getX(i)) * .098, f(mp.getY(i)) * .058, mp.getZ(i) < 0 ? mp.getZ(i) * .02 : mp.getZ(i) * .075); } mg.computeVertexNormals();
    const mir = new THREE.Mesh(mg, pBodyPlain(car)); mir.position.set(s * .945, .985, .55); body.add(mir);
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(.014, .16, 8, 16), gloss); arm.rotation.z = Math.PI / 2 - s * .35; arm.position.set(s * .84, .945, .56); body.add(arm);
  }
  for (let i = -3; i <= 3; i++) { const f = new THREE.Mesh(new THREE.BoxGeometry(.012, .13, .34), gloss); f.position.set(i * .11, .215, -2.14); body.add(f); }
  // wing: a real aerofoil section
  const wing = new THREE.Shape(); const W = [];
  for (let i = 0; i <= 40; i++) { const a = i / 40 * Math.PI * 2, c = (1 - Math.cos(a)) / 2, th = .10 * (1.48 * Math.sqrt(c) - .63 * c - 1.76 * c * c + 1.42 * c ** 3 - .51 * c ** 4); W.push(new THREE.Vector2(.31 * c, .31 * ((a < Math.PI ? 1 : -1) * th - .06 * Math.sin(Math.PI * c)))); }
  wing.setFromPoints(W);
  const wg = new THREE.ExtrudeGeometry(wing, { depth: 1.56, steps: 60, bevelEnabled: false }); wg.translate(0, 0, -.78); wg.rotateY(Math.PI / 2);
  { const p = wg.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i); p.setY(i, p.getY(i) - .05 * Math.pow(Math.abs(x) / .78, 3)); } wg.computeVertexNormals(); }
  const wm = new THREE.Mesh(wg, gloss); wm.rotation.x = -.13; wm.position.set(0, 1.30, -1.80); body.add(wm);
  for (const s of [1, -1]) {
    const es = new THREE.Shape(); es.moveTo(-.19, -.11); es.lineTo(.16, -.06); es.quadraticCurveTo(.19, .0, .15, .035); es.lineTo(-.17, .055); es.quadraticCurveTo(-.22, -.02, -.19, -.11);
    const e = new THREE.Mesh(new THREE.ExtrudeGeometry(es, { depth: .010, bevelEnabled: true, bevelSize: .005, bevelThickness: .004, bevelSegments: 5, curveSegments: 20 }), pBodyPlain(car)); e.rotation.y = -Math.PI / 2; e.position.set(s * .785 + .005, 1.27, -1.95); body.add(e);
    const st = new THREE.Shape(); st.moveTo(-.09, 0); st.lineTo(.09, 0); st.quadraticCurveTo(.02, .16, .05, .31); st.lineTo(-.06, .31); st.quadraticCurveTo(-.10, .15, -.09, 0);
    const t = new THREE.Mesh(new THREE.ExtrudeGeometry(st, { depth: .014, bevelEnabled: true, bevelSize: .004, bevelThickness: .004, bevelSegments: 4, curveSegments: 20 }), gloss); t.rotation.y = -Math.PI / 2; t.position.set(s * .43 + .007, .965, -1.93); body.add(t);
  }
  // number plate
  const pc = document.createElement('canvas'); pc.width = 512; pc.height = 112; const x = pc.getContext('2d'); x.fillStyle = '#f4f4f2'; x.fillRect(0, 0, 512, 112); x.fillStyle = '#1b45a8'; x.fillRect(0, 0, 48, 112); x.fillStyle = '#fff'; x.font = 'bold 26px Arial'; x.fillText('TR', 7, 98); x.fillStyle = '#111'; x.font = 'bold 86px Arial'; x.textAlign = 'center'; x.fillText('35 AGM 26', 282, 87);
  const pt = new THREE.CanvasTexture(pc); pt.colorSpace = THREE.SRGBColorSpace; pt.anisotropy = 8;
  const pl = new THREE.Mesh(new THREE.BoxGeometry(.46, .10, .012), [mats.dark, mats.dark, mats.dark, mats.dark, mats.dark, new THREE.MeshStandardMaterial({ map: pt, roughness: .5, emissiveMap: pt, emissive: 0xffffff, emissiveIntensity: .22 })]); pl.position.set(0, .50, -2.262); body.add(pl);

  // wheels
  const wheels = [];
  for (const [z, front] of [[AXLE_F, true], [AXLE_R, false]]) for (const s of [1, -1]) {
    const steer = new THREE.Group(); steer.position.set(s * .795, R_WHEEL, z); const spin = wheel(mats); const flip = new THREE.Group(); flip.rotation.y = s > 0 ? 0 : Math.PI; flip.add(spin); steer.add(flip);
    const cal = new THREE.Mesh(new THREE.TorusGeometry(.135, .034, 16, 40, 1.1), new THREE.MeshPhysicalMaterial({ color: 0xffc400, roughness: .3, clearcoat: 1 })); cal.rotation.y = Math.PI / 2; cal.rotation.x = .3; cal.position.x = s * .012; steer.add(cal);
    car.add(steer); wheels.push({ steer, spin, front, dir: s });
  }
  // flames of the nitro
  const flames = [1, -1].map(s => { const f = new THREE.Mesh(new THREE.ConeGeometry(.05, .55, 24, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.2, 3.2, 9), transparent: true, opacity: .85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); f.rotation.x = -Math.PI / 2; f.position.set(s * .52, .265, -2.6); f.visible = false; body.add(f); return f; });
  function setColor(main, vinyl) { [pBody, pCabin, ...(car.userData.plain ? [car.userData.plain] : [])].forEach(m => m.color.set(main)); u.uVinyl.value.set(vinyl); }
  return { car, body, wheels, flames, setColor, uniforms: u };
}
function pBodyPlain(car) {
  return car.userData.plain ||= new THREE.MeshPhysicalMaterial({ metalness: .55, roughness: .32, clearcoat: 1, clearcoatRoughness: .025, envMapIntensity: 1.25 });
}
