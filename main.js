import * as THREE from 'three';

// ============================================================
// مطعم ماهر — Phase 2 core: serve loop
// customers enter, sit, order, wait; waiter serves; money counted
// ============================================================

const params = new URLSearchParams(location.search);
const DEMO = params.has('demo'); // scripted autoplay for headless testing

// ---------- renderer / scene / camera ----------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x2b1d13);

const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 100);
function frameCamera() {
  const portrait = window.innerHeight > window.innerWidth;
  if (portrait) camera.position.set(0, 19, 15.5);
  else camera.position.set(0, 14, 12);
  camera.lookAt(0, 0, -0.5);
}
frameCamera();
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  frameCamera();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ---------- lights ----------
scene.add(new THREE.HemisphereLight(0xfff3e0, 0x44331f, 0.9));
const sun = new THREE.DirectionalLight(0xffe6c0, 1.2);
sun.position.set(6, 12, 4);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -12; sun.shadow.camera.right = 12;
sun.shadow.camera.top = 12; sun.shadow.camera.bottom = -12;
scene.add(sun);

// ---------- materials ----------
const M = {
  floorA: new THREE.MeshStandardMaterial({ color: 0xc9a06a }),
  floorB: new THREE.MeshStandardMaterial({ color: 0xbb9058 }),
  wall: new THREE.MeshStandardMaterial({ color: 0x8a5a33 }),
  wood: new THREE.MeshStandardMaterial({ color: 0x7a4a21 }),
  cloth: new THREE.MeshStandardMaterial({ color: 0xd84b3a }),
  metal: new THREE.MeshStandardMaterial({ color: 0x9aa3ad }),
  skin: new THREE.MeshStandardMaterial({ color: 0xe8b88a }),
  shirt: new THREE.MeshStandardMaterial({ color: 0xf5f0e6 }),
  pants: new THREE.MeshStandardMaterial({ color: 0x33404d }),
  green: new THREE.MeshStandardMaterial({ color: 0x4e8a4a }),
  dish: new THREE.MeshStandardMaterial({ color: 0xfff8ec }),
};
const CUSTOMER_COLORS = [0x5b8dd9, 0x9b59b6, 0x2ecc71, 0xe67e22, 0x16a085, 0xc0392b, 0x7f8c8d, 0xf1c40f];

// ---------- floor ----------
const ROOM = { w: 16, d: 11 };
const tileGeo = new THREE.BoxGeometry(0.98, 0.1, 0.98);
for (let x = 0; x < ROOM.w; x++)
  for (let z = 0; z < ROOM.d; z++) {
    const t = new THREE.Mesh(tileGeo, (x + z) % 2 ? M.floorA : M.floorB);
    t.position.set(x - ROOM.w / 2 + 0.5, -0.05, z - ROOM.d / 2 + 0.5);
    t.receiveShadow = true;
    scene.add(t);
  }

// ---------- walls ----------
function wall(w, h, d, x, y, z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), M.wall);
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; scene.add(m);
}
wall(ROOM.w + 0.6, 2.4, 0.4, 0, 1.2, -ROOM.d / 2 - 0.2);
wall(0.4, 2.4, ROOM.d + 0.6, -ROOM.w / 2 - 0.2, 1.2, 0);
wall(0.4, 2.4, ROOM.d + 0.6, ROOM.w / 2 + 0.2, 1.2, 0);
wall(6, 1.0, 0.4, -5.2, 0.5, ROOM.d / 2 + 0.2);
wall(6, 1.0, 0.4, 5.2, 0.5, ROOM.d / 2 + 0.2);
const DOOR = new THREE.Vector3(0, 0, ROOM.d / 2 + 0.2);

// ---------- collision obstacles ----------
const obstacles = [];
function addObstacle(x, z, r) { obstacles.push({ x, z, r }); }
function resolveCollision(p, r) {
  for (const o of obstacles) {
    const dx = p.x - o.x, dz = p.z - o.z;
    const dist = Math.hypot(dx, dz), min = o.r + r;
    if (dist < min && dist > 1e-4) {
      const push = (min - dist) / dist;
      p.x += dx * push; p.z += dz * push;
    }
  }
  p.x = THREE.MathUtils.clamp(p.x, -ROOM.w / 2 + 0.35, ROOM.w / 2 - 0.35);
  p.z = THREE.MathUtils.clamp(p.z, -ROOM.d / 2 + 0.35, ROOM.d / 2 - 0.35);
}

