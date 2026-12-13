"""v1527 banner centring (Phil 12 Dec 2026). Usage: python centre_analyse.py <assets/img/guild-banner/v1> <outdir>
(<outdir>/place.txt = the v1514 GB_PLACE hex string: the art manifest sizes). Writes <outdir>/analysis.json; the page's GB_PLACE
(x,y,w,h hex, both slots) and server/guild-banner-move.js ROWS were encoded from it.
Banner centring analysis: per shape the visible field (mask minus frame), per shape x charge the
centred placement (max clearance on the shape's axis, tie -> field centroid) and the allowed offsets."""
import sys, json
import numpy as np
from PIL import Image
from scipy import ndimage

ART = sys.argv[1]
OUT = sys.argv[2]
G = 400            # analysis grid (100 box -> 400 px, 0.25 unit per px)
U = G / 100.0
s = open(OUT + '/place.txt').read().strip()


def P(sh, em, k=0):
    o = ((sh * 20 + em) * 2 + k) * 8
    return [int(s[o + j * 2:o + j * 2 + 2], 16) / 2.56 for j in range(4)]


def alpha(path, size=None):
    im = Image.open(path).convert('RGBA')
    if size: im = im.resize(size, Image.LANCZOS)
    return np.asarray(im.split()[-1], dtype=np.float32) / 255.0


fields = {}
for sh in range(20):
    m = alpha(f'{ART}/field/mask-{sh:02}.webp', (G, G))
    f = alpha(f'{ART}/frames/{sh:02}.webp', (G, G))
    inner = (m > 0.5) & (f < 0.25)
    # keep the largest component (the open field)
    lab, n = ndimage.label(inner)
    if n > 1:
        sizes = ndimage.sum(inner, lab, range(1, n + 1)); inner = lab == (1 + int(np.argmax(sizes)))
    edt = ndimage.distance_transform_edt(inner) / U          # clearance in 100-box units
    ys, xs = np.nonzero(inner)
    bbc = (ys.min() + ys.max() + 1) / 2 / U
    fields[sh] = dict(inner=inner, edt=edt, cx=(xs.min() + xs.max() + 1) / 2 / U, cyc=ys.mean() / U, cyo=0.7 * bbc + 0.3 * ys.mean() / U,
                      bb=[xs.min() / U, ys.min() / U, (xs.max() + 1) / U, (ys.max() + 1) / U])

charges = {em: Image.open(f'{ART}/charges/{em:02}.webp').convert('RGBA') for em in range(20)}


def charge_px(em, w, h):
    """charge alpha at w x h (100-box units) on the analysis grid -> list of (dy,dx) px offsets from its centre"""
    W, H = max(1, round(w * U)), max(1, round(h * U))
    a = np.asarray(charges[em].resize((W, H), Image.LANCZOS).split()[-1]) > 127
    a = np.pad(a, 1)
    a = a & ~ndimage.binary_erosion(a)          # its outline: the closest point to the frame is always on it
    yy, xx = np.nonzero(a); yy = yy - 1; xx = xx - 1
    return (yy - H / 2.0) / U, (xx - W / 2.0) / U


def clearance(sh, em_pts, cx, cy):
    edt = fields[sh]['edt']
    py = np.round((em_pts[0] + cy) * U).astype(int); px = np.round((em_pts[1] + cx) * U).astype(int)
    if py.min() < 0 or px.min() < 0 or py.max() >= G or px.max() >= G: return -1.0
    return float(edt[py, px].min())


MARGIN = 2.0      # a charge keeps >= 2 units (~2.5 px at 128) of cloth between it and the frame
res = {}
for sh in range(20):
    F = fields[sh]
    for em in range(20):
        x, y, w, h = P(sh, em, 0)
        target = F['cyo']
        # 1) at the optical centre, shrinking it up to 15 % if it would touch the frame there
        scale = 1.0; cy = None
        while scale >= 0.849:
            pts = charge_px(em, w * scale, h * scale)
            if clearance(sh, pts, F['cx'], target) >= MARGIN: cy = target; break
            scale *= 0.97
        if cy is None:
            # 2) the shape is too tight there: full size, the nearest spot it fits (shrinking only if it fits nowhere)
            scale = 1.0
            while True:
                pts = charge_px(em, w * scale, h * scale)
                cands = np.arange(F['bb'][1], F['bb'][3], 0.25)
                cl = np.array([clearance(sh, pts, F['cx'], c) for c in cands])
                best = cl.max()
                if best >= MARGIN or scale < 0.6: break
                scale *= 0.97
            ok = cands[cl >= min(MARGIN, best)]
            cy = float(ok[np.argmin(np.abs(ok - target))])
        best = clearance(sh, pts, F['cx'], cy)
        W, H = w * scale, h * scale
        # allowed offsets (integer units), dy -> [dxlo, dxhi]
        rng = {}
        edt = F['edt']; dxs = np.arange(-30, 31)
        for dy in range(-30, 31):
            py = np.round((pts[0] + cy + dy) * U).astype(int)
            px = np.round((pts[1][:, None] + F['cx'] + dxs[None, :]) * U).astype(int)
            if py.min() < 0 or py.max() >= G: continue
            okx = (px.min(0) >= 0) & (px.max(0) < G)
            pxc = np.clip(px, 0, G - 1)
            v = edt[py[:, None], pxc].min(0)
            good = okx & (v >= 0.5)
            # the contiguous run through dx = 0
            if not good[30]: continue
            lo = 30
            while lo > 0 and good[lo - 1]: lo -= 1
            hi = 30
            while hi < 60 and good[hi + 1]: hi += 1
            rng[dy] = [int(dxs[lo]), int(dxs[hi])]
        res[f'{sh}-{em}'] = dict(old=[x, y, w, h], new=[F['cx'] - W / 2, cy - H / 2, W, H], scale=scale, clear=best, rng=rng)
    print(sh, 'cx %.1f cyc %.1f cyo %.1f bb %s' % (F['cx'], F['cyc'], F['cyo'], [round(v, 1) for v in F['bb']]),
          'shrunk:', [em for em in range(20) if res[f'{sh}-{em}']['scale'] < 1], 'moved off target:', [em for em in range(20) if abs(res[f'{sh}-{em}']['new'][1]+res[f'{sh}-{em}']['new'][3]/2-F['cyo'])>0.3], flush=True)
json.dump({'fields': {sh: dict(cx=F['cx'], cyc=F['cyc'], cyo=F['cyo'], bb=F['bb']) for sh, F in fields.items()}, 'res': res},
          open(OUT + '/analysis.json', 'w'))
