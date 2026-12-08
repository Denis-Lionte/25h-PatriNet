"""Descarcă modelele OpenCV pentru recunoașterea fețelor (YuNet + SFace, opencv_zoo, licență Apache-2.0 / MIT)."""
import os, sys
import requests

DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "modele")
MODELE = {
    "yunet.onnx": "models/face_detection_yunet/face_detection_yunet_2023mar.onnx",
    "sface.onnx": "models/face_recognition_sface/face_recognition_sface_2021dec.onnx",
}
SURSE = ["https://github.com/opencv/opencv_zoo/raw/main/{}", "https://media.githubusercontent.com/media/opencv/opencv_zoo/main/{}"]


def main():
    os.makedirs(DIR, exist_ok=True)
    ok = True
    for nume, cale in MODELE.items():
        dest = os.path.join(DIR, nume)
        if os.path.exists(dest) and os.path.getsize(dest) > 100_000:
            print("am deja", nume); continue
        for s in SURSE:
            url = s.format(cale)
            try:
                print("descarc", url)
                r = requests.get(url, timeout=120, headers={"User-Agent": "GhidMuzeuMasinaMecanum/1.0"})
                r.raise_for_status()
                if len(r.content) < 100_000:          # pointer Git LFS, nu modelul
                    raise ValueError("fisier prea mic")
                with open(dest, "wb") as f:
                    f.write(r.content)
                print("  ok,", len(r.content) // 1024, "KB"); break
            except Exception as e:
                print("  nu a mers:", e)
        else:
            ok = False
    try:
        import cv2
        print("OpenCV", cv2.__version__, "- FaceDetectorYN:", hasattr(cv2, "FaceDetectorYN"))
    except Exception as e:
        print("OpenCV lipseste:", e); ok = False
    print("\nGATA" if ok else "\nCeva nu a mers (vezi mai sus)")


if __name__ == "__main__":
    main()
