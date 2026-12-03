// RN STRIKE — early access demo. Three.js + three-mesh-bvh + PeerJS (P2P online)
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshBVH, acceleratedRaycast} from 'three-mesh-bvh';
THREE.Mesh.prototype.raycast = acceleratedRaycast;
const V = THREE.Vector3, $ = id => document.getElementById(id), rnd = Math.random;

// ---------- tunables (tweak here) ----------
const MAP_SCALE = 0.0254, TARGET = 30, EYE = 1.62, SPEED = 6.2, WALK = 3, JUMP = 7.2, GRAV = 22;
const TEAMS = [{name: 'RN GROUP', col: 0x2f6bff, css: '#3d7bff'}, {name: 'STRIKE GROUP', col: 0xff5a1f, css: '#ff5a2a'}];
const SOLDIER_YAW_FIX = 0, VM_YAW_FIX = 0, VM_OFFSET = new V(0, 0, 0);

// ---------- renderer ----------
const renderer = new THREE.WebGLRenderer({antialias: true, powerPreference: 'high-performance'});
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75)); renderer.autoClear = false;
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color(0xa9c6e0); scene.fog = new THREE.Fog(0xc9d9e6, 70, 280);
scene.add(new THREE.HemisphereLight(0xffffff, 0x9a8a70, 1.7));
const sun = new THREE.DirectionalLight(0xfff0d0, 2.4); sun.position.set(60, 100, 40); scene.add(sun);
const cam = new THREE.PerspectiveCamera(78, 1, 0.05, 700); cam.rotation.order = 'YXZ';
const vmScene = new THREE.Scene(); vmScene.add(new THREE.HemisphereLight(0xffffff, 0x665544, 2.4));
const vl = new THREE.DirectionalLight(0xffffff, 2); vl.position.set(1, 2, 1); vmScene.add(vl);
const vmCam = new THREE.PerspectiveCamera(58, 1, 0.01, 10);
const resize = () => { renderer.setSize(innerWidth, innerHeight); cam.aspect = vmCam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); vmCam.updateProjectionMatrix(); };
addEventListener('resize', resize); resize();

// ---------- load assets ----------
const mgr = new THREE.LoadingManager(); mgr.onProgress = (u, i, t) => $('bar').style.width = (i / t * 100) + '%';
const loader = new GLTFLoader(mgr), load = u => new Promise((r, j) => loader.load(u, r, undefined, j));
let mapG, solG, g3G, m4G;
try { [mapG, solG, g3G, m4G] = await Promise.all(['map', 'soldier', 'g3', 'm4'].map(n => load(`assets/${n}.glb`))); }
catch (e) { $('off').textContent = 'LOAD ERROR (use a web server / GitHub Pages)'; throw e; }

async function fixSG(g) { const j = g.parser.json; for (let i = 0; i < (j.materials || []).length; i++) { const sg = j.materials[i].extensions?.KHR_materials_pbrSpecularGlossiness; if (!sg) continue;
  const m = await g.parser.getDependency('material', i); if (sg.diffuseTexture) { const t = await g.parser.getDependency('texture', sg.diffuseTexture.index); t.colorSpace = THREE.SRGBColorSpace; m.map = t; }
  if (sg.diffuseFactor) m.color.setRGB(sg.diffuseFactor[0], sg.diffuseFactor[1], sg.diffuseFactor[2]); if (m.metalness !== undefined) { m.metalness = 0; m.roughness = 1; } m.needsUpdate = true; } }
await Promise.all([mapG, solG, g3G, m4G].map(fixSG));
// ---------- map + collision ----------
const mapRoot = mapG.scene; mapRoot.scale.setScalar(MAP_SCALE); scene.add(mapRoot); mapRoot.updateMatrixWorld(true);
const mapMeshes = [], found = []; mapRoot.traverse(o => { if (o.isMesh) found.push(o); });
for (const o of found) { o.geometry = o.geometry.clone(); o.geometry.applyMatrix4(o.matrixWorld); o.removeFromParent(); o.position.set(0, 0, 0); o.rotation.set(0, 0, 0); o.scale.set(1, 1, 1); o.updateMatrix(); scene.add(o);
  o.geometry.boundsTree = new MeshBVH(o.geometry); mapMeshes.push(o);
  (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { m.side = THREE.DoubleSide; if (m.metalness !== undefined) { m.metalness = 0; m.roughness = 1; } }); }
