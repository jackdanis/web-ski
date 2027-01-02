"""The mountain's real ground from the 2024 laser scan (Jack 2027-01-02: "we don't wanna smooth over precision details").

Runs after shape.py, which still gives the run edges and the ground where the scan has none (the very top of the Cirque
and the far south-west). Takes h0, hm and shaped.npz and writes them again from the scan:
- the scan hands over to the old ground across EDGE m at its border and at the map's border
- packed snow: groomed snow loses only lumps narrower than a snowcat (CAT) and its small hollows are partly filled;
  trees and steeps keep more (WILD). The road flats and rolls that shape a run stay
- the cats go round every lift tower and leave the strip under lower Coney Express alone: pads and lumps (uncut)
- what can't drain is filled up to FILL_CAP, and the windrow berm goes back on the groomed edges
Also writes near.npy (the 10 m mountain, used by export.py) and, given the game's mountain.js, its "near" field:
  python3 scan.py <work dir> [mountain.js]
"""
import base64, sys, zlib, numpy as np
from scipy import ndimage as ndi
from load import load_kit_runs, load_lifts, load_map, IN
import grid
from labels import drain_fill, lift_outlets, GAP
from shape import smoothstep, BERM, BERM_W, BLEND, FILL_CAP

SCAN = IN.rstrip('/') + '/../lidar-2024/scan_2m.npz'
EDGE = 250.0                           # m
CAT = (1.4, 3.0, 0.35)                 # cells: smoothing, how wide a hollow is filled, and how much of it
WILD = (0.8, 2.5, 0.25)
GROUND = 2.0                           # cells: smoothing under the 10 m mountain
ROAD = (0.6, 0.12, 0.8)                # the flats roads cut into a slope: smoothing (cells), snow on them (m), largest change (m)
LIP, LIP_W = 0.5, 1.1                  # the bank cats leave along a road's outer edge: m high, cells wide (trip videos, Dec 2026)

# Lunchline runs under the park's stone bridge (park.js CULVERT). The scan has the bridge's snow-free bank across the
# road, so the road is opened through it: from, to, half width of the road (m), how steep the cut's sides are
UNDER = ((524.0, -3519.0), (487.0, -3565.2), 5.0, 1.0)

# snow the cats leave alone (trip videos, Dec 2026): a raised pad round every lift tower on a run, and the lumpy strip
# under lower Coney Express
PAD_R, PAD_END, PAD_H = 3.8, 5.6, 0.75  # m: flat top, foot, height
STRIPS = [('Coney Express', 300, 560, 7.0), ('Coney Express', 740, 880, 7.0)]   # m up the line from, to, half width
LUMP = 0.55                             # m: the size of the strip's lumps
MAX_SPAN = 115.0                        # lifts.js MAX_SPAN


def towers(raw):
    """Where lifts.js stands the towers of a lift."""
    P = [np.array(p[:2], float) for p in raw]; out = [P[0]]
    for i in range(1, len(P)):
        d = np.linalg.norm(P[i] - out[-1])
        if i < len(P) - 1 and (d < 25 or np.linalg.norm(P[i] - P[-1]) < 25): continue
        n = int(np.ceil(d / MAX_SPAN)) - 1; a = out[-1]
        out += [a + (P[i] - a) * k / (n + 1) for k in range(1, n + 1)] + [P[i]]
    return out[1:-1]


