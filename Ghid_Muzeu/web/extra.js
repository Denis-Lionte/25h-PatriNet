// extra.js – funcții în plus pentru pagina mașinii (încărcat de pe serverul ghidului):
// recunoaștere fețe pentru profiluri, quiz la final de tur, tur personalizat, link la statistici.
const SRV = G.url;
const enc = encodeURIComponent;
const EN = () => gLang.value === 'en';
const T = (ro, en) => (EN() ? en : ro);
async function cere(path) {
  const r = await fetch(SRV + path, { cache: 'no-store' });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.eroare) throw new Error(j.eroare || ('eroare ' + r.status));
  return j;
}
const el = (tag, attrs = {}, html = '') => { const e = document.createElement(tag); Object.assign(e, attrs); if (html) e.innerHTML = html; return e; };

// ---------- stiluri ----------
document.head.appendChild(el('style', {}, `
#xModal{position:fixed;inset:0;z-index:40;background:#10183088;display:none;align-items:center;justify-content:center;padding:14px}
#xModal.on{display:flex}
#xBox{background:#fff;border-radius:16px;max-width:560px;width:100%;max-height:90vh;overflow:auto;padding:20px 22px;box-shadow:0 20px 50px #0005}
#xBox h2{margin:0 0 6px;font-family:'Noto Serif',Georgia,serif;color:var(--g);font-size:23px}
#xBox .xs{font-size:13px;color:var(--mut)}
.xopt{display:block;width:100%;text-align:left;margin:8px 0;padding:12px 14px;border:1px solid var(--bd);border-radius:11px;background:#fff;font-size:15px;font-weight:500;cursor:pointer}
.xopt:hover{border-color:var(--g)}
.xopt.ok{background:#e7f5ea;border-color:#2e7d32;color:#1b5e20;font-weight:700}
.xopt.ko{background:#fdecec;border-color:#c62828;color:#8e1c1c}
.xrow{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}
.xrow>button{flex:1 1 140px;height:44px}
#xBox input[type=text],#xBox select{width:100%;height:44px;border:1px solid var(--bd);border-radius:10px;padding:0 12px;font-size:15px;margin-top:4px}
.xchips{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
.xchips button{border:1px solid var(--bd);background:var(--cr);border-radius:20px;padding:6px 12px;font-size:13px;cursor:pointer}
#xToast{position:fixed;left:50%;transform:translateX(-50%);bottom:90px;z-index:35;background:var(--g);color:#fff;border-radius:12px;padding:10px 14px;display:none;gap:10px;align-items:center;box-shadow:0 8px 24px #0004;font-weight:600}
#xToast button{background:#fff;color:var(--g);border:none;border-radius:8px;padding:7px 12px;font-weight:700;cursor:pointer}
`));
const modal = el('div', { id: 'xModal' }, '<div id="xBox"></div>');
document.body.appendChild(modal);
modal.addEventListener('click', e => { if (e.target === modal) inchide(); });
const box = () => document.getElementById('xBox');
function deschide(html) { box().innerHTML = html; modal.classList.add('on'); }
function inchide() { modal.classList.remove('on'); Q2.activ = false; }
const toast = el('div', { id: 'xToast' }); document.body.appendChild(toast);
function arataToast(text, buton, fn) {
  toast.innerHTML = ''; toast.append(el('span', { textContent: text }));
  const b = el('button', { textContent: buton }); b.onclick = () => { toast.style.display = 'none'; fn(); };
  const x = el('button', { textContent: '✕' }); x.onclick = () => { toast.style.display = 'none'; };
  toast.append(b, x); toast.style.display = 'flex';
  clearTimeout(arataToast.t); arataToast.t = setTimeout(() => { toast.style.display = 'none'; }, 20000);
}

