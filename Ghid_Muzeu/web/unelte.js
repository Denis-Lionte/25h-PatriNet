// unelte.js – trasee înregistrate, personalități, memoria conversației pe profil, traducere live,
// căutare vocală în bază, comparații între exponate, mod offline complet.
const SRV = G.url;
const enc = encodeURIComponent;
const $ = id => document.getElementById(id);
const T = (ro, en) => (gLang.value === 'en' ? en : ro);
const el = (tag, attrs = {}, html = '') => { const e = document.createElement(tag); Object.assign(e, attrs); if (html) e.innerHTML = html; return e; };
const ls = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } };
const lsW = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
async function cere(path, opt) {
  const r = await fetch(SRV + path, { cache: 'no-store', ...(opt || {}) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.eroare) throw new Error(j.eroare || ('eroare ' + r.status));
  return j;
}
const box = () => $('xBox'), modal = $('xModal');
function deschide(html) { box().innerHTML = html; modal.classList.add('on'); }
function inchide() { modal.classList.remove('on'); }
const D = () => window.MECU_DISTRACTIE || {};

document.head.appendChild(el('style', {}, `
#uRow{display:grid;grid-template-columns:repeat(auto-fill,minmax(118px,1fr));gap:8px;margin-top:8px}
#uRow>button{height:44px;padding:0 6px}
#uRow>button.act{background:var(--g);color:#fff;border-color:var(--g)}
#uBar{position:fixed;left:50%;transform:translateX(-50%);top:74px;z-index:30;background:#101830;color:#fff;border-radius:14px;padding:8px 10px;display:none;gap:8px;align-items:center;box-shadow:0 8px 24px #0006;font-weight:700;font-size:14px}
#uBar button{border:0;border-radius:9px;padding:8px 11px;font-weight:700;cursor:pointer}
#uBar .r{display:inline-block;width:10px;height:10px;border-radius:50%;background:#e53935;animation:uPuls 1s infinite}
@keyframes uPuls{50%{opacity:.25}}
.uList{display:flex;flex-direction:column;gap:6px;margin-top:10px}
.uItem{display:flex;gap:10px;align-items:center;border:1px solid var(--bd);border-radius:12px;padding:8px}
.uItem img{width:54px;height:54px;object-fit:cover;border-radius:8px;background:#e5e8f0;flex:none}
.uItem .t{flex:1;min-width:0;font-size:14px;line-height:1.3}.uItem .t small{color:var(--mut)}
.uItem button{height:36px;padding:0 10px;font-size:13px}
.uCard{display:block;width:100%;text-align:left;border:2px solid var(--bd);border-radius:14px;padding:12px 14px;margin:8px 0;background:#fff;cursor:pointer}
.uCard b{font-size:16px}.uCard div{font-size:13px;color:var(--mut);margin-top:3px}
.uCard.act{border-color:var(--g);background:var(--cr)}
.uMic{width:100%;height:56px;font-size:16px;font-weight:700}
.uMic.rec{background:#c62828!important;color:#fff!important;border-color:#c62828!important}
.uLog{max-height:260px;overflow:auto;margin-top:10px;display:flex;flex-direction:column;gap:6px}
.uLog div{border-radius:10px;padding:8px 10px;font-size:14px;line-height:1.35;background:var(--cr)}
.uLog div.eu{background:#e7f0ff}.uLog small{display:block;color:var(--mut);font-size:12px}
.uChk{padding:6px 0;font-size:14px}.uChk b{display:inline-block;width:22px}
#xBox input[type=password]{width:100%;height:44px;border:1px solid var(--bd);border-radius:10px;padding:0 12px;font-size:15px;margin-top:4px;box-sizing:border-box}
#uOff{display:none;margin-left:6px;background:#e9b44c;color:#101830;border-radius:8px;padding:2px 8px;font-size:12px;font-weight:800}
`));

// ---------------- microfon: apeși o dată = pornește, încă o dată = gata ----------------
const MIC = { rec: null, buc: [], st: null };
async function micComuta(btn, laFinal) {
  if (MIC.rec && MIC.rec.state === 'recording') { MIC.rec.stop(); return; }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { gStat('✗ Microfonul nu e disponibil în pagina asta', '#e66'); return; }
  try {
    stopTalk();
    MIC.st = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    MIC.buc = []; MIC.rec = new MediaRecorder(MIC.st);
    MIC.rec.ondataavailable = d => MIC.buc.push(d.data);
    const txt = btn.textContent; btn.classList.add('rec'); btn.textContent = '🔴 Ascult… (apasă când ai terminat)';
    MIC.rec.onstop = () => {
      MIC.st.getTracks().forEach(t => t.stop()); btn.classList.remove('rec'); btn.textContent = txt;
      const b = new Blob(MIC.buc, { type: MIC.rec.mimeType || 'audio/webm' });
      if (b.size > 1500) laFinal(b);
    };
    MIC.rec.start();
    setTimeout(() => { if (MIC.rec && MIC.rec.state === 'recording') MIC.rec.stop(); }, 20000);
  } catch (e) { gStat('✗ Microfon: ' + e.message, '#e66'); }
}
async function sttText(blob) {
  const r = await fetch(SRV + '/stt?lang=' + gLang.value, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: blob });
  const j = await r.json(); if (j.eroare) throw new Error(j.eroare); return j.text || '';
}
// așteaptă să termine ghidul ce face (analiză + vorbire)
async function asteaptaGhid(max = 120000) {
  const t0 = Date.now(); await sleep(800);
  while ((G.busy || G.speaking) && Date.now() - t0 < max) await sleep(250);
}

