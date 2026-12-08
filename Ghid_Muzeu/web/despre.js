// despre.js – fila „Despre proiect”: funcționalitățile lui Mecu și bibliografia.
const SRV = G.url;
const el = (tag, attrs = {}, html = '') => { const e = document.createElement(tag); Object.assign(e, attrs); if (html) e.innerHTML = html; return e; };

const FUNCTII = [
  ['Hardware și control', [
    ['Mașină cu roți mecanum', 'Se deplasează în orice direcție: înainte, înapoi, lateral, pe diagonală și rotire pe loc. Arduino UNO cu shield de motoare QGPMaker.'],
    ['Pagină web de control pe ESP32', 'Joystick-uri, butoane, trei viteze, mod special pentru telefon și buton mare de STOP. Comenzile trec pe un port separat, fără întârzieri.'],
    ['Controler PS2', 'Mașina poate fi condusă și clasic, cu maneta, direct de pe Arduino.'],
    ['Senzor ultrasonic HC-SR04', 'Montat pe ESP32: când un obstacol e mai aproape decât distanța setată, mersul înainte se blochează automat.'],
    ['Telefonul ca ochi al mașinii', 'IP Webcam trimite imaginea și datele giroscopului, folosite pentru recunoaștere, hartă și orientare.'],
  ]],
  ['Ghidul inteligent (AI local)', [
    ['„Ce e asta?” – recunoașterea exponatului', 'Recunoaște exponatul din imagine (CLIP + DINOv2, cu verificare vizuală) și îl prezintă. Textul îl scrie un LLM care rulează local (Ollama, Gemma 3). Dacă exponatul nu e în bază, îl descrie după ce vede.'],
    ['Întrebări libere', 'Vizitatorul întreabă scris sau vocal. Mecu răspunde pe baza fișei exponatului, fără să inventeze date.'],
    ['Tur automat și tur personalizat', 'Mecu caută singur exponatele sau face un tur la cerere („15 minute despre mănăstiri pictate”).'],
    ['Quiz la final de tur', 'Întrebări generate din exponatele văzute, cu explicații.'],
    ['Căutare vocală și comparații', '„Caută icoane cu sfinți”, „compară icoana cu vasul de ceramică”.'],
    ['Personalități', 'Ghid serios, povestitor amuzant, „bunicul care povestește” sau mod copii. Se schimbă doar stilul, informațiile rămân aceleași.'],
    ['Cheie API proprie (opțional)', 'Pentru răspunsuri mai rapide poate folosi un LLM din cloud (Groq, OpenAI, Gemini, Claude). Dacă nu merge, revine automat la modelul local.'],
  ]],
  ['Voce și comunicare', [
    ['Voce naturală de bărbat', 'Voce Emil (online) sau Mihai (offline), cu pronunție corectată pentru română.'],
    ['Comenzi vocale', '„Mergi la următorul exponat”, „vino mai aproape”, „dă-te 10 cm înapoi”. Are și mod „mâini libere”, cu cuvântul de trezire „Mecu”.'],
    ['Vocea din telefonul de pe mașină', 'Vocea, claxonul și mesajele vocale ies din difuzorul telefonului-cameră, ca sunetul să vină de la robot.'],
    ['Traducere live în 15 limbi', 'Mecu e interpret între vizitatorul străin și ghid. Poate și prezenta exponatele direct în limba vizitatorului.'],
    ['Mascota Mecu și muzica', 'Personaj animat cu expresii și buton de prezentare. Muzică clasică în surdină, cu volume separate.'],
  ]],
  ['Realitate augmentată și navigare', [
    ['Realitate augmentată (AR)', 'Exponate virtuale 3D, așezate pe podeaua reală. Țin cont de obstacole, iar oamenii care trec prin fața lor le acoperă corect.'],
    ['Muzeu acasă', 'Prin AR, oricine își poate face un muzeu în propria cameră: Mecu așază exponatele printre mobile și îl plimbă printre ele.'],
    ['Scanarea camerei', 'Hartă de adâncime (Depth Anything V2): găsește podeaua, obstacolele și înclinarea telefonului. Se calibrează singur printr-o rotire.'],
    ['Mers autonom', 'Calculează drumul (A*) pe o hartă a ocupării spațiului, ocolește obstacolele și explorează zonele noi.'],
    ['Trasee înregistrate', 'Conduci o dată și marchezi puncte de oprire, apoi Mecu repetă traseul singur, invers sau în buclă.'],
  ]],
  ['Siguranță', [
    ['Paza de persoane', 'La o mână ridicată mașina se oprește (YOLOv8-pose). Cât timp e cineva în față, nu merge înainte.'],
    ['Controlul rămâne la om', 'Orice comandă manuală oprește mersul autonom, iar butonul STOP oprește totul.'],
  ]],
  ['Vizitatori și accesibilitate', [
    ['Profiluri și recunoaștere facială', 'Istoric, favorite și salut pe nume (cu acord). Se păstrează doar o amprentă numerică a feței.'],
    ['Memoria conversației', 'Mecu își amintește ce ați vorbit în vizitele trecute.'],
    ['Control din ochi', 'Pentru persoane cu paralizie: comandă prin privire și clipit, cu legenda gesturilor pe ecran.'],
    ['Mod copii', 'Limbaj simplu și jucăuș, viteză limitată, culori vesele, confetti.'],
    ['Poză suvenir și coduri QR', 'Poză cu ramă și dată, descărcată prin cod QR. Fișa exponatului curent se poate lua acasă tot prin QR.'],
  ]],
  ['Pentru muzeu', [
    ['Statistici', 'Vizitatori, exponate populare, ore de vârf, întrebări frecvente.'],
    ['Mod offline complet', 'Totul rulează pe laptop, fără internet.'],
    ['Confidențialitate', 'Profilurile, fețele, pozele și statisticile rămân pe calculatorul muzeului.'],
  ]],
];