const box = new THREE.Box3(); mapMeshes.forEach(m => { m.geometry.computeBoundingBox(); box.union(m.geometry.boundingBox); });
console.log('map meshes', mapMeshes.length, 'bbox', box.min.toArray(), box.max.toArray());
const rc = new THREE.Raycaster(); rc.firstHitOnly = true; const _o = new V(), _d = new V();
function ray(ox, oy, oz, dx, dy, dz, len) { _o.set(ox, oy, oz); _d.set(dx, dy, dz); rc.set(_o, _d); rc.near = 0; rc.far = len; const h = rc.intersectObjects(mapMeshes, false); return h.length ? h[0].distance : Infinity; }

// ---------- navigation grid (auto-generated from the map) ----------
const CS = 2, nx = Math.ceil((box.max.x - box.min.x) / CS), nz = Math.ceil((box.max.z - box.min.z) / CS), grid = new Array(nx * nz).fill(null);
for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
  const x = box.min.x + (i + .5) * CS, z = box.min.z + (j + .5) * CS, top = box.max.y + 5, d = ray(x, top, z, 0, -1, 0, top - box.min.y + 20);
  if (d === Infinity) continue; const y = top - d; if (ray(x, y + .1, z, 0, 1, 0, 2.2) < 2.2) continue;
  grid[j * nx + i] = {x, y, z, i, j, id: j * nx + i, n: []};
}
for (const n of grid) if (n) for (const [di, dj] of [[1, 0], [0, 1], [1, 1], [-1, 1]]) {
  const m = grid[(n.j + dj) * nx + n.i + di]; if (!m || n.i + di < 0 || n.i + di >= nx || Math.abs(m.y - n.y) > .7) continue;
  const dx = m.x - n.x, dz = m.z - n.z, L = Math.hypot(dx, dz), y = Math.max(n.y, m.y);
  if (ray(n.x, y + .6, n.z, dx / L, 0, dz / L, L) < L || ray(n.x, y + 1.3, n.z, dx / L, 0, dz / L, L) < L) continue;
  n.n.push(m); m.n.push(n);
}
let navNodes = [];
{ const seen = new Set(); for (const s of grid) { if (!s || seen.has(s)) continue; const comp = [s], q = [s]; seen.add(s);
  while (q.length) { const c = q.pop(); for (const m of c.n) if (!seen.has(m)) { seen.add(m); comp.push(m); q.push(m); } } if (comp.length > navNodes.length) navNodes = comp; } }
const navSet = new Set(navNodes), byZ = [...navNodes].sort((a, b) => a.z - b.z), cut = Math.max(4, navNodes.length * .07 | 0);
const spawns = [byZ.slice(0, cut), byZ.slice(-cut)];
console.log('nav nodes', navNodes.length);
if (navNodes.length < 20) $('status').textContent = 'MAP NAV ERROR: send console log to developer';
const spawnFor = t => { if (!spawns[t].length) return new V((box.min.x + box.max.x) / 2, box.max.y + 2, (box.min.z + box.max.z) / 2); const n = spawns[t][rnd() * spawns[t].length | 0]; return new V(n.x + (rnd() - .5), n.y + .05, n.z + (rnd() - .5)); };
function nearestNode(x, z) { const i = Math.floor((x - box.min.x) / CS), j = Math.floor((z - box.min.z) / CS);
  for (let r = 0; r < 6; r++) { let b = null, bd = 1e9; for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) { const n = grid[(j + dj) * nx + i + di]; if (n && navSet.has(n)) { const d = (n.x - x) ** 2 + (n.z - z) ** 2; if (d < bd) { bd = d; b = n; } } } if (b) return b; } return navNodes[0]; }