// =====================================================================
//  1. TRASEE: înregistrare și repetare
// =====================================================================
const R = { rec: false, seg: [], cur: null, t0: 0, ruleaza: false, abort: false, pauza: false, nume: '' };
const bar = el('div', { id: 'uBar' }); document.body.appendChild(bar);
const rnd = v => Math.round(v * 100) / 100;
const onDriveVechi = window.onDrive;
window.onDrive = function (vy, vx, w, s) {
  if (onDriveVechi) try { onDriveVechi(vy, vx, w, s); } catch (e) { }
  if (!R.rec) return;
  const now = performance.now(), v = { vy: rnd(vy), vx: rnd(vx), w: rnd(w), s: rnd(s) };
  if (!R.cur) { R.cur = { ...v, t: now }; return; }
  if (v.vy !== R.cur.vy || v.vx !== R.cur.vx || v.w !== R.cur.w || (v.s !== R.cur.s && (v.vy || v.vx || v.w))) {
    inchideSeg(now); R.cur = { ...v, t: now };
  }
};
function inchideSeg(now) {
  const c = R.cur; if (!c) return;
  const d = Math.round(now - c.t); if (d < 30) return;
  const ult = R.seg[R.seg.length - 1];
  const zero = !c.vy && !c.vx && !c.w;
  if (zero && !R.seg.some(x => !x.p)) return;                       // nu păstra așteptarea de la început
  if (ult && !ult.p && ult.vy === c.vy && ult.vx === c.vx && ult.w === c.w && ult.s === c.s) ult.d += d;
  else R.seg.push({ d, vy: c.vy, vx: c.vx, w: c.w, s: c.s });
}
const fmt = ms => { const s = Math.round(ms / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
function barRec() {
  bar.style.display = 'flex';
  bar.innerHTML = `<span class="r"></span><span id="uRecT">REC 0:00</span>
    <button id="uPct" style="background:#e9b44c">📍 Punct</button><button id="uGata" style="background:#2e9d5b;color:#fff">⏹ Gata</button><button id="uAnul">✕</button>`;
  $('uPct').onclick = adaugaPunct; $('uGata').onclick = gataInregistrare; $('uAnul').onclick = () => { R.rec = false; bar.style.display = 'none'; gStat('Înregistrare anulată'); };
}
function startInregistrare() {
  inchide(); R.rec = true; R.seg = []; R.cur = null; R.t0 = performance.now(); barRec();
  gStat('⏺ Înregistrez traseul: condu mașina normal. 📍 Punct = aici Mecu se oprește și prezintă.', '#e66');
  clearInterval(R.tim); R.tim = setInterval(() => { if (!R.rec) return clearInterval(R.tim); const t = $('uRecT'); if (t) t.textContent = 'REC ' + fmt(performance.now() - R.t0) + ' · ' + R.seg.filter(x => x.p).length + ' puncte'; }, 500);
}
function adaugaPunct() {
  inchideSeg(performance.now()); R.cur = null;
  const text = prompt(T('Ce să spună Mecu aici?\n(lasă gol = prezintă ce vede camera)', 'What should Mecu say here?\n(empty = describe what the camera sees)'), '') ?? '';
  R.seg.push({ p: 1, text: text.trim().slice(0, 500), titlu: G.lastTitle || '' });
  D().claxon && fetch(SRV + '/boxa/trimite?tip=bip').catch(() => { });
  gStat('📍 Punct adăugat', '#e9b44c');
}
async function gataInregistrare() {
  inchideSeg(performance.now()); R.rec = false; bar.style.display = 'none';
  while (R.seg.length && !R.seg[R.seg.length - 1].p && !R.seg[R.seg.length - 1].vy && !R.seg[R.seg.length - 1].vx && !R.seg[R.seg.length - 1].w) R.seg.pop();
  if (!R.seg.some(x => !x.p)) { gStat('✗ Traseul e gol (nu ai mișcat mașina)', '#e66'); return; }
  const durata = R.seg.reduce((a, x) => a + (x.d || 0), 0);
  const nume = (prompt(T('Nume pentru traseu:', 'Route name:'), 'Traseu ' + new Date().toLocaleTimeString().slice(0, 5)) || '').trim();
  if (!nume) { gStat('Traseul nu a fost salvat'); return; }
  try {
    await cere('/traseu', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nume, seg: R.seg, puncte: R.seg.filter(x => x.p), durata }) });
    gStat(`✓ Traseu „${nume}” salvat (${fmt(durata)})`, '#7c7'); present(T(`Am memorat traseul ${nume}.`, `I saved the route ${nume}.`));
  } catch (e) { gStat('✗ ' + e.message, '#e66'); }
}
async function repeta(nume, opt = {}) {
  if (R.ruleaza) return;
  let t;
  try { t = await cere('/traseu?nume=' + enc(nume)); } catch (e) { gStat('✗ ' + e.message, '#e66'); return; }
  let seg = t.seg;
  if (opt.invers) seg = seg.filter(x => !x.p).slice().reverse().map(x => ({ ...x, vy: -x.vy, vx: -x.vx, w: -x.w }));
  if (window.NAV && NAV.on) NAV.stop();
  inchide(); R.ruleaza = true; R.abort = false; R.nume = nume;
  const spdVechi = spd.value; window.unStop();
  bar.style.display = 'flex';
  bar.innerHTML = `<span>${opt.invers ? '↩' : '▶'} ${esc(nume)}</span><span id="uPlayT"></span><button id="uStopR" style="background:#c62828;color:#fff">⏹ Oprește</button>`;
  $('uStopR').onclick = () => { R.abort = true; };
  present(T(opt.invers ? `Mă întorc pe traseul ${nume}.` : `Pornesc pe traseul ${nume}.`, `Starting route ${nume}.`)); await asteaptaGhid(15000);
  const total = seg.reduce((a, x) => a + (x.d || 0), 0); let facut = 0, motiv = '';
  try {
    do {
      facut = 0;
      for (let i = 0; i < seg.length && !R.abort; i++) {
        const x = seg[i];
        if (x.p) {                                   // punct de oprire: prezintă
          window.autoCmd = null; await sleep(400);
          if (x.text) present(x.text); else (window.ask || ask)();
          await asteaptaGhid(); continue;
        }
        let s = Math.round(x.s * 100); if (document.body.classList.contains('copii')) s = Math.min(s, 50);
        if (String(s) !== spd.value) { spd.value = s; spdUi(); }
        const cmd = { vy: x.vy, vx: x.vx, w: x.w }; window.autoCmd = cmd;
        let ramas = x.d, prev = performance.now();
        while (ramas > 0 && !R.abort) {
          await sleep(Math.min(50, ramas));
          const now = performance.now(), dt = now - prev; prev = now;
          if (window.autoCmd !== cmd) { motiv = T('Ai preluat controlul — am oprit traseul.', 'You took control — route stopped.'); R.abort = true; break; }
          const blocat = (window.ESPOBST || window.PAZA_BLOCAT) && x.vy > 0;
          if (blocat) { $('uPlayT').textContent = ' · ⛔ obstacol, aștept'; continue; }   // timpul nu curge cât e blocat
          ramas -= dt; facut += dt;
          $('uPlayT').textContent = ' · ' + fmt(facut) + ' / ' + fmt(total);
        }
      }
    } while (opt.bucla && !R.abort);
  } finally {
    window.autoCmd = null; spd.value = spdVechi; spdUi(); R.ruleaza = false; bar.style.display = 'none';
  }
  if (motiv) gStat(motiv, '#e9b44c');
  else if (R.abort) gStat('Traseu oprit');
  else { gStat('✓ Traseu terminat', '#7c7'); present(T('Am ajuns la capătul traseului.', 'End of the route.')); }
}
async function dialogTrasee() {
  deschide(`<h2>🛣 Trasee</h2><div class="xs">Înregistrezi o dată drumul condus de tine (cu puncte unde Mecu se oprește și prezintă), apoi îl repetă singur. Merge cel mai bine pornind din același loc și cu aceeași orientare.</div>
   <div class="xrow"><button class="b3 bg" id="uRecB">⏺ Înregistrează un traseu nou</button></div>
   <label class="xs" style="display:flex;gap:8px;align-items:center;margin-top:8px"><input type="checkbox" id="uBucla"> Repetă în buclă (demonstrații)</label>
   <div class="uList" id="uTr"><div class="xs">Se încarcă…</div></div>
   <div class="xrow"><button class="bw" id="uX">Închide</button></div>`);
  $('uX').onclick = inchide; $('uRecB').onclick = startInregistrare;
  $('uBucla').checked = ls('uBucla', '0') === '1'; $('uBucla').onchange = () => lsW('uBucla', $('uBucla').checked ? '1' : '0');
  const umple = async (url = '/trasee') => {
    const j = await cere(url).catch(e => ({ eroare: e.message, trasee: [] }));
    const L = $('uTr'); if (!L) return; L.innerHTML = j.trasee.length ? '' : '<div class="xs">Niciun traseu încă.</div>';
    j.trasee.forEach(t => {
      const it = el('div', { className: 'uItem' }, `<div class="t"><b>${esc(t.nume)}</b><br><small>${fmt(t.durata)} · ${t.puncte} puncte · ${esc(t.creat)}</small></div>`);
      const bp = el('button', { className: 'b3 bg', textContent: '▶' }); bp.title = 'Repetă'; bp.onclick = () => repeta(t.nume, { bucla: $('uBucla').checked });
      const bi = el('button', { className: 'bw', textContent: '↩' }); bi.title = 'Întoarcere la start (invers)'; bi.onclick = () => repeta(t.nume, { invers: true });
      const bs = el('button', { className: 'bw', textContent: '🗑' }); bs.onclick = () => { if (confirm('Ștergi traseul „' + t.nume + '”?')) umple('/trasee?sterge=' + enc(t.nume)); };
      it.append(bp, bi, bs); L.appendChild(it);
    });
  };
  umple();
}

