"""
ghid_server.py - serverul ghidului de muzeu (rulează pe PC).

Ce face:
  - ia un cadru de la camera de pe mașină (telefon cu IP Webcam, /shot.jpg)
  - îl compară (CLIP) cu baza de exponate făcută de build_db.py
  - dacă recunoaște exponatul: LLM-ul local (Ollama) scrie o poveste DOAR din datele din bază
  - dacă nu: același LLM, cu vedere, descrie ce vede în imagine
Pagina mașinii (de pe ESP32) cere textul și îl citește cu vocea browserului + subtitrare.

Pornire:  python ghid_server.py      ->  http://<IP-ul PC-ului>:8000
"""
import base64, json, os, re, socket, sys, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
from urllib.parse import urlparse, parse_qs

import numpy as np
import requests
from PIL import Image

# ===================== SETĂRI =====================
PORT = 8000
OLLAMA_URL = os.environ.get("OLLAMA_URL", "http://localhost:11434")
MODEL = os.environ.get("GHID_MODEL", "gemma3:4b")   # model cu vedere; alternativ: "qwen2.5vl:7b"
PRAG_SIGUR = 0.85         # peste acest scor CLIP: recunoscut direct
PRAG_RECUNOASTERE = 0.55  # între acesta și PRAG_SIGUR: LLM-ul cu vedere verifică dacă e aceeași operă
MARJA_MINIMA = 0.03       # cât trebuie să fie primul peste al doilea ca să acceptăm direct
VERIFICARE_LLM = True     # a doua părere de la modelul vizual pentru potrivirile nesigure
# Praguri pentru indexul DINOv2 (folosit automat dacă există data/emb_dino.npy)
DINO_SIGUR = 0.62         # recunoscut direct (dacă e și clar peste al doilea)
DINO_MARJA = 0.08
DINO_VERIFICA = 0.30      # peste acest scor, top-3 merg la verificarea LLM
# ==================================================

ROOT = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(ROOT, "data")

LIMBI = {
    "ro": {"nume": "română", "nu_stiu": "Nu am găsit acest exponat în baza mea, dar iată ce văd:"},
    "en": {"nume": "English", "nu_stiu": "I couldn't find this exhibit in my database, but here is what I see:"},
}


def log(*a):
    print(time.strftime("%H:%M:%S"), *a, flush=True)


