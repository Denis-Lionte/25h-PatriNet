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
from urllib.parse import urlparse, parse_qs, unquote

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
if os.path.exists(os.path.join(DATA, "offline.txt")):      # mod offline: nu încerca nimic pe internet
    os.environ["HF_HUB_OFFLINE"] = "1"; os.environ["TRANSFORMERS_OFFLINE"] = "1"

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
        m = re.search(r"\d+", llm(prompt, imgs, 8, 0, timeout=120))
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
        "en": ("https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/lessac/high", "en_US-lessac-high"),
        # voci de bărbat (offline)
        "ro_m": ("https://huggingface.co/rhasspy/piper-voices/resolve/main/ro/ro_RO/mihai/medium", "ro_RO-mihai-medium"),
        "en_m": ("https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/ryan/high", "en_US-ryan-high")}
# vocea folosită de ghid: "emil" = bărbat, foarte naturală (Microsoft Edge, online, gratuit),
# "mihai" = bărbat, offline (Piper), "liana" = femeie, offline (Piper)
VOCE_FILE = os.path.join(DATA, "voce.txt")
EDGE_VOCI = {"ro": "ro-RO-EmilNeural", "en": "en-US-GuyNeural"}


def voce_aleasa():
    try:
        with open(VOCE_FILE, encoding="utf-8") as f:
            v = f.read().strip()
            return v if v in ("emil", "mihai", "liana") else "emil"
    except Exception:
        return "emil"


def edge_disponibil():
    try:
        import edge_tts  # noqa
        return True
    except Exception:
        return False


def tts_edge(text, lang):
    import asyncio, edge_tts

    async def run():
        out = bytearray()
        c = edge_tts.Communicate(text, EDGE_VOCI.get(lang, EDGE_VOCI["ro"]), rate="+4%", pitch="+2Hz")
        async for ch in c.stream():
            if ch.get("type") == "audio":
                out.extend(ch["data"])
        return bytes(out)
    data = asyncio.run(run())
    if len(data) < 500:
        raise RuntimeError("vocea online nu a raspuns")
    return data


# ---------------- pronunție: textul e „pregătit” înainte să ajungă la voce ----------------
_UNIT = ["zero", "unu", "doi", "trei", "patru", "cinci", "șase", "șapte", "opt", "nouă", "zece",
         "unsprezece", "doisprezece", "treisprezece", "paisprezece", "cincisprezece", "șaisprezece",
         "șaptesprezece", "optsprezece", "nouăsprezece"]
_ZECI = {2: "douăzeci", 3: "treizeci", 4: "patruzeci", 5: "cincizeci", 6: "șaizeci", 7: "șaptezeci", 8: "optzeci", 9: "nouăzeci"}


def nr_cuvinte(n):
    """Număr întreg (0..999999) în cuvinte, în română."""
    if n < 20:
        return _UNIT[n]
    if n < 100:
        z, u = divmod(n, 10)
        return _ZECI[z] + ("" if u == 0 else " și " + ("unu" if u == 1 else _UNIT[u]))
    if n < 1000:
        s, r = divmod(n, 100)
        cap = "o sută" if s == 1 else ("două" if s == 2 else _UNIT[s]) + " sute"
        return cap + ("" if r == 0 else " " + nr_cuvinte(r))
    if n < 1000000:
        m, r = divmod(n, 1000)
        if m == 1:
            cap = "o mie"
        elif m == 2:
            cap = "două mii"
        elif m < 20:
            cap = _UNIT[m] + " mii"
        else:
            cap = nr_cuvinte(m) + (" de mii" if m % 100 == 0 or m % 100 >= 20 else " mii")
        return cap + ("" if r == 0 else " " + nr_cuvinte(r))
    return str(n)


_ORD = {1: "întâi", 2: "doilea", 3: "treilea", 4: "patrulea", 5: "cincilea", 6: "șaselea", 7: "șaptelea", 8: "optulea",
        9: "nouălea", 10: "zecelea", 11: "unsprezecelea", 12: "doisprezecelea", 13: "treisprezecelea", 14: "paisprezecelea",
        15: "cincisprezecelea", 16: "șaisprezecelea", 17: "șaptesprezecelea", 18: "optsprezecelea", 19: "nouăsprezecelea",
        20: "douăzecilea", 21: "douăzeci și unulea"}


def _roman(s):
    v = {"I": 1, "V": 5, "X": 10, "L": 50, "C": 100}
    t = 0
    for i, c in enumerate(s):
        if c not in v:
            return None
        t += -v[c] if i + 1 < len(s) and v[s[i + 1]] > v[c] else v[c]
    return t


def _ord(n):
    return ("al " + _ORD[n]) if n in _ORD and n != 1 else ("întâiul" if n == 1 else None)


_ABREV = [(r"\bî\.\s?Hr\.", "înainte de Hristos"), (r"\bd\.\s?Hr\.", "după Hristos"), (r"\bsec\.\s", "secolul "),
          (r"\bnr\.\s?", "numărul "), (r"\bjud\.\s", "județul "), (r"\bstr\.\s", "strada "), (r"\bcca\.?\s", "circa "),
          (r"\betc\.", "etcetera."), (r"\bex\.\s", "de exemplu "), (r"\bprof\.\s", "profesorul "), (r"\bdr\.\s", "doctorul "),
          (r"\bîmp\.\s", "împăratul "), (r"\bvoiev\.\s", "voievodul "), (r"\bmîn", "mân"), (r"\bsînt\b", "sunt")]
_SFANTA = ("Maria", "Paraschiva", "Ana", "Ecaterina", "Treime", "Elena", "Varvara", "Vineri", "Cruce", "Fecioară", "Sofia", "Irina")


def pregateste_pentru_voce(text, lang="ro", cifre_in_cuvinte=False):
    t = text or ""
    # sedilă -> virgulă (ş ţ -> ș ț): unele voci le pronunță greșit pe cele vechi
    t = t.translate(str.maketrans({"ş": "ș", "ţ": "ț", "Ş": "Ș", "Ţ": "Ț", "ã": "ă"}))
    if lang != "ro":
        return t
    t = re.sub(r"\bSf\.\s*(\w+)", lambda m: ("Sfânta " if m.group(1) in _SFANTA else "Sfântul ") + m.group(1), t)
    t = re.sub(r"\bSfinții\b|\bSf\.\s*", lambda m: m.group(0) if m.group(0) == "Sfinții" else "Sfinții ", t)
    for a, b in _ABREV:
        t = re.sub(a, b, t)
    # „secolul XV” / „sec. XV” -> „secolul al cincisprezecelea”; „Ștefan al III-lea” -> „Ștefan al treilea”
    t = re.sub(r"\bsecolul(?:ui)?\s+(?:al\s+)?([IVXLC]+)(?:-lea)?\b",
               lambda m: ("secolul " + (_ord(_roman(m.group(1))) or m.group(1))) if _roman(m.group(1)) else m.group(0), t)
    t = re.sub(r"\bal\s+([IVXLC]+)-lea\b", lambda m: _ord(_roman(m.group(1))) or m.group(0), t)
    t = re.sub(r"\b([IVXLC]+)-lea\b", lambda m: (_ord(_roman(m.group(1))) or m.group(0)) if _roman(m.group(1)) else m.group(0), t)
    # intervale de ani: 1487–1488 -> 1487 până în 1488
    t = re.sub(r"\bîntre\s+(\d{3,4})\s*[–—-]\s*(\d{2,4})\b", r"între \1 și \2", t)
    t = re.sub(r"\b(\d{3,4})\s*[–—-]\s*(\d{2,4})\b", r"\1 până în \2", t)
    t = re.sub(r"~\s*", "aproximativ ", t)
    de = lambda n: " de" if int(n) % 100 == 0 and int(n) > 0 or int(n) % 100 >= 20 else ""   # „25 de metri”, „3 metri”
    t = re.sub(r"\b(\d+)\s*cm\b", lambda m: m.group(1) + de(m.group(1)) + " centimetri", t)
    t = re.sub(r"\b(\d+)\s*km\b", lambda m: m.group(1) + de(m.group(1)) + " kilometri", t)
    t = re.sub(r"\b(\d+)\s*m\b", lambda m: m.group(1) + de(m.group(1)) + " metri", t)
    t = re.sub(r"(\d)\s*%", r"\1 la sută", t)
    t = t.replace("(", ", ").replace(")", ", ").replace(" ,", ",").replace(",,", ",")
    t = re.sub(r"\s{2,}", " ", t)
    if cifre_in_cuvinte:                    # vocile offline citesc mai bine numerele scrise în litere
        t = re.sub(r"\b\d{1,6}\b", lambda m: nr_cuvinte(int(m.group(0))), t)
    return t.strip()


def tts(text, lang, voce=None):
    """Întoarce (bytes, tip MIME). Încearcă vocea aleasă, apoi variantele offline."""
    voce = voce or voce_aleasa()
    key = (voce, lang, text)
    text_online = pregateste_pentru_voce(text, lang)                    # Emil citește bine cifrele
    text_offline = pregateste_pentru_voce(text, lang, cifre_in_cuvinte=True)
    if key in _TTS_CACHE:
        return _TTS_CACHE[key]
    rez = None
    if lang not in ("ro", "en"):                       # traducere live: alte limbi doar cu voci online
        if not voce_pentru(lang):
            raise RuntimeError("fara voce pentru " + lang)
        rez = (tts_edge(text, lang), "audio/mpeg")
        _TTS_CACHE[key] = rez
        return rez
    if voce == "emil" and edge_disponibil() and not offline_on():
        try:
            rez = (tts_edge(text_online, lang), "audio/mpeg")
        except Exception as e:
            log("voce online indisponibila, folosesc vocea offline:", str(e)[:80])
    if rez is None:
        vk = (lang + "_m") if voce in ("emil", "mihai") else lang
        try:
            rez = (tts_wav(text_offline, vk), "audio/wav")
        except Exception as e:
            if vk != lang:
                log("vocea de barbat offline lipseste (ruleaza 12_voce_barbat.bat):", str(e)[:80])
                rez = (tts_wav(text_offline, lang), "audio/wav")
            else:
                raise
    if len(_TTS_CACHE) > 300:
        _TTS_CACHE.clear()
    _TTS_CACHE[key] = rez
    return rez
VOCI_DIR = os.path.join(DATA, "voci")
_VOICE, _TTS_CACHE, _TTS_LOCK = {}, {}, threading.Lock()


