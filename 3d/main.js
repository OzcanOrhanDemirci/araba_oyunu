import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { buildCar, DIM } from './car.js';

const Q = new URLSearchParams(location.search);
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
document.body.prepend(renderer.domElement);
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x070a18); scene.fog = new THREE.FogExp2(0x0a0d20, .0052);
const camera = new THREE.PerspectiveCamera(55, 1, .1, 900);
const rnd = (s => () => (s = (s * 16807) % 2147483647) / 2147483647)(20261229);

// reflections: a small neon studio baked into an environment map
{
  const e = new THREE.Scene(); e.background = new THREE.Color(0x05070f);
  const strip = (c, k, w, h, x, y, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); e.add(m); };
  for (let i = -3; i <= 3; i++) strip(0xdfe9ff, 9, 9, .7, 0, 9, i * 4.2);
  for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283; strip([0x18c8ff, 0xff2fa0, 0xffa040, 0x7a5cff][i % 4], 4.5, 1.2 + (i % 3), .8 + (i % 2) * 1.6, Math.cos(a) * 14, 1.2 + (i % 3) * 1.4, Math.sin(a) * 14); }
  const fl = new THREE.Mesh(new THREE.CircleGeometry(30, 32), new THREE.MeshBasicMaterial({ color: 0x0b0d14 })); fl.rotation.x = -Math.PI / 2; fl.position.y = -2; e.add(fl);
  const p = new THREE.PMREMGenerator(renderer); scene.environment = p.fromScene(e, .012).texture; scene.environmentIntensity = .85;
}
scene.add(new THREE.HemisphereLight(0x5570c0, 0x101018, .7));
const moon = new THREE.DirectionalLight(0xa9c2ff, .7); moon.position.set(-3, 6, 2); scene.add(moon);

// track
const ROAD = 9;
const P = [[0, 0], [0, 150], [30, 260], [130, 300], [230, 250], [250, 140], [340, 60], [440, 80], [500, 0], [470, -120], [350, -170], [240, -110], [150, -150], [90, -230], [10, -190], [-10, -90]];
const path = new THREE.CatmullRomCurve3(P.map(p => new THREE.Vector3(p[0], 0, p[1])), true, 'centripetal');
const N = 1600, pts = path.getSpacedPoints(N).slice(0, N), LEN = path.getLength();
const tan = pts.map((p, i) => pts[(i + 1) % N].clone().sub(pts[(i - 1 + N) % N]).normalize());
const nor = tan.map(t => new THREE.Vector3(t.z, 0, -t.x));
function ribbon(a, b, ya, yb, mat, vScale = 12) {
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= N; i++) { const k = i % N; for (const [o, y, u] of [[a, ya, 0], [b, yb, 1]]) { pos.push(pts[k].x + nor[k].x * o, y, pts[k].z + nor[k].z * o); uv.push(u, i / N * LEN / vScale); } if (i < N) { const v = i * 2; idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat); mat.side = THREE.DoubleSide; scene.add(m); return m;
}
function canvas(w, h, f, srgb = true) { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 16; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; }
const asphalt = canvas(1024, 1024, (x, w, h) => {
  x.fillStyle = '#17181d'; x.fillRect(0, 0, w, h);
  for (let i = 0; i < 60000; i++) { const v = 14 + rnd() * 34 | 0; x.fillStyle = `rgba(${v},${v},${v + 4},.5)`; x.fillRect(rnd() * w, rnd() * h, 1.6, 1.6); }
  x.fillStyle = '#d9d9d2'; x.fillRect(w * .035, 0, 9, h); x.fillRect(w * .957, 0, 9, h);
  x.fillStyle = '#e8a21a'; x.fillRect(w * .487, 0, 7, h); x.fillRect(w * .506, 0, 7, h);
  x.fillStyle = '#c9c9c4'; for (const u of [.26, .735]) x.fillRect(w * u, 0, 9, h * .45);
});
const wet = canvas(1024, 1024, (x, w, h) => { x.fillStyle = '#777'; x.fillRect(0, 0, w, h); for (let i = 0; i < 70; i++) { const X = rnd() * w, Y = rnd() * h, r = 40 + rnd() * 150; for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) { const g = x.createRadialGradient(X + dx, Y + dy, 0, X + dx, Y + dy, r); g.addColorStop(0, 'rgba(26,26,26,.85)'); g.addColorStop(1, 'rgba(26,26,26,0)'); x.fillStyle = g; x.fillRect(X + dx - r, Y + dy - r, r * 2, r * 2); } } }, false);
ribbon(-ROAD, ROAD, 0, 0, new THREE.MeshStandardMaterial({ map: asphalt, roughnessMap: wet, roughness: .85, metalness: .0, envMapIntensity: 1.1 }), 14);
const pave = new THREE.MeshStandardMaterial({ color: 0x23252c, roughness: .7 });
ribbon(-ROAD - 7, -ROAD, .16, .16, pave); ribbon(ROAD, ROAD + 7, .16, .16, pave);
const neon = (c, k) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k) });
const rail = new THREE.MeshStandardMaterial({ color: 0x7c828c, metalness: .9, roughness: .35 });
for (const s of [-1, 1]) { ribbon(s * ROAD, s * ROAD, 0, .34, pave); ribbon(s * (ROAD + .25), s * (ROAD + .25), .42, .82, rail); ribbon(s * (ROAD + .24), s * (ROAD + .24), .86, .94, neon(s > 0 ? 0xff2470 : 0x12b8ff, 2.6)); }
const ground = new THREE.Mesh(new THREE.CircleGeometry(1400, 48), new THREE.MeshStandardMaterial({ color: 0x0b0c12, roughness: .95 })); ground.rotation.x = -Math.PI / 2; ground.position.set(230, -.06, 40); scene.add(ground);

