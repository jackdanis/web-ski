"""Red rock from a summer satellite photo: redrock.py <out data/redrock.js>

The red Maroon sandstone shows on bare ground in July as high red against blue and green with little leaf (Sentinel-2,
cloud-free 2024-07-04). Scored 0-1 per 10 m pixel, then written as the share of red in each cell of the 10 m mountain grid
and the 100 m far grid. The shader (scene.js) paints the bands with it on steep faces.
Needs rasterio and network access to the public sentinel-cogs bucket. Credit: modified Copernicus Sentinel data.
"""
import base64, os, sys, zlib
import numpy as np
from load import load_map

os.environ.update(AWS_NO_SIGN_REQUEST='YES', GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR')
URL = 'https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/13/S/CD/2024/7/S2A_13SCD_20240704_0_L2A/%s.tif'


def bands(box, shape):
    import rasterio
    from rasterio.windows import from_bounds
    out = []
    for b in ('B02', 'B03', 'B04', 'B08'):
        with rasterio.open(URL % b) as d:
            out.append(d.read(1, window=from_bounds(*box, d.transform), out_shape=shape, boundless=True, fill_value=0).astype(float))
    return out


def score(B, G, R, N):
    ndvi = (N - R) / np.maximum(N + R, 1)
    ir, rg = R / np.maximum(B, 1), R / np.maximum(G, 1)
    s = np.clip((ir - 1.7) / 0.6, 0, 1) * np.clip((rg - 1.08) / 0.2, 0, 1) * np.clip((0.4 - ndvi) / 0.15, 0, 1) * (R > 600)
    return s


def grid(g, o, sub):
    # box over the grid's cells (centred on its points), read at 10 m / sub per cell side and averaged
    w, t = o['utmE'] + g['x0'] - g['cell'] / 2, o['utmN'] - g['z0'] + g['cell'] / 2
    box = (w, t - g['nz'] * g['cell'], w + g['nx'] * g['cell'], t)
    s = score(*bands(box, (g['nz'] * sub, g['nx'] * sub)))
    return s.reshape(g['nz'], sub, g['nx'], sub).mean((1, 3))


def main(out):
    meta, *_ = load_map()
    o = meta['origin']
    near, far = grid(meta['near'], o, 1), grid(meta['far'], o, 10)
    enc = lambda a: base64.b64encode(zlib.compress(np.round(np.clip(a, 0, 1) * 255).astype(np.uint8).tobytes(), 9)).decode()
    open(out, 'w').write('// Red rock share per cell, 0-255 (tools/runs/redrock.py). Contains modified Copernicus Sentinel data.\n'
                         f'export const RED = {{ near: "{enc(near)}", far: "{enc(far)}" }};\n')
    print(f'near cells with red: {int((near > 0.2).sum())}, far: {int((far > 0.2).sum())}')


if __name__ == '__main__':
    main(sys.argv[1])