def tts_disponibil():
    if edge_disponibil():
        return True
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
    with _TTS_LOCK:
        v = voce_incarca(lang)
        buf = BytesIO()
        with wave.open(buf, "wb") as w:
            if hasattr(v, "synthesize_wav"):      # piper-tts >= 1.3
                v.synthesize_wav(text, w)
            else:                                 # versiuni mai vechi
                v.synthesize(text, w)
        data = buf.getvalue()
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
def raspunde(intrebare, limba, eid=None, istoric=None, img_b64=None, mem=None):
    L = LIMBI.get(limba, LIMBI["ro"])
    ctx = ""
    if mem:
        ctx += f"CE ȘTII DESPRE VIZITATOR (profilul „{mem['nume']}”, din vizitele anterioare — folosește doar dacă e relevant, natural):\n"
        if mem.get("vazute"):
            ctx += "A văzut: " + "; ".join(mem["vazute"]) + "\n"
        if mem.get("favorite"):
            ctx += "Favorite: " + "; ".join(mem["favorite"]) + "\n"
        for h in mem.get("conv", []):
            ctx += f"[{h.get('ora', '')}] Vizitator: {str(h.get('q', ''))[:200]} | Ghid: {str(h.get('a', ''))[:250]}\n"
        ctx += "\n"
    if eid and eid in BAZA.ex:
        ctx += "FIȘA EXPONATULUI DESPRE CARE SE DISCUTĂ:\n" + fapte(BAZA.ex[eid]) + "\n\n"
    conv = ""
    for h in (istoric or [])[-4:]:
        conv += f"Vizitator: {str(h.get('q', ''))[:300]}\nGhid: {str(h.get('a', ''))[:500]}\n"
    prompt = (
        f"Ești ghidul prietenos al unui muzeu și vorbești cu un vizitator. Răspunde în limba {L['nume']}, "
        f"pe scurt (2-4 propoziții), firesc, ca într-o conversație față în față.\n"
        f"Reguli: dacă întrebarea e despre exponat, bazează-te în primul rând pe fișă. Poți adăuga cunoștințe "
        f"generale sigure (context istoric, tehnică), dar nu inventa nume, date sau cifre; dacă nu știi, spune "
        f"sincer că nu știi. Fără liste, fără markdown. Nu începe cu „Ghid:”. Nu pretinde că te miști sau că faci "
        f"acțiuni: mișcările mașinii le fac comenzile vocale, nu tu.\n\n{ctx}"
        + (f"CONVERSAȚIA DE PÂNĂ ACUM:\n{conv}\n" if conv else "")
        + f"Vizitator: {intrebare}\nGhid:")
    r = ollama(prompt, img_b64, max_tokens=250)
    return re.sub(r"^(?:\s*(?:Ghid|Guide|Mecu)\s*:\s*)+", "", r).strip()


def interpreteaza_miscare(text):
    """Comandă de mers spusă liber („vino puțin mai aproape”, „dă-te 10 cm în spate”) -> acțiune structurată."""
    j = ollama_json(
        "Ești sistemul de comandă al unei mașinuțe-robot cu roți mecanum (poate merge înainte, înapoi, lateral și se poate roti). "
        "Decide dacă mesajul vizitatorului cere o MIȘCARE a mașinii. Răspunde strict JSON: "
        '{"miscare": true|false, "directie": "inainte|inapoi|stanga|dreapta|roteste_stanga|roteste_dreapta|aproape|departe|stop", '
        '"cm": număr sau null, "grade": număr sau null}. '
        "„lateral stânga/dreapta” sau „mergi la stânga” = stanga/dreapta; „întoarce-te/rotește-te la stânga” = roteste_stanga; "
        "„apropie-te / vino mai aproape / să-l văd mai de aproape” = aproape; „depărtează-te / mai în spate” = departe sau inapoi. "
        "Dacă e o întrebare despre exponat sau altceva decât o mișcare, miscare=false.\nMesaj: " + text, 120)
    return j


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


# ---------------- obstacole din cameră (adâncime monoculară, Depth Anything V2 metric indoor) ----------------
class Adancime:
    # „Base” e mai precis (~390 MB, se descarcă singur prima dată); dacă nu merge, folosim „Small”
    MODELE = ["depth-anything/Depth-Anything-V2-Metric-Indoor-Base-hf",
              "depth-anything/Depth-Anything-V2-Metric-Indoor-Small-hf"]

    def __init__(self):
        self.proc = self.model = None
        self.lock = threading.Lock()

    @staticmethod
    def disponibil():
        try:
            import transformers  # noqa
            return True
        except Exception:
            return False

    def incarca(self):
        if self.model is None:
            import torch
            from transformers import AutoImageProcessor, AutoModelForDepthEstimation
            self.dev = "cuda" if torch.cuda.is_available() else "cpu"
            for m in self.MODELE:
                try:
                    log(f"Incarc modelul de adancime {m.split('/')[-1]} (prima data se descarca, poate dura)...")
                    self.proc = AutoImageProcessor.from_pretrained(m)
                    self.model = AutoModelForDepthEstimation.from_pretrained(m).to(self.dev).eval()
                    if self.dev == "cuda":
                        self.model = self.model.half()
                    log("Model de adancime gata: " + m.split('/')[-1]); break
                except Exception as e:
                    log(f"  nu am putut incarca {m}: {str(e)[:120]}")
            if self.model is None:
                raise RuntimeError("Nu am putut incarca niciun model de adancime")

    def harta(self, imgs, hfov=66.0, h_cam=0.18, celula=0.1, maxd=4.0, cu_harta=False):
        """Întoarce celulele (x, z) [m, în sistemul camerei: x dreapta, z înainte] ocupate de obstacole
        și celulele de podea liberă văzute. Presupune camera orizontală, la h_cam deasupra podelei."""
        import torch
        with self.lock:
            self.incarca()
            imgs = imgs if isinstance(imgs, (list, tuple)) else [imgs]
            zs = []
            for img in imgs:                                # mai multe cadre -> mediana: mai puțin zgomot
                im = img.copy(); im.thumbnail((640, 640))
                W, H = im.size
                inp = self.proc(images=im, return_tensors="pt").to(self.dev)
                if self.dev == "cuda":
                    inp = {k: (v.half() if v.dtype == torch.float32 else v) for k, v in inp.items()}
                with torch.no_grad():
                    d = self.model(**inp).predicted_depth.float()
                d = torch.nn.functional.interpolate(d[:, None], size=(H, W), mode="bilinear", align_corners=False)[0, 0]
                zs.append(d.cpu().numpy())
            Z = np.median(np.stack(zs), 0) if len(zs) > 1 else zs[0]
        f = (W / 2) / np.tan(np.radians(hfov) / 2)
        v, u = np.mgrid[0:H:4, 0:W:4]                       # eșantionăm 1 pixel din 4
        z = Z[v, u].astype(np.float64)
        P = np.stack([(u - W / 2) * z / f, (v - H / 2) * z / f, z], -1).reshape(-1, 3)   # x dreapta, y în jos, z înainte
        vv = v.reshape(-1)
        ok = (P[:, 2] > 0.1) & (P[:, 2] < maxd * 2.5)
        # --- găsim podeaua din imagine (RANSAC): așa nu mai contează înclinarea telefonului sau
        #     eroarea de scară a modelului; scara o corectăm din înălțimea camerei setată (h_cam)
        cand = P[ok & (vv > 0.55 * H)]
        plan, best = None, 0
        if len(cand) > 50:
            rng = np.random.default_rng(0)
            thr = 0.012 * float(np.median(cand[:, 2])) + 0.004
            for _ in range(200):
                a3 = cand[rng.choice(len(cand), 3, replace=False)]
                n = np.cross(a3[1] - a3[0], a3[2] - a3[0]); ln = np.linalg.norm(n)
                if ln < 1e-9:
                    continue
                n = n / ln
                if abs(n[1]) < 0.8:                          # podeaua e aproape orizontală
                    continue
                d = -n @ a3[0]
                if d < 0:
                    n, d = -n, -d                            # normala spre cameră (în sus)
                inl = int((np.abs(cand @ n + d) < thr).sum())
                if inl > best:
                    best, plan = inl, (n, d)
        if plan is not None and best > 0.2 * len(cand):
            n, d = plan
            inl = cand[np.abs(cand @ n + d) < 0.012 * float(np.median(cand[:, 2])) + 0.004]
            c0 = inl.mean(0); _, _, vt = np.linalg.svd(inl - c0); n = vt[2]          # rafinare
            if n[1] > 0:
                n = -n
            d = -n @ c0
            sc = float(np.clip(h_cam / max(d, 1e-6), 0.3, 3.0))                     # corecție de scară
            fw = np.array([0, 0, 1.0]) - n[2] * n; fw /= np.linalg.norm(fw)
            lat = np.array([1.0, 0, 0]) - n[0] * n; lat /= np.linalg.norm(lat)
            inalt = (P @ n + d) * sc
            x, z = (P @ lat) * sc, (P @ fw) * sc
            # înclinarea telefonului față de podea (pentru ca exponatele AR să stea exact pe podeaua reală)
            pitch = float(np.arctan2(-n[2], -n[1]))         # + = camera privește în jos
            roll = float(np.arctan2(-n[0], -n[1]))          # + = înclinată spre dreapta
            self.ultima = {"podea": True, "scara": round(sc, 2), "inaltime_camera": round(float(d * sc), 2),
                           "pitch": round(pitch, 4), "roll": round(roll, 4)}
            scara_z = sc
        else:                                              # fără podea vizibilă: geometria simplă
            x, z = P[:, 0], P[:, 2]
            inalt = h_cam - P[:, 1]
            self.ultima = {"podea": False}
            scara_z = 1.0
        ok = ok & (z > 0.15) & (z < maxd)
        obst = ok & (inalt > 0.06) & (inalt < 1.6)
        podea = ok & (np.abs(inalt) <= 0.035)
        def celule(m):
            cx = np.round(x[m] / celula).astype(int); cz = np.round(z[m] / celula).astype(int)
            c, n = np.unique(np.stack([cx, cz], 1), axis=0, return_counts=True)
            return c[n >= 2]                                # ignorăm pixelii izolați (zgomot)
        o, l = celule(obst), celule(podea)
        # câte un „rând” per direcție: până unde se vede liber (pentru desen)
        Hh, Ww = Z.shape
        roi = Z[int(Hh * 0.35):int(Hh * 0.65), int(Ww * 0.4):int(Ww * 0.6)] * scara_z
        rez_fata = round(float(np.median(roi)), 3)          # distanța până la ce e drept în față (m)
        rez = {"celula": celula, "fata": rez_fata, "obstacole": (o * celula).round(2).tolist(),
               "liber": (l * celula).round(2).tolist(), "w": W, "h": H, **self.ultima}
        if cu_harta:                                       # harta de adâncime (mm) pentru ascunderea exponatelor după obiecte reale
            zz = np.clip(Z * scara_z * 1000, 0, 65535).astype(np.uint16)
            mic = np.array(Image.fromarray(zz).resize((160, 120), Image.NEAREST))
            rgb = np.stack([mic >> 8, mic & 255, np.zeros_like(mic)], -1).astype(np.uint8)
            b = BytesIO(); Image.fromarray(rgb).save(b, "PNG")
            rez["adancime"] = "data:image/png;base64," + base64.b64encode(b.getvalue()).decode()
        return rez


ADANC = Adancime()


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
PENTRU_VOCE_RO = ("\nTextul va fi citit de o voce sintetică: scrie cu diacritice corecte (ă, â, î, ș, ț), "
                  "fără abrevieri (scrie „Sfântul”, „secolul al XV-lea”, „înainte de Hristos”), fără paranteze și fără simboluri.")


# ---------------- cheie API proprie (opțional, pentru răspunsuri mai rapide) ----------------
API_FILE = os.path.join(DATA, "api.json")
FURNIZORI = {   # nume -> (tip, adresă implicită, model sugerat)
    "groq":       ("openai", "https://api.groq.com/openai/v1", "llama-3.3-70b-versatile"),
    "openai":     ("openai", "https://api.openai.com/v1", "gpt-4o-mini"),
    "gemini":     ("gemini", "https://generativelanguage.googleapis.com/v1beta", "gemini-2.5-flash"),
    "anthropic":  ("anthropic", "https://api.anthropic.com/v1", "claude-haiku-5-5"),
    "openrouter": ("openai", "https://openrouter.ai/api/v1", ""),
    "altul":      ("openai", "", ""),      # orice server compatibil OpenAI
}
API_STAT = {"ultima": None, "eroare": "", "ms": 0}


