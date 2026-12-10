'use strict';
/* ============================================================
   ECLIPSE — AFTER THE FALL — Prototype jouable (navigateur)
   Survie / exploration / histoire — monde ouvert 3D
   ============================================================ */

/* ---------------- Utilitaires ---------------- */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
function hash2(ix, iz) { const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453; return n - Math.floor(n); }
function noise2(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz;
  const a = hash2(ix, iz), b = hash2(ix + 1, iz), c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x, z) { let t = 0, amp = 0.5, f = 1; for (let i = 0; i < 4; i++) { t += amp * noise2(x * f, z * f); f *= 2; amp *= 0.5; } return t; }
function flatten(h, x, z, cx, cz, r, target) {
  const d = Math.hypot(x - cx, z - cz);
  if (d >= r) return h;
  const t = 1 - d / r;
  return lerp(h, target, Math.min(1, t * t * 3));
}
function terrainH(x, z) {
  let h = (fbm(x * 0.008, z * 0.008) - 0.5) * 36;
  h += Math.max(0, fbm(x * 0.0022 + 9.2, z * 0.0022 + 3.1) - 0.52) * 260;
  h = flatten(h, x, z, 0, 0, 28, 2);
  h = flatten(h, x, z, 70, -70, 52, 2.5);
  h = flatten(h, x, z, 0, 160, 32, 3);
  return h;
}

/* ---------------- Audio (synthétiseur minimal) ---------------- */
let AC = null, muted = false;
function ac() {
  if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; } }
  if (AC.state === 'suspended') AC.resume();
  return AC;
}
function sfx(f0, f1, dur, type, vol) {
  if (muted) return;
  const a = ac(); if (!a) return;
  try {
    const o = a.createOscillator(), g = a.createGain();
    o.type = type || 'square';
    o.frequency.setValueAtTime(f0, a.currentTime);
    o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), a.currentTime + dur);
    g.gain.setValueAtTime(vol || 0.12, a.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + dur);
    o.connect(g); g.connect(a.destination);
    o.start(); o.stop(a.currentTime + dur);
  } catch (e) {}
}
const S = {
  swing: () => sfx(240, 90, 0.12, 'sawtooth', 0.08),
  hit:   () => sfx(150, 60, 0.15, 'square', 0.14),
  hurt:  () => sfx(110, 45, 0.3, 'sawtooth', 0.2),
  pickup:() => sfx(620, 940, 0.12, 'sine', 0.1),
  eat:   () => sfx(300, 180, 0.15, 'sine', 0.1),
  craft: () => sfx(420, 760, 0.16, 'triangle', 0.12),
  fell:  () => sfx(90, 38, 0.45, 'sawtooth', 0.18),
  read:  () => sfx(500, 620, 0.1, 'sine', 0.07),
};

/* ---------------- Définition des objets ---------------- */
const ITEMS = {
  bois:          { n: 'Bois',              w: 1.0 },
  pierre:        { n: 'Pierre',            w: 1.5 },
  plante:        { n: 'Plantes médicinales', w: 0.2 },
  baies:         { n: 'Baies',             w: 0.2, food: { faim: 10, soif: 5 } },
  viande_cru:    { n: 'Viande crue',       w: 1.0, food: { faim: 15, hp: -6 } },
  viande_cuite:  { n: 'Viande cuite',      w: 0.8, food: { faim: 38, hp: 4 } },
  hache:         { n: 'Hache',             w: 3.0, tool: true },
  lance:         { n: 'Lance',             w: 2.0, tool: true },
  bandage:       { n: 'Bandage',           w: 0.5, use: 'soigner' },
  feu_camp:      { n: 'Feu de camp (F pour poser)', w: 6.0 },
};
const RECIPES = [
  { id: 'hache',        out: { hache: 1 },        req: { bois: 3, pierre: 2 }, once: true, desc: 'Permet de couper du bois. Meilleure arme de mêlée.' },
  { id: 'lance',        out: { lance: 1 },        req: { bois: 4, pierre: 1 }, once: true, desc: 'Arme longue : plus de portée.' },
  { id: 'bandage',      out: { bandage: 1 },      req: { plante: 2 },          desc: 'Soigne 25 PV (clic dans le sac à dos).' },
  { id: 'feu_camp',     out: { feu_camp: 1 },     req: { bois: 5, pierre: 4 }, desc: 'Chaleur, cuisson, repos. Poser avec F.' },
  { id: 'viande_cuite', out: { viande_cuite: 1 }, req: { viande_cru: 1 }, nearFire: true, desc: 'Cuire la viande (près d\'un feu).' },
];

const NOTES = [
  { id: 0, x: 5, z: 6, t: 'Journal — Premier jour',
    txt: "L'hélicoptère s'est écrasé dans la vallée. Je suis le seul à avoir ouvert les yeux. Les transmissions sont mortes, mais la radio grésille encore parfois : un mot revient, toujours le même. « ÉCLIPSE ». Je dois trouver de quoi survivre avant la nuit. Du bois, des pierres, de la nourriture. Et comprendre où je suis." },
  { id: 1, x: 66, z: -60, t: 'Note de recherche HELIX #12',
    txt: "Site ASTRE-7, secteur urbain. Le forage profond a atteint la cavité à -11 km. Ce qui vit là-dessous ne répond à aucune classification connue. Il a réagi à la lumière de notre forage. Il a RÉAGI. Le Dr Vasseur exige l'arrêt immédiat de l'expérience. Le conseil de HELIX refuse." },
  { id: 2, x: 78, z: -82, t: "Lettre d'une survivante",
    txt: "À qui que ce soit... La ville est tombée en trois jours. Pas à la guerre, pas à la faim. À ce qui est sorti des laboratoires quand les lignes électriques ont lâché. Mon fils et moi nous sommes cachés dans les égouts. Si vous lisez ceci, ne restez pas dehors après la tombée de la nuit. Ils voient dans le noir. Nous non." },
  { id: 3, x: -36, z: 74, t: 'Enregistrement — Dr. Élise Vasseur',
    txt: "[transcription audio] ...jour 41 après la Rupture. Ce n'était pas un accident, répétez, ce n'était PAS un accident. Le consensus de HELIX visait à provoquer l'ouverture. Le projet de modification climatique n'était qu'une couverture. La « Grande Rupture » devait percer la croûte à un point précis. Ils savaient ce qui dormait en dessous. Ils l'ont appelé l'Hôte." },
  { id: 4, x: 10, z: 157, t: 'Rapport HELIX — Sujet ÉCLIPSE',
    txt: "Installation ASTRE-PRIME, bunker principal. L'Hôte n'est pas une créature. C'est un réseau. Chaque « Écorché » que vous croisez est une extension de la même intelligence. Détruire l'un ne sert à rien. Couper l'alimentation du noyau, si. C'est pourquoi nous avons laissé ce bunker sous tension : pour que quelqu'un, un jour, finisse le travail." },
  { id: 5, x: -9, z: 157, t: 'Avertissement final',
    txt: "Si vous lisez ceci, vous êtes ce que nous attendions : un survivant. L'équipage de votre hélicoptère ne devait pas s'écraser ici par hasard. Vous êtes le dernier élément du protocole ÉCLIPSE. Sept documents. Un terminal. Et le courage d'aller au bout. Nous sommes désolés de vous avoir menti sur votre rôle. — E.V." },
  { id: 6, x: -78, z: -120, t: "Poste d'observation — Montagne",
    txt: "D'ici, on voit tout le nord du pays. La nuit, la forêt s'illumine par endroits : ce sont les voies de l'Hôte, sous la surface. Elles convergent toutes vers le bunker d'ASTRE-PRIME. Il y a encore du courant là-bas. Après toutes ces années. Quelque chose le maintient actif. Quelque chose qui attend." },
];