// ---------- butoane noi în pagină ----------
const rand = el('div', { className: 'xrow' });
rand.style.marginTop = '10px';
const bQuiz = el('button', { className: 'bw', id: 'xBtnQuiz', textContent: '🧠 Quiz' });
const bTur = el('button', { className: 'b3 bg', id: 'xBtnTur', textContent: '🗺 Tur personalizat' });
const bOchi = el('button', { className: 'bw', id: 'xBtnOchi', textContent: '👁 Control din ochi' });
bOchi.style.flexBasis = '100%';
rand.append(bTur, bQuiz, bOchi);
document.head.appendChild(el('style', {}, '#xBtnOchi.act{background:var(--g);color:#fff;border-color:var(--g)}'));
bOchi.onclick = () => comutaOchi();
function comutaOchi() {
  if (window.OCHI) { if (OCHI.on) OCHI.opreste(); else { OCHI.porneste(); bOchi.classList.add('act'); } if (OCHI.on) bOchi.classList.add('act'); else bOchi.classList.remove('act'); return; }
  bOchi.classList.add('act'); gStat('👁 Încarc controlul din ochi…', '#9cf');
  const sc = el('script', { type: 'module', src: SRV + '/ochi.js?v=' + Date.now() });
  sc.onerror = () => { bOchi.classList.remove('act'); gStat('✗ Nu pot încărca ochi.js (repornește serverul ghid)', '#e66'); };
  document.head.appendChild(sc);
}
document.getElementById('qCtx').after(rand);
bQuiz.onclick = () => porneQuiz();
bTur.onclick = () => dialogTur();
const nav = document.querySelector('header nav');
if (nav) { const b = el('button', { textContent: 'Statistici' }); b.onclick = () => window.open(SRV + '/stat', '_blank'); nav.appendChild(b); }

// secțiunea „VIZITATORI” în Setări
const sec = el('section', {}, `<h3>VIZITATORI</h3>
 <label><input type="checkbox" id="fOn">Recunoaște vizitatorii după față (salut + profil automat)</label>
 <div class="row"><button id="fLearn" class="bw sv" style="flex:1">📸 Învață fața profilului ales</button><button id="fDel" class="bw sv">Șterge fața</button></div>
 <div id="fInfo" style="font-size:12px;color:#465072;line-height:1.45">Nu se păstrează poze: doar o „amprentă” numerică a feței, pe PC-ul tău. Cere acordul persoanei înainte.</div>
 <button id="sLink" class="bw sv" style="width:100%">📊 Statistici muzeu</button>`);
const masc = [...document.querySelectorAll('#set h3')].find(h => /MASCOTA/.test(h.textContent));
(masc ? masc.parentElement : document.getElementById('setOk')).before(sec);
document.getElementById('sLink').onclick = () => window.open(SRV + '/stat', '_blank');

// ---------- vocea lui Mecu (bărbat) ----------
const rVox = document.getElementById('gVox').closest('.row') || document.getElementById('gVox').parentElement;
const lVoce = el('label', {}, `Vocea lui Mecu<select id="xVoce">
  <option value="emil">Emil – bărbat, foarte naturală (online)</option>
  <option value="mihai">Mihai – bărbat (offline)</option>
  <option value="liana">Liana – femeie (offline)</option></select>`);
rVox.after(lVoce);
const xVoce = document.getElementById('xVoce');
document.getElementById('gVox').options[0].textContent = 'Voce PC (aleasă mai jos)';
cere('/voce').then(j => { xVoce.value = j.voce; if (!j.online) xVoce.options[0].textContent += ' – instalează cu 12_voce_barbat.bat'; }).catch(() => { });
xVoce.onchange = async () => {
  try {
    await cere('/voce?v=' + xVoce.value);
    document.getElementById('gVox').value = 'pc'; lsSet('gVox', 'pc');
    present(xVoce.value === 'liana' ? T('Bună! Așa sună vocea Liana.', 'Hi! This is the Liana voice.') : T('Salut! Eu sunt Mecu. Așa sună vocea mea acum.', 'Hi! I am Mecu. This is my voice now.'));
  } catch (e) { gStat('✗ ' + e.message, '#e66'); }
};