def api_cfg():
    try:
        with open(API_FILE, encoding="utf-8") as f:
            c = json.load(f)
        return c if isinstance(c, dict) else {}
    except Exception:
        return {}


def api_activ():
    c = api_cfg()
    return bool(c.get("on") and c.get("cheie") and c.get("model") and c.get("furnizor") in FURNIZORI) and not offline_on()


def _api_cere(c, prompt, images, max_tokens, temperature, json_mode, timeout=60):
    tip, baza0, _ = FURNIZORI[c["furnizor"]]
    baza = (c.get("url") or baza0).rstrip("/")
    cheie, model = c["cheie"], c["model"]
    if tip == "openai":
        cont = [{"type": "text", "text": prompt}] + [{"type": "image_url", "image_url": {"url": "data:image/jpeg;base64," + b}} for b in images or []]
        body = {"model": model, "messages": [{"role": "user", "content": cont if images else prompt}],
                "max_tokens": max_tokens, "temperature": temperature}
        if json_mode:
            body["response_format"] = {"type": "json_object"}
        r = requests.post(baza + "/chat/completions", json=body, timeout=timeout,
                          headers={"Authorization": "Bearer " + cheie})
        if r.status_code >= 400:
            raise RuntimeError(f"{r.status_code}: {r.text[:200]}")
        return r.json()["choices"][0]["message"]["content"] or ""
    if tip == "anthropic":
        cont = [{"type": "image", "source": {"type": "base64", "media_type": "image/jpeg", "data": b}} for b in images or []]
        cont.append({"type": "text", "text": prompt + ("\nRăspunde doar cu JSON valid." if json_mode else "")})
        r = requests.post(baza + "/messages", timeout=timeout,
                          headers={"x-api-key": cheie, "anthropic-version": "2023-06-01"},
                          json={"model": model, "max_tokens": max_tokens, "temperature": temperature,
                                "messages": [{"role": "user", "content": cont}]})
        if r.status_code >= 400:
            raise RuntimeError(f"{r.status_code}: {r.text[:200]}")
        return "".join(b.get("text", "") for b in r.json().get("content", []))
    # gemini
    parts = [{"text": prompt}] + [{"inline_data": {"mime_type": "image/jpeg", "data": b}} for b in images or []]
    gen = {"maxOutputTokens": max_tokens, "temperature": temperature}
    if json_mode:
        gen["responseMimeType"] = "application/json"
    r = requests.post(f"{baza}/models/{model}:generateContent", timeout=timeout,
                      headers={"x-goog-api-key": cheie},
                      json={"contents": [{"parts": parts}], "generationConfig": gen})
    if r.status_code >= 400:
        raise RuntimeError(f"{r.status_code}: {r.text[:200]}")
    cand = r.json().get("candidates", [{}])[0]
    return "".join(p.get("text", "") for p in cand.get("content", {}).get("parts", []))


def api_modele(c):
    tip, baza0, _ = FURNIZORI[c["furnizor"]]
    baza = (c.get("url") or baza0).rstrip("/")
    if tip == "openai":
        r = requests.get(baza + "/models", headers={"Authorization": "Bearer " + c["cheie"]}, timeout=15)
        r.raise_for_status(); return sorted(m["id"] for m in r.json().get("data", []))
    if tip == "anthropic":
        r = requests.get(baza + "/models", headers={"x-api-key": c["cheie"], "anthropic-version": "2023-06-01"}, timeout=15)
        r.raise_for_status(); return [m["id"] for m in r.json().get("data", [])]
    r = requests.get(baza + "/models", headers={"x-goog-api-key": c["cheie"]}, timeout=15)
    r.raise_for_status()
    return sorted(m["name"].split("/")[-1] for m in r.json().get("models", [])
                  if "generateContent" in m.get("supportedGenerationMethods", []))


def llm(prompt, images=None, max_tokens=350, temperature=0.4, json_mode=False, timeout=180):
    """Un singur loc pentru LLM: cheia API proprie dacă e pornită, altfel (sau dacă dă eroare) Ollama local."""
    if api_activ():
        c = api_cfg(); t0 = time.time()
        try:
            r = _api_cere(c, prompt, images, max_tokens, temperature, json_mode)
            API_STAT.update(ultima=time.strftime("%H:%M:%S"), eroare="", ms=int((time.time() - t0) * 1000))
            return r
        except Exception as e:
            API_STAT.update(eroare=str(e)[:200])
            log("cheie API: eroare, folosesc Ollama local:", str(e)[:120])
    body = {"model": MODEL, "prompt": prompt, "stream": False, "keep_alive": "30m",
            "options": {"temperature": temperature, "num_predict": max_tokens}}
    if images:
        body["images"] = images
    if json_mode:
        body["format"] = "json"
    r = requests.post(OLLAMA_URL + "/api/generate", json=body, timeout=timeout)
    r.raise_for_status()
    return r.json().get("response", "")


def _json_din(t):
    t = (t or "").strip()
    m = re.search(r"\{.*\}", t, re.S)
    return json.loads(m.group() if m else (t or "{}"))


def ollama(prompt, image_b64=None, max_tokens=350):
    if "limba română" in prompt or "în română" in prompt:
        prompt += PENTRU_VOCE_RO
    if "muzeu" in prompt or "museum" in prompt:
        prompt += STILURI[stil_ales()]
    return curata_text(llm(prompt, [image_b64] if image_b64 else None, max_tokens, 0.4))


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
    st_ = stil_ales()
    key = (ex["id"], limba) if st_ == "serios" else (ex["id"], limba, st_)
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
# ======================================================================
#  STATISTICI pentru muzeu (jurnal de evenimente, local)
# ======================================================================
STAT_FILE = os.path.join(DATA, "statistici.jsonl")
STAT_LOCK = threading.Lock()


def stat(tip, **k):
    try:
        rec = {"t": round(time.time(), 1), "tip": tip, **{a: b for a, b in k.items() if b not in (None, "")}}
        with STAT_LOCK:
            os.makedirs(DATA, exist_ok=True)
            with open(STAT_FILE, "a", encoding="utf-8") as f:
                f.write(json.dumps(rec, ensure_ascii=False) + "\n")
    except Exception as e:
        log("stat:", e)


def statistici(zile=30):
    acum = time.time(); start = acum - zile * 86400
    ev = []
    if os.path.exists(STAT_FILE):
        with STAT_LOCK, open(STAT_FILE, encoding="utf-8") as f:
            for ln in f:
                try:
                    r = json.loads(ln)
                    if r.get("t", 0) >= start:
                        ev.append(r)
                except Exception:
                    pass
    zi = lambda t: time.strftime("%Y-%m-%d", time.localtime(t))
    zilele = [zi(acum - i * 86400) for i in range(zile - 1, -1, -1)]
    pe_zi = {d: {"povesti": 0, "intrebari": 0, "vizitatori": set()} for d in zilele}
    pe_ora = [0] * 24
    top, titluri, limbi, quiz, intrebari, tururi = {}, {}, {}, [], [], {"ar": 0, "personalizat": 0, "automat": 0}
    vizitatori, recunoscuti = set(), 0
    for r in ev:
        d = zi(r["t"]); h = time.localtime(r["t"]).tm_hour
        u = r.get("user")
        if u:
            vizitatori.add(u)
            if d in pe_zi:
                pe_zi[d]["vizitatori"].add(u)
        if r["tip"] == "poveste":
            if d in pe_zi:
                pe_zi[d]["povesti"] += 1
            pe_ora[h] += 1
            if r.get("id"):
                top[r["id"]] = top.get(r["id"], 0) + 1; titluri[r["id"]] = r.get("titlu", r["id"])
            limbi[r.get("lang", "ro")] = limbi.get(r.get("lang", "ro"), 0) + 1
        elif r["tip"] == "intrebare":
            if d in pe_zi:
                pe_zi[d]["intrebari"] += 1
            intrebari.append({"q": r.get("q", ""), "ora": time.strftime("%d.%m %H:%M", time.localtime(r["t"]))})
        elif r["tip"] == "quiz":
            quiz.append(r.get("scor", 0) / max(1, r.get("total", 1)))
        elif r["tip"] == "tur":
            tururi[r.get("fel", "automat")] = tururi.get(r.get("fel", "automat"), 0) + 1
        elif r["tip"] == "fata":
            recunoscuti += 1
    topl = sorted(top.items(), key=lambda x: -x[1])[:10]
    return {
        "zile": zilele,
        "povesti_pe_zi": [pe_zi[d]["povesti"] for d in zilele],
        "intrebari_pe_zi": [pe_zi[d]["intrebari"] for d in zilele],
        "vizitatori_pe_zi": [len(pe_zi[d]["vizitatori"]) for d in zilele],
        "pe_ora": pe_ora,
        "top": [{"id": i, "titlu": titluri[i], "n": n} for i, n in topl],
        "limbi": limbi,
        "total": {"povesti": sum(pe_ora), "intrebari": len(intrebari), "vizitatori": len(vizitatori),
                  "quizuri": len(quiz), "scor_mediu": round(100 * sum(quiz) / len(quiz)) if quiz else None,
                  "recunoasteri_fata": recunoscuti, "tururi": tururi},
        "intrebari_recente": intrebari[-15:][::-1],
    }


# ======================================================================
#  GIROSCOPUL telefonului de pe mașină (IP Webcam -> /sensors.json)
# ======================================================================
class Giro:
    def __init__(self):
        self.base, self.last_ts, self.yaw, self.rate, self.bias = "", 0, 0.0, 0.0, 0.0
        self.up = None; self.t_ok = 0.0; self.err = ""; self.calm = 0.0
        self.th = None

    def porneste(self, cam):
        u = urlparse(cam)
        base = f"{u.scheme or 'http'}://{u.netloc or u.path}"
        if base != self.base:
            self.base, self.last_ts = base, 0
        if not self.th:
            self.th = threading.Thread(target=self.bucla, daemon=True); self.th.start()

    def bucla(self):
        while True:
            try:
                url = f"{self.base}/sensors.json?sense=gyro,accel" + (f"&from={self.last_ts}" if self.last_ts else "")
                j = requests.get(url, timeout=2).json()
                acc = (j.get("accel") or {}).get("data") or []
                if acc:                                   # gravitația -> unde e „sus” (merge oricum ar fi montat telefonul)
                    a = np.mean([d[1][:3] for d in acc[-10:]], 0)
                    n = np.linalg.norm(a)
                    if 7 < n < 12:
                        a = a / n
                        self.up = a if self.up is None else self.up * 0.9 + a * 0.1
                        self.up /= np.linalg.norm(self.up)
                gy = (j.get("gyro") or {}).get("data") or []
                if gy and self.up is not None:
                    for ts, v in gy:
                        if ts <= self.last_ts:
                            continue
                        w = float(np.dot(v[:3], self.up))   # viteza de rotire în jurul verticalei (rad/s, + = spre stânga)
                        if self.last_ts:
                            dt = min(0.2, max(0.0, (ts - self.last_ts) / 1000))
                            if abs(w - self.bias) < 0.03:   # stă pe loc: învățăm deriva senzorului
                                self.calm += dt
                                if self.calm > 1.0:
                                    self.bias = self.bias * 0.98 + w * 0.02
                            else:
                                self.calm = 0.0
                            self.yaw += (w - self.bias) * dt
                        self.rate = w - self.bias
                        self.last_ts = ts
                    self.t_ok = time.time(); self.err = ""
                elif not gy and not acc:
                    self.err = "IP Webcam nu trimite senzori (activează-i din setări)"
                time.sleep(0.05)
            except Exception as e:
                self.err = str(e)[:120]
                time.sleep(1.0)


