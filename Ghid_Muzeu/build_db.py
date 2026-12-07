"""
build_db.py - construiește baza de exponate pentru ghidul de muzeu.

Surse:
  0) România: exponate din muzee din România de pe Wikidata/Wikipedia (MNAR, Brukenthal, MNAC etc.)
     + opțional Europeana (mii de obiecte din muzee românești; cere o cheie API gratuită)
  1) The Met (New York) - Open Access API, obiectele marcate "highlight" (fără cheie API)
  2) Art Institute of Chicago - API public, opere public-domain populare ("boosted")
  3) Exponatele tale, din folderul exponate_proprii/ (vezi README din acel folder)

Pentru fiecare exponat se descarcă o poză mică și se calculează un "embedding" CLIP,
cu care serverul recunoaște apoi exponatul din imaginea camerei.

Rulare:   python build_db.py            (implicit: 1500 Met + 500 AIC + exponate proprii)
          python build_db.py --met 300 --aic 100      (bază mai mică, pentru test rapid)
          python build_db.py --doar-embeddings        (recalculează doar embedding-urile)
Se poate opri și relua: pozele deja descărcate nu se mai descarcă.
"""
import argparse, json, os, re, sys, time, html
from io import BytesIO

import requests
from PIL import Image

ROOT = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(ROOT, "data")
IMG = os.path.join(DATA, "img")
PROPRII = os.path.join(ROOT, "exponate_proprii")
META_FILE = os.path.join(DATA, "exponate.json")

UA = {"User-Agent": "GhidMuzeuMasinaMecanum/1.0 (proiect educational)",
      "AIC-User-Agent": "GhidMuzeuMasinaMecanum/1.0 (proiect educational)"}
MET = "https://collectionapi.metmuseum.org/public/collection"


def get_json(session, url, params=None, tries=3):
    for t in range(tries):
        try:
            r = session.get(url, headers=UA, params=params, timeout=30)
            if r.status_code == 200:
                return r.json()
        except Exception:
            pass
        time.sleep(2 * (t + 1))
    return None
AIC = "https://api.artic.edu/api/v1"


def log(*a):
    print(*a, flush=True)


def clean(text):
    if not text:
        return ""
    text = html.unescape(re.sub(r"<[^>]+>", " ", str(text)))
    return re.sub(r"\s+", " ", text).strip()


class Limitat(Exception):
    pass


def save_image(url, path, session, tries=4):
    if os.path.exists(path):
        return True
    for t in range(tries):
        try:
            r = session.get(url, headers=UA, timeout=60)
            if r.status_code == 429 or r.status_code >= 500:
                wait = int(r.headers.get("Retry-After", "0") or 0) or 5 * (t + 1)
                if wait > 120:
                    log(f"   Wikimedia ne-a limitat temporar (cere {wait // 60} min pauza).")
                    log("   Salvez ce am pana acum si trec mai departe. Ruleaza din nou peste ~30 min pentru restul.")
                    raise Limitat()
                log(f"   serverul cere pauza ({r.status_code}), astept {wait} s...")
                time.sleep(wait)
                continue
            r.raise_for_status()
            im = Image.open(BytesIO(r.content)).convert("RGB")
            im.thumbnail((448, 448))
            im.save(path, "JPEG", quality=88)
            return True
        except Exception as e:
            if t == tries - 1:
                log("   poza nu s-a putut descarca:", url[:120], "-", str(e)[:120])
            time.sleep(3)
    return False


# ---------------- The Met ----------------
def met_ids(limit, session):
    ids = []
    offset = 0
    # API nou, paginat (v1.1)
    while len(ids) < limit:
        try:
            r = session.get(f"{MET}/v1.1/search", headers=UA, timeout=30,
                            params={"isHighlight": "true", "hasImages": "true",
                                    "offset": offset, "limit": 500})
            r.raise_for_status()
            j = r.json()
        except Exception as e:
            log("  v1.1/search a esuat:", e)
            break
        page = j.get("objectIDs") or j.get("data") or j.get("results") or []
        page = [p if isinstance(p, int) else p.get("objectID") for p in page]
        page = [p for p in page if p]
        if not page:
            break
        ids += page
        offset += len(page)
    if not ids:  # rezervă: API vechi
        try:
            r = session.get(f"{MET}/v1/search", headers=UA, timeout=30,
                            params={"isHighlight": "true", "hasImages": "true", "q": "*"})
            ids = r.json().get("objectIDs") or []
        except Exception as e:
            log("  nici v1/search nu merge:", e)
    return ids[:limit]