// ================= RECUNOAȘTERE FEȚE =================
const fOn = document.getElementById('fOn');
fOn.checked = lsGet('fOn', '0') === '1';
fOn.onchange = () => { lsSet('fOn', fOn.checked ? '1' : '0'); if (fOn.checked) verificaFete(); };
const salutat = {};
async function verificaFete() {
  try { await cere('/fata/lista'); return true; }
  catch (e) { fOn.checked = false; lsSet('fOn', '0'); document.getElementById('fInfo').textContent = '✗ ' + e.message; return false; }
}
document.getElementById('fLearn').onclick = async () => {
  if (!U.name) { gStat(T('Alege sau creează întâi un profil (sus)', 'Pick or create a profile first'), '#e9b44c'); setOpen(false); return; }
  if (!camTarget) { gStat(T('Camera nu e conectată', 'Camera not connected'), '#e66'); return; }
  const info = document.getElementById('fInfo');
  info.textContent = T('Privește spre camera mașinii, la ~1 m… (3 secunde)', 'Look at the car camera from ~1 m… (3 seconds)');
  try {
    const j = await cere(`/fata/invata?nume=${enc(U.name)}&cam=${enc(camTarget)}`);
    info.textContent = T(`✓ Am învățat fața lui ${U.name} (${j.imagini} imagini).`, `✓ Learned ${U.name}'s face (${j.imagini} images).`);
    present(T(`Gata, ${U.name}! Data viitoare te recunosc.`, `Done, ${U.name}! I will recognise you next time.`));
    salutat[U.name] = Date.now();
  } catch (e) { info.textContent = '✗ ' + e.message; }
};
document.getElementById('fDel').onclick = async () => {
  if (!U.name) return;
  try { await cere(`/fata/sterge?nume=${enc(U.name)}`); document.getElementById('fInfo').textContent = T('Fața profilului a fost ștearsă.', 'Face data deleted.'); } catch (e) { }
};
setInterval(async () => {
  if (!fOn.checked || !camTarget || G.speaking || G.busy || (window.NAV && NAV.on) || modal.classList.contains('on')) return;
  if (verificaFete.ocupat) return; verificaFete.ocupat = true;
  try {
    const j = await cere(`/fata/cine?cam=${enc(camTarget)}`);
    const n = j.nume;
    if (n && Date.now() - (salutat[n] || 0) > 10 * 60 * 1000) {
      salutat[n] = Date.now();
      fetch(`${SRV}/fata/cine?cam=${enc(camTarget)}&log=1`).catch(() => { });
      if (U.name !== n && [...uSel.options].some(o => o.value === n)) { uSel.value = n; await uSel.onchange(); }
      let fraza = T(`Bună, ${n}! Mă bucur să te văd.`, `Hello, ${n}! Nice to see you.`);
      try {
        const p = await cere('/profil?nume=' + enc(n));
        const ult = (p.istoric || []).find(h => h.id);
        if (ult) fraza = T(`Bună, ${n}! Mă bucur să te revăd. Data trecută ai văzut ${ult.titlu}. Ai văzut până acum ${p.vazute} exponate. Continuăm?`,
          `Welcome back, ${n}! Last time you saw ${ult.titlu}. You have seen ${p.vazute} exhibits so far. Shall we continue?`);
      } catch (e) { }
      present(fraza); gStat('👋 ' + T('Recunoscut: ', 'Recognised: ') + n, '#7c7');
    }
  } catch (e) { if (/instalat/.test(e.message)) { fOn.checked = false; document.getElementById('fInfo').textContent = '✗ ' + e.message; } }
  finally { verificaFete.ocupat = false; }
}, 4000);