/* ---------------- État global ---------------- */
let scene, camera, renderer, clock, raycaster;
const keys = {};
let state = 'menu';
let panelOpen = null;
let paused = false;
let suppressPause = false;

const P = {
  pos: null, vy: 0, yaw: 0, pitch: 0, onGround: true,
  hp: 100, faim: 85, soif: 80, temp: 37, stam: 100, fat: 10,
  atkCd: 0, inWater: false, sleeping: false, dead: false,
};
let inv = {};
let dayTime = 0.32, dayCount = 1, weather = 'clair', weatherTimer = 120;
let notesTaken = [];
let fires = [];
let choppedTrees = new Set();

let trunks, leaves1, leaves2, rockMesh, bushMesh;
let trees = [], rocks = [], bushes = [], noteMeshes = [], enemies = [], deer = [], solids = [];
let water, sun, hemi, rainPts, snowPts;
let treeMatrices = [];

/* DOM */
const $ = id => document.getElementById(id);
const el = {
  hud: $('hud'), menu: $('menu'), pause: $('pause'), death: $('death'), victory: $('victory'),
  prompt: $('prompt'), dmg: $('dmg'), cold: $('cold'), toasts: $('toasts'),
  clock: $('clock'), weather: $('weather'), docs: $('docs'), objective: $('objective'), weapon: $('weapon'),
  invPanel: $('invPanel'), invList: $('invList'), invWeight: $('invWeight'),
  craftPanel: $('craftPanel'), craftList: $('craftList'),
  journalPanel: $('journalPanel'), journalObjectives: $('journalObjectives'), journalNotes: $('journalNotes'),
  noteReader: $('noteReader'), noteTitle: $('noteTitle'), noteText: $('noteText'),
  b: { hp: $('b-hp'), food: $('b-food'), water: $('b-water'), temp: $('b-temp'), stam: $('b-stam'), fat: $('b-fat') },
};

const MAXW = 50;
function invWeight() { return Object.keys(inv).reduce((s, k) => s + (inv[k] || 0) * ITEMS[k].w, 0); }
function give(k, n) {
  if (invWeight() + ITEMS[k].w * n > MAXW) { toast('Sac à dos plein !'); return false; }
  inv[k] = (inv[k] || 0) + n; return true;
}
function take(k, n) { if ((inv[k] || 0) < n) return false; inv[k] -= n; if (inv[k] <= 0) delete inv[k]; return true; }
function has(k, n) { return (inv[k] || 0) >= n; }

function toast(msg) {
  const d = document.createElement('div');
  d.className = 'toast'; d.textContent = msg;
  el.toasts.appendChild(d);
  setTimeout(() => d.remove(), 3000);
}

/* ---------------- Initialisation 3D ---------------- */
function initThree() {
  renderer = new THREE.WebGLRenderer({ canvas: $('game'), antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight);
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x87b5e0);
  scene.fog = new THREE.Fog(0x87b5e0, 30, 240);
  camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.1, 700);
  camera.rotation.order = 'YXZ';
  clock = new THREE.Clock();
  raycaster = new THREE.Raycaster();

  hemi = new THREE.HemisphereLight(0xbcd8ff, 0x40502e, 0.7);
  scene.add(hemi);
  sun = new THREE.DirectionalLight(0xfff2d8, 0.9);
  scene.add(sun);
  scene.add(new THREE.AmbientLight(0x223344, 0.35));

  buildTerrain();
  buildWater();
  buildVegetation();
  buildCity();
  buildBunker();
  buildNotes();
  buildWeatherParticles();
  spawnDeer();

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });
}

function buildTerrain() {
  const geo = new THREE.PlaneGeometry(420, 420, 150, 150);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const cGrass = new THREE.Color(0x4a6b34), cGrass2 = new THREE.Color(0x5d7a3e),
        cRock = new THREE.Color(0x6f6f6a), cSnow = new THREE.Color(0xe8ecf2),
        cSand = new THREE.Color(0x9a8a63);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = terrainH(x, z);
    pos.setY(i, h);
    let c;
    if (h < 0.6) c = cSand.clone();
    else if (h > 16) c = cSnow.clone();
    else if (h > 10) c = cRock.clone();
    else c = cGrass.clone().lerp(cGrass2, noise2(x * 0.15, z * 0.15));
    colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  scene.add(new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true })));
}

function buildWater() {
  water = new THREE.Mesh(
    new THREE.PlaneGeometry(420, 420),
    new THREE.MeshLambertMaterial({ color: 0x2e6f8e, transparent: true, opacity: 0.72 })
  );
  water.rotation.x = -Math.PI / 2;
  water.position.y = 0;
  scene.add(water);
}

function buildVegetation() {
  const N = 300;
  trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.22, 0.34, 3.2, 6),
    new THREE.MeshLambertMaterial({ color: 0x5a4630 }), N);
  leaves1 = new THREE.InstancedMesh(new THREE.ConeGeometry(1.7, 4.2, 7),
    new THREE.MeshLambertMaterial({ color: 0x2f5230 }), N);
  leaves2 = new THREE.InstancedMesh(new THREE.ConeGeometry(1.2, 3.0, 7),
    new THREE.MeshLambertMaterial({ color: 0x3a6b3a }), N);
  const m = new THREE.Matrix4(), up = new THREE.Vector3(0, 1, 0);
  const q = new THREE.Quaternion(), sc = new THREE.Vector3(), v = new THREE.Vector3();
  let placed = 0, guard = 0;
  while (placed < N && guard++ < 8000) {
    const x = (Math.random() - 0.5) * 400, z = (Math.random() - 0.5) * 400;
    const h = terrainH(x, z);
    if (h < 0.8 || h > 15) continue;
    if (Math.hypot(x - 70, z + 70) < 55) continue;
    if (Math.hypot(x, z - 160) < 36) continue;
    if (Math.hypot(x, z) < 10) continue;
    const s = 0.8 + Math.random() * 0.8;
    q.setFromAxisAngle(up, Math.random() * 6.28);
    sc.set(s, s, s);
    m.compose(v.set(x, h + 1.6 * s, z), q, sc); trunks.setMatrixAt(placed, m); treeMatrices[placed] = m.clone();
    m.compose(v.set(x, h + 4.6 * s, z), q, sc); leaves1.setMatrixAt(placed, m);
    m.compose(v.set(x, h + 6.6 * s, z), q, sc); leaves2.setMatrixAt(placed, m);
    trees.push({ x, z, hp: 3, alive: true, s });
    placed++;
  }
  scene.add(trunks); scene.add(leaves1); scene.add(leaves2);

  const R = 90;
  rockMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.55, 0),
    new THREE.MeshLambertMaterial({ color: 0x7a7a74 }), R);
  for (let i = 0; i < R; i++) {
    let x, z, h, g = 0;
    do { x = (Math.random() - 0.5) * 390; z = (Math.random() - 0.5) * 390; h = terrainH(x, z); }
    while ((h < 0.5 || Math.hypot(x - 70, z + 70) < 50) && g++ < 50);
    const s = 0.6 + Math.random() * 1.4;
    q.setFromAxisAngle(up, Math.random() * 6.28);
    sc.set(s, s * 0.8, s);
    m.compose(v.set(x, h + 0.25 * s, z), q, sc);
    rockMesh.setMatrixAt(i, m);
    rocks.push({ x, z });
  }
  scene.add(rockMesh);

  const B = 70;
  bushMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.75, 6, 5),
    new THREE.MeshLambertMaterial({ color: 0x2e5c2a }), B);
  bushes = [];
  for (let i = 0; i < B; i++) {
    let x, z, h, g = 0;
    do { x = (Math.random() - 0.5) * 390; z = (Math.random() - 0.5) * 390; h = terrainH(x, z); }
    while ((h < 0.8 || h > 9 || Math.hypot(x - 70, z + 70) < 50) && g++ < 50);
    const s = 0.8 + Math.random() * 0.6;
    q.setFromAxisAngle(up, 0);
    sc.set(s, s * 0.75, s);
    m.compose(v.set(x, h + 0.4 * s, z), q, sc);
    bushMesh.setMatrixAt(i, m);
    bushes.push({ x, z, used: false, regrow: 0, s, i });
  }
  scene.add(bushMesh);
}