function bfs(a, b) { const prev = new Map([[a, null]]), q = [a]; let h = 0;
  while (h < q.length) { const c = q[h++]; if (c === b) break; for (const m of c.n) if (!prev.has(m)) { prev.set(m, c); q.push(m); } }
  if (!prev.has(b)) return []; const p = []; for (let c = b; c; c = prev.get(c)) p.push(c); return p.reverse(); }

// ---------- physics ----------
function physics(e, dt) {
  const p = e.pos, R = .38; e.vel.y -= GRAV * dt; p.x += e.vel.x * dt; p.z += e.vel.z * dt;
  for (const h of [.4, 1.2]) for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, dx = Math.cos(a), dz = Math.sin(a), d = ray(p.x, p.y + h, p.z, dx, 0, dz, R); if (d < R) { p.x -= dx * (R - d); p.z -= dz * (R - d); } }
  p.y += e.vel.y * dt; const g = ray(p.x, p.y + .7, p.z, 0, -1, 0, .7 + (e.grounded ? .6 : .05) + Math.max(0, -e.vel.y * dt));
  if (g < Infinity && e.vel.y <= 0) { p.y += .7 - g; e.vel.y = 0; e.grounded = true; } else e.grounded = false;
  if (e.vel.y > 0 && ray(p.x, p.y + 1.7, p.z, 0, 1, 0, .25) < .25) e.vel.y = 0;
  if (p.y < box.min.y - 30) { p.copy(spawnFor(e.team)); e.vel.set(0, 0, 0); }
}

// ---------- soldier prefab ----------
const soldier = (() => { const inner = solG.scene; inner.rotation.x = -Math.PI / 2; inner.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(inner), c = b.getCenter(new V()), sz = b.getSize(new V());
  const bags = inner.getObjectByName('Cube_Bags_0'); let yo = SOLDIER_YAW_FIX;
  if (bags) { const bc = new THREE.Box3().setFromObject(bags).getCenter(new V()), fx = -(bc.x - c.x), fz = -(bc.z - c.z); if (Math.hypot(fx, fz) > .01) yo += Math.atan2(fx, -fz); }
  const wrap = new THREE.Group(); inner.position.set(-c.x, -b.min.y, -c.z); wrap.add(inner); wrap.rotation.y = yo;
  const holder = new THREE.Group(); holder.add(wrap); holder.scale.setScalar(1.8 / sz.y); return holder; })();
function makeSoldier(team) { const m = soldier.clone(true);
  m.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); if (/green/i.test(o.name + o.material.name)) o.material.color.set(TEAMS[team].col); } });
  const g = new THREE.Group(); g.add(m); scene.add(g); return g; }

// ---------- viewmodel (M4 w/ animations, G3 fallback) ----------
let mixer = null, clips = {}, curAct = null, vmRoot = new THREE.Group(); vmScene.add(vmRoot);
{ const model = m4G.scene; model.updateMatrixWorld(true); model.traverse(o => { if (o.isMesh) o.frustumCulled = false; });
  const cj = model.getObjectByName('FPS_Camera_j_01')?.getWorldPosition(new V()) ?? new V(0, 154, 0), main = model.getObjectByName('Main_M4_D_0');
  const f = main ? new THREE.Box3().setFromObject(main).getCenter(new V()).sub(cj) : new V(0, 0, -1); f.y = 0; if (f.length() < 1) f.set(0, 0, -1);
  const w = new THREE.Group(); w.scale.setScalar(.01); w.rotation.y = Math.atan2(f.x, -f.z) + VM_YAW_FIX; model.position.copy(cj).negate(); w.add(model); w.position.copy(VM_OFFSET); vmRoot.add(w);
  mixer = new THREE.AnimationMixer(model); m4G.animations.forEach(a => clips[a.name] = a); }
function play(name, speed = 1) { const c = clips[name]; if (!c) return 0; const a = mixer.clipAction(c); a.reset(); a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; a.timeScale = speed;
  if (curAct && curAct !== a) a.crossFadeFrom(curAct, .06, false); a.play(); curAct = a; return c.duration / speed; }

