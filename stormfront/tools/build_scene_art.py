"""Build the painted scene backdrops from the reference images in assets/src.

menu.jpg    lobby picture; its painted logo and buttons stay (the game's buttons sit on top),
            the painted version label is removed.
garage.jpg  the hangar half of the garage/radar sheet.
drive.jpg   the gameplay picture above the road: painted HUD boxes and the painted car removed.
"""
import numpy as np
from PIL import Image
import os
HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, '..', 'assets', 'src')
OUT = os.path.join(HERE, '..', 'assets', 'scenes')
os.makedirs(OUT, exist_ok=True)

def load(name):
    return np.asarray(Image.open(os.path.join(SRC, name)).convert('RGB')).astype(np.float32)

def save(a, name):
    Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(os.path.join(OUT, name), quality=93)

def feather_paste(dst, patch, x, y, f=4, sides='tblr'):
    """Paste patch at (x, y) with feathered edges (on the given sides) so seams blend."""
    h, w = patch.shape[:2]
    m = np.ones((h, w), np.float32)
    for i in range(f):
        k = (i + 1) / (f + 1)
        if 't' in sides: m[i, :] *= k
        if 'b' in sides: m[h - 1 - i, :] *= k
        if 'l' in sides: m[:, i] *= k
        if 'r' in sides: m[:, w - 1 - i] *= k
    reg = dst[y:y + h, x:x + w]
    dst[y:y + h, x:x + w] = reg * (1 - m[..., None]) + patch * m[..., None]

# ---- menu
m = load('ref-menu.jpg')[2:]                      # drop the white top rows
feather_paste(m, m[264:286, 44:84].copy(), 2, 264)  # cover "v1.0.0" with the field next to it
save(m, 'menu.jpg')

# ---- garage (right half of the sheet, past the white divider)
g = load('ref-garage-radar.jpg')[:194, 456:1206]
save(g, 'garage.jpg')

# ---- drive backdrop: down to the bottom of the guardrail
d = load('ref-gameplay.jpg')[:, 2:]
H = 222
d = d[:H].copy()
# painted HUD boxes in the sky: mirror the clouds just below them up over the box
band = d[36:72, 0:300][::-1].copy()                 # top-left: clouds just below, mirrored
feather_paste(d, band, 0, 0, 8, 'br')
band = d[0:44, 330:496].copy()                      # top-right: the cloud deck beside it,
ref = d[44:60, 510:676].reshape(-1, 3).mean(0)      # toned to match the sky just below
band *= (ref / band[-16:].reshape(-1, 3).mean(0))[None, None, :]
feather_paste(d, band, 510, 0, 14, 'bl')
# painted car: fill from the scene on either side (cornfield left, verge right)
cx0, cx1, cy0, cy1 = 198, 356, 160, H
w = cx1 - cx0
left = d[cy0:cy1, cx0 - w:cx0].copy()
right = d[cy0:cy1, cx1:cx1 + w].copy()
t = np.linspace(0, 1, w)[None, :, None]
fill = left * (1 - t) + right * t
feather_paste(d, fill, cx0, cy0, 8)
save(d, 'drive.jpg')
print('done')