def fetch_met(limit, existing, session):
    log(f"[Met] caut pana la {limit} exponate 'highlight'...")
    ids = met_ids(limit, session)
    log(f"[Met] {len(ids)} ID-uri gasite")
    out, fails = [], 0
    for n, oid in enumerate(ids, 1):
        eid = f"met-{oid}"
        if eid in existing:
            out.append(existing[eid]); continue
        o = get_json(session, f"{MET}/v1/objects/{oid}")
        if o is None:
            fails += 1
            if fails >= 10:
                log("   The Met nu raspunde la cererile scriptului acum; sar peste (poti rula din nou mai tarziu).")
                break
            continue
        fails = 0
        img = o.get("primaryImageSmall") or o.get("primaryImage")
        if not img:
            continue
        rec = {
            "id": eid, "muzeu": "The Metropolitan Museum of Art, New York",
            "titlu": clean(o.get("title")), "autor": clean(o.get("artistDisplayName")),
            "autor_info": clean(o.get("artistDisplayBio")), "data": clean(o.get("objectDate")),
            "material": clean(o.get("medium")), "cultura": clean(o.get("culture")),
            "loc": clean(o.get("country") or o.get("region") or o.get("city")),
            "departament": clean(o.get("department")), "clasificare": clean(o.get("classification")),
            "dimensiuni": clean(o.get("dimensions")),
            "descriere": "", "url": o.get("objectURL", ""), "imagine": img,
            "etichete": ", ".join(t.get("term", "") for t in (o.get("tags") or [])[:8]),
        }
        try:
            if save_image(img, os.path.join(IMG, eid + ".jpg"), session):
                out.append(rec)
        except Limitat:
            break
        if n % 50 == 0:
            log(f"   Met: {n}/{len(ids)}")
        time.sleep(0.3)
    log(f"[Met] {len(out)} exponate cu poza")
    return out


# ---------------- Art Institute of Chicago ----------------
AIC_FIELDS = ["id", "title", "artist_display", "date_display", "medium_display", "place_of_origin",
              "image_id", "description", "short_description", "department_title",
              "classification_title", "dimensions", "is_public_domain", "is_boosted"]


def aic_page(page, session):
    body = {"query": {"bool": {"must": [{"term": {"is_public_domain": True}},
                                         {"term": {"is_boosted": True}}]}},
            "fields": AIC_FIELDS, "limit": 100, "page": page}
    try:
        r = session.post(f"{AIC}/artworks/search", json=body, headers=UA, timeout=30)
        r.raise_for_status()
        j = r.json()
        if j.get("data"):
            return j
    except Exception as e:
        log("   cautare AIC (POST) a esuat, incerc varianta simpla:", e)
    r = session.get(f"{AIC}/artworks/search", headers=UA, timeout=30,
                    params={"query[term][is_public_domain]": "true", "fields": ",".join(AIC_FIELDS),
                            "limit": 100, "page": page})
    j = r.json()
    j["data"] = [d for d in j.get("data", []) if d.get("is_boosted")]
    return j


def fetch_aic(limit, existing, session):
    log(f"[AIC] caut pana la {limit} opere populare public-domain...")
    out, page = [], 1
    while len(out) < limit:
        try:
            j = aic_page(page, session)
        except Exception as e:
            log("   eroare AIC:", e); break
        data = j.get("data", [])
        iiif = (j.get("config") or {}).get("iiif_url", "https://www.artic.edu/iiif/2")
        if not data and page > 1 and not (j.get("pagination") or {}).get("next_url"):
            break
        for d in data:
            if len(out) >= limit:
                break
            if not d.get("image_id"):
                continue
            eid = f"aic-{d['id']}"
            if eid in existing:
                out.append(existing[eid]); continue
            img = f"{iiif}/{d['image_id']}/full/843,/0/default.jpg"
            rec = {
                "id": eid, "muzeu": "Art Institute of Chicago",
                "titlu": clean(d.get("title")), "autor": clean(d.get("artist_display")),
                "autor_info": "", "data": clean(d.get("date_display")),
                "material": clean(d.get("medium_display")), "cultura": "",
                "loc": clean(d.get("place_of_origin")), "departament": clean(d.get("department_title")),
                "clasificare": clean(d.get("classification_title")), "dimensiuni": clean(d.get("dimensions")),
                "descriere": clean(d.get("description") or d.get("short_description"))[:1500],
                "url": f"https://www.artic.edu/artworks/{d['id']}", "imagine": img, "etichete": "",
            }
            try:
                if save_image(img, os.path.join(IMG, eid + ".jpg"), session):
                    out.append(rec)
            except Limitat:
                return out
            time.sleep(1.0)  # AIC cere max ~1 cerere/secunda
        log(f"   AIC: {len(out)}/{limit}")
        if not (j.get("pagination") or {}).get("next_url") and page > 1:
            break
        page += 1
        if page > 100:
            break
    log(f"[AIC] {len(out)} exponate cu poza")
    return out