function addSolid(x1, z1, x2, z2) { solids.push({ x1: Math.min(x1, x2), z1: Math.min(z1, z2), x2: Math.max(x1, x2), z2: Math.max(z1, z2) }); }

function buildCity() {
  const cx = 70, cz = -70;
  const mats = [
    new THREE.MeshLambertMaterial({ color: 0x6f6f68 }),
    new THREE.MeshLambertMaterial({ color: 0x7d786e }),
    new THREE.MeshLambertMaterial({ color: 0x62655e }),
  ];
  let mi = 0;
  for (let gx = -1; gx <= 1; gx++) for (let gz = -1; gz <= 1; gz++) {
    if (gx === 0 && gz === 0) continue;
    const bx = cx + gx * 22 + (Math.random() - 0.5) * 6;
    const bz = cz + gz * 22 + (Math.random() - 0.5) * 6;
    const w = 7 + Math.random() * 6, d = 7 + Math.random() * 6, h = 5 + Math.random() * 11;
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mats[mi++ % 3]);
    b.position.set(bx, terrainH(bx, bz) + h / 2 - 0.4, bz);
    b.rotation.y = (Math.random() - 0.5) * 0.2;
    scene.add(b);
    addSolid(bx - w / 2 - 0.4, bz - d / 2 - 0.4, bx + w / 2 + 0.4, bz + d / 2 + 0.4);
    const r = new THREE.Mesh(new THREE.BoxGeometry(w * 0.5, 0.8, d * 0.4), mats[(mi + 1) % 3]);
    r.position.set(bx + w * 0.8, terrainH(bx, bz) + 0.3, bz - d * 0.7);
    scene.add(r);
  }
}

function buildBunker() {
  const bx = 0, bz = 160, H = 3.4, T = 0.6;
  const mat = new THREE.MeshLambertMaterial({ color: 0x555a5e });
  const g = terrainH(0, 160);
  function wall(w, d, x, z) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, H, d), mat);
    m.position.set(x, g + H / 2, z);
    scene.add(m);
    addSolid(x - w / 2, z - d / 2, x + w / 2, z + d / 2);
  }
  wall(12 + T, T, bx, bz + 6);
  wall(T, 16 + T, bx - 6, bz - 2);
  wall(T, 16 + T, bx + 6, bz - 2);
  wall(4.5, T, bx - 3.75, bz - 10);
  wall(4.5, T, bx + 3.75, bz - 10);

  const term = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.7, 0.9),
    new THREE.MeshLambertMaterial({ color: 0x2a2e33 }));
  term.position.set(bx, g + 0.85, bz + 4.6);
  scene.add(term);
  addSolid(bx - 0.75, bz + 4.1, bx + 0.75, bz + 5.1);
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.55),
    new THREE.MeshBasicMaterial({ color: 0xff3020 }));
  scr.position.set(bx, g + 1.15, bz + 4.12);
  scene.add(scr);
  const light = new THREE.PointLight(0xff4030, 1.2, 18);
  light.position.set(bx, g + 2.4, bz + 2);
  scene.add(light);
  const inner = new THREE.PointLight(0x88ffcc, 0.6, 22);
  inner.position.set(bx, g + 2.8, bz - 2);
  scene.add(inner);
}

function buildNotes() {
  const geo = new THREE.PlaneGeometry(0.42, 0.56);
  NOTES.forEach(n => {
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xfff3c4, side: THREE.DoubleSide }));
    const y = terrainH(n.x, n.z) + 1.1;
    mesh.position.set(n.x, y, n.z);
    scene.add(mesh);
    const glow = new THREE.PointLight(0xffe9a0, 0.55, 7);
    glow.position.set(n.x, y + 0.4, n.z);
    scene.add(glow);
    noteMeshes.push({ note: n, mesh, glow, taken: false });
  });
}

function buildWeatherParticles() {
  function makePts(n, size, color, op) {
    const g = new THREE.BufferGeometry();
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { arr[i * 3] = (Math.random() - 0.5) * 70; arr[i * 3 + 1] = Math.random() * 30; arr[i * 3 + 2] = (Math.random() - 0.5) * 70; }
    g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    const p = new THREE.Points(g, new THREE.PointsMaterial({ size, color, transparent: true, opacity: op, depthWrite: false }));
    p.visible = false;
    scene.add(p);
    return p;
  }
  rainPts = makePts(1100, 0.09, 0x9db8d6, 0.65);
  snowPts = makePts(800, 0.2, 0xffffff, 0.8);
}

/* ---------------- Créatures ---------------- */
function spawnDeer() {
  const mat = new THREE.MeshLambertMaterial({ color: 0x8a6b45 });
  for (let i = 0; i < 4; i++) {
    let x, z, h, g = 0;
    do { x = (Math.random() - 0.5) * 300; z = (Math.random() - 0.5) * 300; h = terrainH(x, z); }
    while (h < 1 && g++ < 60);
    const grp = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.75, 1.35), mat);
    body.position.y = 0.85;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.34, 0.5), mat);
    head.position.set(0, 1.25, -0.85);
    grp.add(body); grp.add(head);
    scene.add(grp);
    deer.push({ mesh: grp, x, z, hp: 40, state: 'wander', tx: x, tz: z, fleeT: 0, cd: 0 });
  }
}
function spawnEnemy() {
  const a = Math.random() * Math.PI * 2;
  const d = 38 + Math.random() * 18;
  const x = clamp(P.pos.x + Math.cos(a) * d, -190, 190);
  const z = clamp(P.pos.z + Math.sin(a) * d, -190, 190);
  if (terrainH(x, z) < 0.4) return;
  const mesh = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.75, 1.15, 0.45),
    new THREE.MeshLambertMaterial({ color: 0x6b7d5a }));
  body.position.y = 0.95;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.27, 7, 6),
    new THREE.MeshLambertMaterial({ color: 0x93a379 }));
  head.position.y = 1.78;
  mesh.add(body); mesh.add(head);
  scene.add(mesh);
  enemies.push({ mesh, x, z, hp: 60, aggro: false, wanderT: 0, tx: x, tz: z, atkCd: 0 });
}