const BIBLIO = [
  ['Inteligență artificială – modele folosite', [
    'Radford, A., Kim, J. W., Hallacy, C. et al. (2021). <i>Learning Transferable Visual Models From Natural Language Supervision</i> (CLIP). Proceedings of ICML 2021.',
    'Cherti, M., Beaumont, R., Wightman, R. et al. (2023). <i>Reproducible Scaling Laws for Contrastive Language-Image Learning</i> (OpenCLIP). CVPR 2023.',
    'Schuhmann, C., Beaumont, R., Vencu, R. et al. (2022). <i>LAION-5B: An Open Large-Scale Dataset for Training Next Generation Image-Text Models</i>. NeurIPS 2022, Datasets and Benchmarks.',
    'Oquab, M., Darcet, T., Moutakanni, T. et al. (2024). <i>DINOv2: Learning Robust Visual Features without Supervision</i>. Transactions on Machine Learning Research. arXiv:2304.07193.',
    'Yang, L., Kang, B., Huang, Z. et al. (2024). <i>Depth Anything V2</i>. NeurIPS 2024. arXiv:2406.09414.',
    'Gemma Team, Google DeepMind (2025). <i>Gemma 3 Technical Report</i>. arXiv:2503.19786.',
    'Radford, A., Kim, J. W., Xu, T. et al. (2023). <i>Robust Speech Recognition via Large-Scale Weak Supervision</i> (Whisper). Proceedings of ICML 2023.',
    'Jocher, G., Chaurasia, A., Qiu, J. (2023). <i>Ultralytics YOLOv8</i>. https://github.com/ultralytics/ultralytics',
    'Lugaresi, C., Tang, J., Nash, H. et al. (2019). <i>MediaPipe: A Framework for Building Perception Pipelines</i>. arXiv:1906.08172.',
    'Kartynnik, Y., Ablavatski, A., Grishchenko, I., Grundmann, M. (2019). <i>Real-time Facial Surface Geometry from Monocular Video on Mobile GPUs</i>. arXiv:1907.06724.',
    'Wu, W., Peng, H., Yu, S. (2023). <i>YuNet: A Tiny Millisecond-level Face Detector</i>. Machine Intelligence Research, 20(5), 656–665.',
    'Zhong, Y., Deng, W., Hu, J. et al. (2021). <i>SFace: Sigmoid-Constrained Hypersphere Loss for Robust Face Recognition</i>. IEEE Transactions on Image Processing, 30, 2587–2598.',
    'Lewis, P., Perez, E., Piktus, A. et al. (2020). <i>Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks</i>. NeurIPS 2020.',
  ]],
  ['Robotică și navigare', [
    'Ilon, B. E. (1975). <i>Wheels for a course stable selfpropelling vehicle movable in any desired direction on the ground or some other base</i> (roata mecanum). U.S. Patent 3,876,255.',
    'Taheri, H., Qiao, B., Ghaeminezhad, N. (2015). <i>Kinematic Model of a Four Mecanum Wheeled Mobile Robot</i>. International Journal of Computer Applications, 113(3), 6–9.',
    'Hart, P. E., Nilsson, N. J., Raphael, B. (1968). <i>A Formal Basis for the Heuristic Determination of Minimum Cost Paths</i> (A*). IEEE Transactions on Systems Science and Cybernetics, 4(2), 100–107.',
    'Elfes, A. (1989). <i>Using Occupancy Grids for Mobile Robot Perception and Navigation</i>. Computer, 22(6), 46–57.',
    'Yamauchi, B. (1997). <i>A Frontier-Based Approach for Autonomous Exploration</i>. Proceedings of IEEE CIRA 1997, 146–151.',
    'Fischler, M. A., Bolles, R. C. (1981). <i>Random Sample Consensus: A Paradigm for Model Fitting with Applications to Image Analysis and Automated Cartography</i> (RANSAC). Communications of the ACM, 24(6), 381–395.',
  ]],
  ['Surse de date culturale', [
    'The Metropolitan Museum of Art – Open Access API. https://metmuseum.github.io',
    'Art Institute of Chicago – Public API și IIIF. https://api.artic.edu/docs',
    'Europeana – Search API. https://pro.europeana.eu/page/apis',
    'Wikidata (SPARQL) și Wikipedia în limba română. https://www.wikidata.org · https://ro.wikipedia.org',
    'Wikimedia Commons – imagini ale exponatelor și înregistrări de muzică clasică în domeniul public. https://commons.wikimedia.org',
  ]],
  ['Software, biblioteci și hardware', [
    'Ollama – rularea locală a modelelor de limbaj. https://ollama.com',
    'SYSTRAN – faster-whisper (CTranslate2). https://github.com/SYSTRAN/faster-whisper',
    'Rhasspy – Piper TTS, voci neurale offline (ro_RO mihai, voce Liana). https://github.com/rhasspy/piper',
    'edge-tts – voci neurale Microsoft (ro-RO Emil). https://github.com/rany2/edge-tts',
    'Bradski, G. (2000). <i>The OpenCV Library</i>. Dr. Dobb’s Journal of Software Tools. OpenCV Zoo (YuNet, SFace): https://github.com/opencv/opencv_zoo',
    'Hugging Face Transformers și timm (PyTorch Image Models). https://huggingface.co',
    'three.js – grafică 3D și AR în browser. https://threejs.org · Chart.js – grafice. https://www.chartjs.org',
    'Arduino UNO (Arduino.cc) și Espressif ESP32 – Arduino core. https://docs.espressif.com',
    'HC-SR04 Ultrasonic Ranging Module – fișa tehnică (Elec Freaks).',
    'IP Webcam pentru Android (P. Khlebovich) – flux video și senzori ai telefonului.',
  ]],
];

