"""Ground shape at Ullrhof from the USGS 1 m laser scan (2024), for the graded site in world.js:
python3 ullrhof_site.py <scan_2m.npz> > games/golden-ski/snowmass/data/site_ullrhof.js
Heights are cm relative to the scan at the site's origin, on a 2 m grid in the site's own frame (u east, v south,
turned 15 degrees like the lodge). Scan: /mnt/project-files/golden-ski/source-data/lidar-2024/ (README there)."""
import sys, math, json, numpy as np
d = np.load(sys.argv[1])['h']
X, Z, YAW, U0, U1, V0, V1, STEP = 450.3, -3131.0, math.radians(-15), -40, 44, -70, 40, 2
c, s = math.cos(YAW), math.sin(YAW)
def scan(x, z):
    fc, fr = (x + 3985) / 2, (z + 8525) / 2
    i, j = int(math.floor(fc)), int(math.floor(fr)); tx, tz = fc - i, fr - j
    a = d[j:j + 2, i:i + 2].astype(float) / 40 + 2300
    return (a[0, 0] * (1 - tx) + a[0, 1] * tx) * (1 - tz) + (a[1, 0] * (1 - tx) + a[1, 1] * tx) * tz
o = scan(X, Z)
nu, nv = (U1 - U0) // STEP + 1, (V1 - V0) // STEP + 1
cm = [round((scan(X + c * (U0 + a * STEP) + s * (V0 + b * STEP), Z - s * (U0 + a * STEP) + c * (V0 + b * STEP)) - o) * 100) for b in range(nv) for a in range(nu)]
print('// Ullrhof site: real ground shape (USGS 1 m laser scan, 2024), cm relative to the site origin. Made by tools/sites/ullrhof_site.py')
print('export const SITE_ULLRHOF = ' + json.dumps(dict(u0=U0, v0=V0, step=STEP, nu=nu, nv=nv, cm=cm), separators=(',', ':')) + ';')