// ---------- audio ----------
let AC; function snd(vol = .3, dur = .14, f = 1400) { if (!AC || vol < .01) return; const n = AC.sampleRate * dur | 0, b = AC.createBuffer(1, n, AC.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (rnd() * 2 - 1) * Math.pow(1 - i / n, 3); const s = AC.createBufferSource(); s.buffer = b; const g = AC.createGain(); g.gain.value = Math.min(vol, .6); const fl = AC.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = f; s.connect(fl); fl.connect(g); g.connect(AC.destination); s.start(); }
const shotVol = p => Math.min(.5, 9 / (p.distanceTo(P.pos) + 3) * .35);

// ---------- game state ----------
const P = {id: 'me', isMe: true, pos: new V(), vel: new V(), grounded: false, yaw: 0, pitch: 0, hp: 100, alive: true, team: 0, name: 'PLAYER', k: 0, d: 0, mag: 30, reserve: 90, reload: 0, cd: 0, rt: 0};
let actors = [], score = [0, 0], running = false, over = false, online = false, isHost = false, myId = 'me';
const keys = {}, tracers = []; let mouseDown = false, shake = 0, kick = 0;
const enemiesOf = t => [...actors, P].filter(a => a.team !== t && a.alive);
function feed(txt) { const d = document.createElement('div'); d.innerHTML = txt; $('feed').append(d); setTimeout(() => d.remove(), 5000); }
const tag = (n, t) => `<span style="color:${TEAMS[t].css}">${n}</span>`;
function tracer(o, e) { const g = new THREE.BufferGeometry().setFromPoints([o, e]), l = new THREE.Line(g, new THREE.LineBasicMaterial({color: 0xffd98a, transparent: true})); scene.add(l); tracers.push({l, t: .06}); }
function announceDead(v, killer) { const m = {t: 'dead', vn: v.name, vt: v.team, kn: killer.name, kt: killer.team, id: v.id}; net(m); onMsg(m); }

function addBot(team, name) { const a = {id: 'bot' + actors.length, bot: true, team, name, pos: spawnFor(team), vel: new V(), grounded: false, yaw: 0, hp: 100, alive: true, mesh: makeSoldier(team), k: 0, d: 0, think: rnd(), path: [], pi: 0, rt: 0, seen: 0, burst: 0, stuck: 0, lp: new V(), skill: .7 + rnd() * .5};
  a.mesh.position.copy(a.pos); actors.push(a); return a; }

// hitscan: returns {a,head,t} of nearest actor hit
function hitT(o, d, pos) { const dx = pos.x - o.x, dz = pos.z - o.z, a = d.x * d.x + d.z * d.z; if (a < 1e-6) return null; const t = (dx * d.x + dz * d.z) / a; if (t < 0) return null;
  const cx = o.x + d.x * t - pos.x, cz = o.z + d.z * t - pos.z; if (cx * cx + cz * cz > .2) return null; const y = o.y + d.y * t - pos.y; if (y < 0 || y > 1.85) return null; return {t, head: y > 1.45}; }
function hitscan(o, d, team, maxd = 500) { const wd = Math.min(maxd, ray(o.x, o.y, o.z, d.x, d.y, d.z, maxd)); let best = null;
  for (const a of enemiesOf(team)) { const h = hitT(o, d, a.pos); if (h && h.t < wd && (!best || h.t < best.t)) best = {a, ...h}; }
  return {best, end: o.clone().addScaledVector(d, best ? best.t : (wd === Infinity ? maxd : wd))}; }

function hurt(a, dmg, by) { if (!a.alive) return;
  if (a.isMe) { P.hp -= dmg; $('dmg').style.opacity = 1; setTimeout(() => $('dmg').style.opacity = 0, 120); shake = .3; if (P.hp <= 0) die(by); }
  else if (a.remote) net({t: 'hit', to: a.id, dmg, bn: by.name, bt: by.team});
  else { a.hp -= dmg; if (a.hp <= 0) { a.alive = false; a.mesh.visible = false; a.d++; a.rt = 4; by.k++; announceDead(a, by); } } }
function die(by) { P.alive = false; P.d++; P.rt = 4; if (by.k !== undefined) by.k++; announceDead(P, by); $('msg').textContent = 'ELIMINATED'; }
function respawn(a) { a.alive = true; a.hp = 100; a.pos.copy(spawnFor(a.team)); a.vel.set(0, 0, 0); a.path = []; if (a.mesh) a.mesh.visible = true; }

// ---------- online ----------
let peer, conns = [], hostConn; const remotes = new Map();
function net(m) { if (!online) return; if (isHost) conns.forEach(c => c.open && c.send(m)); else hostConn?.open && hostConn.send(m); }
function onMsg(m, from) { if (isHost && from) conns.forEach(c => c !== from && c.open && c.send(m));
  if (m.t === 's') { let r = remotes.get(m.id); if (!r) { r = {id: m.id, remote: true, team: m.tm, name: m.n, pos: new V(), tp: new V(), vel: new V(), yaw: 0, hp: 100, alive: true, mesh: makeSoldier(m.tm), k: 0, d: 0}; r.pos.fromArray(m.p); remotes.set(m.id, r); actors.push(r); }
    r.tp.fromArray(m.p); r.ty = m.y; r.hp = m.h; r.alive = !!m.a; r.mesh.visible = r.alive; r.ls = performance.now(); }
  else if (m.t === 'shot') { tracer(new V().fromArray(m.o), new V().fromArray(m.e)); snd(shotVol(new V().fromArray(m.o)), .15, 1200); }
  else if (m.t === 'hit' && m.to === myId) hurt(P, m.dmg, {name: m.bn, team: m.bt});
  else if (m.t === 'dead') { score[m.kt]++; $('s0').textContent = score[0]; $('s1').textContent = score[1]; feed(`${tag(m.kn, m.kt)} ✦ ${tag(m.vn, m.vt)}`); const r = remotes.get(m.id); if (r) { r.alive = false; r.mesh.visible = false; r.d++; }
    if (score[m.kt] >= TARGET && !over) { over = true; document.exitPointerLock?.(); $('msg').innerHTML = `<span style="color:${TEAMS[m.kt].css}">${TEAMS[m.kt].name}</span> WINS<br><small style="font-size:20px">reload the page to play again</small>`; } }
  else if (m.t === 'welcome') { P.team = m.team; myId = P.id = m.id; respawn(P); $('status').textContent = ''; startGame(); }
  else if (m.t === 'left') { const r = remotes.get(m.id); if (r) { scene.remove(r.mesh); actors = actors.filter(a => a !== r); remotes.delete(m.id); } } }
function hostRoom() { const code = Math.random().toString(36).slice(2, 6).toUpperCase(); online = isHost = true; peer = new Peer('rnstrike-' + code);
  peer.on('open', id => { myId = P.id = id; $('room').textContent = 'ROOM CODE: ' + code + ' — share it with friends'; startGame(); });
  peer.on('connection', c => { c.on('open', () => { conns.push(c); const cnt = [0, 0]; remotes.forEach(r => cnt[r.team]++); cnt[P.team]++; c.send({t: 'welcome', id: c.peer, team: cnt[0] <= cnt[1] ? 0 : 1}); });
    c.on('data', m => onMsg(m, c)); c.on('close', () => { conns = conns.filter(x => x !== c); onMsg({t: 'left', id: c.peer}, c); }); });
  peer.on('error', e => $('status').textContent = 'NET ERROR: ' + e.type); }
function joinRoom(code) { online = true; $('status').textContent = 'CONNECTING...'; peer = new Peer();
  peer.on('open', () => { hostConn = peer.connect('rnstrike-' + code.toUpperCase(), {reliable: false}); hostConn.on('data', m => onMsg(m)); hostConn.on('close', () => $('msg').textContent = 'HOST LEFT'); $('room').textContent = 'ROOM: ' + code.toUpperCase(); });
  peer.on('error', e => $('status').textContent = 'NET ERROR: ' + e.type + ' (check code)'); }

// ---------- bots ----------
const angDiff = (a, b) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
function botThink(b, dt) {
  if (!b.alive) { b.rt -= dt; if (b.rt <= 0) respawn(b); return; }
  b.think -= dt; const eye = new V(b.pos.x, b.pos.y + 1.55, b.pos.z);
  if (b.think <= 0) { b.think = .2 + rnd() * .15; b.tgt = null; let bd = 70;
    for (const e of enemiesOf(b.team)) { const d = e.pos.distanceTo(b.pos); if (d < bd) { const c = new V(e.pos.x, e.pos.y + 1.2, e.pos.z), dir = c.clone().sub(eye).normalize(); if (ray(eye.x, eye.y, eye.z, dir.x, dir.y, dir.z, d) >= d - .5) { bd = d; b.tgt = e; } } }
    if (!b.tgt) b.seen = 0;
    if (!b.path.length || b.pi >= b.path.length) { const en = enemiesOf(b.team), goal = (en.length && rnd() < .6) ? (q => nearestNode(q.x, q.z))(en[rnd() * en.length | 0].pos) : navNodes[rnd() * navNodes.length | 0];
      b.path = bfs(nearestNode(b.pos.x, b.pos.z), goal); b.pi = 0; } }
  let want = new V(), speed = SPEED * .85, faceYaw = b.yaw;
  if (b.tgt) { b.seen += dt; const t = b.tgt, dx = t.pos.x - b.pos.x, dz = t.pos.z - b.pos.z, dist = Math.hypot(dx, dz); faceYaw = Math.atan2(-dx, -dz);
    const sd = Math.sin(performance.now() / 700 + b.pos.x) > 0 ? 1 : -1; want.set(Math.cos(faceYaw) * sd, 0, -Math.sin(faceYaw) * sd).multiplyScalar(.6); if (dist > 25) want.add(new V(dx, 0, dz).normalize()); speed *= .6;
    b.cd = (b.cd ?? 0) - dt; b.burst -= dt;
    if (b.seen > .45 / b.skill && Math.abs(angDiff(b.yaw, faceYaw)) < .2 && b.cd <= 0) { if (b.burst < -.5) b.burst = .5 + rnd() * .5; if (b.burst > 0) { b.cd = .11;
      const o = eye, tp = new V(t.pos.x, t.pos.y + 1.25, t.pos.z), end = tp.clone(); const p = Math.max(.1, Math.min(.55, (.6 - dist * .01) * b.skill)); let hit = rnd() < p; if (!hit) end.add(new V(rnd() - .5, rnd() - .5, rnd() - .5).multiplyScalar(2));
      tracer(o.clone().add(new V(0, -.1, 0)), end); snd(shotVol(o), .15, 1200); if (online) net({t: 'shot', o: o.toArray(), e: end.toArray()}); if (hit) hurt(t, 10 + (rnd() < .1 ? 20 : 0), b); } } }
  else { const n = b.path[b.pi]; if (n) { const dx = n.x - b.pos.x, dz = n.z - b.pos.z; if (Math.hypot(dx, dz) < 1.1) b.pi++; else { want.set(dx, 0, dz).normalize(); faceYaw = Math.atan2(-dx, -dz); } } }
  b.yaw += angDiff(b.yaw, faceYaw) * Math.min(1, dt * 9);
  b.vel.x += (want.x * speed - b.vel.x) * Math.min(1, dt * 10); b.vel.z += (want.z * speed - b.vel.z) * Math.min(1, dt * 10);
  b.stuck += dt; if (b.stuck > 1) { if (b.pos.distanceTo(b.lp) < .5 && want.lengthSq() > 0) { if (b.grounded) b.vel.y = JUMP; if (rnd() < .5) b.path = []; } b.lp.copy(b.pos); b.stuck = 0; }
  physics(b, dt); }

// ---------- player ----------
function shoot() { if (!P.alive || P.reload > 0 || P.cd > 0 || over) return; if (P.mag <= 0) { reload(); return; }
  P.mag--; P.cd = .09; play('Fire', 1.4); kick += .5; shake = Math.max(shake, .05); P.pitch += .006; P.yaw += (rnd() - .5) * .003;
  $('flash').style.opacity = 1; setTimeout(() => $('flash').style.opacity = 0, 45);
  const o = cam.position.clone(), d = new V(0, 0, -1).applyQuaternion(cam.quaternion), sp = (P.vel.length() > 2 ? .02 : .006) + (P.grounded ? 0 : .05);
  d.add(new V(rnd() - .5, rnd() - .5, rnd() - .5).multiplyScalar(sp)).normalize();
  const r = hitscan(o, d, P.team); tracer(o.clone().addScaledVector(d, 1).add(new V(0, -.12, 0)), r.end); snd(.35, .16, 1500); net({t: 'shot', o: o.toArray(), e: r.end.toArray()});
  if (r.best) { hurt(r.best.a, r.best.head ? 90 : 24, P); $('hit').style.opacity = 1; setTimeout(() => $('hit').style.opacity = 0, 90); }
  hud(); if (P.mag <= 0) reload(); }
function reload() { if (P.reload > 0 || P.mag === 30 || P.reserve <= 0 || !P.alive) return; P.reload = play(P.mag === 0 ? 'Reload_Empty' : 'Reload') || 2; snd(.08, .08, 600); }
function hud() { $('hp').textContent = Math.max(0, P.hp | 0); $('ammo').innerHTML = `${P.mag}<small> / ${P.reserve}</small>`; }
function updatePlayer(dt) {
  if (!P.alive) { P.rt -= dt; $('msg').textContent = over ? $('msg').textContent : `RESPAWN IN ${Math.ceil(Math.max(0, P.rt))}`; if (P.rt <= 0 && !over) { respawn(P); P.mag = 30; P.reserve = 90; $('msg').textContent = ''; play('Draw'); hud(); } return; }
  P.cd -= dt; if (P.reload > 0) { P.reload -= dt; if (P.reload <= 0) { const n = Math.min(30 - P.mag, P.reserve); P.mag += n; P.reserve -= n; hud(); } }
  if (mouseDown && document.pointerLockElement) shoot();
  const f = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0), s = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0), sp = keys.ShiftLeft ? WALK : SPEED, sy = Math.sin(P.yaw), cy = Math.cos(P.yaw);
  let wx = -sy * f + cy * s, wz = -cy * f - sy * s; const L = Math.hypot(wx, wz) || 1, k = Math.min(1, dt * (P.grounded ? 14 : 2.5));
  P.vel.x += (wx / L * sp * (f || s ? 1 : 0) - P.vel.x) * k; P.vel.z += (wz / L * sp * (f || s ? 1 : 0) - P.vel.z) * k;
  if (keys.Space && P.grounded) { P.vel.y = JUMP; P.grounded = false; }
  physics(P, dt); }