document.head.appendChild(el('style', {}, `
#despre{position:fixed;inset:0;z-index:45;background:var(--bg,#f2f4f8);display:none;flex-direction:column}
#despre.on{display:flex}
#despre .dh{background:var(--hd,#263a6e);color:#fff;display:flex;align-items:center;gap:10px;padding:10px 16px;border-bottom:4px solid var(--y,#a8222f)}
#despre .dh b{font-family:'Noto Serif',Georgia,serif;font-size:20px;flex:1}
#despre .dh button{background:#ffffff1f;color:#fff;border:1px solid #ffffff40;border-radius:9px;padding:8px 12px;font-weight:600;cursor:pointer}
#despre .dh button.act{background:#fff;color:var(--hd,#263a6e)}
#despre .db{overflow:auto;flex:1;padding:18px 16px 40px}
#despre .dw{max-width:860px;margin:auto}
#despre h2{font-family:'Noto Serif',Georgia,serif;color:var(--g,#263a6e);font-size:21px;margin:18px 0 8px;border-bottom:2px solid var(--y,#a8222f);padding-bottom:4px}
#despre .fi{background:#fff;border:1px solid var(--bd,#d3dae8);border-radius:12px;padding:10px 14px;margin:7px 0}
#despre .fi b{color:var(--g,#263a6e)}#despre .fi div{font-size:14px;color:#2a3352;line-height:1.45;margin-top:2px}
#despre ol{padding-left:26px;margin:6px 0}#despre li{font-size:14px;line-height:1.5;margin:5px 0;color:#2a3352;word-break:break-word}
#despre .intro{font-size:15px;line-height:1.55;color:#2a3352}
`));
const ov = el('div', { id: 'despre' }, `<div class="dh"><b>Despre proiect</b>
  <button data-d="f" class="act">Funcționalități</button><button data-d="b">Bibliografie</button><button id="dPdf">⬇ PDF</button><button id="dX">✕</button></div>
  <div class="db"><div class="dw" id="dW"></div></div>`);
