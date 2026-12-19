# python3 despeck.py r/legs r/upper : drop detached blobs (< 3% of the body) from each albedo frame and its normal
import sys, glob, numpy as np
from PIL import Image
from scipy import ndimage
for d in sys.argv[1:]:
    for f in sorted(glob.glob(d + '/*_albedo.png')):
        a = np.array(Image.open(f))[..., 3] > 8
        lab, n = ndimage.label(a, structure=np.ones((3, 3)))
        if n < 2: continue
        s = ndimage.sum(a, lab, range(1, n + 1))
        keep = ndimage.binary_dilation(np.isin(lab, [i + 1 for i, v in enumerate(s) if v >= 0.03 * s.max()]))
        for g in (f, f.replace('_albedo', '_normal')):
            X = np.array(Image.open(g)); X[..., 3] = np.where(keep, X[..., 3], 0); Image.fromarray(X).save(g)
