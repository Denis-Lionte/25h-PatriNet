// ochi.js – control din ochi pentru persoane cu paralizie (camera dispozitivului de pe care se folosește pagina)
// MediaPipe Face Landmarker (rulează local în browser) -> privire sus/jos/stânga/dreapta, clipit lung, clipit dublu.
// Siguranță: pornește în PAUZĂ, mișcare doar cât timp gestul e ținut, oprire imediată dacă fața nu se mai vede.
import { FaceLandmarker, FilesetResolver } from 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs';

// Pagina are un element cu id="dbg", iar browserul îl expune ca window.dbg; codul WebAssembly al MediaPipe
// apelează o funcție globală dbg() -> „dbg is not a function”. O definim noi ca funcție.
window.dbg = (...a) => console.debug('[mediapipe]', ...a);
const EN = () => gLang.value === 'en';
const T = (ro, en) => (EN() ? en : ro);
const O = {
  on: false, activ: false, fl: null, video: null, stream: null, raf: 0,
  base: null, calib: [], calibPana: 0, cand: null, candT: 0, dir: null,
  inchisT: 0, inchis: false, clipiri: [], ultimFata: 0, sens: +(localStorage.getItem('ochiSens') || 1),
};
const PRAG = { sus: 0.22, jos: 0.20, lat: 0.30, clipit: 0.55 };
const DWELL = 450;            // ms: cât trebuie ținut un gest ca să pornească mișcarea
const GESTURI = [
  ['sus', '⬆️', () => T('Privește SUS', 'Look UP'), () => T('înainte', 'forward')],
  ['jos', '⬇️', () => T('Privește JOS', 'Look DOWN'), () => T('înapoi', 'backward')],
  ['stanga', '⬅️', () => T('Privește STÂNGA', 'Look LEFT'), () => T('rotire la stânga', 'turn left')],
  ['dreapta', '➡️', () => T('Privește DREAPTA', 'Look RIGHT'), () => T('rotire la dreapta', 'turn right')],
  ['lung', '😌', () => T('Ochii închiși 1 secundă', 'Eyes closed 1 second'), () => T('pornește / pune pauză (STOP)', 'start / pause (STOP)')],
  ['dublu', '😉', () => T('Clipește de 2 ori repede', 'Blink twice quickly'), () => T('„Ce e asta?” – Mecu povestește', '"What is this?" – Mecu explains')],
];

// ---------- panoul cu legenda ----------
const css = document.createElement('style');
css.textContent = `
#ochiP{position:fixed;right:12px;top:84px;z-index:25;width:330px;max-width:calc(100vw - 24px);background:#fff;border:2px solid var(--g);border-radius:16px;box-shadow:0 12px 34px #0004;padding:12px 14px;font-size:14px;display:none}
#ochiP.on{display:block}
#ochiP h3{margin:0;font-family:'Noto Serif',Georgia,serif;color:var(--g);font-size:18px;flex:1}
#ochiP .hd{display:flex;align-items:center;gap:8px}
#ochiV{width:100%;border-radius:10px;background:#111;transform:scaleX(-1);margin-top:8px;max-height:150px;object-fit:cover}
#ochiSt{margin-top:8px;padding:8px 10px;border-radius:10px;font-weight:700;text-align:center;font-size:15px}
#ochiSt.p{background:#fff3cd;color:#7a5200}#ochiSt.a{background:#e7f5ea;color:#1b5e20}#ochiSt.c{background:#e9eff9;color:var(--g)}
.og{display:flex;align-items:center;gap:10px;padding:7px 8px;border-radius:10px;margin-top:4px;border:1px solid transparent}
.og .i{font-size:24px;width:32px;text-align:center}.og b{display:block;font-size:14px}.og span{font-size:12.5px;color:var(--mut)}
.og.hi{background:#e9eff9;border-color:var(--g)}
.og .bar{height:4px;background:var(--g);border-radius:2px;width:0;margin-top:3px}
#ochiP .row2{display:flex;gap:6px;margin-top:8px;align-items:center;font-size:12px;color:var(--mut)}
#ochiP .row2 input{flex:1;min-width:0}
body.phone #ochiP{top:auto;bottom:92px;right:8px;width:calc(100vw - 16px)}
body.phone #ochiV{max-height:110px}
`;
document.head.appendChild(css);
const P = document.createElement('div');
P.id = 'ochiP';
P.innerHTML = `<div class="hd"><h3>👁 ${T('Control din ochi', 'Eye control')}</h3><button id="ochiX" class="bw" style="height:36px;padding:0 12px" aria-label="Închide">✕</button></div>
  <video id="ochiV" autoplay playsinline muted></video>
  <div id="ochiSt" class="c">…</div>
  <div id="ochiL">${GESTURI.map(([k, i]) => `<div class="og" data-k="${k}"><div class="i">${i}</div><div style="flex:1"><b></b><span></span><div class="bar"></div></div></div>`).join('')}</div>
  <div class="row2">${T('Sensibilitate', 'Sensitivity')} <input type="range" id="ochiS" min="0.6" max="1.6" step="0.1" value="${O.sens}"><button id="ochiC" class="bw" style="height:32px;padding:0 10px">${T('Recalibrează', 'Recalibrate')}</button></div>
  <div style="font-size:11.5px;color:var(--mut);margin-top:6px;line-height:1.4">${T('Prototip de asistență, nu dispozitiv medical. Ține un însoțitor aproape de butonul STOP.', 'Assistive prototype, not a medical device. Keep a helper near the STOP button.')}</div>`;