/* ---------------- Entrées ---------------- */
document.addEventListener('keydown', e => {
  keys[e.code] = true;
  if (state !== 'playing') return;
  if (e.code === 'Tab') { e.preventDefault(); togglePanel('inv'); }
  if (e.code === 'KeyC') togglePanel('craft');
  if (e.code === 'KeyJ') togglePanel('journal');
  if (e.code === 'KeyE') { if (panelOpen === 'note') closePanel(); else if (!panelOpen) interact(); }
  if (e.code === 'KeyF') placeFire();
  if (e.code === 'KeyM') { muted = !muted; toast(muted ? 'Son coupé' : 'Son activé'); }
  if (e.code === 'Escape' && panelOpen) closePanel();
});
document.addEventListener('keyup', e => { keys[e.code] = false; });
document.addEventListener('mousemove', e => {
  if (document.pointerLockElement && state === 'playing' && !paused) {
    P.yaw -= e.movementX * 0.0022;
    P.pitch = clamp(P.pitch - e.movementY * 0.0022, -1.45, 1.45);
  }
});
document.addEventListener('mousedown', e => {
  if (state !== 'playing' || panelOpen || paused) return;
  if (!document.pointerLockElement) { $('game').requestPointerLock(); return; }
  if (e.button === 0) attack();
});
document.addEventListener('pointerlockchange', () => {
  if (!document.pointerLockElement && state === 'playing' && !panelOpen && !suppressPause) {
    paused = true;
    el.pause.classList.remove('hidden');
  }
});

/* ---------------- Panneaux UI ---------------- */
function togglePanel(name) {
  if (panelOpen === name) { closePanel(); return; }
  openPanel(name);
}
function openPanel(name) {
  closePanel(true);
  panelOpen = name;
  suppressPause = true; document.exitPointerLock();
  setTimeout(() => { suppressPause = false; }, 120);
  if (name === 'inv') renderInv();
  if (name === 'craft') renderCraft();
  if (name === 'journal') renderJournal();
  ({ inv: el.invPanel, craft: el.craftPanel, journal: el.journalPanel })[name].classList.remove('hidden');
}
function closePanel(noLock) {
  ['invPanel', 'craftPanel', 'journalPanel', 'noteReader'].forEach(id => $(id).classList.add('hidden'));
  panelOpen = null;
  if (!noLock && state === 'playing') $('game').requestPointerLock();
}

function renderInv() {
  el.invList.innerHTML = '';
  const ks = Object.keys(inv);
  if (!ks.length) el.invList.innerHTML = '<p class="small">Sac vide. Récoltez bois, pierres, plantes, baies…</p>';
  ks.forEach(k => {
    const it = ITEMS[k];
    const d = document.createElement('div');
    d.className = 'item';
    const usable = it.food || it.use === 'soigner';
    d.innerHTML = '<span>' + it.n + ' × ' + inv[k] + '</span>' +
      '<span class="use">' + (it.food ? 'MANGER' : (it.use === 'soigner' ? 'UTILISER' : '')) + '</span>';
    if (usable) {
      d.classList.add('clickable');
      d.onclick = () => {
        if (it.use === 'soigner') {
          if (P.hp >= 100) { toast('Vous êtes en pleine forme.'); return; }
          take(k, 1); P.hp = clamp(P.hp + 25, 0, 100); S.craft(); toast('+25 PV');
        } else {
          take(k, 1);
          P.faim = clamp(P.faim + (it.food.faim || 0), 0, 100);
          P.soif = clamp(P.soif + (it.food.soif || 0), 0, 100);
          P.hp = clamp(P.hp + (it.food.hp || 0), 0, 100);
          S.eat(); toast(it.n + ' consommé');
        }
        renderInv();
      };
    }
    el.invList.appendChild(d);
  });
  el.invWeight.textContent = invWeight().toFixed(1) + ' / ' + MAXW + ' kg';
}
function renderCraft() {
  el.craftList.innerHTML = '';
  const nearFire = fires.some(f => Math.hypot(f.x - P.pos.x, f.z - P.pos.z) < 4.5);
  RECIPES.forEach(r => {
    const okReq = Object.keys(r.req).every(k => has(k, r.req[k]));
    const done = r.once && inv[r.id];
    const ok = okReq && !done && (!r.nearFire || nearFire);
    const d = document.createElement('div');
    d.className = 'recipe';
    const reqTxt = Object.keys(r.req).map(k => ITEMS[k].n + ' ×' + r.req[k]).join(', ');
    const extra = (r.nearFire && !nearFire) ? ' — <b>nécessite un feu allumé</b>' : '';
    d.innerHTML = '<b>' + ITEMS[r.id].n + '</b><button ' + (ok ? '' : 'disabled') + '>Fabriquer</button>' +
      '<div class="req">' + reqTxt + extra + '</div><div>' + r.desc + '</div>';
    if (ok) d.querySelector('button').onclick = () => {
      Object.keys(r.req).forEach(k => take(k, r.req[k]));
      Object.keys(r.out).forEach(k => give(k, r.out[k]));
      S.craft(); toast(ITEMS[r.id].n + ' fabriqué'); renderCraft();
    };
    el.craftList.appendChild(d);
  });
}
function renderJournal() {
  const n = notesTaken.length;
  let obj;
  if (n === 0) obj = 'Explorez les environs du crash. Trouvez des documents (0/7).';
  else if (n < 7) obj = 'Fouillez la ville en ruine, la forêt et le bunker militaire au nord. (' + n + '/7)';
  else obj = 'Vous savez tout. Activez le TERMINAL HELIX dans le bunker (au nord).';
  el.journalObjectives.innerHTML = '<div class="jline">▸ ' + obj + '</div>' +
    '<div class="jline" style="color:#7d8699">Survivez : mangez, buvez, dormez près d\'un feu, évitez les Écorchés la nuit.</div>';
  el.journalNotes.innerHTML = notesTaken.length
    ? notesTaken.map(i => '<div class="jline">• ' + NOTES[i].t + '</div>').join('')
    : '<p class="small">Aucun document pour l\'instant.</p>';
}

