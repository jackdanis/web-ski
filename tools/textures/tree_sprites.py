"""Tree variant sprites: tree_sprites.py <refs folder> <sprites folder>

Conifers: the silhouette and needle clumps come from a reference photo of one tree on a plain grey background
(references/trees/figma/), cut out, shrunk and repainted in a fixed pixel palette. Each conifer is written twice:
_bare (dark green, as on the trip photos) and _snow (snow on the tops of the branches).
Broadleaf and dead trees (aspen variants, snag, oak brush) are drawn twig by twig, like aspen_sprite.py.
Every sprite gets a matching _n.png normal map (x right, y up, z toward the viewer).
"""
import sys
import numpy as np
from PIL import Image, ImageFilter

# shade to sun; trip photos show near-black shade and warm yellow-green sunlit tips
NEEDLE = np.array([[14, 24, 20], [26, 40, 32], [40, 58, 42], [64, 82, 50], [104, 112, 60]])
BARK_DK = np.array([[52, 44, 40], [84, 72, 62], [116, 102, 88]])
SNOW = np.array([[150, 166, 196], [196, 208, 228], [236, 241, 248]])
BARK = np.array([[120, 110, 98], [176, 166, 148], [222, 214, 196], [236, 230, 214]])
TWIG = np.array([[108, 94, 82], [144, 127, 110], [182, 164, 142]])
DEAD = np.array([[96, 92, 88], [140, 136, 130], [188, 184, 176], [214, 210, 202]])
OAK = np.array([[70, 56, 48], [98, 80, 66], [128, 106, 86]])
LEAF = np.array([[112, 58, 30], [150, 84, 42], [176, 110, 60]])
KNOT = np.array([58, 50, 46])

# name: (reference, sprite height px, width stretch, snow seed)
CONIFERS = {
    'spruce_tall': ('spruce_tall_bare', 128, 1.0, 1),
    'spruce_broad': ('spruce_broad_dusted', 128, 1.0, 2),
    'spruce_young': ('spruce_young_bare', 64, 1.0, 3),
    'fir_spire': ('fir_spire_bare', 128, 1.15, 4),
    'fir_full': ('fir_full_bare', 128, 1.0, 5),
    'fir_small': ('fir_buried', 48, 1.0, 6),
}


def save(out, name, col, nrm, on):
    nrm = nrm.copy(); nrm[~on] = (0, 0, 1)
    nrm /= np.linalg.norm(nrm, axis=2, keepdims=True)
    ys, xs = np.nonzero(on)
    x0, x1 = max(0, xs.min() - 1), min(on.shape[1], xs.max() + 2)
    al = (on * 255)[..., None]
    Image.fromarray(np.concatenate([np.clip(col, 0, 255), al], 2).astype(np.uint8)[:, x0:x1]).save(f'{out}/{name}.png', optimize=True)
    Image.fromarray(np.concatenate([nrm * 127.5 + 127.5, al], 2).astype(np.uint8)[:, x0:x1]).save(f'{out}/{name}_n.png', optimize=True)
    print(name, (x1 - x0, on.shape[0]), 'cover', on.mean().round(2))