# ---------------- România: Wikidata (muzee din România) ----------------
WD_SPARQL = "https://query.wikidata.org/sparql"
WD_API = "https://www.wikidata.org/w/api.php"
RO_QUERY = """SELECT DISTINCT ?item ?image ?place WHERE {
 ?place wdt:P17 wd:Q218 . FILTER(?place != wd:Q218)
 { ?item wdt:P195 ?place } UNION { ?item wdt:P276 ?place . ?place wdt:P31/wdt:P279* wd:Q33506 }
 ?item wdt:P18 ?image ; wdt:P31/wdt:P279* ?cls .
 VALUES ?cls { wd:Q838948 wd:Q220659 wd:Q860861 } }"""


def wd_entities(ids, props, session):
    out = {}
    ids = list(ids)
    for i in range(0, len(ids), 50):
        for t in range(4):
            try:
                r = session.get(WD_API, headers=UA, timeout=60, params={
                    "action": "wbgetentities", "ids": "|".join(ids[i:i + 50]), "props": props,
                    "languages": "ro|en", "format": "json", "maxlag": 5})
                out.update(r.json().get("entities", {}))
                break
            except Exception as e:
                if t == 3:
                    log("   eroare Wikidata API (sar peste un grup):", str(e)[:100])
                time.sleep(5 * (t + 1))
        time.sleep(1)
    return out


def wd_label(ent, lang="ro"):
    if not ent:
        return ""
    labs = ent.get("labels", {})
    return (labs.get(lang) or labs.get("en") or {}).get("value", "")


def wd_ids(claims, prop):
    res = []
    for c in claims.get(prop, []):
        v = c.get("mainsnak", {}).get("datavalue", {}).get("value")
        if isinstance(v, dict) and v.get("id"):
            res.append(v["id"])
    return res


def wd_year(claims):
    for c in claims.get("P571", []):
        v = c.get("mainsnak", {}).get("datavalue", {}).get("value")
        if isinstance(v, dict) and v.get("time"):
            m = re.match(r"([+-]?\d+)", v["time"])
            if m:
                y = int(m.group(1))
                return f"{-y} î.Hr." if y < 0 else str(y)
    return ""


def commons_thumbs(file_urls, session, width=500):
    """Special:FilePath -> URL de miniatura standard (Wikimedia nu mai genereaza latimi arbitrare)."""
    from urllib.parse import unquote
    names = {u: "File:" + unquote(u.rsplit("/", 1)[-1]) for u in file_urls}
    out, titles = {}, list(set(names.values()))
    for i in range(0, len(titles), 50):
        for t in range(3):
            try:
                r = session.get("https://commons.wikimedia.org/w/api.php", headers=UA, timeout=60, params={
                    "action": "query", "prop": "imageinfo", "iiprop": "url", "iiurlwidth": width,
                    "titles": "|".join(titles[i:i + 50]), "format": "json", "formatversion": 2})
                j = r.json()
                norm = {n["to"]: n["from"] for n in j.get("query", {}).get("normalized", [])}
                for pg in j.get("query", {}).get("pages", []):
                    ii = (pg.get("imageinfo") or [{}])[0]
                    url = ii.get("thumburl") or ii.get("url")
                    if url:
                        out[norm.get(pg["title"], pg["title"])] = url
                break
            except Exception:
                time.sleep(5 * (t + 1))
        time.sleep(1)
    return {u: out.get(n) for u, n in names.items()}