/* ---------------- Interactions ---------------- */
function nearestInteract() {
  const px = P.pos.x, pz = P.pos.z;
  let best = null, bd = 2.8;
  noteMeshes.forEach(nm => {
    if (nm.taken) return;
    const d = Math.hypot(nm.note.x - px, nm.note.z - pz);
    if (d < bd) { bd = d; best = { type: 'note', ref: nm, label: 'Lire : ' + nm.note.t }; }
  });
  for (let i = 0; i < rocks.length; i++) {
    const d = Math.hypot(rocks[i].x - px, rocks[i].z - pz);
    if (d < bd) { bd = d; best = { type: 'rock', label: 'Ramasser une pierre' }; }
  }
  bushes.forEach(b => {
    const d = Math.hypot(b.x - px, b.z - pz);
    if (!b.used && d < bd) { bd = d; best = { type: 'bush', ref: b, label: 'Cueillir des baies' }; }
  });
  fires.forEach(f => {
    const d = Math.hypot(f.x - px, f.z - pz);
    if (d < bd) { bd = d; best = { type: 'fire', label: 'Se reposer jusqu\'à l\'aube' }; }
  });
  if (Math.abs(px) < 4 && Math.abs(pz - 164.6) < 3.4) {
    best = { type: 'terminal', label: notesTaken.length >= 7 ? 'ACTIVER LE TERMINAL HELIX' : 'Terminal verrouillé (' + notesTaken.length + '/7 documents)' };
  }
  if (terrainH(px, pz) < 0.35) best = { type: 'water', label: 'Boire de l\'eau (E)' };
  return best;
}
function interact() {
  const t = nearestInteract();
  if (!t) return;
  if (t.type === 'note') {
    t.ref.taken = true;
    t.ref.mesh.visible = false; t.ref.glow.visible = false;
    if (!notesTaken.includes(t.ref.note.id)) notesTaken.push(t.ref.note.id);
    el.noteTitle.textContent = t.ref.note.t;
    el.noteText.textContent = t.ref.note.txt;
    panelOpen = 'note';
    suppressPause = true; document.exitPointerLock();
    setTimeout(() => { suppressPause = false; }, 120);
    el.noteReader.classList.remove('hidden');
    S.read();
    toast('Document ' + notesTaken.length + '/7 ajouté au journal');
    if (notesTaken.length === 7) toast('PROTOCOLE ÉCLIPSE : retournez au bunker !');
  } else if (t.type === 'rock') {
    if (give('pierre', 1)) { S.pickup(); toast('+1 Pierre'); }
  } else if (t.type === 'bush') {
    t.ref.used = true; t.ref.regrow = 90;
    bushMesh.setMatrixAt(t.ref.i, new THREE.Matrix4().makeScale(0.01, 0.01, 0.01));
    bushMesh.instanceMatrix.needsUpdate = true;
    const ok1 = give('baies', 2), ok2 = give('plante', 1);
    if (ok1 || ok2) { S.pickup(); toast('+2 Baies, +1 Plante'); }
  } else if (t.type === 'water') {
    P.soif = clamp(P.soif + 35, 0, 100); S.eat(); toast('Vous avez bu. +35 eau');
  } else if (t.type === 'fire') {
    if (dayTime > 0.78 || dayTime < 0.24) { P.sleeping = true; toast('Vous vous endormez près du feu…'); }
    else toast('Vous vous réchauffez un instant.');
  } else if (t.type === 'terminal') {
    if (notesTaken.length >= 7) showVictory();
    else toast('Le terminal exige les 7 documents du protocole.');
  }
}
function placeFire() {
  if (!has('feu_camp', 1)) { toast('Fabriquez un feu de camp (5 bois, 4 pierres) — menu C.'); return; }
  const fx = P.pos.x - Math.sin(P.yaw) * 2.8, fz = P.pos.z - Math.cos(P.yaw) * 2.8;
  if (terrainH(fx, fz) < 0.4) { toast('Impossible de poser un feu dans l\'eau.'); return; }
  take('feu_camp', 1);
  createFireAt(fx, fz);
  S.craft(); toast('Feu de camp allumé');
}
function createFireAt(x, z) {
  const grp = new THREE.Group();
  const logMat = new THREE.MeshLambertMaterial({ color: 0x4a3520 });
  for (let i = 0; i < 4; i++) {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 1.0, 5), logMat);
    log.rotation.z = Math.PI / 2.4; log.rotation.y = i * Math.PI / 2;
    log.position.y = 0.18;
    grp.add(log);
  }
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.85, 7),
    new THREE.MeshBasicMaterial({ color: 0xff8c2a, transparent: true, opacity: 0.9 }));
  flame.position.y = 0.75;
  grp.add(flame);
  const li = new THREE.PointLight(0xff9040, 1.6, 14);
  li.position.y = 1.2;
  grp.add(li);
  grp.position.set(x, terrainH(x, z), z);
  scene.add(grp);
  fires.push({ x, z, mesh: grp, flame, light: li });
}

/* ---------------- Combat & récolte ---------------- */
function weaponStats() {
  if (inv.hache) return { dmg: 34, range: 2.7, cd: 0.6, name: 'Hache' };
  if (inv.lance) return { dmg: 26, range: 3.5, cd: 0.7, name: 'Lance' };
  return { dmg: 14, range: 2.2, cd: 0.55, name: 'Poings' };
}
function tryHit(list, isDeer, w, fw) {
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    if (c.hp <= 0) continue;
    const dx = c.x - P.pos.x, dz = c.z - P.pos.z;
    const d = Math.hypot(dx, dz);
    if (d > w.range + 0.4) continue;
    const dot = (dx * fw.x + dz * fw.z) / (d || 1);
    if (dot < 0.55) continue;
    c.hp -= w.dmg;
    if (isDeer) { c.state = 'flee'; c.fleeT = 6; }
    else c.aggro = true;
    if (c.hp <= 0) {
      give('viande_cru', isDeer ? 2 : 1);
      toast(isDeer ? 'Cerf abattu : +2 viande crue' : 'Écorché terrassé : +1 viande crue');
      scene.remove(c.mesh);
      list.splice(i, 1);
    }
    S.hit();
    return true;
  }
  return false;
}
function attack() {
  if (P.atkCd > 0) return;
  const w = weaponStats();
  P.atkCd = w.cd;
  S.swing();
  const fw = new THREE.Vector3(-Math.sin(P.yaw), 0, -Math.cos(P.yaw));
  if (tryHit(enemies, false, w, fw)) return;
  if (tryHit(deer, true, w, fw)) return;
  raycaster.setFromCamera({ x: 0, y: 0 }, camera);
  const hits = raycaster.intersectObjects([trunks, leaves1, leaves2]);
  if (hits.length && hits[0].distance < 3.4) {
    const idx = hits[0].instanceId;
    if (idx !== undefined && trees[idx] && trees[idx].alive) {
      if (!inv.hache) { toast('Il vous faut une HACHE pour couper cet arbre.'); return; }
      const t = trees[idx];
      t.hp -= 1;
      S.hit();
      if (t.hp <= 0) {
        t.alive = false; choppedTrees.add(idx);
        const z = new THREE.Matrix4().makeScale(0.001, 0.001, 0.001);
        trunks.setMatrixAt(idx, z); leaves1.setMatrixAt(idx, z); leaves2.setMatrixAt(idx, z);
        trunks.instanceMatrix.needsUpdate = leaves1.instanceMatrix.needsUpdate = leaves2.instanceMatrix.needsUpdate = true;
        give('bois', 3); S.fell(); toast('+3 Bois');
      }
      return;
    }
  }
}