// =====================================================================
//  2. PERSONALITĂȚI (se schimbă doar promptul)
// =====================================================================
const STILURI = [
  ['serios', '🎓 Ghid serios', 'Precis, elegant, ton academic.', 'Bună ziua. Vă voi prezenta exponatele cu precizie și seriozitate.'],
  ['amuzant', '😄 Povestitor amuzant', 'Umor fin, glume scurte, informații corecte.', 'Salutare! Pregătiți-vă: istoria e mult mai haioasă decât v-a spus profesorul!'],
  ['bunic', '👴 Bunicul care povestește', '„Ia ascultă, dragul meu…” – la gura sobei.', 'Ia vino-ncoace, dragul meu, și ascultă ce-ți povestește moșul.'],
  ['copii', '🧒 Mod copii', 'Cuvinte simple, comparații, întrebări pentru ei.', 'Salut, prieteni mici! Hai să descoperim împreună comori!'],
];
let stilCurent = 'serios';
cere('/stil').then(j => { stilCurent = j.stil; actStil(); }).catch(() => { });
function actStil() { const b = $('uStilB'); if (b) b.textContent = (STILURI.find(s => s[0] === stilCurent) || STILURI[0])[1].split(' ')[0] + ' Stil'; }
async function alegeStil(v, tacut) {
  try {
    if (v !== 'copii' && D().copii) D().modCopii(false, true);
    const j = await cere('/stil?v=' + v); stilCurent = j.stil; actStil();
    const s = STILURI.find(x => x[0] === v);
    if (!tacut) present(s[3]);
    gStat('🎭 Stil: ' + s[1], '#9cf');
  } catch (e) { gStat('✗ ' + e.message, '#e66'); }
}
function dialogStil() {
  deschide(`<h2>🎭 Stilul lui Mecu</h2><div class="xs">Schimbă doar felul în care vorbește (poveștile, răspunsurile, comparațiile). Informațiile rămân aceleași.</div>
    <div id="uSt"></div><div class="xrow"><button class="bw" id="uX">Închide</button></div>`);
  STILURI.forEach(([v, n, d]) => {
    const c = el('button', { className: 'uCard' + (v === stilCurent ? ' act' : '') }, `<b>${n}</b><div>${d}</div>`);
    c.onclick = () => { alegeStil(v); inchide(); }; $('uSt').appendChild(c);
  });
  $('uX').onclick = inchide;
}

