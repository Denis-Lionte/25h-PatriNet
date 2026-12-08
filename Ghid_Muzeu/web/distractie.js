// distractie.js – mod pentru copii, poză suvenir, claxon + vocea lui Mecu din telefonul de pe mașină, coduri QR pe ecran.
// Încărcat de extra.js de pe serverul ghidului (nu trebuie urcat nimic pe ESP32).
const SRV = G.url;
const enc = encodeURIComponent;
const $ = id => document.getElementById(id);
const T = (ro, en) => (gLang.value === 'en' ? en : ro);
const el = (tag, attrs = {}, html = '') => { const e = document.createElement(tag); Object.assign(e, attrs); if (html) e.innerHTML = html; return e; };
const ls = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } };
const lsW = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { } };
async function cere(path) {
  const r = await fetch(SRV + path, { cache: 'no-store' });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.eroare) throw new Error(j.eroare || ('eroare ' + r.status));
  return j;
}
let BAZA = SRV;                           // adresa PC-ului văzută din Wi-Fi (pentru coduri QR)
cere('/ip').then(j => { if (/localhost|127\.0\.0\.1/.test(SRV)) BAZA = j.baza; }).catch(() => { });

// ---------------- stiluri ----------------
document.head.appendChild(el('style', {}, `
#dRow{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px}
#dRow>button{flex:1 1 120px;height:44px}
#dRow>button.act{background:var(--g);color:#fff;border-color:var(--g)}
#xHorn{height:40px;width:100%;font-weight:700}
#dCount{position:fixed;inset:0;z-index:60;display:none;align-items:center;justify-content:center;background:#10183099;color:#fff;font:800 min(40vw,240px)/1 system-ui;text-shadow:0 6px 30px #000}
#dFlash{position:fixed;inset:0;z-index:61;background:#fff;opacity:0;pointer-events:none;transition:opacity .5s}
#dQrMini{position:fixed;right:12px;bottom:12px;z-index:18;background:#fff;border-radius:12px;padding:8px 8px 4px;box-shadow:0 6px 22px #0004;text-align:center;cursor:pointer;display:none;max-width:150px}
#dQrMini svg{width:130px;height:130px;display:block}
#dQrMini div{font-size:11px;color:#263a6e;font-weight:700;line-height:1.25;padding:3px 2px}
body.phone #dQrMini{display:none!important}
.dQr svg{width:min(260px,70vw);height:auto;display:block;margin:10px auto}
.dTabs{display:flex;gap:6px;flex-wrap:wrap;margin:8px 0}
.dTabs button{flex:1 1 110px;border:1px solid var(--bd);background:var(--cr);border-radius:20px;padding:7px 10px;font-size:13px;cursor:pointer}
.dTabs button.act{background:var(--g);color:#fff;border-color:var(--g)}
#dSuv img{width:100%;border-radius:12px;margin-top:10px}
.dConf{position:fixed;top:-20px;z-index:62;width:10px;height:14px;pointer-events:none;animation:dCad linear forwards}
@keyframes dCad{to{transform:translateY(110vh) rotate(720deg)}}
#bTalk.rec{background:#c62828;color:#fff;border-color:#c62828}
/* ---- mod copii ---- */
body.copii{--g:#e8590c;--gd:#c2410c;--y:#7c3aed;--hd:#e8590c;--cr:#fff4e6;--bg:#fffaf0}
body.copii header{background:linear-gradient(90deg,#e8590c,#f59f00,#2f9e44,#1c7ed6,#7c3aed)!important}
body.copii button{border-radius:18px!important}
body.copii #bubble{font-size:1.15em}
body.copii #dKids::after{content:' ✓'}
`));

const box = () => $('xBox'), modal = $('xModal');
function deschide(html) { box().innerHTML = html; modal.classList.add('on'); }
function inchide() { modal.classList.remove('on'); }