// city
const clear = (x, z, r) => pts.every((p, i) => i % 4 || (p.x - x) ** 2 + (p.z - z) ** 2 > r * r);
const win = [['#ffd79a', '#9fd0ff'], ['#ffe9c4', '#ffb35c'], ['#8fe0ff', '#c9a4ff']].map(c => canvas(256, 512, (x, w, h) => { x.fillStyle = '#07080e'; x.fillRect(0, 0, w, h); for (let r = 0; r < 32; r++) for (let k = 0; k < 12; k++) if (rnd() < .42) { x.globalAlpha = .25 + rnd() * .75; x.fillStyle = c[rnd() * 2 | 0]; x.fillRect(k * 21.3 + 4, r * 16 + 4, 13, 8); } }));
const boxes = win.map(() => []);
for (let i = 0; i < N; i += 13) for (const s of [-1, 1]) for (const row of [0, 1]) {
  const w = 14 + rnd() * 10, d = 14 + rnd() * 10, h = 12 + rnd() * (row ? 85 : 42), o = s * (ROAD + 7 + d / 2 + 1 + row * 30), x = pts[i].x + nor[i].x * o, z = pts[i].z + nor[i].z * o;
  if (clear(x, z, ROAD + 7 + d / 2)) boxes[rnd() * 3 | 0].push([x, h / 2, z, w, h, d, Math.atan2(tan[i].x, tan[i].z)]);
}
const D = new THREE.Object3D();
boxes.forEach((b, k) => {
  const g = new THREE.BoxGeometry(1, 1, 1); const m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: 0x14161f, emissive: 0xffffff, emissiveMap: win[k], emissiveIntensity: .95, roughness: .6 }), b.length);
  b.forEach((q, i) => { D.position.set(q[0], q[1], q[2]); D.scale.set(q[5], q[4], q[3]); D.rotation.y = q[6]; D.updateMatrix(); m.setMatrixAt(i, D.matrix); }); scene.add(m);
});
const WORDS = [['KORDON', '#19d3ff'], ['DRIFT', '#ff2fa0'], ['ALSANCAK', '#ffb020'], ['GECE YARIŞI', '#7dff5a'], ['İZMİR 35', '#ff4a3d'], ['NİTRO', '#a47bff'], ['BOYOZ', '#ffd23c'], ['LASTİK', '#3cffd2'], ['GARAJ', '#ff7ac8']];
const signs = WORDS.map(([t, c]) => canvas(512, 128, (x, w, h) => { x.clearRect(0, 0, w, h); x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `italic 900 ${t.length > 8 ? 68 : 88}px "Segoe UI",Arial`; x.shadowColor = c; x.shadowBlur = 22; x.strokeStyle = c; x.lineWidth = 7; x.strokeText(t, w / 2, h / 2); x.fillStyle = '#fff'; x.fillText(t, w / 2, h / 2); }));
const blob = canvas(128, 128, x => { const g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, '#fff'); g.addColorStop(.4, 'rgba(255,255,255,.35)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); });
const glowMat = (c, o) => new THREE.MeshBasicMaterial({ map: blob, color: c, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false });
let n = 0;
for (let i = 20; i < N; i += 24) { const s = n % 2 ? 1 : -1, k = n % WORDS.length, o = s * (ROAD + 4.2);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(8, 2), new THREE.MeshBasicMaterial({ map: signs[k], transparent: true, color: new THREE.Color(1.25, 1.25, 1.25), side: THREE.DoubleSide, depthWrite: false })); m.position.set(pts[i].x + nor[i].x * o, 5.4 + (n % 3) * 1.8, pts[i].z + nor[i].z * o); m.lookAt(pts[i].x - tan[i].x * 14, m.position.y, pts[i].z - tan[i].z * 14); scene.add(m);
  const r = new THREE.Mesh(new THREE.PlaneGeometry(13, 7), glowMat(WORDS[k][1], .20)); r.rotation.set(-Math.PI / 2, 0, Math.atan2(nor[i].x, nor[i].z) + Math.PI / 2, 'YXZ'); r.position.set(pts[i].x + nor[i].x * s * (ROAD - 3), .03, pts[i].z + nor[i].z * s * (ROAD - 3)); scene.add(r); n++; }
// street lamps with their pools of light
{ const L = []; for (let i = 0; i < N; i += 32) for (const s of [-1, 1]) L.push([i, s]);
  const pole = new THREE.InstancedMesh(new THREE.CylinderGeometry(.07, .11, 8, 12), rail, L.length), arm = new THREE.InstancedMesh(new THREE.BoxGeometry(3, .08, .08), rail, L.length), head = new THREE.InstancedMesh(new THREE.BoxGeometry(1.1, .06, .3), neon(0xffc27a, 7), L.length), pool = new THREE.InstancedMesh(new THREE.PlaneGeometry(15, 15).rotateX(-Math.PI / 2), glowMat(0xffa95c, .20), L.length);
  L.forEach(([i, s], k) => { const at = (m, o, y) => { D.position.set(pts[i].x + nor[i].x * s * o, y, pts[i].z + nor[i].z * s * o); D.scale.setScalar(1); D.rotation.set(0, Math.atan2(-nor[i].z, nor[i].x), 0); D.updateMatrix(); m.setMatrixAt(k, D.matrix); }; at(pole, ROAD + 1, 4); at(arm, ROAD - .4, 8); at(head, ROAD - 1.8, 7.94); at(pool, ROAD - 3.4, .025); });
  scene.add(pole, arm, head, pool); }
// start arch
{ const g = new THREE.Group(); const bar = new THREE.Mesh(new THREE.BoxGeometry(ROAD * 2 + 2, 1.7, .5), new THREE.MeshStandardMaterial({ color: 0x0d0f16, roughness: .4 })); bar.position.y = 6.6; g.add(bar);
  for (const s of [-1, 1]) { const c = new THREE.Mesh(new THREE.BoxGeometry(.5, 7.4, .5), rail); c.position.set(s * (ROAD + .7), 3.7, 0); g.add(c); }
  for (const s of [-1, 1]) { const t = new THREE.Mesh(new THREE.PlaneGeometry(9, 2.25), new THREE.MeshBasicMaterial({ map: signs[3], transparent: true, color: new THREE.Color(1.3, 1.3, 1.3) })); t.position.set(0, 6.6, s * .27); if (s < 0) t.rotation.y = Math.PI; g.add(t); }
  g.position.copy(pts[12]); g.rotation.y = Math.atan2(tan[12].x, tan[12].z); scene.add(g); }

// car and its lights
const C = buildCar(); scene.add(C.car);
const COLORS = [[0xd00818, 0x0c0d11, 0x12b8ff], [0x0a3cff, 0xe9eef5, 0xff2fa0], [0xff6a00, 0x0b0c10, 0x7a5cff], [0x4bd10a, 0x0b0c10, 0x3cffb0], [0x5a10c8, 0xffc400, 0xff8a1e]];
const under = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 7.4), glowMat(0x12b8ff, .95)); under.rotation.x = -Math.PI / 2; under.position.y = .04; C.car.add(under);
const shade = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 5.1), new THREE.MeshBasicMaterial({ map: blob, color: 0x000000, transparent: true, opacity: .75, depthWrite: false })); shade.rotation.x = -Math.PI / 2; shade.position.y = .045; C.car.add(shade);
const tubes = [[.86, 0, 3.0, 0], [-.86, 0, 3.0, 0]].map(([x, z, l]) => { const m = new THREE.Mesh(new THREE.CapsuleGeometry(.012, l * .55, 6, 12), neon(0x12b8ff, 6)); m.rotation.x = Math.PI / 2; m.position.set(x, .165, z); C.body.add(m); return m; });
const ug = new THREE.PointLight(0x12b8ff, 1.6, 5, 1.4); ug.position.y = .22; C.car.add(ug);
for (const s of [1, -1]) { const h = new THREE.SpotLight(0xe6efff, 260, 75, .42, .75, 1.35); h.position.set(s * .6, .62, 2.3); h.target.position.set(s * 1.1, -.4, 22); C.car.add(h, h.target); }
const beam = new THREE.Mesh(new THREE.PlaneGeometry(9, 22), glowMat(0xbfd4ff, .16)); beam.rotation.x = -Math.PI / 2; beam.position.set(0, .05, 12); C.car.add(beam);
function color(i) { const [a, b, c] = COLORS[i]; C.setColor(a, b); under.material.color.set(c); ug.color.set(c); tubes.forEach(t => t.material.color.set(c).multiplyScalar(6)); }
color(+(Q.get('renk') || 1) - 1);