def uncut(hp, edge, aedge):
    """Raise the tower pads, roughen the strips, and take both out of the groomed snow (the jump to
    8 m keeps the game from drawing a groomed edge's windrow and shadow line round them)."""
    def box(x0, x1, z0, z1):
        j0, j1, i0, i1 = [int((v - o) / grid.PC) for v, o in ((x0, grid.GX0), (x1, grid.GX0), (z0, grid.GZ0), (z1, grid.GZ0))]
        i, j = np.mgrid[i0:i1 + 1, j0:j1 + 1]
        return np.s_[i0:i1 + 1, j0:j1 + 1], grid.GX0 + grid.PC * j, grid.GZ0 + grid.PC * i
    n = 0; lifts = load_lifts(); rng = np.random.default_rng(1)
    for l in lifts:
        for x, z in towers(l['points']):
            b, X, Zz = box(x - 24, x + 24, z - 24, z + 24)
            if aedge[b][12, 12] > 4: continue
            n += 1; d = np.hypot(X - x, Zz - z)
            hp[b] += PAD_H * (1 - smoothstep(PAD_R, PAD_END, d)).astype(np.float32); edge[b] = np.where(d < PAD_R + 1, np.maximum(edge[b], 8 + PAD_R + 1 - d), edge[b])
    for name, a, e, hw in STRIPS:
        raw = np.array([p[:2] for p in next(l for l in lifts if l['name'] == name)['points']], float)
        seg = np.linalg.norm(np.diff(raw, axis=0), axis=1); at = np.r_[0, np.cumsum(seg)]
        L = np.array([[np.interp(t, at, raw[:, k]) for k in (0, 1)] for t in np.arange(a, e + 1, 2.)])
        b, X, Zz = box(L[:, 0].min() - 30, L[:, 0].max() + 30, L[:, 1].min() - 30, L[:, 1].max() + 30)
        d = np.full(X.shape, 1e9)
        for p in L: d = np.minimum(d, np.hypot(X - p[0], Zz - p[1]))
        unit = lambda s: (lambda q: q / q.std())(blur(rng.standard_normal(X.shape), s))
        d = d + 1.6 * unit(4)                                             # a ragged edge
        lumps = .25 + LUMP * (.55 * unit(1.1) + .45 * unit(2.4))
        hp[b] += (lumps * (1 - smoothstep(hw - 3, hw + 1, d))).astype(np.float32); edge[b] = np.where(d < hw, np.maximum(edge[b], 8 + hw - d), edge[b])
    return n


def blur(a, s):
    return ndi.gaussian_filter(a, s, truncate=3)


def snow(s, k):
    a = blur(s, k[0])
    return a + k[2] * np.maximum(blur(s, k[1]) - a, 0)


def flats(s, ok, run):
    """Road flats across a slope: where the ground falls less than 0.4 of the hill around it. Also how steep that hill is and which way is down."""
    gz, gx = np.gradient(ndi.gaussian_filter(s, 10, truncate=2.5), 2.); R = np.hypot(gx, gz); m = np.maximum(R, 1e-6); ux, uz = gx / m, gz / m
    z, x = np.gradient(blur(s, .6), 2.)
    B = ndi.binary_opening((R > .15) & (x * ux + z * uz < .4 * R) & run & ok)
    L, _ = ndi.label(B, np.ones((3, 3))); size = np.bincount(L.ravel()); size[0] = 0
    return size[L] >= 40, R, ux, uz


def downhill(m, ux, uz, k):
    i, j = np.indices(m.shape, dtype=np.float32)
    return ndi.map_coordinates(m.astype(np.float32), [i - uz * k, j - ux * k], order=1, mode='nearest')


