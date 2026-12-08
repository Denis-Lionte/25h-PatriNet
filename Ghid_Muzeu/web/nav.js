// nav.js – Mecu merge singur la exponate (încărcat din pagina mașinii, de pe serverul ghidului)
// • în Galeria 3D: planifică drum (A*) pe harta obstacolelor și conduce până la exponat
// • fără AR: se rotește și caută cu camera un exponat nevăzut, apoi se apropie oprindu-se înaintea obstacolelor
const SRV = G.url;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const N = { on: false, gen: 0 };
const cmd = (vy, vx, w) => { window.autoCmd = { vy, vx, w }; };
const halt = () => cmd(0, 0, 0);
const viu = g => N.on && N.gen === g;
const AR = () => (window.AR && window.AR.on && window.AR.st) ? window.AR : null;
const spune = t => { gStat(t, '#9cf'); try { present(t); } catch (e) { } };

function stop(motiv) {
  if (!N.on) return;
  N.on = false; N.gen++; window.autoCmd = null; if (motiv) N.intrerupt = true;
  if (window.AR && window.AR.S) window.AR.S.povesteste = N.povVechi ?? true;
  if (motiv) gStat(motiv, '#e9b44c');
}
async function porneste(fn) {
  stop(); N.on = true; N.intrerupt = false; const g = ++N.gen;
  if (window.unStop) window.unStop();
  try { await fn(g); }
  catch (e) { gStat('✗ ' + e.message, '#e66'); }
  finally { if (N.gen === g) { N.on = false; window.autoCmd = null; if (window.AR && window.AR.S) window.AR.S.povesteste = N.povVechi ?? true; } }
}
async function asteaptaPaza(g) {               // paza persoane: stăm pe loc cât timp cineva a cerut stop
  while (viu(g) && status.blocat && !window.ESPOBST) { halt(); await sleep(300); }   // persoană care a cerut stop: așteptăm
}