// ================= QUIZ =================
const Q2 = { activ: false, qs: [], i: 0, scor: 0, raspuns: false };
async function porneQuiz(ids, dupaTur) {
  ids = ids || [...G.vz];
  deschide(`<h2>🧠 ${T('Quiz', 'Quiz')}</h2><div class="xs">${T('Pregătesc întrebările despre ce ai văzut…', 'Preparing questions about what you saw…')}</div>`);
  try {
    const j = await cere(`/quiz?ids=${enc(ids.join(','))}&lang=${gLang.value}&user=${enc(U.name || '')}`);
    Q2.qs = j.intrebari; Q2.i = 0; Q2.scor = 0; Q2.activ = true;
    if (dupaTur) present(T(`Gata turul! Hai să vedem ce ai reținut: ${Q2.qs.length} întrebări.`, `Tour finished! Let's see what you remember: ${Q2.qs.length} questions.`));
    setTimeout(intrebare, dupaTur ? 3500 : 0);
  } catch (e) {
    box().innerHTML = `<h2>🧠 Quiz</h2><p>✗ ${esc(e.message)}</p><div class="xrow"><button class="bw" id="xX">${T('Închide', 'Close')}</button></div>`;
    document.getElementById('xX').onclick = inchide;
  }
}
window.quizFinal = (ids, dupaTur) => porneQuiz(ids, dupaTur);
function intrebare() {
  const q = Q2.qs[Q2.i]; Q2.raspuns = false;
  box().innerHTML = `<div class="xs">${T('Întrebarea', 'Question')} ${Q2.i + 1} / ${Q2.qs.length} · ${T('scor', 'score')} ${Q2.scor}</div>
    <h2>${esc(q.q)}</h2>${q.opt.map((o, k) => `<button class="xopt" data-k="${k}">${'ABCD'[k]}. ${esc(o)}</button>`).join('')}
    <div id="xExp" class="xs" style="margin-top:8px"></div><div class="xrow"><button class="bw" id="xX">${T('Închide', 'Close')}</button><button class="b3 bg" id="xNext" style="display:none">${T('Mai departe', 'Next')}</button></div>`;
  box().querySelectorAll('.xopt').forEach(b => b.onclick = () => alege(+b.dataset.k));
  document.getElementById('xX').onclick = inchide;
  document.getElementById('xNext').onclick = () => { Q2.i++; Q2.i < Q2.qs.length ? intrebare() : final(); };
  present(q.q);
}
function alege(k) {
  if (Q2.raspuns || !Q2.activ) return;
  Q2.raspuns = true; const q = Q2.qs[Q2.i], bun = k === q.corect;
  if (bun) Q2.scor++;
  box().querySelectorAll('.xopt').forEach(b => { const n = +b.dataset.k; if (n === q.corect) b.classList.add('ok'); else if (n === k) b.classList.add('ko'); });
  document.getElementById('xExp').textContent = (bun ? '✓ ' : '✗ ') + (q.explicatie || '');
  document.getElementById('xNext').style.display = '';
  present(bun ? T('Corect! ', 'Correct! ') + (q.explicatie || '') : T('Nu chiar. Răspunsul corect: ', 'Not quite. The answer is: ') + q.opt[q.corect] + '. ' + (q.explicatie || ''));
}
function final() {
  const n = Q2.qs.length, s = Q2.scor;
  fetch(`${SRV}/quiz/scor?user=${enc(U.name || '')}&scor=${s}&total=${n}`).catch(() => { });
  const msg = s === n ? T('Perfect! Ai fost foarte atent.', 'Perfect! You were very attentive.') : s >= n / 2 ? T('Foarte bine!', 'Well done!') : T('Data viitoare iese și mai bine!', 'Next time will be even better!');
  box().innerHTML = `<h2>🏆 ${s} / ${n}</h2><p style="font-size:16px">${msg}</p><div class="xrow"><button class="bw" id="xX">${T('Închide', 'Close')}</button><button class="b3 bg" id="xAgain">${T('Alt quiz', 'Another quiz')}</button></div>`;
  document.getElementById('xX').onclick = inchide;
  document.getElementById('xAgain').onclick = () => porneQuiz();
  present(T(`Ai răspuns corect la ${s} din ${n} întrebări. `, `You got ${s} out of ${n} right. `) + msg);
  Q2.activ = false;
}
// tur automat (fără AR) oprit după cel puțin 3 exponate: propunem un quiz
gAuto.addEventListener('change', () => {
  if (!gAuto.checked && !(window.AR && window.AR.on) && G.vz.size >= 3)
    arataToast(T('Ai văzut ' + G.vz.size + ' exponate. Un mic quiz?', 'You saw ' + G.vz.size + ' exhibits. A quick quiz?'), '🧠 Quiz', () => porneQuiz());
  if (gAuto.checked) fetch(`${SRV}/stat/tur?fel=${window.AR && window.AR.on ? 'ar' : 'automat'}&user=${enc(U.name || '')}`).catch(() => { });
});

