#!/usr/bin/env python3
"""Cut the vehicle art in assets/src into game sprites.

The source sheets have a checkerboard baked into the pixels (no real alpha), so the
background is removed by flood-filling light, neutral pixels from the image border and
then clearing enclosed pockets that show the two flat checker tones.
Each side view is flipped to face right, trimmed and box-downsampled to game pixels.
A 3/4 "hero" view is exported at a larger size for the dealership and customise screens.

Usage: python3 tools/build_vehicle_sprites.py   (run from the stormfront directory)
Requires numpy, Pillow and scipy.
"""
import json, os
import numpy as np
from PIL import Image
from scipy import ndimage as nd

SRC = 'assets/src'
OUT = 'assets/vehicles'

# (vehicle id, source file, side-view box, hero box or None, side scale divisor, flip side view)
# boxes are (x0, y0, x1, y1) in source pixels
FLEET = 'fleet-sheet.png'
TRIO = 'intercept-trio.png'
JOBS = [
    ('cirrus',     FLEET, (60, 0, 620, 182),   (1230, 0, 1680, 186),    4.3, True),
    ('meridian',   FLEET, (60, 182, 620, 366), (1230, 186, 1680, 368),  4.3, True),
    ('bastion',    FLEET, (60, 366, 620, 514), (1230, 368, 1680, 512),  4.3, True),
    ('hauler',     FLEET, [(60, 514, 620, 716), (404, 502, 462, 514)], (1230, 512, 1680, 724),  4.3, True),
    ('scout',      FLEET, (60, 716, 620, 887), (1230, 724, 1680, 887),  4.3, True),
    ('viv2',       TRIO,  (0, 100, 740, 610),  None,                    5.6, True),
    ('viv1',       TRIO,  (740, 100, 1450, 610), None,                  5.6, True),
    ('expedition', TRIO,  (1450, 100, 2172, 610), None,                 5.6, True),
]


def checker_fit(mask, lum, sl):
    """Best agreement (0..1) between a pocket's light/dark tones and a checkerboard."""
    ys, xs = np.nonzero(mask)
    ys = ys + sl[0].start
    xs = xs + sl[1].start
    v = lum[mask]
    tone = v > 236
    if tone.all() or (~tone).all():
        return 0.0
    if np.abs(v[~tone] - 221).mean() > 10 or np.abs(v[tone] - 251).mean() > 6:
        return 0.0
    best = 0.0
    for per in np.arange(7.5, 14.01, 0.25):
        for px in range(0, int(per), 1):
            for py in range(0, int(per), 1):
                pat = ((np.floor((xs + px) / per) + np.floor((ys + py) / per)) % 2) == 0
                a = (pat == tone).mean()
                best = max(best, a, 1 - a)
                if best > 0.95:
                    return best
    return best