// ---------------- confetti + sunete locale ----------------
function confetti(n = 80) {
  const cul = ['#e8590c', '#f59f00', '#2f9e44', '#1c7ed6', '#7c3aed', '#a8222f'];
  for (let i = 0; i < n; i++) {
    const c = el('div', { className: 'dConf' });
    c.style.left = Math.random() * 100 + 'vw'; c.style.background = cul[i % cul.length];
    c.style.animationDuration = (1.8 + Math.random() * 1.8) + 's'; c.style.animationDelay = Math.random() * .6 + 's';
    document.body.appendChild(c); setTimeout(() => c.remove(), 4500);
  }
}
let AC = null;
function tonLocal(f, t0, dur, tip = 'sawtooth', vol = .25) {
  AC = AC || new (window.AudioContext || window.webkitAudioContext)(); AC.resume();
  const o = AC.createOscillator(), g = AC.createGain();
  o.type = tip; o.frequency.value = f; g.gain.setValueAtTime(0, AC.currentTime + t0);
  g.gain.linearRampToValueAtTime(vol, AC.currentTime + t0 + .02); g.gain.linearRampToValueAtTime(0, AC.currentTime + t0 + dur);
  o.connect(g); g.connect(AC.destination); o.start(AC.currentTime + t0); o.stop(AC.currentTime + t0 + dur + .05);
}
function claxonLocal(s) {
  if (s === 'bip') { tonLocal(880, 0, .12, 'square', .15); tonLocal(880, .18, .12, 'square', .15); }
  else if (s === 'melodie') [523, 659, 784, 659, 784, 1047].forEach((f, i) => tonLocal(f, i * .16, .15, 'square', .12));
  else if (s === 'tren') { tonLocal(330, 0, .9); tonLocal(392, 0, .9); }
  else if (s === 'vesel') { tonLocal(500, 0, .35, 'sine'); tonLocal(900, .38, .35, 'sine'); }
  else if (s === 'bipbip') [0, .22].forEach(t => { tonLocal(420, t, .16); tonLocal(520, t, .16); });
  else { tonLocal(420, 0, .5); tonLocal(520, 0, .5); }
}

// ================= BOXA: telefonul de pe mașină =================
const B = { conectat: false };
const secB = el('section', {}, `<h3>MECU PE MAȘINĂ (DIFUZORUL TELEFONULUI)</h3>
 <label><input type="checkbox" id="bOn">Vocea lui Mecu iese din telefonul-cameră de pe mașină</label>
 <label>Claxon<select id="bSunet">
   <option value="clasic">Clasic (mașină)</option><option value="bipbip">Bip-bip</option>
   <option value="tren">Tren – tuuut</option><option value="melodie">Melodie</option><option value="vesel">Vesel (copii)</option></select></label>
 <div class="row"><input id="bTxt" type="text" placeholder="Scrie ce să spună Mecu…" style="flex:1;height:42px;border:1px solid var(--bd);border-radius:10px;padding:0 10px">
   <button id="bSay" class="bw sv">Spune</button></div>
 <div class="row"><button id="bTalk" class="bw sv" style="flex:1">🎙 Ține apăsat și vorbește prin Mecu</button></div>
 <div class="row"><button id="bQr" class="bw sv" style="flex:1">🔳 QR pentru telefonul mașinii</button><button id="bTest" class="bw sv">Test</button></div>
 <div id="bInfo" style="font-size:12px;color:#465072;line-height:1.45">Pe telefonul de pe mașină: lasă IP Webcam pornit, deschide în Chrome <b id="bUrl"></b> (sau scanează codul QR) și apasă „Pornește boxa”.</div>`);
const ancora = [...document.querySelectorAll('#set h3')].find(h => /VIZITATORI|MASCOTA/.test(h.textContent));
(ancora ? ancora.parentElement : $('setOk')).before(secB);
$('bUrl').textContent = SRV + '/boxa';
const bOn = $('bOn'), bSunet = $('bSunet');
bOn.checked = ls('bOn', '0') === '1'; bSunet.value = ls('bSunet', 'clasic');
bOn.onchange = () => lsW('bOn', bOn.checked ? '1' : '0');
bSunet.onchange = () => { lsW('bSunet', bSunet.value); claxon(); };
const volVoce = () => { const v = $('vVol'); return v ? (v.value / 100) : 1; };