// ================= TUR AUTOMAT ÎN SPAȚIUL REAL: Mecu merge singur de la un exponat la altul =================
const secTur = el('label', {}, '<input type="checkbox" id="xTurMers" checked>La tur, Mecu merge singur între exponate (explorează încăperea)');
document.getElementById('gAuto').closest('label').after(secTur);
const xTurMers = document.getElementById('xTurMers');
xTurMers.checked = lsGet('turMers', '1') === '1';
xTurMers.onchange = () => lsSet('turMers', xTurMers.checked ? '1' : '0');
const TR = { ocupat: false, pauza: 0 };
setInterval(async () => {
  if (!gAuto.checked || !xTurMers.checked || (window.AR && window.AR.on) || TR.ocupat || !camTarget) return;
  if ((window.NAV && NAV.on) || G.speaking || G.busy) { TR.pauza = Date.now(); return; }
  if (Date.now() - TR.pauza < 3000) return;                 // pauză după fiecare poveste
  TR.ocupat = true;
  try {
    const n = await navLoad();
    await n.next();
    if (n.intrerupt) { gAuto.checked = false; gAuto.dispatchEvent(new Event('change')); gStat(T('Tur oprit (control manual)', 'Tour stopped (manual control)'), '#e9b44c'); }
  } catch (e) { gStat('✗ ' + e.message, '#e66'); }
  finally { TR.ocupat = false; TR.pauza = Date.now(); }
}, 1000);

// ================= TUR PERSONALIZAT =================
function dialogTur() {
  const idei = EN() ? ['painted monasteries', 'statues of Bucovina', 'Romanian painting', 'medieval history', 'churches'] :
    ['mănăstiri pictate', 'statui din Bucovina', 'pictură românească', 'istorie medievală', 'biserici de lemn'];
  deschide(`<h2>🗺 ${T('Tur personalizat', 'Custom tour')}</h2>
    <div class="xs">${T('Spune despre ce vrei turul și cât timp ai. Mecu alege exponatele, le așază în galeria 3D și te duce pe rând la ele.', 'Tell me the topic and how much time you have. Mecu picks the exhibits, places them in the 3D gallery and takes you to each one.')}</div>
    <label style="display:block;margin-top:12px;font-weight:600">${T('Despre ce?', 'About what?')}<input type="text" id="xSub" placeholder="${T('ex: mănăstiri pictate', 'e.g. painted monasteries')}"></label>
    <div class="xchips">${idei.map(i => `<button data-v="${esc(i)}">${esc(i)}</button>`).join('')}</div>
    <label style="display:block;margin-top:12px;font-weight:600">${T('Cât timp?', 'How long?')}<select id="xMin"><option value="5">5 min (~2-3 ${T('exponate', 'exhibits')})</option><option value="10" selected>10 min (~4)</option><option value="15">15 min (~6)</option><option value="20">20 min (~8)</option><option value="30">30 min (~12)</option></select></label>
    <div class="xrow"><button class="bw" id="xX">${T('Renunță', 'Cancel')}</button><button class="b3 bg" id="xGo">${T('Pornește turul', 'Start tour')}</button></div>`);
  box().querySelectorAll('.xchips button').forEach(b => b.onclick = () => { document.getElementById('xSub').value = b.dataset.v; });
  document.getElementById('xX').onclick = inchide;
  document.getElementById('xGo').onclick = () => { const s = document.getElementById('xSub').value.trim(); if (s) turPersonalizat(s, document.getElementById('xMin').value); };
  setTimeout(() => document.getElementById('xSub').focus(), 50);
}
async function asteaptaAR() {
  if (window.AR && window.AR.st) { if (!window.AR.on) window.AR.toggle(true); return window.AR; }
  window.AR_FARA_AUTOGEN = true;
  document.getElementById('arBtn').click();
  for (let i = 0; i < 150 && !(window.AR && window.AR.st); i++) await new Promise(r => setTimeout(r, 100));
  window.AR_FARA_AUTOGEN = false;
  if (!(window.AR && window.AR.st)) throw new Error(T('Galeria AR nu s-a încărcat', 'AR gallery did not load'));
  return window.AR;
}
async function turPersonalizat(cerere, minute) {
  deschide(`<h2>🗺 ${T('Tur personalizat', 'Custom tour')}</h2><div class="xs">${T('Caut exponatele potrivite pentru', 'Finding exhibits for')} „${esc(cerere)}”…</div>`);
  try {
    const r = await cere(`/tur?cerere=${enc(cerere)}&minute=${enc(minute || '')}&lang=${gLang.value}&user=${enc(U.name || '')}`);
    box().innerHTML = `<h2>🗺 ${esc(r.subiect)}</h2><div class="xs">${r.minute} min · ${r.exponate.length} ${T('exponate', 'exhibits')}</div>
      <ol style="padding-left:20px;line-height:1.6">${r.exponate.map(e => `<li>${esc(e.titlu)}${e.autor ? ' <span class="xs">· ' + esc(e.autor) + '</span>' : ''}</li>`).join('')}</ol>
      <div class="xs">${T('Le așez acum în galeria 3D…', 'Placing them in the 3D gallery…')}</div>`;
    const ar = await asteaptaAR();
    await ar.genereazaLista(r.exponate);
    inchide();
    present(T(`Am pregătit un tur de ${r.exponate.length} exponate despre ${r.subiect}. Pornim!`, `I prepared a tour of ${r.exponate.length} exhibits about ${r.subiect}. Let's go!`));
    gAuto.checked = true; gAuto.dispatchEvent(new Event('change'));
  } catch (e) {
    box().innerHTML = `<h2>🗺 ${T('Tur personalizat', 'Custom tour')}</h2><p>✗ ${esc(e.message)}</p><div class="xrow"><button class="bw" id="xX">${T('Închide', 'Close')}</button><button class="b3 bg" id="xAgain">${T('Încearcă altceva', 'Try another')}</button></div>`;
    document.getElementById('xX').onclick = inchide; document.getElementById('xAgain').onclick = dialogTur;
  }
}

