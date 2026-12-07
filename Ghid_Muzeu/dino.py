"""dino.py - embedding-uri DINOv2 (prin timm) pentru recunoașterea aceleiași opere din poze diferite.
DINOv2 e mult mai bun decât CLIP la "e exact același obiect?" (poze strâmbe, cu reflexii, de pe ecran)."""
import numpy as np

MODEL_NAME = "vit_base_patch14_dinov2.lvd142m"
_M = {}


def incarca():
    if "m" in _M:
        return _M["m"], _M["dev"]
    import torch, timm
    dev = "cuda" if torch.cuda.is_available() else "cpu"
    m = timm.create_model(MODEL_NAME, pretrained=True, num_classes=0, img_size=224)
    m.eval().to(dev)
    _M["m"], _M["dev"] = m, dev
    return m, dev


def _prep(img):
    import torch
    im = img.convert("RGB").resize((224, 224))
    x = np.asarray(im, dtype=np.float32) / 255.0
    x = (x - np.array([0.485, 0.456, 0.406], np.float32)) / np.array([0.229, 0.224, 0.225], np.float32)
    return torch.from_numpy(x.transpose(2, 0, 1).copy())


def vectori(imgs, batch=16):
    import torch
    m, dev = incarca()
    out = []
    with torch.no_grad():
        for i in range(0, len(imgs), batch):
            x = torch.stack([_prep(im) for im in imgs[i:i + batch]]).to(dev)
            e = m(x)
            e = e / e.norm(dim=-1, keepdim=True)
            out.append(e.cpu().numpy().astype("float32"))
    return np.concatenate(out) if out else np.zeros((0, 768), "float32")