GIRO = Giro()


# ======================================================================
#  RECUNOAȘTERE FEȚE pentru profiluri (OpenCV YuNet + SFace, totul local)
# ======================================================================
FETE_FILE = os.path.join(DATA, "fete.json")
MODELE_DIR = os.path.join(DATA, "modele")


class Fete:
    PRAG = 0.38      # similaritate cosinus SFace (oficial ~0.363)

    def __init__(self):
        self.det = self.rec = None
        self.lock = threading.Lock()
        self.db = {}
        if os.path.exists(FETE_FILE):
            try:
                with open(FETE_FILE, encoding="utf-8") as f:
                    self.db = {k: [np.array(x, dtype=np.float32) for x in v] for k, v in json.load(f).items()}
            except Exception:
                self.db = {}

    @staticmethod
    def disponibil():
        try:
            import cv2
            return hasattr(cv2, "FaceDetectorYN") and all(
                os.path.exists(os.path.join(MODELE_DIR, f)) for f in ("yunet.onnx", "sface.onnx"))
        except Exception:
            return False

    def incarca(self):
        if self.det is None:
            import cv2
            self.det = cv2.FaceDetectorYN.create(os.path.join(MODELE_DIR, "yunet.onnx"), "", (320, 320), 0.8, 0.3, 5000)
            self.rec = cv2.FaceRecognizerSF.create(os.path.join(MODELE_DIR, "sface.onnx"), "")

    def fete(self, img):
        """Lista (fața, vector) pentru fețele din imagine, cea mai mare prima."""
        import cv2
        with self.lock:
            self.incarca()
            a = cv2.cvtColor(np.asarray(img.convert("RGB")), cv2.COLOR_RGB2BGR)
            h, w = a.shape[:2]
            self.det.setInputSize((w, h))
            _, f = self.det.detect(a)
            if f is None:
                return []
            f = sorted(f, key=lambda r: -r[2] * r[3])
            out = []
            for r in f[:4]:
                if r[2] < 50:                            # prea mică / departe
                    continue
                al = self.rec.alignCrop(a, r)
                v = self.rec.feature(al).flatten().astype(np.float32)
                out.append((r, v / (np.linalg.norm(v) + 1e-9)))
            return out

    def salveaza(self):
        os.makedirs(DATA, exist_ok=True)
        with open(FETE_FILE, "w", encoding="utf-8") as f:
            json.dump({k: [x.tolist() for x in v] for k, v in self.db.items()}, f)

    def invata(self, nume, cam):
        vec = []
        for _ in range(5):
            fs = self.fete(cadru_camera(cam))
            if fs:
                vec.append(fs[0][1])
            time.sleep(0.25)
        if len(vec) < 2:
            raise ValueError("Nu văd clar o față în fața camerei (apropie-te la ~1 m, cu fața spre telefon)")
        self.db[nume] = (self.db.get(nume, []) + vec)[-12:]
        self.salveaza()
        return len(vec)

    def cine(self, cam):
        fs = self.fete(cadru_camera(cam))
        if not fs:
            return None, 0.0, 0
        v = fs[0][1]; best, bs = None, 0.0
        for nume, lst in self.db.items():
            s = max(float(np.dot(v, x)) for x in lst)
            if s > bs:
                best, bs = nume, s
        return (best if bs >= self.PRAG else None), bs, len(fs)


FETE = Fete()


# ======================================================================
#  QUIZ la final de tur
# ======================================================================
def ollama_json(prompt, max_tokens=900):
    return _json_din(llm(prompt, None, max_tokens, 0.5, json_mode=True))


def quiz_rezerva(exs, limba):
    """Întrebări simple din fișele exponatelor (dacă LLM-ul nu răspunde)."""
    import random
    toate = list(BAZA.ex.values())
    out = []
    for ex in exs:
        for camp, intr in (("autor", ("Cine este autorul: „{t}”?", "Who made “{t}”?")),
                           ("muzeu", ("Unde se află „{t}”?", "Where is “{t}” kept?")),
                           ("data", ("Din ce perioadă este „{t}”?", "When is “{t}” from?"))):
            if not ex.get(camp):
                continue
            gres = list({e.get(camp) for e in random.sample(toate, min(60, len(toate)))
                         if e.get(camp) and e.get(camp) != ex[camp]})[:3]
            if len(gres) < 3:
                continue
            opt = gres + [ex[camp]]; random.shuffle(opt)
            out.append({"q": intr[0 if limba == "ro" else 1].format(t=ex.get("titlu", "")), "opt": opt,
                        "corect": opt.index(ex[camp]), "id": ex["id"]})
            break
    return out


def fa_quiz(ids, limba="ro", n=3):
    exs = [BAZA.ex[i] for i in ids if i in BAZA.ex][-8:]
    if not exs:
        raise ValueError("Încă nu ai văzut exponate cunoscute — fă întâi un tur")
    L = "română" if limba == "ro" else "English"
    fise = "\n\n".join(f"[{e['id']}]\n{fapte(e)[:700]}" for e in exs)
    prompt = (f"Ești ghid de muzeu. Pe baza fișelor de mai jos, scrie {n} întrebări de quiz cu câte 4 variante, "
              f"în limba {L}, pentru un vizitator care tocmai a văzut aceste exponate. Folosește DOAR informații din fișe, "
              "întrebări variate (autor, perioadă, loc, ce reprezintă), o singură variantă corectă, variante greșite plauzibile. "
              'Răspunde strict JSON: {"intrebari":[{"q":"...","opt":["a","b","c","d"],"corect":0,"id":"<id exponat>","explicatie":"o propoziție"}]}'
              f"\n\nFIȘE:\n{fise}")
    if stil_ales() == "copii":
        prompt += "\nQuizul e pentru COPII de 6-10 ani: întrebări foarte simple, cuvinte ușoare, variante scurte, explicație veselă."
    try:
        j = ollama_json(prompt)
        qs = []
        for x in j.get("intrebari", []):
            opt = [str(o)[:120] for o in x.get("opt", [])][:4]
            c = int(x.get("corect", -1))
            if len(opt) == 4 and 0 <= c < 4 and x.get("q"):
                qs.append({"q": str(x["q"])[:200], "opt": opt, "corect": c, "id": x.get("id"),
                           "explicatie": str(x.get("explicatie", ""))[:240]})
        if len(qs) >= 2:
            return qs[:n]
    except Exception as e:
        log("quiz LLM:", str(e)[:120])
    qs = quiz_rezerva(exs, limba)
    if not qs:
        raise ValueError("Nu am destule informații despre exponatele văzute pentru un quiz")
    return qs[:n]


# ======================================================================
#  TUR PERSONALIZAT („vreau 15 minute despre mănăstiri pictate”)
# ======================================================================
def _fara_diacritice(t):
    import unicodedata
    return "".join(c for c in unicodedata.normalize("NFD", (t or "").lower()) if unicodedata.category(c) != "Mn")


def clip_text(texte):
    import torch, open_clip
    BAZA.incarca_clip()
    if not hasattr(BAZA, "tok"):
        BAZA.tok = open_clip.get_tokenizer("ViT-B-32")
    with BAZA.lock, torch.no_grad():
        e = BAZA.model.encode_text(BAZA.tok(texte).to(BAZA.dev))
        e = e / e.norm(dim=-1, keepdim=True)
    return e.cpu().numpy().astype("float32")


def tur_personalizat(cerere, minute=None, limba="ro"):
    m = re.search(r"(\d+)\s*(?:de\s*)?min", cerere or "")
    minute = int(minute or (m.group(1) if m else 10))
    n = max(3, min(12, round(minute / 2.5)))
    subiect, en, cuv = cerere, cerere, []
    try:                                                   # LLM: subiectul, în engleză pentru CLIP + cuvinte cheie
        j = ollama_json("Extrage din cererea unui vizitator de muzeu subiectul turului. Răspunde strict JSON: "
                        '{"subiect":"subiectul scurt, în limba cererii","en":"subiectul tradus în engleză, descriptiv, pentru căutare de imagini",'
                        '"cuvinte":["3-8 cuvinte cheie în română și engleză, fără diacritice"]}\nCerere: ' + cerere, 200)
        subiect, en = j.get("subiect") or cerere, j.get("en") or cerere
        cuv = [_fara_diacritice(c) for c in j.get("cuvinte", []) if isinstance(c, str)]
    except Exception as e:
        log("tur LLM:", str(e)[:100])
    cuv += [w for w in _fara_diacritice(re.sub(r"\d+\s*(de\s*)?minute?", "", cerere)).split()
            if len(w) > 3 and w not in ("vreau", "despre", "turul", "tur", "minute", "fa-mi", "pregateste", "show", "about", "want")]
    radacini = {c[:max(4, len(c) - 3)] for c in set(cuv) if len(c) >= 4}   # „mănăstiri” -> „manast”, „pictate” -> „pict”
    ids = list(BAZA.ex.keys())
    scor = np.zeros(len(ids), dtype=np.float32)
    if BAZA.emb is not None and len(BAZA.ids):
        try:
            t = clip_text([f"a photo of {en}"])[0]
            sim = BAZA.emb @ t
            poz = {e: i for i, e in enumerate(BAZA.ids)}
            for k, e in enumerate(ids):
                if e in poz:
                    scor[k] += float(sim[poz[e]]) * 4
        except Exception as e:
            log("tur CLIP:", str(e)[:100])
    for k, e in enumerate(ids):
        ex = BAZA.ex[e]
        text = _fara_diacritice(" ".join(str(ex.get(c, "")) for c in ("titlu", "descriere", "etichete", "clasificare", "loc", "muzeu", "regiune", "tip3d", "autor")))
        scor[k] += 0.25 * sum(1 for c in radacini if c in text)
    ordine = np.argsort(-scor)[:n]
    alese = [BAZA.ex[ids[i]] for i in ordine if scor[i] > 0]
    if not alese:
        raise ValueError("Nu am găsit exponate potrivite pentru: " + cerere)
    camp = ("id", "titlu", "autor", "data", "muzeu", "tip3d", "regiune")
    return {"subiect": subiect, "minute": minute,
            "exponate": [{c: e.get(c, "") for c in camp} for e in alese]}


MUZ_EXT = (".mp3", ".ogg", ".oga", ".opus", ".m4a", ".wav", ".flac", ".webm")


# ======================================================================
#  MOD COPII, POZĂ SUVENIR, BOXA TELEFONULUI DE PE MAȘINĂ, FIȘĂ PENTRU COD QR
# ======================================================================
MOD_COPII = {"on": False}
PENTRU_COPII = ("\nATENȚIE: vorbești cu copii de 6-10 ani. Folosește cuvinte simple și propoziții scurte, "
                "o comparație cu ceva din viața lor (jucării, animale, bunici, școală), un ton vesel și jucăuș, "
                "și încheie cu o întrebare scurtă pentru ei (de ex. „Voi ce culoare vedeți aici?”). "
                "Fără cuvinte grele, fără date complicate; păstrează doar ce e adevărat.")

SUV_DIR = os.path.join(DATA, "suvenir")


def _font(px, bold=True):
    from PIL import ImageFont
    for f in (["arialbd.ttf", "segoeuib.ttf", "DejaVuSans-Bold.ttf"] if bold else ["arial.ttf", "segoeui.ttf", "DejaVuSans.ttf"]):
        for d in ("C:\\Windows\\Fonts", "/usr/share/fonts/truetype/dejavu", ""):
            try:
                return ImageFont.truetype(os.path.join(d, f) if d else f, px)
            except Exception:
                pass
    try:
        return ImageFont.load_default(px)
    except Exception:
        return ImageFont.load_default()