# ---------------- baza de exponate + CLIP ----------------
class Baza:
    def __init__(self):
        self.ex, self.emb, self.ids = {}, None, []
        self.model = self.prep = self.dev = None
        self.lock = threading.Lock()

    def incarca(self):
        mf = os.path.join(DATA, "exponate.json")
        if os.path.exists(mf):
            with open(mf, encoding="utf-8") as f:
                self.ex = {r["id"]: r for r in json.load(f)}
        ef, idf = os.path.join(DATA, "emb.npy"), os.path.join(DATA, "emb_ids.json")
        if os.path.exists(ef) and os.path.exists(idf):
            self.emb = np.load(ef)
            with open(idf, encoding="utf-8") as f:
                self.ids = json.load(f)
        df, dif = os.path.join(DATA, "emb_dino.npy"), os.path.join(DATA, "emb_dino_ids.json")
        self.demb, self.dids = None, []
        if os.path.exists(df) and os.path.exists(dif):
            self.demb = np.load(df)
            with open(dif, encoding="utf-8") as f:
                self.dids = json.load(f)
        log(f"Baza: {len(self.ex)} exponate, {0 if self.emb is None else len(self.emb)} vectori CLIP, "
            f"{0 if self.demb is None else len(self.demb)} vectori DINOv2")

    def incarca_clip(self):
        if self.model is not None:
            return
        import torch, open_clip
        self.dev = "cuda" if torch.cuda.is_available() else "cpu"
        log(f"Incarc CLIP pe {self.dev}...")
        self.model, _, self.prep = open_clip.create_model_and_transforms(
            "ViT-B-32", pretrained="laion2b_s34b_b79k", device=self.dev)
        self.model.eval()

    def vector(self, img):
        return self.vectori([img])[0]

    def vectori(self, imgs):
        import torch
        self.incarca_clip()
        with self.lock, torch.no_grad():
            x = torch.stack([self.prep(i) for i in imgs]).to(self.dev)
            e = self.model.encode_image(x)
            e = e / e.norm(dim=-1, keepdim=True)
        return e.cpu().numpy().astype("float32")

    @staticmethod
    def decupaje(img):
        """Cadrul întreg + decupaje centrale: opera ocupă rar tot cadrul camerei."""
        w, h = img.size
        out = [img]
        for f in (0.8, 0.6, 0.45):
            cw, ch = int(w * f), int(h * f)
            out.append(img.crop(((w - cw) // 2, (h - ch) // 2, (w + cw) // 2, (h + ch) // 2)))
        side = min(w, h)  # pătrat central (CLIP vede oricum pătrat)
        out.append(img.crop(((w - side) // 2, (h - side) // 2, (w + side) // 2, (h + side) // 2)))
        return out

    @staticmethod
    def decupaje_extinse(img):
        out = Baza.decupaje(img)
        w, h = img.size
        cw, ch = int(w * 0.6), int(h * 0.6)
        for fx, fy in ((0.1, 0.1), (0.3, 0.1), (0.1, 0.3), (0.3, 0.3)):   # opera nu e mereu la mijloc
            x0, y0 = int(w * fx), int(h * fy)
            out.append(img.crop((x0, y0, x0 + cw, y0 + ch)))
        return out

    def cauta(self, img):
        if self.demb is not None and len(self.demb):
            return self.cauta_dino(img)
        if self.emb is None or not len(self.emb):
            return None, []
        V = self.vectori(self.decupaje(img))          # (n_decupaje, 512)
        scores = (self.emb @ V.T).max(axis=1)         # cel mai bun decupaj pentru fiecare imagine din bază
        order = np.argsort(-scores)
        top, seen = [], set()
        for i in order:
            eid = self.ids[i]
            if eid in seen:
                continue
            seen.add(eid)
            top.append((eid, float(scores[i])))
            if len(top) == 3:
                break
        log("   potriviri: " + " | ".join(f"{self.ex.get(e, {}).get('titlu', e)[:40]} {sc:.2f}" for e, sc in top))
        best = None
        if top and top[0][1] >= PRAG_RECUNOASTERE:
            clar = len(top) == 1 or top[0][1] - top[1][1] >= MARJA_MINIMA
            if top[0][1] >= PRAG_SIGUR and clar:
                best = top[0]
            elif VERIFICARE_LLM:
                best = verifica_vizual(img, [t for t in top if t[1] >= PRAG_RECUNOASTERE - 0.05])
            elif clar:
                best = top[0]
        return best, top


def _top3(ids, scores):
    order = np.argsort(-scores)
    top, seen = [], set()
    for i in order:
        if ids[i] in seen:
            continue
        seen.add(ids[i]); top.append((ids[i], float(scores[i])))
        if len(top) == 3:
            break
    return top


def _cauta_dino(self, img):
    import dino
    with self.lock:
        V = dino.vectori(self.decupaje_extinse(img))
    scores = (self.demb @ V.T).max(axis=1)
    top = _top3(self.dids, scores)
    log("   potriviri DINO: " + " | ".join(f"{self.ex.get(e, {}).get('titlu', e)[:40]} {sc:.2f}" for e, sc in top))
    if not top or top[0][1] < DINO_VERIFICA:
        return None, top
    clar = len(top) == 1 or top[0][1] - top[1][1] >= DINO_MARJA
    if top[0][1] >= DINO_SIGUR and clar:
        return top[0], top
    if VERIFICARE_LLM:
        return verifica_vizual(img, top), top
    return (top[0] if clar else None), top


Baza.cauta_dino = _cauta_dino
BAZA = Baza()


_VERIF = {}  # id candidat principal -> (rezultat, moment); evită verificări repetate în modul automat


def verifica_vizual(img, candidati):
    """Arată LLM-ului vizual cadrul camerei + pozele candidaților; el alege care e aceeași operă (sau niciuna)."""
    if not candidati:
        return None
    key = tuple(e for e, _ in candidati[:3])
    hit = _VERIF.get(key)
    if hit and time.time() - hit[1] < 45:
        return hit[0]
    res = _verifica_vizual(img, candidati)
    _VERIF[key] = (res, time.time())
    return res


def _verifica_vizual(img, candidati):
    imgs = [jpeg_b64(img, 640)]
    lista = []
    for k, (eid, sc) in enumerate(candidati[:3], 1):
        p = os.path.join(DATA, "img", eid + ".jpg")
        if not os.path.exists(p):
            p = imagine_proprie(eid)
        if not p or not os.path.exists(p):
            continue
        imgs.append(jpeg_b64(Image.open(p).convert("RGB"), 448))
        ex = BAZA.ex.get(eid, {})
        lista.append((len(imgs) - 1, eid, sc, f"{ex.get('titlu', '')} — {ex.get('autor', '')}"))
    if not lista:
        return None
    prompt = ("Prima imagine este o fotografie făcută de o cameră într-un muzeu (poate fi strâmbă, cu reflexii sau "
              "cu fundal). Următoarele imagini sunt opere de referință:\n"
              + "\n".join(f"Imaginea {i + 1}: {t}" for i, _, _, t in lista)
              + "\nCare imagine de referință arată EXACT aceeași operă ca în fotografie? Răspunde doar cu numărul "
                "imaginii (de ex. 2), sau 0 dacă niciuna nu este aceeași operă.")
    try:
        body = {"model": MODEL, "prompt": prompt, "stream": False, "keep_alive": "30m", "images": imgs,
                "options": {"temperature": 0, "num_predict": 5}}
        r = requests.post(OLLAMA_URL + "/api/generate", json=body, timeout=120)
        m = re.search(r"\d+", r.json().get("response", ""))
        n = int(m.group()) if m else 0
    except Exception as e:
        log("   verificare vizuala esuata:", e)
        return None
    for i, eid, sc, t in lista:
        if n == i + 1:
            log(f"   verificat de LLM: {t}")
            return (eid, sc)
    log("   LLM: niciun candidat nu e aceeași operă")
    return None
CACHE = {}  # (id, limba) -> text


# ---------------- profiluri utilizatori ----------------
PROF_FILE = os.path.join(DATA, "profiluri.json")
PROF_LOCK = threading.Lock()


def prof_load():
    if os.path.exists(PROF_FILE):
        try:
            with open(PROF_FILE, encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            pass
    return {}


def prof_save(p):
    os.makedirs(DATA, exist_ok=True)
    tmp = PROF_FILE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(p, f, ensure_ascii=False, indent=1)
    os.replace(tmp, PROF_FILE)


def nume_valid(n):
    n = (n or "").strip()[:30]
    return n if re.fullmatch(r"[\w .\-ăâîșțĂÂÎȘȚ]{1,30}", n) else ""


def prof_public(nume, p):
    ist = p.get("istoric", [])
    return {"nume": nume, "creat": p.get("creat"), "limba": p.get("limba", "ro"),
            "vazute": len({h["id"] for h in ist if h.get("id")}), "favorite": p.get("favorite", []),
            "istoric": ist[-200:][::-1]}


def adauga_istoric(user, resp):
    user = nume_valid(user)
    if not user:
        return
    with PROF_LOCK:
        P = prof_load()
        if user not in P:
            return
        P[user].setdefault("istoric", []).append({
            "id": resp.get("id"), "titlu": resp.get("titlu"), "autor": resp.get("autor", ""),
            "muzeu": resp.get("muzeu", ""), "sursa": resp.get("sursa"), "text": resp.get("text", "")[:1200],
            "ora": time.strftime("%Y-%m-%d %H:%M")})
        prof_save(P)


def imagine_proprie(eid):
    """Prima poză a unui exponat propriu (folder din exponate_proprii)."""
    base = os.path.join(ROOT, "exponate_proprii")
    if not os.path.isdir(base):
        return None
    for name in os.listdir(base):
        if "propriu-" + re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-") == eid:
            folder = os.path.join(base, name)
            for f in sorted(os.listdir(folder)):
                if f.lower().endswith((".jpg", ".jpeg", ".png", ".webp")):
                    return os.path.join(folder, f)
    return None


# ---------------- voce naturală (Piper TTS, local) ----------------
# Liana (eduardem): voce feminină română, notată 9/10 la teste oarbe; licență CC BY-NC 4.0 (uz necomercial)
VOCI = {"ro": ("https://huggingface.co/eduardem/piper-liana-romanian/resolve/main/voices/liana-high", "ro_RO-liana-high"),
        "en": ("https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/lessac/high", "en_US-lessac-high")}
VOCI_DIR = os.path.join(DATA, "voci")
_VOICE, _TTS_CACHE, _TTS_LOCK = {}, {}, threading.Lock()


def tts_disponibil():
    try:
        import piper  # noqa
        return True
    except Exception:
        return False


def voce_incarca(lang):
    if lang in _VOICE:
        return _VOICE[lang]
    from piper import PiperVoice
    path, name = VOCI.get(lang, VOCI["ro"])
    os.makedirs(VOCI_DIR, exist_ok=True)
    onnx = os.path.join(VOCI_DIR, name + ".onnx")
    for ext in (".onnx", ".onnx.json"):
        f = os.path.join(VOCI_DIR, name + ext)
        if not os.path.exists(f):
            log(f"Descarc vocea {name}{ext} ...")
            r = requests.get(f"{path}/{name}{ext}", timeout=600)
            r.raise_for_status()
            with open(f + ".part", "wb") as fh:
                fh.write(r.content)
            os.replace(f + ".part", f)
    _VOICE[lang] = PiperVoice.load(onnx)
    log(f"Vocea {name} incarcata")
    return _VOICE[lang]


def tts_wav(text, lang):
    import wave
    key = (lang, text)
    if key in _TTS_CACHE:
        return _TTS_CACHE[key]
    with _TTS_LOCK:
        v = voce_incarca(lang)
        buf = BytesIO()
        with wave.open(buf, "wb") as w:
            if hasattr(v, "synthesize_wav"):      # piper-tts >= 1.3
                v.synthesize_wav(text, w)
            else:                                 # versiuni mai vechi
                v.synthesize(text, w)
        data = buf.getvalue()
    if len(_TTS_CACHE) > 300:
        _TTS_CACHE.clear()
    _TTS_CACHE[key] = data
    return data


# ---------------- recunoaștere vorbire (faster-whisper, local) ----------------
STT_MODEL = os.environ.get("GHID_STT", "small")   # tiny / base / small / medium
_STT, _STT_LOCK = {}, threading.Lock()


def stt_disponibil():
    try:
        import faster_whisper  # noqa
        return True
    except Exception:
        return False


def stt_text(audio_bytes, lang):
    import tempfile
    import av
    from faster_whisper import WhisperModel
    # PyAV nou (>=15) a scos parametrul metadata_errors pe care il trimite faster-whisper; il ignoram
    if not getattr(av, "_ghid_patch", False):
        _orig_open = av.open
        av.open = lambda *a, **k: _orig_open(*a, **{x: y for x, y in k.items() if x != "metadata_errors"})
        av._ghid_patch = True
    with _STT_LOCK:
        if "m" not in _STT:
            log(f"Incarc Whisper '{STT_MODEL}' (prima data se descarca)...")
            _STT["m"] = WhisperModel(STT_MODEL, device="cpu", compute_type="int8")
        f = tempfile.NamedTemporaryFile(delete=False, suffix=".webm")
        try:
            f.write(audio_bytes); f.close()
            segs, _ = _STT["m"].transcribe(f.name, language=("en" if lang == "en" else "ro"),
                                            beam_size=1, vad_filter=True)
            return " ".join(sg.text.strip() for sg in segs).strip()
        finally:
            try:
                os.remove(f.name)
            except Exception:
                pass


# ---------------- întrebări către ghid ----------------
def raspunde(intrebare, limba, eid=None, istoric=None, img_b64=None):
    L = LIMBI.get(limba, LIMBI["ro"])
    ctx = ""
    if eid and eid in BAZA.ex:
        ctx = "FIȘA EXPONATULUI DESPRE CARE SE DISCUTĂ:\n" + fapte(BAZA.ex[eid]) + "\n\n"
    conv = ""
    for h in (istoric or [])[-4:]:
        conv += f"Vizitator: {str(h.get('q', ''))[:300]}\nGhid: {str(h.get('a', ''))[:500]}\n"
    prompt = (
        f"Ești ghidul prietenos al unui muzeu și vorbești cu un vizitator. Răspunde în limba {L['nume']}, "
        f"pe scurt (2-4 propoziții), firesc, ca într-o conversație față în față.\n"
        f"Reguli: dacă întrebarea e despre exponat, bazează-te în primul rând pe fișă. Poți adăuga cunoștințe "
        f"generale sigure (context istoric, tehnică), dar nu inventa nume, date sau cifre; dacă nu știi, spune "
        f"sincer că nu știi. Fără liste, fără markdown.\n\n{ctx}"
        + (f"CONVERSAȚIA DE PÂNĂ ACUM:\n{conv}\n" if conv else "")
        + f"Vizitator: {intrebare}\nGhid:")
    return ollama(prompt, img_b64, max_tokens=250)


# ---------------- pază persoane (YOLOv8-pose) ----------------
class Paza:
    """Urmărește camera; dacă o persoană din fața mașinii ridică mâna, blochează mersul înainte
    cât timp persoana rămâne în fața mașinii (sau până se dezactivează funcția)."""
    def __init__(self):
        self.on, self.esp, self.cam = False, "", ""
        self.blocat, self.persoane, self.mana, self.mesaj = False, 0, False, "oprită"
        self.ultima_persoana, self.mana_cadre, self.model, self.err = 0.0, 0, None, ""
        threading.Thread(target=self.bucla, daemon=True).start()

    def disponibil(self):
        try:
            import ultralytics  # noqa
            return True
        except Exception:
            return False

    def trimite(self, on):
        if self.esp:
            try:
                requests.get(f"{self.esp}/block?on={1 if on else 0}", timeout=1.5)
            except Exception:
                pass

    def analizeaza(self, img):
        if self.model is None:
            from ultralytics import YOLO
            log("Incarc YOLOv8-pose (paza persoane)...")
            self.model = YOLO("yolov8n-pose.pt")
        r = self.model.predict(img, imgsz=480, conf=0.45, verbose=False)[0]
        W, H = img.size
        in_fata, mana = 0, False
        if r.keypoints is None or r.boxes is None:
            return 0, False
        kp, kc = r.keypoints.xy.cpu().numpy(), r.keypoints.conf
        kc = kc.cpu().numpy() if kc is not None else np.ones(kp.shape[:2])
        for i, box in enumerate(r.boxes.xyxy.cpu().numpy()):
            x0, y0, x1, y1 = box
            cx, bh = (x0 + x1) / 2, y1 - y0
            if not (0.15 * W < cx < 0.85 * W and bh > 0.25 * H):    # nu e în fața mașinii / e departe
                continue
            in_fata += 1
            for umar, inc in ((5, 9), (6, 10)):                    # umăr stâng/încheietura stângă, dreapta
                if kc[i][umar] > 0.4 and kc[i][inc] > 0.4 and kp[i][inc][1] < kp[i][umar][1] - 0.12 * bh:
                    mana = True
        return in_fata, mana

    def bucla(self):
        while True:
            t0 = time.time()
            if not self.on or not self.cam:
                if self.blocat:
                    self.blocat = False; self.trimite(False)
                time.sleep(0.5); continue
            try:
                img = cadru_camera(self.cam)
                n, mana = self.analizeaza(img)
                self.persoane, self.mana, self.err = n, mana, ""
                if n:
                    self.ultima_persoana = time.time()
                self.mana_cadre = self.mana_cadre + 1 if mana else 0
                if self.mana_cadre >= 2 and not self.blocat:          # mâna ridicată în 2 cadre la rând
                    self.blocat = True; log("PAZA: persoana a cerut STOP -> masina blocata")
                if self.blocat and time.time() - self.ultima_persoana > 1.5:   # persoana a plecat
                    self.blocat = False; self.trimite(False); log("PAZA: persoana a plecat -> deblocat")
                if self.blocat:
                    self.trimite(True)
                self.mesaj = ("🛑 BLOCAT: o persoană a cerut stop" if self.blocat else
                              f"{n} persoană(e) în față" + (" (mână ridicată)" if mana else "") if n else "drum liber")
            except Exception as e:
                self.err = str(e)[:120]; self.mesaj = "camera indisponibilă"
                if self.blocat:
                    self.trimite(True)        # păstrăm blocarea dacă nu mai vedem nimic
            time.sleep(max(0.05, 0.3 - (time.time() - t0)))


PAZA = None


# ---------------- camera ----------------
def cadru_camera(cam):
    """cam = adresa salvată în pagină, ex. http://10.91.85.144:8080/video"""
    if not cam:
        raise ValueError("Camera nu e setată în pagină")
    u = urlparse(cam)
    base = f"{u.scheme or 'http'}://{u.netloc or u.path}"
    r = requests.get(base + "/shot.jpg", timeout=8)
    r.raise_for_status()
    return Image.open(BytesIO(r.content)).convert("RGB")


def jpeg_b64(img, maxside=768):
    im = img.copy()
    im.thumbnail((maxside, maxside))
    buf = BytesIO()
    im.save(buf, "JPEG", quality=85)
    return base64.b64encode(buf.getvalue()).decode()


# ---------------- LLM (Ollama) ----------------
def ollama(prompt, image_b64=None, max_tokens=350):
    body = {"model": MODEL, "prompt": prompt, "stream": False, "keep_alive": "30m",
            "options": {"temperature": 0.4, "num_predict": max_tokens}}
    if image_b64:
        body["images"] = [image_b64]
    r = requests.post(OLLAMA_URL + "/api/generate", json=body, timeout=180)
    r.raise_for_status()
    return curata_text(r.json().get("response", ""))


def curata_text(t):
    t = re.sub(r"[*#_`>]+", "", t)
    t = re.sub(r"^\s*[-•]\s*", "", t, flags=re.M)
    return re.sub(r"\s+", " ", t).strip()


def fapte(ex):
    campuri = [("Titlu", "titlu"), ("Autor", "autor"), ("Despre autor", "autor_info"), ("Datare", "data"),
               ("Material / tehnică", "material"), ("Cultură", "cultura"), ("Loc de origine", "loc"),
               ("Tip", "clasificare"), ("Departament", "departament"), ("Dimensiuni", "dimensiuni"),
               ("Muzeu", "muzeu"), ("Cuvinte cheie", "etichete"), ("Descriere de la muzeu", "descriere")]
    return "\n".join(f"{n}: {ex[k]}" for n, k in campuri if ex.get(k))


def poveste_din_baza(ex, limba, img_b64=None):
    key = (ex["id"], limba)
    if key in CACHE:
        return CACHE[key]
    L = LIMBI.get(limba, LIMBI["ro"])
    prompt = (
        f"Ești un ghid de muzeu prietenos. Scrie în limba {L['nume']} o prezentare de 4-6 propoziții "
        f"despre exponatul de mai jos, pentru a fi citită cu voce tare vizitatorilor.\n"
        f"Scrie ca un om care vorbește, nu ca un text de enciclopedie: propoziții scurte și firești, "
        f"adresează-te vizitatorului cu căldură (de ex. „Priviți…”, „Observați…”), fără enumerări seci.\n"
        f"Reguli: folosește DOAR informațiile din fișa de mai jos; nu inventa nume, date sau întâmplări; "
        f"dacă o informație lipsește, nu o pomeni. Fără liste, fără titluri, fără markdown. "
        f"Traduce titlul în {L['nume']} dacă e nevoie, păstrând și originalul.\n\nFIȘA EXPONATULUI:\n{fapte(ex)}"
    )
    text = ollama(prompt, img_b64)
    CACHE[key] = text
    return text


def descriere_vizuala(img_b64, limba):
    L = LIMBI.get(limba, LIMBI["ro"])
    prompt = (
        f"Ești un ghid de muzeu. Descrie în limba {L['nume']}, în 3-5 propoziții, obiectul sau opera de artă "
        f"din imagine: ce este, din ce pare făcut, ce stil sau epocă sugerează. Dacă nu ești sigur ce este "
        f"exact, spune asta deschis; nu inventa nume de autori, titluri sau date. Vorbește firesc, cu propoziții "
        f"scurte, ca un ghid care stă lângă vizitator. Fără liste, fără markdown."
    )
    return L["nu_stiu"] + " " + ollama(prompt, img_b64)


def info_scurt(ex, scor):
    return {"id": ex["id"], "titlu": ex.get("titlu", ""), "autor": ex.get("autor", ""),
            "data": ex.get("data", ""), "muzeu": ex.get("muzeu", ""), "url": ex.get("url", ""),
            "imagine": ex.get("imagine", ""), "scor": round(scor, 3)}


# ---------------- HTTP ----------------
class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def _send(self, code, obj):
        b = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Private-Network", "true")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def _send_file(self, path):
        with open(path, "rb") as f:
            b = f.read()
        self.send_response(200)
        self.send_header("Content-Type", "image/png" if path.lower().endswith(".png") else "image/jpeg")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Cache-Control", "max-age=86400")
        self.send_header("Content-Length", str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "*")
        self.send_header("Access-Control-Allow-Private-Network", "true")
        self.end_headers()

    def do_POST(self):
        u = urlparse(self.path)
        q = {k: v[0] for k, v in parse_qs(u.query).items()}
        try:
            n = int(self.headers.get("Content-Length", 0))
            if n > 15 * 1024 * 1024:
                return self._send(413, {"eroare": "prea mare"})
            body = self.rfile.read(n)
            if u.path == "/stt":
                if not stt_disponibil():
                    return self._send(501, {"eroare": "Microfonul nu e instalat pe PC (ruleaza 5_microfon.bat)"})
                t0 = time.time()
                text = stt_text(body, q.get("lang", "ro"))
                log(f"STT ({round(time.time() - t0, 1)} s): {text}")
                return self._send(200, {"text": text})
            if u.path == "/intreaba":
                j = json.loads(body.decode("utf-8") or "{}")
                intrebare = str(j.get("q", "")).strip()[:500]
                if not intrebare:
                    return self._send(400, {"eroare": "intrebare goala"})
                limba = "en" if j.get("lang") == "en" else "ro"
                eid = j.get("id") if j.get("id") in BAZA.ex else None
                img = None
                if not eid and j.get("cam"):
                    try:
                        img = jpeg_b64(cadru_camera(j.get("cam")))
                    except Exception:
                        img = None
                t0 = time.time()
                a = raspunde(intrebare, limba, eid, j.get("ist"), img)
                log(f"Intrebare: {intrebare} -> ({round(time.time() - t0, 1)} s)")
                user = nume_valid(j.get("user"))
                if user:
                    with PROF_LOCK:
                        P = prof_load()
                        if user in P:
                            P[user].setdefault("intrebari", []).append(
                                {"q": intrebare, "a": a, "id": eid, "ora": time.strftime("%Y-%m-%d %H:%M")})
                            P[user]["intrebari"] = P[user]["intrebari"][-300:]
                            prof_save(P)
                return self._send(200, {"raspuns": a, "id": eid, "secunde": round(time.time() - t0, 1)})
            return self._send(404, {"eroare": "necunoscut"})
        except requests.exceptions.ConnectionError as e:
            return self._send(502, {"eroare": "Nu ajung la Ollama: " + str(e)[:120]})
        except Exception as e:
            log("eroare POST:", repr(e)); return self._send(500, {"eroare": str(e)[:200]})

    def do_GET(self):
        u = urlparse(self.path)
        q = {k: v[0] for k, v in parse_qs(u.query).items()}
        try:
            if u.path == "/health":
                return self._send(200, {"ok": True, "exponate": len(BAZA.ex), "model": MODEL,
                                        "prag": PRAG_RECUNOASTERE, "prag_sigur": PRAG_SIGUR, "tts": tts_disponibil(), "stt": stt_disponibil()})
            if u.path == "/paza":
                global PAZA
                if PAZA is None:
                    PAZA = Paza()
                if "on" in q:
                    if q["on"] == "1" and not PAZA.disponibil():
                        return self._send(501, {"eroare": "Paza nu e instalata (ruleaza 8_paza_persoane.bat)"})
                    PAZA.on = q["on"] == "1"
                    if not PAZA.on and PAZA.blocat:
                        PAZA.blocat = False; PAZA.trimite(False)
                    log(f"PAZA {'pornita' if PAZA.on else 'oprita'}")
                if q.get("esp"):
                    PAZA.esp = q["esp"].rstrip("/")
                if q.get("cam"):
                    PAZA.cam = q["cam"]
                return self._send(200, {"on": PAZA.on, "blocat": PAZA.blocat, "persoane": PAZA.persoane,
                                        "mana": PAZA.mana, "mesaj": PAZA.mesaj if PAZA.on else "oprită",
                                        "eroare": "" if not PAZA.err else PAZA.err, "disponibil": PAZA.disponibil()})
            if u.path == "/ar.js":
                with open(os.path.join(ROOT, "web", "ar.js"), "rb") as f:
                    b = f.read()
                self.send_response(200)
                self.send_header("Content-Type", "text/javascript; charset=utf-8")
                self.send_header("Access-Control-Allow-Origin", "*")
                self.send_header("Cache-Control", "no-store")
                self.send_header("Content-Length", str(len(b)))
                self.end_headers()
                self.wfile.write(b)
                return
            if u.path == "/tts":
                text = (q.get("text") or "").strip()[:600]
                if not text:
                    return self._send(400, {"eroare": "text gol"})
                data = tts_wav(text, "en" if q.get("lang") == "en" else "ro")
                self.send_response(200)
                self.send_header("Content-Type", "audio/wav")
                self.send_header("Access-Control-Allow-Origin", "*")
                self.send_header("Cache-Control", "max-age=3600")
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)
                return
            # ---------- catalog ----------
            if u.path == "/exponate":
                qq = (q.get("q") or "").lower().strip()
                muz = q.get("muzeu", "")
                lst = list(BAZA.ex.values())
                if qq:
                    lst = [e for e in lst if qq in (e.get("titlu", "") + " " + e.get("autor", "") + " " +
                                                    e.get("muzeu", "") + " " + e.get("data", "")).lower()]
                if muz:
                    lst = [e for e in lst if e.get("muzeu", "") == muz]
                if q.get("regiune"):
                    lst = [e for e in lst if e.get("regiune", "").lower() == q["regiune"].lower()]
                lst.sort(key=lambda e: (0 if e["id"].startswith(("ro-", "eu-", "propriu-")) else 1, e.get("titlu", "")))
                page, lim = max(1, int(q.get("page", 1))), min(100, int(q.get("limit", 48)))
                part = lst[(page - 1) * lim: page * lim]
                muzee = {}
                for e in BAZA.ex.values():
                    muzee[e.get("muzeu", "")] = muzee.get(e.get("muzeu", ""), 0) + 1
                return self._send(200, {"total": len(lst), "page": page, "limit": lim,
                                        "muzee": sorted(muzee.items(), key=lambda x: -x[1]),
                                        "items": [{k: e.get(k, "") for k in ("id", "titlu", "autor", "data", "muzeu", "tip3d", "regiune")}
                                                  for e in part]})
            if u.path == "/exponat":
                e = BAZA.ex.get(q.get("id", ""))
                return self._send(200, e) if e else self._send(404, {"eroare": "exponat inexistent"})
            if u.path.startswith("/cut/"):
                eid = os.path.basename(u.path[5:]).replace(".png", "")
                path = os.path.join(DATA, "cut", eid + ".png")
                if os.path.exists(path):
                    return self._send_file(path)
                return self._send(404, {"eroare": "fara decupaj"})
            if u.path.startswith("/img/"):
                eid = os.path.basename(u.path[5:]).replace(".jpg", "")
                path = os.path.join(DATA, "img", eid + ".jpg")
                if not os.path.exists(path):
                    path = imagine_proprie(eid)
                if path and os.path.exists(path):
                    return self._send_file(path)
                return self._send(404, {"eroare": "fara imagine"})
            # ---------- profiluri ----------
            if u.path == "/profiluri":
                with PROF_LOCK:
                    P = prof_load()
                return self._send(200, {"profiluri": [{"nume": n, "vazute": len({h["id"] for h in p.get("istoric", []) if h.get("id")})}
                                                     for n, p in sorted(P.items())]})
            if u.path in ("/profil", "/profil/creeaza", "/profil/sterge", "/profil/fav", "/profil/limba",
                          "/profil/sterge_istoric"):
                nume = nume_valid(q.get("nume"))
                if not nume:
                    return self._send(400, {"eroare": "nume invalid (1-30 litere/cifre)"})
                with PROF_LOCK:
                    P = prof_load()
                    if u.path == "/profil/creeaza":
                        P.setdefault(nume, {"creat": time.strftime("%Y-%m-%d"), "limba": q.get("lang", "ro"),
                                            "istoric": [], "favorite": []})
                    elif nume not in P:
                        return self._send(404, {"eroare": "profil inexistent"})
                    if u.path == "/profil/sterge":
                        del P[nume]; prof_save(P)
                        return self._send(200, {"ok": True})
                    if u.path == "/profil/fav":
                        fav = P[nume].setdefault("favorite", [])
                        eid = q.get("id", "")
                        if eid in fav: fav.remove(eid)
                        elif eid in BAZA.ex: fav.append(eid)
                    if u.path == "/profil/limba":
                        P[nume]["limba"] = "en" if q.get("lang") == "en" else "ro"
                    if u.path == "/profil/sterge_istoric":
                        P[nume]["istoric"] = []
                    prof_save(P)
                    return self._send(200, prof_public(nume, P[nume]))
            if u.path == "/identify":
                img = cadru_camera(q.get("cam"))
                best, top = BAZA.cauta(img)
                resp = {"match": bool(best), "top": [info_scurt(BAZA.ex[e], s) for e, s in top if e in BAZA.ex]}
                if best:
                    resp.update(info_scurt(BAZA.ex[best[0]], best[1]))
                return self._send(200, resp)
            if u.path == "/narrate":
                limba = q.get("lang", "ro")
                t0 = time.time()
                eid = q.get("id")
                img = None
                if eid and eid in BAZA.ex:
                    best = (eid, float(q.get("scor", 1)))
                else:
                    img = cadru_camera(q.get("cam"))
                    best, _ = BAZA.cauta(img)
                if best:
                    ex = BAZA.ex[best[0]]
                    text = poveste_din_baza(ex, limba)
                    resp = {"sursa": "baza", "text": text, **info_scurt(ex, best[1])}
                else:
                    if img is None:
                        img = cadru_camera(q.get("cam"))
                    text = descriere_vizuala(jpeg_b64(img), limba)
                    resp = {"sursa": "vizual", "text": text, "titlu": "Exponat neidentificat", "scor": 0}
                resp["secunde"] = round(time.time() - t0, 1)
                adauga_istoric(q.get("user"), resp)
                log(f"{resp['sursa']}: {resp.get('titlu')} ({resp['secunde']} s)")
                return self._send(200, resp)
            return self._send(404, {"eroare": "necunoscut"})
        except requests.exceptions.ConnectionError as e:
            msg = "Nu ajung la camera sau la Ollama: " + str(e)[:120]
            log(msg); return self._send(502, {"eroare": msg})
        except Exception as e:
            log("eroare:", repr(e)); return self._send(500, {"eroare": str(e)[:200]})


def ip_local():
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80)); ip = s.getsockname()[0]; s.close(); return ip
    except Exception:
        return "127.0.0.1"


def main():
    BAZA.incarca()
    if BAZA.emb is not None and len(BAZA.emb):
        BAZA.incarca_clip()
    if BAZA.demb is not None and len(BAZA.demb):
        try:
            import dino
            log("Incarc DINOv2..."); dino.incarca()
        except Exception as e:
            log("DINOv2 indisponibil, folosesc doar CLIP:", e); BAZA.demb = None
    try:
        tags = requests.get(OLLAMA_URL + "/api/tags", timeout=5).json().get("models", [])
        if not any(m.get("name", "").startswith(MODEL.split(":")[0]) for m in tags):
            log(f"ATENTIE: modelul {MODEL} nu e descarcat. Ruleaza: ollama pull {MODEL}")
    except Exception:
        log("ATENTIE: Ollama nu raspunde. Porneste aplicatia Ollama.")
    srv = ThreadingHTTPServer(("0.0.0.0", PORT), H)
    log(f"Ghidul ruleaza. In pagina masinii scrie la 'Server ghid':  http://{ip_local()}:{PORT}")
    srv.serve_forever()


if __name__ == "__main__":
    main()