def foreground(rgb):
    im = rgb.astype(int)
    mx, mn, lum = im.max(2), im.min(2), im.mean(2)
    bgish = (mx - mn < 22) & (lum > 196)
    # flood from the border through background-like pixels, but first thicken the dark
    # outlines by 2 px so the fill cannot leak through dotted gaps into white panels
    core_ok = bgish & ~nd.binary_dilation(~bgish, iterations=2)
    clab, _ = nd.label(core_ok)
    cb = set(np.unique(np.concatenate([clab[0], clab[-1], clab[:, 0], clab[:, -1]]))) - {0}
    bg = np.isin(clab, list(cb))
    bg = nd.binary_dilation(bg, iterations=3, mask=bgish)  # recover the 2 px next to outlines
    lab, _ = nd.label(bgish & ~bg)
    border = set()
    # enclosed pockets (between wheels, under racks): clear them only when their tones line
    # up with a checkerboard of locally fitted period and phase, so flat white paint stays
    H = rgb.shape[0]
    for i, sl in enumerate(nd.find_objects(lab)):
        if sl is None or (i + 1) in border:
            continue
        m = lab[sl] == i + 1
        v = lum[sl][m]
        if v.size < 12:
            continue
        if checker_fit(m, lum[sl], sl) > 0.9:
            bg[sl][m] = True
        elif sl[0].start > H * 0.8 and v.min() > 240:  # bright gap in the ground shadow
            bg[sl][m] = True
    fg = ~bg
    fg = nd.binary_opening(fg, iterations=1)
    # checker squares caught inside the painted ground shadow: drop light neutral pixels
    # in the lowest rows of the vehicle
    rows = np.where(fg.any(1))[0]
    if len(rows):
        y_lo = rows.max() - int((rows.max() - rows.min()) * 0.07)
        strip = np.zeros_like(fg); strip[y_lo:] = True
        fg &= ~(strip & bgish)
    # keep the main body and anything (antennas) within reach of it
    lab2, n = nd.label(fg)
    if n:
        sizes = nd.sum(fg, lab2, range(1, n + 1))
        keep = np.zeros_like(fg)
        big = np.argmax(sizes) + 1
        reach = nd.binary_dilation(lab2 == big, iterations=12)
        for j in range(1, n + 1):
            if sizes[j - 1] >= 30 and (reach & (lab2 == j)).any():
                keep |= lab2 == j
        fg = keep
    return fg


def cut(path, box):
    """box is (x0, y0, x1, y1) or a list of such rects (their union is used)."""
    rects = box if isinstance(box, list) else [box]
    box = (min(r[0] for r in rects), min(r[1] for r in rects), max(r[2] for r in rects), max(r[3] for r in rects))
    rgb = np.asarray(Image.open(os.path.join(SRC, path)).convert('RGB'))[box[1]:box[3], box[0]:box[2]].copy()
    inside = np.zeros(rgb.shape[:2], bool)
    for r in rects:
        inside[r[1] - box[1]:r[3] - box[1], r[0] - box[0]:r[2] - box[0]] = True
    rgb[~inside] = 255
    fg = foreground(rgb)
    ys, xs = np.where(fg)
    y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    rgba = np.dstack([rgb, (fg * 255).astype(np.uint8)])[y0:y1, x0:x1]
    return rgba, (box[0] + x0, box[1] + y0)


# Lettering boxes (source-sheet pixels). After a side view is flipped to face right, the
# ink inside each box is mirrored back so STORMFRONT still reads correctly.
TEXT = {
    'cirrus':   [(240, 96, 399, 137), (466, 96, 516, 114)],
    'meridian': [(242, 282, 430, 334), (482, 246, 532, 263), (508, 288, 557, 305)],
    'bastion':  [(244, 422, 420, 470), (514, 444, 544, 462)],
    'hauler':   [(312, 600, 504, 660)],
    'scout':    [(240, 798, 395, 842)],
}


def unmirror_text(img, rects, origin, dark_body):
    """img is the flipped, trimmed RGBA view; origin = (box x0 + trim x0, box y0 + trim y0)."""
    out = img.copy()
    w = img.shape[1]
    for (x0, y0, x1, y1) in rects:
        ax0, ax1 = x0 - origin[0], x1 - origin[0]
        fy0, fy1 = max(0, y0 - origin[1]), min(img.shape[0], y1 - origin[1])
        fx0, fx1 = max(0, w - ax1), min(w, w - ax0)
        reg = img[fy0:fy1, fx0:fx1].astype(int)
        lum = reg[..., :3].mean(2)
        ink = (lum > 175) if dark_body else (lum < 105)
        ink &= reg[..., 3] > 0
        base = reg.copy()
        for r in range(reg.shape[0]):  # repaint the panel where the ink was
            row = reg[r][~ink[r] & (reg[r, :, 3] > 0)]
            if len(row):
                base[r][ink[r]] = np.median(row, 0).astype(int)
        mir_ink = ink[:, ::-1]
        base[mir_ink] = reg[:, ::-1][mir_ink]
        out[fy0:fy1, fx0:fx1] = base.astype(np.uint8)
    return out


