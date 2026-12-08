// Pagina web a mașinii (în fișier separat ca Arduino IDE să nu insereze #line în ea)
#pragma once
#include <Arduino.h>

const char PAGE[] PROGMEM = R"rawliteral(
<!DOCTYPE html><html lang="ro"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,user-scalable=no">
<title>Ghidul Muzeului · Mecu</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Serif:wght@500;600;700&family=Inter:wght@400;500;600;700&display=swap">
<style>
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
:root{--g:#263a6e;--gd:#17244a;--y:#a8222f;--yd:#7e1822;--r:#c62828;--rd:#8e1c1c;--o:#3d7bc4;--lb:#5aa0e0;--bd:#d3dae8;--mut:#465072;--bg:#f2f4f8;--ink:#101830;--cr:#e9eff9;--hd:#263a6e}
body{margin:0;background:var(--bg);color:var(--ink);font-family:Inter,system-ui,sans-serif;font-size:14.5px;min-height:100vh;display:flex;flex-direction:column}
button,input,select{font:inherit;color:inherit}
button{cursor:pointer}
.serif{font-family:'Noto Serif',Georgia,serif;font-weight:600}
header{display:flex;flex-wrap:wrap;align-items:center;gap:10px;padding:10px 22px;background:var(--hd);color:#f3e9dc;border-bottom:3px solid var(--lb)}
#brand{display:flex;align-items:center;gap:10px;margin-right:auto}
#brand h1{margin:0;font-size:24px;color:#fff;line-height:1}
#brand small{display:block;font-size:12px;color:#b9c7e6;font-weight:500;margin-top:3px;letter-spacing:.3px}
nav{display:flex;flex-wrap:wrap;gap:4px;padding:4px;border-radius:12px;background:#1c2c58}
nav button{border:none;background:none;padding:9px 14px;border-radius:6px;font-family:'Noto Serif',Georgia,serif;font-weight:600;font-size:15px;color:#fff}
nav button.act,nav button:hover{background:#fff;color:var(--g)}
#uSel{height:42px;border-radius:10px;border:1px solid #4a5f99;background:#1c2c58;color:#fff;padding:0 8px;font-weight:800;max-width:190px}
.b3{border:none;border-radius:11px;font-weight:600;letter-spacing:.2px;box-shadow:0 1px 0 var(--sh),0 2px 6px #17244a22;transition:transform .05s,filter .15s}.b3:hover{filter:brightness(1.06)}
.b3:active{transform:translateY(1px);box-shadow:0 0 0 var(--sh)}
.by{background:var(--y);color:#fff;--sh:var(--yd)}.bo{background:#fff;color:var(--r);border:2px solid var(--r);border-radius:11px;font-weight:600}.bo:hover{background:#fdecec}.bg{background:var(--g);color:#fff;--sh:var(--gd)}.br{background:var(--r);color:#fff;--sh:var(--rd)}
.bw{border:1px solid var(--bd);background:#fff;border-radius:10px;font-weight:600;color:var(--ink)}
#setBtn{height:42px;padding:0 14px;display:flex;align-items:center;gap:7px}
main{flex:1;display:flex;flex-wrap:wrap;gap:18px;padding:18px 20px;max-width:1500px;width:100%;margin:0 auto}
#left{flex:999 1 520px;min-width:0;display:flex;flex-direction:column;gap:14px}
#right{flex:1 1 340px;display:flex;flex-direction:column;gap:14px;min-width:0}
#camwrap{position:relative;min-height:min(60vh,520px);border-radius:14px;overflow:hidden;background:#18213d;border:1px solid #cfd7e6;box-shadow:0 8px 24px #17244a1f;display:flex;align-items:center;justify-content:center}
#cam{max-width:100%;max-height:min(60vh,520px);object-fit:contain;display:block}
body.nocam #cam{display:none}
body.nocam #camwrap{min-height:230px}
#nocam{position:absolute;color:#c7d1ea;text-align:center;padding:20px;font-size:15px;max-width:480px}
#chips{position:absolute;left:12px;top:12px;display:flex;flex-wrap:wrap;gap:6px;z-index:3;font-size:12px;font-weight:600}
#chips>span{padding:6px 11px;border-radius:8px;background:#fffffff0;color:var(--ink);box-shadow:0 1px 4px #0002}
.dot{display:inline-block;width:9px;height:9px;border-radius:50%;background:#aaa;margin-right:5px}
#chips .dot{padding:0;box-shadow:none;border-radius:50%}
#pzChip{background:#fdecee!important;color:#8f1d28!important;display:none}
#sub{display:none;position:absolute;bottom:14px;left:50%;transform:translateX(-50%);max-width:92%;background:#000b;color:#fff;font-size:19px;line-height:1.35;padding:8px 14px;border-radius:12px;text-align:center;z-index:4;pointer-events:none}
#acts{display:flex;flex-wrap:wrap;gap:12px}
#acts button{flex:1 1 170px;height:54px;font-size:16px}
#gStat{font-size:13px;color:var(--mut);min-height:18px;font-weight:500}
.card2{padding:16px;border-radius:14px;background:#fff;border:1px solid var(--bd);box-shadow:0 2px 10px #17244a0d}
.eyebrow{font-size:11px;letter-spacing:1.8px;color:#a8222f;font-weight:700}
#now{display:flex;gap:12px;margin-top:8px;align-items:center}
#nowImg{width:70px;height:86px;flex:none;border-radius:4px;background:#e9eff9;border:4px solid #263a6e;object-fit:cover}
#nowT{margin:0;font-size:22px;line-height:1.15}
#nowM{color:var(--mut);font-size:13px}
#nowFav{width:44px;height:44px;flex:none;font-size:18px;margin-left:auto}
#talk{display:flex;gap:8px;align-items:flex-end;margin-top:12px}
#bubble{flex:1;padding:11px 13px;border-radius:14px 14px 14px 4px;background:var(--cr);line-height:1.5;font-weight:500;max-height:150px;overflow:auto}
#qbar{display:flex;gap:7px;margin-top:12px;align-items:center}
#qbar input{flex:1;min-width:0;height:44px;padding:0 13px;border-radius:10px;border:1px solid var(--bd);background:#fff}
#qMic{width:44px;height:44px;border:none;border-radius:10px;background:var(--g);color:#fff;font-size:18px;flex:none}
#qMic.rec{background:var(--r);width:auto;padding:0 10px;font-size:14px}
#qSend{height:44px;padding:0 12px;flex:none}
#qCtx{font-size:12px;color:var(--mut);margin-top:6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#drive{display:flex;flex-wrap:wrap;gap:14px;align-items:center;justify-content:center}
#pad{display:grid;grid-template-columns:repeat(3,56px);grid-template-rows:repeat(3,52px);gap:7px;flex:none}
#pad button{border:none;border-radius:11px;background:var(--g);color:#fff;font-size:18px;font-weight:600;box-shadow:0 2px 0 var(--gd);touch-action:none;user-select:none;-webkit-user-select:none}
#pad button.rot{background:#fff;color:var(--g);border:1px solid var(--bd);box-shadow:0 2px 0 #cfd7e6}
#pad button.on{transform:translateY(1px);box-shadow:none;background:var(--lb);color:#fff}
#pad #stop{background:var(--r);box-shadow:0 2px 0 var(--rd);border-radius:50%;font-size:11px;letter-spacing:.5px}
#spdBox{flex:1 1 150px;display:flex;flex-direction:column;gap:8px;min-width:150px}
#spdP{display:flex;gap:6px}
#spdP button{flex:1;height:44px}
#spdP button.act{background:var(--g);border-color:var(--g);color:#fff}
#dbg{font-size:11px;color:#8a948d;font-family:monospace;min-height:14px;text-align:center}
#sticks{display:none;width:100%;justify-content:space-between}
.stick{width:130px;height:130px;border-radius:50%;background:var(--cr);border:2px solid var(--bd);position:relative;touch-action:none}
.knob{width:62px;height:62px;border-radius:50%;background:var(--g);position:absolute;left:34px;top:34px;pointer-events:none}
.lbl{font-size:11px;color:var(--mut);text-align:center;margin-top:3px}
@media (pointer:coarse){#sticks{display:flex}}
#keys{font-size:12px;color:var(--mut)}
/* setări */
#veil{position:fixed;inset:0;background:#10183066;z-index:20;display:none}
#set{position:fixed;top:0;right:0;bottom:0;width:min(410px,100%);background:#fff;z-index:21;box-shadow:-8px 0 30px #0002;padding:18px 20px;overflow-y:auto;display:none;flex-direction:column;gap:16px}
body.seton #veil{display:block}body.seton #set{display:flex}
#set h2{margin:0;font-size:26px;color:var(--g)}
#set h3{margin:0 0 2px;font-size:11px;letter-spacing:1.8px;color:#a8222f;border-bottom:1px solid var(--bd);padding-bottom:6px}
#set section{display:flex;flex-direction:column;gap:8px}
#set label{font-weight:500;font-size:14px}
#set input[type=text]{width:100%;height:42px;padding:0 11px;border-radius:10px;border:1px solid var(--bd)}
#set select{height:42px;border-radius:10px;border:1px solid var(--bd);background:#fff;padding:0 8px;width:100%}
#set input[type=range]{width:100%;accent-color:var(--g)}
#set input[type=checkbox]{width:20px;height:20px;accent-color:var(--g);vertical-align:middle;margin-right:6px}
.row{display:flex;gap:8px;align-items:center}.row>*{flex:1}
.sv{flex:none!important;height:42px;padding:0 12px}
#stDots{display:flex;flex-wrap:wrap;gap:12px;font-size:13px;font-weight:600}
/* panouri */
#log{position:fixed;top:84px;right:10px;bottom:10px;width:380px;max-width:95vw;background:#fff;border:1px solid var(--bd);border-radius:18px;padding:14px;overflow:auto;z-index:15;box-shadow:0 10px 30px #0002;display:none}
#log.on{display:block}
#log .e{border-bottom:1px solid #eee;padding:8px 0;font-size:14px;line-height:1.45}
#log .t{font-weight:800;font-size:15px}
#log .m{color:var(--mut);font-size:12px;margin:2px 0 4px}
#log a{color:var(--g)}
#log .q{color:#1d5fa8}
#cat{position:fixed;top:84px;left:10px;right:10px;bottom:10px;background:#fff;border:1px solid var(--bd);border-radius:20px;z-index:16;display:none;flex-direction:column;box-shadow:0 10px 30px #0003}
#cat.on{display:flex}
#catHead{display:flex;gap:6px;align-items:center;padding:10px 12px;border-bottom:1px solid var(--bd);flex-wrap:wrap}
#catHead button,#catHead select,#catHead input{background:#fff;border:1px solid var(--bd);border-radius:9px;padding:7px 12px;font-size:14px;font-weight:600}
#catHead button.act{background:var(--g);border-color:var(--g);color:#fff}
#catHead input{flex:1;min-width:140px}
#catBody{flex:1;overflow:auto;padding:12px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:12px}
.card{background:#fff;border:1px solid var(--bd);border-radius:16px;overflow:hidden;cursor:pointer}
.card img{width:100%;height:130px;object-fit:cover;background:#e7e2d6;display:block}
.card .ct{padding:7px 9px 2px;font-size:14px;font-weight:800;line-height:1.25}
.card .cm{padding:0 9px 9px;font-size:12px;color:var(--mut)}
.vz{display:flex;gap:10px;border-bottom:1px solid #eee;padding:8px 0;cursor:pointer}
.vz img{width:90px;height:70px;object-fit:cover;border-radius:8px;background:#e7e2d6;flex:none}
.det{display:flex;gap:16px;flex-wrap:wrap}
.det img{max-width:420px;width:100%;border-radius:14px;background:#e7e2d6}
.det .f{flex:1;min-width:260px;font-size:15px;line-height:1.5}
.det .f b{color:var(--mut);font-weight:700}
.det button{background:var(--g);color:#fff;border:none;border-radius:12px;padding:9px 14px;margin:8px 6px 0 0;font-weight:800}
#catMore{display:block;margin:12px auto;background:#fff;border:2px solid var(--bd);border-radius:12px;padding:8px 18px;font-weight:800}
#talkStop{display:none;position:fixed;left:50%;transform:translateX(-50%);bottom:22px;z-index:9;padding:12px 26px;font-size:15px}
#pzBan{display:none;pointer-events:none;position:fixed;top:0;left:0;right:0;z-index:19;background:var(--r);color:#fff;text-align:center;font-size:19px;font-weight:800;padding:12px;box-shadow:0 3px 14px #0006}
@media (max-width:640px){header{padding:8px 10px;gap:6px}#brand h1{font-size:18px}#brand .mecu{width:36px!important;height:36px!important}#brand small{display:none}nav{order:3;width:100%;justify-content:space-between;padding:4px}nav button{padding:8px 9px;font-size:13px}#uSel{height:40px;max-width:112px;font-size:13px}#setBtn{height:40px;padding:0 10px;font-size:14px}#setBtn .lt{display:none}main{padding:10px;gap:12px}#acts{gap:8px}#acts button{flex:1 1 0;height:52px;font-size:15px;padding:0 4px}#camwrap{border-width:4px}}
#tabs,#bigStop{display:none}
body.phone header nav,body.phone #setBtn,body.phone #brand small{display:none}
body.phone header{padding:8px 12px;gap:8px}
body.phone #brand h1{font-size:19px}
body.phone main{padding:8px 8px 84px;gap:8px}
body.phone #left,body.phone #right{flex:1 1 100%}
body.phone #tabs{display:flex;position:fixed;left:0;right:0;bottom:0;z-index:12;background:var(--hd);border-top:3px solid var(--lb);padding:6px 4px calc(6px + env(safe-area-inset-bottom));gap:2px;border-radius:0;justify-content:space-around}
body.phone #tabs button{font-family:Inter,system-ui,sans-serif;flex:1;display:flex;flex-direction:column;align-items:center;gap:3px;padding:6px 2px;font-size:11px;font-weight:600;color:#c9d4ee;border-radius:10px;background:none}
body.phone #tabs button.act{background:#1c2c58;color:#fff;box-shadow:inset 0 -3px 0 var(--y)}
body.phone #tabs svg{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:2;stroke-linejoin:round}
body.phone #pad,body.phone #keys{display:none}
body.phone #sticks{display:flex;align-items:center;justify-content:space-between;gap:4px}
body.phone .stick{width:min(34vw,155px);height:min(34vw,155px);border-width:2px;background:#e6ecf7}
body.phone .knob{width:66px;height:66px;box-shadow:0 3px 8px #0004}
body.phone #bigStop{display:block;width:72px;height:72px;border-radius:50%;font-size:15px;font-weight:700;flex:none}
body.phone #spdBox{flex:1 1 100%;order:-1}
body.phone #drive{gap:10px}
body.phone #acts{gap:6px}
body.phone #acts button{flex:1 1 0;height:46px;font-size:14px;padding:0 4px}
body.phone #camwrap{min-height:30vh;border-radius:12px}
body.phone #cam{max-height:40vh}
body.phone[data-tab=drive] #nowCard{display:none}
body.phone[data-tab=guide] #driveCard{display:none}
body.phone[data-tab=guide] #camwrap{min-height:24vh}
body.phone[data-tab=guide] #cam{max-height:28vh}
body.phone #talkStop{bottom:92px}
/* telefon culcat: cameră pe tot ecranul, joystick-uri peste ea, ca la o consolă */
body.phone.land header{display:none}
body.phone.land[data-tab=drive] #camwrap{position:fixed;inset:0;bottom:52px;z-index:1;border:none;border-radius:0;min-height:0}
body.phone.land[data-tab=drive] #cam{max-height:calc(100vh - 52px);max-width:100vw}
body.phone.land[data-tab=drive] #driveCard{position:fixed;left:0;right:0;bottom:60px;z-index:5;background:none;border:none;box-shadow:none;padding:0 14px;pointer-events:none}
body.phone.land[data-tab=drive] #sticks{justify-content:space-between;pointer-events:none}
body.phone.land[data-tab=drive] #sticks>*{pointer-events:auto}
body.phone.land[data-tab=drive] .stick{width:min(34vh,150px);height:min(34vh,150px);background:#ffffff33;border-color:#ffffff66;backdrop-filter:blur(3px)}
body.phone.land[data-tab=drive] .knob{background:#fff;box-shadow:0 0 0 4px #5aa0e099}
body.phone.land[data-tab=drive] .lbl{color:#fff;text-shadow:0 1px 3px #000}
body.phone.land[data-tab=drive] #spdBox{position:fixed;top:10px;left:50%;transform:translateX(-50%);width:270px;pointer-events:auto;order:0}
body.phone.land[data-tab=drive] #spdP button{height:36px;font-size:13px}body.phone.land[data-tab=drive] #spdP button:not(.act){background:#fffffff0}
body.phone.land[data-tab=drive] #dbg{display:none}
body.phone.land[data-tab=drive] #acts{position:fixed;top:10px;right:10px;z-index:6;flex-direction:column;width:130px}
body.phone.land[data-tab=drive] #acts button{height:40px;flex:none;font-size:13px}
body.phone.land[data-tab=drive] #gStat{position:fixed;left:10px;bottom:72px;z-index:6;color:#fff;text-shadow:0 1px 3px #000;max-width:40vw;display:none}
body.phone.land #tabs{padding:4px;gap:2px;height:52px;box-sizing:border-box;border-top-width:2px}
body.phone.land #tabs button{flex-direction:row;justify-content:center;font-size:12px;gap:6px;padding:8px 2px}
body.phone.land #tabs svg{width:18px;height:18px}
body.phone.land main{padding-bottom:70px}
</style></head><body>
<header>
  <div id="brand"><span class="mecu" data-s="46"></span><div><h1 class="serif">Ghidul Muzeului</h1><small>cu Mecu, mașina-ghid</small></div></div>
  <nav aria-label="Secțiuni"><button id="tourNav" class="act">Tur ghidat</button><button id="catBtn">Exponate</button><button id="arBtn">Galerie 3D</button><button id="gLogBtn">Jurnal</button></nav>
  <select id="uSel" title="Profil vizitator"><option value="">fără profil</option></select>
  <button id="setBtn" class="b3 by" aria-expanded="false" aria-label="Setări mașină"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="3"></circle><path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1L7 17M17 7l2.1-2.1"></path></svg><span class="lt">Setări mașină</span></button>
</header>
<main>
 <section id="left">
  <div id="camwrap">
   <div id="chips"><span id="conChip"><span class="dot" id="dEsp2"></span><span id="conT">Conectare…</span></span><span>Viteză <b id="spv">60</b>%</span><span id="pzChip">Pază persoane pornită</span><span id="usChip" style="display:none">📏 —</span></div>
   <div id="sub"></div><img id="cam" alt="Imaginea camerei de pe mașină">
   <div id="nocam"><b>Camera nu e conectată</b> — poți conduce normal.<br><span style="font-size:13px">Pornește IP Webcam pe telefonul de pe mașină și pune adresa în <b>Setări mașină</b>. Reîncerc automat la 5 s.</span></div>
  </div>
  <div id="acts"><button id="gAsk" class="b3 by">Ce e asta?</button><button id="tourBtn" class="b3 bg">Pornește turul</button><button id="gStop" class="bo">Oprește vocea</button></div>
  <div id="gStat"></div>
 </section>
 <aside id="right">
  <article class="card2" id="nowCard">
   <div style="display:flex;align-items:center;gap:8px"><div class="eyebrow" style="flex:1">ACUM VEZI</div><button id="introBtn" class="bw" style="height:36px;padding:0 12px;font-size:13px">👋 Cine e Mecu?</button></div>
   <div id="now"><img id="nowImg" alt=""><div style="min-width:0"><h2 id="nowT" class="serif">Niciun exponat încă</h2><div id="nowM">Apasă „Ce e asta?” în fața unui exponat</div></div><button id="nowFav" class="bw" aria-label="Adaugă la favorite" title="Favorit (alege un profil)">☆</button></div>
   <div id="talk"><span class="mecu" data-s="78" data-big="1" id="mecuBig" title="Apasă ca să se prezinte" style="cursor:pointer"></span><div id="bubble">Salut! Eu sunt Mecu. Condu-mă la un exponat și întreabă-mă ce e.</div></div>
   <div id="qbar"><input type="text" id="qIn" placeholder="Întreabă-l pe Mecu…"><button id="qMic" title="Vorbește (apasă încă o dată ca să termini)" aria-label="Vorbește">🎤</button><button id="qSend" class="bw">Trimite</button></div>
   <div id="qCtx">Întreabă ghidul</div><div id="vInd" style="display:none;font-size:12px;font-weight:800;color:#1d5fa8;margin-top:4px">🎙 Ascult… spune „Mecu, …”</div>
  </article>
  <div class="card2" id="driveCard">
   <div id="drive">
    <div id="pad">
     <button data-d="rl" class="rot" aria-label="Rotire stânga">⟲</button><button data-d="f" aria-label="Înainte">▲</button><button data-d="rr" class="rot" aria-label="Rotire dreapta">⟳</button>
     <button data-d="l" aria-label="Stânga">◀</button><button id="stop">STOP</button><button data-d="r" aria-label="Dreapta">▶</button>
     <span></span><button data-d="b" aria-label="Înapoi">▼</button><span></span>
    </div>
    <div id="spdBox"><div id="spdP"><button class="bw" data-v="35">Încet</button><button class="bw" data-v="60">Normal</button><button class="bw" data-v="100">Repede</button></div><div id="dbg">—</div></div>
    <div id="sticks"><div><div class="stick" id="s1"><div class="knob"></div></div><div class="lbl">mers + lateral</div></div><button id="bigStop" class="b3 br" aria-label="Stop">STOP</button><div><div class="stick" id="s2"><div class="knob"></div></div><div class="lbl">rotire</div></div></div>
   </div>
  </div>
 </aside>
</main>
<nav id="tabs" aria-label="Meniu telefon">
 <button data-tab="drive" class="act"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/></svg>Condu</button>
 <button data-tab="guide"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z"/></svg>Ghid</button>
 <button data-tab="cat"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="7" height="7"/><rect x="13" y="4" width="7" height="7"/><rect x="4" y="13" width="7" height="7"/><rect x="13" y="13" width="7" height="7"/></svg>Exponate</button>
 <button data-tab="ar"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5"/></svg>3D</button>
 <button data-tab="set"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1L7 17M17 7l2.1-2.1"/></svg>Setări</button>
</nav>
<div id="veil"></div>
<aside id="set" aria-label="Setări mașină">
 <div class="row"><h2 class="serif" style="flex:1">Setări mașină</h2><button id="setX" class="bw sv" aria-label="Închide setările">✕</button></div>
 <section><h3>CONEXIUNE</h3>
  <label>Cameră (IP Webcam)<div class="row"><input type="text" id="camUrl" placeholder="ex: http://192.168.1.50:8080/video"><button class="b3 bg sv" onclick="saveCam()">Salvează</button></div></label>
  <label>Server ghid (PC)<div class="row"><input type="text" id="gUrl" placeholder="ex: http://10.91.85.50:8000"><button class="b3 bg sv" onclick="saveGuide()">Salvează</button></div></label>
  <div id="stDots"><span><span class="dot" id="dEsp"></span>ESP32</span><span><span class="dot" id="dPs2"></span><span id="tPs2">PS2</span></span><span><span class="dot" id="dCam"></span>Cameră</span><span><span class="dot" id="dG"></span>Ghid</span></div>
 </section>
 <section><h3>MERS</h3>
  <label>Viteză: <b id="spv2">60</b>%<input type="range" id="spd" min="20" max="100" value="60"></label>
  <div id="keys">Tastatură: W/S sau ↑/↓ față-spate · A/D sau ←/→ lateral · Q/E rotire · Spațiu stop · Esc oprește vocea</div>
 </section>
 <section><h3>SIGURANȚĂ</h3>
  <label><input type="checkbox" id="obOn" checked>Oprire la obstacol (senzor ultrasunete)</label>
  <label>Distanța de oprire<select id="obCm"><option value="15">15 cm</option><option value="25" selected>25 cm</option><option value="40">40 cm</option><option value="60">60 cm</option></select></label>
  <div id="obInfo" style="font-size:12px;color:#465072">Senzor: —</div>
  <label id="pzLbl" title="Dacă o persoană din fața mașinii ridică mâna, mașina se oprește și nu mai poate merge înainte cât timp persoana e acolo"><input type="checkbox" id="pzOn">Pază persoane (stop la mână ridicată)</label>
 </section>
 <section><h3>GHID ȘI VOCE</h3>
  <label><input type="checkbox" id="gVoice" checked>Citește cu voce tare</label>
  <div class="row"><label>Voce<select id="gVox"><option value="pc">Liana (PC, naturală)</option><option value="br">Vocea browserului</option></select></label>
  <label>Ritm<select id="gRate"><option value="0.9">lent</option><option value="1" selected>normal</option><option value="1.15">rapid</option></select></label></div>
  <label>Limba<select id="gLang"><option value="ro">Română</option><option value="en">English</option></select></label>
  <label><input type="checkbox" id="gSub" checked>Subtitrări pe imagine</label>
  <label><input type="checkbox" id="gAuto">Povestește automat pe traseu (tur)</label>
 </section>
 <section><h3>SUNET</h3>
  <label>Volum voce: <b id="vVolT">100</b>%<input type="range" id="vVol" min="0" max="100" value="100"></label>
  <label><input type="checkbox" id="mOn" checked>Muzică clasică în surdină</label>
  <label>Volum muzică: <b id="mVolT">25</b>%<input type="range" id="mVol" min="0" max="100" value="25"></label>
  <div id="mInfo" style="font-size:12px;color:#5c6760">—</div>
 </section>
 <section><h3>COMENZI VOCALE</h3>
  <label><input type="checkbox" id="vAlways">Ascultă mereu — începe cu „Mecu, …”</label>
  <div style="font-size:12px;color:#5c6760;line-height:1.5">Cu 🎤 sau „Mecu, …”: <b>mergi la următorul exponat</b> · <b>mergi la</b> &lt;nume/număr&gt; (în Galeria 3D) · <b>înapoi la start</b> · <b>stop</b> · <b>înainte / înapoi / stânga / dreapta</b> · <b>rotește-te</b> · <b>întoarce-te</b> · <b>ce e asta</b> · <b>prezintă-te</b> · <b>pornește/oprește turul</b> · <b>taci</b> · <b>muzica mai tare/încet</b> · <b>oprește/pornește muzica</b>. Orice altceva e o întrebare pentru ghid.</div>
 </section>
 <section><h3>MASCOTA</h3>
  <label>Culoarea lui Mecu<select id="mCol"><option value="#3d7bc4">albastru</option><option value="#a8222f">grena</option><option value="#8b5a3c">maro</option><option value="#f28c28">portocaliu</option><option value="#16a6a1">turcoaz</option><option value="#4f7cff">albastru</option><option value="#8a5cf6">mov</option></select></label>
 </section>
 <button id="setOk" class="b3 bg" style="height:50px;margin-top:auto">Gata</button>
</aside>
<div id="obBan" style="display:none;pointer-events:none;position:fixed;top:0;left:0;right:0;z-index:19;background:#e65100;color:#fff;text-align:center;font-size:18px;font-weight:800;padding:10px;box-shadow:0 3px 14px #0006">Obstacol în față — nu merg înainte (poți merge înapoi sau roti)</div>
<div id="pzBan">Oprit: o persoană a cerut STOP — nu se poate merge înainte cât timp e în față</div>
<button id="talkStop" class="b3 br">⏹ Oprește vocea</button>
<div id="log"><b>Jurnal ghid</b><div id="logList"></div></div>
<div id="cat"><div id="catHead">
  <button data-t="vazute">Văzute de mine</button><button data-t="fav">★ Favorite</button><button data-t="toate">Toate exponatele</button>
  <input type="text" id="catQ" placeholder="Caută titlu, autor, muzeu…"><select id="catMuz"><option value="">Toate muzeele</option></select>
  <span id="catInfo" style="font-size:12px;color:#5c6760"></span><button id="catX">✕</button>
</div><div id="catBody"></div></div>
<script>
const FAST=location.protocol+'//'+location.hostname+':81';const FS={ok:true,err:0};   // port rapid pentru comenzi (ESP32 :81)
function fu(p){return (FS.ok?FAST:'')+p}
function fsBad(){if(FS.ok&&++FS.err>=4){FS.ok=false;setTimeout(()=>{FS.ok=true;FS.err=0},30000)}}
function fsGood(){FS.err=0}
const st={s1:{x:0,y:0},s2:{x:0,y:0}};const keys={};const btn={};let stopped=false;
document.querySelectorAll('#pad button[data-d]').forEach(b=>{const d=b.dataset.d;
 const on=e=>{e.preventDefault();b.setPointerCapture&&b.setPointerCapture(e.pointerId);btn[d]=true;b.classList.add('on');stopped=false};
 const off=()=>{btn[d]=false;b.classList.remove('on')};
 b.addEventListener('pointerdown',on);b.addEventListener('pointerup',off);b.addEventListener('pointercancel',off);b.addEventListener('lostpointercapture',off)});
function stick(id){const el=document.getElementById(id),k=el.querySelector('.knob');let pid=null;
 function mv(e){const r=el.getBoundingClientRect(),R=r.width/2,h=k.offsetWidth/2;let dx=e.clientX-r.left-R,dy=e.clientY-r.top-R;const d=Math.hypot(dx,dy),m=R-h;if(d>m){dx=dx/d*m;dy=dy/d*m}
  k.style.left=(R-h+dx)+'px';k.style.top=(R-h+dy)+'px';st[id].x=dx/m;st[id].y=dy/m}
 function up(){pid=null;const c=(el.clientWidth/2-k.offsetWidth/2)+'px';k.style.left=c;k.style.top=c;st[id].x=0;st[id].y=0}
 el.addEventListener('pointerdown',e=>{pid=e.pointerId;el.setPointerCapture(pid);stopped=false;mv(e)});
 el.addEventListener('pointermove',e=>{if(e.pointerId===pid)mv(e)});
 el.addEventListener('pointerup',up);el.addEventListener('pointercancel',up)}
stick('s1');stick('s2');
const kmap={arrowup:'w',arrowdown:'s',arrowleft:'a',arrowright:'d'};
document.addEventListener('keydown',e=>{const tg=e.target.tagName;if((tg==='INPUT'&&e.target.type!=='range')||tg==='SELECT')return;const k=kmap[e.key.toLowerCase()]||e.key.toLowerCase();if(kmap[e.key.toLowerCase()])e.preventDefault();keys[k]=true;if(e.key===' '){doStop();e.preventDefault()}else stopped=false});
document.addEventListener('keyup',e=>{const k=kmap[e.key.toLowerCase()]||e.key.toLowerCase();keys[k]=false});
window.addEventListener('blur',()=>{for(const k in keys)keys[k]=false});
const spd=document.getElementById('spd');
function spdUi(){document.getElementById('spv').textContent=spd.value;document.getElementById('spv2').textContent=spd.value;
 document.querySelectorAll('#spdP button').forEach(b=>b.classList.toggle('act',Math.abs(b.dataset.v-spd.value)<1));try{localStorage.setItem('spd',spd.value)}catch(e){}}
try{const v=localStorage.getItem('spd');if(v)spd.value=v}catch(e){}
spd.oninput=spdUi;document.querySelectorAll('#spdP button').forEach(b=>b.onclick=()=>{spd.value=b.dataset.v;spdUi()});setTimeout(spdUi,0);
document.getElementById('stop').onclick=doStop;
function doStop(){stopped=true;window.autoCmd=null;if(window.NAV&&NAV.on)NAV.stop('Oprit');fetch(fu('/stop')).catch(()=>{fetch('/stop').catch(()=>{})})}
window.unStop=()=>{stopped=false};
const dz=v=>Math.abs(v)<0.12?0:v;
let lastSent='',zeroCount=0,busy=false;
async function tick(){
 let vy,vx,w;
 const kv=(keys.w?1:0)-(keys.s?1:0),kx=(keys.d?1:0)-(keys.a?1:0),kw=(keys.e?1:0)-(keys.q?1:0);
 const bv=(btn.f?1:0)-(btn.b?1:0),bx=(btn.r?1:0)-(btn.l?1:0),bw=(btn.rr?1:0)-(btn.rl?1:0);
 if(kv||kx||kw){vy=kv;vx=kx;w=kw}else if(bv||bx||bw){vy=bv;vx=bx;w=bw}else{vy=-dz(st.s1.y);vx=dz(st.s1.x);w=dz(st.s2.x)}
 if(vy||vx||w){if(window.autoCmd){window.autoCmd=null;if(window.NAV&&NAV.on)NAV.stop('Ai preluat controlul — m-am oprit din mersul singur')}}
 else if(window.autoCmd){vy=window.autoCmd.vy;vx=window.autoCmd.vx;w=window.autoCmd.w}
 if(stopped){vy=vx=w=0}
 if(window.onDrive)try{window.onDrive(vy,vx,w,spd.value/100)}catch(e){}
 const q=`vy=${Math.round(vy*100)}&vx=${Math.round(vx*100)}&w=${Math.round(w*100)}&s=${spd.value}`;
 const zero=!vy&&!vx&&!w;
 if(zero){if(q===lastSent&&zeroCount>=3)return;zeroCount++}else zeroCount=0;
 if(busy)return;busy=true;lastSent=q;
 const ac=new AbortController();const t=setTimeout(()=>ac.abort(),300);
 const dbg=document.getElementById('dbg');
 try{const r=await fetch(fu('/cmd?'+q),{signal:ac.signal});fsGood();dbg.textContent=(zero?'oprit':'trimis')+' vy='+Math.round(vy*100)+' vx='+Math.round(vx*100)+' w='+Math.round(w*100)+(r.ok?' ✓':' ✗ '+r.status);dbg.style.color=r.ok?'#1f7a4d':'#b42318'}
 catch(e){fsBad();dbg.textContent='✗ ESP32 nu răspunde';dbg.style.color='#b42318'}finally{clearTimeout(t);busy=false}}
setInterval(tick,100);
const cam=document.getElementById('cam'),nocam=document.getElementById('nocam'),cu=document.getElementById('camUrl');
let camTarget='',camRetry=null;
function camOff(){document.body.classList.add('nocam');nocam.style.display='block';document.getElementById('dCam').style.background='#d92d20'}
function camOn(){document.body.classList.remove('nocam');nocam.style.display='none';document.getElementById('dCam').style.background='#2e9d5b'}
function setCam(u){cu.value=u||'';camTarget=u||'';clearTimeout(camRetry);
 if(u){cam.src=u}else{cam.removeAttribute('src');camOff()}}
cam.onload=camOn;
cam.onerror=()=>{camOff();clearTimeout(camRetry);if(camTarget)camRetry=setTimeout(()=>{cam.src=camTarget+(camTarget.includes('?')?'&':'?')+'r='+Date.now()},5000)};
camOff();
function saveCam(){let u=cu.value.trim();if(u&&!/^https?:/i.test(u))u='http://'+u;try{const x=new URL(u);if(u&&(x.pathname===''||x.pathname==='/'))u=x.origin+'/video'}catch(e){}cu.value=u;fetch('/setcam?url='+encodeURIComponent(u)).then(()=>setCam(u))}
function conUi(ok,t){const d=document.getElementById('dEsp2');d.style.background=ok?'#2e9d5b':'#d92d20';document.getElementById('conT').textContent=t;document.getElementById('dEsp').style.background=ok?'#2e9d5b':'#d92d20'}
async function status(){try{let r;try{r=await fetch(fu('/status'),{cache:'no-store'});fsGood()}catch(e){fsBad();r=await fetch('/status',{cache:'no-store'})}const j=await r.json();
 conUi(!!j.uno,j.uno?(j.ps2==2?'Conectat · manetă PS2':'Conectat'):'UNO nu răspunde');
 const p=document.getElementById('dPs2'),t=document.getElementById('tPs2');
 const c=['#e74c3c','#f39c12','#2ecc71'],n=['fără UNO/receptor','PS2: manetă oprită','PS2 activ (viteza '+j.speed+')'];
 if(!j.uno){p.style.background='#e74c3c';t.textContent='UNO nu răspunde'}else{p.style.background=c[j.ps2]||'#666';t.textContent=n[j.ps2]||'PS2'}
 const c2=['#d92d20','#e69500','#2e9d5b'];if(j.uno)p.style.background=c2[j.ps2]||'#aaa';
  status.blocat=!!j.blocat;
 usUi(j);
 if(!status.init){status.init=1;setCam(j.cam);setGuide(j.guide||'')}}catch(e){conUi(false,'ESP32 nu răspunde')}}
function usUi(j){const ch=$('usChip'),d=j.dist;window.ESPDIST=(d>0?d:-1);window.ESPOBST=!!j.obst;
 if(d===undefined){ch.style.display='none';return}
 if(!usUi.init){usUi.init=1;$('obOn').checked=!!j.obstOn;$('obCm').value=String(j.obstCm||25)}
 if(d>0){ch.style.display='inline-block';ch.textContent='📏 '+d+' cm';ch.style.background=j.obst?'#c62828':(d<(j.obstCm||25)*1.8?'#fff3cd':'#fffffff0');ch.style.color=j.obst?'#fff':'#101830';
  $('obInfo').textContent='Senzor: '+d+' cm în față'+(j.obst?' — OBSTACOL':'')}
 else{ch.style.display='none';$('obInfo').textContent='Senzor: nu răspunde (neconectat sau nimic în față până la ~4 m)'}
 $('obBan').style.display=j.obst?'block':'none'}
function obSet(){fetch(fu('/obst?on='+($('obOn').checked?1:0)+'&cm='+$('obCm').value)).catch(()=>{})}
setInterval(status,500);status();

// ================= GHID MUZEU =================
const G={url:'',busy:false,lastId:null,speaking:false,timers:[],vz:new Set()};
const $=id=>document.getElementById(id);
const gUrl=$('gUrl'),gAuto=$('gAuto'),gVoice=$('gVoice'),gSub=$('gSub'),gLang=$('gLang'),sub=$('sub');
function lsGet(k,d){try{const v=localStorage.getItem(k);return v===null?d:v}catch(e){return d}}
function lsSet(k,v){try{localStorage.setItem(k,v)}catch(e){}}
gVoice.checked=lsGet('gVoice','1')==='1';$('gVox').value=lsGet('gVox','pc');$('gRate').value=lsGet('gRate','1');$('gVox').onchange=()=>lsSet('gVox',$('gVox').value);$('gRate').onchange=()=>lsSet('gRate',$('gRate').value);gSub.checked=lsGet('gSub','1')==='1';gLang.value=lsGet('gLang','ro');
gVoice.onchange=()=>{lsSet('gVoice',gVoice.checked?'1':'0');if(!gVoice.checked)stopTalk()};
gSub.onchange=()=>{lsSet('gSub',gSub.checked?'1':'0');if(!gSub.checked)showSub('')};
gLang.onchange=()=>lsSet('gLang',gLang.value);
gAuto.onchange=()=>{G.lastId=null;gStat(gAuto.checked?'Automat: caut exponate…':'')};
const GC={'#7c7':'#2e7d32','#e66':'#b42318','#9cf':'#263a6e','#e9b44c':'#8a5a00','#aaa':'#5c6760','#c9a6ff':'#6a3dc9'};
function gStat(t,c){const e=$('gStat');e.textContent=t||'';e.style.color=GC[c]||c||'#5c6760'}
function setGuide(u){G.url=u||'';gUrl.value=G.url;checkGuide()}
function saveGuide(){let u=gUrl.value.trim().replace(/\/+$/,'');if(u&&!/^https?:/i.test(u))u='http://'+u;
 fetch('/setguide?url='+encodeURIComponent(u)).catch(()=>{});setGuide(u)}
async function checkGuide(){if(!G.url){gStat('Scrie adresa serverului ghid de pe PC');return}
 try{const j=await (await fetch(G.url+'/health',{cache:'no-store'})).json();G.tts=!!j.tts;G.stt=!!j.stt;if(!G.tts&&$('gVox').value==='pc')$('gVox').value='br';$('gVox').options[0].disabled=!G.tts;gStat('Ghid conectat ✓ ('+j.exponate+' exponate'+(G.tts?', voce naturală':'')+')','#7c7');$('dG').style.background='#2e9d5b';extraLoad()}
 catch(e){gStat('✗ Serverul ghidului nu răspunde ('+G.url+')','#e66');$('dG').style.background='#d92d20'}}
function extraLoad(){if(window.EXTRA_LOADED||!G.url)return;window.EXTRA_LOADED=1;const sc=document.createElement('script');sc.type='module';sc.src=G.url+'/extra.js?v='+Date.now();sc.onerror=()=>{window.EXTRA_LOADED=0};document.head.appendChild(sc)}
function showSub(t){sub.textContent=t||'';sub.style.display=(t&&gSub.checked)?'block':'none'}
function sentences(t){return (t.match(/[^.!?…]+[.!?…]+["”»)]*\s*|[^.!?…]+$/g)||[t]).map(s=>s.trim()).filter(Boolean)}
function pickVoice(lang){const vs=speechSynthesis.getVoices().filter(v=>v.lang&&v.lang.toLowerCase().startsWith(lang));
 return vs.find(v=>/natural|online|google/i.test(v.name))||vs[0]||null}
if('speechSynthesis' in window)speechSynthesis.onvoiceschanged=()=>{};
function stopTalk(){try{speechSynthesis.cancel()}catch(e){}if(G.audio){try{G.audio.pause()}catch(e){}G.audio=null}G.timers.forEach(clearTimeout);G.timers=[];G.speaking=false;showSub('')}
function present(text){stopTalk();$('bubble').textContent=text;const s=sentences(text);G.speaking=true;
 const lang=gLang.value;const rate=parseFloat($('gRate').value)||1;
 if(gVoice.checked&&G.tts&&$('gVox').value==='pc'){
  const mk=i=>{const a=new Audio(G.url+'/tts?lang='+lang+'&text='+encodeURIComponent(s[i]));a.preload='auto';a.playbackRate=rate;a.volume=vVolV();return a};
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
   const u=new SpeechSynthesisUtterance(s[i]);u.lang=lang==='ro'?'ro-RO':'en-US';if(v)u.voice=v;u.rate=rate;u.volume=vVolV();
   u.onstart=()=>showSub(s[i]);u.onend=()=>next(i+1);u.onerror=()=>next(i+1);speechSynthesis.speak(u)};
  next(0);
 }else{let t=0;s.forEach((x,i)=>{G.timers.push(setTimeout(()=>showSub(x),t));t+=Math.max(2500,x.length*65)});
  G.timers.push(setTimeout(()=>{G.speaking=false;showSub('')},t))}}
function esc(t){return String(t||'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))}
function addLog(j){const d=document.createElement('div');d.className='e';
 const meta=[j.autor,j.data,j.muzeu].filter(Boolean).join(' · ')+(j.sursa==='intro'?'':j.sursa==='baza'?' · potrivire '+Math.round(j.scor*100)+'%':' · descriere AI (neidentificat)');
 d.innerHTML='<div class="t">'+esc(j.titlu)+'</div><div class="m">'+esc(meta)+'</div><div>'+esc(j.text)+'</div>'+(j.url?'<a href="'+esc(j.url)+'" target="_blank">detalii la muzeu</a>':'');
 $('logList').prepend(d)}
async function ask(id,scor){
 if(!G.url){gStat('Scrie mai întâi adresa serverului ghid (PC)','#e66');return}
 if(!camTarget&&!id){gStat('Camera nu e setată — ghidul are nevoie de imagine','#e66');return}
 if(G.busy)return;G.busy=true;gStat('Analizez imaginea…','#9cf');
 try{let q='lang='+gLang.value+'&cam='+encodeURIComponent(camTarget);if(id)q+='&id='+encodeURIComponent(id)+'&scor='+scor;if(U.name)q+='&user='+encodeURIComponent(U.name);
  const r=await fetch(G.url+'/narrate?'+q);const j=await r.json();if(j.eroare)throw new Error(j.eroare);
  if(j.id){G.vz.add(j.id);if(j.id!==G.lastId)Q.ist=[];G.lastId=j.id;G.lastTitle=j.titlu;$('qCtx').textContent='Despre: '+j.titlu}addLog(j);setNow(j);present(j.text);if(U.name)loadProfile();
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

function layoutPanels(){const hb=document.querySelector('header').getBoundingClientRect().bottom;const t=Math.round(Math.max(8,hb+8))+'px';const bb=document.body.classList.contains('phone')?'84px':'10px';$('log').style.bottom=bb;$('cat').style.bottom=bb;$('log').style.top=t;$('cat').style.top=t}
window.addEventListener('resize',layoutPanels);setTimeout(layoutPanels,50);layoutPanels();
// ================= ÎNTREBĂRI (scris + microfon) =================
const Q={ist:[],rec:null,stream:null,timer:null};
function addChat(cls,who,text){const d=document.createElement('div');d.className='e';
 d.innerHTML='<div class="'+(cls==='q'?'q':'')+'"><b>'+who+'</b> '+esc(text)+'</div>';$('logList').prepend(d);$('log').classList.add('on')}
async function sendQ(text,dinVoce){text=(text||'').trim();if(!text)return;
 if(comanda(text,dinVoce)){$('qIn').value='';return}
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
    $('qIn').value=j.text;sendQ(j.text,true)}catch(e){gStat('✗ '+e.message,'#e66')}};
  Q.rec.start();$('qMic').classList.add('rec');$('qMic').textContent='⏹ Gata';gStat('Te ascult… (apasă ⏹ când termini)','#9cf');
  Q.timer=setTimeout(micStop,15000)}
 catch(e){gStat('✗ Microfon: '+e.message,'#e66')}};

// ================= STOP VOCE + AR =================
$('talkStop').onclick=stopTalk;
// ---- pază persoane (detectare pe PC, blocare în UNO) ----
const pzOn=$('pzOn');pzOn.checked=lsGet('paza','0')=='1';const PZ={stare:null};
async function pzSet(){lsSet('paza',pzOn.checked?'1':'0');if(!G.url){if(pzOn.checked)gStat('Setează serverul ghid (PC) pentru Pază persoane','#e66');return}
 try{const r=await fetch(G.url+'/paza?on='+(pzOn.checked?1:0)+'&esp='+encodeURIComponent(FS.ok?FAST:location.origin)+'&cam='+encodeURIComponent(camTarget));
  const j=await r.json();if(j.eroare&&r.status!=200){pzOn.checked=false;lsSet('paza','0');gStat(j.eroare,'#e66')}else gStat(pzOn.checked?'🛡 Pază persoane pornită':'Pază persoane oprită')}catch(e){gStat('Serverul ghid nu răspunde (pază)','#e66')}}
pzOn.onchange=pzSet;
setInterval(async()=>{let bl=status.blocat;
 if(pzOn.checked&&G.url){try{const j=await (await fetch(G.url+'/paza'+(PZ.trimis?'':'?on=1&esp='+encodeURIComponent(FS.ok?FAST:location.origin)+'&cam='+encodeURIComponent(camTarget)))).json();
  PZ.trimis=j.on;PZ.stare=j;bl=bl||j.blocat;$('pzLbl').title='Pază: '+(j.mesaj||'')+(j.eroare?' ('+j.eroare+')':'')}catch(e){PZ.trimis=false}}
 $('pzBan').style.display=bl?'block':'none'},1000);
setInterval(()=>{$('talkStop').style.display=G.speaking?'block':'none'},250);
document.addEventListener('keydown',e=>{if(e.key==='Escape'){stopTalk();setOpen(false)}});
// ================= INTERFAȚA NOUĂ: setări, tur, „Acum vezi”, Mecu =================
function setOpen(on){document.body.classList.toggle('seton',on);$('setBtn').setAttribute('aria-expanded',on)}
$('setBtn').onclick=()=>setOpen(!document.body.classList.contains('seton'));
$('setX').onclick=$('setOk').onclick=$('veil').onclick=()=>setOpen(false);
function tourUi(){$('tourBtn').textContent=gAuto.checked?'Oprește turul':'Pornește turul'}
$('tourBtn').onclick=()=>{gAuto.checked=!gAuto.checked;gAuto.onchange();tourUi()};
gAuto.addEventListener('change',tourUi);
$('tourNav').onclick=()=>{$('cat').classList.remove('on');$('log').classList.remove('on');if(window.AR&&document.body.classList.contains('aron'))window.AR.toggle(false)};
function setNow(j){$('nowT').textContent=j.titlu||'Exponat';$('nowM').textContent=[j.autor,j.data,j.muzeu].filter(Boolean).join(' · ')||(j.sursa==='baza'?'':'descriere AI (neidentificat)');
 const im=$('nowImg');im.style.display='';if(j.id){im.src=img(j.id);im.style.visibility=''}else im.style.visibility='hidden';favUi()}
function favUi(){const f=U.prof&&G.lastId&&U.prof.favorite.includes(G.lastId);$('nowFav').textContent=f?'★':'☆';$('nowFav').style.color=f?'#b8892b':''}
$('nowImg').onerror=function(){this.style.visibility='hidden'};
$('nowFav').onclick=async()=>{if(!U.name){gStat('Alege un profil (sus) ca să salvezi favorite','#e9b44c');return}
 if(!G.lastId){gStat('Întâi întreabă „Ce e asta?” la un exponat','#e9b44c');return}
 try{U.prof=await gj('/profil/fav?nume='+encodeURIComponent(U.name)+'&id='+encodeURIComponent(G.lastId));favUi()}catch(e){gStat('✗ '+e.message,'#e66')}};
function mecuSVG(m,col){const stop=m==='stop',talk=m==='vorbeste',scan=m==='scaneaza',eye=stop?'#ff6b6b':'#7cf3e8';
 const mouth=talk?'M88 122 Q100 140 112 122 Z':stop?'M86 128 L114 128':scan?'M90 127 Q100 131 110 127':'M84 123 Q100 137 116 123';
 const eL=scan?88:82,eR=scan?124:118,ry=stop?4:(talk?10:9),arm=(m==='salut'||stop)?1:0;
 return '<svg viewBox="0 0 200 200" width="100%" height="100%" role="img" aria-label="Mecu"><ellipse cx="100" cy="188" rx="70" ry="7" fill="#000" opacity=".18"/>'+
 (scan?'<g fill="none" stroke="'+eye+'" stroke-width="4" stroke-linecap="round"><path d="M168 46 Q182 60 168 74"/><path d="M178 36 Q198 60 178 84"/></g>':'')+
 (talk?'<g><rect x="138" y="8" width="56" height="34" rx="14" fill="#fff" stroke="#22262e" stroke-width="3"/><path d="M148 40 L144 54 L160 41" fill="#fff" stroke="#22262e" stroke-width="3"/><circle cx="154" cy="25" r="4" fill="#22262e"/><circle cx="166" cy="25" r="4" fill="#22262e"/><circle cx="178" cy="25" r="4" fill="#22262e"/></g>':'')+
 '<line x1="100" y1="70" x2="100" y2="46" stroke="#22262e" stroke-width="5" stroke-linecap="round"/><circle cx="100" cy="40" r="9" fill="'+(stop?'#ff4d4d':'#ffd23f')+'" stroke="#22262e" stroke-width="3"/>'+
 '<g fill="#22262e"><rect x="20" y="136" width="34" height="46" rx="11"/><rect x="146" y="136" width="34" height="46" rx="11"/></g><g stroke="#9aa3ad" stroke-width="3" stroke-linecap="round"><path d="M26 146 L46 160M26 160 L46 174M154 160 L174 146M154 174 L174 160"/></g>'+
 (arm?'<g transform="rotate('+(stop?0:18)+' 158 112)"><path d="M156 112 L178 76" stroke="#22262e" stroke-width="7" stroke-linecap="round"/><circle cx="180" cy="70" r="13" fill="#fff" stroke="#22262e" stroke-width="3"/></g>':'')+
 '<rect x="38" y="68" width="124" height="104" rx="30" fill="'+col+'" stroke="#22262e" stroke-width="4"/><rect x="30" y="92" width="12" height="28" rx="6" fill="#22262e"/><rect x="158" y="92" width="12" height="28" rx="6" fill="#22262e"/>'+
 '<rect x="54" y="82" width="92" height="58" rx="18" fill="#101820"/><ellipse cx="'+eL+'" cy="108" rx="9" ry="'+ry+'" fill="'+eye+'"/><ellipse cx="'+eR+'" cy="108" rx="9" ry="'+ry+'" fill="'+eye+'"/>'+
 '<path d="'+mouth+'" stroke="'+eye+'" stroke-width="4" stroke-linecap="round" fill="'+(talk?eye:'none')+'"/><rect x="80" y="148" width="40" height="16" rx="4" fill="#fff" stroke="#22262e" stroke-width="2"/>'+
 '<text x="100" y="160" text-anchor="middle" font-family="system-ui,sans-serif" font-size="10" font-weight="800" fill="#22262e">GHID</text></svg>'}
const mCol=$('mCol');mCol.value=lsGet('mCol3','#3d7bc4');mCol.onchange=()=>{lsSet('mCol3',mCol.value);mecuLast=''};
let mecuLast='',wasBlk=false;
setInterval(()=>{const blk=$('pzBan').style.display==='block';
 const m=blk?'stop':G.speaking?'vorbeste':(G.busy||(Q.rec&&Q.rec.state==='recording'))?'scaneaza':'salut';
 const k=m+mCol.value;if(k===mecuLast)return;mecuLast=k;
 document.querySelectorAll('.mecu').forEach(e=>{const z=+e.dataset.s;e.style.cssText='display:inline-block;flex:none;width:'+z+'px;height:'+z+'px';
  e.innerHTML=mecuSVG(e.dataset.big||m==='stop'?m:(m==='vorbeste'?'salut':m),mCol.value)});
 if(blk&&!wasBlk)$('bubble').textContent='Stai! Cineva mi-a cerut să mă opresc. Nu merg înainte cât timp e în fața mea.';
 if(!blk&&wasBlk)$('bubble').textContent='Mulțumesc! Drumul e liber, putem merge mai departe.';wasBlk=blk;},250);
setInterval(()=>{$('pzChip').style.display=pzOn.checked?'inline-block':'none'},500);
tourUi();
$('obOn').onchange=obSet;$('obCm').onchange=obSet;
// ================= MECU SE PREZINTĂ =================
const INTRO={ro:'Bună! Eu sunt Mecu, o mașinuță-ghid de muzeu. Am patru roți mecanum, așa că pot merge înainte, înapoi, în lateral și în diagonală, și mă pot roti pe loc. '+
 'Creierul meu de mișcare este un Arduino cu o placă pentru motoare, iar un ESP32 îmi dă Wi-Fi, ca să mă poți conduce de pe telefon, de pe laptop sau cu maneta. '+
 'Telefonul de pe mine este ochiul meu. Tot ce văd ajunge la un calculator unde rulează inteligența mea artificială, local, fără internet. '+
 'Așa recunosc exponatele din muzee, îți povestesc despre ele în română sau engleză și îți răspund la întrebări, scrise sau spuse la microfon. '+
 'Poți să-mi vorbești direct: spune „Mecu, mergi la următorul exponat” și merg singur până acolo, ocolind obstacolele. '+
 'Dacă cineva din fața mea ridică mâna, mă opresc și nu merg înainte cât timp persoana e acolo. '+
 'Pot face și o galerie de exponate în trei dimensiuni, peste imaginea camerei, inclusiv un tur al Bucovinei. '+
 'Îmi țin minte vizitatorii, exponatele văzute și favoritele. Hai să începem turul!',
 en:'Hi! I am Mecu, a little museum guide robot. I have four mecanum wheels, so I can drive forward, backward, sideways and diagonally, and spin in place. '+
 'An Arduino with a motor board moves me, and an ESP32 gives me Wi-Fi, so you can drive me from a phone, a laptop or the gamepad. '+
 'The phone on my back is my eye. What I see goes to a computer running my artificial intelligence locally, without the internet. '+
 'That is how I recognise museum exhibits, tell you about them in Romanian or English, and answer your questions, typed or spoken. '+
 'You can talk to me: say "Mecu, go to the next exhibit" and I drive there by myself, avoiding obstacles. '+
 'If someone in front of me raises a hand, I stop and will not move forward while they are there. '+
 'I can also build a 3D gallery of exhibits over the camera image, including a tour of Bucovina. '+
 'I remember visitors, the exhibits they saw and their favourites. Let us start the tour!'};
function prezinta(){const l=gLang.value==='en'?'en':'ro';$('nowT').textContent=l==='en'?'Meet Mecu':'Cunoaște-l pe Mecu';$('nowM').textContent=l==='en'?'museum guide robot':'mașinuța-ghid a muzeului';
 $('nowImg').style.display='none';addLog({titlu:'Mecu se prezintă',text:INTRO[l],sursa:'intro',scor:1});present(INTRO[l]);gStat(l==='en'?'Mecu introduces himself':'Mecu se prezintă','#9cf')}
$('introBtn').onclick=prezinta;$('mecuBig').onclick=prezinta;
// ================= MOD TELEFON =================
function isPhone(){return matchMedia('(max-width:760px)').matches||(matchMedia('(pointer:coarse)').matches&&Math.min(innerWidth,innerHeight)<600)}
function phoneLayout(){const ph=isPhone();document.body.classList.toggle('phone',ph);document.body.classList.toggle('land',ph&&innerWidth>innerHeight);
 if(!document.body.dataset.tab)document.body.dataset.tab='drive';document.querySelectorAll('.stick').forEach(el=>{const k=el.querySelector('.knob');const c=(el.clientWidth/2-k.offsetWidth/2)+'px';k.style.left=c;k.style.top=c});layoutPanels()}
function phTab(t){if(t==='cat'){$('catBtn').click();return}if(t==='ar'){$('arBtn').click();return}if(t==='set'){setOpen(true);return}
 $('cat').classList.remove('on');$('log').classList.remove('on');document.body.dataset.tab=t;
 document.querySelectorAll('#tabs button').forEach(b=>b.classList.toggle('act',b.dataset.tab===t));setTimeout(phoneLayout,30)}
document.querySelectorAll('#tabs button').forEach(b=>b.onclick=()=>phTab(b.dataset.tab));
$('bigStop').onclick=doStop;
addEventListener('resize',phoneLayout);addEventListener('orientationchange',()=>setTimeout(phoneLayout,200));phoneLayout();
// ================= COMENZI VOCALE =================
const nrm=t=>(t||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').trim();
function navLoad(){return new Promise((ok,ko)=>{if(window.NAV)return ok(window.NAV);if(!G.url)return ko(new Error('Setează serverul ghid (PC)'));
 const sc=document.createElement('script');sc.type='module';sc.src=G.url+'/nav.js?v='+Date.now();
 sc.onload=()=>setTimeout(()=>window.NAV?ok(window.NAV):ko(new Error('nav.js nu s-a încărcat')),50);sc.onerror=()=>ko(new Error('Nu pot încărca nav.js (repornește serverul ghid)'));document.head.appendChild(sc)})}
function nav(f){navLoad().then(n=>f(n)).catch(e=>gStat('✗ '+e.message,'#e66'))}
let mvT=null;
function misca(vy,vx,w,ms,txt){if(window.NAV&&NAV.on)NAV.stop();window.unStop();window.autoCmd={vy,vx,w};clearTimeout(mvT);mvT=setTimeout(()=>{window.autoCmd=null},ms);gStat('Comandă: '+txt,'#9cf')}
function rotMs(rad){const r=(window.AR&&window.AR.S?window.AR.S.rot:1.6)*0.7*(spd.value/100);return Math.max(300,Math.min(4000,rad/Math.max(.1,r)*1000))}
function comanda(text,dinVoce){const t=' '+nrm(text)+' ';const has=re=>re.test(t);
 if(has(/ (stop|stai|opreste te|opreste masina|halt|frana) /)&&!has(/vocea|muzica|turul/)&&t.length<30){doStop();gStat('Oprit (comandă vocală)','#7c7');return true}
 if(has(/ (taci|opreste vocea|liniste|gata cu vorba|be quiet|stop talking) /)){stopTalk();return true}
 if(has(/ (urmator|urmatorul|urmatorului|alt|next) (exponat|exhibit)| mergi mai departe | next exhibit /)||has(/ (mergi|du te|du ma|hai) (la|catre) (urmatorul|alt|un) /)){nav(n=>n.next());return true}
 if(has(/ (inapoi la start|la start|acasa|go home) /)){nav(n=>n.home());return true}
 let m=t.match(/ (?:mergi|du te|du ma|hai|go) (?:la|catre|to) (.+) /);if(m){const nume=m[1];nav(n=>n.goTo(nume));return true}
 if(has(/ (prezinta te|cine esti|ce esti|ce stii sa faci|ce poti face|spune ne despre tine|who are you|introduce yourself) /)){prezinta();return true}
 if(has(/ (ce e asta|ce este asta|ce vezi|what is this) /)){ask();return true}
 if(has(/ (porneste|incepe|start) (turul|tour) /)){if(!gAuto.checked)$('tourBtn').click();return true}
 if(has(/ (opreste|termina|gata cu) turul /)){if(gAuto.checked)$('tourBtn').click();return true}
 if(has(/ (opreste|stinge|fara) muzica /)){mOn.checked=false;mOn.onchange();return true}
 if(has(/ (porneste|pune|da drumul la) muzica /)){mOn.checked=true;mOn.onchange();return true}
 if(has(/ muzica (mai )?(tare|sus) /)){mVol.value=Math.min(100,+mVol.value+15);mVol.oninput();return true}
 if(has(/ muzica (mai )?(incet|jos|incetisor) /)){mVol.value=Math.max(0,+mVol.value-15);mVol.oninput();return true}
 if(has(/ (vorbeste|voce|vocea) (mai )?tare /)){vVol.value=Math.min(100,+vVol.value+15);vVol.oninput();return true}
 if(has(/ (vorbeste|voce|vocea) (mai )?incet /)){vVol.value=Math.max(0,+vVol.value-15);vVol.oninput();return true}
 if(t.split(' ').length<=6){                    // comenzi scurte de mers
  if(has(/ (intoarce te|intoarce|turn around|fa stanga imprejur) /)){misca(0,0,1,rotMs(Math.PI),'întoarcere');return true}
  if(has(/ roteste te (la |spre )?stanga | roteste stanga /)){misca(0,0,-1,rotMs(Math.PI/2),'rotire stânga');return true}
  if(has(/ roteste te| roteste /)){misca(0,0,1,rotMs(Math.PI/2),'rotire dreapta');return true}
  if(has(/ (inainte|forward|mergi inainte) /)){misca(1,0,0,1200,'înainte');return true}
  if(has(/ (inapoi|back|da te inapoi) /)){misca(-1,0,0,1000,'înapoi');return true}
  if(has(/ (stanga|left) /)){misca(0,-1,0,900,'stânga');return true}
  if(has(/ (dreapta|right) /)){misca(0,1,0,900,'dreapta');return true}
 }
 return false}
// ================= SUNET: volum voce + muzică de fundal =================
const vVol=$('vVol'),mVol=$('mVol'),mOn=$('mOn');
vVol.value=lsGet('vVol','100');mVol.value=lsGet('mVol','25');mOn.checked=lsGet('mOn','1')==='1';
function vVolV(){return Math.max(0,Math.min(1,vVol.value/100))}
vVol.oninput=()=>{lsSet('vVol',vVol.value);$('vVolT').textContent=vVol.value;if(G.audio)G.audio.volume=vVolV()};
mVol.oninput=()=>{lsSet('mVol',mVol.value);$('mVolT').textContent=mVol.value};
vVol.oninput();mVol.oninput();
const M={list:[],i:0,err:0,el:new Audio(),vol:0,wait:false};M.el.preload='auto';
async function mLoad(){if(!G.url)return;try{const j=await (await fetch(G.url+'/muzica',{cache:'no-store'})).json();M.list=(j.piese||[]).sort(()=>Math.random()-.5);M.i=0;M.err=0;
 $('mInfo').textContent=M.list.length?M.list.length+' piese în folderul muzica de pe PC':'Nu am muzică: rulează 10_muzica_si_comenzi_vocale.bat pe PC';mPlay()}catch(e){$('mInfo').textContent='Serverul ghid nu are muzică (repornește-l)'}}
function mSrc(){const f=M.list[M.i%M.list.length];$('mInfo').textContent='♪ '+f.replace(/\.[a-z0-9]+$/i,'').replace(/_/g,' ');return G.url+'/muzica/'+encodeURIComponent(f)}
function mPlay(){if(!mOn.checked||!M.list.length)return;if(!M.el.src||M.el.ended)M.el.src=mSrc();M.el.play().then(()=>{M.wait=false}).catch(()=>{M.wait=true})}
M.el.onended=()=>{M.i++;M.el.removeAttribute('src');mPlay()};
M.el.onerror=()=>{if(!M.el.getAttribute('src'))return;M.err++;M.i++;M.el.removeAttribute('src');if(M.err<M.list.length)setTimeout(mPlay,800)};
M.el.onplaying=()=>{M.err=0};
mOn.onchange=()=>{lsSet('mOn',mOn.checked?'1':'0');if(mOn.checked)mPlay();else M.el.pause()};
['pointerdown','keydown'].forEach(ev=>document.addEventListener(ev,()=>{if(M.wait)mPlay()},true));   // browserul cere o atingere înainte de sunet
setInterval(()=>{const tinta=mOn.checked?(mVol.value/100)*0.5*(G.speaking||(Q.rec&&Q.rec.state==='recording')||V.rec?0.3:1):0;   // „în surdină”: max 50%, și mai încet cât vorbește ghidul
 M.vol+=(tinta-M.vol)*0.25;try{M.el.volume=Math.max(0,Math.min(1,M.vol))}catch(e){}},100);
{const _sg=setGuide;setGuide=function(u){_sg(u);mLoad()}}
// ================= ASCULTARE CONTINUĂ („Mecu, …”) =================
const V={on:false,ctx:null,stream:null,proc:null,pre:[],rec:null,len:0,loud:0,sil:0,noise:0.01,busy:false,until:0};
const WAKE=/^(?:hei |hey |hai )?(mecu|meku|mecul|mecule|meco|mecou|mekou|mekko|mecco|mechu|micu|mequ)\b[ ,]*/;
function wav16k(chunks,rate){let n=0;chunks.forEach(c=>n+=c.length);const f=rate/16000,m=Math.floor(n/f),b=new DataView(new ArrayBuffer(44+m*2));
 const all=new Float32Array(n);let o=0;chunks.forEach(c=>{all.set(c,o);o+=c.length});
 const W=(p,s)=>{for(let i=0;i<s.length;i++)b.setUint8(p+i,s.charCodeAt(i))};W(0,'RIFF');b.setUint32(4,36+m*2,true);W(8,'WAVEfmt ');b.setUint32(16,16,true);b.setUint16(20,1,true);b.setUint16(22,1,true);
 b.setUint32(24,16000,true);b.setUint32(28,32000,true);b.setUint16(32,2,true);b.setUint16(34,16,true);W(36,'data');b.setUint32(40,m*2,true);
 for(let i=0;i<m;i++){let v=all[Math.floor(i*f)];v=Math.max(-1,Math.min(1,v));b.setInt16(44+i*2,v*32767,true)}return new Blob([b],{type:'audio/wav'})}
async function vStart(){if(V.on)return;
 if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia){$('vAlways').checked=false;gStat('Browserul blochează microfonul pe http (vezi butonul 🎤 pentru soluție)','#e66');return}
 if(!G.stt){$('vAlways').checked=false;gStat('Microfonul nu e instalat pe PC (5_microfon.bat)','#e66');return}
 try{V.stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}});
  V.ctx=new (window.AudioContext||window.webkitAudioContext)();const src=V.ctx.createMediaStreamSource(V.stream);
  V.proc=V.ctx.createScriptProcessor(2048,1,1);src.connect(V.proc);V.proc.connect(V.ctx.destination);
  V.proc.onaudioprocess=e=>{const d=new Float32Array(e.inputBuffer.getChannelData(0));e.outputBuffer.getChannelData(0).fill(0);vFrame(d)};
  V.on=true;$('vInd').style.display='block';gStat('Ascult mereu: spune „Mecu, mergi la următorul exponat”','#7c7')}
 catch(e){$('vAlways').checked=false;gStat('✗ Microfon: '+e.message,'#e66')}}
function vStop(){V.on=false;$('vInd').style.display='none';try{V.proc.disconnect()}catch(e){}try{V.stream.getTracks().forEach(t=>t.stop())}catch(e){}try{V.ctx.close()}catch(e){}V.rec=null}
function vFrame(d){let s=0;for(let i=0;i<d.length;i++)s+=d[i]*d[i];const rms=Math.sqrt(s/d.length);const dt=d.length/V.ctx.sampleRate;
 const mut=G.speaking||V.busy||(Q.rec&&Q.rec.state==='recording');
 if(!V.rec){V.pre.push(d);if(V.pre.length>Math.ceil(0.5/dt))V.pre.shift();
  if(mut){V.loud=0;return}
  const thr=Math.max(0.015,V.noise*3);
  if(rms>thr){if(++V.loud>=2){V.rec=[...V.pre];V.len=0;V.sil=0}}else{V.loud=0;V.noise=V.noise*0.97+rms*0.03}
 }else{V.rec.push(d);V.len+=dt;
  const thr=Math.max(0.012,V.noise*2.5);if(rms<thr)V.sil+=dt;else V.sil=0;
  if(V.sil>0.9||V.len>8){const ch=V.rec;V.rec=null;V.pre=[];if(V.len>0.5)vSend(wav16k(ch,V.ctx.sampleRate))}}}
async function vSend(blob){V.busy=true;
 try{const r=await fetch(G.url+'/stt?lang='+gLang.value,{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:blob});
  const j=await r.json();const raw=(j.text||'').trim();if(!raw)return;
  let t=nrm(raw);const armat=Date.now()<V.until;const w=t.match(WAKE);
  if(!w&&!armat)return;                                           // nu mi s-a adresat
  const cuv=w?t.slice(w[0].length).trim():t;
  if(!cuv){V.until=Date.now()+6000;$('bubble').textContent='Da? Te ascult.';gStat('Mecu te ascultă…','#9cf');return}
  const ws=raw.split(/\s+/);let k=0;if(w&&/^(hei|hey|hai)$/.test(nrm(ws[0])))k=1;
  const txt=w?ws.slice(k+1).join(' ').replace(/^[,.!?\s]+/,''):raw;
  V.until=0;$('qIn').value=txt;sendQ(txt,true)}
 catch(e){}finally{V.busy=false}}
$('vAlways').checked=lsGet('vAlways','0')==='1';
$('vAlways').onchange=()=>{lsSet('vAlways',$('vAlways').checked?'1':'0');if($('vAlways').checked)vStart();else vStop()};
if($('vAlways').checked)setTimeout(()=>{if(G.stt)vStart();else setTimeout(()=>$('vAlways').checked&&vStart(),4000)},3000);
$('arBtn').onclick=()=>{
 if(!G.url){gStat('Scrie mai întâi adresa serverului ghid','#e66');return}
 if(window.AR){window.AR.toggle();return}
 gStat('Încarc galeria AR…','#9cf');
 const sc=document.createElement('script');sc.type='module';sc.src=G.url+'/ar.js?v='+Date.now();
 sc.onerror=()=>gStat('✗ Nu pot încărca ar.js de pe serverul ghidului (repornește-l)','#e66');
 document.head.appendChild(sc)};
</script></body></html>
)rawliteral";