// ---------------- Galeria 3D: A* pe grila obstacolelor ----------------
let BL = new Set();                              // celulele blocate de la ultima planificare (obstacole umflate)
function planifica(a, sx, sz, gx, gz) {
  const C = a.CEL, R = 2;                       // umflăm obstacolele cu 2 celule (~20 cm, lățimea mașinii)
  const bl = new Set(); BL = bl;
  for (const [k, c] of a.grila) if (c.o > 0 && c.o >= c.l) {
    const [ix, iz] = k.split(',').map(Number);
    for (let dx = -R; dx <= R; dx++) for (let dz = -R; dz <= R; dz++) if (dx * dx + dz * dz <= R * R + 1) bl.add((ix + dx) + ',' + (iz + dz));
  }
  const s = [Math.round(sx / C), Math.round(sz / C)], t = [Math.round(gx / C), Math.round(gz / C)];
  const lo = [Math.min(s[0], t[0]) - 30, Math.min(s[1], t[1]) - 30], hi = [Math.max(s[0], t[0]) + 30, Math.max(s[1], t[1]) + 30];
  const key = p => p[0] + ',' + p[1], h = p => Math.hypot(p[0] - t[0], p[1] - t[1]);
  const open = [[h(s), 0, s]], gsc = new Map([[key(s), 0]]), from = new Map();
  let n = 0;
  while (open.length && n++ < 25000) {
    let bi = 0; for (let i = 1; i < open.length; i++) if (open[i][0] < open[bi][0]) bi = i;
    const [, gc, p] = open.splice(bi, 1)[0];
    if (p[0] === t[0] && p[1] === t[1]) {
      const path = [p]; let k = key(p);
      while (from.has(k)) { const q = from.get(k); path.unshift(q); k = key(q); }
      return netezeste(path.map(q => [q[0] * C, q[1] * C]), C);
    }
    if (gc > (gsc.get(key(p)) ?? 1e9)) continue;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const q = [p[0] + dx, p[1] + dz], kq = key(q);
      if (q[0] < lo[0] || q[1] < lo[1] || q[0] > hi[0] || q[1] > hi[1]) continue;
      if (bl.has(kq) && Math.hypot(q[0] - s[0], q[1] - s[1]) > 2) continue;   // pornirea poate fi lângă un obstacol
      const necunoscut = a.grila.has(kq) ? 0 : 0.3;                            // preferăm podeaua văzută liberă
      const ng = gc + Math.hypot(dx, dz) + necunoscut;
      if (ng < (gsc.get(kq) ?? 1e9)) { gsc.set(kq, ng); from.set(kq, p); open.push([ng + h(q), ng, q]); }
    }
  }
  return null;
}
// drum mai drept: sare peste punctele intermediare dacă linia până mai departe e liberă
function liber(p, q, C) {
  const d = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.ceil(d / (C / 2));
  for (let i = 1; i < n; i++) { const x = p[0] + (q[0] - p[0]) * i / n, z = p[1] + (q[1] - p[1]) * i / n; if (BL.has(Math.round(x / C) + ',' + Math.round(z / C))) return false; }
  return true;
}
function netezeste(path, C) {
  if (path.length < 3) return path;
  const out = [path[0]]; let i = 0;
  while (i < path.length - 1) {
    let j = path.length - 1;
    while (j > i + 1 && !liber(path[i], path[j], C)) j--;
    out.push(path[j]); i = j;
  }
  return out;
}
function drumBlocat(path, C) {                  // a apărut un obstacol nou pe drumul rămas?
  for (let i = 0; i + 1 < path.length; i++) if (!liber(path[i], path[i + 1], C)) return true;
  return false;
}
function punctApropiere(a, it) {               // la ~55 cm de exponat, pe partea liberă cea mai apropiată de mașină
  const st = a.st, r = 0.55;
  let best = null, bd = 1e9;
  for (let k = 0; k < 16; k++) {
    const u = k / 16 * Math.PI * 2, x = it.x + Math.sin(u) * r, z = it.z + Math.cos(u) * r;
    if (!a.departeDeObstacole(x, z, 0.18)) continue;
    const d = Math.hypot(x - st.x, z - st.z);
    if (d < bd) { bd = d; best = [x, z]; }
  }
  return best;
}
// Merge până la (x, z) ocolind obstacolele. Privește camera din mers (~1 scanare/s) și refăcând drumul când apare ceva nou.
// tinta: {x, z, raza (cât de aproape oprește), fata: [x, z] spre care se întoarce la final, titlu}
async function mergiLa(a, tinta, g) {
  const st = a.st, C = a.CEL;
  let path = null, tPlan = 0, goal = null, scanActiv = false, tScan = 0, blocat = 0;
  const replan = () => {
    goal = tinta.apropiere ? (tinta.apropiere() || [tinta.x, tinta.z]) : [tinta.x, tinta.z];
    path = planifica(a, st.x, st.z, goal[0], goal[1]); tPlan = performance.now();
    return !!path;
  };
  halt(); await sleep(350); if (!viu(g)) return false;
  await a.scaneaza(true);                                    // o privire atentă (3 cadre) înainte de plecare
  if (!replan()) { await rotesteSiPriveste(a, g); if (!replan()) { spune('Nu găsesc drum liber până la ' + (tinta.titlu || 'destinație') + '.'); return false; } }
  for (let i = 0; i < 2400 && viu(g); i++) {
    await asteaptaPaza(g);
    if (!scanActiv && performance.now() - tScan > 900) {     // scanare din mers, fără să oprească mașina
      scanActiv = true; tScan = performance.now();
      a.scaneaza(true, { inMiscare: true }).then(ok => { scanActiv = false; if (ok && path && drumBlocat(path, C)) path = null; });
    }
    if (!path || performance.now() - tPlan > 3000) {
      if (!replan()) {                                       // înconjurat: mă retrag puțin și mă uit în jur
        halt(); if (++blocat > 3) { spune('M-am blocat, nu mai găsesc drum. Ajută-mă cu maneta.'); return false; }
        cmd(-0.35, 0, 0); await sleep(500); halt(); await rotesteSiPriveste(a, g); continue;
      }
    }
    const d = Math.hypot(goal[0] - st.x, goal[1] - st.z);
    if (d < (tinta.raza ?? 0.12)) break;
    if (window.ESPDIST > 0 && window.ESPDIST < 35) {          // senzorul vede ceva foarte aproape: pe hartă + ocolire
      halt();
      const dm = window.ESPDIST / 100, fx = -Math.sin(st.yaw), fz = -Math.cos(st.yaw), rx = Math.cos(st.yaw), rz = -Math.sin(st.yaw);
      for (let l = -0.15; l <= 0.151; l += 0.05) {
        const k = a.cheie(st.x + fx * dm + rx * l, st.z + fz * dm + rz * l), c = a.grila.get(k) || { o: 0, l: 0 }; c.o = 8; a.grila.set(k, c);
      }
      a.msg('📏 Obstacol la ' + window.ESPDIST + ' cm — ocolesc');
      cmd(-0.4, 0, 0); await sleep(450); halt(); path = null; continue;
    }
    while (path.length > 1 && Math.hypot(path[0][0] - st.x, path[0][1] - st.z) < 0.2) path.shift();
    let wp = path[0];
    for (const p of path) { wp = p; if (Math.hypot(p[0] - st.x, p[1] - st.z) >= 0.3) break; }
    const err = wrap(Math.atan2(-(wp[0] - st.x), -(wp[1] - st.z)) - st.yaw);
    const v = d < 0.35 ? 0.3 : (scanActiv ? 0.45 : 0.55);
    if (Math.abs(err) > 0.6) cmd(0, 0, err > 0 ? -0.5 : 0.5);                 // întâi se întoarce spre drum
    else {
      // roțile mecanum: corectează și cu mers lateral, nu doar cu rotire -> drum mai precis
      const lat = Math.max(-0.3, Math.min(0.3, -Math.sin(err) * 0.6));
      cmd(v * Math.cos(err), lat, Math.max(-0.45, Math.min(0.45, -1.3 * err)));
    }
    await sleep(90);
  }
  if (tinta.fata) {
    for (let i = 0; i < 60 && viu(g); i++) {                                  // se întoarce cu fața spre țintă
      const err = wrap(Math.atan2(-(tinta.fata[0] - st.x), -(tinta.fata[1] - st.z)) - st.yaw);
      if (Math.abs(err) < 0.12) break;
      cmd(0, 0, err > 0 ? -0.4 : 0.4); await sleep(90);
    }
  }
  halt(); await sleep(250);
  return viu(g);
}
async function rotesteSiPriveste(a, g, pasi = 4) {      // se uită în jur (4 × 90°) ca să completeze harta
  for (let k = 0; k < pasi && viu(g); k++) {
    cmd(0, 0, 0.6); await sleep(msRotire(Math.PI * 2 / pasi)); halt(); await sleep(400);
    await a.scaneaza(true);
  }
}
async function mergiAR(a, it, g) {
  N.povVechi = a.S.povesteste; a.S.povesteste = false;      // nu povesti despre ce trecem pe lângă
  a.msg('🚗 Merg la: ' + (it.nr ? it.nr + '. ' : '') + it.ex.titlu);
  gStat('Merg singur la: ' + it.ex.titlu + ' (orice buton de mers sau STOP mă oprește)', '#9cf');
  const ok = await mergiLa(a, { x: it.x, z: it.z, titlu: it.ex.titlu, apropiere: () => punctApropiere(a, it), fata: [it.x, it.z] }, g);
  if (!ok) return false;
  if (it.ex.id === '__start') { spune('Am ajuns înapoi la start.'); return true; }
  a.st.spus[it.ex.id] = 1;
  ask(it.ex.id, 1);
  return true;
}
function urmatorulAR(a) {
  const st = a.st, rest = st.items.filter(it => !st.spus[it.ex.id]);
  if (!rest.length) return null;
  const cuNr = rest.filter(it => it.nr).sort((x, y) => x.nr - y.nr);
  if (cuNr.length) return cuNr[0];                                            // turul: în ordinea numerelor
  return rest.sort((x, y) => Math.hypot(x.x - st.x, x.z - st.z) - Math.hypot(y.x - st.x, y.z - st.z))[0];
}
const norm = t => (t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
function dupaNume(a, nume) {
  const w = norm(nume).split(' ').filter(x => x.length > 2);
  let best = null, bs = 0;
  for (const it of a.st.items) {
    const t = norm(it.ex.titlu); let sc = w.filter(x => t.includes(x)).length;
    if (it.nr && w.includes(String(it.nr))) sc += 2;
    if (sc > bs) { bs = sc; best = it; }
  }
  return best;
}

// ---------------- fără AR: caută cu camera ----------------
function msRotire(rad) {
  const S = (window.AR && window.AR.S) || { rot: 1.6 };
  const v = S.rot * 0.6 * (+document.getElementById('spd').value / 100);
  return Math.max(350, Math.min(2500, rad / Math.max(0.1, v) * 1000));
}
async function distFata() {                    // cel mai apropiat obstacol drept în față (m); null dacă nu e instalat
  const S = (window.AR && window.AR.S) || { hfov: 66, h: 0.18 };
  try {
    const r = await fetch(`${SRV}/obstacole?cam=${encodeURIComponent(camTarget)}&hfov=${S.hfov}&h=${S.h}`);
    if (r.status === 501) return null;
    const j = await r.json(); let m = 9;
    for (const [x, z] of j.obstacole || []) if (Math.abs(x) < 0.2 && z < m) m = z;
    if (window.ESPDIST > 0) m = Math.min(m, window.ESPDIST / 100);           // distanța măsurată de senzor are prioritate
    return m;
  } catch (e) { return null; }
}
async function apropie(g) {
  for (let i = 0; i < 14 && viu(g); i++) {
    halt(); await sleep(400); await asteaptaPaza(g); if (!viu(g)) return;
    const f = await distFata();
    if (f === null && window.ESPDIST > 0) { if (window.ESPDIST < 75) break; }   // doar senzorul de distanță
    else if (f === null) { if (i >= 2) break; }    // fără detector de obstacole: doar 2 pași mici, prudent
    else if (f < 0.75) break;
    cmd(0.5, 0, 0); await sleep(650);
  }
  halt();
}
// ---------------- fără AR: explorare inteligentă a încăperii ----------------
// Harta (aceeași ca la Galeria AR) rulează în fundal; Mecu ține minte unde a văzut exponatele reale
// și merge spre zonele încă neexplorate („frontiere”), uitându-se în jur la fiecare oprire.
const REALE = [];                 // exponate reale văzute: {id, titlu, x, z}
const FRONT_VIZ = [];             // frontiere deja vizitate
async function asiguraHarta() {
  if (window.AR && window.AR.st) { if (!window.AR.on) window.AR.fundal(true); return window.AR; }
  window.AR_ASCUNS = true;
  const sc = document.createElement('script'); sc.type = 'module'; sc.src = SRV + '/ar.js?v=' + Date.now(); document.head.appendChild(sc);
  for (let i = 0; i < 150 && !(window.AR && window.AR.st); i++) await sleep(100);
  if (!(window.AR && window.AR.st)) throw new Error('Nu am putut porni harta (ar.js)');
  return window.AR;
}
function frontiera(a) {           // o zonă liberă de lângă necunoscut, la 0,6–4 m, nevizitată încă
  const st = a.st, C = a.CEL; let best = null, bc = 1e9;
  for (const [k, c] of a.grila) {
    if (!(c.l > c.o)) continue;
    const [ix, iz] = k.split(',').map(Number);
    let necun = 0;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!a.grila.has((ix + dx) + ',' + (iz + dz))) necun++;
    if (!necun) continue;
    const x = ix * C, z = iz * C, d = Math.hypot(x - st.x, z - st.z);
    if (d < 1.0 || d > 4) continue;
    if (FRONT_VIZ.some(([fx, fz]) => Math.hypot(fx - x, fz - z) < 0.9)) continue;
    if (!a.departeDeObstacole(x, z, 0.25)) continue;
    const inFata = Math.cos(wrap(Math.atan2(-(x - st.x), -(z - st.z)) - st.yaw));
    const cost = d - 0.4 * inFata - 0.15 * necun;            // aproape, preferabil în față, cu mult necunoscut
    if (cost < bc) { bc = cost; best = [x, z]; }
  }
  return best;
}
async function identifica() {
  try { return await (await fetch(SRV + '/identify?cam=' + encodeURIComponent(camTarget))).json(); } catch (e) { return null; }
}
async function laExponatReal(a, e, g) {
  gStat('Merg la: ' + e.titlu, '#9cf');
  const ok = await mergiLa(a, { x: e.x, z: e.z, titlu: e.titlu, raza: 0.75, fata: [e.x, e.z] }, g);
  if (ok) ask(e.id, 1);
  return ok;
}
async function exploreaza(g) {
  if (!camTarget) throw new Error('Camera nu e conectată — fără ea nu pot căuta exponate');
  const a = await asiguraHarta(), st = a.st;
  const stiut = REALE.find(e => !G.vz.has(e.id));                         // unul văzut deja, dar nepovestit
  if (stiut) return laExponatReal(a, stiut, g);
  gStat('Explorez încăperea și caut exponate… (orice buton de mers sau STOP mă oprește)', '#9cf');
  for (let etapa = 0; etapa < 10 && viu(g); etapa++) {
    for (let k = 0; k < 6 && viu(g); k++) {                                 // mă uit în jur: 6 × 60°
      halt(); await sleep(500); await asteaptaPaza(g); if (!viu(g)) return;
      await a.scaneaza(true);
      const j = await identifica();
      if (j && j.match && !G.vz.has(j.id)) {
        const d = Math.max(0.8, Math.min(2.5, window.ESPDIST > 0 ? window.ESPDIST / 100 : (st.ultimaFata || 1.3)));
        const e = { id: j.id, titlu: j.titlu, x: st.x - Math.sin(st.yaw) * d, z: st.z - Math.cos(st.yaw) * d };
        if (!REALE.some(r => r.id === e.id)) REALE.push(e);
        gStat('Am găsit: ' + j.titlu + ' (la ~' + d.toFixed(1) + ' m)', '#7c7');
        return laExponatReal(a, e, g);
      }
      if (j && j.match && !REALE.some(r => r.id === j.id)) {               // îl știm deja: îl ținem minte pe hartă
        const d = st.ultimaFata || 1.3; REALE.push({ id: j.id, titlu: j.titlu, x: st.x - Math.sin(st.yaw) * d, z: st.z - Math.cos(st.yaw) * d });
      }
      cmd(0, 0, 0.6); await sleep(msRotire(Math.PI / 3)); halt();
    }
    const f = frontiera(a);
    if (!f) break;
    FRONT_VIZ.push(f);
    a.msg && a.msg('🧭 Explorez o zonă nouă…');
    if (!(await mergiLa(a, { x: f[0], z: f[1], raza: 0.2, titlu: 'zona nouă' }, g))) FRONT_VIZ.push([st.x, st.z]);
  }
  halt();
  if (viu(g)) spune('Am explorat tot ce am putut și nu mai văd exponate noi. Du-mă în altă încăpere și spune-mi din nou.');
}
async function cautaReal(g) {
  if (!camTarget) throw new Error('Camera nu e conectată — fără ea nu pot căuta exponate');
  gStat('Caut următorul exponat… (orice buton de mers sau STOP mă oprește)', '#9cf');
  for (let pas = 0; pas < 13 && viu(g); pas++) {
    halt(); await sleep(650); await asteaptaPaza(g); if (!viu(g)) return;
    let j = null;
    try { j = await (await fetch(SRV + '/identify?cam=' + encodeURIComponent(camTarget))).json(); } catch (e) { }
    if (j && j.match && !G.vz.has(j.id)) {
      gStat('Am găsit: ' + j.titlu + ' — mă apropii', '#7c7');
      await apropie(g); if (!viu(g)) return;
      ask(j.id, j.scor); return;
    }
    cmd(0, 0, 0.6); await sleep(msRotire(0.5));                               // ~30° spre dreapta
  }
  halt(); spune('Nu văd niciun exponat nou în jurul meu. Du-mă puțin mai încolo și spune-mi din nou.');
}