// =====================================================================
//  3. MEMORIA CONVERSAȚIEI PE PROFIL
// =====================================================================
async function dialogMemorie() {
  if (!U.name) { gStat(T('Alege sau creează întâi un profil (sus)', 'Pick or create a profile first'), '#e9b44c'); return; }
  let j; try { j = await cere('/profil/memorie?nume=' + enc(U.name)); } catch (e) { gStat('✗ ' + e.message, '#e66'); return; }
  const desen = j => {
    deschide(`<h2>🧠 Memoria lui Mecu – ${esc(U.name)}</h2>
     <div class="xs">Mecu își amintește ce ați vorbit în vizitele trecute, ce exponate ai văzut (${j.vazute}) și favoritele, și le folosește în răspunsuri („data trecută m-ai întrebat de…”). Totul rămâne pe PC.</div>
     <label class="xs" style="display:flex;gap:8px;align-items:center;margin-top:10px;font-size:14px"><input type="checkbox" id="uMemOn" ${j.memorie ? 'checked' : ''}> Mecu își amintește conversațiile cu acest profil</label>
     <div class="uLog">${j.conv.slice(-10).reverse().map(h => `<div><small>${esc(h.ora || '')}</small><b>${esc(h.q)}</b><br>${esc(h.a)}</div>`).join('') || '<div class="xs">Nicio conversație memorată încă.</div>'}</div>
     <div class="xrow"><button class="bw" id="uMemDel">🗑 Șterge memoria conversațiilor</button><button class="bw" id="uX">Închide</button></div>`);
    $('uX').onclick = inchide;
    $('uMemOn').onchange = async () => { await cere(`/profil/memorie?nume=${enc(U.name)}&on=${$('uMemOn').checked ? 1 : 0}`).catch(() => { }); };
    $('uMemDel').onclick = async () => { if (!confirm('Ștergi toate conversațiile memorate pentru ' + U.name + '?')) return; desen(await cere(`/profil/memorie?nume=${enc(U.name)}&sterge=1`)); };
  };
  desen(j);
}

// =====================================================================
//  4. TRADUCERE LIVE
// =====================================================================
const TR = { limba: ls('trLimba', 'en'), prezinta: false, limbi: [], audio: null, gen: 0 };
cere('/limbi').then(j => { TR.limbi = j.limbi; }).catch(() => { });
const numeLimba = c => (TR.limbi.find(l => l.cod === c) || { nume: c }).nume;
const vocePc = c => { const l = TR.limbi.find(x => x.cod === c); return l ? l.voce : (c === 'ro' || c === 'en'); };
const presentPrev = window.present, stopPrev = window.stopTalk;
// vorbește un text într-o limbă anume (prin telefonul mașinii, prin PC sau prin vocea telefonului/browserului)
async function vorbesteIn(text, lang) {
  if (lang === gLang.value) return presentPrev(text);
  stopPrev(); const g = ++TR.gen; $('bubble').textContent = text; G.speaking = true;
  const fraze = sentences(text);
  try {
    if (vocePc(lang) && D().boxaActiva && D().boxaActiva()) {
      await D().boxa('tts', { text: text.slice(0, 600), lang });
      const t0 = Date.now();
      while (TR.gen === g && Date.now() - t0 < 120000) { await sleep(500); const s = await cere('/boxa/stare'); if (!s.vorbeste && Date.now() - t0 > 1200) break; }
    } else if (vocePc(lang)) {
      for (const f of fraze) {
        if (TR.gen !== g) break; showSub(f);
        await new Promise(res => { const a = new Audio(SRV + '/tts?lang=' + lang + '&text=' + enc(f)); TR.audio = a; const v = $('vVol'); a.volume = v ? v.value / 100 : 1; a.onended = a.onerror = res; a.play().catch(res); });
      }
    } else {                                         // fără voce pe PC (mod offline): vocea dispozitivului
      await new Promise(res => {
        const u = new SpeechSynthesisUtterance(text); u.lang = lang;
        const v = speechSynthesis.getVoices().find(v => v.lang && v.lang.toLowerCase().startsWith(lang)); if (v) u.voice = v;
        u.onend = u.onerror = res; speechSynthesis.speak(u);
      });
    }
  } finally { if (TR.gen === g) { G.speaking = false; showSub(''); } }
}
window.present = function (text) {
  if (!(TR.prezinta && TR.limba !== gLang.value && gVoice.checked)) return presentPrev(text);
  stopPrev(); $('bubble').textContent = '🌐 ' + text; G.speaking = true;
  const g = ++TR.gen;
  cere(`/traduce_text?in=${TR.limba}&din=${gLang.value}&text=${enc(text.slice(0, 1500))}`)
    .then(j => { if (TR.gen === g) vorbesteIn(j.text, TR.limba); })
    .catch(e => { G.speaking = false; gStat('✗ Traducere: ' + e.message, '#e66'); presentPrev(text); });
};
window.stopTalk = function () { TR.gen++; if (TR.audio) { try { TR.audio.pause(); } catch (e) { } } stopPrev(); };
function dialogTraducere() {
  const opt = TR.limbi.filter(l => l.cod !== 'ro').map(l => `<option value="${l.cod}" ${l.cod === TR.limba ? 'selected' : ''}>${esc(l.nume)}${l.voce ? '' : ' (voce de pe dispozitiv)'}</option>`).join('');
  deschide(`<h2>🌐 Traducere live</h2><div class="xs">Mecu e interpret: vizitatorul vorbește în limba lui, tu în română, iar Mecu spune traducerea cu voce tare.</div>
   <label class="xs" style="display:block;margin-top:8px">Limba vizitatorului<select id="trL">${opt || '<option value="en">engleză</option>'}</select></label>
   <label class="xs" style="display:flex;gap:8px;align-items:center;margin-top:8px;font-size:14px"><input type="checkbox" id="trP" ${TR.prezinta ? 'checked' : ''}> Mecu prezintă exponatele și răspunde direct în limba vizitatorului</label>
   <div class="xrow"><button class="b3 bg uMic" id="trV">🎙 Vorbește vizitatorul</button></div>
   <div class="xrow"><button class="bw uMic" id="trE">🎙 Vorbesc eu (română)</button></div>
   <div class="uLog" id="trLog"></div>
   <div class="xrow"><button class="bw" id="uX">Închide</button></div>`);
  $('uX').onclick = inchide;
  $('trL').onchange = () => { TR.limba = $('trL').value; lsW('trLimba', TR.limba); };
  $('trP').onchange = () => { TR.prezinta = $('trP').checked; actRow(); };
  const traduceAudio = (vorbeste, btn) => micComuta(btn, async blob => {
    const log = $('trLog'); const d = el('div', { className: vorbeste === 'ro' ? 'eu' : '' }, '<small>traduc…</small>'); log.prepend(d);
    try {
      const r = await fetch(`${SRV}/traduce?vorbeste=${vorbeste}&tinta=${TR.limba}`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: blob });
      const j = await r.json(); if (j.eroare) throw new Error(j.eroare);
      if (!j.text) { d.innerHTML = '<small>N-am auzit nimic.</small>'; return; }
      d.innerHTML = `<small>${esc(numeLimba(j.din))} → ${esc(numeLimba(j.spre))}</small>${esc(j.text)}<br><b>${esc(j.traducere)}</b>`;
      if (vorbeste !== 'ro' && j.din !== 'ro' && j.din !== TR.limba && TR.limbi.some(l => l.cod === j.din)) { TR.limba = j.din; $('trL').value = j.din; lsW('trLimba', j.din); }
      vorbesteIn(j.traducere, j.spre);
    } catch (e) { d.innerHTML = '<small>✗ ' + esc(e.message) + '</small>'; }
  });
  $('trV').onclick = () => traduceAudio(TR.limba, $('trV'));
  $('trE').onclick = () => traduceAudio('ro', $('trE'));
}