def _mecu(dr, cx, cy, r):
    """Fața lui Mecu (simplificată) – aceeași idee ca mascota din pagină."""
    dr.rounded_rectangle([cx - r, cy - r * 0.8, cx + r, cy + r * 0.8], radius=int(r * 0.35), fill="#263a6e", outline="#ffffff", width=max(2, r // 14))
    dr.line([cx, cy - r * 0.8, cx, cy - r * 1.15], fill="#ffffff", width=max(2, r // 12))
    dr.ellipse([cx - r * 0.12, cy - r * 1.3, cx + r * 0.12, cy - r * 1.06], fill="#a8222f")
    for sx in (-1, 1):
        ex = cx + sx * r * 0.42
        dr.ellipse([ex - r * 0.2, cy - r * 0.35, ex + r * 0.2, cy + r * 0.05], fill="#ffffff")
        dr.ellipse([ex - r * 0.09, cy - r * 0.24, ex + r * 0.09, cy - r * 0.06], fill="#101830")
    dr.arc([cx - r * 0.4, cy - r * 0.15, cx + r * 0.4, cy + r * 0.55], 20, 160, fill="#ffffff", width=max(2, r // 10))


def poza_suvenir(cam, titlu="", nume="", copii=False, blit=False):
    from PIL import ImageDraw
    u = urlparse(cam or "")
    if not cam:
        raise ValueError("Camera nu e setată în pagină")
    base = f"{u.scheme or 'http'}://{u.netloc or u.path}"
    img = None
    try:
        if blit:
            try:
                requests.get(base + "/enabletorch", timeout=3); time.sleep(0.5)
            except Exception:
                pass
        try:
            r = requests.get(base + "/photo.jpg", timeout=12)      # rezoluție maximă
            r.raise_for_status(); img = Image.open(BytesIO(r.content)).convert("RGB")
        except Exception:
            img = cadru_camera(cam)
    finally:
        if blit:
            try:
                requests.get(base + "/disabletorch", timeout=3)
            except Exception:
                pass
    img.thumbnail((1600, 1600))
    W, Hh = img.size
    m = max(16, W // 40)                    # ramă
    jos = max(110, Hh // 5)                 # banda de jos
    cul = "#e8590c" if copii else "#263a6e"
    out = Image.new("RGB", (W + 2 * m, Hh + m + jos), cul)
    out.paste(img, (m, m))
    dr = ImageDraw.Draw(out)
    dr.rectangle([0, Hh + m, out.width, Hh + m + 6], fill="#a8222f")
    r = int(jos * 0.3)
    _mecu(dr, m + r + 6, Hh + m + jos // 2 + r // 6, r)
    x = m + 2 * r + 30
    t1 = ("Am vizitat muzeul cu Mecu!" if not nume else f"{nume} a vizitat muzeul cu Mecu!")
    dr.text((x, Hh + m + jos * 0.18), t1, font=_font(int(jos * 0.26)), fill="#ffffff")
    t2 = " · ".join(s for s in [titlu[:60], time.strftime("%d.%m.%Y")] if s)
    dr.text((x, Hh + m + jos * 0.56), t2, font=_font(int(jos * 0.17), False), fill="#e8ecf6")
    if copii:                                # steluțe pe ramă
        import random
        rnd = random.Random(len(t1))
        for _ in range(14):
            sx, sy = rnd.randint(0, out.width), rnd.choice([rnd.randint(0, m), rnd.randint(Hh + m - 4, Hh + m)])
            R_, r_ = m // 2 + 6, (m // 2 + 6) * 0.45
            import math
            pts = [(sx + (R_ if i % 2 == 0 else r_) * math.sin(i * math.pi / 5), sy - (R_ if i % 2 == 0 else r_) * math.cos(i * math.pi / 5)) for i in range(10)]
            dr.polygon(pts, fill=rnd.choice(["#ffffff", "#ffd43b", "#263a6e"]))
    os.makedirs(SUV_DIR, exist_ok=True)
    fis = time.strftime("%Y%m%d_%H%M%S") + ".jpg"
    out.save(os.path.join(SUV_DIR, fis), "JPEG", quality=90)
    stat("suvenir", titlu=titlu, user=nume_valid(nume))
    return fis


class Boxa:
    """Telefonul de pe mașină deschide /boxa în Chrome și redă claxonul, vocea lui Mecu și mesajele vocale."""
    def __init__(self):
        self.cond = threading.Condition()
        self.ev = []           # (id, dict)
        self.id = 0
        self.vazut = 0.0
        self.vorbeste = False
        self.audio = {}        # id -> (bytes, mime)

    def trimite(self, **e):
        with self.cond:
            self.id += 1
            e["id"] = self.id
            self.ev = (self.ev + [e])[-30:]
            self.cond.notify_all()
            return self.id

    def asteapta(self, dupa, sec=20):
        self.vazut = time.time()
        with self.cond:
            if dupa > self.id:          # serverul a fost repornit
                dupa = 0 if not self.ev else self.ev[0]["id"] - 1
            if dupa < 0:                # prima conectare: doar aflăm unde suntem
                return [], self.id
            if dupa < self.id - 30:
                dupa = self.id - 30
            self.cond.wait_for(lambda: self.id > dupa, timeout=sec)
            self.vazut = time.time()
            return [e for e in self.ev if e["id"] > dupa], self.id

    def conectat(self):
        return time.time() - self.vazut < 25

    def pune_audio(self, b, mime):
        k = str(self.id + 1) + "_" + str(int(time.time() * 1000) % 100000)
        self.audio[k] = (b, mime)
        for old in list(self.audio)[:-6]:
            self.audio.pop(old, None)
        return k


BOXA = Boxa()


def pagina_fisa(eid, limba="ro"):
    import html as H_
    ex = BAZA.ex.get(eid)
    if not ex:
        return None
    text = CACHE.get((eid, limba)) or CACHE.get((eid, limba, stil_ales())) or ex.get("descriere", "") or fapte(ex)
    rand = lambda n, k: f"<tr><th>{n}</th><td>{H_.escape(str(ex[k]))}</td></tr>" if ex.get(k) else ""
    return f"""<!doctype html><html lang="ro"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{H_.escape(ex.get('titlu', 'Exponat'))}</title><style>
body{{margin:0;font-family:system-ui,Segoe UI,Arial;background:#f4f5f9;color:#1a2240}}
header{{background:#263a6e;color:#fff;padding:14px 18px;border-bottom:4px solid #a8222f;font-weight:700}}
main{{max-width:720px;margin:auto;padding:16px}}img{{width:100%;border-radius:12px;background:#ddd}}
h1{{font-family:Georgia,serif;color:#263a6e;font-size:26px;margin:14px 0 6px}}p{{line-height:1.6;font-size:17px}}
table{{border-collapse:collapse;width:100%;font-size:14px}}th{{text-align:left;color:#5a6488;padding:6px 10px 6px 0;width:34%;vertical-align:top}}td{{padding:6px 0}}
tr+tr{{border-top:1px solid #dde1ec}}button{{background:#a8222f;color:#fff;border:0;border-radius:10px;padding:12px 16px;font-size:16px;font-weight:700}}
</style></head><body><header>🤖 Mecu · ghidul muzeului</header><main>
<img src="/img/{H_.escape(eid)}.jpg" onerror="this.style.display='none'" alt="">
<h1>{H_.escape(ex.get('titlu', ''))}</h1>
<button onclick="(a=>{{a.src='/tts?lang={limba}&text='+encodeURIComponent(document.getElementById('t').textContent.slice(0,590));a.play()}})(window.__a||(window.__a=new Audio()))">🔊 Ascultă</button>
<p id="t">{H_.escape(text)}</p>
<table>{rand('Autor', 'autor')}{rand('Datare', 'data')}{rand('Material', 'material')}{rand('Loc', 'loc')}{rand('Muzeu', 'muzeu')}</table>
</main></body></html>"""


# ======================================================================
#  PERSONALITĂȚI, MEMORIE PE PROFIL, TRADUCERE LIVE, CĂUTARE, COMPARAȚII, TRASEE, MOD OFFLINE
# ======================================================================
STIL_FILE = os.path.join(DATA, "stil.txt")
STILURI = {
    "serios": "\nSTIL: ești un ghid de muzeu serios și elegant: precis, ton cald dar academic, fără glume și fără exclamații.",
    "amuzant": "\nSTIL: ești un povestitor amuzant: umor fin, o comparație haioasă sau o glumă scurtă, energie bună; "
               "informațiile rămân corecte, nu inventa nimic ca să fie amuzant.",
    "bunic": "\nSTIL: ești „bunicul care povestește”: vorbești ca un bunic blând de la țară, la gura sobei, cu expresii ca "
             "„dragul meu”, „ia ascultă”, „pe vremuri”, „uite, de-aia îți spun”; ritm de poveste, propoziții simple; "
             "informațiile rămân corecte, nu inventa întâmplări.",
    "copii": PENTRU_COPII,
}


def stil_ales():
    if MOD_COPII["on"]:
        return "copii"
    try:
        with open(STIL_FILE, encoding="utf-8") as f:
            v = f.read().strip()
        return v if v in STILURI else "serios"
    except Exception:
        return "serios"


# ---------------- mod offline ----------------
OFFLINE_FILE = os.path.join(DATA, "offline.txt")
LIB_DIR = os.path.join(ROOT, "web", "lib")
MP = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14"
LIBURI = {   # fișier local -> sursă
    "three.module.js": "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js",
    "mp/vision_bundle.mjs": MP + "/vision_bundle.mjs",
    "mp/wasm/vision_wasm_internal.js": MP + "/wasm/vision_wasm_internal.js",
    "mp/wasm/vision_wasm_internal.wasm": MP + "/wasm/vision_wasm_internal.wasm",
    "mp/wasm/vision_wasm_nosimd_internal.js": MP + "/wasm/vision_wasm_nosimd_internal.js",
    "mp/wasm/vision_wasm_nosimd_internal.wasm": MP + "/wasm/vision_wasm_nosimd_internal.wasm",
    "mp/face_landmarker.task": "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
    "chart.umd.min.js": "https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.min.js",
}
OFF_PROGRES = {"ruleaza": False, "mesaj": ""}


def offline_on():
    return os.path.exists(OFFLINE_FILE)


def seteaza_offline(on):
    if on:
        os.makedirs(DATA, exist_ok=True)
        open(OFFLINE_FILE, "w").write("1")
        for k in ("HF_HUB_OFFLINE", "TRANSFORMERS_OFFLINE"):
            os.environ[k] = "1"
    else:
        try:
            os.remove(OFFLINE_FILE)
        except Exception:
            pass
        for k in ("HF_HUB_OFFLINE", "TRANSFORMERS_OFFLINE"):
            os.environ.pop(k, None)
    _TTS_CACHE.clear()


def lib_local(nume):
    return os.path.isfile(os.path.join(LIB_DIR, nume))


def rescrie_cdn(fis, b):
    """Dacă bibliotecile sunt descărcate local, paginile le iau de pe PC (merge fără internet)."""
    t = b.decode("utf-8")
    if fis == "ar.js" and lib_local("three.module.js"):
        t = t.replace(LIBURI["three.module.js"], "/lib/three.module.js")
    if fis == "ochi.js" and lib_local("mp/vision_bundle.mjs") and lib_local("mp/face_landmarker.task"):
        t = t.replace(f"'{MP}/vision_bundle.mjs'", "'/lib/mp/vision_bundle.mjs'")
        t = t.replace(f"'{MP}/wasm'", "new URL('/lib/mp/wasm', import.meta.url).href")
        t = t.replace("'" + LIBURI["mp/face_landmarker.task"] + "'", "new URL('/lib/mp/face_landmarker.task', import.meta.url).href")
    if fis == "stat.html" and lib_local("chart.umd.min.js"):
        t = t.replace(LIBURI["chart.umd.min.js"], "/lib/chart.umd.min.js")
    return t.encode("utf-8")


def descarca_offline():
    OFF_PROGRES["ruleaza"] = True
    try:
        for i, (loc, url) in enumerate(LIBURI.items()):
            OFF_PROGRES["mesaj"] = f"Descarc {loc} ({i + 1}/{len(LIBURI)})…"
            p = os.path.join(LIB_DIR, loc)
            if os.path.isfile(p) and os.path.getsize(p) > 1000:
                continue
            os.makedirs(os.path.dirname(p), exist_ok=True)
            r = requests.get(url, timeout=120); r.raise_for_status()
            with open(p + ".tmp", "wb") as f:
                f.write(r.content)
            os.replace(p + ".tmp", p)
        if stt_disponibil():
            OFF_PROGRES["mesaj"] = "Pregătesc recunoașterea vocii (Whisper)…"
            from faster_whisper import WhisperModel
            with _STT_LOCK:
                if "m" not in _STT:
                    _STT["m"] = WhisperModel(STT_MODEL, device="cpu", compute_type="int8")
        OFF_PROGRES["mesaj"] = "✓ Gata: tot ce trebuie e pe PC."
        log("Offline: fisiere descarcate")
    except Exception as e:
        OFF_PROGRES["mesaj"] = "✗ " + str(e)[:150]
        log("offline:", e)
    finally:
        OFF_PROGRES["ruleaza"] = False


def stare_offline():
    try:
        requests.get(OLLAMA_URL + "/api/tags", timeout=2); oll = True
    except Exception:
        oll = False
    piper = os.path.isdir(VOCI_DIR) and any(f.endswith(".onnx") for f in os.listdir(VOCI_DIR))
    hf = os.path.join(os.path.expanduser("~"), ".cache", "huggingface", "hub")
    whisper = ("m" in _STT) or (os.path.isdir(hf) and any("faster-whisper-" + STT_MODEL in d for d in os.listdir(hf)))
    return {"offline": offline_on(), "ruleaza": OFF_PROGRES["ruleaza"], "mesaj": OFF_PROGRES["mesaj"],
            "verificari": [
                {"nume": "Creierul (Ollama + " + MODEL + ")", "ok": oll},
                {"nume": "Vocea offline (Piper)", "ok": piper},
                {"nume": "Microfonul (Whisper " + STT_MODEL + ")", "ok": bool(whisper)},
                {"nume": "Galeria 3D (three.js local)", "ok": lib_local("three.module.js")},
                {"nume": "Controlul din ochi (MediaPipe local)", "ok": lib_local("mp/face_landmarker.task") and lib_local("mp/wasm/vision_wasm_internal.wasm")},
                {"nume": "Statistici (Chart.js local)", "ok": lib_local("chart.umd.min.js")},
            ]}


# ---------------- traducere live ----------------
LIMBI_TRAD = {"ro": "română", "en": "engleză", "fr": "franceză", "de": "germană", "it": "italiană", "es": "spaniolă",
              "pt": "portugheză", "uk": "ucraineană", "ru": "rusă", "hu": "maghiară", "pl": "poloneză", "tr": "turcă",
              "nl": "olandeză", "zh": "chineză", "ja": "japoneză"}
EDGE_VOCI.update({"fr": "fr-FR-HenriNeural", "de": "de-DE-ConradNeural", "it": "it-IT-DiegoNeural", "es": "es-ES-AlvaroNeural",
                  "pt": "pt-PT-DuarteNeural", "uk": "uk-UA-OstapNeural", "ru": "ru-RU-DmitryNeural", "hu": "hu-HU-TamasNeural",
                  "pl": "pl-PL-MarekNeural", "tr": "tr-TR-AhmetNeural", "nl": "nl-NL-MaartenNeural", "zh": "zh-CN-YunxiNeural",
                  "ja": "ja-JP-KeitaNeural"})


def voce_pentru(lang):
    return lang in ("ro", "en") or (edge_disponibil() and not offline_on() and lang in EDGE_VOCI)


def traduce(text, spre, din=None):
    if not text.strip() or din == spre:
        return text
    sursa = f" din {LIMBI_TRAD.get(din, din)}" if din else ""
    t = llm(f"Traduce textul de mai jos{sursa} în {LIMBI_TRAD.get(spre, spre)}. Păstrează sensul și tonul, "
            f"traduce firesc, ca un interpret. Răspunde DOAR cu traducerea, fără ghilimele și fără explicații.\n\nTEXT:\n{text}",
            None, 600, 0.1, timeout=120)
    return curata_text(t).strip('"„”')


def stt_auto(audio_bytes, lang=None):
    """Ca stt_text, dar cu orice limbă (sau detectare automată). Întoarce (text, limba)."""
    import tempfile
    from faster_whisper import WhisperModel
    import av
    if not getattr(av, "_ghid_patch", False):
        _o = av.open
        av.open = lambda *a, **k: _o(*a, **{x: y for x, y in k.items() if x != "metadata_errors"})
        av._ghid_patch = True
    with _STT_LOCK:
        if "m" not in _STT:
            _STT["m"] = WhisperModel(STT_MODEL, device="cpu", compute_type="int8")
        f = tempfile.NamedTemporaryFile(delete=False, suffix=".webm")
        try:
            f.write(audio_bytes); f.close()
            segs, info = _STT["m"].transcribe(f.name, language=lang or None, beam_size=1, vad_filter=True)
            return " ".join(sg.text.strip() for sg in segs).strip(), (lang or info.language)
        finally:
            try:
                os.remove(f.name)
            except Exception:
                pass


# ---------------- căutare în bază + comparații ----------------
def cauta_baza(cerere, n=8):
    cuv = [w for w in _fara_diacritice(cerere).split() if len(w) > 2 and w not in
           ("caut", "cauta", "gaseste", "arata", "vreau", "despre", "exponate", "exponatul", "exponat", "unde", "este", "sunt", "care", "the", "show", "find")]
    def rad(c):                                   # „vasul” -> „vas”, „icoanele” -> „icoan”, „mănăstirilor” -> „manastir”
        for suf in ("urilor", "ilor", "elor", "ului", "urile", "ele", "ul", "le", "ii", "ei", "lor", "a", "e", "i", "u"):
            if c.endswith(suf) and len(c) - len(suf) >= 3:
                return c[:-len(suf)]
        return c
    radacini = {rad(c) for c in cuv}
    ids = list(BAZA.ex.keys())
    if not ids:
        raise ValueError("Baza de exponate e goală")
    scor = np.zeros(len(ids), dtype=np.float32)
    for k, e in enumerate(ids):
        ex = BAZA.ex[e]
        tit = _fara_diacritice(" ".join(str(ex.get(c, "")) for c in ("titlu", "autor")))
        rest = _fara_diacritice(" ".join(str(ex.get(c, "")) for c in ("descriere", "etichete", "clasificare", "loc", "muzeu", "regiune", "tip3d", "data", "material", "cultura")))
        scor[k] += sum(1.0 if c in tit else (0.4 if c in rest else 0) for c in radacini)
    if BAZA.emb is not None and len(BAZA.ids) and len(cerere) > 2:
        try:
            en = cerere if re.fullmatch(r"[A-Za-z0-9 ,.'-]+", cerere) else traduce(cerere, "en", "ro")
            sim = BAZA.emb @ clip_text([f"a photo of {en}"])[0]
            poz = {e: i for i, e in enumerate(BAZA.ids)}
            for k, e in enumerate(ids):
                if e in poz:
                    scor[k] += max(0.0, float(sim[poz[e]]) - 0.18) * 12
        except Exception as e:
            log("cautare CLIP:", str(e)[:100])
    ordine = [i for i in np.argsort(-scor)[:n] if scor[i] > 0.3]
    return [dict(info_scurt(BAZA.ex[ids[i]], float(scor[i])), tip3d=BAZA.ex[ids[i]].get("tip3d", "")) for i in ordine]


def compara(a, b, limba="ro"):
    ea, eb = BAZA.ex[a], BAZA.ex[b]
    L = LIMBI.get(limba, LIMBI["ro"])
    return ollama(f"Ești ghid de muzeu. Compară, în limba {L['nume']}, cele două exponate de mai jos, pentru a fi spus cu voce tare: "
                  f"ce au în comun, prin ce diferă (epocă, loc, material, tehnică, ce reprezintă, autor) și un detaliu interesant "
                  f"de urmărit când le privești. 5-7 propoziții, firesc, fără liste. Folosește DOAR informațiile din fișe; dacă "
                  f"o informație lipsește, nu o inventa.\n\nEXPONATUL 1:\n{fapte(ea)[:1200]}\n\nEXPONATUL 2:\n{fapte(eb)[:1200]}",
                  max_tokens=420)


# ---------------- trasee înregistrate ----------------
TRASEE_FILE = os.path.join(DATA, "trasee.json")
TRASEE_LOCK = threading.Lock()


def trasee_load():
    try:
        with open(TRASEE_FILE, encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return {}


def trasee_save(t):
    os.makedirs(DATA, exist_ok=True)
    with open(TRASEE_FILE + ".tmp", "w", encoding="utf-8") as f:
        json.dump(t, f, ensure_ascii=False)
    os.replace(TRASEE_FILE + ".tmp", TRASEE_FILE)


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

    def _send_audio(self, path):
        """Trimite un fișier audio cu suport pentru Range (ca browserul să-l poată derula/relua)."""
        size = os.path.getsize(path)
        ext = path.rsplit(".", 1)[-1].lower()
        ctype = {"mp3": "audio/mpeg", "ogg": "audio/ogg", "oga": "audio/ogg", "opus": "audio/ogg",
                 "m4a": "audio/mp4", "wav": "audio/wav", "flac": "audio/flac", "webm": "audio/webm"}.get(ext, "application/octet-stream")
        start, end = 0, size - 1
        rng = self.headers.get("Range", "")
        m = re.match(r"bytes=(\d*)-(\d*)", rng)
        if m and (m.group(1) or m.group(2)):
            if m.group(1):
                start = int(m.group(1)); end = int(m.group(2)) if m.group(2) else size - 1
            else:
                start = max(0, size - int(m.group(2)))
            end = min(end, size - 1)
        n = end - start + 1
        self.send_response(206 if m else 200)
        self.send_header("Content-Type", ctype)
        self.send_header("Accept-Ranges", "bytes")
        if m:
            self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        self.send_header("Content-Length", str(n))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Cache-Control", "max-age=86400")
        self.end_headers()
        try:
            with open(path, "rb") as f:
                f.seek(start)
                while n > 0:
                    b = f.read(min(65536, n))
                    if not b:
                        break
                    self.wfile.write(b); n -= len(b)
        except (BrokenPipeError, ConnectionResetError):
            pass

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
            if u.path == "/api_llm":                   # salvează cheia (prin POST, ca să nu apară în adrese/jurnale)
                j = json.loads(body.decode("utf-8") or "{}")
                c = api_cfg()
                if j.get("furnizor") in FURNIZORI:
                    c["furnizor"] = j["furnizor"]
                for k in ("model", "url"):
                    if k in j:
                        c[k] = str(j[k]).strip()[:200]
                if j.get("cheie"):
                    c["cheie"] = str(j["cheie"]).strip()[:300]
                if j.get("sterge"):
                    c = {"furnizor": c.get("furnizor", "groq")}
                if "on" in j:
                    c["on"] = bool(j["on"])
                os.makedirs(DATA, exist_ok=True)
                with open(API_FILE, "w", encoding="utf-8") as f:
                    json.dump(c, f)
                log("Cheie API salvata:", c.get("furnizor"), c.get("model"), "pornita" if c.get("on") else "oprita")
                return self._send(200, {"ok": True, "activ": api_activ()})
            if u.path == "/traduce":                  # traducere live: audio -> text -> traducere
                if not stt_disponibil():
                    return self._send(501, {"eroare": "Microfonul nu e instalat pe PC (ruleaza 5_microfon.bat)"})
                vorbitor = q.get("vorbeste")            # cod limbă sau „auto”
                tinta = q.get("tinta", "en")
                t0 = time.time()
                text, din = stt_auto(body, None if vorbitor in (None, "", "auto") else vorbitor)
                if not text:
                    return self._send(200, {"text": "", "traducere": ""})
                spre = tinta if din == "ro" else "ro"
                if spre == din:
                    spre = "en" if din != "en" else "ro"
                tr = traduce(text, spre, din)
                log(f"Traducere {din}->{spre} ({round(time.time() - t0, 1)} s): {text} => {tr}")
                stat("traducere", din=din, spre=spre)
                return self._send(200, {"text": text, "din": din, "spre": spre, "traducere": tr, "voce": voce_pentru(spre)})
            if u.path == "/traseu":
                j = json.loads(body.decode("utf-8") or "{}")
                nume = re.sub(r"[^\w ăâîșțĂÂÎȘȚ-]", "", str(j.get("nume", "")))[:40].strip()
                if not nume or not isinstance(j.get("seg"), list) or not j["seg"]:
                    return self._send(400, {"eroare": "traseu gol sau fără nume"})
                with TRASEE_LOCK:
                    T_ = trasee_load()
                    T_[nume] = {"seg": j["seg"][:5000], "puncte": j.get("puncte", [])[:100], "durata": j.get("durata", 0),
                                "creat": time.strftime("%Y-%m-%d %H:%M")}
                    trasee_save(T_)
                log("Traseu salvat:", nume, len(j["seg"]), "segmente")
                return self._send(200, {"ok": True, "nume": nume})
            if u.path == "/boxa/audio":                # mesaj vocal (stație) -> redat pe telefonul mașinii
                k = BOXA.pune_audio(body, self.headers.get("Content-Type", "audio/webm").split(";")[0])
                return self._send(200, {"ok": True, "id": BOXA.trimite(tip="audio", k=k), "conectat": BOXA.conectat()})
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
                user = nume_valid(j.get("user"))
                mem = None
                if user:
                    with PROF_LOCK:
                        pr = prof_load().get(user)
                    if pr and pr.get("memorie", True):
                        recente = {str(h.get("q", "")) for h in (j.get("ist") or [])}
                        mem = {"nume": user,
                               "conv": [h for h in pr.get("intrebari", []) if h.get("q") not in recente][-6:],
                               "vazute": [h.get("titlu") for h in pr.get("istoric", []) if h.get("titlu")][-8:],
                               "favorite": [BAZA.ex[f].get("titlu") for f in pr.get("favorite", []) if f in BAZA.ex][-5:]}
                a = raspunde(intrebare, limba, eid, j.get("ist"), img, mem)
                log(f"Intrebare: {intrebare} -> ({round(time.time() - t0, 1)} s)")
                stat("intrebare", q=intrebare[:160], id=eid, user=user, lang=limba)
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
                                        "prag": PRAG_RECUNOASTERE, "prag_sigur": PRAG_SIGUR, "tts": tts_disponibil(), "stt": stt_disponibil(), "api": api_activ()})
            if u.path == "/obstacole":
                if not Adancime.disponibil():
                    return self._send(501, {"eroare": "Detectarea obstacolelor nu e instalata (ruleaza 9_obstacole_ar.bat)"})
                try:
                    imgs = []
                    for i in range(int(q.get("cadre", 3))):      # 3 cadre la rând (mașina stă pe loc)
                        imgs.append(cadru_camera(q.get("cam", "")))
                    r = ADANC.harta(imgs, float(q.get("hfov", 66)), float(q.get("h", 0.18)),
                                    cu_harta=q.get("adancime") == "1")
                    log(f"Obstacole: {len(r['obstacole'])} celule ocupate, {len(r['liber'])} libere"
                        + (f" (podea gasita, scara x{r['scara']})" if r.get("podea") else " (podeaua nu se vede)"))
                    return self._send(200, r)
                except Exception as e:
                    log(f"Obstacole: EROARE {type(e).__name__}: {str(e)[:150]}")
                    return self._send(500, {"eroare": str(e)[:200]})
            if u.path in ("/calib/ref", "/calib/sim"):     # auto-calibrare: cât de asemănătoare e imaginea cu cea de start
                try:
                    g = cadru_camera(q.get("cam", "")).convert("L").resize((80, 60))
                    a = np.asarray(g, dtype=np.float64); a -= a.mean(); a /= (a.std() + 1e-6)
                    if u.path == "/calib/ref":
                        H.calib_ref = a
                        return self._send(200, {"ok": True})
                    ref = getattr(H, "calib_ref", None)
                    if ref is None:
                        return self._send(400, {"eroare": "lipseste imaginea de referinta"})
                    return self._send(200, {"sim": round(float((a * ref).mean()), 4)})
                except Exception as e:
                    return self._send(500, {"eroare": str(e)[:200]})
            # ---------- giroscop ----------
            if u.path == "/giro":
                if q.get("cam"):
                    GIRO.porneste(q["cam"])
                ok = time.time() - GIRO.t_ok < 1.0
                return self._send(200, {"ok": ok, "yaw": round(GIRO.yaw, 4), "rate": round(GIRO.rate, 3),
                                        "eroare": "" if ok else (GIRO.err or "astept date de la telefon")})
            # ---------- fețe ----------
            if u.path.startswith("/fata/"):
                if not Fete.disponibil():
                    return self._send(501, {"eroare": "Recunoașterea fețelor nu e instalată (rulează 11_fete_quiz_statistici.bat)"})
                if u.path == "/fata/lista":
                    return self._send(200, {"fete": {k: len(v) for k, v in FETE.db.items()}})
                if u.path == "/fata/sterge":
                    FETE.db.pop(nume_valid(q.get("nume")), None); FETE.salveaza()
                    return self._send(200, {"ok": True})
                if u.path == "/fata/invata":
                    nume = nume_valid(q.get("nume"))
                    if not nume:
                        return self._send(400, {"eroare": "alege întâi un profil"})
                    try:
                        k = FETE.invata(nume, q.get("cam", ""))
                    except ValueError as e:
                        return self._send(422, {"eroare": str(e)})
                    log(f"Fata invatata pentru profilul {nume} ({k} imagini)")
                    return self._send(200, {"ok": True, "imagini": k})
                if u.path == "/fata/cine":
                    nume, sc, n = FETE.cine(q.get("cam", ""))
                    if nume and q.get("log") == "1":
                        stat("fata", user=nume)
                    return self._send(200, {"nume": nume, "scor": round(sc, 3), "fete": n})
            # ---------- quiz ----------
            if u.path == "/quiz":
                ids = [i for i in (q.get("ids") or "").split(",") if i]
                user = nume_valid(q.get("user"))
                if not ids and user:
                    with PROF_LOCK:
                        P = prof_load()
                    ids = list(dict.fromkeys(h["id"] for h in P.get(user, {}).get("istoric", [])[-12:] if h.get("id")))
                try:
                    qs = fa_quiz(ids, "en" if q.get("lang") == "en" else "ro", int(q.get("n", 3)))
                except ValueError as e:
                    return self._send(422, {"eroare": str(e)})
                return self._send(200, {"intrebari": qs})
            if u.path == "/comanda":
                try:
                    return self._send(200, interpreteaza_miscare(q.get("text", "")[:200]))
                except Exception as e:
                    return self._send(200, {"miscare": False, "eroare": str(e)[:100]})
            if u.path == "/quiz/scor":
                stat("quiz", user=nume_valid(q.get("user")), scor=int(q.get("scor", 0)), total=int(q.get("total", 0)))
                return self._send(200, {"ok": True})
            # ---------- tur personalizat ----------
            if u.path == "/tur":
                try:
                    r = tur_personalizat(q.get("cerere", ""), q.get("minute"), q.get("lang", "ro"))
                except ValueError as e:
                    return self._send(422, {"eroare": str(e)})
                stat("tur", fel="personalizat", user=nume_valid(q.get("user")), subiect=r["subiect"], n=len(r["exponate"]))
                log(f"Tur personalizat: {r['subiect']} ({len(r['exponate'])} exponate)")
                return self._send(200, r)
            if u.path == "/stat/tur":
                stat("tur", fel=q.get("fel", "automat"), user=nume_valid(q.get("user")))
                return self._send(200, {"ok": True})
            # ---------- statistici ----------
            if u.path == "/statistici":
                return self._send(200, statistici(int(q.get("zile", 30))))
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
            if u.path == "/muzica":
                d = os.path.join(ROOT, "muzica")
                fis = sorted(f for f in (os.listdir(d) if os.path.isdir(d) else [])
                             if f.lower().endswith(MUZ_EXT))
                return self._send(200, {"piese": fis})
            if u.path.startswith("/muzica/"):
                nume = os.path.basename(unquote(u.path[8:]))
                path = os.path.join(ROOT, "muzica", nume)
                if not (nume.lower().endswith(MUZ_EXT) and os.path.isfile(path)):
                    return self._send(404, {"eroare": "piesa inexistenta"})
                return self._send_audio(path)
            if u.path in ("/ar.js", "/nav.js", "/extra.js", "/ochi.js", "/distractie.js", "/qr.js", "/unelte.js", "/despre.js", "/stat"):
                fis = "stat.html" if u.path == "/stat" else u.path[1:]
                with open(os.path.join(ROOT, "web", fis), "rb") as f:
                    b = rescrie_cdn(fis, f.read())
                self.send_response(200)
                self.send_header("Content-Type", "text/html; charset=utf-8" if fis.endswith(".html") else "text/javascript; charset=utf-8")
                self.send_header("Access-Control-Allow-Origin", "*")
                self.send_header("Cache-Control", "no-store")
                self.send_header("Content-Length", str(len(b)))
                self.end_headers()
                self.wfile.write(b)
                return
            if u.path == "/voce":                      # alegerea vocii ghidului (rămâne salvată pe PC)
                if q.get("v") in ("emil", "mihai", "liana"):
                    os.makedirs(os.path.dirname(VOCE_FILE), exist_ok=True)
                    with open(VOCE_FILE, "w", encoding="utf-8") as f:
                        f.write(q["v"])
                    _TTS_CACHE.clear()
                    log("Voce aleasa:", q["v"])
                return self._send(200, {"voce": voce_aleasa(), "online": edge_disponibil()})
            if u.path == "/api_llm":
                c = api_cfg()
                if q.get("on") in ("0", "1") and c:
                    c["on"] = q["on"] == "1"
                    with open(API_FILE, "w", encoding="utf-8") as f:
                        json.dump(c, f)
                    log("Cheie API:", "PORNITA" if c["on"] else "oprita")
                if q.get("modele") == "1":
                    if not c.get("cheie"):
                        return self._send(400, {"eroare": "Salvează întâi cheia"})
                    return self._send(200, {"modele": api_modele(c)[:300]})
                if q.get("test") == "1":
                    t0 = time.time()
                    try:
                        if not api_activ():
                            raise RuntimeError("cheia nu e pornită" if not offline_on() else "modul offline e pornit")
                        _api_cere(api_cfg(), "Spune doar: Salut, sunt Mecu!", None, 30, 0.2, False, timeout=30)
                        api_ms = int((time.time() - t0) * 1000)
                    except Exception as e:
                        return self._send(200, {"ok": False, "eroare": str(e)[:300]})
                    t1 = time.time()
                    try:
                        requests.post(OLLAMA_URL + "/api/generate", timeout=120, json={"model": MODEL, "prompt": "Spune doar: Salut, sunt Mecu!",
                                      "stream": False, "keep_alive": "30m", "options": {"num_predict": 30}}).raise_for_status()
                        loc_ms = int((time.time() - t1) * 1000)
                    except Exception:
                        loc_ms = None
                    return self._send(200, {"ok": True, "api_ms": api_ms, "local_ms": loc_ms})
                return self._send(200, {"on": bool(c.get("on")), "activ": api_activ(), "furnizor": c.get("furnizor", "groq"),
                                        "model": c.get("model", ""), "url": c.get("url", ""), "are_cheie": bool(c.get("cheie")),
                                        "cheie_final": (c.get("cheie") or "")[-4:], "offline": offline_on(), "stat": API_STAT,
                                        "furnizori": {k: {"model": v[2], "url": v[1]} for k, v in FURNIZORI.items()}})
            if u.path == "/stil":
                if q.get("v") in STILURI:
                    os.makedirs(DATA, exist_ok=True)
                    open(STIL_FILE, "w", encoding="utf-8").write(q["v"])
                    if q["v"] != "copii":
                        MOD_COPII["on"] = False
                    log("Stil Mecu:", q["v"])
                return self._send(200, {"stil": stil_ales()})
            if u.path == "/profil/memorie":
                nume = nume_valid(q.get("nume"))
                with PROF_LOCK:
                    P = prof_load()
                    if nume not in P:
                        return self._send(404, {"eroare": "profil inexistent"})
                    if q.get("on") in ("0", "1"):
                        P[nume]["memorie"] = q["on"] == "1"
                    if q.get("sterge") == "1":
                        P[nume]["intrebari"] = []
                    prof_save(P)
                    p_ = P[nume]
                return self._send(200, {"memorie": p_.get("memorie", True), "conv": p_.get("intrebari", [])[-30:],
                                        "vazute": len({h["id"] for h in p_.get("istoric", []) if h.get("id")})})
            if u.path == "/cauta":
                rez = cauta_baza((q.get("q") or "").strip()[:200], int(q.get("n", 8)))
                stat("cautare", q=(q.get("q") or "")[:120], gasite=len(rez))
                return self._send(200, {"rezultate": rez})
            if u.path == "/compara":
                a_, b_ = q.get("a"), q.get("b")
                if q.get("text"):
                    parti = re.split(r"\s+(?:cu|și|si|and|with|vs\.?|versus)\s+", re.sub(r"^\s*(compar[aă]\w*|compare)\s+", "", q["text"], flags=re.I), maxsplit=1)
                    if len(parti) == 2:
                        ra, rb = cauta_baza(parti[0], 1), cauta_baza(parti[1], 2)
                        if ra and rb:
                            a_ = ra[0]["id"]; b_ = next((x["id"] for x in rb if x["id"] != a_), None)
                if a_ not in BAZA.ex or b_ not in BAZA.ex or a_ == b_:
                    return self._send(400, {"eroare": "Alege două exponate diferite"})
                t0 = time.time()
                text = compara(a_, b_, "en" if q.get("lang") == "en" else "ro")
                log(f"Comparatie {BAZA.ex[a_].get('titlu')} / {BAZA.ex[b_].get('titlu')} ({round(time.time() - t0, 1)} s)")
                return self._send(200, {"text": text, "a": info_scurt(BAZA.ex[a_], 1), "b": info_scurt(BAZA.ex[b_], 1)})
            if u.path == "/traduce_text":
                spre = q.get("in", "en")
                if spre not in LIMBI_TRAD:
                    return self._send(400, {"eroare": "limbă necunoscută"})
                return self._send(200, {"text": traduce((q.get("text") or "")[:1500], spre, q.get("din")), "voce": voce_pentru(spre)})
            if u.path == "/limbi":
                return self._send(200, {"limbi": [{"cod": k, "nume": v, "voce": voce_pentru(k)} for k, v in LIMBI_TRAD.items()]})
            if u.path == "/trasee":
                with TRASEE_LOCK:
                    T_ = trasee_load()
                    if q.get("sterge"):
                        T_.pop(q["sterge"], None); trasee_save(T_)
                return self._send(200, {"trasee": [{"nume": k, "durata": v.get("durata", 0), "puncte": len(v.get("puncte", [])),
                                                    "creat": v.get("creat", "")} for k, v in sorted(T_.items())]})
            if u.path == "/traseu":
                t_ = trasee_load().get(q.get("nume", ""))
                return self._send(200, t_) if t_ else self._send(404, {"eroare": "traseu inexistent"})
            if u.path == "/offline":
                if q.get("on") in ("0", "1"):
                    seteaza_offline(q["on"] == "1")
                    log("Mod offline:", "PORNIT" if q["on"] == "1" else "oprit")
                if q.get("descarca") == "1" and not OFF_PROGRES["ruleaza"]:
                    if offline_on():
                        return self._send(400, {"eroare": "Oprește întâi modul offline (descărcarea are nevoie de internet)"})
                    threading.Thread(target=descarca_offline, daemon=True).start()
                    OFF_PROGRES["ruleaza"] = True
                return self._send(200, stare_offline())
            if u.path.startswith("/lib/"):
                rel = os.path.normpath(unquote(u.path[5:])).replace("\\", "/")
                path = os.path.join(LIB_DIR, rel)
                if rel.startswith("..") or not os.path.isfile(path):
                    return self._send(404, {"eroare": "lipsește " + rel})
                ext = rel.rsplit(".", 1)[-1]
                with open(path, "rb") as f:
                    b = f.read()
                self.send_response(200)
                self.send_header("Content-Type", {"js": "text/javascript", "mjs": "text/javascript", "wasm": "application/wasm"}.get(ext, "application/octet-stream"))
                self.send_header("Access-Control-Allow-Origin", "*")
                self.send_header("Cache-Control", "max-age=604800")
                self.send_header("Content-Length", str(len(b)))
                self.end_headers(); self.wfile.write(b)
                return
            if u.path == "/functionalitati.pdf":
                with open(os.path.join(ROOT, "web", "functionalitati.pdf"), "rb") as f:
                    b = f.read()
                self.send_response(200)
                self.send_header("Content-Type", "application/pdf")
                self.send_header("Content-Disposition", 'inline; filename="Mecu_functionalitati.pdf"')
                self.send_header("Content-Length", str(len(b)))
                self.end_headers(); self.wfile.write(b)
                return
            if u.path == "/ip":
                return self._send(200, {"baza": f"http://{ip_local()}:{PORT}"})
            if u.path == "/copii":
                if q.get("on") in ("0", "1"):
                    MOD_COPII["on"] = q["on"] == "1"
                    log("Mod copii:", "PORNIT" if MOD_COPII["on"] else "oprit")
                return self._send(200, {"copii": MOD_COPII["on"]})
            if u.path == "/suvenir":
                fis = poza_suvenir(q.get("cam"), q.get("titlu", "")[:80], nume_valid(q.get("nume")) or "",
                                   q.get("copii") == "1", q.get("blit") == "1")
                log("Poză suvenir:", fis)
                return self._send(200, {"fisier": fis, "local": "/suvenir/" + fis,
                                        "link": f"http://{ip_local()}:{PORT}/suvenir/{fis}"})
            if u.path.startswith("/suvenir/"):
                fis = os.path.basename(u.path[9:])
                path = os.path.join(SUV_DIR, fis)
                if not (re.fullmatch(r"\d{8}_\d{6}\.jpg", fis) and os.path.isfile(path)):
                    return self._send(404, {"eroare": "poza inexistenta"})
                return self._send_file(path)
            if u.path in ("/boxa", "/fisa"):
                if u.path == "/boxa":
                    with open(os.path.join(ROOT, "web", "boxa.html"), "rb") as f:
                        b = f.read()
                else:
                    t = pagina_fisa(q.get("id", ""), "en" if q.get("lang") == "en" else "ro")
                    if not t:
                        return self._send(404, {"eroare": "exponat inexistent"})
                    b = t.encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("Cache-Control", "no-store")
                self.send_header("Content-Length", str(len(b)))
                self.end_headers(); self.wfile.write(b)
                return
            if u.path == "/boxa/asteapta":
                ev, ultim = BOXA.asteapta(int(q.get("dupa", "-1") or -1))
                return self._send(200, {"ev": ev, "id": ultim})
            if u.path == "/boxa/trimite":
                tip = q.get("tip", "")
                if tip not in ("claxon", "tts", "stop", "bip", "audio", "test"):
                    return self._send(400, {"eroare": "tip necunoscut"})
                e = {"tip": tip, "sunet": q.get("sunet", "")[:20], "lang": q.get("lang") if q.get("lang") in LIMBI_TRAD else "ro",
                     "text": (q.get("text") or "")[:600], "vol": q.get("vol", "1")[:4], "k": q.get("k", "")[:30]}
                if tip == "tts":
                    BOXA.vorbeste = True
                return self._send(200, {"ok": True, "id": BOXA.trimite(**e), "conectat": BOXA.conectat()})
            if u.path == "/boxa/stare":
                if q.get("vorbeste") in ("0", "1"):
                    BOXA.vorbeste = q["vorbeste"] == "1"; BOXA.vazut = time.time()
                return self._send(200, {"conectat": BOXA.conectat(), "vorbeste": BOXA.vorbeste, "id": BOXA.id})
            if u.path.startswith("/boxa/audio/"):
                a = BOXA.audio.get(os.path.basename(u.path))
                if not a:
                    return self._send(404, {"eroare": "mesaj expirat"})
                self.send_response(200)
                self.send_header("Content-Type", a[1]); self.send_header("Access-Control-Allow-Origin", "*")
                self.send_header("Content-Length", str(len(a[0]))); self.end_headers(); self.wfile.write(a[0])
                return
            if u.path == "/tts":
                text = (q.get("text") or "").strip()[:600]
                if not text:
                    return self._send(400, {"eroare": "text gol"})
                lg = q.get("lang") if q.get("lang") in LIMBI_TRAD else "ro"
                try:
                    data, mime = tts(text, lg, q.get("voce"))
                except RuntimeError as e:
                    if lg in ("ro", "en"):
                        raise
                    return self._send(501, {"eroare": str(e)})
                self.send_response(200)
                self.send_header("Content-Type", mime)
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
                stat("poveste", id=resp.get("id"), titlu=resp.get("titlu"), sursa=resp.get("sursa"),
                     user=nume_valid(q.get("user")), lang=limba)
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