// ---------- input ----------
addEventListener('keydown', e => { keys[e.code] = true; if (e.code === 'KeyR') reload(); if (e.code === 'Tab') { e.preventDefault(); $('sb').style.display = 'block'; updSB(); } });
addEventListener('keyup', e => { keys[e.code] = false; if (e.code === 'Tab') $('sb').style.display = 'none'; });
addEventListener('mousedown', e => { if (e.button === 0) { mouseDown = true; if (running && !document.pointerLockElement && !over) renderer.domElement.requestPointerLock(); } });
addEventListener('mouseup', () => mouseDown = false);
addEventListener('mousemove', e => { if (document.pointerLockElement) { P.yaw -= e.movementX * .0022; P.pitch = Math.max(-1.5, Math.min(1.5, P.pitch - e.movementY * .0022)); } });
document.addEventListener('pointerlockchange', () => $('pause').style.display = (running && !over && !document.pointerLockElement) ? 'flex' : 'none');
$('pause').onclick = () => renderer.domElement.requestPointerLock();
function updSB() { const all = [P, ...actors].sort((a, b) => b.k - a.k); $('sb').innerHTML = '<table><tr><th>PLAYER</th><th>TEAM</th><th>K</th><th>D</th></tr>' + all.map(a => `<tr><td>${a.name}${a.isMe ? ' (you)' : ''}</td><td>${tag(TEAMS[a.team].name, a.team)}</td><td>${a.k}</td><td>${a.d}</td></tr>`).join('') + '</table>'; }