def cutout(path):
    """tree mask and brightness from a photo of one tree on grey sky over white snow"""
    a = np.asarray(Image.open(path).convert('RGB')).astype(float)
    lum = a @ [0.3, 0.59, 0.11]
    sky = np.median(a[:40].reshape(-1, 3), 0)
    diff = np.abs(a - sky).sum(2)
    # needles are dark or green; sky and snow shadows are grey-blue (blue over red)
    tree = ((lum < 105) | ((a[..., 1] > a[..., 2] + 4) & (lum < 175))) & ~((a[..., 2] > a[..., 0] + 6) & (lum > 95))
    tree = np.asarray(Image.fromarray((tree * 255).astype(np.uint8)).filter(ImageFilter.MedianFilter(5))) > 127
    # only the blob joined to the tree's middle column (drops far ridges and bits of horizon)
    from scipy import ndimage
    lab, _ = ndimage.label(tree)
    rows = np.nonzero(tree.sum(1) > 1)[0]
    cmid = a.shape[1] // 2
    ids = lab[rows.min():rows.max(), cmid - 20:cmid + 20]
    keep = np.bincount(ids[ids > 0]).argmax()
    tree = lab == keep
    # keep the column of the tree: rows from the tip down to where the trunk meets snow
    cols = np.nonzero(tree.sum(0) > 3)[0]
    rows = np.nonzero(tree.sum(1) > 1)[0]
    top = rows.min()
    mid = int(np.median(np.nonzero(tree[top + (rows.max() - top) // 2])[0]))
    trunk = [y for y in range(top, a.shape[0]) if tree[y, mid - 12:mid + 13].any()]
    base = max(trunk)
    return tree[top:base + 1], lum[top:base + 1], mid


def conifer(refs, out, name, ref, H, stretch, seed):
    rng = np.random.default_rng(seed)
    mask, lum, mid = cutout(f'{refs}/{ref}.png')
    h, w = mask.shape
    s = H / h
    W = int(np.ceil(w * s * stretch)) + 4
    m = np.asarray(Image.fromarray((mask * 255).astype(np.uint8)).resize((W - 4, H), Image.BOX)) / 255
    # brightness of the tree's own pixels only, so the edges don't pick up sky
    Lm = np.asarray(Image.fromarray(np.clip(lum * mask, 0, 255).astype(np.uint8)).resize((W - 4, H), Image.BOX)).astype(float)
    L = Lm / np.maximum(m, 1e-3)
    m = np.pad(m, ((0, 0), (2, 2))); L = np.pad(L, ((0, 0), (2, 2)), constant_values=200)
    on = m > 0.42
    # the foot of the photo can carry the tree's shadow on the snow: no row near the ground is wider than the crown above it
    ys = [y for y in range(int(H * 0.55), int(H * 0.86)) if on[y].any()]
    lo = min(np.nonzero(on[y])[0].min() for y in ys); hi = max(np.nonzero(on[y])[0].max() for y in ys)
    on[int(H * 0.86):, :max(0, lo)] = False; on[int(H * 0.86):, hi + 1:] = False
    # center per row and side position u in -1..1 (for the cone normal and the sunny side)
    xs = np.arange(W)
    col, nrm = np.zeros((H, W, 3)), np.zeros((H, W, 3))
    c0 = np.average(xs, weights=on.sum(0) + 1e-6)
    t = np.zeros((H, W))
    for y in range(H):
        row = np.nonzero(on[y])[0]
        if len(row) == 0: continue
        half = max(1.5, (row.max() - row.min()) / 2)
        t[y] = (xs - c0) / half
    # needle tone from the photo, pushed toward light on the left (sun upper left) and at branch tips
    inside = L[on]
    q = (L - np.percentile(inside, 8)) / (np.percentile(inside, 92) - np.percentile(inside, 8) + 1e-6)
    tone = np.clip(q * 0.85 + (-t) * 0.25 + 0.1 + rng.normal(0, 0.1, (H, W)), 0, 0.999)
    # interior (well inside the crown) darker: light only reaches the outer needles
    er = np.asarray(Image.fromarray((on * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(5))) > 127
    tone[er] *= 0.7
    idx = (tone * len(NEEDLE)).astype(int)
    col[on] = NEEDLE[idx[on]]
    # trunk: short bark run at the foot where the photo shows it
    bark = on & (L > np.percentile(inside, 60)) & (np.abs(xs - c0)[None, :] < 2) & (np.arange(H)[:, None] > H * 0.85)
    col[bark] = BARK_DK[1]
    up = on & ~np.roll(on, 1, 0)                      # top surfaces of branch tiers
    up[0] = on[0]
    dn = on & ~np.roll(on, -1, 0)
    nz = np.sqrt(np.clip(1 - (t * 0.75) ** 2, 0.05, 1))
    nrm[..., 0], nrm[..., 1], nrm[..., 2] = t * 0.75, 0.15 + up * 0.5 - dn * 0.35, nz
    # bump from the needle tone so clumps catch the light
    gx = np.gradient(tone, axis=1)
    nrm[..., 0] += gx * 0.6
    # Snow sits in rounded clumps on the branch tiers, as on the snowy fir ref: a few big pads near the tips,
    # lit on top, shaded underneath, a pixel proud of the branch. Clump spots come from ledges (lit above, shade below)
    # and are spaced so pads don't merge into speckle. The bare tree keeps a few small clumps out on its branch tips
    # (Jack's trip photos: even the dark green spruces hold some), the snowy one is loaded.
    below = np.roll(L, -1, 0)
    ledge = on & ((L - below > 10) | up) & (tone > 0.2)
    spots = [(y, x) for y in range(2, H - 3) for x in range(W) if ledge[y, x]]
    rng.shuffle(spots)

    def pads(sparse):
        sc, sn, so = col.copy(), nrm.copy(), on.copy()
        taken = np.zeros((H, W), bool)
        gap = (3 if H > 64 else 2) * (2 if sparse else 1)
        for y, x in sorted(spots, key=lambda p: -abs(t[p[0], p[1]]) + rng.random() * 0.8):
            if taken[max(0, y - gap):y + gap + 1, max(0, x - gap - 1):x + gap + 2].any(): continue
            if abs(t[y, x]) < 0.4 and rng.random() < 0.6: continue          # fewer pads deep in the crown
            if sparse and (abs(t[y, x]) < 0.5 or rng.random() < 0.3): continue   # only out on the tips, and not every tip
            taken[y, x] = True
            half = (2 if H > 64 else 1) if sparse else (2 if abs(t[y, x]) > 0.4 or H > 64 else 1) + int(rng.random() < 0.35 and H > 64)
            sag = 1 if t[y, x] < 0 else -1                                   # pads droop toward the branch tip
            for dx in range(-half, half + 1):
                xx = x + dx
                if not (0 <= xx < W): continue
                lit = t[y, xx] < 0.3
                edge = abs(dx) == half or (dx * -sag >= half - 1 and half > 1 and abs(t[y, x]) > 0.4)
                top = y - 1 if not edge else y                     # rounded: the ends (and the tip side) a row lower
                if top >= 0 and (on[top, xx] or not edge):
                    so[top, xx] = True; sc[top, xx] = SNOW[2 if lit else 1]; sn[top, xx] = (dx / (half + 1) * 0.5 + t[y, xx] * 0.2, 0.85, 0.5)
                if on[y, xx] or abs(dx) < half:
                    so[y, xx] = True; sc[y, xx] = SNOW[1 if lit else 0]; sn[y, xx] = (dx / (half + 1) * 0.6, 0.35, 0.8)
                if y + 1 < H and on[y + 1, xx] and abs(dx) < half and half > 1 and rng.random() < 0.6:
                    sc[y + 1, xx] = SNOW[0]; sn[y + 1, xx] = (0, -0.2, 0.95)     # underside in shade
        return sc, sn, so
    sc, sn, so = pads(False)
    save(out, f'{name}_snow', sc, sn, so)
    save(out, f'{name}_bare', *pads(True))


class Twigs:
    """pixel painter for bare trees: wandering twigs that branch and bend up"""
    def __init__(self, W, H, seed):
        self.W, self.H = W, H
        self.rng = np.random.default_rng(seed)
        self.col, self.nrm, self.on = np.zeros((H, W, 3)), np.zeros((H, W, 3)), np.zeros((H, W), bool)

    def put(self, x, y, c, n=(0, 0.3, 0.9)):
        x, y = int(round(x)), int(round(y))
        if 0 <= x < self.W and 0 <= y < self.H: self.col[y, x], self.nrm[y, x], self.on[y, x] = c, n, True

    def twig(self, x, y, ang, length, depth, pal, first, rise=0.006, split=(0.2, 0.1), maxd=2, leaves=None, leaf_p=0.09):
        rng = self.rng
        for s in np.arange(0, length, 0.7):
            ang += rng.normal(0, 0.035) + rise * (np.pi / 2 - ang)
            x += np.cos(ang) * 0.7; y -= np.sin(ang) * 0.7
            c = first if depth == 0 and s < length * 0.6 else pal[min(len(pal) - 1, max(0, int(rng.normal(1.1 + 0.5 * (np.cos(ang) < 0), 0.6))))]
            self.put(x, y, c, (-np.sin(ang) * 0.5 * (1 if np.cos(ang) < 0 else -1), 0.45, 0.75))
            if leaves is not None and depth > 0 and rng.random() < leaf_p:
                self.put(x + rng.integers(-1, 2), y + rng.integers(-1, 1), leaves[rng.integers(0, len(leaves))], (0, 0.5, 0.85))
            if depth < maxd and s > length * 0.16 and rng.random() < split[min(depth, 1)]:
                self.twig(x, y, ang + rng.choice([-1, 1]) * rng.uniform(0.35, 0.85), (length - s) * rng.uniform(0.35, 0.7) + 2, depth + 1, pal, first, rise, split, maxd, leaves, leaf_p)

    def trunk(self, lean, y0, y1, r0, r1, pal, knots=True):
        rng = self.rng
        for y in range(int(y0), int(y1)):
            f = (y - y0) / max(1, y1 - y0)
            r = r0 + (r1 - r0) * f ** 0.8
            c = lean(y)
            for x in range(int(np.ceil(c - r)), int(np.floor(c + r)) + 1):
                u = np.clip((x - c) / (r + 0.3), -1, 1)
                tone = pal[2 if u < 0.45 else 1] if r > 1 else pal[2]
                if u < -0.3 and r > 1.4: tone = pal[3]
                self.put(x, y, tone * rng.uniform(0.95, 1.03), (u * 0.8, 0.05, np.sqrt(1 - (u * 0.8) ** 2)))
        if knots:
            for y in np.cumsum(rng.uniform(4, 11, 30)) + y0 + 6:
                if y > y1 - 3: break
                f = (y - y0) / max(1, y1 - y0); r = r0 + (r1 - r0) * f ** 0.8
                a = rng.uniform(-r, r * 0.3)
                for k in range(int(rng.integers(1, 3))): self.put(np.clip(lean(y) + a + k, lean(y) - r, lean(y) + r), y, KNOT, (0, 0.1, 1))


def aspen_forked(out):
    W, H, M = 64, 128, 32
    p = Twigs(W, H, 41)
    fork = H * 0.5
    leanA = lambda y: M + 1.2 * np.sin((H - y) / 30)
    # two leaders from the fork, each with its own narrow crown
    for side in (-1, 1):
        lean = lambda y, s=side: leanA(fork) + s * (fork - y) * 0.09 if y < fork else leanA(y)
        for k, y in enumerate(np.linspace(fork - 4, 8, 11)):
            up = (fork - y) / fork
            sd = 1 if k % 2 else -1
            ang = np.pi / 2 - sd * p.rng.uniform(0.55, 0.9) * (1 - 0.4 * up)
            p.twig(lean(y), y, ang, (4 + 13 * np.sin(np.pi * min(1, up * 0.8 + 0.2))) * p.rng.uniform(0.75, 1.1), 0, TWIG, BARK[1])
        p.trunk(lean, 6, fork + 1, 0.4, 1.3, BARK, knots=False)
    p.trunk(leanA, fork, H, 1.3, 2.4, BARK)
    save(out, 'aspen_forked', p.col, p.nrm, p.on)


def aspen_young(out):
    W, H, M = 40, 64, 20
    p = Twigs(W, H, 52)
    lean = lambda y: M + 0.6 * np.sin((H - y) / 20)
    for k, y in enumerate(np.linspace(H * 0.55, 6, 9)):
        up = (H * 0.55 - y) / (H * 0.55)
        sd = 1 if k % 2 else -1
        ang = np.pi / 2 - sd * p.rng.uniform(0.6, 1.0) * (1 - 0.35 * up)
        p.twig(lean(y), y, ang, (4 + 9 * np.sin(np.pi * min(1, up * 0.8 + 0.2))) * p.rng.uniform(0.8, 1.1), 0, TWIG, BARK[1], split=(0.12, 0.05), maxd=1)
    pale = np.array([[132, 136, 110], [178, 184, 152], [214, 218, 190], [226, 230, 204]])   # young bark is greener
    p.trunk(lean, 3, H, 0.3, 1.0, pale, knots=False)
    save(out, 'aspen_young', p.col, p.nrm, p.on)


def snag(out):
    W, H, M = 72, 128, 36
    p = Twigs(W, H, 63)
    lean = lambda y: M + 1.0 * np.sin((H - y) / 26)
    for k, y in enumerate(np.linspace(H * 0.7, 10, 16)):
        up = (H * 0.7 - y) / (H * 0.7)
        sd = 1 if k % 2 else -1
        ang = np.pi / 2 - sd * p.rng.uniform(0.7, 1.3) * (1 - 0.3 * up)      # limbs more level, gnarled
        p.twig(lean(y), y, ang, (5 + 20 * np.sin(np.pi * min(1, up * 0.7 + 0.3))) * p.rng.uniform(0.7, 1.1), 0, DEAD[:3], DEAD[2], rise=0.002, split=(0.14, 0.08))
    p.trunk(lean, 8, H, 0.6, 2.8, DEAD)
    save(out, 'snag', p.col, p.nrm, p.on)


def snow_cap(p, thick, span=None):
    """a snow pillow on top of whatever stands highest in each column (Jack's trip photos: rounded caps that hang over
    the edges): thickest in the middle, a pixel of overhang each side, lit on top, shaded where it curls under"""
    cols = [x for x in range(p.W) if p.on[:, x].any() and (span is None or span[0] <= x <= span[1])]
    if not cols: return
    a, b = min(cols), max(cols); mid = (a + b) / 2; half = (b - a) / 2 + 1
    tops = {x: int(np.nonzero(p.on[:, x])[0].min()) for x in cols}
    for x in range(a - 1, b + 2):
        t0 = tops.get(x, tops[a] if x < a else tops[b])
        u = (x - mid) / half
        h = max(1, int(round(thick * np.sqrt(max(0, 1 - u * u)) + p.rng.uniform(-0.4, 0.4))))
        for k in range(h + 1):
            y = t0 - h + k + (1 if x < a or x > b else 0)
            lit = u < 0.35 and k < h
            p.put(x, y, SNOW[2 if lit and k < h - 1 else 1 if lit else 0], (u * 0.5, 0.8 if k < h - 1 else 0.2, 0.55))


def snag_broken(out, name='snag_broken', W=30, H=112, r0=2.2, r1=3.6, stubs=9, seed=74, jag=2.2, cap=3):
    # a dead conifer snapped off two thirds up (Figma ref snag_broken): weathered grey-brown trunk with long cracks,
    # a few short level stubs, a jagged top of splinters showing pale tan wood inside
    M = W // 2
    p = Twigs(W, H, seed)
    lean = lambda y: M + 0.5 * np.sin((H - y) / 30)
    WEATHER = np.array([[100, 94, 88], [146, 138, 128], [182, 174, 162], [206, 198, 184]])
    INNER = np.array([[142, 108, 70], [190, 152, 100], [220, 190, 140]])
    top = 4
    rad = lambda y: r0 + (r1 - r0) * ((y - top) / (H - top)) ** 0.8
    p.trunk(lean, top + 16, H, rad(top + 16), r1, WEATHER, knots=False)
    # long vertical cracks
    for k in range(max(2, H // 18)):
        u = p.rng.uniform(-0.7, 0.5); y0 = p.rng.uniform(top + 14, H - 6); L = p.rng.uniform(4, min(26, H / 3))
        for y in range(int(y0), int(min(H - 2, y0 + L))): p.put(lean(y) + u * rad(y), y, KNOT, (0, 0.05, 1))
    # the break: splinters across the width, the tallest on the left, tan where the wood shows
    R = int(round(rad(top + 16)))
    for x in range(-R, R + 1):
        tip = top + int((x + R) * jag + p.rng.uniform(0, 4 * jag / 2.2)) if x != -R + 1 else top
        for y in range(tip, top + 17):
            inner = y < tip + 2 or (y < top + 12 and abs(x) < R and p.rng.random() < 0.45)
            c = INNER[2 if x < 0 else 1] if inner else WEATHER[2 if x < R * 0.45 else 1]
            p.put(lean(y) + x, y, c, (x / R * 0.6, 0.5 if inner else 0.1, 0.75))
    for y in range(top + 9, top + 15): p.put(lean(y) + 0.5, y, KNOT, (0, 0.1, 1))    # the hollow under the break
    # short broken stubs, nearly level
    for y in np.linspace(top + 20, H * 0.75, stubs):
        side = p.rng.choice([-1, 1]); L = p.rng.uniform(2, 6)
        for s_ in np.arange(0, L, 0.7):
            p.put(lean(y) + side * (rad(y) + s_), y - s_ * 0.25, WEATHER[3] if side < 0 else WEATHER[2], (side * 0.4, 0.5, 0.75))
            if s_ > 0.6 and cap: p.put(lean(y) + side * (rad(y) + s_), y - s_ * 0.25 - 1, SNOW[2 if side < 0 else 1], (0, 0.8, 0.55))   # a line of snow on each stub
    if cap:
        M0 = int(round(lean(top + 16))); snow_cap(p, cap, (M0 - R, M0 + R))     # on the trunk's top only, not out along the stubs
    save(out, name, p.col, p.nrm, p.on)


def oak(out):
    # finer than v1: more pixels per metre, single-pixel stems and only a scatter of dry leaves
    W, H = 84, 56
    p = Twigs(W, H, 74)
    for k in range(13):                                      # stems fan out of one root crown
        x = W / 2 + p.rng.normal(0, 7)
        ang = np.pi / 2 + p.rng.normal(0, 0.42)
        p.twig(x, H - 1, ang, p.rng.uniform(26, 50), 0, OAK, OAK[1], rise=0.01, split=(0.15, 0.08), leaves=LEAF, leaf_p=0.035)
    save(out, 'oak', p.col, p.nrm, p.on)


GRASS = np.array([[120, 98, 64], [166, 138, 88], [204, 176, 118], [226, 202, 146]])
WEED = np.array([[82, 70, 58], [118, 100, 80], [150, 130, 104]])


def grass(out, name, W, H, blades, seed):
    # a tuft of dry blades from one root, arching out; a few carry seed heads
    p = Twigs(W, H, seed)
    rng = p.rng
    for k in range(blades):
        x, y = W / 2 + rng.normal(0, W * 0.08), H - 1.0
        ang = np.pi / 2 + rng.normal(0, 0.38)
        length = rng.uniform(0.45, 1.0) * (H - 2)
        bend = rng.normal(0, 0.012) + 0.02 * np.sign(np.cos(ang))
        head = rng.random() < 0.3
        for s_ in np.arange(0, length, 0.6):
            ang -= bend * (s_ / length) * 2
            x += np.cos(ang) * 0.6; y -= np.sin(ang) * 0.6
            c = GRASS[min(3, max(0, int(rng.normal(1.6 - 0.9 * (np.cos(ang) > 0.1), 0.7))))]
            p.put(x, y, c, (-np.cos(ang) * 0.4, 0.3, 0.85))
        if head:
            for d in range(int(rng.integers(2, 4))):
                p.put(x + rng.integers(-1, 1), y + d, GRASS[0] if d else GRASS[1], (0, 0.4, 0.9))
    save(out, name, p.col, p.nrm, p.on)


def weeds(out):
    # a few stiff stalks with dried heads: yarrow flat tops and mullein spikes
    W, H = 30, 40
    p = Twigs(W, H, 91)
    rng = p.rng
    for k, x0 in enumerate([7, 13, 19, 24]):
        top = rng.uniform(4, 12)
        x = x0 + rng.normal(0, 0.6); lean = rng.normal(0, 0.06)
        for y in range(H - 1, int(top), -1):
            x += lean
            p.put(x, y, WEED[1] if k % 2 else WEED[0], (0.2, 0.2, 0.95))
        if k % 2 == 0:                                   # mullein spike
            for y in range(int(top), int(top) + 9):
                for dx in (-1, 0, 1):
                    if rng.random() < 0.7: p.put(x + dx, y, WEED[2 if dx < 0 else 1], (dx * 0.5, 0.3, 0.8))
        else:                                            # yarrow flat head
            for dx in range(-3, 4):
                p.put(x + dx, top - (abs(dx) < 2), WEED[2 if dx < 0 else 1], (dx * 0.15, 0.7, 0.7))
                if rng.random() < 0.5: p.put(x + dx, top + 1, WEED[0], (0, 0.2, 0.95))
    save(out, 'weeds', p.col, p.nrm, p.on)


WILLOW = np.array([[66, 38, 32], [96, 54, 40], [124, 72, 50], [150, 98, 64], [184, 136, 88], [212, 172, 120]])


def willow(out, name, W, H, stems, seed):
    # mountain willow: many thin, nearly straight red-brown stems fanning up out of one clump, a few side shoots
    p = Twigs(W, H, seed)
    rng = p.rng
    for k in range(stems):
        x, y = W / 2 + rng.normal(0, W * 0.06), H - 1.0
        ang = np.pi / 2 + rng.normal(0, 0.32)
        length = rng.uniform(0.55, 1.0) * (H - 2) / max(0.6, np.sin(ang))
        for s_ in np.arange(0, length, 0.7):
            ang += rng.normal(0, 0.01)
            x += np.cos(ang) * 0.7; y -= np.sin(ang) * 0.7
            # dark red at the root, warming to pale gold at the tips and on the outer stems, as on the ref;
            # the outer stems' normals face out so the game light catches the rim
            lit = np.cos(ang) < 0.05                             # sun from the left
            out_ = abs(x - W / 2) / (W / 2)
            c = WILLOW[min(5, max(0, int(rng.normal(1.0 + (0.8 if lit else 0) + 2.6 * (s_ / length) + 1.2 * out_, 0.55))))]
            side = np.sign(x - W / 2)
            p.put(x, y, c, (side * (0.35 + 0.5 * out_), 0.3 + 0.3 * (s_ / length), 0.8))
            if s_ > length * 0.35 and rng.random() < 0.025:      # short side shoot
                a2 = ang + rng.choice([-1, 1]) * rng.uniform(0.25, 0.5); xx, yy = x, y
                for _ in range(int(rng.integers(3, 7))):
                    xx += np.cos(a2) * 0.7; yy -= np.sin(a2) * 0.7; p.put(xx, yy, WILLOW[2], (-np.cos(a2) * 0.5, 0.3, 0.8))
    save(out, name, p.col, p.nrm, p.on)


if __name__ == '__main__':
    refs, out = sys.argv[1], sys.argv[2]
    for name, args in CONIFERS.items(): conifer(refs, out, name, *args)
    aspen_forked(out); aspen_young(out); snag(out); snag_broken(out); snag_broken(out, 'snag_stump', 18, 34, 3.6, 4.6, 0, 85, 1.2, 4)
    snag_broken(out, 'snag_stump_b', 22, 24, 5.0, 5.8, 0, 86, 0.5, 5); oak(out)
    grass(out, 'grass_a', 36, 24, 26, 101); grass(out, 'grass_b', 26, 18, 16, 102); weeds(out)
    willow(out, 'willow_a', 60, 44, 26, 111); willow(out, 'willow_b', 42, 30, 20, 112)