document.body.appendChild(P);
const $o = id => document.getElementById(id);
function legenda() {
  P.querySelectorAll('.og').forEach(r => {
    const g = GESTURI.find(x => x[0] === r.dataset.k);
    r.querySelector('b').textContent = g[2](); r.querySelector('span').textContent = '→ ' + g[3]();
  });
}
legenda();
$o('ochiX').onclick = () => opreste();
$o('ochiS').oninput = e => { O.sens = +e.target.value; localStorage.setItem('ochiSens', O.sens); };
$o('ochiC').onclick = () => calibreaza();
function stare(cls, text) { const e = $o('ochiSt'); e.className = cls; e.textContent = text; }
function evidentiaza(k, progres) {
  P.querySelectorAll('.og').forEach(r => {
    const da = r.dataset.k === k; r.classList.toggle('hi', da);
    r.querySelector('.bar').style.width = da ? Math.round(Math.min(1, progres ?? 1) * 100) + '%' : '0';
  });
}

// ---------- mișcarea mașinii ----------
const MISCARI = { sus: [0.55, 0, 0], jos: [-0.45, 0, 0], stanga: [0, 0, -0.45], dreapta: [0, 0, 0.45] };
function misca(dir) {
  if (dir === O.dir) return;
  O.dir = dir;
  if (dir) { if (window.NAV && NAV.on) NAV.stop(); window.unStop(); const [vy, vx, w] = MISCARI[dir]; window.autoCmd = { vy, vx, w }; }
  else window.autoCmd = O.on ? { vy: 0, vx: 0, w: 0 } : null;
}
function pauza(motiv) {
  O.activ = false; misca(null); doStop();
  stare('p', '⏸ ' + T('PAUZĂ', 'PAUSED') + (motiv ? ' – ' + motiv : '') + ' · ' + T('ochii închiși 1 s = pornește', 'eyes closed 1 s = start'));
}

// ---------- pornire / oprire ----------
async function porneste() {
  if (O.on) return;
  P.classList.add('on'); O.on = true; stare('c', T('Încarc detectorul de față…', 'Loading face tracker…'));
  try {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia)
      throw new Error(T('browserul blochează camera pe http (activează flag-ul „insecure origin as secure” pentru această adresă, ca la microfon)', 'the browser blocks the camera on http (enable the insecure-origin flag for this address)'));
    if (!O.fl) {
      const fs = await FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm');
      O.fl = await FaceLandmarker.createFromOptions(fs, {
        baseOptions: { modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task', delegate: 'GPU' },
        outputFaceBlendshapes: true, runningMode: 'VIDEO', numFaces: 1,
      });
    }
    O.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: 640, height: 480 }, audio: false });
    O.video = $o('ochiV'); O.video.srcObject = O.stream; await O.video.play();
    O.activ = false; calibreaza();
    bucla();
    gStat('👁 ' + T('Control din ochi pornit', 'Eye control on'), '#7c7');
  } catch (e) { stare('p', '✗ ' + e.message); O.on = false; }
}
function opreste() {
  O.on = false; O.activ = false; cancelAnimationFrame(O.raf); misca(null); window.autoCmd = null;
  try { O.stream.getTracks().forEach(t => t.stop()); } catch (e) { }
  P.classList.remove('on'); evidentiaza(null);
  const b = document.getElementById('xBtnOchi'); if (b) b.classList.remove('act');
}
function calibreaza() {
  O.base = null; O.calib = []; O.calibPana = performance.now() + 2200; misca(null); O.activ = false;
  stare('c', '🎯 ' + T('Privește drept spre ecran 2 secunde…', 'Look straight at the screen for 2 seconds…'));
  if (window.present) present(T('Privește drept spre ecran două secunde, ca să te calibrez.', 'Look straight at the screen for two seconds so I can calibrate.'));
}