// =====================================================================
//  5. CĂUTARE VOCALĂ ÎN BAZĂ   +   6. COMPARAȚII
// =====================================================================
const CMP = { a: null, b: null };
function randRezultat(x, extra) {
  const it = el('div', { className: 'uItem' }, `<img src="${SRV}/img/${enc(x.id)}.jpg" onerror="this.style.visibility='hidden'" alt=""><div class="t"><b>${esc(x.titlu)}</b><br><small>${esc([x.autor, x.data].filter(Boolean).join(' · '))}</small></div>`);
  extra.forEach(b => it.appendChild(b)); return it;
}
async function cauta(text, tacut) {
  const L = $('cRez'); if (!L) return;
  if (!text) { L.innerHTML = ''; return; }
  L.innerHTML = '<div class="xs">Caut „' + esc(text) + '”…</div>';
  try {
    const j = await cere('/cauta?q=' + enc(text));
    L.innerHTML = j.rezultate.length ? '' : '<div class="xs">Nu am găsit nimic. Încearcă alte cuvinte.</div>';
    j.rezultate.forEach(x => {
      const bp = el('button', { className: 'b3 bg', textContent: '▶ Povestește' }); bp.onclick = () => { inchide(); ask(x.id, 1); };
      const bc = el('button', { className: 'bw', textContent: '⚖' }); bc.title = 'Adaugă la comparație';
      bc.onclick = () => { if (!CMP.a || CMP.a.id === x.id) CMP.a = x; else CMP.b = x; gStat('⚖ Adăugat la comparație: ' + x.titlu, '#9cf'); if (CMP.a && CMP.b) dialogCompara(); };
      const b = [bp, bc];
      if (window.AR && AR.st && AR.st.items && AR.st.items.length && window.NAV) { const bg = el('button', { className: 'bw', textContent: '🧭' }); bg.title = 'Du-mă acolo (Galeria 3D)'; bg.onclick = () => { inchide(); NAV.goTo(x.titlu); }; b.push(bg); }
      L.appendChild(randRezultat(x, b));
    });
    if (!tacut) present(j.rezultate.length ? T(`Am găsit ${j.rezultate.length === 1 ? 'un exponat' : j.rezultate.length + ' exponate'}. Primul este ${j.rezultate[0].titlu}.`, `I found ${j.rezultate.length}. The first is ${j.rezultate[0].titlu}.`) : T('Nu am găsit nimic despre asta.', 'I found nothing about that.'));
  } catch (e) { L.innerHTML = '<div class="xs">✗ ' + esc(e.message) + '</div>'; }
}
function dialogCautare(text = '') {
  deschide(`<h2>🔎 Caută în colecție</h2><div class="xs">Spune sau scrie ce cauți: „icoane cu sfinți”, „ceva din lemn”, „Ștefan cel Mare”, „ceramică de Cucuteni”.</div>
   <div class="xrow"><button class="b3 bg uMic" id="cMic">🎙 Spune ce cauți</button></div>
   <div class="row" style="display:flex;gap:6px;margin-top:8px"><input type="text" id="cTxt" placeholder="sau scrie aici…" value="${esc(text)}" style="flex:1"><button class="bw" id="cGo" style="height:44px">Caută</button></div>
   <div class="uList" id="cRez"></div><div class="xrow"><button class="bw" id="uX">Închide</button></div>`);
  $('uX').onclick = inchide;
  $('cGo').onclick = () => cauta($('cTxt').value.trim());
  $('cTxt').onkeydown = e => { if (e.key === 'Enter') $('cGo').click(); };
  $('cMic').onclick = () => micComuta($('cMic'), async b => { try { const t = await sttText(b); $('cTxt').value = t; cauta(t); } catch (e) { gStat('✗ ' + e.message, '#e66'); } });
  if (text) cauta(text);
}
function dialogCompara() {
  if (!CMP.a && G.lastId) CMP.a = { id: G.lastId, titlu: G.lastTitle || G.lastId };
  const slot = (k, n) => `<div style="margin-top:10px"><b>Exponatul ${n}</b><div id="cS${k}" class="xs" style="margin:4px 0">${CMP[k] ? '✓ ' + esc(CMP[k].titlu) : '— neales —'}</div>
     <input type="text" id="cQ${k}" placeholder="caută după nume…"><div class="uList" id="cL${k}"></div></div>`;
  deschide(`<h2>⚖ Compară două exponate</h2><div class="xs">Mecu spune ce au în comun și prin ce diferă. Poți spune și vocal: „compară icoana cu vasul de ceramică”.</div>
   ${slot('a', 1)}${slot('b', 2)}<div class="uLog" id="cOut"></div>
   <div class="xrow"><button class="b3 bg" id="cGo">⚖ Compară</button><button class="bw" id="uX">Închide</button></div>`);
  $('uX').onclick = inchide;
  ['a', 'b'].forEach(k => {
    let tm; $('cQ' + k).oninput = () => {
      clearTimeout(tm); tm = setTimeout(async () => {
        const q = $('cQ' + k).value.trim(), L = $('cL' + k); if (q.length < 2) { L.innerHTML = ''; return; }
        try {
          const j = await cere('/cauta?n=4&q=' + enc(q)); L.innerHTML = '';
          j.rezultate.forEach(x => { const b = el('button', { className: 'bw', textContent: 'Alege' }); b.onclick = () => { CMP[k] = x; $('cS' + k).textContent = '✓ ' + x.titlu; L.innerHTML = ''; $('cQ' + k).value = ''; }; L.appendChild(randRezultat(x, [b])); });
        } catch (e) { L.innerHTML = '<div class="xs">✗ ' + esc(e.message) + '</div>'; }
      }, 450);
    };
  });
  $('cGo').onclick = async () => {
    if (!CMP.a || !CMP.b) { gStat('Alege două exponate', '#e9b44c'); return; }
    $('cOut').innerHTML = '<div class="xs">Mecu compară…</div>';
    try { const j = await cere(`/compara?a=${enc(CMP.a.id)}&b=${enc(CMP.b.id)}&lang=${gLang.value}`); $('cOut').innerHTML = `<div>${esc(j.text)}</div>`; present(j.text); }
    catch (e) { $('cOut').innerHTML = '<div class="xs">✗ ' + esc(e.message) + '</div>'; }
  };
}
async function comparaVocal(text) {
  gStat('⚖ Compar…', '#9cf');
  try { const j = await cere(`/compara?text=${enc(text)}&lang=${gLang.value}`); CMP.a = j.a; CMP.b = j.b; present(j.text); }
  catch (e) { present(T('Nu am găsit ambele exponate. Deschide fereastra de comparație și alege-le.', 'I could not find both exhibits.')); dialogCompara(); }
}

