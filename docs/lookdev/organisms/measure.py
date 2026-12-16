import sys, numpy as np, cv2
def oklab(img):
    c = img[..., ::-1].astype(np.float32) / 255
    c = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    M1 = np.array([[0.4122214708, 0.5363325363, 0.0514459929], [0.2119034982, 0.6806995451, 0.1073969566], [0.0883024619, 0.2817188376, 0.6299787005]])
    M2 = np.array([[0.2104542553, 0.7936177850, -0.0040720468], [1.9779984951, -2.4285922050, 0.4505937099], [0.0259040371, 0.7827717662, -0.8086757660]])
    lms = np.cbrt(c @ M1.T)
    return lms @ M2.T
for f in sys.argv[1:]:
    im = cv2.imread(f)
    lab = oklab(im)
    L, C = lab[..., 0], np.hypot(lab[..., 1], lab[..., 2])
    lit = L > 0.35
    Cl = C[lit]
    top = Cl[L[lit] >= np.percentile(L[lit], 90)]
    print(f"{f}: lit {lit.mean():.3f}  L med {np.median(L[lit]):.2f}  C med {np.median(Cl):.3f}  C brightest10% {np.median(top):.3f}  C p90 {np.percentile(Cl, 90):.3f}")
