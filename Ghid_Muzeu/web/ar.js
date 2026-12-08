// ar.js – Galerie AR pentru mașina mecanum (se încarcă din pagina ESP32, de pe serverul ghidului)
// Pune exponate 3D (tablouri înrămate) peste imaginea camerei; poziția mașinii se estimează din comenzile de mers.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';

const SRV = G.url;
const S = {                       // setări (se pot schimba din panou)
  dist: 0.65,     // cât de departe/rar se așază exponatele (1 = ca înainte)
  marime: 0.8,    // mărimea exponatelor 3D (mai mici: se văd mai bine întregi în imagine)
  pitch: 0, roll: 0,   // înclinarea telefonului, măsurată din podea (exponatele stau exact pe podeaua reală)
  vit: 0.45,      // m/s la viteză 100% (calibrează: cât merge mașina reală într-o secundă)
  rot: 1.6,       // rad/s la rotire maximă
  h: 0.18,        // înălțimea camerei de pe mașină (m)
  hfov: 66,       // unghi de vedere orizontal al camerei telefonului (grade)
  povesteste: true,
  ocluzie: true,   // exponatele se ascund după obiectele reale din fața lor
};
try { const c = JSON.parse(localStorage.getItem('arCal') || '{}'); if (!c.v2) delete c.marime; Object.assign(S, c); } catch (e) { }   // calibrarea salvată
const salveazaCal = () => { try { localStorage.setItem('arCal', JSON.stringify({ v2: 1, vit: S.vit, rot: S.rot, h: S.h, hfov: S.hfov, dist: S.dist, marime: S.marime, pitch: S.pitch, roll: S.roll })); } catch (e) { } };
const st = { pending: [], scan: null, urmar: true, on: false, x: 0, z: 0, yaw: 0, cmd: [0, 0, 0, 0], cmdT: 0, items: [], spus: {}, last: performance.now() };

// ---------- comenzile de mers (vin din pagină la 10 Hz) ----------
window.onDrive = (vy, vx, w, s) => { st.cmd = [vy, vx, w, s]; st.cmdT = performance.now(); };

// ---------- harta obstacolelor (celule de 10 cm, în coordonatele lumii AR) ----------
const CEL = 0.1, grila = new Map();          // "ix,iz" -> {o: văzut ocupat, l: văzut liber}
const cheie = (x, z) => Math.round(x / CEL) + ',' + Math.round(z / CEL);
function celula(x, z) { return grila.get(cheie(x, z)); }
function ocupat(x, z) { const c = celula(x, z); return !!c && c.o > 0 && c.o >= c.l; }
function liberVazut(x, z) { const c = celula(x, z); return !!c && c.l > c.o; }
function departeDeObstacole(x, z, r) {      // nimic ocupat pe o rază r în jur
  for (let dx = -r; dx <= r + 1e-6; dx += CEL) for (let dz = -r; dz <= r + 1e-6; dz += CEL)
    if (dx * dx + dz * dz <= r * r && ocupat(x + dx, z + dz)) return false;
  return true;
}
function inLume(px, pz, pose) {             // cameră (x dreapta, z înainte) -> lume
  const fx = -Math.sin(pose.yaw), fz = -Math.cos(pose.yaw), rx = Math.cos(pose.yaw), rz = -Math.sin(pose.yaw);
  return [pose.x + rx * px + fx * pz, pose.z + rz * px + fz * pz];
}
const opritaDe = () => performance.now() - st.cmdT;     // ms de la ultima comandă de mers
async function scaneaza(tacut, opt = {}) {          // opt.inMiscare: scanare din mers (poziția de la începutul cererii)
  if (!camTarget) { if (!tacut) arMsg('Camera nu e conectată — nu pot vedea obstacolele'); return false; }
  if (st.scan === 'nu') return false;
  const pose = { x: st.x, z: st.z, yaw: st.yaw };
  if (!tacut) arMsg('📡 Scanez camera…');
  try {
    const r = await fetch(`${SRV}/obstacole?cam=${encodeURIComponent(camTarget)}&hfov=${S.hfov}&h=${S.h}` + (opt.inMiscare ? '&cadre=1' : '&adancime=1'));
    const j = await r.json();
    if (r.status === 501) { st.scan = 'nu'; if (!tacut) arMsg('ℹ ' + j.eroare + ' — pun exponatele fără să țin cont de obstacole'); return false; }
    if (!r.ok) throw new Error(j.eroare || r.status);
    if (!opt.inMiscare && (Math.hypot(st.x - pose.x, st.z - pose.z) > 0.05 || Math.abs(st.yaw - pose.yaw) > 0.05)) { if (!tacut) arMsg('Mașina s-a mișcat în timpul scanării — ține-o pe loc și scanează din nou.'); return false; }
    const pune = (x, z, dO, dL) => { const k = cheie(x, z), c = grila.get(k) || { o: 0, l: 0 }; c.o = Math.min(8, c.o + dO); c.l = Math.min(8, c.l + dL); grila.set(k, c); };
    // „raze” de la cameră până la fiecare punct văzut: tot ce e pe drum e liber (șterge obstacolele care au plecat, ex. oameni)
    const vazute = new Set(), raza = (x, z) => {
      const d = Math.hypot(x - pose.x, z - pose.z), n = Math.floor((d - 0.15) / CEL);
      for (let i = 1; i < n; i++) { const f = i * CEL / d, k = cheie(pose.x + (x - pose.x) * f, pose.z + (z - pose.z) * f); if (vazute.has(k)) continue; vazute.add(k); const c = grila.get(k); if (c) { c.l = Math.min(8, c.l + 1); if (c.o > 0) c.o -= 1; } }
    };
    // locul unde stă mașina și zona oarbă chiar în fața camerei (~40 cm) sunt libere
    for (let dx = -0.35; dx <= 0.351; dx += CEL) for (let dz = -0.35; dz <= 0.351; dz += CEL) if (dx * dx + dz * dz <= 0.13) pune(pose.x + dx, pose.z + dz, 0, 1);
    for (let f = 0.3; f <= 0.5; f += CEL) for (let l = -0.2; l <= 0.201; l += CEL) { const [x, z] = inLume(l, f, pose); pune(x, z, 0, 1); }
    for (const [px, pz] of j.liber) { const [x, z] = inLume(px, pz, pose); pune(x, z, 0, 1); }
    for (const [px, pz] of j.obstacole) { const [x, z] = inLume(px, pz, pose); raza(x, z); }
    for (const [px, pz] of j.obstacole) { const [x, z] = inLume(px, pz, pose); pune(x, z, 2, 0); }
    st.ultimaScanare = performance.now();
    if (j.fata > 0) st.ultimaFata = j.fata;
    if (j.podea && !opt.inMiscare && Math.abs(j.pitch) < 0.6 && Math.abs(j.roll) < 0.4) {   // înclinarea reală a telefonului
      const k = st.inclMasurat ? 0.3 : 1; st.inclMasurat = true;
      S.pitch += (j.pitch - S.pitch) * k; S.roll += (j.roll - S.roll) * k; salveazaCal();
    }
    st.scan = 'da';
    if (j.adancime) setAdancime(j.adancime, pose);
    if (!tacut) arMsg(`📡 Văzut: ${j.obstacole.length} zone cu obstacole. Rotește mașina și scanează din nou ca să acoperi toată camera.`);
    return true;
  } catch (e) { if (!tacut) { arMsg('✗ Scanare: ' + e.message); await new Promise(r => setTimeout(r, 2500)); } return false; }
}
// locuri bune pentru exponate: podea văzută liberă, la ≥30 cm de obstacole, ≥70 cm între ele și de mașină
const DIST_EXP = 1.3;                          // distanța minimă între exponate (m)
const UNGHI_EXP = 0.4;                         // ~23°: exponatele nu stau unul în spatele altuia văzute din mașină
function locuri(n, ocupateDeja = [], langa = null, sep = Math.max(0.75, DIST_EXP * S.dist)) {
  const dir = (p) => Math.atan2(p[0] - st.x, p[1] - st.z);
  const separate = (p, q) => Math.abs(Math.atan2(Math.sin(dir(p) - dir(q)), Math.cos(dir(p) - dir(q)))) >= UNGHI_EXP * Math.min(1, 0.6 + 0.4 * S.dist);
  const cand = [];
  for (const [k, c] of grila) {
    if (!(c.l > c.o)) continue;
    const [ix, iz] = k.split(',').map(Number), x = ix * CEL, z = iz * CEL;
    const dm = Math.hypot(x - st.x, z - st.z); if (dm < Math.max(0.6, 0.9 * S.dist) || dm > Math.max(2.2, 4.5 * S.dist)) continue;
    if (!departeDeObstacole(x, z, 0.4)) continue;
    cand.push([x, z, departeDeObstacole(x, z, 0.8) ? 0.7 : 0]);   // bonus lângă perete/mobilă, ca într-un muzeu
  }
  const puse = [...ocupateDeja], rez = [];
  let ref = langa || [st.x, st.z];
  while (rez.length < n) {
    let best = null, bd = 1e9;
    for (const p of cand) {
      if (puse.some(q => Math.hypot(p[0] - q[0], p[1] - q[1]) < sep || (!langa && !separate(p, q)))) continue;
      const d = Math.hypot(p[0] - ref[0], p[1] - ref[1]);
      const cost = (rez.length || langa ? d : Math.abs(d - 1.8 * S.dist)) + p[2];         // primul: la ~1,8 m de mașină
      if (cost < bd) { bd = cost; best = p; }
    }
    if (!best) break;
    best = [best[0], best[1]]; rez.push(best); puse.push(best); if (!langa) ref = best;   // traseu: fiecare lângă precedentul
  }
  return rez;
}
function intoarceSpre(obj, x, z) { obj.rotation.y = Math.atan2(x - obj.position.x, z - obj.position.z); }

