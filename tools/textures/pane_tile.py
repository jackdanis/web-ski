"""Window pane tile, added to the station atlas in place: 20 pane (one whole window per tile, mapped by the pane's
own UVs). A dark frame and sill, the glass dark with the sky caught at the top, a far ridge and the tree line across the
middle, two soft diagonal sheens, and a faint warm glow of the room low down. Up 4 Pizza, from Jack's trip photos.
Run from the repo root. Prints the tile average for TILE_AVG in src/buildings.js.
"""
import pathlib
import numpy as np
from PIL import Image

D = pathlib.Path('games/golden-ski/snowmass/assets/textures')
T, SLOT = 64, 20
Y, X = np.mgrid[0:T, 0:T]

def tnoise(scale, seed):
    r = np.random.default_rng(seed).random((scale, scale))
    fx, fy = X * scale / T, Y * scale / T
    x0, y0 = np.floor(fx).astype(int), np.floor(fy).astype(int)
    tx, ty = fx - x0, fy - y0
    tx, ty = tx * tx * (3 - 2 * tx), ty * ty * (3 - 2 * ty)
    a, b = r[y0 % scale, x0 % scale], r[y0 % scale, (x0 + 1) % scale]
    c, d = r[(y0 + 1) % scale, x0 % scale], r[(y0 + 1) % scale, (x0 + 1) % scale]
    return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty

t = (Y / (T - 1))[..., None]
c = np.array([0.42, 0.5, 0.62]) * (1 - t) + np.array([0.1, 0.12, 0.15]) * t
h = np.full((T, T), 0.35)
ridge = Y > (22 + 4 * np.sin(X * 0.11) + 3 * tnoise(6, 171) * 2)
c[ridge] = c[ridge] * 0.55 + np.array([0.08, 0.09, 0.12]) * 0.45
c[Y > (31 + 7 * tnoise(10, 172))] = np.array([0.07, 0.09, 0.09])
c += np.exp(-(((X - 32) / 22.0) ** 2 + ((Y - 52) / 9.0) ** 2))[..., None] * np.array([0.16, 0.1, 0.04])
q = (X + Y) % 64
sheen = ((q > 8) & (q < 15)) | ((q > 18) & (q < 20))
c[sheen] = c[sheen] * 1.35 + 0.04
fr = (X < 3) | (X > T - 4) | (Y < 3) | (Y > T - 5)
c[fr] = np.array([0.07, 0.07, 0.08]); h[fr] = 1.0
c[Y > T - 3] = np.array([0.55, 0.55, 0.57]); h[Y > T - 3] = 1.0          # the sill
c = c.clip(0, 1)
du = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.6
dv = -(np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 0.6
n = np.stack([-du, -dv, np.ones_like(h)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True)

atlas = np.asarray(Image.open(D / 'station_atlas.png').convert('RGB')).copy()
natl = np.asarray(Image.open(D / 'station_atlas_n.png').convert('RGB')).copy()
ty, tx = divmod(SLOT, 8)
atlas[ty * T:(ty + 1) * T, tx * T:(tx + 1) * T] = (c * 255 + 0.5).astype(np.uint8)
natl[ty * T:(ty + 1) * T, tx * T:(tx + 1) * T] = ((n * 0.5 + 0.5) * 255 + 0.5).astype(np.uint8)
Image.fromarray(atlas).save(D / 'station_atlas.png')
Image.fromarray(natl).save(D / 'station_atlas_n.png')
print('avg', [round(float(v), 3) for v in c.reshape(-1, 3).mean(0)])
