"""Ground shape of a building site from the USGS 1 m laser scan (2024), for a graded site in world.js (addPad):
python3 site.py <scan_2m.npz> NAME X Z YAW_DEG U0 U1 V0 V1 > games/golden-ski/snowmass/data/site_<name>.js
Heights are cm relative to the scan at the site's origin (game X, Z), on a 2 m grid in the site's own frame
(u across, v along, turned YAW_DEG like the building). Scan: /mnt/project-files/golden-ski/source-data/lidar-2024/."""
import sys, math, json, numpy as np
d = np.load(sys.argv[1])['h']
NAME = sys.argv[2]
X, Z, YAW, U0, U1, V0, V1 = map(float, sys.argv[3:10])
STEP, U0, U1, V0, V1 = 2, int(U0), int(U1), int(V0), int(V1)
c, s = math.cos(math.radians(YAW)), math.sin(math.radians(YAW))
def scan(x, z):
    fc, fr = (x + 3985) / 2, (z + 8525) / 2
    i, j = int(math.floor(fc)), int(math.floor(fr)); tx, tz = fc - i, fr - j
    a = d[j:j + 2, i:i + 2].astype(float) / 40 + 2300
    return (a[0, 0] * (1 - tx) + a[0, 1] * tx) * (1 - tz) + (a[1, 0] * (1 - tx) + a[1, 1] * tx) * tz
o = scan(X, Z)
nu, nv = (U1 - U0) // STEP + 1, (V1 - V0) // STEP + 1
cm = [round((scan(X + c * (U0 + a * STEP) + s * (V0 + b * STEP), Z - s * (U0 + a * STEP) + c * (V0 + b * STEP)) - o) * 100) for b in range(nv) for a in range(nu)]
print(f'// {NAME} site: real ground shape (USGS 1 m laser scan, 2024), cm relative to the site origin. Made by tools/sites/site.py')
print(f'export const SITE_{NAME.upper()} = ' + json.dumps(dict(u0=U0, v0=V0, step=STEP, nu=nu, nv=nv, cm=cm), separators=(',', ':')) + ';')