/* ---------------- Joueur : mise à jour ---------------- */
function updatePlayer(dt) {
  P.atkCd = Math.max(0, P.atkCd - dt);

  const th = terrainH(P.pos.x, P.pos.z);
  const gHere = Math.max(th, -0.8);
  P.inWater = th < -0.25;

  if (P.sleeping) {
    dayTime += dt * 0.012;
    P.fat = clamp(P.fat - 6 * dt, 0, 100);
    P.faim = clamp(P.faim - 0.05 * dt, 0, 100);
    P.soif = clamp(P.soif - 0.08 * dt, 0, 100);
    if (dayTime >= 1) { dayTime -= 1; dayCount++; }
    if (dayTime >= 0.26 && dayTime <= 0.45) {
      P.sleeping = false;
      toast('Vous vous réveillez à l\'aube. Fatigue : ' + Math.round(P.fat) + '%');
    }
    if (keys.KeyW || keys.KeyS || keys.KeyA || keys.KeyD || keys.ArrowUp || keys.ArrowDown || keys.Space) {
      P.sleeping = false; toast('Réveil interrompu.');
    }
    P.pos.y = gHere;
    camera.position.set(P.pos.x, P.pos.y + 1.68, P.pos.z);
    return;
  }

  const sprint = (keys.ShiftLeft || keys.ShiftRight) && P.stam > 1 && !P.inWater;
  const baseSpeed = P.inWater ? 2.0 : 4.3;
  const speed = baseSpeed * (sprint ? 1.95 : 1) * (P.fat > 80 ? 0.85 : 1) * (P.faim < 15 ? 0.75 : 1);
  const fw = new THREE.Vector3(-Math.sin(P.yaw), 0, -Math.cos(P.yaw));
  const rt = new THREE.Vector3(-fw.z, 0, fw.x);
  const mv = new THREE.Vector3();
  if (keys.KeyW || keys.ArrowUp) mv.add(fw);
  if (keys.KeyS || keys.ArrowDown) mv.sub(fw);
  if (keys.KeyA || keys.ArrowLeft) mv.sub(rt);
  if (keys.KeyD || keys.ArrowRight) mv.add(rt);
  const moving = mv.lengthSq() > 0;
  if (moving) {
    mv.normalize().multiplyScalar(speed * dt);
    P.pos.x += mv.x; P.pos.z += mv.z;
  }
  if (sprint && moving) P.stam = clamp(P.stam - 13 * dt, 0, 100);

  if (keys.Space && P.onGround) { P.vy = 5.4; P.onGround = false; }
  P.vy -= 14 * dt;
  P.pos.y += P.vy * dt;
  if (P.pos.y <= gHere) { P.pos.y = gHere; P.vy = 0; P.onGround = true; }

  P.pos.x = clamp(P.pos.x, -200, 200);
  P.pos.z = clamp(P.pos.z, -200, 200);

  const R = 0.5;
  for (let i = 0; i < solids.length; i++) {
    const s = solids[i];
    if (P.pos.x > s.x1 - R && P.pos.x < s.x2 + R && P.pos.z > s.z1 - R && P.pos.z < s.z2 + R) {
      const dxl = P.pos.x - (s.x1 - R), dxr = (s.x2 + R) - P.pos.x;
      const dzl = P.pos.z - (s.z1 - R), dzr = (s.z2 + R) - P.pos.z;
      const mn = Math.min(dxl, dxr, dzl, dzr);
      if (mn === dxl) P.pos.x = s.x1 - R;
      else if (mn === dxr) P.pos.x = s.x2 + R;
      else if (mn === dzl) P.pos.z = s.z1 - R;
      else P.pos.z = s.z2 + R;
    }
  }
  for (let i = 0; i < trees.length; i++) {
    const t = trees[i];
    if (!t.alive) continue;
    const dx = P.pos.x - t.x, dz = P.pos.z - t.z;
    const d2 = dx * dx + dz * dz;
    const rr = 0.55 * t.s + 0.25;
    if (d2 < rr * rr && d2 > 0.0001) {
      const d = Math.sqrt(d2);
      P.pos.x = t.x + dx / d * rr; P.pos.z = t.z + dz / d * rr;
    }
  }

  P.faim = clamp(P.faim - (sprint && moving ? 0.65 : 0.32) * dt, 0, 100);
  P.soif = clamp(P.soif - (sprint && moving ? 0.8 : 0.42) * dt, 0, 100);
  P.fat = clamp(P.fat + 0.22 * dt, 0, 100);
  if (!sprint) {
    const regen = (P.faim < 20 || P.soif < 20 ? 4 : 11) * (P.fat > 70 ? 0.5 : 1);
    P.stam = clamp(P.stam + regen * dt, 0, 100);
  }
  if (P.faim <= 0) P.hp -= 1.2 * dt;
  if (P.soif <= 0) P.hp -= 1.5 * dt;

  const daylight = clamp(Math.sin((dayTime - 0.25) * Math.PI * 2), 0, 1);
  let tTarget = lerp(4, 24, daylight) - Math.max(0, th) * 0.35;
  if (weather === 'pluie') tTarget -= 6;
  if (weather === 'neige') tTarget -= 15;
  if (P.inWater) tTarget -= 16;
  for (let i = 0; i < fires.length; i++) {
    if (Math.hypot(fires[i].x - P.pos.x, fires[i].z - P.pos.z) < 4.5) tTarget += 20;
  }
  P.temp += clamp(tTarget - P.temp, -1, 1) * 1.4 * dt;
  P.temp = clamp(P.temp, 28, 40);
  if (P.temp < 35) P.hp -= (35 - P.temp) * 0.5 * dt;
  el.cold.style.opacity = P.temp < 35.5 ? clamp((35.5 - P.temp) / 3, 0, 0.85) : 0;

  if (P.faim > 55 && P.soif > 55 && P.temp > 36 && P.hp < 100) P.hp += 0.6 * dt;
  P.hp = clamp(P.hp, 0, 100);
  if (P.hp <= 0 && !P.dead) die('Votre corps a fini par céder.');

  camera.position.set(P.pos.x, P.pos.y + 1.68, P.pos.z);
  camera.rotation.y = P.yaw; camera.rotation.x = P.pitch;
}

function die(cause) {
  P.dead = true; state = 'dead';
  $('deathCause').textContent = cause + ' — Jour ' + dayCount;
  document.exitPointerLock();
  el.death.classList.remove('hidden');
}
function respawn() {
  P.dead = false; state = 'playing';
  P.hp = 60; P.faim = 60; P.soif = 60; P.temp = 36.5; P.stam = 100; P.fat = 40;
  P.pos.set(0, terrainH(0, 0) + 0.1, 0); P.vy = 0;
  el.death.classList.add('hidden');
  $('game').requestPointerLock();
}

/* ---------------- IA : Écorchés & cerfs ---------------- */
function moveCreature(c, tx, tz, speed, dt) {
  const dx = tx - c.x, dz = tz - c.z;
  const d = Math.hypot(dx, dz);
  if (d < 0.1) return;
  c.x += dx / d * speed * dt;
  c.z += dz / d * speed * dt;
  c.mesh.rotation.y = Math.atan2(dx, dz);
  c.mesh.position.set(c.x, Math.max(terrainH(c.x, c.z), -0.6), c.z);
}