document.body.appendChild(ov);
let nr = 0;
const pagF = `<p class="intro"><b>Mecu</b> este o mașină robot cu roți mecanum care face ghidaj în muzeu: recunoaște exponatele, le povestește cu voce, răspunde la întrebări, se deplasează singur printre oameni și obstacole și aduce exponate virtuale în realitate augmentată. Inteligența artificială rulează local, pe un laptop. Proiect al echipei E07 · 25h@USV 2026.</p>`
  + FUNCTII.map(([t, l]) => `<h2>${t}</h2>` + l.map(([a, b]) => `<div class="fi"><b>${a}</b><div>${b}</div></div>`).join('')).join('');
const pagB = `<p class="intro">Lucrările științifice, sursele de date și instrumentele pe care se bazează proiectul.</p>`
  + BIBLIO.map(([t, l]) => `<h2>${t}</h2><ol start="${(nr += 0, nr + 1)}">` + l.map(x => (nr++, `<li>${x.replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>')}</li>`)).join('') + '</ol>').join('');
function arata(d) {
  ov.querySelectorAll('[data-d]').forEach(b => b.classList.toggle('act', b.dataset.d === d));
  document.getElementById('dW').innerHTML = d === 'b' ? pagB : pagF; ov.querySelector('.db').scrollTop = 0;
}
ov.querySelectorAll('[data-d]').forEach(b => b.onclick = () => arata(b.dataset.d));
document.getElementById('dX').onclick = () => ov.classList.remove('on');
document.getElementById('dPdf').onclick = () => window.open(SRV + '/functionalitati.pdf', '_blank');
addEventListener('keydown', e => { if (e.key === 'Escape') ov.classList.remove('on'); });
function deschideDespre(d = 'f') { arata(d); ov.classList.add('on'); }

// buton în meniul de sus (calculator) și în rândul de butoane (se vede și pe telefon)
const nav = document.querySelector('header nav');
if (nav) { const b = el('button', { textContent: 'Despre' }); b.onclick = () => deschideDespre(); nav.appendChild(b); }
const row = document.getElementById('uRow');
if (row) { const b = el('button', { className: 'bw', id: 'uDesB', textContent: 'ℹ️ Despre' }); b.onclick = () => deschideDespre(); row.appendChild(b); }
window.MECU_DESPRE = { deschide: deschideDespre };