def wiki_summary(lang, title, session):
    try:
        r = session.get(f"https://{lang}.wikipedia.org/api/rest_v1/page/summary/{requests.utils.quote(title)}",
                        headers=UA, timeout=20)
        if r.ok:
            return clean(r.json().get("extract", ""))[:1500]
    except Exception:
        pass
    return ""


# Bucovina (județul Suceava, Q181209): biserici, mănăstiri pictate, muzee, statui, busturi și
# monumente de for public (cod LMI cu "-IV-" = statui/busturi/monumente)
STATUI = {"Q179700", "Q860861", "Q241045", "Q2516257", "Q5003624", "Q4989906", "LMI-IV"}
BUC_QUERY = """SELECT DISTINCT ?item ?image ?place ?t WHERE {
 { VALUES ?t { wd:Q179700 wd:Q860861 wd:Q241045 wd:Q2516257 wd:Q5003624 wd:Q4989906 wd:Q44613 wd:Q16970 wd:Q1129743 wd:Q33506 wd:Q3305213 }
   ?item wdt:P31 ?t . }
 UNION { ?item wdt:P1770 ?lmi . FILTER(CONTAINS(?lmi, "-IV-")) BIND("LMI-IV" AS ?t) }
 ?item wdt:P131* wd:Q181209 ; wdt:P18 ?image .
 OPTIONAL { ?item wdt:P131 ?place }
}"""


def fetch_bucovina(limit, existing, session):
    return fetch_romania(limit, existing, session, query=BUC_QUERY, prefix="buc", nume="Bucovina")


def fetch_romania(limit, existing, session, query=None, prefix="ro", nume="România"):
    query = query or RO_QUERY
    log(f"[{nume}] caut exponate pe Wikidata...")
    try:
        r = session.get(WD_SPARQL, headers={**UA, "Accept": "application/sparql-results+json"},
                        params={"query": query, "format": "json"}, timeout=180)
        r.raise_for_status()
        rows = r.json()["results"]["bindings"]
    except Exception as e:
        log("   interogarea Wikidata a esuat (reincearca mai tarziu):", e)
        return []
    items, tipuri = {}, {}
    for b in rows:
        q = b["item"]["value"].rsplit("/", 1)[-1]
        place = b.get("place", {}).get("value", "").rsplit("/", 1)[-1]
        items.setdefault(q, (b["image"]["value"], place))
        t = b.get("t", {}).get("value", "").rsplit("/", 1)[-1]
        if t:
            tipuri.setdefault(q, set()).add(t)
    qids = list(items)[:limit]
    log(f"[{nume}] {len(qids)} exponate gasite, descarc detaliile...")
    ents = wd_entities(qids, "labels|descriptions|claims|sitelinks", session)
    ref = set()
    for q in qids:
        cl = ents.get(q, {}).get("claims", {})
        ref.update(wd_ids(cl, "P170") + wd_ids(cl, "P186") + wd_ids(cl, "P31"))
        if items[q][1]:
            ref.add(items[q][1])
    labels = wd_entities(ref, "labels", session)
    log(f"[{nume}] caut miniaturile pozelor pe Wikimedia Commons...")
    thumbs = commons_thumbs([items[q][0] for q in qids], session)
    out = []
    for n, q in enumerate(qids, 1):
        eid = f"{prefix}-{q}"
        if eid in existing:
            out.append(existing[eid]); continue
        e = ents.get(q)
        if not e:
            continue
        cl = e.get("claims", {})
        img = thumbs.get(items[q][0])
        if not img:
            continue
        sl = e.get("sitelinks", {})
        desc = ""
        if "rowiki" in sl:
            desc = wiki_summary("ro", sl["rowiki"]["title"], session)
        elif "enwiki" in sl:
            desc = wiki_summary("en", sl["enwiki"]["title"], session)
        url = (f"https://ro.wikipedia.org/wiki/{sl['rowiki']['title'].replace(' ', '_')}" if "rowiki" in sl
               else f"https://www.wikidata.org/wiki/{q}")
        rec = {
            "id": eid, "muzeu": (wd_label(labels.get(items[q][1])) + ", " + nume) if items[q][1] else nume,
            "titlu": wd_label(e), "autor": ", ".join(wd_label(labels.get(i)) for i in wd_ids(cl, "P170")),
            "autor_info": "", "data": wd_year(cl),
            "material": ", ".join(wd_label(labels.get(i)) for i in wd_ids(cl, "P186")),
            "cultura": "", "loc": "România", "departament": "",
            "clasificare": ", ".join(wd_label(labels.get(i)) for i in wd_ids(cl, "P31")[:2]),
            "dimensiuni": "", "descriere": (e.get("descriptions", {}).get("ro", {}).get("value", "") + ". " + desc).strip(". "),
            "url": url, "imagine": img, "etichete": "",
        }
        if prefix == "buc":
            tp = tipuri.get(q, set())
            rec["regiune"] = "Bucovina"
            rec["tip3d"] = "statuie" if tp & STATUI else "cladire" if tp & {"Q44613", "Q16970", "Q1129743", "Q33506"} else "tablou"
        try:
            if rec["titlu"] and save_image(img, os.path.join(IMG, eid + ".jpg"), session):
                out.append(rec)
        except Limitat:
            break
        if n % 25 == 0:
            log(f"   {nume}: {n}/{len(qids)}")
        time.sleep(1.0)  # politicos cu Wikimedia (altfel raspunde 429 Too many requests)
    log(f"[{nume}] {len(out)} exponate cu poza")
    return out