function updateCreatures(dt) {
  const daylight = clamp(Math.sin((dayTime - 0.25) * Math.PI * 2), 0, 1);
  const night = daylight < 0.15;
  const sprinting = keys.ShiftLeft || keys.ShiftRight;

  const maxE = night ? 7 : 2;
  if (enemies.length < maxE && Math.random() < dt * (night ? 0.5 : 0.1)) spawnEnemy();

  for (let i = enemies.length - 1; i >= 0; i--) {
    const e = enemies[i];
    const dP = Math.hypot(P.pos.x - e.x, P.pos.z - e.z);
    const detect = (night ? 30 : 17) + (sprinting ? 8 : 0);
    if (dP < detect) e.aggro = true;
    if (!night && dP > 70) e.aggro = false;
    if (e.aggro) {
      moveCreature(e, P.pos.x, P.pos.z, night ? 4.1 : 3.4, dt);
      e.atkCd -= dt;
      if (dP < 1.8 && e.atkCd <= 0 && !P.dead) {
        e.atkCd = 1.2;
        P.hp -= 9;
        S.hurt();
        el.dmg.style.opacity = 0.85;
        setTimeout(() => { el.dmg.style.opacity = 0; }, 250);
        if (P.hp <= 0) die('Un Écorché vous a déchiré.');
      }
    } else {
      e.wanderT -= dt;
      if (e.wanderT <= 0) {
        e.wanderT = 3 + Math.random() * 4;
        e.tx = e.x + (Math.random() - 0.5) * 24;
        e.tz = e.z + (Math.random() - 0.5) * 24;
      }
      moveCreature(e, e.tx, e.tz, 1.4, dt);
      if (daylight > 0.5 && dP > 60) { scene.remove(e.mesh); enemies.splice(i, 1); }
    }
  }

  for (let i = 0; i < deer.length; i++) {
    const d = deer[i];
    const dP = Math.hypot(P.pos.x - d.x, P.pos.z - d.z);
    if (dP < 11) { d.state = 'flee'; d.fleeT = 4; }
    if (d.state === 'flee') {
      d.fleeT -= dt;
      moveCreature(d, d.x + (d.x - P.pos.x), d.z + (d.z - P.pos.z), 6.4, dt);
      if (d.fleeT <= 0) d.state = 'wander';
    } else {
      d.cd -= dt;
      if (d.cd <= 0) {
        d.cd = 4 + Math.random() * 5;
        d.tx = d.x + (Math.random() - 0.5) * 30;
        d.tz = d.z + (Math.random() - 0.5) * 30;
      }
      moveCreature(d, d.tx, d.tz, 1.6, dt);
    }
  }
}

/* ---------------- Temps & météo ---------------- */
function updateEnvironment(dt) {
  if (!P.sleeping) {
    dayTime += dt / 480;
    if (dayTime >= 1) { dayTime -= 1; dayCount++; toast('Jour ' + dayCount); }
  }
  const daylight = clamp(Math.sin((dayTime - 0.25) * Math.PI * 2), 0, 1);
  const a = (dayTime - 0.25) * Math.PI * 2;
  sun.position.set(Math.cos(a) * 120, Math.sin(a) * 120 + 10, 40);
  sun.intensity = 0.15 + daylight * 0.85;
  hemi.intensity = 0.15 + daylight * 0.55;

  const dayC = new THREE.Color(0x87b5e0), nightC = new THREE.Color(0x0a0e1a), duskC = new THREE.Color(0xd88a4a);
  const sky = nightC.clone().lerp(dayC, daylight);
  const duskF = clamp(1 - Math.abs(daylight - 0.18) / 0.18, 0, 1) * 0.45;
  sky.lerp(duskC, duskF);
  if (weather !== 'clair') sky.lerp(new THREE.Color(0x5a6470), 0.5);
  scene.background.copy(sky);
  scene.fog.color.copy(sky);

  weatherTimer -= dt;
  if (weatherTimer <= 0) {
    const r = Math.random();
    weather = r < 0.55 ? 'clair' : (r < 0.85 ? 'pluie' : 'neige');
    weatherTimer = 100 + Math.random() * 140;
    if (weather === 'pluie') toast('La pluie se met à tomber…');
    if (weather === 'neige') toast('Il se met à neiger. Trouvez un abri ou un feu.');
  }
  rainPts.visible = weather === 'pluie';
  snowPts.visible = weather === 'neige';
  const fogFar = weather === 'clair' ? lerp(110, 260, daylight) : (weather === 'pluie' ? 90 : 65);
  scene.fog.far = lerp(scene.fog.far, fogFar, dt);
  scene.fog.near = weather === 'clair' ? 25 : 8;

  function fall(pts, speed, drift) {
    const arr = pts.geometry.attributes.position.array;
    for (let i = 0; i < arr.length; i += 3) {
      arr[i + 1] -= speed * dt;
      arr[i] += Math.sin(arr[i + 1] * 0.5 + i) * drift * dt;
      if (arr[i + 1] < camera.position.y - 12) {
        arr[i] = camera.position.x + (Math.random() - 0.5) * 70;
        arr[i + 1] = camera.position.y + 14 + Math.random() * 8;
        arr[i + 2] = camera.position.z + (Math.random() - 0.5) * 70;
      }
    }
    pts.geometry.attributes.position.needsUpdate = true;
  }
  if (rainPts.visible) fall(rainPts, 26, 0.5);
  if (snowPts.visible) fall(snowPts, 3.2, 1.4);

  const t = performance.now() / 1000;
  for (let i = 0; i < fires.length; i++) {
    const f = fires[i];
    f.light.intensity = 1.5 + Math.sin(t * 13 + f.x) * 0.3 + Math.random() * 0.1;
    f.flame.scale.y = 1 + Math.sin(t * 11 + f.z) * 0.15;
  }
  noteMeshes.forEach(nm => {
    if (nm.taken) return;
    nm.mesh.rotation.y += dt;
    nm.mesh.position.y = terrainH(nm.note.x, nm.note.z) + 1.1 + Math.sin(t * 2 + nm.note.id) * 0.12;
  });
  bushes.forEach(b => {
    if (b.used) {
      b.regrow -= dt;
      if (b.regrow <= 0) {
        b.used = false;
        const m = new THREE.Matrix4().compose(
          new THREE.Vector3(b.x, terrainH(b.x, b.z) + 0.4 * b.s, b.z),
          new THREE.Quaternion(), new THREE.Vector3(b.s, b.s * 0.75, b.s));
        bushMesh.setMatrixAt(b.i, m);
        bushMesh.instanceMatrix.needsUpdate = true;
      }
    }
  });
}

/* ---------------- HUD ---------------- */
function updateHUD() {
  el.b.hp.style.width = P.hp + '%';
  el.b.food.style.width = P.faim + '%';
  el.b.water.style.width = P.soif + '%';
  el.b.stam.style.width = P.stam + '%';
  el.b.fat.style.width = P.fat + '%';
  el.b.temp.style.width = clamp((P.temp - 28) / 12 * 100, 0, 100) + '%';
  el.b.temp.style.background = P.temp < 35 ? '#3d7bd8' : (P.temp > 38.5 ? '#d8543d' : '#7d6608');
  const hr = Math.floor(dayTime * 24), mn = Math.floor((dayTime * 24 - hr) * 60);
  el.clock.textContent = 'Jour ' + dayCount + ' — ' + String(hr).padStart(2, '0') + 'h' + String(mn).padStart(2, '0');
  el.weather.textContent = weather === 'clair' ? 'Dégagé' : (weather === 'pluie' ? 'Pluie' : 'Neige');
  el.docs.textContent = 'Documents : ' + notesTaken.length + '/7';
  el.weapon.textContent = 'Arme : ' + weaponStats().name + (inv.feu_camp ? '  •  Feu ×' + inv.feu_camp : '');
  const n = notesTaken.length;
  el.objective.textContent = n === 0 ? '▸ Explorez les environs du crash — documents 0/7'
    : (n < 7 ? '▸ Fouillez la ville, la forêt, le bunker — documents ' + n + '/7'
    : '▸ Activez le TERMINAL HELIX dans le bunker (nord)');
  if (!panelOpen && !P.sleeping && state === 'playing') {
    const t = nearestInteract();
    el.prompt.textContent = (t && t.label) ? '[E] ' + t.label : '';
  } else el.prompt.textContent = '';
}