// ================= MIȘCĂRI SPUSE LIBER („vino mai aproape”, „mergi lateral 5 cm”, „dă-te înapoi”) =================
const NUMERE = { un: 1, unu: 1, una: 1, o: 1, doi: 2, doua: 2, trei: 3, patru: 4, cinci: 5, sase: 6, sapte: 7, opt: 8, noua: 9, zece: 10,
  cincisprezece: 15, douazeci: 20, treizeci: 30, patruzeci: 40, cincizeci: 50, saizeci: 60, sapte_zeci: 70, optzeci: 80, nouazeci: 90, suta: 100, jumatate: 0.5 };
function valoare(t, unit) {                      // „5 cm”, „cinci centimetri”, „jumătate de metru”, „90 de grade”
  const re = new RegExp('(\\d+(?:[.,]\\d+)?|' + Object.keys(NUMERE).join('|') + ')\\s*(?:de\\s+)?' + unit);
  const m = t.match(re); if (!m) return null;
  const n = /\d/.test(m[1]) ? parseFloat(m[1].replace(',', '.')) : NUMERE[m[1]];
  return n;
}
const CUVINTE_MERS = / (mergi|merge|mergem|du te|du ma|da te|deplaseaza|misca|muta|vino|apropie|aproape|departeaza|departe|lateral|laterala|spate|inapoi|inainte|in fata|fata|stanga|dreapta|roteste|intoarce|rasuceste|centimetri|cm|metri|metru|grade|pozitioneaza|aseaza) /;
function executaMiscare(dir, cm, grade) {
  const S = (window.AR && window.AR.S) || { vit: 0.45, rot: 1.6 };
  const sp = Math.max(0.2, +document.getElementById('spd').value / 100), V = 0.5;
  const msDist = m => Math.max(150, Math.min(6000, m / Math.max(0.05, S.vit * sp * V) * 1000));
  const msUnghi = g => Math.max(150, Math.min(6000, (g * Math.PI / 180) / Math.max(0.1, S.rot * sp * V) * 1000));
  let vy = 0, vx = 0, w = 0, ms, frază;
  const d = (cm ?? null) !== null ? cm / 100 : null;
  switch (dir) {
    case 'aproape': {
      const dist = window.ESPDIST > 0 ? Math.max(0, (window.ESPDIST - 30) / 100) : (d ?? 0.4);
      if (dist < 0.05) { present(T('Sunt deja foarte aproape.', 'I am already very close.')); return; }
      vy = V; ms = msDist(Math.min(dist, d ?? 1.5)); frază = T(`Mă apropii ${Math.round(Math.min(dist, d ?? 1.5) * 100)} de centimetri.`, `Moving closer.`); break;
    }
    case 'departe': vy = -V; ms = msDist(d ?? 0.3); frază = T('Mă dau puțin înapoi.', 'Backing up a little.'); break;
    case 'inainte': vy = V; ms = msDist(d ?? 0.3); frază = T('Merg înainte.', 'Moving forward.'); break;
    case 'inapoi': vy = -V; ms = msDist(d ?? 0.3); frază = T('Merg înapoi.', 'Moving back.'); break;
    case 'stanga': vx = -V; ms = msDist(d ?? 0.2); frază = T('Mă mut la stânga.', 'Moving left.'); break;
    case 'dreapta': vx = V; ms = msDist(d ?? 0.2); frază = T('Mă mut la dreapta.', 'Moving right.'); break;
    case 'roteste_stanga': w = -V; ms = msUnghi(grade ?? 45); frază = T('Mă rotesc la stânga.', 'Turning left.'); break;
    case 'roteste_dreapta': w = V; ms = msUnghi(grade ?? 45); frază = T('Mă rotesc la dreapta.', 'Turning right.'); break;
    case 'stop': doStop(); return;
    default: return;
  }
  if (window.NAV && NAV.on) NAV.stop();
  window.unStop(); window.autoCmd = { vy, vx, w };
  clearTimeout(executaMiscare.t); executaMiscare.t = setTimeout(() => { window.autoCmd = null; }, ms);
  gStat('🚗 ' + frază, '#9cf'); $('bubble').textContent = frază;
}
function miscareDirecta(t) {                     // înțelegere locală, fără AI (rapid)
  const cm = valoare(t, '(?:cm|centimetri|centimetru)') ?? ((v => v === null ? null : v * 100)(valoare(t, '(?:m|metri|metru)\\b')));
  const grade = valoare(t, 'grade');
  if (/ (apropie|apropii|vino mai aproape|mai aproape|mai de aproape|langa el|langa ea|langa exponat) /.test(t)) return ['aproape', cm, null];
  if (/ (departeaza|mai departe de|nu asa aproape|prea aproape) /.test(t)) return ['departe', cm, null];
  if (/ (roteste|intoarce|rasuceste|invarte)/.test(t)) {
    if (/ stanga /.test(t)) return ['roteste_stanga', null, grade ?? (/ putin /.test(t) ? 20 : 45)];
    if (/ dreapta /.test(t)) return ['roteste_dreapta', null, grade ?? (/ putin /.test(t) ? 20 : 45)];
  }
  if (/ (lateral|laterala|la stanga|spre stanga|in stanga|stanga) /.test(t) && !/ (roteste|intoarce) /.test(t)) return ['stanga', cm, null];
  if (/ (la dreapta|spre dreapta|in dreapta|dreapta) /.test(t) && / (lateral|laterala|mergi|merge|mergem|muta|deplaseaza|da te) /.test(t)) return ['dreapta', cm, null];
  if (/ (spate|inapoi|da te inapoi|mergi inapoi) /.test(t)) return ['inapoi', cm, null];
  if (/ (inainte|in fata|mergi in fata|mergem in fata) /.test(t)) return ['inainte', cm, null];
  return null;
}
async function miscareCuAI(text) {               // frază mai liberă: întrebăm modelul de pe PC ce mișcare înseamnă
  try {
    const j = await cere('/comanda?text=' + enc(text));
    if (j.miscare && j.directie) { executaMiscare(j.directie, j.cm, j.grade); return true; }
  } catch (e) { }
  return false;
}