async function boxa(tip, extra = {}) {
  const p = new URLSearchParams({ tip, lang: gLang.value === 'en' ? 'en' : 'ro', vol: volVoce().toFixed(2), ...extra });
  const j = await cere('/boxa/trimite?' + p); B.conectat = j.conectat; boxaUi(); return j;
}
function boxaUi() {
  const i = $('bInfo'); if (!i) return;
  i.firstChild.textContent = B.conectat ? '✓ Telefonul mașinii e conectat. ' : 'Pe telefonul de pe mașină: lasă IP Webcam pornit, deschide în Chrome ';
  i.style.color = B.conectat ? '#2e7d32' : '#465072';
}
setInterval(async () => { try { const j = await cere('/boxa/stare'); if (j.conectat !== B.conectat) { B.conectat = j.conectat; boxaUi(); } } catch (e) { } }, 5000);

function claxon() {
  const s = bSunet.value;
  if (B.conectat) boxa('claxon', { sunet: s }).catch(() => claxonLocal(s)); else claxonLocal(s);
  gStat('📯 Claxon', '#9cf');
}
// buton de claxon lângă viteze (se vede și pe telefon, la „Condus”) + tasta H
const bHorn = el('button', { id: 'xHorn', className: 'bw', textContent: '📯 Claxon' });
bHorn.onclick = claxon;
($('spdP') || $('dbg')).after(bHorn);
addEventListener('keydown', e => { if ((e.key === 'h' || e.key === 'H') && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) claxon(); });

// vocea ghidului: dacă e bifat, o redă telefonul mașinii, nu pagina
const presentVechi = window.present, stopVechi = window.stopTalk;
let urmarire = null;
window.present = function (text) {
  if (!(bOn.checked && B.conectat && gVoice.checked)) return presentVechi(text);
  stopVechi(); $('bubble').textContent = text; G.speaking = true; showSub(text);
  boxa('tts', { text: text.slice(0, 600) }).then(j => {
    if (!j.conectat) { G.speaking = false; return presentVechi(text); }
    const t0 = Date.now(); clearInterval(urmarire);
    urmarire = setInterval(async () => {
      try { const s = await cere('/boxa/stare'); if ((!s.vorbeste && Date.now() - t0 > 1200) || Date.now() - t0 > 120000) { clearInterval(urmarire); G.speaking = false; showSub(''); } }
      catch (e) { clearInterval(urmarire); G.speaking = false; }
    }, 500);
  }).catch(() => { G.speaking = false; presentVechi(text); });
};
window.stopTalk = function () { stopVechi(); clearInterval(urmarire); if (bOn.checked && B.conectat) boxa('stop').catch(() => { }); };

$('bSay').onclick = () => { const t = $('bTxt').value.trim(); if (!t) return; $('bTxt').value = ''; if (B.conectat) boxa('tts', { text: t }).catch(e => gStat('✗ ' + e.message, '#e66')); else presentVechi(t); };
$('bTxt').onkeydown = e => { if (e.key === 'Enter') $('bSay').click(); };
$('bTest').onclick = () => boxa('test').then(j => gStat(j.conectat ? '✓ Ar trebui să auzi telefonul mașinii' : '✗ Telefonul mașinii nu e conectat (deschide /boxa pe el)', j.conectat ? '#7c7' : '#e66')).catch(e => gStat('✗ ' + e.message, '#e66'));
$('bQr').onclick = () => arataQr('boxa');