def decupeaza_statui(records):
    """Scoate fundalul pozelor cu statui (rembg) -> data/cut/<id>.png, ca să stea „de sine stătătoare” în AR."""
    statui = [r for r in records if r.get("tip3d") == "statuie"]
    if not statui:
        return
    try:
        from rembg import remove, new_session
    except Exception:
        log("[Statui] rembg nu e instalat (ruleaza 7_tur_bucovina.bat); statuile vor aparea ca tablouri.")
        return
    os.makedirs(os.path.join(DATA, "cut"), exist_ok=True)
    sess = new_session("u2net")
    for r in statui:
        out = os.path.join(DATA, "cut", r["id"] + ".png")
        if os.path.exists(out):
            continue
        try:
            im = Image.open(os.path.join(IMG, r["id"] + ".jpg")).convert("RGB")
            cut = remove(im, session=sess)
            bb = cut.getbbox()
            if bb:
                cut = cut.crop(bb)
            cut.save(out)
            log("   decupat:", r["titlu"][:50])
        except Exception as e:
            log("   nu am putut decupa", r["id"], e)


# ---------------- Europeana (opțional, necesită cheie API gratuită) ----------------
def fetch_europeana(limit, key, existing, session):
    if not key or limit <= 0:
        return []
    log(f"[Europeana] caut pana la {limit} obiecte din România (imagini cu licenta deschisa)...")
    out, cursor = [], "*"
    while len(out) < limit and cursor:
        try:
            r = session.get("https://api.europeana.eu/record/v2/search.json", headers=UA, timeout=60, params=[
                ("wskey", key), ("query", "*"), ("qf", "COUNTRY:romania"), ("qf", "TYPE:IMAGE"),
                ("reusability", "open"), ("media", "true"), ("profile", "rich"), ("rows", 100), ("cursor", cursor)])
            j = r.json()
        except Exception as e:
            log("   eroare Europeana:", e); break
        if not j.get("success", True):
            log("   Europeana a refuzat cererea:", j.get("error")); break
        for it in j.get("items", []):
            if len(out) >= limit:
                break
            prev = (it.get("edmPreview") or [None])[0]
            if not prev:
                continue
            eid = "eu-" + re.sub(r"[^A-Za-z0-9]+", "-", it.get("id", "")).strip("-")[:80]
            if eid in existing:
                out.append(existing[eid]); continue
            first = lambda k: clean((it.get(k) or [""])[0])
            rec = {"id": eid, "muzeu": first("dataProvider") + ", România", "titlu": first("title"),
                   "autor": first("dcCreator"), "autor_info": "", "data": first("year"), "material": "",
                   "cultura": "", "loc": "România", "departament": "", "clasificare": "", "dimensiuni": "",
                   "descriere": first("dcDescription")[:1500], "url": it.get("guid", ""), "imagine": prev,
                   "etichete": ""}
            try:
                if rec["titlu"] and save_image(prev, os.path.join(IMG, eid + ".jpg"), session):
                    out.append(rec)
            except Limitat:
                return out
            time.sleep(0.1)
        cursor = j.get("nextCursor")
        log(f"   Europeana: {len(out)}/{limit}")
    log(f"[Europeana] {len(out)} obiecte cu poza")
    return out