// ---------- tables ----------
const tables = []; // {pos, customer|null, dirty}
function makeTable(x, z) {
  const g = new THREE.Group();
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 0.08, 20), M.cloth);
  top.position.y = 0.78; top.castShadow = true; g.add(top);
  const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 0.78, 10), M.wood);
  leg.position.y = 0.39; g.add(leg);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.45, 0.06, 14), M.wood);
  base.position.y = 0.03; g.add(base);
  for (const [cx, cz] of [[1.15, 0], [-1.15, 0], [0, 1.15], [0, -1.15]]) {
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.1, 0.42), M.wood);
    seat.position.set(cx, 0.45, cz); seat.castShadow = true; g.add(seat);
    const sleg = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.42, 0.36), M.wood);
    sleg.position.set(cx, 0.21, cz); g.add(sleg);
  }
  g.position.set(x, 0, z);
  scene.add(g);
  addObstacle(x, z, 1.0);
  tables.push({ pos: new THREE.Vector3(x, 0, z), customer: null, dirty: false });
}
makeTable(-4.5, -2.2); makeTable(0, -2.2); makeTable(4.5, -2.2);
makeTable(-4.5, 1.6); makeTable(0, 1.6); makeTable(4.5, 1.6);

// ---------- counter ----------
const COUNTER_POS = new THREE.Vector3(0, 0, -4.4);
const counter = new THREE.Mesh(new THREE.BoxGeometry(6.5, 1.0, 0.9), M.wood);
counter.position.set(0, 0.5, -4.4); counter.castShadow = true; scene.add(counter);
addObstacle(0, -4.4, 2.6);
const counterTop = new THREE.Mesh(new THREE.BoxGeometry(6.7, 0.08, 1.0), M.metal);
counterTop.position.set(0, 1.04, -4.4); scene.add(counterTop);
for (const px of [-7, 7]) {
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.24, 0.4, 10), M.cloth);
  pot.position.set(px, 0.2, -4.6); scene.add(pot);
  const bush = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), M.green);
  bush.position.set(px, 0.75, -4.6); bush.castShadow = true; scene.add(bush);
  addObstacle(px, -4.6, 0.45);
}

// ---------- people ----------
function makePerson(shirtColor, withTray) {
  const g = new THREE.Group();
  const shirt = new THREE.MeshStandardMaterial({ color: shirtColor });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.32, 0.72, 12), shirt);
  body.position.y = 0.86; body.castShadow = true; g.add(body);
  const legs = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 0.5, 12), M.pants);
  legs.position.y = 0.25; g.add(legs);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 12), M.skin);
  head.position.y = 1.42; head.castShadow = true; g.add(head);
  if (withTray) {
    const tray = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.04, 14), M.metal);
    tray.position.set(0.42, 1.06, 0); g.add(tray); g.userData.tray = tray;
  }
  g.userData.body = body;
  return g;
}
function walkTo(ent, dt, speed) {
  const dir = new THREE.Vector3().subVectors(ent.target, ent.group.position); dir.y = 0;
  const dist = dir.length();
  if (dist < 0.12) return true;
  dir.normalize();
  // steer around obstacles (tables) instead of getting stuck head-on
  const p = ent.group.position;
  for (const o of obstacles) {
    const ox = o.x - p.x, oz = o.z - p.z, od = Math.hypot(ox, oz);
    if (od > dist + o.r) continue;            // target is closer than the obstacle
    if (Math.hypot(ent.target.x - o.x, ent.target.z - o.z) < o.r + 0.5) continue; // target is the obstacle itself (tap on a table): walk up to it
    const ahead = ox * dir.x + oz * dir.z;
    if (ahead <= 0 || od > o.r + 1.6) continue;
    const side = dir.x * oz - dir.z * ox;     // >0: obstacle on the left
    if (Math.abs(side) < o.r + 0.5) {
      const ang = (side >= 0 ? -1 : 1) * Math.min(1.2, (o.r + 0.5 - Math.abs(side)) * 1.4 + 0.4) * (od < o.r + 0.9 ? 1.5 : 1);
      const cs = Math.cos(ang), sn = Math.sin(ang);
      const nx = dir.x * cs - dir.z * sn, nz = dir.x * sn + dir.z * cs;
      dir.x = nx; dir.z = nz; dir.normalize();
      break;
    }
  }
  ent.group.position.addScaledVector(dir, Math.min(speed * dt, dist));
  ent.group.rotation.y = Math.atan2(dir.x, dir.z);
  resolveCollision(ent.group.position, 0.35);
  return false;
}
function bob(ent) {
  ent.group.userData.body.position.y = 0.86 + Math.sin(performance.now() * 0.004 + ent.phase) * 0.015;
}