// stație: ții apăsat, vorbești, la eliberare mesajul se aude din mașină
let rec = null, buc = [];
async function startTalk(e) {
  e.preventDefault();
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { gStat('✗ Microfonul nu e disponibil în pagina asta (folosește „Spune” cu text)', '#e66'); return; }
  try {
    const st = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    buc = []; rec = new MediaRecorder(st); rec.ondataavailable = d => buc.push(d.data);
    rec.onstop = async () => {
      st.getTracks().forEach(t => t.stop());
      const blob = new Blob(buc, { type: rec.mimeType || 'audio/webm' });
      if (blob.size < 2000) return;
      try { const r = await fetch(SRV + '/boxa/audio', { method: 'POST', headers: { 'Content-Type': blob.type }, body: blob }); const j = await r.json(); gStat(j.conectat ? '🎙 Mesaj trimis la Mecu' : '✗ Telefonul mașinii nu e conectat', j.conectat ? '#7c7' : '#e66'); }
      catch (er) { gStat('✗ ' + er.message, '#e66'); }
    };
    rec.start(); $('bTalk').classList.add('rec'); $('bTalk').textContent = '🔴 Vorbește… (eliberează ca să trimiți)';
  } catch (er) { gStat('✗ Microfon: ' + er.message, '#e66'); }
}
function stopTalkRec() { if (rec && rec.state === 'recording') rec.stop(); $('bTalk').classList.remove('rec'); $('bTalk').textContent = '🎙 Ține apăsat și vorbește prin Mecu'; }
$('bTalk').addEventListener('pointerdown', startTalk);
['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => $('bTalk').addEventListener(ev, stopTalkRec));

// ================= MOD COPII =================
const K = { on: false, vitezaVeche: null };
function modCopii(on, tacut) {
  K.on = on; lsW('copii', on ? '1' : '0');
  document.body.classList.toggle('copii', on); $('dKids').classList.toggle('act', on);
  cere('/copii?on=' + (on ? 1 : 0)).catch(() => { });
  if (on) {
    K.vitezaVeche = spd.value; if (+spd.value > 45) { spd.value = 35; spdUi(); }
    ['pzOn', 'obOn'].forEach(id => { const c = $(id); if (c && !c.checked) { c.checked = true; c.dispatchEvent(new Event('change')); } });  // siguranță maximă
    if (bSunet.value === 'clasic') { bSunet.value = 'vesel'; }
    if (!tacut) {
      confetti(); present(T('Salut, copii! Eu sunt Mecu, robotul-ghid al muzeului. Azi mergem împreună într-o aventură printre comori vechi! Cine e gata? Ridicați mâna!',
        'Hi kids! I am Mecu, the museum robot guide. Today we go on an adventure among old treasures! Who is ready? Raise your hand!'));
    }
  } else {
    if (K.vitezaVeche) { spd.value = K.vitezaVeche; spdUi(); }
    bSunet.value = ls('bSunet', 'clasic');
    if (!tacut) present(T('Am trecut înapoi la modul normal.', 'Back to normal mode.'));
  }
}
// în modul copii viteza maximă e 50%
spd.addEventListener('input', () => { if (K.on && +spd.value > 50) { spd.value = 50; spdUi(); } });
document.addEventListener('click', e => { if (K.on && e.target.closest('#spdP button') && +spd.value > 50) { spd.value = 50; spdUi(); } }, true);
// răspuns corect la quiz în modul copii: confetti + sunet vesel
document.addEventListener('click', e => {
  const b = e.target.closest('.xopt'); if (!b || !K.on) return;
  setTimeout(() => { if (b.classList.contains('ok')) { confetti(40); claxonLocal('melodie'); } }, 60);
});

// ================= POZĂ SUVENIR =================
const count = el('div', { id: 'dCount' }), flash = el('div', { id: 'dFlash' });
document.body.append(count, flash);
let ultimaPoza = null;
function dialogSuvenir() {
  if (!camTarget) { gStat(T('Camera nu e conectată', 'Camera not connected'), '#e66'); return; }
  deschide(`<h2>📸 Poză suvenir</h2>
   <div class="xs">Mecu face o poză cu camera de pe mașină, îi pune o ramă cu numele muzeului și data, apoi apare un cod QR ca s-o descarci pe telefon.</div>
   <label class="xs" style="display:block;margin-top:10px">Numele de pe poză (opțional)<input type="text" id="sNume" value="${(U.name || '').replace(/"/g, '')}"></label>
   <label class="xs" style="display:flex;gap:8px;align-items:center;margin-top:8px"><input type="checkbox" id="sBlit"> Bliț (lanterna telefonului)</label>
   <div class="xrow"><button class="b3 bg" id="sGo">📸 Fă poza (3, 2, 1…)</button><button class="bw" id="sX">Închide</button></div>
   <div id="dSuv"></div>`);
  $('sX').onclick = inchide;
  $('sGo').onclick = () => fotografiaza($('sNume').value.trim(), $('sBlit').checked);
}
async function fotografiaza(nume, blit) {
  inchide(); stopTalk();
  present(T(K.on ? 'Toată lumea zâmbește! Spuneți: brânză!' : 'Zâmbiți, vă rog! Fac poza la trei.', K.on ? 'Everybody smile! Say cheese!' : 'Smile please! Photo on three.'));
  await new Promise(r => setTimeout(r, 2200));
  count.style.display = 'flex';
  for (const n of [3, 2, 1]) {
    count.textContent = n; if (B.conectat) boxa('bip').catch(() => { }); tonLocal(880, 0, .12, 'square', .12);
    await new Promise(r => setTimeout(r, 900));
  }
  count.textContent = '📸';
  try {
    const p = cere(`/suvenir?cam=${enc(camTarget)}&titlu=${enc(G.lastTitle || '')}&nume=${enc(nume)}&copii=${K.on ? 1 : 0}&blit=${blit ? 1 : 0}`);
    flash.style.transition = 'none'; flash.style.opacity = 1; setTimeout(() => { flash.style.transition = 'opacity .6s'; flash.style.opacity = 0; }, 80);
    const j = await p; count.style.display = 'none'; ultimaPoza = j;
    if (K.on) confetti();
    present(T('Gata! Arată foarte bine. Scanați codul ca să luați poza acasă.', 'Done! Looks great. Scan the code to take the photo home.'));
    deschide(`<h2>📸 Poza voastră</h2><div id="dSuv"><img src="${SRV + j.local}" alt="poză suvenir"></div>
      <div class="dQr" id="sQr"></div><div class="xs" style="text-align:center">Scanează cu telefonul (în același Wi-Fi) ca s-o descarci.</div>
      <div class="xrow"><a class="b3 bg" style="display:flex;align-items:center;justify-content:center;text-decoration:none;flex:1 1 140px;height:44px;border-radius:10px" href="${SRV + j.local}" download="Mecu_${j.fisier}">⬇ Descarcă</a>
      <button class="bw" id="sAgain">Încă una</button><button class="bw" id="sX">Închide</button></div>`);
    $('sX').onclick = inchide; $('sAgain').onclick = dialogSuvenir;
    qrIn($('sQr'), j.link);
  } catch (e) { count.style.display = 'none'; gStat('✗ Poza: ' + e.message, '#e66'); }
}

// ================= CODURI QR =================
let qrLib = null;                          // generator local (qr.js de pe PC), merge și fără internet
function incarcaQr() {
  if (qrLib) return qrLib;
  qrLib = new Promise((ok, ko) => {
    if (window.qrSvg) return ok(window.qrSvg);
    const s = el('script', { src: SRV + '/qr.js' });
    s.onload = () => ok(window.qrSvg); s.onerror = () => { qrLib = null; ko(new Error('nu pot încărca qr.js (repornește serverul ghid)')); };
    document.head.appendChild(s);
  });
  return qrLib;
}
async function qrIn(div, text) {
  try { div.innerHTML = (await incarcaQr())(text); div.title = text; }
  catch (e) { div.innerHTML = `<div class="xs" style="text-align:center">✗ ${e.message}<br>${text}</div>`; }
}
const linkuri = {
  exponat: () => G.lastId ? [BAZA + '/fisa?id=' + enc(G.lastId) + '&lang=' + gLang.value, T('Fișa exponatului: ', 'Exhibit page: ') + (G.lastTitle || '')] : null,
  poza: () => ultimaPoza ? [ultimaPoza.link, T('Ultima poză suvenir', 'Last souvenir photo')] : null,
  boxa: () => [BAZA + '/boxa', T('Deschide pe telefonul de pe mașină → „Pornește boxa”', 'Open on the car phone → "Start speaker"')],
  pagina: () => [location.href.split('#')[0], T('Pagina de control a mașinii (doar pentru personal)', 'Car control page (staff only)')],
};
function arataQr(tab = 'exponat') {
  deschide(`<h2>🔳 Cod QR</h2><div class="dTabs">
     <button data-t="exponat">🖼 Exponatul</button><button data-t="poza">📸 Poza</button><button data-t="boxa">🔊 Telefon mașină</button><button data-t="pagina">🎮 Control</button></div>
   <div class="dQr" id="qBig"></div><div id="qTxt" class="xs" style="text-align:center;word-break:break-all"></div>
   <label class="xs" style="display:flex;gap:8px;align-items:center;margin-top:10px"><input type="checkbox" id="qMini"> Arată mereu în colțul ecranului codul exponatului curent (pentru vizitatori)</label>
   <div class="xs" style="margin-top:6px">Telefonul care scanează trebuie să fie în aceeași rețea Wi-Fi ca mașina.</div>
   <div class="xrow"><button class="bw" id="qX">Închide</button></div>`);
  const arata = t => {
    box().querySelectorAll('.dTabs button').forEach(b => b.classList.toggle('act', b.dataset.t === t));
    const l = linkuri[t]();
    if (!l) { $('qBig').innerHTML = ''; $('qTxt').textContent = t === 'exponat' ? T('Întâi întreabă „Ce e asta?” la un exponat.', 'Ask "What is this?" first.') : T('Încă nu ai făcut nicio poză.', 'No photo yet.'); return; }
    qrIn($('qBig'), l[0]); $('qTxt').innerHTML = `<b>${l[1]}</b><br>${l[0]}`;
  };
  box().querySelectorAll('.dTabs button').forEach(b => b.onclick = () => arata(b.dataset.t));
  $('qMini').checked = ls('qMini', '0') === '1';
  $('qMini').onchange = () => { lsW('qMini', $('qMini').checked ? '1' : '0'); actMini(true); };
  $('qX').onclick = inchide; arata(tab);
}
// QR mic, permanent, în colț: se schimbă singur când Mecu prezintă alt exponat
const mini = el('div', { id: 'dQrMini', title: T('Scanează pentru detalii', 'Scan for details') });
document.body.appendChild(mini);
mini.onclick = () => arataQr('exponat');
let miniId = null;
function actMini(fortat) {
  const on = ls('qMini', '0') === '1' && G.lastId;
  mini.style.display = on ? 'block' : 'none';
  if (!on || (!fortat && miniId === G.lastId)) return;
  miniId = G.lastId; mini.innerHTML = '<span></span><div></div>';
  qrIn(mini.firstChild, BAZA + '/fisa?id=' + enc(G.lastId) + '&lang=' + gLang.value);
  mini.lastChild.textContent = '📱 ' + T('Scanează: ', 'Scan: ') + (G.lastTitle || '').slice(0, 40);
}
setInterval(() => actMini(false), 1500);

// ================= butoanele din pagină =================
const row = el('div', { id: 'dRow' });
row.append(
  el('button', { className: 'bw', id: 'dKids', textContent: '🧒 Mod copii', onclick: () => modCopii(!K.on) }),
  el('button', { className: 'bw', id: 'dSuvB', textContent: '📸 Poză suvenir', onclick: dialogSuvenir }),
  el('button', { className: 'bw', id: 'dQrB', textContent: '🔳 Cod QR', onclick: () => arataQr('exponat') }),
);
($('xBtnOchi') ? $('xBtnOchi').parentElement : $('qCtx')).after(row);
if (ls('copii', '0') === '1') modCopii(true, true);

// comenzi vocale noi: „claxonează”, „fă o poză”, „mod copii”, „arată codul”
const comandaVeche = window.comanda;
if (typeof comandaVeche === 'function') {
  window.comanda = function (t, ...rest) {
    const s = String(t || '').toLowerCase();
    if (/claxon|claxonea|\bbip\b|honk/.test(s)) { claxon(); return true; }
    if (/(fă|fa|faceți|faci)\s+(o\s+)?poz|poz[aă] suvenir|take a (photo|picture)/.test(s)) { fotografiaza(U.name || '', false); return true; }
    if (/mod(ul)? (pentru )?copii|kids mode/.test(s)) { modCopii(!/opre|dezactiv|normal|off/.test(s)); return true; }
    if (/cod(ul)? qr|arat[aă] codul/.test(s)) { arataQr('exponat'); return true; }
    return comandaVeche.call(this, t, ...rest);
  };
  for (const k of Object.keys(comandaVeche)) window.comanda[k] = comandaVeche[k];
}
window.MECU_DISTRACTIE = { claxon, confetti, modCopii, arataQr, fotografiaza, boxa, boxaActiva: () => bOn.checked && B.conectat, get copii() { return K.on; } };
gStat('✓ Mod copii, poză suvenir, claxon, coduri QR – gata', '#7c7');
