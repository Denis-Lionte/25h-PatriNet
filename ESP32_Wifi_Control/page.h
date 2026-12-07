// Pagina web a mașinii (în fișier separat ca Arduino IDE să nu insereze #line în ea)
#pragma once
#include <Arduino.h>

const char PAGE[] PROGMEM = R"rawliteral(
<!DOCTYPE html><html lang="ro"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,user-scalable=no">
<title>Mașina Mecanum</title>
<style>
*{box-sizing:border-box;-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent}
body{margin:0;background:#111;color:#eee;font-family:system-ui,sans-serif;height:100vh;display:flex;flex-direction:column;overflow:hidden}
#top{display:flex;gap:8px;align-items:center;padding:6px 10px;background:#1c1c1c;font-size:13px;flex-wrap:wrap}
#top input{flex:1;min-width:160px;background:#222;color:#eee;border:1px solid #444;border-radius:6px;padding:5px}
#top button{background:#333;color:#eee;border:1px solid #555;border-radius:6px;padding:5px 9px}
.dot{display:inline-block;width:9px;height:9px;border-radius:50%;background:#666;margin-right:4px}
#camwrap{flex:1;position:relative;min-height:0;background:#000;display:flex;align-items:center;justify-content:center}
body.nocam #camwrap{flex:0 0 auto;min-height:90px}
body.nocam #cam{display:none}
body.nocam #ctrl{position:static;background:none;flex:1;align-items:center}
#cam{max-width:100%;max-height:100%;object-fit:contain}
#nocam{position:absolute;color:#888;text-align:center;padding:20px;font-size:14px}
#ctrl{display:flex;justify-content:space-between;align-items:center;padding:10px 14px 16px}
.stick{width:150px;height:150px;border-radius:50%;background:#222;border:2px solid #444;position:relative;touch-action:none}
.knob{width:62px;height:62px;border-radius:50%;background:#4a90e2;position:absolute;left:44px;top:44px;pointer-events:none}
.lbl{font-size:11px;color:#888;text-align:center;margin-top:4px}
#mid{display:flex;flex-direction:column;align-items:center;gap:10px;flex:1;padding:0 10px}
#stop{background:#c0392b;color:#fff;border:none;border-radius:10px;font-size:18px;font-weight:bold;padding:14px 26px}
#keys{font-size:11px;color:#777;text-align:center}
#pad{display:grid;grid-template-columns:repeat(3,58px);grid-template-rows:repeat(3,48px);gap:6px}
#pad button{background:#2b2b2b;color:#eee;border:1px solid #555;border-radius:8px;font-size:20px;touch-action:none}
#pad button.on{background:#4a90e2}
#dbg{font-size:12px;color:#aaa;font-family:monospace;min-height:16px}
input[type=range]{width:100%;max-width:220px}
#gbar{display:flex;gap:8px;align-items:center;padding:5px 10px;background:#171a22;font-size:13px;flex-wrap:wrap;border-top:1px solid #262a35}
#gbar input[type=text]{flex:1;min-width:150px;background:#222;color:#eee;border:1px solid #444;border-radius:6px;padding:5px}
#gbar button,#gbar select{background:#333;color:#eee;border:1px solid #555;border-radius:6px;padding:5px 9px}
#gbar #gAsk{background:#2d6cdf;border-color:#2d6cdf;font-weight:bold}
#gbar label{white-space:nowrap;cursor:pointer}
#gStat{color:#aaa;font-size:12px}
#sub{display:none;position:absolute;top:12px;left:50%;transform:translateX(-50%);max-width:92%;background:#000c;color:#fff;font-size:20px;line-height:1.35;padding:8px 14px;border-radius:8px;text-align:center;z-index:4;pointer-events:none}
#log{position:fixed;top:84px;right:8px;bottom:8px;width:360px;max-width:95vw;background:#16181ef2;border:1px solid #333;border-radius:10px;padding:10px;overflow:auto;z-index:6;user-select:text;-webkit-user-select:text;display:none}
#log.on{display:block}
#log .e{border-bottom:1px solid #2a2a2a;padding:8px 0;font-size:14px;line-height:1.45}
#log .t{font-weight:bold;font-size:15px}
#log .m{color:#999;font-size:12px;margin:2px 0 4px}
#log a{color:#6aa8ff}
#cat{position:fixed;top:84px;left:8px;right:8px;bottom:8px;background:#14161cf5;border:1px solid #333;border-radius:12px;z-index:7;display:none;flex-direction:column;user-select:text;-webkit-user-select:text}
#cat.on{display:flex}
#catHead{display:flex;gap:6px;align-items:center;padding:8px 10px;border-bottom:1px solid #2a2a2a;flex-wrap:wrap}
#catHead button,#catHead select,#catHead input{background:#2a2d36;color:#eee;border:1px solid #444;border-radius:6px;padding:6px 10px;font-size:13px}
#catHead button.act{background:#2d6cdf;border-color:#2d6cdf}
#catHead input{flex:1;min-width:140px}
#catBody{flex:1;overflow:auto;padding:10px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:10px}
.card{background:#1d2029;border:1px solid #2c2f3a;border-radius:10px;overflow:hidden;cursor:pointer}
.card img{width:100%;height:130px;object-fit:cover;background:#000;display:block}
.card .ct{padding:6px 8px;font-size:13px;font-weight:bold;line-height:1.25}
.card .cm{padding:0 8px 8px;font-size:11px;color:#999}
.vz{display:flex;gap:10px;border-bottom:1px solid #2a2a2a;padding:8px 0;cursor:pointer}
.vz img{width:90px;height:70px;object-fit:cover;border-radius:6px;background:#000;flex:none}
.det{display:flex;gap:16px;flex-wrap:wrap}
.det img{max-width:420px;width:100%;border-radius:10px;background:#000}
.det .f{flex:1;min-width:260px;font-size:14px;line-height:1.5}
.det .f b{color:#aaa;font-weight:normal}
.det button{background:#2d6cdf;color:#fff;border:none;border-radius:8px;padding:8px 14px;margin:8px 6px 0 0;font-size:14px}
#qbar{display:flex;gap:8px;align-items:center;padding:5px 10px;background:#141821;font-size:13px;border-top:1px solid #262a35}
#qbar input{flex:1;min-width:120px;background:#222;color:#eee;border:1px solid #444;border-radius:6px;padding:7px;font-size:14px}
#qbar button{background:#333;color:#eee;border:1px solid #555;border-radius:6px;padding:6px 12px;font-size:14px}
#qMic.rec{background:#c0392b;border-color:#c0392b;color:#fff}
#qCtx{color:#9ab;white-space:nowrap;max-width:30%;overflow:hidden;text-overflow:ellipsis}
#log .q{color:#9cf}
#talkStop{display:none;position:fixed;left:50%;transform:translateX(-50%);bottom:22px;z-index:9;background:#c0392b;color:#fff;border:none;border-radius:30px;padding:12px 26px;font-size:17px;font-weight:bold;box-shadow:0 4px 18px #0008;cursor:pointer}
#pzBan{display:none;position:fixed;top:0;left:0;right:0;z-index:10;background:#c0392b;color:#fff;text-align:center;font-size:20px;font-weight:bold;padding:12px;box-shadow:0 3px 14px #000a}
#gbar #pzLbl{color:#f6c343}
#gbar #arBtn{background:#6a3dc9;border-color:#6a3dc9}
#catMore{display:block;margin:12px auto;background:#2a2d36;color:#eee;border:1px solid #444;border-radius:8px;padding:8px 18px}
@media (min-width:900px){#ctrl{position:absolute;bottom:0;left:0;right:0;background:linear-gradient(transparent,#000c)}#camwrap{flex:1}}
</style></head><body>
<div id="top">
  <span><span class="dot" id="dEsp"></span>ESP32</span>
  <span><span class="dot" id="dPs2"></span><span id="tPs2">PS2</span></span>
  <input id="camUrl" placeholder="Adresa camerei, ex: http://192.168.1.50:8080/video">
  <button onclick="saveCam()">Salvează camera</button>
</div>
<div id="gbar">
  <span>🎧 Ghid</span>
  <input type="text" id="gUrl" placeholder="Server ghid (PC), ex: http://10.91.85.50:8000">
  <button onclick="saveGuide()">Salvează</button>
  <button id="gAsk">Ce e asta?</button>
  <label><input type="checkbox" id="gAuto"> Automat</label>
  <label><input type="checkbox" id="gVoice" checked> Voce</label>
  <select id="gVox" title="Ce voce folosește"><option value="pc">🗣 Voce PC (naturală)</option><option value="br">Voce browser</option></select>
  <select id="gRate" title="Viteza vorbirii"><option value="0.9">lent</option><option value="1" selected>normal</option><option value="1.15">rapid</option></select>
  <label><input type="checkbox" id="gSub" checked> Subtitrări</label>
  <select id="gLang"><option value="ro">Română</option><option value="en">English</option></select>
  <button id="gStop" title="Oprește povestirea">⏹</button>
  <button id="gLogBtn">Jurnal</button>
  <select id="uSel" title="Profil vizitator"><option value="">👤 fără profil</option></select>
  <button id="catBtn">📚 Exponate</button>
  <button id="arBtn">🕶 Galerie AR</button>
  <label id="pzLbl" title="Dacă o persoană din fața mașinii ridică mâna, mașina se oprește și nu mai poate merge înainte cât timp persoana e acolo"><input type="checkbox" id="pzOn"> 🛡 Pază persoane</label>
  <span id="gStat"></span>
</div>
<div id="qbar"><span>💬</span><span id="qCtx">Întreabă ghidul</span>
  <input type="text" id="qIn" placeholder="Scrie o întrebare și apasă Enter… (sau 🎤)">
  <button id="qMic" title="Vorbește (apasă încă o dată ca să termini)">🎤</button><button id="qSend">Trimite</button></div>
<div id="pzBan">🛑 Oprit: o persoană a cerut STOP — nu se poate merge înainte cât timp e în față</div>
<button id="talkStop">⏹ Oprește vocea</button>
<div id="log"><b>Jurnal ghid</b><div id="logList"></div></div>
<div id="cat"><div id="catHead">
  <button data-t="vazute">Văzute de mine</button><button data-t="fav">★ Favorite</button><button data-t="toate">Toate exponatele</button>
  <input type="text" id="catQ" placeholder="Caută titlu, autor, muzeu…"><select id="catMuz"><option value="">Toate muzeele</option></select>
  <span id="catInfo" style="font-size:12px;color:#999"></span><button id="catX">✕</button>
</div><div id="catBody"></div></div>
<div id="camwrap"><div id="sub"></div><img id="cam" alt=""><div id="nocam"><b>Camera nu e conectată</b> — controlul funcționează normal.<br><span style="font-size:12px">Pentru imagine: pornește IP Webcam pe telefonul de pe mașină, scrie sus adresa + <b>/video</b> și apasă „Salvează camera”. Reîncerc automat la 5 s.</span></div></div>
<div id="ctrl">
  <div><div class="stick" id="s1"><div class="knob"></div></div><div class="lbl">mers + lateral</div></div>
  <div id="mid">
    <div id="pad">
      <button data-d="rl">⟲</button><button data-d="f">▲</button><button data-d="rr">⟳</button>
      <button data-d="l">◀</button><button id="stop" style="font-size:13px;padding:0;border-radius:8px">STOP</button><button data-d="r">▶</button>
      <span></span><button data-d="b">▼</button><span></span>
    </div>
    <div id="dbg">—</div>
    <div style="width:100%;text-align:center;font-size:13px">Viteză: <b id="spv">60</b>%<br><input type="range" id="spd" min="20" max="100" value="60"></div>
    <div id="keys">Laptop: W/S sau ↑/↓ față-spate · A/D sau ←/→ lateral · Q/E rotire · Spațiu stop · sau ține apăsat pe butoane</div>
  </div>
  <div><div class="stick" id="s2"><div class="knob"></div></div><div class="lbl">rotire</div></div>
</div>
<script>
const st={s1:{x:0,y:0},s2:{x:0,y:0}};const keys={};const btn={};let stopped=false;
document.querySelectorAll('#pad button[data-d]').forEach(b=>{const d=b.dataset.d;
 const on=e=>{e.preventDefault();b.setPointerCapture&&b.setPointerCapture(e.pointerId);btn[d]=true;b.classList.add('on');stopped=false};
 const off=()=>{btn[d]=false;b.classList.remove('on')};
 b.addEventListener('pointerdown',on);b.addEventListener('pointerup',off);b.addEventListener('pointercancel',off);b.addEventListener('lostpointercapture',off)});
function stick(id){const el=document.getElementById(id),k=el.querySelector('.knob');let pid=null;
 function mv(e){const r=el.getBoundingClientRect(),R=r.width/2;let dx=e.clientX-r.left-R,dy=e.clientY-r.top-R;const d=Math.hypot(dx,dy),m=R-31;if(d>m){dx=dx/d*m;dy=dy/d*m}
  k.style.left=(R-31+dx)+'px';k.style.top=(R-31+dy)+'px';st[id].x=dx/m;st[id].y=dy/m}
 function up(){pid=null;k.style.left='44px';k.style.top='44px';st[id].x=0;st[id].y=0}
 el.addEventListener('pointerdown',e=>{pid=e.pointerId;el.setPointerCapture(pid);stopped=false;mv(e)});
 el.addEventListener('pointermove',e=>{if(e.pointerId===pid)mv(e)});
 el.addEventListener('pointerup',up);el.addEventListener('pointercancel',up)}
stick('s1');stick('s2');
const kmap={arrowup:'w',arrowdown:'s',arrowleft:'a',arrowright:'d'};
document.addEventListener('keydown',e=>{const tg=e.target.tagName;if((tg==='INPUT'&&e.target.type!=='range')||tg==='SELECT')return;const k=kmap[e.key.toLowerCase()]||e.key.toLowerCase();if(kmap[e.key.toLowerCase()])e.preventDefault();keys[k]=true;if(e.key===' '){doStop();e.preventDefault()}else stopped=false});
document.addEventListener('keyup',e=>{const k=kmap[e.key.toLowerCase()]||e.key.toLowerCase();keys[k]=false});
window.addEventListener('blur',()=>{for(const k in keys)keys[k]=false});
const spd=document.getElementById('spd');spd.oninput=()=>document.getElementById('spv').textContent=spd.value;
document.getElementById('stop').onclick=doStop;
function doStop(){stopped=true;fetch('/stop').catch(()=>{})}
const dz=v=>Math.abs(v)<0.12?0:v;
let lastSent='',zeroCount=0,busy=false;
async function tick(){
 let vy,vx,w;
 const kv=(keys.w?1:0)-(keys.s?1:0),kx=(keys.d?1:0)-(keys.a?1:0),kw=(keys.e?1:0)-(keys.q?1:0);
 const bv=(btn.f?1:0)-(btn.b?1:0),bx=(btn.r?1:0)-(btn.l?1:0),bw=(btn.rr?1:0)-(btn.rl?1:0);
 if(kv||kx||kw){vy=kv;vx=kx;w=kw}else if(bv||bx||bw){vy=bv;vx=bx;w=bw}else{vy=-dz(st.s1.y);vx=dz(st.s1.x);w=dz(st.s2.x)}
 if(stopped){vy=vx=w=0}
 if(window.onDrive)try{window.onDrive(vy,vx,w,spd.value/100)}catch(e){}
 const q=`vy=${Math.round(vy*100)}&vx=${Math.round(vx*100)}&w=${Math.round(w*100)}&s=${spd.value}`;
 const zero=!vy&&!vx&&!w;
 if(zero){if(q===lastSent&&zeroCount>=3)return;zeroCount++}else zeroCount=0;
 if(busy)return;busy=true;lastSent=q;
 const ac=new AbortController();const t=setTimeout(()=>ac.abort(),300);
 const dbg=document.getElementById('dbg');
 try{const r=await fetch('/cmd?'+q,{signal:ac.signal});dbg.textContent=(zero?'oprit':'trimis')+' vy='+Math.round(vy*100)+' vx='+Math.round(vx*100)+' w='+Math.round(w*100)+(r.ok?' ✓':' ✗ '+r.status);dbg.style.color=r.ok?'#7c7':'#e66'}
 catch(e){dbg.textContent='✗ ESP32 nu răspunde';dbg.style.color='#e66'}finally{clearTimeout(t);busy=false}}
setInterval(tick,100);
const cam=document.getElementById('cam'),nocam=document.getElementById('nocam'),cu=document.getElementById('camUrl');
let camTarget='',camRetry=null;
function camOff(){document.body.classList.add('nocam');nocam.style.display='block'}
function camOn(){document.body.classList.remove('nocam');nocam.style.display='none'}
function setCam(u){cu.value=u||'';camTarget=u||'';clearTimeout(camRetry);
 if(u){cam.src=u}else{cam.removeAttribute('src');camOff()}}
cam.onload=camOn;
cam.onerror=()=>{camOff();clearTimeout(camRetry);if(camTarget)camRetry=setTimeout(()=>{cam.src=camTarget+(camTarget.includes('?')?'&':'?')+'r='+Date.now()},5000)};
camOff();
function saveCam(){let u=cu.value.trim();if(u&&!/^https?:/i.test(u))u='http://'+u;try{const x=new URL(u);if(u&&(x.pathname===''||x.pathname==='/'))u=x.origin+'/video'}catch(e){}cu.value=u;fetch('/setcam?url='+encodeURIComponent(u)).then(()=>setCam(u))}
async function status(){try{const r=await fetch('/status',{cache:'no-store'});const j=await r.json();
 document.getElementById('dEsp').style.background='#2ecc71';
 const p=document.getElementById('dPs2'),t=document.getElementById('tPs2');
 const c=['#e74c3c','#f39c12','#2ecc71'],n=['fără UNO/receptor','PS2: manetă oprită','PS2 activ (viteza '+j.speed+')'];
 if(!j.uno){p.style.background='#e74c3c';t.textContent='UNO nu răspunde'}else{p.style.background=c[j.ps2]||'#666';t.textContent=n[j.ps2]||'PS2'}
 status.blocat=!!j.blocat;
 if(!status.init){status.init=1;setCam(j.cam);setGuide(j.guide||'')}}catch(e){document.getElementById('dEsp').style.background='#e74c3c'}}
setInterval(status,1000);status();

// ================= GHID MUZEU =================
const G={url:'',busy:false,lastId:null,speaking:false,timers:[]};
const $=id=>document.getElementById(id);
const gUrl=$('gUrl'),gAuto=$('gAuto'),gVoice=$('gVoice'),gSub=$('gSub'),gLang=$('gLang'),sub=$('sub');
function lsGet(k,d){try{const v=localStorage.getItem(k);return v===null?d:v}catch(e){return d}}
function lsSet(k,v){try{localStorage.setItem(k,v)}catch(e){}}
gVoice.checked=lsGet('gVoice','1')==='1';$('gVox').value=lsGet('gVox','pc');$('gRate').value=lsGet('gRate','1');$('gVox').onchange=()=>lsSet('gVox',$('gVox').value);$('gRate').onchange=()=>lsSet('gRate',$('gRate').value);gSub.checked=lsGet('gSub','1')==='1';gLang.value=lsGet('gLang','ro');
gVoice.onchange=()=>{lsSet('gVoice',gVoice.checked?'1':'0');if(!gVoice.checked)stopTalk()};
gSub.onchange=()=>{lsSet('gSub',gSub.checked?'1':'0');if(!gSub.checked)showSub('')};
gLang.onchange=()=>lsSet('gLang',gLang.value);
gAuto.onchange=()=>{G.lastId=null;gStat(gAuto.checked?'Automat: caut exponate…':'')};
function gStat(t,c){const e=$('gStat');e.textContent=t||'';e.style.color=c||'#aaa'}
function setGuide(u){G.url=u||'';gUrl.value=G.url;checkGuide()}
function saveGuide(){let u=gUrl.value.trim().replace(/\/+$/,'');if(u&&!/^https?:/i.test(u))u='http://'+u;
 fetch('/setguide?url='+encodeURIComponent(u)).catch(()=>{});setGuide(u)}
async function checkGuide(){if(!G.url){gStat('Scrie adresa serverului ghid de pe PC');return}
 try{const j=await (await fetch(G.url+'/health',{cache:'no-store'})).json();G.tts=!!j.tts;G.stt=!!j.stt;if(!G.tts&&$('gVox').value==='pc')$('gVox').value='br';$('gVox').options[0].disabled=!G.tts;gStat('Ghid conectat ✓ ('+j.exponate+' exponate'+(G.tts?', voce naturală':'')+')','#7c7')}
 catch(e){gStat('✗ Serverul ghidului nu răspunde ('+G.url+')','#e66')}}
function showSub(t){sub.textContent=t||'';sub.style.display=(t&&gSub.checked)?'block':'none'}
function sentences(t){return (t.match(/[^.!?…]+[.!?…]+["”»)]*\s*|[^.!?…]+$/g)||[t]).map(s=>s.trim()).filter(Boolean)}
function pickVoice(lang){const vs=speechSynthesis.getVoices().filter(v=>v.lang&&v.lang.toLowerCase().startsWith(lang));
 return vs.find(v=>/natural|online|google/i.test(v.name))||vs[0]||null}
if('speechSynthesis' in window)speechSynthesis.onvoiceschanged=()=>{};
function stopTalk(){try{speechSynthesis.cancel()}catch(e){}if(G.audio){try{G.audio.pause()}catch(e){}G.audio=null}G.timers.forEach(clearTimeout);G.timers=[];G.speaking=false;showSub('')}
function present(text){stopTalk();const s=sentences(text);G.speaking=true;
 const lang=gLang.value;const rate=parseFloat($('gRate').value)||1;
 if(gVoice.checked&&G.tts&&$('gVox').value==='pc'){
  const mk=i=>{const a=new Audio(G.url+'/tts?lang='+lang+'&text='+encodeURIComponent(s[i]));a.preload='auto';a.playbackRate=rate;return a};
  let nextA=s.length?mk(0):null;
  const play=i=>{if(i>=s.length||!G.speaking){G.speaking=false;G.audio=null;showSub('');return}
   const a=nextA;nextA=(i+1<s.length)?mk(i+1):null;G.audio=a;
   a.onplay=()=>showSub(s[i]);a.onended=()=>play(i+1);
   a.onerror=()=>{gStat('Vocea PC nu a mers, folosesc vocea browserului','#e9b44c');$('gVox').value='br';present(s.slice(i).join(' '))};
   a.play().catch(()=>a.onerror())};
  play(0);
 }else if(gVoice.checked&&'speechSynthesis' in window){
  const v=pickVoice(lang);
  if(!v&&lang==='ro')gStat('Atenție: dispozitivul nu are voce română instalată; citesc cu vocea implicită','#e9b44c');
  const next=i=>{if(i>=s.length||!G.speaking){G.speaking=false;showSub('');return}
   const u=new SpeechSynthesisUtterance(s[i]);u.lang=lang==='ro'?'ro-RO':'en-US';if(v)u.voice=v;u.rate=rate;
   u.onstart=()=>showSub(s[i]);u.onend=()=>next(i+1);u.onerror=()=>next(i+1);speechSynthesis.speak(u)};
  next(0);
 }else{let t=0;s.forEach((x,i)=>{G.timers.push(setTimeout(()=>showSub(x),t));t+=Math.max(2500,x.length*65)});
  G.timers.push(setTimeout(()=>{G.speaking=false;showSub('')},t))}}
function esc(t){return String(t||'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))}
function addLog(j){const d=document.createElement('div');d.className='e';
 const meta=[j.autor,j.data,j.muzeu].filter(Boolean).join(' · ')+(j.sursa==='baza'?' · potrivire '+Math.round(j.scor*100)+'%':' · descriere AI (neidentificat)');
 d.innerHTML='<div class="t">'+esc(j.titlu)+'</div><div class="m">'+esc(meta)+'</div><div>'+esc(j.text)+'</div>'+(j.url?'<a href="'+esc(j.url)+'" target="_blank">detalii la muzeu</a>':'');
 $('logList').prepend(d)}
async function ask(id,scor){
 if(!G.url){gStat('Scrie mai întâi adresa serverului ghid (PC)','#e66');return}
 if(!camTarget&&!id){gStat('Camera nu e setată — ghidul are nevoie de imagine','#e66');return}
 if(G.busy)return;G.busy=true;gStat('Analizez imaginea…','#9cf');
 try{let q='lang='+gLang.value+'&cam='+encodeURIComponent(camTarget);if(id)q+='&id='+encodeURIComponent(id)+'&scor='+scor;if(U.name)q+='&user='+encodeURIComponent(U.name);
  const r=await fetch(G.url+'/narrate?'+q);const j=await r.json();if(j.eroare)throw new Error(j.eroare);
  if(j.id){if(j.id!==G.lastId)Q.ist=[];G.lastId=j.id;G.lastTitle=j.titlu;$('qCtx').textContent='Despre: '+j.titlu}addLog(j);present(j.text);if(U.name)loadProfile();
  gStat((j.sursa==='baza'?'Recunoscut: ':'')+j.titlu+' ('+j.secunde+' s)','#7c7')}
 catch(e){gStat('✗ '+e.message,'#e66')}finally{G.busy=false}}
$('gAsk').onclick=()=>ask();
$('gStop').onclick=stopTalk;
$('gLogBtn').onclick=()=>$('log').classList.toggle('on');
setInterval(async()=>{if(!gAuto.checked||G.busy||G.speaking||!G.url||!camTarget)return;
 try{const j=await (await fetch(G.url+'/identify?cam='+encodeURIComponent(camTarget))).json();
  if(j.match&&j.id!==G.lastId){G.lastId=j.id;ask(j.id,j.scor)}}catch(e){}},4000);

// ================= PROFILURI + CATALOG =================
const U={name:lsGet('uName',''),prof:null};const C={tab:'toate',page:1,items:[]};
const uSel=$('uSel');
async function gj(path){const r=await fetch(G.url+path,{cache:'no-store'});const j=await r.json();if(j.eroare)throw new Error(j.eroare);return j}
async function loadProfiles(){if(!G.url)return;try{const j=await gj('/profiluri');
 uSel.innerHTML='<option value="">👤 fără profil</option>'+j.profiluri.map(p=>'<option value="'+esc(p.nume)+'">👤 '+esc(p.nume)+' ('+p.vazute+')</option>').join('')+'<option value="__new">+ Profil nou…</option><option value="__del">🗑 Șterge profilul curent</option>';
 uSel.value=U.name&&j.profiluri.some(p=>p.nume===U.name)?U.name:'';if(!uSel.value)U.name='';if(U.name)loadProfile()}catch(e){}}
async function loadProfile(){if(!U.name){U.prof=null;return}try{U.prof=await gj('/profil?nume='+encodeURIComponent(U.name));
 const o=[...uSel.options].find(x=>x.value===U.name);if(o)o.textContent='👤 '+U.name+' ('+U.prof.vazute+')';if($('cat').classList.contains('on')&&C.tab!=='toate')renderCat()}catch(e){U.prof=null}}
uSel.onchange=async()=>{const v=uSel.value;
 if(v==='__new'){const n=(prompt('Numele profilului (ex. Marian):')||'').trim();if(n){try{await gj('/profil/creeaza?nume='+encodeURIComponent(n)+'&lang='+gLang.value);U.name=n}catch(e){alert(e.message)}}}
 else if(v==='__del'){if(U.name&&confirm('Ștergi profilul '+U.name+' și tot istoricul lui?')){try{await gj('/profil/sterge?nume='+encodeURIComponent(U.name))}catch(e){}U.name=''}}
 else U.name=v;
 lsSet('uName',U.name);await loadProfiles();if(U.prof&&U.prof.limba){gLang.value=U.prof.limba;lsSet('gLang',gLang.value)}};
gLang.addEventListener('change',()=>{if(U.name)gj('/profil/limba?nume='+encodeURIComponent(U.name)+'&lang='+gLang.value).catch(()=>{})});
const img=id=>G.url+'/img/'+encodeURIComponent(id)+'.jpg';
function setTab(t){C.tab=t;C.page=1;document.querySelectorAll('#catHead button[data-t]').forEach(b=>b.classList.toggle('act',b.dataset.t===t));
 $('catQ').style.display=$('catMuz').style.display=(t==='toate')?'':'none';renderCat()}
document.querySelectorAll('#catHead button[data-t]').forEach(b=>b.onclick=()=>setTab(b.dataset.t));
$('catBtn').onclick=()=>{if(!G.url){gStat('Scrie mai întâi adresa serverului ghid','#e66');return}$('cat').classList.add('on');setTab(U.name?'vazute':'toate')};
$('catX').onclick=()=>$('cat').classList.remove('on');
let qT=null;$('catQ').oninput=()=>{clearTimeout(qT);qT=setTimeout(()=>{C.page=1;renderCat()},350)};
$('catMuz').onchange=()=>{C.page=1;renderCat()};
function card(e){return '<div class="card" data-id="'+esc(e.id)+'"><img loading="lazy" src="'+img(e.id)+'" onerror="this.style.visibility=\'hidden\'"><div class="ct">'+esc(e.titlu)+'</div><div class="cm">'+esc([e.autor,e.data].filter(Boolean).join(' · '))+'<br>'+esc(e.muzeu||'')+'</div></div>'}
function bindCards(){document.querySelectorAll('#catBody [data-id]').forEach(c=>c.onclick=()=>showDet(c.dataset.id))}
async function renderCat(more){const body=$('catBody');const info=$('catInfo');
 try{
 if(C.tab==='toate'){const j=await gj('/exponate?page='+C.page+'&limit=48&q='+encodeURIComponent($('catQ').value)+'&muzeu='+encodeURIComponent($('catMuz').value));
  if($('catMuz').options.length<2)$('catMuz').innerHTML='<option value="">Toate muzeele</option>'+j.muzee.map(m=>'<option value="'+esc(m[0])+'">'+esc(m[0])+' ('+m[1]+')</option>').join('');
  C.items=more?C.items.concat(j.items):j.items;info.textContent=j.total+' exponate';
  body.innerHTML='<div class="grid">'+C.items.map(card).join('')+'</div>'+(C.items.length<j.total?'<button id="catMore">Mai multe</button>':'');
  if($('catMore'))$('catMore').onclick=()=>{C.page++;renderCat(true)};
 }else{
  if(!U.name){body.innerHTML='<p>Alege sau creează un profil (meniul 👤 din rândul Ghid) ca să-ți păstrez exponatele văzute și favoritele.</p>';info.textContent='';return}
  await loadProfile();const p=U.prof||{istoric:[],favorite:[]};
  if(C.tab==='vazute'){const seen=new Set();const rows=p.istoric.filter(h=>h.id?(!seen.has(h.id)&&seen.add(h.id)):true);
   info.textContent=p.vazute+' exponate văzute';
   body.innerHTML=rows.length?rows.map(h=>'<div class="vz" '+(h.id?'data-id="'+esc(h.id)+'"':'')+'>'+(h.id?'<img src="'+img(h.id)+'" onerror="this.style.visibility=\'hidden\'">':'<div style="width:90px"></div>')+'<div><b>'+esc(h.titlu)+'</b><div style="font-size:12px;color:#999">'+esc([h.autor,h.muzeu,h.ora].filter(Boolean).join(' · '))+'</div><div style="font-size:13px;margin-top:3px">'+esc((h.text||'').slice(0,220))+'…</div></div></div>').join('')+'<button id="catMore">Șterge istoricul</button>':'<p>Încă nu ai văzut niciun exponat cu acest profil.</p>';
   if($('catMore'))$('catMore').onclick=async()=>{if(confirm('Ștergi istoricul?')){await gj('/profil/sterge_istoric?nume='+encodeURIComponent(U.name));renderCat()}};
  }else{const items=[];for(const id of p.favorite){try{items.push(await gj('/exponat?id='+encodeURIComponent(id)))}catch(e){}}
   info.textContent=items.length+' favorite';body.innerHTML=items.length?'<div class="grid">'+items.map(card).join('')+'</div>':'<p>Nu ai favorite. Deschide un exponat și apasă ★.</p>'}
 }
 bindCards()}catch(e){body.innerHTML='<p style="color:#e66">✗ '+esc(e.message)+'</p>'}}
async function showDet(id){const body=$('catBody');try{const e=await gj('/exponat?id='+encodeURIComponent(id));
 const isFav=U.prof&&U.prof.favorite.includes(id);
 const f=[['Autor','autor'],['Datare','data'],['Material','material'],['Tip','clasificare'],['Cultură','cultura'],['Loc','loc'],['Muzeu','muzeu'],['Dimensiuni','dimensiuni']];
 body.innerHTML='<div class="det"><img src="'+img(id)+'" onerror="this.style.display=\'none\'"><div class="f"><h2 style="margin:0 0 8px">'+esc(e.titlu)+'</h2>'+
  f.filter(x=>e[x[1]]).map(x=>'<div><b>'+x[0]+':</b> '+esc(e[x[1]])+'</div>').join('')+(e.descriere?'<p>'+esc(e.descriere)+'</p>':'')+
  (e.url?'<a href="'+esc(e.url)+'" target="_blank" style="color:#6aa8ff">pagina exponatului</a><br>':'')+
  '<button id="dSay">🔊 Povestește</button>'+(U.name?'<button id="dFav">'+(isFav?'★ Scoate din favorite':'☆ Adaugă la favorite')+'</button>':'')+'<button id="dBack" style="background:#444">← Înapoi</button></div></div>';
 $('dSay').onclick=()=>ask(id,1);$('dBack').onclick=()=>renderCat();
 if($('dFav'))$('dFav').onclick=async()=>{U.prof=await gj('/profil/fav?nume='+encodeURIComponent(U.name)+'&id='+encodeURIComponent(id));showDet(id)};
 }catch(err){body.innerHTML='<p style="color:#e66">✗ '+esc(err.message)+'</p>'}}
const _setGuide=setGuide;setGuide=function(u){_setGuide(u);loadProfiles()};

function layoutPanels(){const t=Math.round($('qbar').getBoundingClientRect().bottom+6)+'px';$('log').style.top=t;$('cat').style.top=t}
window.addEventListener('resize',layoutPanels);setTimeout(layoutPanels,50);layoutPanels();
// ================= ÎNTREBĂRI (scris + microfon) =================
const Q={ist:[],rec:null,stream:null,timer:null};
function addChat(cls,who,text){const d=document.createElement('div');d.className='e';
 d.innerHTML='<div class="'+(cls==='q'?'q':'')+'"><b>'+who+'</b> '+esc(text)+'</div>';$('logList').prepend(d);$('log').classList.add('on')}
async function sendQ(text){text=(text||'').trim();if(!text)return;
 if(!G.url){gStat('Scrie mai întâi adresa serverului ghid','#e66');return}
 stopTalk();$('qIn').value='';addChat('q','🧑 Tu:',text);gStat('Ghidul se gândește…','#9cf');
 try{const r=await fetch(G.url+'/intreaba',{method:'POST',headers:{'Content-Type':'text/plain'},
   body:JSON.stringify({q:text,lang:gLang.value,id:G.lastId,ist:Q.ist,user:U.name,cam:camTarget})});
  const j=await r.json();if(j.eroare)throw new Error(j.eroare);
  Q.ist.push({q:text,a:j.raspuns});Q.ist=Q.ist.slice(-6);
  addChat('a','🎧 Ghid:',j.raspuns);present(j.raspuns);gStat('Răspuns în '+j.secunde+' s','#7c7')}
 catch(e){gStat('✗ '+e.message,'#e66')}}
$('qSend').onclick=()=>sendQ($('qIn').value);
$('qIn').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();sendQ($('qIn').value)}});
function micStop(){if(Q.rec&&Q.rec.state==='recording')Q.rec.stop();clearTimeout(Q.timer)}
$('qMic').onclick=async()=>{
 if(Q.rec&&Q.rec.state==='recording'){micStop();return}
 if(!G.url){gStat('Scrie mai întâi adresa serverului ghid','#e66');return}
 if(!G.stt){gStat('Microfonul nu e instalat pe PC: rulează 5_microfon.bat și repornește ghidul','#e66');return}
 if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia||!window.MediaRecorder){
  alert('Browserul blochează microfonul pe pagini http.\n\nChrome / Brave / Edge: deschide adresa\nchrome://flags/#unsafely-treat-insecure-origin-as-secure\n(în Brave: brave://flags/...), scrie acolo:\n'+location.origin+'\napoi Enabled și Relaunch.\n\nPoți scrie întrebarea și în căsuța de text.');return}
 try{stopTalk();Q.stream=await navigator.mediaDevices.getUserMedia({audio:true});
  const chunks=[];Q.rec=new MediaRecorder(Q.stream);
  Q.rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
  Q.rec.onstop=async()=>{$('qMic').classList.remove('rec');$('qMic').textContent='🎤';Q.stream.getTracks().forEach(t=>t.stop());
   const blob=new Blob(chunks,{type:Q.rec.mimeType||'audio/webm'});if(blob.size<1500){gStat('Nu am auzit nimic','#e9b44c');return}
   gStat('Transcriu ce ai spus…','#9cf');
   try{const r=await fetch(G.url+'/stt?lang='+gLang.value,{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:blob});
    const j=await r.json();if(j.eroare)throw new Error(j.eroare);
    if(!j.text){gStat('Nu am înțeles, mai încearcă','#e9b44c');return}
    $('qIn').value=j.text;sendQ(j.text)}catch(e){gStat('✗ '+e.message,'#e66')}};
  Q.rec.start();$('qMic').classList.add('rec');$('qMic').textContent='⏹ Gata';gStat('Te ascult… (apasă ⏹ când termini)','#9cf');
  Q.timer=setTimeout(micStop,15000)}
 catch(e){gStat('✗ Microfon: '+e.message,'#e66')}};

// ================= STOP VOCE + AR =================
$('talkStop').onclick=stopTalk;
// ---- pază persoane (detectare pe PC, blocare în UNO) ----
const pzOn=$('pzOn');pzOn.checked=lsGet('paza','0')=='1';const PZ={stare:null};
async function pzSet(){lsSet('paza',pzOn.checked?'1':'0');if(!G.url){if(pzOn.checked)gStat('Setează serverul ghid (PC) pentru Pază persoane','#e66');return}
 try{const r=await fetch(G.url+'/paza?on='+(pzOn.checked?1:0)+'&esp='+encodeURIComponent(location.origin)+'&cam='+encodeURIComponent(camTarget));
  const j=await r.json();if(j.eroare&&r.status!=200){pzOn.checked=false;lsSet('paza','0');gStat(j.eroare,'#e66')}else gStat(pzOn.checked?'🛡 Pază persoane pornită':'Pază persoane oprită')}catch(e){gStat('Serverul ghid nu răspunde (pază)','#e66')}}
pzOn.onchange=pzSet;
setInterval(async()=>{let bl=status.blocat;
 if(pzOn.checked&&G.url){try{const j=await (await fetch(G.url+'/paza'+(PZ.trimis?'':'?on=1&esp='+encodeURIComponent(location.origin)+'&cam='+encodeURIComponent(camTarget)))).json();
  PZ.trimis=j.on;PZ.stare=j;bl=bl||j.blocat;$('pzLbl').title='Pază: '+(j.mesaj||'')+(j.eroare?' ('+j.eroare+')':'')}catch(e){PZ.trimis=false}}
 $('pzBan').style.display=bl?'block':'none'},1000);
setInterval(()=>{$('talkStop').style.display=G.speaking?'block':'none'},250);
document.addEventListener('keydown',e=>{if(e.key==='Escape')stopTalk()});
$('arBtn').onclick=()=>{
 if(!G.url){gStat('Scrie mai întâi adresa serverului ghid','#e66');return}
 if(window.AR){window.AR.toggle();return}
 gStat('Încarc galeria AR…','#9cf');
 const sc=document.createElement('script');sc.type='module';sc.src=G.url+'/ar.js?v='+Date.now();
 sc.onerror=()=>gStat('✗ Nu pot încărca ar.js de pe serverul ghidului (repornește-l)','#e66');
 document.head.appendChild(sc)};
</script></body></html>
)rawliteral";
