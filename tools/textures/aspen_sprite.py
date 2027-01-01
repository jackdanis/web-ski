"""The winter aspen sprite: aspen_sprite.py <sprites folder>

A slim pale trunk with dark knots and a narrow crown of fine tan twigs, drawn to match photos of the stands at Snowmass.
Writes aspen.png and aspen_n.png (normals, x right, y up, z toward the viewer) at 70 x 128.
"""
import sys
import numpy as np
from PIL import Image

W, H, MID = 70, 128, 35
BARK = np.array([[120, 110, 98], [176, 166, 148], [222, 214, 196], [236, 230, 214]])   # shade to sun
TWIG = np.array([[108, 94, 82], [144, 127, 110], [182, 164, 142]])
KNOT = np.array([58, 50, 46])


def main(out):
    rng = np.random.default_rng(28)
    col, nrm, on = np.zeros((H, W, 3)), np.zeros((H, W, 3)), np.zeros((H, W), bool)
    def put(x, y, c, n):
        x, y = int(round(x)), int(round(y))
        if 0 <= x < W and 0 <= y < H: col[y, x], nrm[y, x], on[y, x] = c, n, True
    lean = lambda y: MID + 1.6 * np.sin((H - y) / 38) + 0.5 * np.sin((H - y) / 11)
    def twig(x, y, ang, length, depth):
        for s in np.arange(0, length, 0.7):
            ang += rng.normal(0, 0.035) + 0.006 * (np.pi / 2 - ang)          # wanders, bends up
            x += np.cos(ang) * 0.7; y -= np.sin(ang) * 0.7
            pale = depth == 0 and s < length * 0.6
            put(x, y, BARK[1] if pale else TWIG[min(2, max(0, int(rng.normal(1.1 + 0.5 * (np.cos(ang) < 0), 0.6))))],
                (-np.sin(ang) * 0.5 * (1 if np.cos(ang) < 0 else -1), 0.45, 0.75))
            if depth < 2 and s > length * 0.16 and rng.random() < (0.2 if depth == 0 else 0.1):
                twig(x, y, ang + rng.choice([-1, 1]) * rng.uniform(0.35, 0.85), (length - s) * rng.uniform(0.35, 0.7) + 2, depth + 1)
    # limbs from two fifths up, longest in the middle of the crown
    for k, y in enumerate(np.linspace(H * 0.60, 9, 21)):
        up = (H * 0.60 - y) / (H * 0.60)
        side = 1 if k % 2 else -1
        ang = np.pi / 2 - side * rng.uniform(0.55, 0.95) * (1 - 0.45 * up)
        twig(lean(y), y, ang, (5 + 20 * np.sin(np.pi * min(1, up * 0.72 + 0.26))) * rng.uniform(0.75, 1.1), 0)
    # trunk over the limbs
    for y in range(4, H):
        r = 0.5 + 2.1 * ((y - 4) / (H - 4)) ** 0.8 + (0.9 if y > H - 3 else 0)
        c = lean(y)
        for x in range(int(np.ceil(c - r)), int(np.floor(c + r)) + 1):
            u = np.clip((x - c) / (r + 0.3), -1, 1)
            tone = BARK[2 if u < 0.45 else 1] if r > 1 else BARK[2]
            if u < -0.3 and r > 1.4: tone = BARK[3]
            put(x, y, tone * rng.uniform(0.95, 1.03), (u * 0.8, 0.05, np.sqrt(1 - (u * 0.8) ** 2)))
    for y in np.cumsum(rng.uniform(4, 11, 16)) + 18:                           # knots and limb scars
        if y > H - 3: break
        r = 0.5 + 2.1 * ((y - 4) / (H - 4)) ** 0.8; a = rng.uniform(-r, r * 0.3)
        for x in range(int(rng.integers(2, 4))): put(np.clip(lean(y) + a + x, lean(y) - r, lean(y) + r), y, KNOT, (0, 0.1, 1))
    nrm[~on] = (0, 0, 1)
    nrm /= np.linalg.norm(nrm, axis=2, keepdims=True)
    al = (on * 255)[..., None]
    Image.fromarray(np.concatenate([np.clip(col, 0, 255), al], 2).astype(np.uint8)).save(f'{out}/aspen.png', optimize=True)
    Image.fromarray(np.concatenate([nrm * 127.5 + 127.5, al], 2).astype(np.uint8)).save(f'{out}/aspen_n.png', optimize=True)
    print('cover', on.mean().round(2), 'crown', on[10:70, 18:52].mean().round(2))


if __name__ == '__main__':
    main(sys.argv[1])