// =====================================================================
//  7. MOD OFFLINE COMPLET
// =====================================================================
const OFF = { on: false };
const chip = el('span', { id: 'uOff', textContent: '📴 OFFLINE' });
(document.querySelector('header nav') || document.body).appendChild(chip);
function actOff(j) { OFF.on = j.offline; chip.style.display = OFF.on ? 'inline-block' : 'none'; const b = $('uOffB'); if (b) b.classList.toggle('act', OFF.on); }
cere('/offline').then(actOff).catch(() => { });
async function comutaOffline(on) {
  const j = await cere('/offline?on=' + (on ? 1 : 0)); actOff(j);
  try {
    if (on) { const v = await cere('/voce'); lsW('vocaInainteOffline', v.voce); if (v.voce === 'emil') await cere('/voce?v=mihai'); $('gVox').value = 'pc'; lsSet('gVox', 'pc'); }
    else { const v = ls('vocaInainteOffline', ''); if (v) await cere('/voce?v=' + v); }
    if ($('xVoce')) $('xVoce').value = (await cere('/voce')).voce;
  } catch (e) { }
  cere('/api_llm').then(actApi).catch(() => { });
  present(on ? T('Am trecut pe modul offline. Merg fără internet: totul rulează pe calculator.', 'Offline mode on.') : T('Am revenit la modul online.', 'Back online.'));
  return j;
}
async function dialogOffline() {
  const desen = j => {
    deschide(`<h2>📴 Mod offline complet</h2><div class="xs">Totul rulează pe PC-ul tău, fără internet: creierul (Ollama), vocea (Piper), microfonul (Whisper), recunoașterea, Galeria 3D, controlul din ochi și statisticile. Pregătește-l o dată cât ai internet.</div>
     <div style="margin-top:10px">${j.verificari.map(v => `<div class="uChk"><b>${v.ok ? '✅' : '❌'}</b>${esc(v.nume)}</div>`).join('')}</div>
     <div class="xs" id="oMsg" style="margin-top:6px">${esc(j.mesaj || '')}</div>
     <div class="xs" style="margin-top:6px">În offline: vocea devine Mihai (offline); traducerea merge, dar limbile fără voce pe PC folosesc vocea telefonului; muzica e cea din folderul „muzica”.</div>
     <div class="xrow"><button class="b3 ${j.offline ? 'bw' : 'bg'}" id="oTog">${j.offline ? '🌐 Revino online' : '📴 Pornește modul offline'}</button>
       <button class="bw" id="oDl" ${j.ruleaza || j.offline ? 'disabled' : ''}>⬇ Pregătește pentru offline</button></div>
     <div class="xrow"><button class="bw" id="uX">Închide</button></div>`);
    $('uX').onclick = inchide;
    $('oTog').onclick = async () => { try { desen(await comutaOffline(!j.offline)); } catch (e) { gStat('✗ ' + e.message, '#e66'); } };
    $('oDl').onclick = async () => { try { desen(await cere('/offline?descarca=1')); urmareste(); } catch (e) { $('oMsg').textContent = '✗ ' + e.message; } };
  };
  const urmareste = async () => { while (modal.classList.contains('on') && $('oMsg')) { await sleep(1500); const j = await cere('/offline').catch(() => null); if (!j) break; if (!j.ruleaza) { desen(j); break; } $('oMsg').textContent = j.mesaj; } };
  try { const j = await cere('/offline'); actOff(j); desen(j); if (j.ruleaza) urmareste(); } catch (e) { gStat('✗ ' + e.message, '#e66'); }
}