// driving
const S = { pos: pts[4].clone(), yaw: Math.atan2(tan[4].x, tan[4].z), v: 0, slip: 0, steer: 0, idx: 4, nitro: 1, lap: 0, t: 0, best: 0, last: 0, cam: 0, roll: 0, pitch: 0, on: false, half: false };
const key = {}; const MAP = { ArrowUp: 'KeyW', ArrowDown: 'KeyS', ArrowLeft: 'KeyA', ArrowRight: 'KeyD', ShiftRight: 'ShiftLeft' };
addEventListener('keydown', e => { const k = MAP[e.code] || e.code; if (/^(Key[WASD]|Space|Arrow)/.test(e.code)) e.preventDefault(); key[k] = true; if (e.repeat) return;
  if (/Key[WASD]/.test(k)) start(); if (k === 'KeyC') S.cam = (S.cam + 1) % 4; if (/^Digit[1-5]$/.test(k)) color(+k[5] - 1); if (k === 'KeyR') reset(); if (k === 'KeyM' && snd) snd.mute = !snd.mute; });
addEventListener('keyup', e => key[MAP[e.code] || e.code] = false); addEventListener('blur', () => { for (const k in key) key[k] = false; });
const $ = i => document.getElementById(i);
function start() { if (S.on) return; S.on = true; $('bas').style.opacity = 0; $('hiz').style.opacity = 1; $('sol').style.opacity = 1; try { sound(); } catch { } }
function reset() { S.pos.copy(pts[4]); S.yaw = Math.atan2(tan[4].x, tan[4].z); S.v = S.slip = S.t = 0; S.idx = 4; S.half = false; S.nitro = 1; }
let snd;
function sound() { if (snd) return; const a = new AudioContext(), g = a.createGain(), f = a.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 600; g.gain.value = 0; f.connect(g).connect(a.destination); const o = [1, .5, 1.503].map((m, i) => { const q = a.createOscillator(), h = a.createGain(); q.type = i === 1 ? 'square' : 'sawtooth'; h.gain.value = [.5, .35, .2][i]; q.connect(h).connect(f); q.start(); return [q, m]; });
  const b = a.createBuffer(1, a.sampleRate, a.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; const s = a.createBufferSource(); s.buffer = b; s.loop = true; const bf = a.createBiquadFilter(); bf.type = 'bandpass'; bf.frequency.value = 1500; bf.Q.value = 3; const sg = a.createGain(); sg.gain.value = 0; s.connect(bf).connect(sg).connect(a.destination); s.start(); snd = { a, g, f, o, sg, mute: false }; }
const VMAX = 74, GEARS = [0, 14, 26, 39, 53, 74, 99];
let gear = 1, rpm = 0;
function step(dt) {
  const up = key.KeyW ? 1 : 0, dn = key.KeyS ? 1 : 0, nit = key.ShiftLeft && up && S.nitro > .02; S.nitro = THREE.MathUtils.clamp(S.nitro + (nit ? -.28 : .07) * dt, 0, 1); S.boost = nit;
  const target = (key.KeyA ? 1 : 0) - (key.KeyD ? 1 : 0); S.steer += (target - S.steer) * Math.min(1, dt * (target ? 5 : 8));
  const av = Math.abs(S.v), top = nit ? 92 : VMAX;
  if (up) S.v += (S.v < 0 ? 26 : (nit ? 27 : 17) * Math.max(0, 1 - (S.v / top) ** 2)) * dt;
  if (dn) S.v -= (S.v > .5 ? 32 : S.v > -13 ? 9 : 0) * dt;
  if (!up && !dn) S.v -= Math.sign(S.v) * Math.min(av, (2.2 + av * .05) * dt); if (S.v > top) S.v -= 9 * dt;
  const hand = key.Space && av > 6; if (hand) S.v -= Math.sign(S.v) * 7 * dt;
  const rate = S.steer * Math.min(1, av / 9) * (2.05 / (1 + av * .030)) * (hand ? 1.55 : 1) * Math.sign(S.v || 1); S.yaw += rate * dt;
  const want = -rate * av * (hand ? .55 : .10); S.slip += (want - S.slip) * Math.min(1, dt * (hand ? 3.2 : 4.5)); S.slip = THREE.MathUtils.clamp(S.slip, -17, 17);
  const fx = Math.sin(S.yaw), fz = Math.cos(S.yaw); S.pos.x += (fx * S.v + fz * S.slip) * dt; S.pos.z += (fz * S.v - fx * S.slip) * dt;
  let b = 1e9, bi = S.idx; for (let k = -14; k <= 14; k++) { const i = (S.idx + k + N) % N, d = (pts[i].x - S.pos.x) ** 2 + (pts[i].z - S.pos.z) ** 2; if (d < b) { b = d; bi = i; } } const old = S.idx; S.idx = bi;
  const off = (S.pos.x - pts[bi].x) * nor[bi].x + (S.pos.z - pts[bi].z) * nor[bi].z, lim = ROAD - 1.1;
  if (Math.abs(off) > lim) { const s = Math.sign(off), over = off - s * lim; S.pos.x -= nor[bi].x * over; S.pos.z -= nor[bi].z * over; const ty = Math.atan2(tan[bi].x, tan[bi].z) + (S.v * (fx * tan[bi].x + fz * tan[bi].z) < 0 ? 0 : 0); let d = Math.atan2(Math.sin(ty - S.yaw), Math.cos(ty - S.yaw)); if (Math.abs(d) < 1.45) S.yaw += d * Math.min(1, dt * 5); S.v *= 1 - Math.min(.5, Math.abs(Math.sin(d)) * 2.2 * dt + .25 * dt); S.slip *= .8; S.hit = Math.min(1, av / 40); }
  if (bi > N * .45 && bi < N * .55) S.half = true; if (S.half && old > N - 60 && bi < 60 || S.half && old <= 12 && bi > 12 && bi < 60) { S.half = false; S.lap++; S.last = S.t; if (!S.best || S.t < S.best) S.best = S.t; S.t = 0; } S.t += dt;
  gear = 1; while (gear < 6 && av > GEARS[gear] * .97) gear++; rpm += ((.22 + .78 * (av - GEARS[gear - 1] * .72) / (GEARS[gear] - GEARS[gear - 1] * .72)) - rpm) * Math.min(1, dt * 9);
  const acc = (up - dn * 1.6) * Math.min(1, 1.2 - av / 110); S.pitch += (-acc * .016 - S.pitch) * Math.min(1, dt * 5); S.roll += (rate * Math.min(av, 40) * .0022 - S.roll) * Math.min(1, dt * 6);
  C.uniforms.uBrake.value = dn && S.v > 0 || hand ? 1 : 0; C.flames.forEach(f => { f.visible = nit; f.scale.set(1, .7 + Math.random() * .6, 1); });
  if (snd) { snd.g.gain.value = snd.mute ? 0 : .045 + up * .045; snd.o.forEach(([q, m]) => q.frequency.setTargetAtTime((46 + rpm * 165) * m, snd.a.currentTime, .03)); snd.f.frequency.value = 380 + rpm * 1500 + up * 500; snd.sg.gain.value = snd.mute ? 0 : Math.max(0, Math.abs(S.slip) - 3.5) * .012; }
}
function place(dt) {
  C.car.position.copy(S.pos); C.car.rotation.y = S.yaw; C.body.rotation.set(S.pitch, 0, S.roll); C.body.position.y = Math.sin(performance.now() * .05) * .0012 * Math.min(1, Math.abs(S.v) / 20);
  C.wheels.forEach(w => { w.spin.rotation.x += w.dir * S.v * dt / DIM.R_WHEEL; if (w.front) w.steer.rotation.y = S.steer * .42; });
  scene.environmentRotation.y = (S.pos.x + S.pos.z) * .02;
}
const look = new THREE.Vector3(), cp = new THREE.Vector3(); let orbit = 2.45, shake = 0;
function cam(dt, snap) {
  const fx = Math.sin(S.yaw), fz = Math.cos(S.yaw), sp = Math.min(1, Math.abs(S.v) / 85);
  if (!S.on) { orbit += dt * .28; const a = Q.has('aci') ? +Q.get('aci') : orbit, r = +(Q.get('uzak') || 5.4); camera.position.set(S.pos.x + Math.sin(S.yaw + a) * r, +(Q.get('yuk') || 1.25), S.pos.z + Math.cos(S.yaw + a) * r); camera.lookAt(S.pos.x, .58, S.pos.z); camera.fov = 42; camera.updateProjectionMatrix(); return; }
  S.hit = (S.hit || 0) * .9; const sh = (sp * .012 + (S.boost ? .025 : 0) + S.hit * .10);
  if (S.cam === 1) { cp.set(S.pos.x + fx * .35, 1.06, S.pos.z + fz * 1.0 + 0); cp.x = S.pos.x + fx * 1.0; look.set(S.pos.x + fx * 20, .9, S.pos.z + fz * 20); camera.position.copy(cp); }
  else { const d = S.cam === 2 ? 9.5 : 5.7 + sp * 1.3, h = S.cam === 2 ? 3.4 : 1.75, a = S.cam === 3 ? -2.2 : 0, sx = Math.sin(S.yaw + a), sz = Math.cos(S.yaw + a); cp.set(S.pos.x - sx * d - fz * S.slip * .10, h, S.pos.z - sz * d + fx * S.slip * .10); const k = snap ? 1 : 1 - Math.exp(-dt * (S.cam === 3 ? 30 : 11)); camera.position.lerp(cp, k); const dx = camera.position.x - S.pos.x, dz = camera.position.z - S.pos.z, l = Math.hypot(dx, dz); if (l > d + 2) { camera.position.x = S.pos.x + dx / l * (d + 2); camera.position.z = S.pos.z + dz / l * (d + 2); } look.set(S.pos.x + fx * (S.cam === 3 ? 0 : 3.2), .85, S.pos.z + fz * (S.cam === 3 ? 0 : 3.2)); }
  camera.position.x += (Math.random() - .5) * sh; camera.position.y += (Math.random() - .5) * sh; camera.lookAt(look); camera.fov += (54 + sp * 20 + (S.boost ? 9 : 0) - camera.fov) * Math.min(1, dt * 4); camera.updateProjectionMatrix();
}
// instruments
const hx = $('hiz').getContext('2d'); const fmt = t => t ? `${t / 60 | 0}:${(t % 60).toFixed(2).padStart(5, '0')}` : '-';
function hud() {
  const w = 420, c = w / 2; hx.clearRect(0, 0, w, w); hx.lineCap = 'butt'; const a0 = Math.PI * .75, a1 = Math.PI * 2.25;
  hx.beginPath(); hx.arc(c, c, 200, 0, 7); hx.fillStyle = 'rgba(4,8,18,.72)'; hx.fill();
  hx.lineWidth = 22; hx.strokeStyle = 'rgba(255,255,255,.12)'; hx.beginPath(); hx.arc(c, c, 170, a0, a1); hx.stroke(); const r = THREE.MathUtils.clamp(rpm, 0, 1); hx.strokeStyle = r > .86 ? '#ff2a3c' : '#19d3ff'; hx.beginPath(); hx.arc(c, c, 170, a0, a0 + (a1 - a0) * r); hx.stroke();
  hx.lineWidth = 9; hx.strokeStyle = 'rgba(255,255,255,.12)'; hx.beginPath(); hx.arc(c, c, 144, a0, a1); hx.stroke(); hx.strokeStyle = '#7dff5a'; hx.beginPath(); hx.arc(c, c, 144, a0, a0 + (a1 - a0) * S.nitro); hx.stroke();
  hx.fillStyle = '#fff'; hx.textAlign = 'center'; hx.font = 'italic 900 118px "Segoe UI",Arial'; hx.fillText(Math.round(Math.abs(S.v) * 3.6), c, 248); hx.font = '600 28px "Segoe UI",Arial'; hx.fillStyle = '#ffffffaa'; hx.fillText('km/sa', c, 288); hx.fillStyle = '#19d3ff'; hx.font = 'italic 900 60px "Segoe UI",Arial'; hx.fillText(S.v < -.5 ? 'G' : gear, c, 362);
  $('sol').innerHTML = `Tur ${S.lap + 1}<br>${fmt(S.t)}<br><span style="opacity:.75;font-size:.8em">En iyi ${fmt(S.best)}</span>`;
}
// picture: 8x multisampling, bloom, film tone
let ratio = Math.min(devicePixelRatio, 2);
const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: Math.min(8, renderer.capabilities.maxSamples) });
const comp = new EffectComposer(renderer, rt); comp.addPass(new RenderPass(scene, camera)); const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), .42, .55, .95); comp.addPass(bloom); comp.addPass(new OutputPass());
function size() { renderer.setPixelRatio(ratio); renderer.setSize(innerWidth, innerHeight, false); comp.setPixelRatio(ratio); comp.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); } addEventListener('resize', size); size();
let prev = performance.now(), slow = 0, seen = 0, acc = 0;
function frame(now) {
  const raw = Math.max(0, now - prev) / 1000; prev = now; const dt = Math.min(.05, raw);
  if (S.on) { acc += dt; while (acc > 1 / 120) { step(1 / 120); acc -= 1 / 120; } }
  place(dt); cam(dt); if (S.on) hud(); comp.render();
  // a weaker machine gets fewer pixels instead of a stutter
  if (raw < .2 && ++seen > 40) { slow += raw; if (seen === 100) { if (slow / 60 > 1 / 42 && ratio > .7) { ratio = Math.max(.7, ratio * .8); size(); } seen = 0; slow = 0; } }
}
if (Q.has('dene')) { S.on = true; ['bas'].forEach(i => $(i).style.opacity = 0); $('hiz').style.opacity = $('sol').style.opacity = 1; S.cam = +(Q.get('kam') || 0); const T = +Q.get('dene'); for (let t = 0; t < T; t += 1 / 60) { const la = pts[(S.idx + 14) % N], w = Math.atan2(la.x - S.pos.x, la.z - S.pos.z), d = Math.atan2(Math.sin(w - S.yaw), Math.cos(w - S.yaw)); key.KeyW = true; key.KeyA = d > .04; key.KeyD = d < -.04; key.ShiftLeft = Q.has('nitro'); step(1 / 60); } place(.016); cam(.016, true); window.__S = S; }
renderer.setAnimationLoop(frame);
let tri = 0; C.car.traverse(o => { if (o.geometry) tri += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; }); console.log('car triangles', Math.round(tri), 'samples', rt.samples, 'pixel ratio', ratio);