// ---------- waiter ----------
const waiter = {
  group: makePerson(0xf5f0e6, true),
  target: new THREE.Vector3(0, 0, 3.5),
  moving: false, carrying: false, carried: [], phase: 0,
};
waiter.group.position.set(0, 0, 3.5);
scene.add(waiter.group);
const carriedDish = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.06, 12), M.dish);
carriedDish.visible = false;
carriedDish.position.set(0.42, 1.12, 0);
waiter.group.add(carriedDish);
const trayDishes = [carriedDish];
for (let k = 1; k < 3; k++) { const m = carriedDish.clone(); m.position.y = 1.12 + k * 0.09; m.visible = false; waiter.group.add(m); trayDishes.push(m); }
const TRAY_MAX = 3;
function syncTray() { waiter.carrying = waiter.carried.length > 0; trayDishes.forEach((m, i) => { m.visible = i < waiter.carried.length; }); }
function dropCarried(c) { const i = waiter.carried.indexOf(c); if (i >= 0) waiter.carried.splice(i, 1); syncTray(); }

// plate on the table: full while eating, empty (dirty) until the waiter cleans
function setTablePlate(t, mode) { // mode: 'full' | 'empty' | null
  if (!t.plate) {
    const g = new THREE.Group();
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.05, 16), M.dish);
    const food = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), M.green); food.position.y = 0.18;
    g.add(plate); g.add(food); g.userData.food = food;
    g.position.set(t.pos.x, 0.84, t.pos.z + 0.35); scene.add(g); t.plate = g;
  }
  t.plate.visible = !!mode;
  t.plate.userData.food.visible = mode === 'full';
}
// dishes cooked on the counter (one per taken order) + tutorial arrow
const dishes = []; // {mesh, customer, ready, cook}
function addDish(cust) {
  const mesh = new THREE.Group();
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.05, 14), M.dish);
  const food = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), M.green);
  food.position.y = 0.14; mesh.add(plate); mesh.add(food);
  const slot = tables.indexOf(cust.table);
  mesh.position.set(-2.5 + slot * 1.0, 1.1, -4.4);
  mesh.visible = false; scene.add(mesh);
  dishes.push({ mesh, customer: cust, ready: false, cook: 1.5 });
}
function removeDishOf(cust) {
  const i = dishes.findIndex(d => d.customer === cust);
  if (i >= 0) { scene.remove(dishes[i].mesh); dishes.splice(i, 1); }
}
const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.6, 14), new THREE.MeshBasicMaterial({ color: 0xffd23f, depthTest: false }));
arrow.rotation.x = Math.PI; arrow.renderOrder = 10; arrow.visible = false; scene.add(arrow);
let tutorialDone = false;
function tutorialTarget() { // returns {pos, text} or null
  if (waiter.carried.length && waiter.carried[0].table) return { pos: waiter.carried[0].table.pos, y: 2.6, text: '٤/٤ روّح للزبون وقدّم له الطبق', n: 4 };
  const rd = dishes.find(d => d.ready);
  if (rd) return { pos: rd.mesh.position, y: 1.9, text: '٣/٤ خد الطبق من الكاونتر (قرّب منه)', n: 3 };
  const w = customers.find(c => c.state === 'waitOrder');
  if (w) return { pos: w.group.position, y: 2.9, text: '١/٤ روّح للزبون واضغط جنبه (٢/٤ هياخد الأوردر لوحده)', n: 1 };
  if (dishes.length) return { pos: COUNTER_POS, y: 2.0, text: '٢/٤ الأكل بيتحضّر... ثواني', n: 2 };
  return null;
}