// ---------- menu / start ----------
let chosen = 0; $('t0').onclick = () => { chosen = 0; $('t0').classList.add('sel'); $('t1').classList.remove('sel'); }; $('t1').onclick = () => { chosen = 1; $('t1').classList.add('sel'); $('t0').classList.remove('sel'); };
const prep = () => { AC = new (window.AudioContext || window.webkitAudioContext)(); P.name = ($('name').value.trim() || 'PLAYER').toUpperCase(); P.team = chosen; };
['off', 'host', 'join'].forEach(id => $(id).disabled = false); $('off').textContent = 'PLAY OFFLINE · VS BOTS'; $('bar').style.opacity = 0;
$('off').onclick = () => { prep(); for (let i = 0; i < 4; i++) addBot(P.team, 'BOT-' + ['ALPHA', 'BRAVO', 'CHARLIE', 'DELTA'][i]); for (let i = 0; i < 5; i++) addBot(1 - P.team, 'BOT-' + ['VIPER', 'GHOST', 'RAVEN', 'COBRA', 'WOLF'][i]); respawn(P); startGame(); };
$('host').onclick = () => { prep(); respawn(P); hostRoom(); };
$('join').onclick = () => { const c = $('code').value.trim(); if (!c) return $('status').textContent = 'ENTER ROOM CODE'; prep(); joinRoom(c); };
function startGame() { $('menu').style.display = 'none'; $('hud').style.display = 'block'; running = true; play('Draw'); hud(); renderer.domElement.requestPointerLock(); }

