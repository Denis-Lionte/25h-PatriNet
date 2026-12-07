// ar.js – Galerie AR pentru mașina mecanum (se încarcă din pagina ESP32, de pe serverul ghidului)
// Pune exponate 3D (tablouri înrămate) peste imaginea camerei; poziția mașinii se estimează din comenzile de mers.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';

const SRV = G.url;
const S = {                       // setări (se pot schimba din panou)
  vit: 0.45,      // m/s la viteză 100% (calibrează: cât merge mașina reală într-o secundă)
  rot: 1.6,       // rad/s la rotire maximă
  h: 0.18,        // înălțimea camerei de pe mașină (m)
  hfov: 66,       // unghi de vedere orizontal al camerei telefonului (grade)
  povesteste: true,
};
const st = { on: false, x: 0, z: 0, yaw: 0, cmd: [0, 0, 0, 0], cmdT: 0, items: [], spus: {}, last: performance.now() };

// ---------- comenzile de mers (vin din pagină la 10 Hz) ----------
window.onDrive = (vy, vx, w, s) => { st.cmd = [vy, vx, w, s]; st.cmdT = performance.now(); };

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
  t.scale.set(1.6, 1.6, 1.6);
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

async function genereaza() {
  const n = +document.getElementById('arN').value, sursa = document.getElementById('arSrc').value;
  const tur = sursa === 'bucovina';
  arMsg('Pregătesc galeria…');
  let lst = [];
  try { lst = await alege(sursa, n); } catch (e) { arMsg('✗ ' + e.message); return; }
  if (!lst.length) { arMsg(sursa === 'fav' ? 'Nu ai favorite (sau alege un profil).' : 'Nu am găsit exponate.'); return; }
  while (group.children.length) group.remove(group.children[0]);
  st.items = []; st.spus = {};
  // coridor: stânga/dreapta, în fața mașinii
  lst.forEach((ex, i) => {
    const H = S.h + 0.12, stg = i % 2 === 0, rand = Math.floor(i / 2), nr = tur ? i + 1 : 0;
    const x = stg ? -0.55 : 0.55, z = -(0.9 + rand * 0.9);
    let t;
    if (ex.tip3d === 'statuie') { t = statuie(ex, nr); t.position.set(x * 0.8, 0, z); }
    else {
      t = ex.tip3d === 'cladire' ? panou(ex, H + 0.15, nr) : tablou(nr ? { ...ex, titlu: nr + '. ' + ex.titlu } : ex, H);
      t.position.set(ex.tip3d === 'cladire' ? x * 1.4 : x, ex.tip3d === 'cladire' ? H + 0.15 : H, z);
      t.rotation.y = stg ? Math.PI / 2 - 0.35 : -Math.PI / 2 + 0.35;   // ușor întoarse spre culoar
    }
    group.add(t); st.items.push({ ex, obj: t, x: t.position.x, z, nr });
  });
  reset();
  arMsg(tur ? `Turul Bucovinei: ${lst.length} opriri (${lst.filter(e => e.tip3d === 'statuie').length} statui). Mergi în ordinea numerelor!`
            : lst.length + ' exponate puse în galerie. Condu mașina printre ele!');
}

function reset() { st.x = 0; st.z = 0; st.yaw = 0; }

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
  cam.position.set(st.x, S.h, st.z);
  cam.rotation.set(0, st.yaw, 0, 'YXZ');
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
  for (const it of st.items) {
    g.fillStyle = st.spus[it.ex.id] ? '#7c7' : (it.ex.tip3d === 'statuie' ? '#ccc' : '#d4af37');
    const px = cx + it.x * k, pz = cz + it.z * k;
    if (it.ex.tip3d === 'statuie') { g.beginPath(); g.arc(px, pz, 5, 0, 7); g.fill(); } else g.fillRect(px - 4, pz - 4, 8, 8);
    if (it.nr) { g.fillStyle = '#fff'; g.font = '10px system-ui'; g.fillText(it.nr, px + 6, pz + 3); }
  }
  g.save(); g.translate(W / 2, H * 0.75); g.rotate(-st.yaw);
  g.fillStyle = '#4a90e2'; g.beginPath(); g.moveTo(0, -9); g.lineTo(6, 6); g.lineTo(-6, 6); g.closePath(); g.fill();
  g.restore();
}

function loop(t) {
  const dt = Math.min(0.1, (t - st.last) / 1000); st.last = t;
  if (st.on) { pas(dt); renderer.render(scene, cam); harta(); }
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
<button id="arGen" style="width:100%;background:#6a3dc9;color:#fff;border:none;border-radius:8px;padding:8px;font-weight:bold">Generează galeria 3D</button>
<canvas id="arMap" width="240" height="150" style="margin-top:8px;border-radius:8px;width:100%"></canvas>
<div style="display:flex;gap:6px;margin-top:6px"><button id="arReset" style="flex:1;background:#333;color:#eee;border:1px solid #555;border-radius:6px;padding:5px">↺ Mașina la start</button>
<label style="flex:1"><input type="checkbox" id="arTalk" checked> povestește la apropiere</label></div>
<details style="margin-top:6px"><summary>Calibrare</summary>
 Viteză reală la 100%: <input id="arV" type="range" min="0.1" max="1.5" step="0.05" value="${S.vit}"> <span id="arVv">${S.vit}</span> m/s<br>
 Rotire: <input id="arR" type="range" min="0.5" max="4" step="0.1" value="${S.rot}"> <span id="arRv">${S.rot}</span> rad/s<br>
 Înălțime cameră: <input id="arH" type="range" min="0.05" max="0.5" step="0.01" value="${S.h}"> <span id="arHv">${S.h}</span> m<br>
 Unghi cameră: <input id="arF" type="range" min="40" max="100" step="1" value="${S.hfov}"> <span id="arFv">${S.hfov}</span>°
</details>
<div id="arMsg" style="margin-top:6px;color:#9cf;min-height:16px"></div>`;
document.body.appendChild(panel);
const arMsg = t => { document.getElementById('arMsg').textContent = t; };
document.getElementById('arGen').onclick = genereaza;
document.getElementById('arReset').onclick = reset;
document.getElementById('arX').onclick = () => window.AR.toggle(false);
document.getElementById('arTalk').onchange = e => { S.povesteste = e.target.checked; };
[['arV', 'vit'], ['arR', 'rot'], ['arH', 'h'], ['arF', 'hfov']].forEach(([id, k]) => {
  const el = document.getElementById(id);
  el.oninput = () => { S[k] = +el.value; document.getElementById(id + 'v').textContent = el.value; resize(); };
});
window.addEventListener('resize', resize);
setInterval(resize, 1500);                       // camera se poate conecta mai târziu

window.AR = {
  toggle(on) {
    st.on = on === undefined ? !st.on : on;
    panel.style.display = canvas.style.display = st.on ? 'block' : 'none';
    document.body.classList.toggle('aron', st.on);
    const qb = document.getElementById('qbar');
    if (qb) panel.style.top = Math.round(qb.getBoundingClientRect().bottom + 8) + 'px';
    if (st.on) { resize(); if (!st.items.length) genereaza(); }
  }
};
requestAnimationFrame(loop);
window.AR.toggle(true);
gStat('Galerie AR pornită: condu mașina din pagină (tastatură / butoane / joystick)', '#c9a6ff');
