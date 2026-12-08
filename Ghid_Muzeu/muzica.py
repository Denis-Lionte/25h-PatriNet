"""Descarcă câteva piese de muzică clasică cu licență liberă de pe Wikimedia Commons în folderul muzica/.
Poți pune și piesele tale (mp3/ogg) direct în muzica/ — ghidul le ia pe toate."""
import os, re, sys, time
import requests

UA = {"User-Agent": "GhidMuzeuMasinaMecanum/1.0 (proiect educational)"}
API = "https://commons.wikimedia.org/w/api.php"
DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "muzica")
CAUTARI = ["Gymnopédie Satie", "Gnossienne Satie", "Clair de lune Debussy", "Air on the G String Bach",
           "Chopin Nocturne", "Für Elise Beethoven", "Moonlight Sonata", "Pachelbel Canon",
           "Goldberg Variations Aria", "Schumann Träumerei", "Méditation Thaïs", "Mozart piano sonata"]
BUN = ("audio/ogg", "audio/mpeg", "application/ogg", "audio/webm")


def api(**p):
    p.update(format="json", formatversion=2)
    for i in range(4):
        try:
            r = requests.get(API, params=p, headers=UA, timeout=30)
            if r.status_code == 429:
                time.sleep(int(r.headers.get("Retry-After", 10))); continue
            r.raise_for_status()
            return r.json()
        except requests.RequestException as e:
            print("  ! retea:", e); time.sleep(3)
    return {}


def main():
    os.makedirs(DIR, exist_ok=True)
    avem = set(os.listdir(DIR)); luate = 0
    for q in CAUTARI:
        print("Caut:", q)
        j = api(action="query", list="search", srnamespace=6, srlimit=10, srsearch=f"{q} filetype:audio")
        titluri = [x["title"] for x in j.get("query", {}).get("search", [])]
        if not titluri:
            continue
        info = api(action="query", prop="imageinfo", iiprop="url|size|mime", titles="|".join(titluri))
        for pg in info.get("query", {}).get("pages", []):
            ii = (pg.get("imageinfo") or [{}])[0]
            mime, size, url = ii.get("mime", ""), ii.get("size", 0), ii.get("url", "")
            if mime not in BUN or not (600_000 < size < 30_000_000) or not url:
                continue
            nume = re.sub(r"[^\w.\- ]", "_", pg["title"].split(":", 1)[1])[:90]
            if nume in avem:
                print("  am deja:", nume); break
            print(f"  descarc: {nume} ({size // 1024} KB)")
            try:
                with requests.get(url, headers=UA, timeout=120, stream=True) as r:
                    r.raise_for_status()
                    with open(os.path.join(DIR, nume), "wb") as f:
                        for b in r.iter_content(65536):
                            f.write(b)
                avem.add(nume); luate += 1
            except requests.RequestException as e:
                print("  ! nu am putut:", e)
            time.sleep(1.5)
            break                                   # o piesă pe căutare
        time.sleep(1)
    print(f"\nGata: {luate} piese noi, {len([f for f in os.listdir(DIR) if not f.startswith('.')])} în total în {DIR}")


if __name__ == "__main__":
    main()