# ---------------- exponate proprii ----------------
def load_proprii():
    out, photos = [], []
    if not os.path.isdir(PROPRII):
        return out, photos
    for name in sorted(os.listdir(PROPRII)):
        folder = os.path.join(PROPRII, name)
        if not os.path.isdir(folder):
            continue
        info = {"titlu": name.replace("_", " ")}
        ip = os.path.join(folder, "info.txt")
        if os.path.exists(ip):
            with open(ip, encoding="utf-8") as f:
                for line in f:
                    if ":" in line:
                        k, v = line.split(":", 1)
                        info[k.strip().lower()] = v.strip()
        eid = "propriu-" + re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
        rec = {"id": eid, "muzeu": info.get("muzeu", ""), "titlu": info.get("titlu", name),
               "autor": info.get("autor", ""), "autor_info": "", "data": info.get("data", ""),
               "material": info.get("material", ""), "cultura": info.get("cultura", ""),
               "loc": info.get("loc", ""), "departament": "", "clasificare": info.get("tip", ""),
               "dimensiuni": "", "descriere": info.get("descriere", ""), "url": info.get("link", ""),
               "imagine": "", "etichete": ""}
        imgs = [os.path.join(folder, f) for f in sorted(os.listdir(folder))
                if f.lower().endswith((".jpg", ".jpeg", ".png", ".webp"))]
        if imgs:
            out.append(rec)
            photos += [(eid, p) for p in imgs]
    log(f"[Proprii] {len(out)} exponate, {len(photos)} poze")
    return out, photos


# ---------------- embeddings ----------------
def compute_embeddings(records, own_photos):
    import numpy as np
    import torch
    import open_clip
    dev = "cuda" if torch.cuda.is_available() else "cpu"
    log(f"[CLIP] incarc modelul pe {dev} (prima data se descarca ~600 MB)...")
    model, _, prep = open_clip.create_model_and_transforms("ViT-B-32", pretrained="laion2b_s34b_b79k", device=dev)
    model.eval()
    items = [(r["id"], os.path.join(IMG, r["id"] + ".jpg")) for r in records if not r["id"].startswith("propriu-")]
    items += own_photos
    vecs, ids = [], []
    batch, bids = [], []

    def flush():
        if not batch:
            return
        with torch.no_grad():
            x = torch.stack(batch).to(dev)
            e = model.encode_image(x)
            e = e / e.norm(dim=-1, keepdim=True)
        vecs.append(e.cpu().numpy().astype("float32"))
        ids.extend(bids)
        batch.clear(); bids.clear()

    for n, (eid, path) in enumerate(items, 1):
        try:
            batch.append(prep(Image.open(path).convert("RGB")))
            bids.append(eid)
        except Exception as e:
            log("   nu pot citi", path, e)
        if len(batch) == 32:
            flush()
        if n % 200 == 0:
            log(f"   embeddings: {n}/{len(items)}")
    flush()
    emb = np.concatenate(vecs) if vecs else np.zeros((0, 512), "float32")
    np.save(os.path.join(DATA, "emb.npy"), emb)
    with open(os.path.join(DATA, "emb_ids.json"), "w", encoding="utf-8") as f:
        json.dump(ids, f)
    log(f"[CLIP] gata: {emb.shape[0]} vectori")