// =====================================================================
//  8. CHEIE API PROPRIE (LLM în cloud, pentru răspunsuri mai rapide)
// =====================================================================
const chipApi = el('span', { id: 'uApi', textContent: '⚡ API' });
chipApi.style.cssText = 'display:none;margin-left:6px;background:#2e9d5b;color:#fff;border-radius:8px;padding:2px 8px;font-size:12px;font-weight:800';
(document.querySelector('header nav') || document.body).appendChild(chipApi);
function actApi(j) { chipApi.style.display = j.activ ? 'inline-block' : 'none'; const b = $('uApiB'); if (b) b.classList.toggle('act', !!j.activ); }
cere('/api_llm').then(actApi).catch(() => { });
const NUME_F = { groq: 'Groq (cel mai rapid)', openai: 'OpenAI', gemini: 'Google Gemini', anthropic: 'Anthropic Claude', openrouter: 'OpenRouter', altul: 'Alt server compatibil OpenAI' };
const LINK_F = { groq: 'console.groq.com/keys', openai: 'platform.openai.com/api-keys', gemini: 'aistudio.google.com/apikey', anthropic: 'console.anthropic.com', openrouter: 'openrouter.ai/keys', altul: '' };
async function dialogApi() {
  let j; try { j = await cere('/api_llm'); } catch (e) { gStat('✗ ' + e.message, '#e66'); return; }
  const opt = Object.keys(j.furnizori).map(k => `<option value="${k}" ${k === j.furnizor ? 'selected' : ''}>${NUME_F[k] || k}</option>`).join('');
  deschide(`<h2>⚡ Cheie API proprie</h2>
   <div class="xs">Mecu poate folosi un model AI din cloud în loc de cel de pe laptop: răspunde de obicei mult mai repede. Recunoașterea, vocea și microfonul rămân pe PC. Dacă cheia dă eroare sau nu e internet, revine automat la Ollama local.</div>
   <label class="xs" style="display:block;margin-top:10px">Furnizor<select id="aF">${opt}</select></label>
   <div class="xs" id="aLink" style="margin-top:3px"></div>
   <label class="xs" style="display:block;margin-top:8px">Cheie API<input type="password" id="aK" autocomplete="off" placeholder="${j.are_cheie ? 'salvată (…' + esc(j.cheie_final) + ') – scrie alta ca s-o schimbi' : 'lipește cheia aici'}"></label>
   <label class="xs" style="display:block;margin-top:8px">Model<input type="text" id="aM" list="aML" value="${esc(j.model)}"><datalist id="aML"></datalist></label>
   <label class="xs" style="display:block;margin-top:8px" id="aUw">Adresă server (opțional)<input type="text" id="aU" value="${esc(j.url)}" placeholder=""></label>
   <label class="xs" style="display:flex;gap:8px;align-items:center;margin-top:10px;font-size:14px"><input type="checkbox" id="aOn" ${j.on ? 'checked' : ''}> Folosește cheia API pentru răspunsuri</label>
   <div class="xs" id="aMsg" style="margin-top:8px;min-height:1.3em">${j.offline ? '📴 Modul offline e pornit: cheia nu se folosește.' : j.stat.eroare ? '✗ Ultima eroare: ' + esc(j.stat.eroare) : j.stat.ultima ? '✓ Ultimul răspuns prin API la ' + j.stat.ultima + ' (' + j.stat.ms + ' ms)' : ''}</div>
   <div class="xs" style="margin-top:6px">⚠ Cât e pornită, întrebările, textele exponatelor și uneori imaginea din cameră se trimit furnizorului ales. Cheia rămâne doar pe PC (data\\api.json) și nu se mai afișează în pagină.</div>
   <div class="xrow"><button class="b3 bg" id="aSave">💾 Salvează</button><button class="bw" id="aMod">Încarcă modelele</button><button class="bw" id="aTest">⏱ Testează viteza</button></div>
   <div class="xrow"><button class="bw" id="aDel">🗑 Șterge cheia</button><button class="bw" id="uX">Închide</button></div>`);
  $('uX').onclick = inchide;
  const upd = () => {
    const f = $('aF').value, d = j.furnizori[f];
    $('aLink').innerHTML = LINK_F[f] ? 'Cheia se ia de la: <b>' + LINK_F[f] + '</b>' : 'Scrie adresa serverului (ex. http://192.168.1.10:1234/v1).';
    $('aU').placeholder = d.url || 'http://…/v1'; $('aUw').style.display = (f === 'altul' || f === 'openrouter' || $('aU').value) ? 'block' : 'none';
    if (!$('aM').value || Object.values(j.furnizori).some(x => x.model === $('aM').value)) $('aM').value = d.model;
  };
  $('aF').onchange = upd; upd();
  const salv = async () => {
    const body = { furnizor: $('aF').value, model: $('aM').value.trim(), url: $('aU').value.trim(), on: $('aOn').checked };
    if ($('aK').value.trim()) body.cheie = $('aK').value.trim();
    const r = await cere('/api_llm', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    $('aK').value = ''; actApi(r); return r;
  };
  $('aSave').onclick = async () => { try { const r = await salv(); $('aMsg').textContent = r.activ ? '✓ Salvat. Mecu folosește acum cheia API.' : ($('aOn').checked ? '✗ Salvat, dar lipsește cheia sau modelul' : '✓ Salvat (cheia e oprită – folosesc Ollama local).'); } catch (e) { $('aMsg').textContent = '✗ ' + e.message; } };
  $('aMod').onclick = async () => {
    try { await salv(); $('aMsg').textContent = 'Încarc modelele…'; const m = await cere('/api_llm?modele=1'); $('aML').innerHTML = m.modele.map(x => `<option value="${esc(x)}">`).join(''); $('aMsg').textContent = `✓ ${m.modele.length} modele găsite – alege din lista câmpului „Model”.`; }
    catch (e) { $('aMsg').textContent = '✗ ' + e.message; }
  };
  $('aTest').onclick = async () => {
    try {
      await salv(); $('aMsg').textContent = '⏱ Testez cheia și modelul local…';
      const t = await cere('/api_llm?test=1');
      $('aMsg').textContent = t.ok ? `✓ Cheie API: ${(t.api_ms / 1000).toFixed(1)} s · Ollama local: ${t.local_ms == null ? 'indisponibil' : (t.local_ms / 1000).toFixed(1) + ' s'}` : '✗ ' + t.eroare;
    } catch (e) { $('aMsg').textContent = '✗ ' + e.message; }
  };
  $('aDel').onclick = async () => { if (!confirm('Ștergi cheia API de pe PC?')) return; try { actApi(await cere('/api_llm', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sterge: 1, on: false }) })); inchide(); gStat('Cheia API a fost ștearsă – folosesc Ollama local'); } catch (e) { } };
}