// ---------- analiza fiecărui cadru ----------
function valori(bs) {
  const s = n => (bs.find(c => c.categoryName === n) || { score: 0 }).score;
  return {
    sus: (s('eyeLookUpLeft') + s('eyeLookUpRight')) / 2,
    jos: (s('eyeLookDownLeft') + s('eyeLookDownRight')) / 2,
    x: (s('eyeLookInLeft') + s('eyeLookOutRight')) / 2 - (s('eyeLookOutLeft') + s('eyeLookInRight')) / 2,   // + = privește spre dreapta lui
    clip: (s('eyeBlinkLeft') + s('eyeBlinkRight')) / 2,
  };
}
function bucla() {
  if (!O.on) return;
  O.raf = requestAnimationFrame(bucla);
  if (!O.video || O.video.readyState < 2) return;
  const acum = performance.now();
  let r; try { r = O.fl.detectForVideo(O.video, acum); } catch (e) { return; }
  const bs = r && r.faceBlendshapes && r.faceBlendshapes[0] && r.faceBlendshapes[0].categories;
  if (!bs) {                                                      // fața nu se mai vede: oprire imediată
    if (acum - O.ultimFata > 400 && (O.dir || O.activ)) pauza(T('nu-ți mai văd fața', 'face not visible'));
    return;
  }
  O.ultimFata = acum;
  const v = valori(bs);
  // calibrare: poziția „neutră” a privirii
  if (!O.base) {
    if (v.clip < PRAG.clipit) O.calib.push(v);
    if (acum > O.calibPana && O.calib.length > 10) {
      const m = k => O.calib.reduce((a, c) => a + c[k], 0) / O.calib.length;
      O.base = { sus: m('sus'), jos: m('jos'), x: m('x') };
      pauza(); if (window.present) present(T('Gata. Ține ochii închiși o secundă ca să pornești controlul.', 'Done. Close your eyes for one second to start.'));
    }
    return;
  }
  // clipit: lung (pornește/pauză) sau dublu („Ce e asta?”)
  if (v.clip > PRAG.clipit) {
    if (!O.inchis) { O.inchis = true; O.inchisT = acum; }
    const d = acum - O.inchisT;
    misca(null);                                                  // cu ochii închiși nu conducem
    evidentiaza('lung', d / 1000);
    if (d > 1000 && !O.comutat) {
      O.comutat = true;
      if (O.activ) pauza(); else { O.activ = true; stare('a', '▶ ' + T('ACTIV – privește în direcția dorită', 'ACTIVE – look where you want to go')); doStopReset(); }
    }
    return;
  }
  if (O.inchis) {                                                 // ochii tocmai s-au deschis
    const d = acum - O.inchisT; O.inchis = false; O.comutat = false;
    if (d > 80 && d < 450) {
      O.clipiri = O.clipiri.filter(t => acum - t < 900); O.clipiri.push(acum);
      if (O.clipiri.length >= 2) { O.clipiri = []; evidentiaza('dublu'); misca(null); ask(); setTimeout(() => evidentiaza(null), 800); return; }
    }
  }
  if (!O.activ) { evidentiaza(null); return; }
  // direcția privirii, față de poziția neutră
  const k = O.sens, b = O.base;
  let cand = null;
  const dx = v.x - b.x, du = v.sus - b.sus, dd = v.jos - b.jos;
  if (du > PRAG.sus / k && du > Math.abs(dx)) cand = 'sus';
  else if (dd > PRAG.jos / k && dd > Math.abs(dx)) cand = 'jos';
  else if (dx > PRAG.lat / k) cand = 'dreapta';
  else if (dx < -PRAG.lat / k) cand = 'stanga';
  if (cand !== O.cand) { O.cand = cand; O.candT = acum; }
  if (!cand) { misca(null); evidentiaza(null); return; }
  const p = (acum - O.candT) / DWELL;
  evidentiaza(cand, p);
  if (p >= 1) misca(cand); else if (O.dir && O.dir !== cand) misca(null);
}
function doStopReset() { window.unStop(); window.autoCmd = { vy: 0, vx: 0, w: 0 }; }

window.OCHI = { porneste, opreste, get on() { return O.on; } };
porneste();