// patience bar sprites (canvas textures)
function makeBar() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 8;
  const tex = new THREE.CanvasTexture(c);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false }));
  sp.scale.set(0.9, 0.11, 1); sp.center.set(0.5, 0);
  return { canvas: c, tex, sp };
}
function drawBar(bar, frac) {
  const ctx = bar.canvas.getContext('2d');
  ctx.clearRect(0, 0, 64, 8);
  ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(0, 0, 64, 8);
  ctx.fillStyle = frac > 0.5 ? '#4caf50' : frac > 0.25 ? '#ffb300' : '#e53935';
  ctx.fillRect(1, 1, 62 * Math.max(frac, 0), 6);
  bar.tex.needsUpdate = true;
}
// order bubble sprite
function makeBubble() {
  const c = document.createElement('canvas'); c.width = 48; c.height = 48;
  const tex = new THREE.CanvasTexture(c);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false }));
  sp.scale.set(0.55, 0.55, 1);
  return { canvas: c, tex, sp };
}
function drawBubble(b, state) {
  const ctx = b.canvas.getContext('2d');
  ctx.clearRect(0, 0, 48, 48);
  if (!state) { b.tex.needsUpdate = true; return; }
  ctx.beginPath(); ctx.arc(24, 24, 21, 0, Math.PI * 2);
  ctx.fillStyle = '#fffdf5'; ctx.fill();
  ctx.lineWidth = 3; ctx.strokeStyle = '#7a4a21'; ctx.stroke();
  ctx.font = '24px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(state === 'order' ? '📝' : state === 'food' ? '🍽' : '💰', 24, 26);
  b.tex.needsUpdate = true;
}

// ---------- customers ----------
// states: enter -> toTable -> waitOrder -> waitFood -> eating -> leaving ; angry leave any time
const customers = [];
let money = 0, served = 0, lost = 0;
const moneyEl = document.getElementById('money');
function updateMoney() { moneyEl.textContent = `${money} ج`; }

const PATIENCE = 28; // seconds
let spawnedCount = 0;
function spawnCustomer() {
  const free = tables.filter(t => !t.customer && !t.dirty);
  if (!free.length) return false;
  const table = free[Math.floor(Math.random() * free.length)];
  const color = CUSTOMER_COLORS[Math.floor(Math.random() * CUSTOMER_COLORS.length)];
  const c = {
    group: makePerson(color, false),
    target: DOOR.clone(),
    state: 'enter',
    table,
    patience: spawnedCount < 2 ? PATIENCE * 2 : PATIENCE, // first two customers: extra time to learn
    eatTimer: 0,
    phase: Math.random() * 10,
    bar: makeBar(),
    bubble: makeBubble(),
  };
  c.group.position.copy(DOOR);
  c.bar.sp.position.y = 1.75; c.group.add(c.bar.sp); c.bar.sp.visible = false;
  c.bubble.sp.position.y = 2.05; c.group.add(c.bubble.sp);
  drawBubble(c.bubble, null);
  table.customer = c;
  scene.add(c.group);
  customers.push(c); spawnedCount++;
  return true;
}
function removeCustomer(c) {
  scene.remove(c.group);
  const i = customers.indexOf(c);
  if (i >= 0) customers.splice(i, 1);
}

function updateCustomer(c, dt) {
  switch (c.state) {
    case 'enter': {
      const seatPos = c.table.pos.clone(); seatPos.z += 1.6;
      c.target.copy(seatPos);
      if (walkTo(c, dt, 2.2)) { c.state = 'waitOrder'; c.bar.sp.visible = true; drawBubble(c.bubble, 'order'); }
      break;
    }
    case 'waitOrder':
    case 'waitFood': {
      c.patience -= dt;
      drawBar(c.bar, Math.min(1, c.patience / PATIENCE));
      if (c.patience <= 0) {
        c.state = 'leaving'; lost++; removeDishOf(c);
        dropCarried(c);
        c.bar.sp.visible = false; drawBubble(c.bubble, null);
        c.table.customer = null; c.target.copy(DOOR);
      }
      break;
    }
    case 'eating': {
      c.eatTimer -= dt;
      drawBubble(c.bubble, 'money');
      if (c.eatTimer <= 0) {
        money += 25; served++; updateMoney();
        drawBubble(c.bubble, null);
        c.state = 'leaving'; c.table.customer = null; c.table.dirty = true; setTablePlate(c.table, 'empty');
        c.target.copy(DOOR);
      }
      break;
    }
    case 'leaving': {
      if (walkTo(c, dt, 2.6)) removeCustomer(c);
      break;
    }
  }
  bob(c);
}