/* ---------------- Sauvegarde ---------------- */
function saveGame() {
  const data = {
    pos: [P.pos.x, P.pos.y, P.pos.z], stats: [P.hp, P.faim, P.soif, P.temp, P.stam, P.fat],
    inv, dayTime, dayCount, weather, notesTaken, chopped: Array.from(choppedTrees),
    fires: fires.map(f => [f.x, f.z]),
  };
  try { localStorage.setItem('eclipse_save', JSON.stringify(data)); toast('Partie sauvegardée'); } catch (e) {}
}
function loadGame() {
  let raw = null;
  try { raw = localStorage.getItem('eclipse_save'); } catch (e) {}
  if (!raw) return false;
  try {
    const d = JSON.parse(raw);
    P.pos.set(d.pos[0], d.pos[1], d.pos[2]);
    P.hp = d.stats[0]; P.faim = d.stats[1]; P.soif = d.stats[2];
    P.temp = d.stats[3]; P.stam = d.stats[4]; P.fat = d.stats[5];
    inv = d.inv || {};
    dayTime = d.dayTime; dayCount = d.dayCount; weather = d.weather || 'clair';
    notesTaken = d.notesTaken || [];
    (d.chopped || []).forEach(i => {
      choppedTrees.add(i);
      if (trees[i]) trees[i].alive = false;
      const z = new THREE.Matrix4().makeScale(0.001, 0.001, 0.001);
      trunks.setMatrixAt(i, z); leaves1.setMatrixAt(i, z); leaves2.setMatrixAt(i, z);
    });
    trunks.instanceMatrix.needsUpdate = leaves1.instanceMatrix.needsUpdate = leaves2.instanceMatrix.needsUpdate = true;
    (d.fires || []).forEach(f => createFireAt(f[0], f[1]));
    noteMeshes.forEach(nm => {
      if (notesTaken.includes(nm.note.id)) { nm.taken = true; nm.mesh.visible = false; nm.glow.visible = false; }
    });
    return true;
  } catch (e) { return false; }
}

/* ---------------- Fin du jeu ---------------- */
function showVictory() {
  state = 'victory';
  document.exitPointerLock();
  $('endingText').innerHTML =
    "<p>Le terminal s'illumine. La voix de synthèse de HELIX résonne dans le bunker :</p>" +
    "<p><i>« Protocole ÉCLIPSE — phase finale. L'Hôte est un réseau. Il dort sous nos pieds depuis avant l'humanité. La Grande Rupture l'a réveillé : ce n'était pas un accident, c'était une porte. Vous portez en vous le dernier marqueur génétique compatible. En activant ce terminal, vous pouvez refermer la porte… ou l'ouvrir en grand. »</i></p>" +
    "<p>L'écran affiche deux touches. ROUGE : sceller le réseau à jamais, et avec lui l'électricité, la chaleur, le dernier espoir technologique de l'humanité. VERTE : communiquer. Vivre avec. Apprendre ce que l'Hôte sait.</p>" +
    "<p>Vous regardez vos mains, puis la forêt noire au-dehors. Quoi que vous choisissiez, plus rien ne sera pareil.</p>" +
    "<p style='text-align:center'><b>FIN DU PROTOTYPE — L'histoire continue…</b></p>";
  el.victory.classList.remove('hidden');
}

/* ---------------- Menu & boucle ---------------- */
function resetWorldState() {
  enemies.forEach(e => scene.remove(e.mesh)); enemies = [];
  deer.forEach(d => scene.remove(d.mesh)); deer = [];
  fires.forEach(f => scene.remove(f.mesh)); fires = [];
  choppedTrees.forEach(i => {
    if (!trees[i]) return;
    trees[i].alive = true;
    const m = treeMatrices[i];
    trunks.setMatrixAt(i, m);
    leaves1.setMatrixAt(i, m);
    leaves2.setMatrixAt(i, m);
  });
  trunks.instanceMatrix.needsUpdate = leaves1.instanceMatrix.needsUpdate = leaves2.instanceMatrix.needsUpdate = true;
  choppedTrees.clear();
  noteMeshes.forEach(nm => { nm.taken = false; nm.mesh.visible = true; nm.glow.visible = true; });
  notesTaken = [];
  inv = {};
  dayTime = 0.32; dayCount = 1; weather = 'clair'; weatherTimer = 120;
  P.hp = 100; P.faim = 85; P.soif = 80; P.temp = 37; P.stam = 100; P.fat = 10;
  P.dead = false; P.sleeping = false; P.vy = 0; P.yaw = 0; P.pitch = 0;
  P.pos.set(0, terrainH(0, 0) + 0.1, 0);
  spawnDeer();
}
function startGame(load) {
  el.menu.classList.add('hidden');
  el.death.classList.add('hidden');
  el.victory.classList.add('hidden');
  el.pause.classList.add('hidden');
  el.hud.classList.remove('hidden');
  paused = false;
  if (load) { if (!loadGame()) resetWorldState(); }
  else resetWorldState();
  state = 'playing';
  $('game').requestPointerLock();
  ac();
}
function toMenu() {
  state = 'menu'; paused = false;
  el.hud.classList.add('hidden');
  el.pause.classList.add('hidden');
  el.death.classList.add('hidden');
  el.victory.classList.add('hidden');
  el.menu.classList.remove('hidden');
  document.exitPointerLock();
  $('btnContinue').classList.toggle('hidden', !localStorage.getItem('eclipse_save'));
}

$('btnNew').onclick = () => startGame(false);
$('btnContinue').onclick = () => startGame(true);
$('btnResume').onclick = () => { paused = false; el.pause.classList.add('hidden'); $('game').requestPointerLock(); };
$('btnSave').onclick = () => saveGame();
$('btnQuit').onclick = () => toMenu();
$('btnRespawn').onclick = () => respawn();
$('btnDeathMenu').onclick = () => toMenu();
$('btnVictoryMenu').onclick = () => toMenu();

let autosaveT = 0;
function loop() {
  requestAnimationFrame(loop);
  const dt = Math.min(clock.getDelta(), 0.05);
  if (state === 'playing' && !paused && !panelOpen) {
    updatePlayer(dt);
    updateCreatures(dt);
    updateEnvironment(dt);
    autosaveT += dt;
    if (autosaveT > 60) { autosaveT = 0; saveGame(); }
  } else if (state !== 'menu') {
    updateEnvironment(dt * 0.2);
  }
  if (state !== 'menu') updateHUD();
  renderer.render(scene, camera);
}

/* ---------------- Boot ---------------- */
initThree();
P.pos = new THREE.Vector3(0, terrainH(0, 0) + 0.1, 0);
$('btnContinue').classList.toggle('hidden', !localStorage.getItem('eclipse_save'));
loop();