// ================= COMENZI VOCALE NOI =================
const comandaVeche = window.comanda;
comandaVeche.__intrebare = (text, dinVoce) => { window.__faraComenzi = true; try { sendQ(text, dinVoce); } finally { window.__faraComenzi = false; } };
window.comanda = function (text, dinVoce) {
  if (window.__faraComenzi) return false;                       // trimis direct ca întrebare
  const t = ' ' + nrm(text) + ' ';
  if (Q2.activ && !Q2.raspuns) {                                     // răspuns la quiz: „a”, „varianta b”, „a doua”…
    const m = t.match(/ (?:varianta |raspunsul )?([abcd]) /) || t.match(/ (prima|primul|a doua|a treia|a patra|ultima) /);
    if (m) { const k = 'abcd'.indexOf(m[1]); alege(k >= 0 ? k : { prima: 0, primul: 0, 'a doua': 1, 'a treia': 2, 'a patra': 3, ultima: 3 }[m[1]]); return true; }
  }
  if (Q2.activ && Q2.raspuns && / (mai departe|urmatoarea|next|continua) /.test(t)) { document.getElementById('xNext')?.click(); return true; }
  if (/ (quiz|chestionar|testeaza ma|verifica ma|fa mi un test) /.test(t)) { porneQuiz(); return true; }
  const tur = t.match(/ tur(?:ul)? (?:de (\d+) (?:de )?minute? )?despre (.+) /) || t.match(/ (?:fa|pregateste|vreau)(?: mi)? un tur (?:de (\d+) (?:de )?minute? )?(?:cu |despre )?(.+) /);
  if (tur) { turPersonalizat(text, tur[1]); return true; }
  if (/ (control din ochi|controlul din ochi|eye control) /.test(t)) { comutaOchi(); return true; }
  const navCmd = / (urmator|urmatorul|urmatorului|alt|next) (exponat|exhibit)| la start | acasa | exponatul | turul /.test(t);
  const md = navCmd ? null : miscareDirecta(t);
  if (md && t.split(' ').length <= 14) { executaMiscare(...md); return true; }
  if (/ (invata fata mea|tine minte fata mea|remember my face) /.test(t)) { document.getElementById('fLearn').click(); return true; }
  if (comandaVeche(text, dinVoce)) return true;               // comenzile cunoscute (tur, muzică, următorul exponat…)
  if (!navCmd && CUVINTE_MERS.test(t) && t.split(' ').length <= 14 && !/ (ce |cine |cand |de ce |cum |unde |cat ) /.test(t.slice(0, 12))) {
    // pare o mișcare, dar spusă liber: întâi întreb AI-ul; dacă nu e mișcare, o trimit ca întrebare
    miscareCuAI(text).then(ok => { if (!ok) comandaVeche.__intrebare(text, dinVoce); });
    return true;
  }
  if (/ (invata fata mea|tine minte fata mea|remember my face) /.test(t)) { document.getElementById('fLearn').click(); return true; }
  return comandaVeche(text, dinVoce);
};
gStat(T('Funcții noi: 🗺 tur personalizat, 🧠 quiz, recunoaștere vizitatori, statistici', 'New: custom tour, quiz, visitor recognition, statistics'), '#7c7');

// mod copii, poză suvenir, claxon + boxa telefonului de pe mașină, coduri QR
import(SRV + '/distractie.js?v=' + Date.now()).catch(e => gStat('✗ distractie.js: ' + e.message, '#e66'))
  .then(() => import(SRV + '/unelte.js?v=' + Date.now())).catch(e => gStat('✗ unelte.js: ' + e.message, '#e66'))
  .then(() => import(SRV + '/despre.js?v=' + Date.now())).catch(e => gStat('✗ despre.js: ' + e.message, '#e66'));
