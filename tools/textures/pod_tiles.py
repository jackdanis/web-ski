"""Lift station tiles, added to the station atlas in place: 17 pod glass, 18 pod skirt, 19 black boards.

Drawn from Jack's December 2026 trip photos of Elk Camp, Alpine Springs, Sam's Knob and High Alpine. The skirt is near
white so each lift can tint it. Run from the repo root. Prints the tile averages for TILE_AVG in src/buildings.js.
"""
import pathlib
import numpy as np
from PIL import Image

D = pathlib.Path('games/golden-ski/snowmass/assets/textures')
T = 64
rng = np.random.default_rng(7)
atlas = np.asarray(Image.open(D / 'station_atlas.png').convert('RGB')).copy()
natl = np.asarray(Image.open(D / 'station_atlas_n.png').convert('RGB')).copy()


def flat():
    n = np.zeros((T, T, 3)); n[:] = (128, 128, 255)
    return n


def put(tile, rgb, n):
    y, x = tile // 8 * T, tile % 8 * T
    atlas[y:y + T, x:x + T] = np.clip(rgb, 0, 255)
    natl[y:y + T, x:x + T] = n
    print(tile, [round(float(v), 3) for v in rgb.reshape(-1, 3).mean(0) / 255])


# glass: one dark panel between two grey ribs, a lighter sky band up top and a soft diagonal shine
g = np.zeros((T, T, 3)); n = flat()
for y in range(T):
    f = y / (T - 1)
    g[y, :] = np.array([44, 54, 78]) * (1 - f) + np.array([22, 25, 34]) * f
for y in range(T):
    for w, c in ((0, 16), (1, 16), (2, 16), (6, 9), (7, 9)):
        x = 44 - y // 2 + w
        if 4 < x < T - 4: g[y, x] += c
g[:, :2] = g[:, -2:] = (92, 96, 104)
g[:, 2] = g[:, -3] = (16, 17, 21)
n[:, 1] = (200, 128, 220); n[:, -2] = (56, 128, 220)
put(17, g, n)

# skirt: smooth painted panel, seam every 4 m, a shadow line under the top edge
s = np.full((T, T, 3), 226.0) + rng.normal(0, 2.5, (T, T, 1)); n = flat()
s[:, 0] = 150; s[:, 1] = 240
n[:, 0] = (90, 128, 230)
put(18, s, n)

# black boards: 8 horizontal laps
b = np.zeros((T, T, 3)); n = flat()
for y in range(T):
    k = y % 8
    b[y] = np.array([37, 39, 45]) + (7 if k == 0 else 0) - (16 if k == 7 else 0)
    if k == 7: n[y] = (128, 70, 225)
b += rng.normal(0, 1.5, (T, T, 1))
put(19, b, n)

Image.fromarray(atlas).save(D / 'station_atlas.png', optimize=True)
Image.fromarray(natl).save(D / 'station_atlas_n.png', optimize=True)