def main(d, game=None):
    meta, H, _, _ = load_map(); n = meta['near']
    h0o = np.load(f'{d}/h0.npy').astype(np.float32); Z = np.load(f'{d}/shaped.npz'); lab = np.load(f'{d}/labels.npy')
    hpo, edge, aedge, G = Z['hp'], Z['edge'], Z['aedge'], Z['G']
    q = np.load(SCAN)['h']; ok = q < 65535; scan = q / np.float32(40) + 2300
    off = float(np.median((h0o - scan)[::7, ::7][ok[::7, ::7]]))           # the two surveys' height difference
    # M: 1 on the scan, 0 on the old mountain
    c = ok[::5, ::5].copy(); c[0] = c[-1] = False; c[:, 0] = c[:, -1] = False
    M = smoothstep(0, EDGE, (ndi.distance_transform_edt(c) * 5 * grid.PC).astype(np.float32))
    M = ndi.zoom(M, 5, order=1, grid_mode=True, mode='nearest').astype(np.float32)[:ok.shape[0], :ok.shape[1]] * ok
    s = h0o + M * (np.where(ok, scan + off, h0o) - h0o)
    # the 10 m mountain
    rc = np.meshgrid((n['z0'] + n['cell'] * np.arange(n['nz']) - grid.GZ0) / grid.PC,
                     (n['x0'] + n['cell'] * np.arange(n['nx']) - grid.GX0) / grid.PC, indexing='ij')
    M10 = ndi.map_coordinates(M, rc, order=1, mode='nearest')
    Hn = np.where(M10 > 0, ndi.map_coordinates(blur(s, GROUND), rc, order=1, mode='nearest'), H)
    Hn = np.round(Hn * 10) / 10
    h0 = grid.smooth(Hn, meta)
    np.save(f'{d}/h0.npy', h0); np.save(f'{d}/hm.npy', grid.mesh(Hn, meta)); np.save(f'{d}/near.npy', Hn)
    # packed snow on and around the runs
    k = blur(G.astype(np.float32), 2); w = smoothstep(BERM_W, BLEND, aedge)
    top = snow(s, CAT) * k + snow(s, WILD) * (1 - k)
    run = lab > 0
    # roads stay flat, as the cats keep them, with a bank on the outside where the snow ends
    B, slope, ux, uz = flats(s, ok, ndi.binary_dilation(run, iterations=3))
    top = top + np.clip(blur(ndi.binary_dilation(B).astype(np.float32), .8), 0, 1) * np.clip(blur(s, ROAD[0]) + ROAD[1] - top, -ROAD[2], ROAD[2])
    road = np.isin(lab, [i + 1 for i, r in enumerate(load_kit_runs()) if r['width'] == 14]) & (slope > .06)
    out = (B & (downhill(B, ux, uz, 1.5) < .5) | road & (downhill(G, ux, uz, 1.5) < .5)) & G & (downhill(G, ux, uz, 4) < .5)
    top = top + LIP * np.clip(blur(out.astype(np.float32), LIP_W) * 2.6, 0, 1)
    hp = (hpo - h0o + h0) * (1 - M) + (h0 + (1 - w) * (top - h0)) * M
    dom = run | ndi.binary_closing(run, structure=np.ones((3, 3)), iterations=GAP // 4 + 1)
    depth, _ = drain_fill(hp, dom, lift_outlets(run.shape, dom, hp))
    fill = G & (depth > 0.005) & (depth <= FILL_CAP)
    hp = np.where(fill, hp + depth, hp).astype(np.float32); f = blur(fill.astype(np.float32), 2); hp = hp * (1 - f) + blur(hp, 1.5) * f
    (ax, az), (bx, bz), hw, side = UNDER; L = float(np.hypot(bx - ax, bz - az)); ux, uz = (bx - ax) / L, (bz - az) / L
    i, j = np.indices(hp.shape, dtype=np.float32); X = grid.GX0 + grid.PC * j - ax; Zz = grid.GZ0 + grid.PC * i - az
    u = X * ux + Zz * uz; t = np.abs(Zz * ux - X * uz)
    ya, yb = (float(hp[round((z - grid.GZ0) / grid.PC), round((x - grid.GX0) / grid.PC)]) for x, z in UNDER[:2])
    floor = ya + (yb - ya) * np.clip(u / L, 0, 1) + np.maximum(t - hw, 0) * side
    hp = (hp - smoothstep(0, 9, np.minimum(u, L - u)) * np.maximum(hp - floor, 0)).astype(np.float32)
    berm = np.where((edge > 0) & (edge < BERM_W), BERM * np.sin(np.pi * np.clip(edge, 0, BERM_W) / BERM_W), 0)
    hp = (hp + berm * M).astype(np.float32)
    print(uncut(hp, edge, aedge), 'tower pads')
    np.savez(f'{d}/shaped.npz', hp=hp, hr=hp, edge=edge, aedge=aedge, w=w.astype(np.float32), G=G)
    if game:
        v = np.round(Hn * 10).astype(np.int64); dv = np.diff(v, axis=1, prepend=v[:, :1])
        enc = base64.b64encode(zlib.compress(v[:, 0].astype('<u2').tobytes() + dv.astype('<i2').tobytes(), 9)).decode()
        t = open(game).read(); i = t.index('"near": "') + 9; open(game, 'w').write(t[:i] + enc + t[t.index('"', i):])
    print(f'scan ground: {off:.2f} m between surveys, {int(fill.sum()) * 4} m2 filled, 10 m ground moved {np.median(np.abs(Hn - H)[M10 > .99]):.1f} m (median)')


if __name__ == '__main__':
    main(*sys.argv[1:3])