// =====================================================================
//  butoane + comenzi vocale
// =====================================================================
const row = el('div', { id: 'uRow' });
const btn = (id, txt, fn, cls = 'bw') => { const b = el('button', { id, className: cls, textContent: txt }); b.onclick = fn; return b; };
row.append(
  btn('uTrB', '🛣 Trasee', dialogTrasee),
  btn('uStilB', '🎭 Stil', dialogStil),
  btn('uMemB', '🧠 Memorie', dialogMemorie),
  btn('uTrdB', '🌐 Traducere', dialogTraducere),
  btn('uCauB', '🔎 Caută', () => dialogCautare()),
  btn('uCmpB', '⚖ Compară', dialogCompara),
  btn('uOffB', '📴 Offline', dialogOffline),
  btn('uApiB', '⚡ Cheie API', dialogApi),
);
function actRow() { $('uTrdB').classList.toggle('act', TR.prezinta); }
($('dRow') || $('xBtnOchi')?.parentElement || $('qCtx')).after(row);
actStil();

const comandaPrev = window.comanda;
if (typeof comandaPrev === 'function') {
  window.comanda = function (t, ...rest) {
    const s = String(t || '').toLowerCase().trim();
    let m;
    if ((m = s.match(/^(?:caut[aă]|g[aă]se[sș]te|search(?: for)?|find)\s+(.{2,})/))) { dialogCautare(m[1].replace(/[.?!]+$/, '')); return true; }
    if (/^compar[aă]|^compare/.test(s) && /\s(cu|și|si|with|and)\s/.test(s)) { comparaVocal(s); return true; }
    if ((m = s.match(/(?:repet[aă]|porne[sș]te|mergi pe|f[aă])\s+traseul\s+(.+)/))) { cere('/trasee').then(j => { const n = j.trasee.find(x => x.nume.toLowerCase() === m[1].replace(/[.?!]+$/, '').trim()) || j.trasee.find(x => x.nume.toLowerCase().includes(m[1].trim().split(' ')[0])); if (n) repeta(n.nume); else present(T('Nu am un traseu cu numele ăsta.', 'No route with that name.')); }); return true; }
    if (/opre[sș]te traseul|stop route/.test(s)) { R.abort = true; return true; }
    if (/(stil|vorbe[sș]te ca|fii)\s.*(serios|amuzant|haios|bunic|copii)/.test(s)) { alegeStil(/amuzant|haios/.test(s) ? 'amuzant' : /bunic/.test(s) ? 'bunic' : /copii/.test(s) ? 'copii' : 'serios'); return true; }
    if (/traducere|interpret/.test(s)) { dialogTraducere(); return true; }
    if (/mod(ul)? offline/.test(s)) { comutaOffline(!/opre|dezactiv|online/.test(s)).catch(() => { }); return true; }
    return comandaPrev.call(this, t, ...rest);
  };
  for (const k of Object.keys(comandaPrev)) window.comanda[k] = comandaPrev[k];
}
window.MECU_UNELTE = { repeta, alegeStil, vorbesteIn, cauta: dialogCautare, compara: dialogCompara, R, TR };
gStat('✓ Trasee, stiluri, memorie, traducere, căutare, comparații, offline – gata', '#7c7');