// ---------- interaction ----------
const hintEl = document.getElementById('hint');
function nearestTable(pos, maxD) {
  let best = null, bd = maxD;
  for (const t of tables) {
    const d = Math.hypot(pos.x - t.pos.x, pos.z - t.pos.z);
    if (d < bd) { bd = d; best = t; }
  }
  return best;
}
function tryInteract() {
  // near a dirty table -> clean it
  const t = nearestTable(waiter.group.position, 1.9);
  if (t && t.dirty && !t.customer) { t.dirty = false; setTablePlate(t, null); return 'نضّفت الطاولة'; }
  // near customer waiting to order -> take order
  if (t && t.customer && t.customer.state === 'waitOrder') {
    t.customer.state = 'waitFood'; drawBubble(t.customer.bubble, 'food'); addDish(t.customer);
    return 'خدت الأوردر، الأكل بيتحضّر عالكاونتر';
  }
  // carrying food -> deliver to waiting customer
  if (t && t.customer && t.customer.state === 'waitFood' && waiter.carried.includes(t.customer)) {
    dropCarried(t.customer); removeDishOf(t.customer); setTablePlate(t, 'full');
    t.customer.state = 'eating'; t.customer.eatTimer = 4;
    drawBar(t.customer.bar, 1); t.customer.bar.sp.visible = false;
    return 'قدّمت الأكل';
  }
  // near counter -> pick up food
  const dc = Math.hypot(waiter.group.position.x - COUNTER_POS.x, waiter.group.position.z - (COUNTER_POS.z + 1.2));
  const rd = dishes.find(d => d.ready);
  if (dc < 2.3 && waiter.carried.length < TRAY_MAX && rd) {
    let n = 0;
    for (const d of dishes) if (d.ready && waiter.carried.length < TRAY_MAX) { waiter.carried.push(d.customer); d.mesh.visible = false; d.ready = false; d.taken = true; n++; }
    syncTray();
    return n > 1 ? 'خدت ' + n + ' أطباق، وزّعهم على الطاولات' : 'خدت الطبق، وديه للزبون';
  }
  return null;
}
function tutorialActive() { return served + lost < 2; }
function updateHint() {
  if (tutorialActive()) { const tt = tutorialTarget(); if (tt) { hintEl.textContent = tt.text; return; } }
  if (waiter.carrying) hintEl.textContent = 'روّح على الطاولة اللي مستنية الأكل (معاك ' + waiter.carried.length + ')';
  else {
    const waiting = customers.some(c => c.state === 'waitOrder');
    const hungry = customers.some(c => c.state === 'waitFood');
    const dirty = tables.some(t => t.dirty);
    if (waiting) hintEl.textContent = 'في زبون مستني تاخد الأوردر';
    else if (hungry) hintEl.textContent = 'خد الطبق من الكاونتر';
    else if (dirty) hintEl.textContent = 'نضّف الطاولة الفاضية';
    else hintEl.textContent = 'استنى الزباين...';
  }
}