// ---------- main loop ----------
const clock = new THREE.Clock(); let netT = 0;
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), .05), now = performance.now();
  mixer.update(dt);
  if (running) { updatePlayer(dt); for (const a of actors) { if (a.bot) botThink(a, dt); else if (a.remote) { a.pos.lerp(a.tp, Math.min(1, dt * 12)); a.yaw += angDiff(a.yaw, a.ty ?? 0) * Math.min(1, dt * 12); if (now - a.ls > 6000) onMsg({t: 'left', id: a.id}); }
      if (a.mesh) { a.mesh.position.copy(a.pos); a.mesh.rotation.y = a.yaw; } }
    if (online && (netT -= dt) <= 0) { netT = 1 / 15; net({t: 's', id: myId, n: P.name, tm: P.team, p: P.pos.toArray(), y: P.yaw, h: P.hp, a: P.alive ? 1 : 0}); } }
  for (let i = tracers.length - 1; i >= 0; i--) { const t = tracers[i]; t.t -= dt; t.l.material.opacity = Math.max(0, t.t / .06); if (t.t <= 0) { scene.remove(t.l); tracers.splice(i, 1); } }
  shake = Math.max(0, shake - dt * 1.5); kick = Math.max(0, kick - dt * 6);
  cam.position.set(P.pos.x, P.pos.y + EYE, P.pos.z); cam.rotation.set(P.pitch + (rnd() - .5) * shake * .03, P.yaw + (rnd() - .5) * shake * .03, 0);
  const sway = Math.hypot(P.vel.x, P.vel.z) * .0016 * (P.grounded ? 1 : 0); vmRoot.position.set(Math.sin(now / 220) * sway, -Math.abs(Math.cos(now / 220)) * sway + (P.alive ? 0 : -1), kick * .015); vmRoot.visible = P.alive;
  renderer.clear(); renderer.render(scene, cam); renderer.clearDepth(); renderer.render(vmScene, vmCam);
});