def compute_dino(records, own_photos):
    """Index suplimentar DINOv2 (recunoaștere mult mai bună din camera mașinii)."""
    try:
        import dino
    except Exception as e:
        log("[DINO] nu pot incarca modulul:", e); return
    import numpy as np
    log("[DINO] incarc DINOv2 (prima data se descarca ~350 MB)...")
    items = [(r["id"], os.path.join(IMG, r["id"] + ".jpg")) for r in records if not r["id"].startswith("propriu-")]
    items += own_photos
    ids, vecs, batch, bids = [], [], [], []
    for n, (eid, path) in enumerate(items, 1):
        try:
            batch.append(Image.open(path).convert("RGB")); bids.append(eid)
        except Exception:
            pass
        if len(batch) == 32 or n == len(items):
            if batch:
                vecs.append(dino.vectori(batch)); ids += bids
            batch, bids = [], []
        if n % 200 == 0:
            log(f"   DINO: {n}/{len(items)}")
    emb = np.concatenate(vecs) if vecs else np.zeros((0, 768), "float32")
    np.save(os.path.join(DATA, "emb_dino.npy"), emb)
    with open(os.path.join(DATA, "emb_dino_ids.json"), "w", encoding="utf-8") as f:
        json.dump(ids, f)
    log(f"[DINO] gata: {emb.shape[0]} vectori")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--met", type=int, default=1500)
    ap.add_argument("--aic", type=int, default=500)
    ap.add_argument("--ro", type=int, default=2000, help="exponate din muzee din Romania (Wikidata)")
    ap.add_argument("--bucovina", type=int, default=500, help="obiective din Bucovina (jud. Suceava)")
    ap.add_argument("--doar-bucovina", action="store_true", help="adauga doar turul Bucovinei la baza existenta")
    ap.add_argument("--europeana", type=int, default=800, help="obiecte din Romania de pe Europeana (cere cheie)")
    ap.add_argument("--europeana-key", default=os.environ.get("EUROPEANA_KEY", ""))
    ap.add_argument("--doar-embeddings", action="store_true")
    ap.add_argument("--doar-dino", action="store_true", help="calculeaza doar indexul DINOv2 pe baza existenta")
    a = ap.parse_args()
    os.makedirs(IMG, exist_ok=True)
    kf = os.path.join(ROOT, "europeana_cheie.txt")
    if not a.europeana_key and os.path.exists(kf):
        with open(kf, encoding="utf-8") as f:
            a.europeana_key = f.read().strip()
    if not a.europeana_key:
        log("(Europeana sarit: nu exista cheie. Vezi CITESTE.txt daca vrei mii de obiecte in plus din Romania.)")

    # verificare internet: fara el nu se poate descarca nimic
    if not a.doar_embeddings:
        try:
            requests.get("https://www.wikidata.org", headers=UA, timeout=10)
        except Exception:
            log("\nEROARE: PC-ul nu are acces la internet (nu poate rezolva adresele site-urilor).")
            log("Verifica: deschide in browser https://www.wikidata.org . Daca nu merge, hotspot-ul/telefonul")
            log("nu are date mobile, sau esti pe reteaua ESP32 'Masina-Mecanum' (fara internet).")
            log("Conecteaza PC-ul la o retea cu internet si ruleaza din nou. Nu am modificat nimic.")
            sys.exit(1)

    existing = {}
    if os.path.exists(META_FILE):
        with open(META_FILE, encoding="utf-8") as f:
            existing = {r["id"]: r for r in json.load(f)}

    if a.doar_dino:
        with open(META_FILE, encoding="utf-8") as f:
            recs = json.load(f)
        _, own_photos = load_proprii()
        compute_dino(recs, own_photos)
        return
    if a.doar_embeddings:
        records = [r for r in existing.values() if not r["id"].startswith("propriu-")]
    else:
        s = requests.Session()
        if a.doar_bucovina:
            noi = fetch_bucovina(a.bucovina, existing, s)
            ids_noi = {r["id"] for r in noi}
            records = noi + [r for r in existing.values() if r["id"] not in ids_noi and not r["id"].startswith("propriu-")]
            own, own_photos = load_proprii()
            records += own
            with open(META_FILE, "w", encoding="utf-8") as f:
                json.dump(records, f, ensure_ascii=False, indent=1)
            decupeaza_statui(records)
            compute_embeddings(records, own_photos)
            compute_dino(records, own_photos)
            log("GATA. Reporneste 3_porneste_ghid.bat.")
            return
        records = fetch_romania(a.ro, existing, s) if a.ro > 0 else []
        records += fetch_bucovina(a.bucovina, existing, s) if a.bucovina > 0 else []
        records += fetch_europeana(a.europeana, a.europeana_key, existing, s)
        records += fetch_aic(a.aic, existing, s) if a.aic > 0 else []
        records += fetch_met(a.met, existing, s) if a.met > 0 else []

    own, own_photos = load_proprii()
    records += own
    if not records:
        log("Nu am obtinut niciun exponat (probleme de internet?). Nu suprascriu baza. Incearca din nou.")
        sys.exit(1)
    with open(META_FILE, "w", encoding="utf-8") as f:
        json.dump(records, f, ensure_ascii=False, indent=1)
    log(f"Baza: {len(records)} exponate salvate in data/exponate.json")
    decupeaza_statui(records)
    compute_embeddings(records, own_photos)
    compute_dino(records, own_photos)
    log("GATA. Acum poti porni serverul: 3_porneste_ghid.bat")


if __name__ == "__main__":
    main()