// tap: walk, or interact when tapping near something actionable
const raycaster = new THREE.Raycaster();
const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
function onTap(cx, cy) {
  const ndc = new THREE.Vector2((cx / window.innerWidth) * 2 - 1, -(cy / window.innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const hit = new THREE.Vector3();
  if (raycaster.ray.intersectPlane(floorPlane, hit)) {
    hit.x = THREE.MathUtils.clamp(hit.x, -ROOM.w / 2 + 0.4, ROOM.w / 2 - 0.4);
    hit.z = THREE.MathUtils.clamp(hit.z, -ROOM.d / 2 + 0.4, ROOM.d / 2 - 0.4);
    waiter.target.copy(hit); waiter.target.y = 0; waiter.moving = true;
  }
}
renderer.domElement.addEventListener('pointerdown', e => onTap(e.clientX, e.clientY));


// ---------- demo autoplay (headless verification, frame-driven) ----------
let demoFrame = 0;
function demoTick() {
  demoFrame++;
  if (demoFrame === 30) spawnCustomer();
  if (demoFrame === 200) { // seated by now: take order
    const c = customers[0];
    if (c && c.state === 'waitOrder') { waiter.target.set(c.table.pos.x, 0, c.table.pos.z); waiter.moving = true; } // walk like a tap on the table
  }
  if (demoFrame === 360) { waiter.target.set(0, 0, -3.2); waiter.moving = true; } // pick dish
  if (demoFrame === 480) { // serve
    const c = customers[0];
    if (c && c.state === 'waitFood') { waiter.target.set(c.table.pos.x, 0, c.table.pos.z); waiter.moving = true; } // walk like a tap on the table
  }
}

// ---------- spawn loop ----------
let spawnTimer = 2;
function updateSpawns(dt) {
  spawnTimer -= dt;
  if (spawnTimer <= 0) {
    if (spawnCustomer()) spawnTimer = 6 + Math.random() * 5;
    else spawnTimer = 3;
  }
}

// ---------- main loop ----------
const hud = document.getElementById('hud');
let frames = 0, fpsTime = 0, fps = 0;
const clock = new THREE.Clock();
const frameTimes = [];
let hintTimer = 0;

function sim(dt) {
  if (waiter.moving) {
    const bx = waiter.group.position.x, bz = waiter.group.position.z;
    const arrived = walkTo(waiter, dt, 4.2);
    const moved = Math.hypot(waiter.group.position.x - bx, waiter.group.position.z - bz);
    waiter.stall = moved < 0.2 * 4.2 * dt ? (waiter.stall || 0) + dt : 0; // blocked by a table/chair
    // auto-interact as soon as in range (taking order, serving, cleaning, picking dish)
    const nearTarget = Math.hypot(waiter.group.position.x - waiter.target.x, waiter.group.position.z - waiter.target.z) < 2.2;
    const msg = (arrived || nearTarget || waiter.stall > 0.1) ? tryInteract() : null;
    if (msg) { hintEl.textContent = msg; waiter.moving = false; waiter.stall = 0; }
    else if (arrived || waiter.stall > 0.25) { waiter.moving = false; waiter.stall = 0; }
  }
  if (!waiter.moving && waiter.carried.length < TRAY_MAX && dishes.some(d => d.ready)) { const m = tryInteract(); if (m) hintEl.textContent = m; }
  bob(waiter);
  for (const d of dishes) if (!d.ready && !d.taken) { d.cook -= dt; if (d.cook <= 0) { d.ready = true; d.mesh.visible = true; } }
  const tt = tutorialActive() ? tutorialTarget() : null;
  arrow.visible = !!tt;
  if (tt) arrow.position.set(tt.pos.x, tt.y + Math.sin(performance.now() * 0.006) * 0.15, tt.pos.z);
  updateSpawns(dt);
  for (const c of [...customers]) updateCustomer(c, dt);
  hintTimer -= dt;
  if (hintTimer <= 0) { updateHint(); hintTimer = 1.2; }
}

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.1);
  frames++; fpsTime += dt;
  if (fpsTime >= 0.5) { fps = Math.round(frames / fpsTime); frames = 0; fpsTime = 0; }
  const ft = performance.now();

  if (DEMO) { demoTick(); for (let i = 0; i < 3; i++) sim(1/60); } // deterministic headless run
  else sim(dt);

  renderer.render(scene, camera);
  frameTimes.push(performance.now() - ft);
  if (frameTimes.length > 120) frameTimes.shift();
  const dbg = DEMO && customers.length ? ` | c0: ${customers[0].state} (${customers[0].group.position.x.toFixed(1)},${customers[0].group.position.z.toFixed(1)}) t(${customers[0].target.x.toFixed(1)},${customers[0].target.z.toFixed(1)}) n=${customers.length}` : '';
  hud.textContent = `FPS: ${fps} | CPU: ${(frameTimes.reduce((a, b) => a + b, 0) / frameTimes.length).toFixed(1)}ms | قعدوا: ${served} | مشوا: ${lost}${dbg}`;
}
// headless test mode: ?steps=N runs N deterministic sim steps synchronously, renders once
const STEPS = params.has('steps') ? parseInt(params.get('steps'), 10) : 0;
if (STEPS > 0) {
  if (params.has('multitest')) {
    // 3 customers at once: take all orders, wait for 3 plates, one counter trip, serve all three
    const rr = Math.random; const tl = (params.get('multitest') || '0,3,4').split(',').map(Number);
    for (const tn of tl) { Math.random = () => (tn + 0.5) / tables.length; spawnCustomer(); }
    Math.random = rr; spawnTimer = 1e9; customers.forEach(c => c.patience = 999);
    const log = []; let ph = 0, idx = 0, peak = 0;
    for (let i = 0; i < STEPS; i++) {
      sim(1/60);
      peak = Math.max(peak, dishes.filter(d => d.ready).length);
      if (ph === 0) { // visit each seated customer in turn
        const c = customers[idx];
        if (c && c.state === 'waitOrder' && !waiter.moving) { waiter.target.set(c.table.pos.x, 0, c.table.pos.z); waiter.moving = true; }
        if (c && c.state === 'waitFood') { idx++; if (idx >= customers.length) { ph = 1; log.push('all orders taken@' + i); } }
      } else if (ph === 1 && dishes.length === customers.length && dishes.every(d => d.ready)) {
        log.push('3 plates on counter@' + i); waiter.target.set(0, 0, -3.2); waiter.moving = true; ph = 2;
      } else if (ph === 2 && waiter.carried.length === customers.length) {
        log.push('tray=' + waiter.carried.length + '@' + i); ph = 3; idx = 0;
      } else if (ph === 3) {
        const c = customers.find(x => x.state === 'waitFood' && waiter.carried.includes(x));
        if (c && !waiter.moving) { waiter.target.set(c.table.pos.x, 0, c.table.pos.z); waiter.moving = true; }
        if (!waiter.carried.length) { log.push('all served@' + i); ph = 4; }
      }
    }
    log.push('money=' + money + ' served=' + served + ' lost=' + lost + ' peakReady=' + peak);
    document.title = log.join(' | ');
  } else if (params.has('walktest')) {
    // deterministic: one customer, waiter "taps" the table centre, then the counter, then the table
    { const tn = parseInt(params.get('walktest'), 10) || 0, rr = Math.random; Math.random = () => (tn + 0.5) / tables.length; spawnCustomer(); Math.random = rr; } spawnTimer = 1e9; const c = customers[0]; const log = [];
    let phase = 0;
    for (let i = 0; i < STEPS; i++) {
      sim(1/60);
      if (dishes[0] && dishes[0].mesh.visible && !log.includes('dish visible')) log.push('dish visible');
      if (phase === 0 && c.state === 'waitOrder') { waiter.target.set(c.table.pos.x, 0, c.table.pos.z); waiter.moving = true; phase = 1; log.push('tap table@' + i); }
      else if (phase === 1 && c.state === 'waitFood') { log.push('order taken@' + i); waiter.target.set(0, 0, -3.2); waiter.moving = true; phase = 2; }
      else if (phase === 1.5) {}
      else if (phase === 2 && waiter.carrying) { log.push('picked@' + i); waiter.target.set(c.table.pos.x, 0, c.table.pos.z); waiter.moving = true; phase = 3; }
      else if (phase === 3 && c.state === 'eating') { log.push('served@' + i + ' fullPlate=' + (c.table.plate.visible && c.table.plate.userData.food.visible)); phase = 4; }
      else if (phase === 4 && c.table.dirty && !params.has('noclean')) { log.push('emptyPlate=' + (c.table.plate.visible && !c.table.plate.userData.food.visible)); waiter.target.set(c.table.pos.x, 0, c.table.pos.z); waiter.moving = true; phase = 5; }
      else if (phase === 5 && !c.table.dirty) { log.push('cleaned plateHidden=' + !c.table.plate.visible); phase = 6; }
    }
    log.push('money=' + money + ' dishesLeft=' + dishes.length + ' tutorialActive=' + tutorialActive());
    document.title = log.join(' | ');
  } else
  for (let i = 0; i < STEPS; i++) { demoTick(); sim(1/60); }
  updateHint();
  hud.textContent = `STEPS: ${STEPS} | قعدوا: ${served} | مشوا: ${lost} | n=${customers.length} | carry=${waiter.carrying} | wpos=${waiter.group.position.x.toFixed(1)},${waiter.group.position.z.toFixed(1)} | states=${customers.map(c=>c.state).join(",")}` + (customers.length ? ` | c0: ${customers[0].state}` : '');
  const draw = () => { renderer.render(scene, camera); requestAnimationFrame(draw); };
  requestAnimationFrame(draw);
} else {
  animate();
}
