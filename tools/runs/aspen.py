"""Aspen in the forest map, from leaf color: aspen.py <mountain.js> [more files]

The forest map came from a March satellite photo, when aspens are bare, so most aspen stands read as open ground and the
edge trees there fell back to spruce. Aspens are bright green in July and gold in early October, conifers look the same
in both, so the drop in NDVI between the two tells them apart (Sentinel-2, 10 m). Only ground with canopy on the 1 m
tree-height map is touched, so meadows and grassy runs stay out. Conifer and rock stay as they were outside aspen.
Rewrites the cover field in each file given: mountain-input.js (what the bake reads) and the game's mountain.js.
Needs rasterio and network access to the public sentinel-cogs bucket. Credit: modified Copernicus Sentinel data.
"""
import base64, os, sys, zlib
import numpy as np
from load import RM, load_map

os.environ.update(AWS_NO_SIGN_REQUEST='YES', GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR')
URL = 'https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/13/S/CD/%s/%s/%s.tif'
JULY, OCTOBER = ('2024/7', 'S2A_13SCD_20240704_0_L2A'), ('2024/10', 'S2A_13SCD_20241002_0_L2A')   # both cloud-free here
DROP = (0.1, 0.3)     # NDVI drop: conifer below, aspen above, a mix between
TALL = 3              # m: canopy counts from here


def ndvi(scene, meta):
    import rasterio
    from rasterio.windows import from_bounds
    n, o = meta['near'], meta['origin']
    w, t = o['utmE'] + n['x0'] - 5, o['utmN'] - n['z0'] + 5             # cells are centred on the grid points
    box = (w, t - n['nz'] * 10, w + n['nx'] * 10, t)
    def band(b):
        with rasterio.open(URL % (*scene, b)) as d:
            return d.read(1, window=from_bounds(*box, d.transform), out_shape=(n['nz'], n['nx'])).astype(float)
    r, i = band('B04'), band('B08')
    return (i - r) / np.maximum(i + r, 1)


def main(files):
    meta, H, cov, _ = load_map()
    nz, nx = cov.shape
    C = np.load(RM + 'chm_1m.npy', mmap_mode='r')
    canopy = np.stack([(np.asarray(C[j * 10:j * 10 + 10]) >= TALL).reshape(10, nx, 10).mean((0, 2)) for j in range(nz)])
    a = np.clip((ndvi(JULY, meta) - ndvi(OCTOBER, meta) - DROP[0]) / (DROP[1] - DROP[0]), 0, 1)
    a = a * a * (3 - 2 * a)
    con = np.round((cov & 15) * (1 - a)).astype(np.uint8)
    asp = np.round(7 * np.minimum(1, canopy * 1.2) * a).astype(np.uint8)
    wood = canopy > 0.25
    con, asp = np.where(wood, con, cov & 15), np.where(wood, asp, (cov >> 4) & 7)
    out = (cov & 128) | (asp << 4) | con
    field = base64.b64encode(zlib.compress(out.tobytes(), 9)).decode()
    for f in files:
        s = open(f).read(); i = s.find('"cover": "') + 10
        open(f, 'w').write(s[:i] + field + s[s.find('"', i):])
    print(f'aspen cells (2+ of 7): {int((((cov >> 4) & 7) > 1).sum())} -> {int((asp > 1).sum())}; conifer (3+ of 15): {int(((cov & 15) > 2).sum())} -> {int((con > 2).sum())}')


if __name__ == '__main__':
    main(sys.argv[1:])