def downsample(rgba, div):
    h, w = rgba.shape[:2]
    W, H = max(1, round(w / div)), max(1, round(h / div))
    a = rgba[..., 3:4].astype(float) / 255
    pre = np.concatenate([rgba[..., :3] * a, a * 255], 2).astype(np.float32)
    chans = [np.asarray(Image.fromarray(pre[..., c]).resize((W, H), Image.BOX)) for c in range(4)]
    out = np.dstack(chans)
    alpha = out[..., 3] / 255
    rgb = np.where(alpha[..., None] > 0.01, out[..., :3] / np.maximum(alpha[..., None], 1e-3), 0)
    res = np.dstack([np.clip(rgb, 0, 255), np.where(alpha > 0.45, 255, 0)]).astype(np.uint8)
    # light crisping: pull each pixel 30% toward its 3x3 most extreme neighbour contrast
    return res


def find_wheels(g, n=2):
    """Locate the n darkest wheel-sized discs touching the bottom of a side view."""
    a = g[..., 3] > 0
    lum = g[..., :3].astype(int).mean(2)
    dark = (lum < 110) & a
    h, w = dark.shape
    best = None
    for r in range(4, 10):
        cy = h - 1 - r
        yy, xx = np.mgrid[-r:r + 1, -r:r + 1]
        disc = (xx * xx + yy * yy) <= r * r
        scores = []
        for cx in range(r, w - r):
            sub = dark[cy - r:cy + r + 1, cx - r:cx + r + 1]
            if sub.shape != disc.shape:
                continue
            scores.append((sub[disc].mean() * (r ** 0.35), cx))
        scores.sort(reverse=True)
        picks = []
        for sc, cx in scores:
            if all(abs(cx - p) > 3 * r for _, p in picks):
                picks.append((sc, cx))
            if len(picks) == n:
                break
        tot = sum(p[0] for p in picks)
        if best is None or tot > best[0]:
            best = (tot, r, sorted(p[1] for p in picks))
    return best[1], best[2]


WHEEL_R = {'hauler': 6}  # detector undershoots the truck's tall sidewalls


def main():
    os.makedirs(OUT, exist_ok=True)
    meta = {}
    for vid, src, side, hero, div, flip in JOBS:
        raw, origin = cut(src, side)
        s = raw[:, ::-1] if flip else raw
        if flip and vid in TEXT:
            # the plain flip is kept too: drawn mirrored when driving left, its text reads right
            Image.fromarray(downsample(s, div)).save(os.path.join(OUT, f'{vid}-alt.png'))
            s = unmirror_text(s, TEXT[vid], origin, dark_body=(vid == 'bastion'))
        g = downsample(s, div)
        Image.fromarray(g).save(os.path.join(OUT, f'{vid}.png'))
        hsrc = cut(src, hero)[0] if hero else raw
        hh = downsample(hsrc, 2)
        Image.fromarray(hh).save(os.path.join(OUT, f'{vid}-hero.png'))
        meta[vid] = {'w': int(g.shape[1]), 'h': int(g.shape[0]), 'heroW': int(hh.shape[1]), 'heroH': int(hh.shape[0])}
        if src == FLEET:  # true side views: wheels can be cut out and spun
            r, xs = find_wheels(g)
            r = WHEEL_R.get(vid, r)
            meta[vid].update(wr=int(r), wb=[int(x) for x in xs])
        meta[vid]['alt'] = vid in TEXT
        print(vid, meta[vid])
    with open('js/data/vehicle-art.js', 'w') as f:
        f.write('// Generated by tools/build_vehicle_sprites.py: sprite sizes and wheel positions\n')
        f.write('// for the bitmap vehicle art in assets/vehicles (game pixels, vehicle facing right).\n')
        f.write('export const VEHICLE_ART = ' + json.dumps(meta, indent=1) + ';\n')


if __name__ == '__main__':
    main()