window.NAV = {
  get on() { return N.on; },
  get intrerupt() { return N.intrerupt; },
  get tinta() { return N.tinta; },
  stop,
  next() {
    const a = AR();
    if (a && a.st.items.length) {
      const it = urmatorulAR(a);
      if (!it) { spune(a.st.pending && a.st.pending.length ? 'Am fost la toate exponatele așezate. Mai sunt ' + a.st.pending.length + ' care apar când văd loc liber: rotește-mă sau du-mă mai încolo.' : 'Am fost la toate exponatele din galerie!'); return; }
      N.tinta = it;
      return porneste(g => mergiAR(a, it, g));
    }
    return porneste(exploreaza);
  },
  goTo(nume) {
    const a = AR();
    if (!a || !a.st.items.length) { spune('Pot merge după nume doar în Galeria 3D. Merg la următorul exponat pe care îl văd.'); return this.next(); }
    const it = dupaNume(a, nume);
    if (!it) { spune('Nu am găsit „' + nume + '” în galerie.'); return; }
    return porneste(g => mergiAR(a, it, g));
  },
  home() {
    const a = AR();
    if (!a) { spune('Drumul înapoi îl știu doar în Galeria 3D.'); return; }
    return porneste(g => mergiAR(a, { x: 0, z: 0.0001, ex: { id: '__start', titlu: 'start' }, nr: 0 }, g).then(() => { }));
  },
};