// ---------- three.js ----------
const wrap = document.getElementById('camwrap');
const canvas = document.createElement('canvas');
canvas.style.cssText = 'position:absolute;pointer-events:none;z-index:3;display:none';
wrap.appendChild(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
const scene = new THREE.Scene();
const cam = new THREE.PerspectiveCamera(50, 4 / 3, 0.02, 50);
scene.add(new THREE.HemisphereLight(0xffffff, 0x444444, 1.1));
const sun = new THREE.DirectionalLight(0xffffff, 0.8); sun.position.set(1, 3, 2); scene.add(sun);
const group = new THREE.Group(); scene.add(group);
// ---------- ascundere după obiectele reale (ocluzie din harta de adâncime a camerei) ----------
const occMat = new THREE.ShaderMaterial({
  glslVersion: THREE.GLSL3, colorWrite: false, depthWrite: true, depthTest: false,
  uniforms: { tDepth: { value: null }, near: { value: 0.02 }, far: { value: 50 }, bias: { value: 0.08 } },
  vertexShader: 'out vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: `in vec2 vUv; uniform sampler2D tDepth; uniform float near, far, bias;
    void main(){ float z = texture(tDepth, vec2(vUv.x, 1.0 - vUv.y)).r; if (z <= 0.05) discard; z += bias;
      float ndc = (far + near) / (far - near) - (2.0 * far * near) / ((far - near) * z);
      gl_FragDepth = clamp(ndc * 0.5 + 0.5, 0.0, 1.0); gl_FragColor = vec4(0.0); }`,
});
const occ = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), occMat);
occ.frustumCulled = false; occ.renderOrder = -1; occ.visible = false; scene.add(occ);
let occPose = null;
function setAdancime(url, pose) {
  const im = new Image();
  im.onload = () => {
    const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
    const g = c.getContext('2d'); g.drawImage(im, 0, 0);
    const px = g.getImageData(0, 0, c.width, c.height).data, z = new Float32Array(c.width * c.height);
    for (let i = 0; i < z.length; i++) z[i] = (px[i * 4] * 256 + px[i * 4 + 1]) / 1000;
    const tex = new THREE.DataTexture(z, c.width, c.height, THREE.RedFormat, THREE.FloatType);
    tex.minFilter = tex.magFilter = THREE.NearestFilter; tex.needsUpdate = true;
    if (occMat.uniforms.tDepth.value) occMat.uniforms.tDepth.value.dispose();
    occMat.uniforms.tDepth.value = tex; occPose = pose;
  };
  im.src = url;
}
function ocluzieValida() {                      // harta de adâncime e bună doar dacă mașina n-a mișcat de la scanare
  if (!occPose || !S.ocluzie || document.body.classList.contains('nocam')) return false;
  return Math.hypot(st.x - occPose.x, st.z - occPose.z) < 0.04 && Math.abs(st.yaw - occPose.yaw) < 0.035;
}
const loader = new THREE.TextureLoader(); loader.setCrossOrigin('anonymous');

function rectImagine() {          // unde e desenată efectiv imaginea camerei (object-fit: contain)
  const img = document.getElementById('cam'), W = wrap.clientWidth, H = wrap.clientHeight;
  if (!img || document.body.classList.contains('nocam') || !img.naturalWidth) return { x: 0, y: 0, w: W, h: H };
  const ar = img.naturalWidth / img.naturalHeight; let w = W, h = W / ar;
  if (h > H) { h = H; w = H * ar; }
  return { x: (W - w) / 2, y: (H - h) / 2, w, h };
}
function resize() {
  const r = rectImagine();
  Object.assign(canvas.style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' });
  renderer.setSize(r.w, r.h, false);
  cam.aspect = r.w / r.h;
  cam.fov = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(S.hfov) / 2) / cam.aspect) * 180 / Math.PI;
  cam.updateProjectionMatrix();
}

function eticheta(text) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 96;
  const g = c.getContext('2d'); g.fillStyle = 'rgba(0,0,0,.65)'; g.fillRect(0, 0, 512, 96);
  g.fillStyle = '#fff'; g.font = 'bold 34px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text.length > 30 ? text.slice(0, 29) + '…' : text, 256, 48);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.08), new THREE.MeshBasicMaterial({ map: t, transparent: true }));
}

function tablou(ex, H) {
  const g = new THREE.Group();
  const W0 = 0.42;
  const rama = new THREE.Mesh(new THREE.BoxGeometry(W0 + 0.05, W0 + 0.05, 0.03),
    new THREE.MeshStandardMaterial({ color: 0xb08d3c, metalness: 0.6, roughness: 0.35 }));
  const panza = new THREE.Mesh(new THREE.PlaneGeometry(W0, W0), new THREE.MeshStandardMaterial({ color: 0x333333 }));
  panza.position.z = 0.016; g.add(rama, panza);
  loader.load(SRV + '/img/' + encodeURIComponent(ex.id) + '.jpg', tex => {
    tex.colorSpace = THREE.SRGBColorSpace;
    const a = tex.image.width / tex.image.height, w = a >= 1 ? W0 : W0 * a, h = a >= 1 ? W0 / a : W0;
    panza.geometry.dispose(); panza.geometry = new THREE.PlaneGeometry(w, h);
    rama.geometry.dispose(); rama.geometry = new THREE.BoxGeometry(w + 0.05, h + 0.05, 0.03);
    panza.material = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 });
    lab.position.y = -h / 2 - 0.07;
  });
  const lab = eticheta(ex.titlu || ''); lab.position.set(0, -W0 / 2 - 0.07, 0.02); g.add(lab);
  // soclu (ca să pară că stă în cameră)
  const hs = Math.max(0.04, H - 0.25);              // de la podea până sub ramă
  const soclu = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, hs, 16),
    new THREE.MeshStandardMaterial({ color: 0xdddddd, roughness: 0.6 }));
  soclu.position.set(0, -H + hs / 2, -0.05); g.add(soclu);
  const umbra = new THREE.Mesh(new THREE.CircleGeometry(0.16, 24),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.25 }));
  umbra.rotation.x = -Math.PI / 2; umbra.position.set(0, -H + 0.002, 0); g.add(umbra);
  return g;
}

function statuie(ex, nr) {
  // statuie „decupată” (fără fundal) pe soclu de piatră; se rotește mereu spre cameră, ca o siluetă 3D
  const g = new THREE.Group(), H = 0.5;
  const soclu = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.12, 0.2),
    new THREE.MeshStandardMaterial({ color: 0x9a9488, roughness: 0.9 }));
  soclu.position.y = 0.06; g.add(soclu);
  const placa = eticheta((nr ? nr + '. ' : '') + (ex.titlu || '')); placa.position.set(0, 0.06, 0.102); placa.scale.set(0.45, 0.6, 1); g.add(placa);
  const fig = new THREE.Group(); fig.position.y = 0.12; g.add(fig);
  const umbra = new THREE.Mesh(new THREE.CircleGeometry(0.2, 24), new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.3 }));
  umbra.rotation.x = -Math.PI / 2; umbra.position.y = 0.002; g.add(umbra);
  const pune = (tex, alpha) => {
    tex.colorSpace = THREE.SRGBColorSpace;
    const a = tex.image.width / tex.image.height, h = H, w = H * a;
    // 3 straturi foarte apropiate dau un pic de volum când te miști pe lângă ea
    for (const dz of [-0.006, 0, 0.006]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({
        map: tex, transparent: alpha, alphaTest: alpha ? 0.4 : 0, side: THREE.DoubleSide, roughness: 0.7,
        color: dz ? 0xbbbbbb : 0xffffff }));
      m.position.set(0, h / 2, dz); fig.add(m);
    }
  };
  loader.load(SRV + '/cut/' + encodeURIComponent(ex.id) + '.png', t => pune(t, true),
    undefined, () => loader.load(SRV + '/img/' + encodeURIComponent(ex.id) + '.jpg', t => pune(t, false)));
  g.userData.billboard = fig;
  return g;
}

function panou(ex, H, nr) {
  // biserici / mănăstiri: panou mare, ca o fereastră spre obiectiv
  const t = tablou({ ...ex, titlu: (nr ? nr + '. ' : '') + ex.titlu }, H);
  t.scale.set(1.25, 1.25, 1.25);
  return t;
}

async function alege(sursa, n) {
  const j = async p => (await fetch(SRV + p, { cache: 'no-store' })).json();
  let lst = [];
  if ((sursa === 'fav' || sursa === 'vazute') && U.name) {
    const p = await j('/profil?nume=' + encodeURIComponent(U.name));
    const ids = sursa === 'fav' ? p.favorite : [...new Set(p.istoric.map(h => h.id).filter(Boolean))];
    for (const id of ids.slice(0, n)) { try { lst.push(await j('/exponat?id=' + encodeURIComponent(id))); } catch (e) { } }
  } else {
    if (sursa === 'bucovina') {
      const r = await j('/exponate?limit=100&regiune=Bucovina');
      const st_ = r.items.filter(e => e.tip3d === 'statuie'), alt = r.items.filter(e => e.tip3d !== 'statuie');
      st_.sort(() => Math.random() - 0.5); alt.sort(() => Math.random() - 0.5);
      // alternează statui cu biserici/mănăstiri, ca turul să fie variat
      while (lst.length < n && (st_.length || alt.length)) {
        if (st_.length && (lst.length % 2 === 0 || !alt.length)) lst.push(st_.shift()); else lst.push(alt.shift());
      }
      if (!lst.length) throw new Error('Nu am exponate din Bucovina în bază (rulează 7_tur_bucovina.bat)');
    } else {
      const q = sursa === 'ro' ? '&q=rom%C3%A2nia' : '';
      const r = await j('/exponate?limit=100' + q + '&page=' + (1 + Math.floor(Math.random() * 3)));
      lst = r.items.sort(() => Math.random() - 0.5).slice(0, n);
    }
  }
  return lst;
}

async function genereaza(lstExt) {
  const n = +document.getElementById('arN').value, sursa = document.getElementById('arSrc').value;
  const tur = sursa === 'bucovina' || Array.isArray(lstExt);
  arMsg('Pregătesc galeria…');
  let lst = [];
  if (Array.isArray(lstExt)) lst = lstExt.slice();
  else try { lst = await alege(sursa, n); } catch (e) { arMsg('✗ ' + e.message); return; }
  if (!lst.length) { arMsg(sursa === 'fav' ? 'Nu ai favorite (sau alege un profil).' : 'Nu am găsit exponate.'); return; }
  while (group.children.length) group.remove(group.children[0]);
  st.items = []; st.spus = {}; st.pending = [];
  if (!grila.size) reset();                      // cu hartă: păstrăm poziția, ca obstacolele să rămână aliniate
  if (st.scan !== 'nu' && !grila.size) {
    const ok = await scaneaza();
    if (!ok && st.scan !== 'nu') { arMsg('✗ Nu am putut scana camera (vezi mesajul de mai sus / fereastra serverului). Apasă 📡 și apoi Generează din nou.'); return; }
  }
  const pozitii = grila.size ? locuri(lst.length) : [];
  const dupaObstacole = grila.size > 0;           // avem hartă: punem doar unde e loc, restul mai târziu
  if (dupaObstacole) {                         // doar câte încap acum; restul apar când camera vede loc liber
    lst.forEach((ex, i) => { const nr = tur ? i + 1 : 0; if (pozitii[i]) pune(ex, nr, pozitii[i], [st.x, st.z]); else st.pending.push({ ex, nr }); });
    arMsg(st.pending.length ? `${st.items.length} exponate așezate; ${st.pending.length} apar când văd loc liber — rotește mașina sau mergi mai încolo.`
                            : `${lst.length} exponate așezate în zonele libere, la cel puțin ${DIST_EXP} m unul de altul.`);
    return;
  }
  // fără hartă de obstacole: coridor în fața mașinii, cu distanță mare între exponate
  lst.forEach((ex, i) => {
    const stg = i % 2 === 0, rand = Math.floor(i / 2), nr = tur ? i + 1 : 0;
    const x = (stg ? -0.75 : 0.75) * (ex.tip3d === 'cladire' ? 1.3 : 1), z = -(1.1 * S.dist + rand * Math.max(0.75, DIST_EXP * S.dist));
    const it = pune(ex, nr, [x, z], null);
    if (!it.obj.userData.billboard) it.obj.rotation.y = stg ? Math.PI / 2 - 0.35 : -Math.PI / 2 + 0.35;   // ușor întoarse spre culoar
  });
  arMsg(tur ? `Turul Bucovinei: ${lst.length} opriri (${lst.filter(e => e.tip3d === 'statuie').length} statui). Mergi în ordinea numerelor!`
            : lst.length + ' exponate puse în galerie. Condu mașina printre ele!');
}

// creează exponatul 3D la (x, z), cu fața spre punctul „spre” (dacă e dat)
function pune(ex, nr, [x, z], spre) {
  const H = S.h + 0.12;
  let t;
  if (ex.tip3d === 'statuie') { t = statuie(ex, nr); t.position.set(x, 0, z); }
  else {
    t = ex.tip3d === 'cladire' ? panou(ex, H + 0.15, nr) : tablou(nr ? { ...ex, titlu: nr + '. ' + ex.titlu } : ex, H);
    t.position.set(x, ex.tip3d === 'cladire' ? H + 0.15 : H, z);
    if (spre) intoarceSpre(t, spre[0], spre[1]);
  }
  t.scale.multiplyScalar(S.marime); t.position.y *= S.marime;     // mai mare, dar tot pe podea
  group.add(t);
  const it = { ex, obj: t, x, z, nr };
  st.items.push(it);
  return it;
}
// exponatele care nu aveau loc: le punem acum, dacă scanarea a descoperit podea liberă
function plaseazaAmanate() {
  if (!st.pending.length) return 0;
  const pts = locuri(st.pending.length, st.items.map(o => [o.x, o.z]));
  let k = 0;
  for (const p of pts) {
    const { ex, nr } = st.pending.shift();
    const last = st.items[st.items.length - 1];
    pune(ex, nr, p, [st.x, st.z]); k++;
  }
  if (k) arMsg(`✨ Au apărut încă ${k} exponate` + (st.pending.length ? `; mai așteaptă ${st.pending.length}.` : '. Galeria e completă!'));
  return k;
}

function reset() { st.x = 0; st.z = 0; st.yaw = 0; GY.off = null; }
function resetHarta() { grila.clear(); reset(); }

// exponatele peste care a apărut un obstacol nou se mută în cel mai apropiat loc liber
function reaseaza() {
  let mutate = 0;
  for (const it of st.items) {
    if (departeDeObstacole(it.x, it.z, 0.2)) continue;
    const alte = st.items.filter(o => o !== it).map(o => [o.x, o.z]);
    const [p] = locuri(1, alte, [it.x, it.z]);
    if (!p) continue;
    it.x = p[0]; it.z = p[1]; it.obj.position.x = p[0]; it.obj.position.z = p[1];
    if (!it.obj.userData.billboard) intoarceSpre(it.obj, st.x, st.z);
    mutate++;
  }
  if (mutate) arMsg(`↔ Am mutat ${mutate} exponat(e): era un obstacol în locul lor.`);
}
setInterval(async () => {                         // actualizare continuă când mașina stă pe loc
  if (!st.on || !st.urmar || st.scan === 'nu' || st.scanning || opritaDe() < 1200) return;
  st.scanning = true;
  try { if (await scaneaza(true)) { if (st.items.length) reaseaza(); plaseazaAmanate(); } } finally { st.scanning = false; }
}, 3000);

// „Ce e asta?” în AR -> povestește despre exponatul 3D din fața camerei
function vizat() {
  let best = null, bs = 1e9;
  for (const it of st.items) {
    const dx = it.x - st.x, dz = it.z - st.z, d = Math.hypot(dx, dz);
    const u = Math.atan2(-dx, -dz) - st.yaw, a = Math.abs(Math.atan2(Math.sin(u), Math.cos(u)));
    if (d > 5 || a > THREE.MathUtils.degToRad(S.hfov) / 2) continue;      // nu e în imagine
    const scor = a * 2 + d * 0.4;                                          // cât de central și de aproape
    if (scor < bs) { bs = scor; best = it; }
  }
  return best;
}
// Cât timp Galeria AR e pornită, ghidul vorbește DOAR despre exponatele AR:
// înlocuim ask() al paginii (folosit de butonul „Ce e asta?”, comanda vocală, modul automat și mersul singur)
const TUR = { asteapta: 0, cautari: 0, activ: false, esecuri: {} };
const askPagina = window.ask;
window.ask = function (id, scor) {
  if (!st.on || !st.items.length) return askPagina(id, scor);
  if (id) {                                                     // e un exponat AR? atunci da
    const it = st.items.find(o => o.ex.id === id);
    if (it) { st.spus[id] = 1; TUR.ultimAR = id; return askPagina(id, scor ?? 1); }
    if (G.lastId === id) G.lastId = TUR.ultimAR || null;       // modul automat al paginii a setat un exponat real: revenim
    return;                                                     // exponat real recunoscut de cameră: îl ignorăm în AR
  }
  const it = vizat();
  if (it) { arMsg('🎧 ' + (it.nr ? it.nr + '. ' : '') + it.ex.titlu); st.spus[it.ex.id] = 1; TUR.ultimAR = it.ex.id; return askPagina(it.ex.id, 1); }
  arMsg('Niciun exponat AR în imagine — întoarce mașina spre unul din galerie.');
  gStat('Niciun exponat AR în fața camerei', '#e9b44c');
};

// „Pornește turul” în AR: Mecu merge singur, pe rând, la exponatele AR și le povestește
async function rotesteSiScaneaza() {
  window.unStop(); window.autoCmd = { vy: 0, vx: 0, w: 0.6 };
  await new Promise(r => setTimeout(r, Math.max(400, Math.min(3000, 1.0 / Math.max(0.1, S.rot * 0.6 * (+document.getElementById('spd').value / 100)) * 1000))));
  window.autoCmd = { vy: 0, vx: 0, w: 0 }; await new Promise(r => setTimeout(r, 700)); window.autoCmd = null;
  if (await scaneaza(true)) plaseazaAmanate();
}
setInterval(async () => {
  const gA = document.getElementById('gAuto');
  if (!st.on || !gA.checked || !st.items.length) { TUR.activ = false; TUR.cautari = 0; return; }
  if (!TUR.activ) { TUR.activ = true; TUR.asteapta = 0; arMsg('🚶 Tur automat în galeria AR'); }
  if ((window.NAV && NAV.on) || TUR.ocupat) return;
  if (G.speaking || G.busy) { TUR.asteapta = Date.now(); return; }
  if (Date.now() - TUR.asteapta < 2500) return;                 // o mică pauză după fiecare poveste
  TUR.ocupat = true;
  try {
    const rest = st.items.filter(it => !st.spus[it.ex.id]);
    if (rest.length) {
      TUR.cautari = 0;
      const nav = await navLoad();
      await nav.next();
      if (nav.intrerupt) {                                      // ai preluat controlul sau ai apăsat STOP: oprim turul
        gA.checked = false; gA.dispatchEvent(new Event('change')); arMsg('Tur oprit (control manual)'); return;
      }
      const t = nav.tinta;
      if (t && !st.spus[t.ex.id]) {                             // n-a ajuns (drum blocat): după 2 încercări îl sărim
        TUR.esecuri[t.ex.id] = (TUR.esecuri[t.ex.id] || 0) + 1;
        if (TUR.esecuri[t.ex.id] >= 2) { st.spus[t.ex.id] = 1; arMsg('Sar peste ' + t.ex.titlu + ' (nu găsesc drum)'); }
      }
      return;
    }
    if (st.pending.length && TUR.cautari < 6) {                  // mai sunt exponate fără loc: ne rotim și căutăm
      TUR.cautari++; arMsg(`🔄 Caut loc pentru încă ${st.pending.length} exponate… (${TUR.cautari}/6)`);
      await rotesteSiScaneaza(); return;
    }
    gA.checked = false; gA.dispatchEvent(new Event('change'));
    const vazute = st.items.filter(it => st.spus[it.ex.id]).map(it => it.ex.id);
    fetch(`${SRV}/stat/tur?fel=ar&user=${encodeURIComponent((typeof U !== 'undefined' && U.name) || '')}`).catch(() => { });
    arMsg('✅ Tur încheiat');
    if (window.quizFinal && vazute.length >= 2) window.quizFinal(vazute, true);
    else present(gLang.value === 'en' ? 'That was the whole gallery. Thank you for the tour!' : 'Acestea au fost toate exponatele din galerie. Mulțumesc pentru tur!');
  } catch (e) { gStat('✗ ' + e.message, '#e66'); }
  finally { TUR.ocupat = false; }
}, 1000);

// ---------- giroscopul telefonului de pe mașină (prin serverul ghidului, din IP Webcam) ----------
const GY = { ok: false, yaw: 0, off: null, t: 0, err: '', busy: false };
setInterval(async () => {
  if (!(st.on || st.fundal) || !camTarget || GY.busy) return;
  GY.busy = true;
  try {
    const j = await (await fetch(`${SRV}/giro?cam=${encodeURIComponent(camTarget)}`)).json();
    if (j.ok) { if (GY.off === null) GY.off = st.yaw - j.yaw; GY.yaw = j.yaw; GY.t = performance.now(); }
    else GY.off = null;
    GY.ok = j.ok; GY.err = j.eroare || '';
  } catch (e) { GY.ok = false; GY.err = 'serverul ghid nu răspunde'; }
  finally { GY.busy = false; }
  const el = document.getElementById('arGiro');
  if (el) { el.textContent = GY.ok ? '🧭 Giroscop: activ (rotiri exacte)' : '🧭 Giroscop: inactiv — ' + GY.err; el.style.color = GY.ok ? '#7c7' : '#e9b44c'; }
}, 100);

function pas(dt) {
  const fresh = performance.now() - st.cmdT < 400;
  if (fresh) {
    const [vy, vx, w, s] = st.cmd, v = S.vit * s;
    const fx = -Math.sin(st.yaw), fz = -Math.cos(st.yaw);       // înainte
    const rx = Math.cos(st.yaw), rz = -Math.sin(st.yaw);        // dreapta
    st.x += (fx * vy + rx * vx) * v * dt;
    st.z += (fz * vy + rz * vx) * v * dt;
    st.yaw -= w * S.rot * dt * s;                               // w>0 = rotire spre dreapta
  }
  if (GY.ok && GY.off !== null && performance.now() - GY.t < 600) st.yaw = GY.off + GY.yaw;   // giroscopul are prioritate
  cam.position.set(st.x, S.h, st.z);
  cam.rotation.set(-S.pitch, st.yaw, -S.roll, 'YXZ');      // aceeași înclinare ca telefonul real
  for (const it of st.items) {                     // statuile se întorc spre mașină
    const bb = it.obj.userData.billboard;
    if (bb) bb.rotation.y = Math.atan2(st.x - it.obj.position.x, st.z - it.obj.position.z);
  }
  // apropiere de un exponat -> povestește
  if (S.povesteste && !G.speaking && !G.busy) {
    for (const it of st.items) {
      const dx = it.x - st.x, dz = it.z - st.z, d = Math.hypot(dx, dz);
      const unghi = Math.atan2(-dx, -dz) - st.yaw;
      const a = Math.abs(Math.atan2(Math.sin(unghi), Math.cos(unghi)));
      if (d < 0.5 && a < 0.6 && !st.spus[it.ex.id]) {
        st.spus[it.ex.id] = 1; arMsg('Aproape de: ' + it.ex.titlu); ask(it.ex.id, 1); break;
      }
    }
  }
}

function harta() {
  const c = document.getElementById('arMap'); if (!c) return;
  const g = c.getContext('2d'), W = c.width, H = c.height, k = 70;
  g.fillStyle = '#111'; g.fillRect(0, 0, W, H);
  const cx = W / 2 - st.x * k, cz = H * 0.75 - st.z * k;
  for (const [kk, c] of grila) {
    const [ix, iz] = kk.split(',').map(Number);
    g.fillStyle = c.o > 0 && c.o >= c.l ? '#c0392b' : '#22303a';
    g.fillRect(cx + ix * CEL * k - 3.5, cz + iz * CEL * k - 3.5, 7, 7);
  }
  for (const it of st.items) {
    g.fillStyle = st.spus[it.ex.id] ? '#7c7' : (it.ex.tip3d === 'statuie' ? '#ccc' : '#d4af37');
    const px = cx + it.x * k, pz = cz + it.z * k;
    if (it.ex.tip3d === 'statuie') { g.beginPath(); g.arc(px, pz, 5, 0, 7); g.fill(); } else g.fillRect(px - 4, pz - 4, 8, 8);
    if (it.nr) { g.fillStyle = '#fff'; g.font = '10px system-ui'; g.fillText(it.nr, px + 6, pz + 3); }
  }
  if (st.pending.length) { g.fillStyle = '#f6c343'; g.font = '11px system-ui'; g.fillText(`+${st.pending.length} în așteptare`, 6, 14); }
  g.save(); g.translate(W / 2, H * 0.75); g.rotate(-st.yaw);
  g.fillStyle = '#4a90e2'; g.beginPath(); g.moveTo(0, -9); g.lineTo(6, 6); g.lineTo(-6, 6); g.closePath(); g.fill();
  g.restore();
}

function loop(t) {
  const dt = Math.min(0.1, (t - st.last) / 1000); st.last = t;
  if (!st.on && st.fundal) pas(dt);                  // mod „în fundal”: harta și poziția merg și cu galeria închisă
  if (st.on) { pas(dt); occ.visible = ocluzieValida(); occMat.uniforms.near.value = cam.near; occMat.uniforms.far.value = cam.far; renderer.render(scene, cam); harta(); }
  requestAnimationFrame(loop);
}

// ---------- panou ----------
const css = document.createElement('style');
css.textContent = 'body.aron.nocam #camwrap{flex:1 1 auto;min-height:320px;background:radial-gradient(#1b2030,#07080c)} body.aron.nocam #nocam{display:none!important}';
document.head.appendChild(css);
const panel = document.createElement('div');
panel.style.cssText = 'position:fixed;left:8px;top:200px;z-index:8;background:#16181ef2;border:1px solid #444;border-radius:12px;padding:10px;width:260px;font-size:13px;color:#eee;display:none';
panel.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center"><b>🕶 Galerie AR</b><button id="arX" style="background:#333;color:#eee;border:1px solid #555;border-radius:6px">✕</button></div>
<div style="margin:6px 0">Exponate: <select id="arN">${[3, 4, 6, 8, 10, 12].map(n => `<option ${n == 6 ? 'selected' : ''}>${n}</option>`).join('')}</select>
 din <select id="arSrc"><option value="bucovina">🏰 Tur Bucovina (cu statui)</option><option value="toate">toată baza</option><option value="ro">România</option><option value="fav">favoritele mele</option><option value="vazute">văzute de mine</option></select></div>
<div style="display:grid;grid-template-columns:auto 1fr auto;gap:4px 6px;align-items:center;margin:4px 0 6px;font-size:12px">
 Distanță <input id="arD" type="range" min="0.4" max="1.5" step="0.05" value="${S.dist}"> <span id="arDv">${S.dist}</span>
 Mărime <input id="arM" type="range" min="0.4" max="2" step="0.05" value="${S.marime}"> <span id="arMv">${S.marime}</span>
</div>
<button id="arGen" style="width:100%;background:#6a3dc9;color:#fff;border:none;border-radius:8px;padding:8px;font-weight:bold">Generează galeria 3D</button>
<div style="font-size:11px;color:#aaa;margin-top:4px">Pe hartă: roșu = obstacol, gri = podea liberă văzută</div>
<canvas id="arMap" width="240" height="150" style="margin-top:8px;border-radius:8px;width:100%"></canvas>
<div style="display:flex;gap:6px;margin-top:6px"><button id="arScan" style="flex:1;background:#1f6f5c;color:#fff;border:none;border-radius:6px;padding:5px">📡 Scanează camera</button>
<button id="arReset" style="flex:1;background:#333;color:#eee;border:1px solid #555;border-radius:6px;padding:5px">↺ Mașina la start</button></div>
<div style="display:grid;gap:3px;margin-top:6px"><label><input type="checkbox" id="arUrm" checked> ocolește obstacole noi</label><label><input type="checkbox" id="arOcl" checked> ascunde exponatele după obiecte reale</label>
<label><input type="checkbox" id="arTalk" checked> povestește la apropiere</label></div>
<details style="margin-top:6px"><summary>Calibrare</summary>
 Viteză reală la 100%: <input id="arV" type="range" min="0.1" max="1.5" step="0.05" value="${S.vit}"> <span id="arVv">${S.vit}</span> m/s<br>
 Rotire: <input id="arR" type="range" min="0.5" max="4" step="0.1" value="${S.rot}"> <span id="arRv">${S.rot}</span> rad/s<br>
 Înălțime cameră: <input id="arH" type="range" min="0.05" max="0.5" step="0.01" value="${S.h}"> <span id="arHv">${S.h}</span> m<br>
 Unghi cameră: <input id="arF" type="range" min="40" max="100" step="1" value="${S.hfov}"> <span id="arFv">${S.hfov}</span>°<br>
 <button id="arCal" style="width:100%;margin-top:6px;background:#a8222f;color:#fff;border:none;border-radius:6px;padding:7px;font-weight:bold">🎯 Auto-calibrare (rotire + viteză)</button>
 <div style="font-size:11px;color:#aaa;margin-top:3px">Pune mașina pe podea, cu fața la un perete sau obiect aflat la 1–3 m și cu ~1 m liber în față. Măsoară întâi înălțimea camerei.</div>
</details>
<div id="arGiro" style="margin-top:4px;font-size:11px;color:#aaa">🧭 Giroscop: se conectează…</div>
<div id="arMsg" style="margin-top:6px;color:#9cf;min-height:16px"></div>`;
document.body.appendChild(panel);
const arMsg = t => { document.getElementById('arMsg').textContent = t; };
document.getElementById('arGen').onclick = () => genereaza();
document.getElementById('arReset').onclick = () => { resetHarta(); arMsg('Mașina la start; harta obstacolelor ștearsă. Apasă 📡 și apoi Generează.'); };
document.getElementById('arScan').onclick = async () => { const n = st.items.length; if (await scaneaza()) { if (n) reaseaza(); plaseazaAmanate(); } };
document.getElementById('arUrm').onchange = e => { st.urmar = e.target.checked; };
document.getElementById('arOcl').onchange = e => { S.ocluzie = e.target.checked; };
document.getElementById('arX').onclick = () => window.AR.toggle(false);
document.getElementById('arTalk').onchange = e => { S.povesteste = e.target.checked; };
[['arV', 'vit'], ['arR', 'rot'], ['arH', 'h'], ['arF', 'hfov'], ['arD', 'dist'], ['arM', 'marime']].forEach(([id, k]) => {
  const el = document.getElementById(id);
  el.oninput = () => { S[k] = +el.value; document.getElementById(id + 'v').textContent = el.value; resize(); salveazaCal(); if (k === 'dist' || k === 'marime') arMsg('Apasă „Generează galeria 3D” ca să se aplice.'); };
});
function arataCal() {
  for (const [id, k] of [['arV', 'vit'], ['arR', 'rot'], ['arH', 'h'], ['arF', 'hfov'], ['arD', 'dist'], ['arM', 'marime']]) {
    const v = Math.round(S[k] * 100) / 100; document.getElementById(id).value = v; document.getElementById(id + 'v').textContent = v;
  }
}
// ---------- auto-calibrare: o tură completă pe loc (cu camera) + un pas înainte (cu adâncimea) ----------
const asteapta = ms => new Promise(r => setTimeout(r, ms));
async function calibreaza() {
  if (!camTarget) { arMsg('✗ Fără cameră nu pot calibra'); return; }
  if (window.NAV && NAV.on) NAV.stop();
  const btn = document.getElementById('arCal'); btn.disabled = true; st.scanning = true;
  const sp = +document.getElementById('spd').value / 100, W = 0.6, VY = 0.6;
  const cam = encodeURIComponent(camTarget);
  const opreste = async () => { window.autoCmd = { vy: 0, vx: 0, w: 0 }; await asteapta(500); window.autoCmd = null; };
  try {
    // 1) ROTIRE: memorez imaginea de start, mă rotesc și cronometrez până o revăd
    arMsg('🎯 1/2 Rotire: mă învârt o dată pe loc…');
    let r = await fetch(`${SRV}/calib/ref?cam=${cam}`); if (!r.ok) throw new Error((await r.json()).eroare || 'referința');
    window.unStop(); const t0 = performance.now(); window.autoCmd = { vy: 0, vx: 0, w: W };
    const pts = []; let armat = false, minS = 1, varf = null;
    const Texp = 2 * Math.PI / Math.max(0.2, S.rot * W * sp);              // cât ar dura după calibrarea actuală
    while (performance.now() - t0 < 30000) {
      const ta = performance.now();
      const j = await (await fetch(`${SRV}/calib/sim?cam=${cam}`)).json();
      const t = ((ta + performance.now()) / 2 - t0) / 1000, sv = j.sim ?? 0;
      pts.push([t, sv]); minS = Math.min(minS, sv);
      if (!armat && t > 1.2 && sv < 0.3) armat = true;                       // s-a rotit destul cât imaginea să fie alta
      if (armat && sv > 0.45 && t > 0.4 * Texp) {                                               // revenim spre imaginea de start
        const n = pts.length;
        if (n >= 3 && pts[n - 1][1] < pts[n - 2][1] && pts[n - 2][1] >= pts[n - 3][1]) { varf = n - 2; break; }
      }
    }
    await opreste();
    if (varf === null) throw new Error(armat ? 'nu am recunoscut punctul de start după o tură (încearcă într-un loc cu mai multe detalii)' : 'imaginea nu s-a schimbat la rotire — mașina s-a rotit?');
    const [a, b, c] = [pts[varf - 1], pts[varf], pts[varf + 1]];            // vârful exact: parabolă prin 3 puncte
    const den = (a[1] - 2 * b[1] + c[1]);
    const tv = Math.abs(den) > 1e-6 ? b[0] + 0.5 * (b[0] - a[0]) * (a[1] - c[1]) / den : b[0];
    const rot = (2 * Math.PI / tv) / (W * sp);
    if (!(rot > 0.3 && rot < 8)) throw new Error('rezultat ciudat la rotire (' + rot.toFixed(2) + ')');
    S.rot = rot; arataCal(); salveazaCal();
    arMsg(`✓ Rotire: o tură în ${tv.toFixed(1)} s → ${rot.toFixed(2)} rad/s. 2/2 Viteză: măsor distanța în față…`);
    await asteapta(800);
    // 2) VITEZĂ: distanța până la peretele din față, înainte și după un pas
    const fata = async () => { const j = await (await fetch(`${SRV}/obstacole?cam=${cam}&hfov=${S.hfov}&h=${S.h}&cadre=3`)).json(); if (j.eroare) throw new Error(j.eroare); return j.fata; };
    const d0 = await fata();
    if (!(d0 > 0.9 && d0 < 4)) throw new Error(`în față văd ${d0?.toFixed?.(2)} m; pune mașina cu fața la un perete aflat la 1–3 m`);
    const T = Math.min(1.5, (d0 - 0.6) / Math.max(0.1, S.vit * VY * sp));      // nu mă apropii sub 60 cm
    window.unStop(); window.autoCmd = { vy: VY, vx: 0, w: 0 }; await asteapta(T * 1000); await opreste(); await asteapta(600);
    const d1 = await fata();
    const vit = (d0 - d1) / (T * VY * sp);
    if (!(vit > 0.05 && vit < 2.5)) throw new Error(`rezultat ciudat la viteză (${(d0 - d1).toFixed(2)} m în ${T.toFixed(1)} s)`);
    S.vit = vit; arataCal(); salveazaCal();
    arMsg(`✅ Calibrat: rotire ${S.rot.toFixed(2)} rad/s, viteză ${S.vit.toFixed(2)} m/s (la 100%). Salvat — apasă ↺ și scanează din nou.`);
  } catch (e) { await opreste(); arMsg('✗ Calibrare: ' + e.message); }
  finally { btn.disabled = false; st.scanning = false; }
}
document.getElementById('arCal').onclick = calibreaza;
window.addEventListener('resize', resize);
setInterval(resize, 1500);                       // camera se poate conecta mai târziu

window.AR = {
  // folosit de nav.js (mers singur la exponate)
  st, S, grila, CEL, plaseazaAmanate, cheie, fundal(on) { st.fundal = !!on; }, genereazaLista: lst => genereaza(lst), ocupat, departeDeObstacole, scaneaza, vizat, msg: t => arMsg(t),
  get on() { return st.on; },
  toggle(on) {
    st.on = on === undefined ? !st.on : on;
    panel.style.display = canvas.style.display = st.on ? 'block' : 'none';
    document.body.classList.toggle('aron', st.on);
    const qb = document.querySelector('header') || document.getElementById('qbar');
    if (qb) panel.style.top = Math.round(qb.getBoundingClientRect().bottom + 8) + 'px';
    if (st.on) { resize(); if (!st.items.length && !window.AR_FARA_AUTOGEN) genereaza(); }
  }
};
requestAnimationFrame(loop);
if (window.AR_ASCUNS) { st.fundal = true; window.AR_ASCUNS = false; }      // încărcat de turul automat: fără să deschid galeria
else { window.AR.toggle(true); gStat('Galerie AR pornită: condu mașina din pagină (tastatură / butoane / joystick)', '#c9a6ff'); }
